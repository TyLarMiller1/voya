import { addPulse, addTick, Biquad, Drift, fadeEnds, levelSoft, ModeBank, type ModeSpec, OnePole, rng, seamless, softClip, TWO_PI } from './dsp';

/**
 * Procedural foley and ambience placeholders (assets.json `{ "kind": "synth",
 * "synth": "<name>" }`), the designed stand-ins until real recordings replace
 * them. Every sound is modelled from how the real one is made, then heard
 * through the demo's lo-fi chain:
 *  - impacts: a contact force pulse (half-sine, harder = shorter) into a bank of
 *    body modes (ModeBank: a door panel, a ceramic plate, a brass bell, a clock case);
 *  - creaks and slides: stick-slip friction, an irregular train of slip impulses
 *    whose rate follows the pressure, driving wood body modes;
 *  - water: Minnaert bubbles (rising-pitch decaying sines) after a tiny impact;
 *  - birds: FM chirp syllables with amplitude contours, species by syllable shape;
 *  - a child's giggle: a breathy glottal source through child formants;
 *  - beds: noise shaped by smooth seeded drift (gusts, passing cars, fading radio),
 *    rendered as seamless loops (seamless(): the tail crossfaded into the head),
 *    each long enough and irregular enough that its repeat is not heard.
 * All renders are deterministic (one seed per name), allocation-light (typed
 * arrays, a few filter objects) and levelled by FOLEY_LEVELS on the K-weighted
 * meter (dsp.kLoudness), matched to the placeholder each one replaced so every
 * scene's mix and the CLAUDE.md loudness table stay true. Unit-tested in
 * tests/foley.test.ts; 48 kHz reference WAVs: `npm run audio:placeholders`
 * (art/audio/placeholders/). Unreal: the WAVs are the SoundWave sources (SW_),
 * levelled the same way.
 */

/** [K-weighted target LUFS on the buffer, measured by 'M' (loudest 400 ms: one-shots) or 'S' (loudest 3 s: beds), peak ceiling dBFS]. */
export type FoleyLevel = readonly [number, 'M' | 'S', number];

/**
 * Level of every foley synth on its rendered buffer. Each target is the K-weighted
 * level of the tone/noise placeholder it replaced (so scene volumes and the mix
 * measured in play are unchanged), except where the FEEL review asked for a change:
 * doorStreet -25 M (L r2: measured at the output, 1.1b's door shutting was lost under the
 * street bed; now M ~-23 there, about a heavy step), clockTick +2 dB
 * (the dusk time skip was carried by an inaudible beep), shopHum +1.5 dB and with
 * 300 Hz-1 kHz content (the 1.2 bed vanished on laptop speakers); closetOpen -5.2 dB and
 * frontDoorOpen -4 dB (P.2's closet door and 1.1's front door landed at M -15.8 /
 * -17.1 at the output, within 3-4 LU of the dialogue anchor; now about a heavy step, M ~-21,
 * and the cut's own tone carries the accent); clockTick and clockTock (the tock, added r3)
 * soft-limited at -9 dBFS peak in the buffer (the dusk ticks rode the gameplay
 * ceiling at -5.3 dBFS, every peak the same; now each take's level shows). The gusting/variable
 * beds (winds, traffic, wires, the flat's city and room, the siren) are matched by their
 * integrated loudness in play, measured at the output against the old placeholders: a
 * short-term-max match had left them 1.2-3.9 LU quieter.
 */
export const FOLEY_LEVELS = {
  dropBright: [-25.1, 'M', -8],
  dropSoft: [-24.3, 'M', -8],
  drip: [-25.5, 'M', -8],
  trickle: [-22, 'M', -8],
  crackle: [-19.4, 'M', -4],
  birdChirp: [-23.7, 'M', -8],
  birdsMorning: [-9.5, 'M', -3],
  doorStreet: [-25, 'M', -6],
  doorCloset: [-34.8, 'M', -14],
  doorBack: [-30.6, 'M', -12],
  doorFront: [-36.1, 'M', -14],
  doorShop: [-38.4, 'M', -16],
  closetOpen: [-24.1, 'M', -12],
  frontDoorOpen: [-24.4, 'M', -10],
  creakBoard: [-19.8, 'M', -8],
  creakFloor: [-24, 'M', -7],
  handover: [-28.9, 'M', -9],
  tvOff: [-22.1, 'M', -6],
  tvFlicker: [-18.8, 'M', -6],
  tvRelay: [-27.8, 'M', -10],
  potLid: [-23.3, 'M', -10],
  patter: [-34.2, 'M', -13],
  clap: [-27.1, 'M', -6],
  giggle: [-22, 'M', -10],
  plates: [-21.7, 'M', -9],
  fridgeOpen: [-36.6, 'M', -18],
  photoTouch: [-30.7, 'M', -10],
  clockTick: [-24.9, 'M', -9],
  shopBell: [-17.6, 'M', -10],
  counterBell: [-23.3, 'M', -10],
  slide: [-26.5, 'M', -12],
  setDown: [-37.7, 'M', -17],
  switchClick: [-30.1, 'M', -9],
  dialDetent: [-24, 'M', -3],
  tuningLock: [-17.8, 'M', -6],
  suitBurst: [-15, 'M', -4],
  phoneBuzz: [-16.2, 'M', -8],
  mainsHum: [-15.7, 'S', -4],
  tubeBuzz: [-16.1, 'S', -5],
  rainDistant: [-18.4, 'S', -6],
  sirenDistant: [-9.2, 'S', -5.5],
  tvHiss: [-7.9, 'S', -2],
  tvHissFlat: [-8.2, 'S', -2],
  screenHiss: [-8.1, 'S', -2],
  radioStatic: [-8.9, 'S', -2],
  radioHiss: [-16.8, 'S', -6],
  tuningCarrier: [-12.6, 'S', -7],
  tvWarp: [-17.5, 'S', -6],
  endDrone: [-13.8, 'S', -4],
  windStreet: [-20.9, 'S', -6.1],
  windHouse: [-19.9, 'S', -6.5],
  wires: [-11.2, 'S', -2.8],
  trafficStreet: [-28.1, 'S', -12.8],
  trafficHouse: [-24.4, 'S', -10.5],
  trafficShop: [-20.2, 'S', -7],
  cityApt: [-19.9, 'S', -7.1],
  roomApt: [-23.7, 'S', -11.4],
  fridgeHum: [-14.1, 'S', -4],
  fridgeApt: [-14.7, 'S', -4],
  shopHum: [-15.2, 'S', -4],
  tvHum: [-18.3, 'S', -6],
  sizzle: [-9.1, 'S', -2],
  simmer: [-24.9, 'S', -10],
  // added after the rest: SEEDS follow this order, so new names go last and nothing else re-rolls
  clockTock: [-24.4, 'M', -9],
  suitWarn: [-22, 'M', -8],
  bottleDown: [-25.5, 'M', -11],
  // Phase 4: Leah's suit screen and the scare library (levels set against the CLAUDE.md loudness table in play)
  suitHum: [-21, 'S', -8],
  suitOn: [-21, 'M', -8],
  glassSlam: [-13, 'M', -3],
  stalkerStep: [-22, 'M', -7],
  arcBuzz: [-17, 'S', -5],
  knockSlow: [-21, 'M', -6],
  plugYank: [-27, 'M', -9],
  // Phase 7: the chase (music bed and its peak layer on the music bus; the vault and the squeeze's scrape)
  chaseBed: [-14, 'S', -4],
  chasePeak: [-15, 'S', -5],
  vaultHop: [-22, 'M', -7],
  shoulderScrape: [-27, 'M', -10],
  // 1.7's watch: one knock on the door, and one knuckle's tap
  knockOne: [-21, 'M', -6],
  knockTap: [-29, 'M', -12],
} as const satisfies Record<string, FoleyLevel>;

export type FoleyName = keyof typeof FOLEY_LEVELS;

/** Loop lengths (s) of the beds: long and uneven, so no two beds realign and none repeats audibly. */
export const FOLEY_LOOP_SEC: Partial<Record<FoleyName, number>> = {
  mainsHum: 7.3,
  tubeBuzz: 6.7,
  rainDistant: 11.3,
  sirenDistant: 9.4,
  tvHiss: 7.9,
  tvHissFlat: 8.6,
  screenHiss: 6.9,
  radioStatic: 8.3,
  radioHiss: 9.7,
  tuningCarrier: 6.1,
  tvWarp: 7.1,
  endDrone: 8,
  windStreet: 17.3,
  windHouse: 15.1,
  wires: 13.7,
  trafficStreet: 23.9,
  trafficHouse: 19.7,
  trafficShop: 21.1,
  cityApt: 22.3,
  roomApt: 10.9,
  fridgeHum: 9.1,
  fridgeApt: 11.7,
  shopHum: 8.9,
  tvHum: 8.42,
  sizzle: 7.7,
  simmer: 9.3,
  birdsMorning: 19.1,
  suitHum: 6.3,
  arcBuzz: 6.55,
  // the chase's two layers are bars of one tempo (CHASE_BPM): the peak is twice the bed, so
  // started together they stay locked (the bed plays twice under one pass of the peak)
  chaseBed: 9.6,
  chasePeak: 19.2,
};

const SEEDS: Record<FoleyName, number> = Object.fromEntries((Object.keys(FOLEY_LEVELS) as FoleyName[]).map((n, i) => [n, 0xf01e0 + i * 7919])) as Record<FoleyName, number>;

/** Render a foley synth by name (mono, `sr` Hz), or null for an unknown name. */
export function synthFoley(name: string, sr: number): Float32Array<ArrayBuffer> | null {
  if (!(name in FOLEY_LEVELS)) return null;
  const n = name as FoleyName;
  const r = rng(SEEDS[n]);
  const loop = FOLEY_LOOP_SEC[n] ?? 0;
  const x = RENDER[n](sr, r, loop);
  const [lufs, by, ceilDb] = FOLEY_LEVELS[n];
  return levelSoft(x, sr, lufs, by, 10 ** (ceilDb / 20));
}


type Render = (sr: number, r: () => number, loop: number) => Float32Array<ArrayBuffer>;

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

/** Sine of a phase in cycles by table lookup (4096 points, linear): the hot loops' oscillators. */
const SIN_TABLE = (() => {
  const t = new Float32Array(4097);
  for (let i = 0; i <= 4096; i++) t[i] = Math.sin((TWO_PI * i) / 4096);
  return t;
})();
function sn(ph: number): number {
  const x = (ph - Math.floor(ph)) * 4096;
  const i = x | 0;
  return SIN_TABLE[i] + (SIN_TABLE[i + 1] - SIN_TABLE[i]) * (x - i);
}

const len = (sr: number, s: number): number => Math.ceil(sr * s);
const rr = (r: () => number, a: number, b: number): number => a + (b - a) * r();
const LOOP_X = 0.6;

/** Run a buffer through a chain of biquads in place. */
function chain(x: Float32Array, ...f: Biquad[]): Float32Array {
  for (let i = 0; i < x.length; i++) {
    let v = x[i];
    for (let k = 0; k < f.length; k++) v = f[k].run(v);
    x[i] = v;
  }
  return x;
}

/** Excitation through a mode bank, added into `out` (gain g). */
function ring(out: Float32Array, exc: Float32Array, bank: ModeBank, g = 1): void {
  for (let i = 0; i < out.length; i++) out[i] += g * bank.run(exc[i]);
}

/**
 * A Minnaert bubble: a decaying sine whose pitch rises as the bubble reaches the
 * surface (f = f0 (1 + rise (1 - e^(-t/tau))): up to (1 + rise) x f0), after a tiny impact click. The sound of a drop.
 */
function addBubble(out: Float32Array, sr: number, at: number, f0: number, rise: number, tau: number, amp: number, click = 0.25): void {
  const a = Math.round(at * sr);
  const n = Math.min(out.length - a, Math.round(tau * 6 * sr));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f0 * (1 + rise * (1 - Math.exp(-t / tau)));
    ph += f / sr;
    const e = Math.exp(-t / tau) * Math.min(1, i / (sr * 0.0006));
    out[a + i] += amp * e * sn(ph);
  }
  // the impact: a 0.3 ms click
  const c = Math.round(sr * 0.0003);
  for (let i = 0; i < c * 3 && a + i < out.length; i++) out[a + i] += amp * click * Math.exp(-i / c) * (i % 2 ? -1 : 1);
}

/**
 * One FM chirp syllable: pitch from fA to fB along a curve (`bend` > 1 bows it
 * late, < 1 early), vibrato fmRate/fmDepth (fraction), a bell-shaped amplitude
 * contour peaking at `peak` (0..1 of the syllable), a weak 2nd harmonic (`h2`).
 */
function addChirp(out: Float32Array, sr: number, at: number, dur: number, fA: number, fB: number, amp: number, o: { bend?: number; fmRate?: number; fmDepth?: number; peak?: number; h2?: number } = {}): void {
  const a = Math.round(at * sr);
  const n = Math.min(out.length - a, Math.round(dur * sr));
  const bend = o.bend ?? 1, fmR = o.fmRate ?? 0, fmD = o.fmDepth ?? 0, pk = o.peak ?? 0.35, h2 = o.h2 ?? 0.08;
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const f = (fA + (fB - fA) * (bend === 1 ? u : Math.pow(u, bend))) * (fmD ? 1 + fmD * sn(fmR * (i / sr)) : 1);
    ph += f / sr;
    const q = u < pk ? sn(0.25 * (u / pk)) : sn(0.25 + 0.25 * ((u - pk) / (1 - pk)));
    const e = q * q;
    out[a + i] += amp * e * (sn(ph) + h2 * sn(2 * ph));
  }
}

interface CreakOpts {
  dur: number;
  /** slip rate (Hz) over the creak, u in 0..1 */
  rate: (u: number) => number;
  /** pressure 0..1 over the creak */
  press: (u: number) => number;
  /** timing jitter of each slip, fraction of a period (wood is irregular, a hinge pin regular) */
  jitter: number;
  modes: readonly ModeSpec[];
  /** friction grain (noise under the slips) */
  grain: number;
  tail?: number;
  at?: number;
}

