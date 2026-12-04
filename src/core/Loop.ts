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

/**
 * requestAnimationFrame loop with a clamped delta and an fps meter. The tick gets the
 * clamped dt (simulation never steps more than 50 ms); `rawDt` holds the true elapsed
 * seconds of the current frame, unclamped, for the debug overlay's worst-frame readout.
 *
 * Exactly one frame chain exists at a time: stop() cancels the pending frame, and every
 * frame carries the generation it was scheduled in, so a stop() + start() pair (or a
 * start() from inside a tick) can never leave two chains ticking the game twice per frame.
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

  constructor(
    private tick: (dt: number, time: number) => void,
    private sched: FrameScheduler = browserScheduler,
  ) {}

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

    this.tick(dt, this.time);
    // the tick may have stopped (or stopped and restarted) the loop: only the live generation continues
    if (this.running && gen === this.gen) this.schedule(gen);
  }
}
