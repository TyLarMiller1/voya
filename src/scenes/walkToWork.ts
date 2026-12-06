import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import { CITY_ASSETS, MAIN_STREET_PORTALS, MAIN_STREET_ZONES, PUDDLES, PY, mainStreetLayout, type Place } from './blocks/mainStreet';
import { ViewCuller } from './blocks/viewCull';
import { ThreatPresence } from './shared/ThreatPresence';
import { Takes } from './flat/cast';
import type { BoxCollider } from '../core/Collision';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';

/**
 * 1.1b Walk to work (script 1.1). Day: overcast, flat grey, wet concrete. Leah
 * comes down the stoop of her building, walks one block north up her street,
 * turns right onto Main Street and finds Okoye's Repair a few stores down.
 *
 * World frame (three.js, metres, +Y up, -Z north): her street runs north-south,
 * road x -3.5..3.5, footways x 3.5..6.5 (east, her side) and -6.5..-3.5; Main
 * Street runs east-west, road z -50.5..-43.5, footways z -43.5..-40.5 (south)
 * and -53.5..-50.5 (north); the T-junction is at (0, -47). Footway top 0.15.
 * Everything is the city kit (art/props/build_city_kit.py, SM_*), placed with
 * placeProp and batched one draw call per texture per 6 m cell (GROUP_CELL). Every
 * street runs on past its barriers and ends in a building across it (mainStreet.ts
 * farRows): from anywhere Leah can stand, every sightline closes on the city.
 *
 * Drawing (the 1.1b budget, with room for 1.3's night re-dress of this block): each
 * batch and each person is drawn only if ViewCuller (blocks/viewCull.ts) passes it:
 * within the fog's far distance in view depth (scenes.json environment.fog.far, 40 m;
 * people PEOPLE_FOG_MARGIN 2.5 m sooner) and either in the eye's own street or seen
 * through the junction's mouth (MAIN_STREET_ZONES/PORTALS). It is tested in
 * beforeRender, on the camera pose the frame draws (after the player and any cutscene
 * camera moved). Faces pressed into a neighbouring mass are stripped from the batches at
 * load (stripHidden). The smoke test sweeps the budget (walkToWorkFixes, walkToWorkEdges):
 * peak 38.3k triangles / 119 calls over 2,712 views (route, every edge and alley, 8 yaws x
 * 3 pitches, the figure shown, the walkers held), under 42k / 130 (BUDGET below).
 *
 * Route: barriers that read as the city's own (jersey barriers and a site
 * hoarding south of her door, crowd barriers and road works west on Main, the
 * same east past Okoye's, chain-link across the alleys and the vacant lot)
 * keep the walk linear; every one is a visible mesh with its own UCX collider.
 * Every footway keeps a lane >= 1.8 m (blocks/mainStreet.ts "Clearance").
 *
 * Memory spots (scenes.json triggers `1_1b_spot_*` emit `1_1b.spot` with
 * `{ id, sequence, pos, reach, cone, halfWidth? }` on entry and `1_1b.spot_exit` on
 * exit; `pos` is the thing's world position, metres): while Leah is inside a zone,
 * its line plays once she comes within `reach` m of `pos` (horizontal; 0 = never) or
 * looks at it (view-cone dot > `cone`) with a clear line of sight to its centre or to
 * either end of it (`halfWidth` m either side, across the view: a thin pole in front
 * of a 6 m billboard does not hide the billboard). Never forced: walk past without
 * looking and it stays unsaid. One at a time; each plays once per visit to the scene.
 *
 * The still figure: hidden until Leah reaches the corner (`1_1b.figure_arm`),
 * then it is simply there, across Main Street, facing her corner, the moment
 * she is not looking at its mark. It never moves: no idle, no head turn, no
 * step. The first time she sees it the birds stop (and stay stopped). Its
 * presence (static on the eaters' curve with occlusion, the step dip, the low
 * caption band, the snow, its own glow) is a ThreatPresence. Once she has crossed
 * Main Street (`1_1b.crossed`, scenes.json trigger `1_1b_crossed`) and is not
 * looking, it is gone; the footway where it stood is empty when she glances back.
 *
 * Citizens (CITIZENS, model.citizen.*): three walk a footway path (a polyline,
 * ping-pong: at an end they stand a while, then walk back), one stands at the bus
 * stop on its idle. A walker plays its model's walk take (`A_Citizen_Walk`, an
 * in-place cycle authored for WALK_CLIP_SPEED 0.86 m/s, played at speed / 0.86 while
 * it moves) and its idle (`A_Citizen_Idle`) while it stands, cross-faded; a model
 * without a walk take gets a stiff procedural gait from the rest pose. Each carries a soft static loop
 * (no threat curve) and a soft moving collider. Leah in its way: it stops dead,
 * facing her; after BLOCK_PATIENCE s it steps aside (to the side away from her, if
 * that lane is clear of colliders and of her), and if it cannot, or she blocks it
 * again, it turns back; it never moves sideways to within WALK_NEAR (0.85 m) of her,
 * and drifts back onto its line only once past her. It never stands its ground:
 * nobody can be trapped (probe: 96 stand-in-the-way cases on every path, stood still
 * at most 2.4 s, centres never nearer than 0.72 m (0.58 is touching); smoke
 * walkToWorkFixes).
 *
 * Sound: a too-quiet day city. Wind and wires, traffic that never arrives, a
 * PA far off now and then (never twice the same: interval, rate, offset, place
 * and level vary), bird chirps over the roofs until the figure is seen, the
 * street door shutting behind her at the start (about a heavy step: FEEL r2 #13),
 * the shop door's latch (the door interactable's `sound`). Footsteps on wet concrete;
 * puddles are water.
 *
 * End: the door (`1_1b_okoye_door`, emits `1_1b.enter_shop`) locks input, lets the
 * Okoye line finish if it is being spoken, holds a beat on the latch, then advance()
 * (the next scene in order, autosaved on arrival). The bell is not rung here: it rings
 * once, on the far side of the cut, as the door swings shut behind her in 1.2
 * (okoyeShop.ts enter): one door, one bell (FEEL r2 #14).
 *
 * Unreal: the placement tables are a level layout (SM_ actors on the same
 * transforms, cm, X-forward per tools/export-unreal); cells map to HLOD cells and
 * the view zones to precomputed visibility; the spots are trigger volumes plus a
 * look check (3 traces) in the level blueprint; the walkers are AI on a spline path
 * with an avoidance task (stop, side-step, turn back); the figure carries
 * UThreatPresenceComponent (shared/ThreatPresence.ts).
 */

