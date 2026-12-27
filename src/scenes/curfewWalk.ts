import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BaseScene, cellOf } from '../core/BaseScene';
import type { PropParts } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BoxCollider } from '../core/Collision';
import type { BakeEmitterDef, CullZoneDef, SetPlacement } from '../data/schema';
import { clonePS1, createPS1Material } from '../rendering/ps1Material';
import { setFigureGlow } from '../assets/placeholderModels';
import { bakeEmitters } from '../rendering/lighting';
import { CULL_STRIDE, ViewCuller, personRecord } from './blocks/viewCull';
import { CellDraw } from './blocks/cellDraw';
import type { ViewPortal, ViewZone } from './blocks/viewCull';
import { buildingVolumes, stripBeyond, stripHidden, stripUnseen } from './blocks/stripHidden';
import { CityLife, lifeCells } from './blocks/cityLife';
import { ThreatPresence } from './shared/ThreatPresence';
import { Rain, buildGlowMeshes, flushGlow, setGlowQuad } from './curfew/nightDressing';
import type { GlowMesh } from './curfew/nightDressing';
import { DoorReflection, MIRROR_H, MIRROR_W, REFLECT_CULL, REFLECT_NEAR } from './curfew/doorGlass';
import { callResume } from './curfew/callResume';
import { Follower } from './curfew/Follower';
import { StreetHaunts } from './curfew/streetHaunts';
import type { StreetHaunt } from './curfew/streetHaunts';
import { SCARE_ASSETS } from '../scares/ScareSystem';
import { ReflectionOccluder } from '../scares/reflectionSlot';
import { SUIT_ASSETS } from '../suit/SuitOverlay';

/**
 * 1.3 Curfew Walk (script 1.3). Dusk into night: Leah walks home from Okoye's the long way
 * round one city block, because Halcyon has closed Main Street west of the shop and her own
 * street north of the corner store with curfew checkpoints (crowd barriers, a road-works
 * trailer, a site hoarding: visible, solid things, every one its own UCX collider).
 *
 * THE ROUTE (data: sets.json `curfew_route`, written by art/sets/curfew_route.py; scenes.json
 * 1_3 marks `route_*` and path `route`). The Act 2 chase (2.7) runs this exact route backwards
 * and re-dresses its named landmarks; it reads the same marks:
 *   route_start         Okoye's step on Main Street (32.85, -52.2)
 *   route_main_corner   Main and Harlow: the SCAFFOLDING (rows scaffold_0..5) runs south from here
 *   route_scaffold_n/s  the scaffold run's two ends on Harlow's west footway (the chase collapses it)
 *   route_alley         the alley's mouth on Harlow's east side (the still figure at its end)
 *   route_harlow_cutler Harlow and Cutler: the turn west
 *   route_bus           the BURNED-OUT BUS against Cutler's north kerb (row bus_burned)
 *   route_fence         the vacant lot's CHAIN-LINK across Cutler's south footway (lot_fence_0..4)
 *   route_her_corner    her street's corner on Cutler
 *   route_gate          the open site gate in the hoarding (row site_gate) under the scaffold bay
 *   route_door          the top of her stoop at her street door (row leah_building): 1.3 ends here
 * Frame: the city kit's world frame (blocks/mainStreet.ts: metres, +Y up, -Z north, footway top
 * 0.15, road 0); the route shares main_street's frame, so Okoye's, her building and her street
 * north of Cutler stand exactly where 1.1b and 1.2 put them.
 *
 * BEATS (scenes.json 1_3 triggers emit `1_3.*`; the numbers are 1_3 `tuning`):
 *  - The walk opens on the step at dusk, Okoye's door shutting behind her, his lightbox still on.
 *    The street is empty for curfew: no walkers, far traffic, rain on the wet road.
 *  - Sirens (`1_3.sirens`, the Main/Harlow corner, or 50 s in): three curfew sirens over the
 *    roofs, out of phase, rise out of the quiet (sirenRise), positioned far (no Doppler: they
 *    never move), "[Curfew sirens wail across the city]". The traffic goes; lit windows go dark
 *    one by one along the street (sets.json glow `windows_curfew`).
 *  - The suit switches on by itself (suitAfterSirens later): ctx.suit.switchOn({ auto: true }),
 *    the overlay's first appearance (SuitOverlay: two false starts, the tube opening, its hum,
 *    captioned). ThreatPresence feeds it the figure's distance (setThreat).
 *  - Peter calls (callAfterSuit later; dialogue `1_3_call`, the script's lines word for word).
 *    The line "There's a guy just standing in the alley on Harlow." waits for flag
 *    `1_3_alley_line` (ALLEY_LINE_FLAG): she has looked at the figure, or the call has waited
 *    `alleyLineFallback` s for her to. Every path through it (FEEL p4r7 #1, #2, #4):
 *    - missed: MISSED on the panel (Phone redials), the objective stays the way home; he rings
 *      again `callRingAgain` s later, at most `callRingsMax` times on the walk (callWasMissed);
 *    - in her own street with the call unheard: "Answer the phone" and his rings there
 *      (stoopCall: two, a silence of `callStoopSilence` s, one last ring; then no more, REDIAL is
 *      hers and the door's hint says to call him back, ui.json hints.door_callback); her door
 *      waits for the call (scenes.json 1_3_door `if`: 1_3_call_done), and at the door while he
 *      talks a hint says why (doorHeldHint, ui.json hints.door_call);
 *    - answered late (no line heard by the Cutler trigger or her street: LATE_FLAG): connected on
 *      Cutler, the call's middle ("Four blocks", the suit talk) is skipped by its lines' `if`, so
 *      it goes from "Tell me you're inside." to the alley line and "Keep walking"; first connected
 *      in her own street (HOME_FLAG) nothing of the middle is skipped (FEEL p4r10 #1: "It's on."
 *      needs "You got your suit up?"): "Four blocks", the suit talk and the Unity
 *      Night line play, the door waiting for them, and the alley talk does not (two streets on it no
 *      longer fits: FEEL p4r9 #6) (script lines only);
 *    - restored at a checkpoint: saved on one of its last `callDoneWithin` lines it counts as
 *      heard; otherwise he rings again and it opens on his first line, as a late call if she had
 *      reached her alley line (curfew/callResume.ts: no reply without its question).
 *  - The quiet on Cutler: once, `cutlerShiftAfter` s in, her suit shifts for no reason
 *    (updateCutlerShift).
 *  - The alley figure (mark figure_alley; one model, `figure`, moved to mark figure_next later): a
 *    few metres into the alley off Harlow, in the pool of its caged bulb, facing the back wall;
 *    appears (once `1_3.figure_arm`) only while she is not looking. It never walks, and it never
 *    goes while she is on Harlow (Phase 8, owner: "the man in the alley is standing on the street
 *    and disappears when you walk by him": the old close-range vanish is gone). Its static is the
 *    eaters' (ThreatPresence: curve, occlusion, step dip, snow, its own glow) but slightly
 *    off-key (figurePitch), and feeds the suit (`setThreat`). Seen = on screen (NDC within
 *    SEEN_FRAME), nothing solid between, within seenRange m, held seenHold s: then flag
 *    `1_3_saw_figure` (the call goes on) and "[Static down the alley, a little off-key]".
 *    Walking past without looking: `1_3.alley_passed` sets the flag anyway (the checkpoint's
 *    record), but not her line's gate: that waits until she sees a figure or the fallback.
 *  - The look-back (mark figure_harlow, the alley's mouth): once she is past, unseen, the same man
 *    has come to the mouth of his alley (Peter still talking or not: "Then he's fine") and faces
 *    her, until she has not looked for `followJoinAfter` s: then he follows.
 *  - The next street (`1_3.cutler`, a checkpoint save), only when he is not already behind her: the
 *    figure stands in the vacant lot off Cutler (mark figure_next: behind the
 *    chain-link, off the street, facing away). She walks past it. "She doesn't look back. The
 *    player can": once she is past it (`1_3.next_passed`), whenever she is not looking it has
 *    turned to face her. It goes only unseen, once she is in her street and `nextGoneFar` away.
 *  - THE FOLLOWER (curfew/Follower.ts, rules in followerLogic.ts; tuning follow*): "she doesn't
 *    look back. The player can." Past the alley, unwatched, the same man leaves its mouth and walks
 *    after her on her own footsteps. He only moves when she is not looking: never seen moving, each
 *    look finds him nearer and standing more wrong, and at his closest he is right behind her with
 *    his static gone quiet. A look holds him; walking backwards works, but watched for
 *    `followStare` s the lights go out and he has taken a step in the dark. He keeps `followCallGap`
 *    off while Peter talks. No fail, no sting: Jump 1 in her door's glass is where he was going.
 *    He is never in the glass before it (cull), stops at the foot of her stoop, never stands in the
 *    site gate. He joins from wherever he stands: the alley's mouth, the alley, or (a walk restored
 *    on Cutler, no footsteps yet to follow) the vacant lot, once she has passed him. One man, one
 *    model, one place.
 *  - The haunts (curfew/streetHaunts.ts; haunts.json pool `1_3_street`, three of six a night).
 *  - The door (interactable `1_3_door` on mark door_glass: the arms' turn-key take, her keys):
 *    Jump 1, the reflection. The glass in her door (SM_DoorGlass_Street) reflects the street
 *    behind her (curfew/doorGlass.ts: a planar reflection, her own dark shape in it). The suit's
 *    static drops to silence (glassBeat), then the figure is in the glass right behind her
 *    shoulder: the sting (scares.json `1_3_door_reflection`, kind reflection, jump: ctx.scares
 *    masks the figure onto the glass, target `1_3_door_glass`). glassHold later she whips round (turnSeconds): the
 *    street is empty, only the sirens (emptyHold). She turns back, the door opens, black, the
 *    door shuts behind her, blackHold of silence, and advance() to 1.4, which opens on black
 *    with its own title card ("Sunday Dinner"): night to Sunday is a cut through black.
 *
 * LOOK: dusk at Okoye's to full night at her door (fog, sky and ambient eased by her progress
 * along the route path: nightDim, skyNight), sodium pools under every lamp (sets.json `bake.night`
 * baked into the batches' vertices, plus `glows` lamp_pools / lamp_footway on the wet road and
 * footway), lit windows (windows_warm, windows_tv flickering, windows_curfew going dark), the
 * lamp lenses (merged into one mesh), a drizzle round the eye (nightDressing.ts Rain).
 * Four lights: the sky, Okoye's lightbox (socket okoye_repair:Sign; borrowed at the door as the
 * rim on the figure in the glass, tuning glassRim / glassRimReach), the alley's bulb (the figure's
 * rim), her stoop's bulb. Not every lamp works: lamp_harlow_6 is dead (emit `lamp_dead`: a dark
 * lens, no pool, no bake), so Harlow has a dark stretch; lamp_cutler_26s gutters (emit
 * `lamp_gutter`, glows lamp_gutter / lamp_gutter_spill, sound gutter_lamp) on GUTTER_PATTERN.
 * Each pool is its cell of the pools atlas (tex.lamp.pools, art/ui/build_lamp_pools.py).
 * The door glass's level follows her gaze (GLASS_GAZE_*, tuning glassLevel); her reflection is
 * tinted cold and dark (LEAH_REFLECT_TINT) and her screen in it dead (LEAH_SCREEN_GLASS).
 *
 * DRAWING: like 1.1b. One batch set per 6 m cell of pivots (the set's cullCell), culled by
 * ViewCuller on the drawn camera pose (beforeRender) with the set's zones and portals (main,
 * harlow + its alley, cutler + the lot, her street; mouths at z -40.5 and z 18) and the fog's far
 * end; faces pressed into a neighbour's mass stripped at load (blocks/stripHidden.ts).
 *
 * Unreal: the route is a level (DT_SetPlacements set curfew_route, DT_Marks route_*, DT_Paths
 * route); triggers are volumes; the beats a level blueprint; the figures carry
 * UThreatPresenceComponent; the door glass a planar reflection with the figure visible to the
 * capture only (curfew/doorGlass.ts); the night grade a post-process volume blend by progress.
 */

const THREAT_OWNER = '1_3.figure';
/** Peter's call (dialogue.json) and the flags a checkpoint saves about it: its onEnd sets CALL_DONE_FLAG. */
const CALL_ID = '1_3_call';
const CALL_DONE_FLAG = '1_3_call_done';
/** Index in 1_3_call of the line last started (a restore resumes there). */
const CALL_LINE_FLAG = '1_3_call_line';
const SAW_FLAG = '1_3_saw_figure';
/**
 * Her alley line ("There's a guy just standing in the alley on Harlow.", dialogue.json 1_3_080_leah)
 * waits on this (FEEL p4r5 #4): set once she has really looked at the figure (in the alley, or on
 * the next street), never by passing the alley's trigger unseen; if the call has waited at that
 * line `alleyLineFallback` s with the figure never in her sight, it is set anyway (the call, and
 * her door after it, never stall).
 */
const ALLEY_LINE_FLAG = '1_3_alley_line';
/** The look-back's caption, once she has seen the figure standing in the road behind her (updateHarlow). */
const HARLOW_CAPTION = 'sfx.1_3.harlow_static';
/** The call's line after which hers waits for her eyes (the wait's clock starts when it ends). */
const BEFORE_ALLEY_LINE = '1_3_070_peter';
/** Set while Peter's call is connected (a line of it has started, it has not ended): her door's interactable waits on it (scenes.json 1_3_door `if`). */
const ON_CALL_FLAG = '1_3_on_call';
/** Jump 1 (scares.json): the reflection in her door, and the target it acts on. */
const DOOR_SCARE = '1_3_door_reflection';
/** Jump 1: he is between her and the door as she turns back to it (scares.json; its target has the same name). */
const DOOR_TURN = '1_3_door_turn';
/** Where her eyes land on him there (m over his feet), and the share of the glass's rim light he stands in. */
const DOOR_FACE_Y = 1.6;
const DOOR_RIM = 0.12;
/** Its shape (the glass: centre mark, normal, size) is scenes.json 1_3 scareTargets.1_3_door_glass. */
const DOOR_TARGET = '1_3_door_glass';
const LOCK_OWNER = 'scene:1_3';
/**
 * The objective once she is in her own street with Peter's call not yet heard (objectives.json):
 * his last ring at her stoop holds the door until it is answered (FEEL p4r7 #2). Never set on the
 * walk: a missed ring there leaves "Get home before curfew" (the panel's MISSED / REDIAL is enough).
 */
