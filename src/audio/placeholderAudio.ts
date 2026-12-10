import type { AudioPlaceholder, AudioSynthName, Surface } from '../data/schema';
import { Biquad, Drift, env, levelK, levelSoft, levelTo, loopCrossfade, maxWindowRms, Osc, Resonator, rng } from './dsp';
import { FOLEY_LEVELS, synthFoley } from './foley';
import { NIGHT_LEVELS, synthNight } from './nightFoley';
import { REC_LEVELS, synthRecording } from './recordingFoley';
import { DEPOT_LEVELS, synthDepot } from './depotFoley';
import { CHASE_FOLEY_LEVELS, synthChase } from './chaseFoley';
import { TAKING_LEVELS, synthTaking } from './takingFoley';

export { maxWindowRms, rng };

/**
 * Generated stand-in sounds.
 *
 * 1. makePlaceholderBuffer: the generic tone/noise placeholders described in
 *    assets.json, rendered once in JS into AudioBuffers (loops are seamless).
 * 2. Footsteps: a small physically-flavoured synth per surface, rendered in
 *    plain JS (deterministic, synchronous, no OfflineAudioContext needed) into
 *    a bank of variants, so no two consecutive steps sound the same:
 *      concrete  heel clack + short heel-block knock, crushed grit, then a toe
 *                slap and the sole dragging grit (bright, almost no low end)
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
  if (p.kind === 'synth') {
    const data = p.synth ? synthNamed(p.synth, ctx.sampleRate) : null;
    if (!data) {
      console.warn(`[audio] unknown placeholder synth "${String(p.synth)}": silence`);
      return null;
    }
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.copyToChannel(data, 0);
    return b;
  }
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
// named placeholders (assets.json: { "kind": "synth", "synth": "<name>" })
// ---------------------------------------------------------------------------


/**
 * Level targets of the named placeholders, linear, on the rendered buffer
 * (unit-tested). Played at volume 1 on their bus at the default effects volume (0.9).
 * The in-play loudness each one lands at is the target table in CLAUDE.md (Audio) and
 * docs/UNREAL_HANDOFF.md; a real file replacing one is normalised to the same row.
 *  - scare: a hit held SCARE_HOLD s, a decaying tail and a 120 -> 40 Hz impact layer; its
 *    loudest 400 ms -9.5 dBFS RMS, peaks <= -4 dBFS in the buffer, so the design (not the
 *    output's safety clipper) sets its peaks (-5 dBFS at the output, under SAFETY_KNEE_DB);
 *    at the output momentary max ~-5.5 LUFS, 6 LU and more over anything in play
 *    (threats duck under it, AudioSystem SCARE_DUCK_DB; a small room send, SCARE_SEND).
 *  - phoneRing: 300 ms RMS of a ring burst -25 dBFS in the buffer; momentary max ~-16 LUFS
 *    in play after the make-up: about a walking step's loudness, under a run.
 *  - suitStatic (sfx.static.suit): -16.5 dBFS RMS, crest ~7 dB, its own crackling 60 Hz-rasp sound.
 *  - murmur (sfx.voice.murmur): loudest 0.5 s -24 dBFS; the stand-in voice under an unvoiced
 *    line (DialogueSystem MURMUR_VOLUME lifts it to the dialogue anchor).
 *  - ringBack (sfx.phone.ringback): 400 + 450 Hz, 300 ms RMS -38 dBFS (-49 was
 *    inaudible); through the earpiece chain ~-24..-25 LUFS momentary, ~5 LU over the room.
 *  - cineDrone (sfx.cutscene.drone): -32 dBFS RMS over the second after its 0.8 s swell
 *    (was -23; with the static trimmed under the score the cutscene sits at -20 LUFS);
 *    110/165/220 Hz partials and a 300 Hz-1.5 kHz air band so it carries on laptop speakers.
 *  - fabric (sfx.brush.fabric): peaks -20 dBFS, brushing a soft prop.
 *  - phoneClick: peaks -16 dBFS (a handset lifted near her: softer than a step).
 *  - lineHiss (amb.phone.line): -31 dBFS RMS in the buffer; DialogueSystem plays it at
 *    volume 0.07 through the phone chain (~+10 dB): ~-44 dBFS, a floor under the caller.
 *  - UI: uiMove / uiTick / uiSelect / uiBack (menus, AudioSystem.ui on its own
 *    context so they sound over a paused game), uiInteract and uiObjective (in play, voice
 *    bus: never ducked), doorRattle (a locked door, a step's loudness): peaks below.
 */
export const SYNTH_LEVELS = {
  scareRms400: 10 ** (-9.5 / 20),
  scarePeak: 10 ** (-4 / 20),
  ringRms400: 10 ** (-25 / 20),
  suitRms: 10 ** (-16.5 / 20),
  murmurRms500: 10 ** (-24 / 20),
  ringBackRms300: 10 ** (-38 / 20),
  droneRms: 10 ** (-32 / 20),
  fabricPeak: 10 ** (-20 / 20),
  /** amb.phone.line is played at volume 0.07 through the phone chain (~+10 dB): ~-44 dBFS in play. */
  clickPeak: 10 ** (-16 / 20),
  hissRms: 10 ** (-31 / 20),
  /** amb.cine.bed (music bus, a loop under a shot): -33 dBFS RMS in the buffer (was -27), under the drone. */
  cineBedRms: 10 ** (-33 / 20),
  /** sfx.cine.tone: its loudest 300 ms -26 dBFS RMS (was -18.5), peaks under -9 dBFS: a swell under a cut, never a hit. */
  cineToneRms300: 10 ** (-26 / 20),
  uiMovePeak: 10 ** (-16 / 20),
  uiTickPeak: 10 ** (-20 / 20),
  uiSelectPeak: 10 ** (-16 / 20),
  uiBackPeak: 10 ** (-14 / 20),
  uiInteractPeak: 10 ** (-16 / 20),
  uiObjectiveRms300: 10 ** (-34 / 20),
  doorRattlePeak: 10 ** (-15 / 20),
  /**
   * wetStairs (P.1, the stairwell "slow and wet"): three dragging steps, each a low
   * thud, a wet smack and a squelch; its loudest 400 ms -24 dBFS RMS in the buffer.
   * The scene plays it occluded behind the front door, about a walking step's level.
   */
  wetStairsRms400: 10 ** (-24 / 20),
  /** scream (P.1, the mother's scream, off screen): one held "Lee-ah!" vowel glide; loudest 400 ms -16 dBFS RMS. */
  screamRms400: 10 ** (-16 / 20),
  /** The scream's peak in the buffer (-8 dBFS: crest ~8 dB, so it never out-peaks the sting at SCREAM_VOL). */
  screamPeak: 10 ** (-8 / 20),
  /**
   * kidsPlay (amb.1_4.kids): two children playing; loudest 0.5 s -24 dBFS RMS in the buffer.
   * 1.4 plays it positioned on the rug at BED.kids (peterHome.ts), the room's loudest layer.
   */
  kidsRms500: 10 ** (-24 / 20),
  /** houseClatter (amb.1_4.clatter): cutlery, a plate, a chair, a cupboard; loudest 0.5 s -26 dBFS RMS. */
  clatterRms500: 10 ** (-26 / 20),
  /**
   * The apartment's locks (1.1), metal not drums: lockBolt (a deadbolt tried: the thumb turn
   * snaps against the bolt that holds), lockUnlock (a lock turned back: the turn's click and
   * the bolt sliding out of the strike), lockChain (a door chain shaken in its track: links
   * clinking). Their energy sits in 1-6 kHz with a little body under 400 Hz (they lose
   * <= 2 LU through a laptop's 180 Hz high-pass); each is levelled by its loudest 100 ms so
   * a check plays about as loud as a walking step on her boards (measured in 1.1: bolt M
   * ~-26, knob rattle and chain ~-24, her walk ~-26; peaks capped at -8 dBFS in the buffer).
   */
  lockRms100: 10 ** (-27 / 20),
  /**
   * stepWood (sfx.p2.steps, P.2's footsteps nearing the closet): one adult step on her
   * boards from the footstep synth, K-weighted momentary max -37.1 LUFS in the buffer
   * (the noise thud it replaced); each play varies (assets.json `vary`).
   */
  stepWoodLufs: -37.1,
  /**
   * tvProgramme (amb.1_4.tv, the living-room set): a programme's voices (the murmur
   * synth, its own seed) through a small speaker, an audience's laughter swelling now
   * and then; loudest 3 s at -16.2 LUFS K-weighted (the filtered noise it replaced).
   */
  tvProgrammeLufs: -16.2,
  /** The foley and ambience synths (foley.ts): [LUFS, 'M' | 'S', peak dBFS] each, on the K-weighted meter. */
  foley: FOLEY_LEVELS,
  /** The apartment's night sounds (nightFoley.ts, 1.5 / 1.6), the same way. */
  night: NIGHT_LEVELS,
  /** Peter's recording (recordingFoley.ts, 2.3), the same way. */
  recording: REC_LEVELS,
  /** Depot Nine (depotFoley.ts, 2.6), the same way. */
  depot: DEPOT_LEVELS,
  /** The chase's ending (chaseFoley.ts, 2.7), the same way. */
  chase: CHASE_FOLEY_LEVELS,
  /** P.1's taking (takingFoley.ts), the same way. */
  taking: TAKING_LEVELS,
} as const;

/** Render a named placeholder (one channel). Deterministic per name (seeded). */
export function synthNamed(name: AudioSynthName | string, sr: number): Float32Array<ArrayBuffer> | null {
  switch (name) {
    case 'scare':
      return synthScare(sr, 0x5ca7e);
    case 'phoneRing':
      return synthPhoneRing(sr, 0xb311);
    case 'phoneClick':
      return synthPhoneClick(sr, 0xc11c);
    case 'lineHiss':
      return synthLineHiss(sr, 0x4155);
    case 'cineBed':
      return synthCineBed(sr, 0xbed5);
    case 'cineTone':
      return synthCineTone(sr, 0x70e5);
    case 'cineDrone':
      return synthCineDrone(sr, 0xd404e);
    case 'suitStatic':
      return synthSuitStatic(sr, 0x5717);
    case 'murmur':
      return synthMurmur(sr, 0x3a3a);
    case 'ringBack':
      return synthRingBack(sr);
    case 'fabric':
      return synthFabric(sr, 0xfab);
    case 'uiMove':
      return synthUiClick(sr, 0x0e01, 'move');
    case 'uiTick':
      return synthUiClick(sr, 0x0e02, 'tick');
    case 'uiSelect':
      return synthUiClick(sr, 0x0e03, 'select');
    case 'uiBack':
      return synthUiClick(sr, 0x0e04, 'back');
    case 'uiInteract':
      return synthUiInteract(sr, 0x0e05);
    case 'uiObjective':
      return synthUiObjective(sr, 0x0e06);
    case 'doorRattle':
      return synthDoorRattle(sr, 0xd00e);
    case 'wetStairs':
      return synthWetStairs(sr, 0x57a1);
    case 'scream':
      return synthScream(sr, 0x5c4e);
    case 'kidsPlay':
      return synthKids(sr, 0x41d5);
    case 'houseClatter':
      return synthClatter(sr, 0xc1a7);
    case 'lockBolt':
      return synthLock(sr, 0x10cb, 'bolt');
    case 'lockUnlock':
      return synthLock(sr, 0x10cc, 'unlock');
    case 'lockChain':
      return synthLockChain(sr, 0x10cd);
    case 'stepWood':
      return levelK(synthFootstep('wood', sr, 0x57e9), sr, SYNTH_LEVELS.stepWoodLufs, 'M', 10 ** (-14 / 20));
    case 'tvProgramme':
      return synthTvProgramme(sr, 0x7e1e);
    // the footstep manifest entries (sfx.footstep.<surface>): the bank's first variant, exactly
    // what makeFootstepBank renders (AudioSystem plays the bank; these cover its first frames and
    // name what a recorded file replaces: one step, raw level, AudioSystem levels it by intensity)
    case 'footstepConcrete':
      return synthFootstep('concrete', sr, 1);
    case 'footstepWood':
      return synthFootstep('wood', sr, 1);
    case 'footstepWater':
      return synthFootstep('water', sr, 1);
    case 'footstepTile':
      return synthFootstep('tile', sr, 1);
    default:
      return synthFoley(name, sr) ?? synthNight(name, sr) ?? synthRecording(name, sr) ?? synthDepot(name, sr) ?? synthChase(name, sr) ?? synthTaking(name, sr);
  }
}


