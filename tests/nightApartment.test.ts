import { describe, expect, it } from 'vitest';
import { checkLock, locksDone, newRoutine, nextStep } from '../src/scenes/apartmentNight/routine';
import { FreezeRamp } from '../src/scenes/apartmentNight/freezeRamp';
import { ATTACK_MARKS, ATTACK_SEC, KETTLE_CLICK_AT, KETTLE_SEC, NIGHT_LEVELS, synthNight } from '../src/audio/nightFoley';
import dialogue from '../src/data/dialogue.json';
import scenes from '../src/data/scenes.json';
import type { DialogueData, SceneDef } from '../src/data/schema';

const D = dialogue as unknown as DialogueData;
const S = (scenes as unknown as { scenes: Record<string, SceneDef> }).scenes;

describe('night routine (1.5 / 1.6)', () => {
  it('names the first step not done, in order', () => {
    const r = newRoutine();
    expect(nextStep(r, true)).toBe(null); // ringing: the ring's hint asks
    r.answered = true;
    expect(nextStep(r, true)).toBe('tea');
    r.kettleOn = true;
    expect(nextStep(r, true)).toBe('locks');
    expect(checkLock(r, 'upper')).toBe(false);
    expect(checkLock(r, 'chain')).toBe(false);
    expect(checkLock(r, 'upper')).toBe(false); // twice is still one
    expect(locksDone(r)).toBe(false);
    expect(checkLock(r, 'lower')).toBe(true);
    expect(checkLock(r, 'lower')).toBe(false); // completes only once
    expect(nextStep(r, true)).toBe('pour');
    r.poured = true;
    expect(nextStep(r, true)).toBe('window');
    r.windowSeen = true;
    expect(nextStep(r, true)).toBe(null); // the call is still going
    r.callOver = true;
    expect(nextStep(r, true)).toBe('sleep');
    expect(nextStep(r, false)).toBe(null); // 1.6 ends on the call
  });

  it('never names a step already done out of order', () => {
    const r = newRoutine();
    r.answered = true;
    r.poured = true;
    r.windowSeen = true;
    expect(nextStep(r, true)).toBe('tea');
    r.kettleOn = true;
    expect(nextStep(r, true)).toBe('locks');
  });

  it('drops the chores left undone once the call is over: 1.5 goes straight to sleep', () => {
    const r = newRoutine();
    r.answered = true;
    r.kettleOn = true; // the tea never made, the locks never checked
    r.callOver = true;
    expect(nextStep(r, true)).toBe('sleep');
    expect(nextStep(r, false)).toBe('locks'); // 1.6 does not end on the couch: its own story names the steps
  });
});

describe('FreezeRamp (1.6)', () => {
  it('eases the walk and the look away, never in a snap, then reports done', () => {
    const f = new FreezeRamp({ moveSeconds: 5, lookSeconds: 12, lookFloor: 0.12 });
    f.update(1);
    expect(f.move).toBe(1); // not started
    f.start();
    let prevM = 1;
    let prevL = 1;
    let maxStep = 0;
    for (let i = 0; i < 13 * 60; i++) {
      f.update(1 / 60);
      expect(f.move).toBeLessThanOrEqual(prevM + 1e-9);
      expect(f.look).toBeLessThanOrEqual(prevL + 1e-9);
      maxStep = Math.max(maxStep, prevM - f.move, prevL - f.look);
      prevM = f.move;
      prevL = f.look;
      if (i === 59) {
        expect(f.move).toBeGreaterThan(0.85); // the first second barely changes anything
        expect(f.done).toBe(false);
      }
    }
    expect(maxStep).toBeLessThan(0.01); // < 1 % per frame: no snap
    expect(f.move).toBe(0);
    expect(f.look).toBeCloseTo(0.12, 6);
    expect(f.done).toBe(true);
    f.reset();
    expect(f.active).toBe(false);
    expect(f.move).toBe(1);
  });
});

describe('1.5 / 1.6 data', () => {
  it("the attack's sound lines are timed to the take's sections", () => {
    const lines = D.sequences['1_6_call'].lines;
    const at = (id: string) => lines.find((l) => l.id === id)!;
    const dur = (id: string) => at(id).duration ?? 0;
    expect(at('1_6_140_sound').delay ?? 0).toBe(0);
    expect(dur('1_6_130_sound')).toBeCloseTo(ATTACK_MARKS.impact - ATTACK_MARKS.run, 3);
    expect(dur('1_6_140_sound')).toBeCloseTo(ATTACK_MARKS.scream - ATTACK_MARKS.impact, 3);
    expect(dur('1_6_150_sound')).toBeCloseTo(ATTACK_MARKS.drop - ATTACK_MARKS.scream, 3);
    // "[The line drops]" covers the drop and the dead air to the take's end
    expect(dur('1_6_160_sound')).toBeGreaterThanOrEqual(ATTACK_SEC - ATTACK_MARKS.drop);
  });

  it('both calls are on speaker; 1.6 is dropped, not hung up', () => {
    expect(D.sequences['1_5_call'].phoneCall?.speaker).toBe(true);
    expect(D.sequences['1_6_call'].phoneCall?.speaker).toBe(true);
    expect(D.sequences['1_5_call'].phoneCall?.hangUp).toBeUndefined();
    expect(D.sequences['1_6_call'].phoneCall?.hangUp).toBe(false);
  });

  it('every flag the calls wait on is one the scenes set', () => {
    for (const sid of ['1_5', '1_6']) {
      for (const l of D.sequences[`${sid}_call`].lines) {
        const f = l.waitFor?.flag;
        if (!f) continue;
        const set = S[sid].interactables?.some((i) => i.actions?.some((a) => a.do === 'flag' && a.key === f));
        // the window flag is the scene's own look test, the locks flag its own lock count (NightApartmentScene)
        expect(set || f === `${sid}_window_seen` || f === `${sid}_locks_done`, `${sid} waits on ${f}`).toBe(true);
        expect(l.waitFor?.timeout, `${l.id} has a timeout`).toBeGreaterThan(0);
      }
    }
  });

  it('the kettle clicks inside its take and every night sound renders finite and under its ceiling', () => {
    expect(KETTLE_CLICK_AT).toBeLessThan(KETTLE_SEC);
    for (const name of Object.keys(NIGHT_LEVELS) as (keyof typeof NIGHT_LEVELS)[]) {
      const x = synthNight(name, 16000)!;
      expect(x, name).not.toBeNull();
      let pk = 0;
      let bad = 0;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i])) bad++;
        else if (Math.abs(x[i]) > pk) pk = Math.abs(x[i]);
      }
      expect(bad, name).toBe(0);
      expect(20 * Math.log10(pk), name).toBeLessThanOrEqual(NIGHT_LEVELS[name][2] + 0.6);
      expect(pk, name).toBeGreaterThan(0.01);
    }
  }, 60000);
});
