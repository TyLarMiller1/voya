import type { AudioPlaceholder, Surface } from '../data/schema';

/**
 * Generated stand-in sounds.
 *
 * 1. makePlaceholderBuffer: the generic tone/noise placeholders described in
 *    assets.json, rendered once in JS into AudioBuffers (loops are seamless).
 * 2. Footsteps: a small physically-flavoured synth per surface, rendered in
 *    plain JS (deterministic, synchronous, no OfflineAudioContext needed) into
 *    a bank of variants, so no two consecutive steps sound the same:
 *      concrete  heel tap + dull body thump, then a gritty toe scuff
 *      wood      hollow modal knock (decaying board resonances), a second
 *                board under the toe, sometimes a stick-slip creak
 *      water     slap, rising splash, displaced-water slosh, bubble droplets
 * 3. Breathing: scheduled live with WebAudio nodes so its length and effort
 *    follow Leah's stamina continuously. Shaped noise through vocal-tract
 *    formants, inhale vs exhale shaped differently, a faint voiced "huh"
 *    when she is really gasping.
 * 4. Room tone: an almost subliminal bed (building rumble + air) that slowly
 *    swells, so "silence" has texture and true silence can be used as a scare.
 */

// ---------------------------------------------------------------------------
// generic placeholders (from assets.json)
// ---------------------------------------------------------------------------

/**
 * Optional placeholder fields read here beyond schema.ts's AudioPlaceholder
 * (read defensively, so older manifests and the current schema both work):
 *  - freqEnd   tone only. One-shot: exponential glide freq -> freqEnd across
 *              the duration. Loop: freq -> freqEnd -> freq once per loop on a
 *              raised-cosine curve (a siren wail), so the loop point is seamless.
 *  - lfoRate   amplitude wobble, Hz (loops round it to whole cycles per loop).
 *  - lfoDepth  0..1, how deep the wobble dips (default 0.3 when lfoRate is set).
 */
export interface PlaceholderExtras {
  freqEnd?: number;
  lfoRate?: number;
  lfoDepth?: number;
}

/** WebAudio's default lowpass/highpass Q (1 dB) as a linear Q, so levels match the old OfflineAudioContext render. */
const WEBAUDIO_DEFAULT_Q = Math.pow(10, 1 / 20);

/** PolyBLEP residual: removes most of the aliasing from a naive saw/square step. */
function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

/**
 * Render a manifest placeholder (tone/noise) into an AudioBuffer, in plain JS.
 *
 * `loop` (the entry's loop flag) changes everything about the ends:
 *  - one-shots get a 5 ms attack and either an exponential decay (`decay`) or
 *    a 50 ms fade-out, as before;
 *  - loops get NO envelope. Tones are retuned by a hair so the loop holds a
 *    whole number of cycles (glide and LFO too), and every filter runs over
 *    the material twice and keeps the second pass, so filter state at the end
 *    matches the start. Noise is generated periodic for the same reason. The
 *    result has no seam at all: a 2 s hum loops at constant level.
 */
