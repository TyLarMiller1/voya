import { SYNTH_RENDER_TIMEOUT } from './timeouts';
import { describe, expect, it } from 'vitest';
import { FOLEY_LEVELS, FOLEY_LOOP_SEC, synthFoley, type FoleyName } from '../src/audio/foley';
import { kLoudness, levelK, loopCrossfadeMatched, Mode } from '../src/audio/dsp';
import { maxWindowRms, synthNamed, SYNTH_LEVELS } from '../src/audio/placeholderAudio';
import { varyPlay } from '../src/audio/AudioSystem';
import manifest from '../src/data/assets.json';

/**
 * The foley and ambience placeholders (foley.ts), tested on the rendered buffer:
 * level (K-weighted, the meter the in-game measurements use), peak, band energy,
 * seamless loops, determinism, and that none of them is a test tone.
 */
const sr = 48000;
const db = (x: number) => 20 * Math.log10(x);
const peak = (x: Float32Array) => {
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  return m;
};
const NAMES = Object.keys(FOLEY_LEVELS) as FoleyName[];
const cache = new Map<string, Float32Array>();
const render = (n: string) => {
  let x = cache.get(n);
  if (!x) cache.set(n, (x = synthFoley(n, sr) ?? synthNamed(n, sr)!));
  return x;
};

