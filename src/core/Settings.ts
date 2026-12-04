import type { EventBus } from './EventBus';
import type { GameEvents } from './events';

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
  /** Keyboard rebinding: action -> KeyboardEvent.code. Missing entries use the defaults. */
  keyBindings: Partial<Record<BindableAction, string>>;
}

export type BindableAction = 'forward' | 'back' | 'left' | 'right' | 'run' | 'crouch' | 'interact' | 'phone' | 'suit' | 'objective';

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

const KEY = 'distortedLight.settings.v1';

export class Settings {
  private data: SettingsData;

  constructor(private events: EventBus<GameEvents>) {
    this.data = { ...DEFAULT_SETTINGS };
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) Object.assign(this.data, JSON.parse(raw));
    } catch {
      /* private mode or corrupt data: keep defaults */
    }
  }

  get<K extends keyof SettingsData>(key: K): SettingsData[K] {
    return this.data[key];
  }

  set<K extends keyof SettingsData>(key: K, value: SettingsData[K]): void {
    if (this.data[key] === value) return;
    this.data[key] = value;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* ignore */
    }
    this.events.emit('settings:changed', { key });
  }

  all(): Readonly<SettingsData> {
    return this.data;
  }

  reset(): void {
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof SettingsData)[]) {
      this.set(k, DEFAULT_SETTINGS[k] as never);
    }
  }
}
