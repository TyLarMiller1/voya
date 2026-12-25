import type {
  AssetManifest,
  Condition,
  CutscenesData,
  DialogueData,
  DialogueLine,
  DialogueSequence,
  LinksData,
  ObjectivesData,
  ScenesData,
  SubtitleConfig,
  TuningData,
  SetsData,
  SetDef,
  BakeModelDef,
  TuningBenchDef,
  ScareKind,
  ScaresData,
  HauntsData,
  ScareDef,
  PostParam,
  TriggerAction,
  UiText,
  UiHint,
  ControlsHint,
  BindableActionId,
} from './schema';
import { AFTER_HANDOVER_EVENTS } from './schema.js';
import { SETTING_ROWS } from '../menus/settingRows.js';
import { CHOICE_LABEL_MAX, MAX_CHOICES, MIN_CHOICES } from '../dialogue/choiceLogic.js';
import { STEALTH_TUNING_UNITS } from '../stealth/stealthLogic.js';
import { isActingFace, ACTING_FACES } from '../scenes/flat/actingLogic.js';
import { CHASE_TUNING_UNITS, ChasePath } from '../chase/chaseLogic.js';


/** Every kind in the scare library; the Record type makes the compiler insist the list matches ScareKind. */
const SCARE_KIND_LIST: Record<ScareKind, true> = { staticCutout: true, flicker: true, windowSlam: true, reflection: true, footstepsStop: true, screenFlash: true, unfold: true, grab: true };
export const SCARE_KINDS = Object.keys(SCARE_KIND_LIST) as ScareKind[];
/** The demo's jump scares (spec: 1.3's reflection, 1.7's window slam, 2.7): scares.json `jump` in scenes of `order`. */
export const MAX_JUMP_SCARES = 4;
/** Every rebindable action (the same trick: the compiler keeps it equal to BindableActionId). */
const BINDABLE_LIST: Record<BindableActionId, true> = { forward: true, back: true, left: true, right: true, run: true, crouch: true, interact: true, phone: true, suit: true, objective: true };
const BINDABLE_ACTIONS = Object.keys(BINDABLE_LIST) as BindableActionId[];
/** Post parameters a cutscene "post" event may animate (kept equal to PostParam by the compiler). */
const POST_LIST: Record<PostParam, true> = { desaturate: true, staticAmount: true, tapeDamage: true, grade: true, vignette: true, chromaBleed: true, scanlines: true };
const POST_PARAMS = new Set(Object.keys(POST_LIST));
export { AFTER_HANDOVER_EVENTS };

export interface GameData {
  assets: AssetManifest;
  dialogue: DialogueData;
  subtitles: SubtitleConfig;
  scenes: ScenesData;
  objectives: ObjectivesData;
  cutscenes: CutscenesData;
  links?: LinksData;
  ui: UiText;
  /** The tuning minigame's puzzles (src/data/tuning.json); optional so older fixtures still validate. */
  tuning?: TuningData;
  /** Level layouts (src/data/sets.json); optional so older fixtures still validate. */
  sets?: SetsData;
  /** The scare library's authored instances (src/data/scares.json); optional so older fixtures still validate. */
  scares?: ScaresData;
  haunts?: HauntsData;
}

export interface ValidationReport {
  /** Mistakes that will break or silently skip content. */
  errors: string[];
  /** Style and convention problems (naming, likely typos). The game still runs. */
  warnings: string[];
}

const ACTIONS = new Set(['emit', 'flag', 'objective', 'dialogue', 'cutscene', 'sound', 'scene', 'checkpoint', 'scare', 'suit']);
const TRIGGER_SHAPES = new Set(['box', 'timer']);
const CUTSCENE_EVENTS = new Set(['camera', 'line', 'sequence', 'sound', 'music', 'post', 'fade', 'card', 'actor', 'flag', 'objective', 'emit', 'scene', 'suit']);
const LINE_TYPES = new Set(['line', 'sound', 'text', 'card']);
const ASSET_TYPES = new Set(['texture', 'model', 'audio', 'image']);
const EXTENSIONS: Record<string, RegExp> = {
  texture: /\.(png|jpe?g|webp|gif)$/i,
  image: /\.(png|jpe?g|webp|gif|svg)$/i,
  model: /\.(glb|gltf)$/i,
  audio: /\.(mp3|ogg|oga|wav|m4a|webm)$/i,
};
/** `<scene>_<nnn>_<speaker>`, e.g. 1_3_010_peter. */
const LINE_ID = /^(.+)_(\d{3})_([a-z0-9]+)$/;
const EASES = new Set(['linear', 'in', 'out', 'inOut']);
const isVec3 = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const PRIORITIES = new Set(['threat', 'info', 'ambience']);

/**
 * Every key each kind of JSON object may have. A key not listed here is an
 * error ("waitfor" for "waitFor" would otherwise be silently ignored). Adding
 * a field to the data means adding it to schema.ts and here.
 */
export const KNOWN_KEYS = {
  manifest: ['version', 'basePath', 'assets'],
  asset: ['type', 'src', 'bus', 'loop', 'scale', 'vary', 'placeholder'],
  assetVary: ['rate', 'gain'],
  placeholder: {
    texture: ['pattern', 'size', 'colors'],
    model: ['shape', 'size', 'height', 'color'],
    audio: ['kind', 'wave', 'freq', 'duration', 'decay', 'lowpass', 'highpass', 'freqEnd', 'lfoRate', 'lfoDepth', 'synth'],
    image: ['text'],
  } as Record<string, string[]>,
  dialogue: ['version', 'speakers', 'sequences', 'texts'],
  textMessage: ['scene', 'from', 'text'],
  tuning: ['version', 'puzzles'],
  tuningPuzzle: ['scene', 'layers', 'tolerance', 'window', 'hold', 'decay', 'dial', 'gain', 'drift', 'bench'],
  tuningDrift: ['amount', 'period'],
  tuningBench: ['shots', 'cues'],
  tuningShot: ['pos', 'lookAt', 'fov', 'light'],
  tuningShotLight: ['pos', 'color', 'intensity', 'distance'],
  tuningCue: ['on', 'line', 'delay', 'shot', 'move', 'ease', 'dial', 'emit'],
  tuningLayer: ['frequency', 'phase', 'amplitude', 'noise', 'start', 'gainStart'],
  tuningGain: ['min', 'max', 'tolerance', 'window', 'mouse', 'keys', 'stick', 'detent', 'tap', 'keysFine', 'keysRamp', 'catch'],
  tuningDial: ['min', 'max', 'mouse', 'wheel', 'keys', 'stick', 'triggers', 'detent', 'tap', 'keysFine', 'keysRamp', 'catch'],
  speaker: ['name'],
  sequence: ['scene', 'phoneCall', 'lockInput', 'progression', 'onEnd', 'lines'],
  phoneCall: ['caller', 'ring', 'onAnswer', 'onMissed', 'onEnd', 'speaker', 'hangUp'],
  phoneRing: ['pattern', 'maxRings', 'pickup', 'callBack', 'volume'],
  line: ['id', 'type', 'speaker', 'text', 'direction', 'voice', 'sound', 'delivery', 'phone', 'waitFor', 'delay', 'duration', 'volume', 'if', 'choices', 'choiceTimeout'],
  waitFor: ['trigger', 'event', 'flag', 'timeout'],
  choice: ['id', 'text', 'setFlags', 'goto', 'sequence', 'if', 'default'],
  scenes: ['startScene', 'titleBackdrop', 'order', 'scenes'],
  scene: ['title', 'module', 'environment', 'suit', 'spawns', 'objective', 'fadeIn', 'fadeOut', 'triggers', 'interactables', 'lightZones', 'titleView', 'tvBattery', 'marks', 'paths', 'beats', 'roomTone', 'reverb', 'armsRig', 'framedCalls', 'lights', 'bake', 'sounds', 'glows', 'tuning', 'dust', 'characterLights', 'cast', 'scareTargets', 'stealth', 'chase', 'traversal', 'acting'],
  chase: ['path', 'speed', 'catchDistance', 'startGap', 'losBuy', 'burst', 'scriptedAt', 'restart', 'model', 'note'],
  chaseSpeed: ['base', 'max', 'min'],
  chaseBurst: ['seconds', 'cost'],
  traversal: ['kind', 'pos', 'yaw', 'width', 'depth', 'height', 'interact', 'note'],
  stealth: ['flag', 'restart', 'watchers', 'hides', 'dampener', 'note'],
  hide: ['at', 'half', 'note'],
  watcher: ['kind', 'path', 'at', 'height', 'cone', 'range', 'sweep', 'torch', 'pause', 'looks', 'model', 'note'],
  watcherLook: ['point', 'yaw', 'seconds'],
  watcherSweep: ['deg', 'period'],
  watcherTorch: ['cone', 'range'],
  dampener: ['flag', 'charge', 'recharge', 'low', 'minOn', 'start', 'note'],
  sceneTuning: ['value', 'unit', 'note'],
  light: ['id', 'type', 'color', 'intensity', 'pos', 'range', 'decay', 'target', 'angle', 'penumbra', 'ground', 'socket', 'offset', 'flicker', 'variant', 'shadow', 'note'],
  bakeEmitter: ['id', 'pos', 'radius', 'color', 'wrap', 'dir', 'pow', 'note'],
  sound: ['sound', 'pos', 'volume', 'refDistance', 'loop', 'note'],
  mark: ['pos', 'yaw', 'face', 'model', 'gaze', 'note'],
  path: ['model', 'points', 'speed', 'start'],
  beat: ['t', 'id', 'duration', 'note'],
  dustVolume: ['centre', 'half', 'share', 'note'],
  acting: ['lines', 'cues', 'note'],
  scareTarget: ['at', 'offset', 'pane', 'figure', 'glass', 'note'],
  scareGlass: ['at', 'normal', 'width', 'height', 'inset'],
  characterLight: ['fill', 'dir', 'wrap', 'body', 'faceFrom', 'faceFull', 'screen', 'note'],
  characterLightScreen: ['at', 'color', 'reach'],
  castMember: ['model', 'mark', 'light', 'takes', 'flag', 'body', 'headHeight', 'turn', 'seed', 'traits', 'screen', 'note'],
  castScreen: ['gain', 'tint'],
  sets: ['version', 'sets'],
  set: ['frame', 'cullCell', 'lights', 'bake', 'bakeModel', 'cull', 'frames', 'glows', 'candles', 'placements'],
  bakeModel: ['room', 'corner', 'bounce', 'bounceColor', 'height', 'window', 'faces', 'glint', 'volumes', 'note'],
  bakeRoom: ['min', 'max'],
  bakeGlint: ['pos', 'color', 'note'],
  bakeVolume: ['id', 'min', 'max', 'mode', 'color', 'faces', 'base', 'pos', 'radius', 'wrap', 'pow', 'note'],
  cull: ['zones', 'portals'],
  cullZone: ['id', 'rects', 'stand', 'note'],
  cullRect: ['minX', 'maxX', 'minZ', 'maxZ'],
  cullPortal: ['a', 'b', 'z', 'x1', 'x2', 'note'],
  setFrame: ['offset', 'rotY', 'note'],
  glow: ['id', 'color', 'opacity', 'falloff', 'variant', 'atlas', 'grid', 'fogFloor', 'quads', 'note'],
  glowQuad: ['size', 'pos', 'rx', 'ry', 'c', 'cell'],
  candle: ['pos', 'h', 'pool', 'note'],
  candlePool: ['size', 'pos'],
  setPlacement: ['asset', 'pos', 'rotY', 'scale', 'collide', 'soft', 'surface', 'emit', 'water', 'mirrorY', 'shadow', 'variant', 'name', 'tag'],
  titleView: ['pos', 'look', 'fov'],
  tvBattery: ['walkSeconds', 'runFactor', 'start', 'low', 'holdAt', 'holdTilt'],
  environment: ['background', 'fog', 'ambient'],
  fog: ['color', 'near', 'far'],
  ambient: ['color', 'intensity'],
  suit: ['on', 'strength', 'flicker', 'toggle'],
  spawn: ['pos', 'yaw'],
  lightZone: ['pos', 'radius'],
  trigger: {
    box: ['id', 'shape', 'once', 'if', 'actions', 'pos', 'size', 'onExit'],
    timer: ['id', 'shape', 'once', 'if', 'actions', 'after'],
  } as Record<string, string[]>,
  interactable: ['id', 'pos', 'at', 'offset', 'radius', 'height', 'prompt', 'examine', 'sound', 'arms', 'if', 'actions'],
  action: {
    emit: ['event', 'payload'],
    flag: ['key', 'value'],
    objective: ['id'],
    dialogue: ['sequence'],
    cutscene: ['id'],
    sound: ['asset'],
    scene: ['id', 'spawn', 'fadeOut', 'fadeIn'],
    checkpoint: ['id', 'spawn'],
    scare: ['id', 'payload'],
    suit: ['on', 'auto'],
  } as Record<string, string[]>,
  objectives: ['displaySeconds', 'objectives'],
  objective: ['text'],
  cutscenes: ['cutscenes'],
  cutscene: ['lockInput', 'skippable', 'duration', 'actors', 'events'],
  cutsceneEvent: {
    camera: ['mode', 'from', 'to', 'duration', 'ease'],
    line: ['id'],
    sequence: ['id'],
    sound: ['asset', 'volume'],
    music: ['action', 'asset', 'duration'],
    post: ['param', 'to', 'duration'],
    fade: ['color', 'duration', 'to'],
    card: ['text', 'duration', 'image'],
    actor: ['id', 'action', 'pos', 'pose'],
    flag: ['key', 'value'],
    objective: ['id'],
    emit: ['event', 'payload'],
    scene: ['id', 'spawn', 'fadeOut', 'fadeIn'],
    suit: ['on', 'auto'],
  } as Record<string, string[]>,
  cameraShot: ['pos', 'lookAt', 'fov'],
  subtitles: ['maxCharsPerLine', 'showSpeakerNames', 'sizes', 'captions'],
  caption: ['text', 'seconds', 'oncePerScene', 'cooldown', 'priority'],
  link: ['label', 'url'],
  scaresFile: ['version', 'scares'],
  hauntsFile: ['version', 'pools', 'haunts'],
  haunt: ['scene', 'pool', 'flag', 'scare', 'note'],
  hauntPool: ['scene', 'draw', 'note'],
  scare: {
    staticCutout: ['kind', 'scene', 'jump', 'once', 'note', 'seconds', 'back', 'bedDb'],
    flicker: ['kind', 'scene', 'jump', 'once', 'note', 'target', 'pattern', 'rate', 'sound', 'volume', 'end'],
    windowSlam: ['kind', 'scene', 'jump', 'once', 'note', 'target', 'hold', 'shudder', 'sound', 'volume', 'lean'],
    reflection: ['kind', 'scene', 'jump', 'once', 'note', 'target', 'behind', 'delay', 'hold', 'cone', 'range', 'aim'],
    footstepsStop: ['kind', 'scene', 'jump', 'once', 'note', 'path', 'distance', 'lag', 'after', 'minSteps', 'maxSeconds', 'sound', 'volume'],
    screenFlash: ['kind', 'scene', 'jump', 'once', 'note', 'target', 'hold', 'calmHold', 'calmLevel', 'sound', 'volume'],
    unfold: ['kind', 'scene', 'jump', 'once', 'note', 'target', 'behind', 'turn', 'cone', 'hold', 'sound', 'volume'],
    grab: ['kind', 'scene', 'jump', 'once', 'note', 'target', 'hold', 'jolt', 'sound', 'volume'],
  } as Record<string, string[]>,
};

/**
 * ui.json: every string of every section, with the {placeholders} each may
 * use. settings.rows / settings.values / controls.sticks / controls.pad /
 * strip / actions are checked on their own.
 */
/** Pad placeholders a hint may use (keyLabel.ts padFill: face buttons and START in the pad's glyph family). */
const PAD_FILL = ['a', 'b', 'x', 'y', 'start'];
const UI_STRINGS: Record<string, Record<string, string[]>> = {
  title: { osd: [], slogan: [], press: [], continue: [], newGame: [], tone: [], settings: [], noticeHead: [], noticeBody: [], noticeBody2: [], noticeHint: [], noticePrompt: [], noticePadPrompt: [] },
  pause: { osd: [], title: [], objective: [], resume: [], settings: [], quit: [], hint: [], padHint: PAD_FILL, confirmTitle: [], confirmBody: [], confirmReturn: [], confirmQuit: [], confirmHint: [], confirmPadHint: PAD_FILL },
  settings: { osd: [], title: [], hint: [], padHint: PAD_FILL, back: [], defaults: [], controls: [], controlsValue: [], on: [], off: [] },
  controls: {
    osd: [],
    title: [],
    hint: PAD_FILL,
    back: [],
    defaults: [],
    keyHeader: [],
    padHeader: [],
    layout: ['layout'],
    pressKey: [],
    waiting: ['action'],
    cancelled: [],
    reserved: ['key'],
    swapped: ['key', 'other', 'old'],
    conflict: ['key', 'actions'],
    and: [],
    tabToo: [],
    pressButton: [],
    padWaiting: ['action', ...PAD_FILL],
    padReserved: ['button'],
    padSwapped: ['button', 'other', 'old'],
    padStick: ['action'],
    padNote: PAD_FILL,
  },
  hud: { objective: [], lockHint: [], noSignalOsd: [], noSignal: [], noSignalBody: [], noSignalHint: [], faultOsd: [], fault: [], faultBody: [], faultHint: [], loadFailOsd: [], loadFail: [], loadFailBody: [], loadFailReload: [], phoneIncoming: [], phoneDialing: [], phoneConnected: [], phoneMissed: [], phoneNoAnswer: [], phoneEnded: [], phoneNoSignal: [], phoneMessage: [], phoneLower: [], tuneHint: [], tuneKeys: ['left', 'right'], tunePad: ['stick', 'lt', 'rt'], tuneKeys2: ['left', 'right', 'up', 'down'], tunePad2: ['stick', 'lt', 'rt'], skipHold: ['key'], phoneAnswer: [], phoneCallBack: [], choicePick: [], endThanks: [], dampener: [], dampenerFlat: [] },
  end: { osd: [], noticed: ['n', 'total'], noticedAll: ['total'], tease: [], playAgain: [], mainMenu: [] },
  boot: { loading: [], brand: [], webglOsd: [], webglTitle: [], webglBody: [], webglHint: [], startOsd: [], startTitle: [], startBody: [], startHint: [] },
};
const UI_EXTRA: Record<string, string[]> = { settings: ['rows', 'values'], controls: ['sticks', 'pad', 'buttons', 'glyphs'] };
/** Movement rows: on the stick (controls.pad glyphs). */
const STICK_ACTIONS = ['forward', 'back', 'left', 'right'];
/** Remappable pad actions (Settings PAD_ACTIONS) and the buttons they may take (PAD_BINDABLE_BUTTONS), as ui.json keys. */
const PAD_ACTION_IDS = ['run', 'crouch', 'interact', 'phone', 'suit', 'objective'];
/** Every button a pad card may name: the bindable ones, then the reserved d-pad and home (named in "is reserved"). */
const PAD_BUTTON_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16'];
const PAD_LAYOUTS = ['standard', 'southpaw'];
/** Pad glyph families with their own names (keyLabel.ts PadFamily; 'generic' is controls.buttons itself). */
const PAD_FAMILIES = ['xbox', 'playstation', 'nintendo'];

