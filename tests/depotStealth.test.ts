/**
 * 2.6 played by numbers (tests/depotSim.ts): how often each kind of player is caught, that a careful
 * one never has to be, that no gate can be walked round, and that hiding among the suits holds
 * under a torch. DEPOT_REPORT=1 prints the counts.
 */
import { describe, expect, it } from 'vitest';
import { DepotSim, depotWorld, type Leg, type Pace, type Run } from './depotSim';
import { STEALTH_DEFAULTS, HideState, PatrolWalker, WatcherMind, closeUpFov, fillRate, hideAt, inArch, type Sighting } from '../src/stealth/stealthLogic';
import { readGameData } from '../vite.config';

const data = readGameData();
const world = depotWorld(data);
const PHASES = 16;
const G = (s: DepotSim, id: string) => s.guard(id);
const near = (yaw: number, want: number) => Math.abs(yaw - want) < 20;

/** The way anybody would go; tried again by the other aisle after a catch. */
const plain = (pace: Pace): Leg[] => [
  { to: [13.2, -2.15], pace },
  { to: [17.2, -2.15], pace, damp: true, save: 'hall_s' },
  { to: [17.15, -5.5], pace, damp: false },
  { to: [20.05, -9.75], alt: [21.5, -2.15], pace },
  { to: [25.85, -9.75], alt: [23.4, -3.2], pace },
  { to: [25.85, -5.4], alt: [23.4, -3.2], pace },
  { to: [28.4, -2.15], pace, damp: true },
  { to: [28.65, -21], pace, damp: false },
  { to: [31.3, -21.4], pace, save: 'office' },
  { to: [34.5, -23.6], pace },
  { to: [34.5, -23.6], pace, wait: 14 },
  { to: [35, -6.4], pace },
];

/** Waits, listens, uses the nooks, passes when it is clear. */
const careful: Leg[] = [
  { to: [12.8, -6.5], until: (s) => G(s, 'guard_south').x > 12.5 && near(G(s, 'guard_south').yaw, 90) },
  { to: [12.8, -6.5], pace: 'crouch', until: (s) => G(s, 'guard_south').x > 18.5 && G(s, 'guard_south').x < 23 && near(G(s, 'guard_south').yaw, 90) },
  { to: [13.4, -3.2] },
  { to: [17.2, -2.3], damp: true, save: 'hall_s' },
  { to: [17.15, -6.5], damp: false },
  { to: [17.15, -9.0], until: (s) => G(s, 'guard_rows').z < -14 && G(s, 'guard_rows').x < 22 },
  { to: [22.95, -9.0] },
  { to: [24.4, -6.5] },
  {
    to: [24.4, -6.5], pace: 'crouch',
    until: (s) => G(s, 'guard_south').x < 20 && near(G(s, 'guard_south').yaw, -90) && !(G(s, 'guard_rows').x > 24 && G(s, 'guard_rows').z > -17) && G(s, 'guard_north').z < -12,
  },
  { to: [25.85, -4.6] },
  { to: [28.6, -2.2], damp: true },
  { to: [32.6, -8.5], damp: false },
  { to: [33.8, -15.6], pace: 'crouch' },
  { to: [30.8, -17.0], pace: 'crouch', until: (s) => near(G(s, 'guard_north').yaw, 0) && G(s, 'guard_north').z > -14 },
  { to: [31.3, -21.4], save: 'office' },
  { to: [34.5, -23.6] },
  { to: [34.5, -23.6], wait: 14 },
  { to: [31.0, -21.45], pace: 'crouch' },
  { to: [30.9, -17.0], until: (s) => near(G(s, 'guard_north').yaw, 0) && G(s, 'guard_north').z > -17 && G(s, 'guard_north').z < -9 },
  { to: [33.9, -15.8] },
  { to: [35, -6.4] },
];