export async function makePlaceholderBuffer(ctx: BaseAudioContext, p: AudioPlaceholder | undefined, loop = false): Promise<AudioBuffer | null> {
  if (!p || p.kind === 'silence') return null;
  const x = p as AudioPlaceholder & PlaceholderExtras;
  const sr = ctx.sampleRate;
  const duration = Math.max(0.02, p.duration ?? 0.3);
  const N = loop ? Math.max(1, Math.round(sr * duration)) : Math.ceil(sr * duration);
  const sig = new Float32Array(N);
  const loopSec = N / sr;

  if (p.kind === 'noise') {
    for (let i = 0; i < N; i++) sig[i] = Math.random() * 2 - 1;
  } else {
    const f0 = Math.max(1, x.freq ?? 220);
    const f1 = x.freqEnd !== undefined && x.freqEnd > 0 ? x.freqEnd : f0;
    // instantaneous frequency per sample (cycles per sample)
    const inc = new Float32Array(N);
    let cycles = 0;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const f = loop ? f0 + (f1 - f0) * 0.5 * (1 - Math.cos(2 * Math.PI * u)) : f0 * Math.pow(f1 / f0, u);
      inc[i] = f / sr;
      cycles += inc[i];
    }
    // loops: a whole number of cycles, so the waveform's end meets its start
    const k = loop ? Math.max(1, Math.round(cycles)) / cycles : 1;
    const wave = x.wave ?? 'sine';
    let ph = 0;
    for (let i = 0; i < N; i++) {
      const dt = inc[i] * k;
      let v: number;
      if (wave === 'sawtooth') v = 2 * ph - 1 - polyBlep(ph, dt);
      else if (wave === 'square') v = (ph < 0.5 ? 1 : -1) + polyBlep(ph, dt) - polyBlep((ph + 0.5) % 1, dt);
      else if (wave === 'triangle') v = 1 - 4 * Math.abs(ph - 0.5);
      else v = Math.sin(2 * Math.PI * ph);
      sig[i] = v;
      ph += dt;
      if (ph >= 1) ph -= 1;
    }
  }

  // filters: loops are filtered twice round and keep the second (steady-state) pass
  const filters: Biquad[] = [];
  if (p.lowpass) filters.push(new Biquad('lowpass', sr, p.lowpass, WEBAUDIO_DEFAULT_Q));
  if (p.highpass) filters.push(new Biquad('highpass', sr, p.highpass, WEBAUDIO_DEFAULT_Q));
  if (filters.length) {
    const out = new Float32Array(N);
    for (let pass = loop ? 2 : 1; pass > 0; pass--) {
      for (let i = 0; i < N; i++) {
        let v = sig[i];
        for (const f of filters) v = f.run(v);
        out[i] = v;
      }
    }
    sig.set(out);
  }

  // level, envelope, wobble
  const peak = p.kind === 'noise' ? 0.5 : 0.3;
  let lfoRate = x.lfoRate && x.lfoRate > 0 ? x.lfoRate : 0;
  if (lfoRate && loop) lfoRate = Math.max(1, Math.round(lfoRate * loopSec)) / loopSec;
  const lfoDepth = Math.min(1, Math.max(0, x.lfoDepth ?? 0.3));
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    let g = peak;
    if (!loop) {
      if (t < 0.005) g *= t / 0.005;
      else if (p.decay !== undefined) g *= Math.exp(-(t - 0.005) / Math.max(0.005, p.decay / 3));
      else if (t > duration - 0.05) g *= Math.max(0, (duration - t) / 0.05);
    }
    // wobble dips from 1 to 1 - depth; it starts at the top, so a loop starts at full level
    if (lfoRate) g *= 1 - lfoDepth * 0.5 * (1 - Math.cos(2 * Math.PI * lfoRate * t));
    sig[i] *= g;
  }

  const buf = ctx.createBuffer(1, N, sr);
  buf.copyToChannel(sig, 0);
  return buf;
}

// ---------------------------------------------------------------------------
// tiny JS DSP kit
// ---------------------------------------------------------------------------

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

type BiquadKind = 'lowpass' | 'highpass' | 'bandpass';

/** RBJ cookbook biquad, transposed direct form II. Coefficients can be retuned mid-stream. */
class Biquad {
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
class Osc {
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
function env(t: number, attack: number, tau: number): number {
  if (t < 0) return 0;
  if (t < attack) return t / attack;
  return Math.exp(-(t - attack) / tau);
}

function normalise(out: Float32Array<ArrayBuffer>, peak: number): Float32Array<ArrayBuffer> {
  let m = 0;
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]));
  if (m > 0) {
    const k = peak / m;
    for (let i = 0; i < out.length; i++) out[i] *= k;
  }
  // 3 ms fade-out so a variant never ends in a click
  const fade = Math.min(out.length, 150);
  for (let i = 0; i < fade; i++) out[out.length - 1 - i] *= i / fade;
  return out;
}

const vary = (r: () => number, v: number, spread: number): number => v * (1 + (r() * 2 - 1) * spread);

// ---------------------------------------------------------------------------
// footsteps
// ---------------------------------------------------------------------------

/**
 * Relative peak level per surface, after normalisation. Concrete is soft-clipped
 * first (crest ~12 dB instead of ~18), so its lower peak carries the same energy
 * as before: walking peaks ~-16 dBFS instead of ~-10.
 */
const SURFACE_GAIN: Record<Surface, number> = { concrete: 0.55, wood: 0.95, water: 0.72 };

/** Drive of the soft clip on concrete steps: rounds off the first millisecond's click. */
const CONCRETE_DRIVE = 1.5;