/**
 * The jump scare: a hit, then a tail. A burst of TV static with a dissonant
 * electrical screech (two square-ish tones a semitone apart, bending up),
 * driven into a soft clip so the hit is dense, and an impact layer under it
 * (a 120 -> 40 Hz kick and a low thud): full for SCARE_HOLD s, then it breaks up
 * and falls ~12 dB over the next 0.5 s, tearing away over the rest of its 2 s.
 * The shock is the contrast (the old 1 s wall of 1-3 kHz read 33 LU
 * over the room). The body holds 0.45 s (was 0.12), so it
 * wins on short-term loudness too, not only on a 400 ms transient, and it is
 * levelled by its loudest 400 ms with its peaks capped in the buffer
 * (SYNTH_LEVELS.scarePeak): the output's safety clipper no longer does the work.
 */
/** Share of the scare's impact layer in the final mix (after the clip). */
const SCARE_SUB_MIX = 0.32;
/** Seconds the hit holds at full level before its tail. */
export const SCARE_HOLD = 0.45;
/** Time constant of the tail (s): -12 dB about 0.55 s after the hold. */
const SCARE_TAIL_TAU = 0.22;
/** Length of the scare (s). */
export const SCARE_SEC = 2;

function synthScare(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * SCARE_SEC);
  const out = new Float32Array(len);
  const hp = new Biquad('highpass', sr, 260, 0.7);
  const lp = new Biquad('lowpass', sr, 8500, 0.7);
  const crunch = new Biquad('bandpass', sr, 2600, 0.9);
  const scrA = new Biquad('bandpass', sr, 1500, 4);
  const scrB = new Biquad('bandpass', sr, 1590, 4);
  let phA = 0;
  let phB = 0;
  let phLow = 0;
  let hold = 0;
  let gateOn = 1;
  const sq = (ph: number): number => Math.tanh(4 * Math.sin(2 * Math.PI * ph));
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    // static: full-band hash plus a crunchy band, breaking up in short random bursts after the hit
    if (--hold <= 0) {
      hold = Math.floor(sr * (0.006 + r() * 0.03));
      gateOn = r() < 0.6 ? 1 : 0.3;
    }
    const n = r() * 2 - 1;
    // the held body judders a little (never a flat wall), then breaks up in the tail
    const gate = t < 0.12 ? 1 : t < SCARE_HOLD ? 0.82 + 0.18 * gateOn : gateOn;
    const stat = (lp.run(hp.run(n)) * 1.5 + crunch.run(n) * 0.9) * gate;
    // the hit: full for SCARE_HOLD s, then a tail that falls 12 dB by 0.6 s and keeps going
    const hitEnv = t < 0.002 ? t / 0.002 : t < SCARE_HOLD ? 1 : Math.exp(-(t - SCARE_HOLD) / SCARE_TAIL_TAU);
    // low hit: 52 -> 34 Hz, felt more than heard
    phLow += (2 * Math.PI * (34 + 18 * Math.exp(-t / 0.12))) / sr;
    const low = Math.sin(phLow) * (t < 0.003 ? t / 0.003 : Math.exp(-(t - 0.003) / 0.25)) * 1.3;
    // screech: two detuned square-ish tones bending up, in with the hit and gone with its tail
    const bend = 1 + 0.06 * Math.min(1, t / 0.9);
    phA += (1480 * bend) / sr;
    phB += (1568 * bend) / sr;
    const scrEnv = Math.min(1, t / 0.03) * (t < SCARE_HOLD ? 1 : Math.exp(-(t - SCARE_HOLD) / (SCARE_TAIL_TAU * 0.8)));
    const scr = (scrA.run(sq(phA)) + scrB.run(sq(phB))) * 1.3 * scrEnv;
    out[i] = (stat + scr) * hitEnv + low;
  }
  // drive into a soft clip: dense, no thin spikes in the hit (the tail falls out of the clip and opens up)
  let m = 0;
  for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(out[i]));
  const drive = 2.5 / Math.max(1e-6, m);
  for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * drive);
  // The impact under the hit, added after the clip so it keeps its weight: a
  // kick that drops 120 -> 40 Hz (2 ms in, ~0.28 s out) and a short low thud of noise
  // under 150 Hz, so the 40-120 Hz band carries the shock with the static, not a 1 s
  // wall of 2 kHz. A second, gentler clip: weight, not crest.
  let phSub = 0;
  const thudLp = [new Biquad('lowpass', sr, 150, 0.7), new Biquad('lowpass', sr, 150, 0.7)];
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    phSub += (2 * Math.PI * (40 + 80 * Math.exp(-t / 0.035))) / sr;
    const e = t < 0.002 ? t / 0.002 : Math.exp(-(t - 0.002) / 0.28);
    let thud = r() * 2 - 1;
    for (const fl of thudLp) thud = fl.run(thud);
    const impact = Math.sin(phSub) * e * 1.9 + thud * 6 * env(t, 0.001, 0.05);
    out[i] = Math.tanh(1.4 * (out[i] * (1 - SCARE_SUB_MIX) + impact * SCARE_SUB_MIX));
  }
  const f = Math.floor(sr * 0.02);
  for (let i = 0; i < f; i++) out[len - 1 - i] *= i / f;
  return levelTo(out, sr, 0.4, SYNTH_LEVELS.scareRms400, SYNTH_LEVELS.scarePeak);
}


/**
 * One phoneRing buffer: a single ring burst (DialogueSystem plays one per even
 * step of phoneCall.ring.pattern, [0.4, 0.2, 0.4, 2.0] by default: the classic
 * double ring, and stops it at the step's end). The clapper strikes for
 * RING_STRIKES s; the gongs ring down inside RING_BURST, so the stop never cuts a full bell.
 */
export const RING_BURST = 0.4;
const RING_STRIKES = 0.33;

/**
 * One ring burst of an old electromechanical phone: the clapper hammers two bell
 * gongs (tuned apart, a few inharmonic partials each) 20 times a second, then
 * the gongs ring down (RING_BURST s in all, faded over its last 20 ms).
 */
function synthPhoneRing(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * RING_BURST);
  const out = new Float32Array(len);
  const partials: Array<[number, number, number]> = [
    // [ratio, level, decay tau s]: short enough that the 0.2 s gap is heard (the gongs fall ~15 dB in it)
    [1, 1, 0.12],
    [2.32, 0.5, 0.08],
    [4.25, 0.28, 0.05],
    [6.63, 0.14, 0.03],
  ];
  const gongs = [1065, 1255].map((f0) => partials.map(([k, a, tau]) => ({ res: new Resonator(f0 * k * (1 + (r() * 2 - 1) * 0.004), tau, sr), a })));
  const rattle = new Biquad('bandpass', sr, 3800, 1.2);
  const body = new Biquad('highpass', sr, 450, 0.7);
  const top = new Biquad('lowpass', sr, 6500, 0.7);
  const on = (t: number): boolean => t < RING_STRIKES;
  const strikeEvery = sr / 40; // a 20 Hz clapper between two gongs: 40 strikes a second
  let next = 0;
  let which = 0;
  let rattleEnv = 0;
  const rattleFall = Math.exp(-1 / (0.012 * sr));
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let gongIn = -1;
    if (i >= next) {
      next += strikeEvery * (1 + (r() * 2 - 1) * 0.04);
      if (on(t)) {
        gongIn = which;
        which ^= 1;
        rattleEnv = 1;
      }
    }
    let s = 0;
    for (let g = 0; g < 2; g++) {
      // a strike: a short impulse, a hair uneven (a real clapper is never metronomic)
      const hit = g === gongIn ? 0.02 * (0.85 + r() * 0.3) : 0;
      for (const p of gongs[g]) s += p.res.run(hit) * p.a;
    }
    rattleEnv *= rattleFall;
    // after the last strike the ring dies quickly (the gongs are small and the clapper rests against one)
    const fall = t < RING_STRIKES ? 1 : Math.exp(-(t - RING_STRIKES) / 0.025);
    out[i] = top.run(body.run(s + rattle.run(r() * 2 - 1) * rattleEnv * 0.15)) * fall;
  }
  const f = Math.floor(sr * 0.02);
  for (let i = 0; i < f; i++) out[len - 1 - i] *= i / f;
  return levelTo(out, sr, 0.3, SYNTH_LEVELS.ringRms400);
}

/**
 * Picking up an old handset: the plastic clack of the receiver leaving the cradle,
 * then the hook switch springing up (a smaller click with a little metal ring) and
 * a faint rub of the handset in her hand. 0.3 s.
 */
function synthPhoneClick(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 0.3);
  const out = new Float32Array(len);
  const clack = new Biquad('bandpass', sr, 2100, 1.4);
  const knock = new Biquad('bandpass', sr, 700, 1.6);
  const tick = new Biquad('bandpass', sr, 4200, 2);
  const ring = new Resonator(2850, 0.018, sr);
  const rub = new Biquad('bandpass', sr, 1200, 0.6);
  const t2 = 0.07 + r() * 0.02;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    let s = clack.run(n) * env(t, 0.0004, 0.006) * 1.2;
    s += knock.run(n) * env(t, 0.0008, 0.012) * 0.9;
    s += tick.run(n) * env(t - t2, 0.0002, 0.003) * 0.8;
    s += ring.run(t >= t2 && t < t2 + 0.0005 ? n * 0.05 : 0) * 0.6;
    s += rub.run(n) * env(t - 0.02, 0.03, 0.07) * 0.06;
    out[i] = s;
  }
  return normalise(out, SYNTH_LEVELS.clickPeak);
}

/**
 * An open phone line: hiss band-limited like the earpiece (~300-3400 Hz) with a
 * slow, uneven drift in level, seamless as a loop (periodic noise, filters run
 * twice round, drift in whole cycles). 9 s, so it never audibly repeats under a call.
 */
function synthLineHiss(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const N = Math.round(sr * 9);
  const x = new Float32Array(N);
  for (let i = 0; i < N; i++) x[i] = r() * 2 - 1;
  const fs = [new Biquad('highpass', sr, 320, 0.7), new Biquad('highpass', sr, 320, 0.7), new Biquad('lowpass', sr, 3400, 0.9), new Biquad('lowpass', sr, 3400, 0.9)];
  const presence = new Biquad('bandpass', sr, 1900, 0.8);
  const out = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      let v = x[i];
      for (const f of fs) v = f.run(v);
      out[i] = v + presence.run(v) * 0.4;
    }
  }
  // drift: three slow sines in whole cycles per loop, about +-1.5 dB together
  const ph = [r(), r(), r()].map((v) => v * 2 * Math.PI);
  for (let i = 0; i < N; i++) {
    const u = (i / N) * 2 * Math.PI;
    out[i] *= 1 + 0.08 * Math.sin(u * 2 + ph[0]) + 0.06 * Math.sin(u * 5 + ph[1]) + 0.04 * Math.sin(u * 11 + ph[2]);
  }
  let e = 0;
  for (let i = 0; i < N; i++) e += out[i] * out[i];
  const k = SYNTH_LEVELS.hissRms / Math.sqrt(e / N);
  for (let i = 0; i < N; i++) out[i] *= k;
  return out;
}

/** Seconds of the cutscene bed loop (amb.cine.bed); every periodic part of it fits a whole number of cycles. */
export const CINE_BED_SEC = 10;

/**
 * amb.cine.bed: the air of a held shot. A low, slightly sour drone (41.2 + 43.6 Hz:
 * driven into soft harmonics, a slow 2.4 Hz beat you feel in the chest, and a faint sour partial at 174.6 Hz
 * that comes and goes), a dark breath of room air (periodic noise under 380 Hz) and a
 * thread of high air (~2.4 kHz) far down, all drifting slowly in whole cycles: a
 * seamless 10 s loop (filters run twice round), -27 dBFS RMS. Music bus: start it with
 * a cutscene "music" play, end it with "fade".
 */