/** Stick-slip friction: slip impulses at a pressure-driven rate exciting body modes (a board, a hinge, a sliding box). */
function addCreak(out: Float32Array, sr: number, r: () => number, o: CreakOpts, gain = 1): void {
  const a = Math.round((o.at ?? 0) * sr);
  const n = Math.round(o.dur * sr);
  let maxTau = 0;
  for (const m of o.modes) maxTau = Math.max(maxTau, m[1]);
  const tot = Math.min(out.length - a, n + Math.round(Math.max(o.tail ?? 0.08, 6 * maxTau) * sr));
  const bank = new ModeBank(o.modes, sr);
  const wander = new Drift(r, 14, sr);
  let ph = r();
  let next = 1;
  for (let i = 0; i < tot; i++) {
    let e = 0;
    if (i < n) {
      const u = i / n;
      const p = o.press(u);
      ph += (o.rate(u) * (1 + o.jitter * 0.6 * (wander.next() - 0.5))) / sr;
      if (ph >= next) {
        ph -= next;
        next = 1 + (r() * 2 - 1) * o.jitter;
        e += p * (0.55 + 0.45 * r());
      }
      e += o.grain * p * (r() * 2 - 1);
    }
    out[a + i] += gain * bank.run(e);
  }
}

// ---------------------------------------------------------------------------
// body mode sets (Hz, tau s, amp)
// ---------------------------------------------------------------------------

/** A hollow-core interior door panel. */
const WOOD_DOOR: readonly ModeSpec[] = [
  [64, 0.08, 0.35], [97, 0.07, 0.5], [142, 0.05, 0.6], [207, 0.04, 0.65], [296, 0.03, 0.7], [413, 0.024, 0.7], [588, 0.018, 0.6], [861, 0.012, 0.5], [1240, 0.008, 0.4], [1790, 0.005, 0.25],
];
/** A steel latch, strike plate and bolt. */
const LATCH: readonly ModeSpec[] = [[1240, 0.02, 0.35], [2380, 0.012, 1], [3710, 0.009, 0.7], [5230, 0.006, 0.5], [6900, 0.004, 0.3]];
/** A loose handle or letterbox flap. */
const HANDLE: readonly ModeSpec[] = [[1850, 0.03, 0.6], [2900, 0.02, 0.45], [4400, 0.012, 0.3], [990, 0.025, 0.25]];
/** A glass pane in a frame. */
const PANE: readonly ModeSpec[] = [[1180, 0.09, 0.5], [1930, 0.07, 0.6], [2760, 0.05, 0.5], [3610, 0.04, 0.4], [4870, 0.03, 0.3]];
/** Old floorboards over joists. */
const BOARDS: readonly ModeSpec[] = [[118, 0.05, 0.6], [187, 0.04, 0.9], [263, 0.035, 1], [352, 0.03, 0.8], [471, 0.022, 0.55], [640, 0.016, 0.35], [890, 0.011, 0.2], [1310, 0.007, 0.1]];
/** A hinge pin and leaf (metal on metal, squealing). */
const HINGE: readonly ModeSpec[] = [[700, 0.0014, 0.4], [1350, 0.0011, 0.9], [2050, 0.0009, 1], [2900, 0.0007, 0.55], [3800, 0.0006, 0.3]];

// ---------------------------------------------------------------------------
// water
// ---------------------------------------------------------------------------

/** A drop: the impact tick and one or two rising bubbles, the odd splash fleck. */
function drop(sr: number, r: () => number, f0: number, tau: number, lp: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(len(sr, 0.22));
  addBubble(out, sr, 0.004, f0, rr(r, 0.35, 0.6), tau, 1);
  addBubble(out, sr, 0.004 + rr(r, 0.01, 0.03), f0 * rr(r, 1.3, 1.7), 0.5, tau * 0.6, 0.35, 0.1);
  // a fleck of splash (2-6 kHz, 6 ms)
  const hp = new Biquad('highpass', sr, 2200, 0.7);
  for (let i = 0; i < len(sr, 0.03); i++) out[i + Math.round(0.004 * sr)] += hp.run(r() * 2 - 1) * 0.12 * Math.exp(-i / (sr * 0.004));
  chain(out, new Biquad('lowpass', sr, lp, 0.7), new Biquad('highpass', sr, 300, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.03) as Float32Array<ArrayBuffer>;
}

/** A gutter's trickle: a stream of small bubbles and a band of running water, thinning out. */
const trickle: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 2.6));
  let t = 0;
  while (t < 2.5) {
    const d = Math.exp(-t / 1.1);
    addBubble(out, sr, t, rr(r, 650, 2100), rr(r, 0.3, 0.9), rr(r, 0.004, 0.012), (0.3 + 0.7 * r()) * (0.4 + 0.6 * d), 0.15);
    t += rr(r, 0.008, 0.05) / (0.3 + d);
  }
  const bp = new Biquad('bandpass', sr, 1100, 0.8);
  const drift = new Drift(r, 9, sr);
  for (let i = 0; i < out.length; i++) {
    const tt = i / sr;
    out[i] += bp.run(r() * 2 - 1) * 0.35 * Math.exp(-tt / 1.3) * (0.5 + 0.5 * drift.next());
  }
  chain(out, new Biquad('highpass', sr, 450, 0.7), new Biquad('lowpass', sr, 2400, 0.7));
  return fadeEnds(out, sr, 0.01, 0.3) as Float32Array<ArrayBuffer>;
};

/** Rain heard from inside: a dense wash of tiny impacts, bigger drops on a sill, gusting; 300 Hz-1.1 kHz (clear of the threat band). */
const rainDistant: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const pink = new OnePole(900, sr);
    const gust = new Drift(r, 0.18, sr);
    const patter = new Drift(r, 3.5, sr);
    for (let i = 0; i < out.length; i++) out[i] = pink.run(r() * 2 - 1) * (0.7 + 0.3 * gust.next()) * (0.85 + 0.15 * patter.next());
    const T = out.length / sr;
    let t = 0;
    while (t < T - 0.1) {
      addBubble(out, sr, t, rr(r, 380, 1000), rr(r, 0.2, 0.5), rr(r, 0.006, 0.02), rr(r, 0.02, 0.12), 0.4);
      t += rr(r, 0.03, 0.4);
    }
    // sill drips: a few heavier plops
    for (let k = 0; k < Math.floor(T * 0.6); k++) addBubble(out, sr, rr(r, 0, T - 0.2), rr(r, 300, 520), 0.4, rr(r, 0.015, 0.03), rr(r, 0.12, 0.25), 0.6);
    chain(out, new Biquad('highpass', sr, 300, 0.7), new Biquad('lowpass', sr, 1100, 0.7), new Biquad('lowpass', sr, 1400, 0.7));
  });

// ---------------------------------------------------------------------------
// doors, creaks, handling
// ---------------------------------------------------------------------------

interface DoorOpts {
  sec: number;
  /** hinge creak while it swings (opening/closing), before the impact */
  creak?: { at: number; dur: number; rate: [number, number]; press: number; squeal: number };
  /** latch clicks (s) */
  latch?: number[];
  /** the door meeting its frame: time, force, mass (> 1 heavier: lower body modes) */
  impact?: { at: number; force: number; mass: number };
  /** handle/letterbox rattle after the impact, 0..1 */
  rattle?: number;
  /** glass pane rattle, 0..1 */
  glass?: number;
  /** the slam's air push and wall thump, 0..1 */
  thump?: number;
  /** latch and strike level (1 = an interior latch; a street door's heavy lock clacks louder) */
  latchGain?: number;
}

/** A door: hinge creak (stick-slip), latch clicks, the panel and frame struck, rattles. */
function door(sr: number, r: () => number, o: DoorOpts): Float32Array<ArrayBuffer> {
  const out = new Float32Array(len(sr, o.sec));
  const N = out.length;
  if (o.creak) {
    const c = o.creak;
    addCreak(out, sr, r, {
      at: c.at,
      dur: c.dur,
      rate: (u) => c.rate[0] + (c.rate[1] - c.rate[0]) * u + 0.25 * c.rate[0] * sn(u * 2.7) * sn(u * 1.3 + 0.2),
      press: (u) => c.press * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.6 * (0.6 + 0.4 * Math.abs(sn(u * 3.1 + 0.1))),
      jitter: 0.3,
      modes: HINGE,
      grain: 0.04,
    }, c.squeal);
    addCreak(out, sr, r, {
      at: c.at,
      dur: c.dur,
      rate: (u) => (c.rate[0] + (c.rate[1] - c.rate[0]) * u) * 0.35,
      press: (u) => c.press * Math.sin(Math.PI * u),
      jitter: 0.4,
      modes: WOOD_DOOR.map(([f, t, g]) => [f, t * 0.25, g] as const),
      grain: 0.08,
    }, 0.6);
  }
  const latchExc = new Float32Array(N);
  for (const t of o.latch ?? []) {
    addTick(latchExc, sr, r, t, 0.0003, 1);
    addTick(latchExc, sr, r, t + rr(r, 0.012, 0.03), 0.0002, 0.55);
  }
  ring(out, latchExc, new ModeBank(LATCH, sr, rr(r, 0.92, 1.08)), 10 * (o.latchGain ?? 1));
  if (o.impact) {
    const im = o.impact;
    const exc = new Float32Array(N);
    addPulse(exc, sr, im.at, 0.0012 * im.mass, im.force);
    addPulse(exc, sr, im.at + rr(r, 0.018, 0.03), 0.001 * im.mass, im.force * 0.25);
    // the crack of wood meeting wood: a sharp click on top of the push, so the panel's upper modes speak
    addTick(exc, sr, r, im.at, 0.0002, im.force * 40);
    ring(out, exc, new ModeBank(WOOD_DOOR, sr, (1 / im.mass) * rr(r, 0.95, 1.05)), 1.2);
    // the frame and the wall it sits in
    if (o.thump) {
      ring(out, exc, new ModeBank([[58, 0.09, 1], [84, 0.06, 0.6]], sr), 0.1 * o.thump);
      const lp = new Biquad('lowpass', sr, 220, 0.7);
      const a = Math.round(im.at * sr);
      for (let i = 0; i < len(sr, 0.12) && a + i < N; i++) out[a + i] += lp.run(r() * 2 - 1) * o.thump * 0.8 * Math.exp(-i / (sr * 0.025));
    }
    // the bolt hitting the strike on the same frame
    const strike = new Float32Array(N);
    addTick(strike, sr, r, im.at + 0.002, 0.0004, im.force * 0.6);
    ring(out, strike, new ModeBank(LATCH, sr, 0.8), 6 * (o.latchGain ?? 1));
    // rattles: a loose handle and a pane bouncing in their seats
    if (o.rattle || o.glass) {
      const rat = new Float32Array(N);
      const gl = new Float32Array(N);
      let t = im.at + 0.01;
      let gap = rr(r, 0.035, 0.05);
      let g = 1;
      while (g > 0.06 && t < o.sec - 0.05) {
        addTick(rat, sr, r, t, 0.0002, g * (o.rattle ?? 0));
        addTick(gl, sr, r, t + rr(r, 0, 0.006), 0.00025, g * (o.glass ?? 0));
        t += gap * rr(r, 0.8, 1.2);
        gap *= 0.82;
        g *= rr(r, 0.55, 0.75);
      }
      ring(out, rat, new ModeBank(HANDLE, sr, rr(r, 0.9, 1.1)), 6);
      ring(out, gl, new ModeBank(PANE, sr, rr(r, 0.95, 1.05)), 5);
    }
  }
  chain(out, new Biquad('highpass', sr, 38, 0.7), new Biquad('lowpass', sr, 7000, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.08) as Float32Array<ArrayBuffer>;
}

/** A floorboard under weight: a slow irregular stick-slip groan through the boards' modes. */
function boardCreak(sr: number, r: () => number, dur: number, rate: [number, number], pitch: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(len(sr, dur + 0.15));
  const wob = rr(r, 3, 7);
  addCreak(out, sr, r, {
    dur,
    rate: (u) => (rate[0] + (rate[1] - rate[0]) * u) * (1 + 0.18 * sn(wob * u)),
    press: (u) => Math.min(1, u * 6) * (1 - 0.6 * u) * (0.75 + 0.25 * sn(2.3 * u)),
    jitter: 0.45,
    modes: BOARDS.map(([f, t, a]) => [f * pitch, t * 0.35, a] as const),
    grain: 0.05,
  });
  // the nail shifting in its hole: a few tight squeaks inside the groan
  addCreak(out, sr, r, {
    at: dur * rr(r, 0.25, 0.5),
    dur: dur * 0.3,
    rate: (u) => 260 + 140 * u,
    press: (u) => 0.35 * Math.sin(Math.PI * u),
    jitter: 0.08,
    modes: [[1450 * pitch, 0.012, 1], [2210 * pitch, 0.009, 0.5]],
    grain: 0.01,
  }, 0.5);
  chain(out, new Biquad('highpass', sr, 90, 0.7), new Biquad('lowpass', sr, 3200, 0.7));
  return fadeEnds(out, sr, 0.004, 0.08) as Float32Array<ArrayBuffer>;
}

/** Young Leah's portable TV handed over: two plastic-case knocks, the carry handle clinking, a sleeve brushing. */
const handover: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.45));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.01, 0.004, 1);
  addPulse(exc, sr, 0.16, 0.005, 0.6);
  // hollow ABS case: heavily damped, its modes crowded, so the knock is a dull clack, never a note
  ring(out, exc, new ModeBank([[290, 0.012, 0.6], [410, 0.01, 0.7], [520, 0.01, 0.8], [760, 0.008, 0.7], [980, 0.007, 0.6], [1320, 0.006, 0.5], [2050, 0.004, 0.3]], sr), 0.6);
  // the case's own click on each knock: a hard plastic edge, straight to the ear
  const click = new Float32Array(out.length);
  addTick(click, sr, r, 0.01, 0.0003, 1);
  addTick(click, sr, r, 0.16, 0.0003, 0.6);
  const cbp = new Biquad('bandpass', sr, 2600, 0.9);
  for (let i = 0; i < out.length; i++) out[i] += cbp.run(click[i]) * 4;
  const h = new Float32Array(out.length);
  addTick(h, sr, r, 0.018, 0.0002, 0.5);
  addTick(h, sr, r, 0.05, 0.0002, 0.3);
  addTick(h, sr, r, 0.17, 0.0002, 0.35);
  ring(out, h, new ModeBank(HANDLE, sr, 1.2), 0.4);
  const bp = new Biquad('bandpass', sr, 1600, 0.6);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] += bp.run(r() * 2 - 1) * 0.12 * Math.sin(Math.PI * Math.min(1, t / 0.3)) ** 2;
  }
  return fadeEnds(out, sr, 0.001, 0.06) as Float32Array<ArrayBuffer>;
};

