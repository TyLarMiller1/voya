import * as THREE from 'three';
import type { BaseScene, PropParts } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial, createStaticMaterial } from '../assets/placeholderModels';
import { bakePropMesh } from '../core/props';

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
 * the two blankets (the wake-up), the CRT's picture (broadcast cards, OSD, ticker). The moving
 * pieces carry the same baked light, baked at rest (ApartmentSet.bakeMoving): the door and
 * its locks by the landing's light under it and the daylight thrown across the room, the
 * suit by its own standby glow and the charger's LED; no fifth real light.
 *
 * Unreal: one level (`L_Apartment`) with the static meshes at these transforms (metres
 * here, cm there; tools/export-unreal does not carry them: the transforms are this file),
 * the moving pieces as Blueprint actors (BP_AptFrontDoor with its lock components,
 * BP_AptTV with the broadcast material's card index, OSD and ticker as material params).
 * Lights: four movable lights per time of day (window, TV, desk lamp, hood), the baked
 * fake light below as the Lightmass bake's stand-in.
 */

export type V3 = [number, number, number];
export type ApartmentLight = 'morning' | 'night';

/** Where things are (room frame, metres): scenes and their data share these. */
export const APT = {
  door: { hinge: [2.09, 0, 2.44] as V3, width: 0.88 },
  lockUpper: [1.3, 1.42, 2.393] as V3,
  lockLower: [1.3, 1.05, 2.397] as V3,
  chainAnchor: [1.14, 1.62, 2.376] as V3,
  photoNail: [0.6, 1.62, 2.395] as V3,
  tvScreen: [-2.526, 0.782, -0.1] as V3,
  couch: [-0.65, 0, -0.1] as V3,
  hook: [2.55, 0, 2.4] as V3,
  suit: [2.55, 1.79, 2.32] as V3,
  window: [-0.3, 0.85, -2.475] as V3,
  fridge: [2.69, 0, -2.08] as V3,
} as const;

interface Emitter {
  p: V3;
  radius: number;
  col: V3;
  wrap: number;
  dir?: V3;
  pow?: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const _inv = new THREE.Matrix4();

/** Fake light baked into the static pieces, by time of day. */
const EMITTERS: Record<ApartmentLight, Emitter[]> = {
  morning: [
    // the window: flat grey daylight into the room, strongest on what faces it
    { p: [-0.3, 1.5, -2.5], radius: 5.6, col: [0.34, 0.38, 0.41], wrap: 0.55, dir: [0, 0, 1], pow: 1.5 },
    // the sill and the boards under the window catch the sky
    { p: [-0.3, 0.3, -1.9], radius: 1.7, col: [0.2, 0.22, 0.24], wrap: 0.3, pow: 1.6 },
    // the TV's cold spill over the rug, the table and the couch's front
    { p: [-2.4, 0.8, -0.1], radius: 2.8, col: [0.16, 0.28, 0.5], wrap: 0.3, dir: [1, 0, 0], pow: 1.4 },
    // the desk lamp left on all night: a small warm pool on the bench and the pegboard
    { p: [-2.62, 1.12, -2.2], radius: 1.25, col: [1.1, 0.62, 0.26], wrap: 0.2, pow: 1.8 },
    // the hood light over the hob
    { p: [2.55, 1.5, -1.05], radius: 1.3, col: [0.7, 0.5, 0.26], wrap: 0.2, dir: [0, -1, 0], pow: 1.6 },
    // the landing's bulb leaking under the front door: a thin warm line on the boards...
    { p: [1.65, 0.0, 2.43], radius: 0.55, col: [0.55, 0.36, 0.15], wrap: 0, pow: 2 },
    // ...thrown up the inside of the leaf and onto the locks off the boards it lights
    { p: [1.65, 0.03, 2.12], radius: 1.75, col: [0.62, 0.42, 0.2], wrap: 0.55, pow: 1.3 },
    // the daylight that crosses the room lands grey on the south wall, the door and the suit
    { p: [-0.3, 1.7, -2.5], radius: 7.8, col: [0.17, 0.19, 0.2], wrap: 0.4, dir: [0, 0, 1], pow: 0.9 },
    // the suit's standby screen: a breath of cold static light on its straps, the wall round it, the door's edge
    { p: [2.55, 1.41, 2.1], radius: 1.15, col: [0.2, 0.24, 0.24], wrap: 0.35, pow: 1.6 },
    // the charger's red LED low on the wall: the outlet, the cable, a smear on the boards
    { p: [2.45, 0.34, 2.32], radius: 0.6, col: [0.5, 0.1, 0.05], wrap: 0.2, pow: 2 },
  ],
  night: [
    { p: [-0.3, 1.5, -2.5], radius: 4.5, col: [0.05, 0.08, 0.1], wrap: 0.6, dir: [0, 0, 1], pow: 1.3 },
    { p: [-2.4, 0.8, -0.1], radius: 3.2, col: [0.22, 0.36, 0.62], wrap: 0.3, dir: [1, 0, 0], pow: 1.3 },
    { p: [-2.62, 1.12, -2.2], radius: 1.6, col: [1.4, 0.8, 0.32], wrap: 0.2, pow: 1.7 },
    { p: [1.65, 0.0, 2.43], radius: 0.6, col: [0.7, 0.45, 0.18], wrap: 0, pow: 2 },
    { p: [1.65, 0.03, 2.12], radius: 1.75, col: [0.6, 0.38, 0.16], wrap: 0.55, pow: 1.4 },
    { p: [2.55, 1.41, 2.1], radius: 1.3, col: [0.26, 0.3, 0.3], wrap: 0.35, pow: 1.5 },
    { p: [2.45, 0.34, 2.32], radius: 0.7, col: [0.6, 0.12, 0.06], wrap: 0.2, pow: 2 },
  ],
};

/** The landing's bare bulb (only the hallway's own faces, behind the south wall). */
const HALL_BULB: V3 = [1.6, 2.3, 3.25];

/**
 * The baked light at a vertex (BaseScene.prelight): bounce, the emitters of the time of
 * day, the street outside by daylight (or sodium by night), the landing behind the door.
 */
export function apartmentLight(mode: ApartmentLight, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  const day = mode === 'morning';
  // outside: the street and the tenement opposite, three storeys down and 15 m off
  if (z < -2.62 || y < -0.4) {
    const k = day ? 1 : 0.12;
    const up = ny > 0.5 ? 1.05 : ny < -0.5 ? 0.45 : 0.82;
    return out.set(0.62 * k * up, 0.66 * k * up, 0.7 * k * up);
  }
  // the landing behind the south wall: its own bulb only
  if (z > 2.5) {
    const dx = HALL_BULB[0] - x;
    const dy = HALL_BULB[1] - y;
    const dz = HALL_BULB[2] - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const lam = d < 1e-3 ? 1 : Math.max(0, ((dx * nx + dy * ny + dz * nz) / d + 0.4) / 1.4);
    const w = Math.pow(clamp01(1 - d / 4.2), 1.5) * lam;
    return out.set(0.05 + 0.85 * w, 0.045 + 0.58 * w, 0.035 + 0.25 * w);
  }
  // cold bounce everywhere in the room, more up high and toward the window
  const hi = clamp01(y / 2.6);
  const win = day ? 0.6 + 0.4 * clamp01((-z + 2.4) / 4.8) : 0.5;
  const b = (day ? 1 : 0.35) * (0.45 + 0.55 * hi) * win * (ny < -0.5 ? 1.15 : ny > 0.5 ? 0.6 : 1);
  out.set(0.05 * b, 0.058 * b, 0.066 * b);
  for (const E of EMITTERS[mode]) {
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

/** Where the brass looks for its highlight: the window's daylight (morning), the TV's glow (night). */
const GLINT: Record<ApartmentLight, { p: V3; col: V3 }> = {
  morning: { p: [-0.3, 1.6, -2.5], col: [0.95, 0.74, 0.4] },
  night: { p: [-2.4, 0.9, -0.1], col: [0.34, 0.4, 0.5] },
};

/**
 * The door's brass (deadbolt, knob, chain and track, the thumb turns): the room's light plus
 * a glint, a tight highlight on every face turned toward the brightest thing in the room
 * (the window by day, the TV by night) and a warm lift from the landing's light under the
 * door, so the three locks read as polished metal at 320 x 240. Unreal: a metallic material
 * (M_AptBrass) under the level's lights does this for real.
 */
export function brassLight(mode: ApartmentLight, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  apartmentLight(mode, x, y, z, nx, ny, nz, out);
  const g = GLINT[mode];
  const dx = g.p[0] - x;
  const dy = g.p[1] - y;
  const dz = g.p[2] - z;
  const inv = 1 / Math.max(1e-3, Math.sqrt(dx * dx + dy * dy + dz * dz));
  const lam = Math.max(0, (dx * nx + dy * ny + dz * nz) * inv);
  const w = lam * lam * lam;
  // faces that look down at the boards the landing's light paints
  const up = Math.max(0, -ny) * 0.5 + 0.18;
  out.x = out.x * 1.25 + g.col[0] * w * 0.8 + 0.18 * up;
  out.y = out.y * 1.25 + g.col[1] * w * 0.8 + 0.12 * up;
  out.z = out.z * 1.25 + g.col[2] * w * 0.8 + 0.05 * up;
  return out;
}

/** The photo's print behind its glass: the daylight on the wall by the door, so its faces read. */
export function printLight(mode: ApartmentLight, x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  apartmentLight(mode, x, y, z, nx, ny, nz, out);
  const k = mode === 'morning' ? 1 : 0.5;
  return out.set(out.x * 1.2 + 0.1 * k, out.y * 1.2 + 0.09 * k, out.z * 1.2 + 0.07 * k);
}

/** The CRT's picture: broadcast cards (T_HalcyonBroadcast_D), 128 x 96 px each. */
export const TV_CARDS = { ident: [0, 0], count: [128, 0], unity: [0, 96], anchor: [128, 96] } as const;
export type TvCard = keyof typeof TV_CARDS;

const DUST = 44;

/**
 * The built set: the moving pieces and the materials a scene drives. Everything here is
 * the scene's (disposed with it through BaseScene and `dispose()`).
 */
export class ApartmentSet {
  door!: THREE.Object3D;
  thumbUpper!: THREE.Object3D;
  thumbLower!: THREE.Object3D;
  chain!: THREE.Object3D;
  photo!: THREE.Object3D;
  suit!: THREE.Object3D;
  blanketLegs!: THREE.Object3D;
  blanketRumpled!: THREE.Object3D;
  /** The CRT's screen (emissive, its map's offset picks the card). */
  tvMat!: THREE.MeshLambertMaterial;
  tvTex!: THREE.Texture;
  /** OSD quads over the screen: MUTE and POWER LOCKED (additive). */
  osdMute!: THREE.Mesh;
  osdPower!: THREE.Mesh;
  tickerTex!: THREE.Texture;
  tvGlow!: THREE.MeshLambertMaterial;
  windowLight!: THREE.PointLight;
  tvLight!: THREE.PointLight;
  lampLight!: THREE.SpotLight;
  hoodLight!: THREE.PointLight;
  readonly sockets = new Map<string, THREE.Vector3>();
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

  /** Every asset id the set uses (a scene lists them in its `assets`). */
  static readonly ASSETS = [
    'model.apt.floor', 'model.apt.walls', 'model.apt.ceiling', 'model.apt.hallway', 'model.apt.facade', 'model.apt.street',
    'model.apt.couch', 'model.apt.blanket_legs', 'model.apt.blanket_rumpled', 'model.apt.coffee_table', 'model.apt.table_clutter',
    'model.apt.rug', 'model.apt.tv_cabinet', 'model.apt.crt', 'model.apt.workbench', 'model.apt.desk_lamp', 'model.apt.stool',
    'model.apt.kitchenette', 'model.apt.fridge', 'model.apt.window', 'model.apt.radiator', 'model.apt.front_door',
    'model.apt.lock_thumb', 'model.apt.door_chain', 'model.apt.door_frame', 'model.apt.bathroom_door', 'model.apt.suit_hook',
    'model.apt.hung_suit', 'model.apt.photo', 'model.apt.console_table', 'model.apt.mail_pile', 'model.apt.bookshelf',
    'model.apt.ceiling_light', 'model.apt.calendar', 'model.fixture.streetlamp', 'tex.tv.halcyon',
  ];

  private mat<T extends THREE.Material>(m: T): T {
    this.ownMats.push(m);
    return m;
  }

  private prop(id: string, pos: V3, rotY = 0, o: { soft?: boolean; collide?: boolean; scale?: V3; emit?: THREE.MeshLambertMaterial; wood?: boolean } = {}): PropParts {
    const parts = this.host.placeProp(id, pos, { rotY, soft: o.soft, collide: o.collide, scale: o.scale, emitMaterial: o.emit, surface: o.wood ? 'wood' : undefined });
    for (const [k, v] of parts.sockets) this.sockets.set(`${id}:${k}`, v);
    return parts;
  }

  private model(id: string, pos: V3, rotY = 0, collide = false): THREE.Object3D {
    const m = this.host.addModel(id, pos, rotY, { collide });
    return m;
  }

  /** Place the whole room, the street and the lights. Call from the scene's load(). */
  build(): void {
    const day = this.mode === 'morning';
    // ---- shell (room space, placed at the origin)
    this.prop('model.apt.floor', [0, 0, 0], 0, { wood: true });
    this.prop('model.apt.walls', [0, 0, 0]);
    this.prop('model.apt.ceiling', [0, 0, 0]);
    this.prop('model.apt.hallway', [0, 0, 0]);
    // ---- outside: three blocks of street and the tenement opposite (fog takes the ends)
    for (const x of [-18, 0, 18]) {
      this.prop('model.apt.street', [x, -8, -10.05], 0, { collide: false });
      this.prop('model.apt.facade', [x, -8, -17.55], 0, { collide: false, scale: x === 0 ? undefined : [1, 0.86, 1] });
    }
    const lampMat = this.mat(createPS1Material({ color: '#000000', emissive: day ? '#4a4038' : '#ffb460' }));
    this.prop('model.fixture.streetlamp', [1.5, -7.85, -16.6], 0, { collide: false, emit: lampMat });
    // ---- the living end (west): couch facing the TV across the rug
    this.prop('model.apt.rug', [-1.85, 0, -0.1], 90, { collide: false });
    this.prop('model.apt.couch', APT.couch as V3, -90, { soft: true });
    this.prop('model.apt.coffee_table', [-2.0, 0, -0.1], 90);
    this.prop('model.apt.table_clutter', [-2.0, 0.42, -0.1], 90, { collide: false });
    this.prop('model.apt.tv_cabinet', [-2.79, 0, -0.1], 90);
    // the CRT's screen: the broadcast atlas, its own copy of the texture (the card is its offset)
    this.tvTex = this.ctx.assets.getTexture('tex.tv.halcyon').clone();
    this.tvTex.flipY = false;
    this.tvTex.needsUpdate = true;
    this.ownTex.push(this.tvTex);
    this.tvMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true }));
    this.tvMat.emissiveMap = this.tvTex;
    this.tvMat.emissiveIntensity = day ? 0.92 : 1;
    this.prop('model.apt.crt', [-2.76, 0.5, -0.1], 90, { emit: this.tvMat });
    this.prop('model.apt.bookshelf', [-2.85, 0, 1.4], 90);
    // the repair corner (north-west): bench, stool, the lamp left on all night
    this.prop('model.apt.workbench', [-2.25, 0, -2.1], 0);
    const bulbMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffcf8a', noSnap: true }));
    this.prop('model.apt.desk_lamp', [-2.8, 0.76, -2.2], 0, { collide: false, emit: bulbMat });
    this.prop('model.apt.stool', [-2.0, 0, -1.5], 23);
    // the window: glass a grey film over the street, blinds half down
    const glass = this.mat(createPS1Material({ color: '#000000', emissive: day ? '#8c989e' : '#1c2830', transparent: true, opacity: day ? 0.2 : 0.35 }));
    glass.emissiveMap = this.ctx.assets.getTexture('tex.tv.halcyon'); // set so placeProp leaves it; cleared below
    this.prop('model.apt.window', APT.window as V3, 0, { emit: glass });
    glass.emissiveMap = null;
    glass.depthWrite = false;
    glass.needsUpdate = true;
    this.prop('model.apt.radiator', [-0.3, 0, -2.29], 0);
    // the kitchen end (east)
    const hoodMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffe0b0', noSnap: true }));
    this.prop('model.apt.kitchenette', [2.7, 0, -1.05], -90, { emit: hoodMat });
    this.prop('model.apt.fridge', APT.fridge as V3, -90);
    this.prop('model.apt.calendar', [2.995, 1.45, 0.25], -90, { collide: false });
    // the south wall: front door, bathroom door, the hook, the photo, the mail
    this.prop('model.apt.door_frame', [1.65, 0, 2.4], 180, { collide: false });
    this.prop('model.apt.door_frame', [-2.0, 0, 2.4], 180, { collide: false });
    this.prop('model.apt.bathroom_door', [-2.0, 0, 2.47], 180);
    const ledMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ff5030', noSnap: true }));
    this.prop('model.apt.suit_hook', APT.hook as V3, 180, { emit: ledMat });
    this.prop('model.apt.console_table', [0.55, 0, 2.27], 180);
    this.prop('model.apt.mail_pile', [1.6, 0, 2.05], 20, { collide: false });
    this.prop('model.apt.ceiling_light', [0.2, 2.55, 0], 0, { collide: false });

    // ---- the moving pieces
    this.door = this.model('model.apt.front_door', APT.door.hinge as V3, 180, true);
    this.thumbUpper = this.model('model.apt.lock_thumb', APT.lockUpper as V3, 180);
    this.thumbLower = this.model('model.apt.lock_thumb', APT.lockLower as V3, 180);
    this.door.updateMatrixWorld(true);
    this.door.attach(this.thumbUpper);
    this.door.attach(this.thumbLower);
    // the chain's anchor is on the frame, the knob seated in the leaf's track (mirrored: the kit's chain runs +X)
    this.chain = this.model('model.apt.door_chain', APT.chainAnchor as V3, 180);
    this.chain.scale.set(-1, 1, 1);
    this.photo = this.model('model.apt.photo', APT.photoNail as V3, 180);
    this.suit = this.model('model.apt.hung_suit', APT.suit as V3, 180);
    // on its charger the suit's chest screen idles: faint static in the dark by the door
    const standby = this.mat(createStaticMaterial('#b8c4bc', day ? 0.3 : 0.45));
    this.suit.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen')) (o as THREE.Mesh).material = standby;
    });
    this.blanketLegs = this.model('model.apt.blanket_legs', APT.couch as V3, -90);
    this.blanketRumpled = this.model('model.apt.blanket_rumpled', APT.couch as V3, -90);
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
    const mode = this.mode;
    const light = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 =>
      apartmentLight(mode, x, y, z, nx, ny, nz, out);
    const brass = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 =>
      brassLight(mode, x, y, z, nx, ny, nz, out);
    const print = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 =>
      printLight(mode, x, y, z, nx, ny, nz, out);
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

  /** MUTE / POWER LOCKED and the crawl, laid on the CRT's glass (facing +X). */
  private buildScreenOverlays(): void {
    const [sx, sy, sz] = APT.tvScreen;
    const osd = (u0: number, v0: number, u1: number, v1: number, w: number, h: number, y: number, tex: THREE.Texture, opacity = 1): THREE.Mesh => {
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
      m.blending = THREE.AdditiveBlending;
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
    this.osdMute = osd(0, 192, 96, 208, 0.27, 0.045, sy + 0.095, osdTex);
    this.osdPower = osd(0, 208, 128, 224, 0.33, 0.041, sy + 0.01, osdTex);
    this.osdMute.visible = this.osdPower.visible = false;
    // the crawl: its own copy of the atlas, repeating in u so the line wraps round
    this.tickerTex = osdTex.clone();
    this.tickerTex.wrapS = THREE.RepeatWrapping;
    this.tickerTex.needsUpdate = true;
    this.ownTex.push(this.tickerTex);
    osd(0, 240, 128, 248, 0.4, 0.024, sy - 0.137, this.tickerTex, 0.9);
  }

  private buildLights(): void {
    const day = this.mode === 'morning';
    // 1. the window: flat grey sky from outside the glass (the wall it sits in stays a silhouette)
    this.windowLight = this.host.addPointLight([-0.3, 1.75, -2.72], day ? '#b4c0c6' : '#3a5664', day ? 20 : 4, 5.8);
    // 2. the TV: cold, flickering with the picture
    this.tvLight = this.host.addPointLight([-2.25, 0.85, -0.1], '#7aa8e8', day ? 2.6 : 4.5, 3.4);
    // 3. the desk lamp: a warm cone onto the bench
    const lampAt = this.sockets.get('model.apt.desk_lamp:Light') ?? new THREE.Vector3(-2.62, 1.12, -2.2);
    this.lampLight = new THREE.SpotLight('#ffb36a', day ? 3.2 : 5, 2.6, 0.9, 0.6, 1.6);
    this.lampLight.position.copy(lampAt);
    this.lampLight.target.position.set(lampAt.x + 0.2, 0.76, lampAt.z + 0.1);
    this.host.scene.add(this.lampLight, this.lampLight.target);
    // 4. the hood light over the hob
    const hoodAt = this.sockets.get('model.apt.kitchenette:Light') ?? new THREE.Vector3(2.55, 1.55, -1.05);
    this.hoodLight = this.host.addPointLight([hoodAt.x, hoodAt.y - 0.05, hoodAt.z], '#ffd29a', 1.6, 2.2);
  }

  private glow(color: string, opacity: number, w: number, d: number, pos: V3, falloff: 'radial' | 'flat' = 'radial', rotY = 0): THREE.MeshLambertMaterial {
    const m = this.mat(createGlowMaterial(color, opacity, false, falloff));
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    this.ownGeos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...pos);
    mesh.rotation.y = rotY;
    mesh.renderOrder = 1;
    this.host.scene.add(mesh);
    return m;
  }

  private buildDecals(): void {
    const day = this.mode === 'morning';
    // the TV's pool on the rug and boards
    this.tvGlow = this.glow('#6f9fdc', day ? 0.16 : 0.26, 1.6, 1.4, [-2.0, 0.012, -0.1]);
    // the window's patch of sky on the floor, cut by the sash bars into a soft slab
    if (day) this.glow('#a8b4ba', 0.12, 1.5, 1.4, [-0.3, 0.008, -1.55], 'flat');
    // the landing's light under the front door: a thin soft line on the boards (the bake carries the rest)
    this.glow('#d89850', day ? 0.07 : 0.12, 0.8, 0.12, [1.65, 0.006, 2.37]);
    // the desk lamp's pool on the bench top
    this.glow('#ffb060', day ? 0.18 : 0.28, 0.7, 0.5, [-2.55, 0.772, -2.15]);
  }

  /** Dust turning in the window light: tiny crossed quads, moved in place each frame. */
  private buildDust(): void {
    const pos = new Float32Array(DUST * 8 * 3);
    const idx: number[] = [];
    for (let i = 0; i < DUST; i++) {
      const b = i * 8;
      idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 4, b + 5, b + 6, b + 6, b + 5, b + 7);
      this.dustSeed[i * 4] = Math.random();
      this.dustSeed[i * 4 + 1] = Math.random();
      this.dustSeed[i * 4 + 2] = Math.random();
      this.dustSeed[i * 4 + 3] = 0.005 + Math.random() * 0.006;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.3, 1.4, -1.4), 2.5);
    this.ownGeos.push(g);
    const m = this.mat(createPS1Material({ color: '#000000', emissive: '#d8dcd2', transparent: true, opacity: this.mode === 'morning' ? 0.3 : 0.1, noSnap: true, side: THREE.DoubleSide }));
    m.blending = THREE.AdditiveBlending;
    m.depthWrite = false;
    this.dust = new THREE.Mesh(g, m);
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 3;
    this.dustPos = pos;
    this.host.scene.add(this.dust);
    this.updateDust(0);
  }

  /** Per frame: drift the motes through the shaft of window light (no allocations). */
  updateDust(t: number): void {
    const p = this.dustPos;
    for (let i = 0; i < DUST; i++) {
      const a = this.dustSeed[i * 4];
      const b = this.dustSeed[i * 4 + 1];
      const c = this.dustSeed[i * 4 + 2];
      const s = this.dustSeed[i * 4 + 3];
      // a slow fall and a lazy circling in the shaft (x -1.15..0.55, y 0.5..2.2, z -2.25..-0.7)
      const fall = (c + t * (0.006 + 0.01 * a)) % 1;
      const x = -1.15 + a * 1.7 + Math.sin(t * (0.11 + 0.1 * b) + c * 6.28) * 0.09;
      const y = 2.2 - fall * 1.7 + Math.sin(t * 0.3 + a * 9) * 0.04;
      const z = -2.25 + b * (1.0 + 0.6 * (1 - fall)) + Math.cos(t * (0.09 + 0.08 * a) + b * 6.28) * 0.09;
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

  /** Show a broadcast card on the CRT. */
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
