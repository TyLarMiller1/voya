import type { EventBus } from './EventBus';
import type { GraphicsSetting } from '../rendering/quality';
import type { GameEvents } from './events';
import type { BindableActionId } from '../data/schema';

export interface SettingsData {
  master: number;
  music: number;
  voice: number;
  effects: number;
  sensitivity: number;
  invertY: boolean;
  subtitles: boolean;
  subtitleSize: 's' | 'm' | 'l';
  ps1Strength: number;
  brightness: number;
  /** Head bob / sway / roll scale: 0 (off), 0.5, 1. Accessibility. */
  cameraMotion: number;
  /** Run: hold Shift (default) or press to toggle. */
  runMode: 'hold' | 'toggle';
  /** Crouch: press to toggle (default) or hold. */
  crouchMode: 'toggle' | 'hold';
  /** Gamepad look sensitivity, separate from the mouse. */
  padSensitivity: number;
  /** Keyboard rebinding: action -> KeyboardEvent.code. Missing entries use DEFAULT_KEY_BINDINGS. */
  keyBindings: Partial<Record<BindableAction, string>>;
  /** Gamepad button remapping: action -> standard-mapping button index. Missing entries use DEFAULT_PAD_BUTTONS (see resolvePadButtons). */
  padBindings: Partial<Record<PadAction, number>>;
  /** Accessibility: clamp light flicker, brownouts, sweeps and static flashes. Scenes read it; the HUD and menus stop their blinks. */
  reduceFlashing: boolean;
  /** Gamepad preset: 'standard' (left stick moves, right stick looks) or 'southpaw' (swapped). Input reads it. */
  padLayout: PadLayout;
  /** Invert the look stick's vertical axis, separately from the mouse's invertY. Input reads it. */
  padInvertY: boolean;
  /**
   * Which button names the prompts use: 'auto' (from the connected pad's id: Xbox letters,
   * PlayStation shapes, Nintendo letters; an unknown pad gets the standard-mapping letters),
   * or one family forced. keyLabel.ts padLabel/padFill read it (MenuSystem sets it via setPadGlyphs).
   */
  padGlyphs: PadGlyphs;
  /** Opacity of the plate behind subtitles and captions, 0 (none) .. 1 (solid). Hud applies it. */
  subtitleBackground: number;
  /** Fold the mix to mono (one ear, or one speaker). AudioSystem applies it (setMono). */
  monoAudio: boolean;
  /**
   * VOICE ACTING: spoken lines play their recordings. Off (default, the owner's direction): the
   * words type on with a soft click and the player reads them, aloud if they like. DialogueSystem
   * reads it line by line.
   */
  voices: boolean;
  /**
   * The objective line stays on screen, top-right, during play (default). Off: it shows a few
   * seconds when it changes, then steps out. The Objective key (Tab) switches this. ObjectiveSystem
   * and Hud apply it (setObjectivePinned); cutscenes and framed shots hide the line either way.
   */
  objectiveShown: boolean;
  /**
   * Graphics quality (src/rendering/quality.ts): 'auto' picks a tier from the GPU and steps down
   * if frames stay slow; 'low' / 'medium' / 'high' pin one. Game hands it to the renderer.
   */
  graphics: GraphicsSetting;
}

export type PadLayout = 'standard' | 'southpaw';

/** Pad button-name family (SettingsData.padGlyphs). */
export type PadGlyphs = 'auto' | 'xbox' | 'playstation' | 'nintendo';

/** Which stick moves and which looks, per pad preset (Input applies it; the CONTROLS card shows it). */
export function padSticks(layout: PadLayout): { move: 'left' | 'right'; look: 'left' | 'right' } {
  return layout === 'southpaw' ? { move: 'right', look: 'left' } : { move: 'left', look: 'right' };
}

/** Keyboard actions the player can rebind (defined with the data schema so ui.json can name them). */
export type BindableAction = BindableActionId;

/**
 * Default keys per bindable action (CLAUDE.md Controls). The first is the
 * primary key, which a rebinding replaces; the rest are alternates (arrow
 * keys, right Shift) that stay unless another binding claims them.
 * This module is the one source of truth for keys; Input builds its keyboard
 * map from resolveKeyMap() below.
 */
