import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import type { CastMemberDef, TuningBenchDef, TuningCueDef, TuningCueOn } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { applyLight, POOL_GAIN } from '../rendering/lighting';
import { createGlowMaterial, createStaticMaterial } from '../assets/placeholderModels';
import { TuningMinigame } from '../minigames/tuning/TuningMinigame';
import { ShotMover, type ShotKey } from '../cutscenes/ShotMover';
import { DialogueSystem } from '../dialogue/DialogueSystem';
import { MAIN_STREET_TO_SHOP } from './blocks/mainStreet';
import { BURST_SWELL, WARN_SEC } from '../audio/foley';
import { PhoneScreen } from './shop/phoneScreen';
import { keyLabel, padGlyphGeneration, padLabel } from '../ui/keyLabel';
import { bakeCharacterLight } from './shared/characterLight';
import { FaceExpressions, faceAssetIds, type FaceExpression } from './shared/faceExpressions';

/**
 * 1.2 Okoye's Repair: a cramped electronics shop on Main Street, by day.
 *
 * Set (art/props/build_okoye_shop.py, one atlas, one draw call for the whole kit):
 * the shop is x -3..3, z -3.5..3.5 (three.js frame, metres), ceiling 2.9. The
 * storefront is the +Z wall (inner face z 3.5, outer 3.7): the window opening
 * x -2.7..0.9 (sill 0.75, head 2.35), the street door x 1.35..2.35 (2.15 high).
 * The locked workshop door is in the back wall, x 1.6..2.5. The counter (4 m,
 * x -3..1 at z 0.3) splits the customer half from Okoye's; the gap between its
 * open end and the TV stack (x 1.0..2.1) is the way through.
 *
 * The street through the window is the real Main Street block (blocks/mainStreet.ts,
 * the city kit) cut to what the window can see (MAIN_STREET_TO_SHOP: its north
 * fronts stand on z 3.7, the road z 6.7..13.7, the far footway to the south fronts
 * on z 16.7), no colliders. It is lit as daylight outside: prelight() bakes a flat
 * sky light into it (its own batches, `ps1BakeGain` dimmed to dusk) and the scene
 * fog eats it from 7 m. The street lamps' lenses share one sodium material that
 * comes on at dusk; one point light under the lamp across the road makes the pool
 * the figure stands in.
 *
 * Flow (data: scenes.json 1_2, dialogue.json 1_2_greet / 1_2_work / texts,
 * tuning.json 1_2_adeyemi (rules + `bench`: the shots and cues), cutscenes.json 1_2_dusk):
 *  1. The bell over the door; Okoye behind the counter (`A_Okoye_Idle`, his jaw on
 *     the dialogue events, his body turning a little toward Leah). The greet
 *     (timer trigger); on "Mrs. Adeyemi's..." the cracked suit screen slides
 *     across the counter (flag 1_2_slid -> objective 1_2_take).
 *  2. Take it (1_2_screen), take it to the bench (1_2_bench, emits 1_2.repair): own
 *     camera, input locked as `tuning:1_2`, the HUD framed (hud.setFramed: the objective
 *     line off the framed shots; the dial hint "MATCH THE TRACE" docked in the top-left
 *     corner carries it), the bench cue "start" glides onto the
 *     bench and the work talk (1_2_work) starts. The script has Leah "(working)"
 *     from her second line: the camera pushes slowly onto the scope while she opens the
 *     unit up ("You ever open one up..."), and the dial goes live as that line ends
 *     (live a line earlier, a matched dial waited 12-15 s on the talk), so
 *     the rest of the talk plays over the tuning (main channel, no lockInput; the speech
 *     duck holds the scope's hiss under it). The bench cues (tuning.json, by line event)
 *     cut it like film: the push onto the scope, then on Okoye's radio click (the sound
 *     she looks up at) a cut to him at three-quarters, turning from the radio to the
 *     window (shot okoyeWindow: 20-35 degrees off his face, the window keying it, a
 *     tungsten rim behind; never a profile), for his quiet line (the dial held);
 *     on "Fix the suit, Leah" he turns to her and the cut goes with his turn (cut on
 *     action, emit 1_2.okoye_turn: shot okoye, three-quarters from her side); then the
 *     cut back to the scope.
 *  3. The hold is capped (TuningState.holdCap) at the scare's threshold until the
 *     talk is over and the burst has played, so the minigame never finishes under
 *     the talk. The scope says why: its hold bar has a notch at the cap
 *     and, matched there, rests on it with the listen lamp breathing (TuningState.
 *     listening): she is listening, the dial is fine. The signal wanders (tuning.json
 *     `drift`, TuningState.drifting: the amber target slides past the tolerance about
 *     every 4 s, with interference snow on the tube as it moves), so the dial asks for a
 *     correction in a steady rhythm through the talk, slowly enough never to be a fight.
 *     The wander settles when the talk ends (DRIFT_EASE). Once the talk is done and the
 *     trace nearly matches: the minigame hushes (tuning `hush` s of near silence: the
 *     clock), the dead suit on the bench starts
 *     to crackle (its last WARN_SEC: sfx.suit.warn, building), then switches itself
 *     on: a static burst that swells in (its own hiss layered with the eaters' suit
 *     static: the same voice; dread, not one of the four jump scares, levelled in
 *     the loudness table), its screen, the lamp dipping, a touch of screen static (reduce
 *     flashing: one soft dip, no flicker, less static). The camera goes with the sound
 *     so the burst is seen: on the crackle the cue "warn" turns off the scope into a two-shot with the
 *     suit in the right third, landing as it bursts; "burst" pushes slowly in on it (no cut
 *     on the hit), the dial is knocked off; "burstEnd" eases back to the scope. Re-tune, lock ("[The hum
 *     steadies]"); "lock" eases out to the bench.
 *  4. The phone buzzes: her phone comes up in her hand (ViewArms A_LeahArms_PhoneRead, the
 *     fingers round the case's edge, clear of the screen) and Peter's text is drawn on its
 *     screen (shop/phoneScreen.ts: a CanvasTexture on the rig's phone_screen, a 3x5 pixel
 *     LCD font); the legible copy is one plate in the subtitle band (hud.showMessage: sender
 *     and words, no second phone on the HUD; at 320x240 the in-hand LCD's letters
 *     are a few game pixels tall, a message arriving rather than reliable copy).
 *     It stays up at least `textMinRead` s (she almost smiles; it had 3 s), then
 *     until the player puts the phone away (Phone or Interact: the prompt says so, docked in
 *     the top-left corner, clear of the handset) or
 *     `textMaxRead` s; the hand held up meanwhile (the take's hold re-entered: PHONE_HOLD_*),
 *     lowered, a held beat on the bench (`textToDusk`), then the cut to dusk.
 *  5. Time skip: cutscene 1_2_dusk. A square-on wide of the window from
 *     the customer side (no yaw or roll, so the frame's bars stay level and plumb at
 *     320x240) pushing in slowly while the day goes to the blue hour (emit 1_2.dusk:
 *     see WINDOW_DUSK; the sodium lamps strike); a cut on the clock's tick, landed by a
 *     cine tone, to a long lens through the glass on the figure standing in the lamp's
 *     pool between two posts, facing the shop (mark figure_dusk), zooming in (a lens
 *     push, no dolly, so the posts never slide across it); the fade to black lands on
 *     the clock's last tick (emit 1_2.end takes the room's beds down under it), half a
 *     second of black, then the next scene in scenes.json order (hard cut under the
 *     black: the next scene fades in itself).
 * Four lights: the window's daylight (Okoye's face key), the batten over the
 * counter, the bench lamp, the street lamp across the road (dusk only).
 *
 * Unreal: the bench direction is DT_TuningShots / DT_TuningCues (a Sequencer of
 * camera cuts keyed on the dialogue line events); the scare is level script.
 */

type V3 = [number, number, number];

// ---- layout (three.js frame) ----
/**
 * The shop's static props are sets.json set `okoye_shop` (placeSet); the scene reads the named
 * rows it drives (`scope`, `bench_lamp`, `radio`, `clock`, `front_door`). Okoye's and the
 * passer-by's marks are scenes.json 1_2 `marks` (okoye, figure_day, figure_dusk), and so is the
 * staging: the suit on the bench (suit_bench), where Leah sits there (bench_seat, Okoye turns to
 * her), the suit screen on the counter where Okoye has it (suit_counter) and where it slides to,
 * the rubber mat (suit_mat). The room's lights are its `lights`; its positioned sounds `sounds`.
 */
