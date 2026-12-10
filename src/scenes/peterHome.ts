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
import { bakeCharacterLight, type CharacterLightRig } from './shared/characterLight';
import { Family, PERSON_IDS, isPerson, readFamily, type Person, type PersonId } from './peterHome/family';
import { KidStaging } from './peterHome/staging';
import { HideAndSeek } from './peterHome/hideAndSeek';
import { FaceExpressions, faceAssetIds, isFaceExpression } from './shared/faceExpressions';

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
 * Behaviour modules (each documented as its Blueprint spec):
 *  - peterHome/family.ts: the family's acting: attention and body turns, talking beats and
 *    emphasis, wordless hellos, the sit on the step, scene-driven eyelids.
 *  - peterHome/hideAndSeek.ts: June's game and the tall-man beat.
 *  - peterHome/staging.ts: the kids mid-action: Milo knelt at his toys (up when Leah comes within
 *    tuning `miloStandRange`, talks to him or has said hello), June's run in the opening.
 * This file builds the set, stages the flow and owns the mix and the light.
 * Design numbers (counts, radii, patience, beats, levels) are scenes.json 1_4 `tuning`, read
 * once here (TUNE_DEFAULTS are the fallbacks the rows were written from).
 *
 * Flow (all lines, objectives and interactables in src/data; this file stages them):
 *  1. `1_4_opening` (cutscenes.json): over black the card "Sunday Dinner" (script.md 1.4
 *     heading); then the house, loud and warm: Dana at the cooker
 *     stirring, glancing back at the door; the wide from the living room's north-west corner
 *     Milo knelt in the foreground, June running across the rug from mark
 *     `june_run_from` to her spot (`1_4.run`, tuning `juneRunSpeed`; a skip or `1_4.settle`
 *     lands her), Peter at the table looking round; Peter turns from the table to greet Leah
 *     as the front door swings shut behind her (custom events `1_4.look` {who, pos},
 *     `1_4.greet`, `1_4.front_door`); glide into her eyes.
 *  Objectives are the scene's few real goals, each with its chime once (script.md 1.4: "Talk
 *  to each family member, play a quick game with June, help Dana in the kitchen"): "Say hi to
 *  the kids", "Play with June", "Help Dana set the table", "Go and sit with Peter out back". The
 *  steps inside a goal are carried by the people, the prompts and the sounds, with a one-time
 *  HUD hint where a rule is not obvious (ui.json hints june_count, june_seek, dana_table).
 *  2. Say hello: June and Milo, in either order. Milo's straps line is one exchange with its
 *     answers (`1_4_milo_straps`): Milo, Dana's retort from the kitchen a beat later, Peter's
 *     from the door, back to back as script.md has them; the listeners' heads go to whoever
 *     speaks. "Say hi to the kids" holds until both are greeted (`1_4.hello`); then June's game
 *     starts. Everyone has a Talk prompt the whole time: out of turn, or after their line, they
 *     answer without words (a look, a nod, a pointer on to the next kid: `1_4.ack`).
 *  3. Hide-and-seek with June (hideAndSeek.ts; flag `1_4_game`), the second count carrying
 *     "The tall man waves at me sometimes." and the reveal: June on the chair at the window,
 *     waving at the glass.
 *  4. Help Dana set the table (`1_4_help_dana`): Dana looks round at the plate stack with her
 *     free hand up (`danaShows`); plates from the counter to the table (she hands them over with
 *     a gesture; marks `plate_stack`, `place_1`..`_5`); she looks round at the fridge; the squash:
 *     opening the fridge plays `1_4_fridge`, a push-in on the door: Peter's HALCYON DEPOT 9 badge
 *     (flag `1_4_badge_seen`, a clue for Act 2), unless she has already looked at the badge
 *     (`1_4_fridge_seen`). Meanwhile Peter steps out the back, unseen (`1_4.fridge_look`). The
 *     squash on the table: a held beat (`tableBeat` s): Dana turns from the stove to the laid
 *     table and nods; then "Go and sit with Peter out back".
 *  5. The back door: Leah stands a moment in the house's din as the yard's air comes in
 *     (`doorBeat` s, her feet held), fade, `1_4_back_step` ("Later."): Peter and Leah on the back
 *     step (A_Peter_SitStep, A_Leah_SitStep), both suited, his screen bright and hers low; their
 *     talk word for word, cut like film (an establishing wide held long enough to hear the yard,
 *     a medium two-shot, over his shoulder onto her, his clean single, her close-up on "Don't."
 *     (her own warm doorway key, `1_4.key`; eyes on the upper third, clear of the low caption
 *     band; her lids held open on the line), the two-shot again for the nudge, a pull-out up over
 *     the yard on DANA (O.S.) "I heard that!"), fade. Then the next scene in scenes.json order.
 *  The badge on the fridge is examinable on its own (`1_4_badge` interactable: the
 *  `1_4_badge` close look, flag `1_4_badge_seen`). Both badge shots are framed wide enough to
 *  hold part of the fridge door and its clutter (the rota, the Unity Night flyer, June's
 *  drawing, the magnets), lit by their own warm key (`1_4.insert_key`: the standard lamp moved
 *  to scenes.json light badge_key for the shot, back to its place at the hand-over).
 *
 * Unreal: the kit's FBX + the placement list (sets.json peter_home) make the level; its `bake`
 * emitters are baked vertex light (lightmap, DT_BakeEmitters); its four `lights` are the real ones
 * (DT_Lights), moved for the back step by scenes.json 1_4's `step` lights (and the standard lamp
 * re-aimed on the cutscene's `1_4.key` events: a warm fill on Peter's shadow-side cheek and jaw
 * for his single, `step_peter_key`, then Leah's close-up key, `step_leah_key`). The
 * people play their authored takes (SK_*.fbx AnimStacks); see family.ts and hideAndSeek.ts.
 */

type V3 = Vec3Tuple;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * The fallbacks of scenes.json 1_4 `tuning` (seconds, metres, linear gains). Each was the code's
 * value when it moved into data; `tuningValue` warns once if a row is missing.
 */
const TUNE_DEFAULTS = {
  countSeconds1: 5.0,
  countSeconds2: 7.4,
  countRange: 7,
  countGiggleAt: 2.6,
  tallManAfter: 2.0,
  tallManLatest: 4.6,
  tallManHush: 2.6,
  dinTallMan: 0.45,
  dinHush: 0.12,
  juneSeenSeconds: 1.6,
  juneUnseenSeconds: 1.0,
  seekRadius: 5.5,
  lookPullFor: 1.1,
  lookPullRate: 2.2,
  countHintAgain: 8,
  seekHintAgain: 22,
  countVoice: 0.7,
  engageJune: 2.5,
  engageMilo: 2.4,
  engageDana: 2.6,
  engagePeter: 3.0,
  engageHyst: 0.6,
  partnerLeave: 4,
  glanceEvery: 4.5,
  glanceJitter: 3,
  glanceHold: 1.5,
  glanceRange: 5.2,
  tableBeat: 2.6,
  doorBeat: 1.4,
  frontDoorOpen: -86,
  backDoorOpen: 100,
  bedKitchen: 0.27,
  bedSimmer: 0.2,
  bedKids: 0.85,
  bedClatter: 0.7,
  bedTv: 0.17,
  bedStreet: 0.12,
  bedFridge: 0.07,
  juneRunSpeed: 1.5,
  miloStandRange: 2.8,
  danaShowFor: 2.2,
  stepFogNear: 8,
  stepFogFar: 30,
  stepFillGain: 0.7,
};
type TuneKey = keyof typeof TUNE_DEFAULTS;

