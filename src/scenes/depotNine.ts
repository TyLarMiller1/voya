import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene, cellOf } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BoxCollider } from '../core/Collision';
import type { CullZoneDef, SetPlacement } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { bakeEmitters } from '../rendering/lighting';
import { createGlowMaterial, isStaticMaterial, setFigureGlow } from '../assets/placeholderModels';
import { CULL_STRIDE, ViewCuller } from './blocks/viewCull';
import { CellDraw } from './blocks/cellDraw';
import type { ViewPortal, ViewZone } from './blocks/viewCull';
import { buildingVolumes, stripHidden, stripUnseen } from './blocks/stripHidden';
import { buildGlowMeshes, type GlowMesh } from './curfew/nightDressing';
import { leafBox } from './apartmentNight/doorVisit';
import { TablePhone } from './apartmentNight/tablePhone';
import { CallScreen } from './apartmentNight/callScreen';
import { Takes } from './flat/cast';
import { DAMPENER_ASSETS, DAMPENER_HOLD, STEALTH_ASSETS, type Watcher } from '../stealth/StealthSystem';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { DEPOT_RING_SEC, DEPOT_RING_TUNE } from '../audio/depotFoley';
import { BAR_SHARE } from '../rendering/Renderer';
import { FrameGrip } from './depot/frameGrip';
import { inSight, quadUVs, swingTurn, syncPulse } from './depot/depotLogic';
import { bareEater } from './shared/eaterBare';
import { HangingSuits } from './depot/hangingSuits';
import { RowHaunts } from './depot/rowHaunts';
import { TorchBeams } from './depot/torchBeams';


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
 * LIGHT (four real): the west sodium high-bay, the bay's wall lamp (a spot on the phone's pool), the
 * office's desk lamp, and one spot that is whatever has her attention: the torch of the guard nearest
 * her (lightTorch), a guard's screen on its own face and hers when it has her, the light on the eater's
 * face. Everything else is baked (scenes.json `bake`) and glows on the floor. Two lights cast.
 *
 * HIDE AND SEEK (scenes.json 2_6 `stealth`; rules in stealth/stealthLogic.ts, played by numbers in
 * tests/depotSim.ts): two lines of racks and scanner gates cross the hall, no way round either
 * (art/sets/depot_nine.py checks it). A gate reads nothing while the dampener hums; its charge is one
 * gate and a mistake, and it comes back slowly, off. Four gaps among the hanging suits (`hides`,
 * SM_Depot_SuitRail_Nook): crouched and still in one she is another suit, under a guard's torch from
 * two metres; the two suits at its mouth are drawn across in front of her (hiding), her heart going.
 * The one in rack_h3 is a way through the second line without a scanner. Caught (updateWatch,
 * `caught*`): her look is thrown to it, its head snaps round and over, its screen blazes, every row
 * flares and roars; a second later she is back at the checkpoint, no reload (respawn). No sting.
 *
 * THE SUITS ARE WRONG (depot/rowHaunts.ts, depot/hangingSuits.ts, haunts.json pool 2_6_rows): four
 * rails hang their suits one by one in code, so they can turn, move, be gone, have hands or legs, and
 * only ever while she is not looking.
 *
 * FLOW (scenes.json 2_6; objectives 2_6_*; flags 2_6_*):
 *  1. The opening (a fresh entry): black, the yard's wind; Peter's badge on the reader (its LED
 *     green), the door pushed open, the picture comes up on the badge in her hand by the reader, her
 *     look comes round to the hall, the closer pulls the door shut behind her. The watch is armed (flag 2_6_watch) and a checkpoint (2_6_entry) saved.
 *  2. "Reach the shipping office": the guards walk their beats (StealthSystem, scenes.json
 *     `stealth`; SK_DepotGuard's walk and idle from watcher(id).moving, a faint torch beam), the
 *     scanner gates sweep their aisles (their field strips coloured by state), the dampener on Q.
 *     Past the first line, checkpoint 2_6_hall. Optional: Peter's locker in the locker
 *     room (Open, then Read: "Pick up stickers for June", his handwriting on the message plate).
 *  3. The office door (Open); inside, trigger 2_6_office: "Photograph the manifests" and a
 *     checkpoint. Photograph: her phone comes up (A_LeahArms_PhoneRead), three shutter clicks, the
 *     three pages' words on the message plate (dialogue.json texts 2_6_manifest_*, the stage
 *     direction's words). A checkpoint (2_6_manifests) after the last.
 *  4. `ringAfter` s later Peter's ringtone from the bay (sfx.2_6.ring, his phone face-up in the
 *     bay lamp's pool, its screen LEAH: TablePhone): "Follow the ringing", near it "Pick up the
 *     phone". Picked up: the ring stops, her look comes up to the rows across the hall (`rows_look`),
 *     and `pickupLook` s later they die in front of her: every screen black, every hiss and hum to digital silence
 *     (audio.setStaticCut / setBedCut, room tone 0), the guards and the gates gone with them (the
 *     watch off); `silenceBeat` s; scares.json 2_6_eater_unfold (src/scares/kinds/unfold.ts): it is
 *     standing right behind her at its full height; its face folds down over hers and splits in it
 *     (never up off the floor: the owner's note) (poseEater, tuning `eater*`), the sting on the split;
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
const _to = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _lean = new THREE.Vector3();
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
const EATER_SHRIEK = 'A_SoulEater_Shriek';
/** The shriek take's time (s) at its widest: held there, shaking, until the cut. */
const EATER_GAPE = 0.55;
/** The rails the scene hangs its own suits on (sets.json rows, SM_Depot_SuitRail_Bare): a pitch of 0.6 m, eight a rail. */
const BARE_RAILS = ['rack_b1', 'rack_b3', 'rack_e1', 'rack_e3'] as const;
const HANG_PITCH = 0.6;
const HANG_N = 8;
/** The hiding places' rails, by hide (scenes.json stealth.hides). */
const NOOKS: Record<string, string> = { hide_c: 'rack_c1', hide_f: 'rack_f3', hide_g: 'rack_g1', hide_h: 'rack_h3' };
/** Her two curtains: where they hang when she is not there (m along the rail, turned edge on), and drawn round her. */
const CURTAIN = { rest: 0.7, restTurn: 66, drawn: 0.33, out: 0.36, turn: 9 } as const;
/** A guard's torch: in its right hand (model frame, m), and the way it points down (deg) on its beat and at the racks. */
const TORCH_HAND = [-0.26, 1.14, 0.3] as const;
const TORCH_DIP = 11;
const TORCH_DIP_LOOK = 3;
/** The haunts among the rows (haunts.json). */
const HISS = ['hiss_west', 'hiss_east', 'hiss_mid', 'hiss_store'] as const;
const HIDE_HINT = 'hide';
const HAUNT_POOL = '2_6_rows';
const HEART = 'sfx.2_7.beat';
const BRUSH = 'sfx.brush.fabric';
/** Peter's badge in her hand by the reader (the same grip as the dampener's box). */
const BADGE = 'model.peterhome.badge';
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
const FLAGS = ['2_6_in', '2_6_watch', '2_6_office_open', '2_6_photo', '2_6_photographed', '2_6_ringing', '2_6_picked', '2_6_locker_open', '2_6_note_read', '2_6_sync_heard', '2_6_hall'];
/** The dampener's flag (scenes.json 2_6 stealth.dampener.flag): set aside while her hands hold the phone. */
const DAMP_FLAG = '2_5_has_dampener';

export default class DepotNine extends BaseScene {
  readonly assets = [
    ...this.setAssets('depot_nine'),
    'model.depot_guard', 'model.soul_eater', 'model.apt.phone', 'model.arms.leah',
    'amb.2_6.hiss.rows', 'amb.2_6.hiss.near', 'amb.2_6.hiss.store', 'amb.2_6.charge', 'amb.2_6.yard',
    'sfx.2_6.badge', 'sfx.2_6.door.open', 'sfx.2_6.door.shut', 'sfx.2_6.locker', 'sfx.2_6.shutter',
    'sfx.2_6.ring', 'sfx.2_6.pickup', 'sfx.2_6.unfold', 'sfx.2_6.silence', 'sfx.voice.murmur',
    'model.depot.hungsuit', 'model.depot.hungsuit_hands', 'model.depot.hungsuit_legs', BADGE, HEART, BRUSH,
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
  private readonly guards = new Map<string, { model: THREE.Object3D; takes: Takes; head: THREE.Object3D | null; screens: THREE.MeshLambertMaterial[]; aim: THREE.Vector3; snap: number; rest: THREE.Quaternion }>();
  private torches!: TorchBeams;
  private torchLight: THREE.SpotLight | null = null;
  private torchOf = '';
  private torchK = 0;
  /** The suits the scene hangs itself (they can move), and her curtains in the hiding places (two a spot, in hides order). */
  rails: HangingSuits | null = null;
  private slots: Record<string, number[]> = {};
  curtains: HangingSuits | null = null;
  private readonly nook: { x: number; z: number; yaw: number }[] = [];
  private nookSpot = -1;
  private nookSide = 1;
  private nookK = 0;
  private nookSway = 0;
  private heartT = 0;
  /** The haunts drawn for this playthrough (smoke, tests). */
  haunts: RowHaunts | null = null;
  private extra!: THREE.Object3D;
  private extraTakes!: Takes;
  private odd!: THREE.Mesh;
  private oddMat!: THREE.MeshLambertMaterial;
  /** Caught: who saw her, and the seconds since (-1: not). */
  private caught: Watcher | null = null;
  private caughtT = -1;
  private badge!: THREE.Object3D;
  private entryYaw = NaN;
  private rowsK = 1;
  private eaterShriek: THREE.AnimationAction | null = null;
  private eaterHead: THREE.Object3D | null = null;
  private readonly eaterSpine: THREE.Object3D[] = [];
  private readonly eaterTeeth: THREE.Object3D[] = [];
  private readonly eaterRest: THREE.Quaternion[] = [];
  private eaterT = 0;
  private lookUp = -1;
  private lightDefTorch = { color: '#ffd8a4', angle: 0.3, intensity: 0 };
  private eater!: THREE.Object3D;
  /** Its hands on the picture's frame as it comes through (the jump). */
  private grip: FrameGrip | null = null;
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
    this.torchLight = (this.addLights(this.def.lights).get('torch_light') as THREE.SpotLight | undefined) ?? null;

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

    const tl = this.lightDef('torch_light');
    this.lightDefTorch = { color: tl.color, angle: THREE.MathUtils.degToRad(tl.angle ?? 17), intensity: tl.intensity };
    this.hangSuits(ctx);

    // the guards (StealthSystem walks them), their torches one soft mesh
    const beam = this.own(createGlowMaterial('#ffd8a4', this.n.torchOpacity, false, 'flat'));
    beam.vertexColors = true;
    this.torches = new TorchBeams(GUARDS.length, beam);
    this.ownGeometry(this.torches.mesh);
    this.scene.add(this.torches.mesh);
    for (let i = 0; i < GUARDS.length; i++) {
      const model = this.addModel('model.depot_guard', [0, 0, 0], 0, { name: GUARDS[i] });
      this.guards.set(GUARDS[i], { model, takes: new Takes(model), head: model.getObjectByName('head') ?? null, screens: this.guardScreens(model), aim: new THREE.Vector3(0, 0, 1), snap: 0, rest: model.getObjectByName('head')?.quaternion.clone() ?? new THREE.Quaternion() });
    }
    // the one that is not on any beat (rowHaunts.ts): its screens dead
    this.extra = this.addModel('model.depot_guard', [0, 0, 0], 0, { name: 'haunt_body' });
    for (const m of this.guardScreens(this.extra)) this.screenGain(m, 0);
    this.extraTakes = new Takes(this.extra);
    this.extraTakes.play(GUARD_IDLE, 0);
    this.extra.visible = false;

    // Peter's badge, for her hand at the reader
    this.badge = new THREE.Group();
    this.badge.name = 'badge_in_hand';
    const card = ctx.assets.getModel(BADGE);
    // held by its lanyard, the card hanging face to her (his name, DEPOT 9)
    card.scale.setScalar(1.7);
    card.position.set(0, 0.05, 0);
    card.rotation.set(0, 1.4, 0, 'YXZ');
    this.badge.add(card);
    this.badge.visible = false;
    this.scene.add(this.badge);

    // the eater: hidden until the scare puts it behind her
    this.eater = this.addModel('model.soul_eater', [0, 0, 0], 0);
    // its true form: no suit, no screens on it (shared/eaterBare.ts)
    bareEater(this.eater);
    this.eater.scale.setScalar(this.n.eaterScale);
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
      const shriek = clips.find((c) => c.name === EATER_SHRIEK);
      if (shriek) {
        this.eaterShriek = this.eaterMixer.clipAction(shriek);
        this.eaterShriek.setLoop(THREE.LoopOnce, 1);
        this.eaterShriek.clampWhenFinished = true;
      }
      this.eaterMixer.update(0);
    }
    this.eaterHead = this.eater.getObjectByName('head') ?? null;
    this.grip = new FrameGrip(this.eater);
    for (const n of ['spine_02', 'spine_03', 'neck_01', 'head']) {
      const b = this.eater.getObjectByName(n);
      if (b) {
        this.eaterSpine.push(b);
        this.eaterRest.push(b.quaternion.clone());
      }
    }

    for (let i = 0; i < 3; i++) {
      const b = this.eater.getObjectByName(`teeth_ring_${i}`);
      if (b) this.eaterTeeth.push(b);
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

  /** A guard's two screens on live static of its own: they flare when it has her. */
  private guardScreens(model: THREE.Object3D): THREE.MeshLambertMaterial[] {
    const list: THREE.Mesh[] = [];
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && isStaticMaterial((o as THREE.Mesh).material as THREE.Material)) list.push(o as THREE.Mesh);
    });
    return list.map((m) => this.liveScreen(m));
  }

  /** The suits on the bare rails and the two at the mouth of each hiding place; the odd screen. */
  private hangSuits(ctx: GameContext): void {
    const spots: { x: number; z: number; yaw: number }[] = [];
    for (const name of BARE_RAILS) {
      const row = this.setEntry('depot_nine', name);
      if (!row) continue;
      const a = THREE.MathUtils.degToRad(row.rotY ?? 0);
      const list: number[] = [];
      for (let k = 0; k < HANG_N; k++) {
        const lx = (k - (HANG_N - 1) / 2) * HANG_PITCH;
        list.push(spots.length);
        spots.push({ x: row.pos[0] + Math.cos(a) * lx, z: row.pos[2] - Math.sin(a) * lx, yaw: row.rotY ?? 0 });
      }
      // south to north
      list.sort((i, j) => spots[j].z - spots[i].z);
      this.slots[name] = list;
    }
    const cloth = (map: THREE.Texture | null) => this.own(createPS1Material({ map, vertexColors: true, baked: true, side: THREE.DoubleSide }));
    const light = (x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3) => this.prelight(x, y, z, nx, ny, nz, out);
    const glass = this.screenMat ?? this.own(createPS1Material({ color: '#000000', emissive: SCREEN_TINT }));
    const get = (id: string) => ctx.assets.getModel(id);
    const add = (h: HangingSuits) => {
      for (const m of [h.body, h.screens]) {
        this.ownGeometry(m);
        this.scene.add(m);
      }
      return h;
    };
    this.rails = add(new HangingSuits({ suit: get('model.depot.hungsuit'), hands: get('model.depot.hungsuit_hands'), legs: get('model.depot.hungsuit_legs') }, spots, { hands: HANG_N + 1, legs: 2 }, light, cloth, glass, 'depot:hung'));
    const drapes: { x: number; z: number; yaw: number }[] = [];
    for (const h of Object.keys(this.def.stealth?.hides ?? {})) {
      const row = this.setEntry('depot_nine', NOOKS[h] ?? '');
      const at = { x: row?.pos[0] ?? 0, z: row?.pos[2] ?? 0, yaw: row?.rotY ?? 0 };
      this.nook.push(at);
      for (const sd of [-1, 1]) drapes.push(this.drape(at, sd, 0, 1, { x: 0, z: 0, yaw: 0 }));
    }
    this.curtains = add(new HangingSuits({ suit: get('model.depot.hungsuit') }, drapes, { hands: 0, legs: 0 }, light, cloth, glass, 'depot:drapes'));
    // the screen that keeps time of its own (haunt 2_6_sync): laid over one suit's glass
    const q = this.rails.screenCount;
    const og = new THREE.BufferGeometry();
    og.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q * 3), 3));
    og.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(q * 3).fill(0.577), 3));
    og.setAttribute('uv', new THREE.BufferAttribute(quadUVs(q), 2));
    const idx: number[] = [];
    for (let i = 0; i < q; i += 4) idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    og.setIndex(idx);
    this.odd = new THREE.Mesh(og, glass);
    this.odd.name = 'depot:odd_screen';
    this.oddMat = this.liveScreen(this.odd, [0.31, 0.2, 0.83, 0.72], this.n.screenGain, '#ffbe86');
    this.odd.frustumCulled = false;
    this.odd.userData.noShadow = true;
    this.scene.add(this.odd);
  }

  /** One of the two suits at a hiding place's mouth, `k` 0 pushed aside .. 1 drawn across on the side she faces. */
  private drape(at: { x: number; z: number; yaw: number }, sd: number, k: number, side: number, out: { x: number; z: number; yaw: number }): { x: number; z: number; yaw: number } {
    const a = THREE.MathUtils.degToRad(at.yaw);
    const lx = sd * (CURTAIN.rest + (CURTAIN.drawn - CURTAIN.rest) * k);
    const lz = side * CURTAIN.out * k;
    out.x = at.x + Math.cos(a) * lx + Math.sin(a) * lz;
    out.z = at.z - Math.sin(a) * lx + Math.cos(a) * lz;
    out.yaw = at.yaw + (side > 0 ? 0 : 180 * k) + sd * (CURTAIN.restTurn + (CURTAIN.turn - CURTAIN.restTurn) * k) * (side > 0 ? 1 : -1);
    return out;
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
    this.caught = null;
    this.caughtT = -1;
    this.lookUp = -1;
    this.entryYaw = NaN;
    this.rowsK = 1;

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
    ctx.scares.target('2_6_eater', { figure: this.eater, face: this.n.eaterFace, aim: (out) => this.eaterFaceAt(out), strike: () => this.eaterT >= this.n.eaterSplitAt + 0.05, onShow: () => this.unfoldNow() });

    // what is not empty among the rows, this time
    if (this.rails) {
      const m = (name: string) => this.mark(name).pos;
      const gl = this.mark('haunt_glass');
      this.haunts = new RowHaunts(ctx, {
        collision: this.collision, rails: this.rails, slots: this.slots, body: this.extra, odd: this.odd,
        gone: ['haunt_gone_1', 'haunt_gone_2'].map((k) => ({ x: m(k)[0], z: m(k)[2] })),
        glass: { x: gl.pos[0], z: gl.pos[2], yaw: gl.yaw },
        store: { z: m('haunt_store')[2], minX: this.n.storeWest, maxX: this.n.storeEast },
        away: this.n.hauntAway, range: this.n.hauntRange,
      }, ctx.haunts.draw(HAUNT_POOL));
    }
    this.on('stealth:spotted', ({ id }) => {
      this.caught = ctx.stealth.watcher(id);
      this.caughtT = 0;
      // the captions out of the way of its face
      ctx.hud.setCaptionLow(true);
      this.hushHud(true, 'caught', 0, 'total');
    });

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

  /**
   * Black, the badge, the door; the picture comes up on Peter's badge in her hand against the green
   * reader, the door still open on the yard; her look comes round to the hall as it shuts behind her.
   */
  private async opening(ctx: GameContext): Promise<void> {
    ctx.fade.cut(1);
    ctx.input.lock('2_6:entry', { move: true, look: true });
    // nothing written on the black
    this.hushHud(true, 'entry', 0, 'total');
    this.swing('door_side', 1, 0);
    const p = ctx.player;
    const hall = p.yaw;
    const led = this.setPos('depot_nine', 'badge_reader');
    p.yaw = Math.atan2(-(led[0] + this.n.badgeAside - p.position.x), -(led[2] - p.position.z));
    p.pitch = THREE.MathUtils.degToRad(this.n.badgePitch);
    if (!(await this.wait(this.n.badgeAt))) return;
    this.playSound('badge');
    this.readerLed.emissive.setHex(0x3ce070);
    this.ledGreen = this.n.ledGreenFor;
    const arms = p.arms;
    arms.show('leah', { raise: 0 });
    void arms.play(DAMPENER_HOLD.take);
    const held = arms.attach(this.badge, DAMPENER_HOLD.socket, { blend: 0, release: 'hide' });
    if (held) this.badge.visible = true;
    if (!(await this.wait(this.n.doorOpenAt - this.n.badgeAt))) return;
    this.playSound('door_open');
    if (!(await this.wait(this.n.fadeInAt - this.n.doorOpenAt))) return;
    void ctx.fade.to(0, this.n.openingFade);
    if (!(await this.wait(this.n.badgeHold))) return;
    // the badge away, her look round to the rows
    if (held) arms.lower(DAMPENER_HOLD.lower);
    this.entryYaw = hall;
    this.hushHud(false, 'entry');
    if (!(await this.wait(Math.max(0, this.n.shutAt - this.n.fadeInAt - this.n.badgeHold)))) return;
    this.swing('door_side', 0, this.n.shutSeconds);
    this.yard?.setVolume((this.soundAt('yard').volume ?? 1) * this.n.yardShut, this.n.shutSeconds);
    if (!(await this.wait(this.n.shutSeconds))) return;
    this.playSound('door_shut');
    this.entryYaw = NaN;
    this.badge.visible = false;
    ctx.input.unlock('2_6:entry');
    ctx.flags.set('2_6_in', true);
    ctx.flags.set('2_6_watch', true);
    ctx.save.write({ scene: this.id, spawn: 'default', checkpoint: ENTRY_CHECKPOINT });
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
    // her hands full and her eyes down: nothing takes her here (the watch is back on as the phone goes down)
    ctx.flags.set('2_6_watch', false);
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
    ctx.flags.set('2_6_watch', true);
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
    this.holdDampener(ctx, true);
    ctx.input.lock('2_6:end', { move: true, look: true });
    // a call in her hand: the bars close on it, as they do on every call (and are what it comes through)
    ctx.renderer.setBars('2_6:call', true, 1.8);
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
    this.haunts?.end();
    this.extra.visible = false;
    // up off her knees, her look up to the rows still hissing across the hall
    ctx.player.state.crouched = false;
    this.lookUp = 0;
    if (!(await this.wait(this.n.pickupLook))) return;
    // and they die in front of her, all of them
    this.silence(ctx);
    if (!(await this.wait(this.n.silenceSeen))) return;
    this.raiseHand(true);
    if (!(await this.wait(Math.max(0.1, this.n.silenceBeat - this.n.silenceSeen)))) return;
    this.lookUp = -1;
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
    for (const h of [this.rails, this.curtains]) if (h) h.screens.visible = false;
    this.torches.mesh.visible = false;
    if (this.torchLight) this.torchLight.intensity = 0;
    this.torchOf = '';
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

  /** The scare shows the eater behind her: standing at its full height (its rise's last pose), a dark shape over her. */
  private unfoldNow(): void {
    this.eaterShown = true;
    this.eaterT = 0;
    setFigureGlow(this.eater, 0.4);
    // her hand drops with the turn: the phone never stands between her eyes and it
    this.lowerHand();
    if (this.eaterUnfold) {
      // risen already: she turns into it standing over her, never something getting up off the floor
      this.grip?.start();
      this.eaterUnfold.reset();
      this.eaterUnfold.play();
      this.eaterUnfold.time = this.eaterUnfold.getClip().duration;
      this.eaterMixer?.update(0);
      this.poseEater(0);
    }
  }

  /** How far through the frame it has hauled itself, 0..1, slow then all at once. */
  private throughK(t: number): number {
    const u = THREE.MathUtils.clamp((t - this.n.eaterSplitAt - 0.2) / this.n.eaterThroughFor, 0, 1);
    return u * u;
  }

  /** The middle of its face (world). */
  private eaterFaceAt(out: THREE.Vector3): THREE.Vector3 {
    if (!this.eaterHead) return out.set(this.eater.position.x, this.eater.position.y + this.n.eaterFace, this.eater.position.z);
    this.eaterHead.updateWorldMatrix(true, false);
    return out.set(0, this.n.eaterFaceUp, 0).applyMatrix4(this.eaterHead.matrixWorld);
  }

  /**
   * It stands over her, and folds down out of the dark above: the spine and neck tipped forward until its face hangs at her
   * eyes (tuning eaterStoop, over eaterStoopFrom..To), then the seam splits (A_SoulEater_Shriek
   * from eaterSplitAt). The torch's light, free now, hangs by her shoulder on its face.
   */
  private poseEater(dt: number): void {
    const n = this.n;
    const from = THREE.MathUtils.smoothstep(this.eaterT, n.eaterSplitAt - 0.12, n.eaterSplitAt + 0.16);
    this.eaterT += dt;
    // and as it splits it comes the last of the way, into her face
    let step = n.eaterReach * (THREE.MathUtils.smoothstep(this.eaterT, n.eaterSplitAt - 0.12, n.eaterSplitAt + 0.16) - from);
    // then, hauling on the frame, its open face comes out through it
    step += n.eaterThrough * (this.throughK(this.eaterT) - this.throughK(this.eaterT - dt));
    this.eater.position.x += Math.sin(this.eater.rotation.y) * step;
    this.eater.position.z += Math.cos(this.eater.rotation.y) * step;
    const m = this.eaterMixer!;
    if (this.eaterShriek && this.eaterT >= n.eaterSplitAt && !this.eaterShriek.isRunning() && this.eaterShriek.time === 0) {
      this.eaterShriek.reset();
      this.eaterShriek.time = n.eaterSplitFrom;
      this.eaterShriek.play();
      this.eaterShriek.crossFadeFrom(this.eaterUnfold!, 0.16, false);
      // on the sting it comes out of the frame, over the bars
      this.ctx.renderer.setPopOut(this.eater);
      setFigureGlow(this.eater, 0.9);
    }
    // the take's own pose under the lean (the mixer leaves an unchanged channel alone: put back what was laid over it)
    for (let i = 0; i < this.eaterSpine.length; i++) this.eaterSpine[i].quaternion.copy(this.eaterRest[i]);
    if (this.eaterShriek && this.eaterShriek.time > EATER_GAPE) this.eaterShriek.time = EATER_GAPE - 0.05;
    this.grip?.release();
    m.update(dt);
    // its rings of teeth turning against each other in the light
    for (let i = 0; i < this.eaterTeeth.length; i++) this.eaterTeeth[i].rotateY(THREE.MathUtils.degToRad(this.n.eaterTeeth) * dt * (i % 2 ? -1 : 1));
    for (let i = 0; i < this.eaterSpine.length; i++) this.eaterRest[i].copy(this.eaterSpine[i].quaternion);
    const k = THREE.MathUtils.smoothstep(this.eaterT, n.eaterStoopFrom, n.eaterStoopTo);
    if (k > 0 && this.eaterSpine.length) {
      // tipped about its own side axis, shared up the spine, the head held back up to look at her
      const yaw = this.eater.rotation.y;
      _lean.set(Math.cos(yaw), 0, -Math.sin(yaw));
      const each = THREE.MathUtils.degToRad(n.eaterStoop) * k;
      // hauled through, its head tips down over her: the lower petal drops clear of the teeth
      const tip = THREE.MathUtils.degToRad(n.eaterThroughTip) * this.throughK(this.eaterT);
      for (let i = 0; i < this.eaterSpine.length; i++) {
        const b = this.eaterSpine[i];
        const share = i === this.eaterSpine.length - 1 ? -n.eaterHeadBack : 1 / (this.eaterSpine.length - 1);
        if (!b.parent) continue;
        b.parent.getWorldQuaternion(_pq);
        // a world-axis turn in the bone's parent frame
        _q.setFromAxisAngle(_lean, each * share + (i === this.eaterSpine.length - 1 ? tip : 0));
        _q2.copy(_pq).invert().multiply(_q).multiply(_pq);
        b.quaternion.premultiply(_q2);
        b.updateWorldMatrix(false, true);
      }
    }
    // its hands are on the frame with the sting
    if (this.grip) {
      this.grip.hold(this.ctx.player.camera, 1 - 2 * BAR_SHARE, n.eaterGripAt, THREE.MathUtils.smoothstep(this.eaterT, n.eaterSplitAt - 0.1, n.eaterSplitAt + 0.05));
    }
    if (this.eaterT >= n.eaterSplitAt) {
      this.ctx.player.fovRate = 9;
      this.ctx.player.fovTarget = n.eaterFov;
    }
    const l = this.torchLight;
    if (l) {
      this.eaterFaceAt(_at);
      this.ctx.player.camera.getWorldPosition(_eye);
      _to.subVectors(_eye, _at).normalize();
      // from under and to one side of her look: every hollow of it cut out of the dark
      l.position.copy(_at).addScaledVector(_to, 0.62);
      const aside = this.eaterT < n.eaterSplitAt ? 0.42 : 0.16;
      l.position.x += _to.z * aside;
      l.position.z -= _to.x * aside;
      l.position.y -= aside * 0.8;
      l.target.position.copy(_at);
      l.target.updateMatrixWorld();
      l.color.setHex(0xc4dce8);
      l.angle = 0.9;
      // a shape out of the dark while it unfolds; the full light is kept for the face as it splits
      const up = n.eaterLightRise * THREE.MathUtils.smoothstep(this.eaterT, 0.05, 0.4);
      l.intensity = n.eaterLight * THREE.MathUtils.lerp(up, 1, THREE.MathUtils.smoothstep(this.eaterT, n.eaterSplitAt - 0.08, n.eaterSplitAt + 0.12));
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
    // (caught, every one of them flares at once and eases off)
    const flare = this.caughtT >= 0 ? (calm ? 0.35 : this.n.caughtRows) * Math.exp(-this.caughtT * 0.7) : 0;
    this.rowsK = 1 + flare;
    if (this.screenMat && !this.silenced) this.screenGain(this.screenMat, this.n.screenGain * syncPulse(this.t, this.n.screenPulsePeriod, this.n.screenPulse, calm) * this.rowsK, dt);
    // the one that keeps time of its own
    if (this.odd.visible) this.screenGain(this.oddMat, this.n.screenGain * (calm ? 1.15 : 0.2 + 1.7 * Math.abs(Math.sin(this.t * 2.3 + 1.1 * Math.sin(this.t * 0.9)))), dt);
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
    if (!Number.isNaN(this.entryYaw)) this.turnLook(this.entryYaw, 0, this.n.entryTurnRate, dt);
    if (this.lookUp >= 0) this.lookAtRows(dt);
    // the eater's take
    if (this.eaterShown && this.eaterMixer) this.poseEater(dt);
    this.updateWatch(dt, ctx);
    this.hiding(dt, ctx);
    this.teach(ctx);
    if (this.haunts && !this.silenced && ctx.flags.get('2_6_in') && ctx.state === 'playing' && this.caughtT < 0) {
      this.haunts.update(dt, ctx.stealth.watchers, !!ctx.flags.get('2_6_photographed'));
      if (this.extra.visible) this.extraTakes.update(dt * 0.25);
    }
    // first sight of the rows: her whisper
    if (!this.sawRows && !this.ending && ctx.state === 'playing' && ctx.flags.get('2_6_in')) this.lookForRows(ctx);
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

  /** Ease her look to a heading and pitch (radians). */
  private turnLook(yaw: number, pitch: number, rate: number, dt: number): void {
    const p = this.ctx.player;
    const k = 1 - Math.exp(-rate * dt);
    p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * k;
    p.pitch += (pitch - p.pitch) * k;
  }

  /** His phone in her hand, her look comes up to the rows across the hall. */
  private lookAtRows(dt: number): void {
    const m = this.mark('rows_look').pos;
    this.ctx.player.camera.getWorldPosition(_eye);
    const dx = m[0] - _eye.x;
    const dz = m[2] - _eye.z;
    this.turnLook(Math.atan2(-dx, -dz), Math.atan2(m[1] - _eye.y, Math.hypot(dx, dz)), this.n.pickupLookRate, dt);
  }

  /** What the player is told, when it matters: the dampener at the first live gate, the suits at the first gap. */
  private teach(ctx: GameContext): void {
    if (ctx.state !== 'playing' || !ctx.stealth.active || this.caughtT >= 0) return;
    const p = ctx.player.position;
    if (!ctx.stealth.dampenerOn && !ctx.flags.get('hint_dampener')) {
      for (let i = 0; i < GATES.length; i++) {
        const w = ctx.stealth.watcher(GATES[i][0]);
        if (w && Math.hypot(w.pos.x - p.x, w.pos.z - p.z) < this.n.teachGate) ctx.hud.hint(DAMPENER_HINT);
      }
    } else if (!ctx.flags.get('hint_hide')) {
      const list = ctx.stealth.hideSpots;
      for (let i = 0; i < list.length; i++) if (Math.hypot(list[i].x - p.x, list[i].z - p.z) < this.n.teachHide) ctx.hud.hint(HIDE_HINT);
    }
  }

  /**
   * In among the suits: the two at the gap drawn across in front of her with a slit to see by, a brush
   * of cloth, the picture closing in and, with a guard near, her heart, faster as it comes.
   */
  private hiding(dt: number, ctx: GameContext): void {
    const h = ctx.stealth.hide;
    const cur = this.curtains;
    if (!cur) return;
    const tucked = h.tucked && !this.silenced;
    if (tucked && h.spot !== this.nookSpot && this.nookK <= 0) {
      this.nookSpot = h.spot;
      const at = this.nook[h.spot];
      ctx.player.camera.getWorldDirection(_fwd);
      const a = THREE.MathUtils.degToRad(at.yaw);
      this.nookSide = _fwd.x * Math.sin(a) + _fwd.z * Math.cos(a) >= 0 ? 1 : -1;
      ctx.audio.play(BRUSH, { volume: 0.7 });
      this.nookSway = 1;
      this.heartT = 0;
    }
    const want = tucked && h.spot === this.nookSpot ? 1 : 0;
    const was = this.nookK;
    if (this.nookSpot >= 0) {
      this.nookK = want ? Math.min(1, was + dt / this.n.drapeSeconds) : Math.max(0, was - dt / this.n.drapeSeconds);
      this.nookSway = Math.max(0, this.nookSway - dt / 2.4);
      if (this.nookK !== was || this.nookSway > 0) {
        const k = THREE.MathUtils.smootherstep(this.nookK, 0, 1);
        for (let j = 0; j < 2; j++) {
          const i = this.nookSpot * 2 + j;
          const s = cur.suits[i];
          this.drape(this.nook[this.nookSpot], j ? 1 : -1, k, this.nookSide, s);
          // still swinging on its hanger
          s.lean = 0.07 * this.nookSway * this.nookSway * Math.sin(this.t * 5.2 + j * 1.9);
          cur.slide(i);
        }
      }
      if (this.nookK <= 0 && !want) this.nookSpot = -1;
    }
    // the guard nearest her, heard in her own chest
    let near = Infinity;
    if (tucked) for (let i = 0; i < GUARDS.length; i++) near = Math.min(near, ctx.stealth.watcher(GUARDS[i])?.distance ?? Infinity);
    const fear = tucked ? THREE.MathUtils.clamp(1 - (near - 1.2) / this.n.heartRange, 0, 1) : 0;
    ctx.renderer.setVignetteShare?.('2_6:hide', this.nookK * (0.12 + 0.3 * fear));
    if (fear > 0 && ctx.state === 'playing' && this.caughtT < 0) {
      this.heartT -= dt;
      if (this.heartT <= 0) {
        this.heartT = 1.15 - 0.6 * fear;
        ctx.audio.play(HEART, { volume: this.n.heartVolume * (0.35 + 0.65 * fear), noCaption: true });
      }
    }
  }

  /** The guards' takes, torches and glow; the gates' fields by state; the beat when one has her. */
  private updateWatch(dt: number, ctx: GameContext): void {
    const st = ctx.stealth;
    const p = ctx.player.position;
    const calm = !!ctx.settings.get('reduceFlashing');
    ctx.player.camera.getWorldPosition(_eye);
    if (this.caughtT >= 0) this.caughtT += dt;
    let near = '';
    let nearD = this.n.torchLightRange;
    let gi = 0;
    for (const [id, g] of this.guards) {
      const w = st.watcher(id);
      const slot = gi++;
      if (!w) continue;
      const d = Math.hypot(g.model.position.x - p.x, g.model.position.z - p.z);
      if (!g.model.visible) {
        if (!this.silenced) this.torches.off(slot);
        continue;
      }
      g.takes.play(w.moving ? GUARD_WALK : GUARD_IDLE, 0.35);
      // the head as the take has it (the mixer leaves an unchanged channel alone), then turned
      if (g.head) g.head.quaternion.copy(g.rest);
      g.takes.update(dt);
      if (g.head) g.rest.copy(g.head.quaternion);
      setFigureGlow(g.model, 1 - THREE.MathUtils.smoothstep(d, 1.5, 3.2));
      const has = this.caughtT >= 0 && this.caught === w;
      // its screens: up with its suspicion, blazing when it has her
      const blaze = has ? (calm ? 1.6 : 3.4) * (calm ? 1 : 0.86 + 0.14 * Math.sin(this.t * 41)) : 1 + 0.9 * w.meter;
      for (let i = 0; i < g.screens.length; i++) this.screenGain(g.screens[i], this.n.guardScreen * blaze, dt);
      this.turnHead(g, w, has, dt);
      if (!this.silenced) this.aimTorch(g, w, slot, has, dt);
      // the one real beam goes with the guard nearest her
      if (d < nearD - (id === this.torchOf ? 1.5 : 0)) {
        nearD = d;
        near = id;
      }
    }
    if (this.silenced) return;
    this.lightTorch(near, dt, calm);
    const roar = this.caughtT >= 0 ? 1 + this.n.caughtRoar * Math.exp(-this.caughtT * 0.8) : 1;
    if (this.caughtT >= 0) for (let i = 0; i < 4 && i < this.beds.length; i++) this.beds[i].setVolume((this.soundAt(HISS[i]).volume ?? 1) * roar, 0.06);
    const on = st.active;
    for (let i = 0; i < GATES.length; i++) {
      const m = this.gateMats.get(GATES[i][1]);
      const w = st.watcher(GATES[i][0]);
      if (!m || !w) continue;
      const s = w.state;
      const has = this.caughtT >= 0 && this.caught === w;
      m.emissive.setHex(s === 'alerted' ? 0xe03a28 : s === 'suspicious' ? 0xe0a040 : 0x4fb8b0);
      const pulse = s === 'unaware' || calm ? 1 : 0.75 + 0.25 * Math.sin(this.t * 12);
      m.opacity = (has ? 0.6 : !on ? 0.06 : w.dampened ? 0.05 : 0.2 + 0.25 * w.meter) * pulse;
    }
  }

  /** A guard's head: up and round to her the moment it is sure, faster than its body; over on one side as it looks. */
  private turnHead(g: { head: THREE.Object3D | null; snap: number; model: THREE.Object3D }, w: Watcher, has: boolean, dt: number): void {
    const to = has ? 1 : w.state === 'suspicious' ? 0.45 : 0;
    g.snap += (to - g.snap) * (1 - Math.exp(-(has ? 26 : 5) * dt));
    if (g.snap < 0.01 || !g.head?.parent) return;
    g.head.getWorldPosition(_at);
    const a = w.state === 'unaware' ? 0 : Math.atan2(_eye.x - _at.x, _eye.z - _at.z) - g.model.rotation.y;
    const turn = THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.45, 1.45);
    g.head.parent.getWorldQuaternion(_pq);
    _q.setFromAxisAngle(_to.set(0, 1, 0), turn * g.snap);
    _q2.copy(_pq).invert().multiply(_q).multiply(_pq);
    g.head.quaternion.premultiply(_q2);
    // tipped over: nothing that has a neck looks like that
    const yaw = g.model.rotation.y + turn * g.snap;
    _q.setFromAxisAngle(_to.set(Math.sin(yaw), 0, Math.cos(yaw)), (has ? 0.42 : 0.3) * g.snap);
    _q2.copy(_pq).invert().multiply(_q).multiply(_pq);
    g.head.quaternion.premultiply(_q2);
  }

  /** Where a guard's torch points: along its look, dipped at the floor; into the racks at a stop; onto her when it has seen something. */
  private aimTorch(g: { aim: THREE.Vector3; model: THREE.Object3D }, w: Watcher, slot: number, has: boolean, dt: number): void {
    const yaw = g.model.rotation.y;
    const c = Math.cos(yaw);
    const n = Math.sin(yaw);
    _at.set(w.pos.x + c * TORCH_HAND[0] + n * TORCH_HAND[2], w.pos.y + TORCH_HAND[1], w.pos.z - n * TORCH_HAND[0] + c * TORCH_HAND[2]);
    const look = (w.look * Math.PI) / 180;
    const dip = ((w.walker?.looking ? TORCH_DIP_LOOK : TORCH_DIP) * Math.PI) / 180;
    _dir.set(Math.sin(look) * Math.cos(dip), -Math.sin(dip), Math.cos(look) * Math.cos(dip));
    if (w.inView && (w.state !== 'unaware' || w.meter > 0.2)) _dir.subVectors(_eye, _at).setY(_eye.y - 0.25 - _at.y).normalize();
    // sure of her, it lets the torch hang: its own screen does the looking
    if (has) _dir.set(Math.sin(look) * 0.35, -0.94, Math.cos(look) * 0.35).normalize();
    g.aim.lerp(_dir, 1 - Math.exp(-(has ? 18 : 6) * dt)).normalize();
    const far = w.def.torch?.range ?? 6;
    const hit = this.collision.raycast(_at, g.aim, far, true);
    const len = hit ? hit.dist : far;
    const floor = g.aim.y < -0.02 ? _at.y / -g.aim.y : -1;
    this.torches.set(slot, _at, g.aim, len, 0.17, has ? Math.max(0.25, 1 - this.caughtT * 2.5) : 1, _eye, floor > 0 && floor <= len ? floor : -1);
  }

  /** The one real torch light: on the nearest guard's beam; caught, it is that guard's screen, full in her face and on everything round it. */
  private lightTorch(near: string, dt: number, calm: boolean): void {
    const l = this.torchLight;
    if (!l) return;
    if (this.caughtT >= 0 && this.caught?.kind === 'guard') {
      const w = this.caught;
      _to.subVectors(_eye, w.eye).setY(0).normalize();
      l.position.copy(w.pos).addScaledVector(_to, 0.34);
      l.position.y = 1.34;
      l.target.position.set(w.pos.x + _to.x * 0.1, 1.72, w.pos.z + _to.z * 0.1);
      l.position.addScaledVector(_to, 0.36);
      l.color.setHex(0xcfe6ee);
      l.angle = 1.0;
      l.intensity = this.n.caughtLight * Math.min(1, this.caughtT / (calm ? 0.4 : 0.07)) * (calm ? 0.6 : 0.85 + 0.15 * Math.sin(this.t * 37));
    } else {
      const def = this.lightDefTorch;
      if (near !== this.torchOf) {
        this.torchK = Math.max(0, this.torchK - dt / 0.25);
        if (this.torchK <= 0) this.torchOf = near;
      } else this.torchK = Math.min(1, this.torchK + dt / 0.4);
      const g = this.guards.get(this.torchOf);
      const w = this.ctx.stealth.watcher(this.torchOf);
      if (g && w) {
        const c = Math.cos(g.model.rotation.y);
        const n = Math.sin(g.model.rotation.y);
        l.position.set(w.pos.x + c * TORCH_HAND[0] + n * TORCH_HAND[2], w.pos.y + TORCH_HAND[1], w.pos.z - n * TORCH_HAND[0] + c * TORCH_HAND[2]).addScaledVector(g.aim, 0.1);
        l.target.position.copy(l.position).addScaledVector(g.aim, 4);
        l.color.set(def.color);
        l.angle = def.angle;
        l.intensity = def.intensity * this.torchK;
      } else l.intensity = 0;
    }
    l.target.updateMatrixWorld();
  }

  /** Caught, and back at a checkpoint without a reload (StealthSystem): the beat's pieces put back, the world as she left it. */
  respawn(ctx: GameContext): void {
    this.caught = null;
    this.caughtT = -1;
    ctx.hud.setCaptionLow(false);
    this.hushHud(false, 'caught');
    ctx.audio.uncaption('sfx.stealth.spotted');
    for (let i = 0; i < 4 && i < this.beds.length; i++) this.beds[i].setVolume(this.soundAt(HISS[i]).volume ?? 1, 0.1);
    for (const [, g] of this.guards) {
      g.snap = 0;
      g.takes.play(GUARD_IDLE, 0);
    }
    this.torchOf = '';
    this.torchK = 0;
    this.haunts?.respawn();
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
    this.extraTakes.dispose();
    this.haunts = null;
    ctx.renderer.setVignetteShare?.('2_6:hide', 0);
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
  ['badgeAt', 0.7], ['doorOpenAt', 1.5], ['fadeInAt', 1.9], ['openingFade', 1.0], ['shutAt', 5.0], ['shutSeconds', 1.2],
  ['doorOpenDeg', 78], ['ledGreenFor', 4.2], ['seeRange', 15], ['seeDeg', 24], ['whisperDelay', 0.6],
  ['screenGain', 0.6], ['screenPulse', 0.22], ['screenPulsePeriod', 3.4], ['yardShut', 0.15],
  ['officeDoorDeg', 92], ['officeDoorSeconds', 1.3], ['lockerDeg', 105], ['lockerSeconds', 0.8], ['noteHold', 5.0], ['noteAway', 2.5],
  ['photoRaise', 1.0], ['manifestRead', 3.4], ['photoLook', -38], ['photoLookRate', 3.0],
  ['ringAfter', 4.0], ['ringRestoreAfter', 2.5], ['ringCaptionEvery', 6.4], ['phoneNear', 5.0],
  ['silenceBeat', 2.0], ['eaterFace', 2.05], ['endBlack', 1.5], ['torchOpacity', 0.5], ['torchLightRange', 13], ['guardScreen', 0.9],
  ['badgeHold', 2.0], ['badgeAside', 0.1], ['badgePitch', -9], ['entryTurnRate', 2.6], ['teachGate', 6], ['teachHide', 2.4],
  ['drapeSeconds', 0.4], ['heartRange', 6.5], ['heartVolume', 0.6],
  ['caughtRows', 1.6], ['caughtRoar', 2.2], ['caughtLight', 9],
  ['hauntAway', 0.6], ['hauntRange', 9], ['storeWest', 10.8], ['storeEast', 25.2],
  ['pickupLook', 1.0], ['pickupLookRate', 5], ['silenceSeen', 0.7],
  ['eaterFaceUp', 0.12], ['eaterLightRise', 0.14], ['eaterScale', 1.25], ['eaterReach', 0.08], ['eaterThrough', 0.16], ['eaterThroughTip', 25], ['eaterThroughFor', 0.75], ['eaterGripAt', 0.85], ['eaterStoop', 62], ['eaterFov', 46], ['eaterTeeth', 260], ['eaterStoopFrom', 0.25], ['eaterStoopTo', 0.95], ['eaterHeadBack', 0.6], ['eaterSplitAt', 1.15], ['eaterSplitFrom', 0.1], ['eaterLight', 6], ['phoneScale', 1.15],
];
