/**
 * Dynamic resolution: the render scale (a fraction of the display's pixels) follows the frame
 * time, so a slow GPU trades sharpness for a steady 60 fps instead of dropping frames.
 *
 * Pure rules (no GL, no clock of its own; tests/dynamicResolution.test.ts). The renderer feeds
 * `frame(ms)` with the real time between two drawn frames and resizes its scene target when
 * `scale` changes. Frames are judged in windows of `window` ms of drawn time:
 *  - a window whose mean frame is over `slowMs` is slow; `slowWindows` slow windows in a row
 *    step the scale down (x `down`), never under `min`;
 *  - `calmWindows` windows in a row at or under `fastMs` step it back up one notch (x 1 / `down`,
 *    never over `max`); if that step proves slow again the scale comes back down and the next
 *    try waits twice as long (up to `calmMax` windows), so it never oscillates;
 *  - a frame longer than `ignoreMs` is not a slow frame, it is a stall (a scene load, a hidden
 *    tab, a GC pause): it is left out and the window starts over.
 * A resize costs a target reallocation, so steps are few and coarse.
 * Unreal: r.DynamicRes (the engine's own).
 */
export interface DynResOptions {
  min: number;
  max: number;
  /** Mean frame time over which a window is slow (ms): under ~50 fps. */
  slowMs: number;
  /** Mean frame time at or under which a window is calm (ms): a steady 60. */
  fastMs: number;
  /** Drawn time per window (ms). */
  window: number;
  slowWindows: number;
  calmWindows: number;
  calmMax: number;
  down: number;
  ignoreMs: number;
}

export const DYN_RES_DEFAULTS: DynResOptions = {
  min: 0.5,
  max: 1,
  slowMs: 20,
  fastMs: 17.2,
  window: 1000,
  slowWindows: 2,
  calmWindows: 8,
  calmMax: 64,
  down: 0.84,
  ignoreMs: 250,
};

export class DynamicResolution {
  readonly opts: DynResOptions;
  /** The render scale now, min..max. */
  scale: number;
  private sum = 0;
  private count = 0;
  private slowRun = 0;
  private calmRun = 0;
  /** Calm windows the next step up waits for (doubles when a step up fails). */
  private calmNeed: number;
  /** True for the windows right after a step up: a slow one means the step failed. */
  private probing = false;
  /** Windows judged so far, and whether the last one was slow (the graphics tier's governor reads them: quality.ts TierGovernor). */
  windows = 0;
  lastSlow = false;

  constructor(opts: Partial<DynResOptions> = {}, start?: number) {
    this.opts = { ...DYN_RES_DEFAULTS, ...opts };
    this.scale = clamp(start ?? this.opts.max, this.opts.min, this.opts.max);
    this.calmNeed = this.opts.calmWindows;
  }

  /** One drawn frame of `ms` real milliseconds. Returns true when `scale` changed. */
  frame(ms: number): boolean {
    const o = this.opts;
    if (!(ms > 0)) return false;
    if (ms > o.ignoreMs) {
      this.sum = 0;
      this.count = 0;
      return false;
    }
    this.sum += ms;
    this.count++;
    if (this.sum < o.window) return false;
    const mean = this.sum / this.count;
    this.sum = 0;
    this.count = 0;
    this.windows++;
    this.lastSlow = mean > o.slowMs;
    if (mean > o.slowMs) {
      this.calmRun = 0;
      this.slowRun++;
      if (this.slowRun < o.slowWindows) return false;
      this.slowRun = 0;
      if (this.probing) {
        // the step up did not hold: wait twice as long before the next try
        this.probing = false;
        this.calmNeed = Math.min(o.calmMax, this.calmNeed * 2);
      }
      return this.set(this.scale * o.down);
    }
    this.slowRun = 0;
    if (mean <= o.fastMs) {
      this.calmRun++;
      if (this.probing && this.calmRun >= 2) this.probing = false;
      if (this.calmRun >= this.calmNeed && this.scale < o.max) {
        this.calmRun = 0;
        this.probing = true;
        return this.set(this.scale / o.down);
      }
    } else this.calmRun = 0;
    return false;
  }

  /** True when the scale has no further down to go. */
  get atFloor(): boolean {
    return this.scale <= this.opts.min + 1e-6;
  }

  /**
   * A new floor and a new starting scale (a graphics tier change): the counts start over. Returns
   * true when `scale` changed.
   */
  configure(min: number, start: number): boolean {
    const o = this.opts;
    o.min = Math.min(min, o.max);
    this.sum = 0;
    this.count = 0;
    this.slowRun = 0;
    this.calmRun = 0;
    this.probing = false;
    this.calmNeed = o.calmWindows;
    const s = clamp(start, o.min, o.max);
    if (s === this.scale) return false;
    this.scale = s;
    return true;
  }

  private set(v: number): boolean {
    const o = this.opts;
    // snap to the ends, so a scale never sits a hair under max
    let s = clamp(v, o.min, o.max);
    if (o.max - s < 0.02) s = o.max;
    if (s - o.min < 0.02) s = o.min;
    if (s === this.scale) return false;
    this.scale = s;
    return true;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
