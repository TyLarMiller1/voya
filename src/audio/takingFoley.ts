import { addPulse, addTick, Biquad, Drift, fadeEnds, levelSoft, ModeBank, OnePole, rng, seamless, softClip } from './dsp';

/**
 * P.1's taking (the hold-still set piece: scenes.json p1 beats.hold_still) placeholders,
 * procedural in the manner of chaseFoley.ts (assets.json `{ "kind": "synth", "synth": "<name>" }`,
 * dispatched by placeholderAudio.synthNamed), levelled on the K-weighted meter
 * (TAKING_LEVELS), deterministic per name. Stand-ins until voice and foley recordings exist:
 * the two voices are the ones to replace first.
 *
 *  - motherScream: her wordless scream as he is taken: a strained voice thrown up from ~480 Hz
 *    to ~760 Hz, breaking twice, a snatched breath between two cries, the second ragged. 2.3 s.
 *  - fatherCry: his shout as it lifts him: a man's chest voice (~170 Hz rising to ~260 Hz),
 *    rough, cut off by the arm on his throat into a choke. 1.5 s.
 *  - struggle: the fight in the hall: boot heels scuffing and kicking on boards, two blows of a
 *    body against a plaster wall, cloth. 3.6 s.
 *  - nails: fingernails raked along painted wood as a hand is dragged off it: four short
 *    stuttering scrapes, each higher and shorter. 1.0 s.
 *  - dragBody: a body hauled over floorboards: cloth hissing on wood in surges, heels and
 *    palms knocking the boards, a board giving now and then. A seamless DRAG_LOOP_SEC loop.
 *  - doorSlam: an inner door thrown shut: the slab's low thud, the frame's knock, the latch,
 *    the wall's shudder after it. 1.1 s.
 *  - bodyFall: a small set dropped on boards (a plastic case clattering twice) and, 0.7 s after
 *    it, a body going down full length: knees, then chest and palms. 1.5 s.
 *  - hushBreath: a child's breath held in behind her fingers: short shaking breaths through
 *    the nose, a swallowed sob every few. A seamless BREATH_LOOP_SEC loop.
 *
 * Unreal: the rendered WAVs (`npm run audio:placeholders`) are the SoundWave sources.
 */

/** [K-weighted target LUFS on the buffer, 'M' (loudest 400 ms) or 'S' (loudest 3 s), peak ceiling dBFS]. */
export type TakingLevel = readonly [number, 'M' | 'S', number];

export const TAKING_LEVELS = {
  motherScream: [-15, 'M', -7],
  fatherCry: [-16, 'M', -7],
  struggle: [-20, 'M', -7],
  nails: [-25, 'M', -10],
  dragBody: [-24, 'S', -9],
  doorSlam: [-17, 'M', -5],
  bodyFall: [-19, 'M', -6],
  hushBreath: [-30, 'S', -14],
} as const satisfies Record<string, TakingLevel>;

export type TakingName = keyof typeof TAKING_LEVELS;

/** The loops' lengths (s): unique, >= 6 s (never audibly repeating). */
export const DRAG_LOOP_SEC = 6.9;
export const BREATH_LOOP_SEC = 8.7;

const SEEDS: Record<TakingName, number> = {
  motherScream: 0x1801, fatherCry: 0x1802, struggle: 0x1803, nails: 0x1804, dragBody: 0x1805, doorSlam: 0x1806, bodyFall: 0x1807, hushBreath: 0x1808,
};

/** Render a taking synth by name (mono, `sr` Hz), or null for a name that is not one. */
export function synthTaking(name: string, sr: number): Float32Array<ArrayBuffer> | null {
  if (!(name in TAKING_LEVELS)) return null;
  const n = name as TakingName;
  const x = RENDER[n](sr, rng(SEEDS[n]));
  const [lufs, by, ceilDb] = TAKING_LEVELS[n];
  return levelSoft(x, sr, lufs, by, 10 ** (ceilDb / 20));
}

type Render = (sr: number, r: () => number) => Float32Array<ArrayBuffer>;

const len = (sr: number, sec: number) => Math.round(sr * sec);
const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * A strained voice: a sawtooth with breath noise through three formants, soft-clipped.
 * `f0(t)` the pitch, `amp(t)` the envelope, `open(t)` 0 ("eh", closed) .. 1 ("ah", wide).
 */
