import * as THREE from 'three';
import { markYaw, type BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial, createStaticMaterial } from '../assets/placeholderModels';
import { bakePropMesh } from '../core/props';
import type { BakeEmitterDef, BakeModelDef, GlowDef } from '../data/schema';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bakeEmitters, glowMaterialFor, glowQuadGeometry, glowQuads } from '../rendering/lighting';

/**
 * Leah's apartment: the hero set of Act 1 (1.1 by morning; 1.5-1.8 by night; 2.4/2.5).
 *
 * One builder shared by every scene set here, so the room is the same room each time:
 * the kit is art/props/build_apartment.py (SM_Apt_*, assets.json `model.apt.*`), placed
 * by ApartmentSet.build() in the room frame the kit documents (x east, y up, -z north;
 * room x -3..3, z -2.4..2.4, ceiling 2.55; the window in the north wall, the front door
 * and the bathroom door in the south wall; the street 8 m down, the tenement opposite
 * across it). Static pieces are baked and batched (BaseScene.placeProp) with the light
 * of the time of day (`ApartmentLight`, ApartmentSet.prelight); the pieces a scene moves
 * are separate models: the front door (opens), its two thumb turns and the chain (the
 * lock check), the photo (straightened on the way out), the suit on its hook (taken),
 * the two blankets (the wake-up), the flat TV's picture (broadcast cards, OSD, ticker). The moving
 * pieces carry the same baked light, baked at rest (ApartmentSet.bakeMoving): the door and
 * its locks by the landing's light under it and the daylight thrown across the room, the
 * suit by its own standby glow and the charger's LED; no fifth real light.
 *
 * Morning light (the room used to be one even green-grey under a strong ambient):
 * the scene's ambient is a starved floor (scenes.json 1_1 environment.ambient 0.2) and the
 * room is lit by what is in it: the low sun through the blind (sets.json light `window`, a
 * spot from outside onto the boards and the couch's end; the glow `blinds` draws its bars on
 * the floor, the seat and the north arm, cut where the couch stands in the way), the TV's
 * cold flicker (`tv`, the scene flickers it and its pool), the hood light left on over the
 * hob (`hood`, the kitchen end's warm pool, glow `hood`); the bounce in prelight starves in
 * the corners and low along the walls. The walls are papered per wall and room
 * (T_ApartmentWalls_D: the living room's faded stripe, damp and mould under the window, the
 * ghost of a picture over the TV, an older trellis paper in the kitchen, a water mark on the
 * ceiling over the kitchen end).
 *
 * Where the moving pieces go is data: the scene's marks (scenes.json, `apt_door`, `apt_lock_upper`,
 * `apt_lock_lower`, `apt_chain`, `apt_photo`, `apt_tv_screen`, `apt_couch`, `apt_suit`: APT_MARKS),
 * read by ApartmentSet through `anchor()`; the scene's interactables sit on the same marks (`at`)
 * and its positioned sounds (the TV's hum and drone, the fridge) are its scenes.json `sounds`. Every
 * scene that builds this set carries those marks (1.1 now; 1.5-1.8 and 2.4/2.5 copy them).
 *
 * Unreal: one level (`L_Apartment`). The static meshes are sets.json `apartment` (DT_SetPlacements,
 * one row per placement, metres here, cm there); the moving pieces are Blueprint actors on the
 * DT_Marks rows above (BP_AptFrontDoor with its lock components, BP_AptTV with the broadcast
 * material's card index, OSD and ticker as material params, BP_AptSuit on its charger).
 * Lights: four movable lights per time of day (window, TV, desk lamp, hood: DT_Lights), the baked
 * fake light below (DT_BakeEmitters) as the Lightmass bake's stand-in.
 */

export type V3 = [number, number, number];
export type ApartmentLight = 'morning' | 'night' | 'dawn';

/**
 * The moving pieces' anchors: scene marks (scenes.json `marks`, DT_Marks), room frame, metres.
 * The hook, the window and the fridge are static placements (sets.json apartment).
 */
export const APT_MARKS = {
  door: 'apt_door',
  lockUpper: 'apt_lock_upper',
  lockLower: 'apt_lock_lower',
  chain: 'apt_chain',
  photo: 'apt_photo',
  tvScreen: 'apt_tv_screen',
  couch: 'apt_couch',
  suit: 'apt_suit',
} as const;
export type AptAnchor = keyof typeof APT_MARKS;

