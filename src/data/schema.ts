// TypeScript types for every JSON file in /src/data.
// Edit the JSON freely; these types keep the code honest about its shape.

export type Vec3Tuple = [number, number, number];
export type Surface = 'concrete' | 'water' | 'wood';
export type Bus = 'music' | 'voice' | 'sfx';

// ---------- assets.json ----------
export type TexturePattern = 'noise' | 'checker' | 'bricks' | 'planks' | 'solid' | 'water' | 'grime' | 'tiles' | 'static' | 'rust' | 'asphalt' | 'wallpaper';
export type ModelShape = 'box' | 'plane' | 'cylinder' | 'humanoid' | 'tv' | 'door' | 'crate' | 'photo';

export interface TexturePlaceholder { pattern: TexturePattern; size?: number; colors: string[] }
export interface ModelPlaceholder { shape: ModelShape; size?: Vec3Tuple; height?: number; color?: string }
export interface AudioPlaceholder {
  kind: 'tone' | 'noise' | 'silence';
  wave?: OscillatorType;
  freq?: number;
  duration?: number;
  decay?: number;
  lowpass?: number;
  highpass?: number;
  /** tone: glide target Hz (one-shot: freq->freqEnd; loop: freq->freqEnd->freq per loop) */
  freqEnd?: number;
  /** amplitude wobble rate, Hz (rounded to whole cycles in loops) */
  lfoRate?: number;
  /** wobble depth 0..1 (default 0.3) */
  lfoDepth?: number;
}
export interface ImagePlaceholder { text: string }

export type AssetEntry =
  | { type: 'texture'; src: string | null; placeholder: TexturePlaceholder }
  | { type: 'model'; src: string | null; scale?: number; placeholder: ModelPlaceholder }
  | { type: 'audio'; src: string | null; bus?: Bus; loop?: boolean; placeholder?: AudioPlaceholder }
  | { type: 'image'; src: string | null; placeholder: ImagePlaceholder };

export interface AssetManifest {
  version: number;
  basePath: string;
  assets: Record<string, AssetEntry>;
}

// ---------- conditions (shared) ----------
export type Condition =
  | { flag: string; equals?: boolean | number }
  | { not: Condition }
  | { all: Condition[] }
  | { any: Condition[] };

// ---------- dialogue.json ----------
export type Delivery = 'live' | 'phone' | 'vo' | 'recording' | 'os' | 'pa' | 'broadcast';

export interface WaitFor { trigger?: string; event?: string; flag?: string; timeout?: number }

export interface DialogueChoice {
  id: string;
  text: string;
  setFlags?: Record<string, boolean | number>;
  goto?: string;
}

export interface DialogueLine {
  id: string;
  type?: 'line' | 'sound' | 'text' | 'card';
  speaker?: string;
  text: string;
  direction?: string;
  voice?: string;
  sound?: string;
  delivery?: Delivery;
  phone?: boolean;
  waitFor?: WaitFor;
  delay?: number;
  duration?: number;
  if?: Condition;
  choices?: DialogueChoice[];
}

export interface DialogueSequence {
  scene: string;
  phoneCall?: { caller: string; ring?: boolean };
  lockInput?: boolean;
  lines: DialogueLine[];
}

export interface DialogueData {
  version: number;
  speakers: Record<string, { name: string }>;
  sequences: Record<string, DialogueSequence>;
}

// ---------- subtitles.json ----------
export interface SubtitleConfig {
  maxCharsPerLine: number;
  showSpeakerNames: boolean;
  sizes: Record<'s' | 'm' | 'l', number>;
  captions: Record<string, { text: string; seconds: number; oncePerScene?: boolean }>;
}

// ---------- scenes.json ----------
export type TriggerAction =
  | { do: 'emit'; event: string; payload?: unknown }
  | { do: 'setFlag'; key: string; value: boolean | number }
  | { do: 'objective'; id: string }
  | { do: 'dialogue'; sequence: string }
  | { do: 'cutscene'; id: string }
  | { do: 'sound'; asset: string }
  | { do: 'scene'; id: string; spawn?: string }
  | { do: 'checkpoint' }
  /**
   * One event from the scare library (spec Phase 4: static cut-out to
   * silence, flicker, window slam, reflection, footsteps that stop).
   * Ids: ScareId below. Phase 4 implements them (scare:play event).
   */
  | { do: 'scare'; id: ScareId; payload?: unknown };

/**
 * The reusable scare library (spec, Phase 4): static cut-out to silence,
 * screen flicker, window slam, reflection appearance, footsteps that stop
 * when Leah stops. Adding one: extend this union and SCARE_IDS in validate.ts.
 */