const SET = 'okoye_shop';
/** Okoye's own chest and back screens in his shop: on (the window), but turned well down, a little grey. */
const OKOYE_SCREEN = { gain: 0.65, tint: '#b4b8b4' };
/**
 * Okoye's face key, so his face reads from the door (4 m) on 1.2's first frame rather than the
 * scope and the radio dial outshining it: the warm spill of the radio playing on the
 * counter at his left hand (sets.json okoye_shop row `radio`), baked into his own copy of the
 * model (shared/characterLight, model frame: +Z the way he faces, +X his left), so it turns with
 * him as an eye light would. The rig is data: scenes.json 1_2 `characterLights.okoye`
 * (DT_CharacterLights), named by his cast row (`cast.okoye`, DT_Cast). When he clicks the radio
 * off (1.2's bench beat) its share drops to tuning `okoyeKeyRadioOff`: the bench shots carry
 * their own face light. Unreal: a small warm point light on the radio's socket, lighting
 * channel 2 (characters only), dimmed by the same event.
 */

/** The puzzle (tuning.json): its rules and its bench direction (shots, cues). */
const PUZZLE = '1_2_adeyemi';

/**
 * The scene's design numbers: scenes.json 1_2 `tuning` (DT_SceneTuning), read once in load()
 * through tuningValue (`this.tune`); these are the fallbacks (a missing row warns once).
 */
export const OKOYE_TUNE = {
  /** Okoye's face key's share once he has clicked the radio off (ratio of full). */
  okoyeKeyRadioOff: 0.45,
  /** The suit screen sliding across the counter (s). */
  slideSeconds: 0.85,
  /** Okoye turns toward Leah by at most this much either way while she is in the shop's front (deg). */
  okoyeTurnDeg: 34.4,
  /** His look out of the window on his quiet line (yaw, deg: he faces +Z at 0). */
  okoyeWindowYawDeg: -54.4,
  /** Without the bench's turn cue (emit 1_2.okoye_turn): the share of his quiet line he looks at the street (ratio). */
  okoyeGlanceShare: 0.62,
  /** The scare's threshold (of the hold): the hold is capped here until the burst has played (ratio). */
  scareProgress: 0.3,
  /** Between the end of the talk and the earliest burst (s: the cut back to the scope settles). */
  scareAfterTalk: 1.0,
  /** The hush before the burst (s): the minigame and the hum drop, the clock carries it; its last WARN_SEC the suit crackles. */
  hush: 2.1,
  /** How long the suit's screen stays lit (s). */
  burstSeconds: 1.5,
  /** The lock to the phone's buzz (s). */
  lockToBuzz: 1.2,
  /** The buzz to the text on the phone's screen (s: the phone comes up). */
  buzzToText: 0.7,
  /** Peter's text stays up at least this long (s), whatever is pressed (it had 3 s). */
  textMinRead: 4.5,
  /** ...then until the player puts the phone away (Phone / Interact), or by itself after this long (s). */
  textMaxRead: 10,
  /** From the phone going down to the cut to dusk (s): the hand lowering, then a held beat on the bench. */
  textToDusk: 1.4,
};
type OkoyeTune = typeof OKOYE_TUNE;

// ---- Okoye's face per line (FaceExpressions: set as the line starts, held until the next entry) ----
// a dry fondness on the greeting that holds through her comeback, back to work for the suit; the two
// warnings (Halcyon, the window) sad, then neutral again once she is at the bench
const OKOYE_FACE: Readonly<Record<string, FaceExpression>> = {
  '1_2_010_okoye': 'smile',
  '1_2_030_okoye': 'neutral',
  '1_2_060_okoye': 'sad',
  '1_2_080_okoye': 'sad',
};

// ---- her phone in the tail (ViewArms A_LeahArms_PhoneRead: up by 0.68 s, held, lowered from 3.55, gone by 4.4) ----
/** While she reads past the take's hold, it is re-entered at PHONE_HOLD_FROM on reaching PHONE_HOLD_LOOP (the two poses are a millimetre apart). */
const PHONE_HOLD_LOOP = 3.3;
const PHONE_HOLD_FROM = 1.0;
/** Put away: the take is entered here, where the hand starts down. */
const PHONE_LOWER_FROM = 3.45;

// ---- the street (MAIN_STREET_TO_SHOP frame) ----
/** What the window can see of the block (pivots in the shop's frame). */
const STREET_WITHIN = { minX: -16, maxX: 16, minZ: 3.8, maxZ: 26 };
/** The main_street rows left out of the window's view (sets.json row names): Okoye's own storefront is the shop, the kerbside bin would sit dead centre in the window. */
const STREET_SKIP = new Set(['okoye_repair', 'street_bin_okoye']);

// ---- mix (linear volumes; levels in tests/tuning.test.ts and the CLAUDE.md loudness table) ----
export const OKOYE_MIX = {
  hum: 0.07,
  radio: 0.5,
  radioHiss: 0.03,
  street: 0.09,
  clock: 0.22,
  bell: 0.45,
  door: 0.5,
  slide: 0.4,
  radioOff: 0.35,
  /**
   * The suit's burst: dread, not one of the demo's four jump scares. In the
   * hush the dead suit starts to crackle (warn: sfx.suit.warn, WARN_SEC, building from the
   * hush's M ~-41 to ~-27), then it bursts on: its hiss (a 90 ms entry ~8 dB down, swelling
   * over BURST_SWELL) and, fading in under it, the eaters' own suit static (the same voice).
   * Capped at M ~-18 LUFS at the output, over the minigame's bed (~-25), 12 LU and more
   * under the jump-scare sting.
   */
  warn: 0.5,
  burst: 0.58,
  burstBody: 0.25,
  buzz: 0.4,
};
type OkoyeMix = typeof OKOYE_MIX;
/** The scenes.json tuning key of a mix level (`hum` -> `mixHum`, unit ratio). */
export function okoyeMixKey(k: string): string {
  return `mix${k[0].toUpperCase()}${k.slice(1)}`;
}

// ---- light ----
/**
 * Dusk is the blue hour against the shop's warm light: two hues, never one (the
 * whole frame used to go one brown-violet, because the blue was laid over everything at once:
 * a blue ambient and a blue window spot on the nicotine walls, and the post grade's blue
 * shadow tint on every dark pixel). Now the blue lives outside: the street's own batches are
 * tinted (STREET_DUSK_TINT on their material colour, over their dimmed daylight bake), the sky
 * and fog go deep blue (BG_DUSK) and the glass holds it; the window's spot fades to a faint cold
 * edge (WINDOW_DUSK, WINDOW_POWER_DUSK). Inside, the ambient falls to a dim neutral
 * (AMBIENT_DUSK), the batten goes tungsten (BATTEN_DUSK; its day colour and the window's are
 * scenes.json 1_2 lights) and the bench lamp stays on; the post grade is left at the day's.
 * Across the road the sodium lamps strike (a dull red glow at LAMP_STRIKE, then orange at full).
 */
const WINDOW_DUSK = new THREE.Color('#5a6ca8');
const AMBIENT_DUSK = new THREE.Color('#40424c');
const BATTEN_DUSK = new THREE.Color('#ffc890');
const STREET_DUSK_TINT = new THREE.Color(0.46, 0.62, 1.0);
/** Dusk k where the sodium lamps strike, and where they reach full orange. */
const LAMP_STRIKE = 0.5;
const LAMP_FULL = 0.85;
const SODIUM_STRIKE = new THREE.Color(0.55, 0.12, 0.08);
const SODIUM_FULL = new THREE.Color(1.0, 0.62, 0.25);
/*
 * The shell's joins (r2: magenta light leaks at the back wall/ceiling join and the door frames):
 * SM_ShopShell is built face by face, so under the PS1 vertex snap a join could open by a
 * sub-pixel crack and show the sky colour behind the set. The fix is in the source
 * (art/props/build_okoye_shop.py, OVER / BACKING / BEHIND): every face runs 0.1 m past its joins
 * (walls below the floor, above the ceiling and past the corners, floor and ceiling under and over
 * the walls, reveals into the wall), backing faces sit inside the front and back walls (running
 * 2 cm in behind the frames), a closed box of the same surfaces 5 cm behind the floor, ceiling and
 * side walls catches a seam between two tiles, and a board shuts the void behind the (closed)
 * workshop door. A crack shows the shell itself. Nothing in code (it used to be a runtime backer
 * mesh); a 288-view magenta sweep finds no more than the backer let through (L round 2).
 */
