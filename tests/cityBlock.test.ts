import { describe, expect, it } from 'vitest';
import type { BaseScene, PlacePropOptions } from '../src/core/BaseScene';
import { MAIN_STREET_TO_SHOP, PY, mainStreetLayout, placeCityBlock } from '../src/scenes/blocks/mainStreet';
import type { Vec3Tuple } from '../src/core/types';

/** A scene stand-in that records placeProp calls. */
function recorder() {
  const calls: { id: string; pos: Vec3Tuple; opts: PlacePropOptions }[] = [];
  const scene = { placeProp: (id: string, pos: Vec3Tuple, opts: PlacePropOptions = {}) => (calls.push({ id, pos, opts }), { emits: [], sockets: new Map(), colliders: [] }) };
  return { scene: scene as unknown as BaseScene, calls };
}

describe('Main Street block (placeCityBlock)', () => {
  it("lays Okoye's storefront on 1_2's frame: its face on z 3.7, the shop's floor at the footway, no turn", () => {
    const { scene, calls } = recorder();
    placeCityBlock(scene, mainStreetLayout().filter((p) => p[0] === 'okoye_repair'), MAIN_STREET_TO_SHOP);
    expect(calls).toHaveLength(1);
    expect(calls[0].pos[0]).toBeCloseTo(0);
    expect(calls[0].pos[1]).toBeCloseTo(0);
    expect(calls[0].pos[2]).toBeCloseTo(3.7);
    expect(calls[0].opts.rotY).toBe(0);
  });

  it('skips pieces, keeps only rows inside `within`, drops colliders for a window view, and turns the block', () => {
    const { scene, calls } = recorder();
    const within = { minX: -16, maxX: 16, minZ: 3.6, maxZ: 26 };
    const n = placeCityBlock(scene, mainStreetLayout(), { ...MAIN_STREET_TO_SHOP, skip: ['okoye_repair'], within, collide: false });
    expect(n).toBe(calls.length);
    expect(n).toBeGreaterThan(10);
    for (const c of calls) {
      expect(c.id).not.toBe('model.city.okoye_repair');
      expect(c.pos[0]).toBeGreaterThanOrEqual(within.minX);
      expect(c.pos[2]).toBeLessThanOrEqual(within.maxZ);
      expect(c.opts.collide).toBe(false);
    }
    const turned = recorder();
    placeCityBlock(turned.scene, [['cone', 1, PY, 0, 10]], { rotY: 90, offset: [0, 0, 0] });
    // +90 deg about +Y takes +X to -Z (three.js), and adds to the piece's own yaw
    expect(turned.calls[0].pos[0]).toBeCloseTo(0);
    expect(turned.calls[0].pos[2]).toBeCloseTo(-1);
    expect(turned.calls[0].opts.rotY).toBe(100);
  });
});
