import { addPulse, addTick, Biquad, Drift, fadeEnds, levelSoft, ModeBank, OnePole, rng, seamless, softClip, TWO_PI } from './dsp';

/**
 * The chase's ending (2.7) placeholders, procedural in the manner of depotFoley.ts (assets.json
 * `{ "kind": "synth", "synth": "<name>" }`, dispatched by placeholderAudio.synthNamed), levelled
 * on the K-weighted meter (CHASE_FOLEY_LEVELS), deterministic per name.
 *
 *  - yankHit: the grab: a body taken off its feet (a heavy coat's whump, a scuff), her back hitting
 *    the wet road (a dull low thud with a slap of water), her breath knocked out of her. ~1.1 s.
 *  - wetTear: the eater's head seam splitting: a slow wet tearing, sticky clicks pulling apart,
 *    a low stretch under it, building, ~3.6 s.
 *  - riseWhine: the rising whine of the opened maw: a thin, beating tone climbing from ~420 Hz
 *    to ~1.6 kHz over 5 s, with a shimmer of static on top; it never resolves.
 *  - heartSlow: her heartbeat, heard from inside (low, muffled): lub-dub pairs slowing from about
 *    76 to 28 a minute over 9 s, the last beats weaker and further apart.
 *  - eaterHum: the thing's own hum close over her: a low throat of 55-82 Hz with a slow uneven
 *    throb and a rasp, a seamless HUM_LOOP_SEC loop (S level: a bed).
 *  - soulStatic: the static heard as her senses go: band-limited hiss under water (a low-pass that
 *    breathes 600-1100 Hz) with sparse crackle, a seamless SOUL_LOOP_SEC loop.
 *
 * Unreal: the rendered WAVs (`npm run audio:placeholders`) are the SoundWave sources.
 */

/** [K-weighted target LUFS on the buffer, 'M' (loudest 400 ms) or 'S' (loudest 3 s), peak ceiling dBFS]. */
export type ChaseFoleyLevel = readonly [number, 'M' | 'S', number];

export const CHASE_FOLEY_LEVELS = {
  yankHit: [-15, 'M', -5],
  wetTear: [-20, 'M', -7],
  riseWhine: [-24, 'M', -9],
  heartSlow: [-22, 'M', -8],
  eaterHum: [-26, 'S', -10],
  soulStatic: [-28, 'S', -12],
} as const satisfies Record<string, ChaseFoleyLevel>;

export type ChaseFoleyName = keyof typeof CHASE_FOLEY_LEVELS;

/** The loops' lengths (s): unique, >= 6 s (never audibly repeating). */
export const HUM_LOOP_SEC = 7.3;
export const SOUL_LOOP_SEC = 6.7;

const SEEDS: Record<ChaseFoleyName, number> = { yankHit: 0x2701, wetTear: 0x2702, riseWhine: 0x2703, heartSlow: 0x2704, eaterHum: 0x2705, soulStatic: 0x2706 };

/** Render a chase synth by name (mono, `sr` Hz), or null for a name that is not one. */
export function synthChase(name: string, sr: number): Float32Array<ArrayBuffer> | null {
  if (!(name in CHASE_FOLEY_LEVELS)) return null;
  const n = name as ChaseFoleyName;
  const x = RENDER[n](sr, rng(SEEDS[n]));
  const [lufs, by, ceilDb] = CHASE_FOLEY_LEVELS[n];
  return levelSoft(x, sr, lufs, by, 10 ** (ceilDb / 20));
}

type Render = (sr: number, r: () => number) => Float32Array<ArrayBuffer>;

const len = (sr: number, sec: number) => Math.round(sr * sec);

const yankHit: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.1));
  const N = out.length;
  // the coat's whump as it is grabbed (a low filtered noise burst), a scuff of a heel
  const coat = new Biquad('lowpass', sr, 520, 0.8);
  const scuff = new Biquad('bandpass', sr, 2400, 1.2);
  // her back on the wet road: a dull thud (modes of a body on asphalt) and a slap of water
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.24, 0.006, 2.2);
  addTick(exc, sr, r, 0.245, 0.002, 0.6);
  const body = new ModeBank([[62, 0.09, 1], [118, 0.06, 0.7], [240, 0.03, 0.4], [520, 0.015, 0.2]], sr);
  const slap = new Biquad('bandpass', sr, 1500, 0.9);
  // her breath knocked out: a short rough exhale after the hit
  const breath = new Biquad('bandpass', sr, 900, 1.4);
  const rough = new Drift(r, 40, sr);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const wc = t < 0.2 ? Math.min(1, t / 0.015) * Math.exp(-t / 0.07) : 0;
    const ws = t > 0.08 && t < 0.2 ? Math.exp(-(t - 0.08) / 0.03) : 0;
    const wl = t > 0.24 ? Math.exp(-(t - 0.24) / 0.05) : 0;
    const tb = t - 0.36;
    const wb = tb > 0 ? Math.min(1, tb / 0.03) * Math.exp(-tb / 0.18) : 0;
    out[i] = coat.run(n) * wc * 1.3 + scuff.run(n) * ws * 0.4 + body.run(exc[i]) * 1.4 + slap.run(n) * wl * 0.7
      + breath.run(n) * wb * 0.55 * (0.7 + 0.6 * rough.next());
  }
  return fadeEnds(out, sr, 0.001, 0.15) as Float32Array<ArrayBuffer>;
};