/**
 * One footstep on a surface, as raw samples. `seed` picks the variation
 * (timing of heel-to-toe roll, resonance tuning, grit, droplets, creak).
 */
export function synthFootstep(surface: Surface, sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed * 7919 + (surface === 'concrete' ? 1 : surface === 'wood' ? 2 : 3));
  const noise = () => r() * 2 - 1;
  const len = Math.ceil(sr * (surface === 'water' ? 0.55 : surface === 'wood' ? 0.48 : 0.26));
  const out = new Float32Array(len);
  const roll = vary(r, 0.068, 0.4); // heel -> toe, seconds

  if (surface === 'concrete') {
    // heel: a dry tap and a dull, low body thump (pitch falls as the heel settles)
    const tap = new Biquad('bandpass', sr, vary(r, 1900, 0.15), 0.9);
    const knock = new Biquad('lowpass', sr, vary(r, 900, 0.2), 0.8);
    // the heel's hard rubber edge: a short bright "tack" on contact
    const tack = new Biquad('bandpass', sr, vary(r, 3200, 0.2), 1.5);
    const toeTap = new Biquad('bandpass', sr, vary(r, 2600, 0.15), 1.2);
    const scuff = new Biquad('bandpass', sr, vary(r, 2700, 0.2), 0.9);
    const gritHp = new Biquad('highpass', sr, 1800, 0.7);
    // shoe leather and concrete swallow the top end: keep it dull
    const dull = new Biquad('lowpass', sr, vary(r, 6500, 0.15), 0.7);
    const dull2 = new Biquad('lowpass', sr, 7500, 0.6);
    const f0 = vary(r, 115, 0.35);
    const thumpAmt = vary(r, 0.25, 0.35);
    // (tack and tap were halved/trimmed in round 3: the old step was all click, peaks 15 dB over its body)
    const tackAmt = vary(r, 0.4, 0.3);
    const thumpTau = vary(r, 0.026, 0.3);
    const knockAmt = vary(r, 0.9, 0.3);
    const tapAmt = vary(r, 1.0, 0.3);
    const scuffAmt = vary(r, 0.35, 0.4);
    let ph = r() * Math.PI;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = noise();
      let s = tap.run(n) * env(t, 0.0006, 0.006) * tapAmt;
      s += tack.run(n) * env(t, 0.0003, 0.003) * tackAmt;
      s += knock.run(n) * env(t, 0.001, 0.03) * knockAmt;
      const f = 70 + (f0 - 70) * Math.exp(-t / 0.02);
      ph += (2 * Math.PI * f) / sr;
      s += Math.sin(ph) * env(t, 0.002, thumpTau) * thumpAmt;
      // toe: a smaller tap, then the sole drags a little grit
      const tt = t - roll;
      s += toeTap.run(n) * env(tt, 0.0008, 0.004) * 0.6;
      const se = tt < 0 ? 0 : tt < 0.015 ? tt / 0.015 : Math.exp(-(tt - 0.015) / 0.035);
      s += scuff.run(n) * se * scuffAmt;
      const grit = r() < 0.004 ? noise() * 4 : 0;
      s += gritHp.run(grit) * se * 0.35;
      out[i] = dull2.run(dull.run(s));
    }
    // tame the contact click without touching the body: normalise, then a gentle tanh
    normalise(out, 1);
    const k = 1 / Math.tanh(CONCRETE_DRIVE);
    for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * CONCRETE_DRIVE) * k;
  } else if (surface === 'wood') {
    // hollow knock: a few board modes ring and die quickly
    const modes: Array<[number, number, number]> = [
      [vary(r, 165, 0.1), 0.085, 0.6],
      [vary(r, 395, 0.08), 0.05, 0.75],
      [vary(r, 730, 0.08), 0.03, 0.5],
      [vary(r, 1160, 0.08), 0.017, 0.3],
    ];
    const toeShift = vary(r, 1.12, 0.05); // the toe lands on a neighbouring board
    const heel = modes.map(([f]) => new Osc(f, sr));
    const toe = modes.map(([f]) => new Osc(f * toeShift, sr));
    const taus = modes.map((m) => m[1]);
    const amps = modes.map((m) => m[2]);
    const click = new Biquad('bandpass', sr, vary(r, 3000, 0.15), 1);
    // dry plank surface: a short bright crackle as the heel bites the grain
    const grain = new Biquad('bandpass', sr, vary(r, 3300, 0.2), 0.8);
    const grainAmt = vary(r, 1.8, 0.3);
    const creaking = r() < 0.45;
    const creakStart = 0.05 + r() * 0.08;
    const creakLen = 0.16 + r() * 0.16;
    const creakF1 = new Biquad('bandpass', sr, vary(r, 950, 0.15), 5);
    const creakF2 = new Biquad('bandpass', sr, vary(r, 1750, 0.15), 6);
    const creakBase = vary(r, 95, 0.25);
    let creakPh = 0;
    let wander = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const tt = t - roll;
      const n = noise();
      let s = click.run(n) * (env(t, 0.0005, 0.003) + 0.4 * env(tt, 0.0005, 0.003)) * 1.2;
      s += grain.run(n) * (env(t, 0.0008, 0.008) + 0.5 * env(tt, 0.0008, 0.0065)) * grainAmt;
      for (let m = 0; m < modes.length; m++) {
        s += heel[m].next() * env(t, 0.001, taus[m]) * amps[m];
        if (tt >= 0) s += toe[m].next() * env(tt, 0.001, taus[m] * 0.8) * amps[m] * 0.38;
      }
      if (creaking) {
        // stick-slip: an irregular pulse train through two narrow "wood" resonances
        const ct = t - creakStart;
        if (ct > 0 && ct < creakLen) {
          wander += (noise() * 0.02 - wander * 0.001);
          const f = creakBase * (1 + 0.5 * Math.sin((ct / creakLen) * Math.PI) + wander);
          creakPh += f / sr;
          let pulse = 0;
          if (creakPh >= 1) {
            creakPh -= 1;
            pulse = 0.5 + r() * 0.5;
          }
          const ce = Math.sin((ct / creakLen) * Math.PI);
          s += (creakF1.run(pulse) + creakF2.run(pulse) * 0.6) * ce * 0.9;
        } else {
          creakF1.run(0);
          creakF2.run(0);
        }
      }
      out[i] = s;
    }
  } else {
    // water: slap, splash rising in pitch, slosh, bubbles, the floor underneath
    // Every part varies widely (round 3: the old variants were within ~1 dB of each
    // other per band): how flat the foot lands (slap), how much water it throws
    // (splash level, rise, how high it climbs), when and how heavily the displaced
    // water comes back (slosh), and anything from 3 to 14 droplets.
    const slap = new Biquad('bandpass', sr, vary(r, 1200, 0.25), 0.7);
    const slapAmt = vary(r, 1.0, 0.35);
    const splash = new Biquad('bandpass', sr, 800, 1.1);
    const splashAmt = vary(r, 0.9, 0.25);
    const splashRise = vary(r, 0.06, 0.35);
    const splashTop = vary(r, 2400, 0.3);
    const splashTau = vary(r, 0.09, 0.3);
    const slosh = new Biquad('lowpass', sr, vary(r, 340, 0.3), 0.9);
    const sloshStart = vary(r, 0.05, 0.6);
    const sloshAmt = vary(r, 0.9, 0.35);
    const sloshTau = vary(r, 0.15, 0.3);
    const drops: Array<[number, number, number, number]> = [];
    const nDrops = 3 + Math.floor(r() * 12);
    for (let d = 0; d < nDrops; d++) {
      // [start, life, startFreq, amp]: Minnaert bubbles chirp upwards as they close
      drops.push([0.02 + Math.pow(r(), 1.6) * 0.34, 0.012 + r() * 0.025, 650 + r() * 1700, 0.05 + r() * 0.15]);
    }
    const soften = new Biquad('lowpass', sr, vary(r, 6500, 0.2), 0.7);
    let ph = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = noise();
      if ((i & 31) === 0) splash.set(800 + splashTop * Math.min(1, t / splashRise) * Math.exp(-Math.max(0, t - splashRise) / 0.25), 1.1);
      let s = slap.run(n) * env(t, 0.0008, 0.008) * slapAmt;
      s += splash.run(n) * env(t, 0.008, splashTau) * splashAmt;
      s += slosh.run(n) * env(t - sloshStart, 0.06, sloshTau) * sloshAmt;
      ph += (2 * Math.PI * 90) / sr;
      s += Math.sin(ph) * env(t, 0.002, 0.02) * 0.25;
      out[i] = s;
    }
    for (const [st, life, f0, a] of drops) {
      const i0 = Math.floor(st * sr);
      const i1 = Math.min(len, i0 + Math.floor(life * 3 * sr));
      let dph = 0;
      for (let i = i0; i < i1; i++) {
        const dt = (i - i0) / sr;
        dph += (2 * Math.PI * f0 * (1 + 0.6 * (dt / life))) / sr;
        out[i] += Math.sin(dph) * env(dt, 0.001, life) * a;
      }
    }
    for (let i = 0; i < len; i++) out[i] = soften.run(out[i]);
    // peak normalising would flatten the splash variation: keep +-1.5 dB of it
    return normalise(out, 0.9 * SURFACE_GAIN.water * vary(r, 1, 0.18));
  }
  return normalise(out, 0.9 * SURFACE_GAIN[surface]);
}

