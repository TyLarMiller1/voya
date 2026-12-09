import * as THREE from 'three';

/**
 * The scare library's rules, pure and allocation-free (unit-tested in tests/scares.test.ts).
 * The runners in src/scares/kinds apply them to the scene every frame.
 */

/** Defaults of every scare parameter (scares.json may set each one per instance). */
export const SCARE_DEFAULTS = {
  staticCutout: { seconds: 2.6, back: 1.4, bedDb: -18 },
  // a failing contact: a stutter, two short deaths, a surge, a long death and back
  flicker: { pattern: 'mmamammmaamamaaaaamzmaaaaaaaammm', rate: 12, sound: 'sfx.scare.arc', volume: 0.9, end: 'on' as 'on' | 'off' },
  windowSlam: { hold: 1.4, shudder: 0.014, sound: 'sfx.scare.slam', volume: 0.6, lean: 0.03 },
  reflection: { behind: 1.1, delay: 0, hold: 6, cone: 24, range: 4.5, aim: [0.3, 0.35] },
  footstepsStop: { distance: 4.5, lag: 0.14, after: 1, minSteps: 6, maxSeconds: 40, sound: 'sfx.scare.step', volume: 0.9 },
  // a picture held for a beat on a screen: a cut in, a cut out (REDUCE FLASHING: longer and dimmer, never a strobe)
  screenFlash: { hold: 0.1, calmHold: 0.35, calmLevel: 0.45, sound: '', volume: 1 },
  // 2.6: close behind her (it fills the frame), a startled turn, the hit as it comes into the middle of her view
  unfold: { behind: 0.85, turn: 0.6, cone: 28, hold: 0.8, sound: '', volume: 1 },
  // 2.7: the hit and a static jolt eased off over the hold
  grab: { hold: 0.9, jolt: 0.55, sound: '', volume: 1 },
} as const;

/**
 * unfold: her look's share of the turn at `t` of `turn` s (0..1): a startled turn, quick off the
 * mark and settling onto it (an ease-out cubic after a 60 ms lag: she hears it before she moves).
 */
export function unfoldTurn(t: number, turn: number): number {
  const lag = 0.06;
  if (t <= lag) return 0;
  const k = (t - lag) / (turn > lag ? turn - lag : 1e-3);
  if (k >= 1) return 1;
  const u = 1 - k;
  return 1 - u * u * u;
}

/**
 * unfold: where the figure stands, `behind` m behind feet (x, z) facing `yaw` (radians, the
 * player's: 0 faces -Z), and its model turn (radians, a model faces +Z) so it faces her.
 * Writes [x, z, rotY] into `out`.
 */
export function unfoldPlace(x: number, z: number, yaw: number, behind: number, out: number[]): number[] {
  out[0] = x + Math.sin(yaw) * behind;
  out[1] = z + Math.cos(yaw) * behind;
  out[2] = yaw + Math.PI;
  return out;
}

/**
 * unfold: which way the figure stands from her (the "behind" heading, radians in the player's
 * yaw frame: unfoldPlace's `yaw`). Straight behind (`yaw`) when `clear(yaw)` says there is room;
 * else the nearest heading round from it in `stepDeg` steps (+step, -step, +2 step, ...) that is
 * clear; when none is, straight behind all the same. `clear(h)` tests a heading (the scene's
 * collision: no wall within reach of the figure, a floor under it); it is called at most
 * 360 / stepDeg + 1 times, once at the scare's start.
 */
export function unfoldHeading(yaw: number, clear: (heading: number) => boolean, stepDeg = 30): number {
  if (clear(yaw)) return yaw;
  const step = (stepDeg > 1 ? stepDeg : 1) * (Math.PI / 180);
  const n = Math.floor(Math.PI / step + 1e-6);
  for (let i = 1; i <= n; i++) {
    if (clear(yaw + i * step)) return yaw + i * step;
    if (i * step < Math.PI - 1e-6 && clear(yaw - i * step)) return yaw - i * step;
  }
  return yaw;
}

/**
 * screenFlash: how long the picture holds and how bright it shows (1 = the picture's own
 * level). REDUCE FLASHING: `calmHold` (never shorter than `hold`) at `calmLevel`, so one short
 * bright cut becomes one longer, dimmer one.
 */
export function screenFlashHold(hold: number, calmHold: number, calmLevel: number, calm: boolean): { seconds: number; level: number } {
  if (!calm) return { seconds: hold, level: 1 };
  return { seconds: calmHold > hold ? calmHold : hold, level: calmLevel < 1 ? calmLevel : 1 };
}

/** Every scare kind: how long its static cut-out holds the picture dark, at `t` s: 0 dead .. 1 back. */
export function cutoutLevel(t: number, seconds: number, back: number): number {
  if (t < seconds) return 0;
  if (back <= 0) return 1;
  const u = (t - seconds) / back;
  if (u >= 1) return 1;
  // the signal re-acquires: a blip, nothing, then it swells back
  if (u < 0.08) return 0.5;
  if (u < 0.2) return 0;
  const v = (u - 0.2) / 0.8;
  return v * v;
}

/** A light-style pattern letter as a level: a 0 (dark), m 1 (normal), z ~2.1 (a surge). */
export function patternLevel(ch: number): number {
  return (ch - 97) / 12;
}

/** The flicker's level at `t` s into `pattern` at `rate` steps a second (the step it is on). Past the end: -1. */
export function flickerLevel(pattern: string, rate: number, t: number): number {
  const i = Math.floor(t * rate);
  if (i < 0) return patternLevel(pattern.charCodeAt(0));
  if (i >= pattern.length) return -1;
  return patternLevel(pattern.charCodeAt(i));
}

