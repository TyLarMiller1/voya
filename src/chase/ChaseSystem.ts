import type { System } from '../core/types';

/**
 * PHASE 7: scripted pursuer on a spline with catch-up logic; caught = fade to
 * black and restart at the checkpoint.
 */
export class ChaseSystem implements System {
  active = false;

  update(_dt: number): void {
    // PHASE stub
  }

  start(pathId: string): void {
    this.active = true;
    console.debug(`[chase] (stub) start ${pathId}`);
  }

  stop(): void {
    this.active = false;
  }
}
