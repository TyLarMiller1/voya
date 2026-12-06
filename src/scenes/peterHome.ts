import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { Vec3Tuple } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { BoxCollider } from '../core/Collision';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial } from '../assets/placeholderModels';
import { Takes } from './flat/cast';
import { bakeCharacterLight, type CharacterLightRig } from './shared/characterLight';

/**
 * Scene 1.4 "Sunday Dinner": Peter's home, day (script.md 1.4; returns in 2.1).
 *
 * The set is the SM_PH_ kit (art/props/build_peter_home.py): level pieces in room
 * space placed at the origin, props by placeProp (static, batched per atlas, prelit
 * here by EMITTERS) or addModel (things that move: doors, plates, the jug, the star).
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
 *  2. Talk to June, Milo, Dana, Peter in script order (interactables gated by flags;
 *     each runs its sequence). Each turns to face Leah while she is near, the others
 *     look round at whoever is speaking, and the speaker talks with a lip flap
 *     (modelAnimation.talk) and a talking beat (their authored A_<Name>_Talk take)
 *     between dialogue:line and lineEnd. Dana never leaves the pan (A_Dana_Stir).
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
 *  4. Help Dana: plates from the counter to the table, then the squash from the fridge:
 *     opening the fridge plays `1_4_fridge`, a push-in on the door: Peter's HALCYON
 *     DEPOT 9 badge on its lanyard, the night rota (flag `1_4_badge_seen`, a clue for
 *     Act 2). Meanwhile Peter steps out the back.
 *  5. The back door: fade, `1_4_back_step` ("Later."): Peter and Leah sit on the back
 *     step (A_Peter_SitStep, A_Leah_SitStep), both in their suits, his screen bright and
 *     hers turned down low; their talk word for word, DANA (O.S.) "I heard that!", a
 *     crane off over the yards, fade. Then the next scene in scenes.json order.
 *  The badge on the fridge is examinable on its own (`1_4_badge` interactable: the
 *  `1_4_badge` close look, flag `1_4_badge_seen`).
 *
 * Unreal: the kit's FBX + this placement list make the level; EMITTERS are baked
 * vertex light (lightmap); the four lights are the real ones. The people play their
 * authored takes (SK_*.fbx AnimStacks: Idle, Talk, Stir, Wave, SitStep: an Anim
 * Blueprint state per take, or Sequencer animation tracks in the cutscenes); the head
 * turns toward Leah or the speaker are additive (a Control Rig look-at).
 */

type V3 = Vec3Tuple;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

interface Emitter {
  p: V3;
  radius: number;
  col: V3;
  wrap: number;
  dir?: V3;
  pow?: number;
}

/** Fake light baked into the placed props' vertices (BaseScene.prelight). */
const EMITTERS: Emitter[] = [
  // daylight through the living-room window (west): a cool grey wash over the sofa side
  { p: [-3.55, 1.5, -0.4], radius: 5.2, col: [0.3, 0.34, 0.38], wrap: 0.35, dir: [1, 0, 0], pow: 1.4 },
  // through the kitchen window over the sink (north)
  { p: [2.0, 1.55, -2.85], radius: 3.6, col: [0.28, 0.31, 0.34], wrap: 0.3, dir: [0, 0, 1], pow: 1.4 },
  // the front window's net curtain (south): dimmer, the street side
  { p: [-2.05, 1.45, 3.05], radius: 3.4, col: [0.2, 0.22, 0.25], wrap: 0.3, dir: [0, 0, -1], pow: 1.5 },
  // the drum shade over the table: a warm pool on the cloth, the chairs, the floor
  { p: [1.55, 1.85, 0.35], radius: 3.3, col: [0.62, 0.38, 0.17], wrap: 0.2, pow: 1.5 },
  // ...and its up-light on the ceiling through the open top
  { p: [1.55, 1.95, 0.35], radius: 1.3, col: [0.6, 0.36, 0.14], wrap: 0, dir: [0, 1, 0], pow: 1.4 },
  // the standard lamp by the sofa
  { p: [-3.4, 1.45, 0.78], radius: 2.8, col: [0.66, 0.38, 0.15], wrap: 0.25, pow: 1.5 },
  // the kitchen shade
  { p: [2.55, 1.95, -1.85], radius: 3.0, col: [0.5, 0.33, 0.16], wrap: 0.2, pow: 1.5 },
  // the TV's teal spill on the rug, the cabinet and the wall round it
  { p: [-2.47, 0.82, -2.35], radius: 2.4, col: [0.1, 0.3, 0.28], wrap: 0.3, dir: [0, 0, 1], pow: 1.3 },
];