/**
 * Old names of a "do" (trigger action or cutscene event) and what they are
 * called now: one name per job across scenes.json and cutscenes.json, so the
 * Unreal DataTables share one enum.
 */
const RENAMED_DO: Record<string, string> = { setFlag: 'flag', setflag: 'flag' };

/** " (did you mean ...)" for an unknown "do": a renamed one first, else the closest, else the list. */
function renamedDo(name: string, allowed: readonly string[]): string {
  const now = RENAMED_DO[name];
  if (now && allowed.includes(now)) return ` (did you mean "${now}"? "${name}" is its old name: trigger actions and cutscene events both use "${now}")`;
  return suggest(String(name), allowed).replace('known keys', 'use');
}

/** Closest known key, for "did you mean". */
function suggest(key: string, allowed: readonly string[]): string {
  const lower = key.toLowerCase();
  let best = '';
  let bestD = 3;
  for (const a of allowed) {
    if (a.toLowerCase() === lower) return ` (did you mean "${a}"?)`;
    const d = editDistance(lower, a.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best ? ` (did you mean "${best}"?)` : ` (known keys: ${allowed.join(', ')})`;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Report keys of `obj` that are not in `allowed`. */
/** tuning.json: the minigame's puzzles (src/minigames/tuning/tuningLogic.ts says what each number does). */
export function checkTuning(t: TuningData, sceneIds: ReadonlySet<string>, err: (m: string) => void, lineIds?: ReadonlySet<string>): void {
  unknownKeys(t, KNOWN_KEYS.tuning, 'tuning', err);
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  for (const [id, p] of Object.entries(t.puzzles ?? {})) {
    const where = `tuning ${id}`;
    unknownKeys(p, KNOWN_KEYS.tuningPuzzle, where, err);
    if (!sceneIds.has(p.scene)) err(`${where}: unknown scene "${p.scene}"`);
    if (!Array.isArray(p.layers) || p.layers.length < 1) {
      err(`${where}: needs at least one layer`);
      continue;
    }
    const d = p.dial;
    unknownKeys(d, KNOWN_KEYS.tuningDial, `${where} dial`, err);
    if (!d || !num(d.min) || !num(d.max) || !(d.max > d.min)) err(`${where} dial: "min" and "max" must be numbers with max > min`);
    for (const k of ['mouse', 'wheel', 'keys', 'stick', 'triggers', 'detent'] as const) if (!d || !num(d[k]) || d[k] < 0) err(`${where} dial: "${k}" must be a number >= 0`);
    for (const k of ['tap', 'keysFine', 'keysRamp'] as const) if (d && d[k] !== undefined && (!num(d[k]) || d[k]! < 0)) err(`${where} dial: "${k}" must be a number >= 0`);
    if (d && d.keysFine !== undefined && num(d.keysFine) && num(d.keys) && d.keysFine > d.keys) err(`${where} dial: "keysFine" must not exceed "keys" (it is where a key hold starts, easing up to "keys")`);
    if (d && d.catch !== undefined && !(num(d.catch) && d.catch > 0 && d.catch <= 1)) err(`${where} dial: "catch" must be in (0, 1]`);
    if (!(num(p.tolerance) && p.tolerance > 0)) err(`${where}: "tolerance" must be positive`);
    if (!(num(p.window) && p.window > p.tolerance)) err(`${where}: "window" must be larger than "tolerance"`);
    if (!(num(p.hold) && p.hold > 0)) err(`${where}: "hold" must be positive seconds`);
    if (!(num(p.decay) && p.decay >= 0)) err(`${where}: "decay" must be >= 0`);
    p.layers.forEach((l, i) => {
      const w = `${where} layer ${i}`;
      unknownKeys(l, KNOWN_KEYS.tuningLayer, w, err);
      if (!num(l.frequency) || (d && num(d.min) && num(d.max) && (l.frequency < d.min || l.frequency > d.max))) err(`${w}: "frequency" must lie within the dial's min..max`);
      if (!num(l.phase)) err(`${w}: "phase" must be a number (radians)`);
      for (const k of ['amplitude', 'noise', 'start'] as const) if (!num(l[k]) || l[k] < 0 || l[k] > 1) err(`${w}: "${k}" must be 0..1`);
      if (d && num(d.min) && num(d.max) && num(l.start) && num(l.frequency) && num(p.window)) {
        const startF = d.min + l.start * (d.max - d.min);
        if (Math.abs(startF - l.frequency) <= p.tolerance) err(`${w}: "start" is already within tolerance of the target (nothing to tune)`);
      }
    });
    if (p.gain !== undefined) {
      const g = p.gain;
      const w = `${where} gain`;
      unknownKeys(g, KNOWN_KEYS.tuningGain, w, err);
      if (!g || !num(g.min) || !num(g.max) || !(g.max > g.min) || g.min < 0 || g.max > 1) err(`${w}: "min" and "max" must be amplitudes 0..1 with max > min`);
      for (const k of ['mouse', 'keys', 'stick', 'detent'] as const) if (!g || !num(g[k]) || g[k] < 0) err(`${w}: "${k}" must be a number >= 0`);
      for (const k of ['tap', 'keysFine', 'keysRamp'] as const) if (g && g[k] !== undefined && (!num(g[k]) || g[k]! < 0)) err(`${w}: "${k}" must be a number >= 0`);
      if (g && g.keysFine !== undefined && num(g.keysFine) && num(g.keys) && g.keysFine > g.keys) err(`${w}: "keysFine" must not exceed "keys"`);
      if (g && g.catch !== undefined && !(num(g.catch) && g.catch > 0 && g.catch <= 1)) err(`${w}: "catch" must be in (0, 1]`);
      if (!(g && num(g.tolerance) && g.tolerance > 0)) err(`${w}: "tolerance" must be positive`);
      if (!(g && num(g.window) && num(g.tolerance) && g.window > g.tolerance)) err(`${w}: "window" must be larger than "tolerance"`);
      p.layers.forEach((l, i) => {
        const lw = `${where} layer ${i}`;
        if (!g || !num(g.min) || !num(g.max) || !num(l.amplitude)) return;
        if (l.amplitude < g.min || l.amplitude > g.max) err(`${lw}: "amplitude" must lie within the gain's min..max`);
        if (!num(l.gainStart) || l.gainStart < 0 || l.gainStart > 1) err(`${lw}: "gainStart" must be 0..1 (the puzzle has a gain knob)`);
        else if (num(g.tolerance) && Math.abs(g.min + l.gainStart * (g.max - g.min) - l.amplitude) <= g.tolerance) err(`${lw}: "gainStart" is already within the gain's tolerance (nothing to set)`);
      });
    } else p.layers.forEach((l, i) => {
      if (l.gainStart !== undefined) err(`${where} layer ${i}: "gainStart" without a "gain" knob on the puzzle`);
    });
    if (p.drift !== undefined) {
      unknownKeys(p.drift, KNOWN_KEYS.tuningDrift, `${where} drift`, err);
      if (!(num(p.drift?.amount) && p.drift.amount > 0)) err(`${where} drift: "amount" must be positive (frequency units)`);
      if (!(num(p.drift?.period) && p.drift.period > 0)) err(`${where} drift: "period" must be positive seconds`);
    }
    if (p.bench !== undefined) checkTuningBench(p.bench, where, err, lineIds);
  }
}

const TUNING_CUE_ON = new Set(['start', 'line', 'lineEnd', 'warn', 'burst', 'burstEnd', 'lock', 'text']);
const TUNING_CUE_DIAL = new Set(['start', 'hold', 'free']);
const TUNING_EASE = new Set(['linear', 'in', 'out', 'inOut']);

/** A puzzle's bench direction: shots are camera keys, cues name a known moment, line, shot and dial action. */
function checkTuningBench(b: TuningBenchDef, where: string, err: (m: string) => void, lineIds?: ReadonlySet<string>): void {
  const v3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
  unknownKeys(b, KNOWN_KEYS.tuningBench, `${where} bench`, err);
  const shots = b?.shots ?? {};
  for (const [name, sh] of Object.entries(shots)) {
    const w = `${where} bench shot ${name}`;
    unknownKeys(sh, KNOWN_KEYS.tuningShot, w, err);
    if (!v3(sh.pos) || !v3(sh.lookAt)) err(`${w}: "pos" and "lookAt" must be [x, y, z]`);
    else if (sh.pos.every((n, i) => n === sh.lookAt[i])) err(`${w}: "lookAt" equals "pos" (no direction)`);
    if (!(typeof sh.fov === 'number' && sh.fov >= 10 && sh.fov <= 90)) err(`${w}: "fov" must be 10..90 degrees`);
    if (sh.light !== undefined) {
      const L = sh.light;
      unknownKeys(L, KNOWN_KEYS.tuningShotLight, `${w} light`, err);
      if (!v3(L?.pos)) err(`${w} light: "pos" must be [x, y, z]`);
      if (!(typeof L?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(L.color))) err(`${w} light: "color" must be "#rrggbb"`);
      if (!(typeof L?.intensity === 'number' && L.intensity >= 0 && L.intensity <= 50)) err(`${w} light: "intensity" must be 0..50`);
      if (!(typeof L?.distance === 'number' && L.distance > 0 && L.distance <= 20)) err(`${w} light: "distance" must be 0..20 metres`);
    }
  }
  if (!Array.isArray(b?.cues)) {
    err(`${where} bench: "cues" must be a list`);
    return;
  }
  b.cues.forEach((c, i) => {
    const w = `${where} bench cue ${i}`;
    unknownKeys(c, KNOWN_KEYS.tuningCue, w, err);
    if (!TUNING_CUE_ON.has(c.on)) err(`${w}: "on" must be one of ${[...TUNING_CUE_ON].join(', ')}`);
    const onLine = c.on === 'line' || c.on === 'lineEnd';
    if (onLine && !c.line) err(`${w}: "${c.on}" needs a "line"`);
    if (!onLine && c.line !== undefined) err(`${w}: "line" only goes with "line" / "lineEnd"`);
    if (c.line && lineIds && !lineIds.has(c.line)) err(`${w}: unknown dialogue line "${c.line}"`);
    if (c.shot !== undefined && !shots[c.shot]) err(`${w}: unknown shot "${c.shot}"`);
    if (c.delay !== undefined && !(typeof c.delay === 'number' && c.delay >= 0)) err(`${w}: "delay" must be >= 0 seconds`);
    if (c.move !== undefined && !(typeof c.move === 'number' && c.move >= 0)) err(`${w}: "move" must be >= 0 seconds`);
    if (c.move !== undefined && c.shot === undefined) err(`${w}: "move" without a "shot"`);
    if (c.ease !== undefined && !TUNING_EASE.has(c.ease)) err(`${w}: "ease" must be linear, in, out or inOut`);
    if (c.dial !== undefined && !TUNING_CUE_DIAL.has(c.dial)) err(`${w}: "dial" must be start, hold or free`);
    if (c.emit !== undefined && !(typeof c.emit === 'string' && c.emit)) err(`${w}: "emit" must be an event name`);
    if (c.shot === undefined && c.dial === undefined && c.emit === undefined) err(`${w}: does nothing (no shot, dial or emit)`);
  });
}

const SURFACES = new Set(['concrete', 'water', 'wood', 'tile']);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const vec3 = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(finite);
/** A slot / handle / tag name: letters, digits, _ (starting with a letter). */
const SLOT = /^[A-Za-z][A-Za-z0-9_]*$/;

/** " (did you mean ...)" for an unknown asset id: the closest of that type. */
function modelRef(id: unknown, assets: AssetManifest, where: string, err: (m: string) => void): void {
  if (typeof id !== 'string' || !id) {
    err(`${where}: needs an asset id`);
    return;
  }
  const a = assets.assets[id];
  if (!a) err(`${where}: unknown asset "${id}"${suggest(id, Object.keys(assets.assets).filter((k) => assets.assets[k].type === 'model')).replace('known keys', 'models')}`);
  else if (a.type !== 'model') err(`${where}: asset "${id}" is a ${a.type}, not a model`);
}

/**
 * sets.json: every row a placed static mesh (an assets.json model) with a finite pivot,
 * yaw and positive scale; names unique in their set (placeSet hands their parts back by it).
 */
export function checkSets(sets: SetsData, assets: AssetManifest, err: (m: string) => void): void {
  unknownKeys(sets, KNOWN_KEYS.sets, 'sets', err);
  for (const [sid, set] of Object.entries(sets.sets ?? {})) {
    const where = `set ${sid}`;
    if (!SLOT.test(sid)) err(`${where}: set ids are letters, digits and _`);
    unknownKeys(set, KNOWN_KEYS.set, where, err);
    if (typeof set.frame !== 'string' || !set.frame.trim()) err(`${where}: needs a "frame" (its origin and axes, in words)`);
    if (set.cullCell !== undefined && !(finite(set.cullCell) && set.cullCell > 0)) err(`${where}: "cullCell" must be metres > 0`);
    checkLights(set.lights, where, err);
    if (set.glows !== undefined) checkGlows(set.glows, `${where} glows`, err, assets);
    for (const [cid, c] of Object.entries(set.candles ?? {})) {
      const w = `${where} candle ${cid}`;
      unknownKeys(c, KNOWN_KEYS.candle, w, err);
      if (!vec3(c.pos)) err(`${w}: "pos" must be [x, y, z] metres`);
      if (!(finite(c.h) && c.h > 0)) err(`${w}: "h" must be metres > 0`);
      if (c.pool !== undefined) {
        unknownKeys(c.pool, KNOWN_KEYS.candlePool, `${w} pool`, err);
        if (!vec3(c.pool.pos) || !size2(c.pool.size)) err(`${w} pool: needs "size" [w, d] > 0 and "pos" [x, y, z]`);
      }
    }
    for (const [variant, list] of Object.entries(set.bake ?? {})) {
      if (!SLOT.test(variant)) err(`${where} bake: variant names are letters, digits and _`);
      checkBake(list, `${where} bake.${variant}`, err);
    }
    for (const [variant, bm] of Object.entries(set.bakeModel ?? {})) checkBakeModel(bm, `${where} bakeModel.${variant}`, err);
    if (set.cull !== undefined) checkCull(set.cull, `${where} cull`, err);
    for (const [fid, f] of Object.entries(set.frames ?? {})) {
      const w = `${where} frame ${fid}`;
      if (!SLOT.test(fid)) err(`${w}: frame names are letters, digits and _`);
      unknownKeys(f, KNOWN_KEYS.setFrame, w, err);
      if (!vec3(f.offset) || !finite(f.rotY)) err(`${w}: needs "offset" [x, y, z] metres and "rotY" degrees`);
    }
    if (!Array.isArray(set.placements) || !set.placements.length) {
      err(`${where}: needs a list of "placements"`);
      continue;
    }
    const names = new Set<string>();
    set.placements.forEach((p, i) => {
      const w = `${where} placement ${i}${p && typeof p.asset === 'string' ? ` (${p.asset})` : ''}`;
      unknownKeys(p, KNOWN_KEYS.setPlacement, w, err);
      modelRef(p.asset, assets, w, err);
      if (!vec3(p.pos)) err(`${w}: "pos" must be [x, y, z] metres`);
      if (p.rotY !== undefined && !finite(p.rotY)) err(`${w}: "rotY" must be degrees`);
      if (p.scale !== undefined && !(vec3(p.scale) && p.scale.every((v) => v > 0))) err(`${w}: "scale" must be [x, y, z], all > 0`);
      for (const k of ['collide', 'soft', 'shadow'] as const) if (p[k] !== undefined && typeof p[k] !== 'boolean') err(`${w}: "${k}" must be true or false`);
      if (p.surface !== undefined && !SURFACES.has(p.surface)) err(`${w}: unknown surface "${p.surface}"${suggest(String(p.surface), [...SURFACES]).replace('known keys', 'use')}`);
      for (const k of ['emit', 'variant', 'name', 'tag'] as const) if (p[k] !== undefined && !(typeof p[k] === 'string' && SLOT.test(p[k]!))) err(`${w}: "${k}" must be a name (letters, digits, _)`);
      if (p.water !== undefined && !(Array.isArray(p.water) && p.water.length === 2 && p.water.every((v) => finite(v) && v > 0))) err(`${w}: "water" must be [half x, half z] metres > 0`);
      if (p.mirrorY !== undefined && !finite(p.mirrorY)) err(`${w}: "mirrorY" must be a height in metres`);
      if (p.name !== undefined) {
        if (names.has(p.name)) err(`${w}: duplicate name "${p.name}" in set ${sid}`);
        names.add(p.name);
      }
    });
  }
}

/** A set's baked-light model (sets.json `bakeModel.<variant>`, schema BakeModelDef). */
function checkBakeModel(bm: BakeModelDef, w: string, err: (m: string) => void): void {
  unknownKeys(bm, KNOWN_KEYS.bakeModel, w, err);
  const pair = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(finite);
  if (!bm.room || !vec3(bm.room.min) || !vec3(bm.room.max) || bm.room.min.some((v, i) => !(v < bm.room.max[i]))) err(`${w}: "room" needs "min" < "max" ([x, y, z] metres)`);
  else unknownKeys(bm.room, KNOWN_KEYS.bakeRoom, `${w} room`, err);
  if (!(finite(bm.corner) && bm.corner > 0)) err(`${w}: "corner" must be metres > 0`);
  if (!(finite(bm.bounce) && bm.bounce >= 0)) err(`${w}: "bounce" must be >= 0`);
  for (const k of ['bounceColor', 'faces'] as const) if (!vec3(bm[k])) err(`${w}: "${k}" must be [r, g, b] / [up, side, down]`);
  for (const k of ['height', 'window'] as const) if (!pair(bm[k])) err(`${w}: "${k}" must be [base, gain]`);
  if (bm.glint !== undefined) {
    unknownKeys(bm.glint, KNOWN_KEYS.bakeGlint, `${w} glint`, err);
    if (!vec3(bm.glint.pos) || !vec3(bm.glint.color)) err(`${w} glint: needs "pos" and "color"`);
  }
  const ids = new Set<string>();
  (bm.volumes ?? []).forEach((v, i) => {
    const vw = `${w} volume ${typeof v?.id === 'string' ? v.id : i}`;
    unknownKeys(v, KNOWN_KEYS.bakeVolume, vw, err);
    if (typeof v.id !== 'string' || !SLOT.test(v.id)) err(`${vw}: needs an "id" (letters, digits, _)`);
    else if (ids.has(v.id)) err(`${vw}: duplicate id`);
    else ids.add(v.id);
    if (!vec3(v.min) || !vec3(v.max) || v.min.some((x, k) => !(x < v.max[k]))) err(`${vw}: needs "min" < "max" ([x, y, z] metres)`);
    if (!vec3(v.color)) err(`${vw}: "color" must be [r, g, b]`);
    if (v.mode === 'flat') {
      if (!vec3(v.faces)) err(`${vw}: a flat volume needs "faces" [up, side, down]`);
    } else if (v.mode === 'bulb') {
      if (!vec3(v.base) || !vec3(v.pos) || !(finite(v.radius) && v.radius! > 0) || !finite(v.wrap) || !(finite(v.pow) && v.pow! > 0)) err(`${vw}: a bulb volume needs "base", "pos", "radius" > 0, "wrap" and "pow" > 0`);
    } else err(`${vw}: "mode" must be "flat" or "bulb"`);
  });
}

/** A set's view culling (sets.json `cull`): zones of x/z rects, portals naming two zones on a line of z. */
function checkCull(c: NonNullable<SetDef['cull']>, w: string, err: (m: string) => void): void {
  unknownKeys(c, KNOWN_KEYS.cull, w, err);
  const ids = new Set<string>();
  if (!Array.isArray(c.zones) || !c.zones.length) err(`${w}: needs "zones"`);
  for (const z of c.zones ?? []) {
    const zw = `${w} zone ${z?.id}`;
    unknownKeys(z, KNOWN_KEYS.cullZone, zw, err);
    if (typeof z.id !== 'string' || !SLOT.test(z.id) || ids.has(z.id)) err(`${zw}: needs a unique "id"`);
    ids.add(z.id);
    if (!Array.isArray(z.rects) || !z.rects.length) err(`${zw}: needs "rects"`);
    for (const r of z.rects ?? []) {
      unknownKeys(r, KNOWN_KEYS.cullRect, `${zw} rect`, err);
      if (![r.minX, r.maxX, r.minZ, r.maxZ].every(finite) || !(r.minX < r.maxX && r.minZ < r.maxZ)) err(`${zw}: a rect needs minX < maxX and minZ < maxZ (metres)`);
    }
    if (z.stand !== undefined && (!Array.isArray(z.stand) || !z.stand.length)) err(`${zw}: "stand" must be a list of rects (or absent)`);
    for (const r of z.stand ?? []) {
      unknownKeys(r, KNOWN_KEYS.cullRect, `${zw} stand rect`, err);
      if (![r.minX, r.maxX, r.minZ, r.maxZ].every(finite) || !(r.minX < r.maxX && r.minZ < r.maxZ)) err(`${zw}: a stand rect needs minX < maxX and minZ < maxZ (metres)`);
    }
  }
  for (const p of c.portals ?? []) {
    const pw = `${w} portal ${p?.a}-${p?.b}`;
    unknownKeys(p, KNOWN_KEYS.cullPortal, pw, err);
    if (!ids.has(p.a) || !ids.has(p.b)) err(`${pw}: "a" and "b" must name zones`);
    if (![p.z, p.x1, p.x2].every(finite) || !(p.x1 < p.x2)) err(`${pw}: needs "z" and "x1" < "x2" (metres)`);
  }
}

const LIGHT_TYPES = new Set(['point', 'spot', 'directional', 'hemisphere']);
const HEX = /^#[0-9a-fA-F]{6}$/;
/** AudioSystem REVERB_PRESETS (scenes.json `reverb`). */
export const REVERB_NAMES = ['room', 'corridor', 'small', 'street'] as const;

/** Real lights (scenes.json / sets.json `lights`): ids unique in their list, the keys their type uses. */
export function checkLights(list: unknown, where: string, err: (m: string) => void): void {
  if (list === undefined) return;
  if (!Array.isArray(list)) return err(`${where} lights: must be a list`);
  const ids = new Set<string>();
  list.forEach((l: Record<string, unknown>, i) => {
    const w = `${where} light ${typeof l?.id === 'string' ? l.id : i}`;
    unknownKeys(l, KNOWN_KEYS.light, w, err);
    // one id per variant: a set's morning and night lights share their ids (the code asks for 'window')
    const key = `${String(l.id)}|${String(l.variant ?? '')}`;
    if (typeof l.id !== 'string' || !SLOT.test(l.id)) err(`${w}: "id" must be a name (letters, digits, _)`);
    else if (ids.has(key)) err(`${w}: duplicate light id${l.variant ? ` in variant ${String(l.variant)}` : ''}`);
    else ids.add(key);
    const type = String(l.type);
    if (!LIGHT_TYPES.has(type)) err(`${w}: unknown type "${type}" (use point, spot, directional or hemisphere)`);
    if (typeof l.color !== 'string' || !HEX.test(l.color)) err(`${w}: "color" must be #rrggbb`);
    if (!(finite(l.intensity) && (l.intensity as number) >= 0)) err(`${w}: "intensity" must be >= 0`);
    if (type !== 'hemisphere' && !vec3(l.pos)) err(`${w}: "pos" must be [x, y, z] metres (with a "socket": where the socket is authored, the fallback)`);
    if ((type === 'spot' || type === 'directional') && !vec3(l.target)) err(`${w}: a ${type} light needs a "target" [x, y, z]`);
    if (type === 'spot' && !(finite(l.angle) && (l.angle as number) > 0 && (l.angle as number) <= 90)) err(`${w}: "angle" must be the cone's half angle, 0..90 degrees`);
    if (l.penumbra !== undefined && !(finite(l.penumbra) && (l.penumbra as number) >= 0 && (l.penumbra as number) <= 1)) err(`${w}: "penumbra" must be 0..1`);
    if (l.range !== undefined && !(finite(l.range) && (l.range as number) >= 0)) err(`${w}: "range" must be metres >= 0`);
    if (l.decay !== undefined && !(finite(l.decay) && (l.decay as number) >= 0)) err(`${w}: "decay" must be >= 0`);
    if (type === 'hemisphere' && (typeof l.ground !== 'string' || !HEX.test(l.ground))) err(`${w}: a hemisphere light needs a "ground" #rrggbb`);
    if (l.socket !== undefined && !(typeof l.socket === 'string' && /^[\w.]+:\w+$/.test(l.socket))) err(`${w}: "socket" must be "<row name or asset id>:<Socket>"`);
    if (l.offset !== undefined && !vec3(l.offset)) err(`${w}: "offset" must be [x, y, z] metres`);
    for (const k of ['flicker', 'variant'] as const) if (l[k] !== undefined && !(typeof l[k] === 'string' && SLOT.test(l[k] as string))) err(`${w}: "${k}" must be a name`);
    if (l.shadow !== undefined && typeof l.shadow !== 'boolean') err(`${w}: "shadow" must be true or false`);
    if (l.shadow === true && type === 'hemisphere') err(`${w}: a hemisphere light casts no shadow ("shadow" is for point, spot and directional lights)`);
  });
}

/** Baked fill emitters (scenes.json `bake`, sets.json `bake.<variant>`). */
const size2 = (v: unknown): boolean => Array.isArray(v) && v.length === 2 && v.every((n) => finite(n) && n > 0);
const GLOW_FALLOFFS = ['radial', 'flat', 'streak', 'halo', 'capsule', 'panel', 'atlas', 'bleed'];

/** Glow decals (GlowDef): ids unique per id + variant, a colour, opacity 0..1, quads with a size and a place. */
export function checkGlows(list: unknown, where: string, err: (m: string) => void, assets?: AssetManifest): void {
  if (!Array.isArray(list)) return err(`${where}: must be a list of glows`);
  const seen = new Set<string>();
  list.forEach((g: Record<string, unknown>, i) => {
    const w = `${where}[${i}]${typeof g?.id === 'string' ? ` (${g.id})` : ''}`;
    unknownKeys(g, KNOWN_KEYS.glow, w, err);
    if (typeof g.id !== 'string' || !g.id) err(`${w}: needs an "id"`);
    const key = `${g.id}|${g.variant ?? ''}`;
    if (seen.has(key)) err(`${w}: duplicate id "${g.id}"${g.variant ? ` for variant "${g.variant}"` : ''}`);
    seen.add(key);
    if (typeof g.color !== 'string' || !HEX.test(g.color)) err(`${w}: "color" must be #rrggbb`);
    if (!(finite(g.opacity) && (g.opacity as number) >= 0 && (g.opacity as number) <= 1)) err(`${w}: "opacity" must be 0..1`);
    if (g.falloff !== undefined && !GLOW_FALLOFFS.includes(g.falloff as string)) err(`${w}: unknown falloff "${g.falloff}"${suggest(String(g.falloff), GLOW_FALLOFFS).replace('known keys', 'use')}`);
    const atlas = g.falloff === 'atlas';
    const grid = g.grid as number[] | undefined;
    const gridOk = Array.isArray(grid) && grid.length === 2 && grid.every((n) => Number.isInteger(n) && n > 0);
    if (atlas && (typeof g.atlas !== 'string' || !g.atlas)) err(`${w}: falloff "atlas" needs an "atlas" texture asset id`);
    else if (atlas && assets && assets.assets[g.atlas as string]?.type !== 'texture') err(`${w}: "atlas" must be a texture asset id ("${g.atlas}" is not one)`);
    if (atlas && !gridOk) err(`${w}: falloff "atlas" needs "grid": [cols, rows] (whole numbers > 0)`);
    if (!atlas && (g.atlas !== undefined || g.grid !== undefined)) err(`${w}: "atlas" / "grid" belong to falloff "atlas"`);
    if (g.fogFloor !== undefined && !(finite(g.fogFloor) && (g.fogFloor as number) >= 0 && (g.fogFloor as number) <= 1)) err(`${w}: "fogFloor" must be 0..1`);
    if (!Array.isArray(g.quads) || !g.quads.length) return err(`${w}: needs a list of "quads"`);
    (g.quads as Record<string, unknown>[]).forEach((q, j) => {
      const wq = `${w} quads[${j}]`;
      unknownKeys(q, KNOWN_KEYS.glowQuad, wq, err);
      if (!size2(q.size)) err(`${wq}: "size" must be [w, h] metres > 0`);
      if (!vec3(q.pos)) err(`${wq}: "pos" must be [x, y, z] metres`);
      for (const k of ['rx', 'ry', 'c'] as const) if (q[k] !== undefined && !finite(q[k])) err(`${wq}: "${k}" must be a number`);
      if (q.cell !== undefined) {
        if (!atlas) err(`${wq}: "cell" belongs to falloff "atlas"`);
        else if (!(Number.isInteger(q.cell) && (q.cell as number) >= 0 && (!gridOk || (q.cell as number) < grid![0] * grid![1]))) err(`${wq}: "cell" must be a whole number inside the grid`);
      }
    });
  });
}

export function checkBake(list: unknown, where: string, err: (m: string) => void): void {
  if (!Array.isArray(list)) return err(`${where}: must be a list of emitters`);
  list.forEach((e: Record<string, unknown>, i) => {
    const w = `${where}[${i}]${typeof e?.id === 'string' ? ` (${e.id})` : ''}`;
    unknownKeys(e, KNOWN_KEYS.bakeEmitter, w, err);
    if (!vec3(e.pos)) err(`${w}: "pos" must be [x, y, z] metres`);
    if (!(finite(e.radius) && (e.radius as number) > 0)) err(`${w}: "radius" must be metres > 0`);
    if (!(vec3(e.color) && (e.color as number[]).every((v) => v >= 0))) err(`${w}: "color" must be linear [r, g, b] >= 0`);
    if (!(finite(e.wrap) && (e.wrap as number) >= 0 && (e.wrap as number) <= 1)) err(`${w}: "wrap" must be 0..1`);
    if (e.dir !== undefined && !(vec3(e.dir) && Math.abs(Math.hypot(...(e.dir as number[])) - 1) < 0.02)) err(`${w}: "dir" must be a unit vector`);
    if (e.pow !== undefined && !(finite(e.pow) && (e.pow as number) > 0)) err(`${w}: "pow" must be > 0`);
  });
}

/** scenes.json `tuning` units (schema.ts SceneTuningUnit). */
export const SCENE_TUNING_UNITS = ['m', 'mps', 's', 'db', 'deg', 'hz', 'ratio', 'count'] as const;

/** A scene's design numbers (scenes.json `tuning`): camelCase keys, finite values, known units. */
function checkSceneTuning(id: string, s: ScenesData['scenes'][string], err: (m: string) => void): void {
  if (s.tuning === undefined) return;
  if (!s.tuning || typeof s.tuning !== 'object' || Array.isArray(s.tuning)) {
    err(`scene ${id}: "tuning" must be an object of key -> number or { value, unit?, note? }`);
    return;
  }
  for (const [key, v] of Object.entries(s.tuning)) {
    const w = `scene ${id} tuning ${key}`;
    if (!/^[a-z][A-Za-z0-9]*$/.test(key)) err(`${w}: tuning keys are camelCase (letters and digits, a lower-case first letter)`);
    if (typeof v === 'number') {
      if (!finite(v)) err(`${w}: must be a finite number`);
      continue;
    }
    if (!v || typeof v !== 'object') {
      err(`${w}: must be a number or { value, unit?, note? }`);
      continue;
    }
    unknownKeys(v, KNOWN_KEYS.sceneTuning, w, err);
    if (!finite(v.value)) err(`${w}: "value" must be a finite number`);
    if (v.unit !== undefined && !(SCENE_TUNING_UNITS as readonly string[]).includes(v.unit)) err(`${w}: "unit" must be one of ${SCENE_TUNING_UNITS.join(', ')}`);
    if (v.unit === 'count' && finite(v.value) && !Number.isInteger(v.value)) err(`${w}: a "count" is a whole number`);
    if (v.note !== undefined && typeof v.note !== 'string') err(`${w}: "note" must be text`);
  }
}

/** A scene's character fill rigs (`characterLights`) and cast table (`cast`). */
/**
 * A scene's scare targets (scenes.json `scareTargets`): every mark named is the scene's, the glass
 * has a unit normal and a positive size, and each target is one a scares.json scare of this scene names.
 */
function checkScareTargets(id: string, s: ScenesData['scenes'][string], d: GameData, err: (m: string) => void): void {
  const named = new Set<string>();
  for (const sc of Object.values(d.scares?.scares ?? {})) {
    const t = (sc as { target?: unknown }).target;
    if (sc.scene === id && typeof t === 'string') named.add(t);
  }
  const vec = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
  const mark = (w: string, k: string, v: unknown) => {
    if (typeof v !== 'string' || !s.marks?.[v]) err(`${w}: "${k}" must name a mark of scene ${id}${typeof v === 'string' ? suggest(v, Object.keys(s.marks ?? {})).replace('known keys', 'marks') : ''}`);
  };
  for (const [name, t] of Object.entries(s.scareTargets ?? {})) {
    const w = `scene ${id} scareTargets ${name}`;
    unknownKeys(t, KNOWN_KEYS.scareTarget, w, err);
    if (d.scares && !named.has(name)) err(`${w}: no scare of scene ${id} in scares.json names this target`);
    if (t.at !== undefined) mark(w, 'at', t.at);
    if (t.figure !== undefined) mark(w, 'figure', t.figure);
    if (t.offset !== undefined && !vec(t.offset)) err(`${w}: "offset" must be [x, y, z] metres`);
    if (t.pane !== undefined && (typeof t.pane !== 'string' || !t.pane.trim())) err(`${w}: "pane" must be a mesh name`);
    if (t.glass !== undefined) {
      const g = t.glass;
      unknownKeys(g, KNOWN_KEYS.scareGlass, `${w} glass`, err);
      mark(`${w} glass`, 'at', g.at);
      if (!vec(g.normal) || Math.abs(Math.hypot(g.normal[0], g.normal[1], g.normal[2]) - 1) > 1e-3) err(`${w} glass: "normal" must be a unit [x, y, z]`);
      if (!(typeof g.width === 'number' && g.width > 0) || !(typeof g.height === 'number' && g.height > 0)) err(`${w} glass: "width" and "height" must be metres > 0`);
      if (g.inset !== undefined && !(typeof g.inset === 'number' && g.inset >= 0 && g.inset < 0.1)) err(`${w} glass: "inset" must be 0..0.1 m`);
    }
  }
}

/**
 * scenes.json `stealth` (StealthSystem): watchers on a path or a mark, cones and ranges in sane
 * bounds, a torch inside its cone, the dampener's battery; its tuning keys (`stealth*`) in the
 * units STEALTH_TUNING_UNITS says.
 */
function checkStealth(id: string, s: ScenesData['scenes'][string], d: GameData, err: (m: string) => void): void {
  for (const [key, unit] of Object.entries(STEALTH_TUNING_UNITS)) {
    const v = s.tuning?.[key];
    if (v !== undefined && typeof v === 'object' && v.unit !== undefined && v.unit !== unit) err(`scene ${id} tuning ${key}: unit must be "${unit}"`);
  }
  const st = s.stealth;
  if (st === undefined) return;
  const w0 = `scene ${id} stealth`;
  if (!st || typeof st !== 'object') return err(`${w0}: must be an object`);
  unknownKeys(st, KNOWN_KEYS.stealth, w0, err);
  if (st.flag !== undefined && (typeof st.flag !== 'string' || !st.flag.trim())) err(`${w0}: "flag" must be a flag name`);
  if (st.restart !== undefined && !s.spawns?.[st.restart]) err(`${w0}: "restart" must name a spawn of scene ${id}${typeof st.restart === 'string' ? suggest(st.restart, Object.keys(s.spawns ?? {})).replace('known keys', 'spawns') : ''}`);
  if (!st.watchers || typeof st.watchers !== 'object') err(`${w0}: "watchers" must be an object of watchers by id`);
  for (const [wid, wd] of Object.entries(st.watchers ?? {})) {
    const w = `${w0} watcher ${wid}`;
    unknownKeys(wd, KNOWN_KEYS.watcher, w, err);
    if (!SLOT.test(wid)) err(`${w}: watcher ids are letters, digits and _`);
    if (wd.kind !== 'guard' && wd.kind !== 'scanner') err(`${w}: "kind" must be "guard" or "scanner"`);
    if ((wd.path === undefined) === (wd.at === undefined)) err(`${w}: give exactly one of "path" (a path of the scene) or "at" (a mark)`);
    if (wd.path !== undefined) {
      if (wd.kind === 'scanner') err(`${w}: a scanner stands at a mark ("at"), it never walks a path`);
      const pa = s.paths?.[wd.path];
      if (!pa) err(`${w}: "path" must name a path of scene ${id}${typeof wd.path === 'string' ? suggest(wd.path, Object.keys(s.paths ?? {})).replace('known keys', 'paths') : ''}`);
      else if (!(pa.points.length >= 2 && pa.speed > 0)) err(`${w}: its path needs 2+ points and a speed > 0`);
    }
    if (wd.at !== undefined && !s.marks?.[wd.at]) err(`${w}: "at" must name a mark of scene ${id}${typeof wd.at === 'string' ? suggest(wd.at, Object.keys(s.marks ?? {})).replace('known keys', 'marks') : ''}`);
    if (!(finite(wd.cone) && wd.cone > 0 && wd.cone <= 180)) err(`${w}: "cone" must be the full view angle, 0 < deg <= 180`);
    if (!(finite(wd.range) && wd.range > 0 && wd.range <= 40)) err(`${w}: "range" must be metres in 0..40`);
    if (wd.height !== undefined && !(finite(wd.height) && wd.height >= 0 && wd.height <= 6)) err(`${w}: "height" must be metres in 0..6`);
    if (wd.pause !== undefined && !(finite(wd.pause) && wd.pause >= 0)) err(`${w}: "pause" must be seconds >= 0`);
    if (wd.model !== undefined && d.assets.assets[wd.model]?.type !== 'model') err(`${w}: "model" must be a model asset id`);
    if (wd.sweep !== undefined) {
      unknownKeys(wd.sweep, KNOWN_KEYS.watcherSweep, `${w} sweep`, err);
      if (!(finite(wd.sweep.deg) && wd.sweep.deg > 0 && wd.sweep.deg <= 360) || !(finite(wd.sweep.period) && wd.sweep.period > 0)) err(`${w} sweep: "deg" 0..360 and "period" seconds > 0`);
    }
    if (wd.looks !== undefined) {
      const n = wd.path ? (s.paths?.[wd.path]?.points.length ?? 0) : 0;
      if (!Array.isArray(wd.looks)) err(`${w}: "looks" must be a list of { point, yaw, seconds }`);
      else for (const lk of wd.looks) {
        unknownKeys(lk, KNOWN_KEYS.watcherLook, `${w} look`, err);
        if (!Number.isInteger(lk.point) || lk.point < 0 || lk.point >= n) err(`${w} look: "point" must be the index of a point of its path (0..${n - 1})`);
        if (!finite(lk.yaw) || !(finite(lk.seconds) && lk.seconds > 0)) err(`${w} look: "yaw" degrees and "seconds" > 0`);
      }
    }
    if (wd.torch !== undefined) {
      unknownKeys(wd.torch, KNOWN_KEYS.watcherTorch, `${w} torch`, err);
      if (wd.kind !== 'guard') err(`${w}: only a guard carries a torch`);
      if (!(finite(wd.torch.cone) && wd.torch.cone > 0 && wd.torch.cone <= wd.cone)) err(`${w} torch: "cone" must be > 0 and no wider than the watcher's cone`);
      if (!(finite(wd.torch.range) && wd.torch.range > 0 && wd.torch.range <= wd.range)) err(`${w} torch: "range" must be > 0 and no longer than the watcher's range`);
    }
  }
  for (const [hid, hd] of Object.entries(st.hides ?? {})) {
    const w = `${w0} hide ${hid}`;
    unknownKeys(hd, KNOWN_KEYS.hide, w, err);
    if (!SLOT.test(hid)) err(`${w}: hide ids are letters, digits and _`);
    if (!s.marks?.[hd.at]) err(`${w}: "at" must name a mark of scene ${id}${typeof hd.at === 'string' ? suggest(hd.at, Object.keys(s.marks ?? {})).replace('known keys', 'marks') : ''}`);
    if (!Array.isArray(hd.half) || hd.half.length !== 2 || !hd.half.every((v) => finite(v) && v > 0 && v <= 3)) err(`${w}: "half" must be [x, z] half extents in metres (0..3)`);
  }
  const dp = st.dampener;
  if (dp !== undefined) {
    const w = `${w0} dampener`;
    unknownKeys(dp, KNOWN_KEYS.dampener, w, err);
    if (!(finite(dp.charge) && dp.charge > 0)) err(`${w}: "charge" must be seconds of use > 0`);
    if (!(finite(dp.recharge) && dp.recharge >= 0)) err(`${w}: "recharge" must be seconds per second >= 0 (0: it never recharges)`);
    const unit = (v: unknown) => finite(v) && (v as number) >= 0 && (v as number) <= 1;
    if (!unit(dp.low)) err(`${w}: "low" must be a share 0..1`);
    if (dp.minOn !== undefined && !unit(dp.minOn)) err(`${w}: "minOn" must be a share 0..1`);
    if (dp.start !== undefined && !unit(dp.start)) err(`${w}: "start" must be a share 0..1`);
    if (dp.flag !== undefined && (typeof dp.flag !== 'string' || !dp.flag.trim())) err(`${w}: "flag" must be a flag name`);
  }
}

/**
 * scenes.json `chase` (ChaseSystem) and `traversal` (its vault points and squeezes): the path
 * exists with 2+ points, speeds ordered min <= base <= max with min > 0, sane distances, the
 * burst's cost a share, the scripted point on the path, the restart spawn; traversal rows in
 * sane bounds, a vault's interactable an interactable of the scene; tuning keys (`chase*`,
 * `vault*`, `squeeze*`) in the units CHASE_TUNING_UNITS says.
 */
function checkChase(id: string, s: ScenesData['scenes'][string], d: GameData, err: (m: string) => void): void {
  for (const [key, unit] of Object.entries(CHASE_TUNING_UNITS)) {
    const v = s.tuning?.[key];
    if (v !== undefined && typeof v === 'object' && v.unit !== undefined && v.unit !== unit) err(`scene ${id} tuning ${key}: unit must be "${unit}"`);
  }
  const pos = (v: unknown) => finite(v) && (v as number) > 0;
  const c = s.chase;
  if (c !== undefined) {
    const w = `scene ${id} chase`;
    if (!c || typeof c !== 'object') return err(`${w}: must be an object`);
    unknownKeys(c, KNOWN_KEYS.chase, w, err);
    const pa = typeof c.path === 'string' ? s.paths?.[c.path] : undefined;
    if (!pa) err(`${w}: "path" must name a path of scene ${id}${typeof c.path === 'string' ? suggest(c.path, Object.keys(s.paths ?? {})).replace('known keys', 'paths') : ''}`);
    else if (!(Array.isArray(pa.points) && pa.points.length >= 2)) err(`${w}: its path needs 2+ points`);
    const sp = c.speed;
    if (!sp || typeof sp !== 'object') err(`${w}: "speed" must be { base, max, min } in m/s`);
    else {
      unknownKeys(sp, KNOWN_KEYS.chaseSpeed, `${w} speed`, err);
      if (!(pos(sp.min) && pos(sp.base) && pos(sp.max) && sp.min <= sp.base && sp.base <= sp.max && sp.max <= 12)) err(`${w} speed: m/s with 0 < min <= base <= max <= 12 (min > 0: it always closes on her)`);
    }
    if (!(pos(c.catchDistance) && c.catchDistance <= 4)) err(`${w}: "catchDistance" must be metres in (0, 4]`);
    if (!(pos(c.startGap) && c.startGap <= 60)) err(`${w}: "startGap" must be metres in (0, 60]`);
    if (!(finite(c.losBuy) && c.losBuy >= 0 && c.losBuy <= 20)) err(`${w}: "losBuy" must be seconds in 0..20`);
    if (c.burst !== undefined) {
      unknownKeys(c.burst, KNOWN_KEYS.chaseBurst, `${w} burst`, err);
      if (!(pos(c.burst.seconds) && c.burst.seconds <= 20)) err(`${w} burst: "seconds" must be in (0, 20]`);
      if (!(pos(c.burst.cost) && c.burst.cost <= 1)) err(`${w} burst: "cost" must be a share of a full charge in (0, 1]`);
      if (!s.stealth?.dampener) err(`${w} burst: burning the dampener needs the scene's stealth.dampener (the battery)`);
    }
    if (c.scriptedAt !== undefined) {
      // the length ChaseSystem measures: along the Catmull-Rom spline through the points (longer than the chords round corners and over bumps)
      const L = pa && Array.isArray(pa.points) && pa.points.length >= 2 ? new ChasePath(pa.points).length : 0;
      if (!(finite(c.scriptedAt) && c.scriptedAt >= 0 && c.scriptedAt <= L + 1)) err(`${w}: "scriptedAt" must be metres along its path (0..${L.toFixed(1)})`);
    }
    if (c.restart !== undefined && !s.spawns?.[c.restart]) err(`${w}: "restart" must name a spawn of scene ${id}${typeof c.restart === 'string' ? suggest(c.restart, Object.keys(s.spawns ?? {})).replace('known keys', 'spawns') : ''}`);
    if (c.model !== undefined && d.assets.assets[c.model]?.type !== 'model') err(`${w}: "model" must be a model asset id`);
  }
  for (const [name, t] of Object.entries(s.traversal ?? {})) {
    const w = `scene ${id} traversal ${name}`;
    if (!t || typeof t !== 'object') {
      err(`${w}: must be an object`);
      continue;
    }
    unknownKeys(t, KNOWN_KEYS.traversal, w, err);
    if (!SLOT.test(name)) err(`${w}: names are letters, digits and _`);
    if (t.kind !== 'vault' && t.kind !== 'squeeze') err(`${w}: "kind" must be "vault" or "squeeze"`);
    if (!(Array.isArray(t.pos) && t.pos.length === 3 && t.pos.every(finite))) err(`${w}: "pos" must be [x, y, z] metres`);
    if (!finite(t.yaw)) err(`${w}: "yaw" must be degrees`);
    if (!(pos(t.width) && t.width <= 8)) err(`${w}: "width" must be metres in (0, 8]`);
    if (!(pos(t.depth) && t.depth <= 6)) err(`${w}: "depth" must be metres in (0, 6]`);
    if (t.kind === 'vault') {
      if (!(pos(t.height) && (t.height as number) <= 1.3)) err(`${w}: a vault needs "height", its top in (0, 1.3] m (taller is a climb, not a vault)`);
      if (t.interact !== undefined && !(s.interactables ?? []).some((i) => i.id === t.interact)) err(`${w}: "interact" must name an interactable of scene ${id}`);
    } else {
      if (t.height !== undefined || t.interact !== undefined) err(`${w}: "height" and "interact" belong to a vault`);
      if (pos(t.width) && t.width < 0.62) err(`${w}: a squeeze's gap must be at least 0.62 m (her body)`);
    }
  }
}

function checkCast(id: string, s: ScenesData['scenes'][string], d: GameData, err: (m: string) => void): void {
  const vec = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every(finite);
  const unit = (v: unknown): boolean => finite(v) && (v as number) >= 0 && (v as number) <= 1;
  for (const [name, r] of Object.entries(s.characterLights ?? {})) {
    const w = `scene ${id} characterLight ${name}`;
    unknownKeys(r, KNOWN_KEYS.characterLight, w, err);
    if (!SLOT.test(name)) err(`${w}: rig names are letters, digits and _`);
    if (!vec(r.fill) || !r.fill.every((x) => x >= 0)) err(`${w}: "fill" must be linear [r, g, b] >= 0`);
    if (!vec(r.dir) || r.dir.every((x) => x === 0)) err(`${w}: "dir" must be a non-zero [x, y, z] (model frame)`);
    if (!unit(r.wrap)) err(`${w}: "wrap" must be 0..1`);
    if (!unit(r.body)) err(`${w}: "body" must be 0..1`);
    if (!(finite(r.faceFrom) && finite(r.faceFull) && r.faceFrom >= 0 && r.faceFull > r.faceFrom)) err(`${w}: "faceFrom" < "faceFull" (model-space heights, m)`);
    if (r.screen !== undefined) {
      unknownKeys(r.screen, KNOWN_KEYS.characterLightScreen, `${w} screen`, err);
      if (!vec(r.screen.at)) err(`${w} screen: "at" must be [x, y, z] (model frame, m)`);
      if (!vec(r.screen.color) || !r.screen.color.every((x) => x >= 0)) err(`${w} screen: "color" must be linear [r, g, b] >= 0`);
      if (!(finite(r.screen.reach) && r.screen.reach > 0)) err(`${w} screen: "reach" must be metres > 0`);
    }
    if (r.note !== undefined && typeof r.note !== 'string') err(`${w}: "note" must be text`);
  }
  for (const [name, c] of Object.entries(s.cast ?? {})) {
    const w = `scene ${id} cast ${name}`;
    unknownKeys(c, KNOWN_KEYS.castMember, w, err);
    if (!SLOT.test(name)) err(`${w}: cast ids are letters, digits and _`);
    if (typeof c.model !== 'string') err(`${w}: "model" must be a model asset id`);
    else modelRef(c.model, d.assets, w, err);
    if (c.mark !== undefined && !s.marks?.[c.mark]) err(`${w}: no mark "${c.mark}" in this scene`);
    if (c.light !== undefined && !s.characterLights?.[c.light]) err(`${w}: no characterLights rig "${c.light}" in this scene`);
    if (c.takes !== undefined) {
      if (!c.takes || typeof c.takes !== 'object' || Array.isArray(c.takes)) err(`${w}: "takes" must be { slot: take name }`);
      else for (const [slot, t] of Object.entries(c.takes)) {
        if (!SLOT.test(slot)) err(`${w} takes: slot "${slot}" must be a name`);
        if (typeof t !== 'string' || !(t === '' || /^A_[A-Za-z0-9]+_[A-Za-z0-9]+$/.test(t))) err(`${w} takes.${slot}: "${String(t)}" must be a take name A_<Name>_<Take> (or "" for none)`);
      }
    }
    if (c.flag !== undefined && !(typeof c.flag === 'string' && c.flag.length > 0)) err(`${w}: "flag" must be a flag name`);
    if (c.body !== undefined && !(Array.isArray(c.body) && c.body.length === 2 && c.body.every((x) => finite(x) && x > 0))) err(`${w}: "body" must be [half width, height] (m > 0)`);
    if (c.headHeight !== undefined && !(finite(c.headHeight) && c.headHeight > 0)) err(`${w}: "headHeight" must be metres > 0`);
    if (c.turn !== undefined && !unit(c.turn)) err(`${w}: "turn" must be 0..1`);
    if (c.seed !== undefined && !finite(c.seed)) err(`${w}: "seed" must be a number`);
    if (c.traits !== undefined && !(Array.isArray(c.traits) && c.traits.every((t) => typeof t === 'string' && SLOT.test(t)))) err(`${w}: "traits" must be a list of names`);
    if (c.screen !== undefined) {
      unknownKeys(c.screen, KNOWN_KEYS.castScreen, `${w} screen`, err);
      if (!unit(c.screen.gain)) err(`${w} screen: "gain" must be 0..1`);
      if (c.screen.tint !== undefined && !(typeof c.screen.tint === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.screen.tint))) err(`${w} screen: "tint" must be #rrggbb`);
    }
    if (c.note !== undefined && typeof c.note !== 'string') err(`${w}: "note" must be text`);
  }
}

/** A scene's `acting`: faces by line (a line of this scene) and by cue, per cast id. */
function checkActing(id: string, s: ScenesData['scenes'][string], d: GameData, err: (m: string) => void): void {
  const a = s.acting;
  if (a === undefined) return;
  const w = `scene ${id} acting`;
  if (!a || typeof a !== 'object' || Array.isArray(a)) {
    err(`${w}: must be { lines?, cues?, note? }`);
    return;
  }
  unknownKeys(a, KNOWN_KEYS.acting, w, err);
  const lineScene = new Map<string, string>();
  for (const seq of Object.values(d.dialogue.sequences)) for (const l of seq.lines) lineScene.set(l.id, seq.scene ?? '');
  const faces = (where: string, m: unknown): void => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      err(`${where}: must be { cast id: expression }`);
      return;
    }
    for (const [cast, e] of Object.entries(m as Record<string, unknown>)) {
      if (!SLOT.test(cast)) err(`${where}: cast id "${cast}" must be a name`);
      if (!isActingFace(e)) err(`${where}.${cast}: "${String(e)}" is not an expression (${ACTING_FACES.join(', ')})`);
    }
  };
  for (const [key, m] of Object.entries(a.lines ?? {})) {
    const sc = lineScene.get(key);
    if (sc === undefined) err(`${w} lines: no dialogue line "${key}"`);
    else if (sc !== id) err(`${w} lines: "${key}" is a line of scene ${sc}`);
    faces(`${w} lines.${key}`, m);
  }
  for (const [key, m] of Object.entries(a.cues ?? {})) {
    if (!SLOT.test(key)) err(`${w} cues: "${key}" must be a name`);
    faces(`${w} cues.${key}`, m);
  }
  if (a.note !== undefined && typeof a.note !== 'string') err(`${w}: "note" must be text`);
}