const ANSWER_OBJECTIVE = '1_3_answer';
/**
 * Set when the call connects late (FEEL p4r7 #1): no line of it heard by the time she crosses onto
 * Cutler (trigger 1_3_cutler) or reaches her street. The call's middle (dialogue.json 1_3_020..070:
 * "Four blocks. Sirens just started." and the suit talk) carries `if: not 1_3_call_late`, so a late
 * answer plays "Lee Lee! Tell me you're inside." and goes straight on to the alley and "Keep
 * walking": every line the script's, none said where it no longer fits.
 */
const LATE_FLAG = '1_3_call_late';
/**
 * Set when a late call first connects in her own street (FEEL p4r8 #5): her door already waits for
 * the call, so it plays whole but for "Four blocks" (1_3_020/030 keep `if: not 1_3_call_late`; the
 * suit talk and the Unity Night line 040..070 play when `any: not late, 1_3_call_home`). Her alley
 * talk (080..110, "There's a guy just standing in the alley on Harlow." to "Keep walking") carries
 * `if: not 1_3_call_home`: two streets on, at her own door, it no longer fits (FEEL p4r9 #6), so a
 * call first heard there ends on Unity Night (its onEnd still sets 1_3_call_done). A call first
 * connected on Cutler stays short: the next street's figure has that stretch to itself.
 */
const HOME_FLAG = '1_3_call_home';
/** At her door after his last ring rang out (ui.json hints.door_callback): she calls him back. */
const DOOR_CALLBACK_HINT = 'door_callback';
/** The hint at her door while Peter is still talking (ui.json hints.door_call): the key waits for the call. */
const DOOR_CALL_HINT = 'door_call';
/** The look-back's figure further than this (m) when it steps out: its static does not carry, her suit shifts instead. */
const HARLOW_SHIFT_BEYOND = 8;
/** Seen: the figure's chest within this much of the view's centre (NDC). */
const SEEN_FRAME = 0.8;
/** The alley figure's screens: colder and brighter than any citizen's (as 1.1b's figure). */
const FIG_SCREEN_GAIN = 1.45;
const FIG_SCREEN_TINT = '#dce8ff';
/** The figure's baked screen glow (setFigureGlow) while it stands in her door's glass: its chest screen lights it cold. */
const FIG_GLASS_GLOW = 1;
/** ... and its screens flare to this on the reveal (FIG_SCREEN_GAIN on the street). */
const FIG_GLASS_GAIN = 2.4;
/** Leah's own screens in the glass (her suit: dim until it switches on). */
const LEAH_SCREEN_OFF = 0.1;
const LEAH_SCREEN_ON = 0.9;
const LEAH_SCREEN_TINT = '#c8d4e0';
/** ... and once the suit drops at the door: a dead grey square, so the only static in the glass is its. */
const LEAH_SCREEN_GLASS = 0.03;
/**
 * Her reflection is night glass's: faint and cold (ART p4r2 #7: a pale mask of a face, her screen
 * as bright as the eater's). Her body's materials (the scene's own copies) are multiplied by this.
 */
const LEAH_REFLECT_TINT = new THREE.Color(0.48, 0.53, 0.64);
/**
 * Her stand-in drawn in front of the glass's figure (Jump 1, ReflectionOccluder) is lit from the
 * glass's far side there (the stoop lamp on her face): dimmed by this it matches her reflection a
 * frame before (FEEL p4r10 #3). Phase 8: darker still, a silhouette: the lit thing in the glass is
 * the one behind her, not her own face.
 */
const LEAH_OCCLUDER_DIM = 0.13;
/**
 * The door glass's level with her gaze: looking down at the lock the pane is a dark smear at the
 * top of the view (the reflection there was her, stretched up the glass), coming up to full as her
 * eyes reach it. Pitch (rad) at which it starts to rise and is full, and its floor.
 */
const GLASS_GAZE_LOW = -0.34;
const GLASS_GAZE_FULL = -0.2;
const GLASS_GAZE_MIN = 0.2;
/** The rim on the figure in the glass (posed mirrored, behind the pane): where the light sits from its feet (m: along the glass normal, negative = further in behind it; up; across) and its ease (1/s). */
const RIM_OUT = 0.55;
const RIM_UP = 1.95;
const RIM_SIDE = 0.3;
const RIM_RATE = 9;
/** Once the door beat's turn has landed, the look keeps on the glass at this rate (1/s) while her eye settles on the landing. */
const GLASS_AIM_RATE = 10;
const RIM_COLOR = '#e0a46a';
/** Lamp lens and lightbox glow. */
const LENS_GLOW = 1.0;
const SIGN_GLOW = 0.9;
/**
 * The guttering lamp on Cutler (sets.json emit `lamp_gutter`, its pool glows `lamp_gutter` /
 * `lamp_gutter_spill`, sound `gutter_lamp`): a failing sodium lamp as a light-style pattern
 * (`a` dark .. `m` normal), GUTTER_RATE letters a second: long steady stretches, a dip, a cough,
 * once a cycle a second dead and a slow strike back. REDUCE FLASHING: eased at GUTTER_CALM_RATE
 * a second and kept within GUTTER_CALM_MIN..1 (no hard flash). Unreal: a Light Function / a
 * material curve on MI_LampLens and MI_LampPool, the buzz's volume on the same curve.
 */
const GUTTER_PATTERN = 'mmmmmmmmmmmmmmkmmmmmmmmmmmmmmmmmmmmmmhmmjmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmdaaaaaaaaabcefhjklmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmgmmmmmmm';
const GUTTER_RATE = 10;
const GUTTER_CALM_RATE = 1.2;
const GUTTER_CALM_MIN = 0.45;
/** The follower's light at his back (the alley's bulb, borrowed): behind him from her, and over his head (m). */
const FOLLOW_RIM_BACK = 0.75;
const FOLLOW_RIM_UP = 2.35;
const FOLLOW_RIM_COLOR = '#bccbd2';
/** A trail at least this long (m) to follow her on: else (a restore on Cutler) he waits in the lot. */
const FOLLOW_TRAIL = 14;
/** People's cull distance margin under the fog's far end (m). */
const PEOPLE_FOG_MARGIN = 2.5;

/** The haunts' pool (haunts.json), and the size of the set left on the footway. */
const HAUNT_POOL = '1_3_street';
const TV_SCALE = 1.9;

type Phase = 'walk' | 'door' | 'out';

interface Batch {
  mesh: THREE.Mesh;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

const _box = new THREE.Box3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _v = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _h = new THREE.Vector3();
const _fogDusk = new THREE.Color();
const _fogNight = new THREE.Color();
const _bgDusk = new THREE.Color();
/** The eye's height range for stripUnseen (m, world): below a crouch to above the top of her stoop (feet 1.05 + eye). */
const EYE_LOW = 0.5;
const EYE_HIGH = 3.0;

/**
 * The curfew_life rows 1.3 lays: the flat cards (posters, litter, runs, the shops' displays), the sign,
 * the steam grates, and of the wall pieces the plywood and the awnings. No pigeons at night
 * (`life_day`); the AC units, dishes, washing, cables and dumped furniture are left to the
 * day scenes (2.2): this scene's graph is at its 100k cap.
 */
/**
 * The curfew_life rows 1.3 lays: the flat cards (posters, litter, runs, the shops' displays), the
 * ROOMS sign and the steam grates. No pigeons at night (`life_day`); the wall pieces and the dumped
 * furniture are left to the day scene (2.2): this scene's graph is at its 100k cap.
 */
const NIGHT_LIFE_TAGS: ReadonlySet<string> = new Set(['life_flat', 'life_sign', 'life_steam']);
function nightLife(p: SetPlacement): boolean {
  return NIGHT_LIFE_TAGS.has(p.tag ?? '');
}

/**
 * The vacant lot north of Main (tag `lot`, north of `LOT_DEEP_Z`): its billboard and clutter stand
 * behind the chain-link 26 m and more west of anywhere she can stand in 1.3 (Main east of the
 * checkpoint, x >= 19.5), behind the north building line: past the night's fog on every line of
 * sight through the lot's mouth. Not laid; their triangles pay for the lived-in layer.
 */
const LOT_DEEP_Z = -56.5;
/**
 * The north alley off her street (tag `far_alleys`, north of `ALLEY_NORTH_Z`): its back wall, 8 m
 * in behind the hoarding, can only be seen from in line with the alley (z -25..-36); she stands no
 * further north than her checkpoint barrier (z -12.6), from where every ray through its mouth lands
 * north of the wall. Not laid either.
 */
const ALLEY_NORTH_Z = -20;
function curfewKeep(p: SetPlacement): boolean {
  if (p.tag === 'lot' && p.pos[2] < LOT_DEEP_Z) return false;
  if (p.tag === 'far_alleys' && p.pos[2] < ALLEY_NORTH_Z) return false;
  return true;
}

export default class CurfewWalk extends BaseScene {
  readonly assets = [
    ...this.setAssets('curfew_route', 'curfew_life'),
    'model.figure', 'model.leah', 'model.apt.tv', 'tex.window.haunts',
    'sfx.static.suit.stop', 'sfx.1_3.car_lights', 'sfx.1_3.hush',
    'amb.rain.distant', 'amb.street.wind', 'amb.street.traffic', 'sfx.siren.distant', 'sfx.buzz.tube', 'sfx.shop.door',
    'sfx.static.suit', 'sfx.door.shut', 'sfx.1_3.keys', 'sfx.1_3.door_open', 'sfx.1_3.far_door',
    'sfx.footstep.concrete', 'sfx.footstep.water', 'sfx.phone.ring', 'sfx.phone.pickup', 'amb.phone.line',
    ...SUIT_ASSETS, ...SCARE_ASSETS,
  ];

  // drawing
  private batches: Batch[] = [];
  /** The lived-in layer's moving parts (the ROOMS sign, steam, the watchers at the windows). */
  private life!: CityLife;
  private batchRec = new Float64Array(0);
  /** One multi-draw call per material for the cells (blocks/cellDraw.ts); `batches[i].mesh.visible` is passed on by `cells.sync()`. */
  private cells: CellDraw | null = null;
  private peopleRec = new Float64Array(0);
  private culler!: ViewCuller;
  /** Triangles dropped by stripHidden at load (debug, smoke). */
  stripped = 0;
  private bakeList: readonly BakeEmitterDef[] | null = null;

  // light and weather
  private glows = new Map<string, GlowMesh>();
  /** The alley figure's screen on its wall (FEEL p4r10 #4): shown with the figure. */
  private alleyWash: GlowMesh | null = null;
  private rain!: Rain;
  private sky: THREE.HemisphereLight | null = null;
  private skyBase = 0;
  private ambient: THREE.AmbientLight | null = null;
  private ambientBase = 0;
  private signMat!: THREE.MeshLambertMaterial;
  private lensMat!: THREE.MeshLambertMaterial;
  private gutterMat!: THREE.MeshLambertMaterial;
  private gutterLevel = 1;
  private gutterSoundLevel = 1;
  private gutterSound: AudioHandle | null = null;
  private gutterVolume = 0;
  private glassRim: THREE.PointLight | null = null;
  private rimLevel = 0;
  private rimOn = false;
  /** The reveal's static jolt: seconds since it hit, -1 = none; its peak (scenes.json glassJolt). */
  private figScreens: THREE.MeshLambertMaterial[] = [];
  private rimPeak = 0;
  private rimReach = 0;
  /** The borrowed light's own place, strength, reach and colour (given back after the beat). */
  private rimHome = new THREE.Vector3();
  private rimHomeI = 0;
  private rimHomeD = 0;
  private rimHomeC = new THREE.Color();
  private rimBorrowed = false;
  private glassLevel = 1;
  /** Progress along the route path (0 Okoye's step .. 1 her door), never going back. */
  progress = 0;
  private routeX = new Float64Array(0);
  private routeZ = new Float64Array(0);
  private routeCum = new Float64Array(0);
  /** Curfew windows: when each goes dark (s after the sirens), and how many have. */
  private winOut = new Float64Array(0);
  private winDone = 0;

  // the reflection in her door
  private mirror: DoorReflection | null = null;
  private leahBody!: THREE.Object3D;
  /** Her stand-in drawn in front of the glass's figure (Jump 1), and its rest scale x. */
  private leahOccluder: ReflectionOccluder | null = null;
  private leahScaleX = 1;
  private leahScreens: THREE.MeshLambertMaterial[] = [];

  // the still figure (one eater: the alley, then the next street)
  /** The one street figure (one model, moved from the alley's mark to the next street's while unseen). */
  private figure!: THREE.Object3D;
  /** Its three marks: x, y, z, yaw (radians), the alley's, the next street's, then Harlow's behind her. */
  private readonly figMarks = new Float64Array(12);
  /** The figure's meshes and the scare library's draw override on them (parked while it is in the street). */
  private figMeshes: THREE.Mesh[] = [];
  private figHooks: { before: THREE.Mesh['onBeforeRender']; after: THREE.Mesh['onAfterRender']; order: number }[] = [];
  /** The figure is the door glass's now (the scare library shows and poses it; the street cull leaves it alone). */
  private glassMode = false;
  /** He stands at her door for real (Jump 1), not in its glass. */
  private atDoor = false;
  private figCol!: BoxCollider;
  private readonly figPos = new THREE.Vector3();
  private threat!: ThreatPresence;
  /** Which figure stands: 0 none, 1 the alley, 2 the next street, 3 the alley's mouth (the look-back), 4 behind her (the follower). */
  figAt = 0;
  /** The look-back on Harlow (figure_harlow): 0 not yet, 1 standing (unseen), 2 she has seen it, 3 done. */
  harlowStage = 0;
  private harlowSeenT = 0;
  private harlowMin = 6;
  private harlowMax = 24;
  private harlowHold = 0.5;
  /** The next street's figure goes only once she is this far up her own street from it (m), unseen. */
  private nextGoneFar = 16;
  private alleyArmed = false;
  private alleyGone = false;
  private nextArmed = false;
  private nextPassed = false;
  private nextGone = false;
  private seenT = 0;
  /** The man behind her (figAt 4). */
  follower!: Follower;
  private followT = 0;
  private followSeenT = 0;
  private alleyLight: THREE.PointLight | null = null;
  private readonly alleyLightHome = new THREE.Vector3();
  private alleyLightI = 0;
  private readonly alleyLightC = new THREE.Color();
  private alleyLightD = 0;
  private alleyLightLent = false;
  /** The picture's exposure as the scene found it (the follower's dark is a share of it). */
  private exposure0 = 1;
  private lit = true;
  /** The street's small wrong things (curfew/streetHaunts.ts). */
  haunts!: StreetHaunts;
  private hushT = -1;
  /** She has seen the alley figure (debug, smoke). */
  sawFigure = false;

