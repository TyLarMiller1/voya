import type { TraversalDef, Vec3Tuple } from '../data/schema';
import { LUNGE_DEFAULTS, LUNGE_DONE, LUNGE_START, LungeBody, leapSpeed, lungeBlocked, type LungeAim, type LungeTuning, type LungeWorld } from './lungeLogic.js';

/**
 * The chase's rules, pure and allocation-free after construction (unit-tested in
 * tests/chaseLogic.test.ts); ChaseSystem and Traversal apply them to the scene every frame.
 *
 *  - ChasePath: the eater's spline, a Catmull-Rom curve through a scene path's points, sampled
 *    once into a polyline with arc lengths; points and tangents by distance along it, and Leah's
 *    progress (her position projected onto it, searched near where she was last, so a path that
 *    doubles back never jumps to the other leg).
 *  - chaseSpeed: the rubber band. The eater runs `base` m/s at the start gap, faster the further
 *    behind it falls (`chaseRubber` m/s per metre of gap, up to `max`), slower as it closes, never
 *    under `min` (> 0: a minimum pressure, so it always closes on a player who stops).
 *  - ChaseMind: its progress along the path and what it knows. Losing sight of her (a wall
 *    between its eye and hers for `chaseSightLose` s; see-through boxes never hide her) buys
 *    `losBuy` s of hesitation (it slows to `chaseHesitate` of its speed, searching), then it
 *    follows the path on at `chaseSearch` until it sees her again. The dampener burned (`burst`)
 *    makes her invisible to it for `seconds`: it loses her, slows the same way and cannot catch
 *    her. Close behind her and seeing her (within `chaseLungeRange`) it lunges: a body with
 *    momentum (LungeBody, lungeLogic.ts) thrown past her side into what is ahead of her or onto
 *    the wet road, down and scrabbling, then up and on from where it lies; no catch mid-lunge.
 *    Within `catchDistance` (and not bursting) she is caught; past `scriptedAt` m along the
 *    path the catch is the scene's (`scripted`); at the path's end without a scripted point she
 *    has escaped.
 *  - Traversal (vault, squeeze): where she stands relative to an obstacle or a gap, the vault's
 *    canned hop (feet along the crossing, an arc over the top, the eye tucked), the squeeze's
 *    sidestep share by how deep into the gap she is.
 *  - windowBreath: the static of every suit in a window rising and falling as the eater passes,
 *    like something breathing.
 *
 * Unreal: CHASE_DEFAULTS are the chase subsystem's UPROPERTY defaults (a scene's DT_SceneTuning
 * `chase*` rows override them); the path is a USplineComponent (Catmull-Rom = its curve type
 * "Curve" with auto tangents, close enough for a pursuer) and the projection its
 * FindInputKeyClosestToWorldLocation; the mind a tick on the eater actor.
 */

