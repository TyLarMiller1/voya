import { addPulse, addTick, Biquad, Drift, fadeEnds, levelSoft, ModeBank, type ModeSpec, OnePole, rng, seamless, TWO_PI } from './dsp';

/**
 * The apartment's night sounds (1.5 The Two A.M. Call, 1.6 The Last Call): procedural
 * placeholders in the manner of foley.ts (assets.json `{ "kind": "synth", "synth": "<name>" }`,
 * dispatched by placeholderAudio.synthNamed), each modelled from how the real sound is made
 * and levelled on the K-weighted meter (NIGHT_LEVELS), deterministic per name:
 *
 *  - kettleBoil: an electric kettle from cold to the thermostat's click (KETTLE_SEC; the
 *    element's ticks, the hiss of the first bubbles collapsing (cavitation), the roar, the
 *    rolling boil's low bubbling, the click at KETTLE_CLICK_AT and the boil dying away);
 *  - teaPour: the kettle poured into her mug (a stream whose air-column pitch rises as the mug
 *    fills), set down, a spoon's two clinks;
 *  - lineSteps: Peter walking, as his phone's mic hears it from his chest (heel and sole on wet
 *    pavement, his coat, his breath now and then, the street's air), a seamless loop (LINE_STEPS_SEC) played through
 *    the speakerphone under the call;
 *  - lineAttack: 1.6's end of the call, one designed take (the emotional peak of Act 1): his
 *    steps quicken into a run over ~4.5 s, his breath coming in (the line's steps fall away under it), a heavy impact and the
 *    phone hitting the ground, a scuffle, something like a scream that turns into a burst of
 *    static so loud it could be one, the line breaking up and dropping to digital silence.
 *    Its sections are ATTACK_MARKS (the dialogue's sound lines, dialogue.json 1_6_call, are
 *    timed to them: tests/nightApartment.test.ts holds the two together);
 *  - callEnded: the phone's three soft beeps, call ended.
 *
 * The raw takes are full range; in play they go through the speakerphone's loudspeaker
 * (AudioSystem handsetChain: its band and its clip), so the attack's peaks crackle as an
 * overdriven phone speaker does. Unreal: the rendered WAVs (`npm run audio:placeholders`)
 * are the SoundWave sources; ATTACK_MARKS are the Sound Cue's markers / the sequence's
 * caption keys.
 */

/** [K-weighted target LUFS on the buffer, 'M' (loudest 400 ms) or 'S' (loudest 3 s), peak ceiling dBFS]. */
export type NightLevel = readonly [number, 'M' | 'S', number];

export const NIGHT_LEVELS = {
  kettleBoil: [-17, 'S', -6],
  teaPour: [-21, 'M', -8],
  lineSteps: [-19, 'S', -6],
  lineAttack: [-8.5, 'M', -0.5],
  callEnded: [-21, 'M', -9],
} as const satisfies Record<string, NightLevel>;

export type NightName = keyof typeof NIGHT_LEVELS;

/** The kettle's take: from the switch to the boil's end (s), and the thermostat's click in it (s). */
export const KETTLE_SEC = 16.5;
export const KETTLE_CLICK_AT = 14.6;
/** The pour's take (s) and where the spoon's first clink lands in it (s). */
export const POUR_SEC = 3.4;
/** Peter's walking loop (s) and his pace on it (steps a second). */
export const LINE_STEPS_SEC = 9.3;
export const LINE_STEP_RATE = 1.8;
/**
 * The attack's sections (s into the take): his steps quicken (`run`), the impact
 * (`impact`), the scuffle, something like a scream (`scream`) swallowed by the static
 * (`burst`), the line breaking up (`drop`) and dead (`dead`); ATTACK_SEC its whole length.
 */
export const ATTACK_MARKS = { run: 0, impact: 4.6, scream: 6.0, burst: 6.7, drop: 7.85, dead: 8.15 } as const;
export const ATTACK_SEC = 8.7;
/** The three beeps: each on for BEEP_ON s, BEEP_GAP s apart (onset to onset). */
export const BEEP_ON = 0.15;
export const BEEP_GAP = 0.32;