function voice(out: Float32Array, sr: number, r: () => number, f0: (t: number) => number, amp: (t: number) => number, open: (t: number) => number, formants: [number, number, number], rough: number): void {
  const f1 = new Biquad('bandpass', sr, formants[0], 4);
  const f2 = new Biquad('bandpass', sr, formants[1], 6);
  const f3 = new Biquad('bandpass', sr, formants[2], 8);
  const jit = new Drift(r, 38, sr);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const a = amp(t);
    if (a <= 0) continue;
    const o = open(t);
    if ((i & 63) === 0) {
      f1.set(formants[0] * (0.6 + 0.55 * o), 4);
      f2.set(formants[1] * (1.25 - 0.3 * o), 6);
    }
    ph += (f0(t) * (1 + rough * (jit.next() - 0.5))) / sr;
    if (ph >= 1) ph -= 1;
    const src = (2 * ph - 1) * 0.8 + (r() * 2 - 1) * (0.2 + 0.5 * rough);
    out[i] += softClip((f1.run(src) + f2.run(src) * 0.6 + f3.run(src) * 0.28) * a, 2.4);
  }
}

const motherScream: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 2.3));
  // two cries with a snatched breath between; the second higher, longer and breaking
  const env = (t: number) => smooth(0, 0.05, t) * (1 - smooth(0.62, 0.74, t)) + smooth(0.92, 0.98, t) * (1 - smooth(1.95, 2.25, t)) * (1 - 0.35 * smooth(1.5, 1.52, t) * (1 - smooth(1.56, 1.6, t)));
  const f0 = (t: number) => (t < 0.85 ? 480 + 190 * smooth(0, 0.22, t) - 60 * smooth(0.45, 0.72, t) : 560 + 210 * smooth(0.92, 1.2, t) - 150 * smooth(1.6, 2.2, t)) + (5 + 16 * smooth(1.0, 2.0, t)) * Math.sin(2 * Math.PI * 6.3 * t);
  voice(out, sr, r, f0, env, (t) => 0.75 + 0.25 * smooth(0.9, 1.2, t), [800, 1250, 2900], 0.05);
  // the breath between them
  const br = new Biquad('bandpass', sr, 1900, 1.2);
  for (let i = len(sr, 0.7); i < len(sr, 0.95) && i < out.length; i++) {
    const t = i / sr;
    out[i] += br.run(r() * 2 - 1) * 0.25 * smooth(0.7, 0.78, t) * (1 - smooth(0.86, 0.95, t));
  }
  return fadeEnds(out, sr, 0.002, 0.05) as Float32Array<ArrayBuffer>;
};

const fatherCry: Render = (sr, r) => {
  const out = new Float32Array(len(sr, 1.5));
  // one shout, strangled at 0.75 s into a choke: the pitch cracks up, the mouth is shut for him
  const env = (t: number) => smooth(0, 0.04, t) * (1 - 0.72 * smooth(0.72, 0.8, t)) * (1 - smooth(1.15, 1.45, t));
  const f0 = (t: number) => 172 + 90 * smooth(0, 0.3, t) + 60 * smooth(0.7, 0.8, t) - 70 * smooth(0.9, 1.4, t);
  voice(out, sr, r, f0, env, (t) => 0.9 - 0.75 * smooth(0.7, 0.82, t), [720, 1150, 2500], 0.16);
  // the choke: glottal stops under the squeezed voice
  const exc = new Float32Array(out.length);
  for (let t = 0.82; t < 1.38; t += 0.07 + 0.05 * r()) addTick(exc, sr, r, t, 0.002, 0.5 * (1 - smooth(1.0, 1.4, t)));
  const throat = new ModeBank([[210, 0.02, 1], [480, 0.012, 0.6]], sr);
  for (let i = 0; i < out.length; i++) out[i] += throat.run(exc[i]) * 0.6;
  return fadeEnds(out, sr, 0.002, 0.06) as Float32Array<ArrayBuffer>;
};

/** A hard heel or a palm on a floorboard: a short contact into a board's modes. */
function boardHits(sr: number, r: () => number, n: number, at: [number, number][]): Float32Array {
  const exc = new Float32Array(n);
  for (const [t, a] of at) {
    addPulse(exc, sr, t, 0.003 + 0.003 * r(), a);
    addTick(exc, sr, r, t + 0.001, 0.0012, a * 0.35);
  }
  const board = new ModeBank([[92, 0.055, 1], [178, 0.04, 0.7], [310, 0.025, 0.45], [690, 0.012, 0.25], [1450, 0.006, 0.12]], sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = board.run(exc[i]);
  return out;
}

const struggle: Render = (sr, r) => {
  const N = len(sr, 3.6);
  const out = new Float32Array(N);
  // heels kicking and scuffing for the floor, irregular, in bursts
  const kicks: [number, number][] = [];
  for (let t = 0.05; t < 3.4; t += 0.09 + 0.26 * r() * r()) kicks.push([t, 0.35 + 0.65 * r()]);
  const hits = boardHits(sr, r, N, kicks);
  // two blows against the plaster: a shoulder, then both of them
  const wallExc = new Float32Array(N);
  addPulse(wallExc, sr, 0.9, 0.012, 2.0);
  addPulse(wallExc, sr, 2.15, 0.014, 2.6);
  const wall = new ModeBank([[58, 0.11, 1], [96, 0.08, 0.6], [150, 0.05, 0.35], [420, 0.012, 0.12]], sr);
  // the scuffs and the cloth
  const scuff = new Biquad('bandpass', sr, 1700, 0.9);
  const cloth = new Biquad('bandpass', sr, 3400, 0.7);
  const surge = new Drift(r, 5, sr);
  const lp = new OnePole(5200, sr);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const s = surge.next();
    const sc = s > 0.55 ? (s - 0.55) * 2.2 : 0;
    out[i] = lp.run(hits[i] * 1.0 + wall.run(wallExc[i]) * 1.3 + scuff.run(n) * sc * 0.5 + cloth.run(n) * 0.1 * (0.3 + s)) * (1 - smooth(3.2, 3.6, t));
  }
  return fadeEnds(out, sr, 0.003, 0.2) as Float32Array<ArrayBuffer>;
};