function synthCineBed(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const N = Math.round(sr * CINE_BED_SEC);
  const noise = new Float32Array(N);
  for (let i = 0; i < N; i++) noise[i] = r() * 2 - 1;
  const lo = [new Biquad('lowpass', sr, 380, 0.7), new Biquad('lowpass', sr, 380, 0.7), new Biquad('highpass', sr, 35, 0.7)];
  const air = new Biquad('bandpass', sr, 2400, 1.2);
  const out = new Float32Array(N);
  const cyc = (f: number) => Math.round(f * CINE_BED_SEC) / CINE_BED_SEC; // a whole number of cycles per loop
  const fA = cyc(41.2);
  const fB = cyc(43.6);
  const fC = cyc(174.6);
  const ph = [r(), r(), r(), r()].map((v) => v * 2 * Math.PI);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      let v = noise[i];
      for (const f of lo) v = f.run(v);
      const a = air.run(noise[i]);
      if (pass === 0) continue;
      const t = i / sr;
      const u = (i / N) * 2 * Math.PI;
      // slow drifts, in whole cycles per loop
      const swell = 0.75 + 0.25 * Math.sin(u + ph[0]);
      const sour = Math.max(0, Math.sin(u * 2 + ph[1])) ** 2;
      const breathe = 1 + 0.3 * Math.sin(u * 3 + ph[2]) + 0.15 * Math.sin(u * 7 + ph[3]);
      // driven a little, so its odd harmonics (124, 206 Hz...) carry it on small speakers too
      const drone = Math.tanh(1.8 * (Math.sin(2 * Math.PI * fA * t) + 0.8 * Math.sin(2 * Math.PI * fB * t))) * swell;
      const partial = 0.16 * Math.sin(2 * Math.PI * fC * t) * sour;
      out[i] = drone * 0.4 + partial + v * 2.2 * breathe + a * 0.15 * (1.2 - swell);
    }
  }
  let e = 0;
  for (let i = 0; i < N; i++) e += out[i] * out[i];
  const k = SYNTH_LEVELS.cineBedRms / Math.sqrt(e / N);
  for (let i = 0; i < N; i++) out[i] *= k;
  return out;
}

/** Seconds into sfx.cine.tone where its swell crests: start the sound this much before the cut it carries. */
export const CINE_TONE_CREST = 0.6;
/** The tone's layers (before levelTo): the 49 Hz octave, the sub thump, the 294-588 Hz harmonics and the 300-900 Hz air. */
const CINE_TONE_OCTAVE = 0.25;
const CINE_TONE_SUB = 0.25;
const CINE_TONE_MID = 1.6;
const CINE_TONE_AIR = 2.6;

/**
 * sfx.cine.tone: a soft tonal swell that carries a cut or the glide back. An open
 * fifth (98 + 146.8 Hz, a quiet 49 Hz octave under it) breathes in over
 * CINE_TONE_CREST s (raised cosine: no edge). A mid layer carries it on laptop
 * speakers (77 % of the old tone sat under 180 Hz, so a
 * cut lost up to 7.6 LU of its punch through a 180 Hz high-pass): its 3rd / 4th
 * / 6th harmonics (294, 392, 588 Hz), a faint flat ninth and a breath of
 * band-passed air (300-900 Hz), about -6 dB under the fundamental, ringing down
 * a little faster than the fifth. A soft sub thump (58 -> 36 Hz) under its
 * crest, then ~2.4 s of ring-down, a little detuned so it never sounds like a
 * test tone. 3 s. In play (SYNTH_LEVELS.cineToneRms300) a cut crests about
 * -13 LUFS momentary (it was -6.6: as loud as the jump scare).
 */
function synthCineTone(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 3);
  const out = new Float32Array(len);
  const air = [new Biquad('highpass', sr, 300, 0.7), new Biquad('lowpass', sr, 900, 0.7), new Biquad('bandpass', sr, 520, 0.8)];
  const ph = [r(), r(), r(), r(), r(), r()].map((v) => v * 2 * Math.PI);
  let phSub = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const rise = t < CINE_TONE_CREST ? 0.5 - 0.5 * Math.cos((Math.PI * t) / CINE_TONE_CREST) : Math.exp(-(t - CINE_TONE_CREST) / 0.85);
    const riseMid = t < CINE_TONE_CREST ? rise : Math.exp(-(t - CINE_TONE_CREST) / 0.6);
    const drift = 1 + 0.004 * Math.sin(2 * Math.PI * 0.7 * t + ph[0]);
    const w = 2 * Math.PI * drift * t;
    const low = CINE_TONE_OCTAVE * Math.sin(49 * w + ph[0]) + Math.sin(98 * w + ph[1]) + 0.55 * Math.sin(146.8 * w + ph[2]);
    const mid = 0.32 * Math.sin(294 * w + ph[3]) + 0.24 * Math.sin(392.4 * w + ph[4]) + 0.16 * Math.sin(588.6 * w + ph[5]) + 0.08 * Math.sin(2 * Math.PI * 207.6 * t);
    let n = r() * 2 - 1;
    for (const fl of air) n = fl.run(n);
    const st = t - CINE_TONE_CREST + 0.04;
    let sub = 0;
    if (st > 0) {
      phSub += (2 * Math.PI * (36 + 22 * Math.exp(-st / 0.08))) / sr;
      sub = Math.sin(phSub) * Math.min(1, st / 0.01) * Math.exp(-st / 0.5) * CINE_TONE_SUB;
    }
    out[i] = low * rise * 0.6 + (mid * CINE_TONE_MID + n * CINE_TONE_AIR) * riseMid + sub;
  }
  const f = Math.floor(sr * 0.05);
  for (let i = 0; i < f; i++) out[len - 1 - i] *= i / f;
  return levelTo(out, sr, 0.3, SYNTH_LEVELS.cineToneRms300, 10 ** (-9 / 20));
}


/** Seconds of the suit static loop (sfx.static.suit). */
export const SUIT_STATIC_SEC = 6;

/**
 * sfx.static.suit: the eaters' signature sound, not a TV's flat hiss. A dense,
 * slightly pre-clipped static (crest ~7 dB, so it can grow loud near Leah
 * without spiking into the ceilings) whose colour drifts slowly between a
 * thin and a chesty band; a 60 Hz rasp in its grain (the suit's battery rig)
 * and a faint transformer buzz under it (150-600 Hz: it still reads on small
 * speakers); crackle grains (Poisson pops, bunched in slow clusters); and a
 * faint line whistle near 15.7 kHz, wavering. A seamless 6 s loop (equal-power
 * crossfade of the tail into the head, every periodic part in whole cycles),
 * SYNTH_LEVELS.suitRms. The room's TV keeps a plain band-passed hiss (sfx.static.tv).
 */
function synthSuitStatic(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const N = Math.round(sr * SUIT_STATIC_SEC);
  const X = Math.round(sr * 0.25);
  const L = N + X;
  const cyc = (f: number) => Math.round(f * SUIT_STATIC_SEC) / SUIT_STATIC_SEC;
  const hp1 = new Biquad('highpass', sr, 1100, 0.7);
  const hp2 = new Biquad('highpass', sr, 1100, 0.7);
  const lp = new Biquad('lowpass', sr, 7200, 0.7);
  const tint = new Biquad('bandpass', sr, 3300, 1.1);
  const ph = [r(), r(), r()].map((v) => v * 2 * Math.PI);
  // 1. the hiss: band-limited noise, its colour drifting, with the 60 Hz rasp in it
  const body = new Float32Array(L);
  let e = 0;
  for (let i = 0; i < L; i++) {
    const t = i / sr;
    if ((i & 63) === 0) tint.set(3300 * (1 + 0.32 * Math.sin(2 * Math.PI * 0.11 * t + ph[0]) + 0.12 * Math.sin(2 * Math.PI * 0.37 * t + ph[1])), 1.1);
    const n = lp.run(hp2.run(hp1.run(r() * 2 - 1)));
    const rasp = 1 - 0.3 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 60 * t)) - 0.1 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 120 * t + 1));
    body[i] = (n * 0.7 + tint.run(n) * 1.5) * rasp;
    e += body[i] * body[i];
  }
  const rms = Math.sqrt(e / L);
  // 2. crackle: pops of 0.2-1.5 ms, ~16 a second on average, bunched by a slow random walk
  const popHp = new Biquad('highpass', sr, 900, 0.7);
  let popEnv = 0;
  let popFall = 0;
  let popAmp = 0;
  let density = 1;
  let nextPop = 0;
  const out = new Float32Array(L);
  const fW = cyc(15734);
  const buzz = new Biquad('bandpass', sr, 260, 0.8);
  for (let i = 0; i < L; i++) {
    const t = i / sr;
    if ((i & 255) === 0) density = Math.min(2.6, Math.max(0.25, density + (r() * 2 - 1) * 0.06));
    if (i >= nextPop) {
      nextPop = i + Math.max(1, Math.floor((-Math.log(1 - r()) / (16 * density)) * sr));
      popEnv = 1;
      popFall = Math.exp(-1 / ((0.0002 + r() * 0.0013) * sr));
      popAmp = (0.5 + 0.5 * r()) * (r() < 0.5 ? 1 : -1);
    }
    const pop = popHp.run(r() * 2 - 1) * popEnv * popAmp;
    // the hiss is driven into a soft clip (dense, its own peaks rounded off) and dips under each pop,
    // so the pops stand out of it (~2.5x its RMS) without the whole getting peakier
    let s = Math.tanh(1.3 * (body[i] / rms)) * (1 - 0.6 * popEnv) + pop * 1.9;
    popEnv *= popFall;
    // a transformer buzz (60 Hz harmonics, 150-600 Hz) and the line whistle, both faint
    let h = 0;
    for (let k = 2; k <= 9; k++) h += Math.sin(2 * Math.PI * 60 * k * t + k) / k;
    s += buzz.run(h) * 0.16 + 0.035 * (1 + 0.4 * Math.sin(2 * Math.PI * cyc(0.25) * t + ph[2])) * Math.sin(2 * Math.PI * fW * t);
    out[i] = Math.tanh(s * 0.6);
  }
  const loop = loopCrossfade(out, N, X);
  let e2 = 0;
  for (let i = 0; i < N; i++) e2 += loop[i] * loop[i];
  const k = SYNTH_LEVELS.suitRms / Math.sqrt(e2 / N);
  for (let i = 0; i < N; i++) loop[i] *= k;
  return loop;
}

/** Seconds of the murmur loop (sfx.voice.murmur). */
export const MURMUR_SEC = 8;

/**
 * sfx.voice.murmur: the stand-in for a voice line whose recording does not
 * exist yet (DialogueSystem plays it for the line's length while the voice
 * asset is a placeholder): a soft, breathy, unintelligible murmur, like
 * someone speaking behind a door. A glottal buzz around 200 Hz with a falling
 * phrase contour, half breath, through three formant resonances that glide
 * between vowels, in syllables of 0.12-0.26 s grouped in phrases with pauses;
 * band-limited 200 Hz-2.6 kHz. A seamless 8 s loop (silence at the seam),
 * its loudest 0.5 s at SYNTH_LEVELS.murmurRms500.
 */
