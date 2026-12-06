import { PAD_ACTIONS, type BindableAction, type PadAction } from '../core/Settings';
import type { ControlsHint, UiText } from '../data/schema';

/**
 * Short on-screen names for keys, shared by the menus, the interaction prompt
 * and anything else that tells the player what to press.
 */

const KEY_NAMES: Record<string, string> = {
  ShiftLeft: 'SHIFT',
  ShiftRight: 'R-SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'R-CTRL',
  AltLeft: 'ALT',
  AltRight: 'R-ALT',
  Space: 'SPACE',
  Tab: 'TAB',
  Enter: 'ENTER',
  Backspace: 'BKSP',
  CapsLock: 'CAPS',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  PageUp: 'PG UP',
  PageDown: 'PG DN',
};

/** Short on-screen name of a KeyboardEvent.code: KeyW -> "W", ShiftLeft -> "SHIFT", Numpad8 -> "NUM 8". */
export function keyLabel(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1];
  m = /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code);
  if (m) return `NUM ${m[1].toUpperCase()}`;
  return code.toUpperCase();
}

/** Fill {name} placeholders in ui.json copy. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** On-screen name of a pad button (ui.json controls.buttons, by standard-mapping index). */
export function padLabel(controls: { buttons: Record<string, string> }, button: number): string {
  return controls.buttons[String(button)] ?? `BUTTON ${button}`;
}

/** What controlKeys() reads: the player's bindings and pad layout (Settings). */
export interface ControlSource {
  binding(action: BindableAction): string;
  padButtons(): Record<PadAction, number>;
  get(key: 'padLayout'): string;
}

/**
 * The key boxes for one controls entry (ui.json strip / hints rows): on the keyboard, one
 * label per bound key (`actions`: a rebind shows up at once) or the fixed `key` text
 * ("MOUSE"); on a pad, the entry's `pad` text with {move} / {look} (the sticks for the pad
 * layout) and {button} (the button the player has its one action on) filled in, as one box.
 * Shared by the pause card's controls strip (MenuSystem) and the HUD's one-time hints (Hud.hint).
 */
export function controlKeys(entry: ControlsHint, controls: UiText['controls'], s: ControlSource, pad: boolean): string[] {
  const first = entry.actions?.[0];
  if (pad) {
    const sticks = (controls.sticks as Record<string, { move: string; look: string }>)[s.get('padLayout')] ?? controls.sticks.standard;
    const button = first && (PAD_ACTIONS as readonly string[]).includes(first) ? padLabel(controls, s.padButtons()[first as PadAction]) : '';
    return [fill(entry.pad, { ...sticks, button })];
  }
  if (entry.actions) return entry.actions.map((a) => keyLabel(s.binding(a)));
  return [entry.key ?? ''];
}
