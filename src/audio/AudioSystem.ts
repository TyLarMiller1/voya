import * as THREE from 'three';
import type { AudioVary, Bus, CaptionPriority, Surface } from '../data/schema';
import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import { INHALE_FRACTION } from '../player/PlayerController';
import { createRoomTone, createWadeDrag, makeBodyThump, makeEdgeTick, makeFootstepBank, makeNoiseBuffer, makeReverbIR, rng, scheduleBreath, SURFACES, type EarlyReflections, type FootstepBank, type RoomTone, type WadeDrag } from './placeholderAudio';

export type { EarlyReflections } from './placeholderAudio';

export interface PlayOptions {
  bus?: Bus;
  loop?: boolean;
  volume?: number;
  rate?: number;
  /** World position for 3D panning; omit for 2D. */
  position?: THREE.Vector3;
  /** Distance (m) at which a 3D sound is at full volume. Default 1.5. */
  refDistance?: number;
  /** How fast a 3D sound falls off past refDistance. Default 1. */
  rolloff?: number;
  /** Run through the phone-speaker filter. */
  phone?: boolean;
  /**
   * Heard through a TV or radio set's own small speaker (tvChain): band-limited
   * TV_BAND (~250 Hz-5 kHz), a cabinet resonance and a little saturation, applied
   * to the source before its volume and 3D position (so the saturation follows the
   * recording, never the distance). Dialogue lines with `"delivery": "broadcast"`
   * play through it, placed at the scene's set (DialogueSystem.broadcastSource).
   * Ignored with `phone` (the earpiece is its own chain).
   */
  tv?: boolean;
  /**
   * Heard through a phone's own loudspeaker lying in the room (a speakerphone call:
   * DialogueSystem plays the far end of a `phoneCall.speaker` call this way, and a scene
   * plays what the line carries, e.g. 1.6's footsteps and scuffle): handsetChain
   * (HANDSET_BAND ~420 Hz-4 kHz, the tiny driver's peak, its plastic case's buzz, a
   * hard-ish clip when driven) applied to the source before its volume and 3D position, so
   * the clip follows the signal, never the distance. Ignored with `phone` or `tv`.
   */
  handset?: boolean;
  /** Skip the caption from subtitles.json. */
  noCaption?: boolean;
  /** Fade in over this many seconds. */
  fadeIn?: number;
  /**
   * Reverb send level 0..1 (energy of the tail = send^2 x the dry sound's at
   * wet 1). Default per bus: sfx 0.3, voice 0.1, music 0; phone sounds 0.
   */
  reverb?: number;
  /** Start this many seconds into the buffer (wrapped for loops): random start points keep loops from phasing. */
  offset?: number;
  /**
   * Loops only: keep playing across scene changes (music that bridges two
   * scenes, a bed the next scene takes over). Without it every loop started
   * while a scene is current is faded out (SCENE_LOOP_FADE) when that scene
   * exits, so a trigger's 'sound' action or a scene that forgets to clean up
   * can never leak a loop into the next scene. One-shots always finish.
   */
  persist?: boolean;
  /**
   * A threat that swells near Leah (a suit's static, its crackle): the dry
   * signal passes its own copy of the body soft ceiling (STEP_KNEE_DB /
   * STEP_CEIL_DB), entered at unity, then the speech-duck make-up gain
   * (threatPost), then the effects bus; the gameplay ceiling sums it with
   * Leah's running steps, so the two can never stack into the scares'
   * headroom (round 6: running past the figure peaked -3 dBFS). Level and
   * growth with nearness are unchanged below the knee; the reverb send stays
   * pre-ceiling. Effects bus only (ignored with `phone`).
   */
  threat?: boolean;
  /**
   * A jump scare: goes around the gameplay ceiling (GAMEPLAY_CEIL_DB) straight
   * to the master, so it can land 6 dB and more above anything in play. The
   * output limiter and safety clipper (SAFETY_CEIL_DB) still catch stacked
   * scares. Never ducked by speech. Use for the demo's three scares only.
   */
  scare?: boolean;
  /**
   * Start at this AudioContext time (seconds; default now, a past time = now):
   * sample-accurate scheduling for rhythmic one-shots (a phone's ring pattern),
   * independent of the frame rate. The context's clock stops while the game
   * pauses (audio.pause suspends it), so a scheduled sound holds with it.
   * stop() before the start time silences it.
   */
  at?: number;
  /** End at this AudioContext time with a 15 ms fade (a burst cut to its pattern step); default: plays out. */
  until?: number;
  /**
   * Can be occluded: the voice gets an occlusion low-pass and gain
   * that AudioHandle.setOcclusion(k) glides (k = 1: a wall between it and the
   * listener: OCCLUSION_DB and OCCLUSION_LP_HZ). The scene decides what blocks
   * it (a collision raycast from the listener). 3D sounds (`position`) only.
   */
  occlusion?: boolean;
}

/** Room reverb: tail length, return level, and the shape of the space. */
export interface ReverbParams {
  /** Seconds for the tail to fall 60 dB. */
  rt60: number;
  /** Return level (1 = sends as calibrated; 0 = dry). */
  wet: number;
  /**
   * Early reflections: 'room' (default: scattered reflections, a cluttered box),
   * 'corridor' (a flutter echo between walls 2 m apart: a long hard tube),
   * 'none' (diffuse tail only: outdoors).
   */
  early?: EarlyReflections;
  /** Footsteps' reverb send in this space (as setFootstepReverb); omitted = unchanged. */
  steps?: number;
}

/**
 * Named spaces for setReverb('<name>'). Calibrated on the test room (round 4):
 * footstep wet/dry energy ~-7 dB in 'room', ~-1.5 dB in 'corridor'.
 * Every combination here is built at boot, so switching between them never stalls.
 */
export const REVERB_PRESETS = {
  /** A cluttered concrete interior (the default). */
  room: { rt60: 0.9, wet: 0.85, early: 'room', steps: 0.3 },
  /** A long, narrow, hard corridor (~2 m wide): flutter, longer tail, wet steps. */
  corridor: { rt60: 1.6, wet: 1, early: 'corridor', steps: 0.5 },
  /** A small, soft space (a bedroom, a shop's back room). */
  small: { rt60: 0.6, wet: 0.7, early: 'room', steps: 0.2 },
  /** Outdoors between buildings: no early reflections, a short faint tail. */
  street: { rt60: 0.6, wet: 0.45, early: 'none', steps: 0.12 },
} as const satisfies Record<string, Required<ReverbParams>>;
export type ReverbPreset = keyof typeof REVERB_PRESETS;

/** AudioHandle.stop() options. */
export interface StopOptions {
  /** Fade-out, seconds (default 0: the 15 ms click guard). */
  fade?: number;
  /**
   * Leave the sound's caption up for its time. By default stopping a sound also
   * takes its caption down at once (a skipped cutscene's drone, an answered
   * ring), unless another sound playing with the same caption still holds it.
   */
  keepCaption?: boolean;
}

export interface AudioHandle {
  /** Stop: `stop(0.3)` or `stop({ fade: 0.3 })`. Removes the sound's caption too (StopOptions.keepCaption). */
  stop(fade?: number | StopOptions): void;
  /** Ramp this sound's volume. */
  setVolume(v: number, fadeSec?: number): void;
  /** Move a 3D sound (no-op for 2D sounds). */
  setPosition(p: THREE.Vector3): void;
  /** Ramp the playback rate (pitch and speed), e.g. static whining up as something nears. */
  setRate(rate: number, fadeSec?: number): void;
  /**
   * Occlusion 0 (clear) .. 1 (a wall in between), glided (default ~0.3 s): only for a
   * sound played with `occlusion: true`, else a no-op. Cheap to call every frame
   * (it moves the nodes only when k changes by 0.02 or more).
   */
  setOcclusion(k: number, fadeSec?: number): void;
  /** Duration of one pass at the starting rate. */
  readonly duration: number;
  readonly ended: Promise<void>;
}

const NULL_HANDLE: AudioHandle = { stop() {}, setVolume() {}, setPosition() {}, setRate() {}, setOcclusion() {}, duration: 0, ended: Promise.resolve() };

/** Asset ids that, when present in assets.json with a real file, replace the procedural sounds. */
export const AUDIO_IDS = {
  footstep: (s: Surface) => `sfx.footstep.${s}`,
  breathIn: 'sfx.breath.in',
  breathOut: 'sfx.breath.out',
  roomTone: 'amb.roomtone',
  /** Caption id (subtitles.json) shown when Leah runs out of breath: the stamina cue is audio-only. */
  windedCaption: 'sfx.breath.winded',
  /** Caption id shown when her breathing gets heavy (intensity passes BREATH_HARD_AT). */
  hardBreathCaption: 'sfx.breath.hard',
  /** Leah brushing a soft prop (player:brush): cloth, not a footfall. */
  brush: 'sfx.brush.fabric',
  /** Menu sounds (AudioSystem.ui: their own context, heard over a paused game). */
  uiMove: 'ui.move',
  uiTick: 'ui.tick',
  uiSelect: 'ui.select',
  uiBack: 'ui.back',
  /** In play (voice bus: never ducked): the objective line changed; Leah takes hold of something to examine. */
  uiObjective: 'ui.objective',
  uiInteract: 'ui.interact',
} as const;

/** Menu sound kinds (AudioSystem.ui). */
export type UiSound = 'move' | 'tick' | 'select' | 'back';

/** Numbered variants a real footstep set may add: sfx.footstep.wood, sfx.footstep.wood.2 ... .8 */
const MAX_STEP_VARIANTS = 8;

/**
 * A one-shot's play options with its asset's per-play variation applied (pure):
 * rate 1 +- vary.rate (unless the caller chose a rate), volume +- vary.gain dB.
 * One small object per play (a sound event, never per frame).
 */
export function varyPlay(o: PlayOptions, v: AudioVary, rand: () => number): PlayOptions {
  const rate = o.rate ?? (v.rate ? 1 + (rand() * 2 - 1) * v.rate : undefined);
  const gain = v.gain ? Math.pow(10, ((rand() * 2 - 1) * v.gain) / 20) : 1;
  return { ...o, rate, volume: (o.volume ?? 1) * gain };
}

/** Gain of a full brush against a soft prop (sfx.brush.fabric peaks -20 dBFS: ~-17 dBFS at the output, under a walking step). */
const BRUSH_GAIN = 0.8;
/** Room tone gain at level 1 (~-46 dBFS RMS before the gameplay make-up: felt more than heard). */
const ROOM_TONE_GAIN = 1;
/**
 * Footstep gain of a walking step (intensity 0.62). Every other step is set in
 * dB from it (STEP_LEVELS). Round 8: 0.56 -> 0.42 (-2.5 dB; a concrete walk
 * ~-20 dBFS over 5 ms, peaks ~-14): the run's +6 dB had no room under the
 * -8 dBFS gameplay ceiling, so it came out of the walk (and the room bed).
 * P2 round 3: everything here then gets GAMEPLAY_MAKEUP_DB (+5) after
 * the body clipper: a walk ~-15 dBFS over 5 ms (-26 LUFS), a run ~-10 (-19 LUFS).
 */
const STEP_WALK_GAIN = 0.42;
/**
 * Footstep loudness curve, [intensity, dB vs a walking step], linear in dB
 * between points: the gain each step is PLAYED at. Round 5 widened it for
 * stealth (it was -4.4 / +3.5 dB): crouched (~0.3-0.38) -9 dB here, ~-10 dB
 * measured once the 2 kHz low-pass takes its share; a walk 0 dB; a run
 * (~1.05) +6 dB; landings more. The trailing-foot scuff (0.25, 0.18
 * crouched) and the slowest stick walks fall in between.
 * Measured at the output (round 6, concrete, 5 ms RMS peaks): a run step
 * is ~+3 dB over a walking step, not +6: its crack is the loudest thing
 * Leah makes, so the body soft clipper (STEP_KNEE_DB) rounds its top
 * 3 dB to keep gameplay under -8 dBFS. Raising the run point only clips
 * harder (+3 dB here bought +0.5 dB at 5 ms and lost 2 dB of headroom).
 * Round 7: crouched steps (0.28-0.38) +3 dB (-6 dB at 0.38, ~-7 dB measured
 * with the low-pass): at -9 they sat only ~2 dB over the room bed, felt as
 * nothing; now ~5 dB over the bed and still ~5.5 dB under a walk. The scuff
 * (0.25) and everything from a walk up are unchanged.
 * Round 8, measured at the output over 5 ms vs a concrete walk:
 * crouch -10.3 (was -7.2: too close to a walk for stealth), run +5.8 (was
 * +3.1), settle -13.5, landing +1; with the walk 2.5 dB lower, the body
 * clipper's knee/ceiling up 1.5/1.3 dB and the test room's hum -7.4 dB, a
 * crouched step still sits ~5.4 dB over the room's bed (50 ms RMS vs bed RMS)
 * and nothing in play passes -8.8 dBFS (P2 round 3: -8.8 + the +5 dB make-up,
 * under the -4.5 dBFS gameplay ceiling: a corridor run peaks ~-5.5 dBFS).
 */
const STEP_LEVELS: ReadonlyArray<readonly [number, number]> = [
  [0.1, -26],
  [0.18, -18],
  [0.25, -11],
  [0.28, -10],
  [0.38, -7.5],
  [0.5, -2.5],
  [0.62, 0],
  [1.05, 7.5],
  [1.6, 10],
];
/**
 * Per-step level jitter, +- dB (uniform), by intensity (stepJitterDb). Round 8:
 * +-12 % (~+-1 dB) measured only 0.6-1.3 dB between the loudest and softest of
 * eight steps: mechanical. A walk gets +-1.6 dB; crouched and running steps,
 * which already vary more (their brightness jitter, the run's thump), +-1.0:
 * 2-3 dB across eight steps at 5 ms.
 */
const STEP_JITTER_DB = 1.6;
const STEP_JITTER_MIN_DB = 1.0;