/** Everyone but Peter, who stay inside while he and Leah are on the back step. */
const INSIDE: readonly PersonId[] = ['june', 'milo', 'dana'];
/** A camera-relative offset of zero (a light def without one). */
const ZERO3: Readonly<V3> = [0, 0, 0];
/**
 * Each person's own fill (shared/characterLight: baked in their vertices, turning with them),
 * so a face turned from the room's real lights to Leah still reads: scenes.json 1_4
 * `characterLights` (DT_CharacterLights), one rig per person plus `leah` (her body on the back
 * step), named by their cast row's `light`. The adults get the warm bounce of the boards and the
 * table cloth from in front and a little above; the kids a warmer, higher key with a harder
 * terminator (a small face at talk distance models instead of reading flat) and their dimmed
 * chest screens' cool glow under the chin. Their body boxes and look-at heights are the cast
 * rows' `body` and `head` (DT_Cast).
 */
/**
 * Leah's suit screen "down low" (script.md 1.4: "You still keeping your screen down low?"): an
 * eighth of the static's gain in a dull grey, against Peter's at full (his model's own screens).
 * Unreal: the screen material instance's Gain / Tint parameters on her suit.
 */
const LEAH_SCREEN = { gain: 0.12, tint: '#7c8284' };
/** The fills' gain indoors (out on the back step: tuning `stepFillGain`). */
const FILL_GAIN_INSIDE = 1;
/**
 * The back step's sky and fog colours (the overcast over the yards). The fog's reach is tuning
 * `stepFogNear` / `stepFogFar`: far enough that the lit house through the doorway behind them
 * reads warm and clear, not as a grey wash. Unreal: the step shots' exponential height fog.
 */
/**
 * June's star (SM_PH_StarSticker: a 7 cm foil star on a paper rosette): its foil (`emit_glint`)
 * catches the light now and then: every STAR_GLINT_PERIOD s a soft rise and fall over
 * STAR_GLINT_LEN s from STAR_GLINT_BASE to STAR_GLINT_BASE + STAR_GLINT_PEAK. Under REDUCE
 * FLASHING it only breathes (STAR_CALM, +-STAR_CALM_SWAY over ~6 s), never a glint.
 */
const STAR_GLINT_PERIOD = 3.4;
const STAR_GLINT_LEN = 0.7;
const STAR_GLINT_BASE = 0.55;
const STAR_GLINT_PEAK = 0.8;
const STAR_CALM = 0.68;
const STAR_CALM_SWAY = 0.06;
const STEP_SKY = '#8e9497';
const STEP_FOG = '#8a8e8e';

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

const _v = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _show = new THREE.Vector3();

/** Seconds the arms take to come up into the frame with the plates or the jug. */
const HELD_RAISE = 0.35;

export default class PeterHome extends BaseScene {
  readonly assets = [
    ...this.setAssets('peter_home'), 'model.peterhome.door_front', 'model.peterhome.door_back',
    'model.peterhome.plate_stack', 'model.peterhome.plate', 'model.peterhome.squash_jug', 'model.peterhome.star', 'model.arms.leah',
    ...PERSON_IDS.map((id) => this.def.cast?.[id]?.model ?? 'model.peter'), 'model.leah',
    'amb.1_4.kitchen', 'amb.1_4.simmer', 'amb.1_4.kids', 'amb.1_4.clatter', 'amb.1_4.tv', 'amb.1_4.street', 'amb.1_4.fridge_hum', 'amb.1_4.wind',
    'sfx.1_4.pot', 'sfx.1_4.patter', 'sfx.1_4.clap', 'sfx.1_4.giggle', 'sfx.1_4.june_screen', 'sfx.1_4.plates', 'sfx.1_4.squash', 'sfx.1_4.fridge', 'sfx.1_4.door', 'sfx.1_4.count',
    'ui.interact',
    'sfx.siren.distant', 'sfx.voice.murmur', 'sfx.footstep.wood', 'sfx.footstep.concrete',
    ...faceAssetIds('leah', 'peter'),
  ];

  /** Leah's and Peter's faces (shared/faceExpressions): the back step's close-ups cut on an expression (`1_4.face`). */
  private readonly faces = new Map<string, FaceExpressions>();

  /** The design numbers (scenes.json 1_4 `tuning`), read once. */
  private readonly tune = this.readTuning();

