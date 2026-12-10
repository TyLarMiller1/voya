import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { REC_CUT_AT, REC_CUT_SEC, REC_LEVELS, synthRecording, type RecName } from '../src/audio/recordingFoley';
import { kLoudness } from '../src/audio/dsp';
import { TuningState } from '../src/minigames/tuning/tuningLogic';
import { readGameData } from '../vite.config';
import { routeKeep, suitPose, SUIT_LIFT, ROUTE_MIN_Z } from '../src/scenes/route/petersRouteLogic';
import { RECORDING_LAYERS, recordingLayerSound } from '../src/scenes/shop/recordingLogic';

const data = readGameData();
const scenes = data.scenes.scenes;

describe('2.3 the recording: sounds', () => {
  it('every recording layer renders finite, at its level and under its ceiling', () => {
    const sr = 16000;
    for (const name of Object.keys(REC_LEVELS) as RecName[]) {
      const x = synthRecording(name, sr)!;
      expect(x, name).not.toBeNull();
      let pk = 0;
      let bad = 0;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i])) bad++;
        else if (Math.abs(x[i]) > pk) pk = Math.abs(x[i]);
      }
      expect(bad, name).toBe(0);
      const [lufs, by, ceil] = REC_LEVELS[name];
      expect(20 * Math.log10(pk), name).toBeLessThanOrEqual(ceil + 0.6);
      expect(Math.abs(kLoudness(x, sr, by === 'S' ? 3 : 0.4).M - lufs), name).toBeLessThan(1);
    }
  }, 60000);

  it('the cut goes to digital silence just after its click', () => {
    const sr = 16000;
    const x = synthRecording('recCut', sr)!;
    expect(x.length).toBe(Math.round(REC_CUT_SEC * sr));
    let tail = 0;
    for (let i = Math.ceil((REC_CUT_AT + 0.02) * sr); i < x.length; i++) tail = Math.max(tail, Math.abs(x[i]));
    expect(tail).toBe(0);
    let before = 0;
    for (let i = Math.floor((REC_CUT_AT - 0.3) * sr); i < REC_CUT_AT * sr; i++) before = Math.max(before, Math.abs(x[i]));
    expect(before).toBeGreaterThan(0.05);
  });

  it('a lock brings up steps, then breath, then the hum; each has an asset and a level key', () => {
    expect(RECORDING_LAYERS.map((l) => recordingLayerSound(RECORDING_LAYERS.indexOf(l))?.id)).toEqual(['amb.2_3.rec.steps', 'amb.2_3.rec.breath', 'amb.2_3.rec.hum']);
    expect(recordingLayerSound(3)).toBeNull();
    const tuning = scenes['2_3'].tuning ?? {};
    for (const l of RECORDING_LAYERS) {
      expect(data.assets.assets[l.id], l.id).toBeTruthy();
      expect(tuning[l.level], l.level).toBeDefined();
    }
  });
});

describe('2.3 the recording: the puzzle', () => {
  const def = data.tuning!.puzzles['2_3_recording'];
  it('three layers, harder than 1.2', () => {
    const easy = data.tuning!.puzzles['1_2_adeyemi'];
    expect(def.scene).toBe('2_3');
    expect(def.layers).toHaveLength(3);
    expect(def.tolerance).toBeLessThan(easy.tolerance);
    expect(def.drift).toBeTruthy();
    expect(RECORDING_LAYERS).toHaveLength(def.layers.length);
  });

  it('solvable with the keys alone (both knobs), the signal wandering from the second layer, in under 40 s', () => {
    const s = new TuningState(def);
    const driftFrom = (scenes['2_3'].tuning?.driftFrom as { value: number } | number | undefined) ?? 1;
    const from = typeof driftFrom === 'number' ? driftFrom : driftFrom.value;
    const dt = 1 / 60;
    let t = 0;
    let prev = 0;
    let held = 0;
    let gPrev = 0;
    let gHeld = 0;
    while (!s.done && t < 60) {
      s.drifting = s.layer >= from;
      const d = s.solution() - s.value;
      const keys = Math.abs(d) < 0.004 ? 0 : Math.sign(d);
      const pressed = keys !== 0 && keys !== prev;
      held = pressed || keys === 0 ? 0 : held + dt;
      prev = keys;
      s.turn(TuningState.keyDelta(def, keys, held, pressed, dt) * s.turnScale);
      // the second knob (Phase 8): W/S on the GAIN until the trace's height fits
      const gd = s.gainSolution() - s.gainValue;
      const gKeys = !s.hasGain || Math.abs(gd) < 0.02 ? 0 : Math.sign(gd);
      const gPressed = gKeys !== 0 && gKeys !== gPrev;
      gHeld = gPressed || gKeys === 0 ? 0 : gHeld + dt;
      gPrev = gKeys;
      s.turnGain(TuningState.gainKeyDelta(def, gKeys, gHeld, gPressed, dt) * s.gainTurnScale);
      s.update(dt);
      t += dt;
    }
    expect(s.done).toBe(true);
    expect(t).toBeLessThan(40);
    expect(t).toBeGreaterThan(3 * def.hold);
  });
});

