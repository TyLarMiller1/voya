import { describe, expect, it } from 'vitest';
import { DoorHold, DoorLocks, KNOCK_MAX, KNOCK_WAIT, KnockEcho, NightWatch, dipDark, powerDip, printTrail, DIP_SECONDS } from '../src/scenes/apartmentNight/watchLogic';
import type { HauntZone, WatchHost, WatchView } from '../src/scenes/apartmentNight/watchLogic';
import { EARLY_HAUNTS, planNight } from '../src/scenes/apartmentNight/nightHaunts';
import scenes from '../src/data/scenes.json';
import haunts from '../src/data/haunts.json';

const T = scenes.scenes['1_7'].tuning as unknown as Record<string, { value: number }>;
const n = (k: string) => T[k].value;
const doorTune = { worseAfter: n('watchWorseAfter'), chainAfter: n('watchChainAfter'), selfShutAfter: n('watchSelfShutAfter'), shovesNeeded: n('watchShoves') };
const watchTune = {
  teachAfter: n('watchTeachAfter'), lull: n('watchLull'), lullStep: n('watchLullStep'), lullMin: n('watchLullMin'), stareMax: n('watchStareMax'), lureAfter: n('watchLureAfter'),
  layMax: n('watchLayMax'), findMax: n('watchFindMax'), reliefAfter: n('watchReliefAfter'), kettle: n('watchKettle'), max: n('watchMax'),
};
const PLAN: { id: string; zone: HauntZone }[] = [{ id: 'a', zone: 'room' }, { id: 'b', zone: 'door' }, { id: 'c', zone: 'soon' }];

/** Play a whole watch: `react` s to do up a lock (Infinity: never), haunts found after `find` s. */
function play(react: number, find: number, view: Partial<WatchView> = {}) {
  const locks = new DoorLocks(doorTune);
  const log: string[] = [];
  const state: Record<string, WatchView['haunt']> = {};
  let asked = '';
  let dark = false;
  let darkT = 0;
  let laidAt = 0;
  let t = 0;
  const host: WatchHost = {
    undo: (id) => { if (locks.undo(id)) log.push(`undo ${id}`); },
    lay: (h) => { asked = h; state[h] = 'there'; laidAt = t; log.push(`lay ${h}`); },
    release: () => {},
    lure: () => log.push('lure'),
    handle: () => { locks.undo('latch'); locks.undo('bolt'); log.push('handle'); },
    powerOut: () => { dark = true; darkT = 0; log.push('dark'); },
    breakIn: () => { locks.open(); log.push('break'); },
    kettle: () => log.push('kettle'),
    done: () => log.push('done'),
  };
  const w = new NightWatch(watchTune, locks, host);
  w.start(PLAN);
  let handsT = 0;
  let worst = 0;
  for (; t < 400 && w.phase !== 'over'; t += 0.05) {
    if (asked && t - laidAt > find) state[asked] = 'done';
    if (dark && (darkT += 0.05) > Math.min(find, n('watchDarkMax'))) dark = false;
    const e = locks.update(0.05);
    if (e) log.push(`door ${e}`);
    if (locks.door === 'wide') worst = 2;
    handsT = locks.secure ? 0 : handsT + 0.05;
    if (handsT > react) {
      handsT = 0;
      if (locks.door !== 'shut') locks.shove();
      else if (!locks.on.bolt) locks.fix('bolt');
      else if (!locks.on.latch) locks.fix('latch');
      else locks.fix('chain');
    }
    w.update(0.05, { doorSeen: false, dark, busy: false, haunt: state[asked] ?? 'done', ...view });
  }
  return { log, t, phase: w.phase, locks, worst };
}

describe('1.7 the watch', () => {
  it('done well: every job once (a bolt, the handle, the dark, the break), a haunt between them, about two minutes', () => {
    const r = play(3, 5);
    expect(r.phase).toBe('over');
    expect(r.log).toEqual(['undo bolt', 'lay a', 'handle', 'lay b', 'lure', 'dark', 'lay c', 'break', 'kettle', 'done']);
    expect(r.t).toBeGreaterThan(75);
    expect(r.t).toBeLessThan(180);
    expect(r.worst).toBe(0);
  });

  it('a player who does nothing still reaches the morning: the door opens, the chain goes, it locks itself', () => {
    const r = play(Infinity, Infinity);
    expect(r.phase).toBe('over');
    expect(r.log).toEqual(['undo bolt', 'door latch', 'door ajar', 'door chain', 'door selfShut', 'kettle', 'done']);
    expect(r.locks.secure).toBe(true);
  });

  it('staring at the door only delays it; nothing starts while something else has the stage', () => {
    expect(play(3, 5, { doorSeen: true }).phase).toBe('over');
    expect(play(3, 5, { busy: true }).log.filter((l) => l.startsWith('lay') || l.startsWith('undo'))).toEqual([]);
  });

  it('haunts nobody finds never hold the night up', () => {
    const r = play(3, Infinity);
    expect(r.phase).toBe('over');
    expect(r.t).toBeLessThan(n('watchMax') + 30);
    expect(play(3, 0, { haunt: 'waiting' }).phase).toBe('over');
  });

  it('on the chain the first push is held, off it one push does; locks only on a shut door', () => {
    const d = new DoorLocks(doorTune);
    d.open();
    expect(d.fix('bolt')).toBe(false);
    expect([d.shove(), d.shove(), d.shove()]).toEqual(['held', 'shut', null]);
    expect(d.secure).toBe(false);
    expect(d.fix('bolt') && d.fix('latch')).toBe(true);
    expect(d.secure).toBe(true);
  });
});

