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
 *
 * The pursuit (Phase 8 rebuild of 2.7: the eater has a body):
 *  - eaterStep: one of its footfalls: a heavy wet slap (a palm or a bare foot on soaked asphalt),
 *    a low body thud under it and a skitter of nails. One-shot, varied per play (assets `vary`),
 *    0.45 s; EaterGait fires it on each contact of its run and gallop takes.
 *  - eaterBreath: its breath, close: ragged wet rasps in and out at uneven intervals, a throat
 *    clicking between them; a seamless BREATH_LOOP_SEC loop, positioned on it.
 *  - eaterShriek: the shriek as its seam splits mid-stride: several raw voices thrown up a fifth
 *    and torn apart into static, a rasp under it, 1.7 s.
 *  - clawSwipe: the swipe's air: a short heavy whoosh and a click of nails, 0.45 s.
 *  - clawMetal / clawBrick: the miss: claws raking a shutter or a barrier (a screech of steel on
 *    steel, rung modes) or the brick beside her (a gritty dry rasp with chips falling), ~0.9 s.
 *  - barrierCrash: the cordon's crowd barrier thrown over: a hollow steel clang, its feet
 *    clattering, a rattle settling. 1.5 s.
 *  - fenceBurst: the torn fence panel ripped out: a shriek of wire, the chain-link's shimmer
 *    crashing down, a post rung. 1.6 s.
 *  - lampPop: a sodium lamp blowing: a hard pop of the tube, glass tinkling down, a ballast's dying
 *    buzz. 1.3 s.
 *  - heartBeat: one beat of her heart heard from inside (lub-dub, low), played faster and louder
 *    as it closes (theChase.ts `heartNear` / `heartFar`).
 *  - eaterClick: the rattle in its throat as it stands listening, its head over on its side
 *    (menaceLogic `clickDue`): a run of hard dry clicks, quickening then catching, each knocked
 *    through a hollow throat (rung modes 0.7-2.9 kHz) over a low wet knock, a breath of air
 *    between. 1.1 s.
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
  eaterStep: [-20, 'M', -7],
  eaterBreath: [-25, 'S', -10],
  eaterShriek: [-12, 'M', -4],
  clawSwipe: [-20, 'M', -8],
  clawMetal: [-15, 'M', -5],
  clawBrick: [-16, 'M', -6],
  barrierCrash: [-15, 'M', -5],
  fenceBurst: [-15, 'M', -5],
  lampPop: [-17, 'M', -6],
  heartBeat: [-21, 'M', -9],
  eaterClick: [-21, 'M', -8],
  bodySlam: [-13, 'M', -4.5],
  clawSkid: [-17, 'M', -6],
  coatRip: [-18, 'M', -7],
} as const satisfies Record<string, ChaseFoleyLevel>;

export type ChaseFoleyName = keyof typeof CHASE_FOLEY_LEVELS;

/** The loops' lengths (s): unique, >= 6 s (never audibly repeating). */
export const HUM_LOOP_SEC = 7.3;
export const SOUL_LOOP_SEC = 6.7;
export const BREATH_LOOP_SEC = 6.1;
/** The end card's drop: its tempo and its loop (eight bars of 4/4). */
export const METAL_BPM = 200;
export const METAL_LOOP_SEC = (8 * 4 * 60) / METAL_BPM;

const SEEDS: Record<ChaseFoleyName, number> = { yankHit: 0x2701, wetTear: 0x2702, riseWhine: 0x2703, heartSlow: 0x2704, eaterHum: 0x2705, soulStatic: 0x2706, endHit: 0x2707, leahScream: 0x2708, metalDrop: 0x2709,
  eaterStep: 0x270a, eaterBreath: 0x270b, eaterShriek: 0x270c, clawSwipe: 0x270d, clawMetal: 0x270e, clawBrick: 0x270f,
  barrierCrash: 0x2710, fenceBurst: 0x2711, lampPop: 0x2712, heartBeat: 0x2713, eaterClick: 0x2714,
  bodySlam: 0x2715, clawSkid: 0x2716, coatRip: 0x2717 };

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

