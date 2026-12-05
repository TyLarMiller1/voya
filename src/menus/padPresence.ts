/**
 * Whether a gamepad is there at all, for prompts that should speak to it
 * before it has pressed anything (pure; unit-tested). FEEL r2 #7: the
 * photosensitivity notice said PRESS ANY KEY with a pad in hand until a
 * button went down.
 *
 * poll(connected) is called once per menu poll with "a pad is connected"
 * (navigator.getGamepads() has one). It returns the device the prompt should
 * switch to on this poll, or null for no change: 'gamepad' the poll a pad
 * appears, 'kbm' the poll the last one goes. A key press in between still
 * wins (the caller sets input.lastDevice itself); a pad that stays connected
 * does not take the prompt back every poll.
 *
 * Browsers expose a pad only once it has been touched on this page (a button,
 * or a stick past its threshold in Chrome): a pad lying untouched on the desk
 * cannot be seen, so a nudge of a stick is the earliest the prompt can follow.
 */
export class PadPresence {
  private seen = false;

  poll(connected: boolean): 'gamepad' | 'kbm' | null {
    if (connected === this.seen) return null;
    this.seen = connected;
    return connected ? 'gamepad' : 'kbm';
  }

  /** True while a pad is known to be connected. */
  get connected(): boolean {
    return this.seen;
  }
}