/** The same player at PHASES different moments of the guards' beats. */
function many(name: string, legs: Leg[], attention?: number): { runs: Run[]; mean: number; max: number } {
  const runs: Run[] = [];
  for (let k = 0; k < PHASES; k++) {
    const s = new DepotSim(data, world);
    runs.push(s.play(legs, { firstWait: k * 2.7, attention, retryWait: (n) => ((n * 7 + k * 3) % 11) * 0.9 + 0.6, max: 20 }));
  }
  const n = runs.map((r) => r.caught.length);
  const mean = n.reduce((a, b) => a + b, 0) / PHASES;
  if (process.env.DEPOT_REPORT) process.stderr.write(`${name}: caught ${n.join(' ')} mean ${mean.toFixed(2)}, ${(runs.reduce((a, r) => a + r.seconds, 0) / PHASES).toFixed(0)} s, ${(runs.reduce((a, r) => a + r.suspicions, 0) / PHASES).toFixed(1)} scares short of it\n`);
  return { runs, mean, max: Math.max(...n) };
}

describe("2.6's watch, played", { timeout: 120000 }, () => {
  it('a careful player is never caught, whatever the guards are doing when they start', () => {
    const { runs } = many('careful', careful);
    expect(runs.map((r) => r.caught.join())).toEqual(runs.map(() => ''));
    expect(runs.every((r) => r.finished)).toBe(true);
  });

  it('a first-time player is caught one to three times; a careless one a little more; a runner pays, and still gets through', () => {
    const first = many('first time', plain('walk'), 0.6);
    const sloppy = many('sloppy', plain('walk'), 0.2);
    const runner = many('runner', plain('run'), 0.2);
    expect(first.mean).toBeGreaterThan(0.8);
    expect(first.mean).toBeLessThan(3.2);
    expect(first.max).toBeLessThanOrEqual(5);
    expect(sloppy.mean).toBeGreaterThanOrEqual(first.mean);
    expect(sloppy.mean).toBeLessThan(5);
    expect(runner.mean).toBeGreaterThan(sloppy.mean);
    expect(runner.max).toBeLessThanOrEqual(12);
    for (const r of [...first.runs, ...sloppy.runs, ...runner.runs]) expect(r.finished).toBe(true);
  });

  it('a gate crossed with the dampener off is the alarm; with it on, nothing; its charge is two gates and little more', () => {
    for (const [x, z, id] of [[15.7, -2.15, 'scan_a'], [15.7, -23.95, 'scan_d'], [27.3, -2.15, 'scan_c'], [27.3, -23.95, 'scan_b']] as const) {
      const s = new DepotSim(data, world);
      for (const g of ['guard_south', 'guard_north', 'guard_rows']) s.st.hold(g, { at: [-1, 0, -25], yaw: 180 });
      // from behind it, where its eye does not see her
      s.pos.set(x + 0.9, 0, z);
      s.frame(null, 'walk');
      expect(s.caughtBy, id).toBe('');
      for (let i = 0; i < 40 && !s.caughtBy; i++) s.frame([x - 1.2, z], 'walk');
      expect(s.caughtBy, id).toBe(id);
      const d = new DepotSim(data, world);
      for (const g of ['guard_south', 'guard_north', 'guard_rows']) d.st.hold(g, { at: [-1, 0, -25], yaw: 180 });
      d.pos.set(x - 4, 0, z);
      d.st.setDampener(true);
      for (let i = 0; i < 160; i++) d.frame([x + 1.2, z], 'walk');
      expect(d.caughtBy, id).toBe('');
      expect(d.st.dampenerLevel, id).toBeLessThan(0.6);
    }
  });

  it('crouched and still among the suits a torch goes over her; standing there, or moving, it does not', () => {
    const at = data.scenes.scenes['2_6'].marks!.hide_h.pos;
    const run = (crouch: boolean, move: boolean) => {
      const s = new DepotSim(data, world);
      for (const g of ['guard_south', 'guard_rows']) s.st.hold(g, { at: [-1, 0, -25], yaw: 180 });
      s.pos.set(at[0], 0, at[2]);
      let top = 0;
      let lit = 0;
      for (let i = 0; i < 30 * 26 && !s.caughtBy; i++) {
        const w = s.st.watcher('guard_north')!;
        s.frame(move ? [at[0] + (i % 60 < 30 ? 0.45 : -0.45), at[2]] : null, crouch ? 'crouch' : 'walk');
        top = Math.max(top, w.meter);
        if (w.walker!.looking) lit++;
      }
      return { top, lit, caught: s.caughtBy };
    };
    const hid = run(true, false);
    expect(hid.lit).toBeGreaterThan(60); // it did stop and look
    expect(hid.top).toBe(0);
    expect(run(false, false).caught).toBe('guard_north');
    expect(run(true, true).top).toBeGreaterThan(0.25);
  });

  it('a guard that saw something comes to look, never through a rack, and goes back to its beat', () => {
    const s = new DepotSim(data, world);
    for (const g of ['guard_north', 'guard_rows']) s.st.hold(g, { at: [-1, 0, -25], yaw: 180 });
    const w = s.st.watcher('guard_south')!;
    s.pos.set(20.05, 0, -3.8);
    for (let i = 0; i < 300 && w.state === 'unaware'; i++) s.frame(null, 'walk');
    expect(w.state).toBe('suspicious');
    const from = w.pos.x;
    // she slips away behind the racks
    let far = 0;
    for (let i = 0; i < 30 * 12; i++) {
      s.frame([21.6, -9.75], 'walk');
      far = Math.max(far, w.pos.x - from);
      const p = w.pos.clone();
      expect(world.resolveCircle(p, 0.3, 0, 1.7, 0.35), `${p.x.toFixed(2)},${p.z.toFixed(2)}`).toBe(false);
      if (s.caughtBy) break;
    }
    expect(s.caughtBy).toBe('');
    expect(far).toBeGreaterThan(1);
    for (let i = 0; i < 30 * 12; i++) s.frame(null, 'crouch');
    expect(w.state).toBe('unaware');
    expect(Math.hypot(w.pos.x - w.walker!.x, w.pos.z - w.walker!.z)).toBeLessThan(0.05);
  });
});