/** A mark of the scene that builds the set (position and addModel yaw in degrees). Missing: one warning, the origin. */
export function aptAnchor(host: BaseScene, key: AptAnchor): { pos: V3; yaw: number } {
  const name = APT_MARKS[key];
  const m = host.def.marks?.[name];
  if (!m) {
    if (!warnedMarks.has(name)) {
      warnedMarks.add(name);
      console.warn(`[apartment] scene "${host.id}" has no mark "${name}" (scenes.json marks)`);
    }
    return { pos: [0, 0, 0], yaw: 0 };
  }
  return { pos: m.pos as V3, yaw: markYaw(m) };
}
const warnedMarks = new Set<string>();

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const _inv = new THREE.Matrix4();

/**
 * The apartment's baked light for a time of day, all data (sets.json apartment `bakeModel.<mode>`,
 * DT_BakeModels / DT_BakeVolumes, and `bake.<mode>`, DT_BakeEmitters): the room's bounce model,
 * the volumes that replace it (the street outside, the landing behind the south wall), the brass
 * glint's source, and the emitters added on top. Resolve once per scene (apartmentBake).
 */
export interface AptBake {
  mode: ApartmentLight;
  emitters: readonly BakeEmitterDef[];
  model: BakeModelDef | null;
}

/** The apartment's baked light for a time of day (none of it if absent: one warning). */
export function apartmentBake(ctx: GameContext, mode: ApartmentLight): AptBake {
  const set = ctx.data.sets?.sets.apartment;
  const model = set?.bakeModel?.[mode] ?? null;
  if (!model && !warnedMarks.has(`bakeModel.${mode}`)) {
    warnedMarks.add(`bakeModel.${mode}`);
    console.warn(`[apartment] sets.json apartment has no bakeModel.${mode}: the room bakes from its emitters only`);
  }
  return { mode, emitters: set?.bake?.[mode] ?? [], model };
}

/**
 * The baked light at a vertex (BaseScene.prelight), from the model (schema BakeModelDef):
 *  - a volume holding the point (first match; open box) replaces the room's light: `flat` is
 *    its colour times its face factor [up, side, down]; `bulb` is its base plus a bare bulb's
 *    wrapped Lambert falloff (the landing behind the door lit by its own bulb only);
 *  - else the room's bounce: more up high (`height`), toward the window's -z wall (`window`),
 *    starved within `corner` m of the walls and low along them (the room used to be
 *    one even green-grey; the light is the sources' and the shadow between them the room's),
 *    by the face (`faces`: ceilings catch the bounce, floors less); then the emitters (the
 *    window, the TV, the desk lamp, the hood, the landing under the door, the suit's standby
 *    glow, the charger's LED).
 * The shape of the corner starve (0.4 floor, the 0.55/0.45 blend of the two walls' distances)
 * is the falloff's form, kept here.
 */
export function apartmentLight(bake: AptBake, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  const m = bake.model;
  if (!m) return bakeEmitters(bake.emitters, x, y, z, nx, ny, nz, out.set(0, 0, 0));
  const vols = m.volumes;
  if (vols) {
    for (let i = 0; i < vols.length; i++) {
      const v = vols[i];
      const a = v.min;
      const b = v.max;
      if (!(x > a[0] && x < b[0] && y > a[1] && y < b[1] && z > a[2] && z < b[2])) continue;
      const c = v.color;
      if (v.mode === 'flat') {
        const f = v.faces!;
        const k = ny > 0.5 ? f[0] : ny < -0.5 ? f[2] : f[1];
        return out.set(c[0] * k, c[1] * k, c[2] * k);
      }
      const p = v.pos!;
      const dx = p[0] - x;
      const dy = p[1] - y;
      const dz = p[2] - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const wrap = v.wrap!;
      const lam = d < 1e-3 ? 1 : Math.max(0, ((dx * nx + dy * ny + dz * nz) / d + wrap) / (1 + wrap));
      const w = Math.pow(clamp01(1 - d / v.radius!), v.pow!) * lam;
      const o = v.base!;
      return out.set(o[0] + c[0] * w, o[1] + c[1] * w, o[2] + c[2] * w);
    }
  }
  const r0 = m.room.min;
  const r1 = m.room.max;
  const hi = clamp01((y - r0[1]) / (r1[1] - r0[1]));
  const win = m.window[0] + m.window[1] * clamp01((r1[2] - z) / (r1[2] - r0[2]));
  const ex = clamp01(Math.min(x - r0[0], r1[0] - x) / m.corner);
  const ez = clamp01(Math.min(z - r0[2], r1[2] - z) / m.corner);
  const corner = 0.4 + 0.6 * Math.min(1, ex + ez) * (0.55 + 0.45 * Math.max(ex, ez));
  const f = m.faces;
  const b = m.bounce * (m.height[0] + m.height[1] * hi) * win * corner * (ny < -0.5 ? f[2] : ny > 0.5 ? f[0] : f[1]);
  const c = m.bounceColor;
  out.set(c[0] * b, c[1] * b, c[2] * b);
  bakeEmitters(bake.emitters, x, y, z, nx, ny, nz, out);
  return out;
}

