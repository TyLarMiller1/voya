import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';
import { createLight } from '../rendering/lighting';
import { FlatScene, type ArchBlanket } from './flat/FlatScene';
import { Takes, findMesh } from './flat/cast';
import { TvBattery } from './flat/tvBattery';
import { BatteryLamp } from './flat/batteryLamp';
import { CrackLight } from './flat/crackLight';
import { handOver } from './flat/bridge';
import { HoldToSkip } from './flat/holdSkip';
import { hasSeen, markSeen } from './flat/seen';
import { Glance } from './flat/glance';
import type { BeatDef } from '../data/schema';
import type { Action } from '../core/Input';
import type { BoxCollider } from '../core/Collision';
import type { ArmsCarry } from '../player/ViewArms';

/**
 * P.1 "The TV Night" (script.md P.1): young Leah, nine, in the family flat eighteen
 * years before the story. First person; the tutorial of moving, looking, hiding and
 * keeping a small TV on.
 *
 * Beats (game time; the numbers are the scene's own pacing, the words are dialogue.json):
 *  1. Opening, out of black (fadeIn 0: the scene fades itself in over tuning fadeIn s). Leah
 *     stands by the hall arch. Candlelight: the key is one low candle on the coffee
 *     table dragged to the barricade (sets.json flat candles.barricade, the 'aux' light, the
 *     bake barricade_stub), in frame from where she stands: a warm pool on the table, the
 *     barricade and her father's front; her mother stands behind it (mark mother, ~2 m off), so
 *     its light falls on her face from below and her far cheek falls off into blue-black (the
 *     set in her hands kept low, tuning handsTvKey); everything past ~2 m falling to blue-black (the flat's
 *     night fill, FlatScene NIGHT_FILL); the dinner table's two candles a second, smaller pool;
 *     the parents' sets the only cool light. The father hunches over the barricade against the
 *     front door with an old set belted to his chest, the mother holds the small portable TV.
 *     The picture comes up on her mother's face; while the opening plays a soft look-at turns
 *     Leah's eyes to whoever speaks once the player has left the look alone for tuning gazeIdle
 *     (updateGaze: never against the player's own look or step); on "Leah,
 *     baby" the look-at skips that wait for tuning handoverPull s, so her mother's face is in the
 *     frame for the hand-over from any heading. The move hint (WASD MOVE / MOUSE
 *     LOOK) comes in the calm a beat after the move is hers (tuning moveHintDelay) and goes once
 *     she has walked ~1 m and looked round, after 6 s, or at once when the dread begins; never
 *     over a scare or the run to the closet (updateMoveHint).
 *     Her free time means something: two things in the room answer her, in the
 *     script's stage directions and with no words of hers (scenes.json p1 interactables, sound
 *     and caption only): the living room's CRT, turned up ("They don't like the noise": its hiss
 *     and picture swell and stay up), and the barricade ("Furniture pushed against the door":
 *     pushed, it creaks and holds, the chair on top judders). p1_opening is not a progression
 *     sequence, so their prompts are not held while the family talks (neither plays a line).
 *     As the picture comes up the move is hers, at a frightened child's pace
 *     (tuning openingPace), in a living
 *     room closed by what is in it: the blackout curtain nailed across the hall arch ("Lights
 *     off. Every one of them.": SM_Flat_ArchBlanket at mark `arch_blanket`, a soft collider,
 *     FlatScene.addArchBlanket), the barricade on the front door, the furniture, the candle's
 *     table and her parents' bodies (soft colliders that follow them,
 *     placeBodies). Every place she stops has a visible thing stopping her. p1_opening plays
 *     wherever she stands; on "Leah, baby..." the move is held (owner `p1:opening`, a push is
 *     answered with a weight shift, updateNudge) and the mother crosses to her and kneels to her
 *     eye line (A_Mother_KneelOffer, the set held out in both hands); at the line's end she
 *     puts it in Leah's arms (it slides into the first-person hold), the move comes back, and
 *     she rises (A_Mother_Idle), then steps back and aside (motherMove to mark mother_aside)
 *     so the father strapping his set over the barricade candle (A_Father_Strap, mark father)
 *     holds the frame.
 *  2. "A long silence outside": the rain and the far siren drop out, the room tone with them;
 *     then the wet steps on the stairwell behind the front door (occluded); her mother goes to the
 *     arch (mark mother_arch) and drags the curtain aside to the jamb (tuning arch*); every TV in the
 *     flat flickers at once, the father turns: "Closet. Now." Objective p1_closet, flag
 *     p1_closet_now, a checkpoint save (spawn closet_now). The move is free.
 *  3. The walk: hall, Leah's room, the closet (her clothes hang across its mouth from her own rail
 *     at eye height: she stops against them standing and crawls in under the hems; the crouch
 *     hint comes back whenever she stands pressed against them, updateWalkHints). The TV battery (scenes.json tvBattery, see
 *     flat/tvBattery.ts) drains while she moves, never while she stands still; low, the
 *     static falters (screen, its light, the hiss, the battery lamp). Tuned so a
 *     careful walk on the shortest route (~7.2 s) ends at ~0.67, far above `low` 0.4, with
 *     ~6 s of looking round before the falter; a straight run (runFactor 5.5) arrives
 *     faltering at ~0.25 and a run with a detour kills it: a real, fair risk (the move hint
 *     teaches MOVE and LOOK only). If it dies: the static cuts, the stairwell again, a fade,
 *     and a gentle restart at the checkpoint with a fresh battery (save.restore; the opening
 *     is not replayed: flag p1_closet_now). Reaching the closet forgives: within
 *     tuning closetForgive of the p1_closet box the set cannot die (TvBattery floor), and a set
 *     already dead cannot start the cutscene (flag p1_tv_dead guards the trigger; fail()
 *     stands down if the phase moved on).
 *  4. The trigger p1_closet plays cutscene p1_closet, three shots from inside the closet: Leah's
 *     point of view (her body hidden, the set placed where she holds it) up at her mother
 *     kneeling in the doorway, framed by the door leaves; a single on her face for "I love you";
 *     the leaf closing across her face from Leah's eyes, then a glide into them (sitting, eye
 *     0.72 m). Her key is Leah's set, from below, cold, flickering with the static (tuning tvKey);
 *     it follows the closing leaf down (tvKeyShut). On that line her mouth barely moves and
 *     trembles (MOUTH_*, over BaseScene's lip flap). With the door shut she gets up and goes, a
 *     shadow past the crack (tuning motherLeave*). Hand-over: objective p1_still, emit p1.hold_still.
 *  5. Hold still (scenes.json p1 beats.hold_still): the move locked (`p1:closet`), the look limited to the
 *     crack (PlayerController.lookLimit: she can look away, at the closet wall or her TV). The
 *     emit puts her body on the closet seat facing the crack (yaw pi, pitch 0) before the
 *     cutscene's "first" glide begins, so the glide lands on the composed crack view whatever
 *     the eyes held before. While the figure crosses, a look left alone is drawn
 *     back to the crack (updateCrackPull, tuning crackPull*; ends at the player's first look).
 *     Down the hall her father stands guard over the hall candle; a floorboard; his screen
 *     bends; something tall crosses the living room behind him; he turns to it. The scare
 *     (dread, no sting): every TV in the flat flickers at once, then everything cuts to
 *     silence, every screen black, her own set too for a breath; when it comes back his static
 *     has stopped and he is gone, the hall candle with him. One low floorboard in the silence.
 *     The mother screams "Leah!" once, off screen. Then nothing: only Leah's TV hisses in her
 *     arms. The view holds on the crack, a hard cut to black, and the hiss goes on over the
 *     black into P.2 (played with `persist` and handed over: flat/bridge.ts).
 *     Mix: the scream is the loudest thing in the scene, a few dB over the dialogue, never a
 *     sting (through the wall: occluded, scenes.json p1 sounds.scream; the measured mix at tuning screamOcclusion).
 * The battery lamp: flat/batteryLamp.ts (green; amber, blinking, once low; red near empty).
 * The crack's light at the hold: flat/crackLight.ts.
 * REDUCE FLASHING: the flickers dim and swell instead of strobing; no screen static spike.
 * Unreal: one Level Sequence per cutscene (p1_closet in cutscenes.json); beat 5 is the data
 * timeline beats.hold_still (DT_Beats: an event track keyed at each beat's time); beats 1-2 are
 * a Sequence driven from the level blueprint with the timings of scenes.json p1 `tuning`. The
 * blocking is scenes.json p1 `marks` (DT_Marks); the set is sets.json flat + flat_p1.
 */