/** The scene's four real lights, interior and back-step settings. */
const LIGHTS = {
  window: { pos: [-3.1, 1.75, -0.4] as V3, color: '#a6b2ba', power: 9, reach: 6.5 },
  table: { pos: [1.55, 1.7, 0.35] as V3, color: '#ffb072', power: 8, reach: 4.6 },
  kitchen: { pos: [2.9, 1.85, -1.75] as V3, color: '#ffc488', power: 6, reach: 4 },
  lamp: { pos: [-3.3, 1.42, 0.78] as V3, color: '#ff9a54', power: 5, reach: 3.6 },
};

/**
 * The family: marks, facing, how far the body turns to Leah, and their takes (base: what
 * they do when nobody talks to them; talk: the beat played on each of their lines).
 * Staged so the family reads as a family from the front door (ART r2 #5): June on the
 * rug facing the room (the doorway), Milo half-turned from the TV (his body open to the
 * room, his eyes on the set: `gaze`), Peter a step from the door, turned to Dana in the
 * kitchen (he turns to meet Leah as she comes in), Dana at the cooker's front right (the
 * kit's SM_PH_Kitchen) glancing over her shoulder now and then (`glance`): the pan needs
 * her, so her body turns only a little (`turn`).
 */
const PEOPLE = {
  june: { id: 'model.june', pos: [-2.15, 0, -0.3] as V3, face: [2.62, 2.5] as [number, number], turn: 1, seed: 0.0, base: 'A_June_Idle', talk: 'A_June_Talk', gaze: null, glance: false },
  milo: { id: 'model.milo', pos: [-1.45, 0, -1.7] as V3, face: [-0.95, -2.57] as [number, number], turn: 1, seed: 1.7, base: 'A_Milo_Idle', talk: 'A_Milo_Talk', gaze: [-2.47, 0.82, -2.5] as V3, glance: false },
  dana: { id: 'model.dana', pos: [3.47, 0, -2.14] as V3, face: [3.47, -3.0] as [number, number], turn: 0.32, seed: 3.1, base: 'A_Dana_Stir', talk: '', gaze: null, glance: true },
  peter: { id: 'model.peter', pos: [2.2, 0, 1.25] as V3, face: [3.3, -1.9] as [number, number], turn: 1, seed: 4.6, base: 'A_Peter_Idle', talk: 'A_Peter_Talk', gaze: null, glance: false },
} as const;
type PersonId = keyof typeof PEOPLE;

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

/** The tall-man beat: June at the living-room window, her back to the room (facing the glass). */
const JUNE_WINDOW = { pos: [-3.36, 0, -0.42] as V3, face: [-3.8, -0.42] as [number, number] };
/** The line June says at the window (dialogue.json; nobody looks round at it). */
const TALL_MAN_LINE = '1_4_060_june';
/** Seconds Leah must watch June waving before she stops, turns and giggles. */
const JUNE_SEEN_SECONDS = 1.6;
/** The back step: where each sits (hips over the tread, 0.24 m back from its edge; facing the yard). */
const STEP_MARKS = { leah: [0.02, -3.5] as [number, number], peter: [0.68, -3.5] as [number, number] };
/** The front door's hinge (east jamb) and its open angle at the start of the opening's door shot. */
const FRONT_HINGE: V3 = [3.05, 0, 3.26];
const FRONT_OPEN = -1.5;
/** The kitchen's lino in the floor (room frame): hard underfoot. */
const LINO = { x0: 0.4, x1: 3.8, z0: -3.0, z1: -1.2 };
/**
 * The back step's face fill (ART r2 #4): the scene's fourth light (the standard lamp, off
 * outside) rides beside the cutscene camera, a little right of and above the lens and
 * just in front of it, so whichever face a shot is on catches the grey sky's bounce off the
 * yard (cool, soft) against the warm doorway behind them. Unreal: a point light attached to
 * the CineCamera in the back-step Level Sequence.
 */
const STEP_FILL = { color: '#b8c0c4', intensity: 2.1, distance: 3.2, right: 0.32, up: 0.2, fwd: 0.3 };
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

/** Where June sticks her star, round 1 (on the TV cabinet's door) and round 2 (the hall door). */
const STAR_SPOTS: { pos: V3; rotY: number }[] = [
  { pos: [-2.62, 0.285, -2.535], rotY: 0 },
  { pos: [3.76, 0.575, 1.7], rotY: -90 },
];
/** Seconds of counting with her back to June per round. */
const COUNT_SECONDS = [3.2, 7.4];
/** The table's five places (plates) and the jug's spot. */
const TABLE: V3 = [1.55, 0, 0.35];
const PLACES: [number, number][] = [[-0.5, 0.3], [0.0, 0.3], [0.5, 0.3], [-0.5, -0.3], [0.5, -0.3]];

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
  /** Scene time the talking beat hands back to the base take (-1: not playing). */
  talkUntil: number;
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

