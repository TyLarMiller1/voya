import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';
import { createLight } from '../rendering/lighting';
import { createGlowMaterial } from '../assets/placeholderModels';
import { FlatScene, type ArchBlanket } from './flat/FlatScene';
import { Takes, findMesh } from './flat/cast';
import { TvBattery } from './flat/tvBattery';
import { handOver } from './flat/bridge';
import { HoldToSkip } from './flat/holdSkip';
import { hasSeen, markSeen } from './flat/seen';
import type { BeatDef } from '../data/schema';
import type { Action } from '../core/Input';
import type { BoxCollider } from '../core/Collision';

/**
 * P.1 "The TV Night" (script.md P.1): young Leah, nine, in the family flat eighteen
 * years before the story. First person; the tutorial of moving, looking, hiding and
 * keeping a small TV on.
 *
 * Beats (game time; the numbers are the scene's own pacing, the words are dialogue.json):
 *  1. Opening, out of black (fadeIn 0: the scene fades itself in over FADE_IN s). Leah stands
 *     by the hall arch. The father hunches over the barricade against the front door with an
 *     old set belted to his chest, the mother holds the small portable TV. As the picture comes
 *     up the move is hers (FEEL r5 #3), at a frightened child's pace (OPENING_PACE), in a living
 *     room closed by what is in it: the blackout curtain nailed across the hall arch ("Lights
 *     off. Every one of them.": SM_Flat_ArchBlanket at mark `arch_blanket`, a soft collider,
 *     FlatScene.addArchBlanket), the barricade on the front door, the furniture, the stub
 *     candle on the floor and her parents' bodies (soft colliders that follow them,
 *     placeBodies). Every place she stops has a visible thing stopping her. p1_opening plays
 *     wherever she stands; on "Leah, baby..." the move is held (owner `p1:opening`, a push is
 *     answered with a weight shift, updateNudge) and the mother comes to her and kneels to her
 *     eye line (A_Mother_KneelOffer, the set held out in both hands); at the line's end she
 *     puts it in Leah's arms (it slides into the first-person hold), the move comes back, and
 *     she rises (A_Mother_Idle), then steps back and aside (motherMove to mark mother_aside)
 *     so the father strapping his set over the barricade candle (A_Father_Strap, mark father)
 *     holds the frame.
 *  2. "A long silence outside": the rain and the far siren drop out, the room tone with them;
 *     then the wet steps on the stairwell behind the front door (occluded); her mother goes to the
 *     arch (mark mother_arch) and drags the curtain aside to the jamb (ARCH_*); every TV in the
 *     flat flickers at once, the father turns: "Closet. Now." Objective p1_closet, flag
 *     p1_closet_now, a checkpoint save (spawn closet_now). The move is free.
 *  3. The walk: hall, Leah's room, the closet. The TV battery (scenes.json tvBattery, see
 *     flat/tvBattery.ts) drains while she moves, never while she stands still; low, the
 *     static falters (screen, its light, the hiss, the battery lamp). Tuned (FEEL r5 #1) so a
 *     careful walk on the shortest route (~7.2 s) ends at ~0.67, far above `low` 0.4, with
 *     ~6 s of looking round before the falter; a straight run (runFactor 5.5) arrives
 *     faltering at ~0.25 and a run with a detour kills it: a real, fair risk (the move hint
 *     teaches MOVE and LOOK only). If it dies: the static cuts, the stairwell again, a fade,
 *     and a gentle restart at the checkpoint with a fresh battery (save.restore; the opening
 *     is not replayed: flag p1_closet_now). Reaching the closet forgives: within
 *     CLOSET_FORGIVE of the p1_closet box the set cannot die (TvBattery floor), and a set
 *     already dead cannot start the cutscene (flag p1_tv_dead guards the trigger; fail()
 *     stands down if the phase moved on).
 *  4. The trigger p1_closet plays cutscene p1_closet, three shots from inside the closet: Leah's
 *     point of view (her body hidden, the set placed where she holds it) up at her mother
 *     kneeling in the doorway, framed by the door leaves; a single on her face for "I love you";
 *     the leaf closing across her face from Leah's eyes, then a glide into them (sitting, eye
 *     0.72 m). Her key is Leah's set, from below, cold, flickering with the static (TV_KEY);
 *     it follows the closing leaf down (TV_KEY_SHUT). On that line her mouth barely moves and
 *     trembles (MOUTH_*, over BaseScene's lip flap). With the door shut she gets up and goes, a
 *     shadow past the crack (MOTHER_LEAVE*). Hand-over: objective p1_still, emit p1.hold_still.
 *  5. Hold still (scenes.json p1 beats.hold_still): the move locked (`p1:closet`), the look limited to the
 *     crack (PlayerController.lookLimit: she can look away, at the closet wall or her TV).
 *     Down the hall her father stands guard over the hall candle; a floorboard; his screen
 *     bends; something tall crosses the living room behind him; he turns to it. The scare
 *     (SCARE_*, dread, no sting): every TV in the flat flickers at once, then everything cuts to
 *     silence, every screen black, her own set too for a breath; when it comes back his static
 *     has stopped and he is gone, the hall candle with him. One low floorboard in the silence.
 *     The mother screams "Leah!" once, off screen. Then nothing: only Leah's TV hisses in her
 *     arms. The view holds on the crack, a hard cut to black, and the hiss goes on over the
 *     black into P.2 (played with `persist` and handed over: flat/bridge.ts).
 *     Mix: the scream is the loudest thing in the scene, a few dB over the dialogue, never a
 *     sting (through the wall: occluded, scenes.json p1 sounds.scream; the measured mix at SCREAM_OCCLUSION).
 * The battery lamp: a small strip on the set's front panel under the dials, with a soft halo
 * so it reads at 320x240 (TV_LED_*): green; amber, blinking at 1.2 Hz, once the battery is
 * low; red, blinking faster, near empty. REDUCE FLASHING: it pulses smoothly instead.
 * REDUCE FLASHING: the flickers dim and swell instead of strobing; no screen static spike.
 * Unreal: one Level Sequence per cutscene (p1_closet in cutscenes.json); beat 5 is the data
 * timeline beats.hold_still (DT_Beats: an event track keyed at each beat's time); beats 1-2 are
 * a Sequence driven from the level blueprint with the timings of the constants below. The
 * blocking is scenes.json p1 `marks` (DT_Marks); the set is sets.json flat + flat_p1.
 */

/** Seconds the scene takes to come out of black at the start. */
const FADE_IN = 3.2;
/** Young Leah: a nine-year-old's body (PlayerController tuning). */
const YOUNG = {
  walk: 1.0,
  run: 2.4,
  crouch: 0.7,
  eyeStand: 1.18,
  eyeCrouch: 0.78,
  radius: 0.22,
  stepHeight: 0.24,
  strideWalk: 0.5,
  strideRun: 0.92,
  strideCrouch: 0.38,
  bobAmount: 0.026,
};
/** Sitting on the closet floor. */
const SEATED_EYE = 0.72;
/**
 * The view through the crack: centred down the hall (+z), how far she can turn, and look up/down
 * (not down into her lap: the set lies there out of the frame, see HOLD_*).
 */
const CRACK_LOOK = { yaw: Math.PI, yawRange: 0.62, pitchMin: -0.45, pitchMax: 0.32, soft: 0.14 };
/**
 * The hold (FEEL r4 #1, ART r4 #1: the crack must read). Her face is at the crack, seated
 * (scenes.json p1 spawn `closet`: her eye 10 cm behind the leaves), so the strip of hall fills
 * about a third of the frame between two near-black leaves: the only bright vertical in view.
 * The door, not latched, eases back to CRACK_DEG. The set lies in her lap below the frame:
 * its glow is a dim cold wash on the coats behind her (HOLD_TV_KEY of its power, HOLD_TV_LIGHT
 * from the set, toward the back of the closet), never a key on the leaves' inner faces.
 * Measured in the 320x240 PS1 pass (mean luma, rows 60-180): leaves ~11 of 255 against a
 * strip of 30-70 (round 3: leaves 26, the same grey as the hall). The darks are steep under the
 * grade: 0.006 already lifts the leaves ~5 levels, 0.1 doubled them.
 */
const CRACK_DEG = 20;
const HOLD_TV_KEY = 0.006;
/** The room's ambient at the hold (x its scenes.json level): the closet's dark is near black, the hall keeps its baked light. */
const HOLD_AMBIENT = 0.25;
const HOLD_TV_LIGHT: [number, number, number] = [0, 0.05, -0.42];
/**
 * The thing behind him must read as a silhouette taller than the doors: the candle in her
 * parents' room (the room it comes out of) is the hold's backlight, the 'table' light moved to
 * scenes.json p1 mark `hold_backlight` (the living room is out of sight from the closet): a
 * warm pool on the far hall walls that the figure crosses in front of. It dies in the silence.
 */
const BACKLIGHT_POWER = 2.1;
const BACKLIGHT_RANGE = 4.2;
/** His chest set's cold light at the hold (the aux light): strong enough that the warp moves on the hall walls. */
const GUARD_LIGHT = 1.05;
const GUARD_RANGE = 3.0;
/**
 * The opening holds her still (her mother is talking to her): a push on the move keys is
 * answered, never ignored (FEEL r4 #6): a small shuffle of her weight toward it (NUDGE m,
 * eased out and back) and her pyjamas rustling, at most every NUDGE_GAP s.
 */
