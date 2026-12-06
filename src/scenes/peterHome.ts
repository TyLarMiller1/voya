import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { Vec3Tuple } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BoxCollider } from '../core/Collision';
import { createPS1Material } from '../rendering/ps1Material';
import { applyLight, bakeEmitters } from '../rendering/lighting';
import type { LightDef } from '../data/schema';
import { createGlowMaterial } from '../assets/placeholderModels';
import { Takes } from './flat/cast';
import { bakeCharacterLight, type CharacterLightRig } from './shared/characterLight';

/**
 * Scene 1.4 "Sunday Dinner": Peter's home, day (script.md 1.4; returns in 2.1).
 *
 * The set is the SM_PH_ kit (art/props/build_peter_home.py): level pieces in room
 * space placed at the origin (the kitchen's lino its own piece, SM_PH_Lino, tile underfoot), props by placeProp (static, batched per atlas, prelit
 * here by the bake emitters of sets.json peter_home) or addModel (things that move: doors, plates, the jug, the star).
 * Room frame (three.js, metres): floor y 0, ceiling 2.5; west wall x -3.8, east 3.8,
 * back (north) wall z -3.0 with the back door and the kitchen window, front wall z 3.2
 * with the front door. The back step and the yard lie north of the back door, 0.34 m
 * below the floor.
 *
 * Flow (all lines, objectives and interactables in src/data; this file stages them):
 *  1. `1_4_opening` (cutscenes.json): over black the card "Sunday Dinner" (script.md 1.4
 *     heading); then the house, loud and warm: Dana at the cooker
 *     stirring, glancing back at the door; the kids on the rug turning to it; Peter turns
 *     from the table to greet Leah as the front door swings shut behind her (custom
 *     events `1_4.look` {who, pos}, `1_4.greet`, `1_4.front_door`); glide into her eyes.
 *  2. Say hello: June and Milo, in either order. Milo's straps line is one exchange with its
 *     answers (`1_4_milo_straps`, FEEL r5 #2): Milo, Dana's retort from the kitchen a beat
 *     later, Peter's from the door, back to back as script.md has them; the listeners' heads go
 *     to whoever speaks (their bodies stay with Leah). The objective follows whoever is left
 *     (`1_4.hello`); both kids greeted, June's game starts. Everyone has a Talk prompt the whole
 *     time: out of turn, or after their line (Dana and Peter have no line of their own to
 *     prompt), they answer without words (ACK: a look, a nod, a pointer on to the next kid).
 *     Each turns to face Leah while she is near (only their head once their line is done), and
 *     the speaker talks with a lip flap (registerSpeaker), their talking takes
 *     (A_<Name>_Talk / _Talk2, beat after beat while the line lasts) and a procedural emphasis
 *     (TALK_EMPH). Dana never leaves the pan (A_Dana_Stir; A_Dana_StirTalk on her line).
 *  3. Hide-and-seek with June (flag `1_4_game`: 1 count, 2 seek, 3 count, 4 seek, 5
 *     done). Leah turns her back on June to count (small feet patter off and back);
 *     June's star is then stuck somewhere, and June's suit screen and its hiss get
 *     louder the closer Leah is to it (the game is the suit's own rule, played warm).
 *     The second count is the scare: with Leah's back turned June patters off to hide the
 *     star and on to the living-room window, and says, quietly (the line's `volume`) and
 *     to no one, "The tall man waves at me sometimes." The house goes quiet for a beat;
 *     nobody reacts; the din comes back. When Leah turns round June is at the window with
 *     her back to the room, waving a small wave at the glass (A_June_Wave); nothing is
 *     outside. Once Leah has watched her a moment she stops, turns, giggles; out of sight
 *     she is back on her spot.
 *  4. Help Dana: plates from the counter to the table (marks `plate_stack`, `place_1`..`_5`),
 *     then the squash from the fridge: opening the fridge plays `1_4_fridge`, a push-in on the
 *     door: Peter's HALCYON DEPOT 9 badge on its lanyard, the night rota (flag `1_4_badge_seen`,
 *     a clue for Act 2), unless she has already looked at the badge (`1_4_fridge_seen`: the
 *     squash straight into her hands, the badge shown once). Meanwhile Peter steps out the
 *     back, unseen (`1_4.fridge_look`: under the shot, or once he is out of her view).
 *  5. The back door: fade, `1_4_back_step` ("Later."): Peter and Leah sit on the back
 *     step (A_Peter_SitStep, A_Leah_SitStep), both in their suits, his screen bright and
 *     hers turned down low; their talk word for word, cut like film (ART r5 #6: an
 *     establishing wide, a medium two-shot, over his shoulder onto her, his clean single, her
 *     close-up on "Don't.", the two-shot again for the nudge, a pull-out up over the yard on
 *     DANA (O.S.) "I heard that!"; every cut on a line's start and >= 30 degrees from the shot
 *     before), fade. Then the next scene in scenes.json order.
 *  The badge on the fridge is examinable on its own (`1_4_badge` interactable: the
 *  `1_4_badge` close look, flag `1_4_badge_seen`).
 *
 * Unreal: the kit's FBX + the placement list (sets.json peter_home) make the level; its `bake`
 * emitters are baked vertex light (lightmap, DT_BakeEmitters); its four `lights` are the real ones
 * (DT_Lights), moved for the back step by scenes.json 1_4's `step` lights. The people play their
 * authored takes (SK_*.fbx AnimStacks: Idle, Talk, Stir, Wave, SitStep: an Anim
 * Blueprint state per take, or Sequencer animation tracks in the cutscenes); the head
 * turns toward Leah or the speaker are additive (a Control Rig look-at).
 */

