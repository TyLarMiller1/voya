import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene, cellOf } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BoxCollider } from '../core/Collision';
import type { CullZoneDef, SetPlacement } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { bakeEmitters } from '../rendering/lighting';
import { setFigureGlow } from '../assets/placeholderModels';
import { CULL_STRIDE, ViewCuller } from './blocks/viewCull';
import { CellDraw } from './blocks/cellDraw';
import type { ViewPortal, ViewZone } from './blocks/viewCull';
import { buildingVolumes, stripHidden, stripUnseen } from './blocks/stripHidden';
import { buildGlowMeshes, type GlowMesh } from './curfew/nightDressing';
import { leafBox } from './apartmentNight/doorVisit';
import { TablePhone } from './apartmentNight/tablePhone';
import { CallScreen } from './apartmentNight/callScreen';
import { Takes } from './flat/cast';
import { DAMPENER_ASSETS, DAMPENER_HOLD, STEALTH_ASSETS } from '../stealth/StealthSystem';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { DEPOT_RING_SEC, DEPOT_RING_TUNE } from '../audio/depotFoley';
import { inSight, quadUVs, swingTurn, syncPulse } from './depot/depotLogic';
import { bareEater } from './shared/eaterBare';

/**
 * 2.6 Depot Nine (script.md 2.6). Night, Halcyon Depot 9, a suit-charging warehouse: the demo's
 * first stealth level. Leah lets herself in with Peter's badge, crosses the charging hall past
 * suited guards and scanner gates with Okoye's dampener, photographs the shipping manifests,
 * follows Peter's ringtone to the loading bay and picks his phone up off the concrete. Every
 * suit in the depot goes silent at once; two beats of total silence; a soul eater unfolds out of
 * the dark directly behind her (Jump 3 of the demo's four). Black, and on (2.7, else the end card).
 *
 * THE SET: sets.json `depot_nine` (art/sets/depot_nine.py, never hand-edited): the hall x -2..38,
 * z 0..-26 (eight charging rails a row, three rows; the locker room in the west, the shipping
 * office in the north-east, the loading bay in the east) and the suit store beyond the north
 * fence, seen through the chain-link, never reached. Drawn like 2.2: one batch set per 6 m cell
 * of pivots, culled by ViewCuller with the set's zones and portal on the drawn camera pose
 * (beforeRender); faces pressed into a neighbour's mass or turned away from everywhere she can
 * stand are stripped at load. The three hinged leaves (the side door, the office door, Peter's
 * locker) are left out of the batches and swung here, their colliders turned with them.
 *
 * THE ROWS: every rail's `emit_screen` glass (hundreds of them) is merged into one mesh whose UVs
 * give each glass the whole static texture (depot/depotLogic.ts quadUVs), drawn with one live
 * screen material (liveScreen): every screen shows the same static at the same moment, and the
 * whole hall swells together (syncPulse, `screenPulse` over `screenPulsePeriod`). Silent but for
 * the hiss: three layered positioned beds (scenes.json sounds hiss_*), the store's far wash, the
 * charge cabinets' hum. First sight of the rows (within `seeRange` and `seeDeg`, a clear line):
 * her whisper "They're all in sync." (dialogue 2_6_sync).
 *
 * LIGHT (four real): the west and north sodium high-bays, the bay's wall lamp (a spot on the
 * phone's pool: it lights the eater) and the office's desk lamp. Everything else is baked
 * (scenes.json `bake`: the south and locker high-bays, the rows' cold spill, the exit signs) and
 * glows on the floor. The bay's own high-bay is dead.
 *
 * FLOW (scenes.json 2_6; objectives 2_6_*; flags 2_6_*):
 *  1. The opening (a fresh entry): black, the yard's wind; Peter's badge on the reader (its LED
 *     green), the door pushed open, the picture comes up on her just inside, the closer pulls the
 *     door shut behind her. The watch is armed (flag 2_6_watch) and a checkpoint (2_6_entry) saved.
 *     (The reader is on the hall side of the door and the yard is not built: the badge beat is
 *     staged in the black, the door's swing played for real.)
 *  2. "Reach the shipping office": the guards walk their beats (StealthSystem, scenes.json
 *     `stealth`; SK_DepotGuard's walk and idle from watcher(id).moving, a faint torch beam), the
 *     scanner gates sweep their aisles (their field strips coloured by state), the dampener on Q.
 *     Spotted: StealthSystem restores the last checkpoint. Optional: Peter's locker in the locker
 *     room (Open, then Read: "Pick up stickers for June", his handwriting on the message plate).
 *  3. The office door (Open); inside, trigger 2_6_office: "Photograph the manifests" and a
 *     checkpoint. Photograph: her phone comes up (A_LeahArms_PhoneRead), three shutter clicks, the
 *     three pages' words on the message plate (dialogue.json texts 2_6_manifest_*, the stage
 *     direction's words). A checkpoint (2_6_manifests) after the last.
 *  4. `ringAfter` s later Peter's ringtone from the bay (sfx.2_6.ring, his phone face-up in the
 *     bay lamp's pool, its screen LEAH: TablePhone): "Follow the ringing", near it "Pick up the
 *     phone". Picked up: the ring stops; every screen black, every hiss and hum to digital silence
 *     (audio.setStaticCut / setBedCut, room tone 0), the guards and the gates gone with them (the
 *     watch off); `silenceBeat` s; scares.json 2_6_eater_unfold (src/scares/kinds/unfold.ts);
 *     cut to black, `endBlack` s, advance().
 *
 * Unreal: L_DepotNine from DT_SetPlacements (depot_nine); the rows' screens one dynamic M_Static
 * instance on the merged mesh; the watch the StealthSubsystem; the ending a Level Sequence keyed on
 * the pickup (the silence a Submix mute, the unfold the scare's sequence).
 */