describe('the rules it adds (stealthLogic.ts)', () => {
  const T = STEALTH_DEFAULTS;
  it('hiding: only crouched, in the spot, and still for a moment', () => {
    const spots = [{ id: 'a', x: 2, z: -3, hx: 0.5, hz: 0.5 }];
    expect(hideAt(2.4, -3.4, spots)).toBe(0);
    expect(hideAt(2.6, -3, spots)).toBe(-1);
    const h = new HideState();
    h.step(0, true, false, 0.2, T);
    expect([h.tucked, h.hidden]).toEqual([true, false]);
    h.step(0, true, false, 0.2, T);
    expect(h.hidden).toBe(true);
    h.step(0, true, true, 0.02, T);
    expect(h.hidden).toBe(false);
    h.step(0, false, false, 1, T);
    expect(h.tucked).toBe(false);
    expect(h.spot).toBe(-1);
  });
  it('an arch is its posts and its depth; off at depth 0', () => {
    expect(inArch(10, -2, -90, 10.2, -3.2, 0.3)).toBe(true);
    expect(inArch(10, -2, -90, 10.4, -2, 0.3)).toBe(false);
    expect(inArch(10, -2, -90, 10, -3.6, 0.3)).toBe(false);
    expect(inArch(10, -2, -90, 10, -2, 0)).toBe(false);
  });
  it('a stop on a beat: it stands its seconds turned to look, then walks on', () => {
    const w = new PatrolWalker([[0, 0, 0], [4, 0, 0]], 1, 0, 0, [undefined, { yaw: 180, seconds: 2 }]);
    for (let i = 0; i < 41; i++) w.step(0.1);
    expect(w.looking?.seconds).toBe(2);
    expect(w.yaw).toBe(180);
    for (let i = 0; i < 25; i++) w.step(0.1);
    expect(w.looking).toBeNull();
    expect(w.yaw).toBeCloseTo(-90);
    w.reset();
    expect([w.x, w.yaw]).toEqual([0, 90]);
  });
  it('crouched stillness is its own share; an alarm is final; a close-up narrows with distance inside its bounds', () => {
    const s: Sighting = { d: 5, off: 0, half: 35, range: 8, lit: 0, crouched: true, running: false, moving: true };
    const creeping = fillRate(s, T);
    expect(fillRate({ ...s, moving: false }, { ...T, stealthCrouchStill: 0.5 })).toBeCloseTo(creeping * 0.5);
    const m = new WatcherMind();
    expect(m.alarm()).toBe('alerted');
    expect(m.alarm()).toBe('');
    expect(closeUpFov(8, 1, 14, 46)).toBe(14);
    expect(closeUpFov(0.5, 1, 14, 46)).toBe(46);
    expect(closeUpFov(3, 1, 14, 46)).toBeCloseTo(18.92, 1);
  });
});