/** A scene's marks, walker paths and beat timelines. */
function checkLayout(id: string, s: ScenesData['scenes'][string], d: GameData, err: (m: string) => void): void {
  checkSceneTuning(id, s, err);
  for (const [name, m] of Object.entries(s.marks ?? {})) {
    const w = `scene ${id} mark ${name}`;
    unknownKeys(m, KNOWN_KEYS.mark, w, err);
    if (!SLOT.test(name)) err(`${w}: mark names are letters, digits and _`);
    if (!vec3(m.pos)) err(`${w}: "pos" must be [x, y, z] metres`);
    if (m.yaw !== undefined && !finite(m.yaw)) err(`${w}: "yaw" must be degrees`);
    if (m.face !== undefined && !(Array.isArray(m.face) && m.face.length === 2 && m.face.every(finite))) err(`${w}: "face" must be a point [x, z]`);
    if (m.yaw !== undefined && m.face !== undefined) err(`${w}: give "yaw" or "face", not both`);
    if (m.gaze !== undefined && !(Array.isArray(m.gaze) && m.gaze.length === 3 && m.gaze.every(finite))) err(`${w}: "gaze" must be a point [x, y, z]`);
    if (m.model !== undefined) modelRef(m.model, d.assets, w, err);
  }
  for (const [name, p] of Object.entries(s.paths ?? {})) {
    const w = `scene ${id} path ${name}`;
    unknownKeys(p, KNOWN_KEYS.path, w, err);
    if (!SLOT.test(name)) err(`${w}: path names are letters, digits and _`);
    if (!Array.isArray(p.points) || p.points.length < 2 || !p.points.every(vec3)) err(`${w}: "points" must be two or more [x, y, z]`);
    if (!(finite(p.speed) && p.speed > 0)) err(`${w}: "speed" must be m/s > 0`);
    if (p.start !== undefined && !(finite(p.start) && p.start >= 0)) err(`${w}: "start" must be metres >= 0`);
    if (p.model !== undefined) modelRef(p.model, d.assets, w, err);
  }
  // dust volumes: a box (centre, positive half extents, metres) and its share of the motes
  for (const [name, d] of Object.entries(s.dust ?? {})) {
    const w = `scene ${id} dust ${name}`;
    unknownKeys(d, KNOWN_KEYS.dustVolume, w, err);
    const vec = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));
    if (!vec(d.centre)) err(`${w}: centre must be [x, y, z] (metres)`);
    if (!vec(d.half) || !d.half.every((x) => x > 0)) err(`${w}: half must be three positive half extents (metres)`);
    if (typeof d.share !== 'number' || !(d.share > 0 && d.share <= 1)) err(`${w}: share must be a number in (0, 1]`);
  }
  checkCast(id, s, d, err);
  checkActing(id, s, d, err);
  checkScareTargets(id, s, d, err);
  checkStealth(id, s, d, err);
  checkChase(id, s, d, err);
  for (const [name, list] of Object.entries(s.beats ?? {})) {
    const w = `scene ${id} beats ${name}`;
    if (!SLOT.test(name)) err(`${w}: timeline names are letters, digits and _`);
    if (!Array.isArray(list) || !list.length) {
      err(`${w}: must be a list of beats`);
      continue;
    }
    const ids = new Set<string>();
    let last = -Infinity;
    list.forEach((b, i) => {
      unknownKeys(b, KNOWN_KEYS.beat, `${w}[${i}]`, err);
      if (!(finite(b.t) && b.t >= 0)) err(`${w}[${i}]: "t" must be seconds >= 0`);
      else if (b.t < last) err(`${w}[${i}]: beats must be in time order (t ${b.t} after ${last})`);
      else last = b.t;
      if (!(typeof b.id === 'string' && SLOT.test(b.id))) err(`${w}[${i}]: "id" must be a name (letters, digits, _)`);
      else if (ids.has(b.id)) err(`${w}[${i}]: duplicate beat "${b.id}"`);
      else ids.add(b.id);
      if (b.duration !== undefined && !(finite(b.duration) && b.duration >= 0)) err(`${w}[${i}]: "duration" must be seconds >= 0`);
      if (b.note !== undefined && typeof b.note !== 'string') err(`${w}[${i}]: "note" must be text`);
    });
  }
}

