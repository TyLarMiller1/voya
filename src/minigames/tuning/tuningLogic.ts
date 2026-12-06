import type { TuningPuzzleDef } from '../../data/schema';

/**
 * The tuning minigame's rules, pure (no three.js, no audio, no DOM): tested in
 * tests/tuning.test.ts, re-implemented in Unreal from this comment and DT_Tuning.
 *
 * A puzzle (src/data/tuning.json) has one or more layers, played in order (1.2: one;
 * 2.3: three). Each layer has a target wave (frequency in cycles across the screen,
 * phase, amplitude, noise). The dial is a value 0..1 that sets the live wave's
 * frequency: `dial.min + value * (dial.max - dial.min)`; it starts at the layer's `start`.
 *  - match (0..1): 1 while |f - target| <= `tolerance`, falling linearly to 0 at
 *    `window` (what the static, the tone and the trace's noise follow);
 *  - hold: seconds the live wave has stayed within tolerance; outside, it drains at
 *    `decay` x real time (never below 0). At `hold` seconds the layer LOCKS: the next
 *    layer starts (its dial at its own `start`), and after the last the puzzle is done;
 *  - input (dial units): mouse px x `dial.mouse` + wheel notches x `dial.wheel` +
 *    the keys (keyDelta: a press turns one click, `dial.tap`; held, from `dial.keysFine`
 *    a second easing up to `dial.keys` a second over `dial.keysRamp` s) + right stick x
 *    `dial.stick` x dt + (right trigger - left trigger) x `dial.triggers` x dt, all scaled
 *    by `turnScale` (`dial.catch` while within tolerance: the knob drags over the match),
 *    clamped to 0..1;
 *  - `detent`: one tactile tick of the knob every `dial.detent` of travel (`ticks`);
 *  - `holdCap`: a scene may cap the hold (seconds) so a layer cannot lock before a
 *    scripted beat has played (the hold rests at the cap: `listening` while matched there,
 *    shown on the scope); `frozen` stops the dial and the hold's growth;
 *  - `drift` (the puzzle's optional `drift: { amount, period }`): while a scene sets
 *    `drifting` (1.2: while the hold is capped under the talk), the signal wanders: the
 *    target frequency moves by `driftOffset`, a slow sum of two incommensurate sines
 *    (peak about `amount` frequency units, main period `period` s), eased in and out over
 *    DRIFT_EASE s, so a matched trace slides out of tolerance every few seconds and the
 *    player keeps correcting instead of waiting on a frozen bar. Game time only.
 * Game time only: update(dt) is called by the scene while playing.
 */
export class TuningState {
  /** Index of the layer being tuned (= layers.length once done). */
  layer = 0;
  /** Dial value 0..1 of the current layer. */
  value = 0;
  /** Seconds held within tolerance on the current layer. */
  held = 0;
  /** True once every layer has locked. */
  done = false;
  /** Set by the update() in which a layer locked (cleared on the next update). */
  justLocked = false;
  /** Detent ticks the last turn() crossed (for the click sound). */
  ticks = 0;
  /** While frozen, turn() is ignored and hold does not grow (a scripted interruption). */
  frozen = false;
  /**
   * The most the hold may reach, in seconds (default Infinity). A scene caps it below
   * `hold` while something must happen first (1.2: the work talk and the suit's burst),
   * so the layer cannot lock early; the dial and the match stay live.
   */
  holdCap = Infinity;
  /** While true the target wanders (see `drift` in the class comment); its weight eases over DRIFT_EASE s. */
  drifting = false;
  /** Frequency units added to the target by the wander (0 when the puzzle has no `drift`). */
  driftOffset = 0;
  private driftT = 0;
  private driftW = 0;

  constructor(readonly def: TuningPuzzleDef) {
    this.value = def.layers[0]?.start ?? 0.5;
  }

  get layerCount(): number {
    return this.def.layers.length;
  }

  /** The live wave's frequency (cycles across the screen). */
  get frequency(): number {
    const d = this.def.dial;
    return d.min + this.value * (d.max - d.min);
  }

  /** The current layer's target frequency (the last layer's once done). */
  get target(): number {
    return this.def.layers[Math.min(this.layer, this.def.layers.length - 1)].frequency + this.driftOffset;
  }

  /** True while the hold is held back below a lock (a scene's cap). */
  get capped(): boolean {
    return this.holdCap < this.def.hold;
  }

  /**
   * "Listening": the hold is capped and the player has filled it to the cap on a matched trace
   * (FEEL r5 #6). Nothing is wrong with the dial: Leah is listening; the scope says so (its
   * listen lamp lit, the bar resting on the cap's notch) and the lock comes once the cap lifts.
   */
  get listening(): boolean {
    return this.capped && !this.frozen && !this.done && this.inTolerance && this.held >= this.holdCap - 1e-6;
  }

  /** |live - target| in frequency units. */
  get error(): number {
    return Math.abs(this.frequency - this.target);
  }

  /** 0..1: 1 within tolerance, 0 at `window` and beyond (1 once done). */
  get match(): number {
    if (this.done) return 1;
    return tuningMatch(this.error, this.def.tolerance, this.def.window);
  }

  get inTolerance(): boolean {
    return !this.done && this.error <= this.def.tolerance;
  }

  /** 0..1 of the hold needed to lock the current layer. */
  get progress(): number {
    return this.done ? 1 : Math.min(1, this.held / this.def.hold);
  }