const SEEDS: Record<NightName, number> = { kettleBoil: 0x6e01, teaPour: 0x6e02, lineSteps: 0x6e03, lineAttack: 0x6e04, callEnded: 0x6e05 };

/** Render a night synth by name (mono, `sr` Hz), or null for a name that is not one. */
export function synthNight(name: string, sr: number): Float32Array<ArrayBuffer> | null {
  if (!(name in NIGHT_LEVELS)) return null;
  const n = name as NightName;
  const x = RENDER[n](sr, rng(SEEDS[n]));
  const [lufs, by, ceilDb] = NIGHT_LEVELS[n];
  return levelSoft(x, sr, lufs, by, 10 ** (ceilDb / 20));
}

type Render = (sr: number, r: () => number) => Float32Array<ArrayBuffer>;

const len = (sr: number, s: number): number => Math.ceil(sr * s);
const rr = (r: () => number, a: number, b: number): number => a + (b - a) * r();
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** An electric kettle's steel body and lid (thin, bright, short). */
const KETTLE_BODY: readonly ModeSpec[] = [[620, 0.05, 0.5], [1450, 0.04, 0.7], [2380, 0.03, 0.6], [3900, 0.02, 0.4], [5600, 0.012, 0.25]];
/** The base's switch: a plastic rocker against its stop. */
const ROCKER: readonly ModeSpec[] = [[1900, 0.006, 0.6], [3300, 0.004, 1], [5200, 0.003, 0.6], [820, 0.01, 0.3]];
/** Her mug: thick stoneware, glazed. */
const MUG: readonly ModeSpec[] = [[2210, 0.18, 0.7], [3830, 0.12, 0.5], [5420, 0.08, 0.35], [1260, 0.06, 0.25]];
/** A pavement under a heel (with the walker's weight). */
const PAVEMENT: readonly ModeSpec[] = [[95, 0.04, 0.9], [160, 0.03, 0.8], [310, 0.02, 0.5], [740, 0.012, 0.35], [1600, 0.006, 0.2]];
/** A plastic phone on concrete (clattering). */
const PHONE_SHELL: readonly ModeSpec[] = [[880, 0.03, 0.7], [1730, 0.02, 0.9], [2960, 0.014, 0.6], [4400, 0.009, 0.4]];

/**
 * The kettle from the switch to its click: element ticks as the steel warms (0-4 s), the
 * first bubbles collapsing against the element (a rising hiss with a whistle-less singing
 * band drifting 3-6 kHz, 2-10 s), the roar (9-12 s), the rolling boil's low burble (11-14.6 s);
 * the thermostat clicks (KETTLE_CLICK_AT) and the boil dies away in two seconds.
 */
