import type { Vec3Tuple } from '../data/schema';

/**
 * The stealth system's rules, pure and allocation-free (unit-tested in tests/stealth.test.ts);
 * StealthSystem applies them to the scene every frame.
 *
 * Unreal: the defaults below are the UPROPERTY defaults of the stealth subsystem (a scene
 * overrides any of them in its DT_SceneTuning rows, same keys); the watcher's mind is the
 * perception component's state (an AIPerception sight sense with a custom "gain" per
 * stimulus, or a plain tick on the watcher actor running these numbers).
 */

/** A watcher's awareness of Leah. */
export type WatcherState = 'unaware' | 'suspicious' | 'alerted';

/**
 * Design numbers (scenes.json `tuning` keys, read once per scene in prepareScene; data wins):
 * the meter is 0..1, its rates in meter per second.
 */
export const STEALTH_DEFAULTS = {
  /** Meter per second at the reference sighting: standing, walking, half lit, mid range, centred in the cone. */
  stealthFill: 0.3,
  /** Always drains (per s): a sighting whose rate is under it never builds (dark, crouched, far). */
  stealthLeak: 0.2,
  /** Extra drain (per s) while she is out of its view. */
  stealthDrain: 0.3,
  /** Light multipliers: in full light / in darkness (her lit level 0..1 lerps between). */
  stealthLit: 1.6,
  stealthDark: 0.25,
  /** Posture multipliers: crouched, standing still, running (walking = 1). */
  stealthCrouch: 0.35,
  stealthStill: 0.7,
  stealthRun: 1.8,
  /** Close range (m): inside it the sighting counts x stealthNearBoost; it falls to x stealthFar at the cone's range. */
  stealthNear: 2,
  stealthNearBoost: 1.8,
  stealthFar: 0.3,
  /** Inside close range she counts at least this lit (near enough to make out in the dark). */
  stealthNearLit: 0.5,
  /** The sighting at the cone's edge counts this share of one at its centre. */
  stealthEdge: 0.45,
  /** Meter levels: suspicious from, and back to unaware once under calm and the search hold has run out. */
  stealthSuspicious: 0.35,
  stealthCalm: 0.08,
  /** A suspicious watcher looks at the last place it saw her this long (s) once the meter is calm. */
  stealthSearch: 4,
  /** A suspicious watcher's sightings fill this much faster (it is looking for her). */
  stealthAlertGain: 1.35,
  /** Guards see through the dampener within this range (m); scanners never do. */
  stealthDampenerNear: 2.5,
  /** Spotted: the beat held before the fade (s), and the fade to black (s). */
  stealthSpottedHold: 1.1,
  stealthFadeOut: 0.9,
  /** A suspicious guard turns toward what it saw at this rate (deg/s). */
  stealthTurnRate: 140,
  /** Her lit level where no light zone reaches (0..1). */
  stealthAmbient: 0,
  /** Crouched and still counts this share of crouched and creeping. */
  stealthCrouchStill: 1,
  /** Within this of a guard's body (m, on the ground) it has walked into her: caught (0: never). */
  stealthTouch: 0,
  /** A scanner's arch crossed without the dampener is the alarm at once: half its depth (m; 0: never). */
  stealthTrip: 0,
  /** A suspicious guard walks up to this far (m) toward what it saw, at this speed (0: it only turns). */
  stealthInvestigate: 0,
  stealthInvestigateSpeed: 0.95,
  /** ... stopping this short of it (m), and looks round there +- this (deg). */
  stealthInvestigateGap: 1.5,
  stealthInvestigateLook: 34,
  /** A hiding place hides her once she has been still in it this long (s). */
  stealthHideSettle: 0.3,
  /** Caught: her look is thrown to what caught her and the view closes to this field of view (deg; 0: not at all). */
  stealthCaughtFov: 0,
  /** The restart's black held and its fade back in (s; a scene that restarts in place). */
  stealthRestartHold: 0.15,
  stealthRestartFade: 0.5,
  /** Caught again from the same checkpoint, a guard's sightings fill this share as fast as the time before, never under the second (1: no mercy). */
  stealthMercy: 1,
  stealthMercyMin: 0.5,
};
export type StealthTuning = { -readonly [K in keyof typeof STEALTH_DEFAULTS]: number };

