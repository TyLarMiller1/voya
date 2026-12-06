import type { TvBatteryDef } from '../../data/schema';

/**
 * The battery of the small TV young Leah carries in P.1 (scenes.json `tvBattery`).
 * Pure logic, no three.js: the scene feeds it whether Leah is moving and reads back
 * the level and what the screen should show. Unit-tested (tests/tvBattery.test.ts).
 *
 * Rules (the tutorial the script asks for: static means safety, moving costs it):
 *  - walking drains `1 / walkSeconds` per second, running `runFactor` times that;
 *    standing still (or crouching without moving) drains nothing: "standing still saves it";
 *  - from `low` down the static falters: the picture dims toward 55 % and drops out in
 *    ever more frequent short blinks (deterministic in game time, so a pause freezes it);
 *  - at 0 the TV dies (the scene then plays the failure and restarts at the checkpoint),
 *    unless the scene passes a `floor` (P.1: within reach of the closet the set cannot die,
 *    it only gutters at the floor: reaching safety forgives, FEEL r5 #1);
 *  - nothing refills it: the scene gives a fresh battery on a restart (reset()).
 *
 * The indicator is diegetic: the screen's own brightness, its light on Leah's hands
 * and the room ahead, the hiss's level and a small battery lamp on the set (P1Scene).
 * Unreal: a component on the held TV with the same four parameters from DT_Scenes
 * (TvBattery), ticking on movement speed; Brightness() drives the screen material
 * scalar and the light's intensity.
 */
export class TvBattery {
  level: number;

  constructor(readonly def: TvBatteryDef) {
    this.level = def.start;
  }

  /** Back to a fresh battery (`start`). */
  reset(): void {
    this.level = this.def.start;
  }

  /**
   * Drain for `dt` seconds of game time. Returns the level. `floor` (0..1, default 0): the
   * drain stops there (a level already under it is left alone, never raised).
   */
  update(dt: number, moving: boolean, running: boolean, floor = 0): number {
    if (moving && this.level > floor) {
      const rate = (running ? this.def.runFactor : 1) / this.def.walkSeconds;
      this.level = Math.max(floor, this.level - rate * dt);
    }
    return this.level;
  }

  get low(): boolean {
    return this.level <= this.def.low;
  }

  get dead(): boolean {
    return this.level <= 0;
  }

  /**
   * Screen brightness 0..1 at game time `t`: 1 above `low`; below it a slow dim toward
   * 0.55 and dropouts (0.12 for one 1/12 s slot) whose chance rises from 0 at `low` to
   * 45 % at empty; 0 when dead. `calm` (reduce flashing): no dropouts, only the dim.
   */
  brightness(t: number, calm = false): number {
    if (this.level <= 0) return 0;
    if (this.level > this.def.low) return 1;
    const k = this.level / this.def.low; // 1 at low .. 0 empty
    const base = 0.55 + 0.45 * k;
    if (calm) return base;
    const slot = Math.floor(t * 12);
    const p = 0.45 * (1 - k);
    return hash01(slot) < p ? 0.12 : base;
  }
}

/** A stable 0..1 hash of an integer (a slot of game time). */
export function hash01(n: number): number {
  let h = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x165667b1);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
