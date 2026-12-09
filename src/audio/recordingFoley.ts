import { Biquad, Drift, fadeEnds, levelSoft, OnePole, rng, seamless, TWO_PI } from './dsp';

/**
 * Peter's recording (2.3 The Recording): the layers Leah pulls out of the static on his suit's
 * memory module, procedural placeholders in the manner of nightFoley.ts (assets.json
 * `{ "kind": "synth", "synth": "<name>" }`, dispatched by placeholderAudio.synthNamed),
 * levelled on the K-weighted meter (REC_LEVELS), deterministic per name. His footsteps are
 * 1.5's `lineSteps` (the same chest mic, the same walk).
 *
 *  - recBreath: his breathing as the chest mic hears it: hurried, through the mouth, a catch
 *    in it now and then, the coat's fabric moving with it; a seamless loop (REC_BREATH_SEC).
 *  - recHum: under the static, a low wet hum getting closer: a ~46 Hz drone with its partials
 *    beating, a slow gurgling formant over it (something wet moving in a throat that is not a
 *    throat), the whole thing breathing in level; a seamless loop (REC_HUM_SEC).
 *  - recCut: the end of the recording: the hum swells over REC_CUT_AT s (its partials pulled
 *    sharp, the gurgle crowding, the mic overloading), then the recording cuts: a click and
 *    digital silence to REC_CUT_SEC.
 *
 * In play they go through the scope's speaker (TuningMinigame's position, the scene's level),
 * each layer brought in as its trace locks. Unreal: the rendered WAVs (`npm run
 * audio:placeholders`) are the SoundWave sources; REC_CUT_AT is the Sound Cue's marker.
 */

/** [K-weighted target LUFS on the buffer, 'M' (loudest 400 ms) or 'S' (loudest 3 s), peak ceiling dBFS]. */
export type RecLevel = readonly [number, 'M' | 'S', number];

export const REC_LEVELS = {
  recBreath: [-22, 'S', -9],
  recHum: [-20, 'S', -7],
  recCut: [-11, 'M', -2],
} as const satisfies Record<string, RecLevel>;

export type RecName = keyof typeof REC_LEVELS;

/** The breath loop (s) and its rate (breaths a second: fast, he is walking quickly and scared). */
export const REC_BREATH_SEC = 7.4;
export const REC_BREATH_RATE = 0.68;
/** The hum loop (s). */
export const REC_HUM_SEC = 8.7;
/** The cut's take (s) and the moment the recording dies in it (s). */
export const REC_CUT_SEC = 4.2;
export const REC_CUT_AT = 2.6;

const SEEDS: Record<RecName, number> = { recBreath: 0x2c01, recHum: 0x2c02, recCut: 0x2c03 };

/** Render a recording synth by name (mono, `sr` Hz), or null for a name that is not one. */
export function synthRecording(name: string, sr: number): Float32Array<ArrayBuffer> | null {
  if (!(name in REC_LEVELS)) return null;
  const n = name as RecName;
  const x = RENDER[n](sr, rng(SEEDS[n]));
  const [lufs, by, ceilDb] = REC_LEVELS[n];
  const out = levelSoft(x, sr, lufs, by, 10 ** (ceilDb / 20));
  if (n === 'recCut') {
    // the cut is digital: whatever the leveller did, nothing after it
    const c = Math.round(REC_CUT_AT * sr) + Math.round(0.004 * sr);
    for (let i = c; i < out.length; i++) out[i] = 0;
  }
  return out;
}

type Render = (sr: number, r: () => number) => Float32Array<ArrayBuffer>;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/**
 * One breath cycle's envelope at phase u (0..1): the in-breath (a quick rasp), a short catch,
 * the out-breath (longer, softer, lower).
 */
function breathEnv(u: number): { inb: number; outb: number } {
  const inb = u < 0.38 ? Math.sin((Math.PI * u) / 0.38) ** 1.5 : 0;
  const outb = u > 0.45 ? Math.sin((Math.PI * (u - 0.45)) / 0.55) ** 2 : 0;
  return { inb, outb };
}