/** Design numbers (scenes.json `tuning` keys, read once per scene; data wins). */
export const CHASE_DEFAULTS = {
  /** Rubber band: m/s added per metre the gap is over the start gap (taken off under it). */
  chaseRubber: 0.35,
  /** While it hesitates (sight just lost) or she burns the dampener, it moves at this share of its speed. */
  chaseHesitate: 0.2,
  /** After the hesitation, still without sight of her, it follows the path at this share. */
  chaseSearch: 0.8,
  /** A wall must stand between them this long (s) before it has lost her (a post flicking past is not cover). */
  chaseSightLose: 0.25,
  /** Its eye over the path (m): the sight line runs from here to hers. */
  chaseEyeHeight: 1.9,
  /** Caught: the beat held (s) before the fade, and the fade to black (s). */
  chaseCaughtHold: 0.6,
  chaseFadeOut: 0.7,
  /** Her stamina drains at this share of its usual rate while the chase runs (fear keeps her going). */
  chaseStamina: 0.75,
  /** And comes back this many times faster (her regen rates walking, standing, crouched): winded spells are short, still slower than it. */
  chaseRegen: 1,
  /** Within this many metres of the path's end (no scripted point) she has escaped. */
  chaseEndMargin: 1.5,
  /** How far along the path (m) her progress is searched from where it was last frame. */
  chaseProjectWindow: 6,
  /** The chase bed's level (linear volume) and its peak layer's when the scene raises it. */
  chaseMusicVolume: 0.5,
  chasePeakVolume: 0.55,
  // ---- traversal ----
  /** A vault: the hop's time (s), the reach (m) from the obstacle's face where it can start, the landing (m) beyond its far face. */
  vaultTime: 0.75,
  vaultReach: 0.9,
  vaultLand: 0.55,
  /** Winded (stamina emptied), the hop takes this many times `vaultTime`: a heavy scramble, not a vault. */
  vaultWindedTime: 1.45,
  /** She must face across the obstacle within this angle (deg) to vault it. */
  vaultFaceDeg: 55,
  /** Clearance (m) of her feet over the obstacle's top at the hop's crest, and how far the eye tucks down (m). */
  vaultClear: 0.12,
  vaultTuck: 0.45,
  /** The camera's roll at the crest (deg). */
  vaultRollDeg: 6,
  /** A squeeze: the share of her speed she keeps deep in the gap, the camera's roll (deg), and a scrape every this many metres. */
  squeezeSpeed: 0.45,
  squeezeRollDeg: 7,
  squeezeScrapeEvery: 0.55,
  /** The squeeze eases in and out over this many metres at each end of the gap. */
  squeezeEase: 0.35,
  // ---- the windows ----
  /** A window's suits answer the eater from this far (m); all of it at `chaseBreathNear`. */
  chaseBreathFar: 14,
  chaseBreathNear: 3,
  /** Their static's resting share (when the eater is far) and how deep the breath goes near it. */
  chaseBreathFloor: 0.35,
  chaseBreathDepth: 0.35,
  /** One breath (s). */
  chaseBreathPeriod: 3.4,
  // ---- the near misses (the lunge: a body, lungeLogic.ts) ----
  /** It lunges once it is this close behind her along the path (m), seeing her (never lost, never in a burst); 0: never (a scene with near misses sets it). */
  chaseLungeRange: 0,
  /** The body's numbers (lungeLogic.ts LUNGE_DEFAULTS: the gather, the arc, the grip, the slam, the scramble). */
  ...LUNGE_DEFAULTS,
  /** At most this many lunges a run (a catch after them is a catch), and this long (s) after it is up from one before another. */
  chaseLungeMax: 3,
  chaseLungeCooldown: 4,
  /** The shot of adrenaline a miss gives her: this share of a full stamina at once. */
  chaseAdrenaline: 0.4,
  // ---- the reveal's surge ----
  /** A start with a surge (ChaseSystem.start({ surge: true }): 2.7's reveal) runs at `max` for this long (s) ... */
  chaseSurge: 2.5,
  /** ... while it is further than this behind her (m): it comes out of the dark at full tilt, then the rubber band has it. */
  chaseSurgeGap: 6,
};
export type ChaseTuning = { -readonly [K in keyof typeof CHASE_DEFAULTS]: number };

/** The scenes.json tuning unit of each key (validated against SCENE_TUNING_UNITS when a scene writes one). */
export const CHASE_TUNING_UNITS: Record<keyof ChaseTuning, 'm' | 'mps' | 's' | 'deg' | 'ratio' | 'count'> = {
  chaseRubber: 'ratio',
  chaseHesitate: 'ratio',
  chaseSearch: 'ratio',
  chaseSightLose: 's',
  chaseEyeHeight: 'm',
  chaseCaughtHold: 's',
  chaseFadeOut: 's',
  chaseStamina: 'ratio',
  chaseRegen: 'ratio',
  chaseEndMargin: 'm',
  chaseProjectWindow: 'm',
  chaseMusicVolume: 'ratio',
  chasePeakVolume: 'ratio',
  vaultTime: 's',
  vaultReach: 'm',
  vaultLand: 'm',
  vaultWindedTime: 'ratio',
  vaultFaceDeg: 'deg',
  vaultClear: 'm',
  vaultTuck: 'm',
  vaultRollDeg: 'deg',
  squeezeSpeed: 'ratio',
  squeezeRollDeg: 'deg',
  squeezeScrapeEvery: 'm',
  squeezeEase: 'm',
  chaseBreathFar: 'm',
  chaseBreathNear: 'm',
  chaseBreathFloor: 'ratio',
  chaseBreathDepth: 'ratio',
  chaseBreathPeriod: 's',
  chaseLungeRange: 'm',
  chaseLungeGather: 's',
  chaseLungeAir: 's',
  chaseLungeSpeed: 'mps',
  chaseLungePast: 'm',
  chaseLungeWide: 'm',
  chaseLungeGrip: 'ratio',
  chaseLungeSpin: 'deg',
  chaseLungeRebound: 'ratio',
  chaseLungeDown: 's',
  chaseLungeRise: 's',
  chaseLungeRejoin: 'mps',
  chaseLungeReach: 'm',
  chaseLungeAccel: 'mps',
  chaseLungeFlee: 'mps',
  chaseLungeMax: 'count',
  chaseLungeCooldown: 's',
  chaseAdrenaline: 'ratio',
  chaseSurge: 's',
  chaseSurgeGap: 'm',
};