const nails: Render = (sr, r) => {
  const N = len(sr, 1.0);
  const out = new Float32Array(N);
  const bp = new Biquad('bandpass', sr, 2600, 3.5);
  const hi = new Biquad('bandpass', sr, 5200, 2.5);
  const wood = new ModeBank([[340, 0.02, 1], [760, 0.012, 0.6]], sr);
  // four scrapes, each a stick-slip stutter (a sawtooth grain speeding up) through the wood
  const marks: [number, number, number][] = [[0.02, 0.2, 1], [0.27, 0.16, 0.85], [0.5, 0.14, 0.9], [0.72, 0.22, 1.1]];
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    let g = 0;
    let rate = 0;
    for (const [a, d, k] of marks) {
      if (t >= a && t < a + d) {
        const u = (t - a) / d;
        g = Math.sin(Math.PI * Math.min(1, u * 1.4)) * k;
        rate = 70 + 240 * u * k;
      }
    }
    ph += rate / sr;
    if (ph >= 1) ph -= 1;
    const grain = g > 0 ? (ph < 0.12 ? 1 : 0) * (0.6 + 0.4 * r()) : 0;
    const n = (r() * 2 - 1) * g;
    out[i] = bp.run(n * 0.5 + grain) * 0.8 + hi.run(n) * 0.35 + wood.run(grain) * 0.25;
  }
  return fadeEnds(out, sr, 0.002, 0.08) as Float32Array<ArrayBuffer>;
};

const dragBody: Render = (sr, r) =>
  seamless(sr, DRAG_LOOP_SEC, 0.6, (out) => {
    const N = out.length;
    // the haul comes in pulls: cloth on boards surging about once a second
    const cloth = new Biquad('bandpass', sr, 1300, 0.6);
    const hiss = new Biquad('bandpass', sr, 3800, 0.8);
    const low = new Biquad('lowpass', sr, 260, 0.7);
    const pull = new Drift(r, 1.1, sr);
    const grit = new Drift(r, 14, sr);
    // heels, knees and palms knocking the boards as she goes
    const knocks: [number, number][] = [];
    for (let t = 0.2; t < N / sr - 0.2; t += 0.28 + 0.5 * r()) knocks.push([t, 0.25 + 0.5 * r()]);
    const hits = boardHits(sr, r, N, knocks);
    for (let i = 0; i < N; i++) {
      const n = r() * 2 - 1;
      const p = 0.35 + 0.65 * pull.next();
      const g = 0.6 + 0.4 * grit.next();
      out[i] = cloth.run(n) * 0.7 * p * g + hiss.run(n) * 0.22 * p + low.run(n) * 0.5 * p + hits[i] * 0.55;
    }
  });

const doorSlam: Render = (sr, r) => {
  const N = len(sr, 1.1);
  const out = new Float32Array(N);
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.012, 0.004, 3.0);
  addTick(exc, sr, r, 0.013, 0.002, 0.8);
  addPulse(exc, sr, 0.03, 0.002, 0.6); // the latch
  const slab = new ModeBank([[74, 0.09, 1], [128, 0.07, 0.8], [215, 0.04, 0.5], [520, 0.018, 0.3], [1180, 0.008, 0.2]], sr);
  const frame = new ModeBank([[300, 0.02, 0.6], [880, 0.01, 0.4], [2300, 0.005, 0.25]], sr);
  // the wall's shudder and the air pushed out of the doorway
  const air = new Biquad('lowpass', sr, 700, 0.7);
  const rattle = new Biquad('bandpass', sr, 1900, 3);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const wa = t < 0.012 ? smooth(0, 0.012, t) : Math.exp(-(t - 0.012) / 0.05);
    const wr = t > 0.03 ? Math.exp(-(t - 0.03) / 0.09) * (0.5 + 0.5 * Math.sin(2 * Math.PI * 31 * t)) : 0;
    out[i] = slab.run(exc[i]) * 1.2 + frame.run(exc[i]) * 0.5 + air.run(n) * wa * 0.6 + rattle.run(n) * wr * 0.12;
  }
  return fadeEnds(out, sr, 0.0005, 0.2) as Float32Array<ArrayBuffer>;
};

