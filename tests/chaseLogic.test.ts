import { describe, expect, it } from 'vitest';
import {
  CHASE_DEFAULTS,
  CHASE_TUNING_UNITS,
  ChaseMind,
  ChasePath,
  chaseSpeed,
  chaseTuning,
  squeezeDepth,
  vaultPose,
  vaultSide,
  windowBreath,
  type ChaseRules,
} from '../src/chase/chaseLogic';
import { LUNGE_DONE, LUNGE_DOWN, LUNGE_START, LUNGE_STRIKE } from '../src/chase/lungeLogic';
import type { TraversalDef, Vec3Tuple } from '../src/data/schema';

const P = { x: 0, y: 0, z: 0 };

describe('ChasePath (Catmull-Rom through a scene path)', () => {
  const straight = new ChasePath([[0, 0, 0], [0, 0, -10]]);
  it('a straight path is as long as its points are apart and passes through them', () => {
    expect(straight.length).toBeCloseTo(10, 6);
    straight.pointAt(0, P);
    expect([P.x, P.z]).toEqual([0, 0]);
    straight.pointAt(4, P);
    expect(P.z).toBeCloseTo(-4, 6);
    straight.pointAt(99, P);
    expect(P.z).toBeCloseTo(-10, 6);
  });

  it('the curve passes through every point of a bent path, and its tangent follows the way', () => {
    const pts: Vec3Tuple[] = [[0, 0, 0], [0, 0, -6], [6, 0, -6], [6, 0, 0]];
    const path = new ChasePath(pts);
    expect(path.length).toBeGreaterThan(16);
    for (const pt of pts) {
      const s = path.project(pt[0], pt[2]);
      expect(path.lastOffset).toBeLessThan(1e-6);
      path.pointAt(s, P);
      expect(Math.hypot(P.x - pt[0], P.z - pt[2])).toBeLessThan(1e-6);
    }
    path.tangentAt(0.5, P);
    expect(P.z).toBeLessThan(-0.9); // first leg runs -Z
    path.tangentAt(path.length - 0.5, P);
    expect(P.z).toBeGreaterThan(0.9); // last leg runs +Z
  });

  it('projection searched near the last progress never jumps to the other leg of a U', () => {
    // a U: down -Z, across, back +Z, legs 2 m apart
    const path = new ChasePath([[0, 0, 0], [0, 0, -10], [2, 0, -10], [2, 0, 0]]);
    // standing between the legs at z -1, nearer the return leg (x 1.2): globally the return leg wins
    const global = path.project(1.2, -1);
    expect(global).toBeGreaterThan(15);
    // but a runner still on the first leg (last progress 0.5 m) stays on it
    const local = path.project(1.2, -1, 0.5, 6);
    expect(local).toBeLessThan(3);
  });
});

describe('chaseSpeed (the rubber band)', () => {
  it('base at the start gap, faster far behind (capped at max), slower close (never under min)', () => {
    expect(chaseSpeed(8, 2.4, 0.9, 4, 0.35, 8)).toBeCloseTo(2.4, 6);
    expect(chaseSpeed(12, 2.4, 0.9, 4, 0.35, 8)).toBeCloseTo(3.8, 6);
    expect(chaseSpeed(40, 2.4, 0.9, 4, 0.35, 8)).toBe(4);
    expect(chaseSpeed(5, 2.4, 0.9, 4, 0.35, 8)).toBeCloseTo(1.35, 6);
    expect(chaseSpeed(0, 2.4, 0.9, 4, 0.35, 8)).toBe(0.9);
  });
});

function rules(o: Partial<ChaseRules> = {}): ChaseRules {
  return { base: 2.4, min: 1.6, max: 4, catchDistance: 1.1, startGap: 8, losBuy: 2.5, scriptedAt: -1, length: 100, T: CHASE_DEFAULTS, ...o };
}
/** Run the mind `seconds` with her at a fixed speed along the path (sight clear unless `blocked`). */
function run(m: ChaseMind, R: ChaseRules, seconds: number, herSpeed: number, blocked = false, dt = 1 / 60): string[] {
  const changes: string[] = [];
  for (let t = 0; t < seconds && m.phase === 'running'; t += dt) {
    const c = m.step(dt, m.herS + herSpeed * dt, !blocked, R);
    if (c) changes.push(c);
    if (m.catchTest(Math.abs(m.gap), R)) changes.push('caught');
  }
  return changes;
}

