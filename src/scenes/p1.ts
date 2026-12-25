import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';
import { createLight } from '../rendering/lighting';
import { FlatScene, type ArchBlanket } from './flat/FlatScene';
import { Takes, findMesh, findNode } from './flat/cast';
import { TvBattery } from './flat/tvBattery';
import { BatteryLamp } from './flat/batteryLamp';
import { CrackLight } from './flat/crackLight';
import { handOver } from './flat/bridge';
import { HoldToSkip } from './flat/holdSkip';
import { hasSeen, markSeen } from './flat/seen';
import { Glance } from './flat/glance';
import { ScreenDeath } from './flat/screenDeath';
import { RootPath, Tumble, holdOn, lerpYaw, yawTo } from './flat/taking';
import { DoorGap } from './flat/doorGap';
import { reach } from './shared/armReach';
import { createGlowMaterial } from '../assets/placeholderModels';
import { EyeLids } from './shared/eyelids';
import { talk } from '../assets/modelAnimation';
import { CastActor, type ActingTuning } from './flat/acting';
import { isActingFace, lineSpeaker } from './flat/actingLogic';
import { faceAssetIds } from './shared/faceExpressions';
import { SKIP_FADE_OUT } from '../cutscenes/CutsceneSystem';
import type { BeatDef } from '../data/schema';
import type { Action } from '../core/Input';
import type { BoxCollider } from '../core/Collision';
import type { ArmsCarry } from '../player/ViewArms';

