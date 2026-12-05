import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { DialogueLine, DialogueSequence } from '../data/schema';
import { keyLabel, padLabel } from '../ui/keyLabel';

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
}

export interface PlayLineOptions {
  /** Channel to play on (default 'main'). */
  channel?: DialogueChannel;
  /** Lock Leah's input while the line plays (default false: a cutscene holds its own lock). */
  lockInput?: boolean;
}

type Phase = 'loading' | 'ring' | 'next' | 'delay' | 'wait' | 'line' | 'done';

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
  /** The ring burst sounding while a `ring` call waits to be answered. */
  ring: AudioHandle | null;
  /** This run disabled player input (sequence lockInput). */
  locked: boolean;
  /** This run holds the speech duck on the effects bus (a spoken line is up). */
  ducking: boolean;
  resolve: (completed: boolean) => void;
}

/** Input lock owner of a lockInput run on `channel`. */
/** Asset id of one ring burst of an incoming call (phoneCall.ring). */
export const RING_SOUND = 'sfx.phone.ring';
/** Seconds from one ring burst to the next (a handset's double ring, then quiet). */
export const RING_PERIOD = 4;

const LOCK_OWNERS: Record<DialogueChannel, string> = { main: 'dialogue:main', phone: 'dialogue:phone' };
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
 *              (or phone: true, or a phoneCall sequence)
 *   duration   voice length + a short tail, else line.duration, else a word-count formula
 *
 * Single lines: playLine(lineId, { channel }) plays ONE line of any sequence
 * by its id (a cutscene timeline's "line" event), on the same channels and
 * with the same preemption, voice, phone filter and subtitle as play(). The
 * line plays at once: its `if`, `delay` and `waitFor` belong to its
 * sequence and are ignored (the timeline does the timing).
 *
 * Not read yet (the schema and the validator know it, nothing plays it):
 * `line.choices` (Phase 5 adds a 'choice' phase that waits like 'wait' does
 * and emits dialogue:choice). Lines that carry them play as ordinary lines.
 */
export class DialogueSystem implements System {
  private ctx!: GameContext;
  private gens: Record<DialogueChannel, number> = { main: 0, phone: 0 };
  private runs: Record<DialogueChannel, Run | null> = { main: null, phone: null };

  init(ctx: GameContext): void {
    this.ctx = ctx;
    // Voices found on disk at build time: register them in the manifest so
    // AssetManager loads them like any other asset (and a 404 stays impossible).
    const found = typeof __VOICE_FILES__ === 'undefined' ? {} : __VOICE_FILES__;
    const manifest = ctx.assets.manifest.assets;
    for (const [lineId, src] of Object.entries(found)) {
      const id = `voice.${lineId}`;
      if (!manifest[id]) manifest[id] = { type: 'audio', src, bus: 'voice', placeholder: { kind: 'silence' } };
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
    return this.start(sequenceId, seq, opts.channel ?? DialogueSystem.channelFor(seq));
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
      const out: DialogueSequence = { scene: seq.scene, lockInput, lines: [single] };
      this.lineSeqs.set(key, out);
      return out;
    }
    return null;
  }

  private start(id: string, seq: DialogueSequence, channel: DialogueChannel): Promise<boolean> {
    const sequenceId = id;
    this.stop(channel);
    const gen = ++this.gens[channel];
    let resolve!: (b: boolean) => void;
    const done = new Promise<boolean>((r) => (resolve = r));
    const run: Run = { channel, gen, id: sequenceId, seq, index: 0, phase: 'loading', t: 0, line: null, removeSub: null, voice: null, waitDone: false, waitOff: null, ring: null, locked: false, ducking: false, resolve };
    this.runs[channel] = run;
    if (seq.phoneCall) {
      this.ctx.hud.showPhone(this.callerName(seq), seq.phoneCall.ring ? 'incoming' : 'connected');
    }
    if (seq.lockInput) {
      run.locked = true;
      this.ctx.input?.lock(lockOwner(channel));
    }

    // Load this sequence's voices first (usually none, or already cached).
    const ids = seq.lines.map(DialogueSystem.voiceId).filter((id) => this.ctx.assets.has(id));
    const ready = () => {
      if (!this.live(run) || run.phase !== 'loading') return;
      run.phase = seq.phoneCall?.ring ? 'ring' : 'next';
      run.t = 0;
      if (run.phase === 'ring') this.ctx.hud.setPhoneHint?.(this.answerKey());
    };
    if (!ids.length) ready();
    else void Promise.all(ids.map((id) => this.ctx.assets.load(id))).then(ready, ready);
    return done;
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

  /** True while an incoming call rings, waiting for the player to answer (Phone: F / Y). */
  get ringing(): boolean {
    return this.runs.phone?.phase === 'ring';
  }

  /** Stop what plays on `channel`, or on every channel (promises resolve false). Safe to call any time. */
  stop(channel?: DialogueChannel): void {
    for (const ch of DIALOGUE_CHANNELS) {
      if (channel && ch !== channel) continue;
      const run = this.runs[ch];
      if (!run) continue;
      this.gens[ch]++;
      this.finish(run, false);
    }
  }

  update(dt: number): void {
    for (let c = 0; c < DIALOGUE_CHANNELS.length; c++) {
      const run = this.runs[DIALOGUE_CHANNELS[c]];
      if (!run) continue;
      // A few instant transitions (skipped lines, zero delays) may happen in one frame.
      let step = dt;
      for (let guard = 0; guard < 64 && this.runs[run.channel] === run; guard++) {
        if (!this.step(run, step)) break;
        step = 0;
      }
    }
  }

  onSceneExit(): void {
    this.stop();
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
      case 'ring':
        // an incoming call rings until the player answers with Phone (F / Y)
        if (ctx.input?.wasPressed?.('phone')) {
          run.ring?.stop(0.05);
          run.ring = null;
          ctx.hud.setPhoneHint?.(null);
          ctx.hud.showPhone(this.callerName(run.seq), 'connected');
          run.phase = 'next';
          return true;
        }
        run.t -= dt;
        if (run.t <= 0) {
          run.t = RING_PERIOD;
          if (ctx.assets.has(RING_SOUND)) run.ring = ctx.audio.play(RING_SOUND);
        }
        return false;
      case 'next': {
        const line = this.nextLine(run);
        if (!line) {
          this.finish(run, true);
          return false;
        }
        run.line = line;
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
        if (run.t > 0) return false;
        this.endLine(run);
        run.phase = 'next';
        return true;
    }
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
    // a placeholder (silence until the file arrives) has no meaningful length: keep the reading-time formula
    if (ctx.assets.has(voiceId) && ctx.assets.getAudio(voiceId) && !ctx.assets.isPlaceholder(voiceId)) {
      const phone = line.delivery === 'phone' || !!line.phone || !!seq.phoneCall;
      const h = ctx.audio.play(voiceId, { bus: 'voice', phone, noCaption: true });
      if (h.duration > 0) {
        run.voice = h;
        secs = h.duration + VOICE_TAIL;
      }
    }
    if (line.sound && ctx.assets.has(line.sound)) ctx.audio.play(line.sound);
    // speech sits over the effects bus: duck it while the line is up (voiced or a silent
    // placeholder alike: the state of the line decides, never the signal level)
    if (line.type !== 'sound') this.setDuck(run, true);

    run.phase = 'line';
    run.t = secs;
    ctx.events.emit('dialogue:line', { id: line.id });
    const speakerId = line.speaker;
    const speaker = speakerId ? (ctx.data.dialogue.speakers[speakerId]?.name ?? speakerId) : null;
    // the subtitle is removed by endLine(); its own timer is only a safety net
    run.removeSub = line.type === 'sound' ? ctx.hud.showCaption(line.text, secs + 1, true) : ctx.hud.showSubtitle(speaker, line.text, secs + 1);
  }

  /** Hold or release the speech duck for this run (owner = the channel's lock owner). */
  private setDuck(run: Run, on: boolean): void {
    if (run.ducking === on) return;
    run.ducking = on;
    this.ctx.audio.duck(lockOwner(run.channel), on);
  }

  private endLine(run: Run): void {
    this.setDuck(run, false);
    run.removeSub?.();
    run.removeSub = null;
    run.voice = null; // already finished (its length set the line time)
    if (run.line) this.ctx.events.emit('dialogue:lineEnd', { id: run.line.id });
  }

  private finish(run: Run, completed: boolean): void {
    if (run.phase === 'done') return;
    const wasLine = run.phase === 'line';
    run.phase = 'done';
    this.setDuck(run, false);
    run.waitOff?.();
    run.waitOff = null;
    run.removeSub?.();
    run.removeSub = null;
    run.voice?.stop(0.08);
    run.voice = null;
    run.ring?.stop(0.05);
    run.ring = null;
    if (this.runs[run.channel] === run) this.runs[run.channel] = null;
    if (run.seq.phoneCall) this.ctx.hud.hidePhone();
    if (run.locked) {
      run.locked = false;
      this.ctx.input?.unlock(lockOwner(run.channel));
    }
    if (wasLine && run.line) this.ctx.events.emit('dialogue:lineEnd', { id: run.line.id });
    this.ctx.events.emit('dialogue:sequenceEnd', { id: run.id, completed });
    run.resolve(completed);
  }
}