interface Batch {
  mesh: THREE.Mesh;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

/** A hinged leaf: its model (pivot on the hinge), the model's rest yaw, and its collider's rest pose. */
interface Leaf {
  model: THREE.Object3D;
  yaw: number;
  box: BoxCollider | null;
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  hingeX: number;
  hingeZ: number;
  /** The swing in progress: share 0..1 now, the target, and the rate (share a second). */
  u: number;
  to: number;
  rate: number;
  deg: number;
}

const _box = new THREE.Box3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _at = new THREE.Vector3();
const _leaf = new Float64Array(2);
/** The eye's height range for stripUnseen (m, world): a crouch to a little over a standing eye. */
const EYE_LOW = 0.5;
const EYE_HIGH = 2.2;
/** The rails' screens' height (m): where the whisper's sight test aims. */
const ROW_EYE = 1.9;
/** The rows' screens' tint. */
const SCREEN_TINT = '#c8d6dc';
/** The hinged leaves (sets.json depot_nine rows the scene swings itself). */
const HINGED = new Set(['door_side', 'office_door', 'locker_peter']);
/** The guards (scenes.json 2_6 stealth watchers) and the scanner gates (their rows in depot_nine). */
const GUARDS = ['guard_south', 'guard_north', 'guard_rows'] as const;
const GATES: readonly (readonly [string, string])[] = [['scan_a', 'scanner_a'], ['scan_b', 'scanner_b'], ['scan_c', 'scanner_c'], ['scan_d', 'scanner_d']];
// ---- the phone in her hand (ViewArms A_LeahArms_PhoneRead: up by 0.68 s, held, lowered from 3.45, gone by 4.4) ----
const PHONE_TAKE = 'A_LeahArms_PhoneRead';
const HOLD_LOOP = 3.3;
const HOLD_FROM = 1.0;
const LOWER_FROM = 3.45;
/** The guard's takes (SK_DepotGuard) and the eater's (SK_SoulEater). */
const GUARD_WALK = 'A_DepotGuard_Walk';
const GUARD_IDLE = 'A_DepotGuard_Idle';
const EATER_UNFOLD = 'A_SoulEater_Unfold';
/** scares.json: the eater behind her (2.6's jump). */
const EATER_SCARE = '2_6_eater_unfold';
/** The manifest pages photographed, in order (dialogue.json texts). */
const MANIFESTS = ['2_6_manifest_kids', '2_6_manifest_adult', '2_6_manifest_dest'] as const;
const NOTE = '2_6_note_peter';
/** The ring's caption (subtitles.json captions, by its asset). */
const RING_SOUND = 'sfx.2_6.ring';
const SILENCE_SOUND = 'sfx.2_6.silence';
const SHUTTER_SOUND = 'sfx.2_6.shutter';
const PICKUP_SOUND = 'sfx.2_6.pickup';
/** The interactable on Peter's phone (scenes.json 2_6 interactables). */
const PHONE_INTERACT = '2_6_phone';
/** Who his phone says is calling: a speaker of dialogue.json (its display name). */
const CALLER = 'leah';
/** The checkpoint saved as the door shuts behind her. */
const ENTRY_CHECKPOINT = '2_6_entry';
/** ui.json hints: the dampener's key, shown once as the door shuts. */
const DAMPENER_HINT = 'dampener';
/** Every 2.6 flag, cleared on a fresh (not restored) entry. */
const FLAGS = ['2_6_in', '2_6_watch', '2_6_office_open', '2_6_photo', '2_6_photographed', '2_6_ringing', '2_6_picked', '2_6_locker_open', '2_6_note_read', '2_6_sync_heard'];
/** The dampener's flag (scenes.json 2_6 stealth.dampener.flag): set aside while her hands hold the phone. */
const DAMP_FLAG = '2_5_has_dampener';

export default class DepotNine extends BaseScene {
  readonly assets = [
    ...this.setAssets('depot_nine'),
    'model.depot_guard', 'model.soul_eater', 'model.apt.phone', 'model.arms.leah',
    'amb.2_6.hiss.rows', 'amb.2_6.hiss.near', 'amb.2_6.hiss.store', 'amb.2_6.charge', 'amb.2_6.yard',
    'sfx.2_6.badge', 'sfx.2_6.door.open', 'sfx.2_6.door.shut', 'sfx.2_6.locker', 'sfx.2_6.shutter',
    'sfx.2_6.ring', 'sfx.2_6.pickup', 'sfx.2_6.unfold', 'sfx.2_6.silence', 'sfx.voice.murmur',
    ...STEALTH_ASSETS, ...DAMPENER_ASSETS, ...SCARE_ASSETS,
  ];

  private batches: Batch[] = [];
  private batchRec = new Float64Array(0);
  /** One multi-draw call per material for the cells (blocks/cellDraw.ts); `batches[i].mesh.visible` is passed on by `cells.sync()`. */
  private cells: CellDraw | null = null;
  private culler!: ViewCuller;
  /** Triangles dropped by stripHidden / stripUnseen at load (debug, smoke). */
  stripped = 0;
  private readonly n: Record<string, number> = {};
  /** The rows' one static (every rail's screens, merged). */
  screens: THREE.Mesh | null = null;
  private screenMat: THREE.MeshLambertMaterial | null = null;
  private glows = new Map<string, GlowMesh>();
  private readerLed!: THREE.MeshLambertMaterial;
  private readonly gateMats = new Map<string, THREE.MeshLambertMaterial>();
  private readonly gateMeshes: THREE.Mesh[] = [];
  private readonly rowPoints: number[] = [];
  private leaves = new Map<string, Leaf>();
  private readonly guards = new Map<string, { model: THREE.Object3D; takes: Takes; torch: THREE.Mesh }>();
  private torchMat!: THREE.MeshLambertMaterial;
  private eater!: THREE.Object3D;
  private eaterMixer: THREE.AnimationMixer | null = null;
  private eaterUnfold: THREE.AnimationAction | null = null;
  private phone!: TablePhone;
  private readonly phoneAt = new THREE.Vector3();
  private callScreen!: CallScreen;
  private beds: AudioHandle[] = [];
  private yard: AudioHandle | null = null;
  private ring: AudioHandle | null = null;
  private ringCaption: (() => void) | null = null;
  private ringCapT = 0;
  private noteUntil = -1;
  private readonly noteAt = new THREE.Vector3();
  private ledGreen = -1;
  private handT = -1;
  private handUp = false;
  private photoLook = false;
  private photoYaw = 0;
  private t = 0;
  private dampHeld = false;
  private dampWas = false;
  /** Read by the smoke test. */
  sawRows = false;
  silenced = false;
  eaterShown = false;
  ringing = false;
  private ending = false;
  private nearPhone = false;
  /** The phone panel (INCOMING, the caller) is up: she is near the ringing phone or its prompt is focused. */
  phonePanel = false;
  private phoneFocus = false;
  private callerName = '';
  private whisperAt = -1;