/**
 * A small metal tick for stepping over an edge onto another surface (a kerb,
 * a platform's steel nosing): a band-passed click around 3.5 kHz and two
 * short, inharmonic rings.
 */
export function makeEdgeTick(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.ceil(sr * 0.09);
  const out = new Float32Array(len);
  const r = rng(0x71c);
  const bp = new Biquad('bandpass', sr, 3500, 2.2);
  const ring1 = new Osc(3480, sr);
  const ring2 = new Osc(5230, sr);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let s = bp.run(r() * 2 - 1) * env(t, 0.0003, 0.004) * 1.6;
    s += ring1.next() * env(t, 0.0005, 0.018) * 0.22;
    s += ring2.next() * env(t, 0.0005, 0.011) * 0.12;
    out[i] = s;
  }
  const data = normalise(out, 0.5);
  const buf = ctx.createBuffer(1, len, sr);
  buf.copyToChannel(data, 0);
  return buf;
}

export type FootstepBank = Record<Surface, AudioBuffer[]>;
export const SURFACES: readonly Surface[] = ['concrete', 'wood', 'water'];

/** One footstep variant as an AudioBuffer (a few ms of CPU). */
export function makeFootstepBuffer(ctx: BaseAudioContext, surface: Surface, seed: number): AudioBuffer {
  const data = synthFootstep(surface, ctx.sampleRate, seed);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data, 0);
  return buf;
}

