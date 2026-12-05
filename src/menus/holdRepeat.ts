/** Held d-pad / stick in the menus: first repeat after this many ms ... */
export const REPEAT_DELAY_MS = 400;
/** ... then one every this many ms (a slider crosses its 10 steps in under a second). */
export const REPEAT_RATE_MS = 80;

/**
 * Console-style auto-repeat for one held direction (pure; unit-tested).
 * update(down, nowMs) returns true on the frame the press lands, then again
 * after REPEAT_DELAY_MS, then every REPEAT_RATE_MS while it stays down.
 * A long frame never fires a burst: at most one repeat per update.
 */
export class HoldRepeat {
  private next = -1;

  constructor(
    private delay = REPEAT_DELAY_MS,
    private rate = REPEAT_RATE_MS,
  ) {}

  update(down: boolean, now: number): boolean {
    if (!down) {
      this.next = -1;
      return false;
    }
    if (this.next < 0) {
      this.next = now + this.delay;
      return true;
    }
    if (now < this.next) return false;
    this.next += this.rate;
    if (this.next <= now) this.next = now + this.rate;
    return true;
  }

  /** Forget the hold (a new card opened): the next press fires at once. */
  reset(): void {
    this.next = -1;
  }
}