export const DEFAULT_KEYS: Readonly<Record<BindableAction, readonly string[]>> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC'],
  interact: ['KeyE'],
  phone: ['KeyF'],
  suit: ['KeyQ'],
  objective: ['Tab'],
};

/** Rebindable actions in menu order (and in conflict-resolution order). */
export const BINDABLE_ACTIONS = Object.keys(DEFAULT_KEYS) as BindableAction[];

/** Default primary key per action. */
export const DEFAULT_KEY_BINDINGS: Readonly<Record<BindableAction, string>> = Object.fromEntries(
  BINDABLE_ACTIONS.map((a) => [a, DEFAULT_KEYS[a][0]]),
) as Record<BindableAction, string>;

/** Keys that always do one thing and can't be rebound or taken: Esc pauses, Tab shows the objective. */
export const FIXED_KEYS: Readonly<Record<string, 'pause' | 'objective'>> = { Escape: 'pause', Tab: 'objective' };

/**
 * Keys that can never be bound: the fixed keys, Backquote (debug overlay),
 * and keys the OS and browser own.
 */
export const RESERVED_KEYS: ReadonlySet<string> = new Set([...Object.keys(FIXED_KEYS), 'Backquote', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'F5', 'F11', 'F12']);

/** What a keyboard key can do (Input widens this with its other actions). */
export type KeyMapAction = BindableAction | 'pause';

type Bindings = Partial<Record<BindableAction, string>> | null | undefined;

/**
 * Keyboard map (KeyboardEvent.code -> action) for a set of rebinding overrides.
 * Pure, so it is unit-tested.
 *  - An override replaces the action's primary key; its alternates stay.
 *    (Tab is objective's primary and fixed: an objective override is added beside it.)
 *  - The overriding key is taken from whatever had it by default.
 *  - Reserved keys (Esc, Tab, ...) can't be bound; empty/invalid codes are ignored.
 *  - Two overrides on one key: the first in BINDABLE_ACTIONS order keeps it,
 *    the other falls back to its default primary (if that is still free).
 */
export function resolveKeyMap(bindings: Bindings): Record<string, KeyMapAction> {
  const claimed = new Map<string, BindableAction>();
  const primary = {} as Record<BindableAction, string | null>;
  for (const a of BINDABLE_ACTIONS) {
    const code = bindings?.[a];
    const ok = isBindableCode(code) && !claimed.has(code);
    if (ok) claimed.set(code, a);
    primary[a] = ok ? code : null;
  }
  const map: Record<string, KeyMapAction> = {};
  const give = (code: string, a: KeyMapAction): void => {
    if (code in map || code in FIXED_KEYS) return;
    const owner = claimed.get(code);
    if (owner !== undefined && owner !== a) return; // an override took it
    map[code] = a;
  };
  for (const a of BINDABLE_ACTIONS) if (primary[a]) give(primary[a]!, a);
  for (const a of BINDABLE_ACTIONS) {
    const keys = DEFAULT_KEYS[a];
    for (let i = 0; i < keys.length; i++) {
      if (i === 0 && primary[a] && a !== 'objective') continue; // replaced
      give(keys[i], a);
    }
  }
  for (const code in FIXED_KEYS) map[code] = FIXED_KEYS[code];
  return map;
}

/**
 * The key currently doing an action's job (the override, else the first
 * default key still mapped to it; the default primary if none is): for
 * prompts and menus.
 */
export function primaryKey(bindings: Bindings, a: BindableAction, map: Record<string, KeyMapAction> = resolveKeyMap(bindings)): string {
  const want = bindings?.[a];
  if (want && map[want] === a) return want;
  for (const k of DEFAULT_KEYS[a]) if (map[k] === a) return k;
  return DEFAULT_KEYS[a][0];
}

// ------------------------------------------------------------ pad buttons

/** Actions on a pad button the player can remap (movement is on the stick; Start always pauses). */
export type PadAction = 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'objective';
/** Remappable pad actions in CONTROLS order (and conflict-resolution order). */
export const PAD_ACTIONS: readonly PadAction[] = ['run', 'crouch', 'interact', 'phone', 'suit', 'objective'];

