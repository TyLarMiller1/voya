import { describe, expect, it } from 'vitest';
import {
  BODY_RADIUS,
  G,
  LUNGE_DEFAULTS,
  LUNGE_DONE,
  LUNGE_DOWN,
  LUNGE_LEAP,
  LUNGE_RISE,
  LUNGE_SLAM,
  LUNGE_STRIKE,
  LungeBody,
  SLAM_FLOOR_MAX,
  leapSpeed,
  lungeBlocked,
  lungeBlocks,
  wrapPi,
  type LungeWorld,
} from '../src/chase/lungeLogic';

const T = LUNGE_DEFAULTS;
/** A wall along the path at w = wallW (to her left): a body stops BODY_RADIUS short of it. */
function wallAt(wallW: number): LungeWorld {
  const face = wallW - BODY_RADIUS;
  return {
    sweep(_s0, w0, _s1, w1) {
      if (w1 <= face || w1 <= w0) return -1;
      return w0 >= face ? 0 : (face - w0) / (w1 - w0);
    },
  };
}

/** Run a lunge from 3 m behind her (she runs at 4 m/s on the line) until it is done; collect events. */
function run(world: LungeWorld | null, cause: 'slam' | 'skid' | 'tear', side = 1) {
  const b = new LungeBody();
  let her = 3;
  b.start(0, 0, 4, { cause, side, wide: T.chaseLungeWide });
  const ev: number[] = [];
  let maxW = -Infinity;
  let minW = Infinity;
  let maxY = 0;
  let t = 0;
  for (; t < 8 && b.active; t += 1 / 60) {
    her += 4 / 60;
    b.step(1 / 60, her, 0, 4, T, world);
    if (b.events) ev.push(b.events);
    maxW = Math.max(maxW, b.w);
    minW = Math.min(minW, b.w);
    maxY = Math.max(maxY, b.y);
  }
  return { b, ev, maxW, minW, maxY, t, her };
}
const has = (ev: number[], bit: number) => ev.some((e) => e & bit);