/** Something slid across the counter: a stick-slip scrape through the counter's modes, fast then slowing, a stop knock. */
const slide: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.85));
  addCreak(out, sr, r, {
    at: 0.02,
    dur: 0.62,
    rate: (u) => 520 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)) + 60,
    press: (u) => Math.min(1, u * 8) * (1 - 0.5 * u),
    jitter: 0.6,
    modes: [[210, 0.008, 0.6], [455, 0.006, 0.8], [810, 0.004, 0.7], [1240, 0.003, 0.5], [1900, 0.002, 0.3]],
    grain: 0.6,
  });
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.64, 0.004, 1.5);
  ring(out, exc, new ModeBank([[180, 0.04, 1], [430, 0.03, 0.6], [960, 0.015, 0.4]], sr), 0.5);
  chain(out, new Biquad('highpass', sr, 120, 0.7), new Biquad('lowpass', sr, 3000, 0.7));
  return fadeEnds(out, sr, 0.005, 0.1) as Float32Array<ArrayBuffer>;
};

/** A device set down on a wooden counter: a plastic knock, the counter answering, a settle tap. */
const setDown: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.3));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.005, 0.0007, 1);
  addTick(exc, sr, r, 0.005, 0.00015, 1.2);
  addPulse(exc, sr, 0.005 + rr(r, 0.035, 0.05), 0.0006, 0.35);
  ring(out, exc, new ModeBank([[610, 0.018, 0.8], [1120, 0.012, 0.6], [1930, 0.008, 0.4], [2870, 0.005, 0.2]], sr), 1);
  ring(out, exc, new ModeBank([[176, 0.05, 1], [318, 0.035, 0.8], [562, 0.025, 0.5]], sr), 1);
  chain(out, new Biquad('highpass', sr, 90, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.05) as Float32Array<ArrayBuffer>;
};

/**
 * A full squash bottle put down on a clothed table (1.4): the hollow plastic body knocks
 * low and dull through the cloth (no ceramic ring: it must never read as the plates), the
 * cap ticks, the table answers, and the squash slops once inside, a few low gulps settling.
 */
const bottleDown: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.7));
  const exc = new Float32Array(out.length);
  // the base meets the cloth: a soft, longish contact (the cloth takes the click off), a second
  // smaller one as the bottle rocks onto its base
  addPulse(exc, sr, 0.006, 0.0035, 1);
  addPulse(exc, sr, 0.006 + rr(r, 0.05, 0.07), 0.003, 0.4);
  ring(out, exc, new ModeBank([[240, 0.03, 1], [455, 0.022, 0.75], [780, 0.012, 0.4], [1260, 0.006, 0.18]], sr, rr(r, 0.96, 1.04)), 1);
  // the table's boards under the cloth
  ring(out, exc, new ModeBank([[118, 0.06, 1], [205, 0.04, 0.5]], sr), 0.6);
  // the cap: one small plastic tick
  const cap = new Float32Array(out.length);
  addTick(cap, sr, r, 0.009, 0.00025, 0.35);
  ring(out, cap, new ModeBank([[2450, 0.01, 1], [3900, 0.006, 0.5]], sr), 0.5);
  // the squash slops: a few low gulps (damped chirps rising as each bubble closes)
  let t = 0.07;
  for (let k = 0; k < 4; k++) {
    const f0 = rr(r, 210, 330) * (1 - k * 0.08);
    const a = Math.round(t * sr);
    const n = Math.round(sr * rr(r, 0.04, 0.07));
    const g = 0.22 * Math.pow(0.6, k);
    let ph = 0;
    for (let i = 0; i < n && a + i < out.length; i++) {
      const u = i / n;
      ph += (2 * Math.PI * f0 * (1 + 0.6 * u)) / sr;
      out[a + i] += g * Math.sin(ph) * Math.sin(Math.PI * u) * Math.exp(-3 * u);
    }
    t += rr(r, 0.06, 0.11);
  }
  chain(out, new Biquad('highpass', sr, 70, 0.7), new Biquad('lowpass', sr, 4200, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.12) as Float32Array<ArrayBuffer>;
};

/** Leah's fingertips on a framed photo: a soft glass tap, the frame knocking on the shelf, a tiny shift. */
const photoTouch: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.3));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.004, 0.0003, 0.5);
  ring(out, exc, new ModeBank([[2130, 0.04, 0.6], [3420, 0.03, 0.5], [5010, 0.02, 0.35], [6700, 0.012, 0.2]], sr), 0.7);
  const k = new Float32Array(out.length);
  addPulse(k, sr, 0.03, 0.003, 0.6);
  ring(out, k, new ModeBank([[380, 0.03, 1], [720, 0.02, 0.6], [1180, 0.012, 0.3]], sr), 1);
  addCreak(out, sr, r, { at: 0.05, dur: 0.06, rate: () => 300, press: (u) => Math.sin(Math.PI * u) * 0.4, jitter: 0.5, modes: [[900, 0.01, 1], [1700, 0.008, 0.5]], grain: 0.2 }, 0.4);
  return fadeEnds(out, sr, 0.0005, 0.05) as Float32Array<ArrayBuffer>;
};

// ---------------------------------------------------------------------------
// TVs, radios, electrics
// ---------------------------------------------------------------------------

/**
 * A CRT's hiss through its small speaker: white noise with a speaker resonance,
 * picture "snow" texture (fast irregular level grain), slow drift, now and then a
 * crackle. Plain hiss: no 60 Hz rasp (that belongs to the suits).
 */
function tvHissLoop(sr: number, r: () => number, sec: number, hp: number, lp: number, reso: number, crackles: number): Float32Array<ArrayBuffer> {
  return seamless(sr, sec, LOOP_X, (out) => {
    const grain = new Drift(r, 70, sr);
    const drift = new Drift(r, 0.4, sr);
    const res = new Biquad('bandpass', sr, reso, 2.2);
    for (let i = 0; i < out.length; i++) {
      const n = r() * 2 - 1;
      out[i] = (n + 0.9 * res.run(n)) * (0.82 + 0.18 * grain.next()) * (0.9 + 0.1 * drift.next());
    }
    const T = out.length / sr;
    for (let k = 0; k < crackles * T; k++) {
      const a = Math.round(rr(r, 0, T - 0.01) * sr);
      const g = rr(r, 0.4, 1.3);
      for (let i = 0; i < 40 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / 8);
    }
    chain(out, new Biquad('highpass', sr, hp, 0.7), new Biquad('lowpass', sr, lp, 0.7));
  });
}

/** The scope's shortwave static: hiss in the 1.6-5.2 kHz band, fading (QSB), atmospheric crackle, the odd interference chirp. */
const radioStatic: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const fade = new Drift(r, 0.7, sr);
    const grain = new Drift(r, 40, sr);
    for (let i = 0; i < out.length; i++) out[i] = (r() * 2 - 1) * (0.75 + 0.25 * fade.next()) * (0.85 + 0.15 * grain.next());
    const T = out.length / sr;
    for (let k = 0; k < 9 * T; k++) {
      const a = Math.round(rr(r, 0, T - 0.01) * sr);
      const g = rr(r, 0.5, 1.6);
      for (let i = 0; i < 60 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / 12);
    }
    for (let k = 0; k < Math.max(1, Math.round(T / 3)); k++) addChirp(out, sr, rr(r, 0, T - 0.5), rr(r, 0.2, 0.45), rr(r, 2200, 4200), rr(r, 1800, 3600), 0.18, { peak: 0.5, h2: 0.3 });
    chain(out, new Biquad('highpass', sr, 1600, 0.7), new Biquad('lowpass', sr, 5200, 0.7));
  });

/** The shop radio's hiss behind the programme: an AM band (0.7-1.4 kHz), slow fading, a heterodyne whistle drifting, crackles. */
const radioHiss: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const fade = new Drift(r, 0.35, sr);
    const whistle = new Drift(r, 0.15, sr);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      const w = whistle.next();
      ph += (980 + 260 * w) / sr;
      out[i] = (r() * 2 - 1) * (0.7 + 0.3 * fade.next()) + 0.035 * (0.4 + 0.6 * w) * sn(ph);
    }
    const T = out.length / sr;
    for (let k = 0; k < 4 * T; k++) {
      const a = Math.round(rr(r, 0, T - 0.01) * sr);
      const g = rr(r, 0.6, 2);
      for (let i = 0; i < 80 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / 16);
    }
    chain(out, new Biquad('highpass', sr, 700, 0.7), new Biquad('lowpass', sr, 1400, 0.7), new Biquad('lowpass', sr, 1700, 0.7));
  });

/**
 * The tuning target (sfx.tuning.tone): an AM carrier as a valve radio renders it,
 * 330 Hz with its 2nd/3rd harmonics, a slow warble and a breath of hiss, band-limited
 * to the speaker. Still a tone (the player tunes to it), never a test sine.
 */
const tuningCarrier: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const warble = new Drift(r, 0.8, sr);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      const w = warble.next();
      ph += (330 * (1 + 0.004 * (w - 0.5)) * (1 + 0.0015 * sn(5.5 * t))) / sr;
      const s = sn(ph) + 0.32 * sn(2 * ph + (0.4) / TWO_PI) + 0.14 * sn(3 * ph + (1.1) / TWO_PI);
      out[i] = softClip(s * (0.85 + 0.15 * sn(0.37 * t + (6 * w) / TWO_PI)), 1.4) + 0.02 * (r() * 2 - 1);
    }
    chain(out, new Biquad('highpass', sr, 220, 0.7), new Biquad('lowpass', sr, 2400, 0.7));
  });

/** The dial's detent: a plastic click in and out of the notch, the knob's shaft knocking the chassis. */
const dialDetent: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.06));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.002, 0.00015, 1);
  addTick(exc, sr, r, 0.0065, 0.00015, 0.45);
  ring(out, exc, new ModeBank([[1820, 0.006, 0.8], [3310, 0.004, 0.6], [5230, 0.003, 0.4], [310, 0.01, 0.5]], sr), 1);
  return fadeEnds(out, sr, 0.0002, 0.01) as Float32Array<ArrayBuffer>;
};

/** The signal locking in: a relay clunk, then the carrier blooming clean out of the hiss (the AFC pulling it to pitch), ringing down. */
const tuningLock: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.3));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.003, 0.0004, 1);
  addPulse(exc, sr, 0.004, 0.003, 0.8);
  ring(out, exc, new ModeBank([[180, 0.03, 0.8], [1450, 0.012, 0.5], [2900, 0.008, 0.4]], sr), 0.12);
  let ph = 0, ph2 = 0;
  const hp = new Biquad('bandpass', sr, 2000, 0.8);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const pull = 1 - 0.035 * Math.exp(-t / 0.05);
    ph += (440 * pull) / sr;
    ph2 += (441.2 * pull) / sr;
    const bloom = Math.min(1, t / 0.06) * Math.exp(-Math.max(0, t - 0.25) / 0.38);
    const s = sn(ph) + 0.6 * sn(ph2) + 0.25 * sn(2 * ph) + 0.1 * sn(3 * ph2);
    out[i] += 0.25 * s * bloom + hp.run(r() * 2 - 1) * 0.15 * Math.exp(-t / 0.05);
  }
  chain(out, new Biquad('highpass', sr, 160, 0.7), new Biquad('lowpass', sr, 3000, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.15) as Float32Array<ArrayBuffer>;
};

/** A CRT dying (P.1's battery runs out): the hiss strangled, the picture collapsing with a falling "tchoo", a pop, a crackle. */
const tvOff: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.55));
  const lp = new Biquad('lowpass', sr, 6000, 0.9);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const cut = Math.max(0, 1 - t / 0.11);
    lp.set(400 + 5600 * cut * cut, 0.9);
    let v = lp.run(r() * 2 - 1) * cut;
    ph += (2400 * Math.exp(-t / 0.035) + 90) / sr;
    v += 0.5 * sn(ph) * Math.exp(-t / 0.06) * Math.min(1, t / 0.004);
    out[i] = v;
  }
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.1, 0.004, 1.4);
  ring(out, exc, new ModeBank([[95, 0.04, 1], [210, 0.025, 0.4]], sr), 0.25);
  for (let k = 0; k < 7; k++) {
    const a = Math.round(rr(r, 0.12, 0.5) * sr);
    const g = rr(r, 0.05, 0.25) * Math.exp(-(a / sr - 0.12) / 0.15);
    for (let i = 0; i < 30 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / 6);
  }
  chain(out, new Biquad('highpass', sr, 70, 0.7));
  return fadeEnds(out, sr, 0.001, 0.06) as Float32Array<ArrayBuffer>;
};

/** P.1: every TV stutters at once: hiss gated in an irregular stammer, a relay tick at each catch, an HV whine flickering. */
const tvFlicker: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.95));
  let on = true;
  let next = 0;
  let g = 0;
  const hp = new Biquad('highpass', sr, 1300, 0.7);
  const exc = new Float32Array(out.length);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    if (t >= next) {
      on = !on || r() < 0.2;
      next = t + (on ? rr(r, 0.02, 0.09) : rr(r, 0.015, 0.06));
      addTick(exc, sr, r, t, 0.0002, on ? 1 : 0.5);
    }
    g += ((on ? 1 : 0.05) - g) * 0.02;
    const d = Math.exp(-t / 0.55);
    ph += (7400 + 300 * sn(13 * t)) / sr;
    out[i] = (hp.run(r() * 2 - 1) * g + 0.04 * g * sn(ph)) * d;
  }
  ring(out, exc, new ModeBank([[1500, 0.008, 0.6], [3100, 0.005, 0.4], [210, 0.02, 0.3]], sr), 0.6);
  chain(out, new Biquad('lowpass', sr, 7500, 0.7));
  return fadeEnds(out, sr, 0.001, 0.1) as Float32Array<ArrayBuffer>;
};