function unknownKeys(obj: unknown, allowed: readonly string[] | undefined, where: string, report: (m: string) => void): void {
  if (!allowed || !obj || typeof obj !== 'object' || Array.isArray(obj)) return;
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) report(`${where}: unknown key "${k}"${suggest(k, allowed)}`);
}

/** {placeholders} in a string. */
const placeholders = (s: string): string[] => (s.match(/\{[^}]*\}/g) ?? []).map((b) => b.slice(1, -1));

/**
 * Cross-reference checks across the JSON files in /src/data. Catches the
 * authoring mistakes that otherwise fail quietly at runtime: duplicate ids,
 * references to things that do not exist, typos in "do" actions, cutscene
 * events after the cutscene ends, asset paths written the wrong way.
 *
 * `sceneModules` are the scene file names that exist in src/scenes (without
 * ".ts"; see sceneModuleNames() in src/scenes/index.ts). A scene whose
 * "module" is not one of them is an error.
 *
 * Runs in the game (dev, ?debug), in `npm test`, and at build time (the
 * validate-data plugin in vite.config.ts), so a broken edit fails the build.
 */
export function checkData(d: GameData, sceneModules: string[]): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => errors.push(m);
  const warn = (m: string) => warnings.push(m);

  const assetIds = new Set(Object.keys(d.assets.assets));
  const seqIds = new Set(Object.keys(d.dialogue.sequences));
  const objIds = new Set(Object.keys(d.objectives.objectives));
  const cutIds = new Set(Object.keys(d.cutscenes.cutscenes));
  const sceneIds = new Set(Object.keys(d.scenes.scenes));
  const speakerIds = new Set(Object.keys(d.dialogue.speakers));
  const lineIds = new Set<string>();
  const assetOfType = (id: string, type: string) => d.assets.assets[id]?.type === type;

  // ---------------------------------------------------------------- assets
  unknownKeys(d.assets, KNOWN_KEYS.manifest, 'assets', err);
  for (const [id, a] of Object.entries(d.assets.assets)) {
    unknownKeys(a, KNOWN_KEYS.asset, `assets ${id}`, err);
    // placeholder parameters grow with the generators: a stray key is a warning, not a build failure
    if ('placeholder' in a && a.placeholder) unknownKeys(a.placeholder, KNOWN_KEYS.placeholder[a.type], `assets ${id} placeholder`, warn);
    if ('vary' in a && a.vary !== undefined) {
      const v = a.vary as Record<string, unknown>;
      unknownKeys(v, KNOWN_KEYS.assetVary, `assets ${id} vary`, err);
      if (a.type !== 'audio') err(`assets ${id}: "vary" is for audio assets`);
      if (v.rate !== undefined && !(typeof v.rate === 'number' && v.rate >= 0 && v.rate <= 0.5)) err(`assets ${id} vary.rate: a fraction 0..0.5 (0.05 = +-5 %)`);
      if (v.gain !== undefined && !(typeof v.gain === 'number' && v.gain >= 0 && v.gain <= 12)) err(`assets ${id} vary.gain: dB 0..12`);
    }
    if (!ASSET_TYPES.has(a.type)) {
      err(`assets ${id}: unknown type "${a.type}" (use texture, model, audio or image)`);
      continue;
    }
    // every asset, audio included: a caption-only or procedural sound says so with { "kind": "silence" }
    if (!a.placeholder) err(`assets ${id}: needs a "placeholder" so the game runs without the file${a.type === 'audio' ? ' (a caption-only or procedural sound: { "kind": "silence" })' : ''}`);
    if (a.src) {
      if (/^(\/|public\/|assets\/)/.test(a.src)) {
        err(`assets ${id}: src "${a.src}" should be relative to public/assets/ (e.g. "audio/voice/x.ogg"), without a leading / or "public/" or "assets/"`);
      } else if (!/^(https?:|data:|blob:)/.test(a.src) && !EXTENSIONS[a.type].test(a.src)) {
        warn(`assets ${id}: src "${a.src}" has an unusual file type for a ${a.type}`);
      }
      if (/\s/.test(a.src)) warn(`assets ${id}: src "${a.src}" contains spaces; rename the file to avoid broken links`);
    }
  }

  // -------------------------------------------------------------- dialogue
  unknownKeys(d.dialogue, KNOWN_KEYS.dialogue, 'dialogue', err);
  for (const [sp, v] of Object.entries(d.dialogue.speakers)) unknownKeys(v, KNOWN_KEYS.speaker, `dialogue speaker ${sp}`, err);
  for (const [sid, seq] of Object.entries(d.dialogue.sequences)) {
    unknownKeys(seq, KNOWN_KEYS.sequence, `dialogue ${sid}`, err);
    unknownKeys(seq.phoneCall, KNOWN_KEYS.phoneCall, `dialogue ${sid} phoneCall`, err);
    if (!sceneIds.has(seq.scene)) err(`dialogue ${sid}: unknown scene "${seq.scene}"`);
    if (!seq.lines?.length) err(`dialogue ${sid}: has no lines`);
    if (seq.progression !== undefined && typeof seq.progression !== 'boolean') err(`dialogue ${sid}: "progression" must be true or false`);
    if (seq.progression && seq.lockInput) err(`dialogue ${sid}: "progression" and "lockInput" together: a locked line already refuses every use; drop "progression"`);
    if (seq.progression && seq.phoneCall) err(`dialogue ${sid}: "progression" on a phone call: examines play on 'main' and never cut a call; drop "progression"`);
    if (seq.phoneCall) {
      const c = seq.phoneCall.caller;
      const known = speakerIds.has(c) || Object.values(d.dialogue.speakers).some((s) => s.name === c);
      if (!known) err(`dialogue ${sid}: phone caller "${c}" is not a speaker`);
      const ring = seq.phoneCall.ring;
      if (ring !== undefined && typeof ring !== 'boolean') {
        const where = `dialogue ${sid} phoneCall.ring`;
        if (typeof ring !== 'object' || ring === null) err(`${where}: must be true / false or { pattern, maxRings, pickup, callBack, volume }`);
        else {
          unknownKeys(ring, KNOWN_KEYS.phoneRing, where, err);
          const p = ring.pattern;
          if (p !== undefined && (!Array.isArray(p) || p.length < 2 || p.length % 2 !== 0 || p.some((v) => !(typeof v === 'number' && v > 0))))
            err(`${where}: "pattern" must be on/off pairs of seconds, all positive (e.g. [0.4, 0.2, 0.4, 2.0])`);
          if (ring.maxRings !== undefined && !(Number.isInteger(ring.maxRings) && ring.maxRings >= 1)) err(`${where}: "maxRings" must be a whole number, 1 or more`);
          for (const k of ['pickup', 'callBack'] as const) if (ring[k] !== undefined && !(typeof ring[k] === 'number' && ring[k]! >= 0 && ring[k]! <= 10)) err(`${where}: "${k}" must be seconds (0-10)`);
          if (ring.volume !== undefined && !(typeof ring.volume === 'number' && ring.volume >= 0 && ring.volume <= 4)) err(`${where}: "volume" must be 0-4`);
        }
      }
      if (seq.phoneCall.onMissed?.length && !(typeof ring === 'object' && ring?.maxRings))
        warn(`dialogue ${sid}: phoneCall "onMissed" never runs: the call rings until answered (give ring.maxRings)`);
      if (!assetIds.has('sfx.phone.ring') && ring) err(`dialogue ${sid}: a ringing call needs the "sfx.phone.ring" asset`);
      for (const k of ['speaker', 'hangUp'] as const)
        if (seq.phoneCall[k] !== undefined && typeof seq.phoneCall[k] !== 'boolean') err(`dialogue ${sid} phoneCall.${k}: must be true or false`);
    }
    const sceneTriggers = new Set((d.scenes.scenes[seq.scene]?.triggers ?? []).map((t) => t.id));
    for (const line of seq.lines ?? []) {
      const where = `dialogue ${sid} line ${line.id}`;
      if (!line.id) {
        err(`dialogue ${sid}: a line has no id`);
        continue;
      }
      unknownKeys(line, KNOWN_KEYS.line, where, err);
      unknownKeys(line.waitFor, KNOWN_KEYS.waitFor, `${where} waitFor`, err);
      for (const ch of line.choices ?? []) unknownKeys(ch, KNOWN_KEYS.choice, `${where} choice ${ch.id}`, err);
      if (lineIds.has(line.id)) err(`dialogue: duplicate line id "${line.id}"`);
      lineIds.add(line.id);
      const type = line.type ?? 'line';
      if (!LINE_TYPES.has(type)) err(`${where}: unknown type "${type}"`);
      if (type === 'line' && (!line.speaker || !speakerIds.has(line.speaker))) err(`${where}: unknown speaker "${line.speaker}"`);
      if (line.voice && !assetIds.has(line.voice)) err(`${where}: voice "${line.voice}" not in assets.json`);
      else if (line.voice && !assetOfType(line.voice, 'audio')) err(`${where}: voice "${line.voice}" is not an audio asset`);
      if (line.sound && !assetIds.has(line.sound)) err(`${where}: sound "${line.sound}" not in assets.json`);
      if (line.volume !== undefined && !(typeof line.volume === 'number' && line.volume > 0 && line.volume <= 1)) err(`${where}: "volume" is a linear gain over 0 up to 1 (a quiet line), got ${line.volume}`);
      if (!line.text?.trim()) err(`${where}: empty text`);
      // a "sound" line is a caption for a stage direction, never speech: "[Curfew sirens]" (a spoken
      // line typed as a sound would skip the word-for-word check and the speech duck)
      else if (type === 'sound' && !/^\[[^\[\]]+\]$/.test(line.text.trim())) err(`${where}: a "sound" line is a bracketed sound description like "[Curfew sirens]", got "${line.text}"`);
      if (line.text && (line.text.split('*').length - 1) % 2) warn(`${where}: unmatched * (emphasis) in text`);
      if (line.waitFor?.trigger && !sceneTriggers.has(line.waitFor.trigger)) err(`${where}: waits for trigger "${line.waitFor.trigger}" that scene ${seq.scene} does not have`);
      checkChoices(line, seq, sid, where, d.dialogue.sequences, err);
      checkCondition(line.if, where, err);

      // naming convention: <scene>_<nnn>_<speaker>
      const m = LINE_ID.exec(line.id);
      if (!m) warn(`${where}: id should look like <scene>_<nnn>_<speaker>, e.g. ${seq.scene}_010_${line.speaker ?? 'leah'}`);
      else {
        const [, scenePart, , who] = m;
        // "test" is accepted as short for "test_room"
        if (scenePart !== seq.scene && !seq.scene.startsWith(scenePart + '_')) warn(`${where}: id starts with "${scenePart}" but the sequence is in scene "${seq.scene}"`);
        if (type === 'line' && line.speaker && who !== line.speaker) warn(`${where}: id ends with "${who}" but the speaker is "${line.speaker}"`);
      }
    }
  }

  // ---------------------------------------------------------------- scenes
  const checkActions = (where: string, actions: TriggerAction[] | undefined, sceneId?: string) => {
    const list = actions ?? [];
    list.forEach((a, i) => {
      if (!ACTIONS.has(a.do)) {
        err(`${where}: unknown action "do": "${a.do}"${renamedDo(a.do, [...ACTIONS])}`);
        return;
      }
      unknownKeys(a, ['do', ...KNOWN_KEYS.action[a.do]], `${where} action "${a.do}"`, err);
      if (a.do === 'scene' && i < list.length - 1)
        err(`${where}: actions after "scene" never run (the scene is over): put ${list.slice(i + 1).map((x) => `"${x.do}"`).join(', ')} before it`);
      if (a.do === 'checkpoint' && a.spawn && sceneId && !d.scenes.scenes[sceneId]?.spawns?.[a.spawn]) err(`${where}: checkpoint spawn "${a.spawn}" is not a spawn of scene ${sceneId}`);
      if (a.do === 'checkpoint' && a.id !== undefined && (typeof a.id !== 'string' || !a.id)) err(`${where}: checkpoint "id" must be a non-empty string`);
      if (a.do === 'objective' && !objIds.has(a.id)) err(`${where}: unknown objective "${a.id}"`);
      if (a.do === 'dialogue' && !seqIds.has(a.sequence)) err(`${where}: unknown dialogue sequence "${a.sequence}"`);
      if (a.do === 'cutscene' && !cutIds.has(a.id)) err(`${where}: unknown cutscene "${a.id}"`);
      if (a.do === 'sound' && !assetIds.has(a.asset)) err(`${where}: unknown sound "${a.asset}"`);
      if (a.do === 'scene') {
        if (!sceneIds.has(a.id)) err(`${where}: unknown scene "${a.id}"`);
        else if (a.spawn && !d.scenes.scenes[a.id].spawns?.[a.spawn]) err(`${where}: scene "${a.id}" has no spawn "${a.spawn}"`);
        checkFade(a.fadeOut, `${where} action "scene" fadeOut`, err);
        checkFade(a.fadeIn, `${where} action "scene" fadeIn`, err);
      }
      if (a.do === 'flag' && !a.key) err(`${where}: flag without a "key"`);
      if (a.do === 'scare') {
        const sc = d.scares?.scares[a.id];
        if (!sc) err(`${where}: unknown scare "${a.id}" (an id of scares.json${d.scares ? `: ${Object.keys(d.scares.scares).join(', ') || 'none'}` : ''})`);
        else if (sceneId && sc.scene !== sceneId) err(`${where}: scare "${a.id}" belongs to scene ${sc.scene}, not ${sceneId}`);
      }
      if (a.do === 'suit' && typeof a.on !== 'boolean') err(`${where}: "suit" needs "on": true or false`);
      if (a.do === 'suit' && a.auto !== undefined && typeof a.auto !== 'boolean') err(`${where}: "suit" "auto" must be true or false`);
    });
  };

  unknownKeys(d.scenes, KNOWN_KEYS.scenes, 'scenes', err);
  if (!sceneIds.has(d.scenes.startScene)) err(`scenes: startScene "${d.scenes.startScene}" unknown`);
  else if (!d.scenes.scenes[d.scenes.startScene].module) err(`scenes: startScene "${d.scenes.startScene}" has no "module" (scene file): the game could not fall back to it`);
  const backdrop = d.scenes.titleBackdrop;
  if (backdrop !== undefined) {
    if (typeof backdrop !== 'string' || !sceneIds.has(backdrop)) err(`scenes: titleBackdrop "${backdrop}" unknown`);
    else if (!d.scenes.scenes[backdrop].module) warn(`scenes: titleBackdrop "${backdrop}" has no scene file yet; the title shows startScene "${d.scenes.startScene}"`);
  }
  const seenOrder = new Set<string>();
  for (const id of d.scenes.order) {
    if (!sceneIds.has(id)) err(`scenes: order lists unknown scene "${id}"`);
    if (seenOrder.has(id)) err(`scenes: order lists "${id}" twice`);
    seenOrder.add(id);
  }
  for (const [id, s] of Object.entries(d.scenes.scenes)) {
    unknownKeys(s, KNOWN_KEYS.scene, `scene ${id}`, err);
    if (s.environment) {
      unknownKeys(s.environment, KNOWN_KEYS.environment, `scene ${id} environment`, err);
      unknownKeys(s.environment.fog, KNOWN_KEYS.fog, `scene ${id} environment.fog`, err);
      unknownKeys(s.environment.ambient, KNOWN_KEYS.ambient, `scene ${id} environment.ambient`, err);
    }
    unknownKeys(s.suit, KNOWN_KEYS.suit, `scene ${id} suit`, err);
    if (s.suit !== undefined) checkSuit(s.suit, `scene ${id} suit`, err);
    // the pause card shows the title to the player (ART r9 #11): the chapter's name, never a build id
    if (typeof s.title !== 'string' || !s.title.trim()) err(`scene ${id}: "title" must be a non-empty string`);
    else if (/^\s*(?:P\.\d|\d+\.\d+[a-z]?)\b/i.test(s.title)) err(`scene ${id}: "title" "${s.title}" starts with a build id: the pause card shows it, use the player-facing name only`);
    for (const [sp, v] of Object.entries(s.spawns ?? {})) unknownKeys(v, KNOWN_KEYS.spawn, `scene ${id} spawn ${sp}`, err);
    if (s.titleView !== undefined) {
      const tv = s.titleView;
      unknownKeys(tv, KNOWN_KEYS.titleView, `scene ${id} titleView`, err);
      const v3 = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
      if (!v3(tv.pos) || !v3(tv.look)) err(`scene ${id} titleView: "pos" and "look" must be [x, y, z]`);
      if (tv.fov !== undefined && !(tv.fov >= 20 && tv.fov <= 90)) err(`scene ${id} titleView: "fov" must be 20..90 degrees`);
    }
    if (s.tvBattery !== undefined) {
      const b = s.tvBattery;
      unknownKeys(b, KNOWN_KEYS.tvBattery, `scene ${id} tvBattery`, err);
      if (!(b.walkSeconds > 0) || !(b.runFactor >= 1)) err(`scene ${id} tvBattery: "walkSeconds" must be > 0 and "runFactor" >= 1`);
      if (!(b.start > 0 && b.start <= 1) || !(b.low >= 0 && b.low < b.start)) err(`scene ${id} tvBattery: need 0 < "start" <= 1 and 0 <= "low" < "start"`);
      if (b.holdAt !== undefined && !(Array.isArray(b.holdAt) && b.holdAt.length === 3 && b.holdAt.every((n) => finite(n)))) err(`scene ${id} tvBattery: "holdAt" must be [x, y, z] (camera space, metres)`);
      if (b.holdTilt !== undefined && !(finite(b.holdTilt) && Math.abs(b.holdTilt) <= Math.PI)) err(`scene ${id} tvBattery: "holdTilt" must be radians in -pi..pi`);
    }
    (s.lightZones ?? []).forEach((z, i) => unknownKeys(z, KNOWN_KEYS.lightZone, `scene ${id} lightZones[${i}]`, err));
    checkLayout(id, s, d, err);
    checkLights(s.lights, `scene ${id}`, err);
    if (s.glows !== undefined) checkGlows(s.glows, `scene ${id} glows`, err, d.assets);
    if (s.bake !== undefined) checkBake(s.bake, `scene ${id} bake`, err);
    if (s.framedCalls !== undefined && typeof s.framedCalls !== 'boolean') err(`scene ${id}: "framedCalls" must be true or false`);
    if (s.armsRig !== undefined && s.armsRig !== 'leah' && s.armsRig !== 'home') err(`scene ${id}: "armsRig" must be "leah" or "home"`);
    if (s.roomTone !== undefined && !(finite(s.roomTone) && s.roomTone >= 0 && s.roomTone <= 1)) err(`scene ${id}: "roomTone" must be 0..1`);
    if (s.reverb !== undefined && !(REVERB_NAMES as readonly string[]).includes(s.reverb)) err(`scene ${id}: unknown reverb "${s.reverb}"${suggest(String(s.reverb), [...REVERB_NAMES]).replace('known keys', 'use')}`);
    for (const [sid, so] of Object.entries(s.sounds ?? {})) {
      const w = `scene ${id} sound ${sid}`;
      unknownKeys(so, KNOWN_KEYS.sound, w, err);
      if (!SLOT.test(sid)) err(`${w}: sound names are letters, digits and _`);
      if (typeof so.sound !== 'string' || d.assets.assets[so.sound]?.type !== 'audio') err(`${w}: "sound" must be an audio asset id`);
      if (!vec3(so.pos)) err(`${w}: "pos" must be [x, y, z] metres`);
      if (so.volume !== undefined && !(finite(so.volume) && so.volume >= 0)) err(`${w}: "volume" must be >= 0`);
      if (so.refDistance !== undefined && !(finite(so.refDistance) && so.refDistance > 0)) err(`${w}: "refDistance" must be metres > 0`);
      if (so.loop !== undefined && typeof so.loop !== 'boolean') err(`${w}: "loop" must be true or false`);
    }
    if (s.module && !sceneModules.includes(s.module)) err(`scene ${id}: uses "module": "${s.module}" but there is no file src/scenes/${s.module}.ts`);
    if (s.module && !s.spawns?.default) warn(`scene ${id}: has no "default" spawn`);
    if (s.objective !== undefined && s.objective !== null && (typeof s.objective !== 'string' || !objIds.has(s.objective)))
      err(`scene ${id}: unknown objective "${s.objective}" (use an id from objectives.json, or null for none)`);
    checkFade(s.fadeIn, `scene ${id} fadeIn`, err);
    checkFade(s.fadeOut, `scene ${id} fadeOut`, err);
    const ids = new Set<string>();
    const dupe = (kind: string, tid: string) => {
      if (ids.has(tid)) err(`scene ${id}: duplicate ${kind} id "${tid}"`);
      ids.add(tid);
    };
    for (const t of s.triggers ?? []) {
      dupe('trigger', t.id);
      const shape = (t as { shape?: string }).shape;
      if (!shape || !TRIGGER_SHAPES.has(shape)) err(`scene ${id} trigger ${t.id}: unknown shape "${shape}" (use box or timer)`);
      else unknownKeys(t, KNOWN_KEYS.trigger[shape], `scene ${id} trigger ${t.id}`, err);
      if (t.shape === 'box') {
        if (!Array.isArray(t.pos) || t.pos.length !== 3) err(`scene ${id} trigger ${t.id}: box needs "pos": [x, y, z]`);
        if (!Array.isArray(t.size) || t.size.length !== 3 || t.size.some((v) => !(v > 0))) err(`scene ${id} trigger ${t.id}: size must be positive on every axis`);
      } else if (t.shape === 'timer' && !(typeof t.after === 'number' && t.after >= 0)) err(`scene ${id} trigger ${t.id}: timer needs "after": seconds (0 or more)`);
      if (!t.actions?.length) warn(`scene ${id} trigger ${t.id}: has no actions`);
      checkCondition(t.if, `scene ${id} trigger ${t.id}`, err);
      checkActions(`scene ${id} trigger ${t.id}`, t.actions, id);
      if (t.shape === 'box' && t.onExit) checkActions(`scene ${id} trigger ${t.id} onExit`, t.onExit, id);
    }
    for (const it of s.interactables ?? []) {
      dupe('interactable', it.id);
      unknownKeys(it, KNOWN_KEYS.interactable, `scene ${id} interactable ${it.id}`, err);
      if (!(it.radius > 0)) err(`scene ${id} interactable ${it.id}: radius must be positive`);
      if (it.height !== undefined && !(it.height >= 0 && it.height <= 3)) err(`scene ${id} interactable ${it.id}: height must be 0..3 m`);
      // where it is: its own pos, or a mark of the scene (`at`) plus `offset`
      if (it.at !== undefined) {
        if (!s.marks?.[it.at]) err(`scene ${id} interactable ${it.id}: "at" names no mark of the scene ("${it.at}"; marks: ${Object.keys(s.marks ?? {}).join(', ') || 'none'})`);
        if (it.pos !== undefined) err(`scene ${id} interactable ${it.id}: "pos" and "at" both given: the mark (plus "offset") is its position`);
        if (it.offset !== undefined && !vec3(it.offset)) err(`scene ${id} interactable ${it.id}: "offset" must be [x, y, z] (metres)`);
      } else {
        if (!vec3(it.pos)) err(`scene ${id} interactable ${it.id}: needs "pos": [x, y, z] or "at": a mark`);
        if (it.offset !== undefined) err(`scene ${id} interactable ${it.id}: "offset" without "at"`);
      }
      if (!it.prompt?.trim()) err(`scene ${id} interactable ${it.id}: empty prompt`);
      if (it.examine && !seqIds.has(it.examine)) err(`scene ${id} interactable ${it.id}: unknown examine sequence "${it.examine}"`);
      if (it.sound !== undefined) {
        const a = d.assets.assets[it.sound];
        if (!a) err(`scene ${id} interactable ${it.id}: unknown sound "${it.sound}"`);
        else if (a.type !== 'audio') err(`scene ${id} interactable ${it.id}: sound "${it.sound}" is not audio`);
      }
      if (it.arms !== undefined && !/^A_LeahArms_[A-Z]\w*$/.test(it.arms)) {
        err(`scene ${id} interactable ${it.id}: arms "${it.arms}" is not a take of SK_LeahArms (A_LeahArms_<Take>)`);
      }
      checkCondition(it.if, `scene ${id} interactable ${it.id}`, err);
      checkActions(`scene ${id} interactable ${it.id}`, it.actions, id);
    }
  }

  // phone calls run trigger actions when they connect / ring out / hang up; any other sequence when it ends
  for (const [sid, seq] of Object.entries(d.dialogue.sequences)) {
    if (seq.onEnd !== undefined) {
      if (seq.phoneCall) err(`dialogue ${sid}: "onEnd" on a phone call: use phoneCall.onEnd (run when Leah hangs up)`);
      else if (!Array.isArray(seq.onEnd)) err(`dialogue ${sid} onEnd: must be a list of actions`);
      else checkActions(`dialogue ${sid} onEnd`, seq.onEnd, seq.scene);
    }
    for (const k of ['onAnswer', 'onMissed', 'onEnd'] as const) {
      const list = seq.phoneCall?.[k];
      if (list === undefined) continue;
      if (!Array.isArray(list)) err(`dialogue ${sid} phoneCall.${k}: must be a list of actions`);
      else checkActions(`dialogue ${sid} phoneCall.${k}`, list, seq.scene);
    }
  }

  const usedModules = new Set(Object.values(d.scenes.scenes).map((s) => s.module));
  for (const m of sceneModules) if (!usedModules.has(m)) warn(`scenes: src/scenes/${m}.ts is not used by any scene ("module": "${m}")`);

  // ------------------------------------------------------- text messages
  for (const [id, t] of Object.entries(d.dialogue.texts ?? {})) {
    unknownKeys(t, KNOWN_KEYS.textMessage, `dialogue text ${id}`, err);
    if (!sceneIds.has(t.scene)) err(`dialogue text ${id}: unknown scene "${t.scene}"`);
    if (!speakerIds.has(t.from)) err(`dialogue text ${id}: sender "${t.from}" is not a speaker`);
    if (!t.text?.trim()) err(`dialogue text ${id}: empty text`);
  }

  // ---------------------------------------------------------------- tuning
  if (d.tuning) checkTuning(d.tuning, sceneIds, err, lineIds);

  // ------------------------------------------------------------------ sets
  if (d.sets) checkSets(d.sets, d.assets, err);

  // ---------------------------------------------------------------- scares
  if (d.scares) checkScares(d.scares, d, err);
  if (d.haunts) checkHaunts(d.haunts, d, err);

  // ------------------------------------------------------------ objectives
  unknownKeys(d.objectives, KNOWN_KEYS.objectives, 'objectives', err);
  for (const [id, o] of Object.entries(d.objectives.objectives)) {
    unknownKeys(o, KNOWN_KEYS.objective, `objective ${id}`, err);
    if (!o.text?.trim()) err(`objective ${id}: empty text`);
    else if (o.text.length > 48) warn(`objective ${id}: "${o.text}" is long for a one-line objective (${o.text.length} > 48 characters)`);
  }

  // ------------------------------------------------------------- cutscenes
  unknownKeys(d.cutscenes, KNOWN_KEYS.cutscenes, 'cutscenes', err);
  for (const [cid, c] of Object.entries(d.cutscenes.cutscenes)) {
    unknownKeys(c, KNOWN_KEYS.cutscene, `cutscene ${cid}`, err);
    if (!(c.duration > 0)) err(`cutscene ${cid}: duration must be positive`);
    if (typeof c.lockInput !== 'boolean') err(`cutscene ${cid}: "lockInput" must be true or false`);
    if (typeof c.skippable !== 'boolean') err(`cutscene ${cid}: "skippable" must be true or false`);
    if (!Array.isArray(c.events)) {
      err(`cutscene ${cid}: "events" must be a list`);
      continue;
    }
    // a cutscene that takes Leah's input frames the moment with a camera; a frozen first-person beat
    // with nothing to watch reads as a hang (use a lockInput dialogue sequence for a held line)
    if (c.lockInput && !c.events.some((e) => e.do === 'camera'))
      err(`cutscene ${cid}: "lockInput" is true but it has no "camera" event: Leah is frozen with no shot to watch (add a camera, or play it without lockInput)`);
    const declared = new Set(c.actors ?? []);
    if (c.actors !== undefined && (!Array.isArray(c.actors) || c.actors.some((a) => typeof a !== 'string' || !a))) err(`cutscene ${cid}: "actors" must be a list of actor ids`);
    // fired in time order: an unsorted file works (sorted on load) but is easy to misread
    for (let i = 1; i < c.events.length; i++)
      if (c.events[i].t < c.events[i - 1].t) {
        warn(`cutscene ${cid}: events are not in time order (t=${c.events[i].t} after t=${c.events[i - 1].t}); they play sorted by t`);
        break;
      }
    // nothing after "scene": the scene is over (later events would never fire)
    const sorted = c.events.map((e, i) => ({ e, i })).sort((a, b) => a.e.t - b.e.t || a.i - b.i);
    const sceneAt = sorted.findIndex((x) => x.e.do === 'scene');
    if (sceneAt >= 0 && sceneAt < sorted.length - 1)
      err(`cutscene ${cid}: events after "scene" never run (the scene is over): ${sorted.slice(sceneAt + 1).map((x) => `"${x.e.do}" at t=${x.e.t}`).join(', ')}`);
    // the first-person hand-over (a "first" cut, or the end of its glide) gives Leah back her input:
    // no camera after the "first" event, and only state events once she has it
    const firstAt = sorted.findIndex((x) => x.e.do === 'camera' && x.e.mode === 'first');
    if (firstAt >= 0) {
      const first = sorted[firstAt].e as { t: number; duration?: number };
      const handover = first.t + (typeof first.duration === 'number' ? first.duration : 0);
      const bad = sorted.slice(firstAt + 1).filter((x) => x.e.do === 'camera' || (x.e.t >= handover - 1e-6 && !AFTER_HANDOVER_EVENTS.has(x.e.do)));
      if (bad.length)
        err(
          `cutscene ${cid}: Leah has her eyes and input back at t=${+handover.toFixed(3)} (the "first" camera at t=${first.t}): after it only ${[...AFTER_HANDOVER_EVENTS].join(', ')} may follow, and no camera after "first"; found ${bad.map((x) => `"${x.e.do}" at t=${x.e.t}`).join(', ')}`,
        );
    }
    const names = new Set<string>();
    for (const e of c.events) {
      const where = `cutscene ${cid} event at t=${e.t}`;
      if (!CUTSCENE_EVENTS.has(e.do)) {
        err(`${where}: unknown "do": "${e.do}"${renamedDo(e.do, [...CUTSCENE_EVENTS])}`);
        continue;
      }
      unknownKeys(e, ['t', 'do', 'name', ...KNOWN_KEYS.cutsceneEvent[e.do]], `${where} "${e.do}"`, err);
      // optional stable row name for the Unreal export (DT_CutsceneEvents `<cutscene>_<name>`)
      if (e.name !== undefined) {
        if (typeof e.name !== 'string' || !/^[A-Za-z][A-Za-z0-9_]*$/.test(e.name)) err(`${where}: "name" must start with a letter and use only letters, digits and _ (got ${JSON.stringify(e.name)})`);
        else if (names.has(e.name)) err(`cutscene ${cid}: two events are named "${e.name}" (names are row ids in the Unreal export: keep them unique)`);
        else names.add(e.name);
      }
      if (e.do === 'camera') {
        unknownKeys(e.from, KNOWN_KEYS.cameraShot, `${where} camera.from`, err);
        unknownKeys(e.to, KNOWN_KEYS.cameraShot, `${where} camera.to`, err);
        if (e.mode !== 'first' && e.mode !== 'third') err(`${where}: camera "mode" must be "first" or "third"`);
        if (e.ease !== undefined && !EASES.has(e.ease)) err(`${where}: unknown ease "${e.ease}" (use ${[...EASES].join(', ')})`);
        if (e.mode === 'first' && (e.from || e.to)) err(`${where}: a "first" camera is Leah's eyes: no "from" / "to" (give "duration" to glide back)`);
        if (e.mode === 'third' && e.from && !(isVec3(e.from.pos) && isVec3(e.from.lookAt))) err(`${where}: camera.from needs "pos" and "lookAt" as [x, y, z]`);
        // a cut frames a whole shot: its fov too (the runtime would keep whatever fov the last shot left; Sequencer needs a key)
        if (e.mode === 'third' && e.from && typeof e.from.fov !== 'number') err(`${where}: camera.from needs "fov" (vertical degrees): a cut sets the whole shot`);
        if (e.to && ((e.to.pos && !isVec3(e.to.pos)) || (e.to.lookAt && !isVec3(e.to.lookAt)))) err(`${where}: camera.to "pos" / "lookAt" must be [x, y, z]`);
        for (const s of [e.from, e.to]) if (s?.fov !== undefined && !(s.fov >= 10 && s.fov <= 120)) err(`${where}: fov ${s.fov} out of range (10-120)`);
        if (e.to && !(typeof e.duration === 'number' && e.duration > 0)) err(`${where}: a camera move ("to") needs a positive "duration"`);
        // a camera standing on the point it looks at has no direction (NaN rotation in three.js and in Sequencer)
        const same = (p: unknown, q: unknown) => isVec3(p) && isVec3(q) && Math.hypot(...(p as number[]).map((v, k) => v - (q as number[])[k])) < 1e-3;
        if (e.from && same(e.from.pos, e.from.lookAt)) err(`${where}: camera.from "pos" equals its "lookAt": the camera has no direction`);
        if (e.to && same(e.to.pos ?? e.from?.pos, e.to.lookAt ?? e.from?.lookAt)) err(`${where}: camera.to "pos" equals its "lookAt" (a partial "to" takes the rest from "from"): the camera has no direction`);
      }
      if ('duration' in e && e.duration !== undefined && !(typeof e.duration === 'number' && e.duration >= 0)) err(`${where}: "duration" must be seconds (0 or more)`);
      if (e.do === 'actor') {
        if (!declared.has(e.id)) err(`cutscene ${cid}: actor "${e.id}" is not in the cutscene's "actors" list`);
        if (!['show', 'hide', 'move', 'pose'].includes(e.action)) err(`${where}: unknown actor action "${e.action}" (use show, hide, move, pose)`);
        if (e.action === 'move' && !isVec3(e.pos)) err(`${where}: "move" needs "pos" [x, y, z]`);
        if (e.action === 'pose' && !e.pose) err(`${where}: "pose" needs a "pose" name`);
      }
      if (e.do === 'post' && typeof e.to !== 'number') err(`${where}: "post" needs a number "to"`);
      if (e.do === 'fade' && (typeof e.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(e.color))) err(`${where}: fade "color" must be "#rrggbb"`);
      if (e.do === 'fade' && e.to !== undefined && !(e.to >= 0 && e.to <= 1)) err(`${where}: fade "to" must be 0..1`);
      if (e.do === 'card' && !e.text?.trim()) err(`${where}: empty card text`);
      if (e.do === 'card' && !(typeof e.duration === 'number' && e.duration > 0)) err(`${where}: a card needs a positive "duration" (seconds it shows)`);
      if (e.do === 'card' && e.image !== undefined && (d.assets.assets[e.image] as { type?: string } | undefined)?.type !== 'image') err(`${where}: card image "${e.image}" is not an image asset in assets.json`);
      if (e.do === 'flag' && !e.key) err(`${where}: flag without a "key"`);
      if (e.do === 'objective' && !objIds.has(e.id)) err(`cutscene ${cid}: unknown objective "${e.id}"`);
      if (e.do === 'emit' && !e.event) err(`${where}: emit without an "event"`);
      if (e.do === 'suit' && typeof e.on !== 'boolean') err(`${where}: "suit" needs "on": true or false`);
      if (e.do === 'music' && !['play', 'stop', 'fade'].includes(e.action)) err(`${where}: unknown music action "${e.action}" (use play, stop, fade)`);
      if (e.do === 'music' && e.action === 'play' && !e.asset) err(`${where}: music "play" needs an "asset"`);
      if (!(e.t >= 0)) err(`${where}: time must be 0 or more`);
      if (e.t > c.duration) err(`cutscene ${cid}: event "${e.do}" at t=${e.t} is after the cutscene ends (duration ${c.duration})`);
      else if ('duration' in e && typeof e.duration === 'number' && e.t + e.duration > c.duration + 1e-6)
        warn(`cutscene ${cid}: "${e.do}" at t=${e.t} runs ${e.duration}s, past the end (duration ${c.duration})`);
      if (e.do === 'line' && !lineIds.has(e.id)) err(`cutscene ${cid}: unknown line "${e.id}"`);
      if (e.do === 'post' && !POST_PARAMS.has(e.param)) {
        const hint = e.param === ('fade' as string) ? ' (use a "fade" event)' : e.param === ('strength' as string) ? ' (PS1 strength is a player setting)' : '';
        err(`cutscene ${cid}: "post" param "${e.param}" can't be animated${hint}; use ${[...POST_PARAMS].join(', ')}`);
      }
      if (e.do === 'sequence' && !seqIds.has(e.id)) err(`cutscene ${cid}: unknown sequence "${e.id}"`);
      if (e.do === 'sequence' && d.dialogue.sequences[e.id]?.lockInput)
        err(`cutscene ${cid}: sequence "${e.id}" has "lockInput": the cutscene's own lock covers it (a sequence lock would outlive a skip); set it false or play its lines with "line"`);
      if (e.do === 'sound' || e.do === 'music') {
        const a = e.asset ? d.assets.assets[e.asset] : undefined;
        if (e.asset && !a) err(`cutscene ${cid}: unknown ${e.do} "${e.asset}"`);
        else if (a && a.type !== 'audio') err(`cutscene ${cid}: ${e.do} "${e.asset}" is a ${a.type}, not audio`);
        else if (a?.type === 'audio' && e.do === 'music' && a.bus !== undefined && a.bus !== 'music') err(`cutscene ${cid}: music "${e.asset}" is on the ${a.bus} bus; music plays on "music" (set "bus": "music")`);
        else if (a?.type === 'audio' && e.do === 'sound' && a.bus === 'music') err(`cutscene ${cid}: sound "${e.asset}" is on the music bus; use a "music" event for it`);
        if (e.do === 'sound' && e.volume !== undefined && !(typeof e.volume === 'number' && e.volume >= 0 && e.volume <= 2))
          err(`cutscene ${cid}: sound "${e.asset}" volume must be a number from 0 to 2 (a linear gain, 1 = the asset's level), got ${JSON.stringify(e.volume)}`);
      }
      if (e.do === 'scene' && !sceneIds.has(e.id)) err(`cutscene ${cid}: unknown scene "${e.id}"`);
      if (e.do === 'scene') {
        checkFade(e.fadeOut, `${where} "scene" fadeOut`, err);
        checkFade(e.fadeIn, `${where} "scene" fadeIn`, err);
      }
    }
  }

  // ------------------------------------------------------------- subtitles
  unknownKeys(d.subtitles, KNOWN_KEYS.subtitles, 'subtitles', err);
  for (const [id, c] of Object.entries(d.subtitles.captions)) {
    if (!assetIds.has(id)) err(`subtitles: caption for unknown asset "${id}"`);
    unknownKeys(c, KNOWN_KEYS.caption, `subtitles caption ${id}`, err);
    if (!c.text?.trim()) err(`subtitles caption ${id}: empty text`);
    if (!(c.seconds > 0)) err(`subtitles caption ${id}: "seconds" must be positive`);
    if (c.cooldown !== undefined && !(typeof c.cooldown === 'number' && c.cooldown > 0)) err(`subtitles caption ${id}: "cooldown" must be a positive number of seconds`);
    if (c.priority !== undefined && !PRIORITIES.has(c.priority)) err(`subtitles caption ${id}: unknown priority "${c.priority}" (use threat, info or ambience)`);
  }
  for (const k of ['s', 'm', 'l'] as const) if (!(d.subtitles.sizes?.[k] > 0)) err(`subtitles: size "${k}" missing or not positive`);

  // -------------------------------------------------------------------- ui
  checkUi(d.ui, err);

  // ----------------------------------------------------------------- links
  for (const [id, l] of Object.entries(d.links ?? {})) {
    unknownKeys(l, KNOWN_KEYS.link, `links ${id}`, err);
    if (!l.label?.trim()) err(`links ${id}: empty label`);
    if (l.url && !/^(https?:\/\/|mailto:)/.test(l.url)) err(`links ${id}: url "${l.url}" should start with https:// (or be "" to hide the button)`);
  }

  return { errors, warnings };
}

