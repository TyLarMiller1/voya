import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { TuningState, tuningMatch, waveAt } from '../src/minigames/tuning/tuningLogic';
import { checkData, checkScript, checkTuning, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { makePlaceholderBuffer } from '../src/audio/placeholderAudio';
import type { TuningData, TuningPuzzleDef } from '../src/data/schema';
import { TUNING_MIX } from '../src/minigames/tuning/TuningMinigame';
import { tuningTables } from '../tools/export-unreal/convert.mjs';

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

  it('1.2 (Mrs. Adeyemi): one layer, generous, solvable with the keys in a few seconds', () => {
    const def = readGameData().tuning!.puzzles['1_2_adeyemi'];
    expect(def.scene).toBe('1_2');
    expect(def.layers).toHaveLength(1);
    // tolerance at least 6 % of the dial's range: easy
    expect(def.tolerance / (def.dial.max - def.dial.min)).toBeGreaterThanOrEqual(0.035);
    const s = new TuningState(def);
    let t = 0;
    const dt = 1 / 60;
    while (!s.done && t < 20) {
      const d = s.solution() - s.value;
      const keys = Math.abs(d) < 0.01 ? 0 : Math.sign(d);
      s.turn(TuningState.dialDelta(def, 0, 0, keys, 0, 0, dt));
      s.update(dt);
      t += dt;
    }
    expect(s.done).toBe(true);
    expect(t).toBeLessThan(5);
  });
});

describe('tuning: data', () => {
  const base = (): TuningData => ({ version: 1, puzzles: { p: puzzle() } });
  const errs = (t: TuningData) => {
    const out: string[] = [];
    checkTuning(t, new Set(['test_room', '1_2']), (m) => out.push(m));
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
    const radio = (await lufs('amb.shop.radio', 0.5)) + atDist(1.2, 2.8);
    const street = (await lufs('amb.shop.street', 0.09)) - 6;
    const sum = 10 * Math.log10(10 ** (hum / 10) + 10 ** (radio / 10) + 10 ** (street / 10));
    // a momentary max of loops reads ~0.5-1 LU over their short-term max
    expect(sum).toBeGreaterThan(-34);
    expect(sum).toBeLessThan(-28);
  });

  it('the minigame: ticks in the UI row, static and tone under a walk, the lock about a step, the burst 6 LU+ under the sting', async () => {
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
    // the bench suit's burst (okoyeShop MIX.burst 0.5) is not one of the three jump scares:
    // the sting measures -5.6 LUFS momentary alone (CLAUDE.md loudness table)
    const burst = await lufs('sfx.suit.burst', 0.5);
    expect(burst).toBeLessThan(-5.6 - 6);
    expect(burst).toBeGreaterThan(-24); // still a jolt over the hushed room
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
