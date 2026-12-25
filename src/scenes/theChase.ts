import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene, cellOf } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { CutsceneEvent, SetPlacement } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial, createStaticMaterial, setFigureGlow } from '../assets/placeholderModels';
import { talk } from '../assets/modelAnimation';
import { bakeEmitters, glowQuads } from '../rendering/lighting';
import { bakePropMesh, propColliders } from '../core/props';
import type { BoxCollider } from '../core/Collision';
import { EaterGait } from '../chase/EaterGait';
import { heartGain, heartRate, lampLevel } from '../chase/gaitLogic';
import { MENACE_DEFAULTS, menaceKey, type MenaceTuning } from '../chase/menaceLogic';
import type { BakeEmitterDef, CullZoneDef } from '../data/schema';
import { CB_FAR, CULL_STRIDE, ViewCuller } from './blocks/viewCull';
import { CellDraw } from './blocks/cellDraw';
import type { ViewPortal, ViewZone } from './blocks/viewCull';
import { buildingVolumes, stripBeyond, stripHidden, stripUnseen } from './blocks/stripHidden';
import { Rain, buildGlowMeshes, flushGlow, setGlowQuad } from './curfew/nightDressing';
import type { GlowMesh } from './curfew/nightDressing';
import { Takes } from './flat/cast';
import { bakeCharacterLight } from './shared/characterLight';
import { FaceExpressions, faceAssetIds } from './shared/faceExpressions';
import { CHASE_ASSETS } from '../chase/ChaseSystem';
import { ChasePath } from '../chase/chaseLogic';
import { ScreenBreath } from '../chase/screenBreath';
import { DAMPENER_ASSETS, STEALTH_ASSETS } from '../stealth/StealthSystem';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { bareEater } from './shared/eaterBare';

/**
 * 2.7 The Chase (script.md 2.7). Night, rain: Leah runs from Depot Nine's streets home the long
 * way she learned in 1.3, an eater behind her; the barriers have shifted, so the way runs through
 * tighter, darker gaps; it ends twenty yards short of Okoye's light. The demo's last scene.
 *
 * THE SET: the curfew route at night (sets.json `curfew_route`, minus CHASE_DROPS: the scaffold's
 * last bays, the lot fence's cut and missing panels, Okoye's shut front) and over it sets.json
 * `chase_route` (art/sets/curfew_route.py): the police cordon across Cutler at the bus, the torn
 * lot fence (the squeeze), the lot's party wall (the vault), the scaffold collapsed across Harlow
 * (the crawl: crouch only, its platform's colliders over a 1.25 m gap), Okoye's door open under
 * two floodlights. Drawn like 1.3: one batch set per 6 m cell of pivots, culled by ViewCuller on
 * curfew_route's zones and portals (the eye's boxes are the zones' whole rects: the lot is
 * walked here), faces nobody can see stripped at load.
 *
 * THE REVEAL (a fresh entry at spawn `default`; a checkpoint restore skips it): she comes out
 * facing north up her street; it stands under the streetlamp up the block (mark
 * `chase_eater_reveal`, the beacon hung there as a sodium key, `chase_reveal_light`), too still,
 * bare (no suit, no screen on it: its true form), the seam down its head faintly alight. "Go, go, go..." and `revealFlicker` s in (or as soon as
 * she is within `revealNear` m) the lamp stutters (`lampLevel`: surges and drops, eased to a
 * plain fade under REDUCE FLASHING) and at `revealPop` it blows (sfx.2_7.lamp, "[A lamp
 * pops]"): in the dark it is already on all fours coming at her (`chase.start({ fromS, surge })`:
 * from the mark's place on the path, `chaseSurge` s at full speed while it is more than
 * `chaseSurgeGap` m off) and it shrieks (`revealShriek` s on: sfx.2_7.shriek, the seam's pale
 * light flaring while its head petals part, A_SoulEater_Shriek).
 *
 * THE PREDATOR (src/chase/EaterGait.ts, gaitLogic.ts): its body is driven by the ground it covers:
 * A_SoulEater_Run (CMU mocap, a lope on its long legs) under `gaitGallopFrom` m/s, all fours on
 * A_SoulEater_Gallop over it (hysteresis to `gaitGallopTo`), the idle when it stops, each take's
 * phase stepped by the distance it moved so feet never skate; its head turned to her within
 * `headTrack` m (at most `headMaxDeg`), so whatever the body does the blank face stays on her.
 * Over every take the menace (src/chase/menaceLogic.ts, applied by EaterGait; tuning `menace*`):
 * a size up, the neck drawn out and bent forward, the back hunched, the forearms and hands
 * pushed down their bones (the hands by its shins), the elbows bent the wrong way, long fingers;
 * the head rolled over (`menaceRollRun`) and jerked by twitches (a miss or a shriek jerks it at
 * once); its seam held split as it closes (`menaceGape*`: the shriek take's open pose, the
 * throat's pale static light by how far it is open, `mawGape`, the teeth rings turning in it).
 * Lost her (a wall between them, or her burst; `chaseHesitate` 0), it stops dead for `losBuy`
 * s, its head tipped right over on its side (`menaceRollStill`), clicking in its throat
 * (sfx.2_7.click), then searches on; seeing her again it shrieks. It wears no suit (the owner:
 * "the eaters don't have the TVs on them"; shared/eaterBare.ts takes the model's chest rig off).
 * Its light is its seam's: the beacon light is its own from the reveal's pop to the grab
 * (carryLight): pale cold blue out of the crack in its head (the `head` bone, EATER_LIGHT_OUT in
 * front of it), lighting its long arms and the wet street round it, breathing slowly
 * (SEAM_HZ, an uneven swell; shallower under REDUCE FLASHING), never a 15 Hz static crawl; the
 * throat's light (`maw_glow`) never quite out (SEAM_FLOOR); its baked inner light on its body
 * (`eaterGlow`); its light's pool on the road under its head (`eaterPool`) and the wet road's
 * streak of it toward the eye (`eaterStreak`): never a flat black shape.
 * Wet footfalls on its own contacts (sfx.2_7.step, a hand lighter than a foot), its breath
 * (sfx.2_7.breath, a loop at its head), a shriek when it sees her again (`chase:regained`,
 * `shriekCooldown`). Near misses (the owner: "when the eater jumps at you your escape isn't
 * obvious. Kinda seems like hes got you and all of a sudden your free"): the lunge is a body
 * (lungeLogic.ts, run by ChaseMind, placed by ChaseSystem against the set's colliders): close
 * behind her as she runs it gathers and springs (A_SoulEater_Pounce, the air torn: sfx.2_7.swipe),
 * aimed past her shoulder, and comes down beside and ahead of her where she can see it: into a
 * car, a post, the fence or a wall beside her (`chase:slam`: sfx.2_7.slam by how hard it hit and
 * the surface's own sound, metal, wire or brick; slumped against it, rolled SLAM_ROLL), or
 * skidding broadside on the wet road (sfx.2_7.skid, rolled SKID_ROLL), or snagging her coat on
 * the way past (sfx.2_7.rip: her look yanked back, her stride checked `tearHold` s at
 * `tearSlow`). On the strike (`chase:miss`) her look is thrown toward where it lands
 * (`missKickDeg`, given back over KICK_OUT), a flash of static (`missJolt`, a third under REDUCE
 * FLASHING, the kick halved), a shot of adrenaline (`chaseAdrenaline`); then it lies clawing at
 * the road (A_SoulEater_Scrabble, its claws scratching: sfx.2_7.step at `scrabbleVolume`), gets
 * up (A_SoulEater_Rise) shrieking, and comes on from where it lies, from a standstill: the time
 * it lost is her gap. At most `chaseLungeMax` a run, `chaseLungeCooldown` s apart; never jump
 * scares.
 * scares. It breaks the street: every streetlamp in DYING_LAMPS within `lampKill` m of it
 * stutters and dies (`lampDie` s; the lens's own material and its pool's glow quads, levels only,
 * the stoop's bulb by intensity) with a pop; the cordon's end barrier (row `chase_cordon_4`,
 * BARRIER_ROW) topples as it passes within `barrierReach` m (`toppleSeconds`, sfx.2_7.barrier)
 * and the torn fence panel (`chase_fence_torn`) bursts flat ahead of it (`fenceSeconds`,
 * sfx.2_7.fence): moving pieces built here from their rows, their colliders laid again where
 * they land. Her heart (sfx.2_7.beat) rises in rate and level as it closes (`heartFar` to
 * `heartNear`, `heartRateLow`..`heartRateHigh`).
 *
 * THE RUN (scenes.json 2_7 `chase`, `traversal`; src/chase): after the reveal (or `startDelay` s
 * after a checkpoint's entry, `startGap` m behind her) the eater follows the `chase`
 * path (two points north of her spawn, arcs over the lot wall and the heap), rubber-banded;
 * losing its line of sight buys seconds; Q burns the dampener for a burst (flag
 * 2_5_has_dampener, set here: she carries it out of the depot); a catch fades and restores the
 * last checkpoint (the entry, `2_7_lot` at the lot's exit, `2_7_harlow` on Harlow). "Go, go,
 * go..." early (trigger 2_7_go). Every suit standing at a dark window on the way (marks
 * `window_suit_*`: a chest screen against the glass and its cold light on the pane) breathes with
 * the eater's passing (ScreenBreath). The chase music; its peak layer rises on Harlow
 * (`peakFrom`, `peakHarlow`) and goes to full on the shout.
 *
 * THE ENDING (shot list; scriptedAt = chase_okoye_seen):
 *  0:00 she rounds the corner; the floodlights blaze (`floodRise`), Okoye in his doorway with his
 *       rig on shouts "Leah! Run!" (A_Okoye_Shout), the music peaks. He reads as a lit figure in
 *       a lit door from the corner, ~23 m off: no parked car on the sightlines to his door
 *       (SIGHT_CLEAR), the floods' baked key on him (characterLights okoye_flood, eased with
 *       them), the vestibule burning amber behind him (bake okoye_vestibule, glow doorway_light),
 *       the fog lifted toward his light (`fogLift*`), her look pulled to his door (`shoutLook*`,
 *       eased, never a lock) and the lens pushed in (`shoutFov`). The eater is the scene's now
 *       (chase:scripted; ctx.chase.drive keeps its static and presence on it), closing to
 *       `closeGap` behind her on the path.
 *  0:03 the grab (`yankMin`..`yankMax` s after the shout, at `yankAt` m on the path if she gets
 *       there first): scares.json `2_7_yank` (kind grab, the last of the four jumps: the sting,
 *       sfx.2_7.yank, a static jolt); her arms thrown up (A_LeahArms_Yanked), feet and look
 *       locked, the chase music cut; her eye thrown back and down onto the wet road over
 *       `dropSeconds` to land on the first shot of cutscene 2_7_ending (event `down`). Rain and
 *       the eater's hum (sfx.2_7.hum) stay.
 *  0:04 cutscene 2_7_ending (cutscenes.json; t = 0 here; Phase 8, the owner: "the eater should
 *       pull leah up in the air with her face about a foot from his, her eyes rolled back and
 *       side view close up with a loud noise and a scream, then ... a hardcore metal music
 *       drop"): flat on her back, the eater looming over her (A_SoulEater_Loom); at 1.3 s (emit
 *       2_7.lift) it stands and hauls her up off the road by the arms (A_SoulEater_Lift), her
 *       eye carried up with it (camera `lifted`) to hang a foot from its blank face, a whine
 *       rising; held; at 3.6 s (2_7.peel) the seam splits and the head peels open in her face
 *       (A_SoulEater_LiftPeel), its teeth rings spin (`teethSpin`), the pale static light deep in
 *       it (`mawLight`: the stoop's light, moved down the throat behind the teeth, MAW_LIGHT_DEEP),
 *       wet tearing; at 4.3 s (2_7.drain) her picture drains toward grey and closes in (post),
 *       pale wisps pull from her mouth to its face (Wisps: additive quads, allocation-free),
 *       muffled static and a slowing heartbeat, rain and wind down (`drainBeds`); at 6.0 s
 *       (2_7.side) a HARD CUT to the side close-up on a hit and her scream (sfx.2_7.hit,
 *       sfx.2_7.scream, played round the gameplay ceiling: the loudest moment of the demo, under
 *       the output's safety clipper; a static jolt `hitJolt`, a third with REDUCE FLASHING): the
 *       two faces in profile a foot apart, her body (model.leah, A_Leah_Lifted, at mark
 *       ending_leah_lifted) hanging from its hands off the ground, her eyes rolled back (the
 *       `rolled` face), her jaw wide (`jawOpen`), a thread of light from her mouth to its maw (a
 *       hard thin line, THREAD_WIDTH), the rain thinned (`sideRain`), the beacon light moved to
 *       mark ending_fill as the fill (`sideFill`), pushed in over 2.8 s; at 8.8 s (2_7.black) a
 *       hard cut to black, the scream cut dead with every bus, scene `end`: a breath of black
 *       (0.6 s), then the metal drop (music.end.metal) with "Thanks for playing the demo", the
 *       logo two bars on, the buttons on the fourth bar's crash (MenuSystem END_TIMING).
 *       The grab stays the demo's fourth and last jump (scares.json 2_7_yank); the cut is its end.
 *
 * LIGHT (four): the night sky, Okoye's floodlights, the cordon's blue beacons (in the reveal the
 * same light hangs under the lamp as its sodium key, then it is the eater's own static light to the
 * grab, then the cordon's again; the side shot's fill), the stoop's bulb (the start:
 * it dies as the eater passes; at the ending the same light is in the maw). Baked: curfew_route's night bake and
 * chase_route's (the floods, the doorway, the beacons).
 *
 * Unreal: the curfew route's level with the chase sub-level (L_TheChase); the chase from DT_Chase,
 * DT_Traversal; the ending a Level Sequence (DT_CutsceneEvents 2_7_ending_*) after the grab's
 * montage; the wisps and the thread a Niagara system.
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

/** Ground distance (m) from (x, z) to the nearest of `regions` (convex polygons as x, z pairs; 0 inside one). Load-time. */
function regionDistance(regions: readonly { poly: number[] }[], x: number, z: number): number {
  let best = Infinity;
  for (const g of regions) {
    const p = g.poly;
    const n = p.length / 2;
    if (n === 1) {
      best = Math.min(best, Math.hypot(x - p[0], z - p[1]));
      continue;
    }
    let inside = true;
    let sign = 0;
    for (let k = 0; k < n; k++) {
      const x0 = p[k * 2];
      const z0 = p[k * 2 + 1];
      const x1 = p[((k + 1) % n) * 2];
      const z1 = p[((k + 1) % n) * 2 + 1];
      const dx = x1 - x0;
      const dz = z1 - z0;
      const cr = dx * (z - z0) - dz * (x - x0);
      if (cr !== 0) {
        if (sign === 0) sign = Math.sign(cr);
        else if (Math.sign(cr) !== sign) inside = false;
      }
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - x0) * dx + (z - z0) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      best = Math.min(best, Math.hypot(x - x0 - t * dx, z - z0 - t * dz));
    }
    if (inside) return 0;
  }
  return best;
}