function synthMurmur(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const N = Math.round(sr * MURMUR_SEC);
  // vowel formants F1/F2/F3 (Hz)
  const VOWELS: Array<[number, number, number]> = [
    [730, 1090, 2440],
    [270, 2290, 3010],
    [300, 870, 2240],
    [530, 1840, 2480],
    [570, 840, 2410],
    [640, 1190, 2390],
  ];
  // syllables in phrases of 3-7, each phrase followed by a breath-length pause
  const syl: Array<{ a: number; b: number; v: number; amp: number; p0: number; p1: number }> = [];
  let t = 0.2;
  while (t < MURMUR_SEC - 0.6) {
    const k = 3 + Math.floor(r() * 5);
    const first = syl.length;
    const phraseStart = t;
    for (let j = 0; j < k && t < MURMUR_SEC - 0.45; j++) {
      const d = 0.12 + r() * 0.14;
      const stress = j === 0 || r() < 0.3;
      syl.push({ a: t, b: t + d, v: Math.floor(r() * VOWELS.length), amp: stress ? 0.85 + 0.15 * r() : 0.55 + 0.2 * r(), p0: phraseStart, p1: 0 });
      t += d + 0.02 + r() * 0.05;
    }
    for (let j = first; j < syl.length; j++) syl[j].p1 = t;
    t += 0.28 + r() * 0.35;
  }
  const out = new Float32Array(N);
  const glide = Math.pow(Math.exp(-1 / (0.025 * sr)), 32); // formants glide (~25 ms), retuned every 32 samples
  const glottis = new Biquad('lowpass', sr, 900, 0.7);
  const Q = [5, 8, 10];
  const FG = [1, 0.85, 0.3];
  const cur = [500, 1500, 2500];
  const F = cur.map((f, k) => new Biquad('bandpass', sr, f, Q[k]));
  const band = [new Biquad('highpass', sr, 200, 0.7), new Biquad('highpass', sr, 200, 0.7), new Biquad('lowpass', sr, 2600, 0.7), new Biquad('lowpass', sr, 2600, 0.7)];
  let vow = VOWELS[0];
  let si = 0;
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const tt = i / sr;
    while (si < syl.length - 1 && tt > syl[si].b + 0.03) si++;
    const s = syl[si];
    let g = 0;
    if (s && tt >= s.a && tt < s.b) {
      const u = tt - s.a;
      const w = s.b - tt;
      g = s.amp * (u < 0.03 ? 0.5 - 0.5 * Math.cos((Math.PI * u) / 0.03) : 1) * (w < 0.05 ? 0.5 - 0.5 * Math.cos((Math.PI * w) / 0.05) : 1);
      vow = VOWELS[s.v];
    }
    // a phrase falls in pitch (declination); stressed syllables sit a little higher
    const pu = s && s.p1 > s.p0 ? Math.min(1, Math.max(0, (tt - s.p0) / (s.p1 - s.p0))) : 0;
    const f0 = 200 * (1.12 - 0.22 * pu) * (1 + 0.06 * ((s?.amp ?? 0.7) - 0.7)) * (1 + 0.02 * Math.sin(2 * Math.PI * 4.7 * tt));
    const dt = f0 / sr;
    ph += dt;
    if (ph >= 1) ph -= 1;
    const voiced = glottis.run(2 * ph - 1 - polyBlep(ph, dt));
    const src = (voiced * 0.8 + (r() * 2 - 1) * 0.45) * g;
    if ((i & 31) === 0) {
      for (let k = 0; k < 3; k++) {
        cur[k] = vow[k] + (cur[k] - vow[k]) * glide;
        F[k].set(cur[k], Q[k]);
      }
    }
    let y = 0;
    for (let k = 0; k < 3; k++) y += F[k].run(src) * FG[k];
    for (const f of band) y = f.run(y);
    out[i] = y;
  }
  return levelTo(out, sr, 0.5, SYNTH_LEVELS.murmurRms500);
}

/**
 * tvProgramme (amb.1_4.tv): the living-room set playing to nobody. A programme's
 * voices (the murmur synth with its own seed, so it never matches a stand-in line)
 * through a small cabinet speaker (320 Hz-2.6 kHz, a 1.8 kHz cone peak), and twice a
 * loop an audience laughing (many breathy "ha"s, a 5 Hz pulse through laugh formants)
 * swelling and dying away. Seamless MURMUR_SEC loop: filters run twice round, events
 * inside the loop. Level SYNTH_LEVELS.tvProgrammeLufs (loudest 3 s, K-weighted).
 */
function synthTvProgramme(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const voice = synthMurmur(sr, seed ^ 0x55aa);
  const N = voice.length;
  const mix = new Float32Array(N);
  mix.set(voice);
  for (let k = 0; k < 2; k++) {
    const at = (k + 0.15 + 0.5 * r()) * (MURMUR_SEC / 2) - 0.2;
    const dur = 1.4 + r() * 0.8;
    const a = Math.round(Math.max(0.3, at) * sr);
    const n = Math.min(N - a - Math.round(0.3 * sr), Math.round(dur * sr));
    const f1 = new Biquad('bandpass', sr, 700, 2.5);
    const f2 = new Biquad('bandpass', sr, 1250, 3);
    const flick = new Drift(r, 11, sr);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const swell = Math.sin(Math.PI * Math.min(1, u * 1.6)) ** 1.5 * (1 - 0.5 * u);
      const pulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * 5.1 * (i / sr)) * flick.next();
      const s = (r() * 2 - 1) * swell * pulse;
      mix[a + i] += (f1.run(s) + 0.7 * f2.run(s)) * 0.09;
    }
  }
  // the cabinet: two passes so the filters' state at the loop's end matches its start
  const hp = new Biquad('highpass', sr, 320, 0.7);
  const lp = new Biquad('lowpass', sr, 2600, 0.7);
  const cone = new Biquad('bandpass', sr, 1800, 1.5);
  const out = new Float32Array(N);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const v = hp.run(mix[i]);
      out[i] = lp.run(v + 0.6 * cone.run(v));
    }
  }
  return levelSoft(out, sr, SYNTH_LEVELS.tvProgrammeLufs, 'S', 10 ** (-4 / 20));
}

/**
 * sfx.phone.ringback: one burst of the ring-back heard in the earpiece while a
 * call-back connects: 400 + 450 Hz sines (beating at 50 Hz), a slight 7 Hz
 * wobble, raised-cosine 15 ms edges, RING_BURST s. DialogueSystem plays it
 * through the phone chain on the voice bus in the ring's on/off pattern.
 */
function synthRingBack(sr: number): Float32Array<ArrayBuffer> {
  const len = Math.ceil(sr * RING_BURST);
  const out = new Float32Array(len);
  const edge = 0.015;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const w = Math.min(1, t / edge, (RING_BURST - t) / edge);
    const e = w <= 0 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * w);
    out[i] = 0.5 * (Math.sin(2 * Math.PI * 400 * t) + Math.sin(2 * Math.PI * 450 * t)) * (1 + 0.06 * Math.sin(2 * Math.PI * 7 * t)) * e;
  }
  return levelTo(out, sr, 0.3, SYNTH_LEVELS.ringBackRms300);
}

/** Seconds of the cutscene drone (sfx.cutscene.drone), a one-shot under the first shot. */
export const CINE_DRONE_SEC = 6;
/**
 * The drone's attack (s): a raised cosine. 0.12 -> 0.8,
 * so the caption's "[A low drone swells]" is what you hear (at 0.12 s the first
 * cut was a +8 dB step in 0.15 s).
 */
export const CINE_DRONE_ATTACK = 0.8;

/**
 * sfx.cutscene.drone: the low drone under a cutscene's first shot, built so it
 * still carries on laptop speakers: a sub (55 -> 44 Hz, low-passed triangle)
 * kept well under a body of partials at 110 / 165 / 220 Hz (detuned pairs that
 * beat slowly, gliding down with it) and a 300 Hz-1.5 kHz band of air
 * breathing at ~0.15 Hz (the air +10 dB, the sub -6 dB). A
 * CINE_DRONE_ATTACK raised-cosine swell, then a slow ring-down over 6 s.
 * SYNTH_LEVELS.droneRms over the second after the swell.
 */
function synthCineDrone(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * CINE_DRONE_SEC);
  const out = new Float32Array(len);
  const subLp = [new Biquad('lowpass', sr, 320, 0.7), new Biquad('lowpass', sr, 320, 0.7)];
  const air = [new Biquad('highpass', sr, 300, 0.7), new Biquad('highpass', sr, 300, 0.7), new Biquad('lowpass', sr, 1500, 0.7), new Biquad('lowpass', sr, 1500, 0.7)];
  const ph = [r(), r(), r(), r(), r(), r(), r()].map((v) => v * 2 * Math.PI);
  let pSub = 0;
  const pP = [0, 0, 0, 0, 0, 0];
  const parts: Array<[number, number, number]> = [
    // [Hz, level, detune Hz]
    [110, 1, 0.35],
    [165, 0.7, -0.5],
    [220, 0.5, 0.6],
  ];
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const glide = Math.pow(44 / 55, t / CINE_DRONE_SEC);
    const bodyGlide = Math.sqrt(glide);
    const a = t < CINE_DRONE_ATTACK ? 0.5 - 0.5 * Math.cos((Math.PI * t) / CINE_DRONE_ATTACK) : Math.exp(-(t - CINE_DRONE_ATTACK) / 2.8);
    const tail = Math.min(1, (CINE_DRONE_SEC - t) / 0.4);
    pSub += (55 * glide) / sr;
    pSub -= Math.floor(pSub);
    let sub = 1 - 4 * Math.abs(pSub - 0.5);
    for (const f of subLp) sub = f.run(sub);
    let body = 0;
    for (let k = 0; k < parts.length; k++) {
      const [f, lvl, det] = parts[k];
      pP[2 * k] += (f * bodyGlide) / sr;
      pP[2 * k + 1] += (f * bodyGlide + det) / sr;
      body += lvl * 0.5 * (Math.sin(2 * Math.PI * pP[2 * k] + ph[k]) + Math.sin(2 * Math.PI * pP[2 * k + 1] + ph[k + 3]));
    }
    let n = r() * 2 - 1;
    for (const f of air) n = f.run(n);
    const breathe = 0.7 + 0.3 * Math.sin(2 * Math.PI * 0.15 * t + ph[6]);
    // the air stays outside the soft clip, so it breathes on its own instead of being squashed by the body
    out[i] = (Math.tanh(0.9 * (sub * DRONE_SUB + body * 0.55)) + 0.9 * n * DRONE_AIR * breathe) * a * tail;
  }
  // level by the RMS of the second after the swell
  let e = 0;
  const i0 = Math.min(len, Math.floor(CINE_DRONE_ATTACK * sr));
  const i1 = Math.min(len, i0 + sr);
  for (let i = i0; i < i1; i++) e += out[i] * out[i];
  const k = SYNTH_LEVELS.droneRms / Math.sqrt(e / Math.max(1, i1 - i0));
  for (let i = 0; i < len; i++) out[i] *= k;
  return out;
}
/** Share of the drone's sub (the old placeholder was all sub: now it sits well under the 110-220 Hz body; 0.3 -> 0.15). */
const DRONE_SUB = 0.15;
/** Level of the drone's 300 Hz-1.5 kHz air (4 -> 12.6, +10 dB: it was ~20 dB under the low partials). */
const DRONE_AIR = 12.6;

/**
 * sfx.brush.fabric: Leah's leg or coat brushing a soft prop (a holdall, a
 * mattress): a crinkly cloth rustle, 0.4 s, 500 Hz-4.5 kHz, soft attack.
 * PlayerController emits player:brush when a soft collider stops her.
 */
function synthFabric(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 0.4);
  const out = new Float32Array(len);
  const fs = [new Biquad('highpass', sr, 500, 0.7), new Biquad('bandpass', sr, 1500, 0.55), new Biquad('lowpass', sr, 4500, 0.7)];
  let grain = 0;
  let gTarget = 0;
  let next = 0;
  const smooth = Math.exp(-1 / (0.0015 * sr));
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (i >= next) {
      next = i + Math.floor((0.003 + r() * 0.01) * sr);
      gTarget = 0.25 + r() * r() * 1.4;
    }
    grain = gTarget + (grain - gTarget) * smooth;
    let v = r() * 2 - 1;
    for (const f of fs) v = f.run(v);
    const e = env(t, 0.035, 0.09) + 0.45 * env(t - 0.14, 0.03, 0.08);
    out[i] = v * grain * e;
  }
  return normalise(out, SYNTH_LEVELS.fabricPeak);
}

/**
 * Menu sounds, in the voice of a worn VCR and an old
 * CRT, not a modern UI: a move is a small relay tick with a breath of tape
 * hiss; a slider tick is half of that; select is a heavier piano-key "clunk"
 * (a low-mid knock, the tick, a short 1 kHz head-switch chirp under it); back
 * is the same knock a fifth lower, softer, without the chirp. 25-160 ms each.
 */