/** The defaults with a scene's `tuning` rows over them (a number, or `{ value }`). */
export function chaseTuning(rows: Record<string, number | { value: number }> | undefined, out: ChaseTuning = { ...CHASE_DEFAULTS }): ChaseTuning {
  const keys = Object.keys(CHASE_DEFAULTS) as (keyof ChaseTuning)[];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const r = rows?.[k];
    const v = typeof r === 'number' ? r : r && typeof r.value === 'number' ? r.value : undefined;
    out[k] = v !== undefined && Number.isFinite(v) ? v : CHASE_DEFAULTS[k];
  }
  return out;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => {
  if (b === a) return x >= b ? 1 : 0;
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** A point written by the path (THREE.Vector3 fits). */
export interface XYZ {
  x: number;
  y: number;
  z: number;
}

/** Sample spacing of the path's polyline (m). */
export const PATH_STEP = 0.25;

/**
 * The eater's spline: a uniform Catmull-Rom curve through `points` (the ends doubled), sampled
 * every ~PATH_STEP m into a polyline with cumulative arc lengths. Distances along it are metres.
 */
export class ChasePath {
  readonly length: number;
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly zs: Float64Array;
  private readonly ss: Float64Array;
  private readonly n: number;
  /** Horizontal distance from the last projected point to the path (m). */
  lastOffset = 0;

  constructor(points: readonly Vec3Tuple[]) {
    const P = points.length >= 2 ? points : points.length === 1 ? [points[0], points[0]] : ([[0, 0, 0], [0, 0, 0]] as Vec3Tuple[]);
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    const at = (i: number) => P[i < 0 ? 0 : i >= P.length ? P.length - 1 : i];
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
      const chord = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
      const m = Math.max(1, Math.ceil(chord / PATH_STEP));
      for (let k = i === 0 ? 0 : 1; k <= m; k++) {
        const t = k / m;
        const t2 = t * t;
        const t3 = t2 * t;
        const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        xs.push(cr(p0[0], p1[0], p2[0], p3[0]));
        ys.push(cr(p0[1], p1[1], p2[1], p3[1]));
        zs.push(cr(p0[2], p1[2], p2[2], p3[2]));
      }
    }
    this.n = xs.length;
    this.xs = Float64Array.from(xs);
    this.ys = Float64Array.from(ys);
    this.zs = Float64Array.from(zs);
    this.ss = new Float64Array(this.n);
    for (let i = 1; i < this.n; i++) this.ss[i] = this.ss[i - 1] + Math.hypot(this.xs[i] - this.xs[i - 1], this.ys[i] - this.ys[i - 1], this.zs[i] - this.zs[i - 1]);
    this.length = this.n > 1 ? this.ss[this.n - 1] : 0;
  }

  /** Index of the segment holding distance s (binary search). */
  private seg(s: number): number {
    let lo = 0;
    let hi = this.n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.ss[mid] <= s) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  /** The point `s` m along the path (clamped to its ends) into `out`. */
  pointAt(s: number, out: XYZ): XYZ {
    if (this.n < 2) {
      out.x = this.xs[0] ?? 0;
      out.y = this.ys[0] ?? 0;
      out.z = this.zs[0] ?? 0;
      return out;
    }
    const c = s < 0 ? 0 : s > this.length ? this.length : s;
    const i = this.seg(c);
    const L = this.ss[i + 1] - this.ss[i];
    const u = L > 1e-9 ? (c - this.ss[i]) / L : 0;
    out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * u;
    out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * u;
    out.z = this.zs[i] + (this.zs[i + 1] - this.zs[i]) * u;
    return out;
  }

  /** The unit horizontal direction of travel at `s` (x, z; y 0) into `out`. */
  tangentAt(s: number, out: XYZ): XYZ {
    out.x = 0;
    out.y = 0;
    out.z = 1;
    if (this.n < 2) return out;
    const c = s < 0 ? 0 : s > this.length ? this.length : s;
    let i = this.seg(c);
    // a zero-length segment (doubled points) borrows its neighbour's direction
    for (let k = 0; k < 4; k++) {
      const dx = this.xs[i + 1] - this.xs[i];
      const dz = this.zs[i + 1] - this.zs[i];
      const l = Math.hypot(dx, dz);
      if (l > 1e-6) {
        out.x = dx / l;
        out.z = dz / l;
        return out;
      }
      i = i + 1 < this.n - 1 ? i + 1 : Math.max(0, i - 1);
    }
    return out;
  }

  /**
   * Leah's progress: the distance along the path of the point nearest (x, z) (horizontal), looked
   * for within `window` m of `hint` (Infinity: the whole path). `lastOffset` keeps her distance
   * from it.
   */
  project(x: number, z: number, hint = 0, window = Infinity): number {
    if (this.n < 2) {
      this.lastOffset = Math.hypot(x - (this.xs[0] ?? 0), z - (this.zs[0] ?? 0));
      return 0;
    }
    const lo = window === Infinity ? 0 : this.seg(Math.max(0, hint - window));
    const hi = window === Infinity ? this.n - 2 : Math.min(this.n - 2, this.seg(Math.min(this.length, hint + window)));
    let best = Infinity;
    let bestS = 0;
    for (let i = lo; i <= hi; i++) {
      const ax = this.xs[i];
      const az = this.zs[i];
      const dx = this.xs[i + 1] - ax;
      const dz = this.zs[i + 1] - az;
      const l2 = dx * dx + dz * dz;
      let u = l2 > 1e-12 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const px = ax + dx * u - x;
      const pz = az + dz * u - z;
      const d2 = px * px + pz * pz;
      if (d2 < best) {
        best = d2;
        bestS = this.ss[i] + (this.ss[i + 1] - this.ss[i]) * u;
      }
    }
    this.lastOffset = Math.sqrt(best);
    return bestS;
  }
}

