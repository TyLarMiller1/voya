/** requestAnimationFrame loop with a clamped delta and an fps meter. */
export class Loop {
  fps = 0;
  time = 0;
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
    const elapsed = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(Math.max(elapsed, 0), 1 / 20);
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
