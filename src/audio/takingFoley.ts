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
 * The siege and the closet (P.1's rebuild: docs/horror-direction.md):
 *  - wetStep: one heavy bare step, wet: the weight coming down on a board (a low thud through
 *    the board's modes), a wet smack, the squelch as it peels off, a drip after. 1.3 s. The
 *    scene plays it step by step where the thing is (the stairwell's climb, the hall, the room).
 *  - doorTry: the front door tried: the handle turned slowly (the latch's ticks, its spring),
 *    the door pushed until the chain snaps taut (a clank, the chain rattling), the slab's knock
 *    on the barricade; then a second, harder push on the chain. 3.4 s.
 *  - barricadeScrape: the furniture against the door shoved an inch: a jolt, then heavy wood
 *    dragged over boards in stick-slip judders. 2.0 s.
 *  - doorBlow: a blow on the front door: the slab's boom, the chain rattling on its keeper,
 *    the barricade knocking behind it. 1.5 s.
 *  - candleGutter: a candle going out by itself: the flame fluttering, a soft puff. 0.8 s.
 *  - chainRattle: the front door shaken against its chain from outside, quietly, between the
 *    lines: the slab knocking in its frame, the chain's links clinking on the keeper. 1.6 s.
 *
 * The bust-in (P.1's taking, the owner's playtest: "they should bust through the door ... everything
 * goes black in the room and all you hear is a bang. Static and scream."):
 *  - roomDoorBlow: a blow on Leah's bedroom door from the hall (the inner door the father holds
 *    shut with his back): the hollow slab's boom, the latch jumping in its keeper, the frame's
 *    knock and the plaster round it. 1.2 s.
 *  - doorBurst: the door burst in: one huge blow, the jamb splitting (a tearing crack of wood
 *    fibre), the slab thrown back into the wall a beat later, the knob and slivers raining on the
 *    boards. The bang the room hears in the black. 2.0 s.
 *  - staticBurst: her own set's static thrown up loud in her arms as they come in: a roar of
 *    hiss and crackle stuttering at the picture's 15 Hz, sinking back to its hiss. 1.6 s.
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
  wetStep: [-19, 'M', -6],
  doorTry: [-15, 'M', -5],
  barricadeScrape: [-17, 'M', -6],
  doorBlow: [-13, 'M', -4],
  candleGutter: [-33, 'M', -16],
  chainRattle: [-21, 'M', -8],
  roomDoorBlow: [-14, 'M', -4],
  doorBurst: [-10, 'M', -2],
  staticBurst: [-15, 'M', -5],
} as const satisfies Record<string, TakingLevel>;

export type TakingName = keyof typeof TAKING_LEVELS;

/** The loops' lengths (s): unique, >= 6 s (never audibly repeating). */
export const DRAG_LOOP_SEC = 6.9;
export const BREATH_LOOP_SEC = 8.7;

const SEEDS: Record<TakingName, number> = {
  motherScream: 0x1801, fatherCry: 0x1802, struggle: 0x1803, nails: 0x1804, dragBody: 0x1805, doorSlam: 0x1806, bodyFall: 0x1807, hushBreath: 0x1808,
  wetStep: 0x1809, doorTry: 0x180a, barricadeScrape: 0x180b, doorBlow: 0x180c, candleGutter: 0x180d, chainRattle: 0x180e,
  roomDoorBlow: 0x180f, doorBurst: 0x1810, staticBurst: 0x1811,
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

/** A chain on its keeper: a hard metal clank and the links rattling down after it. */
function chainClank(exc: Float32Array, sr: number, r: () => number, at: number, amp: number, rattle: number): void {
  addPulse(exc, sr, at, 0.0008, amp);
  addTick(exc, sr, r, at + 0.0005, 0.0006, amp * 0.8);
  let t = at + 0.03;
  for (let k = 0; k < 9 && t < at + rattle; k++) {
    addTick(exc, sr, r, t, 0.0005, amp * 0.5 * Math.exp(-(t - at) / (rattle * 0.45)) * (0.5 + 0.5 * r()));
    t += 0.028 + 0.045 * r();
  }
}

const wetStep: Render = (sr, r) => {
  const N = len(sr, 1.3);
  const out = new Float32Array(N);
  // the weight down on a board: the heel, then the flat of the foot
  const hits = boardHits(sr, r, N, [[0.02, 1.6], [0.07, 0.9]]);
  const bodyExc = new Float32Array(N);
  addPulse(bodyExc, sr, 0.03, 0.02, 2.2);
  const body = new ModeBank([[48, 0.12, 1], [76, 0.08, 0.5]], sr);
  const smack = new Biquad('bandpass', sr, 950, 1.3);
  const sq = new Biquad('bandpass', sr, 1500, 4);
  const drip = new ModeBank([[1650, 0.04, 1], [2400, 0.02, 0.4]], sr);
  const dripExc = new Float32Array(N);
  addPulse(dripExc, sr, 1.02, 0.0006, 0.5);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    // the wet slap on contact, the squelch as the foot comes up (its band sliding down)
    const sm = t < 0.02 ? 0 : Math.exp(-(t - 0.02) / 0.035);
    const lift = smooth(0.38, 0.46, t) * (1 - smooth(0.62, 0.8, t));
    if ((i & 31) === 0) sq.set(1700 - 1100 * smooth(0.38, 0.8, t), 4);
    out[i] = hits[i] * 0.7 + body.run(bodyExc[i]) * 1.4 + smack.run(n) * sm * 0.9 + sq.run(n) * lift * (0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 31)) * 1.1 + drip.run(dripExc[i]) * 0.5;
  }
  return fadeEnds(out, sr, 0.001, 0.15) as Float32Array<ArrayBuffer>;
};

const doorTry: Render = (sr, r) => {
  const N = len(sr, 3.4);
  const out = new Float32Array(N);
  // the handle turned slowly: the latch's detents, the spring under them
  const latchExc = new Float32Array(N);
  for (let k = 0, t = 0.12; k < 6; k++, t += 0.11 + 0.05 * r()) addTick(latchExc, sr, r, t, 0.0007, 0.35 + 0.2 * k / 5);
  const latch = new ModeBank([[2300, 0.02, 1], [3900, 0.012, 0.6], [5600, 0.006, 0.3]], sr);
  const spring = new Biquad('bandpass', sr, 3100, 6);
  // the door pushed to the chain (1.15 s) and again harder (2.3 s): clank, rattle, the slab's knock
  const chainExc = new Float32Array(N);
  chainClank(chainExc, sr, r, 1.15, 1.4, 0.45);
  chainClank(chainExc, sr, r, 2.3, 1.9, 0.6);
  const chain = new ModeBank([[1850, 0.05, 1], [2700, 0.04, 0.7], [4300, 0.025, 0.5], [6100, 0.012, 0.3]], sr);
  const slab = boardHits(sr, r, N, [[1.16, 1.4], [2.31, 2.0]]);
  const slabLow = new ModeBank([[68, 0.12, 1], [118, 0.08, 0.6]], sr);
  const slabExc = new Float32Array(N);
  addPulse(slabExc, sr, 1.16, 0.01, 1.4);
  addPulse(slabExc, sr, 2.31, 0.012, 2.0);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const sp = smooth(0.1, 0.2, t) * (1 - smooth(0.85, 1.0, t)) * (0.5 + 0.5 * Math.sin(t * 2 * Math.PI * 7));
    out[i] = latch.run(latchExc[i]) * 0.6 + spring.run(n) * sp * 0.05 + chain.run(chainExc[i]) * 0.45 + slab[i] * 0.6 + slabLow.run(slabExc[i]) * 1.2;
  }
  return fadeEnds(out, sr, 0.002, 0.25) as Float32Array<ArrayBuffer>;
};

const barricadeScrape: Render = (sr, r) => {
  const N = len(sr, 2.0);
  const out = new Float32Array(N);
  // the jolt: the whole stack knocked an inch
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.01, 0.012, 2.2);
  const wood = new ModeBank([[62, 0.1, 1], [104, 0.07, 0.7], [170, 0.05, 0.5], [390, 0.02, 0.3]], sr);
  // then dragged: stick-slip judders through the furniture's feet on the boards
  const feet = new ModeBank([[210, 0.03, 1], [450, 0.02, 0.6], [930, 0.012, 0.35]], sr);
  const grit = new Biquad('bandpass', sr, 1300, 0.8);
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const g = smooth(0.06, 0.16, t) * (1 - smooth(0.9, 1.6, t));
    ph += (34 + 22 * Math.sin(t * 5.1) + 10 * r()) / sr;
    let slip = 0;
    if (ph >= 1) {
      ph -= 1;
      slip = (0.5 + 0.5 * r()) * g;
    }
    out[i] = wood.run(exc[i]) * 1.1 + feet.run(slip) * 0.9 + grit.run(r() * 2 - 1) * g * 0.12;
  }
  return fadeEnds(out, sr, 0.001, 0.2) as Float32Array<ArrayBuffer>;
};