/**
 * The door's brass (deadbolt, knob, chain and track, the thumb turns): the room's light plus
 * a glint, a highlight on the faces turned toward the model's `glint` (the window by day, the
 * TV by night: data) and a little warm lift from the landing's light under the door, so the
 * three locks read as worn metal at 320 x 240. The glint is held to about two to three times
 * the leaf's own light (BRASS_GLINT, a steep lobe: only faces squarely toward the source catch
 * it): brass reflects the room, it never outshines it (at 0.8 the plates read as flat
 * emissive yellow, the brightest thing in the room). BRASS_GLINT and the lobe are the metal's
 * response (a material constant, not a placement). Unreal: a metallic material (M_AptBrass,
 * roughness ~0.45) under the level's lights does this for real.
 */
const BRASS_GLINT = 0.2;
export function brassLight(bake: AptBake, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  apartmentLight(bake, x, y, z, nx, ny, nz, out);
  const g = bake.model?.glint;
  let w = 0;
  let gr = 0;
  let gg = 0;
  let gb = 0;
  if (g) {
    const dx = g.pos[0] - x;
    const dy = g.pos[1] - y;
    const dz = g.pos[2] - z;
    const inv = 1 / Math.max(1e-3, Math.sqrt(dx * dx + dy * dy + dz * dz));
    const lam = Math.max(0, (dx * nx + dy * ny + dz * nz) * inv);
    const l2 = lam * lam;
    w = l2 * l2 * lam;
    gr = g.color[0];
    gg = g.color[1];
    gb = g.color[2];
  }
  // faces that look down at the boards the landing's light paints
  const up = Math.max(0, -ny) * 0.5 + 0.1;
  out.x = out.x * 1.15 + gr * w * BRASS_GLINT + 0.05 * up;
  out.y = out.y * 1.15 + gg * w * BRASS_GLINT + 0.035 * up;
  out.z = out.z * 1.15 + gb * w * BRASS_GLINT + 0.015 * up;
  return out;
}

/** The photo's print behind its glass: the daylight on the wall by the door, so its faces read. */
export function printLight(bake: AptBake, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  apartmentLight(bake, x, y, z, nx, ny, nz, out);
  const k = bake.mode === 'morning' ? 1 : 0.5;
  return out.set(out.x * 1.2 + 0.1 * k, out.y * 1.2 + 0.09 * k, out.z * 1.2 + 0.07 * k);
}

/** The TV's picture: broadcast cards (T_HalcyonBroadcast_D), 128 x 96 px each. */
export const TV_CARDS = { ident: [0, 0], count: [128, 0], unity: [0, 96], anchor: [128, 96] } as const;
export type TvCard = keyof typeof TV_CARDS;

const DUST = 44;
/** A mote fades out this close to the eye (m: from here to 0.5 m nearer). */
const DUST_NEAR_FADE = 0.9;
/** A mote's half size per metre of distance: at the player's 65 degree view, about 2.5 px of a 1080-row picture across at most (it was 1.5 px of 240 until Phase 8). */
const DUST_MAX_HALF = 0.0014;
const _dustEye = new THREE.Vector3();

/** 1 inside `inner`, easing to 0 at `outer` (smoothstep, no allocation). */
function shaft(d: number, inner: number, outer: number): number {
  const k = clamp01((outer - d) / (outer - inner));
  return k * k * (3 - 2 * k);
}

/**
 * The built set: the moving pieces and the materials a scene drives. Everything here is
 * the scene's (disposed with it through BaseScene and `dispose()`).
 */
