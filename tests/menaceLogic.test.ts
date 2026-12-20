/**
 * The eater's wrongness on the chase (src/chase/menaceLogic.ts): the head's roll and its twitches,
 * the stillness when it has lost her, the seam split by distance, the clicks; the scene's data.
 */
import { describe, expect, it } from 'vitest';
import { MENACE_DEFAULTS, MenaceState, STILL_BELOW, menaceKey, type MenaceTuning } from '../src/chase/menaceLogic';
import scenesJson from '../src/data/scenes.json';

const D = 180 / Math.PI;

describe('eater menace', () => {
  it('running, its head rolls over by rollRun and twitches either side of it, then eases back', () => {
    const m = new MenaceState();
    let lo = Infinity;
    let hi = -Infinity;
    const T = MENACE_DEFAULTS;
    for (let i = 0; i < 60 * 20; i++) {
      m.step(1 / 60, 4, false, 10);
      if (i > 60) {
        lo = Math.min(lo, m.roll * D);
        hi = Math.max(hi, m.roll * D);
      }
    }
    expect(m.still).toBeLessThan(0.01);
    // twitches both ways round the standing roll, never more than twitchDeg off it
    expect(hi).toBeGreaterThan(T.rollRun + T.twitchDeg * 0.5);
    expect(lo).toBeLessThan(T.rollRun - T.twitchDeg * 0.5);
    expect(hi).toBeLessThanOrEqual(T.rollRun + T.twitchDeg + 1e-6);
    expect(lo).toBeGreaterThanOrEqual(T.rollRun - T.twitchDeg - 1e-6);
  });

  it('deterministic: two states stepped alike roll alike (no Math.random)', () => {
    const a = new MenaceState();
    const b = new MenaceState();
    for (let i = 0; i < 500; i++) {
      a.step(1 / 60, 3, i > 200, 8);
      b.step(1 / 60, 3, i > 200, 8);
    }
    expect(a.roll).toBe(b.roll);
  });

  it('lost her and standing: the head tips right over (rollStill) and it clicks; moving again it rights', () => {
    const m = new MenaceState();
    let clicks = 0;
    for (let i = 0; i < 60 * 6; i++) {
      m.step(1 / 60, 0, true, 9);
      if (m.clickDue) clicks++;
    }
    expect(m.still).toBeGreaterThan(0.99);
    expect(Math.abs(m.roll * D - MENACE_DEFAULTS.rollStill)).toBeLessThan(MENACE_DEFAULTS.twitchDeg * 0.4 + 1);
    // a click every clickEvery (uneven): five seconds of listening hold a few
    expect(clicks).toBeGreaterThanOrEqual(3);
    expect(clicks).toBeLessThanOrEqual(7);
    // lost but still moving is not standing; seeing her again it comes out of it
    for (let i = 0; i < 60; i++) m.step(1 / 60, STILL_BELOW + 2, true, 9);
    expect(m.still).toBeLessThan(0.05);
    let c2 = 0;
    for (let i = 0; i < 120; i++) {
      m.step(1 / 60, 0, false, 9);
      if (m.clickDue) c2++;
    }
    expect(m.still).toBeLessThan(0.01);
    expect(c2).toBe(0);
  });

  it('its seam splits wider the nearer it is, from gapeMin far off to gapeMax close', () => {
    const T = MENACE_DEFAULTS;
    const at = (d: number) => {
      const m = new MenaceState();
      m.step(1 / 60, 4, false, d);
      return m.gape;
    };
    expect(at(40)).toBeCloseTo(T.gapeMin, 5);
    expect(at(T.gapeFar)).toBeCloseTo(T.gapeMin, 5);
    expect(at(T.gapeNear)).toBeCloseTo(T.gapeMax, 5);
    expect(at(1)).toBeCloseTo(T.gapeMax, 5);
    expect(at(8)).toBeGreaterThan(at(11));
    expect(at(5)).toBeGreaterThan(at(8));
  });

  it('a jerk snaps the head on the next step', () => {
    const m = new MenaceState();
    for (let i = 0; i < 20; i++) m.step(1 / 60, 4, false, 8);
    const before = m.roll;
    m.jerk();
    m.step(1 / 60, 4, false, 8);
    expect(Math.abs(m.roll - before) * D).toBeGreaterThan(MENACE_DEFAULTS.twitchDeg * 0.4);
  });

  it('2.7 carries every menace number as a tuning row (menace<Name>), with a unit and a note', () => {
    const t = (scenesJson as { scenes: Record<string, { tuning?: Record<string, { value: number; unit?: string; note?: string } | number> }> }).scenes['2_7'].tuning ?? {};
    for (const k of Object.keys(MENACE_DEFAULTS) as (keyof MenaceTuning)[]) {
      const row = t[menaceKey(k)];
      expect(row, menaceKey(k)).toBeTruthy();
      expect(typeof row === 'object' && row.unit && row.note, menaceKey(k)).toBeTruthy();
      expect(typeof row === 'object' ? row.value : row, menaceKey(k)).toBe(MENACE_DEFAULTS[k]);
    }
  });
});
