import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import haunts from '../src/data/haunts.json';
import type { HauntsData } from '../src/data/schema';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { HauntDirector } from '../src/haunt/HauntDirector';
import { drawHaunts, hauntFlag, hauntTotal, noticedFlag } from '../src/haunt/hauntLogic';
import { HAUNT_COLUMNS, hauntTables } from '../tools/export-unreal/convert.mjs';
import { KNOWN_KEYS } from '../src/data/validate';

const DATA: HauntsData = {
  version: 1,
  pools: { night: { scene: 's', draw: 2 } },
  haunts: { a: { scene: 's', pool: 'night' }, b: { scene: 's', pool: 'night' }, c: { scene: 's', pool: 'night' }, d: { scene: 's', pool: 'night' }, seen: { scene: 's', flag: 'saw_it' }, scared: { scene: 's', scare: 'boo' } },
};

function rig() {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  const events = new EventBus<GameEvents>();
  const flags = new Flags(events);
  const sys = new HauntDirector();
  sys.init({ events, flags, data: { haunts: DATA } } as never);
  return { sys, flags, events };
}

describe('haunts', () => {
  it('draws the least seen first and never repeats one in a draw', () => {
    for (let i = 0; i < 50; i++) {
      const d = drawHaunts(['a', 'b', 'c', 'd'], 2, { a: 1, b: 1 }, Math.random);
      expect([...d].sort()).toEqual(['c', 'd']);
    }
  });

  it('keeps its draw for the playthrough, and the next new game shows the others', () => {
    const { sys, flags } = rig();
    const first = sys.draw('night');
    expect(first).toHaveLength(2);
    expect(sys.draw('night')).toEqual(first);
    // a checkpoint restore: the saved flags come back, and the same night with them
    const saved = flags.toJSON();
    flags.clear();
    flags.load(saved);
    expect(sys.draw('night')).toEqual(first);
    flags.clear();
    const second = sys.draw('night');
    expect(second.some((id) => first.includes(id))).toBe(false);
  });

  it('notices by call, by flag and by a scare that ran to its end', () => {
    const { sys, flags, events } = rig();
    expect(sys.tally()).toEqual({ noticed: 0, total: hauntTotal(DATA) });
    expect(hauntTotal(DATA)).toBe(4);
    sys.notice('a');
    sys.notice('a');
    flags.set('saw_it', true);
    events.emit('scare:end', { id: 'boo', kind: 'flicker', completed: false });
    expect(sys.tally().noticed).toBe(2);
    events.emit('scare:end', { id: 'boo', kind: 'flicker', completed: true });
    expect(sys.tally().noticed).toBe(3);
    expect(flags.get(noticedFlag('scared'))).toBe(true);
    expect(flags.get(hauntFlag('a'))).toBeUndefined();
  });

  it('every shipped haunt can be noticed: by its flag or scare, or by an id a scene names', () => {
    const src: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts')) src.push(readFileSync(p, 'utf8'));
      }
    };
    walk(join(__dirname, '..', 'src', 'scenes'));
    const code = src.join('\n');
    for (const [id, h] of Object.entries((haunts as HauntsData).haunts)) if (!h.flag && !h.scare) expect(code.includes(`'${id}'`), `haunt ${id} is named by no scene`).toBe(true);
  });

  it('exports every key', () => {
    const t = hauntTables(haunts);
    for (const k of new Set([...KNOWN_KEYS.haunt, ...KNOWN_KEYS.hauntPool])) {
      const [table, col] = HAUNT_COLUMNS[k].split('.');
      if (t[table].length) expect(t[table][0]).toHaveProperty(col);
    }
  });
});