/** 1.1's mute: the old set's relay clacks, its speaker pops as the sound cuts. */
const tvRelay: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.16));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.003, 0.0003, 1);
  addTick(exc, sr, r, 0.009, 0.0002, 0.6);
  ring(out, exc, new ModeBank([[1650, 0.012, 0.7], [2860, 0.008, 0.6], [4300, 0.005, 0.4], [640, 0.015, 0.3]], sr), 1);
  const pop = new Float32Array(out.length);
  addPulse(pop, sr, 0.011, 0.004, 1);
  ring(out, pop, new ModeBank([[120, 0.008, 1], [260, 0.005, 0.4]], sr), 0.6);
  return fadeEnds(out, sr, 0.0003, 0.03) as Float32Array<ArrayBuffer>;
};

/** Okoye's radio switched off: the rotary switch's two detent clicks and the speaker's pop. */
const switchClick: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.14));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.002, 0.0002, 1);
  addTick(exc, sr, r, 0.014, 0.0002, 0.7);
  ring(out, exc, new ModeBank([[2450, 0.008, 0.8], [3900, 0.006, 0.6], [5600, 0.004, 0.4], [980, 0.012, 0.35]], sr), 1);
  const pop = new Float32Array(out.length);
  addPulse(pop, sr, 0.016, 0.006, 1);
  ring(out, pop, new ModeBank([[85, 0.03, 1], [160, 0.02, 0.4]], sr), 0.2);
  return fadeEnds(out, sr, 0.0003, 0.03) as Float32Array<ArrayBuffer>;
};

/** P.1's father's static warping: two mains-buzz oscillators beating, tape-wow pitch, a breathing swell, rumble. */
const tvWarp: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const wow = new Drift(r, 0.6, sr);
    const breath = new Drift(r, 0.45, sr);
    const rum = new OnePole(120, sr);
    let a = 0, b = 0;
    for (let i = 0; i < out.length; i++) {
      const w = wow.next();
      a += (49.5 * (1 + 0.05 * (w - 0.5))) / sr;
      b += (50.3 * (1 + 0.04 * (0.5 - w))) / sr;
      if (a >= 1) a -= 1;
      if (b >= 1) b -= 1;
      const buzz = softClip((2 * a - 1) + 0.8 * (2 * b - 1), 1.6);
      out[i] = (buzz * 0.5 + rum.run(r() * 2 - 1) * 2.5) * (0.45 + 0.55 * breath.next());
    }
    chain(out, new Biquad('highpass', sr, 30, 0.7), new Biquad('lowpass', sr, 480, 0.7));
  });

/**
 * A suit's static bursting on beside her, built as dread, not a jump scare (it
 * hit +25 dB inside one 100 ms block after the hush): it enters ~8 dB down with a 90 ms
 * attack (no slam), swells to full over BURST_SWELL s while the crackle thickens, holds,
 * then falls away; the suit's 60 Hz rasp under band-limited hiss. Played after suitWarn
 * (the crackle building on the bench through the hush), so the ear is warned first.
 */
export const BURST_SWELL = 0.5;
const suitBurst: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.6));
  const hp = new Biquad('highpass', sr, 800, 0.7);
  const env = new Float32Array(out.length);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const att = Math.min(1, t / 0.09);
    const u = Math.min(1, t / BURST_SWELL);
    const swell = 0.4 + 0.6 * u * u * (3 - 2 * u);
    const fall = t < 0.62 ? 1 : 0.35 + 0.65 * Math.exp(-(t - 0.62) / 0.22);
    const e = att * swell * fall * (t > 1.0 ? Math.exp(-(t - 1.0) / 0.25) : 1);
    env[i] = e;
    ph += 60 / sr;
    if (ph >= 1) ph -= 1;
    const rasp = softClip(sn(ph) * 6, 1) * (0.6 + 0.4 * (r() * 2 - 1));
    out[i] = (hp.run(r() * 2 - 1) + 0.25 * rasp) * e;
  }
  // crackle pops riding the envelope: thin at the entry, thick at the crest
  for (let k = 0; k < 80; k++) {
    const t = 0.03 + r() * 1.05;
    const a = Math.round(t * sr);
    const g = rr(r, 0.5, 2.2) * env[Math.min(a, env.length - 1)] ** 1.5;
    for (let i = 0; i < 50 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / 10);
  }
  chain(out, new Biquad('highpass', sr, 110, 0.7), new Biquad('lowpass', sr, 6500, 0.7));
  return fadeEnds(out, sr, 0.002, 0.15) as Float32Array<ArrayBuffer>;
};

/**
 * The warning before the burst (WARN_SEC): the dead suit on the bench starts to crackle in
 * the hush, a few dry pops at first, then more and closer together over a faint hiss that
 * swells, the 60 Hz rasp creeping in at the end, running straight into suitBurst.
 */
export const WARN_SEC = 1.1;
const suitWarn: Render = (sr, r) => {
  const out = new Float32Array(len(sr, WARN_SEC));
  const hp = new Biquad('highpass', sr, 1400, 0.7);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    ph += 60 / sr;
    if (ph >= 1) ph -= 1;
    const rasp = softClip(sn(ph) * 5, 1) * (0.5 + 0.5 * (r() * 2 - 1)) * Math.max(0, (u - 0.6) / 0.4) ** 2;
    out[i] = hp.run(r() * 2 - 1) * 0.12 * u ** 2.2 + 0.05 * rasp;
  }
  // pops: the gap between them shrinks from ~0.22 s to ~0.02 s, their size grows
  let t = 0.04;
  while (t < WARN_SEC - 0.01) {
    const u = t / WARN_SEC;
    const a = Math.round(t * sr);
    const g = (0.25 + 1.6 * u * u) * rr(r, 0.4, 1.2);
    const w = rr(r, 3, 12);
    for (let i = 0; i < w * 5 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / w);
    t += rr(r, 0.6, 1.4) * (0.22 - 0.2 * u);
  }
  chain(out, new Biquad('highpass', sr, 900, 0.7), new Biquad('lowpass', sr, 6500, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.005) as Float32Array<ArrayBuffer>;
};

/** Electrostatic crackle off a suit: sparse sharp pops of every size over a short hiss swell (1.8-6.5 kHz). */
const crackle: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.5));
  const hp = new Biquad('highpass', sr, 1900, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    out[i] = hp.run(r() * 2 - 1) * 0.06 * Math.sin(Math.PI * Math.min(1, t / 0.45)) ** 1.5;
  }
  let t = 0.005;
  while (t < 0.44) {
    const a = Math.round(t * sr);
    const g = Math.pow(r(), 2) * 2.2 + 0.2;
    const w = rr(r, 3, 14);
    for (let i = 0; i < w * 5 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / w);
    t += rr(r, 0.004, 0.035);
  }
  chain(out, new Biquad('highpass', sr, 1800, 0.7), new Biquad('lowpass', sr, 6500, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.04) as Float32Array<ArrayBuffer>;
};

/**
 * Mains hum (the test room's transformer): 60 Hz and its harmonics from a soft-
 * saturated core, the 120 Hz magnetostriction buzz wandering in level, 110 Hz-1 kHz.
 */
const mainsHum: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const d1 = new Drift(r, 0.3, sr);
    const d2 = new Drift(r, 1.7, sr);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += 60 / sr;
      if (ph >= 1) ph -= 1;
      const core = softClip(sn(ph) + 0.2, 2.2);
      const buzz = sn(2 * ph) * 0.5 + sn(4 * ph + (0.3) / TWO_PI) * 0.25 + sn(6 * ph + (1) / TWO_PI) * 0.15;
      out[i] = core * 0.6 + buzz * (0.5 + 0.5 * d1.next()) * (0.8 + 0.2 * d2.next()) + (r() * 2 - 1) * 0.01;
    }
    chain(out, new Biquad('highpass', sr, 110, 0.7), new Biquad('lowpass', sr, 1000, 0.7));
  });

/** A fluorescent tube: its 120 Hz buzz rich in harmonics (300 Hz-1.8 kHz), the ballast's level wandering, a starter tick now and then. */
const tubeBuzz: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const d = new Drift(r, 0.9, sr);
    const amps = [1, 0.7, 0.55, 0.42, 0.33, 0.26, 0.2, 0.16, 0.12, 0.1, 0.08, 0.06, 0.05, 0.04, 0.03];
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += 120 / sr;
      if (ph >= 1) ph -= 1;
      let s = 0;
      for (let h = 0; h < amps.length; h++) s += amps[h] * sn((h + 1) * ph + (h * h * 0.37) / TWO_PI);
      out[i] = s * (0.8 + 0.2 * d.next());
    }
    const T = out.length / sr;
    for (let k = 0; k < Math.max(1, Math.round(T / 4)); k++) {
      const a = Math.round(rr(r, 0.2, T - 0.2) * sr);
      for (let i = 0; i < 300 && a + i < out.length; i++) out[a + i] += 1.5 * (r() * 2 - 1) * Math.exp(-i / 40);
    }
    chain(out, new Biquad('highpass', sr, 300, 0.7), new Biquad('lowpass', sr, 1800, 0.7));
  });

/** A fridge compressor: 50 Hz motor and its harmonics, the 300-900 Hz whir of the pump at its rotation rate, a refrigerant gurgle, a cabinet tick. */
function fridgeLoop(sr: number, r: () => number, sec: number, cycle: number): Float32Array<ArrayBuffer> {
  return seamless(sr, sec, LOOP_X, (out) => {
    const d = new Drift(r, 0.25, sr);
    const whirBp = new Biquad('bandpass', sr, 520, 1.2);
    let ph = 0, rot = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      ph += 50 / sr;
      if (ph >= 1) ph -= 1;
      rot += 24.6 / sr;
      const motor = softClip(sn(ph), 2.5) + 0.35 * sn(2 * ph + (0.5) / TWO_PI) + 0.2 * sn(3 * ph + (1.3) / TWO_PI);
      const whir = whirBp.run(r() * 2 - 1) * (0.6 + 0.4 * sn(rot)) * 1.4;
      const cyc = cycle > 0 ? 1 - 0.15 * (0.5 + 0.5 * sn(cycle * t)) : 1;
      out[i] = (motor * 0.55 + whir * (0.7 + 0.3 * d.next())) * cyc;
    }
    const T = out.length / sr;
    // refrigerant gurgling through the coils
    let t = rr(r, 0.5, 2);
    while (t < T - 1) {
      const n = 3 + Math.floor(r() * 6);
      for (let k = 0; k < n; k++) addBubble(out, sr, t + k * rr(r, 0.04, 0.12), rr(r, 220, 520), 0.3, rr(r, 0.01, 0.025), rr(r, 0.05, 0.12), 0);
      t += rr(r, 2.5, 5);
    }
    chain(out, new Biquad('highpass', sr, 45, 0.7), new Biquad('lowpass', sr, 1200, 0.7));
  });
}

/** Okoye's shop: battens' 100 Hz ballast buzz and harmonics up to 1 kHz (heard on a laptop), mains hum, the bench electronics' whine, drifting. */
const shopHum: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const d1 = new Drift(r, 0.25, sr);
    const d2 = new Drift(r, 1.3, sr);
    const amp = new Float64Array(11);
    for (let h = 2; h <= 20; h += 2) amp[h / 2] = 1 / Math.pow(h / 2, 0.85);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += 50 / sr;
      if (ph >= 1) ph -= 1;
      const hum = sn(ph) * 0.6;
      let buzz = 0;
      for (let h = 2; h <= 20; h += 2) buzz += sn(h * ph + (h * 0.71) / TWO_PI) * amp[h / 2];
      out[i] = hum + buzz * 0.3 * (0.75 + 0.25 * d1.next()) * (0.9 + 0.1 * d2.next()) + (r() * 2 - 1) * 0.02;
    }
    chain(out, new Biquad('highpass', sr, 70, 0.7), new Biquad('lowpass', sr, 1100, 0.7));
  });

/**
 * 1.1's set left on (amb.apt.tv.hum): the speaker's mains buzz (50 Hz harmonics heard
 * only from 260 Hz up through the small cone), the tube's faint hiss and a slow drift
 * in both. A presence in the room, not a tone: the harmonics wander independently.
 */
const tvHum: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const d = [new Drift(r, 0.3, sr), new Drift(r, 0.45, sr), new Drift(r, 0.7, sr)];
    const hiss = new Biquad('bandpass', sr, 900, 0.8);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += 50 / sr;
      if (ph >= 1) ph -= 1;
      const a = d[0].next(), b = d[1].next(), c = d[2].next();
      const buzz = sn(6 * ph + 0.1) * (0.5 + 0.5 * a) + sn(8 * ph + 0.3) * 0.7 * (0.4 + 0.6 * b) + sn(12 * ph + 0.7) * 0.5 * (0.3 + 0.7 * c) + sn(18 * ph) * 0.25 * a;
      out[i] = buzz * 0.5 + hiss.run(r() * 2 - 1) * 0.35 * (0.8 + 0.2 * b);
    }
    chain(out, new Biquad('highpass', sr, 260, 0.7), new Biquad('lowpass', sr, 1300, 0.7));
  });

/** Leah's flat at rest: building air (brown noise under 380 Hz), the block's plant at ~30 Hz, a faint 100 Hz hum, slow breathing drift. */
const roomApt: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const br = new OnePole(60, sr);
    const air = new Biquad('bandpass', sr, 260, 0.8);
    const d = new Drift(r, 0.12, sr);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += 29.5 / sr;
      const n = r() * 2 - 1;
      out[i] = (br.run(n) * 6 + air.run(n) * 0.25 + 0.05 * sn(ph) + 0.015 * sn(ph * 3.39)) * (0.8 + 0.2 * d.next());
    }
    chain(out, new Biquad('highpass', sr, 35, 0.7), new Biquad('lowpass', sr, 420, 0.7));
  });

