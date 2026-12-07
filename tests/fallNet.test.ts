import { describe, expect, it } from 'vitest';
import { FallNet, FALL_NET_BACK, FALL_NET_DROP } from '../src/player/fallNet';

/** Walk along +x on flat ground at y, in small steps, from x0 to x1. */
function walk(n: FallNet, x0: number, x1: number, y = 0.15, step = 0.04): void {
  for (let x = x0; x <= x1 + 1e-9; x += step) n.noteGround(x, y, 0);
}

describe('FallNet', () => {
  it('does not catch her before she has stood anywhere', () => {
    const n = new FallNet();
    expect(n.caught(-50)).toBe(false);
  });

  it('catches only past FALL_NET_DROP under the last ground', () => {
    const n = new FallNet();
    n.reset(0, 0.15, 0);
    expect(n.caught(0.15 - FALL_NET_DROP + 0.01)).toBe(false);
    expect(n.caught(0.15 - FALL_NET_DROP - 0.01)).toBe(true);
    expect(n.caught(-50)).toBe(true);
  });

  it('the net follows the ground she walks on, up and down stairs', () => {
    const n = new FallNet();
    n.reset(0, 0, 0);
    n.noteGround(0.1, 3, 0); // up a flight
    expect(n.caught(-0.9)).toBe(false); // 3.9 m under the landing
    expect(n.caught(-1.1)).toBe(true);
    n.noteGround(0.2, 6, 0);
    expect(n.caught(2.5)).toBe(false);
    expect(n.caught(1.9)).toBe(true);
    n.noteGround(0.3, -10, 0); // a scene that moved her down to a lower floor: that is ground too
    expect(n.caught(-12)).toBe(false);
  });

  it('puts her back FALL_NET_BACK or more behind the edge she walked off, on that ground', () => {
    const n = new FallNet();
    n.reset(0, 0.15, 0);
    walk(n, 0, 10);
    // she walked off the end at x 10: the target lies between BACK and 2 * BACK behind it
    const back = 10 - n.targetX;
    expect(back).toBeGreaterThanOrEqual(FALL_NET_BACK - 1e-6);
    expect(back).toBeLessThanOrEqual(2 * FALL_NET_BACK + 0.05);
    expect(n.targetY).toBeCloseTo(0.15);
    expect(n.targetZ).toBe(0);
  });

  it('just after a reset, the target is the reset spot', () => {
    const n = new FallNet();
    n.reset(5, 1, -2);
    n.noteGround(5.1, 1, -2);
    expect([n.targetX, n.targetY, n.targetZ]).toEqual([5, 1, -2]);
  });

  it('a reset clears the history (a teleport to another scene)', () => {
    const n = new FallNet();
    n.reset(0, 0, 0);
    walk(n, 0, 5, 0);
    n.reset(100, 20, 100);
    expect([n.targetX, n.targetY, n.targetZ]).toEqual([100, 20, 100]);
    expect(n.caught(17)).toBe(false);
    expect(n.caught(15.9)).toBe(true);
  });

  it('allocates nothing per call (plain number fields)', () => {
    const n = new FallNet();
    n.reset(0, 0, 0);
    const keys = Object.keys(n).sort();
    walk(n, 0, 3);
    expect(Object.keys(n).sort()).toEqual(keys);
    for (const k of keys) expect(['number', 'boolean']).toContain(typeof (n as unknown as Record<string, unknown>)[k]);
  });
});