/** Level jitter (+- dB) for a step of intensity I (pure). */
export function stepJitterDb(I: number): number {
  return STEP_JITTER_DB - (STEP_JITTER_DB - STEP_JITTER_MIN_DB) * Math.min(1, Math.abs(I - 0.62) / 0.35);
}
/** Below STEP_CROUCH_BELOW a step is fully muffled to STEP_CROUCH_CORNER Hz; from STEP_WALK_FROM up it opens to the surface's curve. */
const STEP_CROUCH_BELOW = 0.39;
const STEP_WALK_FROM = 0.45;
const STEP_CROUCH_CORNER = 2000;
/**
 * Body thump under running steps: fades in from THUMP_FROM to THUMP_FULL
 * intensity, at THUMP_GAIN x the step. Round 6: 0.3 -> 0.2 (-3.5 dB of
 * 30-150 Hz under a run; still felt, no longer stacking on the crack's peak).
 * THUMP_FROM 0.75 -> 0.45, so a walk (~0.62) carries
 * ~20 % of it under the concrete synth's new heel layer: weight, not a click.
 */
const THUMP_FROM = 0.45;
const THUMP_FULL = 1.05;
const THUMP_GAIN = 0.2;
/**
 * Body peak control (round 6, headroom for the three jump scares): Leah's
 * own dry sounds (footsteps, thump, breath, wading) are summed through one
 * soft clipper (makeStepClipper) before the effects bus: linear below
 * STEP_KNEE_DB, then a tanh shoulder that never passes STEP_CEIL_DB (dBFS
 * at that sum; the limiter's automatic make-up gain brings the output back
 * to about the same level at default volumes). Measured at the output: a
 * walk peaks -10.5..-11 dBFS (unchanged: it sits at the knee), a run's
 * gasps-and-cracks -8.2 dBFS (was -4.0); reverb sends stay pre-clip. The
 * 5 ms loudness of a run step drops ~0.4 dB; only its sample spikes go.
 * Round 6: the footstep reverb sends pass their own copy of the clipper, and
 * threat sounds near Leah (PlayOptions.threat: a suit's static) another
 * (phase 2 round 2: they shared hers until then), so running past a figure in
 * the corridor stays under the gameplay ceiling (was -3 dBFS).
 * Round 8: knee -11.5 -> -10, ceiling -8.5 -> -7.2 (~-8.1 after the effects
 * volume; the gameplay ceiling still has the last word at -8): a run step keeps
 * +5.8 dB over a walk at 5 ms instead of being rounded to +3.
 * These levels are before GAMEPLAY_MAKEUP_DB (+5 dB, P2 round 3), which comes after
 * every body/threat clipper and before the gameplay ceiling (-7.5 / -4.5).
 */
const STEP_KNEE_DB = -10;
const STEP_CEIL_DB = -7.2;
/**
 * Gameplay make-up (P2 round 3, FEEL 1): one gain on the effects bus and its
 * reverb return, after every body/threat clipper and ahead of the gameplay
 * ceiling. Play sat at -38 LUFS (room) / -30 (walk) under a -5.5 LUFS sting:
 * a player who turned up to hear the room got hurt by the scare. Everything in
 * the world (room bed, Leah, threats, the phone, the cutscene's sfx) comes up
 * together, its internal balance and its clippers' shaping untouched; voice,
 * music and the scares are not on it. Measured at the output: room bed
 * ~-33 LUFS, a walk ~-25, a run ~-18 (momentary max ~-15).
 */
export const GAMEPLAY_MAKEUP_DB = 5;
/**
 * Gameplay ceiling (round 6; P2 round 3 moved it up with the make-up): the
 * effects bus and the reverb return are summed through one more soft clipper
 * (same curve) after the make-up and before the master, so no gameplay moment
 * (a run down the corridor, past a suited figure) peaks above about
 * -4.5 dBFS. The scares sit 6 LU and more above play in loudness (momentary
 * max ~-9 LUFS against ~-15 for a run). Voice and music never pass it;
 * PlayOptions.scare bypasses it (the -3 dBFS limiter still guards the output).
 * A walk's peaks just touch the knee; a run's cracks are rounded by ~1.5 dB.
 */
const GAMEPLAY_KNEE_DB = -7.5;
const GAMEPLAY_CEIL_DB = -4.5;
/**
 * Output safety ceiling (round 7): the last node before the speakers, after
 * the compressor. The DynamicsCompressor alone is no brickwall: its 2 ms
 * attack lets transients through and Chrome adds ~1 dB of automatic make-up,
 * so a scare at volume 1 peaked -3 dBFS and stacked scares at volume 4 put
 * hundreds of samples at full scale. This soft clipper (same tanh shoulder as
 * the others) is transparent below SAFETY_KNEE_DB and can never output more
 * than SAFETY_CEIL_DB, with no oversampling (an oversampler's filters ring
 * past the curve's ceiling). Play never reaches it (P2 round 3: the gameplay
 * ceiling stops at -4.5 dBFS, the knee is there): inaudible in normal play; a
 * single scare at default volume (~-3 dBFS) loses ~0.1 dB of its top.
 */
export const SAFETY_KNEE_DB = -4.5;
export const SAFETY_CEIL_DB = -1;
/** Input range of the safety clipper's curve (linear): +12 dBFS; anything hotter lands on the ceiling. */
const SAFETY_RANGE = 4;
/**
 * Speech ducking (round 7): while a spoken line is up on either dialogue
 * channel (duck(owner, true)), the whole effects bus (Leah's own sounds
 * included; threats only THREAT_DUCK_DB) and its reverb sends sit VOICE_DUCK_DB lower; music,
 * voice and scares are untouched. Exponential approach on the audio clock
 * (time constants DUCK_ATTACK / 3 and DUCK_RELEASE / 3: ~95 % there in the
 * named time, no corner to pump on), which the pause suspends, so a paused
 * duck holds where it is. Two lines back to back never release in between.
 */
export const VOICE_DUCK_DB = -7;
export const DUCK_ATTACK = 0.08;
export const DUCK_RELEASE = 0.4;
/**
 * Round 8: threat voices (PlayOptions.threat: a suit's static) duck
 * only this much under speech, not VOICE_DUCK_DB, so a figure stays present
 * while someone talks. Done by a make-up gain AFTER the threats' soft clipper
 * (threatPost; threatWet on their reverb sends) that glides with the duck on
 * the same clock and time constants: the net threat level moves smoothly and
 * monotonically to THREAT_DUCK_DB. Round 2 of phase 2: the make-up used to sit
 * before a clipper shared with Leah's body sounds, so speech pushed close
 * static 3.5 dB further into it (0.9 m: -11.3 dBFS normal, -7.8 ducked).
 */
export const THREAT_DUCK_DB = -3.5;
const THREAT_DUCK_MAKEUP = 10 ** ((THREAT_DUCK_DB - VOICE_DUCK_DB) / 20);
/**
 * Round 8: while a threat is near (setThreatDistance), Leah's own
 * steps (and wading) lose a little of 2-6 kHz, where the suits' static lives,
 * so her footfalls and their room tails stop masking its rise: a broad
 * peaking dip of STEP_DIP_DB at STEP_DIP_HZ, 0 dB at STEP_DIP_FAR m and
 * beyond, full from STEP_DIP_FULL m in (smoothstep between), glided over
 * ~0.3 s. Threats, breath and everything else are untouched.
 */
export const STEP_DIP_DB = -6; // P2 round 2: -5 -> -6, full from 8 m (was 7), gone past 11 m (was 10)
export const STEP_DIP_HZ = 3600;
const STEP_DIP_Q = 0.8;
/**
 * P2 round 2: between her walking steps it is the steps' corridor tail, not
 * the room bed, that buried the static from 9 to 5.5 m. The send's twin of the dip is
 * this many times deeper and broader (Q STEP_DIP_WET_Q: ~1.5-8 kHz), so the tail
 * gives way while the dry footfall keeps its character.
 */
export const STEP_DIP_WET_SCALE = 2;
const STEP_DIP_WET_Q = 0.45;
export const STEP_DIP_FAR = 11;
export const STEP_DIP_FULL = 8;

/** Step dip (dB, <= 0) for the nearest threat at `d` m (pure; unit-tested). */
export function stepDipDb(d: number): number {
  if (!(d < STEP_DIP_FAR)) return 0;
  return STEP_DIP_DB * smoothstep(STEP_DIP_FAR, STEP_DIP_FULL, d);
}
/** Edge tick (kerb, steel nosing) gain. */
const STEP_EDGE_GAIN = 0.485;
/**
 * Breath gain at intensity 1, before the effects volume. (0.75 -> 0.95 in
 * round 3; -> 1.75 in round 4 with the darker, voiced synth; -> 1.2 in round 5:
 * gasps peak ~-12 dBFS, under her running steps.)
 */
const BREATH_GAIN = 1.2;
/**
 * Per-surface footstep low-pass (the shoe and the floor decide how bright a
 * step is): corner = base + span * intensity^pow (max 12 kHz), jittered +-15 %.
 * Concrete is the bright, hard one: walking (intensity ~0.6) opens to ~7 kHz,
 * a crouched roll ~4 kHz, a run fully open; wood and water keep the round-3 curve.
 */
const STEP_BRIGHT: Record<Surface, { base: number; span: number; pow: number }> = {
  concrete: { base: 1800, span: 12000, pow: 1.5 },
  wood: { base: 1400, span: 6500, pow: 2 },
  water: { base: 1400, span: 6500, pow: 2 },
  tile: { base: 2600, span: 12000, pow: 1.5 }, // glaze: the brightest floor
};
/** Sample rate assets decode at before the real context exists (most devices run at 48 kHz). */
const DECODE_RATE = 48000;
/** Fade-in, seconds, for loops a scene started before the context existed. */
const PENDING_FADE_IN = 0.6;
const BUSES: readonly Bus[] = ['music', 'voice', 'sfx'];
/** Seconds over which a scene's loops fade when it exits (unless played with `persist`). */
const SCENE_LOOP_FADE = 0.25;
/** Breath intensity at which "[Leah breathes hard]" is captioned (re-armed below BREATH_HARD_REARM). */
const BREATH_HARD_AT = 0.65;
const BREATH_HARD_REARM = 0.45;
/**
 * Her body's captions ("[Leah gasps for breath]", "[Leah breathes hard]") stand aside for words
 * (FEEL p4r5 #5: three in 15 s piled onto Peter's call): none while a line or a call is up on
 * either dialogue channel, and at most one every BODY_CAPTION_GAP s (audio clock: holds while paused).
 */
export const BODY_CAPTION_GAP = 30;
/** Default room: a mid-sized concrete interior. */
export const DEFAULT_REVERB: Readonly<ReverbParams> = { rt60: 0.9, wet: 1, early: 'room' };
/**
 * Rooms generated up front (the default at once, the rest one per macrotask
 * after boot), so setReverb() to any of these, or to any preset, never stalls a frame.
 */
const PREBUILT_ROOMS: ReadonlyArray<readonly [number, EarlyReflections]> = [
  [0.6, 'room'],
  [1.6, 'room'],
  ...Object.values(REVERB_PRESETS).map((p) => [p.rt60, p.early] as const),
];
/** Reverb pre-delay, seconds (the gap before the first reflection). */
const REVERB_PREDELAY = 0.012;
/** Default reverb sends per bus (play() option `reverb` overrides). */
const BUS_SEND: Record<Bus, number> = { sfx: 0.3, voice: 0.1, music: 0 };
/**
 * A scare's reverb send: a sixth of the effects bus's. The room's return goes
 * through the gameplay make-up and ceiling, and at 0.3 it put ~4.5 dB on the sting's
 * peaks (into the safety knee): the hit stays dry and close, its tail still rings in the room.
 */
export const SCARE_SEND = 0.05;
/**
 * Footsteps' reverb send by default; scenes raise it in big hard rooms
 * (setFootstepReverb, or a preset's `steps`). 0.18 -> 0.3 in round 4: the
 * room's answer to a step was 11 dB down, felt by nobody.
 */
const STEP_SEND = REVERB_PRESETS.room.steps;
/** Breath is "inside the head": only a whisper of the room. */
const BREATH_SEND = 0.05;
/**
 * Wading drag: speed through water (m/s) at which the drag is at full level (a
 * wading walk is ~1 m/s). 1.6 -> 2.4, so a wading run
 * no longer sits at full level.
 */
const WADE_SPEED_FULL = 2.4;
/**
 * Water steps' level (dB, on top of STEP_LEVELS) at a walk and from a run up
 * (linear in between). The splash synth is dense
 * (soft-clipped, ~12 dB more energy than a concrete step at the same peak):
 * a water walk measured -15 LUFS against -25 on concrete and a water run
 * -6 LUFS momentary, level with the jump scare. Now a water walk sits ~+2.5 LU
 * over a concrete walk (splashing is louder: stealth) and a run stays well under
 * the scare's 6 LU margin.
 */
export const WATER_STEP_DB = { walk: -7.5, run: -12 } as const;
/** Water step level (linear, pure) for a step of intensity I. */
export function waterStepGain(I: number): number {
  const k = smoothstep(0.62, 1.05, I);
  return 10 ** ((WATER_STEP_DB.walk + (WATER_STEP_DB.run - WATER_STEP_DB.walk) * k) / 20);
}
/**
 * A jump scare (PlayOptions.scare) pulls every threat
 * voice (threatIn's path: dry and reverb) down SCARE_DUCK_DB within ~30 ms,
 * holds it SCARE_DUCK_HOLD s and lets it back over ~SCARE_DUCK_RELEASE s, so
 * the sting stands clear of the static it usually fires over (an eater
 * lunging close: the static at 1 m is the loudest thing in play).
 */
export const SCARE_DUCK_DB = -8;
export const SCARE_DUCK_HOLD = 1.5;
export const SCARE_DUCK_RELEASE = 1;
/**
 * Under a jump scare the gameplay mix (after its ceiling: the slam on the glass, her gasp and
 * stumble, the room) also dips SCARE_GAMEPLAY_DUCK_DB for the sting's hit (SCARE_GAMEPLAY_HOLD s,
 * back over ~SCARE_GAMEPLAY_RELEASE s): the sting goes around the gameplay ceiling, so a hit on
 * the gameplay side summed with it reached the safety clipper (1.7's window slam peaked -1.6 dBFS:
 * FEEL p4r3 #6).
 */