// ---------------------------------------------------------------- the pursuit

const eaterStep: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.45));
  const N = out.length;
  const exc = new Float32Array(N);
  // the weight landing (a soft heavy contact) and, a hair later, the flat of it slapping the water
  addPulse(exc, sr, 0.004, 0.009, 2.6);
  const body = new ModeBank([[48, 0.07, 1], [86, 0.05, 0.8], [170, 0.03, 0.45], [340, 0.015, 0.2]], sr);
  const slap = new Biquad('bandpass', sr, 1300, 0.8);
  const splash = new Biquad('highpass', sr, 2600, 0.7);
  // nails skittering on the asphalt after it
  const nails = new Float32Array(N);
  for (let t = 0.02; t < 0.16; t += 0.012 + 0.03 * r()) addTick(nails, sr, r, t, 0.0003, 0.5 + 0.5 * r());
  const click = new Biquad('bandpass', sr, 3800, 1.5);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const ws = t > 0.008 ? Math.exp(-(t - 0.008) / 0.035) : 0;
    const wsp = t > 0.012 ? Math.min(1, (t - 0.012) / 0.01) * Math.exp(-(t - 0.012) / 0.09) : 0;
    out[i] = softClip(body.run(exc[i]) * 1.6, 1.4) + slap.run(n) * ws * 0.9 + splash.run(n) * wsp * 0.22 + click.run(nails[i]) * 0.35;
  }
  return fadeEnds(out, sr, 0.0005, 0.1) as Float32Array<ArrayBuffer>;
};

const eaterBreath: Render = (sr, r) =>
  seamless(sr, BREATH_LOOP_SEC, 0.6, (out) => {
    const N = out.length;
    const total = N / sr;
    // ragged breaths at uneven intervals: a short wet intake, a long rasping out
    const env = new Float32Array(N);
    const pitch = new Float32Array(N);
    for (let t = 0.1; t < total - 0.2; ) {
      const inn = 0.18 + 0.12 * r();
      const outn = 0.35 + 0.35 * r();
      const a = 0.55 + 0.45 * r();
      for (let i = Math.round(t * sr); i < Math.min(N, Math.round((t + inn + outn) * sr)); i++) {
        const u = i / sr - t;
        const e = u < inn ? Math.sin((Math.PI * u) / inn) * 0.6 : Math.min(1, (u - inn) / 0.03) * Math.exp(-(u - inn) / (outn * 0.45));
        env[i] = Math.max(env[i], e * a);
        pitch[i] = u < inn ? 1.25 : 1;
      }
      t += inn + outn + 0.08 + 0.45 * r();
    }
    // the throat clicking between them
    const exc = new Float32Array(N);
    for (let t = 0.2; t < total; t += 0.25 + 0.9 * r()) addTick(exc, sr, r, t, 0.0006, 0.4 * r());
    const throat = new ModeBank([[210, 0.012, 1], [470, 0.008, 0.5]], sr);
    const f1 = new Biquad('bandpass', sr, 520, 2.2);
    const f2 = new Biquad('bandpass', sr, 1250, 3.2);
    const wet = new Biquad('bandpass', sr, 2400, 1.2);
    const gurgle = new Drift(r, 22, sr);
    let ph = 0;
    for (let i = 0; i < N; i++) {
      const n = r() * 2 - 1;
      ph += (68 * pitch[i] * (0.85 + 0.3 * gurgle.next())) / sr;
      if (ph >= 1) ph -= 1;
      // a voiced rasp (a low buzz through the breath) and the air itself
      const src = n * 0.8 + (2 * ph - 1) * 0.35;
      const e = env[i];
      out[i] = (f1.run(src) + f2.run(src) * 0.6 + wet.run(n) * 0.25 * gurgle.next()) * e + throat.run(exc[i]) * 0.6;
    }
  });

