import type { HauntsData } from '../data/schema';

/**
 * Pure rules of the haunts (src/haunt/HauntDirector.ts, src/data/haunts.json): what a pool draws
 * for a playthrough, and what the end card counts. Tested in tests/haunts.test.ts.
 */

/** Flag a drawn haunt carries for the playthrough: its place in its pool's draw, from 1. */
export const hauntFlag = (id: string): string => `haunt.${id}`;
/** Flag set once the player has noticed a haunt in this playthrough. */
export const noticedFlag = (id: string): string => `noticed.${id}`;

/** How many times each haunt has been drawn on this machine, over every playthrough. */
export type HauntMemory = Record<string, number>;

/** The ids of a pool, in file order. */
export function poolIds(data: HauntsData, pool: string): string[] {
  return Object.keys(data.haunts).filter((id) => data.haunts[id].pool === pool);
}

/**
 * Draw `count` haunts from `ids`: the ones seen the fewest times on this machine come first (a
 * second playthrough shows what the first did not), at random among equals. `random` is [0, 1).
 */
export function drawHaunts(ids: readonly string[], count: number, memory: HauntMemory, random: () => number): string[] {
  const keyed = ids.map((id) => ({ id, seen: memory[id] ?? 0, r: random() }));
  keyed.sort((a, b) => a.seen - b.seen || a.r - b.r);
  const drawn = keyed.slice(0, Math.max(0, count)).map((k) => k.id);
  // the order they play in is random too: "least seen first" would always end on an old one
  for (let i = drawn.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [drawn[i], drawn[j]] = [drawn[j], drawn[i]];
  }
  return drawn;
}

/** What one playthrough could show: every haunt outside a pool, and each pool's draw. */
export function hauntTotal(data: HauntsData): number {
  let n = 0;
  for (const h of Object.values(data.haunts)) if (!h.pool) n++;
  for (const [id, p] of Object.entries(data.pools)) n += Math.min(p.draw, poolIds(data, id).length);
  return n;
}
