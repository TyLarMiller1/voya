/** requestAnimationFrame / cancelAnimationFrame, injectable for tests. */
export interface FrameScheduler {
  request(cb: (now: number) => void): number;
  cancel(id: number): void;
  now(): number;
}

const browserScheduler: FrameScheduler = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
  now: () => performance.now(),
};

/** What the loop does when ticks throw (Game wires onFault to the HUD's fault card). */
export interface LoopFaultHandler {
  /** Consecutive throwing frames before onFault (default 120, about 2 s at 60 fps). */
  maxFailures?: number;
  /** Called once when `maxFailures` frames in a row have thrown; the loop keeps running. */
  onFault?(error: unknown): void;
  /** Called once when a frame succeeds again after onFault. */
  onRecover?(): void;
}

/**
 * requestAnimationFrame loop with a clamped delta and an fps meter. The tick gets the
 * clamped dt (simulation never steps more than 50 ms); `rawDt` holds the true elapsed
 * seconds of the current frame, unclamped, for the debug overlay's worst-frame readout.
 *
 * Exactly one frame chain exists at a time: stop() cancels the pending frame, and every
 * frame carries the generation it was scheduled in, so a stop() + start() pair (or a
 * start() from inside a tick) can never leave two chains ticking the game twice per frame.
 *
 * A tick that throws never stops the loop: the error is caught, logged once per distinct
 * error (message + stack, with its stack), and the next frame is scheduled as usual, so one
 * bad frame in a system or a scene script costs one frame, not the game. After `maxFailures`
 * consecutive throwing frames the fault handler's onFault runs once (Game shows the fault
 * card from ui.json hud.fault*); a later good frame calls onRecover.
 */
export class Loop {
  fps = 0;
  time = 0;
  /** Unclamped seconds since the previous frame (the frame being ticked). */
  rawDt = 0;
  private last = 0;
  private frames = 0;
  private fpsTimer = 0;
  private running = false;
  /** Bumped by start() and stop(); a frame from an older generation does nothing. */
  private gen = 0;
  private rafId = 0;

  /** Consecutive frames whose tick threw. */
  failures = 0;
  private faulted = false;
  /** Errors already logged (message + stack): each is logged once, not 60 times a second. */
  private logged = new Set<string>();

  constructor(
    private tick: (dt: number, time: number) => void,
    private sched: FrameScheduler = browserScheduler,
    private faults: LoopFaultHandler = {},
  ) {}

  /** True once onFault has run, until a frame succeeds again. */
  get isFaulted(): boolean {
    return this.faulted;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = this.sched.now();
    this.schedule(++this.gen);
  }

  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.gen++;
    this.sched.cancel(this.rafId);
    this.rafId = 0;
  }

  private schedule(gen: number): void {
    this.scheduledGen = gen;
    this.rafId = this.sched.request(this.onFrame);
  }

  /** Generation of the pending frame. */
  private scheduledGen = 0;
  /** One bound callback for every frame: no per-frame closure. */
  private onFrame = (now: number): void => this.frame(now);

  private frame(now: number): void {
    const gen = this.scheduledGen;
    if (!this.running || gen !== this.gen) return;
    const elapsed = Math.max((now - this.last) / 1000, 0);
    this.last = now;
    this.rawDt = elapsed;
    const dt = Math.min(elapsed, 1 / 20);
    this.time += dt;

    this.frames++;
    this.fpsTimer += elapsed;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsTimer);
      this.frames = 0;
      this.fpsTimer = 0;
    }

    try {
      this.tick(dt, this.time);
      if (this.failures) this.recovered();
    } catch (e) {
      this.failed(e);
    }
    // the tick may have stopped (or stopped and restarted) the loop: only the live generation continues
    if (this.running && gen === this.gen) this.schedule(gen);
  }

  private failed(e: unknown): void {
    this.failures++;
    const key = e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : String(e);
    if (!this.logged.has(key) && this.logged.size < 32) {
      this.logged.add(key);
      console.error('[loop] a frame threw; the game carries on (each distinct error is logged once):', e);
    }
    if (!this.faulted && this.failures >= (this.faults.maxFailures ?? 120)) {
      this.faulted = true;
      console.error(`[loop] ${this.failures} frames in a row threw: showing the fault card`);
      this.faults.onFault?.(e);
    }
  }

  private recovered(): void {
    this.failures = 0;
    if (this.faulted) {
      this.faulted = false;
      this.faults.onRecover?.();
    }
  }
}
