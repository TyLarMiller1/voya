import * as THREE from 'three';
import { BaseScene, type PlacePropOptions } from '../core/BaseScene';
import type { BoxCollider } from '../core/Collision';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { threatGain } from '../audio/threatCurve';
import { createPS1Material } from '../rendering/ps1Material';
import { setFigureGlow } from '../assets/placeholderModels';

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
 * placeProp and batched one draw call per texture per 12 m cell (GROUP_CELL);
 * a cell whose footprint is past the fog's end is hidden, and so is a citizen.
 *
 * Route: barriers that read as the city's own (jersey barriers and a site
 * hoarding south of her door, crowd barriers and road works west on Main, the
 * same east past Okoye's, chain-link across the alleys and the vacant lot)
 * keep the walk linear; every one is a visible mesh with its own UCX collider.
 *
 * Memory spots (scenes.json triggers `1_1b_spot_*` emit `1_1b.spot` with
 * `{ id, sequence, look, reach, cone }` on entry and `1_1b.spot_exit` on exit):
 * while Leah is inside a zone, its line plays once she comes within `reach` m
 * of `look` (horizontal; 0 = never) or looks at it (view-cone dot > `cone`, a
 * clear line of sight). Never forced: walk past without looking and it stays
 * unsaid. One at a time; each plays once per visit to the scene.
 *
 * The still figure: hidden until Leah reaches the corner (`1_1b.figure_arm`),
 * then it is simply there, across Main Street, facing her corner, the moment
 * she is not looking at its mark. It never moves: no idle, no head turn, no
 * step. The first time she sees it the birds stop (and stay stopped). Its
 * static is the eaters' curve (threatGain) with occlusion, the step dip and
 * the screen's glow as she nears it. Once she is past it and not looking, it
 * is gone; the sidewalk where it stood is empty when she glances back.
 *
 * Citizens: two walk a footway on a straight line (procedural stiff gait from
 * their rest pose, allocation-free), one walks toward Leah on Main and stops
 * dead, facing her, while she is in its way; one stands at the bus stop on its
 * idle. Each carries a soft static loop (no threat curve) and a soft moving
 * collider. At its path's end a walker stands, then goes back to its start
 * once nobody is looking.
 *
 * Sound: a too-quiet day city. Wind and wires, traffic that never arrives, a
 * PA far off now and then, bird chirps over the roofs until the figure is seen,
 * the street door shutting behind her at the start, the shop bell (the door
 * interactable's `sound`). Footsteps on wet concrete; puddles are water.
 *
 * End: the door (`1_1b_okoye_door`, emits `1_1b.enter_shop`) locks input, holds
 * a beat on the bell, then requestScene(nextInOrder ?? 'end').
 *
 * Unreal: the placement tables are a level layout (SM_ actors on the same
 * transforms, cm, X-forward per tools/export-unreal); groups map to level
 * streaming / HLOD cells; the spots are trigger volumes plus a look check in
 * the level blueprint; the walkers are AI with a spline path.
 */

type V3 = [number, number, number];
type Place = [id: string, x: number, y: number, z: number, rot: number, opts?: PlacePropOptions];

/** Footway top. */
const PY = 0.15;
/** Cells farther than this from Leah (XZ, to their footprint) are hidden: past the fog's far end (scenes.json 46 m). */
const CULL_DIST = 47;
const THREAT_OWNER = '1_1b.figure';
const STATIC_OWNER = '1_1b.figure';
/** Where the still figure stands (north footway, across from the Laundry). */
const FIG_MARK: V3 = [19.0, PY, -51.4];
/** It faces Leah's corner. */
const FIG_YAW = -56;
/** Past this x (Leah's), with the figure out of view, it is gone. */
const FIG_GONE_X = 26.5;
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
const LOCK_OWNER = 'scene:1_1b';

const _v = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3(1, 0, 0);
const _box = new THREE.Box3();

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0: number, e1: number, x: number) => {
  const k = clamp01((x - e0) / (e1 - e0));
  return k * k * (3 - 2 * k);
};

interface Spot {
  id: string;
  sequence: string;
  look: V3;
  reach: number;
  cone: number;
}