/** Default button per pad action (standard mapping, CLAUDE.md Controls). */
export const DEFAULT_PAD_BUTTONS: Readonly<Record<PadAction, number>> = {
  run: 10, // left stick click
  crouch: 1, // B / Circle
  interact: 0, // A / Cross
  phone: 3, // Y / Triangle
  suit: 2, // X / Square
  objective: 8, // Select / Back / Share
};

/** Start: always pause (menus need it). */
export const PAD_PAUSE_BUTTON = 9;

/**
 * Buttons an action may take: face buttons, shoulders, triggers, Select and
 * both stick clicks. Not Start (pause), the d-pad (it doubles as movement)
 * or the Home button (the OS owns it).
 */
export const PAD_BINDABLE_BUTTONS: ReadonlySet<number> = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11]);

export function isBindableButton(b: unknown): b is number {
  return typeof b === 'number' && PAD_BINDABLE_BUTTONS.has(b);
}

type PadBindings = Partial<Record<PadAction, number>> | null | undefined;

/**
 * Button per pad action for a set of overrides (pure; unit-tested). Every
 * action always gets exactly one button and no two share one:
 *  - overrides are applied in PAD_ACTIONS order; one naming a button already
 *    claimed (or not bindable) is ignored;
 *  - the rest keep their default if it is free, else take the first free
 *    bindable button.
 */
export function resolvePadButtons(bindings: PadBindings): Record<PadAction, number> {
  const out = {} as Record<PadAction, number>;
  const taken = new Set<number>();
  for (const a of PAD_ACTIONS) {
    const b = bindings?.[a];
    if (isBindableButton(b) && !taken.has(b)) {
      out[a] = b;
      taken.add(b);
    }
  }
  for (const a of PAD_ACTIONS) {
    if (out[a] !== undefined) continue;
    let b = DEFAULT_PAD_BUTTONS[a];
    if (taken.has(b)) for (const c of PAD_BINDABLE_BUTTONS) if (!taken.has(c)) {
      b = c;
      break;
    }
    out[a] = b;
    taken.add(b);
  }
  return out;
}

export const DEFAULT_SETTINGS: SettingsData = {
  master: 0.8,
  music: 0.8,
  voice: 1,
  effects: 0.9,
  sensitivity: 1,
  invertY: false,
  subtitles: true, // always on by default (spec rule)
  subtitleSize: 'm',
  ps1Strength: 1,
  brightness: 1,
  cameraMotion: 1,
  runMode: 'hold',
  crouchMode: 'toggle',
  padSensitivity: 1,
  keyBindings: {},
  padBindings: {},
  reduceFlashing: false,
  padLayout: 'standard',
  padInvertY: false,
  padGlyphs: 'auto',
  subtitleBackground: 0.75,
  monoAudio: false,
  voices: false,
  objectiveShown: true,
  graphics: 'auto',
};

export type NumSettingKey = { [K in keyof SettingsData]: SettingsData[K] extends number ? K : never }[keyof SettingsData];
export type BoolSettingKey = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];

/** Allowed range and step of every number setting (the settings menu uses these too). */
export const SETTING_RANGES: Readonly<Record<NumSettingKey, { min: number; max: number; step: number }>> = {
  master: { min: 0, max: 1, step: 0.1 },
  music: { min: 0, max: 1, step: 0.1 },
  voice: { min: 0, max: 1, step: 0.1 },
  effects: { min: 0, max: 1, step: 0.1 },
  sensitivity: { min: 0.25, max: 3, step: 0.25 },
  padSensitivity: { min: 0.25, max: 3, step: 0.25 },
  ps1Strength: { min: 0, max: 1, step: 0.25 },
  brightness: { min: 0.6, max: 1.4, step: 0.1 },
  cameraMotion: { min: 0, max: 1, step: 0.5 },
  subtitleBackground: { min: 0, max: 1, step: 0.25 },
};

/** Allowed values of every string setting. */
export const SETTING_ENUMS: { readonly [K in 'subtitleSize' | 'runMode' | 'crouchMode' | 'padLayout' | 'padGlyphs' | 'graphics']: readonly SettingsData[K][] } = {
  subtitleSize: ['s', 'm', 'l'],
  runMode: ['hold', 'toggle'],
  crouchMode: ['toggle', 'hold'],
  padLayout: ['standard', 'southpaw'],
  padGlyphs: ['auto', 'xbox', 'playstation', 'nintendo'],
  graphics: ['auto', 'low', 'medium', 'high'],
};