type V3 = [number, number, number];

const THREAT_OWNER = '1_1b.figure';
/** Where the still figure stands (north footway, across from the Laundry). */
const FIG_MARK: V3 = [19.0, PY, -51.4];
/** It faces Leah's corner. */
const FIG_YAW = -56;
/**
 * A passing citizen's static at 1 m (linear volume): soft, ~8 dB under a threat at that
 * distance. Measured at the output: M -27 at 1.5 m over the street bed (S -31).
 */
const CITIZEN_VOL = 0.2;
/**
 * The still figure's static over the eaters' curve: the street's short, thin reverb
 * (setReverb('street')) gives it ~2.5 dB less body than the test room's, so it is made
 * up here to land on the loudness table (threat at 2 m: M -12..-14).
 */
const FIG_GAIN = 1.3;
/** Its screen snow at arm's length (the test room's is 0.12: daylight washes it a little). */
const FIG_SNOW = 0.1;
const LOCK_OWNER = 'scene:1_1b';
/**
 * The street door shutting behind her at the start: about a heavy step. Measured alone at the
 * output (BS.1770, the street's beds off, from her stoop): the old 0.32 s thud at 0.5 was
 * M -41 (lost under the street bed's ~-31: the FEEL r2 #13 figure of -12.6 did not
 * reproduce); the heavier 0.5 s thud (assets.json) at 2.4 lands about M -24, a walking step
 * (M -23.8), peaks ~-8 dBFS, as a walking step's.
 */
const DOOR_SHUT_VOL = 2.4;
/** The sequence the Okoye sign spot plays: the door waits for it (enterShop). */
const OKOYE_LINE = '1_1b_okoye';
/** The longest the door waits for that line before it goes in anyway (s). */
const OKOYE_LINE_WAIT = 8;
/**
 * Budget (smoke walkToWorkFixes sweeps it: the route and every reachable edge, 8 yaws x 2
 * pitches, the figure shown, the walkers held): peak under 42k triangles and 130 draw calls.
 */
/**
 * People are culled this much (m of view depth) short of the fog's far end, where the fog
 * leaves ~7 % of them (fog near 10, far 40): an unnoticeable step for ~3k triangles each.
 */
const PEOPLE_FOG_MARGIN = 2.5;

/**
 * The people of the day street. `path`: footway polyline [x, z] (metres, the block's
 * frame), kept >= 0.3 m off every collider (their body is 0.28 m round); `start`: metres
 * along it at the scene's start; `speed` m/s. The bus-stop citizen stands (STANDER).
 */
interface CitizenDef {
  model: string;
  path: [number, number][];
  speed: number;
  start: number;
}
const CITIZENS: CitizenDef[] = [
  // Main, north footway: under the scaffold (between its post rows), past Okoye's door
  { model: 'model.citizen.a', path: [[41.4, -52.85], [14.9, -52.85]], speed: 1.0, start: 3 },
  // her street, west footway
  { model: 'model.citizen.b', path: [[-4.2, -38], [-4.2, 9.0]], speed: 1.05, start: 18 },
  // Main, south footway, toward her corner: swings out round the Tenement A stoop
  { model: 'model.citizen.c', path: [[38.3, -41.9], [28.9, -41.9], [21.2, -41.9], [20.0, -42.9], [17.0, -42.9], [15.9, -41.9], [9.2, -41.9]], speed: 0.95, start: 0 },
];
/** In the bus shelter, between the bench and its end panel, out of the footway's lane. */
const STANDER = { model: 'model.citizen.b', pos: [13.0, PY, -52.45] as V3, yaw: 8 };
/** The citizens' models: the SK_Citizen kit (art/build_citizens.py; assets.json, a humanoid placeholder without the file). */
const CITIZEN_MODELS = ['model.citizen.a', 'model.citizen.b', 'model.citizen.c'];

/** A walker stops when Leah is this far ahead of it (centres, m) and within BLOCK_SIDE of its line. */
const BLOCK_AHEAD = 1.6;
const BLOCK_SIDE = 0.75;
/** Seconds it stands, blocked, before it steps aside or turns back (FEEL r1 #2: "about 1.2 s"). */
const BLOCK_PATIENCE = 1.2;
/** A side-step: metres off its line (at most WALK_OFF_MAX), taken at WALK_SIDE_SPEED m/s. */
const WALK_STEP = 0.95;
const WALK_OFF_MAX = 1.1;
const WALK_SIDE_SPEED = 0.8;
/** Its body (collider half-size) and the room it wants round it (m). */
const WALK_R = 0.28;
const WALK_CLEAR = 0.32;
/** Seconds it stands at an end of its path (plus up to 4 s) before it walks back, unseen. */
const WALK_STAND = 6;
/** Turning (rad/s). */
const WALK_TURN = 4;

const _v = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3(1, 0, 0);
const _box = new THREE.Box3();
const _pt = new THREE.Vector3();

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const k = clamp01((x - e0) / (e1 - e0));
  return k * k * (3 - 2 * k);
};

interface Spot {
  id: string;
  sequence: string;
  pos: V3;
  reach: number;
  cone: number;
  halfWidth?: number;
}

/** One draw batch with its box and the view zones it belongs to. */
interface Batch {
  mesh: THREE.Mesh;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  home: number;
}

interface Walker {
  obj: THREE.Object3D;
  takes: Takes | null;
  walkTake: string;
  idleTake: string;
  /** Path vertices and cumulative lengths. */
  px: number[];
  pz: number[];
  cum: number[];
  len: number;
  /** Metres along the path, and the way it walks it (1 toward the last point, -1 back). */
  s: number;
  dir: number;
  speed: number;
  phase: number;
  /** Playback rate of its takes this frame: the walk cycle matched to how fast it moves. */
  rate: number;
  /** 0 walking, 1 standing at an end, 2 stopped for Leah. */
  mode: number;
  standT: number;
  standFor: number;
  blockT: number;
  /** Side-steps taken for this meeting (two and it turns back). */
  steps: number;
  /** Lateral offset off the path (m, + = its left), now and wanted. */
  off: number;
  offTo: number;
  yaw: number;
  x: number;
  z: number;
  y: number;
  bones: (THREE.Object3D | null)[];
  rest: THREE.Quaternion[];
  col: BoxCollider;
  sound: AudioHandle | null;
  pos: THREE.Vector3;
}