  constructor(ctx: GameContext) {
    super('2_6', ctx);
  }

  private tv(key: string, fallback: number): number {
    return (this.n[key] = this.tuningValue(key, fallback));
  }

  /** The corners of every box the eye can stand in (flat x, y, z) for stripUnseen: the cull zones' `stand` rects. */
  private eyeCorners(zones: readonly CullZoneDef[]): number[] {
    const out: number[] = [];
    for (const z of zones) {
      if (!z.stand) continue;
      for (const r of z.stand) {
        for (const x of [r.minX, r.maxX]) for (const zz of [r.minZ, r.maxZ]) for (const y of [EYE_LOW, EYE_HIGH]) out.push(x, y, zz);
      }
    }
    return out;
  }

  /** The depot's baked light (scenes.json 2_6 `bake`): the high-bays' pools, the bay lamp, the desk lamp, the rows' cold spill. */
  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    return bakeEmitters(this.def.bake ?? [], x, y, z, nx, ny, nz, out);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of TUNING) this.tv(k, f);
    this.addLights(this.def.lights);

    const set = ctx.data.sets?.sets.depot_nine;
    const fogFar = this.def.environment?.fog?.far ?? 30;
    const zones: ViewZone[] = (set?.cull?.zones ?? []).map((z) => ({ id: z.id, rects: z.rects.map((r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ })) }));
    const portals: ViewPortal[] = (set?.cull?.portals ?? []).map((p) => ({ a: p.a, b: p.b, z: p.z, x1: p.x1, x2: p.x2 }));
    this.culler = new ViewCuller(zones, portals, fogFar);

    // the set's emit slots: lamp lenses by fitting, the exit signs, the LEDs, the gates' fields; the screens collected
    const sodium = this.own(createPS1Material({ color: '#000000', emissive: '#ffb060', noSnap: true }));
    const cold = this.own(createPS1Material({ color: '#000000', emissive: '#cfe6dc', noSnap: true }));
    const dead = this.own(createPS1Material({ color: '#1c1e1c', noSnap: true }));
    const warm = this.own(createPS1Material({ color: '#000000', emissive: '#ffd090', noSnap: true }));
    const exit = this.own(createPS1Material({ color: '#000000', emissive: '#3ce070', noSnap: true }));
    const cabinet = this.own(createPS1Material({ color: '#000000', emissive: '#e0a040', noSnap: true }));
    cabinet.emissiveIntensity = 0.7;
    this.readerLed = this.own(createPS1Material({ color: '#000000', emissive: '#e03a28', noSnap: true }));
    const collect = this.own(createPS1Material({ color: '#000000', emissive: SCREEN_TINT, noSnap: true }));
    for (const [, row] of GATES) {
      const m = this.own(createPS1Material({ color: '#000000', emissive: '#4fb8b0', transparent: true, opacity: 0.16, side: THREE.DoubleSide, noSnap: true }));
      m.blending = THREE.AdditiveBlending;
      m.depthWrite = false;
      this.gateMats.set(row, m);
    }
    const emit = (p: SetPlacement): THREE.MeshLambertMaterial | undefined => {
      switch (p.emit) {
        case 'screen':
          return collect;
        case 'sweep':
          return this.gateMats.get(p.name ?? '');
        case 'led':
          return p.name === 'badge_reader' ? this.readerLed : cabinet;
        case 'exit':
          return exit;
        case 'lamp':
          return p.name === 'hb_bay' ? dead : p.name === 'hb_lockers' ? cold : p.name === 'desk_lamp' || p.name === 'bay_light' || p.name === 'office_light' ? warm : sodium;
        default:
          return undefined;
      }
    };
    const screenGeos: THREE.BufferGeometry[] = [];
    const each = (p: SetPlacement, parts: { emits: THREE.Mesh[] }) => {
      if (p.emit === 'screen') {
        for (const e of parts.emits) {
          e.removeFromParent();
          screenGeos.push(e.geometry);
        }
        this.rowPoints.push(p.pos[0], ROW_EYE, p.pos[2]);
      } else if (p.emit === 'sweep') {
        for (const e of parts.emits) {
          e.renderOrder = 1;
          this.gateMeshes.push(e);
        }
      }
    };

    // the hall, one batch set per culling cell of pivots (the hinged leaves left out)
    const cell = set?.cullCell ?? 6;
    const rows = this.setPlacements('depot_nine');
    const cells = new Map<string, Set<number>>();
    for (let i = 0; i < rows.length; i++) {
      if (HINGED.has(rows[i].name ?? '')) continue;
      const key = cellOf(rows[i].pos[0], rows[i].pos[2], cell);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = new Set()));
      c.add(i);
    }
    const stripMe: Batch[] = [];
    for (const c of cells.values()) {
      this.placeSet('depot_nine', { filter: (_p, i) => c.has(i), emit, each });
      for (const mesh of this.flushProps()) stripMe.push(this.batch(mesh));
    }
    const volumes = buildingVolumes(this.collision.boxes);
    const eyes = this.eyeCorners(set?.cull?.zones ?? []);
    for (const b of stripMe) {
      const before = b.mesh.geometry.getAttribute('position').count / 3;
      let geo = stripHidden(b.mesh.geometry, volumes);
      if (!b.mesh.name.endsWith(':cut') && eyes.length) {
        const seen = stripUnseen(geo, eyes);
        if (seen !== geo && geo !== b.mesh.geometry) geo.dispose();
        geo = seen;
      }
      if (geo !== b.mesh.geometry) {
        b.mesh.geometry.dispose();
        b.mesh.geometry = geo;
      }
      this.stripped += before - geo.getAttribute('position').count / 3;
    }
    this.batchRec = new Float64Array(this.batches.length * CULL_STRIDE);
    for (let i = 0; i < this.batches.length; i++) {
      const b = this.batches[i];
      this.culler.writeRecord(this.batchRec, i * CULL_STRIDE, b, b.minY, b.maxY);
    }
    // the cells that share a material are drawn with one multi-draw call (the picture is the same)
    this.cells = new CellDraw(this.scene, this.batches.map((b) => b.mesh), ctx.renderer.multiDraw);

    // the rows' screens: one mesh, every glass the whole static (in sync)
    if (screenGeos.length) {
      for (const g of screenGeos) g.setAttribute('uv', new THREE.BufferAttribute(quadUVs(g.getAttribute('position').count), 2));
      const merged = mergeGeometries(screenGeos, false);
      for (const g of screenGeos) g.dispose();
      if (merged) {
        const mesh = new THREE.Mesh(merged, collect);
        this.ownGeometry(mesh, merged);
        mesh.name = 'depot:screens';
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.scene.add(mesh);
        this.screenMat = this.liveScreen(mesh, [0, 0, 1, 1], this.n.screenGain, SCREEN_TINT);
        merged.dispose();
        this.screens = mesh;
      }
    }

    // the floor's glows (pools, the rows' spill)
    this.glows = buildGlowMeshes(this.scene, this.def.glows ?? [], 'night', (m) => this.own(m), (m, geo) => this.ownGeometry(m, geo));

    // the hinged leaves, swung here
    this.leaf('door_side', this.n.doorOpenDeg * -1);
    this.leaf('office_door', this.n.officeDoorDeg);
    this.leaf('locker_peter', -this.n.lockerDeg);
    const note = this.setPos('depot_nine', 'peter_note');
    this.noteAt.set(note[0], note[1], note[2]);

    // the guards (StealthSystem walks them), a faint torch beam from each one's hand
    const cone = new THREE.ConeGeometry(0.42, 2.6, 8, 1, true);
    cone.rotateX(-Math.PI / 2);
    cone.translate(0, 0, 1.3);
    this.torchMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffd49a', transparent: true, opacity: this.n.torchOpacity, side: THREE.DoubleSide }));
    this.torchMat.blending = THREE.AdditiveBlending;
    this.torchMat.depthWrite = false;
    for (let i = 0; i < GUARDS.length; i++) {
      const model = this.addModel('model.depot_guard', [0, 0, 0], 0, { name: GUARDS[i] });
      const torch = new THREE.Mesh(i === 0 ? cone : cone.clone(), this.torchMat);
      this.ownGeometry(torch, torch.geometry);
      torch.position.set(-0.22, 1.08, 0.22);
      torch.rotation.x = 0.2;
      torch.renderOrder = 1;
      model.add(torch);
      this.guards.set(GUARDS[i], { model, takes: new Takes(model), torch });
    }

    // the eater: hidden until the scare puts it behind her
    this.eater = this.addModel('model.soul_eater', [0, 0, 0], 0);
    // its true form: no suit, no screens on it (shared/eaterBare.ts)
    bareEater(this.eater);
    this.eater.visible = false;
    // its bounds are taken once, in whatever pose it is first tested in (folded on the floor):
    // never culled, or the risen body is culled out of the frame it fills (it is only ever shown in front of her)
    this.eater.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });
    const clips = (this.eater.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const unfold = clips.find((c) => c.name === EATER_UNFOLD);
    if (unfold) {
      this.eaterMixer = new THREE.AnimationMixer(this.eater);
      this.eaterUnfold = this.eaterMixer.clipAction(unfold);
      this.eaterUnfold.setLoop(THREE.LoopOnce, 1);
      this.eaterUnfold.clampWhenFinished = true;
      this.eaterUnfold.play();
      this.eaterMixer.update(0);
    }

    // Peter's phone on the bay floor, its screen LEAH while it rings; her phone's call page after
    const ph = this.mark('bay_phone');
    const phoneModel = this.addModel('model.apt.phone', ph.pos, ph.yaw);
    phoneModel.scale.setScalar(this.n.phoneScale);
    this.phone = new TablePhone(phoneModel, (m) => this.own(m));
    this.callerName = ctx.data.dialogue.speakers[CALLER]?.name ?? CALLER.toUpperCase();
    this.phone.setCaller(this.callerName);
    this.phone.pattern = [DEPOT_RING_TUNE, DEPOT_RING_SEC - DEPOT_RING_TUNE];
    this.phoneAt.set(ph.pos[0], ph.pos[1], ph.pos[2]);
    const hud = ctx.data.ui.hud;
    this.callScreen = new CallScreen({ calling: hud.phoneDialing, incoming: hud.phoneIncoming, noAnswer: hud.phoneNoAnswer ?? 'NO ANSWER' });
    this.own(this.callScreen.material);
  }

  /** A hinged leaf of the set (its row's model on its hinge, a collider of its own turned with it). */
  private leaf(name: string, deg: number): void {
    const row = this.setEntry('depot_nine', name);
    if (!row) return;
    const yaw = THREE.MathUtils.degToRad(row.rotY ?? 0);
    const model = this.addModel(row.asset, row.pos, row.rotY ?? 0);
    // its extent in its own frame (the leaf's mesh and hull), turned to the row's yaw
    model.rotation.y = 0;
    model.position.set(0, 0, 0);
    model.updateMatrixWorld(true);
    _box.setFromObject(model);
    model.position.set(row.pos[0], row.pos[1], row.pos[2]);
    model.rotation.y = yaw;
    let box: BoxCollider | null = null;
    let cx = row.pos[0];
    let cz = row.pos[2];
    let hx = 0;
    let hz = 0;
    if (!_box.isEmpty()) {
      const lx = (_box.min.x + _box.max.x) / 2;
      const lz = (_box.min.z + _box.max.z) / 2;
      hx = (_box.max.x - _box.min.x) / 2;
      hz = Math.max(0.02, (_box.max.z - _box.min.z) / 2);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      cx = row.pos[0] + lx * c + lz * s;
      cz = row.pos[2] - lx * s + lz * c;
      box = this.collision.addBox({
        min: new THREE.Vector3(cx - hx, row.pos[1] + Math.max(0, _box.min.y), cz - hz),
        max: new THREE.Vector3(cx + hx, row.pos[1] + _box.max.y, cz + hz),
        rotY: yaw,
        name,
      });
    }
    this.leaves.set(name, { model, yaw, box, cx, cz, hx, hz, hingeX: row.pos[0], hingeZ: row.pos[2], u: 0, to: 0, rate: 1, deg });
  }

  /** Swing a leaf to `to` (0 shut, 1 open) over `seconds` (0: at once). */
  private swing(name: string, to: number, seconds: number): void {
    const l = this.leaves.get(name);
    if (!l) return;
    l.to = to;
    l.rate = seconds > 0 ? 1 / seconds : 0;
    if (!(seconds > 0)) {
      l.u = to;
      this.poseLeaf(l);
    }
  }

  private poseLeaf(l: Leaf): void {
    const turn = swingTurn(l.u, l.deg);
    l.model.rotation.y = l.yaw + turn;
    const b = l.box;
    if (!b) return;
    leafBox(l.cx, l.cz, l.hingeX, l.hingeZ, turn, _leaf);
    b.min.x = _leaf[0] - l.hx;
    b.max.x = _leaf[0] + l.hx;
    b.min.z = _leaf[1] - l.hz;
    b.max.z = _leaf[1] + l.hz;
    b.rotY = l.yaw + turn;
  }

  private batch(mesh: THREE.Mesh): Batch {
    mesh.geometry.computeBoundingBox();
    _box.copy(mesh.geometry.boundingBox!);
    const b = { mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y };
    this.batches.push(b);
    return b;
  }

  /** The call page on her phone's screen (the warm-up compiles it). */
  armsMaterials(): readonly { part: string; material: THREE.Material }[] {
    return [{ part: 'phone_screen', material: this.callScreen.material }];
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.ending = this.silenced = this.eaterShown = this.ringing = this.nearPhone = this.phonePanel = this.phoneFocus = false;
    this.photoLook = false;
    this.handT = -1;
    this.handUp = false;
    this.noteUntil = -1;
    this.ledGreen = -1;
    this.whisperAt = -1;
    this.dampHeld = false;
    this.ring = null;
    this.ringCaption = null;
    const restored = !!ctx.scenes.entry?.restored;
    // a fresh walk-in starts the depot from the door; a restore reads where she had got to
    if (!restored) for (const f of FLAGS) ctx.flags.set(f, false);
    // a jump here without 2.5b's take (a dev ?scene): she has the dampener all the same
    if (!ctx.flags.get(DAMP_FLAG)) ctx.flags.set(DAMP_FLAG, true);
    this.sawRows = !!ctx.flags.get('2_6_sync_heard');

    // the hall's hiss and hum (loops, stopped with the scene), the yard through the door
    this.beds = [this.playSound('hiss_west', { fadeIn: 2 }), this.playSound('hiss_east', { fadeIn: 2, noCaption: true }), this.playSound('hiss_mid', { fadeIn: 2, noCaption: true }),
      this.playSound('hiss_store', { fadeIn: 3, noCaption: true }), this.playSound('charge_a', { noCaption: true }), this.playSound('charge_b', { noCaption: true }),
      this.playSound('charge_c', { noCaption: true })];
    this.yard = this.playSound('yard', { noCaption: true });
    if (this.screenMat) this.screenGain(this.screenMat, this.n.screenGain);
    if (this.screens) this.screens.visible = true;
    const spill = this.glows.get('rows_spill');
    if (spill) spill.mesh.visible = true;
    for (const m of this.gateMeshes) m.visible = true;
    this.phoneGlow(false);
    this.readerLed.emissive.setHex(0xe03a28);

    // the leaves where the save left them
    this.swing('door_side', 0, 0);
    this.swing('office_door', ctx.flags.get('2_6_office_open') ? 1 : 0, 0);
    this.swing('locker_peter', ctx.flags.get('2_6_locker_open') ? 1 : 0, 0);

    for (const [id, g] of this.guards) {
      g.model.visible = true;
      g.takes.play(GUARD_IDLE, 0);
      ctx.stealth.bind(id, g.model);
    }
    this.eater.visible = false;
    ctx.scares.target('2_6_eater', { figure: this.eater, face: this.n.eaterFace, onShow: () => this.unfoldNow() });

    this.phone.root.visible = true;
    this.phone.show('dark');

    // the Pick up prompt on the ringing phone brings its panel up wherever she stands
    this.on('interact:focus', ({ id }) => {
      this.phoneFocus = id === PHONE_INTERACT;
    });
    this.on('custom', ({ event }) => {
      if (event === '2_6.office_door') this.swing('office_door', 1, this.n.officeDoorSeconds);
      else if (event === '2_6.locker') this.swing('locker_peter', 1, this.n.lockerSeconds);
      else if (event === '2_6.note') this.readNote(ctx);
      else if (event === '2_6.photo') void this.photograph(ctx);
      else if (event === '2_6.pickup') void this.pickup(ctx);
    });

    if (!ctx.flags.get('2_6_in')) void this.opening(ctx);
    else {
      ctx.flags.set('2_6_watch', true);
      this.yard?.setVolume((this.soundAt('yard').volume ?? 1) * this.n.yardShut, 0);
      // restored after the pictures: the ring comes soon
      if (ctx.flags.get('2_6_photographed') && !ctx.flags.get('2_6_picked')) void this.ringSoon(this.n.ringRestoreAfter);
    }
  }

  // ---------------------------------------------------------------- the opening

  /** Black, the badge, the door; the picture comes up just inside; the door shuts behind her. */
  private async opening(ctx: GameContext): Promise<void> {
    ctx.fade.cut(1);
    ctx.input.lock('2_6:entry', { move: true, look: true });
    this.swing('door_side', 1, 0);
    if (!(await this.wait(this.n.badgeAt))) return;
    this.playSound('badge');
    this.readerLed.emissive.setHex(0x3ce070);
    this.ledGreen = this.n.ledGreenFor;
    if (!(await this.wait(this.n.doorOpenAt - this.n.badgeAt))) return;
    this.playSound('door_open');
    if (!(await this.wait(this.n.fadeInAt - this.n.doorOpenAt))) return;
    void ctx.fade.to(0, this.n.openingFade);
    // she can look round as the picture comes up; her feet wait for the door behind her
    ctx.input.lock('2_6:entry', { move: true, look: false });
    if (!(await this.wait(this.n.shutAt - this.n.fadeInAt))) return;
    this.swing('door_side', 0, this.n.shutSeconds);
    this.yard?.setVolume((this.soundAt('yard').volume ?? 1) * this.n.yardShut, this.n.shutSeconds);
    if (!(await this.wait(this.n.shutSeconds))) return;
    this.playSound('door_shut');
    ctx.input.unlock('2_6:entry');
    ctx.flags.set('2_6_in', true);
    ctx.flags.set('2_6_watch', true);
    ctx.save.write({ scene: this.id, spawn: 'default', checkpoint: ENTRY_CHECKPOINT });
    // the dampener taught once: its bound key / pad button and what it does (ui.json hints.dampener)
    ctx.hud.hint(DAMPENER_HINT);
  }

  // ---------------------------------------------------------------- the locker

  private readNote(ctx: GameContext): void {
    const t = ctx.data.dialogue.texts?.[NOTE];
    if (!t) return;
    ctx.hud.showMessage(ctx.data.dialogue.speakers[t.from]?.name ?? t.from, t.text);
    this.noteUntil = this.t + this.n.noteHold;
  }

  // ---------------------------------------------------------------- the manifests

  /** Her hands are for the phone: the dampener off and set aside (its key does nothing meanwhile). */
  private holdDampener(ctx: GameContext, held: boolean): void {
    if (held === this.dampHeld) return;
    this.dampHeld = held;
    if (held) {
      this.dampWas = !!ctx.flags.get(DAMP_FLAG);
      if (ctx.stealth.dampenerOn) ctx.stealth.setDampener(false);
      ctx.flags.set(DAMP_FLAG, false);
    } else ctx.flags.set(DAMP_FLAG, this.dampWas);
  }

  private async photograph(ctx: GameContext): Promise<void> {
    const wasOn = ctx.stealth.dampenerOn;
    this.holdDampener(ctx, true);
    ctx.input.lock('2_6:photo', { move: true, look: true });
    // her look down to the pages on the desk
    const m = this.setPos('depot_nine', 'manifests');
    ctx.player.camera.getWorldPosition(_eye);
    this.photoYaw = Math.atan2(-(m[0] - _eye.x), -(m[2] - _eye.z));
    this.photoLook = true;
    if (wasOn && !(await this.wait(DAMPENER_HOLD.lower + 0.1))) return;
    this.raiseHand(false);
    if (!(await this.wait(this.n.photoRaise))) return;
    const texts = ctx.data.dialogue.texts ?? {};
    for (const id of MANIFESTS) {
      ctx.audio.play(SHUTTER_SOUND, { volume: 0.8 });
      const t = texts[id];
      if (t) ctx.hud.showMessage(ctx.data.dialogue.speakers[t.from]?.name ?? t.from, t.text);
      if (!(await this.wait(this.n.manifestRead))) return;
    }
    ctx.hud.hideMessage();
    this.lowerHand();
    this.photoLook = false;
    ctx.input.unlock('2_6:photo');
    this.holdDampener(ctx, false);
    ctx.flags.set('2_6_photo', false);
    ctx.flags.set('2_6_photographed', true);
    ctx.objectives.clear();
    ctx.save.write({ scene: this.id, spawn: 'office', checkpoint: '2_6_manifests' });
    await this.ringSoon(this.n.ringAfter);
  }

  // ---------------------------------------------------------------- the ring

  private async ringSoon(after: number): Promise<void> {
    if (!(await this.wait(after))) return;
    const ctx = this.ctx;
    if (this.ringing || ctx.flags.get('2_6_picked')) return;
    this.ringing = true;
    ctx.flags.set('2_6_ringing', true);
    this.ring = this.playSound('ring', { noCaption: true }, 0);
    this.phone.show('ringing');
    this.phoneGlow(true);
    this.ringCapT = 0;
    this.showRingCaption();
    ctx.objectives.set('2_6_ring');
  }

  private showRingCaption(): void {
    const cap = this.ctx.data.subtitles.captions[RING_SOUND];
    this.ringCaption?.();
    this.ringCaption = cap ? this.ctx.hud.showCaption(cap.text, cap.seconds ?? 3, { priority: cap.priority }) : null;
  }

  // ---------------------------------------------------------------- the pickup and the eater

  private async pickup(ctx: GameContext): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    const wasOn = ctx.stealth.dampenerOn;
    this.holdDampener(ctx, true);
    ctx.input.lock('2_6:end', { move: true, look: false });
    ctx.objectives.clear();
    // the silence and the unfold: no hint, one caption at a time (the scare holds its own hush too)
    this.hushHud(true, 'unfold', 0, 'total');
    // the ring stops; his phone is in her hand
    this.ringing = false;
    this.ring?.stop({ fade: 0 });
    this.ring = null;
    this.ringCaption?.();
    this.ringCaption = null;
    this.setPhonePanel(false);
    this.phoneGlow(false);
    ctx.audio.play(PICKUP_SOUND, { position: this.phoneAt, refDistance: 1.5, volume: 0.7 });
    this.phone.root.visible = false;
    this.silence(ctx);
    if (wasOn) {
      if (!(await this.wait(DAMPENER_HOLD.lower + 0.1))) return;
    }
    this.raiseHand(true);
    if (!(await this.wait(Math.max(0.1, this.n.silenceBeat - (wasOn ? DAMPENER_HOLD.lower + 0.1 : 0))))) return;
    // the dead air lets go only for the thing behind her
    ctx.audio.setBedCut(1, 0.02);
    await ctx.scares.play(EATER_SCARE);
    if (!this.alive) return;
    ctx.fade.cut(1);
    ctx.audio.setBedCut(0, 0.05);
    if (!(await this.wait(this.n.endBlack))) return;
    this.holdDampener(ctx, false);
    void this.advance({ fadeOut: 0 });
  }

  /** Every suit in the depot goes silent at once: screens black, every hiss and hum to digital silence, the watch gone. */
  private silence(ctx: GameContext): void {
    this.silenced = true;
    for (let i = 0; i < this.beds.length; i++) this.beds[i].stop({ fade: 0 });
    this.beds.length = 0;
    this.yard?.stop({ fade: 0 });
    this.yard = null;
    if (this.screenMat) this.screenGain(this.screenMat, 0);
    if (this.screens) this.screens.visible = false;
    const spill = this.glows.get('rows_spill');
    if (spill) spill.mesh.visible = false;
    for (const m of this.gateMeshes) m.visible = false;
    ctx.flags.set('2_6_watch', false);
    for (const [, g] of this.guards) g.model.visible = false;
    ctx.audio.setStaticCut(0, 0);
    ctx.audio.setBedCut(0, 0);
    ctx.audio.setRoomTone(0, 0.05);
    const cap = ctx.data.subtitles.captions[SILENCE_SOUND];
    if (cap) ctx.hud.showCaption(cap.text, cap.seconds ?? 2, { priority: cap.priority });
  }

  /** The phone panel up (INCOMING, the caller's name) or down. */
  private setPhonePanel(on: boolean): void {
    if (on === this.phonePanel) return;
    this.phonePanel = on;
    if (on) this.ctx.hud.showPhone(this.callerName, 'incoming');
    else this.ctx.hud.hidePhone();
  }

  /** The LCD's light on the concrete round the phone (glows `phone_glow`), only while it rings. */
  private phoneGlow(on: boolean): void {
    const g = this.glows.get('phone_glow');
    if (g) g.mesh.visible = on;
  }

  /** The scare shows the eater behind her: its take from the first frame. */
  private unfoldNow(): void {
    this.eaterShown = true;
    setFigureGlow(this.eater, 1);
    // her hand drops with the turn: the phone never stands between her eyes and it
    this.lowerHand();
    if (this.eaterUnfold) {
      this.eaterUnfold.reset();
      this.eaterUnfold.play();
      this.eaterMixer?.update(0);
    }
  }

  // ---------------------------------------------------------------- her phone in hand

  private raiseHand(call: boolean): void {
    const arms = this.ctx.player.arms;
    if (!arms.has(PHONE_TAKE) && !arms.rig) arms.show('leah');
    if (!arms.has(PHONE_TAKE)) return;
    this.handUp = true;
    if (call) {
      this.callScreen.show('connected', this.callerName);
      this.callScreen.attach(arms.part('phone_screen'));
    }
    this.playHand(0);
  }

  private lowerHand(): void {
    if (!this.handUp) return;
    this.handUp = false;
    if (this.handT >= 0 && this.handT < LOWER_FROM) this.playHand(LOWER_FROM);
  }

  private playHand(from: number): void {
    const arms = this.ctx.player.arms;
    arms.show('leah');
    this.handT = from;
    void arms.play(PHONE_TAKE, { then: 'hide', from }).then((done) => {
      if (!done) return;
      this.handT = -1;
      this.handUp = false;
      this.callScreen.detach();
    });
  }

  // ---------------------------------------------------------------- frame

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    const calm = !!ctx.settings.get('reduceFlashing');
    const p = ctx.player;
    // the leaves' swings
    for (const l of this.leaves.values()) {
      if (l.u === l.to) continue;
      const step = l.rate * dt;
      l.u = l.to > l.u ? Math.min(l.to, l.u + step) : Math.max(l.to, l.u - step);
      this.poseLeaf(l);
    }
    // the reader's LED back to red
    if (this.ledGreen > 0) {
      this.ledGreen -= dt;
      if (this.ledGreen <= 0) this.readerLed.emissive.setHex(0xe03a28);
    }
    // the rows' one static swells together
    if (this.screenMat && !this.silenced) this.screenGain(this.screenMat, this.n.screenGain * syncPulse(this.t, this.n.screenPulsePeriod, this.n.screenPulse, calm), dt);
    // her phone held up (the take's hold re-entered), her call page's clock frozen at the pickup
    if (this.handT >= 0) {
      this.handT += dt;
      if (this.handUp && this.handT >= HOLD_LOOP) this.playHand(HOLD_FROM);
    }
    if (this.photoLook) {
      const k = Math.min(1, this.n.photoLookRate * dt);
      let dy = this.photoYaw - p.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      p.yaw += dy * k;
      p.pitch += (THREE.MathUtils.degToRad(this.n.photoLook) - p.pitch) * k;
    }
    // Peter's note goes down after a while, or once she walks off
    if (this.noteUntil >= 0) {
      const dx = p.position.x - this.noteAt.x;
      const dz = p.position.z - this.noteAt.z;
      if (this.t >= this.noteUntil || dx * dx + dz * dz > this.n.noteAway * this.n.noteAway) {
        this.noteUntil = -1;
        ctx.hud.hideMessage();
      }
    }
    // the ring: the phone buzzes on the concrete, its caption every other cycle, the objective as she nears
    if (this.ringing) {
      this.phone.update(dt, calm);
      this.ringCapT += dt;
      if (this.ringCapT >= this.n.ringCaptionEvery) {
        this.ringCapT = 0;
        this.showRingCaption();
      }
      const dx = p.position.x - this.phoneAt.x;
      const dz = p.position.z - this.phoneAt.z;
      const near = dx * dx + dz * dz < this.n.phoneNear * this.n.phoneNear;
      if (near && !this.nearPhone) {
        this.nearPhone = true;
        ctx.objectives.set('2_6_phone');
      }
      // what the LCD says, legible: the panel (INCOMING, LEAH) while she is near it or on its prompt
      this.setPhonePanel(near || this.phoneFocus);
    }
    // the eater's take
    if (this.eaterShown && this.eaterMixer) this.eaterMixer.update(dt);
    this.updateWatch(dt, ctx);
    // first sight of the rows: her whisper
    if (!this.sawRows && ctx.state === 'playing' && ctx.flags.get('2_6_in')) this.lookForRows(ctx);
    if (this.whisperAt >= 0 && this.t >= this.whisperAt) {
      this.whisperAt = -1;
      void ctx.dialogue.play('2_6_sync');
    }
  }

  /** The rows seen (any rail within seeRange and seeDeg, a clear line): flag, then the whisper a beat later. */
  private lookForRows(ctx: GameContext): void {
    const cam = ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const pts = this.rowPoints;
    for (let i = 0; i < pts.length; i += 3) {
      if (!inSight(_eye.x, _eye.y, _eye.z, _fwd.x, _fwd.y, _fwd.z, pts[i], pts[i + 1], pts[i + 2], this.n.seeRange, this.n.seeDeg)) continue;
      _dir.set(pts[i] - _eye.x, pts[i + 1] - _eye.y, pts[i + 2] - _eye.z);
      const d = _dir.length();
      _dir.multiplyScalar(1 / d);
      // the first rail in the cone decides (one ray a frame); its own screens stand 0.5 m round its pivot
      if (this.collision.raycast(_eye, _dir, Math.max(0, d - 0.6), true) !== null) return;
      this.sawRows = true;
      ctx.flags.set('2_6_sync_heard', true);
      // the entry checkpoint was written before this: write it again with the flag, so a restart or
      // CONTINUE there never plays the whisper twice (a later checkpoint already carries it)
      const save = ctx.save.load();
      if (save && save.scene === this.id && save.checkpoint === ENTRY_CHECKPOINT) ctx.save.write({ scene: this.id, spawn: 'default', checkpoint: ENTRY_CHECKPOINT });
      this.whisperAt = this.t + this.n.whisperDelay;
      return;
    }
  }

  /** The guards' takes, torches and glow; the gates' fields by state. */
  private updateWatch(dt: number, ctx: GameContext): void {
    const st = ctx.stealth;
    const p = ctx.player.position;
    for (const [id, g] of this.guards) {
      if (!g.model.visible) continue;
      const w = st.watcher(id);
      g.takes.play(w?.moving ? GUARD_WALK : GUARD_IDLE, 0.35);
      g.takes.update(dt);
      const dx = g.model.position.x - p.x;
      const dz = g.model.position.z - p.z;
      setFigureGlow(g.model, 1 - THREE.MathUtils.smoothstep(Math.sqrt(dx * dx + dz * dz), 1.5, 3.2));
    }
    if (this.silenced) return;
    const on = st.active;
    const calm = !!ctx.settings.get('reduceFlashing');
    for (let i = 0; i < GATES.length; i++) {
      const m = this.gateMats.get(GATES[i][1]);
      const w = st.watcher(GATES[i][0]);
      if (!m || !w) continue;
      const s = w.state;
      m.emissive.setHex(s === 'alerted' ? 0xe03a28 : s === 'suspicious' ? 0xe0a040 : 0x4fb8b0);
      const pulse = s === 'unaware' || calm ? 1 : 0.75 + 0.25 * Math.sin(this.t * 12);
      m.opacity = (!on ? 0.06 : w.dampened ? 0.05 : 0.16) * pulse;
    }
  }

  beforeRender(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const c = this.culler;
    c.setEyeFrom(_eye, _fwd);
    const br = this.batchRec;
    for (let i = 0; i < this.batches.length; i++) this.batches[i].mesh.visible = c.boxVisible(br, i * CULL_STRIDE);
    this.cells?.sync();
    // the guards past the fog are not drawn
    const far2 = c.far * c.far;
    for (const [, g] of this.guards) {
      if (this.silenced) continue;
      _at.copy(g.model.position).sub(_eye);
      g.model.visible = _at.lengthSq() < far2;
    }
  }

  exit(ctx: GameContext): void {
    this.holdDampener(ctx, false);
    this.callScreen.detach();
    this.callScreen.texture.dispose();
    this.phone.dispose();
    for (const [, g] of this.guards) g.takes.dispose();
    this.eaterMixer?.stopAllAction();
    this.eaterMixer = null;
    this.ringCaption?.();
    this.ringCaption = null;
    this.setPhonePanel(false);
    ctx.hud.hideMessage();
    this.beds = [];
  }
}