export type ScareId = 'staticCutout' | 'flicker' | 'windowSlam' | 'reflection' | 'footstepsStop';

interface TriggerBase {
  id: string;
  /** Fire at most once per scene visit (timer triggers always fire once). */
  once?: boolean;
  if?: Condition | null;
  actions: TriggerAction[];
}

/** Fires when the player's chest point enters the box. */
export interface BoxTriggerDef extends TriggerBase {
  shape: 'box';
  pos: Vec3Tuple;
  size: Vec3Tuple;
}

/**
 * Fires once, `after` seconds of game time (pauses freeze it) since the
 * scene started. If its condition is false at that moment it keeps waiting
 * and fires as soon as the condition becomes true.
 */
export interface TimerTriggerDef extends TriggerBase {
  shape: 'timer';
  after: number;
}

export type TriggerDef = BoxTriggerDef | TimerTriggerDef;

export interface InteractableDef {
  id: string;
  pos: Vec3Tuple;
  radius: number;
  prompt: string;
  examine?: string;
  if?: Condition | null;
  actions?: TriggerAction[];
}

export interface SceneEnvironment {
  background: string;
  fog: { color: string; near: number; far: number };
  ambient: { color: string; intensity: number };
}

export interface SceneDef {
  title: string;
  module: string | null;
  next: string | null;
  environment?: SceneEnvironment;
  suit?: { on: boolean; strength: number };
  spawns?: Record<string, { pos: Vec3Tuple; yaw: number }>;
  objective?: string;
  triggers?: TriggerDef[];
  interactables?: InteractableDef[];
  lightZones?: { pos: Vec3Tuple; radius: number }[];
}

export interface ScenesData {
  startScene: string;
  order: string[];
  scenes: Record<string, SceneDef>;
}

// ---------- objectives.json ----------
export interface ObjectivesData {
  displaySeconds: number;
  objectives: Record<string, { text: string }>;
}

// ---------- cutscenes.json ----------
export interface CameraShot { pos: Vec3Tuple; lookAt: Vec3Tuple; fov?: number }

export type CutsceneEvent =
  | { t: number; do: 'camera'; mode: 'first' | 'third'; from?: CameraShot; to?: CameraShot; duration?: number; ease?: 'linear' | 'in' | 'out' | 'inOut' }
  | { t: number; do: 'line'; id: string }
  | { t: number; do: 'sequence'; id: string }
  | { t: number; do: 'sound'; asset: string }
  | { t: number; do: 'music'; action: 'play' | 'stop' | 'fade'; asset?: string; duration?: number }
  | { t: number; do: 'post'; param: 'desaturate' | 'staticAmount' | 'fade' | 'strength'; to: number; duration?: number }
  | { t: number; do: 'fade'; color: string; duration: number; to?: number }
  | { t: number; do: 'card'; text: string; duration: number }
  | { t: number; do: 'actor'; id: string; action: 'show' | 'hide' | 'move' | 'pose'; pos?: Vec3Tuple; pose?: string }
  | { t: number; do: 'flag'; key: string; value: boolean | number }
  | { t: number; do: 'emit'; event: string; payload?: unknown }
  | { t: number; do: 'scene'; id: string; spawn?: string };

export interface CutsceneDef {
  lockInput: boolean;
  skippable: boolean;
  duration: number;
  events: CutsceneEvent[];
}

export interface CutscenesData { cutscenes: Record<string, CutsceneDef> }

// ---------- links.json ----------
export type LinksData = Record<string, { label: string; url: string }>;

// ---------- ui.json ----------
/** Keyboard actions the player can rebind (Settings.keyBindings). */
export type BindableActionId = 'forward' | 'back' | 'left' | 'right' | 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'objective';

/**
 * One entry of the controls strip on the title and pause cards: either the
 * keys currently bound to `actions` (so a rebind shows up there), or a fixed
 * `key` text such as "MOUSE".
 */
export type ControlsHint = { label: string; actions: BindableActionId[]; key?: never } | { label: string; key: string; actions?: never };

/** User-facing menu copy. `{scene}` in title.build is replaced with the start scene's title. */
export interface UiText {
  title: {
    slogan: string;
    press: string;
    hint: string;
    build: string;
    note: string;
    tone: string;
  };
  controls: ControlsHint[];
  /** Row names on the CONTROLS (rebinding) screen, one per bindable action. */
  actions: Record<BindableActionId, string>;
}