const bodyFall: Render = (sr, r) => {
  const N = len(sr, 1.5);
  const out = new Float32Array(N);
  // the set: a hollow plastic case hitting a corner, tipping onto its face, settling
  const caseExc = new Float32Array(N);
  addPulse(caseExc, sr, 0.02, 0.0015, 1.6);
  addPulse(caseExc, sr, 0.19, 0.0015, 1.0);
  addPulse(caseExc, sr, 0.3, 0.001, 0.45);
  addTick(caseExc, sr, r, 0.021, 0.001, 0.6);
  const shell = new ModeBank([[410, 0.03, 1], [930, 0.02, 0.7], [1740, 0.012, 0.5], [3100, 0.006, 0.3]], sr);
  // her: knees (0.68 s), then chest and palms (0.78 s), a hand slapping flat (0.86 s)
  const hits = boardHits(sr, r, N, [[0.68, 1.1], [0.78, 2.4], [0.86, 0.8]]);
  const bodyExc = new Float32Array(N);
  addPulse(bodyExc, sr, 0.78, 0.016, 2.6);
  const body = new ModeBank([[55, 0.1, 1], [88, 0.07, 0.6], [140, 0.04, 0.3]], sr);
  // the air knocked out of her
  const breath = new Biquad('bandpass', sr, 1100, 1.3);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const tb = t - 0.8;
    const wb = tb > 0 ? smooth(0, 0.03, tb) * Math.exp(-tb / 0.16) : 0;
    out[i] = shell.run(caseExc[i]) * 0.5 + hits[i] * 0.9 + body.run(bodyExc[i]) * 1.5 + breath.run(r() * 2 - 1) * wb * 0.35;
  }
  return fadeEnds(out, sr, 0.001, 0.2) as Float32Array<ArrayBuffer>;
};

const hushBreath: Render = (sr, r) =>
  seamless(sr, BREATH_LOOP_SEC, 0.5, (out) => {
    const N = out.length;
    // breaths through the nose behind a hand: in (higher, thinner), out (lower), fast and uneven
    const inn = new Biquad('bandpass', sr, 2300, 1.6);
    const outb = new Biquad('bandpass', sr, 1250, 1.3);
    const hand = new Biquad('lowpass', sr, 2800, 0.7);
    const shake = new Drift(r, 9, sr);
    const env = new Float32Array(N);
    const kind = new Float32Array(N);
    let t = 0.1;
    let k = 0;
    while (t < N / sr - 0.3) {
      const sob = k % 5 === 3;
      const din = sob ? 0.16 : 0.34 + 0.12 * r();
      const dout = sob ? 0.2 : 0.4 + 0.2 * r();
      const a = Math.round(t * sr);
      for (let i = 0; i < Math.round(din * sr) && a + i < N; i++) {
        env[a + i] = Math.sin((Math.PI * i) / (din * sr)) * (sob ? 1.2 : 0.8);
        kind[a + i] = 1;
      }
      const b = a + Math.round((din + 0.06) * sr);
      for (let i = 0; i < Math.round(dout * sr) && b + i < N; i++) {
        env[b + i] = Math.sin((Math.PI * i) / (dout * sr)) ** 0.7 * (sob ? 0.5 : 0.65);
        kind[b + i] = 0;
      }
      // a sob comes in two catches
      if (sob) {
        const c = a + Math.round(0.22 * sr);
        for (let i = 0; i < Math.round(0.12 * sr) && c + i < N; i++) {
          env[c + i] = Math.sin((Math.PI * i) / (0.12 * sr));
          kind[c + i] = 1;
        }
      }
      t += din + dout + 0.12 + (sob ? 0.5 : 0.25 * r());
      k++;
    }
    for (let i = 0; i < N; i++) {
      const n = r() * 2 - 1;
      const sh = 0.7 + 0.3 * shake.next();
      out[i] = hand.run((kind[i] > 0.5 ? inn.run(n) : outb.run(n)) * env[i] * sh);
    }
  });

const RENDER: Record<TakingName, Render> = { motherScream, fatherCry, struggle, nails, dragBody, doorSlam, bodyFall, hushBreath };