const doorBlow: Render = (sr, r) => {
  const N = len(sr, 1.5);
  const out = new Float32Array(N);
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.015, 0.014, 3.2);
  addTick(exc, sr, r, 0.016, 0.003, 1.0);
  const slab = new ModeBank([[58, 0.16, 1], [97, 0.11, 0.8], [151, 0.07, 0.55], [330, 0.03, 0.3], [760, 0.012, 0.2]], sr);
  const chainExc = new Float32Array(N);
  chainClank(chainExc, sr, r, 0.03, 1.1, 0.7);
  const chain = new ModeBank([[1850, 0.05, 1], [2700, 0.04, 0.7], [4300, 0.025, 0.5]], sr);
  // the barricade knocking behind it, a beat late
  const behind = boardHits(sr, r, N, [[0.06, 1.2], [0.11, 0.6]]);
  const air = new Biquad('lowpass', sr, 500, 0.7);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const wa = t < 0.015 ? 0 : Math.exp(-(t - 0.015) / 0.06);
    out[i] = slab.run(exc[i]) * 1.4 + chain.run(chainExc[i]) * 0.35 + behind[i] * 0.55 + air.run(r() * 2 - 1) * wa * 0.5;
  }
  return fadeEnds(out, sr, 0.0005, 0.25) as Float32Array<ArrayBuffer>;
};

