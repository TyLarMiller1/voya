/**
 * FreezeRamp: Leah freezing where she stands (1.6, at the window, as the call breaks). Her
 * controls are taken away slowly, never in a snap: the walk first (moveScale 1 -> 0 over
 * `moveSeconds`, eased), the look later and not all the way (lookScale 1 -> `lookFloor` over
 * `lookSeconds`: her eyes still move a little, her body does not), then, once both have
 * arrived (`done`), the scene takes a full input lock for the last beats (owner
 * `<scene>:freeze`) so nothing is left to give. Pure (tests/nightRoutine.test.ts); the scene
 * writes `move` / `look` to ctx.input.moveScale / lookScale each frame while it runs
 * (SceneManager resets both on scene exit).
 *
 * The curve is a smoothstep, so the first second barely changes anything (the player notices
 * her slowing before they notice they cannot stop it) and the last metres die out softly.
 *
 * Unreal: a timeline on the player controller scaling AddMovementInput / AddYawInput by the
 * two curves, then DisableInput.
 */
export interface FreezeOptions {
  moveSeconds: number;
  lookSeconds: number;
  lookFloor: number;
}

const ease = (k: number): number => {
  const c = k <= 0 ? 0 : k >= 1 ? 1 : k;
  return c * c * (3 - 2 * c);
};

export class FreezeRamp {
  /** Seconds since start (-1: not started). */
  t = -1;
  move = 1;
  look = 1;

  constructor(readonly opts: FreezeOptions) {}

  get active(): boolean {
    return this.t >= 0;
  }

  /** Both ramps have arrived. */
  get done(): boolean {
    return this.t >= Math.max(this.opts.moveSeconds, this.opts.lookSeconds);
  }

  start(): void {
    if (this.t < 0) this.t = 0;
  }

  reset(): void {
    this.t = -1;
    this.move = this.look = 1;
  }

  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    const o = this.opts;
    this.move = 1 - ease(o.moveSeconds > 0 ? this.t / o.moveSeconds : 1);
    this.look = o.lookFloor + (1 - o.lookFloor) * (1 - ease(o.lookSeconds > 0 ? this.t / o.lookSeconds : 1));
  }
}