const wetTear: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 3.6));
  const N = out.length;
  // sticky clicks pulling apart, closer together as it opens
  const exc = new Float32Array(N);
  let t = 0.05;
  let gap = 0.16;
  while (t < 3.1) {
    addTick(exc, sr, r, t, 0.0004 + 0.0008 * r(), 0.25 + 0.5 * r());
    t += gap * (0.5 + r());
    gap = Math.max(0.025, gap * 0.94);
  }
  const flesh = new ModeBank([[480, 0.02, 1], [1100, 0.012, 0.6], [2300, 0.006, 0.35]], sr);
  // the tearing: noise through a narrow band that slides up and down as it gives
  const tear = new Biquad('bandpass', sr, 700, 3);
  const wet = new OnePole(1400, sr);
  const lp = new Biquad('lowpass', sr, 4200, 0.7);
  const wob = new Drift(r, 6, sr);
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const sw = Math.min(1, u / 0.15) * (0.4 + 0.6 * u) * Math.min(1, (1 - u) / 0.12);
    if ((i & 31) === 0) tear.set(500 + 900 * wob.next(), 3);
    const n = r() * 2 - 1;
    // a low stretch under it
    ph += (TWO_PI * (48 + 18 * u)) / sr;
    const groan = (Math.sin(ph) + 0.3 * Math.sin(3.01 * ph)) * 0.35 * sw;
    out[i] = lp.run(tear.run(n) * 0.8 * sw + wet.run(n) * 0.18 * sw + flesh.run(exc[i]) * 1.2 + groan);
  }
  return fadeEnds(out, sr, 0.01, 0.3) as Float32Array<ArrayBuffer>;
};

const riseWhine: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 5));
  const N = out.length;
  const hiss = new Biquad('bandpass', sr, 5200, 0.9);
  const drift = new Drift(r, 3, sr);
  let p1 = 0;
  let p2 = 0;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    // rising on a curve that never settles: 420 Hz to ~1.6 kHz
    const f = 420 * 2 ** (1.93 * u * u + 0.02 * drift.next());
    p1 += (TWO_PI * f) / sr;
    p2 += (TWO_PI * f * 1.007) / sr;
    const sw = Math.min(1, u / 0.25) * (0.35 + 0.65 * u) * Math.min(1, (1 - u) / 0.04);
    const tone = Math.sin(p1) * 0.5 + Math.sin(p2) * 0.4 + Math.sin(2 * p1) * 0.08;
    out[i] = tone * sw + hiss.run(r() * 2 - 1) * 0.25 * sw * u;
  }
  return fadeEnds(out, sr, 0.02, 0.15) as Float32Array<ArrayBuffer>;
};

const heartSlow: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 10));
  const exc = new Float32Array(out.length);
  // beats slowing from ~76 to ~28 a minute, weaker as they go
  let t = 0.15;
  let k = 0;
  while (t < 9.2) {
    const u = t / 9.2;
    const amp = 1.4 * (1 - 0.55 * u);
    addPulse(exc, sr, t, 0.012, amp);
    addPulse(exc, sr, t + 0.17 + 0.05 * u, 0.014, amp * 0.62);
    const bpm = 76 - 48 * u ** 0.8;
    t += 60 / bpm;
    k++;
  }
  // a chest heard from inside: low modes, no highs
  const chest = new ModeBank([[44, 0.12, 1], [68, 0.08, 0.7], [105, 0.05, 0.35]], sr);
  const lp = new Biquad('lowpass', sr, 220, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = lp.run(chest.run(exc[i]) + (r() * 2 - 1) * 0.0005);
  void k;
  return fadeEnds(out, sr, 0.005, 0.4) as Float32Array<ArrayBuffer>;
};

const eaterHum: Render = (sr, r) =>
  seamless(sr, HUM_LOOP_SEC, 0.8, (out) => {
    const throb = new Drift(r, 0.7, sr);
    const rasp = new Biquad('bandpass', sr, 330, 2.5);
    const lp = new Biquad('lowpass', sr, 900, 0.7);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < out.length; i++) {
      const th = 0.6 + 0.4 * throb.next();
      p1 += (TWO_PI * 55) / sr;
      p2 += (TWO_PI * 82.6) / sr;
      const tone = Math.sin(p1) + 0.55 * Math.sin(p2) + 0.25 * Math.sin(2 * p1 + 0.3);
      const n = r() * 2 - 1;
      out[i] = lp.run(softClip(tone * 0.6 * th, 1.6) + rasp.run(n) * 0.5 * th);
    }
  });

const soulStatic: Render = (sr, r) =>
  seamless(sr, SOUL_LOOP_SEC, 0.7, (out) => {
    const lp = new Biquad('lowpass', sr, 800, 0.9);
    const hp = new Biquad('highpass', sr, 160, 0.7);
    const breathe = new Drift(r, 0.35, sr);
    const exc = new Float32Array(out.length);
    for (let t = 0.03; t < out.length / sr; t += 0.04 + 0.18 * r()) addTick(exc, sr, r, t, 0.0003, 0.6 * r());
    const crack = new Biquad('lowpass', sr, 1800, 0.7);
    for (let i = 0; i < out.length; i++) {
      if ((i & 63) === 0) lp.set(700 + 450 * breathe.next(), 0.9);
      const n = r() * 2 - 1;
      out[i] = hp.run(lp.run(n) * 0.7 + crack.run(exc[i]) * 0.8);
    }
  });

const RENDER: Record<ChaseFoleyName, Render> = { yankHit, wetTear, riseWhine, heartSlow, eaterHum, soulStatic };
