/**
 * The pure rules of 2.6's haunts among the hanging suits (depot/rowHaunts.ts), unit-tested in
 * tests/depotHaunts.test.ts. One law: they only move when she is not looking.
 *
 *  - inFrame: a point is in the picture (its horizontal field, with a margin): conservative, so
 *    nothing is ever moved that could be on screen.
 *  - Gaze: she has looked at it: held near the middle of the view for GAZE_SECONDS. Unwatched: it
 *    has been out of the picture for a while.
 *  - Trail: the way she came, a point a metre.
 * Unreal: the same maths on the player camera manager, a tick on each haunt's actor.
 */

/** Seconds a haunt is held in her look before it counts as seen. */
export const GAZE_SECONDS = 0.35;

/** Whether (px, pz) is within `halfDeg` of the view's heading (fx, fz) from the eye (ex, ez); anything within 0.6 m counts as in frame. */
export function inFrame(ex: number, ez: number, fx: number, fz: number, px: number, pz: number, halfDeg: number): boolean {
  const dx = px - ex;
  const dz = pz - ez;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 0.6) return true;
  const f = Math.sqrt(fx * fx + fz * fz);
  if (f < 1e-4) return true;
  return (dx * fx + dz * fz) / (d * f) >= Math.cos((halfDeg * Math.PI) / 180);
}

/** Half the horizontal field of view (deg) for a vertical one and an aspect. */
export function halfWidthDeg(vFovDeg: number, aspect: number): number {
  return (Math.atan(Math.tan((vFovDeg * Math.PI) / 360) * aspect) * 180) / Math.PI;
}

/** Looked at long enough, and how long it has been out of the picture. */
export class Gaze {
  /** She has looked at it (sticks until reset). */
  seen = false;
  /** Seconds since it was last in the picture. */
  away = 0;
  private held = 0;

  reset(): void {
    this.seen = false;
    this.away = 0;
    this.held = 0;
  }

  /** `looked`: near the middle of the view, near enough, a clear line. `framed`: anywhere in the picture. True on the frame it becomes seen. */
  step(looked: boolean, framed: boolean, dt: number): boolean {
    this.away = framed ? 0 : this.away + dt;
    this.held = looked ? this.held + dt : 0;
    if (this.seen || this.held < GAZE_SECONDS) return false;
    this.seen = true;
    return true;
  }
}

/** The way she came: her feet every `step` m, the last `n` of them (allocation-free). */
export class Trail {
  readonly xs: Float32Array;
  readonly zs: Float32Array;
  /** Points held. */
  count = 0;
  private head = -1;

  constructor(readonly n: number, readonly step: number) {
    this.xs = new Float32Array(n);
    this.zs = new Float32Array(n);
  }

  clear(): void {
    this.count = 0;
    this.head = -1;
  }

  add(x: number, z: number): void {
    if (this.count > 0) {
      const dx = x - this.xs[this.head];
      const dz = z - this.zs[this.head];
      if (dx * dx + dz * dz < this.step * this.step) return;
    }
    this.head = (this.head + 1) % this.n;
    this.xs[this.head] = x;
    this.zs[this.head] = z;
    if (this.count < this.n) this.count++;
  }

  /** The buffer index of the point `back` steps ago (0: the newest), or -1. */
  at(back: number): number {
    return back < 0 || back >= this.count ? -1 : (this.head - back + this.n) % this.n;
  }
}

/** The slot next to `i` that brings it nearer to `z` along a rail whose slot k stands at zs[k]; `i` when it is as near as it gets (it never comes to the slot beside her within `keep` m). */
export function nearerSlot(i: number, zs: readonly number[], z: number, keep: number): number {
  const now = Math.abs(zs[i] - z);
  let best = i;
  for (const k of [i - 1, i + 1]) {
    if (k < 0 || k >= zs.length) continue;
    const d = Math.abs(zs[k] - z);
    if (d < now && d >= keep && (best === i || d < Math.abs(zs[best] - z))) best = k;
  }
  return best;
}