/**
 * The rubber band: the eater's speed (m/s) for a gap of `gap` m (along the path, |gap|): `base`
 * at `startGap`, `rubber` m/s more per metre further, less per metre nearer, within [min, max].
 */
export function chaseSpeed(gap: number, base: number, min: number, max: number, rubber: number, startGap: number): number {
  const v = base + rubber * (Math.abs(gap) - startGap);
  return v < min ? min : v > max ? max : v;
}

/** What the chase is doing. */
export type ChasePhase = 'idle' | 'running' | 'caught' | 'scripted' | 'escaped';
/** A change ChaseMind reports from a step ('' = none). */
export type ChaseChange = '' | 'lost' | 'regained' | 'caught' | 'scripted' | 'escaped';

/** The numbers ChaseMind runs on: the scene's chase row and its tuning. */
export interface ChaseRules {
  base: number;
  min: number;
  max: number;
  catchDistance: number;
  startGap: number;
  losBuy: number;
  /** Metres along the path from which the catch is the scene's (< 0: none). */
  scriptedAt: number;
  length: number;
  /** Path stretches (pairs [a, b], m) where no lunge may start (lungeBlocks: the arcs over the wall and the heap). */
  lungeBlocks?: readonly number[];
  T: Pick<ChaseTuning, 'chaseRubber' | 'chaseHesitate' | 'chaseSearch' | 'chaseSightLose' | 'chaseEndMargin'>
    & Partial<Pick<ChaseTuning, 'chaseLungeRange' | 'chaseLungeMax' | 'chaseLungeCooldown' | 'chaseSurgeGap'>>
    & Partial<LungeTuning>;
}

