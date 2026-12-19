import * as THREE from 'three';
import { glowDef, glowQuads, poolGain } from '../../rendering/lighting';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene } from '../../core/BaseScene';
import type { GameContext } from '../../core/Game';
import type { BoxCollider } from '../../core/Collision';
import type { Vec3Tuple } from '../../core/types';
import type { BakeEmitterDef, DialogueLine, CandleDef } from '../../data/schema';
import { bakeEmitters } from '../../rendering/lighting';
import { createPS1Material } from '../../rendering/ps1Material';
import { createGlowMaterial, createStaticMaterial, remapUVs, staticFlicker } from '../../assets/placeholderModels';
import { Takes } from './cast';
import { SpeechFlap, talk } from '../../assets/modelAnimation';
import { DialogueSystem } from '../../dialogue/DialogueSystem';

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
 * The baked fill's sources are data (sets.json flat `bake.night` / `bake.dawn`, DT_BakeEmitters);
 * prelight() adds them to its bounce term (rendering/lighting.ts bakeEmitters).
 * Unreal: the shells and props are SM_ meshes placed at the same coordinates (cm, see
 * schema.ts); prelight -> baked lighting (or a lightmass-free vertex-colour bake);
 * the candles -> BP_Candle (point light + flame card + flicker curve); doors ->
 * a BP_Door with its hinge at SOCKET_Hinge, placed at the scene's door_* marks (FLAT_DOORS).
 */

export type AptMode = 'night' | 'dawn';


const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/**
 * The bounce floor (linear RGB at full height, before the set's bake emitters) is data: scenes.json
 * `tuning` fillR / fillG / fillB of the scene (DT_SceneTuning; ENG r10 #5). These are the values they
 * replaced, the fallbacks: the night's bruise blue, near black (P.1); the dawn's warm and low, the
 * windows' grey the only cold (P.2).
 */
const NIGHT_FILL: readonly [number, number, number] = [0.006, 0.009, 0.016];
const DAWN_FILL: readonly [number, number, number] = [0.07, 0.06, 0.05];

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

/** A line spoken with a held-back mouth (FlatScene.softLine). */
interface SoftLine {
  id: string;
  obj: THREE.Object3D;
  soft: number;
  tremor: number;
  seed: number;
  flap: SpeechFlap;
  /** Seconds into the line, or -1 while it is not being spoken. */
  t: number;
}

/**
 * The curtain nailed over the hall arch (SM_Flat_ArchBlanket, P.1's blackout): hung from a pivot
 * at the west jamb so drawing it aside bunches it there (scale x from 1 to ARCH_DRAWN); its soft
 * collider (cloth: never stood on, a brush is fabric) spans what still hangs across the arch.
 */
export interface ArchBlanket {
  pivot: THREE.Group;
  model: THREE.Object3D;
  collider: BoxCollider;
  /** 0 hanging across the arch .. 1 drawn aside to the jamb. */
  drawn: number;
  tween: { from: number; to: number; t: number; dur: number } | null;
}

/** SM_Flat_ArchBlanket's width (m) and how much of it is left across the arch when drawn aside. */
export const ARCH_BLANKET_W = 1.12;
export const ARCH_DRAWN = 0.16;

interface Candle {
  wick: THREE.Vector3;
  flame: THREE.Mesh;
  halo: THREE.Mesh;
  pools: THREE.Mesh | null;
  phase: number;
  lit: boolean;
}

/**
 * The flat's six doors: the scene mark that places each (scenes.json p1 / p2 `marks`, DT_Marks:
 * the shut slab's base centre and yaw), its kit model, the way it swings open (+1 / -1 about +Y),
 * whether it blocks Leah (the leaves of the closet and the front door never stand in her way),
 * and the tuning key (deg) of how far open it stands when the scene starts. Unreal: BP_Door
 * actors at those marks, the swing sign and start angle as instance properties.
 */
