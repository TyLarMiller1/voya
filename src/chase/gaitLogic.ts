/**
 * The eater's gait, pure and allocation-free (unit-tested in tests/gaitLogic.test.ts); EaterGait
 * (EaterGait.ts) applies it to the model's takes each frame.
 *
 * Its locomotion takes (art/build_soul_eater.py) are in place: a cycle of `A_SoulEater_Run`
 * covers `runStride` m of ground (CMU mocap, scaled), one of `A_SoulEater_Gallop` covers
 * `gallopStride` m. The take's phase is advanced by the ground it actually covers
 * (speed x dt / stride), never by the clock, so a stance foot moves backward under the body at
 * exactly the speed the body moves forward: no foot skate at any speed the rubber band picks.
 *
 *  - Standing (speed under `standBelow`): the idle. Over it the run, and over `gallopFrom` it
 *    drops to all fours (the gallop), back up under `gallopTo` (hysteresis: no dithering on the
 *    threshold); the blend eases over `blend` s.
 *  - Footfalls: each take's contact phases (the frames its feet strike, read off the takes'
 *    ankle tracks at export: `runFalls`, `gallopFalls`), counted as the phase crosses them, from
 *    whichever gait carries more than half the weight; the scene plays a step on each.
 *  - The swipe (`A_SoulEater_Swipe`, one shot, `swipeSeconds`): laid over the locomotion at full
 *    weight, eased in and out; its strike at `swipeStrike` s (no longer used by 2.7's lunge,
 *    which is a body of its own: EaterGait.lunge and the LUNGE_TAKES).
 *  - The shriek (`A_SoulEater_Shriek`, `shriekSeconds`): only the head's petal bones are keyed,
 *    so it plays over anything (the seam splits mid-stride and closes).
 *
 * Unreal: the locomotion blend space of the eater's AnimBP (speed axis: idle, run, gallop; the
 * play rate by speed / stride), the swipe and shriek montages on an upper-body / head slot; the
 * footfalls anim notifies at the contact frames.
 */

/** The takes' measured numbers (art/build_soul_eater.py report_chase; keep in step with a re-export). */
export const EATER_GAIT = {
  /** A_SoulEater_Run: one cycle (s) at the speed it was keyed for (m/s): 3.345 m a cycle. */
  runSeconds: 0.8,
  runSpeed: 4.182,
  /** A_SoulEater_Gallop: one cycle (s) and its speed (m/s): 3.48 m a cycle. */
  gallopSeconds: 0.6,
  gallopSpeed: 5.8,
  /** A_SoulEater_Swipe and its strike (s). */
  swipeSeconds: 0.9,
  swipeStrike: 0.32,
  /** A_SoulEater_Shriek (s). */
  shriekSeconds: 1.2,
  /** The run's footfalls (phase 0..1 of a cycle: left, right). */
  runFalls: [0.18, 0.68] as readonly number[],
  /** The gallop's: hind left, hind right, fore left, fore right (the hands land lighter). */
  gallopFalls: [0.0, 0.09, 0.43, 0.55] as readonly number[],
  gallopFallWeight: [1, 1, 0.7, 0.7] as readonly number[],
};

/** The lunge takes' lengths (s; art/build_soul_eater.py POUNCE_GATHER, POUNCE_SECONDS, SCRABBLE_SECONDS, RISE_SECONDS): cut to LungeBody's default clock. */
export const LUNGE_TAKES = { pounceGather: 0.16, pounceSeconds: 0.86, scrabbleSeconds: 0.48, riseSeconds: 0.55 };

/** The design numbers (scenes.json tuning, read by the scene). */
export interface GaitTuning {
  /** Under this (m/s) it stands (the idle). */
  standBelow: number;
  /** Over this (m/s) it drops to all fours; under `gallopTo` it rises again. */
  gallopFrom: number;
  gallopTo: number;
  /** The gait blend's ease (s). */
  blend: number;
}

export const GAIT_DEFAULTS: GaitTuning = { standBelow: 0.4, gallopFrom: 4.4, gallopTo: 3.9, blend: 0.22 };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Did a phase going from `a` to `b` (b = a + step, may wrap past 1) cross `at`? */
export function crossed(a: number, b: number, at: number): boolean {
  if (b - a >= 1) return true;
  if (b < 1) return a < at && at <= b;
  return a < at || at <= b - 1;
}

/** Wrap a phase into [0, 1). */
const wrap = (u: number) => u - Math.floor(u);

/**
 * The gait's state: the takes' phases, their weights and the footfalls of the last step.
 * `step(dt, speed, T)` each frame; read `runU`, `gallopU` (0..1) for the take times and the
 * weights `wIdle`, `wRun`, `wGallop`, `wSwipe` (they sum to 1); `falls` footfalls happened in
 * the step, the heaviest `fallWeight` (1 a foot, less a hand), `fallGallop` true if on all fours.
 */
export class GaitState {
  runU = 0;
  gallopU = 0;
  /** Eased shares: the gallop's of the locomotion, the locomotion's of the whole (vs standing). */
  gallop = 0;
  move = 0;
  /** The gallop is wanted (hysteresis). */
  onFours = false;
  /** Seconds into the swipe (-1: none), and into the shriek (-1: none). */
  swipeT = -1;
  shriekT = -1;
  wIdle = 1;
  wRun = 0;
  wGallop = 0;
  wSwipe = 0;
  wShriek = 0;
  falls = 0;
  fallWeight = 0;
  fallGallop = false;
  /** The swipe struck in the last step. */
  struck = false;