  /**
   * Marks (scenes.json 1_4 `marks`): where each of the family stands and the point they face
   * (june, milo, dana, peter); June on the chair at the living-room window for the tall-man beat
   * (june_window: her feet on the seat); the back step, where each sits (step_leah, step_peter:
   * hips over the tread, facing the yard); Peter waiting on the step while the camera is on the
   * fridge door (peter_waits); where June sticks her star, round 1 and round 2 (star_1, star_2).
   */
  private readonly homes = {
    june: this.faceMark('june'),
    milo: this.faceMark('milo'),
    dana: this.faceMark('dana'),
    peter: this.faceMark('peter'),
  } as Record<PersonId, { pos: V3; face: [number, number] }>;
  private readonly juneWindow = this.faceMark('june_window');
  /** Where June looks while she waves: out through the glass, at the height of a tall man's face. */
  private readonly juneWaveAt = new THREE.Vector3(this.juneWindow.pos[0] - 1.2, this.juneWindow.pos[1] + 1.25, this.juneWindow.pos[2]);
  private readonly stepMarks = { leah: this.xzMark('step_leah'), peter: this.xzMark('step_peter') };
  private readonly starSpots = [this.mark('star_1'), this.mark('star_2')].map((m) => ({ pos: m.pos, rotY: m.yaw }));
  private readonly peterWaits = this.mark('peter_waits');
  /** Where Dana looks when she shows Leah the next thing (danaShows), and the fridge's front (the squash). */
  private readonly danaLook = new THREE.Vector3();
  private readonly fridgeAt = this.interactableAt('1_4_fridge');
  /** The laid table (Dana's look at the end of the chores). */
  private readonly tableTop = new THREE.Vector3(this.mark('squash_jug').pos[0], 0.9, this.mark('squash_jug').pos[2]);
  /** The people's baked fill gain (1 indoors, tuning `stepFillGain` on the back step). */
  private readonly fillGain = { value: FILL_GAIN_INSIDE };
  /** The family's acting (peterHome/family.ts). */
  /** Who the family are (scenes.json 1_4 `cast`, DT_Cast). */
  private readonly cast = readFamily(this.def, this.id);
  private readonly family = new Family(this.ctx, {
    engage: { june: this.tune.engageJune, milo: this.tune.engageMilo, dana: this.tune.engageDana, peter: this.tune.engagePeter },
    engageHyst: this.tune.engageHyst,
    partnerLeave: this.tune.partnerLeave,
    glance: { every: this.tune.glanceEvery, jitter: this.tune.glanceJitter, hold: this.tune.glanceHold, range: this.tune.glanceRange },
  }, this.cast);
  /** The kids caught mid-action: Milo knelt at his toys, June's run in the opening (peterHome/staging.ts). */
  private readonly staging = new KidStaging();
  /** Where June starts the opening, by the living-room window (scenes.json 1_4 mark `june_run_from`). */
  private readonly juneRunFrom = this.mark('june_run_from');
  /** June was on her way last frame (her arrival puts her on her mark). */
  private juneWasRunning = false;
  /** June's game (peterHome/hideAndSeek.ts). */
  private readonly game: HideAndSeek;
  private lineSpeakers: Map<string, string> | null = null;
  /** A jawless stand-in: Dana's lines from off screen flap nothing (registerSpeaker). */
  private readonly offstage = new THREE.Object3D();
  /** The set's four real lights (sets.json peter_home `lights`): the window, the table's shade, the kitchen's, the standard lamp. */
  private stepFill: LightDef | null = null;
  /** The back step's key on the shot in progress (`1_4.key`): the lamp stands there instead of riding the camera. */
  private stepKey: LightDef | null = null;
  /** The standard lamp's own def (sets.json peter_home), put back after an insert's key (`1_4.insert_key`). */
  private lampDef: LightDef | null = null;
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
  /** The front door's swing in the opening: open (radians, tuning `frontDoorOpen`), angle now, target. */
  private readonly frontOpen = THREE.MathUtils.degToRad(this.tune.frontDoorOpen);
  private frontAngle = 0;
  private frontTarget = 0;
  private plateStack!: THREE.Object3D;
  private plates: THREE.Object3D[] = [];
  private jug!: THREE.Object3D;
  /** What is in Leah's hands now (updateHeld), and whether the arms rig holds it (else it rides the camera). */
  private heldNow: THREE.Object3D | null = null;
  private heldByArms = false;
  private star!: THREE.Object3D;
  /** The star's foil (its own material: the glint must not touch the window sky's). */
  private starMat!: THREE.MeshLambertMaterial;
  private glintT = 0;
  private juneScreens: THREE.MeshLambertMaterial[] = [];
  private juneScreenBase: number[] = [];
  private kitchenLoop: AudioHandle | null = null;
  private kidsLoop: AudioHandle | null = null;
  private clatterLoop: AudioHandle | null = null;
  private tvLoop: AudioHandle | null = null;
  private screenHiss: AudioHandle | null = null;
  /** Leah counting under her breath in the hide-and-seek (2D, the voice bus; silent until she counts). */
  private countMurmur: AudioHandle | null = null;
  private wind: AudioHandle | null = null;
  private siren: AudioHandle | null = null;
  /** Scene time (s, game time since load). */
  t = 0;
  private opened = false;
  private outside = false;
  /** 0..1 the house's din (1 = normal; the tall-man beat pulls it down). */
  private din = 1;
  private dinTarget = 1;
  private potNext = 6;
  private sirenNext = 0;
  /** The held beat at the laid table has started (once a visit). */
  private tableBeatStarted = false;
  /** The back door has been opened (the door beat is under way). */
  private leaving = false;
  private peterBox: BoxCollider | null = null;
  private juneBox: BoxCollider | null = null;

  constructor(ctx: GameContext) {
    super('1_4', ctx);
    const scene = this;
    this.game = new HideAndSeek(
      ctx,
      {
        get alive() {
          return scene.alive;
        },
        inView: (p, dot, range) => this.inView(p, dot, range),
        juneTo: (at, face) => this.juneTo(at, face),
        juneWave: () => this.juneWave(),
        juneTurnToLeah: () => this.juneTurnToLeah(),
        giggle: (at) => this.giggle(at),
        setDin: (k) => {
          this.dinTarget = k;
        },
        showStar: (round) => this.showStar(round),
        seekLevel: (k, dt) => this.seekLevel(k, dt),
        seekRest: () => this.seekRest(),
        countVoice: (level) => this.countMurmur?.setVolume(level * this.tune.countVoice, level > 0 ? 0.05 : 0.14),
        done: () => this.toTable(),
      },
      {
        countSeconds: [this.tune.countSeconds1, this.tune.countSeconds2],
        countRange: this.tune.countRange,
        countGiggleAt: this.tune.countGiggleAt,
        tallManAfter: this.tune.tallManAfter,
        tallManLatest: this.tune.tallManLatest,
        tallManHush: this.tune.tallManHush,
        dinTallMan: this.tune.dinTallMan,
        dinHush: this.tune.dinHush,
        juneSeenSeconds: this.tune.juneSeenSeconds,
        juneUnseenSeconds: this.tune.juneUnseenSeconds,
        seekRadius: this.tune.seekRadius,
        lookPullFor: this.tune.lookPullFor,
        lookPullRate: this.tune.lookPullRate,
        countHintAgain: this.tune.countHintAgain,
        seekHintAgain: this.tune.seekHintAgain,
      },
      this.homes.june,
      this.juneWindow,
      this.starSpots.map((s) => s.pos),
    );
  }

  /** The people by id, and Leah's body (the family module's; read by the smoke checks). */
  get people(): Map<PersonId, Person> {
    return this.family.people;
  }

  get leahBody(): Person | null {
    return this.family.leahBody;
  }

