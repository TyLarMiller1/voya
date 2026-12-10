import * as THREE from 'three';
import { BaseScene, cellOf } from '../core/BaseScene';
import { MAIN_STREET_PORTALS, MAIN_STREET_STAND, MAIN_STREET_ZONES, PY, placeMainStreet } from './blocks/mainStreet';
import { CityLife } from './blocks/cityLife';
import { stripBeyond, stripUnseen } from './blocks/stripHidden';
import { CB_MAXX, CB_MAXY, CB_MAXZ, CB_MINX, CB_MINY, CB_MINZ, CULL_STRIDE, ViewCuller, personRecord } from './blocks/viewCull';
import { CellDraw } from './blocks/cellDraw';
import { ThreatPresence } from './shared/ThreatPresence';
import { sideStepOffset } from './blocks/walkerStep';
import { Takes } from './flat/cast';
import type { BoxCollider } from '../core/Collision';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';
import { threatDb } from '../audio/threatCurve';
import { bakeEmitters } from '../rendering/lighting';
import type { BakeEmitterDef } from '../data/schema';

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
 * placeSet('main_street') (src/data/sets.json) and batched one draw call per texture per
 * 6 m cell of pivots (the set's `cullCell`). Every street runs on past its barriers and
 * ends in a building across it (the set's `far_*` rows): from anywhere Leah can stand,
 * every sightline closes on the city.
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
 * `{ id, sequence, pos, reach, cone, halfWidth?, height? }` on entry and `1_1b.spot_exit` on
 * exit; `pos` is the thing's world position, metres, its base for a low thing with `height`):
 * while Leah is inside a zone, its line plays once she comes within `reach` m of `pos`
 * (horizontal; 0 = never) with it in frame (on screen within NEAR_FRAME of the edges:
 * "that step" was said while the step was out of frame, walked past at reach). A low
 * thing tests its whole height (`height` m up from `pos`: its base or its top in frame;
 * the corner store's step, 0.34 m high, sat ~40 degrees under a level eye line inside the
 * old 1.7 m reach, so a natural walk up the footway never framed it and the line that first
 * names Peter went unsaid; with its top tested and a 3.2 m reach it is framed, ahead and low,
 * as she comes up to it looking where she walks), or
 * looks at it (view-cone dot > `cone`) with a clear line of sight to its centre or to
 * either end of it (`halfWidth` m either side, across the view: a thin pole in front
 * of a 6 m billboard does not hide the billboard). `frame` (NDC margin) replaces the cone
 * with "on screen", and `minDist` (m) allows the look only from that far off: Okoye's
 * sign is remarked on from across the street with the missing R in frame, never from
 * the step under it (`reach` 4.5 used to fire it at the door, sign out of
 * view). Never forced: walk past without looking and it stays unsaid. One at a time;
 * each plays once per visit to the scene.
 *
 * The still figure: hidden until Leah reaches the corner (`1_1b.figure_arm`),
 * then it is simply there, across Main Street on the kerb by the lamp a few doors
 * short of Okoye's (scenes.json 1_1b mark `figure`), the moment she is not looking
 * at its mark. Every way to the shop's door passes it: about 8.5 m from the south
 * footway opposite (its far caption), 5-6 m mid-road on the crossing to the door, 4.5 m
 * on the north kerb; the scaffold, the lamp and the bin leave the north footway past it
 * a lane she has to choose to take (it stood 9.4 m off the route, its static
 * ~40 dB down, and read as one more citizen). Nothing moves while she watches it: no
 * idle, no breath, no head turn, no step; but whenever she is not looking it has turned
 * to face her, so every glance back finds it squared to her. Its screens run brighter and
 * colder than any citizen's (FIG_SCREEN_*; the citizens' screens are dimmed in their
 * models), and no citizen stands near it (the bus stop's is 14 m west; walkers only
 * pass), and the north kerb's parked car stands west of the lamp so nothing hides it from
 * the corner onto Main. The first time she sees it the birds stop (and stay stopped). Its
 * presence (static on the eaters' curve with occlusion, the step dip, the low
 * caption band, the snow, its own glow) is a ThreatPresence. Once she has crossed
 * Main Street (`1_1b.crossed`, scenes.json trigger `1_1b_crossed`) and is not
 * looking, it is gone; the footway where it stood is empty when she glances back.
 *
 * Citizens (scenes.json 1_1b `paths` citizen_a/b/c, marks citizen_*; model.citizen.*): three walk a footway path (a polyline,
 * ping-pong: at an end they stand a while, then walk back), one stands at the bus
 * stop on its idle. A walker plays its model's walk take (`A_Citizen_Walk`, an
 * in-place cycle authored for WALK_CLIP_SPEED 0.86 m/s, played at speed / 0.86 while
 * it moves) and its idle (`A_Citizen_Idle`) while it stands, cross-faded; a model
 * without a walk take gets a stiff procedural gait from the rest pose. Each carries a soft static loop
 * (no threat curve) and a soft moving collider. Leah in its way: it stops dead,
 * facing her; after BLOCK_PATIENCE s it steps aside (to the side away from her, if
 * that lane is clear of colliders and of her), and if it cannot, or she blocks it
 * again, it turns back; it never moves sideways to within WALK_NEAR (1.1 m) of her,
 * and drifts back onto its line only once past her. Before any of that it reads her from
 * AVOID_AHEAD (4.5 m) out and eases aside while it walks, to pass at PASS_CLEAR (1.4 m
 * centres, about a metre of air), never off the footway. It never stands its ground:
 * nobody can be trapped (smoke walkToWorkFixes: stand in the way on every path; and
 * walkers pass a walking or standing Leah with >= PASS_MIN between centres).
 *
 * Sound: a too-quiet day city. Wind and wires, traffic that never arrives, a
 * PA far off now and then (never twice the same: interval, rate, offset, place
 * and level vary), bird chirps over the roofs until the figure is seen, the
 * street door shutting behind her at the start (about a heavy step),
 * the shop door's latch (on the storefront cutscene's cut). Footsteps on wet concrete;
 * puddles are water.
 *
 * Okoye's storefront (it used to end the walk on two dark slabs): the kit's
 * SM_OkoyeRepair has a display window 0.85 m deep (sets and radios on a baize bed and a
 * shelf, the lit shop painted behind them) and a real door (an oxblood timber leaf, kick
 * plate, letterbox, brass pull, a glass panel with the OPEN card behind it and the aisle
 * beyond). This scene lights it: prelight() bakes sets.json main_street `bake.day` (the
 * shop's lamps behind the glass and their warm spill on the footway) into the block's
 * vertices, and scenes.json 1_1b light `window` (the fourth light: sky, sun, the lightbox,
 * the window) is the same light on whatever moves in front of it.
 *
 * End: the door (`1_1b_okoye_door`, emits `1_1b.enter_shop`) locks input, lets the
 * Okoye line finish if it is being spoken, then plays cutscene `1_1b_enter`: a held wide
 * of the storefront from the middle of the road (the lit window, the sign, Leah at the
 * door: her body, model.leah, her suit's screens off by day), a cut on the latch to the
 * glass over her shoulder, the fade to black, and its `scene` event to 1.2 (autosaved on
 * arrival). The bell is not rung here: it rings once, on the far side of the cut, as the
 * door swings shut behind her in 1.2 (okoyeShop.ts enter): one door, one bell.
 * Its shots stay clean: while it holds the screen no walker inside the cutscene camera's
 * frustum is drawn (cull()); a walker crosses the frustum's edge off screen, so nothing pops.
 * Unreal: a Level Sequence (DT_CutsceneEvents) started by the door's interaction; the walkers'
 * actors hidden in the shots by the sequence's visibility track or a frustum check on its camera.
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
/** The still figure: scenes.json 1_1b mark `figure` (the north kerb by the lamp, three doors short of Okoye's). */
/**
 * A passing citizen's static at 1 m (linear volume): soft, ~8 dB under a threat at that
 * distance. Measured at the output: M -27 at 1.5 m over the street bed (S -31).
 */
let CITIZEN_VOL = 0.2;
/**
 * The still figure's static over the eaters' curve: the street's short, thin reverb
 * (scenes.json 1_1b reverb 'street') gives it ~2.5 dB less body than the test room's, so it is made
 * up here to land on the loudness table (threat at 2 m: M -12..-14).
 */
let FIG_GAIN = 1.3;
/** Its screen snow at arm's length (the test room's is 0.12: daylight washes it a little). */
let FIG_SNOW = 0.1;
/**
 * Its two screens (liveScreen, a material of the scene's own): brighter and colder than a
 * citizen's (theirs are dimmed in the model, screenGain extras ~0.5), so in the flat day it
 * is the one screen on the street that reads lit from across the road.
 */
const FIG_SCREEN_GAIN = 1.45;
const FIG_SCREEN_TINT = '#dce8ff';
/**
 * Its static is captioned as soon as it is heard (only "[Static roars]" inside
 * ~3 m was, and the route passes 7-10 m off it): "[Faint static, across the street]"
 * (subtitles.json `sfx.static.suit.far`, threat priority) once the eaters' curve puts it
 * within FAR_CAPTION_DB of its 2 m level (about 9.3 m: M ~-42 LUFS, where it starts to show
 * between her steps over the street bed after the birds have stopped) with nothing solid in
 * between; once per approach, re-armed when it has fallen under FAR_REARM_DB (~10.6 m) or the
 * figure has gone. The near caption is ThreatPresence's, shown through `onNear` so the scene
 * keeps its remover: when the figure goes (its static falls ~20 dB in under a second) both
 * threat captions come down with it (dropThreatCaptions), never claiming a roar over silence.
 */
let FAR_CAPTION_DB = -30;
let FAR_REARM_DB = -40;
/** How long the far caption waits after "[The birds stop]" (its caption's time, subtitles.json: 3 s). */
const BIRDS_STOP_HOLD = 3;
const LOCK_OWNER = 'scene:1_1b';
/*
 * The street door shutting behind her at the start is scenes.json 1_1b sound `door_shut`
 * (DT_SoundEmitters: foley.ts `doorStreet`, levelled on its buffer to M -25). L r2 measured it
 * at audio.outputNode: at its old buffer level (M -43.7) and 0.5 it landed about M -45, lost
 * under the street bed (S about -31). Played at its 0.75 on the walk's entry: M -22.7..-22.8
 * (hp180 -24.2), peak -6.1 dBFS, about 8 LU over the bed (S -30.7..-30.9) over three runs: about
 * a heavy step (target M -22..-24). Entering, the scene's reverb is still the default room's,
 * which carries ~2 dB more than a replay in the settled street (about M -25 at this volume).
 */
/** The storefront shot that hands the walk over to 1.2 (cutscenes.json). */
const ENTER_CUTSCENE = '1_1b_enter';
/** Leah's suit by day: worn, switched off (its screens dark glass; 1.4's value). */
const LEAH_SCREEN = { gain: 0.12, tint: '#7c8284' };
/** The sequence the Okoye sign spot plays: the door waits for it (enterShop). */
const OKOYE_LINE = '1_1b_okoye';
/** The longest the door waits for that line before it goes in anyway (s). */
let OKOYE_LINE_WAIT = 8;
/**
 * Budget (smoke walkToWorkFixes sweeps it: the route and every reachable edge, 8 yaws x 2
 * pitches, the figure shown, the walkers held): peak under 42k triangles and 130 draw calls.
 */
/**
 * People are culled this much (m of view depth) short of the fog's far end, where the fog
 * leaves ~7 % of them (fog near 10, far 40): an unnoticeable step for ~3k triangles each.
 */
let PEOPLE_FOG_MARGIN = 2.5;
/**
 * The neighbours who stand on Leah's own block (every stander after the bus stop's) are drawn only
 * this near (m, view depth): they are for her street, and from Main Street, 30 m+ off in the fog,
 * they only cost triangles (the route's budget sweep).
 */
let BLOCK_STANDER_FAR = 24;
/** A memory spot reached at `reach` must be on screen within this NDC margin. */
let NEAR_FRAME = 0.95;
/** The street's beds (linear volumes): wind, the wires, the traffic that never arrives. */
const BED = { wind: 0.2, wires: 0.014, traffic: 0.16 };
/** The PA far off: the first one after PA_FIRST + up to PA_FIRST_SPREAD s, then every PA_GAP + up to PA_GAP_SPREAD s. */
let PA_FIRST = 18;
let PA_FIRST_SPREAD = 22;
let PA_GAP = 40;
let PA_GAP_SPREAD = 80;
/**
 * The beds' captions are paced (seven in the first 45 s, often two at once): each
 * bed is captioned once per scene (subtitles.json oncePerScene, the PA too), the first not
 * before AMB_CAPTION_FIRST s (the street door's own caption has gone by then), each one
 * AMB_CAPTION_GAP s after the last, and never while another sound caption is up. A bed that is
 * due waits its turn (wind, then birds, traffic, the PA when it first sounds). "[The birds
 * stop]" is the one that matters: threat priority, and it takes down any bed caption on screen.
 */
let AMB_CAPTION_FIRST = 3.5;
const AMB_WIND = 1;
const AMB_BIRDS = 2;
const AMB_TRAFFIC = 4;
const AMB_PA = 8;
/** Caption ids by bit (AMB_WIND = bit 0 ...). */
const AMB_IDS = ['amb.street.wind', 'sfx.bird.chirp', 'amb.street.traffic', 'amb.street.pa'];
let AMB_CAPTION_GAP = 14;

/**
 * The scene's design numbers live in scenes.json 1_1b `tuning` (DT_SceneTuning, with units and
 * notes); the module values above are their fallbacks. WalkToWork.load() reads every one once
 * (BaseScene.tuningValue) before anything uses them; per-frame code reads the module bindings.
 */
function applyTuning(v: (key: string, fallback: number) => number): void {
  CITIZEN_VOL = v('citizenVolume', CITIZEN_VOL);
  FIG_GAIN = v('figureGain', FIG_GAIN);
  FIG_SNOW = v('figureSnow', FIG_SNOW);
  FAR_CAPTION_DB = v('farCaptionDb', FAR_CAPTION_DB);
  FAR_REARM_DB = v('farRearmDb', FAR_REARM_DB);
  OKOYE_LINE_WAIT = v('okoyeLineWait', OKOYE_LINE_WAIT);
  PEOPLE_FOG_MARGIN = v('peopleFogMargin', PEOPLE_FOG_MARGIN);
  BLOCK_STANDER_FAR = v('blockStanderFar', BLOCK_STANDER_FAR);
  NEAR_FRAME = v('spotNearFrame', NEAR_FRAME);
  BED.wind = v('bedWind', BED.wind);
  BED.wires = v('bedWires', BED.wires);
  BED.traffic = v('bedTraffic', BED.traffic);
  PA_FIRST = v('paFirst', PA_FIRST);
  PA_FIRST_SPREAD = v('paFirstSpread', PA_FIRST_SPREAD);
  PA_GAP = v('paGap', PA_GAP);
  PA_GAP_SPREAD = v('paGapSpread', PA_GAP_SPREAD);
  AMB_CAPTION_FIRST = v('ambCaptionFirst', AMB_CAPTION_FIRST);
  AMB_CAPTION_GAP = v('ambCaptionGap', AMB_CAPTION_GAP);
  AVOID_AHEAD = v('walkerAvoidAhead', AVOID_AHEAD);
  PASS_CLEAR = v('walkerPassClear', PASS_CLEAR);
  PASS_MIN = v('walkerPassMin', PASS_MIN);
  PASS_LADDER[0] = PASS_CLEAR;
  PASS_LADDER[1] = (PASS_CLEAR + PASS_MIN) / 2;
  PASS_LADDER[2] = PASS_MIN;
  BLOCK_SIDE = WALK_NEAR = PASS_MIN;
  BLOCK_AHEAD = v('walkerBlockAhead', BLOCK_AHEAD);
  BLOCK_AHEAD_TOWARD = v('walkerBlockAheadToward', BLOCK_AHEAD_TOWARD);
  BLOCK_PATIENCE = v('walkerBlockPatience', BLOCK_PATIENCE);
  BLOCK_PATIENCE_TOWARD = v('walkerBlockPatienceToward', BLOCK_PATIENCE_TOWARD);
  LANE_LOOK = v('walkerLaneLook', LANE_LOOK);
  WALK_WAIT_MAX = v('walkerWaitMax', WALK_WAIT_MAX);
  WALK_OFF_MAX = v('walkerSideStepMax', WALK_OFF_MAX);
  WALK_SIDE_SPEED = v('walkerSideStepSpeed', WALK_SIDE_SPEED);
  WALK_STAND = v('walkerStandAtEnd', WALK_STAND);
}

/**
 * The people of the day street (scenes.json 1_1b): three walkers on `paths` (citizen_a/b/c:
 * a footway polyline in the block's frame, kept >= 0.3 m off every collider, their body is
 * 0.28 m round; `start` m along it at the scene's start; `speed` m/s; `model`) and the
 * citizens who stand, each on a mark named `citizen_*`: the bus stop's (`citizen_bus`, in the
 * shelter, between the bench and its end panel, out of the footway's lane) and, on Leah's own
 * block (the first street of the game had nobody on it), a neighbour on the top of
 * the stoop across the road and one at the laundry's door, far side, too still in the grey.
 * They stand on their idle, their screens dimmed in their models, each with a soft static loop.
 */
interface CitizenDef {
  model: string;
  points: [number, number, number][];
  speed: number;
  start: number;
}

/**
 * Passing room (walkers brushed past at shoulder distance, 0.97 m centres, and
 * side-stepped off the kerb). A walker reads Leah from AVOID_AHEAD m out: if its line would
 * pass her nearer than PASS_CLEAR (centres: about a metre of air between shoulders) it eases
 * aside, away from her, while it walks on (slower), to pass at PASS_CLEAR; where the footway
 * leaves no such lane it takes at least PASS_MIN, or stops short and gives way (BLOCK_*).
 * It never leaves the footway (ROOM_STEP: a kerb's drop is not "room").
 */
let AVOID_AHEAD = 4.5;
let PASS_CLEAR = 1.4;
let PASS_MIN = 1.1;
const ROOM_STEP = 0.06;
/** The berths a walker tries, widest first (centres, m). */
const PASS_LADDER = new Float64Array([PASS_CLEAR, 1.25, PASS_MIN]);
/** A walker stops when Leah is this far ahead of it (centres, m) and within BLOCK_SIDE of its line. */
let BLOCK_AHEAD = 2.0;
let BLOCK_SIDE = PASS_MIN;
/** ...and sooner, turning back almost at once, when she is walking at it (s, m). */
let BLOCK_AHEAD_TOWARD = 3.0;
let BLOCK_PATIENCE_TOWARD = 0.2;
/** How far ahead (m) a walker off its line checks its lane. */
let LANE_LOOK = 0.7;
/** Longest it stands off its line for a clear lane before it gives up and turns back (s). */
let WALK_WAIT_MAX = 2.5;
/** Seconds it stands, blocked, before it steps aside or turns back ("about 1.2 s"). */
let BLOCK_PATIENCE = 1.2;
/** A side-step: at most WALK_OFF_MAX metres off its line, taken at WALK_SIDE_SPEED m/s. */
let WALK_OFF_MAX = 1.8;
let WALK_SIDE_SPEED = 0.9;
/** Its body (collider half-size) and the room it wants round it (m). */
const WALK_R = 0.28;
const WALK_CLEAR = 0.32;
/** Seconds it stands at an end of its path (plus up to 4 s) before it walks back, unseen. */
let WALK_STAND = 6;
/** Turning (rad/s). */
const WALK_TURN = 4;

const _v = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _ax = new THREE.Vector3(1, 0, 0);
const _box = new THREE.Box3();
/** The storefront cutscene's camera frustum (walkers inside it are held out of the shot) and its scratch. */
const _frustum = new THREE.Frustum();
const _projView = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _pt = new THREE.Vector3();


interface Spot {
  id: string;
  sequence: string;
  pos: V3;
  reach: number;
  cone: number;
  halfWidth?: number;
  /** Instead of the cone: the thing must be on screen, NDC within this margin (|x|, |y|). */
  frame?: number;
  /** The look check only from at least this far off (horizontal m): a sign is read from across the street, not from under it. */
  minDist?: number;
  /** Its height (m) above `pos`: the in-frame test at reach takes its base or its top (a step, a kerb). */
  height?: number;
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

/**
 * One walker. Its per-frame numbers live in a Float64Array `f` (slots W_*), which the per-frame
 * code indexes directly; the accessors of the same names are for setup and tests. On a plain
 * object V8 boxed the doubles written and passed every frame (heap sampling measured
 * 536 KB in 8 s of updateWalkers, ~1.1 KB a frame; now ~90 KB, what is left being the double
 * arguments of Collision.groundAt). dir, mode and steps are small integers. Fields:
 * px/pz/cum/len: path vertices, cumulative lengths, total; s: metres along it; dir: 1 toward
 * the last point, -1 back; speed (m/s); phase: gait cycle (0..1); rate: its takes' playback
 * rate this frame; mode: 0 walking, 1 standing at an end, 2 stopped for Leah; standT/standFor
 * at an end; blockT: stopped for her; waitT: off its line waiting for a clear lane (WALK_WAIT_MAX
 * and it turns back); steps: side-steps this meeting (two and it turns back); off/offTo:
 * lateral offset off the path (m, + = its left), now and wanted; yaw, x, z, y: its pose;
 * vol: the citizen static's last volume (sent only when it moves).
 */
/** Slots of Walker.f (its per-frame numbers; the accessors of the same names read them). */
const W_LEN = 0;
const W_S = 1;
const W_SPEED = 2;
const W_PHASE = 3;
const W_RATE = 4;
const W_STANDT = 5;
const W_STANDFOR = 6;
const W_BLOCKT = 7;
const W_WAITT = 8;
const W_OFF = 9;
const W_OFFTO = 10;
const W_YAW = 11;
const W_X = 12;
const W_Z = 13;
const W_Y = 14;
const W_VOL = 15;
class Walker {
  readonly f = new Float64Array(16);
  dir = 1;
  mode = 0;
  steps = 0;
  sound: AudioHandle | null = null;
  readonly pos = new THREE.Vector3();
  constructor(
    readonly obj: THREE.Object3D,
    readonly takes: Takes | null,
    readonly walkTake: string,
    readonly idleTake: string,
    readonly px: number[],
    readonly pz: number[],
    readonly cum: number[],
    readonly bones: (THREE.Object3D | null)[],
    readonly rest: THREE.Quaternion[],
    readonly col: BoxCollider,
  ) {}
  get len(): number { return this.f[0]; }
  set len(v: number) { this.f[0] = v; }
  get s(): number { return this.f[1]; }
  set s(v: number) { this.f[1] = v; }
  get speed(): number { return this.f[2]; }
  set speed(v: number) { this.f[2] = v; }
  get phase(): number { return this.f[3]; }
  set phase(v: number) { this.f[3] = v; }
  get rate(): number { return this.f[4]; }
  set rate(v: number) { this.f[4] = v; }
  get standT(): number { return this.f[5]; }
  set standT(v: number) { this.f[5] = v; }
  get standFor(): number { return this.f[6]; }
  set standFor(v: number) { this.f[6] = v; }
  get blockT(): number { return this.f[7]; }
  set blockT(v: number) { this.f[7] = v; }
  get waitT(): number { return this.f[8]; }
  set waitT(v: number) { this.f[8] = v; }
  get off(): number { return this.f[9]; }
  set off(v: number) { this.f[9] = v; }
  get offTo(): number { return this.f[10]; }
  set offTo(v: number) { this.f[10] = v; }
  get yaw(): number { return this.f[11]; }
  set yaw(v: number) { this.f[11] = v; }
  get x(): number { return this.f[12]; }
  set x(v: number) { this.f[12] = v; }
  get z(): number { return this.f[13]; }
  set z(v: number) { this.f[13] = v; }
  get y(): number { return this.f[14]; }
  set y(v: number) { this.f[14] = v; }
  get vol(): number { return this.f[15]; }
  set vol(v: number) { this.f[15] = v; }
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
let WALK_NEAR = PASS_MIN;
/** The speed A_Citizen_Walk is authored for (m/s; an in-place 1.1 s cycle): played at speed / this. */
const WALK_CLIP_SPEED = 0.86;
/** Rotation sign about each bone's local X that swings a leg forward (checked on the figure rig). */
const GAIT_SIGN = -1;

/** Where a walker's path puts it (scratch, read at once): x, z, tx, tz. */
const _ppf = new Float64Array(4);
/**
 * A walker's lane this frame, for passAside / giveWay / roomAt (passed here, not as double
 * arguments, which V8 boxes on every call): herLat, bx, bz, nx, nz, tx, tz, then the point
 * roomAt tests (x, z).
 */
const _lane = new Float64Array(9);
const L_HER = 0, L_BX = 1, L_BZ = 2, L_NX = 3, L_NZ = 4, L_TX = 5, L_TZ = 6, L_X = 7, L_Z = 8;

export default class WalkToWork extends BaseScene {
  readonly assets = [
    ...this.setAssets('main_street', 'main_street_life'),
    'model.figure', 'model.leah', ...this.citizenModels(),
    'amb.street.wind', 'amb.street.wires', 'amb.street.traffic', 'amb.street.pa', 'sfx.bird.chirp', 'sfx.door.shut', 'sfx.shop.latch', 'sfx.cine.tone',
    'sfx.static.citizen', 'sfx.static.suit', 'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.voice.murmur',
  ];

  private batches: Batch[] = [];
  /** The batches' cull records (ViewCuller CB_* slots, CULL_STRIDE apart, in batch order). */
  private batchRec = new Float64Array(0);
  /** One multi-draw call per material for the cells (blocks/cellDraw.ts); `batches[i].mesh.visible` is passed on by `cells.sync()`. */
  private cells: CellDraw | null = null;
  /** The people's cull records: the walkers in order, then the bus-stop citizen, then the figure. */
  private peopleRec = new Float64Array(0);
  /** Triangles dropped by stripHidden at load (debug). */
  stripped = 0;
  private culler!: ViewCuller;
  /** The lived-in layer's moving parts (the ROOMS sign, steam, the watchers at the windows). */
  private life!: CityLife;
  private t = 0;
  /** Solid boxes a walker keeps clear of (not walkable, not puddles), found once after load. */
  private solids: BoxCollider[] = [];

  // memory spots
  private spots: Spot[] = [];
  private played = new Set<string>();

  // the still figure
  private figure!: THREE.Object3D;
  /** The figure's mark (scenes.json 1_1b `marks.figure`) and yaw. */
  private readonly figMark = this.mark('figure').pos;
  private readonly figYaw = this.mark('figure').yaw;
  private figPos = new THREE.Vector3(this.figMark[0], 1.1, this.figMark[2]);
  private figCol!: BoxCollider;
  private threat!: ThreatPresence;
  private figArmed = false;
  private figShown = false;
  private figSeen = false;
  private figGone = false;
  /** "[Faint static, across the street]" shown for this approach (FAR_CAPTION_DB). */
  private farCaptioned = false;
  /** Removers of the threat captions on screen (far, near): taken down when the figure goes. */
  private farCaptionOff: (() => void) | null = null;
  private nearCaptionOff: (() => void) | null = null;
  /** Scene time before which the far caption waits ([The birds stop] has the band first). */
  private farHold = 0;
  /** She has crossed Main Street (scenes.json trigger 1_1b_crossed): the figure may go. */
  private crossed = false;

  // walkers and the one at the bus stop
  private walkers: Walker[] = [];
  /** The citizens who stand (marks `citizen_*`; the first is the bus stop's). */
  private standers: { obj: THREE.Object3D; pos: THREE.Vector3; sound: AudioHandle | null }[] = [];
  /** Each stander's static level last sent (sent only when it moves). */
  private standerVol = new Float64Array(0);
  /** The bus stop's citizen (debug and smoke). */
  get stander(): THREE.Object3D | null {
    return this.standers[0]?.obj ?? null;
  }

  /** Leah's body for the storefront shot (cutscene actor `leah`). */
  private leahBody!: THREE.Object3D;
  /** The block's baked light (sets.json main_street `bake.day`), read once by prelight(). */
  private bakeList: readonly BakeEmitterDef[] | null = null;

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
  private ending = false;
  /** Leah's position last frame (her motion, for the walkers). */
  private readonly lastP = new Float64Array(2);
  /** The scene the door asked for (debug and smoke: the walk's end condition). */
  exitRequested: string | null = null;
  /** Bed captions (AMB_*): due and shown this visit (bit masks), the next turn (scene time), the one on screen. */
  private ambDue = 0;
  private ambShown = 0;
  private ambNext = 0;
  private ambOff: (() => void) | null = null;

  constructor(ctx: GameContext) {
    super('1_1b', ctx);
  }

  async load(ctx: GameContext): Promise<void> {
    // overcast: the sky and the sun behind it, the shop's lamps through its window (scenes.json
    // 1_1b lights; the lightbox's spill comes with its row)
    this.addLights(this.def.lights, { only: ['sky', 'sun', 'window'] });
    applyTuning((k, f) => this.tuningValue(k, f));

    const fogFar = ctx.data.scenes.scenes[this.id]?.environment?.fog?.far ?? 46;
    this.culler = new ViewCuller(MAIN_STREET_ZONES, MAIN_STREET_PORTALS, fogFar);

    const signMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffd2a0', noSnap: true }));
    signMat.emissiveIntensity = 0.9;
    const signLight = (this.def.lights ?? []).filter((l) => l.id === 'sign');

    // the block (sets.json main_street): one batch set per culling cell of pivots (the set's
    // cullCell, 6 m), so the culler can drop what is behind a corner or past the fog
    const rows = this.setPlacements('main_street');
    const cell = ctx.data.sets?.sets.main_street?.cullCell ?? 6;
    const cells = new Map<string, Set<number>>();
    for (let i = 0; i < rows.length; i++) {
      const key = cellOf(rows[i].pos[0], rows[i].pos[2], cell);
      let list = cells.get(key);
      if (!list) cells.set(key, (list = new Set()));
      list.add(i);
    }
    for (const list of cells.values()) {
      placeMainStreet(this, { filter: (_p, i) => list.has(i), sign: signMat, lights: signLight });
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
    // then the faces turned away from everywhere the eye can be (stripUnseen: the cull zones'
    // stand rects from a crouch to over her head; the storefront cutscene's cameras are inside them) and
    // what lies wholly past the fog from all of it (stripBeyond): the room the lived-in layer needs
    const eyes: number[] = [];
    for (const r of MAIN_STREET_STAND) for (const x of [r.minX, r.maxX]) for (const zz of [r.minZ, r.maxZ]) for (const y of [EYE_LOW, EYE_HIGH]) eyes.push(x, y, zz);
    const within = (x: number, z: number) => zoneDistance(x, z) <= fogFar;
    for (const b of this.batches) {
      const before = b.mesh.geometry.getAttribute('position').count / 3;
      let geo = b.mesh.geometry;
      if (!b.mesh.name.endsWith(':cut')) geo = stripUnseen(geo, eyes);
      const near = stripBeyond(geo, within);
      if (near !== geo && geo !== b.mesh.geometry) geo.dispose();
      geo = near;
      if (geo !== b.mesh.geometry) {
        b.mesh.geometry.dispose();
        b.mesh.geometry = geo;
      }
      this.stripped += before - geo.getAttribute('position').count / 3;
    }

    // the lived-in layer (sets.json main_street_life, blocks/cityLife.ts): boards, washing, cables,
    // posters, litter, the shops' displays, the people at the windows; one group a street (her
    // street, Main): the whole layer is ~3.5k triangles, and a batch per cell cost ~30 draw calls a view
    this.life = new CityLife({ night: false, own: (m) => this.own(m) });
    const lifeSet = ctx.data.sets?.sets.main_street_life;
    const lifeRows = this.setPlacements('main_street_life');
    const onMain = (p: { pos: number[] }) => p.pos[2] < MAIN_STREET_STAND[0].minZ;
    const groups = [new Set<number>(), new Set<number>()];
    for (let i = 0; i < lifeRows.length; i++) groups[onMain(lifeRows[i]) ? 0 : 1].add(i);
    for (const list of groups) {
      this.placeSet('main_street_life', { filter: (_p, i) => list.has(i), emit: this.life.emit, each: this.life.take });
      for (const mesh of this.flushProps()) {
        // the cards (posters, litter, runs: the alpha-tested batch) throw no shadow: one shadow draw less a cell
        if (mesh.name.endsWith(':cut')) mesh.castShadow = false;
        else {
          const seen = stripUnseen(mesh.geometry, eyes);
          if (seen !== mesh.geometry) {
            mesh.geometry.dispose();
            mesh.geometry = seen;
          }
        }
        mesh.geometry.computeBoundingBox();
        _box.copy(mesh.geometry.boundingBox!);
        const b: Batch = { mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y, home: 0 };
        b.home = this.culler.homeMask(b);
        this.batches.push(b);
      }
    }
    this.life.finish(this.scene, lifeSet?.glows ?? [], (m, geo) => this.ownGeometry(m, geo), (id) => ctx.assets.getTexture(id));
    // the cull records (ViewCuller CB_* slots): one Float64Array for every batch, tested per frame
    this.batchRec = new Float64Array(this.batches.length * CULL_STRIDE);
    for (let i = 0; i < this.batches.length; i++) {
      const b = this.batches[i];
      this.culler.writeRecord(this.batchRec, i * CULL_STRIDE, b, b.minY, b.maxY);
    }
    // the cells that share a material are drawn with one multi-draw call (the picture is the same)
    this.cells = new CellDraw(this.scene, this.batches.map((b) => b.mesh), ctx.renderer.multiDraw);

    // (puddles are water underfoot: each puddle row's `water` put a film-thin collider exactly under it)

    // the still figure: no idle clip, ever; its glow is its own (citizens never light up with it)
    this.figure = this.addModel('model.figure', this.figMark, this.figYaw, { name: 'figure_still' });
    this.figure.visible = false;
    this.figure.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, FIG_SCREEN_GAIN, FIG_SCREEN_TINT);
    });
    this.figCol = this.collision.addBox({ min: new THREE.Vector3(0, -60, 0), max: new THREE.Vector3(0, -59, 0), name: 'figure_still' });
    this.threat = new ThreatPresence({ owner: THREAT_OWNER, pos: this.figPos, collision: this.collision, gain: FIG_GAIN, snowMax: FIG_SNOW,
      onNear: (c) => {
        this.nearCaptionOff = c.audio.caption('sfx.static.suit.near', 'threat');
      },
    });
    this.threat.attach(this.figure);

    // what a walker keeps clear of: anything Leah could not step onto
    for (const b of this.collision.boxes) if (b.max.y > PY + 0.34 && b.name !== 'puddle') this.solids.push(b);

    // Leah, for the storefront shot: her suit on, switched off by day
    this.leahBody = this.addModel('model.leah', [0, PY, 0], 180, { name: 'leah_body' });
    this.leahBody.visible = false;
    this.leahBody.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, LEAH_SCREEN.gain, LEAH_SCREEN.tint);
    });
    this.playIdle(this.leahBody);

    // citizens
    for (const c of this.citizens()) this.walkers.push(this.makeWalker(c));
    const standTake = new Map<string, string>();
    for (const id of this.castIds()) {
      const c = this.castMember(id);
      if (c?.mark && c.takes?.idle) standTake.set(c.mark, c.takes.idle);
    }
    for (const name of this.standerMarks()) {
      const st = this.mark(name);
      const sp = st.pos;
      const obj = this.addModel(st.def?.model ?? 'model.citizen.b', sp, st.yaw, { name });
      // each at its own point in the breath, never two in step; what they do there is their cast
      // row's `idle` take (scenes.json 1_1b cast: waiting in the bus queue, sat on its bench)
      this.playIdle(obj, standTake.get(name), 1.3 + 0.83 * this.standers.length);
      this.standers.push({ obj, pos: new THREE.Vector3(sp[0], sp[1] + 0.95, sp[2]), sound: null });
      this.solids.push(this.collision.addBox({ min: new THREE.Vector3(sp[0] - 0.3, sp[1], sp[2] - 0.3), max: new THREE.Vector3(sp[0] + 0.3, sp[1] + 1.85, sp[2] + 0.3), soft: true, name }));
    }
    this.standerVol = new Float64Array(this.standers.length).fill(-1);

    // the people's cull records: the walkers' are rewritten each frame (cull), the ones that never
    // move (the standers, the figure on its mark) once here; all culled PEOPLE_FOG_MARGIN sooner
    const n = this.walkers.length;
    const ns = this.standers.length;
    this.peopleRec = new Float64Array((n + ns + 1) * CULL_STRIDE);
    const pf = this.culler.far - PEOPLE_FOG_MARGIN;
    for (let i = 0; i < n; i++) personRecord(this.peopleRec, i * CULL_STRIDE, 0, 0, 0.4, PY, pf);
    for (let i = 0; i < ns; i++) {
      const sp = this.standers[i].obj.position;
      personRecord(this.peopleRec, (n + i) * CULL_STRIDE, sp.x, sp.z, 0.4, sp.y, i === 0 ? pf : Math.min(pf, BLOCK_STANDER_FAR));
    }
    personRecord(this.peopleRec, (n + ns) * CULL_STRIDE, this.figMark[0], this.figMark[2], 0.4, PY, pf);
  }

  /** The block's baked light (sets.json main_street `bake.day`): Okoye's lamps and their spill; nothing else. */
  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    return bakeEmitters((this.bakeList ??= this.setBake('main_street', 'day')), x, y, z, nx, ny, nz, out);
  }

  /** The walkers' paths (scenes.json 1_1b `paths`). */
  private citizens(): CitizenDef[] {
    return Object.values(this.def.paths ?? {}).map((p) => ({ model: p.model ?? 'model.citizen.a', points: p.points, speed: p.speed, start: p.start ?? 0 }));
  }

  /** The marks of the citizens who stand (scenes.json 1_1b marks `citizen_*`), in data order. */
  private standerMarks(): string[] {
    return Object.keys(this.def.marks ?? {}).filter((k) => k.startsWith('citizen_'));
  }

  /** Every citizen model the scene shows (its paths' and the standers'). */
  private citizenModels(): string[] {
    const out = new Set(this.citizens().map((c) => c.model));
    for (const k of this.standerMarks()) out.add(this.def.marks?.[k]?.model ?? 'model.citizen.b');
    return [...out];
  }

  private makeWalker(c: CitizenDef): Walker {
    const obj = this.addModel(c.model, [c.points[0][0], c.points[0][1], c.points[0][2]], 0, { name: 'citizen' });
    const bones = WALK_BONES.map((n) => obj.getObjectByName(n) ?? null);
    const rest = bones.map((b) => (b ? b.quaternion.clone() : new THREE.Quaternion()));
    const clips = (obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const walkTake = clips.find((k) => /_Walk$/.test(k.name))?.name ?? '';
    const idleTake = clips.find((k) => /_Idle$/.test(k.name))?.name ?? '';
    const takes = walkTake ? new Takes(obj) : null;
    const px = c.points.map((p) => p[0]);
    const pz = c.points.map((p) => p[2]);
    const cum = [0];
    for (let i = 1; i < px.length; i++) cum.push(cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]));
    const len = cum[cum.length - 1];
    const col = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), soft: true, name: 'citizen' });
    const w = new Walker(obj, takes, walkTake, idleTake, px, pz, cum, bones, rest, col);
    w.f[W_LEN] = len;
    w.f[W_S] = Math.min(c.start, len);
    w.f[W_SPEED] = c.speed;
    w.f[W_PHASE] = Math.random();
    w.f[W_RATE] = 1;
    w.f[W_STANDFOR] = WALK_STAND;
    w.f[W_Y] = c.points[0][1];
    w.f[W_VOL] = -1;
    this.pathAt(w);
    w.f[W_X] = _ppf[0];
    w.f[W_Z] = _ppf[1];
    w.f[W_YAW] = Math.atan2(_ppf[2], _ppf[3]);
    this.placeWalker(w);
    if (takes) takes.play(walkTake, 0, Math.random());
    return w;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.spots.length = 0;
    this.played.clear();
    this.figArmed = this.figShown = this.figSeen = this.figGone = this.crossed = this.farCaptioned = false;
    this.farCaptionOff = this.nearCaptionOff = null;
    this.farHold = 0;
    this.figure.visible = false;
    this.hideFigureCollider();
    this.birdsStopped = false;
    this.ending = false;
    this.ambDue = AMB_WIND;
    this.ambShown = 0;
    this.ambNext = AMB_CAPTION_FIRST;
    this.ambOff = null;

    // the street's space and air (a breath of room hum under the wind): scenes.json reverb / roomTone
    // the beds and the citizens' static (stopped as the scene exits: BaseScene.loop)
    this.loop('amb.street.wind', { volume: BED.wind, noCaption: true, fadeIn: 2, offset: Math.random() * 8 }, 0.4);
    this.loop('amb.street.wires', { volume: BED.wires, noCaption: true, fadeIn: 3, offset: Math.random() * 6 }, 0.4);
    this.loop('amb.street.traffic', { volume: BED.traffic, noCaption: true, fadeIn: 3, offset: Math.random() * 10 }, 0.4);
    this.threat.start(ctx);
    for (const w of this.walkers) {
      w.sound = this.loop('sfx.static.citizen', { volume: 0, position: w.pos, refDistance: 1, rolloff: 0, noCaption: true, offset: Math.random() * 6 }, 0.4);
    }
    this.standerVol.fill(-1);
    for (const st of this.standers) {
      st.sound = this.loop('sfx.static.citizen', { volume: 0, position: st.pos, refDistance: 1, rolloff: 0, noCaption: true, offset: Math.random() * 6 }, 0.4);
    }
    this.pa = null;
    this.paCount = 0;
    this.paNext = PA_FIRST + Math.random() * PA_FIRST_SPREAD;
    this.birdNext = 2.5;
    this.birdBurst = 0;

    // she has just come out: the street door shuts behind her (only on the walk's own start)
    const entry = ctx.scenes.entry;
    if (!entry?.restored && !entry?.backdrop && (spawnId ?? 'default') === 'default') {
      this.playSound('door_shut');
    }
    this.leahBody.visible = false;
    ctx.cutscenes.registerActor('leah', this.leahBody);

    this.on('custom', ({ event, payload }) => {
      if (event === '1_1b.spot') this.spotEnter(payload as Spot);
      else if (event === '1_1b.spot_exit') this.spotExit((payload as { id: string }).id);
      else if (event === '1_1b.figure_arm') this.figArmed = true;
      else if (event === '1_1b.crossed') this.crossed = true;
      else if (event === '1_1b.enter_shop') void this.enterShop(ctx);
    });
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
    if (!this.alive) return;
    this.exitRequested = ctx.scenes.nextInOrder(this.id) ?? 'end';
    // the storefront, the latch on the cut to the glass, black: its `scene` event goes to 1.2
    const done = await ctx.cutscenes.play(ENTER_CUTSCENE);
    if (!this.alive) return;
    if (done) {
      if (!(await this.wait(0.5))) return;
    } else if (ctx.state === 'playing') await this.advance();
    // a build without the next scene's file keeps her here (SceneManager warns): give her back the street
    if (this.alive) {
      void ctx.fade.to(0, 0.6);
      ctx.input.unlock(LOCK_OWNER);
      this.ending = false;
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.teachRun(ctx, dt);
    this.t += dt;
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);

    const playing = ctx.state === 'playing';
    if (playing && !this.ending) this.updateSpots(ctx);
    this.updateFigure(ctx, playing);
    this.updateWalkers(dt, ctx);
    this.updateAmbience(ctx);
    this.life.update(dt, !!ctx.settings.get('reduceFlashing'));
  }

  /** Cull on the pose this frame draws (after the player and any cutscene camera moved). */
  beforeRender(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.cull(ctx);
  }

  /** What is drawn this frame: batches and people the eye can see (ViewCuller). */
  private cull(ctx: GameContext): void {
    const c = this.culler;
    // the storefront cutscene's shots are kept clean: a walker inside the cutscene camera's view is not
    // drawn while the cutscene holds the screen. It enters and leaves the frustum at the frame's
    // edge, so nothing pops on screen; the cut into the wide covers the first frame (a citizen half
    // behind the bin used to compete with Leah at the door)
    const clean = ctx.cutscenes.playing === ENTER_CUTSCENE && ctx.cutscenes.holdsScreen;
    if (clean) {
      const cam = ctx.activeCamera;
      cam.updateMatrixWorld();
      _projView.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_projView);
    }
    // the boxes go to the culler as records in typed arrays (an array and an offset), never as
    // doubles: heap sampling measured ~19 kB/frame of boxed numbers when each batch passed seven
    c.setEyeFrom(_eye, _fwd);
    const br = this.batchRec;
    for (let i = 0; i < this.batches.length; i++) this.batches[i].mesh.visible = c.boxVisible(br, i * CULL_STRIDE);
    this.cells?.sync();
    // people a little nearer (their records' far: PEOPLE_FOG_MARGIN): there a figure is ~93 % fog colour
    const pr = this.peopleRec;
    const n = this.walkers.length;
    for (let i = 0; i < n; i++) {
      const w = this.walkers[i];
      const o = i * CULL_STRIDE;
      pr[o + CB_MINX] = w.f[W_X] - 0.4;
      pr[o + CB_MAXX] = w.f[W_X] + 0.4;
      pr[o + CB_MINZ] = w.f[W_Z] - 0.4;
      pr[o + CB_MAXZ] = w.f[W_Z] + 0.4;
      pr[o + CB_MINY] = w.f[W_Y];
      pr[o + CB_MAXY] = w.f[W_Y] + 1.9;
      w.obj.visible = c.pointVisible(pr, o);
      if (clean && w.obj.visible) {
        _sphere.center.set(w.f[W_X], w.f[W_Y] + 0.9, w.f[W_Z]);
        _sphere.radius = 0.6;
        if (_frustum.intersectsSphere(_sphere)) w.obj.visible = false;
      }
    }
    const ns = this.standers.length;
    for (let i = 0; i < ns; i++) this.standers[i].obj.visible = c.pointVisible(pr, (n + i) * CULL_STRIDE);
    this.figure.visible = this.figShown && c.pointVisible(pr, (n + ns) * CULL_STRIDE);
  }

  /** Takes (the citizens' walk/idle) on game time, after update (SceneManager). */
  updateAnimations(dt: number): void {
    super.updateAnimations(dt);
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      w.takes?.update(dt * w.f[W_RATE]);
    }
  }

  // ---------------------------------------------------------------- memory spots

  private updateSpots(ctx: GameContext): void {
    if (!this.spots.length || ctx.dialogue.currentOn('main')) return;
    const p = ctx.player.position;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      const [lx, ly0, lz] = s.pos;
      const hx = lx - p.x;
      const hz = lz - p.z;
      const h2 = hx * hx + hz * hz;
      // close by, and in frame (its centre, or an end of it): never remarked on behind her back
      let hit = s.reach > 0 && h2 < s.reach * s.reach && this.inFrame(ctx, s, lx, ly0, lz);
      const far = !s.minDist || h2 >= s.minDist * s.minDist;
      if (!hit && far) {
        // looked at: its middle (a low thing with `height`: half way up it)
        const ly = s.pos[1] + (s.height ?? 0) * 0.5;
        _dir.set(lx - _eye.x, ly - _eye.y, lz - _eye.z);
        const d = _dir.length();
        _dir.divideScalar(d);
        let inView: boolean;
        if (s.frame) {
          _v.set(lx, ly, lz).project(ctx.activeCamera);
          inView = _v.z < 1 && Math.abs(_v.x) < s.frame && Math.abs(_v.y) < s.frame;
        } else inView = _dir.dot(_fwd) > s.cone;
        if (inView) {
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

  /**
   * A spot's centre, or either end of it (halfWidth across the view), is on screen within
   * NEAR_FRAME; for a thing with a `height`, at its base or its top.
   */
  private inFrame(ctx: GameContext, s: Spot, x: number, y: number, z: number): boolean {
    const h = s.height ?? 0;
    if (this.inFrameAt(ctx, s, x, y, z)) return true;
    return h > 0 && this.inFrameAt(ctx, s, x, y + h, z);
  }

  private inFrameAt(ctx: GameContext, s: Spot, x: number, y: number, z: number): boolean {
    const cam = ctx.activeCamera;
    _v.set(x, y, z).project(cam);
    if (_v.z < 1 && Math.abs(_v.x) < NEAR_FRAME && Math.abs(_v.y) < NEAR_FRAME) return true;
    const hw = s.halfWidth ?? 0;
    if (hw <= 0) return false;
    const dx = x - _eye.x;
    const dz = z - _eye.z;
    const k = Math.hypot(dx, dz) || 1;
    for (let sg = -1; sg <= 1; sg += 2) {
      _v.set(x + (-dz / k) * hw * sg, y, z + (dx / k) * hw * sg).project(cam);
      if (_v.z < 1 && Math.abs(_v.x) < NEAR_FRAME && Math.abs(_v.y) < NEAR_FRAME) return true;
    }
    return false;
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
    const unseen = this.figArmed && !this.figGone && !this.seen(ctx, this.figPos, 1.3);
    if (unseen && !this.figShown) {
      // simply there, the moment she is not looking
      this.figShown = true;
      this.figCol.min.set(this.figMark[0] - 0.3, PY, this.figMark[2] - 0.3);
      this.figCol.max.set(this.figMark[0] + 0.3, PY + 1.85, this.figMark[2] + 0.3);
    }
    if (this.figShown && !this.figSeen && playing && this.seen(ctx, this.figPos, 0.9)) {
      this.figSeen = true;
      if (!this.birdsStopped) {
        this.birdsStopped = true;
        // the one bed caption that matters: any other bed's comes down for it
        this.ambOff?.();
        this.ambOff = null;
        this.ambDue &= ~AMB_BIRDS;
        ctx.audio.caption('sfx.birds.stop');
        // the birds' silence is the beat: the static's far caption waits for it (one sound caption beside a line)
        this.farHold = this.t + BIRDS_STOP_HOLD;
      }
    }
    if (this.figShown && this.figSeen && this.crossed && unseen) {
      // gone: the footway where it stood is empty when she looks back
      this.figShown = false;
      this.figGone = true;
      this.hideFigureCollider();
      this.dropThreatCaptions(ctx);
    }
    if (this.figShown && unseen) {
      // never seen to move: while she is not looking it has turned to face her
      const p = ctx.player.position;
      this.figure.rotation.y = Math.atan2(p.x - this.figMark[0], p.z - this.figMark[2]);
    }
    if (this.figShown) {
      this.threat.update(ctx, this.t);
      // heard before it is near: the far caption, once per approach (FAR_CAPTION_DB)
      const db = threatDb(this.threat.distance);
      if (!this.farCaptioned && playing && db > FAR_CAPTION_DB && !this.threat.blocked && this.t >= this.farHold) {
        this.farCaptioned = true;
        this.farCaptionOff = ctx.audio.caption('sfx.static.suit.far', 'threat');
      } else if (this.farCaptioned && db < FAR_REARM_DB) this.farCaptioned = false;
    } else {
      this.threat.release(ctx);
      this.farCaptioned = false;
    }
  }

  /** The figure's static has cut out: its captions go with it (the cut to silence is the beat). */
  private dropThreatCaptions(ctx: GameContext): void {
    // heard when it went (within the far caption's re-arm level): the cut itself is captioned
    const heard = threatDb(this.threat.distance) > FAR_REARM_DB;
    this.farCaptionOff?.();
    this.nearCaptionOff?.();
    this.farCaptionOff = this.nearCaptionOff = null;
    if (heard) ctx.audio.caption('sfx.static.suit.stop');
  }

  // ---------------------------------------------------------------- citizens

  /** Path point and unit tangent (along the path's own order) where it is (w.s): into _ppf. */
  private pathAt(w: Walker): void {
    const s = w.f[W_S];
    const n = w.px.length;
    let i = 1;
    while (i < n - 1 && w.cum[i] < s) i++;
    const seg = w.cum[i] - w.cum[i - 1] || 1;
    const k = Math.min(1, Math.max(0, (s - w.cum[i - 1]) / seg));
    const ax = w.px[i - 1];
    const az = w.pz[i - 1];
    _ppf[2] = (w.px[i] - ax) / seg;
    _ppf[3] = (w.pz[i] - az) / seg;
    _ppf[0] = ax + (w.px[i] - ax) * k;
    _ppf[1] = az + (w.pz[i] - az) * k;
  }

  private placeWalker(w: Walker): void {
    w.obj.position.set(w.f[W_X], w.f[W_Y], w.f[W_Z]);
    w.obj.rotation.y = w.f[W_YAW];
    w.pos.set(w.f[W_X], w.f[W_Y] + 0.95, w.f[W_Z]);
    w.col.min.set(w.f[W_X] - WALK_R, w.f[W_Y], w.f[W_Z] - WALK_R);
    w.col.max.set(w.f[W_X] + WALK_R, w.f[W_Y] + 1.85, w.f[W_Z] + WALK_R);
  }

  /**
   * Room for a walker at (x, z): no solid collider (nor another person) within
   * WALK_CLEAR m, ground within a kerb's height, and not on top of Leah. The point is
   * _lane[L_X], _lane[L_Z]. Allocation-free.
   */
  private roomAt(w: Walker, p: THREE.Vector3): boolean {
    const x = _lane[L_X];
    const z = _lane[L_Z];
    const lx = p.x - x;
    const lz = p.z - z;
    if (lx * lx + lz * lz < 0.8 * 0.8) return false;
    const solids = this.solids;
    for (let i = 0; i < solids.length; i++) if (circleHits(solids[i], x, z, WALK_CLEAR)) return false;
    for (let i = 0; i < this.walkers.length; i++) {
      const o = this.walkers[i];
      if (o !== w && Math.abs(o.f[W_X] - x) < 0.7 && Math.abs(o.f[W_Z] - z) < 0.7) return false;
    }
    if (circleHits(this.figCol, x, z, WALK_CLEAR)) return false;
    const g = this.collision.groundAt(x, z, w.f[W_Y], 0.2);
    return !!g && Math.abs(g.y - w.f[W_Y]) <= ROOM_STEP;
  }

  private pose(w: Walker, walking: boolean): void {
    if (w.takes) {
      const take = walking || !w.idleTake ? w.walkTake : w.idleTake;
      w.takes.play(take, 0.35);
      return;
    }
    const th = w.f[W_PHASE] * Math.PI * 2;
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
    w.obj.position.y = w.f[W_Y] + (walking ? 0.018 * Math.abs(Math.cos(th)) : 0);
  }

  private updateWalkers(dt: number, ctx: GameContext): void {
    const p = ctx.player.position;
    // her own motion this frame (a walker gives way sooner to someone walking at it)
    const lastP = this.lastP;
    const pvx = dt > 0 ? (p.x - lastP[0]) / dt : 0;
    const pvz = dt > 0 ? (p.z - lastP[1]) / dt : 0;
    lastP[0] = p.x;
    lastP[1] = p.z;
    for (let wi = 0; wi < this.walkers.length; wi++) {
      const w = this.walkers[wi];
      this.pathAt(w);
      // heading along the way it walks, and its left
      const tx = _ppf[2] * w.dir;
      const tz = _ppf[3] * w.dir;
      const nx = -tz;
      const nz = tx;
      const bx = _ppf[0];
      const bz = _ppf[1];
      _lane[L_BX] = bx;
      _lane[L_BZ] = bz;
      _lane[L_NX] = nx;
      _lane[L_NZ] = nz;
      _lane[L_TX] = tx;
      _lane[L_TZ] = tz;
      // Leah, relative to it
      const rx = p.x - w.f[W_X];
      const rz = p.z - w.f[W_Z];
      const ahead = rx * tx + rz * tz;
      const lat = rx * nx + rz * nz;
      // she is walking at it (along its line, toward it): it stops sooner and turns at once
      const toward = -(pvx * tx + pvz * tz) > 0.35 && Math.abs(pvx) + Math.abs(pvz) < 8;
      const inWay = w.mode !== 1 && ahead > -0.1 && ahead < (toward ? BLOCK_AHEAD_TOWARD : BLOCK_AHEAD) && Math.abs(lat) < BLOCK_SIDE;

      let walking = false;
      w.f[W_RATE] = 1; // idle: as authored
      if (w.mode === 1) {
        // at an end: stand, then walk back once nobody is looking at it
        w.f[W_STANDT] += dt;
        if (w.f[W_STANDT] > w.f[W_STANDFOR] && !this.seen(ctx, w.pos, 1.3)) {
          w.dir = -w.dir;
          w.mode = 0;
        }
      } else if (inWay) {
        if (w.mode !== 2) {
          w.mode = 2;
          w.f[W_BLOCKT] = 0;
        }
        w.f[W_BLOCKT] += dt;
        if (w.f[W_BLOCKT] >= (toward ? BLOCK_PATIENCE_TOWARD : BLOCK_PATIENCE)) {
          _lane[L_HER] = lat + w.f[W_OFF];
          this.giveWay(w, p);
        }
      } else {
        if (w.mode === 2) w.mode = 0;
        // she is coming up its line: ease aside early so it passes her with room (PASS_CLEAR)
        const herLat = lat + w.f[W_OFF];
        _lane[L_HER] = herLat;
        const avoiding = ahead > -0.4 && ahead < AVOID_AHEAD && Math.abs(lat) < PASS_CLEAR && this.passAside(w, p);
        // past her (or she has gone: well ahead, or well off its line): drift back onto its line.
        // lat is from where it walks now; her offset from its line is lat + off
        if (!avoiding && w.f[W_OFFTO] !== 0 && (ahead < -1.0 || ahead > AVOID_AHEAD + 0.5 || Math.abs(herLat) > PASS_CLEAR + WALK_OFF_MAX)) w.f[W_OFFTO] = 0;
        if (w.steps && (ahead < -1.0 || ahead > AVOID_AHEAD + 0.5)) w.steps = 0;
        // off its line, it looks where it is going: a stoop, a post or a kerb in the lane ahead
        // (the line itself is laid clear) and it picks another lane, or waits for room
        let laneOk = true;
        if (w.f[W_OFF] !== 0 || w.f[W_OFFTO] !== 0) {
          _lane[L_X] = bx + nx * w.f[W_OFF] + tx * LANE_LOOK;
          _lane[L_Z] = bz + nz * w.f[W_OFF] + tz * LANE_LOOK;
          if (!this.roomAt(w, p)) {
            laneOk = false;
            if (!this.passAside(w, p)) w.f[W_OFFTO] = 0;
          }
        }
        // no lane for long (a stoop on one side, Leah on the other): it turns back the way it came
        w.f[W_WAITT] = laneOk ? 0 : w.f[W_WAITT] + dt;
        if (w.f[W_WAITT] > WALK_WAIT_MAX) {
          w.f[W_WAITT] = 0;
          w.dir = -w.dir;
          w.steps = 0;
          w.f[W_OFFTO] = 0;
        }
        const lateral = w.f[W_OFF] !== w.f[W_OFFTO];
        const step = laneOk ? w.f[W_SPEED] * dt * (lateral ? 0.55 : 1) : 0;
        w.f[W_RATE] = (w.f[W_SPEED] * (lateral ? 0.55 : 1)) / WALK_CLIP_SPEED;
        w.f[W_S] += step * w.dir;
        w.f[W_PHASE] = (w.f[W_PHASE] + step / GAIT_STRIDE) % 1;
        walking = laneOk;
        if (w.f[W_S] >= w.f[W_LEN] || w.f[W_S] <= 0) {
          w.f[W_S] = w.f[W_S] >= w.f[W_LEN] ? w.f[W_LEN] : 0;
          w.mode = 1;
          w.f[W_STANDT] = 0;
          w.f[W_STANDFOR] = WALK_STAND + Math.random() * 4;
        }
      }
      // side-step easing
      if (w.f[W_OFF] !== w.f[W_OFFTO]) {
        // never sideways into her: a lateral move that ends nearer than WALK_NEAR waits (blocks/walkerStep.ts)
        const to = sideStepOffset(w.f[W_OFF], w.f[W_OFFTO], WALK_SIDE_SPEED * dt, ahead, lat + w.f[W_OFF], WALK_NEAR);
        if (to !== w.f[W_OFF]) {
          w.f[W_OFF] = to;
          if (!walking) w.f[W_RATE] = WALK_SIDE_SPEED / WALK_CLIP_SPEED;
          walking = true;
        }
      }
      // where it is now
      this.pathAt(w);
      w.f[W_X] = _ppf[0] + nx * w.f[W_OFF];
      w.f[W_Z] = _ppf[1] + nz * w.f[W_OFF];
      const g = this.collision.groundAt(w.f[W_X], w.f[W_Z], w.f[W_Y], 0.2);
      if (g) w.f[W_Y] += (g.y - w.f[W_Y]) * Math.min(1, dt * 10);
      // facing: where it goes (stopped for her: still toward her, along its line)
      if (walking) {
        const vx = tx * (w.mode === 0 ? w.f[W_SPEED] : 0) + nx * (w.f[W_OFFTO] - w.f[W_OFF] !== 0 ? Math.sign(w.f[W_OFFTO] - w.f[W_OFF]) * WALK_SIDE_SPEED : 0);
        const vz = tz * (w.mode === 0 ? w.f[W_SPEED] : 0) + nz * (w.f[W_OFFTO] - w.f[W_OFF] !== 0 ? Math.sign(w.f[W_OFFTO] - w.f[W_OFF]) * WALK_SIDE_SPEED : 0);
        if (vx * vx + vz * vz > 1e-4) {
          // ease its yaw toward the way it goes (shortest way) at WALK_TURN rad/s
          let d = Math.atan2(vx, vz) - w.f[W_YAW];
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          const m = WALK_TURN * dt;
          w.f[W_YAW] += Math.abs(d) <= m ? d : Math.sign(d) * m;
        }
      }
      this.placeWalker(w);
      this.pose(w, walking);
      w.sound?.setPosition(w.pos);
      const dx = p.x - w.f[W_X];
      const dz = p.z - w.f[W_Z];
      // the static's level, sent only when it moves (a number argument is boxed on every call)
      const vt = Math.min(1, Math.max(0, (8 - Math.sqrt(dx * dx + dz * dz)) / 7)); // smoothstep(8, 1, d)
      const vol = CITIZEN_VOL * vt * vt * (3 - 2 * vt);
      if (w.sound && Math.abs(vol - w.f[W_VOL]) > 0.002) {
        w.f[W_VOL] = vol;
        w.sound.setVolume(vol, 0.15);
      }
    }
    for (let i = 0; i < this.standers.length; i++) {
      const st = this.standers[i];
      if (!st.sound) continue;
      const dx = p.x - st.pos.x;
      const dz = p.z - st.pos.z;
      const vt = Math.min(1, Math.max(0, (8 - Math.sqrt(dx * dx + dz * dz)) / 7));
      const vol = CITIZEN_VOL * vt * vt * (3 - 2 * vt);
      if (Math.abs(vol - this.standerVol[i]) > 0.002) {
        this.standerVol[i] = vol;
        st.sound.setVolume(vol, 0.15);
      }
    }
  }

  /**
   * Leah ahead on its line: pick the lane that passes her at PASS_CLEAR (her other side
   * first, then the near one), else the best one that still leaves PASS_MIN, with room for
   * its body here and 1.5 m on and on the footway (roomAt); set it as the side-step target.
   * False when there is none (it walks on and the block rules stop it short). No allocation.
   */
  private passAside(w: Walker, p: THREE.Vector3): boolean {
    const herLat = _lane[L_HER];
    const bx = _lane[L_BX];
    const bz = _lane[L_BZ];
    const nx = _lane[L_NX];
    const nz = _lane[L_NZ];
    const tx = _lane[L_TX];
    const tz = _lane[L_TZ];
    const away = herLat >= w.f[W_OFF] ? -1 : 1;
    // the widest berth the footway allows: PASS_CLEAR, then a little less, down to PASS_MIN
    for (let c = 0; c < PASS_LADDER.length; c++) {
      const clear = PASS_LADDER[c];
      for (let k = 0; k < 2; k++) {
        const sgn = k === 0 ? away : -away;
        const to = herLat + sgn * clear;
        if (to > WALK_OFF_MAX || to < -WALK_OFF_MAX) continue;
        if (Math.abs(to - w.f[W_OFFTO]) < 0.05) return true; // already heading there
        const x = bx + nx * to;
        const z = bz + nz * to;
        _lane[L_X] = x;
        _lane[L_Z] = z;
        if (!this.roomAt(w, p)) continue;
        _lane[L_X] = x + tx * 1.5;
        _lane[L_Z] = z + tz * 1.5;
        if (this.roomAt(w, p)) {
          w.f[W_OFFTO] = to;
          return true;
        }
      }
    }
    return false;
  }

  /**
   * It has stood for her long enough: a step aside, away from her side if there is room
   * along that lane (here and 1.2 m on), else the other side; with no room either way, or
   * after two steps this meeting, it turns back the way it came.
   */
  private giveWay(w: Walker, p: THREE.Vector3): void {
    w.f[W_BLOCKT] = 0;
    // a lane that passes her with room (passAside: PASS_CLEAR, else PASS_MIN)
    if (w.steps < 2 && this.passAside(w, p)) {
      w.steps++;
      w.mode = 0;
      return;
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
      if (t > 4) this.ambDue |= AMB_BIRDS;
    }
    // a PA far off, now and then: words the wind takes before they arrive. Never the same
    // twice: 40-120 s apart, from somewhere else over the roofs each time, its own pitch,
    // place in the recording, length and level (it repeated every ~55 s)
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
      this.ambDue |= AMB_PA;
    } else if (this.pa && t >= this.paOff) {
      this.pa.stop(1.6 + Math.random() * 1.4);
      this.pa = null;
      this.ambDue &= ~AMB_PA; // gone before its turn: not captioned after the fact
      this.paNext = t + PA_GAP + Math.random() * PA_GAP_SPREAD;
    }
    if (t > 9) this.ambDue |= AMB_TRAFFIC;
    // one bed caption at a time, each once, AMB_CAPTION_GAP apart, never beside another sound caption
    const due = this.ambDue & ~this.ambShown;
    if (due !== 0 && t >= this.ambNext) {
      if (ctx.hud.subtitleCount.sfx > 0) this.ambNext = t + 0.5;
      else {
        let i = 0;
        while (!(due & (1 << i))) i++;
        this.ambShown |= 1 << i;
        this.ambNext = t + AMB_CAPTION_GAP;
        this.ambOff = audio.caption(AMB_IDS[i]);
      }
    }
  }

  exit(ctx: GameContext): void {
    this.pa?.stop(0.4);
    this.pa = null;
    for (const st of this.standers) st.sound = null;
    for (const w of this.walkers) w.sound = null;
    this.threat.stop(ctx, 0.4);
    this.spots.length = 0;
  }

  dispose(): void {
    super.dispose();
    this.threat?.dispose();
    for (const w of this.walkers) w.takes?.dispose();
  }
}

const _angles = [0, 0, 0, 0, 0, 0];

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
 * outside: a party wall). Every window and shop window rendered as a hole to
 * the sky because the recess backs (0.14 m in) were stripped as "inside the building".
 */
const HIDDEN_PROBE = 0.1;
/** Faces this close inside a building box's side are its facade's recesses (sash windows 0.14 m, shop glass and doorways behind pilasters up to ~1.2 m): never stripped (m). */
const RECESS_KEEP = 1.5;
/** The eye's height range for stripUnseen (m, world): a crouch to over a standing head on the footway. */
const EYE_LOW = 0.5;
const EYE_HIGH = 3.0;

/** How far (x, z) is from the nearest stand rect (0 inside one): everywhere the eye can be. */
function zoneDistance(x: number, z: number): number {
  let best = Infinity;
  for (let k = 0; k < MAIN_STREET_STAND.length; k++) {
    const r = MAIN_STREET_STAND[k];
    const dx = Math.max(r.minX - x, 0, x - r.maxX);
    const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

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
