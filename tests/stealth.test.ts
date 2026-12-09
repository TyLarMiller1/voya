import { describe, expect, it } from 'vitest';
import {
  DampenerCell,
  PatrolWalker,
  STEALTH_DEFAULTS,
  STEALTH_TUNING_UNITS,
  WatcherMind,
  dampenerLed,
  deltaDeg,
  fillRate,
  offCentreDeg,
  stealthTuning,
  suspicionVignette,
  sweepOffset,
  yawToward,
  zoneLight,
  type Sighting,
} from '../src/stealth/stealthLogic';
import { checkData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';

const T = { ...STEALTH_DEFAULTS };
const see = (o: Partial<Sighting>): Sighting => ({ d: 4, off: 0, half: 35, range: 9, lit: 0.5, crouched: false, running: false, moving: true, ...o });

/** Seconds until a mind fed `rate` every frame reaches `state` (Infinity if it never does in `max` s). */
function timeTo(rate: number, state: 'suspicious' | 'alerted', max = 30): number {
  const m = new WatcherMind();
  const dt = 1 / 60;
  for (let t = 0; t < max; t += dt) {
    m.step(rate, true, dt, T);
    if (m.state === state || (state === 'suspicious' && m.state === 'alerted')) return t;
  }
  return Infinity;
}

describe('stealth geometry', () => {
  it('yaws are model turns: 0 faces +Z, 90 faces +X', () => {
    expect(yawToward(0, 0, 0, 5)).toBeCloseTo(0);
    expect(yawToward(0, 0, 5, 0)).toBeCloseTo(90);
    expect(Math.abs(yawToward(0, 0, 0, -5))).toBeCloseTo(180);
    expect(deltaDeg(170, -170)).toBeCloseTo(20);
    expect(deltaDeg(-170, 170)).toBeCloseTo(-20);
    expect(offCentreDeg(0, 0, 0, 1, 1)).toBeCloseTo(45);
    expect(offCentreDeg(0, 0, 90, 1, 1)).toBeCloseTo(45);
    expect(offCentreDeg(0, 0, 180, 0, 5)).toBeCloseTo(180);
  });

  it('light zones: full light inside 60 % of the radius, none past it, the ambient floor', () => {
    const zones = [{ pos: [0, 0, 0] as [number, number, number], radius: 2 }];
    expect(zoneLight(0.5, 0, zones)).toBe(1);
    expect(zoneLight(1.2, 0, zones)).toBe(1);
    expect(zoneLight(1.6, 0, zones)).toBeGreaterThan(0);
    expect(zoneLight(1.6, 0, zones)).toBeLessThan(1);
    expect(zoneLight(2.5, 0, zones)).toBe(0);
    expect(zoneLight(2.5, 0, zones, 0.1)).toBe(0.1);
    expect(zoneLight(0, 0, undefined)).toBe(0);
  });

  it('a sweep swings +-deg/2 over its period', () => {
    expect(sweepOffset(0, 60, 4)).toBeCloseTo(0);
    expect(sweepOffset(1, 60, 4)).toBeCloseTo(30);
    expect(sweepOffset(3, 60, 4)).toBeCloseTo(-30);
    expect(sweepOffset(1, 0, 4)).toBe(0);
  });
});

describe('stealth detection (fillRate + WatcherMind)', () => {
  it('nothing outside the cone or past its range', () => {
    expect(fillRate(see({ off: 40 }), T)).toBe(0);
    expect(fillRate(see({ d: 10 }), T)).toBe(0);
  });

  it('light, running and nearness fill faster; crouching and stillness slower; the edge less than the centre', () => {
    const base = fillRate(see({}), T);
    expect(fillRate(see({ lit: 1 }), T)).toBeGreaterThan(base);
    expect(fillRate(see({ lit: 0 }), T)).toBeLessThan(base);
    expect(fillRate(see({ running: true }), T)).toBeGreaterThan(base);
    expect(fillRate(see({ running: true, moving: false }), T)).toBeLessThan(base);
    expect(fillRate(see({ crouched: true }), T)).toBeLessThan(base);
    expect(fillRate(see({ d: 1.5 }), T)).toBeGreaterThan(base);
    expect(fillRate(see({ d: 8 }), T)).toBeLessThan(base);
    expect(fillRate(see({ off: 34 }), T)).toBeLessThan(base);
  });

  it('running in light in plain view is spotted within a second; walking in light gives a suspicious beat first', () => {
    const run = timeTo(fillRate(see({ lit: 1, running: true }), T), 'alerted');
    expect(run).toBeLessThan(1);
    expect(run).toBeGreaterThan(0.3);
    const walkSus = timeTo(fillRate(see({ lit: 1 }), T), 'suspicious');
    const walkAlert = timeTo(fillRate(see({ lit: 1 }), T), 'alerted');
    expect(walkSus).toBeLessThan(walkAlert - 0.5);
    expect(walkAlert).toBeLessThan(4);
  });

  it('crouched in the dark is near-invisible, even close; standing still in the dark at range too', () => {
    for (const d of [1.2, 2, 4, 7]) expect(timeTo(fillRate(see({ d, lit: 0, crouched: true }), T), 'suspicious')).toBe(Infinity);
    expect(timeTo(fillRate(see({ d: 4, lit: 0, moving: false }), T), 'suspicious')).toBe(Infinity);
    // but walking up to a guard in the dark is noticed
    expect(timeTo(fillRate(see({ d: 1.5, lit: 0 }), T), 'alerted')).toBeLessThan(Infinity);
  });

  it('suspicious calms back to unaware after the search hold; alerted is final', () => {
    const m = new WatcherMind();
    const dt = 1 / 60;
    for (let i = 0; i < 60 && m.state === 'unaware'; i++) m.step(2, true, dt, T);
    expect(m.state).toBe('suspicious');
    let changed = '';
    let t = 0;
    for (; t < 20 && !changed; t += dt) changed = m.step(0, false, dt, T);
    expect(changed).toBe('unaware');
    expect(t).toBeGreaterThan(T.stealthSearch);
    expect(m.meter).toBe(0);
    for (let i = 0; i < 600 && m.state !== 'alerted'; i++) m.step(3, true, dt, T);
    expect(m.state).toBe('alerted');
    expect(m.step(0, false, 1, T)).toBe('');
    expect(m.state).toBe('alerted');
    m.reset();
    expect(m.state).toBe('unaware');
  });

  it('scene tuning rows override the defaults (a number or { value }), unknown or bad rows keep them', () => {
    const t = stealthTuning({ stealthFill: 0.5, stealthRun: { value: 3 }, other: 9, stealthLeak: { value: NaN } } as never);
    expect(t.stealthFill).toBe(0.5);
    expect(t.stealthRun).toBe(3);
    expect(t.stealthLeak).toBe(STEALTH_DEFAULTS.stealthLeak);
    expect(Object.keys(STEALTH_TUNING_UNITS).sort()).toEqual(Object.keys(STEALTH_DEFAULTS).sort());
  });

  it('the vignette pulse is steady with REDUCE FLASHING', () => {
    const a = suspicionVignette(0.8, 0.1, true);
    const b = suspicionVignette(0.8, 0.37, true);
    expect(a).toBe(b);
    expect(suspicionVignette(0.8, 0.1, false)).not.toBe(suspicionVignette(0.8, 0.37, false));
    expect(suspicionVignette(0, 1, false)).toBe(0);
  });
});

describe('patrol walker', () => {
  const square: [number, number, number][] = [[0, 0, 0], [4, 0, 0], [4, 0, -4], [0, 0, -4]];

  it('walks the loop at its speed, facing the way it goes, and closes back to the start', () => {
    const w = new PatrolWalker(square, 2);
    expect(w.yaw).toBeCloseTo(90);
    let walked = 0;
    for (let i = 0; i < 60; i++) walked += w.step(1 / 60);
    expect(walked).toBeCloseTo(2, 3);
    expect(w.x).toBeCloseTo(2);
    for (let i = 0; i < 60 * 7; i++) w.step(1 / 60);
    // 16 m loop at 2 m/s: 8 s brings it home
    expect(w.x).toBeCloseTo(0, 3);
    expect(w.z).toBeCloseTo(0, 3);
  });

  it('stands `pause` s at each corner, and a held step (scale 0) does not move it', () => {
    const w = new PatrolWalker(square, 4, 1);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(w.x).toBeCloseTo(4, 3);
    for (let i = 0; i < 30; i++) w.step(1 / 60);
    expect(w.x).toBeCloseTo(4, 3);
    expect(w.z).toBeCloseTo(0, 3);
    expect(w.moving).toBe(false);
    for (let i = 0; i < 60; i++) w.step(1 / 60);
    expect(w.z).toBeLessThan(-0.5);
    const z = w.z;
    expect(w.step(1, 0)).toBe(0);
    expect(w.z).toBe(z);
  });
});

describe('dampener battery', () => {
  it('drains while on, dies flat, refuses under minOn, recharges while off', () => {
    const c = new DampenerCell(10, 0.5, 0.25, 0.2);
    expect(c.level).toBe(1);
    expect(c.switchOn()).toBe(true);
    let low = 0;
    let empty = 0;
    for (let i = 0; i < 60 * 12; i++) {
      const ch = c.step(1 / 60);
      if (ch === 'low') low++;
      if (ch === 'empty') empty++;
    }
    expect(low).toBe(1);
    expect(empty).toBe(1);
    expect(c.on).toBe(false);
    expect(c.charge).toBeGreaterThan(0);
    expect(c.charge).toBeLessThan(1.5);
    expect(c.switchOn()).toBe(false);
    for (let i = 0; i < 60 * 4; i++) c.step(1 / 60);
    expect(c.level).toBeGreaterThanOrEqual(0.2);
    expect(c.switchOn()).toBe(true);
  });

  it('never recharges at rate 0; starts at its share', () => {
    const c = new DampenerCell(10, 0, 0.25, 0.1, 0.5);
    expect(c.level).toBe(0.5);
    for (let i = 0; i < 600; i++) c.step(1 / 60);
    expect(c.level).toBe(0.5);
  });

  it('the LED: dark off, steady on, blinking low (a slow breathe with REDUCE FLASHING, never dark)', () => {
    expect(dampenerLed(false, 1, false, 0, false)).toBe(0);
    expect(dampenerLed(true, 1, false, 0.3, false)).toBe(dampenerLed(true, 1, false, 0.9, false));
    const blink = [0.05, 0.15, 0.3, 0.4].map((t) => dampenerLed(true, 0.2, true, t, false));
    expect(Math.min(...blink)).toBeLessThan(0.1);
    const calm = [0.05, 0.4, 0.9, 1.4].map((t) => dampenerLed(true, 0.2, true, t, true));
    expect(Math.min(...calm)).toBeGreaterThan(0.25);
  });
});

describe('stealth data', () => {
  it('the committed scenes.json validates, and a bad stealth row is caught with a did-you-mean', () => {
    const d = readGameData();
    expect(checkData(d, sceneModuleFiles()).errors).toEqual([]);
    const bad = structuredClone(d);
    const room = bad.scenes.scenes.test_room as unknown as Record<string, unknown>;
    room.stealth = {
      watchers: {
        g: { kind: 'guard', path: 'test_patroll', cone: 70, range: 8, torhc: { cone: 20, range: 6 } },
        s: { kind: 'scanner', path: 'test_patrol', cone: 200, range: 4 },
      },
      dampener: { charge: 0, recharge: -1, low: 2 },
    };
    const errs = checkData(bad, sceneModuleFiles()).errors.join('\n');
    expect(errs).toMatch(/watcher g: unknown key "torhc"/);
    expect(errs).toMatch(/"path" must name a path.*test_patrol/);
    expect(errs).toMatch(/watcher s: a scanner stands at a mark/);
    expect(errs).toMatch(/watcher s: "cone"/);
    expect(errs).toMatch(/dampener: "charge"/);
    expect(errs).toMatch(/dampener: "recharge"/);
    expect(errs).toMatch(/dampener: "low"/);
  });
});
