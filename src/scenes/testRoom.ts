import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { Surface } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial, setStaticCalm, staticFlicker } from '../assets/placeholderModels';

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
}

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
/** This scene's share of the screen static (Renderer.setStatic owner). */
const STATIC_OWNER = 'test_room.figure';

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
 * Fake light pools baked into vertex colours. With a dim ambient, these are
 * what make the alcove, the TV corner and the crate read without spending a
 * real light: PS1 games did exactly this. gain multiplies r, g, b at the centre.
 */
interface Pool {
  p: V3;
  radius: number;
  gain: V3;
}
const POOLS: Pool[] = [
  // the candle in the sleeper's alcove: warm, close
  { p: [-5.5, 0.15, -0.85], radius: 1.7, gain: [7.5, 4.2, 1.4] },
  // the TV's static: cold blue-white wash over the platform corner
  { p: [3.55, 0.8, -3.2], radius: 2.0, gain: [1.6, 2.6, 3.4] },
  // cold street light leaking under the locked door: a floor fan, kept low so
  // the door itself stays dark
  { p: [4.75, 0.02, 1.5], radius: 1.0, gain: [1.2, 2.1, 2.6] },
  // the candle by the photo on the crate (a little shrine)
  { p: [-3.75, 0.9, -2.35], radius: 1.6, gain: [6.0, 3.4, 1.2] },
];
const _pl = new THREE.Vector3();

function poolLight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(1, 1, 1);
  for (const P of POOLS) {
    const dx = P.p[0] - x;
    const dy = P.p[1] - y;
    const dz = P.p[2] - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= P.radius) continue;
    const fall = 1 - d / P.radius;
    const facing = d < 1e-3 ? 1 : 0.25 + 0.75 * Math.max(0, (dx * nx + dy * ny + dz * nz) / d);
    const w = fall * fall * facing;
    out.x += P.gain[0] * w;
    out.y += P.gain[1] * w;
    out.z += P.gain[2] * w;
  }
  return out;
}

export default class TestRoom extends BaseScene {
  private batches = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private ownMaterials: THREE.Material[] = [];

  private bulb!: THREE.SpotLight;
  private bulbRig!: THREE.Group;
  private bulbMat!: THREE.MeshLambertMaterial;
  private readonly bulbPivot = new THREE.Vector3(0.3, 3.0, -0.45);
  private readonly bulbDrop = 0.55;
  private readonly bulbPower = 55;
  private readonly bulbReach = 5;
  private readonly windowPower = 20;
  private tube!: THREE.PointLight;
  private tubeMat!: THREE.MeshLambertMaterial;
  private windowLight!: THREE.PointLight;
  private windowMat!: THREE.MeshLambertMaterial;
  private red!: THREE.PointLight;
  private redMat!: THREE.MeshLambertMaterial;
  private ledMat!: THREE.MeshLambertMaterial;
  private waterTex!: THREE.Texture;
  private drop!: THREE.Mesh;
  private rings: THREE.Mesh[] = [];
  private ringMats: THREE.MeshLambertMaterial[] = [];
  /** Game time the last drop landed (the rings are timed from it). */
  private dropLandedAt = -10;
  private figureHead: THREE.Object3D | null = null;
  private headRest = new THREE.Euler();
  private sounds: AudioHandle[] = [];
  private t = 0;

  // fake light: candle flames and additive pools (see buildGlows)
  private flames: THREE.BufferGeometry[] = [];
  private flameMat!: THREE.MeshLambertMaterial;
  private candleGlowMat!: THREE.MeshLambertMaterial;
  private tvGlowMat!: THREE.MeshLambertMaterial;
  private candleWallMat!: THREE.MeshLambertMaterial;
  private tubeGlowMat!: THREE.MeshLambertMaterial;
  private reflMat!: THREE.MeshLambertMaterial;
  private refl!: THREE.Mesh;
  private bulbPoolMat!: THREE.MeshLambertMaterial;
  private readonly bulbPool = 0.85;
  private readonly tubeGlow = 0.5;
  private readonly candleGlow = 0.4;
  private readonly tvGlow = 0.34;
  private readonly candleWall = 0.13;

  // the figure and the sounds that hang off it
  private readonly figurePos = new THREE.Vector3(0.42, 1.2, -7.6);
  private figureStatic: AudioHandle | null = null;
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
  private offs: (() => void)[] = [];
  private captionLift = 0;
  private calm = false;
  /** Last value given to renderer.setStatic for this scene. */
  private snow = 0;
  private tubeBuzz: AudioHandle | null = null;
  private tvStatic: AudioHandle | null = null;
  private readonly humLevel = 0.18;
  private duck = 1;
  private lastTone = 1;
  private inCorridor = false;
  /** Staged silence: when it started (-1 = none running), and whether it has happened. */
  private silenceAt = -1;
  private silenceDone = false;
  private dropNext = 0;
  private gutterNext = 0;
  private readonly dropSpots = [
    new THREE.Vector3(-3.6, 1.98, 3.9), // off the window bars
    new THREE.Vector3(-4.1, 1.98, 3.9),
    new THREE.Vector3(4.8, 0.05, -3.75), // the riser's foot
    new THREE.Vector3(0.78, 0.05, -12.5), // under the corridor main
  ];
  private readonly gutterPos = new THREE.Vector3(-3.8, 2.6, 4.8);
  private readonly dripPos = new THREE.Vector3(-2.4, 0.04, 3.55);
  private readonly headPos = new THREE.Vector3();

