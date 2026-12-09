import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BaseScene, cellOf, markYaw, type PlacePropOptions } from '../src/core/BaseScene';
import { MAIN_STREET_TO_SHOP } from '../src/scenes/blocks/mainStreet';
import { CollisionWorld } from '../src/core/Collision';
import type { SetsData } from '../src/data/schema';
import type { Vec3Tuple } from '../src/core/types';

const sets = JSON.parse(readFileSync(join(__dirname, '..', 'src', 'data', 'sets.json'), 'utf8')) as SetsData;

/** A scene stand-in on BaseScene's own placeSet that records placeProp calls. */
function recorder(data: SetsData = sets) {
  const calls: { id: string; pos: Vec3Tuple; opts: PlacePropOptions }[] = [];
  const scene = Object.create(BaseScene.prototype) as BaseScene & { ctx: unknown; collision: CollisionWorld };
  Object.assign(scene, {
    ctx: { data: { sets: data } },
    collision: new CollisionWorld(),
    placeProp: (id: string, pos: Vec3Tuple, opts: PlacePropOptions = {}) => (calls.push({ id, pos, opts }), { emits: [], sockets: new Map(), colliders: [] }),
  });
  return { scene, calls };
}

describe('placeSet (sets.json level layouts)', () => {
  it("lays Okoye's storefront on 1_2's frame: its face on z 3.7, the shop's floor at the footway, no turn", () => {
    const { scene, calls } = recorder();
    scene.placeSet('main_street', { ...MAIN_STREET_TO_SHOP, filter: (p) => p.name === 'okoye_repair' });
    expect(calls).toHaveLength(1);
    expect(calls[0].pos[0]).toBeCloseTo(0);
    expect(calls[0].pos[1]).toBeCloseTo(0);
    expect(calls[0].pos[2]).toBeCloseTo(3.7);
    expect(calls[0].opts.rotY).toBe(0);
  });

  it('keeps only rows inside `within`, drops colliders for a window view, and turns the set', () => {
    const { scene, calls } = recorder();
    const within = { minX: -16, maxX: 16, minZ: 3.6, maxZ: 26 };
    scene.placeSet('main_street', { ...MAIN_STREET_TO_SHOP, filter: (p) => p.name !== 'okoye_repair', within, collide: false });
    expect(calls.length).toBeGreaterThan(10);
    for (const c of calls) {
      expect(c.id).not.toBe('model.city.okoye_repair');
      expect(c.pos[0]).toBeGreaterThanOrEqual(within.minX);
      expect(c.pos[2]).toBeLessThanOrEqual(within.maxZ);
      expect(c.opts.collide).toBe(false);
    }
    // no water colliders either
    expect(scene.collision.boxes.length).toBe(0);
    const tiny: SetsData = { version: 1, sets: { t: { frame: 'test', placements: [{ asset: 'model.city.cone', pos: [1, 0.15, 0], rotY: 10 }] } } };
    const turned = recorder(tiny);
    turned.scene.placeSet('t', { rotY: 90, offset: [0, 0, 0] });
    // +90 deg about +Y takes +X to -Z (three.js), and adds to the piece's own yaw
    expect(turned.calls[0].pos[0]).toBeCloseTo(0);
    expect(turned.calls[0].pos[2]).toBeCloseTo(-1);
    expect(turned.calls[0].opts.rotY).toBe(100);
  });

  it('hands a row its emit slot, variants and names, and adds water under puddles', () => {
    const mat = {} as never;
    const data: SetsData = {
      version: 1,
      sets: {
        t: {
          frame: 'test',
          placements: [
            { asset: 'model.a', pos: [0, 0, 0], emit: 'glow', name: 'lamp' },
            { asset: 'model.b', pos: [1, 0, 0], variant: 'night' },
            { asset: 'model.c', pos: [2, 0.15, 3], rotY: 90, collide: false, water: [1, 0.5] },
          ],
        },
      },
    };
    const day = recorder(data);
    const named = day.scene.placeSet('t', { emit: { glow: mat } });
    expect(day.calls.map((c) => c.id)).toEqual(['model.a', 'model.c']);
    expect(day.calls[0].opts.emitMaterial).toBe(mat);
    expect(day.calls[1].opts.collide).toBe(false);
    expect(named.has('lamp')).toBe(true);
    const water = day.scene.collision.boxes.filter((b) => b.surface === 'water');
    expect(water).toHaveLength(1);
    expect(water[0].min.x).toBeCloseTo(1);
    expect(water[0].max.z).toBeCloseTo(3.5);
    expect(water[0].rotY).toBeCloseTo(Math.PI / 2);
    const night = recorder(data);
    night.scene.placeSet('t', { variant: 'night' });
    expect(night.calls.map((c) => c.id)).toEqual(['model.a', 'model.b', 'model.c']);
    expect(night.calls[0].opts.emitMaterial).toBeUndefined();
  });

  it('every set in sets.json lays down whole; the block has its 6 m cells and its far rows', () => {
    for (const id of Object.keys(sets.sets)) {
      const rows = sets.sets[id].placements as { variant?: string }[];
      // every variant a set has (the flat's night CRT, 2.1's visit chair) lays down with the common rows
      const variants = [...new Set(rows.map((p) => p.variant).filter((v): v is string => !!v))];
      let seen = rows.filter((p) => !p.variant).length;
      for (const v of variants.length ? variants : ['night']) {
        const { scene, calls } = recorder();
        scene.placeSet(id, { variant: v });
        const n = rows.filter((p) => !p.variant || p.variant === v).length;
        expect(calls.length, `${id} ${v}`).toBe(n);
        seen += n - rows.filter((p) => !p.variant).length;
      }
      expect(seen, id).toBe(rows.length);
    }
    const block = sets.sets.main_street;
    expect(block.cullCell).toBe(6);
    expect(block.placements.filter((p) => p.tag?.startsWith('far_')).length).toBeGreaterThan(50);
    expect(cellOf(5.9, -0.1, 6)).toBe('0,-1');
  });

  it('a mark faces its `face` point (degrees, addModel yaw: +Z at 0)', () => {
    expect(markYaw({ pos: [0, 0, 0], face: [1, 0] })).toBeCloseTo(90);
    expect(markYaw({ pos: [0, 0, 0], yaw: -56 })).toBe(-56);
    expect(markYaw({ pos: [0, 0, 0] })).toBe(0);
  });
});
