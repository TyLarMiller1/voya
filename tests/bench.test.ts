import { describe, expect, it } from 'vitest';
import { benchStats } from '../src/core/Bench';

describe('?bench frame statistics', () => {
  it('average fps, the 1 % low at the 99th-percentile frame, the worst frame and hitches over 50 ms', () => {
    const buf = new Float32Array(200);
    buf.fill(1000 / 60);
    buf[10] = 40; // a slow frame, not a hitch
    buf[20] = 80; // a hitch
    buf[30] = 120; // the worst, a hitch
    const s = benchStats(buf, 200);
    expect(s.hitches).toBe(2);
    expect(s.worstMs).toBe(120);
    // 99th percentile of 200 frames: index 198 of the sorted list = the 80 ms frame
    expect(s.lowFps).toBe(12.5);
    expect(s.avgFps).toBe(Math.round(10000 / ((197 * (1000 / 60) + 240) / 200)) / 10);
  });

  it('only the first n samples count; none is all zeros', () => {
    const buf = new Float32Array([10, 10, 999]);
    expect(benchStats(buf, 2)).toEqual({ avgFps: 100, lowFps: 100, worstMs: 10, hitches: 0 });
    expect(benchStats(buf, 0)).toEqual({ avgFps: 0, lowFps: 0, worstMs: 0, hitches: 0 });
  });
});