export const SCARE_GAMEPLAY_DUCK_DB = -9;
export const SCARE_GAMEPLAY_HOLD = 0.5;
export const SCARE_GAMEPLAY_RELEASE = 0.6;
/**
 * Occlusion of a sound played with PlayOptions.occlusion
 * (AudioHandle.setOcclusion(k)): fully blocked (k = 1) it is OCCLUSION_DB lower and
 * low-passed to OCCLUSION_LP_HZ, glided over ~0.3 s. Unreal: Sound Attenuation >
 * Occlusion (Low Pass Filter Frequency 1500, Volume Attenuation 0.5, Interpolation 0.3 s).
 */
export const OCCLUSION_DB = -6;
export const OCCLUSION_LP_HZ = 1500;
const OCCLUSION_GLIDE = 0.3;
/**
 * The title card is not silent. The backdrop scene's
 * own beds and the room tone play under it at TITLE_BED_DB (the gameplay
 * make-up is lowered by that much while the state is 'menu'), fading in once
 * the first accepted press on the photosensitivity notice (a gesture) has
 * started audio; play takes them back to full over 0.6 s.
 */
export const TITLE_BED_DB = -6;
/** Wet soles: seconds after leaving water that steps still carry a little water. */
const WET_SOLES_SEC = 6;
/** Level of the water layer under dry steps, relative to a water step of the same intensity (0.2 of the old, 7.5 dB hotter water step -> 0.35 of the new). */
const WET_SOLES_GAIN = 0.35;
/** The long "you can run again" exhale when Leah stops being winded. */
const RECOVERY_BREATH = { duration: 1.3, intensity: 0.45 };

interface ReverbRoom {
  conv: ConvolverNode;
  gain: GainNode;
  /** reverbIn feeds it (only while active or fading out). */
  connected: boolean;
  /** Audio time after which a faded-out room is unhooked. */
  idleAt: number;
}

/** Tail length rounded to 50 ms (rooms are built per rounded length and early-reflection shape). */
const roundRt60 = (rt60: number): number => Math.round(Math.min(4, Math.max(0.1, rt60)) * 20) / 20;
const roomKey = (rt60: number, early: EarlyReflections): string => `${roundRt60(rt60)}|${early}`;
const EARLY_KINDS: ReadonlySet<string> = new Set<EarlyReflections>(['room', 'corridor', 'none']);

/** A loop asked for before the AudioContext existed (see playPending). */
interface PendingVoice {
  buf: AudioBuffer;
  bus: Bus;
  o: PlayOptions;
  volume: number;
  rate: number;
  position: THREE.Vector3 | null;
  stopped: boolean;
  sceneLoop: boolean;
  /** Occlusion asked for meanwhile (setOcclusion), applied at once when it goes live. */
  occlusion: number;
  /** The real voice once the context exists. */
  live: AudioHandle | null;
  resolve: () => void;
  stop?: () => void;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Soft-clip transfer for footsteps (pure; unit-tested): identity up to the
 * knee, then a tanh shoulder approaching the ceiling (linear amplitudes).
 */
export function stepClip(x: number, knee = 10 ** (STEP_KNEE_DB / 20), ceil = 10 ** (STEP_CEIL_DB / 20)): number {
  const a = Math.abs(x);
  if (a <= knee) return x;
  const span = ceil - knee;
  return Math.sign(x) * (knee + span * Math.tanh((a - knee) / span));
}

/**
 * The output safety clipper's WaveShaper curve (pure; unit-tested): input
 * -SAFETY_RANGE..SAFETY_RANGE spread over the curve, so the node takes a gain
 * of 1 / SAFETY_RANGE ahead of it and SAFETY_RANGE after (makeSafetyClipper).
 * Every point, and so every value interpolated between points, is at or
 * under the ceiling once scaled back; inputs past the range land on the ends.
 */
export function makeSafetyCurve(n = 8192, kneeDb = SAFETY_KNEE_DB, ceilDb = SAFETY_CEIL_DB): Float32Array<ArrayBuffer> {
  const knee = 10 ** (kneeDb / 20);
  const ceil = 10 ** (ceilDb / 20);
  const cap = Math.fround((ceil / SAFETY_RANGE) * (1 - 1e-6));
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = ((i / (n - 1)) * 2 - 1) * SAFETY_RANGE;
    const y = stepClip(u, knee, ceil) / SAFETY_RANGE;
    // Float32 rounding must never lift a point past the ceiling
    curve[i] = Math.abs(y) > cap ? Math.sign(y) * cap : y;
  }
  return curve;
}

/** The safety clipper as nodes (in -> 1/RANGE -> curve -> RANGE -> out), no oversampling. */
function makeSafetyClipper(c: BaseAudioContext): { input: AudioNode; output: AudioNode } {
  const pre = c.createGain();
  pre.gain.value = 1 / SAFETY_RANGE;
  const ws = c.createWaveShaper();
  ws.curve = makeSafetyCurve();
  ws.oversample = 'none';
  const post = c.createGain();
  post.gain.value = SAFETY_RANGE;
  pre.connect(ws).connect(post);
  return { input: pre, output: post };
}

/**
 * The clipper as nodes: a WaveShaper only reads -1..1, so the signal is
 * halved in, shaped, and doubled out (footstep sums reach ~+1 at the bus on
 * a landing). 4x oversampled: the shoulder adds no audible aliasing.
 */
function makeStepClipper(c: BaseAudioContext, kneeDb = STEP_KNEE_DB, ceilDb = STEP_CEIL_DB): { input: AudioNode; output: AudioNode } {
  const knee = 10 ** (kneeDb / 20);
  const ceil = 10 ** (ceilDb / 20);
  const IN = 0.5;
  const n = 4096;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1)) * 2 - 1;
    curve[i] = stepClip(u / IN, knee, ceil) * IN;
  }
  const pre = c.createGain();
  pre.gain.value = IN;
  const ws = c.createWaveShaper();
  ws.curve = curve;
  ws.oversample = '4x';
  const post = c.createGain();
  post.gain.value = 1 / IN;
  pre.connect(ws).connect(post);
  return { input: pre, output: post };
}

/** Linear gain of a footstep of intensity I relative to a walking step (STEP_LEVELS, linear in dB, clamped at the ends). */
export function stepLevel(I: number): number {
  const L = STEP_LEVELS;
  let db: number;
  if (I <= L[0][0]) db = L[0][1];
  else if (I >= L[L.length - 1][0]) db = L[L.length - 1][1];
  else {
    let i = 1;
    while (L[i][0] < I) i++;
    const [x0, y0] = L[i - 1];
    const [x1, y1] = L[i];
    db = y0 + ((y1 - y0) * (I - x0)) / (x1 - x0);
  }
  return Math.pow(10, db / 20);
}

interface Voice {
  bus: Bus;
  src: AudioBufferSourceNode;
  send: GainNode | null;
  gain: GainNode;
  panner: PannerNode | null;
  air: BiquadFilterNode | null;
  stopped: boolean;
  /** A loop started without `persist`: faded out when the scene exits. */
  sceneLoop: boolean;
}

/**
 * WebAudio graph:
 *
 *   source -> (TV set or handset chain) -> (air lowpass -> HRTF panner) -> (phone chain) -> voice gain
 *          -> bus fade (ducks, stopBus) -> bus volume (settings) -> master
 *          -> stereo | mono downmix (setMono) -> pause -> limiter (compressor)
 *          -> safety clipper (SAFETY_CEIL_DB, the brickwall) -> out
 *   effects bus: bus fade -> speech duck (duck(), VOICE_DUCK_DB) -> bus volume
 *   Leah's dry body sounds (steps, thump, breath, wading) -> body soft clipper
 *          (STEP_KNEE_DB / STEP_CEIL_DB) -> effects bus fade; steps and wading
 *          enter through the threat dip (stepDip, setThreatDistance)
 *   threat voices (PlayOptions.threat) -> threatIn (unity) -> their own copy of
 *          that clipper -> duck make-up (threatPost) -> effects bus fade
 *   effects bus volume + wet return -> gameplay make-up (GAMEPLAY_MAKEUP_DB)
 *          -> gameplay ceiling (GAMEPLAY_CEIL_DB) -> master;
 *          a PlayOptions.scare voice goes around it to the master
 *   voice gain -> send -> wet fade -> wet volume (mirror the bus's, per bus)
 *          -> 12 ms pre-delay -> convolver A|B (crossfaded by setReverb) -> wet return
 *
 * Fades and ducks are scheduled on the audio clock (no setTimeout, no node
 * swapping), and settings volumes live on their own gain so a duck never
 * fights the volume slider. 3D sounds lose their highs with distance ("air"),
 * which makes far things feel far through fog.
 *
 * Procedural layers owned here, all on the effects bus:
 *  - footsteps: a bank of synthesised variants per surface (or real files),
 *    never the same variant twice in a row, per-step pitch/level/brightness
 *    jitter, slight left/right foot asymmetry; loudness in dB by intensity
 *    (crouched ~-10 dB with a ~2 kHz low-pass, running ~+6 dB with a low body
 *    thump under it, water louder than concrete), a double footfall on landing;
 *  - breathing: inhale/exhale synthesised in time with PlayerController.breath,
 *    louder and faster as stamina falls; silent when calm;
 *  - wading: a looping drag bed under water steps, following speed and stride;
 *  - room tone: a barely-there bed, cut with setRoomTone(0) for real silence.
 *
 * Spaces: setReverb('room' | 'corridor' | 'small' | 'street') or
 * setReverb({ rt60, wet, early?, steps? }); every preset is prebuilt.
 * Scene hygiene: loops started without `persist` fade out on scene:exit, and
 * every bus fade (fadeBus) comes back to 1 there.
 *
 * The AudioContext is made on the first unlock() (a user gesture), never at
 * boot: no autoplay warning. If an unlock() leaves it not running (a pad-only
 * start: a gamepad poll is not a gesture), the next pointerdown / keydown /
 * touchstart anywhere resumes it (one listener, removed once it runs). Until then scenes may call anything here: loops
 * wait as pending voices, reverb, bus fades, room tone and mono are remembered.
 *
 * Pause is owned by Game (menu, hidden tab, lost context all go through
 * pause()/resume()); this class does not watch the tab itself.
 */
export class AudioSystem implements System {
  /**
   * The AudioContext, created on the first unlock() (a user gesture: browsers
   * warn about, and refuse to start, a context made before one). null until
   * then: play() keeps loops as pending voices and starts them when the context
   * arrives; one-shots asked for before it are dropped (they would be late).
   * Assets decode on an OfflineAudioContext meanwhile (buffers work in any context).
   */
  get ctx(): AudioContext | null {
    return this.ac;
  }
  private ac: AudioContext | null = null;
  /** The live context; only for code that runs once the graph exists. */
  private get c(): AudioContext {
    return this.ac!;
  }
  private master!: GainNode;
  /** master -> (stereo | mono downmix) -> pauseGain: setMono() crossfades between them. */
  private stereoTap!: GainNode;
  private monoTap!: GainNode;
  private monoOn = false;
  /** Between master and limiter: pause() fades it out before suspending the context (click-free). */
  private pauseGain!: GainNode;
  private pausedByGame = false;
  private pauseToken = 0;
  private limiter!: DynamicsCompressorNode;
  /** The last node before the destination: the safety clipper's output (SAFETY_CEIL_DB). */
  private outputNode!: AudioNode;
  /** Speech duck on the effects bus (dry and reverb send): owners holding it (duck()). */
  private duckOwners = new Set<string>();
  private duckDry!: GainNode;
  private duckWet!: GainNode;
  private busVol!: Record<Bus, GainNode>;
  private busFade!: Record<Bus, GainNode>;
  /** fadeBus() levels, kept so they apply to a context created later (and restored on scene exit). */
  private busLevel: Record<Bus, number> = { music: 1, voice: 1, sfx: 1 };
  /** Reverb sends land here, per bus: copies of busFade/busVol, automated in step with them. */
  private wetFade!: Record<Bus, GainNode>;
  private wetVol!: Record<Bus, GainNode>;
  private reverbIn!: DelayNode;
  /**
   * One convolver per tail length, keyed by rt60 rounded to 50 ms, its IR set
   * once (setting a ConvolverNode's buffer costs ~15 ms of main thread, so a
   * room change never does it: it crossfades between ready rooms).
   */
  private rooms = new Map<string, ReverbRoom>();
  /** The same rooms as an array, for update()'s per-frame sweep (no Map iterator per frame). */
  private roomList: ReverbRoom[] = [];
  private activeRoom!: ReverbRoom;
  private reverbReturn!: GainNode;
  private reverbNow: ReverbParams = { ...DEFAULT_REVERB };
  private stepSend!: GainNode;
  /** The gameplay make-up (GAMEPLAY_MAKEUP_DB) into the gameplay ceiling (effects bus + reverb return); scares go around it. */
  private gameplayIn!: GainNode;
  /** Scares (PlayOptions.scare): the effects volume setting, straight to the master. */
  private scareVol!: GainNode;
  /** Footstep / wading reverb sends in: through their own copy of the body soft ceiling, then stepSend. */
  private stepWet!: GainNode;
  /** Leah's dry body sounds (steps, thump, breath, wading), into the peak soft clipper (makeStepClipper). */
  private bodyDry!: GainNode;
  /**
   * Threat voices in (unity) -> their own soft clipper (makeStepClipper) -> threatPost -> effects bus.
   * threatPost and threatWet (their reverb sends -> wetFade.sfx) are the make-up gains that hold
   * them at THREAT_DUCK_DB under speech; threatPost sits after the clipper, so speech never pushes
   * a close figure's static into it (the gameplay ceiling still sums them with Leah's sounds).
   */
  private threatIn!: GainNode;
  private threatPost!: GainNode;
  private threatWet!: GainNode;
  /** The scare duck on the threats (SCARE_DUCK_DB), after threatPost / threatWet. */
  private threatScare!: GainNode;
  /** The gameplay mix's dip under a jump scare's hit (SCARE_GAMEPLAY_DUCK_DB), after its ceiling. */
  private gameplayScare!: GainNode;
  private threatScareWet!: GainNode;
  /** Every threat's static, dry and wet, cut to silence (setStaticCut: the scare library's static cut-out). */
  private threatCut!: GainNode;
  private threatCutWet!: GainNode;
  private staticCutLevel = 1;
  /** Every other effects-bus sound (beds, foley; not Leah's body, threats or scares), dry and wet: setBedCut. */
  private sfxBed!: GainNode;
  private sfxBedWet!: GainNode;
  /** The room's tail, cut with the bed (setBedCut): the cut-out's dead air has no reverb left hanging in it. */
  private reverbCut!: GainNode;
  private bedCutLevel = 1;
  /** Menu sounds' own context (made in a gesture): not suspended with the game's, so a paused game's menus still click. */
  private uiCtx: AudioContext | null = null;
  private uiOut: GainNode | null = null;
  /** The title card is up (state 'menu'): the world plays at TITLE_BED_DB. */
  private titleQuiet = false;
  /** Menu sounds playing on uiCtx now (it is suspended when none is). */
  private uiActive = 0;
  /** False from scene:enter until the first update in play: an objective set while the scene enters gets no cue. */
  private sceneSettled = false;
  /** Steps and wading in: the threat dip (STEP_DIP_DB) ahead of bodyDry, and its twin ahead of the steps' reverb send. */
  private stepDip!: BiquadFilterNode;
  private stepDipWet!: BiquadFilterNode;
  /** Nearest threat per owner (setThreatDistance), and the dip last applied. */
  private threatDist = new Map<string, number>();
  private stepDipNow = 0;
  /** Captions held by sounds still playing, by text (stop() takes a caption down only when no other holder plays on). */
  private capHolds = new Map<string, Set<object>>();
  private stepSendLevel: number = STEP_SEND;
  private wade: WadeDrag | null = null;
  private wadeLevel = 0;
  private voices = new Set<Voice>();
  private positional: Voice[] = [];
  /** Loops asked for before the context exists (ensureContext starts them). */
  private pending = new Set<PendingVoice>();
  private ctx_!: GameContext;
  private captionedThisScene = new Set<string>();
  /** Captions with a `cooldown` (subtitles.json): the game time each was last shown (cleared per scene). */
  private captionLast = new Map<string, number>();
  /** Game time for caption cooldowns: advances in update() while the game is not paused. */
  private captionClock = 0;