/** The scenes.json tuning unit of each key (validated against SCENE_TUNING_UNITS when a scene writes one). */
export const STEALTH_TUNING_UNITS: Record<keyof StealthTuning, 'm' | 'mps' | 's' | 'deg' | 'ratio'> = {
  stealthFill: 'ratio',
  stealthLeak: 'ratio',
  stealthDrain: 'ratio',
  stealthLit: 'ratio',
  stealthDark: 'ratio',
  stealthCrouch: 'ratio',
  stealthStill: 'ratio',
  stealthRun: 'ratio',
  stealthNear: 'm',
  stealthNearBoost: 'ratio',
  stealthFar: 'ratio',
  stealthNearLit: 'ratio',
  stealthEdge: 'ratio',
  stealthSuspicious: 'ratio',
  stealthCalm: 'ratio',
  stealthSearch: 's',
  stealthAlertGain: 'ratio',
  stealthDampenerNear: 'm',
  stealthSpottedHold: 's',
  stealthFadeOut: 's',
  stealthTurnRate: 'deg',
  stealthAmbient: 'ratio',
  stealthCrouchStill: 'ratio',
  stealthTouch: 'm',
  stealthTrip: 'm',
  stealthInvestigate: 'm',
  stealthInvestigateSpeed: 'mps',
  stealthInvestigateGap: 'm',
  stealthInvestigateLook: 'deg',
  stealthHideSettle: 's',
  stealthCaughtFov: 'deg',
  stealthRestartHold: 's',
  stealthRestartFade: 's',
  stealthMercy: 'ratio',
  stealthMercyMin: 'ratio',
};