describe('ChaseMind', () => {
  it('starts startGap behind her and catches a player who stands still (min > 0: it always closes)', () => {
    const m = new ChaseMind();
    const R = rules();
    m.start(20, R.startGap);
    expect(m.s).toBe(12);
    const ch = run(m, R, 30, 0);
    expect(ch).toContain('caught');
    expect(m.phase).toBe('caught');
  });

  it('a player running faster than its base keeps the gap; a walker is caught', () => {
    const R = rules({ length: 1000 });
    const a = new ChaseMind();
    a.start(10, R.startGap);
    run(a, R, 6, 3.4);
    expect(a.phase).toBe('running');
    expect(a.gap).toBeGreaterThan(R.startGap - 0.5);
    const b = new ChaseMind();
    b.start(10, R.startGap);
    run(b, R, 30, 1.25);
    expect(b.phase).toBe('caught');
  });

  it('far behind it runs up to max to close the gap (rubber band), never faster', () => {
    const R = rules({ length: 1000 });
    const m = new ChaseMind();
    m.start(40, 30);
    m.step(1 / 60, 40, true, R);
    expect(m.speed).toBeCloseTo(R.max, 3);
  });

  it('losing sight for chaseSightLose buys losBuy seconds of hesitation, then it searches on', () => {
    const R = rules({ length: 1000 });
    const m = new ChaseMind();
    m.start(30, R.startGap);
    const ch = run(m, R, 0.5, 0, true);
    expect(ch).toEqual(['lost']);
    expect(m.lost).toBe(true);
    const hes = m.speed;
    expect(hes).toBeLessThan(R.base * 0.25);
    // after the hesitation it moves on along the path at the search share
    run(m, R, R.losBuy, 0, true);
    m.step(1 / 60, m.herS, false, R);
    expect(m.speed).toBeGreaterThan(hes * 2);
    // sight back: regained
    const back = run(m, R, 0.1, 0, false);
    expect(back[0]).toBe('regained');
    expect(m.lost).toBe(false);
  });

  it('a blink of cover shorter than chaseSightLose is not lost', () => {
    const R = rules({ length: 1000 });
    const m = new ChaseMind();
    m.start(30, R.startGap);
    expect(run(m, R, CHASE_DEFAULTS.chaseSightLose * 0.6, 0, true)).toEqual([]);
  });

  it('the burst: lost at once, slowed, and no catch even within reach while it lasts', () => {
    const R = rules({ length: 1000 });
    const m = new ChaseMind();
    m.start(30, R.startGap);
    m.burn(3);
    const c = m.step(1 / 60, 30, true, R);
    expect(c).toBe('lost');
    expect(m.speed).toBeLessThan(R.base * 0.25);
    m.s = 29.5;
    expect(m.catchTest(0.5, R)).toBe(false);
    // the burst runs out with it beside her: caught
    const after = run(m, R, 3.1, 0);
    expect(m.burst).toBe(0);
    expect(after).toContain('caught');
  });

  it('past scriptedAt the catch is the scene\'s; without one, the path\'s end is an escape', () => {
    const m = new ChaseMind();
    const R = rules({ scriptedAt: 50 });
    m.start(45, R.startGap);
    const ch = run(m, R, 5, 3.4);
    expect(ch).toContain('scripted');
    expect(m.phase).toBe('scripted');
    const e = new ChaseMind();
    const R2 = rules({ length: 60 });
    e.start(50, R2.startGap);
    expect(run(e, R2, 5, 3.4)).toContain('escaped');
  });

  it('she doubles back past it: it turns and comes back along the path', () => {
    const R = rules({ length: 1000 });
    const m = new ChaseMind();
    m.start(30, R.startGap);
    m.step(1 / 60, 18, true, R);
    expect(m.gap).toBeLessThan(0);
    const s0 = m.s;
    m.step(1 / 60, 18, true, R);
    expect(m.s).toBeLessThan(s0);
  });
});

