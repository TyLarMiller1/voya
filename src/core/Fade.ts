const BLACK = '#000000';

/** What the fade draws on: the post shader's fade uniform and colour (PS1Renderer), or a fake in tests. */
export interface FadeTarget {
  fade: number;
  setFadeColor(hex: string): void;
}

/**
 * The one screen fade, on game time: `ctx.fade`.
 *
 *   await ctx.fade.to(1, 0.6);          fade to black over 0.6 s
 *   ctx.fade.to(1, 0);                   hard cut to black (resolves at once)
 *   await ctx.fade.hold(1);              one second of game time, screen as it is
 *                                        (false if the scene exited first: see dropHolds)
 *   await ctx.fade.to(0, 2, '#ffffff');  fade in from white
 *
 * The colour belongs to the fade: to()/cut() from clear (level 0) without a
 * colour fade to black, whatever an earlier fade used; a fade in without a
 * colour lifts the colour that is on screen.
 *
 * It drives the post shader's fade (so the grain and scanlines stay on top of
 * the black, like a tape between shots). Game calls update(dt) every frame the
 * game is not paused, so pausing freezes a fade (and a hold) where it is.
 * A new to() replaces the running one: the old promise resolves false.
 * SceneManager fades out and in with it; cutscenes and the ending use it too.
 */
export class Fade {
  /** Current level, 0 (clear) .. 1 (solid colour). */
  level: number;
  /**
   * Counts every to() / cut() call. SceneManager compares it across a
   * scene's entry to see whether the scene took the fade over (started
   * black, or fades in its own way) before running its own fade-in.
   */
  changes = 0;
  /** The colour faded to: the last `color` given, black again for a fade that starts from clear without one. */
  color = BLACK;
  private from = 0;
  private target = 0;
  private dur = 0;
  private t = 0;
  private done: ((reached: boolean) => void) | null = null;
  private holds: { left: number; resolve: (elapsed: boolean) => void }[] = [];

  constructor(
    private out: FadeTarget,
    initial = 0,
  ) {
    this.level = initial;
    this.target = initial;
    this.apply();
  }

  /** True while a fade is moving. */
  get active(): boolean {
    return this.done !== null;
  }

  /**
   * Fade to `level` over `seconds` of game time (0 = cut). Resolves true on
   * arrival, false if another to() or cut() took over first.
   */
  to(level: number, seconds: number, color?: string): Promise<boolean> {
    this.settle(false);
    this.changes++;
    // A colour is per fade: one that starts from clear with none goes to black,
    // so a white flash or a red fade never tints the next scene change, QUIT TO
    // TITLE or a skip. A fade back in (from a level > 0) without one keeps the
    // colour it is lifting.
    if (color) this.color = color;
    else if (this.level === 0) this.color = BLACK;
    const lv = Math.min(1, Math.max(0, level));
    if (!(seconds > 0) || lv === this.level) {
      this.level = lv;
      this.target = lv;
      this.apply();
      return Promise.resolve(true);
    }
    this.from = this.level;
    this.target = lv;
    this.dur = seconds;
    this.t = 0;
    this.apply();
    return new Promise((r) => (this.done = r));
  }

  /** Hard cut: the level changes this frame, nothing in between. */
  cut(level: number, color?: string): void {
    void this.to(level, 0, color);
  }

  /**
   * Resolves true after `seconds` of game time (pauses freeze it), or false
   * if a scene exits first (SceneManager calls dropHolds() on every scene
   * exit): `if (!(await ctx.fade.hold(1))) return;`. In scene code prefer
   * BaseScene.wait(s), the same thing tied to the scene's lifetime.
   */
  hold(seconds: number): Promise<boolean> {
    if (!(seconds > 0)) return Promise.resolve(true);
    return new Promise((resolve) => this.holds.push({ left: seconds, resolve }));
  }

  /** Resolve every pending hold false and forget it (SceneManager: scene exit). */
  dropHolds(): void {
    if (!this.holds.length) return;
    const held = this.holds;
    this.holds = [];
    for (const h of held) h.resolve(false);
  }

  update(dt: number): void {
    if (this.done) {
      this.t += dt;
      const k = Math.min(1, this.t / this.dur);
      this.level = this.from + (this.target - this.from) * k;
      if (k >= 1) {
        this.level = this.target;
        this.settle(true);
      }
      this.apply();
    }
    for (let i = this.holds.length - 1; i >= 0; i--) {
      const h = this.holds[i];
      h.left -= dt;
      if (h.left <= 0) {
        this.holds.splice(i, 1);
        h.resolve(true);
      }
    }
  }

  private settle(reached: boolean): void {
    const d = this.done;
    this.done = null;
    d?.(reached);
  }

  private appliedColor = '';

  private apply(): void {
    this.out.fade = this.level;
    if (this.color !== this.appliedColor) {
      this.appliedColor = this.color;
      this.out.setFadeColor(this.color);
    }
  }
}