/** The tuning keys read once at load (scenes.json 2_6 `tuning`) and their fallbacks. */
const TUNING: [string, number][] = [
  ['badgeAt', 0.7], ['doorOpenAt', 1.5], ['fadeInAt', 1.9], ['openingFade', 2.2], ['shutAt', 4.4], ['shutSeconds', 1.2],
  ['doorOpenDeg', 78], ['ledGreenFor', 3.0], ['seeRange', 15], ['seeDeg', 24], ['whisperDelay', 0.6],
  ['screenGain', 0.6], ['screenPulse', 0.22], ['screenPulsePeriod', 3.4], ['yardShut', 0.15],
  ['officeDoorDeg', 92], ['officeDoorSeconds', 1.3], ['lockerDeg', 105], ['lockerSeconds', 0.8], ['noteHold', 5.0], ['noteAway', 2.5],
  ['photoRaise', 1.0], ['manifestRead', 3.4], ['photoLook', -38], ['photoLookRate', 3.0],
  ['ringAfter', 4.0], ['ringRestoreAfter', 2.5], ['ringCaptionEvery', 6.4], ['phoneNear', 5.0],
  ['silenceBeat', 2.0], ['eaterFace', 2.05], ['endBlack', 1.5], ['torchOpacity', 0.07], ['phoneScale', 1.15],
];