function synthUiClick(sr: number, seed: number, kind: 'move' | 'tick' | 'select' | 'back'): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * (kind === 'tick' ? 0.03 : kind === 'move' ? 0.07 : 0.16));
  const out = new Float32Array(len);
  const click = new Biquad('bandpass', sr, kind === 'back' ? 2200 : 3100, 1.8);
  const body = new Biquad('bandpass', sr, kind === 'back' ? 420 : 620, 2.2);
  const hiss = [new Biquad('highpass', sr, 2500, 0.7), new Biquad('lowpass', sr, 7000, 0.7)];
  const chirp = new Osc(1040, sr);
  const knock = kind === 'select' ? 1.4 : kind === 'back' ? 1.1 : kind === 'move' ? 0.35 : 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    // the contact, and a second, smaller one a few ms later (a relay never closes once)
    const bounce = kind !== 'tick' ? 0.5 * env(t - 0.006, 0.0002, 0.0012) : 0;
    let s = click.run(n) * (env(t, 0.0002, kind === 'tick' ? 0.0012 : 0.002) + bounce);
    s += body.run(n) * env(t, 0.001, kind === 'select' ? 0.03 : 0.022) * knock;
    let h = n;
    for (const f of hiss) h = f.run(h);
    s += h * env(t, 0.004, 0.03) * (kind === 'tick' ? 0.02 : 0.05);
    if (kind === 'select') s += chirp.next() * env(t - 0.018, 0.003, 0.025) * 0.18;
    out[i] = s;
  }
  const peak = { move: SYNTH_LEVELS.uiMovePeak, tick: SYNTH_LEVELS.uiTickPeak, select: SYNTH_LEVELS.uiSelectPeak, back: SYNTH_LEVELS.uiBackPeak }[kind];
  return normalise(out, peak);
}

/**
 * Leah takes hold of something to look at it (an examine): a soft touch of
 * cloth and paper against her fingers and a small, dry tick. 0.3 s, 600 Hz-4 kHz.
 */
function synthUiInteract(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 0.3);
  const out = new Float32Array(len);
  const rub = [new Biquad('highpass', sr, 600, 0.7), new Biquad('bandpass', sr, 1600, 0.6), new Biquad('lowpass', sr, 4000, 0.7)];
  const tick = new Biquad('bandpass', sr, 2600, 2.5);
  let grain = 0;
  let next = 0;
  let target = 0;
  const smooth = Math.exp(-1 / (0.002 * sr));
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    if (i >= next) {
      next = i + Math.floor((0.004 + r() * 0.012) * sr);
      target = 0.3 + r() * r() * 1.2;
    }
    grain = target + (grain - target) * smooth;
    let v = r() * 2 - 1;
    for (const f of rub) v = f.run(v);
    out[i] = v * grain * env(t, 0.04, 0.08) + tick.run(r() * 2 - 1) * env(t - 0.05, 0.0003, 0.003) * 0.6;
  }
  return normalise(out, SYNTH_LEVELS.uiInteractPeak);
}

/**
 * The objective line changed: a quiet, worn two-note figure, as if from a tape
 * that has been played too often (a falling fourth, 392 -> 294 Hz, soft square-ish
 * tone through a 2.5 kHz low-pass, a slow wow in the pitch, a breath of hiss). 0.9 s.
 */
function synthUiObjective(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 0.9);
  const out = new Float32Array(len);
  const lp = new Biquad('lowpass', sr, 2500, 0.7);
  const hp = new Biquad('highpass', sr, 180, 0.7);
  const hiss = new Biquad('bandpass', sr, 3500, 0.7);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const second = t >= 0.16;
    const f = (second ? 294 : 392) * (1 + 0.006 * Math.sin(2 * Math.PI * 1.3 * t));
    ph += f / sr;
    ph -= Math.floor(ph);
    const tone = Math.tanh(2.2 * Math.sin(2 * Math.PI * ph)) * 0.6 + 0.4 * Math.sin(4 * Math.PI * ph);
    const e = second ? env(t - 0.16, 0.01, 0.28) : env(t, 0.008, 0.07);
    out[i] = hp.run(lp.run(tone * e)) + hiss.run(r() * 2 - 1) * env(t, 0.02, 0.4) * 0.03;
  }
  const fade = Math.floor(sr * 0.05);
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  return levelTo(out, sr, 0.3, SYNTH_LEVELS.uiObjectiveRms300);
}

/**
 * A locked door tried: the handle's latch clicks down, the door
 * shifts a few mm and knocks its latch against the strike plate three or four
 * times (metal 900 / 2300 Hz rings over a dull wooden 180 Hz thud), the handle
 * springs back up. 0.75 s; a step's loudness.
 */
function synthDoorRattle(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 0.75);
  const out = new Float32Array(len);
  const metal = [new Resonator(905, 0.03, sr), new Resonator(2310, 0.018, sr), new Resonator(3720, 0.01, sr)];
  const wood = new Resonator(180, 0.035, sr);
  const panel = new Resonator(410, 0.025, sr);
  const click = new Biquad('bandpass', sr, 3200, 1.6);
  const knocks: Array<[number, number]> = [[0, 0.7]];
  let t0 = 0.11 + r() * 0.03;
  const n = 3 + Math.floor(r() * 2);
  for (let k = 0; k < n; k++) {
    knocks.push([t0, 1 - k * 0.18 + (r() - 0.5) * 0.2]);
    t0 += 0.07 + r() * 0.04;
  }
  knocks.push([t0 + 0.08 + r() * 0.04, 0.55]); // the handle springs back
  let ki = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let hit = 0;
    if (ki < knocks.length && t >= knocks[ki][0]) {
      hit = knocks[ki][1];
      ki++;
    }
    const nz = r() * 2 - 1;
    let s = 0;
    s += metal[0].run(hit * 0.05) * 2.5 + metal[1].run(hit * 0.05) * 1.6 + metal[2].run(hit * 0.05) * 0.7;
    s += wood.run(hit * 0.05) * 0.45 + panel.run(hit * 0.05) * 0.5;
    s += click.run(nz) * (ki > 0 ? env(t - knocks[ki - 1][0], 0.0003, 0.003) * knocks[ki - 1][1] : 0) * 0.8;
    out[i] = s;
  }
  return normalise(out, SYNTH_LEVELS.doorRattlePeak);
}

// ---------------------------------------------------------------------------
// footsteps
// ---------------------------------------------------------------------------

/** Tile's peak after its soft clip: K-matched to a concrete walk (mean M over 8 variants within 0.3 LU, tests/feel.test.ts). */
const TILE_GAIN = 0.89;
/**
 * Relative peak level per surface, after normalisation. Concrete is soft-clipped
 * first (crest ~12 dB instead of ~18), so its lower peak carries the same energy
 * as before: walking peaks ~-16 dBFS instead of ~-10.
 */
const SURFACE_GAIN: Record<Surface, number> = { concrete: 0.62, wood: 1, water: 1, tile: TILE_GAIN };
/**
 * Round 8: water steps are soft-clipped like concrete (the slap's first milliseconds
 * made a ~9 dB crest, so a peak-normalised splash sat ~5 dB under a concrete step
 * over 5 ms). Splashing through water must be louder than walking on concrete: stealth.
 */
const WATER_DRIVE = 2.2;

/** Drive of the soft clip on concrete steps: rounds off the first millisecond's click. */
const CONCRETE_DRIVE = 2.4;
/** Level of the concrete heel-weight layer (110-220 Hz), relative to the step's raw layers. */
const CONCRETE_HEEL = 0.42;
/** Wood's board modes ring this fraction as long and this loud as before: a knock, not a pitched drum. */
const WOOD_MODE_TAU = 0.5;
const WOOD_MODE_GAIN = 0.6;

/**
 * One footstep on a surface, as raw samples. `seed` picks the variation
 * (timing of heel-to-toe roll, resonance tuning, grit, droplets, creak).
 */
