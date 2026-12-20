import type { CaptionPriority } from '../data/schema';

/** A dialogue line (spoken, or a scripted "sound" line from dialogue.json), or a sound caption by priority. */
export type SubKind = 'line' | CaptionPriority;

export interface SubEntry<T> {
  kind: SubKind;
  text: string;
  /** Game seconds left on screen. */
  left: number;
  payload: T;
}

/** Dialogue lines on screen at once. */
export const MAX_LINES = 2;
/** Sound captions on screen at once with no dialogue line up. */
export const MAX_SFX_CAPTIONS = 2;
/** Sound captions beside a dialogue line: one, the most important. */
export const MAX_SFX_WITH_LINE = 1;
/** Ambience captions at once. */
export const MAX_AMBIENCE = 1;

const RANK: Record<CaptionPriority, number> = { ambience: 0, info: 1, threat: 2 };

export interface PushResult<T> {
  /** The entry now on screen for this text (the new one, or the one already showing it), or null if refused. */
  entry: SubEntry<T> | null;
  /** True if a new entry was added. */
  added: boolean;
}

/**
 * What is in the subtitle band, and what gives way when it is full. Pure
 * (no DOM, game time only), so the rules are unit-tested; Hud owns the
 * elements through `payload` and removes them in `onRemove`.
 *
 * - At most MAX_LINES dialogue lines (the oldest goes).
 * - Sound captions: at most MAX_SFX_CAPTIONS, or MAX_SFX_WITH_LINE while a
 *   dialogue line is up, and then it is the most important one.
 * - Priority threat > info > ambience. When full, the least important
 *   (oldest first) gives way, but never to something less important: a new
 *   ambience caption is dropped rather than push off a threat.
 * - At most MAX_AMBIENCE ambience caption: a new one replaces the old.
 * - Ambience stands alone: it is refused while an info or threat caption is up, and an info or
 *   threat caption takes it down (a bed is mood; it never sits beside a sound that happened).
 * - The same caption text already on screen is not shown twice: its time is
 *   extended instead (on game time, so a pause never lets it repeat).
 * - `single` (a dread hush: hushLogic.ts): one sound caption at a time, whatever else is up.
 *   The most important wins; of equals the newest replaces the older (the latest sound is the
 *   one heard); a lesser one is refused. Turning it on trims the band to its strongest caption.
 */
export class CaptionStack<T> {
  readonly entries: SubEntry<T>[] = [];

  /** One sound caption at a time (a dread hush): see the class comment. */
  private single_ = false;

  constructor(private onRemove: (e: SubEntry<T>) => void) {}

  get single(): boolean {
    return this.single_;
  }

  /** Turn the one-caption rule on or off; on, the band keeps only its strongest sound caption (the newest of equals). */
  setSingle(on: boolean): void {
    this.single_ = on;
    if (!on) return;
    while (this.sfx > 1) {
      const v = this.weakestSfx();
      if (!v) break;
      this.remove(v);
    }
  }

  get lines(): number {
    let n = 0;
    for (let i = 0; i < this.entries.length; i++) if (this.entries[i].kind === 'line') n++;
    return n;
  }

  get sfx(): number {
    return this.entries.length - this.lines;
  }

  push(kind: SubKind, text: string, seconds: number, payload: T): PushResult<T> {
    if (kind !== 'line') {
      const same = this.entries.find((e) => e.kind !== 'line' && e.text === text);
      if (same) {
        same.left = Math.max(same.left, seconds);
        return { entry: same, added: false };
      }
      if (kind === 'ambience') {
        // ambience stands alone: a bed is mood, never narration beside a sound that
        // happened: refused while an info or threat caption is up
        for (let i = 0; i < this.entries.length; i++) {
          const k = this.entries[i].kind;
          if (k === 'info' || k === 'threat') return { entry: null, added: false };
        }
        let amb = 0;
        for (const e of this.entries) if (e.kind === 'ambience') amb++;
        while (amb-- >= MAX_AMBIENCE) this.removeWhere((e) => e.kind === 'ambience');
      }
      // ...and gives way at once to a sound that happened
      else this.removeWhere((e) => e.kind === 'ambience');
      const cap = this.lines || this.single_ ? MAX_SFX_WITH_LINE : MAX_SFX_CAPTIONS;
      if (this.sfx >= cap) {
        const victim = this.weakestSfx();
        // never push off something more important than the newcomer
        if (victim && RANK[victim.kind as CaptionPriority] > RANK[kind]) return { entry: null, added: false };
        while (this.sfx >= cap) {
          const v = this.weakestSfx();
          if (!v) break;
          this.remove(v);
        }
      }
      const entry: SubEntry<T> = { kind, text, left: seconds, payload };
      this.entries.push(entry);
      return { entry, added: true };
    }
    const entry: SubEntry<T> = { kind, text, left: seconds, payload };
    this.entries.push(entry);
    while (this.lines > MAX_LINES) this.removeWhere((e) => e.kind === 'line');
    // beside a line, only the most important sound caption stays
    while (this.sfx > MAX_SFX_WITH_LINE) {
      const v = this.weakestSfx();
      if (!v) break;
      this.remove(v);
    }
    return { entry, added: true };
  }

  /** Advance game time; expired entries are removed. No allocations. */
  update(dt: number): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      e.left -= dt;
      if (e.left <= 0) {
        this.entries.splice(i, 1);
        this.onRemove(e);
      }
    }
  }

  remove(entry: SubEntry<T>): void {
    const i = this.entries.indexOf(entry);
    if (i < 0) return;
    this.entries.splice(i, 1);
    this.onRemove(entry);
  }

  clear(): void {
    while (this.entries.length) this.onRemove(this.entries.pop()!);
  }

  /** The least important sound caption, the oldest of its rank. */
  private weakestSfx(): SubEntry<T> | null {
    let best: SubEntry<T> | null = null;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (e.kind === 'line') continue;
      if (!best || RANK[e.kind] < RANK[best.kind as CaptionPriority]) best = e;
    }
    return best;
  }

  private removeWhere(pred: (e: SubEntry<T>) => boolean): void {
    const e = this.entries.find(pred);
    if (e) this.remove(e);
  }
}