// ---------------------------------------------------------------------------
// outdoors: wind, wires, traffic, siren, birds
// ---------------------------------------------------------------------------

/** Wind: gusting broadband air whose brightness rises with each gust, a resonant whistle round an edge moving with it. */
function windLoop(sr: number, r: () => number, sec: number, hp: number, lp: number, whistle: number, wf: number): Float32Array<ArrayBuffer> {
  return seamless(sr, sec, LOOP_X, (out) => {
    const gust = new Drift(r, 0.16, sr);
    const flutter = new Drift(r, 2.2, sr);
    const lpf = new Biquad('lowpass', sr, lp, 0.7);
    const wh = new Biquad('bandpass', sr, wf, 9);
    for (let i = 0; i < out.length; i++) {
      const g = gust.next();
      const gg = g * g;
      if ((i & 127) === 0) {
        lpf.set(lp * (0.55 + 0.7 * gg), 0.7);
        wh.set(wf * (0.8 + 0.45 * g), 9);
      }
      const n = r() * 2 - 1;
      out[i] = lpf.run(n) * (0.25 + 0.75 * gg) * (0.85 + 0.15 * flutter.next()) + wh.run(n) * whistle * gg * gg;
    }
    chain(out, new Biquad('highpass', sr, hp, 0.7), new Biquad('lowpass', sr, lp * 1.4, 0.7));
  });
}

/** Overhead wires singing in the wind (narrow aeolian bands near 800-900 Hz, swelling) over a faint 100 Hz corona buzz with crackle. */
const wires: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const bands = [790, 846, 915].map((f) => new Biquad('bandpass', sr, f * rr(r, 0.98, 1.02), 35));
    const sw = [new Drift(r, 0.11, sr), new Drift(r, 0.17, sr), new Drift(r, 0.13, sr)];
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      const n = r() * 2 - 1;
      let s = 0;
      for (let k = 0; k < 3; k++) {
        const v = sw[k].next();
        s += bands[k].run(n) * v * v * 6;
      }
      ph += 100 / sr;
      s += 0.02 * sn(ph) * (0.6 + 0.4 * (r() * 2 - 1));
      out[i] = s;
    }
    chain(out, new Biquad('highpass', sr, 80, 0.7), new Biquad('lowpass', sr, 1600, 0.7));
  });

/**
 * Distant traffic: a constant wash, cars passing at a distance (tyre roar swelling
 * and fading over seconds, an engine's low harmonics bending with the pass), a far
 * horn now and then; filtered for where she hears it from.
 */
function trafficLoop(sr: number, r: () => number, sec: number, hp: number, lp: number, rate: number, horns: number): Float32Array<ArrayBuffer> {
  return seamless(sr, sec, LOOP_X, (out) => {
    const T = out.length / sr;
    const wash = new OnePole(160, sr);
    for (let i = 0; i < out.length; i++) out[i] = wash.run(r() * 2 - 1) * 1.6;
    let t = rr(r, -3, 0);
    while (t < T) {
      const dur = rr(r, 4, 9);
      const amp = rr(r, 0.4, 1.2);
      const f0 = rr(r, 28, 46);
      const tyre = new Biquad('bandpass', sr, rr(r, 220, 420), 0.7);
      const a = Math.max(0, Math.round(t * sr));
      const b = Math.min(out.length, Math.round((t + dur) * sr));
      let ph = 0;
      for (let i = a; i < b; i++) {
        const u = (i / sr - t) / dur;
        const bell = Math.exp(-((u - 0.5) ** 2) / 0.03);
        ph += (f0 * (1 + 0.04 * (0.5 - u))) / sr;
        out[i] += amp * bell * (tyre.run(r() * 2 - 1) * 1.2 + 0.25 * (sn(ph) + 0.5 * sn(2 * ph) + 0.3 * sn(3 * ph)));
      }
      t += rr(r, 0.6, 1.4) / rate;
    }
    for (let k = 0; k < horns; k++) {
      const at = rr(r, 1, T - 2);
      const f = rr(r, 380, 440);
      addChirp(out, sr, at, rr(r, 0.25, 0.6), f, f * 0.99, 0.12, { peak: 0.15, h2: 0.6 });
      addChirp(out, sr, at, rr(r, 0.25, 0.6), f * 1.26, f * 1.25, 0.08, { peak: 0.15, h2: 0.6 });
    }
    chain(out, new Biquad('highpass', sr, hp, 0.7), new Biquad('lowpass', sr, lp, 0.7), new Biquad('lowpass', sr, lp * 1.3, 0.7));
  });
}

/**
 * A curfew siren far across the city: a motor siren's slow wail (rise, hold, fall
 * between ~450 and ~900 Hz, odd harmonics of its chopped air), the echoes off the
 * blocks arriving late, wind moving its level, all under 1.4 kHz.
 */
const sirenDistant: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const N = out.length;
    const dry = new Float32Array(N);
    const wind = new Drift(r, 0.3, sr);
    const gusts = new Drift(r, 1.7, sr);
    const motor = new Drift(r, 0.5, sr);
    let ph = 0;
    for (let i = 0; i < N; i++) {
      const u = ((i / sr) % sec) / sec;
      const shape = u < 0.38 ? Math.sin((Math.PI / 2) * (u / 0.38)) : u < 0.55 ? 1 : Math.cos((Math.PI / 2) * Math.min(1, (u - 0.55) / 0.45));
      // the motor never holds a steady pitch; wind tears at the level across the distance
      ph += ((450 + 450 * shape) * (1 + 0.025 * (motor.next() - 0.5))) / sr;
      const s = sn(ph) + 0.3 * sn(3 * ph) + 0.12 * sn(5 * ph);
      dry[i] = s * (0.35 + 0.65 * shape) * (0.55 + 0.3 * wind.next() + 0.15 * gusts.next());
    }
    const taps: Array<[number, number]> = [[0, 1], [0.13, 0.45], [0.29, 0.3], [0.47, 0.18]];
    for (const [d, g] of taps) {
      const o = Math.round(d * sr);
      for (let i = o; i < N; i++) out[i] += dry[i - o] * g;
    }
    chain(out, new Biquad('lowpass', sr, 1200, 0.7), new Biquad('lowpass', sr, 1400, 0.7), new Biquad('highpass', sr, 200, 0.7));
  });

type Species = 'sparrow' | 'tit' | 'warbler' | 'dove';

/** One call of a species at `at` s: syllable shapes, counts and spacing are the species. */
function birdCall(out: Float32Array, sr: number, r: () => number, at: number, sp: Species, amp: number): number {
  let t = at;
  if (sp === 'sparrow') {
    // house sparrow: "chirp" syllables, a fast down-sweep with a hooked top
    const n = 2 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const top = rr(r, 4300, 5600);
      const d = rr(r, 0.045, 0.075);
      addChirp(out, sr, t, d, top, top * rr(r, 0.58, 0.7), amp * rr(r, 0.7, 1), { bend: 0.6, peak: 0.25, h2: 0.12, fmRate: 90, fmDepth: 0.02 });
      t += d + rr(r, 0.07, 0.16);
    }
  } else if (sp === 'tit') {
    // great tit: "tea-cher tea-cher", two notes alternating
    const hi = rr(r, 5200, 6000), lo = hi * rr(r, 0.7, 0.78);
    const n = 2 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      addChirp(out, sr, t, 0.07, hi, hi * 0.97, amp, { peak: 0.3, h2: 0.05 });
      addChirp(out, sr, t + 0.09, 0.09, lo * 1.03, lo, amp * 0.85, { peak: 0.4, h2: 0.05 });
      t += 0.26 + rr(r, -0.02, 0.02);
    }
  } else if (sp === 'warbler') {
    // a warbling songbird far off: a run of varied whistles with vibrato
    const n = 5 + Math.floor(r() * 5);
    for (let k = 0; k < n; k++) {
      const f = rr(r, 2200, 3800);
      const d = rr(r, 0.05, 0.12);
      addChirp(out, sr, t, d, f, f * rr(r, 0.8, 1.25), amp * rr(r, 0.5, 0.9), { bend: rr(r, 0.5, 2), fmRate: rr(r, 25, 45), fmDepth: rr(r, 0.01, 0.04), peak: rr(r, 0.2, 0.6) });
      t += d + rr(r, 0.015, 0.05);
    }
  } else {
    // collared dove on a roof: "hoo-HOOO-hoo", low and soft
    const f = rr(r, 470, 540);
    addChirp(out, sr, t, 0.22, f * 0.97, f, amp * 0.7, { peak: 0.4, h2: 0.2 });
    addChirp(out, sr, t + 0.32, 0.5, f * 1.04, f * 0.96, amp, { peak: 0.25, h2: 0.2 });
    addChirp(out, sr, t + 0.95, 0.3, f * 0.97, f * 0.93, amp * 0.8, { peak: 0.3, h2: 0.2 });
    t += 1.3;
  }
  return t;
}

/** 1.1b's bird: one sparrow or tit call (the scene jitters rate and level per play). */
const birdChirp: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.2));
  const end = birdCall(out, sr, r, 0.01, 'sparrow', 1);
  const res = out.subarray(0, Math.min(out.length, Math.ceil((end + 0.05) * sr)));
  const x = new Float32Array(res.length);
  x.set(res);
  chain(x, new Biquad('highpass', sr, 1800, 0.7));
  return fadeEnds(x, sr, 0.001, 0.02) as Float32Array<ArrayBuffer>;
};

/** P.2's morning: a sparse dawn chorus outside the window, sparrows near, a tit, a far warbler, a dove on a roof. */
const birdsMorning: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const T = out.length / sr - 1.4;
    const plan: Array<[Species, number, number, number]> = [
      ['sparrow', 1.6, 4.2, 1],
      ['tit', 6, 9, 0.7],
      ['warbler', 5, 8, 0.35],
      ['dove', 12, 18, 0.45],
    ];
    for (const [sp, a, b, amp] of plan) {
      let t = rr(r, 0, a);
      while (t < T) {
        const end = birdCall(out, sr, r, t, sp, amp * rr(r, 0.7, 1));
        t = end + rr(r, a, b);
      }
    }
    chain(out, new Biquad('highpass', sr, 380, 0.7), new Biquad('lowpass', sr, 7000, 0.7));
  });

// ---------------------------------------------------------------------------
// the house (1.4) and kitchens
// ---------------------------------------------------------------------------

/** A pot lid lifted by steam and dropping back: a circular steel plate's modes rattling against the rim, a puff of steam. */
const potLid: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.6));
  const exc = new Float32Array(out.length);
  let t = 0.005, g = 1, gap = 0.06;
  for (let k = 0; k < 6; k++) {
    addPulse(exc, sr, t, 0.0008, g);
    t += gap * rr(r, 0.7, 1.3);
    gap *= 0.8;
    g *= rr(r, 0.5, 0.8);
  }
  const f0 = rr(r, 620, 700);
  const plate: ModeSpec[] = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.16, 3.5, 4.1].map((k, i) => [f0 * k, 0.25 / (1 + i * 0.4), 1 / (1 + i * 0.3)] as const);
  ring(out, exc, new ModeBank(plate, sr), 1);
  const hp = new Biquad('highpass', sr, 2500, 0.7);
  for (let i = 0; i < out.length; i++) out[i] += hp.run(r() * 2 - 1) * 0.1 * Math.exp(-i / (sr * 0.12));
  chain(out, new Biquad('highpass', sr, 280, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.1) as Float32Array<ArrayBuffer>;
};

/** A child's bare foot on the boards: a soft heel tup and skin slap. */
const patter: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.12));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.003, 0.003, 1);
  ring(out, exc, new ModeBank([[128, 0.012, 1], [221, 0.01, 0.7], [377, 0.008, 0.5], [610, 0.005, 0.3]], sr), 1);
  const bp = new Biquad('bandpass', sr, 900, 0.7);
  for (let i = 0; i < len(sr, 0.03); i++) out[i + Math.round(0.004 * sr)] += bp.run(r() * 2 - 1) * 4 * Math.exp(-i / (sr * 0.005));
  chain(out, new Biquad('highpass', sr, 160, 0.7), new Biquad('lowpass', sr, 2200, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.03) as Float32Array<ArrayBuffer>;
};

/** A child's clap: two or three micro-bursts as the small palms meet, a cupped-hand resonance, a little room after. */
const clap: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.12));
  const bp = new Biquad('bandpass', sr, rr(r, 1500, 1900), 1.3);
  const cup = new Biquad('bandpass', sr, 950, 4);
  const bursts = [0, rr(r, 0.003, 0.006), rr(r, 0.008, 0.013)];
  for (let i = 0; i < out.length; i++) {
    const t = i / sr - 0.002;
    let e = 0;
    for (let k = 0; k < bursts.length; k++) {
      const tt = t - bursts[k];
      if (tt >= 0) e += (k === 0 ? 0.7 : 1 / k) * Math.min(1, tt / 0.0006) * Math.exp(-tt / 0.0045);
    }
    e += 0.08 * Math.exp(-Math.max(0, t) / 0.035) * (t > 0 ? 1 : 0);
    const n = (r() * 2 - 1) * e;
    out[i] = bp.run(n) + cup.run(n) * 0.5;
  }
  chain(out, new Biquad('highpass', sr, 700, 0.7), new Biquad('lowpass', sr, 6000, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.03) as Float32Array<ArrayBuffer>;
};

/** A child formant set [F1, F2, F3] per vowel (Hz). */
const CHILD_VOWELS: Array<[number, number, number]> = [
  [480, 3000, 3900], // "ee"
  [620, 2600, 3700], // "ih"
  [900, 1900, 3500], // "ah"
];