/** ui.json: every string present and non-empty, no unknown keys, only the {placeholders} each string may use. */
/** scenes.json `suit` (SuitProfile): strength 0..1, flicker a rate per minute 0..60, on / toggle booleans. */
export function checkSuit(su: unknown, where: string, err: (m: string) => void): void {
  if (typeof su !== 'object' || su === null) return err(`${where}: must be { strength, on?, flicker?, toggle? }`);
  const s = su as Record<string, unknown>;
  if (!(typeof s.strength === 'number' && s.strength >= 0 && s.strength <= 1)) err(`${where}: "strength" must be 0..1`);
  if (s.on !== undefined && typeof s.on !== 'boolean') err(`${where}: "on" must be true or false`);
  if (s.toggle !== undefined && typeof s.toggle !== 'boolean') err(`${where}: "toggle" must be true or false`);
  if (s.flicker !== undefined && !(typeof s.flicker === 'number' && s.flicker >= 0 && s.flicker <= 60)) err(`${where}: "flicker" is flickers a minute, 0..60`);
}

/** Light-style flicker patterns: letters a (dark) .. m (normal) .. z (double). */
const FLICKER_PATTERN = /^[a-z]+$/;

/** haunts.json: scenes, pools, flags and scares it names exist; a pool holds more than it draws. */
export function checkHaunts(h: HauntsData, d: GameData, err: (m: string) => void): void {
  unknownKeys(h, KNOWN_KEYS.hauntsFile, 'haunts', err);
  for (const [id, p] of Object.entries(h.pools ?? {})) {
    unknownKeys(p, KNOWN_KEYS.hauntPool, `haunt pool ${id}`, err);
    if (!d.scenes.scenes[p.scene]) err(`haunt pool ${id}: unknown scene "${p.scene}"`);
    const size = Object.values(h.haunts ?? {}).filter((x) => x.pool === id).length;
    if (!Number.isInteger(p.draw) || p.draw < 1) err(`haunt pool ${id}: "draw" must be a whole number from 1`);
    else if (p.draw >= size) err(`haunt pool ${id}: draws ${p.draw} of ${size}: every playthrough would be the same (add haunts or draw fewer)`);
  }
  for (const [id, x] of Object.entries(h.haunts ?? {})) {
    unknownKeys(x, KNOWN_KEYS.haunt, `haunt ${id}`, err);
    if (!d.scenes.scenes[x.scene]) err(`haunt ${id}: unknown scene "${x.scene}"`);
    if (x.pool !== undefined && !h.pools[x.pool]) err(`haunt ${id}: unknown pool "${x.pool}"`);
    else if (x.pool !== undefined && h.pools[x.pool].scene !== x.scene) err(`haunt ${id}: its pool "${x.pool}" belongs to scene "${h.pools[x.pool].scene}"`);
    if (x.scare !== undefined && d.scares?.scares[x.scare]?.scene !== x.scene) err(`haunt ${id}: "${x.scare}" is not a scare of scene ${x.scene}`);
  }
}