  // beats
  private t = 0;
  private phase: Phase = 'walk';
  /** Scene time the sirens started (-1 = not yet). */
  sirensAt = -1;
  private suitOnAt = -1;
  private callAt = -1;
  /** The suit has switched itself on (debug, smoke). */
  suitOn = false;
  /** Peter's call has been started (debug, smoke). */
  callStarted = false;
  private sirens: { h: AudioHandle | null; vol: number }[] = [];
  /** The street's beds the figure's nearness ducks (rain, wind, the tubes), with their own levels. */
  private beds: { h: AudioHandle; vol: number }[] = [];
  /** The beds' duck now (linear, 1 none) as last sent, and the tuning that shapes it. */
  bedDuck = 1;
  private duckDb = -9;
  private duckFrom = 8;
  private duckTo = 2;
  /** Peter rang out unanswered this many times (debug, smoke). */
  callMissed = 0;
  /** His rings missed in her own street (stoopCall: two, a silence, one last ring, then REDIAL is hers). */
  stoopMisses = 0;
  /** She has turned into her own street (trigger 1_3_her_street): the next street's figure goes once unseen. */
  private inHerStreet = false;
  private traffic: AudioHandle | null = null;
  private trafficVol = 0;
  /** The door beat's look (yaw, s): a scripted turn. */
  private turnFrom = 0;
  private turnTo = 0;
  private turnT = -1;
  /** Her feet eased with the turn (x, z from / to; NaN: they stay): her lean in to the door's glass. */
  private readonly moveFrom = new THREE.Vector2();
  private readonly moveTo = new THREE.Vector2(Number.NaN, Number.NaN);
  private turnDur = 0.3;
  /** Pitch tween with the turn (NaN: the pitch is left alone). */
  private pitchFrom = 0;
  private pitchTo = Number.NaN;
  /**
   * The door beat keeps her eyes on the glass (FEEL p4r5 #1): from the first press of the prompt
   * (on the stoop's steps or the landing) to the whip round, the turn's target is re-aimed every
   * frame from her live eye, which rises as the lean carries her up onto the landing (and through
   * the step-up's smoothing), so the glass and the figure in it are framed wherever she pressed.
   */
  private aimGlass = false;
  /** The glass's centre the beat aims at (world). */
  private readonly aimPoint = new THREE.Vector3();
  /** The live aim (radians), written by aimAt (no allocation). */
  private aimYaw = 0;
  private aimPitch = 0;
  /** scenes.json 1_3 tuning glassLean, kept for the per-frame aim. */
  private glassLeanM = 0.55;
  /** The scene the door asked for (debug, smoke). */
  exitRequested: string | null = null;
  /** The figure was in the glass (debug, smoke). */
  glassShown = false;

  private readonly tune: Record<string, number> = {};
  /** Her door's glass (scenes.json scareTargets 1_3_door_glass), and the way it faces (the street, west). */
  private doorTarget: { center: THREE.Vector3; normal: THREE.Vector3; width: number; height: number } | null = null;
  private readonly doorNormal = new THREE.Vector3(-1, 0, 0);
  /**
   * Her stoop's south railing (FEEL p4r4 #9): the newel at its street end (mark `stoop_newel_s`), the
   * railing's run back to the facade (`stoopRailLength` m, +x), how far south of it a press counts
   * (`stoopAssistReach` m) and how fast she is eased along it to the newel (`stoopAssist` m/s).
   */
  private readonly stoopNewel = new THREE.Vector3();
  private stoopRail = { len: 1.9, reach: 0.5, speed: 0.9 };
  /** Tuning read every frame, kept in fields (load). */
  private skyNight = 0.45;
  private seenRange = 26;
  private seenHold = 0.45;
  /** Seconds the call has waited at her alley line with its gate shut (-1: not waiting). */
  private alleyLineWait = -1;
  private alleyLineFallback = 30;
  /** Game seconds of play since she passed the alley's trigger (-1: not yet): the fallback's second clock. */
  private alleyPassedClock = -1;
  private alleyPassedFallback = 9;
  /** Peter's call's line ids in order (dialogue.json 1_3_call), for the resume point saved in flag CALL_LINE_FLAG. */
  private callLines: string[] = [];
  /** A restore resumes the call from this line (null: from the start). */
  private callFrom: string | null = null;
  /** Seconds since she turned onto Cutler (-1: not yet), and whether its false shift has come (updateCutlerShift). */
  private cutlerT = -1;
  private cutlerShifted = false;
  /** The door's held hint is up for this approach (re-armed once she steps back `doorHintAway` m). */
  private doorHintUp = false;
  private readonly doorAt = new THREE.Vector3();

  constructor(ctx: GameContext) {
    super('1_3', ctx);
  }

  private tv(key: string, fallback: number): number {
    return (this.tune[key] ??= this.tuningValue(key, fallback));
  }

  /**
   * The corners of every box the eye can be in (flat x, y, z) for stripUnseen: each cull zone's
   * `stand` rects (where she can walk; else its rects) from EYE_LOW to EYE_HIGH, and the box the door glass's mirror camera can be in (the
   * eye's reflection in the upright glass: within REFLECT_NEAR of it, behind it, at the eye's heights).
   */
  private eyeCorners(zones: readonly CullZoneDef[]): number[] {
    const out: number[] = [];
    for (const z of zones) {
      for (const r of z.stand ?? z.rects) {
        for (const x of [r.minX, r.maxX]) for (const zz of [r.minZ, r.maxZ]) for (const y of [EYE_LOW, EYE_HIGH]) out.push(x, y, zz);
      }
    }
    const n = this.doorNormal;
    const g = this.mark('door_glass').pos;
    const tx = -n.z;
    const tz = n.x;
    for (const a of [-REFLECT_NEAR, REFLECT_NEAR]) {
      for (const c of [0, REFLECT_NEAR]) {
        for (const y of [EYE_LOW, EYE_HIGH]) out.push(g[0] + a * tx - c * n.x, y, g[2] + a * tz - c * n.z);
      }
    }
    return out;
  }

  async load(ctx: GameContext): Promise<void> {
    for (const [k, f] of TUNING) this.tv(k, f);
    // her door's glass (scenes.json scareTargets): the reflection scare's rectangle, the mirror's plane
    this.doorTarget = this.scareTargetDef(DOOR_TARGET).glass;
    if (this.doorTarget) this.doorNormal.copy(this.doorTarget.normal);
    this.skyNight = this.tv('skyNight', 0.45);
    this.seenRange = this.tv('seenRange', 26);
    this.seenHold = this.tv('seenHold', 0.45);
    this.harlowMin = this.tv('harlowBehindMin', 6);
    this.harlowMax = this.tv('harlowBehindMax', 24);
    this.harlowHold = this.tv('harlowSeenHold', 0.5);
    this.nextGoneFar = this.tv('nextGoneFar', 16);
    this.glassLeanM = this.tv('glassLean', 0.55);
    this.alleyLineFallback = this.tv('alleyLineFallback', 30);
    this.alleyPassedFallback = this.tv('alleyPassedFallback', 9);
    this.duckDb = this.tv('bedDuckDb', -9);
    this.duckFrom = this.tv('bedDuckFrom', 8);
    this.duckTo = this.tv('bedDuckTo', 2);
    this.glassLevel = this.tv('glassLevel', 0.8);
    this.rimPeak = this.tv('glassRim', 24);
    this.rimReach = this.tv('glassRimReach', 2.2);
    this.callLines = (ctx.data.dialogue.sequences[CALL_ID]?.lines ?? []).map((l) => l.id);
    const lights = this.addLights(this.def.lights, { only: ['sky', 'alley', 'stoop'] });
    this.alleyLight = (lights.get('alley') as THREE.PointLight) ?? null;
    if (this.alleyLight) {
      this.alleyLightHome.copy(this.alleyLight.position);
      this.alleyLightI = this.alleyLight.intensity;
      this.alleyLightC.copy(this.alleyLight.color);
      this.alleyLightD = this.alleyLight.distance;
    }
    this.sky = (lights.get('sky') as THREE.HemisphereLight) ?? null;
    this.skyBase = this.sky?.intensity ?? 0;
    this.scene.traverse((o) => {
      if ((o as THREE.AmbientLight).isAmbientLight) this.ambient = o as THREE.AmbientLight;
    });
    this.ambientBase = this.ambient?.intensity ?? 0;

    const set = ctx.data.sets?.sets.curfew_route;
    const fogFar = this.def.environment?.fog?.far ?? 32;
    const zones: ViewZone[] = (set?.cull?.zones ?? []).map((z) => ({ id: z.id, rects: z.rects.map((r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ })) }));
    const portals: ViewPortal[] = (set?.cull?.portals ?? []).map((p) => ({ a: p.a, b: p.b, z: p.z, x1: p.x1, x2: p.x2 }));
    this.culler = new ViewCuller(zones, portals, fogFar);

    this.signMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffd2a0', noSnap: true }));
    this.signMat.emissiveIntensity = SIGN_GLOW;
    this.lensMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb25a', noSnap: true }));
    this.lensMat.emissiveIntensity = LENS_GLOW;
    this.gutterMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb25a', noSnap: true }));
    this.gutterMat.emissiveIntensity = LENS_GLOW;
    // a dead lamp's lens: grimy glass, nothing behind it
    const deadLensMat = this.own(createPS1Material({ color: '#2c2a26', noSnap: true }));
    this.mirror = new DoorReflection(MIRROR_W, MIRROR_H);
    const glassMat = this.own(this.mirror.material);
    const signLight = (this.def.lights ?? []).filter((l) => l.id === 'sign');
    const emit = (p: SetPlacement) =>
      p.emit === 'sign' ? this.signMat
        : p.emit === 'lamp' ? this.lensMat
          : p.emit === 'lamp_gutter' ? this.gutterMat
            : p.emit === 'lamp_dead' ? deadLensMat
              : p.emit === 'glass' ? glassMat
                : undefined;