/**
 * Fill a bank with `variants` footsteps per surface, one variant per macrotask,
 * so boot never stalls on a long task. Surfaces fill round-robin, so every
 * surface has a few variants almost at once. Returns the (filling) bank.
 */
export function makeFootstepBank(ctx: BaseAudioContext, variants = 8): FootstepBank {
  const bank = { concrete: [], wood: [], water: [] } as FootstepBank;
  let k = 0;
  const total = variants * SURFACES.length;
  const next = (): void => {
    if (k >= total) return;
    const s = SURFACES[k % SURFACES.length];
    bank[s].push(makeFootstepBuffer(ctx, s, Math.floor(k / SURFACES.length) + 1));
    k++;
    setTimeout(next, 0);
  };
  next();
  return bank;
}

// ---------------------------------------------------------------------------
// noise beds
// ---------------------------------------------------------------------------

/** Mono noise buffer. 'white' for breath, 'brown' for rumble, 'pink' for air. */
export function makeNoiseBuffer(ctx: BaseAudioContext, seconds: number, color: 'white' | 'pink' | 'brown', seed = 1): AudioBuffer {
  const len = Math.ceil(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  const r = rng(seed);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = r() * 2 - 1;
    if (color === 'white') d[i] = w;
    else if (color === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else {
      // Paul Kellet's economy pink filter
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
  }
  // crossfade the ends so the loop point is seamless
  const x = Math.min(len >> 2, Math.floor(ctx.sampleRate * 0.05));
  for (let i = 0; i < x; i++) {
    const k = i / x;
    d[i] = d[i] * k + d[len - x + i] * (1 - k);
  }
  return buf.length > x ? sliceBuffer(ctx, buf, len - x) : buf;
}

function sliceBuffer(ctx: BaseAudioContext, buf: AudioBuffer, length: number): AudioBuffer {
  const out = ctx.createBuffer(1, length, ctx.sampleRate);
  out.getChannelData(0).set(buf.getChannelData(0).subarray(0, length));
  return out;
}

// ---------------------------------------------------------------------------
// breathing
// ---------------------------------------------------------------------------

/** Breath level at the lowest audible effort (before the effort-dependent part). */
export const BREATH_FLOOR = 0.12;

export interface BreathOptions {
  kind: 'in' | 'out';
  /** Seconds, audible part. */
  duration: number;
  /** 0 calm .. 1 gasping. */
  intensity: number;
  /** 0..1, used for per-breath variation. */
  random?: () => number;
}

/**
 * Schedule one breath at `when` into `dest`. `noise` is a looping white-noise
 * buffer (shared). Works in a live AudioContext or an OfflineAudioContext.
 * Returns the time the breath ends.
 */
export function scheduleBreath(ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, when: number, o: BreathOptions): number {
  const r = o.random ?? Math.random;
  const v = (x: number, s: number) => x * (1 + (r() * 2 - 1) * s);
  const I = Math.min(1, Math.max(0, o.intensity));
  const dur = Math.max(0.15, v(o.duration, 0.08));
  const inhale = o.kind === 'in';
  const end = when + dur;

  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = inhale ? 520 : 260;

  // Two vocal-tract formants. Inhale: narrower, higher, airy "hhff" through
  // the teeth; exhale: open-mouthed "hahh", lower, wider, falling.
  const f1 = ctx.createBiquadFilter();
  const f2 = ctx.createBiquadFilter();
  f1.type = f2.type = 'bandpass';
  const F1 = v(inhale ? 1450 : 680, 0.06) * (1 + I * 0.15);
  const F2 = v(inhale ? 2900 : 1300, 0.06);
  f1.Q.value = inhale ? 1.4 : 1.0;
  f2.Q.value = inhale ? 2.2 : 1.5;
  f1.frequency.setValueAtTime(F1, when);
  f1.frequency.linearRampToValueAtTime(F1 * (inhale ? 1.18 : 0.88), end);
  f2.frequency.setValueAtTime(F2, when);
  f2.frequency.linearRampToValueAtTime(F2 * (inhale ? 1.08 : 0.92), end);
  const g2 = ctx.createGain();
  g2.gain.value = inhale ? 0.55 : 0.4;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400 + I * 3500; // calm breath is soft, gasps are bright

  const amp = ctx.createGain();
  // floor lifted (0.07 -> 0.12 in round 3) so the first breaths of a run clear the running steps
  const peak = v((BREATH_FLOOR + 0.58 * Math.pow(I, 1.1)) * (inhale ? 0.8 : 1), 0.12);
  const attack = dur * (inhale ? 0.5 : 0.16);
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(peak, when + attack);
  amp.gain.setTargetAtTime(0, when + attack, (dur - attack) / 3);

  src.connect(hp);
  hp.connect(f1);
  hp.connect(f2);
  f2.connect(g2);
  f1.connect(lp);
  g2.connect(lp);
  lp.connect(amp);
  amp.connect(dest);
  const offset = r() * Math.max(0, noise.duration - dur - 0.1);
  src.start(when, offset);
  src.stop(end + 0.15);

  // Gasping: a faint voiced "huh" under the air (exhale), a catch on the inhale.
  const voicedAmt = inhale ? Math.max(0, I - 0.75) * 0.25 : Math.max(0, I - 0.45) * 0.22;
  let osc: OscillatorNode | null = null;
  if (voicedAmt > 0.001) {
    osc = ctx.createOscillator();
    osc.type = 'triangle';
    const p = v(inhale ? 245 : 195, 0.05);
    osc.frequency.setValueAtTime(p, when);
    osc.frequency.exponentialRampToValueAtTime(p * (inhale ? 1.06 : 0.85), end);
    const vlp = ctx.createBiquadFilter();
    vlp.type = 'lowpass';
    vlp.frequency.value = 900;
    const vg = ctx.createGain();
    const vAttack = dur * (inhale ? 0.3 : 0.1);
    vg.gain.setValueAtTime(0, when);
    vg.gain.linearRampToValueAtTime(voicedAmt * peak, when + vAttack);
    vg.gain.setTargetAtTime(0, when + vAttack, dur * (inhale ? 0.12 : 0.2));
    osc.connect(vlp);
    vlp.connect(vg);
    vg.connect(dest);
    osc.start(when);
    osc.stop(end + 0.15);
  }
  src.onended = () => {
    amp.disconnect();
    osc?.disconnect();
  };
  return end;
}

// ---------------------------------------------------------------------------
// room tone
// ---------------------------------------------------------------------------

export interface RoomTone {
  /** Connect this to a bus; its gain is the room tone level. */
  readonly output: GainNode;
  stop(): void;
}

/**
 * A quiet, slowly breathing bed: a building's low rumble plus distant air.
 * Sits around -46 dBFS RMS at full volume, below conscious notice, which is the
 * point: when it is cut, the room goes *dead* silent.
 */
export function createRoomTone(ctx: BaseAudioContext): RoomTone {
  const output = ctx.createGain();
  output.gain.value = 0;

  const rumble = ctx.createBufferSource();
  rumble.buffer = makeNoiseBuffer(ctx, 6, 'brown', 11);
  rumble.loop = true;
  const rlp = ctx.createBiquadFilter();
  rlp.type = 'lowpass';
  rlp.frequency.value = 170;
  rlp.Q.value = 0.6;
  const rg = ctx.createGain();
  rg.gain.value = 0.024;

  const air = ctx.createBufferSource();
  air.buffer = makeNoiseBuffer(ctx, 5, 'pink', 23);
  air.loop = true;
  const abp = ctx.createBiquadFilter();
  abp.type = 'bandpass';
  abp.frequency.value = 900;
  abp.Q.value = 0.45;
  const ag = ctx.createGain();
  ag.gain.value = 0.0026;

  // slow swells, at unrelated rates so the bed never audibly loops
  const swell = ctx.createGain();
  swell.gain.value = 1;
  const lfo1 = ctx.createOscillator();
  lfo1.frequency.value = 0.047;
  const lfo1g = ctx.createGain();
  lfo1g.gain.value = 0.3;
  lfo1.connect(lfo1g).connect(swell.gain);
  const lfo2 = ctx.createOscillator();
  lfo2.frequency.value = 0.13;
  const lfo2g = ctx.createGain();
  lfo2g.gain.value = 45;
  lfo2.connect(lfo2g).connect(rlp.frequency);

  rumble.connect(rlp).connect(rg).connect(swell);
  air.connect(abp).connect(ag).connect(swell);
  swell.connect(output);
  const t = ctx.currentTime;
  for (const s of [rumble, air, lfo1, lfo2]) s.start(t);
  return {
    output,
    stop() {
      for (const s of [rumble, air, lfo1, lfo2]) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      }
      output.disconnect();
    },
  };
}

// ---------------------------------------------------------------------------
// reverb impulse responses
// ---------------------------------------------------------------------------

export interface ReverbIROptions {
  /** Seconds for the tail to fall 60 dB. */
  rt60: number;
  /** Corner (Hz) of the high roll-off at the start of the tail; it darkens as the tail decays. Default 4000. */
  brightness?: number;
  seed?: number;
}

/**
 * A synthetic room: two decorrelated channels of exponentially decaying noise
 * (-60 dB at rt60) through a 12 dB/oct low-pass that starts near `brightness`
 * and closes towards a third of it by rt60 (walls and air eat the highs
 * first), a gentle high-pass so it never booms, and a handful of discrete
 * early reflections in the first ~35 ms. The pre-delay is NOT baked in (the
 * caller's DelayNode does it, so one IR serves any pre-delay).
 *
 * Each channel is scaled to unit energy, so a send of `s` gives a tail whose
 * energy is s^2 times the dry sound's: 0.18 -> -15 dB, 0.3 -> -10.5 dB.
 */
export function synthReverbIR(sr: number, o: ReverbIROptions): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const rt60 = Math.min(4, Math.max(0.1, o.rt60));
  const len = Math.ceil(sr * (rt60 * 1.05 + 0.04));
  const bright = o.brightness ?? 4000;
  const chans: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(len), new Float32Array(len)];
  for (let c = 0; c < 2; c++) {
    const r = rng((o.seed ?? 0x2eb) * 31 + c * 977 + Math.round(rt60 * 1000));
    const out = chans[c];
    const decay = -6.9078 / rt60; // ln(10^-3) per second: -60 dB at rt60
    // early reflections: 7 taps between 4 and 38 ms, falling off, random sign
    for (let k = 0; k < 7; k++) {
      const t = 0.004 + Math.pow(r(), 0.8) * 0.034;
      const i = Math.floor(t * sr);
      out[i] += (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5) * 3 * Math.exp(decay * t * 2);
    }
    // diffuse tail, fading in over the first ~20 ms as the reflections thicken
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const onset = t < 0.02 ? t / 0.02 : 1;
      out[i] += (r() * 2 - 1) * Math.exp(decay * t) * onset;
    }
    // time-varying 2-pole low-pass (two one-poles) plus a one-pole high-pass at ~110 Hz
    let l1 = 0;
    let l2 = 0;
    let hpPrev = 0;
    let hpOut = 0;
    const hpA = Math.exp((-2 * Math.PI * 110) / sr);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const fc = bright * Math.pow(1 / 3, Math.min(1, t / rt60));
      const a = Math.exp((-2 * Math.PI * fc) / sr);
      l1 = (1 - a) * out[i] + a * l1;
      l2 = (1 - a) * l1 + a * l2;
      hpOut = hpA * (hpOut + l2 - hpPrev);
      hpPrev = l2;
      out[i] = hpOut;
    }
    // unit energy, and a short fade so the tail never ends on a step
    let e = 0;
    for (let i = 0; i < len; i++) e += out[i] * out[i];
    const k = e > 0 ? 1 / Math.sqrt(e) : 0;
    const fade = Math.min(len, Math.floor(sr * 0.05));
    for (let i = 0; i < len; i++) out[i] *= k * (i >= len - fade ? (len - i) / fade : 1);
  }
  return chans;
}

