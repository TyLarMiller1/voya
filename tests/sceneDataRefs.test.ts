/**
 * Data a scene's code reads by name must be in the data (ENG r10 #5: no literal fallback copy
 * of a set row or a rig in code, so a missing row must fail here, not ship silently):
 *  - every set row a scene names (`setEntry(SET, 'name')`, 1.2's `shopRow('name')`) is a named
 *    row of that set in sets.json;
 *  - every mark the scene files of 1.2 and 1.4 read (`this.mark('name')`) is in their scene's marks;
 *  - 1.4's family (PERSON_IDS) and 1.2's Okoye are cast rows with a fill rig, and every
 *    `characterRig(..., 'id')` literal names a rig of that scene.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import scenesJson from '../src/data/scenes.json';
import setsJson from '../src/data/sets.json';
import { PERSON_IDS } from '../src/scenes/peterHome/family';
import type { ScenesData, SetsData } from '../src/data/schema';

const scenes = scenesJson as unknown as ScenesData;
const sets = setsJson as unknown as SetsData;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const SRC = files('src/scenes').map((p) => ({ p, s: readFileSync(p, 'utf8') }));

function rowNames(setId: string): Set<string> {
  return new Set((sets.sets[setId]?.placements ?? []).map((r) => r.name).filter((n): n is string => !!n));
}

describe('scene code names only data that exists', () => {
  it('every setEntry(SET, name) / shopRow(name) names a row of that set', () => {
    const missing: string[] = [];
    for (const { p, s } of SRC) {
      const consts = new Map<string, string>();
      for (const m of s.matchAll(/const (\w+) = '([a-z_0-9]+)';/g)) consts.set(m[1], m[2]);
      for (const m of s.matchAll(/setEntry\(\s*(\w+|'[^']+')\s*,\s*'([^']+)'\s*\)/g)) {
        const setId = m[1].startsWith("'") ? m[1].slice(1, -1) : consts.get(m[1]);
        if (!setId) continue;
        if (!rowNames(setId).has(m[2])) missing.push(`${p}: ${setId}.${m[2]}`);
      }
      for (const m of s.matchAll(/shopRow\('([^']+)'\)/g)) if (!rowNames('okoye_shop').has(m[1])) missing.push(`${p}: okoye_shop.${m[1]}`);
    }
    expect(missing).toEqual([]);
  });

  it("1.2's and 1.4's scene files read only marks their scene has", () => {
    const missing: string[] = [];
    for (const [file, sceneId] of [['src/scenes/okoyeShop.ts', '1_2'], ['src/scenes/peterHome.ts', '1_4']] as const) {
      const s = readFileSync(file, 'utf8');
      const marks = scenes.scenes[sceneId].marks ?? {};
      for (const m of s.matchAll(/this\.mark\('([^']+)'\)/g)) if (!(m[1] in marks)) missing.push(`${file}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });

  it("1.4's family and 1.2's Okoye are cast rows with a fill rig; every characterRig literal exists", () => {
    const s14 = scenes.scenes['1_4'];
    for (const id of PERSON_IDS) {
      const c = s14.cast?.[id];
      expect(c, `1_4 cast ${id}`).toBeDefined();
      expect(s14.characterLights?.[c!.light ?? id], `1_4 characterLights for ${id}`).toBeDefined();
      expect(c!.head, `1_4 cast ${id} head`).toBeGreaterThan(0);
      expect(c!.body?.length, `1_4 cast ${id} body`).toBe(2);
    }
    const ok = scenes.scenes['1_2'].cast?.okoye;
    expect(ok).toBeDefined();
    expect(scenes.scenes['1_2'].characterLights?.[ok!.light ?? 'okoye']).toBeDefined();
    for (const [file, sceneId] of [['src/scenes/okoyeShop.ts', '1_2'], ['src/scenes/peterHome.ts', '1_4']] as const) {
      const s = readFileSync(file, 'utf8');
      for (const m of s.matchAll(/characterRig\(this\.def, this\.id, '([^']+)'\)/g)) expect(scenes.scenes[sceneId].characterLights?.[m[1]], `${file}: ${m[1]}`).toBeDefined();
    }
  });
});