const candleGutter: Render = (sr, r) => {
  const N = len(sr, 0.8);
  const out = new Float32Array(N);
  const flut = new Biquad('bandpass', sr, 700, 1.1);
  const puff = new Biquad('lowpass', sr, 900, 0.7);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    // the flame fluttering harder, then the puff as it goes
    const f = smooth(0, 0.08, t) * (1 - smooth(0.4, 0.55, t)) * (0.4 + 0.6 * Math.abs(Math.sin(t * 2 * Math.PI * (18 + 14 * t))));
    const p = smooth(0.45, 0.5, t) * Math.exp(-Math.max(0, t - 0.5) / 0.08);
    out[i] = flut.run(n) * f * 0.6 + puff.run(n) * p;
  }
  return fadeEnds(out, sr, 0.002, 0.1) as Float32Array<ArrayBuffer>;
};

const chainRattle: Render = (sr, r) => {
  const N = len(sr, 1.6);
  const out = new Float32Array(N);
  // three or four shakes: each knocks the slab in its frame and throws the chain
  const knockAt: [number, number][] = [];
  const chainExc = new Float32Array(N);
  const slabExc = new Float32Array(N);
  let t = 0.03;
  for (let k = 0; k < 4; k++) {
    const a = k === 1 ? 1.0 : 0.55 + 0.3 * r();
    knockAt.push([t, a]);
    addPulse(slabExc, sr, t, 0.008, a);
    chainClank(chainExc, sr, r, t + 0.004, 0.7 * a, 0.22 + 0.1 * r());
    t += 0.17 + 0.12 * r();
  }
  const frame = boardHits(sr, r, N, knockAt);
  const slab = new ModeBank([[74, 0.09, 1], [131, 0.06, 0.6], [260, 0.03, 0.3]], sr);
  const chain = new ModeBank([[1850, 0.05, 1], [2700, 0.04, 0.7], [4300, 0.025, 0.5], [6100, 0.012, 0.3]], sr);
  for (let i = 0; i < N; i++) out[i] = frame[i] * 0.45 + slab.run(slabExc[i]) * 0.9 + chain.run(chainExc[i]) * 0.55;
  return fadeEnds(out, sr, 0.001, 0.3) as Float32Array<ArrayBuffer>;
};

const roomDoorBlow: Render = (sr, r) => {
  const N = len(sr, 1.2);
  const out = new Float32Array(N);
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.012, 0.012, 3.0);
  addTick(exc, sr, r, 0.013, 0.002, 0.7);
  // the latch jumping in its keeper, twice
  addPulse(exc, sr, 0.026, 0.0015, 0.5);
  addPulse(exc, sr, 0.061, 0.0012, 0.3);
  const slab = new ModeBank([[82, 0.11, 1], [139, 0.08, 0.75], [236, 0.05, 0.5], [470, 0.02, 0.3], [990, 0.01, 0.2]], sr);
  const latch = new ModeBank([[2100, 0.03, 1], [3350, 0.02, 0.6]], sr);
  const frame = boardHits(sr, r, N, [[0.016, 0.9]]);
  const air = new Biquad('lowpass', sr, 600, 0.7);
  const dust = new Biquad('bandpass', sr, 3200, 0.8);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const wa = t < 0.012 ? 0 : Math.exp(-(t - 0.012) / 0.05);
    // plaster grit trickling after it
    const wd = t > 0.05 ? Math.exp(-(t - 0.05) / 0.25) * (r() < 0.02 ? 1 : 0.08) : 0;
    out[i] = slab.run(exc[i]) * 1.4 + latch.run(exc[i]) * 0.12 + frame[i] * 0.5 + air.run(n) * wa * 0.55 + dust.run(n) * wd * 0.2;
  }
  return fadeEnds(out, sr, 0.0005, 0.25) as Float32Array<ArrayBuffer>;
};

