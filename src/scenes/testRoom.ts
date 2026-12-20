import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene, type PropParts } from '../core/BaseScene';
import { mirrorGeometryY } from '../core/props';
import type { GameContext } from '../core/Game';
import type { Surface } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import { ThreatPresence } from './shared/ThreatPresence';
import { clonePS1, createPS1Material } from '../rendering/ps1Material';
import { bakeEmitters, poolGain } from '../rendering/lighting';
import type { BakeEmitterDef } from '../data/schema';
import { createGlowMaterial, createStaticMaterial, setFigureGlow, setStaticCalm, staticFlicker } from '../assets/placeholderModels';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { SUIT_ASSETS } from '../suit/SuitOverlay';
import { DAMPENER_ASSETS, STEALTH_ASSETS } from '../stealth/StealthSystem';
import { CHASE_ASSETS } from '../chase/ChaseSystem';
import { ScreenBreath } from '../chase/screenBreath';
import { Takes } from './flat/cast';
import { bareEater } from './shared/eaterBare';

/**
 * Test room for every system, dressed as a flooded tenement basement.
 * Main room 10 x 8 x 3 m (x -5..5, z -4..4), a 2 x 14 m corridor north
 * (z -4..-18), a crouch alcove west under a ventilation duct.
 *  - floors: wet concrete, wood platform (NE, +0.2 m step), flooded basin (SW)
 *  - tiled east wall (checker: shows affine warping) with a padlocked door
 *  - pillar, crate with a framed photo, an empty chair facing a TV of static
 *  - the faceless suited figure waits under a dying fluorescent tube
 *  - four lights: a swinging tungsten bulb, cold street light through a barred
 *    window, the corridor tube, a red emergency lamp over a boarded-up door
 *
 * All static geometry is merged per material into a handful of draw calls,
 * with grime, rising damp and nicotine stains baked into vertex colours.
 */

type V3 = [number, number, number];
/** One quad of a merged glow decal (see TestRoom.decals). */
interface Decal {
  w: number;
  h: number;
  pos: V3;
  rx: number;
  ry?: number;
  rz?: number;
  /** Brightness of this quad, 0..1 (default 1). */
  c?: number;
}

interface Piece {
  size: V3;
  /** Centre of the bottom face. */
  pos: V3;
  tex?: string;
  tint?: THREE.ColorRepresentation;
  rotY?: number;
  texScale?: number;
  cell?: number;
  surface?: Surface;
  collide?: boolean;
  /** 0 = clean, 1 = full grime pass (default 1). */
  grime?: number;
  /** Scales the baked cold bounce only (dark-albedo surfaces need more to stay readable). */
  fill?: number;
  /** Added to the box's UVs (in repeats): lines a texture's rows up with the floor. */
  uvShift?: [number, number];
  /** Rising-damp soot over the bottom 0.8 m of a wall: 0 = the shared damp only. */
  soot?: number;
  /** Per-wall colour drift (value and warmth from a hash of the position), 0..1. */
  vary?: number;
}

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
/**
 * The basin's opening, with a margin: the reflection slivers and the bulb's smear lie on its
 * water, the mirrored room and the window's bands below it, seen only through it.
 */
const BASIN_VIEW = new THREE.Box3(new THREE.Vector3(-5.0, -0.1, 1.0), new THREE.Vector3(-2.0, 0.25, 4.1));
/** Everything a candle moves (flame, floor pools, the alcove's wall glow, its halo) lies within this many metres of its wick (the shrine's floor ring is the widest). */
const CANDLE_VIEW_RADIUS = 2.3;
const _sphere = new THREE.Sphere(new THREE.Vector3(), CANDLE_VIEW_RADIUS);
/*
 * The scene's mix levels are data (scenes.json test_room `tuning`, read once into fields):
 *  - cineStaticDb / cineStaticGlide: in a cutscene the figure's static sits under the score (a
 *    film mix: the drone and the cut tones carry the shot, the static is its texture), eased over
 *    the glide. The rest of the figure's presence (curve, occlusion within 12 m, "[Static roars]"
 *    inside 3 m re-armed past 6 m, the low caption band, snow, its own glow) is ThreatPresence's defaults.
 *  - tvStaticLevel: the TV's static loop. Round 8: 0.05 -> 0.035 (-3 dB): it set the room's
 *    2-7 kHz floor, the band the figure's static must climb out of from 8 m in.
 *  - humLevel, rainLevel: the room's bed (see the fields).
 */
/** This scene's figure, as AudioSystem.setThreatDistance's owner. */
const THREAT_OWNER = 'test_room.figure';
/**
 * The cutscene light (updateCineRim) when an emit gives no payload: offset from Leah
 * (x, absolute height, z), reach, power, colour. A `test_room.cine_rim` payload
 * `{ offset?, reach?, power?, color?, follow?, tube? }` keys it per shot, like a light key in
 * a Level Sequencer (`tube` scales the corridor tube's real light for that shot: a close-up
 * cheats the off-screen key down so the face falls into shadow; back to 1 on the next key
 * or `cine_rim_off`).
 */
const RIM_OFFSET = [0.35, 2.25, -0.7] as const;
const RIM_REACH = 1.9;
const RIM_POWER = 24;
const RIM_COLOR = '#a8d8cc';

// ---- tiny value noise for baked grime (load time only) ----
function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), sx), l(c(0, 1, 0), c(1, 1, 0), sx), sy),
    l(l(c(0, 0, 1), c(1, 0, 1), sx), l(c(0, 1, 1), c(1, 1, 1), sx), sy),
    sz,
  );
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Hermite step; edge0 > edge1 gives a falling ramp. */
const smoothstep = (e0: number, e1: number, x: number) => {
  const k = clamp01((x - e0) / (e1 - e0));
  return k * k * (3 - 2 * k);
};

/**
 * Fake light, prelit into the vertices (ps1Baked, see createPS1Material `baked`):
 * linear light added on top of the four real lights as a fraction of the surface's
 * own colour, Gouraud-interpolated across the cells. PS1 games lit whole rooms this
 * way; here it carries what four real lights cannot: candle pools, the TV's cold
 * spill, the bulb's up-light on the ceiling round its shade, street light washing
 * round the pillar and pipes, and a faint cold bounce so no wall is a dead field.
 */
const _pl = new THREE.Vector3();
/**
 * Brick is the darkest albedo in the room: in shadow it takes this much more of the cold
 * bounce, so unlit brick sits at about 8-10 % luma with its courses still readable.
 */
const BRICK_FILL = 28;
/** Metres per repeat of tex.bricks (16 courses of ~9 cm). */
const BRICK_REPEAT = 1.5;

function bakedLight(bakeList: readonly BakeEmitterDef[], x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3, fill = 1): THREE.Vector3 {
  // faint cold bounce everywhere, more toward the ceiling and on the window's side
  const hi = clamp01(y / 3);
  // the corridor takes less, and its last four metres almost none: the boarded door is
  // found by the red lamp's pool alone, out of a void
  const room = z > -4 ? 1 : 0.45 * (1 - 0.85 * smoothstep(-13.5, -16.8, z));
  const bounce = room * (0.4 + 0.6 * hi) * (ny < -0.5 ? 1.1 : ny > 0.5 ? 0.55 : 1) * (0.8 + 0.2 * clamp01((z + 4) / 8));
  // extra fill (dark brick) only where the window's real light does not already reach
  if (fill !== 1) {
    const wx = x + 3.8;
    const wy = y - 2.1;
    const wz = z - 3.3;
    fill = 1 + (fill - 1) * smoothstep(2.2, 6, Math.sqrt(wx * wx + wy * wy + wz * wz));
  }
  out.set(0.026 * bounce * fill, 0.042 * bounce * fill, 0.055 * bounce * fill);
  // the candles, the TV, the door's sodium, the bulb's up-light and bounce, the window (scenes.json test_room bake)
  bakeEmitters(bakeList, x, y, z, nx, ny, nz, out);
  return out;
}

export default class TestRoom extends BaseScene {
  private batches = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private ownTextures: THREE.Texture[] = [];

  private bulb!: THREE.SpotLight;
  private bulbRig!: THREE.Group;
  private bulbMat!: THREE.MeshLambertMaterial;
  /** Under the round junction box screwed to the joist (model.prop.ceiling_services). */
  private readonly bulbPivot = new THREE.Vector3(0.3, 2.74, -0.45);
  private readonly bulbDrop = 0.29;
  // the four real lights' rest values (scenes.json test_room lights; their flicker is this file's)
  private readonly bulbPower = this.lightDef('bulb').intensity;
  private readonly windowPower = this.lightDef('window').intensity;
  /** The room's baked fill (scenes.json test_room bake). */
  private readonly bakeList: readonly BakeEmitterDef[] = this.def.bake ?? [];
  private tube!: THREE.PointLight;
  private tubeMat!: THREE.MeshLambertMaterial;
  private windowLight!: THREE.PointLight;
  private windowMat!: THREE.MeshLambertMaterial;
  /** The barred window's glowing pane (it shudders when the scare library's windowSlam hits it). */
  private windowPane!: THREE.Mesh;
  /** The scare library's demos (scares.json test_*): a figure outside the window, one for the door's glass. */
  private slamFigure!: THREE.Object3D;
  private glassFigure!: THREE.Object3D;
  /** The unfold demo's soul eater (scares.json test_unfold): put behind her by the scare, its take started on show. */
  private eater!: THREE.Object3D;
  private eaterMixer: THREE.AnimationMixer | null = null;
  private eaterAction: THREE.AnimationAction | null = null;
  /** The corridor figure's chest screen and the picture the screenFlash demo (scares.json test_screen) cuts onto it. */
  private figScreen: THREE.Mesh | null = null;
  private figPicture: { image: THREE.Mesh; material: THREE.MeshLambertMaterial } | null = null;
  private red!: THREE.PointLight;
  private redMat!: THREE.MeshLambertMaterial;
  private ledMat!: THREE.MeshLambertMaterial;
  private waterTex!: THREE.Texture;
  private drop!: THREE.Mesh;
  private rings: THREE.Mesh[] = [];
  private ringMats: THREE.MeshLambertMaterial[] = [];
  /** Game time the last drop landed (the rings are timed from it). */
  private dropLandedAt = -10;
  /** This frame's ripple stir (0..1 after a drop lands), its tremble (0 with REDUCE FLASHING) and the car sweep (0..1): beforeRender reads them. */
  private stir = 0;
  private tremble = 0;
  private car = 0;
  private figureHead: THREE.Object3D | null = null;
  private headRest = new THREE.Euler();
  private t = 0;

  // fake light: candle flames and additive pools (see buildGlows)
  /** Each candle's flame (a little mesh at the wick) and the pools its light throws, moved with it. */
  private candles: { wick: THREE.Vector3; geos: THREE.BufferGeometry[]; flame?: THREE.Mesh; pools: THREE.Mesh[]; halo?: THREE.Mesh; tip: THREE.Vector3; phase: number }[] = [];
  private flameMat!: THREE.MeshLambertMaterial;
  private candleGlowMat!: THREE.MeshLambertMaterial;
  /** Halo sprites round the practical lights (bulb, tube, candles, red lamp): camera-facing dithered glows. */
  private halos: { mesh: THREE.Mesh; at: THREE.Vector3; axis?: THREE.Vector3 }[] = [];
  private bulbHaloMat!: THREE.MeshLambertMaterial;
  private tubeHaloMat!: THREE.MeshLambertMaterial;
  private candleHaloMat!: THREE.MeshLambertMaterial;
  private redHaloMat!: THREE.MeshLambertMaterial;
  private tvGlowMat!: THREE.MeshLambertMaterial;
  private candleWallMat!: THREE.MeshLambertMaterial;
  private tubeGlowMat!: THREE.MeshLambertMaterial;
  private redPoolMat!: THREE.MeshLambertMaterial;
  private reflMat!: THREE.MeshLambertMaterial;
  /** The window's ripple slivers on the water: three sets drifting against each other. */
  private refls: THREE.Mesh[] = [];
  private readonly reflBase = 0.15;
  private bulbRefl!: THREE.Mesh;
  private bulbReflMat!: THREE.MeshLambertMaterial;
  /** The basin's reflection: the mirrored walls, window and ceiling under the water (buildReflection), wobbled by the ripples. */
  private mirrorMeshes: THREE.Mesh[] = [];
  private mirrorPane!: THREE.Mesh;
  /** Ripple bands the mirrored window is cut into, and their rest positions (local x is along the pane). */
  private readonly paneBands = 7;
  private paneRest!: Float32Array;
  /** While set, piece()/fold()/prop() build mirror-image geometry (no colliders) into the reflection batches. */
  private mirrorMode = false;
  /** The water's surface: the mirror plane of the reflection. */
  private readonly waterY = 0.05;
  private bulbPoolMat!: THREE.MeshLambertMaterial;
  private doorFanMat!: THREE.MeshLambertMaterial;
  private doorLeakMat!: THREE.MeshLambertMaterial;
  private doorGlassMat!: THREE.MeshLambertMaterial;
  /** 0..1: the door's wired glass gone from lamp-lit to a dark mirror (while test_reflection runs). */
  private glassMirror = 0;
  private readonly doorFan = 0.3;
  private readonly doorLeak = 0.75;
  private readonly doorGlass = 0.5;
  /** Now and then something stands outside the locked door: when it last did, and next will. */
  private doorShadowAt = -10;
  private doorShadowNext = 25;
  private readonly bulbPool = 0.85;
  private readonly tubeGlow = 0.6;
  private readonly candleGlow = 0.4;
  private readonly tvGlow = 0.24;
  private readonly candleWall = 0.22;

  // the figure and the sounds that hang off it
  private readonly figurePos = new THREE.Vector3(0.42, 1.36, -7.6); // the chest screen (sound source) height
  /** The live batten's z: just in front of the figure's chest, over its head (see buildLights). */
  private readonly tubeZ = -7.5;
  /** The batten's diffuser centre (its SOCKET_Light), the halo's axis point. */
  private readonly tubeAt = new THREE.Vector3();
  /** The emergency lamp's lens (SOCKET_Light). */
  private readonly redAt = new THREE.Vector3();
  /** Red lamp: power and reach (a pool on the door and the floor under it, not a 6 m flood). */
  private readonly redPower = this.lightDef('red').intensity;
  private figureStatic: AudioHandle | null = null;
  /** The figure's presence (static by distance, occlusion, step dip, captions, snow, glow). */
  private threat!: ThreatPresence;
  /** The threat swell over the figure's hiss (one-shot), and when it started. */
  private swell: AudioHandle | null = null;
  private swellAt = -1;
  /**
   * The swell's trigger (scenes.json test_room_static_caption) has fired;
   * it plays (and its caption shows) once the figure is in clear line of sight, in play.
   */
  private swellPending = false;
  /** Takes the swell's "[Static hisses]" down (a cutscene starting covers it with its own captions). */
  private swellCaption: (() => void) | null = null;
  private tubeBuzzPos = new THREE.Vector3();
  private hum: AudioHandle | null = null;
  private rain: AudioHandle | null = null;
  private sirenHi: AudioHandle | null = null;
  private sirenLo: AudioHandle | null = null;
  private sirenAt = 0;
  private sirenNext = 0;
  private sirenPhase = -1;
  private nextHumTick = 0;
  private prevDrip = 0;
  private headTurned = false;
  private staticCaptioned = false;
  private buzzCaptioned = false;
  private staticCaptionAt = -1e9;
  /** Ambient captions wait here: the scene shows one at a time (threats skip the queue). */
  private capQueue: string[] = [];
  private capBusyUntil = 0;
  /** Event subscriptions made in enter(), released in exit(). */
  private calm = false;
  private tubeBuzz: AudioHandle | null = null;
  private tvStatic: AudioHandle | null = null;
  /**
   * Round 6: 0.18 -> 0.145 (-2 dB), so the figure's static can take over from it without crowding Leah's ceiling.
   * Round 8: -> 0.062 (-7.4 dB): the run's headroom came out of Leah's walk (-2.5 dB), and a crouched
   * step must still sit 5-6 dB over the room's bed (the hum is most of it): a quieter room, not a clipped run.
   */
  private readonly humLevel = this.tuningValue('humLevel', 0.062);
  /** The distant rain loop (P2 round 2: 0.03 -> 0.04 with its new 1.1 kHz low-pass: the same weight, out of the static's band). */
  private readonly rainLevel = this.tuningValue('rainLevel', 0.04);
  /** The TV's static loop (volume; see the module comment). */
  private readonly tvStaticLevel = this.tuningValue('tvStaticLevel', 0.035);
  private duck = 1;
  private lastTone = 1;
  private inCorridor = false;
  /** Staged silence: when it started (-1 = none running), and whether it has happened. */
  private silenceAt = -1;
  private silenceDone = false;
  private dropNext = 0;
  /** Jittered schedules (game time): the next drip, tube stutter, brownout, car, head turn. */
  private dripAt = -10;
  private dripNext = 2;
  private stutterAt = -10;
  private stutterNext = 6;
  private stutterLen = 0.6;
  private stutterSeed = 7;
  private brownAt = -10;
  private brownNext = 14;
  private carAt = -10;
  private carNext = 12;
  private carDur = 2.5;
  private headAt = -10;
  private headNext = 20;
  private gutterNext = 0;
  private readonly dropSpots = [
    new THREE.Vector3(-3.6, 1.98, 3.9), // off the window bars
    new THREE.Vector3(-4.1, 1.98, 3.9),
    new THREE.Vector3(4.8, 0.05, -3.75), // the riser's foot
    new THREE.Vector3(0.78, 0.05, -12.5), // under the corridor main
  ];
  private readonly gutterPos = new THREE.Vector3(-3.8, 2.6, 4.8);
  /** Under the rag on the soil pipe's leaking joint (model.prop.ceiling_services). */
  private readonly dripPos = new THREE.Vector3(-3.07, 0.06, 3.5);
  private readonly dripTop = 2.56;
  private readonly headPos = new THREE.Vector3();
  /** Leah's stand-in body (cutscene actor "leah") and the parts her idle moves. */
  private leah: THREE.Object3D | null = null;
  private leahBody: THREE.Object3D | null = null;
  private leahTorso: THREE.Object3D | null = null;
  private leahHead: THREE.Object3D | null = null;
  private leahHip = 0;
  /**
   * The stealth demo (StealthSystem, scenes.json test_room `stealth`): the patrol switch on the east
   * wall (flag test_stealth) brings a suited guard walking the room's middle with a torch, wakes the
   * scanner arch by the door and hands her the dampener (Q). Spotted, the room restarts at its spawn.
   */
  private guard: THREE.Object3D | null = null;
  private guardTakes: Takes | null = null;
  private torch: THREE.Mesh | null = null;
  private torchMat!: THREE.MeshLambertMaterial;
  private gateStripMat!: THREE.MeshLambertMaterial;
  private gateBead!: THREE.Mesh;
  private readonly gate = this.mark('test_scanner');
  private leahAnimated = false;
  private readonly leahHeadRest = new THREE.Euler();
  /**
   * The chase demo (ChaseSystem, scenes.json test_room `chase` / `traversal`): a service loop
   * 40 m east of the room, reached through the boarded door at the corridor's end (interactable
   * test_chase_door: flag test_chase, the dampener hers, the room reloads at spawn `chase`). Two
   * legs joined by a cross passage: a jersey barrier to vault (test_vault), a fallen duct to crawl
   * under, a gap between shelving to squeeze through (test_squeeze), three suits behind wired
   * glass whose static breathes as the eater passes (ScreenBreath). Past the trigger
   * test_chase_go the eater comes through the door behind her; caught, the loop restarts.
   */
  private chaser: THREE.Object3D | null = null;
  private chaserTakes: Takes | null = null;
  private annex = false;
  private readonly breath = new ScreenBreath();
  private readonly annexScreens: { mat: THREE.MeshLambertMaterial; pos: THREE.Vector3 }[] = [];