    // the route, one batch set per culling cell of pivots
    const rows = this.setPlacements('curfew_route');
    const cell = set?.cullCell ?? 6;
    const cells = new Map<string, Set<number>>();
    for (let i = 0; i < rows.length; i++) {
      if (!curfewKeep(rows[i])) continue;
      const key = cellOf(rows[i].pos[0], rows[i].pos[2], cell);
      let list = cells.get(key);
      if (!list) cells.set(key, (list = new Set()));
      list.add(i);
    }
    const lenses: THREE.Mesh[] = [];
    let glass: PropParts | null = null;
    for (const list of cells.values()) {
      this.placeSet('curfew_route', {
        filter: (_p, i) => list.has(i),
        emit,
        each: (p, parts) => {
          if (p.emit === 'lamp') lenses.push(...parts.emits);
          if (p.name === 'leah_door_glass') glass = parts;
          if (!p.name) return;
          // the site fence across the alley: the figure is seen and heard through the wire
          if (p.name.startsWith('alley_fence')) for (const c of parts.colliders) c.seeThrough = true;
          for (const def of signLight) {
            const sep = def.socket ? def.socket.indexOf(':') : -1;
            if (sep < 0 || def.socket!.slice(0, sep) !== p.name) continue;
            const s = parts.sockets.get(def.socket!.slice(sep + 1));
            const got = this.addLights([def], { socket: () => s });
            // the lightbox's light doubles as the rim in the door glass (updateRim): four lights
            this.glassRim = (got.get('sign') as THREE.PointLight | undefined) ?? this.glassRim;
          }
        },
      });
      for (const mesh of this.flushProps()) {
        mesh.geometry.computeBoundingBox();
        _box.copy(mesh.geometry.boundingBox!);
        this.batches.push({ mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y });
      }
    }
    // faces nobody can see go: party walls and sides pressed into a neighbour (stripHidden), then
    // faces turned away from everywhere the eye can be (stripUnseen: the cull zones, the street
    // she walks, from a crouch to the top of her stoop, and the door glass's mirror camera)
    const volumes = buildingVolumes(this.collision.boxes);
    const eyes = this.eyeCorners(set?.cull?.zones ?? []);
    const stand = (set?.cull?.zones ?? []).flatMap((z) => z.stand ?? z.rects);
    const within = (x: number, z: number): boolean => {
      for (let i = 0; i < stand.length; i++) {
        const r = stand[i];
        if (Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ)) <= fogFar) return true;
      }
      return false;
    };
    for (const b of this.batches) {
      const before = b.mesh.geometry.getAttribute('position').count / 3;
      let geo = stripHidden(b.mesh.geometry, volumes);
      if (!b.mesh.name.endsWith(':cut')) {
        const seen = stripUnseen(geo, eyes);
        if (seen !== geo && geo !== b.mesh.geometry) geo.dispose();
        geo = seen;
      }
      // and what lies wholly past the fog from everywhere she can stand (stripBeyond): it draws as flat fog
      const near = stripBeyond(geo, within);
      if (near !== geo && geo !== b.mesh.geometry) geo.dispose();
      geo = near;
      if (geo !== b.mesh.geometry) {
        b.mesh.geometry.dispose();
        b.mesh.geometry = geo;
      }
      this.stripped += before - geo.getAttribute('position').count / 3;
    }
    // the lived-in layer (sets.json curfew_life, blocks/cityLife.ts) by night: what fits the graph budget (nightLife)
    this.life = new CityLife({ night: true, own: (m) => this.own(m) });
    const lifeSet = ctx.data.sets?.sets.curfew_life;
    for (const list of lifeCells(this.setPlacements('curfew_life'), lifeSet?.cullCell ?? 12, nightLife)) {
      this.placeSet('curfew_life', { filter: (_p, i) => list.has(i), emit: this.life.emit, each: this.life.take });
      for (const mesh of this.flushProps()) {
        if (mesh.name.endsWith(':cut')) mesh.castShadow = false;   // the cards throw no shadow
        // the layer's own unseen faces go too (a board's back and edges, an awning's top)
        if (!mesh.name.endsWith(':cut')) {
          const seen = stripBeyond(stripUnseen(mesh.geometry, eyes), within);
          if (seen !== mesh.geometry) {
            mesh.geometry.dispose();
            mesh.geometry = seen;
          }
        }
        mesh.geometry.computeBoundingBox();
        _box.copy(mesh.geometry.boundingBox!);
        this.batches.push({ mesh, minX: _box.min.x, maxX: _box.max.x, minZ: _box.min.z, maxZ: _box.max.z, minY: _box.min.y, maxY: _box.max.y });
      }
    }
    this.life.finish(this.scene, lifeSet?.glows ?? [], (m, geo) => this.ownGeometry(m, geo), (id) => ctx.assets.getTexture(id));
    this.batchRec = new Float64Array(this.batches.length * CULL_STRIDE);
    for (let i = 0; i < this.batches.length; i++) {
      const b = this.batches[i];
      this.culler.writeRecord(this.batchRec, i * CULL_STRIDE, b, b.minY, b.maxY);
    }
    // the cells that share a material are drawn with one multi-draw call (the picture is the same)
    this.cells = new CellDraw(this.scene, this.batches.map((b) => b.mesh), ctx.renderer.multiDraw);

    // the lamp lenses: one mesh (25 lamps, one draw call)
    if (lenses.length) {
      const geos = lenses.map((m) => m.geometry);
      const merged = mergeGeometries(geos, false);
      if (merged) {
        for (const m of lenses) {
          this.scene.remove(m);
          m.geometry.dispose();
        }
        const lens = new THREE.Mesh(merged, this.lensMat);
        this.ownGeometry(lens, merged);
        lens.name = 'lamp_lenses';
        lens.matrixAutoUpdate = false;
        this.scene.add(lens);
      }
    }

    // the door's glass: the planar reflection
    const g = glass as PropParts | null;
    const gm = g?.emits[0];
    if (gm && this.mirror) {
      const centre = g!.sockets.get('Glass') ?? new THREE.Vector3(...this.mark('door_glass').pos);
      this.mirror.attach(gm, centre, this.doorNormal);
    }

    // night light on the wet street and in the windows (sets.json curfew_route glows, variant night)
    this.glows = buildGlowMeshes(this.scene, set?.glows ?? [], 'night', (m) => this.own(m), (m, geo) => this.ownGeometry(m, geo), (id) => ctx.assets.getTexture(id));
    this.alleyWash = this.glows.get('alley_wash') ?? null;
    this.rain = new Rain(this.tv('rainOpacity', 0.2));
    this.own(this.rain.material);
    this.ownGeometry(this.rain.mesh, this.rain.geometry);
    this.scene.add(this.rain.mesh);

    // the route path: her progress along it eases dusk into night
    const pts = this.def.paths?.route?.points ?? [];
    this.routeX = Float64Array.from(pts.map((p) => p[0]));
    this.routeZ = Float64Array.from(pts.map((p) => p[2]));
    this.routeCum = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i++) this.routeCum[i] = this.routeCum[i - 1] + Math.hypot(this.routeX[i] - this.routeX[i - 1], this.routeZ[i] - this.routeZ[i - 1]);

    // the figures: no idle, ever; one presence (the alley's, then the next street's)
    const fa = this.mark('figure_alley');
    const fn = this.mark('figure_next');
    const fh = this.mark('figure_harlow');
    this.figure = this.addModel('model.figure', fa.pos, fa.yaw);
    this.figure.name = 'figure';
    // its own glow materials now (the warm-up compiles them; the door's glass lights it fully)
    setFigureGlow(this.figure, 0);
    this.figMarks.set([fa.pos[0], fa.pos[1], fa.pos[2], THREE.MathUtils.degToRad(fa.yaw), fn.pos[0], fn.pos[1], fn.pos[2], THREE.MathUtils.degToRad(fn.yaw), fh.pos[0], fh.pos[1], fh.pos[2], THREE.MathUtils.degToRad(fh.yaw)]);
    // the same model is the figure in her door's glass at the end (the scare library poses it, masked to the glass)
    this.figure.visible = false;
    this.figure.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.figScreens.push(this.liveScreen(m, undefined, FIG_SCREEN_GAIN, FIG_SCREEN_TINT));
    });
    this.figure.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) this.figMeshes.push(o as THREE.Mesh);
    });
    this.figCol = this.collision.addBox({ min: new THREE.Vector3(0, -60, 0), max: new THREE.Vector3(0, -59, 0), name: 'figure_still' });
    this.threat = new ThreatPresence({
      owner: THREAT_OWNER, pos: this.figPos, collision: this.collision, gain: this.tv('figureGain', 1.15),
      pitch: { base: this.tv('figurePitch', 0.93), rise: 0.03 },
      // passing it at arm's length: a still figure's static close by, not the generic roar (FEEL p4r3 #8)
      onNear: (c) => void c.audio.caption('sfx.1_3.figure_near'),
    });

    const gate = this.mark('follow_gate').pos;
    const stoop = this.mark('follow_stoop').pos;
    this.follower = new Follower(this.figure, this.figCol, this.collision, {
      far: this.tv('followFar', 11), min: this.tv('followMin', 1.25), close: this.tv('followClose', 38), callGap: this.tv('followCallGap', 6),
      giveBack: this.tv('followGive', 0.45), giveMax: this.tv('followGiveMax', 4), stare: this.tv('followStare', 5), darkStep: this.tv('followDarkStep', 2.4), grace: 0.25,
      speed: this.tv('followSpeed', 3.4), catchUp: this.tv('followCatchUp', 5.6), lagFar: this.tv('followLag', 16),
      quietAt: this.tv('followQuietAt', 1.95), stepVolume: this.tv('followStepVolume', 0.85),
      keep: [{ x: gate[0], z: gate[2], r: this.tv('followGateRadius', 2) }, { x: stoop[0], z: stoop[2], r: this.tv('followStoopRadius', 1.6) }],
    });

    // Leah, for her own reflection (drawn in the glass only)
    this.leahBody = this.addModel('model.leah', [0, 0.15, 0], 0);
    this.leahBody.name = 'leah_body';
    this.leahBody.visible = false;
    this.leahBody.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.name === 'screen_front' || m.name === 'screen_back') {
        this.leahScreens.push(this.liveScreen(m, undefined, LEAH_SCREEN_OFF, LEAH_SCREEN_TINT));
        return;
      }
      // night glass: her reflection faint and cold (the scene's own copies, never the cache's)
      const tint = (src: THREE.Material) => {
        const c = this.own(clonePS1(src as THREE.MeshLambertMaterial));
        c.color.multiply(LEAH_REFLECT_TINT);
        if (c.emissive) c.emissive.multiply(LEAH_REFLECT_TINT);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(tint) : tint(m.material);
    });
    this.playIdle(this.leahBody);
    this.mirror?.extras.push(this.leahBody);
    this.leahScaleX = this.leahBody.scale.x;
    this.leahOccluder = new ReflectionOccluder(this.leahBody, LEAH_OCCLUDER_DIM);

    // the haunts' pictures, the set outside the video shop (dead unless its haunt is drawn)
    const tvm = this.mark('haunt_tv');
    const tv = this.addModel('model.apt.tv', tvm.pos, tvm.yaw);
    tv.name = 'haunt_tv';
    tv.scale.setScalar(TV_SCALE);
    tv.updateMatrixWorld(true);
    let tvGlass: THREE.Mesh | null = null;
    tv.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.name === 'emit_screen') tvGlass = o as THREE.Mesh;
    });
    this.collision.addBox({ min: new THREE.Vector3(tvm.pos[0] - 0.42, tvm.pos[1], tvm.pos[2] - 0.3), max: new THREE.Vector3(tvm.pos[0] + 0.42, tvm.pos[1] + 0.46 * TV_SCALE, tvm.pos[2] + 0.3), name: 'haunt_tv' });
    this.haunts = new StreetHaunts({
      scene: this.scene, glows: this.def.glows ?? [], windows: this.glows,
      own: (m) => this.own(m), ownGeometry: (m, geo) => this.ownGeometry(m, geo), texture: (id) => ctx.assets.getTexture(id),
      glass: tvGlass, tvAt: new THREE.Vector3(tvm.pos[0], tvm.pos[1] + 0.28 * TV_SCALE, tvm.pos[2]),
      carAt: new THREE.Vector3(...this.mark('haunt_car').pos), facadeAt: new THREE.Vector3(...this.mark('haunt_facade').pos),
      body: this.leahBody, lead: this.tv('paceLead', 13), hushSeconds: this.tv('hushSeconds', 2.6),
    });

    // people's cull records: the three street figures on their marks, and the follower
    this.peopleRec = new Float64Array(4 * CULL_STRIDE);
    const pf = this.culler.far - PEOPLE_FOG_MARGIN;
    personRecord(this.peopleRec, 0, fa.pos[0], fa.pos[2], 0.4, fa.pos[1], pf);
    personRecord(this.peopleRec, CULL_STRIDE, fn.pos[0], fn.pos[2], 0.4, fn.pos[1], pf);
    personRecord(this.peopleRec, 2 * CULL_STRIDE, fh.pos[0], fh.pos[2], 0.4, fh.pos[1], pf);
  }

  /** The route's baked night light (sets.json curfew_route `bake.night`): lamp pools, Okoye's window, the stoop, the alley's bulb. */
  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    return bakeEmitters((this.bakeList ??= this.setBake('curfew_route', 'night')), x, y, z, nx, ny, nz, out);
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.phase = 'walk';
    this.stoopNewel.set(...this.mark('stoop_newel_s').pos);
    this.stoopRail.len = this.tv('stoopRailLength', 1.9);
    this.stoopRail.reach = this.tv('stoopAssistReach', 0.5);
    this.stoopRail.speed = this.tv('stoopAssist', 0.9);
    this.progress = 0;
    this.sirensAt = this.suitOnAt = this.callAt = -1;
    this.callFrom = null;
    this.callMissed = 0;
    this.stoopMisses = 0;
    this.inHerStreet = false;
    this.doorHintUp = false;
    this.cutlerT = -1;
    this.cutlerShifted = false;
    this.alleyLineWait = this.alleyPassedClock = -1;
    {
      const door = this.def.interactables?.find((i) => i.id === '1_3_door');
      const off = door?.offset ?? [0, 0, 0];
      const m = this.mark('door_glass').pos;
      this.doorAt.set(m[0] + off[0], m[1] + off[1], m[2] + off[2]);
    }
    this.bedDuck = 1;
    ctx.flags.set(ON_CALL_FLAG, false);
    this.suitOn = this.callStarted = this.glassShown = false;
    this.sirens = [];
    this.turnT = -1;
    this.exitRequested = null;
    this.figAt = 0;
    this.alleyArmed = this.alleyGone = this.nextArmed = this.nextPassed = this.nextGone = this.sawFigure = false;
    this.seenT = 0;
    this.harlowStage = 0;
    this.harlowSeenT = 0;
    this.winDone = 0;
    this.figure.visible = false;
    this.hideFigureCollider();
    this.glassMode = this.atDoor = false;
    this.follower.reset();
    this.followT = this.followSeenT = 0;
    this.exposure0 = ctx.renderer.exposure;
    this.lit = true;
    this.hushT = -1;
    // Jump 1's glass for the scare library (scenes.json scareTargets: its centre a hair in front of
    // the reflection, so the mask quad never fights it); the figure model is the live part
    ctx.scares.target(DOOR_TURN, {
      onHit: () => {
        ctx.audio.bodyFoley('gasp');
        ctx.player.fovRate = 22;
        ctx.player.fovTarget = ctx.player.camera.fov - this.tv('glassPunchFov', 9);
      },
    });
    if (this.doorTarget) ctx.scares.target(DOOR_TARGET, { glass: this.doorTarget, figure: this.figure });
    this.parkGlassOverride();
    for (const m of this.leahScreens) this.screenGain(m, LEAH_SCREEN_OFF);
    _fogDusk.set(this.def.environment?.fog.color ?? '#232e3c');
    _bgDusk.set(this.def.environment?.background ?? '#232e3c');
    _fogNight.copy(_fogDusk).multiplyScalar(this.tv('nightDim', 0.5));
    _fogNight.b = Math.min(1, _fogNight.b * 1.12);

    // the curfew windows go dark at random times after the sirens (seeded, sorted)
    const win = this.glows.get('windows_curfew');
    const n = win ? win.level.length : 0;
    this.winOut = new Float64Array(n);
    const a = this.tv('windowsOutFrom', 2);
    const b = this.tv('windowsOutTo', 26);
    let s = 1313;
    for (let i = 0; i < n; i++) {
      s = (s * 16807) % 2147483647;
      this.winOut[i] = a + (b - a) * Math.pow((s % 10000) / 10000, 0.8);
      if (win) setGlowQuad(win, i, 1);
    }
    this.winOut.sort();
    // the night's haunts (three of the pool), the same three on a restore
    this.haunts.enter(ctx.haunts.draw(HAUNT_POOL));
    this.on('player:footstep', () => this.follower.hers());

    // the beds: drizzle, a breath of wind, traffic far off (gone at curfew)
    const rainVol = this.tv('rainVolume', 0.15);
    const windVol = this.tv('windVolume', 0.08);
    this.beds = [
      { h: this.loop('amb.rain.distant', { volume: rainVol, noCaption: true, fadeIn: 2.5, offset: Math.random() * 8 }, 0.6), vol: rainVol },
      { h: this.loop('amb.street.wind', { volume: windVol, noCaption: true, fadeIn: 3, offset: Math.random() * 6 }, 0.6), vol: windVol },
    ];
    this.trafficVol = this.tv('trafficVolume', 0.07);
    this.traffic = this.loop('amb.street.traffic', { volume: this.trafficVol, noCaption: true, fadeIn: 3, offset: Math.random() * 10 }, 0.6);
    for (const id of ['okoye_tube', 'alley_bulb', 'checkpoint_works']) this.beds.push({ h: this.playSound(id, { noCaption: true, offset: Math.random() * 4 }, 0.6), vol: this.soundAt(id).volume ?? 1 });
    this.gutterVolume = this.soundAt('gutter_lamp').volume ?? 0;
    this.gutterSound = this.playSound('gutter_lamp', { noCaption: true, offset: Math.random() * 4 }, 0.6);
    this.gutterLevel = this.gutterSoundLevel = 1;
    this.threat.start(ctx);

    const entry = ctx.scenes.entry;
    const spawn = spawnId ?? 'default';
    if (!entry?.restored && !entry?.backdrop && spawn === 'default') this.playSound('okoye_door');
    // a walk from the start: the call is yet to come (a flag left from an earlier visit says nothing)
    if (spawn === 'default') {
      ctx.flags.set(LATE_FLAG, false);
      ctx.flags.set(HOME_FLAG, false);
      ctx.flags.set(CALL_LINE_FLAG, -1);
    }
    // a checkpoint on Cutler: curfew has begun, the suit is on (already: no power-on), the alley is behind her
    if (spawn === 'cutler' || spawn === 'stoop') {
      this.startSirens(ctx, true);
      this.switchSuitOn(ctx, true);
      this.alleyArmed = this.alleyGone = true;
      this.harlowStage = 3;
      // what she saw comes from the save; past the alley's trigger she has passed it (as that trigger marks)
      this.sawFigure = ctx.flags.get(SAW_FLAG) === true;
      if (!this.sawFigure) this.markSeen(ctx, false);
      // Peter's call, if the save cut it short (flag CALL_LINE_FLAG: the line she was hearing): he
      // rings again a beat after the fade-in, so no part of it is lost
      const at = ctx.flags.get(CALL_LINE_FLAG);
      // a save made on the call's last lines (FEEL p4r7 #4: CONTINUE rang again just for "Keep
      // walking, Lee Lee."): the call counts as heard; within `callDoneWithin` lines of its end.
      // Otherwise he rings again and the call opens on his first line; past her alley line it
      // plays as a late call (FEEL p4r10 #1: no reply ever comes back without its question)
      const r = callResume(this.callLines, typeof at === 'number' ? at : -1, this.tv('callDoneWithin', 2), '1_3_080_leah');
      if (r.done) ctx.flags.set(CALL_DONE_FLAG, true);
      if (ctx.flags.get(CALL_DONE_FLAG) !== true) {
        this.callFrom = r.from;
        if (r.late) ctx.flags.set(LATE_FLAG, true);
        if (r.alleyOpen) ctx.flags.set(ALLEY_LINE_FLAG, true);
        this.callAt = this.tv('callResumeAfter', 2.5);
      }
      this.nextArmed = spawn === 'cutler';
      this.nextGone = this.inHerStreet = spawn === 'stoop';
      for (let i = 0; i < this.winOut.length; i++) this.winOut[i] = 0;
    }

    // how far into Peter's call she is (saved with a checkpoint: a restore resumes it there)
    this.on('dialogue:line', ({ id }) => {
      const i = this.callLines.indexOf(id);
      if (i < 0) return;
      // a late call's first line in her street: it plays whole but for "Four blocks" (HOME_FLAG)
      // (a call resumed after a restore keeps its saved path: CALL_LINE_FLAG is still the saved line)
      const before = ctx.flags.get(CALL_LINE_FLAG);
      if (i === 0 && this.inHerStreet && ctx.flags.get(LATE_FLAG) === true && ctx.flags.get(ON_CALL_FLAG) !== true && !(typeof before === 'number' && before >= 0)) ctx.flags.set(HOME_FLAG, true);
      ctx.flags.set(CALL_LINE_FLAG, i);
      // connected: her door waits for the call (it is short; Jump 1 never lands on his voice)
      ctx.flags.set(ON_CALL_FLAG, true);
      // answered at her stoop: the way home (her door) is the objective again
      const home = this.def.objective;
      if (ctx.objectives.current === ANSWER_OBJECTIVE && home) ctx.objectives.set(home);
    });
    this.on('dialogue:sequenceEnd', ({ id }) => {
      if (id === CALL_ID) {
        ctx.flags.set(ON_CALL_FLAG, false);
        this.alleyLineWait = -1;
      }
    });
    this.on('dialogue:lineEnd', ({ id }) => {
      // the call reaches her alley line: it waits for her eyes (alleyLineGate)
      if (id === BEFORE_ALLEY_LINE && ctx.flags.get(ALLEY_LINE_FLAG) !== true) this.alleyLineWait = 0;
    });

    this.on('custom', ({ event }) => {
      if (event === '1_3.sirens') this.startSirens(ctx, false);
      else if (event === '1_3.figure_arm') this.alleyArmed = true;
      else if (event === '1_3.alley_passed') {
        this.markSeen(ctx, false);
        if (this.alleyPassedClock < 0) this.alleyPassedClock = 0;
      }
      else if (event === '1_3.cutler') {
        this.nextArmed = true;
        if (this.cutlerT < 0) this.cutlerT = 0;
        this.markLate(ctx);
      } else if (event === '1_3.next_passed') this.nextPassed = true;
      else if (event === '1_3.her_street') {
        this.nextPassed = this.inHerStreet = true;
        this.markLate(ctx);
      }
      else if (event === '1_3.call_missed') this.callWasMissed(ctx);
      else if (event === '1_3.door') void this.doorBeat(ctx);
      else if (event === '1_3.far_door') void this.farDoor();
    });
  }

  // ---------------------------------------------------------------- beats

  /**
   * The quiet stretch on Harlow after the call: a street door slams once, far off behind the east
   * blocks (scenes.json sounds far_door, `farDoorDelay` s after trigger 1_3_far_door). Only while
   * she is still walking.
   */
  private async farDoor(): Promise<void> {
    if (!(await this.wait(this.tv('farDoorDelay', 1.5)))) return;
    if (this.phase === 'walk') this.playSound('far_door');
  }

  private startSirens(ctx: GameContext, quiet: boolean): void {
    if (this.sirensAt >= 0) return;
    this.sirensAt = this.t;
    const rise = quiet ? 1 : this.tv('sirenRise', 5);
    for (const id of ['siren_west', 'siren_north', 'siren_south']) {
      const def = this.soundAt(id);
      this.sirens.push({ h: this.playSound(id, { noCaption: true, fadeIn: rise, offset: Math.random() * 9 }, 1.2), vol: def.volume ?? 0.2 });
    }
    if (!quiet) {
      ctx.audio.caption('sfx.1_3.sirens');
      this.suitOnAt = this.t + this.tv('suitAfterSirens', 2.8);
    }
    // curfew: the traffic goes
    this.traffic?.setVolume(0, quiet ? 0.5 : 6);
  }

  /** Her suit switches itself on: the overlay's first appearance. */
  private switchSuitOn(ctx: GameContext, quiet: boolean): void {
    if (this.suitOn) return;
    this.suitOn = true;
    for (const m of this.leahScreens) this.screenGain(m, LEAH_SCREEN_ON);
    // the overlay's first appearance: it switches itself on (two false starts, the tube opening,
    // its hum; SuitOverlay captions it); a checkpoint on Cutler finds it already on (instant: silent, full power)
    if (quiet) ctx.suit.switchOn({ instant: true });
    else ctx.suit.switchOn({ auto: true });
    if (!quiet) this.callAt = this.t + this.tv('callAfterSuit', 4.5);
  }

  /**
   * Peter's call rang out (dialogue.json 1_3_call `onMissed`): the panel reads MISSED (Phone
   * redials) and the objective stays the way home (he is the one calling: FEEL p4r7 #2). He rings
   * again `callRingAgain` s later, at most `callRingsMax` times on the walk; after that his last
   * ring waits for her own street (stoopCall), where it holds her door until it is answered, so
   * the call is never skipped and never nags.
   */
  private callWasMissed(_ctx: GameContext): void {
    this.callMissed++;
    if (this.phase !== 'walk') return;
    if (this.inHerStreet) {
      this.stoopMisses++; // at her stoop: stoopCall rings again (or leaves REDIAL to her)
      return;
    }
    if (this.callMissed <= this.tv('callRingsMax', 2)) this.callAt = this.t + this.tv('callRingAgain', 15);
  }

  /**
   * Peter's call not yet connected when she crosses onto Cutler or into her street: it is late
   * (LATE_FLAG; the call skips its middle). Her alley line's gate opens with it (she has long
   * passed the alley; the call has no line before it left to wait on).
   */
  private markLate(ctx: GameContext): void {
    if (ctx.flags.get(CALL_DONE_FLAG) === true || ctx.flags.get(ON_CALL_FLAG) === true) return;
    const at = ctx.flags.get(CALL_LINE_FLAG);
    if (typeof at === 'number' && at >= 0) return;
    ctx.flags.set(LATE_FLAG, true);
    ctx.flags.set(ALLEY_LINE_FLAG, true);
  }

  /**
   * In her own street with the call not heard: "Answer the phone" (once), and if nothing rings he
   * rings once more (`callStoopAfter` s; again `callStoopRingAgain` s after a miss there). After
   * `callStoopRings` - 1 misses there a real silence (`callStoopSilence` s), then one last ring; once
   * that rings out too he rings no more (FEEL p4r8 #6: no endless loop): the objective stays, the
   * panel's MISSED / REDIAL is hers, and at the door a hint says to call him back (doorHeldHint).
   * Her door waits for the call (scenes.json 1_3_door `if`: 1_3_call_done), so its lines land
   * before Jump 1. Per frame, allocation-free.
   */
  private stoopCall(ctx: GameContext): void {
    if (!this.inHerStreet || this.phase !== 'walk' || ctx.state !== 'playing') return;
    if (ctx.flags.get(CALL_DONE_FLAG) === true || ctx.flags.get(ON_CALL_FLAG) === true) return;
    if (ctx.objectives.current !== ANSWER_OBJECTIVE) ctx.objectives.set(ANSWER_OBJECTIVE);
    if (this.callAt >= 0) return;
    const d = ctx.dialogue;
    const rings = d.currentOn('phone') === CALL_ID && !d.missed;
    if (rings || this.stoopRingsDone()) return;
    const last = this.stoopMisses === this.tv('callStoopRings', 3) - 1;
    this.callAt = this.t + (last ? this.tv('callStoopSilence', 22) : d.missed ? this.tv('callStoopRingAgain', 5) : this.tv('callStoopAfter', 1.2));
  }

  /** His last ring at her stoop rang out: he rings no more; REDIAL is hers (stoopCall). */
  stoopRingsDone(): boolean {
    return this.stoopMisses >= this.tv('callStoopRings', 3);
  }

  /**
   * At her door while Peter is still talking: the key is not offered (Jump 1 never lands on his
   * voice), and a hint says why (ui.json hints.door_call) once per approach. A ring there carries
   * its own ANSWER / REDIAL hint (DialogueSystem).
   */
  private doorHeldHint(ctx: GameContext): void {
    if (this.phase !== 'walk' || !this.inHerStreet) return;
    const d = ctx.player.position.distanceTo(this.doorAt);
    if (this.doorHintUp) {
      if (d > this.tv('doorHintAway', 3.5)) this.doorHintUp = false;
      return;
    }
    if (d > this.tv('doorHintNear', 2.2) || ctx.flags.get(CALL_DONE_FLAG) === true) return;
    const onCall = ctx.flags.get(ON_CALL_FLAG) === true;
    // his rings over and the line quiet: she calls him back (Phone redials from MISSED)
    const callBack = !onCall && this.stoopRingsDone() && ctx.dialogue.missed;
    if (!onCall && !callBack) return;
    this.doorHintUp = true;
    ctx.hud.hint(onCall ? DOOR_CALL_HINT : DOOR_CALLBACK_HINT, { again: true });
  }

  private markSeen(ctx: GameContext, looked: boolean): void {
    if (looked) this.sighted(ctx);
    if (this.sawFigure) return;
    this.sawFigure = true;
    ctx.flags.set(SAW_FLAG, true);
    if (looked) ctx.audio.caption('sfx.1_3.alley_static');
  }

  /** She has looked at a figure: her alley line may come. */
  private sighted(ctx: GameContext): void {
    if (ctx.flags.get(ALLEY_LINE_FLAG) === true) return;
    ctx.flags.set(ALLEY_LINE_FLAG, true);
    this.alleyLineWait = -1;
  }

  /**
   * The call waits at her alley line until she sees a figure (the alley's, held seenHold s:
   * updateFigure; or the next street's, in her sight now), or for `alleyLineFallback` s of play,
   * or until `alleyPassedFallback` s after she walked past the alley's mouth unseen (FEEL p4r6 #6:
   * the line lands within sight of Harlow, not a street later on Cutler).
   */
  private alleyLineGate(dt: number, ctx: GameContext, playing: boolean): void {
    if (!playing) return;
    if (this.alleyPassedClock >= 0) this.alleyPassedClock += dt;
    if (this.alleyLineWait < 0) return;
    if (ctx.flags.get(ALLEY_LINE_FLAG) === true) {
      this.alleyLineWait = -1;
      return;
    }
    if (this.figAt === 2 && this.seen(ctx, this.figPos, SEEN_FRAME, this.seenRange)) {
      this.sighted(ctx);
      return;
    }
    this.alleyLineWait += dt;
    if (this.alleyLineWait >= this.alleyLineFallback || this.alleyPassedClock >= this.alleyPassedFallback) this.sighted(ctx);
  }

  /**
   * Jump 1 at her door. The interactable's arms take has turned her to the lock and played the
   * key; the rest is this beat (input locked, game time: pause freezes it).
   */
  private async doorBeat(ctx: GameContext): Promise<void> {
    if (this.phase !== 'walk') return;
    this.phase = 'door';
    ctx.input.lock(LOCK_OWNER, { move: true, look: true });
    // an unanswered ring (or MISSED) is dropped at her door: nothing on the panel in Jump 1's frame
    // (the door waits for the call: scenes.json 1_3_door, ON_CALL_FLAG and CALL_DONE_FLAG)
    this.callAt = -1;
    if (ctx.dialogue.currentOn('phone') === CALL_ID) {
      ctx.dialogue.stop('phone');
      ctx.hud.hidePhone();
    }
    if (ctx.objectives.current === ANSWER_OBJECTIVE) ctx.objectives.clear();
    // the street figure is done (gone if it was still up: behind her, out of the glass); the model is the glass's now
    this.relight(ctx);
    if (this.figAt !== 0) this.hideFigure(ctx);
    this.alleyGone = this.nextGone = true;
    this.harlowStage = 3;
    this.figure.visible = false;
    const fr = this.mark('figure_reflection');
    this.figure.position.set(fr.pos[0], fr.pos[1], fr.pos[2]);
    this.figure.rotation.y = THREE.MathUtils.degToRad(fr.yaw);
    this.unparkGlassOverride();
    this.glassMode = true;
    ctx.player.lookLimit = null;
    // Jump 1's captions in the low band, under the pane (the figure's chest screen sits in its lower third)
    ctx.hud.setCaptionLow(true);
    // the key; her eyes come up from the lock to the glass; the suit drops to silence (the
    // silence before the scare); the sirens dip
    if (!(await this.wait(this.tv('glassBeat', 1.4) * 0.3))) return;
    {
      ctx.player.camera.getWorldPosition(_eye);
      const gc = this.aimPoint.copy(this.mirror?.glassCentre ?? _v.set(...this.mark('door_glass').pos));
      // she leans in to the glass as her eyes come up: her eye `glassLean` m from it along its
      // normal (never back), so the pane fills the view and what stands behind her reads. Pressed
      // from the steps the lean carries her up onto the landing: the aim is taken again every
      // frame from her live eye (aimGlass, update), never only from where she pressed
      const p = ctx.player.position;
      const along = (p.x - gc.x) * this.doorNormal.x + (p.z - gc.z) * this.doorNormal.z;
      const lean = Math.max(0, along - this.tv('glassLean', 0.55));
      this.aimAt(ctx, _eye);
      this.turn(ctx, this.aimYaw, this.tv('glassBeat', 1.4) * 0.35, this.aimPitch);
      this.aimGlass = true;
      this.moveFrom.set(p.x, p.z);
      this.moveTo.set(p.x - this.doorNormal.x * lean, p.z - this.doorNormal.z * lean);
    }
    if (!(await this.wait(this.tv('glassBeat', 1.4) * 0.15))) return;
    ctx.suit.drop(this.tv('glassHush', 1.5) + 0.15);
    // the key's sound is over: its caption goes with it, so nothing is up in the glass's frame
    ctx.audio.uncaption('sfx.1_3.keys');
    // her own screen in the glass goes dark with it and stays low: the only static in the glass
    // is then the one over her shoulder
    for (const m of this.leahScreens) this.screenGain(m, LEAH_SCREEN_GLASS);
    for (const s of this.sirens) s.h?.setVolume(s.vol * 0.35, 0.5);
    this.traffic?.setVolume(0, 0.3);
    // and the street with it: rain, wind, the tubes, the sirens' rest `doorHushDb` down (the bed
    // cut: her own breath and body stay), so the silence before it is felt, not a dip
    ctx.audio.setBedCut(Math.pow(10, this.tv('doorHushDb', -11) / 20), 0.4);
    // a held silence (glassHush): long enough to notice the hum has gone and look at the glass (FEEL p4r4 #7: 0.77 s was a blink)
    if (!(await this.wait(this.tv('glassHush', 1.5)))) return;

    // the figure is in the glass, right behind her
    // (scares.json 1_3_door_reflection: kind reflection, jump: the sting as it shows; it shows while
    // she looks at the glass and is gone the moment she turns away)
    void ctx.scares.play(DOOR_SCARE).then((ran) => {
      if (ran) this.glassShown = true;
    });
    // lit by its own chest screen, cold, not by the stoop's warm bulb alone; the street's sodium
    // catching its hood and shoulder (the borrowed lightbox light, updateRim), so the head reads as a shape
    setFigureGlow(this.figure, FIG_GLASS_GLOW);
    this.rimOn = true;
    this.glassShown = this.figure.visible || this.glassShown;
    // no sting: a figure down on the footway, there before she is sure of it; she holds her breath
    if (!(await this.wait(0.14))) return;
    if (!(await this.wait(this.tv('glassHold', 0.95)))) return;
    this.glassShown ||= ctx.scares.played(DOOR_SCARE);

    // she whips round: nothing. The glass is empty from this frame on (the scare ends with the
    // turn, never later: turning back she must not find it there again)
    ctx.scares.stop(DOOR_SCARE);
    this.aimGlass = false;
    this.figure.visible = false;
    setFigureGlow(this.figure, 0);
    this.rimOn = false;
    for (const m of this.figScreens) this.screenGain(m, FIG_SCREEN_GAIN);
    this.turn(ctx, ctx.player.yaw + Math.PI, this.tv('turnSeconds', 0.34));
    for (const s of this.sirens) s.h?.setVolume(s.vol, 1.2);
    ctx.audio.setBedCut(1, 1.2);
    if (!(await this.wait(this.tv('turnSeconds', 0.34) + 0.25))) return;
    ctx.audio.caption('sfx.1_3.nothing');
    // she looks down the street, a step out from the door; he is behind her now, where the door is,
    // turned to her (her look can't leave the street: LOCK_OWNER)
    {
      const p = ctx.player.position;
      const gc = this.mirror?.glassCentre ?? _v.set(...this.mark('door_glass').pos);
      const n = this.doorNormal;
      const gap = this.tv('doorTurnGap', 0.42);
      const near = gap + this.tv('doorTurnNear', 0.88);
      this.parkGlassOverride();
      const f = this.figure;
      f.scale.x = Math.abs(f.scale.x);
      f.position.set(gc.x + n.x * gap, this.mark('route_door').pos[1], gc.z + n.z * gap);
      f.rotation.set(0, Math.atan2(n.x, n.z), 0);
      f.updateMatrixWorld(true);
      this.atDoor = true;
      this.moveFrom.set(p.x, p.z);
      this.moveTo.set(gc.x + n.x * near, gc.z + n.z * near);
      this.turnFrom = this.turnTo = ctx.player.yaw;
      this.pitchFrom = ctx.player.pitch;
      this.pitchTo = -0.04;
      this.turnDur = 0.9;
      this.turnT = 0;
    }
    if (!(await this.wait(this.tv('emptyHold', 1.9)))) return;

    // back to her door: he is standing at it (Jump 1). The hit lands in the turn, not after it
    this.figure.visible = true;
    setFigureGlow(this.figure, 1);
    this.rimOn = true;
    for (const m of this.figScreens) this.screenGain(m, FIG_GLASS_GAIN);
    {
      // up at his head: he stands on the landing, she may be a step under it
      ctx.player.camera.getWorldPosition(_eye);
      const f = this.figure.position;
      const pitch = Math.atan2(f.y + DOOR_FACE_Y - _eye.y, Math.hypot(f.x - _eye.x, f.z - _eye.z));
      this.turn(ctx, ctx.player.yaw - Math.PI, this.tv('doorTurnSeconds', 0.5), pitch);
    }
    if (!(await this.wait(this.tv('doorTurnHit', 0.17)))) return;
    void ctx.scares.play(DOOR_TURN);
    if (!(await this.wait(this.tv('doorTurnHold', 0.85)))) return;
    ctx.fade.cut(1);
    ctx.objectives.clear();
    this.figure.visible = this.atDoor = this.rimOn = false;
    ctx.player.fovTarget = null;
    ctx.audio.setBedCut(0, 0.03);
    if (!(await this.wait(0.7))) return;
    // she is in, and the door is shut
    ctx.audio.setBedCut(1, 0.5);
    this.phase = 'out';
    ctx.audio.play('sfx.door.shut', { volume: 0.55 });
    for (const s of this.sirens) s.h?.setVolume(0, 1.4);
    ctx.suit.switchOff();
    if (!(await this.wait(this.tv('blackHold', 1.8)))) return;
    this.exitRequested = ctx.scenes.nextInOrder(this.id) ?? 'end';
    await this.advance({ fadeOut: 0 });
    if (this.alive) {
      // a build without the next scene keeps her here: give her back the stoop
      void ctx.fade.to(0, 0.6);
      ctx.input.unlock(LOCK_OWNER);
    }
  }

  /**
   * The look from `eye` to the glass's centre (aimPoint) into aimYaw / aimPitch, the yaw unwrapped
   * next to her current one. The horizontal reach is floored at the lean's stand-off so the pitch
   * never blows up while she is still on her way in.
   */
  private aimAt(ctx: GameContext, eye: THREE.Vector3): void {
    const gc = this.aimPoint;
    const dx = gc.x - eye.x;
    const dz = gc.z - eye.z;
    let yaw = Math.atan2(-dx, -dz);
    yaw += Math.round((ctx.player.yaw - yaw) / (Math.PI * 2)) * Math.PI * 2;
    this.aimYaw = yaw;
    const near = Math.max(this.glassLeanM, Math.hypot(dx, dz));
    this.aimPitch = Math.atan2(gc.y - eye.y, near);
  }

  private turn(ctx: GameContext, to: number, seconds: number, pitch = Number.NaN): void {
    this.turnFrom = ctx.player.yaw;
    this.turnTo = to;
    this.pitchFrom = ctx.player.pitch;
    this.pitchTo = pitch;
    this.turnDur = Math.max(0.05, seconds);
    this.turnT = 0;
    this.moveTo.set(Number.NaN, Number.NaN);
  }

  // ---------------------------------------------------------------- frame

  /**
   * Coming up her street on the footway's line, the shortest walk to her door runs into the stoop's
   * south railing (FEEL p4r4 #9): the steps face the street, their sides are railed. Pressed against
   * that railing from the south while heading north (for the door), she is eased along it toward its
   * newel, the way a hand on a rail finds its end, until she is clear to turn up the steps. The
   * railing stays solid (its collider is untouched: she slides along it, never through it); it only
   * decides which way the slide goes (into the pocket by the wall, it stuck). Unreal: a small
   * capsule-sweep slide bias in the player's movement component inside the volume.
   */
  private stoopAssist(dt: number, ctx: GameContext): void {
    if (this.phase !== 'walk' || !ctx.input.canMove || ctx.player.frozen) return;
    const p = ctx.player.position;
    const n = this.stoopNewel;
    const r = this.stoopRail;
    const rad = ctx.player.tuning.radius;
    if (p.x < n.x - rad || p.x > n.x + r.len || p.z < n.z || p.z > n.z + rad + r.reach) return;
    const m = ctx.input.getMove();
    // her wish in the world (yaw 0 faces -Z): only a push north, into the railing, counts
    const s = Math.sin(ctx.player.yaw);
    const c = Math.cos(ctx.player.yaw);
    const wishZ = -m.y * c - m.x * s;
    if (wishZ > -0.3) return;
    const to = n.x - rad - 0.05;
    if (p.x <= to) return;
    p.x = Math.max(to, p.x - r.speed * dt);
  }

  update(dt: number, ctx: GameContext): void {
    this.teachRun(ctx, dt);
    this.t += dt;
    this.stoopAssist(dt, ctx);
    const cam = ctx.activeCamera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const playing = ctx.state === 'playing';

    if (this.suitOnAt >= 0 && this.t >= this.suitOnAt) {
      this.suitOnAt = -1;
      this.switchSuitOn(ctx, false);
    }
    this.stoopCall(ctx);
    this.doorHeldHint(ctx);
    if (this.callAt >= 0 && this.t >= this.callAt && playing && this.phase === 'walk') {
      this.callAt = -1;
      // he rings again only if the call is not up already (she has called him back, or it rang out and still waits)
      const up = ctx.dialogue.currentOn('phone') === CALL_ID && !ctx.dialogue.missed;
      if (!up && ctx.flags.get(CALL_DONE_FLAG) !== true) {
        this.callStarted = true;
        void ctx.dialogue.play(CALL_ID, this.callFrom ? { fromLine: this.callFrom } : undefined);
      }
    }
    if (this.aimGlass) {
      // the door beat: the look follows her live eye to the glass (see aimGlass)
      this.aimAt(ctx, _eye);
      if (this.turnT >= 0) {
        this.turnTo = this.aimYaw;
        this.pitchTo = this.aimPitch;
      } else {
        const k = Math.min(1, dt * GLASS_AIM_RATE);
        ctx.player.yaw += (this.aimYaw - ctx.player.yaw) * k;
        ctx.player.pitch += (this.aimPitch - ctx.player.pitch) * k;
      }
    }
    if (this.turnT >= 0) {
      this.turnT += dt;
      const k = Math.min(1, this.turnT / this.turnDur);
      const e = k * k * (3 - 2 * k);
      ctx.player.yaw = this.turnFrom + (this.turnTo - this.turnFrom) * e;
      if (!Number.isNaN(this.pitchTo)) ctx.player.pitch = this.pitchFrom + (this.pitchTo - this.pitchFrom) * e;
      if (!Number.isNaN(this.moveTo.x)) {
        ctx.player.position.x = this.moveFrom.x + (this.moveTo.x - this.moveFrom.x) * e;
        ctx.player.position.z = this.moveFrom.y + (this.moveTo.y - this.moveFrom.y) * e;
      }
      if (k >= 1) this.turnT = -1;
    }

    this.updateFigure(dt, ctx, playing);
    if (playing && this.phase === 'walk') {
      const ringing = ctx.dialogue.currentOn('phone') === CALL_ID && !ctx.dialogue.missed;
      this.haunts.update(dt, ctx, this.hauntHost, ringing || this.callAt >= 0, this.sirensAt >= 0 && this.suitOn);
    }
    if (this.hushT >= 0) {
      this.hushT -= dt;
      if (this.hushT < 0) ctx.audio.setBedCut(1, 0.35);
    }
    // the alley figure's screen on the wall it faces: only while it stands there (sets.json alley_wash)
    if (this.alleyWash) this.alleyWash.mesh.visible = this.figAt === 1;
    this.alleyLineGate(dt, ctx, playing);
    this.updateNight(dt, ctx);
    this.updateRim(dt);
    this.rain.update(dt, _eye.x, _eye.y, _eye.z);
    this.life.update(dt, !!ctx.settings.get('reduceFlashing'));
  }

  /**
   * The rim on the figure in the door glass: Okoye's lightbox light (far behind her by the door,
   * so no fifth light) is borrowed while the figure shows: moved by its hood, its reach cut to
   * rimReach, eased up to rimPeak in the stoop's sodium; eased out and given back after.
   * Plain fields, no allocation; the light count never changes (no recompile).
   */
  private updateRim(dt: number): void {
    const rim = this.glassRim;
    if (!rim) return;
    const on = this.rimOn && this.figure.visible;
    if (on && !this.rimBorrowed) {
      this.rimBorrowed = true;
      this.rimHome.copy(rim.position);
      this.rimHomeI = rim.intensity;
      this.rimHomeD = rim.distance;
      this.rimHomeC.copy(rim.color);
      this.rimLevel = 0;
      rim.distance = this.rimReach;
      rim.color.set(RIM_COLOR);
    }
    if (!this.rimBorrowed) return;
    const target = on ? this.rimPeak * (this.atDoor ? DOOR_RIM : 1) : 0;
    this.rimLevel += (target - this.rimLevel) * Math.min(1, dt * RIM_RATE);
    if (!on && this.rimLevel < 1e-2) {
      this.rimBorrowed = false;
      rim.position.copy(this.rimHome);
      rim.intensity = this.rimHomeI;
      rim.distance = this.rimHomeD;
      rim.color.copy(this.rimHomeC);
      return;
    }
    rim.intensity = this.rimLevel;
    const f = this.figure.position;
    rim.position.set(f.x + this.doorNormal.x * RIM_OUT, f.y + RIM_UP, f.z + this.doorNormal.z * RIM_OUT + RIM_SIDE);
  }

  /** Dusk to night with her progress; the curfew windows; the TV windows' cold flicker. */
  private updateNight(dt: number, ctx: GameContext): void {
    const p = ctx.player.position;
    const n = this.routeX.length;
    if (n > 1) {
      let best = Infinity;
      let along = 0;
      for (let i = 1; i < n; i++) {
        const ax = this.routeX[i - 1];
        const az = this.routeZ[i - 1];
        const sx = this.routeX[i] - ax;
        const sz = this.routeZ[i] - az;
        const l2 = sx * sx + sz * sz || 1;
        let u = ((p.x - ax) * sx + (p.z - az) * sz) / l2;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const dx = ax + sx * u - p.x;
        const dz = az + sz * u - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < best) {
          best = d2;
          along = this.routeCum[i - 1] + Math.sqrt(l2) * u;
        }
      }
      const k = along / this.routeCum[n - 1];
      if (k > this.progress) this.progress = Math.min(1, this.progress + Math.min(k - this.progress, dt * 0.05));
    }
    const k = this.progress;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) fog.color.lerpColors(_fogDusk, _fogNight, k);
    const bg = this.scene.background as THREE.Color | null;
    if (bg && bg.isColor) bg.lerpColors(_bgDusk, _fogNight, k);
    if (this.sky) this.sky.intensity = this.skyBase * (1 - (1 - this.skyNight) * k);
    if (this.ambient) this.ambient.intensity = this.ambientBase * (1 - 0.3 * k);

    // windows put out as the curfew takes hold
    const win = this.glows.get('windows_curfew');
    if (win && this.sirensAt >= 0) {
      const since = this.t - this.sirensAt;
      while (this.winDone < this.winOut.length && this.winOut[this.winDone] <= since) {
        setGlowQuad(win, this.winDone, 0);
        this.winDone++;
        // (a checkpoint restore puts them all out at once: no caption for what happened before it)
        if (this.winDone === 3 && this.winOut[this.winOut.length - 1] > 0) ctx.audio.caption('sfx.1_3.windows');
      }
      flushGlow(win);
    }
    const tv = this.glows.get('windows_tv');
    const calm = ctx.settings.get('reduceFlashing');
    if (tv) {
      const f = calm ? 1 : 0.8 + 0.12 * Math.sin(this.t * 2.3) + 0.08 * Math.sin(this.t * 7.1 + 1.3);
      tv.mat.opacity = tv.base * f;
    }
    this.updateGutter(dt, calm);
  }

  /** The guttering lamp: its lens, pool, spill and buzz on one light-style curve. Allocation-free. */
  private updateGutter(dt: number, calm: boolean): void {
    const i = Math.floor(this.t * GUTTER_RATE) % GUTTER_PATTERN.length;
    let k = (GUTTER_PATTERN.charCodeAt(i) - 97) / 12;
    if (calm) {
      k = k < GUTTER_CALM_MIN ? GUTTER_CALM_MIN : k > 1 ? 1 : k;
      const step = GUTTER_CALM_RATE * dt;
      const d = k - this.gutterLevel;
      this.gutterLevel += d > step ? step : d < -step ? -step : d;
    } else {
      this.gutterLevel = k;
    }
    const l = this.gutterLevel;
    this.gutterMat.emissiveIntensity = LENS_GLOW * l;
    const pool = this.glows.get('lamp_gutter');
    if (pool) pool.mat.opacity = pool.base * l;
    const spill = this.glows.get('lamp_gutter_spill');
    if (spill) spill.mat.opacity = spill.base * l;
    // the buzz drops with the light and catches again with it (a ramp only when it moved)
    if (this.gutterSound && Math.abs(l - this.gutterSoundLevel) > 0.08) {
      this.gutterSoundLevel = l;
      this.gutterSound.setVolume(this.gutterVolume * (0.15 + 0.85 * l), 0.05);
    }
  }

  // ---------------------------------------------------------------- the still figure

  /**
   * One figure model plays the street and the glass (a third of the graph's people saved). The
   * scare library's reflection target is registered in enter() (so the warm-up compiles its mask
   * quads) and puts its stencil draw override on the figure's meshes (render order, on-before /
   * after-render, no frustum cull): kept aside here while the figure stands in the street, put
   * back at the door (unparkGlassOverride). Plain Object3D fields; no material changes.
   */
  private parkGlassOverride(): void {
    this.figHooks.length = 0;
    for (const m of this.figMeshes) {
      this.figHooks.push({ before: m.onBeforeRender, after: m.onAfterRender, order: m.renderOrder });
      m.onBeforeRender = THREE.Object3D.prototype.onBeforeRender;
      m.onAfterRender = THREE.Object3D.prototype.onAfterRender;
      m.renderOrder = 0;
      m.frustumCulled = true;
    }
  }

  private unparkGlassOverride(): void {
    for (let i = 0; i < this.figHooks.length && i < this.figMeshes.length; i++) {
      const m = this.figMeshes[i];
      const h = this.figHooks[i];
      m.onBeforeRender = h.before;
      m.onAfterRender = h.after;
      m.renderOrder = h.order;
      m.frustumCulled = false;
    }
    this.figHooks.length = 0;
  }

  private hideFigureCollider(): void {
    this.figCol.min.set(0, -60, 0);
    this.figCol.max.set(0, -59, 0);
  }

  private showFigure(ctx: GameContext, which: 1 | 2 | 3): void {
    const obj = this.figure;
    const k = (which - 1) * 4;
    obj.position.set(this.figMarks[k], this.figMarks[k + 1], this.figMarks[k + 2]);
    obj.rotation.y = this.figMarks[k + 3];
    const m = obj.position;
    this.figAt = which;
    this.figPos.set(m.x, m.y + 1.15, m.z);
    this.figCol.min.set(m.x - 0.3, m.y, m.z - 0.3);
    this.figCol.max.set(m.x + 0.3, m.y + 1.85, m.z + 0.3);
    this.threat.attach(obj);
    void ctx;
  }

  private hideFigure(ctx: GameContext): void {
    this.figAt = 0;
    if (this.follower.active) this.follower.release();
    this.hideFigureCollider();
    this.threat.release(ctx);
  }

  /** On screen within `margin` (NDC), within `range` m, nothing solid between. Allocation-free. */
  private seen(ctx: GameContext, pos: THREE.Vector3, margin: number, range: number): boolean {
    _v.copy(pos).project(ctx.activeCamera);
    if (_v.z > 1 || Math.abs(_v.x) > margin || Math.abs(_v.y) > margin) return false;
    _dir.subVectors(pos, _eye);
    const d = _dir.length();
    if (d > range) return false;
    _dir.divideScalar(d);
    return this.collision.raycast(_eye, _dir, Math.max(0, d - 0.5), true) === null;
  }

  private updateFigure(dt: number, ctx: GameContext, playing: boolean): void {
    const far = this.culler.far;
    // the alley: there once armed and she is not looking; gone (unseen) once she is on Cutler, or
    // (Phase 8: never while she is on Harlow)
    if (this.figAt === 0 && this.alleyArmed && !this.alleyGone && !this.nextArmed) {
      _v.set(this.figMarks[0], this.figMarks[1] + 1.15, this.figMarks[2]);
      if (!this.seen(ctx, _v, 1.3, far)) this.showFigure(ctx, 1);
    }
    if (this.figAt === 1) {
      const inView = playing && this.seen(ctx, this.figPos, SEEN_FRAME, this.seenRange);
      this.seenT = inView ? this.seenT + dt : Math.max(0, this.seenT - dt * 0.5);
      if (this.seenT >= this.seenHold) this.markSeen(ctx, true);
      // Phase 8 (the owner's playtest: "disappears when you walk by him"): it never goes while she
      // is on Harlow, however close she came or wherever she looks ("If the player stops to look, it
      // doesn't move"). Only once she is on Cutler, the alley a street behind her and out of sight.
      if (this.nextArmed && !this.seen(ctx, this.figPos, 1.3, far)) {
        this.alleyGone = true;
        this.hideFigure(ctx);
      }
    }
    this.updateHarlow(dt, ctx, playing);
    this.updateFollow(dt, ctx, playing);
    this.updateCutlerShift(dt, ctx, playing);
    // the next street: closer
    if (this.figAt === 0 && this.nextArmed && !this.nextGone && this.alleyGone && this.follower.trail.length < FOLLOW_TRAIL) {
      _v.set(this.figMarks[4], this.figMarks[5] + 1.15, this.figMarks[6]);
      if (!this.seen(ctx, _v, 1.3, far)) this.showFigure(ctx, 2);
    }
    if (this.figAt === 2 && this.nextPassed) {
      const unseen = !this.seen(ctx, this.figPos, 1.3, far);
      const p = ctx.player.position;
      // in her street (trigger 1_3_her_street), the corner between them and well up it: gone. Never
      // while she is on Cutler (Phase 8: it stood on her lane and was gone when she had walked by)
      if (unseen && this.inHerStreet && this.threat.distance > this.nextGoneFar) {
        this.nextGone = true;
        this.hideFigure(ctx);
      } else if (unseen) {
        // she doesn't look back; the player can: whenever she is not looking it faces her
        this.figure.rotation.y = Math.atan2(p.x - this.figure.position.x, p.z - this.figure.position.z);
      }
    }
    if (this.figAt !== 0) {
      const h = this.figAt === 4 ? this.follower.hush : 1;
      this.threat.update(ctx, this.t, h, h);
      // his silence is the suit's too: nothing of hers tells her he is there
      if (h < 0.5) ctx.suit.setThreat(THREAT_OWNER, null);
    } else this.threat.release(ctx);
    this.duckBeds();
  }

  /**
   * The follower: her footsteps are kept from the first (his way), and once she is past the alley
   * and has not looked for a while he is on them (join: never in her sight, never before the trail
   * is long enough). From the lot (a restore) he waits for Peter to be done and for her to pass.
   * Per frame, allocation-free.
   */
  private updateFollow(dt: number, ctx: GameContext, playing: boolean): void {
    const f = this.follower;
    const p = ctx.player.position;
    f.trail.push(p.x, p.y, p.z);
    if (this.figAt !== 4) {
      this.relight(ctx);
      if (!playing || this.phase !== 'walk' || (this.alleyPassedClock < 0 && !this.nextArmed)) return;
      const lot = this.figAt === 2;
      if (lot ? !this.nextPassed || this.callOn(ctx) : this.figAt === 0 ? !this.nextArmed || this.nextGone || !this.alleyGone : this.figAt === 1) {
        this.followT = 0;
        return;
      }
      const m = this.figure.position;
      const watched = this.figAt !== 0 && f.inSight(ctx, m.x, m.y, m.z);
      this.followT = watched ? 0 : this.followT + dt;
      // the way over to her footsteps takes him what it would take a man
      const way = this.figAt === 0 ? 0 : Math.hypot(m.x - p.x, m.z - p.z) * 0.12;
      if (this.followT < this.tv('followJoinAfter', 2.5) + way) return;
      if (!f.join(ctx, lot ? this.tv('followLotClose', 24) : 0)) return;
      this.alleyGone = this.nextGone = true;
      this.harlowStage = 3;
      this.figAt = 4;
      this.threat.attach(this.figure);
      this.followSeenT = 0;
      this.followMoved();
    } else if (playing && this.phase === 'walk') {
      if (f.update(dt, ctx, this.callOn(ctx))) this.followMoved();
      if (f.light < 1 || !this.lit) {
        this.lit = f.light >= 1;
        ctx.renderer.exposure = this.exposure0 * f.light;
      }
      const held = f.watched && this.seen(ctx, this.figPos, SEEN_FRAME, this.seenRange);
      this.followSeenT = held ? this.followSeenT + dt : 0;
      if (this.followSeenT > 0.35) {
        this.sighted(ctx);
        if (f.distance < 9) ctx.haunts.notice('1_3_follower');
      }
    }
    this.lendAlleyLight(ctx);
  }

  /** Peter is on the line, or ringing. */
  private callOn(ctx: GameContext): boolean {
    return ctx.flags.get(ON_CALL_FLAG) === true || ctx.dialogue.ringing;
  }

  /** He has moved: his presence, his cull record. */
  private followMoved(): void {
    const m = this.figure.position;
    this.figPos.set(m.x, m.y + 1.15, m.z);
    personRecord(this.peopleRec, 3 * CULL_STRIDE, m.x, m.z, 0.5, m.y, this.culler.far - PEOPLE_FOG_MARGIN);
  }

  /**
   * The light at his back: the alley's bulb (left behind, out of her sight; no fifth light) hung
   * behind and over him from where she is, so he reads as a cut-out with a lit edge anywhere on
   * the way. It moves only as he does or she does; it is on whether she looks or not (nothing
   * comes up as she turns).
   */
  private lendAlleyLight(ctx: GameContext): void {
    const l = this.alleyLight;
    if (!l) return;
    const h = this.alleyLightHome;
    if (!this.alleyLightLent) {
      if (this.follower.inSight(ctx, h.x, h.y - 1.5, h.z)) return;
      this.alleyLightLent = true;
      l.color.set(FOLLOW_RIM_COLOR);
      l.distance = this.tv('followRimRange', 4.2);
    }
    const m = this.figure.position;
    const p = ctx.player.position;
    const d = Math.max(0.3, Math.hypot(m.x - p.x, m.z - p.z));
    // his own screen carries him up close: the light goes down with the distance, so the wall beside her never gives him away
    l.intensity = this.tv('followRim', 3.8) * Math.min(1, Math.max(0.3, (d - 0.8) / 4.5));
    l.position.set(m.x + ((m.x - p.x) / d) * FOLLOW_RIM_BACK, m.y + FOLLOW_RIM_UP, m.z + ((m.z - p.z) / d) * FOLLOW_RIM_BACK);
  }

  /** The alley's bulb back on its wall and the picture's light back to all of it. */
  private relight(ctx: GameContext): void {
    if (!this.lit) {
      this.lit = true;
      ctx.renderer.exposure = this.exposure0;
    }
    if (!this.alleyLightLent || !this.alleyLight) return;
    this.alleyLightLent = false;
    this.alleyLight.position.copy(this.alleyLightHome);
    this.alleyLight.intensity = this.alleyLightI;
    this.alleyLight.color.copy(this.alleyLightC);
    this.alleyLight.distance = this.alleyLightD;
  }

  /** What the haunts ask of the scene. */
  private readonly hauntHost: StreetHaunt = {
    seen: (x, y, z, margin, range) => this.seen(this.ctx, _h.set(x, y, z), margin, range),
    hush: (s) => {
      const { audio, suit } = this.ctx;
      this.hushT = s;
      audio.setBedCut(0, 0.03);
      suit.drop(s);
      audio.caption('sfx.1_3.hush', 'threat');
    },
    cull: (cam) => this.cullFor(cam),
  };

  /**
   * The quiet on Cutler (FEEL p4r7 #10: after the call a slow walker had ~60 s of nothing): once,
   * `cutlerShiftAfter` s after she turned onto it, with no figure up, Peter not on the line and her
   * suit on, the suit lies: its hum climbs and the picture rolls as if an eater were near
   * (SuitOverlay.forceShift, `cutlerShiftSeconds`), captioned. Nothing is there. No sting, no line.
   */
  private updateCutlerShift(dt: number, ctx: GameContext, playing: boolean): void {
    if (this.cutlerT < 0 || this.cutlerShifted || !playing || this.phase !== 'walk') return;
    this.cutlerT += dt;
    if (this.cutlerT < this.tv('cutlerShiftAfter', 9) || this.inHerStreet) return;
    if (this.figAt !== 0 || !this.suitOn || ctx.flags.get(ON_CALL_FLAG) === true || ctx.dialogue.ringing) return;
    this.cutlerShifted = true;
    ctx.suit.forceShift(this.tv('cutlerShiftSeconds', 3.5));
    ctx.audio.caption('sfx.1_3.suit_shift');
  }

  /**
   * The look-back on Harlow (FEEL p4r6 #5: after Peter's call the leg was empty). Once she has walked `harlowBehindMin`..`harlowBehindMax` m on past
   * mark figure_harlow (the road under the lamp pool she just crossed), the alley's figure, unseen,
   * is standing there in the middle of the road facing her way: its static surfaces behind her
   * (ThreatPresence: the curve is audible inside ~8 m) and her suit's hum shifts with it, fading
   * as she walks on: the cue to look back. Nothing else:
   * no sting, no caption until she turns and holds it in view (then HARLOW_CAPTION). Seen for `harlowSeenHold` s, the next time she looks away it
   * is gone; walked away from (past harlowBehindMax, or onto Cutler) it is gone unseen. Only one
   * model: if the alley figure is still up (she never came close), it is the one that has come out.
   */
  private updateHarlow(dt: number, ctx: GameContext, playing: boolean): void {
    if (this.harlowStage === 3) return;
    const far = this.culler.far;
    const p = ctx.player.position;
    const fx = this.figMarks[8];
    const fz = this.figMarks[10];
    // how far on past the mark she is, along Harlow (south, +z), and her distance from it
    const ahead = p.z - fz;
    const d = Math.hypot(p.x - fx, p.z - fz);
    if (this.harlowStage === 0) {
      if (!playing || this.nextArmed || this.phase !== 'walk') return;
      if (ahead < this.harlowMin || d > this.harlowMax || p.x < fx - 15) return;
      if (this.figAt === 2) return;
      // unseen at both places: the alley's figure is out of her sight and so is the road behind
      _v.set(fx, this.figMarks[9] + 1.15, fz);
      if (this.seen(ctx, _v, 1.3, far)) return;
      if (this.figAt === 1) {
        if (this.seen(ctx, this.figPos, 1.3, far)) return;
        this.alleyGone = true;
        this.hideFigure(ctx);
      }
      this.alleyGone = true;
      this.showFigure(ctx, 3);
      this.harlowStage = 1;
      this.harlowSeenT = 0;
      // it is across the road in the alley's mouth, past where its static carries: her suit says so
      if (this.suitOn && d > HARLOW_SHIFT_BEYOND && !this.callOn(ctx)) ctx.suit.forceShift(this.tv('harlowShiftSeconds', 2.5));
      return;
    }
    if (this.figAt !== 3) {
      this.harlowStage = 3;
      return;
    }
    const inView = playing && this.seen(ctx, this.figPos, SEEN_FRAME, far);
    if (this.harlowStage === 1) {
      this.harlowSeenT = inView ? this.harlowSeenT + dt : 0;
      if (this.harlowSeenT >= this.harlowHold) {
        this.harlowStage = 2;
        // she has looked at a figure (her alley line may come; the checkpoint's record), and its
        // static is named for her now: "[Static, back up the street. Off-key]"
        this.sighted(ctx);
        this.markSeen(ctx, false);
        ctx.audio.caption(HARLOW_CAPTION);
      }
    }
    // it has turned to watch her go: whenever she is not looking, it faces her
    const unseen = !this.seen(ctx, this.figPos, 1.3, far);
    if (unseen) this.figure.rotation.y = Math.atan2(p.x - this.figure.position.x, p.z - this.figure.position.z);
    // Phase 8: it stays in the alley's mouth however she looks at it or away; gone only once she
    // has left Harlow (on Cutler) or walked it out of the fog, and never in her sight
    const gone = this.nextArmed || d > this.harlowMax + 4;
    if (gone && unseen) {
      this.harlowStage = 3;
      this.hideFigure(ctx);
    }
  }

  /**
   * The street makes room for the figure: as it nears (bedDuckFrom -> bedDuckTo m) the rain, the
   * wind, the tubes and the sirens go down to `bedDuckDb`, so its static rises out of the street
   * as the test room's does out of its room (the beds sat in the static's band). Walk only (the
   * door beat sets its own levels). Sent only when it moves by more than ~0.1 dB.
   */
  private duckBeds(): void {
    if (this.phase !== 'walk') return;
    const d = this.threat.distance;
    let k = (this.duckFrom - d) / Math.max(0.1, this.duckFrom - this.duckTo);
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    k = k * k * (3 - 2 * k);
    const g = Math.pow(10, (this.duckDb * k) / 20);
    if (Math.abs(g - this.bedDuck) < 0.012 && !(g === 1 && this.bedDuck !== 1)) return;
    this.bedDuck = g;
    for (let i = 0; i < this.beds.length; i++) this.beds[i].h.setVolume(this.beds[i].vol * g, 0.25);
    for (let i = 0; i < this.sirens.length; i++) this.sirens[i].h?.setVolume(this.sirens[i].vol * g, 0.25);
  }

  // ---------------------------------------------------------------- drawing

  /** Cull (and the door glass's reflection) on the pose this frame draws. */
  beforeRender(ctx: GameContext): void {
    const cam = ctx.activeCamera;
    // the reflection first (it culls for the virtual eye), then the frame's own cull
    if (this.mirror) {
      // the glass comes up with her eyes (GLASS_GAZE_*): only through her own eyes
      const pitch = cam === ctx.player.camera ? ctx.player.pitch : 0;
      const g = THREE.MathUtils.smoothstep(pitch, GLASS_GAZE_LOW, GLASS_GAZE_FULL);
      this.mirror.material.emissiveIntensity = this.glassLevel * (GLASS_GAZE_MIN + (1 - GLASS_GAZE_MIN) * g);
      const p = ctx.player.position;
      const body = this.leahBody;
      this.leahOccluder?.mask(false);
      body.visible = false;
      body.scale.x = this.leahScaleX;
      body.position.set(p.x, p.y, p.z);
      body.rotation.y = ctx.player.yaw + Math.PI;
      body.updateMatrixWorld(true);
      if (this.haunts.drawFeed(ctx, this.hauntHost)) ctx.renderer.countPass();
      // the mirror's pass counts in the frame's budget (Renderer sums every pass)
      if (this.mirror.render(ctx.renderer.webgl, this.scene, cam, this.cullFor)) {
        if (this.mirror.redrew) ctx.renderer.countPass();
        // Jump 1: the figure in the glass stands behind her own reflection, never over it (FEEL
        // p4r10 #3: drawn over her, her reflection left the pane and the figure read as someone in
        // the lobby). Her stand-in is drawn again at its mirror image behind the glass, dimmed,
        // masked to it after the figure and depth-tested against it (ReflectionOccluder): her
        // dark shoulder and hood stay in the glass's foreground with the figure over them
        if (this.glassMode && !this.atDoor && this.figure.visible && this.leahOccluder) {
          const n = this.doorNormal;
          const c = this.mirror.glassCentre;
          const d = (p.x - c.x) * n.x + (p.z - c.z) * n.z;
          body.position.set(p.x - 2 * d * n.x, p.y, p.z - 2 * d * n.z);
          const ry = ctx.player.yaw + Math.PI;
          const fx = Math.sin(ry);
          const fz = Math.cos(ry);
          const fd = fx * n.x + fz * n.z;
          body.rotation.y = Math.atan2(fx - 2 * fd * n.x, fz - 2 * fd * n.z);
          body.scale.x = -this.leahScaleX;
          body.updateMatrixWorld(true);
          body.visible = true;
          this.leahOccluder.mask(true);
        }
      }
    }
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.cull(Infinity);
  }

  /** The mirror pass's cull: from the virtual eye, out to REFLECT_CULL m only (the small dark glass shows no more). */
  private cullFor = (cam: THREE.Camera): void => {
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.cull(REFLECT_CULL);
  };

  private cull(maxDepth: number): void {
    const c = this.culler;
    c.setEyeFrom(_eye, _fwd);
    const br = this.batchRec;
    for (let i = 0; i < this.batches.length; i++) {
      const o = i * CULL_STRIDE;
      this.batches[i].mesh.visible = c.boxVisible(br, o) && c.depthAt(br, o) <= maxDepth;
    }
    this.cells?.sync();
    if (!this.glassMode) this.figure.visible = this.figAt !== 0 && maxDepth === Infinity && c.pointVisible(this.peopleRec, (this.figAt - 1) * CULL_STRIDE);
  }

  /** The door mirror's target: allocated in the load's warm-up, not on the door beat's first frame. */
  renderTargets(): readonly THREE.WebGLRenderTarget[] {
    return this.mirror ? [this.mirror.target, this.haunts.target] : [];
  }

  exit(ctx: GameContext): void {
    this.threat.stop(ctx, 0.4);
    ctx.input.unlock(LOCK_OWNER);
    this.sirens = [];
    this.beds = [];
    this.traffic = null;
  }

  dispose(): void {
    super.dispose();
    this.threat?.dispose();
    this.mirror?.dispose();
    this.mirror = null;
    this.haunts?.dispose();
  }
}

