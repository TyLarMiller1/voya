/**
 * The follower's rules (1.3, the walk home): "it only moves when you're not looking". Pure:
 * no three.js, no context (tests/follower.test.ts). Follower.ts draws and sounds it.
 *
 * - He walks where she walked: `Trail` keeps her own footsteps (a point every TRAIL_STEP m), so he
 *   never stands in a wall or a prop and never needs a path of his own.
 * - `FollowerMind` says how far behind her he wants to be. The longer she does not look, the
 *   closer (`followGap` over the unwatched clock `u`); a look holds him where he stands and gives
 *   some of that time back. Under a phone call he keeps `callGap`.
 * - Watching him has a price: after `stare` s of it the street's lights stutter and go
 *   (`darkLevel`), and in the dark he takes `darkStep` m.
 *
 * Unreal: an actor component on the pawn (a TArray of FVector for the trail) and a small state
 * machine in the follower's Blueprint; the curve a UCurveFloat.
 */

/** Metres between two points of the trail, and how many are kept (~240 m). */
export const TRAIL_STEP = 0.4;
const TRAIL_CAP = 600;
/** Moved further than this in one go (m): put there (a checkpoint, the fall net), not walked: the trail starts again. */
const TRAIL_JUMP = 2.5;

export class Trail {
  private readonly x = new Float64Array(TRAIL_CAP);
  private readonly y = new Float64Array(TRAIL_CAP);
  private readonly z = new Float64Array(TRAIL_CAP);
  /** Distance walked at each point. */
  private readonly s = new Float64Array(TRAIL_CAP);
  private n = 0;
  /** Distance walked to where she is now. */
  total = 0;
  /** The place asked for by `at`. */
  outX = 0;
  outY = 0;
  outZ = 0;

  clear(): void {
    this.n = 0;
    this.total = 0;
  }

  /** How far back the trail goes (m). */
  get length(): number {
    return this.n === 0 ? 0 : this.total - this.s[this.n > TRAIL_CAP ? this.n % TRAIL_CAP : 0];
  }

  /** She is at (x, y, z) now. Every frame; allocation-free. Returns false when the trail was started again. */
  push(x: number, y: number, z: number): boolean {
    if (this.n === 0) {
      this.add(x, y, z, 0);
      return false;
    }
    const i = (this.n - 1) % TRAIL_CAP;
    const d = Math.hypot(x - this.x[i], z - this.z[i]);
    if (d > TRAIL_JUMP) {
      this.clear();
      this.add(x, y, z, 0);
      return false;
    }
    this.total = this.s[i] + d;
    if (d >= TRAIL_STEP) this.add(x, y, z, this.total);
    return true;
  }

  private add(x: number, y: number, z: number, s: number): void {
    const i = this.n % TRAIL_CAP;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.s[i] = s;
    this.n++;
    this.total = s;
  }

  /** The point `s` m along into outX/Y/Z (clamped to what is kept). */
  at(s: number): void {
    const first = Math.max(0, this.n - TRAIL_CAP);
    let lo = first;
    let hi = this.n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.s[mid % TRAIL_CAP] <= s) lo = mid;
      else hi = mid - 1;
    }
    const a = lo % TRAIL_CAP;
    const b = Math.min(lo + 1, this.n - 1) % TRAIL_CAP;
    const len = this.s[b] - this.s[a];
    let k = len > 1e-6 ? (s - this.s[a]) / len : 0;
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    this.outX = this.x[a] + (this.x[b] - this.x[a]) * k;
    this.outY = k > 0.5 ? this.y[b] : this.y[a];
    this.outZ = this.z[a] + (this.z[b] - this.z[a]) * k;
  }
}

/** A place he never stands: a gate she may turn back through, her stoop's steps. */
export interface KeepOut { x: number; z: number; r: number }

/**
 * The furthest point along her trail he may stand at, looking back from `s` but never behind
 * `from`: outside every keep-out and at least `min` m from her as the crow flies (she may have
 * turned back past him). -1: none, he stays where he is. Leaves the place in trail.out*.
 */
export function restingPlace(trail: Trail, s: number, from: number, px: number, pz: number, min: number, keep: readonly KeepOut[]): number {
  for (let at = s; at >= from; at -= 0.25) {
    trail.at(at);
    const x = trail.outX;
    const z = trail.outZ;
    if (Math.hypot(x - px, z - pz) < min) continue;
    let ok = true;
    for (let i = 0; i < keep.length; i++) {
      const k = keep[i];
      if (Math.hypot(x - k.x, z - k.z) < k.r) {
        ok = false;
        break;
      }
    }
    if (ok) return at;
  }
  return -1;
}

