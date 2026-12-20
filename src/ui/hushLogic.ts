import type { ScareKind } from '../data/schema';

/**
 * The dread hush (pure rules; Hud owns the DOM, HushDirector the events, both tested in
 * tests/hush.test.ts). A horror game takes its HUD away in its worst moments: while any owner
 * holds a hush the objective line and every hint not marked `essential` (ui.json hints) fade
 * out (HUSH_FADE s, an opacity fade only: REDUCE FLASHING and reduced motion keep it), and at
 * most one sound caption is up (CaptionStack.single: the most important wins, the newest of
 * equals). They come back when the last owner lets go; the objective only if the player's
 * OBJECTIVE ON SCREEN setting has it up anyway.
 *
 * Owners, by mode:
 *  - 'total': the objective, every hint (essential ones too) and the captions: a moment she cannot
 *    act in (a hushing scare: the slam, the reflection, the unfold, the grab; 2.6's pickup; 2.7's
 *    shout, grab and ending), so even a wayfinding hint must not sit over it.
 *  - 'full': the objective, non-essential hints and the captions; an essential hint she needs to
 *    live through it stays (P.1's hold/peer/bust-in, its "Don't move."; 2.7's reveal and a lunge,
 *    the crawl and the vault).
 *  - 'captions': the one-caption rule only (2.7's whole chase: static, shrieks, scrapes and slams
 *    all at once must not stack two-high over the action; the objective stays).
 *
 * `set(owner, true, { after })` holds for `after` s and lets go by itself (a safety for an owner
 * whose end event may never come); `set(owner, false, { after })` holds `after` s more (a tail,
 * so the HUD does not come back on the frame the scare ends). Game time only (Hud.update), so a
 * pause freezes it. Scene exit clears every owner (Game: `hud.clearHush()`).
 * Unreal: a HUD subsystem with the same owner set; the widgets' opacity bound to it.
 */
export type HushMode = 'total' | 'full' | 'captions';

/** Seconds the objective line and hints take to fade out or back (hud.css `--hushfade`). */
export const HUSH_FADE = 0.4;
/** A scare's hush outlasts it (the caption band's own low hold after a jump is JUMP_LOW_HOLD 3 s). */
export const SCARE_HUSH_TAIL = 2;
/** A lunge's hush: held at most this long if its rise never comes. */
export const LUNGE_HUSH_MAX = 6;
/** ...and kept this long after it gets up (its shriek, the run on). */
export const LUNGE_HUSH_TAIL = 1;

/** Kinds that hush even when not a jump (a figure in the glass, something taking hold of her). */
const HUSH_KINDS: ReadonlySet<ScareKind> = new Set<ScareKind>(['windowSlam', 'reflection', 'unfold', 'grab', 'staticCutout']);

/** Does this scare hush the HUD? Every jump scare, and the kinds that put something on her; a flicker or the follower's steps stay quiet dread with the HUD up. */
export function scareHushes(kind: ScareKind, jump: boolean): boolean {
  return jump || HUSH_KINDS.has(kind);
}

export class HushState {
  /** Owners holding, with their mode and seconds left (< 0: held until set off): parallel lists, indexed loops (update runs every frame). */
  private names: string[] = [];
  private modes: HushMode[] = [];
  private lefts: number[] = [];
  private full_ = false;
  private total_ = false;
  private any_ = false;

  /** Something holds the full hush: the objective line and non-essential hints are faded out. */
  get full(): boolean {
    return this.full_;
  }

  /** Something holds the total hush: every hint is faded too, essential ones included. */
  get total(): boolean {
    return this.total_;
  }

  /** Something holds a hush of any mode: one sound caption at a time. */
  get captions(): boolean {
    return this.any_;
  }

  /** Owners holding now (tests and tools). */
  get owners(): string[] {
    return this.names.slice();
  }

  /**
   * Hold (`on`) or let go. `after`: with `on`, let go by itself after that many seconds; with
   * off, keep holding that many seconds more (0 or absent: now). Returns true if `full`, `total`
   * or `captions` changed.
   */
  set(owner: string, on: boolean, opts: { mode?: HushMode; after?: number } = {}): boolean {
    const after = opts.after ?? 0;
    const i = this.names.indexOf(owner);
    if (on) {
      const mode = opts.mode ?? 'full';
      const left = after > 0 ? after : -1;
      if (i >= 0) {
        this.modes[i] = mode;
        this.lefts[i] = left;
      } else {
        this.names.push(owner);
        this.modes.push(mode);
        this.lefts.push(left);
      }
    } else {
      if (i < 0) return false;
      if (after > 0) {
        this.lefts[i] = this.lefts[i] >= 0 ? Math.min(this.lefts[i], after) : after;
        return false;
      }
      this.drop(i);
    }
    return this.recount();
  }

  /** Let go of every owner (scene exit). Returns true if anything changed. */
  clear(): boolean {
    if (!this.names.length) return false;
    this.names.length = this.modes.length = this.lefts.length = 0;
    return this.recount();
  }

  /** Advance game time: timed holds run out. Returns true if `full` or `captions` changed. No allocations. */
  update(dt: number): boolean {
    let gone = false;
    for (let i = this.names.length - 1; i >= 0; i--) {
      if (this.lefts[i] < 0) continue;
      this.lefts[i] -= dt;
      if (this.lefts[i] <= 0) {
        this.drop(i);
        gone = true;
      }
    }
    return gone ? this.recount() : false;
  }

  private drop(i: number): void {
    this.names.splice(i, 1);
    this.modes.splice(i, 1);
    this.lefts.splice(i, 1);
  }

  private recount(): boolean {
    let full = false;
    let total = false;
    for (let i = 0; i < this.modes.length; i++) {
      if (this.modes[i] === 'total') total = full = true;
      else if (this.modes[i] === 'full') full = true;
    }
    const any = this.names.length > 0;
    const changed = full !== this.full_ || total !== this.total_ || any !== this.any_;
    this.full_ = full;
    this.total_ = total;
    this.any_ = any;
    return changed;
  }
}