type V3 = Vec3Tuple;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The family: marks, facing, how far the body turns to Leah, and their takes (base: what
 * they do when nobody talks to them; talk: the beat played on each of their lines).
 * Staged so the family reads as a family from the front door (ART r2 #5): June on the
 * rug facing the room (the doorway), Milo half-turned from the TV (his body open to the
 * room, his eyes on the set: his mark's `gaze`, scenes.json 1_4), Peter a step from the door, turned to Dana in the
 * kitchen (he turns to meet Leah as she comes in), Dana at the cooker's front right (the
 * kit's SM_PH_Kitchen) glancing over her shoulder now and then (`glance`): the pan needs
 * her, so her body turns only a little (`turn`).
 */
const PEOPLE = {
  june: { id: 'model.june', turn: 1, seed: 0.0, base: 'A_June_Idle', talk: 'A_June_Talk', talk2: 'A_June_Talk2', gaze: false, glance: false, hi: '1_4_june_hi' },
  milo: { id: 'model.milo', turn: 1, seed: 1.7, base: 'A_Milo_Idle', talk: 'A_Milo_Talk', talk2: 'A_Milo_Talk2', gaze: true, glance: false, hi: '1_4_milo_hi' },
  // Dana talks without leaving the pan: her talking take is the stir with the free left hand up
  dana: { id: 'model.dana', turn: 0.32, seed: 3.1, base: 'A_Dana_Stir', talk: 'A_Dana_StirTalk', talk2: '', gaze: false, glance: true, hi: '1_4_dana_hi' },
  peter: { id: 'model.peter', turn: 1, seed: 4.6, base: 'A_Peter_Idle', talk: 'A_Peter_Talk', talk2: 'A_Peter_Talk2', gaze: false, glance: false, hi: '1_4_peter_hi' },
} as const;
type PersonId = keyof typeof PEOPLE;

/**
 * Talking (ART r4 #12: they stood stiff through their lines). On each line the speaker plays
 * their talking takes, alternating A_<Name>_Talk and _Talk2 (the other hand, a point made
 * twice) with a short gap between beats for as long as the line lasts, and over every take a
 * procedural emphasis: small nods and a head tilt on a slow pseudo-random rhythm and the chest
 * leaning a little toward the listener, eased in and out with the line (TALK_EMPH, radians).
 * Dana's stir is circles of one second: her StirTalk starts on a circle's top so the spoon
 * never jumps. Unreal: the talking takes are montage slots fired on the dialogue line event;
 * the emphasis is an additive layer in the Anim Blueprint driven by "is speaking".
 */
const TALK_GAP = [0.35, 0.8] as const;
const TALK_EMPH = { nod: 0.07, tilt: 0.045, lean: 0.05, rate: 4 };
/** The stir's circle (s): A_Dana_Stir and A_Dana_StirTalk run one circle a second (actingtakes.stir_pose). */
const STIR_CIRCLE = 1;

/**
 * Out-of-turn hellos (FEEL r4 #3): everyone in the house has a Talk prompt the whole time.
 * The script's chain (Milo's straps, Dana's "Nothing's free" from the kitchen, Peter's
 * answer) plays as one exchange when Leah talks to Milo, and June can be greeted before or
 * after it; anyone pressed out of turn, or again after their line, answers without words:
 * they look round at Leah, nod, and point her on with a look and, for Peter, his hand toward
 * whoever she should see first; June giggles and hops; then they go back to what they were
 * doing (scenes.json 1_4 `1_4_<who>_ack` interactables emit `1_4.ack`). ACK: seconds of the
 * nod, when the look goes over to the next person and for how long, and the whole beat.
 */
const ACK = { nod: 0.6, pointAt: 0.55, pointFor: 1.4, total: 2.4 };
/**
 * Someone Leah has already talked to turns their head to her when she comes close but keeps
 * their body to what they are doing (DONE_TURN of their usual turn): no one stares her down.
 */
const DONE_TURN = 0.3;

/**
 * Turning to Leah (ART r2 #5): within ENGAGE_R metres of her eyes (in play) a person looks
 * round at her, head first; once they have held her for BODY_LAG s the body follows on a
 * damped spring (BODY_SPRING: weight, a little settle, never a snap), and they hold her
 * gaze while they or she speak (`partner`: from the Talk prompt to the sequence's end).
 * They let go past ENGAGE_R + ENGAGE_HYST, and turn back to what they were doing.
 */
const ENGAGE_R: Record<PersonId, number> = { june: 2.5, milo: 2.4, dana: 2.6, peter: 3.0 };
const ENGAGE_HYST = 0.6;
const BODY_LAG = 0.3;
const BODY_SPRING = { k: 15, damp: 0.82, maxVel: 3.0 };
/** The head's reach either side of the body (radians) and its follow rate (1/s). */
const HEAD_REACH = 1.35;
const HEAD_RATE = 5;
/** Dana's glances from the stove while Leah is in the kitchen half: every 4.5-7.5 s, for 1.5 s. */
const GLANCE = { every: 4.5, jitter: 3, hold: 1.5, range: 5.2 };
/** The partner lets go when Leah walks this far away mid-conversation. */
const PARTNER_LEAVE = 4;

/** The line June says at the window (dialogue.json; nobody looks round at it). */
const TALL_MAN_LINE = '1_4_060_june';
/** Seconds Leah must watch June waving before she stops, turns and giggles. */
const JUNE_SEEN_SECONDS = 1.6;
/** The front door's open angle (radians, about its hinge) at the start of the opening's door shot; the back door's, swung in against the wall on the step. */
const FRONT_OPEN = -1.5;
const BACK_OPEN = 1.75;
/** Everyone but Peter, who stay inside while he and Leah are on the back step. */
const INSIDE: readonly PersonId[] = ['june', 'milo', 'dana'];
/** A camera-relative offset of zero (a light def without one). */
const ZERO3: Readonly<V3> = [0, 0, 0];
/**
 * The back step's face fill (ART r2 #4): the scene's fourth light (the standard lamp, off
 * outside) rides beside the cutscene camera, a little right of and above the lens and
 * just in front of it, so whichever face a shot is on catches the grey sky's bounce off the
 * yard (cool, soft) against the warm doorway behind them. Unreal: a point light attached to
 * the CineCamera in the back-step Level Sequence.
 */

/**
 * Each person's own fill (shared/characterLight: baked in their vertices, turning with them),
 * so a face turned from the room's real lights to Leah still reads (ART r2 #4): the warm
 * bounce of the boards and the table cloth from in front and a little above, full on the
 * face, a third of it on the body; on the kids, their dimmed chest screens' cool glow up
 * under the chin. Leah's (the back step) is lighter: the shot's fill does most of it there.
 */
const FILL_ADULT = [0.28, 0.21, 0.14] as const;
const FILL_KID = [0.2, 0.15, 0.1] as const;
const FILL_DIR = [0.3, 0.45, 1] as const;
const SCREEN_GLOW = [0.05, 0.065, 0.075] as const;
const RIGS: Record<PersonId | 'leah', CharacterLightRig> = {
  june: { fill: FILL_KID, dir: FILL_DIR, wrap: 0.45, body: 0.35, faceFrom: 0.72, faceFull: 0.82, screen: { at: [0, 0.74, 0.12], color: SCREEN_GLOW, reach: 0.45 } },
  milo: { fill: FILL_KID, dir: FILL_DIR, wrap: 0.45, body: 0.35, faceFrom: 0.9, faceFull: 1.0, screen: { at: [0, 0.86, 0.13], color: SCREEN_GLOW, reach: 0.5 } },
  dana: { fill: FILL_ADULT, dir: FILL_DIR, wrap: 0.45, body: 0.45, faceFrom: 1.3, faceFull: 1.42 },
  peter: { fill: FILL_ADULT, dir: FILL_DIR, wrap: 0.45, body: 0.55, faceFrom: 1.38, faceFull: 1.5 },
  leah: { fill: [0.1, 0.08, 0.06], dir: FILL_DIR, wrap: 0.45, body: 0.35, faceFrom: 1.4, faceFull: 1.52 },
};
/**
 * Leah's suit screen "down low" (script.md 1.4: "You still keeping your screen down low?"): an
 * eighth of the static's gain in a dull grey, against Peter's at full (his model's own screens).
 * Unreal: the screen material instance's Gain / Tint parameters on her suit.
 */
const LEAH_SCREEN = { gain: 0.12, tint: '#7c8284' };
/** The fills' gain indoors and out on the back step (the shot's own fill takes over there). */
const FILL_GAIN = { inside: 1, step: 0.45 };
/** Head heights for the look-at (standing): kids, adults. */
const HEAD_H: Record<PersonId, number> = { june: 0.92, milo: 1.12, dana: 1.52, peter: 1.62 };

/**
 * The house's beds (linear gains): "warm, crowded, loud". At the dining table the house
 * measures S -24..-26 LUFS (FEEL r1: it was -32, an empty room's level), 6-8 LU over the
 * test room's bed, every layer on the effects bus so the speech duck takes it under a line
 * (VOICE_DUCK_DB). The kids' din (amb.1_4.kids, synth kidsPlay: children's chatter, laughs
 * and toys, not the placeholder voice) is the loudest layer, on the rug; the house's
 * clatter (amb.1_4.clatter: cutlery, plates, a chair) sits between the table and the cooker.
 */
const BED = { kitchen: 0.27, simmer: 0.2, kids: 0.85, clatter: 0.7, tv: 0.17, street: 0.12, fridge: 0.07 };

/** Seconds of counting with her back to June per round. */
const COUNT_SECONDS = [3.2, 7.4];
/** The table's five places (scenes.json 1_4 marks `place_1`..`place_5`, one at each chair). */
const PLACE_MARKS = ['place_1', 'place_2', 'place_3', 'place_4', 'place_5'] as const;

/**
 * A door on its hinge (scenes.json 1_4 marks `door_front`, `door_back`: the shut slab's base
 * centre, its yaw and model). The hinge and the collider come from the model itself: the kit's
 * doors (build_peter_home.py `door`) hinge on their local -X edge, and the slab's extent is its
 * UCX_ hull (else its visible bounds), so a re-exported door moves its hinge and collider with
 * it (no hand-typed box, no invisible sliver). Unreal: the door's static mesh on a hinge scene
 * component at its -X edge, its UCX collision rotating with it.
 */
interface HingedDoor {
  pivot: THREE.Group;
  collider: BoxCollider;
  /** The model's yaw (radians); the slab's centre from the hinge and its half extents, in model space. */
  yaw: number;
  cx: number;
  cz: number;
  hx: number;
  hz: number;
}

interface Person {
  key: PersonId;
  obj: THREE.Object3D;
  head: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  spine: THREE.Object3D | null;
  baseYaw: number;
  yaw: number;
  /** 0..1 how far the body turns to Leah when she is talking with them. */
  turn: number;
  seed: number;
  headYaw: number;
  headPitch: number;
  talking: boolean;
  /** Where they look: Leah (null) or a fixed point. */
  look: THREE.Vector3 | null;
  attention: number;
  sit: boolean;
  baseY: number;
  /** The spine for Peter's nudge on the step. */
  spine01: THREE.Object3D | null;
  /** The person's authored takes (one mixer, cross-faded), the base take and the talking beat. */
  takes: Takes;
  base: string;
  talkTake: string;
  talkSecs: number;
  /** The second talking take (the other hand, two beats), '' if none; its length. */
  talkTake2: string;
  talkSecs2: number;
  /** Scene time the talking beat hands back to the base take (-1: not playing). */
  talkUntil: number;
  /** Scene time the current talking take started (the base take resumes where it left off). */
  talkStart: number;
  /** Beats played this line (alternates Talk / Talk2), and when the next may start (-1: none). */
  beatN: number;
  nextBeat: number;
  /** Dana: a beat is waiting for the top of the stir's circle. */
  beatPending: boolean;
  /** Seconds into the base take (kept so a beat starts and hands back in phase). */
  baseClock: number;
  /** 0..1 the procedural talking emphasis, eased with the line. */
  talkEnv: number;
  /** An out-of-turn hello: scene time it started (-10: none), and whom they point Leah to. */
  ackAt: number;
  ackPoint: THREE.Vector3;
  ackHasPoint: boolean;
  /** Leah has had their line (their `hi` flag): they no longer turn their body to her. */
  done: boolean;
  /** Body yaw velocity (rad/s) of the turn spring. */
  yawVel: number;
  /** Seconds they have been turned to Leah (the body follows the head after BODY_LAG). */
  engageT: number;
  engaged: boolean;
  /** Which way round they turn to someone straight behind them (kept, so they never flip). */
  turnSign: number;
  /** What they look at when nobody needs them (Milo: the TV), or null (straight ahead). */
  gaze: THREE.Vector3 | null;
  /** Dana's glances: scene time of the next, and until when the current one lasts. */
  glanceNext: number;
  glanceUntil: number;
  /** Bones the look turns (neck, head, spine_01): their rest pose, put back before the takes each frame. */
  rest: { bone: THREE.Object3D; q: THREE.Quaternion }[];
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/** An angle wrapped to -PI..PI. */
function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Rotate a bone about a WORLD axis, on top of what the mixer set, by the length of `rot` in
 * radians (a rotation vector: axis times angle, so a negative angle is the reversed axis).
 * Allocation-free: the angle travels in the vector, never as a number argument, because a double
 * passed to a call V8 does not inline is boxed into a fresh HeapNumber on every call (ENG r4:
 * animatePerson's ~30 B per person per frame was these angles).
 */
function rotateBoneWorld(bone: THREE.Object3D, rot: THREE.Vector3): void {
  const lenSq = rot.lengthSq();
  if (lenSq < 1e-12) return;
  bone.getWorldQuaternion(_qw);
  _axis.copy(rot).applyQuaternion(_qw.invert());
  const len = _axis.length();
  _axis.divideScalar(len);
  bone.quaternion.multiply(_q.setFromAxisAngle(_axis, len));
  bone.updateMatrixWorld(true);
}

export default class PeterHome extends BaseScene {
  readonly assets = [
    ...this.setAssets('peter_home'), 'model.peterhome.door_front', 'model.peterhome.door_back',
    'model.peterhome.plate_stack', 'model.peterhome.plate', 'model.peterhome.squash_jug', 'model.peterhome.star',
    'model.peter', 'model.dana', 'model.milo', 'model.june', 'model.leah',
    'amb.1_4.kitchen', 'amb.1_4.simmer', 'amb.1_4.kids', 'amb.1_4.clatter', 'amb.1_4.tv', 'amb.1_4.street', 'amb.1_4.fridge_hum', 'amb.1_4.wind',
    'sfx.1_4.pot', 'sfx.1_4.patter', 'sfx.1_4.clap', 'sfx.1_4.giggle', 'sfx.1_4.june_screen', 'sfx.1_4.plates', 'sfx.1_4.squash', 'sfx.1_4.fridge', 'sfx.1_4.door',
    'ui.interact',
    'sfx.siren.distant', 'sfx.voice.murmur', 'sfx.footstep.wood', 'sfx.footstep.concrete',
  ];

  /**
   * Marks (scenes.json 1_4 `marks`): where each of the family stands and the point they face
   * (june, milo, dana, peter); June at the living-room window for the tall-man beat
   * (june_window); the back step, where each sits (step_leah, step_peter: hips over the tread,
   * facing the yard); Peter waiting on the step while the camera is on the fridge door
   * (peter_waits); where June sticks her star, round 1 and round 2 (star_1, star_2).
   */
  private readonly homes = {
    june: this.faceMark('june'),
    milo: this.faceMark('milo'),
    dana: this.faceMark('dana'),
    peter: this.faceMark('peter'),
  } as Record<PersonId, { pos: V3; face: [number, number] }>;
  private readonly juneWindow = this.faceMark('june_window');
  private readonly stepMarks = { leah: this.xzMark('step_leah'), peter: this.xzMark('step_peter') };
  private readonly starSpots = [this.mark('star_1'), this.mark('star_2')].map((m) => ({ pos: m.pos, rotY: m.yaw }));
  private readonly peterWaits = this.mark('peter_waits');
  /** The people's baked fill gain (FILL_GAIN). */
  private readonly fillGain = { value: FILL_GAIN.inside };
  private people = new Map<PersonId, Person>();
  private peopleList: Person[] = [];
  private leahBody: Person | null = null;
  private speaker: Person | null = null;
  /** Who Leah is talking with (from their Talk prompt to the sequence's end): they hold her gaze. */
  private partner: Person | null = null;
  private lineSpeakers: Map<string, string> | null = null;
  /** A jawless stand-in: Dana's lines from off screen flap nothing (registerSpeaker). */
  private readonly offstage = new THREE.Object3D();
  /** The set's four real lights (sets.json peter_home `lights`): the window, the table's shade, the kitchen's, the standard lamp. */
  private stepFill: LightDef | null = null;
  private lights: Record<'window' | 'table' | 'kitchen' | 'lamp', THREE.PointLight> = {} as Record<'window' | 'table' | 'kitchen' | 'lamp', THREE.PointLight>;
  private tvMat!: THREE.MeshLambertMaterial;
  private skyMat!: THREE.MeshLambertMaterial;
  private bulbMat!: THREE.MeshLambertMaterial;
  private shadeMat!: THREE.MeshLambertMaterial;
  private steamMat!: THREE.MeshLambertMaterial;
  private steam: { mesh: THREE.Mesh; phase: number }[] = [];
  /** The stew pot's lid (scenes.json 1_4 mark `pot`): the steam and the pot's knocks. */
  private readonly potTop = new THREE.Vector3(...this.mark('pot').pos);
  /** Where Peter looks as she comes in (the front door) and at Dana's "I heard that!" (the back door). */
  private readonly lookFrontDoor = new THREE.Vector3(...this.mark('look_front_door').pos);
  private readonly lookBackDoor = new THREE.Vector3(...this.mark('look_back_door').pos);
  private backDoor!: HingedDoor;
  private frontDoor!: HingedDoor;
  /** Peter goes out to the back step as soon as Leah cannot see him go (`1_4.fridge_look`). */
  private peterLeaving = false;
  /** The front door's swing in the opening: angle now, target, rate (rad/s). */
  private frontAngle = 0;
  private frontTarget = 0;
  private plateStack!: THREE.Object3D;
  private plates: THREE.Object3D[] = [];
  private jug!: THREE.Object3D;
  private star!: THREE.Object3D;
  private juneScreens: THREE.MeshLambertMaterial[] = [];
  private juneScreenBase: number[] = [];
  private kitchenLoop: AudioHandle | null = null;
  private kidsLoop: AudioHandle | null = null;
  private clatterLoop: AudioHandle | null = null;
  private tvLoop: AudioHandle | null = null;
  private screenHiss: AudioHandle | null = null;
  private wind: AudioHandle | null = null;
  private siren: AudioHandle | null = null;
  private t = 0;
  private opened = false;
  private outside = false;
  /** 0..1 the house's din (1 = normal; the tall-man beat pulls it down). */
  private din = 1;
  private dinTarget = 1;
  private countT = 0;
  private patterNext = 0;
  private patterLeft = 0;
  private tallSaid = false;
  private hushUntil = -1;
  private potNext = 6;
  private sirenNext = 0;
  private nudgeAt = -10;
  private hopAt = -10;
  private screenCaptioned = false;
  private peterBox: BoxCollider | null = null;
  private juneBox: BoxCollider | null = null;
  /** The tall-man beat: 0 June on her spot, 1 at the window waving, 2 seen (turned to the room). */
  private juneAway = 0;
  private juneSeenT = 0;
  private juneUnseenT = 0;

  constructor(ctx: GameContext) {
    super('1_4', ctx);
  }

  // =====================================================================
  // Build
  // =====================================================================

  async load(ctx: GameContext): Promise<void> {
    const own = <T extends THREE.Material>(m: T): T => this.own(m);
    this.skyMat = own(createPS1Material({ color: '#000000', emissive: '#b8c0c4' }));
    this.bulbMat = own(createPS1Material({ color: '#000000', emissive: '#ffd8a0', noSnap: true }));
    this.shadeMat = own(createPS1Material({ color: '#000000', emissive: '#f0b070', noSnap: true }));
    this.tvMat = own(createPS1Material({ color: '#000000', emissive: '#ffffff' }));

    // ---- the set (sets.json peter_home): the level kit in room space (the house's boards are wood
    // underfoot; the yard and its step concrete), the living room, dining, kitchen, hall and the
    // lights' fixtures
    this.placeSet('peter_home', { emit: { tv: this.tvMat, shade: this.shadeMat, sky: this.skyMat, bulb: this.bulbMat } });
    // (the kitchen's lino is its own kit piece, SM_PH_Lino: its row's surface is tile underfoot)

    // ---- things that move: the doors on their hinges (the opening swings the front door shut
    // behind Leah; the back door stands open on the step), the plates, the jug, the star
    this.frontDoor = this.hingedDoor('door_front');
    this.backDoor = this.hingedDoor('door_back');
    const stack = this.mark('plate_stack');
    this.plateStack = this.addModel('model.peterhome.plate_stack', stack.pos, stack.yaw);
    for (let i = 0; i < PLACE_MARKS.length; i++) {
      const m = this.mark(PLACE_MARKS[i]);
      const p = this.addModel('model.peterhome.plate', m.pos, m.yaw);
      p.visible = false;
      this.plates.push(p);
    }
    const jug = this.mark('squash_jug');
    this.jug = this.addModel('model.peterhome.squash_jug', jug.pos, jug.yaw);
    this.jug.visible = false;
    this.star = this.addModel('model.peterhome.star', this.starSpots[0].pos, this.starSpots[0].rotY);
    this.star.visible = false;
    for (const o of [this.plateStack, ...this.plates, this.jug, this.star]) this.dressModel(o);

    this.buildPeople(ctx);
    this.buildLights();
    this.buildSteam();
    this.flushProps();
  }

  /** A door from its mark, on a hinge at its model's -X edge, with a collider that turns with it (HingedDoor). */
  private hingedDoor(markName: string): HingedDoor {
    const m = this.mark(markName);
    const model = this.ctx.assets.getModel(m.def?.model ?? '');
    model.updateMatrixWorld(true);
    let hull: THREE.Object3D | null = null;
    model.traverse((o) => {
      if (!hull && (o as THREE.Mesh).isMesh && o.name.startsWith('UCX_')) hull = o;
    });
    const box = new THREE.Box3().setFromObject(hull ?? model);
    const yaw = THREE.MathUtils.degToRad(m.yaw);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    // the hinge (model space: the -X edge at the slab's mid-depth), in the world
    const hx = box.min.x;
    const hz = (box.min.z + box.max.z) / 2;
    const pivot = new THREE.Group();
    pivot.position.set(m.pos[0] + hx * c + hz * sn, m.pos[1], m.pos[2] - hx * sn + hz * c);
    model.position.set(-(hx * c + hz * sn), 0, hx * sn - hz * c);
    model.rotation.y = yaw;
    pivot.add(model);
    this.scene.add(pivot);
    this.dressModel(model);
    const collider = this.collision.addBox({ min: new THREE.Vector3(0, m.pos[1] + box.min.y, 0), max: new THREE.Vector3(0, m.pos[1] + box.max.y, 0), name: markName });
    const d: HingedDoor = { pivot, collider, yaw, cx: (box.min.x + box.max.x) / 2 - hx, cz: 0, hx: (box.max.x - box.min.x) / 2, hz: (box.max.z - box.min.z) / 2 };
    this.setDoor(d, 0);
    return d;
  }

  /** Swing a hinged door to `angle` (radians about its hinge): the slab and its collider. Allocation-free (per frame in the opening). */
  private setDoor(d: HingedDoor, angle: number): void {
    d.pivot.rotation.y = angle;
    const a = angle + d.yaw;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const p = d.pivot.position;
    const x = p.x + d.cx * c + d.cz * sn;
    const z = p.z - d.cx * sn + d.cz * c;
    d.collider.min.x = x - d.hx;
    d.collider.max.x = x + d.hx;
    d.collider.min.z = z - d.hz;
    d.collider.max.z = z + d.hz;
    d.collider.rotY = a;
  }

  /** Doors and hand props: light their emit parts. */
  private dressModel(root: THREE.Object3D): void {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // (UCX_ hulls come hidden from AssetManager: prepareLoadedModel)
      if (m.name.startsWith('emit_')) {
        const src = m.material as THREE.MeshLambertMaterial;
        if (src.map && !this.skyMat.emissiveMap) this.skyMat.emissiveMap = src.map;
        m.material = this.skyMat;
      }
    });
  }

  /** A mark with a point to face (scenes.json 1_4). */
  private faceMark(name: string): { pos: V3; face: [number, number] } {
    const m = this.mark(name);
    return { pos: m.pos, face: m.def?.face ?? [m.pos[0], m.pos[2] + 1] };
  }

  /** A floor mark as [x, z]. */
  private xzMark(name: string): [number, number] {
    const p = this.mark(name).pos;
    return [p[0], p[2]];
  }

  private buildPeople(ctx: GameContext): void {
    for (const key of Object.keys(PEOPLE) as PersonId[]) {
      const d = PEOPLE[key];
      const home = this.homes[key];
      const obj = this.addModel(d.id, home.pos, 0);
      const yaw = Math.atan2(home.face[0] - home.pos[0], home.face[1] - home.pos[2]);
      obj.rotation.y = yaw;
      const p = this.makePerson(key, obj, yaw, d.turn, d.seed, d.base, d.talk);
      this.people.set(key, p);
      this.peopleList.push(p);
      // a person is solid: a box round their feet and body, matching the model
      const r = key === 'june' ? 0.17 : key === 'milo' ? 0.19 : 0.23;
      const h = key === 'june' ? 1.08 : key === 'milo' ? 1.28 : 1.7;
      const box = this.collision.addBox({ min: new THREE.Vector3(home.pos[0] - r, 0, home.pos[2] - r), max: new THREE.Vector3(home.pos[0] + r, h, home.pos[2] + r), name: `person_${key}` });
      if (key === 'peter') this.peterBox = box;
      if (key === 'june') this.juneBox = box;
      // lip flap on their lines (BaseScene: the jaw follows the words)
      this.registerSpeaker(key, obj, d.seed);
      // their own fill, baked (before Peter's suit goes on its hook, so it is lit too on the step)
      this.bakeFill(obj, RIGS[key]);
    }
    // Peter at home: suit off (it hangs by the door), his badge is on the fridge
    this.peterSuit(false);
    // June's dimmed screens: the game turns them up. Each gets a live screen of this scene's own
    // (never the asset cache's shared material); its rest level is the gain it was authored at
    const juneScreens: THREE.Mesh[] = [];
    this.people.get('june')!.obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) juneScreens.push(m);
    });
    for (const m of juneScreens) {
      const mat = this.liveScreen(m);
      this.juneScreens.push(mat);
      this.juneScreenBase.push(mat.userData.staticGain as number);
    }
    // Leah's body for the third-person shots: in her coat and suit (she has come in off the
    // street), her screen down low (the model's screenGain)
    const leah = this.addModel('model.leah', [0, 0, 0], 0);
    this.bakeFill(leah, RIGS.leah);
    // her screens: live screens of this scene's own, turned right down and dull (LEAH_SCREEN): on
    // the step Peter's line is about it, so it must read low beside his (FEEL r4 #9)
    leah.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, LEAH_SCREEN.gain, LEAH_SCREEN.tint);
    });
    leah.visible = false;
    this.leahBody = this.makePerson('peter', leah, 0, 0, 2.2, 'A_Leah_Idle', '');
    this.registerSpeaker('leah', leah, 2.2);
  }

  /** Bake a person's fill into their own copy of the model (one shared gain for the family). */
  private bakeFill(obj: THREE.Object3D, rig: CharacterLightRig): void {
    bakeCharacterLight(obj, rig, (m, g) => this.ownGeometry(m, g), (m) => this.own(m), this.fillGain);
  }

  /** Peter's suit (housings, webbing, both screens) on or off; the badge always stays on the fridge. */
  private peterSuit(on: boolean): void {
    this.people.get('peter')!.obj.traverse((o) => {
      if (o.name === 'suit' || o.name === 'screen_front' || o.name === 'screen_back') o.visible = on;
      else if (o.name === 'badge') o.visible = false;
    });
  }

  private makePerson(key: PersonId, obj: THREE.Object3D, yaw: number, turn: number, seed: number, base: string, talkTake: string): Person {
    // the bones the look turns, as loaded (the model's idle pose): put back before the takes each
    // frame. A take that keys them overwrites it; one that does not (the SitStep takes key no
    // neck or spine_01) would otherwise let the per-frame turns pile up: on the step Peter's
    // nudge folded him in half and the look-at wound the heads round (ART r2 #4, s14_step_*).
    const rest: Person['rest'] = [];
    for (const n of ['neck_01', 'head', 'spine_01', 'spine_02']) {
      const b = obj.getObjectByName(n);
      if (b) rest.push({ bone: b, q: b.quaternion.clone() });
    }
    const takes = new Takes(obj);
    takes.play(base, 0, seed * 1.3);
    const clips = (obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const talkClip = talkTake ? clips.find((c) => c.name === talkTake) : undefined;
    // (Leah's stand-in body is made with no talking take: no second one either)
    const t2: string = PEOPLE[key].talk2;
    const talkClip2 = t2 && talkTake ? clips.find((c) => c.name === t2) : undefined;
    // the idle look-at point: the mark's `gaze` (scenes.json 1_4 marks: Milo's is the TV)
    const g = PEOPLE[key].gaze ? this.mark(key).def?.gaze : undefined;
    // numeric fields start as doubles (-0, not the small integer 0) so V8 keeps them unboxed
    // in place from the first frame (ENG r4 #10: the per-frame writes boxed fresh numbers)
    const D = -0;
    return {
      key, obj, yaw, baseYaw: yaw, turn, seed,
      head: obj.getObjectByName('head') ?? null,
      neck: obj.getObjectByName('neck_01') ?? null,
      spine: obj.getObjectByName('spine_02') ?? null,
      headYaw: D, headPitch: D, talking: false, look: null, attention: D, sit: false, baseY: obj.position.y + D,
      spine01: obj.getObjectByName('spine_01') ?? null,
      takes, base, talkTake: talkClip ? talkTake : '', talkSecs: (talkClip?.duration ?? 0) + D, talkUntil: -1.5,
      talkTake2: talkClip2 ? t2 : '', talkSecs2: (talkClip2?.duration ?? 0) + D,
      talkStart: D, beatN: 0, nextBeat: -1.5, beatPending: false, baseClock: seed * 1.3 + 0.5 - 0.5, talkEnv: D,
      ackAt: -10.5, ackPoint: new THREE.Vector3(), ackHasPoint: false, done: false,
      yawVel: D, engageT: D, engaged: false, turnSign: 1,
      gaze: g ? new THREE.Vector3(g[0], g[1], g[2]) : null,
      glanceNext: 3.5 + seed, glanceUntil: -1.5,
      rest,
    };
  }

  private buildLights(): void {
    const made = this.addLights(this.setLights('peter_home'));
    for (const k of ['window', 'table', 'kitchen', 'lamp'] as const) this.lights[k] = (made.get(k) as THREE.PointLight) ?? this.addPointLight([0, 2, 0], '#000000', 0, 1);
  }

  /** Steam off the stew pot: a few dithered glow cards rising and thinning out. */
  private buildSteam(): void {
    this.steamMat = createGlowMaterial('#d8d2c8', 0.16, false);
    this.own(this.steamMat);
    const g = new THREE.PlaneGeometry(0.28, 0.36);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(i === 0 ? g : g, this.steamMat);
      if (i > 0) m.userData.shared = true; // one geometry, disposed once through mesh 0
      m.renderOrder = 2;
      this.scene.add(m);
      this.steam.push({ mesh: m, phase: i / 4 });
    }
  }

  protected override prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    if (z < -3.2 || x < -3.95 || x > 3.95) {
      // outdoors: an overcast sky over the yard and the city, the warm spill from the door
      const sky = 0.3 + 0.22 * clamp01(ny) + 0.06 * clamp01(-nz);
      out.set(0.42 * sky, 0.45 * sky, 0.48 * sky);
      const dx = 0.28 - x;
      const dy = 1.0 - y;
      const dz = -3.3 - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 2.2) {
        const w = Math.pow(1 - d / 2.2, 1.6) * clamp01(((dx * nx + dy * ny + dz * nz) / (d || 1) + 0.3) / 1.3);
        out.x += 0.42 * w;
        out.y += 0.26 * w;
        out.z += 0.12 * w;
      }
      return out;
    }
    // indoors: a faint warm bounce everywhere (nothing goes dead), more up high
    const hi = clamp01(y / 2.5);
    out.set(0.03 + 0.02 * hi, 0.025 + 0.014 * hi, 0.02 + 0.01 * hi);
    // the windows, the shades, the standard lamp, the TV's spill (sets.json peter_home bake), at 0.7
    bakeEmitters(this.setBake('peter_home'), x, y, z, nx, ny, nz, out, 0.7);
    return out;
  }

  // =====================================================================
  // Runtime
  // =====================================================================

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    // start black: the opening cutscene fades in itself
    ctx.fade.cut(1);
    this.opened = false;
    this.outside = false;
    this.fillGain.value = FILL_GAIN.inside;
    this.din = this.dinTarget = 1;
    this.tallSaid = false;
    this.hushUntil = -1;
    this.countT = 0;
    this.screenCaptioned = false;
    this.juneAway = 0;
    this.juneSeenT = this.juneUnseenT = 0;
    ctx.flags.set('1_4_june_away', false);
    this.juneTo(this.homes.june.pos, this.homes.june.face);
    this.partner = null;
    for (let i = 0; i < this.peopleList.length; i++) {
      const p = this.peopleList[i];
      p.yawVel = p.engageT = 0;
      p.engaged = false;
      p.glanceUntil = -1;
      p.ackAt = -10;
      p.nextBeat = -1;
      p.beatPending = false;
    }
    this.frontAngle = this.frontTarget = 0;
    this.setDoor(this.frontDoor, 0);
    this.setDoor(this.backDoor, 0);
    this.peterLeaving = false;
    ctx.renderer.desaturate = 0.12;
    ctx.renderer.vignette = 1.1;
    this.applyFlags();

    // the beds: asset, position and reach are scenes.json 1_4 sounds, the levels BED (the mix);
    // looping emitters stop as the scene exits (BaseScene.playSound / track)
    this.kitchenLoop = this.playSound('kitchen', { volume: BED.kitchen, noCaption: true, occlusion: true, offset: Math.random() * 5 }, 0.4);
    this.playSound('simmer', { volume: BED.simmer, noCaption: true, occlusion: true }, 0.4);
    this.kidsLoop = this.playSound('kids', { volume: BED.kids, noCaption: true, occlusion: true, offset: Math.random() * 12 }, 0.4);
    this.clatterLoop = this.playSound('clatter', { volume: BED.clatter, noCaption: true, occlusion: true, offset: Math.random() * 10 }, 0.4);
    this.tvLoop = this.playSound('tv', { volume: BED.tv, noCaption: true, occlusion: true, offset: Math.random() * 6 }, 0.4);
    this.playSound('street', { volume: BED.street, noCaption: true }, 0.4);
    this.playSound('fridge', { volume: BED.fridge, noCaption: true }, 0.4);
    // June's screen hiss rides on her (her mark), silent until she is near the set
    this.screenHiss = this.loop('sfx.1_4.june_screen', { volume: 0, position: _v.set(this.homes.june.pos[0], 0.75, this.homes.june.pos[2]), refDistance: 1, noCaption: true }, 0.4);
    this.wind = this.siren = null;
    this.potNext = this.t + 7 + Math.random() * 5;

    // cutscene actors: Leah's body (at her eyes for the opening; sat on the step later), Peter
    if (this.leahBody) {
      ctx.cutscenes.registerActor('leah', this.leahBody.obj, {
        atPlayer: true,
        poses: { sit: () => this.sitOnStep(this.leahBody!, this.stepMarks.leah) },
      });
    }
    const peter = this.people.get('peter')!;
    ctx.cutscenes.registerActor('peter', peter.obj, { poses: { sit: () => this.sitOnStep(peter, this.stepMarks.peter) } });

    this.on('dialogue:line', ({ id }) => this.onLine(id, true));
    this.on('dialogue:lineEnd', ({ id }) => this.onLine(id, false));
    this.on('custom', ({ event, payload }) => this.onEvent(event, payload));
    // the conversation partner: whoever's Talk prompt she used, until that talk is over
    this.on('interact:use', ({ id }) => {
      const who = id.startsWith('1_4_') ? id.slice(4) : '';
      if (who in PEOPLE) this.partner = this.people.get(who as PersonId) ?? null;
    });
    this.on('dialogue:sequenceEnd', () => {
      this.partner = null;
    });
  }

  /** Visible state from the flags (a restore or the end state of a skipped cutscene). */
  private applyFlags(): void {
    const f = this.ctx.flags;
    const held = !!f.get('1_4_plates_held');
    const set = !!f.get('1_4_plates_set');
    this.plateStack.visible = !set;
    for (let i = 0; i < this.plates.length; i++) this.plates[i].visible = set;
    this.jug.visible = !!f.get('1_4_squash_set') || !!f.get('1_4_squash_held');
    if (!held && !f.get('1_4_squash_held')) this.resetHeld();
  }

  /** The plate stack back on the counter and the jug on its spot (scenes.json 1_4 marks `plate_stack`, `squash_jug`). */
  private resetHeld(): void {
    const stack = this.mark('plate_stack');
    this.plateStack.position.set(...stack.pos);
    this.plateStack.rotation.set(0, THREE.MathUtils.degToRad(stack.yaw), 0);
    const jug = this.mark('squash_jug');
    this.jug.position.set(...jug.pos);
    this.jug.rotation.set(0, THREE.MathUtils.degToRad(jug.yaw), 0);
  }

  /** Who speaks a line (its `speaker`, else the id's last part), if it is one of the family. */
  private speakerOf(lineId: string): PersonId | null {
    if (!this.lineSpeakers) {
      this.lineSpeakers = new Map();
      const seq = this.ctx.data.dialogue.sequences;
      for (const k in seq) for (const l of seq[k].lines) if (l.type !== 'sound') this.lineSpeakers.set(l.id, l.speaker ?? l.id.slice(l.id.lastIndexOf('_') + 1));
    }
    const who = this.lineSpeakers.get(lineId);
    if (!who) return null;
    return who in PEOPLE ? (who as PersonId) : null;
  }

  /** Line start/end: who is talking (the others look round at them) and the talking beat. The jaw is BaseScene's (registerSpeaker). */
  private onLine(id: string, on: boolean): void {
    const who = this.speakerOf(id);
    if (!who) {
      // Leah's own lines: her body on the back step talks too (the emphasis; she sits, so no take)
      if (this.leahBody && this.lineSpeakers?.get(id) === 'leah') this.leahBody.talking = on;
      return;
    }
    const p = this.people.get(who)!;
    // Dana's line from the back step is off screen (O.S.): nobody in the yard turns to her
    if (id === '1_4_140_dana') return;
    // June's tall-man line is said to no one, and nobody reacts: no one looks round
    if (id === TALL_MAN_LINE) return;
    p.talking = on;
    if (on) {
      this.speaker = p;
      p.beatN = 0;
      this.talkBeat(p);
    } else {
      p.nextBeat = -1;
      p.beatPending = false;
    }
  }

  /**
   * A talking beat: the person's talking take (A_<Name>_Talk, then _Talk2, alternating),
   * cross-faded in, back to their base take at its end, continuing it where it left off. Dana
   * waits for the top of her stir's circle (updateAnimations) so the spoon never jumps.
   */
  private talkBeat(p: Person): void {
    if (!p.talkTake || p.sit || p.takes.currentName !== p.base) return;
    if (p.key === 'dana' && p !== this.leahBody) {
      p.beatPending = true;
      return;
    }
    const second = p.talkTake2 !== '' && p.beatN % 2 === 1;
    p.takes.play(second ? p.talkTake2 : p.talkTake, 0.3);
    p.talkStart = this.t;
    p.talkUntil = this.t + Math.max(0.5, (second ? p.talkSecs2 : p.talkSecs) - 0.4);
    p.beatN++;
  }

  /** Dana's beat, on the top of the stir's circle: StirTalk from its start, in phase with the stir. */
  private startStirTalk(p: Person): void {
    p.beatPending = false;
    p.takes.play(p.talkTake, 0.15, 0);
    p.talkStart = this.t;
    p.talkUntil = this.t + Math.max(0.5, p.talkSecs - 0.3);
    p.beatN++;
  }

  /**
   * The house's hellos: the next person to talk to, for an out-of-turn hello (null: nobody). Only
   * the kids are greeted; Dana and Peter answer Milo's straps themselves (`1_4_milo_straps`).
   */
  private nextToGreet(not: PersonId): Person | null {
    const f = this.ctx.flags;
    if (not !== 'june' && !f.get('1_4_june_hi') && this.juneAway === 0) return this.people.get('june')!;
    if (not !== 'milo' && !f.get('1_4_milo_hi')) return this.people.get('milo')!;
    return null;
  }

  /** An out-of-turn hello (FEEL r4 #3): a look, a nod, a pointer on to whoever is next; no words. */
  private acknowledge(who: PersonId): void {
    const p = this.people.get(who);
    if (!p || this.t - p.ackAt < ACK.total) return;
    p.ackAt = this.t;
    const next = this.nextToGreet(who);
    p.ackHasPoint = !!next;
    if (next) p.ackPoint.set(next.obj.position.x, HEAD_H[next.key], next.obj.position.z);
    if (who === 'june') {
      this.hopAt = this.t;
      this.giggle();
    } else if (who === 'peter' && next) {
      // his open hand toward them, as the look goes over (the talking take's beat is the gesture)
      p.beatN = 0;
      this.talkBeat(p);
    }
  }

  private onEvent(event: string, payload?: unknown): void {
    const ctx = this.ctx;
    switch (event) {
      case '1_4.opening':
        this.dinTarget = 1;
        break;
      case '1_4.look': {
        // a cutscene beat: someone looks round at something ({ who, pos }: world metres), or back (no pos)
        const d = payload as { who?: string; pos?: V3 } | undefined;
        const p = d?.who ? this.people.get(d.who as PersonId) : undefined;
        if (p) p.look = d?.pos ? new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]) : null;
        break;
      }
      case '1_4.greet': {
        // the opening's door shot: Peter turns from the table to the door, a hand out to her
        const p = this.people.get('peter')!;
        p.look = this.lookFrontDoor;
        p.baseYaw = Math.atan2(this.lookFrontDoor.x - p.obj.position.x, this.lookFrontDoor.z - p.obj.position.z);
        this.talkBeat(p);
        break;
      }
      case '1_4.front_door':
        // the front door stands open as she steps in and swings shut behind her
        this.frontAngle = FRONT_OPEN;
        this.frontTarget = 0;
        this.setDoor(this.frontDoor, FRONT_OPEN);
        break;
      case '1_4.settle': {
        // the opening hands over: everyone back to what they were doing
        for (let i = 0; i < this.peopleList.length; i++) {
          const p = this.peopleList[i];
          p.look = null;
          p.baseYaw = Math.atan2(this.homes[p.key].face[0] - p.obj.position.x, this.homes[p.key].face[1] - p.obj.position.z);
        }
        this.frontAngle = this.frontTarget = 0;
        this.setDoor(this.frontDoor, 0);
        break;
      }
      case '1_4.star_found':
        this.starFound();
        break;
      case '1_4.hello': {
        // a hello is over (dialogue.json onEnd of June's star and of Milo's straps, Dana's and
        // Peter's answers: one exchange): whoever is still to greet, or, both done, June's game
        const f = ctx.flags;
        const june = !!f.get('1_4_june_hi');
        const milo = !!f.get('1_4_milo_hi') && !!f.get('1_4_peter_hi');
        if (!june && !milo) ctx.objectives.set('1_4_say_hi_kids');
        else if (!milo) ctx.objectives.set('1_4_talk_milo');
        else if (!june) ctx.objectives.set('1_4_say_hi_june');
        else if (!f.get('1_4_game')) this.startGame();
        break;
      }
      case '1_4.ack': {
        const who = (payload as { who?: string } | undefined)?.who;
        if (who && who in PEOPLE) this.acknowledge(who as PersonId);
        break;
      }
      case '1_4.carry':
        this.applyFlags();
        if (ctx.flags.get('1_4_plates_held')) ctx.objectives.set('1_4_set_plates');
        else if (ctx.flags.get('1_4_plates_set') && !ctx.flags.get('1_4_squash_held') && !ctx.flags.get('1_4_squash_set')) ctx.objectives.set('1_4_squash');
        break;
      case '1_4.fridge_look':
        // at the fridge Peter slips out the back (the badge's push-in hides it; without one, the
        // moment he is out of Leah's sight: updatePeterLeaving)
        this.peterLeaving = true;
        this.updatePeterLeaving();
        break;
      case '1_4.back_step':
        void this.toBackStep();
        break;
      case '1_4.step_setup':
        this.stepSetup();
        break;
      case '1_4.nudge':
        this.nudgeAt = this.t;
        break;
      case '1_4.heard': {
        const p = this.people.get('peter')!;
        p.look = this.lookBackDoor;
        break;
      }
    }
  }

  /** Both kids greeted and the exchange over: June's hide-and-seek, the first count from nothing, a giggle off. */
  private startGame(): void {
    this.ctx.flags.set('1_4_game', 1);
    this.ctx.objectives.set('1_4_play_count');
    this.countT = 0;
    this.giggle();
  }

  /** Peter out to the back step (mark `peter_waits`), once nobody sees him go: under a cutscene shot, or out of Leah's view. */
  private updatePeterLeaving(): void {
    if (!this.peterLeaving) return;
    const ctx = this.ctx;
    const p = this.people.get('peter')!;
    const pos = p.obj.position;
    const hidden = ctx.activeCamera !== ctx.player.camera || !this.inView(_v.set(pos.x, 1.2, pos.z), 0.35, 30);
    if (!hidden) return;
    this.peterLeaving = false;
    const w = this.peterWaits.pos;
    pos.set(w[0], w[1], w[2]);
    p.obj.rotation.y = p.baseYaw = p.yaw = THREE.MathUtils.degToRad(this.peterWaits.yaw);
    p.yawVel = 0;
    p.look = null;
    if (this.peterBox) {
      this.peterBox.min.set(w[0] - 0.22, w[1], w[2] - 0.22);
      this.peterBox.max.set(w[0] + 0.22, w[1] + 1.7, w[2] + 0.22);
    }
  }

  private giggle(): void {
    const j = this.people.get('june')!.obj.position;
    this.ctx.audio.play('sfx.1_4.giggle', { volume: 0.5, rate: 0.95 + Math.random() * 0.15, position: _v.set(j.x, 0.9, j.z), refDistance: 1.2 });
  }

  private starFound(): void {
    const ctx = this.ctx;
    const g = (ctx.flags.get('1_4_game') as number) ?? 0;
    this.star.visible = false;
    ctx.flags.set('1_4_game', g + 1);
    this.countT = 0;
    this.hopAt = this.t;
    const j = this.people.get('june')!;
    const at = _v.set(j.obj.position.x, 0.8, j.obj.position.z).clone();
    void (async () => {
      for (let i = 0; i < 3; i++) {
        ctx.audio.play('sfx.1_4.clap', { volume: 0.45, position: at, refDistance: 1.2, rate: 0.95 + Math.random() * 0.1, noCaption: i > 0 });
        if (!(await this.wait(0.24))) return;
      }
      this.giggle();
    })();
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i]);
    this.screenHiss?.setVolume(0, 0.4);
    if (g + 1 === 3) ctx.objectives.set('1_4_play_count');
    else if (g + 1 >= 5) ctx.objectives.set('1_4_plates');
  }

  /** The back door: fade out, the time cut, the back step; then the next scene. */
  private async toBackStep(): Promise<void> {
    const ctx = this.ctx;
    await ctx.fade.to(1, 0.9);
    if (!this.alive) return;
    const done = await ctx.cutscenes.play('1_4_back_step');
    if (!done || !this.alive) return;
    await this.advance({ fadeOut: 0 });
  }

  /** "Later.": the back step in the grey late afternoon; the house behind, muffled. */
  private stepSetup(): void {
    const ctx = this.ctx;
    this.outside = true;
    // light: an overcast sky over the yards, the warm doorway behind them, a low cold fill from the yard
    // the set's four lights become the step's rig (scenes.json 1_4 lights, variant 'step')
    const L = this.lights;
    applyLight(L.window, this.lightDef('step_sky'));
    applyLight(L.table, this.lightDef('step_doorway'));
    applyLight(L.kitchen, this.lightDef('step_yard'));
    this.fillGain.value = FILL_GAIN.step;
    applyLight(L.lamp, this.lightDef('step_fill'));
    L.lamp.intensity = 0;
    const bg = this.scene.background as THREE.Color;
    bg.set('#8e9497');
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set('#8a9094');
    fog.near = 4;
    fog.far = 24;
    this.setDoor(this.backDoor, BACK_OPEN);
    ctx.renderer.desaturate = 0.3;
    // the kids stay inside, out of the shot
    for (let i = 0; i < INSIDE.length; i++) this.people.get(INSIDE[i])!.obj.visible = false;
    // out on the step the adults wear their suits: Peter's on and lit; Leah has hers on (turned down: LEAH_SCREEN)
    this.peterSuit(true);
    // the two-shots sit the subtitles over both chest screens: drop the band to the bottom of the
    // view (title-safe), so the screens, Peter's bright and hers low, stay readable (FEEL r4 #9)
    ctx.hud.setCaptionLow(true);
    // Dana's "I heard that!" comes from the kitchen, off screen: no jaw to move out here
    this.registerSpeaker('dana', this.offstage);
    // the house goes behind the wall: everything inside muffled and down
    this.kitchenLoop?.setOcclusion(1);
    this.kidsLoop?.setOcclusion(1);
    this.tvLoop?.setOcclusion(1);
    this.clatterLoop?.setOcclusion(1);
    this.clatterLoop?.setVolume(BED.clatter * 0.35, 1);
    this.kidsLoop?.setVolume(BED.kids * 0.4, 1);
    this.kitchenLoop?.setVolume(BED.kitchen * 0.4, 1);
    ctx.audio.setReverb('street');
    this.wind = ctx.audio.play('amb.1_4.wind', { loop: true, volume: 0.1, fadeIn: 2, noCaption: true });
    this.track(this.wind, 0.4);
    ctx.audio.caption('amb.1_4.wind');
    this.sirenNext = this.t + 6;
  }

  /**
   * Sit a person on the back step: placed at their mark facing the yard, their authored
   * A_<Name>_SitStep take (art/lib/actingtakes.py: the origin under the hips on the tread,
   * the feet on the step below), cut in at once (the shot opens on it).
   */
  private sitOnStep(p: Person, mark: [number, number]): void {
    const obj = p.obj;
    obj.visible = true;
    obj.position.set(mark[0], 0, mark[1]);
    p.baseY = 0;
    p.baseYaw = p.yaw = Math.PI;
    obj.rotation.y = Math.PI;
    p.sit = true;
    p.look = null;
    p.talkUntil = -1;
    const name = p === this.leahBody ? 'A_Leah_SitStep' : 'A_Peter_SitStep';
    p.takes.play(p.takes.has(name) ? name : p.base, 0);
    obj.updateMatrixWorld(true);
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    if (!this.opened && ctx.state === 'playing') {
      this.opened = true;
      void ctx.cutscenes.play('1_4_opening');
      ctx.audio.caption('amb.1_4.kitchen');
    }
    this.updateGame(dt, ctx);
    this.updateHeld(ctx);
    if (this.peterLeaving) this.updatePeterLeaving();
    if (this.frontAngle !== this.frontTarget) {
      // the front door swings shut behind her: slow, then the last of it quick onto the latch
      const d = this.frontTarget - this.frontAngle;
      const step = Math.sign(d) * Math.min(Math.abs(d), (0.35 + 1.4 * Math.min(1, Math.abs(FRONT_OPEN - this.frontAngle))) * dt);
      this.frontAngle += step;
      this.setDoor(this.frontDoor, this.frontAngle);
    }
    this.updateSteam();
    if (this.outside) this.updateStepFill(ctx);
    this.updateAudio(dt, ctx);
    // the TV's broadcast breathes: a slow brightness drift and a line roll now and then
    const roll = Math.sin(this.t * 0.37) * 0.5 + 0.5;
    this.tvMat.emissiveIntensity = 0.62 + 0.1 * roll + (Math.sin(this.t * 31) > 0.97 ? 0.08 : 0);
    this.skyMat.emissiveIntensity = 0.82;
    this.bulbMat.emissiveIntensity = 1;
  }

  private updateGame(dt: number, ctx: GameContext): void {
    if (this.juneAway > 0 && ctx.state === 'playing') this.updateJuneAway(dt);
    const g = (ctx.flags.get('1_4_game') as number) ?? 0;
    if (g !== 1 && g !== 3 && g !== 2 && g !== 4) return;
    const june = this.people.get('june')!;
    const cam = ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    if (g === 1 || g === 3) {
      if (ctx.state !== 'playing') return;
      // her back to June's spot (the rug), wherever June has got to
      const home = this.homes.june.pos;
      _v.set(home[0] - _eye.x, 0.8 - _eye.y, home[2] - _eye.z);
      const d = _v.length();
      const away = _v.dot(_fwd) / (d || 1) < -0.1 && d < 7;
      const round = g === 1 ? 0 : 1;
      if (away) {
        if (this.countT === 0) {
          // she's off: small feet across the boards to the hiding place and back
          this.patterLeft = 9;
          this.patterNext = this.t + 0.4;
        }
        this.countT += dt;
      }
      if (this.patterLeft > 0 && this.t >= this.patterNext) {
        // out to the hiding place; back to her spot (round 1) or on to the window (round 2)
        const spot = this.starSpots[round].pos;
        const from = this.patterLeft > 4 ? home : spot;
        const to = this.patterLeft > 4 ? spot : round === 1 ? this.juneWindow.pos : home;
        const k = this.patterLeft > 4 ? (9 - this.patterLeft) / 4 : 1 - (this.patterLeft - 1) / 4;
        const px = from[0] + (to[0] - from[0]) * k;
        const pz = from[2] + (to[2] - from[2]) * k;
        ctx.audio.play('sfx.1_4.patter', { volume: 0.5, position: _v2.set(px, 0.05, pz), refDistance: 1.2, rate: 1.1 + Math.random() * 0.25, noCaption: this.patterLeft !== 9 });
        this.patterLeft--;
        this.patterNext = this.t + (this.patterLeft === 4 ? 1.3 : 0.17 + Math.random() * 0.05);
      }
      // round 2: the patter has carried her to the window; out of Leah's sight she is there, waving
      if (round === 1 && this.juneAway === 0 && this.patterLeft === 0 && this.countT > 0 && !this.inView(this.juneWindow.pos, 0.55, 12)) {
        this.juneTo(this.juneWindow.pos, this.juneWindow.face);
        june.look = _v2.set(this.juneWindow.pos[0] - 1.2, 1.25, this.juneWindow.pos[2]).clone();
        june.talkUntil = -1;
        june.takes.play('A_June_Wave', 0.25);
        this.juneAway = 1;
        this.juneSeenT = this.juneUnseenT = 0;
        // her Talk prompt (on the rug) is down while she is away (scenes.json 1_4 1_4_june / _ack)
        ctx.flags.set('1_4_june_away', true);
      }
      // ...and, her back turned, June says it to no one; then the house goes quiet
      // (if Leah stands facing the window the whole count, June says it from where she is: she never pops in view)
      if (round === 1 && (this.juneAway === 1 || this.countT > 4.6) && this.countT > 2.0 && !this.tallSaid) {
        this.tallSaid = true;
        this.dinTarget = 0.45;
        // cut short (stopped by a cutscene or a QUIT) it ends the round all the same: never stranded
        void ctx.dialogue.play('1_4_june_tall_man').then(() => {
          if (!this.alive) return;
          this.hushUntil = this.t + 2.6;
          this.dinTarget = 0.12;
        });
      }
      const need = COUNT_SECONDS[round];
      const lineDone = round === 0 || (this.tallSaid && this.hushUntil > 0 && this.t > this.hushUntil);
      if (this.countT >= need && lineDone) {
        if (this.hushUntil > 0) this.dinTarget = 1;
        const s = this.starSpots[round];
        this.star.position.set(...s.pos);
        this.star.rotation.y = THREE.MathUtils.degToRad(s.rotY);
        this.star.visible = true;
        ctx.flags.set('1_4_game', g + 1);
        ctx.objectives.set('1_4_play_seek');
        this.giggle();
      }
      return;
    }
    // seeking: June's screen (and its hiss) brighten the closer Leah is to the star
    const s = this.starSpots[g === 2 ? 0 : 1].pos;
    const dx = s[0] - _eye.x;
    const dz = s[2] - _eye.z;
    const k = clamp01(1 - Math.sqrt(dx * dx + dz * dz) / 5.5);
    const k2 = k * k;
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i] * (0.7 + 2.6 * k2), dt);
    this.screenHiss?.setVolume(0.012 + 0.09 * k2, 0.15);
    if (!this.screenCaptioned && k > 0.3) {
      this.screenCaptioned = true;
      ctx.audio.caption('sfx.1_4.june_screen');
    }
  }

  /**
   * After the tall-man line: June waves at the window until Leah has watched her for
   * JUNE_SEEN_SECONDS, then stops, turns to the room and giggles (a game, nothing more);
   * once Leah has looked away a moment she is back on her spot on the rug.
   */
  private updateJuneAway(dt: number): void {
    const june = this.people.get('june')!;
    const pos = june.obj.position;
    _v.set(pos.x, 0.85, pos.z);
    const seen = this.inView(_v, 0.9, 7);
    if (this.juneAway === 1) {
      this.juneSeenT = seen ? this.juneSeenT + dt : 0;
      if (this.juneSeenT >= JUNE_SEEN_SECONDS) {
        this.juneAway = 2;
        this.juneUnseenT = 0;
        june.look = null;
        june.takes.play(june.base, 0.5);
        june.baseYaw = Math.atan2(_eye.x - pos.x, _eye.z - pos.z);
        this.giggle();
      }
    } else {
      this.juneUnseenT = this.inView(_v, 0.7, 12) ? 0 : this.juneUnseenT + dt;
      if (this.juneUnseenT > 1.0) {
        this.juneAway = 0;
        this.ctx.flags.set('1_4_june_away', false);
        this.juneTo(this.homes.june.pos, this.homes.june.face);
      }
    }
  }

  /** Is a point in front of Leah's eyes (view-cone dot over `dot`) within `range` m? (_eye/_fwd: this frame's camera) */
  private inView(p: THREE.Vector3 | V3, dot: number, range: number): boolean {
    const cam = this.ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const x = (Array.isArray(p) ? p[0] : (p as THREE.Vector3).x) - _eye.x;
    const y = (Array.isArray(p) ? 0.85 : (p as THREE.Vector3).y) - _eye.y;
    const z = (Array.isArray(p) ? p[2] : (p as THREE.Vector3).z) - _eye.z;
    const d = Math.sqrt(x * x + y * y + z * z) || 1;
    return d < range && (x * _fwd.x + y * _fwd.y + z * _fwd.z) / d > dot;
  }

  /** Put June on a mark (her spot on the rug, or the window), her body box with her. */
  private juneTo(at: V3, face: [number, number]): void {
    const june = this.people.get('june');
    if (!june) return;
    june.obj.position.set(at[0], june.baseY, at[2]);
    june.baseYaw = june.yaw = june.obj.rotation.y = Math.atan2(face[0] - at[0], face[1] - at[2]);
    june.look = null;
    if (june.takes.currentName !== june.base) june.takes.play(june.base, 0);
    if (this.juneBox) {
      this.juneBox.min.set(at[0] - 0.17, 0, at[2] - 0.17);
      this.juneBox.max.set(at[0] + 0.17, 1.08, at[2] + 0.17);
    }
  }

  /** What Leah carries: held low in front of her eyes (the plates, the jug). */
  private updateHeld(ctx: GameContext): void {
    const f = ctx.flags;
    const plates = !!f.get('1_4_plates_held');
    const jug = !!f.get('1_4_squash_held');
    const obj = plates ? this.plateStack : jug ? this.jug : null;
    if (!obj) return;
    const show = ctx.state === 'playing' && ctx.activeCamera === ctx.player.camera;
    obj.visible = show;
    if (!show) return;
    const cam = ctx.player.camera;
    cam.updateMatrixWorld();
    obj.position.set(plates ? 0.04 : 0.17, plates ? -0.3 : -0.33, plates ? -0.58 : -0.52).applyMatrix4(cam.matrixWorld);
    obj.rotation.set(0, ctx.player.yaw, 0);
  }

  /** The back step's face fill rides with the cutscene camera (scenes.json 1_4 light step_fill); off when the shot is not a cutscene's. */
  private updateStepFill(ctx: GameContext): void {
    const L = this.lights.lamp;
    const cam = ctx.cutscenes.camera;
    if (ctx.activeCamera !== cam) {
      L.intensity = 0;
      return;
    }
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    // the camera's right (column 0), up (1) and back (2) axes in world space
    // scenes.json 1_4 light step_fill: its offset is camera-relative (right, up, forward)
    const f = (this.stepFill ??= this.lightDef('step_fill'));
    const o = f.offset ?? ZERO3;
    L.position.set(
      e[12] + e[0] * o[0] + e[4] * o[1] - e[8] * o[2],
      e[13] + e[1] * o[0] + e[5] * o[1] - e[9] * o[2],
      e[14] + e[2] * o[0] + e[6] * o[1] - e[10] * o[2],
    );
    L.intensity = f.intensity;
  }

  private updateSteam(): void {
    for (let i = 0; i < this.steam.length; i++) {
      const s = this.steam[i];
      const k = (this.t * 0.32 + s.phase) % 1;
      s.mesh.position.set(this.potTop.x + Math.sin(k * 5 + s.phase * 9) * 0.05, this.potTop.y + 0.08 + k * 0.6, this.potTop.z + 0.04 + k * 0.08);
      s.mesh.scale.setScalar(0.6 + k * 0.9);
      s.mesh.quaternion.copy(this.ctx.activeCamera.quaternion);
      s.mesh.visible = !this.outside;
    }
    this.steamMat.opacity = 0.14;
  }

  private updateAudio(dt: number, ctx: GameContext): void {
    // the din eases toward its target (the tall-man hush pulls it right down, then lets go)
    const rate = this.dinTarget < this.din ? 1.6 : 0.5;
    this.din += Math.sign(this.dinTarget - this.din) * Math.min(Math.abs(this.dinTarget - this.din), rate * dt);
    if (!this.outside) {
      this.kidsLoop?.setVolume(BED.kids * this.din * this.din, 0.1);
      this.kitchenLoop?.setVolume(BED.kitchen * (0.3 + 0.7 * this.din), 0.1);
      this.tvLoop?.setVolume(BED.tv * this.din, 0.1);
      this.clatterLoop?.setVolume(BED.clatter * this.din, 0.1);
    }
    if (!this.outside && this.din > 0.9 && this.t >= this.potNext && ctx.state === 'playing') {
      ctx.audio.play('sfx.1_4.pot', { volume: 0.35, position: this.potTop, refDistance: 1.5, rate: 0.9 + Math.random() * 0.25 });
      this.potNext = this.t + 9 + Math.random() * 10;
    }
    if (this.outside && this.t >= this.sirenNext) {
      this.siren?.stop(0.5);
      this.siren = ctx.audio.play('sfx.siren.distant', { loop: true, volume: 0, rate: 0.82, noCaption: true });
      this.track(this.siren, 0.4);
      this.siren.setVolume(0.022, 3);
      ctx.audio.caption('sfx.siren.distant');
      const s = this.siren;
      void this.wait(7).then((ok) => {
        if (ok) s.setVolume(0, 3);
      });
      this.sirenNext = this.t + 22;
    }
  }

  // =====================================================================
  // People: turn to Leah, talk, sit
  // =====================================================================

  override updateAnimations(dt: number): void {
    // the look bones back to rest, then the takes (they never key the jaw), then BaseScene's
    // idles and lip flap, then the look turns on top
    const flags = this.ctx.flags;
    for (let i = 0; i < this.peopleList.length; i++) {
      const p = this.peopleList[i];
      p.done = !!flags.get(PEOPLE[p.key].hi);
      const cur = p.takes.currentName;
      if (cur === p.base) p.baseClock += dt;
      if (p.talkUntil >= 0 && this.t >= p.talkUntil) {
        p.talkUntil = -1;
        if (!p.sit && (cur === p.talkTake || cur === p.talkTake2)) {
          // back to what they were doing, at the time the talking take has got to: a talking take
          // is its base keyed from t 0 with the hand on top (actingtakes.gesture), so the base
          // take at that time is the same pose with the hand down: a seamless hand-back
          p.baseClock = this.t - p.talkStart;
          p.takes.play(p.base, 0.4, p.baseClock);
        }
        // still talking: another beat after a breath (the other hand next)
        if (p.talking) p.nextBeat = this.t + TALK_GAP[0] + Math.random() * (TALK_GAP[1] - TALK_GAP[0]);
      }
      if (p.talking && p.nextBeat >= 0 && this.t >= p.nextBeat) {
        p.nextBeat = -1;
        this.talkBeat(p);
      }
      // Dana's beat starts on the top of a stir circle (StirTalk at 0 is the stir at a whole circle)
      if (p.beatPending && cur === p.base && (p.baseClock % STIR_CIRCLE) < dt * 1.5) this.startStirTalk(p);
      this.restBones(p);
      p.takes.update(dt);
    }
    if (this.leahBody) {
      this.restBones(this.leahBody);
      this.leahBody.takes.update(dt);
    }
    super.updateAnimations(dt);
    const ctx = this.ctx;
    const firstPerson = ctx.activeCamera === ctx.player.camera && ctx.state === 'playing';
    ctx.player.camera.getWorldPosition(_eye);
    if (this.partner) {
      const pp = this.partner.obj.position;
      const dx = pp.x - _eye.x;
      const dz = pp.z - _eye.z;
      if (dx * dx + dz * dz > PARTNER_LEAVE * PARTNER_LEAVE) this.partner = null;
    }
    for (let i = 0; i < this.peopleList.length; i++) this.animatePerson(this.peopleList[i], dt, firstPerson);
    if (this.leahBody?.sit && this.leahBody.obj.visible) this.animatePerson(this.leahBody, dt, false);
  }

  private restBones(p: Person): void {
    for (let i = 0; i < p.rest.length; i++) p.rest[i].bone.quaternion.copy(p.rest[i].q);
  }

  private animatePerson(p: Person, dt: number, firstPerson: boolean): void {
    const obj = p.obj;
    if (!obj.visible) return;
    const pos = obj.position;
    // who they look at: Leah's eyes (in play, when she is near), or their look point
    let tx = _eye.x;
    let ty = _eye.y;
    let tz = _eye.z;
    const sx = _eye.x - pos.x;
    const sz = _eye.z - pos.z;
    const leahDist = Math.sqrt(sx * sx + sz * sz);
    const isLeah = p === this.leahBody;
    if (p.sit && !isLeah) {
      // on the step Peter looks out over the yards, or at Leah when he speaks to her
      const lb = this.leahBody!.obj.position;
      const at = p.talking || this.t - this.nudgeAt < 3;
      tx = at ? lb.x : pos.x - 0.2;
      ty = at ? 0.78 : 1.0;
      tz = at ? lb.z : pos.z - 5;
    } else if (isLeah) {
      // Leah on the step: at Peter while he talks to her, out over the yards otherwise
      const pe = this.people.get('peter')!.obj.position;
      const at = this.speaker === this.people.get('peter') && this.speaker.talking;
      tx = at ? pe.x : pos.x + 0.3;
      ty = at ? 0.8 : 0.9;
      tz = at ? pe.z : pos.z - 5;
    }
    // turned to Leah: talking, her partner in a conversation, an out-of-turn hello, or she has come up to them
    const reach = ENGAGE_R[p.key] + (p.engaged ? ENGAGE_HYST : 0);
    const free = firstPerson && !isLeah && !p.sit && !p.look;
    const ackT = this.t - p.ackAt;
    const acking = !isLeah && ackT < ACK.total;
    p.engaged = free && (p.talking || p === this.partner || acking || leahDist < reach);
    p.engageT = p.engaged ? p.engageT + dt : 0;
    const sp = this.speaker;
    // someone else talking draws the eyes, even of the one Leah is talking with (Milo turns to
    // Dana's answer from the kitchen, then everyone to Peter's), not of someone mid-hello
    const other = !p.talking && !acking && !p.sit && !p.look && sp !== null && sp !== p && sp.talking && sp.obj.visible;
    let glancing = false;
    if (PEOPLE[p.key].glance && free && !p.engaged && !isLeah) {
      // Dana's glances over her shoulder while Leah is about, now and then
      if (leahDist < GLANCE.range && this.t >= p.glanceNext) {
        p.glanceUntil = this.t + GLANCE.hold;
        p.glanceNext = this.t + GLANCE.hold + GLANCE.every + Math.random() * GLANCE.jitter;
      }
      glancing = p.glanceUntil > this.t;
    }
    if (other) {
      // someone else is talking: look round at them (if they are in the room with you)
      const ox = sp.obj.position.x - pos.x;
      const oz = sp.obj.position.z - pos.z;
      if (ox * ox + oz * oz < 30) {
        tx = sp.obj.position.x;
        ty = HEAD_H[sp.key];
        tz = sp.obj.position.z;
      }
    } else if (!p.engaged && !glancing && !p.sit && !p.look && p.gaze) {
      // nobody needs them: what they were watching (Milo: the TV)
      tx = p.gaze.x;
      ty = p.gaze.y;
      tz = p.gaze.z;
    }
    if (p.look) {
      tx = p.look.x;
      ty = p.look.y;
      tz = p.look.z;
    } else if (acking && p.ackHasPoint && ackT > ACK.pointAt && ackT < ACK.pointAt + ACK.pointFor) {
      // the hello's pointer: a look over at whoever Leah should see first, then back to her
      tx = p.ackPoint.x;
      ty = p.ackPoint.y;
      tz = p.ackPoint.z;
    }
    const dx = tx - pos.x;
    const dz = tz - pos.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const toYaw = Math.atan2(dx, dz);
    // attention: how far the head goes to its target
    const want = p.sit || p.look || p.engaged ? 1 : other ? 0.75 : glancing ? 0.85 : p.gaze && !isLeah ? 0.8 : 0;
    p.attention += (want - p.attention) * Math.min(1, dt * 3);
    if (!p.sit) {
      // the body: its mark's facing, or (once the head has led for BODY_LAG s) round to Leah on a
      // damped spring, so the turn has weight and settles instead of snapping
      let bodyWant = p.baseYaw;
      if ((p.engaged && p.engageT > BODY_LAG) || p.look) {
        // (an out-of-turn hello's pointer turns the head to the next person; the body stays with Leah)
        // (a listener's head goes to whoever is speaking; the body stays with Leah)
        const bodyTo = (acking || other) && !p.look ? Math.atan2(_eye.x - pos.x, _eye.z - pos.z) : toYaw;
        let rel = wrapAngle(bodyTo - p.baseYaw);
        // someone right behind: keep turning the way they started (no flip across the back)
        if (Math.abs(rel) > 2.75) rel = Math.abs(rel) * p.turnSign;
        else p.turnSign = rel >= 0 ? 1 : -1;
        // someone whose line is done only half-turns: their head finds her, their body stays at their task
        const keep = p.done && !p.talking && p !== this.partner && !acking ? DONE_TURN : 1;
        bodyWant = p.baseYaw + rel * (p.look ? Math.max(p.turn, 0.6) : p.turn * keep);
      }
      const err = wrapAngle(bodyWant - p.yaw);
      const k = BODY_SPRING.k;
      p.yawVel += (k * err - 2 * Math.sqrt(k) * BODY_SPRING.damp * p.yawVel) * dt;
      p.yawVel = THREE.MathUtils.clamp(p.yawVel, -BODY_SPRING.maxVel, BODY_SPRING.maxVel);
      p.yaw += p.yawVel * dt;
      obj.rotation.y = p.yaw;
    }
    const headRel = wrapAngle(toYaw - p.yaw);
    const yawT = THREE.MathUtils.clamp(headRel, -HEAD_REACH, HEAD_REACH) * p.attention;
    const headH = p.sit ? 0.85 : HEAD_H[p.key] - 0.07;
    const pitchT = THREE.MathUtils.clamp(Math.atan2(ty - headH, Math.max(0.3, dist)), -0.5, 0.6) * p.attention;
    p.headYaw += (yawT - p.headYaw) * Math.min(1, dt * HEAD_RATE);
    p.headPitch += (pitchT - p.headPitch) * Math.min(1, dt * HEAD_RATE);
    // the weight of a turn: they dip a little onto the turning foot
    const dip = p.sit ? 0 : 0.012 * Math.min(1, Math.abs(p.yawVel) / 2);
    if (p.key === 'june' && !isLeah) {
      // a little hop when June wins a round
      const h = this.t - this.hopAt;
      obj.position.y = p.baseY - dip + (h >= 0 && h < 0.9 ? Math.abs(Math.sin(h * Math.PI * 3.3)) * 0.05 * (1 - h / 0.9) : 0);
    } else if (!p.sit) obj.position.y = p.baseY - dip;
    obj.updateMatrixWorld(true);
    if (p.sit) this.applySit(p);
    // talking: the emphasis eases in with the line and out after it (TALK_EMPH)
    const envT = p.talking ? 1 : 0;
    p.talkEnv += Math.sign(envT - p.talkEnv) * Math.min(Math.abs(envT - p.talkEnv), TALK_EMPH.rate * dt);
    let nod = 0;
    let tilt = 0;
    if (p.talkEnv > 0) {
      const s = p.seed;
      const e = p.talkEnv * p.talkEnv * (3 - 2 * p.talkEnv);
      nod = TALK_EMPH.nod * e * (0.6 * Math.sin(this.t * 5.6 + s) + 0.4 * Math.sin(this.t * 10.7 + 2 * s));
      tilt = TALK_EMPH.tilt * e * Math.sin(this.t * 2.1 + 3 * s);
      // the chest a little forward, toward whoever they talk to
      if (p.spine) {
        const l = TALK_EMPH.lean * e;
        rotateBoneWorld(p.spine, _v.set(Math.cos(p.yaw) * l, 0, -Math.sin(p.yaw) * l));
      }
    }
    // an out-of-turn hello's nod: down and back up over ACK.nod s
    if (acking && ackT < ACK.nod) nod -= 0.2 * Math.sin((ackT / ACK.nod) * Math.PI);
    // the turn: 40 % in the neck, the rest in the head; the pitch (and any nod) in the head
    if (p.neck) rotateBoneWorld(p.neck, _v.copy(_up).multiplyScalar(p.headYaw * 0.4));
    if (p.head) {
      rotateBoneWorld(p.head, _v.copy(_up).multiplyScalar(p.headYaw * 0.6));
      const a = p.yaw + p.headYaw;
      const pitch = -p.headPitch - nod;
      rotateBoneWorld(p.head, _v.set(Math.cos(a) * pitch, 0, -Math.sin(a) * pitch));
      if (tilt) rotateBoneWorld(p.head, _v.set(Math.sin(a) * tilt, 0, Math.cos(a) * tilt));
    }
  }

  /** On the step (the SitStep take sets the pose): the hips at the tread, and Peter's nudge. */
  private applySit(p: Person): void {
    const obj = p.obj;
    obj.position.y = p.baseY;
    const n = this.t - this.nudgeAt;
    if (p !== this.leahBody && n >= 0 && n < 1.4 && p.spine01) {
      // he leans into her shoulder and back: a roll toward Leah's side (his right, facing the yard)
      _v2.set(0, 0, 1).applyQuaternion(obj.getWorldQuaternion(_qw)).normalize();
      rotateBoneWorld(p.spine01, _v2.multiplyScalar(-0.22 * Math.sin((n / 1.4) * Math.PI)));
    }
  }

  exit(ctx: GameContext): void {
    this.kitchenLoop = this.kidsLoop = this.clatterLoop = this.tvLoop = this.screenHiss = this.wind = this.siren = null;
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i]);
    for (let i = 0; i < this.peopleList.length; i++) this.peopleList[i].talking = false;
    this.speaker = null;
  }

  dispose(): void {
    super.dispose();
    for (let i = 0; i < this.peopleList.length; i++) this.peopleList[i].takes.dispose();
    this.leahBody?.takes.dispose();
  }
}
