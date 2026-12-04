import type { Condition } from '../data/schema';
import type { EventBus } from './EventBus';
import type { GameEvents } from './events';

/** Story flags such as "2_1_pushed_hard". Saved with the game. */
export class Flags {
  private values = new Map<string, boolean | number>();

  constructor(private events: EventBus<GameEvents>) {}

  get(key: string): boolean | number | undefined {
    return this.values.get(key);
  }

  set(key: string, value: boolean | number): void {
    this.values.set(key, value);
    this.events.emit('flag:set', { key, value });
  }

  /** null/undefined conditions always pass. */
  test(cond: Condition | null | undefined): boolean {
    if (!cond) return true;
    if ('not' in cond) return !this.test(cond.not);
    if ('all' in cond) return cond.all.every((c) => this.test(c));
    if ('any' in cond) return cond.any.some((c) => this.test(c));
    // An unset flag reads as false (or 0 when compared with a number), so
    // { flag: "x", equals: false } passes before x has ever been set.
    const v = this.values.get(cond.flag) ?? (typeof cond.equals === 'number' ? 0 : false);
    if (cond.equals !== undefined) return v === cond.equals;
    return !!v;
  }

  toJSON(): Record<string, boolean | number> {
    return Object.fromEntries(this.values);
  }

  load(obj: Record<string, boolean | number>): void {
    this.values = new Map(Object.entries(obj));
  }

  clear(): void {
    this.values.clear();
  }
}