export interface FollowerTuning {
  /** Metres behind her when he starts, and at his closest. */
  far: number;
  min: number;
  /** Seconds unwatched from the one to the other. */
  close: number;
  /** He keeps this far while Peter is on the line. */
  callGap: number;
  /** Unwatched seconds a second of looking gives back, and the most one look can. */
  giveBack: number;
  giveMax: number;
  /** Seconds of watching before the lights go; the metres he takes in the dark. */
  stare: number;
  darkStep: number;
  /** Seconds after a look before he moves. */
  grace: number;
}

export const FOLLOWER_DEFAULTS: FollowerTuning = { far: 11, min: 1.25, close: 38, callGap: 6, giveBack: 0.45, giveMax: 4, stare: 5, darkStep: 2.4, grace: 0.25 };

/** How far behind her he wants to be after `u` s unwatched: quick to be noticed closer, slow for the last metres. */
export function followGap(u: number, t: FollowerTuning): number {
  const k = Math.min(1, Math.max(0, u / t.close));
  return t.min + (t.far - t.min) * Math.pow(1 - k, 1.35);
}

/** The lights' warning stutter, the dark, and their coming back (s). */
export const DARK_WARN = 0.7;
export const DARK_HOLD = 0.5;
export const DARK_BACK = 0.35;
export const DARK_TOTAL = DARK_WARN + DARK_HOLD + DARK_BACK;
const STUTTER = [1, 0.45, 0.9, 0.3, 1, 0.55, 0.2];

/** The picture's light (0..1) `t` s into the lights going out; `calm` (REDUCE FLASHING): one slow dip, no stutter. */
export function darkLevel(t: number, calm: boolean): number {
  if (t < 0 || t >= DARK_TOTAL) return 1;
  if (t < DARK_WARN) {
    if (calm) return 1 - t / DARK_WARN;
    return STUTTER[Math.min(STUTTER.length - 1, Math.floor((t / DARK_WARN) * STUTTER.length))];
  }
  if (t < DARK_WARN + DARK_HOLD) return 0;
  const k = (t - DARK_WARN - DARK_HOLD) / DARK_BACK;
  return calm ? k : k < 0.3 ? 0.35 : k < 0.5 ? 0.1 : 0.4 + 0.6 * k;
}

export class FollowerMind {
  /** The unwatched clock (s): how close he wants to be. */
  u = 0;
  /** Seconds of the look in progress (0: not looking) and since the last one ended. */
  look = 0;
  away = 0;
  /** Looks so far that held him in view. */
  looks = 0;
  /** Seconds into the lights going out (-1: they are on). */
  dark = -1;
  private stare = 0;
  private given = 0;
  private stepped = false;

  constructor(readonly t: FollowerTuning) {}

  reset(u = 0): void {
    this.u = u;
    this.look = this.away = this.looks = this.stare = this.given = 0;
    this.dark = -1;
    this.stepped = false;
  }

  /** One frame. `watched`: any of him could be in her sight. `call`: Peter is on the line (no dark then). */
  update(dt: number, watched: boolean, call: boolean): void {
    if (this.dark >= 0) {
      this.dark += dt;
      if (this.dark >= DARK_TOTAL) this.dark = -1;
      return;
    }
    if (watched) {
      if (this.look === 0) this.given = 0;
      this.look += dt;
      this.away = 0;
      if (this.look - dt < 0.3 && this.look >= 0.3) this.looks++;
      const give = Math.min(this.t.giveBack * dt, this.t.giveMax - this.given, this.u);
      this.u -= give;
      this.given += give;
      if (!call) this.stare += dt;
      if (this.stare >= this.t.stare) {
        this.stare = 0;
        this.dark = 0;
        this.stepped = false;
      }
      return;
    }
    this.look = 0;
    this.away += dt;
    if (this.away > 1.5) this.stare = 0;
    if (this.away > this.t.grace) this.u = Math.min(this.t.close, this.u + dt);
  }

  /** He may move now: she is not looking and has not just been. */
  get free(): boolean {
    return this.dark < 0 && this.look === 0 && this.away > this.t.grace;
  }

  /** Once per dark, while nothing can be seen: true when he takes his step. */
  darkStep(): boolean {
    if (this.stepped || this.dark < DARK_WARN + 0.1 || this.dark >= DARK_WARN + DARK_HOLD) return false;
    this.stepped = true;
    return true;
  }

  gap(call: boolean): number {
    const g = followGap(this.u, this.t);
    return call && g < this.t.callGap ? this.t.callGap : g;
  }
}

/** His pose at a distance (index into Follower.ts POSES): straight far off, more wrong the closer he is. */
export function poseFor(gap: number, looks: number): number {
  if (gap > 9) return 0;
  if (gap > 6) return 1;
  if (gap > 3.4) return looks % 2 ? 2 : 1;
  if (gap > 2) return 3;
  return 4;
}