const FLAT_DOORS = [
  { id: 'leah', mark: 'door_leah', asset: 'model.flat.door', sign: -1, collide: true, open: 'doorLeahOpen' },
  { id: 'parents', mark: 'door_parents', asset: 'model.flat.door', sign: -1, collide: true, open: 'doorParentsOpen' },
  { id: 'bath', mark: 'door_bath', asset: 'model.flat.door', sign: 1, collide: true, open: 'doorBathOpen' },
  { id: 'front', mark: 'door_front', asset: 'model.flat.front_door', sign: -1, collide: false, open: 'doorFrontOpen' },
  { id: 'closetL', mark: 'door_closet_l', asset: 'model.flat.closet_door', sign: -1, collide: false, open: 'closetLeftOpen' },
  { id: 'closetR', mark: 'door_closet_r', asset: 'model.flat.closet_door_r', sign: 1, collide: false, open: 'closetRightOpen' },
] as const;

const _eye = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _to = new THREE.Vector3();

export abstract class FlatScene extends BaseScene {
  protected doors: Record<string, Door> = {};
  protected candles: Record<string, Candle> = {};
  /** Every lit flame shrinks and dims with this (1 burning, toward 0 crushed: P.1's siege, the dark pressing on them). */
  protected candleDim = 1;
  protected takes: Takes[] = [];
  protected arches: ArchBlanket[] = [];
  protected crtScreen: THREE.MeshLambertMaterial | null = null;
  protected windowGlow: THREE.MeshLambertMaterial | null = null;
  private flameMat: THREE.MeshLambertMaterial | null = null;
  private candleHaloMat: THREE.MeshLambertMaterial | null = null;
  private candlePoolMat: THREE.MeshLambertMaterial | null = null;
  private halos: { mesh: THREE.Mesh; at: THREE.Vector3 }[] = [];
  protected time = 0;
  /** The set's baked fill for this time of day (sets.json flat `bake.night` / `bake.dawn`). */
  private bakeList: readonly BakeEmitterDef[] | null = null;
  private softLines: SoftLine[] = [];
  /** softLine's two listeners are on (BaseScene.on: they go as the scene exits). */
  private softListening = false;

  constructor(
    id: string,
    ctx: GameContext,
    readonly mode: AptMode,
  ) {
    super(id, ctx);
    const f = mode === 'night' ? NIGHT_FILL : DAWN_FILL;
    this.fill = [this.tuningValue('fillR', f[0]), this.tuningValue('fillG', f[1]), this.tuningValue('fillB', f[2])];
  }

  /** The bounce floor (scenes.json tuning fillR / fillG / fillB), read once. */
  private readonly fill: readonly [number, number, number];

  /** Every kit asset id (for a scene's `assets` list). */
  static readonly KIT = [
    'model.flat.shell_living', 'model.flat.shell_hall', 'model.flat.shell_bedroom', 'model.flat.door', 'model.flat.front_door',
    'model.flat.closet_door', 'model.flat.closet_door_r', 'model.flat.bookcase', 'model.flat.sofa', 'model.flat.armchair', 'model.flat.coffee_table',
    'model.flat.dining_table', 'model.flat.dinner', 'model.flat.radio', 'model.flat.kitchen', 'model.flat.fridge', 'model.flat.calendar',
    'model.flat.wall_phone', 'model.flat.photos', 'model.flat.tv_cabinet', 'model.flat.crt', 'model.flat.chest_tv', 'model.flat.rug',
    'model.flat.curtains', 'model.flat.coat_hooks', 'model.flat.drawings', 'model.flat.kid_bed', 'model.flat.kid_desk', 'model.flat.dresser',
    'model.flat.toys', 'model.flat.closet_inside', 'model.flat.kid_wall', 'model.flat.kid_floor', 'model.fixture.candle',
  ] as const;