const KEY = 'distortedLight.settings.v1';

/** A KeyboardEvent.code that may be bound: letters/digits only (e.g. "KeyW", "ShiftLeft", "Numpad8"), not reserved. */
export function isBindableCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9]{1,24}$/.test(code) && !RESERVED_KEYS.has(code);
}

/**
 * Turn whatever was in localStorage into valid settings: unknown keys and
 * values of the wrong type are dropped (the default stays), numbers are
 * clamped to SETTING_RANGES, strings must be one of SETTING_ENUMS, and
 * keyBindings keeps only known actions bound to plain key codes.
 */
export function sanitizeSettings(raw: unknown): SettingsData {
  const out: SettingsData = { ...DEFAULT_SETTINGS, keyBindings: {}, padBindings: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  const w = out as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof SettingsData)[]) {
    const v = src[key];
    if (key === 'keyBindings') {
      out.keyBindings = sanitizeBindings(v);
      continue;
    }
    if (key === 'padBindings') {
      out.padBindings = sanitizePadBindings(v);
      continue;
    }
    if (typeof v !== typeof DEFAULT_SETTINGS[key]) continue;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      const r = SETTING_RANGES[key as NumSettingKey];
      // clamp to the range and snap to its step, as the menu would have set it
      const c = Math.min(r.max, Math.max(r.min, v));
      w[key] = +(r.min + Math.round((c - r.min) / r.step) * r.step).toFixed(3);
    } else if (typeof v === 'string') {
      const allowed = (SETTING_ENUMS as Record<string, readonly string[]>)[key];
      if (allowed?.includes(v)) w[key] = v;
    } else w[key] = v;
  }
  return out;
}

/** Known pad actions on bindable buttons only; a button claimed twice keeps its first action (PAD_ACTIONS order). */
function sanitizePadBindings(v: unknown): Partial<Record<PadAction, number>> {
  const out: Partial<Record<PadAction, number>> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  const src = v as Record<string, unknown>;
  const taken = new Set<number>();
  for (const a of PAD_ACTIONS) {
    const b = src[a];
    if (!isBindableButton(b) || taken.has(b)) continue;
    taken.add(b);
    if (b !== DEFAULT_PAD_BUTTONS[a]) out[a] = b;
  }
  return out;
}

function sanitizeBindings(v: unknown): Partial<Record<BindableAction, string>> {
  const out: Partial<Record<BindableAction, string>> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [action, code] of Object.entries(v as Record<string, unknown>)) {
    if (action in DEFAULT_KEY_BINDINGS && isBindableCode(code)) out[action as BindableAction] = code;
  }
  return out;
}

/**
 * Player settings, persisted to localStorage on every change and announced
 * with `settings:changed { key }`. Read with get(); key bindings with binding().
 */
export class Settings {
  private data: SettingsData;

  constructor(private events: EventBus<GameEvents>) {
    let raw: unknown = null;
    try {
      const s = localStorage.getItem(KEY);
      if (s) raw = JSON.parse(s);
    } catch {
      /* private mode or corrupt data: keep defaults */
    }
    this.data = sanitizeSettings(raw);
  }

  get<K extends keyof SettingsData>(key: K): SettingsData[K] {
    return this.data[key];
  }

  set<K extends keyof SettingsData>(key: K, value: SettingsData[K]): void {
    if (this.data[key] === value) return;
    this.data[key] = value;
    this.persist();
    this.events.emit('settings:changed', { key });
  }

  /** The key doing an action's job right now (as Input maps it: see primaryKey). */
  binding(action: BindableAction): string {
    return primaryKey(this.data.keyBindings, action);
  }

  /** The keyboard map Input uses for the current bindings. */
  keyMap(): Record<string, KeyMapAction> {
    return resolveKeyMap(this.data.keyBindings);
  }