/**
 * scares.json: every instance has a known kind and scene, only its kind's keys, sane numbers,
 * audio assets for its sounds, a scenes.json path of its scene for footsteps, and the demo
 * holds at most MAX_JUMP_SCARES jump scares in the scenes of `order` (the test room's
 * demonstrations are outside it).
 */
export function checkScares(sc: ScaresData, d: GameData, err: (m: string) => void): void {
  unknownKeys(sc, KNOWN_KEYS.scaresFile, 'scares', err);
  if (typeof sc.scares !== 'object' || sc.scares === null) return err('scares: "scares" must be an object of id -> scare');
  const order = new Set(d.scenes.order);
  const jumps: string[] = [];
  const num = (v: unknown, lo: number, hi: number) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi);
  for (const [id, s] of Object.entries(sc.scares) as [string, ScareDef][]) {
    const w = `scare ${id}`;
    if (!/^[a-z0-9][a-z0-9_]*$/i.test(id)) err(`${w}: ids are letters, digits and _`);
    if (!(SCARE_KINDS as string[]).includes(s.kind)) {
      err(`${w}: unknown kind "${s.kind}"${suggest(String(s.kind), SCARE_KINDS).replace('known keys', 'kinds')}`);
      continue;
    }
    unknownKeys(s, KNOWN_KEYS.scare[s.kind], w, err);
    const scene = d.scenes.scenes[s.scene];
    if (!scene) err(`${w}: unknown scene "${s.scene}"`);
    if (s.jump !== undefined && typeof s.jump !== 'boolean') err(`${w}: "jump" must be true or false`);
    if (s.once !== undefined && s.once !== 'save' && s.once !== 'visit') err(`${w}: "once" must be "save" or "visit"`);
    if (s.jump && order.has(s.scene)) jumps.push(id);
    const sound = (k: 'sound', v: unknown) => {
      if (v !== undefined && (typeof v !== 'string' || d.assets.assets[v]?.type !== 'audio')) err(`${w}: "${k}" must be an audio asset id`);
    };
    const target = (v: unknown) => {
      if (typeof v !== 'string' || !v.trim()) err(`${w}: needs a "target" (the name the scene registers with ctx.scares.target)`);
    };
    switch (s.kind) {
      case 'staticCutout':
        if (!num(s.seconds, 0.2, 20)) err(`${w}: "seconds" must be 0.2..20`);
        if (!num(s.back, 0, 10)) err(`${w}: "back" must be 0..10 seconds`);
        if (!num(s.bedDb, -96, 0)) err(`${w}: "bedDb" must be -96..0 dB`);
        break;
      case 'flicker':
        target(s.target);
        if (s.pattern !== undefined && !(typeof s.pattern === 'string' && FLICKER_PATTERN.test(s.pattern))) err(`${w}: "pattern" must be letters a..z (a dark, m normal, z double)`);
        if (!num(s.rate, 1, 60)) err(`${w}: "rate" must be 1..60 steps a second`);
        if (!num(s.volume, 0, 4)) err(`${w}: "volume" must be 0..4`);
        if (s.end !== undefined && s.end !== 'on' && s.end !== 'off') err(`${w}: "end" must be "on" or "off"`);
        sound('sound', s.sound);
        break;
      case 'windowSlam':
        target(s.target);
        if (!num(s.hold, 0.1, 10)) err(`${w}: "hold" must be 0.1..10 seconds`);
        if (!num(s.shudder, 0, 0.2)) err(`${w}: "shudder" must be 0..0.2 m`);
        if (!num(s.volume, 0, 4)) err(`${w}: "volume" must be 0..4`);
        if (!num(s.lean, 0, 0.2)) err(`${w}: "lean" must be 0..0.2 m`);
        sound('sound', s.sound);
        break;
      case 'reflection':
        target(s.target);
        if (!num(s.behind, 0.3, 6)) err(`${w}: "behind" must be 0.3..6 m`);
        if (!num(s.delay, 0, 10)) err(`${w}: "delay" must be 0..10 seconds`);
        if (!num(s.hold, 0.2, 30)) err(`${w}: "hold" must be 0.2..30 seconds`);
        if (!num(s.cone, 2, 60)) err(`${w}: "cone" must be 2..60 degrees`);
        if (!num(s.range, 0.5, 30)) err(`${w}: "range" must be 0.5..30 m`);
        if (s.aim !== undefined && !(Array.isArray(s.aim) && s.aim.length === 2 && s.aim.every((v) => typeof v === 'number' && v >= -1 && v <= 1))) err(`${w}: "aim" must be [x, y], each -1..1 (fractions of the glass's half-width and half-height)`);
        break;
      case 'footstepsStop':
        if (typeof s.path !== 'string' || !s.path) err(`${w}: needs a "path" (a scenes.json path of its scene, or a registered target)`);
        if (!num(s.distance, 0.5, 30)) err(`${w}: "distance" must be 0.5..30 m`);
        if (!num(s.lag, 0, 1)) err(`${w}: "lag" must be 0..1 s`);
        if (s.after !== undefined && !(Number.isInteger(s.after) && s.after >= 0 && s.after <= 6)) err(`${w}: "after" must be a whole number 0..6`);
        if (s.minSteps !== undefined && !(Number.isInteger(s.minSteps) && s.minSteps >= 0 && s.minSteps <= 100)) err(`${w}: "minSteps" must be a whole number 0..100`);
        if (!num(s.maxSeconds, 1, 300)) err(`${w}: "maxSeconds" must be 1..300`);
        if (!num(s.volume, 0, 4)) err(`${w}: "volume" must be 0..4`);
        sound('sound', s.sound);
        break;
      case 'screenFlash':
        target(s.target);
        if (!num(s.hold, 0.016, 3)) err(`${w}: "hold" must be 0.016..3 seconds`);
        if (!num(s.calmHold, 0.05, 5)) err(`${w}: "calmHold" must be 0.05..5 seconds`);
        if (!num(s.calmLevel, 0.05, 1)) err(`${w}: "calmLevel" must be 0.05..1`);
        if (!num(s.volume, 0, 4)) err(`${w}: "volume" must be 0..4`);
        sound('sound', s.sound);
        break;
      case 'unfold':
        target(s.target);
        if (!num(s.behind, 0.4, 3)) err(`${w}: "behind" must be 0.4..3 m`);
        if (!num(s.turn, 0.2, 3)) err(`${w}: "turn" must be 0.2..3 seconds`);
        if (!num(s.cone, 5, 90)) err(`${w}: "cone" must be 5..90 degrees`);
        if (!num(s.hold, 0.1, 10)) err(`${w}: "hold" must be 0.1..10 seconds`);
        if (!num(s.volume, 0, 4)) err(`${w}: "volume" must be 0..4`);
        sound('sound', s.sound);
        break;
      case 'grab':
        target(s.target);
        if (!num(s.hold, 0.1, 5)) err(`${w}: "hold" must be 0.1..5 seconds`);
        if (!num(s.jolt, 0, 1)) err(`${w}: "jolt" must be 0..1`);
        if (!num(s.volume, 0, 4)) err(`${w}: "volume" must be 0..4`);
        sound('sound', s.sound);
        break;
    }
  }
  if (jumps.length > MAX_JUMP_SCARES) err(`scares: the demo has ${jumps.length} jump scares (${jumps.join(', ')}); it has exactly ${MAX_JUMP_SCARES} (1.3, 1.7, 2.6, 2.7): make the rest dread (no "jump")`);
}

