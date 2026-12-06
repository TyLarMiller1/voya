import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene } from '../../core/BaseScene';
import type { GameContext } from '../../core/Game';
import type { BoxCollider } from '../../core/Collision';
import type { Vec3Tuple } from '../../core/types';
import { createPS1Material } from '../../rendering/ps1Material';
import { createGlowMaterial, createStaticMaterial, staticFlicker } from '../../assets/placeholderModels';
import { lipFlap, talk } from '../../assets/modelAnimation';
import { Takes } from './cast';

/**
 * Leah's childhood apartment (P.1 "The TV Night" at night, P.2 "Morning" at dawn):
 * the shared set both scenes build on. The geometry is the Blender kit
 * art/sets/build_flat.py (SM_Flat_*: three room shells and the furniture, UCX
 * colliders, two 256 px atlases); this class is its placement list, the doors on
 * their hinges, the candles, the fake light baked into the kit (prelight), the
 * screens' live static and the cast's takes and lip flap.
 *
 * Plan (game frame, metres, +Y up, -Z north; the scene places the shells at the origin):
 *   living room + kitchen corner x -3..2, z -1..3 (front door E at z 1.55..2.45, the
 *   archway N at x -0.5..0.5, two windows S); hall x -0.5..0.5, z -4.6..-1 (parents' door
 *   W, bathroom E); Leah's room x -1.6..1.6, z -7.6..-4.6 (window W, the built-in closet
 *   N x -0.62..0.62, z -8.35..-7.6). From the closet the eye runs straight down x = 0:
 *   the bedroom door, the hall, the archway, the living room to the south wall.
 *
 * Light (at most four real lights; everything else is prelit or additive glow):
 *   night: candles (the dinner table, the kitchen worktop, a stub on the hall floor, the
 *   dresser by Leah's door), the CRT's static on the west wall, sodium street light
 *   leaking round the south curtains, cold moonlight through Leah's window;
 *   dawn: flat grey window light from the west (Leah's room) and the south (living room).
 * Unreal: the shells and props are SM_ meshes placed at the same coordinates (cm, see
 * schema.ts); prelight -> baked lighting (or a lightmass-free vertex-colour bake);
 * the candles -> BP_Candle (point light + flame card + flicker curve); doors ->
 * a BP_Door with its hinge at SOCKET_Hinge.
 */

export type AptMode = 'night' | 'dawn';

interface Emitter {
  p: Vec3Tuple;
  radius: number;
  col: Vec3Tuple;
  /** 0 = Lambert facing only, 1 = faces turned away get some too. */
  wrap: number;
  /** Facing direction of the source: only what is in front of it is lit. */
  dir?: Vec3Tuple;
  pow?: number;
}

/** Where the four night candles stand (the wick base; heights of the stubs). */
export const CANDLES: Record<string, { pos: Vec3Tuple; h: number }> = {
  table: { pos: [-1.65, 0.762, 0.29], h: 0.09 },
  table2: { pos: [-1.98, 0.75, 0.52], h: 0.055 },
  kitchen: { pos: [-2.5, 0.9, -0.8], h: 0.07 },
  hall: { pos: [0.3, 0.0, -2.95], h: 0.08 },
  dresser: { pos: [-0.9, 0.862, -4.81], h: 0.1 },
};