/**
 * June's giggle: "hee-hee-hee-hah" bursts. A breathy glottal source at a child's pitch
 * (~520 falling to ~400 Hz, each syllable arching), aspiration onsets, three child
 * formants, a quick inhale at the end.
 */
const giggle: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.95));
  const n = 4 + Math.floor(r() * 3);
  const f1 = new Biquad('bandpass', sr, 500, 5), f2 = new Biquad('bandpass', sr, 2800, 8), f3 = new Biquad('bandpass', sr, 3800, 10);
  type Syl = { a: number; b: number; f0: number; v: number };
  const syl: Syl[] = [];
  let t = 0.02;
  for (let k = 0; k < n; k++) {
    const d = rr(r, 0.065, 0.1) * (k === n - 1 ? 1.5 : 1);
    syl.push({ a: t, b: t + d, f0: 540 - (120 * k) / n + rr(r, -20, 20), v: k === n - 1 ? 2 : r() < 0.6 ? 0 : 1 });
    t += d + rr(r, 0.035, 0.06);
  }
  const inhale = t + 0.04;
  let ph = 0, prev = 0, si = 0;
  for (let i = 0; i < out.length; i++) {
    const tt = i / sr;
    while (si < syl.length - 1 && tt > syl[si].b + 0.03) si++;
    const s = syl[si];
    let src = 0;
    if (tt >= s.a && tt < s.b) {
      const u = (tt - s.a) / (s.b - s.a);
      if ((i & 63) === 0) {
        const v = CHILD_VOWELS[s.v];
        f1.set(v[0], 5);
        f2.set(v[1], 8);
        f3.set(v[2], 10);
      }
      const f0 = s.f0 * (1 + 0.12 * Math.sin(Math.PI * u) - 0.08 * u);
      ph += f0 / sr;
      if (ph >= 1) ph -= 1;
      const flow = ph < 0.55 ? Math.sin((Math.PI * ph) / 0.55) ** 2 : 0;
      const dflow = (flow - prev) * 22;
      prev = flow;
      const amp = Math.sin(Math.PI * Math.min(1, u * 1.2)) ** 0.7;
      const asp = u < 0.2 ? 1 - (0.85 * u) / 0.2 : 0.15;
      src = (dflow * (1 - 0.5 * asp) + (r() * 2 - 1) * 0.3 * asp) * amp;
    } else if (tt >= inhale && tt < inhale + 0.16) {
      // the breath in after the giggle
      const u = (tt - inhale) / 0.16;
      src = (r() * 2 - 1) * 0.22 * Math.sin(Math.PI * u);
    }
    out[i] = f1.run(src) * 1.0 + f2.run(src) * 0.55 + f3.run(src) * 0.25;
  }
  chain(out, new Biquad('highpass', sr, 280, 0.7), new Biquad('lowpass', sr, 5000, 0.7));
  return fadeEnds(out, sr, 0.002, 0.05) as Float32Array<ArrayBuffer>;
};

/** Plates gathered up: ceramic modes ringing at each contact, a scrape of glaze on glaze between. */
const plates: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.5));
  const plate: ModeSpec[] = [[1120, 0.09, 0.6], [2350, 0.07, 1], [3870, 0.05, 0.7], [5610, 0.03, 0.45], [7150, 0.02, 0.25]];
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.004, 0.0006, 1);
  addPulse(exc, sr, 0.135, 0.0006, 0.6);
  addPulse(exc, sr, 0.2, 0.0007, 0.4);
  ring(out, exc, new ModeBank(plate, sr, rr(r, 0.95, 1.05)), 1);
  const exc2 = new Float32Array(out.length);
  addPulse(exc2, sr, 0.011, 0.0006, 0.7);
  addPulse(exc2, sr, 0.21, 0.0006, 0.3);
  ring(out, exc2, new ModeBank(plate, sr, rr(r, 1.08, 1.15)), 1);
  addCreak(out, sr, r, { at: 0.04, dur: 0.08, rate: () => 900, press: (u) => Math.sin(Math.PI * u) * 0.5, jitter: 0.7, modes: [[2900, 0.006, 1], [4600, 0.004, 0.6]], grain: 0.4 }, 0.5);
  chain(out, new Biquad('highpass', sr, 600, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.08) as Float32Array<ArrayBuffer>;
};

/** The fridge opened: the seal peeling off with a low suction thup, bottles in the door clinking, the door's body. */
const fridgeOpen: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.65));
  addCreak(out, sr, r, { at: 0.0, dur: 0.07, rate: (u) => 120 + 400 * u, press: (u) => Math.sin(Math.PI * u), jitter: 0.6, modes: [[160, 0.02, 1], [420, 0.012, 0.6]], grain: 0.3 }, 0.7);
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.07, 0.008, 1);
  ring(out, exc, new ModeBank([[68, 0.05, 1], [140, 0.03, 0.6], [310, 0.02, 0.3]], sr), 1.4);
  const gl = new Float32Array(out.length);
  addTick(gl, sr, r, 0.16, 0.0002, 0.5);
  addTick(gl, sr, r, 0.2, 0.0002, 0.35);
  addTick(gl, sr, r, 0.27, 0.0002, 0.2);
  ring(out, gl, new ModeBank([[2210, 0.06, 0.8], [3480, 0.04, 0.6], [5120, 0.025, 0.4], [1490, 0.05, 0.3]], sr), 3);
  chain(out, new Biquad('highpass', sr, 45, 0.7));
  return fadeEnds(out, sr, 0.002, 0.08) as Float32Array<ArrayBuffer>;
};

/** A frying pan: dense small oil pops over the hiss (2.6-8 kHz), bigger spits now and then, the heat's level wandering. */
const sizzle: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const d = new Drift(r, 0.5, sr);
    for (let i = 0; i < out.length; i++) out[i] = (r() * 2 - 1) * 0.45 * (0.8 + 0.2 * d.next());
    const T = out.length / sr;
    let t = 0;
    while (t < T) {
      const a = Math.round(t * sr);
      const big = r() < 0.03;
      const g = big ? rr(r, 1.5, 2.5) : Math.pow(r(), 2) * 1.8;
      const w = big ? rr(r, 15, 30) : rr(r, 2, 8);
      for (let i = 0; i < w * 5 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / w);
      t += rr(r, 0.0005, 0.012);
    }
    chain(out, new Biquad('highpass', sr, 2600, 0.7), new Biquad('lowpass', sr, 8000, 0.7));
  });

/** A pot simmering: low bubbles bursting (rising Minnaert pops), a soft steam rush, the lid ticking on the rim now and then. */
const simmer: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const steam = new Biquad('lowpass', sr, 500, 0.7);
    const d = new Drift(r, 0.4, sr);
    for (let i = 0; i < out.length; i++) out[i] = steam.run(r() * 2 - 1) * 0.12 * (0.7 + 0.3 * d.next());
    const T = out.length / sr;
    let t = 0;
    while (t < T) {
      addBubble(out, sr, t, rr(r, 140, 480), rr(r, 0.3, 1), rr(r, 0.012, 0.035), rr(r, 0.2, 0.7), 0.1);
      t += rr(r, 0.03, 0.15);
    }
    const lid = new Float32Array(out.length);
    for (let k = 0; k < Math.round(T / 2.5); k++) addPulse(lid, sr, rr(r, 0.2, T - 0.3), 0.0008, rr(r, 0.025, 0.06));
    ring(out, lid, new ModeBank([[650, 0.15, 1], [1030, 0.1, 0.6], [1390, 0.08, 0.4]], sr), 1);
    chain(out, new Biquad('highpass', sr, 120, 0.7), new Biquad('lowpass', sr, 1400, 0.7));
  });

// ---------------------------------------------------------------------------
// shop: clock, bells, phone
// ---------------------------------------------------------------------------

/**
 * One beat of the shop's wall clock: the escapement's pallet striking the escape
 * wheel (a sharp steel click), the drop a few ms later, both ringing the wooden
 * case and, faintly, the gong spring. The scene alternates rate for tick and tock.
 */
const clockTick: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.28));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.002, 0.00012, 1);
  addTick(exc, sr, r, 0.0095, 0.0001, 0.55);
  ring(out, exc, new ModeBank([[2830, 0.006, 0.8], [4470, 0.004, 0.6], [7080, 0.003, 0.35]], sr), 0.6);
  ring(out, exc, new ModeBank([[322, 0.016, 0.9], [581, 0.013, 1], [913, 0.01, 0.7], [1420, 0.007, 0.45]], sr), 1);
  ring(out, exc, new ModeBank([[1890, 0.07, 0.05], [2620, 0.05, 0.03]], sr), 1);
  chain(out, new Biquad('highpass', sr, 160, 0.7));
  return fadeEnds(out, sr, 0.0002, 0.06) as Float32Array<ArrayBuffer>;
};

/**
 * The other half of the escapement: the tock. The pallet leaves the wheel on the other side,
 * a duller strike lower in the case (its modes ~12 % down, a softer second click, less of the
 * bright tick), so a clock heard for a while goes tick-tock, never the same knock twice
 * (the dusk time skip ticked one identical sample every second).
 */
const clockTock: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.28));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.002, 0.00016, 1);
  addTick(exc, sr, r, 0.012, 0.00012, 0.35);
  ring(out, exc, new ModeBank([[2490, 0.005, 0.5], [3930, 0.004, 0.35], [6230, 0.003, 0.2]], sr), 0.6);
  ring(out, exc, new ModeBank([[284, 0.018, 1], [511, 0.015, 1], [803, 0.011, 0.7], [1250, 0.008, 0.4]], sr), 1);
  ring(out, exc, new ModeBank([[1660, 0.07, 0.05], [2300, 0.05, 0.03]], sr), 1);
  chain(out, new Biquad('highpass', sr, 150, 0.7));
  return fadeEnds(out, sr, 0.0002, 0.06) as Float32Array<ArrayBuffer>;
};

/** Brass bell partials (ratios to the strike note) and their decays (s). */
const BELL_PARTIALS: Array<[number, number, number]> = [
  [0.5, 1.6, 0.25], [1, 1.3, 1], [1.183, 1.0, 0.55], [1.506, 0.8, 0.45], [2, 0.6, 0.4], [2.514, 0.45, 0.3], [2.662, 0.4, 0.25], [3.011, 0.3, 0.18], [4.07, 0.18, 0.1],
];

function bellBank(sr: number, f0: number, tauScale: number, detune: number): ModeBank {
  const spec: ModeSpec[] = [];
  for (const [k, tau, a] of BELL_PARTIALS) {
    spec.push([f0 * k, tau * tauScale, a]);
    spec.push([f0 * k * (1 + detune), tau * tauScale, a * 0.6]); // the doublet that makes a real bell beat
  }
  return new ModeBank(spec, sr);
}

/** The shop door's bell on its spring: two small brass bells struck by their clappers as the spring swings, slowing, the spring buzzing. */
const shopBell: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 2.1));
  const e1 = new Float32Array(out.length), e2 = new Float32Array(out.length), click = new Float32Array(out.length);
  let t = 0.005, g = 1, gap = 0.09;
  for (let k = 0; k < 8; k++) {
    addPulse(k % 2 ? e2 : e1, sr, t, 0.0004, g);
    addTick(click, sr, r, t, 0.0005, g); // the clapper's steel click, heard directly
    if (r() < 0.4) addPulse(k % 2 ? e1 : e2, sr, t + rr(r, 0.008, 0.02), 0.0004, g * 0.4);
    t += gap * rr(r, 0.85, 1.2);
    gap *= 1.12;
    g *= rr(r, 0.8, 0.94);
  }
  ring(out, e1, bellBank(sr, 1640, 1, 0.0017), 1);
  const cbp = new Biquad('bandpass', sr, 5200, 1.2);
  for (let i = 0; i < out.length; i++) out[i] += cbp.run(click[i]) * 1.4;
  ring(out, e2, bellBank(sr, 2195, 0.8, 0.0023), 0.8);
  const spring = new Float32Array(out.length);
  for (let i = 0; i < len(sr, 0.5); i++) spring[i] = (r() * 2 - 1) * 0.04 * Math.exp(-i / (sr * 0.12));
  ring(out, spring, new ModeBank([[3300, 0.02, 1], [4700, 0.015, 0.6]], sr), 1);
  chain(out, new Biquad('highpass', sr, 500, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.3) as Float32Array<ArrayBuffer>;
};

/** A desk service bell: the plunger's click and one strike of a thin dome (1 : 2.71 : 5.17 : 8.3), beating as it rings. */
const counterBell: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.6));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.008, 0.00008, 1); // the steel hammer: a contact far shorter than the top partial's period
  const f0 = 1568;
  const dome: ModeSpec[] = [[f0, 1.2, 1], [f0 * 1.0011, 1.2, 0.7], [f0 * 2.71, 0.55, 0.75], [f0 * 2.716, 0.5, 0.45], [f0 * 5.17, 0.22, 0.4], [f0 * 8.3, 0.1, 0.2], [f0 * 0.502, 0.9, 0.12]];
  ring(out, exc, new ModeBank(dome, sr), 1);
  const pl = new Float32Array(out.length);
  addTick(pl, sr, r, 0.002, 0.0002, 0.6);
  ring(out, pl, new ModeBank([[3900, 0.006, 1], [6100, 0.004, 0.6], [900, 0.01, 0.3]], sr), 0.3);
  chain(out, new Biquad('highpass', sr, 400, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.25) as Float32Array<ArrayBuffer>;
};

/** Peter's text: a phone vibrating on the wooden counter, two buzzes: the motor spinning up, the case rattling on the wood, the counter booming. */
const phoneBuzz: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.95));
  const counter = new ModeBank([[248, 0.04, 1], [397, 0.03, 0.8], [655, 0.02, 0.6], [1020, 0.012, 0.35]], sr);
  const pulses: Array<[number, number]> = [[0.0, 0.38], [0.52, 0.38]];
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let on = 0, u = 0;
    for (const [a, d] of pulses) if (t >= a && t < a + d) { on = 1; u = (t - a) / d; }
    const f = 150 + 28 * Math.min(1, u / 0.15);
    ph += f / sr;
    if (ph >= 1) ph -= 1;
    const env = on * Math.min(1, u / 0.06) * Math.min(1, (1 - u) / 0.05);
    // the case lifts and slaps the wood once per turn: a clipped, rattling contact
    const contact = Math.max(0, sn(ph) - 0.55) * 4 * (0.85 + 0.15 * (r() * 2 - 1));
    const x = contact * env;
    out[i] = x * 0.4 + counter.run(x) * 1.0;
  }
  chain(out, new Biquad('highpass', sr, 90, 0.7), new Biquad('lowpass', sr, 4000, 0.7));
  return fadeEnds(out, sr, 0.001, 0.05) as Float32Array<ArrayBuffer>;
};