describe('ChaseMind: the near misses and the surge', () => {
  const lungeR = () => rules({ length: 1000, startGap: 2, base: 4.4, max: 4.6, T: { ...CHASE_DEFAULTS, chaseLungeRange: 4, chaseLungeMax: 2, chaseLungeCooldown: 3 } });

  it('close behind her running from it, it springs past her, comes down and lies; never a catch while it is down', () => {
    const R = lungeR();
    const m = new ChaseMind();
    m.start(30, 3.9);
    const phases = new Set<string>();
    let her = 30;
    let caught = false;
    let struck = false;
    let downAt = -1;
    // she runs at 3.8 m/s; it springs, lands past her shoulder (no solids: the wet road) and skids
    for (let t = 0; t < 6; t += 1 / 60) {
      her += 3.8 / 60;
      m.step(1 / 60, her, true, R);
      phases.add(m.body.phase);
      if (m.lungeEvents & LUNGE_STRIKE) struck = true;
      if (m.lungeEvents & LUNGE_DOWN) downAt = t;
      if (m.body.active && m.catchTest(Math.abs(m.gap), R)) caught = true;
    }
    expect(struck).toBe(true);
    expect([...phases]).toEqual(expect.arrayContaining(['gather', 'air', 'slide', 'down', 'rise']));
    expect(downAt).toBeGreaterThan(0);
    expect(caught).toBe(false);
    expect(m.lunges).toBe(1);
    // it threw itself to her side: off the line
    expect(m.body.side * m.w).toBeGreaterThanOrEqual(0);
  });

  it('it never springs at her standing still (it walks up and takes her)', () => {
    const R = lungeR();
    const m = new ChaseMind();
    m.start(30, 3.9);
    for (let t = 0; t < 1; t += 1 / 60) {
      m.step(1 / 60, 30, true, R);
      expect(m.body.active).toBe(false);
    }
  });

  it('out of a lunge its speed builds from a standstill (no instant rubber band)', () => {
    const R = lungeR();
    const m = new ChaseMind();
    m.start(30, 3.9);
    let her = 30;
    let done = -1;
    for (let t = 0; t < 8 && done < 0; t += 1 / 60) {
      her += 3.8 / 60;
      m.step(1 / 60, her, true, R);
      if (m.lungeEvents & LUNGE_DONE) done = t;
    }
    expect(done).toBeGreaterThan(0);
    m.step(1 / 60, her, true, R);
    expect(m.speed).toBeLessThan(1);
  });

  it('at most chaseLungeMax a run, chaseLungeCooldown apart from getting up; a lost sight calls none', () => {
    const R = lungeR();
    const m = new ChaseMind();
    m.start(30, 3.9);
    let lunges = 0;
    let her = 30;
    let upAt = -10;
    let minApart = Infinity;
    for (let t = 0; t < 30; t += 1 / 60) {
      // she runs at 3.8 m/s and never pulls more than 3.6 m ahead of it, so it is always in range
      her = Math.min(her + 3.8 / 60, m.s + 3.6);
      m.step(1 / 60, her, true, R);
      if (m.lungeEvents & LUNGE_START) {
        lunges++;
        minApart = Math.min(minApart, t - upAt);
      }
      if (m.lungeEvents & LUNGE_DONE) upAt = t;
    }
    expect(lunges).toBe(2);
    expect(minApart).toBeGreaterThanOrEqual(3 - 1e-6);
    const b = new ChaseMind();
    b.start(30, 3.9);
    for (let t = 0; t < 0.4; t += 1 / 60) b.step(1 / 60, 30 + t * 4, false, R);
    expect(b.lost).toBe(true);
    const before = b.lunges;
    let started = 0;
    for (let t = 0; t < 1.5; t += 1 / 60) {
      b.step(1 / 60, b.s + 3, false, R);
      if (b.lungeEvents & LUNGE_START) started++;
    }
    expect(started).toBe(0);
    expect(b.lunges).toBe(before);
  });

  it('the surge: out of the dark at max while far behind her, then the rubber band', () => {
    const R = rules({ length: 1000, base: 2.4, startGap: 11, T: { ...CHASE_DEFAULTS, chaseLungeRange: 0 } });
    const m = new ChaseMind();
    m.start(20, 9, 2);
    m.step(1 / 60, 20, true, R);
    expect(m.speed).toBeCloseTo(R.max, 6);
    const n = new ChaseMind();
    n.start(20, 9);
    n.step(1 / 60, 20, true, R);
    expect(n.speed).toBeLessThan(R.max - 0.5);
    // within chaseSurgeGap it is the rubber band again
    m.s = 20 - CHASE_DEFAULTS.chaseSurgeGap + 0.5;
    m.step(1 / 60, 20, true, R);
    expect(m.speed).toBeLessThan(R.max);
  });
});