const NIGHT: Emitter[] = [
  // the dinner table's two candles: a tight warm pool, then a low wash over the room's west half
  { p: [-1.72, 0.95, 0.38], radius: 0.9, col: [2.6, 1.2, 0.34], wrap: 0.2, pow: 1.6 },
  { p: [-1.72, 1.0, 0.38], radius: 3.2, col: [0.55, 0.25, 0.07], wrap: 0.35, pow: 1.5 },
  // the kitchen candle against the splashback
  { p: [-2.5, 1.02, -0.8], radius: 1.4, col: [1.4, 0.64, 0.18], wrap: 0.2, pow: 1.6 },
  // the CRT on the west wall: a cold wash in front of the screen
  { p: [-2.5, 0.72, 1.6], radius: 3.6, col: [0.3, 0.44, 0.62], wrap: 0.4, dir: [1, 0, 0], pow: 1.3 },
  // the candle stub on the hall floor (the father stands over it later)
  { p: [0.3, 0.12, -2.95], radius: 1.5, col: [1.5, 0.68, 0.19], wrap: 0.3, pow: 1.6 },
  // the dresser candle by Leah's door: her room's only warm light, the way in
  { p: [-0.9, 0.98, -4.86], radius: 2.6, col: [1.2, 0.55, 0.15], wrap: 0.3, pow: 1.55 },
  // sodium street light round the south curtains: a faint warm fan on the ceiling and floor
  { p: [0.5, 2.0, 3.2], radius: 2.6, col: [0.22, 0.13, 0.05], wrap: 0.3, pow: 1.5 },
  { p: [-1.9, 2.0, 3.2], radius: 2.6, col: [0.22, 0.13, 0.05], wrap: 0.3, pow: 1.5 },
  // moonlight through Leah's window: cold, from the west
  { p: [-1.75, 1.5, -6.1], radius: 3.4, col: [0.07, 0.11, 0.17], wrap: 0.4, dir: [1, 0, 0], pow: 1.3 },
];

const DAWN: Emitter[] = [
  // flat grey morning through Leah's window (west) and the two south windows
  { p: [-1.75, 1.45, -6.1], radius: 5.2, col: [0.5, 0.54, 0.58], wrap: 0.5, dir: [1, 0, 0], pow: 1.2 },
  { p: [0.5, 1.5, 3.05], radius: 5.5, col: [0.42, 0.46, 0.5], wrap: 0.5, dir: [0, 0, -1], pow: 1.2 },
  { p: [-1.9, 1.5, 3.05], radius: 5.5, col: [0.42, 0.46, 0.5], wrap: 0.5, dir: [0, 0, -1], pow: 1.2 },
];

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** A door on its hinge (SM_Flat_*Door: hinge at local -X, SOCKET_Hinge). */
export interface Door {
  pivot: THREE.Group;
  model: THREE.Object3D;
  width: number;
  /** Yaw (radians) of the closed slab: it runs from the hinge along (cos, 0, -sin). */
  closed: number;
  /** +1 / -1: the way it swings open. */
  sign: number;
  collider: BoxCollider | null;
  /** Degrees open now. */
  deg: number;
  tween: { from: number; to: number; t: number; dur: number } | null;
}

interface Candle {
  wick: THREE.Vector3;
  flame: THREE.Mesh;
  halo: THREE.Mesh;
  pools: THREE.Mesh | null;
  phase: number;
  lit: boolean;
}

const _eye = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _to = new THREE.Vector3();

export abstract class FlatScene extends BaseScene {
  protected ownMats: THREE.Material[] = [];
  protected doors: Record<string, Door> = {};
  protected candles: Record<string, Candle> = {};
  protected takes: Takes[] = [];
  protected crtScreen: THREE.MeshLambertMaterial | null = null;
  protected windowGlow: THREE.MeshLambertMaterial | null = null;
  private flameMat: THREE.MeshLambertMaterial | null = null;
  private candleHaloMat: THREE.MeshLambertMaterial | null = null;
  private candlePoolMat: THREE.MeshLambertMaterial | null = null;
  private halos: { mesh: THREE.Mesh; at: THREE.Vector3 }[] = [];
  /** Who is talking (lip flap), from dialogue:line to dialogue:lineEnd. */
  private speakers = new Map<string, { obj: THREE.Object3D; seed: number }>();
  private lineSpeaker = new Map<string, string>();
  private talking: { obj: THREE.Object3D; seed: number } | null = null;
  private talkT = 0;
  private offLine: (() => void) | null = null;
  private offLineEnd: (() => void) | null = null;
  protected time = 0;

  constructor(
    id: string,
    ctx: GameContext,
    readonly mode: AptMode,
  ) {
    super(id, ctx);
  }

