import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { Surface } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';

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

export default class TestRoom extends BaseScene {
  private batches = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  private ownMaterials: THREE.Material[] = [];

  private bulb!: THREE.PointLight;
  private bulbRig!: THREE.Group;
  private bulbMat!: THREE.MeshLambertMaterial;
  private readonly bulbPivot = new THREE.Vector3(0.3, 3.0, -0.9);
  private readonly bulbDrop = 0.55;
  private tube!: THREE.PointLight;
  private tubeMat!: THREE.MeshLambertMaterial;
  private windowLight!: THREE.PointLight;
  private windowMat!: THREE.MeshLambertMaterial;
  private red!: THREE.PointLight;
  private redMat!: THREE.MeshLambertMaterial;
  private ledMat!: THREE.MeshLambertMaterial;
  private waterTex!: THREE.Texture;
  private drop!: THREE.Mesh;
  private ripple!: THREE.Mesh;
  private rippleMat!: THREE.MeshLambertMaterial;
  private figureHead: THREE.Object3D | null = null;
  private headRest = new THREE.Euler();
  private sounds: AudioHandle[] = [];
  private t = 0;

  constructor(ctx: GameContext) {
    super('test_room', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    await ctx.assets.preload([
      'tex.concrete', 'tex.wood', 'tex.bricks', 'tex.checker', 'tex.water', 'tex.metal', 'tex.plaster', 'tex.paint', 'tex.rust',
      'model.photo', 'model.crate', 'model.door', 'model.figure', 'model.tv',
      'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.footstep.wood', 'sfx.hum.test', 'sfx.buzz.tube', 'sfx.static.suit',
    ]);
    this.waterTex = ctx.assets.getTexture('tex.water');

    this.buildShell();
    this.buildAlcove();
    this.buildCorridor();
    this.buildDressing();
    this.buildProps();
    this.buildLights();
    this.flushBatches();
  }

  // =====================================================================
  // Architecture
  // =====================================================================

  private buildShell(): void {
    const H = 3;
    // ----- floors -----
    this.piece({ size: [10, 0.2, 8], pos: [0, -0.2, 0], tex: 'tex.concrete', surface: 'concrete', cell: 0.5, texScale: 2.5 });
    this.piece({ size: [1.5, 0.2, 1.2], pos: [-5.75, -0.2, -0.5], tex: 'tex.concrete', surface: 'concrete', cell: 0.5 });
    // wood platform, NE corner: one step up, with a worn metal nosing
    this.piece({ size: [3, 0.2, 3], pos: [3.5, 0, -2.5], tex: 'tex.wood', texScale: 1.5, surface: 'wood', cell: 0.75, tint: '#b8a58a' });
    this.piece({ size: [3.02, 0.05, 0.06], pos: [3.5, 0.16, -1.0], tex: 'tex.metal', tint: '#6d6a60', collide: false });
    this.piece({ size: [0.06, 0.05, 3.02], pos: [2.0, 0.16, -2.5], tex: 'tex.metal', tint: '#6d6a60', collide: false });

    // flooded basin, SW corner: the water surface itself (surface 'water')
    this.ownMat(createPS1Material({ map: this.waterTex, color: '#b4d0d8', emissive: '#0e1c22', transparent: true, opacity: 0.8, vertexColors: true }), 'water');
    this.piece({ size: [3, 0.03, 3], pos: [-3.5, 0, 2.5], tex: 'water', surface: 'water', cell: 0.5, grime: 0.3 });
    // basin kerb: low, chipped, walkable
    this.piece({ size: [3.2, 0.08, 0.12], pos: [-3.5, 0, 0.94], tex: 'tex.concrete', tint: '#8c8a82', surface: 'concrete' });
    this.piece({ size: [0.12, 0.08, 3.1], pos: [-1.94, 0, 2.5], tex: 'tex.concrete', tint: '#8c8a82', surface: 'concrete' });

    // ----- ceiling and beams (visual only, above head height) -----
    this.piece({ size: [10, 0.2, 8], pos: [0, H, 0], tex: 'tex.concrete', collide: false, cell: 0.75, tint: '#a29d90' });
    for (const z of [-2.2, 1.8]) this.piece({ size: [10, 0.28, 0.35], pos: [0, H - 0.28, z], tex: 'tex.concrete', collide: false, tint: '#9a968c' });

    // ----- walls -----
    const brick = (size: V3, pos: V3) => this.piece({ size, pos, tex: 'tex.bricks', texScale: 1.5, cell: 0.5 });
    // east: tiled to shoulder height and above (checker: the affine warping test)
    this.piece({ size: [0.2, H, 8], pos: [5.1, 0, 0], tex: 'tex.checker', texScale: 1.5, cell: 1.5, grime: 0.8 });
    brick([10.4, H, 0.2], [0, 0, 4.1]); // south
    // north wall with a 2 m gap for the corridor
    brick([4, H, 0.2], [-3, 0, -4.1]);
    brick([4, H, 0.2], [3, 0, -4.1]);
    brick([2, 0.4, 0.2], [0, 2.6, -4.1]); // lintel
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
    this.piece({ size: [1.5, 3, 0.2], pos: [-5.75, 0, -1.2], tex: 'tex.bricks', texScale: 1.5, cell: 0.75, tint: '#9a8f86' });
    this.piece({ size: [1.5, 3, 0.2], pos: [-5.75, 0, 0.2], tex: 'tex.bricks', texScale: 1.5, cell: 0.75, tint: '#9a8f86' });
    this.piece({ size: [0.2, 3, 1.6], pos: [-6.6, 0, -0.5], tex: 'tex.bricks', texScale: 1.5, cell: 0.75, tint: '#9a8f86' });
    this.piece({ size: [1.5, 0.15, 1.2], pos: [-5.75, 1.3, -0.5], tex: 'tex.rust', tint: '#8a8a8a' });

    // ventilation duct along the west wall; its underside at 1.2 m blocks the
    // alcove opening (crouch to pass). Turns up into the ceiling at the south end.
    const duct = '#c4cac4';
    this.piece({ size: [0.42, 0.55, 4.6], pos: [-4.99, 1.2, -1.3], tex: 'tex.metal', tint: duct, texScale: 1 });
    this.piece({ size: [0.42, 1.25, 0.55], pos: [-4.99, 1.75, 1.275], tex: 'tex.metal', tint: duct, texScale: 1, collide: false });
    this.piece({ size: [0.42, 0.55, 0.55], pos: [-4.99, 1.2, 1.275], tex: 'tex.metal', tint: duct, texScale: 1 });
    // seams / flanges
    for (const z of [-3.3, -2.1, -1.15, 0.15, 1.0]) this.piece({ size: [0.46, 0.6, 0.05], pos: [-4.99, 1.175, z], tex: 'tex.rust', tint: '#8c7d70', collide: false });
    this.piece({ size: [0.46, 0.05, 0.6], pos: [-4.99, 2.2, 1.275], tex: 'tex.rust', tint: '#8c7d70', collide: false });
    // grille on the duct face, rust weeping from it
    this.piece({ size: [0.03, 0.3, 0.5], pos: [-4.765, 1.32, -2.7], tex: 'tex.rust', tint: '#444', collide: false });

    // someone sleeps in here: a bedroll, newspapers, a stub of candle
    this.piece({ size: [0.5, 0.12, 1.0], pos: [-6.05, 0, -0.5], tex: 'tex.plaster', tint: '#7a4a3c', collide: false });
    this.cylinder([-5.85, 0.17, -0.95], 0.11, 0.48, '#6a4236', 'tex.plaster', 0, 0, Math.PI / 2);
    this.piece({ size: [0.35, 0.05, 0.28], pos: [-5.55, 0, -0.05], tex: 'tex.plaster', tint: '#b8b098', collide: false, rotY: 0.3 });
    this.piece({ size: [0.04, 0.09, 0.04], pos: [-5.5, 0, -0.85], tex: 'tex.plaster', tint: '#d8d0b8', collide: false });
    const flame = this.glow(new THREE.BoxGeometry(0.018, 0.035, 0.018), '#ffb040', 1.6);
    flame.position.set(-5.5, 0.108, -0.85);
    flame.updateMatrix();
  }

  private buildCorridor(): void {
    const z0 = -4;
    const L = 14;
    const zc = z0 - L / 2;
    this.piece({ size: [2, 0.2, L], pos: [0, -0.2, zc], tex: 'tex.concrete', surface: 'concrete', cell: 0.5, texScale: 2.5 });
    this.piece({ size: [2, 0.2, L], pos: [0, 2.6, zc], tex: 'tex.concrete', collide: false, cell: 0.75, tint: '#9c978a' });
    // walls: bruise-blue paint to 1.1 m, nicotine plaster above, a dado rail between
    for (const sx of [-1, 1]) {
      this.piece({ size: [0.2, 1.1, L], pos: [sx * 1.1, 0, zc], tex: 'tex.paint', texScale: 1.5, cell: 0.5 });
      this.piece({ size: [0.2, 1.5, L], pos: [sx * 1.1, 1.1, zc], tex: 'tex.plaster', texScale: 1.5, cell: 0.5 });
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
    this.catenary([-4.93, 2.97, 2.3], [0.3, 2.97, -0.9], 0.18, 0.012, '#181818', 10);

    // ----- around the locked door: frame, dirt ----
    this.piece({ size: [0.06, 2.16, 0.1], pos: [4.97, 0, 1.0], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.piece({ size: [0.06, 2.16, 0.1], pos: [4.97, 0, 2.0], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.piece({ size: [0.06, 0.1, 1.1], pos: [4.97, 2.06, 1.5], tex: 'tex.wood', tint: '#4a4036', collide: false });
    this.box([0.05, 0.18, 0.12], [4.975, 1.25, 2.3], 'tex.metal', '#2d2f2c'); // dead intercom
    // a sliver of cold light leaking under the door
    const gap = this.glow(new THREE.BoxGeometry(0.42, 0.004, 0.86), '#9ab8c4', 0.5, 0.42);
    gap.position.set(4.78, 0.004, 1.5);
    gap.updateMatrix();

    // ----- the pillar: a curling Halcyon notice -----
    const px = 1.6;
    const pz = -0.69;
    this.box([0.4, 0.56, 0.008], [px, 1.55, pz], 'tex.plaster', '#c2b896', 0, 0, 0.04);
    this.box([0.24, 0.2, 0.004], [px, 1.68, pz + 0.006], 'tex.metal', '#14161a', 0, 0, 0.04); // a screen
    this.box([0.16, 0.12, 0.003], [px, 1.68, pz + 0.009], 'tex.plaster', '#8c9498', 0, 0, 0.04);
    for (let i = 0; i < 4; i++) this.box([0.3 - (i % 2) * 0.08, 0.018, 0.004], [px - 0.005 * i, 1.48 - i * 0.045, pz + 0.006], 'tex.metal', '#3a3226', 0, 0, 0.04);
    this.box([0.12, 0.09, 0.004], [px + 0.17, 1.8, pz + 0.01], 'tex.plaster', '#a99e7a', 0.5, 0, 0.5); // corner peeling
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
    // floor drain near the basin
    this.box([0.36, 0.008, 0.36], [-1.3, 0.004, 3.2], 'tex.metal', '#121314');
    for (let i = 0; i < 4; i++) this.box([0.3, 0.01, 0.025], [-1.3, 0.006, 3.08 + i * 0.08], 'tex.metal', '#4a4a46');
  }

  // =====================================================================
  // Props (models from assets.json + a few batched ones)
  // =====================================================================

  private buildProps(): void {
    // pillar
    this.piece({ size: [0.6, 3, 0.6], pos: [1.6, 0, -1], tex: 'tex.concrete', cell: 0.5, tint: '#a8a49a' });

    // crate with the photo, a second crate and a cardboard box in the corner
    this.addModel('model.crate', [-3.5, 0, -2.6], 8);
    this.collision.addBox({ min: new THREE.Vector3(-3.9, 0, -3.0), max: new THREE.Vector3(-3.1, 0.8, -2.2), name: 'crate' });
    this.addModel('model.photo', [-3.42, 0.8, -2.55], 48);
    this.addModel('model.crate', [-4.45, 0, -3.45], -12);
    this.collision.addBox({ min: new THREE.Vector3(-4.85, 0, -3.85), max: new THREE.Vector3(-4.05, 0.8, -3.05), rotY: -0.21, name: 'crate2' });
    this.piece({ size: [0.5, 0.36, 0.42], pos: [-4.4, 0.8, -3.4], tex: 'tex.plaster', tint: '#8a7452', rotY: 0.3 });

    // locked door in the tiled east wall
    this.addModel('model.door', [4.97, 0, 1.5], -90);

    // NE platform: an empty chair facing a TV that only shows static
    this.addModel('model.tv', [3.55, 0.62, -3.5], -8);
    this.piece({ size: [0.62, 0.42, 0.44], pos: [3.55, 0.2, -3.52], tex: 'tex.wood', tint: '#6a5038', rotY: -0.14 }); // low cabinet
    this.chair(3.25, 0.2, -2.05, 0.35);
    // ashtray, cigarette packet, two bottles
    this.cylinder([2.75, 0.215, -2.3], 0.06, 0.03, '#3c3c3a', 'tex.metal');
    this.box([0.05, 0.02, 0.09], [2.62, 0.21, -2.05], 'tex.plaster', '#b89a40', 0, 0.6, 0);
    this.cylinder([3.9, 0.32, -2.0], 0.032, 0.24, '#2e4030', 'tex.metal');
    this.cylinder([3.98, 0.235, -1.85], 0.032, 0.24, '#2e4030', 'tex.metal', 0, 0, Math.PI / 2 - 0.2);

    // the figure: faceless, waiting under the tube, facing you
    const fig = this.addModel('model.figure', [0.42, 0, -9.45], -6);
    this.collision.addBox({ min: new THREE.Vector3(0.12, 0, -9.7), max: new THREE.Vector3(0.72, 1.85, -9.2), name: 'figure' });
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
      this.ownMat(createPS1Material({ color: '#4a5648', emissive: '#2a1a08', side: THREE.DoubleSide })),
    );
    shade.position.y = -this.bulbDrop + 0.06;
    this.bulbMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#ffd49a' }));
    const bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), this.bulbMat);
    bulbMesh.position.y = -this.bulbDrop;
    this.bulbRig.add(flex, shade, bulbMesh);
    this.scene.add(this.bulbRig);
    this.bulb = this.addPointLight([this.bulbPivot.x, this.bulbPivot.y - this.bulbDrop - 0.05, this.bulbPivot.z], '#ffa752', 15, 12);

    // 2. sodium-less street light through the barred window: cold blue-green
    this.windowMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#6d97a2' }));
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.56), this.windowMat);
    pane.position.set(-3.8, 2.35, 3.995);
    pane.rotation.y = Math.PI;
    this.scene.add(pane);
    this.windowLight = this.addPointLight([-3.8, 2.1, 3.3], '#5c93a6', 14, 7.5);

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

    // a drip from the leaking elbow into the basin, and its ripple
    this.drop = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.04, 0.015), this.ownMat(createPS1Material({ color: '#8fb0c0', emissive: '#304048' })));
    this.drop.position.set(-2.4, 1.86, 3.55);
    this.scene.add(this.drop);
    this.rippleMat = this.ownMat(createPS1Material({ color: '#000000', emissive: '#9ab4c0', transparent: true, opacity: 0 }));
    this.ripple = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 8), this.rippleMat);
    this.ripple.rotation.x = -Math.PI / 2;
    this.ripple.position.set(-2.4, 0.035, 3.55);
    this.scene.add(this.ripple);
  }

  // =====================================================================
  // Runtime
  // =====================================================================

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.sounds = [
      ctx.audio.play('sfx.hum.test', { loop: true, volume: 0.25, position: this.bulb.position }),
      ctx.audio.play('sfx.buzz.tube', { loop: true, volume: 0.12, position: this.tube.position, noCaption: true }),
      ctx.audio.play('sfx.static.suit', { loop: true, volume: 0.1, position: new THREE.Vector3(0.42, 1.2, -9.45), noCaption: true }),
      ctx.audio.play('sfx.static.suit', { loop: true, volume: 0.05, position: new THREE.Vector3(3.55, 0.8, -3.5), noCaption: true }),
    ];
  }

  update(dt: number): void {
    const t = (this.t += dt);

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
    const dip = Math.sin(t * 37) * Math.sin(t * 13.3) > 0.94 ? 0.45 : 1;
    const brown = 0.96 + 0.04 * Math.sin(t * 6.1) * Math.sin(t * 2.3);
    this.bulb.intensity = 15 * dip * brown;
    this.bulbMat.emissiveIntensity = 0.4 + 0.6 * dip * brown;

    // 2. window: a slow breath, and now and then a car's headlights sweep past
    const sweep = t % 23;
    const car = sweep > 19 && sweep < 21.5 ? Math.sin(((sweep - 19) / 2.5) * Math.PI) : 0;
    this.windowLight.intensity = 14 * (0.92 + 0.08 * Math.sin(t * 0.4)) + 14 * car * car;
    this.windowMat.emissiveIntensity = 0.85 + 0.6 * car;

    // 3. tube: 100 Hz shimmer, a stutter every ~6.7 s, a rare longer brownout
    let lv = 0.93 + 0.07 * Math.sin(t * 91) * Math.sin(t * 17);
    const cyc = t % 6.7;
    if (cyc > 6.05) lv = ((Math.floor((cyc - 6.05) * 16) * 7) % 5) < 2 ? 0.12 : 0.85;
    const bo = t % 17.3;
    if (bo > 11 && bo < 11.35) lv = 0.22;
    this.tube.intensity = 9 * lv;
    this.tubeMat.emissiveIntensity = 0.15 + 0.85 * lv;

    // 4. red lamp: slow emergency pulse; fuse-box LED blinks
    const pulse = 0.72 + 0.28 * Math.sin(t * 2.4);
    this.red.intensity = 6 * pulse;
    this.redMat.emissiveIntensity = 0.6 + 0.4 * pulse;
    this.ledMat.emissiveIntensity = t % 1.6 < 0.12 ? 1.2 : 0.15;

    // water creeps; a drop falls every 2.3 s and rings out
    this.waterTex.offset.set(t * 0.02, t * 0.013);
    const dc = t % 2.3;
    const fall = 0.55;
    if (dc < fall) {
      const k = dc / fall;
      this.drop.visible = true;
      this.drop.position.y = 1.86 - 1.82 * k * k;
    } else this.drop.visible = false;
    const rk = (dc - fall) / 0.6;
    if (rk >= 0 && rk < 1) {
      const sc = 0.03 + rk * 0.16;
      this.ripple.scale.set(sc, sc, sc);
      this.rippleMat.opacity = 0.6 * (1 - rk);
      this.ripple.visible = true;
    } else this.ripple.visible = false;

    // the figure never moves... except, every so often, its head does
    if (this.figureHead) {
      const hc = t % 11.7;
      const h = this.figureHead.rotation;
      if (hc > 7.2 && hc < 9.6) h.set(this.headRest.x + 0.08, this.headRest.y - 0.22, this.headRest.z + 0.32);
      else h.copy(this.headRest);
    }
  }

  exit(): void {
    for (const s of this.sounds) s.stop(0.3);
    this.sounds = [];
  }

  dispose(): void {
    super.dispose();
    for (const m of this.ownMaterials) m.dispose();
    this.ownMaterials = [];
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
      col[i * 3] = _c.r * f * ra;
      col[i * 3 + 1] = _c.g * f * ga;
      col[i * 3 + 2] = _c.b * f * ba;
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