export function synthFootstep(surface: Surface, sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed * 7919 + (surface === 'concrete' ? 1 : surface === 'wood' ? 2 : surface === 'tile' ? 4 : 3));
  const noise = () => r() * 2 - 1;
  const len = Math.ceil(sr * (surface === 'water' ? 0.55 : surface === 'wood' ? 0.48 : 0.26));
  const out = new Float32Array(len);
  const roll = vary(r, 0.068, 0.4); // heel -> toe, seconds

  if (surface === 'concrete') {
    // Round 4: a hard heel on a slab. The slab doesn't move, so there is almost
    // no low end: what you hear is the heel's edge (a sharp, bright clack), the
    // heel block knocking (a short "tok" around 1-2 kHz with a hint of ring),
    // grit crushed under the heel, then the toe: a softer slap and the sole
    // dragging grit (a sparse crackle, 1.5-5 kHz). The old step was a 115 Hz
    // thump under a lowpass, i.e. a dull thud that the room hum swallowed.
    const clack = new Biquad('bandpass', sr, vary(r, 2700, 0.15), 1.3);
    const edge = new Biquad('bandpass', sr, vary(r, 3600, 0.15), 1.6);
    const tok = new Biquad('bandpass', sr, vary(r, 1350, 0.15), 2.4);
    const ring = new Osc(vary(r, 1900, 0.12), sr);
    const toeTap = new Biquad('bandpass', sr, vary(r, 2300, 0.15), 1.1);
    const slap = new Biquad('bandpass', sr, vary(r, 950, 0.2), 1.1);
    // her weight coming down through the heel: a short low-mid knock (body, not boom)
    const knock = new Biquad('bandpass', sr, vary(r, 620, 0.2), 1.2);
    const knockAmt = vary(r, 1.6, 0.3);
    const gritBp = new Biquad('bandpass', sr, vary(r, 2400, 0.2), 0.8);
    const gritHp = new Biquad('highpass', sr, 1400, 0.7);
    const top = new Biquad('lowpass', sr, vary(r, 5200, 0.1), 0.6);
    const floorHp = new Biquad('highpass', sr, 160, 0.7);
    const clackAmt = vary(r, 1.0, 0.2);
    const tokAmt = vary(r, 1.1, 0.25);
    const ringAmt = vary(r, 0.22, 0.4);
    const tokTau = vary(r, 0.011, 0.25);
    const toeAmt = vary(r, 0.35, 0.3);
    const slapAmt = vary(r, 0.3, 0.35);
    const gritAmt = vary(r, 0.9, 0.35);
    // how gritty this patch of floor is: sparse grains (clean) .. dense (sandy)
    const gritDensity = vary(r, 0.05, 0.5);
    const dragLen = vary(r, 0.04, 0.3);
    const heelSlide = vary(r, 0.02, 0.3);
    const friction = vary(r, 0.45, 0.4);
    const tuckF = vary(r, 105, 0.2);
    // Her heel's weight, 110-220 Hz over ~25 ms, about -8 dB under the
    // clack: the walk was a thin 2.2 kHz click (40-180 Hz 11-14 dB down); a body, not a boom
    const heelF = vary(r, 150, 0.15);
    const heelBp = new Biquad('bandpass', sr, vary(r, 170, 0.15), 1.1);
    const heelAmt = vary(r, 1, 0.2);
    let phHeel = r() * Math.PI;
    let ph = r() * Math.PI;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = noise();
      const tt = t - roll;
      let s = clack.run(n) * env(t, 0.0003, 0.0045) * clackAmt;
      s += edge.run(n) * env(t, 0.0002, 0.002) * clackAmt * 0.6;
      s += tok.run(n) * env(t, 0.0006, tokTau) * tokAmt;
      s += ring.next() * env(t, 0.0005, 0.006) * ringAmt;
      s += knock.run(n) * env(t, 0.001, 0.02) * knockAmt;
      s += toeTap.run(n) * env(tt, 0.0006, 0.004) * toeAmt;
      s += slap.run(n) * env(tt, 0.001, 0.009) * slapAmt;
      // grit: grains crushed as the heel bites and slides a few mm, then dragged
      // under the toe; the sole's friction on the slab is a hiss under the grains
      const ge = env(t, 0.001, heelSlide) + 0.45 * (tt < 0 ? 0 : tt < 0.012 ? tt / 0.012 : Math.exp(-(tt - 0.012) / dragLen));
      const grain = (r() < gritDensity ? noise() * (0.4 + r()) : 0) + n * friction;
      s += gritBp.run(gritHp.run(grain)) * ge * gritAmt * 2.2;
      // the slab: barely a tuck underneath
      ph += (2 * Math.PI * tuckF) / sr;
      const lowTuck = Math.sin(ph) * env(t, 0.0015, 0.016) * 0.12;
      phHeel += (2 * Math.PI * heelF * (1 + 0.25 * Math.exp(-t / 0.01))) / sr;
      const heel = (Math.sin(phHeel) * 0.6 + heelBp.run(n) * 2.5) * env(t, 0.002, 0.022) * heelAmt * CONCRETE_HEEL;
      out[i] = top.run(floorHp.run(s)) + lowTuck + heel;
    }
    // tame the very first sample's spike without touching the body: normalise, then a gentle tanh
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
    const taus = modes.map((m) => m[1] * WOOD_MODE_TAU);
    const amps = modes.map((m) => m[2] * WOOD_MODE_GAIN);
    // the board's body as noise, not a tone: a dull 250-900 Hz thud of the plank and the joist under it
    const thudBp = [new Biquad('bandpass', sr, vary(r, 420, 0.2), 0.7), new Biquad('lowpass', sr, 1100, 0.7)];
    const thudTau = vary(r, 0.035, 0.25);
    const click = new Biquad('bandpass', sr, vary(r, 3000, 0.15), 1);
    // dry plank surface: a short bright crackle as the heel bites the grain
    const grain = new Biquad('bandpass', sr, vary(r, 3300, 0.2), 0.8);
    const grainAmt = vary(r, 0.8, 0.3);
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
      let s = click.run(n) * (env(t, 0.0005, 0.003) + 0.4 * env(tt, 0.0005, 0.003)) * 0.7;
      s += grain.run(n) * (env(t, 0.0008, 0.008) + 0.5 * env(tt, 0.0008, 0.0065)) * grainAmt;
      let th = n;
      for (const f of thudBp) th = f.run(th);
      s += th * (env(t, 0.001, thudTau) + 0.45 * env(tt, 0.001, thudTau * 0.8)) * 3.5;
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
  } else if (surface === 'tile') {
    // Glazed ceramic tile on a mortar bed: the heel's edge is a hard, bright click
    // (3-5 kHz, ~2 ms), the tile's own plate modes ring a few ms above it (inharmonic,
    // retuned per step: every tile is a little different), one tile in three sits
    // hollow on its bed and answers with a short "tock", the toe clicks again, and
    // there is only a trace of heel weight (the slab under the bed doesn't give).
    const click = new Biquad('bandpass', sr, vary(r, 3900, 0.15), 1.4);
    const edge = new Biquad('highpass', sr, 5200, 0.7);
    const plate: Array<[Osc, number, number]> = [
      [new Osc(vary(r, 1850, 0.1), sr), vary(r, 0.006, 0.3), 0.45],
      [new Osc(vary(r, 3120, 0.1), sr), vary(r, 0.0045, 0.3), 0.4],
      [new Osc(vary(r, 4630, 0.1), sr), vary(r, 0.0035, 0.3), 0.3],
      [new Osc(vary(r, 6240, 0.1), sr), vary(r, 0.0025, 0.3), 0.18],
    ];
    const hollow = r() < 0.33;
    const tock = new Biquad('bandpass', sr, vary(r, 1100, 0.2), 4);
    const tockAmt = hollow ? vary(r, 1.4, 0.3) : 0;
    const toeAmt = vary(r, 0.5, 0.3);
    const grit = new Biquad('bandpass', sr, vary(r, 4200, 0.2), 0.9);
    const gritAmt = vary(r, 0.35, 0.5);
    const heelF = vary(r, 160, 0.15);
    let phHeel = r() * Math.PI;
    const clackAmt = vary(r, 1, 0.15);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const tt = t - roll * 0.85;
      const n = noise();
      let sv = click.run(n) * (env(t, 0.0002, 0.0022) * clackAmt + env(tt, 0.0002, 0.0018) * toeAmt);
      sv += edge.run(n) * env(t, 0.0001, 0.0008) * 0.5 * clackAmt;
      for (let m = 0; m < plate.length; m++) {
        const [o, tau, a] = plate[m];
        const v = o.next();
        sv += v * (env(t, 0.0003, tau) + 0.5 * env(tt, 0.0003, tau * 0.8)) * a;
      }
      sv += tock.run(n) * env(t, 0.0008, 0.014) * tockAmt;
      sv += grit.run(n) * env(t, 0.0005, 0.012) * gritAmt * (r() < 0.3 ? 1.5 : 0.3);
      phHeel += (2 * Math.PI * heelF) / sr;
      sv += Math.sin(phHeel) * env(t, 0.0015, 0.012) * 0.1;
      out[i] = sv;
    }
    normalise(out, 1);
    const k = 1 / Math.tanh(CONCRETE_DRIVE);
    for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * CONCRETE_DRIVE) * k;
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
    normalise(out, 1);
    const k = 1 / Math.tanh(WATER_DRIVE);
    for (let i = 0; i < len; i++) out[i] = Math.tanh(out[i] * WATER_DRIVE) * k;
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

/**
 * Her weight landing through the heel, as raw samples: a short low thump
 * (a sine falling ~95 -> 50 Hz, ~40 ms decay, with a 2nd harmonic for small
 * speakers) and a dull, low-passed scuff of noise under it. Layered under
 * running steps and landings: the 30-150 Hz body a slab gives back to a heavy
 * footfall. `seed` varies pitch, decay and grit.
 */
export function synthBodyThump(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed * 104729 + 17);
  const len = Math.ceil(sr * 0.16);
  const out = new Float32Array(len);
  const f0 = vary(r, 95, 0.12);
  const f1 = vary(r, 50, 0.12);
  const tau = vary(r, 0.04, 0.2);
  const lp = new Biquad('lowpass', sr, vary(r, 180, 0.2), 0.7);
  const noiseAmt = vary(r, 0.35, 0.3);
  const h2 = vary(r, 0.22, 0.3);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.025);
    ph += (2 * Math.PI * f) / sr;
    const e = env(t, 0.003, tau);
    let s = (Math.sin(ph) + h2 * Math.sin(2 * ph)) * e;
    s += lp.run(r() * 2 - 1) * env(t, 0.001, 0.018) * noiseAmt * 4;
    out[i] = s;
  }
  return normalise(out, 0.9);
}

/** A body thump (synthBodyThump) as an AudioBuffer. */
export function makeBodyThump(ctx: BaseAudioContext, seed: number): AudioBuffer {
  const data = synthBodyThump(ctx.sampleRate, seed);
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.copyToChannel(data, 0);
  return buf;
}

export type FootstepBank = Record<Surface, AudioBuffer[]>;
export const SURFACES: readonly Surface[] = ['concrete', 'wood', 'water', 'tile'];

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
  const bank = { concrete: [], wood: [], water: [], tile: [] } as FootstepBank;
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
 *
 * Round 4 (the old breath read as airy noise, centroid 2.2 kHz): a human
 * breath is mostly low. Three vocal-tract resonances shape the air, set low
 * (exhale an open-mouthed "hahh", F1 ~520 Hz; inhale through the nose when it
 * is light, a low nasal resonance ~280 Hz, opening to the mouth as she
 * labours); a voiced component (a soft glottal buzz around 190 Hz, with a
 * little waver) goes through the same resonances, faint at a jog and a
 * clear "huh" when she is spent; and the mouth adds texture: a tiny lip or
 * tongue click as an exhale opens, now and then.
 */
export function scheduleBreath(ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, when: number, o: BreathOptions): number {
  const r = o.random ?? Math.random;
  const v = (x: number, s: number) => x * (1 + (r() * 2 - 1) * s);
  const I = Math.min(1, Math.max(0, o.intensity));
  const dur = Math.max(0.15, v(o.duration, 0.08));
  const inhale = o.kind === 'in';
  const end = when + dur;
  const nodes: AudioNode[] = [];

  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = inhale ? 300 : 130;

  // vocal tract: F1/F2 (mouth) and a low nasal/chest resonance
  const f1 = ctx.createBiquadFilter();
  const f2 = ctx.createBiquadFilter();
  const fn = ctx.createBiquadFilter();
  f1.type = f2.type = fn.type = 'bandpass';
  const mouth = inhale ? smooth01((I - 0.25) / 0.5) : 1; // light inhales go through the nose
  const F1 = v(inhale ? 820 : 520, 0.07) * (1 + I * 0.12);
  const F2 = v(inhale ? 1900 : 1150, 0.07);
  const FN = v(inhale ? 280 : 320, 0.08);
  f1.Q.value = inhale ? 1.6 : 1.2;
  f2.Q.value = inhale ? 2.4 : 1.8;
  fn.Q.value = 1.8;
  f1.frequency.setValueAtTime(F1, when);
  f1.frequency.linearRampToValueAtTime(F1 * (inhale ? 1.12 : 0.9), end);
  f2.frequency.setValueAtTime(F2, when);
  f2.frequency.linearRampToValueAtTime(F2 * (inhale ? 1.06 : 0.93), end);
  fn.frequency.value = FN;
  const g1 = ctx.createGain();
  g1.gain.value = inhale ? 0.35 + 0.65 * mouth : 1;
  const g2 = ctx.createGain();
  g2.gain.value = (inhale ? 0.45 : 0.4) * (inhale ? 0.4 + 0.6 * mouth : 1);
  const gn = ctx.createGain();
  gn.gain.value = inhale ? 1.5 * (1 - 0.6 * mouth) : 0.9;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1700 + I * 2300; // calm breath is soft, gasps open up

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
  hp.connect(fn);
  f1.connect(g1).connect(lp);
  f2.connect(g2).connect(lp);
  fn.connect(gn).connect(lp);
  lp.connect(amp);
  amp.connect(dest);
  nodes.push(amp);
  const offset = r() * Math.max(0, noise.duration - dur - 0.1);
  src.start(when, offset);
  src.stop(end + 0.15);

  // Voice: a soft glottal buzz through the same resonances. Exhales are voiced a
  // little as soon as she is working ("hh-uh"), clearly when spent; inhales only
  // catch in the throat when she is gasping.
  const voicedAmt = inhale ? Math.max(0, I - 0.6) * 0.4 : 0.06 + 0.35 * smooth01((I - 0.15) / 0.75);
  let osc: OscillatorNode | null = null;
  let wob: OscillatorNode | null = null;
  if (voicedAmt > 0.001) {
    osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const p = v(inhale ? 235 : 190, 0.05);
    osc.frequency.setValueAtTime(p, when);
    osc.frequency.exponentialRampToValueAtTime(p * (inhale ? 1.07 : 0.86), end);
    // a tired voice wavers
    wob = ctx.createOscillator();
    wob.frequency.value = v(5.5, 0.2);
    const wobG = ctx.createGain();
    wobG.gain.value = p * 0.015;
    wob.connect(wobG).connect(osc.frequency);
    // glottal source is dark: roll off the saw's top before the tract
    const glottis = ctx.createBiquadFilter();
    glottis.type = 'lowpass';
    glottis.frequency.value = 1100;
    const vg = ctx.createGain();
    // voicing sits inside the breath: it starts after the air and stops before it
    const vOn = when + dur * (inhale ? 0.3 : 0.08);
    const vOff = when + dur * (inhale ? 0.75 : 0.6);
    vg.gain.setValueAtTime(0, when);
    vg.gain.setValueAtTime(0, vOn);
    vg.gain.linearRampToValueAtTime(voicedAmt, vOn + dur * 0.1);
    vg.gain.linearRampToValueAtTime(0, vOff);
    osc.connect(glottis).connect(vg);
    vg.connect(f1);
    vg.connect(f2);
    vg.connect(fn);
    osc.start(when);
    osc.stop(end + 0.15);
    wob.start(when);
    wob.stop(end + 0.15);
    nodes.push(vg);
  }

  // Mouth texture: now and then a tiny lip/tongue click as the exhale opens.
  if (!inhale && r() < 0.35 + 0.3 * I) {
    const click = ctx.createBufferSource();
    click.buffer = noise;
    const cbp = ctx.createBiquadFilter();
    cbp.type = 'bandpass';
    cbp.frequency.value = v(1800, 0.25);
    cbp.Q.value = 2;
    const cg = ctx.createGain();
    const t0 = when + 0.004;
    cg.gain.setValueAtTime(0, t0);
    cg.gain.linearRampToValueAtTime(peak * 0.9, t0 + 0.0015);
    cg.gain.setTargetAtTime(0, t0 + 0.0015, 0.0025);
    click.connect(cbp).connect(cg).connect(dest);
    click.start(t0, r() * Math.max(0, noise.duration - 0.05));
    click.stop(t0 + 0.03);
    click.onended = () => cg.disconnect();
  }

  src.onended = () => {
    for (const n of nodes) n.disconnect();
    osc?.disconnect();
  };
  return end;
}

