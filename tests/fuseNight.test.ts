import { describe, expect, it } from 'vitest';
import { FuseNight, type FuseTuning } from '../src/scenes/apartmentNight/fuseLogic';

const N: FuseTuning = { lit: 1.3, show: 2.3, stepEvery: 1, places: 3, stareMax: 6, relief: 2.6, black: 0.7, jam: 2.5, search: 1.5, behind: 0.4, charge: 0.6, face: 0.3, out: 2 };
const DT = 1 / 60;

/** Run for `s` seconds, the events in order. */
function run(f: FuseNight, s: number, watched: boolean, holding = false): string[] {
  const out: string[] = [];
  for (let t = 0; t < s; t += DT) {
    const e = f.update(DT, watched, holding);
    if (e) out.push(e);
  }
  return out;
}

describe("1.7's power cut (fuseLogic)", () => {
  it('found in the dark, gone in the light, and then it comes', () => {
    const f = new FuseNight(N);
    expect(f.power).toBe(false);
    expect(f.throw()).toBe(true);
    expect(f.power).toBe(true);
    expect(run(f, 1.4, false)).toEqual(['trip']);
    expect(f.phase).toBe('there');
    expect(f.canThrow).toBe(false); // her head is held on it first
    run(f, 2.4, true);
    // stuck: a press is not enough
    expect(f.canThrow && f.jammed).toBe(true);
    expect(f.throw()).toBe(false);
    expect(run(f, 2.6, false, true)).toEqual(['step', 'step', 'free']);
    expect(f.phase).toBe('relief');
    expect(f.power).toBe(true);
    expect(run(f, 8.5, false)).toEqual(['again', 'search', 'behind', 'charge', 'gone', 'home']);
    expect(f.power).toBe(true);
  });

  it('is nearer only while she is not looking; out of places, it comes', () => {
    const f = new FuseNight(N);
    f.throw();
    run(f, 1.3 + 2.3 + 0.1, true);
    expect(run(f, 3, true)).toEqual([]);
    expect(f.place).toBe(0);
    expect(run(f, 2.1, false)).toEqual(['step', 'step']);
    expect(f.place).toBe(2);
    expect(run(f, 1.1, false)).toEqual(['again']);
    expect(f.phase).toBe('black');
  });

  it('at her shoulder it does not take her while she holds the breaker; let go, it does', () => {
    const f = new FuseNight({ ...N, jam: 8 });
    f.throw();
    run(f, 1.3 + 2.3 + 0.1, true);
    expect(run(f, 6, false, true)).toEqual(['step', 'step']);
    expect(f.close).toBe(true);
    const held = f.held;
    expect(run(f, 0.5, false)).toEqual([]);
    expect(f.held).toBe(held); // what she has held is kept
    expect(run(f, 0.6, false)).toEqual(['again']);
  });

  it('stared at too long, it comes', () => {
    const f = new FuseNight(N);
    f.throw();
    run(f, 1.4, false);
    expect(run(f, 2.3 + 6.2, true)).toEqual(['again']);
  });

  it('never gone to the box, the lights come back by themselves and it has her all the same', () => {
    const f = new FuseNight(N);
    f.byItself();
    expect(f.phase).toBe('relief');
    expect(run(f, 8.5, false).at(-1)).toBe('home');
  });

  it('played already in this save, only the lights', () => {
    const f = new FuseNight(N);
    expect(f.throw(true)).toBe(true);
    expect(f.phase).toBe('home');
    expect(run(f, 5, false)).toEqual([]);
  });
});