  /** Every kit asset id (for a scene's `assets` list). */
  static readonly KIT = [
    'model.flat.shell_living', 'model.flat.shell_hall', 'model.flat.shell_bedroom', 'model.flat.door', 'model.flat.front_door',
    'model.flat.closet_door', 'model.flat.bookcase', 'model.flat.sofa', 'model.flat.armchair', 'model.flat.coffee_table',
    'model.flat.dining_table', 'model.flat.dinner', 'model.flat.radio', 'model.flat.kitchen', 'model.flat.fridge', 'model.flat.calendar',
    'model.flat.wall_phone', 'model.flat.photos', 'model.flat.tv_cabinet', 'model.flat.crt', 'model.flat.chest_tv', 'model.flat.rug',
    'model.flat.curtains', 'model.flat.coat_hooks', 'model.flat.drawings', 'model.flat.kid_bed', 'model.flat.kid_desk', 'model.flat.dresser',
    'model.flat.toys', 'model.flat.closet_inside', 'model.flat.kid_wall', 'model.flat.kid_floor', 'model.fixture.candle',
  ] as const;

  protected own<T extends THREE.Material>(m: T): T {
    this.ownMats.push(m);
    return m;
  }

  // ------------------------------------------------------------------ prelight

  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    const hi = clamp01(y / 2.45);
    const night = this.mode === 'night';
    // a faint bounce so no wall is a dead field: cold at night, grey at dawn (the hall, between
    // the two light sources, gets the least: a void you walk into)
    const hall = x > -0.55 && x < 0.55 && z < -1 && z > -4.6 ? 0.55 : 1;
    const b = (0.45 + 0.55 * hi) * (ny < -0.5 ? 1.1 : ny > 0.5 ? 0.6 : 1) * hall;
    if (night) out.set(0.018 * b, 0.026 * b, 0.04 * b);
    else out.set(0.1 * b, 0.108 * b, 0.115 * b);
    for (const E of night ? NIGHT : DAWN) {
      const dx = E.p[0] - x;
      const dy = E.p[1] - y;
      const dz = E.p[2] - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= E.radius) continue;
      const inv = d < 1e-3 ? 0 : 1 / d;
      const lam = d < 1e-3 ? 1 : (dx * nx + dy * ny + dz * nz) * inv;
      const facing = Math.max(0, (lam + E.wrap) / (1 + E.wrap));
      if (facing <= 0) continue;
      let front = 1;
      if (E.dir) front = clamp01((-(dx * E.dir[0] + dy * E.dir[1] + dz * E.dir[2]) * inv + 0.15) / 0.5);
      const w = Math.pow(1 - d / E.radius, E.pow ?? 2) * facing * front;
      out.x += E.col[0] * w;
      out.y += E.col[1] * w;
      out.z += E.col[2] * w;
    }
    return out;
  }

  // ------------------------------------------------------------------ set

  /**
   * The rooms and the furniture common to both times of day. Night: the barricade
   * against the front door, dinner left on the table, the curtains drawn. Dawn: the
   * barricade shoved aside, the candles burnt out. Each scene adds its own dressing.
   */
  protected buildSet(): void {
    const night = this.mode === 'night';
    const glass = this.own(createPS1Material({ color: '#000000', emissive: night ? '#1a2a3c' : '#9aa3a8' }));
    // board floors throughout: wood footsteps (the colliders' surface)
    this.placeProp('model.flat.shell_living', [0, 0, 0], { surface: 'wood' });
    this.placeProp('model.flat.shell_hall', [0, 0, 0], { surface: 'wood' });
    this.placeProp('model.flat.shell_bedroom', [0, 0, 0], { emitMaterial: glass, surface: 'wood' });

    // ---- living room: the TV corner on the west wall, dinner at the table, the kitchen run
    this.placeProp('model.flat.tv_cabinet', [-2.75, 0, 1.6], { rotY: 90 });
    // the set on its cabinet (night: live static); by dawn it has been pulled off onto the
    // floor (P.2 places SM_Flat_CRTDead), so the cabinet stands empty
    if (night) {
      this.crtScreen = this.own(createStaticMaterial('#e8f2f8', 1.0, [0, 0.5, 0.5, 1]));
      const crt = this.placeProp('model.flat.crt', [-2.74, 0.5, 1.6], { rotY: 90, emitMaterial: this.crtScreen });
      for (const e of crt.emits) remapUVs(e.geometry, [0, 0.5, 0.5, 1]);
    }
    this.placeProp('model.flat.photos', [-2.985, 1.62, 1.6], { rotY: 90 });
    this.placeProp('model.flat.rug', [-0.9, 0, 1.55], { collide: false });
    this.placeProp('model.flat.dining_table', [-1.75, 0, 0.35]);
    this.placeProp('model.flat.dinner', [-1.75, 0.75, 0.35], { collide: false });
    this.placeProp('model.prop.chair', [-1.75, 0, -0.2], { rotY: 8 });
    this.placeProp('model.prop.chair_cardigan', [-2.5, 0, 0.42], { rotY: -84 });
    this.placeProp('model.flat.kitchen', [-2.15, 0, -0.7]);
    this.placeProp('model.flat.radio', [-1.62, 0.9, -0.82], { rotY: 6, collide: false });
    this.placeProp('model.flat.fridge', [-1.04, 0, -0.68]);
    this.placeProp('model.flat.calendar', [1.25, 1.48, -0.985]);
    this.placeProp('model.flat.wall_phone', [0.85, 1.42, -0.98]);
    this.placeProp('model.flat.curtains', [0.5, 0, 2.93], { rotY: 180 });
    this.placeProp('model.flat.curtains', [-1.9, 0, 2.93], { rotY: 180 });
    // ---- hall: coats on the hooks, Leah's drawings taped up
    this.placeProp('model.flat.coat_hooks', [0.5, 0, -1.55], { rotY: -90 });
    this.placeProp('model.flat.drawings', [-0.5, 0, -3.45], { rotY: 90 });
    // ---- Leah's room
    this.placeProp('model.flat.kid_bed', [1.15, 0, -6.55]);
    this.placeProp('model.flat.kid_desk', [-1.25, 0, -7.15], { rotY: 90 });
    this.placeProp('model.flat.dresser', [-1.1, 0, -4.81], { rotY: 180 });
    this.placeProp('model.flat.toys', [0.45, 0, -6.15], { collide: false });
    this.placeProp('model.flat.closet_inside', [0, 0, -7.975]);
    // her things: the wall over the bed (name, drawings, shelf, height chart, glow stars, the
    // night light pulled out and dropped), the bag slumped by the dresser, shoes kicked off
    this.placeProp('model.flat.kid_wall', [1.595, 0, -6.55], { rotY: -90 });
    this.placeProp('model.flat.kid_floor', [-0.95, 0, -5.4], { soft: true });

    // ---- doors on their hinges
    this.doors.leah = this.addDoor('model.flat.door', 0.8, [0.4, 0, -4.6], Math.PI, -1, night ? 92 : 100, true);
    this.doors.parents = this.addDoor('model.flat.door', 0.8, [-0.5, 0, -1.85], Math.PI / 2, -1, 0, true);
    this.doors.bath = this.addDoor('model.flat.door', 0.8, [0.5, 0, -3.95], -Math.PI / 2, 1, 34, true);
    this.doors.front = this.addDoor('model.flat.front_door', 0.9, [2.0, 0, 1.55], -Math.PI / 2, -1, night ? 0 : 22, false);
    this.doors.closetL = this.addDoor('model.flat.closet_door', 0.6, [-0.62, 0, -7.6], 0, -1, night ? 82 : 14, false);
    this.doors.closetR = this.addDoor('model.flat.closet_door', 0.6, [0.62, 0, -7.6], Math.PI, 1, night ? 78 : 0, false);

    // window glow: the light itself in the glass (sodium round the curtains at night, grey at dawn)
    this.windowGlow = this.own(createGlowMaterial(night ? '#ff9a48' : '#c8d2d8', night ? 0.08 : 0.32, false, 'flat'));
    const q: { w: number; h: number; pos: Vec3Tuple; ry: number }[] = night
      ? [
          // a sliver where the curtains do not meet, and the gap above the rail
          { w: 0.08, h: 1.0, pos: [0.52, 1.45, 2.9], ry: Math.PI },
          { w: 0.08, h: 1.0, pos: [-1.88, 1.45, 2.9], ry: Math.PI },
        ]
      : [
          { w: 1.0, h: 1.15, pos: [0.5, 1.475, 3.1], ry: Math.PI },
          { w: 1.0, h: 1.15, pos: [-1.9, 1.475, 3.1], ry: Math.PI },
          { w: 0.98, h: 1.06, pos: [-1.7, 1.425, -6.1], ry: Math.PI / 2 },
        ];
    this.decals(this.windowGlow, q);
  }

  /**
   * A door on its hinge. `closed`: the yaw of the shut slab (it runs from the hinge along
   * (cos, 0, -sin)); `sign`: the way it opens; `deg`: how far open it starts. With
   * `collide` its slab gets a collider that follows it (setDoor).
   */
  protected addDoor(asset: string, width: number, hinge: Vec3Tuple, closed: number, sign: number, deg: number, collide: boolean): Door {
    const pivot = new THREE.Group();
    pivot.position.set(...hinge);
    const model = this.ctx.assets.getModel(asset);
    // the slab spans local x -w/2..w/2 with its hinge at -w/2; the kit models face -Y in Blender (+Z here)
    model.position.set(width / 2, 0, 0);
    pivot.add(model);
    this.scene.add(pivot);
    let collider: BoxCollider | null = null;
    if (collide) collider = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), name: asset });
    const d: Door = { pivot, model, width, closed, sign, collider, deg, tween: null };
    this.setDoor(d, deg);
    return d;
  }

  protected setDoor(d: Door, deg: number): void {
    d.deg = deg;
    const yaw = d.closed + d.sign * THREE.MathUtils.degToRad(deg);
    d.pivot.rotation.y = yaw;
    const c = d.collider;
    if (c) {
      const cx = d.pivot.position.x + Math.cos(yaw) * d.width * 0.5;
      const cz = d.pivot.position.z - Math.sin(yaw) * d.width * 0.5;
      c.min.set(cx - d.width / 2 + 0.03, 0, cz - 0.025);
      c.max.set(cx + d.width / 2 - 0.03, 2.03, cz + 0.025);
      c.rotY = yaw;
    }
  }

  /** Swing a door to `deg` over `dur` s (eased in and out), on game time. */
  protected swingDoor(d: Door, deg: number, dur: number): void {
    if (dur <= 0) {
      d.tween = null;
      this.setDoor(d, deg);
      return;
    }
    d.tween = { from: d.deg, to: deg, t: 0, dur };
  }

  // ------------------------------------------------------------------ candles

  /** A candle stub (SM_CandleStub squashed to `h`) with its flame, halo and (lit) a pool decal. */
  protected candle(id: string, lit: boolean, pool?: { w: number; h: number; pos: Vec3Tuple }): void {
    const c = CANDLES[id];
    const k = c.h / 0.1;
    const parts = this.placeProp('model.fixture.candle', c.pos, { rotY: (Object.keys(this.candles).length * 137) % 360, scale: [1, k, 1], collide: false });
    const wick = parts.sockets.get('Flame') ?? new THREE.Vector3(c.pos[0], c.pos[1] + c.h, c.pos[2]);
    if (!this.flameMat) {
      this.flameMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb848', noSnap: true }));
      this.candleHaloMat = this.own(createGlowMaterial('#ffb050', 0.5, false, 'halo'));
      this.candlePoolMat = this.own(createGlowMaterial('#ffa040', 0.36, false));
    }
    const g = new THREE.BoxGeometry(0.02, 0.045, 0.02).toNonIndexed();
    g.translate(0, 0.026, 0);
    const core = new THREE.BoxGeometry(0.009, 0.018, 0.009).toNonIndexed();
    core.translate(0, 0.012, 0);
    const geo = mergeGeometries([g, core], false)!;
    g.dispose();
    core.dispose();
    const flame = new THREE.Mesh(geo, this.flameMat);
    flame.position.copy(wick);
    flame.visible = lit;
    this.scene.add(flame);
    const tip = wick.clone().setY(wick.y + 0.03);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.24), this.candleHaloMat!);
    halo.renderOrder = 4;
    halo.visible = lit;
    this.scene.add(halo);
    this.halos.push({ mesh: halo, at: tip });
    let pools: THREE.Mesh | null = null;
    if (pool && lit) {
      pools = this.decals(this.candlePoolMat!, [{ w: pool.w, h: pool.h, pos: pool.pos, rx: -Math.PI / 2 }]);
      pools.renderOrder = 2;
      pools.matrixAutoUpdate = true;
    }
    this.candles[id] = { wick, flame, halo, pools, phase: Object.keys(this.candles).length * 2.3 + 0.7, lit };
  }

  /** Snuff a candle (the flame, halo and pool go; its baked light stays: the prelight is the wax-warm room). */
  protected snuff(id: string): void {
    const c = this.candles[id];
    if (!c) return;
    c.lit = false;
    c.flame.visible = false;
    c.halo.visible = false;
    if (c.pools) c.pools.visible = false;
  }

  /**
   * Quads (a PlaneGeometry facing +z, turned by rx / ry) merged into one additive mesh;
   * `c` scales a quad's brightness through the vertex colour.
   */
  protected decals(mat: THREE.Material, quads: { w: number; h: number; pos: Vec3Tuple; rx?: number; ry?: number; c?: number }[]): THREE.Mesh {
    const geos: THREE.BufferGeometry[] = [];
    for (const q of quads) {
      const g = new THREE.PlaneGeometry(q.w, q.h);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(q.rx ?? 0, q.ry ?? 0, 0, 'YXZ')));
      g.translate(...q.pos);
      const n = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(q.c ?? 1), 3));
      geos.push(g);
    }
    (mat as THREE.MeshLambertMaterial).vertexColors = true;
    const geo = mergeGeometries(geos, false)!;
    for (const g of geos) g.dispose();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.scene.add(mesh);
    return mesh;
  }

  /** A camera-facing halo sprite at `at` (a live reference). */
  protected halo(mat: THREE.MeshLambertMaterial, w: number, h: number, at: THREE.Vector3): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.renderOrder = 4;
    this.scene.add(mesh);
    this.halos.push({ mesh, at });
    return mesh;
  }

  // ------------------------------------------------------------------ screens and cast

  /**
   * Give a mesh the live static (its own material, so this scene can kill or bend it
   * without touching the asset cache): its UVs are moved onto `rect` of the shared static
   * texture on a geometry of its own. `gain` scales the brightness (material userData.staticGain).
   */
  protected liveScreen(mesh: THREE.Mesh, rect: [number, number, number, number], gain = 1, tint = '#ffffff'): THREE.MeshLambertMaterial {
    const geo = this.ownGeometry(mesh, mesh.geometry.clone());
    remapUVs(geo, rect);
    const m = this.own(createStaticMaterial(tint, gain, rect));
    mesh.material = m;
    return m;
  }

  /** A character with its takes (cross-faded), speaking as `speaker` (lip flap on its jaw). */
  protected addCast(asset: string, pos: Vec3Tuple, rotYDeg: number, take: string | null, speaker?: string, seed = 0): { obj: THREE.Object3D; takes: Takes } {
    const obj = this.addModel(asset, pos, rotYDeg);
    const takes = new Takes(obj);
    if (take && takes.has(take)) takes.play(take, 0, seed * 1.7);
    this.takes.push(takes);
    if (speaker) this.speakers.set(speaker, { obj, seed });
    return { obj, takes };
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.time = 0;
    // line id -> speaker, for the lip flap
    this.lineSpeaker.clear();
    for (const seq of Object.values(ctx.data.dialogue.sequences)) {
      if (seq.scene !== this.id) continue;
      for (const l of seq.lines) if (l.speaker) this.lineSpeaker.set(l.id, l.speaker);
    }
    this.offLine = ctx.events.on('dialogue:line', (e) => {
      const sp = this.lineSpeaker.get(e.id);
      const who = sp ? this.speakers.get(sp) : undefined;
      if (this.talking && this.talking !== who) talk(this.talking.obj, 0);
      this.talking = who ?? null;
      this.talkT = 0;
    });
    this.offLineEnd = ctx.events.on('dialogue:lineEnd', () => {
      if (this.talking) talk(this.talking.obj, 0);
      this.talking = null;
    });
  }

  exit(ctx: GameContext): void {
    this.offLine?.();
    this.offLineEnd?.();
    this.offLine = this.offLineEnd = null;
    this.talking = null;
    super.exit(ctx);
  }

  updateAnimations(dt: number): void {
    super.updateAnimations(dt);
    for (let i = 0; i < this.takes.length; i++) this.takes[i].update(dt);
    if (this.talking) {
      this.talkT += dt;
      talk(this.talking.obj, lipFlap(this.talkT, this.talking.seed));
    }
  }

  /** Doors, candles, halos: call from update(). */
  protected updateSet(dt: number, ctx: GameContext): void {
    this.time += dt;
    const t = this.time;
    for (const k in this.doors) {
      const d = this.doors[k];
      const tw = d.tween;
      if (!tw) continue;
      tw.t += dt;
      const u = Math.min(1, tw.t / tw.dur);
      const e = u * u * (3 - 2 * u);
      this.setDoor(d, tw.from + (tw.to - tw.from) * e);
      if (u >= 1) d.tween = null;
    }
    const calm = ctx.settings.get('reduceFlashing');
    if (this.flameMat) {
      const gut = 0.86 + (calm ? 0.25 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + (calm ? 0 : 0.06 * Math.sin(t * 23.1)));
      this.flameMat.emissiveIntensity = 0.9 + 1.5 * (gut - 0.86);
      this.candleHaloMat!.opacity = 0.5 * (0.75 + 1.5 * (gut - 0.86));
      this.candlePoolMat!.opacity = 0.36 * gut;
      const sway = calm ? 0.0015 : 0.005;
      for (const id in this.candles) {
        const cd = this.candles[id];
        if (!cd.lit) continue;
        const ph = cd.phase;
        const lx = sway * (Math.sin(t * 1.3 + ph) * 0.6 + Math.sin(t * 3.1 + ph * 2) * 0.3 + (calm ? 0 : Math.sin(t * 8.7 + ph) * 0.15));
        const lz = sway * (Math.sin(t * 1.1 + ph * 3) * 0.5 + (calm ? 0 : Math.sin(t * 5.3 + ph) * 0.25));
        const stretch = 1 + (calm ? 0.03 : 0.14) * Math.sin(t * (calm ? 1.7 : 6.1) + ph) * Math.sin(t * (calm ? 0.9 : 2.3) + ph * 2);
        cd.flame.position.set(cd.wick.x + lx * 0.5, cd.wick.y, cd.wick.z + lz * 0.5);
        cd.flame.rotation.set(lz * 18, 0, -lx * 18);
        cd.flame.scale.set(1, stretch, 1);
        if (cd.pools) cd.pools.position.set(lx * 4, 0, lz * 4);
      }
    }
    // halos face the camera, pulled a little toward it so the wall behind never cuts them
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldQuaternion(_q);
    for (let i = 0; i < this.halos.length; i++) {
      const h = this.halos[i];
      if (!h.mesh.visible) continue;
      _to.subVectors(_eye, h.at);
      const d = _to.length();
      if (d < 1e-3) continue;
      _to.multiplyScalar(1 / d);
      h.mesh.position.copy(h.at).addScaledVector(_to, Math.min(0.12, d * 0.5));
      h.mesh.quaternion.copy(_q);
    }
  }

  /** The shared static's brightness now (0.82..1.07): pulse a screen's light with it. */
  protected flicker(): number {
    return staticFlicker();
  }

  dispose(): void {
    for (const t of this.takes) t.dispose();
    this.takes = [];
    super.dispose();
    for (const m of this.ownMats) m.dispose();
    this.ownMats = [];
  }
}

/** Move a geometry's UVs (whatever their range) onto `rect` (u0, v0, u1, v1). */
export function remapUVs(geo: THREE.BufferGeometry, rect: [number, number, number, number]): void {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv) return;
  let u0 = Infinity;
  let v0 = Infinity;
  let u1 = -Infinity;
  let v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i));
    u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i));
    v1 = Math.max(v1, uv.getY(i));
  }
  const du = u1 - u0 || 1;
  const dv = v1 - v0 || 1;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, rect[0] + ((uv.getX(i) - u0) / du) * (rect[2] - rect[0]), rect[1] + ((uv.getY(i) - v0) / dv) * (rect[3] - rect[1]));
  }
  uv.needsUpdate = true;
}
