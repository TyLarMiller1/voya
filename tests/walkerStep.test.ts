import { describe, expect, it } from 'vitest';
import { sideStepOffset } from '../src/scenes/blocks/walkerStep';

const NEAR = 0.9;

describe('1.1b walker side-step (sideStepOffset)', () => {
  it('eases toward its lane at most maxStep a frame and lands on it exactly', () => {
    // Leah far ahead: nothing in the way
    expect(sideStepOffset(0, 1, 0.1, 10, 0, NEAR)).toBeCloseTo(0.1);
    expect(sideStepOffset(0.95, 1, 0.1, 10, 0, NEAR)).toBe(1);
    expect(sideStepOffset(0, -1, 0.1, 10, 0, NEAR)).toBeCloseTo(-0.1);
    expect(sideStepOffset(0.4, 0.4, 0.1, 0, 0.4, NEAR)).toBe(0.4);
  });
  it('never steps sideways into her: a move ending nearer than `near`, and nearer than now, waits', () => {
    // she stands just beside its line at the side it wants to go to
    expect(sideStepOffset(0, 1, 0.1, 0.2, 0.8, NEAR)).toBe(0);
  });
  it('a move away from her, or one that ends no nearer than she is now, goes ahead even inside `near`', () => {
    // she is right beside it on the side it leaves: moving away from her is fine
    expect(sideStepOffset(0, -1, 0.1, 0.1, 0.3, NEAR)).toBeCloseTo(-0.1);
    // she is right ahead on its new lane but farther than `near`: the step goes
    expect(sideStepOffset(0, 1, 0.1, 2, 1, NEAR)).toBeCloseTo(0.1);
  });
});