const kettleBoil: Render = (sr, r) => {
  const N = len(sr, KETTLE_SEC);
  const out = new Float32Array(N);
  const exc = new Float32Array(N);
  // the element's ticks: sparse at first, crowding as it heats, then lost in the hiss
  let t = 0.35;
  while (t < 6) {
    addPulse(exc, sr, t, rr(r, 0.0002, 0.0005), rr(r, 0.012, 0.04) * (1 - smooth(3.5, 6, t)));
    t += rr(r, 0.12, 0.6) * (1.2 - t / 6);
  }
  const body = new ModeBank(KETTLE_BODY, sr);
  for (let i = 0; i < N; i++) out[i] += body.run(exc[i]) * 0.5;
  // cavitation hiss and singing, the roar, the rolling boil
  const sing = new Biquad('bandpass', sr, 3800, 3);
  const hissHp = new Biquad('highpass', sr, 1600, 0.7);
  const roarBp = new Biquad('bandpass', sr, 900, 0.6);
  const boilLp = new Biquad('lowpass', sr, 700, 0.8);
  const drift = new Drift(r, 0.7, sr);
  const flutter = new Drift(r, 9, sr);
  const click = KETTLE_CLICK_AT;
  for (let i = 0; i < N; i++) {
    const tt = i / sr;
    if ((i & 127) === 0) sing.set(3000 + 2600 * drift.next(), 3 + 3 * smooth(2, 9, tt));
    const n = r() * 2 - 1;
    const after = tt > click ? Math.exp(-(tt - click) / 0.55) : 1;
    const hiss = smooth(1.8, 9.5, tt) * (1 - 0.55 * smooth(10.5, 12.5, tt)) * after;
    const roar = smooth(7.5, 11, tt) * (1 - 0.35 * smooth(12, 14, tt)) * after;
    const fl = 0.7 + 0.6 * flutter.next();
    out[i] += (hissHp.run(n) * 0.35 + sing.run(n) * 0.9 * smooth(2.5, 8, tt) * (1 - smooth(11, 13.5, tt))) * hiss * fl;
    out[i] += roarBp.run(n) * 0.55 * roar * fl;
    // rolling boil: big bubbles bursting low, irregular
    // (about 30 bursts a second at the height, thinning after the click: excitation for the low band below)
    if (tt > 10.2 && tt < click + 2.2 && r() < (30 / sr) * (tt > click ? Math.exp(-(tt - click) / 0.4) : 1)) exc[i] += rr(r, 0.4, 1);
  }
  // the big bubbles through the water's low band
  const bub = new Biquad('bandpass', sr, 260, 1.4);
  for (let i = 0; i < N; i++) {
    const tt = i / sr;
    const lvl = smooth(10.2, 12.4, tt) * (tt > click ? Math.exp(-(tt - click) / 0.5) : 1);
    out[i] += boilLp.run(bub.run(exc[i] * lvl) * 9) * 0.8;
  }
  // the thermostat: a hard snap and the rocker dropping onto its stop
  const sw = new Float32Array(N);
  addPulse(sw, sr, click, 0.0003, 1);
  addPulse(sw, sr, click + 0.018, 0.0004, 0.6);
  const rocker = new ModeBank(ROCKER, sr);
  for (let i = Math.floor(click * sr) - 2; i < N; i++) out[i] += rocker.run(sw[i]) * 0.55;
  return fadeEnds(out, sr, 0.005, 0.4) as Float32Array<ArrayBuffer>;
};

/**
 * The pour: the lid opened, the stream into the mug (a noise jet through the mug's air column,
 * its resonance rising as it fills: the sound of a cup filling), a splash at first, the kettle
 * back on its base, a spoon stirred twice against the stoneware.
 */
const teaPour: Render = (sr, r) => {
  const N = len(sr, POUR_SEC);
  const out = new Float32Array(N);
  const col = new Biquad('bandpass', sr, 520, 7);
  const col2 = new Biquad('bandpass', sr, 1040, 6);
  const jet = new Biquad('highpass', sr, 700, 0.7);
  const wob = new Drift(r, 14, sr);
  const t0 = 0.12;
  const t1 = 2.05;
  for (let i = 0; i < N; i++) {
    const t = i / sr;
    if (t < t0 - 0.01 || t > t1 + 0.2) continue;
    const u = clamp01((t - t0) / (t1 - t0));
    if ((i & 63) === 0) {
      const f = 480 + 1150 * u * u;
      col.set(f, 7);
      col2.set(f * 2.03, 6);
    }
    const a = smooth(t0 - 0.01, t0 + 0.08, t) * (1 - smooth(t1 - 0.12, t1 + 0.15, t)) * (0.75 + 0.5 * wob.next());
    const n = r() * 2 - 1;
    out[i] += (col.run(n) * 1.4 + col2.run(n) * 0.6 + jet.run(n) * (0.12 + 0.2 * (1 - u))) * a;
    // the first gush: droplets ringing on the glaze
    if (t < t0 + 0.4 && r() < 0.003) {
      const at = i;
      const f0 = rr(r, 900, 2400);
      for (let k = 0; k < sr * 0.03 && at + k < N; k++) out[at + k] += Math.sin((TWO_PI * f0 * k) / sr) * Math.exp(-k / (sr * 0.006)) * 0.25;
    }
  }
  // the kettle back on its base, the spoon: two clinks against the mug
  const exc = new Float32Array(N);
  addPulse(exc, sr, 2.32, 0.002, 0.9);
  const base = new ModeBank(KETTLE_BODY, sr, 0.55, 0.7);
  for (let i = 0; i < N; i++) out[i] += base.run(exc[i]) * 0.5;
  const sp = new Float32Array(N);
  addTick(sp, sr, r, 2.78, 0.0003, 0.6);
  addTick(sp, sr, r, 3.02, 0.0003, 0.45);
  const mug = new ModeBank(MUG, sr);
  for (let i = 0; i < N; i++) out[i] += mug.run(sp[i]) * 0.9;
  return fadeEnds(out, sr, 0.003, 0.15) as Float32Array<ArrayBuffer>;
};