  /**
   * Rebind one action. Stores a new object (emits settings:changed
   * "keyBindings"); null or the default code removes the override.
   */
  bind(action: BindableAction, code: string | null): void {
    if (code !== null && code !== DEFAULT_KEY_BINDINGS[action] && !isBindableCode(code)) return;
    const next = { ...this.data.keyBindings };
    if (code === null || code === DEFAULT_KEY_BINDINGS[action]) delete next[action];
    else next[action] = code;
    this.set('keyBindings', next);
  }

  /**
   * Rebind from the CONTROLS card: `action` takes `code`, and an action that
   * had `code` as its key takes `action`'s old key, so no action is ever left
   * without a key (two actions never share one). Returns the action that was
   * swapped (null if the key was free) and the old key it now has.
   */
  bindSwap(action: BindableAction, code: string): { swapped: BindableAction | null; oldKey: string } {
    const oldKey = this.binding(action);
    if (code === oldKey || (code !== DEFAULT_KEY_BINDINGS[action] && !isBindableCode(code))) return { swapped: null, oldKey };
    const owners = this.actionsOn(code).filter((a) => a !== action);
    const next = { ...this.data.keyBindings };
    const put = (a: BindableAction, c: string) => {
      if (c === DEFAULT_KEY_BINDINGS[a]) delete next[a];
      else next[a] = c;
    };
    put(action, code);
    for (const b of owners) put(b, oldKey);
    this.set('keyBindings', next);
    return { swapped: owners[0] ?? null, oldKey };
  }

  /** Every action whose key (binding()) is `code`; more than one means a conflict. */
  actionsOn(code: string): BindableAction[] {
    const map = this.keyMap();
    return BINDABLE_ACTIONS.filter((a) => primaryKey(this.data.keyBindings, a, map) === code);
  }

  /**
   * Actions left without their key because another binding took it, plus
   * the action that took it. (An action that still has an alternate key,
   * e.g. forward on ArrowUp after W was taken, is not in conflict.)
   */
  conflicts(): Set<BindableAction> {
    const out = new Set<BindableAction>();
    const map = this.keyMap();
    for (const a of BINDABLE_ACTIONS) {
      const code = primaryKey(this.data.keyBindings, a, map);
      const owner = map[code];
      if (owner !== a) {
        out.add(a);
        if (owner && owner !== 'pause') out.add(owner);
      }
    }
    return out;
  }

  /** The button doing a pad action's job right now (see resolvePadButtons). */
  padButton(action: PadAction): number {
    return resolvePadButtons(this.data.padBindings)[action];
  }

  /** Every pad action's button (resolved: complete, no button twice). */
  padButtons(): Record<PadAction, number> {
    return resolvePadButtons(this.data.padBindings);
  }

  /**
   * Remap from the CONTROLS card: `action` takes `button`, and the action
   * that had it takes `action`'s old button (never two on one button, never
   * one without). Stores the full resolved map minus defaults (emits
   * settings:changed "padBindings"). Returns the swapped action (null if the
   * button was free or the call was refused) and the old button.
   */
  bindPadSwap(action: PadAction, button: number): { swapped: PadAction | null; oldButton: number } {
    const cur = this.padButtons();
    const oldButton = cur[action];
    if (button === oldButton || !isBindableButton(button)) return { swapped: null, oldButton };
    const other = PAD_ACTIONS.find((a) => a !== action && cur[a] === button) ?? null;
    cur[action] = button;
    if (other) cur[other] = oldButton;
    const next: Partial<Record<PadAction, number>> = {};
    for (const a of PAD_ACTIONS) if (cur[a] !== DEFAULT_PAD_BUTTONS[a]) next[a] = cur[a];
    this.set('padBindings', next);
    return { swapped: other, oldButton };
  }

  /** Every pad button back to the defaults. */
  resetPadBindings(): void {
    this.set('padBindings', {});
  }

  all(): Readonly<SettingsData> {
    return this.data;
  }

  /** Every setting back to its default. Key and pad bindings are kept: the CONTROLS screen has its own reset. */
  reset(): void {
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof SettingsData)[]) {
      if (k === 'keyBindings' || k === 'padBindings') continue;
      this.set(k, DEFAULT_SETTINGS[k] as never);
    }
  }

  /** Every key binding back to the defaults. */
  resetBindings(): void {
    this.set('keyBindings', {});
  }

  private persist(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* ignore */
    }
  }
}
