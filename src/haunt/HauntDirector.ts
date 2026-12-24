import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import type { HauntsData } from '../data/schema';
import { drawHaunts, hauntFlag, hauntTotal, noticedFlag, poolIds } from './hauntLogic';
import type { HauntMemory } from './hauntLogic';

const KEY = 'distortedLight.haunts.v1';

/**
 * The haunts (ctx.haunts): small wrong things, and what the player noticed of them (the owner,
 * Phase 8: a great time to play and to stream, never the same night twice).
 *
 * - src/data/haunts.json lists every haunt: its scene, and optionally the `pool` it is drawn from.
 *   A pool belongs to a scene and shows `draw` of its haunts in one playthrough. `draw(pool)`
 *   picks them on the first call (least seen on this machine first, else at random) and keeps the
 *   pick in the save's flags (`haunt.<id>` = place from 1), so a checkpoint restore or CONTINUE
 *   plays the same night, and a new game another one. The machine's memory is localStorage.
 * - The scene acts each haunt out; when the player has seen it, it calls `notice(id)`. A row with
 *   `flag` or `scare` needs no code: it is noticed when that story flag is set, or when that scare
 *   has run to its end.
 * - `tally()` is the end card's count (ui.json end.noticed / end.noticedAll).
 * - Haunts are dread, never jump scares: no sting (the demo keeps its four).
 * - `?haunts=<id>,<id>` puts these first in their pools' draws (testing).
 *
 * Unreal: DT_Haunts and DT_HauntPools read by a GameInstanceSubsystem; memory in a SaveGame slot.
 */
export class HauntDirector implements System {
  private ctx!: GameContext;
  private data!: HauntsData;
  private forced: string[] = [];

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.data = ctx.data.haunts ?? { version: 1, pools: {}, haunts: {} };
    if (typeof location !== 'undefined') this.forced = (new URLSearchParams(location.search).get('haunts') ?? '').split(',').filter((id) => id in this.data.haunts);
    ctx.events.on('flag:set', ({ key, value }) => {
      if (value) this.noticeBy('flag', key);
    });
    ctx.events.on('scare:end', ({ id, completed }) => {
      if (completed) this.noticeBy('scare', id);
    });
  }

  private noticeBy(by: 'flag' | 'scare', key: string): void {
    for (const id in this.data.haunts) if (this.data.haunts[id][by] === key) this.notice(id);
  }

  /** The pool's haunts for this playthrough, in the order to play them. */
  draw(pool: string): string[] {
    const def = this.data.pools[pool];
    if (!def) {
      console.warn(`[haunts] unknown pool "${pool}"`);
      return [];
    }
    const ids = poolIds(this.data, pool);
    const flags = this.ctx.flags;
    const place = (id: string) => Number(flags.get(hauntFlag(id)) ?? 0);
    const kept = ids.filter((id) => place(id) > 0).sort((a, b) => place(a) - place(b));
    if (kept.length) return kept;
    const memory = loadMemory();
    const first = this.forced.filter((id) => ids.includes(id)).slice(0, def.draw);
    const drawn = [...first, ...drawHaunts(ids.filter((id) => !first.includes(id)), def.draw - first.length, memory, Math.random)];
    drawn.forEach((id, i) => {
      flags.set(hauntFlag(id), i + 1);
      memory[id] = (memory[id] ?? 0) + 1;
    });
    saveMemory(memory);
    return drawn;
  }

  /** The player has seen it (counted once a playthrough). */
  notice(id: string): void {
    if (!(id in this.data.haunts)) return console.warn(`[haunts] unknown haunt "${id}"`);
    const flag = noticedFlag(id);
    if (!this.ctx.flags.get(flag)) this.ctx.flags.set(flag, true);
  }

  noticed(id: string): boolean {
    return !!this.ctx.flags.get(noticedFlag(id));
  }

  /** What the player noticed of what this playthrough could show. */
  tally(): { noticed: number; total: number } {
    let noticed = 0;
    for (const id in this.data.haunts) if (this.noticed(id)) noticed++;
    return { noticed, total: hauntTotal(this.data) };
  }
}

function loadMemory(): HauntMemory {
  const out: HauntMemory = {};
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = v;
  } catch {
    /* no storage, or not ours: every haunt counts as unseen */
  }
  return out;
}

function saveMemory(memory: HauntMemory): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* storage full or blocked: the next night is drawn at random */
  }
}