/** One footstep on pavement as a chest-worn phone mic hears it: heel, sole, the coat; `weight` 1 walking, more running. */
function step(out: Float32Array, sr: number, r: () => number, at: number, weight: number, bank: ModeBank, exc: Float32Array): void {
  addPulse(exc, sr, at, rr(r, 0.0012, 0.002) / weight, 0.8 * weight * rr(r, 0.85, 1.15));
  addPulse(exc, sr, at + rr(r, 0.045, 0.07) / weight, rr(r, 0.002, 0.003), 0.35 * weight);
  // grit under the sole
  addTick(exc, sr, r, at + 0.012, 0.004, 0.06 * weight);
  // the coat: a short swish of cloth over the mic
  const a = Math.round((at - 0.05) * sr);
  const n = Math.round(rr(r, 0.16, 0.24) * sr / Math.sqrt(weight));
  for (let k = 0; k < n && a + k < out.length; k++) {
    if (a + k < 0) continue;
    const u = k / n;
    out[a + k] += (r() * 2 - 1) * Math.sin(Math.PI * u) * 0.05 * weight;
  }
  void bank;
}

/**
 * Peter walking home, heard through his phone: a step every 1 / LINE_STEP_RATE s with a
 * walker's unevenness (one foot a touch heavier, a scuff now and then), his coat, the wind over
 * the mic and the city behind him low. A seamless LINE_STEPS_SEC loop.
 */
const lineSteps: Render = (sr, r) =>
  seamless(sr, LINE_STEPS_SEC, 0.4, (out) => {
    const N = out.length;
    const exc = new Float32Array(N);
    const bank = new ModeBank(PAVEMENT, sr);
    let t = 0.2;
    let foot = 0;
    while (t < N / sr - 0.1) {
      step(out, sr, r, t, foot ? 1.08 : 0.94, bank, exc);
      if (r() < 0.12) addTick(exc, sr, r, t + 0.09, 0.03, 0.05);
      t += (1 / LINE_STEP_RATE) * rr(r, 0.95, 1.05);
      foot ^= 1;
    }
    for (let i = 0; i < N; i++) out[i] += bank.run(exc[i]);
    // his breath at the mic now and then (a cold night, a long walk): two slow exhales in the loop
    const br = new Biquad('bandpass', sr, 1050, 0.9);
    const brLow = new Biquad('bandpass', sr, 420, 1.2);
    for (const [at, len, amp] of [[2.35, 0.75, 0.09], [6.9, 0.6, 0.07]] as const) {
      const a0 = Math.round(at * sr);
      const nb = Math.round(len * sr);
      for (let i = 0; i < nb && a0 + i < N; i++) {
        const v = i / nb;
        const env = Math.sin(Math.PI * Math.pow(v, 0.35)) * amp * (0.85 + 0.3 * r());
        const n = r() * 2 - 1;
        out[a0 + i] += br.run(n) * env + brLow.run(n) * env * 0.6;
      }
    }
    // wind on the mic and the street's air
    const lp = new OnePole(260, sr);
    const gust = new Drift(r, 0.4, sr);
    const air = new Biquad('bandpass', sr, 900, 0.5);
    for (let i = 0; i < N; i++) {
      const n = r() * 2 - 1;
      out[i] += lp.run(n) * (0.25 + 0.6 * gust.next()) * 1.1 + air.run(n) * 0.08;
    }
  });

/**
 * The end of the line (1.6): ATTACK_MARKS. Steps quicken from his walk into a run (run ->
 * impact), heavier, his coat thrashing; the impact (a body hitting him: a low blow, the phone
 * torn off his chest and hitting the pavement, the mic overloading); the scuffle (cloth, a
 * shoe scraping, the phone scraped along the ground, a second blow); something like a scream
 * (a strained voice through phone formants, rising), and the static swelling over it until
 * the two can't be told apart (burst); the codec breaking up into stuttering frames (drop)
 * and then nothing: digital silence (dead -> end).
 */