/**
 * The scene's design numbers (timings, distances, speeds, levels) are data: scenes.json p1
 * `tuning` (DT_SceneTuning, units and notes there), read once into `this.tune` (P1Scene.tune).
 * What stays here is rendering and animation feel.
 */
/** Young Leah: a nine-year-old's body (PlayerController tuning; her speeds are tuning youngWalk / youngRun / youngCrouch). */
const YOUNG = {
  eyeStand: 1.18,
  eyeCrouch: 0.78,
  radius: 0.22,
  stepHeight: 0.24,
  strideWalk: 0.5,
  strideRun: 0.92,
  strideCrouch: 0.38,
  bobAmount: 0.026,
};
/**
 * The view through the crack: centred down the hall (+z), how far she can turn, and look up/down
 * (not down into her lap: the set lies there out of the frame).
 */
const CRACK_LOOK = { yaw: Math.PI, yawRange: 0.62, pitchMin: -0.45, pitchMax: 0.32, soft: 0.14 };
/**
 * The hold (the crack must read). Her face is at the
 * crack, seated (scenes.json p1 spawn `closet`: her eye 20 cm behind the hinge line, far enough
 * that the leaves' panels, grain and stickers read). The two leaves, not latched, ease back
 * open (tuning crackDeg / crackDegRight): a strip of hall about a quarter of the frame wide
 * between two leaves she can see are doors. The set lies in her lap below the frame; its light
 * (holdTvKey of its power, holdTvLightY / holdTvLightZ: low, just inside the leaves) licks cold
 * and flickering up the leaves' inner faces from the crack outward (the leaves are tessellated
 * so the Gouraud falloff shows), and a thin warm rim of the hall's candlelight catches each
 * crack lip (flat/crackLight.ts: tuning rimWarm, lickCold). Measured in the 320x240 PS1 pass
 * (mean luma, rows 60-180): see scripts/smoke.cjs prologueCandleCarryAndInserts.
 */
/** The crack's colours: the hall's candlelight on the lips, her set's static licking up the leaves. */
const RIM_WARM = '#ffae62';
const LICK_COLD = '#9cc4e8';
/** Her parents' bodies as soft colliders while they are in the living room (half extents, m). */
const BODY: [number, number, number] = [0.2, 1.62, 0.2];
/**
 * The movement keys as Input tracks them (forward, back, left, right): Input.isDown reads its
 * held-key set, which holds the movement keys too (its Action type names only the buttons).
 */
const MOVE_KEYS = ['forward', 'back', 'left', 'right'] as unknown as readonly [Action, Action, Action, Action];
/** The held set's static: a cool CRT blue-white (a pure white read as a lamp), and its gain at full battery. */
const HELD_SCREEN_TINT = '#c8dcf0';
const HELD_SCREEN_GAIN = 0.95;
/**
 * "I love you so much": the mother's mouth barely moves (her voice is breaking, she will not cry
 * in front of her): the line's syllables at MOUTH_SOFT of the full flap, a tremor under them.
 */
const MOUTH_SOFT = 0.14;
const MOUTH_TREMOR = 0.045;
const SOFT_LINE = 'p1_080_mother';
/**
 * The opening's blocking (P.1 beat 1): the father at the barricade, three-quarters to Leah, over
 * the candle on the coffee table dragged to it (mark father; A_Father_Strap: cinching the belts,
 * pressing the tape down); after the hand-over the mother rises and steps back and aside toward
 * the window (mark mother_aside, facing the door), so the father, the barricade and the
 * flickering sets hold the frame for the stairwell beat and "Closet. Now."
 *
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
/** Her set's hiss, handed over to P.2 (flat/bridge.ts). */
const HISS_BRIDGE = 'flat.hiss';
/** The opening's look-at: the face sits this far (m) over the head bone; the look eases in over this many seconds. */
const GAZE_FACE_UP = 0.07;
const GAZE_EASE_IN = 1.0;
/** The kneel's own last step (m): she walks to this short of her kneeling place, then steps down into it. */
const KNEEL_LAST_STEP = 0.18;
/**
 * The teaching hints (ui.json hints `move`, `crouch`) are one-shot per save in Hud.hint (a story
 * flag `hint_<id>`); a hint that must come back when she is stuck again clears that flag first
 * (P1Scene.hintAgain). The closet's mouth: her own rail across it (SM_Flat_ClosetInside, tuning
 * railZ), her clothes hanging from it to a hem at ~1 m, so standing she stops against a curtain
 * of clothes at eye height and the gap under the hems is the way in; pressed against it standing
 * for tuning railStuckFor s (within tuning railStuck of where the clothes stop her), the crouch
 * hint comes back, every time.
 */
/**
 * P.1's mix, BS.1770 at AudioSystem.outputNode, default volumes (headless run, 100 ms
 * blocks; L = the mean K-weighted level over the window): the opening's lines sit at L -16.5..-18.4,
 * M -12.7..-14.5. The dread cues stand clear of the room: the stairwell (scenes.json p1
 * sounds.stairwell 2.2, stairwell_near 2.6; +6 dB) L -30.7 / M -26.9 over a silence bed of
 * L -34.3 / M -34.1; the father's screen bend (tuning warpVol, warpPeak; the warp +11 dB, it sat
 * ~10 dB under the hold's hiss bed) lifts the hold from L -34.4 to about -31.4; the flicker M -17.8.
 * The mother's scream (from the living room through the hall and Leah's door, voice bus) is the
 * loudest thing in P.1, never a sting: sounds.scream 3.9 (was 2.3), occluded tuning
 * screamOcclusion, M -8.6 LUFS and L(3 s) -13.6, ~4 LU over the dialogue, peak -2.2 dBFS (under
 * the output ceiling, -1; the jump-scare sting stays ~3 LU over it at M -5.6).
 */