/** synthReverbIR as a stereo AudioBuffer (for a ConvolverNode with normalize = false). */
export function makeReverbIR(ctx: BaseAudioContext, o: ReverbIROptions): AudioBuffer {
  const [l, r] = synthReverbIR(ctx.sampleRate, o);
  const buf = ctx.createBuffer(2, l.length, ctx.sampleRate);
  buf.copyToChannel(l, 0);
  buf.copyToChannel(r, 1);
  return buf;
}

// ---------------------------------------------------------------------------
// wading
// ---------------------------------------------------------------------------

export interface WadeDrag {
  /** Connect to a bus (and a reverb send). */
  readonly output: GainNode;
  /**
   * Drive it every frame: `level` 0..1 (how hard the legs push through the
   * water, i.e. speed) and `surge` 0..1 (where in the stride: the leg drives
   * forward mid-stride and the water swells, then eases as the foot plants).
   */
  set(level: number, surge: number, when: number): void;
  stop(): void;
}

/**
 * A looping "drag" bed for wading: low, churning water (pink noise through a
 * slowly wandering band that opens with effort, plus a narrow gurgle higher
 * up), swelling with each stride under the footsteps. Silent at rest.
 */
export function createWadeDrag(ctx: BaseAudioContext): WadeDrag {
  const output = ctx.createGain();
  output.gain.value = 0;
  const src = ctx.createBufferSource();
  src.buffer = makeNoiseBuffer(ctx, 4, 'pink', 41);
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 420;
  bp.Q.value = 0.9;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1400;
  // a slow wobble of the band: the water never churns the same way twice
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.37;
  const lfoG = ctx.createGain();
  lfoG.gain.value = 90;
  lfo.connect(lfoG).connect(bp.frequency);
  const bp2 = ctx.createBiquadFilter();
  bp2.type = 'bandpass';
  bp2.frequency.value = 1150;
  bp2.Q.value = 3;
  const g2 = ctx.createGain();
  g2.gain.value = 0;
  src.connect(bp).connect(lp).connect(output);
  src.connect(bp2).connect(g2).connect(output);
  const t0 = ctx.currentTime;
  src.start(t0, Math.random() * 3);
  lfo.start(t0);
  return {
    output,
    set(level: number, surge: number, when: number) {
      const L = Math.min(1, Math.max(0, level));
      output.gain.setTargetAtTime(WADE_GAIN * L * (0.55 + 0.45 * surge), when, 0.06);
      lp.frequency.setTargetAtTime(900 + 1600 * L * (0.6 + 0.4 * surge), when, 0.08);
      g2.gain.setTargetAtTime(0.35 * L * surge, when, 0.05);
    },
    stop() {
      try {
        src.stop();
        lfo.stop();
      } catch {
        /* already stopped */
      }
      output.disconnect();
    },
  };
}

/** Wade drag level at full effort (pink noise is ~-15 dBFS RMS before the band filter). */
const WADE_GAIN = 0.22;