export class ApartmentSet {
  door!: THREE.Object3D;
  /** The door's rest yaw (radians, its mark's): the scene swings it from here. */
  doorYaw = Math.PI;
  thumbUpper!: THREE.Object3D;
  thumbLower!: THREE.Object3D;
  chain!: THREE.Object3D;
  photo!: THREE.Object3D;
  suit!: THREE.Object3D;
  blanketLegs!: THREE.Object3D;
  blanketRumpled!: THREE.Object3D;
  /** The TV's screen (emissive, its map's offset picks the card). */
  tvMat!: THREE.MeshLambertMaterial;
  tvTex!: THREE.Texture;
  /** OSD quads over the screen: MUTE and POWER LOCKED (additive). */
  osdMute!: THREE.Mesh;
  osdPower!: THREE.Mesh;
  tickerTex!: THREE.Texture;
  tvGlow!: THREE.MeshLambertMaterial;
  /** The TV pool's opacity at rest (its glow's `opacity`): the scene's flicker scales it. */
  tvGlowBase = 0;
  /** Every decal glow of this time of day by id with its rest opacity (a scene dims the street lamp's halo with the lamp). */
  readonly glows = new Map<string, { mat: THREE.MeshLambertMaterial; base: number }>();
  windowLight!: THREE.PointLight;
  tvLight!: THREE.PointLight;
  /** The TV light's intensity at rest (sets.json apartment `lights` tv): the scene's flicker scales it. */
  tvBase = 1;
  lampLight!: THREE.SpotLight;
  hoodLight!: THREE.PointLight;
  /**
   * Night pieces a scene drives (1.5 / 1.6): the street lamp's sodium lantern (the `lamp` emit
   * slot, sets.json apartment streetlamp row; its emissiveIntensity is the scene's to dip, 1 at
   * rest) and the hung suit's standby screen (a static material: BaseScene.screenGain only).
   */
  streetLampMat!: THREE.MeshLambertMaterial;
  suitScreen!: THREE.MeshLambertMaterial;
  /** The window's glass (a film over the street; 1.7 eases it from night to dawn: GLASS). */
  glassMat!: THREE.MeshLambertMaterial;
  /** The glass by time of day: its emissive film and opacity. */
  static readonly GLASS: Record<ApartmentLight, { emissive: string; opacity: number }> = {
    morning: { emissive: '#a4acae', opacity: 0.13 },
    night: { emissive: '#1c2830', opacity: 0.35 },
    dawn: { emissive: '#7a8088', opacity: 0.4 },
  };
  readonly sockets = new Map<string, THREE.Vector3>();
  /** The window's glazing in world space (its `emit_glass` meshes' bounds; empty until build()): what she can see the street through. */
  readonly windowGlass = new THREE.Box3();
  /** The floor lamp's shade in world space (its `emit_shade` bounds; empty until build()): it hides what stands behind it (1.7's hook-in-view test). */
  readonly lampShade = new THREE.Box3();
  /** A static row (its asset) the scene places itself as a moving piece (1.7's stool); set before build(). */
  leaveOut: string | null = null;
  private ownMats: THREE.Material[] = [];
  private ownTex: THREE.Texture[] = [];
  private dust!: THREE.Mesh;
  private dustPos!: Float32Array;
  private dustSeed = new Float32Array(DUST * 4);
  private ownGeos: THREE.BufferGeometry[] = [];

  constructor(
    private readonly host: BaseScene,
    private readonly ctx: GameContext,
    readonly mode: ApartmentLight,
  ) {}

  private bakeData: AptBake | null = null;
  /** The baked light of this time of day (sets.json apartment `bakeModel.<mode>` and `bake.<mode>`), resolved once. */
  get bake(): AptBake {
    return (this.bakeData ??= apartmentBake(this.ctx, this.mode));
  }

  /** Every asset id the set uses (a scene lists them in its `assets`). */
  static readonly ASSETS = [
    'model.apt.floor', 'model.apt.walls', 'model.apt.ceiling', 'model.apt.hallway', 'model.apt.facade', 'model.apt.street',
    'model.apt.couch', 'model.apt.blanket_legs', 'model.apt.blanket_rumpled', 'model.apt.coffee_table', 'model.apt.table_clutter',
    'model.apt.rug', 'model.apt.tv_cabinet', 'model.apt.tv', 'model.apt.workbench', 'model.apt.desk_lamp', 'model.apt.stool',
    'model.apt.kitchenette', 'model.apt.fridge', 'model.apt.window', 'model.apt.radiator', 'model.apt.front_door',
    'model.apt.lock_thumb', 'model.apt.door_chain', 'model.apt.door_frame', 'model.apt.bathroom_door', 'model.apt.fuse_box', 'model.apt.suit_hook',
    'model.apt.hung_suit', 'model.apt.photo', 'model.apt.console_table', 'model.apt.mail_pile', 'model.apt.bookshelf',
    'model.apt.ceiling_light', 'model.apt.calendar', 'model.peterhome.floor_lamp', 'model.fixture.streetlamp', 'tex.tv.halcyon', 'tex.window.states',
    // the street three floors down (sets.json apartment rows tagged street)
    'model.city.car_sedan', 'model.city.car_sedan_b', 'model.city.trash_can', 'model.city.bin_bags', 'model.city.hydrant',
    'model.city.decal_puddle_a', 'model.city.decal_puddle_b',
  ];

  private mat<T extends THREE.Material>(m: T): T {
    this.ownMats.push(m);
    return m;
  }

  private model(id: string, pos: V3, rotY = 0, collide = false): THREE.Object3D {
    const m = this.host.addModel(id, pos, rotY, { collide });
    return m;
  }