const BG_DAY = new THREE.Color('#7d8283');
const BG_DUSK = new THREE.Color('#1b2a52');
const WINDOW_POWER_DUSK = 5;
/**
 * The daylight: a wide spot outside the glass aimed into the shop (no shadow maps,
 * so a point light inside lit the display bay's backs and the wall over the window
 * as if the sun stood in the room). From out here the faces turned to the window
 * (Okoye, the counter's front, the floor) catch it, the bay's sets are backlit, and
 * the cone misses the pavement under it.
 */
// (its pose, cone and power by day: scenes.json 1_2 light 'window'; the batten's, the bench
// lamp's and the street lamp's likewise: the dusk below scales them from those)
/** The street's baked daylight (prelight, linear fraction of albedo) by day; its bake gain at dusk. */
const STREET_SKY = new THREE.Color(0.5, 0.53, 0.57);
const STREET_DUSK_GAIN = 0.3;

const _v = new THREE.Vector3();
const LAMP_GLOW = new THREE.Color('#ffd49a');
const GLASS_DAY = new THREE.Color('#aab2b6');
const GLASS_DUSK = new THREE.Color('#26324e');

function smooth(t: number): number {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}

export default class OkoyeShop extends BaseScene {
  readonly assets = [
    ...this.setAssets(SET, 'main_street'), 'model.prop.scope_knob', 'model.prop.scope_gain_knob', 'model.prop.suit_unit',
    'model.okoye', 'model.figure',
    'amb.shop.hum', 'amb.shop.street', 'amb.shop.radio', 'amb.shop.radio_hiss', 'sfx.shop.clock', 'sfx.shop.clock.tock', 'sfx.shop.bell',
    'sfx.shop.counter_bell', 'sfx.shop.door', 'sfx.shop.slide', 'sfx.shop.set_down', 'sfx.shop.radio_off',
    'sfx.tuning.static', 'sfx.tuning.tone', 'sfx.tuning.tick', 'sfx.tuning.lock', 'sfx.suit.burst', 'sfx.suit.warn', 'sfx.static.suit',
    'sfx.phone.buzz', 'sfx.door.locked', 'sfx.voice.murmur', 'sfx.cine.tone', 'model.arms.leah',
    ...faceAssetIds('okoye'),
  ];

  private radioH: AudioHandle | null = null;
  private radioHissH: AudioHandle | null = null;
  private humH: AudioHandle | null = null;
  private streetH: AudioHandle | null = null;
  private burstBodyH: AudioHandle | null = null;

  // lights and their materials
  private windowLight!: THREE.SpotLight;
  private battenLight!: THREE.PointLight;
  private lampLight!: THREE.PointLight;
  private streetLamp!: THREE.PointLight;
  private glassMat!: THREE.MeshLambertMaterial;
  private tubeMat!: THREE.MeshLambertMaterial;
  private lampMat!: THREE.MeshLambertMaterial;
  private radioMat!: THREE.MeshLambertMaterial;
  private sodiumMat!: THREE.MeshLambertMaterial;
  private sodiumGlow!: THREE.MeshLambertMaterial;
  private ambient: THREE.AmbientLight | null = null;
  // the lights' rest values (scenes.json 1_2 lights), read once
  private readonly windowDay = new THREE.Color(this.lightDef('window').color);
  private readonly windowPower = this.lightDef('window').intensity;
  private readonly battenPower = this.lightDef('batten').intensity;
  private readonly battenDay = new THREE.Color(this.lightDef('batten').color);
  private readonly streetLampPower = this.lightDef('street_lamp').intensity;
  /** The street lamp's dusk level 0..1 (applyDusk). */
  private lampOn = 0;
  /** The day's ambient colour (dusk lerps away from it). */
  private readonly ambientDay = new THREE.Color();
  /** The street batches' bake gains (daylight -> dusk) and their materials (tinted blue at dusk: the scene's own batches). */
  private streetGains: { value: number }[] = [];
  private streetMats: THREE.MeshLambertMaterial[] = [];
  /** While true, prelight() bakes the street's daylight (the street's placements), else the shop's. */
  private bakingStreet = false;

  // actors and moving parts
  /** Okoye's cast row (scenes.json 1_2 cast.okoye: model, mark, fill rig; DT_Cast). */
  private get okoyeCast(): CastMemberDef {
    return this.castMember('okoye') ?? { model: 'model.okoye' };
  }
  private okoye!: THREE.Object3D;
  /** His face (texture-swap expressions on his baked head material; null without variants). */
  private okoyeFace: FaceExpressions | null = null;
  private okoyeYaw = 0;
  private okoyeTurnRate = 1.2;
  /** Okoye's baked face key (characterLights.okoye): its gain, full while the radio plays. */
  private readonly okoyeKey = { value: 1 };
  private glanceUntil = -1;
  private suit!: THREE.Group;
  private suitBody!: THREE.Object3D;
  private suitStatic: THREE.Mesh | null = null;
  private suitStaticMat!: THREE.MeshLambertMaterial;
  private figure!: THREE.Object3D;
  private knob: THREE.Object3D | null = null;
  /** The scope's GAIN knob (the minigame's second control), at the scope's SOCKET_Gain. */
  private gainKnob: THREE.Object3D | null = null;
  /** The shop bell on its spring over the street door (scenes.json 1_2 mark `shop_bell`: SM_ShopFrontDoor's SOCKET_Bell in the room). */
  private readonly bellPos = new THREE.Vector3(...this.mark('shop_bell').pos);
  /** The named rows of the set the scene drives (sets.json okoye_shop) and the marks (scenes.json 1_2). */
  // (required rows: no literal copy to fall back on; tests/sceneDataRefs.test.ts keeps them in sets.json)
  private readonly lampAt: V3 = this.setPos(SET, 'bench_lamp');
  private readonly scopeAt: V3 = this.setPos(SET, 'scope');
  private readonly radioAt: V3 = this.setPos(SET, 'radio');
  private readonly clockAt: V3 = this.setPos(SET, 'clock');
  private readonly okoyeMark = this.mark(this.okoyeCast.mark ?? 'okoye');
  private readonly figureDay = this.mark('figure_day');
  private readonly figureDusk = this.mark('figure_dusk');
  private readonly SUIT_BENCH: V3 = this.mark('suit_bench').pos;
  private readonly BENCH_SEAT: V3 = this.mark('bench_seat').pos;
  private readonly SLIDE_FROM: V3 = this.mark('suit_counter').pos;
  private readonly SLIDE_TO: V3 = this.mark('suit_mat').pos;
  private lampPos = new THREE.Vector3(...this.lampAt);
  private readonly scopePos = new THREE.Vector3(this.scopeAt[0] - 0.09, this.scopeAt[1] + 0.14, this.scopeAt[2] + 0.2);
  private readonly suitPos = new THREE.Vector3(this.SUIT_BENCH[0], this.SUIT_BENCH[1] + 0.14, this.SUIT_BENCH[2] + 0.06);

  // the bench direction (tuning.json `bench`)
  private bench: TuningBenchDef | null = null;
  private shots = new Map<string, ShotKey>();
  /** Per cue: the scene time it fires at, or -1 (not armed). */
  private cueAt: number[] = [];

  // state
  private t = 0;
  private slideT = -1;
  private clockNext = 0;
  private dusk = 0;
  private duskRate = 0;
  private flicker = -1;
  private burstK = 0;
  private readonly cam = new THREE.PerspectiveCamera(50, 4 / 3, 0.05, 60);
  private readonly move = new ShotMover(this.cam);
  private benchCam = false;
  private tuning: TuningMinigame | null = null;
  /** Peter's text on the phone in her hand (made in the tail, freed with the scene). */
  private phoneScreen: PhoneScreen | null = null;
  private running = false;
  /** Design numbers and mix levels (scenes.json 1_2 tuning; OKOYE_TUNE / OKOYE_MIX are the fallbacks), read in load(). */
  private tune: OkoyeTune = { ...OKOYE_TUNE };
  private mix: OkoyeMix = { ...OKOYE_MIX };
  private okoyeTurnMax = 0.6;
  private okoyeWindowYaw = -0.95;
  /** Peter's text: 0 = not up; up (seconds shown) until put away; the phone take's own clock while held up. */
  private reading = false;
  private readT = 0;
  private phoneT = -1;
  /** The prompt to put the phone away is up (for which device: it relabels on a switch). */
  private lowerHint = false;
  private lowerHintPad = false;
  private lowerHintGen = -1;
  /** Resolves the tail's wait on the text: true once put away, false if the scene exits first. */
  private readDone: ((put: boolean) => void) | null = null;
  /** The repair's beats: talk over, the burst played, the tail (text, dusk) started. */
  private tuningOn = false;
  private talkDoneAt = -1;
  private talkOver = false;
  private scared = false;
  private tailStarted = false;