  // procedural layers
  private steps!: FootstepBank;
  /** Low body thumps layered under running steps and landings. */
  private thumps!: AudioBuffer[];
  private lastThump = -1;
  private lastVariant: Record<Surface, number> = { concrete: -1, wood: -1, water: -1, tile: -1 };
  private breathNoise!: AudioBuffer;
  private breathOut!: GainNode;
  private breathIn!: WaveShaperNode;
  private lastBreathPhase = 0;
  private wasWinded = false;
  private hardBreathArmed = true;
  /** Audio-clock time of her body's last caption (-1: none yet). */
  private bodyCaptionAt = -1;
  /** No regular breaths before this audio time (the recovery exhale is playing). */
  private breathHoldUntil = 0;
  private room: RoomTone | null = null;
  private roomAsset: AudioHandle | null = null;
  private roomLevel = 1;
  private rand = rng(0x5eed);
  private edgeTick!: AudioBuffer;
  /** Surface of the previous footstep (for edge ticks). */
  private prevSurface: Surface = 'concrete';
  /** Audio-clock time of the last step in water (wet soles). */
  private lastWaterStep = -Infinity;

  /**
   * Create the AudioContext and the whole graph (once). Called by unlock(),
   * i.e. inside a user gesture, or when play starts without one (?autostart).
   * Returns null where WebAudio is missing.
   */
  private ensureContext(): AudioContext | null {
    if (this.ac) return this.ac;
    if (typeof AudioContext === 'undefined') return null;
    try {
      this.ac = new AudioContext({ latencyHint: 'interactive' });
    } catch (e) {
      console.warn('[audio] no AudioContext:', e);
      return null;
    }
    // a context that starts running (now or after a gesture) needs no gesture listener any more
    this.ac.onstatechange = () => {
      if (this.ac?.state === 'running') this.disarmGestureUnlock();
    };
    this.buildGraph();
    if (this.ctx_) {
      // later decodes at the device rate (earlier ones play fine, resampled)
      this.ctx_.assets.setAudioContext(this.c);
      this.applyVolumes(true);
    }
    for (const b of BUSES) {
      this.busFade[b].gain.value = this.busLevel[b];
      this.wetFade[b].gain.value = this.busLevel[b];
    }
    this.applyMono(0);
    if (this.roomLevel > 0) this.setRoomTone(this.roomLevel, 1);
    // loops a scene started before the context: in now, with a short fade
    for (const pv of this.pending) {
      if (pv.stopped) continue;
      const live = this.playBuffer(pv.buf, pv.bus, true, { ...pv.o, volume: pv.volume, rate: pv.rate, position: pv.position ?? undefined, fadeIn: PENDING_FADE_IN });
      pv.live = live;
      if (pv.occlusion > 0) live.setOcclusion(pv.occlusion, 0);
      void live.ended.then(pv.resolve);
    }
    this.pending.clear();
    return this.ac;
  }

  private buildGraph(): void {
    const c = this.c;
    // Safety limiter: stacked scares or a hot asset can never clip the output. The compressor
    // holds the level; the safety clipper after it is the brickwall (SAFETY_CEIL_DB).
    this.limiter = c.createDynamicsCompressor();
    this.limiter.threshold.value = -3;
    this.limiter.knee.value = 3;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.2;
    const safety = makeSafetyClipper(c);
    this.limiter.connect(safety.input);
    this.outputNode = safety.output;
    this.outputNode.connect(c.destination);
    this.pauseGain = c.createGain();
    this.pauseGain.connect(this.limiter);
    this.master = c.createGain();
    // mono option: a gain forced to one channel downmixes (L+R)/2; the destination plays it in both ears
    this.stereoTap = c.createGain();
    this.monoTap = c.createGain();
    this.monoTap.channelCount = 1;
    this.monoTap.channelCountMode = 'explicit';
    this.monoTap.channelInterpretation = 'speakers';
    this.monoTap.gain.value = 0;
    this.master.connect(this.stereoTap).connect(this.pauseGain);
    this.master.connect(this.monoTap).connect(this.pauseGain);
    const mk = () => c.createGain();
    this.busVol = { music: mk(), voice: mk(), sfx: mk() };
    this.busFade = { music: mk(), voice: mk(), sfx: mk() };
    this.wetFade = { music: mk(), voice: mk(), sfx: mk() };
    this.wetVol = { music: mk(), voice: mk(), sfx: mk() };
    // reverb: one shared room. Pre-delay, then two convolvers so a change of room crossfades.
    this.reverbIn = c.createDelay(0.1);
    this.reverbIn.delayTime.value = REVERB_PREDELAY;
    this.reverbReturn = mk();
    this.reverbReturn.gain.value = this.reverbNow.wet;
    this.reverbCut = mk();
    this.reverbCut.gain.value = this.bedCutLevel;
    this.reverbCut.connect(this.reverbReturn);
    // effects + reverb return -> gameplay ceiling -> master (voice and music go straight to the master)
    const ceiling = makeStepClipper(c, GAMEPLAY_KNEE_DB, GAMEPLAY_CEIL_DB);
    this.gameplayScare = mk();
    ceiling.output.connect(this.gameplayScare);
    this.gameplayScare.connect(this.master);
    this.gameplayIn = mk();
    this.gameplayIn.gain.value = this.gameplayLevel();
    this.gameplayIn.connect(ceiling.input);
    this.scareVol = mk();
    this.scareVol.connect(this.master);
    this.reverbReturn.connect(this.gameplayIn);
    // the space set so far (the default, unless a scene chose one before the context existed)
    this.activeRoom = this.roomFor(this.reverbNow.rt60, this.reverbNow.early ?? 'room');
    this.activeRoom.gain.gain.value = 1;
    this.reverbIn.connect(this.activeRoom.conv);
    this.activeRoom.connected = true;
    // the other prebuilt rooms, one per macrotask (no long task)
    const later = PREBUILT_ROOMS.filter(([r, e]) => !this.rooms.has(roomKey(r, e)));
    const next = (): void => {
      const r = later.shift();
      if (r === undefined) return;
      this.roomFor(r[0], r[1]);
      setTimeout(next, 0);
    };
    setTimeout(next, 0);
    // the effects bus (dry and its reverb sends) passes the speech duck between fade and volume
    const duckLevel = this.duckOwners.size > 0 ? 10 ** (VOICE_DUCK_DB / 20) : 1;
    this.duckDry = mk();
    this.duckDry.gain.value = duckLevel;
    this.duckWet = mk();
    this.duckWet.gain.value = duckLevel;
    for (const b of BUSES) {
      if (b === 'sfx') {
        this.busFade[b].connect(this.duckDry).connect(this.busVol[b]);
        this.wetFade[b].connect(this.duckWet).connect(this.wetVol[b]);
      } else {
        this.busFade[b].connect(this.busVol[b]);
        this.wetFade[b].connect(this.wetVol[b]);
      }
      this.busVol[b].connect(b === 'sfx' ? this.gameplayIn : this.master);
      this.wetVol[b].connect(this.reverbIn);
    }
    // the effects bus's beds and foley pass the bed cut (setBedCut) on their way in; Leah's body,
    // the threats and the scares go round it
    this.sfxBed = mk();
    this.sfxBed.gain.value = this.bedCutLevel;
    this.sfxBed.connect(this.busFade.sfx);
    this.sfxBedWet = mk();
    this.sfxBedWet.gain.value = this.bedCutLevel;
    this.sfxBedWet.connect(this.wetFade.sfx);
    this.stepSend = mk();
    this.stepSend.gain.value = this.stepSendLevel;
    this.stepSend.connect(this.wetFade.sfx);
    // Round 6: the steps' sends pass the same soft ceiling as their dry sound. Pre-clip, a run's
    // spikes went into the corridor's flutter at full height and the wet return alone pushed a
    // corridor run to -5.5 dBFS; below the knee (every walk) the send is unchanged.
    this.stepWet = mk();
    const wetClip = makeStepClipper(c);
    this.stepWet.connect(wetClip.input);
    wetClip.output.connect(this.stepSend);
    // Leah's own sounds, dry (footsteps, thump, breath, wading) -> peak soft clipper -> effects bus.
    // Their reverb sends stay as they were (pre-clip).
    this.bodyDry = mk();
    const clip = makeStepClipper(c);
    this.bodyDry.connect(clip.input);
    clip.output.connect(this.busFade.sfx);
    // threats: their own copy of that ceiling, entered at unity (speech never drives them into it),
    // then the make-up gain that eases the speech duck for them, AFTER the clipper
    const threatGain = this.duckOwners.size > 0 ? THREAT_DUCK_MAKEUP : 1;
    this.threatIn = mk();
    const threatClip = makeStepClipper(c);
    this.threatIn.connect(threatClip.input);
    this.threatPost = mk();
    this.threatPost.gain.value = threatGain;
    // then the scare duck (SCARE_DUCK_DB under a jump scare), dry and wet
    this.threatScare = mk();
    this.threatScareWet = mk();
    // then the static cut-out (setStaticCut), dry and wet
    this.threatCut = mk();
    this.threatCut.gain.value = this.staticCutLevel;
    this.threatCutWet = mk();
    this.threatCutWet.gain.value = this.staticCutLevel;
    threatClip.output.connect(this.threatPost).connect(this.threatScare).connect(this.threatCut).connect(this.busFade.sfx);
    this.threatWet = mk();
    this.threatWet.gain.value = threatGain;
    this.threatWet.connect(this.threatScareWet).connect(this.threatCutWet).connect(this.wetFade.sfx);
    // steps and wading: the threat dip, dry and send
    const dip = (q: number, scale: number): BiquadFilterNode => {
      const f = c.createBiquadFilter();
      f.type = 'peaking';
      f.frequency.value = STEP_DIP_HZ;
      f.Q.value = q;
      f.gain.value = this.stepDipNow * scale;
      return f;
    };
    this.stepDip = dip(STEP_DIP_Q, 1);
    this.stepDip.connect(this.bodyDry);
    this.stepDipWet = dip(STEP_DIP_WET_Q, STEP_DIP_WET_SCALE);
    this.stepDipWet.connect(this.stepWet);
    this.steps = makeFootstepBank(c, 8);
    this.thumps = [1, 2, 3].map((seed) => makeBodyThump(c, seed));
    this.breathNoise = makeNoiseBuffer(c, 3, 'white', 7);
    // breath sits "inside the head": a touch of low-pass warmth, centred, nearly dry
    this.breathOut = c.createGain();
    this.breathOut.gain.value = BREATH_GAIN;
    this.breathOut.connect(this.bodyDry);
    const breathSend = mk();
    breathSend.gain.value = BREATH_SEND;
    this.breathOut.connect(breathSend).connect(this.wetFade.sfx);
    // a gentle soft-clip ahead of the gain: a gasp's voiced peaks are rounded
    // (they never eat the scares' headroom), ordinary breaths pass untouched
    this.breathIn = c.createWaveShaper();
    this.breathIn.curve = BREATH_CLIP_CURVE;
    this.breathIn.connect(this.breathOut);
    this.edgeTick = makeEdgeTick(c);
  }

