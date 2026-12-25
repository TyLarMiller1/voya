import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import type { Vector3 } from 'three';
import type { AudioHandle } from '../audio/AudioSystem';
import type { DialogueChoice, DialogueLine, DialogueSequence, PhoneRing } from '../data/schema';
import type { Typing } from '../ui/Hud';
import { keyLabel, padGlyphGeneration, padLabel } from '../ui/keyLabel';
import { ChoiceState, defaultChoice, visibleChoices, type ChoiceNav } from './choiceLogic';

/**
 * Voice files found in public/assets/audio/voice/ at build (or dev-server
 * start) time, by line id. Injected by vite.config.ts (`define`); undefined
 * under unit tests.
 */
declare const __VOICE_FILES__: Record<string, string> | undefined;

/**
 * Two independent dialogue channels:
 *  - 'main': spoken lines in the room, examine lines, scripted scenes.
 *  - 'phone': a phone call (a sequence with `phoneCall` plays here by
 *    default). Peter keeps talking while Leah walks, looks and examines.
 */
export type DialogueChannel = 'main' | 'phone';
export const DIALOGUE_CHANNELS: readonly DialogueChannel[] = ['main', 'phone'];

export interface PlayOptions {
  /** Channel to play on (default: 'phone' for a phoneCall sequence, else 'main'). */
  channel?: DialogueChannel;
  /**
   * Start at this line of the sequence (its id) instead of the first: a restore resuming a call
   * cut short by a save (a call still rings and picks up first). Unknown id: from the start, warned.
   */
  fromLine?: string;
}

export interface PlayLineOptions {
  /** Channel to play on (default 'main'). */
  channel?: DialogueChannel;
  /** Lock Leah's input while the line plays (default false: a cutscene holds its own lock). */
  lockInput?: boolean;
}

/**
 * 'ring': an incoming call waits for Phone; 'missed': it rang out, Phone
 * calls back; 'dialing': the ring-back of that call; 'pickup': connected,
 * the open line before the first word.
 */
type Phase = 'loading' | 'ring' | 'missed' | 'dialing' | 'pickup' | 'next' | 'delay' | 'wait' | 'line' | 'choice' | 'done';

/** A phone call's ring settings with every default filled in. */
interface RingSpec {
  pattern: readonly number[];
  maxRings: number;
  pickup: number;
  callBack: number;
  volume: number;
}

/** One playing sequence. Everything about it lives here, so a new play() can never touch an old one. */
interface Run {
  channel: DialogueChannel;
  /** Generation token: the run is live only while run.gen === DialogueSystem.gens[channel]. */
  gen: number;
  id: string;
  seq: DialogueSequence;
  /** Index of the next line to consider. */
  index: number;
  phase: Phase;
  /** Game seconds left in the current phase (delay, waitFor timeout, line). */
  t: number;
  line: DialogueLine | null;
  removeSub: (() => void) | null;
  voice: AudioHandle | null;
  /** waitFor satisfied by an event or trigger. */
  waitDone: boolean;
  waitOff: (() => void) | null;
  /**
   * Ring bursts sounding or scheduled on the audio clock while a `ring` call
   * waits to be answered (or the ring-back of a call-back): at most two (the
   * one ringing, the next one already scheduled).
   */
  bursts: AudioHandle[];
  /** AudioContext time read at the last ring step (-1: the game clock drove it, or not started). */
  clockAt: number;
  /** Seconds until the ring cycle already scheduled completes (Infinity: none pending). */
  cycleIn: number;
  /** The last ring cycle before MISSED is scheduled: nothing more is. */
  ringLast: boolean;
  /** The phone panel is held off screen (a cutscene owns the frame). */
  panelHeld: boolean;
  /** Ring settings of a phone call (null: not a phone call). */
  spec: RingSpec | null;
  /** Step of the ring pattern sounding (even = a burst, odd = quiet; -1 = before the first). */
  ringStep: number;
  /** Whole ring cycles heard so far. */
  rings: number;
  /** Seconds of ring-back left before a called-back caller picks up ('dialing'). */
  dialT: number;
  /** The ring is held (a cutscene holds the player): silent, the count frozen. */
  ringHeld: boolean;
  /** Remover of the "[Phone ringing]" caption, up for as long as it rings. */
  ringCaption: (() => void) | null;
  /** Input device the ANSWER / REDIAL hint was labelled for (null: no hint up): a device change relabels it. */
  hintDevice: 'kbm' | 'gamepad' | null;
  /** padGlyphGeneration() the hint was labelled at (PAD BUTTONS changed: relabel). */
  hintGen: number;
  /** The open line's hiss under a connected call. */
  hiss: AudioHandle | null;
  /** This run disabled player input (sequence lockInput). */
  locked: boolean;
  /** This run holds the speech duck on the effects bus (a spoken line is up). */
  ducking: boolean;
  /** A long line's subtitle pages (subtitlePages) and the line time each one ends at; empty for a one-page line. */
  pages: string[];
  pageEnds: number[];
  /** Page on screen, and the line's whole time (run.t counts it down). */
  page: number;
  lineSecs: number;
  /** The line is read, not heard: it types on. */
  typed: boolean;
  /** The open choice point (phase 'choice'): its state and the options it offers; null otherwise. */
  choice: ChoiceState | null;
  choiceOpts: DialogueChoice[];
  /** Device and pad-glyph generation the plate's key boxes were drawn for (a change relabels them). */
  choiceDevice: 'kbm' | 'gamepad' | null;
  choiceGen: number;
  /** The plate is held off screen (a cutscene owns the frame). */
  choiceHeld: boolean;
  resolve: (completed: boolean) => void;
}

/** A subtitle longer than this is shown in pages (about two lines of the bottom band at the default size). */
export const SUBTITLE_PAGE_CHARS = 80;

/**
 * Split a long line's subtitle into pages for reading: whole sentences, packed greedily
 * up to `max` characters; a sentence longer than that breaks at its commas, then at the
 * word nearest its middle. The words and their order are the line's (word for word);
 * only the plate changes. A short line is one page. DialogueSystem shows each page for
 * its share of the line's time, by length (Unreal: the subtitle widget's paging).
 */
