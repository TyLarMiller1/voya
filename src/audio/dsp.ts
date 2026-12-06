/**
 * Tiny deterministic JS DSP kit shared by the procedural placeholder sounds
 * (placeholderAudio.ts, foley.ts): seeded PRNG, RBJ biquads, resonators and
 * modal banks, envelopes, BS.1770 K-weighted level helpers, loop crossfades.
 * Pure functions on Float32Arrays, no WebAudio: everything renders the same in
 * the browser, in the unit tests and in node (scripts/render-placeholders.mjs).
 */

export const TWO_PI = 2 * Math.PI;

/** Seeded PRNG (mulberry32): the same seed always gives the same step. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BiquadKind = 'lowpass' | 'highpass' | 'bandpass';

/** RBJ cookbook biquad, transposed direct form II. Coefficients can be retuned mid-stream. */
export class Biquad {
  private b0 = 1;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;

  constructor(
    private kind: BiquadKind,
    private sr: number,
    f: number,
    q: number,
  ) {
    this.set(f, q);
  }

  set(f: number, q: number): void {
    const w = (2 * Math.PI * Math.min(f, this.sr * 0.45)) / this.sr;
    const cw = Math.cos(w);
    const alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    let b0: number, b1: number, b2: number;
    if (this.kind === 'lowpass') {
      b0 = (1 - cw) / 2;
      b1 = 1 - cw;
      b2 = b0;
    } else if (this.kind === 'highpass') {
      b0 = (1 + cw) / 2;
      b1 = -(1 + cw);
      b2 = b0;
    } else {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
    }
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = (-2 * cw) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  run(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

/** Sine oscillator by complex rotation: two multiply-adds per sample instead of Math.sin. */
export class Osc {
  private re = 1;
  private im = 0;
  private c: number;
  private s: number;
  constructor(f: number, sr: number) {
    this.c = Math.cos((2 * Math.PI * f) / sr);
    this.s = Math.sin((2 * Math.PI * f) / sr);
  }
  next(): number {
    const out = this.im;
    const re = this.re * this.c - this.im * this.s;
    this.im = this.re * this.s + this.im * this.c;
    this.re = re;
    return out;
  }
}

/** Attack-then-exponential-decay envelope value at time t (s) after onset. */
export function env(t: number, attack: number, tau: number): number {
  if (t < 0) return 0;
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / tau);
}

/** Max RMS over any `win`-second window (pure helper; the scare's level test uses it). */
export function maxWindowRms(x: Float32Array, sr: number, win = 0.005): number {
  const w = Math.max(1, Math.round(sr * win));
  let acc = 0;
  let best = 0;
  for (let i = 0; i < x.length; i++) {
    acc += x[i] * x[i];
    if (i >= w) acc -= x[i - w] * x[i - w];
    if (i >= w - 1) best = Math.max(best, acc);
  }
  return Math.sqrt(Math.max(0, best) / w);
}

/** Scale so that the max RMS over `win` s is `target` (and the peak never passes `ceil`). */
export function levelTo(x: Float32Array<ArrayBuffer>, sr: number, win: number, target: number, ceil = 0.98): Float32Array<ArrayBuffer> {
  const r = maxWindowRms(x, sr, win);
  let k = r > 0 ? target / r : 1;
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  if (m * k > ceil) k = ceil / m;
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

/** Two-pole resonator (a decaying sine): an old telephone's bell gongs are a few of these, struck by the clapper. */
export class Resonator {
  private y1 = 0;
  private y2 = 0;
  private a1: number;
  private a2: number;
  constructor(f: number, tau: number, sr: number) {
    const rr = Math.exp(-1 / (tau * sr));
    this.a1 = 2 * rr * Math.cos((2 * Math.PI * f) / sr);
    this.a2 = -rr * rr;
  }
  run(x: number): number {
    const y = x + this.a1 * this.y1 + this.a2 * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** Equal-power crossfade of a render's last `x` samples (past `n`) into its first: a seamless loop of `n` samples. */
export function loopCrossfade(src: Float32Array, n: number, x: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(n);
  out.set(src.subarray(0, n));
  for (let i = 0; i < x; i++) {
    const k = (i + 0.5) / x;
    out[i] = src[i] * Math.sin((k * Math.PI) / 2) + src[n + i] * Math.cos((k * Math.PI) / 2);
  }
  return out;
}

/**
 * One body mode: a two-pole resonator whose impulse response is a unit-amplitude
 * decaying sine (input scaled by sin w), so a modal bank's amplitudes are the
 * modes' real levels whatever their frequency. Excite with impulses, contact
 * pulses or friction noise.
 */
export class Mode {
  private y1 = 0;
  private y2 = 0;
  private a1: number;
  private a2: number;
  private g: number;
  constructor(f: number, tau: number, sr: number) {
    const w = (TWO_PI * Math.min(f, sr * 0.45)) / sr;
    const rr = Math.exp(-1 / (Math.max(1e-4, tau) * sr));
    this.a1 = 2 * rr * Math.cos(w);
    this.a2 = -rr * rr;
    this.g = Math.sin(w);
  }
  run(x: number): number {
    const y = x * this.g + this.a1 * this.y1 + this.a2 * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

/** [frequency Hz, decay time constant s, amplitude] of one mode. */
export type ModeSpec = readonly [number, number, number];

/** A bank of body modes (a plate, a panel, a bell): run() sums them. */
export class ModeBank {
  private modes: Mode[];
  private amps: Float64Array;
  constructor(spec: readonly ModeSpec[], sr: number, scale = 1, tauScale = 1) {
    this.modes = spec.map(([f, tau]) => new Mode(f * scale, tau * tauScale, sr));
    this.amps = Float64Array.from(spec.map((m) => m[2]));
  }
  run(x: number): number {
    let s = 0;
    for (let i = 0; i < this.modes.length; i++) s += this.amps[i] * this.modes[i].run(x);
    return s;
  }
}

/** Contact time at which a pulse's `amp` is taken as written (0.5 ms). */
export const PULSE_REF_SEC = 0.0005;

/**
 * Add a half-sine contact force pulse (Hertzian contact: harder = shorter) of `dur` s at `at` s.
 * The impulse (area) is fixed by `amp` whatever the contact time: a softer, longer contact
 * only rolls the highs off (a mode above ~1/dur gets little), it never hits the low modes
 * harder. (Unnormalised, a 4 ms pulse put 8x the area into the body and buried every click
 * of the same sound 20-60 dB down.)
 */
export function addPulse(exc: Float32Array, sr: number, at: number, dur: number, amp: number): void {
  const a = Math.round(at * sr);
  const n = Math.max(1, Math.round(dur * sr));
  const g = (amp * Math.max(1, Math.round(PULSE_REF_SEC * sr))) / n;
  for (let i = 0; i < n && a + i < exc.length; i++) if (a + i >= 0) exc[a + i] += g * Math.sin((Math.PI * (i + 0.5)) / n);
}

/** Add a short noise tick (a hard click) of `dur` s, sharp attack and exponential fall. */
export function addTick(exc: Float32Array, sr: number, r: () => number, at: number, dur: number, amp: number): void {
  const a = Math.round(at * sr);
  const n = Math.max(1, Math.round(dur * sr));
  for (let i = 0; i < n * 4 && a + i < exc.length; i++) if (a + i >= 0) exc[a + i] += amp * (r() * 2 - 1) * Math.exp(-i / n);
}

/** Smooth seeded random drift in [0, 1] (cosine-interpolated value noise at `rate` points per second). */
export class Drift {
  private a: number;
  private b: number;
  private u = 0;
  private step: number;
  constructor(
    private r: () => number,
    rate: number,
    sr: number,
  ) {
    this.a = r();
    this.b = r();
    this.step = rate / sr;
  }
  next(): number {
    this.u += this.step;
    if (this.u >= 1) {
      this.u -= 1;
      this.a = this.b;
      this.b = this.r();
    }
    const k = 0.5 - 0.5 * Math.cos(Math.PI * this.u);
    return this.a + (this.b - this.a) * k;
  }
}

/** One-pole low-pass (cheap smoothing, pink-ish tilt of white noise). */
export class OnePole {
  private y = 0;
  private k: number;
  constructor(f: number, sr: number) {
    this.k = 1 - Math.exp((-TWO_PI * f) / sr);
  }
  run(x: number): number {
    this.y += this.k * (x - this.y);
    return this.y;
  }
}

/** tanh soft clip with unity small-signal gain at `drive` 1. */
export function softClip(x: number, drive: number): number {
  return Math.tanh(x * drive) / drive;
}

// ----- BS.1770 K-weighting at any sample rate (pyloudnorm's RBJ design, as the FEEL meter reads it) -----

type Coefs = [number, number, number, number, number];

function kShelf(sr: number): Coefs {
  const G = 4, Q = Math.SQRT1_2, fc = 1500;
  const A = 10 ** (G / 40), w0 = (TWO_PI * fc) / sr, alpha = Math.sin(w0) / (2 * Q), c = Math.cos(w0), sA = Math.sqrt(A);
  const a0 = A + 1 - (A - 1) * c + 2 * sA * alpha;
  return [
    (A * (A + 1 + (A - 1) * c + 2 * sA * alpha)) / a0,
    (-2 * A * (A - 1 + (A + 1) * c)) / a0,
    (A * (A + 1 + (A - 1) * c - 2 * sA * alpha)) / a0,
    (2 * (A - 1 - (A + 1) * c)) / a0,
    (A + 1 - (A - 1) * c - 2 * sA * alpha) / a0,
  ];
}

function kHighpass(sr: number): Coefs {
  const Q = 0.5, fc = 38;
  const w0 = (TWO_PI * fc) / sr, alpha = Math.sin(w0) / (2 * Q), c = Math.cos(w0);
  const a0 = 1 + alpha;
  return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - alpha) / a0];
}

/**
 * K-weighted loudness of a mono buffer heard in both ears (as the in-game meter
 * reads a centred sound): `M` the loudest `win`-second window (LUFS; a buffer
 * shorter than the window counts the silence after it, like a meter would),
 * `I` the mean over the whole buffer (ungated), in LUFS.
 */
export function kLoudness(x: Float32Array, sr: number, win = 0.4): { M: number; I: number } {
  const s = kShelf(sr), h = kHighpass(sr);
  let s1 = 0, s2 = 0, h1 = 0, h2 = 0;
  const w = Math.max(1, Math.round(win * sr));
  const p = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    // transposed direct form II, shelf then high-pass
    const y = s[0] * v + s1;
    s1 = s[1] * v - s[3] * y + s2;
    s2 = s[2] * v - s[4] * y;
    const z = h[0] * y + h1;
    h1 = h[1] * y - h[3] * z + h2;
    h2 = h[2] * y - h[4] * z;
    p[i + 1] = p[i] + 2 * z * z;
  }
  let best = 0;
  for (let i = Math.min(w, x.length); i <= x.length; i++) best = Math.max(best, (p[i] - p[Math.max(0, i - w)]) / w);
  const lu = (e: number) => (e > 0 ? -0.691 + 10 * Math.log10(e) : -200);
  return { M: lu(best), I: lu(p[x.length] / Math.max(1, x.length)) };
}

/**
 * Scale a buffer to a K-weighted target: `by` 'M' (its loudest `win` s: one-shots)
 * or 'S' (its loudest 3 s window: beds and loops). The peak never passes `ceil`
 * (linear); a sound that cannot reach its target under the ceiling stays under it.
 */
export function levelK(x: Float32Array<ArrayBuffer>, sr: number, lufs: number, by: 'M' | 'S' = 'M', ceil = 0.89, win = 0.4): Float32Array<ArrayBuffer> {
  const L = kLoudness(x, sr, by === 'S' ? 3 : win).M;
  let k = L > -199 ? 10 ** ((lufs - L) / 20) : 1;
  let m = 0;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  if (m * k > ceil) k = ceil / m;
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

/**
 * Level to a K-weighted target; where the peaks would pass the ceiling, round them
 * with a tanh soft limit (transparent below half the ceiling) and level again, so a
 * dense hiss or a click reaches its loudness without hard clipping. The result never
 * peaks over `ceil`; if it still cannot reach the target it stays under it.
 */
export function levelSoft(x: Float32Array<ArrayBuffer>, sr: number, lufs: number, by: 'M' | 'S', ceil: number): Float32Array<ArrayBuffer> {
  for (let it = 0; it < 4; it++) {
    levelK(x, sr, lufs, by, Infinity);
    let m = 0;
    for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
    if (m <= ceil) return x;
    for (let i = 0; i < x.length; i++) x[i] = ceil * Math.tanh(x[i] / ceil);
  }
  return levelK(x, sr, lufs, by, ceil);
}

/** Fade a one-shot's first `inSec` and last `outSec` (raised cosine), so it never clicks. */
export function fadeEnds(x: Float32Array, sr: number, inSec: number, outSec: number): Float32Array {
  const a = Math.min(x.length, Math.round(inSec * sr));
  for (let i = 0; i < a; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  const b = Math.min(x.length, Math.round(outSec * sr));
  for (let i = 0; i < b; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / b);
  return x;
}

/** Render `fill` over `sec` + `xsec` seconds and fold the tail into the head: a seamless `sec`-second loop. */
export function seamless(sr: number, sec: number, xsec: number, fill: (out: Float32Array<ArrayBuffer>) => void): Float32Array<ArrayBuffer> {
  const n = Math.round(sr * sec);
  const x = Math.round(sr * xsec);
  const out = new Float32Array(n + x);
  fill(out);
  return loopCrossfadeMatched(out, n, x);
}

/**
 * A loop crossfade that keeps the level constant whatever the material: the
 * normalised correlation rho of the head and the folded tail decides the law
 * (equal power for uncorrelated noise, equal gain for a hum that lines up, in
 * between for a mix): gains sin/cos divided by sqrt(1 + rho sin 2 theta). A plain
 * equal-power fade swells +3 dB on a coherent hum.
 */
export function loopCrossfadeMatched(src: Float32Array, n: number, x: number): Float32Array<ArrayBuffer> {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < x; i++) {
    ab += src[i] * src[n + i];
    aa += src[i] * src[i];
    bb += src[n + i] * src[n + i];
  }
  const rho = aa > 0 && bb > 0 ? Math.max(-0.5, Math.min(1, ab / Math.sqrt(aa * bb))) : 0;
  const out = new Float32Array(n);
  out.set(src.subarray(0, n));
  for (let i = 0; i < x; i++) {
    const th = (((i + 0.5) / x) * Math.PI) / 2;
    const gi = Math.sin(th), go = Math.cos(th);
    out[i] = (src[i] * gi + src[n + i] * go) / Math.sqrt(1 + rho * 2 * gi * go);
  }
  return out;
}
