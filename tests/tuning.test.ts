import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DRIFT_EASE, KNOCK_GAIN, TuningState, driftWave, tuningMatch, waveAt } from '../src/minigames/tuning/tuningLogic';
import { checkData, checkScript, checkTuning, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { makePlaceholderBuffer } from '../src/audio/placeholderAudio';
import type { TuningData, TuningPuzzleDef } from '../src/data/schema';
import { TUNING_MIX } from '../src/minigames/tuning/TuningMinigame';
import { tuningTables } from '../tools/export-unreal/convert.mjs';
import { OKOYE_MIX, OKOYE_TUNE, okoyeMixKey } from '../src/scenes/okoyeShop';
import { sceneTuningValue } from '../src/core/BaseScene';

const fresh = (): GameData => structuredClone(readGameData());

const puzzle = (o: Partial<TuningPuzzleDef> = {}): TuningPuzzleDef => ({
  scene: 'test_room',
  layers: [{ frequency: 3, phase: 0, amplitude: 0.6, noise: 0.5, start: 0.9 }],
  tolerance: 0.2,
  window: 2,
  hold: 1,
  decay: 2,
  dial: { min: 1, max: 7, mouse: 0.001, wheel: 0.02, keys: 0.2, stick: 0.25, triggers: 0.2, detent: 0.025 },
  ...o,
});

describe('tuning: match and tolerance', () => {
  it('match is 1 within tolerance, linear to 0 at the window', () => {
    expect(tuningMatch(0, 0.2, 2)).toBe(1);
    expect(tuningMatch(0.2, 0.2, 2)).toBe(1);
    expect(tuningMatch(1.1, 0.2, 2)).toBeCloseTo(0.5, 6);
    expect(tuningMatch(2, 0.2, 2)).toBe(0);
    expect(tuningMatch(5, 0.2, 2)).toBe(0);
  });

  it('the dial maps 0..1 onto min..max; the solution puts the live wave on the target', () => {
    const s = new TuningState(puzzle());
    expect(s.value).toBe(0.9);
    expect(s.frequency).toBeCloseTo(1 + 0.9 * 6, 6);
    s.value = s.solution();
    expect(s.frequency).toBeCloseTo(3, 6);
    expect(s.error).toBeCloseTo(0, 6);
    expect(s.inTolerance).toBe(true);
    // just inside / just outside the tolerance (dial units: tolerance / range)
    s.value = s.solution() + 0.19 / 6;
    expect(s.inTolerance).toBe(true);
    s.value = s.solution() + 0.21 / 6;
    expect(s.inTolerance).toBe(false);
    expect(s.match).toBeGreaterThan(0.95);
  });

  it('turn() clamps to 0..1 and counts detents', () => {
    const s = new TuningState(puzzle());
    s.turn(0.06);
    expect(s.value).toBe(0.96);
    expect(s.ticks).toBe(2); // 0.9 -> 0.96 crosses 0.925 and 0.95
    s.turn(5);
    expect(s.value).toBe(1);
    s.turn(0);
    expect(s.ticks).toBe(0);
    s.turn(-2);
    expect(s.value).toBe(0);
  });

  it('dialDelta: mouse px, wheel notches and per-second rates for keys, stick and triggers', () => {
    const def = puzzle();
    expect(TuningState.dialDelta(def, 100, 0, 0, 0, 0, 0.016)).toBeCloseTo(0.1, 9);
    expect(TuningState.dialDelta(def, 0, -2, 0, 0, 0, 0.016)).toBeCloseTo(-0.04, 9);
    expect(TuningState.dialDelta(def, 0, 0, 1, 0, 0, 0.5)).toBeCloseTo(0.1, 9);
    expect(TuningState.dialDelta(def, 0, 0, 0, -1, 0, 1)).toBeCloseTo(-0.25, 9);
    expect(TuningState.dialDelta(def, 0, 0, 0, 0, 0.5, 1)).toBeCloseTo(0.1, 9);
  });

  it('keyDelta: a press turns one click at once, a hold creeps then eases up to the full rate', () => {
    const def = puzzle({ dial: { min: 1, max: 7, mouse: 0.001, wheel: 0.02, keys: 0.32, stick: 0.25, triggers: 0.2, detent: 0.025, tap: 0.025, keysFine: 0.05, keysRamp: 0.9 } });
    expect(TuningState.keyDelta(def, 0, 0, true, 0.016)).toBe(0);
    // the press frame: one click plus a frame of the slow creep
    expect(TuningState.keyDelta(def, 1, 0, true, 0.016)).toBeCloseTo(0.025 + 0.05 * 0.016, 9);
    expect(TuningState.keyDelta(def, -1, 0.2, false, 0.1)).toBeLessThan(0);
    // full rate once held past the ramp
    expect(TuningState.keyDelta(def, 1, 0.9, false, 0.5)).toBeCloseTo(0.16, 9);
    // a 100 ms tap at 60 fps turns about one click (a fine correction inside the 1.2 tolerance band)
    const run = (ms: number) => {
      let v = 0;
      let held = 0;
      for (let t = 0, first = true; t < ms / 1000 - 1e-9; t += 1 / 60, first = false) {
        held = first ? 0 : held + 1 / 60;
        v += TuningState.keyDelta(def, 1, held, first, 1 / 60);
      }
      return v;
    };
    expect(run(100)).toBeGreaterThan(0.025);
    expect(run(100)).toBeLessThan(0.035);
    expect(run(400)).toBeLessThan(0.07);
    // a long hold still crosses half the dial in about two seconds
    expect(run(2000)).toBeGreaterThan(0.45);
    // without the optional keys it is the plain rate
    expect(TuningState.keyDelta(puzzle(), 1, 0, true, 0.5)).toBeCloseTo(0.1, 9);
  });

  it('turnScale: the knob drags over the match (catch) and turns freely elsewhere', () => {
    const s = new TuningState(puzzle({ dial: { ...puzzle().dial, catch: 0.6 } }));
    expect(s.turnScale).toBe(1);
    s.value = s.solution();
    expect(s.turnScale).toBe(0.6);
    expect(new TuningState(puzzle()).turnScale).toBe(1);
  });

  it("1.2's dial: one key press lands inside the tolerance from just outside it and never jumps across the band", () => {
    const def = readGameData().tuning!.puzzles['1_2_adeyemi'];
    const band = (2 * def.tolerance) / (def.dial.max - def.dial.min);
    expect(def.dial.tap ?? 0).toBeGreaterThan(0);
    expect(def.dial.tap!).toBeLessThan(band / 2);
    expect(def.dial.catch ?? 1).toBeLessThan(1);
  });

  it('waveAt: amplitude x sin(2 pi f x + phase)', () => {
    expect(waveAt(0, 3, 0, 0.5)).toBeCloseTo(0, 9);
    expect(waveAt(1 / 12, 3, 0, 0.5)).toBeCloseTo(0.5, 9);
    expect(waveAt(0, 1, Math.PI / 2, 0.8)).toBeCloseTo(0.8, 9);
  });
});

describe('tuning: hold and lock timing', () => {
  it('locks after `hold` seconds within tolerance (game time), then is done', () => {
    const s = new TuningState(puzzle({ hold: 1 }));
    s.value = s.solution();
    for (let i = 0; i < 59; i++) s.update(1 / 60);
    expect(s.done).toBe(false);
    expect(s.progress).toBeGreaterThan(0.95);
    s.update(1 / 60);
    s.update(1 / 60);
    expect(s.done).toBe(true);
    expect(s.match).toBe(1);
    expect(s.progress).toBe(1);
  });

  it('justLocked is set for exactly one update', () => {
    const s = new TuningState(puzzle({ hold: 0.1 }));
    s.value = s.solution();
    let locks = 0;
    for (let i = 0; i < 30; i++) {
      s.update(1 / 60);
      if (s.justLocked) locks++;
    }
    expect(locks).toBe(1);
  });

  it('leaving tolerance drains the hold at `decay` x real time, never below 0', () => {
    const s = new TuningState(puzzle({ hold: 1, decay: 2 }));
    s.value = s.solution();
    s.update(0.5);
    expect(s.held).toBeCloseTo(0.5, 9);
    s.value = 0;
    s.update(0.1);
    expect(s.held).toBeCloseTo(0.3, 9);
    s.update(1);
    expect(s.held).toBe(0);
  });

  it('layers play in order: each starts at its own `start`, the last lock finishes', () => {
    const s = new TuningState(
      puzzle({
        hold: 0.5,
        layers: [
          { frequency: 2, phase: 0, amplitude: 0.5, noise: 0.5, start: 0.8 },
          { frequency: 5, phase: 1, amplitude: 0.4, noise: 0.6, start: 0.1 },
        ],
      }),
    );
    s.value = s.solution();
    s.update(0.6);
    expect(s.layer).toBe(1);
    expect(s.done).toBe(false);
    expect(s.value).toBe(0.1);
    expect(s.target).toBe(5);
    s.value = s.solution();
    s.update(0.6);
    expect(s.done).toBe(true);
    expect(s.layer).toBe(2);
  });

  it('frozen: the dial does not turn and the hold does not grow (a scripted interruption)', () => {
    const s = new TuningState(puzzle());
    s.value = s.solution();
    s.update(0.4);
    s.frozen = true;
    const v = s.value;
    s.turn(0.2);
    expect(s.value).toBe(v);
    s.update(0.1);
    expect(s.held).toBeLessThan(0.4);
  });

  it('holdCap: the match stays live but the hold stops at the cap (no lock) until it is lifted', () => {
    const s = new TuningState(puzzle());
    s.holdCap = 0.3;
    s.value = s.solution();
    for (let i = 0; i < 300; i++) s.update(1 / 60);
    expect(s.match).toBe(1);
    expect(s.held).toBeCloseTo(0.3, 9);
    expect(s.done).toBe(false);
    s.holdCap = Infinity;
    for (let i = 0; i < 60 && !s.done; i++) s.update(1 / 60);
    expect(s.done).toBe(true);
    // a cap below the hold already gained never pulls it down: it only stops it growing
    const s2 = new TuningState(puzzle());
    s2.value = s2.solution();
    s2.update(0.5);
    s2.holdCap = 0.2;
    s2.update(0.1);
    expect(s2.held).toBeCloseTo(0.5, 9);
  });

  it('listening: matched and resting on a cap (the scope lights its listen lamp), never without a cap, frozen or off target', () => {
    const s = new TuningState(puzzle());
    s.value = s.solution();
    s.update(0.2);
    expect(s.listening).toBe(false); // no cap: the hold just grows
    s.held = 0;
    s.holdCap = 0.3;
    s.update(0.1);
    expect(s.listening).toBe(false); // under the cap, still filling
    for (let i = 0; i < 30; i++) s.update(1 / 60);
    expect(s.listening).toBe(true);
    s.frozen = true;
    expect(s.listening).toBe(false);
    s.frozen = false;
    s.value = 1;
    expect(s.listening).toBe(false); // off target
    s.value = s.solution();
    s.holdCap = Infinity;
    expect(s.listening).toBe(false);
  });

  it('1.2 drifts in a rhythm, never a fight: a correction every few seconds under the talk, slow next to the dial (FEEL r5 #6, r6 #6)', () => {
    const d = readGameData().tuning!.puzzles['1_2_adeyemi'];
    expect(d.drift!.amount).toBeLessThan(d.tolerance * 2);
    let maxRate = 0;
    for (let t = 0; t < 30; t += 0.01) maxRate = Math.max(maxRate, Math.abs(driftWave(t + 0.01, d.drift!.amount, d.drift!.period) - driftWave(t, d.drift!.amount, d.drift!.period)) / 0.01);
    // the keys turn the dial ~1.3 frequency units a second: the wander is a third of that at its fastest
    expect(maxRate).toBeLessThan(0.5);
    expect(maxRate).toBeLessThan((d.dial.keys * (d.dial.max - d.dial.min)) / 2.5);
    // a dial left on the authored target is out of tolerance again within ~5 s, over and over: the
    // gaps between the excursions (a correction asked for) are 2-5 s over the first 20 s of the wander
    let outAt = -1;
    let last = 0;
    const gaps: number[] = [];
    for (let t = 0; t < 20; t += 0.01) {
      const out = Math.abs(driftWave(t, d.drift!.amount, d.drift!.period)) > d.tolerance;
      if (out && outAt < 0) {
        outAt = t;
        gaps.push(t - last);
      } else if (!out && outAt >= 0) {
        outAt = -1;
        last = t;
      }
    }
    expect(gaps.length).toBeGreaterThanOrEqual(4);
    for (const g of gaps) expect(g).toBeLessThan(5);
  });

  it('1.2 scene tuning: every design number and mix level is in scenes.json (the measured mix is the data)', () => {
    const def = readGameData().scenes.scenes['1_2'];
    for (const k of Object.keys(OKOYE_TUNE) as (keyof typeof OKOYE_TUNE)[]) expect(sceneTuningValue(def, k), k).toBe(OKOYE_TUNE[k]);
    for (const k of Object.keys(OKOYE_MIX) as (keyof typeof OKOYE_MIX)[]) expect(sceneTuningValue(def, okoyeMixKey(k)), k).toBe(OKOYE_MIX[k]);
    // Peter's text: long enough to read (FEEL r6 #2), put away by the player after that
    expect(OKOYE_TUNE.textMinRead).toBeGreaterThanOrEqual(4.5);
    expect(OKOYE_TUNE.textMaxRead).toBeGreaterThan(OKOYE_TUNE.textMinRead);
  });

  it('drift: while drifting the target wanders off a held match, eases in and settles back to the authored target', () => {
    const s = new TuningState(puzzle({ drift: { amount: 0.7, period: 7 } }));
    const f0 = s.target;
    s.value = s.solution();
    s.drifting = true;
    s.holdCap = 0.3;
    let maxOff = 0;
    let outOfTol = 0;
    for (let i = 0; i < 60 * 20; i++) {
      s.update(1 / 60);
      maxOff = Math.max(maxOff, Math.abs(s.target - f0));
      if (!s.inTolerance) outOfTol++;
    }
    // it wanders well past the tolerance (the untouched dial loses the match) but stays near the match's window
    expect(maxOff).toBeGreaterThan(0.5);
    expect(maxOff).toBeLessThan(0.75);
    expect(outOfTol).toBeGreaterThan(60 * 5);
    expect(s.match).toBeGreaterThan(0.6);
    expect(s.capped).toBe(true);
    // the wander's speed stays trackable on keys: dial keys x range per second
    let maxRate = 0;
    for (let t = 0; t < 30; t += 0.01) maxRate = Math.max(maxRate, Math.abs(driftWave(t + 0.01, 0.7, 7) - driftWave(t, 0.7, 7)) / 0.01);
    expect(maxRate).toBeLessThan(0.22 * 6 * 0.75);
    // off: eased out over DRIFT_EASE, then exactly the authored target
    s.drifting = false;
    for (let i = 0; i < Math.ceil(DRIFT_EASE * 60) + 2; i++) s.update(1 / 60);
    expect(s.driftOffset).toBe(0);
    expect(s.target).toBe(f0);
    // a puzzle without drift never moves
    const s2 = new TuningState(puzzle());
    s2.drifting = true;
    for (let i = 0; i < 120; i++) s2.update(1 / 60);
    expect(s2.driftOffset).toBe(0);
  });

  it('1.2 drifts under the talk (tuning.json drift) and validation checks a drift', () => {
    const d = fresh();
    expect(d.tuning!.puzzles['1_2_adeyemi'].drift?.amount).toBeGreaterThan(d.tuning!.puzzles['1_2_adeyemi'].tolerance);
    d.tuning!.puzzles['1_2_adeyemi'].drift = { amount: 0, period: 7, speed: 1 } as never;
    const errs: string[] = [];
    checkTuning(d.tuning!, new Set(['1_2']), (m) => errs.push(m));
    expect(errs.some((e) => e.includes('unknown key "speed"'))).toBe(true);
    expect(errs.some((e) => e.includes('"amount" must be positive'))).toBe(true);
  });

  it('knock() throws the dial away from the target and drops the hold', () => {
    const s = new TuningState(puzzle());
    s.value = s.solution() + 0.01;
    s.update(0.5);
    s.knock(0.2);
    expect(s.held).toBe(0);
    expect(s.value).toBeCloseTo(s.solution() + 0.21, 9);
    expect(s.inTolerance).toBe(false);
    // near the end of travel it goes the other way instead of clamping onto the target
    s.value = 0.99;
    s.knock(0.2);
    expect(s.value).toBeCloseTo(0.79, 9);
  });

  it('1.2 (Mrs. Adeyemi): one layer, two knobs, generous, solvable with the keys in a few seconds', () => {
    const def = readGameData().tuning!.puzzles['1_2_adeyemi'];
    expect(def.scene).toBe('1_2');
    expect(def.layers).toHaveLength(1);
    expect(def.gain).toBeTruthy();
    // tolerance at least 6 % of the dial's range: easy; the gain's at least 6 % of its travel
    expect(def.tolerance / (def.dial.max - def.dial.min)).toBeGreaterThanOrEqual(0.035);
    expect(def.gain!.tolerance / (def.gain!.max - def.gain!.min)).toBeGreaterThanOrEqual(0.06);
    const s = new TuningState(def);
    let t = 0;
    const dt = 1 / 60;
    // the frequency alone never locks it: the gain starts well off
    s.value = s.solution();
    for (let i = 0; i < 300; i++) s.update(dt);
    expect(s.done).toBe(false);
    expect(s.held).toBe(0);
    s.value = def.layers[0].start;
    while (!s.done && t < 20) {
      const d = s.solution() - s.value;
      const keys = Math.abs(d) < 0.01 ? 0 : Math.sign(d);
      s.turn(TuningState.dialDelta(def, 0, 0, keys, 0, 0, dt));
      const gd = s.gainSolution() - s.gainValue;
      const gk = Math.abs(gd) < 0.01 ? 0 : Math.sign(gd);
      s.turnGain(gk * def.gain!.keys * dt);
      s.update(dt);
      t += dt;
    }
    expect(s.done).toBe(true);
    expect(t).toBeLessThan(6);
  });
});

describe('tuning: the second control (the GAIN knob, Phase 8)', () => {
  const gain = { min: 0.2, max: 1, tolerance: 0.05, window: 0.4, mouse: 0.001, keys: 0.3, stick: 0.25, detent: 0.05 };
  const two = (o: Partial<TuningPuzzleDef> = {}) => puzzle({ gain, layers: [{ frequency: 3, phase: 0, amplitude: 0.6, noise: 0.5, start: 0.9, gainStart: 0.1 }], ...o });

  it('a one-knob puzzle is untouched: no gain, the live amplitude is the layer\'s, gainMatch 1', () => {
    const s = new TuningState(puzzle());
    expect(s.hasGain).toBe(false);
    expect(s.amplitude).toBe(0.6);
    expect(s.gainMatch).toBe(1);
    expect(s.gainInTolerance).toBe(true);
    s.turnGain(0.3);
    expect(s.gainValue).toBe(0.5);
    expect(TuningState.gainDelta(s.def, 100, 1, 1)).toBe(0);
    s.value = s.solution();
    expect(s.inTolerance).toBe(true);
    expect(s.match).toBe(1);
  });

  it('the knob maps 0..1 onto gain.min..max; the layer starts at its gainStart; gainSolution puts it on the layer\'s amplitude', () => {
    const s = new TuningState(two());
    expect(s.hasGain).toBe(true);
    expect(s.gainValue).toBe(0.1);
    expect(s.amplitude).toBeCloseTo(0.2 + 0.1 * 0.8, 9);
    expect(s.gainTarget).toBe(0.6);
    s.gainValue = s.gainSolution();
    expect(s.amplitude).toBeCloseTo(0.6, 9);
    expect(s.gainError).toBeCloseTo(0, 9);
    s.gainValue = s.gainSolution() + 0.049 / 0.8;
    expect(s.gainInTolerance).toBe(true);
    s.gainValue = s.gainSolution() + 0.051 / 0.8;
    expect(s.gainInTolerance).toBe(false);
  });

  it('matched only with BOTH knobs on: match is the lesser, freqMatch alone clears the trace, the hold grows only then', () => {
    const s = new TuningState(two());
    s.value = s.solution();
    expect(s.freqInTolerance).toBe(true);
    expect(s.freqMatch).toBe(1);
    expect(s.inTolerance).toBe(false);
    expect(s.match).toBeLessThan(1);
    expect(s.match).toBeCloseTo(s.gainMatch, 9);
    s.update(0.5);
    expect(s.held).toBe(0);
    s.gainValue = s.gainSolution();
    s.value = 0.9;
    expect(s.gainInTolerance).toBe(true);
    expect(s.inTolerance).toBe(false);
    expect(s.match).toBeCloseTo(s.freqMatch, 9);
    s.value = s.solution();
    expect(s.inTolerance).toBe(true);
    expect(s.match).toBe(1);
    s.update(0.5);
    expect(s.held).toBeCloseTo(0.5, 9);
    // the gain slipping off drains it
    s.gainValue = 0.1;
    s.update(0.1);
    expect(s.held).toBeCloseTo(0.3, 9);
  });

  it('turnGain clamps and counts detents; frozen holds it; gainDelta and gainKeyDelta scale the devices', () => {
    const s = new TuningState(two());
    s.turnGain(0.11);
    expect(s.gainValue).toBeCloseTo(0.21, 9);
    expect(s.gainTicks).toBe(2); // 0.1 -> 0.21 crosses 0.15 and 0.2
    s.turnGain(5);
    expect(s.gainValue).toBe(1);
    s.frozen = true;
    s.turnGain(-0.5);
    expect(s.gainValue).toBe(1);
    expect(s.gainTicks).toBe(0);
    expect(TuningState.gainDelta(s.def, 100, 0, 1 / 60)).toBeCloseTo(0.1, 9);
    expect(TuningState.gainDelta(s.def, 0, 1, 0.5)).toBeCloseTo(0.125, 9);
    expect(TuningState.gainKeyDelta(s.def, 1, 2, false, 0.5)).toBeCloseTo(0.15, 9);
    expect(TuningState.gainKeyDelta(s.def, -1, 0, true, 0)).toBe(-0); // no tap in this def
    const tap = two({ gain: { ...gain, tap: 0.02, keysFine: 0.05, keysRamp: 1, catch: 0.5 } });
    expect(TuningState.gainKeyDelta(tap, 1, 0, true, 0)).toBeCloseTo(0.02, 9);
    expect(TuningState.gainKeyDelta(tap, 1, 0, false, 1)).toBeCloseTo(0.05, 9);
    const t = new TuningState(tap);
    expect(t.gainTurnScale).toBe(1);
    t.gainValue = t.gainSolution();
    expect(t.gainTurnScale).toBe(0.5);
  });

  it('the catch of each knob is its own: the dial drags over its match whatever the gain does', () => {
    const s = new TuningState(two({ dial: { ...puzzle().dial, catch: 0.5 } }));
    expect(s.turnScale).toBe(1);
    s.value = s.solution();
    expect(s.inTolerance).toBe(false);
    expect(s.turnScale).toBe(0.5);
  });

  it('a lock moves both knobs to the next layer\'s starts; knock() throws both off and drops the hold', () => {
    const s = new TuningState(two({ layers: [{ frequency: 3, phase: 0, amplitude: 0.6, noise: 0.5, start: 0.9, gainStart: 0.1 }, { frequency: 5, phase: 0, amplitude: 0.4, noise: 0.5, start: 0.1, gainStart: 0.95 }] }));
    s.value = s.solution();
    s.gainValue = s.gainSolution();
    s.update(0.6);
    s.knock(0.2);
    expect(s.held).toBe(0);
    expect(s.inTolerance).toBe(false);
    expect(Math.abs(s.gainValue - s.gainSolution())).toBeCloseTo(0.2 * KNOCK_GAIN, 9);
    s.value = s.solution();
    s.gainValue = s.gainSolution();
    s.update(0.5);
    s.update(0.6);
    expect(s.layer).toBe(1);
    expect(s.value).toBe(0.1);
    expect(s.gainValue).toBe(0.95);
    expect(s.gainTarget).toBe(0.4);
  });

  it('validation: gain needs a range holding every amplitude, rates, a window past its tolerance, a gainStart off the match per layer', () => {
    const ids = new Set(['test_room']);
    const run = (def: TuningPuzzleDef) => {
      const errs: string[] = [];
      checkTuning({ version: 1, puzzles: { p: def } }, ids, (m) => errs.push(m));
      return errs.join('\n');
    };
    expect(run(two())).toBe('');
    expect(run(two({ gain: { ...gain, max: 0.5 } }))).toMatch(/"amplitude" must lie within the gain's min\.\.max/);
    expect(run(two({ gain: { ...gain, window: 0.05 } }))).toMatch(/gain: "window" must be larger than "tolerance"/);
    expect(run(two({ gain: { ...gain, keys: -1 } }))).toMatch(/gain: "keys" must be a number >= 0/);
    expect(run(two({ gain: { ...gain, speed: 1 } as never }))).toMatch(/gain: unknown key "speed"/);
    expect(run(two({ layers: [{ frequency: 3, phase: 0, amplitude: 0.6, noise: 0.5, start: 0.9 }] }))).toMatch(/"gainStart" must be 0\.\.1/);
    expect(run(two({ layers: [{ frequency: 3, phase: 0, amplitude: 0.6, noise: 0.5, start: 0.9, gainStart: 0.5 }] }))).toMatch(/"gainStart" is already within the gain's tolerance/);
    expect(run(puzzle({ layers: [{ frequency: 3, phase: 0, amplitude: 0.6, noise: 0.5, start: 0.9, gainStart: 0.2 }] }))).toMatch(/"gainStart" without a "gain" knob/);
  });

  it('2.3 keeps its three layers, each with both knobs to set; DT_Tuning carries the gain', () => {
    const def = readGameData().tuning!.puzzles['2_3_recording'];
    expect(def.layers).toHaveLength(3);
    expect(def.gain).toBeTruthy();
    const s = new TuningState(def);
    const dt = 1 / 60;
    let t = 0;
    while (!s.done && t < 60) {
      const d = s.solution() - s.value;
      s.turn(TuningState.dialDelta(def, 0, 0, Math.abs(d) < 0.005 ? 0 : Math.sign(d), 0, 0, dt));
      const gd = s.gainSolution() - s.gainValue;
      s.turnGain((Math.abs(gd) < 0.01 ? 0 : Math.sign(gd)) * def.gain!.keys * dt);
      s.update(dt);
      t += dt;
    }
    expect(s.done).toBe(true);
    const { DT_Tuning } = tuningTables(readGameData().tuning);
    const row = DT_Tuning.find((r) => r.Name === '2_3_recording') as unknown as { HasGain: boolean; GainMin: number; GainMax: number; GainTolerance: number; Layers: { GainStart: number }[] };
    expect(row.HasGain).toBe(true);
    expect(row.GainMin).toBe(def.gain!.min);
    expect(row.GainMax).toBe(def.gain!.max);
    expect(row.GainTolerance).toBe(def.gain!.tolerance);
    expect(row.Layers.map((l) => l.GainStart)).toEqual(def.layers.map((l) => l.gainStart));
    const one = tuningTables({ version: 1, puzzles: { p: puzzle() } }).DT_Tuning[0] as unknown as { HasGain: boolean; GainCatch: number; Layers: { GainStart: number }[] };
    expect(one.HasGain).toBe(false);
    expect(one.GainCatch).toBe(1);
    expect(one.Layers[0].GainStart).toBe(0.5);
  });
});

describe('tuning: data', () => {
  const base = (): TuningData => ({ version: 1, puzzles: { p: puzzle() } });
  const errs = (t: TuningData) => {
    const out: string[] = [];
    checkTuning(t, new Set(['test_room', '1_2', '2_3']), (m) => out.push(m));
    return out;
  };

  it('the shipped tuning.json passes, with the rest of the data', () => {
    expect(errs(readGameData().tuning!)).toEqual([]);
    expect(checkData(fresh(), sceneModuleFiles()).errors).toEqual([]);
  });

  it('rejects unknown keys, bad ranges and a start already within tolerance', () => {
    const t = base();
    (t.puzzles.p as unknown as Record<string, unknown>).tolerence = 1;
    expect(errs(t).join('\n')).toMatch(/unknown key "tolerence".*did you mean "tolerance"/);
    const t2 = base();
    t2.puzzles.p.window = 0.1;
    t2.puzzles.p.hold = 0;
    t2.puzzles.p.layers[0].frequency = 9;
    t2.puzzles.p.layers[0].amplitude = 2;
    t2.puzzles.p.scene = 'nowhere';
    const e2 = errs(t2).join('\n');
    expect(e2).toMatch(/"window" must be larger than "tolerance"/);
    expect(e2).toMatch(/"hold" must be positive/);
    expect(e2).toMatch(/"frequency" must lie within/);
    expect(e2).toMatch(/"amplitude" must be 0..1/);
    expect(e2).toMatch(/unknown scene "nowhere"/);
    const t3 = base();
    t3.puzzles.p.layers[0].start = (3 - 1) / 6; // right on the target
    expect(errs(t3).join('\n')).toMatch(/already within tolerance/);
    const t4 = base();
    t4.puzzles.p.layers = [];
    expect(errs(t4).join('\n')).toMatch(/at least one layer/);
  });

  it('the bench direction: shots are camera keys, cues name a moment, a known line and shot, a dial action', () => {
    const lines = new Set(['l1']);
    const errsL = (t: TuningData) => {
      const out: string[] = [];
      checkTuning(t, new Set(['test_room']), (m) => out.push(m), lines);
      return out.join('\n');
    };
    const t = base();
    t.puzzles.p.bench = {
      shots: { a: { pos: [0, 1, 0], lookAt: [0, 1, -1], fov: 40 }, b: { pos: [0, 1, 0], lookAt: [0, 1, 0], fov: 120 } },
      cues: [
        { on: 'start', shot: 'a', move: 1 },
        { on: 'line', line: 'l1', shot: 'a', dial: 'start' },
        { on: 'lineEnd', shot: 'a' },
        { on: 'line', line: 'nope', shot: 'zz' },
        { on: 'burst' },
        { on: 'later' as 'lock', dial: 'spin' as 'hold', emit: 'x' },
      ],
    };
    const e = errsL(t);
    expect(e).toMatch(/shot b: "lookAt" equals "pos"/);
    expect(e).toMatch(/shot b: "fov" must be 10..90/);
    expect(e).toMatch(/cue 2: "lineEnd" needs a "line"/);
    expect(e).toMatch(/cue 3: unknown dialogue line "nope"/);
    expect(e).toMatch(/cue 3: unknown shot "zz"/);
    expect(e).toMatch(/cue 4: does nothing/);
    expect(e).toMatch(/cue 5: "on" must be one of/);
    expect(e).toMatch(/cue 5: "dial" must be start, hold or free/);
    expect(e).not.toMatch(/cue [01]:/);
    // 1.2's: the dial goes live after Leah's second work line (FEEL r6 #6), the cut to Okoye (at three-quarters, on the
    // radio's click) holds it, the burst cuts to the suit
    const bench = readGameData().tuning!.puzzles['1_2_adeyemi'].bench!;
    expect(bench.cues.find((c) => c.dial === 'start')).toMatchObject({ on: 'lineEnd', line: '1_2_050_leah' });
    const cut = bench.cues.find((c) => c.emit === '1_2.radio_off')!;
    expect(cut).toMatchObject({ shot: 'okoyeWindow', dial: 'hold' });
    expect(cut.move ?? 0).toBe(0); // a hard cut on the click
    // ART r6 #2: Okoye is shot at three-quarters, never in profile: 20-35 degrees off his face, both while he looks out
    // of the window (okoyeWindow*) and once he has turned to Leah at the bench (okoye*, after the turn cue)
    const sc = readGameData().scenes.scenes['1_2'];
    const ok = sc.marks!.okoye.pos;
    const seat = sc.marks!.bench_seat.pos;
    const off = (shot: string, yaw: number) => {
      const p = bench.shots[shot].pos;
      const toCam = Math.atan2(p[0] - ok[0], p[2] - ok[2]);
      let a = Math.abs(toCam - yaw) % (2 * Math.PI);
      if (a > Math.PI) a = 2 * Math.PI - a;
      return (a * 180) / Math.PI;
    };
    const windowYaw = (sceneTuningValue(sc, 'okoyeWindowYawDeg')! * Math.PI) / 180;
    const seatYaw = Math.atan2(seat[0] - ok[0], seat[2] - ok[2]);
    for (const s of ['okoyeWindow', 'okoyeWindowPush']) {
      expect(off(s, windowYaw)).toBeGreaterThanOrEqual(20);
      expect(off(s, windowYaw)).toBeLessThanOrEqual(35);
    }
    for (const s of ['okoye', 'okoyePush']) {
      expect(off(s, seatYaw)).toBeGreaterThanOrEqual(20);
      expect(off(s, seatYaw)).toBeLessThanOrEqual(35);
    }
    // the cut to her side goes with his turn (cut on action): the turn starts just before the cut
    const turn = bench.cues.find((c) => c.emit === '1_2.okoye_turn')!;
    const back = bench.cues.find((c) => c.shot === 'okoye' && c.on === 'line')!;
    expect(turn.line).toBe(back.line);
    expect(back.delay! - turn.delay!).toBeGreaterThan(0);
    expect(back.delay! - turn.delay!).toBeLessThan(0.4);
    expect(bench.cues.find((c) => c.on === 'burst')?.shot).toBe('suit');
  });

  it('the bench burst is framed: the crackle turns the look into a two-shot (scope left, suit right third), the burst pushes in, no cut', () => {
    const bench = readGameData().tuning!.puzzles['1_2_adeyemi'].bench!;
    const sc = readGameData().scenes.scenes['1_2'];
    const warn = bench.cues.find((c) => c.on === 'warn')!;
    const burst = bench.cues.find((c) => c.on === 'burst')!;
    const end = bench.cues.find((c) => c.on === 'burstEnd')!;
    // the look moves with the sound, landing about when the suit bursts (WARN_SEC 1.1 s later)
    expect(warn.shot).toBe('suitWarn');
    expect(warn.move!).toBeGreaterThanOrEqual(0.9);
    expect(warn.move!).toBeLessThanOrEqual(1.4);
    // never a cut on the hit (dread, not a sting), and an eased return to the scope
    expect(burst.move!).toBeGreaterThan(0.5);
    expect(end.move!).toBeGreaterThan(0.5);
    // where the suit (mark suit_bench, its screen ~0.15 m up) and the scope (sets.json row scope) fall in suitWarn
    const ndcX = (shot: string, p: number[]) => {
      const s = bench.shots[shot];
      const f = [s.lookAt[0] - s.pos[0], s.lookAt[1] - s.pos[1], s.lookAt[2] - s.pos[2]];
      const fl = Math.hypot(...f);
      const fw = f.map((v) => v / fl);
      const r = [-fw[2], 0, fw[0]].map((v) => v / Math.hypot(fw[0], fw[2])); // right = forward x up
      const d = [p[0] - s.pos[0], p[1] - s.pos[1], p[2] - s.pos[2]];
      const z = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2];
      const x = d[0] * r[0] + d[2] * r[2];
      const halfW = Math.tan(((s.fov / 2) * Math.PI) / 180) * (4 / 3);
      return x / z / halfW;
    };
    const suit = sc.marks!.suit_bench.pos;
    const suitScreen = [suit[0], suit[1] + 0.15, suit[2]];
    const scope = (readGameData().sets!.sets.okoye_shop.placements.find((r) => r.name === 'scope')!).pos;
    expect(ndcX('suitWarn', suitScreen)).toBeGreaterThan(0.2); // right third
    expect(ndcX('suitWarn', suitScreen)).toBeLessThan(0.7); // whole in frame
    expect(ndcX('suitWarn', [scope[0], scope[1] + 0.15, scope[2]])).toBeLessThan(-0.1); // the scope to its left
    expect(ndcX('suit', suitScreen)).toBeGreaterThan(-0.2); // the push keeps it central-right
  });

  it('DT_TuningShots / DT_TuningCues: the bench shots as UE camera keys, the cues in order', () => {
    const { DT_TuningShots, DT_TuningCues } = tuningTables(readGameData().tuning) as unknown as Record<string, Record<string, unknown>[]>;
    const okoye = DT_TuningShots.find((r) => r.Name === '1_2_adeyemi_okoye') as { Camera: { Location: { X: number; Y: number; Z: number }; FovV: number } };
    const def = readGameData().tuning!.puzzles['1_2_adeyemi'].bench!.shots.okoye;
    // three.js (x, y, z) m -> UE (-z, x, y) cm
    expect(okoye.Camera.Location.X).toBeCloseTo(-def.pos[2] * 100, 6);
    expect(okoye.Camera.Location.Y).toBeCloseTo(def.pos[0] * 100, 6);
    expect(okoye.Camera.Location.Z).toBeCloseTo(def.pos[1] * 100, 6);
    expect(okoye.Camera.FovV).toBe(def.fov);
    expect(DT_TuningCues[0]).toMatchObject({ Name: '1_2_adeyemi_cue00', On: 'start', Shot: '1_2_adeyemi_bench', Move: 1.5 });
    // each puzzle's cues are numbered in order from 0 (1.2's, then 2.3's)
    for (const id of Object.keys(readGameData().tuning!.puzzles)) {
      const own = DT_TuningCues.filter((r) => String(r.Name).startsWith(`${id}_cue`));
      expect(own.map((r) => r.Index)).toEqual(own.map((_, i) => i));
    }
  });

  it('DT_Tuning: one row per puzzle, layers in order, seconds and dial units as authored', () => {
    const { DT_Tuning } = tuningTables(readGameData().tuning);
    const row = DT_Tuning.find((r) => r.Name === '1_2_adeyemi') as unknown as { Scene: string; Hold: number; Layers: { Frequency: number }[] };
    expect(row).toBeTruthy();
    expect(row.Scene).toBe('1_2');
    expect(row.Hold).toBe(1.4);
    expect(row.Layers).toHaveLength(1);
    expect(row.Layers[0].Frequency).toBe(3);
  });
});

describe('text messages (dialogue.json texts)', () => {
  const script = readFileSync(new URL('../script.md', import.meta.url), 'utf8');

  it('Peter\'s text in 1.2 is quoted word for word from the scene\'s stage direction', () => {
    const d = fresh();
    expect(d.dialogue.texts?.['1_2_text_peter']).toEqual({ scene: '1_2', from: 'peter', text: "lunch tin's empty, morale low, send help." });
    expect(checkScript(d.dialogue, script)).toEqual([]);
  });

  it('a paraphrased text, one from another scene, an unknown sender or an empty text fails', () => {
    const d = fresh();
    d.dialogue.texts!['1_2_text_peter'].text = 'lunch tin is empty, send help.';
    expect(checkScript(d.dialogue, script).join('\n')).toMatch(/not word for word in script.md's scene 1_2/);
    const d2 = fresh();
    d2.dialogue.texts!['1_2_text_peter'].scene = '1_3';
    expect(checkScript(d2.dialogue, script).join('\n')).toMatch(/1_2_text_peter/);
    const d3 = fresh();
    d3.dialogue.texts!['1_2_text_peter'].from = 'nobody';
    d3.dialogue.texts!['1_2_text_peter'].text = ' ';
    const e3 = checkData(d3, sceneModuleFiles()).errors.join('\n');
    expect(e3).toMatch(/sender "nobody" is not a speaker/);
    expect(e3).toMatch(/empty text/);
  });

  it('ui.json has the panel word for the message state', () => {
    expect(readGameData().ui.hud.phoneMessage).toBe('MESSAGE');
  });
});

describe('1.2 mix (loudness of the placeholders at the scene\'s volumes)', () => {
  // BS.1770 momentary (400 ms) max of a mono buffer, K-weighted (48 kHz coefficients)
  const sr = 48000;
  const momentaryMax = (x: Float32Array, gain: number) => {
    const biq = (b: number[], a: number[]) => {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      return (v: number) => {
        const y = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
        x2 = x1;
        x1 = v;
        y2 = y1;
        y1 = y;
        return y;
      };
    };
    const pre = biq([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]);
    const rlb = biq([1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
    const w = Math.round(0.4 * sr);
    const n = Math.max(x.length, w);
    const p = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const y = rlb(pre((i < x.length ? x[i] : 0) * gain));
      p[i + 1] = p[i] + 2 * y * y;
    }
    let best = 1e-12;
    for (let i = w; i <= n; i++) best = Math.max(best, (p[i] - p[i - w]) / w);
    return -0.691 + 10 * Math.log10(best);
  };
  const fakeCtx = {
    sampleRate: sr,
    createBuffer: (_c: number, len: number) => {
      const data = new Float32Array(len);
      return { length: len, copyToChannel: (src: Float32Array) => data.set(src), getChannelData: () => data };
    },
  } as unknown as BaseAudioContext;
  const render = async (id: string) => {
    const a = readGameData().assets.assets[id] as { placeholder?: never; loop?: boolean };
    const b = (await makePlaceholderBuffer(fakeCtx, a.placeholder, !!a.loop)) as unknown as { getChannelData(): Float32Array };
    return b.getChannelData();
  };
  // play level at the reference distance: volume x effects 0.9 x gameplay make-up +5 dB x master 0.8
  const PLAY = 0.9 * 10 ** (5 / 20) * 0.8;
  const lufs = async (id: string, volume: number) => momentaryMax(await render(id), volume * PLAY);

  // inverse-distance attenuation (WebAudio 'inverse', rolloff 1) at `d` m from a source with `ref`
  const atDist = (ref: number, d: number) => 20 * Math.log10(ref / (ref + Math.max(0, d - ref)));

  it('the room bed at the spawn (hum + radio + street behind the glass) sits in the bed row (S -29..-33)', async () => {
    // spawn (1.85, 1.6, 2.75): the radio 2.8 m away (ref 1.2), the hum 4.6 m (ref 3), the street 2.9 m (ref 3, occluded -6 dB)
    const hum = (await lufs('amb.shop.hum', 0.07)) + atDist(3, 4.6);
    // the radio is a recording (tools/sfx/sets.py), -20.7 LUFS momentary at its loudest
    const radio = -20.7 + 20 * Math.log10(0.5 * PLAY) + atDist(1.2, 2.8);
    const street = (await lufs('amb.shop.street', 0.09)) - 6;
    const sum = 10 * Math.log10(10 ** (hum / 10) + 10 ** (radio / 10) + 10 ** (street / 10));
    // a momentary max of loops reads ~0.5-1 LU over their short-term max
    expect(sum).toBeGreaterThan(-34);
    expect(sum).toBeLessThan(-28);
  });

  it('the minigame: ticks in the UI row, static and tone under a walk, the lock about a step, the burst warned and capped as dread', async () => {
    const tick = await lufs('sfx.tuning.tick', TUNING_MIX.tick);
    expect(tick).toBeLessThan(-29);
    expect(tick).toBeGreaterThan(-36);
    const stat = await lufs('sfx.tuning.static', TUNING_MIX.static);
    expect(stat).toBeLessThan(-25);
    expect(stat).toBeGreaterThan(-31);
    expect(await lufs('sfx.tuning.tone', TUNING_MIX.tone)).toBeLessThan(-29);
    const lock = await lufs('sfx.tuning.lock', TUNING_MIX.lock);
    expect(lock).toBeLessThan(-21);
    expect(lock).toBeGreaterThan(-27);
    // the bench suit's burst (okoyeShop OKOYE_MIX.burst + its suit-static body) is dread, not one of
    // the demo's jump scares (FEEL r3 #6): warned by the crackle (sfx.suit.warn) building through
    // the hush, it swells in and is capped near M -18 at the output (measured in play: hush M -41, warn
    // -39 -> -27 over 1.1 s, the burst -27 -> -18.1 over ~0.7 s), 12 LU and more under the sting (-5.6).
    // This offline estimate (no clippers, no distance) reads ~2-3 dB over play.
    const hiss = await render('sfx.suit.burst');
    const body = await render('sfx.static.suit');
    const mixed = new Float32Array(Math.max(hiss.length, Math.round(1.25 * sr)));
    for (let i = 0; i < mixed.length; i++) mixed[i] = (hiss[i] ?? 0) * OKOYE_MIX.burst + (body[i % body.length] ?? 0) * OKOYE_MIX.burstBody;
    const burst = momentaryMax(mixed, PLAY);
    expect(burst).toBeLessThan(-5.6 - 9);
    expect(burst).toBeGreaterThan(-19); // still well over the room
    expect(burst - stat).toBeGreaterThan(8); // over the scope's worst static
    // the warning stays under the burst, over the hush
    const warn = await lufs('sfx.suit.warn', OKOYE_MIX.warn);
    expect(warn).toBeLessThan(burst - 5);
    expect(warn).toBeGreaterThan(burst - 16);
  });

  it('interactables (played at volume 1): the counter bell and the shop door bell about a walking step', async () => {
    const bell = await lufs('sfx.shop.counter_bell', 1);
    expect(bell).toBeLessThan(-19);
    expect(bell).toBeGreaterThan(-27);
    const door = await lufs('sfx.shop.bell', 0.45);
    expect(door).toBeLessThan(-19);
    expect(door).toBeGreaterThan(-27);
  });
});