export function subtitlePages(text: string, max = SUBTITLE_PAGE_CHARS): string[] {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return [t];
  const split = (s: string, re: RegExp): string[] => s.split(re).map((x) => x.trim()).filter(Boolean);
  const units: string[] = [];
  for (const sentence of split(t, /(?<=[.!?…]["”']?)\s+/)) {
    if (sentence.length <= max) {
      units.push(sentence);
      continue;
    }
    for (const part of split(sentence, /(?<=,)\s+/)) {
      if (part.length <= max) {
        units.push(part);
        continue;
      }
      const words = part.split(' ');
      let i = 0;
      let half = '';
      while (i < words.length - 1 && (half ? half.length + 1 : 0) + words[i].length <= part.length / 2) half = half ? `${half} ${words[i++]}` : words[i++];
      if (!half) half = words[i++];
      units.push(half, words.slice(i).join(' '));
    }
  }
  const pages: string[] = [];
  for (const u of units) {
    const last = pages.length - 1;
    if (last >= 0 && pages[last].length + 1 + u.length <= max) pages[last] += ' ' + u;
    else pages.push(u);
  }
  return pages;
}

/** Asset id of one ring burst of an incoming call (phoneCall.ring); its caption is subtitles.json's. */
export const RING_SOUND = 'sfx.phone.ring';
/** The handset picking up (answer), or the far end picking up (call-back, through the earpiece). */
export const PICKUP_SOUND = 'sfx.phone.pickup';
/** The open line's hiss, looped under a connected call on the voice bus (phone filter). */
export const LINE_SOUND = 'amb.phone.line';
/** Level of the line hiss (the voice bus, so speech never ducks it). */
const LINE_VOLUME = 0.07;
/** The handset put down at the end of a call (PICKUP_SOUND, a touch softer than the pickup). */
const HANGUP_VOLUME = 0.7;
/** Ring-back level in the earpiece, relative to the ring (phone filter): the bell itself, when no RINGBACK_SOUND exists. */
const RINGBACK_VOLUME = 0.3;
/**
 * The ring-back heard in the earpiece while a call-back connects (a quiet 400 + 450 Hz
 * dual tone, ~-32 dBFS at the output through the phone chain; it was the
 * room's bell at full level). Played at ring.volume, in the ring's pattern.
 */
export const RINGBACK_SOUND = 'sfx.phone.ringback';
/**
 * The words typing on: a soft click every few letters (Hud TYPE_TICK) on the voice bus, a hair
 * different each time, a little lower or higher by speaker. What is heard of every line while
 * VOICE ACTING is off (the default), and of a line with no recording. The owner: let the player
 * read them out.
 */
export const TYPE_SOUND = 'ui.type';
const TYPE_VOLUME = 0.5;
/** Letters a second. */
export const TYPE_CPS = 36;
/** A read line's time: long enough to say it aloud, a beat to start and a letter rate to speak at. */
export const READ_BEAT = 1.2;
export const READ_CPS = 14.5;
/** A press moves a read line on only once it has been up this long (the press that began it never does). */
const READ_SKIP_AFTER = 0.3;
/** Every sound DialogueSystem itself plays (not a line's voice): preloaded once in init() and global (Unreal: always-loaded Sound Waves). */
export const DIALOGUE_SOUNDS: readonly string[] = [TYPE_SOUND, RING_SOUND, RINGBACK_SOUND, PICKUP_SOUND, LINE_SOUND];
/** The dialogue anchor: a voiced line's integrated loudness at the output, default volumes (LUFS). */
export const DIALOGUE_ANCHOR_LUFS = -17;
/**
 * A broadcast line (`"delivery": "broadcast"`, not phone): the voice of a TV or radio in the
 * room, not a person beside Leah. It plays through the set's speaker (AudioSystem tvChain:
 * TV_BAND 250 Hz-5 kHz, cabinet resonance, saturation), placed at `broadcastSource` (a scene
 * sets it to its set's screen; 2D without one) with BROADCAST_REF_DISTANCE, a room send of
 * BROADCAST_SEND, at BROADCAST_VOLUME x the line's level, and it does not hold the speech
 * duck (it is part of the room, like its bed). Levelled 5-6 LU under the dialogue anchor
 * at the listener's usual distance (1.1's anchor was mixed as loud as Leah,
 * I -17.8 vs -15.9; now ~-22.5 from the couch). Subtitles are unchanged.
 */
export const BROADCAST_VOLUME = 0.27;
export const BROADCAST_REF_DISTANCE = 2;
export const BROADCAST_SEND = 0.32;
/**
 * A speakerphone call (`phoneCall.speaker`, 1.5 / 1.6): the phone lies in the room at
 * `speakerSource` and the caller's voice comes out of its loudspeaker (AudioSystem
 * handsetChain), 3D at the phone with SPEAKER_REF_DISTANCE and a gentle SPEAKER_ROLLOFF (a
 * small room: he stays intelligible from the window, a few dB down), a room send of
 * SPEAKER_SEND (the speaker excites the room; the earpiece does not). SPEAKER_VOLUME levels
 * the far voice a little under the anchor from the couch (1.6 m: measured at the output, a
 * placeholder line I -17.6 / M -14.9, Leah's own lines -15.6..-18), the open line at
 * SPEAKER_LINE_VOLUME. Leah's own lines are spoken in the room,
 * dry and 2D, as any live line. Unreal: the phone actor's Audio Component (attenuation
 * Inverse, falloff as here), Sound Class "Diegetic_Phone".
 */
export const SPEAKER_VOLUME = 0.6;
export const SPEAKER_REF_DISTANCE = 1.6;
export const SPEAKER_ROLLOFF = 0.55;
export const SPEAKER_SEND = 0.22;
const SPEAKER_LINE_VOLUME = 0.11;
/** The speakerphone's ring in the room: the phone's own ringer at the phone, a little room on it. */
const SPEAKER_RING_REF = 1.4;
/** Default ring: a double ring (0.4 on, 0.2 off, 0.4 on, 2 s quiet), as a UK / European handset rings. */
export const DEFAULT_RING_PATTERN: readonly number[] = [0.4, 0.2, 0.4, 2.0];
/** Seconds from the pickup click to the first line (the line opening: a breath before the voice). */
export const DEFAULT_PICKUP = 0.5;
/** Audio clock: the first burst is scheduled this far ahead of the frame that starts the ring (never late). */
const RING_LEAD = 0.03;
/** Audio clock: ring bursts are scheduled up to this far ahead (longer than any frame the game expects). */
const RING_LOOKAHEAD = 0.12;
/**
 * After a resume whose AudioContext has not started running yet (a pad press
 * is not a gesture: resume() may wait), the ring is held like a cutscene holds
 * it, so no burst queues on the suspended context and they never all sound at
 * once when it runs. Past this much game time it rings on the game clock
 * anyway (caption and hint, bursts not played while the context is stopped),
 * so a call is never blocked by a context that waits for a gesture.
 */
export const RING_AUDIO_GRACE = 1.5;
/** Seconds of ring-back before a called-back caller picks up. */
export const DEFAULT_CALL_BACK = 2.4;
/**
 * Speech ducking holds through a pause shorter than this between two spoken
 * lines of one sequence (a short delay), instead of letting the effects bus
 * swell back for a moment and drop again (pumping).
 */
export const DUCK_GAP_HOLD = 1.5;

/** phoneCall.ring with the defaults filled in (null: the call does not ring). */
export function ringSpec(ring: boolean | PhoneRing | undefined): RingSpec | null {
  if (!ring) return null;
  const r: PhoneRing = ring === true ? {} : ring;
  return {
    pattern: r.pattern && r.pattern.length >= 2 ? r.pattern : DEFAULT_RING_PATTERN,
    maxRings: r.maxRings ?? Infinity,
    pickup: r.pickup ?? DEFAULT_PICKUP,
    callBack: r.callBack ?? DEFAULT_CALL_BACK,
    volume: r.volume ?? 1,
  };
}

const LOCK_OWNERS: Record<DialogueChannel, string> = { main: 'dialogue:main', phone: 'dialogue:phone' };
/** Duck owner of the hold between two cutscene lines (see 'Speech ducking'). */
const GAP_OWNERS: Record<DialogueChannel, string> = { main: 'dialogue:main:gap', phone: 'dialogue:phone:gap' };
function lockOwner(channel: DialogueChannel): string {
  return LOCK_OWNERS[channel];
}

/** Seconds of silence held after a voiced line before the next one. */
const VOICE_TAIL = 0.25;

/**
 * Plays dialogue.json sequences as voiced lines with subtitles.
 *
 * Timing runs on game time from update(dt), never setTimeout: the game only
 * updates systems while playing or in a cutscene, so pausing (menu, hidden
 * tab) freezes dialogue exactly where it is, and audio.pause() holds the voice.
 *
 * Channels: 'main' and 'phone' (DialogueChannel) each play one sequence at
 * a time, independently. A phone call (phoneCall sequence, channel 'phone'
 * by default) keeps going while Leah examines things or a room line plays
 * on 'main'; both subtitles can be up at once (the caption stack keeps two
 * lines). `play(id, { channel })` picks the channel explicitly.
 *
 * Preemption, per channel: play() replaces whatever is playing on ITS
 * channel. The old run is cancelled (its promise resolves false, its
 * subtitle and voice stop) before the new one starts, and every callback
 * checks its channel's generation token, so `stop(); play(b)` or
 * `play(a); play(b)` can never leave A running. stop() stops every channel;
 * stop(channel) just that one.
 *
 * Input lock: a sequence with `"lockInput": true` disables Leah's movement
 * and look while it plays: an owner-keyed lock (input.lock("dialogue:<channel>"),
 * released when it ends, is stopped or preempted). Locks held by others (a
 * cutscene, a scene) are untouched, so a dialogue ending never frees Leah early.
 * `inputLocked` is true meanwhile, and InteractionSystem refuses examines.
 *
 * Per line:
 *   `if`       skipped when the condition fails
 *   `delay`    seconds of game time before the line
 *   `waitFor`  { trigger | event | flag, timeout? }: hold until a scene trigger
 *              is entered, a "custom" event fires, or a flag turns true
 *              (timeout seconds = give up waiting and carry on)
 *   voice      line.voice ?? "voice.<line id>" from assets.json; if the manifest
 *              lacks it but public/assets/audio/voice/<line id>.ogg (or .mp3,
 *              .wav, .m4a) exists, that file is used with no JSON edit. Plays
 *              on the voice bus, through the phone filter for delivery "phone"
 *              (or phone: true, or a phoneCall sequence); delivery "broadcast"
 *              through a TV set's speaker at `broadcastSource`, under the
 *              anchor, without the speech duck (BROADCAST_VOLUME). The files are
 *              generated speech until the lines are recorded (tools/voices:
 *              generate.py, the cast in voices.json; -15 LUFS in the file = the
 *              anchor at the output); a scene's are decoded in prepareScene and
 *              the last scene's let go
 *   duration  voice length + a short tail, else line.duration, else a word-count formula
 *
 * Single lines: playLine(lineId, { channel }) plays ONE line of any sequence
 * by its id (a cutscene timeline's "line" event), on the same channels and
 * with the same preemption, voice, phone filter and subtitle as play(). The
 * line plays at once: its `if`, `delay` and `waitFor` belong to its
 * sequence and are ignored (the timeline does the timing).
 *
 * Phone calls (phoneCall): the panel shows the caller. With `ring` the call
 * first rings in `ring.pattern` (a real double ring by default: one burst of
 * `sfx.phone.ring` per "on" step) with "[Phone ringing]" captioned the whole
 * time it rings, until Phone (F / Y) answers, or for `ring.maxRings` cycles:
 * then it is missed (panel MISSED, `onMissed` actions) and Phone calls back
 * (CALLING, ring-back in the earpiece for `ring.callBack` s). While a cutscene
 * holds the player (state 'cutscene', or the shot held after its "scene"
 * event) the ring holds: silent, uncaptioned, the count frozen, Phone
 * ignored. On connect: the pickup click, the open line's hiss under the call
 * (voice bus, phone filter), `onAnswer` actions (e.g. the next objective),
 * and `ring.pickup` s of open line before the first word. When its last line
 * has played, Leah hangs up (the handset clack, softer) and `onEnd` actions
 * run (e.g. the call's objective completes); a call stopped or preempted
 * runs no onEnd. While a cutscene owns the frame the phone panel is held off
 * screen (Hud.setPhoneHeld), the call's state and clock kept. The ring
 * pattern runs on the audio clock (stepRing).
 *
 * Speakerphone (`phoneCall.speaker`, 1.5 and 1.6): the phone lies in the room at
 * `speakerSource` (the scene sets it). It rings there (3D), the pickup is her key at
 * the phone, the open line and the caller's lines come out of its loudspeaker
 * (AudioSystem handsetChain at the phone, SPEAKER_*), Leah's lines are spoken in the
 * room (live, no phone filter). `phoneCall.hangUp: false`: the far end drops the
 * line, so no handset sound when the last line has played (onEnd still runs).
 *
 * Speech ducking: held while a spoken line is up, and through a pause
 * shorter than DUCK_GAP_HOLD before the next spoken line of the sequence (a
 * short `delay`), so the room does not swell up between two lines; released
 * at once before a longer pause, a `waitFor` or a "sound" line. A cutscene
 * plays its lines one by one (playLine, one run each): when such a line ends
 * while the state is 'cutscene', the duck is held up to DUCK_GAP_HOLD more
 * (owner `dialogue:<channel>:gap`) and the next line on the channel takes it
 * over, so it never releases and re-grabs between two lines of a cut; the state leaving 'cutscene', a stop or a scene
 * exit lets it go.
 *
 * Progression lines (sequence `"progression": true`): the lines a scene's
 * progress waits on. While one plays on a channel, `progressionPlaying`
 * is true (InteractionSystem holds every prompt, so an examine or an
 * interactable's cutscene cannot cut it), and a play() of a non-progression
 * sequence on that channel waits for it to end (one waiting play per
 * channel: a newer one replaces it, which resolves false; stop() drops it).
 * playLine of a progression sequence's line is a progression run too. A
 * cutscene still stops 'main' (it owns the frame) and QUIT TO TITLE stops
 * everything, so scene code that awaits one must advance on `false` too.
 *
 * A sequence's `onEnd` (dialogue.json, not a phone call: those have
 * phoneCall.onEnd) runs its trigger actions when it ends: played through, or
 * cut short while the state is 'playing' or 'cutscene' (a stopped progression
 * line must never strand a scene's chain: 1.4's objectives), never when it is
 * stopped on the way out (QUIT TO TITLE, state 'paused'/'menu'). A playLine
 * run is one line, not the sequence: it runs none. Unreal: the row's OnEnd
 * actions, run by the dialogue subsystem on the sequence-end delegate.
 *
 * Choices (a line's `choices`: src/dialogue/choiceLogic.ts has the rules): when the line's time
 * is up the run enters phase 'choice'. The line's subtitle is held up and the choice plate comes
 * up under it (Hud.showChoices: number keys on the keyboard, the d-pad on a pad, the confirm key
 * of the device in use, relabelled when the device or the pad glyphs change). Movement is
 * locked as `dialogue:<channel>:choice` (look stays free; W S / the arrows / the d-pad / the
 * wheel move the focus; 1-3 pick at once; Interact, Enter, Space or a click picks the focused
 * one; a click on a row with the pointer free picks it), and the interaction prompt is held
 * (`choosing`). The pick sets the option's flags, emits `dialogue:choice { line, choice }`,
 * takes the plate down and goes on: to its `goto` line, into its `sequence` (the same run and
 * promise), or the next line. `choiceTimeout` picks the default by itself (no input); without
 * one the plate waits. Pause freezes it (game time) and re-arms it on resume (CHOICE_ARM: the
 * press that closed the pause card never picks); a cutscene holding the frame holds the plate
 * off screen with its timer frozen (on 'main' a cutscene's play() stops the run instead, as it
 * stops any line); a stop, a scene exit or QUIT TO TITLE takes it down and picks nothing.
 * Unreal: DT_DialogueChoices + the dialogue subsystem's choice state (OnChoice delegate).
 */
export class DialogueSystem implements System {
  private ctx!: GameContext;
  private gens: Record<DialogueChannel, number> = { main: 0, phone: 0 };
  private runs: Record<DialogueChannel, Run | null> = { main: null, phone: null };
  /**
   * Where broadcast lines come from (a TV's screen, world metres): set by the scene in
   * enter() (keep your own vector), null on scene exit (broadcast lines then play 2D,
   * still through the set's speaker chain).
   */
  broadcastSource: Vector3 | null = null;
  /**
   * Where a speakerphone call (`phoneCall.speaker`) is heard from: the phone lying in the room,
   * world metres. Set by the scene in enter() (keep your own vector), null on scene exit (a
   * speaker call then plays in the earpiece, as any call).
   */
  speakerSource: Vector3 | null = null;
  /** Game time the AudioContext has existed without running while the game is not paused (see RING_AUDIO_GRACE). */
  private audioStallT = 0;
  /** Seconds the gap duck is still held after a cutscene line ended, per channel (0: not held). */
  private gapT: Record<DialogueChannel, number> = { main: 0, phone: 0 };
  /** A non-progression play waiting for the progression run on its channel to end. */
  private waiting: Record<DialogueChannel, { id: string; seq: DialogueSequence; from?: number; resolve: (b: boolean) => void } | null> = { main: null, phone: null };

  init(ctx: GameContext): void | Promise<void> {
    this.ctx = ctx;
    // SUBTITLES toggled: off takes every plate down at once (Game clears the HUD), on brings back
    // what is still sounding: the line being spoken and a ringing call's "[Phone ringing]".
    ctx.events.on('settings:changed', ({ key }) => {
      if (key === 'subtitles') this.subtitlesChanged(!!ctx.settings?.get('subtitles'));
    });
    // a pause under an open choice plate: the press that resumes must never pick (CHOICE_ARM again)
    ctx.events.on('game:paused', () => {
      for (let c = 0; c < DIALOGUE_CHANNELS.length; c++) this.runs[DIALOGUE_CHANNELS[c]]?.choice?.rearm();
    });
    // Voices found on disk at build time: register them in the manifest so
    // AssetManager loads them like any other asset (and a 404 stays impossible).
    const found = typeof __VOICE_FILES__ === 'undefined' ? {} : __VOICE_FILES__;
    const manifest = ctx.assets.manifest.assets;
    for (const [lineId, src] of Object.entries(found)) {
      const id = `voice.${lineId}`;
      if (!manifest[id]) manifest[id] = { type: 'audio', src, bus: 'voice', placeholder: { kind: 'silence' } };
    }
    // The sounds any scene's dialogue may play, made once at boot (behind LOADING) and kept for
    // the session: AssetManager never frees audio buffers. A scene need not list them; before,
    // a scene that did not (P.1, P.2) synthesised one when its first line started, a
    // 45-120 ms stall in the middle of a cutscene.
    if (typeof ctx.assets.preload === 'function') {
      const ids = DIALOGUE_SOUNDS.filter((id) => ctx.assets.has(id));
      return ctx.assets.preload(ids).catch((e) => console.warn('[dialogue] preloading its sounds failed:', e));
    }
  }

  /** True while any channel plays. */
  get isPlaying(): boolean {
    return this.runs.main !== null || this.runs.phone !== null;
  }

  /** True while `channel` plays. */
  playing(channel: DialogueChannel): boolean {
    return this.runs[channel] !== null;
  }

  /** Id of the playing sequence ('main' first, else 'phone'), or null. */
  get current(): string | null {
    return (this.runs.main ?? this.runs.phone)?.id ?? null;
  }

  /** Id of the sequence playing on `channel`, or null. */
  currentOn(channel: DialogueChannel): string | null {
    return this.runs[channel]?.id ?? null;
  }

  /** Id of the line on screen ('main' first, else 'phone'), or null. */
  get currentLine(): string | null {
    for (const ch of DIALOGUE_CHANNELS) {
      const r = this.runs[ch];
      if (r?.phase === 'line' && r.line) return r.line.id;
    }
    return null;
  }

  /** True while a progression sequence plays on 'main' (InteractionSystem holds the prompts). */
  get progressionPlaying(): boolean {
    return !!this.runs.main?.seq.progression;
  }

  /** True while a choice plate waits for a pick on any channel (InteractionSystem holds its prompt). */
  get choosing(): boolean {
    return this.runs.main?.phase === 'choice' || this.runs.phone?.phase === 'choice';
  }

  /** Labels of the options offered on `channel` now (a choice plate is up), else null. */
  choicesOn(channel: DialogueChannel): string[] | null {
    const run = this.runs[channel];
    return run?.phase === 'choice' ? run.choiceOpts.map((o) => o.text) : null;
  }

  /**
   * Pick option `index` (0-based, of the options offered) of the choice plate up on `channel`
   * (default: whichever channel has one), as a click on its row would. Returns whether a choice
   * was open. For scene code and tools; the player picks with the plate's controls.
   */
  choose(index: number, channel?: DialogueChannel): boolean {
    for (let c = 0; c < DIALOGUE_CHANNELS.length; c++) {
      const ch = DIALOGUE_CHANNELS[c];
      if (channel && ch !== channel) continue;
      const run = this.runs[ch];
      if (run?.phase !== 'choice' || !run.choice || index < 0 || index >= run.choiceOpts.length) continue;
      run.choice.picked = index;
      this.pick(run, index);
      return true;
    }
    return false;
  }

  /** True while a lockInput sequence plays: Leah can't move, look or examine. */
  get inputLocked(): boolean {
    return !!(this.runs.main?.locked || this.runs.phone?.locked);
  }

  /** Subtitle time when no voice file exists. */
  static durationFor(line: DialogueLine): number {
    if (line.duration) return line.duration;
    const words = line.text.split(/\s+/).filter(Boolean).length;
    return Math.max(1.5, words * 0.35 + 0.6);
  }

  /**
   * How long a line is spoken for: its voice file's length when one is loaded (the generated or
   * recorded voice sets the line's time), else the reading time. What a jaw or a glance follows.
   */
  static spokenSeconds(line: DialogueLine, assets: { has(id: string): boolean; isPlaceholder(id: string): boolean; getAudio(id: string): { duration: number } | null }): number {
    const id = DialogueSystem.voiceId(line);
    const buf = assets.has(id) && !assets.isPlaceholder(id) ? assets.getAudio(id) : null;
    return buf && buf.duration > 0 ? buf.duration : DialogueSystem.durationFor(line);
  }

  /** Spoken lines play their recordings (SETTINGS, VOICE ACTING); off, they are read. */
  private get voiced(): boolean {
    return this.ctx.settings?.get?.('voices') !== false;
  }

  /**
   * How long a line is up when it is read, not heard: time to say it aloud. A cutscene's line
   * keeps its written time (the shots are cut to it).
   */
  static readSeconds(line: DialogueLine): number {
    return Math.max(DialogueSystem.durationFor(line), READ_BEAT + line.text.length / READ_CPS);
  }

  /** Asset id for a line's voice: explicit `voice`, else the line-id convention. */
  static voiceId(line: DialogueLine): string {
    return line.voice ?? `voice.${line.id}`;
  }

  /** The channel a sequence plays on by default: 'phone' for a phone call, else 'main'. */
  static channelFor(seq: DialogueSequence): DialogueChannel {
    return seq.phoneCall ? 'phone' : 'main';
  }

  /**
   * Play a sequence, preempting whatever plays on the same channel.
   * Resolves true when it finishes, false if it was stopped or preempted.
   */
  play(sequenceId: string, opts: PlayOptions = {}): Promise<boolean> {
    const seq = this.ctx.data.dialogue.sequences[sequenceId];
    if (!seq) {
      console.warn(`[dialogue] unknown sequence "${sequenceId}"`);
      return Promise.resolve(false);
    }
    let from = 0;
    if (opts.fromLine) {
      from = seq.lines.findIndex((l) => l.id === opts.fromLine);
      if (from < 0) {
        console.warn(`[dialogue] "${sequenceId}" has no line "${opts.fromLine}": playing from the start`);
        from = 0;
      }
    }
    return this.start(sequenceId, seq, opts.channel ?? DialogueSystem.channelFor(seq), from);
  }

  /**
   * Play one line by its id (from any sequence), preempting whatever plays
   * on the channel (default 'main'). Resolves true when the line has been
   * shown for its time, false if stopped or preempted (or unknown id).
   * The run's id (currentOn, dialogue:sequenceEnd) is the line id.
   */
  playLine(lineId: string, opts: PlayLineOptions = {}): Promise<boolean> {
    const seq = this.lineSequence(lineId, !!opts.lockInput);
    if (!seq) {
      console.warn(`[dialogue] unknown line "${lineId}"`);
      return Promise.resolve(false);
    }
    return this.start(lineId, seq, opts.channel ?? 'main');
  }

  /** One-line sequences for playLine, built once per line id (and lock choice). */
  private lineSeqs = new Map<string, DialogueSequence>();

  private lineSequence(lineId: string, lockInput: boolean): DialogueSequence | null {
    const key = lockInput ? `${lineId}#lock` : lineId;
    const cached = this.lineSeqs.get(key);
    if (cached) return cached;
    for (const seq of Object.values(this.ctx.data.dialogue.sequences)) {
      const line = seq.lines.find((l) => l.id === lineId);
      if (!line) continue;
      // the timeline does the timing: no condition, delay or wait; a phone call's line keeps the phone voice
      const single: DialogueLine = { ...line, if: undefined, delay: undefined, waitFor: undefined };
      if (seq.phoneCall && !single.delivery) single.phone = true;
      const out: DialogueSequence = { scene: seq.scene, lockInput, progression: seq.progression, lines: [single] };
      this.lineSeqs.set(key, out);
      return out;
    }
    return null;
  }

  private start(id: string, seq: DialogueSequence, channel: DialogueChannel, from = 0): Promise<boolean> {
    // a progression line on this channel is never cut by an ordinary play: that play waits for it
    if (!seq.progression && this.runs[channel]?.seq.progression) {
      this.waiting[channel]?.resolve(false);
      return new Promise<boolean>((resolve) => (this.waiting[channel] = { id, seq, from, resolve }));
    }
    return this.begin(id, seq, channel, from);
  }

  private begin(id: string, seq: DialogueSequence, channel: DialogueChannel, from = 0): Promise<boolean> {
    const sequenceId = id;
    // preempt what plays here; the gap duck stays for the new run's first line to take over. A play
    // waiting for a progression run goes on waiting when another progression run replaces it.
    const waiting = seq.progression ? this.waiting[channel] : null;
    this.waiting[channel] = null;
    this.stopChannel(channel, true);
    this.waiting[channel] = waiting;
    const gen = ++this.gens[channel];
    let resolve!: (b: boolean) => void;
    const done = new Promise<boolean>((r) => (resolve = r));
    const spec = seq.phoneCall ? (ringSpec(seq.phoneCall.ring) ?? ringSpec(true)) : null;
    const run: Run = {
      channel,
      gen,
      id: sequenceId,
      seq,
      index: from,
      phase: 'loading',
      t: 0,
      line: null,
      removeSub: null,
      pages: [],
      pageEnds: [],
      page: 0,
      lineSecs: 0,
      choice: null,
      choiceOpts: [],
      choiceDevice: null,
      choiceGen: 0,
      choiceHeld: false,
      voice: null,
      waitDone: false,
      waitOff: null,
      bursts: [],
      clockAt: -1,
      cycleIn: Infinity,
      ringLast: false,
      panelHeld: false,
      spec,
      ringStep: -1,
      rings: 0,
      dialT: 0,
      ringHeld: false,
      ringCaption: null,
      hintDevice: null,
      hintGen: 0,
      hiss: null,
      locked: false,
      ducking: false,
      typed: false,
      resolve,
    };
    this.runs[channel] = run;
    const ringing = !!seq.phoneCall?.ring;
    if (seq.phoneCall) {
      this.ctx.hud.showPhone(this.callerName(seq), ringing ? 'incoming' : 'connected');
      this.syncPanel(run);
    }
    if (seq.lockInput) {
      run.locked = true;
      this.ctx.input?.lock(lockOwner(channel));
    }

    // Load this sequence's voices first (usually none, or already cached), and a call's phone sounds.
    const ids = this.voiced ? seq.lines.map(DialogueSystem.voiceId) : [];
    if (seq.phoneCall) ids.push(RING_SOUND, RINGBACK_SOUND, PICKUP_SOUND, LINE_SOUND);
    const load = ids.filter((id) => this.ctx.assets.has(id));
    const ready = () => {
      if (!this.live(run) || run.phase !== 'loading') return;
      run.t = 0;
      if (ringing) {
        run.phase = 'ring';
        if (!this.ringHolds()) this.ringOn(run);
        else run.ringHeld = true;
      } else {
        run.phase = 'next';
        if (seq.phoneCall) this.connect(run, false);
      }
    };
    if (!load.length) ready();
    else void Promise.all(load.map((id) => this.ctx.assets.load(id))).then(ready, ready);
    return done;
  }

  /**
   * True while the player is not in charge, so a ringing phone must wait:
   * a cutscene holds the screen (or its shot after a "scene" event), or the
   * game is not in play.
   */
  private playerHeld(): boolean {
    const ctx = this.ctx;
    if (ctx.state !== undefined && ctx.state !== 'playing') return true;
    return !!ctx.cutscenes?.holdsPlayer;
  }

  /**
   * True while the AudioContext exists but is not running although the game
   * is not paused (a resume from a pad press waiting for a gesture), for at
   * most RING_AUDIO_GRACE s of game time (audioStallT, stepped in update()).
   */
  private audioStalled(): boolean {
    return this.audioStallT <= RING_AUDIO_GRACE && this.audioStopped();
  }

  /** The ring waits: the player is held (cutscene, not in play) or the audio clock has not started after a resume. */
  private ringHolds(): boolean {
    return this.playerHeld() || this.audioStalled();
  }

  /** True while an AudioContext exists that should run (game not paused) but does not. */
  private audioStopped(): boolean {
    const a = this.ctx.audio;
    const ac = a?.ctx;
    return !!ac && ac.state !== 'running' && !a.isPaused;
  }

  /**
   * True while a cutscene owns the frame (state 'cutscene', or its shot held
   * after a "scene" event): the phone panel steps off screen (an
   * INCOMING panel sat over the shot while the ring itself was held).
   */
  private cineHolds(): boolean {
    return this.ctx.state === 'cutscene' || !!this.ctx.cutscenes?.holdsPlayer;
  }

  /** Show or hold the phone panel of a call as the cutscene state asks (the call's state and clock are kept). */
  private syncPanel(run: Run): void {
    const held = this.cineHolds();
    if (held === run.panelHeld) return;
    run.panelHeld = held;
    this.ctx.hud.setPhoneHeld?.(held);
  }

  /** The ring (re)starts: the caption goes up for as long as it rings, the answer hint shows. */
  private ringOn(run: Run): void {
    run.ringHeld = false;
    run.ringStep = -1;
    const now = this.audioNow();
    run.t = now !== null ? RING_LEAD : 0;
    run.clockAt = now ?? -1;
    run.cycleIn = Infinity;
    run.ringLast = false;
    const cap = this.ctx.data.subtitles?.captions?.[RING_SOUND];
    if (cap && !run.ringCaption) run.ringCaption = this.ctx.hud.showCaption(cap.text, 3600, { priority: cap.priority });
    this.showHint(run, 'answer');
  }

  /** Show the ANSWER / REDIAL hint with the Phone key of the device in use (remembered, so a device change relabels it). */
  private showHint(run: Run, kind: 'answer' | 'callBack'): void {
    run.hintDevice = this.ctx.input?.lastDevice ?? 'kbm';
    run.hintGen = padGlyphGeneration();
    if (kind === 'answer') this.ctx.hud.setPhoneHint?.(this.answerKey());
    else this.ctx.hud.setPhoneHint?.(this.answerKey(), 'callBack');
  }

  /** Take the ANSWER / REDIAL hint down (only a phone call's run ever put it up). */
  private hideHint(run: Run): void {
    run.hintDevice = null;
    this.ctx.hud.setPhoneHint?.(null);
  }

  /** The player switched between keyboard/mouse and pad while the hint is up: show the other device's key. */
  private relabelHint(run: Run, kind: 'answer' | 'callBack'): void {
    if (run.hintDevice === null) return;
    const dev = this.ctx.input?.lastDevice ?? 'kbm';
    if (dev !== run.hintDevice || run.hintGen !== padGlyphGeneration()) this.showHint(run, kind);
  }

  /** SUBTITLES setting changed: drop the removers of plates Game took down, or re-show what still sounds. */
  private subtitlesChanged(on: boolean): void {
    const ctx = this.ctx;
    for (let c = 0; c < DIALOGUE_CHANNELS.length; c++) {
      const run = this.runs[DIALOGUE_CHANNELS[c]];
      if (!run) continue;
      if (!on) {
        run.removeSub?.();
        run.removeSub = null;
        run.ringCaption?.();
        run.ringCaption = null;
        continue;
      }
      if (run.phase === 'ring' && !run.ringHeld) {
        run.ringCaption?.(); // a no-op remover if the ring started while subtitles were off
        run.ringCaption = null;
        const cap = ctx.data.subtitles?.captions?.[RING_SOUND];
        if (cap) run.ringCaption = ctx.hud.showCaption(cap.text, 3600, { priority: cap.priority });
      }
      if (run.phase === 'line' && run.line) {
        run.removeSub?.(); // a no-op remover from while subtitles were off
        run.removeSub = this.showLine(run.line, run.t + 1, run.pages[run.page]);
      }
      if (run.phase === 'choice' && run.line) {
        run.removeSub?.();
        run.removeSub = this.showLine(run.line, 3600, run.pages.length ? run.pages[run.pages.length - 1] : undefined);
      }
    }
  }

  /** Put a line's subtitle (or a scripted sound line's caption) up for `secs`; returns its remover. */
  private showLine(line: DialogueLine, secs: number, page?: string, type?: Typing): () => void {
    const ctx = this.ctx;
    if (line.type === 'sound') return ctx.hud.showCaption(line.text, secs, true);
    const speakerId = line.speaker;
    const speaker = speakerId ? (ctx.data.dialogue.speakers[speakerId]?.name ?? speakerId) : null;
    return ctx.hud.showSubtitle(speaker, page ?? line.text, secs, type);
  }

  /** How a read line types on: quick enough to be all up well inside its page's time. */
  private typing(run: Run): Typing | undefined {
    if (!run.typed || run.line!.type === 'sound') return undefined;
    const ctx = this.ctx;
    const from = run.page > 0 ? run.pageEnds[run.page - 1] : 0;
    const secs = (run.pages.length ? run.pageEnds[run.page] : run.lineSecs) - from;
    const len = (run.pages[run.page] ?? run.line!.text).length;
    let hash = 0;
    for (const ch of run.line!.speaker ?? '') hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const rate = 0.9 + (hash % 5) * 0.05;
    return {
      cps: Math.max(TYPE_CPS, len / Math.max(0.3, secs * 0.6)),
      tick: () => void ctx.audio.play(TYPE_SOUND, { bus: 'voice', noCaption: true, volume: TYPE_VOLUME, rate }),
    };
  }

  /**
   * Interact, with nothing in reach to use, moves a read line on: first all its words are up,
   * then its page, then the line. Never in a cutscene (there a hold skips it).
   */
  private readOn(run: Run): void {
    const ctx = this.ctx;
    if (ctx.state !== 'playing' || run.lineSecs - run.t < READ_SKIP_AFTER || ctx.interaction?.target || !ctx.input?.wasPressed?.('interact')) return;
    if (ctx.hud.finishTyping?.()) return;
    run.t = run.pages.length ? run.lineSecs - run.pageEnds[run.page] : 0;
  }

  /** The ring stops (answered, missed, held, stopped): the bursts (scheduled ones too), its caption and the hint go. */
  private ringOff(run: Run, fade = 0.03): void {
    this.stopBursts(run, fade);
    run.ringCaption?.();
    run.ringCaption = null;
    if (run.spec) this.hideHint(run);
  }

  /** Stop every ring burst of the call, the scheduled ones too (a burst not started yet stays silent). */
  private stopBursts(run: Run, fade: number): void {
    for (let i = 0; i < run.bursts.length; i++) run.bursts[i].stop(fade);
    run.bursts.length = 0;
  }

  /** The audio clock (AudioContext time) while the context runs, else null (the game clock drives the ring). */
  private audioNow(): number | null {
    const ac = this.ctx.audio?.ctx;
    return ac && ac.state === 'running' ? ac.currentTime : null;
  }

  /**
   * Advance the ring pattern: a burst on every even step, quiet on odd ones.
   * Returns true on the frame a whole cycle has been heard. `earpiece`: the
   * ring-back of a call-back (quiet, through the phone filter, uncaptioned).
   *
   * Audio clock: while the AudioContext runs, the steps are
   * timed by its clock and each burst is scheduled at its exact step time
   * (PlayOptions.at / until), up to RING_LOOKAHEAD s ahead, so the pattern
   * never jitters with the frame rate (at 23 fps a frame-stepped ring was
   * +-40 ms off). The context is suspended while the game pauses, so the
   * pattern freezes with it. Without a running context (before the first
   * gesture, unit tests) game time steps it, burst on the frame.
   */
  private stepRing(run: Run, dt: number, earpiece: boolean): boolean {
    const spec = run.spec!;
    const pattern = spec.pattern;
    const now = this.audioNow();
    // time since the last step: the audio clock's own when it ran both times, else the frame's
    const elapsed = now !== null && run.clockAt >= 0 ? Math.max(0, now - run.clockAt) : dt;
    run.clockAt = now ?? -1;
    run.t -= elapsed;
    run.cycleIn -= elapsed;
    const ahead = now !== null ? RING_LOOKAHEAD : 0;
    // a long frame (a hitch, a hidden tab) may pass several steps: never more than a cycle's worth
    for (let guard = 0; guard <= pattern.length && run.t <= ahead && !run.ringLast; guard++) {
      run.ringStep++;
      if (run.ringStep >= pattern.length) {
        run.ringStep = 0;
        run.cycleIn = Math.max(0, run.t); // that cycle is heard once its last quiet step has passed
        // the cycle that rings the call out: schedule nothing after it
        if (!earpiece && run.rings + 1 >= spec.maxRings) {
          run.ringLast = true;
          break;
        }
      }
      const len = pattern[run.ringStep];
      // a burst whose step already passed (a long frame) is skipped, never stacked
      // (never onto a context that is not running: those bursts would all sound at once when it starts)
      const ringBack = earpiece && this.ctx.assets.has(RINGBACK_SOUND);
      if (run.ringStep % 2 === 0 && run.t + len > 0 && (ringBack || this.ctx.assets.has(RING_SOUND)) && !this.audioStopped()) {
        const vol = spec.volume * (earpiece && !ringBack ? RINGBACK_VOLUME : 1);
        const at = now !== null ? now + Math.max(0, run.t) : undefined;
        // drop bursts already over (keep the array at the one ringing + the one scheduled)
        if (run.bursts.length >= 2) run.bursts.shift()!.stop(0.02);
        // a speakerphone rings where it lies (and its ring-back comes out of its loudspeaker)
        const spk = this.speakerOf(run.seq);
        run.bursts.push(
          this.ctx.audio.play(ringBack ? RINGBACK_SOUND : RING_SOUND, {
            volume: vol,
            noCaption: true,
            phone: earpiece && !spk,
            handset: earpiece && !!spk,
            bus: earpiece ? 'voice' : undefined,
            position: spk ?? undefined,
            refDistance: spk ? SPEAKER_RING_REF : undefined,
            rolloff: spk ? SPEAKER_ROLLOFF : undefined,
            at,
            until: now !== null ? now + run.t + len : undefined,
          }),
        );
      } else if (run.ringStep % 2 === 1 && now === null) {
        // game clock: cut the burst at the end of its "on" step (the audio clock schedules the cut)
        const b = run.bursts.pop();
        b?.stop(0.02);
      }
      run.t += len;
    }
    if (run.cycleIn <= 0) {
      run.cycleIn = Infinity;
      return true;
    }
    return false;
  }

  /**
   * The call connects (answered, called back, or a call that never rang):
   * the pickup click, the open line's hiss, onAnswer actions; a call that
   * rang waits ring.pickup s of open line before the first word.
   */
  private connect(run: Run, pickedUp: boolean, earpiece = false): void {
    const ctx = this.ctx;
    const call = run.seq.phoneCall!;
    ctx.hud.showPhone(this.callerName(run.seq), 'connected');
    const spk = this.speakerOf(run.seq);
    if (spk) {
      // on speaker: her thumb on the key at the phone, the open line out of its loudspeaker
      if (pickedUp && ctx.assets.has(PICKUP_SOUND)) ctx.audio.play(PICKUP_SOUND, { noCaption: true, position: spk, refDistance: SPEAKER_RING_REF, volume: HANGUP_VOLUME });
      if (!run.hiss && ctx.assets.has(LINE_SOUND))
        run.hiss = ctx.audio.play(LINE_SOUND, { bus: 'voice', handset: true, position: spk, refDistance: SPEAKER_REF_DISTANCE, rolloff: SPEAKER_ROLLOFF, reverb: SPEAKER_SEND, loop: true, volume: SPEAKER_LINE_VOLUME, fadeIn: 0.15, noCaption: true });
    } else {
      if (pickedUp && ctx.assets.has(PICKUP_SOUND)) ctx.audio.play(PICKUP_SOUND, { noCaption: true, phone: earpiece, bus: earpiece ? 'voice' : undefined });
      if (!run.hiss && ctx.assets.has(LINE_SOUND)) run.hiss = ctx.audio.play(LINE_SOUND, { bus: 'voice', phone: true, loop: true, volume: LINE_VOLUME, fadeIn: 0.15, noCaption: true });
    }
    if (call.onAnswer?.length) ctx.triggers?.run?.(call.onAnswer);
    if (!this.live(run)) return; // an action replaced this call
    if (pickedUp && run.spec && run.spec.pickup > 0) {
      run.phase = 'pickup';
      run.t = run.spec.pickup;
    } else run.phase = 'next';
  }

  /** The Phone key (or pad button, after the pad was used) as the ringing panel shows it. */
  private answerKey(): string {
    const ctx = this.ctx;
    if (!ctx.settings) return '';
    return ctx.input?.lastDevice === 'gamepad' ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('phone')) : keyLabel(ctx.settings.binding('phone'));
  }

  /** A phone call's caller as the panel shows it. */
  private callerName(seq: DialogueSequence): string {
    const c = seq.phoneCall?.caller ?? '';
    return this.ctx.data.dialogue.speakers[c]?.name ?? c;
  }

  /** True while an incoming call rings, waiting for the player to answer (Phone: F / Y). Also while the ring is held by a cutscene. */
  get ringing(): boolean {
    return this.runs.phone?.phase === 'ring';
  }

  /**
   * The far end has dropped (1.6): the open line's hiss under the connected call cuts to
   * digital silence (`fade` s), while the call's remaining lines (Leah calling into the dead
   * line) play on. The panel stops counting: state 'ended' (ui.json hud.phoneEnded), the clock
   * frozen at the second the line died, until the call's end takes the panel down. No-op without
   * a connected call. Unreal: the dialogue subsystem's DropLine(), stopping the line-noise Audio
   * Component and setting the phone widget's Ended state.
   */
  dropLine(fade = 0.04): void {
    const run = this.runs.phone;
    if (!run?.seq.phoneCall) return;
    if (run.phase === 'ring' || run.phase === 'missed' || run.phase === 'dialing' || run.phase === 'loading') return;
    run.hiss?.stop(fade);
    run.hiss = null;
    this.ctx.hud.showPhone(this.callerName(run.seq), 'ended');
  }

  /**
   * Let go of the `waitFor` the line on `channel` is held on now, as if its timeout had run out
   * (the line plays at once): a scene's own rule for when waiting longer is dead air (1.5/1.6's
   * chores: NightApartment lets the call move on after `choreIdleWait` s of her doing nothing toward
   * the chore, FEEL p4r9 #5). Only while that line waits (not in its delay or mid-line); returns
   * whether it did. Unreal: the dialogue subsystem's ReleaseWait(Channel).
   */
  releaseWait(channel: DialogueChannel): boolean {
    const run = this.runs[channel];
    if (!run || run.phase !== 'wait' || run.gen !== this.gens[channel]) return false;
    run.waitDone = true;
    return true;
  }

  /** Id of the line held on its `waitFor` on `channel` now, or null. */
  waitingOn(channel: DialogueChannel): string | null {
    const run = this.runs[channel];
    return run?.phase === 'wait' && run.line ? run.line.id : null;
  }

  /** True while a call that rang out waits on the MISSED panel for Phone to call back. */
  get missed(): boolean {
    return this.runs.phone?.phase === 'missed';
  }

  /** Ring cycles heard on the phone channel's call (tests and tools). */
  get rings(): number {
    return this.runs.phone?.rings ?? 0;
  }

  /** Stop what plays on `channel`, or on every channel (promises resolve false). Safe to call any time. */
  stop(channel?: DialogueChannel): void {
    for (const ch of DIALOGUE_CHANNELS) if (!channel || ch === channel) this.stopChannel(ch, false);
  }

  /** Stop one channel: its run, the play waiting on it, and (unless `keepGap`) the gap duck. */
  private stopChannel(ch: DialogueChannel, keepGap: boolean): void {
    const w = this.waiting[ch];
    if (w) {
      this.waiting[ch] = null;
      w.resolve(false);
    }
    if (!keepGap) this.gapOff(ch);
    const run = this.runs[ch];
    if (!run) return;
    this.gens[ch]++;
    this.finish(run, false);
  }

  update(dt: number): void {
    this.audioStallT = this.audioStopped() ? this.audioStallT + dt : 0;
    for (let c = 0; c < DIALOGUE_CHANNELS.length; c++) {
      const ch = DIALOGUE_CHANNELS[c];
      // the gap duck between two cutscene lines: held while the cutscene runs, at most DUCK_GAP_HOLD
      if (this.gapT[ch] > 0 && (this.gapT[ch] <= dt || this.ctx.state !== 'cutscene')) this.gapOff(ch);
      else if (this.gapT[ch] > 0) this.gapT[ch] -= dt;
      const run = this.runs[ch];
      if (!run) continue;
      if (run.seq.phoneCall) this.syncPanel(run);
      // A few instant transitions (skipped lines, zero delays) may happen in one frame.
      let step = dt;
      for (let guard = 0; guard < 64 && this.runs[run.channel] === run; guard++) {
        if (!this.step(run, step)) break;
        step = 0;
      }
    }
  }

  /** The voice ids of every line of the sequences of scene `id` (a voice with no file is not in the manifest: skipped). */
  private sceneVoices(id: string): string[] {
    const out: string[] = [];
    if (!this.voiced) return out;
    const seqs = this.ctx.data.dialogue.sequences;
    for (const key in seqs) {
      const seq = seqs[key];
      if (seq.scene !== id) continue;
      for (let i = 0; i < seq.lines.length; i++) {
        const v = DialogueSystem.voiceId(seq.lines[i]);
        if (this.ctx.assets.has(v)) out.push(v);
      }
    }
    return out;
  }

  /**
   * A scene's voices are decoded under its load's black (SceneManager preloads these with the
   * scene's own assets), so no line ever waits on a fetch. A line of another scene played here
   * (playLine) still loads on demand in start().
   */
  sceneAssets(id: string): string[] {
    return this.sceneVoices(id);
  }

  /**
   * The voices of the scenes left behind are let go: AssetManager keeps audio buffers
   * otherwise, and every line of the demo decoded is ~80 MB.
   */
  prepareScene(scene: { id: string }): void {
    const assets = this.ctx.assets;
    if (typeof assets.dropAudio !== 'function') return;
    const keep = new Set(this.sceneVoices(scene.id));
    const drop: string[] = [];
    for (const id of assets.audioIds()) if (id.startsWith('voice.') && !keep.has(id)) drop.push(id);
    for (let i = 0; i < drop.length; i++) assets.dropAudio(drop[i]);
  }

  onSceneExit(): void {
    this.stop();
    this.broadcastSource = null;
    this.speakerSource = null;
  }

  /** The phone's position when `seq` is a speakerphone call and the scene has placed the phone, else null (the earpiece). */
  private speakerOf(seq: DialogueSequence): Vector3 | null {
    return seq.phoneCall?.speaker ? this.speakerSource : null;
  }

  // ---------------------------------------------------------------- internals

  private live(run: Run): boolean {
    return run.gen === this.gens[run.channel];
  }

  /** Advance the state machine; returns true if it should be stepped again this frame. */
  private step(run: Run, dt: number): boolean {
    const ctx = this.ctx;
    switch (run.phase) {
      case 'loading':
      case 'done':
        return false;
      case 'ring': {
        // an incoming call rings until the player answers with Phone (F / Y); a cutscene holds it
        if (this.ringHolds()) {
          if (!run.ringHeld) {
            this.ringOff(run, 0.08);
            run.ringHeld = true;
          }
          return false;
        }
        if (run.ringHeld) this.ringOn(run);
        else this.relabelHint(run, 'answer');
        if (ctx.input?.wasPressed?.('phone')) {
          this.ringOff(run);
          this.connect(run, true);
          return this.live(run);
        }
        if (this.stepRing(run, dt, false) && ++run.rings >= run.spec!.maxRings) {
          // rang out: MISSED on the panel, Phone calls back
          this.ringOff(run);
          run.phase = 'missed';
          ctx.hud.showPhone(this.callerName(run.seq), 'missed');
          this.syncPanel(run);
          this.showHint(run, 'callBack');
          const missed = run.seq.phoneCall?.onMissed;
          if (missed?.length) ctx.triggers?.run?.(missed);
        }
        return false;
      }
      case 'missed':
        if (this.playerHeld()) return false;
        this.relabelHint(run, 'callBack');
        if (!ctx.input?.wasPressed?.('phone')) return false;
        this.hideHint(run);
        ctx.hud.showPhone(this.callerName(run.seq), 'dialing');
        run.phase = 'dialing';
        run.ringStep = -1;
        run.t = 0.35; // the number goes through before the ring-back starts
        run.clockAt = this.audioNow() ?? -1;
        run.cycleIn = Infinity;
        run.ringLast = false;
        run.dialT = run.spec!.callBack;
        {
          // The ring-back is captioned while it rings (held until the far end picks up)
          const cap = ctx.data.subtitles?.captions?.[RINGBACK_SOUND];
          run.ringCaption?.();
          run.ringCaption = cap ? ctx.hud.showCaption(cap.text, 3600, { priority: cap.priority }) : null;
        }
        return false;
      case 'dialing':
        run.dialT -= dt;
        if (run.dialT <= 0) {
          this.stopBursts(run, 0.02);
          run.ringCaption?.();
          run.ringCaption = null;
          this.connect(run, true, true);
          return this.live(run);
        }
        this.stepRing(run, dt, true);
        return false;
      case 'pickup':
        run.t -= dt;
        if (run.t > 0) return false;
        run.phase = 'next';
        return true;
      case 'next': {
        const line = this.nextLine(run);
        if (!line) {
          this.finish(run, true);
          return false;
        }
        run.line = line;
        // keep the speech duck through a short pause before the next spoken line, else let the room back in now
        if (run.ducking && ((line.delay ?? 0) >= DUCK_GAP_HOLD || line.type === 'sound' || !!(line.waitFor && (line.waitFor.trigger || line.waitFor.event || line.waitFor.flag))))
          this.setDuck(run, false);
        if (line.delay && line.delay > 0) {
          run.phase = 'delay';
          run.t = line.delay;
          return false;
        }
        this.beginWait(run);
        return true;
      }
      case 'delay':
        run.t -= dt;
        if (run.t > 0) return false;
        this.beginWait(run);
        return true;
      case 'wait': {
        const w = run.line!.waitFor!;
        if (w.timeout !== undefined) run.t -= dt;
        const flagOk = w.flag !== undefined && ctx.flags.test({ flag: w.flag });
        if (run.waitDone || flagOk || (w.timeout !== undefined && run.t <= 0)) {
          run.waitOff?.();
          run.waitOff = null;
          this.startLine(run);
        }
        return false;
      }
      case 'line':
        run.t -= dt;
        if (run.typed) this.readOn(run);
        if (run.t > 0 && run.page < run.pages.length - 1 && run.lineSecs - run.t >= run.pageEnds[run.page]) {
          run.page++;
          run.removeSub?.();
          run.removeSub = this.showLine(run.line!, run.t + 1, run.pages[run.page], this.typing(run));
        }
        if (run.t > 0) return false;
        this.endLine(run);
        if (run.line?.choices && this.openChoice(run)) return false;
        run.phase = 'next';
        return true;
      case 'choice':
        this.stepChoice(run, dt);
        return false;
    }
  }

  // ---------------------------------------------------------------- choices

  /** Scratch input for a choice frame (the plate's pointer click joins Input.choiceNav). */
  private readonly nav: ChoiceNav = { step: 0, digit: 0, confirm: false, pick: -1 };

  /**
   * The line just ended carries `choices`: put the plate up (its line's subtitle held above it),
   * lock movement and wait in phase 'choice'. False (nothing opened) when no option passes its `if`.
   */
  private openChoice(run: Run): boolean {
    const ctx = this.ctx;
    const line = run.line!;
    const opts = visibleChoices(line, (c) => ctx.flags.test(c));
    if (!opts.length) return false;
    run.choiceOpts = opts;
    run.choice = new ChoiceState(opts.length, defaultChoice(opts), line.choiceTimeout);
    run.phase = 'choice';
    run.choiceHeld = false;
    // the room comes back up while she decides: nobody is speaking
    this.setDuck(run, false);
    // the question stays on screen above the plate (its last page)
    run.removeSub?.();
    run.removeSub = this.showLine(line, 3600, run.pages.length ? run.pages[run.pages.length - 1] : undefined);
    ctx.input?.lock(this.choiceOwner(run), { move: true });
    this.drawChoice(run);
    return true;
  }

  /** The lock owner of a run's choice plate. */
  private choiceOwner(run: Run): string {
    return run.channel === 'main' ? 'dialogue:main:choice' : 'dialogue:phone:choice';
  }

  /** (Re)draw the plate for the device in use: number keys on the keyboard, a cursor on a pad. */
  private drawChoice(run: Run): void {
    const ctx = this.ctx;
    const pad = ctx.input?.lastDevice === 'gamepad';
    run.choiceDevice = pad ? 'gamepad' : 'kbm';
    run.choiceGen = padGlyphGeneration();
    const keys = run.choiceOpts.map((_, i) => (pad ? '' : String(i + 1)));
    const confirm = !ctx.settings ? '' : pad ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('interact')) : keyLabel(ctx.settings.binding('interact'));
    ctx.hud.showChoices?.(run.choiceOpts.map((o) => o.text), keys, confirm, run.choice!.focus, run.choice!.timeout !== undefined);
  }

  /** One frame of an open choice: the hold, the device's labels, the input, the timeout. */
  private stepChoice(run: Run, dt: number): void {
    const ctx = this.ctx;
    const st = run.choice!;
    // a cutscene owns the frame: the plate steps off screen, its time frozen (it comes back armed)
    const held = this.cineHolds();
    if (held !== run.choiceHeld) {
      run.choiceHeld = held;
      ctx.hud.setChoiceHeld?.(held);
      if (!held) st.rearm();
    }
    if (held) return;
    const dev = ctx.input?.lastDevice === 'gamepad' ? 'gamepad' : 'kbm';
    if (dev !== run.choiceDevice || run.choiceGen !== padGlyphGeneration()) {
      run.choiceDevice = dev;
      run.choiceGen = padGlyphGeneration();
      const pad = dev === 'gamepad';
      const confirm = !ctx.settings ? '' : pad ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('interact')) : keyLabel(ctx.settings.binding('interact'));
      ctx.hud.setChoiceKeys?.(run.choiceOpts.map((_, i) => (pad ? '' : String(i + 1))), confirm);
    }
    const nav = this.nav;
    const raw = ctx.input?.choiceNav?.();
    nav.step = raw?.step ?? 0;
    nav.digit = raw?.digit ?? 0;
    nav.confirm = raw?.confirm ?? false;
    nav.pick = ctx.hud.takeChoiceClick?.() ?? -1;
    const focus = st.focus;
    const picked = st.update(dt, nav);
    if (st.focus !== focus) {
      ctx.hud.setChoiceFocus?.(st.focus);
      if (picked < 0) ctx.audio?.ui?.('move');
    }
    ctx.hud.setChoiceTime?.(st.remaining);
    if (picked >= 0) this.pick(run, picked);
  }

  /** Apply the option picked: flags, the event, the plate down, then on to its branch. */
  private pick(run: Run, index: number): void {
    const ctx = this.ctx;
    const opt = run.choiceOpts[index];
    const line = run.line!;
    this.closeChoice(run);
    ctx.audio?.ui?.('select');
    if (opt.setFlags) for (const k in opt.setFlags) ctx.flags.set(k, opt.setFlags[k]);
    ctx.events.emit('dialogue:choice', { line: line.id, choice: opt.id });
    if (!this.live(run) || this.runs[run.channel] !== run) return; // a listener replaced this run
    if (opt.sequence) {
      const next = ctx.data.dialogue.sequences[opt.sequence];
      if (next) {
        run.seq = next;
        run.index = 0;
      } else console.warn(`[dialogue] choice ${opt.id} carries on into unknown sequence "${opt.sequence}"`);
    } else if (opt.goto) {
      const to = run.seq.lines.findIndex((l) => l.id === opt.goto);
      if (to >= 0) run.index = to;
      else console.warn(`[dialogue] choice ${opt.id} goes to unknown line "${opt.goto}"`);
    }
    run.phase = 'next';
  }

  /** Take an open choice down (picked, or the run stopped): plate, held subtitle, lock. */
  private closeChoice(run: Run): void {
    if (!run.choice) return;
    run.choice = null;
    run.choiceOpts = [];
    run.choiceDevice = null;
    run.choiceHeld = false;
    run.removeSub?.();
    run.removeSub = null;
    this.ctx.hud.hideChoices?.();
    this.ctx.input?.unlock(this.choiceOwner(run));
  }

  private nextLine(run: Run): DialogueLine | null {
    const lines = run.seq.lines;
    while (run.index < lines.length) {
      const line = lines[run.index++];
      if (this.ctx.flags.test(line.if)) return line;
    }
    return null;
  }

  private beginWait(run: Run): void {
    const w = run.line!.waitFor;
    if (!w || (!w.trigger && !w.event && !w.flag)) {
      this.startLine(run);
      return;
    }
    run.phase = 'wait';
    run.waitDone = false;
    run.t = w.timeout ?? 0;
    const events = this.ctx.events;
    const offs: (() => void)[] = [];
    if (w.trigger) offs.push(events.on('trigger:enter', ({ id }) => id === w.trigger && this.live(run) && (run.waitDone = true)));
    if (w.event) offs.push(events.on('custom', ({ event }) => event === w.event && this.live(run) && (run.waitDone = true)));
    run.waitOff = () => offs.forEach((off) => off());
    // Already there: Leah is standing in the box, or the (once) trigger fired
    // before this line came up. Waiting for a future enter would hang.
    const triggers = this.ctx.triggers;
    if (w.trigger && (triggers.isInside(w.trigger) || triggers.hasFired(w.trigger))) run.waitDone = true;
  }

  private startLine(run: Run): void {
    const ctx = this.ctx;
    const line = run.line!;
    const seq = run.seq;
    let secs = DialogueSystem.durationFor(line);

    const voiceId = DialogueSystem.voiceId(line);
    // a line the script marks as said quietly carries its own level (DialogueLine.volume)
    const lineVol = line.volume ?? 1;
    // a speakerphone call: the caller's lines come out of the phone lying in the room, Leah's are spoken in it
    const spk = this.speakerOf(seq);
    const far = !!spk && line.speaker === seq.phoneCall!.caller;
    const phone = !spk && (line.delivery === 'phone' || !!line.phone || !!seq.phoneCall);
    // a broadcast: the set's speaker, at the set, under the anchor, with the room's send (BROADCAST_VOLUME)
    const tv = line.delivery === 'broadcast' && !phone && !spk;
    const src = tv ? this.broadcastSource : null;
    const where = tv
      ? { tv: true, position: src ?? undefined, refDistance: BROADCAST_REF_DISTANCE, reverb: BROADCAST_SEND }
      : far
        ? { handset: true, position: spk!, refDistance: SPEAKER_REF_DISTANCE, rolloff: SPEAKER_ROLLOFF, reverb: SPEAKER_SEND }
        : null;
    const tvVol = tv ? BROADCAST_VOLUME : far ? SPEAKER_VOLUME : 1;
    run.typed = false;
    // a placeholder (silence until the file arrives) has no meaningful length: keep the reading-time formula
    if (this.voiced && ctx.assets.has(voiceId) && ctx.assets.getAudio(voiceId) && !ctx.assets.isPlaceholder(voiceId)) {
      const h = ctx.audio.play(voiceId, { bus: 'voice', phone, noCaption: true, volume: lineVol * tvVol, ...where });
      if (h.duration > 0) {
        run.voice = h;
        secs = h.duration + VOICE_TAIL;
      }
    } else if (line.type !== 'sound') {
      run.typed = true;
      if (!this.voiced && ctx.state !== 'cutscene') secs = DialogueSystem.readSeconds(line);
    }
    if (line.sound && ctx.assets.has(line.sound)) ctx.audio.play(line.sound);
    // speech sits over the effects bus: duck it while a voice is heard; a line that is read
    // leaves the room as it is, and a broadcast is the room's own sound and lets it go
    if (tv || !run.voice) this.setDuck(run, false);
    else if (line.type !== 'sound') this.setDuck(run, true);

    run.phase = 'line';
    run.t = secs;
    run.lineSecs = secs;
    // a long line reads in pages, each up for its share of the line's time (by length)
    run.pages = line.type === 'sound' ? [] : subtitlePages(line.text);
    run.page = 0;
    run.pageEnds.length = 0;
    if (run.pages.length > 1) {
      const total = run.pages.reduce((n, p) => n + p.length, 0);
      let acc = 0;
      for (const p of run.pages) run.pageEnds.push(((acc += p.length) / total) * secs);
    } else run.pages = [];
    ctx.events.emit('dialogue:line', { id: line.id });
    // the subtitle is removed by endLine(); its own timer is only a safety net
    run.removeSub = this.showLine(line, secs + 1, run.pages[0], this.typing(run));
  }

  /** Hold or release the speech duck for this run (owner = the channel's lock owner). */
  private setDuck(run: Run, on: boolean): void {
    if (run.ducking === on) return;
    run.ducking = on;
    this.ctx.audio.duck(lockOwner(run.channel), on);
    // a new line took the duck over from the gap hold (added first, so the bus never moves)
    if (on) this.gapOff(run.channel);
  }

  /** Release the gap duck held after a cutscene line (no-op when none is held). */
  private gapOff(ch: DialogueChannel): void {
    if (this.gapT[ch] <= 0) return;
    this.gapT[ch] = 0;
    this.ctx.audio.duck(GAP_OWNERS[ch], false);
  }

  /** A line's time is up. The speech duck stays on: the next step decides (see 'next'), finish() always releases it. */
  private endLine(run: Run): void {
    run.removeSub?.();
    run.removeSub = null;
    run.voice?.stop(0.12); // a real voice has already finished (its length set the line time)
    run.voice = null;
    if (run.line) this.ctx.events.emit('dialogue:lineEnd', { id: run.line.id });
  }

  private finish(run: Run, completed: boolean): void {
    if (run.phase === 'done') return;
    const wasLine = run.phase === 'line';
    this.closeChoice(run);
    run.phase = 'done';
    // a cutscene's line (a one-line run) played through: hold the duck over the gap to its next line
    if (completed && run.ducking && run.seq.lines.length === 1 && this.ctx.state === 'cutscene' && this.lineSeqs.get(run.id) === run.seq) {
      this.ctx.audio.duck(GAP_OWNERS[run.channel], true);
      this.gapT[run.channel] = DUCK_GAP_HOLD;
    }
    this.setDuck(run, false);
    run.waitOff?.();
    run.waitOff = null;
    run.removeSub?.();
    run.removeSub = null;
    run.voice?.stop(0.08);
    run.voice = null;
    // only a call touches the ring and its ANSWER / REDIAL hint: an examine ending on 'main' while
    // the phone rings must leave the hint up
    if (run.spec) this.ringOff(run, 0.05);
    run.hiss?.stop(0.25);
    run.hiss = null;
    if (this.runs[run.channel] === run) this.runs[run.channel] = null;
    const call = run.seq.phoneCall;
    if (call) {
      this.ctx.hud.hidePhone();
      if (completed) {
        // Leah hangs up: the handset goes down (on speaker: the key at the phone; none when the far end dropped), then onEnd
        const spk = this.speakerOf(run.seq);
        if (call.hangUp !== false && this.ctx.assets.has(PICKUP_SOUND))
          this.ctx.audio.play(PICKUP_SOUND, { noCaption: true, volume: HANGUP_VOLUME * (spk ? 0.7 : 1), position: spk ?? undefined, refDistance: spk ? SPEAKER_RING_REF : undefined });
        if (call.onEnd?.length) this.ctx.triggers?.run?.(call.onEnd);
      }
    }
    if (run.locked) {
      run.locked = false;
      this.ctx.input?.unlock(lockOwner(run.channel));
    }
    if (wasLine && run.line) this.ctx.events.emit('dialogue:lineEnd', { id: run.line.id });
    // a sequence's onEnd (dialogue.json; not a call's): played through, or cut short in play or
    // by a cutscene (a progression chain must still move on), never on the way out (QUIT TO
    // TITLE stops it from the pause card). A playLine run is one line, not the sequence: none.
    const onEnd = call ? undefined : run.seq.onEnd;
    if (onEnd?.length && (completed || this.ctx.state === 'playing' || this.ctx.state === 'cutscene')) this.ctx.triggers?.run?.(onEnd);
    this.ctx.events.emit('dialogue:sequenceEnd', { id: run.id, completed });
    run.resolve(completed);
    // a play that waited for this progression run starts now (unless something else took the channel)
    const w = this.waiting[run.channel];
    if (w && run.seq.progression && !this.runs[run.channel]) {
      this.waiting[run.channel] = null;
      void this.begin(w.id, w.seq, run.channel, w.from ?? 0).then(w.resolve);
    }
  }
}