type Phase = 'opening' | 'walk' | 'closet' | 'hold' | 'end' | 'fail';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _to = new THREE.Vector3();
const _tq = new THREE.Quaternion();
/** The set's pivot (base centre) below the slot's centre. */
const _pivot = new THREE.Matrix4().makeTranslation(0, -0.08, 0);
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
    'sfx.p1.stairwell', 'sfx.p1.scream', 'sfx.p1.tv', 'sfx.p1.tv.dead', 'sfx.p1.flicker', 'sfx.p1.warp', 'sfx.p1.creak', 'sfx.p1.silence',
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
  /**
   * The scene's design numbers (scenes.json p1 `tuning`, DT_SceneTuning: units and notes there),
   * read once. The fallbacks are the values they replaced (a missing row warns once).
   */
  private readonly tune = {
    fadeIn: this.tuningValue('fadeIn', 3.2),
    gazeLift: this.tuningValue('gazeLift', 7),
    gazeRate: this.tuningValue('gazeRate', 1.1),
    gazeIdle: this.tuningValue('gazeIdle', 1.6),
    handsTvKey: this.tuningValue('handsTvKey', 0.3),
    walkTvRange: this.tuningValue('walkTvRange', 3),
    walkTvAhead: this.tuningValue('walkTvAhead', 0.75),
    closetLeftOpen: this.tuningValue('closetLeftOpen', 82),
    holdParentsOpen: this.tuningValue('holdParentsOpen', 40),
    holdBathOpen: this.tuningValue('holdBathOpen', 80),
    openingPace: this.tuningValue('openingPace', 0.7),
    youngWalk: this.tuningValue('youngWalk', 1.0),
    youngRun: this.tuningValue('youngRun', 2.4),
    youngCrouch: this.tuningValue('youngCrouch', 0.7),
    nudge: this.tuningValue('nudge', 0.022),
    nudgeGap: this.tuningValue('nudgeGap', 1.1),
    kneelMin: this.tuningValue('kneelMin', 0.75),
    kneelIn: this.tuningValue('kneelIn', 1.3),
    approachSpeed: this.tuningValue('approachSpeed', 0.9),
    rise: this.tuningValue('rise', 1.6),
    asideAt: this.tuningValue('asideAt', 1.6),
    asideDur: this.tuningValue('asideDur', 1.8),
    handoverToHush: this.tuningValue('handoverToHush', 1.2),
    hushToStairwell: this.tuningValue('hushToStairwell', 3.6),
    stairwellToFlicker: this.tuningValue('stairwellToFlicker', 2.5),
    flicker: this.tuningValue('flicker', 0.9),
    fatherTurn: this.tuningValue('fatherTurn', 0.8),
    turnToLine: this.tuningValue('turnToLine', 0.5),
    lineToWalk: this.tuningValue('lineToWalk', 0.6),
    archGo: this.tuningValue('archGo', 0.5),
    archWalk: this.tuningValue('archWalk', 1.5),
    archDraw: this.tuningValue('archDraw', 0.9),
    archSweep: this.tuningValue('archSweep', 1.2),
    hissHeld: this.tuningValue('hissHeld', 0.032),
    closetForgive: this.tuningValue('closetForgive', 1.0),
    closetFloor: this.tuningValue('closetFloor', 0.04),
    seatedEye: this.tuningValue('seatedEye', 0.72),
    tvKey: this.tuningValue('tvKey', 2.8),
    tvKeyShut: this.tuningValue('tvKeyShut', 0.35),
    closetShut: this.tuningValue('closetShut', 1.4),
    closetShutDeg: this.tuningValue('closetShutDeg', 4),
    motherLeaveAt: this.tuningValue('motherLeaveAt', 1.5),
    motherLeave: this.tuningValue('motherLeave', 1.8),
    crackDeg: this.tuningValue('crackDeg', 30),
    crackDegRight: this.tuningValue('crackDegRight', 16),
    holdTvKey: this.tuningValue('holdTvKey', 0.18),
    holdTvLightY: this.tuningValue('holdTvLightY', 0.25),
    holdTvLightZ: this.tuningValue('holdTvLightZ', -7.72),
    holdTvRange: this.tuningValue('holdTvRange', 1.2),
    holdAmbient: this.tuningValue('holdAmbient', 0.25),
    rimWarm: this.tuningValue('rimWarm', 0.26),
    lickCold: this.tuningValue('lickCold', 0.12),
    backlightPower: this.tuningValue('backlightPower', 2.1),
    backlightRange: this.tuningValue('backlightRange', 4.2),
    guardLight: this.tuningValue('guardLight', 1.05),
    guardRange: this.tuningValue('guardRange', 3.0),
    warpVol: this.tuningValue('warpVol', 0.25),
    warpPeak: this.tuningValue('warpPeak', 0.42),
    silenceAir: this.tuningValue('silenceAir', 0.06),
    screamOcclusion: this.tuningValue('screamOcclusion', 0.45),
    ledBlinkLow: this.tuningValue('ledBlinkLow', 1.2),
    ledBlinkEmpty: this.tuningValue('ledBlinkEmpty', 2.2),
    holdCarryPitch: this.tuningValue('holdCarryPitch', -6),
    holdCarryYaw: this.tuningValue('holdCarryYaw', -4),
    holdCarryUp: this.tuningValue('holdCarryUp', 0),
    holdCarryAhead: this.tuningValue('holdCarryAhead', 0),
    moveHintDelay: this.tuningValue('moveHintDelay', 1.0),
    moveHintMoved: this.tuningValue('moveHintMoved', 1.0),
    moveHintLooked: this.tuningValue('moveHintLooked', 20),
    moveHintStuck: this.tuningValue('moveHintStuck', 10),
    crouchHintZ: this.tuningValue('crouchHintZ', -6.7),
    railZ: this.tuningValue('railZ', -7.75),
    railStuck: this.tuningValue('railStuck', 0.35),
    railStuckFor: this.tuningValue('railStuckFor', 0.6),
    railTvMin: this.tuningValue('railTvMin', 0.1),
    crtUp: this.tuningValue('crtUp', 2.2),
    crtUpGlide: this.tuningValue('crtUpGlide', 0.5),
    barricadeShake: this.tuningValue('barricadeShake', 0.5),
    handoverPull: this.tuningValue('handoverPull', 2.4),
    crackPullRate: this.tuningValue('crackPullRate', 0.9),
    crackPullPitch: this.tuningValue('crackPullPitch', 2),
    glanceIn: this.tuningValue('glanceIn', 0.45),
    glanceHold: this.tuningValue('glanceHold', 1.8),
    glanceOut: this.tuningValue('glanceOut', 0.9),
    glanceMaxYaw: this.tuningValue('glanceMaxYaw', 60),
  };
  /**
   * The set's carry in her arms (ViewArms `carry`): turned about her eye, low and a little right,
   * and held out ahead and up a little (tuning holdCarryAhead / holdCarryUp) so her hands under its
   * bottom corners and her sleeves are in the frame: a child hugging a set, never a floating box
   * (ART r10 #1; smoke prologueHeldArms checks the hands project into the view).
   */
  private readonly carry: ArmsCarry = {
    offset: [0, this.tune.holdCarryUp, -this.tune.holdCarryAhead],
    pitch: THREE.MathUtils.degToRad(this.tune.holdCarryPitch),
    yaw: THREE.MathUtils.degToRad(this.tune.holdCarryYaw),
  };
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
  /** The dinner table's candles: scenes.json p1 light 'table'. */
  private readonly tablePower = this.lightDef('table').intensity;
  /** The barricade candle's light (the opening's key): scenes.json p1 light 'aux'. */
  private readonly auxPower = this.lightDef('aux').intensity;
  /** The held TV's light (cold) at full battery: scenes.json p1 light 'tv'. */
  private readonly tvPower = this.lightDef('tv').intensity;
  /** The set's own reach (scenes.json p1 lights.tv range), restored when it leaves her arms. */
  private readonly tvRange = this.lightDef('tv').range ?? 3;
  /** The set in her arms, camera space (scenes.json p1 tvBattery.holdAt / holdTilt). */
  private readonly HOLD_AT = new THREE.Vector3(...(this.def.tvBattery?.holdAt ?? [0, -0.2, -0.42]));
  private readonly HOLD_TILT = this.def.tvBattery?.holdTilt ?? -0.5;
  /** The battery lamp on the set (flat/batteryLamp.ts). */
  private lamp!: BatteryLamp;
  /** The light on the closet leaves' lips at the hold (flat/crackLight.ts). */
  private crack!: CrackLight;
  /** The set rides in the mother's hands (placed between them each frame). */
  private tvInHands = false;
  private motherStep: { t: number; from: THREE.Vector3; fromYaw: number; toYaw: number } | null = null;
  /** The mother walking to a mark (aside after the hand-over; to the arch): `late` turns her only in the second half; `then` on arrival. */
  private motherMove: { t: number; dur: number; from: THREE.Vector3; to: THREE.Vector3; fromYaw: number; toYaw: number; late: boolean; then: (() => void) | null } | null = null;
  /** First-person hold: a group following the player camera; `slot` is where the set sits. */
  private view = new THREE.Group();
  private slot = new THREE.Group();
  /** heldProps(): the set and the slot that carries it (filled once both exist, in load()). */
  private heldRoots: THREE.Object3D[] = [];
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
  /** The last flicker's stutter (its caption goes down with it when the silence cuts it). */
  private flickerSfx: AudioHandle | null = null;
  /**
   * The parents' held glances (flat/glance.ts): the opening answers what she does in her free
   * time with no words: the CRT turned up, her mother's head comes round to her; the barricade
   * pushed, her father looks up from his belts at her (tuning glance*).
   */
  private fatherGlance: Glance | null = null;
  private motherGlance: Glance | null = null;
  /** 0..1 how hard every screen flickers now (the stairwell beat and the scare). */
  private flickerK = 0;
  /** The screens' bend on the father's set (hold still), 0..1. */
  private warpK = 0;
  private fatherDead = false;
  private crtDead = false;
  private heldBlack = 0;
  private figureWalk: { t: number; dur: number } | null = null;
  private fatherTurn: { t: number; dur: number; from: number; to: number } | null = null;
  /** Multiplier on the set's light (the closet cutscene's key, this.tune.tvKey), eased toward tvKeyTo. */
  private tvKey = 1;
  private tvKeyTo = -1;
  /** Seconds into the mother's exit from the closet doorway (this.tune.motherLeave), or -1. */
  private motherLeave = -1;
  /** The opening's run: a skip bumps it, so the opening's pending steps stand down. */
  private openingGen = 0;
  /** Hold-to-skip for the opening, offered once it has been seen (flat/seen.ts). */
  private skipper!: HoldToSkip;
  /** The opening's answer to a push on the move keys: offset now (m, eased back), where she stands, seconds since the last rustle. */
  private nudge = new THREE.Vector3();
  private nudgeBase = new THREE.Vector3();
  private nudgeGap = this.tune.nudgeGap;
  /** Where the mother kneels to her (kneelToHer: relative to where Leah stands). */
  private kneelAt = new THREE.Vector3();
  /** The kneel has begun (her approach or the kneel itself): once per opening. */
  private kneeling = false;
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
  /**
   * The opening's soft look-at: her eyes drift to whoever speaks (the mother or the
   * father, their head bone), unless the player has looked or moved in the last tuning gazeIdle s.
   * `gazeYaw` / `gazePitch`: the look this wrote last frame (a change since is the player's).
   */
  private gazeOn: THREE.Object3D | null = null;
  private gazeHead: THREE.Object3D | null = null;
  private gazeWait = 0;
  private gazeYaw = NaN;
  private gazePitch = NaN;
  /**
   * The hold's attention pull (updateCrackPull): seconds left (-1 off), and the look it wrote
   * last frame (a change since is the player's, and ends it).
   */
  private pullLeft = -1;
  /** Seconds left of the hand-over's look-at with no idle wait (tuning handoverPull), or <= 0. */
  private handoverPullLeft = 0;
  private pullYaw = 0;
  private pullPitch = 0;
  /** Seconds she has been free to move in the opening (the move hint comes tuning moveHintDelay s in). */
  private freeT = 0;
  /** The opening's family talk (p1_opening) has ended (scripts/smoke.cjs reads it). */
  openingTalkDone = false;
  /** How far (m) she has walked in the opening, and how much (rad) the player has turned the look. */
  private movedM = 0;
  private lookedRad = 0;
  /** The dread has begun (the long silence outside): no teaching hint from here until the walk. */
  private dread = false;
  /** Seconds of the walk without her having moved tuning moveHintMoved (the move hint comes back after moveHintStuck), and her walk so far (m). */
  private walkStillT = 0;
  private walkM = 0;
  /** Seconds she has stood pressed against the clothes on her rail (the crouch hint comes back after railStuckFor). */
  private railT = 0;
  /** The kitchen chair upturned on the barricade (it judders when she pushes the barricade), its rest yaw, and seconds left of the judder. */
  private barricadeChair: THREE.Object3D | null = null;
  private chairShake = 0;
  /** The living room CRT turned up (the examine p1_crt): its hiss and picture x this. */
  private crtBoost = 1;
  /** The p1_closet trigger's box on the floor plan (min x, min z, max x, max z), for this.tune.closetForgive. */
  private closetBox: [number, number, number, number] | null = null;
  /** The battery lamp's materials (scripts/smoke.cjs reads them). */
  get tvLed(): THREE.MeshLambertMaterial {
    return this.lamp.led;
  }
  get tvLedHalo(): THREE.MeshLambertMaterial {
    return this.lamp.halo;
  }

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
    // the barricade: the bookcase on the front door, the parents' mattress on its end against it,
    // their tallboy hard against the mattress; the coffee table dragged out with the candle on it
    // (sets.json flat_p1; furniture, never boxes)
    this.placeSet('flat_p1');
    // and a kitchen chair upturned on the tallboy, seat down, legs up (mark barricade_chair: its
    // pivot and yaw; flipped over, which a set row's yaw cannot say)
    const cm = this.mark('barricade_chair');
    const chair = this.addModel('model.prop.chair', cm.pos, cm.yaw);
    chair.rotation.set(Math.PI, THREE.MathUtils.degToRad(cm.yaw), 0, 'YXZ');
    this.barricadeChair = chair;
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
    const glance = { in: this.tune.glanceIn, hold: this.tune.glanceHold, out: this.tune.glanceOut, maxYaw: THREE.MathUtils.degToRad(this.tune.glanceMaxYaw) };
    this.fatherGlance = new Glance(this.father.obj, glance);
    this.motherGlance = new Glance(this.mother.obj, glance);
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
    // the battery lamp on its front panel (flat/batteryLamp.ts)
    this.lamp = new BatteryLamp(this.tv, (m) => this.own(m), { blinkLow: this.tune.ledBlinkLow, blinkEmpty: this.tune.ledBlinkEmpty });
    this.tv.traverse((o) => {
      o.frustumCulled = false;
    });

    // young Leah, huddled (the cutscene's stand-in body)
    this.huddle = this.addCast('model.leah_young', this.huddleMark.pos, this.huddleMark.yaw, 'A_LeahYoung_Huddle', 'youngleah', 3);
    this.huddle.obj.visible = false;

    // the hold's light on the closet leaves' lips (the left leaf's inner face is its local -z, the
    // right one, hung turned round, its +z): shown at the hold only
    this.crack = new CrackLight(
      [
        { model: this.doors.closetL.model, width: this.doors.closetL.width, inner: -1 },
        { model: this.doors.closetR.model, width: this.doors.closetR.width, inner: 1 },
      ],
      (m) => this.own(m), RIM_WARM, LICK_COLD,
    );

    // the first-person hold: the set in the lower frame
    this.view.add(this.slot);
    this.heldRoots = [this.slot, this.tv];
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
    // short-reach and close (tuning walkTvRange / walkTvAhead): a cold pool round her feet and the
    // next metre of wall, the hall past it left to its candle pools and the dark
    this.view.add(this.tvLight);
    this.tvLight.position.set(0, -0.12, -this.tune.walkTvAhead);
    this.tvLight.distance = this.tune.walkTvRange;
  }

  /**
   * Her arms (ViewArms, SK_LeahYoungArms) hug the set: the slot rides SOCKET_Hold (the set's
   * base centre in her grip) through A_LeahYoungArms_HoldTV; without the rig it stays on the camera.
   * Carried low and a little right (ViewArms `carry`, tuning holdCarryPitch / holdCarryYaw: turned
   * about her eye, so the set keeps its look and only moves in the frame): a bottom-of-frame
   * presence under the room, never a slab across its middle third.
   */
  private armsHold(raise: number): void {
    const arms = this.ctx.player.arms;
    if (this.slot.parent !== this.view && arms.rig === 'young') return;
    arms.show('young', { raise, carry: this.carry });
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
    this.tvLight.distance = this.tvRange;
  }

  /**
   * The set in the huddled girl's arms for the closet cutscene: placed in the scene where her
   * hands hold it (not parented to her), so the cutscene can hide her body for its point-of-view
   * shots while the set, its static and its light stay: the light is the mother's key (this.tune.tvKey).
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
    this.tvLight.distance = this.tvRange;
    this.tvKey = this.tune.tvKey;
  }

  /** Only the set ever goes into her arms (armsHold: the slot on SOCKET_Hold): warm just that. */
  heldProps(): readonly THREE.Object3D[] {
    return this.heldRoots;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    Object.assign(ctx.player.tuning, YOUNG);
    ctx.player.tuning.walk = this.tune.youngWalk;
    ctx.player.tuning.run = this.tune.youngRun;
    ctx.player.tuning.crouch = this.tune.youngCrouch;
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
      if (e.id === 'p1_040_mother') {
        this.kneelToHer();
        // "Leah, baby": her eyes go to her mother's face at once, from any heading (the look-at
        // without its idle wait, for tuning handoverPull s; a look of the player's still wins)
        if (this.phase === 'opening') this.gazeWait = Math.max(this.gazeWait, this.tune.gazeIdle + GAZE_EASE_IN);
        this.handoverPullLeft = this.tune.handoverPull;
      }
      // the opening's look-at turns to whoever speaks
      if (this.phase === 'opening') {
        if (e.id.endsWith('_mother')) this.lookAtSpeaker(this.mother.obj);
        else if (e.id.endsWith('_father')) this.lookAtSpeaker(this.father.obj);
      }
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
    // the picture comes up on her mother's face, the barricade candle under it
    // (the first lines of the game are spoken by people with faces); the look-at follows the voices
    this.lookAtSpeaker(this.mother.obj);
    this.aimGaze(1);
    this.gazeWait = 0;
    ctx.fade.cut(1);
    void ctx.fade.to(0, this.tune.fadeIn);
    // a replay may skip the opening (seen once in this browser: flat/seen.ts)
    if (hasSeen('p1.opening')) this.skipper.start();
    if (!live(await this.wait(this.tune.fadeIn - 0.6))) return;
    // the move and the look are hers (the curtained arch, the barricade and the furniture keep
    // her in the living room). The hint saying so (MOVE and LOOK only: running costs the set's
    // battery; ui.json hints.move) comes a beat after the move is hers, in the calm before
    // anything happens, and goes once she has walked about a metre and looked round (or after
    // its seconds); never over the dread (updateMoveHint)
    if (!this.motherStep && !this.handover) this.holdHer(false);
    // a progression sequence: cut short, the beat goes on all the same (never stranded)
    await ctx.dialogue.play('p1_opening');
    if (!live(true)) return;
    this.openingTalkDone = true;
    // cut short before "Leah, baby" ended: the kneel and the hand-over still happen
    this.kneelToHer();
    this.startHandover();
    if (!live(await this.wait(this.tune.handoverToHush))) return;
    // a long silence outside: the dread begins, and no teaching hint sits over it
    this.dread = true;
    if (ctx.hud.hintShown === 'move') ctx.hud.hideHint();
    this.rain?.setVolume(0, 3.0);
    this.siren?.setVolume(0, 2.2);
    ctx.audio.setRoomTone(0.25, 2.6);
    if (!live(await this.wait(this.tune.hushToStairwell))) return;
    // the stairwell, slow and wet, behind the front door
    const st = this.playSound('stairwell', { occlusion: true });
    st.setOcclusion(0.55, 0);
    if (!live(await this.wait(this.tune.archGo))) return;
    // her mother goes to the arch and drags the blackout aside: the way to the closet
    this.motherToArch();
    if (!live(await this.wait(this.tune.stairwellToFlicker - this.tune.archGo))) return;
    this.flickerAll(this.tune.flicker);
    if (!live(await this.wait(this.tune.flicker))) return;
    // the father turns from the door to her
    this.turnFatherToHer(this.tune.fatherTurn);
    this.father.takes.play('A_Father_Idle', 0.6);
    if (!live(await this.wait(this.tune.turnToLine))) return;
    void ctx.dialogue.play('p1_closet_now');
    if (!live(await this.wait(this.tune.lineToWalk))) return;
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
    ctx.input.moveScale = on ? 1 : this.tune.openingPace;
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
    const lp = this.spawnPos('closet_now');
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
    // no hint on the run to the closet: the move hint comes back only if she stands there,
    // not moving, for tuning moveHintStuck s (updateWalkHints)
    this.dread = false;
    this.walkStillT = 0;
    this.walkM = 0;
    this.railT = 0;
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
    this.hiss = this.ctx.audio.play('sfx.p1.tv', { loop: true, volume: this.tune.hissHeld, offset: 1.3, reverb: 0.05, persist: true });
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
   * closer than this.tune.kneelMin). From further off (her opening mark, behind the barricade
   * candle, is ~2 m away) she first crosses to her (tuning approachSpeed), then kneels.
   */
  private kneelToHer(): void {
    if (this.phase !== 'opening' || this.kneeling) return;
    this.kneeling = true;
    this.holdHer(true);
    const m = this.mother.obj;
    const p = this.ctx.player.position;
    const sp = this.spawnPos('default');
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
    const at = Math.min(gap, Math.max(this.tune.kneelMin, d));
    this.kneelAt.set(p.x + dx * at, this.motherKneel.y, p.z + dz * at);
    const toYaw = Math.atan2(p.x - this.kneelAt.x, p.z - this.kneelAt.z);
    const walk = d - at - KNEEL_LAST_STEP;
    if (walk > 0.05) {
      // a few steps to her first, the set at her waist, turning to her as she comes
      this.motherMove = {
        t: 0, dur: Math.max(0.6, walk / this.tune.approachSpeed), from: m.position.clone(),
        to: new THREE.Vector3(p.x + dx * (at + KNEEL_LAST_STEP), m.position.y, p.z + dz * (at + KNEEL_LAST_STEP)),
        fromYaw: m.rotation.y, toYaw, late: false, then: () => this.kneelDown(toYaw),
      };
    } else this.kneelDown(toYaw);
  }

  /** She goes down on one knee where kneelToHer put her (the last step into the kneel, this.tune.kneelIn). */
  private kneelDown(toYaw: number): void {
    if (this.phase !== 'opening' || this.handover) return;
    const m = this.mother.obj;
    this.motherStep = { t: 0, from: m.position.clone(), fromYaw: m.rotation.y, toYaw };
    this.mother.takes.play('A_Mother_KneelOffer', this.tune.kneelIn);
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
      if (ok && this.phase === 'opening') this.mother.takes.play('A_Mother_Idle', this.tune.rise);
    });
    void this.wait(this.tune.asideAt).then((ok) => {
      if (!ok || this.phase !== 'opening') return;
      const m = this.mother.obj;
      this.motherMove = { t: 0, dur: this.tune.asideDur, from: m.position.clone(), to: this.motherAsideAt, fromYaw: m.rotation.y, toYaw: this.motherAsideYaw, late: true, then: null };
    });
  }

  /** The stairwell: her mother crosses to the arch and drags the curtain aside (ARCH_*). */
  private motherToArch(): void {
    const m = this.mother.obj;
    this.motherStep = null;
    this.motherMove = {
      t: 0, dur: this.tune.archWalk, from: m.position.clone(), to: this.motherArchAt, fromYaw: m.rotation.y, toYaw: this.motherArchYaw, late: false,
      then: () => {
        if (this.phase !== 'opening' && this.phase !== 'walk') return;
        this.drawArch(this.arch, 1, this.tune.archDraw);
        this.ctx.audio.play('sfx.brush.fabric', { volume: this.tune.archSweep, position: _v.set(this.arch.pivot.position.x + 0.3, 1.2, this.arch.pivot.position.z) });
      },
    };
  }

  /** Every screen in the flat stutters at once for `dur` s (sound: sfx.p1.flicker at `volume`). */
  private flickerAll(dur: number, volume = 0.8): void {
    this.flickerK = dur;
    this.flickerSfx = this.ctx.audio.play('sfx.p1.flicker', { volume });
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
      ctx.hud.hideHint();
      ctx.player.tuning.eyeStand = this.tune.seatedEye;
      ctx.player.tuning.eyeCrouch = this.tune.seatedEye;
      const sp = this.def.spawns?.closet;
      if (sp) ctx.player.teleport(sp.pos, sp.yaw);
      this.huddle.obj.visible = true;
      this.tvToHuddle();
      this.mother.obj.visible = true;
      this.mother.obj.position.copy(this.motherCloset);
      this.mother.obj.rotation.set(0, Math.PI, 0);
      this.mother.takes.play('A_Mother_Kneel', 0);
      this.swingDoor(this.doors.closetR, 0, 0);
      this.swingDoor(this.doors.closetL, this.tune.closetLeftOpen, 0);
      // the father takes his place at the end of the hall, his screen toward Leah's door;
      // behind him the parents' door left ajar, the bathroom's open (the way the thing goes)
      this.father.obj.position.copy(this.fatherGuard);
      this.father.obj.rotation.set(0, Math.PI, 0);
      this.father.takes.play('A_Father_Idle', 0);
      this.fatherHiss?.setPosition(_v.set(this.fatherGuard.x, 1.3, this.fatherGuard.z - 0.15));
      this.auxLight.position.set(this.fatherGuard.x, 1.15, this.fatherGuard.z - 0.32);
      this.swingDoor(this.doors.parents, this.tune.holdParentsOpen, 0);
      this.swingDoor(this.doors.bath, this.tune.holdBathOpen, 0);
      this.auxLight.color.set('#a4c6e4');
      this.auxLight.intensity = 0.7;
      this.auxLight.distance = 2.4;
      this.hiss?.setVolume(this.tune.hissHeld * 0.8, 0.5);
    } else if (name === 'p1.closet_close') {
      // A skip applies this emit as end state, at full black (CutsceneSystem: the picture is
      // fully black before the end state lands): the door is already shut and she is already
      // gone, at once, the same as the played cutscene leaves them
      if (ctx.cutscenes.playing === 'p1_closet' && ctx.fade.level >= 0.99) {
        this.closetShut();
        return;
      }
      // the hall lit for the hold under the cut: the slit shows it from the first frame
      this.hallLights();
      // she shuts it all the way but for a finger's width; it settles open to the crack later
      this.swingDoor(this.doors.closetL, this.tune.closetShutDeg, this.tune.closetShut);
      this.tvKeyTo = this.tune.tvKeyShut;
      // the door shut, she gets up and goes: a dark shape leaving the crack (then hidden)
      void this.wait(this.tune.motherLeaveAt).then((ok) => {
        if (!ok || this.motherLeave === -2) return;
        this.mother.takes.play('A_Mother_Idle', 1.0);
        this.motherLeave = 0;
      });
    } else if (name === 'p1.hold_still') {
      void this.holdStill();
    } else if (name === 'p1.crt_up') {
      // the examine p1_crt (scenes.json): she turns the living room set up. "They don't like the
      // noise": its hiss and picture swell (tuning crtUp, over crtUpGlide s) and stay up
      this.crtBoost = this.tune.crtUp;
      this.crtHiss?.setVolume((this.def.sounds?.crt_hiss?.volume ?? 0.03) * this.tune.crtUp, this.tune.crtUpGlide);
      // and her mother's eyes go to her for a beat (never while she kneels to her or hands the set over)
      if (!this.handover && this.mother.takes.currentName !== 'A_Mother_KneelOffer') this.glanceAtHer(this.motherGlance);
    } else if (name === 'p1.barricade') {
      // the examine p1_barricade: she pushes the barricade; it creaks and holds, the chair on top judders,
      // and her father looks up from his belts at her
      this.chairShake = this.tune.barricadeShake;
      this.glanceAtHer(this.fatherGlance);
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
    this.swingDoor(this.doors.closetL, this.tune.closetShutDeg, 0);
    this.tvKeyTo = this.tune.tvKeyShut;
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
    // Her body where the hold is composed, before the cutscene's closing "first" glide starts (this
    // emit fires ahead of it at the same t): the glide lands on the live eye pose, so it lands on
    // the crack, centred between the leaves, whatever the eyes were left on before the cutscene
    // (a look pinned at the limit's edge put the crack at the frame's right edge).
    // The seat (closet spawn) and the crouch are kept: no teleport (it would stand her up).
    const sp = this.def.spawns?.closet;
    const p = ctx.player;
    if (sp) {
      p.position.x = sp.pos[0];
      p.position.z = sp.pos[2];
    }
    p.yaw = CRACK_LOOK.yaw;
    p.pitch = 0;
    p.velocity.set(0, 0, 0);
    p.lookLimit = CRACK_LOOK;
    this.pullLeft = -1;
    ctx.hud.hideHint();
    // the set stays in her lap where the cutscene left it (in her arms, below the frame): no
    // first-person hold here, so nothing covers the crack
    this.ctx.player.arms.hide();
    this.view.visible = false;
    if (this.tv.parent !== this.scene) this.scene.attach(this.tv);
    // shut in, the set's glow stays inside with her: low, just inside the leaves, it licks cold
    // and flickering up their inner faces from the crack outward (the leaves read as painted
    // panelled doors, grain and stickers, never two dead planes), dim enough that the
    // strip of hall stays the brightest thing in the frame; a warm rim of the hall's candlelight
    // on each lip (flat/crackLight.ts)
    this.scene.add(this.tvLight);
    this.tvLight.position.set(this.tv.position.x, this.tune.holdTvLightY, this.tune.holdTvLightZ);
    this.tvLight.distance = this.tune.holdTvRange;
    this.crack.visible = true;
    this.tvKey = this.tune.holdTvKey;
    this.tvKeyTo = -1;
    this.huddle.obj.visible = false;
    for (let i = 0; i < this.scene.children.length; i++) {
      const a = this.scene.children[i] as THREE.AmbientLight;
      if (a.isAmbientLight) a.intensity *= this.tune.holdAmbient;
    }
    this.hallLights();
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

  /**
   * The hall as the hold sees it: the candle in her parents' room behind the way the thing will
   * come (the backlight it is seen against, mark hold_backlight), his chest set strong enough to
   * light the walls round him, the warm rim on the crack's lips. Lit on the cut to the closing
   * leaf (p1.closet_close), so the slit already holds the lit hall and his screen when the
   * glide hands over, never black strips; again at the hold (a skip). Idempotent.
   */
  private hallLights(): void {
    const bl = this.mark('hold_backlight').pos;
    this.tableLight.position.set(bl[0], bl[1], bl[2]);
    this.tableLight.distance = this.tune.backlightRange;
    this.backlit = true;
    this.auxLight.distance = this.tune.guardRange;
    this.crack.visible = true;
  }

  /** One beat of the hold-still timeline (`next`: the beat after it, whose time some beats ease toward). */
  private holdBeat(b: BeatDef, next: BeatDef | undefined): void {
    const ctx = this.ctx;
    const dur = b.duration ?? 0;
    switch (b.id) {
      case 'door_crack':
        // the doors, not latched, ease back open to their crack: the strip of hall light she watches through
        this.swingDoor(this.doors.closetL, this.tune.crackDeg, dur);
        this.swingDoor(this.doors.closetR, this.tune.crackDegRight, dur * 1.2);
        this.playSound('door_crack', { noCaption: true });
        break;
      case 'floorboard':
        this.playSound('floorboard');
        break;
      case 'screen_bends':
        // his screen bends
        this.warpK = 0.001;
        this.warp = ctx.audio.play('sfx.p1.warp', { loop: true, volume: 0.0, position: _v.set(this.fatherGuard.x, 1.3, this.fatherGuard.z - 0.15), refDistance: 1.5 });
        this.warp.setVolume(this.tune.warpVol, dur);
        break;
      case 'figure_crosses':
        // something tall crosses the hall behind him, out of the parents' room, into the bathroom
        this.figure.position.copy(this.figureFrom);
        this.figure.rotation.set(0, Math.atan2(this.figureTo.x - this.figureFrom.x, this.figureTo.z - this.figureFrom.z), 0);
        this.figure.visible = true;
        this.figureWalk = { t: 0, dur };
        // and a look left alone is drawn back to the crack while it crosses
        this.pullLeft = dur;
        this.pullYaw = ctx.player.yaw;
        this.pullPitch = ctx.player.pitch;
        break;
      case 'father_turns':
        this.fatherTurn = { t: 0, dur, from: this.father.obj.rotation.y, to: 0.05 };
        break;
      case 'flicker':
        // the scare (dread, not a jump): every TV in the flat flickers at once, harder and harder...
        this.flickerAll(dur);
        this.warp?.setVolume(this.tune.warpPeak, (next ? next.t - b.t : 1.2) * 0.8);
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
        // the stutter is cut with everything else (its caption with it), and the silence has its
        // own: a deaf player sees the moment his protection dies, not a second stutter (FEEL r10 #3)
        this.flickerSfx?.stop(0.02);
        this.flickerSfx = null;
        ctx.audio.caption('sfx.p1.silence');
        this.fatherHiss?.stop(0.02);
        this.crtHiss?.stop(0.02);
        this.auxLight.intensity = 0;
        this.crtLight.intensity = 0;
        this.backlit = false;
        this.tableLight.intensity = 0;
        // not digital zero (that reads as a dropout): the room's air, barely (this.tune.silenceAir)
        ctx.audio.setRoomTone(this.tune.silenceAir, 0.05);
        break;
      case 'groan':
        // in the silence, one floorboard takes a weight where he stood: low, slow, far down the hall
        ctx.audio.play('sfx.p1.creak', { position: _v.set(this.fatherGuard.x, 0.1, this.fatherGuard.z), refDistance: 1.5, volume: 0.5, rate: 0.5, noCaption: true });
        break;
      case 'scream': {
        // the living room, through the hall and Leah's door: loud, dulled by the walls
        const scream = this.playSound('scream', { occlusion: true });
        scream.setOcclusion(this.tune.screamOcclusion, 0);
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
   * push on the move keys gets an answer: her weight shifts a couple of centimetres
   * toward it, eased out and back (the view goes with it), and her pyjamas rustle on a fresh push
   * (at most every this.tune.nudgeGap s). The move lock stays until the set is in her arms. Keyboard only (a locked pad stick reads as zero in Input.getMove).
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
      tx = ((-Math.sin(yaw) * fwd + Math.cos(yaw) * side) / len) * this.tune.nudge;
      tz = ((-Math.cos(yaw) * fwd - Math.sin(yaw) * side) / len) * this.tune.nudge;
    }
    this.nudgeGap += dt;
    if (pushing && this.nudge.lengthSq() < 1e-6 && this.nudgeGap >= this.tune.nudgeGap) {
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

  /**
   * A spawn's feet position (scenes.json p1 `spawns`, DT_Spawns): the one source (no literal copy
   * here, ENG r10 #5); a missing row warns and stands in the opening's own mark (young_leah).
   */
  private spawnPos(id: string): readonly number[] {
    const sp = this.def.spawns?.[id];
    if (sp) return sp.pos;
    console.warn(`p1: spawn "${id}" missing in scenes.json; using mark young_leah`);
    return this.huddleMark.pos;
  }

  /** A parent's held glance at Leah's face (flat/glance.ts), in the opening only. */
  private glanceAtHer(g: Glance | null): void {
    if (!g || this.phase !== 'opening') return;
    const cam = this.ctx.player.camera;
    cam.getWorldPosition(_v);
    g.start(_v.x, _v.y, _v.z);
  }

  updateAnimations(dt: number): void {
    super.updateAnimations(dt);
    // over the takes: a parent's glance turns the posed head
    this.fatherGlance?.apply(dt);
    this.motherGlance?.apply(dt);
  }

  /** The opening's look-at turns to `obj` (a cast member: its head bone, else its body at 1.55 m). */
  private lookAtSpeaker(obj: THREE.Object3D): void {
    this.gazeOn = obj;
    this.gazeHead = obj.getObjectByName('head') ?? null;
  }

  /**
   * Turn her look `k` (0..1) of the way to the speaker's face, resting tuning gazeLift below it
   * (the face in the frame's upper half, the subtitles clear), and remember the look written.
   * Allocation-free. Unreal: a camera look-at with an interp speed on the level's opening.
   */
  private aimGaze(k: number): void {
    const p = this.ctx.player;
    const o = this.gazeOn;
    if (!o) return;
    o.updateMatrixWorld(true);
    if (this.gazeHead) this.gazeHead.getWorldPosition(_to);
    else _to.set(o.position.x, 1.55, o.position.z);
    _to.y += GAZE_FACE_UP;
    p.camera.getWorldPosition(_v);
    const dx = _to.x - _v.x;
    const dz = _to.z - _v.z;
    const yaw = unwrapNear(Math.atan2(-dx, -dz), p.yaw);
    const pitch = Math.atan2(_to.y - _v.y, Math.hypot(dx, dz)) - THREE.MathUtils.degToRad(this.tune.gazeLift);
    p.yaw += (yaw - p.yaw) * k;
    p.pitch += (pitch - p.pitch) * k;
    this.gazeYaw = p.yaw;
    this.gazePitch = p.pitch;
  }

  /**
   * The opening's soft look-at, each frame of the opening: once the player has neither looked nor
   * moved for tuning gazeIdle s, her eyes drift (tuning gazeRate, eased in over a second) to the
   * one speaking; any look or step of the player's takes it back at once.
   */
  private updateGaze(dt: number, ctx: GameContext): void {
    const p = ctx.player;
    const looked = !Number.isNaN(this.gazeYaw) && (Math.abs(p.yaw - this.gazeYaw) > 1e-4 || Math.abs(p.pitch - this.gazePitch) > 1e-4);
    const v = p.velocity;
    if (looked) {
      this.lookedRad += Math.abs(p.yaw - this.gazeYaw) + Math.abs(p.pitch - this.gazePitch);
    }
    if (this.free) this.movedM += Math.sqrt(v.x * v.x + v.z * v.z) * dt;
    if (looked || v.x * v.x + v.z * v.z > 0.01) this.gazeWait = 0;
    else this.gazeWait += dt;
    // on the hand-over the look-at skips its idle wait (handoverPullLeft): a player who just
    // looked is still drawn to her face once they let go
    if (this.handoverPullLeft > 0) {
      this.handoverPullLeft -= dt;
      if (!looked && this.gazeOn === this.mother.obj) this.gazeWait = Math.max(this.gazeWait, this.tune.gazeIdle);
    }
    const w = Math.min(1, (this.gazeWait - this.tune.gazeIdle) / GAZE_EASE_IN);
    if (this.gazeOn && w > 0 && ctx.activeCamera === p.camera) this.aimGaze(w * (1 - Math.exp(-this.tune.gazeRate * dt)));
    else {
      this.gazeYaw = p.yaw;
      this.gazePitch = p.pitch;
    }
  }

  /**
   * The opening's move hint (ui.json hints.move, WASD MOVE / MOUSE LOOK or the pad's sticks): it
   * comes tuning moveHintDelay s after the move is first hers, in the calm of the family's first
   * lines, unless she has already walked and looked; it goes once she has walked tuning
   * moveHintMoved m and turned the look tuning moveHintLooked degrees (or after its ui.json
   * seconds, 6), and at once when the dread begins (opening(): the long silence outside). Never
   * over a scare or the run to the closet. Hud.hint shows it once per save.
   */
  private updateMoveHint(dt: number, ctx: GameContext): void {
    if (this.free) this.freeT += dt;
    const learnt = this.movedM >= this.tune.moveHintMoved && this.lookedRad >= THREE.MathUtils.degToRad(this.tune.moveHintLooked);
    if (ctx.hud.hintShown === 'move') {
      if (learnt || this.dread) ctx.hud.hideHint();
      return;
    }
    if (!this.free || this.dread || learnt || this.freeT < this.tune.moveHintDelay) return;
    ctx.hud.hint('move');
  }

  /**
   * The walk's teaching hints, re-armed on the stuck condition (a hint a player
   * missed must come back when they are stuck in that situation, never just once):
   *  - move: she has not walked tuning moveHintMoved m since "Closet. Now." for moveHintStuck s
   *    (standing still costs nothing: this is a player who does not know how to move);
   *  - crouch: first on the way in (past tuning crouchHintZ, standing, nothing else up), then
   *    every time she stands pressed against the clothes on her rail (within railStuck of where
   *    they stop her, standing) for railStuckFor s; crouched, it goes (she is doing it).
   * Allocation-free. Unreal: the same conditions on the HUD's hint widget (DT_Hints).
   */
  private updateWalkHints(dt: number, ctx: GameContext): void {
    const p = ctx.player;
    const v = p.velocity;
    const shown = ctx.hud.hintShown;
    this.walkM += Math.sqrt(v.x * v.x + v.z * v.z) * dt;
    if (this.walkM < this.tune.moveHintMoved) {
      this.walkStillT += dt;
      if (this.walkStillT >= this.tune.moveHintStuck && shown === null) {
        this.walkStillT = 0;
        this.hintAgain('move');
      }
    } else if (shown === 'move') ctx.hud.hideHint();
    if (p.state.crouched) {
      this.railT = 0;
      if (shown === 'crouch') ctx.hud.hideHint(); // done: it goes
      return;
    }
    // pressed against her clothes, standing: the radius stops her about railZ + radius + 0.05
    const stop = this.tune.railZ + p.tuning.radius + 0.05;
    const atRail = Math.abs(p.position.x) < 0.5 && p.position.z < stop + this.tune.railStuck && p.position.z > this.tune.railZ;
    this.railT = atRail ? this.railT + dt : 0;
    if (!this.crouchTaught && p.position.z < this.tune.crouchHintZ && shown === null) {
      this.crouchTaught = true;
      ctx.hud.hint('crouch');
    } else if (this.railT >= this.tune.railStuckFor && shown !== 'crouch') {
      this.crouchTaught = true;
      this.railT = 0;
      this.hintAgain('crouch');
    }
  }

  /** Show a one-shot hint again (Hud.hint shows each once per save: its `hint_<id>` flag is cleared first). */
  private hintAgain(id: string): void {
    this.ctx.flags.set(`hint_${id}`, false);
    this.ctx.hud.hint(id);
  }

  /**
   * The hold's attention pull while the figure crosses (after 1.4's lookPullFor): a
   * look left alone eases back to the crack (CRACK_LOOK.yaw, tuning crackPullPitch) at tuning
   * crackPullRate; the first look of the player's (the pose differs from the one written last
   * frame) ends it for good, so it only ever nudges a player who is not looking. Allocation-free.
   * Unreal: a camera look-at with an interp speed, cancelled by look input.
   */
  private updateCrackPull(dt: number, ctx: GameContext): void {
    const p = ctx.player;
    if (ctx.activeCamera !== p.camera || Math.abs(p.yaw - this.pullYaw) > 1e-4 || Math.abs(p.pitch - this.pullPitch) > 1e-4) {
      this.pullLeft = -1;
      return;
    }
    this.pullLeft -= dt;
    if (this.pullLeft <= 0) this.pullLeft = -1;
    const k = 1 - Math.exp(-this.tune.crackPullRate * dt);
    const yaw = unwrapNear(CRACK_LOOK.yaw, p.yaw);
    p.yaw += (yaw - p.yaw) * k;
    p.pitch += (THREE.MathUtils.degToRad(this.tune.crackPullPitch) - p.pitch) * k;
    this.pullYaw = p.yaw;
    this.pullPitch = p.pitch;
  }

  /** Leah's feet (x, z) within this.tune.closetForgive of the p1_closet trigger's box. */
  private nearCloset(x: number, z: number): boolean {
    const b = this.closetBox;
    if (!b) return false;
    const ex = x < b[0] ? b[0] - x : x > b[2] ? x - b[2] : 0;
    const ez = z < b[1] ? b[1] - z : z > b[3] ? z - b[3] : 0;
    return ex * ex + ez * ez <= this.tune.closetForgive * this.tune.closetForgive;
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
      this.updateGaze(dt, ctx);
      this.updateMoveHint(dt, ctx);
    }
    if (this.phase === 'hold' && this.pullLeft > 0) this.updateCrackPull(dt, ctx);
    // the battery: drains only while she moves (the walk), never in a cutscene; within reach
    // of the closet it cannot die (this.tune.closetForgive: reaching safety forgives)
    if (this.phase === 'walk') {
      const v = p.velocity;
      const moving = v.x * v.x + v.z * v.z > 0.04;
      this.battery.update(dt, moving, p.state.running, this.nearCloset(p.position.x, p.position.z) ? this.tune.closetFloor : 0);
      if (this.battery.dead) void this.fail();
      else if (this.battery.low) ctx.hud.hint('battery'); // once per save (ui.json hints.battery)
      // hiding is taught where it is needed: at the closet, where the clothes on her rail stop
      // her standing (SM_Flat_ClosetInside: she ducks under the hems), and again
      // whenever she stands pressed against them (ui.json hints.crouch: "Get down. Crawl in.")
      if (!this.battery.dead) this.updateWalkHints(dt, ctx);
      // pressed close to the clothes, the set's light comes back toward her so it falls on them,
      // never behind them (tuning railTvMin: the nearest it comes, m ahead of her eye)
      const ahead = Math.min(this.tune.walkTvAhead, Math.max(this.tune.railTvMin, p.position.z - this.tune.railZ - 0.12));
      if (this.tvLight.parent === this.view) this.tvLight.position.z = -ahead;
    }
    // the mother steps in to Leah and kneels (this.tune.kneelIn), the set riding in her hands
    if (this.motherStep) {
      const ms = this.motherStep;
      ms.t += dt;
      const u = Math.min(1, ms.t / this.tune.kneelIn);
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
      this.tvKey = this.tvKeyTo + (this.tune.tvKey - this.tvKeyTo) * Math.min(1, Math.max(0, (d - 4) / 46));
    }
    if (this.motherLeave >= 0) {
      this.motherLeave += dt;
      const u = Math.min(1, this.motherLeave / this.tune.motherLeave);
      const e = u * u * (3 - 2 * u);
      this.mother.obj.position.lerpVectors(this.motherCloset, this.motherGone, e);
      this.mother.obj.rotation.y = Math.PI + e * 2.2;
      if (u >= 1) {
        this.motherLeave = -1;
        this.mother.obj.visible = false;
      }
    }
    // in her mother's hands the set's cold light stays low: the barricade candle keys her face
    this.tvLight.intensity = this.tvPower * this.tvKey * b * fk * held * (0.85 + 0.6 * (k - 0.82)) * (this.tvInHands ? this.tune.handsTvKey : 1);
    if (this.hiss) this.hiss.setVolume(this.tune.hissHeld * (b > 0.2 ? 0.6 + 0.4 * b : 0.15) * (held > 0 ? 1 : 0), 0.03);
    // the battery lamp (flat/batteryLamp.ts)
    this.lamp.update(this.battery.level, this.battery.def.low, this.battery.low, t, calm, held);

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
    if (this.crtScreen) this.crtScreen.userData.staticGain = this.crtDead ? 0 : fk * (this.crtBoost > 1 ? 1.25 : 1);
    if (!this.crtDead) this.crtLight.intensity = 1.2 * fk * (0.8 + 0.8 * (k - 0.82)) * (this.crtBoost > 1 ? 1.3 : 1);
    // the barricade pushed: the upturned chair on top judders and settles (examine p1_barricade)
    if (this.chairShake > 0 && this.barricadeChair) {
      this.chairShake = Math.max(0, this.chairShake - dt);
      const a = this.chairShake / this.tune.barricadeShake;
      this.barricadeChair.rotation.z = (calm ? 0.4 : 1) * 0.035 * a * a * Math.sin(this.chairShake * 47);
    }
    // the candles' light gutters with their flames
    const gut = 0.86 + (calm ? 0.25 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + (calm ? 0 : 0.06 * Math.sin(t * 23.1)));
    // the opening: the barricade candle (it gutters, it does not flicker with the screens)
    if (this.phase === 'opening' || this.phase === 'walk') this.auxLight.intensity = this.phase === 'opening' ? this.auxPower * gut : 1.0;
    // at the hold his chest set lights the hall round him; its bend swells and sags on the walls
    if (this.phase === 'hold' && !this.fatherDead) this.auxLight.intensity = this.tune.guardLight * fk * (this.warpK > 0 ? 0.62 + 0.38 * Math.sin(t * 2.3) : 1);
    if (this.backlit) this.tableLight.intensity = this.tune.backlightPower * gut;
    else if (!this.fatherDead) this.tableLight.intensity = this.tablePower * gut;
    // the crack's lips at the hold: the hall's candlelight (it gutters; it goes with the hall
    // candle in the silence) and her set's static licking up the leaves (it flickers, falters and
    // goes black with the set: the same factors as its light)
    if (this.phase === 'hold' || this.phase === 'end') {
      const sk = b * fk * held * (0.85 + 0.6 * (k - 0.82));
      this.crack.set(this.tune.rimWarm * (this.backlit ? gut : 0.18), this.tune.lickCold * sk);
    }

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
   * geometries per battery-death restart (smoke: gpuMemory reloads P.1).
   */
  dispose(): void {
    this.view.removeFromParent();
    this.scene.add(this.view);
    if (this.tv && !this.tv.parent) this.scene.add(this.tv);
    super.dispose();
  }
}
