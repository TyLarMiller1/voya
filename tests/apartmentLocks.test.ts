import { SYNTH_RENDER_TIMEOUT } from './timeouts';
import { describe, expect, it } from 'vitest';
import { maxWindowRms, synthNamed, SYNTH_LEVELS } from '../src/audio/placeholderAudio';

/** 1.1's locks: about a walking step, metal (not a thud), no click at the end. */
const sr = 48000;
const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9));
const peak = (x: Float32Array): number => {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
  return p;
};
/** Energy share (dB) of the band lo..hi Hz in a 4096-sample window from the loudest 100 ms. */
function bandShareDb(x: Float32Array, lo: number, hi: number): number {
  const N = 4096;
  let best = 0;
  let bestE = -1;
  for (let s = 0; s + N <= x.length; s += 512) {
    let e = 0;
    for (let i = 0; i < N; i++) e += x[s + i] * x[s + i];
    if (e > bestE) {
      bestE = e;
      best = s;
    }
  }
  let band = 0;
  let all = 0;
  for (let k = 1; k < N / 2; k++) {
    let re = 0;
    let im = 0;
    const w = (2 * Math.PI * k) / N;
    for (let i = 0; i < N && best + i < x.length; i++) {
      const v = x[best + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
      re += v * Math.cos(w * i);
      im -= v * Math.sin(w * i);
    }
    const p = re * re + im * im;
    const f = (k * sr) / N;
    all += p;
    if (f >= lo && f < hi) band += p;
  }
  return 10 * Math.log10(band / all);
}

describe('1.1 lock synths', { timeout: SYNTH_RENDER_TIMEOUT }, () => {
  it('sit about a walking step: loudest 100 ms at lockRms100, peaks well under the gameplay knee', () => {
    for (const [name, ceil] of [['lockBolt', -8], ['lockUnlock', -8], ['lockChain', -12]] as const) {
      const x = synthNamed(name, sr)!;
      expect(x, name).toBeTruthy();
      // levelled to lockRms100 unless the peak cap wins first (the turn's click is sharp)
      const rms = db(maxWindowRms(x, sr, 0.1));
      expect(rms, name).toBeLessThanOrEqual(db(SYNTH_LEVELS.lockRms100) + 0.1);
      expect(rms, name).toBeGreaterThan(db(SYNTH_LEVELS.lockRms100) - 2.5);
      expect(db(peak(x)), name).toBeLessThanOrEqual(ceil + 0.05);
      expect(x.length / sr, name).toBeLessThanOrEqual(0.7);
      expect(Math.abs(x[x.length - 1]), name).toBeLessThan(peak(x) * 0.05);
    }
  });

  it('sound like metal: most of the energy over 1 kHz, little under 300 Hz', () => {
    for (const name of ['lockBolt', 'lockUnlock', 'lockChain']) {
      const x = synthNamed(name, sr)!;
      expect(bandShareDb(x, 1000, 8000), name).toBeGreaterThan(-3);
      expect(bandShareDb(x, 0, 300), name).toBeLessThan(-8);
    }
  });
});