/** Rotate a bone by `angle` about a WORLD axis, on top of what the mixer set (allocation-free). */
function rotateBoneWorld(bone: THREE.Object3D, axisWorld: THREE.Vector3, angle: number): void {
  if (!angle) return;
  bone.getWorldQuaternion(_qw);
  _axis.copy(axisWorld).applyQuaternion(_qw.invert()).normalize();
  bone.quaternion.multiply(_q.setFromAxisAngle(_axis, angle));
  bone.updateMatrixWorld(true);
}

export default class PeterHome extends BaseScene {
  readonly assets = [
    'model.peterhome.shell', 'model.peterhome.kitchen', 'model.peterhome.yard', 'model.peterhome.city', 'model.peterhome.kids_corner',
    'model.peterhome.rug', 'model.peterhome.fridge', 'model.peterhome.badge', 'model.peterhome.dining_table', 'model.peterhome.dining_chair',
    'model.peterhome.sofa', 'model.peterhome.armchair', 'model.peterhome.tv_cabinet', 'model.peterhome.coat_rack', 'model.peterhome.pendant_shade',
    'model.peterhome.floor_lamp', 'model.peterhome.window', 'model.peterhome.door_front', 'model.peterhome.door_back', 'model.peterhome.door_inner',
    'model.peterhome.plate_stack', 'model.peterhome.plate', 'model.peterhome.squash_jug', 'model.peterhome.star',
    'model.peter', 'model.dana', 'model.milo', 'model.june', 'model.leah',
    'amb.1_4.kitchen', 'amb.1_4.simmer', 'amb.1_4.kids', 'amb.1_4.clatter', 'amb.1_4.tv', 'amb.1_4.street', 'amb.1_4.fridge_hum', 'amb.1_4.wind',
    'sfx.1_4.pot', 'sfx.1_4.patter', 'sfx.1_4.clap', 'sfx.1_4.giggle', 'sfx.1_4.june_screen', 'sfx.1_4.plates', 'sfx.1_4.fridge', 'sfx.1_4.door',
    'sfx.siren.distant', 'sfx.voice.murmur', 'sfx.footstep.wood', 'sfx.footstep.concrete',
  ];

  private ownMaterials: THREE.Material[] = [];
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
  private lights: Record<keyof typeof LIGHTS, THREE.PointLight> = {} as Record<keyof typeof LIGHTS, THREE.PointLight>;
  private tvMat!: THREE.MeshLambertMaterial;
  private skyMat!: THREE.MeshLambertMaterial;
  private bulbMat!: THREE.MeshLambertMaterial;
  private shadeMat!: THREE.MeshLambertMaterial;
  private steamMat!: THREE.MeshLambertMaterial;
  private steam: { mesh: THREE.Mesh; phase: number }[] = [];
  private readonly potTop = new THREE.Vector3(3.34, 1.16, -2.82);
  private backDoor!: THREE.Group;
  private frontDoor!: THREE.Group;
  /** The front door's swing in the opening: angle now, target, rate (rad/s). */
  private frontAngle = 0;
  private frontTarget = 0;
  private plateStack!: THREE.Object3D;
  private plates: THREE.Object3D[] = [];
  private jug!: THREE.Object3D;
  private star!: THREE.Object3D;
  private juneScreens: THREE.MeshLambertMaterial[] = [];
  private juneScreenBase: number[] = [];
  private offs: (() => void)[] = [];
  private loops: AudioHandle[] = [];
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
    const own = <T extends THREE.Material>(m: T): T => {
      this.ownMaterials.push(m);
      return m;
    };
    this.skyMat = own(createPS1Material({ color: '#000000', emissive: '#b8c0c4' }));
    this.bulbMat = own(createPS1Material({ color: '#000000', emissive: '#ffd8a0', noSnap: true }));
    this.shadeMat = own(createPS1Material({ color: '#000000', emissive: '#f0b070', noSnap: true }));
    this.tvMat = own(createPS1Material({ color: '#000000', emissive: '#ffffff' }));