/** Music placeholder (unused so far): a low E power chord through a small amp, slow tremolo, tape wow. */
const endDrone: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const wow = new Drift(r, 0.5, sr);
    const ph = [0, 0, 0];
    const f = [82.41, 123.47, 164.81];
    const cab = new Biquad('lowpass', sr, 2200, 1.2);
    for (let i = 0; i < out.length; i++) {
      const t = i / sr;
      const w = 1 + 0.003 * (wow.next() - 0.5);
      let s = 0;
      for (let k = 0; k < 3; k++) {
        ph[k] += (f[k] * w * (1 + k * 0.0007)) / sr;
        if (ph[k] >= 1) ph[k] -= 1;
        s += 2 * ph[k] - 1;
      }
      const trem = 0.75 + 0.25 * Math.sin(TWO_PI * (2 / sec) * Math.round(sec) * t);
      out[i] = cab.run(softClip(s * 1.5, 2)) * trem;
    }
    chain(out, new Biquad('highpass', sr, 70, 0.7), new Biquad('lowpass', sr, 3000, 0.7));
  });

/**
 * 1.7: three slow knocks on her front door from the landing side, heard from inside: a knuckle's
 * soft pulse (a fist's side, not a rap) into the door panel and the frame, the latch ticking in its
 * keep with each one; ~0.95 s apart, the third a little heavier and later (someone in no hurry).
 */
const knockSlow: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 2.6));
  const N = out.length;
  const times = [0.02, 0.02 + rr(r, 0.92, 0.98), 0.02 + rr(r, 1.9, 1.98)];
  const force = [0.85, 0.8, 1];
  for (let k = 0; k < 3; k++) {
    const at = times[k];
    const exc = new Float32Array(N);
    addPulse(exc, sr, at, 0.0035, force[k]);
    addPulse(exc, sr, at + rr(r, 0.012, 0.02), 0.002, force[k] * 0.2);
    ring(out, exc, new ModeBank(WOOD_DOOR, sr, rr(r, 0.88, 0.94)), 1.3);
    // the frame and the wall: a low thud through the boards
    ring(out, exc, new ModeBank([[62, 0.1, 1], [96, 0.06, 0.5]], sr), 0.14);
    const latch = new Float32Array(N);
    addTick(latch, sr, r, at + rr(r, 0.004, 0.009), 0.0003, 0.3 * force[k]);
    ring(out, latch, new ModeBank(LATCH, sr, rr(r, 0.95, 1.05)), 4);
  }
  chain(out, new Biquad('highpass', sr, 45, 0.7), new Biquad('lowpass', sr, 3800, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.2) as Float32Array<ArrayBuffer>;
};

/** 1.7's watch: a single knock on a door panel (`fist` 1, as knockSlow's), or one knuckle's light tap (0: shorter, higher, no wall in it). */
const knockOnce = (sr: number, r: () => number, fist: number): Float32Array<ArrayBuffer> => {
  const out = new Float32Array(len(sr, 0.7));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.004, fist ? 0.0035 : 0.0015, 0.9);
  ring(out, exc, new ModeBank(WOOD_DOOR, sr, fist ? rr(r, 0.88, 0.94) : rr(r, 1.2, 1.3)), 1.3);
  if (fist) ring(out, exc, new ModeBank([[62, 0.1, 1], [96, 0.06, 0.5]], sr), 0.14);
  const latch = new Float32Array(out.length);
  addTick(latch, sr, r, 0.01, 0.0003, 0.25);
  ring(out, latch, new ModeBank(LATCH, sr), fist ? 4 : 1.5);
  chain(out, new Biquad('highpass', sr, fist ? 45 : 140, 0.7), new Biquad('lowpass', sr, 4200, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.15) as Float32Array<ArrayBuffer>;
};

/**
 * 1.7: the suit's charger plug yanked out of the wall: the prongs dragging out of the socket's
 * springs (a short metal scrape), the snap as they clear, the plug's body knocking the skirting
 * and the cable's slap on the boards.
 */
const plugYank: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.5));
  addCreak(out, sr, r, { at: 0, dur: 0.07, rate: (u) => 900 + 1400 * u, press: (u) => Math.sin(Math.PI * u) * 0.8, jitter: 0.6, modes: [[2400, 0.006, 1], [3900, 0.004, 0.6], [5600, 0.003, 0.3]], grain: 0.3 }, 0.5);
  const snap = new Float32Array(out.length);
  addTick(snap, sr, r, 0.075, 0.0002, 1);
  ring(out, snap, new ModeBank([[1800, 0.012, 1], [3300, 0.008, 0.5]], sr), 6);
  const knock = new Float32Array(out.length);
  addPulse(knock, sr, 0.16, 0.002, 0.6);
  addPulse(knock, sr, 0.27, 0.004, 0.35);
  ring(out, knock, new ModeBank([[310, 0.03, 1], [720, 0.02, 0.5], [1500, 0.01, 0.3]], sr), 1);
  chain(out, new Biquad('highpass', sr, 90, 0.7), new Biquad('lowpass', sr, 7000, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.08) as Float32Array<ArrayBuffer>;
};

// ---------------------------------------------------------------------------
// the renders by name
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Phase 4: Leah's suit screen and the scare library
// ---------------------------------------------------------------------------

/**
 * Leah's own suit screen (SuitOverlay): a cheap CRT strapped to her chest, heard from
 * inside the coat. Mostly LOW, so an eater's static (1.5-7 kHz) still climbs out over it:
 * the 60 Hz transformer buzz (a soft-clipped core and its harmonics up to ~900 Hz, beating
 * a little as the mains drift), the line transformer's faint chatter, and only a trace of
 * the screen's hiss and a crackle now and then above 2 kHz. SuitOverlay raises its rate
 * (pitch) and level as an eater nears.
 */
const suitHum: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const wob = new Drift(r, 0.4, sr);
    const lvl = new Drift(r, 0.9, sr);
    const hp = new Biquad('highpass', sr, 2200, 0.7);
    const lp = new Biquad('lowpass', sr, 5200, 0.7);
    let ph = 0;
    let ph2 = 0;
    for (let i = 0; i < out.length; i++) {
      const w = wob.next();
      ph += (60 * (1 + 0.004 * (w - 0.5))) / sr;
      ph2 += (120.3 + 0.6 * (w - 0.5)) / sr;
      const core = softClip(sn(ph) * 1.6 + 0.25 * sn(3 * ph), 2.4);
      const buzz = sn(ph2) * 0.35 + sn(2 * ph2 + 0.13) * 0.18 + sn(4 * ph2 + 0.41) * 0.08;
      const hiss = lp.run(hp.run(r() * 2 - 1)) * 0.05;
      out[i] = core * 0.5 + buzz * (0.6 + 0.4 * lvl.next()) + hiss;
    }
    // a crackle every second or so: dust on the glass discharging
    let t = rr(r, 0.2, 0.8);
    const dur = out.length / sr;
    while (t < dur - 0.05) {
      const a = Math.round(t * sr);
      const g = rr(r, 0.06, 0.22);
      const w = rr(r, 3, 9);
      for (let i = 0; i < w * 5 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / w);
      t += rr(r, 0.35, 1.6);
    }
    chain(out, new Biquad('highpass', sr, 45, 0.7), new Biquad('lowpass', sr, 6500, 0.7));
  });

/**
 * Her suit's screen powering on (SuitOverlay.switchOn): the switch's click, the degauss
 * coil's thoom with its 60 Hz wobble, the flyback whine climbing as the tube charges,
 * and the static swelling in behind it. ~1.3 s, about a heavy step.
 */
const suitOn: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.3));
  const exc = new Float32Array(out.length);
  addTick(exc, sr, r, 0.004, 0.0002, 1);
  ring(out, exc, new ModeBank([[2300, 0.008, 0.7], [3700, 0.006, 0.5], [900, 0.012, 0.3]], sr), 0.6);
  const hp = new Biquad('highpass', sr, 1600, 0.7);
  let ph = 0;
  let pw = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    // degauss: a 60 Hz swell under a slower wobble, gone in ~0.6 s
    ph += (60 + 8 * Math.sin(TWO_PI * 3 * t)) / sr;
    const dg = t > 0.03 ? Math.min(1, (t - 0.03) / 0.05) * Math.exp(-(t - 0.03) / 0.22) : 0;
    // flyback whine: rises from ~3 kHz toward ~7.6 kHz as the tube charges, faint
    pw += (3000 + 4600 * (1 - Math.exp(-t / 0.18))) / sr;
    const wh = t > 0.06 ? 0.035 * Math.min(1, (t - 0.06) / 0.1) * Math.exp(-(t - 0.06) / 0.5) : 0;
    // the static fades in behind
    const st = t > 0.18 ? Math.min(1, (t - 0.18) / 0.45) * (t > 0.85 ? Math.exp(-(t - 0.85) / 0.14) : 1) : 0;
    out[i] += softClip(sn(ph) * 2.2, 1.5) * 0.7 * dg + sn(pw) * wh + hp.run(r() * 2 - 1) * 0.18 * st;
  }
  chain(out, new Biquad('highpass', sr, 40, 0.7), new Biquad('lowpass', sr, 8000, 0.7));
  return fadeEnds(out, sr, 0.0005, 0.12) as Float32Array<ArrayBuffer>;
};

/**
 * windowSlam: a body thrown flat against a window from outside. The hit is a heavy, soft
 * contact (hands and chest: a long pulse into the low body modes of a wall and frame, the
 * thud you feel), the pane's own modes ringing over it, the glass rattling in its putty a
 * moment after (a few dry ticks), and the faint squeal of skin dragging on the glass.
 */
const glassSlam: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.5));
  const body = new Float32Array(out.length);
  addPulse(body, sr, 0.004, 0.011, 2.2);
  addPulse(body, sr, 0.022, 0.008, 1.1); // the second hand a moment after the first
  // the wall and frame take it as a dull, damped mass: many low modes, none of them ringing
  ring(out, body, new ModeBank([[58, 0.045, 0.7], [83, 0.04, 0.8], [117, 0.032, 0.7], [161, 0.026, 0.55], [224, 0.02, 0.4], [305, 0.015, 0.3]], sr), 1);
  // the soft weight of a body (low-passed noise under the modes)
  const lp = new Biquad('lowpass', sr, 220, 0.7);
  for (let i = 0; i < out.length; i++) {
    const tt = i / sr;
    const e = (tt > 0.004 ? Math.exp(-(tt - 0.004) / 0.05) : 0) + (tt > 0.022 ? 0.5 * Math.exp(-(tt - 0.022) / 0.04) : 0);
    out[i] += lp.run(r() * 2 - 1) * 0.9 * e;
  }
  const pane = new Float32Array(out.length);
  addPulse(pane, sr, 0.004, 0.004, 1);
  addPulse(pane, sr, 0.022, 0.003, 0.6);
  ring(out, pane, new ModeBank([[410, 0.16, 0.5], [960, 0.12, 0.45], [1730, 0.08, 0.4], [2870, 0.05, 0.3], [4120, 0.03, 0.2]], sr), 0.5);
  // the pane rattles in the frame: dry ticks thinning out
  const rat = new Float32Array(out.length);
  let t = 0.05;
  for (let k = 0; k < 9; k++) {
    addTick(rat, sr, r, t, 0.0003, 0.7 * Math.exp(-k / 3));
    t += rr(r, 0.018, 0.05) * (1 + k * 0.25);
  }
  ring(out, rat, new ModeBank([[1450, 0.01, 0.6], [2600, 0.008, 0.5], [3900, 0.006, 0.3]], sr), 0.5);
  // skin squealing down the glass
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const tt = i / sr;
    if (tt < 0.35 || tt > 1.25) continue;
    const u = (tt - 0.35) / 0.9;
    const e = Math.sin(Math.PI * u) ** 2 * (0.6 + 0.4 * (r() * 2 - 1)) * 0.025;
    ph += (900 - 260 * u + 40 * Math.sin(TWO_PI * 23 * tt)) / sr;
    out[i] += e * (sn(ph) + 0.4 * sn(2.01 * ph));
  }
  chain(out, new Biquad('highpass', sr, 35, 0.7), new Biquad('lowpass', sr, 7000, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.2) as Float32Array<ArrayBuffer>;
};

/**
 * footstepsStop: someone else's step on wet concrete behind her: a hard leather heel
 * (a short heavy pulse into low ground modes, a grit burst), then the sole slapping down
 * ~70 ms later, softer. Heavier and slower-sounding than Leah's own steps, so it is
 * never mistaken for an echo of hers.
 */
const stalkerStep: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.5));
  const exc = new Float32Array(out.length);
  addPulse(exc, sr, 0.003, 0.0016, 1.6);
  addPulse(exc, sr, 0.072, 0.0035, 0.7);
  ring(out, exc, new ModeBank([[118, 0.03, 1], [190, 0.022, 0.6], [320, 0.012, 0.35], [760, 0.006, 0.2]], sr), 1);
  const bp = new Biquad('bandpass', sr, 2600, 0.8);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const grit = (t > 0.003 ? Math.exp(-(t - 0.003) / 0.012) : 0) + (t > 0.072 ? 0.6 * Math.exp(-(t - 0.072) / 0.02) : 0);
    out[i] += bp.run(r() * 2 - 1) * 0.35 * grit;
  }
  chain(out, new Biquad('highpass', sr, 60, 0.7), new Biquad('lowpass', sr, 6000, 0.7));
  return fadeEnds(out, sr, 0.0003, 0.08) as Float32Array<ArrayBuffer>;
};