/**
 * What it will miss her on (ChaseSystem: a probe of the set beside her). Without one (the unit
 * tests' open road) it skids past one side, then tears at her coat past the other.
 */
export interface LungeAimer {
  /** Fill `out` for a lunge from (eaterS, eaterW) at her (herS, herW); `n` is the lunge's number this run (1..). */
  aim(eaterS: number, eaterW: number, herS: number, herW: number, n: number, out: LungeAim): void;
}

/** A leap may need at most this share of its top speed: it springs only when it can come down past her (ahead of her, in her view: never short, beside or behind her). */
export const LEAP_SHORT = 1;
/** The leap aims at her speed plus what she is gaining (her acceleration x HER_LEAD_TIME s, at most HER_LEAD_MAX m/s): she is speeding up out of a stop or a vault, and it lands ahead of where she will be, not beside her. */
export const HER_LEAD_TIME = 0.45;
export const HER_LEAD_MAX = 2;

/** The eater's progress and its knowledge of her: one per chase (ChaseSystem). */
export class ChaseMind {
  phase: ChasePhase = 'idle';
  /** The eater's distance along the path (m). */
  s = 0;
  /** Its offset across the path (m, + to the left of the way it runs): a lunge throws it off the line; it eases back on. */
  w = 0;
  /** Its height over the road (m): the lunge's arc. */
  y = 0;
  /** Hers (m) and the gap between (m, + = it is behind her). */
  herS = 0;
  gap = 0;
  /** Her speed along the path (m/s, eased). */
  herV = 0;
  /** Her acceleration along the path (m/s^2, eased). */
  herA = 0;
  /** Her speed as a leap leads her (m/s): her speed plus what she is gaining (set each step, before the aim). */
  lead = 0;
  /** Its speed this frame (m/s, along the path). */
  speed = 0;
  /** It has lost her (no sight for chaseSightLose s, or she is burning the dampener). */
  lost = false;
  /** Seconds of hesitation left (sight just lost). */
  hesitate = 0;
  /** Seconds of the dampener's burst left. */
  burst = 0;
  /** Seconds the line between them has been blocked. */
  blockedT = 0;
  /** The lunge's body (lungeLogic.ts): active while it gathers, flies, slides or slams, lies and gets up. */
  readonly body = new LungeBody();
  /** Lunges made this run, seconds before another may start. */
  lunges = 0;
  lungeWait = 0;
  /** What the lunge did in the last step (LUNGE_* bits of lungeLogic.ts). */
  lungeEvents = 0;
  /** Seconds of the opening surge left (0: none). */
  surge = 0;
  /** Out of a lunge: its speed builds from a standstill (m/s now; Infinity: no limit). */
  rampV = Infinity;
  private readonly aimOut: LungeAim = { cause: 'skid', side: 1, wide: 0, past: -1 };

  /**
   * Start (or restart) with her at `herS`: it is `startGap` m behind her along the path; with
   * `surge` s it comes at `max` for that long while further than `chaseSurgeGap` behind her.
   */
  start(herS: number, startGap: number, surge = 0): void {
    this.phase = 'running';
    this.herS = herS;
    this.herV = 0;
    this.herA = 0;
    this.lead = 0;
    this.s = Math.max(0, herS - startGap);
    this.w = this.y = 0;
    this.gap = herS - this.s;
    this.speed = 0;
    this.lost = false;
    this.hesitate = this.burst = this.blockedT = 0;
    this.body.reset();
    this.lunges = 0;
    this.lungeWait = 0;
    this.lungeEvents = 0;
    this.rampV = Infinity;
    this.surge = surge > 0 ? surge : 0;
  }