    // ---- level kit (room space) ----
    // the house's boards are wood underfoot (footsteps); the yard and its step are concrete
    this.placeProp('model.peterhome.shell', [0, 0, 0], { surface: 'wood' });
    // ...except the kitchen's lino (the kit's cream and terracotta check east of x 0.4, north of
    // z -1.2: build_peter_home.py KITCHEN_X / KITCHEN_Z): a hard floor, no boards. A collider the
    // size of the lino, 1 mm over the boards' top so groundAt picks it there (concrete: there is
    // no tile footstep set; lino on a slab sounds like it)
    this.collision.addBox({ min: new THREE.Vector3(LINO.x0, -0.05, LINO.z0), max: new THREE.Vector3(LINO.x1, 0.001, LINO.z1), surface: 'concrete', name: 'floor_lino' });
    for (const id of ['kitchen', 'yard', 'city', 'kids_corner']) this.placeProp(`model.peterhome.${id}`, [0, 0, 0]);
    // ---- the living room ----
    this.placeProp('model.peterhome.rug', [-2.3, 0, -0.95], { collide: false });
    this.placeProp('model.peterhome.tv_cabinet', [-2.4, 0, -2.76], { emitMaterial: this.tvMat });
    this.placeProp('model.peterhome.sofa', [-2.3, 0, 1.08], { rotY: 180 });
    this.placeProp('model.peterhome.armchair', [-0.55, 0, -0.55], { rotY: 125 });
    this.placeProp('model.peterhome.floor_lamp', [-3.42, 0, 0.78], { emitMaterial: this.shadeMat });
    this.placeProp('model.peterhome.window', [-3.8, 0.9, -0.4], { rotY: 90, scale: [1.636, 1, 1], emitMaterial: this.skyMat, collide: false });
    this.placeProp('model.peterhome.window', [-2.05, 0.9, 3.2], { rotY: 180, scale: [1.364, 1, 1], emitMaterial: this.skyMat, collide: false });
    this.placeProp('model.peterhome.window', [2.0, 1.0, -3.0], { scale: [1, 0.917, 1], emitMaterial: this.skyMat, collide: false });
    // ---- dining ----
    this.placeProp('model.peterhome.dining_table', TABLE);
    // (the fifth chair is Peter's, at the head of the table, pushed back where he got up to meet her)
    for (const [x, z, r] of [[1.05, -0.15, 0], [1.6, -0.17, 4], [2.1, -0.14, -3], [1.05, 0.88, 186], [2.72, 0.42, -104]] as const)
      this.placeProp('model.peterhome.dining_chair', [x, 0, z], { rotY: r });
    // ---- kitchen ----
    this.placeProp('model.peterhome.fridge', [3.49, 0, -1.5], { rotY: -90 });
    this.placeProp('model.peterhome.badge', [3.174, 0.99, -1.43], { rotY: -90, collide: false });
    // ---- hall ----
    this.placeProp('model.peterhome.coat_rack', [3.8, 0, 2.45], { rotY: -90 });
    // ---- lights' fixtures ----
    const table = this.placeProp('model.peterhome.pendant_shade', [TABLE[0], 2.5, TABLE[2]], { emitMaterial: this.bulbMat, collide: false });
    const kit = this.placeProp('model.peterhome.pendant_shade', [2.55, 2.5, -1.85], { emitMaterial: this.bulbMat, collide: false });
    void table;
    void kit;

    // ---- things that move ----
    // the front door on its hinge (east jamb): the opening swings it shut behind Leah
    this.frontDoor = new THREE.Group();
    this.frontDoor.position.set(...FRONT_HINGE);
    const fd = ctx.assets.getModel('model.peterhome.door_front');
    fd.position.set(-0.425, 0, 0);
    fd.rotation.y = Math.PI;
    this.frontDoor.add(fd);
    this.scene.add(this.frontDoor);
    this.collision.addBox({ min: new THREE.Vector3(2.2, 0, 3.22), max: new THREE.Vector3(3.05, 2.02, 3.3), name: 'door_front' });
    this.dressModel(fd);
    this.dressModel(this.addModel('model.peterhome.door_inner', [3.86, 0, 1.425], -90, { collide: true }));
    this.backDoor = new THREE.Group();
    this.backDoor.position.set(-0.15, 0, -3.06); // the hinge, on the west jamb
    const bd = ctx.assets.getModel('model.peterhome.door_back');
    bd.position.set(0.425, 0, 0);
    this.backDoor.add(bd);
    this.scene.add(this.backDoor);
    this.collision.addBox({ min: new THREE.Vector3(-0.15, 0, -3.1), max: new THREE.Vector3(0.7, 2.02, -3.02), name: 'door_back' });
    this.dressModel(bd);
    this.plateStack = this.addModel('model.peterhome.plate_stack', [1.55, 0.9, -2.6], 0);
    for (const [x, z] of PLACES) {
      const p = this.addModel('model.peterhome.plate', [TABLE[0] + x, 0.742, TABLE[2] + z - 0.02 * Math.sign(z)], 0);
      p.visible = false;
      this.plates.push(p);
    }
    this.jug = this.addModel('model.peterhome.squash_jug', [TABLE[0] - 0.1, 0.742, TABLE[2] + 0.02], 0);
    this.jug.visible = false;
    this.star = this.addModel('model.peterhome.star', STAR_SPOTS[0].pos, STAR_SPOTS[0].rotY);
    this.star.visible = false;
    for (const o of [this.plateStack, ...this.plates, this.jug, this.star]) this.dressModel(o);