const eaterShriek: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.7));
  const N = out.length;
  // five raw voices, detuned, thrown up a fifth and held, splitting apart into static
  const base = [310, 327, 352, 466, 498];
  const ph = new Float64Array(base.length);
  const f1 = new Biquad('bandpass', sr, 1100, 2.5);
  const f2 = new Biquad('bandpass', sr, 2300, 4);
  const f3 = new Biquad('bandpass', sr, 3900, 6);
  const hiss = new Biquad('bandpass', sr, 5200, 0.8);
  const rasp = new Biquad('bandpass', sr, 240, 2);
  const jit = new Drift(r, 60, sr);
  const amp = (t: number) => Math.min(1, t / 0.03) * (1 - 0.35 * smooth(0.5, 0.9, t)) * (1 - smooth(1.25, 1.68, t));
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const rise = 1 + 0.5 * smooth(0, 0.22, t) - 0.12 * smooth(0.9, 1.6, t);
    const tear = smooth(0.35, 1.0, t);
    let v = 0;
    for (let k = 0; k < base.length; k++) {
      const wob = 1 + 0.03 * Math.sin(TWO_PI * (5.3 + k * 1.7) * t + k) + tear * 0.04 * (jit.next() - 0.5);
      ph[k] += (base[k] * rise * wob) / sr;
      if (ph[k] >= 1) ph[k] -= 1;
      v += 2 * ph[k] - 1;
    }
    v /= base.length;
    const n = r() * 2 - 1;
    const src = softClip(v * 2.2 + n * (0.15 + 0.6 * tear), 2.5);
    out[i] = (f1.run(src) + f2.run(src) * 0.8 + f3.run(src) * 0.45 + hiss.run(n) * 0.3 * tear + rasp.run(n) * 0.5) * amp(t);
  }
  return fadeEnds(out, sr, 0.002, 0.1) as Float32Array<ArrayBuffer>;
};

const clawSwipe: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.45));
  const N = out.length;
  const bp = new Biquad('bandpass', sr, 400, 1.1);
  const exc = new Float32Array(N);
  for (let k = 0; k < 4; k++) addTick(exc, sr, r, 0.16 + k * 0.012 + 0.004 * r(), 0.0003, 0.6);
  const nail = new Biquad('bandpass', sr, 4200, 2);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    // the air moved by an arm: a band sweeping up and dying
    if ((i & 15) === 0) bp.set(300 + 1700 * smooth(0, 0.18, t), 1.1);
    const w = smooth(0, 0.13, t) * Math.exp(-Math.max(0, t - 0.15) / 0.06);
    out[i] = bp.run(r() * 2 - 1) * w * 1.4 + nail.run(exc[i]) * 0.5;
  }
  return fadeEnds(out, sr, 0.002, 0.08) as Float32Array<ArrayBuffer>;
};

const clawMetal: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.95));
  const N = out.length;
  // stick-slip of four nails down steel: a train of tiny impacts ringing the sheet's modes
  const exc = new Float32Array(N);
  for (let k = 0; k < 4; k++) {
    let t = 0.01 + k * 0.006;
    while (t < 0.55) {
      addTick(exc, sr, r, t, 0.00012, 0.35 * (1 - t / 0.6));
      t += 1 / (880 + 310 * k + 200 * r()) * (1 + 0.6 * (t / 0.55));
    }
  }
  const sheet = new ModeBank([[612, 0.25, 0.5], [1180, 0.2, 0.8], [1890, 0.16, 1], [2740, 0.12, 0.8], [3560, 0.09, 0.5], [5100, 0.05, 0.3]], sr);
  const grind = new Biquad('bandpass', sr, 3000, 1.3);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const w = smooth(0, 0.02, t) * (1 - smooth(0.45, 0.58, t));
    out[i] = softClip(sheet.run(exc[i]) * 2 + grind.run(r() * 2 - 1) * 0.3 * w, 1.6);
  }
  return fadeEnds(out, sr, 0.001, 0.2) as Float32Array<ArrayBuffer>;
};