const smooth01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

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
  /**
   * Early reflections (the first ~100 ms: they tell the ear the shape of the space).
   *  - 'room' (default): seven scattered reflections in the first ~40 ms, a cluttered box;
   *  - 'corridor': a flutter echo between two parallel hard walls CORRIDOR_WIDTH apart,
   *    a reflection every width/c alternating left/right, dying over ~100 ms, with
   *    the diffuse tail building later (a long, narrow, hard tube);
   *  - 'none': diffuse tail only (open air, a street).
   */
  early?: EarlyReflections;
  seed?: number;
}

export type EarlyReflections = 'room' | 'corridor' | 'none';

/** Width (m) of the corridor whose flutter the 'corridor' early reflections model. */
export const CORRIDOR_WIDTH = 2;
const SPEED_OF_SOUND = 343;
/** Flutter reflections modelled (18 x 5.8 ms: ~105 ms). */
const FLUTTER_TAPS = 18;

/**
 * A synthetic room: two decorrelated channels of exponentially decaying noise
 * (-60 dB at rt60) through a 12 dB/oct low-pass that starts near `brightness`
 * and closes towards a third of it by rt60 (walls and air eat the highs
 * first), a gentle high-pass so it never booms, and discrete early
 * reflections shaped by `early`. The pre-delay is NOT baked in (the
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
    const early = o.early ?? 'room';
    if (early === 'room') {
      // early reflections: 7 taps between 4 and 38 ms, falling off, random sign
      for (let k = 0; k < 7; k++) {
        const t = 0.004 + Math.pow(r(), 0.8) * 0.034;
        const i = Math.floor(t * sr);
        out[i] += (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5) * 3 * Math.exp(decay * t * 2);
      }
    } else if (early === 'corridor') {
      // Flutter: the listener is mid-corridor, so the n-th order reflection has
      // travelled n widths and arrives every width/c (5.8 ms for 2 m), from the
      // left and right walls in turn; each bounce loses a little (hard plaster)
      // and spreads. A little jitter per tap keeps it from ringing as a pure tone.
      const T = CORRIDOR_WIDTH / SPEED_OF_SOUND;
      for (let n = 1; n <= FLUTTER_TAPS; n++) {
        const i = Math.floor(n * T * (1 + (r() * 2 - 1) * 0.015) * sr);
        if (i >= len - 2) break;
        const a = (Math.pow(0.86, n) / (1 + 0.3 * n)) * 24;
        const side = (n + c) % 2 === 0 ? 1 : 0.35; // this channel's wall, or the far one
        const sign = n % 2 === 0 ? 1 : -1;
        out[i] += sign * a * side;
        out[i + 1] += sign * a * side * 0.5;
      }
    }
    // diffuse tail, fading in as the reflections thicken (later in a corridor: the flutter comes first)
    const build = early === 'corridor' ? 0.045 : 0.02;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const onset = t < build ? t / build : 1;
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

/**
 * P.1: "a sound on the stairwell, slow and wet". 6 s: three heavy, uneven steps
 * (0.35, 2.2, 4.3 s), each a low thud with its pitch sinking, a wet smack, then a
 * squelch whose band slides down as the weight comes off; a slow drag swells
 * between them; two drips after. Level: SYNTH_LEVELS.wetStairsRms400.
 */
function synthWetStairs(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 6);
  const out = new Float32Array(len);
  const steps = [0.35, 2.2, 4.3];
  const smack = new Biquad('bandpass', sr, 900, 1.2);
  const sq = new Biquad('bandpass', sr, 1500, 3);
  const drag = new Biquad('lowpass', sr, 320, 0.7);
  const drip = new Resonator(1700, 0.03, sr);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const n = r() * 2 - 1;
    let s = 0;
    let sqAmt = 0;
    let sqF = 1500;
    let since = 10;
    for (let k = 0; k < steps.length; k++) {
      const u = t - steps[k];
      if (u >= 0 && u < since) since = u;
      if (u < -0.01 || u > 1.2) continue;
      const w = 1 - k * 0.12;
      s += Math.sin(ph) * env(u, 0.004, 0.16) * 0.9 * w;
      s += smack.run(n) * env(u - 0.01, 0.002, 0.05) * 2.2 * w;
      sqAmt += env(u - 0.08, 0.06, 0.28) * (0.6 + 0.4 * Math.sin(u * 2 * Math.PI * 23)) * w;
      sqF = 1600 - 1000 * Math.min(1, Math.max(0, u / 0.5));
    }
    const f0 = 58 - 14 * Math.min(1, since / 0.3);
    ph += (2 * Math.PI * f0) / sr;
    if ((i & 63) === 0) sq.set(sqF, 3);
    s += sq.run(n) * sqAmt * 1.6;
    const between = Math.max(0, Math.sin((t / 6) * Math.PI * 3.1)) * (t < 5.4 ? 1 : 0);
    s += drag.run(n) * 0.5 * between;
    s += drip.run((t > 5.2 && t < 5.2005) || (t > 5.7 && t < 5.7005) ? n * 0.4 : 0) * 0.5;
    out[i] = s;
  }
  return levelTo(out, sr, 0.4, SYNTH_LEVELS.wetStairsRms400, 0.7);
}

/**
 * P.1: the mother's scream, off screen (the stand-in until a voice file exists): one
 * held, breaking "Lee-ah!": a breathy sawtooth source at ~560 Hz rising into a break
 * at the end, 6 Hz vibrato widening, through two formants gliding from "ee" (300 /
 * 2300 Hz) to "ah" (800 / 1200 Hz), 1.6 s. Level: SYNTH_LEVELS.screamRms400.
 */
function synthScream(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 1.6);
  const out = new Float32Array(len);
  const f1 = new Biquad('bandpass', sr, 300, 4);
  const f2 = new Biquad('bandpass', sr, 2300, 6);
  const f3 = new Biquad('bandpass', sr, 3000, 8);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const u = Math.min(1, Math.max(0, (t - 0.18) / 0.25));
    const f = 560 + 120 * Math.min(1, t / 0.3) + 90 * Math.max(0, t - 1.1) - 60 * u + (6 + 14 * t) * Math.sin(2 * Math.PI * 6 * t);
    ph += f / sr;
    if (ph >= 1) ph -= 1;
    const src = (2 * ph - 1) * 0.8 + (r() * 2 - 1) * (0.25 + 0.3 * Math.max(0, t - 1.0));
    if ((i & 63) === 0) {
      f1.set(300 + 500 * u, 4);
      f2.set(2300 - 1100 * u, 6);
    }
    const a = Math.min(1, t / 0.05) * (t > 1.25 ? Math.exp(-(t - 1.25) / 0.12) : 1);
    out[i] = (f1.run(src) * 1.0 + f2.run(src) * 0.6 + f3.run(src) * 0.25) * a;
  }
  // a scream is a strained, saturated voice: soft-clip its formant peaks so its crest is a
  // voice's (~9 dB), and cap the peak (it peaked -3.5 dBFS in play, hotter than the sting)
  let m = 0;
  for (let i = 0; i < len; i++) m = Math.max(m, Math.abs(out[i]));
  for (let i = 0; i < len; i++) out[i] = Math.tanh((out[i] / m) * 2.2);
  return levelTo(out, sr, 0.4, SYNTH_LEVELS.screamRms400, SYNTH_LEVELS.screamPeak);
}

/** Seconds of the kids' din loop (amb.1_4.kids) and of the house's clatter loop (amb.1_4.clatter). */
export const KIDS_SEC = 12;
export const CLATTER_SEC = 10;

/**
 * kidsPlay (amb.1_4.kids, 1.4's living room): two children playing on the rug, heard
 * from across a small loud room: bursts of excited sing-song chatter (f0 260-460 Hz,
 * leaping between syllables, child formants over an adult's), the odd squeal and run
 * of breathy laughs, plastic toys knocked together. Deliberately not the placeholder
 * voice (sfx.voice.murmur, f0 ~200 Hz, even phrases): a kid's timbre and rhythm, so the
 * din never reads as someone speaking a line. Band-limited 280 Hz-3.8 kHz; a seamless
 * KIDS_SEC loop (quiet at the seam); its loudest 0.5 s at SYNTH_LEVELS.kidsRms500.
 * Effects bus: it ducks under speech like the rest of the room.
 */