/** 1.3's glows that stay dark in 2.7 (after curfew the lit rooms are out; the alley's wash has no figure to light): never built. */
const DARK_GLOWS: ReadonlySet<string> = new Set(['windows_curfew', 'alley_wash']);
/** The yank's line: she counts as past the catch this far short of it (m; the `reached` test in update). */
const YANK_LINE = 0.5;
/** How far past a checkpoint line a row must stand to be in the closed street, and how far either side of the line's ends the street runs (m). */
const CLOSED_MARGIN = 0.5;
const CLOSED_SIDE = 3;
/** The shout's sightlines (chase_okoye_seen and chase_catch to his door): a parked car within this of either is not laid (m; one hid him to the chest). */
const SIGHT_CLEAR = 2.6;
const PARKED = /\.car_/;
/** The shout's look pull lets her be when his door is further than this off her view (rad: looking back at it). */
const SHOUT_LOOK_OFF = 1.4;
/** Kit pieces that are the street itself (fronts, ground, lamps, fences, barriers): never cleared. */
const STREET_FABRIC = /\.(tenement|shopfront|corner_store|pavement|road|kerb|okoye|street_lamp|fence|hoarding|barrier|decal)/;

/** A curfew_route row of loose street clutter (no emit slot) standing in one of `closed`'s boxes. */
function clutterIn(r: SetPlacement, closed: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[]): boolean {
  if (r.emit || STREET_FABRIC.test(r.asset)) return false;
  const x = r.pos[0];
  const z = r.pos[2];
  for (let i = 0; i < closed.length; i++) {
    const b = closed[i];
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) return true;
  }
  return false;
}

/** A suit at a dark window: its chest screen and its light on the glass. */
interface WindowSuit {
  screen: THREE.Mesh;
  wash: THREE.Mesh;
  x: number;
  z: number;
}

/** curfew_route rows the chase lays its own over (sets.json chase_route `frame`). */
const CHASE_DROPS: ReadonlySet<string> = new Set([
  'scaffold_4', 'scaffold_5', 'lot_fence_1', 'lot_fence_4', 'okoye_repair',
  // the checkpoints' crowd barriers: concrete jersey blocks in 2.7 (chase_checkpoint_*)
  'checkpoint_barrier_0', 'checkpoint_barrier_1', 'checkpoint_barrier_2',
  'checkpoint_street_0', 'checkpoint_street_1', 'checkpoint_street_2',
  'main_east_barrier_0', 'main_east_barrier_1', 'main_east_barrier_2', 'checkpoint_works',
]);
const EYE_LOW = 0.5;
const EYE_HIGH = 3.0;
const LENS_GLOW = 1.6;
const FLOOD_GLOW = 2.2;
const BEACON_GLOW = 1.8;
const DOORWAY_GLOW = 1.3;
/** How far the doorway's light stands off the vestibule's back wall toward the street (m). */
const DOORWAY_STANDOFF = 0.3;
const WINDOW_TINT = '#c8d4d0';
/** A row's pivot within `half` m of the segment a-b (x z pairs). */
function nearSegment(x: number, z: number, a: readonly number[], b: readonly number[], half: number): boolean {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((x - a[0]) * dx + (z - a[2]) * dz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - a[0] - t * dx, z - a[2] - t * dz) < half;
}

/** Okoye's chest screens (as in his shop). */
const OKOYE_SCREEN = { gain: 0.65, tint: '#b4b8b4' };
/** Leah's own screens in the side shot: dim, her suit nearly dead. */
const LEAH_SCREEN = { gain: 0.3, tint: '#b8c4c8' };
const MAW_TINT = '#d8e2ff';
/** The side shot's fill on her face (the beacon moved to mark ending_fill). */
const SIDE_FILL_TINT = '#9fb4d8';
/** The thread of light from her mouth to the maw: a thin, hard, bright line (m wide; opacity). */
const THREAD_WIDTH = 0.014;
const THREAD_OPACITY = 0.95;
/** How far down the throat (teeth_ring_1's local -Y, behind the rings) the maw's light sits. */
const MAW_LIGHT_DEEP = 0.12;
/** The street lamps on its way that die as it passes (curfew_route / chase_route rows; lamp_4_6 blows in the reveal). */
const DYING_LAMPS: readonly string[] = ['lamp_4_6', 'lamp_4_8', 'lamp_cutler_12', 'chase_gap_lamp', 'lamp_cutler_26s', 'lamp_cutler_40', 'lamp_harlow_8w', 'lamp_harlow_20w', 'lamp_harlow_33'];
const REVEAL_LAMP = 'lamp_4_6';
/** The lamps' glows whose quads die with them (within LAMP_QUAD_REACH m of the pole). */
const LAMP_GLOWS: readonly string[] = ['lamp_pools', 'lamp_footway', 'lamp_gutter', 'lamp_gutter_spill', 'gap_pool'];
const LAMP_QUAD_REACH = 3.6;
/** A lamp's head over its pole (m): where its pop is heard. */
const LAMP_HEAD = 5;
/** The moving pieces it breaks (chase_route rows, laid by the scene instead of the set). */
const BARRIER_ROW = 'chase_cordon_4';
const FENCE_ROW = 'chase_fence_torn';
/** The reveal light's sodium (the beacon light hung under the lamp's head). */
const SODIUM = '#ffb25a';
const BEACON_TINT = '#5a7cff';
/** The miss's static flash and the look's kick (s). */
const MISS_FLASH = 0.35;
const KICK_IN = 0.09;
const KICK_OUT = 0.45;
/** Its seam's light flares as it hits the road or a solid (its light on itself and the road round it), dying over this long (s). */
const FLARE_SECONDS = 1.4;
/** The look's kick goes this share of the way to where it struck (at most `missKickDeg`). */
const KICK_SHARE = 0.7;
/** Its glow while it lies (0..1) comes up and goes at these rates (1/s): never a black shape on the road. */
const DOWN_GLOW_IN = 6;
const DOWN_GLOW_OUT = 1.5;
/** Down, its light moves toward the eye that sees it (m out, m up), lighting the side of it she sees and what it hit. */
const DOWN_LIGHT_OUT = 0.8;
const DOWN_LIGHT_UP = 0.7;

/** Its body rolled over on its shoulder (rad) as it skids, and slumped against what it hit. */
const SKID_ROLL = 0.3;
const SLAM_ROLL = 0.5;
/** Its claws on the road while it lies scrabbling: a scratch every SCRABBLE_GAP..+SCRABBLE_JITTER s. */
const SCRABBLE_GAP = 0.07;
const SCRABBLE_JITTER = 0.09;
/** Its inner light (the baked figure glow) as it looms over her in the ending, before the peel lights it. */
const LOOM_GLOW = 0.35;
/** Its own light (the cordon's beacon light carried on it from the reveal to the grab): the pale cold blue of its seam. */
const EATER_LIGHT_TINT = '#a8c4ff';
/** That light stands this far out in front of its head (m) and this far above the head bone (m): the seam's light spilling forward and down. */
const EATER_LIGHT_OUT = 0.45;
const EATER_LIGHT_UP = 0.05;
/** How far that light's place turns toward the eye (a share of its heading added to the way to the eye): its seen side stays lit. */
const EATER_LIGHT_EYE = 0.8;
/** Its seam's light on the wet road under its head (a soft radial pool) and the streak of its reflection toward the eye. */
const POOL_TINT = '#86a6e0';
const POOL_SIZE = 3.4;
const STREAK_TINT = '#a8bce0';
const STREAK_LEN = 2.6;
const STREAK_WIDE = 0.7;
/** Its seam's light breathes: two slow swells (Hz) summed, unevenly; SEAM_DEPTH of it (SEAM_CALM under REDUCE FLASHING). Its throat's light never quite out (SEAM_FLOOR of `mawGape`). */
const SEAM_HZ = 0.55;
const SEAM_HZ2 = 1.37;
const SEAM_DEPTH = 0.3;
const SEAM_CALM = 0.1;
const SEAM_FLOOR = 0.3;
const GRAB_SCARE = '2_7_yank';
const ENDING = '2_7_ending';
const LOCK = '2_7:down';
const WISP_MAX = 12;

const _box = new THREE.Box3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _feet = new THREE.Vector3();
const _tan = new THREE.Vector3();
const smooth = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** A street lamp on its way: its lens, its pool quads, and how long since it began to die (-1 alive). */
interface DyingLamp {
  name: string;
  x: number;
  z: number;
  lens: THREE.MeshLambertMaterial | null;
  quads: { g: GlowMesh; i: number }[];
  t: number;
  /** Its stutter's length (s), and its level now (0..1). */
  die: number;
  level: number;
}

/** A piece it breaks: its meshes on a pivot at the edge it goes over, its colliders, its fall (s since, -1 standing). */
interface Piece {
  pivot: THREE.Group;
  /** The prop's own frame (its pivot's rest) and the collider frame. */
  pos: [number, number, number];
  rotY: number;
  colliders: BoxCollider[];
  t: number;
  done: boolean;
}

export default class TheChase extends BaseScene {
  readonly assets = [
    ...this.setAssets('curfew_route', 'chase_route'),
    'model.soul_eater', 'model.okoye', 'model.leah', 'model.arms.leah', ...faceAssetIds('leah'),
    'amb.rain.distant', 'amb.street.wind', 'sfx.siren.distant', 'sfx.buzz.tube', 'sfx.voice.murmur',
    'sfx.footstep.concrete', 'sfx.footstep.water',
    'sfx.2_7.yank', 'sfx.2_7.tear', 'sfx.2_7.whine', 'sfx.2_7.heart', 'sfx.2_7.hum', 'sfx.2_7.drain', 'sfx.2_7.hit', 'sfx.2_7.scream', 'sfx.cine.tone',
    'sfx.2_7.step', 'sfx.2_7.breath', 'sfx.2_7.shriek', 'sfx.2_7.swipe', 'sfx.2_7.scrape.metal', 'sfx.2_7.scrape.brick',
    'sfx.2_7.barrier', 'sfx.2_7.fence', 'sfx.2_7.lamp', 'sfx.2_7.beat', 'sfx.2_7.click',
    'sfx.2_7.slam', 'sfx.2_7.skid', 'sfx.2_7.rip',
    ...CHASE_ASSETS, ...STEALTH_ASSETS, ...DAMPENER_ASSETS, ...SCARE_ASSETS,
  ];

  private batches: Batch[] = [];
  private batchRec = new Float64Array(0);
  /** One multi-draw call per material for the cells (blocks/cellDraw.ts); `batches[i].mesh.visible` is passed on by `cells.sync()`. */
  private cells: CellDraw | null = null;
  private culler!: ViewCuller;
  /** Triangles dropped by stripHidden / stripUnseen at load (debug, smoke). */
  stripped = 0;
  private readonly n: Record<string, number> = {};
  private bakeList: readonly BakeEmitterDef[] | null = null;
  private glows = new Map<string, GlowMesh>();
  private rain: Rain | null = null;
  // lights
  private flood: THREE.PointLight | null = null;
  private floodBase = 0;
  private beacon: THREE.PointLight | null = null;
  private beaconBase = 0;
  private stoop: THREE.PointLight | null = null;
  private floodMat!: THREE.MeshLambertMaterial;
  private beaconMat!: THREE.MeshLambertMaterial;
  private floodLevel = 0;
  private floodTarget = 0;
  /** The fog's lift on the shout (0 the night's, 1 lifted toward the shop: fogLiftNear / fogLiftFar), and the night's own. */
  private fogK = 0;
  private fogNear0 = 6;
  private fogFar0 = 26;
  // the cast
  private eater!: THREE.Object3D;
  private eaterTakes: Takes | null = null;
  /** Its body on the run (EaterGait: the run, the gallop, the swipe and the shriek by its ground speed). */
  private gait: EaterGait | null = null;
  /** Its ground speed (m/s, measured from its progress, eased) and its turn (deg, eased). */
  private gaitSpeed = 0;
  /** >= 0 once its feet were read last frame (its ground speed from them). */
  private lastS = -1;
  private lastX = 0;
  private lastZ = 0;
  private eaterYaw = 0;
  private breathLoop: AudioHandle | null = null;
  /** Its own light (the beacon light, on it from the reveal's pop to the grab), its pool and its reflection on the road, the static's step. */
  private lightOnEater = false;
  private head: THREE.Object3D | null = null;
  private pool: THREE.Mesh | null = null;
  private poolMat: THREE.MeshLambertMaterial | null = null;
  private streak: THREE.Mesh | null = null;
  private streakMat: THREE.MeshLambertMaterial | null = null;
  private seamK = 1;
  private lastClick = -100;
  // the reveal: s since the entry (-1: none), the lamp blown, the shriek to come (s, -1 none), the last shriek's time
  private revealT = -1;
  private revealPopped = false;
  private shriekIn = -1;
  private lastShriek = -100;
  private revealS = 0;
  // the lamps it kills, the pieces it breaks
  private readonly lamps: DyingLamp[] = [];
  private revealLamp: DyingLamp | null = null;
  private stoopT = -1;
  private stoopBase = 0;
  private barrier: Piece | null = null;
  private fence: Piece | null = null;
  private fenceS = 0;
  // the near miss: the static flash (s since, -1 none), the look's kick (s since, -1 none; its yaw and pitch, rad; applied so far)
  private missT = -1;
  private kickT = -1;
  private kickYaw = 0;
  private kickPitch = 0;
  private kickDoneYaw = 0;
  private kickDonePitch = 0;
  private misses = 0;
  // the lunge's body: its roll on the road (rad), the next scratch of its claws (s), her coat held (s left)
  private lungeRoll = 0;
  private scratchIn = 0;
  private tearT = -1;
  private flare = 0;
  /** Its glow while it lies on the road (0..1), and its light's lift over its base from the flare and that glow. */
  private downGlow = 0;
  private bodyLift = 0;
  // her heart
  private heartPhase = 0;
  private lastDt = 1 / 60;
  private readonly teeth: THREE.Object3D[] = [];
  private mawScreen: THREE.MeshLambertMaterial | null = null;
  private mawAt: THREE.Object3D | null = null;
  private okoye!: THREE.Object3D;
  private okoyeTakes: Takes | null = null;
  /** The floods' baked key on Okoye (characterLights okoye_flood), eased with them. */
  private readonly okoyeKey = { value: 0 };
  private leahBody!: THREE.Object3D;
  private leahTakes: Takes | null = null;
  private leahJaw: THREE.Object3D | null = null;
  // the windows
  private readonly windows: WindowSuit[] = [];
  private breath: ScreenBreath | null = null;
  private readonly windowMats: { mat: THREE.MeshLambertMaterial; pos: THREE.Vector3; base: number }[] = [];
  // the ending
  private path: ChasePath | null = null;
  private herS = 0;
  private eaterS = 0;
  private gap0 = 0;
  /** The catch (chase_catch) and the way on from it to Okoye's door (unit, x z). */
  /** Okoye's door (chase_okoye_door, x z): the shout's look pull. */
  private doorX = 0;
  private doorZ = 0;
  private catchX = 0;
  private catchZ = 0;
  private catchAx = 0;
  private catchAz = -1;
  /** 'reveal' (it stands in the lamp) -> 'run' -> 'final' (the shout) -> 'drop' (the grab) -> 'down' -> 'ending' (the cutscene). */
  phase: 'reveal' | 'run' | 'final' | 'drop' | 'down' | 'ending' = 'run';
  private t = 0;
  private phaseT = 0;
  private readonly camA = new THREE.Vector3();
  private readonly camB = new THREE.Vector3();
  private readonly qA = new THREE.Quaternion();
  private readonly qB = new THREE.Quaternion();
  private fovA = 65;
  private fovB = 66;
  private peelT = -1;
  private drainT = -1;
  private side = false;
  private peakHarlow = false;
  private beds: { h: AudioHandle; vol: number }[] = [];
  private hum: AudioHandle | null = null;
  private drain: AudioHandle | null = null;
  /** The cut to the side close-up: the hit and her scream (cut dead by the black), the picture's jolt (s since the cut, -1 = none). */
  private endHit: AudioHandle | null = null;
  private scream: AudioHandle | null = null;
  private joltT = -1;
  // wisps and the thread
  private readonly wisps: THREE.Mesh[] = [];
  private readonly wispMats: THREE.MeshLambertMaterial[] = [];
  private readonly wispU = new Float32Array(WISP_MAX);
  private readonly wispSide = new Float32Array(WISP_MAX);
  private thread: THREE.Mesh | null = null;
  private threadMat: THREE.MeshLambertMaterial | null = null;
  private readonly mouth = new THREE.Vector3();
  private readonly mawPos = new THREE.Vector3();
  /** Read by the smoke test: the scene time the grab hit, -1 not yet. */
  grabAt = -1;