  /** Preloaded by SceneManager before load() (BaseScene.assets). */
  readonly assets = [
    'tex.concrete', 'tex.wood', 'tex.bricks', 'tex.checker', 'tex.water', 'tex.metal', 'tex.plaster', 'tex.paint', 'tex.rust', 'tex.notice',
    'model.photo', 'model.crate', 'model.door', 'model.figure', 'model.tv', 'model.leah',
    'model.prop.mattress', 'model.prop.holdall', 'model.prop.papers', 'model.prop.chair', 'model.prop.chair_cardigan',
    'model.prop.ceiling_joists', 'model.prop.ceiling_services', 'tex.stains',
    'model.fixture.pendant', 'model.fixture.batten', 'model.fixture.batten_dead', 'model.fixture.emergency', 'model.fixture.candle',
    'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.footstep.wood', 'sfx.hum.test', 'sfx.buzz.tube', 'sfx.static.suit', 'sfx.static.tv', 'sfx.brush.fabric', 'sfx.voice.murmur', 'sfx.phone.ringback',
    'amb.rain.distant', 'sfx.siren.distant', 'sfx.drip', 'sfx.static.crackle', 'sfx.phone.ring', 'sfx.cutscene.drone',
    'sfx.phone.pickup', 'amb.phone.line', 'amb.cine.bed', 'sfx.cine.tone',
    // the scare library's demos and Leah's suit (Q toggles it here)
    ...SCARE_ASSETS, ...SUIT_ASSETS, 'tex.screen.face',
    // the stealth demo (scenes.json test_room stealth): the guard, the scanner gate's sounds, the dampener in her hand
    'model.soul_eater', 'sfx.2_6.unfold', 'sfx.2_7.yank',
    'model.citizen.b', 'model.arms.leah', ...STEALTH_ASSETS, ...DAMPENER_ASSETS,
    // the chase demo (scenes.json test_room chase / traversal): the bed, the vault and the squeeze
    ...CHASE_ASSETS,
  ];