function synthKids(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const N = Math.round(sr * KIDS_SEC);
  const VOWELS: Array<[number, number, number]> = [
    [880, 1300, 2900],
    [340, 2700, 3500],
    [360, 1050, 2700],
    [640, 2200, 3000],
    [700, 1000, 2900],
    [780, 1450, 2850],
  ];
  // kind 0 chatter, 1 a laugh's "ha", 2 a squeal; kid 0 June, 1 Milo
  type Syl = { a: number; b: number; kind: number; kid: number; v: number; amp: number; f0: number; f1: number };
  const syl: Syl[] = [];
  for (let kid = 0; kid < 2; kid++) {
    let t = 0.3 + kid * 0.9 + r() * 0.4;
    const base = kid === 0 ? 400 : 290;
    while (t < KIDS_SEC - 0.7) {
      const roll = r();
      if (roll < 0.62) {
        // a burst of chatter: 3-8 quick syllables, the pitch leaping
        const k = 3 + Math.floor(r() * 6);
        for (let j = 0; j < k && t < KIDS_SEC - 0.5; j++) {
          const d = 0.08 + r() * 0.12;
          const p = base * (0.85 + r() * 0.4);
          syl.push({ a: t, b: t + d, kind: 0, kid, v: Math.floor(r() * VOWELS.length), amp: 0.6 + 0.4 * r(), f0: p, f1: p * (0.88 + r() * 0.3) });
          t += d + 0.015 + r() * 0.04;
        }
      } else if (roll < 0.85) {
        // a laugh: 4-6 breathy "ha"s, falling
        const k = 4 + Math.floor(r() * 3);
        let p = base * 1.25;
        for (let j = 0; j < k && t < KIDS_SEC - 0.5; j++) {
          syl.push({ a: t, b: t + 0.075, kind: 1, kid, v: 0, amp: 0.75 - j * 0.06, f0: p, f1: p * 0.94 });
          p *= 0.95;
          t += 0.125 + r() * 0.02;
        }
      } else {
        // a squeal: one held, rising "eee"
        const d = 0.22 + r() * 0.2;
        syl.push({ a: t, b: t + d, kind: 2, kid, v: 1, amp: 0.7, f0: base * 1.5, f1: base * 2.1 });
        t += d;
      }
      t += 0.35 + r() * 1.3;
    }
  }
  const out = new Float32Array(N);
  const Q = [5, 8, 10];
  for (let kid = 0; kid < 2; kid++) {
    const mine = syl.filter((s) => s.kid === kid);
    const F = [new Biquad('bandpass', sr, 700, Q[0]), new Biquad('bandpass', sr, 1800, Q[1]), new Biquad('bandpass', sr, 3000, Q[2])];
    const cur = [700, 1800, 3000];
    const glottis = new Biquad('lowpass', sr, 1600, 0.7);
    const glide = Math.pow(Math.exp(-1 / (0.02 * sr)), 32);
    const fs = kid === 0 ? 1.06 : 1;
    let ph = 0;
    let si = 0;
    let vow = VOWELS[0];
    for (let i = 0; i < N; i++) {
      const tt = i / sr;
      while (si < mine.length - 1 && tt > mine[si].b + 0.02) si++;
      const s = mine[si];
      let g = 0;
      let breath = 0.3;
      let f0 = 300;
      if (s && tt >= s.a && tt < s.b) {
        const u = (tt - s.a) / (s.b - s.a);
        const at = s.kind === 1 ? 0.01 : 0.02;
        g = s.amp * Math.min(1, (tt - s.a) / at) * (s.b - tt < 0.03 ? (s.b - tt) / 0.03 : 1);
        if (s.kind === 1) g *= Math.exp(-u * 1.6);
        breath = s.kind === 1 ? 0.75 : s.kind === 2 ? 0.15 : 0.32;
        f0 = s.f0 + (s.f1 - s.f0) * u;
        vow = VOWELS[s.v];
      }
      const dt = (f0 * (1 + 0.015 * Math.sin(2 * Math.PI * 5.5 * tt))) / sr;
      ph += dt;
      if (ph >= 1) ph -= 1;
      const src = (glottis.run(2 * ph - 1 - polyBlep(ph, dt)) * (1 - breath) + (r() * 2 - 1) * breath) * g;
      if ((i & 31) === 0) {
        for (let k = 0; k < 3; k++) {
          cur[k] = vow[k] * fs + (cur[k] - vow[k] * fs) * glide;
          F[k].set(cur[k], Q[k]);
        }
      }
      out[i] += (F[0].run(src) + F[1].run(src) * 0.8 + F[2].run(src) * 0.3) * (kid === 0 ? 1 : 0.85);
    }
  }
  // plastic toys: blocks knocked together, a truck's wheels on the boards, in little runs
  const toy = [new Resonator(1850, 0.012, sr), new Resonator(2900, 0.008, sr), new Resonator(640, 0.02, sr)];
  const knocks: Array<[number, number]> = [];
  let tk = 0.8 + r() * 0.6;
  while (tk < KIDS_SEC - 0.4) {
    const k = 1 + Math.floor(r() * 4);
    for (let j = 0; j < k; j++) {
      knocks.push([tk, 0.5 + r() * 0.5]);
      tk += 0.09 + r() * 0.18;
    }
    tk += 0.8 + r() * 2.2;
  }
  let ki = 0;
  for (let i = 0; i < N; i++) {
    let hit = 0;
    if (ki < knocks.length && i / sr >= knocks[ki][0]) hit = knocks[ki++][1];
    out[i] += (toy[0].run(hit * 0.04) * 1.2 + toy[1].run(hit * 0.04) * 0.7 + toy[2].run(hit * 0.04) * 0.5) * 0.9;
  }
  const band = [new Biquad('highpass', sr, 280, 0.7), new Biquad('highpass', sr, 280, 0.7), new Biquad('lowpass', sr, 3800, 0.7), new Biquad('lowpass', sr, 3800, 0.7)];
  for (let i = 0; i < N; i++) {
    let y = out[i];
    for (const f of band) y = f.run(y);
    out[i] = y;
  }
  // a seamless loop: nothing is scheduled in the last 0.4 s; 30 ms ramps at both ends
  const ramp = Math.round(0.03 * sr);
  for (let i = 0; i < ramp; i++) {
    out[i] *= i / ramp;
    out[N - 1 - i] *= i / ramp;
  }
  return levelTo(out, sr, 0.5, SYNTH_LEVELS.kidsRms500);
}

/**
 * houseClatter (amb.1_4.clatter, 1.4's kitchen and table): a family house getting
 * dinner ready, under everything: cutlery set down and clinking (bright inharmonic
 * metal), a plate onto the oilcloth, a chair dragged on the boards, a cupboard door,
 * spaced 0.5-2 s apart at random. A seamless CLATTER_SEC loop; its loudest 0.5 s at
 * SYNTH_LEVELS.clatterRms500.
 */
function synthClatter(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const N = Math.round(sr * CLATTER_SEC);
  const out = new Float32Array(N);
  type Ev = { t: number; kind: number; amp: number; f: number };
  const evs: Ev[] = [];
  let t = 0.4;
  while (t < CLATTER_SEC - 0.8) {
    const roll = r();
    const kind = roll < 0.5 ? 0 : roll < 0.72 ? 1 : roll < 0.88 ? 2 : 3;
    evs.push({ t, kind, amp: 0.5 + 0.5 * r(), f: 0.9 + r() * 0.25 });
    if (kind === 0 && r() < 0.6) evs.push({ t: t + 0.07 + r() * 0.08, kind: 0, amp: 0.4 + 0.3 * r(), f: 0.9 + r() * 0.3 });
    t += 0.5 + r() * 1.5;
  }
  for (const e of evs) {
    const i0 = Math.round(e.t * sr);
    if (e.kind === 0) {
      // cutlery: a fork on a fork, three inharmonic partials ringing ~0.15 s
      const p0 = new Resonator(2350 * e.f, 0.09, sr);
      const p1 = new Resonator(3810 * e.f, 0.06, sr);
      const p2 = new Resonator(5230 * e.f, 0.04, sr);
      const len = Math.round(0.3 * sr);
      for (let i = 0; i < len && i0 + i < N; i++) {
        const x = i < 40 ? (r() * 2 - 1) * (1 - i / 40) : 0;
        out[i0 + i] += (p0.run(x) * 0.6 + p1.run(x) * 0.4 + p2.run(x) * 0.25) * e.amp * 0.05;
      }
    } else if (e.kind === 1) {
      // a plate set down: a dull china knock and a short ring
      const knock = new Resonator(420 * e.f, 0.02, sr);
      const ring = new Resonator(1650 * e.f, 0.07, sr);
      const len = Math.round(0.25 * sr);
      for (let i = 0; i < len && i0 + i < N; i++) {
        const x = i < 60 ? (r() * 2 - 1) * (1 - i / 60) : 0;
        out[i0 + i] += (knock.run(x) * 0.5 + ring.run(x) * 0.22) * e.amp * 0.06;
      }
    } else if (e.kind === 2) {
      // a chair dragged a little on the boards: stick-slip judder through a woody band
      const bp = new Biquad('bandpass', sr, 520 * e.f, 3);
      const body = new Resonator(190, 0.03, sr);
      const len = Math.round((0.22 + r() * 0.18) * sr);
      let jud = 0;
      for (let i = 0; i < len && i0 + i < N; i++) {
        const u = i / len;
        jud += (38 + 20 * u) / sr;
        if (jud >= 1) jud -= 1;
        const x = (r() * 2 - 1) * (jud < 0.3 ? 1 : 0.25) * Math.sin(Math.PI * u);
        out[i0 + i] += (bp.run(x) * 0.5 + body.run(x * 0.02) * 0.4) * e.amp;
      }
    } else {
      // a cupboard door: a soft wooden clap
      const wood = new Resonator(260 * e.f, 0.03, sr);
      const len = Math.round(0.2 * sr);
      for (let i = 0; i < len && i0 + i < N; i++) {
        const x = i < 80 ? (r() * 2 - 1) * (1 - i / 80) : 0;
        out[i0 + i] += wood.run(x) * e.amp * 0.08;
      }
    }
  }
  const hp = new Biquad('highpass', sr, 120, 0.7);
  const lp = new Biquad('lowpass', sr, 7000, 0.7);
  for (let i = 0; i < N; i++) out[i] = lp.run(hp.run(out[i]));
  const ramp = Math.round(0.03 * sr);
  for (let i = 0; i < ramp; i++) {
    out[i] *= i / ramp;
    out[N - 1 - i] *= i / ramp;
  }
  return levelTo(out, sr, 0.5, SYNTH_LEVELS.clatterRms500);
}

/**
 * 1.1's locks (SYNTH_LEVELS.lockRms100). A lock is a few metal impacts, each a short
 * bright transient (band-passed noise, 2-5 kHz) into a cluster of small inharmonic metal
 * modes (1.4-6.3 kHz, 10-40 ms) over a little body (a 260 Hz door-leaf knock, quiet):
 *  - 'bolt': the thumb turn tried against a bolt that holds: the turn's click, then the
 *    bolt knocking in the strike, then the turn springing back (three knocks in 0.25 s);
 *  - 'unlock': turned back: a click, the bolt sliding out of the strike (a 90 ms metal
 *    scrape), the stop.
 */
function synthLock(sr: number, seed: number, kind: 'bolt' | 'unlock'): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * (kind === 'bolt' ? 0.5 : 0.55));
  const out = new Float32Array(len);
  const modes = [new Resonator(1480 + r() * 60, 0.024, sr), new Resonator(2630 + r() * 80, 0.016, sr), new Resonator(3910 + r() * 90, 0.011, sr), new Resonator(6250 + r() * 120, 0.006, sr)];
  const body = new Resonator(260, 0.03, sr);
  const tick = new Biquad('bandpass', sr, 3400, 1.2);
  const scrape = new Biquad('bandpass', sr, 4200, 2.5);
  // [time, level, brightness 0..1]
  const hits: Array<[number, number, number]> =
    kind === 'bolt'
      ? [[0, 0.7, 1], [0.085 + r() * 0.01, 1, 0.6], [0.24 + r() * 0.02, 0.5, 0.9]]
      : [[0, 0.6, 1], [0.21 + r() * 0.02, 0.85, 0.5]];
  const scrapeAt = 0.08;
  let hi = 0;
  let last = -1;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let x = 0;
    if (hi < hits.length && t >= hits[hi][0]) {
      x = hits[hi][1];
      last = hi;
      hi++;
    }
    const nz = r() * 2 - 1;
    let s = 0;
    const b = last >= 0 ? hits[last][2] : 1;
    s += modes[0].run(x * 0.04) * 1.4 + modes[1].run(x * 0.04) * (1.2 * b + 0.4) + modes[2].run(x * 0.04) * 0.9 * b + modes[3].run(x * 0.04) * 0.5 * b;
    s += body.run(x * 0.04) * 0.035; // an undamped 2-pole at 260 Hz has ~20 dB more gain than the modes: a knock under them, not a thud
    if (last >= 0) s += tick.run(nz) * env(t - hits[last][0], 0.0002, 0.0025) * hits[last][1] * 0.9;
    if (kind === 'unlock' && t >= scrapeAt && t < scrapeAt + 0.12) {
      const u = (t - scrapeAt) / 0.12;
      s += scrape.run(nz) * Math.sin(Math.PI * u) * 0.12 * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 90));
    }
    out[i] = s;
  }
  return levelTo(out, sr, 0.1, SYNTH_LEVELS.lockRms100, 10 ** (-8 / 20));
}

/** A door chain shaken in its track: a dozen small link clinks over 0.45 s, thinning out. */
function synthLockChain(sr: number, seed: number): Float32Array<ArrayBuffer> {
  const r = rng(seed);
  const len = Math.ceil(sr * 0.6);
  const out = new Float32Array(len);
  const links = [new Resonator(2900, 0.008, sr), new Resonator(4400, 0.006, sr), new Resonator(5800, 0.005, sr), new Resonator(3550, 0.007, sr)];
  const slide = new Biquad('bandpass', sr, 5000, 1.5);
  const hits: Array<[number, number, number]> = [];
  let t0 = 0;
  for (let k = 0; k < 12; k++) {
    hits.push([t0, (1 - k / 14) * (0.6 + 0.4 * r()), Math.floor(r() * 4)]);
    t0 += 0.018 + r() * 0.05;
  }
  const kick = new Float32Array(4);
  let hi = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const nz = r() * 2 - 1;
    let s = 0;
    kick.fill(0);
    while (hi < hits.length && t >= hits[hi][0]) {
      const [, lv, which] = hits[hi];
      kick[which] += lv * 0.06;
      kick[(which + 1) % 4] += lv * 0.03;
      hi++;
    }
    for (let k = 0; k < 4; k++) s += links[k].run(kick[k]);
    // the knob sliding in its track under the links
    s += slide.run(nz) * 0.05 * env(t, 0.03, 0.18);
    out[i] = s;
  }
  return levelTo(out, sr, 0.1, SYNTH_LEVELS.lockRms100 * 0.8, 10 ** (-12 / 20));
}