  constructor(ctx: GameContext) {
    super('2_7', ctx);
  }

  private tv(key: string, fallback: number): number {
    return (this.n[key] = this.tuningValue(key, fallback));
  }

  /**
   * Where the eye can be on the run, as convex ground polygons (x, z pairs): the cull zones'
   * `stand` rects (else their rects), each clipped by the catch line: once `yankMin` s have run
   * from the shout, being past the line (by YANK_LINE) yanks her at once, so she gets no further
   * past the catch toward Okoye's door than `yankMin` s at her run speed; a box
   * (1 m round) over the chase path's ground points no rect holds (the lot, walked only here);
   * and each of the ending's camera positions (a one-point polygon, its height kept).
   */
  private eyeRegions(ctx: GameContext, zones: readonly CullZoneDef[]): { poly: number[]; y?: number }[] {
    const out: { poly: number[]; y?: number }[] = [];
    const cm = this.mark('chase_catch').pos;
    const dm = this.mark('chase_okoye_door').pos;
    const al = Math.hypot(dm[0] - cm[0], dm[2] - cm[2]) || 1;
    const ax = (dm[0] - cm[0]) / al;
    const az = (dm[2] - cm[2]) / al;
    const past = this.n.yankMin * ctx.player.tuning.run + YANK_LINE;
    // Sutherland-Hodgman against the one half-plane (p - catch) . axis <= past
    const side = (x: number, z: number) => past - ((x - cm[0]) * ax + (z - cm[2]) * az);
    const rects: { minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
    for (const zn of zones) for (const r of zn.stand ?? zn.rects) rects.push(r);
    for (const r of rects) {
      const src = [r.minX, r.minZ, r.maxX, r.minZ, r.maxX, r.maxZ, r.minX, r.maxZ];
      const poly: number[] = [];
      for (let k = 0; k < 4; k++) {
        const x0 = src[k * 2];
        const z0 = src[k * 2 + 1];
        const x1 = src[((k + 1) % 4) * 2];
        const z1 = src[((k + 1) % 4) * 2 + 1];
        const s0 = side(x0, z0);
        const s1 = side(x1, z1);
        if (s0 >= 0) poly.push(x0, z0);
        if ((s0 >= 0) !== (s1 >= 0)) {
          const t = s0 / (s0 - s1);
          poly.push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
        }
      }
      if (poly.length >= 6) out.push({ poly });
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const q of this.def.paths?.chase?.points ?? []) {
      if (q[1] > 0.5) continue; // the eater's arcs over the wall and the heap
      if (rects.some((r) => q[0] >= r.minX && q[0] <= r.maxX && q[2] >= r.minZ && q[2] <= r.maxZ)) continue;
      minX = Math.min(minX, q[0] - 1);
      maxX = Math.max(maxX, q[0] + 1);
      minZ = Math.min(minZ, q[2] - 1);
      maxZ = Math.max(maxZ, q[2] + 1);
    }
    if (minX < maxX) out.push({ poly: [minX, minZ, maxX, minZ, maxX, maxZ, minX, maxZ] });
    for (const e of ctx.data.cutscenes.cutscenes[ENDING]?.events ?? []) {
      if (e.do !== 'camera' || e.mode !== 'third') continue;
      for (const k of [e.from, e.to]) if (k?.pos) out.push({ poly: [k.pos[0], k.pos[2]], y: k.pos[1] });
    }
    return out;
  }

  /**
   * The streets closed in 2.7 (her street south of its jersey line, Main west of Okoye's beyond
   * its line, Cutler west behind its hoarding), as ground boxes read from the lines' named rows: in 2.7 they are
   * cleared of their street clutter (clutterIn), dark and empty beyond the concrete.
   */
  private closedStreets(): { minX: number; maxX: number; minZ: number; maxZ: number }[] {
    const s = 'curfew_route';
    const n = this.setPos(s, 'checkpoint_north');
    const so = this.setPos(s, 'checkpoint_south');
    const w = this.setPos(s, 'checkpoint_street_west');
    const e = this.setPos(s, 'checkpoint_street_east');
    // Cutler west of her street, behind the site hoarding (chase_route `chase_cutler_shut_*`): nobody
    // sees the ground beyond its 2.4 m boards
    const h0 = this.setPos('chase_route', 'chase_cutler_shut_0');
    const h5 = this.setPos('chase_route', 'chase_cutler_shut_5');
    return [
      { minX: -Infinity, maxX: so[0] - CLOSED_MARGIN, minZ: n[2] - CLOSED_SIDE, maxZ: so[2] + CLOSED_SIDE },
      { minX: w[0] - CLOSED_SIDE, maxX: e[0] + CLOSED_SIDE, minZ: -Infinity, maxZ: e[2] - CLOSED_MARGIN },
      { minX: -Infinity, maxX: Math.min(h0[0], h5[0]) - CLOSED_MARGIN, minZ: h0[2] - CLOSED_SIDE, maxZ: h5[2] + CLOSED_SIDE },
    ];
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of TUNING) this.tv(k, f);
    const lights = this.addLights(this.def.lights);
    this.flood = (lights.get('flood') as THREE.PointLight | undefined) ?? null;
    this.floodBase = this.flood?.intensity ?? 0;
    this.beacon = (lights.get('beacon') as THREE.PointLight | undefined) ?? null;
    this.beaconBase = this.beacon?.intensity ?? 0;
    this.stoop = (lights.get('stoop') as THREE.PointLight | undefined) ?? null;

    const route = ctx.data.sets?.sets.curfew_route;
    const fogFar = this.def.environment?.fog?.far ?? 30;
    this.fogNear0 = this.def.environment?.fog?.near ?? 6;
    this.fogFar0 = fogFar;
    const zones: ViewZone[] = (route?.cull?.zones ?? []).map((z) => ({ id: z.id, rects: z.rects.map((r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ })) }));
    const portals: ViewPortal[] = (route?.cull?.portals ?? []).map((p) => ({ a: p.a, b: p.b, z: p.z, x1: p.x1, x2: p.x2 }));
    this.culler = new ViewCuller(zones, portals, fogFar);

    // emissive parts: the street lamps' lenses, the dead ones, her door's glass dark; Okoye's floods,
    // his doorway, the cordon's beacons
    const lensMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb25a', noSnap: true }));
    lensMat.emissiveIntensity = LENS_GLOW;
    const deadLens = this.own(createPS1Material({ color: '#2c2a26', noSnap: true }));
    const darkGlass = this.own(createPS1Material({ color: '#14181a', noSnap: true }));
    this.floodMat = this.own(createPS1Material({ color: '#000000', emissive: '#fff0d0', noSnap: true }));
    this.beaconMat = this.own(createPS1Material({ color: '#000000', emissive: '#5a7cff', noSnap: true }));
    const doorMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb060', noSnap: true }));
    doorMat.emissiveIntensity = DOORWAY_GLOW;
    const emit = (p: SetPlacement) =>
      p.emit === 'lamp' || p.emit === 'lamp_gutter' ? lensMat
        : p.emit === 'flood' ? this.floodMat
          : p.emit === 'beacon' ? this.beaconMat
            : p.emit === 'doorway' ? doorMat
              : p.emit === 'glass' ? darkGlass
                : p.emit ? deadLens : undefined;