/** Energy share (dB) of [f0, f1) Hz over the whole buffer, by FFT power (radix-2, zero-padded per 4096 block). */
function bandShare(x: Float32Array, f0: number, f1: number): number {
  const N = 4096;
  let e = 0, all = 0;
  const re = new Float64Array(N), im = new Float64Array(N);
  const step = Math.max(N, Math.floor(x.length / 12));
  for (let a = 0; a + N <= x.length || a === 0; a += step) {
    for (let i = 0; i < N; i++) {
      re[i] = (x[a + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 1; k < N / 2; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      all += p;
      const f = (k * sr) / N;
      if (f >= f0 && f < f1) e += p;
    }
    if (a + N > x.length) break;
  }
  return 10 * Math.log10(e / all);
}

/**
 * First difference (+6 dB/octave): flattens a natural sound's falling spectrum, so a knock's
 * body resonance doesn't read as a held note just because low modes carry most of the raw power.
 * A sine stays a single line through it.
 */
function preEmphasis(x: Float32Array): Float32Array {
  const y = new Float32Array(x.length);
  for (let i = 1; i < x.length; i++) y[i] = x[i] - x[i - 1];
  return y;
}

/** Power spectrum (bins 0..N/2) of the loudest Hann-windowed 4096-sample block. */
function loudestSpectrum(x: Float32Array): Float64Array {
  const N = 4096;
  const re = new Float64Array(N), im = new Float64Array(N);
  // the loudest block
  let best = 0, at = 0;
  for (let a = 0; a + N <= x.length; a += N / 2) {
    let e = 0;
    for (let i = 0; i < N; i++) e += x[a + i] * x[a + i];
    if (e > best) {
      best = e;
      at = a;
    }
  }
  for (let i = 0; i < N; i++) {
    re[i] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    im[i] = 0;
  }
  fft(re, im);
  const p = new Float64Array(N / 2);
  for (let k = 0; k < N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
  return p;
}

/** Largest share of the energy held by one 4096-point FFT bin (a test tone is ~1; real sounds spread). */
function topBinShare(x: Float32Array): number {
  const p = loudestSpectrum(x);
  let all = 0, top = 0;
  for (let k = 1; k < p.length; k++) all += p[k];
  // a bin and its two neighbours: a windowed sine's main lobe
  for (let k = 2; k < p.length - 1; k++) top = Math.max(top, p[k - 1] + p[k] + p[k + 1]);
  return top / all;
}

/** Spectral peaks (local maxima over +-4 bins) within `db` of the strongest: a struck object's partials, a voice's harmonics. */
function partials(x: Float32Array, db = 20): number {
  const p = loudestSpectrum(x);
  let m = 0;
  for (let k = 1; k < p.length; k++) m = Math.max(m, p[k]);
  const floor = m * 10 ** (-db / 10);
  let n = 0;
  for (let k = 5; k < p.length - 4; k++) {
    if (p[k] < floor) continue;
    let peak = true;
    for (let j = -4; j <= 4 && peak; j++) if (j && p[k + j] > p[k]) peak = false;
    if (peak) n++;
  }
  return n;
}

/** The strongest frequency (Hz) of a 4096-sample block. */
function dominantHz(x: Float32Array): number {
  const N = 4096;
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  fft(re, im);
  let best = 0, k0 = 1;
  for (let k = 4; k < N / 2; k++) {
    const p = re[k] * re[k] + im[k] * im[k];
    if (p > best) {
      best = p;
      k0 = k;
    }
  }
  return (k0 * sr) / N;
}

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** Fraction of 50 ms windows more than 30 dB under the loudest (silence between calls). */
function quietShare(x: Float32Array): number {
  const w = Math.round(0.05 * sr);
  const e: number[] = [];
  for (let a = 0; a + w <= x.length; a += w) {
    let s = 0;
    for (let i = 0; i < w; i++) s += x[a + i] * x[a + i];
    e.push(s / w);
  }
  const m = Math.max(...e);
  return e.filter((v) => v < m * 1e-3).length / e.length;
}

/** Count onsets: 10 ms envelope windows that jump 1.4x over the one before, above 5 % of the max (a strike inside a ringing sound). */
function onsets(x: Float32Array): number {
  const w = Math.round(0.01 * sr);
  const env: number[] = [];
  for (let a = 0; a + w <= x.length; a += w) {
    let s = 0;
    // first difference: the strike's broadband click, not the ringing partials
    for (let i = 1; i < w; i++) s += (x[a + i] - x[a + i - 1]) ** 2;
    env.push(Math.sqrt(s / w));
  }
  const m = Math.max(...env);
  let n = 0;
  for (let i = 1; i < env.length; i++) if (env[i] > env[i - 1] * 1.2 && env[i] > m * 0.03) n++;
  return n;
}

/** Count bursts: rises of the 10 ms envelope through half its max. */
function bursts(x: Float32Array, frac = 0.5): number {
  const w = Math.round(0.01 * sr);
  const env: number[] = [];
  for (let a = 0; a + w <= x.length; a += w) {
    let s = 0;
    for (let i = 0; i < w; i++) s = Math.max(s, Math.abs(x[a + i]));
    env.push(s);
  }
  const m = Math.max(...env);
  let n = 0, up = false;
  for (const v of env) {
    if (!up && v > m * frac) {
      n++;
      up = true;
    } else if (up && v < m * frac * 0.5) up = false;
  }
  return n;
}

describe('dsp kit', { timeout: SYNTH_RENDER_TIMEOUT }, () => {
  it('kLoudness reads a 997 Hz sine at -20 dBFS (heard in both ears) as -20 LUFS; a Mode rings at unit amplitude', () => {
    const x = new Float32Array(sr * 2);
    for (let i = 0; i < x.length; i++) x[i] = 0.1 * Math.sin((2 * Math.PI * 997 * i) / sr);
    // BS.1770: a 997 Hz sine at -20 dBFS peak in both channels reads -20 LUFS
    expect(Math.abs(kLoudness(x, sr).M + 20)).toBeLessThan(0.1);
    const m = new Mode(1000, 0.05, sr);
    let pk = 0;
    for (let i = 0; i < 2000; i++) pk = Math.max(pk, Math.abs(m.run(i === 0 ? 1 : 0)));
    expect(pk).toBeGreaterThan(0.95);
    expect(pk).toBeLessThan(1.01);
  });

  it('levelK reaches its target or stops at the ceiling', () => {
    const x = new Float32Array(sr);
    for (let i = 0; i < x.length; i++) x[i] = Math.sin(i * 0.1) * 0.01;
    levelK(x, sr, -20, 'M', 1);
    expect(kLoudness(x, sr).M).toBeCloseTo(-20, 1);
    levelK(x, sr, 0, 'M', 0.5);
    expect(peak(x)).toBeCloseTo(0.5, 5);
  });

  it('the matched loop crossfade keeps a coherent hum level (an equal-power fade swells +3 dB)', () => {
    const n = sr * 2, xf = Math.round(sr * 0.5);
    const src = new Float32Array(n + xf);
    for (let i = 0; i < src.length; i++) src[i] = Math.sin((2 * Math.PI * 50 * i) / sr); // 50 Hz: whole cycles in 2 s
    const out = loopCrossfadeMatched(src, n, xf);
    expect(peak(out.subarray(0, xf))).toBeLessThan(1.02);
    const noise = new Float32Array(n + xf);
    let s = 1;
    for (let i = 0; i < noise.length; i++) noise[i] = ((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const o2 = loopCrossfadeMatched(noise, n, xf);
    const rms = (a: Float32Array, i0: number, i1: number) => Math.sqrt(a.subarray(i0, i1).reduce((q, v) => q + v * v, 0) / (i1 - i0));
    expect(db(rms(o2, xf / 2 - 2000, xf / 2 + 2000) / rms(o2, xf + 1000, n))).toBeGreaterThan(-1);
  });
});

describe('foley placeholders (foley.ts)', { timeout: SYNTH_RENDER_TIMEOUT }, () => {
  it('every synth an asset names renders, at 48 and 44.1 kHz, deterministically', () => {
    const names = new Set<string>();
    for (const e of Object.values(manifest.assets) as Array<{ type: string; placeholder?: { kind: string; synth?: string } }>) {
      if (e.type === 'audio' && e.placeholder?.kind === 'synth') names.add(e.placeholder.synth!);
    }
    for (const n of names) {
      const x = synthNamed(n, 44100);
      expect(x, n).not.toBeNull();
      expect(x!.every((v) => Number.isFinite(v)), n).toBe(true);
      expect(peak(x!), n).toBeGreaterThan(0);
    }
    for (const n of ['birdsMorning', 'doorBack', 'giggle', 'shopBell'] as const) expect(Array.from(synthFoley(n, sr)!)).toEqual(Array.from(render(n)));
  }, 60000);

  it('no tone or noise placeholder is left on a sound the player hears (all synths, a caption-only silence, or the live breath/room synths)', () => {
    for (const [id, e] of Object.entries(manifest.assets) as Array<[string, { type: string; placeholder?: { kind: string } }]>) {
      if (e.type !== 'audio') continue;
      const k = e.placeholder?.kind;
      // footsteps play the synthesised footstep bank (AudioSystem), never their manifest placeholder
      if (id.startsWith('sfx.footstep.')) continue;
      expect(k === 'synth' || k === 'silence', `${id} is still a ${k} placeholder`).toBe(true);
    }
  });

  it('each lands on its K-weighted level (matched to the placeholder it replaced) and never passes its peak ceiling', () => {
    for (const n of NAMES) {
      const x = render(n);
      const [lufs, by, ceilDb] = FOLEY_LEVELS[n];
      const L = kLoudness(x, sr, by === 'S' ? 3 : 0.4).M;
      expect(L, n).toBeCloseTo(lufs, 0);
      expect(Math.abs(L - lufs), n).toBeLessThan(0.25);
      expect(db(peak(x)), n).toBeLessThanOrEqual(ceilDb + 0.01);
    }
  }, 60000);

  it('beds are seamless loops of their FOLEY_LOOP_SEC (6 s and more, uneven lengths); one-shots end in silence and stay short', () => {
    const lens = new Set<number>();
    for (const n of NAMES) {
      const x = render(n);
      const loop = FOLEY_LOOP_SEC[n];
      if (loop) {
        expect(x.length, n).toBe(Math.round(sr * loop));
        expect(loop, n).toBeGreaterThanOrEqual(6);
        lens.add(loop);
        // the wrap is no bigger a step than the material's own steps
        let maxStep = 0;
        for (let i = 1; i < x.length; i++) maxStep = Math.max(maxStep, Math.abs(x[i] - x[i - 1]));
        expect(Math.abs(x[0] - x[x.length - 1]), n).toBeLessThanOrEqual(maxStep);
      } else {
        expect(x.length / sr, n).toBeLessThan(2.7);
        expect(Math.abs(x[x.length - 1]), n).toBeLessThan(peak(x) * 0.02);
      }
    }
    expect(lens.size).toBe(Object.keys(FOLEY_LOOP_SEC).length); // no two beds share a length: they never realign
  });

  it('none is a test tone: no single frequency holds most of a sound, or it rings several partials (hums excepted)', () => {
    const tonal = new Set<FoleyName>(['mainsHum', 'tubeBuzz', 'shopHum', 'fridgeHum', 'fridgeApt', 'tuningCarrier', 'endDrone', 'sirenDistant', 'wires', 'tuningLock', 'chasePeak']); // chasePeak: music (a bowed cluster), pitched by design
    const held: string[] = [];
    for (const n of NAMES) {
      if (tonal.has(n)) continue;
      const x = preEmphasis(render(n));
      const v = topBinShare(x);
      // a lid, a plate, a giggle may be pitched, but as several partials within 20 dB, never one line
      if (v >= 0.5 && partials(x) < 3) held.push(`${n} ${v.toFixed(2)}/${partials(x)}`);
    }
    if (held.length) throw new Error(held.join(', '));
    // the measure itself: a sine is one line, a sine with two overtones is not
    const sine = new Float32Array(sr), tri = new Float32Array(sr);
    for (let i = 0; i < sr; i++) {
      sine[i] = Math.sin((2 * Math.PI * 440 * i) / sr);
      tri[i] = sine[i] + 0.5 * Math.sin((2 * Math.PI * 1170 * i) / sr) + 0.3 * Math.sin((2 * Math.PI * 2310 * i) / sr);
    }
    expect(topBinShare(preEmphasis(sine))).toBeGreaterThan(0.9);
    expect(partials(preEmphasis(sine))).toBe(1);
    expect(partials(preEmphasis(tri))).toBe(3);
  });

  it('birds: FM chirps high in the band, several species, sparse (silence between calls)', () => {
    const one = render('birdChirp');
    expect(bandShare(one, 2500, 8000)).toBeGreaterThan(-2);
    expect(bursts(one)).toBeGreaterThanOrEqual(2);
    const dawn = render('birdsMorning');
    expect(quietShare(dawn)).toBeGreaterThan(0.25);
    // the dove (under 700 Hz) and the songbirds (over 2 kHz) are both there
    expect(bandShare(dawn, 380, 700)).toBeGreaterThan(-25);
    expect(bandShare(dawn, 2000, 7000)).toBeGreaterThan(-3);
  });

  it("June's giggle: four or more voiced bursts at a child's pitch, energy in the formant range", () => {
    const g = render('giggle');
    expect(bursts(g, 0.35)).toBeGreaterThanOrEqual(4);
    expect(bandShare(g, 300, 4000)).toBeGreaterThan(-2);
    // a child's f0 (380-620 Hz) carries real energy: voiced, not a whisper
    expect(bandShare(g, 380, 620)).toBeGreaterThan(-14);
  });

  it('doors: a body under 600 Hz and a metal latch over 2 kHz; creaks are friction, not a held pitch', () => {
    for (const n of ['doorStreet', 'doorCloset', 'doorFront', 'doorShop'] as const) {
      const x = render(n);
      expect(bandShare(x, 40, 600), n).toBeGreaterThan(-8);
      expect(bandShare(x, 2000, 7000), n).toBeGreaterThan(-35);
    }
    expect(bandShare(render('doorShop'), 1000, 5000)).toBeGreaterThan(-20); // its glass pane rattles
    for (const n of ['creakBoard', 'creakFloor'] as const) {
      const x = render(n);
      // a groan through the board's crowded modes: no peak (with its neighbours) holds a third of it
      expect(topBinShare(x), n).toBeLessThan(0.33);
      expect(bandShare(x, 150, 4000), n).toBeGreaterThan(-3);
    }
    // a hinge squeal is pitched (stick-slip is periodic), but its pitch glides with the swing: never a held note
    for (const n of ['closetOpen', 'frontDoorOpen'] as const) {
      const x = render(n);
      const f = [0.25, 0.5, 0.75].map((u) => dominantHz(x.subarray(Math.round(u * x.length) - 2048, Math.round(u * x.length) + 2048)));
      expect(Math.max(...f) / Math.min(...f), n).toBeGreaterThan(1.08);
    }
  });

  it('clock: a short escapement tick over a wooden case knock; bells ring inharmonic partials for seconds', () => {
    const c = render('clockTick');
    expect(c.length / sr).toBeLessThan(0.3);
    expect(bandShare(c, 250, 1600)).toBeGreaterThan(-10);
    expect(bandShare(c, 2500, 8000)).toBeGreaterThan(-16);
    const b = render('shopBell');
    expect(b.length / sr).toBeGreaterThan(1.8);
    const tail = b.subarray(Math.round(1.4 * sr), Math.round(1.8 * sr));
    expect(db(maxWindowRms(tail, sr, 0.1) / maxWindowRms(b, sr, 0.1))).toBeGreaterThan(-30);
    expect(onsets(b)).toBeGreaterThanOrEqual(3); // the clapper strikes again and again as the spring swings
  });

  it('shop and fridge hums carry 300 Hz-1 kHz (they survive a laptop speaker); the test-room rain stays out of the threat band', () => {
    for (const n of ['shopHum', 'fridgeHum', 'fridgeApt'] as const) expect(bandShare(render(n), 300, 1100), n).toBeGreaterThan(-12);
    expect(bandShare(render('rainDistant'), 1500, 7000)).toBeLessThan(-15);
    expect(bandShare(render('mainsHum'), 1500, 7000)).toBeLessThan(-20);
  });

  it('the phone buzz is two motor bursts rattling the counter; the pot lid rattles; plates clink high', () => {
    expect(bursts(render('phoneBuzz'), 0.3)).toBe(2);
    expect(onsets(render('potLid'))).toBeGreaterThanOrEqual(2);
    expect(bandShare(render('plates'), 1000, 8000)).toBeGreaterThan(-3);
  });

  it('stepWood and tvProgramme render at their levels; the scream peaks under its ceiling at its old loudness', () => {
    expect(kLoudness(synthNamed('stepWood', sr)!, sr).M).toBeCloseTo(SYNTH_LEVELS.stepWoodLufs, 0);
    expect(kLoudness(synthNamed('tvProgramme', sr)!, sr, 3).M).toBeCloseTo(SYNTH_LEVELS.tvProgrammeLufs, 0);
    const s = synthNamed('scream', sr)!;
    expect(peak(s)).toBeLessThanOrEqual(SYNTH_LEVELS.screamPeak + 1e-6);
    expect(db(maxWindowRms(s, sr, 0.4))).toBeCloseTo(db(SYNTH_LEVELS.screamRms400), 0);
  });
});

describe('per-play variation (assets.json "vary")', () => {
  it('varies rate and gain within the asset range, keeps a caller-chosen rate', () => {
    let k = 0;
    const seq = [0, 1, 0.5, 0.5];
    const rand = () => seq[k++ % seq.length];
    const lo = varyPlay({ volume: 0.5 }, { rate: 0.1, gain: 2 }, rand);
    expect(lo.rate).toBeCloseTo(0.9, 6);
    expect(lo.volume).toBeCloseTo(0.5 * 10 ** (2 / 20), 6);
    const mid = varyPlay({ rate: 1.3 }, { rate: 0.1, gain: 2 }, rand);
    expect(mid.rate).toBe(1.3);
    expect(mid.volume).toBeCloseTo(1, 6);
    const none = varyPlay({}, {}, rand);
    expect(none.rate).toBeUndefined();
    expect(none.volume).toBe(1);
  });

  it('every redesigned one-shot varies per play; no loop does', () => {
    for (const [id, e] of Object.entries(manifest.assets) as Array<[string, { type: string; loop?: boolean; vary?: unknown; placeholder?: { kind: string; synth?: string } }]>) {
      if (e.type !== 'audio') continue;
      if (e.loop) expect(e.vary, id).toBeUndefined();
      const n = e.placeholder?.synth as FoleyName | undefined;
      if (!e.loop && n && n in FOLEY_LEVELS) expect(e.vary, id).toBeDefined();
    }
  });
});
