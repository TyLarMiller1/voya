/**
 * The city's streets are not one block repeated (owner's playtest, Phase 8: "the streets are all
 * the same and the same businesses are repeated"). Every named business of the city kit
 * (art/props/city_fronts.py: SM_Shopfront_*, the corner store, Okoye's) stands once in a set,
 * the generic dead fronts (the two shuttered pieces) aside; every business the kit builds is
 * laid somewhere; and no two neighbouring fronts along a street are the same piece.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SetsData } from '../src/data/schema';

const ROOT = join(__dirname, '..');
const sets = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'sets.json'), 'utf8')) as SetsData;
const assets = JSON.parse(readFileSync(join(ROOT, 'src', 'data', 'assets.json'), 'utf8')) as { assets: Record<string, { src?: string }> };

const GENERIC = new Set(['model.city.shopfront_shuttered', 'model.city.shopfront_shuttered_b']);
const isBusiness = (a: string) => (/^model\.city\.shopfront_/.test(a) || a === 'model.city.corner_store' || a === 'model.city.okoye_repair') && !GENERIC.has(a);
const isFront = (a: string) => /^model\.city\.(shopfront_|tenement_|corner_store$|okoye_repair$)/.test(a);
const STREET_SETS = ['main_street', 'curfew_route'];

describe('the city fronts', () => {
  for (const id of STREET_SETS) {
    it(`${id}: no business stands twice`, () => {
      const seen = new Map<string, number>();
      for (const p of sets.sets[id].placements) if (isBusiness(p.asset)) seen.set(p.asset, (seen.get(p.asset) ?? 0) + 1);
      const twice = [...seen].filter(([, n]) => n > 1);
      expect(twice, JSON.stringify(twice)).toEqual([]);
    });

    it(`${id}: no two neighbouring fronts on a building line are the same piece`, () => {
      const fronts = sets.sets[id].placements.filter((p) => isFront(p.asset));
      const same: string[] = [];
      for (let i = 0; i < fronts.length; i++) {
        for (let j = i + 1; j < fronts.length; j++) {
          const a = fronts[i], b = fronts[j];
          if (a.asset !== b.asset || (a.rotY ?? 0) !== (b.rotY ?? 0)) continue;
          const alongX = Math.abs(a.rotY ?? 0) % 180 === 0;
          const line = alongX ? Math.abs(a.pos[2] - b.pos[2]) : Math.abs(a.pos[0] - b.pos[0]);
          const gap = alongX ? Math.abs(a.pos[0] - b.pos[0]) : Math.abs(a.pos[2] - b.pos[2]);
          if (line < 0.5 && gap < 8.6) same.push(`${a.asset} at ${a.pos} and ${b.pos}`);
        }
      }
      expect(same, same.join('\n')).toEqual([]);
    });
  }

  it('every business the kit builds stands in a street', () => {
    const laid = new Set(STREET_SETS.flatMap((id) => sets.sets[id].placements.map((p) => p.asset)));
    const built = Object.keys(assets.assets).filter((a) => isBusiness(a) && a !== 'model.city.okoye_repair_open');
    const missing = built.filter((a) => !laid.has(a));
    expect(missing).toEqual([]);
    expect(built.length).toBeGreaterThanOrEqual(23);
  });
});