  // ------------------------------------------------------------------ prelight

  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    const hi = clamp01(y / 2.45);
    // a faint bounce so no wall is a dead field: cold at night, grey at dawn (the hall, between
    // the two light sources, gets the least: a void you walk into)
    const hall = x > -0.55 && x < 0.55 && z < -1 && z > -4.6 ? 0.55 : 1;
    const b = (0.45 + 0.55 * hi) * (ny < -0.5 ? 1.1 : ny > 0.5 ? 0.6 : 1) * hall;
    // (night: low enough that past a candle's ~2 m the room falls to blue-black: the display gamma
    // lifts a linear 0.02 to a mid-dark grey, which read as an evenly lit room)
    // (dawn: a dead, warm-dark room, so the windows' cold grey reads as light falling into it)
    out.set(this.fill[0] * b, this.fill[1] * b, this.fill[2] * b);
    // the candles, the CRT, the street and the moon by night; the windows by dawn (sets.json flat bake)
    bakeEmitters((this.bakeList ??= this.setBake('flat', this.mode)), x, y, z, nx, ny, nz, out);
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
    // the rooms and the furniture (sets.json flat; board floors throughout: wood footsteps): the
    // living room's TV corner on the west wall, dinner at the table, the kitchen run; the hall's
    // coats and Leah's drawings; Leah's room and her things. The set on its cabinet is a night
    // row (live static); by dawn it has been pulled off onto the floor (P.2 places
    // SM_Flat_CRTDead), so the cabinet stands empty
    if (night) this.crtScreen = this.own(createStaticMaterial('#e8f2f8', 1.0, [0, 0.5, 0.5, 1]));
    const placed = this.placeSet('flat', { variant: this.mode, emit: { glass, crt: this.crtScreen ?? undefined } });
    for (const e of placed.get('crt')?.emits ?? []) remapUVs(e.geometry, [0, 0.5, 0.5, 1]);

    // ---- doors on their hinges (scenes.json marks door_*: the shut slab's base centre and yaw;
    // how far each starts open is the scene's tuning door*Open)
    for (let i = 0; i < FLAT_DOORS.length; i++) {
      const d = FLAT_DOORS[i];
      this.doors[d.id] = this.addDoor(d.asset, d.mark, d.sign, this.tuningValue(d.open, 0), d.collide);
    }