  /** In the air at her (the gather and the leap). */
  lunging(): boolean {
    return this.body.phase === 'gather' || this.body.phase === 'air';
  }

  /** Down on the road after a miss (the slide, the slam, the scramble, getting up): her window. */
  recovering(): boolean {
    return this.body.grounded;
  }

  /** The dampener burned: invisible to it for `seconds`. */
  burn(seconds: number): void {
    if (this.phase !== 'running') return;
    this.burst = Math.max(this.burst, seconds);
  }

  /**
   * One frame: her progress `herS` (and her offset `herW` across the path), the sight line clear
   * this frame; `world` the set's solids for a lunge's body, `aimer` its choice of what to miss
   * her on. Moves the eater and reports a change (one per step; the scripted/escaped ends win).
   */
  step(dt: number, herS: number, clear: boolean, R: ChaseRules, herW = 0, world: LungeWorld | null = null, aimer: LungeAimer | null = null): ChaseChange {
    this.lungeEvents = 0;
    if (this.phase !== 'running' || !(dt > 0)) return '';
    // her speed along the path, eased (where a leap aims)
    const hv = (herS - this.herS) / dt;
    const v0 = this.herV;
    this.herV += ((Number.isFinite(hv) ? hv : 0) - this.herV) * Math.min(1, dt / 0.15);
    // and where it is going: speeding up (out of a stop, a vault), the leap leads her by what she is gaining
    this.herA += ((this.herV - v0) / dt - this.herA) * Math.min(1, dt / 0.15);
    const lead = this.herV + Math.min(HER_LEAD_MAX, Math.max(0, this.herA) * HER_LEAD_TIME);
    this.lead = lead;
    this.herS = herS;
    if (R.scriptedAt >= 0 && herS >= R.scriptedAt) {
      this.body.reset();
      this.phase = 'scripted';
      return 'scripted';
    }
    if (R.scriptedAt < 0 && herS >= R.length - R.T.chaseEndMargin) {
      this.phase = 'escaped';
      return 'escaped';
    }
    let change: ChaseChange = '';
    if (this.burst > 0) this.burst = Math.max(0, this.burst - dt);
    this.blockedT = clear ? 0 : this.blockedT + dt;
    const lostNow = this.burst > 0 || this.blockedT >= R.T.chaseSightLose;
    if (lostNow && !this.lost) {
      this.lost = true;
      this.hesitate = R.losBuy;
      change = 'lost';
    } else if (!lostNow && this.lost) {
      this.lost = false;
      this.hesitate = 0;
      change = 'regained';
    }
    if (this.lungeWait > 0) this.lungeWait = Math.max(0, this.lungeWait - dt);
    const B = this.body;
    // a gather is called off when it loses her; once it has sprung, the leap is the leap
    if (B.phase === 'gather' && this.lost) B.reset();
    const gap0 = herS - this.s;
    const range = R.T.chaseLungeRange ?? 0;
    let started = 0;
    if (!B.active && range > 0 && !this.lost && this.burst <= 0 && this.lungeWait <= 0 && this.lunges < (R.T.chaseLungeMax ?? 0)
      && gap0 > 0.5 && gap0 <= range && this.herV >= (R.T.chaseLungeFlee ?? LUNGE_DEFAULTS.chaseLungeFlee) && !lungeBlocked(R.lungeBlocks, this.s)
      && leapSpeed(gap0, lead, R.T as LungeTuning) <= (R.T.chaseLungeSpeed ?? LUNGE_DEFAULTS.chaseLungeSpeed) * LEAP_SHORT) {
      this.lunges++;
      const a = this.aimOut;
      a.past = -1;
      if (aimer) aimer.aim(this.s, this.w, herS, herW, this.lunges, a);
      else {
        a.cause = this.lunges % 2 ? 'skid' : 'tear';
        a.side = this.lunges % 2 ? 1 : -1;
        a.wide = R.T.chaseLungeWide ?? LUNGE_DEFAULTS.chaseLungeWide;
      }
      B.start(this.s, this.w, Math.max(this.speed, R.min), a);
      started = LUNGE_START;
    }
    if (B.active) {
      const s0 = this.s;
      B.step(dt, herS, herW, lead, R.T as LungeTuning, world);
      this.lungeEvents = B.events | started;
      if (B.events & LUNGE_DONE) {
        // up from the fall: the next lunge waits from here, and it gets going from a standstill
        this.lungeWait = R.T.chaseLungeCooldown ?? 0;
        this.rampV = 0;
      }
      this.s = B.s < 0 ? 0 : B.s > R.length ? R.length : B.s;
      this.w = B.w;
      this.y = B.y;
      this.speed = Math.abs(this.s - s0) / dt;
      this.gap = herS - this.s;
      if (this.hesitate > 0) this.hesitate = Math.max(0, this.hesitate - dt);
      return change;
    }
    this.y = 0;
    const gap = gap0;
    let v = chaseSpeed(gap, R.base, R.min, R.max, R.T.chaseRubber, R.startGap);
    if (this.burst > 0 || this.hesitate > 0) v *= R.T.chaseHesitate;
    else if (this.lost) v *= R.T.chaseSearch;
    if (this.hesitate > 0) this.hesitate = Math.max(0, this.hesitate - dt);
    // the opening surge: out of the dark at full tilt
    if (this.surge > 0) {
      this.surge = Math.max(0, this.surge - dt);
      if (!this.lost && this.burst <= 0 && gap > (R.T.chaseSurgeGap ?? 0)) v = Math.max(v, R.max);
    }
    if (this.rampV < Infinity) {
      this.rampV += (R.T.chaseLungeAccel ?? LUNGE_DEFAULTS.chaseLungeAccel) * dt;
      if (this.rampV >= v) this.rampV = Infinity;
      else v = this.rampV;
    }
    const move = Math.min(v * dt, Math.abs(gap));
    this.s += gap >= 0 ? move : -move;
    if (this.s < 0) this.s = 0;
    if (this.s > R.length) this.s = R.length;
    // thrown off the line by a lunge: back onto it as it runs
    if (this.w !== 0) {
      const r = (R.T.chaseLungeRejoin ?? LUNGE_DEFAULTS.chaseLungeRejoin) * dt;
      this.w = Math.abs(this.w) <= r ? 0 : this.w - Math.sign(this.w) * r;
    }
    this.speed = dt > 0 ? move / dt : 0;
    this.gap = herS - this.s;
    return change;
  }