    // the route and the chase's rows, one batch set per 6 m cell of pivots
    const cell = route?.cullCell ?? 6;
    const rows = this.setPlacements('curfew_route');
    const extra = this.setPlacements('chase_route');
    const cells = new Map<string, { a: Set<number>; b: Set<number> }>();
    const bucket = (p: SetPlacement, i: number, which: 'a' | 'b') => {
      const key = cellOf(p.pos[0], p.pos[2], cell);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { a: new Set(), b: new Set() }));
      c[which].add(i);
    };
    const closed = this.closedStreets();
    // the shout: no parked car between the corner and his door (he is seen whole in his light)
    const door = this.mark('chase_okoye_door').pos;
    const seen = this.mark('chase_okoye_seen').pos;
    const catchAt = this.mark('chase_catch').pos;
    const onSight = (r: SetPlacement) => PARKED.test(r.asset)
      && (nearSegment(r.pos[0], r.pos[2], seen, door, SIGHT_CLEAR) || nearSegment(r.pos[0], r.pos[2], catchAt, door, SIGHT_CLEAR));
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.name ? CHASE_DROPS.has(r.name) : clutterIn(r, closed) || onSight(r)) continue;
      bucket(r, i, 'a');
    }
    // the pieces it breaks are the scene's (moving), not the set's
    const broken = new Set([BARRIER_ROW, FENCE_ROW]);
    for (let i = 0; i < extra.length; i++) if (!extra[i].name || !broken.has(extra[i].name!)) bucket(extra[i], i, 'b');
    const lenses: THREE.Mesh[] = [];
    // the lamps on its way keep a lens of their own (each dies alone)
    const lampLens = new Map<string, THREE.MeshLambertMaterial>();
    const ownLens = (p: SetPlacement, parts: { emits: THREE.Mesh[] }): boolean => {
      if (!p.name || !DYING_LAMPS.includes(p.name)) return false;
      const mat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb25a', noSnap: true }));
      mat.emissiveIntensity = LENS_GLOW;
      for (const m of parts.emits) m.material = mat;
      lampLens.set(p.name, mat);
      return true;
    };
    for (const c of cells.values()) {
      this.placeSet('curfew_route', {
        filter: (_p, i) => c.a.has(i),
        emit,
        each: (p, parts) => {
          if ((p.emit === 'lamp' || p.emit === 'lamp_gutter') && !ownLens(p, parts)) lenses.push(...parts.emits);
          // the site fence across the alley: seen through, as in 1.3
          if (p.name?.startsWith('alley_fence')) for (const col of parts.colliders) col.seeThrough = true;
        },
      });
      this.placeSet('chase_route', {
        filter: (_p, i) => c.b.has(i),
        emit,
        each: (p, parts) => {
          if (p.emit === 'lamp') ownLens(p, parts);
          // the shop's light in the vestibule: stood off its back wall (2 cm in the kit: the wall won the depth test)
          if (p.emit !== 'doorway') return;
          const ry = THREE.MathUtils.degToRad(p.rotY ?? 0);
          for (const m of parts.emits) { m.position.x += Math.sin(ry) * DOORWAY_STANDOFF; m.position.z += Math.cos(ry) * DOORWAY_STANDOFF; }
        },
      });
      for (const mesh of this.flushProps()) this.batch(mesh);
    }
    // faces nobody can see go (as 1.3): pressed into a neighbour (stripHidden), turned away from
    // everywhere the eye can be on the run (stripUnseen: the corners of eyeRegions, from EYE_LOW
    // to EYE_HIGH) or wholly further than the fog's far plane from all of it (stripBeyond: past
    // it a face draws as flat fog)
    const volumes = buildingVolumes(this.collision.boxes);
    const regions = this.eyeRegions(ctx, route?.cull?.zones ?? []);
    const eyes: number[] = [];
    for (const g of regions) {
      for (let k = 0; k < g.poly.length; k += 2) {
        if (g.y !== undefined) eyes.push(g.poly[k], g.y, g.poly[k + 1]);
        else for (const y of [EYE_LOW, EYE_HIGH]) eyes.push(g.poly[k], y, g.poly[k + 1]);
      }
    }
    const far = this.def.environment?.fog?.far ?? 30;
    const within = (x: number, z: number) => regionDistance(regions, x, z) <= far;
    for (const b of this.batches) {
      const before = b.mesh.geometry.getAttribute('position').count / 3;
      let geo = stripHidden(b.mesh.geometry, volumes);
      if (!b.mesh.name.endsWith(':cut')) {
        const seen = stripUnseen(geo, eyes);
        if (seen !== geo && geo !== b.mesh.geometry) geo.dispose();
        geo = seen;
      }
      const near = stripBeyond(geo, within);
      if (near !== geo && geo !== b.mesh.geometry) geo.dispose();
      geo = near;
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
    // the lamp lenses: one mesh, one draw call
    if (lenses.length) {
      const merged = mergeGeometries(lenses.map((m) => m.geometry), false);
      if (merged) {
        for (const m of lenses) {
          m.parent?.remove(m);
          m.geometry.dispose();
        }
        const lens = new THREE.Mesh(merged, lensMat);
        this.ownGeometry(lens, merged);
        lens.name = 'lamp_lenses';
        lens.matrixAutoUpdate = false;
        this.scene.add(lens);
      }
    }

    // night light on the wet street (both sets' glows): after curfew the lit rooms are out, the
    // alley's wash has no figure to light
    const glowDefs = [...(route?.glows ?? []), ...(ctx.data.sets?.sets.chase_route?.glows ?? [])].filter((g) => !DARK_GLOWS.has(g.id));
    this.glows = buildGlowMeshes(this.scene, glowDefs, 'night', (m) => this.own(m), (m, geo) => this.ownGeometry(m, geo), (id) => ctx.assets.getTexture(id));
    // the lamps on its way: their lenses and the pool quads under them (nearest pole within LAMP_QUAD_REACH)
    const poles: { name: string; x: number; z: number }[] = [];
    for (const name of DYING_LAMPS) {
      const set = this.setPlacements('curfew_route').some((r) => r.name === name) ? 'curfew_route' : 'chase_route';
      const at = this.setPos(set, name);
      poles.push({ name, x: at[0], z: at[2] });
      this.lamps.push({ name, x: at[0], z: at[2], lens: lampLens.get(name) ?? null, quads: [], t: -1, die: 1, level: 1 });
    }
    this.revealLamp = this.lamps.find((l) => l.name === REVEAL_LAMP) ?? null;
    for (const gd of glowDefs) {
      if (!LAMP_GLOWS.includes(gd.id)) continue;
      const gm = this.glows.get(gd.id);
      if (!gm) continue;
      const qs = glowQuads(gd);
      for (let i = 0; i < qs.length; i++) {
        let best = -1;
        let bd = LAMP_QUAD_REACH;
        for (let k = 0; k < poles.length; k++) {
          const d = Math.hypot(qs[i].pos[0] - poles[k].x, qs[i].pos[2] - poles[k].z);
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        if (best >= 0) this.lamps[best].quads.push({ g: gm, i });
      }
    }
    // the pieces it breaks: the cordon's barrier (shouldered over west, off its foot's edge) and the
    // torn fence's panel (ripped down flat into the lot)
    const br = this.setEntry('chase_route', BARRIER_ROW);
    if (br) this.barrier = this.piece(br, [0, 0, 0.4], this.beaconMat);
    const fr = this.setEntry('chase_route', FENCE_ROW);
    if (fr) this.fence = this.piece(fr, [0, 0, 0], undefined);

    this.rain = new Rain(this.n.rainOpacity);
    this.own(this.rain.material);
    this.ownGeometry(this.rain.mesh, this.rain.geometry);
    this.scene.add(this.rain.mesh);

    this.buildWindows();

    // the eater (placed and turned by ChaseSystem while it runs; the scene's at the end)
    const em = this.mark('ending_eater');
    this.eater = this.addModel('model.soul_eater', em.pos, em.yaw, { name: 'chase_eater' });
    this.eater.rotation.order = 'YXZ';
    this.eater.visible = false;
    this.eater.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.frustumCulled = false;
      if (o.name.startsWith('teeth_ring_')) this.teeth.push(o);
      if (o.name === 'teeth_ring_1') this.mawAt = o;
      if (m.isMesh && m.name === 'maw_glow') this.mawScreen = this.liveScreen(m, undefined, 0, MAW_TINT);
    });
    // its true form: no suit, no screens on it (its light is its seam's, carryLight)
    bareEater(this.eater);
    this.teeth.sort((a, b) => (a.name < b.name ? -1 : 1));
    setFigureGlow(this.eater, 0);
    this.eaterTakes = new Takes(this.eater);
    this.gait = new EaterGait(this.eater, this.eaterTakes.mixer);
    this.gait.tuning = { standBelow: this.n.gaitStand, gallopFrom: this.n.gaitGallopFrom, gallopTo: this.n.gaitGallopTo, blend: this.n.gaitBlend };
    this.gait.headTrack = this.n.headTrack;
    const menace = { ...MENACE_DEFAULTS };
    for (const k of Object.keys(MENACE_DEFAULTS) as (keyof MenaceTuning)[]) menace[k] = this.n[menaceKey(k)];
    this.gait.menaceTuning = menace;
    this.head = this.eater.getObjectByName('head') ?? null;
    // its seam's light on the road under it and the wet road's streak of it toward the eye
    this.poolMat = this.own(createGlowMaterial(POOL_TINT, 1, false, 'radial', 1, { fogFloor: 0.25 }));
    const pg = new THREE.PlaneGeometry(POOL_SIZE, POOL_SIZE);
    pg.rotateX(-Math.PI / 2);
    this.pool = new THREE.Mesh(pg, this.poolMat);
    this.ownGeometry(this.pool, pg);
    this.streakMat = this.own(createGlowMaterial(STREAK_TINT, 1, false, 'streak', 1, { fogFloor: 0.3 }));
    // lying on the road, its length along local -Z (toward the eye), from its foot at the origin
    const sg = new THREE.PlaneGeometry(STREAK_WIDE, STREAK_LEN);
    sg.rotateX(-Math.PI / 2);
    sg.translate(0, 0, -STREAK_LEN / 2);
    this.streak = new THREE.Mesh(sg, this.streakMat);
    this.ownGeometry(this.streak, sg);
    for (const m of [this.pool, this.streak]) {
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 2;
      m.userData.noShadow = true;
      this.scene.add(m);
    }
    this.gait.headMax = THREE.MathUtils.degToRad(this.n.headMaxDeg);
    // Okoye in his open doorway, his rig on
    const om = this.mark('chase_okoye_door');
    this.okoye = this.addModel('model.okoye', om.pos, om.yaw, { name: 'okoye' });
    this.okoye.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.name === 'opt_rig') m.visible = true;
      if (m.name === 'screen_front' || m.name === 'screen_back') this.liveScreen(m, undefined, OKOYE_SCREEN.gain, OKOYE_SCREEN.tint);
    });
    // the floods' key on him (its gain follows them: applyFlood), so he reads lit in his doorway from the corner
    bakeCharacterLight(this.okoye, this.characterLight('okoye_flood'), (mesh, g) => this.ownGeometry(mesh, g), (mat) => this.own(mat), this.okoyeKey);
    this.okoyeTakes = new Takes(this.okoye);
    // her body for the side close-up, hanging from the eater's hands (hidden until the cut)
    const lm = this.mark('ending_leah_lifted');
    this.leahBody = this.addModel('model.leah', lm.pos, lm.yaw, { name: 'leah_body' });
    this.leahBody.visible = false;
    this.leahBody.traverse((o) => {
      const m = o as THREE.Mesh;
      if (o.name === 'jaw') this.leahJaw = o;
      if (m.isMesh) m.frustumCulled = false;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, LEAH_SCREEN.gain, LEAH_SCREEN.tint);
    });
    FaceExpressions.for(this.leahBody, ctx.assets, { inPlace: true })?.set('rolled');
    this.leahTakes = new Takes(this.leahBody);
    this.leahTakes.play('A_Leah_Lifted', 0);

    // the wisps and the thread (shown at the end only)
    for (let i = 0; i < WISP_MAX; i++) {
      const mat = this.own(createGlowMaterial('#e4ecff', 0.55, false, 'radial'));
      const geo = new THREE.PlaneGeometry(0.16, 0.16);
      const w = new THREE.Mesh(geo, mat);
      this.ownGeometry(w, geo);
      w.visible = false;
      w.frustumCulled = false;
      w.renderOrder = 3;
      this.scene.add(w);
      this.wisps.push(w);
      this.wispMats.push(mat);
      this.wispSide[i] = ((i * 0.618) % 1) * 2 - 1;
    }
    const tm = this.own(createGlowMaterial('#f4f8ff', THREAD_OPACITY, false, 'flat'));
    const tg = new THREE.PlaneGeometry(1, 1);
    tg.translate(0, 0.5, 0);
    this.thread = new THREE.Mesh(tg, tm);
    this.threadMat = tm;
    this.ownGeometry(this.thread, tg);
    this.thread.visible = false;
    this.thread.frustumCulled = false;
    this.thread.renderOrder = 3;
    this.scene.add(this.thread);

    const cm = this.mark('chase_catch').pos;
    const dm = this.mark('chase_okoye_door').pos;
    this.catchX = cm[0];
    this.catchZ = cm[2];
    this.doorX = dm[0];
    this.doorZ = dm[2];
    const al = Math.hypot(dm[0] - cm[0], dm[2] - cm[2]) || 1;
    this.catchAx = (dm[0] - cm[0]) / al;
    this.catchAz = (dm[2] - cm[2]) / al;

    // the chase path (the scene's copy: the last stretch is the scene's)
    const pa = this.def.paths?.[this.def.chase?.path ?? 'chase'];
    this.path = pa ? new ChasePath(pa.points) : null;
    const rv = this.mark('chase_eater_reveal').pos;
    this.revealS = this.path ? this.path.project(rv[0], rv[2]) : 0;
    if (fr && this.path) this.fenceS = this.path.project(fr.pos[0], fr.pos[2]);
  }

  /**
   * A piece of a set's row it breaks, laid by the scene: its meshes baked with the night's light
   * (as the set's are, so it reads the same standing) on a pivot at `edge` (the prop's own frame:
   * the edge it goes over), its UCX hulls kept hidden on the pivot so its colliders follow it down
   * (propColliders on the pivot), its emit parts with `emit`. Load time.
   */
  private piece(row: SetPlacement, edge: [number, number, number], emit: THREE.MeshLambertMaterial | undefined): Piece {
    const root = this.ctx.assets.getModel(row.asset);
    const rotY = THREE.MathUtils.degToRad(row.rotY ?? 0);
    root.position.set(row.pos[0], row.pos[1], row.pos[2]);
    root.rotation.set(0, rotY, 0);
    root.updateMatrixWorld(true);
    const colliders: BoxCollider[] = [];
    for (const c of propColliders(root, row.pos, rotY)) colliders.push(this.collision.addBox(c));
    const pivot = new THREE.Group();
    pivot.name = `piece:${row.name}`;
    pivot.position.set(edge[0], edge[1], edge[2]).applyMatrix4(root.matrixWorld);
    pivot.rotation.set(0, rotY, 0);
    pivot.updateMatrixWorld(true);
    _m.copy(pivot.matrixWorld).invert();
    const mats = new Map<string, THREE.MeshLambertMaterial>();
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material)) meshes.push(mesh);
    });
    for (const mesh of meshes) {
      const src = mesh.material as THREE.MeshLambertMaterial;
      let geo: THREE.BufferGeometry;
      let mat: THREE.Material;
      if (mesh.name.startsWith('UCX_')) {
        geo = mesh.geometry.clone();
        geo.applyMatrix4(mesh.matrixWorld).applyMatrix4(_m);
        mat = src;
      } else if (mesh.name.startsWith('emit_')) {
        if (!emit) continue;
        geo = mesh.geometry.clone();
        geo.applyMatrix4(mesh.matrixWorld).applyMatrix4(_m);
        geo.deleteAttribute('color');
        mat = emit;
      } else {
        geo = bakePropMesh(mesh, (x, y, z, nx, ny, nz, out) => this.prelight(x, y, z, nx, ny, nz, out));
        geo.applyMatrix4(_m);
        const key = `${src.map?.uuid ?? 'plain'}:${src.alphaTest || 0}`;
        let m = mats.get(key);
        if (!m) {
          m = this.own(createPS1Material({ map: src.map ?? null, vertexColors: true, baked: true, side: THREE.DoubleSide, alphaTest: src.alphaTest || 0 }));
          mats.set(key, m);
        }
        mat = m;
      }
      const out = new THREE.Mesh(geo, mat);
      this.ownGeometry(out, geo);
      out.name = mesh.name;
      out.visible = !mesh.name.startsWith('UCX_');
      out.userData.noShadow = true;
      out.receiveShadow = true;
      pivot.add(out);
    }
    this.scene.add(pivot);
    return { pivot, pos: [row.pos[0], row.pos[1], row.pos[2]], rotY, colliders, t: -1, done: false };
  }

  /** Every window suit (marks window_suit_*): a chest screen on the glass and its cold light round it. */
  private buildWindows(): void {
    const marks = this.def.marks ?? {};
    const gain = this.n.windowSuitGain;
    for (const name of Object.keys(marks)) {
      if (!name.startsWith('window_suit_')) continue;
      const mk = this.mark(name);
      const yaw = THREE.MathUtils.degToRad(mk.yaw);
      const mat = this.own(createStaticMaterial(WINDOW_TINT, gain));
      const geo = new THREE.PlaneGeometry(0.44, 0.36);
      const screen = new THREE.Mesh(geo, mat);
      this.ownGeometry(screen, geo);
      screen.position.set(mk.pos[0], mk.pos[1], mk.pos[2]);
      screen.rotation.y = yaw;
      screen.updateMatrix();
      screen.matrixAutoUpdate = false;
      this.scene.add(screen);
      // the screen's light on the pane round it (and the shoulders it shows), cold and soft
      const wm = this.own(createGlowMaterial(WINDOW_TINT, 0.32, false, 'radial', 0.8));
      wm.emissiveIntensity = 1;
      const wg = new THREE.PlaneGeometry(0.92, 1.15);
      const wash = new THREE.Mesh(wg, wm);
      this.ownGeometry(wash, wg);
      wash.position.set(mk.pos[0] - Math.sin(yaw) * 0.01, mk.pos[1] + 0.2, mk.pos[2] - Math.cos(yaw) * 0.01);
      wash.rotation.y = yaw;
      wash.updateMatrix();
      wash.matrixAutoUpdate = false;
      this.scene.add(wash);
      this.windows.push({ screen, wash, x: mk.pos[0], z: mk.pos[2] });
      this.windowMats.push({ mat, pos: new THREE.Vector3(mk.pos[0], mk.pos[1], mk.pos[2]), base: gain }, { mat: wm, pos: new THREE.Vector3(mk.pos[0], mk.pos[1], mk.pos[2]), base: 1 });
    }
  }

  private batch(mesh: THREE.Mesh): void {
    mesh.geometry.computeBoundingBox();
    _box.copy(mesh.geometry.boundingBox!);
    this.batches.push({ mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y });
  }

  /** The night's baked light: the route's (lamp pools, the stoop) and the chase's (the floods, the doorway, the beacons). */
  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    this.bakeList ??= [...this.setBake('curfew_route', 'night'), ...this.setBake('chase_route', 'night')];
    return bakeEmitters(this.bakeList, x, y, z, nx, ny, nz, out);
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = this.phaseT = 0;
    // from the start (not a checkpoint): it stands in the lamp at her street's mouth, she looking back at it
    const reveal = (spawnId ?? 'default') === 'default';
    this.phase = reveal ? 'reveal' : 'run';
    // the reveal owns the frame: the objective steps away until the surge has passed (updateReveal)
    if (reveal) this.hushHud(true, 'reveal');
    this.revealT = reveal ? 0 : -1;
    this.revealPopped = false;
    this.shriekIn = -1;
    this.lastShriek = -100;
    this.missT = this.kickT = -1;
    this.misses = 0;
    this.lungeRoll = 0;
    this.tearT = -1;
    this.flare = 0;
    this.downGlow = this.bodyLift = 0;
    this.heartPhase = 0.8;
    this.stoopT = -1;
    this.stoopBase = this.lightDef('stoop').intensity;
    for (let i = 0; i < this.lamps.length; i++) this.lamps[i].t = -1;
    this.peelT = this.drainT = -1;
    this.side = false;
    this.peakHarlow = false;
    this.grabAt = -1;
    this.floodLevel = this.floodTarget = this.n.floodIdle;
    this.applyFlood();
    this.fogK = 0;
    this.applyFog();
    for (let i = 0; i < this.batches.length; i++) this.batchRec[i * CULL_STRIDE + CB_FAR] = this.fogFar0;
    // she ran out of the depot with Okoye's dampener in her pocket
    ctx.flags.set('2_5_has_dampener', true);
    this.eater.visible = false;
    this.eater.rotation.set(0, 0, 0);
    this.eaterTakes?.play('A_SoulEater_Idle', 0);
    this.lastS = -1;
    this.gaitSpeed = 0;
    this.lightOnEater = false;
    this.lastClick = -100;
    if (this.pool) this.pool.visible = false;
    if (this.streak) this.streak.visible = false;
    this.okoyeTakes?.play('A_Okoye_Idle', 0);
    this.registerSpeaker('okoye', this.okoye, 1.3);
    this.leahBody.visible = false;
    for (let i = 0; i < this.wisps.length; i++) this.wisps[i].visible = false;
    if (this.thread) this.thread.visible = false;
    if (this.mawScreen) this.screenGain(this.mawScreen, 0);
    setFigureGlow(this.eater, 0);
    if (this.stoop) {
      const def = (this.def.lights ?? []).find((l) => l.id === 'stoop');
      if (def?.pos) this.stoop.position.set(def.pos[0], def.pos[1], def.pos[2]);
    }
    if (this.beacon) {
      const def = this.lightDef('beacon');
      if (def.pos) this.beacon.position.set(def.pos[0], def.pos[1], def.pos[2]);
      this.beacon.color.set(def.color);
      this.beacon.distance = def.range ?? 8;
      this.beaconBase = def.intensity;
    }
    if (this.rain) this.rain.material.opacity = this.n.rainOpacity;
    if (reveal) this.showReveal();
    ctx.cutscenes.registerActor('leah', this.leahBody);
    ctx.chase.bind(this.eater);
    ctx.scares.target('2_7_grab', { onHit: () => this.hit(ctx) });

    // the window suits breathe with the eater's passing
    this.breath = new ScreenBreath(ctx.chase.tuning);
    for (let i = 0; i < this.windowMats.length; i++) this.breath.add(this.windowMats[i].mat, this.windowMats[i].pos, this.windowMats[i].base);

    // the beds: rain, a breath of wind, sirens far off, the cordon's and the floods' buzz
    const rainVol = this.n.rainVolume;
    const windVol = this.n.windVolume;
    this.beds = [
      { h: this.loop('amb.rain.distant', { volume: rainVol, noCaption: true, fadeIn: 1.5, offset: Math.random() * 8 }, 0.05), vol: rainVol },
      { h: this.loop('amb.street.wind', { volume: windVol, noCaption: true, fadeIn: 2, offset: Math.random() * 6 }, 0.05), vol: windVol },
    ];
    for (const id of ['siren_west', 'siren_north', 'cordon_buzz', 'okoye_tube']) this.beds.push({ h: this.playSound(id, { noCaption: true, offset: Math.random() * 4 }, 0.05), vol: this.soundAt(id).volume ?? 1 });

    this.on('chase:scripted', () => this.final(ctx));
    // the near miss: the swipe as it lunges; the jolt, the scrape and the static as it misses
    // the lunge (a body: lungeLogic.ts): the air torn as it springs; it crashes into what is beside
    // her, or skids on the wet road, or rips her coat on the way past; down on the road clawing,
    // then up shrieking
    this.on('chase:lunge', () => {
      if (this.phase !== 'run') return;
      this.gait?.jerk();
      _v.copy(ctx.chase.eaterChest);
      this.track(ctx.audio.play('sfx.2_7.swipe', { position: _v, volume: this.n.swipeVolume, refDistance: 3 }), 0.05);
    });
    this.on('chase:miss', (e) => this.miss(ctx, e.cause, e.x, e.z));
    this.on('chase:slam', (e) => this.slam(ctx, e.x, e.y, e.z, e.speed, e.surface));
    this.on('chase:down', () => {
      this.scratchIn = 0;
    });
    this.on('chase:rise', () => {
      if (this.phase === 'run' && this.shriekIn < 0) this.shriekIn = 0.1;
    });
    // it sees her again: it shrieks (not too often)
    this.on('chase:regained', () => {
      if (this.phase === 'run' && this.shriekIn < 0) this.shriekIn = 0.2;
    });
    // the way on, said each time she runs it (a catch restarts the run: the hints come again): the cut
    // in the fence at the corner (trigger 2_7_gap), the wall as she comes out of the cut, the burst's key
    // once she is over it (one hint at a time: the burst's used to come up over the corner)
    this.on('traverse:squeeze', ({ inside }) => {
      if (!inside && this.phase === 'run') ctx.hud.hint('chase_vault', { again: true });
    });
    this.on('traverse:vault', () => void this.burstHint(ctx));
    this.on('custom', ({ event }) => {
      if (event === '2_7.crawl') ctx.hud.hint('crouch');
      else if (event === '2_7.gap') ctx.hud.hint('chase_gap', { again: true });
      else if (event === '2_7.loom') this.eaterTakes?.play('A_SoulEater_Loom', 0.35, 0, true);
      else if (event === '2_7.lift') this.eaterTakes?.play('A_SoulEater_Lift', 0.25, 0, true);
      else if (event === '2_7.peel') this.peel();
      else if (event === '2_7.drain') this.startDrain();
      else if (event === '2_7.side') this.sideShot(ctx);
      else if (event === '2_7.black') this.black(ctx);
    });
    if (!reveal) void this.begin(ctx);
  }

  /** From a checkpoint: it comes out of the dark behind her on all fours. */
  private async begin(ctx: GameContext): Promise<void> {
    if (!(await this.wait(this.n.startDelay))) return;
    this.startChase(ctx, false);
  }

  /** The reveal's opening picture: it stands in lamp_4_6's pool facing her, the lamp's sodium on it (the beacon light hung there). */
  private showReveal(): void {
    const m = this.mark('chase_eater_reveal');
    this.eater.position.set(m.pos[0], m.pos[1], m.pos[2]);
    this.eaterYaw = m.yaw;
    this.eater.rotation.set(0, THREE.MathUtils.degToRad(m.yaw), 0);
    this.eater.visible = true;
    this.gait?.begin(false);
    if (this.beacon) {
      const l = this.mark('chase_reveal_light').pos;
      this.beacon.position.set(l[0], l[1], l[2]);
      this.beacon.color.set(SODIUM);
      this.beacon.distance = this.n.revealLightReach;
      this.beacon.intensity = this.n.revealLight;
    }
    this.startBreath();
  }

  /** Its breath, close on it (it follows it each frame). */
  private startBreath(): void {
    if (this.breathLoop) return;
    _v.copy(this.eater.position);
    _v.y += 1.6;
    this.breathLoop = this.loop('sfx.2_7.breath', { volume: this.n.breathVolume, position: _v, refDistance: 2.5, fadeIn: 0.6, offset: Math.random() * 5 }, 0.1);
  }

  /**
   * The beacon light on the eater from here to the grab: its seam's pale cold light,
   * out of the crack in its head (beforeRender), lighting its own long arms and the wet street round
   * it as it comes (the cordon keeps its lamps' glow and their pool; four lights: no fifth).
   */
  private carryLight(): void {
    if (!this.beacon) return;
    this.lightOnEater = true;
    this.beacon.color.set(EATER_LIGHT_TINT);
    this.beacon.distance = this.n.eaterLightReach;
    this.beaconBase = this.n.eaterLight;
  }

  /** The beacon light back at the cordon as the cordon's turning blue (the reveal borrowed it). */
  private beaconHome(): void {
    this.lightOnEater = false;
    if (!this.beacon) return;
    const def = this.lightDef('beacon');
    if (def.pos) this.beacon.position.set(def.pos[0], def.pos[1], def.pos[2]);
    this.beacon.color.set(def.color ?? BEACON_TINT);
    this.beacon.distance = def.range ?? 8;
    this.beaconBase = def.intensity;
  }

  /** The chase on: `surge` from the reveal (where it stood, at full tilt), else `startGap` behind her. Already on all fours. */
  private startChase(ctx: GameContext, surge: boolean): void {
    if (!ctx.chase.start(surge ? { fromS: this.revealS, surge: true } : {})) return;
    this.carryLight();
    this.gait?.begin(true);
    this.lastS = -1;
    this.gaitSpeed = this.n.gaitGallopFrom;
    this.eaterYaw = ctx.chase.eaterYaw;
    this.shriekIn = surge ? this.n.revealShriek : 0.7;
    this.startBreath();
  }

  /** The shriek: its seam splits mid-stride and closes, the sound at its head (at most every `shriekCooldown` s). */
  private shriek(ctx: GameContext): void {
    if (this.t - this.lastShriek < this.n.shriekCooldown || !this.eater.visible) return;
    this.lastShriek = this.t;
    this.gait?.shriek();
    this.gait?.jerk();
    _v.copy(this.eater.position);
    _v.y += 1.7;
    this.track(ctx.audio.play('sfx.2_7.shriek', { position: _v, volume: this.n.shriekVolume, refDistance: 6 }), 0.05);
  }

  /**
   * The miss (its claws come down where she was not): her look thrown toward where it lands
   * (`missKickDeg`, given back), a flash of static, and what she hears of it: the claws skidding
   * on the wet road, or her coat ripping as it snags and tears free (her look yanked back and
   * down, her stride checked `tearHold` s at `tearSlow`). A slam's own crash is slam().
   */
  private miss(ctx: GameContext, cause: 'slam' | 'skid' | 'tear', x: number, z: number): void {
    if (this.phase !== 'run') return;
    this.misses++;
    this.gait?.jerk();
    this.missT = 0;
    this.flare = 1;
    if (this.kickT < 0) {
      this.kickT = 0;
      this.kickDoneYaw = this.kickDonePitch = 0;
    }
    // her look thrown toward where it struck (its chest at the strike): KICK_SHARE of the way to
    // it, at most `missKickDeg` (a tear's yank 1.6 times that), and down toward its body on the road
    const kick = THREE.MathUtils.degToRad(this.n.missKickDeg);
    const p = ctx.player;
    const to = Math.atan2(-(x - p.position.x), -(z - p.position.z));
    let d = to - p.yaw;
    d -= Math.PI * 2 * Math.floor((d + Math.PI) / (Math.PI * 2));
    const lim = cause === 'tear' ? kick * 1.6 : kick;
    this.kickYaw = Math.max(-lim, Math.min(lim, d * KICK_SHARE));
    this.kickPitch = -kick * (cause === 'tear' ? 0.6 : 0.3);
    if (cause === 'slam') return;
    _v.copy(ctx.chase.eaterPos);
    _v.y += 0.3;
    this.track(ctx.audio.play('sfx.2_7.skid', { position: _v, volume: this.n.skidVolume, refDistance: 3 }), 0.05);
    if (cause === 'tear') {
      // snagged as it went past: yanked toward it (above), then the coat gives
      this.tearT = this.n.tearHold;
      _v.set(p.position.x - Math.sin(p.yaw) * 0.3, p.position.y + 1.1, p.position.z - Math.cos(p.yaw) * 0.3);
      this.track(ctx.audio.play('sfx.2_7.rip', { position: _v, volume: this.n.ripVolume, refDistance: 1.5 }), 0.05);
    }
  }

  /** It crashed into something beside her: the impact (heavier the faster it hit), what it hit by its surface, a jolt of static near her. */
  private slam(ctx: GameContext, x: number, y: number, z: number, speed: number, surface: 'metal' | 'wire' | 'brick'): void {
    if (this.phase !== 'run') return;
    const k = Math.min(1, Math.max(0.35, speed / 7));
    _v.set(x, y, z);
    this.track(ctx.audio.play('sfx.2_7.slam', { position: _v, volume: this.n.slamVolume * k, refDistance: 3 }), 0.05);
    const id = surface === 'metal' ? 'sfx.2_7.scrape.metal' : surface === 'wire' ? 'sfx.2_7.fence' : 'sfx.2_7.scrape.brick';
    this.track(ctx.audio.play(id, { position: _v, volume: this.n.scrapeVolume * (surface === 'wire' ? 0.6 : 1) * k, refDistance: 2.5 }), 0.05);
    this.missT = 0;
    this.lungeRoll = 0;
    // its seam's light flares on the hit: its light on itself and the face it hit
    this.flare = 1;
  }

  /** Over the wall with it still behind her: the burst's key, if she has the dampener (once a save). */
  private async burstHint(ctx: GameContext): Promise<void> {
    if (!(await this.wait(1.5))) return;
    if (this.phase === 'run' && ctx.stealth.hasDampener) ctx.hud.hint('chase_burst');
  }

  // ---------------------------------------------------------------- the ending

  /** 0:00 the corner: the floods blaze, Okoye shouts, the music peaks; the eater is ours now. */
  private final(ctx: GameContext): void {
    if (this.phase !== 'run') return;
    this.phase = 'final';
    this.phaseT = 0;
    // the shout, the grab and the ending: the HUD does not come back
    this.hushHud(true, 'final', 0, 'total');
    this.floodTarget = 1;
    // the street opens to the light: what the lifted fog shows is drawn (each batch's cull far, once)
    const br = this.batchRec;
    for (let i = 0; i < this.batches.length; i++) br[i * CULL_STRIDE + CB_FAR] = this.n.fogLiftFar;
    ctx.chase.setPeak(1, 0.6);
    void ctx.dialogue.play('2_7_run');
    this.okoyeTakes?.play('A_Okoye_Shout', 0.2, 0, true);
    ctx.player.fovTarget = this.n.shoutFov;
    ctx.player.fovRate = this.n.shoutFovRate;
    this.eaterS = ctx.chase.eaterProgress;
    const p = ctx.player.position;
    this.herS = this.path ? this.path.project(p.x, p.z, ctx.chase.progress, 6) : 0;
    this.gap0 = Math.max(this.n.closeGap, this.herS - this.eaterS);
  }

  /** 0:03 the grab: the scare (its sting, the hit, the jolt) calls hit(). */
  private yank(ctx: GameContext): void {
    this.phase = 'drop';
    this.phaseT = 0;
    void ctx.scares.play(GRAB_SCARE);
    // refused (already played in this save): the grab happens all the same
    if (this.grabAt < 0) this.hit(ctx);
  }

  /** The hit: music cut, her body taken, her eye thrown back and down onto the first shot of the ending. */
  private hit(ctx: GameContext): void {
    if (this.grabAt >= 0) return;
    this.grabAt = this.t;
    this.phase = 'drop';
    this.phaseT = 0;
    ctx.chase.stop(0.05);
    // it has her: the bars slam in, and it stays out over them until the cut to the two faces
    ctx.renderer.setBars('2_7:down', true, 0.12);
    ctx.renderer.setPopOut(this.eater);
    ctx.input.lock(LOCK, { move: true, look: true });
    if (ctx.stealth.dampenerOn) ctx.stealth.setDampener(false);
    const p = ctx.player;
    p.frozen = true;
    p.controlsCamera = false;
    const cam = p.camera;
    this.camA.copy(cam.position);
    this.qA.copy(cam.quaternion);
    this.fovA = cam.fov;
    // where she lands: the ending's first shot (cutscenes.json 2_7_ending `down`)
    const down = this.downShot(ctx);
    this.camB.set(down.pos[0], down.pos[1], down.pos[2]);
    _v.set(down.lookAt[0], down.lookAt[1], down.lookAt[2]);
    _m.lookAt(this.camB, _v, _up);
    this.qB.setFromRotationMatrix(_m);
    this.fovB = down.fov;
    // her feet go where she lies; the eater over her, looming
    const lm = this.mark('ending_leah');
    p.position.set(lm.pos[0], lm.pos[1], lm.pos[2]);
    const em = this.mark('ending_eater');
    this.eater.position.set(em.pos[0], em.pos[1], em.pos[2]);
    this.eater.rotation.set(0, THREE.MathUtils.degToRad(em.yaw), 0);
    this.eater.visible = true;
    // its body is the ending's now: the gait lets go of the mixer, the loom takes it at once
    this.gait?.release();
    this.beaconHome();
    // no panel on its chest to light it: over her, against the sky, its inner light keeps its body read
    setFigureGlow(this.eater, LOOM_GLOW);
    if (this.pool) this.pool.visible = false;
    if (this.streak) this.streak.visible = false;
    this.breathLoop?.stop(0.2);
    this.breathLoop = null;
    if (this.mawScreen) this.screenGain(this.mawScreen, 0);
    ctx.renderer.setStatic('2_7:miss', 0);
    this.missT = -1;
    this.eaterTakes?.play('A_SoulEater_Loom', 0, 0, true);
    // her arms thrown up as she goes
    p.arms.show('leah');
    if (p.arms.has('A_LeahArms_Yanked')) void p.arms.play('A_LeahArms_Yanked', { then: 'hide', fade: 0.05 });
    // the eater's hum over her (the music is gone; rain stays)
    _v.set(em.pos[0], em.pos[1] + 1.4, em.pos[2]);
    this.hum = this.loop('sfx.2_7.hum', { volume: this.n.humVolume, position: _v, refDistance: 1.5, fadeIn: 0.4 }, 0.05);
  }

  private downShot(ctx: GameContext): { pos: readonly number[]; lookAt: readonly number[]; fov: number } {
    const evs = ctx.data.cutscenes?.cutscenes[ENDING]?.events ?? [];
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i] as CutsceneEvent & { name?: string; from?: { pos: number[]; lookAt: number[]; fov?: number } };
      if (e.name === 'down' && e.do === 'camera' && e.from) return { pos: e.from.pos, lookAt: e.from.lookAt, fov: e.from.fov ?? 66 };
    }
    const lm = this.mark('ending_leah').pos;
    return { pos: [lm[0], 0.3, lm[2]], lookAt: [lm[0], 1.5, lm[2] - 0.01], fov: 66 };
  }

  private peel(): void {
    this.eaterTakes?.play('A_SoulEater_LiftPeel', 0.3, 0, true);
    this.peelT = 0;
  }

  private startDrain(): void {
    this.drainT = 0;
    for (let i = 0; i < this.beds.length; i++) this.beds[i].h.setVolume(this.beds[i].vol * this.n.drainBeds, this.n.drainFade);
    this.hum?.setVolume(this.n.humVolume * 0.6, this.n.drainFade);
    if (!this.drain) this.drain = this.loop('sfx.2_7.drain', { volume: 0.9, fadeIn: 2.5 }, 0.05);
    for (let i = 0; i < WISP_MAX; i++) this.wispU[i] = -i / WISP_MAX;
  }

  /** The hard cut to the two faces in profile: the hit, her scream, the jolt. */
  private sideShot(ctx: GameContext): void {
    this.side = true;
    ctx.renderer.setPopOut(null);
    this.leahBody.visible = true;
    this.leahTakes?.play('A_Leah_Lifted', 0, 0.4);
    talk(this.leahBody, this.n.jawOpen);
    // the loudest moment of the demo: round the gameplay ceiling like a sting (the grab's own sting
    // is the jump; this is its end), under the output's safety clipper
    // (a skip applies this emit under full black on its way to the end card: no hit, no scream then)
    if (ctx.fade.level < 0.99) {
      this.endHit = this.track(ctx.audio.play('sfx.2_7.hit', { scare: true, volume: this.n.hitVolume }), 0.05);
      this.scream = this.track(ctx.audio.play('sfx.2_7.scream', { scare: true, volume: this.n.screamVolume }), 0.05);
      this.joltT = 0;
    }
    if (this.thread) this.thread.visible = true;
    // the rain thinned out of the picture (the pair, not the weather, is the shot)
    if (this.rain) this.rain.material.opacity = this.n.rainOpacity * this.n.sideRain;
    // the cordon's beacon, long out of sight, becomes the shot's face fill: a cold soft light low on
    // the camera's side of her face (the key is the maw's light over her)
    if (this.beacon) {
      const m = this.mark('ending_fill');
      this.beacon.position.set(m.pos[0], m.pos[1], m.pos[2]);
      this.beacon.color.set(SIDE_FILL_TINT);
      this.beacon.distance = this.n.sideFillReach;
      this.beaconBase = this.n.sideFill;
    }
  }

  /** 0:17 the hard cut: black, and every sound gone at once. */
  private black(ctx: GameContext): void {
    ctx.fade.cut(1);
    const hush = this.n.blackHush;
    ctx.audio.fadeBus('sfx', 0, hush);
    ctx.audio.fadeBus('voice', 0, hush);
    ctx.audio.fadeBus('music', 0, hush);
    for (let i = 0; i < this.beds.length; i++) this.beds[i].h.setVolume(0, hush);
    this.hum?.setVolume(0, hush);
    this.drain?.setVolume(0, hush);
    // her scream is cut dead with the picture (the sting path is no bus)
    this.endHit?.stop(hush);
    this.scream?.stop(hush);
    this.joltT = -1;
    ctx.renderer.setStatic('2_7:hit', 0);
    for (let i = 0; i < this.wisps.length; i++) this.wisps[i].visible = false;
    if (this.thread) this.thread.visible = false;
  }

  // ---------------------------------------------------------------- frame

  private applyFlood(): void {
    const k = this.floodLevel;
    if (this.flood) this.flood.intensity = this.floodBase * k;
    this.floodMat.emissiveIntensity = FLOOD_GLOW * k;
    this.okoyeKey.value = k;
    const pool = this.glows.get('flood_pool');
    if (pool) pool.mat.opacity = pool.base * k;
    const face = this.glows.get('flood_facade');
    if (face) face.mat.opacity = face.base * k;
  }

  /** The scene's fog between the night's and the lifted (fogK, eased). */
  private applyFog(): void {
    const f = this.scene.fog as THREE.Fog | null;
    if (!f) return;
    const k = smooth(this.fogK);
    f.near = this.fogNear0 + (this.n.fogLiftNear - this.fogNear0) * k;
    f.far = this.fogFar0 + (this.n.fogLiftFar - this.fogFar0) * k;
  }

  update(dt: number, ctx: GameContext): void {
    this.teachRun(ctx, dt, 1);
    this.t += dt;
    this.phaseT += dt;
    const calm = !!ctx.settings.get('reduceFlashing');
    // the floodlights: dim at the end of the street, struck to full on the shout (a halogen's stutter as it catches)
    if (this.floodLevel !== this.floodTarget) {
      const step = dt / Math.max(0.05, this.n.floodRise);
      this.floodLevel = this.floodLevel < this.floodTarget ? Math.min(this.floodTarget, this.floodLevel + step) : Math.max(this.floodTarget, this.floodLevel - step);
      this.applyFlood();
      if (!calm && this.floodLevel < this.floodTarget) {
        const k = 0.8 + 0.2 * Math.sin(this.t * 47);
        if (this.flood) this.flood.intensity *= k;
        this.floodMat.emissiveIntensity *= k;
      }
    }
    // the shout: the fog thins toward the floods (the street to his door opens up), over fogLift s
    if (this.phase !== 'run' && this.fogK < 1) {
      this.fogK = Math.min(1, this.fogK + dt / Math.max(0.05, this.n.fogLift));
      this.applyFog();
    }
    // its seam's light breathing: two slow swells, unevenly (shallower under REDUCE FLASHING)
    {
      const w = 0.6 * Math.sin(this.t * Math.PI * 2 * SEAM_HZ) + 0.4 * Math.sin(this.t * Math.PI * 2 * SEAM_HZ2 + 1.3);
      this.seamK = 1 + (calm ? SEAM_CALM : SEAM_DEPTH) * w;
    }
    // the cordon's beacons turning (steady under REDUCE FLASHING)
    const b = calm ? 0.8 : 0.55 + 0.45 * Math.max(0, Math.sin(this.t * Math.PI * 2 * this.n.beaconRate));
    // (in the side shot the light is her face's fill: steady; in the reveal the lamp's sodium on it)
    if (this.beacon) {
      if (this.phase === 'reveal') this.beacon.intensity = this.n.revealLight * (this.revealLamp ? this.revealLamp.level : 1);
      else if (this.lightOnEater) this.beacon.intensity = this.eater.visible ? this.beaconBase * this.seamK * (1 + this.bodyLift) : 0;
      else this.beacon.intensity = this.side ? this.beaconBase : this.beaconBase * b;
    }
    this.beaconMat.emissiveIntensity = BEACON_GLOW * b;
    const bg = this.glows.get('cordon_beacon');
    if (bg) bg.mat.opacity = bg.base * b;

    const c = ctx.chase;
    // the window suits breathe with it while it is out there
    const out = c.phase === 'running' || c.phase === 'caught' || c.phase === 'scripted';
    this.breath?.update(out ? c.eaterChest : null, this.t, dt, calm);

    if (this.phase === 'reveal') this.updateReveal(dt, ctx);
    if (this.phase === 'run') {
      if (c.phase === 'running' || c.phase === 'caught') {
        // Harlow: the peak layer starts to rise toward the corner
        const def = this.def.chase;
        if (!this.peakHarlow && def?.scriptedAt !== undefined && c.progress > def.scriptedAt - this.n.peakFrom) {
          this.peakHarlow = true;
          c.setPeak(this.n.peakHarlow, 4);
        }
      }
    } else if (this.phase === 'final') {
      this.updateFinal(dt, ctx);
    } else if (this.phase === 'drop') {
      this.updateDrop(ctx);
    } else if (this.phase === 'down') {
      if (this.phaseT >= this.n.downHold) {
        this.phase = 'ending';
        this.phaseT = 0;
        void ctx.cutscenes.play(ENDING);
      }
    }
    if (this.phase === 'drop' || this.phase === 'down' || this.phase === 'ending') this.updateEnding(dt, ctx);
    if (this.phase === 'reveal' || this.phase === 'run' || this.phase === 'final') {
      this.updateLamps(dt, ctx, calm);
      this.updatePieces(dt, ctx);
      this.updateBody(dt, ctx);
      this.updateMiss(dt, ctx, calm);
      this.updateHeart(dt, ctx);
    }
    this.lastDt = dt;
    this.eaterTakes?.update(dt);
    this.okoyeTakes?.update(dt);
    if (this.leahBody.visible) this.leahTakes?.update(dt);
    // rain round the eye in use
    if (this.rain) {
      ctx.activeCamera.getWorldPosition(_eye);
      this.rain.update(dt, _eye.x, _eye.y, _eye.z);
    }
  }

  /** The reveal: it stands in the lamp; the lamp stutters and blows (sooner if she walks at it); in the dark the chase is on. */
  private updateReveal(dt: number, ctx: GameContext): void {
    this.revealT += dt;
    const lamp = this.revealLamp;
    const p = ctx.player.position;
    const dx = p.x - this.eater.position.x;
    const dz = p.z - this.eater.position.z;
    // walking at it: the lamp goes now
    if (dx * dx + dz * dz < this.n.revealNear * this.n.revealNear && this.revealT < this.n.revealPop - 0.3) this.revealT = Math.max(this.revealT, this.n.revealPop - 0.3);
    if (lamp && lamp.t < 0 && this.revealT >= Math.min(this.n.revealFlicker, this.n.revealPop - 0.3)) {
      lamp.t = 0;
      lamp.die = Math.max(0.15, this.n.revealPop - this.revealT);
    }
    if (this.revealT >= this.n.revealPop && !this.revealPopped) {
      this.revealPopped = true;
      if (lamp) {
        _v.set(lamp.x, LAMP_HEAD, lamp.z);
        this.track(ctx.audio.play('sfx.2_7.lamp', { position: _v, volume: this.n.lampVolume, refDistance: 4 }), 0.05);
      }
      this.phase = 'run';
      this.phaseT = 0;
      this.startChase(ctx, true);
      this.hushHud(false, 'reveal', this.n.revealHushTail);
    }
  }

  /** The lamps on its way stutter and die as it passes (the stoop's bulb too): a look back shows the dark coming. */
  private updateLamps(dt: number, ctx: GameContext, calm: boolean): void {
    const c = ctx.chase;
    const out = this.eater.visible && (c.phase === 'running' || c.phase === 'scripted' || c.phase === 'caught');
    const f = c.eaterPos;
    const r2 = this.n.lampKill * this.n.lampKill;
    for (let i = 0; i < this.lamps.length; i++) {
      const L = this.lamps[i];
      if (L.t < 0) {
        if (!out) continue;
        const dx = f.x - L.x;
        const dz = f.z - L.z;
        if (dx * dx + dz * dz > r2) continue;
        L.t = 0;
        L.die = this.n.lampDie;
        _v.set(L.x, LAMP_HEAD, L.z);
        this.track(ctx.audio.play('sfx.2_7.lamp', { position: _v, volume: this.n.lampVolume, refDistance: 4 }), 0.05);
      }
      if (L.level <= 0) continue;
      L.t += dt;
      const k = lampLevel(L.t, L.die, calm);
      L.level = k;
      if (L.lens) L.lens.emissiveIntensity = LENS_GLOW * k;
      for (let q = 0; q < L.quads.length; q++) setGlowQuad(L.quads[q].g, L.quads[q].i, Math.min(1, k));
    }
    for (let i = 0; i < LAMP_GLOWS.length; i++) {
      const g = this.glows.get(LAMP_GLOWS[i]);
      if (g) flushGlow(g);
    }
    // the stoop's bulb over her door, the first it passes
    if (this.stoop && this.phase !== 'final') {
      const sp = this.lightDef('stoop').pos;
      if (this.stoopT < 0 && out && sp) {
        const dx = f.x - sp[0];
        const dz = f.z - sp[2];
        if (dx * dx + dz * dz < r2) {
          this.stoopT = 0;
          _v.set(sp[0], sp[1], sp[2]);
          this.track(ctx.audio.play('sfx.2_7.lamp', { position: _v, volume: this.n.lampVolume * 0.7, refDistance: 3 }), 0.05);
        }
      }
      if (this.stoopT >= 0 && this.stoopT <= this.n.lampDie) {
        this.stoopT += dt;
        const k = lampLevel(this.stoopT, this.n.lampDie, calm);
        this.stoop.intensity = this.stoopBase * k;
        const pool = this.glows.get('stoop_pool');
        if (pool) pool.mat.opacity = pool.base * Math.min(1, k);
      }
    }
  }

  /** The pieces it breaks: the barrier it shoulders over, the fence panel it rips down as it goes through. */
  private updatePieces(dt: number, ctx: GameContext): void {
    const c = ctx.chase;
    const running = this.eater.visible && (c.phase === 'running' || c.phase === 'scripted');
    const b = this.barrier;
    if (b && !b.done) {
      if (b.t < 0 && running) {
        const dx = c.eaterPos.x - b.pos[0];
        const dz = c.eaterPos.z - b.pos[2];
        if (dx * dx + dz * dz < this.n.barrierReach * this.n.barrierReach) {
          b.t = 0;
          _v.set(b.pos[0], b.pos[1] + 0.6, b.pos[2]);
          this.track(ctx.audio.play('sfx.2_7.barrier', { position: _v, volume: this.n.breakVolume, refDistance: 4 }), 0.05);
        }
      }
      if (b.t >= 0) this.fall(b, dt, this.n.toppleSeconds, 1, 1.47, 0);
    }
    const fe = this.fence;
    if (fe && !fe.done) {
      if (fe.t < 0 && running && c.eaterProgress >= this.fenceS - 0.4) {
        fe.t = 0;
        _v.set(fe.pos[0], fe.pos[1] + 1, fe.pos[2]);
        this.track(ctx.audio.play('sfx.2_7.fence', { position: _v, volume: this.n.breakVolume, refDistance: 4 }), 0.05);
      }
      if (fe.t >= 0) this.fall(fe, dt, this.n.fenceSeconds, -1, 1.53, 0.7);
    }
  }

  /**
   * A piece going over: about its edge (the prop's own x axis, `dir` +1 toward its +z), falling like a
   * weight (the angle with the square of time) to `ang` rad, a little bounce where it lands, `slide` m
   * thrown along the way it falls; its colliders laid down with it when it is still.
   */
  private fall(pc: Piece, dt: number, seconds: number, dir: number, ang: number, slide: number): void {
    pc.t += dt;
    const T = Math.max(0.1, seconds);
    const u = Math.min(1, pc.t / T);
    let a = ang * u * u;
    if (pc.t > T) a = ang - 0.07 * Math.sin(Math.min(1, (pc.t - T) / 0.22) * Math.PI) * Math.max(0, 1 - (pc.t - T) / 0.22);
    const pv = pc.pivot;
    pv.rotation.order = 'YXZ';
    pv.rotation.x = a * dir;
    if (slide > 0) {
      // along the prop's own +z * dir, in the world
      const k = slide * (1 - (1 - u) * (1 - u));
      if (pv.userData.x0 === undefined) {
        pv.userData.x0 = pv.position.x;
        pv.userData.z0 = pv.position.z;
      }
      pv.position.x = (pv.userData.x0 as number) + Math.sin(pc.rotY) * dir * k;
      pv.position.z = (pv.userData.z0 as number) + Math.cos(pc.rotY) * dir * k;
    }
    if (pc.t < T + 0.22) return;
    pc.done = true;
    pv.updateMatrixWorld(true);
    const laid = propColliders(pv, pc.pos, pc.rotY);
    for (let i = 0; i < pc.colliders.length && i < laid.length; i++) {
      pc.colliders[i].min.copy(laid[i].min);
      pc.colliders[i].max.copy(laid[i].max);
    }
  }

  /** Its body: the gait by its real ground speed, its turn eased, its footfalls and breath on it, the shriek's seam. */
  private updateBody(dt: number, ctx: GameContext): void {
    const g = this.gait;
    if (!g?.active || !this.eater.visible) return;
    const c = ctx.chase;
    const moving = c.phase === 'running' || c.phase === 'scripted';
    // its ground speed from its feet (along the path, or off it to her)
    const fx = this.eater.position.x;
    const fz = this.eater.position.z;
    let v = 0;
    if (moving && this.lastS >= 0 && dt > 0) v = Math.hypot(fx - this.lastX, fz - this.lastZ) / dt;
    this.lastS = moving ? 1 : -1;
    this.lastX = fx;
    this.lastZ = fz;
    this.gaitSpeed += (Math.min(v, 12) - this.gaitSpeed) * (1 - Math.exp(-dt / 0.12));
    // what it knows: lost her (it stands, its head over on its side, listening; so it stands in the
    // reveal's lamp, clicking, until the lamp blows), how near her eye is
    ctx.player.camera.getWorldPosition(_eye);
    g.sense(this.phase === 'reveal' || (moving && c.lost), Math.hypot(_eye.x - fx, _eye.z - fz));
    // its lunge's body: the pounce, the scrabble on the road, the rise (the takes on the body's clock)
    const B = c.lunge;
    const T = c.tuning;
    const lunging = moving && B.active;
    g.lunge(lunging ? B.phase : 'none', B.t, T.chaseLungeGather, T.chaseLungeAir, T.chaseLungeRise);
    g.step(dt, lunging ? 0 : this.gaitSpeed);
    if (moving) {
      let d = c.eaterYaw - this.eaterYaw;
      d = ((((d + 180) % 360) + 360) % 360) - 180;
      // thrown about in a lunge, its turn is the body's (a skid spins it fast); running, eased
      this.eaterYaw += d * (1 - Math.exp(-dt * (lunging ? 30 : 9)));
    }
    this.updateLunge(dt, ctx, lunging);
    // its footfalls on its own gait: heavy, wet, irregular (each contact of the take, a hand lighter)
    if (g.state.falls > 0) {
      _v.copy(this.eater.position);
      _v.y += 0.1;
      this.track(ctx.audio.play('sfx.2_7.step', { position: _v, volume: this.n.stepVolume * g.state.fallWeight, refDistance: 3 }), 0.05);
    }
    if (this.breathLoop) {
      _v.copy(this.eater.position);
      _v.y += 1.6;
      this.breathLoop.setPosition(_v);
    }
    if (this.shriekIn >= 0) {
      this.shriekIn -= dt;
      if (this.shriekIn < 0) this.shriek(ctx);
    }
    // the seam's pale light, as wide as it is split (held ajar as it closes, all of it in the shriek), the teeth turning in it
    const open = g.opening;
    if (this.mawScreen) this.screenGain(this.mawScreen, this.n.mawGape * Math.max(SEAM_FLOOR, open) * (0.7 + 0.3 * this.seamK));
    const spin = THREE.MathUtils.degToRad(this.n.menaceTeethSpin) * open * dt;
    for (let i = 0; i < this.teeth.length; i++) this.teeth[i].rotateY(spin * (1 + i * 0.45) * (i % 2 ? -1 : 1));
    // its inner light on its own body (the baked figure glow), breathing with its seam
    setFigureGlow(this.eater, this.n.eaterGlow * this.seamK * (1 + this.bodyLift));
    // standing still having lost her: a rattle in its throat
    if (g.menace.clickDue && this.t - this.lastClick > 0.6) {
      this.lastClick = this.t;
      _v.copy(this.eater.position);
      _v.y += 1.9;
      this.track(ctx.audio.play('sfx.2_7.click', { position: _v, volume: this.n.clickVolume, refDistance: 3 }), 0.05);
    }
  }

  /** The lunge's body on the road: rolled onto its shoulder as it skids, slumped where it hit, its claws scratching while it lies; her coat's hold on her. */
  private updateLunge(dt: number, ctx: GameContext, lunging: boolean): void {
    const B = ctx.chase.lunge;
    if (this.flare > 0) this.flare = Math.max(0, this.flare - dt / FLARE_SECONDS);
    const ground = lunging && (B.phase === 'slide' || B.phase === 'slam' || B.phase === 'down');
    // lying there, its seam keeps glowing on it (in the air over her and getting up, half): the flare's surge eased under REDUCE FLASHING
    const wantGlow = ground ? 1 : lunging && (B.phase === 'rise' || B.phase === 'air') ? 0.5 : 0;
    this.downGlow += (wantGlow - this.downGlow) * (1 - Math.exp(-dt * (wantGlow > this.downGlow ? DOWN_GLOW_IN : DOWN_GLOW_OUT)));
    const calm = !!ctx.settings.get('reduceFlashing');
    this.bodyLift = this.n.lungeFlare * this.flare * (calm ? 0.4 : 1) + this.n.lungeDownGlow * this.downGlow;
    const want = ground ? (B.slammed ? -SLAM_ROLL : SKID_ROLL) * B.side : 0;
    this.lungeRoll += (want - this.lungeRoll) * (1 - Math.exp(-dt * (ground ? 10 : 6)));
    if (ground) {
      this.scratchIn -= dt;
      if (this.scratchIn <= 0) {
        this.scratchIn = SCRABBLE_GAP + Math.random() * SCRABBLE_JITTER;
        _v.copy(this.eater.position);
        _v.y += 0.1;
        this.track(ctx.audio.play('sfx.2_7.step', { position: _v, volume: this.n.scrabbleVolume * (0.6 + 0.4 * Math.random()), refDistance: 3 }), 0.05);
      }
    }
    // her coat caught: her stride checked, then free
    if (this.tearT >= 0) {
      this.tearT -= dt;
      ctx.input.moveScale = this.tearT > 0 && this.phase === 'run' ? this.n.tearSlow : 1;
      if (this.tearT <= 0) this.tearT = -1;
    }
  }

  /** The miss's flash of static and her look thrown and back (the kick's sum given back: no drift). */
  private updateMiss(dt: number, ctx: GameContext, calm: boolean): void {
    if (this.missT >= 0) {
      this.missT += dt;
      const j = Math.max(0, 1 - this.missT / MISS_FLASH);
      ctx.renderer.setStatic('2_7:miss', this.n.missJolt * j * j * (calm ? 1 / 3 : 1));
      if (j <= 0) this.missT = -1;
    }
    if (this.kickT >= 0) {
      const p = ctx.player;
      this.kickT += dt;
      const t = this.kickT;
      const done = t > KICK_IN + 6 * KICK_OUT || !ctx.input.canLook || this.phase !== 'run';
      const k = done ? 0 : t < KICK_IN ? t / KICK_IN : Math.exp(-(t - KICK_IN) / KICK_OUT);
      const wy = this.kickYaw * k * (calm ? 0.5 : 1);
      const wp = this.kickPitch * k * (calm ? 0.5 : 1);
      p.yaw += wy - this.kickDoneYaw;
      p.pitch += wp - this.kickDonePitch;
      this.kickDoneYaw = wy;
      this.kickDonePitch = wp;
      if (done) this.kickT = -1;
    }
  }

  /** Her heart: heard once it is within `heartFar`, faster and louder as it closes. */
  private updateHeart(dt: number, ctx: GameContext): void {
    const c = ctx.chase;
    const on = c.phase === 'running' || c.phase === 'scripted';
    const d = c.distance;
    const rate = on ? heartRate(d, this.n.heartFar, this.n.heartNear, this.n.heartRateLow, this.n.heartRateHigh) : 0;
    if (rate <= 0) {
      this.heartPhase = 0.8;
      return;
    }
    this.heartPhase += dt * rate;
    if (this.heartPhase < 1) return;
    this.heartPhase -= Math.floor(this.heartPhase);
    this.track(ctx.audio.play('sfx.2_7.beat', { volume: this.n.heartVolume * heartGain(d, this.n.heartFar, this.n.heartNear) }), 0.05);
  }

  /** The last stretch: the eater closing on her along the path, the grab when its time comes. */
  private updateFinal(dt: number, ctx: GameContext): void {
    const path = this.path;
    const p = ctx.player.position;
    if (path) {
      this.herS = path.project(p.x, p.z, this.herS, 6);
      const k = smooth(this.phaseT / Math.max(0.1, this.n.yankMax));
      const want = this.herS - (this.gap0 + (this.n.closeGap - this.gap0) * k);
      const max = 5.5 * dt;
      this.eaterS += Math.max(-max * 0.2, Math.min(max, want - this.eaterS));
      path.pointAt(this.eaterS, _feet);
      const dx = p.x - _feet.x;
      const dz = p.z - _feet.z;
      let yaw: number;
      if (dx * dx + dz * dz < 25) yaw = THREE.MathUtils.radToDeg(Math.atan2(dx, dz));
      else {
        path.tangentAt(this.eaterS, _tan);
        yaw = THREE.MathUtils.radToDeg(Math.atan2(_tan.x, _tan.z));
      }
      ctx.chase.drive(_feet, yaw);
    }
    // the voice turns her head: a short pull of her look onto his doorway (eased in and out over
    // `shoutLook` s, never a lock, not when she is looking back over her shoulder) and a lens push
    // (`shoutFov`), so he is seen, a lit figure in his door, at the moment he shouts
    if (ctx.input.canLook && this.phaseT < this.n.shoutLook) {
      const want = Math.atan2(-(this.doorX - p.x), -(this.doorZ - p.z));
      let d = want - ctx.player.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) < SHOUT_LOOK_OFF) {
        const w = Math.sin(Math.PI * Math.min(1, this.phaseT / this.n.shoutLook));
        ctx.player.yaw += d * (1 - Math.exp(-this.n.shoutLookRate * dt)) * w;
      }
    }
    // the grab: at the latest `yankMax` s after the shout; from `yankMin` on as soon as she reaches the
    // catch (along the path, or across its line toward the light by another way)
    const cx = p.x - this.catchX;
    const cz = p.z - this.catchZ;
    const reached = this.herS >= this.n.yankAt || cx * this.catchAx + cz * this.catchAz >= -YANK_LINE || cx * cx + cz * cz < 6.25;
    if (this.phaseT >= this.n.yankMax || (this.phaseT >= this.n.yankMin && reached)) this.yank(ctx);
  }

  /** The grab's fall: her eye thrown back and down onto the wet road, landing on the ending's first shot. */
  private updateDrop(ctx: GameContext): void {
    const cam = ctx.player.camera;
    const k = Math.min(1, this.phaseT / Math.max(0.1, this.n.dropSeconds));
    // feet taken from under her: the eye drops with gravity, is pulled back fast then settles, turns up to the sky
    const fall = k * k;
    const pull = 1 - (1 - k) * (1 - k) * (1 - k);
    cam.position.set(
      this.camA.x + (this.camB.x - this.camA.x) * pull,
      this.camA.y + (this.camB.y - this.camA.y) * fall,
      this.camA.z + (this.camB.z - this.camA.z) * pull,
    );
    // the impact: a jolt of the head on the road in the last fifth
    if (k > 0.8 && k < 1) cam.position.y += 0.03 * Math.sin(((k - 0.8) / 0.2) * Math.PI);
    cam.quaternion.slerpQuaternions(this.qA, this.qB, smooth(Math.min(1, k * 1.15)));
    cam.fov = this.fovA + (this.fovB - this.fovA) * smooth(k);
    cam.updateProjectionMatrix();
    if (k >= 1) {
      cam.position.copy(this.camB);
      cam.quaternion.copy(this.qB);
      this.phase = 'down';
      this.phaseT = 0;
    }
  }

  /** The ending's moving parts: the eater's maw, its teeth and light, the wisps, the thread. */
  private updateEnding(dt: number, ctx: GameContext): void {
    const calm = !!ctx.settings.get('reduceFlashing');
    if (this.mawAt) this.mawAt.getWorldPosition(this.mawPos);
    else this.mawPos.copy(this.eater.position).setY(1.3);
    if (this.peelT >= 0) {
      this.peelT += dt;
      const k = smooth(this.peelT / 2.5);
      // the teeth rings whirl inward, each the other way, the inner fastest
      const rate = THREE.MathUtils.degToRad(this.n.teethSpin) * k;
      for (let i = 0; i < this.teeth.length; i++) this.teeth[i].rotateY(rate * dt * (1 + i * 0.45) * (i % 2 ? -1 : 1));
      if (this.mawScreen) this.screenGain(this.mawScreen, 0.9 * k, dt);
      setFigureGlow(this.eater, Math.max(LOOM_GLOW, 0.6 * k));
      if (this.stoop) {
        // deep in the throat, behind the teeth: it lights what is in front of the maw (her), not the
        // rim and the teeth's faces (lit from the front they washed out to a pale oval)
        if (this.mawAt) this.mawAt.localToWorld(this.stoop.position.set(0, -MAW_LIGHT_DEEP, 0));
        else this.stoop.position.copy(this.mawPos);
        this.stoop.color.set(MAW_TINT);
        this.stoop.distance = this.n.mawReach;
        const flick = calm ? 1 : 0.85 + 0.15 * Math.sin(this.t * 31) * Math.sin(this.t * 13);
        this.stoop.intensity = this.n.mawLight * k * flick;
      }
    }
    // the cut's jolt on the picture: a tear of snow gone in half a second
    if (this.joltT >= 0) {
      this.joltT += dt;
      const j = Math.max(0, 1 - this.joltT / 0.5);
      ctx.renderer.setStatic('2_7:hit', this.n.hitJolt * j * j * (calm ? 1 / 3 : 1));
      if (j <= 0) this.joltT = -1;
    }
    // her mouth: in her eyes just under the lens; in the side shot her jaw
    if (this.side && this.leahJaw) {
      this.leahJaw.getWorldPosition(this.mouth);
      this.mouth.y += 0.02;
    } else {
      // in her eyes: rising from under the bottom of the frame, half a metre out
      const cam = ctx.activeCamera;
      cam.getWorldPosition(this.mouth);
      cam.getWorldDirection(_fwd);
      _v2.set(0, 1, 0).applyQuaternion(cam.quaternion);
      this.mouth.addScaledVector(_fwd, 0.5).addScaledVector(_v2, -0.32);
    }
    if (this.drainT >= 0) {
      this.drainT += dt;
      this.updateWisps(dt, ctx);
    }
    if (this.side && this.thread && this.threadMat) {
      // the thread from her mouth to its maw, turned to face the camera about its own axis
      const th = this.thread;
      _v.subVectors(this.mawPos, this.mouth);
      const len = _v.length();
      th.position.copy(this.mouth);
      _v.multiplyScalar(1 / Math.max(1e-4, len));
      // its face turned to the camera about its own axis: a basis of (side, axis, toward the eye)
      ctx.activeCamera.getWorldPosition(_v2).sub(this.mouth);
      _v2.addScaledVector(_v, -_v2.dot(_v));
      if (_v2.lengthSq() < 1e-8) _v2.set(0, 0, 1);
      _v2.normalize();
      _v3.crossVectors(_v, _v2);
      _m.makeBasis(_v3, _v, _v2);
      th.quaternion.setFromRotationMatrix(_m);
      th.scale.set(THREAD_WIDTH, len, 1);
      this.threadMat.opacity = THREAD_OPACITY * (calm ? 1 : 0.88 + 0.12 * Math.sin(this.t * 9));
    }
  }

  /** Pale wisps pulled from her mouth up into its open face: allocation-free, additive, facing the eye. */
  private updateWisps(dt: number, ctx: GameContext): void {
    const cam = ctx.activeCamera;
    const rise = Math.max(0.3, this.n.wispRise);
    const count = Math.min(WISP_MAX, Math.max(1, Math.round(this.n.wispCount)));
    const ramp = smooth(this.drainT / 2);
    for (let i = 0; i < WISP_MAX; i++) {
      const w = this.wisps[i];
      if (i >= count) {
        w.visible = false;
        continue;
      }
      let u = this.wispU[i] + dt / rise;
      if (u >= 1) u -= 1;
      this.wispU[i] = u;
      if (u < 0) {
        w.visible = false;
        continue;
      }
      const e = u * u * (3 - 2 * u);
      w.position.lerpVectors(this.mouth, this.mawPos, e);
      // a curl as it is drawn: sideways in the frame, dying away near the maw
      const sw = this.wispSide[i] * 0.06 * Math.sin(u * Math.PI) * Math.sin(this.t * 3 + i);
      _v.set(1, 0, 0).applyQuaternion(cam.quaternion);
      w.position.addScaledVector(_v, sw);
      w.quaternion.copy(cam.quaternion);
      const s = 0.35 + 0.75 * Math.sin(u * Math.PI);
      w.scale.set(s, s * 1.6, 1);
      this.wispMats[i].opacity = 0.38 * Math.sin(u * Math.PI) * ramp;
      w.visible = true;
    }
  }

  beforeRender(ctx: GameContext): void {
    // its turn (eased: ChaseSystem places it on the path's line each frame) and its head on her
    const g = this.gait;
    if (g?.active && this.eater.visible) {
      if (this.phase !== 'reveal') this.eater.rotation.y = THREE.MathUtils.degToRad(this.eaterYaw);
      this.eater.rotation.z = this.phase === 'run' ? this.lungeRoll : 0;
      ctx.player.camera.getWorldPosition(_eye);
      g.pose(_eye, this.lastDt);
      this.placeOwnLight(ctx);
    }
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const c = this.culler;
    c.setEyeFrom(_eye, _fwd);
    const br = this.batchRec;
    for (let i = 0; i < this.batches.length; i++) this.batches[i].mesh.visible = c.boxVisible(br, i * CULL_STRIDE);
    this.cells?.sync();
    const far2 = this.n.windowCull * this.n.windowCull;
    for (let i = 0; i < this.windows.length; i++) {
      const w = this.windows[i];
      const dx = w.x - _eye.x;
      const dz = w.z - _eye.z;
      const on = dx * dx + dz * dz < far2;
      w.screen.visible = on;
      w.wash.visible = on;
    }
  }

  /**
   * Its own light, out of the seam in its head (in front of the head bone, at its height: lower
   * on all fours), its pool on the road under its head and the wet road's streak of it toward the
   * eye. After the pose; allocation-free.
   */
  private placeOwnLight(ctx: GameContext): void {
    const on = this.lightOnEater && this.eater.visible;
    const e = this.eater.position;
    const yaw = this.eater.rotation.y;
    if (on && this.beacon) {
      if (this.head) this.head.getWorldPosition(_v);
      else _v.set(e.x, e.y + 2, e.z);
      // out of its seam, turned part way to the eye that sees it (so flying past her or turned away
      // the side of it she sees is still lit: never a flat black shape)
      ctx.activeCamera.getWorldPosition(_eye);
      let ox = Math.sin(yaw);
      let oz = Math.cos(yaw);
      {
        const ex = _eye.x - _v.x;
        const ez = _eye.z - _v.z;
        const el = Math.hypot(ex, ez) || 1;
        ox += (ex / el) * EATER_LIGHT_EYE;
        oz += (ez / el) * EATER_LIGHT_EYE;
        const ol = Math.hypot(ox, oz) || 1;
        ox /= ol;
        oz /= ol;
      }
      let lx = _v.x + ox * EATER_LIGHT_OUT;
      let ly = _v.y + EATER_LIGHT_UP;
      let lz = _v.z + oz * EATER_LIGHT_OUT;
      // down on the road: toward the eye that sees it, so the side of it she sees is lit (and the face it hit behind it)
      const dg = this.downGlow;
      if (dg > 0.001) {
        ctx.activeCamera.getWorldPosition(_eye);
        const ex = _eye.x - e.x;
        const ez = _eye.z - e.z;
        const el = Math.hypot(ex, ez) || 1;
        lx += (e.x + (ex / el) * DOWN_LIGHT_OUT - lx) * dg;
        ly += (e.y + DOWN_LIGHT_UP - ly) * dg;
        lz += (e.z + (ez / el) * DOWN_LIGHT_OUT - lz) * dg;
      }
      this.beacon.position.set(lx, ly, lz);
    }
    const k = this.seamK;
    // its light's pool (under its head) and reflection: from the reveal (under the lamp) to the grab
    const glow = this.eater.visible && (this.lightOnEater || this.phase === 'reveal');
    if (this.pool && this.poolMat) {
      this.pool.visible = glow;
      if (glow) {
        const hx = this.head ? _v.x : e.x;
        const hz = this.head ? _v.z : e.z;
        this.pool.position.set(hx + Math.sin(yaw) * 0.6, e.y + 0.03, hz + Math.cos(yaw) * 0.6);
        this.poolMat.opacity = this.n.eaterPool * k;
      }
    }
    if (this.streak && this.streakMat) {
      // the road's reflection runs from under it toward the eye that sees it (local -Z on the eye)
      ctx.activeCamera.getWorldPosition(_eye);
      const dx = _eye.x - e.x;
      const dz = _eye.z - e.z;
      const show = glow && dx * dx + dz * dz > 1;
      this.streak.visible = show;
      if (show) {
        this.streak.position.set(e.x, e.y + 0.035, e.z);
        this.streak.rotation.set(0, Math.atan2(-dx, -dz), 0);
        this.streakMat.opacity = this.n.eaterStreak * k;
      }
    }
  }

  exit(ctx: GameContext): void {
    ctx.player.controlsCamera = true;
    this.gait?.release();
    this.breathLoop = null;
    this.breath?.clear();
    this.breath = null;
    this.beds = [];
    this.hum = this.drain = null;
  }
}

