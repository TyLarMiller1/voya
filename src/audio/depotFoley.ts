import { addPulse, addTick, Biquad, Drift, fadeEnds, levelSoft, ModeBank, OnePole, rng, softClip, TWO_PI } from './dsp';

/**
 * Depot Nine (2.6) placeholders, procedural in the manner of recordingFoley.ts (assets.json
 * `{ "kind": "synth", "synth": "<name>" }`, dispatched by placeholderAudio.synthNamed), levelled
 * on the K-weighted meter (DEPOT_LEVELS), deterministic per name.
 *
 *  - peterRing: Peter's ringtone, the one his phone always played: a cheap handset's polyphonic
 *    tune (a bright little four-bar figure in square and pulse voices) through a phone speaker
 *    the size of a coin (band 700 Hz-6 kHz, rattle on the loud notes), then a rest. Nothing like
 *    the landline's bell (sfx.phone.ring): the player knows it is his. A loop of DEPOT_RING_SEC,
 *    the tune in its first DEPOT_RING_TUNE s and the rest silent (the loop point is in the rest).
 *  - phoneShutter: her phone's camera: the fake shutter a phone plays (a two-part click with a
 *    tiny spring ring), no flash.
 *  - badgeBeep: the side door's card reader taking Peter's badge: a short square chirp, a second
 *    higher one, the lock's solenoid clunking back in the frame.
 *  - eaterUnfold: what unfolds behind her: a wet, splintering stretch (joints cracking in a
 *    sequence that speeds up, a low tearing groan under it), over in ~1.6 s. Under the sting.
 *
 * Unreal: the rendered WAVs (`npm run audio:placeholders`) are the SoundWave sources.
 */

/** [K-weighted target LUFS on the buffer, 'M' (loudest 400 ms) or 'S' (loudest 3 s), peak ceiling dBFS]. */
export type DepotLevel = readonly [number, 'M' | 'S', number];

export const DEPOT_LEVELS = {
  peterRing: [-17, 'M', -6],
  phoneShutter: [-27, 'M', -9],
  badgeBeep: [-24, 'M', -8],
  eaterUnfold: [-16, 'M', -5],
} as const satisfies Record<string, DepotLevel>;

export type DepotName = keyof typeof DEPOT_LEVELS;

/** The ringtone's loop (s) and the share of it the tune takes (the rest is silence). */
export const DEPOT_RING_SEC = 3.2;
export const DEPOT_RING_TUNE = 2.25;

const SEEDS: Record<DepotName, number> = { peterRing: 0x2d01, phoneShutter: 0x2d02, badgeBeep: 0x2d03, eaterUnfold: 0x2d04 };

/** Render a depot synth by name (mono, `sr` Hz), or null for a name that is not one. */
export function synthDepot(name: string, sr: number): Float32Array<ArrayBuffer> | null {
  if (!(name in DEPOT_LEVELS)) return null;
  const n = name as DepotName;
  const x = RENDER[n](sr, rng(SEEDS[n]));
  const [lufs, by, ceilDb] = DEPOT_LEVELS[n];
  const out = levelSoft(x, sr, lufs, by, 10 ** (ceilDb / 20));
  if (n === 'peterRing') {
    // the rest is true silence: the loop point never clicks
    for (let i = Math.round(DEPOT_RING_TUNE * sr); i < out.length; i++) out[i] = 0;
  }
  return out;
}

type Render = (sr: number, r: () => number) => Float32Array<ArrayBuffer>;

const len = (sr: number, sec: number) => Math.round(sr * sec);

/** The tune: [start (16ths), length (16ths), semitones over A5]. 140 bpm 16ths, a hopeful little hook. */
const TUNE: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0], [1, 1, 3], [2, 1, 7], [3, 2, 12], [5, 1, 10], [6, 2, 7],
  [8, 1, 5], [9, 1, 7], [10, 1, 10], [11, 3, 12], [14, 1, 15], [15, 3, 14],
  [18, 1, 12], [19, 1, 10], [20, 2, 7],
];
const SIXTEENTH = 60 / 140 / 4;

const peterRing: Render = (sr) => {
  const out = new Float32Array(len(sr, DEPOT_RING_SEC));
  const speaker = new Biquad('bandpass', sr, 2600, 0.55);
  const hp = new Biquad('highpass', sr, 700, 0.8);
  const lp = new Biquad('lowpass', sr, 6000, 0.7);
  const cone = new ModeBank([[1150, 0.012, 1], [2900, 0.008, 0.6], [4400, 0.005, 0.35]], sr);
  for (const [s16, l16, semi] of TUNE) {
    const t0 = s16 * SIXTEENTH;
    const dur = l16 * SIXTEENTH * 0.86;
    const f = 880 * 2 ** (semi / 12);
    const i0 = Math.round(t0 * sr);
    const n = Math.round(dur * sr);
    let p1 = 0;
    let p2 = 0;
    for (let k = 0; k < n && i0 + k < out.length; k++) {
      const u = k / n;
      const env = Math.min(1, k / (0.004 * sr)) * (1 - 0.35 * u) * Math.min(1, (n - k) / (0.008 * sr));
      p1 += f / sr;
      if (p1 >= 1) p1 -= 1;
      p2 += (f * 0.5 * 1.003) / sr;
      if (p2 >= 1) p2 -= 1;
      // a square lead and a 25 % pulse an octave down: the cheap polyphonic chip
      const sq = p1 < 0.5 ? 1 : -1;
      const pu = p2 < 0.25 ? 1 : -0.33;
      out[i0 + k] += (sq * 0.55 + pu * 0.3) * env;
    }
  }
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    // the coin speaker: a narrow band, its cone ringing, rattling on the loud notes
    const b = speaker.run(s) + cone.run(s * 0.05);
    out[i] = lp.run(hp.run(softClip(b * 1.6, 2.2)));
  }
  return out as Float32Array<ArrayBuffer>;
};