function checkUi(ui: UiText | undefined, err: (m: string) => void): void {
  if (!ui || typeof ui !== 'object') {
    err('ui: missing');
    return;
  }
  const str = (v: unknown, where: string, allowed: string[]) => {
    if (typeof v !== 'string' || !v.trim()) {
      err(`${where}: missing or empty`);
      return;
    }
    for (const p of placeholders(v)) if (!allowed.includes(p)) err(`${where}: unknown placeholder {${p}}${allowed.length ? ` (use ${allowed.map((a) => `{${a}}`).join(', ')})` : ' (this text has none)'}`);
  };
  const root = ui as unknown as Record<string, Record<string, unknown>>;
  unknownKeys(ui, [...Object.keys(UI_STRINGS), 'strip', 'actions', 'hints'], 'ui', err);
  for (const [section, keys] of Object.entries(UI_STRINGS)) {
    const sec = root[section];
    if (!sec || typeof sec !== 'object') {
      err(`ui: missing "${section}"`);
      continue;
    }
    unknownKeys(sec, [...Object.keys(keys), ...(UI_EXTRA[section] ?? [])], `ui ${section}`, err);
    for (const [k, allowed] of Object.entries(keys)) str(sec[k], `ui ${section}.${k}`, allowed);
  }

  // settings rows and value names (the SETTINGS card shows every row of SETTING_ROWS)
  const rows = (ui.settings?.rows ?? {}) as Record<string, string>;
  const values = (ui.settings?.values ?? {}) as Record<string, Record<string, string>>;
  const rowKeys = SETTING_ROWS.map((r) => r.key as string);
  unknownKeys(rows, rowKeys, 'ui settings.rows', err);
  const choiceRows = SETTING_ROWS.filter((r) => r.kind === 'choice');
  unknownKeys(values, choiceRows.map((r) => r.key), 'ui settings.values', err);
  for (const r of SETTING_ROWS) {
    str(rows[r.key], `ui settings.rows.${r.key}`, []);
    if (r.kind !== 'choice') continue;
    const names = values[r.key] ?? {};
    unknownKeys(names, r.values.map(String), `ui settings.values.${r.key}`, err);
    for (const v of r.values) str(names[String(v)], `ui settings.values.${r.key}.${String(v)}`, []);
  }

  // pad glyphs per action and stick names per layout
  const c = ui.controls;
  const sticks = (c?.sticks ?? {}) as Record<string, { move?: string; look?: string }>;
  unknownKeys(sticks, PAD_LAYOUTS, 'ui controls.sticks', err);
  for (const l of PAD_LAYOUTS) {
    unknownKeys(sticks[l], ['move', 'look'], `ui controls.sticks.${l}`, err);
    str(sticks[l]?.move, `ui controls.sticks.${l}.move`, []);
    str(sticks[l]?.look, `ui controls.sticks.${l}.look`, []);
  }
  const pad = (c?.pad ?? {}) as Record<string, string>;
  unknownKeys(pad, STICK_ACTIONS, 'ui controls.pad', err);
  for (const a of STICK_ACTIONS) str(pad[a], `ui controls.pad.${a}`, ['move', 'look']);
  const buttons = (c?.buttons ?? {}) as Record<string, string>;
  unknownKeys(buttons, PAD_BUTTON_KEYS, 'ui controls.buttons', err);
  for (const b of PAD_BUTTON_KEYS) str(buttons[b], `ui controls.buttons.${b}`, []);
  // per-family overrides of the generic names (keyLabel.ts padLabel): only known families and buttons
  const glyphs = (c?.glyphs ?? {}) as Record<string, Record<string, string>>;
  unknownKeys(glyphs, PAD_FAMILIES, 'ui controls.glyphs', err);
  for (const [f, t] of Object.entries(glyphs)) {
    unknownKeys(t, PAD_BUTTON_KEYS, `ui controls.glyphs.${f}`, err);
    for (const [b, v] of Object.entries(t ?? {})) str(v, `ui controls.glyphs.${f}.${b}`, []);
  }

  // controls strip (pause card) and action names (CONTROLS card)
  const bindable = new Set<string>(BINDABLE_ACTIONS);
  if (!Array.isArray(ui.strip) || !ui.strip.length) err('ui: "strip" must be a non-empty list');
  const controlsEntry = (c: ControlsHint, where: string) => {
    unknownKeys(c, ['label', 'actions', 'key', 'pad'], where, err);
    if (!c.label?.trim()) err(`${where}: empty label`);
    str(c.pad, `${where}.pad`, ['move', 'look', 'button', ...PAD_FILL]);
    if (c.pad?.includes('{button}') && !(c.actions?.length === 1 && PAD_ACTION_IDS.includes(c.actions[0])))
      err(`${where}.pad: {button} needs exactly one remappable action (${PAD_ACTION_IDS.join(', ')})`);
    const hasKey = typeof c.key === 'string' && c.key.trim() !== '';
    const hasActions = Array.isArray(c.actions) && c.actions.length > 0;
    if (hasKey === hasActions) err(`${where}: give either "actions" (bindable actions) or "key" (fixed text), not both`);
    for (const a of c.actions ?? []) if (!bindable.has(a)) err(`${where}: unknown action "${a}" (use ${BINDABLE_ACTIONS.join(', ')})`);
  };
  if (Array.isArray(ui.strip)) ui.strip.forEach((c, i) => controlsEntry(c, `ui strip[${i}]`));
  // one-time HUD hints (Hud.hint): key boxes and/or a line, and how long they stay
  const hints = (ui.hints ?? {}) as Record<string, UiHint>;
  if (ui.hints !== undefined && (typeof ui.hints !== 'object' || Array.isArray(ui.hints))) err('ui: "hints" must be an object of hints by id');
  else
    for (const [id, h] of Object.entries(hints)) {
      const where = `ui hints.${id}`;
      if (!/^[a-z][a-z0-9_]*$/.test(id)) err(`${where}: ids are lower-case letters, digits and _ (it names the flag hint_${id})`);
      unknownKeys(h, ['keys', 'text', 'seconds', 'essential'], where, err);
      if (h.essential !== undefined && typeof h.essential !== 'boolean') err(`${where}.essential: true or false (stays up through a dread hush)`);
      if (!(typeof h.seconds === 'number' && h.seconds > 0 && h.seconds <= 30)) err(`${where}.seconds: seconds on screen, more than 0 and at most 30`);
      if (h.text !== undefined) str(h.text, `${where}.text`, []);
      if (h.keys !== undefined && !Array.isArray(h.keys)) err(`${where}.keys: must be a list of controls entries (the strip's format)`);
      (Array.isArray(h.keys) ? h.keys : []).forEach((c, i) => controlsEntry(c, `${where}.keys[${i}]`));
      if (!h.text && !(Array.isArray(h.keys) && h.keys.length)) err(`${where}: give "keys", "text" or both`);
    }
  for (const a of BINDABLE_ACTIONS) if (!ui.actions?.[a]?.trim()) err(`ui actions.${a}: missing name for the CONTROLS screen`);
  for (const a of Object.keys(ui.actions ?? {})) if (!bindable.has(a)) err(`ui actions.${a}: not a bindable action`);
}

