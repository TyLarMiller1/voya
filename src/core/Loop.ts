/**
 * requestAnimationFrame loop with a clamped delta and an fps meter. The tick gets the
 * clamped dt (simulation never steps more than 50 ms); `rawDt` holds the true elapsed
 * seconds of the current frame, unclamped, for the debug overlay's worst-frame readout.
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

  constructor(private tick: (dt: number, time: number) => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
  }

  private frame = (now: number): void => {
    if (!this.running) return;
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
    requestAnimationFrame(this.frame);
  };
}
