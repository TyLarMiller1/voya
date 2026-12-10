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
 *  - endHit: the cut to the side close-up (Phase 8's ending): one huge hit: a sub drop from 95 to
 *    34 Hz, a crack on its front, a slab of struck metal ringing out under it. 1.8 s.
 *  - leahScream: her scream on that cut (the voice model cannot scream: a sound-design layer, in
 *    the manner of P.1's motherScream): full from its first sample, a raw voice thrown up from
 *    ~640 Hz, breaking higher, then strangled as she is emptied: it drops and gutters out. 2.7 s.
 *    With endHit it is the loudest moment of the demo (played `{ scare: true }`: round the
 *    gameplay ceiling, under the output safety clipper).
 *  - metalDrop: the end card's music (music.end.metal), a placeholder for the owner's track: a
 *    hardcore drop at METAL_BPM: a down-tuned (A1) distorted chug in sixteenths with stabs on the
 *    flat second and the tritone, a double-kick under every chug, a snare blasting the off-beats,
 *    a crash on the first downbeat and every fourth bar. An eight-bar loop (METAL_LOOP_SEC) that
 *    starts on its downbeat: the drop is its first sample.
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
  endHit: [-8.5, 'M', -3],
  leahScream: [-9, 'M', -3.5],
  metalDrop: [-13, 'S', -4],
} as const satisfies Record<string, ChaseFoleyLevel>;

export type ChaseFoleyName = keyof typeof CHASE_FOLEY_LEVELS;

/** The loops' lengths (s): unique, >= 6 s (never audibly repeating). */
export const HUM_LOOP_SEC = 7.3;
export const SOUL_LOOP_SEC = 6.7;
/** The end card's drop: its tempo and its loop (eight bars of 4/4). */
export const METAL_BPM = 200;
export const METAL_LOOP_SEC = (8 * 4 * 60) / METAL_BPM;

const SEEDS: Record<ChaseFoleyName, number> = { yankHit: 0x2701, wetTear: 0x2702, riseWhine: 0x2703, heartSlow: 0x2704, eaterHum: 0x2705, soulStatic: 0x2706, endHit: 0x2707, leahScream: 0x2708, metalDrop: 0x2709 };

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

const smooth = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

const endHit: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.8));
  const N = out.length;
  // struck metal: a slab's modes rung by the hit, long
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.004, 0.0016, 2.4);
  addTick(exc, sr, r, 0.005, 0.003, 1.2);
  const slab = new ModeBank([[146, 0.5, 1], [233, 0.42, 0.8], [411, 0.3, 0.6], [742, 0.2, 0.4], [1310, 0.12, 0.25], [2380, 0.07, 0.12]], sr);
  const crack = new Biquad('lowpass', sr, 3400, 0.7);
  const air = new Biquad('highpass', sr, 2600, 0.7);
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    // the sub: 95 Hz falling to 34, a long decay
    const f = 34 + 61 * Math.exp(-t / 0.09);
    ph += f / sr;
    const sub = Math.sin(TWO_PI * ph) * Math.min(1, t / 0.002) * Math.exp(-t / 0.55);
    const n = r() * 2 - 1;
    const burst = crack.run(n) * Math.exp(-t / 0.06) * 1.1 + air.run(n) * Math.exp(-t / 0.22) * 0.3;
    out[i] = softClip(sub * 1.5 + slab.run(exc[i]) * 0.9 + burst, 1.8);
  }
  return fadeEnds(out, sr, 0.0005, 0.3) as Float32Array<ArrayBuffer>;
};

const leahScream: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 2.7));
  const N = out.length;
  // full from the cut; breaks upward at 0.9 s; strangled from 1.7 s, guttering out
  const amp = (t: number) => Math.min(1, t / 0.012) * (1 - 0.55 * smooth(1.7, 2.1, t)) * (1 - smooth(2.2, 2.65, t));
  const f0 = (t: number) => 640 + 130 * smooth(0, 0.25, t) + 170 * smooth(0.85, 0.95, t) - 80 * smooth(1.2, 1.7, t) - 420 * smooth(1.7, 2.5, t)
    + (6 + 22 * smooth(0.9, 1.8, t)) * Math.sin(TWO_PI * 6.7 * t);
  const rough = (t: number) => 0.1 + 0.25 * smooth(0.85, 1.0, t) + 0.5 * smooth(1.7, 2.3, t);
  const f1 = new Biquad('bandpass', sr, 900, 3.5);
  const f2 = new Biquad('bandpass', sr, 1450, 5);
  const f3 = new Biquad('bandpass', sr, 3100, 7);
  const jit = new Drift(r, 42, sr);
  // the gutter at the end: glottal stops under the squeezed voice
  const exc = new Float32Array(N);
  for (let t = 1.85; t < 2.6; t += 0.05 + 0.05 * r()) addTick(exc, sr, r, t, 0.002, 0.6 * (1 - smooth(2.2, 2.6, t)));
  const throat = new ModeBank([[260, 0.02, 1], [560, 0.012, 0.6]], sr);
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const ro = rough(t);
    ph += (f0(t) * (1 + ro * 0.5 * (jit.next() - 0.5))) / sr;
    if (ph >= 1) ph -= 1;
    const src = (2 * ph - 1) * 0.8 + (r() * 2 - 1) * (0.2 + 0.5 * ro);
    out[i] = softClip((f1.run(src) + f2.run(src) * 0.65 + f3.run(src) * 0.35) * amp(t), 2.6) + throat.run(exc[i]) * 0.5;
  }
  return fadeEnds(out, sr, 0.0005, 0.05) as Float32Array<ArrayBuffer>;
};

