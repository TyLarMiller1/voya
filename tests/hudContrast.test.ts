import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { activePadFamily, padFamily, padFill, padLabel, setPadGlyphs } from '../src/ui/keyLabel';
import { readGameData } from '../vite.config';

/**
 * HUD legibility on light props: caption plates keep a floor (hud.css --capbg 0.88 once any plate
 * is on), so the dimmer sound captions still read over a white wall; the prompt and hints sit on
 * --hintbg (never under 0.72).
 */
const css = readFileSync(new URL('../src/ui/hud.css', import.meta.url), 'utf8');

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c: number[]) => {
  const l = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** The plate (ink rgb, alpha) over a background. */
const over = (ink: number[], a: number, bg: number[]) => ink.map((v, i) => v * a + bg[i] * (1 - a));
/** The `color:` of the first rule whose selector is exactly `sel`. */
const colorOf = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  expect(i, sel).toBeGreaterThanOrEqual(0);
  return /color:\s*(#[0-9a-f]{6})/i.exec(css.slice(i, css.indexOf('}', i)))![1];
};

describe('HUD contrast on light backgrounds', () => {
  const WHITE = [255, 255, 255];
  const CREAM = [228, 216, 180]; // the scope's KESTREL label, a magazine page
  const floor = Number(/--capbg:\s*max\(calc\(var\(--subbg\) \* 0\.85\), min\(calc\(var\(--subbg\) \* 4\), ([0-9.]+)\)\)/.exec(css)![1]);

  it('caption plates have a floor; info captions >= 4.5:1, ambience >= 4:1 (dimmer, still legible) on white and cream', () => {
    expect(floor).toBeGreaterThanOrEqual(0.85);
    const info = hex(colorOf('#subtitles .sfx'));
    const amb = hex(colorOf('#subtitles .sfx.ambience'));
    for (const bg of [WHITE, CREAM]) {
      expect(contrast(info, over([3, 6, 10], floor, bg))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(amb, over([3, 6, 10], floor, bg))).toBeGreaterThanOrEqual(4.0);
    }
    expect(lum(amb)).toBeLessThan(lum(info)); // ambience stays the dimmer one
  });

  it('the prompt and the hints sit on a plate of at least 0.72 (bone words >= 6:1 on white)', () => {
    const hint = Number(/--hintbg:\s*max\(var\(--subbg\), ([0-9.]+)\)/.exec(css)![1]);
    expect(hint).toBeGreaterThanOrEqual(0.72);
    expect(contrast(hex('#e4dccb'), over([4, 4, 6], hint, WHITE))).toBeGreaterThanOrEqual(6);
    const p = css.slice(css.indexOf('#prompt .p {'), css.indexOf('}', css.indexOf('#prompt .p {')));
    expect(p).toMatch(/background:\s*rgba\(4, 4, 6, var\(--hintbg\)\)/);
  });
});

describe('pad glyph families', () => {
  const controls = readGameData().ui.controls;

  it('a pad id names its family (vendor id or product name)', () => {
    expect(padFamily('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox');
    expect(padFamily('045e-0b13-Xbox Wireless Controller')).toBe('xbox');
    expect(padFamily('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('playstation');
    expect(padFamily('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('playstation');
    expect(padFamily('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(padFamily('smoke pad (STANDARD GAMEPAD)')).toBe('generic');
  });

  it('one family at a time: never a mixed "A ✕" label', () => {
    for (const f of ['xbox', 'playstation', 'nintendo', 'generic'] as const) {
      const face = [0, 1, 2, 3].map((b) => padLabel(controls, b, f));
      const shapes = face.filter((l) => /[✕○□△]/.test(l)).length;
      expect(shapes === 0 || shapes === 4, `${f}: ${face.join(' ')}`).toBe(true);
      for (const l of face) expect(l, f).toMatch(/^(\S)$/);
    }
    expect(padLabel(controls, 0, 'playstation')).toBe('✕');
    expect(padLabel(controls, 1, 'xbox')).toBe('B');
    expect(padLabel(controls, 0, 'nintendo')).toBe('B'); // Nintendo's bottom button
    expect(padLabel(controls, 9, 'playstation')).toBe('OPTIONS');
  });

  it('the setting forces a family; menu hints fill {a} {b} {start} with it', () => {
    setPadGlyphs('playstation');
    expect(activePadFamily()).toBe('playstation');
    expect(padFill(readGameData().ui.pause.padHint, controls)).toBe('✕ select · ○ / OPTIONS resume');
    setPadGlyphs('auto');
    expect(activePadFamily()).toBe('generic'); // no navigator pads in the test
    expect(padFill('{a} select · {b} back', controls)).toBe('A select · B back');
  });
});
