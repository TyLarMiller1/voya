import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import type { AudioHandle } from '../audio/AudioSystem';
import type { DialogueLine, DialogueSequence } from '../data/schema';

/**
 * Voice files found in public/assets/audio/voice/ at build (or dev-server
 * start) time, by line id. Injected by vite.config.ts (`define`); undefined
 * under unit tests.
 */
declare const __VOICE_FILES__: Record<string, string> | undefined;

type Phase = 'loading' | 'next' | 'delay' | 'wait' | 'line' | 'done';

/** One playing sequence. Everything about it lives here, so a new play() can never touch an old one. */
interface Run {
  /** Generation token: the run is live only while run.gen === DialogueSystem.gen. */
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
  resolve: (completed: boolean) => void;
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
 * Preemption: play() always replaces whatever is playing. The old run is
 * cancelled (its promise resolves false, its subtitle and voice stop) before
 * the new one starts, and every callback checks its generation token, so
 * `stop(); play(b)` or `play(a); play(b)` can never leave A running.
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
 * Not read yet (the schema and the validator know them, nothing plays them):
 * `line.choices` (Phase 5 adds a 'choice' phase that waits like 'wait' does
 * and emits dialogue:choice) and a sequence's `lockInput` (the cutscene
 * system's input lock, Phase 2/4, will honour it). Lines that carry them play
 * as ordinary lines until then.
 */
export class DialogueSystem implements System {
  private ctx!: GameContext;
  private gen = 0;
  private run: Run | null = null;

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

  get isPlaying(): boolean {
    return this.run !== null;
  }

  /** Id of the playing sequence, or null. */
  get current(): string | null {
    return this.run?.id ?? null;
  }

  /** Id of the line on screen, or null. */
  get currentLine(): string | null {
    return this.run?.phase === 'line' ? (this.run.line?.id ?? null) : null;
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

  /**
   * Play a sequence, preempting any sequence already playing.
   * Resolves true when it finishes, false if it was stopped or preempted.
   */
  play(sequenceId: string): Promise<boolean> {
    const seq = this.ctx.data.dialogue.sequences[sequenceId];
    if (!seq) {
      console.warn(`[dialogue] unknown sequence "${sequenceId}"`);
      return Promise.resolve(false);
    }
    this.stop();
    const gen = ++this.gen;
    let resolve!: (b: boolean) => void;
    const done = new Promise<boolean>((r) => (resolve = r));
    const run: Run = { gen, id: sequenceId, seq, index: 0, phase: 'loading', t: 0, line: null, removeSub: null, voice: null, waitDone: false, waitOff: null, resolve };
    this.run = run;
    if (seq.phoneCall) {
      const c = seq.phoneCall.caller;
      this.ctx.hud.showPhone(this.ctx.data.dialogue.speakers[c]?.name ?? c, 'CONNECTED');
    }

    // Load this sequence's voices first (usually none, or already cached).
    const ids = seq.lines.map(DialogueSystem.voiceId).filter((id) => this.ctx.assets.has(id));
    const ready = () => {
      if (run.gen === this.gen && run.phase === 'loading') run.phase = 'next';
    };
    if (!ids.length) ready();
    else void Promise.all(ids.map((id) => this.ctx.assets.load(id))).then(ready, ready);
    return done;
  }

  /** Stop the playing sequence (its promise resolves false). Safe to call any time. */
  stop(): void {
    const run = this.run;
    if (!run) return;
    this.gen++;
    this.finish(run, false);
  }

  update(dt: number): void {
    const run = this.run;
    if (!run) return;
    // A few instant transitions (skipped lines, zero delays) may happen in one frame.
    for (let guard = 0; guard < 64 && this.run === run; guard++) {
      if (!this.step(run, dt)) break;
      dt = 0;
    }
  }

  onSceneExit(): void {
    this.stop();
  }

  // ---------------------------------------------------------------- internals

  /** Advance the state machine; returns true if it should be stepped again this frame. */
  private step(run: Run, dt: number): boolean {
    const ctx = this.ctx;
    switch (run.phase) {
      case 'loading':
      case 'done':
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
    if (w.trigger) offs.push(events.on('trigger:enter', ({ id }) => id === w.trigger && run.gen === this.gen && (run.waitDone = true)));
    if (w.event) offs.push(events.on('custom', ({ event }) => event === w.event && run.gen === this.gen && (run.waitDone = true)));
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

    run.phase = 'line';
    run.t = secs;
    ctx.events.emit('dialogue:line', { id: line.id });
    const speakerId = line.speaker;
    const speaker = speakerId ? (ctx.data.dialogue.speakers[speakerId]?.name ?? speakerId) : null;
    // the subtitle is removed by endLine(); its own timer is only a safety net
    run.removeSub = line.type === 'sound' ? ctx.hud.showCaption(line.text, secs + 1, true) : ctx.hud.showSubtitle(speaker, line.text, secs + 1);
  }

  private endLine(run: Run): void {
    run.removeSub?.();
    run.removeSub = null;
    run.voice = null; // already finished (its length set the line time)
    if (run.line) this.ctx.events.emit('dialogue:lineEnd', { id: run.line.id });
  }

  private finish(run: Run, completed: boolean): void {
    if (run.phase === 'done') return;
    const wasLine = run.phase === 'line';
    run.phase = 'done';
    run.waitOff?.();
    run.waitOff = null;
    run.removeSub?.();
    run.removeSub = null;
    run.voice?.stop(0.08);
    run.voice = null;
    if (this.run === run) this.run = null;
    if (run.seq.phoneCall) this.ctx.hud.hidePhone();
    if (wasLine && run.line) this.ctx.events.emit('dialogue:lineEnd', { id: run.line.id });
    this.ctx.events.emit('dialogue:sequenceEnd', { id: run.id, completed });
    run.resolve(completed);
  }
}