describe('traversal', () => {
  const wall: TraversalDef = { kind: 'vault', pos: [0, 0, 0], yaw: 0, width: 2, depth: 0.4, height: 0.75 };
  it('a vault starts within reach of a face, inside its width, facing across', () => {
    // standing south of it (z +0.8: the +axis side), facing north (-Z)
    expect(vaultSide(wall, 0, 0.8, 0, -1, 0.9, 55)).toBe(1);
    // facing away: no
    expect(vaultSide(wall, 0, 0.8, 0, 1, 0.9, 55)).toBe(0);
    // too far, or off its end
    expect(vaultSide(wall, 0, 1.4, 0, -1, 0.9, 55)).toBe(0);
    expect(vaultSide(wall, 1.2, 0.8, 0, -1, 0.9, 55)).toBe(0);
    // from the other side
    expect(vaultSide(wall, 0, -0.7, 0, 1, 0.9, 55)).toBe(-1);
    // a rotated obstacle (yaw 90: crossing along X)
    expect(vaultSide({ ...wall, yaw: 90 }, -0.7, 0, 1, 0, 0.9, 55)).toBe(-1);
  });

  it('the hop crests over the top and lands level, the eye tucking and coming back', () => {
    const o = { along: 0, lift: 0, tuck: 0, roll: 0 };
    vaultPose(0, 0.75, 0.12, 0.45, o);
    expect(o.along).toBe(0);
    expect(o.lift).toBeCloseTo(0, 6);
    vaultPose(0.5, 0.75, 0.12, 0.45, o);
    expect(o.along).toBeCloseTo(0.5, 6);
    expect(o.lift).toBeGreaterThan(0.75);
    expect(o.tuck).toBeCloseTo(-0.45, 6);
    vaultPose(1, 0.75, 0.12, 0.45, o);
    expect(o.along).toBe(1);
    expect(o.lift).toBe(0);
    expect(Math.abs(o.tuck)).toBeLessThan(1e-9);
  });

  it('a squeeze eases in and out at its ends and is full inside', () => {
    const gap: TraversalDef = { kind: 'squeeze', pos: [0, 0, 0], yaw: 0, width: 0.7, depth: 2 };
    expect(squeezeDepth(gap, 0, 0, 0.35)).toBe(1);
    expect(squeezeDepth(gap, 0, 1.5, 0.35)).toBe(0);
    const edge = squeezeDepth(gap, 0, 1, 0.35);
    expect(edge).toBeGreaterThan(0.3);
    expect(edge).toBeLessThan(0.7);
    expect(squeezeDepth(gap, 1, 0, 0.35)).toBe(0);
  });
});

describe('windowBreath (the suits in the windows breathing as it passes)', () => {
  it('rests at the floor far away, rises and breathes near the eater; calm drops the breath', () => {
    const T = CHASE_DEFAULTS;
    expect(windowBreath(30, 0, 0, T)).toBeCloseTo(T.chaseBreathFloor, 6);
    let lo = Infinity;
    let hi = 0;
    for (let t = 0; t < T.chaseBreathPeriod; t += 0.05) {
      const g = windowBreath(2, t, 0, T);
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    expect(hi).toBeGreaterThan(1.2);
    expect(lo).toBeLessThan(0.8);
    expect(windowBreath(2, 0.7, 0, T, true)).toBeCloseTo(1, 6);
  });
});

describe('chase tuning', () => {
  it('data rows win over the defaults; every key has a unit', () => {
    const T = chaseTuning({ chaseRubber: 0.5, vaultTime: { value: 0.9 } });
    expect(T.chaseRubber).toBe(0.5);
    expect(T.vaultTime).toBe(0.9);
    expect(T.chaseHesitate).toBe(CHASE_DEFAULTS.chaseHesitate);
    expect(Object.keys(CHASE_TUNING_UNITS).sort()).toEqual(Object.keys(CHASE_DEFAULTS).sort());
  });
});