  /** Every `tuning` row this scene reads (TUNE_DEFAULTS: the fallbacks). */
  private readTuning(): Record<TuneKey, number> {
    const out = {} as Record<TuneKey, number>;
    for (const k of Object.keys(TUNE_DEFAULTS) as TuneKey[]) out[k] = this.tuningValue(k, TUNE_DEFAULTS[k]);
    return out;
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
    this.starMat = own(createPS1Material({ color: '#000000', emissive: '#fff0cc' }));
    this.starMat.emissiveIntensity = STAR_GLINT_BASE;

    // ---- the set (sets.json peter_home): the level kit in room space (the house's boards are wood
    // underfoot; the yard and its step concrete), the living room (June's chair at the window),
    // dining, kitchen, hall and the lights' fixtures
    this.placeSet('peter_home', { emit: { tv: this.tvMat, shade: this.shadeMat, sky: this.skyMat, bulb: this.bulbMat } });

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
    for (const o of [this.plateStack, ...this.plates, this.jug]) this.dressModel(o);
    this.dressModel(this.star, this.starMat);

    this.buildPeople();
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

  /** Doors and hand props: light their emit parts (with `mat`, by default the window sky's). */
  private dressModel(root: THREE.Object3D, mat: THREE.MeshLambertMaterial = this.skyMat): void {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // (UCX_ hulls come hidden from AssetManager: prepareLoadedModel)
      if (m.name.startsWith('emit_')) {
        const src = m.material as THREE.MeshLambertMaterial;
        if (src.map && !mat.emissiveMap) mat.emissiveMap = src.map;
        m.material = mat;
      }
    });
  }

  /** The star's foil glint (STAR_GLINT_*), calm under REDUCE FLASHING. */
  private updateStar(dt: number, ctx: GameContext): void {
    if (!this.star.visible) return;
    this.glintT += dt;
    if (ctx.settings.get('reduceFlashing')) {
      this.starMat.emissiveIntensity = STAR_CALM + STAR_CALM_SWAY * Math.sin(this.glintT * 1.05);
      return;
    }
    const ph = this.glintT % STAR_GLINT_PERIOD;
    const g = ph < STAR_GLINT_LEN ? Math.sin((ph / STAR_GLINT_LEN) * Math.PI) : 0;
    this.starMat.emissiveIntensity = STAR_GLINT_BASE + STAR_GLINT_PEAK * g * g;
  }

  /** A mark with a point to face (scenes.json 1_4). */
  private faceMark(name: string): { pos: V3; face: [number, number] } {
    const m = this.mark(name);
    return { pos: m.pos, face: m.def?.face ?? [m.pos[0], m.pos[2] + 1] };
  }

  /** An interactable's position (scenes.json 1_4 `interactables`), as a point (the origin if it is missing). */
  private interactableAt(id: string): THREE.Vector3 {
    const it = this.def.interactables?.find((i) => i.id === id);
    const p = it?.pos;
    return new THREE.Vector3(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0);
  }

  /** A floor mark as [x, z]. */
  private xzMark(name: string): [number, number] {
    const p = this.mark(name).pos;
    return [p[0], p[2]];
  }

  private buildPeople(): void {
    const family = this.family;
    for (const key of PERSON_IDS) {
      const d = this.cast[key];
      const home = this.homes[key];
      const obj = this.addModel(d.model, home.pos, 0);
      const yaw = Math.atan2(home.face[0] - home.pos[0], home.face[1] - home.pos[2]);
      obj.rotation.y = yaw;
      family.add(key, obj, yaw, this.mark(key).def?.gaze);
      // a person is solid: a box round their feet and body, matching the model
      const [r, h] = d.body;
      const box = this.collision.addBox({ min: new THREE.Vector3(home.pos[0] - r, home.pos[1], home.pos[2] - r), max: new THREE.Vector3(home.pos[0] + r, home.pos[1] + h, home.pos[2] + r), name: `person_${key}` });
      if (key === 'peter') this.peterBox = box;
      if (key === 'june') this.juneBox = box;
      // lip flap on their lines (BaseScene: the jaw follows the words)
      this.registerSpeaker(key, obj, d.seed);
      // their own fill, baked (before Peter's suit goes on its hook, so it is lit too on the step)
      this.bakeFill(obj, this.characterLight(d.light));
    }
    this.staging.add(family.people.get('june')!);
    this.staging.add(family.people.get('milo')!);
    // Peter at home: suit off (it hangs by the door), his badge is on the fridge
    this.peterSuit(false);
    // June's dimmed screens: the game turns them up. Each gets a live screen of this scene's own
    // (never the asset cache's shared material); its rest level is the gain it was authored at
    const juneScreens: THREE.Mesh[] = [];
    family.people.get('june')!.obj.traverse((o) => {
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
    this.bakeFill(leah, this.characterLight('leah'));
    // her screens: live screens of this scene's own, turned right down and dull (LEAH_SCREEN): on
    // the step Peter's line is about it, so it must read low beside his
    leah.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, LEAH_SCREEN.gain, LEAH_SCREEN.tint);
    });
    leah.visible = false;
    family.addLeah(leah, 'A_Leah_Idle', 2.2);
    this.registerSpeaker('leah', leah, 2.2);
  }

  /** Bake a person's fill into their own copy of the model (one shared gain for the family). */
  private bakeFill(obj: THREE.Object3D, rig: CharacterLightRig): void {
    bakeCharacterLight(obj, rig, (m, g) => this.ownGeometry(m, g), (m) => this.own(m), this.fillGain);
  }

  /** Peter's suit (housings, webbing, both screens) on or off; the badge always stays on the fridge. */
  private peterSuit(on: boolean): void {
    this.family.people.get('peter')!.obj.traverse((o) => {
      if (o.name === 'suit' || o.name === 'screen_front' || o.name === 'screen_back') o.visible = on;
      else if (o.name === 'badge') o.visible = false;
    });
  }

  private buildLights(): void {
    const defs = this.setLights('peter_home');
    this.lampDef = defs?.find((d) => d.id === 'lamp') ?? null;
    const made = this.addLights(defs);
    for (const k of ['window', 'table', 'kitchen', 'lamp'] as const) this.lights[k] = (made.get(k) as THREE.PointLight) ?? this.addPointLight([0, 2, 0], '#000000', 0, 1);
    // the evening's key is the table's shade: the window's daylight casts only by day (2.1); one
    // point light's six faces are this scene's whole shadow budget
    this.lights.window.castShadow = false;
  }

  /** Steam off the stew pot: a few dithered glow cards rising and thinning out. */
  private buildSteam(): void {
    this.steamMat = createGlowMaterial('#d8d2c8', 0.16, false);
    this.own(this.steamMat);
    const g = new THREE.PlaneGeometry(0.28, 0.36);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(g, this.steamMat);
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
    this.leaving = false;
    ctx.flags.set('1_4_leaving', false);
    this.stepKey = null;
    this.fillGain.value = FILL_GAIN_INSIDE;
    this.din = this.dinTarget = 1;
    this.tableBeatStarted = !!ctx.flags.get('1_4_squash_set');
    this.game.reset();
    this.family.reset();
    this.staging.finish();
    this.juneWasRunning = false;
    this.staging.kneel(this.family.people.get('milo')!, !ctx.flags.get('1_4_milo_hi'), true);
    this.frontAngle = this.frontTarget = 0;
    this.setDoor(this.frontDoor, 0);
    this.setDoor(this.backDoor, 0);
    this.peterLeaving = false;
    ctx.renderer.desaturate = 0.12;
    ctx.renderer.vignette = 1.1;
    this.applyFlags();

    // the beds: asset, position and reach are scenes.json 1_4 sounds, the levels the `bed*` tuning
    // (the mix); looping emitters stop as the scene exits (BaseScene.playSound / track)
    const T = this.tune;
    this.kitchenLoop = this.playSound('kitchen', { volume: T.bedKitchen, noCaption: true, occlusion: true, offset: Math.random() * 5 }, 0.4);
    this.playSound('simmer', { volume: T.bedSimmer, noCaption: true, occlusion: true }, 0.4);
    this.kidsLoop = this.playSound('kids', { volume: T.bedKids, noCaption: true, occlusion: true, offset: Math.random() * 12 }, 0.4);
    this.clatterLoop = this.playSound('clatter', { volume: T.bedClatter, noCaption: true, occlusion: true, offset: Math.random() * 10 }, 0.4);
    this.tvLoop = this.playSound('tv', { volume: T.bedTv, noCaption: true, occlusion: true, offset: Math.random() * 6 }, 0.4);
    this.playSound('street', { volume: T.bedStreet, noCaption: true }, 0.4);
    this.playSound('fridge', { volume: T.bedFridge, noCaption: true }, 0.4);
    // June's screen hiss rides on her (her mark), silent until she is near the set
    this.screenHiss = this.loop('sfx.1_4.june_screen', { volume: 0, position: _v.set(this.homes.june.pos[0], 0.75, this.homes.june.pos[2]), refDistance: 1, noCaption: true }, 0.4);
    // Leah's count, under her breath (HideAndSeek gates it a number at a time; captioned there)
    this.countMurmur = this.loop('sfx.1_4.count', { volume: 0, noCaption: true, rate: 1.06 }, 0);
    this.wind = this.siren = null;
    this.potNext = this.t + 7 + Math.random() * 5;

    // cutscene actors: Leah's body (at her eyes for the opening; sat on the step later), Peter
    const leahBody = this.family.leahBody;
    if (leahBody) {
      ctx.cutscenes.registerActor('leah', leahBody.obj, {
        atPlayer: true,
        poses: { sit: () => this.family.sit(leahBody, this.stepMarks.leah[0], this.stepMarks.leah[1], 'A_Leah_SitStep') },
      });
    }
    const peter = this.family.people.get('peter')!;
    ctx.cutscenes.registerActor('peter', peter.obj, { poses: { sit: () => this.family.sit(peter, this.stepMarks.peter[0], this.stepMarks.peter[1], 'A_Peter_SitStep') } });
    // their faces (after the fill bake: the baked copies are swapped in place)
    this.faces.clear();
    const lf = leahBody ? FaceExpressions.for(leahBody.obj, ctx.assets, { inPlace: true }) : null;
    const pf = FaceExpressions.for(peter.obj, ctx.assets, { inPlace: true });
    if (lf) this.faces.set('leah', lf);
    if (pf) this.faces.set('peter', pf);

    this.on('dialogue:line', ({ id }) => this.onLine(id, true));
    this.on('dialogue:lineEnd', ({ id }) => this.onLine(id, false));
    this.on('custom', ({ event, payload }) => this.onEvent(event, payload));
    // the conversation partner: whoever's Talk prompt she used, until that talk is over
    this.on('interact:use', ({ id }) => {
      const who = id.startsWith('1_4_') ? id.slice(4) : '';
      if (isPerson(who)) this.family.partner = this.family.people.get(who) ?? null;
    });
    this.on('dialogue:sequenceEnd', () => {
      this.family.partner = null;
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

  /** Who speaks a line (its `speaker`, else the id's last part). */
  private speakerOf(lineId: string): string | null {
    if (!this.lineSpeakers) {
      this.lineSpeakers = new Map();
      const seq = this.ctx.data.dialogue.sequences;
      for (const k in seq) for (const l of seq[k].lines) if (l.type !== 'sound') this.lineSpeakers.set(l.id, l.speaker ?? l.id.slice(l.id.lastIndexOf('_') + 1));
    }
    return this.lineSpeakers.get(lineId) ?? null;
  }

  /** Line start/end: who is talking (the others look round at them) and the talking beat. The jaw is BaseScene's (registerSpeaker). */
  private onLine(id: string, on: boolean): void {
    const who = this.speakerOf(id);
    if (who === 'leah') {
      // Leah's own lines: her body on the back step talks too (the emphasis, her lids held open)
      if (this.family.leahBody) this.family.setTalking(this.family.leahBody, on);
      return;
    }
    if (!who || !isPerson(who)) return;
    // Dana's line from the back step is off screen (O.S.): nobody in the yard turns to her
    if (id === '1_4_140_dana') return;
    // June's tall-man line is said to no one, and nobody reacts: no one looks round
    if (id === '1_4_060_june') return;
    this.family.setTalking(this.family.people.get(who as PersonId)!, on);
  }

  /**
   * The house's hellos: the next person to talk to, for a wordless hello (null: nobody). Only
   * the kids are greeted; Dana and Peter answer Milo's straps themselves (`1_4_milo_straps`).
   */
  private nextToGreet(not: PersonId): Person | null {
    const f = this.ctx.flags;
    if (not !== 'june' && !f.get('1_4_june_hi') && this.game.juneAway === 0) return this.family.people.get('june')!;
    if (not !== 'milo' && !f.get('1_4_milo_hi')) return this.family.people.get('milo')!;
    return null;
  }

  /** A wordless hello: a look, a nod, a pointer on to whoever is next; no words. */
  private acknowledge(who: PersonId): void {
    const p = this.family.people.get(who);
    if (!p) return;
    const next = this.nextToGreet(who);
    if (!this.family.acknowledge(p, next)) return;
    if (who === 'june') {
      this.family.hopAt = this.t;
      this.giggle();
    } else if (who === 'peter' && next) {
      // his open hand toward them, as the look goes over (the talking take's beat is the gesture)
      this.family.gesture(p);
    }
  }

  private onEvent(event: string, payload?: unknown): void {
    const ctx = this.ctx;
    const people = this.family.people;
    switch (event) {
      case '1_4.opening': {
        this.dinTarget = 1;
        // June starts by the window; `1_4.run` sends her across the rug to her spot as Leah comes in
        const m = this.juneRunFrom;
        const f = m.def?.face ?? this.homes.june.face;
        this.juneTo(m.pos, f);
        break;
      }
      case '1_4.run': {
        const at = this.homes.june.pos;
        this.staging.run(people.get('june')!, at[0], at[2], this.tune.juneRunSpeed);
        this.juneWasRunning = true;
        break;
      }
      case '1_4.look': {
        // a cutscene beat: someone looks round at something ({ who, pos }: world metres), or back (no pos)
        const d = payload as { who?: string; pos?: V3 } | undefined;
        const p = d?.who ? people.get(d.who as PersonId) : undefined;
        if (p) p.look = d?.pos ? new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]) : null;
        break;
      }
      case '1_4.greet': {
        // the opening's door shot: Peter turns from the table to the door, a hand out to her
        const p = people.get('peter')!;
        p.look = this.lookFrontDoor;
        p.baseYaw = Math.atan2(this.lookFrontDoor.x - p.obj.position.x, this.lookFrontDoor.z - p.obj.position.z);
        this.family.talkBeat(p);
        break;
      }
      case '1_4.front_door': {
        // the front door stands open as she steps in and swings shut behind her
        this.frontAngle = this.frontOpen;
        this.frontTarget = 0;
        this.setDoor(this.frontDoor, this.frontOpen);
        break;
      }
      case '1_4.settle': {
        // the opening hands over: everyone back to what they were doing (June on her spot if the
        // run was cut short by a skip)
        if (this.juneWasRunning) {
          this.staging.finish();
          this.juneWasRunning = false;
          this.juneTo(this.homes.june.pos, this.homes.june.face);
        }
        for (let i = 0; i < this.family.list.length; i++) {
          const p = this.family.list[i];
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
        // Peter's answers: one exchange). "Say hi to the kids" stays up until both are greeted
        // (the wordless hellos point Leah on to whoever is left); then June's game
        const f = ctx.flags;
        if (f.get('1_4_june_hi') && f.get('1_4_milo_hi') && f.get('1_4_peter_hi') && !f.get('1_4_game')) this.game.start();
        break;
      }
      case '1_4.ack': {
        const who = (payload as { who?: string } | undefined)?.who;
        if (who && isPerson(who)) this.acknowledge(who);
        break;
      }
      case '1_4.carry':
        // the table's steps under the one objective (no objective change: the prompts and Dana
        // carry them): plates in hand, Dana hands them over (her free hand up from the pan, eyes
        // on Leah); the plates down, she looks round at the fridge (the squash next); the squash
        // down, the held beat at the laid table
        this.applyFlags();
        if (ctx.flags.get('1_4_plates_held')) this.family.gesture(people.get('dana')!);
        else if (ctx.flags.get('1_4_plates_set') && !ctx.flags.get('1_4_squash_held') && !ctx.flags.get('1_4_squash_set')) void this.danaShows(this.fridgeAt);
        else if (ctx.flags.get('1_4_squash_set') && !this.tableBeatStarted) void this.tableBeat();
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
      case '1_4.key':
        this.setStepKey((payload as { light?: string } | undefined)?.light ?? null);
        break;
      case '1_4.face': {
        // an expression on a cut (cutscene event { who, expr }: Peter's single, Leah's "Don't.")
        const f = payload as { who?: string; expr?: unknown } | undefined;
        if (f?.who && isFaceExpression(f.expr)) this.faces.get(f.who)?.set(f.expr);
        break;
      }
      case '1_4.insert_key': {
        // an insert's own key indoors (the badge on the fridge: scenes.json 1_4 light badge_key,
        // variant insert): the standard lamp stands there for the shot (the living room behind the
        // camera loses it for a few seconds) and goes back to its own place after; no light is
        // added (a light count change recompiles every material: a hitch on the cut)
        const id = (payload as { light?: string } | undefined)?.light;
        const def = id ? this.lightDef(id, 'insert') : this.lampDef;
        if (def) applyLight(this.lights.lamp, def);
        break;
      }
      case '1_4.nudge':
        this.family.nudgeAt = this.t;
        break;
      case '1_4.heard': {
        const p = people.get('peter')!;
        p.look = this.lookBackDoor;
        break;
      }
    }
  }

  /**
   * June's game is over: the one objective for the table ("Help Dana set the table",
   * `1_4_help_dana`) and its one-time hint (ui.json hints `dana_table`); Dana looks round from the
   * cooker at the plate stack on the counter, her free hand up: the first thing to fetch.
   */
  private toTable(): void {
    this.ctx.objectives.set('1_4_help_dana');
    this.ctx.hud.hint('dana_table');
    const stack = this.plateStack.position;
    void this.danaShows(_show.set(stack.x, stack.y + 0.05, stack.z));
  }

  /** Dana shows Leah the next thing: a look round at it with a gesture of her free hand, then back to what she was doing. */
  private async danaShows(at: THREE.Vector3): Promise<void> {
    const dana = this.family.people.get('dana')!;
    this.danaLook.copy(at);
    dana.look = this.danaLook;
    this.family.gesture(dana);
    if (!(await this.wait(this.tune.danaShowFor))) return;
    if (dana.look === this.danaLook) dana.look = null;
  }

  /**
   * The table laid (the chores ran brisk): a held beat before the back door. The
   * room's din carries on; Dana turns from the stove to look at the laid table and nods; then
   * the objective sends Leah out to Peter.
   */
  private async tableBeat(): Promise<void> {
    this.tableBeatStarted = true;
    const dana = this.family.people.get('dana')!;
    if (!(await this.wait(0.5))) return;
    dana.look = this.tableTop;
    if (!(await this.wait(0.7))) return;
    // a nod at the table (a wordless hello's nod, pointing nowhere)
    this.family.acknowledge(dana, null);
    if (!(await this.wait(this.tune.tableBeat - 1.2))) return;
    if (dana.look === this.tableTop) dana.look = null;
    if (!this.ctx.flags.get('1_4_squash_set')) return;
    this.ctx.objectives.set('1_4_find_peter');
  }

  /** Peter out to the back step (mark `peter_waits`), once nobody sees him go: under a cutscene shot, or out of Leah's view. */
  private updatePeterLeaving(): void {
    if (!this.peterLeaving) return;
    const ctx = this.ctx;
    const p = this.family.people.get('peter')!;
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

  /** A giggle from June: where she is, or from a point (her hiding place, while Leah counts). */
  giggle(at?: V3): void {
    const j = this.family.people.get('june')!.obj.position;
    if (at) _v.set(at[0], at[1] + 0.5, at[2]);
    else _v.set(j.x, j.y + 0.9, j.z);
    this.ctx.audio.play('sfx.1_4.giggle', { volume: 0.5, rate: 0.95 + Math.random() * 0.15, position: _v, refDistance: 1.2 });
  }

  /** The star found: June claps three times and giggles, hops; the game moves on (hideAndSeek.found). */
  private starFound(): void {
    const ctx = this.ctx;
    this.family.hopAt = this.t;
    const j = this.family.people.get('june')!.obj.position;
    const at = new THREE.Vector3(j.x, j.y + 0.8, j.z);
    void (async () => {
      for (let i = 0; i < 3; i++) {
        ctx.audio.play('sfx.1_4.clap', { volume: 0.45, position: at, refDistance: 1.2, rate: 0.95 + Math.random() * 0.1, noCaption: i > 0 });
        if (!(await this.wait(0.24))) return;
      }
      this.giggle();
    })();
    this.game.found();
  }

  /** The star on a round's spot (0, 1), or hidden (-1). */
  private showStar(round: number): void {
    if (round < 0) {
      this.star.visible = false;
      return;
    }
    const s = this.starSpots[round];
    this.star.position.set(...s.pos);
    this.star.rotation.y = THREE.MathUtils.degToRad(s.rotY);
    this.star.visible = true;
  }

  /** June's screens and hiss while Leah seeks (k 0..1 squared nearness to the star). */
  private seekLevel(k: number, dt: number): void {
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i] * (0.7 + 2.6 * k), dt);
    this.screenHiss?.setVolume(0.012 + 0.09 * k, 0.15);
  }

  private seekRest(): void {
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i]);
    this.screenHiss?.setVolume(0, 0.4);
  }

  /** June waving at the window (hideAndSeek: the tall-man beat): her wave take, her eyes out through the glass. */
  private juneWave(): void {
    const june = this.family.people.get('june')!;
    june.look = this.juneWaveAt;
    june.talkUntil = -1;
    june.takes.play('A_June_Wave', 0.25);
  }

  /** June seen at the window: she stops, turns to Leah (her base take). */
  private juneTurnToLeah(): void {
    const june = this.family.people.get('june')!;
    const pos = june.obj.position;
    this.ctx.player.camera.getWorldPosition(_eye);
    june.look = null;
    june.takes.play(june.base, 0.5);
    june.baseYaw = Math.atan2(_eye.x - pos.x, _eye.z - pos.z);
  }

  /** The back door: a held beat in the din as the yard's air comes in, fade, the time cut, the back step; then the next scene. */
  private async toBackStep(): Promise<void> {
    const ctx = this.ctx;
    if (this.leaving) return;
    this.leaving = true;
    // (the Step outside prompt goes down: scenes.json 1_4 1_4_back_door)
    ctx.flags.set('1_4_leaving', true);
    // her feet stay (the look is free): the door is open, the cool comes in, the house goes on behind her
    ctx.input.lock('1_4:door', { move: true, look: false });
    ctx.audio.caption('amb.1_4.wind');
    this.wind = ctx.audio.play('amb.1_4.wind', { loop: true, volume: 0, noCaption: true });
    this.track(this.wind, 0.4);
    this.wind.setVolume(0.06, this.tune.doorBeat);
    this.dinTarget = 0.8;
    if (!(await this.wait(this.tune.doorBeat))) return;
    await ctx.fade.to(1, 1.1);
    if (!this.alive) return;
    ctx.input.unlock('1_4:door');
    const done = await ctx.cutscenes.play('1_4_back_step');
    if (!done || !this.alive) return;
    await this.advance({ fadeOut: 0 });
  }

  /** "Later.": the back step in the grey late afternoon; the house behind, muffled. */
  private stepSetup(): void {
    const ctx = this.ctx;
    this.outside = true;
    this.dinTarget = 1;
    // light: an overcast sky over the yards, the house's warm spill out of the doorway behind
    // them, the house itself still lit inside (it reads through the door as the warm, loud place
    // they stepped out of); the set's four lights become the step's rig (scenes.json 1_4 lights,
    // variant 'step')
    const L = this.lights;
    applyLight(L.window, this.lightDef('step_sky'));
    applyLight(L.table, this.lightDef('step_interior'));
    applyLight(L.kitchen, this.lightDef('step_doorway'));
    this.fillGain.value = this.tune.stepFillGain;
    applyLight(L.lamp, this.lightDef('step_fill'));
    L.lamp.intensity = 0;
    this.stepKey = null;
    const bg = this.scene.background as THREE.Color;
    bg.set(STEP_SKY);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(STEP_FOG);
    fog.near = this.tune.stepFogNear;
    fog.far = this.tune.stepFogFar;
    this.setDoor(this.backDoor, THREE.MathUtils.degToRad(this.tune.backDoorOpen));
    ctx.renderer.desaturate = 0.3;
    // the kids stay inside, out of the shot
    for (let i = 0; i < INSIDE.length; i++) this.family.people.get(INSIDE[i])!.obj.visible = false;
    // out on the step the adults wear their suits: Peter's on and lit; Leah has hers on (turned down: LEAH_SCREEN)
    this.peterSuit(true);
    // the two-shots sit the subtitles over both chest screens: drop the band to the bottom of the
    // view (title-safe), so the screens, Peter's bright and hers low, stay readable
    ctx.hud.setCaptionLow(true);
    // Dana's "I heard that!" comes from the kitchen, off screen: no jaw to move out here
    this.registerSpeaker('dana', this.offstage);
    // the house goes behind the wall: everything inside muffled and down
    const T = this.tune;
    this.kitchenLoop?.setOcclusion(1);
    this.kidsLoop?.setOcclusion(1);
    this.tvLoop?.setOcclusion(1);
    this.clatterLoop?.setOcclusion(1);
    this.clatterLoop?.setVolume(T.bedClatter * 0.35, 1);
    this.kidsLoop?.setVolume(T.bedKids * 0.4, 1);
    this.kitchenLoop?.setVolume(T.bedKitchen * 0.4, 1);
    ctx.audio.setReverb('street');
    if (!this.wind) {
      this.wind = ctx.audio.play('amb.1_4.wind', { loop: true, volume: 0.1, fadeIn: 2, noCaption: true });
      this.track(this.wind, 0.4);
      ctx.audio.caption('amb.1_4.wind');
    } else this.wind.setVolume(0.1, 2);
    this.sirenNext = this.t + 6;
  }

  /**
   * A shot's own key on the back step (cutscene event `1_4.key` { light }: a scenes.json 1_4
   * light id, or none): the standard lamp stops riding the camera as the faces' fill and stands
   * where the key def puts it (Leah's close-up: a warm doorway key at three-quarters). No light
   * is added or removed (a light count change recompiles every material: a hitch on the cut).
   */
  private setStepKey(id: string | null): void {
    const L = this.lights.lamp;
    if (id) {
      this.stepKey = this.lightDef(id);
      applyLight(L, this.stepKey);
    } else {
      this.stepKey = null;
      applyLight(L, (this.stepFill ??= this.lightDef('step_fill')));
    }
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    this.family.t = this.t;
    this.game.t = this.t;
    if (!this.opened && ctx.state === 'playing') {
      this.opened = true;
      void ctx.cutscenes.play('1_4_opening');
      ctx.audio.caption('amb.1_4.kitchen');
    }
    this.game.update(dt);
    this.updateMilo(ctx);
    this.updateHeld(ctx);
    if (this.peterLeaving) this.updatePeterLeaving();
    if (this.frontAngle !== this.frontTarget) {
      // the front door swings shut behind her: slow, then the last of it quick onto the latch
      const d = this.frontTarget - this.frontAngle;
      const left = this.frontOpen - this.frontAngle;
      const rate = (0.35 + 1.4 * (Math.abs(left) < 1 ? Math.abs(left) : 1)) * dt;
      const step = Math.abs(d) < rate ? d : d > 0 ? rate : -rate;
      this.frontAngle += step;
      this.setDoor(this.frontDoor, this.frontAngle);
    }
    this.updateSteam();
    this.updateStar(dt, ctx);
    if (this.outside) this.updateStepFill(ctx);
    this.updateAudio(dt, ctx);
    // the TV's broadcast breathes: a slow brightness drift and a line roll now and then
    const roll = Math.sin(this.t * 0.37) * 0.5 + 0.5;
    this.tvMat.emissiveIntensity = 0.62 + 0.1 * roll + (Math.sin(this.t * 31) > 0.97 ? 0.08 : 0);
    this.skyMat.emissiveIntensity = 0.82;
    this.bulbMat.emissiveIntensity = 1;
  }

  /** Is a point in front of Leah's eyes (view-cone dot over `dot`) within `range` m? (arrays: y 0.85) */
  private inView(p: THREE.Vector3 | V3, dot: number, range: number): boolean {
    const cam = this.ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    const arr = Array.isArray(p);
    const x = (arr ? (p as V3)[0] : (p as THREE.Vector3).x) - _eye.x;
    const y = (arr ? 0.85 : (p as THREE.Vector3).y) - _eye.y;
    const z = (arr ? (p as V3)[2] : (p as THREE.Vector3).z) - _eye.z;
    const d = Math.sqrt(x * x + y * y + z * z) || 1;
    return d < range && (x * _fwd.x + y * _fwd.y + z * _fwd.z) / d > dot;
  }

  /** Put June on a mark (her spot on the rug, or the chair at the window: her feet at its y), her body box with her. */
  private juneTo(at: V3, face: readonly [number, number]): void {
    const june = this.family.people.get('june');
    if (!june) return;
    june.baseY = at[1];
    june.obj.position.set(at[0], at[1], at[2]);
    june.baseYaw = june.yaw = june.obj.rotation.y = Math.atan2(face[0] - at[0], face[1] - at[2]);
    june.yawVel = 0;
    june.look = null;
    if (june.takes.currentName !== june.base) june.takes.play(june.base, 0);
    if (this.juneBox) {
      const [r, h] = this.cast.june.body;
      this.juneBox.min.set(at[0] - r, at[1], at[2] - r);
      this.juneBox.max.set(at[0] + r, at[1] + h, at[2] + r);
    }
  }

  /**
   * What Leah carries, in her hands (ART r10 #5): the plate stack in both (A_LeahArms_GripPlates,
   * on SOCKET_Plates), the jug by its handle (A_LeahArms_GripJug, SOCKET_Jug); the rig hides
   * itself in third-person shots and on scene exit. Set down (the flag moves on): out of her
   * hands, the arms down, the props where the flags put them (applyFlags). Without the rig's
   * file (a placeholder has no sockets) the prop rides the camera low in front of her eyes.
   */
  private updateHeld(ctx: GameContext): void {
    const f = ctx.flags;
    const plates = !!f.get('1_4_plates_held');
    const jug = !plates && !!f.get('1_4_squash_held');
    const obj = plates ? this.plateStack : jug ? this.jug : null;
    if (obj !== this.heldNow) {
      const arms = ctx.player.arms;
      if (this.heldNow && this.heldByArms) {
        arms.detach(this.heldNow);
        arms.hide();
        this.applyFlags();
      }
      this.heldNow = obj;
      this.heldByArms = false;
      if (obj) {
        arms.show('leah', { raise: HELD_RAISE });
        void arms.play(plates ? 'A_LeahArms_GripPlates' : 'A_LeahArms_GripJug');
        this.heldByArms = arms.attach(obj, plates ? 'SOCKET_Plates' : 'SOCKET_Jug', { blend: 0, release: 'keep' });
        if (!this.heldByArms) arms.hide();
      }
    }
    if (!obj || this.heldByArms) return;
    const show = ctx.state === 'playing' && ctx.activeCamera === ctx.player.camera;
    obj.visible = show;
    if (!show) return;
    const cam = ctx.player.camera;
    cam.updateMatrixWorld();
    obj.position.set(plates ? 0.04 : 0.17, plates ? -0.3 : -0.33, plates ? -0.58 : -0.52).applyMatrix4(cam.matrixWorld);
    obj.rotation.set(0, ctx.player.yaw, 0);
  }

  /** The back step's face fill rides with the cutscene camera (scenes.json 1_4 light step_fill); off when the shot is not a cutscene's, or a shot's key stands in its place. */
  private updateStepFill(ctx: GameContext): void {
    const L = this.lights.lamp;
    const cam = ctx.cutscenes.camera;
    if (ctx.activeCamera !== cam) {
      L.intensity = 0;
      return;
    }
    if (this.stepKey) {
      L.intensity = this.stepKey.intensity;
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
      // fields written in place (no doubles passed to set/setScalar: no HeapNumbers per puff)
      const pos = s.mesh.position;
      pos.x = this.potTop.x + Math.sin(k * 5 + s.phase * 9) * 0.05;
      pos.y = this.potTop.y + 0.08 + k * 0.6;
      pos.z = this.potTop.z + 0.04 + k * 0.08;
      const sc = s.mesh.scale;
      sc.x = sc.y = sc.z = 0.6 + k * 0.9;
      s.mesh.quaternion.copy(this.ctx.activeCamera.quaternion);
      s.mesh.visible = !this.outside;
    }
    this.steamMat.opacity = 0.14;
  }

  private updateAudio(dt: number, ctx: GameContext): void {
    // the din eases toward its target (the tall-man hush pulls it right down, then lets go)
    const rate = (this.dinTarget < this.din ? 1.6 : 0.5) * dt;
    const dd = this.dinTarget - this.din;
    this.din += dd < -rate ? -rate : dd > rate ? rate : dd;
    const T = this.tune;
    if (!this.outside) {
      this.kidsLoop?.setVolume(T.bedKids * this.din * this.din, 0.1);
      this.kitchenLoop?.setVolume(T.bedKitchen * (0.3 + 0.7 * this.din), 0.1);
      this.tvLoop?.setVolume(T.bedTv * this.din, 0.1);
      this.clatterLoop?.setVolume(T.bedClatter * this.din, 0.1);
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
  // People (peterHome/family.ts)
  // =====================================================================

  override updateAnimations(dt: number): void {
    // the look bones back to rest and the takes; then BaseScene's idles and lip flap; then the
    // look turns, the body springs, the emphasis and the lids on top
    // the kids' kneel and run layers (staging.ts) go on last
    this.family.beforeTakes(dt);
    this.staging.before();
    super.updateAnimations(dt);
    this.family.afterTakes(dt);
    this.staging.after(dt);
    if (this.juneWasRunning) this.updateJuneRun();
  }

  /** June's run in the opening: on arrival she is on her mark, looking at the door if the shot still runs. */
  private updateJuneRun(): void {
    const june = this.family.people.get('june')!;
    if (this.staging.isRunning(june)) return;
    this.juneWasRunning = false;
    this.juneTo(this.homes.june.pos, this.homes.june.face);
    if (this.ctx.state === 'cutscene') june.look = this.lookFrontDoor;
  }

  /** Milo gets up from his toys when Leah comes over, talks to him or he speaks (staging.ts). */
  private updateMilo(ctx: GameContext): void {
    const milo = this.family.people.get('milo')!;
    if (!this.staging.kneeling(milo) || ctx.state !== 'playing') return;
    ctx.player.camera.getWorldPosition(_eye);
    const dx = _eye.x - milo.obj.position.x;
    const dz = _eye.z - milo.obj.position.z;
    const r = this.tune.miloStandRange;
    if (dx * dx + dz * dz < r * r || milo.talking || ctx.flags.get('1_4_milo_hi')) this.staging.kneel(milo, false);
  }

  exit(ctx: GameContext): void {
    this.kitchenLoop = this.kidsLoop = this.clatterLoop = this.tvLoop = this.screenHiss = this.wind = this.siren = null;
    for (let i = 0; i < this.juneScreens.length; i++) this.screenGain(this.juneScreens[i], this.juneScreenBase[i]);
    this.family.reset();
    this.heldNow = null;
    this.heldByArms = false;
    ctx.input.unlock('1_4:door');
  }

  /** The props handed into the arms (the warm-up draws them in the overlay pass). */
  heldProps(): readonly THREE.Object3D[] {
    return this.jug ? [this.plateStack, this.jug] : [];
  }

  dispose(): void {
    super.dispose();
    this.family.dispose();
  }
}