/** The tuning keys read once at load (scenes.json 1_3 `tuning`) and their fallbacks. */
const TUNING: [string, number][] = [
  ['sirenRise', 5], ['suitAfterSirens', 2.8], ['callAfterSuit', 4.5], ['callResumeAfter', 2.5],
  ['windowsOutFrom', 2], ['windowsOutTo', 26], ['nightDim', 0.5], ['skyNight', 0.45], ['seenRange', 26], ['seenHold', 0.45],
  ['figurePitch', 0.93], ['figureGain', 1.15], ['rainOpacity', 0.2], ['rainVolume', 0.15], ['windVolume', 0.08],
  ['trafficVolume', 0.07], ['glassBeat', 1.4], ['glassHush', 0.5], ['glassHold', 1.25], ['glassPunchFov', 9], ['turnSeconds', 0.34], ['doorTurnSeconds', 0.5], ['doorTurnHit', 0.17], ['doorTurnHold', 0.85], ['doorTurnGap', 0.42], ['doorTurnNear', 0.88], ['emptyHold', 1.9], ['blackHold', 1.8], ['glassLean', 0.55], ['doorHushDb', -11], ['glassLevel', 0.8], ['glassRim', 24], ['glassRimReach', 2.2],
  ['callRingAgain', 15], ['callRingsMax', 2], ['callStoopAfter', 1.2], ['callStoopRingAgain', 5], ['callStoopRings', 3], ['callStoopSilence', 22], ['callDoneWithin', 2],
  ['cutlerShiftAfter', 9], ['cutlerShiftSeconds', 3.5], ['doorHintNear', 2.2], ['doorHintAway', 3.5], ['bedDuckDb', -9], ['bedDuckFrom', 8], ['bedDuckTo', 2],
  ['followFar', 11], ['followMin', 1.25], ['followClose', 38], ['followCallGap', 6], ['followGive', 0.45], ['followGiveMax', 4], ['followStare', 5], ['followDarkStep', 2.4],
  ['followSpeed', 3.4], ['followCatchUp', 5.6], ['followLag', 16], ['followJoinAfter', 2.5], ['followLotClose', 24], ['followQuietAt', 1.95], ['followStepVolume', 0.85],
  ['followGateRadius', 2], ['followStoopRadius', 1.6], ['followRim', 3.8], ['followRimRange', 4.2], ['hushSeconds', 2.6], ['paceLead', 13],
];