/** Walker bones: thigh_l, thigh_r, calf_l, calf_r, upperarm_l, upperarm_r. */
const WALK_BONES = ['thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'upperarm_l', 'upperarm_r'];
/** Swing of the thighs (rad), knee bend, arm swing: a stiff, short gait. */
const GAIT_THIGH = 0.3;
const GAIT_KNEE = 0.42;
const GAIT_ARM = 0.1;
/** Metres per full gait cycle (two steps). */
const GAIT_STRIDE = 1.35;
/** A side-step or drift back that would end nearer Leah than this (m, centre to centre) waits. */
const WALK_NEAR = 0.85;
/** The speed A_Citizen_Walk is authored for (m/s; an in-place 1.1 s cycle): played at speed / this. */
const WALK_CLIP_SPEED = 0.86;
/** Rotation sign about each bone's local X that swings a leg forward (checked on the figure rig). */
const GAIT_SIGN = -1;

/** Where a walker's path puts it (scratch, read at once). */
const _pp = { x: 0, z: 0, tx: 0, tz: 0 };

export default class WalkToWork extends BaseScene {
  readonly assets = [
    ...CITY_ASSETS,
    'model.figure', ...CITIZEN_MODELS,
    'amb.street.wind', 'amb.street.wires', 'amb.street.traffic', 'amb.street.pa', 'sfx.bird.chirp', 'sfx.door.shut', 'sfx.shop.latch',
    'sfx.static.citizen', 'sfx.static.suit', 'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.voice.murmur',
  ];

  private batches: Batch[] = [];
  /** Triangles dropped by stripHidden at load (debug). */
  stripped = 0;
  private culler!: ViewCuller;
  private ownMats: THREE.Material[] = [];
  private offs: (() => void)[] = [];
  private sounds: AudioHandle[] = [];
  private t = 0;
  /** Solid boxes a walker keeps clear of (not walkable, not puddles), found once after load. */
  private solids: BoxCollider[] = [];

  // memory spots
  private spots: Spot[] = [];
  private played = new Set<string>();

  // the still figure
  private figure!: THREE.Object3D;
  private figPos = new THREE.Vector3(FIG_MARK[0], 1.1, FIG_MARK[2]);
  private figCol!: BoxCollider;
  private threat!: ThreatPresence;
  private figArmed = false;
  private figShown = false;
  private figSeen = false;
  private figGone = false;
  /** She has crossed Main Street (scenes.json trigger 1_1b_crossed): the figure may go. */
  private crossed = false;

  // walkers and the one at the bus stop
  private walkers: Walker[] = [];
  private stander: THREE.Object3D | null = null;
  private standerSound: AudioHandle | null = null;
  private standerPos = new THREE.Vector3();

  // ambience
  private birdNext = 0;
  private birdBurst = 0;
  private birdPos = new THREE.Vector3();
  private birdsStopped = false;
  private pa: AudioHandle | null = null;
  private paPos = new THREE.Vector3(-48, 18, -78);
  private paNext = 0;
  private paOff = 0;
  /** Times the PA has started this visit (debug and smoke). */
  paCount = 0;
  private wind: AudioHandle | null = null;
  private traffic: AudioHandle | null = null;
  private ending = false;
  /** The scene the door asked for (debug and smoke: the walk's end condition). */
  exitRequested: string | null = null;
  private trafficCaptioned = false;

  constructor(ctx: GameContext) {
    super('1_1b', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    const sky = new THREE.HemisphereLight('#aab3b6', '#56504a', 1.25);
    this.scene.add(sky);
    const sun = new THREE.DirectionalLight('#c8cdcc', 0.7);
    sun.position.set(-12, 30, 14);
    sun.target.position.set(0, 0, -20);
    this.scene.add(sun, sun.target);

    const fogFar = ctx.data.scenes.scenes[this.id]?.environment?.fog?.far ?? 46;
    this.culler = new ViewCuller(MAIN_STREET_ZONES, MAIN_STREET_PORTALS, fogFar);

    const signMat = createPS1Material({ color: '#000000', emissive: '#ffd2a0', noSnap: true });
    signMat.emissiveIntensity = 0.9;
    this.ownMats.push(signMat);

    const places = mainStreetLayout();
    // one batch set per cell, so the culler can drop what is behind a corner or past the fog
    const bucket = new Map<string, Place[]>();
    for (const p of places) {
      const key = groupOf(p[1], p[3]);
      let list = bucket.get(key);
      if (!list) bucket.set(key, (list = []));
      list.push(p);
    }
    for (const list of bucket.values()) {
      for (const [id, x, y, z, rot, opts] of list) {
        const parts = this.placeProp(`model.city.${id}`, [x, y, z], { rotY: rot, ...(id === 'okoye_repair' ? { emitMaterial: signMat } : {}), ...opts });
        if (id === 'okoye_repair') {
          const s = parts.sockets.get('Sign');
          if (s) this.addPointLight([s.x, s.y - 0.5, s.z + 1.1], '#ffb06a', 2.2, 7);
        }
      }
      for (const mesh of this.flushProps()) {
        mesh.geometry.computeBoundingBox();
        _box.copy(mesh.geometry.boundingBox!);
        const b: Batch = { mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y, home: 0 };
        b.home = this.culler.homeMask(b);
        this.batches.push(b);
      }
    }

    // faces nobody can see (party walls, backs and sides pressed into a neighbour's mass)
    // are dropped from the batches: about a fifth of the block's triangles
    const volumes = this.collision.boxes.filter((b) => b.max.y - b.min.y > 8 && (b.max.x - b.min.x) * (b.max.z - b.min.z) > 20);
    for (const b of this.batches) {
      const before = b.mesh.geometry.getAttribute('position').count / 3;
      const geo = stripHidden(b.mesh.geometry, volumes);
      if (geo !== b.mesh.geometry) {
        b.mesh.geometry.dispose();
        b.mesh.geometry = geo;
      }
      this.stripped += before - geo.getAttribute('position').count / 3;
    }

    // puddles are water underfoot: a film-thin collider exactly under each visible puddle
    for (const [x, y, z, rot, hx, hz] of PUDDLES) {
      this.collision.addBox({ min: new THREE.Vector3(x - hx, y, z - hz), max: new THREE.Vector3(x + hx, y + 0.012, z + hz), rotY: THREE.MathUtils.degToRad(rot) || undefined, surface: 'water', name: 'puddle' });
    }

    // the still figure: no idle clip, ever; its glow is its own (citizens never light up with it)
    this.figure = this.addModel('model.figure', FIG_MARK, FIG_YAW, { name: 'figure_still' });
    this.figure.visible = false;
    this.figCol = this.collision.addBox({ min: new THREE.Vector3(0, -60, 0), max: new THREE.Vector3(0, -59, 0), name: 'figure_still' });
    this.threat = new ThreatPresence({ owner: THREAT_OWNER, pos: this.figPos, collision: this.collision, gain: FIG_GAIN, snowMax: FIG_SNOW });
    this.threat.attach(this.figure);

    // what a walker keeps clear of: anything Leah could not step onto
    for (const b of this.collision.boxes) if (b.max.y > PY + 0.34 && b.name !== 'puddle') this.solids.push(b);

    // citizens
    for (const c of CITIZENS) this.walkers.push(this.makeWalker(c));
    this.stander = this.addModel(STANDER.model, STANDER.pos, STANDER.yaw, { name: 'citizen_bus' });
    this.playIdle(this.stander, undefined, 1.3);
    this.standerPos.set(STANDER.pos[0], 1.1, STANDER.pos[2]);
    this.solids.push(this.collision.addBox({ min: new THREE.Vector3(STANDER.pos[0] - 0.3, PY, STANDER.pos[2] - 0.3), max: new THREE.Vector3(STANDER.pos[0] + 0.3, PY + 1.85, STANDER.pos[2] + 0.3), soft: true, name: 'citizen_bus' }));
  }

  private makeWalker(c: CitizenDef): Walker {
    const obj = this.addModel(c.model, [c.path[0][0], PY, c.path[0][1]], 0, { name: 'citizen' });
    const bones = WALK_BONES.map((n) => obj.getObjectByName(n) ?? null);
    const rest = bones.map((b) => (b ? b.quaternion.clone() : new THREE.Quaternion()));
    const clips = (obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const walkTake = clips.find((k) => /_Walk$/.test(k.name))?.name ?? '';
    const idleTake = clips.find((k) => /_Idle$/.test(k.name))?.name ?? '';
    const takes = walkTake ? new Takes(obj) : null;
    const px = c.path.map((p) => p[0]);
    const pz = c.path.map((p) => p[1]);
    const cum = [0];
    for (let i = 1; i < px.length; i++) cum.push(cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]));
    const len = cum[cum.length - 1];
    const col = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), soft: true, name: 'citizen' });
    const w: Walker = {
      obj, takes, walkTake, idleTake, px, pz, cum, len, s: Math.min(c.start, len), dir: 1, speed: c.speed, phase: Math.random(), rate: 1, mode: 0, standT: 0, standFor: WALK_STAND,
      blockT: 0, steps: 0, off: 0, offTo: 0, yaw: 0, x: 0, z: 0, y: PY, bones, rest, col, sound: null, pos: new THREE.Vector3(),
    };
    this.pathAt(w, w.s);
    w.x = _pp.x;
    w.z = _pp.z;
    w.yaw = Math.atan2(_pp.tx, _pp.tz);
    this.placeWalker(w);
    if (takes) takes.play(walkTake, 0, Math.random());
    return w;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    const audio = ctx.audio;
    this.t = 0;
    this.spots.length = 0;
    this.played.clear();
    this.figArmed = this.figShown = this.figSeen = this.figGone = this.crossed = false;
    this.figure.visible = false;
    this.hideFigureCollider();
    this.birdsStopped = false;
    this.ending = false;
    this.trafficCaptioned = false;

    audio.setReverb('street');
    // the street's air: no room hum outdoors, a breath of it under the wind
    audio.setRoomTone(0.35, 0.5);
    this.wind = audio.play('amb.street.wind', { loop: true, volume: 0.2, noCaption: true, fadeIn: 2, offset: Math.random() * 8 });
    const wires = audio.play('amb.street.wires', { loop: true, volume: 0.014, noCaption: true, fadeIn: 3, offset: Math.random() * 6 });
    this.traffic = audio.play('amb.street.traffic', { loop: true, volume: 0.16, noCaption: true, fadeIn: 3, offset: Math.random() * 10 });
    this.threat.start(ctx);
    this.sounds = [this.wind, wires, this.traffic];
    for (const w of this.walkers) {
      w.sound = audio.play('sfx.static.citizen', { loop: true, volume: 0, position: w.pos, refDistance: 1, rolloff: 0, noCaption: true, offset: Math.random() * 6 });
      this.sounds.push(w.sound);
    }
    this.standerSound = audio.play('sfx.static.citizen', { loop: true, volume: 0, position: this.standerPos, refDistance: 1, rolloff: 0, noCaption: true, offset: Math.random() * 6 });
    this.sounds.push(this.standerSound);
    this.pa = null;
    this.paCount = 0;
    this.paNext = 18 + Math.random() * 22;
    this.birdNext = 2.5;
    this.birdBurst = 0;

    // she has just come out: the street door shuts behind her (only on the walk's own start)
    const entry = ctx.scenes.entry;
    if (!entry?.restored && !entry?.backdrop && (spawnId ?? 'default') === 'default') {
      audio.play('sfx.door.shut', { volume: DOOR_SHUT_VOL, position: _v.set(6.9, 1.6, 0), refDistance: 2 });
    }
    audio.caption('amb.street.wind');

    this.offs.push(
      ctx.events.on('custom', ({ event, payload }) => {
        if (event === '1_1b.spot') this.spotEnter(payload as Spot);
        else if (event === '1_1b.spot_exit') this.spotExit((payload as { id: string }).id);
        else if (event === '1_1b.figure_arm') this.figArmed = true;
        else if (event === '1_1b.crossed') this.crossed = true;
        else if (event === '1_1b.enter_shop') void this.enterShop(ctx);
      }),
    );
  }

  private spotEnter(s: Spot): void {
    if (!s || this.played.has(s.id)) return;
    for (const a of this.spots) if (a.id === s.id) return;
    this.spots.push(s);
  }

  private spotExit(id: string): void {
    for (let i = this.spots.length - 1; i >= 0; i--) if (this.spots[i].id === id) this.spots.splice(i, 1);
  }

  private async enterShop(ctx: GameContext): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    ctx.input.lock(LOCK_OWNER, { move: true, look: true });
    // her line about the sign is never cut by the door: it finishes, then she goes in
    for (let t = 0; t < OKOYE_LINE_WAIT && ctx.dialogue.currentOn('main') === OKOYE_LINE; t += 0.1) {
      if (!(await this.wait(0.1))) return;
    }
    // the latch (the interactable's sound); the street goes on without her
    if (!(await this.wait(0.55))) return;
    this.exitRequested = ctx.scenes.nextInOrder(this.id) ?? 'end';
    await this.advance();
    // a build without the next scene's file keeps her here (SceneManager warns): give her back the street
    if (this.alive) {
      ctx.input.unlock(LOCK_OWNER);
      this.ending = false;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);

    const playing = ctx.state === 'playing';
    if (playing && !this.ending) this.updateSpots(ctx);
    this.updateFigure(ctx, playing);
    this.updateWalkers(dt, ctx);
    this.updateAmbience(ctx);
  }

  /** Cull on the pose this frame draws (after the player and any cutscene camera moved; ENG r2 #10). */
  beforeRender(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.cull();
  }

  /** What is drawn this frame: batches and people the eye can see (ViewCuller). */
  private cull(): void {
    const c = this.culler;
    c.setEye(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z);
    for (let i = 0; i < this.batches.length; i++) {
      const b = this.batches[i];
      b.mesh.visible = c.visible(b.minX, b.maxX, b.minZ, b.maxZ, b.home, b.minY, b.maxY);
    }
    // people a little nearer (PEOPLE_FOG_MARGIN): there a figure is ~93 % fog colour
    const pf = c.far - PEOPLE_FOG_MARGIN;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      w.obj.visible = c.visiblePoint(w.x, w.z, 0.4, w.y, pf);
    }
    if (this.stander) this.stander.visible = c.visiblePoint(this.standerPos.x, this.standerPos.z, 0.4, PY, pf);
    this.figure.visible = this.figShown && c.visiblePoint(FIG_MARK[0], FIG_MARK[2], 0.4, PY, pf);
  }

  /** Takes (the citizens' walk/idle) on game time, after update (SceneManager). */
  updateAnimations(dt: number): void {
    super.updateAnimations(dt);
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      w.takes?.update(dt * w.rate);
    }
  }

  // ---------------------------------------------------------------- memory spots

  private updateSpots(ctx: GameContext): void {
    if (!this.spots.length || ctx.dialogue.currentOn('main')) return;
    const p = ctx.player.position;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      const [lx, ly, lz] = s.pos;
      const hx = lx - p.x;
      const hz = lz - p.z;
      let hit = s.reach > 0 && hx * hx + hz * hz < s.reach * s.reach;
      if (!hit) {
        _dir.set(lx - _eye.x, ly - _eye.y, lz - _eye.z);
        const d = _dir.length();
        _dir.divideScalar(d);
        if (_dir.dot(_fwd) > s.cone) {
          // its centre, or either end of it across the view
          hit = this.clearTo(lx, ly, lz);
          const hw = s.halfWidth ?? 0;
          if (!hit && hw > 0) {
            const k = Math.hypot(_dir.x, _dir.z) || 1;
            const ox = (-_dir.z / k) * hw;
            const oz = (_dir.x / k) * hw;
            hit = this.clearTo(lx + ox, ly, lz + oz) || this.clearTo(lx - ox, ly, lz - oz);
          }
        }
      }
      if (hit) {
        this.played.add(s.id);
        this.spots.splice(i, 1);
        void ctx.dialogue.play(s.sequence);
        return;
      }
    }
  }

  /** Nothing solid between the eye and (x, y, z), stopping 0.6 m short (the thing's own collider). */
  private clearTo(x: number, y: number, z: number): boolean {
    _pt.set(x - _eye.x, y - _eye.y, z - _eye.z);
    const d = _pt.length();
    _pt.divideScalar(d);
    return this.collision.raycast(_eye, _pt, Math.max(0, d - 0.6)) === null;
  }

  // ---------------------------------------------------------------- the still figure

  /** True when `pos` is on screen (NDC within `margin`) and nothing solid is between it and the eye. */
  private seen(ctx: GameContext, pos: THREE.Vector3, margin: number): boolean {
    _v.copy(pos).project(ctx.activeCamera);
    if (_v.z > 1 || Math.abs(_v.x) > margin || Math.abs(_v.y) > margin) return false;
    _dir.subVectors(pos, _eye);
    const d = _dir.length();
    if (d > this.culler.far) return false;
    _dir.divideScalar(d);
    return this.collision.raycast(_eye, _dir, Math.max(0, d - 0.5)) === null;
  }

  private hideFigureCollider(): void {
    this.figCol.min.set(0, -60, 0);
    this.figCol.max.set(0, -59, 0);
  }

  private updateFigure(ctx: GameContext, playing: boolean): void {
    if (this.figArmed && !this.figShown && !this.figGone && !this.seen(ctx, this.figPos, 1.3)) {
      // simply there, the moment she is not looking
      this.figShown = true;
      this.figCol.min.set(FIG_MARK[0] - 0.3, PY, FIG_MARK[2] - 0.3);
      this.figCol.max.set(FIG_MARK[0] + 0.3, PY + 1.85, FIG_MARK[2] + 0.3);
    }
    if (this.figShown && !this.figSeen && playing && this.seen(ctx, this.figPos, 0.9)) {
      this.figSeen = true;
      if (!this.birdsStopped) {
        this.birdsStopped = true;
        ctx.audio.caption('sfx.birds.stop');
      }
    }
    if (this.figShown && this.figSeen && this.crossed && !this.seen(ctx, this.figPos, 1.3)) {
      // gone: the footway where it stood is empty when she looks back
      this.figShown = false;
      this.figGone = true;
      this.hideFigureCollider();
    }
    if (this.figShown) this.threat.update(ctx, this.t);
    else this.threat.release(ctx);
  }

  // ---------------------------------------------------------------- citizens

  /** Path point and unit tangent (along the path's own order) at s metres: into _pp. */
  private pathAt(w: Walker, s: number): void {
    const n = w.px.length;
    let i = 1;
    while (i < n - 1 && w.cum[i] < s) i++;
    const seg = w.cum[i] - w.cum[i - 1] || 1;
    const k = Math.min(1, Math.max(0, (s - w.cum[i - 1]) / seg));
    const ax = w.px[i - 1];
    const az = w.pz[i - 1];
    _pp.tx = (w.px[i] - ax) / seg;
    _pp.tz = (w.pz[i] - az) / seg;
    _pp.x = ax + (w.px[i] - ax) * k;
    _pp.z = az + (w.pz[i] - az) * k;
  }

  private placeWalker(w: Walker): void {
    w.obj.position.set(w.x, w.y, w.z);
    w.obj.rotation.y = w.yaw;
    w.pos.set(w.x, w.y + 0.95, w.z);
    w.col.min.set(w.x - WALK_R, w.y, w.z - WALK_R);
    w.col.max.set(w.x + WALK_R, w.y + 1.85, w.z + WALK_R);
  }

  /**
   * Room for a walker at (x, z): no solid collider (nor another person) within
   * WALK_CLEAR m, ground within a kerb's height, and not on top of Leah. Allocation-free.
   */
  private roomAt(w: Walker, x: number, z: number, p: THREE.Vector3): boolean {
    const lx = p.x - x;
    const lz = p.z - z;
    if (lx * lx + lz * lz < 0.8 * 0.8) return false;
    const solids = this.solids;
    for (let i = 0; i < solids.length; i++) if (circleHits(solids[i], x, z, WALK_CLEAR)) return false;
    for (let i = 0; i < this.walkers.length; i++) {
      const o = this.walkers[i];
      if (o !== w && Math.abs(o.x - x) < 0.7 && Math.abs(o.z - z) < 0.7) return false;
    }
    if (circleHits(this.figCol, x, z, WALK_CLEAR)) return false;
    const g = this.collision.groundAt(x, z, w.y, 0.2);
    return !!g && Math.abs(g.y - w.y) <= 0.16;
  }

  private pose(w: Walker, walking: boolean): void {
    if (w.takes) {
      const take = walking || !w.idleTake ? w.walkTake : w.idleTake;
      w.takes.play(take, 0.35);
      return;
    }
    const th = w.phase * Math.PI * 2;
    const sw = walking ? Math.sin(th) : 0;
    const a = GAIT_SIGN * GAIT_THIGH * sw;
    const kneeL = walking ? GAIT_KNEE * Math.max(0, Math.cos(th)) : 0;
    const kneeR = walking ? GAIT_KNEE * Math.max(0, -Math.cos(th)) : 0;
    const angles = _angles;
    angles[0] = a;
    angles[1] = -a;
    angles[2] = -GAIT_SIGN * kneeL;
    angles[3] = -GAIT_SIGN * kneeR;
    angles[4] = -GAIT_SIGN * GAIT_ARM * sw;
    angles[5] = GAIT_SIGN * GAIT_ARM * sw;
    for (let i = 0; i < w.bones.length; i++) {
      const b = w.bones[i];
      if (!b) continue;
      _q.setFromAxisAngle(_ax, angles[i]);
      b.quaternion.copy(w.rest[i]).multiply(_q);
    }
    w.obj.position.y = w.y + (walking ? 0.018 * Math.abs(Math.cos(th)) : 0);
  }

  private updateWalkers(dt: number, ctx: GameContext): void {
    const p = ctx.player.position;
    for (let wi = 0; wi < this.walkers.length; wi++) {
      const w = this.walkers[wi];
      this.pathAt(w, w.s);
      // heading along the way it walks, and its left
      const tx = _pp.tx * w.dir;
      const tz = _pp.tz * w.dir;
      const nx = -tz;
      const nz = tx;
      const bx = _pp.x;
      const bz = _pp.z;
      // Leah, relative to it
      const rx = p.x - w.x;
      const rz = p.z - w.z;
      const ahead = rx * tx + rz * tz;
      const lat = rx * nx + rz * nz;
      const inWay = w.mode !== 1 && ahead > -0.1 && ahead < BLOCK_AHEAD && Math.abs(lat) < BLOCK_SIDE;

      let walking = false;
      w.rate = 1; // idle: as authored
      if (w.mode === 1) {
        // at an end: stand, then walk back once nobody is looking at it
        w.standT += dt;
        if (w.standT > w.standFor && !this.seen(ctx, w.pos, 1.3)) {
          w.dir = -w.dir;
          w.mode = 0;
        }
      } else if (inWay) {
        if (w.mode !== 2) {
          w.mode = 2;
          w.blockT = 0;
        }
        w.blockT += dt;
        if (w.blockT >= BLOCK_PATIENCE) this.giveWay(w, lat, bx, bz, nx, nz, tx, tz, p);
      } else {
        if (w.mode === 2) w.mode = 0;
        // past her (or she has gone: well ahead, or 2 m off its line): drift back onto its line.
        // lat is from where it walks now; her offset from its line is lat + off
        if (w.offTo !== 0 && (ahead < -0.8 || ahead > 3.5 || Math.abs(lat + w.off) > 2)) w.offTo = 0;
        if (w.steps && (ahead < -0.8 || ahead > 3.5)) w.steps = 0;
        const lateral = w.off !== w.offTo;
        const step = w.speed * dt * (lateral ? 0.55 : 1);
        w.rate = (w.speed * (lateral ? 0.55 : 1)) / WALK_CLIP_SPEED;
        w.s += step * w.dir;
        w.phase = (w.phase + step / GAIT_STRIDE) % 1;
        walking = true;
        if (w.s >= w.len || w.s <= 0) {
          w.s = w.s >= w.len ? w.len : 0;
          w.mode = 1;
          w.standT = 0;
          w.standFor = WALK_STAND + Math.random() * 4;
        }
      }
      // side-step easing
      if (w.off !== w.offTo) {
        const d = w.offTo - w.off;
        const m = WALK_SIDE_SPEED * dt;
        const to = Math.abs(d) <= m ? w.offTo : w.off + Math.sign(d) * m;
        // never sideways into her: a lateral move that ends nearer than WALK_NEAR waits
        const qx = p.x - (bx + nx * to);
        const qz = p.z - (bz + nz * to);
        const q2 = qx * qx + qz * qz;
        if (q2 >= WALK_NEAR * WALK_NEAR || q2 >= rx * rx + rz * rz) {
          w.off = to;
          if (!walking) w.rate = WALK_SIDE_SPEED / WALK_CLIP_SPEED;
          walking = true;
        }
      }
      // where it is now
      this.pathAt(w, w.s);
      w.x = _pp.x + nx * w.off;
      w.z = _pp.z + nz * w.off;
      const g = this.collision.groundAt(w.x, w.z, w.y, 0.2);
      if (g) w.y += (g.y - w.y) * Math.min(1, dt * 10);
      // facing: where it goes (stopped for her: still toward her, along its line)
      if (walking) {
        const vx = tx * (w.mode === 0 ? w.speed : 0) + nx * (w.offTo - w.off !== 0 ? Math.sign(w.offTo - w.off) * WALK_SIDE_SPEED : 0);
        const vz = tz * (w.mode === 0 ? w.speed : 0) + nz * (w.offTo - w.off !== 0 ? Math.sign(w.offTo - w.off) * WALK_SIDE_SPEED : 0);
        if (vx * vx + vz * vz > 1e-4) turnToward(w, Math.atan2(vx, vz), dt);
      }
      this.placeWalker(w);
      this.pose(w, walking);
      w.sound?.setPosition(w.pos);
      const dx = p.x - w.x;
      const dz = p.z - w.z;
      w.sound?.setVolume(CITIZEN_VOL * smoothstep(8, 1, Math.sqrt(dx * dx + dz * dz)), 0.15);
    }
    if (this.standerSound) {
      const dx = p.x - this.standerPos.x;
      const dz = p.z - this.standerPos.z;
      this.standerSound.setVolume(CITIZEN_VOL * smoothstep(8, 1, Math.sqrt(dx * dx + dz * dz)), 0.15);
    }
  }

  /**
   * It has stood for her long enough: a step aside, away from her side if there is room
   * along that lane (here and 1.2 m on), else the other side; with no room either way, or
   * after two steps this meeting, it turns back the way it came.
   */
  private giveWay(w: Walker, lat: number, bx: number, bz: number, nx: number, nz: number, tx: number, tz: number, p: THREE.Vector3): void {
    w.blockT = 0;
    if (w.steps < 2) {
      const first = lat > 0 ? -1 : 1;
      for (let k = 0; k < 2; k++) {
        const sgn = k === 0 ? first : -first;
        let to = w.off + sgn * WALK_STEP;
        if (to > WALK_OFF_MAX) to = WALK_OFF_MAX;
        if (to < -WALK_OFF_MAX) to = -WALK_OFF_MAX;
        if (Math.abs(to - w.off) < 0.3) continue;
        const x = bx + nx * to;
        const z = bz + nz * to;
        if (this.roomAt(w, x, z, p) && this.roomAt(w, x + tx * 1.2, z + tz * 1.2, p)) {
          w.offTo = to;
          w.steps++;
          w.mode = 0;
          return;
        }
      }
    }
    // no way past: it turns back
    w.dir = -w.dir;
    w.steps = 0;
    w.mode = 0;
  }

  // ---------------------------------------------------------------- ambience

  private updateAmbience(ctx: GameContext): void {
    const audio = ctx.audio;
    const t = this.t;
    const p = ctx.player.position;
    // birds over the roofs, in short bursts, until the figure is seen
    if (!this.birdsStopped && t >= this.birdNext) {
      if (this.birdBurst <= 0) {
        this.birdBurst = 2 + Math.floor(Math.random() * 4);
        const a = Math.random() * Math.PI * 2;
        this.birdPos.set(p.x + Math.cos(a) * (8 + Math.random() * 10), 11 + Math.random() * 4, p.z + Math.sin(a) * (8 + Math.random() * 10));
      }
      audio.play('sfx.bird.chirp', { volume: 0.05 + Math.random() * 0.04, position: this.birdPos, refDistance: 6, rate: 0.85 + Math.random() * 0.35, noCaption: true });
      this.birdBurst--;
      this.birdNext = t + (this.birdBurst > 0 ? 0.11 + Math.random() * 0.16 : 2.5 + Math.random() * 5);
      if (t > 4) audio.caption('sfx.bird.chirp');
    }
    // a PA far off, now and then: words the wind takes before they arrive. Never the same
    // twice: 40-120 s apart, from somewhere else over the roofs each time, its own pitch,
    // place in the recording, length and level (FEEL r1 #19: it repeated every ~55 s)
    if (!this.pa && t >= this.paNext) {
      const a = -2.4 + Math.random() * 2.2; // somewhere north-west to north-east, blocks away
      const r = 55 + Math.random() * 25;
      this.paPos.set(p.x + Math.sin(a) * r, 14 + Math.random() * 8, p.z - Math.cos(a) * r);
      this.pa = audio.play('amb.street.pa', {
        loop: true, volume: 0.028 + Math.random() * 0.014, position: this.paPos, refDistance: 40, rolloff: 0, fadeIn: 1.4 + Math.random() * 1.2,
        noCaption: true, rate: 0.9 + Math.random() * 0.18, offset: Math.random() * 20,
      });
      this.paOff = t + 6 + Math.random() * 7;
      this.paCount++;
      audio.caption('amb.street.pa');
    } else if (this.pa && t >= this.paOff) {
      this.pa.stop(1.6 + Math.random() * 1.4);
      this.pa = null;
      this.paNext = t + 40 + Math.random() * 80;
    }
    if (!this.trafficCaptioned && t > 9) {
      this.trafficCaptioned = true;
      audio.caption('amb.street.traffic');
    }
  }

  exit(ctx: GameContext): void {
    for (const off of this.offs) off();
    this.offs = [];
    for (const s of this.sounds) s.stop(0.4);
    this.sounds = [];
    this.pa?.stop(0.4);
    this.pa = this.wind = this.traffic = this.standerSound = null;
    for (const w of this.walkers) w.sound = null;
    this.threat.stop(ctx, 0.4);
    ctx.audio.setRoomTone(1, 0.5);
    this.spots.length = 0;
  }

  dispose(): void {
    super.dispose();
    for (const m of this.ownMats) m.dispose();
    this.ownMats = [];
    this.threat?.dispose();
    for (const w of this.walkers) w.takes?.dispose();
  }
}