describe('2.2 Peter\'s route', () => {
  it('keeps her walk and leaves Main Street and the far end where the underpass stands', () => {
    const rows = data.sets!.sets.curfew_route.placements;
    const kept = rows.filter(routeKeep);
    expect(kept.length).toBeGreaterThan(100);
    expect(kept.every((r) => r.pos[2] >= ROUTE_MIN_Z)).toBe(true);
    expect(kept.some((r) => r.tag === 'cutler_far' && r.pos[0] > 60)).toBe(false);
    expect(kept.some((r) => r.name === 'bus_burned')).toBe(true);
  });

  it('the underpass, its flood and the clues are rows of peter_route; the suit lies in the flood', () => {
    const set = data.sets!.sets.peter_route;
    const names = new Set(set.placements.map((p) => p.name));
    for (const n of ['underpass', 'flood', 'scuffs', 'lanyard_clip']) expect(names.has(n), n).toBe(true);
    const flood = set.placements.find((p) => p.water)!;
    const suit = scenes['2_2'].marks!.peter_suit.pos;
    // rotY -90: the water's [hx, hz] turn with the row
    const [hx, hz] = flood.water!;
    expect(Math.abs(suit[0] - flood.pos[0])).toBeLessThan(hz);
    expect(Math.abs(suit[2] - flood.pos[2])).toBeLessThan(hx);
  });

  it('the suit turns over through half a turn with a lift at the top, about its middle', () => {
    const g = new THREE.Group();
    suitPose({ roll: 0, lift: 0, pull: 0 }, g, 0.2);
    expect(g.rotation.x).toBe(0);
    expect(g.position.y).toBeCloseTo(0.1, 9);
    suitPose({ roll: 0.5, lift: 1, pull: 0 }, g, 0.2);
    expect(g.rotation.x).toBeCloseTo(Math.PI / 2, 9);
    expect(g.position.y).toBeCloseTo(0.1 + SUIT_LIFT, 9);
    suitPose({ roll: 2, lift: 0, pull: 1 }, g, 0.2);
    expect(g.rotation.x).toBeCloseTo(Math.PI, 9);
  });

  it('the cutscene flips, pulls and ends in a first-person glide', () => {
    const c = data.cutscenes.cutscenes['2_2_suit'];
    const ev = c.events;
    const emits = ev.filter((e) => e.do === 'emit').map((e) => (e as { event: string }).event);
    expect(emits).toEqual(expect.arrayContaining(['2_2.flip', '2_2.pull', '2_2.done']));
    const first = ev.find((e) => e.do === 'camera' && (e as { mode?: string }).mode === 'first') as { duration?: number } | undefined;
    expect(first?.duration).toBeGreaterThan(1);
  });
});

describe('2.5 the lure', () => {
  it('the morning is its own scene after the night in the demo order', () => {
    const order = data.scenes.order;
    expect(order.indexOf('2_5b')).toBe(order.indexOf('2_5') + 1);
    expect(scenes['2_5b'].module).toBe('theLureMorning');
  });

  it('taking the dampener sets 2_5_has_dampener', () => {
    const it = scenes['2_5b'].interactables!.find((i) => i.id === '2_5b_take')!;
    expect(JSON.stringify(it.actions)).toContain('2_5_has_dampener');
  });
});