  init(ctx: GameContext): void {
    this.ctx_ = ctx;
    // Until the first gesture creates the real context, assets decode (and
    // placeholders render) on an offline one: no AudioContext before a gesture.
    if (typeof OfflineAudioContext !== 'undefined') {
      try {
        ctx.assets.setAudioContext(new OfflineAudioContext(1, 1, DECODE_RATE));
      } catch {
        /* no WebAudio: assets fall back to silence */
      }
    }
    // play without a gesture (?autostart, tests): the context comes up with play
    ctx.events.on('game:state', ({ to }) => {
      if (to === 'playing' || to === 'cutscene') void this.unlock();
      // the title card: the backdrop's beds under it at TITLE_BED_DB; play brings them back up
      const quiet = to === 'menu';
      if (quiet !== this.titleQuiet && (quiet || to === 'playing' || to === 'cutscene')) {
        this.titleQuiet = quiet;
        if (this.ac) ramp(this.gameplayIn.gain, this.gameplayLevel(), this.c.currentTime, quiet ? 1.2 : 0.6);
      }
    });
    // the objective line changed in play: a quiet worn two-note cue (not on a scene's own entry objective)
    ctx.events.on('objective:set', ({ quiet }) => {
      if (!quiet && this.sceneSettled && (ctx.state === 'playing' || ctx.state === 'cutscene') && ctx.assets.has(AUDIO_IDS.uiObjective)) this.play(AUDIO_IDS.uiObjective, { bus: 'voice', noCaption: true });
    });
    ctx.events.on('settings:changed', ({ key }) => {
      if (key === 'master' || key === 'music' || key === 'voice' || key === 'effects') this.applyVolumes(false);
    });
    ctx.events.on('player:footstep', ({ surface }) => this.footstep(surface));
    ctx.events.on('player:brush', ({ intensity }) => {
      // a brush against a soft prop: a cloth rustle at her legs, as loud as a soft step at most
      if (this.ac && ctx.assets.has(AUDIO_IDS.brush)) this.play(AUDIO_IDS.brush, { volume: BRUSH_GAIN * Math.min(1, Math.max(0.2, intensity)), rate: 0.9 + Math.random() * 0.2, noCaption: true });
    });
    ctx.events.on('scene:enter', () => {
      this.captionedThisScene.clear();
      this.captionLast.clear();
      // the room's tone and space are the scene's (enterScene, before its enter()): nothing here
      // may override what its enter() chose for a scripted entry
      this.sceneSettled = false;
    });
    // A scene's loops leave with it (after its own exit(), so its own fades win), and
    // the next scene starts in the default room (scenes set theirs in enter()).
    ctx.events.on('scene:exit', () => {
      this.stopSceneLoops();
      // a scene that faded a bus out (a "static cuts to silence" scare) never leaves the next one silent
      for (const b of BUSES) if (this.busLevel[b] !== 1) this.fadeBus(b, 1, 0.3);
      // a duck never outlives its scene (DialogueSystem releases its own on exit too)
      for (const owner of [...this.duckOwners]) this.duck(owner, false);
      // threats belong to their scene too, and a static cut-out never outlives it
      this.threatDist.clear();
      if (this.staticCutLevel !== 1) this.setStaticCut(1, 0.05);
      if (this.bedCutLevel !== 1) this.setBedCut(1, 0.05);
      this.applyStepDip();
    });
    // Optional real files: load them if the manifest lists them (missing ids are fine).
    const optional: string[] = [AUDIO_IDS.breathIn, AUDIO_IDS.breathOut, AUDIO_IDS.roomTone, AUDIO_IDS.brush, AUDIO_IDS.uiMove, AUDIO_IDS.uiTick, AUDIO_IDS.uiSelect, AUDIO_IDS.uiBack, AUDIO_IDS.uiObjective, AUDIO_IDS.uiInteract];
    for (const s of SURFACES) {
      optional.push(AUDIO_IDS.footstep(s));
      for (let i = 2; i <= MAX_STEP_VARIANTS; i++) optional.push(`${AUDIO_IDS.footstep(s)}.${i}`);
    }
    void ctx.assets.preload(optional.filter((id) => ctx.assets.has(id)));
  }

  private applyVolumes(immediate: boolean): void {
    if (!this.ac) return;
    const s = this.ctx_.settings;
    const set = (g: GainNode, v: number) => {
      if (immediate) g.gain.value = v;
      else g.gain.setTargetAtTime(v, this.c.currentTime, 0.03); // no zipper noise while dragging a slider
    };
    set(this.master, s.get('master'));
    set(this.scareVol, s.get('effects'));
    if (this.uiOut && this.uiCtx) this.uiOut.gain.setTargetAtTime(s.get('master') * s.get('effects'), this.uiCtx.currentTime, 0.03);
    const vol: Record<Bus, number> = { music: s.get('music'), voice: s.get('voice'), sfx: s.get('effects') };
    for (const b of BUSES) {
      set(this.busVol[b], vol[b]);
      set(this.wetVol[b], vol[b]);
    }
  }

  /**
   * Browsers only allow audio after a user gesture: call this from one (Game
   * does, on the title card's press). The first call creates the AudioContext
   * and the graph and starts any loops scenes asked for meanwhile; later calls
   * resume a suspended context. Never overrides pause().
   */
  async unlock(): Promise<void> {
    if (this.isPaused) return;
    const c = this.ensureContext();
    if (!c || c.state === 'running') return;
    // Maybe not a real gesture (a gamepad poll, play without a click): resume() then waits or
    // fails, and the next pointerdown / keydown / touchstart finishes the job. Disarmed on 'running'.
    this.armGestureUnlock();
    await c.resume().catch(() => {});
  }

  private gestureArmed = false;
  private static readonly GESTURES = ['pointerdown', 'keydown', 'touchstart'] as const;
  /** One handler for every gesture type: resume the context (unless the game paused it), then disarm once it runs. */
  private onGesture = (): void => {
    if (this.ac?.state === 'running') this.disarmGestureUnlock();
    else if (!this.isPaused) void this.ac?.resume().catch(() => {}); // pause owns a suspended context
  };

  private armGestureUnlock(): void {
    if (this.gestureArmed || typeof window === 'undefined') return;
    this.gestureArmed = true;
    for (const t of AudioSystem.GESTURES) window.addEventListener(t, this.onGesture, { capture: true, passive: true });
  }

  private disarmGestureUnlock(): void {
    if (!this.gestureArmed) return;
    this.gestureArmed = false;
    for (const t of AudioSystem.GESTURES) window.removeEventListener(t, this.onGesture, { capture: true });
  }

  /** True while a gesture listener waits to resume a context that is not running (pad-only start). */
  get awaitingGesture(): boolean {
    return this.gestureArmed;
  }

  /** True once unlock() has created the AudioContext. */
  get started(): boolean {
    return this.ac !== null;
  }

  // ------------------------------------------------------------------ mono

  /**
   * Mono output (accessibility: one ear, one speaker): everything is summed to
   * mono at the master, after panning, and played in both ears. Off (the
   * default) keeps full stereo and HRTF panning. 3D sounds pan with the cheaper
   * equal-power model while mono is on (HRTF's ear filters only colour a mono sum).
   * Takes effect at once (a 50 ms crossfade); may be called before the context exists.
   */
  setMono(on: boolean): void {
    if (this.monoOn === on) return;
    this.monoOn = on;
    this.applyMono(0.05);
  }

  get mono(): boolean {
    return this.monoOn;
  }

  private applyMono(fadeSec: number): void {
    if (!this.ac) return;
    const t = this.c.currentTime;
    const f = Math.max(0.005, fadeSec);
    ramp(this.stereoTap.gain, this.monoOn ? 0 : 1, t, f);
    ramp(this.monoTap.gain, this.monoOn ? 1 : 0, t, f);
    for (const v of this.positional) if (!v.stopped && v.panner) v.panner.panningModel = this.panModel;
  }

  private get panModel(): PanningModelType {
    return this.monoOn ? 'equalpower' : 'HRTF';
  }

  // ------------------------------------------------------------------ pause

  /**
   * Freeze all audio (pause menu): a 40 ms fade, then the AudioContext is
   * suspended, so every sound, loop and scheduled breath stops exactly where
   * it is and carries on from there on resume(). Game calls this for the pause
   * menu, a hidden tab and a lost GL context alike (it owns those reasons).
   */
  pause(): void {
    this.pausedByGame = true;
    this.applyPause();
  }

  /** Undo pause(): resume the context and fade back in. */
  resume(): void {
    this.pausedByGame = false;
    this.applyPause();
  }

  get isPaused(): boolean {
    return this.pausedByGame;
  }

  private applyPause(): void {
    if (!this.ac) return; // nothing playing yet; the flag is honoured when the context is made
    const c = this.c;
    const g = this.pauseGain.gain;
    const token = ++this.pauseToken;
    if (this.isPaused) {
      if (c.state !== 'running') return;
      ramp(g, 0, c.currentTime, 0.04);
      setTimeout(() => {
        if (token === this.pauseToken) void c.suspend().catch(() => {});
      }, 60);
    } else {
      // resumed from a pad press (not a gesture), resume() may wait: the next real gesture finishes it
      if (c.state !== 'running') this.armGestureUnlock();
      void c
        .resume()
        .then(() => {
          if (token === this.pauseToken) ramp(g, 1, c.currentTime, 0.08);
        })
        .catch(() => {});
    }
  }

  update(dt: number, ctx: GameContext): void {
    if (ctx.state !== 'paused') this.captionClock += dt;
    if (!this.ac) return;
    const l = this.c.listener;
    // the camera we are seeing through: a cutscene's third-person shot pans from there, not from Leah
    const cam = ctx.activeCamera ?? ctx.player.camera;
    cam.updateMatrixWorld();
    const p = cam.getWorldPosition(_v);
    const f = cam.getWorldDirection(_f);
    if (l.positionX) {
      l.positionX.value = p.x;
      l.positionY.value = p.y;
      l.positionZ.value = p.z;
      l.forwardX.value = f.x;
      l.forwardY.value = f.y;
      l.forwardZ.value = f.z;
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      // Firefox: AudioListener has no AudioParams, only the older setters.
      const legacy = l as unknown as { setPosition(x: number, y: number, z: number): void; setOrientation(a: number, b: number, c: number, d: number, e: number, f: number): void };
      legacy.setPosition(p.x, p.y, p.z);
      legacy.setOrientation(f.x, f.y, f.z, 0, 1, 0);
    }

    // Air absorption: distant 3D sounds lose their top end.
    const now = this.c.currentTime;
    for (let i = this.positional.length - 1; i >= 0; i--) {
      const v = this.positional[i];
      if (v.stopped) {
        this.positional.splice(i, 1);
        continue;
      }
      const pn = v.panner!;
      const d = Math.hypot(pn.positionX.value - p.x, pn.positionY.value - p.y, pn.positionZ.value - p.z);
      v.air!.frequency.setTargetAtTime(Math.max(650, 18000 * Math.exp(-d / 7)), now, 0.08);
    }

    // rooms that finished fading out: unhook them so their convolvers idle
    const rooms = this.roomList;
    for (let i = 0; i < rooms.length; i++) {
      const room = rooms[i];
      if (room.connected && room !== this.activeRoom && now >= room.idleAt) {
        room.connected = false;
        try {
          this.reverbIn.disconnect(room.conv);
        } catch {
          /* not connected */
        }
      }
    }

    if (ctx.state === 'playing' || ctx.state === 'cutscene') {
      this.sceneSettled = true;
      this.updateBreathing(ctx);
      this.updateWade(ctx);
    }
  }

  /** The gameplay make-up's gain now: GAMEPLAY_MAKEUP_DB, less TITLE_BED_DB under the title card. */
  private gameplayLevel(): number {
    return 10 ** ((GAMEPLAY_MAKEUP_DB + (this.titleQuiet ? TITLE_BED_DB : 0)) / 20);
  }

  // ------------------------------------------------------------------ menu sounds

  /**
   * A menu sound: 'move' (focus moved), 'tick' (a slider
   * step), 'select' (confirm), 'back' (back / resume). Played on a small context
   * of their own at the master x effects volume, never suspended with the game's,
   * so the pause card clicks too; made in the first gesture that asks (call this
   * from the key / click handler). Assets ui.move / ui.tick / ui.select / ui.back.
   * Unreal: a UI Sound Class outside the pause-suspended submixes.
   */
  ui(kind: UiSound): void {
    const id = kind === 'move' ? AUDIO_IDS.uiMove : kind === 'tick' ? AUDIO_IDS.uiTick : kind === 'select' ? AUDIO_IDS.uiSelect : AUDIO_IDS.uiBack;
    if (!this.ctx_ || !this.ctx_.assets.has(id)) return;
    const buf = this.ctx_.assets.getAudio(id);
    if (!buf) return;
    const c = this.ensureUiContext();
    if (!c) return;
    if (this.uiActive === 0 || c.state !== 'running') void c.resume().catch(() => {}); // after a suspend still in flight too: they run in order
    const src = c.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.03;
    src.connect(this.uiOut!);
    // the context runs only while a menu sound plays: idle, it is suspended (no second audio
    // thread rendering silence beside the game's for the rest of the session)
    this.uiActive++;
    src.onended = () => {
      src.disconnect();
      if (--this.uiActive === 0 && c.state === 'running') void c.suspend().catch(() => {});
    };
    src.start();
  }

  private ensureUiContext(): AudioContext | null {
    if (this.uiCtx) return this.uiCtx;
    if (typeof AudioContext === 'undefined') return null;
    try {
      this.uiCtx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return null;
    }
    this.uiOut = this.uiCtx.createGain();
    const s = this.ctx_.settings;
    this.uiOut.gain.value = s.get('master') * s.get('effects');
    this.uiOut.connect(this.uiCtx.destination);
    return this.uiCtx;
  }

  /** Pull the threats down SCARE_DUCK_DB under a jump scare: ~30 ms in, held SCARE_DUCK_HOLD s, back over ~SCARE_DUCK_RELEASE s. */
  private scareDuck(t: number): void {
    const low = 10 ** (SCARE_DUCK_DB / 20);
    for (const g of [this.threatScare.gain, this.threatScareWet.gain]) {
      glide(g, low, t, 0.01);
      g.setTargetAtTime(1, t + SCARE_DUCK_HOLD, SCARE_DUCK_RELEASE / 3);
    }
    const gp = this.gameplayScare.gain;
    glide(gp, 10 ** (SCARE_GAMEPLAY_DUCK_DB / 20), t, 0.004);
    gp.setTargetAtTime(1, t + SCARE_GAMEPLAY_HOLD, SCARE_GAMEPLAY_RELEASE / 3);
  }

  // ------------------------------------------------------------------ playback

  play(id: string, o: PlayOptions = {}): AudioHandle {
    const buf = this.ctx_.assets.getAudio(id);
    const remove = o.noCaption ? null : this.caption(id);
    const entry = this.ctx_.assets.entry(id);
    const bus: Bus = o.bus ?? (entry?.type === 'audio' ? entry.bus : undefined) ?? 'sfx';
    const loop = o.loop ?? (entry?.type === 'audio' ? entry.loop : undefined) ?? false;
    // nothing to play (no buffer; a one-shot before the context exists): stop() still takes the caption down
    if (!buf || (!this.ac && !loop)) return remove ? this.captionHandle(id, remove, null) : NULL_HANDLE;
    // per-play variation of a one-shot (assets.json "vary"): never the same take twice
    const vary = !loop && entry?.type === 'audio' ? entry.vary : undefined;
    if (vary) o = varyPlay(o, vary, this.rand);
    const h = this.ac ? this.playBuffer(buf, bus, loop, o) : this.playPending(buf, bus, o);
    return remove ? this.captionHandle(id, remove, h) : h;
  }