interface Group {
  meshes: THREE.Mesh[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface Walker {
  obj: THREE.Object3D;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  len: number;
  s: number;
  speed: number;
  phase: number;
  /** 0 walking, 1 standing at the end, 2 stopped for Leah. */
  mode: number;
  standT: number;
  yields: boolean;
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
/** Rotation sign about each bone's local X that swings a leg forward (checked on the figure rig). */
const GAIT_SIGN = -1;

export default class WalkToWork extends BaseScene {
  readonly assets = [
    'model.city.tenement_a', 'model.city.tenement_b', 'model.city.shopfront_pawn', 'model.city.shopfront_laundry', 'model.city.shopfront_shuttered',
    'model.city.corner_store', 'model.city.okoye_repair', 'model.city.pavement_4', 'model.city.pavement_4_drain', 'model.city.kerb_corner',
    'model.city.road_4', 'model.city.road_4_manhole', 'model.city.road_junction', 'model.city.street_lamp', 'model.city.billboard_halcyon',
    'model.city.bus_stop', 'model.city.car_sedan', 'model.city.car_sedan_b', 'model.city.car_covered', 'model.city.fence_chain_link',
    'model.city.barrier_jersey', 'model.city.barrier_crowd', 'model.city.road_works', 'model.city.cone', 'model.city.scaffold_bay',
    'model.city.hoarding', 'model.city.hydrant', 'model.city.trash_can', 'model.city.bin_bags', 'model.city.newsbox',
    'model.city.tree_bare', 'model.city.street_sign_main', 'model.city.decal_hopscotch', 'model.city.decal_puddle_a', 'model.city.decal_puddle_b',
    'model.figure',
    'amb.street.wind', 'amb.street.wires', 'amb.street.traffic', 'amb.street.pa', 'sfx.bird.chirp', 'sfx.door.shut', 'sfx.shop.bell',
    'sfx.static.citizen', 'sfx.static.suit', 'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.voice.murmur',
  ];

  private groups: Group[] = [];
  private ownMats: THREE.Material[] = [];
  private offs: (() => void)[] = [];
  private sounds: AudioHandle[] = [];
  private t = 0;

  // memory spots
  private spots: Spot[] = [];
  private played = new Set<string>();

  // the still figure
  private figure!: THREE.Object3D;
  private figPos = new THREE.Vector3(FIG_MARK[0], 1.1, FIG_MARK[2]);
  private figCol!: BoxCollider;
  private figArmed = false;
  private figShown = false;
  private figSeen = false;
  private figGone = false;
  private figStatic: AudioHandle | null = null;
  private snow = 0;
  private captionLow = false;
  private nearCaptioned = false;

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

    const signMat = createPS1Material({ color: '#000000', emissive: '#ffd2a0', noSnap: true });
    signMat.emissiveIntensity = 0.9;
    this.ownMats.push(signMat);

    const places = this.layout();
    // one batch set per block group, so a group past the fog can be hidden whole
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
      const meshes = this.flushProps();
      const g: Group = { meshes, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
      for (const m of meshes) {
        m.geometry.computeBoundingBox();
        _box.copy(m.geometry.boundingBox!);
        g.minX = Math.min(g.minX, _box.min.x);
        g.maxX = Math.max(g.maxX, _box.max.x);
        g.minZ = Math.min(g.minZ, _box.min.z);
        g.maxZ = Math.max(g.maxZ, _box.max.z);
      }
      this.groups.push(g);
    }

    // puddles are water underfoot: a film-thin collider exactly under each visible puddle
    for (const [x, y, z, rot, hx, hz] of PUDDLES) {
      this.collision.addBox({ min: new THREE.Vector3(x - hx, y, z - hz), max: new THREE.Vector3(x + hx, y + 0.012, z + hz), rotY: THREE.MathUtils.degToRad(rot) || undefined, surface: 'water', name: 'puddle' });
    }

    // the still figure: no idle clip, ever
    this.figure = this.addModel('model.figure', FIG_MARK, FIG_YAW, { name: 'figure_still' });
    this.figure.visible = false;
    this.figCol = this.collision.addBox({ min: new THREE.Vector3(0, -60, 0), max: new THREE.Vector3(0, -59, 0), name: 'figure_still' });

    // citizens
    this.walkers.push(
      this.makeWalker(44, -52.95, 14.5, -52.95, 1.0, false, 3),
      this.makeWalker(-4.2, -38, -4.2, 9.4, 1.05, false, 18),
      this.makeWalker(40, -42.7, 9, -42.7, 0.95, true, 0),
    );
    this.stander = this.addModel('model.figure', [14.4, PY, -51.75], 8, { name: 'citizen_bus' });
    this.playIdle(this.stander, undefined, 1.3);
    this.standerPos.set(14.4, 1.1, -51.75);
    this.collision.addBox({ min: new THREE.Vector3(14.1, PY, -52.05), max: new THREE.Vector3(14.7, PY + 1.85, -51.45), soft: true, name: 'citizen_bus' });
  }

  /** The block, as a placement table: [asset (model.city.<id>), x, y, z, yaw deg, options]. */
  private layout(): Place[] {
    const P: Place[] = [];
    const add = (id: string, x: number, y: number, z: number, rot: number, opts?: PlacePropOptions) => P.push([id, x, y, z, rot, opts]);

    // ---- her street, east side (fronts face west: yaw -90)
    add('tenement_a', 6.5, PY, 14, -90);
    add('tenement_b', 6.5, PY, 7, -90);
    add('tenement_a', 6.5, PY, 0, -90); // Leah's building: she comes down its stoop
    add('corner_store', 6.5, PY, -11, -90); // the stoop she and Peter shared, z -8.2
    add('shopfront_pawn', 6.5, PY, -19, -90);
    add('tenement_b', 6.5, PY, -26, -90);
    add('shopfront_shuttered', 6.5, PY, -36.5, -90);
    // ---- her street, west side (fronts face east: yaw 90)
    add('tenement_b', -6.5, PY, 10, 90);
    add('tenement_a', -6.5, PY, 3, 90);
    add('tenement_b', -6.5, PY, -4, 90);
    add('shopfront_laundry', -6.5, PY, -11, 90);
    add('tenement_a', -6.5, PY, -19, 90);
    add('tenement_b', -6.5, PY, -26, 90);
    add('tenement_a', -6.5, PY, -33, 90);
    // ---- Main Street, south side (fronts face north: yaw 180)
    add('tenement_b', -9.5, PY, -40.5, 180);
    add('tenement_a', -16.5, PY, -40.5, 180);
    add('shopfront_shuttered', -24.5, PY, -40.5, 180);
    add('shopfront_laundry', 10.5, PY, -40.5, 180);
    add('tenement_a', 18.5, PY, -40.5, 180);
    add('tenement_b', 25.5, PY, -40.5, 180);
    add('shopfront_shuttered', 32.5, PY, -40.5, 180);
    add('tenement_a', 40.5, PY, -40.5, 180);
    // ---- Main Street, north side (fronts face south: yaw 0)
    add('tenement_a', -16, PY, -53.5, 0);
    add('tenement_b', -9, PY, -53.5, 0);
    add('tenement_a', 10, PY, -53.5, 0);
    add('tenement_b', 17, PY, -53.5, 0);
    add('shopfront_pawn', 24, PY, -53.5, 0);
    add('okoye_repair', 31, PY, -53.5, 0);
    add('shopfront_laundry', 38, PY, -53.5, 0);
    add('tenement_b', 45, PY, -53.5, 0);
    // the vacant lot under the billboard, and the backs that close it
    add('billboard_halcyon', 0, PY, -58, 0);
    add('tenement_a', -2, PY, -62.5, 0);
    add('tenement_b', 5, PY, -62.5, 0);
    for (const x of [-4, 0, 4]) for (const z of [-55, -58, -61]) add(x === 0 && z === -58 ? 'pavement_4_drain' : 'pavement_4', x, 0, z, 180);
    for (const x of [-4.5, -1.5, 1.5, 4.5]) add('fence_chain_link', x, PY, -53.35, 0);
    add('bin_bags', -3.6, PY, -55.2, 30);
    add('bin_bags', 3.2, PY, -59.6, -70);
    add('decal_puddle_b', 1.2, PY, -56.2, 15);
    add('cone', -0.8, PY, -60.4, 0);
    add('trash_can', 4.6, PY, -56, 0);

    // ---- footways and kerbs
    for (let k = 0; k <= 13; k++) {
      const z = -38.5 + 4 * k;
      add(k % 4 === 2 ? 'pavement_4_drain' : 'pavement_4', 5, 0, z, -90);
      add(k % 5 === 1 ? 'pavement_4_drain' : 'pavement_4', -5, 0, z, 90);
    }
    add('kerb_corner', 5, 0, -42, -90);
    add('kerb_corner', -5, 0, -42, 180);
    for (let k = 0; k <= 9; k++) add(k % 3 === 1 ? 'pavement_4_drain' : 'pavement_4', 8.5 + 4 * k, 0, -42, 180);
    for (let k = 0; k <= 3; k++) add('pavement_4', -8.5 - 4 * k, 0, -42, 180);
    for (let k = 0; k <= 16; k++) add(k % 4 === 3 ? 'pavement_4_drain' : 'pavement_4', -18 + 4 * k, 0, -52, 0);
    // the alleys: slabs behind their fences
    add('pavement_4', 8.5, 0, -5.5, 180);
    add('pavement_4', 8.5, 0, -30.75, 180);

    // ---- roads
    for (let k = 0; k <= 14; k++) add(k === 4 || k === 11 ? 'road_4_manhole' : 'road_4', 0, 0, -41.5 + 4 * k, 90);
    add('road_junction', 0, 0, -47, 0);
    for (let k = 0; k <= 10; k++) add(k === 6 ? 'road_4_manhole' : 'road_4', 5.5 + 4 * k, 0, -47, 0);
    for (let k = 0; k <= 4; k++) add('road_4', -5.5 - 4 * k, 0, -47, 0);

    // ---- barriers (the route's walls, all of them the street's own)
    // south of her door: the road closed with jersey barriers, a hoarding and a scaffold over the east footway
    for (const x of [-2.75, -0.9, 0.95, 2.8]) add('barrier_jersey', x, 0, 11.6, x < 0 ? 4 : -3);
    add('hoarding', 5.05, PY, 11.6, 0);
    add('scaffold_bay', 5.0, PY, 13.4, 0);
    add('fence_chain_link', -5.0, PY, 11.6, 0);
    add('cone', 3.3, 0, 10.8, 0);
    add('cone', -3.2, 0, 10.9, 0);
    // the alleys
    add('fence_chain_link', 6.75, PY, -5.5, 90);
    add('hoarding', 10.4, PY, -5.5, 90);
    add('trash_can', 8.0, PY, -4.6, 0);
    add('bin_bags', 9.0, PY, -6.4, 110);
    add('fence_chain_link', 6.75, PY, -30.75, 90);
    add('hoarding', 10.4, PY, -30.75, 90);
    // Main, west: crowd barriers across the road, road works behind, the footways closed
    for (const z of [-49.35, -47.05, -44.75]) add('barrier_crowd', -14, 0, z, 90);
    add('road_works', -17.6, 0, -47, 90);
    add('cone', -15.2, 0, -49.6, 0);
    add('cone', -15.4, 0, -44.3, 0);
    add('hoarding', -14, PY, -42.1, 90);
    add('fence_chain_link', -14, PY, -51.95, 90);
    // Main, east past Okoye's: jersey barriers, a scaffold and hoarding, a fence
    for (const z of [-49.6, -47.75, -45.9, -44.2]) add('barrier_jersey', 42.6, 0, z, 90);
    add('hoarding', 42.6, PY, -42.05, 90);
    add('scaffold_bay', 44.2, PY, -42.0, 90);
    add('fence_chain_link', 42.6, PY, -51.95, 90);

    // ---- street furniture
    for (const z of [8, -6, -20, -34]) add('street_lamp', 3.8, PY, z, -90);
    for (const z of [1, -13, -27]) add('street_lamp', -3.72, PY, z, 90);
    for (const x of [-10, 9, 23, 37]) add('street_lamp', x, PY, -43.2, 180);
    for (const x of [-12, 16, 27.6]) add('street_lamp', x, PY, -50.8, 0);
    add('street_sign_main', 3.85, PY, -43.2, -90);
    add('bus_stop', 12, PY, -51.95, 0);
    add('newsbox', 9.2, PY, -52.9, 0);
    add('trash_can', 3.95, PY, -14.6, 0);
    add('hydrant', 3.9, PY, -21.2, 0);
    add('tree_bare', 3.95, PY, -28.6, 0);
    add('tree_bare', -3.95, PY, 10.2, 40);
    add('tree_bare', 20.5, PY, -43.0, 0);
    add('bin_bags', -5.9, PY, -13.5, 20);
    add('bin_bags', 36.3, PY, -50.95, -10);
    add('trash_can', 29.2, PY, -50.85, 0);
    // scaffold over the north footway (three bays: she walks under them)
    for (const x of [21.4, 24.0, 26.6]) add('scaffold_bay', x, PY, -52.85, 0);
    // cars parked at the kerbs, nose to tail with gaps; one under its cover for years
    add('car_sedan', 2.45, 0, 4.5, 90);
    add('car_sedan_b', 2.45, 0, -16, 90);
    add('car_sedan', 2.45, 0, -29.5, -90);
    add('car_covered', -2.45, 0, -5, 90);
    add('car_sedan_b', -2.45, 0, -24, -90);
    add('car_sedan', 20, 0, -44.45, 180);
    add('car_covered', -9.5, 0, -44.45, 0);
    add('car_sedan_b', 24, 0, -49.55, 0);
    add('car_sedan', 38.5, 0, -49.55, 180);
    // the hopscotch grid (chalk, half rained off) and puddles
    add('decal_hopscotch', 5.0, PY, -25.0, 0, { collide: false });
    for (const [x, y, z, rot] of PUDDLES) add(PUDDLE_ID[PUDDLES.findIndex((p) => p[0] === x && p[2] === z)], x, y, z, rot, { collide: false });
    return P;
  }

  private makeWalker(ax: number, az: number, bx: number, bz: number, speed: number, yields: boolean, startS: number): Walker {
    const yaw = Math.atan2(bx - ax, bz - az);
    const obj = this.addModel('model.figure', [ax, PY, az], THREE.MathUtils.radToDeg(yaw), { name: 'citizen' });
    const bones = WALK_BONES.map((n) => obj.getObjectByName(n) ?? null);
    const rest = bones.map((b) => (b ? b.quaternion.clone() : new THREE.Quaternion()));
    const len = Math.hypot(bx - ax, bz - az);
    const col = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), soft: true, name: 'citizen' });
    const w: Walker = { obj, ax, az, bx, bz, len, s: Math.min(startS, len), speed, phase: Math.random(), mode: 0, standT: 0, yields, bones, rest, col, sound: null, pos: new THREE.Vector3() };
    this.placeWalker(w);
    return w;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    const audio = ctx.audio;
    this.t = 0;
    this.spots.length = 0;
    this.played.clear();
    this.figArmed = this.figShown = this.figSeen = this.figGone = false;
    this.figure.visible = false;
    this.hideFigureCollider();
    this.birdsStopped = false;
    this.nearCaptioned = false;
    this.ending = false;
    this.trafficCaptioned = false;
    this.snow = 0;
    this.captionLow = false;