  constructor(ctx: GameContext) {
    super('test_room', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    // our own copy: the cached texture is shared, and we animate its offset
    this.waterTex = ctx.assets.getTexture('tex.water').clone();
    this.waterTex.needsUpdate = true;

    this.buildShell();
    this.buildAlcove();
    this.buildCorridor();
    this.buildDressing();
    this.buildProps();
    this.buildSetDressing();
    this.buildLights();
    this.buildReflection();
    this.buildGlows();
    this.buildStains();
    this.buildStealthDemo();
    this.buildChaseDemo();
    this.flushBatches();
  }

  /**
   * The stealth demo's pieces: the patrol switch (an isolator box on the east wall), the scanner arch
   * over the floor by the door (two steel posts with colliders, a lintel, its field strip and the bead
   * that rides its sweep), and the guard (SK_Citizen_B in its suit, a torch beam from its hand). The
   * guard is placed and turned by StealthSystem (bind); this file plays its walk and colours the gate.
   */
  private buildStealthDemo(): void {
    this.box([0.08, 0.32, 0.22], [4.955, 1.15, -0.4], 'tex.metal', '#5d6658');
    this.box([0.04, 0.13, 0.035], [4.895, 1.1, -0.4], 'tex.metal', '#a8442a');
    this.box([0.012, 0.05, 0.1], [4.91, 1.29, -0.4], 'tex.plaster', '#c4bea6');
    const [gx, , gz] = this.gate.pos;
    for (const dx of [-0.8, 0.8]) {
      this.piece({ size: [0.14, 2.3, 0.24], pos: [gx + dx, 0, gz], tex: 'tex.metal', tint: '#4c524e', cell: 0.6 });
      this.piece({ size: [0.3, 0.03, 0.36], pos: [gx + dx, 0, gz], tex: 'tex.metal', tint: '#34372f', collide: false });
    }
    this.piece({ size: [1.74, 0.22, 0.3], pos: [gx, 2.3, gz], tex: 'tex.metal', tint: '#4c524e', collide: false });
    const strip = this.glow(new THREE.BoxGeometry(1.4, 0.03, 0.06), '#4fb8b0', 1.1);
    strip.position.set(gx, 2.285, gz + 0.05);
    strip.updateMatrix();
    this.gateStripMat = strip.material as THREE.MeshLambertMaterial;
    this.gateBead = this.glow(new THREE.BoxGeometry(0.12, 0.034, 0.07), '#e8fff8', 1.5);
    this.gateBead.matrixAutoUpdate = true;
    this.gateBead.position.set(gx, 2.28, gz + 0.06);

    const guard = this.addModel('model.citizen.b', [0, 0, 0], 0, { name: 'test_guard' });
    guard.visible = false;
    this.guard = guard;
    this.guardTakes = new Takes(guard);
    // the torch's beam: a faint additive cone from its right hand, tipped down a little
    const cone = new THREE.ConeGeometry(0.42, 2.6, 8, 1, true);
    cone.rotateX(-Math.PI / 2);
    cone.translate(0, 0, 1.3);
    this.torchMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffd49a', transparent: true, opacity: 0.1, side: THREE.DoubleSide }));
    this.torchMat.blending = THREE.AdditiveBlending;
    this.torchMat.depthWrite = false;
    this.torch = new THREE.Mesh(cone, this.torchMat);
    this.torch.position.set(-0.22, 1.08, 0.22);
    this.torch.rotation.x = 0.2;
    this.ownGeometry(this.torch, cone);
    guard.add(this.torch);
  }

  /** Per frame: the guard's walk or idle and its torch, the gate's strip by its state (REDUCE FLASHING: no blink). */
  private gateResting = false;

  private updateStealthDemo(dt: number, ctx: GameContext): void {
    const st = ctx.stealth;
    const on = st.active || !!st.spotted;
    const w = st.watcher('test_guard');
    if (this.guard) {
      this.guard.visible = on;
      if (on && w && this.guardTakes) {
        this.guardTakes.play(w.moving ? 'A_Citizen_Walk' : 'A_Citizen_Idle', 0.35);
        this.guardTakes.update(dt);
      }
    }
    if (this.torch) this.torch.visible = on;
    const g = st.watcher('test_gate');
    if (!g || !this.gateStripMat) return;
    const m = this.gateStripMat;
    if (!on) {
      // dormant: set the resting strip once, not every frame (setHex converts the colour space)
      if (!this.gateResting) {
        this.gateResting = true;
        m.emissive.setHex(0x2a5c58);
        m.emissiveIntensity = 0.35;
        this.gateBead.visible = false;
      }
      return;
    }
    this.gateResting = false;
    const calm = ctx.settings.get('reduceFlashing');
    const state = g.state;
    m.emissive.setHex(state === 'alerted' ? 0xe03a28 : state === 'suspicious' ? 0xe0a040 : 0x4fb8b0);
    const pulse = state === 'unaware' || calm ? 1 : 0.75 + 0.25 * Math.sin(this.t * 12);
    m.emissiveIntensity = (g.dampened ? 0.45 : 1.1) * pulse;
    // the bead rides the sweep, from post to post
    const sw = g.def.sweep;
    const off = sw ? (g.look - g.yaw) / (sw.deg / 2) : 0;
    this.gateBead.visible = !g.dampened;
    this.gateBead.position.x = this.gate.pos[0] + 0.62 * Math.max(-1, Math.min(1, off));
  }

  /**
   * The chase demo's loop (all greybox, test room only): leg A runs east from the entry door
   * (x 40..56, z -1..1), a cross passage turns south (x 54..56), leg B runs back west to the exit
   * door (z 5..7). Every obstacle is a visible box with its collider: the barrier (vault), the
   * duct (crawl: its underside at 1.2 m), the shelving either side of the squeeze. Its own
   * batches (`annex:`), so the frustum drops it from the room and the room from it.
   */
  private buildChaseDemo(): void {
    this.annex = true;
    const X0 = 39.9;
    const X1 = 56.1;
    // floor and ceiling over the whole loop; the inner block between the legs is walled
    this.piece({ size: [X1 - X0, 0.2, 8.2], pos: [(X0 + X1) / 2, -0.2, 3], tex: 'tex.concrete', surface: 'concrete', cell: 2, texScale: 2.5 });
    this.piece({ size: [X1 - X0, 0.2, 8.2], pos: [(X0 + X1) / 2, 2.6, 3], tex: 'tex.concrete', collide: false, cell: 3, tint: '#8c877c' });
    const wall = (size: V3, pos: V3, tint = '#9a9488') => this.piece({ size, pos, tex: 'tex.plaster', texScale: 1.5, cell: 2, tint, soot: 0.4 });
    wall([X1 - X0, 2.6, 0.2], [(X0 + X1) / 2, 0, -1.1]); // leg A, north
    wall([X1 - X0, 2.6, 0.2], [(X0 + X1) / 2, 0, 7.1]); // leg B, south
    wall([0.2, 2.6, 8.4], [X1 + 0.1, 0, 3]); // the cross passage's east wall
    wall([0.2, 2.6, 8.4], [X0 - 0.1, 0, 3], '#7c776c'); // the west end (both doors)
    // the inner block: leg A's south wall, leg B's north wall, its east face on the cross passage
    wall([54 - X0, 2.6, 0.2], [(X0 + 54) / 2, 0, 1.1]);
    wall([54 - X0, 2.6, 0.2], [(X0 + 54) / 2, 0, 4.9], '#8e897e');
    wall([0.2, 2.6, 3.6], [53.9, 0, 3]);
    // the doors at the west end: entry (leg A) and exit (leg B), steel in timber frames
    for (const z of [0, 6]) {
      this.piece({ size: [0.04, 2.05, 0.95], pos: [X0 + 0.02, 0, z], tex: 'tex.metal', tint: '#3a3e3c', collide: false, grime: 0.6 });
      for (const dz of [-0.53, 0.53]) this.piece({ size: [0.06, 2.12, 0.1], pos: [X0 + 0.03, 0, z + dz], tex: 'tex.wood', tint: '#5a4c3a', collide: false });
      this.piece({ size: [0.06, 0.1, 1.16], pos: [X0 + 0.03, 2.05, z], tex: 'tex.wood', tint: '#5a4c3a', collide: false });
      this.box([0.04, 0.04, 0.16], [X0 + 0.08, 1.0, z + 0.33], 'tex.metal', '#8a8478');
    }
    // the vault: a jersey barrier across leg A (scenes.json traversal test_vault), hazard band on top
    const v = this.def.traversal?.test_vault;
    if (v) {
      const h = v.height ?? 0.75;
      this.piece({ size: [v.depth, h * 0.35, v.width], pos: [v.pos[0], v.pos[1], v.pos[2]], tex: 'tex.concrete', tint: '#8a877e', cell: 1 });
      this.piece({ size: [v.depth * 0.55, h * 0.65, v.width], pos: [v.pos[0], v.pos[1] + h * 0.35, v.pos[2]], tex: 'tex.concrete', tint: '#8a877e', cell: 1 });
      this.box([v.depth * 0.56, 0.08, v.width * 0.98], [v.pos[0], v.pos[1] + h - 0.06, v.pos[2]], 'tex.metal', '#b08a2a');
    }
    // the crawl: a fallen duct across the cross passage, its underside at 1.2 m (crouch to pass)
    this.piece({ size: [2, 0.45, 0.5], pos: [55, 1.2, 3], tex: 'tex.rust', tint: '#a29888', texScale: 0.9 });
    this.piece({ size: [2, 0.05, 0.56], pos: [55, 1.18, 3], tex: 'tex.metal', tint: '#6d6a60', collide: false });
    // the squeeze: shelving either side of leg B leaves a gap (scenes.json traversal test_squeeze)
    const q = this.def.traversal?.test_squeeze;
    if (q) {
      const half = q.width / 2;
      const shelf = (z0: number, z1: number) => {
        this.piece({ size: [q.depth, 2.1, z1 - z0], pos: [q.pos[0], 0, (z0 + z1) / 2], tex: 'tex.wood', tint: '#6a5a44', cell: 1 });
        for (const y of [0.5, 1.05, 1.6]) this.box([q.depth * 0.98, 0.25, (z1 - z0) * 0.7], [q.pos[0], y, (z0 + z1) / 2], 'tex.plaster', '#8a7e66');
      };
      shelf(4.95, q.pos[2] - half);
      shelf(q.pos[2] + half, 7.05);
    }
    // caged bulbs (their light is baked: scenes.json test_room bake annex_*)
    for (const [x, z] of [[44, 0], [51, 0], [55, 4.6], [52, 6], [44.5, 6]] as const) {
      const g = this.glow(new THREE.BoxGeometry(0.1, 0.12, 0.1), '#ffd28a', 1.6);
      g.position.set(x, 2.42, z);
      g.updateMatrix();
      this.box([0.2, 0.05, 0.2], [x, 2.55, z], 'tex.metal', '#3a3936');
    }
    // windows in the inner block onto dark rooms, a suited figure's chest screen pressed close behind each
    for (const x of [42.5, 45.2, 51.5]) {
      this.piece({ size: [0.9, 0.08, 0.06], pos: [x, 0.95, 4.79], tex: 'tex.wood', tint: '#4a3e30', collide: false });
      this.piece({ size: [0.9, 0.08, 0.06], pos: [x, 1.75, 4.79], tex: 'tex.wood', tint: '#4a3e30', collide: false });
      const mat = this.own(createStaticMaterial('#c8d4d0', 0.7));
      const geo = new THREE.PlaneGeometry(0.5, 0.42);
      const scr = new THREE.Mesh(geo, mat);
      this.ownGeometry(scr, geo);
      scr.position.set(x, 1.33, 4.785);
      scr.rotation.y = Math.PI;
      scr.updateMatrix();
      scr.matrixAutoUpdate = false;
      this.scene.add(scr);
      for (let k = -2; k <= 2; k++) this.box([0.008, 0.72, 0.012], [x + k * 0.18, 1.35, 4.77], 'tex.metal', '#2c2e2c');
      this.annexScreens.push({ mat, pos: new THREE.Vector3(x, 1.33, 4.78) });
    }
    // the eater (SK_SoulEater), shown while the chase runs; ChaseSystem places and turns it
    const ch = this.addModel('model.soul_eater', [0, 0, 0], 0, { name: 'test_chaser' });
    ch.visible = false;
    bareEater(ch);
    ch.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
    this.chaser = ch;
    this.chaserTakes = new Takes(ch);
    this.annex = false;
  }

  /** Per frame: the eater's take while the chase runs, the window suits breathing with its passing. */
  private updateChaseDemo(dt: number, ctx: GameContext): void {
    const c = ctx.chase;
    const on = c.phase === 'running' || c.phase === 'caught';
    if (this.chaser) {
      this.chaser.visible = on;
      const tk = this.chaserTakes;
      if (on && tk) {
        tk.play(tk.has('A_SoulEater_Run') && c.eaterSpeed > 0.5 ? 'A_SoulEater_Run' : 'A_SoulEater_Idle', 0.3);
        tk.update(dt);
      }
    }
    this.breath.update(on ? c.eaterChest : null, this.t, dt, ctx.settings.get('reduceFlashing'));
  }

  // =====================================================================
  // Architecture
  // =====================================================================

  private buildShell(): void {
    const H = 3;
    // ----- floors -----
    // fine cells: the bulb's pool (real light + baked POOLS) needs vertices to land on
    // (in two pieces round the flooded basin: under the water there is only its reflection)
    this.piece({ size: [10, 0.2, 5], pos: [0, -0.2, -1.5], tex: 'tex.concrete', surface: 'concrete', cell: 0.4, texScale: 2.5, uvShift: [0, -0.6] });
    this.piece({ size: [7, 0.2, 3], pos: [1.5, -0.2, 2.5], tex: 'tex.concrete', surface: 'concrete', cell: 0.4, texScale: 2.5, uvShift: [-0.6, -1.0] });
    this.piece({ size: [1.5, 0.2, 1.2], pos: [-5.75, -0.2, -0.5], tex: 'tex.concrete', surface: 'concrete', cell: 0.5 });
    // wood platform, NE corner: one step up, with a worn metal nosing
    this.piece({ size: [3, 0.2, 3], pos: [3.5, 0, -2.5], tex: 'tex.wood', texScale: 1.5, surface: 'wood', cell: 0.75, tint: '#b8a58a' });
    this.piece({ size: [3.02, 0.05, 0.06], pos: [3.5, 0.16, -1.0], tex: 'tex.metal', tint: '#6d6a60', collide: false });
    this.piece({ size: [0.06, 0.05, 3.02], pos: [2.0, 0.16, -2.5], tex: 'tex.metal', tint: '#6d6a60', collide: false });

    // flooded basin, SW corner: the water surface itself (surface 'water'), 3 cm under
    // the kerb. Standing basement water: the value of the wet concrete round it but a step
    // darker, and green-black, not blue (silt, rust and oil in it). Its body is the slow
    // dark swell of tex.water; what makes it read as water is what lies ON it: the
    // window's broken reflection, the bulb's smear, the drip's rings, scum against the
    // kerb, the dark wet rim on the concrete (buildGlows, buildStains)
    // It is not opaque: under it lies the mirror image of the walls, the window and the
    // ceiling round the basin (buildReflection), so the reflection moves with the eye
    this.ownMat(createPS1Material({ map: this.waterTex, color: '#a4c886', vertexColors: true, transparent: true, opacity: 0.74 }), 'water');
    this.piece({ size: [3, 0.05, 3], pos: [-3.5, 0, 2.5], tex: 'water', surface: 'water', cell: 0.5, grime: 0.3 });
    // basin kerb: low, chipped, walkable, and soaked dark where the water laps it
    this.piece({ size: [3.2, 0.08, 0.12], pos: [-3.5, 0, 0.94], tex: 'tex.concrete', tint: '#6a6a64', surface: 'concrete' });
    this.piece({ size: [0.12, 0.08, 3.1], pos: [-1.94, 0, 2.5], tex: 'tex.concrete', tint: '#6a6a64', surface: 'concrete' });

    // ----- ceiling and beams (visual only, above head height) -----
    // the boards of the floor above, laid across the joists (model.prop.ceiling_joists)
    this.piece({ size: [10, 0.2, 8], pos: [0, H, 0], tex: 'tex.wood', texScale: 1.2, collide: false, cell: 0.5, tint: '#9a8c7a' });
    for (const z of [-2.2, 1.8]) this.piece({ size: [10, 0.28, 0.35], pos: [0, H - 0.28, z], tex: 'tex.concrete', collide: false, tint: '#9a968c' });

    // ----- walls -----
    // real brick: ~9 cm courses (1.5 m per 16-course repeat). Every wall drifts a little
    // in value and warmth so the tile does not repeat wall to wall, and the bottom 0.8 m
    // is blackened by rising damp and soot (half-metre cells: the gradient needs vertices)
    const brick = (size: V3, pos: V3, _cell = 0.5, tint: THREE.ColorRepresentation = '#ffffff') =>
      this.piece({ size, pos, tex: 'tex.bricks', texScale: BRICK_REPEAT, cell: 0.5, tint, fill: BRICK_FILL, soot: 0.5, vary: 1, uvShift: [hash3(Math.round(pos[0] * 10), Math.round(pos[2] * 10), 77), 0] });
    // east: dirty off-white and sick-green tiles to shoulder height (the affine
    // warping test), a bullnose capping row, nicotine plaster above. The flood
    // left a tide line: below it the tiles are stained dark and green.
    // One texture repeat is the whole tiled height (8 rows of ~17 cm tiles), shifted so
    // its bottom row sits on the floor: the rising damp, the wider black grout and the
    // flood's tide line are painted into the texture's lower rows (tex.checker).
    const tileH = 1.4;
    this.piece({ size: [0.2, tileH, 8], pos: [5.1, 0, 0], tex: 'tex.checker', texScale: tileH, uvShift: [0, 0.5], cell: 0.7, grime: 0.7, tint: '#d8d4cc' });
    this.piece({ size: [0.2, H - tileH, 8], pos: [5.1, tileH, 0], tex: 'tex.plaster', texScale: 1.5, cell: 1.0, tint: '#9a9078' });
    this.piece({ size: [0.04, 0.05, 8], pos: [4.985, tileH - 0.02, 0], tex: 'tex.checker', texScale: 0.75, tint: '#8a8272', collide: false, grime: 0.6 });
    brick([10.4, H, 0.2], [0, 0, 4.1], 0.5); // south: the window light is 0.7 m from it
    // north wall with a 2 m gap for the corridor: soot-dark brick, so the
    // brightest thing seen through the portal is the figure's chest
    const sooty = '#a3a6a8';
    brick([4, H, 0.2], [-3, 0, -4.1], 0.5, sooty); // fine cells: the shrine candle's wash lands on them
    brick([4, H, 0.2], [3, 0, -4.1], 1.25, sooty);
    brick([2, 0.4, 0.2], [0, 2.6, -4.1], 1.25, '#8c8f92'); // lintel
    // west wall with a 1.2 m alcove opening at z -1.1..0.1
    brick([0.2, H, 2.9], [-5.1, 0, -2.55]);
    brick([0.2, H, 3.9], [-5.1, 0, 2.05]);
    brick([0.2, 1.25, 1.2], [-5.1, 1.75, -0.5]); // brickwork over the duct

    // skirting kerb (dark, wet) along the room walls
    const kerb = '#55524b';
    this.piece({ size: [10, 0.14, 0.05], pos: [0, 0, 3.975], tex: 'tex.concrete', tint: kerb, collide: false });
    this.piece({ size: [4, 0.14, 0.05], pos: [-3, 0, -3.975], tex: 'tex.concrete', tint: kerb, collide: false });
    this.piece({ size: [1.0, 0.14, 0.05], pos: [1.5, 0, -3.975], tex: 'tex.concrete', tint: kerb, collide: false });
    this.piece({ size: [0.05, 0.14, 2.9], pos: [-4.975, 0, -2.55], tex: 'tex.concrete', tint: kerb, collide: false });
    this.piece({ size: [0.05, 0.14, 0.9], pos: [-4.975, 0, 3.55], tex: 'tex.concrete', tint: kerb, collide: false });
    this.piece({ size: [0.05, 0.14, 8], pos: [4.975, 0, 0], tex: 'tex.concrete', tint: kerb, collide: false });

    // corridor mouth: a painted timber architrave around the opening
    const trim = '#6e6250';
    this.piece({ size: [0.12, 2.6, 0.06], pos: [-1.06, 0, -3.97], tex: 'tex.wood', tint: trim, collide: false });
    this.piece({ size: [0.12, 2.6, 0.06], pos: [1.06, 0, -3.97], tex: 'tex.wood', tint: trim, collide: false });
    this.piece({ size: [2.24, 0.12, 0.06], pos: [0, 2.54, -3.97], tex: 'tex.wood', tint: trim, collide: false });
  }

  private buildAlcove(): void {
    // alcove walls (1.5 deep) and its low steel ceiling: no standing up inside
    this.piece({ size: [1.5, 3, 0.2], pos: [-5.75, 0, -1.2], tex: 'tex.bricks', texScale: BRICK_REPEAT, cell: 0.5, tint: '#9a8f86', soot: 0.5, vary: 1 });
    this.piece({ size: [1.5, 3, 0.2], pos: [-5.75, 0, 0.2], tex: 'tex.bricks', texScale: BRICK_REPEAT, cell: 0.5, tint: '#9a8f86', soot: 0.5, vary: 1 });
    this.piece({ size: [0.2, 3, 1.6], pos: [-6.6, 0, -0.5], tex: 'tex.bricks', texScale: BRICK_REPEAT, cell: 0.5, tint: '#9a8f86', soot: 0.5, vary: 1 });
    this.piece({ size: [1.5, 0.15, 1.2], pos: [-5.75, 1.3, -0.5], tex: 'tex.rust', tint: '#8a8a8a' });

    // ventilation duct along the west wall; its underside at 1.2 m blocks the
    // alcove opening (crouch to pass). Turns up into the ceiling at the south end.
    // old galvanised steel gone to rust: it lintels the alcove, so it must sit
    // back in value against the brick, not read as a grey slab
    const duct = '#a29888';
    // (a little more of the cold bounce than plain metal: unlit it read as a black slab)
    this.piece({ size: [0.42, 0.55, 4.6], pos: [-4.99, 1.2, -1.3], tex: 'tex.rust', tint: duct, texScale: 0.9, fill: 30 });
    this.piece({ size: [0.42, 1.25, 0.55], pos: [-4.99, 1.75, 1.275], tex: 'tex.rust', tint: duct, texScale: 0.9, collide: false });
    this.piece({ size: [0.42, 0.55, 0.55], pos: [-4.99, 1.2, 1.275], tex: 'tex.rust', tint: duct, texScale: 0.9 });
    // seams / flanges
    for (const z of [-3.3, -2.1, -1.15, 0.15, 1.0]) this.piece({ size: [0.46, 0.6, 0.05], pos: [-4.99, 1.175, z], tex: 'tex.rust', tint: '#8c7d70', collide: false });
    this.piece({ size: [0.46, 0.05, 0.6], pos: [-4.99, 2.2, 1.275], tex: 'tex.rust', tint: '#8c7d70', collide: false });
    // its face broken up: a standing seam along the middle, an angle-iron lip along the
    // bottom that catches the candle from below, riveted hangers, a cold-water pipe
    // clipped along the top and a pale inspection plate, so the lintel over the alcove
    // reads as an old duct and not a featureless band
    this.piece({ size: [0.03, 0.025, 4.6], pos: [-4.765, 1.46, -1.3], tex: 'tex.metal', tint: '#c4baa6', collide: false, grime: 0.4, fill: 40 });
    this.piece({ size: [0.05, 0.035, 4.6], pos: [-4.77, 1.2, -1.3], tex: 'tex.metal', tint: '#d8b890', collide: false, grime: 0.3, fill: 40 });
    for (const z of [-2.7, -1.6, -0.5, 0.6]) {
      this.box([0.02, 0.62, 0.035], [-4.77, 1.47, z], 'tex.metal', '#4a4640'); // hanger strap
      for (const ry of [1.27, 1.62]) this.box([0.012, 0.018, 0.018], [-4.758, ry, z], 'tex.metal', '#b0a690'); // rivets
    }
    this.cylinder([-4.74, 1.68, -1.3], 0.03, 4.6, '#8a9094', 'tex.metal', Math.PI / 2);
    for (const z of [-3.1, -1.9, -0.7, 0.4]) this.box([0.05, 0.07, 0.025], [-4.74, 1.68, z], 'tex.metal', '#3a3936'); // pipe clips
    this.box([0.006, 0.12, 0.2], [-4.767, 1.32, -0.95], 'tex.plaster', '#b8b09a'); // inspection plate
    // grille on the duct face, rust weeping from it
    this.piece({ size: [0.03, 0.3, 0.5], pos: [-4.765, 1.32, -2.7], tex: 'tex.rust', tint: '#444', collide: false });

    // TEST-ONLY greybox props (runtime-generated, test room only; real props are
    // Blender-built SM_ meshes under art/props/, placed in buildSetDressing):
    // someone sleeps in here: a bedroll, newspapers, a stub of candle
    // (a striped blanket, a rolled coat for a pillow, yesterday's paper, a
    // candle stub in a jar lid, a tin mug: readable shapes, not a heap)
    this.piece({ size: [0.55, 0.1, 1.05], pos: [-6.05, 0, -0.45], tex: 'tex.plaster', tint: '#8a5440', collide: false });
    for (const z of [-0.75, -0.45, -0.15]) this.piece({ size: [0.56, 0.012, 0.07], pos: [-6.05, 0.1, z], tex: 'tex.plaster', tint: '#c8b48a', collide: false, grime: 0.5 });
    this.piece({ size: [0.3, 0.03, 0.9], pos: [-5.86, 0.1, -0.42], tex: 'tex.plaster', tint: '#6a3c30', collide: false, rotY: 0.06 }); // blanket turned back
    this.cylinder([-6.05, 0.17, -0.97], 0.1, 0.5, '#3c4048', 'tex.plaster', 0, 0, Math.PI / 2); // rolled coat
    this.piece({ size: [0.38, 0.03, 0.28], pos: [-5.5, 0, -0.1], tex: 'tex.plaster', tint: '#d0c8ac', collide: false, rotY: 0.3 });
    this.piece({ size: [0.2, 0.012, 0.26], pos: [-5.38, 0.03, -0.2], tex: 'tex.plaster', tint: '#bab296', collide: false, rotY: -0.4 });
    this.cylinder([-5.5, 0.008, -0.85], 0.06, 0.016, '#6a6a64', 'tex.metal'); // jar lid
    this.cylinder([-5.3, 0.05, -0.62], 0.035, 0.1, '#7c8a8c', 'tex.metal'); // tin mug
    this.candle(-5.5, 0.016, -0.85, 0.1);
  }

  /**
   * A candle stub and its flame. The flame meshes, the warm floor/wall pools
   * and the flicker are gathered in buildGlows(); the pool on walls and props
   * is baked (POOLS).
   */
  private candle(x: number, y: number, z: number, h: number): void {
    // SM_CandleStub (10 cm, burnt down crooked), squashed to this stub's height; its
    // SOCKET_Flame is the wick tip
    const k = h / 0.1;
    const parts = this.prop('model.fixture.candle', [x, y, z], (this.candles.length * 137) % 360, false, false, [1, k, 1]);
    // the flame is built round the wick (its own origin) so it can lean and stretch
    const g = new THREE.BoxGeometry(0.022, 0.05, 0.022).toNonIndexed();
    g.translate(0, 0.03, 0);
    const core = new THREE.BoxGeometry(0.01, 0.02, 0.01).toNonIndexed();
    core.translate(0, 0.015, 0);
    const wick = parts.sockets.get('Flame') ?? new THREE.Vector3(x, y + h, z);
    this.candles.push({ wick, tip: wick.clone().setY(wick.y + 0.03), geos: [g, core], pools: [], phase: this.candles.length * 2.3 + 0.7 });
  }

  private buildCorridor(): void {
    const z0 = -4;
    const L = 14;
    const zc = z0 - L / 2;
    this.piece({ size: [2, 0.2, L], pos: [0, -0.2, zc], tex: 'tex.concrete', surface: 'concrete', cell: 1.0, texScale: 2.5 });
    this.piece({ size: [2, 0.2, L], pos: [0, 2.6, zc], tex: 'tex.concrete', collide: false, cell: 0.75, tint: '#9c978a' });
    // walls: bruise-blue paint to 1.1 m, nicotine plaster above, a dado rail between
    for (const sx of [-1, 1]) {
      this.piece({ size: [0.2, 1.1, L], pos: [sx * 1.1, 0, zc], tex: 'tex.paint', texScale: 1.5, cell: 1.0 });
      this.piece({ size: [0.2, 1.5, L], pos: [sx * 1.1, 1.1, zc], tex: 'tex.plaster', texScale: 1.5, cell: 1.0 });
      this.piece({ size: [0.04, 0.06, L], pos: [sx * 0.985, 1.08, zc], tex: 'tex.wood', tint: '#5a4c3a', collide: false });
    }
    // the rusted main weeps down the east wall: rust-brown runs from just under the
    // pipe, each a wide head narrowing to a thin tail, some stopping short of the
    // dado, one running over it
    for (let i = 0; i < 11; i++) {
      const z = -4.6 - i * 1.22 - hash3(i, 3, 1) * 0.5;
      const len = 0.35 + hash3(i, 5, 2) * (i % 4 === 1 ? 1.45 : 0.9);
      const w = 0.04 + hash3(i, 7, 3) * 0.05;
      const top = 2.4 - hash3(i, 9, 4) * 0.06;
      const tint = i % 3 === 0 ? '#8a5a38' : '#b07848';
      this.box([0.004, len * 0.35, w * 1.6], [0.998, top - len * 0.175, z], 'tex.plaster', tint, 0, 0, 0);
      this.box([0.004, len, w * 0.6], [0.997, top - len * 0.5, z + (hash3(i, 11, 5) - 0.5) * 0.01], 'tex.plaster', tint, 0, 0, 0);
    }
    // scuffs at skirting height, both walls: black heel and trolley marks, and a few
    // scrapes where the paint has come off down to the grey primer
    for (let i = 0; i < 22; i++) {
      const sx = i & 1 ? 1 : -1;
      const z = -4.4 - hash3(i, 13, 6) * 13.2;
      const y = 0.07 + hash3(i, 15, 7) * 0.3;
      const len = 0.08 + hash3(i, 17, 8) * 0.42;
      const h = 0.012 + hash3(i, 19, 9) * 0.04;
      const pale = hash3(i, 21, 10) > 0.72;
      this.box([0.003, h, len], [sx * 0.998, y, z], 'tex.plaster', pale ? '#6c767c' : '#15181a', (hash3(i, 23, 11) - 0.5) * 0.25, 0, 0);
    }

    // dead end: a boarded doorway in the end wall
    this.piece({ size: [2.4, 2.6, 0.2], pos: [0, 0, -18.1], tex: 'tex.plaster', texScale: 1.5, cell: 0.5 });
    this.piece({ size: [0.95, 2.0, 0.02], pos: [0, 0, -17.995], tex: 'tex.metal', tint: '#101214', collide: false, grime: 0 });
    for (const sx of [-1, 1]) this.piece({ size: [0.1, 2.08, 0.05], pos: [sx * 0.52, 0, -17.98], tex: 'tex.wood', tint: '#6a5a44', collide: false });
    this.piece({ size: [1.14, 0.1, 0.05], pos: [0, 2.04, -17.98], tex: 'tex.wood', tint: '#6a5a44', collide: false });
    for (const [y, a] of [[0.45, 0.18], [1.05, -0.12], [1.6, 0.25]] as const) {
      this.box([1.2, 0.16, 0.035], [0, y, -17.945], 'tex.wood', '#9a8466', 0, 0, a);
    }
    // hazard tape across the boards (rare bright colour)
    this.box([1.25, 0.05, 0.01], [0, 1.3, -17.92], 'tex.metal', '#c8a020', 0, 0, -0.35);
    this.box([1.25, 0.05, 0.01], [0, 1.3, -17.915], 'tex.metal', '#c8a020', 0, 0, 0.3);

    // services along the ceiling: a rusted main and a thin conduit
    this.cylinder([0.78, 2.42, -11], 0.07, L, '#a07a5a', 'tex.rust', Math.PI / 2);
    this.cylinder([-0.86, 2.5, -11], 0.025, L, '#80868a', 'tex.metal', Math.PI / 2);
    for (let z = -5; z > -18; z -= 2.2) {
      this.box([0.22, 0.16, 0.04], [0.85, 2.44, z], 'tex.metal', '#3a3a38');
      this.box([0.06, 0.12, 0.04], [-0.88, 2.5, z], 'tex.metal', '#3a3a38');
    }
    // a loose cable sagging out of the conduit, hanging into the dark
    this.catenary([-0.86, 2.5, -10.6], [-0.86, 2.5, -12.4], 0.35, 0.012, '#151515', 7);
    this.cylinder([-0.6, 2.25, -12.9], 0.01, 0.7, '#151515', 'tex.metal', 0, 0, 0.25);

    // (the dying tube's batten is placed in buildLights) a second batten, dead: its
    // diffuser gone, the bare tube hanging out of one lampholder (SM_FluorescentBatten_Dead)
    this.prop('model.fixture.batten_dead', [0, 2.6, -13.6], 0, false);

    // TEST-ONLY greybox props (runtime-generated, test room only):
    // a mop bucket by the mouth, crumpled paper
    this.cylinder([-0.6, 0.17, -5.0], 0.17, 0.34, '#8c7a2c', 'tex.plaster');
    this.collision.addBox({ min: new THREE.Vector3(-0.78, 0, -5.18), max: new THREE.Vector3(-0.42, 0.34, -4.82), name: 'bucket' });
    this.cylinder([-0.7, 0.75, -5.2], 0.014, 1.35, '#6b5a40', 'tex.wood', -0.32, 0, 0.22);
    this.piece({ size: [0.26, 0.04, 0.2], pos: [0.55, 0, -12.2], tex: 'tex.plaster', tint: '#b0a68c', collide: false, rotY: 0.7 });
    this.piece({ size: [0.18, 0.05, 0.16], pos: [-0.5, 0, -15.3], tex: 'tex.plaster', tint: '#9c937c', collide: false, rotY: -0.4 });
  }

  // =====================================================================
  // Set dressing
  // =====================================================================

  private buildDressing(): void {
    // ----- pipes: a rusted main along the north wall, cold-water line under it -----
    this.cylinder([0, 2.72, -3.78], 0.075, 10, '#a27c5c', 'tex.rust', 0, 0, Math.PI / 2);
    this.cylinder([0, 2.52, -3.86], 0.035, 10, '#8a9094', 'tex.metal', 0, 0, Math.PI / 2);
    for (const x of [-4, -2, 2, 4]) this.box([0.05, 0.3, 0.2], [x, 2.55, -3.9], 'tex.metal', '#3a3936');
    // riser in the NE corner, valve wheel
    this.cylinder([4.82, 1.5, -3.8], 0.075, 3, '#a27c5c', 'tex.rust');
    this.cylinder([4.68, 1.3, -3.8], 0.11, 0.025, '#7a2a20', 'tex.metal', 0, 0, Math.PI / 2);
    // south wall: pipe over the basin with a leaking elbow dropping into it
    this.cylinder([-3.1, 2.62, 3.8], 0.06, 3.8, '#a27c5c', 'tex.rust', 0, 0, Math.PI / 2);
    this.cylinder([-2.4, 2.32, 3.8], 0.06, 0.6, '#a27c5c', 'tex.rust');
    this.cylinder([-2.4, 2.02, 3.68], 0.055, 0.26, '#8a5a3c', 'tex.rust', Math.PI / 2);
    this.box([0.16, 0.16, 0.16], [-2.4, 1.94, 3.8], 'tex.rust', '#6c4a34');

    // ----- barred basement window over the basin (pane glows: buildLights) -----
    const wx = -3.8;
    const wy = 2.05;
    this.box([1.26, 0.07, 0.12], [wx, wy - 0.07, 3.96], 'tex.concrete', '#7c7a72'); // sill
    this.box([1.26, 0.06, 0.06], [wx, wy + 0.6, 3.97], 'tex.metal', '#2a2b2a');
    for (const dx of [-0.6, 0.6]) this.box([0.06, 0.66, 0.06], [wx + dx, wy, 3.97], 'tex.metal', '#2a2b2a');
    for (const dx of [-0.3, 0, 0.3]) this.box([0.025, 0.6, 0.025], [wx + dx, wy, 3.94], 'tex.metal', '#1a1a1a');
    this.box([1.2, 0.02, 0.02], [wx, wy + 0.3, 3.95], 'tex.metal', '#1a1a1a');

    // ----- fuse box on the west wall, conduit up, cable across to the bulb -----
    this.box([0.14, 0.62, 0.48], [-4.93, 1.05, 2.4], 'tex.metal', '#6f7a6c');
    this.box([0.02, 0.56, 0.02], [-4.855, 1.08, 2.4], 'tex.metal', '#2a2a2a');
    this.box([0.03, 0.06, 0.04], [-4.85, 1.3, 2.56], 'tex.metal', '#a49c84'); // latch
    this.box([0.01, 0.1, 0.14], [-4.855, 1.5, 2.3], 'tex.plaster', '#c4bea6'); // warning label
    // (its conduit up the wall and across the ceiling to the bulb is part of the
    // authored ceiling services: model.prop.ceiling_services)

    // ----- around the locked door: frame, dirt ----
    this.piece({ size: [0.06, 2.16, 0.1], pos: [4.97, 0, 1.0], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.piece({ size: [0.06, 2.16, 0.1], pos: [4.97, 0, 2.0], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.piece({ size: [0.06, 0.1, 1.1], pos: [4.97, 2.06, 1.5], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.box([0.05, 0.18, 0.12], [4.975, 1.25, 2.3], 'tex.metal', '#2d2f2c'); // dead intercom
    // a sliver of sodium light leaking under the door
    const gap = this.glow(new THREE.BoxGeometry(0.3, 0.004, 0.86), '#c89048', 0.6, 0.4);
    gap.position.set(4.78, 0.004, 1.5);
    gap.updateMatrix();

    // ----- the pillar: a public notice, pasted up years ago and left to rot -----
    // STAY BRIGHT. STAY SAFE. over a faceless suited figure (tex.notice); its
    // bottom corner is torn away and the damp has run down through it
    const px = 1.6;
    const pz = -0.69;
    this.box([0.42, 0.42, 0.006], [px, 1.5, pz], 'tex.notice', '#d8d0bc', 0, 0, 0.035);
    this.box([0.1, 0.07, 0.004], [px - 0.17, 1.735, pz + 0.006], 'tex.notice', '#b8ad90', 0.45, 0, -0.4); // top corner lifting off
    // rust-black stain running down the pillar
    this.box([0.12, 0.9, 0.004], [px - 0.18, 0.5, pz], 'tex.concrete', '#2c2a26');

    // ----- puddles: a wet trail toward the corridor -----
    let seed = 3;
    const puddle = (w: number, d: number, x: number, z: number, r = 0) => {
      // ragged flat polygon, lying on the floor
      const g = new THREE.CircleGeometry(0.5, 11);
      const p = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let i = 1; i < p.count; i++) {
        const k = 0.65 + 0.5 * hash3(seed, i % 11, 7);
        p.setXY(i, p.getX(i) * k * w, p.getY(i) * k * d);
        uv.setXY(i, p.getX(i) * 0.6, p.getY(i) * 0.6);
      }
      uv.setXY(0, 0, 0);
      seed++;
      this.fold(g, [x, 0.004, z], 'puddle', '#ffffff', -Math.PI / 2, r, 0, 0.3);
    };
    puddle(1.5, 0.9, 0.9, 1.3, 0.3);
    puddle(0.8, 0.5, -0.4, -2.6, -0.4);
    puddle(1.1, 0.6, 0.2, -7.6, 0.1);
    puddle(0.7, 1.4, -0.3, -12.8);
    puddle(1.6, 0.9, 0.1, -16.9);
    // scum on the basin: a skin of grey froth and a few bits of rubbish caught
    // against the kerb, where the water barely moves
    const scum: [number, number, number, number, number][] = [
      [-2.12, 1.12, 0.22, 0.09, 0.4], [-2.05, 1.5, 0.1, 0.16, -0.2], [-2.5, 1.06, 0.14, 0.06, 0.1],
      [-2.08, 2.2, 0.08, 0.12, 0.7], [-3.1, 1.08, 0.09, 0.05, -0.5], [-2.3, 1.25, 0.05, 0.04, 0.9],
    ];
    for (const [x, z, w, d, r] of scum) this.box([w, 0.004, d], [x, 0.052, z], 'tex.plaster', '#2e3028', 0, r, 0);
    this.box([0.05, 0.012, 0.085], [-2.6, 0.054, 1.18], 'tex.plaster', '#6a5a3a', 0, 0.8, 0); // a sodden matchbox
    // floor drain near the basin
    this.box([0.36, 0.008, 0.36], [-1.3, 0.004, 3.2], 'tex.metal', '#121314');
    for (let i = 0; i < 4; i++) this.box([0.3, 0.01, 0.025], [-1.3, 0.006, 3.08 + i * 0.08], 'tex.metal', '#4a4a46');
  }

  // =====================================================================
  // Props (models from assets.json + a few batched ones)
  // =====================================================================

  private buildProps(): void {
    // pillar: its arrises are chipped back to paler concrete, so each corner is a
    // thin light line even where a face is in shadow; a conduit runs up its north side
    this.piece({ size: [0.6, 3, 0.6], pos: [1.6, 0, -1], tex: 'tex.concrete', cell: 0.75, tint: '#a8a49a' });
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.piece({ size: [0.03, 3, 0.03], pos: [1.6 + cx * 0.293, 0, -1 + cz * 0.293], tex: 'tex.concrete', tint: '#d8d2c4', collide: false, grime: 0.5, cell: 0.75 });
    }
    // (it meets the ceiling conduit from the bulb's junction box at 2.5 m)
    this.cylinder([1.8, 1.25, -1.33], 0.022, 2.5, '#8a8e8c', 'tex.metal');
    this.box([0.14, 0.18, 0.07], [1.8, 1.25, -1.335], 'tex.metal', '#6e706a'); // junction box
    for (const y of [0.5, 2.1]) this.box([0.07, 0.02, 0.05], [1.8, y, -1.325], 'tex.metal', '#3a3936'); // saddles

    // crate with the photo, a second crate and a cardboard box in the corner
    // a little shrine: the photo propped up with a candle beside it
    this.bakePools(this.addModel('model.crate', [-3.5, 0, -2.6], 8, { collide: true, name: 'crate' }));
    this.bakePools(this.addModel('model.photo', [-3.6, 0.8, -2.75], 48));
    // the candle stands in front of the photo, a little to one side, so the print and
    // its frame take the warm light: the brightest, warmest thing on the crate
    this.cylinder([-3.59, 0.805, -2.52], 0.045, 0.01, '#5c5850', 'tex.metal'); // saucer
    this.candle(-3.59, 0.81, -2.52, 0.07);
    this.box([0.05, 0.012, 0.03], [-3.42, 0.806, -2.42], 'tex.plaster', '#b89a40', 0, 0.4, 0); // matchbox
    this.bakePools(this.addModel('model.crate', [-4.45, 0, -3.45], -12, { collide: true, name: 'crate2' }));
    this.piece({ size: [0.5, 0.36, 0.42], pos: [-4.4, 0.8, -3.4], tex: 'tex.plaster', tint: '#8a7452', rotY: 0.3 });

    // locked door in the tiled east wall
    // (dark painted steel with the paint texture's grime over it, so it sits
    // back in the wall instead of being the brightest thing in the room)
    this.paintModel(this.bakePools(this.addModel('model.door', [4.97, 0, 1.5], -90)), 'tex.paint', 0.6);

    // NE platform: an empty chair facing a TV that only shows static
    this.bakePools(this.addModel('model.tv', [3.95, 0.62, -3.5], -8));
    // the TV stands on a low painted cabinet with a wooden top: both catch the
    // screen's spill, so the set is seen to sit on something
    this.piece({ size: [0.58, 0.38, 0.4], pos: [3.95, 0.2, -3.52], tex: 'tex.plaster', tint: '#c8c0a4', rotY: -0.14, grime: 0.6 }); // low cabinet, cream paint gone nicotine
    this.piece({ size: [0.64, 0.04, 0.46], pos: [3.95, 0.58, -3.51], tex: 'tex.wood', tint: '#ffe2b8', grime: 0.3, rotY: -0.14, collide: false });
    this.box([0.012, 0.3, 0.005], [3.92, 0.39, -3.31], 'tex.wood', '#2a2018', 0, -0.14, 0); // the doors' split
    for (const dx of [-0.06, 0.06]) this.box([0.025, 0.04, 0.02], [3.92 + dx, 0.45, -3.3], 'tex.metal', '#8a8070', 0, -0.14, 0); // knobs
    // (the chair turned to face the set is an authored prop: buildSetDressing)
    // ashtray, cigarette packet, two bottles
    this.cylinder([2.45, 0.215, -1.55], 0.06, 0.03, '#3c3c3a', 'tex.metal');
    this.box([0.05, 0.02, 0.09], [2.32, 0.21, -1.4], 'tex.plaster', '#b89a40', 0, 0.6, 0);
    this.cylinder([3.9, 0.32, -2.0], 0.032, 0.24, '#2e4030', 'tex.metal');
    this.cylinder([3.98, 0.235, -1.85], 0.032, 0.24, '#2e4030', 'tex.metal', 0, 0, Math.PI / 2 - 0.2);

    // the figure: faceless, standing just in front of the tube so you meet a
    // backlit silhouette with a green rim and a glowing chest, facing you
    const fig = this.addModel('model.figure', [this.figurePos.x, 0, this.figurePos.z], -6, { collide: true, name: 'figure' });
    this.threat = new ThreatPresence({
      owner: THREAT_OWNER, pos: this.figurePos, collision: this.collision, cineDb: this.tuningValue('cineStaticDb', -9), cineGlide: this.tuningValue('cineStaticGlide', 0.8),
      pitch: { base: 0.92, rise: 0.2 },
      // a threat caption never waits behind the scene's ambient queue
      onNear: (c) => void this.captionThreat(c, 'sfx.static.suit.near'),
    });
    this.threat.attach(fig);
    // the authored model breathes on its idle clip (its head bone is left to the turn below)
    this.playIdle(fig);
    this.figureHead = fig.getObjectByName('head') ?? null;
    if (this.figureHead) this.headRest.copy(this.figureHead.rotation);
    // the screenFlash demo: for a beat its chest shows a face instead of static (hidden until then)
    const front = fig.getObjectByName('screen_front') as THREE.Mesh | undefined;
    if (front?.isMesh) {
      this.figScreen = front;
      this.figPicture = this.screenPicture(front, this.ctx.assets.getTexture('tex.screen.face'), 1.2, '#dfe6e4');
    }

    // The scare library's demos (scares.json test_slam, test_reflection): hidden until a scare
    // shows them. One stands outside the barred window at street level (its chest screen fills the
    // pane, its hood cut by the frame), facing in; the other is the one in the door's wired glass
    // (posed by the library behind Leah, mirrored). Both are masked to their glass (stencil), so
    // the solid wall behind each pane never hides them.
    this.slamFigure = this.addModel('model.figure', [-3.86, 0.82, 4.34], 180, { name: 'slam_figure' });
    this.slamFigure.visible = false;
    this.glassFigure = this.addModel('model.figure', [0, 0, 0], 0, { name: 'glass_figure' });
    this.glassFigure.visible = false;
    // the one in the glass is lit by its own chest screen (cold), never a black cut-out against
    // the lamp: a reflection of something in the room, not someone standing outside
    setFigureGlow(this.glassFigure, 0.6);
    // the unfold demo's eater (SK_SoulEater): hidden until the scare puts it behind her
    this.eater = this.addModel('model.soul_eater', [0, 0, 0], 0, { name: 'test_eater' });
    bareEater(this.eater);
    this.eater.visible = false;
    // bounds taken in the folded pose would cull the risen body: never culled (2.6 does the same)
    this.eater.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
    setFigureGlow(this.eater, 0.8);
    const unfold = ((this.eater.userData.animations as THREE.AnimationClip[] | undefined) ?? []).find((c) => c.name === 'A_SoulEater_Unfold');
    if (unfold) {
      this.eaterMixer = new THREE.AnimationMixer(this.eater);
      this.eaterAction = this.eaterMixer.clipAction(unfold);
      this.eaterAction.setLoop(THREE.LoopOnce, 1);
      this.eaterAction.clampWhenFinished = true;
      this.eaterAction.play();
      this.eaterMixer.update(0);
    }

    // Leah's body, for the cutscene's third-person shots only (an actor: hidden in play)
    this.leah = this.addModel('model.leah', [0, 0, 0], 0);
    this.leah.name = 'leah';
    this.leah.visible = false;
    // the authored model has its own idle clip; the stand-in's parts are moved by leahIdle
    this.leahAnimated = this.playIdle(this.leah) !== null;
    this.leahBody = this.leah.getObjectByName('body') ?? null;
    this.leahTorso = this.leah.getObjectByName('torso') ?? null;
    this.leahHead = this.leah.getObjectByName('head') ?? null;
    if (this.leahBody) this.leahHip = this.leahBody.position.y;
    if (this.leahHead) this.leahHeadRest.copy(this.leahHead.rotation);
  }

  // =====================================================================
  // Authored props (art/props/build_basement_props.py): Blender meshes
  // through assets.json, prelit and merged into one draw call per material
  // =====================================================================

  private buildSetDressing(): void {
    // the room's ceiling: timber joists bearing on the two concrete beams, and the
    // services clipped under them (both authored in room space: placed at the origin)
    this.prop('model.prop.ceiling_joists', [0, 0, 0], 0, false);
    this.prop('model.prop.ceiling_services', [0, 0, 0], 0, false);
    // someone has been sleeping out here too, near the light: a stained mattress with a
    // blanket roll for a pillow and an army blanket dragged off it, a packed holdall at
    // its foot, the papers they were reading spilt toward the middle of the room
    // (soft: never stepped onto, a brush against them is cloth)
    this.prop('model.prop.mattress', [-1.95, 0, -1.25], 97, true, true);
    this.prop('model.prop.holdall', [-0.72, 0, -1.72], -24, true, true);
    this.prop('model.prop.papers', [-0.75, 0, -0.35], 18, false);
    this.prop('model.prop.papers', [1.05, 0, 1.6], -131, false);
    // a chair set to face the wall beside the shrine, in the edge of its candlelight, and nobody in it
    this.prop('model.prop.chair', [-2.72, 0, -3.47], 166);
    // the empty chair turned to the TV, a cardigan left over its back
    this.prop('model.prop.chair_cardigan', [2.85, 0.2, -2.35], (-0.76 * 180) / Math.PI + 180);
  }

  /**
   * Place an authored prop (BaseScene.placeProp): baked with the room's prelight
   * (bakedLight, see prelight()) and batched; its UCX_ boxes become colliders at its
   * position, yaw and scale; `soft` marks them soft (walked round, brushed, never a
   * step). In mirrorMode it is built upside down under the water instead (no colliders).
   */
  private prop(id: string, pos: V3, rotYDeg: number, collide = true, soft = false, scale?: V3, emitMat?: THREE.MeshLambertMaterial): PropParts {
    return this.placeProp(id, pos, { rotY: rotYDeg, collide, soft, scale, emitMaterial: emitMat, mirrorY: this.mirrorMode ? this.waterY : undefined });
  }

  /** The room's fake light baked into placed props (BaseScene.placeProp). */
  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    return bakedLight(this.bakeList, x, y, z, nx, ny, nz, out);
  }

  /**
   * Leah standing in a cutscene: never still. A frightened breath (~0.4 Hz)
   * lifts the chest and shoulders, her weight drifts slowly from foot to foot,
   * and her head settles and lifts, eyes on the thing down the corridor.
   */
  private leahIdle = (_o: THREE.Object3D, t: number): void => {
    const breath = 0.5 - 0.5 * Math.cos(t * 2.6);
    const sway = Math.sin(t * 0.7);
    if (this.leahBody) {
      this.leahBody.rotation.z = sway * 0.014;
      this.leahBody.rotation.x = -0.01 * breath;
      this.leahBody.position.y = this.leahHip + breath * 0.006;
    }
    if (this.leahTorso) this.leahTorso.scale.set(1 + breath * 0.012, 1 + breath * 0.008, 1 + breath * 0.025);
    if (this.leahHead) {
      this.leahHead.rotation.x = this.leahHeadRest.x - sway * 0.02 + Math.sin(t * 0.37) * 0.025;
      this.leahHead.rotation.z = -sway * 0.01;
    }
  };

  // =====================================================================
  // Lights: four sources, all motivated by something you can see
  // =====================================================================

  private buildLights(): void {
    // 1. bare tungsten bulb under a tin shade, swinging slightly on its flex
    // (SM_PendantBulb, art/props/build_light_fixtures.py: pivot at the cord grip, the bulb
    // bulbDrop under it; it swings, so it is placed whole on the rig, not baked into a batch)
    this.bulbRig = new THREE.Group();
    this.bulbRig.position.copy(this.bulbPivot);
    this.bulbMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffc184', noSnap: true }));
    const pendant = this.ctx.assets.getModel('model.fixture.pendant');
    pendant.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // (UCX_ hulls come hidden from AssetManager: prepareLoadedModel)
      if (m.name.startsWith('emit_')) {
        const src = m.material as THREE.MeshLambertMaterial;
        if (src.map) this.bulbMat.emissiveMap = src.map;
        m.material = this.bulbMat;
      } else {
        // dark green enamel outside; the white enamel inside catches a little of the bulb
        const lm = this.ownMat(clonePS1(m.material as THREE.MeshLambertMaterial));
        lm.emissive.set('#140b04');
        lm.side = THREE.DoubleSide;
        m.material = lm;
      }
    });
    this.bulbRig.add(pendant);
    this.scene.add(this.bulbRig);
    // the tin shade throws it all down: a cone (a spot, still one light) with a
    // short reach, an island under the bulb and the rest of the room, ceiling
    // included, left to the cold dark (the floor pool itself is a decal: buildGlows)
    // The four real lights (the bulb, the window, the tube, the red lamp) are scenes.json
    // test_room `lights`, made here in that order; the comments below say what each does.
    const lights = this.addLights(this.def.lights);
    this.bulb = lights.get('bulb') as THREE.SpotLight;
    this.windowLight = lights.get('window') as THREE.PointLight;
    this.tube = lights.get('tube') as THREE.PointLight;
    this.red = lights.get('red') as THREE.PointLight;

    // 2. sodium-less street light through the barred window: cold blue-green
    // eight panes between the bars, none alike: grimed, one half-blind with paint,
    // one cracked across and dark behind a sheet of board
    this.windowMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#6d97a2' }));
    this.windowMat.emissiveMap = this.paneTexture();
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.56), this.windowMat);
    pane.position.set(-3.8, 2.35, 3.995);
    pane.rotation.y = Math.PI;
    this.scene.add(pane);
    this.windowPane = pane;
    // the cold wash: brighter but shorter than before, so it pools round the window,
    // the wall below it and the kerb, and leaves the middle of the room to the dark (light 'window')

    // 3. the dying fluorescent batten in the corridor (SM_FluorescentBatten), hung a little
    // in FRONT of the figure: its light falls on the crown of the hood and the shoulders
    // from above and ahead, so from behind (the cutscene's first shot) the coat is a dark
    // mass with a cold edge along its top, never a lit back; from the room the figure
    // still stands in the tube's pool with lit floor running on behind its legs
    this.tubeMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#d8f0e4', noSnap: true }));
    const batten = this.prop('model.fixture.batten', [0, 2.6, this.tubeZ], 0, false, false, undefined, this.tubeMat);
    this.tubeAt.copy(batten.sockets.get('Light') ?? new THREE.Vector3(0, 2.45, this.tubeZ));

    // 4. red emergency bulkhead over the boarded door (SM_EmergencyLamp): a short reach,
    // so the door and the floor under it are a red pool and the walls fall to black
    // within a metre and a half; the corridor's last metres are a void you walk into
    this.redMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ff2a18', noSnap: true }));
    const lamp = this.prop('model.fixture.emergency', [0, 2.28, -18.0], 0, false, false, undefined, this.redMat);
    this.redAt.copy(lamp.sockets.get('Light') ?? new THREE.Vector3(0, 2.28, -17.92));

    // a red LED on the fuse box, blinking (emissive only)
    this.ledMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ff3020' }));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 0.025), this.ledMat);
    led.position.set(-4.85, 1.22, 2.25);
    this.scene.add(led);

    // a drip from the leaking elbow into the basin, and its rings: three thin,
    // slightly ragged 8-sided rings that spread and fade one after another
    this.drop = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.04, 0.015), this.ownMat(createPS1Material({ color: '#8fb0c0', emissive: '#304048' })));
    this.drop.position.set(this.dripPos.x, this.dripTop, this.dripPos.z);
    this.scene.add(this.drop);
    for (let k = 0; k < 3; k++) {
      const g = new THREE.RingGeometry(0.86, 1, 8, 1, k * 0.4);
      const rp = g.getAttribute('position');
      for (let i = 0; i < rp.count; i++) {
        const w = 0.9 + 0.2 * hash3(k, i % 9, 5);
        rp.setXY(i, rp.getX(i) * w, rp.getY(i) * w);
      }
      const m = this.ownMat(createPS1Material({ color: '#000000', emissive: '#b4d0d8', transparent: true, opacity: 0 }));
      m.depthWrite = false;
      m.blending = THREE.AdditiveBlending;
      const ring = new THREE.Mesh(g, m);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(this.dripPos.x, 0.054 + k * 0.001, this.dripPos.z);
      ring.visible = false;
      ring.renderOrder = 3;
      this.scene.add(ring);
      this.rings.push(ring);
      this.ringMats.push(m);
    }
  }

  /**
   * The basin's reflection, the way PS1 games did mirrors: the world round the water
   * built again upside down under its surface, seen through the dark, part-transparent
   * water (so it moves with the eye, true parallax, no render target). Only what the
   * basin can reflect: the south and west walls behind it with the barred window, sill,
   * pipes and fuse box, the boards and joists over it. Baked light is the real surface's;
   * update() shivers it a centimetre or two with the ripples.
   */
  private buildReflection(): void {
    this.mirrorMode = true;
    const brick = (size: V3, pos: V3) =>
      this.piece({ size, pos, tex: 'tex.bricks', texScale: BRICK_REPEAT, cell: 0.5, fill: BRICK_FILL, soot: 0.5, vary: 1, uvShift: [hash3(Math.round(pos[0] * 10), Math.round(pos[2] * 10), 77), 0] });
    brick([3.4, 3, 0.2], [-3.4, 0, 4.1]);
    brick([0.2, 3, 3.2], [-5.1, 0, 2.5]);
    this.piece({ size: [3.4, 0.2, 3.3], pos: [-3.4, 3, 2.45], tex: 'tex.wood', texScale: 1.2, cell: 0.5, tint: '#9a8c7a' });
    // window: sill, frame, bars
    const wx = -3.8;
    const wy = 2.05;
    this.box([1.26, 0.07, 0.12], [wx, wy - 0.07, 3.96], 'tex.concrete', '#7c7a72');
    this.box([1.26, 0.06, 0.06], [wx, wy + 0.6, 3.97], 'tex.metal', '#2a2b2a');
    for (const dx of [-0.6, 0.6]) this.box([0.06, 0.66, 0.06], [wx + dx, wy, 3.97], 'tex.metal', '#2a2b2a');
    for (const dx of [-0.3, 0, 0.3]) this.box([0.025, 0.6, 0.025], [wx + dx, wy, 3.94], 'tex.metal', '#1a1a1a');
    this.box([1.2, 0.02, 0.02], [wx, wy + 0.3, 3.95], 'tex.metal', '#1a1a1a');
    // the pipe along the south wall and its leaking elbow
    this.cylinder([-3.1, 2.62, 3.8], 0.06, 3.8, '#a27c5c', 'tex.rust', 0, 0, Math.PI / 2);
    this.cylinder([-2.4, 2.32, 3.8], 0.06, 0.6, '#a27c5c', 'tex.rust');
    this.cylinder([-2.4, 2.02, 3.68], 0.055, 0.26, '#8a5a3c', 'tex.rust', Math.PI / 2);
    this.box([0.16, 0.16, 0.16], [-2.4, 1.94, 3.8], 'tex.rust', '#6c4a34');
    // the fuse box
    this.box([0.14, 0.62, 0.48], [-4.93, 1.05, 2.4], 'tex.metal', '#6f7a6c');
    // the joists and the soil pipe over the water (the whole kit is mirrored: the floor
    // hides all of it but what lies under the basin)
    this.prop('model.prop.ceiling_joists', [0, 0, 0], 0, false);
    this.prop('model.prop.ceiling_services', [0, 0, 0], 0, false);
    this.mirrorMode = false;
    // the window's glass, upside down (a half turn about its normal keeps it facing the
    // room), cut into horizontal ripple bands that slide against each other (update):
    // the brightest thing in the water, broken up the way a reflection on water is
    const bands: THREE.BufferGeometry[] = [];
    const N = this.paneBands;
    for (let k = 0; k < N; k++) {
      const h = 0.56 / N;
      const g = new THREE.PlaneGeometry(1.14, h * 0.82);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setY(i, (k + 0.09 + uv.getY(i) * 0.82) / N);
      g.translate(0, -0.28 + h * (k + 0.5), 0);
      bands.push(g.toNonIndexed());
      g.dispose();
    }
    const pg = mergeGeometries(bands, false)!;
    for (const g of bands) g.dispose();
    this.paneRest = new Float32Array(pg.getAttribute('position').array as Float32Array);
    this.mirrorPane = new THREE.Mesh(pg, this.windowMat);
    this.mirrorPane.position.set(-3.8, 2 * this.waterY - 2.35, 3.995);
    this.mirrorPane.rotation.set(0, Math.PI, Math.PI);
    this.scene.add(this.mirrorPane);
  }

  // =====================================================================
  // Fake light: additive pools, flames, a reflection. No real lights spent.
  // =====================================================================

  private buildGlows(): void {
    // candle flames: one small emissive mesh per wick (they lean and gutter on their own)
    this.flameMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffb848' }));
    for (const cd of this.candles) {
      const g = mergeGeometries(cd.geos, false);
      for (const f of cd.geos) f.dispose();
      cd.geos = [];
      if (!g) continue;
      cd.flame = new THREE.Mesh(g, this.flameMat);
      cd.flame.position.copy(cd.wick);
      this.scene.add(cd.flame);
    }

    // warm candle pools: on the floor, the alcove walls, the crate top, the north wall
    this.candleGlowMat = this.ownMat(createGlowMaterial('#ffa040', this.candleGlow, false));
    const F = -Math.PI / 2; // lie flat
    // one small, tight pool per candle (radius about half a metre, dithered steps);
    // the walls and props round them are prelit (scenes.json test_room bake), these carry the flicker and
    // move with the flame (update). Each candle's pools are one mesh.
    const pools: Decal[][] = [
      [{ w: 1.05, h: 1.05, pos: [-5.5, 0.02, -0.85], rx: F }],
      [
        // the shrine: kept inside the crate top's edges (a decal past them floats in the air)
        { w: 0.42, h: 0.36, pos: [-3.6, 0.807, -2.56], rx: F },
        // the shrine's reach: a faint ring on the floor round the crate (the crate hides
        // the middle; the brick behind it is prelit, scenes.json test_room bake)
        { w: 2.8, h: 2.8, pos: [-3.5, 0.003, -2.55], rx: F, c: 0.3 },
      ],
    ];
    this.candles.forEach((cd, i) => {
      if (!pools[i]) return;
      const m = this.decals(this.candleGlowMat, pools[i]);
      m.renderOrder = 2;
      m.matrixAutoUpdate = true;
      cd.pools.push(m);
    });
    // the alcove's back wall, a hand's width behind the flame
    this.candleWallMat = this.ownMat(createGlowMaterial('#ff9838', this.candleWall, false));
    const wall = this.decals(this.candleWallMat, [{ w: 0.9, h: 0.75, pos: [-5.5, 0.16, -1.095], rx: 0 }]);
    wall.renderOrder = 2;
    wall.matrixAutoUpdate = true;
    this.candles[0]?.pools.push(wall);

    // halos: a small dithered glow round every practical light, so a lamp reads as a
    // source with air round it and not as a white blob. Camera-facing quads (the tube's
    // turns only about its own length), additive, drawn after the room
    this.bulbHaloMat = this.ownMat(createGlowMaterial('#ffb466', 0.42, false, 'halo'));
    this.halo(this.bulbHaloMat, 0.4, 0.4, this.bulb.position);
    // the batten's: a capsule along the diffuser (1.26 m long + the halo's width), not a rectangle
    this.tubeHaloMat = this.ownMat(createGlowMaterial('#c4ecd8', 0.32, false, 'capsule', 1.76 / 0.5));
    this.halo(this.tubeHaloMat, 0.5, 1.76, this.tubeAt, new THREE.Vector3(0, 0, 1));
    this.candleHaloMat = this.ownMat(createGlowMaterial('#ffb050', 0.5, false, 'halo'));
    for (const cd of this.candles) cd.halo = this.halo(this.candleHaloMat, 0.2, 0.24, cd.tip);
    this.redHaloMat = this.ownMat(createGlowMaterial('#ff3a24', 0.36, false, 'halo'));
    this.halo(this.redHaloMat, 0.6, 0.6, this.redAt);

    // the bulb's island: a hard-banded warm pool on the floor straight below it
    this.bulbPoolMat = this.ownMat(createGlowMaterial('#ffa452', this.bulbPool, false));
    this.decals(this.bulbPoolMat, [{ w: 2.4, h: 2.4, pos: [this.bulbPivot.x, 0.004, this.bulbPivot.z], rx: F }]).renderOrder = 2;

    // the batten's pool on the corridor floor: one long soft pool along the tube's
    // axis (a strip light throws a stretched ellipse, not a disc), the figure standing in
    // it and the lit floor running on behind its legs, so from the room the legs and coat
    // cut out dark against it
    this.tubeGlowMat = this.ownMat(createGlowMaterial('#b8e0cc', this.tubeGlow, false));
    this.decals(this.tubeGlowMat, [{ w: 1.9, h: 4.6, pos: [0, 0.005, this.tubeZ - 0.5], rx: F }]).renderOrder = 2;
    // the emergency lamp's red pool on the floor in front of the door (the boards take the real light)
    this.redPoolMat = this.ownMat(createGlowMaterial('#ff2a14', 0.3, false));
    this.decals(this.redPoolMat, [
      { w: 1.8, h: 1.6, pos: [0, 0.006, -17.75], rx: F },
    ]).renderOrder = 2;

    // the TV and the figure's chest throw cold static light that crawls with the screens
    // (pools on surfaces only: a halo floating in the air round a screen reads as a cloud)
    this.tvGlowMat = this.ownMat(createGlowMaterial('#a8c8d8', this.tvGlow, false));
    this.decals(this.tvGlowMat, [
      { w: 1.7, h: 2.0, pos: [3.7, 0.206, -2.55], rx: F, rz: 0.3 },
      { w: 0.9, h: 1.0, pos: [this.figurePos.x - 0.03, 0.006, this.figurePos.z + 0.55], rx: F },
    ]).renderOrder = 2;

    // the locked door: a sodium street lamp somewhere out there. Its light leaks round
    // all four edges of the door, brightest along the floor and fading up the jambs,
    // spills across the floor in a low warm fan, and lights the wired glass from behind
    const F2 = -Math.PI / 2;
    this.doorFanMat = this.ownMat(createGlowMaterial('#c89048', this.doorFan, false));
    this.decals(this.doorFanMat, [{ w: 1.2, h: 0.75, pos: [4.62, 0.006, 1.5], rx: F2, rz: Math.PI / 2 }]).renderOrder = 2;
    this.doorLeakMat = this.ownMat(createGlowMaterial('#c89048', this.doorLeak, false, 'flat'));
    const leak: Decal[] = [
      // the floor: the widest, brightest gap
      { w: 0.9, h: 0.022, pos: [4.932, 0.012, 1.5], rx: 0, ry: -Math.PI / 2, c: 1 },
    ];
    // the head: a thin, dim, broken line, brighter toward the hinge where the door has dropped
    for (let k = 0, z = 1.08; z < 1.92; k++) {
      const e = Math.min(1.92, z + 0.12 + 0.2 * hash3(k, 5, 53));
      if (hash3(k, 5, 57) > 0.3) leak.push({ w: e - z, h: 0.01, pos: [4.932, 2.04, (z + e) / 2], rx: 0, ry: -Math.PI / 2, c: 0.08 + 0.18 * (1.92 - z) / 0.84 });
      z = e + 0.03;
    }
    // the jambs: brightest at the bottom, fading toward the head, broken where the door
    // has warped against the frame
    for (const [jz, salt] of [[1.062, 1], [1.938, 2]] as const) {
      let y = 0.02;
      for (let k = 0; y < 2.02; k++) {
        const seg = 0.2 + 0.25 * hash3(k, salt, 41);
        const e = Math.min(2.03, y + seg);
        if (hash3(k, salt, 43) > 0.15) {
          const fade = 1 - (y + e) / 2 / 2.1;
          leak.push({ w: 0.009 + 0.006 * hash3(k, salt, 47), h: e - y, pos: [4.932, (y + e) / 2, jz], rx: 0, ry: -Math.PI / 2, c: (0.12 + 0.6 * fade * fade) * (0.6 + 0.4 * hash3(k, salt, 49)) });
        }
        y = e + 0.02;
      }
    }
    this.decals(this.doorLeakMat, leak).renderOrder = 2;
    // the wired glass, lit from behind by the same lamp (the wires stay dark over it)
    this.doorGlassMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#c89048' }));
    this.doorGlassMat.emissiveMap = this.wiredGlassTexture();
    this.doorGlassMat.emissiveIntensity = this.doorGlass;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.36), this.doorGlassMat);
    glass.matrixAutoUpdate = false;
    glass.position.set(4.931, 1.64, 1.5);
    glass.rotation.y = -Math.PI / 2;
    glass.updateMatrix();
    this.scene.add(glass);

    // the barred window, reflected in the black water: four streaks between the bars,
    // broken into ripple slivers that narrow away from the wall. Odd and even slivers
    // are two meshes that wobble against each other, a pixel or two either way.
    // Each pane's light comes back as a column of thin ripple slivers (2-3 px tall at
    // 2 m), broken by gaps, dimmer and narrower away from the wall, in three sets that
    // drift sideways against each other about a low-res pixel every 0.3 s.
    this.reflMat = this.ownMat(createGlowMaterial('#86b2be', this.reflBase, false, 'flat'));
    const sets: Decal[][] = [[], [], []];
    for (const [ci, dx] of [-0.45, -0.15, 0.15, 0.45].entries()) {
      let z = 3.93;
      for (let k = 0; z > 2.0; k++) {
        const h = hash3(k, ci, 3);
        const step = 0.08 + 0.06 * hash3(k, ci, 5);
        z -= step;
        if (hash3(k, ci, 7) < 0.68) continue; // mostly gaps: a few ripple glints, not snow
        const far = (3.93 - z) / 1.93; // 0 at the wall, 1 where the column dies out
        const w = (0.36 - 0.18 * far) * (0.6 + 0.6 * h);
        const jog = (hash3(k, ci, 9) - 0.5) * (0.05 + 0.08 * far);
        const c = Math.pow(1 - far, 1.2) * (0.5 + 0.5 * hash3(k, ci, 11));
        sets[k % 3].push({ w, h: 0.035 + 0.012 * hash3(k, ci, 13), pos: [-3.8 + dx + jog, 0.056, z], rx: F, c: c * 0.8 });
      }
    }
    this.refls = sets.map((q) => {
      const m = this.decals(this.reflMat, q);
      m.renderOrder = 2;
      return m;
    });

    // the bulb, reflected: a dim warm smear on the water where the bulb's mirror image
    // would be seen from Leah's eye (placed every frame, see update)
    this.bulbReflMat = this.ownMat(createGlowMaterial('#ffb466', 0.15, false, 'streak'));
    this.bulbRefl = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.5), this.bulbReflMat);
    this.bulbRefl.rotation.order = 'YXZ';
    this.bulbRefl.rotation.x = F;
    this.bulbRefl.renderOrder = 2;
    this.scene.add(this.bulbRefl);

    // the wet edge: not a line but ragged wet patches where the water laps the kerb and
    // the walls (a meniscus catching the window): some thin, some a hand wide, some
    // reaching out onto the kerb top, with long dry gaps between them
    const wetMat = this.ownMat(createGlowMaterial('#7c9aa4', 0.11, false, 'radial'));
    const wet: Decal[] = [];
    const edge = (x0: number, z0: number, x1: number, z1: number, salt: number, inX: number, inZ: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const ry = Math.atan2(x1 - x0, z1 - z0);
      let s = 0;
      for (let k = 0; s < len; k++) {
        const seg = 0.12 + 0.4 * hash3(k, salt, 17);
        const e = Math.min(len, s + seg);
        if (hash3(k, salt, 19) > 0.42) {
          const m = (s + e) / 2 / len;
          const wide = hash3(k, salt, 29);
          const w = 0.03 + 0.12 * wide * wide;
          const shift = (hash3(k, salt, 31) - 0.35) * w; // some lie on the water, some up on the kerb
          wet.push({ w, h: (e - s) * 1.3, pos: [x0 + (x1 - x0) * m + inX * shift, 0.057, z0 + (z1 - z0) * m + inZ * shift], rx: F, ry, c: 0.35 + 0.65 * hash3(k, salt, 23) });
        }
        s = e + 0.05 + 0.3 * hash3(k, salt, 37);
      }
    };
    edge(-4.99, 1.006, -2.006, 1.006, 1, 0, 1); // the kerb across the front
    edge(-2.006, 1.006, -2.006, 3.99, 2, -1, 0); // the kerb down the side
    edge(-4.99, 3.99, -2.006, 3.99, 3, 0, -1); // the south wall
    edge(-4.99, 1.006, -4.99, 3.99, 4, 1, 0); // the west wall
    this.decals(wetMat, wet).renderOrder = 2;
  }

  // =====================================================================
  // Authored grime: hard-edged stains laid over the room as multiply decals
  // =====================================================================

  /**
   * Where the water, the rust and the smoke have been: drip runs under every fixture
   * that leaks or sweats, the flood's tide line round the basin, soot over the bulb and
   * the alcove candle, the leak's rings on the boards over the basin, a board gone from
   * the ceiling with the dead cable hanging out of the hole, and wet concrete round the
   * kerb. Cells of tex.stains (art/props/build_basement_props.py, T_Stains_D), white =
   * untouched, multiplied over whatever is behind: one mesh, one draw call.
   */
  private buildStains(): void {
    const S = {
      drip: [0, 0, 32, 64],
      rust: [32, 0, 64, 64],
      tide: [64, 0, 128, 32],
      wet: [64, 32, 128, 64],
      ring: [0, 64, 64, 128],
      soot: [64, 64, 96, 128],
      gap: [96, 64, 128, 128],
    } as const;
    type Cell = keyof typeof S;
    const PI = Math.PI;
    const SOUTH = PI; // decal facing -z (the south wall's inner face)
    const WEST = PI / 2; // facing +x
    const UP = -PI / 2; // lying on the floor, facing up
    const DOWN = PI / 2; // under the ceiling, facing down
    const q: [Cell, number, number, V3, number, number, number, number][] = [
      // [cell, w, h, centre, rx, ry, rz, strength]
      // under the window sill: the weep that greened the brick, in runs
      ['drip', 0.42, 1.05, [-4.05, 1.43, 3.994], 0, SOUTH, 0, 0.9],
      ['drip', 0.36, 0.8, [-3.45, 1.56, 3.994], 0, SOUTH, 0, 0.75],
      // the leaking elbow on the south wall: rust running to the water
      ['rust', 0.3, 1.1, [-2.4, 1.33, 3.994], 0, SOUTH, 0, 0.9],
      // the fuse box sweats rust down the west wall
      ['rust', 0.36, 0.62, [-4.994, 0.43, 2.4], 0, WEST, 0, 0.8],
      // under the north main's clips
      ['drip', 0.26, 0.95, [-2.0, 1.93, -3.994], 0, 0, 0, 0.8],
      ['drip', 0.26, 0.7, [2.0, 2.05, -3.994], 0, 0, 0, 0.7],
      ['rust', 0.22, 0.8, [-0.98, 2.0, -3.994], 0, 0, 0, 0.6],
      // the pillar's junction box
      ['rust', 0.13, 0.45, [1.8, 0.93, -1.304], 0, SOUTH, 0, 0.85],
      // the flood's tide line round the basin, on the south and west walls
      ['tide', 3.0, 0.5, [-3.5, 0.29, 3.994], 0, SOUTH, 0, 1],
      ['tide', 3.0, 0.5, [-4.994, 0.29, 2.5], 0, WEST, 0, 1],
      // ...and on the brick either side of the alcove, lower: the water reached here too
      ['tide', 2.2, 0.36, [-4.994, 0.18, -2.3], 0, WEST, 0, 0.55],
      // soot: over the bulb on the boards between the joists, over the alcove candle
      ['soot', 0.42, 0.7, [0.06, 2.996, -0.47], DOWN, 0, 0.2, 0.75],
      ['soot', 0.42, 0.7, [0.54, 2.996, -0.42], DOWN, 0, -0.3, 0.6],
      ['soot', 0.3, 0.62, [-5.5, 0.48, -1.094], 0, 0, 0, 0.85],
      // the leak: rings on the boards over the basin, round the soil pipe's wrapped joint,
      // and an older one by the west wall
      ['ring', 1.5, 1.3, [-3.1, 2.996, 3.35], DOWN, 0, 0.4, 0.95],
      ['ring', 0.95, 0.85, [-4.3, 2.996, 2.2], DOWN, 0, -1.1, 0.7],
      ['ring', 0.7, 0.6, [2.6, 2.996, 2.9], DOWN, 0, 2.0, 0.55],
      // a board gone from the floor above: the dead cable hangs out of the hole
      ['gap', 0.42, 1.1, [-1.45, 2.996, 0.62], DOWN, 0, 0, 1],
      // wet concrete round the kerb, darkest where the water slops over it
      ['wet', 3.1, 0.24, [-3.47, 0.003, 0.77], UP, 0, 0, 0.9],
      ['wet', 3.0, 0.24, [-1.77, 0.003, 2.5], UP, 0, -PI / 2, 0.9],
    ];
    const geos: THREE.BufferGeometry[] = [];
    for (const [cell, w, h, pos, rx, ry, rz, k] of q) {
      const g = new THREE.PlaneGeometry(w, h);
      const [x0, y0, x1, y1] = S[cell];
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / 128, (y0 + uv.getY(i) * (y1 - y0)) / 128);
      g.rotateZ(rz);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')));
      g.translate(...pos);
      const n = g.getAttribute('position').count;
      const c = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) c.set([1, 1, 1, k], i * 4);
      g.setAttribute('color', new THREE.BufferAttribute(c, 4));
      geos.push(g);
    }
    // the sheet is painted as the multiplier itself: read it raw, not as sRGB
    const tex = this.ctx.assets.getTexture('tex.stains').clone();
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    this.ownTextures.push(tex);
    const mat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffffff', transparent: true, vertexColors: true }));
    mat.emissiveMap = tex;
    mat.blending = THREE.MultiplyBlending;
    mat.premultipliedAlpha = true;
    mat.depthWrite = false;
    mat.fog = false;
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
    const geo = mergeGeometries(geos, false)!;
    for (const g of geos) g.dispose();
    const mesh = this.fixed(new THREE.Mesh(geo, mat));
    mesh.renderOrder = 1;
    mesh.name = 'stains';
    this.scene.add(mesh);
  }

  /**
   * The locked door's wired glass, lit from behind: 16x20, the lamp's light strongest low
   * and to one side and falling off across the pane, a diamond mesh of wire over it,
   * grime thick in the corners and a crack across one corner.
   */
  private wiredGlassTexture(): THREE.DataTexture {
    const W = 16;
    const H = 20;
    const d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        // rows run bottom-up; the lamp is low and toward the hinge side
        let v = 0.2 + 0.8 * Math.max(0, 1 - Math.hypot((x - 3) / 13, (y - 2) / 17));
        v *= 0.85 + 0.25 * hash3(x, y, 71);
        if ((x + y) % 6 === 0 || (x - y + 42) % 6 === 0) v *= 0.72; // the wire
        const cx = Math.min(x, W - 1 - x);
        const cy = Math.min(y, H - 1 - y);
        if (cx + cy < 3) v *= 0.4 + 0.2 * (cx + cy); // grime packed into the corners
        if (Math.abs(x - (W - 1 - (y - 12))) < 0.6 && y > 12) v = Math.min(1, v * 1.6); // a crack
        const c = Math.round(255 * Math.min(1, v));
        const i = (y * W + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = c;
        d[i + 3] = 255;
      }
    const tex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.ownTextures.push(tex);
    return tex;
  }

  /**
   * The window's glass as a 32x16 emissive mask (4 x 2 panes of 8 x 8 texels, the bars
   * between them): every pane its own brightness, grime thicker toward the bottom
   * corners, one pane painted half over, one cracked and dark with a pale crack line.
   */
  private paneTexture(): THREE.DataTexture {
    const W = 32;
    const H = 16;
    const d = new Uint8Array(W * H * 4);
    const level = [0.95, 0.62, 0.82, 0.5, 0.74, 1.0, 0.28, 0.86];
    const cracked = 6;
    const painted = 3;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const px = Math.floor(x / 8);
        const py = Math.floor(y / 8);
        const pi = py * 4 + px;
        const lx = x % 8;
        const ly = y % 8;
        let v = level[pi] * (0.86 + 0.28 * hash3(x, y, 31));
        // grime: darker toward the lower corners of each pane (rows run bottom-up)
        v *= 1 - 0.35 * Math.pow(Math.max(Math.abs(lx - 3.5) / 3.5, 1 - ly / 7), 3);
        if (pi === painted && ly > 3) v *= 0.35;
        if (pi === cracked && Math.abs(lx - (1 + ly * 0.8)) < 0.6) v = 0.9;
        const c = Math.round(255 * Math.min(1, v));
        const i = (y * W + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = c;
        d[i + 3] = 255;
      }
    const tex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.ownTextures.push(tex);
    return tex;
  }

  /**
   * Quads (PlaneGeometry faces +z before rotation) merged into one additive mesh.
   * `c` scales a quad's brightness (vertex colour; the glow shader multiplies by it).
   */
  private decals(mat: THREE.Material, quads: Decal[]): THREE.Mesh {
    const geos: THREE.BufferGeometry[] = [];
    for (const q of quads) {
      const g = new THREE.PlaneGeometry(q.w, q.h);
      // rz first (spin within the plane), then the plane's orientation
      g.rotateZ(q.rz ?? 0);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(q.rx, q.ry ?? 0, 0, 'YXZ')));
      g.translate(...q.pos);
      const n = g.getAttribute('position').count;
      // a quad lying flat is a pool the real light draws now (lighting.ts poolGain, as the data glows)
      const k = (q.c ?? 1) * poolGain(q.rx);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(k), 3));
      geos.push(g);
    }
    mat.vertexColors = true;
    const geo = mergeGeometries(geos, false)!;
    for (const g of geos) g.dispose();
    const mesh = this.fixed(new THREE.Mesh(geo, mat));
    this.scene.add(mesh);
    return mesh;
  }

  /** A halo sprite at `at` (a live reference: the bulb's halo follows the swinging bulb). */
  private halo(mat: THREE.MeshLambertMaterial, w: number, h: number, at: THREE.Vector3, axis?: THREE.Vector3): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.renderOrder = 4;
    this.scene.add(mesh);
    this.halos.push({ mesh, at, axis });
    return mesh;
  }

  /** Turn the halos to the camera, a few centimetres toward it so the wall behind a lamp never cuts them. */
  private placeHalos(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldQuaternion(_q);
    for (let i = 0; i < this.halos.length; i++) {
      const h = this.halos[i];
      _to.subVectors(_eye, h.at);
      const d = _to.length();
      if (d < 1e-3) continue;
      _to.multiplyScalar(1 / d);
      h.mesh.position.copy(h.at).addScaledVector(_to, Math.min(0.15, d * 0.5));
      if (h.axis) {
        // turn about the axis only: the quad's long side (its local y) stays along the tube
        _n.copy(_to).addScaledVector(h.axis, -_to.dot(h.axis));
        if (_n.lengthSq() < 1e-6) continue;
        _n.normalize();
        _fwd.crossVectors(h.axis, _n);
        _m4.makeBasis(_fwd, h.axis, _n);
        h.mesh.quaternion.setFromRotationMatrix(_m4);
      } else h.mesh.quaternion.copy(_q);
    }
  }

  private fixed<T extends THREE.Object3D>(o: T): T {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    return o;
  }

  /**
   * Prelight a placed model (bakedLight into ps1Baked; geometry cloned first, models
   * share geometry between instances) and give it a baked copy of its material.
   */
  private bakePools(root: THREE.Object3D, scale = 1): THREE.Object3D {
    root.updateMatrixWorld(true);
    const nm = new THREE.Matrix3();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const src = mesh.material as THREE.MeshLambertMaterial;
      if (src.emissiveMap) return; // screens and glows stay as they are
      const geo = this.ownGeometry(mesh, mesh.geometry.clone()); // a private copy: freed with the scene
      const pos = geo.getAttribute('position');
      const nrm = geo.getAttribute('normal');
      const out = new Float32Array(pos.count * 3);
      nm.getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        _n.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
        bakedLight(this.bakeList, _v.x, _v.y, _v.z, _n.x, _n.y, _n.z, _pl);
        out[i * 3] = _pl.x * scale;
        out[i * 3 + 1] = _pl.y * scale;
        out[i * 3 + 2] = _pl.z * scale;
      }
      geo.setAttribute('ps1Baked', new THREE.BufferAttribute(out, 3));
      const m = this.ownMat(
        createPS1Material({ map: src.map, color: src.color, emissive: src.emissive, vertexColors: src.vertexColors, transparent: src.transparent, opacity: src.opacity, side: src.side, baked: true }),
      );
      mesh.material = m;
    });
    return root;
  }

  /**
   * Give an untextured placeholder model a texture: box-projected world-scale
   * UVs and the texture as map. The material colour is lifted by 1 / the
   * texture's mean, so the model keeps its own value and only gains the grime.
   * Models that already have a map (real files) are left alone.
   */
  private paintModel(root: THREE.Object3D, texId: string, metresPerRepeat: number): void {
    const tex = this.ctx.assets.getTexture(texId);
    let gain = 1;
    const img = tex.image as HTMLCanvasElement | undefined;
    if (img && typeof img.getContext === 'function') {
      const g = img.getContext('2d');
      if (g) {
        const d = g.getImageData(0, 0, img.width, img.height).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 765;
        const mean = sum / (d.length / 4);
        if (mean > 0.02) gain = Math.min(6, 1 / mean);
      }
    }
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshLambertMaterial;
      if (Array.isArray(mesh.material) || mat.map || !mat.vertexColors) return;
      const geo = mesh.geometry;
      const pos = geo.getAttribute('position');
      const nrm = geo.getAttribute('normal');
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i);
        const ax = Math.abs(nrm.getX(i));
        const ay = Math.abs(nrm.getY(i));
        const az = Math.abs(nrm.getZ(i));
        const [u, v] = ax >= ay && ax >= az ? [_v.z, _v.y] : ay >= az ? [_v.x, _v.z] : [_v.x, _v.y];
        uv[i * 2] = u / metresPerRepeat;
        uv[i * 2 + 1] = v / metresPerRepeat;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const m = this.ownMat(createPS1Material({ map: tex, vertexColors: true, baked: !!geo.getAttribute('ps1Baked') }));
      m.color.setScalar(gain);
      mesh.material = m;
    });
  }

  // =====================================================================
  // Runtime
  // =====================================================================

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    const audio = ctx.audio;
    // every scene sound is played uncaptioned; the scene captions them itself,
    // one ambient caption at a time (captionAmbient / captionThreat)
    // refDistance 3: the hum fills the room evenly (it was 1.5: it fell 4 dB in the step from the room to the corridor)
    this.hum = audio.play('sfx.hum.test', { loop: true, volume: this.humLevel, position: this.bulb.position, refDistance: 3, noCaption: true });
    this.tubeBuzzPos.copy(this.tube.position);
    // the figure's and the TV's static loop quietly; their captions come when
    // Leah gets close, not from across the building. Each copy starts at its
    // own random point in the buffer, so the two never hiss in lockstep.
    this.figureStatic = this.threat.start(ctx);
    this.tubeBuzz = audio.play('sfx.buzz.tube', { loop: true, volume: 0.12, position: this.tube.position, noCaption: true });
    this.tvStatic = audio.play('sfx.static.tv', { loop: true, volume: this.tvStaticLevel, position: new THREE.Vector3(3.95, 0.8, -3.5), noCaption: true, offset: Math.random() * 6 });
    // stopped as the scene exits (BaseScene.track)
    for (const h of [this.hum, this.tubeBuzz, this.figureStatic, this.tvStatic]) if (h) this.track(h);
    this.rain = null;
    this.sirenNext = this.t + 18 + Math.random() * 14;
    this.dropNext = this.t + 3 + Math.random() * 3;
    this.gutterNext = this.t + 9 + Math.random() * 8;
    this.dripNext = this.t + 1.5 + Math.random() * 2;
    this.stutterNext = this.t + 4 + Math.random() * 5;
    this.brownNext = this.t + 10 + Math.random() * 10;
    this.carNext = this.t + 8 + Math.random() * 12;
    this.headNext = this.t + 14 + Math.random() * 12;
    this.headTurned = false;
    this.staticCaptioned = this.buzzCaptioned = false;
    this.staticCaptionAt = -1e9;
    this.swellPending = false;
    this.swellCaption = null;
    this.silenceAt = -1;
    this.silenceDone = false;
    this.duck = 1;
    this.inCorridor = false;
    this.capQueue.length = 0;
    this.capBusyUntil = this.t;
    this.captionAmbient('sfx.hum.test');

    // cutscenes.json "actors": her body for the third-person shots, placed where she stands
    if (this.leah) {
      this.leah.visible = false;
      ctx.cutscenes.registerActor('leah', this.leah, { atPlayer: true, idle: this.leahAnimated ? undefined : this.leahIdle });
    }

    // the scare library's targets (scares.json test_*; volumes are scenes.json triggers): the bulb
    // (its light is animated here: update() multiplies in ctx.scares.levelOf), the barred window
    // and the figure outside it, the locked door's wired glass and the figure seen in it
    ctx.scares.target('test_bulb', { at: this.bulbPivot.clone() });
    ctx.scares.target('test_window', {
      pane: this.windowPane,
      figure: this.slamFigure,
      at: new THREE.Vector3(-3.8, 2.35, 4.05),
      opening: { center: new THREE.Vector3(-3.8, 2.35, 3.995), normal: new THREE.Vector3(0, 0, -1), width: 1.14, height: 0.56 },
    });
    ctx.scares.target('test_door_glass', {
      glass: { center: new THREE.Vector3(4.931, 1.64, 1.5), normal: new THREE.Vector3(-1, 0, 0), width: 0.3, height: 0.36 },
      figure: this.glassFigure,
    });
    this.eater.visible = false;
    ctx.scares.target('test_eater', {
      figure: this.eater,
      face: 2.05,
      onShow: () => {
        this.eaterAction?.reset().play();
        this.eaterMixer?.update(0);
      },
    });
    // the grab demo (scares.json test_grab, 2.7's yank): her look thrown down on the hit
    ctx.scares.target('test_grab', {
      onHit: () => {
        ctx.player.pitch = Math.max(-1.2, ctx.player.pitch - 0.45);
      },
    });
    // the test room has no cut to black: the eater goes when the scare ends
    this.on('scare:end', ({ id }) => {
      if (id === 'test_unfold') this.eater.visible = false;
    });
    if (this.figScreen && this.figPicture) ctx.scares.target('test_figure_screen', { image: this.figPicture.image, hide: [this.figScreen], materials: [this.figPicture.material] });
    // the stealth demo's guard: StealthSystem walks it on test_patrol
    ctx.stealth.bind('test_guard', this.guard);
    // the chase demo: ChaseSystem runs its eater; the window suits breathe with it
    ctx.chase.bind(this.chaser);
    this.breath.clear();
    for (const sc of this.annexScreens) this.breath.add(sc.mat, sc.pos, 0.7);

    // gameplay zones live in scenes.json as box triggers; the scene only listens
    this.on('custom', ({ event, payload }) => {
      if (event === 'test_room.silence') this.startSilence();
      else if (event === 'test_room.static_caption') this.swellPending = !this.staticCaptioned;
      else if (event === 'test_room.corridor') this.setCorridor(ctx, true);
      else if (event === 'test_room.corridor_exit') this.setCorridor(ctx, false);
      else if (event === 'test_room.cine_rim') this.keyCineRim(payload);
      else if (event === 'test_room.cine_mark') this.toMark(ctx, payload);
      else if (event === 'test_room.chase') ctx.chase.start();
      else if (event === 'test_room.cine_rim_off') {
        this.cineRimOn = false;
        this.tubeCheat = 1;
      }
    });
    // a cutscene brings its own captions: the gameplay hiss caption does not carry into its first shot
    this.on('cutscene:start', () => {
      this.swellCaption?.();
      this.swellCaption = null;
    });
  }

  /**
   * Cutscene rim light (cutscenes.json emits `test_room.cine_rim` / `test_room.cine_rim_off`).
   * For the over-the-shoulder shot the window's light, which cannot be seen from the
   * corridor, is borrowed as a cheat of the tube's: a cold key above and ahead of
   * Leah on the tube's side, short reach, flickering with the tube, so her head and
   * shoulder edge separate from the corridor. It snaps on with the cut and fades
   * out over ~1.2 s on the glide back, then the window light goes home (four lights,
   * always). Scene-owned: a scene exit drops it with the scene.
   */
  private cineRimOn = false;
  private cineRim = 0;
  private readonly windowHome = new THREE.Vector3(...(this.lightDef('window').pos ?? [0, 0, 0])); // no copy of the row: an absent light warns (lightDef)
  private readonly windowColor = new THREE.Color(this.lightDef('window').color);
  private readonly windowReach = this.lightDef('window').range ?? 7;
  private readonly rimColor = new THREE.Color(RIM_COLOR);
  private readonly rimOffset = new THREE.Vector3(...RIM_OFFSET);
  private rimReach = RIM_REACH;
  private rimPower = RIM_POWER;
  /** 0..1: how much of the tube's stutter the cine light follows (1 = a cheat of the tube). */
  private rimFollow = 1;
  /** 0..1: the tube's real light for the current shot (a cutscene key; 1 in play). */
  private tubeCheat = 1;

  /**
   * Key the cutscene light for a shot: each emit replaces the previous key (missing
   * fields take the defaults above). Cuts are hard, so the light snaps with the cut.
   */
  private keyCineRim(payload: unknown): void {
    const k = (payload ?? {}) as { offset?: unknown; reach?: unknown; power?: unknown; color?: unknown; follow?: unknown; tube?: unknown };
    const o = k.offset;
    if (Array.isArray(o) && o.length === 3 && o.every((v) => typeof v === 'number')) this.rimOffset.set(o[0], o[1], o[2]);
    else this.rimOffset.set(...RIM_OFFSET);
    this.rimReach = typeof k.reach === 'number' && k.reach > 0 ? k.reach : RIM_REACH;
    this.rimPower = typeof k.power === 'number' && k.power >= 0 ? k.power : RIM_POWER;
    this.rimFollow = typeof k.follow === 'number' ? clamp01(k.follow) : 1;
    this.tubeCheat = typeof k.tube === 'number' ? clamp01(k.tube) : 1;
    this.rimColor.set(typeof k.color === 'string' ? k.color : RIM_COLOR);
    this.cineRimOn = true;
  }

  /**
   * A cutscene's opening emit puts Leah on her mark (payload `{ pos, yaw }` from
   * cutscenes.json) before the "show" that places her body where she stands: the
   * shots are framed for that mark, and the glide back ends on the same spot, so
   * body, shots and first person agree. Hidden behind the first shot's cut.
   */
  private toMark(ctx: GameContext, payload: unknown): void {
    const m = payload as { pos?: unknown; yaw?: unknown } | undefined;
    const pos = m?.pos;
    if (!Array.isArray(pos) || pos.length !== 3 || !pos.every((v) => typeof v === 'number')) return;
    ctx.player.teleport([pos[0], pos[1], pos[2]], typeof m?.yaw === 'number' ? m.yaw : 0);
  }

  private updateCineRim(dt: number, tubeLevel: number): void {
    if (this.cineRimOn) this.cineRim = 1;
    else if (this.cineRim > 0) this.cineRim = Math.max(0, this.cineRim - dt / 1.2);
    const l = this.windowLight;
    if (this.cineRim > 0 && this.leah) {
      // ahead of her, up, on the tube's side of the corridor (toward the centre line)
      const at = this.leah.position;
      l.position.set(at.x + this.rimOffset.x, this.rimOffset.y, at.z + this.rimOffset.z);
      l.color.copy(this.rimColor);
      l.distance = this.rimReach;
      l.intensity = this.rimPower * (1 - this.rimFollow + this.rimFollow * tubeLevel) * this.cineRim;
    } else if (l.distance !== this.windowReach) {
      l.position.copy(this.windowHome);
      l.color.copy(this.windowColor);
      l.distance = this.windowReach;
    }
  }

  /** Silence is a tool: the first time Leah reaches the boarded door, the whole building stops for four seconds. */
  private startSilence(): void {
    if (this.silenceDone) return;
    this.silenceDone = true;
    this.silenceAt = this.t;
    this.nextHumTick = this.t; // apply the cut this frame
  }

  /** The corridor is a long hard tube: a longer tail and wetter steps than the cluttered room. */
  private setCorridor(ctx: GameContext, on: boolean): void {
    if (on === this.inCorridor) return;
    this.inCorridor = on;
    // presets carry tail length, wet level, early reflections (corridor flutter) and the footstep send
    ctx.audio.setReverb(on ? 'corridor' : 'room');
  }

  /** Close enough to the figure: a swell of the same hiss carries the threat caption. */
  private staticSwell(ctx: GameContext): void {
    if (this.staticCaptioned) return;
    this.staticCaptioned = true;
    this.staticCaptionAt = this.t;
    // a one-shot (the manifest entry loops: never inherit that here), started silent
    // and shaped by updateAudio: rises over ~1.8 s, holds, dies away over 2 s
    this.swell?.stop(0.1);
    this.swell = ctx.audio.play('sfx.static.suit', { loop: false, volume: 0, position: this.figurePos, refDistance: 1, rolloff: 0, noCaption: true, threat: true, occlusion: true, offset: Math.random() * 0.8 });
    this.swell.setOcclusion(this.threat.occ, 0);
    this.track(this.swell);
    this.swellAt = this.t;
    this.swellCaption = this.captionThreat(ctx, 'sfx.static.suit');
  }

  // ---- captions: at most one ambient caption at a time from this scene ----

  private captionSeconds(ctx: GameContext, id: string): number {
    return ctx.data.subtitles.captions[id]?.seconds ?? 2;
  }

  /** Queue an ambient caption; it shows when the last one has gone (and never during the silence). */
  private captionAmbient(id: string): void {
    if (this.capQueue.indexOf(id) < 0) this.capQueue.push(id);
  }

  /** A threat caption never waits behind ambience. */
  private captionThreat(ctx: GameContext, id: string): (() => void) | null {
    const remove = ctx.audio.caption(id);
    this.capBusyUntil = this.t + this.captionSeconds(ctx, id) + 0.4;
    return remove;
  }

  private pumpCaptions(ctx: GameContext, quiet: number): void {
    if (!this.capQueue.length || this.t < this.capBusyUntil || quiet < 1) return;
    const id = this.capQueue.shift()!;
    ctx.audio.caption(id);
    this.capBusyUntil = this.t + this.captionSeconds(ctx, id) + 0.4;
  }

  /** How much of the room's bed is left: 1 = normal, 0 = dead air (the staged silence). */
  private silenceGain(): number {
    if (this.silenceAt < 0) return 1;
    const st = this.t - this.silenceAt;
    if (st < 0.12) return 1 - st / 0.12; // cut fast: the absence should be felt
    if (st < 4.2) return 0;
    if (st < 7.2) return (st - 4.2) / 3; // creep back
    return 1;
  }

  /** Scene sound: hum wobble, rain detail, a far siren, the drip, static that rises near the figure. */
  private updateAudio(ctx: GameContext, dripLanded: boolean, headTurnStarted: boolean): void {
    const t = this.t;
    const audio = ctx.audio;
    const p = ctx.player.position;

    const dx = p.x - this.figurePos.x;
    const dz = p.z - this.figurePos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    // the hum's duck starts only inside 6 m, so the static's rise is heard from 8 m in (round 6: it was flat 8 -> 4 m)
    const duckNear = smoothstep(6, 1.2, d);
    const quiet = this.silenceGain();

    // rain somewhere overhead, faded in once the room has settled (about -47 dBFS); muffled by the
    // building (P2 round 2: low-passed at 1.1 kHz, it no longer fills the 1.5-7 kHz band the static lives in)
    if (!this.rain && t > 2.5) {
      this.rain = audio.play('amb.rain.distant', { loop: true, volume: this.rainLevel, fadeIn: 4, noCaption: true });
      this.track(this.rain);
      this.captionAmbient('amb.rain.distant');
    }

    // the rain's detail: single drops off the window bars and the pipe, and
    // now and then a gutter outside chokes and trickles
    if (t >= this.dropNext && quiet > 0.5) {
      this.dropNext = t + 1.2 + Math.random() * 4.5;
      const soft = Math.random() < 0.45;
      const spot = this.dropSpots[Math.floor(Math.random() * this.dropSpots.length)];
      audio.play(soft ? 'sfx.droplet.soft' : 'sfx.droplet', {
        volume: (soft ? 0.05 : 0.035) * (0.6 + Math.random() * 0.4),
        position: spot,
        rate: 0.85 + Math.random() * 0.3,
        refDistance: 1,
        noCaption: true,
      });
    }
    if (t >= this.gutterNext && quiet > 0.5) {
      this.gutterNext = t + 22 + Math.random() * 26;
      audio.play('amb.gutter.trickle', { volume: 0.05, position: this.gutterPos, rate: 0.9 + Math.random() * 0.2, refDistance: 2, noCaption: true });
    }

    // the hum breathes 2-4 %, sags with the bulb's brownouts, and backs off (up
    // to -10 dB, from 6 m in) as the static rises, along with the room tone
    if (t >= this.nextHumTick) {
      this.nextHumTick = t + (this.silenceAt >= 0 ? 0.05 : 0.2);
      this.duck = 1 - 0.68 * duckNear;
      const w = 1 + 0.025 * Math.sin(t * 0.73) + 0.012 * Math.sin(t * 2.9 + 1);
      this.hum?.setVolume(this.humLevel * w * (0.7 + 0.3 * (this.bulb.intensity / this.bulbPower)) * this.duck * quiet, quiet < 1 ? 0.06 : 0.2);
      this.tubeBuzz?.setVolume(0.12 * quiet * (0.6 + 0.4 * this.duck), quiet < 1 ? 0.06 : 0.2);
      this.rain?.setVolume(this.rainLevel * quiet, quiet < 1 ? 0.06 : 0.3);
      const tone = this.duck * quiet;
      if (Math.abs(tone - this.lastTone) > 0.02 || (tone === 0) !== (this.lastTone === 0)) {
        this.lastTone = tone;
        audio.setRoomTone(tone, quiet < 1 ? 0.08 : 0.3);
      }
    }

    // a two-tone siren, far off, every 45-90 s (about -46 dBFS)
    if (!this.sirenHi && t >= this.sirenNext && quiet === 1) {
      this.sirenHi = audio.play('sfx.siren.distant', { loop: true, volume: 0, noCaption: true });
      this.sirenLo = audio.play('sfx.siren.distant', { loop: true, volume: 0, rate: 0.79, noCaption: true });
      this.sirenAt = t;
      this.sirenPhase = -1;
      // only worth a caption if nothing else is waiting
      if (!this.capQueue.length) this.captionAmbient('sfx.siren.distant');
    }
    if (this.sirenHi && this.sirenLo) {
      const st = t - this.sirenAt;
      const dur = 9;
      if (st >= dur) {
        this.sirenHi.stop(0.3);
        this.sirenLo.stop(0.3);
        this.sirenHi = this.sirenLo = null;
        this.sirenNext = t + 45 + Math.random() * 45;
        const i = this.capQueue.indexOf('sfx.siren.distant');
        if (i >= 0) this.capQueue.splice(i, 1); // gone before its caption came up: drop it
      } else {
        const phase = Math.floor(st / 0.7) & 1;
        if (phase !== this.sirenPhase) {
          this.sirenPhase = phase;
          // swells in and dies away as it passes, blocks away
          const env = 0.02 * Math.sin((st / dur) * Math.PI) * quiet;
          this.sirenHi.setVolume(phase ? 0 : env, 0.09);
          this.sirenLo.setVolume(phase ? env : 0, 0.09);
        }
      }
    }

    // the drip lands in the basin (the rings start on the same frame: update)
    if (dripLanded && quiet > 0.5) audio.play('sfx.drip', { volume: 0.35, position: this.dripPos, rate: 0.85 + Math.random() * 0.35, refDistance: 1, noCaption: true });

    // static: louder, higher and brighter with nearness; the picture itself
    // starts to crackle from 10 m
    // the eaters' shared distance curve (src/audio/threatCurve.ts), under the score in a cutscene
    // (ThreatPresence: the loop's level, occlusion (a wall between the
    // listener and the chest screen takes OCCLUSION_DB and the top off its static), the near
    // caption, the step dip, the pitch, its glow, the low caption band and the snow)
    const threat = this.threat;
    threat.update(ctx, t, Math.max(quiet, 0.15), this.calm ? 0.6 : 1);
    const base = threat.base;
    const blocked = threat.blocked;
    this.swell?.setOcclusion(threat.occ);
    // the swell and its caption wait for the figure to be in clear view (its trigger covers the corridor and its mouth)
    if (this.swellPending && !blocked && ctx.state === 'playing') {
      this.swellPending = false;
      this.staticSwell(ctx);
    }
    if (this.swell) {
      const st = t - this.swellAt;
      if (st > 5.0) {
        this.swell.stop(0.05);
        this.swell = null;
      } else {
        // raised-cosine rise and fall: a swell, never a step (about +3.5 dB at its crest)
        const env = st < 1.8 ? 0.5 - 0.5 * Math.cos((st / 1.8) * Math.PI) : st < 2.9 ? 1 : st < 4.9 ? 0.5 + 0.5 * Math.cos(((st - 2.9) / 2) * Math.PI) : 0;
        this.swell.setVolume(1.2 * base * env * quiet, 0.08);
      }
    }
    this.tvStatic?.setVolume(this.tvStaticLevel * quiet, 0.2);

    // the tube's buzz gets its caption once Leah is under it and the hiss caption has gone
    const bx = p.x - this.tubeBuzzPos.x;
    const bz = p.z - this.tubeBuzzPos.z;
    if (!this.buzzCaptioned && this.staticCaptioned && bx * bx + bz * bz < 16 && t - this.staticCaptionAt > 5) {
      this.buzzCaptioned = true;
      this.captionAmbient('sfx.buzz.tube');
    }

    // its head turns: a dry crackle from the rig
    if (headTurnStarted && this.figureHead) {
      this.figureHead.getWorldPosition(this.headPos);
      audio.play('sfx.static.crackle', { volume: 0.15 * Math.max(quiet, 0.3), position: this.headPos, rate: 0.9 + Math.random() * 0.2, noCaption: true, threat: true, occlusion: true }).setOcclusion(threat.occ, 0);
      // the hiss caption speaks for the rig: the crackle only gets its own line
      // long after it, and never from too far off to hear
      if (this.staticCaptioned && t - this.staticCaptionAt > 12 && d < 7) this.captionThreat(ctx, 'sfx.static.crackle');
    }

    if (this.silenceAt >= 0 && t - this.silenceAt > 7.4) this.silenceAt = -1;
    this.pumpCaptions(ctx, quiet);
  }

  /**
   * The bulb's mirror image in the basin: where the line from the eye to the bulb's
   * reflection (mirrored in the water plane) meets the water. Seen from most of the
   * room that point is off the basin; then the smear rests on the nearest stretch of
   * water and dims, so the water always carries a little warm light that moves with
   * Leah. It shivers a pixel either way with the ripples.
   */
  private placeBulbReflection(ctx: GameContext, car: number): void {
    const W = 0.054;
    ctx.activeCamera.getWorldPosition(_eye);
    const bp = this.bulb.position;
    const my = 2 * W - bp.y;
    const k = (_eye.y - W) / Math.max(0.05, _eye.y - my);
    let x = _eye.x + (bp.x - _eye.x) * k;
    let z = _eye.z + (bp.z - _eye.z) * k;
    const cx = Math.min(-2.12, Math.max(-4.88, x));
    const cz = Math.min(3.88, Math.max(1.12, z));
    const off = Math.hypot(x - cx, z - cz);
    x = cx + 0.006 * Math.sin(this.t * 7.3) + 0.004 * Math.sin(this.t * 17.9);
    z = cz + 0.005 * Math.sin(this.t * 5.1 + 1);
    this.bulbRefl.position.set(x, W + 0.003, z);
    // long axis toward the eye (reflections stretch toward the viewer)
    this.bulbRefl.rotation.y = Math.atan2(_eye.x - x, _eye.z - z);
    this.bulbRefl.updateMatrix();
    const near = off < 0.01 ? 1 : Math.max(0.1, 1 - off / 1.2);
    this.bulbReflMat.opacity = 0.42 * near * (this.bulb.intensity / this.bulbPower) * (1 - 0.4 * car);
    // stretched toward the eye by the ripples, longer the lower the angle; a slow breathing wobble
    this.bulbRefl.scale.set(1 + 0.12 * Math.sin(this.t * 1.3), off < 0.01 ? 0.85 + 0.25 * Math.sin(this.t * 0.7 + 2) : 0.35, 1);
  }

  /** Is the figure's head inside the middle of the view (about 30 degrees either way) and not too far? */
  private watchingFigure(ctx: GameContext): boolean {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    _to.set(this.figurePos.x - _eye.x, 1.62 - _eye.y, this.figurePos.z - _eye.z);
    const dist = _to.length();
    return dist < 14 && _to.dot(_fwd) > 0.86 * dist;
  }

  /*
   * The per-frame loops live in small methods of their own (allocation pass): a loop body
   * that runs several times a frame reaches V8's optimizing tier within a few dozen frames,
   * where its doubles stay unboxed, while one long update() stays in the baseline tier for
   * many seconds and boxes every intermediate double (a heap number each).
   */

  /** The reflected slivers drift sideways against each other, with a quicker shiver after each drop lands. */
  private driftRefls(t: number, stir: number): void {
    const refls = this.refls;
    for (let i = 0; i < refls.length; i++) {
      const m = refls[i];
      m.position.x = 0.035 * Math.sin(t * 0.6 + i * 2.1) + 0.012 * stir * Math.sin(t * 13 + i * 1.7);
      m.updateMatrix();
    }
  }

  /** The mirrored room shivers with the ripples: a centimetre or two of slow sway, a quicker tremble after each drop. */
  private shiverMirror(t: number, tremble: number): void {
    const meshes = this.mirrorMeshes;
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.position.set(0.012 * Math.sin(t * 0.7 + i * 1.3) + 0.008 * tremble * Math.sin(t * 15 + i), 0, 0.01 * Math.sin(t * 0.53 + i * 0.7) + 0.006 * tremble * Math.sin(t * 13 + i * 2));
      m.updateMatrix();
    }
  }

  /** The window's reflected bands slide against each other, each on its own swell (every vertex's x, in place). */
  private slidePane(t: number, tremble: number): void {
    const pp = this.mirrorPane.geometry.getAttribute('position') as THREE.BufferAttribute;
    const xyz = pp.array as Float32Array;
    const rest = this.paneRest;
    const per = pp.count / this.paneBands;
    for (let k = 0; k < this.paneBands; k++) {
      const dx = 0.028 * Math.sin(t * (0.9 + 0.13 * k) + k * 1.9) + 0.016 * tremble * Math.sin(t * 14 + k * 2.3);
      const sq = 1 - 0.06 * (0.5 + 0.5 * Math.sin(t * 0.6 + k));
      const end = (k + 1) * per * 3;
      for (let j = k * per * 3; j < end; j += 3) xyz[j] = rest[j] * sq + dx;
    }
    pp.needsUpdate = true;
  }

  /** The drop's rings spread from where it landed, one after another, and fade. */
  private spreadRings(t: number): void {
    for (let k = 0; k < this.rings.length; k++) {
      const age = t - this.dropLandedAt - k * 0.24;
      const ring = this.rings[k];
      if (age >= 0 && age < 1.1) {
        const sc = 0.025 + age * (0.15 + 0.03 * k);
        ring.scale.set(sc, sc, sc);
        this.ringMats[k].opacity = 0.42 * (1 - age / 1.1) * (1 - 0.28 * k);
        ring.visible = true;
      } else ring.visible = false;
    }
  }

  /**
   * Each flame leans and stretches on its own draught; its pools slide with it (calm: a slow,
   * small drift only). From beforeRender, after _frustum is set: a candle out of view is skipped.
   */
  private swayCandles(t: number, calm: boolean): void {
    const sway = calm ? 0.0015 : 0.005;
    for (let c = 0; c < this.candles.length; c++) {
      const cd = this.candles[c];
      // out of view (flame, pools, wall glow and halo all lie within CANDLE_VIEW_RADIUS of the wick): nothing to place
      _sphere.center.copy(cd.wick);
      if (!_frustum.intersectsSphere(_sphere)) continue;
      const ph = cd.phase;
      const lx = sway * (Math.sin(t * 1.3 + ph) * 0.6 + Math.sin(t * 3.1 + ph * 2) * 0.3 + (calm ? 0 : Math.sin(t * 8.7 + ph) * 0.15));
      const lz = sway * (Math.sin(t * 1.1 + ph * 3) * 0.5 + (calm ? 0 : Math.sin(t * 5.3 + ph) * 0.25));
      const stretch = 1 + (calm ? 0.03 : 0.14) * Math.sin(t * (calm ? 1.7 : 6.1) + ph) * Math.sin(t * (calm ? 0.9 : 2.3) + ph * 2);
      if (cd.flame) {
        cd.flame.position.set(cd.wick.x + lx * 0.5, cd.wick.y, cd.wick.z + lz * 0.5);
        cd.flame.rotation.set(lz * 18, 0, -lx * 18);
        cd.flame.scale.set(1, stretch, 1);
      }
      cd.tip.set(cd.wick.x + lx * 2, cd.wick.y + 0.03 * stretch, cd.wick.z + lz * 2);
      // the light comes from the flame: its pools slide with it, magnified by the distance
      for (let k = 0; k < cd.pools.length; k++) cd.pools[k].position.set(lx * 4, 0, lz * 4);
    }
  }

  /**
   * View-dependent work on the camera pose this frame draws (after the player and any
   * cutscene camera moved): the halos turn to the eye, and the basin's reflections (the
   * slivers, the mirrored room, the window's bands, the bulb's smear) move only while the
   * basin can be seen. Everything there is a function of the scene clock and the eye, so a
   * basin that comes back into view is placed on that same frame, exactly as if it had
   * been animated all along. Unreal: the material's world-position offset / a tick gated
   * by WasRecentlyRendered.
   */
  beforeRender(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    cam.updateWorldMatrix(true, false); // also refreshes matrixWorldInverse
    _m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m4);
    const t = this.t;
    // the candles first: a candle's halo rides its flame's tip
    this.swayCandles(t, this.calm);
    this.placeHalos(ctx);
    // the basin's opening (everything mirrored lies behind it)
    if (!_frustum.intersectsBox(BASIN_VIEW)) return;
    this.driftRefls(t, this.stir);
    this.shiverMirror(t, this.tremble);
    this.slidePane(t, this.tremble);
    this.placeBulbReflection(ctx, this.car);
  }

  update(dt: number, ctx: GameContext): void {
    const t = (this.t += dt);
    if (this.eater.visible) this.eaterMixer?.update(dt);
    // reduce flashing: every flicker, dip and sweep below becomes a gentle change
    const calm = ctx.settings.get('reduceFlashing');
    if (calm !== this.calm) {
      this.calm = calm;
      setStaticCalm(calm);
    }

    // 1. bulb: swings a few centimetres on its flex; nervous, mostly steady
    const a = 0.045 * Math.sin(t * 0.83) + 0.015 * Math.sin(t * 2.1);
    const b = 0.03 * Math.sin(t * 0.61 + 1.3);
    this.bulbRig.rotation.set(b, 0, a);
    const L = this.bulbDrop + 0.05;
    this.bulb.position.set(
      this.bulbPivot.x + L * Math.sin(a),
      this.bulbPivot.y - L * Math.cos(a) * Math.cos(b),
      this.bulbPivot.z - L * Math.cos(a) * Math.sin(b),
    );
    const dip = Math.sin(t * 37) * Math.sin(t * 13.3) > 0.94 ? (calm ? 0.9 : 0.45) : 1;
    // the scare library's flicker (scares.json test_flicker) multiplies in: 1 when none runs
    const brown = (0.96 + 0.04 * Math.sin(t * 6.1) * Math.sin(t * 2.3)) * ctx.scares.levelOf('test_bulb');
    this.bulb.intensity = this.bulbPower * dip * brown;
    this.bulb.target.position.set(this.bulb.position.x, 0, this.bulb.position.z);
    this.bulbMat.emissiveIntensity = 0.4 + 0.6 * dip * brown;
    this.bulbPoolMat.opacity = this.bulbPool * (0.3 + 0.7 * dip * brown);

    // 2. window: a slow breath, and now and then a car's headlights sweep past
    // (every 16-36 s, each sweep its own length)
    if (t >= this.carNext) {
      this.carAt = t;
      this.carDur = 1.8 + Math.random() * 1.6;
      this.carNext = t + 16 + Math.random() * 20;
    }
    const cs = (t - this.carAt) / this.carDur;
    const car = (cs >= 0 && cs < 1 ? Math.sin(cs * Math.PI) : 0) * (calm ? 0.35 : 1);
    this.windowLight.intensity = this.windowPower * (0.92 + 0.08 * Math.sin(t * 0.4) + car * car);
    this.windowMat.emissiveIntensity = 0.85 + 0.6 * car;
    this.reflMat.opacity = this.reflBase * (0.9 + 0.1 * Math.sin(t * 1.7) * Math.sin(t * 0.9)) * (1 + 0.9 * car);
    // the reflected slivers drift sideways against each other (about a low-res pixel
    // every 0.3 s), with a quicker shiver for a moment after each drop lands
    // (placed in beforeRender, on the pose drawn, and only while the basin is in view)
    const stir = Math.max(0, 1 - (t - this.dropLandedAt) / 1.2);
    this.stir = stir;
    this.car = car;
    // the reflection shivers with the ripples (calm: the slow sway only)
    this.tremble = calm ? 0 : stir;
    // 3. tube: 100 Hz shimmer, a stutter every 5-14 s, a rarer longer brownout (12-26 s)
    let lv = 0.93 + 0.07 * Math.sin(t * 91) * Math.sin(t * 17);
    if (t >= this.stutterNext) {
      this.stutterAt = t;
      this.stutterLen = 0.35 + Math.random() * 0.5;
      this.stutterSeed = Math.floor(Math.random() * 7) + 3;
      this.stutterNext = t + 5 + Math.random() * 9;
    }
    const cyc = t - this.stutterAt;
    if (cyc >= 0 && cyc < this.stutterLen) lv = calm ? 0.8 : ((Math.floor(cyc * 16) * this.stutterSeed) % 5) < 2 ? 0.12 : 0.85;
    if (t >= this.brownNext) {
      this.brownAt = t;
      this.brownNext = t + 12 + Math.random() * 14;
    }
    if (t - this.brownAt < 0.35) lv = calm ? 0.7 : 0.22;
    this.tube.intensity = 9 * lv * this.tubeCheat;
    this.tubeMat.emissiveIntensity = 0.15 + 0.85 * lv;
    this.tubeGlowMat.opacity = this.tubeGlow * lv;
    this.updateCineRim(dt, lv);

    // the door: every 25-50 s something passes outside, and the light under the door
    // and through the glass dims for a couple of seconds (a slow dim, never a flash)
    if (t >= this.doorShadowNext) {
      this.doorShadowAt = t;
      this.doorShadowNext = t + 25 + Math.random() * 25;
    }
    const ds = (t - this.doorShadowAt) / 2.2;
    const shade = ds >= 0 && ds < 1 ? Math.sin(ds * Math.PI) * (calm ? 0.35 : 0.65) : 0;
    this.doorLeakMat.opacity = this.doorLeak * (1 - shade);
    this.doorFanMat.opacity = this.doorFan * (1 - shade);
    // while the reflection demo runs the lamp's light dies out of the glass (a slow dim, never a
    // flash), so the pane turns into a dark mirror: what shows in it is behind her, in the room
    const mirrorTo = ctx.scares.isRunning('test_reflection') ? 1 : 0;
    this.glassMirror += Math.max(-dt / 0.6, Math.min(dt / 0.6, mirrorTo - this.glassMirror));
    this.doorGlassMat.emissiveIntensity = this.doorGlass * (1 - 0.6 * shade) * (1 - 0.97 * this.glassMirror);

    this.updateStealthDemo(dt, ctx);
    this.updateChaseDemo(dt, ctx);

    // 4. red lamp: slow emergency pulse; fuse-box LED blinks
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.4);
    // the figure browns the lamp out as Leah closes on it: inside ~3 m the end wall's red
    // wash (seen past its neck and shoulders) sinks, so it never reads as red on the
    // silhouette; from farther off the barricaded door glows as before
    const fx = ctx.player.position.x - this.figurePos.x;
    const fz = ctx.player.position.z - this.figurePos.z;
    const redNear = 1 - 0.8 * smoothstep(3.2, 1.7, Math.sqrt(fx * fx + fz * fz));
    this.red.intensity = this.redPower * pulse * redNear;
    this.redPoolMat.opacity = 0.3 * pulse * redNear;
    // (the lamp and its halo sink too: up close they sit right behind the figure's head,
    // and a red blob there swallows the balaclava's outline)
    this.redMat.emissiveIntensity = (0.6 + 0.4 * pulse) * (0.3 + 0.7 * redNear);
    this.ledMat.emissiveIntensity = t % 1.6 < 0.12 ? (calm ? 0.5 : 1.2) : 0.15;
    this.redHaloMat.opacity = 0.36 * (0.55 + 0.45 * pulse) * (0.15 + 0.85 * redNear);

    // water creeps; a drop gathers and falls every 1.8-5 s (now and then two close
    // together) and rings out
    this.waterTex.offset.set(t * 0.02, t * 0.013);
    const fall = 0.7; // 2.5 m from the pipe to the water
    if (t >= this.dripNext) {
      this.dripAt = t;
      this.dripNext = t + (Math.random() < 0.18 ? fall + 0.3 + Math.random() * 0.35 : 1.8 + Math.random() * 3.2);
    }
    const dc = t - this.dripAt;
    const dripLanded = this.prevDrip < fall && dc >= fall;
    this.prevDrip = dc;
    if (dc < fall) {
      const k = dc / fall;
      this.drop.visible = true;
      this.drop.position.y = this.dripTop - (this.dripTop - 0.06) * k * k;
    } else this.drop.visible = false;
    if (dripLanded) this.dropLandedAt = t;
    this.spreadRings(t);

    // candle light gutters: its pools breathe (each flame leans and stretches on its own
    // draught, its pools sliding with it: swayCandles, from beforeRender). REDUCE FLASHING
    // keeps only a slow, small drift: no quick brightness changes at all
    const gut = 0.86 + (calm ? 0.25 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + (calm ? 0 : 0.06 * Math.sin(t * 23.1)));
    this.candleGlowMat.opacity = this.candleGlow * gut;
    this.candleWallMat.opacity = this.candleWall * gut;
    this.flameMat.emissiveIntensity = 0.9 + 0.3 * (gut - 0.86) * 5;
    this.candleHaloMat.opacity = 0.5 * (0.75 + 1.5 * (gut - 0.86));
    const k = staticFlicker();
    this.tvGlowMat.opacity = this.tvGlow * (0.45 + 2.2 * (k - 0.82));

    // the figure never moves... except, every 18-45 s, its head does: only while
    // Leah is not looking at it, and it turns back the same way (unseen, or after 9 s)
    let headTurnStarted = false;
    if (this.figureHead) {
      const h = this.figureHead.rotation;
      if (!this.headTurned && t >= this.headNext && !this.watchingFigure(ctx)) {
        this.headTurned = headTurnStarted = true;
        this.headAt = t;
        h.set(this.headRest.x + 0.08, this.headRest.y - 0.22, this.headRest.z + 0.32);
      } else if (this.headTurned && t - this.headAt > 2.4 && (!this.watchingFigure(ctx) || t - this.headAt > 9)) {
        this.headTurned = false;
        this.headNext = t + 18 + Math.random() * 27;
        h.copy(this.headRest);
      }
    }

    // halos ride their lights (the bulb's swings; the candles' lean) and dim with them
    this.bulbHaloMat.opacity = 0.34 * (0.25 + 0.75 * dip * brown);
    this.tubeHaloMat.opacity = 0.26 * lv;

    this.updateAudio(ctx, dripLanded, headTurnStarted);
  }

  exit(ctx: GameContext): void {
    this.sirenHi?.stop(0.3);
    this.sirenLo?.stop(0.3);
    this.sirenHi = this.sirenLo = this.figureStatic = this.hum = this.rain = this.tubeBuzz = this.tvStatic = this.swell = null;
    this.swellAt = -1;
    this.swellPending = false;
    this.swellCaption = null;
    this.silenceAt = -1;
    this.lastTone = 1;
    this.capQueue.length = 0;
    this.threat.stop(ctx);
    if (this.calm) setStaticCalm(false);
    this.calm = false;
  }

  dispose(): void {
    super.dispose();
    this.threat?.dispose();
    this.guardTakes?.dispose();
    this.guardTakes = null;
    for (const t of this.ownTextures) t.dispose();
    this.ownTextures = [];
    this.waterTex?.dispose();
  }

  // =====================================================================
  // Batching helpers: everything static becomes one mesh per material
  // =====================================================================

  private ownMat<T extends THREE.Material>(m: T, batchKey?: string): T {
    this.own(m);
    if (batchKey) this.batches.set(batchKey, { mat: m, geos: [] });
    return m;
  }

  /** Vertex-coloured PS1 material per texture, shared by every batched piece. */
  private batchFor(tex: string): { mat: THREE.Material; geos: THREE.BufferGeometry[] } {
    if (this.mirrorMode) {
      // the reflection's own batch per texture (same material), so it can wobble on its own
      const key = `mirror:${tex}`;
      let mb = this.batches.get(key);
      if (!mb) {
        this.mirrorMode = false;
        mb = { mat: this.batchFor(tex).mat, geos: [] };
        this.mirrorMode = true;
        this.batches.set(key, mb);
      }
      return mb;
    }
    if (this.annex) {
      // the chase demo's loop: batches of its own (same materials), culled apart from the room
      const key = `annex:${tex}`;
      let ab = this.batches.get(key);
      if (!ab) {
        this.annex = false;
        ab = { mat: this.batchFor(tex).mat, geos: [] };
        this.annex = true;
        this.batches.set(key, ab);
      }
      return ab;
    }
    let bt = this.batches.get(tex);
    if (!bt) {
      let mat: THREE.Material;
      if (tex === 'puddle') {
        // standing water on the floor: darker than the concrete it covers, and it
        // takes the warm pools (additive, drawn after) like a wet sheen
        mat = createPS1Material({ map: this.waterTex, color: '#2c383c', transparent: true, opacity: 0.7, vertexColors: true, baked: true });
      } else {
        mat = createPS1Material({ map: this.ctx.assets.getTexture(tex), vertexColors: true, baked: true });
      }
      this.own(mat);
      bt = { mat, geos: [] };
      this.batches.set(tex, bt);
    }
    return bt;
  }

  /** A box through BaseScene.addBox (collider + world UVs), then folded into its batch. */
  private piece(o: Piece): void {
    const tex = o.tex ?? 'tex.concrete';
    const bt = this.batchFor(tex);
    const mesh = this.addBox({
      size: o.size,
      pos: o.pos,
      rotY: o.rotY,
      material: bt.mat,
      texScale: o.texScale ?? 2,
      cell: o.cell ?? 1.5,
      surface: o.surface,
      collide: this.mirrorMode ? false : o.collide,
    });
    this.scene.remove(mesh);
    if (o.uvShift) {
      const uv = mesh.geometry.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + o.uvShift[0], uv.getY(i) + o.uvShift[1]);
    }
    const geo = mesh.geometry.toNonIndexed();
    mesh.geometry.dispose();
    geo.applyMatrix4(mesh.matrix);
    let tint: THREE.ColorRepresentation = o.tint ?? '#ffffff';
    if (o.vary) {
      // this wall's own batch of brick and its own years of dirt
      const h1 = hash3(Math.round(o.pos[0] * 10), Math.round(o.pos[1] * 10), Math.round(o.pos[2] * 10));
      const h2 = hash3(Math.round(o.pos[2] * 10), Math.round(o.pos[0] * 10), 41);
      const v = 1 + o.vary * (h1 - 0.5) * 0.22;
      const w = o.vary * (h2 - 0.5) * 0.12;
      tint = new THREE.Color(tint).multiplyScalar(v);
      tint.r *= 1 + w;
      tint.b *= 1 - w;
    }
    this.bake(geo, tint, o.grime ?? 1, 1, o.fill ?? 1, o.soot ?? 0);
    if (this.mirrorMode) this.mirrorGeo(geo);
    bt.geos.push(geo);
  }

  /** Small decorative box, centred at pos, any rotation. No collider (keep these out of reach or tiny). */
  private box(size: V3, pos: V3, tex: string, tint: THREE.ColorRepresentation, rx = 0, ry = 0, rz = 0): void {
    const g = new THREE.BoxGeometry(...size);
    this.fold(g, pos, tex, tint, rx, ry, rz, 0.5);
  }

  /** Cylinder (6 sides) centred at pos; default axis is Y. */
  private cylinder(pos: V3, r: number, len: number, tint: THREE.ColorRepresentation, tex: string, rx = 0, ry = 0, rz = 0): void {
    const g = new THREE.CylinderGeometry(r, r, len, 6, Math.max(1, Math.round(len / 1.5)));
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * len * 0.5);
    this.fold(g, pos, tex, tint, rx, ry, rz, 0.6);
  }

  /** Sagging cable between two points, built from short segments. */
  private catenary(a: V3, b: V3, sag: number, r: number, tint: THREE.ColorRepresentation, segs: number): void {
    const pa = new THREE.Vector3();
    const pb = new THREE.Vector3();
    const p = (k: number, out: THREE.Vector3) =>
      out.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k);
    for (let i = 0; i < segs; i++) {
      p(i / segs, pa);
      p((i + 1) / segs, pb);
      const len = pa.distanceTo(pb);
      const g = new THREE.CylinderGeometry(r, r, len, 4);
      _v.subVectors(pb, pa).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(_up, _v);
      g.applyQuaternion(q);
      const mid = pa.clone().add(pb).multiplyScalar(0.5);
      this.fold(g, [mid.x, mid.y, mid.z], 'tex.metal', tint, 0, 0, 0, 0.3);
    }
  }

  private fold(g: THREE.BufferGeometry, pos: V3, tex: string, tint: THREE.ColorRepresentation, rx: number, ry: number, rz: number, grime: number): void {
    const geo = g.toNonIndexed();
    g.dispose();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    this.bake(geo, tint, grime);
    if (this.mirrorMode) this.mirrorGeo(geo);
    this.batchFor(tex).geos.push(geo);
  }

  /** Emissive one-off mesh (not batched). */
  private glow(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, intensity: number, opacity = 1): THREE.Mesh {
    const m = this.ownMat(createPS1Material({ color: '#000000', emissive: color, transparent: opacity < 1, opacity }));
    m.emissiveIntensity = intensity;
    const mesh = new THREE.Mesh(g, m);
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return mesh;
  }

  /**
   * Baked vertex colour: tint x grime. Mottling, rising damp on walls, rust
   * streaks, nicotine toward the ceiling, dark wet corners on the floor,
   * water stains on the ceiling. PS1 games baked this kind of thing too.
   */
  private bake(geo: THREE.BufferGeometry, tint: THREE.ColorRepresentation, amount: number, light = 1, fill = 1, soot = 0): void {
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const n = pos.count;
    const col = new Float32Array(n * 3);
    const lit = new Float32Array(n * 3);
    const base = new THREE.Color(tint);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const nx = nrm.getX(i);
      const ny = nrm.getY(i);
      const nz = nrm.getZ(i);
      let f = (0.74 + 0.36 * vnoise(x * 1.9, y * 1.9, z * 1.9)) * (0.78 + 0.3 * vnoise(x * 0.45 + 7, y * 0.45, z * 0.45 - 3));
      let r = 1;
      let g = 1;
      let b = 1;
      if (Math.abs(ny) < 0.5) {
        // walls: rising damp, cold and dark near the floor
        if (y < 0.8) {
          const k = 1 - y / 0.8;
          f *= 1 - 0.5 * k;
          r *= 1 - 0.15 * k;
          g *= 1 - 0.04 * k;
          // brick: soot and damp wicked up out of the floor, ragged along its top edge
          if (soot > 0) {
            const along = Math.abs(nx) > 0.5 ? z : x;
            const top = 0.8 * (0.75 + 0.25 * vnoise(along * 1.7, 2, nx * 3 + nz * 7));
            const ks = clamp01(1 - y / top);
            f *= 1 - soot * ks * ks * (3 - 2 * ks);
            r *= 1 - 0.08 * ks;
          }
        }
        // streaks running down from the ceiling
        const along = Math.abs(nx) > 0.5 ? z : x;
        const st = vnoise(along * 2.7, 0.5, nx * 3 + nz * 5 + 9);
        if (st > 0.6 && y > 0.3) {
          const k = Math.min(1, (st - 0.6) * 3);
          f *= 1 - 0.38 * k;
          b *= 1 - 0.2 * k;
        }
        // nicotine toward the ceiling
        if (y > 1.8) {
          const k = Math.min(1, (y - 1.8) / 0.9);
          g *= 1 - 0.07 * k;
          b *= 1 - 0.3 * k;
          f *= 1 - 0.12 * k;
        }
        // green-black weep under the window
        if (nz < -0.5 && z > 3.9 && Math.abs(x + 3.8) < 0.55 && y < 2.05) {
          f *= 0.62;
          r *= 0.8;
        }
      } else if (ny > 0.5) {
        // floors: darker into the corners and along walls
        let d = z > -4 ? Math.min(5 - Math.abs(x), 4 - Math.abs(z)) : 1 - Math.abs(x);
        if (x < -5) d = 0.2;
        f *= 0.5 + 0.5 * clamp01(d / 0.9);
        const s = vnoise(x * 0.9 + 11, 0, z * 0.9);
        if (s > 0.58) {
          f *= 1 - (s - 0.58) * 1.6;
          r *= 0.94;
        }
        // the flooded corner: green-black silt
        if (x < -1.9 && z > 0.9 && y < 0.02) {
          f *= 0.55;
          r *= 0.75;
          b *= 0.9;
        }
      } else {
        // ceilings: a shade darker (the leak rings and soot are hard-edged decals: buildStains)
        f *= 0.75;
      }
      f = 1 - amount * (1 - f);
      const ra = 1 - amount * (1 - r);
      const ga = 1 - amount * (1 - g);
      const ba = 1 - amount * (1 - b);
      _c.copy(base);
      col[i * 3] = _c.r * f * ra;
      col[i * 3 + 1] = _c.g * f * ga;
      col[i * 3 + 2] = _c.b * f * ba;
      bakedLight(this.bakeList, x, y, z, nx, ny, nz, _pl, fill);
      lit[i * 3] = _pl.x * light;
      lit[i * 3 + 1] = _pl.y * light;
      lit[i * 3 + 2] = _pl.z * light;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('ps1Baked', new THREE.BufferAttribute(lit, 3));
  }

  /**
   * Flip baked, non-indexed geometry through the water's surface: positions and normals
   * mirrored in y, every triangle's winding reversed so it still faces out. Baked colour
   * and light stay those of the real surface (the waterline reflects the waterline).
   */
  private mirrorGeo(geo: THREE.BufferGeometry): void {
    mirrorGeometryY(geo, this.waterY);
  }

  private flushBatches(): void {
    // the authored props' batches (BaseScene.placeProp); the mirrored ones wobble with the water
    for (const mesh of this.flushProps()) if (mesh.name.startsWith('batch:mirror:')) this.mirrorMeshes.push(mesh);
    for (const [key, bt] of this.batches) {
      if (!bt.geos.length) continue;
      const geo = mergeGeometries(bt.geos, false);
      for (const g of bt.geos) g.dispose();
      bt.geos = [];
      if (!geo) {
        console.warn(`[testRoom] could not merge batch ${key}`);
        continue;
      }
      const mesh = new THREE.Mesh(geo, bt.mat);
      mesh.name = `batch:${key}`;
      if (key.startsWith('mirror:')) this.mirrorMeshes.push(mesh);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      // transparent batches draw after the opaque world
      if ((bt.mat as THREE.Material).transparent) mesh.renderOrder = 1;
      this.scene.add(mesh);
    }
  }
}