const phoneShutter: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.32));
  const exc = new Float32Array(out.length);
  // the shutter's two halves 70 ms apart, the second softer; a tick of the "mirror" between
  addPulse(exc, sr, 0.004, 0.00025, 1);
  addTick(exc, sr, r, 0.03, 0.0003, 0.25);
  addPulse(exc, sr, 0.074, 0.0003, 0.7);
  const body = new ModeBank([[2300, 0.02, 1], [3700, 0.014, 0.6], [5600, 0.008, 0.4], [1400, 0.03, 0.3]], sr);
  for (let i = 0; i < out.length; i++) out[i] = body.run(exc[i]) + exc[i] * 0.3;
  const hp = new Biquad('highpass', sr, 600, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = hp.run(out[i]);
  return fadeEnds(out, sr, 0.0005, 0.06) as Float32Array<ArrayBuffer>;
};

const badgeBeep: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.75));
  // two chirps: the read, then the accept a fifth up
  const chirps: ReadonlyArray<readonly [number, number, number]> = [[0.0, 0.09, 2200], [0.12, 0.13, 3300]];
  for (const [a, d, f] of chirps) {
    const i0 = Math.round(a * sr);
    const n = Math.round(d * sr);
    let ph = 0;
    for (let k = 0; k < n; k++) {
      ph += f / sr;
      if (ph >= 1) ph -= 1;
      const env = Math.min(1, k / (0.002 * sr)) * Math.min(1, (n - k) / (0.004 * sr));
      out[i0 + k] += (ph < 0.5 ? 0.5 : -0.5) * env;
    }
  }
  const bp = new Biquad('bandpass', sr, 2600, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = bp.run(out[i]);
  // the strike's solenoid letting go: a dull steel clunk in the frame
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.36, 0.003, 1.6);
  addTick(exc, sr, r, 0.37, 0.0006, 0.3);
  const frame = new ModeBank([[180, 0.06, 1], [410, 0.04, 0.7], [960, 0.02, 0.4], [2100, 0.01, 0.2]], sr);
  for (let i = 0; i < out.length; i++) out[i] += frame.run(exc[i]) * 0.9;
  return fadeEnds(out, sr, 0.0005, 0.08) as Float32Array<ArrayBuffer>;
};

const eaterUnfold: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.7));
  const N = out.length;
  // cracks: a joint letting go, then faster ones, then a run of small splinters
  const exc = new Float32Array(N);
  let t = 0.02;
  let gap = 0.21;
  while (t < 1.25) {
    addPulse(exc, sr, t, 0.0012 + 0.002 * r(), 0.6 + 0.6 * r());
    addTick(exc, sr, r, t + 0.004, 0.0004, 0.4);
    t += gap * (0.7 + 0.6 * r());
    gap = Math.max(0.035, gap * 0.8);
  }
  const bone = new ModeBank([[340, 0.03, 1], [760, 0.02, 0.7], [1500, 0.012, 0.5], [2900, 0.006, 0.3]], sr);
  // the groan: a low tearing stretch rising from 55 to 90 Hz, rough with noise
  const tear = new Biquad('bandpass', sr, 260, 2.2);
  const lp = new Biquad('lowpass', sr, 3200, 0.7);
  const rough = new Drift(r, 30, sr);
  const wet = new OnePole(900, sr);
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const u = i / N;
    const f = 55 + 35 * u * u;
    ph += (TWO_PI * f) / sr;
    const sw = Math.min(1, u / 0.2) * Math.min(1, (1 - u) / 0.25);
    const g = (Math.sin(ph) + 0.4 * Math.sin(2.02 * ph)) * (0.7 + 0.6 * rough.next());
    const n = r() * 2 - 1;
    const s = g * 0.5 * sw + tear.run(n) * 0.5 * sw + bone.run(exc[i]) * 1.1 + wet.run(n) * 0.25 * sw;
    out[i] = lp.run(s);
  }
  return fadeEnds(out, sr, 0.002, 0.2) as Float32Array<ArrayBuffer>;
};

const RENDER: Record<DepotName, Render> = { peterRing, phoneShutter, badgeBeep, eaterUnfold };