const clawBrick: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.85));
  const N = out.length;
  const exc = new Float32Array(N);
  // grit popping under the nails, then chips falling
  for (let t = 0.005; t < 0.42; t += 0.002 + 0.006 * r()) addTick(exc, sr, r, t, 0.0002, 0.5 * r());
  for (let k = 0; k < 7; k++) addTick(exc, sr, r, 0.46 + r() * 0.3, 0.0004, 0.4 * r());
  const grit = new Biquad('bandpass', sr, 2200, 0.9);
  const rasp = new Biquad('bandpass', sr, 900, 0.8);
  const chips = new ModeBank([[2900, 0.01, 1], [4400, 0.008, 0.7]], sr);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const w = smooth(0, 0.015, t) * (1 - smooth(0.36, 0.44, t));
    out[i] = grit.run(exc[i]) * 1.2 + rasp.run(r() * 2 - 1) * w * 0.7 + chips.run(t > 0.44 ? exc[i] : 0) * 0.6;
  }
  return fadeEnds(out, sr, 0.001, 0.15) as Float32Array<ArrayBuffer>;
};

const barrierCrash: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.5));
  const N = out.length;
  const exc = new Float32Array(N);
  // the shove (a scrape of its feet), the hit on the road, its feet bouncing, a rattle settling
  addPulse(exc, sr, 0.3, 0.002, 2.4);
  addTick(exc, sr, r, 0.301, 0.002, 1);
  for (const [t, a] of [[0.47, 0.9], [0.58, 0.5], [0.66, 0.3], [0.72, 0.18]] as const) addPulse(exc, sr, t, 0.0015, a);
  for (let t = 0.75; t < 1.2; t += 0.015 + 0.04 * r()) addTick(exc, sr, r, t, 0.0003, 0.2 * (1.25 - t));
  const tube = new ModeBank([[220, 0.35, 0.8], [463, 0.3, 1], [790, 0.22, 0.7], [1270, 0.15, 0.5], [2110, 0.08, 0.3]], sr);
  const scrape = new Biquad('bandpass', sr, 1500, 1.5);
  const thud = new ModeBank([[70, 0.08, 1]], sr);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const ws = t < 0.3 ? smooth(0, 0.08, t) : 0;
    out[i] = softClip(tube.run(exc[i]) * 1.5 + thud.run(exc[i]) * 1.2, 1.5) + scrape.run(r() * 2 - 1) * ws * 0.25;
  }
  return fadeEnds(out, sr, 0.002, 0.3) as Float32Array<ArrayBuffer>;
};

const fenceBurst: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.6));
  const N = out.length;
  const exc = new Float32Array(N);
  // the wire's ties snapping, the panel's crash, the chain-link's long shimmer
  for (let k = 0; k < 6; k++) addTick(exc, sr, r, 0.02 + k * 0.03 + 0.02 * r(), 0.0002, 1);
  addPulse(exc, sr, 0.38, 0.002, 2);
  const post = new ModeBank([[310, 0.4, 1], [680, 0.3, 0.6], [1430, 0.2, 0.4]], sr);
  const wire = new Biquad('bandpass', sr, 4800, 1.2);
  const shim = new Drift(r, 70, sr);
  const snap = new Biquad('highpass', sr, 2000, 0.7);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const ws = t > 0.38 ? Math.exp(-(t - 0.38) / 0.35) : smooth(0, 0.3, t) * 0.3;
    out[i] = softClip(post.run(exc[i]) * 1.2 + snap.run(exc[i]) * 0.6, 1.5) + wire.run(r() * 2 - 1) * ws * (0.4 + 0.6 * shim.next()) * 0.6;
  }
  return fadeEnds(out, sr, 0.001, 0.3) as Float32Array<ArrayBuffer>;
};