  constructor(ctx: GameContext) {
    super('1_2', ctx);
  }

  private mat<T extends THREE.Material>(m: T): T {
    return this.own(m);
  }

  async load(ctx: GameContext): Promise<void> {
    for (const k of Object.keys(OKOYE_TUNE) as (keyof OkoyeTune)[]) this.tune[k] = this.tuningValue(k, OKOYE_TUNE[k]);
    for (const k of Object.keys(OKOYE_MIX) as (keyof OkoyeMix)[]) this.mix[k] = this.tuningValue(okoyeMixKey(k), OKOYE_MIX[k]);
    this.okoyeTurnMax = THREE.MathUtils.degToRad(this.tune.okoyeTurnDeg);
    this.okoyeWindowYaw = THREE.MathUtils.degToRad(this.tune.okoyeWindowYawDeg);
    this.tuning = new TuningMinigame(ctx, PUZZLE, { at: this.scopePos });
    this.bench = ctx.data.tuning?.puzzles[PUZZLE]?.bench ?? null;
    for (const [name, s] of Object.entries(this.bench?.shots ?? {})) {
      const light = s.light ? { pos: new THREE.Vector3(...s.light.pos), color: new THREE.Color(s.light.color), intensity: s.light.intensity, distance: s.light.distance } : null;
      this.shots.set(name, { pos: new THREE.Vector3(...s.pos), look: new THREE.Vector3(...s.lookAt), fov: s.fov, light });
    }
    this.cueAt = (this.bench?.cues ?? []).map(() => -1);
    this.buildLights();
    this.buildStreet();
    this.buildSet();
    this.okoye = this.addModel(this.okoyeCast.model, this.okoyeMark.pos, this.okoyeMark.yaw, { collide: true, name: 'okoye' });
    this.playIdle(this.okoye);
    bakeCharacterLight(this.okoye, this.characterLight(this.okoyeCast.light ?? 'okoye'), (m, g) => this.ownGeometry(m, g), (m) => this.own(m), this.okoyeKey);
    this.okoyeFace = FaceExpressions.for(this.okoye, this.ctx.assets, { inPlace: true });
    // his own suit's screens, worn low indoors (OKOYE_SCREEN): his face is the subject of the greeting, and
    // his chest screen must not read as the unit he slides over (the unit lies off to his side,
    // marks suit_counter -> suit_mat)
    this.okoye.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, OKOYE_SCREEN.gain, OKOYE_SCREEN.tint);
    });
    this.buildSuit();
    this.buildPhoneWarm();
    this.tuning!.knob = this.knob;
    this.tuning!.gainKnob = this.gainKnob;
    this.flushProps();
  }

  private scopeMat!: THREE.MeshLambertMaterial;

  /** The shop kit's atlas (T_OkoyeShop_D), from the door's cached model (null with a placeholder). */
  private kitAtlas(): THREE.Texture | null {
    let atlas: THREE.Texture | null = null;
    this.ctx.assets.getModel('model.prop.shop_front_door').traverse((o) => {
      const m = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.MeshLambertMaterial) : null;
      if (!atlas && m && !Array.isArray(m) && m.map && !o.name.startsWith('emit_')) atlas = m.map;
    });
    return atlas;
  }

  private buildSet(): void {
    this.glassMat = this.mat(createPS1Material({ color: '#000000', emissive: '#aab2b6', transparent: true, opacity: 0.3 }));
    // the panes read the kit's atlas as their emissive map (its R_PANE: a wiped middle, street grime
    // thick along the bottom rail and in the corners, rain runs, a palm print by the door's handle),
    // so the glass is there to see, the street through it (Unreal: M_ShopGlass, T_OkoyeShop_D as the
    // emissive mask). The texture is the asset cache's shared one: never disposed here.
    const atlas = this.kitAtlas();
    if (atlas) {
      this.glassMat.emissiveMap = atlas;
      this.glassMat.needsUpdate = true;
    }
    this.tubeMat = this.mat(createPS1Material({ color: '#000000', emissive: '#d4e0d4', noSnap: true }));
    this.lampMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffd49a', noSnap: true }));
    this.radioMat = this.mat(createPS1Material({ color: '#000000', emissive: '#e8a050' }));
    this.scopeMat = this.mat(createPS1Material({ color: '#000000', emissive: '#ffffff' }));
    // the scope's tube shows its own canvas (TuningScope), not the atlas: set before placeProp so it is kept
    this.scopeMat.emissiveMap = this.tuning!.scope.texture;

    // the set (sets.json okoye_shop): the level kit in room space, the furniture, Okoye's history on
    // the wall behind him (the rig-days photo, the calendar, the clock), the backlog of suits brought
    // in and not yet looked at (screens dead: dim glass), the bench with its scope (the tube is the
    // minigame) and lamp
    const deadGlass = this.mat(createPS1Material({ color: '#000000', emissive: '#4a5250' }));
    const placed = this.placeSet(SET, {
      emit: { glass: this.glassMat, tube: this.tubeMat, radio: this.radioMat, dead_glass: deadGlass, lamp: this.lampMat, scope: this.scopeMat },
    });
    const lp = placed.get('bench_lamp')?.sockets.get('Light');
    if (lp) this.lampPos.copy(lp);
    this.lampLight.position.copy(this.lampPos);
    const dial = placed.get('scope')?.sockets.get('Dial');
    if (dial) {
      this.knob = this.addModel('model.prop.scope_knob', [dial.x, dial.y, dial.z], 0);
    }
    const gain = placed.get('scope')?.sockets.get('Gain');
    if (gain) this.gainKnob = this.addModel('model.prop.scope_gain_knob', [gain.x, gain.y, gain.z], 0);
  }

  /** Mrs. Adeyemi's suit: one object, on the counter, in Leah's hands (hidden), then on the bench. */
  private buildSuit(): void {
    this.suit = new THREE.Group();
    this.suitBody = this.ctx.assets.getModel('model.prop.suit_unit');
    this.suit.add(this.suitBody);
    this.scene.add(this.suit);
    // the static it bursts into: a copy of its screen with UVs over the whole static texture
    let screen: THREE.Mesh | null = null;
    this.suitBody.traverse((o) => {
      if (!screen && (o as THREE.Mesh).isMesh && o.name.startsWith('emit_screen')) screen = o as THREE.Mesh;
    });
    this.suitStaticMat = this.mat(createStaticMaterial('#e8eef0', 1.1));
    if (screen) {
      const src = screen as THREE.Mesh;
      const st = new THREE.Mesh(undefined, this.suitStaticMat);
      const geo = this.ownGeometry(st, src.geometry.clone());
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
      if (uv) {
        let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
        for (let i = 0; i < uv.count; i++) {
          u0 = Math.min(u0, uv.getX(i));
          u1 = Math.max(u1, uv.getX(i));
          v0 = Math.min(v0, uv.getY(i));
          v1 = Math.max(v1, uv.getY(i));
        }
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - u0) / Math.max(1e-6, u1 - u0), (uv.getY(i) - v0) / Math.max(1e-6, v1 - v0));
        uv.needsUpdate = true;
      }
      st.position.copy(src.position);
      st.quaternion.copy(src.quaternion);
      st.scale.copy(src.scale);
      st.translateZ(0.002);
      st.visible = false;
      src.parent?.add(st);
      this.suitStatic = st;
    }
    this.layFlat(this.SLIDE_FROM, 0.3);
  }

  /** The suit lying screen-up on the counter at `p`, turned by `yaw`. */
  private layFlat(p: V3 | THREE.Vector3, yaw: number): void {
    if (Array.isArray(p)) this.suit.position.set(p[0], p[1], p[2]);
    else this.suit.position.copy(p);
    this.suit.rotation.set(0, yaw, 0);
    // pivot at its base centre, screen to +Z: tip it onto its back
    this.suitBody.rotation.set(-Math.PI / 2, 0, 0);
    this.suitBody.position.set(0, 0.06, 0.135);
  }

  /** The suit standing on the bench, screen to Leah. */
  private standOnBench(): void {
    this.suit.position.set(...this.SUIT_BENCH);
    this.suit.rotation.set(0, 0.12, 0);
    this.suitBody.rotation.set(-0.08, 0, 0);
    this.suitBody.position.set(0, 0, 0);
    this.suitBody.visible = true;
    this.suit.visible = true;
  }

  /**
   * Main Street through the window: the city block cut to the window's view (no
   * colliders: Leah never goes out in 1.2), baked with daylight into batches of its
   * own (flushed here, before the shop's props, so dusk can dim them alone). The
   * lamps' lenses take the sodium material; the passer-by stands on the far footway.
   */
  private buildStreet(): void {
    this.sodiumMat = this.mat(createPS1Material({ color: '#000000', emissive: '#000000', noSnap: true }));
    this.bakingStreet = true;
    // the block (sets.json main_street) moved into the shop's frame, cut to the window's view, no
    // colliders; Okoye's own storefront is the shop, and the bin on our kerb would sit dead centre
    // in the window: both stay out of this view
    this.placeSet('main_street', {
      ...MAIN_STREET_TO_SHOP,
      within: STREET_WITHIN,
      collide: false,
      filter: (p) => !p.name || !STREET_SKIP.has(p.name),
      emit: { lamp: this.sodiumMat },
    });
    const batches = this.flushProps();
    this.bakingStreet = false;
    for (const b of batches) {
      const g = (b.material as THREE.Material).userData.ps1BakeGain as { value: number } | undefined;
      if (g) this.streetGains.push(g);
      if ((b.material as THREE.MeshLambertMaterial).isMeshLambertMaterial) this.streetMats.push(b.material as THREE.MeshLambertMaterial);
    }
    // the sodium pool under the lamp across the road (a soft decal on the road and the footway)
    this.sodiumGlow = this.mat(createGlowMaterial('#ffb050', 0, false, 'radial'));
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), this.sodiumGlow);
    this.ownGeometry(pool, pool.geometry);
    pool.rotation.x = -Math.PI / 2;
    const head = this.lightDef('street_lamp').pos ?? [0, 0, 0];
    pool.position.set(head[0], 0.012, head[2] + 0.9);
    this.scene.add(pool);
    // the passer-by: a suited figure standing across the street, too still
    this.figure = this.addModel('model.figure', this.figureDay.pos, this.figureDay.yaw);
    this.playIdle(this.figure);
  }

  private buildLights(): void {
    for (const c of this.scene.children) if ((c as THREE.AmbientLight).isAmbientLight) this.ambient = c as THREE.AmbientLight;
    // scenes.json 1_2 lights: the daylight's spot through the window, the batten, the bench lamp
    // (moved onto its Light socket once the set is placed), the lamp across the road (off by day)
    const lights = this.addLights(this.def.lights);
    this.windowLight = lights.get('window') as THREE.SpotLight;
    this.battenLight = lights.get('batten') as THREE.PointLight;
    this.lampLight = lights.get('lamp') as THREE.PointLight;
    this.streetLamp = lights.get('street_lamp') as THREE.PointLight;
    this.streetLamp.intensity = 0;
  }

  /**
   * Baked light (placeProp vertices). The street: flat daylight from the sky (more on
   * faces turned up, a little less on the fronts), dimmed to dusk by its bake gain.
   * The shop: the daylight's pool inside the window and the door, the bench lamp's
   * warm pool.
   */
  protected prelight(x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    if (this.bakingStreet) {
      const sky = 0.62 + 0.38 * Math.max(0, ny) - 0.18 * Math.max(0, -ny);
      // the underside of the scaffold and canopies, and the fronts low in the street, in a little shade
      const low = y < 2.5 ? 0.88 + 0.12 * (y / 2.5) : 1;
      out.set(STREET_SKY.r * sky * low, STREET_SKY.g * sky * low, STREET_SKY.b * sky * low);
      return out;
    }
    void nx;
    // window light falling into the shop (floor and the faces turned to it)
    const toWin = Math.max(0, nz * 0.7 + ny * 0.5);
    const dz = 3.5 - z;
    if (dz > -0.3 && x > -2.9 && x < 2.4) {
      const fall = Math.max(0, 1 - dz / 4.2) * toWin * (y < 2.4 ? 1 : 0.4);
      out.set(0.08 * fall, 0.09 * fall, 0.1 * fall);
    }
    // the bench lamp's pool on the bench top and the pegboard
    const lx = x - this.lampAt[0] - 0.25;
    const ly = y - 0.95;
    const lz = z - this.lampAt[2];
    const d2 = lx * lx + ly * ly * 2 + lz * lz;
    if (d2 < 0.9) {
      const k = (1 - d2 / 0.9) * 0.1 * Math.max(0.2, ny);
      out.x += k;
      out.y += k * 0.72;
      out.z += k * 0.42;
    }
    return out;
  }

  /**
   * What her hands take in this scene (SceneManager warms only these for the arms' overlay): the
   * suit unit (holdOnGrab at the Take), and the phone's text screen: the rig's `phone_screen`
   * wearing PhoneScreen's material, so nothing links a program or uploads its canvas when
   * Peter's text comes up. The rig itself is built by ViewArms at its first show, so the warm-up
   * stands in a skinned copy of the screen from the arms asset (phoneWarm: same geometry, same
   * material object, so the same program and the same texture), freed with the scene.
   */
  heldProps(): readonly THREE.Object3D[] {
    if (!this.suitBody) return [this.scene];
    return this.phoneWarm ? [this.suitBody, this.phoneWarm] : [this.suitBody];
  }

  /** The arms asset's `phone_screen` (a fresh clone's) dressed in the PhoneScreen material, for heldProps() only: never in the scene. */
  private phoneWarm: THREE.Object3D | null = null;

  private buildPhoneWarm(): void {
    const screen = (this.phoneScreen ??= new PhoneScreen());
    if (!this.ctx.assets.isLoaded('model.arms.leah') || this.ctx.assets.isPlaceholder('model.arms.leah')) return;
    const rig = this.ctx.assets.getModel('model.arms.leah');
    let mesh: THREE.Mesh | null = null;
    rig.traverse((o) => {
      if (!mesh && (o as THREE.Mesh).isMesh && o.name === 'phone_screen') mesh = o as THREE.Mesh;
    });
    if (!mesh) return;
    (mesh as THREE.Mesh).material = screen.material;
    rig.updateMatrixWorld(true);
    this.phoneWarm = rig;
    // the clone's other meshes keep the cache's shared materials (already warmed with the arms); only the screen is drawn
    rig.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o !== mesh) o.visible = false;
    });
  }

  /** The text's screen on the rig (made here, before the warm-up: its program and canvas are ready under the load's black). */
  armsMaterials(): readonly { part: string; material: THREE.Material }[] {
    const screen = (this.phoneScreen ??= new PhoneScreen());
    return [{ part: 'phone_screen', material: screen.material }];
  }

  // =====================================================================
  // runtime
  // =====================================================================

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.okoyeKey.value = 1;
    this.registerSpeaker('okoye', this.okoye, 1.3);
    this.okoyeFace?.set('neutral');
    const a = ctx.audio;
    this.t = 0;
    this.running = false;
    this.benchCam = false;
    this.tuningOn = false;
    this.talkDoneAt = -1;
    this.talkOver = false;
    this.scared = false;
    this.tailStarted = false;
    this.glanceUntil = -1;
    this.okoyeTurnRate = 1.2;
    this.reading = false;
    this.readT = 0;
    this.phoneT = -1;
    this.shotId = null;
    this.lowerHint = false;
    this.dusk = 0;
    this.duskRate = 0;
    this.flicker = -1;
    this.burstK = 0;
    this.slideT = -1;
    for (let i = 0; i < this.cueAt.length; i++) this.cueAt[i] = -1;
    this.releaseShotLight();
    // the day's look, which dusk lerps away from
    this.ambientDay.set(this.def.environment?.ambient.color ?? '#5c646c');
    this.applyDusk(0);
    // the beds (scenes.json 1_2 sounds; the radio's at its row): stopped as the scene exits (BaseScene.loop)
    const hum = this.soundAt('hum');
    const street = this.soundAt('street');
    this.humH = this.loop(hum.sound, { volume: this.mix.hum, position: _v.set(...hum.pos), refDistance: hum.refDistance, noCaption: true });
    this.radioH = this.loop('amb.shop.radio', { volume: this.mix.radio, position: _v.set(this.radioAt[0], this.radioAt[1] + 0.15, this.radioAt[2]), refDistance: 1.2, rate: 1.06, offset: Math.random() * 4 });
    this.radioHissH = this.loop('amb.shop.radio_hiss', { volume: this.mix.radioHiss, position: _v.set(this.radioAt[0], this.radioAt[1] + 0.15, this.radioAt[2]), refDistance: 1.2, noCaption: true });
    this.streetH = this.loop(street.sound, { volume: this.mix.street, position: _v.set(...street.pos), refDistance: street.refDistance, noCaption: true, occlusion: true });
    this.streetH.setOcclusion(1, 0);
    this.clockNext = 0.5;

    const fresh = !ctx.flags.get('1_2_slid');
    // the shop door closing behind her: the bell on its spring (not behind the title card)
    if (!ctx.scenes.entry?.backdrop) {
      const door = this.soundAt('door');
      a.play(door.sound, { volume: this.mix.door, position: _v.set(...door.pos), refDistance: door.refDistance, noCaption: true });
      a.play('sfx.shop.bell', { volume: this.mix.bell, position: this.bellPos, refDistance: 2 });
    }
    // restore the suit where the flags put it
    if (ctx.flags.get('1_2_taken')) this.suit.visible = false;
    else if (!fresh) this.layFlat(this.SLIDE_TO, -0.15);
    else this.layFlat(this.SLIDE_FROM, 0.3);
    this.figure.visible = true;
    this.figure.position.set(...this.figureDay.pos);
    this.okoye.visible = true;

    this.on('dialogue:line', ({ id }) => {
      const face = OKOYE_FACE[id];
      if (face) this.okoyeFace?.set(face);
      if (id === '1_2_030_okoye' && this.slideT < 0 && !ctx.flags.get('1_2_slid')) this.startSlide();
      if (id === '1_2_080_okoye' && this.glanceUntil < Infinity) {
        // his quiet line: a look out at the street first, then he turns to her for "Fix the suit, Leah."
        // (the bench's turn cue times it: emit 1_2.okoye_turn; this share of the line is the fallback)
        const line = this.lineDef(id);
        this.glanceUntil = this.t + (line ? DialogueSystem.durationFor(line) : 5) * this.tune.okoyeGlanceShare;
      }
      this.armCues('line', id);
    });
    this.on('dialogue:lineEnd', ({ id }) => {
      if (id === '1_2_080_okoye') {
        this.glanceUntil = -1;
        this.okoyeFace?.set('neutral');
      }
      this.armCues('lineEnd', id);
    });
    // the greet cut short before "Mrs. Adeyemi's...": the suit still slides over (never stranded)
    this.on('dialogue:sequenceEnd', ({ id }) => {
      if (id === '1_2_greet' && this.alive && this.slideT < 0 && !ctx.flags.get('1_2_slid')) this.startSlide();
    });
    this.on('interact:use', ({ id }) => {
      if (id !== '1_2_screen') return;
      // her hands take it off the counter (ViewArms A_LeahArms_TakeScreen, scenes.json "arms"); without the rig it just goes
      if (ctx.player.arms.ready('A_LeahArms_TakeScreen')) ctx.player.arms.holdOnGrab(this.suitBody, 'SOCKET_Screen', 'hide');
      else this.suit.visible = false;
    });
    this.on('custom', ({ event, payload }) => {
      if (event === '1_2.repair') void this.repair();
      else if (event === '1_2.radio_off') this.radioOff(true);
      else if (event === '1_2.okoye_turn') this.glanceUntil = -1;
      else if (event === '1_2.dusk') {
        const s = (payload as { seconds?: number } | undefined)?.seconds ?? 6;
        this.duskRate = 1 / Math.max(0.1, s);
        this.okoye.visible = false;
        this.figure.position.set(...this.figureDusk.pos);
        this.figure.rotation.y = THREE.MathUtils.degToRad(this.figureDusk.yaw); // facing the shop's window
        this.figure.visible = true;
      } else if (event === '1_2.end') {
        // the room goes with the picture: the beds fade into the held black (the clock carries it)
        const s = (payload as { seconds?: number } | undefined)?.seconds ?? 2;
        this.humH?.setVolume(0, s);
        this.streetH?.setVolume(0, s);
        this.radioH?.setVolume(0, s);
        this.radioHissH?.setVolume(0, s);
      }
    });
  }

  private lineDef(id: string) {
    const seqs = this.ctx.data.dialogue.sequences;
    for (const k in seqs) {
      const lines = seqs[k].lines;
      for (let i = 0; i < lines.length; i++) if (lines[i].id === id) return lines[i];
    }
    return null;
  }

  private startSlide(): void {
    this.slideT = 0;
    this.ctx.audio.play('sfx.shop.slide', { volume: this.mix.slide, position: _v.set(this.SLIDE_FROM[0], 1.0, this.SLIDE_FROM[2]), refDistance: 1.5 });
  }

  /**
   * Okoye clicks the radio off: the shop goes quiet for his quiet line. With `glance` (the bench's
   * cut on the click) he turns from the radio to the window and holds the look until his turn to her
   * (emit 1_2.okoye_turn, or the end of his line).
   */
  private radioOff(glance = false): void {
    if (!this.radioH) return;
    if (glance) this.glanceUntil = Infinity;
    this.ctx.audio.play('sfx.shop.radio_off', { volume: this.mix.radioOff, position: _v.set(this.radioAt[0], this.radioAt[1] + 0.15, this.radioAt[2]), refDistance: 1.5 });
    this.radioH.stop({ fade: 0.08 });
    this.radioHissH?.stop(0.08);
    this.radioH = this.radioHissH = null;
    this.radioMat.emissive.set('#000000');
    this.okoyeKey.value = this.tune.okoyeKeyRadioOff;
    // the cut lands on him already half-turned from the radio toward the window (the turn finishes in shot)
    if (glance) this.okoyeYaw = this.okoyeWindowYaw + 0.25;
    this.okoyeTurnRate = 2.2;
  }

  // ---- the bench direction: cues armed by moments, fired in order on game time ----

  /** Arm every cue for this moment (and line) to fire after its delay. */
  private armCues(on: TuningCueOn, line?: string): void {
    const cues = this.bench?.cues;
    if (!cues || !this.running) return;
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i];
      if (c.on === on && (c.line ?? undefined) === line) this.cueAt[i] = this.t + (c.delay ?? 0);
    }
  }

  private runCues(): void {
    const cues = this.bench?.cues;
    if (!cues) return;
    for (let i = 0; i < cues.length; i++) {
      if (this.cueAt[i] < 0 || this.t < this.cueAt[i]) continue;
      this.cueAt[i] = -1;
      this.runCue(cues[i]);
    }
  }

  private runCue(c: TuningCueDef): void {
    if (c.shot) {
      const s = this.shots.get(c.shot);
      if (s) {
        this.move.to(s, c.move ?? 0, c.ease ?? 'inOut');
        this.shotId = c.shot;
      }
    }
    const tune = this.tuning;
    if (c.dial && tune) {
      if (c.dial === 'start') this.startTuning();
      else if (c.dial === 'hold') tune.state.frozen = true;
      else if (!this.scareRunning) tune.state.frozen = false;
    }
    if (c.emit) this.ctx.events.emit('custom', { event: c.emit });
  }

  private scareRunning = false;
  /** The bench shot the camera is on or moving to (tuning.json shots; null before the bench). Read by the smoke test. */
  shotId: string | null = null;

  /** The dial goes live: sound, hint, objective; the hold capped until the burst has played. */
  private startTuning(): void {
    const tune = this.tuning;
    if (!tune || this.tuningOn || !this.alive) return;
    this.tuningOn = true;
    this.ctx.objectives.set('1_2_tune');
    tune.state.holdCap = tune.state.def.hold * this.tune.scareProgress;
    // while the talk runs the signal wanders (tuning.json drift), so a quick match never sits on a
    // frozen trace: the player keeps correcting; it settles when the talk is over
    tune.state.drifting = !this.talkOver;
    tune.start();
  }

  /** The repair: bench framing, the talk over the tuning, the scare, then the tail (text, dusk). */
  private async repair(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const ctx = this.ctx;
    ctx.input.lock('tuning:1_2', { move: true, look: true });
    ctx.player.controlsCamera = false;
    // from her eyes: the "start" cue glides onto the bench
    this.move.from(ctx.player.camera, ctx.player.camera.fov);
    // the bench shots' face light: the street lamp's light, idle by day (it is the lamp's pool at dusk)
    this.move.useLight(this.streetLamp);
    ctx.activeCamera = this.cam;
    this.benchCam = true;
    // the bench shots are framed close-ups: the objective line steps aside (the dial hint, docked in the corner, says what to do)
    ctx.hud.setFramed(true);
    this.armCues('start');
    this.standOnBench();
    this.figure.visible = false; // the passer-by is gone when she next looks
    if (!(await this.wait(1.4))) return;

    // the work talk: Leah opening the unit up, Okoye from the counter; the dial goes live on its cue
    await ctx.dialogue.play('1_2_work');
    if (!this.alive) return;
    this.talkDoneAt = this.t;
    this.talkOver = true;
    if (this.tuning) this.tuning.state.drifting = false; // the signal settles: now it can be held
    this.startTuning(); // without a "dial: start" cue, the tuning starts when the talk ends
    this.radioOff(); // without the cue that clicks it off, the radio goes when the talk ends
  }

  /** The bench suit switches itself on: a hush, then the burst on a cut to it. False if the scene ended. */
  private async scare(tune: TuningMinigame): Promise<boolean> {
    const ctx = this.ctx;
    this.scareRunning = true;
    tune.state.frozen = true;
    tune.level = 0.08;
    this.humH?.setVolume(this.mix.hum * 0.3, 0.6);
    if (!(await this.wait(this.tune.hush - WARN_SEC))) return false;
    // the warning: the dead suit on the bench starts to crackle in the silence, building into the burst;
    // her look goes with the sound (cue "warn": the camera turns off the scope into a two-shot, the
    // suit in the right third, landing as it bursts, so the burst is seen, not only captioned)
    ctx.audio.play('sfx.suit.warn', { volume: this.mix.warn, position: this.suitPos, refDistance: 1.2 });
    this.armCues('warn');
    if (!(await this.wait(WARN_SEC))) return false;
    // the burst: in frame already (no cut on the sound: it swells in, dread, not a sting); cue "burst" pushes in on it
    const calm = ctx.settings.get('reduceFlashing');
    ctx.audio.play('sfx.suit.burst', { volume: this.mix.burst, position: this.suitPos, refDistance: 1.2 });
    this.burstBodyH = ctx.audio.play('sfx.static.suit', { volume: this.mix.burstBody, position: this.suitPos, refDistance: 1.2, noCaption: true, offset: Math.random() * 2, fadeIn: BURST_SWELL });
    this.armCues('burst');
    this.screenGain(this.suitStaticMat, calm ? 0.7 : 1.1);
    if (this.suitStatic) this.suitStatic.visible = true;
    this.flicker = 0;
    this.burstK = calm ? 0.12 : 0.32;
    tune.knock(0.2);
    if (!(await this.wait(this.tune.burstSeconds))) return false;
    // it dies; the look eases back to the scope (cue "burstEnd"), the trace thrown off
    this.burstBodyH?.stop(0.12);
    this.burstBodyH = null;
    if (this.suitStatic) this.suitStatic.visible = false;
    this.armCues('burstEnd');
    this.scareRunning = false;
    tune.state.frozen = false;
    tune.state.holdCap = Infinity;
    tune.level = 1;
    this.humH?.setVolume(this.mix.hum, 1.5);
    return true;
  }

  /**
   * The lock: the text, then the time skip to dusk and the next scene. Paced so the beat
   * never goes dead (7 s of a held bench shot): the bench settles (cue "lock"),
   * the phone buzzes, the text is up while the camera drifts back with her (cue "text": she
   * almost smiles): at least `textMinRead` s, then until she puts the phone away (the prompt:
   * Phone / Interact) or `textMaxRead` s (update(): readText), the phone goes down, a held beat
   * (`textToDusk`), and the dusk shot cuts in.
   */
  private async tail(): Promise<void> {
    const ctx = this.ctx;
    const tune = this.tuning!;
    tune.stop(0.8);
    ctx.objectives.clear();
    this.armCues('lock');
    if (!(await this.wait(this.tune.lockToBuzz))) return;

    // the phone buzzes: Peter
    const text = ctx.data.dialogue.texts?.['1_2_text_peter'];
    ctx.audio.play('sfx.phone.buzz', { volume: this.mix.buzz });
    // her phone comes up into the bench shot (ViewArms A_LeahArms_PhoneRead: up by buzzToText, held while she reads)
    ctx.player.arms.show('leah', { camera: this.cam });
    // the message is on the phone in her hand (PhoneScreen on the rig's phone_screen): the envelope as it
    // comes up, the words once it is read; a message plate in the subtitle band carries the same words legibly
    const from = text ? ctx.data.dialogue.speakers[text.from]?.name ?? text.from.toUpperCase() : '';
    const screen = (this.phoneScreen ??= new PhoneScreen());
    screen.attach(ctx.player.arms.part('phone_screen'));
    screen.notify(from, ctx.data.ui.hud.phoneMessage);
    this.playPhone(0);
    if (!(await this.wait(this.tune.buzzToText))) return;
    if (text) {
      screen.open(from, text.text);
      ctx.hud.showMessage(from, text.text);
    }
    this.armCues('text');
    // held up while she reads: at least textMinRead, then until put away (update: readText)
    this.reading = true;
    this.readT = 0;
    if (!(await new Promise<boolean>((res) => (this.readDone = res)))) return;
    if (!this.alive) return;
    ctx.hud.hideMessage();
    if (!(await this.wait(this.tune.textToDusk))) return;

    // time skip to dusk: the held shot of the window, then on. The street lamp's light goes back to its pool.
    this.releaseShotLight();
    ctx.input.unlock('tuning:1_2');
    this.benchCam = false;
    ctx.hud.setFramed(false);
    const played = await ctx.cutscenes.play('1_2_dusk');
    if (!this.alive || !played) return;
    void this.advance({ fadeOut: 0 });
  }

  /** Her phone take from `from` s in (0: it comes up); at its end the arms go and the screen comes off the rig. */
  private playPhone(from: number): void {
    const arms = this.ctx.player.arms;
    if (!arms.has('A_LeahArms_PhoneRead')) {
      this.phoneT = -1;
      return;
    }
    this.phoneT = from;
    const screen = this.phoneScreen;
    void arms.play('A_LeahArms_PhoneRead', { then: 'hide', from }).then((done) => {
      // re-entered (the hold, the put-away) resolves false: only the take's real end takes the screen off
      if (!done) return;
      this.phoneT = -1;
      screen?.detach();
    });
  }

  /**
   * Peter's text while it is up: the hand held up (the take's hold re-entered), the
   * put-away prompt from `textMinRead` (Phone or Interact; the bound key, or the pad button), put
   * away on a press or at `textMaxRead`: the take goes on into the lowering and the tail moves on.
   */
  private readText(dt: number, ctx: GameContext): void {
    if (this.phoneT >= 0) this.phoneT += dt;
    if (!this.reading) return;
    this.readT += dt;
    const open = this.readT >= this.tune.textMinRead;
    if (open) {
      const pad = ctx.input.lastDevice === 'gamepad';
      if (!this.lowerHint || pad !== this.lowerHintPad || padGlyphGeneration() !== this.lowerHintGen) {
        this.lowerHint = true;
        this.lowerHintPad = pad;
        this.lowerHintGen = padGlyphGeneration();
        const key = pad ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('phone')) : keyLabel(ctx.settings.binding('phone'));
        // docked top-left, clear of the phone in her hand (centred, it covered the handset)
        ctx.hud.setPrompt(ctx.data.ui.hud.phoneLower, key, { dock: 'corner' });
      }
    }
    if ((open && (ctx.input.wasPressed('phone') || ctx.input.wasPressed('interact'))) || this.readT >= this.tune.textMaxRead) {
      this.reading = false;
      this.lowerHint = false;
      ctx.hud.setPrompt(null);
      if (this.phoneT >= 0 && this.phoneT < PHONE_LOWER_FROM) this.playPhone(PHONE_LOWER_FROM);
      const done = this.readDone;
      this.readDone = null;
      done?.(true);
    } else if (this.phoneT >= PHONE_HOLD_LOOP) this.playPhone(PHONE_HOLD_FROM);
  }

  /** The bench shots give the street lamp's light back: off, at the lamp across the road. */
  private releaseShotLight(): void {
    this.move.releaseLight();
    const L = this.lightDef('street_lamp');
    applyLight(this.streetLamp, L);
    this.streetLamp.intensity = this.streetLampPower * this.lampOn;
  }

  update(dt: number, ctx: GameContext): void {
    this.t += dt;
    // Okoye (his jaw follows his lines: registerSpeaker): a slow turn toward Leah (at the bench: all the way round to her,
    // with a look out of the window on his quiet line)
    let want: number;
    if (this.running) {
      want = this.t < this.glanceUntil ? this.okoyeWindowYaw : Math.atan2(this.BENCH_SEAT[0] - this.okoyeMark.pos[0], this.BENCH_SEAT[2] - this.okoyeMark.pos[2]);
    } else {
      const p = ctx.player.position;
      want = THREE.MathUtils.clamp(Math.atan2(p.x - this.okoyeMark.pos[0], p.z - this.okoyeMark.pos[2]), -this.okoyeTurnMax, this.okoyeTurnMax);
    }
    this.okoyeYaw += (want - this.okoyeYaw) * Math.min(1, dt * this.okoyeTurnRate);
    this.okoye.rotation.y = this.okoyeYaw;

    // the suit sliding across the counter
    if (this.slideT >= 0) {
      this.slideT += dt;
      const k = Math.min(1, this.slideT / this.tune.slideSeconds);
      const e = 1 - (1 - k) * (1 - k) * (1 - k);
      this.suit.position.set(this.SLIDE_FROM[0] + (this.SLIDE_TO[0] - this.SLIDE_FROM[0]) * e, this.SLIDE_FROM[1], this.SLIDE_FROM[2] + (this.SLIDE_TO[2] - this.SLIDE_FROM[2]) * e);
      this.suit.rotation.y = 0.3 - 0.45 * e;
      if (k >= 1) {
        this.slideT = -1;
        ctx.flags.set('1_2_slid', true);
      }
    }

    // the clock (the dusk cutscene ticks it itself, louder, into the black)
    if (this.t >= this.clockNext) {
      this.clockNext += 1;
      // tick, then tock (two takes of the escapement), each varied a little per play (assets.json "vary")
      if (this.duskRate <= 0) ctx.audio.play(this.clockNext % 2 < 1 ? 'sfx.shop.clock' : 'sfx.shop.clock.tock', { volume: this.mix.clock, position: _v.set(this.clockAt[0], this.clockAt[1], this.clockAt[2]), refDistance: 1.5, noCaption: true });
    }

    // the bench: its cues, the camera, the minigame and its beats (checked every frame, no polling)
    if (this.running) this.runCues();
    this.readText(dt, ctx);
    if (this.benchCam) this.move.update(dt);
    const tune = this.tuning;
    if (tune) {
      tune.update(dt);
      if (this.tuningOn && !this.tailStarted) {
        const st = tune.state;
        if (!this.scared) {
          const near = st.progress >= this.tune.scareProgress - 1e-6 || (st.match > 0.97 && st.held > 0.25);
          if (near && !st.frozen && st.driftOffset === 0 && this.talkDoneAt >= 0 && this.t >= this.talkDoneAt + this.tune.scareAfterTalk && this.move.done) {
            this.scared = true;
            void this.scare(tune);
          }
        } else if (st.done) {
          this.tailStarted = true;
          void this.tail();
        }
      }
    }

    // the burst's lamp flicker (reduce flashing: one soft dip), the screen static
    let lamp = 1;
    if (this.flicker >= 0) {
      this.flicker += dt;
      const f = this.flicker;
      if (ctx.settings.get('reduceFlashing')) lamp = 1 - 0.4 * Math.sin(Math.min(1, f / 1.2) * Math.PI);
      else lamp = f < 1.1 ? (Math.sin(f * 41) > 0.2 ? 0.25 : 1) * (0.6 + 0.4 * Math.min(1, f / 1.1)) : 1;
      if (f > 1.4) this.flicker = -1;
    }
    this.lampLight.intensity = this.lightDef('lamp').intensity * lamp;
    this.lampMat.emissive.copy(LAMP_GLOW).multiplyScalar(lamp);
    if (this.burstK > 0) {
      this.burstK = Math.max(0, this.burstK - dt * 0.3);
      ctx.renderer.setStatic('1_2.suit', this.burstK);
    }

    // dusk
    if (this.duskRate > 0 && this.dusk < 1) {
      this.dusk = Math.min(1, this.dusk + dt * this.duskRate);
      this.applyDusk(smooth(this.dusk));
    }
  }

  /**
   * Day (0) to dusk (1), the blue hour: the window light cools and dies, the room's batten
   * takes over warm, the street sinks into blue and the sodium lamps strike (see WINDOW_DUSK).
   */
  private applyDusk(k: number): void {
    const wp = this.windowPower;
    this.windowLight.color.copy(this.windowDay).lerp(WINDOW_DUSK, k);
    this.windowLight.intensity = wp + (WINDOW_POWER_DUSK - wp) * k;
    this.battenLight.intensity = this.battenPower * (1 + 0.5 * k);
    this.battenLight.color.copy(this.battenDay).lerp(BATTEN_DUSK, k);
    const bg = this.scene.background as THREE.Color | null;
    if (bg) bg.copy(BG_DAY).lerp(BG_DUSK, k);
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) fog.color.copy(BG_DAY).lerp(BG_DUSK, k);
    if (this.ambient) {
      this.ambient.intensity = (this.def.environment?.ambient.intensity ?? 0.5) * (1 - 0.45 * k);
      this.ambient.color.copy(this.ambientDay).lerp(AMBIENT_DUSK, k);
    }
    this.glassMat.emissive.copy(GLASS_DAY).lerp(GLASS_DUSK, k);
    const g = 1 + (STREET_DUSK_GAIN - 1) * k;
    for (let i = 0; i < this.streetGains.length; i++) this.streetGains[i].value = g;
    // the blue is the street's own (its batches' colour), not a grade over the whole frame
    for (let i = 0; i < this.streetMats.length; i++) this.streetMats[i].color.setRGB(1, 1, 1).lerp(STREET_DUSK_TINT, k);
    // the sodium lamps: off, a dull red strike, then warming to full orange
    const strike = k >= LAMP_STRIKE ? Math.min(1, (k - LAMP_STRIKE) / (LAMP_FULL - LAMP_STRIKE)) : -1;
    const lampOn = strike < 0 ? 0 : 0.3 + 0.7 * strike * strike;
    this.lampOn = lampOn;
    this.streetLamp.intensity = this.streetLampPower * lampOn;
    if (strike < 0) this.sodiumMat.emissive.setRGB(0, 0, 0);
    else this.sodiumMat.emissive.copy(SODIUM_STRIKE).lerp(SODIUM_FULL, strike).multiplyScalar(0.55 + 0.45 * strike);
    this.sodiumGlow.opacity = 0.62 * POOL_GAIN * lampOn;
  }

  exit(ctx: GameContext): void {
    this.burstBodyH?.stop(0.1);
    this.burstBodyH = null;
    this.radioH = this.radioHissH = this.humH = this.streetH = null;
    this.tuning?.stop(0.2);
    ctx.renderer.setStatic('1_2.suit', 0);
    this.benchCam = false;
    this.running = false;
    this.scareRunning = false;
    ctx.hud.hideMessage();
    ctx.hud.setFramed(false);
    this.phoneScreen?.detach();
    if (this.lowerHint) ctx.hud.setPrompt(null);
    this.reading = false;
    this.lowerHint = false;
    const done = this.readDone;
    this.readDone = null;
    done?.(false);
  }

  dispose(): void {
    super.dispose();
    this.phoneWarm?.traverse((o) => {
      const sk = o as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh) sk.skeleton?.dispose();
    });
    this.phoneWarm = null;
    this.phoneScreen?.dispose();
    this.phoneScreen = null;
    this.tuning?.dispose();
    this.tuning = null;
  }
}