const _angles = [0, 0, 0, 0, 0, 0];

/** Ease a walker's yaw toward `to` (shortest way) at WALK_TURN rad/s. */
function turnToward(w: Walker, to: number, dt: number): void {
  let d = to - w.yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const m = WALK_TURN * dt;
  w.yaw += Math.abs(d) <= m ? d : Math.sign(d) * m;
}

/** Does a circle (x, z, r) overlap a collider's XZ footprint (rotated about its centre)? */
function circleHits(b: BoxCollider, x: number, z: number, r: number): boolean {
  let lx = x;
  let lz = z;
  if (b.rotY) {
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    const dx = x - cx;
    const dz = z - cz;
    lx = cx + dx * c - dz * s;
    lz = cz + dx * s + dz * c;
  }
  const qx = lx < b.min.x ? b.min.x : lx > b.max.x ? b.max.x : lx;
  const qz = lz < b.min.z ? b.min.z : lz > b.max.z ? b.max.z : lz;
  const ex = lx - qx;
  const ez = lz - qz;
  return ex * ex + ez * ez < r * r;
}

/**
 * A batch's geometry without the triangles that face into a building's mass: a point just
 * off the triangle's centre along its normal (HIDDEN_PROBE m) inside a building volume (a
 * UCX box over 8 m tall) means the face is pressed against or inside that building (party
 * walls between neighbours, a side wall against the next front, faces inside overlapping
 * corner blocks): never seen from anywhere Leah can stand. Non-indexed batches (props.ts);
 * returns the input when nothing is dropped. Load time only.
 *
 * A face set into a building's OWN front (a window's recess back, a shop's glass behind
 * its pilasters) lies just inside that building's box too, facing the street: it is kept.
 * A face is dropped only if the box also holds the point just behind it (the face is
 * inside the mass) and it lies deeper than RECESS_KEEP from every side of the box, or if
 * the point behind it is outside the box (the face is pressed against the box from
 * outside: a party wall). ART r2 #1: every window and shop window rendered as a hole to
 * the sky because the recess backs (0.14 m in) were stripped as "inside the building".
 */