/** The tuning keys read once at load (scenes.json 2_7 `tuning`) and their fallbacks. */
const TUNING: [string, number][] = [
  ['startDelay', 0.5], ['rainOpacity', 0.26], ['rainVolume', 0.2], ['windVolume', 0.07], ['beaconRate', 0.8],
  ['windowSuitGain', 0.75], ['windowCull', 26], ['peakFrom', 30], ['peakHarlow', 0.45], ['floodIdle', 0.35], ['floodRise', 0.45],
  ['yankMin', 2.6], ['yankMax', 3.2], ['yankAt', 157.9], ['closeGap', 1.3], ['dropSeconds', 0.85], ['downHold', 0.15],
  ['humVolume', 0.55], ['mawLight', 3.4], ['mawReach', 4], ['teethSpin', 220], ['drainBeds', 0.25], ['drainFade', 3],
  ['wispRise', 1.4], ['wispCount', 7], ['blackHush', 0.05], ['hitVolume', 1], ['screamVolume', 1], ['hitJolt', 0.5], ['jawOpen', 1], ['sideRain', 0.3], ['sideFill', 2.2], ['sideFillReach', 3], ['fogLiftNear', 14], ['fogLiftFar', 40], ['fogLift', 1.4],
  ['shoutFov', 52], ['shoutFovRate', 2.5], ['shoutLook', 1.6], ['shoutLookRate', 3.5],
  ['revealFlicker', 1.9], ['revealPop', 2.7], ['revealLight', 2.4], ['revealLightReach', 7], ['revealShriek', 0.45], ['revealNear', 4], ['revealHushTail', 2.5],
  ['shriekCooldown', 9], ['shriekVolume', 1], ['gaitStand', 0.4], ['gaitGallopFrom', 3.4], ['gaitGallopTo', 2.9], ['gaitBlend', 0.22],
  ['stepVolume', 1.1], ['breathVolume', 0.7], ['headTrack', 16], ['headMaxDeg', 70], ['lampKill', 3.6], ['lampDie', 0.8], ['lampVolume', 0.8],
  ['swipeVolume', 0.9], ['scrapeVolume', 1], ['missJolt', 0.12], ['missKickDeg', 14], ['lungeFlare', 1.5], ['lungeDownGlow', 1.2],
  ['slamVolume', 1], ['skidVolume', 0.9], ['ripVolume', 1], ['scrabbleVolume', 0.45], ['tearHold', 0.3], ['tearSlow', 0.55], ['heartFar', 16], ['heartNear', 3], ['heartRateLow', 1.7],
  ['heartRateHigh', 2.9], ['heartVolume', 0.9], ['barrierReach', 1.7], ['toppleSeconds', 0.55], ['fenceSeconds', 0.7], ['breakVolume', 1],
  ['eaterLight', 1.8], ['eaterLightReach', 8], ['eaterGlow', 0.5], ['eaterPool', 0.12], ['eaterStreak', 0.2], ['mawGape', 1.6],
  ['menaceTeethSpin', 90], ['clickVolume', 0.9],
  ...(Object.keys(MENACE_DEFAULTS) as (keyof MenaceTuning)[]).map((k): [string, number] => [menaceKey(k), MENACE_DEFAULTS[k]]),
];