const recBreath: Render = (sr, r) =>
  seamless(sr, REC_BREATH_SEC, 0.6, (out) => {
    const N = out.length;
    // the mouth's two resonances (in: brighter, out: lower), the mic's chest band
    const inF = new Biquad('bandpass', sr, 1500, 1.3);
    const inF2 = new Biquad('bandpass', sr, 3100, 2.2);
    const outF = new Biquad('bandpass', sr, 820, 1.1);
    const band = new Biquad('highpass', sr, 160, 0.7);
    const coat = new Biquad('bandpass', sr, 2400, 0.8);
    const rate = new Drift(r, 0.4, sr);
    const rasp = new Drift(r, 28, sr);
    let ph = r();
    let catchAt = -1;
    for (let i = 0; i < N; i++) {
      const f = REC_BREATH_RATE * (0.85 + 0.3 * rate.next());
      ph += f / sr;
      if (ph >= 1) {
        ph -= 1;
        // a catch in the next in-breath, about one in three
        catchAt = r() < 0.34 ? 0.12 + 0.18 * r() : -1;
      }
      const { inb, outb } = breathEnv(ph);
      const n = r() * 2 - 1;
      const g = catchAt > 0 && Math.abs(ph - catchAt) < 0.03 ? 0.15 : 1;
      const rs = 0.75 + 0.5 * rasp.next();
      let s = (inF.run(n) * 0.9 + inF2.run(n) * 0.35) * inb * rs * g + outF.run(n) * 0.65 * outb;
      // the coat rustling against the mic with each breath's rise
      s += coat.run(n) * 0.08 * (0.3 + inb);
      out[i] = band.run(s);
    }
  });

const recHum: Render = (sr, r) =>
  seamless(sr, REC_HUM_SEC, 1.2, (out) => {
    const N = out.length;
    const f0 = 46;
    const gurgle = new Biquad('bandpass', sr, 320, 4);
    const wet = new Biquad('bandpass', sr, 180, 2.5);
    const lp = new Biquad('lowpass', sr, 2200, 0.7);
    const breathe = new Drift(r, 0.35, sr);
    const formant = new Drift(r, 2.2, sr);
    const beat = new Drift(r, 0.15, sr);
    const pops = new OnePole(60, sr);
    let p1 = 0, p2 = 0, p3 = 0;
    let pop = 0;
    for (let i = 0; i < N; i++) {
      const b = beat.next();
      p1 += (TWO_PI * f0) / sr;
      p2 += (TWO_PI * (f0 * 2 + 0.6 + 0.8 * b)) / sr;
      p3 += (TWO_PI * (f0 * 3.02 + 0.4)) / sr;
      const lvl = 0.6 + 0.4 * breathe.next();
      // the drone: a fundamental with its upper partials beating against it, a little asymmetry (it is not clean)
      let s = Math.sin(p1) * 0.7 + Math.sin(p2) * 0.4 + Math.sin(p3) * 0.18;
      s += 0.15 * s * s;
      // the wet part: a gurgling formant sweeping, fed by bubbly pops
      if ((i & 63) === 0) gurgle.set(220 + 420 * formant.next(), 4 + 3 * b);
      if (r() < 22 / sr) pop = 0.6 + 0.4 * r();
      pop *= 0.9993;
      const n = r() * 2 - 1;
      const bub = gurgle.run(n * (0.25 + pops.run(pop) * 2.4));
      const w = wet.run(n) * 0.12;
      out[i] = lp.run((s * 0.55 + bub * 0.9 + w) * lvl);
    }
  });

const recCut: Render = (sr, r) => {
  const N = Math.ceil(sr * REC_CUT_SEC);
  const out = new Float32Array(N);
  const cut = REC_CUT_AT;
  const gurgle = new Biquad('bandpass', sr, 320, 3);
  const hiss = new Biquad('highpass', sr, 1200, 0.7);
  const formant = new Drift(r, 4, sr);
  let p1 = 0, p2 = 0, p3 = 0;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    if (t >= cut) break;
    const k = smooth(0, cut, t);
    // the swell: the hum pulled sharp and louder, the gurgle crowding, the static flaring
    const f0 = 46 * (1 + 0.18 * k * k);
    p1 += (TWO_PI * f0) / sr;
    p2 += (TWO_PI * f0 * (2.03 + 0.05 * k)) / sr;
    p3 += (TWO_PI * f0 * (3.1 + 0.2 * k)) / sr;
    let s = Math.sin(p1) * 0.7 + Math.sin(p2) * (0.4 + 0.3 * k) + Math.sin(p3) * (0.2 + 0.4 * k);
    if ((i & 63) === 0) gurgle.set(240 + 900 * formant.next() * (0.4 + 0.6 * k), 3 + 2 * k);
    const n = r() * 2 - 1;
    s += gurgle.run(n) * (0.5 + 1.8 * k);
    s += hiss.run(n) * (0.08 + 0.5 * k * k);
    // the mic overloading near the end
    const drive = 1 + 5 * k * k;
    out[i] = (Math.tanh(s * drive) / Math.tanh(drive)) * (0.25 + 0.75 * k);
  }
  // the cut: a click as the recording dies, then nothing
  const c = Math.round(cut * sr);
  for (let i = 0; i < Math.round(0.004 * sr) && c + i < N; i++) out[c + i] = (i & 1 ? -1 : 1) * 0.6 * (1 - i / (0.004 * sr));
  fadeEnds(out.subarray(0, c), sr, 0.25, 0);
  return out;
};

const RENDER: Record<RecName, Render> = { recBreath, recHum, recCut };