/** The defaults with a scene's `tuning` rows over them (a number, or `{ value }`). */
export function stealthTuning(rows: Record<string, number | { value: number }> | undefined, out: StealthTuning = { ...STEALTH_DEFAULTS }): StealthTuning {
  const keys = Object.keys(STEALTH_DEFAULTS) as (keyof StealthTuning)[];
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const r = rows?.[k];
    const v = typeof r === 'number' ? r : r && typeof r.value === 'number' ? r.value : undefined;
    out[k] = v !== undefined && Number.isFinite(v) ? v : STEALTH_DEFAULTS[k];
  }
  return out;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number): number => {
  if (b === a) return x >= b ? 1 : 0;
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** Facing of a yaw (degrees, the model turn as in addModel and marks: 0 faces +Z): x, z of the unit heading. */
export function headingX(yawDeg: number): number {
  return Math.sin((yawDeg * Math.PI) / 180);
}
export function headingZ(yawDeg: number): number {
  return Math.cos((yawDeg * Math.PI) / 180);
}
/** The yaw (degrees, model turn) that faces from (x0, z0) toward (x1, z1). */
export function yawToward(x0: number, z0: number, x1: number, z1: number): number {
  return (Math.atan2(x1 - x0, z1 - z0) * 180) / Math.PI;
}
/** Shortest signed difference b - a in degrees (-180..180]. */
export function deltaDeg(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  else if (d <= -180) d += 360;
  return d;
}
/** Degrees off the centre of a cone facing `yawDeg` from (wx, wz) to the point (px, pz), in the ground plane. */
export function offCentreDeg(wx: number, wz: number, yawDeg: number, px: number, pz: number): number {
  return Math.abs(deltaDeg(yawDeg, yawToward(wx, wz, px, pz)));
}

/**
 * Her lit level at (x, z), 0 dark .. 1 in full light: the brightest of the scene's light zones
 * (scenes.json `lightZones`: full light out to 60 % of the radius, none past it), never under
 * `ambient`. Zones are circles on the ground; their y is only the authored height.
 */
export function zoneLight(x: number, z: number, zones: readonly { pos: Vec3Tuple; radius: number }[] | undefined, ambient = 0): number {
  let lit = ambient;
  if (!zones) return clamp01(lit);
  for (let i = 0; i < zones.length; i++) {
    const zn = zones[i];
    const d = Math.hypot(x - zn.pos[0], z - zn.pos[2]);
    const k = 1 - smooth(zn.radius * 0.6, zn.radius, d);
    if (k > lit) lit = k;
  }
  return clamp01(lit);
}

/** One sighting: what a watcher sees of her this frame (StealthSystem fills one object and reuses it). */
export interface Sighting {
  /** Distance from the watcher's eye to hers (m). */
  d: number;
  /** Degrees off the cone's centre, and the cone's half angle. */
  off: number;
  half: number;
  range: number;
  /** Her lit level 0..1 (light zones, or 1 in a guard's torch). */
  lit: number;
  crouched: boolean;
  running: boolean;
  moving: boolean;
}

/**
 * Meter per second this sighting adds (before the leak): fill x light x posture x range x centre.
 * 0 outside the cone or past its range (the caller also zeroes it without line of sight).
 */
export function fillRate(s: Sighting, T: StealthTuning): number {
  if (!(s.d <= s.range) || !(s.off <= s.half)) return 0;
  const lit = s.d <= T.stealthNear && s.lit < T.stealthNearLit ? T.stealthNearLit : s.lit;
  const light = T.stealthDark + (T.stealthLit - T.stealthDark) * clamp01(lit);
  const posture = s.crouched ? T.stealthCrouch * (s.moving ? 1 : T.stealthCrouchStill) : s.running && s.moving ? T.stealthRun : s.moving ? 1 : T.stealthStill;
  const near = s.d <= T.stealthNear ? T.stealthNearBoost : T.stealthNearBoost + (T.stealthFar - T.stealthNearBoost) * smooth(T.stealthNear, s.range, s.d);
  const u = s.half > 0 ? s.off / s.half : 0;
  const centre = 1 - (1 - T.stealthEdge) * u * u;
  return T.stealthFill * light * posture * near * centre;
}

/** A transition the mind made this step (or `''`): StealthSystem raises the events and cues. */
export type MindChange = '' | 'suspicious' | 'unaware' | 'alerted';

/**
 * One watcher's awareness: a meter 0..1 and a state. Each step the meter gains the sighting's
 * rate (x stealthAlertGain while suspicious) and loses stealthLeak, plus stealthDrain while she
 * is out of view. At stealthSuspicious it turns suspicious; at 1 it is alerted (she is spotted:
 * final until reset). Back under stealthCalm, it keeps searching stealthSearch s, then forgets.
 */
export class WatcherMind {
  meter = 0;
  state: WatcherState = 'unaware';
  /** Seconds of calm search left (suspicious only). */
  search = 0;

  reset(): void {
    this.meter = 0;
    this.state = 'unaware';
    this.search = 0;
  }

  /** Sure at once (it walked into her, she crossed a live arch). '' if it already was. */
  alarm(): MindChange {
    if (this.state === 'alerted') return '';
    this.meter = 1;
    this.state = 'alerted';
    return 'alerted';
  }

  step(rate: number, inView: boolean, dt: number, T: StealthTuning): MindChange {
    if (this.state === 'alerted') return '';
    const gain = this.state === 'suspicious' ? T.stealthAlertGain : 1;
    const loss = T.stealthLeak + (inView ? 0 : T.stealthDrain);
    this.meter = clamp01(this.meter + (rate * gain - loss) * dt);
    if (this.meter >= 1) {
      this.state = 'alerted';
      return 'alerted';
    }
    if (this.state === 'unaware') {
      if (this.meter >= T.stealthSuspicious) {
        this.state = 'suspicious';
        this.search = T.stealthSearch;
        return 'suspicious';
      }
      return '';
    }
    // suspicious: the search runs down only while the meter is calm
    if (this.meter > T.stealthCalm) this.search = T.stealthSearch;
    else {
      this.search -= dt;
      if (this.search <= 0) {
        this.search = 0;
        this.state = 'unaware';
        return 'unaware';
      }
    }
    return '';
  }
}

/** A place to hide (scenes.json stealth.hides): its floor centre and half extents along x and z (m). */
export interface HideSpot {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
}

/** The hiding place her feet are in, or -1. */
export function hideAt(x: number, z: number, spots: readonly HideSpot[]): number {
  for (let i = 0; i < spots.length; i++) {
    const h = spots[i];
    if (Math.abs(x - h.x) <= h.hx && Math.abs(z - h.z) <= h.hz) return i;
  }
  return -1;
}

/**
 * Hiding (Depot Nine: a gap in a charging rail, among the suits): crouched in the spot she is
 * `tucked` in; still there for stealthHideSettle s she is `hidden`: one more suit in the row,
 * even in a torch. Any step (or standing up) gives her away again until she has settled.
 */
export class HideState {
  spot = -1;
  tucked = false;
  hidden = false;
  private still = 0;

  reset(): void {
    this.spot = -1;
    this.tucked = this.hidden = false;
    this.still = 0;
  }

  step(spot: number, crouched: boolean, moving: boolean, dt: number, T: StealthTuning): void {
    this.tucked = spot >= 0 && crouched;
    this.spot = this.tucked ? spot : -1;
    this.still = this.tucked && !moving ? this.still + dt : 0;
    this.hidden = this.tucked && this.still >= T.stealthHideSettle;
  }
}

/**
 * True when (px, pz) stands in a scanner's arch: within `depth` m of the plane through (gx, gz)
 * facing `yawDeg`, and between its posts (`half` m either side).
 */
export function inArch(gx: number, gz: number, yawDeg: number, px: number, pz: number, depth: number, half = 1.4): boolean {
  if (!(depth > 0)) return false;
  const fx = headingX(yawDeg);
  const fz = headingZ(yawDeg);
  const dx = px - gx;
  const dz = pz - gz;
  return Math.abs(dx * fx + dz * fz) <= depth && Math.abs(dx * fz - dz * fx) <= half;
}

/** The field of view (deg) that fills the picture with about `span` m of something `d` m away, never wider than `max`, never tighter than `min`. */
export function closeUpFov(d: number, span: number, min: number, max: number): number {
  const f = (2 * Math.atan(span / 2 / Math.max(0.1, d)) * 180) / Math.PI;
  return f < min ? min : f > max ? max : f;
}

/** What a guard does at a corner of its walk: stands `seconds` turned to `yaw` (degrees, model turn). */
export interface PatrolStop {
  yaw: number;
  seconds: number;
}

/**
 * A guard's walk along a closed patrol (the scene's `paths` points, back to the first), at
 * `speed` m/s, standing `pause` s at each corner. step() moves it (dt x `scale`: 0 holds it
 * where it is); x/y/z its feet, yaw (degrees, model turn) the way it walks. One point: it stands.
 * `stops` (by point index) replace the pause at a corner: it stands longer, turned to look at something.
 */
export class PatrolWalker {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  /** Walking this frame (not paused, not held). */
  moving = false;
  private seg = 0;
  private along = 0;
  private wait = 0;

  constructor(
    private readonly points: readonly Vec3Tuple[],
    private readonly speed: number,
    private readonly pause = 0,
    private readonly startYaw = 0,
    private readonly stops: readonly (PatrolStop | undefined)[] = [],
  ) {
    this.reset();
  }

  /** Standing at a stop, looking (the stop's), or null. */
  get looking(): PatrolStop | null {
    return this.wait > 0 ? this.stops[this.seg] ?? null : null;
  }

  /** Back to the start of its walk (a restart in place). */
  reset(): void {
    const points = this.points;
    this.seg = 0;
    this.along = 0;
    this.wait = 0;
    this.moving = false;
    const p = points[0] ?? [0, 0, 0];
    this.x = p[0];
    this.y = p[1];
    this.z = p[2];
    this.yaw = points.length > 1 ? yawToward(p[0], p[2], points[1][0], points[1][2]) : this.startYaw;
  }

  /** Metres walked this step (for footsteps). */
  step(dt: number, scale = 1): number {
    const pts = this.points;
    const n = pts.length;
    this.moving = false;
    if (n < 2 || !(this.speed > 0) || !(scale > 0) || !(dt > 0)) return 0;
    let t = dt * scale;
    let walked = 0;
    // a few corners at most per frame (short segments are passed in one step)
    for (let guard = 0; guard < 2 * n + 2 && t > 0; guard++) {
      if (this.wait > 0) {
        const w = Math.min(this.wait, t);
        this.wait -= w;
        t -= w;
        continue;
      }
      const a = pts[this.seg];
      const b = pts[(this.seg + 1) % n];
      const rest = Math.hypot(b[0] - a[0], b[2] - a[2]) - this.along;
      const can = t * this.speed;
      if (can < rest) {
        this.along += can;
        walked += can;
        t = 0;
      } else {
        walked += rest > 0 ? rest : 0;
        t -= (rest > 0 ? rest : 0) / this.speed;
        this.seg = (this.seg + 1) % n;
        this.along = 0;
        this.wait = this.stops[this.seg]?.seconds ?? this.pause;
      }
    }
    const a = pts[this.seg];
    const b = pts[(this.seg + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const k = len > 0 ? this.along / len : 0;
    this.x = a[0] + (b[0] - a[0]) * k;
    this.y = a[1] + (b[1] - a[1]) * k;
    this.z = a[2] + (b[2] - a[2]) * k;
    const look = this.wait > 0 ? this.stops[this.seg] : undefined;
    if (look) this.yaw = look.yaw;
    else if (len > 1e-6) this.yaw = yawToward(a[0], a[2], b[0], b[2]);
    this.moving = walked > 0;
    return walked;
  }
}

/** A sweep's offset (degrees) at time t: +-deg/2 around the facing, a sine of `period` s. */
export function sweepOffset(t: number, deg: number, period: number): number {
  if (!(deg > 0) || !(period > 0)) return 0;
  return (deg / 2) * Math.sin((t / period) * Math.PI * 2);
}

/** The dampener's charge: what happened this step. */
export type DampenerChange = '' | 'empty' | 'low';

/**
 * Okoye's dampener battery: `charge` s of use when full; drains 1 s per s while on, regains
 * `recharge` s per s while off (0: never), switches itself off when empty and will not switch
 * on again under `minOn` of a full charge. `low` is the share under which it reads low (the
 * LED blinks, the HUD bar shows while off).
 */
export class DampenerCell {
  /** Seconds of use left. */
  charge: number;
  on = false;
  private wasLow = false;

  constructor(
    readonly capacity: number,
    readonly recharge: number,
    readonly low: number,
    readonly minOn: number,
    start = 1,
  ) {
    this.charge = capacity * clamp01(start);
    this.wasLow = this.level < low;
  }

  /** 0..1 of a full charge. */
  get level(): number {
    return this.capacity > 0 ? clamp01(this.charge / this.capacity) : 0;
  }
  get isLow(): boolean {
    return this.level < this.low;
  }
  /** Enough left to switch on. */
  get canSwitchOn(): boolean {
    return this.level >= this.minOn && this.charge > 0;
  }

  /** Switch it on (false: too flat). */
  switchOn(): boolean {
    if (this.on) return true;
    if (!this.canSwitchOn) return false;
    this.on = true;
    return true;
  }
  switchOff(): void {
    this.on = false;
  }

  step(dt: number): DampenerChange {
    if (!(dt > 0)) return '';
    if (this.on) {
      this.charge -= dt;
      if (this.charge <= 0) {
        this.charge = 0;
        this.on = false;
        this.wasLow = true;
        return 'empty';
      }
    } else if (this.recharge > 0 && this.charge < this.capacity) {
      this.charge = Math.min(this.capacity, this.charge + this.recharge * dt);
    }
    const low = this.isLow;
    const change: DampenerChange = low && !this.wasLow && this.on ? 'low' : '';
    this.wasLow = low;
    return change;
  }
}

/**
 * The dampener's LED (emit_led on SM_Dampener) at time t: its brightness 0..1. On: steady at the
 * charge's level (a floor of 0.35 so it reads); low: blinks at 2 Hz (REDUCE FLASHING: a slow
 * 0.5 Hz breathe, never under 0.28); off: dark.
 */
export function dampenerLed(on: boolean, level: number, low: boolean, t: number, calm: boolean): number {
  if (!on) return 0;
  const base = 0.35 + 0.65 * clamp01(level);
  if (!low) return base;
  if (calm) return base * (0.8 + 0.2 * Math.sin(t * Math.PI));
  return Math.sin(t * Math.PI * 4) > 0 ? base : 0.08;
}

/** Feedback from the most aware watcher's meter (0..1): screen static share, vignette, the static's gain. */
export function suspicionStatic(meter: number): number {
  const m = clamp01(meter);
  return 0.14 * m * m;
}
/** The vignette's added share: a slow pulse that quickens with the meter (REDUCE FLASHING: steady, no pulse). */
export function suspicionVignette(meter: number, t: number, calm: boolean): number {
  const m = clamp01(meter);
  if (m <= 0) return 0;
  const base = 0.22 * m;
  if (calm) return base;
  const hz = 0.6 + 1.2 * m;
  return base * (0.7 + 0.3 * Math.sin(t * Math.PI * 2 * hz));
}
/** A suited guard's static loop: its distance gain x this (a calm guard's suit hisses low; a suspicious one rises). */
export function suspicionGain(meter: number): number {
  return 0.3 + 0.7 * clamp01(meter);
}