const NUDGE = 0.022;
const NUDGE_GAP = 1.1;
/** Her pace while the opening has her free in the living room (Input.moveScale: a frightened nine-year-old's shuffle). */
const OPENING_PACE = 0.7;
/** Her parents' bodies as soft colliders while they are in the living room (half extents, m). */
const BODY: [number, number, number] = [0.2, 1.62, 0.2];
/**
 * The arch curtain: her mother sets off for it ARCH_GO s after the stairwell starts, crosses in
 * ARCH_WALK s to mark mother_arch, and drags it aside to the jamb in ARCH_DRAW s (a cloth sweep,
 * sfx.brush.fabric at ARCH_SWEEP); it is open before "Closet. Now."
 */
const ARCH_GO = 0.5;
const ARCH_WALK = 1.5;
const ARCH_DRAW = 0.9;
const ARCH_SWEEP = 1.2;
/** The closest she kneels to her daughter (m): nearer than the authored gap, she kneels where she is (never on her). */
const KNEEL_MIN = 0.75;
/** Within this many metres of the p1_closet box the set cannot die (TvBattery floor CLOSET_FLOOR). */
const CLOSET_FORGIVE = 1.0;
const CLOSET_FLOOR = 0.04;
/**
 * The movement keys as Input tracks them (forward, back, left, right): Input.isDown reads its
 * held-key set, which holds the movement keys too (its Action type names only the buttons).
 */
const MOVE_KEYS = ['forward', 'back', 'left', 'right'] as unknown as readonly [Action, Action, Action, Action];
/** The held set's static: a cool CRT blue-white (a pure white read as a lamp), and its gain at full battery. */
const HELD_SCREEN_TINT = '#c8dcf0';
const HELD_SCREEN_GAIN = 0.95;
/** Hiss loop (volume): her own set in her arms (the CRT's and the father's: scenes.json p1 sounds). */
const HISS_HELD = 0.032;
/**
 * Where the set sits in her arms, camera space (m): low in the frame, hugged to her, the
 * screen turned up to her face (she watches the static: the battery shows in it).
 */
// (its pose: scenes.json p1 tvBattery.holdAt / holdTilt, camera space)
/**
 * The closet cutscene: Leah's set is the mother's key, from below, cold and flickering with the
 * static (TV_KEY x the held light); it falls to TV_KEY_SHUT as the door closes between them.
 */
const TV_KEY = 2.8;
const TV_KEY_SHUT = 0.35;
/**
 * "I love you so much": the mother's mouth barely moves (her voice is breaking, she will not cry
 * in front of her): the line's syllables at MOUTH_SOFT of the full flap, a tremor under them.
 */
const MOUTH_SOFT = 0.14;
const MOUTH_TREMOR = 0.045;
/** Seconds she takes to pull the closet door to (slowly: she is looking at her daughter until it shuts). */
const CLOSET_SHUT = 1.4;
/** How far the leaf is left open when she has pulled it to (degrees): a finger's width. */
const CLOSET_SHUT_DEG = 4;
/** After the door: she gets up and goes, a shadow beyond the crack (from, to; seconds). */
const MOTHER_LEAVE_AT = 1.5;
const MOTHER_LEAVE = 1.8;
const SOFT_LINE = 'p1_080_mother';
/**
 * The opening's blocking (P.1 beat 1): the father at the barricade, three-quarters to Leah, over
 * the candle on the floor (mark father; A_Father_Strap: cinching the belts, pressing
 * the tape down); after the hand-over the mother rises and steps back and aside toward the
 * window (mark mother_aside, facing the door), so the father, the barricade and the flickering sets
 * hold the frame for the stairwell beat and "Closet. Now."
 */
/** Seconds after the set leaves her hands that she steps aside, and how long it takes. */
const ASIDE_AT = 1.6;
const ASIDE_DUR = 1.8;
/** Seconds she takes to step in and go down on one knee; and to rise after the hand-over. */
const KNEEL_IN = 1.3;
const RISE = 1.6;
/**
 * The hold-still timeline is data: scenes.json p1 `beats.hold_still` (seconds from the
 * hand-over, a beat id, a duration where the beat has one, a note saying what it does;
 * exported as DT_Beats). holdStill() waits for each beat's time on game time and holdBeat()
 * acts it out. P.1's scare (spec: "Every TV flickers at once; the father's static stops") is
 * beats `flicker` (every screen flickers for its duration) and `silence` (everything cuts to
 * silence at once: the father's and the CRT's hiss, the warp, the room tone and, for its
 * duration, Leah's own set): no sting (the demo's three jump scares are 1.3, 1.7 and 2.7).
 * Then `groan` (one low floorboard where he stood), `scream`, `black` (the cut to black, her
 * hiss alone) and `to_p2` (P.2 fades in out of it).
 */
/** The room tone's level in the silence (0..1): air, never a dropout. */
const SILENCE_AIR = 0.06;
/** Her set's hiss, handed over to P.2 (flat/bridge.ts). */
const HISS_BRIDGE = 'flat.hiss';
/**
 * P.1's mix (FEEL r5 #5), BS.1770 at AudioSystem.outputNode, default volumes (headless run, 100 ms
 * blocks; L = the mean K-weighted level over the window): the opening's lines sit at L -16.5..-18.4,
 * M -12.7..-14.5. The dread cues stand clear of the room: the stairwell (scenes.json p1
 * sounds.stairwell 2.2, stairwell_near 2.6; +6 dB) L -30.7 / M -26.9 over a silence bed of
 * L -34.3 / M -34.1; the father's screen bend (WARP_VOL, WARP_PEAK; the warp +11 dB, it sat ~10 dB
 * under the hold's hiss bed) lifts the hold from L -34.4 to about -31.4; the flicker M -17.8.
 * The mother's scream (from the living room through the hall and Leah's door, voice bus) is the
 * loudest thing in P.1, never a sting: sounds.scream 3.9 (was 2.3), occluded SCREAM_OCCLUSION,
 * M -8.6 LUFS and L(3 s) -13.6, ~4 LU over the dialogue, peak -2.2 dBFS (under the output
 * ceiling, -1; the jump-scare sting stays ~3 LU over it at M -5.6).
 */
// (its level and reach: scenes.json p1 sounds.scream)
const SCREAM_OCCLUSION = 0.45;
/** The father's screen bend (sfx.p1.warp at his chest): its level when it has bent in, and at the flicker. */
const WARP_VOL = 0.25;
const WARP_PEAK = 0.42;
/** The battery lamp: a strip on the front panel (SM_PortableTV frame: +z front, +y up, m). */
const TV_LED_AT: [number, number, number] = [0.066, 0.056, 0.0772];
const TV_LED_SIZE: [number, number] = [0.034, 0.011];
/** The halo's opacity: faint while all is well, stronger once the lamp warns (low / empty). */
const LED_HALO_OK = 0.24;
const LED_HALO_WARN = 0.5;
/** Blink rates (Hz): amber when low, red near empty (both well under 3 Hz). */
const LED_BLINK_LOW = 1.2;
const LED_BLINK_EMPTY = 2.2;

type Phase = 'opening' | 'walk' | 'closet' | 'hold' | 'end' | 'fail';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _to = new THREE.Vector3();
const _tq = new THREE.Quaternion();
/** The set's pivot (base centre) below the slot's centre. */
const _pivot = new THREE.Matrix4().makeTranslation(0, -0.08, 0);
/** The lamp's colours: muted so the green never outshouts the screens (ART r4 #11); amber and red are the alarm. */
const LED_GREEN = new THREE.Color('#58b84e');
const LED_AMBER = new THREE.Color('#ffb02a');
const LED_RED = new THREE.Color('#ff2a14');
const LED_DIM = new THREE.Color('#3a0804');
const LED_OFF = new THREE.Color('#000000');
const _hl = new THREE.Vector3();
const _hr = new THREE.Vector3();
/** `a` moved by whole turns to within half a turn of `near` (a turn the short way round). */
function unwrapNear(a: number, near: number): number {
  return near + Math.atan2(Math.sin(a - near), Math.cos(a - near));
}

export default class P1Scene extends FlatScene {
  readonly assets = [
    ...FlatScene.KIT, ...this.setAssets('flat', 'flat_p1'),
    'model.prop.chair', 'model.prop.chair_cardigan', 'model.father', 'model.mother', 'model.leah_young', 'model.figure',
    'model.prop.portable_tv', 'model.arms.leah_young', 'model.flat.arch_blanket',
    'sfx.p1.stairwell', 'sfx.p1.scream', 'sfx.p1.tv', 'sfx.p1.tv.dead', 'sfx.p1.flicker', 'sfx.p1.warp', 'sfx.p1.creak',
    'sfx.p1.door', 'sfx.p1.handover', 'sfx.brush.fabric', 'amb.rain.distant', 'sfx.siren.distant', 'amb.cine.bed', 'sfx.cine.tone',
  ];