  /** The catch test on the eater's new position: `d` m between them (horizontal). True once caught. Never mid-lunge: the miss is a miss. */
  catchTest(d: number, R: Pick<ChaseRules, 'catchDistance'>): boolean {
    if (this.phase !== 'running' || this.burst > 0 || this.body.active) return false;
    if (d > R.catchDistance) return false;
    this.phase = 'caught';
    return true;
  }
}

// ---------------------------------------------------------------- traversal

/** Where (x, z) lies in a traversal row's frame: `u` along the crossing (m), `v` across it (m). */
export interface TraversalLocal {
  u: number;
  v: number;
}

/** The crossing axis of a row (yaw as a mark's: 0 crosses along +Z): x, z of the unit heading. */
export function crossX(yawDeg: number): number {
  return Math.sin((yawDeg * Math.PI) / 180);
}
export function crossZ(yawDeg: number): number {
  return Math.cos((yawDeg * Math.PI) / 180);
}

/** (x, z) in the row's frame (`u` along its crossing axis from its centre, `v` across) into `out`. */
export function traversalLocal(def: Pick<TraversalDef, 'pos' | 'yaw'>, x: number, z: number, out: TraversalLocal): TraversalLocal {
  const ax = crossX(def.yaw);
  const az = crossZ(def.yaw);
  const dx = x - def.pos[0];
  const dz = z - def.pos[2];
  out.u = dx * ax + dz * az;
  out.v = dx * az - dz * ax;
  return out;
}

const _loc: TraversalLocal = { u: 0, v: 0 };

/**
 * Can she vault this obstacle from where she stands, facing (hx, hz)? The side she is on (+1 past
 * its +axis face, -1 before its -axis face) when she is within `reach` m of a face, inside its
 * width (her body's radius in from the ends) and facing across within `faceDeg`; 0 otherwise.
 */
