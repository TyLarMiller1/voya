import type { EventBus } from './EventBus';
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
}

/** Keyboard actions the player can rebind (defined with the data schema so ui.json can name them). */
export type BindableAction = BindableActionId;

/** Default keyboard bindings (KeyboardEvent.code), matching the Controls table in CLAUDE.md. */
export const DEFAULT_KEY_BINDINGS: Readonly<Record<BindableAction, string>> = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  run: 'ShiftLeft',
  crouch: 'KeyC',
  interact: 'KeyE',
  phone: 'KeyF',
  suit: 'KeyQ',
  objective: 'Tab',
};

/** Rebindable actions in menu order. */
export const BINDABLE_ACTIONS = Object.keys(DEFAULT_KEY_BINDINGS) as BindableAction[];

/**
 * Keys that can never be bound: Escape pauses (and cancels a rebind),
 * Backquote is the debug overlay, the OS and browser own the rest.
 */
export const RESERVED_KEYS: ReadonlySet<string> = new Set(['Escape', 'Backquote', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'ContextMenu', 'F5', 'F11', 'F12']);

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
};

/** Allowed values of every string setting. */
export const SETTING_ENUMS: { readonly [K in 'subtitleSize' | 'runMode' | 'crouchMode']: readonly SettingsData[K][] } = {
  subtitleSize: ['s', 'm', 'l'],
  runMode: ['hold', 'toggle'],
  crouchMode: ['toggle', 'hold'],
};

const KEY = 'distortedLight.settings.v1';

/** A KeyboardEvent.code that may be bound: letters/digits only (e.g. "KeyW", "ShiftLeft", "Numpad8"), not reserved. */
export function isBindableCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9]{1,24}$/.test(code) && !RESERVED_KEYS.has(code);
}

/** Keyboard binding for an action: the player's choice, else the default. */
export function keyFor(bindings: Partial<Record<BindableAction, string>>, action: BindableAction): string {
  return bindings[action] ?? DEFAULT_KEY_BINDINGS[action];
}

/**
 * Turn whatever was in localStorage into valid settings: unknown keys and
 * values of the wrong type are dropped (the default stays), numbers are
 * clamped to SETTING_RANGES, strings must be one of SETTING_ENUMS, and
 * keyBindings keeps only known actions bound to plain key codes.
 */
export function sanitizeSettings(raw: unknown): SettingsData {
  const out: SettingsData = { ...DEFAULT_SETTINGS, keyBindings: {} };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const src = raw as Record<string, unknown>;
  const w = out as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof SettingsData)[]) {
    const v = src[key];
    if (key === 'keyBindings') {
      out.keyBindings = sanitizeBindings(v);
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

  /** Keyboard binding for an action (its default when not rebound). */
  binding(action: BindableAction): string {
    return keyFor(this.data.keyBindings, action);
  }

  /**
   * Rebind one action. Stores a new object (emits settings:changed
   * "keyBindings"); null or the default code removes the override.
   */
  bind(action: BindableAction, code: string | null): void {
    if (code !== null && !isBindableCode(code)) return;
    const next = { ...this.data.keyBindings };
    if (code === null || code === DEFAULT_KEY_BINDINGS[action]) delete next[action];
    else next[action] = code;
    this.set('keyBindings', next);
  }

  /** Every action bound to `code` (more than one is a conflict). */
  actionsOn(code: string): BindableAction[] {
    return BINDABLE_ACTIONS.filter((a) => this.binding(a) === code);
  }

  /** Every bindable action that shares its key with another one. */
  conflicts(): Set<BindableAction> {
    const out = new Set<BindableAction>();
    for (const a of BINDABLE_ACTIONS) {
      const on = this.actionsOn(this.binding(a));
      if (on.length > 1) on.forEach((x) => out.add(x));
    }
    return out;
  }

  all(): Readonly<SettingsData> {
    return this.data;
  }

  /** Every setting back to its default. Key bindings are kept: the CONTROLS screen has its own reset. */
  reset(): void {
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof SettingsData)[]) {
      if (k === 'keyBindings') continue;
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