  constructor(ctx: GameContext) {
    super('test_room', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    await ctx.assets.preload([
      'tex.concrete', 'tex.wood', 'tex.bricks', 'tex.checker', 'tex.water', 'tex.metal', 'tex.plaster', 'tex.paint', 'tex.rust', 'tex.notice',
      'model.photo', 'model.crate', 'model.door', 'model.figure', 'model.tv',
      'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.footstep.wood', 'sfx.hum.test', 'sfx.buzz.tube', 'sfx.static.suit',
      'amb.rain.distant', 'sfx.siren.distant', 'sfx.drip', 'sfx.static.crackle',
    ]);
    // our own copy: the cached texture is shared, and we animate its offset
    this.waterTex = ctx.assets.getTexture('tex.water').clone();
    this.waterTex.needsUpdate = true;

    this.buildShell();
    this.buildAlcove();
    this.buildCorridor();
    this.buildDressing();
    this.buildProps();
    this.buildLights();
    this.buildGlows();
    this.flushBatches();
  }

  // =====================================================================
  // Architecture
  // =====================================================================

  private buildShell(): void {
    const H = 3;
    // ----- floors -----
    // fine cells: the bulb's pool (real light + baked POOLS) needs vertices to land on
    this.piece({ size: [10, 0.2, 8], pos: [0, -0.2, 0], tex: 'tex.concrete', surface: 'concrete', cell: 0.6, texScale: 2.5 });
    this.piece({ size: [1.5, 0.2, 1.2], pos: [-5.75, -0.2, -0.5], tex: 'tex.concrete', surface: 'concrete', cell: 0.5 });
    // wood platform, NE corner: one step up, with a worn metal nosing
    this.piece({ size: [3, 0.2, 3], pos: [3.5, 0, -2.5], tex: 'tex.wood', texScale: 1.5, surface: 'wood', cell: 0.75, tint: '#b8a58a' });
    this.piece({ size: [3.02, 0.05, 0.06], pos: [3.5, 0.16, -1.0], tex: 'tex.metal', tint: '#6d6a60', collide: false });
    this.piece({ size: [0.06, 0.05, 3.02], pos: [2.0, 0.16, -2.5], tex: 'tex.metal', tint: '#6d6a60', collide: false });

    // flooded basin, SW corner: the water surface itself (surface 'water')
    // very dark blue-green, still, nearly opaque: deep water, not carpet, not a hole
    this.ownMat(createPS1Material({ map: this.waterTex, color: '#24343a', emissive: '#0b1517', transparent: true, opacity: 0.92, vertexColors: true }), 'water');
    this.piece({ size: [3, 0.03, 3], pos: [-3.5, 0, 2.5], tex: 'water', surface: 'water', cell: 0.5, grime: 0.3 });
    // basin kerb: low, chipped, walkable
    this.piece({ size: [3.2, 0.08, 0.12], pos: [-3.5, 0, 0.94], tex: 'tex.concrete', tint: '#8c8a82', surface: 'concrete' });
    this.piece({ size: [0.12, 0.08, 3.1], pos: [-1.94, 0, 2.5], tex: 'tex.concrete', tint: '#8c8a82', surface: 'concrete' });

    // ----- ceiling and beams (visual only, above head height) -----
    this.piece({ size: [10, 0.2, 8], pos: [0, H, 0], tex: 'tex.concrete', collide: false, cell: 1.0, tint: '#a29d90' });
    for (const z of [-2.2, 1.8]) this.piece({ size: [10, 0.28, 0.35], pos: [0, H - 0.28, z], tex: 'tex.concrete', collide: false, tint: '#9a968c' });

    // ----- walls -----
    // real brick: ~9 cm courses (0.75 m per 8-course repeat)
    const brick = (size: V3, pos: V3, cell = 1.25, tint: THREE.ColorRepresentation = '#ffffff') =>
      this.piece({ size, pos, tex: 'tex.bricks', texScale: 0.75, cell, tint });
    // east: dirty off-white and sick-green tiles to shoulder height (the affine
    // warping test), a bullnose capping row, nicotine plaster above. The flood
    // left a tide line: below it the tiles are stained dark and green.
    const tileH = 1.4;
    const tide = 0.42;
    this.piece({ size: [0.2, tide, 8], pos: [5.1, 0, 0], tex: 'tex.checker', texScale: 0.75, cell: 1.0, grime: 1, tint: '#6e6c56' });
    this.piece({ size: [0.2, tileH - tide, 8], pos: [5.1, tide, 0], tex: 'tex.checker', texScale: 0.75, cell: 1.0, grime: 0.8 });
    this.piece({ size: [0.02, 0.022, 8], pos: [4.995, tide - 0.012, 0], tex: 'tex.concrete', tint: '#2a2a20', collide: false, grime: 0.4 });
    this.piece({ size: [0.2, H - tileH, 8], pos: [5.1, tileH, 0], tex: 'tex.plaster', texScale: 1.5, cell: 1.0, tint: '#9a9078' });
    this.piece({ size: [0.04, 0.05, 8], pos: [4.985, tileH - 0.02, 0], tex: 'tex.checker', texScale: 0.75, tint: '#9c9484', collide: false, grime: 0.6 });
    brick([10.4, H, 0.2], [0, 0, 4.1], 0.5); // south: the window light is 0.7 m from it
    // north wall with a 2 m gap for the corridor: soot-dark brick, so the
    // brightest thing seen through the portal is the figure's chest
    const sooty = '#a3a6a8';
    brick([4, H, 0.2], [-3, 0, -4.1], 1.0, sooty);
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
    this.piece({ size: [1.5, 3, 0.2], pos: [-5.75, 0, -1.2], tex: 'tex.bricks', texScale: 0.75, cell: 0.75, tint: '#9a8f86' });
    this.piece({ size: [1.5, 3, 0.2], pos: [-5.75, 0, 0.2], tex: 'tex.bricks', texScale: 0.75, cell: 0.75, tint: '#9a8f86' });
    this.piece({ size: [0.2, 3, 1.6], pos: [-6.6, 0, -0.5], tex: 'tex.bricks', texScale: 0.75, cell: 0.75, tint: '#9a8f86' });
    this.piece({ size: [1.5, 0.15, 1.2], pos: [-5.75, 1.3, -0.5], tex: 'tex.rust', tint: '#8a8a8a' });

    // ventilation duct along the west wall; its underside at 1.2 m blocks the
    // alcove opening (crouch to pass). Turns up into the ceiling at the south end.
    // old galvanised steel gone to rust: it lintels the alcove, so it must sit
    // back in value against the brick, not read as a grey slab
    const duct = '#8c8276';
    this.piece({ size: [0.42, 0.55, 4.6], pos: [-4.99, 1.2, -1.3], tex: 'tex.rust', tint: duct, texScale: 0.9 });
    this.piece({ size: [0.42, 1.25, 0.55], pos: [-4.99, 1.75, 1.275], tex: 'tex.rust', tint: duct, texScale: 0.9, collide: false });
    this.piece({ size: [0.42, 0.55, 0.55], pos: [-4.99, 1.2, 1.275], tex: 'tex.rust', tint: duct, texScale: 0.9 });
    // seams / flanges
    for (const z of [-3.3, -2.1, -1.15, 0.15, 1.0]) this.piece({ size: [0.46, 0.6, 0.05], pos: [-4.99, 1.175, z], tex: 'tex.rust', tint: '#8c7d70', collide: false });
    this.piece({ size: [0.46, 0.05, 0.6], pos: [-4.99, 2.2, 1.275], tex: 'tex.rust', tint: '#8c7d70', collide: false });
    // grille on the duct face, rust weeping from it
    this.piece({ size: [0.03, 0.3, 0.5], pos: [-4.765, 1.32, -2.7], tex: 'tex.rust', tint: '#444', collide: false });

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
    this.cylinder([x, y + h / 2, z], 0.022, h, '#e0d6bc', 'tex.plaster');
    this.cylinder([x + 0.012, y + h * 0.3, z + 0.01], 0.008, h * 0.5, '#e8dfc8', 'tex.plaster', 0.2); // a run of wax
    const g = new THREE.BoxGeometry(0.022, 0.05, 0.022).toNonIndexed();
    g.translate(x, y + h + 0.03, z);
    this.flames.push(g);
    const core = new THREE.BoxGeometry(0.01, 0.02, 0.01).toNonIndexed();
    core.translate(x, y + h + 0.015, z);
    this.flames.push(core);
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

    // the dying tube's fixture (tube mesh is animated, made in buildLights)
    this.box([0.24, 0.07, 1.36], [0, 2.49, -8.6], 'tex.metal', '#b4b2a6');
    for (const z of [-8.1, -9.1]) this.box([0.01, 0.06, 0.01], [0, 2.56, z], 'tex.metal', '#222');
    // a second fixture, dead: its tube hangs out by one end
    this.box([0.24, 0.07, 1.36], [0, 2.49, -13.6], 'tex.metal', '#8e8c82');
    this.cylinder([0, 2.18, -14.05], 0.022, 0.9, '#c6c8c0', 'tex.plaster', 0.95, 0, 0);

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
    this.cylinder([-4.94, 2.33, 2.3], 0.02, 1.34, '#5a5e5c', 'tex.metal');
    this.cylinder([-4.94, 2.33, 2.5], 0.012, 1.34, '#1c1c1c', 'tex.metal');
    this.catenary([-4.93, 2.97, 2.3], [0.3, 2.97, -0.45], 0.18, 0.012, '#181818', 10);

    // ----- around the locked door: frame, dirt ----
    this.piece({ size: [0.06, 2.16, 0.1], pos: [4.97, 0, 1.0], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.piece({ size: [0.06, 2.16, 0.1], pos: [4.97, 0, 2.0], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.piece({ size: [0.06, 0.1, 1.1], pos: [4.97, 2.06, 1.5], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.box([0.05, 0.18, 0.12], [4.975, 1.25, 2.3], 'tex.metal', '#2d2f2c'); // dead intercom
    // a sliver of cold light leaking under the door
    const gap = this.glow(new THREE.BoxGeometry(0.42, 0.004, 0.86), '#9ab8c4', 0.5, 0.42);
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
    for (const [x, z, w, d, r] of scum) this.box([w, 0.004, d], [x, 0.032, z], 'tex.plaster', '#6a6c58', 0, r, 0);
    this.box([0.05, 0.012, 0.085], [-2.6, 0.034, 1.18], 'tex.plaster', '#6a5a3a', 0, 0.8, 0); // a sodden matchbox
    // floor drain near the basin
    this.box([0.36, 0.008, 0.36], [-1.3, 0.004, 3.2], 'tex.metal', '#121314');
    for (let i = 0; i < 4; i++) this.box([0.3, 0.01, 0.025], [-1.3, 0.006, 3.08 + i * 0.08], 'tex.metal', '#4a4a46');
  }

  // =====================================================================
  // Props (models from assets.json + a few batched ones)
  // =====================================================================

  private buildProps(): void {
    // pillar
    this.piece({ size: [0.6, 3, 0.6], pos: [1.6, 0, -1], tex: 'tex.concrete', cell: 0.75, tint: '#a8a49a' });

    // crate with the photo, a second crate and a cardboard box in the corner
    // a little shrine: the photo propped up with a candle beside it
    this.bakePools(this.addModel('model.crate', [-3.5, 0, -2.6], 8, { collide: true, name: 'crate' }));
    this.bakePools(this.addModel('model.photo', [-3.42, 0.8, -2.55], 48));
    this.cylinder([-3.74, 0.805, -2.36], 0.045, 0.01, '#5c5850', 'tex.metal'); // saucer
    this.candle(-3.74, 0.81, -2.36, 0.07);
    this.box([0.05, 0.012, 0.03], [-3.6, 0.806, -2.22], 'tex.plaster', '#b89a40', 0, 0.4, 0); // matchbox
    this.bakePools(this.addModel('model.crate', [-4.45, 0, -3.45], -12, { collide: true, name: 'crate2' }));
    this.piece({ size: [0.5, 0.36, 0.42], pos: [-4.4, 0.8, -3.4], tex: 'tex.plaster', tint: '#8a7452', rotY: 0.3 });

    // locked door in the tiled east wall
    // (dark painted steel with the paint texture's grime over it, so it sits
    // back in the wall instead of being the brightest thing in the room)
    this.paintModel(this.bakePools(this.addModel('model.door', [4.97, 0, 1.5], -90)), 'tex.paint', 0.6);

    // NE platform: an empty chair facing a TV that only shows static
    this.bakePools(this.addModel('model.tv', [3.55, 0.62, -3.5], -8));
    this.piece({ size: [0.62, 0.42, 0.44], pos: [3.55, 0.2, -3.52], tex: 'tex.wood', tint: '#6a5038', rotY: -0.14 }); // low cabinet
    this.chair(3.25, 0.2, -2.05, 0.35);
    // ashtray, cigarette packet, two bottles
    this.cylinder([2.75, 0.215, -2.3], 0.06, 0.03, '#3c3c3a', 'tex.metal');
    this.box([0.05, 0.02, 0.09], [2.62, 0.21, -2.05], 'tex.plaster', '#b89a40', 0, 0.6, 0);
    this.cylinder([3.9, 0.32, -2.0], 0.032, 0.24, '#2e4030', 'tex.metal');
    this.cylinder([3.98, 0.235, -1.85], 0.032, 0.24, '#2e4030', 'tex.metal', 0, 0, Math.PI / 2 - 0.2);

    // the figure: faceless, standing just in front of the tube so you meet a
    // backlit silhouette with a green rim and a glowing chest, facing you
    const fig = this.addModel('model.figure', [this.figurePos.x, 0, this.figurePos.z], -6, { collide: true, name: 'figure' });
    this.figureHead = fig.getObjectByName('head') ?? null;
    if (this.figureHead) this.headRest.copy(this.figureHead.rotation);
  }

  private chair(x: number, y: number, z: number, rot: number): void {
    // kitchen chair, facing -z (north) once rotated by `rot`
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const wood = '#7a5a3c';
    for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) {
      const [wx, wz] = at(lx, lz);
      this.box([0.035, 0.45, 0.035], [wx, y + 0.225, wz], 'tex.wood', wood, 0, rot, 0);
    }
    const [sx, sz] = at(0, 0);
    this.box([0.44, 0.04, 0.42], [sx, y + 0.47, sz], 'tex.wood', '#8a6a48', 0, rot, 0);
    for (const lx of [-0.19, 0.19]) {
      const [bx, bz] = at(lx, 0.2);
      this.box([0.035, 0.5, 0.035], [bx, y + 0.74, bz], 'tex.wood', wood, 0, rot, 0);
    }
    const [rx, rz] = at(0, 0.2);
    this.box([0.42, 0.14, 0.025], [rx, y + 0.9, rz], 'tex.wood', '#6a4c32', 0, rot, 0);
    this.box([0.42, 0.04, 0.025], [rx, y + 0.68, rz], 'tex.wood', '#6a4c32', 0, rot, 0);
    // a cardigan left over the back
    this.box([0.36, 0.3, 0.06], [rx, y + 0.8, rz + 0.01], 'tex.plaster', '#5a5f68', 0.08, rot, 0.05);
    this.collision.addBox({ min: new THREE.Vector3(x - 0.24, y, z - 0.24), max: new THREE.Vector3(x + 0.24, y + 0.97, z + 0.24), rotY: rot, name: 'chair' });
  }

  // =====================================================================
  // Lights: four sources, all motivated by something you can see
  // =====================================================================

  private buildLights(): void {
    // 1. bare tungsten bulb under a tin shade, swinging slightly on its flex
    this.bulbRig = new THREE.Group();
    this.bulbRig.position.copy(this.bulbPivot);
    const flex = new THREE.Mesh(new THREE.BoxGeometry(0.012, this.bulbDrop - 0.08, 0.012), this.ownMat(createPS1Material({ color: '#111111' })));
    flex.position.y = -(this.bulbDrop - 0.08) / 2;
    const shade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.2, 0.13, 8, 1, true),
      // dark enamel: only the bulb itself is hot (it read as a fried egg)
      this.ownMat(createPS1Material({ color: '#1c1f1b', emissive: '#120a04', side: THREE.DoubleSide })),
    );
    shade.position.y = -this.bulbDrop + 0.06;
    this.bulbMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffd49a' }));
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), this.bulbMat);
    bulbMesh.position.y = -this.bulbDrop;
    this.bulbRig.add(flex, shade, bulbMesh);
    this.scene.add(this.bulbRig);
    // the tin shade throws it all down: a cone (a spot, still one light) with a
    // short reach, an island under the bulb and the rest of the room, ceiling
    // included, left to the cold dark (the floor pool itself is a decal: buildGlows)
    this.bulb = new THREE.SpotLight('#ffa04a', this.bulbPower, this.bulbReach, 0.98, 0.55, 1.6);
    this.bulb.position.set(this.bulbPivot.x, this.bulbPivot.y - this.bulbDrop - 0.05, this.bulbPivot.z);
    this.bulb.target.position.set(this.bulbPivot.x, 0, this.bulbPivot.z);
    this.scene.add(this.bulb, this.bulb.target);

    // 2. sodium-less street light through the barred window: cold blue-green
    this.windowMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#6d97a2' }));
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.56), this.windowMat);
    pane.position.set(-3.8, 2.35, 3.995);
    pane.rotation.y = Math.PI;
    this.scene.add(pane);
    // long reach, low level: the cold wash that fills the whole room between the pools
    this.windowLight = this.addPointLight([-3.8, 2.1, 3.3], '#5c93a6', this.windowPower, 12);

    // 3. the dying fluorescent tube halfway down the corridor
    this.tubeMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#d8f0e4' }));
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.2, 6), this.tubeMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 2.43, -8.6);
    this.scene.add(tube);
    this.tube = this.addPointLight([0, 2.3, -8.7], '#bfe3d2', 9, 8.5);

    // 4. red emergency lamp in a wire cage over the boarded door
    this.redMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ff2a18' }));
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.08), this.redMat);
    lamp.position.set(0, 2.28, -17.92);
    this.scene.add(lamp);
    this.box([0.22, 0.04, 0.12], [0, 2.35, -17.94], 'tex.metal', '#2a2a2a');
    for (const dx of [-0.09, -0.03, 0.03, 0.09]) this.box([0.008, 0.13, 0.008], [dx, 2.21, -17.87], 'tex.metal', '#1a1a1a');
    this.red = this.addPointLight([0, 2.15, -17.6], '#ff2a1a', 6, 6.5);

    // a red LED on the fuse box, blinking (emissive only)
    this.ledMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ff3020' }));
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, 0.025), this.ledMat);
    led.position.set(-4.85, 1.22, 2.25);
    this.scene.add(led);

    // a drip from the leaking elbow into the basin, and its rings: three thin,
    // slightly ragged 8-sided rings that spread and fade one after another
    this.drop = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.04, 0.015), this.ownMat(createPS1Material({ color: '#8fb0c0', emissive: '#304048' })));
    this.drop.position.set(-2.4, 1.86, 3.55);
    this.scene.add(this.drop);
    for (let k = 0; k < 3; k++) {
      const g = new THREE.RingGeometry(0.86, 1, 8, 1, k * 0.4);
      const rp = g.getAttribute('position');
      for (let i = 0; i < rp.count; i++) {
        const w = 0.9 + 0.2 * hash3(k, i % 9, 5);
        rp.setXY(i, rp.getX(i) * w, rp.getY(i) * w);
      }
      const m = this.ownMat(createPS1Material({ color: '#000000', emissive: '#8aa6b0', transparent: true, opacity: 0 }));
      m.depthWrite = false;
      const ring = new THREE.Mesh(g, m);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(this.dripPos.x, 0.034 + k * 0.001, this.dripPos.z);
      ring.visible = false;
      ring.renderOrder = 3;
      this.scene.add(ring);
      this.rings.push(ring);
      this.ringMats.push(m);
    }
  }

  // =====================================================================
  // Fake light: additive pools, flames, a reflection. No real lights spent.
  // =====================================================================

  private buildGlows(): void {
    // candle flames: one emissive mesh for all of them
    this.flameMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffb848' }));
    if (this.flames.length) {
      const g = mergeGeometries(this.flames, false);
      for (const f of this.flames) f.dispose();
      this.flames = [];
      if (g) this.scene.add(this.fixed(new THREE.Mesh(g, this.flameMat)));
    }

    // warm candle pools: on the floor, the alcove walls, the crate top, the north wall
    this.candleGlowMat = this.ownMat(createGlowMaterial('#ffa040', this.candleGlow, false));
    const F = -Math.PI / 2; // lie flat
    this.decals(this.candleGlowMat, [
      // alcove floor, and a spill out of its mouth that the player sees from the room
      { w: 1.4, h: 1.2, pos: [-5.55, 0.02, -0.85], rx: F },
      { w: 0.9, h: 0.75, pos: [-4.7, 0.006, -0.62], rx: F },
      // the shrine: the crate top (kept inside its edges: a decal past them floats in the air)
      { w: 0.56, h: 0.54, pos: [-3.62, 0.807, -2.5], rx: F },
    ]).renderOrder = 2;
    // walls and the duct's underside catch less of it; each centred on the
    // alcove candle's flame (-5.5, 0.14, -0.85)
    this.candleWallMat = this.ownMat(createGlowMaterial('#ff9838', this.candleWall, false));
    this.decals(this.candleWallMat, [
      { w: 1.0, h: 0.8, pos: [-5.5, 0.14, -1.095], rx: 0 },
      { w: 1.0, h: 0.8, pos: [-6.495, 0.14, -0.85], rx: 0, ry: Math.PI / 2 },
      { w: 0.9, h: 0.8, pos: [-5.5, 1.295, -0.85], rx: Math.PI / 2 },
    ]).renderOrder = 2;

    // the bulb's island: a hard-banded warm pool on the floor straight below it
    this.bulbPoolMat = this.ownMat(createGlowMaterial('#ffa452', this.bulbPool, false));
    this.decals(this.bulbPoolMat, [{ w: 2.4, h: 2.4, pos: [this.bulbPivot.x, 0.004, this.bulbPivot.z], rx: F }]).renderOrder = 2;

    // the dying tube's pool on the corridor floor: what the figure stands against.
    // It runs well behind the figure, so from the room or up close the legs and
    // coat always cut out dark against lit floor.
    this.tubeGlowMat = this.ownMat(createGlowMaterial('#b8e0cc', this.tubeGlow, false));
    this.decals(this.tubeGlowMat, [
      { w: 1.98, h: 3.4, pos: [0, 0.005, -8.6], rx: F },
      { w: 1.98, h: 4.2, pos: [0, 0.007, -10.3], rx: F },
    ]).renderOrder = 2;

    // the TV and the figure's chest throw cold static light that crawls with the screens
    // (pools on surfaces only: a halo floating in the air round a screen reads as a cloud)
    this.tvGlowMat = this.ownMat(createGlowMaterial('#a8c8d8', this.tvGlow, false));
    this.decals(this.tvGlowMat, [
      { w: 1.6, h: 1.9, pos: [3.5, 0.206, -2.5], rx: F, rz: 0.14 },
      { w: 0.9, h: 1.0, pos: [this.figurePos.x - 0.03, 0.006, this.figurePos.z + 0.55], rx: F },
    ]).renderOrder = 2;

    // a fan of cold light under the locked door
    const doorMat = this.ownMat(createGlowMaterial('#86aab8', 0.32, false));
    this.decals(doorMat, [{ w: 1.3, h: 0.9, pos: [4.6, 0.006, 1.5], rx: F, rz: Math.PI / 2 }]).renderOrder = 2;

    // the pillar's south face looks back at the barred window: a faint cold
    // wash of street light so the spawn view has no dead black slab
    const spillMat = this.ownMat(createGlowMaterial('#4f6a74', 0.05, false));
    this.decals(spillMat, [{ w: 1.0, h: 2.6, pos: [1.6, 0.7, -0.676], rx: 0 }]).renderOrder = 2;

    // the locked door: street light leaks round its edges and through the wired
    // glass, so it reads as a dark slab outlined in cold light, not a lit panel
    const leakMat = this.ownMat(createGlowMaterial('#7fa2b0', 0.55, false));
    this.decals(leakMat, [
      { w: 0.03, h: 2.0, pos: [4.933, 1.02, 1.065], rx: 0, ry: -Math.PI / 2 }, // hinge side
      { w: 0.86, h: 0.025, pos: [4.933, 2.035, 1.5], rx: 0, ry: -Math.PI / 2 }, // head
    ]).renderOrder = 2;
    // the wired glass: a dim, flat grey-blue from the street (the wires stay dark over it)
    const glass = this.glow(new THREE.PlaneGeometry(0.3, 0.36), '#3c5660', 0.08);
    glass.position.set(4.931, 1.64, 1.5);
    glass.rotation.y = -Math.PI / 2;
    glass.updateMatrix();

    // the barred window, reflected in the black water: four streaks between the bars
    this.reflMat = this.ownMat(createGlowMaterial('#6d97a2', 0.3, false));
    const panes: { w: number; h: number; pos: V3; rx: number }[] = [];
    for (const dx of [-0.45, -0.15, 0.15, 0.45]) panes.push({ w: 0.26, h: 1.7, pos: [-3.8 + dx, 0.036, 3.05], rx: F });
    this.refl = this.decals(this.reflMat, panes);
    this.refl.renderOrder = 2;
  }

  /** Quads (PlaneGeometry faces +z before rotation) merged into one additive mesh. */
  private decals(mat: THREE.Material, quads: { w: number; h: number; pos: V3; rx: number; ry?: number; rz?: number }[]): THREE.Mesh {
    const geos: THREE.BufferGeometry[] = [];
    for (const q of quads) {
      const g = new THREE.PlaneGeometry(q.w, q.h);
      // rz first (spin within the plane), then the plane's orientation
      g.rotateZ(q.rz ?? 0);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(q.rx, q.ry ?? 0, 0, 'YXZ')));
      g.translate(...q.pos);
      geos.push(g);
    }
    const geo = mergeGeometries(geos, false)!;
    for (const g of geos) g.dispose();
    const mesh = this.fixed(new THREE.Mesh(geo, mat));
    this.scene.add(mesh);
    return mesh;
  }

  private fixed<T extends THREE.Object3D>(o: T): T {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    return o;
  }

  /**
   * Bake the fake light pools into a placed model's vertex colours (its
   * geometry is cloned first: models share geometry between instances).
   */
  private bakePools(root: THREE.Object3D): THREE.Object3D {
    root.updateMatrixWorld(true);
    const nm = new THREE.Matrix3();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const col = mesh.geometry.getAttribute('color');
      if (!col) return;
      const geo = mesh.geometry.clone();
      mesh.geometry = geo;
      const pos = geo.getAttribute('position');
      const nrm = geo.getAttribute('normal');
      const c = geo.getAttribute('color');
      nm.getNormalMatrix(mesh.matrixWorld);
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        _n.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
        poolLight(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z, _pl);
        c.setXYZ(i, c.getX(i) * _pl.x, c.getY(i) * _pl.y, c.getZ(i) * _pl.z);
      }
      c.needsUpdate = true;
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
      const m = this.ownMat(createPS1Material({ map: tex, vertexColors: true }));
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
    this.hum = audio.play('sfx.hum.test', { loop: true, volume: this.humLevel, position: this.bulb.position, noCaption: true });
    this.tubeBuzzPos.copy(this.tube.position);
    // the figure's and the TV's static loop quietly; their captions come when
    // Leah gets close, not from across the building. Each copy starts at its
    // own random point in the buffer, so the two never hiss in lockstep.
    this.figureStatic = audio.play('sfx.static.suit', { loop: true, volume: 0, position: this.figurePos, refDistance: 1, noCaption: true, offset: Math.random() * 6 });
    this.tubeBuzz = audio.play('sfx.buzz.tube', { loop: true, volume: 0.12, position: this.tube.position, noCaption: true });
    this.tvStatic = audio.play('sfx.static.suit', { loop: true, volume: 0.05, position: new THREE.Vector3(3.55, 0.8, -3.5), noCaption: true, offset: Math.random() * 6 });
    this.sounds = [this.hum, this.tubeBuzz, this.figureStatic, this.tvStatic];
    this.rain = null;
    this.sirenNext = this.t + 18 + Math.random() * 14;
    this.dropNext = this.t + 3 + Math.random() * 3;
    this.gutterNext = this.t + 9 + Math.random() * 8;
    this.staticCaptioned = this.buzzCaptioned = false;
    this.staticCaptionAt = -1e9;
    this.silenceAt = -1;
    this.silenceDone = false;
    this.duck = 1;
    this.inCorridor = false;
    this.capQueue.length = 0;
    this.capBusyUntil = this.t;
    this.captionLift = 0;
    this.captionAmbient('sfx.hum.test');
    audio.setReverb({ rt60: 0.9, wet: 0.85 });

    // gameplay zones live in scenes.json as box triggers; the scene only listens
    this.offs.push(
      ctx.events.on('custom', ({ event }) => {
        if (event === 'test_room.silence') this.startSilence();
        else if (event === 'test_room.static_caption') this.staticSwell(ctx);
      }),
      ctx.events.on('trigger:enter', ({ id }) => {
        if (id === 'test_room_corridor') this.setCorridor(ctx, true);
      }),
      ctx.events.on('trigger:exit', ({ id }) => {
        if (id === 'test_room_corridor') this.setCorridor(ctx, false);
      }),
    );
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
    ctx.audio.setReverb(on ? { rt60: 1.6, wet: 1 } : { rt60: 0.9, wet: 0.85 });
    ctx.audio.setFootstepReverb(on ? 0.25 : 0.18);
  }

  /** Close enough to the figure: a swell of the same hiss carries the threat caption. */
  private staticSwell(ctx: GameContext): void {
    if (this.staticCaptioned) return;
    this.staticCaptioned = true;
    this.staticCaptionAt = this.t;
    ctx.audio.play('sfx.static.suit', { volume: 0.5, position: this.figurePos, refDistance: 1, noCaption: true, offset: Math.random() * 4 });
    this.captionThreat(ctx, 'sfx.static.suit');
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
  private captionThreat(ctx: GameContext, id: string): void {
    ctx.audio.caption(id);
    this.capBusyUntil = this.t + this.captionSeconds(ctx, id) + 0.4;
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

  /**
   * The figure's static, on top of the panner's own 1/d (refDistance 1, which
   * goes flat inside a metre): eased off beyond 4 m, flat from 4 to 2 m, and
   * pushed up again inside 2 m where the panner stops helping. Measured at the
   * mix: about -49 dBFS at 11 m, -43 at 8, -36 at 4, -27 at 2, -21.5 at 1 m,
   * more than +3 dB for every halving of the distance all the way in, never
   * saturating.
   */
  private static figureStaticGain(d: number): number {
    const FULL = 0.82;
    if (d > 4) return FULL * Math.pow(4 / d, 0.85);
    if (d < 2) return FULL * Math.pow(2 / Math.max(d, 0.5), 0.15);
    return FULL;
  }

  /** Scene sound: hum wobble, rain detail, a far siren, the drip, static that rises near the figure. */
  private updateAudio(ctx: GameContext, dripLanded: boolean, headTurnStarted: boolean): void {
    const t = this.t;
    const audio = ctx.audio;
    const p = ctx.player.position;

    const dx = p.x - this.figurePos.x;
    const dz = p.z - this.figurePos.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    // 0 far .. 1 at arm's length: drives the duck and the pitch
    const near = Math.pow(smoothstep(12, 1.2, d), 1.6);
    const quiet = this.silenceGain();

    // rain somewhere overhead, faded in once the room has settled (about -42 dBFS)
    if (!this.rain && t > 2.5) {
      this.rain = audio.play('amb.rain.distant', { loop: true, volume: 0.03, fadeIn: 4, noCaption: true });
      this.sounds.push(this.rain);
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
    // to -10 dB) as the static rises, along with the room tone
    if (t >= this.nextHumTick) {
      this.nextHumTick = t + (this.silenceAt >= 0 ? 0.05 : 0.2);
      this.duck = 1 - 0.68 * near;
      const w = 1 + 0.025 * Math.sin(t * 0.73) + 0.012 * Math.sin(t * 2.9 + 1);
      this.hum?.setVolume(this.humLevel * w * (0.7 + 0.3 * (this.bulb.intensity / this.bulbPower)) * this.duck * quiet, quiet < 1 ? 0.06 : 0.2);
      this.tubeBuzz?.setVolume(0.12 * quiet * (0.6 + 0.4 * this.duck), quiet < 1 ? 0.06 : 0.2);
      this.rain?.setVolume(0.03 * quiet, quiet < 1 ? 0.06 : 0.3);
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
    this.figureStatic?.setVolume(TestRoom.figureStaticGain(d) * Math.max(quiet, 0.15), 0.1);
    this.figureStatic?.setRate(0.92 + 0.2 * near, 0.15);
    this.tvStatic?.setVolume(0.05 * quiet, 0.2);
    const snow = 0.12 * Math.pow(smoothstep(10, 1.2, d), 1.5) * (this.calm ? 0.6 : 1);
    if (Math.abs(snow - this.snow) > 0.0005 || (snow === 0) !== (this.snow === 0)) {
      this.snow = snow;
      ctx.renderer.setStatic(STATIC_OWNER, snow);
    }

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
      audio.play('sfx.static.crackle', { volume: 0.15 * Math.max(quiet, 0.3), position: this.headPos, rate: 0.9 + Math.random() * 0.2, noCaption: true });
      // the hiss caption speaks for the rig: the crackle only gets its own line
      // long after it, and never from too far off to hear
      if (this.staticCaptioned && t - this.staticCaptionAt > 12 && d < 7) this.captionThreat(ctx, 'sfx.static.crackle');
    }

    if (this.silenceAt >= 0 && t - this.silenceAt > 7.4) this.silenceAt = -1;
    this.pumpCaptions(ctx, quiet);
  }

  /** Lift the caption stack while a suited figure is within 3 m and near the middle of the view, so its chest screen is never covered. */
  private updateCaptionLift(ctx: GameContext): void {
    const cam = ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    _to.set(this.figurePos.x - _eye.x, 1.25 - _eye.y, this.figurePos.z - _eye.z);
    const dist = _to.length();
    const lift = dist < 3 && _to.dot(_fwd) > 0.8 * dist ? 0.12 : 0;
    if (lift !== this.captionLift) {
      this.captionLift = lift;
      ctx.hud.setCaptionLift(lift);
    }
  }

  update(dt: number, ctx: GameContext): void {
    const t = (this.t += dt);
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
    const brown = 0.96 + 0.04 * Math.sin(t * 6.1) * Math.sin(t * 2.3);
    this.bulb.intensity = this.bulbPower * dip * brown;
    this.bulb.target.position.set(this.bulb.position.x, 0, this.bulb.position.z);
    this.bulbMat.emissiveIntensity = 0.4 + 0.6 * dip * brown;
    this.bulbPoolMat.opacity = this.bulbPool * (0.3 + 0.7 * dip * brown);

    // 2. window: a slow breath, and now and then a car's headlights sweep past
    const sweep = t % 23;
    const car = (sweep > 19 && sweep < 21.5 ? Math.sin(((sweep - 19) / 2.5) * Math.PI) : 0) * (calm ? 0.35 : 1);
    this.windowLight.intensity = this.windowPower * (0.92 + 0.08 * Math.sin(t * 0.4) + car * car);
    this.windowMat.emissiveIntensity = 0.85 + 0.6 * car;
    this.reflMat.opacity = (0.26 + 0.04 * Math.sin(t * 1.7) * Math.sin(t * 0.9)) * (1 + 1.4 * car);
    // the reflected streaks wobble on the water, a pixel or two either way
    this.refl.position.x = 0.022 * Math.sin(t * 4.4) + 0.008 * Math.sin(t * 9.1);
    this.refl.updateMatrix();

    // 3. tube: 100 Hz shimmer, a stutter every ~6.7 s, a rare longer brownout
    let lv = 0.93 + 0.07 * Math.sin(t * 91) * Math.sin(t * 17);
    const cyc = t % 6.7;
    if (cyc > 6.05) lv = calm ? 0.8 : ((Math.floor((cyc - 6.05) * 16) * 7) % 5) < 2 ? 0.12 : 0.85;
    const bo = t % 17.3;
    if (bo > 11 && bo < 11.35) lv = calm ? 0.7 : 0.22;
    this.tube.intensity = 9 * lv;
    this.tubeMat.emissiveIntensity = 0.15 + 0.85 * lv;
    this.tubeGlowMat.opacity = this.tubeGlow * lv;

    // 4. red lamp: slow emergency pulse; fuse-box LED blinks
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.4);
    this.red.intensity = 6 * pulse;
    this.redMat.emissiveIntensity = 0.6 + 0.4 * pulse;
    this.ledMat.emissiveIntensity = t % 1.6 < 0.12 ? (calm ? 0.5 : 1.2) : 0.15;

    // water creeps; a drop falls every 2.3 s and rings out
    this.waterTex.offset.set(t * 0.02, t * 0.013);
    const dc = t % 2.3;
    const fall = 0.55;
    const dripLanded = this.prevDrip < fall && dc >= fall;
    this.prevDrip = dc;
    if (dc < fall) {
      const k = dc / fall;
      this.drop.visible = true;
      this.drop.position.y = 1.86 - 1.82 * k * k;
    } else this.drop.visible = false;
    if (dripLanded) this.dropLandedAt = t;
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

    // candle light gutters; the screens' spill crawls with the static
    const gut = 0.86 + (calm ? 0.4 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + 0.06 * Math.sin(t * 23.1));
    this.candleGlowMat.opacity = this.candleGlow * gut;
    this.candleWallMat.opacity = this.candleWall * gut;
    this.flameMat.emissiveIntensity = 0.9 + 0.3 * (gut - 0.86) * 5;
    const k = staticFlicker();
    this.tvGlowMat.opacity = this.tvGlow * (0.45 + 2.2 * (k - 0.82));

    // the figure never moves... except, every so often, its head does
    let headTurnStarted = false;
    if (this.figureHead) {
      const hc = t % 11.7;
      const h = this.figureHead.rotation;
      const turned = hc > 7.2 && hc < 9.6;
      headTurnStarted = turned && !this.headTurned;
      this.headTurned = turned;
      if (turned) h.set(this.headRest.x + 0.08, this.headRest.y - 0.22, this.headRest.z + 0.32);
      else h.copy(this.headRest);
    }

    this.updateAudio(ctx, dripLanded, headTurnStarted);
    this.updateCaptionLift(ctx);
  }

  exit(ctx: GameContext): void {
    for (const off of this.offs) off();
    this.offs = [];
    for (const s of this.sounds) s.stop(0.3);
    this.sounds = [];
    this.sirenHi?.stop(0.3);
    this.sirenLo?.stop(0.3);
    this.sirenHi = this.sirenLo = this.figureStatic = this.hum = this.rain = this.tubeBuzz = this.tvStatic = null;
    if (this.silenceAt >= 0 || this.lastTone !== 1) ctx.audio.setRoomTone(1, 0.5);
    this.silenceAt = -1;
    this.lastTone = 1;
    this.capQueue.length = 0;
    ctx.renderer.setStatic(STATIC_OWNER, 0);
    this.snow = 0;
    if (this.captionLift !== 0) ctx.hud.setCaptionLift(0);
    this.captionLift = 0;
    if (this.calm) setStaticCalm(false);
    this.calm = false;
  }

  dispose(): void {
    super.dispose();
    for (const m of this.ownMaterials) m.dispose();
    this.ownMaterials = [];
    this.waterTex?.dispose();
  }

  // =====================================================================
  // Batching helpers: everything static becomes one mesh per material
  // =====================================================================

  private ownMat<T extends THREE.Material>(m: T, batchKey?: string): T {
    this.ownMaterials.push(m);
    if (batchKey) this.batches.set(batchKey, { mat: m, geos: [] });
    return m;
  }

  /** Vertex-coloured PS1 material per texture, shared by every batched piece. */
  private batchFor(tex: string): { mat: THREE.Material; geos: THREE.BufferGeometry[] } {
    let bt = this.batches.get(tex);
    if (!bt) {
      let mat: THREE.Material;
      if (tex === 'puddle') {
        mat = createPS1Material({ map: this.waterTex, color: '#7f98a2', emissive: '#0a1418', transparent: true, opacity: 0.62, vertexColors: true });
      } else {
        mat = createPS1Material({ map: this.ctx.assets.getTexture(tex), vertexColors: true });
      }
      this.ownMaterials.push(mat);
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
      collide: o.collide,
    });
    this.scene.remove(mesh);
    const geo = mesh.geometry.toNonIndexed();
    mesh.geometry.dispose();
    geo.applyMatrix4(mesh.matrix);
    this.bake(geo, o.tint ?? '#ffffff', o.grime ?? 1);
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
  private bake(geo: THREE.BufferGeometry, tint: THREE.ColorRepresentation, amount: number): void {
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const n = pos.count;
    const col = new Float32Array(n * 3);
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
        // ceilings: brown water rings
        f *= 0.75;
        const s = vnoise(x * 0.7, 3, z * 0.7);
        if (s > 0.55) {
          f *= 0.72;
          g *= 0.88;
          b *= 0.66;
        }
      }
      f = 1 - amount * (1 - f);
      const ra = 1 - amount * (1 - r);
      const ga = 1 - amount * (1 - g);
      const ba = 1 - amount * (1 - b);
      _c.copy(base);
      poolLight(x, y, z, nx, ny, nz, _pl);
      col[i * 3] = _c.r * f * ra * _pl.x;
      col[i * 3 + 1] = _c.g * f * ga * _pl.y;
      col[i * 3 + 2] = _c.b * f * ba * _pl.z;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }

  private flushBatches(): void {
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
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      // transparent batches draw after the opaque world
      if ((bt.mat as THREE.Material).transparent) mesh.renderOrder = 1;
      this.scene.add(mesh);
    }
  }
}