/** REDUCE FLASHING: a flicker's level eased toward `target` at most `rate` per second, and never deeper than `floor` or brighter than `ceil`. */
export function calmLevel(now: number, target: number, dt: number, rate = 5, floor = 0.4, ceil = 1.25): number {
  const t = target < floor ? floor : target > ceil ? ceil : target;
  const d = t - now;
  const max = rate * dt;
  return now + (d > max ? max : d < -max ? -max : d);
}

/** Length of a polyline (m). */
export function pathLength(pts: readonly THREE.Vector3[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]);
  return L;
}

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();

/** Arc length (m) along the polyline of the point nearest `p` (in the XZ plane). */
export function projectOnPath(pts: readonly THREE.Vector3[], p: THREE.Vector3): number {
  let best = Infinity;
  let bestArc = 0;
  let arc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    _ab.set(pts[i].x - a.x, 0, pts[i].z - a.z);
    _ap.set(p.x - a.x, 0, p.z - a.z);
    const len2 = _ab.lengthSq();
    const seg = Math.sqrt(len2);
    let u = len2 > 0 ? _ap.dot(_ab) / len2 : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const dx = _ap.x - _ab.x * u;
    const dz = _ap.z - _ab.z * u;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) {
      best = d2;
      bestArc = arc + seg * u;
    }
    arc += pts[i].distanceTo(pts[i - 1]);
  }
  return bestArc;
}

/** The point at arc length `s` along the polyline (clamped to its ends) into `out`. */
export function pointOnPath(pts: readonly THREE.Vector3[], s: number, out: THREE.Vector3): THREE.Vector3 {
  if (pts.length === 0) return out.set(0, 0, 0);
  if (s <= 0 || pts.length === 1) return out.copy(pts[0]);
  let arc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = pts[i].distanceTo(pts[i - 1]);
    if (arc + seg >= s) return out.copy(pts[i - 1]).lerp(pts[i], seg > 0 ? (s - arc) / seg : 0);
    arc += seg;
  }
  return out.copy(pts[pts.length - 1]);
}

/** Mirror `p` across the plane through `c` with unit normal `n`, into `out`. */
export function mirrorPoint(p: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const d = (p.x - c.x) * n.x + (p.y - c.y) * n.y + (p.z - c.z) * n.z;
  return out.set(p.x - 2 * d * n.x, p.y - 2 * d * n.y, p.z - 2 * d * n.z);
}

/** Mirror a direction across a plane with unit normal `n`, into `out`. */
export function mirrorDir(v: THREE.Vector3, n: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const d = v.x * n.x + v.y * n.y + v.z * n.z;
  return out.set(v.x - 2 * d * n.x, v.y - 2 * d * n.y, v.z - 2 * d * n.z);
}

/**
 * Is the viewer at `eye`, looking along unit `fwd`, looking at the glass (centre `c`, outward
 * normal `n`): in front of it, within `range` m and within `coneDeg` of its centre.
 */
export function looksAt(eye: THREE.Vector3, fwd: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, coneDeg: number, range: number): boolean {
  const dx = c.x - eye.x;
  const dy = c.y - eye.y;
  const dz = c.z - eye.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > range || d < 1e-4) return false;
  // in front of the glass (the side its normal faces)
  if (-(dx * n.x + dy * n.y + dz * n.z) <= 0) return false;
  const cos = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / d;
  return cos >= Math.cos((coneDeg * Math.PI) / 180);
}

/**
 * The follower's footsteps (footstepsStop): it keeps time with Leah's steps, `lag` s after each,
 * and, once she has stopped (no step for `stopGap` s), takes `after` more steps at her last
 * cadence and stops. Pure state machine: feed it her steps and the clock; `due(t)` says when
 * one of its steps lands.
 */
export class FollowerSteps {
  /** Its steps scheduled (game times), at most a few. */
  private readonly queue = new Float64Array(8);
  private n = 0;
  private lastHers = -Infinity;
  private cadence = 0.55;
  private extra = 0;
  /** Its steps so far. */
  count = 0;
  /** It has stopped after she stopped (its last extra step taken); her next step starts it again. */
  stopped = false;

  constructor(private readonly lag: number, private readonly after: number, private readonly stopGap = 0.9) {}

  /** Leah stepped at `t`. */
  hers(t: number): void {
    // stopped: she walks on and it starts again
    this.stopped = false;
    if (this.lastHers > -Infinity) {
      const gap = t - this.lastHers;
      if (gap > 0.2 && gap < 1.2) this.cadence += (gap - this.cadence) * 0.5;
    }
    this.lastHers = t;
    this.extra = 0;
    this.push(t + this.lag);
  }

  private push(at: number): void {
    if (this.n < this.queue.length) this.queue[this.n++] = at;
  }

  /** True once for each of its steps whose time has come by `t`. Call until false. */
  due(t: number): boolean {
    if (this.stopped) return false;
    // she has stopped: it takes its last steps on her rhythm, then stops
    if (this.n === 0 && this.lastHers > -Infinity && t - this.lastHers > this.stopGap) {
      if (this.extra < this.after) {
        this.extra++;
        this.push(this.lastHers + this.lag + this.cadence * this.extra + 0.05 * this.extra);
      } else if (this.count > 0) {
        this.stopped = true;
        return false;
      }
    }
    if (this.n > 0 && this.queue[0] <= t) {
      for (let i = 1; i < this.n; i++) this.queue[i - 1] = this.queue[i];
      this.n--;
      this.count++;
      return true;
    }
    return false;
  }

  /** Seconds since her last step (Infinity: she has not stepped). */
  quietFor(t: number): number {
    return t - this.lastHers;
  }
}