const lampPop: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.3));
  const N = out.length;
  const exc = new Float32Array(N);
  // the tube going: a hard pop, then glass tinkling down onto the road below
  addTick(exc, sr, r, 0.003, 0.0015, 2);
  for (let k = 0; k < 9; k++) addTick(exc, sr, r, 0.55 + 0.4 * r(), 0.0002, 0.3 * r());
  const glass = new ModeBank([[3300, 0.05, 1], [5100, 0.035, 0.7], [7200, 0.02, 0.4]], sr);
  const pop = new Biquad('lowpass', sr, 2500, 0.7);
  const buzz = new Biquad('bandpass', sr, 240, 3);
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    // the ballast buzz dying after it
    ph += 120 / sr;
    const wb = t > 0.02 ? Math.exp(-(t - 0.02) / 0.25) : 0;
    const hum = buzz.run(Math.sign(Math.sin(TWO_PI * ph)) * 0.5) * wb * (0.6 + 0.4 * (r() < 0.98 ? 1 : 0));
    out[i] = pop.run(exc[i]) * (t < 0.05 ? 1.6 : 0) + glass.run(t > 0.5 ? exc[i] : 0) * 0.5 + hum;
  }
  return fadeEnds(out, sr, 0.0005, 0.2) as Float32Array<ArrayBuffer>;
};

const heartBeat: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.55));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.01, 0.012, 1.5);
  addPulse(exc, sr, 0.19, 0.014, 0.95);
  const chest = new ModeBank([[46, 0.1, 1], [72, 0.07, 0.7], [110, 0.04, 0.35]], sr);
  const lp = new Biquad('lowpass', sr, 240, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = lp.run(chest.run(exc[i]) + (r() * 2 - 1) * 0.0004);
  return fadeEnds(out, sr, 0.002, 0.1) as Float32Array<ArrayBuffer>;
};

const eaterClick: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.1));
  const N = out.length;
  const exc = new Float32Array(N);
  const knock = new Float32Array(N);
  // a run of clicks: quickening, then catching on itself and stopping
  const n = 7 + Math.floor(r() * 5);
  let t = 0.02;
  for (let k = 0; k < n; k++) {
    const a = 0.55 + 0.45 * r();
    addTick(exc, sr, r, t, 0.00025, a);
    addPulse(knock, sr, t, 0.003, 0.5 * a);
    const u = k / n;
    t += 0.035 + 0.11 * Math.abs(u - 0.55) + 0.025 * r();
    // a double click now and then (the throat catching)
    if (r() < 0.3) addTick(exc, sr, r, t - 0.012, 0.0002, 0.5 * a);
  }
  const throat = new ModeBank([[720, 0.012, 1], [1340, 0.008, 0.8], [2050, 0.006, 0.55], [2900, 0.004, 0.35]], sr);
  const body = new ModeBank([[140, 0.03, 1], [260, 0.02, 0.5]], sr);
  const air = new Biquad('bandpass', sr, 1600, 0.9);
  for (let i = 0; i < N; i++) {
    const tt = i / sr;
    const breath = Math.sin(Math.PI * Math.min(1, tt / 1.05)) * 0.012;
    out[i] = throat.run(exc[i]) * 1.4 + softClip(body.run(knock[i]) * 1.2, 1.2) + air.run(r() * 2 - 1) * breath;
  }
  return fadeEnds(out, sr, 0.001, 0.1) as Float32Array<ArrayBuffer>;
};

// ---- the lunge as a body (2.7's near misses): the crash, the skid, her coat ----