describe('LungeBody: the lunge as a body', () => {
  it("a crash aimed ahead (the aim's past) meets a solid across her line ahead of her, never passing through it", () => {
    // a face across the path 6 m on from where she starts (a car or a barrier on her line ahead)
    const faceS = 3 + 6 - BODY_RADIUS;
    const ahead: LungeWorld = {
      sweep(s0, _w0, s1) {
        if (s1 <= faceS || s1 <= s0) return -1;
        return s0 >= faceS ? 0 : (faceS - s0) / (s1 - s0);
      },
    };
    const b = new LungeBody();
    let her = 3;
    b.start(0, 0, 4, { cause: 'slam', side: 1, wide: 0.8, past: 3.5 });
    let slammedAhead = -1;
    let maxS = -Infinity;
    for (let t = 0; t < 8 && b.active; t += 1 / 60) {
      her += 4 / 60;
      b.step(1 / 60, her, 0, 4, T, ahead);
      maxS = Math.max(maxS, b.s);
      if (b.events & LUNGE_SLAM && slammedAhead < 0) slammedAhead = b.s - her;
    }
    expect(b.slammed).toBe(true);
    expect(maxS).toBeLessThanOrEqual(faceS + 1e-6);
    // it hits ahead of her (in her view), not beside her
    expect(slammedAhead).toBeGreaterThan(1.5);
  });
  it('a leap is a ballistic arc: it rises ~g A^2/8 and lands past her shoulder', () => {
    const r = run(null, 'skid');
    const A = T.chaseLungeAir;
    expect(r.maxY).toBeGreaterThan((G * A * A) / 8 - 0.05);
    expect(r.maxY).toBeLessThan((G * A * A) / 8 + 0.05);
    expect(has(r.ev, LUNGE_LEAP)).toBe(true);
    expect(has(r.ev, LUNGE_STRIKE)).toBe(true);
    expect(has(r.ev, LUNGE_SLAM)).toBe(false);
    expect(has(r.ev, LUNGE_DOWN)).toBe(true);
    expect(has(r.ev, LUNGE_RISE)).toBe(true);
    expect(has(r.ev, LUNGE_DONE)).toBe(true);
    // thrown to her side, off her line
    expect(r.maxW).toBeGreaterThan(0.4);
  });

  it('a skid slides on, slowing by the grip, and is turned broadside', () => {
    const b = new LungeBody();
    b.start(0, 0, 4, { cause: 'skid', side: 1, wide: 1 });
    let landed = -1;
    let vLand = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
      b.step(1 / 60, 3 + t * 4, 0, 4, T, null);
      if (b.events & LUNGE_STRIKE) {
        landed = t;
        vLand = Math.hypot(b.vs, b.vw);
      }
      if (landed >= 0 && b.phase === 'slide' && t - landed > 0.3) {
        const v = Math.hypot(b.vs, b.vw);
        // the road takes grip x g a second off it (within a frame's worth)
        expect(v).toBeLessThan(vLand - T.chaseLungeGrip * G * 0.25);
        expect(b.spin).toBeGreaterThan(0.5);
        break;
      }
    }
    expect(landed).toBeGreaterThan(T.chaseLungeGather);
  });

  it('a solid beside her: it slams into it, never through it, rebounds and drops at its foot', () => {
    const r = run(wallAt(1.2), 'slam', 1);
    expect(has(r.ev, LUNGE_SLAM)).toBe(true);
    expect(r.maxW).toBeLessThanOrEqual(1.2 - BODY_RADIUS + 1e-9);
    expect(r.b.slammed).toBe(true);
    expect(r.b.impact).toBeGreaterThan(2);
    expect(has(r.ev, LUNGE_DONE)).toBe(true);
  });

  it('a harder slam floors it longer (by impact), within SLAM_FLOOR_MAX times chaseLungeDown', () => {
    const b = new LungeBody();
    b.slammed = true;
    b.impact = 1;
    const soft = b.downFor(T);
    b.impact = 20;
    const hard = b.downFor(T);
    expect(soft).toBeLessThan(hard);
    expect(hard).toBeCloseTo(T.chaseLungeDown * SLAM_FLOOR_MAX, 6);
    b.slammed = false;
    expect(b.downFor(T)).toBe(T.chaseLungeDown);
  });

  it('it overshoots her: it comes down ahead of her, and she is past it by the time it is up', () => {
    const b = new LungeBody();
    let her = 3;
    b.start(0, 0, 4, { cause: 'tear', side: -1, wide: T.chaseLungeWide });
    let landedAhead = false;
    let herAheadAtRise = false;
    let minW = 0;
    for (let t = 0; t < 8 && b.active; t += 1 / 60) {
      her += 4 / 60;
      b.step(1 / 60, her, 0, 4, T, null);
      if (b.events & LUNGE_STRIKE) landedAhead = b.s > her;
      if (b.events & LUNGE_RISE) herAheadAtRise = her > b.s;
      minW = Math.min(minW, b.w);
    }
    expect(landedAhead).toBe(true);
    expect(herAheadAtRise).toBe(true);
    expect(minW).toBeLessThan(-0.4);
  });

  it('leapSpeed, wrapPi, lungeBlocks', () => {
    expect(leapSpeed(3, 4, T)).toBeCloseTo((3 + 4 * T.chaseLungeAir + T.chaseLungePast) / T.chaseLungeAir, 9);
    expect(Math.abs(wrapPi(3 * Math.PI))).toBeCloseTo(Math.PI, 9);
    expect(wrapPi(2 * Math.PI + 0.5)).toBeCloseTo(0.5, 9);
    expect(wrapPi(-0.5)).toBeCloseTo(-0.5, 9);
    const blocks = lungeBlocks([0, 0, 1.2, 0], [0, 10, 20, 30]);
    expect(blocks).toEqual([18, 23]);
    expect(lungeBlocked(blocks, 19)).toBe(true);
    expect(lungeBlocked(blocks, 25)).toBe(false);
    expect(lungeBlocked(undefined, 19)).toBe(false);
  });
});