    // window glow: the light itself in the glass (sodium round the curtains at night, grey at
    // dawn): sets.json flat glows 'window', by time of day
    const wg = glowDef(this.ctx.data.sets?.sets.flat?.glows, 'window', this.mode);
    this.windowGlow = this.own(createGlowMaterial(wg.color, wg.opacity, false, wg.falloff ?? 'radial'));
    this.decals(this.windowGlow, glowQuads(wg));
  }

  /**
   * A door on its hinge, at scene mark `mark` (the shut slab's base centre and its yaw, as a
   * placed mesh: the slab runs from its hinge along (cos, 0, -sin) of the yaw). The kit's doors
   * hinge on their local -X edge (SOCKET_Hinge), so the width and the hinge come from the model:
   * a re-exported door moves its hinge with it. `sign`: the way it swings open; `deg`: how far
   * open it starts. With `collide` its slab gets a collider that follows it (setDoor).
   */
  protected addDoor(asset: string, mark: string, sign: number, deg: number, collide: boolean): Door {
    const m = this.mark(mark);
    const closed = THREE.MathUtils.degToRad(m.yaw);
    const model = this.ctx.assets.getModel(asset);
    const sock = model.getObjectByName('SOCKET_Hinge');
    const width = sock ? Math.abs(sock.position.x) * 2 : 0.8;
    const pivot = new THREE.Group();
    pivot.position.set(m.pos[0] - Math.cos(closed) * width / 2, m.pos[1], m.pos[2] + Math.sin(closed) * width / 2);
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

  /**
   * Hang the arch curtain at scene mark `mark` (its base centre in the arch opening, yaw as the
   * kit's: 0 faces the living room), `drawn` 0..1. Unreal: BP_ArchBlanket (a skeletal or morph
   * cloth with a Drawn curve) with a blocking volume that shrinks with it.
   */
  protected addArchBlanket(mark: string, drawn: number): ArchBlanket {
    const m = this.mark(mark);
    const yaw = THREE.MathUtils.degToRad(m.yaw);
    const pivot = new THREE.Group();
    // the west end of the cloth, in the mark's frame (it runs along the mark's local +x)
    pivot.position.set(m.pos[0] - Math.cos(yaw) * ARCH_BLANKET_W / 2, m.pos[1], m.pos[2] + Math.sin(yaw) * ARCH_BLANKET_W / 2);
    pivot.rotation.y = yaw;
    const model = this.ctx.assets.getModel('model.flat.arch_blanket');
    model.position.set(ARCH_BLANKET_W / 2, 0, 0);
    pivot.add(model);
    this.scene.add(pivot);
    const collider = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), soft: true, name: 'arch_blanket' });
    const a: ArchBlanket = { pivot, model, collider, drawn, tween: null };
    this.setArch(a, drawn);
    this.arches.push(a);
    return a;
  }

  protected setArch(a: ArchBlanket, drawn: number): void {
    a.drawn = drawn;
    const k = 1 - (1 - ARCH_DRAWN) * drawn;
    a.pivot.scale.set(k, 1, 1);
    const w = ARCH_BLANKET_W * k;
    const yaw = a.pivot.rotation.y;
    const cx = a.pivot.position.x + Math.cos(yaw) * w * 0.5;
    const cz = a.pivot.position.z - Math.sin(yaw) * w * 0.5;
    a.collider.min.set(cx - w / 2, 0, cz - 0.04);
    a.collider.max.set(cx + w / 2, 2.13, cz + 0.04);
    a.collider.rotY = yaw;
  }

  /** Draw the arch curtain to `drawn` over `dur` s (eased), on game time. */
  protected drawArch(a: ArchBlanket, drawn: number, dur: number): void {
    if (dur <= 0) {
      a.tween = null;
      this.setArch(a, drawn);
    } else a.tween = { from: a.drawn, to: drawn, t: 0, dur };
  }

  // ------------------------------------------------------------------ candles

  /** The flat's candle stubs (sets.json flat `candles`: wick base, stub height, a lit one's pool). */
  protected get candleDefs(): Record<string, CandleDef> {
    return this.ctx.data.sets?.sets.flat?.candles ?? {};
  }

  /**
   * A candle stub (SM_CandleStub squashed to `h`) with its flame, halo and, lit, the pool decal
   * its data gives (sets.json flat `candles.<id>`).
   */
  protected candle(id: string, lit: boolean): void {
    const c = this.candleDefs[id];
    if (!c) {
      console.warn(`[flat] no candle "${id}" in sets.json flat candles`);
      return;
    }
    const pool = c.pool ? { w: c.pool.size[0], h: c.pool.size[1], pos: c.pool.pos } : undefined;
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
    // a stub on the floor is in the way: she walks round it, never over a flame (soft: never stood on)
    if (c.pos[1] < 0.05) {
      this.collision.addBox({
        min: new THREE.Vector3(c.pos[0] - 0.05, c.pos[1], c.pos[2] - 0.05),
        max: new THREE.Vector3(c.pos[0] + 0.05, c.pos[1] + c.h + 0.05, c.pos[2] + 0.05),
        soft: true,
        name: `candle:${id}`,
      });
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
   * `c` scales a quad's brightness through the vertex colour; a flat-lying quad (a pool) keeps
   * `POOL_GAIN` of it (lighting.ts poolGain), as the data glows do.
   */
  protected decals(mat: THREE.Material, quads: { w: number; h: number; pos: Vec3Tuple; rx?: number; ry?: number; c?: number }[]): THREE.Mesh {
    const geos: THREE.BufferGeometry[] = [];
    for (const q of quads) {
      const g = new THREE.PlaneGeometry(q.w, q.h);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(q.rx ?? 0, q.ry ?? 0, 0, 'YXZ')));
      g.translate(...q.pos);
      const n = g.getAttribute('position').count;
      // a quad lying flat is a pool the real light draws now: the same share as a data glow keeps
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill((q.c ?? 1) * poolGain(q.rx)), 3));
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

  /** A character with its takes (cross-faded), speaking as `speaker` (lip flap on its jaw). */
  protected addCast(asset: string, pos: Vec3Tuple, rotYDeg: number, take: string | null, speaker?: string, seed = 0): { obj: THREE.Object3D; takes: Takes } {
    const obj = this.addModel(asset, pos, rotYDeg);
    const takes = new Takes(obj);
    if (take && takes.has(take)) takes.play(take, 0, seed * 1.7);
    this.takes.push(takes);
    if (speaker) this.registerSpeaker(speaker, obj, seed);
    return { obj, takes };
  }

  /**
   * Speak line `id` with a held-back mouth: its syllables at `soft` of BaseScene's full lip
   * flap and a small tremor (`tremor`, jaw 0..1) under them, for a line said through tears
   * ("I love you so much"; a child's "I kept it on"): the full flap reads as a grin on those
   * faces. Set over BaseScene's flap each frame while the line plays (allocation-free); call
   * in enter(). Unreal: a per-line jaw-curve scale on the dialogue row (a facial pose asset).
   */
  protected softLine(id: string, obj: THREE.Object3D, soft: number, tremor: number, seed = 0): void {
    this.softLines.push({ id, obj, soft, tremor, seed, flap: new SpeechFlap(), t: -1 });
    if (this.softListening) return;
    this.softListening = true;
    this.on('dialogue:line', ({ id: lineId }) => {
      for (const s of this.softLines) {
        if (s.id !== lineId) continue;
        const line = this.findLine(lineId);
        if (!line) continue;
        s.flap.start(line.text, DialogueSystem.spokenSeconds(line, this.ctx.assets), s.seed);
        s.t = 0;
      }
    });
    this.on('dialogue:lineEnd', ({ id: lineId }) => {
      for (const s of this.softLines) {
        if (s.id !== lineId || s.t < 0) continue;
        s.t = -1;
        talk(s.obj, 0);
      }
    });
  }

  private findLine(id: string): DialogueLine | undefined {
    for (const seq of Object.values(this.ctx.data.dialogue.sequences)) {
      const l = seq.lines.find((x) => x.id === id);
      if (l) return l;
    }
    return undefined;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.time = 0;
  }

  exit(ctx: GameContext): void {
    this.softListening = false;
    for (const s of this.softLines) s.t = -1;
    this.softLines = [];
    super.exit(ctx);
  }

  updateAnimations(dt: number): void {
    for (let i = 0; i < this.takes.length; i++) this.takes[i].update(dt);
    // after the takes: BaseScene's lip flap sets the jaw over them
    super.updateAnimations(dt);
    // then the held-back mouths (softLine) over the flap
    for (let i = 0; i < this.softLines.length; i++) {
      const s = this.softLines[i];
      if (s.t < 0) continue;
      s.t += dt;
      const tr = s.tremor * (0.55 + 0.45 * Math.sin(s.t * 13.7) * Math.sin(s.t * 3.1 + 0.6));
      talk(s.obj, s.flap.sample(s.t) * s.soft + tr);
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
    for (let i = 0; i < this.arches.length; i++) {
      const a = this.arches[i];
      const tw = a.tween;
      if (!tw) continue;
      tw.t += dt;
      const u = Math.min(1, tw.t / tw.dur);
      this.setArch(a, tw.from + (tw.to - tw.from) * (u * u * (3 - 2 * u)));
      if (u >= 1) a.tween = null;
    }
    const calm = ctx.settings.get('reduceFlashing');
    if (this.flameMat) {
      const gut = 0.86 + (calm ? 0.25 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + (calm ? 0 : 0.06 * Math.sin(t * 23.1)));
      const dim = this.candleDim;
      this.flameMat.emissiveIntensity = (0.9 + 1.5 * (gut - 0.86)) * dim;
      this.candleHaloMat!.opacity = 0.5 * (0.75 + 1.5 * (gut - 0.86)) * dim;
      this.candlePoolMat!.opacity = 0.36 * gut * dim;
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
        cd.flame.scale.set(0.6 + 0.4 * dim, stretch * (0.35 + 0.65 * dim), 0.6 + 0.4 * dim);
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
  }
}