/** Fade seconds: absent, or a number from 0 (hard cut) to 10. */
function checkFade(v: unknown, where: string, err: (m: string) => void): void {
  if (v === undefined) return;
  if (typeof v !== 'number' || !(v >= 0 && v <= 10)) err(`${where}: must be seconds from 0 (hard cut) to 10, got ${JSON.stringify(v)}`);
}

function checkCondition(c: Condition | null | undefined, where: string, err: (m: string) => void): void {
  if (!c) return;
  if ('flag' in c) {
    unknownKeys(c, ['flag', 'equals'], `${where} condition`, err);
    if (typeof c.flag !== 'string' || !c.flag) err(`${where}: condition with an empty flag name`);
  } else if ('not' in c) {
    unknownKeys(c, ['not'], `${where} condition`, err);
    checkCondition(c.not, where, err);
  } else if ('all' in c) {
    unknownKeys(c, ['all'], `${where} condition`, err);
    c.all.forEach((x) => checkCondition(x, where, err));
  } else if ('any' in c) {
    unknownKeys(c, ['any'], `${where} condition`, err);
    c.any.forEach((x) => checkCondition(x, where, err));
  }
  else err(`${where}: condition must use "flag", "not", "all" or "any"`);
}

/**
 * Errors only (empty = all good), as the game and the smoke test expect.
 * Warnings are printed to the console as "[data] warning: ...".
 */
export function validateData(d: GameData, sceneModules: string[]): string[] {
  const { errors, warnings } = checkData(d, sceneModules);
  for (const w of warnings) console.warn(`[data] warning: ${w}`);
  return errors;
}

// ------------------------------------------------------------------ script.md
/**
 * Where script.md may live (relative to the repository root), in the order
 * they are looked for. The spec says to upload it to the repository root.
 */
export const SCRIPT_PATHS = ['script.md', 'src/data/script.md'] as const;

/**
 * Text normalised for the word-for-word comparison: Markdown emphasis
 * (* and **) and backslash escapes dropped, curly quotes made straight,
 * the ellipsis character spelled "...", dashes unified, every run of white
 * space one space. Wording, punctuation and case still have to match.
 */
export function normaliseScriptText(s: string): string {
  return s
    .normalize('NFC')
    .replace(/\\(.)/g, '$1')
    .replace(/\*+/g, '')
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2013\u2014\u2012]/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

/** One spoken line of script.md: its scene, speaker and text. */
export interface ScriptLine {
  /** Scene id as scenes.json spells it: "### P.1 —" -> "p1", "### 1.3 —" -> "1_3". */
  scene: string;
  /** Speaker as the script names it, qualifiers dropped: **"PETA" (V.O.):** -> PETA, **MR. OKOYE (RECORDING):** -> MR. OKOYE. */
  speaker: string;
  /** The spoken text, inline stage directions *(...)* removed (normalised). */
  text: string;
  /**
   * The spoken pieces between inline directions ("These things are built
   * like toys." and "You ever open one up..." around *(working)*), normalised.
   * A dialogue line may be the whole text or one whole piece.
   */
  pieces: string[];
  /** The line as written (directions kept), normalised: also accepted. */
  raw: string;
  /** 1-based line number in script.md. */
  lineNo: number;
}

/** Scene heading of script.md ("### P.1 — The TV Night", "### 2.7 — The Chase") -> scene id ("p1", "2_7"). */
const SCRIPT_SCENE = /^#{2,4}\s+(P\.\d+|\d+\.\d+)\s+[—–-]/;
/** A dialogue paragraph: an optional leading *(condition:)*, then **SPEAKER (qualifier):** text. */
const SCRIPT_LINE = /^(?:\*\([^)]*\)\*\s*)?\*\*([^*]+?):\*\*\s*(.+)$/;
/** Inline stage direction inside a spoken line: *(beat)*. */
const SCRIPT_DIRECTION = /\*\([^)]*\)\*/g;

/** A speaker name compared across script.md and dialogue.json: upper case, quotes and (qualifiers) dropped. */
export function scriptSpeaker(name: string): string {
  return name
    .replace(/\([^)]*\)/g, '')
    .replace(/["\u201C\u201D]/g, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/**
 * The scene of script.md a dialogue.json scene id belongs to: "1_1b" (a demo
 * split of a script scene) -> "1_1"; others unchanged.
 */
export function scriptSceneOf(sceneId: string): string {
  return sceneId.replace(/^(p\d+|\d+_\d+)[a-z]+$/, '$1');
}

/**
 * Parse script.md into its spoken lines. Format (see its "How to read a
 * scene"): `### <P.n | a.b> — Title` opens a scene; a dialogue paragraph is
 * one line `**SPEAKER (qualifier):** text`, optionally after an
 * `*(If ...:)*` condition; inline `*(directions)*` are not spoken. Stage
 * directions (italic paragraphs), headings and tables are skipped.
 */
/** Each scene's whole text in script.md (directions included), normalised, by scene id. */
export function scriptSections(script: string): Map<string, string> {
  const out = new Map<string, string>();
  let scene: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (scene) out.set(scene, normaliseScriptText(buf.join(' ')));
    buf = [];
  };
  for (const row of script.split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(row)) {
      flush();
      const h = SCRIPT_SCENE.exec(row);
      scene = h ? (h[1].startsWith('P') ? `p${h[1].slice(2)}` : h[1].replace('.', '_')) : null;
      continue;
    }
    buf.push(row);
  }
  flush();
  return out;
}

export function parseScript(script: string): ScriptLine[] {
  const out: ScriptLine[] = [];
  let scene: string | null = null;
  // a paragraph may wrap over several lines: gather it up to the next blank line or heading
  let para = '';
  let paraAt = 0;
  const flush = () => {
    const text = para.trim();
    para = '';
    if (!scene || !text) return;
    const m = SCRIPT_LINE.exec(text);
    // speakers are in capitals (**LEAH:**); **Location:** / **Mode:** headers are not speech
    if (!m || /[a-z]/.test(m[1].replace(/\([^)]*\)/g, ''))) return;
    const body = m[2];
    const pieces = body
      .split(SCRIPT_DIRECTION)
      .map(normaliseScriptText)
      .filter((x) => x.length > 0);
    out.push({ scene, speaker: scriptSpeaker(m[1]), text: normaliseScriptText(body.replace(SCRIPT_DIRECTION, ' ')), pieces, raw: normaliseScriptText(body), lineNo: paraAt });
  };
  script.split(/\r?\n/).forEach((row, i) => {
    if (/^#{1,6}\s/.test(row)) {
      flush();
      // a scene heading opens a scene; any other heading (an act, "Post-credits", the appendix) ends it
      const h = SCRIPT_SCENE.exec(row);
      scene = h ? (h[1].startsWith('P') ? `p${h[1].slice(2)}` : h[1].replace('.', '_')) : null;
      return;
    }
    if (!row.trim()) {
      flush();
      return;
    }
    if (!para) paraAt = i + 1;
    para += ' ' + row;
  });
  flush();
  return out;
}

/**
 * Dialogue is copied from script.md word for word (CLAUDE.md hard rule).
 * script.md is parsed into (scene, speaker, text) lines (parseScript). Every
 * spoken line of every sequence whose id does not start with "test_" must
 * equal one whole script line of its scene (scriptSceneOf) by the same
 * speaker (the speaker's id or display name, scriptSpeaker): the line's text
 * with inline directions removed, or one whole piece between two
 * directions, or the line as written; after normaliseScriptText on both. A
 * fragment, a line given to another speaker or moved to another scene fails.
 * Lines of type "sound" are captions for stage directions (checkData
 * requires them bracketed) and are not script text.
 * Completeness: once a scene has any dialogue in dialogue.json, each of its
 * script lines (every piece) that no dialogue line uses is reported through
 * `warn` (a warning, not an error: a line may be cut on purpose).
 * Returns one error per mismatch. Run by `npm test` and by the validate-data
 * plugin at build time.
 */
export function checkScript(dialogue: DialogueData, script: string, warn?: (msg: string) => void): string[] {
  const errors: string[] = [];
  const lines = parseScript(script);
  const byScene = new Map<string, ScriptLine[]>();
  for (const l of lines) {
    const list = byScene.get(l.scene);
    if (list) list.push(l);
    else byScene.set(l.scene, [l]);
  }
  /** Pieces used, per script line ("<lineNo>:<piece index>"). */
  const used = new Set<string>();
  const scenesWithDialogue = new Set<string>();
  const speakers = dialogue.speakers ?? {};
  for (const [sid, seq] of Object.entries(dialogue.sequences)) {
    if (sid.startsWith('test_')) continue;
    const scene = scriptSceneOf(seq.scene ?? '');
    for (const line of seq.lines ?? []) {
      if (!line?.text || line.id?.startsWith('test_') || line.type === 'sound') continue;
      scenesWithDialogue.add(scene);
      const want = normaliseScriptText(line.text);
      if (!want) continue;
      const where = `dialogue ${sid} line ${line.id}`;
      const inScene = byScene.get(scene);
      if (!inScene) {
        errors.push(`${where}: scene "${seq.scene}" has no dialogue in script.md (no "### ${scene.replace(/^p/, 'P.').replace('_', '.')} —" scene with spoken lines)`);
        continue;
      }
      const who = new Set([scriptSpeaker(line.speaker ?? ''), scriptSpeaker(speakers[line.speaker ?? '']?.name ?? '')]);
      const matches = (l: ScriptLine): number[] | null => {
        if (l.text === want || l.raw === want) return l.pieces.map((_, k) => k);
        const k = l.pieces.indexOf(want);
        return k >= 0 ? [k] : null;
      };
      let hit: ScriptLine | null = null;
      let pieces: number[] | null = null;
      // a line said twice in a scene (1.6's "Peta?") takes the first script line not yet used
      for (const l of inScene) {
        if (!who.has(l.speaker)) continue;
        const p = matches(l);
        if (!p) continue;
        if (!hit) {
          hit = l;
          pieces = p;
        }
        if (p.some((k) => !used.has(`${l.lineNo}:${k}`))) {
          hit = l;
          pieces = p;
          break;
        }
      }
      if (hit && pieces) {
        for (const k of pieces) used.add(`${hit.lineNo}:${k}`);
        continue;
      }
      // say why: another speaker's line, a fragment, or no such line
      const other = inScene.find((l) => matches(l));
      const part = inScene.find((l) => who.has(l.speaker) && (l.text.includes(want) || l.raw.includes(want)));
      const elsewhere = lines.find((l) => matches(l));
      if (other) errors.push(`${where}: text is word for word, but script.md gives it to ${other.speaker} (script.md:${other.lineNo}), not ${line.speaker}`);
      else if (part) errors.push(`${where}: text is only part of a script line (script.md:${part.lineNo}): a dialogue line is one whole script line (or one whole piece between stage directions): "${line.text}"`);
      else if (elsewhere) errors.push(`${where}: text is from scene ${elsewhere.scene} (script.md:${elsewhere.lineNo}), not ${seq.scene}`);
      else errors.push(`${where}: text is not word for word in script.md: "${line.text}"`);
    }
  }
  // text messages: quoted word for word in their scene's stage directions
  const sections = scriptSections(script);
  for (const [id, t] of Object.entries(dialogue.texts ?? {})) {
    const sec = sections.get(scriptSceneOf(t.scene));
    if (!sec) errors.push(`dialogue text ${id}: scene "${t.scene}" not found in script.md`);
    else if (!sec.includes(normaliseScriptText(t.text))) errors.push(`dialogue text ${id}: text is not word for word in script.md's scene ${t.scene}: "${t.text}"`);
  }
  if (warn)
    for (const scene of scenesWithDialogue)
      for (const l of byScene.get(scene) ?? [])
        l.pieces.forEach((p, k) => {
          if (!used.has(`${l.lineNo}:${k}`)) warn(`script.md:${l.lineNo} (scene ${scene}, ${l.speaker}): no dialogue line uses "${p}"`);
        });
  return errors;
}

/**
 * A choice point (a line's `choices`, src/dialogue/choiceLogic.ts): 2-3 options with unique ids
 * and short labels, a `goto` to a LATER line of the same sequence (never back: no loop can hold a
 * player forever), a `sequence` of the same scene that is not a phone call (not both), flag values
 * that are true/false or numbers, at most one `default`; `choiceTimeout` only with choices, 1-60 s.
 */
function checkChoices(line: DialogueLine, seq: DialogueSequence, sid: string, where: string, sequences: Record<string, DialogueSequence>, err: (m: string) => void): void {
  const list = line.choices;
  if (line.choiceTimeout !== undefined) {
    if (!list?.length) err(`${where}: "choiceTimeout" without "choices"`);
    if (!(typeof line.choiceTimeout === 'number' && line.choiceTimeout >= 1 && line.choiceTimeout <= 60)) err(`${where}: "choiceTimeout" must be seconds (1-60), got ${line.choiceTimeout}`);
  }
  if (list === undefined) return;
  if (!Array.isArray(list) || list.length < MIN_CHOICES || list.length > MAX_CHOICES) {
    err(`${where}: a choice point offers ${MIN_CHOICES}-${MAX_CHOICES} options`);
    if (!Array.isArray(list)) return;
  }
  const here = seq.lines.findIndex((l) => l.id === line.id);
  const ids = new Set<string>();
  let defaults = 0;
  for (const ch of list) {
    const w = `${where} choice ${ch.id}`;
    if (!ch.id || typeof ch.id !== 'string') err(`${where}: a choice has no id`);
    else if (ids.has(ch.id)) err(`${where}: duplicate choice id "${ch.id}"`);
    ids.add(ch.id);
    if (!ch.text?.trim()) err(`${w}: empty label`);
    else if (ch.text.length > CHOICE_LABEL_MAX) err(`${w}: the label is a short UI label (<= ${CHOICE_LABEL_MAX} characters), got "${ch.text}"`);
    if (ch.goto !== undefined) {
      const to = seq.lines.findIndex((l) => l.id === ch.goto);
      if (to < 0) err(`${w}: goes to unknown line "${ch.goto}" (a goto stays in its sequence ${sid})`);
      else if (to <= here) err(`${w}: goes back to "${ch.goto}" (a goto only jumps forward)`);
    }
    if (ch.sequence !== undefined) {
      const target = sequences[ch.sequence];
      if (ch.goto !== undefined) err(`${w}: "goto" and "sequence" together`);
      if (!target) err(`${w}: unknown sequence "${ch.sequence}"`);
      else {
        if (target.scene !== seq.scene) err(`${w}: sequence "${ch.sequence}" is in scene ${target.scene}, not ${seq.scene}`);
        if (target.phoneCall) err(`${w}: sequence "${ch.sequence}" is a phone call (a choice carries a run on, it never places a call)`);
        if (ch.sequence === sid) err(`${w}: carries on into its own sequence`);
      }
    }
    if (ch.setFlags !== undefined) {
      if (typeof ch.setFlags !== 'object' || ch.setFlags === null || Array.isArray(ch.setFlags)) err(`${w}: "setFlags" is { flag: true | false | number }`);
      else for (const [k, v] of Object.entries(ch.setFlags)) if (typeof v !== 'boolean' && typeof v !== 'number') err(`${w}: flag "${k}" must be true, false or a number`);
    }
    if (ch.default !== undefined && typeof ch.default !== 'boolean') err(`${w}: "default" must be true or false`);
    if (ch.default) defaults++;
    checkCondition(ch.if, w, err);
  }
  if (defaults > 1) err(`${where}: more than one default choice`);
}