const HIDDEN_PROBE = 0.1;
/** Faces this close inside a building box's side are its facade's recesses (sash windows 0.14 m, shop glass and doorways behind pilasters up to ~1.2 m): never stripped (m). */
const RECESS_KEEP = 1.5;
function stripHidden(geo: THREE.BufferGeometry, volumes: BoxCollider[]): THREE.BufferGeometry {
  if (geo.index) return geo;
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const tris = pos.count / 3;
  const keep = new Uint8Array(tris);
  let kept = 0;
  for (let t = 0; t < tris; t++) {
    const a = t * 3;
    const cx = (pos.getX(a) + pos.getX(a + 1) + pos.getX(a + 2)) / 3;
    const cy = (pos.getY(a) + pos.getY(a + 1) + pos.getY(a + 2)) / 3;
    const cz = (pos.getZ(a) + pos.getZ(a + 1) + pos.getZ(a + 2)) / 3;
    let nx = nrm.getX(a) + nrm.getX(a + 1) + nrm.getX(a + 2);
    let ny = nrm.getY(a) + nrm.getY(a + 1) + nrm.getY(a + 2);
    let nz = nrm.getZ(a) + nrm.getZ(a + 1) + nrm.getZ(a + 2);
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const qx = cx + nx * HIDDEN_PROBE;
    const qy = cy + ny * HIDDEN_PROBE;
    const qz = cz + nz * HIDDEN_PROBE;
    let hidden = false;
    for (let i = 0; i < volumes.length && !hidden; i++) {
      const b = volumes[i];
      if (qy <= b.min.y || qy >= b.max.y) continue;
      if (!insideBox(b, qx, qz)) continue;
      // pressed against the box from outside (behind it is outside), or deep inside the mass
      hidden = !insideBox(b, cx - nx * HIDDEN_PROBE, cz - nz * HIDDEN_PROBE) || depthInBox(b, qx, qz) > RECESS_KEEP;
    }
    if (!hidden) {
      keep[t] = 1;
      kept++;
    }
  }
  if (kept === tris) return geo;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const src = geo.getAttribute(name) as THREE.BufferAttribute;
    const n = src.itemSize;
    const arr = new Float32Array(kept * 3 * n);
    let o = 0;
    for (let t = 0; t < tris; t++) {
      if (!keep[t]) continue;
      for (let k = 0; k < 3 * n; k++) arr[o++] = src.array[t * 3 * n + k] as number;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, n));
  }
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