const doorBurst: Render = (sr, r) => {
  const N = len(sr, 2.0);
  const out = new Float32Array(N);
  // the blow
  const exc = new Float32Array(N);
  addPulse(exc, sr, 0.01, 0.018, 4.0);
  addTick(exc, sr, r, 0.011, 0.003, 1.2);
  // the slab thrown back into the wall
  addPulse(exc, sr, 0.135, 0.01, 2.6);
  addTick(exc, sr, r, 0.136, 0.002, 0.8);
  const slab = new ModeBank([[52, 0.2, 1], [88, 0.14, 0.85], [141, 0.09, 0.6], [300, 0.04, 0.35], [690, 0.015, 0.25], [1500, 0.008, 0.15]], sr);
  const wall = new ModeBank([[38, 0.25, 1], [71, 0.15, 0.5]], sr);
  // the knob and the slivers on the boards
  const bits: [number, number][] = [];
  let tb = 0.22;
  while (tb < 1.4) {
    bits.push([tb, 0.15 + 0.5 * r() * Math.exp(-(tb - 0.22) / 0.4)]);
    tb += 0.025 + 0.11 * r();
  }
  const rain = boardHits(sr, r, N, bits);
  const knobExc = new Float32Array(N);
  addPulse(knobExc, sr, 0.31, 0.001, 0.9);
  addPulse(knobExc, sr, 0.47, 0.001, 0.5);
  addPulse(knobExc, sr, 0.56, 0.001, 0.25);
  const knob = new ModeBank([[1650, 0.08, 1], [2900, 0.05, 0.6], [4700, 0.03, 0.4]], sr);
  // the jamb tearing: wood fibre giving in a stick-slip crackle, bright and broad
  const tear = new Biquad('bandpass', sr, 2400, 0.6);
  const tearLow = new Biquad('bandpass', sr, 700, 0.9);
  const air = new Biquad('lowpass', sr, 420, 0.7);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    const wa = t < 0.01 ? 0 : Math.exp(-(t - 0.01) / 0.09);
    const wt = t > 0.008 && t < 0.2 ? smooth(0.008, 0.02, t) * (1 - smooth(0.12, 0.2, t)) * (r() < 0.18 ? 1 : 0.15) : 0;
    const e = exc[i];
    out[i] = slab.run(e) * 1.5 + wall.run(e) * 0.9 + air.run(n) * wa * 0.8 + tear.run(n) * wt * 0.9 + tearLow.run(n) * wt * 0.6 + rain[i] * 0.45 + knob.run(knobExc[i]) * 0.12;
  }
  return fadeEnds(out, sr, 0.0005, 0.3) as Float32Array<ArrayBuffer>;
};

const staticBurst: Render = (sr, r) => {
  const N = len(sr, 1.6);
  const out = new Float32Array(N);
  const hiss = new Biquad('highpass', sr, 900, 0.7);
  const body = new Biquad('bandpass', sr, 2600, 0.5);
  const buzz = new Biquad('bandpass', sr, 180, 2);
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    // up at once, then sinking back: the picture's 15 Hz tearing in it, harder early
    const env = smooth(0, 0.015, t) * (0.25 + 0.75 * Math.exp(-t / 0.45)) * (1 - smooth(1.3, 1.6, t));
    const tearHz = Math.floor(t * 15) % 3 === 0 ? 1.0 : 0.62;
    const crack = r() < 0.006 ? (r() * 2 - 1) * 3 : 0;
    out[i] = softClip((hiss.run(n) * 0.8 + body.run(n) * 0.6 + buzz.run(n) * 0.25 * Math.sin(2 * Math.PI * 60 * t)) * env * tearHz + crack * env, 1.5);
  }
  return fadeEnds(out, sr, 0.002, 0.1) as Float32Array<ArrayBuffer>;
};

const RENDER: Record<TakingName, Render> = { motherScream, fatherCry, struggle, nails, dragBody, doorSlam, bodyFall, hushBreath, wetStep, doorTry, barricadeScrape, doorBlow, candleGutter, chainRattle, roomDoorBlow, doorBurst, staticBurst };