describe('the handle', () => {
  it('shoved harder as it goes on; letting go loses nothing but time; then it stops', () => {
    const h = new DoorHold(n('watchHoldFor'));
    h.start();
    let shoves = 0;
    let t = 0;
    for (; t < 30 && h.on; t += 0.05) if (h.update(0.05, t > 3) === 'shove') shoves++;
    expect(t).toBeCloseTo(3 + n('watchHoldFor'), 0);
    expect(shoves).toBeGreaterThan(5);
    expect(h.update(1, true)).toBeNull();
  });
});

describe('knocking back', () => {
  const answer = (gaps: number[], e = new KnockEcho()) => {
    e.knock();
    for (const g of gaps) { e.update(g); e.knock(); }
    let a = null;
    for (let t = 0; !a && t < 5; t += 0.05) a = e.update(0.05);
    return a!;
  };
  it('one more than she did, in her rhythm, after a wait', () => {
    const e = new KnockEcho();
    e.knock();
    expect(e.update(KNOCK_WAIT - 0.01)).toBeNull();
    expect(e.update(0.02)!.times).toHaveLength(2);
    const a = answer([0.4, 0.8]);
    expect(a.times).toHaveLength(4);
    expect(a.times[1]).toBeCloseTo(0.4);
    expect(a.times[2]).toBeCloseTo(1.2);
    expect(a.inside).toBe(false);
  });
  it('the third answer, or hammering, comes from inside', () => {
    const e = new KnockEcho();
    expect([answer([], e), answer([], e), answer([], e), answer([], e)].map((a) => a.inside)).toEqual([false, false, true, false]);
    const a = answer(Array(20).fill(0.2));
    expect(a.inside).toBe(true);
    expect(a.times.length).toBe(KNOCK_MAX + 1);
  });
});

describe('the dip, the prints, the draw', () => {
  it('dark in the middle, lit again after; one slow blink under REDUCE FLASHING', () => {
    for (const calm of [false, true]) {
      let dark = 0;
      let turns = 0;
      let was = 1;
      let dir = 0;
      const len = DIP_SECONDS * (calm ? 3 : 1);
      for (let t = 0; t <= len + 0.05; t += 0.01) {
        const k = powerDip(t, calm);
        if (dipDark(t, calm)) { dark++; expect(k).toBeLessThan(0.02); }
        const d = Math.sign(k - was);
        if (d && dir && d !== dir) turns++;
        if (d) dir = d;
        was = k;
      }
      expect(dark).toBeGreaterThan(8);
      expect(powerDip(len + 0.05, calm)).toBe(1);
      if (calm) expect(turns).toBe(1);
    }
  });
  it('the prints come from the door and stop behind her, side by side', () => {
    const p = printTrail([1.6, 2.1], [0, -1], 0.5, 0.36, 0.17, 16);
    expect(p.length).toBeGreaterThan(5);
    const d = (i: number) => Math.hypot(p[i].x, p[i].z + 1);
    expect(d(0)).toBeCloseTo(Math.hypot(0.5, 0.085));
    expect(d(1)).toBeCloseTo(d(0));
    expect(d(p.length - 1)).toBeGreaterThan(d(2));
    expect(printTrail([0, 0], [0.3, 0], 0.5, 0.36, 0.17, 16)).toEqual([]);
  });
  it('whatever is drawn, one haunt can come early and the watch gets the others', () => {
    const ids = Object.entries(haunts.haunts).filter(([, h]) => 'pool' in h && h.pool === '1_7_night').map(([id]) => id);
    const draw = haunts.pools['1_7_night'].draw;
    expect(ids).toHaveLength(10);
    expect(ids.filter((id) => !EARLY_HAUNTS.includes(id)).length).toBeLessThan(draw);
    for (let k = 0; k < 200; k++) {
      const d = [...ids].sort(() => Math.random() - 0.5).slice(0, draw);
      const p = planNight(d, (id) => (/photo|feet|peep|prints/.test(id) ? 'door' : 'room'));
      expect(EARLY_HAUNTS).toContain(p.early);
      expect([p.early, ...p.watch.map((h) => h.id)].sort()).toEqual([...d].sort());
    }
  });
});
