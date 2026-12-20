/**
 * The eater's gait (src/chase/gaitLogic.ts): take phases by ground covered (no foot skate),
 * the gallop's hysteresis, footfalls on the contact phases, the swipe's strike, the heart and the
 * dying lamps.
 */
import { describe, expect, it } from 'vitest';
import { EATER_GAIT, GAIT_DEFAULTS, GaitState, LUNGE_TAKES, crossed, heartGain, heartRate, lampLevel } from '../src/chase/gaitLogic';
import { CHASE_DEFAULTS } from '../src/chase/chaseLogic';

describe('eater gait', () => {
  it('crossed() finds a phase crossed, across the wrap too', () => {
    expect(crossed(0.1, 0.2, 0.18)).toBe(true);
    expect(crossed(0.1, 0.2, 0.25)).toBe(false);
    expect(crossed(0.95, 1.05, 0.0)).toBe(true);
    expect(crossed(0.95, 1.05, 0.02)).toBe(true);
    expect(crossed(0.95, 1.05, 0.5)).toBe(false);
    expect(crossed(0.2, 1.3, 0.1)).toBe(true);
  });

  it('a cycle covers its stride at any speed: the phase follows the ground, not the clock', () => {
    for (const v of [2, 3.7, 5.4]) {
      const g = new GaitState();
      let ground = 0;
      let turns = 0;
      let last = 0;
      for (let i = 0; i < 600; i++) {
        g.step(1 / 60, v);
        ground += v / 60;
        if (g.runU < last) turns++;
        last = g.runU;
      }
      const cycles = turns + g.runU;
      expect(cycles * EATER_GAIT.runSpeed * EATER_GAIT.runSeconds).toBeCloseTo(ground, 3);
    }
  });

  it('it stands still standing, runs, drops to all fours over gallopFrom and rises under gallopTo (no dithering)', () => {
    const g = new GaitState();
    for (let i = 0; i < 120; i++) g.step(1 / 60, 0);
    expect(g.wIdle).toBeCloseTo(1, 3);
    for (let i = 0; i < 120; i++) g.step(1 / 60, 3.5);
    expect(g.wRun).toBeGreaterThan(0.95);
    for (let i = 0; i < 120; i++) g.step(1 / 60, GAIT_DEFAULTS.gallopFrom + 0.3);
    expect(g.wGallop).toBeGreaterThan(0.95);
    // between the thresholds it keeps what it was doing
    for (let i = 0; i < 120; i++) g.step(1 / 60, (GAIT_DEFAULTS.gallopFrom + GAIT_DEFAULTS.gallopTo) / 2);
    expect(g.onFours).toBe(true);
    for (let i = 0; i < 120; i++) g.step(1 / 60, GAIT_DEFAULTS.gallopTo - 0.3);
    expect(g.onFours).toBe(false);
    expect(g.wRun).toBeGreaterThan(0.95);
    const s = g.wIdle + g.wRun + g.wGallop + g.wSwipe;
    expect(s).toBeCloseTo(1, 6);
  });

  it('footfalls: two a run cycle, four a gallop cycle, hands lighter', () => {
    const g = new GaitState();
    let falls = 0;
    const v = 4;
    const cyc = EATER_GAIT.runSpeed * EATER_GAIT.runSeconds;
    for (let i = 0; i < 60; i++) g.step(1 / 60, v);
    for (let t = 0; t < (cyc * 5) / v; t += 1 / 60) {
      g.step(1 / 60, v);
      falls += g.falls;
    }
    expect(falls).toBeGreaterThanOrEqual(9);
    expect(falls).toBeLessThanOrEqual(11);
    const q = new GaitState();
    q.setFours(true);
    let hands = 0;
    falls = 0;
    const cg = EATER_GAIT.gallopSpeed * EATER_GAIT.gallopSeconds;
    for (let t = 0; t < (cg * 5) / 5.5; t += 1 / 60) {
      q.step(1 / 60, 5.5);
      falls += q.falls;
      if (q.falls && q.fallWeight < 1) hands++;
    }
    expect(falls).toBeGreaterThanOrEqual(18);
    expect(hands).toBeGreaterThan(0);
  });

  it('the lunge takes are cut to the lunge body\'s clock (gather, air, rise)', () => {
    expect(LUNGE_TAKES.pounceGather).toBeCloseTo(CHASE_DEFAULTS.chaseLungeGather, 3);
    expect(LUNGE_TAKES.pounceSeconds - LUNGE_TAKES.pounceGather).toBeCloseTo(CHASE_DEFAULTS.chaseLungeAir, 3);
    expect(LUNGE_TAKES.riseSeconds).toBeCloseTo(CHASE_DEFAULTS.chaseLungeRise, 3);
  });

  it('the swipe takes the body, strikes, and gives it back', () => {
    expect(EATER_GAIT.swipeStrike).toBeLessThan(EATER_GAIT.swipeSeconds);
    const g = new GaitState();
    for (let i = 0; i < 60; i++) g.step(1 / 60, 4);
    g.swipe();
    let struckAt = -1;
    let peak = 0;
    for (let t = 0; t < 1.2; t += 1 / 60) {
      g.step(1 / 60, 4);
      if (g.struck) struckAt = t;
      peak = Math.max(peak, g.wSwipe);
    }
    expect(struckAt).toBeGreaterThan(EATER_GAIT.swipeStrike - 0.03);
    expect(struckAt).toBeLessThan(EATER_GAIT.swipeStrike + 0.03);
    expect(peak).toBeCloseTo(1, 3);
    expect(g.wSwipe).toBe(0);
    expect(g.swipeT).toBe(-1);
  });

  it('her heart: silent far off, faster and louder as it closes', () => {
    expect(heartRate(30, 18, 3, 1.6, 2.8)).toBe(0);
    expect(heartRate(10, 18, 3, 1.6, 2.8)).toBeGreaterThan(heartRate(15, 18, 3, 1.6, 2.8));
    expect(heartRate(1, 18, 3, 1.6, 2.8)).toBeCloseTo(2.8, 6);
    expect(heartGain(2, 18, 3)).toBeCloseTo(1, 6);
  });

  it('a lamp dies: full before, dark after, calmed under REDUCE FLASHING (no surge, never back up)', () => {
    expect(lampLevel(0, 0.9, false)).toBe(1);
    expect(lampLevel(0.95, 0.9, false)).toBe(0);
    let last = 1;
    for (let t = 0.01; t < 0.9; t += 0.01) {
      const k = lampLevel(t, 0.9, true);
      expect(k).toBeLessThanOrEqual(last + 1e-9);
      expect(k).toBeLessThanOrEqual(1);
      last = k;
    }
    let dark = 0;
    for (let t = 0.01; t < 0.9; t += 0.01) if (lampLevel(t, 0.9, false) < 0.1) dark++;
    expect(dark).toBeGreaterThan(5);
  });
});