    audio.setReverb('street');
    // the street's air: no room hum outdoors, a breath of it under the wind
    audio.setRoomTone(0.35, 0.5);
    this.wind = audio.play('amb.street.wind', { loop: true, volume: 0.2, noCaption: true, fadeIn: 2, offset: Math.random() * 8 });
    const wires = audio.play('amb.street.wires', { loop: true, volume: 0.014, noCaption: true, fadeIn: 3, offset: Math.random() * 6 });
    this.traffic = audio.play('amb.street.traffic', { loop: true, volume: 0.16, noCaption: true, fadeIn: 3, offset: Math.random() * 10 });
    this.figStatic = audio.play('sfx.static.suit', { loop: true, volume: 0, position: this.figPos, refDistance: 1, rolloff: 0, noCaption: true, threat: true, occlusion: true, offset: Math.random() * 6 });
    this.sounds = [this.wind, wires, this.traffic, this.figStatic];
    for (const w of this.walkers) {
      w.sound = audio.play('sfx.static.citizen', { loop: true, volume: 0, position: w.pos, refDistance: 1, rolloff: 0, noCaption: true, offset: Math.random() * 6 });
      this.sounds.push(w.sound);
    }
    this.standerSound = audio.play('sfx.static.citizen', { loop: true, volume: 0, position: this.standerPos, refDistance: 1, rolloff: 0, noCaption: true, offset: Math.random() * 6 });
    this.sounds.push(this.standerSound);
    this.pa = null;
    this.paNext = 14 + Math.random() * 8;
    this.birdNext = 2.5;
    this.birdBurst = 0;