    this.buildPeople(ctx);
    this.buildLights();
    this.buildSteam();
    this.flushProps();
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

  private buildPeople(ctx: GameContext): void {
    for (const key of Object.keys(PEOPLE) as PersonId[]) {
      const d = PEOPLE[key];
      const obj = this.addModel(d.id, d.pos, 0);
      const yaw = Math.atan2(d.face[0] - d.pos[0], d.face[1] - d.pos[2]);
      obj.rotation.y = yaw;
      const p = this.makePerson(key, obj, yaw, d.turn, d.seed, d.base, d.talk);
      this.people.set(key, p);
      this.peopleList.push(p);
      // a person is solid: a box round their feet and body, matching the model
      const r = key === 'june' ? 0.17 : key === 'milo' ? 0.19 : 0.23;
      const h = key === 'june' ? 1.08 : key === 'milo' ? 1.28 : 1.7;
      const box = this.collision.addBox({ min: new THREE.Vector3(d.pos[0] - r, 0, d.pos[2] - r), max: new THREE.Vector3(d.pos[0] + r, h, d.pos[2] + r), name: `person_${key}` });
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
    for (const n of ['neck_01', 'head', 'spine_01']) {
      const b = obj.getObjectByName(n);
      if (b) rest.push({ bone: b, q: b.quaternion.clone() });
    }
    const takes = new Takes(obj);
    takes.play(base, 0, seed * 1.3);
    const clips = (obj.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const talkClip = talkTake ? clips.find((c) => c.name === talkTake) : undefined;
    const g = PEOPLE[key].gaze;
    return {
      key, obj, yaw, baseYaw: yaw, turn, seed,
      head: obj.getObjectByName('head') ?? null,
      neck: obj.getObjectByName('neck_01') ?? null,
      spine: obj.getObjectByName('spine_02') ?? null,
      headYaw: 0, headPitch: 0, talking: false, look: null, attention: 0, sit: false, baseY: obj.position.y,
      spine01: obj.getObjectByName('spine_01') ?? null,
      takes, base, talkTake: talkClip ? talkTake : '', talkSecs: talkClip?.duration ?? 0, talkUntil: -1,
      yawVel: 0, engageT: 0, engaged: false, turnSign: 1,
      gaze: g ? new THREE.Vector3(g[0], g[1], g[2]) : null,
      glanceNext: 3 + seed, glanceUntil: -1,
      rest,
    };
  }

  private buildLights(): void {
    for (const k of Object.keys(LIGHTS) as (keyof typeof LIGHTS)[]) {
      const L = LIGHTS[k];
      this.lights[k] = this.addPointLight(L.pos, L.color, L.power, L.reach);
    }
  }

  /** Steam off the stew pot: a few dithered glow cards rising and thinning out. */
  private buildSteam(): void {
    this.steamMat = createGlowMaterial('#d8d2c8', 0.16, false);
    this.ownMaterials.push(this.steamMat);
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
    for (const E of EMITTERS) {
      const dx = E.p[0] - x;
      const dy = E.p[1] - y;
      const dz = E.p[2] - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= E.radius) continue;
      const inv = d < 1e-3 ? 0 : 1 / d;
      const lam = d < 1e-3 ? 1 : (dx * nx + dy * ny + dz * nz) * inv;
      const facing = Math.max(0, (lam + E.wrap) / (1 + E.wrap));
      if (facing <= 0) continue;
      let front = 1;
      if (E.dir) front = clamp01((-(dx * E.dir[0] + dy * E.dir[1] + dz * E.dir[2]) * inv + 0.15) / 0.5);
      const w = Math.pow(1 - d / E.radius, E.pow ?? 2) * facing * front;
      out.x += E.col[0] * w * 0.7;
      out.y += E.col[1] * w * 0.7;
      out.z += E.col[2] * w * 0.7;
    }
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
    this.juneTo(PEOPLE.june.pos, PEOPLE.june.face);
    this.partner = null;
    for (const p of this.peopleList) {
      p.yawVel = p.engageT = 0;
      p.engaged = false;
      p.glanceUntil = -1;
    }
    this.frontAngle = this.frontTarget = 0;
    this.frontDoor.rotation.y = 0;
    ctx.renderer.desaturate = 0.12;
    ctx.renderer.vignette = 1.1;
    this.applyFlags();

    const a = ctx.audio;
    a.setReverb('small');
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    this.kitchenLoop = a.play('amb.1_4.kitchen', { loop: true, volume: BED.kitchen, position: P(3.3, 1.0, -2.75), refDistance: 1.6, noCaption: true, occlusion: true, offset: Math.random() * 5 });
    const simmer = a.play('amb.1_4.simmer', { loop: true, volume: BED.simmer, position: P(3.34, 1.0, -2.8), refDistance: 1.2, noCaption: true, occlusion: true });
    this.kidsLoop = a.play('amb.1_4.kids', { loop: true, volume: BED.kids, position: P(-2.1, 0.8, -0.6), refDistance: 2.2, noCaption: true, occlusion: true, offset: Math.random() * 12 });
    this.clatterLoop = a.play('amb.1_4.clatter', { loop: true, volume: BED.clatter, position: P(2.6, 0.9, -1.4), refDistance: 2.0, noCaption: true, occlusion: true, offset: Math.random() * 10 });
    this.tvLoop = a.play('amb.1_4.tv', { loop: true, volume: BED.tv, position: P(-2.47, 0.8, -2.5), refDistance: 1.5, noCaption: true, occlusion: true, offset: Math.random() * 6 });
    const street = a.play('amb.1_4.street', { loop: true, volume: BED.street, position: P(-2.05, 1.4, 3.5), refDistance: 3, noCaption: true });
    const fridge = a.play('amb.1_4.fridge_hum', { loop: true, volume: BED.fridge, position: P(3.4, 0.4, -1.5), refDistance: 0.8, noCaption: true });
    this.screenHiss = a.play('sfx.1_4.june_screen', { loop: true, volume: 0, position: P(PEOPLE.june.pos[0], 0.75, PEOPLE.june.pos[2]), refDistance: 1, noCaption: true });
    this.loops = [this.kitchenLoop, simmer, this.kidsLoop, this.clatterLoop, this.tvLoop, street, fridge, this.screenHiss];
    this.wind = this.siren = null;
    this.potNext = this.t + 7 + Math.random() * 5;

    // cutscene actors: Leah's body (at her eyes for the opening; sat on the step later), Peter
    if (this.leahBody) {
      ctx.cutscenes.registerActor('leah', this.leahBody.obj, {
        atPlayer: true,
        poses: { sit: () => this.sitOnStep(this.leahBody!, STEP_MARKS.leah) },
      });
    }
    const peter = this.people.get('peter')!;
    ctx.cutscenes.registerActor('peter', peter.obj, { poses: { sit: () => this.sitOnStep(peter, STEP_MARKS.peter) } });

    this.offs.push(
      ctx.events.on('dialogue:line', ({ id }) => this.onLine(id, true)),
      ctx.events.on('dialogue:lineEnd', ({ id }) => this.onLine(id, false)),
      // a progression sequence advances the chain whether it played through or was cut short (an
      // examine, a cutscene): a stopped line must never strand the scene (ENG r2 #1). Not on the
      // way out: QUIT TO TITLE stops dialogue from the pause card (state 'paused').
      ctx.events.on('dialogue:sequenceEnd', ({ id, completed }) => {
        if (!this.alive) return;
        if (completed || ctx.state === 'playing' || ctx.state === 'cutscene') this.onSequenceEnd(id);
      }),
      ctx.events.on('custom', ({ event, payload }) => this.onEvent(event, payload)),
      // the conversation partner: whoever's Talk prompt she used, until that talk is over
      ctx.events.on('interact:use', ({ id }) => {
        const who = id.startsWith('1_4_') ? id.slice(4) : '';
        if (who in PEOPLE) this.partner = this.people.get(who as PersonId) ?? null;
      }),
      ctx.events.on('dialogue:sequenceEnd', () => {
        this.partner = null;
      }),
    );
  }

  /** Visible state from the flags (a restore or the end state of a skipped cutscene). */
  private applyFlags(): void {
    const f = this.ctx.flags;
    const held = !!f.get('1_4_plates_held');
    const set = !!f.get('1_4_plates_set');
    this.plateStack.visible = !set;
    for (const p of this.plates) p.visible = set;
    this.jug.visible = !!f.get('1_4_squash_set') || !!f.get('1_4_squash_held');
    if (!held && !f.get('1_4_squash_held')) this.resetHeld();
  }

  private resetHeld(): void {
    this.plateStack.position.set(1.55, 0.9, -2.6);
    this.plateStack.rotation.set(0, 0, 0);
    this.jug.position.set(TABLE[0] - 0.1, 0.742, TABLE[2] + 0.02);
    this.jug.rotation.set(0, 0, 0);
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
    if (!who) return;
    const p = this.people.get(who)!;
    // Dana's line from the back step is off screen (O.S.): nobody in the yard turns to her
    if (id === '1_4_140_dana') return;
    // June's tall-man line is said to no one, and nobody reacts: no one looks round
    if (id === TALL_MAN_LINE) return;
    p.talking = on;
    if (on) {
      this.speaker = p;
      this.talkBeat(p);
    }
  }

  /** A talking beat: the person's A_<Name>_Talk take, cross-faded in, back to their base take at its end. */
  private talkBeat(p: Person): void {
    if (!p.talkTake || p.sit || p.takes.currentName !== p.base) return;
    p.takes.play(p.talkTake, 0.3);
    p.talkUntil = this.t + Math.max(0.5, p.talkSecs - 0.4);
  }

  private onSequenceEnd(id: string): void {
    const o = this.ctx.objectives;
    if (id === '1_4_june_star') o.set('1_4_talk_milo');
    else if (id === '1_4_milo_straps') o.set('1_4_see_dana');
    else if (id === '1_4_dana_free') o.set('1_4_see_peter');
    else if (id === '1_4_peter_free') {
      this.ctx.flags.set('1_4_game', 1);
      this.countT = 0;
      o.set('1_4_play_count');
      this.giggle();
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
        p.look = new THREE.Vector3(2.62, 1.55, 2.5);
        p.baseYaw = Math.atan2(2.62 - p.obj.position.x, 2.5 - p.obj.position.z);
        this.talkBeat(p);
        break;
      }
      case '1_4.front_door':
        // the front door stands open as she steps in and swings shut behind her
        this.frontAngle = FRONT_OPEN;
        this.frontTarget = 0;
        this.frontDoor.rotation.y = FRONT_OPEN;
        break;
      case '1_4.settle': {
        // the opening hands over: everyone back to what they were doing
        for (const p of this.peopleList) {
          p.look = null;
          p.baseYaw = Math.atan2(PEOPLE[p.key].face[0] - p.obj.position.x, PEOPLE[p.key].face[1] - p.obj.position.z);
        }
        this.frontDoor.rotation.y = this.frontAngle = this.frontTarget = 0;
        break;
      }
      case '1_4.star_found':
        this.starFound();
        break;
      case '1_4.carry':
        this.applyFlags();
        if (ctx.flags.get('1_4_plates_held')) ctx.objectives.set('1_4_set_plates');
        else if (ctx.flags.get('1_4_plates_set') && !ctx.flags.get('1_4_squash_held') && !ctx.flags.get('1_4_squash_set')) ctx.objectives.set('1_4_squash');
        break;
      case '1_4.fridge_look': {
        // while the camera is on the fridge door Peter slips out the back: he waits on the step
        const p = this.people.get('peter')!;
        p.obj.position.set(0.55, 0, -3.55);
        p.obj.rotation.y = p.baseYaw = p.yaw = Math.PI;
        p.look = null;
        if (this.peterBox) {
          this.peterBox.min.set(0.33, 0, -3.77);
          this.peterBox.max.set(0.77, 1.7, -3.33);
        }
        break;
      }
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
        p.look = _v2.set(0.28, 1.4, -2.6).clone();
        break;
      }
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
    const L = this.lights;
    L.window.position.set(0.8, 5.5, -9.5);
    L.window.color.set('#a2acb2');
    L.window.intensity = 40;
    L.window.distance = 16;
    L.table.position.set(0.3, 1.55, -2.7);
    L.table.color.set('#ffb06a');
    L.table.intensity = 9;
    L.table.distance = 3.2;
    L.kitchen.position.set(0.4, 0.9, -5.6);
    L.kitchen.color.set('#7c868c');
    L.kitchen.intensity = 6;
    L.kitchen.distance = 4.5;
    this.fillGain.value = FILL_GAIN.step;
    L.lamp.color.set(STEP_FILL.color);
    L.lamp.distance = STEP_FILL.distance;
    L.lamp.intensity = 0;
    const bg = this.scene.background as THREE.Color;
    bg.set('#8e9497');
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set('#8a9094');
    fog.near = 4;
    fog.far = 24;
    this.backDoor.rotation.y = 1.75; // open, swung in against the wall
    ctx.renderer.desaturate = 0.3;
    // the kids stay inside, out of the shot
    for (const k of ['june', 'milo', 'dana'] as PersonId[]) this.people.get(k)!.obj.visible = false;
    // out on the step the adults wear their suits: Peter's on and lit; Leah has hers on (turned down)
    this.peterSuit(true);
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
    this.loops.push(this.wind);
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
    if (this.frontAngle !== this.frontTarget) {
      // the front door swings shut behind her: slow, then the last of it quick onto the latch
      const d = this.frontTarget - this.frontAngle;
      const step = Math.sign(d) * Math.min(Math.abs(d), (0.35 + 1.4 * Math.min(1, Math.abs(FRONT_OPEN - this.frontAngle))) * dt);
      this.frontAngle += step;
      this.frontDoor.rotation.y = this.frontAngle;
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
      const home = PEOPLE.june.pos;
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
        const spot = STAR_SPOTS[round].pos;
        const from = this.patterLeft > 4 ? home : spot;
        const to = this.patterLeft > 4 ? spot : round === 1 ? JUNE_WINDOW.pos : home;
        const k = this.patterLeft > 4 ? (9 - this.patterLeft) / 4 : 1 - (this.patterLeft - 1) / 4;
        const px = from[0] + (to[0] - from[0]) * k;
        const pz = from[2] + (to[2] - from[2]) * k;
        ctx.audio.play('sfx.1_4.patter', { volume: 0.5, position: _v2.set(px, 0.05, pz), refDistance: 1.2, rate: 1.1 + Math.random() * 0.25, noCaption: this.patterLeft !== 9 });
        this.patterLeft--;
        this.patterNext = this.t + (this.patterLeft === 4 ? 1.3 : 0.17 + Math.random() * 0.05);
      }
      // round 2: the patter has carried her to the window; out of Leah's sight she is there, waving
      if (round === 1 && this.juneAway === 0 && this.patterLeft === 0 && this.countT > 0 && !this.inView(JUNE_WINDOW.pos, 0.55, 12)) {
        this.juneTo(JUNE_WINDOW.pos, JUNE_WINDOW.face);
        june.look = _v2.set(JUNE_WINDOW.pos[0] - 1.2, 1.25, JUNE_WINDOW.pos[2]).clone();
        june.talkUntil = -1;
        june.takes.play('A_June_Wave', 0.25);
        this.juneAway = 1;
        this.juneSeenT = this.juneUnseenT = 0;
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
        const s = STAR_SPOTS[round];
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
    const s = STAR_SPOTS[g === 2 ? 0 : 1].pos;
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
        this.juneTo(PEOPLE.june.pos, PEOPLE.june.face);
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

  /** The back step's face fill rides with the cutscene camera (STEP_FILL); off when the shot is not a cutscene's. */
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
    L.position.set(
      e[12] + e[0] * STEP_FILL.right + e[4] * STEP_FILL.up - e[8] * STEP_FILL.fwd,
      e[13] + e[1] * STEP_FILL.right + e[5] * STEP_FILL.up - e[9] * STEP_FILL.fwd,
      e[14] + e[2] * STEP_FILL.right + e[6] * STEP_FILL.up - e[10] * STEP_FILL.fwd,
    );
    L.intensity = STEP_FILL.intensity;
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
      this.loops.push(this.siren);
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
    for (let i = 0; i < this.peopleList.length; i++) {
      const p = this.peopleList[i];
      if (p.talkUntil >= 0 && this.t >= p.talkUntil) {
        p.talkUntil = -1;
        if (!p.sit && p.takes.currentName === p.talkTake) p.takes.play(p.base, 0.4);
      }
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
    // turned to Leah: talking, her partner in a conversation, or she has come up to them
    const reach = ENGAGE_R[p.key] + (p.engaged ? ENGAGE_HYST : 0);
    const free = firstPerson && !isLeah && !p.sit && !p.look;
    p.engaged = free && (p.talking || p === this.partner || leahDist < reach);
    p.engageT = p.engaged ? p.engageT + dt : 0;
    const sp = this.speaker;
    const other = !p.engaged && !p.sit && !p.look && sp !== null && sp !== p && sp.talking && sp.obj.visible;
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
        let rel = wrapAngle(toYaw - p.baseYaw);
        // someone right behind: keep turning the way they started (no flip across the back)
        if (Math.abs(rel) > 2.75) rel = Math.abs(rel) * p.turnSign;
        else p.turnSign = rel >= 0 ? 1 : -1;
        bodyWant = p.baseYaw + rel * (p.look ? Math.max(p.turn, 0.6) : p.turn);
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
    // the turn: 40 % in the neck, the rest in the head; the pitch in the head
    if (p.neck) rotateBoneWorld(p.neck, _up, p.headYaw * 0.4);
    if (p.head) {
      rotateBoneWorld(p.head, _up, p.headYaw * 0.6);
      _v.set(Math.cos(p.yaw + p.headYaw), 0, -Math.sin(p.yaw + p.headYaw));
      rotateBoneWorld(p.head, _v, -p.headPitch);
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
      rotateBoneWorld(p.spine01, _v2, -0.22 * Math.sin((n / 1.4) * Math.PI));
    }
  }

  exit(ctx: GameContext): void {
    for (const off of this.offs) off();
    this.offs = [];
    for (const s of this.loops) s.stop(0.4);
    this.loops = [];
    this.kitchenLoop = this.kidsLoop = this.clatterLoop = this.tvLoop = this.screenHiss = this.wind = this.siren = null;
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i]);
    for (const p of this.peopleList) p.talking = false;
    this.speaker = null;
  }

  dispose(): void {
    super.dispose();
    for (const p of this.peopleList) p.takes.dispose();
    this.leahBody?.takes.dispose();
    for (const m of this.ownMaterials) m.dispose();
    this.ownMaterials = [];
  }
}