export function vaultSide(def: Pick<TraversalDef, 'pos' | 'yaw' | 'width' | 'depth'>, x: number, z: number, hx: number, hz: number, reach: number, faceDeg: number, radius = 0.3): number {
  traversalLocal(def, x, z, _loc);
  const half = def.depth / 2;
  if (Math.abs(_loc.v) > def.width / 2 - radius * 0.5) return 0;
  const au = Math.abs(_loc.u);
  if (au <= half || au > half + reach) return 0;
  const side = _loc.u > 0 ? 1 : -1;
  // she must face back across it: toward -side along the axis
  const hl = Math.hypot(hx, hz);
  if (hl < 1e-6) return 0;
  const along = ((hx * crossX(def.yaw) + hz * crossZ(def.yaw)) / hl) * -side;
  return along >= Math.cos((faceDeg * Math.PI) / 180) ? side : 0;
}

/** A vault's pose at u (0..1 of the hop): along the crossing (0..1), the feet's lift (m), the eye's tuck (m, <= 0), the roll's share (-1..1). */
export interface VaultPose {
  along: number;
  lift: number;
  tuck: number;
  roll: number;
}

/**
 * The canned hop at u (0..1): the feet travel the crossing eased (a push, a carry, a landing),
 * lift over the top in an arc that crests over the obstacle (`height` + `clear`), the eye tucks down
 * `tuck` at the crest (she folds over it) and comes back up as she lands; a little roll toward
 * the hand she plants (`roll` share, peaks at the crest).
 */
export function vaultPose(u: number, height: number, clear: number, tuck: number, out: VaultPose): VaultPose {
  const k = clamp01(u);
  out.along = k * k * (3 - 2 * k);
  // the arc lands a little before the hop ends (the knees take the last of it)
  const a = k * 1.08;
  out.lift = a >= 1 ? 0 : (height + clear) * Math.pow(Math.sin(Math.PI * a), 0.7);
  out.tuck = -tuck * Math.sin(Math.PI * k);
  out.roll = Math.sin(Math.PI * k);
  return out;
}

/**
 * A squeeze's depth at (x, z): 0 outside the gap's box, rising to 1 over `ease` m in from each
 * end (and 0 outside its width), so the sidestep and the roll come and go smoothly.
 */
export function squeezeDepth(def: Pick<TraversalDef, 'pos' | 'yaw' | 'width' | 'depth'>, x: number, z: number, ease: number): number {
  traversalLocal(def, x, z, _loc);
  const half = def.depth / 2;
  if (Math.abs(_loc.v) > def.width / 2 + 0.05) return 0;
  const inU = half - Math.abs(_loc.u);
  if (inU <= -ease * 0.5) return 0;
  return smooth(-ease * 0.5, ease * 0.5, inU);
}

// ---------------------------------------------------------------- the windows

/**
 * A window's suits answering the eater: their static's gain (0..1 of the screen's own) at `d` m
 * from it, `t` s into the scene, `phase` the window's own offset (s). Far away they rest at
 * `floor`; as it comes near the level rises toward 1 and swells and sinks on a slow breath
 * (`depth` deep, `period` s), the swell deepest when it is closest; `calm` (REDUCE FLASHING)
 * keeps the rise and drops the breath.
 */
export function windowBreath(d: number, t: number, phase: number, T: Pick<ChaseTuning, 'chaseBreathFar' | 'chaseBreathNear' | 'chaseBreathFloor' | 'chaseBreathDepth' | 'chaseBreathPeriod'>, calm = false): number {
  const near = smooth(T.chaseBreathFar, T.chaseBreathNear, d);
  const level = T.chaseBreathFloor + (1 - T.chaseBreathFloor) * near;
  if (calm || T.chaseBreathPeriod <= 0) return level;
  const b = Math.sin((2 * Math.PI * (t + phase)) / T.chaseBreathPeriod);
  // the breath sinks the level a little and swells it a little; it is all inhale near the eater
  const g = level * (1 + T.chaseBreathDepth * near * b);
  return g < 0 ? 0 : g;
}