    // she has just come out: the street door shuts behind her (only on the walk's own start)
    const entry = ctx.scenes.entry;
    if (!entry?.restored && !entry?.backdrop && (spawnId ?? 'default') === 'default') {
      audio.play('sfx.door.shut', { volume: 0.5, position: _v.set(6.9, 1.6, 0), refDistance: 2 });
    }
    audio.caption('amb.street.wind');

    this.offs.push(
      ctx.events.on('custom', ({ event, payload }) => {
        if (event === '1_1b.spot') this.spotEnter(payload as Spot);
        else if (event === '1_1b.spot_exit') this.spotExit((payload as { id: string }).id);
        else if (event === '1_1b.figure_arm') this.figArmed = true;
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
    // the bell rings (the interactable's sound); the street goes on without her
    if (!(await this.wait(0.55))) return;
    this.exitRequested = ctx.scenes.nextInOrder(this.id) ?? 'end';
    await this.requestScene(this.exitRequested);
    // a build without the next scene's file keeps her here (SceneManager warns): give her back the street
    if (this.alive) {
      ctx.input.unlock(LOCK_OWNER);
      this.ending = false;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    const p = ctx.player.position;
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);

    // groups past the fog are not drawn
    for (const g of this.groups) {
      const dx = p.x < g.minX ? g.minX - p.x : p.x > g.maxX ? p.x - g.maxX : 0;
      const dz = p.z < g.minZ ? g.minZ - p.z : p.z > g.maxZ ? p.z - g.maxZ : 0;
      const vis = dx * dx + dz * dz < CULL_DIST * CULL_DIST;
      for (const m of g.meshes) m.visible = vis;
    }
    // citizens past the fog are not drawn either (3k triangles each)
    for (const w of this.walkers) w.obj.visible = near(p, w.obj.position);
    if (this.stander) this.stander.visible = near(p, this.stander.position);
    this.figure.visible = this.figShown && near(p, this.figure.position);

    const playing = ctx.state === 'playing';
    if (playing && !this.ending) this.updateSpots(ctx);
    this.updateFigure(ctx, playing);
    this.updateWalkers(dt, ctx);
    this.updateAmbience(ctx);
  }

  // ---------------------------------------------------------------- memory spots

  private updateSpots(ctx: GameContext): void {
    if (!this.spots.length || ctx.dialogue.currentOn('main')) return;
    const p = ctx.player.position;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      const [lx, ly, lz] = s.look;
      const hx = lx - p.x;
      const hz = lz - p.z;
      let hit = s.reach > 0 && hx * hx + hz * hz < s.reach * s.reach;
      if (!hit) {
        _dir.set(lx - _eye.x, ly - _eye.y, lz - _eye.z);
        const d = _dir.length();
        _dir.divideScalar(d);
        hit = _dir.dot(_fwd) > s.cone && this.collision.raycast(_eye, _dir, Math.max(0, d - 0.6)) === null;
      }
      if (hit) {
        this.played.add(s.id);
        this.spots.splice(i, 1);
        void ctx.dialogue.play(s.sequence);
        return;
      }
    }
  }

  // ---------------------------------------------------------------- the still figure

  /** True when `pos` is on screen (NDC within `margin`) and nothing solid is between it and the eye. */
  private seen(ctx: GameContext, pos: THREE.Vector3, margin: number): boolean {
    _v.copy(pos).project(ctx.activeCamera);
    if (_v.z > 1 || Math.abs(_v.x) > margin || Math.abs(_v.y) > margin) return false;
    _dir.subVectors(pos, _eye);
    const d = _dir.length();
    if (d > CULL_DIST) return false;
    _dir.divideScalar(d);
    return this.collision.raycast(_eye, _dir, Math.max(0, d - 0.5)) === null;
  }

  private hideFigureCollider(): void {
    this.figCol.min.set(0, -60, 0);
    this.figCol.max.set(0, -59, 0);
  }

  private updateFigure(ctx: GameContext, playing: boolean): void {
    const audio = ctx.audio;
    const p = ctx.player.position;
    if (this.figArmed && !this.figShown && !this.figGone && !this.seen(ctx, this.figPos, 1.3)) {
      // simply there, the moment she is not looking
      this.figShown = true;
      this.figure.visible = true;
      this.figCol.min.set(FIG_MARK[0] - 0.3, PY, FIG_MARK[2] - 0.3);
      this.figCol.max.set(FIG_MARK[0] + 0.3, PY + 1.85, FIG_MARK[2] + 0.3);
    }
    if (this.figShown && !this.figSeen && playing && this.seen(ctx, this.figPos, 0.9)) {
      this.figSeen = true;
      if (!this.birdsStopped) {
        this.birdsStopped = true;
        audio.caption('sfx.birds.stop');
      }
    }
    if (this.figShown && this.figSeen && p.x > FIG_GONE_X && !this.seen(ctx, this.figPos, 1.3)) {
      // gone: the footway where it stood is empty when she looks back
      this.figShown = false;
      this.figGone = true;
      this.figure.visible = false;
      this.hideFigureCollider();
    }

    if (!this.figShown) {
      this.figStatic?.setVolume(0, 0.3);
      audio.setThreatDistance(THREAT_OWNER, null);
      if (this.snow !== 0) {
        this.snow = 0;
        ctx.renderer.setStatic(STATIC_OWNER, 0);
        setFigureGlow(0);
      }
      if (this.captionLow) {
        this.captionLow = false;
        ctx.hud.setCaptionLow(false);
      }
      return;
    }
    const dx = p.x - FIG_MARK[0];
    const dz = p.z - FIG_MARK[2];
    const d = Math.sqrt(dx * dx + dz * dz);
    this.figStatic?.setVolume(FIG_GAIN * threatGain(d), 0.1);
    _dir.subVectors(this.figPos, _eye);
    const dd = _dir.length();
    _dir.divideScalar(dd);
    const blocked = dd < 12 && this.collision.raycast(_eye, _dir, Math.max(0, dd - 0.45)) !== null;
    this.figStatic?.setOcclusion(blocked ? 1 : 0);
    audio.setThreatDistance(THREAT_OWNER, d);
    setFigureGlow(smoothstep(3.2, 1.5, d));
    if (!this.nearCaptioned && d < 3 && !blocked && playing) {
      this.nearCaptioned = true;
      audio.caption('sfx.static.suit.near', 'threat');
    } else if (this.nearCaptioned && d > 6) this.nearCaptioned = false;
    const low = this.captionLow ? d < 2.8 : d < 2.2;
    if (low !== this.captionLow) {
      this.captionLow = low;
      ctx.hud.setCaptionLow(low);
    }
    const snow = 0.1 * Math.pow(smoothstep(10, 1.2, d), 1.5);
    if (Math.abs(snow - this.snow) > 0.0005) {
      this.snow = snow;
      ctx.renderer.setStatic(STATIC_OWNER, snow);
    }
  }

  // ---------------------------------------------------------------- citizens

  private placeWalker(w: Walker): void {
    const k = w.len > 0 ? w.s / w.len : 0;
    const x = w.ax + (w.bx - w.ax) * k;
    const z = w.az + (w.bz - w.az) * k;
    w.obj.position.set(x, PY, z);
    w.pos.set(x, 1.1, z);
    w.col.min.set(x - 0.28, PY, z - 0.28);
    w.col.max.set(x + 0.28, PY + 1.85, z + 0.28);
  }

  private pose(w: Walker, walking: boolean): void {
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
    w.obj.position.y = PY + (walking ? 0.018 * Math.abs(Math.cos(th)) : 0);
  }

  private updateWalkers(dt: number, ctx: GameContext): void {
    const p = ctx.player.position;
    for (const w of this.walkers) {
      const ux = (w.bx - w.ax) / w.len;
      const uz = (w.bz - w.az) / w.len;
      if (w.mode !== 1 && w.yields) {
        // Leah in its way: it stops dead, facing her, until she is out of its path
        const rx = p.x - w.obj.position.x;
        const rz = p.z - w.obj.position.z;
        const ahead = rx * ux + rz * uz;
        const side = Math.abs(rx * uz - rz * ux);
        w.mode = ahead > -0.3 && ahead < 3.2 && side < 1.1 ? 2 : 0;
      }
      if (w.mode === 0) {
        const step = w.speed * dt;
        w.s += step;
        w.phase = (w.phase + step / GAIT_STRIDE) % 1;
        if (w.s >= w.len) {
          w.s = w.len;
          w.mode = 1;
          w.standT = 0;
        }
        this.placeWalker(w);
        this.pose(w, true);
      } else if (w.mode === 2) {
        // ease the stride closed while stopped
        if (w.phase !== 0) {
          w.phase = 0;
          this.pose(w, false);
        }
      } else {
        w.standT += dt;
        if (w.phase !== 0) {
          w.phase = 0;
          this.pose(w, false);
        }
        // back to its start once nobody is looking, at either end
        if (w.standT > 8 && !this.seen(ctx, w.pos, 1.3)) {
          _v.set(w.ax, 1.1, w.az);
          if (!this.seen(ctx, _v, 1.3) && (p.x - w.ax) ** 2 + (p.z - w.az) ** 2 > 36) {
            w.s = 0;
            w.mode = 0;
            this.placeWalker(w);
          }
        }
      }
      w.sound?.setPosition(w.pos);
      const dx = p.x - w.pos.x;
      const dz = p.z - w.pos.z;
      w.sound?.setVolume(CITIZEN_VOL * smoothstep(8, 1, Math.sqrt(dx * dx + dz * dz)), 0.15);
    }
    if (this.standerSound) {
      const dx = p.x - this.standerPos.x;
      const dz = p.z - this.standerPos.z;
      this.standerSound.setVolume(CITIZEN_VOL * smoothstep(8, 1, Math.sqrt(dx * dx + dz * dz)), 0.15);
    }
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
    // a PA far off, now and then: words the wind takes before they arrive
    if (!this.pa && t >= this.paNext) {
      this.pa = audio.play('amb.street.pa', { loop: true, volume: 0.035, position: this.paPos, refDistance: 40, rolloff: 0, fadeIn: 1.8, noCaption: true, offset: Math.random() * 4 });
      this.paOff = t + 8 + Math.random() * 4;
      audio.caption('amb.street.pa');
    } else if (this.pa && t >= this.paOff) {
      this.pa.stop(2.2);
      this.pa = null;
      this.paNext = t + 32 + Math.random() * 18;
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
    this.pa = this.figStatic = this.wind = this.traffic = this.standerSound = null;
    for (const w of this.walkers) w.sound = null;
    ctx.audio.setThreatDistance(THREAT_OWNER, null);
    ctx.audio.setRoomTone(1, 0.5);
    ctx.renderer.setStatic(STATIC_OWNER, 0);
    this.snow = 0;
    setFigureGlow(0);
    if (this.captionLow) ctx.hud.setCaptionLow(false);
    this.captionLow = false;
    this.spots.length = 0;
  }

  dispose(): void {
    super.dispose();
    for (const m of this.ownMats) m.dispose();
    this.ownMats = [];
  }
}

const _angles = [0, 0, 0, 0, 0, 0];

/** Within CULL_DIST of Leah (XZ). */
function near(a: THREE.Vector3, b: THREE.Vector3): boolean {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz < CULL_DIST * CULL_DIST;
}

/** Puddles: [x, y, z, yaw, half x, half z] (water underfoot) and their decal. */
const PUDDLES: [number, number, number, number, number, number][] = [
  [1.6, 0, -19.5, 0, 1.2, 0.55],
  [5.3, PY, -17.4, 0, 1.0, 0.45],
  [-1.4, 0, -33.0, 90, 1.2, 0.55],
  [8.6, 0, -45.6, 0, 1.2, 0.55],
  [30.4, 0, -46.0, 10, 1.0, 0.45],
  [5.0, PY, 3.2, 90, 1.0, 0.45],
];
const PUDDLE_ID = ['decal_puddle_a', 'decal_puddle_b', 'decal_puddle_a', 'decal_puddle_a', 'decal_puddle_b', 'decal_puddle_b'];

/**
 * Culling cell of a placement (by its pivot): GROUP_CELL m squares. Each cell is its own
 * set of batches (one draw call per texture), so the frustum and the fog distance drop
 * whole cells: what is drawn is what is ahead and near.
 */
const GROUP_CELL = 12;
function groupOf(x: number, z: number): string {
  return `${Math.floor(x / GROUP_CELL)},${Math.floor(z / GROUP_CELL)}`;
}
