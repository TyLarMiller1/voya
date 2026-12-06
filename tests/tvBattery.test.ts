import { describe, expect, it } from 'vitest';
import { TvBattery } from '../src/scenes/flat/tvBattery';

const def = { walkSeconds: 20, runFactor: 2.5, start: 1, low: 0.3 };

describe('TvBattery (P.1: the small TV young Leah carries)', () => {
  it('walking drains 1/walkSeconds per second, running runFactor times that, standing still nothing', () => {
    const b = new TvBattery(def);
    b.update(10, false, false);
    expect(b.level).toBe(1);
    b.update(2, true, false);
    expect(b.level).toBeCloseTo(0.9);
    b.update(2, true, true);
    expect(b.level).toBeCloseTo(0.65);
  });

  it('dies at 0 and stays there; reset gives a fresh battery', () => {
    const b = new TvBattery(def);
    b.update(100, true, true);
    expect(b.level).toBe(0);
    expect(b.dead).toBe(true);
    expect(b.brightness(1)).toBe(0);
    b.reset();
    expect(b.level).toBe(1);
    expect(b.dead).toBe(false);
  });

  it('a floor stops the drain there (never raises a level already under it)', () => {
    const b = new TvBattery(def);
    b.update(100, true, true, 0.04);
    expect(b.level).toBeCloseTo(0.04);
    expect(b.dead).toBe(false);
    b.level = 0.02;
    b.update(1, true, false, 0.04);
    expect(b.level).toBeCloseTo(0.02);
  });

  it('the static is steady above low, falters below it, and reduce flashing keeps only the dim', () => {
    const b = new TvBattery(def);
    expect(b.brightness(3)).toBe(1);
    b.level = 0.05;
    expect(b.low).toBe(true);
    let drops = 0;
    for (let i = 0; i < 1200; i++) {
      const v = b.brightness(i / 12);
      if (v < 0.2) drops++;
      else expect(v).toBeCloseTo(0.55 + 0.45 * (0.05 / 0.3));
      expect(b.brightness(i / 12, true)).toBeGreaterThan(0.5);
    }
    // ~45 % x (1 - 1/6) of the slots
    expect(drops / 1200).toBeGreaterThan(0.25);
    expect(drops / 1200).toBeLessThan(0.5);
    // deterministic in game time
    expect(b.brightness(7.5)).toBe(b.brightness(7.5));
  });
});