  /**
   * The blocking (scenes.json p1 `marks`): the cast's opening places (father, mother, figure,
   * young_leah); the mother kneeling to Leah (mother_kneel), stepping aside (mother_aside), in
   * the closet doorway (mother_closet) and gone past the crack (mother_gone); the father on
   * guard at the end of the hall (father_guard); the thing's walk across the hall (figure_from
   * to figure_to). Yaws in degrees (addModel's).
   */
  private readonly fatherMark = this.mark('father');
  private readonly motherMark = this.mark('mother');
  private readonly figureMark = this.mark('figure');
  private readonly huddleMark = this.mark('young_leah');
  private readonly motherKneel = this.markV('mother_kneel');
  private readonly motherAsideAt = this.markV('mother_aside');
  private readonly motherAsideYaw = THREE.MathUtils.degToRad(this.mark('mother_aside').yaw);
  private readonly motherCloset = this.markV('mother_closet');
  private readonly motherGone = this.markV('mother_gone');
  private readonly fatherGuard = this.markV('father_guard');
  private readonly figureFrom = this.markV('figure_from');
  private readonly figureTo = this.markV('figure_to');
  private phase: Phase = 'opening';
  private battery!: TvBattery;
  private father!: { obj: THREE.Object3D; takes: Takes };
  private mother!: { obj: THREE.Object3D; takes: Takes };
  private huddle!: { obj: THREE.Object3D; takes: Takes };
  private figure!: THREE.Object3D;
  private fatherScreen: THREE.MeshLambertMaterial | null = null;
  private fatherGlow: THREE.Object3D[] = [];
  private fatherScreenMesh: THREE.Mesh | null = null;
  /** The small set: in the mother's hands, then young Leah's (the view model), then the huddle's. */
  private tv!: THREE.Object3D;
  private tvScreen!: THREE.MeshLambertMaterial;
  private tvLight!: THREE.PointLight;
  /** The held TV's light (cold) at full battery: scenes.json p1 light 'tv'. */
  private readonly tvPower = this.lightDef('tv').intensity;
  /** The set in her arms, camera space (scenes.json p1 tvBattery.holdAt / holdTilt). */
  private readonly HOLD_AT = new THREE.Vector3(...(this.def.tvBattery?.holdAt ?? [0, -0.2, -0.42]));
  private readonly HOLD_TILT = this.def.tvBattery?.holdTilt ?? -0.5;
  private tvLed!: THREE.MeshLambertMaterial;
  private tvLedHalo!: THREE.MeshLambertMaterial;
  /** The set rides in the mother's hands (placed between them each frame). */
  private tvInHands = false;
  private motherStep: { t: number; from: THREE.Vector3; fromYaw: number; toYaw: number } | null = null;
  /** The mother walking to a mark (aside after the hand-over; to the arch): `late` turns her only in the second half; `then` on arrival. */
  private motherMove: { t: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; fromYaw: number; toYaw: number; late: boolean; then: (() => void) | null } | null = null;
  /** First-person hold: a group following the player camera; `slot` is where the set sits. */
  private view = new THREE.Group();
  private slot = new THREE.Group();
  private handover: { t: number; from: THREE.Matrix4 } | null = null;
  private tableLight!: THREE.PointLight;
  private crtLight!: THREE.PointLight;
  private auxLight!: THREE.PointLight;
  private hiss: AudioHandle | null = null;
  private fatherHiss: AudioHandle | null = null;
  private crtHiss: AudioHandle | null = null;
  private rain: AudioHandle | null = null;
  private siren: AudioHandle | null = null;
  private warp: AudioHandle | null = null;
  /** 0..1 how hard every screen flickers now (the stairwell beat and the scare). */
  private flickerK = 0;
  /** The screens' bend on the father's set (hold still), 0..1. */
  private warpK = 0;
  private fatherDead = false;
  private crtDead = false;
  private heldBlack = 0;
  private figureWalk: { t: number; dur: number } | null = null;
  private fatherTurn: { t: number; dur: number; from: number; to: number } | null = null;
  /** Multiplier on the set's light (the closet cutscene's key, TV_KEY), eased toward tvKeyTo. */
  private tvKey = 1;
  private tvKeyTo = -1;
  /** Seconds into the mother's exit from the closet doorway (MOTHER_LEAVE), or -1. */
  private motherLeave = -1;
  /** The opening's run: a skip bumps it, so the opening's pending steps stand down. */
  private openingGen = 0;
  /** Hold-to-skip for the opening, offered once it has been seen (flat/seen.ts). */
  private skipper!: HoldToSkip;
  /** The opening's answer to a push on the move keys: offset now (m, eased back), where she stands, seconds since the last rustle. */
  private nudge = new THREE.Vector3();
  private nudgeBase = new THREE.Vector3();
  private nudgeGap = NUDGE_GAP;
  /** Where the mother kneels to her (kneelToHer: relative to where Leah stands). */
  private kneelAt = new THREE.Vector3();
  /** The crouch hint waits until the move hint has gone (she is in her room by then). */
  private crouchTaught = false;
  /** The hold's backlight is on (the 'table' light at mark hold_backlight), until the silence. */
  private backlit = false;
  /** The opening has her free to move (false while held, and once the walk starts). */
  private free = false;
  /** Her parents' soft colliders (follow them while they are seen in the living room). */
  private motherBody: BoxCollider | null = null;
  private fatherBody: BoxCollider | null = null;
  /** The blackout curtain over the hall arch (FlatScene.addArchBlanket). */
  private arch!: ArchBlanket;
  private readonly motherArchAt = this.markV('mother_arch');
  private readonly motherArchYaw = THREE.MathUtils.degToRad(this.mark('mother_arch').yaw);
  /** The p1_closet trigger's box on the floor plan (min x, min z, max x, max z), for CLOSET_FORGIVE. */
  private closetBox: [number, number, number, number] | null = null;

  constructor(ctx: GameContext) {
    super('p1', ctx, 'night');
  }

  /** A mark's position as a vector (scenes.json p1 `marks`). */
  private markV(name: string): THREE.Vector3 {
    return new THREE.Vector3(...this.mark(name).pos);
  }

  async load(): Promise<void> {
    this.buildSet();
    this.dress();
    this.buildCast();
    this.flushProps();
  }

  /** Night only: the barricade, the candles, dinner left. */
  private dress(): void {
    // the barricade: the bookcase on the front door, the sofa shoved against it, the armchair jammed
    // in, the coffee table dragged out of the way, at an angle (sets.json flat_p1)
    this.placeSet('flat_p1');
    // the blackout: a curtain nailed across the hall arch, keeping the candles out of the hall's
    // windows; her mother drags it aside at the stairwell (mark arch_blanket, a soft collider)
    this.arch = this.addArchBlanket('arch_blanket', 0);
    // every candle lit, each with its pool (sets.json flat candles); the stub on the floor by the
    // barricade is the one the father works over (lit from below)
    for (const id of Object.keys(this.candleDefs)) this.candle(id, true);
    // the real lights: the table's candles (warm), the CRT (cold); the held set's and one that moves with the beats
    // (scenes.json p1 lights: table, crt, aux; the set's own 'tv' rides on it, below)
    const lights = this.addLights(this.def.lights, { only: ['table', 'crt', 'aux'] });
    this.tableLight = lights.get('table') as THREE.PointLight;
    this.crtLight = lights.get('crt') as THREE.PointLight;
    this.auxLight = lights.get('aux') as THREE.PointLight;
  }