/**
 * flicker: a failing contact arcing in a fitting (the flickering light's buzz, its level
 * following the flicker): a harsh 100/120 Hz buzz that comes and goes in irregular bursts,
 * with the arc's crackle riding it.
 */
const arcBuzz: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const gate = new Drift(r, 3.5, sr);
    const lvl = new Drift(r, 0.7, sr);
    const hp = new Biquad('highpass', sr, 1800, 0.7);
    let ph = 0;
    for (let i = 0; i < out.length; i++) {
      ph += 120 / sr;
      if (ph >= 1) ph -= 1;
      const g = gate.next();
      const on = g > 0.35 ? Math.min(1, (g - 0.35) * 4) : 0;
      const buzz = softClip((2 * ph - 1) * 2 + 0.6 * sn(2 * ph), 2) * 0.4;
      out[i] = (buzz * on + hp.run(r() * 2 - 1) * 0.12 * on * on) * (0.6 + 0.4 * lvl.next());
    }
    let t = rr(r, 0.05, 0.2);
    const dur = out.length / sr;
    while (t < dur - 0.05) {
      const a = Math.round(t * sr);
      const g = rr(r, 0.2, 0.8);
      const w = rr(r, 2, 6);
      for (let i = 0; i < w * 5 && a + i < out.length; i++) out[a + i] += g * (r() * 2 - 1) * Math.exp(-i / w);
      t += rr(r, 0.04, 0.5);
    }
    chain(out, new Biquad('highpass', sr, 80, 0.7), new Biquad('lowpass', sr, 6000, 0.7));
  });

/** The chase's tempo (beats a minute): 16 beats = 9.6 s, the bed's loop. */
export const CHASE_BPM = 100;

/** A kick: a sine swept from `f0` down to `f1` Hz with a fast decay, a click on its front. */
function addKick(out: Float32Array, sr: number, at: number, amp: number, f0 = 110, f1 = 42, tau = 0.16): void {
  const a = Math.round(at * sr);
  const n = Math.min(out.length - a, Math.round(tau * 6 * sr));
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.03);
    ph += f / sr;
    out[a + i] += amp * Math.exp(-t / tau) * Math.min(1, i / (sr * 0.001)) * sn(ph);
  }
}

/**
 * The chase bed (music bus, a 9.6 s loop at CHASE_BPM): dread that runs. A low sour drone (two
 * detuned saws on E1 through a dark filter, a tritone ghost above), a heartbeat kick on the beat
 * with a stumbling double on the fourth, a muffled tom answering, and a tick of brushed metal on
 * the off-beats; tape wow over it all. Not a tune: a pulse to run to.
 */
const chaseBed: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const beat = 60 / CHASE_BPM;
    const N = out.length;
    const wow = new Drift(r, 0.4, sr);
    const lp = new Biquad('lowpass', sr, 320, 0.9);
    const ph = [0, 0, 0];
    const f = [41.2, 41.45, 58.27];
    for (let i = 0; i < N; i++) {
      const w = 1 + 0.004 * (wow.next() - 0.5);
      let d = 0;
      for (let k = 0; k < 3; k++) {
        ph[k] += (f[k] * w) / sr;
        if (ph[k] >= 1) ph[k] -= 1;
        d += (2 * ph[k] - 1) * (k === 2 ? 0.25 : 0.5);
      }
      out[i] = lp.run(softClip(d * 1.4, 1.5)) * 0.55;
    }
    const total = N / sr;
    const hatBp = new Biquad('bandpass', sr, 6200, 1.4);
    const hat = new Float32Array(N);
    for (let b = 0; b * beat < total; b++) {
      const t = b * beat;
      addKick(out, sr, t + 0.002, b % 4 === 0 ? 0.95 : 0.7);
      if (b % 4 === 3) addKick(out, sr, t + beat * 0.42, 0.45, 95, 40, 0.12);
      if (b % 2 === 1) addKick(out, sr, t + beat * 0.5, 0.32, 180, 90, 0.09);
      // the off-beat tick: a short burst of noise, an envelope cut to a few milliseconds
      const a = Math.round((t + beat * 0.5) * sr);
      const g = 0.18 * (0.8 + 0.4 * r());
      for (let i = 0; i < Math.round(0.03 * sr) && a + i < N; i++) hat[a + i] += g * (r() * 2 - 1) * Math.exp(-i / (sr * 0.008));
    }
    for (let i = 0; i < N; i++) out[i] += hatBp.run(hat[i]);
    chain(out, new Biquad('highpass', sr, 32, 0.7), new Biquad('lowpass', sr, 7000, 0.7));
  });

/**
 * The chase's peak layer (music bus, 19.2 s: two of the bed's loops), raised by the scene for the
 * final stretch: a high bowed cluster (E5, F5, B5: a minor second and a tritone) in a fast
 * tremolo that never settles, a metal stab on each bar's downbeat ringing out, and a slow swell
 * across the loop so the second half leans harder than the first.
 */
const chasePeak: Render = (sr, r, sec) =>
  seamless(sr, sec, LOOP_X, (out) => {
    const N = out.length;
    const bar = (4 * 60) / CHASE_BPM;
    const f = [659.3, 698.5, 987.8, 1318.5];
    const ph = [r(), r(), r(), r()];
    const vib = new Drift(r, 4.5, sr);
    const bp = new Biquad('bandpass', sr, 1100, 0.6);
    const loopLen = sec > 0 ? sec : N / sr;
    for (let i = 0; i < N; i++) {
      const t = i / sr;
      const v = 1 + 0.003 * (vib.next() - 0.5);
      let s = 0;
      for (let k = 0; k < 4; k++) {
        ph[k] += (f[k] * v * (1 + k * 0.0011)) / sr;
        if (ph[k] >= 1) ph[k] -= 1;
        s += (2 * ph[k] - 1) * (k === 3 ? 0.25 : 0.5);
      }
      const trem = 0.55 + 0.45 * Math.abs(sn(t * 6.25));
      const swell = 0.7 + 0.3 * Math.sin(Math.PI * ((t % loopLen) / loopLen));
      out[i] = bp.run(s) * trem * swell;
    }
    for (let b = 0; b * bar < N / sr; b++) {
      const exc = new Float32Array(N);
      addPulse(exc, sr, b * bar + 0.004, 0.0012, 1.2);
      ring(out, exc, new ModeBank([[523, 0.5, 1], [1260, 0.3, 0.6], [2210, 0.18, 0.35], [3470, 0.1, 0.2]], sr, rr(r, 0.97, 1.03)), 0.5);
    }
    chain(out, new Biquad('highpass', sr, 180, 0.7), new Biquad('lowpass', sr, 6500, 0.7));
  });

/**
 * A vault (1.0 s): both palms slap down on the obstacle (a short hard contact into a dull metal /
 * concrete body), the coat swishes over it, and she lands on the far side (a heavy heel thud and
 * a scuff of grit).
 */
const vaultHop: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.0));
  const N = out.length;
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.03, 0.0022, 1);
  addPulse(exc, sr, 0.045, 0.0026, 0.8);
  ring(out, exc, new ModeBank([[180, 0.05, 1], [410, 0.03, 0.6], [930, 0.016, 0.35], [2100, 0.008, 0.2]], sr, rr(r, 0.95, 1.05)), 1);
  const land = new Float32Array(N);
  addPulse(land, sr, 0.7, 0.006, 1.4);
  addPulse(land, sr, 0.735, 0.004, 0.6);
  ring(out, land, new ModeBank([[62, 0.09, 1], [118, 0.05, 0.5], [260, 0.02, 0.25]], sr), 1.1);
  const swish = new Biquad('bandpass', sr, 1500, 0.7);
  const grit = new Biquad('bandpass', sr, 3200, 1.2);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const sw = t > 0.08 && t < 0.62 ? Math.sin((Math.PI * (t - 0.08)) / 0.54) : 0;
    out[i] += swish.run(r() * 2 - 1) * 0.22 * sw * sw;
    const g = t > 0.7 ? Math.exp(-(t - 0.7) / 0.05) : 0;
    out[i] += grit.run(r() * 2 - 1) * 0.3 * g;
  }
  chain(out, new Biquad('highpass', sr, 45, 0.7), new Biquad('lowpass', sr, 7000, 0.7));
  return fadeEnds(out, sr, 0.001, 0.12) as Float32Array<ArrayBuffer>;
};

/**
 * Her shoulder dragging along a wall in a squeeze (0.45 s): the coat's cloth caught and released
 * on brick (stick-slip into small grit modes) under a dry rasp.
 */
const shoulderScrape: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 0.45));
  addCreak(out, sr, r, { at: 0.01, dur: 0.36, rate: (u) => 60 + 90 * Math.sin(Math.PI * u), press: (u) => Math.sin(Math.PI * u), jitter: 0.8, modes: [[820, 0.006, 1], [1650, 0.004, 0.6], [2900, 0.003, 0.4]], grain: 0.5 }, 0.7);
  const bp = new Biquad('bandpass', sr, 2400, 0.9);
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    out[i] += bp.run(r() * 2 - 1) * 0.18 * Math.sin(Math.PI * Math.min(1, u * 1.2));
  }
  chain(out, new Biquad('highpass', sr, 150, 0.7), new Biquad('lowpass', sr, 6000, 0.7));
  return fadeEnds(out, sr, 0.004, 0.06) as Float32Array<ArrayBuffer>;
};

const RENDER: Record<FoleyName, Render> = {
  dropBright: (sr, r) => drop(sr, r, rr(r, 1150, 1350), 0.012, 5000),
  dropSoft: (sr, r) => drop(sr, r, rr(r, 700, 850), 0.018, 2600),
  drip: (sr, r) => drop(sr, r, rr(r, 950, 1100), 0.022, 4000),
  trickle,
  crackle,
  birdChirp,
  birdsMorning,
  doorStreet: (sr, r) => door(sr, r, { sec: 0.9, latch: [0.004], impact: { at: 0.012, force: 1, mass: 1.5 }, rattle: 0.5, glass: 0.25, thump: 0.8, latchGain: 1.5 }),
  doorCloset: (sr, r) => door(sr, r, { sec: 0.7, latch: [0.01], impact: { at: 0.016, force: 0.7, mass: 0.9 }, rattle: 0.25, thump: 0.3 }),
  doorBack: (sr, r) => door(sr, r, { sec: 1.0, latch: [0.004, 0.62], creak: { at: 0.05, dur: 0.5, rate: [160, 240], press: 0.6, squeal: 0.25 }, impact: { at: 0.64, force: 0.6, mass: 1.1 }, rattle: 0.4, glass: 0.5, thump: 0.3 }),
  doorFront: (sr, r) => door(sr, r, { sec: 0.85, latch: [0.003], impact: { at: 0.01, force: 1, mass: 1.35 }, rattle: 0.6, thump: 0.6 }),
  doorShop: (sr, r) => door(sr, r, { sec: 0.9, latch: [0.006], impact: { at: 0.012, force: 0.8, mass: 1.1 }, rattle: 0.3, glass: 1, thump: 0.4 }),
  closetOpen: (sr, r) => door(sr, r, { sec: 1.05, latch: [0.01], creak: { at: 0.06, dur: 0.85, rate: [150, 330], press: 1, squeal: 1 } }),
  frontDoorOpen: (sr, r) => door(sr, r, { sec: 1.45, latch: [0.008, 0.03], creak: { at: 0.12, dur: 1.15, rate: [95, 210], press: 1, squeal: 0.7 } }),
  creakBoard: (sr, r) => boardCreak(sr, r, 0.65, [45, 95], 0.95),
  creakFloor: (sr, r) => boardCreak(sr, r, 0.45, [60, 120], 1.1),
  handover,
  tvOff,
  tvFlicker,
  tvRelay,
  potLid,
  patter,
  clap,
  giggle,
  plates,
  bottleDown,
  fridgeOpen,
  photoTouch,
  clockTick,
  clockTock,
  shopBell,
  counterBell,
  slide,
  setDown,
  switchClick,
  dialDetent,
  tuningLock,
  suitBurst,
  suitWarn,
  phoneBuzz,
  mainsHum,
  tubeBuzz,
  rainDistant,
  sirenDistant,
  tvHiss: (sr, r, sec) => tvHissLoop(sr, r, sec, 1200, 7000, 3100, 1.2),
  tvHissFlat: (sr, r, sec) => tvHissLoop(sr, r, sec, 1100, 6500, 2600, 2),
  screenHiss: (sr, r, sec) => tvHissLoop(sr, r, sec, 1500, 6500, 3600, 0.8),
  radioStatic,
  radioHiss,
  tuningCarrier,
  tvWarp,
  endDrone,
  windStreet: (sr, r, sec) => windLoop(sr, r, sec, 140, 620, 0.25, 520),
  windHouse: (sr, r, sec) => windLoop(sr, r, sec, 120, 900, 0.5, 680),
  wires,
  trafficStreet: (sr, r, sec) => trafficLoop(sr, r, sec, 45, 280, 0.25, 0),
  trafficHouse: (sr, r, sec) => trafficLoop(sr, r, sec, 40, 380, 0.2, 1),
  trafficShop: (sr, r, sec) => trafficLoop(sr, r, sec, 120, 700, 0.3, 1),
  cityApt: (sr, r, sec) => trafficLoop(sr, r, sec, 90, 900, 0.35, 2),
  roomApt,
  fridgeHum: (sr, r, sec) => fridgeLoop(sr, r, sec, 0),
  fridgeApt: (sr, r, sec) => fridgeLoop(sr, r, sec, 0.67),
  shopHum,
  tvHum,
  sizzle,
  simmer,
  suitHum,
  suitOn,
  glassSlam,
  stalkerStep,
  arcBuzz,
  knockSlow,
  plugYank,
  chaseBed,
  chasePeak,
  vaultHop,
  shoulderScrape,
  knockOne: (sr, r) => knockOnce(sr, r, 1),
  knockTap: (sr, r) => knockOnce(sr, r, 0),
};