  /** Place the whole room, the street and the lights. Call from the scene's load(). */
  build(): void {
    const day = this.mode === 'morning';
    // ---- the static set (sets.json apartment): the shell in room space, the street and the
    // tenement opposite (three blocks; fog takes the ends), the living end (couch facing the TV
    // across the rug), the repair corner (bench, stool, the lamp left on all night), the window
    // (glass a grey film over the street, blinds half down), the kitchen end, the south wall
    // (doors, the hook, the mail). The scene's materials go to the rows' emit slots.
    const lampMat = this.mat(createPS1Material({ color: '#000000', emissive: day ? '#4a4038' : '#ffb460' }));
    this.streetLampMat = lampMat as THREE.MeshLambertMaterial;
    // the TV's screen: the broadcast atlas, its own copy of the texture (the card is its offset)
    this.tvTex = this.ctx.assets.getTexture('tex.tv.halcyon').clone();
    this.tvTex.flipY = false;
    this.tvTex.needsUpdate = true;
    this.ownTex.push(this.tvTex);
    this.tvMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true }));
    this.tvMat.emissiveMap = this.tvTex;
    this.tvMat.emissiveIntensity = day ? 0.92 : 1;
    const bulbMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffcf8a', noSnap: true }));
    // the glass: by day a thin grey film (13 %) over the street, so the tenement opposite reads through it with
    // its brick, sashes and shops (at 30 % it washed the view into a pale card)
    // at dawn a cold grey film (the overcast sky in the wet glass, ~#7a8088 where it is thickest), by night a dark one
    const g = ApartmentSet.GLASS[this.mode];
    const glass = this.mat(createPS1Material({ color: '#000000', emissive: g.emissive, transparent: true, opacity: g.opacity }));
    this.glassMat = glass as THREE.MeshLambertMaterial;
    glass.emissiveMap = this.ctx.assets.getTexture('tex.tv.halcyon'); // set so placeProp leaves it; cleared below
    const hoodMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffe0b0', noSnap: true }));
    const ledMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ff5030', noSnap: true }));
    // the floor lamp's shade: off by day (the parchment's own dull colour), lit at night, still on at dawn
    const shadeMat = this.mat(createPS1Material({ color: '#000000', emissive: day ? '#3c342a' : this.mode === 'dawn' ? '#a08050' : '#d8a468', noSnap: true }));
    this.host.placeSet('apartment', {
      filter: this.leaveOut ? (p) => p.asset !== this.leaveOut : undefined,
      emit: { lamp: lampMat, tv: this.tvMat, bulb: bulbMat, glass, hood: hoodMat, led: ledMat, shade: shadeMat },
      each: (p, parts) => {
        for (const [k, v] of parts.sockets) this.sockets.set(`${p.asset}:${k}`, v);
        if (p.asset === 'model.apt.window') for (const g of parts.emits) this.windowGlass.expandByObject(g);
        if (p.asset === 'model.peterhome.floor_lamp') for (const g of parts.emits) this.lampShade.expandByObject(g);
      },
    });
    glass.emissiveMap = null;
    glass.depthWrite = false;
    glass.needsUpdate = true;

    // ---- the moving pieces, each on its mark (APT_MARKS)
    const at = (k: AptAnchor, id: string, collide = false): THREE.Object3D => {
      const a = aptAnchor(this.host, k);
      return this.model(id, a.pos, a.yaw, collide);
    };
    this.door = at('door', 'model.apt.front_door', true);
    this.doorYaw = THREE.MathUtils.degToRad(aptAnchor(this.host, 'door').yaw);
    this.thumbUpper = at('lockUpper', 'model.apt.lock_thumb');
    this.thumbLower = at('lockLower', 'model.apt.lock_thumb');
    this.door.updateMatrixWorld(true);
    this.door.attach(this.thumbUpper);
    this.door.attach(this.thumbLower);
    // the chain's anchor is on the frame, the knob seated in the leaf's track (mirrored: the kit's chain runs +X)
    this.chain = at('chain', 'model.apt.door_chain');
    this.chain.scale.set(-1, 1, 1);
    this.photo = at('photo', 'model.apt.photo');
    this.suit = at('suit', 'model.apt.hung_suit');
    // on its charger the suit's chest screen idles: faint static in the dark by the door
    const standby = this.mat(createStaticMaterial('#b8c4bc', day ? 0.3 : 0.45));
    this.suitScreen = standby;
    this.suit.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen')) (o as THREE.Mesh).material = standby;
    });
    this.blanketLegs = at('couch', 'model.apt.blanket_legs');
    this.blanketRumpled = at('couch', 'model.apt.blanket_rumpled');
    this.blanketRumpled.visible = false;
    // the moving pieces carry the room's baked light like the static ones (bake at rest)
    for (const o of [this.door, this.chain, this.photo, this.suit, this.blanketLegs, this.blanketRumpled]) this.bakeMoving(o);

    this.buildScreenOverlays();
    this.buildLights();
    this.buildDecals();
    this.buildDust();
  }

  /**
   * Bake the room's light (apartmentLight, this time of day) into a moving piece at its
   * rest pose, the way placeProp bakes the static ones, so the door, its locks, the chain,
   * the photo and the suit sit in the same light as the wall they hang on (the landing's
   * light up the door, the suit's standby glow, the charger LED). Each mesh gets a baked
   * copy of its geometry back in its own space and a set-owned material (the cached
   * model's material is never touched). `emit_` parts keep theirs. Unreal: these actors
   * are movable, lit by the level's lights and the Lightmass volume.
   */
  private bakeMoving(root: THREE.Object3D): void {
    root.updateMatrixWorld(true);
    const em = this.bake;
    const light = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 =>
      apartmentLight(em, x, y, z, nx, ny, nz, out);
    const brass = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 =>
      brassLight(em, x, y, z, nx, ny, nz, out);
    const print = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 =>
      printLight(em, x, y, z, nx, ny, nz, out);
    const mats = new Map<THREE.Material, THREE.Material>();
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (o as THREE.SkinnedMesh).isSkinnedMesh || o.name.startsWith('emit_') || Array.isArray(mesh.material)) return;
      const src = mesh.material as THREE.MeshLambertMaterial;
      // the door's hardware, the thumb turns and the chain are on the props atlas (the glTF
      // texture's name survives the PS1 conversion): polished brass, they catch the light; the
      // photo's print (T_AptPhoto_D) sits behind glass in the daylight
      const tex = src.map?.name ?? '';
      const fn = tex === 'T_AptPhoto_D' ? print : root !== this.photo && tex === 'T_ApartmentProps_D' ? brass : light;
      const geo = bakePropMesh(mesh, fn);
      geo.applyMatrix4(_inv.copy(mesh.matrixWorld).invert());
      this.ownGeos.push(geo);
      mesh.geometry = geo;
      mesh.userData.shared = true; // freed by dispose() here, not by the scene's traversal
      let m = mats.get(src);
      if (!m) {
        m = this.mat(createPS1Material({ map: src.map, vertexColors: true, baked: true, side: src.side }));
        mats.set(src, m);
      }
      mesh.material = m;
    });
  }

  /**
   * POWER LOCKED / MUTE and the crawl, laid on the TV's glass (facing +X). The two OSD boxes
   * are bands across the picture's whole width (0.4 x 0.15 m of a 0.42 x 0.315 screen, atlas
   * 128 x 48 each, 17-20 px type) drawn opaque over the card (the old additive
   * 8 px strips were a 2-3 pixel smear at 320 x 240 from where she presses the button; now a
   * capital is ~8 screen pixels tall from the prompt's 1.15 m). Unreal: OSD layers of
   * MI_TVBroadcast (a lerp to the OSD box, its alpha a material parameter).
   */
  private buildScreenOverlays(): void {
    const [sx, sy, sz] = aptAnchor(this.host, 'tvScreen').pos;
    const osd = (u0: number, v0: number, u1: number, v1: number, w: number, h: number, y: number, tex: THREE.Texture, opacity = 1, additive = true): THREE.Mesh => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      // PlaneGeometry corners: (0,1) (1,1) (0,0) (1,0) in u,v; the atlas is read top-down (flipY false)
      uv.setXY(0, u0 / 256, v0 / 256);
      uv.setXY(1, u1 / 256, v0 / 256);
      uv.setXY(2, u0 / 256, v1 / 256);
      uv.setXY(3, u1 / 256, v1 / 256);
      this.ownGeos.push(g);
      const m = this.mat(createPS1Material({ color: '#000000', emissive: '#ffffff', transparent: true, opacity, noSnap: true }));
      m.emissiveMap = tex;
      m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
      m.depthWrite = false;
      const mesh = new THREE.Mesh(g, m);
      // in front of the glass's bulge (12 mm at its centre), behind the bezel's face
      mesh.position.set(sx + 0.013, y, sz);
      mesh.rotation.y = Math.PI / 2;
      mesh.renderOrder = 2;
      this.host.scene.add(mesh);
      return mesh;
    };
    // the OSD reads the atlas unshifted (the screen's copy moves with the card)
    const osdTex = this.tvTex.clone();
    osdTex.offset.set(0, 0);
    osdTex.needsUpdate = true;
    this.ownTex.push(osdTex);
    this.osdPower = osd(0, 192, 128, 240, 0.4, 0.15, sy - 0.02, osdTex, 0.94, false);
    this.osdMute = osd(128, 192, 256, 240, 0.4, 0.15, sy - 0.02, osdTex, 0.94, false);
    this.osdMute.visible = this.osdPower.visible = false;
    // the crawl: its own copy of the atlas, repeating in u so the line wraps round
    this.tickerTex = osdTex.clone();
    this.tickerTex.wrapS = THREE.RepeatWrapping;
    this.tickerTex.needsUpdate = true;
    this.ownTex.push(this.tickerTex);
    osd(0, 240, 128, 248, 0.4, 0.024, sy - 0.137, this.tickerTex, 0.9);
  }

  /**
   * The four real lights of the time of day (sets.json apartment `lights`, variant = mode): the
   * window, the TV (its flicker is the scene's), the desk lamp's cone (at the lamp's Light socket)
   * and the hood light (at the kitchenette's Light socket).
   */
  private buildLights(): void {
    const lights = this.host.addLights(this.host.setLights('apartment'), { variant: this.mode, socket: (ref) => this.sockets.get(ref) });
    this.windowLight = lights.get('window') as THREE.PointLight;
    this.tvLight = lights.get('tv') as THREE.PointLight;
    this.tvBase = this.tvLight.intensity;
    this.lampLight = lights.get('lamp') as THREE.SpotLight;
    this.hoodLight = lights.get('hood') as THREE.PointLight;
  }

  /**
   * The light drawn as decals (sets.json apartment `glows` of this time of day, every one of
   * them): each glow is one additive material and one merged mesh of its quads (a quad's `c`
   * its brightness through the vertex colour), so a glow of many bars is still one draw call.
   * By morning: the TV's pool on the rug (the scene flickers it: `tvGlow`), the sun through
   * the blind (`blinds`: the open lower sash a solid patch on the boards, the slats' gaps hard
   * bars on the floor, the seat and the couch's end, offset by the sun's angle and cut where the
   * couch stands in the way; see its note in sets.json), the sky's soft patch under the window,
   * the hood's warm pool in the kitchen, the landing's light under the front door, the desk
   * lamp's pool on the bench. Unreal: decals / unlit additive planes (DT_Glows).
   */
  private buildDecals(): void {
    const glows = this.ctx.data.sets?.sets.apartment?.glows ?? [];
    for (let i = 0; i < glows.length; i++) {
      const g = glows[i];
      if (g.variant !== undefined && g.variant !== this.mode) continue;
      const m = this.buildGlow(g, g.id);
      if (m && g.id === 'tv') {
        this.tvGlow = m;
        this.tvGlowBase = g.opacity;
      }
    }
    this.tvGlow ??= this.mat(createGlowMaterial('#000000', 0, false));
  }

  /**
   * Another time of day's glows by id, built dark (opacity 0) under `<variant>:<id>` in `glows`,
   * for a scene that eases into that light (1.7: the dawn's slat bars and the sky's patch under
   * the window come up with the grey). Load time only.
   */
  addGlows(variant: ApartmentLight, ids: readonly string[]): void {
    const glows = this.ctx.data.sets?.sets.apartment?.glows ?? [];
    for (let i = 0; i < glows.length; i++) {
      const g = glows[i];
      if (g.variant !== variant || !ids.includes(g.id)) continue;
      const m = this.buildGlow(g, `${variant}:${g.id}`);
      if (m) m.opacity = 0;
    }
  }

  /** One glow def as a merged additive decal mesh in the scene, kept in `glows` under `key`. */
  private buildGlow(g: GlowDef, key: string): THREE.MeshLambertMaterial | null {
    const geos: THREE.BufferGeometry[] = [];
    for (const q of glowQuads(g)) geos.push(glowQuadGeometry(g, q));
    if (!geos.length) return null;
    const m = this.mat(glowMaterialFor(g, (id) => this.ctx.assets.getTexture(id)));
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false)!;
    if (geo !== geos[0]) for (const pg of geos) pg.dispose();
    this.ownGeos.push(geo);
    m.vertexColors = true;
    const mesh = new THREE.Mesh(geo, m);
    mesh.name = `glow:${key}`;
    mesh.renderOrder = 1;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.host.scene.add(mesh);
    this.glows.set(key, { mat: m, base: g.opacity });
    return m;
  }

  /**
   * Dust turning in the window light: tiny crossed quads, moved in place each frame, seen only inside the shaft.
   * Only by day and at dawn: at night there is no shaft of sky to hold them (a mote lit by nothing read as a
   * pale square over the street: ART p4r2 #4), so the night set has none.
   */
  private buildDust(): void {
    if (this.mode === 'night') return;
    const pos = new Float32Array(DUST * 8 * 3);
    const idx: number[] = [];
    for (let i = 0; i < DUST; i++) {
      const b = i * 8;
      idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 4, b + 5, b + 6, b + 6, b + 5, b + 7);
      this.dustSeed[i * 4] = Math.random();
      this.dustSeed[i * 4 + 1] = Math.random();
      this.dustSeed[i * 4 + 2] = Math.random();
      this.dustSeed[i * 4 + 3] = 0.002 + Math.random() * 0.0024; // half size (m): a fleck, not a 2 cm square
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.3, 1.4, -1.4), 2.5);
    this.ownGeos.push(g);
    // faint: a mote is a pixel or two of the display, a grey glint in the shaft, never a white speck
    const m = this.mat(createPS1Material({ color: '#000000', emissive: '#a8aca4', transparent: true, opacity: this.mode === 'morning' ? 0.28 : 0.1, noSnap: true, side: THREE.DoubleSide }));
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    this.dust = new THREE.Mesh(g, m);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 3;
    this.dustPos = pos;
    this.host.scene.add(this.dust);
    this.updateDust(0);
  }

  /**
   * Per frame: drift the motes through the shaft of window light (no allocations). Seen from the eye in use
   * (ctx.activeCamera), a mote fades out inside `DUST_NEAR_FADE` m and never draws bigger than `DUST_MAX_HALF` per metre (about 2.5
   * px of a 1080-row picture), so none passes the lens as a pale square.
   */
  updateDust(t: number): void {
    if (!this.dust) return;
    const p = this.dustPos;
    const eye = this.ctx.activeCamera.getWorldPosition(_dustEye);
    for (let i = 0; i < DUST; i++) {
      const a = this.dustSeed[i * 4];
      const b = this.dustSeed[i * 4 + 1];
      const c = this.dustSeed[i * 4 + 2];
      const sz = this.dustSeed[i * 4 + 3];
      // a slow fall and a lazy circling in the shaft (x -1.15..0.55, y 0.5..2.2, z -2.25..-0.7)
      const fall = (c + t * (0.006 + 0.01 * a)) % 1;
      const x = -1.15 + a * 1.7 + Math.sin(t * (0.11 + 0.1 * b) + c * 6.28) * 0.09;
      const y = 2.2 - fall * 1.7 + Math.sin(t * 0.3 + a * 9) * 0.04;
      const z = -2.25 + b * (1.0 + 0.6 * (1 - fall)) + Math.cos(t * (0.09 + 0.08 * a) + b * 6.28) * 0.09;
      // only motes inside the shaft catch the light: the slab of sky falls from the opening
      // (x -1..0.4, z -2.4 at sill height) to its patch on the boards (z -1.55 at the floor);
      // a mote that drifts out of it shrinks away, so none reads as a speck on the dark wall
      const zc = -2.3 + (1.5 - y) * 0.5;
      const lit = shaft(Math.abs(x + 0.3), 0.55, 0.75) * shaft(Math.abs(z - zc), 0.35, 0.6) * shaft(Math.abs(y - 1.2), 0.75, 1.0);
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const s = Math.min(sz * lit, DUST_MAX_HALF * dist) * shaft(DUST_NEAR_FADE - dist, 0, 0.5);
      const o = i * 24;
      // quad 1 (in x-y) and quad 2 (in z-y)
      p[o] = x - s; p[o + 1] = y + s; p[o + 2] = z;
      p[o + 3] = x + s; p[o + 4] = y + s; p[o + 5] = z;
      p[o + 6] = x - s; p[o + 7] = y - s; p[o + 8] = z;
      p[o + 9] = x + s; p[o + 10] = y - s; p[o + 11] = z;
      p[o + 12] = x; p[o + 13] = y + s; p[o + 14] = z - s;
      p[o + 15] = x; p[o + 16] = y + s; p[o + 17] = z + s;
      p[o + 18] = x; p[o + 19] = y - s; p[o + 20] = z - s;
      p[o + 21] = x; p[o + 22] = y - s; p[o + 23] = z + s;
    }
    (this.dust.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Show a broadcast card on the TV. */
  setCard(card: TvCard): void {
    const [x, y] = TV_CARDS[card];
    this.tvTex.offset.set(x / 256, y / 256);
  }

  dispose(): void {
    for (const m of this.ownMats) m.dispose();
    for (const t of this.ownTex) t.dispose();
    for (const g of this.ownGeos) g.dispose();
    this.ownMats = [];
    this.ownTex = [];
    this.ownGeos = [];
  }
}