  reset(): void {
    this.runU = this.gallopU = 0;
    this.gallop = this.move = 0;
    this.onFours = false;
    this.swipeT = this.shriekT = -1;
    this.wIdle = 1;
    this.wRun = this.wGallop = this.wSwipe = this.wShriek = 0;
    this.falls = 0;
    this.fallWeight = 0;
    this.fallGallop = false;
    this.struck = false;
  }

  /** Start the swipe (a lunge): its strike `swipeStrike` s from now. */
  swipe(): void {
    this.swipeT = 0;
  }

  /** Start the shriek (ignored while one plays). */
  shriek(): void {
    if (this.shriekT < 0) this.shriekT = 0;
  }

  /** Drop to all fours (or rise) at once (the reveal: it is already galloping). */
  setFours(on: boolean): void {
    this.onFours = on;
    this.gallop = on ? 1 : 0;
    // on all fours it is already moving: no ease up from the idle's stance
    if (on) this.move = 1;
  }

  /** Advance by `dt` s at ground speed `speed` (m/s). */
  step(dt: number, speed: number, T: GaitTuning = GAIT_DEFAULTS): void {
    const G = EATER_GAIT;
    this.falls = 0;
    this.fallWeight = 0;
    this.struck = false;
    if (!(dt > 0)) return;
    const v = speed > 0 ? speed : 0;
    if (!this.onFours && v > T.gallopFrom) this.onFours = true;
    else if (this.onFours && v < T.gallopTo) this.onFours = false;
    const k = 1 - Math.exp(-dt / Math.max(0.01, T.blend));
    this.gallop += ((this.onFours ? 1 : 0) - this.gallop) * k;
    const wantMove = clamp01((v - T.standBelow * 0.5) / Math.max(0.01, T.standBelow));
    this.move += (wantMove - this.move) * k;
    // the phases: ground covered over a cycle's stride (both run, so a blend never snaps)
    const ra = this.runU;
    const ga = this.gallopU;
    const rb = ra + (v * dt) / (G.runSpeed * G.runSeconds);
    const gb = ga + (v * dt) / (G.gallopSpeed * G.gallopSeconds);
    this.runU = wrap(rb);
    this.gallopU = wrap(gb);
    // footfalls from the gait carrying the body
    if (this.move > 0.3 && v > 0.05) {
      if (this.gallop > 0.5) {
        this.fallGallop = true;
        for (let i = 0; i < G.gallopFalls.length; i++) {
          if (crossed(ga, gb, G.gallopFalls[i])) {
            this.falls++;
            if (G.gallopFallWeight[i] > this.fallWeight) this.fallWeight = G.gallopFallWeight[i];
          }
        }
      } else {
        this.fallGallop = false;
        for (let i = 0; i < G.runFalls.length; i++) {
          if (crossed(ra, rb, G.runFalls[i])) {
            this.falls++;
            this.fallWeight = 1;
          }
        }
      }
    }
    // the swipe: in over 0.08 s, out over its last 0.22 s
    let sw = 0;
    if (this.swipeT >= 0) {
      const was = this.swipeT;
      this.swipeT += dt;
      if (was < G.swipeStrike && this.swipeT >= G.swipeStrike) this.struck = true;
      if (this.swipeT >= G.swipeSeconds) this.swipeT = -1;
      else sw = Math.min(clamp01(this.swipeT / 0.08), clamp01((G.swipeSeconds - this.swipeT) / 0.22));
    }
    let sh = 0;
    if (this.shriekT >= 0) {
      this.shriekT += dt;
      if (this.shriekT >= G.shriekSeconds) this.shriekT = -1;
      else sh = 1;
    }
    this.wSwipe = sw;
    this.wShriek = sh;
    const loco = 1 - sw;
    this.wIdle = loco * (1 - this.move);
    this.wRun = loco * this.move * (1 - this.gallop);
    this.wGallop = loco * this.move * this.gallop;
  }

  /** The run's and the gallop's take times (s) at their phases. */
  get runTime(): number {
    return this.runU * EATER_GAIT.runSeconds;
  }
  get gallopTime(): number {
    return this.gallopU * EATER_GAIT.gallopSeconds;
  }
}

/**
 * Her heart while it is out there: beats per second (0 = not heard) by its distance (m), from
 * `rateLow` at `far` to `rateHigh` at `near` and closer; louder the same way (`gain` 0..1).
 * Pure: the scene schedules the beats on game time.
 */
export function heartRate(d: number, far: number, near: number, rateLow: number, rateHigh: number): number {
  if (!(d < far)) return 0;
  const k = clamp01((far - d) / Math.max(0.01, far - near));
  return rateLow + (rateHigh - rateLow) * k * k * (3 - 2 * k);
}
export function heartGain(d: number, far: number, near: number): number {
  if (!(d < far)) return 0;
  const k = clamp01((far - d) / Math.max(0.01, far - near));
  return 0.35 + 0.65 * k;
}

/**
 * A street lamp dying as the eater passes (pure): its level (0..1) `t` s after the eater came
 * within range: it stutters (a light-style pattern on `t`) and is dead after `die` s. Under
 * REDUCE FLASHING (`calm`) it fades instead.
 */
export function lampLevel(t: number, die: number, calm: boolean): number {
  if (t <= 0) return 1;
  if (t >= die) return 0;
  const u = t / die;
  if (calm) return 1 - u * u * (3 - 2 * u);
  // a dying ballast: surges and drops, darker and longer drops toward the end
  const f = Math.sin(t * 61) * Math.sin(t * 23 + 1.3);
  const on = f > -0.2 + 0.9 * u;
  return on ? (u < 0.25 ? 1.25 : 1 - 0.5 * u) : 0.05;
}
