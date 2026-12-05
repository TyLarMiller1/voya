import { describe, expect, it } from 'vitest';
import { softLimit, wrapAngle } from '../src/player/PlayerController';

describe('PlayerController.lookLimit helpers (P.1: the view through the closet crack)', () => {
  it('wrapAngle keeps an angle in (-PI, PI]', () => {
    expect(wrapAngle(0.5)).toBeCloseTo(0.5);
    expect(wrapAngle(Math.PI * 2 + 0.25)).toBeCloseTo(0.25);
    expect(wrapAngle(-Math.PI * 2 - 0.25)).toBeCloseTo(-0.25);
    expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI * 0.5);
  });

  it('softLimit clamps to the cone and passes moves inside it untouched', () => {
    expect(softLimit(0.2, -0.5, 0.5, 0.1, -0.05)).toBeCloseTo(0.2);
    expect(softLimit(0.9, -0.5, 0.5, 0.1)).toBe(0.5);
    expect(softLimit(-0.9, -0.5, 0.5, 0.1)).toBe(-0.5);
  });

  it('a move into the soft band slows down (never past the edge), a move back out is free', () => {
    // from 0.42 toward the edge by 0.05 (v -= delta: delta -0.05)
    const into = softLimit(0.47, -0.5, 0.5, 0.1, -0.05);
    expect(into).toBeGreaterThan(0.42);
    expect(into).toBeLessThan(0.47);
    // the same move away from the edge is not damped
    expect(softLimit(0.43, -0.5, 0.5, 0.1, 0.05)).toBeCloseTo(0.43);
    // the low edge, mirrored
    const low = softLimit(-0.47, -0.5, 0.5, 0.1, 0.05);
    expect(low).toBeLessThan(-0.42);
    expect(low).toBeGreaterThan(-0.47);
  });
});
