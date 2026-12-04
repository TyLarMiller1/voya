import type { System } from '../core/types';

/**
 * PHASE 6: guards and scanners with view cones; detection faster when running
 * or in light (scenes.json lightZones); Okoye's dampener battery.
 */
export class StealthSystem implements System {
  enabled = false;

  update(_dt: number): void {
    // PHASE stub
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    console.debug(`[stealth] (stub) enabled=${on}`);
  }
}
