/** 1.3's follower: he moves only unwatched, on her own footsteps, closer the longer she does not look. */
import { describe, expect, it } from 'vitest';
import { DARK_BACK, DARK_HOLD, DARK_TOTAL, DARK_WARN, FOLLOWER_DEFAULTS, FollowerMind, Trail, darkLevel, followGap, poseFor, restingPlace } from '../src/scenes/curfew/followerLogic';

const T = FOLLOWER_DEFAULTS;
const DT = 1 / 60;
const run = (m: FollowerMind, s: number, watched: boolean, call = false) => {
  for (let t = 0; t < s; t += DT) m.update(DT, watched, call);
};

describe('the trail', () => {
  it('is her own footsteps, measured along the way she walked', () => {
    const tr = new Trail();
    for (let i = 0; i <= 100; i++) tr.push(i * 0.1, 0.15, 0);
    for (let i = 1; i <= 100; i++) tr.push(10, 0.15, i * 0.1);
    expect(tr.total).toBeCloseTo(20, 0); // (the corner is cut by a footstep)
    tr.at(tr.total - 5);
    expect([tr.outX, tr.outZ]).toEqual([expect.closeTo(10, 0), expect.closeTo(5, 0)]);
    tr.at(tr.total - 15);
    expect([tr.outX, tr.outZ]).toEqual([expect.closeTo(5, 0), expect.closeTo(0, 0)]);
  });

  it('keeps going past its capacity and starts again when she is put somewhere else', () => {
    const tr = new Trail();
    for (let i = 0; i <= 4000; i++) tr.push(i * 0.1, 0, 0);
    tr.at(390);
    expect(tr.outX).toBeCloseTo(390, 3);
    expect(tr.length).toBeGreaterThan(200);
    expect(tr.push(0, 0, 50)).toBe(false);
    expect(tr.length).toBe(0);
  });

  it('a resting place is never in a keep-out, never within reach of her, never behind where he stands', () => {
    const tr = new Trail();
    for (let i = 0; i <= 200; i++) tr.push(i * 0.1, 0, 0);
    const keep = [{ x: 15, z: 0, r: 2 }];
    const s = restingPlace(tr, 15, 5, 20, 0, 1.35, keep);
    expect(s).toBeLessThanOrEqual(13);
    expect(s).toBeGreaterThan(12.5);
    expect(restingPlace(tr, 15, 14, 20, 0, 1.35, keep)).toBe(-1);
    // she has turned back and stands by an old footstep of hers
    expect(restingPlace(tr, 10, 9.5, 10, 0, 1.35, [])).toBe(-1);
  });
});

describe('the rule', () => {
  it('never free to move while watched, nor for a moment after', () => {
    const m = new FollowerMind(T);
    run(m, 2, true);
    expect(m.free).toBe(false);
    m.update(DT, false, false);
    expect(m.free).toBe(false);
    run(m, T.grace + 0.05, false);
    expect(m.free).toBe(true);
  });

  it('closes from far to right behind her, each stretch closer than the last, and no closer', () => {
    const gaps = [0, 8, 16, 24, 32, T.close, T.close + 60].map((u) => followGap(u, T));
    expect(gaps[0]).toBe(T.far);
    for (let i = 1; i < 6; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1] - 0.4);
    expect(gaps[5]).toBeCloseTo(T.min, 5);
    expect(gaps[6]).toBeCloseTo(T.min, 5);
    expect(T.min).toBeGreaterThan(1.1);
  });

  it('a look holds him and gives back a little, never more than one look is worth', () => {
    const m = new FollowerMind(T);
    run(m, 20, false);
    const g = m.gap(false);
    run(m, 3, true);
    expect(m.gap(false)).toBeGreaterThan(g);
    const u = m.u;
    const m2 = new FollowerMind({ ...T, stare: 1e9 });
    run(m2, 20, false);
    run(m2, 60, true);
    expect(20 - m2.u).toBeLessThanOrEqual(T.giveMax + 0.3);
    expect(u).toBeGreaterThan(15);
  });

  it('keeps his distance while Peter is on the line', () => {
    const m = new FollowerMind(T);
    run(m, 60, false, true);
    expect(m.gap(true)).toBe(T.callGap);
    expect(m.gap(false)).toBeCloseTo(T.min, 5);
  });
});

describe('the price of watching', () => {
  it('the lights go after `stare` s, he steps once, in full dark only', () => {
    const m = new FollowerMind(T);
    let at = -1;
    let steps = 0;
    for (let t = 0; t < T.stare * 2 + DARK_TOTAL; t += DT) {
      m.update(DT, true, false);
      if (m.dark >= 0 && at < 0) at = t;
      if (m.darkStep()) {
        steps++;
        expect(darkLevel(m.dark, false)).toBe(0);
        expect(darkLevel(m.dark, true)).toBe(0);
      }
    }
    expect(at).toBeCloseTo(T.stare, 0);
    expect(steps).toBe(1);
  });

  it('never while Peter talks', () => {
    const m = new FollowerMind(T);
    run(m, 30, true, true);
    expect(m.dark).toBe(-1);
  });

  it('REDUCE FLASHING: one smooth dip', () => {
    let last = 1;
    let turns = 0;
    let dir = -1;
    for (let t = 0; t < DARK_TOTAL; t += DT) {
      const k = darkLevel(t, true);
      expect(Math.abs(k - last)).toBeLessThan(0.08);
      if (k > last + 1e-9 && dir < 0) {
        dir = 1;
        turns++;
      } else if (k < last - 1e-9 && dir > 0) turns += 10;
      last = k;
    }
    expect(turns).toBe(1);
    expect(DARK_WARN + DARK_HOLD + DARK_BACK).toBe(DARK_TOTAL);
  });

  it('backing away while watching him gains ground, slowly', () => {
    // 0.68 m/s backwards between two darks, less the step he takes in one
    expect(0.68 * (T.stare + DARK_TOTAL)).toBeGreaterThan(T.darkStep);
  });
});

it('the poses go wrong with nearness', () => {
  expect(poseFor(11, 0)).toBe(0);
  expect(poseFor(1.4, 3)).toBe(4);
  expect(poseFor(4, 1)).not.toBe(poseFor(4, 2));
});
