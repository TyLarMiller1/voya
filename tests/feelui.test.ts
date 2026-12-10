import { describe, expect, it } from 'vitest';
import { checkData, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { ambiencePixel, CARD_SKIP_HOLD } from '../src/ui/Hud';
import { controlKeys, type ControlSource } from '../src/ui/keyLabel';
import { END_BLACK, END_MUSIC } from '../src/scenes/endCard';
import { END_TIMING } from '../src/menus/MenuSystem';
import { METAL_BPM, METAL_LOOP_SEC } from '../src/audio/chaseFoley';

const fresh = (): GameData => structuredClone(readGameData());

const source = (over: Partial<Record<string, string>> = {}): ControlSource => ({
  binding: (a) => over[a] ?? ({ forward: 'KeyW', left: 'KeyA', back: 'KeyS', right: 'KeyD', run: 'ShiftLeft' } as Record<string, string>)[a] ?? 'KeyE',
  padButtons: () => ({ run: 10, crouch: 1, interact: 0, phone: 3, suit: 2, objective: 8 }),
  get: () => 'standard',
});

describe('one-time hints (ui.json hints, Hud.hint)', () => {
  it('ships the P.1 move and battery hints, valid (P.1 never teaches RUN: running drains the set)', () => {
    const d = readGameData();
    expect(d.ui.hints.move.keys?.map((k) => k.label)).toEqual(['MOVE', 'LOOK']);
    expect(d.ui.hints.battery.text).toMatch(/battery/i);
    expect(checkData(d, sceneModuleFiles()).errors).toEqual([]);
  });

  it('rejects a bad hint: unknown keys, no content, bad seconds, a bad id, a strip entry error', () => {
    const d = fresh();
    (d.ui.hints as Record<string, unknown>)['Bad-Id'] = { text: 'x', seconds: 3 };
    (d.ui.hints as Record<string, unknown>).empty = { seconds: 3 };
    (d.ui.hints as Record<string, unknown>).long = { text: 'x', seconds: 99, colour: 'red' };
    (d.ui.hints as Record<string, unknown>).keys = { keys: [{ label: 'JUMP', actions: ['jump'], pad: '{button}' }], seconds: 3 };
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/ui hints\.Bad-Id: ids are lower-case/);
    expect(errors).toMatch(/ui hints\.empty: give "keys", "text" or both/);
    expect(errors).toMatch(/ui hints\.long\.seconds/);
    expect(errors).toMatch(/ui hints\.long.*colour/);
    expect(errors).toMatch(/ui hints\.keys\.keys\[0\]: unknown action "jump"/);
  });

  it('labels keys from the bindings, and pad glyphs for the device used last', () => {
    const ui = readGameData().ui;
    const [move, look] = ui.hints.move.keys!;
    const run = { actions: ['run'], label: 'RUN', pad: '{button}' } as typeof move;
    expect(controlKeys(move, ui.controls, source(), false)).toEqual(['W', 'A', 'S', 'D']);
    expect(controlKeys(move, ui.controls, source({ forward: 'ArrowUp' }), false)[0]).toBe('UP');
    expect(controlKeys(look, ui.controls, source(), false)).toEqual(['MOUSE']);
    expect(controlKeys(run, ui.controls, source(), false)).toEqual(['SHIFT']);
    expect(controlKeys(move, ui.controls, source(), true)).toEqual(['L STICK']);
    expect(controlKeys(look, ui.controls, source(), true)).toEqual(['R STICK']);
    expect(controlKeys(run, ui.controls, source(), true)).toEqual(['L3']);
  });
});

describe('HUD legibility and cards', () => {
  it('ambience captions never drop under 2 px per font pixel from HUD scale 2 (640x480) up', () => {
    expect(ambiencePixel(2, 2)).toBe(2); // 640x480, medium: was 1
    expect(ambiencePixel(2, 2)).toBeGreaterThanOrEqual(2);
    expect(ambiencePixel(3, 3)).toBe(2); // 720 lines: one step under the line
    expect(ambiencePixel(4, 4)).toBe(3);
    expect(ambiencePixel(1, 1)).toBe(1);
    expect(ambiencePixel(5, 4)).toBe(4); // large subtitles keep the step
  });

  it('a fresh card holds the skip hint back about 1.5 s; the end music is a drop out of a breath of silence', () => {
    expect(CARD_SKIP_HOLD).toBeCloseTo(1.5, 5);
    // Phase 8 (the owner): a hardcore metal drop into the thanks, after 2.7's hit and scream; it
    // used to be a quiet rock bed (0.3) after a full second of black
    expect(END_MUSIC.volume).toBeGreaterThan(0.6);
    expect(END_MUSIC.volume).toBeLessThanOrEqual(1);
    expect(END_BLACK).toBeGreaterThanOrEqual(0.4); // silence left after the hush (0.12 s)
    expect(END_BLACK).toBeLessThanOrEqual(1);
    expect(END_MUSIC.attack).toBeLessThan(0.05); // the drop is the cut, not a swell
    // the card's steps land on the drop's bars (a bar is 1.2 s at METAL_BPM 200)
    expect(END_TIMING.thanks).toBeLessThan(0.1);
    expect(END_TIMING.logo / ((4 * 60) / METAL_BPM)).toBeCloseTo(2, 5);
    expect(END_TIMING.buttons / ((4 * 60) / METAL_BPM)).toBeCloseTo(4, 5);
    expect(METAL_LOOP_SEC).toBeCloseTo(9.6, 5);
  });
});