/**
 * P.1 "The TV Night" (script.md P.1): young Leah, nine, in the family flat eighteen
 * years before the story. First person; the tutorial of moving, looking, hiding and
 * keeping a small TV on.
 *
 * The owner's rebuild (the first cut was "not scary at all": a cosy, evenly lit opening, the
 * horror told by captions, the taking small and far down a dark hall, dead air, a flat black
 * shape at the closet): dread from the first frame, the siege shown and not captioned, the taking
 * at arm's length outside the crack, fragments of the thing at the climax, "Closet. Now." about
 * 25 s in. The picture is darker for the whole scene (tuning exposure, openLift, the flat's night
 * fill and bake washes cut back: candle pools against near-black).
 *
 * Beats (game time; the numbers are the scene's own pacing, the words are dialogue.json):
 *  0. Before a word is spoken the siege is at the door: a thin cold light from the landing
 *     breathes round the front door (flat/doorGap.ts, tuning gapLevel: never steady, a sweep
 *     along its edges as if someone moves out there), and twice between the family's lines the
 *     door is shaken softly on its chain (pressure(): tuning rattleAt / rattleAgain, sounds.chain,
 *     the door eased in rattleDeg and back, the gap's light flaring; the second time her father
 *     looks round at it). The barricade leaves the latch half of the door in sight above the chest
 *     (sets.json flat_p1 barricade rows).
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
 *  2. The siege. Slow wet steps start up the stairwell under the last lines ("It's loud.":
 *     climb(), tuning hushToStairwell), one by one, each nearer and less muffled (paths.siege_steps,
 *     sounds.siege_step, tuning siege*), the gap's light dimming as whatever it is comes to stand at
 *     the door; on "Loud means safe." the long silence outside begins: the rain drops out and the
 *     sirens sink (tuning sirenHush; they go on under the whole scene, cut only with the black at
 *     its end), the room tone with them. The father braces facing the door (A_Father_Brace). A
 *     silence (siegeLanding). The door is tried (sounds.door_try: the handle, the chain biting
 *     twice) and her look is drawn to it (tryLook): the first push forces it open on its chain and
 *     it stays there (tryOpen, then tryOpenHard on the second), the barricade candle is knocked
 *     out and her father's chest set becomes the light on the door (knockCandle, fatherKey*), and
 *     through the gap at the chain come long fingers, curling round the door's edge onto their
 *     side (fingersThrough: eater B outside on the landing in A_SoulEater_DoorPeer's reach, its
 *     knuckles kept on the latch edge by holdOn, the body behind the door and the wall; tuning
 *     fingers*, her view narrowing onto them, fingersFov); the door shudders on the chain under
 *     them. In the near-black that follows they are gone and the door falls back (fingersGone).
 *     On each bite the barricade (the
 *     sets.json flat_p1 rows tagged barricade, baked as one batch, and the chair) is knocked into
 *     the room (barricadeJolt*) and scrapes (sounds.scrape); her mother goes to the arch (mark
 *     mother_arch, archGo after the try) and drags the curtain aside to the jamb (tuning arch*).
 *     Every TV in the flat flickers at once and the room nearly goes black (siegeDark*: the
 *     candles crushed small, the lights and the fill under a tenth, for a breath; REDUCE
 *     FLASHING: in four times slower). The father turns: "Closet. Now." (about 25 s in), objective p1_closet,
 *     flag p1_closet_now, a checkpoint save (spawn closet_now). The move is free.
 *  3. The run: the front door takes blows behind her (sounds.blow, blow*: every one kicks the door
 *     on its chain, creeps the barricade in, stutters every screen; her father throws his weight
 *     back against it), and once she is through the arch the living room's candles gutter out
 *     behind her one by one (gutter*, sounds.gutter): the dark follows her.
 *     The walk: hall, Leah's room, the closet (her clothes hang across its mouth from her own rail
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
 *     kneeling in the doorway, framed by the door leaves (mark mother_closet: far enough back
     that the closing leaf clears her, flat/doorClear.ts, tests/p1Physics.test.ts; her left hand
     reaches out and rides the leaf's edge shut and her right rests on the right leaf, both by
     two-bone IK over the take, shared/armReach.ts, poseReach); a short single on her face for "I love
 *     you" (2 s: the line ends, she shuts her eyes a moment on it, p1.mother_blink / EyeLids, and
 *     the cut; her held breath and a tremble in her neck over the take, tuning motherBreathHz /
 *     motherTremble); the leaf closing across her face from Leah's eyes, then a glide into them (sitting, eye
 *     0.72 m). Her key is Leah's set, from below, cold, flickering with the static (tuning tvKey);
 *     it follows the closing leaf down (tvKeyShut). On that line her mouth barely moves and
 *     trembles (MOUTH_*, over BaseScene's lip flap). With the door shut she gets up and goes, a
 *     shadow past the crack (tuning motherLeave*). Hand-over: objective p1_still, emit p1.hold_still.
 *  5. Hold still: the taking (scenes.json p1 beats.hold_still; the scene's set piece). The move
 *     locked (`p1:closet`), the look limited to the crack (PlayerController.lookLimit: she can
 *     look away, at the closet wall or her TV). The emit puts her body on the closet seat facing
 *     the crack (yaw pi, pitch 0) before the cutscene's "first" glide begins, so the glide lands
 *     on the composed crack view whatever the eyes held before. It is played through her eyes;
 *     only the ending is a cutscene (p1_after). HOLD TO SKIP is offered throughout (flat/holdSkip.ts).
 *     Blocking (the owner: "they should bust through the door"): Leah's bedroom door is SHUT
 *     (tuning holdLeahOpen 0) with the hall's candlelight a line under it (underDoor, tuning
 *     gapUnder); her father braced with his back to it (mark father_guard, A_Father_Brace), his
 *     chest set toward her; her mother a little way back from the closet (mark mother_watch, ~1.4 m:
 *     a child on its floor sees both their faces, the look resting up at them, tuning crackPullPitch,
 *     until the black takes it down to the boards, burstPitch),
 *     facing it, the flat's other small set in her arms. The candle in her parents' room is the
 *     light they are seen against (mark hold_backlight). Nothing pops up: they come through
 *     the door.
 *     a) The siege on her door (about 6 s): the front door gives far off (door_crack,
 *        door_gives), a board in the hall, a wet step stops outside it and its feet break the
 *        line of light under it (at_door, gapStand); a blow (knock) jolts the slab open a
 *        crack against him and back (blowOnDoor: tuning knockJolt, knockShove, sounds.room_blow),
 *        the sets bend, a harder blow (knock_2, knockJolt2), every TV flickers, and both their
 *        screens cut out together, each to a line, a dot, black (flat/screenDeath.ts).
 *     b) The bust-in, in the black (the owner: "everything goes black in the room and all you
 *        hear is a bang. Static and scream."): the whole picture goes to black at the eye
 *        (renderer exposure to 0, blackK; the line under the door out too) and the room cuts to
 *        silence; BANG (beat burst, sounds.burst, the loudest thing but the scream): her door is
 *        burst in off its top hinge (wreckDoor: tuning burstDeg past open, burstLean, the latch
 *        jamb split, SM_Flat_DoorSplinters at mark door_splinters), her father thrown forward
 *        onto father_seized with the first thing on him from behind, the second in behind her
 *        mother (grabBehind); unseen. A roar of static in the black (beat static: the post
 *        static at blackStatic, stuttering, sounds.static_burst) and her mother's scream of her
 *        name (beat scream; she goes down, takeHer). REDUCE FLASHING: the static a third, eased.
 *     c) The screens stutter back on, harder than they ever were (tuning flareLight,
 *        flareStatic; REDUCE FLASHING: steady), and in their light it has already happened:
 *        her door hanging off its hinge in splinters, her father pinned from behind in the
 *        doorway (A_SoulEater_Seize, A_Father_Seized), her mother down full length toward the
 *        closet with the second thing's hand on her ankle (A_Mother_Taken, A_SoulEater_DragLow,
 *        holdOn). The flare's first tuning flareLook s hold: one clear look at the tall thing
 *        behind him (flareRimY). Then he is hauled out through the burst doorway and up the
 *        hall (paths.father_dragged), she is dragged back by the ankle (A_Mother_Dragged,
 *        paths.mother_dragged); the set thrown from her arms, a slipper left where she fell.
 *        The screens cut out again and in the dark they are gone: the drag up the hall, his cry
 *        further off, her parents' door slamming, the struggle behind it, then nothing. Leah's
 *        TV, her breath. The taking is ~12 s (it was ~46 s: the owner found the long,
 *        fully lit drag slow and the movement comic rather than intense).
 *     d) Then it comes for her (beat peer: the timeline beats.peer, ~22 s; peer()). A checkpoint
 *        (flag p1_peer, checkpoint p1_peer, spawn closet) is written as it starts. She holds her
 *        breath (breathHeld). Slow wet steps up the hall to her room (paths.peer_steps). The
 *        crack goes dark: it stands at the doors (mark peer_stand, peerScale, A_SoulEater_DoorPeer;
 *        stood far enough back that the leaf it eases open never passes through it: doorClear),
 *        her set's spill low on its coat (peerSpill*). Its long fingers curl round the left leaf's
 *        edge (its middle knuckle kept on a point of the leaf, peerGrip*, holdOn) and ease it
 *        open (peerOpenDeg, sounds.leaf); it folds down from the hips on straight legs, never a
 *        squat, until its blank head is at the gap; her set
 *        flickers and its picture rolls (peerRoll*); for a moment her set surges and in its
 *        light the seam of its head splits, the petals parting on the teeth rings inside (beat
 *        glimpse: A_SoulEater_Shriek's widest frame laid over the take, sampleMaw; tuning
 *        glimpse*), then shut; it tilts its head (A_SoulEater_DoorTilt). Its breath, close and
 *        wet, at its head the whole time it stands there (sounds.peer_breath).
 *        HOLD STILL, from the moment it stands there until it lets go: a push on the move keys
 *        or the crouch (Input.moveIntent, which reads through the lock) rustles her pyjamas,
 *        raises its hum and drains a battery of the set's own (peerDrain; the hint hold_still
 *        says why); empty, the picture dies, in its afterglow it pulls the leaf wide and its
 *        head comes in (peerFail*), a fade, and the checkpoint again (resumePeer: the closet as
 *        the taking left it). Held still, her set comes back loud (peerLoud*: loud is safe), it
 *        lets go (A_SoulEater_DoorWithdraw), backs away, bowed, its face kept on the closet, out through the
 *        broken door and up the dark hall till the corner hides it (A_SoulEater_BackAway,
 *        paths.peer_leave): it never vanishes in her sight;
 *        far off the barricade scrapes; her breath comes back. Dread, never a sting.
 *     e) Cutscene p1_after: the slipper on the boards, the closet's crack flickering beyond it;
 *        the crack from outside, her eye in it, her hand over her mouth (A_LeahYoung_Hush); a
 *        hard cut to black, and the hiss goes on over the black into P.2 (played with `persist`
 *        and handed over: flat/bridge.ts).
 *     Dread and loss, no gore, no sting (the demo's four jump scares are elsewhere). Lights: the
 *     scene's four, re-used: `table` is the candle in her parents' room (cut by the door: its
 *     power follows the door's angle), `crt` her mother's set's light until it dies and then
 *     Leah's set spilling out through the crack, `aux` her father's chest set until it dies,
 *     `tv` Leah's set inside the closet; at the climax `crt` is her spill low under the thing and
 *     `aux` its own faint light on its front.
 *     Mix: the scream of her name is the loudest thing in the scene, a few dB over the dialogue,
 *     never a sting; her wordless scream and his cry sit under it (scenes.json p1 sounds).
 * The battery lamp: flat/batteryLamp.ts (green; amber, blinking, once low; red near empty).
 * The crack's light at the hold: flat/crackLight.ts.
 * REDUCE FLASHING: the flickers dim and swell instead of strobing; no screen static spike; a dying
 * screen sinks to its dot with no bright snap (flat/screenDeath.ts).
 * Unreal: one Level Sequence per cutscene (p1_closet in cutscenes.json); beat 5 is the data
 * timelines beats.hold_still and beats.peer (DT_Beats: an event track keyed at each beat's time); beats 1-2 are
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
/** The candles that go out behind her on the run (sets.json flat candles), in order. */
const GUTTER_ORDER = ['barricade', 'table', 'table2', 'kitchen'] as const;
/** Seconds a guttering flame sputters (its sound) before it is out. */
const GUTTER_SPUTTER = 0.3;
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
 * acts it out (the beat notes in the data say what each does; the module comment's beat 5 is
 * the whole of it). The script's "Every TV flickers at once; the father's static stops" is beats
 * `flicker` and `silence`; "The mother screams Leah's name once" is beat `scream`. No sting (the
 * demo's four jump scares are 1.3, 1.7, 2.6 and 2.7). The last beat, `after`, plays cutscene
 * p1_after, whose emits cut to black (p1.after_black) and go on to P.2 (p1.to_p2).
 */
/** The landing's light round the front door (flat/doorGap.ts): a cold, sick stairwell fluorescent. */
const GAP_LIGHT = '#c4d4c0';
/** Her father's chest set as the light by the front door once the barricade candle is out. */
const FATHER_KEY = '#b8cce0';
/** A_SoulEater_DoorPeer's time where the arm is out at its reach (the hand 0.6 m in front of it): the fingers at the front door. */
const FINGERS_FROM = 3.5;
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
type Phase = 'opening' | 'walk' | 'closet' | 'hold' | 'end' | 'fail' | 'peerFail';

const _v = new THREE.Vector3();
/** actApply's view test (the eye's frustum, an actor's body as a sphere). */
const _actPV = new THREE.Matrix4();
const _actFrustum = new THREE.Frustum();
const _actSphere = new THREE.Sphere(new THREE.Vector3(), 1.3);
/** Lines said to one of the others rather than to Leah (the speaker turns to them: setupActing). */
/** A five-year-old's eye height crouched in the closet (m): where her mother looks at her there. */
const CLOSET_EYE_Y = 0.65;
const ACT_ADDRESS: Readonly<Record<string, string>> = { p1_020_mother: 'father', p1_030_father: 'mother', p1_010_father: 'mother' };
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
    'model.prop.chair', 'model.prop.chair_cardigan', 'model.father', 'model.mother', 'model.leah_young', 'model.soul_eater',
    'model.prop.portable_tv', 'model.prop.slipper', 'model.arms.leah_young', 'model.flat.arch_blanket', 'model.flat.door_splinters',
    'sfx.p1.burst', 'sfx.p1.room_blow', 'sfx.p1.static_burst',
    'sfx.p1.stairwell', 'sfx.p1.scream', 'sfx.p1.tv', 'sfx.p1.tv.dead', 'sfx.p1.flicker', 'sfx.p1.warp', 'sfx.p1.creak', 'sfx.p1.silence',
    'sfx.p1.door', 'sfx.p1.handover', 'sfx.p1.mother.scream', 'sfx.p1.father.cry', 'sfx.p1.struggle', 'sfx.p1.nails', 'sfx.p1.drag',
    'sfx.p1.slam', 'sfx.p1.fall', 'sfx.p1.breath', 'sfx.p1.eater', 'sfx.brush.fabric',
    'sfx.p1.step', 'sfx.p1.step_room', 'sfx.p1.door_try', 'sfx.p1.scrape', 'sfx.p1.blow', 'sfx.p1.gutter', 'sfx.p1.chain', 'sfx.p1.eater_breath', 'sfx.p1.leaf', 'amb.rain.distant', 'sfx.siren.distant', 'amb.cine.bed', 'sfx.cine.tone',
    // the family's faces (flat/acting.ts: terror, cry, shout... painted per character)
    ...faceAssetIds('mother', 'father', 'leah_young'),
  ];

  /**
   * The blocking (scenes.json p1 `marks`): the cast's opening places (father, mother,
   * young_leah); the mother kneeling to Leah (mother_kneel), stepping aside (mother_aside), in
   * the closet doorway (mother_closet) and where she stands watching it at the hold
   * (mother_watch); the father on guard outside Leah's door (father_guard);
   * where her mother falls toward (fall_aim), where her set
   * comes to rest (set_rest), where Leah's set's light spills from (crack_spill). Yaws in degrees
   * (addModel's).
   */
  private readonly fatherMark = this.mark('father');
  private readonly motherMark = this.mark('mother');
  private readonly huddleMark = this.mark('young_leah');
  private readonly motherKneel = this.markV('mother_kneel');
  private readonly motherAsideAt = this.markV('mother_aside');
  private readonly motherAsideYaw = THREE.MathUtils.degToRad(this.mark('mother_aside').yaw);
  private readonly motherCloset = this.markV('mother_closet');
  private readonly motherWatch = this.markV('mother_watch');
  private readonly fatherGuard = this.markV('father_guard');
  private readonly fatherSeized = this.markV('father_seized');
  private readonly doorStep = this.markV('door_step');
  private readonly fallAim = this.markV('fall_aim');
  private readonly setRest = this.mark('set_rest');
  private readonly crackSpill = this.markV('crack_spill');
  private readonly frontTry = this.markV('front_try');
  private readonly frontDoorAt = this.markV('door_front');
  private readonly peerStand = this.markV('peer_stand');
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
    siegeStepGap: this.tuningValue('siegeStepGap', 1.3),
    siegeFar: this.tuningValue('siegeFar', 0.45),
    siegeOcclusion: this.tuningValue('siegeOcclusion', 0.5),
    siegeLanding: this.tuningValue('siegeLanding', 1.9),
    tryOcclusion: this.tuningValue('tryOcclusion', 0.2),
    tryChain1: this.tuningValue('tryChain1', 1.15),
    tryChain2: this.tuningValue('tryChain2', 2.3),
    frontJolt: this.tuningValue('frontJolt', 2.2),
    frontJoltHard: this.tuningValue('frontJoltHard', 3.6),
    barricadeJolt: this.tuningValue('barricadeJolt', 0.02),
    barricadeJoltHard: this.tuningValue('barricadeJoltHard', 0.04),
    tryToFlicker: this.tuningValue('tryToFlicker', 3.1),
    siegeDark: this.tuningValue('siegeDark', 0.06),
    siegeDarkIn: this.tuningValue('siegeDarkIn', 0.12),
    siegeDarkHold: this.tuningValue('siegeDarkHold', 0.75),
    siegeDarkOut: this.tuningValue('siegeDarkOut', 1.1),
    blowFirst: this.tuningValue('blowFirst', 1.4),
    blowGap: this.tuningValue('blowGap', 2.5),
    blowGapMin: this.tuningValue('blowGapMin', 1.5),
    blowCreep: this.tuningValue('blowCreep', 0.012),
    blowCreepMax: this.tuningValue('blowCreepMax', 0.09),
    blowFlicker: this.tuningValue('blowFlicker', 0.3),
    gutterArchZ: this.tuningValue('gutterArchZ', -1.15),
    gutterStagger: this.tuningValue('gutterStagger', 0.35),
    gutterLight: this.tuningValue('gutterLight', 0.6),
    flareLook: this.tuningValue('flareLook', 0.7),
    actFace: this.tuningValue('actFace', 1),
    actFaceIn: this.tuningValue('actFaceIn', 0.25),
    actShoulders: this.tuningValue('actShoulders', 7),
    actShake: this.tuningValue('actShake', 3),
    actLookMax: this.tuningValue('actLookMax', 65),
    actFlinch: this.tuningValue('actFlinch', 9),
    actRattle: this.tuningValue('actRattle', 0.45),
    actTry: this.tuningValue('actTry', 0.8),
    actJolt: this.tuningValue('actJolt', 1),
    actBlow: this.tuningValue('actBlow', 0.7),
    actKnock: this.tuningValue('actKnock', 1),
    actDoorLook: this.tuningValue('actDoorLook', 2.2),
    flareRimY: this.tuningValue('flareRimY', 1.75),
    peerScale: this.tuningValue('peerScale', 1.05),
    peerDrain: this.tuningValue('peerDrain', 2.4),
    peerLow: this.tuningValue('peerLow', 0.6),
    peerRustle: this.tuningValue('peerRustle', 0.6),
    peerRoll: this.tuningValue('peerRoll', 0.8),
    peerRollRate: this.tuningValue('peerRollRate', 1.3),
    peerLoud: this.tuningValue('peerLoud', 3.0),
    peerLoudKey: this.tuningValue('peerLoudKey', 1.8),
    glimpseLight: this.tuningValue('glimpseLight', 1.4),
    peerRim: this.tuningValue('peerRim', 0.4),
    motherBreathHz: this.tuningValue('motherBreathHz', 0.55),
    motherTremble: this.tuningValue('motherTremble', 0.006),
    glimpseStatic: this.tuningValue('glimpseStatic', 0.12),
    peerOpenDeg: this.tuningValue('peerOpenDeg', 40),
    peerGripOut: this.tuningValue('peerGripOut', 0.015),
    peerGripIn: this.tuningValue('peerGripIn', 0.035),
    peerLookUp: this.tuningValue('peerLookUp', 34),
    peerFingerPitch: this.tuningValue('peerFingerPitch', 21),
    peerHeadPitch: this.tuningValue('peerHeadPitch', 6),
    peerSpill: this.tuningValue('peerSpill', 1.25),
    peerSpillY: this.tuningValue('peerSpillY', 0.42),
    peerHum: this.tuningValue('peerHum', 0.42),
    peerHumMoved: this.tuningValue('peerHumMoved', 0.35),
    breathHeld: this.tuningValue('breathHeld', 0.06),
    peerLeavePitch: this.tuningValue('peerLeavePitch', 7),
    peerFailOpen: this.tuningValue('peerFailOpen', 100),
    peerFailGlow: this.tuningValue('peerFailGlow', 1.4),
    peerFailLean: this.tuningValue('peerFailLean', 0.32),
    peerRestoreFade: this.tuningValue('peerRestoreFade', 1.8),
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
    holdLift: this.tuningValue('holdLift', 0.5),
    rimWarm: this.tuningValue('rimWarm', 0.26),
    lickCold: this.tuningValue('lickCold', 0.12),
    backlightPower: this.tuningValue('backlightPower', 2.1),
    backlightRange: this.tuningValue('backlightRange', 4.2),
    guardLight: this.tuningValue('guardLight', 1.05),
    guardRange: this.tuningValue('guardRange', 3.0),
    guardLightY: this.tuningValue('guardLightY', 1.35),
    guardLightOut: this.tuningValue('guardLightOut', 0.5),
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
    burstPitch: this.tuningValue('burstPitch', 3),
    crackPullPitch: this.tuningValue('crackPullPitch', 2),
    glanceIn: this.tuningValue('glanceIn', 0.45),
    glanceHold: this.tuningValue('glanceHold', 1.8),
    glanceOut: this.tuningValue('glanceOut', 0.9),
    glanceMaxYaw: this.tuningValue('glanceMaxYaw', 60),
    setLight: this.tuningValue('setLight', 0.5),
    setRange: this.tuningValue('setRange', 1.8),
    setLightOut: this.tuningValue('setLightOut', 0.3),
    setLightUp: this.tuningValue('setLightUp', 0.14),
    spillSoft: this.tuningValue('spillSoft', 0.35),
    spill: this.tuningValue('spill', 0.9),
    spillRange: this.tuningValue('spillRange', 5.6),
    seizeGap: this.tuningValue('seizeGap', 0.38),
    parentsWide: this.tuningValue('parentsWide', 88),
    parentsWideOver: this.tuningValue('parentsWideOver', 0.9),
    dragAccel: this.tuningValue('dragAccel', 6),
    grabBehind: this.tuningValue('grabBehind', 0.6),
    grabFrom: this.tuningValue('grabFrom', 0.24),
    grabOver: this.tuningValue('grabOver', 0.18),
    fallTurn: this.tuningValue('fallTurn', 0.3),
    fallSoundAt: this.tuningValue('fallSoundAt', 0.26),
    setDrop: this.tuningValue('setDrop', 0.3),
    lookRate: this.tuningValue('lookRate', 0.7),
    sirenHush: this.tuningValue('sirenHush', 0.4),
    darkFloor: this.tuningValue('darkFloor', 0.04),
    darkIn: this.tuningValue('darkIn', 1.6),
    darkFill: this.tuningValue('darkFill', 0.35),
    glimpse: this.tuningValue('glimpse', 0.3),
    flareLight: this.tuningValue('flareLight', 2.4),
    flareStatic: this.tuningValue('flareStatic', 0.22),
    eaterHum: this.tuningValue('eaterHum', 0.5),
    breath: this.tuningValue('breath', 0.3),
    breathLook: this.tuningValue('breathLook', 0.55),
    afterTvKey: this.tuningValue('afterTvKey', 0.75),
    afterSpill: this.tuningValue('afterSpill', 0.3),
    eaterScale: this.tuningValue('eaterScale', 1.0),
    rimLight: this.tuningValue('rimLight', 0.55),
    rimRange: this.tuningValue('rimRange', 1.8),
    seizeFov: this.tuningValue('seizeFov', 0.9),
    slipperRim: this.tuningValue('slipperRim', 0.5),
    holdLeahOpen: this.tuningValue('holdLeahOpen', 0),
    burstDeg: this.tuningValue('burstDeg', 128),
    burstLean: this.tuningValue('burstLean', 4),
    knockJolt: this.tuningValue('knockJolt', 2.5),
    knockJolt2: this.tuningValue('knockJolt2', 5),
    knockShove: this.tuningValue('knockShove', 0.07),
    gapUnder: this.tuningValue('gapUnder', 0.55),
    gapStand: this.tuningValue('gapStand', 0.3),
    blackStatic: this.tuningValue('blackStatic', 0.5),
    closeReachIn: this.tuningValue('closeReachIn', 0.35),
    // ---- the rebuild (Phase 8, the owner: "not scary at all"): the siege shown, not captioned
    openLift: this.tuningValue('openLift', 0.35),
    exposure: this.tuningValue('exposure', 1.1),
    gapLevel: this.tuningValue('gapLevel', 0.9),
    rattleAt: this.tuningValue('rattleAt', 5.2),
    rattleAgain: this.tuningValue('rattleAgain', 11.5),
    rattleDeg: this.tuningValue('rattleDeg', 1.4),
    tryOpen: this.tuningValue('tryOpen', 5),
    tryOpenHard: this.tuningValue('tryOpenHard', 8.5),
    fingersAt: this.tuningValue('fingersAt', 0.35),
    fingersIn: this.tuningValue('fingersIn', 0.7),
    fingersY: this.tuningValue('fingersY', 1.5),
    fingersFov: this.tuningValue('fingersFov', 36),
    fingersScale: this.tuningValue('fingersScale', 1.35),
    fatherKey: this.tuningValue('fatherKey', 1.6),
    fatherKeyRange: this.tuningValue('fatherKeyRange', 2.6),
    tryLook: this.tuningValue('tryLook', 3.0),
  };
  /**
   * The set's carry in her arms (ViewArms `carry`): hugged to her chest (A_LeahYoungArms_HoldTV:
   * both forearms wrapped round it, like the teddy bear her mother told her), turned about her eye
   * a little down and right (tuning holdCarryPitch / holdCarryYaw / holdCarryUp / holdCarryAhead)
   * so its top edge and glass sit along the bottom of the frame with her sleeves round it: a child
   * hugging a set, never one held out at arm's length (the owner's P.1 playtest), never a floating box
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
  /** The two things that take them (SK_SoulEater): A her father, B her mother. Hidden until their beats. */
  private eaterA!: { obj: THREE.Object3D; takes: Takes };
  private eaterB!: { obj: THREE.Object3D; takes: Takes };
  /** The flat's other small set, in her mother's arms at the hold; its screen and its dying. */
  private motherSet!: THREE.Object3D;
  private motherSetScreen!: THREE.MeshLambertMaterial;
  private setDeath: ScreenDeath | null = null;
  private fatherDeath: ScreenDeath | null = null;
  /** Dead glass: the things' chest screens, and her father's once it has died. */
  private deadGlass!: THREE.MeshLambertMaterial;
  /** What is left on the boards. */
  private slipper!: THREE.Object3D;
  /** What the burst leaves at the latch side of her door (SM_Flat_DoorSplinters at mark door_splinters). */
  private splinters!: THREE.Object3D;
  /** The hall's candlelight in the line under her shut door (beat at_door breaks it; beat burst ends it). */
  private underDoor!: THREE.Mesh;
  private underDoorMat!: THREE.MeshLambertMaterial;
  private underK = 0;
  private underTo = 0;
  /** Her door burst in (beat burst; the checkpoint p1_peer restores it so). */
  private burst = false;
  /** A blow's shove on her father off the door (m, easing back to 0 as he sets himself again). */
  private shove = 0;
  /** The black (beat blackout to screens_back): the picture's exposure x this (1 none .. ~0 black). */
  private blackK = 1;
  private blackTo = 1;
  private holdExposure = 1;
  /** Her set's snow over the black (beat static): seconds left of it, of how long. */
  private blackSnow = 0;
  private blackSnowDur = 1;
  /** The closet cutscene: her mother's hands on the leaves (shared/armReach.ts), weights 0..1 and their targets. */
  private reachW = 0;
  private reachTo = 0;
  private motherArmL: [THREE.Object3D, THREE.Object3D, THREE.Object3D] | null = null;
  private motherArmR: [THREE.Object3D, THREE.Object3D, THREE.Object3D] | null = null;
  private readonly leafGrip = new THREE.Object3D();
  private readonly rightLeafRest = new THREE.Object3D();
  private fatherScreen: THREE.MeshLambertMaterial | null = null;
  private fatherGlow: THREE.Object3D[] = [];
  private fatherScreenMesh: THREE.Mesh | null = null;
  /** His screen's twin in dead glass (hidden until it dies). */
  private fatherDeadScreen: THREE.Mesh | null = null;
  /** The small set: in the mother's hands, then young Leah's (the view model), then the huddle's. */
  private tv!: THREE.Object3D;
  private tvScreen!: THREE.MeshLambertMaterial;
  private tvLight!: THREE.PointLight;
  // ---- the siege (beat 2), the run (beat 3), the closet (beat 6): see the module comment
  /** The barricade on the front door (sets.json flat_p1 rows tagged barricade, and the chair on top): one piece the siege knocks in. */
  private barricade = new THREE.Group();
  /** How far (m) it is knocked in now, and where it is going. */
  private barricadeOff = 0;
  private barricadeTo = 0;
  /** The front door against its chain: seconds since the kick (-1 none) and how far (deg). */
  private frontKickT = -1;
  private frontKickDeg = 0;
  private frontRest = 0;
  /** The room almost black under the siege's flicker: seconds into it (-1 off), and the ambient lights it takes down with it. */
  private siegeDarkT = -1;
  private roomK = 1;
  /** The picture's exposure before the siege's dark (-1: not dimmed): the baked candlelight goes down with it. */
  private siegeExposure = -1;
  private readonly roomAmbients: THREE.AmbientLight[] = [];
  private readonly roomAmbientBase: number[] = [];
  /** The run: seconds to the next blow on the front door, and the gap after it. */
  private blowIn = -1;
  private blowNext = 0;
  /** The run: the candles going out behind her (id, seconds until it goes), and the dinner table's light falling. */
  private readonly gutterQueue: { id: string; at: number }[] = [];
  private gutteredArch = false;
  private tableK = 1;
  private tableFall = false;
  /** The closet (beats.peer): the set's own battery for HOLD STILL, whether moving is watched now, a rustle's gap. */
  private peerBattery!: TvBattery;
  private peerWatch = false;
  private peerRustleGap = 0;
  /** Seconds into the climax's timeline (probes). */
  peerTime = -1;
  /** Its picture rolling near the thing (0..1, eased to rollTo), and coming back loud (0..1, eased to loudTo). */
  private rollK = 0;
  /**
   * The glimpse (peer beat glimpse): eater A's head petals and teeth rings (PEEL_BONES), their
   * widest pose of A_SoulEater_Shriek sampled once at load, and how far they are opened over the
   * take now (mawK 0..1; mawT the seconds into the glimpse, -1: none).
   */
  private mawBones: THREE.Object3D[] = [];
  private mawOpen: THREE.Quaternion[] = [];
  private mawK = 0;
  private mawT = -1;
  private mawDur = 0;
  private eaterAHead: THREE.Object3D | null = null;
  /** Her mother's eyelids (the close-up's blink) and the bones her held breath and tremble ride on there. */
  private motherLids: EyeLids | null = null;
  private fatherLids: EyeLids | null = null;
  private leahLids: EyeLids | null = null;
  /** The family's acting layers (setupActing), by cast id (father, mother, youngleah). */
  private actors: Record<string, CastActor> = {};
  /** Where each one looks (actLookAt): a cast id, 'leah', 'door' or '' (the take's own); `left` s to hold it (-1: until told). */
  private actLook: Record<string, { to: string; tau: number; left: number }> = {};
  /** The cast's head bones by cast id (look targets). */
  private get actHead(): Record<string, THREE.Object3D | null> {
    return this.actHeads ??= { father: findNode(this.father.obj, 'head'), mother: findNode(this.mother.obj, 'head'), youngleah: findNode(this.huddle.obj, 'head') };
  }
  private actHeads: Record<string, THREE.Object3D | null> | null = null;
  private actList: { key: string; actor: CastActor; look: { to: string; tau: number; left: number } }[] = [];
  private motherChest: THREE.Object3D | null = null;
  private motherNeck: THREE.Object3D | null = null;
  /** Its breath, close, while it stands at the doors (sounds.peer_breath, at its head). */
  private peerBreath: AudioHandle | null = null;
  private rollTo = 0;
  private loudK = 0;
  private loudTo = 0;
  /** The thing at the doors: where its root stands before its knuckles are put on the leaf's edge, the grip's weight, the take's clock. */
  private readonly peerBase = new THREE.Vector3();
  private peerOn = false;
  private peerGripW = 0;
  private peerGrip = false;
  private peerLeaving = false;
  private readonly peerPath = new RootPath();
  private peerKnuckle: THREE.Object3D | null = null;
  /** A point on the left closet leaf's free edge (a child of the leaf: it moves with the door). */
  private readonly leafEdge = new THREE.Object3D();
  private peerStep = 0;
  private peerStepAway = 0;
  private rollSfx: AudioHandle | null = null;
  /** The set died while it was at the doors: its afterglow (1..0), the lean in. */
  private peerGlow = 0;
  private peerLean: { t: number; from: THREE.Vector3 } | null = null;
  /** The climax's look limit (the crack's, with more room above: the fingers are over her eye line). */
  private peerLook = { ...CRACK_LOOK, pitchMax: 0.6 };
  /** The dinner table's candles: scenes.json p1 light 'table'. */
  private readonly tablePower = this.lightDef('table').intensity;
  /** The barricade candle's light (the opening's key): scenes.json p1 light 'aux'. */
  private readonly auxPower = this.lightDef('aux').intensity;
  /** The held TV's light (cold) at full battery: scenes.json p1 light 'tv'. */
  private readonly tvPower = this.lightDef('tv').intensity;
  /** The set's own reach (scenes.json p1 lights.tv range), restored when it leaves her arms. */
  private readonly tvRange = this.lightDef('tv').range ?? 3;
  /** The set in her arms, camera space (scenes.json p1 tvBattery.holdAt / holdTilt; no literal copy of the row here). */
  private readonly HOLD_AT = new THREE.Vector3(...(this.def.tvBattery?.holdAt ?? [0, 0, 0]));
  private readonly HOLD_TILT = this.def.tvBattery?.holdTilt ?? 0;
  /** The battery lamp on the set (flat/batteryLamp.ts). */
  private lamp!: BatteryLamp;
  /** The light on the closet leaves' lips at the hold (flat/crackLight.ts). */
  private crack!: CrackLight;
  /** The set rides in the mother's hands (placed between them each frame). */
  private tvInHands = false;
  private motherStep: { t: number; from: THREE.Vector3; fromYaw: number; toYaw: number } | null = null;
  /** The mother walking to a mark (aside after the hand-over; to the arch): `late` turns her only in the second half; `then` on arrival. */
  /** Her walk to the arch has begun (motherToArch): the step aside's timer, if still pending, stands down. */
  private motherToArchStarted = false;
  /** Where a child crouched in the closet has her eyes: the closet's look target for 'leah' (the camera there is a cutscene's or her own, crouched lower still). */
  private readonly closetEye = new THREE.Object3D();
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
  private sirenFar: AudioHandle | null = null;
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
  private fatherTurn: { t: number; dur: number; from: number; to: number } | null = null;
  // ---- the taking (beat 5): see the module comment
  /** Her mother's set: in her arms, its bend (0..1), dead. */
  private setHeld = false;
  private setWarp = 0;
  private setWarpRate = 0.4;
  private setDead = false;
  private readonly setDrop = new Tumble();
  private readonly setRestAt = new THREE.Vector3();
  /** Leah's set's light out through the crack (the crt light once her mother's set is dead): now, and what it eases to. */
  private spill = 0;
  private spillTo = 0;
  /** The things' own pale light (the aux light once her father's set is dead): now, and what it eases to. */
  private rim = 0;
  private rimTo = 0;
  /** Whether the pale light rides on the thing that takes her father (else it stays where it was put). */
  private rimOnEater = false;
  /** The dark coming in (beat blackout): the backlight's and the crack rim's share now, what it eases to, and how fast (1/s). */
  private darkK = 1;
  private darkTo = 1;
  private darkRate = 1;
  /** The hold's ambient lights and their levels (the dark takes them down with darkK). */
  private readonly holdAmbients: THREE.AmbientLight[] = [];
  private readonly holdAmbientBase: number[] = [];
  /** Beat screens_back: seconds into the flare (-1 off), and its length. */
  private flare = -1;
  private flareDur = 1;
  /** The bend on her mother's set (sfx.p1.warp at it). */
  private setWarpSfx: AudioHandle | null = null;
  /** The roots hauled along scenes.json p1 paths. */
  private readonly fatherPath = new RootPath();
  private readonly motherPath = new RootPath();
  /** Eater A rides behind his hips; eater B's hand is kept on her ankle (weight 0..1, and seconds into the fall, -1 off). */
  private holdA = false;
  private holdB = 0;
  private takenT = -1;
  private takenYaw = 0;
  private candleKicked = false;
  /** Their mouths (0 shut .. 1 wide): seconds of a cry left, the jaw now. */
  private motherCry = 0;
  private fatherCry = 0;
  private motherJaw = 0;
  private fatherJaw = 0;
  /** Bones the taking reads each frame (looked up once). */
  private fatherPelvis: THREE.Object3D | null = null;
  private motherHead: THREE.Object3D | null = null;
  private motherFootL: THREE.Object3D | null = null;
  private motherFootR: THREE.Object3D | null = null;
  private motherHandL: THREE.Object3D | null = null;
  private motherHandR: THREE.Object3D | null = null;
  private eaterBHand: THREE.Object3D | null = null;
  private eaterAChest: THREE.Object3D | null = null;
  private motherHiss: AudioHandle | null = null;
  private eaterHum: AudioHandle | null = null;
  private eaterHumOn: THREE.Object3D | null = null;
  private dragSfx: AudioHandle | null = null;
  private dragOn: THREE.Object3D | null = null;
  private struggleSfx: AudioHandle | null = null;
  private muffled: AudioHandle | null = null;
  private breath: AudioHandle | null = null;
  /** Multiplier on the set's light (the closet cutscene's key, this.tune.tvKey), eased toward tvKeyTo. */
  private tvKey = 1;
  private tvKeyTo = -1;
  /** Seconds into the mother's exit from the closet doorway (this.tune.motherLeave), or -1. */
  private motherLeave = -1;
  /** The opening's run: a skip bumps it, so the opening's pending steps stand down. */
  private openingGen = 0;
  /** The stairwell climb under the opening's last lines (climb), once started. */
  private climbing: Promise<boolean> | null = null;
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
  /** Game seconds since the hold began (the beats' clock, for probes). */
  holdTime = 0;
  /** Where the pull rests (rad): the crack, or her mother's face through the last look. */
  private pullToYaw = CRACK_LOOK.yaw;
  private pullToPitch = 0;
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
  /** The landing's light round the front door (flat/doorGap.ts) and the door forced in on its chain (deg now, and where it eases to). */
  private gap!: DoorGap;
  private frontHeld = 0;
  private frontHeldTo = 0;
  /** A point on the front door's latch edge, round onto its room face, where the fingers are kept (a child of the slab). */
  private readonly frontEdge = new THREE.Object3D();
  /** Where her look is drawn at the try (the gap at the chain; world). */
  private readonly frontLook = new THREE.Object3D();
  /** The fingers round the front door's edge (eater B, outside on the landing): the grip's weight now and where it eases to. */
  private fingersW = 0;
  private fingersTo = 0;
  private fingersOn = false;
  private eaterBKnuckle: THREE.Object3D | null = null;
  /** The barricade candle is out (knocked over at the try): her father's chest set is the light by the door. */
  private candleOut = false;
  /** The kitchen chair upturned on the barricade (it judders when she pushes the barricade), its rest yaw, and seconds left of the judder. */
  private barricadeChair: THREE.Object3D | null = null;
  private chairShake = 0;
  /** The living room CRT turned up (the examine p1_crt): its hiss and picture x this. */
  private crtBoost = 1;
  /** The p1_closet trigger's box on the floor plan (min x, min z, max x, max z), for this.tune.closetForgive. */
  private closetBox: [number, number, number, number] | null = null;
  /** The battery lamp's materials (scripts/smoke.cjs reads them). */
  /** The first of the things (the one that takes her father): what the smoke checks watch for. */
  get figure(): THREE.Object3D {
    return this.eaterA.obj;
  }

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
    this.placeSet('flat_p1', { filter: (r) => r.tag !== 'barricade' });
    this.flushProps();
    // the barricade itself (the rows tagged barricade) baked in a batch of its own, so the siege
    // can knock it in as one piece (this.barricade, moved along -x: into the room); its colliders stay
    this.placeSet('flat_p1', { filter: (r) => r.tag === 'barricade' });
    const parts = this.flushProps();
    this.scene.add(this.barricade);
    for (let i = 0; i < parts.length; i++) this.barricade.attach(parts[i]);
    // and a kitchen chair upturned on the tallboy, seat down, legs up (mark barricade_chair: its
    // pivot and yaw; flipped over, which a set row's yaw cannot say)
    const cm = this.mark('barricade_chair');
    const chair = this.addModel('model.prop.chair', cm.pos, cm.yaw);
    chair.rotation.set(Math.PI, THREE.MathUtils.degToRad(cm.yaw), 0, 'YXZ');
    this.barricade.attach(chair);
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
    if (fs) this.fatherDeath = ScreenDeath.onBone(fs, 'spine_03', (m) => this.own(m));
    // the things that take them: two soul eaters, their chest screens dead glass (no suits yet), hidden until their beats
    this.deadGlass = this.own(createPS1Material({ color: '#050506' }));
    if (fs && fs.parent) {
      const dead = fs.clone();
      dead.name = 'screen_front_dead';
      dead.material = this.deadGlass;
      dead.visible = false;
      fs.parent.add(dead);
      this.fatherDeadScreen = dead;
    }
    this.eaterA = this.addEater(this.deadGlass, 4);
    this.eaterB = this.addEater(this.deadGlass, 5);
    this.eaterAChest = findNode(this.eaterA.obj, 'spine_03');
    this.eaterAHead = findNode(this.eaterA.obj, 'head');
    this.sampleMaw();
    this.eaterBHand = findNode(this.eaterB.obj, 'hand_r');
    this.eaterBKnuckle = findNode(this.eaterB.obj, 'middle_01_l');
    // the landing's light round the front door (flat/doorGap.ts), in the frame: the jamb's room
    // face, the hinge and latch sides of the opening, the head, and the barricade's top on the
    // latch side (the chest, sets.json flat_p1 barricade_chest: the lines show above it)
    const fd = this.mark('door_front').pos;
    this.gap = new DoorGap(this.scene, { x: fd[0] - 0.05, hingeZ: fd[2] - 0.45, latchZ: fd[2] + 0.45, head: 2.03, low: 1.12 }, GAP_LIGHT, (m) => this.own(m));
    // her parents are posed far from where their roots stand (hauled, lying full length): never culled by their rest bounds
    for (const who of [this.father.obj, this.mother.obj]) {
      who.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.frustumCulled = false;
      });
    }
    this.fatherPelvis = findNode(this.father.obj, 'pelvis');
    this.motherHead = findNode(this.mother.obj, 'head');
    this.motherLids = EyeLids.for(this.mother.obj);
    this.motherChest = findNode(this.mother.obj, 'spine_02');
    this.motherNeck = findNode(this.mother.obj, 'neck_01');
    this.motherFootL = findNode(this.mother.obj, 'foot_l');
    this.motherFootR = findNode(this.mother.obj, 'foot_r');
    this.motherHandL = findNode(this.mother.obj, 'hand_l');
    this.motherHandR = findNode(this.mother.obj, 'hand_r');
    {
      const m = this.mother.obj;
      const ul = findNode(m, 'upperarm_l');
      const ll = findNode(m, 'lowerarm_l');
      const ur = findNode(m, 'upperarm_r');
      const lr = findNode(m, 'lowerarm_r');
      if (ul && ll && this.motherHandL) this.motherArmL = [ul, ll, this.motherHandL];
      if (ur && lr && this.motherHandR) this.motherArmR = [ur, lr, this.motherHandR];
    }
    // the flat's other small set: in her mother's arms at the hold (its static and its dying its own)
    this.motherSet = ctx.assets.getModel('model.prop.portable_tv');
    const mscr = findMesh(this.motherSet, 'emit_screen');
    this.motherSetScreen = mscr ? this.liveScreen(mscr, [0.5, 0, 1, 0.5], HELD_SCREEN_GAIN * 0.9, HELD_SCREEN_TINT) : this.own(createPS1Material());
    if (mscr) this.setDeath = ScreenDeath.onProp(mscr, (m) => this.own(m));
    this.motherSet.traverse((o) => {
      o.frustumCulled = false;
    });
    this.motherSet.visible = false;
    this.scene.add(this.motherSet);
    // and what is left on the boards afterwards
    this.slipper = this.addModel('model.prop.slipper', [0, 0, 0], 0);
    this.slipper.visible = false;
    // what the burst leaves at the latch side of her door (shown at beat burst)
    {
      const sm = this.mark('door_splinters');
      this.splinters = this.addModel('model.flat.door_splinters', sm.pos, sm.yaw);
      this.splinters.visible = false;
    }
    // the line of the hall's candlelight under her shut door, on the boards just inside it
    {
      const dl = this.mark('door_leah');
      this.underDoorMat = this.own(createGlowMaterial('#ffa860', 0, false, 'streak'));
      this.underDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.74), this.underDoorMat);
      // flat on the floor, its streak (along the quad's y) running along the threshold
      this.underDoor.rotation.set(-Math.PI / 2, 0, Math.PI / 2, 'YXZ');
      this.underDoor.position.set(dl.pos[0], 0.004, dl.pos[2] - 0.045);
      this.underDoor.userData.noShadow = true;
      this.underDoor.castShadow = false;
      this.underDoor.visible = false;
      this.scene.add(this.underDoor);
    }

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
   * One of the things: a soul eater, hidden. Bare in 1999 (Phase 8, the owner: "the monster in p.1
   * shouldn't have horns"): the model's chest unit, its straps and its screens (mesh `suit`,
   * `screen_*`) are not worn here, so nothing boxy stands off its outline; the head's knot is gone
   * at the source (art/build_soul_eater.py).
   */
  /**
   * The glimpse's open pose: for eater A's petal and teeth bones, the frame of A_SoulEater_Shriek
   * where the seam is widest (the summed turn from its first frame), read once from the clip's
   * own tracks. Nothing found (a placeholder model): no glimpse, nothing breaks.
   */
  private sampleMaw(): void {
    const clips = (this.eaterA.obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const clip = clips.find((c) => c.name === 'A_SoulEater_Shriek');
    if (!clip) return;
    const tracks: { bone: THREE.Object3D; interp: THREE.Interpolant }[] = [];
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.');
      const bone = t.name.slice(0, dot);
      if (t.name.slice(dot + 1) !== 'quaternion' || !/^(head_peel|teeth_ring)/.test(bone)) continue;
      const node = findNode(this.eaterA.obj, bone);
      if (node) tracks.push({ bone: node, interp: new THREE.QuaternionLinearInterpolant(t.times, t.values, 4, new Float32Array(4)) });
    }
    if (tracks.length === 0) return;
    const q0 = tracks.map((k) => new THREE.Quaternion().fromArray(k.interp.evaluate(0) as unknown as number[]));
    const q = new THREE.Quaternion();
    let best = 0;
    let bestT = 0;
    for (let t = 0; t <= clip.duration; t += 1 / 30) {
      let sum = 0;
      for (let i = 0; i < tracks.length; i++) sum += q.fromArray(tracks[i].interp.evaluate(t) as unknown as number[]).angleTo(q0[i]);
      if (sum > best) {
        best = sum;
        bestT = t;
      }
    }
    for (const k of tracks) {
      this.mawBones.push(k.bone);
      this.mawOpen.push(new THREE.Quaternion().fromArray(k.interp.evaluate(bestT) as unknown as number[]));
    }
  }

  private addEater(glass: THREE.Material, seed: number): { obj: THREE.Object3D; takes: Takes } {
    const gm = this.fatherGuard;
    const e = this.addCast('model.soul_eater', [gm.x, gm.y, gm.z], 180, null, undefined, seed);
    e.obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.frustumCulled = false;
        if (o.name === 'screen_front' || o.name === 'screen_back') m.material = glass;
      }
      if (o.name === 'halo' || o.name === 'glint' || o.name === 'maw_glow' || o.name === 'suit' || o.name === 'screen_front' || o.name === 'screen_back') o.visible = false;
    });
    e.obj.visible = false;
    return e;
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
    // the curfew sirens behind the family's talk, two out of step (the first one captioned)
    this.siren = this.playSound('siren', { fadeIn: 3 });
    this.sirenFar = this.playSound('siren_far', { fadeIn: 5, noCaption: true, offset: 3.7 });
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
      // "Loud is good. Loud means safe.": as she says it, the long silence outside begins
      if (e.id === 'p1_060_mother' && this.phase === 'opening') this.hush();
      // "It's loud.": the steps start up the stairwell under the last lines (climb)
      if (e.id === 'p1_050_youngleah' && this.phase === 'opening' && !this.climbing) this.climbing = this.climb(this.openingGen);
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
    this.setupActing();
    // a set that died on an earlier visit is a fresh one now (the flag guards the closet trigger)
    ctx.flags.set('p1_tv_dead', false);
    const ct = this.def.triggers?.find((tr) => tr.id === 'p1_closet');
    if (ct && ct.shape === 'box') this.closetBox = [ct.pos[0] - ct.size[0] / 2, ct.pos[2] - ct.size[2] / 2, ct.pos[0] + ct.size[0] / 2, ct.pos[2] + ct.size[2] / 2];
    // the siege's pieces at rest: the front door's angle, the room's fill (siegeDark* scales it)
    this.frontRest = this.doors.front.deg;
    for (let i = 0; i < this.scene.children.length; i++) {
      const a = this.scene.children[i] as THREE.AmbientLight;
      if (a.isAmbientLight) {
        this.roomAmbients.push(a);
        this.roomAmbientBase.push(a.intensity);
      }
    }
    // the closet climax: a point on the left leaf's free edge, just round onto its inner face, where
    // the thing's knuckles are kept (peerGripOut past the edge, peerGripIn inside the slab's middle)
    const leaf = this.doors.closetL;
    this.leafEdge.position.set(leaf.width / 2 + this.tune.peerGripOut, 1, -this.tune.peerGripIn);
    leaf.model.add(this.leafEdge);
    // the closet cutscene: where her mother's left wrist rides the leaf as she shuts it (just past
    // its free edge, at her kneeling shoulder's height: her fingers round the edge, never through it)
    this.leafGrip.position.set(leaf.width / 2 + 0.045, 0.8, 0);
    leaf.model.add(this.leafGrip);
    // and her right hand, near the shut right leaf's room face (its model -z: the leaf is turned 180), never through it
    const rleaf = this.doors.closetR;
    this.rightLeafRest.position.set(-rleaf.width / 2 + 0.2, 0.74, -0.17);
    rleaf.model.add(this.rightLeafRest);
    this.peerKnuckle = findNode(this.eaterA.obj, 'middle_01_l');
    // the siege: a point on the front door's latch edge, just round onto its room face (its +z),
    // chain high, where the fingers through the gap are kept; and where her look is drawn
    const fdoor = this.doors.front;
    this.frontEdge.position.set(fdoor.width / 2 - 0.035, this.tune.fingersY, 0.035);
    fdoor.model.add(this.frontEdge);
    fdoor.model.updateMatrixWorld(true);
    this.frontEdge.getWorldPosition(this.frontLook.position);
    this.frontLook.position.y = this.tune.fingersY - 0.12;
    this.scene.add(this.frontLook);
    this.gap.level = this.tune.gapLevel;
    ctx.renderer.setLiftScale(this.tune.openLift);
    ctx.renderer.exposure = this.tune.exposure;
    this.peerLook.pitchMax = THREE.MathUtils.degToRad(this.tune.peerLookUp);
    if (ctx.flags.get('p1_peer') === true) void this.resumePeer();
    else if (ctx.flags.get('p1_closet_now') === true) void this.resume();
    else void this.opening();
  }

  exit(ctx: GameContext): void {
    ctx.player.camera.remove(this.view);
    this.scene.remove(ctx.player.camera);
    ctx.player.lookLimit = null;
    this.skipper.stop();
    this.breath?.stop(0.2);
    this.breath = null;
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
    this.climbing = null;
    this.motherToArchStarted = false;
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
    // the siege is already at the door before anyone speaks: the landing's light round it,
    // never steady (flat/doorGap.ts), and twice between the lines the chain is tried, softly
    // (pressure(): the door eases in on it and back, the light in the gap flares)
    void this.pressure(gen);
    if (!live(await this.wait(Math.max(0, this.tune.fadeIn - 0.6)))) return;
    // the move and the look are hers (the curtained arch, the barricade and the furniture keep
    // her in the living room). The hint saying so (MOVE and LOOK only: running costs the set's
    // battery; ui.json hints.move) comes a beat after the move is hers, in the calm before
    // anything happens, and goes once she has walked about a metre and looked round (or after
    // its seconds); never over the dread (updateMoveHint)
    if (!this.motherStep && !this.handover) this.holdHer(false);
    // a progression sequence: cut short, the beat goes on all the same (never stranded).
    // "Loud means safe" starts the long silence outside (onLine: the hush)
    await ctx.dialogue.play('p1_opening');
    if (!live(true)) return;
    this.openingTalkDone = true;
    // cut short before "Leah, baby" ended: the kneel and the hand-over still happen
    this.kneelToHer();
    this.startHandover();
    this.hush();
    // the climb began under the last lines ("It's loud.": dialogue:line); cut short, it starts now
    if (!this.climbing) this.climbing = this.climb(gen);
    if (!live(await this.climbing)) return;
    // the landing: nothing. Whatever it is stands outside their door; he braces, facing it
    this.father.takes.play(this.hasTake('model.father', 'A_Father_Brace') ? 'A_Father_Brace' : 'A_Father_Idle', 0.5);
    this.turnFatherTo(this.frontLook.position.x, this.frontLook.position.z, 0.6);
    if (!live(await this.wait(this.tune.siegeLanding))) return;
    // the door is tried: the handle turns, the chain bites, the barricade jolts and scrapes
    const fm = this.mark('front_try').pos;
    const tr = this.playSound('door_try', { occlusion: true });
    tr.setPosition(_v.set(fm[0], fm[1], fm[2]));
    tr.setOcclusion(this.tune.tryOcclusion, 0);
    this.actStartle(this.tune.actTry, 'try');
    // her eyes go to the door (the look-at with no idle wait: a look of the player's still wins)
    this.gazeOn = this.frontLook;
    this.gazeHead = null;
    this.gazeWait = Math.max(this.gazeWait, this.tune.gazeIdle + GAZE_EASE_IN);
    this.handoverPullLeft = this.tune.tryLook;
    if (!live(await this.wait(this.tune.archGo))) return;
    // her mother goes to the arch and drags the blackout aside: the way to the closet
    this.motherToArch();
    if (!live(await this.wait(Math.max(0, this.tune.tryChain1 - this.tune.archGo)))) return;
    // in to the chain: the door stays forced open on it, the barricade shoved, the candle on it
    // knocked out: her father's chest set is the light by the door now, cold on the gap
    this.frontHeldTo = this.tune.tryOpen;
    this.jolt(this.tune.frontJolt, this.tune.barricadeJolt, false);
    this.knockCandle();
    if (!live(await this.wait(this.tune.fingersAt))) return;
    // and through the gap, at the chain, fingers: long, too many joints, curling round the
    // edge onto their side of the door (eater B outside on the landing, A_SoulEater_DoorPeer's
    // reach, its knuckles kept on the edge: posePeer's holdOn, off the floor too)
    this.fingersThrough();
    if (!live(await this.wait(Math.max(0, this.tune.tryChain2 - this.tune.tryChain1 - this.tune.fingersAt)))) return;
    this.frontHeldTo = this.tune.tryOpenHard;
    this.jolt(this.tune.frontJoltHard, this.tune.barricadeJoltHard, true);
    if (!live(await this.wait(Math.max(0, this.tune.tryToFlicker - this.tune.tryChain2)))) return;
    // every screen in the flat stutters at once and the room nearly goes black (siegeDark*):
    // in the dark the fingers are gone and the door falls back on the barricade
    this.flickerAll(this.tune.flicker);
    this.siegeDarkT = 0;
    this.siegeExposure = ctx.renderer.exposure;
    if (!live(await this.wait(this.tune.siegeDarkIn + this.tune.siegeDarkHold * 0.5))) return;
    this.fingersGone();
    if (!live(await this.wait(Math.max(0, this.tune.flicker - this.tune.siegeDarkIn - this.tune.siegeDarkHold * 0.5)))) return;
    // the father turns from the door to her
    this.turnFatherToHer(this.tune.fatherTurn);
    this.actCue('closet_now');
    this.actLookAt('father', 'leah', 0.2, -1);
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
   * The siege before a word of it is spoken (the opening's first ~18 s): twice, between the
   * lines, the chain is tried softly (a rattle; the door eases in a degree or so and back; the
   * light in the gap flares with it), the second time her father looks round at it. Stands down
   * once the long silence outside has begun.
   */
  private async pressure(gen: number): Promise<void> {
    const live = (ok: boolean): boolean => ok && this.alive && gen === this.openingGen && !this.dread;
    if (!live(await this.wait(this.tune.rattleAt))) return;
    this.rattle(false);
    if (!live(await this.wait(Math.max(0.5, this.tune.rattleAgain - this.tune.rattleAt)))) return;
    this.rattle(true);
  }

  /**
   * THE SIEGE. Up the stairwell, behind the front door: slow wet steps, one by one, nearer
   * (paths.siege_steps, each a little louder), under the opening's last lines ("It's loud."
   * starts it), and they stop at their door: the light in the gap round it dims as whatever it
   * is comes to stand in front of it. Resolves false if the opening stood down.
   */
  private async climb(gen: number): Promise<boolean> {
    const live = (ok: boolean): boolean => ok && this.alive && gen === this.openingGen;
    if (!live(await this.wait(this.tune.hushToStairwell))) return false;
    const steps = this.def.paths?.siege_steps?.points ?? [];
    for (let i = 0; i < steps.length; i++) {
      const k = steps.length > 1 ? i / (steps.length - 1) : 1;
      this.siegeStep(steps[i], k, i === 0);
      this.gap.stand = k * k;
      if (!live(await this.wait(this.tune.siegeStepGap * (1 + 0.25 * k)))) return false;
    }
    return true;
  }

  /** A soft try of the chain: the door eased in on it and back, the chain's rattle, the gap's light flaring. */
  private rattle(look: boolean): void {
    this.frontKickT = 0;
    this.frontKickDeg = this.tune.rattleDeg;
    this.playSound('chain').setPosition(this.frontTry);
    this.actStartle(this.tune.actRattle, 'rattle');
    if (look) this.glanceAt(this.fatherGlance, this.frontLook.position);
  }

  /** "Loud means safe": the long silence outside begins (the rain drops out, the sirens sink, the room tone with them). */
  private hush(): void {
    if (this.dread) return;
    this.dread = true;
    if (this.ctx.hud.hintShown === 'move') this.ctx.hud.hideHint();
    this.rain?.setVolume(0, 2.0);
    this.sirensDown(1.8);
    this.ctx.audio.setRoomTone(0.25, 2.0);
  }

  /** The try's first push knocks the candle stub on the coffee table out: his chest set keys the door from here. */
  private knockCandle(): void {
    if (this.candleOut) return;
    this.candleOut = true;
    this.snuff('barricade');
    this.playSound('gutter', { noCaption: true }).setPosition(_v.set(this.candleDefs.barricade.pos[0], this.candleDefs.barricade.pos[1] + 0.1, this.candleDefs.barricade.pos[2]));
    this.auxLight.color.set(FATHER_KEY);
    this.auxLight.distance = this.tune.fatherKeyRange;
  }

  /** Eater B's fingers come round the front door's edge through the gap (fingersW eases in: updateAnimations). */
  private fingersThrough(): void {
    this.actCue('fingers');
    const e = this.eaterB;
    e.obj.scale.setScalar(this.tune.fingersScale);
    // on the landing, facing the door (-x), its left hand toward the latch side; holdOn puts its knuckles on the edge
    e.obj.position.set(this.frontDoorAt.x + 0.9, 0, this.frontDoorAt.z + 0.1);
    e.obj.rotation.set(0, -Math.PI / 2, 0);
    e.obj.visible = true;
    // from its reach (3.5 s in: the arm out, the hand at the leaf's height); held there, the root
    // lifted with it (holdOn withY): behind the door and the wall nothing but the hand shows
    e.takes.play('A_SoulEater_DoorPeer', 0, FINGERS_FROM, true);
    this.fingersOn = true;
    this.fingersW = 0;
    this.fingersTo = 1;
    // her eyes narrow onto them (a slow push; given back in the dark)
    this.ctx.player.fovTarget = this.tune.fingersFov;
    this.ctx.player.fovRate = 2.2;
    this.playSound('leaf', { noCaption: true, volume: (this.soundAt('leaf').volume ?? 1) * 0.6 }).setPosition(this.frontTry);
  }

  /** In the dark, the fingers are gone and the door falls back shut on the barricade. */
  private fingersGone(): void {
    this.fingersOn = false;
    this.fingersW = this.fingersTo = 0;
    this.eaterB.obj.visible = false;
    this.eaterB.obj.position.y = 0;
    this.eaterB.obj.scale.setScalar(1);
    this.ctx.player.fovTarget = null;
    this.frontHeldTo = 0;
    this.frontKickT = -1;
    this.playSound('blow', { noCaption: true, volume: (this.soundAt('blow').volume ?? 1) * 0.7 }).setPosition(this.frontTry);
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

  /** The father turns to face the world point (x, z) over `dur` s. */
  private turnFatherTo(x: number, z: number, dur: number): void {
    const f = this.father.obj.position;
    const to = unwrapNear(Math.atan2(x - f.x, z - f.z), this.father.obj.rotation.y);
    this.fatherTurn = { t: 0, dur: Math.max(0.05, dur), from: this.father.obj.rotation.y, to };
  }

  /**
   * A replay skips the opening (hold Interact, HoldToSkip): like a cutscene skip, a fade to
   * black, the opening's end state while black (the set in her arms, her mother aside, the
   * father turned to her, the rain gone and the sirens low, the checkpoint saved: "Closet. Now." is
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
    this.dread = true;
    this.rain?.setVolume(0, 0.2);
    this.sirensDown(0.2);
    ctx.audio.setRoomTone(0.25, 0.2);
    this.knockedIn();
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
    this.sirensDown(0);
    ctx.audio.setRoomTone(0.25, 0);
    this.knockedIn();
    ctx.fade.cut(1);
    void ctx.fade.to(0, 1.6);
    this.toWalk();
  }

  /** The siege's end state at once (a skip, a restart): the barricade knocked in, the room's light back, the front door shut on its chain. */
  private knockedIn(): void {
    this.barricadeOff = this.barricadeTo = this.tune.barricadeJolt + this.tune.barricadeJoltHard;
    this.barricade.position.x = -this.barricadeOff;
    this.frontKickT = -1;
    this.frontHeld = this.frontHeldTo = 0;
    this.setDoor(this.doors.front, this.frontRest);
    this.fingersOn = false;
    this.fingersW = this.fingersTo = 0;
    this.eaterB.obj.visible = false;
    this.eaterB.obj.position.y = 0;
    this.eaterB.obj.scale.setScalar(1);
    this.ctx.player.fovTarget = null;
    this.gap.stand = 1;
    this.gap.openDeg = 0;
    this.knockCandle();
    this.siegeDarkT = -1;
    this.roomK = 1;
    this.candleDim = 1;
    if (this.siegeExposure > 0) this.ctx.renderer.exposure = this.siegeExposure;
    this.siegeExposure = -1;
    for (let i = 0; i < this.roomAmbients.length; i++) this.roomAmbients[i].intensity = this.roomAmbientBase[i];
    this.ctx.renderer.setLiftScale(this.tune.openLift);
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
    // the front door takes blows behind her (blow*), and the candles go out behind her as she passes
    this.blowIn = this.tune.blowFirst;
    this.blowNext = this.tune.blowGap;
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
    const sp = this.spawnPos();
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
      // up, with nothing in her hands now: holding herself together (A_Mother_Fret)
      if (ok && this.phase === 'opening') this.mother.takes.play(this.hasTake('model.mother', 'A_Mother_Fret') ? 'A_Mother_Fret' : 'A_Mother_Idle', this.tune.rise);
    });
    void this.wait(this.tune.asideAt).then((ok) => {
      // never over her walk to the arch: once the try has sent her there, the step aside is passed
      if (!ok || this.phase !== 'opening' || this.motherToArchStarted) return;
      const m = this.mother.obj;
      this.motherMove = { t: 0, dur: this.tune.asideDur, from: m.position.clone(), to: this.motherAsideAt, fromYaw: m.rotation.y, toYaw: this.motherAsideYaw, late: true, then: null };
    });
  }

  /** The stairwell: her mother crosses to the arch and drags the curtain aside (ARCH_*). */
  private motherToArch(): void {
    const m = this.mother.obj;
    this.motherToArchStarted = true;
    this.motherStep = null;
    this.motherMove = {
      t: 0, dur: this.tune.archWalk, from: m.position.clone(), to: this.motherArchAt, fromYaw: m.rotation.y, toYaw: this.motherArchYaw, late: false,
      then: () => {
        if (this.phase !== 'opening' && this.phase !== 'walk') return;
        this.drawArch(this.arch, 1, this.tune.archDraw);
        // then she holds there, listening: a hand to her mouth, her weight toward the door, her
        // head turned to the barricade (A_Mother_Dread, ART r10 #3: she stood rigid on this beat)
        this.mother.takes.play('A_Mother_Dread', this.tune.archDraw);
        this.ctx.audio.play('sfx.brush.fabric', { volume: this.tune.archSweep, position: _v.set(this.arch.pivot.position.x + 0.3, 1.2, this.arch.pivot.position.z) });
      },
    };
  }

  /** One wet step on the stairwell at `at` (k 0 far .. 1 at the door: louder, less muffled). */
  private siegeStep(at: readonly number[], k: number, first: boolean): void {
    const base = this.soundAt('siege_step').volume ?? 1;
    const s = this.playSound('siege_step', { occlusion: true, noCaption: !first, volume: base * (this.tune.siegeFar + (1 - this.tune.siegeFar) * k) });
    // every step nearer: their heads go to the door and stay there, a smaller start each time
    this.actStartle(this.tune.actRattle * (first ? 0.8 : 0.35), first ? 'stairs' : undefined);
    s.setPosition(_v.set(at[0], at[1], at[2]));
    s.setOcclusion(this.tune.siegeOcclusion * (1 - 0.4 * k), 0);
  }

  /**
   * The front door kicked in against its chain by `deg` and the barricade knocked `push` m into
   * the room (cumulative: it never goes back); the chair on top judders; with `scrape` its feet
   * scrape over the boards.
   */
  private jolt(deg: number, push: number, scrape: boolean): void {
    this.frontKickT = 0;
    this.frontKickDeg = deg;
    this.barricadeTo += push;
    this.chairShake = this.tune.barricadeShake;
    if (scrape) this.playSound('scrape');
    this.actStartle(this.tune.actJolt * (scrape ? 1 : 0.8));
  }

  /** Every screen in the flat stutters at once for `dur` s (sound: sfx.p1.flicker at `volume`). */
  private flickerAll(dur: number, volume = 0.8, noCaption = false): void {
    this.flickerK = dur;
    this.flickerSfx = this.ctx.audio.play('sfx.p1.flicker', { volume, noCaption });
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
      this.actCue('closet');
      this.actLookAt('mother', 'leah', 0.4, -1);
      // her right hand near the shut right leaf from the first frame; the left goes to the open
      // leaf's edge just before she swings it (closet_close)
      this.reachW = 0;
      this.reachTo = 0;
      this.swingDoor(this.doors.closetR, 0, 0);
      this.swingDoor(this.doors.closetL, this.tune.closetLeftOpen, 0);
      // the father takes his place at the end of the hall, his screen toward Leah's door;
      // behind him the parents' door left ajar, the bathroom's open (the way the thing goes)
      this.father.obj.position.copy(this.fatherGuard);
      this.father.obj.rotation.set(0, Math.PI, 0);
      this.father.takes.play('A_Father_Idle', 0);
      this.fatherHiss?.setPosition(_v.set(this.fatherGuard.x, 1.3, this.fatherGuard.z - 0.15));
      // his chest set's light, out ahead of him: up into his face
      this.auxLight.position.set(this.fatherGuard.x, this.tune.guardLightY, this.fatherGuard.z - this.tune.guardLightOut);
      this.swingDoor(this.doors.parents, this.tune.holdParentsOpen, 0);
      // Leah's own door shut on the hall, his back against it: they come through it (beat burst)
      this.swingDoor(this.doors.leah, this.tune.holdLeahOpen, 0);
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
      // she takes the leaf by its edge (her left hand to it: shared/armReach.ts, eased in over
      // closeReachIn) and shuts it all the way but for a finger's width, her hand riding the edge;
      // it settles open to the crack later
      this.reachTo = 1;
      void this.wait(this.tune.closeReachIn).then((ok) => {
        if (!ok || this.motherLeave === -2) return;
        this.swingDoor(this.doors.closetL, this.tune.closetShutDeg, this.tune.closetShut);
      });
      this.tvKeyTo = this.tune.tvKeyShut;
      // the door shut, she gets up and backs away from it, her eyes on it, to where she will stand (mark mother_watch)
      void this.wait(this.tune.motherLeaveAt).then((ok) => {
        if (!ok || this.motherLeave === -2) return;
        // she lets go of the shut leaf and gets up
        this.reachTo = 0;
        this.mother.takes.play('A_Mother_Idle', 1.0);
        this.motherLeave = 0;
      });
    } else if (name === 'p1.mother_blink') {
      // the line said, she shuts her eyes a moment on it (the close-up's held beat)
      this.motherLids?.blink();
    } else if (name === 'p1.hold_still') {
      void this.holdStill();
    } else if (name === 'p1.after_setup') {
      this.actCue('after');
      this.actors.youngleah?.setSob(1);
      // cutscene p1_after: her body in the closet for its last shot, her hand over her mouth
      this.huddle.obj.rotation.set(0, 0, 0);
      this.huddle.takes.play('A_LeahYoung_Hush', 0);
      this.spillTo = this.tune.afterSpill;
      // a little cold light along the slipper's edge, from the crack's side (the aux light, free)
      this.auxLight.color.set('#a8c8e4');
      this.auxLight.distance = 1.4;
      this.auxLight.position.set(this.slipper.position.x - 0.3, 0.22, this.slipper.position.z - 0.45);
      this.rimOnEater = false;
      this.rim = this.rimTo = this.tune.slipperRim;
    } else if (name === 'p1.after_face') {
      // the crack from outside: her set's light on her face behind it
      this.tvKey = this.tune.afterTvKey;
    } else if (name === 'p1.after_black') {
      // then nothing: cut to black, her hiss alone
      this.phase = 'end';
      this.quietTaking(0.08);
      this.siren?.stop(0.08);
      this.sirenFar?.stop(0.08);
      this.siren = this.sirenFar = null;
      ctx.fade.cut(1);
    } else if (name === 'p1.to_p2') {
      this.toP2();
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
   * down with it, the mother back from the doorway at her `mother_watch` mark, her pending
   * exit cancelled.
   */
  private closetShut(): void {
    this.swingDoor(this.doors.closetL, this.tune.closetShutDeg, 0);
    this.tvKeyTo = this.tune.tvKeyShut;
    this.motherLeave = -2;
    this.reachW = this.reachTo = 0;
    const m = this.mother.obj;
    m.position.copy(this.motherWatch);
    m.rotation.set(0, Math.PI, 0);
    this.mother.takes.play('A_Mother_Idle', 0);
  }

  private async holdStill(): Promise<void> {
    const ctx = this.ctx;
    this.phase = 'hold';
    // shut in: the bars close with the leaves
    this.ctx.renderer.setBars('p1:closet', true, 1.6);
    // the bust-in, the taking and the peer: the HUD steps away (only the essential "Don't move." may show)
    this.hushHud(true, 'taking');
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
    // up at their faces: a child on the floor looking at her parents
    p.pitch = THREE.MathUtils.degToRad(this.tune.crackPullPitch);
    p.velocity.set(0, 0, 0);
    p.lookLimit = CRACK_LOOK;
    this.pullLeft = -1;
    this.holdTime = 0;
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
      if (a.isAmbientLight) {
        a.intensity *= this.tune.holdAmbient;
        this.holdAmbients.push(a);
        this.holdAmbientBase.push(a.intensity);
      }
    }
    // and the renderer's sky lift with it (Phase 8: the fill every surface gets): at its whole
    // strength it lit the leaves' inner faces brighter than the hall between them
    this.ctx.renderer.setLiftScale(this.tune.holdLift);
    this.hallLights();
    this.stageTaking();
    // the picture's exposure the black takes down (beat blackout) and gives back (screens_back)
    this.holdExposure = ctx.renderer.exposure;
    this.blackK = this.blackTo = 1;
    // her door shut on the hall: the candlelight in the line under it
    this.underDoor.visible = !this.burst;
    this.underK = this.underTo = this.burst ? 0 : this.tune.gapUnder;
    this.skipper.start();
    // the beats (scenes.json p1 beats.hold_still), in time order, on game time
    const beats = this.def.beats?.hold_still ?? [];
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      // each wait is measured against the hold's own clock, so the frame a wait overshoots by
      // never adds up over the beats (a slow machine heard the scream late on the picture)
      if (b.t > this.holdTime) {
        if (!(await this.wait(b.t - this.holdTime))) return;
      }
      // skipped meanwhile (HOLD TO SKIP): the rest never plays
      if (this.phase !== 'hold') return;
      this.holdBeat(b, beats[i + 1]);
    }
  }

  /**
   * The taking's opening positions: her mother where she backed away to (mark mother_watch),
   * facing the closet, the other small set live in her arms (its hiss, its light on her: the
   * crt light moved to it); her father on guard. The things are hidden.
   */
  private stageTaking(): void {
    this.actCue('hold');
    const m = this.mother.obj;
    this.motherLeave = -1;
    m.visible = true;
    m.position.copy(this.motherWatch);
    m.rotation.set(0, Math.PI, 0);
    this.mother.takes.play('A_Mother_HoldTV', 0.6);
    this.motherSet.visible = true;
    this.setHeld = true;
    this.setDead = false;
    this.crtLight.distance = this.tune.setRange;
    this.motherHiss = this.playSound('set_hiss', { noCaption: true, offset: 1.3 });
    this.setRestAt.set(this.setRest.pos[0], this.setRest.pos[1], this.setRest.pos[2]);
  }

  /** A look left alone is drawn back to the crack for `seconds` (updateCrackPull; the player's own look ends it). */
  private pull(seconds: number): void {
    this.pullToYaw = CRACK_LOOK.yaw;
    // before the black at their faces; from it on lower, on what lies on the boards
    this.pullToPitch = THREE.MathUtils.degToRad(this.burst || this.blackTo < 1 ? this.tune.burstPitch : this.tune.crackPullPitch);
    this.pullLeft = seconds;
    this.pullYaw = this.ctx.player.yaw;
    this.pullPitch = this.ctx.player.pitch;
  }

  /** The thing's hum, at its chest, in from nothing over `over` s (one at a time). */
  private humOn(chest: THREE.Object3D | null, over: number, volume: number): void {
    this.eaterHum?.stop(0.2);
    this.eaterHum = this.playSound('eater_hum', { noCaption: true, volume: 0 });
    this.eaterHum.setVolume(volume, over);
    this.eaterHumOn = chest;
  }

  /** The drag's loop, following `on`. */
  private dragOnBoards(on: THREE.Object3D, volume: number): void {
    this.dragSfx?.stop(0.1);
    this.dragSfx = this.playSound('drag', { volume });
    this.dragOn = on;
  }

  /**
   * HOLD TO SKIP during the taking: like a cutscene's skip, never a cut: everything of the
   * piece fades with the picture (SKIP_FADE_OUT), then the black and P.2 as the played ending.
   */
  private async skipTaking(): Promise<void> {
    if (this.phase !== 'hold') return;
    this.phase = 'end';
    this.quietTaking(SKIP_FADE_OUT);
    await this.ctx.fade.to(1, SKIP_FADE_OUT);
    if (!this.alive) return;
    this.toP2();
  }

  /** The sirens sink under the hush (tuning sirenHush of their level) and go on under the rest of the scene. */
  private sirensDown(over: number): void {
    const k = this.tune.sirenHush;
    this.siren?.setVolume((this.soundAt('siren').volume ?? 0) * k, over);
    this.sirenFar?.setVolume((this.soundAt('siren_far').volume ?? 0) * k, over * 1.25);
  }

  /** Every sound of the taking but her set's hiss, out over `fade` s. */
  private quietTaking(fade: number): void {
    this.motherHiss?.stop(fade);
    this.eaterHum?.stop(fade);
    this.dragSfx?.stop(fade);
    this.struggleSfx?.stop(fade);
    this.muffled?.stop(fade);
    this.breath?.stop(fade);
    this.warp?.stop(fade);
    this.setWarpSfx?.stop(fade);
    this.rollSfx?.stop(fade);
    this.rollSfx = null;
    this.peerBreath?.stop(fade);
    this.peerBreath = null;
    this.mawT = -1;
    this.ctx.renderer.setStatic('p1.glimpse', 0);
    this.ctx.renderer.setStatic('p1.flare', 0);
    this.ctx.renderer.setStatic('p1.roll', 0);
    this.flare = -1;
    this.flickerSfx?.stop(fade);
    this.fatherHiss?.stop(fade);
    this.crtHiss?.stop(fade);
    this.motherHiss = this.eaterHum = this.dragSfx = this.struggleSfx = this.muffled = this.breath = null;
    this.eaterHumOn = this.dragOn = null;
  }

  /** The hiss goes on over the black into P.2 (handed over: it never waits on the load). */
  private toP2(): void {
    if (this.hiss) {
      handOver(this.ctx, HISS_BRIDGE, this.hiss, 'p2');
      this.hiss = null;
    }
    void this.advance({ fadeOut: 0 });
  }

  // ------------------------------------------------------------------ the closet (beats.peer)

  /**
   * After "Then nothing": it comes for her. Steps up the hall to her room, it stands at the closet
   * doors, its fingers curl round the left leaf's edge and ease it open, and its blank head comes
   * down to the gap. HOLD STILL: any push on the move keys (or the crouch) rustles her pyjamas and
   * drains her set (tuning peerDrain: a battery of its own); empty, the picture dies and it opens
   * the doors (peerFail). Held still, the set comes back loud, and it lets go and goes. The
   * checkpoint p1_peer is written as it starts: a failure begins here again (resumePeer).
   * Unreal: a Level Sequence on game time whose watch window drives a Blueprint "move intent"
   * check; the fail branch a second sequence and a checkpoint load.
   */
  private async peer(restored: boolean): Promise<void> {
    const ctx = this.ctx;
    if (this.phase !== 'hold') return;
    if (!restored) {
      ctx.flags.set('p1_peer', true);
      ctx.save.write({ scene: this.id, spawn: 'closet', checkpoint: 'p1_peer' });
    }
    this.peerBattery = new TvBattery({ walkSeconds: this.tune.peerDrain, runFactor: 1, start: 1, low: this.tune.peerLow });
    this.peerTime = 0;
    this.peerStep = 0;
    this.peerStepAway = 0;
    ctx.player.lookLimit = this.peerLook;
    const beats = this.def.beats?.peer ?? [];
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (b.t > this.peerTime) {
        if (!(await this.wait(b.t - this.peerTime))) return;
      }
      if (this.phase !== 'hold') return;
      this.peerBeat(b);
    }
  }

  /** The look, left alone, is eased to (yaw, pitch°) for `seconds` (updateCrackPull; the player's own look ends it). */
  private pullTo(yaw: number, pitchDeg: number, seconds: number): void {
    this.pullToYaw = yaw;
    this.pullToPitch = THREE.MathUtils.degToRad(pitchDeg);
    this.pullLeft = seconds;
    this.pullYaw = this.ctx.player.yaw;
    this.pullPitch = this.ctx.player.pitch;
  }

  /** One wet step of the thing's in the hall (paths.peer_steps point `i`; k 0 far .. 1 at the doors). */
  private peerStepAt(i: number, k: number, caption: boolean): void {
    const pts = this.def.paths?.peer_steps?.points;
    if (!pts || pts.length === 0) return;
    const at = pts[Math.max(0, Math.min(pts.length - 1, i))];
    const base = this.soundAt('peer_step').volume ?? 1;
    const s = this.playSound('peer_step', { noCaption: !caption, volume: base * (this.tune.siegeFar + (1 - this.tune.siegeFar) * k) });
    s.setPosition(_v.set(at[0], at[1], at[2]));
  }

  /** It backs away up the hall in A_SoulEater_BackAway (1.1 m/s at scale 1: the path's speed is that x peerScale). */
  private peerLeave(): void {
    const path = this.def.paths?.peer_leave;
    if (!path) return;
    this.eaterA.takes.play('A_SoulEater_BackAway', 0.6);
    this.peerPath.start(this.eaterA.obj, path.points, path.speed, 1.6, 3);
    this.peerLeaving = true;
  }

  private peerBeat(b: BeatDef): void {
    const ctx = this.ctx;
    const dur = b.duration ?? 0;
    const calm = ctx.settings.get('reduceFlashing');
    const n = this.def.paths?.peer_steps?.points.length ?? 1;
    switch (b.id) {
      case 'hush':
        // she holds her breath
        this.breath?.setVolume(this.tune.breathHeld, 1.2);
        break;
      case 'step_1':
      case 'step_2':
      case 'step_3':
      case 'step_4':
      case 'step_5': {
        const i = this.peerStep++;
        this.peerStepAt(i, n > 1 ? i / (n - 1) : 1, i === 0);
        break;
      }
      case 'stand': {
        // it stands at the doors: the crack goes dark with its body, her set's spill on its coat
        const e = this.eaterA;
        e.obj.scale.setScalar(this.tune.peerScale);
        e.obj.position.copy(this.peerStand);
        e.obj.rotation.set(0, THREE.MathUtils.degToRad(this.mark('peer_stand').yaw), 0);
        e.obj.visible = true;
        e.takes.play('A_SoulEater_DoorPeer', 0, 0, true);
        this.peerBase.copy(this.peerStand);
        this.peerOn = true;
        this.peerGripW = 0;
        this.peerGrip = false;
        this.peerLeaving = false;
        this.humOn(this.eaterAChest, 2.0, this.tune.peerHum);
        // and its breath, close: slow, wet, through the gap
        this.peerBreath?.stop(0.1);
        this.peerBreath = this.playSound('peer_breath', { volume: 0 });
        this.peerBreath.setVolume(this.soundAt('peer_breath').volume ?? 1, 2.5);
        // its own pale light, faint, on its front (the aux light rides at its chest)
        this.auxLight.color.set('#b4cadc');
        this.auxLight.distance = this.tune.rimRange;
        this.rim = 0;
        this.rimTo = this.tune.rimLight * this.tune.glimpse * this.tune.peerRim;
        this.rimOnEater = true;
        // her set's spill through the gap, low: it lights the thing from under
        this.crtLight.position.set(this.crackSpill.x, this.tune.peerSpillY, this.crackSpill.z);
        this.spillTo = this.tune.peerSpill;
        this.peerWatch = true;
        this.peerRustleGap = 0;
        this.pull(dur * 0.5);
        break;
      }
      case 'grip':
        // its long fingers curl round the leaf's edge; the leaf creaks under them
        this.peerGrip = true;
        this.playSound('leaf', { noCaption: true, volume: (this.soundAt('leaf').volume ?? 1) * 0.35 }).setPosition(this.leafEdge.getWorldPosition(_v));
        this.pullTo(CRACK_LOOK.yaw, this.tune.peerFingerPitch, 2.4);
        break;
      case 'open':
        // and eases it open
        this.swingDoor(this.doors.closetL, this.tune.peerOpenDeg, dur);
        this.playSound('leaf').setPosition(this.leafEdge.getWorldPosition(_v));
        break;
      case 'roll':
        // its head comes down to the gap; her set flickers, its picture rolls
        this.rollTo = 1;
        this.rollSfx = this.ctx.audio.play('sfx.p1.warp', { loop: true, volume: 0, position: _v.set(this.tv.position.x, this.tv.position.y + 0.1, this.tv.position.z), refDistance: 0.8 });
        this.rollSfx.setVolume(this.tune.warpVol * (calm ? 0.5 : 0.8), dur * 0.5);
        this.eaterHum?.setVolume(this.tune.peerHum * 1.25, dur);
        this.pullTo(CRACK_LOOK.yaw, this.tune.peerHeadPitch, dur + 1.5);
        break;
      case 'glimpse':
        // its head at the gap, her set surges (a tear of static, its light up its face), and for a
        // moment the seam of the head splits: the petals part, the rings inside. Then shut. No sting
        this.mawT = 0;
        this.mawDur = Math.max(0.1, dur);
        this.peerBreath?.setVolume((this.soundAt('peer_breath').volume ?? 1) * 1.6, 0.15);
        break;
      case 'tilt':
        // it holds there, and tilts its head
        this.eaterA.takes.play('A_SoulEater_DoorTilt', 0.9, 0, true);
        break;
      case 'loud':
        // held still, her set comes back loud: the roll gone, the hiss up, the light full on its face
        this.rollTo = 0;
        this.loudTo = 1;
        this.rollSfx?.stop(0.6);
        this.rollSfx = null;
        break;
      case 'withdraw': {
        // it lets go: the fingers slide off the edge, it rises. HOLD STILL ends
        this.peerWatch = false;
        const e = this.eaterA.obj;
        this.peerBase.copy(e.position);
        this.peerGrip = false;
        this.peerGripW = 0;
        this.eaterA.takes.play('A_SoulEater_DoorWithdraw', 0.5, 0, true);
        // the leaf, let go, drifts back toward the crack
        this.swingDoor(this.doors.closetL, this.tune.crackDeg + (this.tune.peerOpenDeg - this.tune.crackDeg) * 0.4, dur + 2);
        break;
      }
      case 'back':
        // it goes as it came, never vanishing in her sight: backward, bowed, its face kept on the
        // closet, out through the broken door and up the hall (paths.peer_leave) till the corner hides it
        this.peerLeave();
        this.pullTo(CRACK_LOOK.yaw, this.tune.peerLeavePitch, dur);
        this.peerBreath?.stop(dur * 0.5);
        this.peerBreath = null;
        this.eaterHum?.setVolume(this.tune.peerHum * 0.5, dur);
        break;
      case 'step_away_1':
      case 'step_away_2':
      case 'step_away_3': {
        const i = n - 2 - this.peerStepAway++;
        this.peerStepAt(i, Math.max(0, n > 1 ? i / (n - 1) : 0) * 0.8, false);
        if (this.peerStepAway === 1) {
          this.eaterHum?.stop(2.0);
          this.eaterHum = null;
          this.eaterHumOn = null;
        }
        break;
      }
      case 'front_door':
        // far off, the barricade scrapes at the front door. Then nothing
        this.playSound('scrape', { occlusion: true }).setOcclusion(0.75, 0);
        break;
      case 'exhale':
        this.loudTo = 0;
        this.breath?.setVolume(this.tune.breathLook, 1.0);
        break;
      case 'after':
        void this.after();
        break;
      default:
        console.warn(`[p1] unknown peer beat "${b.id}"`);
    }
  }

  /**
   * The set died while it was at the doors: the picture to black and only its afterglow
   * (peerFailGlow), and in it the thing pulls the leaf wide (peerFailOpen) and leans in
   * (peerFailLean). The fade, then the checkpoint p1_peer (resumePeer), or the scene at the closet.
   */
  private async peerFail(): Promise<void> {
    const ctx = this.ctx;
    if (this.phase !== 'hold' || !this.peerWatch) return;
    this.phase = 'peerFail';
    this.peerWatch = false;
    this.skipper.stop();
    ctx.audio.play('sfx.p1.tv.dead', { volume: 0.7 });
    this.hiss?.stop(0.05);
    this.hiss = null;
    this.rollSfx?.stop(0.05);
    this.rollSfx = null;
    this.rollTo = this.rollK = 0;
    this.peerGlow = 1;
    // it lets go of the edge and pulls the leaf wide, and its head comes in
    const e = this.eaterA.obj;
    this.peerBase.copy(e.position);
    this.peerGrip = false;
    this.peerGripW = 0;
    this.peerLean = { t: 0, from: e.position.clone() };
    this.swingDoor(this.doors.closetL, this.tune.peerFailOpen, 1.1);
    this.playSound('leaf', { volume: (this.soundAt('leaf').volume ?? 1) * 1.4 }).setPosition(this.leafEdge.getWorldPosition(_v));
    this.eaterHum?.setVolume(this.tune.peerHum * 1.6, 0.8);
    this.breath?.setVolume(this.tune.breathLook, 0.3);
    const failing = (ok: boolean): boolean => ok && this.alive && this.phase === 'peerFail';
    if (!failing(await this.wait(1.4))) return;
    if (!failing(await ctx.fade.to(1, 0.7))) return;
    this.quietTaking(0.3);
    if (!failing(await this.wait(0.6))) return;
    const ok = await ctx.save.restore();
    if (!ok && this.alive) void this.requestScene(this.id, { spawn: 'closet', fadeOut: 0 });
  }

  /**
   * The checkpoint p1_peer: the closet after "Then nothing", as the played taking left it (the
   * leaves at their crack, her parents' door shut, the hall dark, the mother's dead set and her
   * slipper on the boards, her own set hissing in her lap), faded in; then the climax again.
   */
  private async resumePeer(): Promise<void> {
    const ctx = this.ctx;
    const p = ctx.player;
    this.phase = 'hold';
    // shut in: the bars close with the leaves
    this.ctx.renderer.setBars('p1:closet', true, 1.6);
    this.hushHud(true, 'taking');
    ctx.flags.set('p1_closet_now', true);
    ctx.input.lock('p1:closet', { move: true, look: false });
    p.tuning.eyeStand = this.tune.seatedEye;
    p.tuning.eyeCrouch = this.tune.seatedEye;
    const sp = this.def.spawns?.closet;
    if (sp) p.teleport(sp.pos, sp.yaw);
    p.yaw = CRACK_LOOK.yaw;
    p.pitch = THREE.MathUtils.degToRad(this.tune.crackPullPitch);
    p.lookLimit = this.peerLook;
    ctx.hud.hideHint();
    this.dread = true;
    // the set in her lap, as the closet cutscene left it
    this.huddle.obj.visible = true;
    this.tvToHuddle();
    this.huddle.obj.visible = false;
    this.view.visible = false;
    p.arms.hide();
    this.scene.add(this.tvLight);
    this.tvLight.position.set(this.tv.position.x, this.tune.holdTvLightY, this.tune.holdTvLightZ);
    this.tvLight.distance = this.tune.holdTvRange;
    this.tvKey = this.tune.holdTvKey;
    this.tvKeyTo = -1;
    // the doors as the taking left them
    this.swingDoor(this.doors.closetL, this.tune.crackDeg, 0);
    this.swingDoor(this.doors.closetR, this.tune.crackDegRight, 0);
    this.swingDoor(this.doors.parents, 0, 0);
    this.wreckDoor();
    this.swingDoor(this.doors.bath, this.tune.holdBathOpen, 0);
    this.knockedIn();
    // nobody: what is left on the boards
    this.father.obj.visible = false;
    this.mother.obj.visible = false;
    this.eaterB.obj.visible = false;
    this.placeBodies();
    this.motherSet.visible = true;
    this.motherSet.position.set(this.setRest.pos[0], this.setRest.pos[1], this.setRest.pos[2]);
    this.motherSet.rotation.set(Math.PI / 2, THREE.MathUtils.degToRad(this.setRest.yaw), 0, 'YXZ');
    this.setHeld = false;
    this.setDead = true;
    const sl = this.mark('slipper_rest');
    this.slipper.position.set(sl.pos[0], sl.pos[1], sl.pos[2]);
    this.slipper.rotation.set(0, THREE.MathUtils.degToRad(sl.yaw), 0);
    this.slipper.visible = true;
    // the dark: every screen dead but hers, the hall candle out, the backlight behind a shut door
    this.fatherDead = true;
    this.crtDead = true;
    if (this.fatherScreenMesh && this.fatherDeadScreen) {
      this.fatherScreenMesh.visible = false;
      this.fatherDeadScreen.visible = true;
    }
    this.snuffHall(false);
    for (let i = 0; i < GUTTER_ORDER.length; i++) this.snuff(GUTTER_ORDER[i]);
    this.tableK = 0;
    this.hallLights();
    this.darkK = this.darkTo = this.tune.darkFloor * 2;
    for (let i = 0; i < this.scene.children.length; i++) {
      const a = this.scene.children[i] as THREE.AmbientLight;
      if (a.isAmbientLight) {
        a.intensity *= this.tune.holdAmbient;
        this.holdAmbients.push(a);
        this.holdAmbientBase.push(a.intensity);
      }
    }
    const fill = this.tune.darkFill + (1 - this.tune.darkFill) * this.darkK;
    for (let i = 0; i < this.holdAmbients.length; i++) this.holdAmbients[i].intensity = this.holdAmbientBase[i] * fill;
    ctx.renderer.setLiftScale(this.tune.holdLift * fill);
    this.crtLight.position.copy(this.crackSpill);
    this.crtLight.distance = this.tune.spillRange;
    this.spill = this.spillTo = this.tune.spill;
    this.auxLight.intensity = 0;
    this.rim = this.rimTo = 0;
    this.crack.visible = true;
    // the sounds: only her set and her breath, the sirens far under
    this.rain?.setVolume(0, 0);
    this.sirensDown(0);
    this.crtHiss?.stop(0);
    this.fatherHiss?.stop(0);
    this.crtHiss = this.fatherHiss = null;
    ctx.audio.setRoomTone(this.tune.silenceAir, 0);
    this.startHiss();
    this.breath = this.loop('sfx.p1.breath', { volume: 0, noCaption: true });
    this.breath.setVolume(this.tune.breathLook, 1.0);
    this.holdTime = 0;
    ctx.fade.cut(1);
    void ctx.fade.to(0, this.tune.peerRestoreFade);
    this.skipper.start();
    if (!(await this.wait(this.tune.peerRestoreFade * 0.5))) return;
    void this.peer(true);
  }

  /**
   * The thing at the doors, each frame after its take is sampled (updateAnimations): its root
   * where it stands (peerBase), leaning in on a failure, backing away; its knuckles kept on the
   * leaf's edge (flat/taking.ts holdOn) while it grips. No allocation.
   */
  private posePeer(dt: number): void {
    const e = this.eaterA.obj;
    if (this.peerLeaving) {
      // round the corner at the hall's end (the path's last point is out of the closet's sight): gone
      if (this.peerPath.update(dt)) {
        this.peerLeaving = false;
        this.peerOn = false;
        e.visible = false;
        this.rimOnEater = false;
        this.rimTo = 0;
      }
      return;
    }
    e.position.copy(this.peerBase);
    if (this.peerLean) {
      const l = this.peerLean;
      l.t += dt;
      const u = Math.min(1, l.t / 1.2);
      const k = u * u * (3 - 2 * u) * this.tune.peerFailLean;
      // in toward her eye, along its own facing
      e.position.set(l.from.x + Math.sin(e.rotation.y) * k, l.from.y, l.from.z + Math.cos(e.rotation.y) * k);
    }
    if (this.peerGripW > 0 && this.peerKnuckle) {
      e.updateMatrixWorld(true);
      this.doors.closetL.pivot.updateMatrixWorld(true);
      holdOn(e, this.peerKnuckle, this.leafEdge, this.peerGripW);
    }
  }

  /**
   * The climax each frame (phase hold / peerFail, once beats.peer runs): HOLD STILL's watch (a
   * push drains her set, rustles, raises its hum), the grip's weight, the set's roll and its
   * loud return, the afterglow of a failure.
   */
  private updatePeer(dt: number, ctx: GameContext, calm: boolean): void {
    this.peerTime += dt;
    if (this.peerWatch) {
      const push = ctx.input.moveIntent() > 0.25 || ctx.input.wasPressed('crouch');
      this.peerBattery.update(dt, push, false);
      if (push) {
        this.peerRustleGap -= dt;
        if (this.peerRustleGap <= 0) {
          this.peerRustleGap = this.tune.peerRustle;
          ctx.audio.play('sfx.brush.fabric', { volume: 0.55, position: ctx.player.position });
          ctx.hud.hint('hold_still');
        }
        this.eaterHum?.setVolume(this.tune.peerHum + this.tune.peerHumMoved * (1 - this.peerBattery.level), 0.2);
      } else this.peerRustleGap = 0;
      if (this.peerBattery.dead) void this.peerFail();
    }
    if (this.peerGrip) this.peerGripW = Math.min(1, this.peerGripW + dt / 0.9);
    this.rollK += (this.rollTo - this.rollK) * (1 - Math.exp(-2.2 * dt));
    this.loudK += (this.loudTo - this.loudK) * (1 - Math.exp(-(this.loudTo > this.loudK ? 3 : 1.2) * dt));
    ctx.renderer.setStatic('p1.roll', this.rollK * (calm ? 0.02 : 0.07));
    if (this.mawT >= 0) {
      this.mawT += dt;
      const up = 0.1;
      const down = 0.3;
      const t = this.mawT;
      this.mawK = t < up ? t / up : t < up + this.mawDur ? 1 : Math.max(0, 1 - (t - up - this.mawDur) / down);
      if (t > up + this.mawDur + down) this.mawT = -1;
      ctx.renderer.setStatic('p1.glimpse', this.mawK * (calm ? this.tune.glimpseStatic / 3 : this.tune.glimpseStatic));
    } else if (this.mawK > 0) {
      this.mawK = 0;
      ctx.renderer.setStatic('p1.glimpse', 0);
    }
    if (this.peerBreath && this.eaterAHead) this.peerBreath.setPosition(this.eaterAHead.getWorldPosition(_v));
    if (this.phase === 'peerFail') this.peerGlow = Math.max(0, this.peerGlow - dt / Math.max(0.1, this.tune.peerFailGlow));
  }

  /** Her set's picture rolling near the thing (a slow dark band through it) and its loud return: x its light, its static, its spill. */
  private peerSetK(t: number, calm: boolean): number {
    if (this.peerTime < 0) return 1;
    const rate = this.tune.peerRollRate * (calm ? 0.5 : 1);
    const depth = this.tune.peerRoll * (calm ? 0.5 : 1);
    const band = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * rate);
    return (1 - depth * this.rollK * band * band) * (1 + (this.tune.peerLoudKey - 1) * this.loudK) * (1 + this.tune.glimpseLight * this.mawK);
  }

  /** The last beat: the ending's two shots (cutscenes.json p1_after), then the black. */
  private async after(): Promise<void> {
    if (this.phase !== 'hold') return;
    this.skipper.stop();
    this.blackTo = 1;
    await this.ctx.cutscenes.play('p1_after');
  }

  /**
   * The hall as the hold sees it: the candle in her parents' room (the backlight they are
   * seen against, mark hold_backlight), his chest set strong enough to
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
    const calm = ctx.settings.get('reduceFlashing');
    switch (b.id) {
      case 'door_gives': {
        // far off up the hall, the front door gives: one last blow, the barricade going over
        const g = this.playSound('door_gives', { occlusion: true });
        g.setOcclusion(0.55, 0);
        void this.wait(0.35).then((ok) => {
          if (ok && this.phase === 'hold') this.playSound('scrape', { occlusion: true, noCaption: true }).setOcclusion(0.6, 0);
        });
        break;
      }
      case 'door_crack':
        // the doors, not latched, ease back open to their crack: the strip of hall light she watches through
        this.swingDoor(this.doors.closetL, this.tune.crackDeg, dur);
        this.swingDoor(this.doors.closetR, this.tune.crackDegRight, dur * 1.2);
        this.playSound('door_crack', { noCaption: true });
        break;
      case 'floorboard':
        // a board in the hall, right outside her door: her mother twists round to look, her father
        // sets his back to the door
        this.playSound('floorboard');
        this.mother.takes.play('A_Mother_LookBack', 0.6);
        this.father.takes.play('A_Father_Brace', 0.5);
        break;
      case 'at_door':
        // a wet step at her door, and the line of light under it breaks: something stands there
        this.playSound('peer_step').setPosition(this.doorStep);
        this.underTo = this.tune.gapUnder * this.tune.gapStand;
        break;
      case 'knock':
      case 'knock_2':
        this.actStartle(this.tune.actKnock * (b.id === 'knock' ? 0.85 : 1), 'knock');
        this.blowOnDoor(b.id === 'knock' ? this.tune.knockJolt : this.tune.knockJolt2, b.id === 'knock' ? 1 : 1.5, calm);
        break;
      case 'crt_dies':
        // the first to go: the living room's set, out of sight up the hall
        this.crtDead = true;
        this.crtHiss?.stop(0.04);
        this.crtHiss = null;
        this.playSound('crt_dies');
        break;
      case 'set_bends':
        // the set in her mother's arms bends: she looks down at it
        this.mother.takes.play('A_Mother_HoldTV', 0.4);
        this.setWarp = 0.001;
        this.setWarpRate = 1 / Math.max(0.2, dur);
        this.motherSet.getWorldPosition(_v);
        this.setWarpSfx = ctx.audio.play('sfx.p1.warp', { loop: true, volume: 0.0, position: _v, refDistance: 1.2 });
        this.setWarpSfx.setVolume(this.tune.warpVol * 0.8, dur);
        break;
      case 'screen_bends':
        // and his, with it
        this.warpK = 0.001;
        this.warp = ctx.audio.play('sfx.p1.warp', { loop: true, volume: 0.0, position: _v.set(this.fatherGuard.x, 1.3, this.fatherGuard.z - 0.15), refDistance: 1.5 });
        this.warp.setVolume(this.tune.warpVol, dur);
        break;
      case 'flicker':
        // every TV left flickers at once, harder and harder...
        this.flickerAll(dur);
        this.warp?.setVolume(this.tune.warpPeak, (next ? next.t - b.t : 1.2) * 0.8);
        break;
      case 'blackout':
        // ...and both their screens cut out together: a line, a dot, black. Everything cuts to
        // silence, Leah's own set too for a breath, and the dark comes in: the candle behind them
        // sinks to nothing, the hall candle goes out. Only her set's spill is left, through the crack.
        this.heldBlack = dur;
        this.killSet(calm);
        this.killFather(calm);
        // everything in the room goes black: the picture's exposure down to nothing over a
        // quarter second (the screens' collapse reads first), the line under the door out
        this.blackTo = 0.015;
        this.underTo = 0;
        // unseen, a look left alone comes down to where it will be when the screens are back
        this.pull(2.0);
        this.flickerSfx?.stop(0.02);
        this.flickerSfx = null;
        this.flickerK = 0;
        ctx.audio.caption('sfx.p1.silence');
        // not digital zero (that reads as a dropout): the room's air, barely (this.tune.silenceAir)
        ctx.audio.setRoomTone(this.tune.silenceAir, 0.05);
        this.darkTo = this.tune.darkFloor;
        this.darkRate = 1 / Math.max(0.1, this.tune.darkIn);
        if (!this.candleKicked) this.snuffHall(false);
        this.breath = this.loop('sfx.p1.breath', { volume: 0, noCaption: true });
        this.breath.setVolume(this.tune.breath, 2.0);
        break;
      case 'burst':
        this.actCue('burst');
        this.burstIn();
        // the bang turns her head to it: a look left alone is drawn back to the crack in the
        // black, so the screens come back on what it did with her eyes on it
        this.pull(2.5);
        break;
      case 'static': {
        // her own set's static roars up in her arms: snow over the black picture, falling back
        this.blackSnow = this.blackSnowDur = Math.max(0.2, dur);
        this.playSound('static_burst', { volume: (this.soundAt('static_burst').volume ?? 1) * (calm ? 0.8 : 1) });
        break;
      }
      case 'scream':
        this.takeHer();
        break;
      case 'screens_back':
        this.screensBack(dur, calm);
        break;
      case 'mother_dragged': {
        // hauled back by the ankle toward the dark, clawing at the boards; a slipper stays where she fell
        const m = this.mother.obj;
        this.mother.takes.play('A_Mother_Dragged', 0.15);
        if (this.motherFootL) {
          this.motherFootL.getWorldPosition(_v);
          this.slipper.position.set(_v.x, 0, _v.z);
          this.slipper.rotation.set(0, m.rotation.y + 0.45, 0);
          this.slipper.visible = true;
        }
        const path = this.def.paths?.mother_dragged;
        if (path) this.motherPath.start(m, path.points, path.speed, this.tune.dragAccel, 2);
        this.dragOnBoards(m, (this.soundAt('drag').volume ?? 1) * 1.15);
        this.motherHandR?.getWorldPosition(_v);
        // (its caption is the door frame's: the drag's caption carries this)
        this.playSound('nails', { rate: 0.85, volume: (this.soundAt('nails').volume ?? 1) * 0.8, noCaption: true }).setPosition(_v);
        break;
      }
      case 'snatched':
        // the screens cut out again, and in the dark they are gone: only the drag up the hall, going
        this.killSet(calm);
        this.killFather(calm);
        this.flickerK = 0;
        this.flickerSfx?.stop(0.02);
        this.flickerSfx = null;
        this.flare = -1;
        ctx.renderer.setStatic('p1.flare', 0);
        this.father.obj.visible = false;
        this.mother.obj.visible = false;
        this.eaterA.obj.visible = false;
        this.eaterB.obj.visible = false;
        this.holdA = false;
        this.holdB = 0;
        this.takenT = -1;
        this.rim = this.rimTo = 0;
        this.rimOnEater = false;
        this.struggleSfx?.stop(0.4);
        this.struggleSfx = null;
        // what was held falls where she fell
        if (this.setHeld) {
          this.setHeld = false;
          this.setDrop.start(this.motherSet, this.setRestAt, Math.PI / 2, THREE.MathUtils.degToRad(this.setRest.yaw), 0, this.tune.setDrop);
        }
        this.swingDoor(this.doors.parents, this.tune.parentsWide, this.tune.parentsWideOver);
        this.eaterHum?.setVolume(this.tune.eaterHum * 0.6, 0.8);
        ctx.player.fovTarget = null;
        this.pull(dur || 2);
        break;
      case 'father_cries':
        // he cries out once more, further off, in the dark
        this.father.obj.getWorldPosition(_v);
        _v.y = 1.4;
        this.playSound('father_cry', { rate: 0.9, volume: (this.soundAt('father_cry').volume ?? 1) * 0.6, noCaption: true }).setPosition(_v);
        break;
      case 'slam':
        // her parents' door slams on it all; behind it, muffled, the struggle goes on
        this.fatherPath.stop();
        this.swingDoor(this.doors.parents, 0, dur);
        this.playSound('slam');
        this.dragSfx?.stop(0.05);
        this.dragSfx = null;
        this.dragOn = null;
        this.eaterHum?.stop(0.15);
        this.eaterHum = null;
        this.eaterHumOn = null;
        this.muffled = this.track(this.playSound('behind_door', { occlusion: true, noCaption: true }));
        this.muffled.setOcclusion(1, 0);
        this.spillTo = this.tune.spill;
        break;
      case 'nothing':
        // the sounds behind the door stop
        this.muffled?.stop(0.5);
        this.muffled = null;
        break;
      case 'gone': {
        // then nothing: only her TV, hissing in her arms, and her breath
        this.motherPath.stop();
        this.dragSfx?.stop(0.5);
        this.dragSfx = null;
        this.dragOn = null;
        this.eaterHum?.stop(1.4);
        this.eaterHum = null;
        this.eaterHumOn = null;
        this.breath?.setVolume(this.tune.breathLook, 1.0);
        const p = ctx.player;
        p.fovTarget = null;
        p.leanTarget = 0.02;
        this.pull(2.5);
        break;
      }
      case 'peer':
        void this.peer(false);
        break;
      case 'after':
        void this.after();
        break;
      default:
        console.warn(`[p1] unknown hold_still beat "${b.id}"`);
    }
  }

  /**
   * Beat screens_back: both screens stutter back on, brighter than they ever were, and in their
   * light it has already happened (beats burst and scream did it in the black): her door hanging
   * off its hinge, her father pinned from behind in the burst doorway (A_SoulEater_Seize,
   * A_Father_Seized), held for one clear look (tuning flareLook), then hauled up the hall along
   * paths.father_dragged; her mother down full length toward the closet, the second thing's hand
   * on her ankle (A_Mother_Taken, flat/taking.ts holdOn). He cries out.
   */
  private screensBack(dur: number, calm: boolean): void {
    const ctx = this.ctx;
    this.flare = 0;
    this.flareDur = Math.max(0.3, dur);
    // the picture back (the black ends: at once, or eased under REDUCE FLASHING)
    this.blackTo = 1;
    if (!calm) {
      this.blackK = 1;
      ctx.renderer.exposure = this.holdExposure;
    }
    this.blackSnow = 0;
    ctx.renderer.setStatic('p1.black', 0);
    // the screens come back (the bend still in them)
    this.fatherDead = false;
    this.fatherDeath?.stop();
    if (this.fatherScreenMesh && this.fatherDeadScreen) {
      this.fatherScreenMesh.visible = true;
      this.fatherDeadScreen.visible = false;
    }
    this.setDead = false;
    this.setDeath?.stop();
    this.crtLight.distance = this.tune.setRange * 1.6;
    this.auxLight.color.set('#cfe0f0');
    this.auxLight.distance = this.tune.guardRange;
    this.flickerAll(this.flareDur, 1.0);
    this.fatherHiss = this.playSound('father_hiss', { noCaption: true, volume: (this.soundAt('father_hiss').volume ?? 0.04) * 3 });
    // the dark lifts a little: the backlight's ghost (still far under what it was)
    this.darkTo = this.tune.darkFloor * 2;
    this.rimOnEater = false;
    this.fatherCry = 1.4;
    this.playSound('father_cry');
    // the flare's first moment holds: one clear look at the tall thing behind him before he is
    // hauled (tuning flareLook; his chest set's light raised to its face, flareRimY)
    const fp = this.def.paths?.father_dragged;
    void this.wait(this.tune.flareLook).then((ok) => {
      if (!ok || this.phase !== 'hold' || !fp) return;
      this.fatherPath.start(this.father.obj, fp.points, fp.speed, this.tune.dragAccel);
      this.dragOnBoards(this.father.obj, this.soundAt('drag').volume ?? 1);
    });
    this.struggleSfx = this.track(this.playSound('struggle'));
    this.eaterHum?.setVolume(this.tune.eaterHum * 1.6, 0.1);
    // Leah's eye flinches in to it
    const p = ctx.player;
    p.fovTarget = p.camera.fov * this.tune.seizeFov;
    p.fovRate = this.tune.lookRate * 3;
    this.pull(this.flareDur);
  }

  /**
   * A blow on her bedroom door from the hall (beats knock, knock_2): the slab jumps open `jolt`
   * degrees against her father's back and slams back on its latch; he is shoved forward
   * (tuning knockShove x `shove`) and sets himself again; the line of light under it jumps.
   */
  private blowOnDoor(jolt: number, shove: number, calm: boolean): void {
    const d = this.doors.leah;
    this.playSound('room_blow');
    this.swingDoor(d, jolt, 0.05);
    void this.wait(0.07).then((ok) => {
      if (ok && this.phase === 'hold' && !this.burst) this.swingDoor(d, 0, 0.16);
    });
    this.shove = this.tune.knockShove * shove;
    this.father.takes.play('A_Father_Brace', 0.08);
    this.underK = Math.min(1, this.underK * 1.8 + 0.1);
    if (!calm) this.ctx.renderer.setStatic('p1.knock', 0.06 * shove);
    void this.wait(0.12).then((ok) => {
      if (ok) this.ctx.renderer.setStatic('p1.knock', 0);
    });
  }

  /**
   * Her door as the burst leaves it: thrown back against the wall by the hinge (tuning
   * burstDeg), its top hinge torn so the slab leans out of true (tuning burstLean, about its own
   * foot: the foot stays on the boards), the jamb's splinters at the latch side.
   */
  private wreckDoor(): void {
    const d = this.doors.leah;
    d.tween = null;
    this.setDoor(d, this.tune.burstDeg);
    d.pivot.rotation.order = 'YXZ';
    d.pivot.rotation.x = THREE.MathUtils.degToRad(this.tune.burstLean);
    this.splinters.visible = true;
    this.underTo = this.underK = 0;
    this.underDoor.visible = false;
    this.burst = true;
  }

  /**
   * Beat burst, in the black: the BANG. Her door burst in (wreckDoor), her father thrown forward
   * onto mark father_seized with the first thing on him from behind (A_SoulEater_Seize,
   * A_Father_Seized, held behind his hips: poseTaking), the second in behind her mother (tuning
   * grabBehind). The hum comes in under it all. None of it is seen until the screens come back.
   */
  private burstIn(): void {
    this.playSound('burst');
    this.wreckDoor();
    this.shove = 0;
    const f = this.father.obj;
    f.position.copy(this.fatherSeized);
    f.rotation.set(0, THREE.MathUtils.degToRad(this.mark('father_seized').yaw), 0);
    this.father.takes.play('A_Father_Seized', 0.05);
    const a = this.eaterA;
    a.obj.scale.setScalar(this.tune.eaterScale);
    a.obj.visible = true;
    a.takes.play('A_SoulEater_Seize', 0);
    this.holdA = true;
    const b = this.eaterB;
    const m = this.mother.obj;
    const y = m.rotation.y;
    b.obj.scale.setScalar(this.tune.eaterScale);
    b.obj.position.set(m.position.x - Math.sin(y) * this.tune.grabBehind, 0, m.position.z - Math.cos(y) * this.tune.grabBehind);
    b.obj.rotation.set(0, y, 0);
    b.obj.visible = true;
    b.takes.play('A_SoulEater_DragLow', 0);
    this.humOn(this.eaterAChest, 0.4, this.tune.eaterHum);
  }

  /**
   * Beat scream, still in the black: her ankle taken from under her, she goes down full length
   * toward the closet (A_Mother_Taken; the hand on her ankle: holdB), the set thrown from her
   * arms, and she screams Leah's name once: the loudest thing in the scene, never a sting.
   */
  private takeHer(): void {
    const m = this.mother.obj;
    this.mother.takes.play('A_Mother_Taken', 0.06, 0, true);
    this.takenT = 0;
    this.takenYaw = m.rotation.y;
    if (this.setHeld) {
      this.setHeld = false;
      this.setDrop.start(this.motherSet, this.setRestAt, Math.PI / 2, THREE.MathUtils.degToRad(this.setRest.yaw), 0, this.tune.setDrop);
    }
    void this.wait(this.tune.fallSoundAt).then((ok) => {
      if (ok && this.phase === 'hold') this.playSound('fall');
    });
    this.motherCry = 1.6;
    const scream = this.playSound('scream', { occlusion: true });
    this.motherHead?.getWorldPosition(_v);
    scream.setPosition(_v);
    scream.setOcclusion(this.tune.screamOcclusion, 0);
  }

  /** Her mother's set dies: the picture to a line, a dot, black; its light becomes Leah's spill through the crack. */
  private killSet(calm: boolean): void {
    if (this.setDead) return;
    this.setDead = true;
    this.setDeath?.start(calm);
    this.setWarpSfx?.stop(0.03);
    this.setWarpSfx = null;
    this.motherHiss?.stop(0.03);
    this.motherHiss = null;
    this.motherSet.getWorldPosition(_v);
    this.playSound('set_dies').setPosition(_v);
    this.crtLight.position.copy(this.crackSpill);
    this.crtLight.distance = this.tune.spillRange;
    this.spill = 0;
    this.spillTo = this.tune.spillSoft;
  }

  /** His chest set dies (its dead glass twin shown: linked under the load's black, never here). */
  private killFather(calm: boolean): void {
    if (this.fatherDead) return;
    this.fatherDead = true;
    this.fatherDeath?.start(calm);
    if (this.fatherScreenMesh && this.fatherDeadScreen) {
      this.fatherScreenMesh.visible = false;
      this.fatherDeadScreen.visible = true;
    }
    this.warp?.stop(0.02);
    this.warp = null;
    this.playSound('father_dies', { noCaption: true });
    this.fatherHiss?.stop(0.02);
    this.fatherHiss = null;
    this.auxLight.intensity = 0;
  }

  /** The candle on the hall floor goes out (with `sound`: kicked over). */
  private snuffHall(sound: boolean): void {
    this.candleKicked = true;
    this.snuff('hall');
    if (sound) this.ctx.audio.play('sfx.p1.creak', { position: _v.set(0.3, 0.05, -2.95), refDistance: 1.5, volume: 0.45, rate: 1.5, noCaption: true });
  }

  /**
   * The taking, each frame (phase hold / end): the roots, the screens and their lights, the
   * sounds that follow bodies. No allocation.
   */
  private updateTaking(dt: number, t: number, calm: boolean, fk: number, k: number, setK: number): void {
    const ctx = this.ctx;
    this.holdTime += dt;
    // the dark coming in (the backlight and the crack's warm rim follow darkK)
    if (this.darkK !== this.darkTo) {
      const step = dt * this.darkRate;
      this.darkK = this.darkK > this.darkTo ? Math.max(this.darkTo, this.darkK - step) : Math.min(this.darkTo, this.darkK + step * 4);
      // the room's fill goes with it (tuning darkFill of it left at the darkest)
      const fill = this.tune.darkFill + (1 - this.tune.darkFill) * this.darkK;
      for (let i = 0; i < this.holdAmbients.length; i++) this.holdAmbients[i].intensity = this.holdAmbientBase[i] * fill;
      ctx.renderer.setLiftScale(this.tune.holdLift * fill);
    }
    // the black (beats blackout .. screens_back): the whole picture down to nothing in a quarter
    // second, back at once (eased under REDUCE FLASHING); her set's snow over it (beat static)
    if (this.blackK !== this.blackTo) {
      this.blackK = this.blackK > this.blackTo ? Math.max(this.blackTo, this.blackK - dt * 4) : Math.min(this.blackTo, this.blackK + dt * 2.5);
      ctx.renderer.exposure = this.holdExposure * this.blackK;
    }
    if (this.blackSnow > 0) {
      this.blackSnow = Math.max(0, this.blackSnow - dt);
      const u = this.blackSnow / this.blackSnowDur;
      // up at once, stuttering at the picture's 15 Hz, falling back (a third and steady under REDUCE FLASHING)
      const st = calm ? 0.33 * u : (Math.floor(t * 15) % 3 === 0 ? 1 : 0.7) * u;
      ctx.renderer.setStatic('p1.black', this.tune.blackStatic * st);
    } else ctx.renderer.setStatic('p1.black', 0);
    // the line of the hall's candlelight under her shut door (dipping as something stands there)
    if (this.underDoor.visible) {
      this.underK += (this.underTo - this.underK) * (1 - Math.exp(-6 * dt));
      const flutter = this.underTo < this.tune.gapUnder * 0.9 && this.underTo > 0 ? 0.75 + 0.25 * Math.sin(t * 5.3) * Math.sin(t * 1.7) : 1;
      this.underDoorMat.opacity = this.underK * flutter * this.darkK;
    }
    // a blow's shove on her father off the door: he is thrown forward and sets his back to it again
    if (!this.burst && this.shove > 0.0005) {
      this.shove *= Math.exp(-5 * dt);
      const f = this.father.obj;
      f.position.set(this.fatherGuard.x, 0, this.fatherGuard.z - this.shove);
    }
    if (this.fatherPath.running) this.fatherPath.update(dt);
    if (this.motherPath.running) this.motherPath.update(dt);
    // her fall: she turns to the closet (mark fall_aim) as she goes down, and the thing's hand closes on her ankle
    if (this.takenT >= 0) {
      this.takenT += dt;
      const m = this.mother.obj;
      if (!this.motherPath.running && this.takenT <= this.tune.fallTurn + dt) {
        const u = Math.min(1, this.takenT / this.tune.fallTurn);
        m.rotation.y = lerpYaw(this.takenYaw, yawTo(this.fallAim.x - m.position.x, this.fallAim.z - m.position.z), u * u * (3 - 2 * u));
      }
      this.holdB = Math.min(1, Math.max(0, (this.takenT - this.tune.grabFrom) / this.tune.grabOver));
    }
    if (this.setDrop.running) this.setDrop.update(dt);
    // the screens' collapse
    this.setDeath?.update(dt);
    this.fatherDeath?.update(dt);
    // the flare: the screens back on, harder than they ever were, a static tear over the picture
    let flare = 1;
    if (this.flare >= 0) {
      this.flare += dt;
      flare = this.tune.flareLight;
      ctx.renderer.setStatic('p1.flare', calm ? 0.05 : this.tune.flareStatic * (0.6 + 0.4 * Math.sin(t * 37)));
    }
    // her mother's set: its static, its bend, its light on her (the crt light)
    let sg = this.setDead ? 0 : fk;
    if (this.setWarp > 0 && !this.setDead) {
      this.setWarp = Math.min(1, this.setWarp + dt * this.setWarpRate);
      const w = this.setWarp;
      sg *= 1 + 0.5 * w * Math.sin(t * 2.9) * Math.sin(t * 0.9) - (calm ? 0 : Math.floor(t * 11) % 4 === 0 ? 0.7 * w : 0);
      if (sg < 0) sg = 0;
    }
    this.motherSetScreen.userData.staticGain = HELD_SCREEN_GAIN * 0.9 * sg * (this.flare >= 0 ? 1.4 : 1);
    if (!this.setDead) {
      this.crtLight.intensity = this.tune.setLight * sg * flare * (0.85 + 0.6 * (k - 0.82));
      this.motherSet.getWorldPosition(_v);
      const y = this.mother.obj.rotation.y;
      // held out ahead of her and a little over it: up into her face
      this.crtLight.position.set(_v.x + Math.sin(y) * this.tune.setLightOut, _v.y + this.tune.setLightUp, _v.z + Math.cos(y) * this.tune.setLightOut);
    } else {
      // dead, its light is Leah's set spilling out through the crack (eased; it flickers and blacks out with her set)
      this.spill += (this.spillTo - this.spill) * (1 - Math.exp(-1.4 * dt));
      this.crtLight.intensity = this.spill * setK;
    }
    // her father's chest set lights the hall round him while it lives (following him as he is hauled)
    if (!this.fatherDead) {
      this.auxLight.intensity = this.tune.guardLight * fk * flare * (this.warpK > 0 ? 0.62 + 0.38 * Math.sin(t * 2.3) : 1);
      if (this.flare >= 0) {
        const f = this.father.obj;
        this.auxLight.position.set(f.position.x + Math.sin(f.rotation.y) * 0.35, this.flare < this.tune.flareLook ? this.tune.flareRimY : 1.15, f.position.z + Math.cos(f.rotation.y) * 0.35);
      }
    } else {
      // then it is the things' own pale light, barely there, riding at the first one's face
      this.rim += (this.rimTo - this.rim) * (1 - Math.exp(-2.2 * dt));
      this.auxLight.intensity = this.rim;
      if (this.rimOnEater && this.eaterAChest) {
        const y = this.eaterA.obj.rotation.y;
        this.eaterAChest.getWorldPosition(_v);
        this.auxLight.position.set(_v.x + Math.sin(y) * 0.3, _v.y + 0.22, _v.z + Math.cos(y) * 0.3);
      }
    }
    // their mouths
    this.motherCry = Math.max(0, this.motherCry - dt);
    this.fatherCry = Math.max(0, this.fatherCry - dt);
    const jk = 1 - Math.exp(-16 * dt);
    this.motherJaw += ((this.motherCry > 0 ? 0.86 + 0.1 * Math.sin(t * 31) : 0.04) - this.motherJaw) * jk;
    this.fatherJaw += ((this.fatherCry > 0 ? 0.9 : this.holdA ? 0.35 + 0.2 * Math.sin(t * 13) : 0) - this.fatherJaw) * jk;
    // sounds that follow bodies
    if (this.eaterHum && this.eaterHumOn) this.eaterHum.setPosition(this.eaterHumOn.getWorldPosition(_v));
    if (this.dragSfx && this.dragOn) this.dragSfx.setPosition(_v.set(this.dragOn.position.x, 0.2, this.dragOn.position.z));
  }

  /**
   * The taking's poses, after the takes are sampled (updateAnimations): the things' hands kept on
   * the people they hold, the set in her mother's arms, their jaws. No allocation.
   */
  private poseTaking(): void {
    const m = this.mother.obj;
    const f = this.father.obj;
    if (m.visible) talk(m, this.motherJaw);
    if (f.visible) talk(f, this.fatherJaw);
    // eater A rides behind his hips, wherever the take and the drag put them
    if (this.holdA && this.fatherPelvis) {
      f.updateMatrixWorld(true);
      this.fatherPelvis.getWorldPosition(_v);
      const y = f.rotation.y;
      this.eaterA.obj.position.set(_v.x - Math.sin(y) * this.tune.seizeGap, 0, _v.z - Math.cos(y) * this.tune.seizeGap);
      this.eaterA.obj.rotation.y = y;
    }
    // eater B's hand on her ankle
    if (this.holdB > 0 && this.eaterBHand && this.motherFootR) {
      const e = this.eaterB.obj;
      e.rotation.y = m.rotation.y;
      m.updateMatrixWorld(true);
      e.updateMatrixWorld(true);
      holdOn(e, this.eaterBHand, this.motherFootR, this.holdB);
    }
    // the set between her hands, turned the way her chest is
    if (this.setHeld && this.motherHandL && this.motherHandR) {
      m.updateMatrixWorld(true);
      this.motherHandR.getWorldPosition(_hr);
      this.motherHandL.getWorldPosition(_hl);
      this.motherSet.position.set((_hr.x + _hl.x) * 0.5, (_hr.y + _hl.y) * 0.5 - 0.07, (_hr.z + _hl.z) * 0.5);
      // her left hand is on the set's right as it faces out from her: the glass looks along the hands' line turned a quarter
      this.motherSet.rotation.set(0, Math.atan2(_hl.z - _hr.z, _hr.x - _hl.x), 0);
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

  /** A parent's held glance at a world point (the door), in the opening only. */
  private glanceAt(g: Glance | null, at: THREE.Vector3): void {
    if (!g || this.phase !== 'opening') return;
    g.start(at.x, at.y, at.z);
  }

  /** A parent's held glance at Leah's face (flat/glance.ts), in the opening only. */
  private glanceAtHer(g: Glance | null): void {
    if (!g || this.phase !== 'opening') return;
    const cam = this.ctx.player.camera;
    cam.getWorldPosition(_v);
    g.start(_v.x, _v.y, _v.z);
  }

  /**
   * The family acts (flat/acting.ts, owner: "they look and move like puppets"): a CastActor
   * over each of their takes; faces by line and by cue from scenes.json p1 `acting` (cue names:
   * open, rattle, stairs, try, fingers, closet_now, blow, closet, hold, knock, burst, after);
   * heads to whoever speaks and to the door on every sound from it; startles on the rattles, the
   * try, the jolts, the blows and the knocks (tuning act*); the father drives "Closet. Now." home
   * with A_Father_Order, the mother waits with empty hands in A_Mother_Fret.
   */
  private setupActing(): void {
    const ce = this.spawnPos('closet');
    this.closetEye.position.set(ce[0], CLOSET_EYE_Y, ce[2]);
    const ctx = this.ctx;
    const deg = THREE.MathUtils.degToRad;
    const tune: ActingTuning = {
      face: this.tune.actFace,
      faceIn: this.tune.actFaceIn,
      shoulders: deg(this.tune.actShoulders),
      shake: deg(this.tune.actShake),
      lookMax: deg(this.tune.actLookMax),
      flinch: deg(this.tune.actFlinch),
    };
    this.fatherLids = EyeLids.for(this.father.obj);
    this.leahLids = EyeLids.for(this.huddle.obj);
    this.actors = {
      father: new CastActor(this.father.obj, 'father', ctx.assets, this.fatherLids, tune, 1.3),
      mother: new CastActor(this.mother.obj, 'mother', ctx.assets, this.motherLids, tune, 2.7),
      youngleah: new CastActor(this.huddle.obj, 'leah_young', ctx.assets, this.leahLids, tune, 4.1),
    };
    this.actList = [];
    for (const k of Object.keys(this.actors)) {
      this.actLook[k] = { to: 'leah', tau: 0.5, left: -1 };
      this.actList.push({ key: k, actor: this.actors[k], look: this.actLook[k] });
    }
    this.on('dialogue:line', (e) => {
      const who = lineSpeaker(e.id);
      const a = this.actors[who];
      if (a) a.speaking = true;
      this.actFaces(this.def.acting?.lines?.[e.id]);
      if (e.id === 'p1_070_father' && this.hasTake('model.father', 'A_Father_Order')) this.father.takes.play('A_Father_Order', 0.2, 0, true);
      if (this.phase !== 'opening' && this.phase !== 'walk' && this.phase !== 'closet') return;
      // the one speaking talks to the one they answer (ACT_ADDRESS), else to Leah; the others turn to them
      const to = ACT_ADDRESS[e.id] ?? 'leah';
      for (const k of Object.keys(this.actors)) {
        if (k === who) this.actLookAt(k, to, 0.45, -1);
        else this.actLookAt(k, who === 'youngleah' ? 'leah' : who, 0.3, -1);
      }
    });
    this.on('dialogue:lineEnd', (e) => {
      const a = this.actors[lineSpeaker(e.id)];
      if (a) a.speaking = false;
    });
    this.actCue('open');
  }

  /** Faces from one `acting` row (cast id -> expression). */
  private actFaces(row: Record<string, string> | undefined): void {
    if (!row) return;
    for (const [k, e] of Object.entries(row)) if (isActingFace(e)) this.actors[k]?.setFace(e);
  }

  /** A cue of scenes.json p1 `acting.cues`: the faces it names. */
  private actCue(name: string): void {
    this.actFaces(this.def.acting?.cues?.[name]);
  }

  /** Cast member `k` looks at `to` (a cast id, 'leah' = her eyes, 'door' = the front door, '' = the take's own) over `tau` s, for `hold` s (-1 = until told). */
  private actLookAt(k: string, to: string, tau: number, hold: number): void {
    const l = this.actLook[k];
    if (!l) return;
    l.to = to;
    l.tau = tau;
    l.left = hold;
  }

  /** A sound from the front door: both parents start (`k`) and turn to it for tuning actDoorLook s. */
  private actStartle(k: number, cue?: string): void {
    if (cue) this.actCue(cue);
    for (const id of ['father', 'mother']) {
      const a = this.actors[id];
      if (!a) continue;
      a.flinch(k * (id === 'father' ? 0.75 : 1));
      if (this.phase === 'opening' || this.phase === 'walk') this.actLookAt(id, 'door', 0.12, this.tune.actDoorLook);
    }
  }

  /** The actors' look targets resolved, then their layers laid over the takes (after the lip flap). */
  private actApply(dt: number): void {
    const cam = this.ctx.activeCamera;
    // an actor out of the eye's view is not acted (its face and hands cannot be seen): the
    // frustum of the pose last drawn, each actor a sphere round its body (one frame's lag at most)
    _actPV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    _actFrustum.setFromProjectionMatrix(_actPV);
    for (let i = 0; i < this.actList.length; i++) {
      const a = this.actList[i].actor;
      const l = this.actList[i].look;
      if (l.left >= 0) {
        l.left -= dt;
        if (l.left < 0) l.to = this.phase === 'opening' || this.phase === 'walk' ? 'leah' : '';
      }
      // the taking poses their bodies itself (poseTaking): only the face and the startle there
      const free = this.phase === 'opening' || this.phase === 'walk' || this.phase === 'closet';
      a.dartK = free ? 1 : 0.4;
      let target: THREE.Object3D | null = null;
      if (!free || l.to === '') target = null;
      else if (l.to === 'door') target = this.frontLook;
      else if (l.to === 'leah') target = this.phase === 'closet' ? this.closetEye : cam; // a child's eyes crouched in the closet
      else target = this.actHead[l.to] ?? null;
      if (target && target !== a.obj) {
        target.getWorldPosition(_v);
        a.lookAt(_v.x, _v.y, _v.z, l.tau);
      } else a.lookOff();
      a.obj.getWorldPosition(_actSphere.center);
      _actSphere.center.y += 0.9;
      a.unseen = !_actFrustum.intersectsSphere(_actSphere);
      a.apply(dt);
    }
  }

  updateAnimations(dt: number): void {
    super.updateAnimations(dt);
    this.motherLids?.apply(dt);
    this.fatherLids?.apply(dt);
    this.leahLids?.apply(dt);
    this.actApply(dt);
    // the closet: her mother kneeling at the doors, close to the lens: a held, shaking breath
    // through her chest and a tremble in her neck she cannot keep down (over the take)
    if (this.phase === 'closet' && this.motherChest && this.motherNeck) {
      const t = this.time;
      const calm = this.ctx.settings.get('reduceFlashing');
      this.motherChest.rotateX(0.022 * Math.sin(t * Math.PI * 2 * this.tune.motherBreathHz) + 0.004 * Math.sin(t * 37));
      this.motherNeck.rotateZ((calm ? 0.5 : 1) * this.tune.motherTremble * (Math.sin(t * 53) * 0.6 + Math.sin(t * 31 + 1.3) * 0.4));
      this.motherNeck.rotateX((calm ? 0.5 : 1) * this.tune.motherTremble * 0.7 * Math.sin(t * 43 + 0.4));
    }
    // the closet: her hands on the leaves (shared/armReach.ts over the take): the left rides the
    // open leaf's edge as she shuts it, the right rests near the shut one; never through them
    if (this.phase === 'closet' || this.reachW > 0) this.poseReach(dt);
    // over the takes: a parent's glance turns the posed head
    this.fatherGlance?.apply(dt);
    this.motherGlance?.apply(dt);
    if (this.phase === 'hold' || this.phase === 'end' || this.phase === 'peerFail') this.poseTaking();
    if (this.peerOn) this.posePeer(dt);
    // the glimpse: over the take, the seam of its head splits and the rings show, for a moment
    if (this.mawK > 0.001) for (let i = 0; i < this.mawBones.length; i++) this.mawBones[i].quaternion.slerp(this.mawOpen[i], this.mawK);
    if (this.fingersOn) this.poseFingers(dt);
    // last: the acting layer notes what every layer above left on its bones (CastActor.commit)
    for (let i = 0; i < this.actList.length; i++) this.actList[i].actor.commit();
  }

  /**
   * The closet cutscene's hands (after the take is sampled): her left wrist on the left leaf's
   * free edge (leafGrip, a point riding the leaf) eased in and out with reachTo over tuning
   * closeReachIn, the elbow bent out and down away from the leaf; her right wrist near the shut
   * right leaf's face while she kneels. Allocation-free.
   */
  private poseReach(dt: number): void {
    const rate = dt / Math.max(0.05, this.tune.closeReachIn);
    this.reachW = this.reachTo > this.reachW ? Math.min(this.reachTo, this.reachW + rate) : Math.max(this.reachTo, this.reachW - rate);
    const m = this.mother.obj;
    if (!m.visible || this.motherLeave > 0.4) return;
    const kneel = this.mother.takes.currentName === 'A_Mother_Kneel';
    m.updateMatrixWorld(true);
    this.doors.closetL.pivot.updateMatrixWorld(true);
    this.doors.closetR.pivot.updateMatrixWorld(true);
    const e = this.reachW * this.reachW * (3 - 2 * this.reachW);
    if (this.motherArmL && e > 0) {
      this.leafGrip.getWorldPosition(_v);
      // the elbow out to her left and down, away from the leaf's sweep
      _hl.set(m.position.x + 0.5, 0.35, m.position.z - 0.2);
      reach(this.motherArmL[0], this.motherArmL[1], this.motherArmL[2], _v, _hl, e);
    }
    if (this.motherArmR && kneel) {
      this.rightLeafRest.getWorldPosition(_v);
      _hr.set(m.position.x + 0.45, 0.3, m.position.z);
      reach(this.motherArmR[0], this.motherArmR[1], this.motherArmR[2], _v, _hr, 1);
    }
  }

  /**
   * The fingers round the front door's edge (the siege's try), after the take is sampled: eater B
   * stands on the landing where fingersThrough put it, and is shifted (off the floor too: only its
   * hand is in sight, through the gap) so its knuckles sit on the latch edge's room face
   * (frontEdge), the grip easing in over tuning fingersIn. Allocation-free.
   */
  private poseFingers(dt: number): void {
    if (!this.eaterBKnuckle) return;
    this.fingersW += (this.fingersTo - this.fingersW) * Math.min(1, dt / Math.max(0.05, this.tune.fingersIn) * 3);
    const e = this.eaterB.obj;
    e.position.set(this.frontDoorAt.x + 0.9, 0, this.frontDoorAt.z + 0.1);
    e.updateMatrixWorld(true);
    this.doors.front.pivot.updateMatrixWorld(true);
    // eased from a hand's width outside the gap to the edge: they come through it
    holdOn(e, this.eaterBKnuckle, this.frontEdge, 1, true);
    e.position.x += (1 - this.fingersW) * 0.16;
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
    // a face is looked at a little below it (gazeLift: the subtitles clear); the door's gap, square on
    const door = o === this.frontLook;
    if (this.gazeHead) this.gazeHead.getWorldPosition(_to);
    else if (door) _to.copy(o.position);
    else _to.set(o.position.x, 1.55, o.position.z);
    if (!door) _to.y += GAZE_FACE_UP;
    p.camera.getWorldPosition(_v);
    const dx = _to.x - _v.x;
    const dz = _to.z - _v.z;
    const yaw = unwrapNear(Math.atan2(-dx, -dz), p.yaw);
    const pitch = Math.atan2(_to.y - _v.y, Math.hypot(dx, dz)) - (door ? 0 : THREE.MathUtils.degToRad(this.tune.gazeLift));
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
    const yaw = unwrapNear(this.pullToYaw, p.yaw);
    p.yaw += (yaw - p.yaw) * k;
    p.pitch += (this.pullToPitch - p.pitch) * k;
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
    if (this.phase === 'hold' && this.skipper.update(dt)) void this.skipTaking();
    this.updateFatherTurn(dt);
    this.updateSiege(dt, ctx, calm);
    if (this.peerTime >= 0 && (this.phase === 'hold' || this.phase === 'peerFail')) this.updatePeer(dt, ctx, calm);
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
    const peering = this.peerTime >= 0 && (this.phase === 'hold' || this.phase === 'peerFail');
    const b = this.phase === 'walk' || this.phase === 'fail' ? this.battery.brightness(t, calm) : peering ? this.peerBattery.brightness(t, calm) : 1;
    const k = this.flicker();
    // the closet climax: her set rolling near the thing, then loud (peerSetK); a dead set's afterglow
    const pk = this.peerSetK(t, calm);
    const glow = this.phase === 'peerFail' ? this.peerGlow * this.peerGlow * 0.5 : 0;
    this.tvScreen.userData.staticGain = HELD_SCREEN_GAIN * (b * fk * held * pk + glow * 0.3);
    if (this.tvKeyTo >= 0) {
      // the closing door comes between the set and her face: the key follows the leaf's angle
      const d = this.doors.closetL.deg;
      this.tvKey = this.tvKeyTo + (this.tune.tvKey - this.tvKeyTo) * Math.min(1, Math.max(0, (d - 4) / 46));
    }
    if (this.motherLeave >= 0) {
      this.motherLeave += dt;
      const u = Math.min(1, this.motherLeave / this.tune.motherLeave);
      const e = u * u * (3 - 2 * u);
      // she backs away from the door, never turning from it
      this.mother.obj.position.lerpVectors(this.motherCloset, this.motherWatch, e);
      this.mother.obj.rotation.y = Math.PI;
      if (u >= 1) this.motherLeave = -1;
    }
    // in her mother's hands the set's cold light stays low: the barricade candle keys her face
    this.tvLight.intensity = this.tvPower * this.tvKey * ((b * fk * held * pk * (0.85 + 0.6 * (k - 0.82))) + glow) * (this.tvInHands ? this.tune.handsTvKey : 1) * this.roomK;
    const loud = 1 + (this.tune.peerLoud - 1) * this.loudK;
    if (this.hiss) this.hiss.setVolume(this.tune.hissHeld * (b > 0.2 ? 0.6 + 0.4 * b : 0.15) * (held > 0 ? 1 : 0) * loud * (0.55 + 0.45 * pk / (1 + (this.tune.peerLoudKey - 1) * this.loudK)), 0.03);
    // the battery lamp (flat/batteryLamp.ts)
    const bat = peering ? this.peerBattery : this.battery;
    this.lamp.update(bat.level, bat.def.low, bat.low, t, calm, held);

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
    const taking = this.phase === 'hold' || this.phase === 'end' || this.phase === 'peerFail';
    // (at the hold the crt light is her mother's set's: updateTaking)
    if (!this.crtDead && !taking) this.crtLight.intensity = 1.2 * fk * (0.8 + 0.8 * (k - 0.82)) * (this.crtBoost > 1 ? 1.3 : 1) * this.roomK;
    // the barricade pushed: the upturned chair on top judders and settles (examine p1_barricade)
    if (this.chairShake > 0 && this.barricadeChair) {
      this.chairShake = Math.max(0, this.chairShake - dt);
      const a = this.chairShake / this.tune.barricadeShake;
      this.barricadeChair.rotation.z = (calm ? 0.4 : 1) * 0.035 * a * a * Math.sin(this.chairShake * 47);
    }
    // the candles' light gutters with their flames
    const gut = 0.86 + (calm ? 0.25 : 1) * (0.08 * Math.sin(t * 9.3) * Math.sin(t * 3.7) + (calm ? 0 : 0.06 * Math.sin(t * 23.1)));
    // the opening: the barricade candle (it gutters, it does not flicker with the screens)
    if (this.phase === 'opening' && this.candleOut) {
      // the candle out, his chest set is the light by the door: cold, flickering with the screens, at his chest toward the door
      const f = this.father.obj;
      this.auxLight.intensity = this.tune.fatherKey * fk * (0.85 + 0.6 * (k - 0.82)) * this.roomK;
      this.auxLight.position.set(f.position.x + Math.sin(f.rotation.y) * 0.45, 1.3, f.position.z + Math.cos(f.rotation.y) * 0.45);
      // braced at the door, he holds his chest up to the gap: its light on the fingers round the edge
      if (this.fingersOn) {
        this.frontEdge.getWorldPosition(_v);
        const w = this.fingersW;
        const ap = this.auxLight.position;
        ap.x += (_v.x - 0.4 - ap.x) * w;
        ap.y += (_v.y - 0.1 - ap.y) * w;
        ap.z += (_v.z - 0.25 - ap.z) * w;
      }
    } else if (this.phase === 'opening' || this.phase === 'walk') this.auxLight.intensity = (this.phase === 'opening' ? this.auxPower * gut : 1.0) * this.roomK;
    // the taking: the roots, the screens, his chest set's light and then the spill through the crack
    if (taking) this.updateTaking(dt, t, calm, fk, k, b * fk * held * pk * (0.85 + 0.6 * (k - 0.82)) + glow);
    // the candle in her parents' room is seen through their door: it goes as the door slams
    const doorK = taking ? Math.min(1, this.doors.parents.deg / 25) : 1;
    if (this.backlit) this.tableLight.intensity = this.tune.backlightPower * gut * doorK * this.darkK;
    else if (!this.fatherDead) this.tableLight.intensity = this.tablePower * gut * this.roomK * this.tableK;
    // the crack's lips at the hold: the hall's candlelight (it gutters; it goes with the hall
    // candle as her parents' door slams) and her set's static licking up the leaves (it flickers, falters and
    // goes black with the set: the same factors as its light)
    if (taking) {
      const sk = b * fk * held * pk * (0.85 + 0.6 * (k - 0.82)) + glow;
      this.crack.set(this.tune.rimWarm * gut * (0.18 + 0.82 * doorK) * this.darkK, this.tune.lickCold * sk);
    }

  }

  /**
   * The siege and the run, each frame: the front door kicked against its chain and swinging back,
   * the barricade knocked in, the room crushed almost black under the flicker (siegeDark*), the
   * blows on the door behind her as she runs, the candles going out behind her. No allocation
   * but the gutter queue's entries (once each).
   */
  private updateSiege(dt: number, ctx: GameContext, calm: boolean): void {
    // the door forced in and held on its chain (frontHeld: eased, fast in, slower back), and a kick on top
    if (this.frontHeld !== this.frontHeldTo) {
      this.frontHeld += (this.frontHeldTo - this.frontHeld) * (1 - Math.exp(-(this.frontHeldTo > this.frontHeld ? 30 : 9) * dt));
      if (Math.abs(this.frontHeldTo - this.frontHeld) < 0.01) this.frontHeld = this.frontHeldTo;
    }
    let kick = 0;
    if (this.frontKickT >= 0) {
      this.frontKickT += dt;
      const u = this.frontKickT;
      // in hard against the chain, then back and a rattle on it
      const k = u < 0.07 ? u / 0.07 : Math.exp(-(u - 0.07) * 7) * Math.cos((u - 0.07) * 26);
      kick = this.frontKickDeg * Math.max(-0.15, k);
      if (u > 0.9) this.frontKickT = -1;
    }
    // with the fingers on its edge the slab shudders against the chain
    const sh = this.fingersOn && !calm ? 0.35 * Math.sin(this.time * 41) * this.fingersW : 0;
    const deg = this.frontRest + this.frontHeld + kick + sh;
    if (deg !== this.doors.front.deg) this.setDoor(this.doors.front, deg);
    this.gap.openDeg = this.doors.front.deg - this.frontRest;
    this.gap.update(dt, this.time, calm);
    if (this.barricadeOff !== this.barricadeTo) {
      this.barricadeOff += (this.barricadeTo - this.barricadeOff) * (1 - Math.exp(-22 * dt));
      if (Math.abs(this.barricadeTo - this.barricadeOff) < 1e-4) this.barricadeOff = this.barricadeTo;
      this.barricade.position.x = -this.barricadeOff;
    }
    if (this.siegeDarkT >= 0) {
      this.siegeDarkT += dt;
      const tin = this.tune.siegeDarkIn * (calm ? 4 : 1);
      const hold = this.tune.siegeDarkHold;
      const tout = this.tune.siegeDarkOut;
      const lo = this.tune.siegeDark;
      const u = this.siegeDarkT;
      let k = 1;
      if (u < tin) k = 1 + (lo - 1) * (u / tin);
      else if (u < tin + hold) k = lo;
      else if (u < tin + hold + tout) {
        const w = (u - tin - hold) / tout;
        k = lo + (1 - lo) * w * w;
      } else this.siegeDarkT = -1;
      this.roomK = k;
      this.candleDim = 0.12 + 0.88 * k;
      // the baked candlelight too: the whole picture sinks (the screens' static stays the brightest thing)
      if (this.siegeExposure > 0) {
        ctx.renderer.exposure = this.siegeExposure * (0.3 + 0.7 * k);
        if (this.siegeDarkT < 0) this.siegeExposure = -1;
      }
      for (let i = 0; i < this.roomAmbients.length; i++) this.roomAmbients[i].intensity = this.roomAmbientBase[i] * (0.3 + 0.7 * k);
      ctx.renderer.setLiftScale(this.tune.openLift * (0.3 + 0.7 * k));
    }
    if (this.phase === 'walk') {
      if (this.blowIn >= 0) {
        this.blowIn -= dt;
        if (this.blowIn <= 0) {
          // a blow on the front door behind her: the door on its chain, the barricade creeping in, every screen stutters
          this.playSound('blow').setPosition(this.frontTry);
          this.actCue('blow');
          this.jolt(this.tune.frontJoltHard, Math.max(0, Math.min(this.tune.blowCreep, this.tune.blowCreepMax - this.barricadeTo)), false);
          this.flickerAll(this.tune.blowFlicker, 0.5, true);
          if (this.father.obj.visible) {
            // her father throws his weight back against it
            this.fatherTurn = { t: 0, dur: 0.45, from: this.father.obj.rotation.y, to: unwrapNear(THREE.MathUtils.degToRad(this.fatherMark.yaw), this.father.obj.rotation.y) };
            if (this.father.takes.currentName !== 'A_Father_Brace' && this.hasTake('model.father', 'A_Father_Brace')) this.father.takes.play('A_Father_Brace', 0.3);
          }
          this.blowIn = this.blowNext;
          this.blowNext = Math.max(this.tune.blowGapMin, this.blowNext * 0.85);
        }
      }
      // the candles go out behind her as she passes the arch: the dark follows her
      if (!this.gutteredArch && ctx.player.position.z < this.tune.gutterArchZ) {
        this.gutteredArch = true;
        const ids = GUTTER_ORDER;
        for (let i = 0; i < ids.length; i++) this.gutterQueue.push({ id: ids[i], at: 0.01 + i * this.tune.gutterStagger });
        this.tableFall = true;
      }
    }
    for (let i = this.gutterQueue.length - 1; i >= 0; i--) {
      const g = this.gutterQueue[i];
      const was = g.at;
      g.at -= dt;
      if (was > 0 && g.at <= 0) {
        const c = this.candleDefs[g.id];
        if (c) this.playSound('gutter', { noCaption: g.id !== GUTTER_ORDER[0] }).setPosition(_v.set(c.pos[0], c.pos[1] + 0.1, c.pos[2]));
      }
      // the flame sputters a moment with the sound, then it is out
      if (g.at <= -GUTTER_SPUTTER) {
        this.snuff(g.id);
        this.gutterQueue.splice(i, 1);
      }
    }
    if (this.tableFall && this.tableK > 0) this.tableK = Math.max(0, this.tableK - dt / Math.max(0.05, this.tune.gutterLight));
  }

  /** The father's turn to her at "Closet. Now." (the opening). */
  private updateFatherTurn(dt: number): void {
    const f = this.fatherTurn;
    if (!f) return;
    f.t += dt;
    const u = Math.min(1, f.t / f.dur);
    this.father.obj.rotation.y = f.from + (f.to - f.from) * u * u * (3 - 2 * u);
    if (u >= 1) this.fatherTurn = null;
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