/** A heavy body thrown into something: the hit (a low wallop with a crack of bone in it), the slump, a groan of what it hit. */
const bodySlam: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.2));
  const N = out.length;
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.004, 0.012, 3.2);
  addTick(exc, sr, r, 0.006, 0.0015, 1.2);
  // the slump: the body folding down at the foot of it, then a limb's knock
  addPulse(exc, sr, 0.19, 0.02, 1.0);
  addPulse(exc, sr, 0.33, 0.012, 0.5);
  const body = new ModeBank([[42, 0.16, 1], [71, 0.12, 0.8], [118, 0.08, 0.55], [233, 0.04, 0.3], [410, 0.02, 0.18]], sr);
  const crack = new Biquad('bandpass', sr, 1800, 0.9);
  const groan = new ModeBank([[160, 0.5, 0.25], [337, 0.4, 0.2], [611, 0.3, 0.12]], sr);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const wc = t < 0.06 ? Math.exp(-t / 0.012) : 0;
    out[i] = softClip(body.run(exc[i]) * 2.2, 1.5) + crack.run(n) * wc * 0.8 + groan.run(i < sr * 0.02 ? exc[i] : 0) * 0.6;
  }
  return fadeEnds(out, sr, 0.0005, 0.3) as Float32Array<ArrayBuffer>;
};

/** Its claws skidding on the wet road: nails dragged through grit and water, the body's slap and slither under it. */
const clawSkid: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.3));
  const N = out.length;
  const exc = new Float32Array(N);
  // four nails each stick-slipping on the tarmac, slowing as it slows
  for (let k = 0; k < 4; k++) {
    let t = 0.01 + 0.01 * k;
    while (t < 0.95) {
      addTick(exc, sr, r, t, 0.00015, 0.4 * (1 - t));
      t += (1 / (420 + 160 * k + 120 * r())) * (1 + 2.2 * t);
    }
  }
  addPulse(exc, sr, 0.0, 0.01, 1.6);
  const grit = new Biquad('bandpass', sr, 2600, 1.1);
  const hiss = new Biquad('bandpass', sr, 3400, 0.7);
  const slap = new ModeBank([[60, 0.08, 1], [120, 0.05, 0.5]], sr);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const w = Math.min(1, t / 0.02) * (1 - smooth(0.7, 1.05, t));
    out[i] = grit.run(exc[i]) * 1.6 + hiss.run(r() * 2 - 1) * w * 0.25 * (1 - 0.6 * t) + softClip(slap.run(i < sr * 0.03 ? exc[i] : 0) * 1.4, 1.2);
  }
  return fadeEnds(out, sr, 0.0005, 0.2) as Float32Array<ArrayBuffer>;
};

/** Her coat caught and torn: the cloth snatched taut, then a ripping run of fibres letting go. */
const coatRip: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.6));
  const N = out.length;
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.003, 0.006, 0.9);
  // the tear: fibres snapping, dense then thinning
  for (let t = 0.05; t < 0.36; t += 0.0015 + 0.004 * r() * (t / 0.36)) addTick(exc, sr, r, t, 0.0001, 0.6 + 0.4 * r());
  const cloth = new Biquad('bandpass', sr, 1400, 0.7);
  const fibre = new Biquad('highpass', sr, 2500, 0.7);
  const snatch = new Biquad('bandpass', sr, 500, 1.0);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const w = smooth(0.04, 0.07, t) * (1 - smooth(0.3, 0.4, t));
    out[i] = fibre.run(exc[i]) * 1.4 + cloth.run(n) * w * 0.5 + snatch.run(i < sr * 0.03 ? exc[i] : 0) * 0.9;
  }
  return fadeEnds(out, sr, 0.0005, 0.12) as Float32Array<ArrayBuffer>;
};

const RENDER: Record<ChaseFoleyName, Render> = {
  yankHit, wetTear, riseWhine, heartSlow, eaterHum, soulStatic, endHit, leahScream, metalDrop,
  eaterStep, eaterBreath, eaterShriek, clawSwipe, clawMetal, clawBrick, barrierCrash, fenceBurst, lampPop, heartBeat, eaterClick,
  bodySlam, clawSkid, coatRip,
};