  /**
   * Wrap a handle so stop() also takes its caption down (StopOptions.keepCaption
   * opts out), unless another sound still playing holds the same caption; a
   * sound that ends on its own leaves its caption to run its time.
   */
  private captionHandle(id: string, remove: () => void, h: AudioHandle | null): AudioHandle {
    const text = this.ctx_.data.subtitles.captions[id]?.text ?? id;
    const holds = this.capHolds;
    const token = {};
    const drop = (): number => {
      const set = holds.get(text);
      if (!set) return 0;
      set.delete(token);
      if (!set.size) holds.delete(text);
      return set.size;
    };
    if (h) {
      let set = holds.get(text);
      if (!set) holds.set(text, (set = new Set()));
      set.add(token);
      void h.ended.then(drop);
    }
    const base = h ?? NULL_HANDLE;
    return {
      get duration() {
        return base.duration;
      },
      ended: base.ended,
      stop: (f?: number | StopOptions) => {
        const others = drop();
        if (!others && !(typeof f === 'object' && f?.keepCaption)) remove();
        base.stop(f);
      },
      setVolume: (v, s) => base.setVolume(v, s),
      setPosition: (p) => base.setPosition(p),
      setRate: (r, s) => base.setRate(r, s),
      setOcclusion: (k, s) => base.setOcclusion(k, s),
    };
  }

  /**
   * A loop asked for before the context exists (a scene's beds while the
   * title card waits for its first press): a handle that remembers volume,
   * rate and position, and becomes the real voice when unlock() makes the context.
   */
  private playPending(buf: AudioBuffer, bus: Bus, o: PlayOptions): AudioHandle {
    let resolve!: () => void;
    const ended = new Promise<void>((r) => (resolve = r));
    const pv: PendingVoice = {
      buf,
      bus,
      o: { ...o, position: undefined },
      volume: o.volume ?? 1,
      rate: o.rate ?? 1,
      position: o.position ? o.position.clone() : null,
      stopped: false,
      sceneLoop: !o.persist,
      occlusion: 0,
      live: null,
      resolve,
    };
    this.pending.add(pv);
    const stop = (): void => {
      pv.stopped = true;
      this.pending.delete(pv);
      resolve();
    };
    pv.stop = stop;
    return {
      duration: buf.duration / pv.rate,
      ended,
      stop: (f?: number | StopOptions) => (pv.live ? pv.live.stop(f) : stop()),
      setVolume: (v: number, fadeSec = 0.1) => (pv.live ? pv.live.setVolume(v, fadeSec) : void (pv.volume = v)),
      setPosition: (p: THREE.Vector3) => (pv.live ? pv.live.setPosition(p) : void pv.position?.copy(p)),
      setRate: (r: number, fadeSec = 0.1) => (pv.live ? pv.live.setRate(r, fadeSec) : void (r > 0 && (pv.rate = r))),
      setOcclusion: (k: number, fadeSec?: number) => (pv.live ? pv.live.setOcclusion(k, fadeSec) : void (pv.occlusion = k)),
    };
  }

  private playBuffer(buf: AudioBuffer, bus: Bus, loop: boolean, o: PlayOptions, dest?: AudioNode): AudioHandle {
    const c = this.c;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    src.playbackRate.value = o.rate ?? 1;
    const gain = c.createGain();
    const vol = o.volume ?? 1;
    const t0 = o.at !== undefined ? Math.max(c.currentTime, o.at) : c.currentTime;
    if (o.fadeIn) {
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + o.fadeIn);
    } else gain.gain.value = vol;

    let node: AudioNode = src;
    // a TV / radio set's speaker colours the signal at its source, before distance and panning
    if (o.tv && !o.phone) node = this.tvChain(node);
    else if (o.handset && !o.phone) node = this.handsetChain(node);
    let panner: PannerNode | null = null;
    let air: BiquadFilterNode | null = null;
    let occ: BiquadFilterNode | null = null;
    let occG: GainNode | null = null;
    let occK = 0;
    if (o.position) {
      air = c.createBiquadFilter();
      air.type = 'lowpass';
      air.frequency.value = 18000;
      if (o.occlusion) {
        // the occlusion pair: a wall in between low-passes and lowers it (setOcclusion)
        occ = c.createBiquadFilter();
        occ.type = 'lowpass';
        occ.frequency.value = 20000;
        occ.Q.value = 0.5;
        occG = c.createGain();
        air.connect(occ).connect(occG);
      }
      panner = c.createPanner();
      panner.panningModel = this.panModel;
      panner.distanceModel = 'inverse';
      panner.refDistance = o.refDistance ?? 1.5;
      panner.rolloffFactor = o.rolloff ?? 1;
      panner.maxDistance = 100;
      panner.positionX.value = o.position.x;
      panner.positionY.value = o.position.y;
      panner.positionZ.value = o.position.z;
      node.connect(air);
      (occG ?? air).connect(panner);
      node = panner;
    }
    if (o.phone) node = this.phoneChain(node);
    node.connect(gain);
    // a scare goes around the gameplay ceiling (scareVol: the effects volume, no bus fade); a threat has its own copy of Leah's soft ceiling
    const threat = !!o.threat && !o.phone && !dest;
    if (o.scare && !dest) {
      gain.connect(this.scareVol);
      this.scareDuck(t0);
    } else gain.connect(dest ?? (threat ? this.threatIn : bus === 'sfx' ? this.sfxBed : this.busFade[bus]));
    // reverb send (post voice gain, so fades and stop() take the send with them; the tail rings on)
    const sendLevel = dest ? 0 : (o.reverb ?? (o.phone ? 0 : o.scare ? SCARE_SEND : BUS_SEND[bus]));
    let send: GainNode | null = null;
    if (sendLevel > 0) {
      send = c.createGain();
      send.gain.value = sendLevel;
      gain.connect(send).connect(threat ? this.threatWet : bus === 'sfx' && !o.scare ? this.sfxBedWet : this.wetFade[bus]);
    }

    const voice: Voice = { bus, src, send, gain, panner, air, stopped: false, sceneLoop: loop && !o.persist };
    this.voices.add(voice);
    if (panner) this.positional.push(voice);

