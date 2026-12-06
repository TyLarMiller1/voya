import { PAD_ACTIONS, type BindableAction, type PadAction, type PadGlyphs } from '../core/Settings';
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

/**
 * Pad glyph families (an Xbox pad once read "B ○ CROUCH", mixing two brands). One
 * family is shown everywhere at a time: the prompts, the hints, the menus. ui.json
 * controls.buttons is the generic table (standard-mapping letters, which is what an
 * unknown XInput-style pad has printed on it); controls.glyphs.<family> overrides the
 * buttons whose names differ (PlayStation shapes and L1/R2, Nintendo's swapped letters).
 * Unreal: the same tables keyed by the Common Input platform (Enhanced Input key icons).
 */
export type PadFamily = 'xbox' | 'playstation' | 'nintendo' | 'generic';

/** The family a Gamepad.id belongs to (vendor id or product name; pure, unit-tested). */
export function padFamily(id: string): PadFamily {
  if (/054c|dualshock|dualsense|playstation|sony|\bps[345]\b/i.test(id)) return 'playstation';
  if (/057e|nintendo|switch|joy-?con|pro controller/i.test(id)) return 'nintendo';
  if (/045e|xbox|x-box|xinput|microsoft/i.test(id)) return 'xbox';
  // a DualShock 4 names itself only "Wireless Controller" in some browsers (no vendor id)
  if (/^wireless controller\b/i.test(id)) return 'playstation';
  return 'generic';
}

let glyphSetting: PadGlyphs = 'auto';
let glyphGen = 0;

/** The SETTINGS choice (auto, or a forced family). Bumps padGlyphGeneration() so cached prompts relabel. */
export function setPadGlyphs(v: PadGlyphs): void {
  if (v === glyphSetting) return;
  glyphSetting = v;
  glyphGen++;
}

/** Changes whenever the forced family changes: a prompt that caches its label compares it. */
export function padGlyphGeneration(): number {
  return glyphGen;
}

/**
 * The family shown now: the forced one, else the most recently used connected pad's
 * (Gamepad.timestamp), else generic. Reads navigator.getGamepads(): call it when a label
 * is built (device change, a card opening), never per frame.
 */
export function activePadFamily(): PadFamily {
  if (glyphSetting !== 'auto') return glyphSetting;
  const pads = typeof navigator !== 'undefined' ? (navigator.getGamepads?.() ?? []) : [];
  let best: Gamepad | null = null;
  for (let i = 0; i < pads.length; i++) {
    const p = pads[i];
    if (p && p.connected && (!best || p.timestamp > best.timestamp)) best = p;
  }
  return best ? padFamily(best.id) : 'generic';
}

/** What padLabel reads: ui.json controls.buttons and controls.glyphs. */
export type PadNames = { buttons: Record<string, string>; glyphs?: Partial<Record<PadFamily, Record<string, string>>> };

/** On-screen name of a pad button (standard-mapping index) in the family shown now (or `family`). */
export function padLabel(controls: PadNames, button: number, family: PadFamily = activePadFamily()): string {
  const k = String(button);
  return controls.glyphs?.[family]?.[k] ?? controls.buttons[k] ?? `BUTTON ${button}`;
}

/**
 * Fill a hint's pad placeholders ({a} {b} {x} {y} = face buttons 0-3, {start} = 9) with the
 * family shown now, so "{a} select · {b} back" reads "✕ select · ○ back" on a DualShock.
 */
export function padFill(text: string, controls: PadNames, vars: Record<string, string> = {}): string {
  if (text.indexOf('{') < 0) return text;
  const f = activePadFamily();
  return fill(text, { a: padLabel(controls, 0, f), b: padLabel(controls, 1, f), x: padLabel(controls, 2, f), y: padLabel(controls, 3, f), start: padLabel(controls, 9, f), ...vars });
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
    return [padFill(entry.pad, controls, { ...sticks, button })];
  }
  if (entry.actions) return entry.actions.map((a) => keyLabel(s.binding(a)));
  return [entry.key ?? ''];
}
