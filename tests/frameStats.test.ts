import { describe, expect, it } from 'vitest';
import { FrameStats, HITCH_MS } from '../src/core/frameStats';

describe('FrameStats (worst visible frame since the fade-in)', () => {
  it('an interval counts only when the image frozen during it (frame K-2) and frame K-1 were live', () => {
    const f = new FrameStats();
    f.reset('1_1b');
    f.sample(1.2, false); // the load's warm-up, on black
    f.sample(0.016, true); // the first fade-in frame is drawn
    f.sample(0.98, true); // that frame's own work: the black frame stayed on screen meanwhile
    expect(f.frames).toBe(0);
    expect(f.worstMs).toBe(0);
    for (let i = 0; i < 10; i++) f.sample(1 / 60, true);
    f.sample(0.08, true); // a hitch in view
    f.sample(1 / 60, true);
    expect(f.frames).toBe(12);
    expect(f.worstMs).toBeCloseTo(80);
    expect(f.worstAt).toBeCloseTo(10 / 60 + 0.08);
    expect(f.hitches).toBe(1);
  });

  it('a pause, a fade to black or a hidden tab breaks the chain: the interval back is not a hitch', () => {
    const f = new FrameStats();
    f.reset('p1');
    for (let i = 0; i < 3; i++) f.sample(1 / 60, true);
    f.sample(1 / 60, false); // the pause card
    f.sample(4, true); // back after 4 s away
    f.sample(0.2, true); // the first resumed frame's work froze the pause card, not the game
    expect(f.worstMs).toBeLessThan(HITCH_MS);
    // a hidden tab: Game calls interrupt() on visibilitychange; the long gap never counts
    for (let i = 0; i < 3; i++) f.sample(1 / 60, true);
    f.interrupt();
    f.sample(30, true);
    f.sample(1 / 60, true);
    expect(f.worstMs).toBeLessThan(HITCH_MS);
    expect(f.hitches).toBe(0);
  });

  it('reset() starts a new scene from zero', () => {
    const f = new FrameStats();
    f.reset('a');
    for (let i = 0; i < 3; i++) f.sample(0.016, true);
    f.sample(0.2, true);
    expect(f.hitches).toBe(1);
    f.reset('b');
    expect(f).toMatchObject({ sceneId: 'b', worstMs: 0, frames: 0, hitches: 0, seconds: 0 });
    f.sample(0.2, true);
    f.sample(0.2, true); // still no two live frames before it in this scene
    expect(f.frames).toBe(0);
  });
});