    let resolve!: () => void;
    const ended = new Promise<void>((r) => (resolve = r));
    src.onended = () => {
      voice.stopped = true;
      this.voices.delete(voice);
      gain.disconnect();
      send?.disconnect();
      resolve();
    };
    let offset = Math.max(0, o.offset ?? 0);
    if (loop) offset %= buf.duration;
    else if (offset >= buf.duration) offset = Math.max(0, buf.duration - 0.001);
    src.start(t0, offset);
    if (o.until !== undefined && o.until > t0) {
      const end = Math.max(t0 + 0.016, o.until);
      gain.gain.setValueAtTime(vol, end - 0.015);
      gain.gain.linearRampToValueAtTime(0, end);
      src.stop(end + 0.005);
    }
    const rate = o.rate ?? 1;
    return {
      duration: buf.duration / rate,
      ended,
      stop: (f?: number | StopOptions) => this.stopVoice(voice, stopFade(f)),
      setVolume: (v: number, fadeSec = 0.1) => {
        if (voice.stopped) return;
        const t = c.currentTime;
        ramp(gain.gain, v, t, Math.max(0.01, fadeSec));
      },
      setPosition: (p: THREE.Vector3) => {
        if (!panner) return;
        panner.positionX.value = p.x;
        panner.positionY.value = p.y;
        panner.positionZ.value = p.z;
      },
      setRate: (r: number, fadeSec = 0.1) => {
        if (voice.stopped || !(r > 0)) return;
        ramp(src.playbackRate, r, c.currentTime, Math.max(0.01, fadeSec));
      },
      setOcclusion: (k: number, fadeSec = OCCLUSION_GLIDE) => {
        if (!occ || !occG || voice.stopped) return;
        const kk = Math.min(1, Math.max(0, k));
        if (Math.abs(kk - occK) < 0.02 && (kk === 0) === (occK === 0)) return;
        occK = kk;
        const t = c.currentTime;
        const tau = Math.max(0.005, fadeSec) / 3;
        // the corner moves on a log scale (20 kHz open .. OCCLUSION_LP_HZ shut)
        glide(occ.frequency, 20000 * (OCCLUSION_LP_HZ / 20000) ** kk, t, tau);
        glide(occG.gain, 10 ** ((OCCLUSION_DB * kk) / 20), t, tau);
      },
    };
  }

  private stopVoice(v: Voice, fadeSec: number): void {
    if (v.stopped) return;
    v.stopped = true;
    const t = this.c.currentTime;
    const f = Math.max(0.015, fadeSec); // never a hard cut: that clicks
    ramp(v.gain.gain, 0, t, f);
    try {
      v.src.stop(t + f + 0.01);
    } catch {
      /* already stopped */
    }
  }

  /**
   * Telephone speaker: band-limit to ~300-3400 Hz, a presence bump, and a
   * little soft clipping from a cheap earpiece.
   */
  private phoneChain(input: AudioNode): AudioNode {
    const c = this.c;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 320;
    hp.Q.value = 0.7;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;
    lp.Q.value = 1.1;
    const peak = c.createBiquadFilter();
    peak.type = 'peaking';
    peak.frequency.value = 1900;
    peak.Q.value = 1;
    peak.gain.value = 5;
    const shaper = c.createWaveShaper();
    shaper.curve = PHONE_CURVE;
    shaper.oversample = '2x';
    const makeup = c.createGain();
    makeup.gain.value = 0.85;
    input.connect(hp);
    hp.connect(lp);
    lp.connect(peak);
    peak.connect(shaper);
    shaper.connect(makeup);
    return makeup;
  }

  /**
   * A TV or radio set's speaker (PlayOptions.tv): a small cone in a plastic cabinet.
   * Two high-passes at TV_BAND.low (the cone gives nothing under it), a low-pass at
   * TV_BAND.high, the cabinet's box resonance (+4 dB at 1.1 kHz) and a presence lift
   * (+2.5 dB at 3 kHz), then a gentle saturation (TV_CURVE: unity for quiet signals,
   * rounding the peaks of a loud one, as an overdriven set amplifier does). Unreal: a
   * Sound Class "Diegetic_TV" with a submix effect chain (band-pass, EQ, waveshaper).
   */
  private tvChain(input: AudioNode): AudioNode {
    const c = this.c;
    const biquad = (type: BiquadFilterType, f: number, q: number, gain = 0): BiquadFilterNode => {
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.gain.value = gain;
      return b;
    };
    const shaper = c.createWaveShaper();
    shaper.curve = TV_CURVE;
    shaper.oversample = '2x';
    const makeup = c.createGain();
    makeup.gain.value = TV_MAKEUP;
    let n: AudioNode = input;
    for (const b of [
      biquad('highpass', TV_BAND.low, 0.6),
      biquad('highpass', TV_BAND.low, 0.9),
      biquad('lowpass', TV_BAND.high, 0.8),
      biquad('peaking', 1100, 1.6, 4),
      biquad('peaking', 3000, 1, 2.5),
    ]) n = n.connect(b);
    n.connect(shaper).connect(makeup);
    return makeup;
  }

  /**
   * A phone's loudspeaker lying in the room (PlayOptions.handset: a speakerphone call): a
   * 15 mm driver in a candybar's plastic, smaller and harder than the earpiece's chain.
   * Two high-passes at HANDSET_BAND.low (nothing under it), a low-pass at HANDSET_BAND.high,
   * the driver's peak (+6 dB at 2.3 kHz), the case's buzz (+3 dB at 950 Hz), then
   * HANDSET_CURVE: transparent for speech at the line's level, squaring off the peaks of a loud
   * signal (1.6's impact and burst through it crackle like a real phone speaker overdriven),
   * and HANDSET_MAKEUP. Unreal: a Sound Class "Diegetic_Phone" with a submix chain
   * (band-pass, EQ, waveshaper), the phone actor's Audio Component attenuated by distance.
   */
  private handsetChain(input: AudioNode): AudioNode {
    const c = this.c;
    const biquad = (type: BiquadFilterType, f: number, q: number, gain = 0): BiquadFilterNode => {
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.gain.value = gain;
      return b;
    };
    const shaper = c.createWaveShaper();
    shaper.curve = HANDSET_CURVE;
    shaper.oversample = '2x';
    const makeup = c.createGain();
    makeup.gain.value = HANDSET_MAKEUP;
    let n: AudioNode = input;
    for (const b of [
      biquad('highpass', HANDSET_BAND.low, 0.7),
      biquad('highpass', HANDSET_BAND.low, 1.0),
      biquad('lowpass', HANDSET_BAND.high, 0.9),
      biquad('peaking', 2300, 1.4, 6),
      biquad('peaking', 950, 2, 3),
    ]) n = n.connect(b);
    n.connect(shaper).connect(makeup);
    return makeup;
  }

  // ------------------------------------------------------------------ buses

  /**
   * Fade out every loop started without `persist` (scene:exit calls this).
   * One-shots ring out; persistent loops and the engine's own beds (room tone,
   * wading, breath) are untouched.
   */
  stopSceneLoops(fadeSec = SCENE_LOOP_FADE): void {
    for (const pv of this.pending) if (pv.sceneLoop) pv.stop!();
    for (const v of this.voices) if (v.sceneLoop) this.stopVoice(v, fadeSec);
  }

  /** Fade out and stop every sound on a bus. New sounds on the bus play normally. */
  stopBus(bus: Bus, fadeSec = 0.5): void {
    for (const pv of this.pending) if (pv.bus === bus) pv.stop!();
    for (const v of this.voices) if (v.bus === bus) this.stopVoice(v, fadeSec);
  }

  /**
   * Duck or restore a whole bus (1 = normal, 0 = silent) without stopping its
   * sounds, e.g. "static cuts out to silence" scares: fadeBus('sfx', 0, 0.05).
   */
  fadeBus(bus: Bus, level: number, fadeSec = 0.5): void {
    this.busLevel[bus] = level;
    if (!this.ac) return;
    const t = this.c.currentTime;
    const f = Math.max(0.01, fadeSec);
    ramp(this.busFade[bus].gain, level, t, f);
    // the bus's reverb sends duck with it (tails already in the room ring out)
    ramp(this.wetFade[bus].gain, level, t, f);
  }

  /**
   * Speech ducking: while any `owner` holds it (DialogueSystem holds
   * 'dialogue:main' / 'dialogue:phone' while a spoken line is up, voiced or
   * not), the effects bus and its reverb sends sit VOICE_DUCK_DB lower
   * (smooth exponential attack ~DUCK_ATTACK, release ~DUCK_RELEASE, audio
   * clock). Music, voice and scares are never ducked. Independent of fadeBus.
   * Idempotent per owner; may be called before the context exists; scene:exit
   * releases every owner.
   */
  duck(owner: string, on: boolean): void {
    const was = this.duckOwners.size > 0;
    if (on) this.duckOwners.add(owner);
    else this.duckOwners.delete(owner);
    const now = this.duckOwners.size > 0;
    if (now === was || !this.ac) return;
    const t = this.c.currentTime;
    const level = now ? 10 ** (VOICE_DUCK_DB / 20) : 1;
    const tau = (now ? DUCK_ATTACK : DUCK_RELEASE) / 3;
    glide(this.duckDry.gain, level, t, tau);
    glide(this.duckWet.gain, level, t, tau);
    // threats come back up by the make-up gain on the same curve: net THREAT_DUCK_DB
    const makeup = now ? THREAT_DUCK_MAKEUP : 1;
    glide(this.threatPost.gain, makeup, t, tau);
    glide(this.threatWet.gain, makeup, t, tau);
  }

  // ------------------------------------------------------------------ threat proximity

  /**
   * How far (m) the nearest threat of `owner` (a scene, a stalker) is from
   * Leah; null or Infinity = none. Call it every frame while one is about:
   * the nearest over all owners sets the step dip (stepDipDb: Leah's steps
   * give up a little 2-6 kHz so the static's rise is heard between them).
   * Cleared on scene exit. Cheap: the filter moves only when the dip changes by 0.1 dB.
   */
  setThreatDistance(owner: string, d: number | null): void {
    if (d === null || !(d < Infinity)) this.threatDist.delete(owner);
    else this.threatDist.set(owner, Math.max(0, d));
    this.applyStepDip();
  }

  /**
   * Every threat's static (sounds played with `threat: true`: the eaters' suits), dry and
   * its room send, at `level` (1 normal, 0 digital silence), reached over `fadeSec` (0 = a
   * hard cut, 5 ms against a click). The scare library's static cut-out holds it at 0;
   * scene exit puts it back to 1. Works before the context exists (applied when it is made).
   */
  setStaticCut(level: number, fadeSec = 0): void {
    const v = level < 0 ? 0 : level > 1 ? 1 : level;
    this.staticCutLevel = v;
    if (!this.ac) return;
    const t = this.c.currentTime;
    ramp(this.threatCut.gain, v, t, Math.max(0.005, fadeSec));
    ramp(this.threatCutWet.gain, v, t, Math.max(0.005, fadeSec));
  }

  /**
   * The effects bus's other sounds (scene beds, foley, one-shots; not Leah's steps, breath and
   * body, not the threats and not the scares) at `level` (1 normal .. 0), over `fadeSec`: the
   * static cut-out's dead air, in which only her own steps and breath are left, dry (the room's
   * reverb return is cut with it). Music and voice
   * are untouched. Scene exit puts it back to 1.
   */
  setBedCut(level: number, fadeSec = 0): void {
    const v = level < 0 ? 0 : level > 1 ? 1 : level;
    this.bedCutLevel = v;
    if (!this.ac) return;
    const t = this.c.currentTime;
    ramp(this.sfxBed.gain, v, t, Math.max(0.005, fadeSec));
    ramp(this.sfxBedWet.gain, v, t, Math.max(0.005, fadeSec));
    // the room's tail too (every send, hers included): the silence is dead air, not a decay
    ramp(this.reverbCut.gain, v, t, Math.max(0.005, fadeSec));
  }

  /** The bed cut level now (setBedCut). */
  get bedCut(): number {
    return this.bedCutLevel;
  }

  /** The threats' static cut level now (setStaticCut). */
  get staticCut(): number {
    return this.staticCutLevel;
  }

  /** The step dip in force now (dB, <= 0). */
  get stepDipDb(): number {
    return this.stepDipNow;
  }

  /** Nearest threat distance, gathered by minThreat (Map.forEach with a bound callback: no iterator per frame). */
  private nearThreat = Infinity;
  private readonly minThreat = (d: number): void => {
    if (d < this.nearThreat) this.nearThreat = d;
  };

  private applyStepDip(): void {
    this.nearThreat = Infinity;
    this.threatDist.forEach(this.minThreat);
    const db = stepDipDb(this.nearThreat);
    if (Math.abs(db - this.stepDipNow) < 0.1 && (db === 0) === (this.stepDipNow === 0)) return;
    this.stepDipNow = db;
    if (!this.ac) return;
    const t = this.c.currentTime;
    glide(this.stepDip.gain, db, t, 0.1);
    glide(this.stepDipWet.gain, db * STEP_DIP_WET_SCALE, t, 0.1);
  }

  /** True while some owner holds the speech duck. */
  get ducked(): boolean {
    return this.duckOwners.size > 0;
  }

  // ------------------------------------------------------------------ reverb

  /**
   * Change the space: crossfade to a tail of `rt60` seconds with `early`
   * reflections ('room' by default), set the return level `wet` (0 dry .. 1
   * as calibrated; >1 for a washy space) and, if given, the footsteps' send
   * `steps`. Or name a preset: setReverb('corridor') (REVERB_PRESETS).
   *
   * Every preset's room, plus 0.6 and 1.6 s 'room', is prebuilt (free to
   * switch); any other combination (length rounded to 50 ms) is built on first
   * use, a one-off ~20-40 ms stall, and kept: call it once while the scene
   * loads (e.g. in enter()) rather than mid-action.
   * Every scene starts in DEFAULT_REVERB (0.9 s 'room', wet 1, footstep send 0.3).
   */
  setReverb(p: ReverbParams | ReverbPreset, fadeSec = 1): void {
    const q: ReverbParams | undefined = typeof p === 'string' ? REVERB_PRESETS[p] : p;
    if (!q) {
      console.warn(`[audio] unknown reverb preset "${String(p)}"`);
      return;
    }
    this.reverbPreset = typeof p === 'string' ? p : p === DEFAULT_REVERB ? 'default' : 'custom';
    const f = Math.max(0.02, fadeSec);
    if (q.steps !== undefined && Number.isFinite(q.steps)) this.setFootstepReverb(q.steps, f);
    const rt60 = Math.min(4, Math.max(0.1, q.rt60));
    const early: EarlyReflections = q.early && EARLY_KINDS.has(q.early) ? q.early : 'room';
    const wet = Number.isFinite(q.wet) ? Math.max(0, q.wet) : this.reverbNow.wet;
    if (!this.ac) {
      // remembered: buildGraph() starts in this space
      if (Number.isFinite(rt60)) this.reverbNow = { rt60, wet, early };
      else this.reverbNow = { ...this.reverbNow, wet };
      return;
    }
    const t = this.c.currentTime;
    ramp(this.reverbReturn.gain, wet, t, f);
    if (!Number.isFinite(rt60)) return;
    this.reverbNow = { rt60, wet, early };
    const room = this.roomFor(rt60, early);
    if (room === this.activeRoom) return;
    if (!room.connected) {
      this.reverbIn.connect(room.conv);
      room.connected = true;
    }
    ramp(room.gain.gain, 1, t, f);
    room.idleAt = Infinity;
    // the old room fades out (its tail keeps ringing through the fade), then is unhooked
    ramp(this.activeRoom.gain.gain, 0, t, f);
    this.activeRoom.idleAt = t + f + 0.05;
    this.activeRoom = room;
  }

  /** The space set by setReverb (copy; `steps` is not part of it). */
  get reverb(): ReverbParams {
    return { ...this.reverbNow };
  }

  /** Footsteps' reverb send (default 0.3): raise it in a big hard space (a stairwell, a depot). */
  setFootstepReverb(send: number, fadeSec = 0.5): void {
    this.stepSendLevel = Math.max(0, send);
    if (!this.ac) return;
    ramp(this.stepSend.gain, Math.max(0, send), this.c.currentTime, Math.max(0.01, fadeSec));
  }

  /** The room (convolver + fade gain) for a tail length and early-reflection shape, built once with a unit-energy IR. */
  private roomFor(rt60: number, early: EarlyReflections): ReverbRoom {
    const key = roomKey(rt60, early);
    let room = this.rooms.get(key);
    if (!room) {
      const conv = this.c.createConvolver();
      conv.normalize = false; // the IRs are unit-energy already: sends are calibrated
      conv.buffer = makeReverbIR(this.c, { rt60: roundRt60(rt60), early });
      const gain = this.c.createGain();
      gain.gain.value = 0;
      conv.connect(gain).connect(this.reverbCut);
      room = { conv, gain, connected: false, idleAt: Infinity };
      this.rooms.set(key, room);
      this.roomList.push(room);
    }
    return room;
  }

  /** Rooms built so far (prebuilt and on demand), as "rt60|early" keys. For tests and the debug overlay. */
  get builtRooms(): string[] {
    return [...this.rooms.keys()];
  }

  // ------------------------------------------------------------------ room tone

  /**
   * The room a scene leaves behind goes with it (SceneManager.resetSceneState, after the scene's
   * exit and dispose): room tone back to 1, the default reverb and footstep send. So no scene
   * inherits a dead or street-wet room from the one before.
   */
  /** The preset setReverb last applied ('default' = DEFAULT_REVERB, 'custom' = other raw params): the scene's `reverb` while it plays. */
  reverbPreset: ReverbPreset | 'default' | 'custom' = 'default';

  resetSceneAudio(): void {
    this.setRoomTone(1, 0.5);
    this.setReverb(DEFAULT_REVERB, 0.3);
    this.setFootstepReverb(STEP_SEND, 0.3);
  }

  /**
   * A scene's own room as it enters (SceneManager, before the scene's enter(), which may still
   * override it for a scripted entry): scenes.json `roomTone` (absent = 1) and `reverb` (absent =
   * the default room). The tone glides in over `fadeSec` while the picture fades up.
   */
  enterSceneAudio(def: { roomTone?: number; reverb?: ReverbPreset }, fadeSec = 0.8): void {
    this.setRoomTone(def.roomTone ?? 1, fadeSec);
    this.setReverb(def.reverb ?? DEFAULT_REVERB, 0.3);
  }

  /** Room tone level 0..1 (scenes.json `roomTone` on enter, 1 after every exit). 0 = truly dead air. */
  setRoomTone(level: number, fadeSec = 1): void {
    this.roomLevel = level;
    if (!this.ac) return;
    const assetBuf = this.ctx_?.assets.isPlaceholder(AUDIO_IDS.roomTone) ? null : this.ctx_?.assets.getAudio(AUDIO_IDS.roomTone);
    if (assetBuf) {
      if (!this.roomAsset && level > 0) this.roomAsset = this.playBuffer(assetBuf, 'sfx', true, { volume: 0, noCaption: true, persist: true });
      this.roomAsset?.setVolume(level * 0.5, fadeSec);
      return;
    }
    if (!this.room) {
      if (level <= 0) return;
      this.room = createRoomTone(this.c);
      this.room.output.connect(this.busFade.sfx);
    }
    ramp(this.room.output.gain, level * ROOM_TONE_GAIN, this.c.currentTime, Math.max(0.01, fadeSec));
  }

  get roomToneLevel(): number {
    return this.roomLevel;
  }

  // ------------------------------------------------------------------ footsteps

  private footstep(surface: Surface): void {
    if (!this.ac) return;
    const ctx = this.ctx_;
    const step = ctx.player.lastStep;
    const I = step.intensity;
    const prevSurface = this.prevSurface;
    this.prevSurface = surface;
    const c = this.c;
    const t = c.currentTime;
    if (surface === 'water') this.lastWaterStep = t;
    const buf = this.stepBuffer(surface);
    if (!buf) return;
    const land = step.kind === 'land';
    // left/right feet differ a hair; every step is jittered in pitch, level and brightness
    const footBias = step.foot ? 1.015 : 0.985;
    const rate = footBias * (1 + (this.rand() * 2 - 1) * 0.05) * (land ? 0.92 : 1);
    // loudness by intensity, in dB around a walking step (STEP_LEVELS): stealth has a real range
    const gain = STEP_WALK_GAIN * stepLevel(I) * (surface === 'water' ? waterStepGain(I) : 1) * Math.pow(10, ((this.rand() * 2 - 1) * stepJitterDb(I)) / 20);
    // crouched steps are muffled (rolled heel, ~2 kHz), running steps bright; concrete brightest
    const sb = STEP_BRIGHT[surface];
    const open = Math.min(12000, sb.base + sb.span * Math.pow(I, sb.pow));
    const soft = 1 - smoothstep(STEP_CROUCH_BELOW, STEP_WALK_FROM, I);
    const bright = Math.min(open, open + (STEP_CROUCH_CORNER - open) * soft) * (1 + (this.rand() * 2 - 1) * 0.15);
    const pan = land ? 0 : step.foot ? 0.07 : -0.07;

    this.stepVoice(buf, t, gain, rate, bright, pan);
    // landing: both feet, a beat apart
    if (land) this.stepVoice(buf, t + 0.045 + this.rand() * 0.02, gain * 0.7, rate, bright, pan);
    // running and landing: her weight through the heel, a low thump you feel more than hear
    // (water has its own body: the slosh)
    const thump = smoothstep(THUMP_FROM, THUMP_FULL, I) * (surface === 'water' ? 0 : surface === 'wood' ? 0.6 : surface === 'tile' ? 0.35 : 1);
    if (thump > 0.01) {
      let k = Math.floor(this.rand() * (this.thumps.length - 1));
      if (k >= this.lastThump) k++;
      this.lastThump = k;
      this.stepVoice(this.thumps[k], t + 0.002, gain * THUMP_GAIN * thump, 0.94 + this.rand() * 0.12, 0, pan);
    }
    // wet soles: for a few seconds out of the water, dry steps still squelch a little
    const sinceWater = t - this.lastWaterStep;
    if (surface !== 'water' && sinceWater < WET_SOLES_SEC) {
      const wet = this.stepBuffer('water');
      // full layer for the first 4 s, then it dries off over the last 2
      const fade = Math.min(1, (WET_SOLES_SEC - sinceWater) / 2);
      if (wet) this.stepVoice(wet, t + 0.004, gain * waterStepGain(I) * WET_SOLES_GAIN * fade, rate * 1.08, bright, pan);
    }
    // stepping over an edge onto a different surface (kerb, platform nosing): a small metal tick
    if (land && prevSurface !== surface && surface !== 'water') {
      this.stepVoice(this.edgeTick, t + 0.006, STEP_EDGE_GAIN * (0.8 + this.rand() * 0.4), 1 + (this.rand() * 2 - 1) * 0.06, 0, 0);
    }
  }

  /**
   * Scripted body foley for a scene's staging of Leah (1.7's fall back from the window), on her own
   * dry body chain like her steps and breath (stepDip -> bodyDry and its clipper), so it sits with
   * them in the mix: `stumble` a heavy, scuffed step back; `fall` her weight hitting the floor (both
   * feet and the heel thump, doubled, low and dark); `gasp` one sharp intake of breath. Unreal: a
   * MetaSound on the player's body component, fired from the Sequencer.
   */
  bodyFoley(kind: 'stumble' | 'fall' | 'gasp', surface: Surface = 'wood'): void {
    if (!this.ac) return;
    const t = this.c.currentTime + 0.005;
    if (kind === 'gasp') {
      this.breathe(this.ctx_, 'in', 0.34, 1, t);
      return;
    }
    const buf = this.stepBuffer(surface);
    const fall = kind === 'fall';
    const g = STEP_WALK_GAIN * stepLevel(fall ? 1.3 : 0.95);
    if (buf) {
      this.stepVoice(buf, t, g, fall ? 0.8 : 0.93, fall ? 1800 : 3200, fall ? 0 : -0.05);
      this.stepVoice(buf, t + (fall ? 0.07 : 0.11), g * (fall ? 0.85 : 0.45), fall ? 0.74 : 1.02, fall ? 1400 : 2400, fall ? 0 : 0.05);
    }
    const th = this.thumps[Math.floor(this.rand() * this.thumps.length)];
    if (th) {
      this.stepVoice(th, t + 0.002, g * THUMP_GAIN * (fall ? 2.2 : 0.9), fall ? 0.8 : 0.95, 0, 0);
      if (fall) this.stepVoice(th, t + 0.075, g * THUMP_GAIN * 1.5, 0.72, 0, 0);
    }
  }

  /** One footstep layer: buffer -> low-pass (`lowpass` Hz; 0 = none) -> gain -> pan -> effects bus + footstep reverb send. */
  private stepVoice(b: AudioBuffer, when: number, g: number, r: number, lowpass: number, pan: number): void {
    const c = this.c;
    const src = c.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = r;
    const gn = c.createGain();
    gn.gain.value = g;
    if (lowpass > 0) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpass;
      src.connect(lp).connect(gn);
    } else src.connect(gn);
    let out: AudioNode = gn;
    if (pan !== 0) {
      const sp = c.createStereoPanner();
      sp.pan.value = pan;
      out = gn.connect(sp);
    }
    out.connect(this.stepDip);
    out.connect(this.stepDipWet);
    src.onended = () => out.disconnect();
    src.start(when);
  }

  /** A footstep buffer for a surface: real files win (sfx.footstep.<surface>[.2 ... .8]), else the synth bank. */
  private stepBuffer(surface: Surface): AudioBuffer | null {
    const assets = this.ctx_.assets;
    const base = AUDIO_IDS.footstep(surface);
    if (!assets.isPlaceholder(base) && assets.getAudio(base)) {
      let n = 1;
      while (n < MAX_STEP_VARIANTS && assets.getAudio(`${base}.${n + 1}`)) n++;
      const k = this.pickVariant(surface, n);
      const b = assets.getAudio(k === 0 ? base : `${base}.${k + 1}`);
      if (b) return b;
    }
    const bank = this.steps[surface];
    // the bank fills over the first few frames; the manifest placeholder covers that gap
    return bank.length ? bank[this.pickVariant(surface, bank.length)] : assets.getAudio(base);
  }

  /** Random variant, never the one just played. */
  private pickVariant(surface: Surface, n: number): number {
    if (n <= 1) return 0;
    let k = Math.floor(this.rand() * (n - 1));
    if (k >= this.lastVariant[surface]) k++;
    this.lastVariant[surface] = k;
    return k;
  }

  // ------------------------------------------------------------------ wading

  /**
   * Under the water steps: a looping drag whose level follows Leah's speed
   * through the water and swells mid-stride (legs pushing through), built the
   * first time she wades and parked at silence afterwards.
   */
  private updateWade(ctx: GameContext): void {
    const p = ctx.player;
    const inWater = p.state.surface === 'water' && p.state.grounded;
    const v = p.velocity;
    const speed = Math.hypot(v.x, v.z);
    const target = inWater ? Math.min(1, speed / WADE_SPEED_FULL) : 0;
    if (!this.wade) {
      if (target <= 0.01) return;
      this.wade = createWadeDrag(this.c);
      this.wade.output.connect(this.stepDip);
      this.wade.output.connect(this.stepDipWet);
    }
    if (target <= 0.001 && this.wadeLevel <= 0.001) return;
    this.wadeLevel = target;
    // mid-stride = between footfalls: |sin| of the gait phase peaks halfway through each step
    const surge = Math.abs(Math.sin(p.gaitPhase));
    this.wade.set(target, surge, this.c.currentTime);
  }

  // ------------------------------------------------------------------ breathing

  /** Follows PlayerController.breath: an inhale at each cycle start, an exhale at INHALE_FRACTION. */
  private updateBreathing(ctx: GameContext): void {
    const b = ctx.player.breath;
    const prev = this.lastBreathPhase;
    const ph = b.phase;
    this.lastBreathPhase = ph;

    const winded = ctx.player.state.winded;
    if (winded && !this.wasWinded) this.bodyCaption(ctx, AUDIO_IDS.windedCaption);
    // she has her breath back: one long, audible recovery exhale says "you can run again"
    // (it replaces the regular breaths it overlaps, so it never smears into a double exhale)
    if (!winded && this.wasWinded) {
      const t = this.c.currentTime + 0.02;
      this.breathe(ctx, 'out', RECOVERY_BREATH.duration, RECOVERY_BREATH.intensity, t);
      this.breathHoldUntil = t + RECOVERY_BREATH.duration * 0.85;
    }
    this.wasWinded = winded;

    // heavy breathing is captioned once per rise (deaf players also get the screen darkening)
    if (this.hardBreathArmed && b.intensity >= BREATH_HARD_AT && !winded) {
      this.hardBreathArmed = false;
      this.bodyCaption(ctx, AUDIO_IDS.hardBreathCaption);
    } else if (!this.hardBreathArmed && b.intensity < BREATH_HARD_REARM) this.hardBreathArmed = true;

    if (b.intensity < 0.05) return; // calm: no audible breath. Silence is a tool.
    if (this.c.currentTime < this.breathHoldUntil) return;
    const inhaleStart = ph < prev; // wrapped
    const exhaleStart = prev < INHALE_FRACTION && ph >= INHALE_FRACTION;
    if (!inhaleStart && !exhaleStart) return;
    const period = 1 / b.rate;
    const kind = inhaleStart ? 'in' : 'out';
    const dur = inhaleStart ? INHALE_FRACTION * period * 0.95 : (1 - INHALE_FRACTION) * period * 0.8;
    this.breathe(ctx, kind, dur, b.intensity, this.c.currentTime + 0.005);
  }

  /** A caption of her body's (breath): dropped while words are up, at most one every BODY_CAPTION_GAP s. */
  private bodyCaption(ctx: GameContext, id: string): void {
    const d = ctx.dialogue;
    if (d && (d.currentOn('main') !== null || d.currentOn('phone') !== null)) return;
    const now = this.c.currentTime;
    if (this.bodyCaptionAt >= 0 && now - this.bodyCaptionAt < BODY_CAPTION_GAP) return;
    this.bodyCaptionAt = now;
    this.caption(id);
  }

  /** One breath: a real recording if supplied (fitted to the length within a natural range), else the synth. */
  private breathe(ctx: GameContext, kind: 'in' | 'out', dur: number, intensity: number, when: number): void {
    const assetId = kind === 'in' ? AUDIO_IDS.breathIn : AUDIO_IDS.breathOut;
    const asset = ctx.assets.isPlaceholder(assetId) ? null : ctx.assets.getAudio(assetId);
    if (asset) {
      const rate = THREE.MathUtils.clamp(asset.duration / dur, 0.8, 1.25);
      this.playBuffer(asset, 'sfx', false, { volume: 0.12 + 0.88 * Math.pow(intensity, 1.1), rate, noCaption: true }, this.breathOut);
      return;
    }
    scheduleBreath(this.c, this.breathIn, this.breathNoise, when, { kind, duration: dur, intensity, random: this.rand });
  }

  // ------------------------------------------------------------------ captions

  /**
   * Show the caption for a sound id (subtitles.json "captions"), honouring
   * oncePerScene and cooldown, with its priority (subtitles.json, or `priority` to
   * override: a scene knows when a sound is a threat). play() calls this
   * itself unless noCaption; scenes call it directly to caption a sound on
   * demand. The HUD never stacks the same text twice (it extends it, on game
   * time, so a pause never uses a caption up).
   */
  /** Take the caption of sound `id` down now, if it is up (a sound the scene cut short without its handle). */
  uncaption(id: string): void {
    const cap = this.ctx_.data.subtitles.captions[id];
    if (cap) this.ctx_.hud.dropCaption(cap.text);
  }

  caption(id: string, priority?: CaptionPriority): (() => void) | null {
    const cap = this.ctx_.data.subtitles.captions[id];
    if (!cap) return null;
    if (cap.oncePerScene) {
      if (this.captionedThisScene.has(id)) return null;
      this.captionedThisScene.add(id);
    }
    if (cap.cooldown) {
      // a sound that recurs (a child's giggle): captioned once per `cooldown` s of game time, not every time
      const last = this.captionLast.get(id);
      if (last !== undefined && this.captionClock - last < cap.cooldown) return null;
      this.captionLast.set(id, this.captionClock);
    }
    return this.ctx_.hud.showCaption(cap.text, cap.seconds, { priority: priority ?? cap.priority });
  }
}