const lineAttack: Render = (sr, r) => {
  const M = ATTACK_MARKS;
  const N = len(sr, ATTACK_SEC);
  const out = new Float32Array(N);
  const exc = new Float32Array(N);
  const bank = new ModeBank(PAVEMENT, sr);
  const steps = new Float32Array(N);
  const stepsExc = new Float32Array(N);
  const stepBank = new ModeBank(PAVEMENT, sr);
  // quickening steps over ~4.5 s: a walk's 0.55 s interval held a beat (he hears it), then hurrying,
  // then running flat out (0.27 s) into the blow
  let t = 0.08;
  let k = 0;
  while (t < M.impact - 0.12) {
    const u = smooth(0.6, M.impact - 0.2, t);
    step(steps, sr, r, t, 1 + 0.9 * u, stepBank, stepsExc);
    t += (0.55 - 0.28 * u) * rr(r, 0.96, 1.04);
    k++;
  }
  void k;
  // his breath coming in over the run: short hard breaths at the mic, quicker and louder as he runs
  const br = new Biquad('bandpass', sr, 1150, 1.1);
  const brLow = new Biquad('bandpass', sr, 480, 1.4);
  let bt = 1.2;
  let inhale = true;
  while (bt < M.impact - 0.1) {
    const u = smooth(1.0, M.impact - 0.3, bt);
    const blen = (inhale ? 0.22 : 0.3) * (1 - 0.35 * u);
    const amp = (0.05 + 0.2 * u) * (inhale ? 0.8 : 1);
    const a0 = Math.round(bt * sr);
    const nb = Math.round(blen * sr);
    for (let i = 0; i < nb && a0 + i < N; i++) {
      const v = i / nb;
      const env = Math.sin(Math.PI * Math.pow(v, inhale ? 0.7 : 0.4)) * amp;
      const n = r() * 2 - 1;
      out[a0 + i] += (br.run(n) * 1.3 + brLow.run(n) * 0.9) * env;
    }
    bt += blen + (inhale ? 0.05 : 0.12) * (1.6 - u) * rr(r, 0.9, 1.1);
    inhale = !inhale;
  }
  // the run sits a long way under the blow: it is the blow that has to land
  for (let i = 0; i < N; i++) out[i] += (steps[i] + stepBank.run(stepsExc[i])) * (0.16 + 0.16 * clamp01(i / sr / M.impact));
  // the impact: a deep blow (70 -> 40 Hz), the crack of it, the phone ripped off and hitting the pavement
  const ti = M.impact;
  const ai = Math.round(ti * sr);
  let ph = 0;
  for (let i = 0; i < Math.round(0.5 * sr) && ai + i < N; i++) {
    const tt = i / sr;
    ph += (40 + 30 * Math.exp(-tt / 0.06)) / sr;
    out[ai + i] += Math.sin(TWO_PI * ph) * Math.exp(-tt / 0.14) * 1.6;
  }
  addTick(exc, sr, r, ti, 0.006, 1.6);
  const shell = new ModeBank(PHONE_SHELL, sr);
  const sh = new Float32Array(N);
  addPulse(sh, sr, ti + 0.16, 0.0006, 1.4);
  addPulse(sh, sr, ti + 0.27, 0.0006, 0.8);
  addPulse(sh, sr, ti + 0.33, 0.0005, 0.5);
  // the scuffle: cloth, scraping, the phone dragged, a second blow
  const scrape = new Biquad('bandpass', sr, 1300, 1.2);
  const cloth = new Biquad('bandpass', sr, 2400, 0.8);
  const drag = new Drift(r, 11, sr);
  for (let i = ai; i < Math.round(M.burst * sr) && i < N; i++) {
    const tt = i / sr - ti;
    const n = r() * 2 - 1;
    const d = drag.next();
    out[i] += cloth.run(n) * (0.25 + 0.5 * d) * Math.min(1, tt / 0.05) * (1 - smooth(1.6, 2.1, tt));
    out[i] += scrape.run(n) * (d > 0.62 ? 0.9 : 0.12) * smooth(0.3, 0.5, tt);
  }
  addPulse(sh, sr, ti + 0.85, 0.0007, 0.9);
  addTick(exc, sr, r, ti + 0.9, 0.005, 1.1);
  addPulse(sh, sr, ti + 1.25, 0.0006, 0.6);
  for (let i = 0; i < N; i++) out[i] += bank.run(exc[i]) + shell.run(sh[i]) * 0.9;
  // the mic overloading on the blow: a hard-clipped band for a moment
  for (let i = ai; i < ai + Math.round(0.09 * sr) && i < N; i++) out[i] = Math.max(-0.9, Math.min(0.9, out[i] * 3));
  // something like a scream: a strained voice, rising, then the static over it until they are one sound
  const f1 = new Biquad('bandpass', sr, 750, 5);
  const f2 = new Biquad('bandpass', sr, 1900, 7);
  const f3 = new Biquad('bandpass', sr, 2900, 8);
  const stat = new Biquad('highpass', sr, 500, 0.7);
  const crunch = new Biquad('bandpass', sr, 2600, 0.9);
  let vp = 0;
  let gate = 1;
  let hold = 0;
  for (let i = Math.round(M.scream * sr); i < Math.round(M.drop * sr) && i < N; i++) {
    const tt = i / sr - M.scream;
    const f0 = 520 + 260 * smooth(0, 0.6, tt) + 90 * Math.sin(TWO_PI * 5.5 * tt) * smooth(0, 0.3, tt);
    vp += f0 / sr;
    if (vp >= 1) vp -= 1;
    const src = (2 * vp - 1) * 0.8 + (r() * 2 - 1) * 0.35;
    const voice = (f1.run(src) + f2.run(src) * 0.7 + f3.run(src) * 0.35) * smooth(0, 0.08, tt) * (1 - smooth(M.burst - M.scream, M.burst - M.scream + 0.5, tt));
    if (--hold <= 0) {
      hold = Math.floor(sr * rr(r, 0.004, 0.025));
      gate = r() < 0.7 ? 1 : 0.4;
    }
    const n = r() * 2 - 1;
    const s = (stat.run(n) * 0.9 + crunch.run(n) * 0.8) * gate * smooth(0.25, M.burst - M.scream + 0.25, tt);
    out[i] += Math.tanh((voice * 2.2 + s * 1.9) * 2.2) * 1.25;
  }
  // the line breaking up: frames of what was just heard, repeated and gated, bit-crushed, then nothing
  const d0 = Math.round(M.drop * sr);
  const d1 = Math.round(M.dead * sr);
  const frame = Math.round(0.02 * sr);
  for (let i = d0; i < d1 && i < N; i++) {
    const j = d0 - frame * 2 + ((i - d0) % frame);
    const on = ((i - d0) / frame) % 3 < 2 ? 1 : 0;
    const v = out[Math.max(0, j)] * on * (1 - (i - d0) / (d1 - d0) * 0.6);
    out[i] = Math.round(v * 6) / 6;
  }
  for (let i = d1; i < N; i++) out[i] = 0;
  return fadeEnds(out, sr, 0.004, 0.0) as Float32Array<ArrayBuffer>;
};

/** Three soft beeps from the phone's own buzzer (a rounded square at 1.1 kHz), call ended. */
const callEnded: Render = (sr) => {
  const N = len(sr, BEEP_GAP * 2 + BEEP_ON + 0.08);
  const out = new Float32Array(N);
  const lp = new Biquad('lowpass', sr, 2600, 0.7);
  for (let b = 0; b < 3; b++) {
    const a = Math.round(b * BEEP_GAP * sr);
    const n = Math.round(BEEP_ON * sr);
    for (let i = 0; i < n && a + i < N; i++) {
      const t = i / sr;
      const e = smooth(0, 0.008, t) * (1 - smooth(BEEP_ON - 0.02, BEEP_ON, t));
      out[a + i] += Math.tanh(2.2 * Math.sin(TWO_PI * 1100 * t)) * e;
    }
  }
  for (let i = 0; i < N; i++) out[i] = lp.run(out[i]);
  return fadeEnds(out, sr, 0.002, 0.02) as Float32Array<ArrayBuffer>;
};

const RENDER: Record<NightName, Render> = { kettleBoil, teaPour, lineSteps, lineAttack, callEnded };