/** How far (x, z) lies inside a collider's XZ footprint: the distance to its nearest side (negative outside). */
function depthInBox(b: BoxCollider, x: number, z: number): number {
  let lx = x;
  let lz = z;
  if (b.rotY) {
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    lx = cx + (x - cx) * c - (z - cz) * s;
    lz = cz + (x - cx) * s + (z - cz) * c;
  }
  return Math.min(lx - b.min.x, b.max.x - lx, lz - b.min.z, b.max.z - lz);
}

/** Is (x, z) strictly inside a collider's XZ footprint (rotated about its centre)? */
function insideBox(b: BoxCollider, x: number, z: number): boolean {
  let lx = x;
  let lz = z;
  if (b.rotY) {
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    const dx = x - cx;
    const dz = z - cz;
    lx = cx + dx * c - dz * s;
    lz = cz + dx * s + dz * c;
  }
  return lx > b.min.x && lx < b.max.x && lz > b.min.z && lz < b.max.z;
}

/**
 * Culling cell of a placement (by its pivot): GROUP_CELL m squares. Each cell is its own
 * set of batches (one draw call per texture), so the frustum, the fog distance and the
 * view zones drop whole cells: what is drawn is what is ahead and near.
 */
const GROUP_CELL = 6;
function groupOf(x: number, z: number): string {
  return `${Math.floor(x / GROUP_CELL)},${Math.floor(z / GROUP_CELL)}`;
}