/**
 * Cancel pending automation and ramp linearly from the current value (click-free, interruptible).
 * Round 8: no cancelAndHoldAtTime here. In Chromium, cancelAndHoldAtTime + linearRamp called every
 * frame (a figure's static following Leah's distance) intermittently re-starts the ramp from near
 * zero: the static's gain sawtoothed between ~10 % and 100 % of its target several times a second,
 * which flattened and dented the threat curve. Holding the value read on the main thread
 * (at most one render quantum old) and ramping from it is exact enough and never glitches.
 */
function ramp(p: AudioParam, to: number, t: number, sec: number): void {
  const cur = p.value;
  p.cancelScheduledValues(t);
  p.setValueAtTime(cur, t);
  p.linearRampToValueAtTime(to, t + sec);
}

/** Fade seconds from AudioHandle.stop()'s argument. */
function stopFade(f: number | StopOptions | undefined): number {
  return typeof f === 'number' ? f : (f?.fade ?? 0);
}

/** Cancel pending automation and glide exponentially (time constant `tau`) from the current value: smooth, no corners. */
function glide(p: AudioParam, to: number, t: number, tau: number): void {
  const cur = p.value;
  if (typeof p.cancelAndHoldAtTime === 'function') p.cancelAndHoldAtTime(t);
  else {
    p.cancelScheduledValues(t);
    p.setValueAtTime(cur, t);
  }
  p.setTargetAtTime(to, t, Math.max(0.001, tau));
}

/**
 * Breath soft clip: y = T tanh(x / T), T = 0.25 (unity below ~0.1, a ceiling
 * of 0.25 before BREATH_GAIN: ~-8 dBFS at most however hard she gasps).
 */
const BREATH_CLIP_CURVE = (() => {
  const n = 2048;
  const T = 0.25;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = T * Math.tanh(x / T);
  }
  return c;
})();

/** A TV / radio set speaker's band (Hz): what a small cabinet speaker reproduces (tvChain). */
export const TV_BAND = { low: 250, high: 5000 } as const;
/** The set amplifier's saturation: tanh at TV_DRIVE, normalised; TV_MAKEUP brings a quiet signal back to unity. */
const TV_DRIVE = 1.6;
const TV_MAKEUP = Math.tanh(TV_DRIVE) / TV_DRIVE;
const TV_CURVE = (() => {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * TV_DRIVE) / Math.tanh(TV_DRIVE);
  }
  return c;
})();

/** A phone's loudspeaker lying in the room (handsetChain): what a 15 mm driver gives back (Hz). */
export const HANDSET_BAND = { low: 420, high: 4000 } as const;
/**
 * The loudspeaker's clip (handsetChain): linear up to HANDSET_KNEE (a voice at the line's level
 * passes untouched), then rounding hard into HANDSET_CEIL: a loud signal (1.6's impact, the
 * burst) squares off and crackles as a cheap phone speaker does. Unity make-up.
 */
const HANDSET_KNEE = 0.3;
const HANDSET_CEIL = 0.46;
const HANDSET_MAKEUP = 1;
const HANDSET_CURVE = (() => {
  const n = 2048;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= HANDSET_KNEE ? a : HANDSET_KNEE + (HANDSET_CEIL - HANDSET_KNEE) * Math.tanh((a - HANDSET_KNEE) / (HANDSET_CEIL - HANDSET_KNEE));
    c[i] = x < 0 ? -y : y;
  }
  return c;
})();

/** Soft clip for the phone earpiece. */
const PHONE_CURVE = (() => {
  const n = 1024;
  const c = new Float32Array(n);
  const drive = 2.2;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * drive) / Math.tanh(drive);
  }
  return c;
})();

const _v = new THREE.Vector3();
const _f = new THREE.Vector3();