  private buildCast(): void {
    const ctx = this.ctx;
    this.father = this.addCast('model.father', this.fatherMark.pos, this.fatherMark.yaw, this.hasTake('model.father', 'A_Father_Strap') ? 'A_Father_Strap' : 'A_Father_Brace', 'father', 1);
    this.mother = this.addCast('model.mother', this.motherMark.pos, this.motherMark.yaw, 'A_Mother_HoldTV', 'mother', 2);
    // her body blocks Leah in the opening (soft: a brush is cloth, never a step), placed each frame
    this.motherBody = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), soft: true, name: 'mother' });
    this.fatherBody = this.collision.addBox({ min: new THREE.Vector3(), max: new THREE.Vector3(), soft: true, name: 'father' });
    this.placeBodies();
    // the father's chest set: its own static (so it can bend and die here), its halo/glint switchable
    const fs = findMesh(this.father.obj, 'screen_front');
    this.fatherScreenMesh = fs;
    if (fs) this.fatherScreen = this.liveScreen(fs, [0, 0, 0.5, 0.5], 1.0);
    this.father.obj.traverse((o) => {
      if (o.name === 'halo' || o.name === 'glint') this.fatherGlow.push(o);
    });
    // the thing behind him: the suited figure's body, stretched tall, its screens dark (no suits yet)
    this.figure = this.addModel('model.figure', this.figureMark.pos, this.figureMark.yaw);
    this.figure.scale.set(0.95, 1.3, 0.95);
    const dark = this.own(createPS1Material({ color: '#050506' }));
    this.figure.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (o.name === 'screen_front' || o.name === 'screen_back')) m.material = dark;
      if (o.name === 'halo' || o.name === 'glint') o.visible = false;
    });
    this.figure.visible = false;
    this.playIdle(this.figure);

    // the small set
    this.tv = ctx.assets.getModel('model.prop.portable_tv');
    const scr = findMesh(this.tv, 'emit_screen');
    this.tvScreen = scr ? this.liveScreen(scr, [0.5, 0, 1, 0.5], HELD_SCREEN_GAIN, HELD_SCREEN_TINT) : this.own(createPS1Material());
    this.tvLight = createLight(this.lightDef('tv')) as THREE.PointLight;
    // the light sits just off the glass, level with the case front (which it only grazes, so the
    // case never flares) and washes what faces the screen: the mother's front, Leah's face, walls
    this.lightOnSet();
    // the battery lamp: a strip on the front panel under the dials, facing her when she holds
    // the set, and a soft halo round it so it reads at 320x240 (several pixels in the hold); it
    // sits in the BATT window painted on SM_PortableTV's panel (TV_LED_AT / TV_LED_SIZE).
    this.tvLed = this.own(createPS1Material({ color: '#000000', emissive: '#58b84e', noSnap: true }));
    const led = new THREE.Mesh(new THREE.BoxGeometry(TV_LED_SIZE[0], TV_LED_SIZE[1], 0.003), this.tvLed);
    led.position.set(...TV_LED_AT);
    this.tv.add(led);
    this.tvLedHalo = this.own(createGlowMaterial('#58b84e', LED_HALO_OK, false, 'radial'));
    // a tight halo, a little past the strip: it reads at 320x240 without becoming a green blob
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(TV_LED_SIZE[0] * 1.8, TV_LED_SIZE[1] * 2.8), this.tvLedHalo);
    halo.position.set(TV_LED_AT[0], TV_LED_AT[1], TV_LED_AT[2] + 0.003);
    halo.renderOrder = 4;
    this.tv.add(halo);
    this.tv.traverse((o) => {
      o.frustumCulled = false;
    });

    // young Leah, huddled (the cutscene's stand-in body)
    this.huddle = this.addCast('model.leah_young', this.huddleMark.pos, this.huddleMark.yaw, 'A_LeahYoung_Huddle', 'youngleah', 3);
    this.huddle.obj.visible = false;

    // the first-person hold: the set in the lower frame
    this.view.add(this.slot);
    this.slot.position.copy(this.HOLD_AT);
    this.slot.rotation.set(this.HOLD_TILT, 0, 0);
    this.view.visible = false;
  }

  /**
   * The set in the mother's hands (A_Mother_HoldTV at the waist, A_Mother_KneelOffer held out
   * to Leah): it rides between her two hands, placed each frame (placeInHands), its screen
   * turned the way she faces, so a change of take never leaves it hanging off one wrist.
   */
  private tvToMother(): void {
    this.scene.add(this.tv);
    this.tvInHands = true;
    this.mother.obj.updateMatrixWorld(true);
    this.placeInHands();
    this.lightOnSet();
  }

  /** Her parents' soft colliders round their feet while they are seen in the living room; out of the way otherwise. */
  private placeBodies(): void {
    P1Scene.body(this.motherBody, this.mother.obj);
    P1Scene.body(this.fatherBody, this.father.obj);
  }

  private static body(b: BoxCollider | null, m: THREE.Object3D): void {
    if (!b) return;
    if (m.visible && m.position.z > -1) {
      b.min.set(m.position.x - BODY[0], m.position.y, m.position.z - BODY[2]);
      b.max.set(m.position.x + BODY[0], m.position.y + BODY[1], m.position.z + BODY[2]);
    } else {
      b.min.set(0, -10, 0);
      b.max.set(0, -10, 0);
    }
  }

  /** Between the mother's hands (no allocation): the base a little under the grip. */
  private placeInHands(): void {
    const m = this.mother.obj;
    const hr = m.getObjectByName('hand_r');
    const hl = m.getObjectByName('hand_l');
    if (!hr || !hl) {
      this.tv.position.set(m.position.x, 0.9, m.position.z - 0.25);
      this.tv.rotation.set(0, m.rotation.y, 0);
      return;
    }
    hr.getWorldPosition(_hr);
    hl.getWorldPosition(_hl);
    this.tv.position.set((_hr.x + _hl.x) * 0.5, (_hr.y + _hl.y) * 0.5 - 0.06, (_hr.z + _hl.z) * 0.5);
    // the screen faces Leah: the set is turned to her, as the mother shows it
    this.tv.rotation.set(0, m.rotation.y, 0);
  }

  private tvToView(): void {
    this.tvInHands = false;
    this.armsHold(0);
    this.slot.add(this.tv);
    this.tv.position.set(0, -0.08, 0);
    this.tv.rotation.set(0, 0, 0);
    this.tv.scale.set(1, 1, 1);
    // in her arms the glass faces her: its light goes out ahead of her, where she looks, so
    // the hall reads and the set's own case never flares in the lower frame
    this.view.add(this.tvLight);
    this.tvLight.position.set(0, -0.12, -0.75);
  }

  /**
   * Her arms (ViewArms, SK_LeahYoungArms) hug the set: the slot rides SOCKET_Hold (the set's
   * base centre in her grip) through A_LeahYoungArms_HoldTV; without the rig it stays on the camera.
   */
  private armsHold(raise: number): void {
    const arms = this.ctx.player.arms;
    if (this.slot.parent !== this.view && arms.rig === 'young') return;
    arms.show('young', { raise });
    void arms.play('A_LeahYoungArms_HoldTV');
    if (arms.attach(this.slot, 'SOCKET_Hold', { blend: 0, release: 'restore' })) {
      this.slot.position.set(0, -_pivot.elements[13], 0);
      this.slot.rotation.set(0, 0, 0);
    }
  }

  /** The set's light just off its glass (grazing its own case), in someone else's hands. */
  private lightOnSet(): void {
    this.tv.add(this.tvLight);
    this.tvLight.position.set(-0.03, 0.09, 0.11);
  }

  /**
   * The set in the huddled girl's arms for the closet cutscene: placed in the scene where her
   * hands hold it (not parented to her), so the cutscene can hide her body for its point-of-view
   * shots while the set, its static and its light stay: the light is the mother's key (TV_KEY).
   */
  private tvToHuddle(): void {
    this.tvInHands = false;
    this.ctx.player.arms.hide();
    const b = this.huddle.obj;
    b.updateMatrixWorld(true);
    const hr = b.getObjectByName('hand_r');
    const hl = b.getObjectByName('hand_l');
    this.scene.add(this.tv);
    if (hr && hl) {
      hr.getWorldPosition(_hr);
      hl.getWorldPosition(_hl);
      this.tv.position.set((_hr.x + _hl.x) * 0.5, (_hr.y + _hl.y) * 0.5 - 0.07, (_hr.z + _hl.z) * 0.5 + 0.02);
    } else this.tv.position.set(...this.mark('tv_rest').pos);
    this.tv.rotation.set(-0.25, b.rotation.y, 0);
    // the key: just off the glass, up toward the doorway, where the mother kneels
    this.scene.add(this.tvLight);
    this.tvLight.position.set(this.tv.position.x - 0.08, this.tv.position.y + 0.22, this.tv.position.z + 0.2);
    this.tvKey = TV_KEY;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    Object.assign(ctx.player.tuning, YOUNG);
    super.enter(ctx, spawnId);
    this.battery = new TvBattery(this.def.tvBattery ?? { walkSeconds: 13, runFactor: 4, start: 1, low: 0.45 });
    this.skipper = new HoldToSkip(ctx);
    // the player camera carries the first-person hold
    this.scene.add(ctx.player.camera);
    ctx.player.camera.add(this.view);
    ctx.renderer.grade = Math.max(ctx.renderer.grade, 0.6);
    // the beds (scenes.json p1 sounds: asset, position, level, reach)
    this.rain = this.playSound('rain', { fadeIn: 2, noCaption: true });
    this.siren = this.playSound('siren', { fadeIn: 4, noCaption: true });
    this.crtHiss = this.playSound('crt_hiss', { noCaption: true, offset: 2.1 });
    this.fatherHiss = this.playSound('father_hiss', { noCaption: true, offset: 4.4 });
    this.softLine(SOFT_LINE, this.mother.obj, MOUTH_SOFT, MOUTH_TREMOR, 2);
    ctx.cutscenes.registerActor('mother', this.mother.obj);
    ctx.cutscenes.registerActor('leah', this.huddle.obj, { atPlayer: true });
    this.on('custom', (e) => this.onCustom(e.event));
    this.on('cutscene:start', () => {
      this.view.visible = false;
    });
    this.on('dialogue:line', (e) => {
      if (e.id === 'p1_040_mother') this.kneelToHer();
    });
    this.on('dialogue:lineEnd', (e) => {
      if (e.id === 'p1_040_mother') this.startHandover();
    });
    // a set that died on an earlier visit is a fresh one now (the flag guards the closet trigger)
    ctx.flags.set('p1_tv_dead', false);
    const ct = this.def.triggers?.find((tr) => tr.id === 'p1_closet');
    if (ct && ct.shape === 'box') this.closetBox = [ct.pos[0] - ct.size[0] / 2, ct.pos[2] - ct.size[2] / 2, ct.pos[0] + ct.size[0] / 2, ct.pos[2] + ct.size[2] / 2];
    const resumed = ctx.flags.get('p1_closet_now') === true;
    if (resumed) void this.resume();
    else void this.opening();
  }

  exit(ctx: GameContext): void {
    ctx.player.camera.remove(this.view);
    this.scene.remove(ctx.player.camera);
    ctx.player.lookLimit = null;
    this.skipper.stop();
    // a hiss not handed over (a restart, QUIT TO TITLE): it was played with persist, so stop it here
    this.hiss?.stop(0.3);
    this.hiss = null;
    super.exit(ctx);
  }

  // ------------------------------------------------------------------ beats

  private async opening(): Promise<void> {
    const ctx = this.ctx;
    this.phase = 'opening';
    const gen = ++this.openingGen;
    // each step stands down once the scene has gone or the opening was skipped
    const live = (ok: boolean): boolean => ok && this.alive && gen === this.openingGen;
    this.tvToMother();
    // held while the picture comes up out of black; then the move is hers
    this.holdHer(true);
    ctx.fade.cut(1);
    void ctx.fade.to(0, FADE_IN);
    // a replay may skip the opening (seen once in this browser: flat/seen.ts)
    if (hasSeen('p1.opening')) this.skipper.start();
    if (!live(await this.wait(FADE_IN - 0.6))) return;
    // the move and the look are hers (the curtained arch, the barricade and the furniture keep
    // her in the living room): say so. The hint teaches MOVE and LOOK only: running costs the
    // set's battery (ui.json hints.move)
    if (!this.motherStep && !this.handover) this.holdHer(false);
    ctx.hud.hint('move');
    // a progression sequence: cut short, the beat goes on all the same (never stranded)
    await ctx.dialogue.play('p1_opening');
    if (!live(true)) return;
    // cut short before "Leah, baby" ended: the kneel and the hand-over still happen
    this.kneelToHer();
    this.startHandover();
    if (!live(await this.wait(1.2))) return;
    // a long silence outside
    this.rain?.setVolume(0, 3.0);
    this.siren?.setVolume(0, 2.2);
    ctx.audio.setRoomTone(0.25, 2.6);
    if (!live(await this.wait(3.6))) return;
    // the stairwell, slow and wet, behind the front door
    const st = this.playSound('stairwell', { occlusion: true });
    st.setOcclusion(0.55, 0);
    if (!live(await this.wait(ARCH_GO))) return;
    // her mother goes to the arch and drags the blackout aside: the way to the closet
    this.motherToArch();
    if (!live(await this.wait(2.5 - ARCH_GO))) return;
    this.flickerAll(0.9);
    if (!live(await this.wait(0.9))) return;
    // the father turns from the door to her
    this.turnFatherToHer(0.8);
    this.father.takes.play('A_Father_Idle', 0.6);
    if (!live(await this.wait(0.5))) return;
    void ctx.dialogue.play('p1_closet_now');
    if (!live(await this.wait(0.6))) return;
    this.skipper.stop();
    markSeen('p1.opening');
    this.toWalk();
    ctx.save.write({ scene: this.id, spawn: 'closet_now', checkpoint: 'p1_closet_now' });
  }

  /**
   * The opening holds her (the move locked as `p1:opening`: a push is answered by updateNudge)
   * or frees her in the living room. Holding starts from where she stands now.
   */
  private holdHer(on: boolean): void {
    const ctx = this.ctx;
    if (on) {
      this.free = false;
      this.nudge.set(0, 0, 0);
      this.nudgeBase.copy(ctx.player.position);
      ctx.input.lock('p1:opening', { move: true, look: false });
    } else {
      ctx.player.position.x = this.nudgeBase.x + this.nudge.x;
      ctx.player.position.z = this.nudgeBase.z + this.nudge.z;
      this.nudge.set(0, 0, 0);
      this.free = true;
      ctx.input.unlock('p1:opening');
    }
    ctx.input.moveScale = on ? 1 : OPENING_PACE;
  }

  /** The father turns from the barricade to face her, over `dur` s (0: at once). */
  private turnFatherToHer(dur: number): void {
    const f = this.father.obj.position;
    const lp = this.ctx.player.position;
    const to = unwrapNear(Math.atan2(lp.x - f.x, lp.z - f.z), this.father.obj.rotation.y);
    if (dur <= 0) {
      this.fatherTurn = null;
      this.father.obj.rotation.y = to;
    } else this.fatherTurn = { t: 0, dur, from: this.father.obj.rotation.y, to };
  }

  /**
   * A replay skips the opening (hold Interact, HoldToSkip): like a cutscene skip, a fade to
   * black, the opening's end state while black (the set in her arms, her mother aside, the
   * father turned to her, the rain and the siren gone, the checkpoint saved: "Closet. Now." is
   * the line skipped to, and the objective says it), the move handed over, a fade in. Never
   * on a first playthrough (flat/seen.ts).
   */
  private async skipOpening(): Promise<void> {
    const ctx = this.ctx;
    if (this.phase !== 'opening') return;
    const gen = ++this.openingGen;
    ctx.dialogue.stop('main');
    await ctx.fade.to(1, 0.3);
    if (!this.alive || gen !== this.openingGen || this.phase !== 'opening') return;
    this.handover = null;
    this.motherStep = null;
    this.motherMove = null;
    this.holdHer(true);
    this.tvToView();
    this.startHiss();
    const m = this.mother.obj;
    m.position.copy(this.motherArchAt);
    m.rotation.y = this.motherArchYaw;
    this.drawArch(this.arch, 1, 0);
    this.mother.takes.play('A_Mother_Idle', 0);
    this.turnFatherToHer(0);
    this.father.takes.play('A_Father_Idle', 0);
    this.rain?.setVolume(0, 0.2);
    this.siren?.setVolume(0, 0.2);
    ctx.audio.setRoomTone(0.25, 0.2);
    this.toWalk();
    ctx.save.write({ scene: this.id, spawn: 'closet_now', checkpoint: 'p1_closet_now' });
    // the end state is drawn at full black first, then the picture comes back
    if (!(await this.wait(0.1))) return;
    void ctx.fade.to(0, 0.5);
  }

  /** A restart at the checkpoint: the set already in her arms, the move free, a fresh battery. */
  private async resume(): Promise<void> {
    const ctx = this.ctx;
    this.tvToView();
    const lp = this.def.spawns?.closet_now?.pos ?? [0.12, 0, -0.55];
    this.father.obj.rotation.y = Math.atan2(lp[0] - this.fatherMark.pos[0], lp[2] - this.fatherMark.pos[2]);
    this.father.takes.play('A_Father_Idle', 0);
    this.mother.obj.visible = false;
    this.drawArch(this.arch, 1, 0);
    this.rain?.setVolume(0, 0);
    this.siren?.setVolume(0, 0);
    ctx.audio.setRoomTone(0.25, 0);
    ctx.fade.cut(1);
    void ctx.fade.to(0, 1.6);
    this.toWalk();
  }

  private toWalk(): void {
    const ctx = this.ctx;
    this.phase = 'walk';
    this.free = false;
    // the way is open (it was drawn aside before "Closet. Now."; never left across her path)
    if (this.arch.drawn < 1 && !this.arch.tween) this.drawArch(this.arch, 1, 0.6);
    ctx.input.unlock('p1:opening');
    ctx.input.moveScale = 1;
    ctx.hud.hint('move'); // once per save (a restart may not have seen it): the move and look keys or pad glyphs (ui.json hints.move)
    ctx.flags.set('p1_closet_now', true);
    if (ctx.objectives.current !== 'p1_closet') ctx.objectives.set('p1_closet');
    this.battery.reset();
    this.startHiss();
    // the moving light goes to Leah's room: the dresser candle is the way in
    const c = this.candleDefs.dresser.pos;
    this.auxLight.position.set(c[0], c[1] + 0.25, c[2] - 0.08);
    this.auxLight.color.set('#ff9a4c');
    this.auxLight.intensity = 1.0;
    this.auxLight.distance = 3.2;
  }

  private startHiss(): void {
    if (this.hiss) return;
    // persistent: it is handed over to P.2 at the end (the scene's exit stops it otherwise)
    this.hiss = this.ctx.audio.play('sfx.p1.tv', { loop: true, volume: HISS_HELD, offset: 1.3, reverb: 0.05, persist: true });
  }

  /** Whether a model asset has a take (a take added in a later art pass falls back cleanly). */
  private hasTake(id: string, take: string): boolean {
    const clips = this.ctx.assets.getModel(id).userData.animations as THREE.AnimationClip[] | undefined;
    return !!clips?.some((c) => c.name === take);
  }

  /**
   * "Leah, baby": the move is held, and she comes to her daughter wherever she stands and goes
   * down on one knee, the set held out: the authored gap (mark mother_kneel to the spawn, ~1.1 m)
   * on the line from Leah to where her mother is; nearer, she kneels where she stands (never
   * closer than KNEEL_MIN).
   */
  private kneelToHer(): void {
    if (this.phase !== 'opening' || this.motherStep) return;
    this.holdHer(true);
    const m = this.mother.obj;
    const p = this.ctx.player.position;
    const sp = this.def.spawns?.default?.pos ?? [0.12, 0, -0.55];
    const gap = Math.hypot(this.motherKneel.x - sp[0], this.motherKneel.z - sp[2]);
    let dx = m.position.x - p.x;
    let dz = m.position.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-3) {
      dx /= d;
      dz /= d;
    } else {
      dx = 0;
      dz = 1;
    }
    const at = Math.min(gap, Math.max(KNEEL_MIN, d));
    this.kneelAt.set(p.x + dx * at, this.motherKneel.y, p.z + dz * at);
    const toYaw = Math.atan2(p.x - this.kneelAt.x, p.z - this.kneelAt.z);
    this.motherStep = { t: 0, from: m.position.clone(), fromYaw: m.rotation.y, toYaw };
    this.mother.takes.play('A_Mother_KneelOffer', KNEEL_IN);
  }

  private startHandover(): void {
    if (this.handover || this.phase !== 'opening') return;
    this.tvInHands = false;
    this.tv.updateMatrixWorld(true);
    this.handover = { t: 0, from: this.tv.matrixWorld.clone() };
    this.scene.attach(this.tv);
    // her arms come up to take it
    this.armsHold(0.6);
    this.ctx.audio.play('sfx.p1.handover', { volume: 0.5, position: this.tv.getWorldPosition(_v) });
    this.startHiss();
    // her hands stay out a beat after the set has gone, then she gets up, and steps back and
    // aside, turning to the door: the father and the barricade hold the frame from here
    void this.wait(0.7).then((ok) => {
      if (ok && this.phase === 'opening') this.mother.takes.play('A_Mother_Idle', RISE);
    });
    void this.wait(ASIDE_AT).then((ok) => {
      if (!ok || this.phase !== 'opening') return;
      const m = this.mother.obj;
      this.motherMove = { t: 0, dur: ASIDE_DUR, from: m.position.clone(), to: this.motherAsideAt, fromYaw: m.rotation.y, toYaw: this.motherAsideYaw, late: true, then: null };
    });
  }

  /** The stairwell: her mother crosses to the arch and drags the curtain aside (ARCH_*). */
  private motherToArch(): void {
    const m = this.mother.obj;
    this.motherStep = null;
    this.motherMove = {
      t: 0, dur: ARCH_WALK, from: m.position.clone(), to: this.motherArchAt, fromYaw: m.rotation.y, toYaw: this.motherArchYaw, late: false,
      then: () => {
        if (this.phase !== 'opening' && this.phase !== 'walk') return;
        this.drawArch(this.arch, 1, ARCH_DRAW);
        this.ctx.audio.play('sfx.brush.fabric', { volume: ARCH_SWEEP, position: _v.set(this.arch.pivot.position.x + 0.3, 1.2, this.arch.pivot.position.z) });
      },
    };
  }

  /** Every screen in the flat stutters at once for `dur` s (sound: sfx.p1.flicker at `volume`). */
  private flickerAll(dur: number, volume = 0.8): void {
    this.flickerK = dur;
    this.ctx.audio.play('sfx.p1.flicker', { volume });
  }

  /**
   * The set died on the walk: the static cuts, the stairwell comes to the door, a fade, and the
   * checkpoint again with a fresh set. A dead set never reaches the closet (flag p1_tv_dead
   * guards its trigger, so momentum into the box after the lock starts nothing), and every
   * step stands down if the phase has moved on.
   */
  private async fail(): Promise<void> {
    const ctx = this.ctx;
    if (this.phase !== 'walk') return;
    this.phase = 'fail';
    ctx.flags.set('p1_tv_dead', true);
    ctx.input.lock('p1:fail', { move: true, look: false });
    ctx.audio.play('sfx.p1.tv.dead', { volume: 0.7 });
    this.hiss?.stop(0.05);
    this.hiss = null;
    const failing = (ok: boolean): boolean => ok && this.alive && this.phase === 'fail';
    if (!failing(await this.wait(1.4))) return;
    const st = this.playSound('stairwell_near', { occlusion: true });
    st.setOcclusion(0.25, 0);
    if (!failing(await this.wait(2.2))) return;
    if (!failing(await ctx.fade.to(1, 1.4))) return;
    if (!failing(await this.wait(0.6))) return;
    const ok = await ctx.save.restore();
    if (!ok && this.alive) void this.requestScene(this.id, { spawn: 'closet_now', fadeOut: 0 });
  }

  private onCustom(name: string): void {
    const ctx = this.ctx;
    if (name === 'p1.closet_setup') {
      this.phase = 'closet';
      ctx.player.tuning.eyeStand = SEATED_EYE;
      ctx.player.tuning.eyeCrouch = SEATED_EYE;
      const sp = this.def.spawns?.closet;
      if (sp) ctx.player.teleport(sp.pos, sp.yaw);
      this.huddle.obj.visible = true;
      this.tvToHuddle();
      this.mother.obj.visible = true;
      this.mother.obj.position.copy(this.motherCloset);
      this.mother.obj.rotation.set(0, Math.PI, 0);
      this.mother.takes.play('A_Mother_Kneel', 0);
      this.swingDoor(this.doors.closetR, 0, 0);
      this.swingDoor(this.doors.closetL, 82, 0);
      // the father takes his place at the end of the hall, his screen toward Leah's door;
      // behind him the parents' door left ajar, the bathroom's open (the way the thing goes)
      this.father.obj.position.copy(this.fatherGuard);
      this.father.obj.rotation.set(0, Math.PI, 0);
      this.father.takes.play('A_Father_Idle', 0);
      this.fatherHiss?.setPosition(_v.set(this.fatherGuard.x, 1.3, this.fatherGuard.z - 0.15));
      this.auxLight.position.set(this.fatherGuard.x, 1.15, this.fatherGuard.z - 0.32);
      this.swingDoor(this.doors.parents, 40, 0);
      this.swingDoor(this.doors.bath, 80, 0);
      this.auxLight.color.set('#a4c6e4');
      this.auxLight.intensity = 0.7;
      this.auxLight.distance = 2.4;
      this.hiss?.setVolume(HISS_HELD * 0.8, 0.5);
    } else if (name === 'p1.closet_close') {
      // A skip applies this emit as end state, at full black (CutsceneSystem: the picture is
      // fully black before the end state lands): the door is already shut and she is already
      // gone, at once, the same as the played cutscene leaves them (ART r4 #2)
      if (ctx.cutscenes.playing === 'p1_closet' && ctx.fade.level >= 0.99) {
        this.closetShut();
        return;
      }
      // she shuts it all the way but for a finger's width; it settles open to the crack later
      this.swingDoor(this.doors.closetL, CLOSET_SHUT_DEG, CLOSET_SHUT);
      this.tvKeyTo = TV_KEY_SHUT;
      // the door shut, she gets up and goes: a dark shape leaving the crack (then hidden)
      void this.wait(MOTHER_LEAVE_AT).then((ok) => {
        if (!ok || this.motherLeave === -2) return;
        this.mother.takes.play('A_Mother_Idle', 1.0);
        this.motherLeave = 0;
      });
    } else if (name === 'p1.hold_still') {
      void this.holdStill();
    } else if (name === 'p1.hall') {
      // she has gone on ahead of her mother: the mother is next seen at the closet
      if (!this.inView(this.mother.obj, 1.0)) this.mother.obj.visible = false;
    }
  }

  /**
   * The closet cutscene's end state at once (its skip): the left leaf near shut, the set's key
   * down with it, the mother gone from the doorway (hidden at her `mother_gone` mark), her
   * pending exit cancelled.
   */
  private closetShut(): void {
    this.swingDoor(this.doors.closetL, CLOSET_SHUT_DEG, 0);
    this.tvKeyTo = TV_KEY_SHUT;
    this.motherLeave = -2;
    const m = this.mother.obj;
    m.position.copy(this.motherGone);
    m.visible = false;
    this.mother.takes.play('A_Mother_Idle', 0);
  }

  private async holdStill(): Promise<void> {
    const ctx = this.ctx;
    this.phase = 'hold';
    ctx.input.lock('p1:closet', { move: true, look: false });
    ctx.player.lookLimit = CRACK_LOOK;
    // the set stays in her lap where the cutscene left it (in her arms, below the frame): no
    // first-person hold here, so nothing covers the crack (ART / FEEL r4 #1)
    this.ctx.player.arms.hide();
    this.view.visible = false;
    if (this.tv.parent !== this.scene) this.scene.attach(this.tv);
    // shut in, the set's glow stays inside with her: dim and cold, thrown back over the coats
    // (HOLD_TV_LIGHT), so the leaves' inner faces stay at the closet's dark and the crack is
    // the only bright thing in the frame
    this.scene.add(this.tvLight);
    this.tvLight.position.set(this.tv.position.x + HOLD_TV_LIGHT[0], this.tv.position.y + HOLD_TV_LIGHT[1], this.tv.position.z + HOLD_TV_LIGHT[2]);
    this.tvKey = HOLD_TV_KEY;
    this.tvKeyTo = -1;
    this.huddle.obj.visible = false;
    for (let i = 0; i < this.scene.children.length; i++) {
      const a = this.scene.children[i] as THREE.AmbientLight;
      if (a.isAmbientLight) a.intensity *= HOLD_AMBIENT;
    }
    // down the hall: the candle in her parents' room behind the way the thing will come (the
    // backlight it is seen against), and his chest set strong enough to light the walls round him
    const bl = this.mark('hold_backlight').pos;
    this.tableLight.position.set(bl[0], bl[1], bl[2]);
    this.tableLight.distance = BACKLIGHT_RANGE;
    this.backlit = true;
    this.auxLight.distance = GUARD_RANGE;
    // the beats (scenes.json p1 beats.hold_still), in time order, on game time
    const beats = this.def.beats?.hold_still ?? [];
    let t = 0;
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (b.t > t) {
        if (!(await this.wait(b.t - t))) return;
        t = b.t;
      }
      this.holdBeat(b, beats[i + 1]);
    }
  }

  /** One beat of the hold-still timeline (`next`: the beat after it, whose time some beats ease toward). */
  private holdBeat(b: BeatDef, next: BeatDef | undefined): void {
    const ctx = this.ctx;
    const dur = b.duration ?? 0;
    switch (b.id) {
      case 'door_crack':
        // the door, not latched, eases back to its crack: the strip of hall light she watches through
        this.swingDoor(this.doors.closetL, CRACK_DEG, dur);
        this.playSound('door_crack', { noCaption: true });
        break;
      case 'floorboard':
        this.playSound('floorboard');
        break;
      case 'screen_bends':
        // his screen bends
        this.warpK = 0.001;
        this.warp = ctx.audio.play('sfx.p1.warp', { loop: true, volume: 0.0, position: _v.set(this.fatherGuard.x, 1.3, this.fatherGuard.z - 0.15), refDistance: 1.5 });
        this.warp.setVolume(WARP_VOL, dur);
        break;
      case 'figure_crosses':
        // something tall crosses the hall behind him, out of the parents' room, into the bathroom
        this.figure.position.copy(this.figureFrom);
        this.figure.rotation.set(0, Math.atan2(this.figureTo.x - this.figureFrom.x, this.figureTo.z - this.figureFrom.z), 0);
        this.figure.visible = true;
        this.figureWalk = { t: 0, dur };
        break;
      case 'father_turns':
        this.fatherTurn = { t: 0, dur, from: this.father.obj.rotation.y, to: 0.05 };
        break;
      case 'flicker':
        // the scare (dread, not a jump): every TV in the flat flickers at once, harder and harder...
        this.flickerAll(dur);
        this.warp?.setVolume(WARP_PEAK, (next ? next.t - b.t : 1.2) * 0.8);
        break;
      case 'silence':
        // ...and cuts to silence: every screen black, every hiss gone, the room tone with them, her
        // own set too, for a breath. When it comes back his static has stopped and he is gone.
        this.heldBlack = dur;
        this.fatherDead = true;
        this.crtDead = true;
        this.father.obj.visible = false;
        this.figure.visible = false;
        this.snuff('hall');
        this.warp?.stop(0.02);
        this.fatherHiss?.stop(0.02);
        this.crtHiss?.stop(0.02);
        this.auxLight.intensity = 0;
        this.crtLight.intensity = 0;
        this.backlit = false;
        this.tableLight.intensity = 0;
        // not digital zero (that reads as a dropout): the room's air, barely (SILENCE_AIR)
        ctx.audio.setRoomTone(SILENCE_AIR, 0.05);
        break;
      case 'groan':
        // in the silence, one floorboard takes a weight where he stood: low, slow, far down the hall
        ctx.audio.play('sfx.p1.creak', { position: _v.set(this.fatherGuard.x, 0.1, this.fatherGuard.z), refDistance: 1.5, volume: 0.5, rate: 0.5, noCaption: true });
        break;
      case 'scream': {
        // the living room, through the hall and Leah's door: loud, dulled by the walls
        const scream = this.playSound('scream', { occlusion: true });
        scream.setOcclusion(SCREAM_OCCLUSION, 0);
        break;
      }
      case 'black':
        // then nothing: only her TV, hissing in her arms. The screen holds on the crack; cut to black,
        // and the hiss goes on over the black into P.2 (handed over: it never waits on the load)
        this.phase = 'end';
        ctx.fade.cut(1);
        break;
      case 'to_p2':
        if (this.hiss) {
          handOver(ctx, HISS_BRIDGE, this.hiss, 'p2');
          this.hiss = null;
        }
        void this.advance({ fadeOut: 0 });
        break;
      default:
        console.warn(`[p1] unknown hold_still beat "${b.id}"`);
    }
  }

  /**
   * While the opening holds her (the fade in, her mother kneeling and handing her the set), a
   * push on the move keys gets an answer (FEEL r4 #6): her weight shifts a couple of centimetres
   * toward it, eased out and back (the view goes with it), and her pyjamas rustle on a fresh push
   * (at most every NUDGE_GAP s). The move lock stays until the set is in her arms. Keyboard only (a locked pad stick reads as zero in Input.getMove).
   * Unreal: an input action bound while the opening's move lock is held, driving a small
   * additive offset on the camera and a cue.
   */
  private updateNudge(dt: number, ctx: GameContext): void {
    const input = ctx.input;
    // the move keys while the move is locked (Input.getMove reads zero under a lock)
    const fwd = (input.isDown(MOVE_KEYS[0]) ? 1 : 0) - (input.isDown(MOVE_KEYS[1]) ? 1 : 0);
    const side = (input.isDown(MOVE_KEYS[3]) ? 1 : 0) - (input.isDown(MOVE_KEYS[2]) ? 1 : 0);
    const pushing = fwd !== 0 || side !== 0;
    const yaw = ctx.player.yaw;
    let tx = 0;
    let tz = 0;
    if (pushing) {
      const len = Math.hypot(fwd, side);
      // forward is -z at yaw 0 (the camera's look), right is +x
      tx = ((-Math.sin(yaw) * fwd + Math.cos(yaw) * side) / len) * NUDGE;
      tz = ((-Math.cos(yaw) * fwd - Math.sin(yaw) * side) / len) * NUDGE;
    }
    this.nudgeGap += dt;
    if (pushing && this.nudge.lengthSq() < 1e-6 && this.nudgeGap >= NUDGE_GAP) {
      this.nudgeGap = 0;
      ctx.audio.play('sfx.brush.fabric', { volume: 0.45, position: ctx.player.position });
    }
    const k = 1 - Math.exp(-(pushing ? 5 : 3.5) * dt);
    this.nudge.x += (tx - this.nudge.x) * k;
    this.nudge.z += (tz - this.nudge.z) * k;
    const pp = ctx.player.position;
    pp.x = this.nudgeBase.x + this.nudge.x;
    pp.z = this.nudgeBase.z + this.nudge.z;
  }

  /** Leah's feet (x, z) within CLOSET_FORGIVE of the p1_closet trigger's box. */
  private nearCloset(x: number, z: number): boolean {
    const b = this.closetBox;
    if (!b) return false;
    const ex = x < b[0] ? b[0] - x : x > b[2] ? x - b[2] : 0;
    const ez = z < b[1] ? b[1] - z : z > b[3] ? z - b[3] : 0;
    return ex * ex + ez * ez <= CLOSET_FORGIVE * CLOSET_FORGIVE;
  }

  private inView(obj: THREE.Object3D, margin: number): boolean {
    const cam = this.ctx.player.camera;
    obj.getWorldPosition(_v);
    _v.y += 1.0;
    _v.project(cam);
    return Math.abs(_v.x) < margin && Math.abs(_v.y) < margin && _v.z < 1;
  }

  // ------------------------------------------------------------------ frame

  update(dt: number, ctx: GameContext): void {
    this.updateSet(dt, ctx);
    const t = this.time;
    const p = ctx.player;
    const calm = ctx.settings.get('reduceFlashing');

    if (this.phase === 'opening') {
      if (this.skipper.update(dt)) void this.skipOpening();
      if (this.free) this.nudgeBase.copy(p.position);
      else this.updateNudge(dt, ctx);
    }
    // the battery: drains only while she moves (the walk), never in a cutscene; within reach
    // of the closet it cannot die (CLOSET_FORGIVE: reaching safety forgives)
    if (this.phase === 'walk') {
      const v = p.velocity;
      const moving = v.x * v.x + v.z * v.z > 0.04;
      this.battery.update(dt, moving, p.state.running, this.nearCloset(p.position.x, p.position.z) ? CLOSET_FLOOR : 0);
      if (this.battery.dead) void this.fail();
      else if (this.battery.low) ctx.hud.hint('battery'); // once per save (ui.json hints.battery)
      // hiding is taught where it belongs: in her room, the closet ahead, once the move hint has
      // gone (ui.json hints.crouch: the crouch key, "Crouch to hide.")
      else if (!this.crouchTaught && p.position.z < -4.8 && ctx.hud.hintShown === null) {
        this.crouchTaught = true;
        ctx.hud.hint('crouch');
      }
    }
    // the mother steps in to Leah and kneels (KNEEL_IN), the set riding in her hands
    if (this.motherStep) {
      const ms = this.motherStep;
      ms.t += dt;
      const u = Math.min(1, ms.t / KNEEL_IN);
      const e = u * u * (3 - 2 * u);
      this.mother.obj.position.lerpVectors(ms.from, this.kneelAt, e);
      let dy = ms.toYaw - ms.fromYaw;
      if (dy > Math.PI) dy -= Math.PI * 2;
      else if (dy < -Math.PI) dy += Math.PI * 2;
      this.mother.obj.rotation.y = ms.fromYaw + dy * e;
      if (u >= 1) this.motherStep = null;
    }
    if (this.motherMove) {
      const ma = this.motherMove;
      ma.t += dt;
      const u = Math.min(1, ma.t / ma.dur);
      const e = u * u * (3 - 2 * u);
      this.mother.obj.position.lerpVectors(ma.from, ma.to, e);
      // stepping aside she backs away still facing her daughter, and only then turns (late)
      const w = ma.late ? Math.max(0, (u - 0.45) / 0.55) : Math.min(1, u * 1.6);
      let dy = ma.toYaw - ma.fromYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.mother.obj.rotation.y = ma.fromYaw + dy * w * w * (3 - 2 * w);
      if (u >= 1) {
        const then = ma.then;
        this.motherMove = null;
        then?.();
      }
    }
    if (this.tvInHands) this.placeInHands();
    this.placeBodies();
    // the mother stays behind, out of sight, once Leah heads for her room
    if (this.phase === 'walk' && this.mother.obj.visible && p.position.z < -1.4 && !this.inView(this.mother.obj, 1.05)) this.mother.obj.visible = false;

    // the hand-over: the set slides from her mother's hands into her arms
    if (this.handover) {
      const h = this.handover;
      h.t += dt;
      const u = Math.min(1, h.t / 0.9);
      const e = u * u * (3 - 2 * u);
      this.view.visible = true;
      this.slot.updateMatrixWorld(true);
      _m.copy(this.slot.matrixWorld).multiply(_pivot);
      _m.decompose(_to, _tq, _s);
      h.from.decompose(_v, _q, _s);
      this.tv.position.lerpVectors(_v, _to, e);
      this.tv.quaternion.slerpQuaternions(_q, _tq, e);
      if (u >= 1) {
        this.handover = null;
        this.tvToView();
        // the set is hers: the move comes back
        if (this.phase === 'opening') this.holdHer(false);
      }
    }
    // the view model shows in first person only
    if (this.phase !== 'closet' && !this.handover) this.view.visible = ctx.activeCamera === p.camera && this.tv.parent === this.slot;

    // the set breathes with her: a slow sway, the step bob
    if (this.tv.parent === this.slot && this.slot.parent === this.view) {
      const bob = Math.sin(p.gaitPhase * Math.PI * 2) * 0.006;
      this.slot.rotation.set(this.HOLD_TILT + Math.sin(t * 1.4) * 0.012, Math.sin(t * 0.9) * 0.02, Math.sin(t * 1.1) * 0.01);
      this.slot.position.y = (this.phase === 'hold' ? this.HOLD_AT.y - 0.06 : this.HOLD_AT.y) + bob + Math.sin(t * 1.4) * 0.002;
    }

    // ---- screens: flicker, the battery, the warp, death
    let fk = 1;
    if (this.flickerK > 0) {
      this.flickerK = Math.max(0, this.flickerK - dt);
      if (calm) fk = 0.45 + 0.35 * Math.sin(this.flickerK * 9);
      else fk = Math.floor(t * 17) % 3 === 0 ? 0.05 : Math.floor(t * 23) % 2 ? 1.5 : 0.35;
      ctx.renderer.setStatic('p1.flicker', calm ? 0.04 : 0.18 * (fk > 1 ? 1 : 0.4));
    } else ctx.renderer.setStatic('p1.flicker', 0);
    let held = 1;
    if (this.heldBlack > 0) {
      this.heldBlack = Math.max(0, this.heldBlack - dt);
      held = 0;
      fk = 0;
    }
    const b = this.phase === 'walk' || this.phase === 'fail' ? this.battery.brightness(t, calm) : 1;
    const k = this.flicker();
    this.tvScreen.userData.staticGain = HELD_SCREEN_GAIN * b * fk * held;
    if (this.tvKeyTo >= 0) {
      // the closing door comes between the set and her face: the key follows the leaf's angle
      const d = this.doors.closetL.deg;
      this.tvKey = this.tvKeyTo + (TV_KEY - this.tvKeyTo) * Math.min(1, Math.max(0, (d - 4) / 46));
    }
    if (this.motherLeave >= 0) {
      this.motherLeave += dt;
      const u = Math.min(1, this.motherLeave / MOTHER_LEAVE);
      const e = u * u * (3 - 2 * u);
      this.mother.obj.position.lerpVectors(this.motherCloset, this.motherGone, e);
      this.mother.obj.rotation.y = Math.PI + e * 2.2;
      if (u >= 1) {
        this.motherLeave = -1;
        this.mother.obj.visible = false;
      }
    }
    this.tvLight.intensity = this.tvPower * this.tvKey * b * fk * held * (0.85 + 0.6 * (k - 0.82));
    if (this.hiss) this.hiss.setVolume(HISS_HELD * (b > 0.2 ? 0.6 + 0.4 * b : 0.15) * (held > 0 ? 1 : 0), 0.03);
    // the battery lamp: green; amber, blinking, once low; red, blinking faster, near empty.
    // Calm (reduce flashing): a slow smooth pulse instead of the on/off blink.
    const lvl = this.battery.level;
    const led = this.tvLed;
    let on = 1;
    let haloK = LED_HALO_WARN;
    if (lvl <= 0) {
      led.emissive.copy(LED_OFF);
      on = 0;
    } else if (lvl < this.battery.def.low * 0.45) {
      on = calm ? 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * 0.6) : Math.floor(t * LED_BLINK_EMPTY * 2) % 2 ? 1 : 0;
      led.emissive.copy(LED_DIM).lerp(LED_RED, on);
    } else if (this.battery.low) {
      on = calm ? 0.75 + 0.25 * Math.sin(t * Math.PI * 2 * 0.5) : Math.floor(t * LED_BLINK_LOW * 2) % 2 ? 1 : 0.12;
      led.emissive.copy(LED_AMBER).multiplyScalar(on);
    } else {
      led.emissive.copy(LED_GREEN);
      haloK = LED_HALO_OK;
    }
    this.tvLedHalo.emissive.copy(led.emissive);
    this.tvLedHalo.opacity = haloK * on * held;
    if (held === 0) led.emissive.setScalar(0);

    if (this.fatherScreen) {
      let g = this.fatherDead ? 0 : fk;
      if (this.warpK > 0 && !this.fatherDead) {
        this.warpK = Math.min(1, this.warpK + dt / 6);
        const w = this.warpK;
        // the picture bends: it swells and sags, rolls dark, a slow wrongness (calm: no sudden drops)
        g *= 1 + 0.5 * w * Math.sin(t * 2.3) * Math.sin(t * 0.7) - (calm ? 0 : (Math.floor(t * 9) % 5 === 0 ? 0.6 * w : 0));
        const fsm = this.fatherScreenMesh;
        if (fsm) fsm.scale.set(1 + 0.05 * w * Math.sin(t * 5.1), 1 - 0.07 * w * Math.sin(t * 3.3 + 1), 1);
      }
      this.fatherScreen.userData.staticGain = g;
      const glow = !this.fatherDead && g > 0.3;
      for (let i = 0; i < this.fatherGlow.length; i++) this.fatherGlow[i].visible = glow;
    }
    if (this.crtScreen) this.crtScreen.userData.staticGain = this.crtDead ? 0 : fk;
    if (!this.crtDead) this.crtLight.intensity = 1.2 * fk * (0.8 + 0.8 * (k - 0.82));
    // the candles' light gutters with their flames
    const gut = 0.86 + (calm ? 0.25 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + (calm ? 0 : 0.06 * Math.sin(t * 23.1)));
    // the opening: the barricade candle (it gutters, it does not flicker with the screens)
    if (this.phase === 'opening' || this.phase === 'walk') this.auxLight.intensity = this.phase === 'opening' ? 0.95 * gut : 1.0;
    // at the hold his chest set lights the hall round him; its bend swells and sags on the walls
    if (this.phase === 'hold' && !this.fatherDead) this.auxLight.intensity = GUARD_LIGHT * fk * (this.warpK > 0 ? 0.62 + 0.38 * Math.sin(t * 2.3) : 1);
    if (this.backlit) this.tableLight.intensity = BACKLIGHT_POWER * gut;
    else if (!this.fatherDead) this.tableLight.intensity = 1.5 * gut;

    // ---- the figure and the father's turn
    if (this.figureWalk) {
      const w = this.figureWalk;
      w.t += dt;
      const u = Math.min(1, w.t / w.dur);
      this.figure.position.lerpVectors(this.figureFrom, this.figureTo, u * u * (3 - 2 * u) * 0.4 + u * 0.6);
      if (u >= 1) {
        this.figureWalk = null;
        this.figure.visible = false;
      }
    }
    if (this.fatherTurn) {
      const f = this.fatherTurn;
      f.t += dt;
      const u = Math.min(1, f.t / f.dur);
      const e = u * u * (3 - 2 * u);
      this.father.obj.rotation.y = f.from + (f.to - f.from) * e;
      if (u >= 1) this.fatherTurn = null;
    }
  }

  /**
   * The view model hangs off the player camera, outside this.scene, and the set may sit in it
   * (young Leah's arms): put both back under the scene before BaseScene.dispose traverses it,
   * so their own geometry (the LED, the screen's remapped copy) is freed. It leaked two GPU
   * geometries per battery-death restart (ENG r1 #3; smoke: gpuMemory reloads P.1).
   */
  dispose(): void {
    this.view.removeFromParent();
    this.scene.add(this.view);
    if (this.tv && !this.tv.parent) this.scene.add(this.tv);
    super.dispose();
  }
}