/** One bar of the drop in sixteenths: 0 rest, 1 a chug on the root, 2 the flat second, 3 the tritone, 4 an open chord left ringing. */
const METAL_BARS: readonly (readonly number[])[] = [
  [4, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 2, 0, 2, 0],
  [1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 1, 3, 0, 3, 3],
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 2, 0, 2, 0],
  [1, 1, 1, 1, 3, 3, 3, 3, 2, 2, 2, 2, 4, 0, 0, 0],
];
const METAL_ROOTS = [55, 55, 58.27, 77.78, 55] as const;

const metalDrop: Render = (sr, r) =>
  seamless(sr, METAL_LOOP_SEC, 0.3, (out) => {
    const N = out.length;
    const six = 60 / METAL_BPM / 4;
    const total = N / sr;
    // the guitars: three detuned saws on the root, the fifth and the octave into hard clipping, a cabinet after
    const gtr = new Float32Array(N);
    const cabLp = new Biquad('lowpass', sr, 3600, 0.9);
    const cabHp = new Biquad('highpass', sr, 75, 0.7);
    const mid = new Biquad('bandpass', sr, 1500, 1.1);
    const ph = [0, 0, 0, 0];
    const drums = new Float32Array(N);
    const snBp = new Biquad('bandpass', sr, 2100, 0.8);
    const snare = new Float32Array(N);
    const crHp = new Biquad('highpass', sr, 4200, 0.7);
    const crash = new Float32Array(N);
    const kick = (at: number, a: number) => {
      const s0 = Math.round(at * sr);
      let p = 0;
      for (let i = 0; i < Math.round(0.09 * sr) && s0 + i < N; i++) {
        const t = i / sr;
        p += (46 + 110 * Math.exp(-t / 0.012)) / sr;
        drums[s0 + i] += a * Math.sin(TWO_PI * p) * Math.exp(-t / 0.035) + (i < sr * 0.002 ? a * 0.5 * (r() * 2 - 1) : 0);
      }
    };
    for (let k = 0; k * six < total; k++) {
      const bar = Math.floor(k / 16);
      const step = METAL_BARS[bar % 4][k % 16];
      const at = k * six;
      // the snare blasts the off-beat eighths; the kick doubles every chug
      if (k % 4 === 2) {
        const s0 = Math.round(at * sr);
        for (let i = 0; i < Math.round(0.12 * sr) && s0 + i < N; i++) snare[s0 + i] += (r() * 2 - 1) * Math.exp(-i / (sr * 0.03)) * 0.9 + Math.sin((TWO_PI * 196 * i) / sr) * Math.exp(-i / (sr * 0.02)) * 0.5;
      }
      if (step) kick(at, 0.95);
      else if (k % 2 === 0) kick(at, 0.55);
      if (k % 64 === 0) {
        const s0 = Math.round(at * sr);
        for (let i = 0; i < Math.round(1.6 * sr) && s0 + i < N; i++) crash[s0 + i] += (r() * 2 - 1) * Math.exp(-i / (sr * 0.45)) * (k === 0 ? 1 : 0.7);
      }
      if (!step) continue;
      const f = METAL_ROOTS[step];
      const ring = step === 4 ? six * 3.6 : six * 0.78;
      const s0 = Math.round(at * sr);
      for (let i = 0; i < Math.round(ring * sr) && s0 + i < N; i++) {
        const t = i / sr;
        const fr = [f, f * 1.4983, f * 2.003, f * 0.5];
        let x = 0;
        for (let j = 0; j < 4; j++) {
          ph[j] += fr[j] / sr;
          if (ph[j] >= 1) ph[j] -= 1;
          x += (2 * ph[j] - 1) * (j === 3 ? 0.5 : j === 1 ? 0.6 : 0.8);
        }
        // a palm mute: a fast pick attack, choked; the open chord left to ring
        const e = Math.min(1, t / 0.002) * (step === 4 ? Math.exp(-t / 0.5) : Math.exp(-t / 0.07) * (1 - smooth(ring * 0.75, ring, t)));
        gtr[s0 + i] += x * e;
      }
    }
    for (let i = 0; i < N; i++) {
      const g = softClip(gtr[i] * 6, 3.2);
      const cab = cabHp.run(cabLp.run(g));
      out[i] = softClip(cab * 0.55 + mid.run(g) * 0.12 + drums[i] * 0.95 + snBp.run(snare[i]) * 0.5 + crHp.run(crash[i]) * 0.3, 1.4);
    }
  });

const RENDER: Record<ChaseFoleyName, Render> = { yankHit, wetTear, riseWhine, heartSlow, eaterHum, soulStatic, endHit, leahScream, metalDrop };