  /** Turn the dial by `dv` (dial units); counts the detents crossed. */
  turn(dv: number): void {
    this.ticks = 0;
    if (this.done || this.frozen || dv === 0) return;
    const before = this.value;
    this.value = Math.min(1, Math.max(0, this.value + dv));
    const det = this.def.dial.detent;
    if (det > 0) this.ticks = Math.abs(Math.floor(this.value / det) - Math.floor(before / det));
  }

  /** Dial units for one frame of raw input (see the class comment). */
  static dialDelta(def: TuningPuzzleDef, mousePx: number, wheel: number, keys: number, stick: number, triggers: number, dt: number): number {
    const d = def.dial;
    return mousePx * d.mouse + wheel * d.wheel + (keys * d.keys + stick * d.stick + triggers * d.triggers) * dt;
  }

  /**
   * Dial units the keys turn this frame (ART r7: a dial driven by 100-400 ms key presses must
   * settle, never hunt). A press (`pressed`: the frame the key goes down, or the other key takes
   * over) turns the knob one click at once (`dial.tap`); held, the turn starts slow
   * (`dial.keysFine` a second) and eases up to the full `dial.keys` a second over `dial.keysRamp`
   * seconds (`heldFor`: seconds this key has been down), so a tap is a fine correction and a
   * hold still crosses the dial in about two seconds. `keys` is -1, 0 or 1. Without the
   * optional keys it is the plain `keys x dial.keys x dt`.
   */
  static keyDelta(def: TuningPuzzleDef, keys: number, heldFor: number, pressed: boolean, dt: number): number {
    if (!keys) return 0;
    const d = def.dial;
    const fine = Math.min(d.keys, d.keysFine ?? d.keys);
    const ramp = d.keysRamp ?? 0;
    const x = ramp > 0 ? Math.min(1, Math.max(0, heldFor / ramp)) : 1;
    const rate = fine + (d.keys - fine) * x * x * (3 - 2 * x);
    return keys * (rate * dt + (pressed ? (d.tap ?? 0) : 0));
  }

  /**
   * The catch: while the live wave is within tolerance every turn is scaled by `dial.catch`
   * (0..1, default 1), like a tuning knob that drags a little where the station is, so a sweep
   * slows over the match instead of flying past it and a held trace stays put under a small
   * nudge. Outside tolerance the dial turns at its full rate.
   */
  get turnScale(): number {
    return this.inTolerance ? Math.min(1, Math.max(0, this.def.dial.catch ?? 1)) : 1;
  }

  /** Advance the hold; locks the layer (justLocked) when it has been held long enough. */
  update(dt: number): void {
    this.justLocked = false;
    if (this.done) return;
    this.updateDrift(dt);
    if (!this.frozen && this.inTolerance) this.held = Math.min(this.held + dt, Math.max(this.held, this.holdCap));
    else this.held = Math.max(0, this.held - dt * this.def.decay);
    if (this.held >= this.def.hold) {
      this.justLocked = true;
      this.held = 0;
      this.layer++;
      if (this.layer >= this.def.layers.length) this.done = true;
      else this.value = this.def.layers[this.layer].start;
    }
  }

  /** The wander: its clock runs only while it is weighted in, so it resumes where it left off. */
  private updateDrift(dt: number): void {
    const dr = this.def.drift;
    if (!dr || dr.amount <= 0) {
      this.driftOffset = 0;
      return;
    }
    const w = this.drifting ? Math.min(1, this.driftW + dt / DRIFT_EASE) : Math.max(0, this.driftW - dt / DRIFT_EASE);
    this.driftW = w;
    if (w <= 0) {
      this.driftOffset = 0;
      return;
    }
    this.driftT += dt;
    const ws = w * w * (3 - 2 * w);
    this.driftOffset = ws * driftWave(this.driftT, dr.amount, dr.period);
    // keep the wandering target on the dial
    const d = this.def.dial;
    const f = this.def.layers[Math.min(this.layer, this.def.layers.length - 1)].frequency;
    this.driftOffset = Math.min(d.max - f, Math.max(d.min - f, this.driftOffset));
  }

  /** Knock the dial off (a surge through the set): pushes the value by `dv` away from the target and drops the hold. */
  knock(dv: number): void {
    if (this.done) return;
    const t = this.solution();
    const dir = this.value >= t ? 1 : -1;
    let v = this.value + dir * Math.abs(dv);
    if (v > 1 || v < 0) v = this.value - dir * Math.abs(dv);
    this.value = Math.min(1, Math.max(0, v));
    this.held = 0;
  }

  /** The dial value that puts the live wave exactly on the current target (tests, debug). */
  solution(): number {
    const d = this.def.dial;
    return (this.target - d.min) / (d.max - d.min);
  }
}

/** Seconds for the wander to ease in when `drifting` goes on (and out when it goes off). */
export const DRIFT_EASE = 1.5;

/**
 * The wander at t seconds: 0.7 of `amount` at the main period plus 0.3 at 0.43 of it
 * (incommensurate, so it never visibly loops); starts at 0 and peaks at about `amount`.
 */
export function driftWave(t: number, amount: number, period: number): number {
  const w = (2 * Math.PI) / period;
  return amount * (0.7 * Math.sin(w * t) + 0.3 * Math.sin(w * 2.33 * t));
}

/** 1 within `tolerance`, linear to 0 at `window`. */
export function tuningMatch(error: number, tolerance: number, window: number): number {
  if (error <= tolerance) return 1;
  if (error >= window) return 0;
  return 1 - (error - tolerance) / (window - tolerance);
}

/** The wave a layer draws at x (0..1 across the screen), without noise: amplitude x sin(2 pi f x + phase). */
export function waveAt(x: number, frequency: number, phase: number, amplitude: number): number {
  return amplitude * Math.sin(2 * Math.PI * frequency * x + phase);
}
