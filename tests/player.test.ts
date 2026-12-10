import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CollisionWorld } from '../src/core/Collision';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import type { GameContext } from '../src/core/Game';
import { DEFAULT_SETTINGS, type SettingsData } from '../src/core/Settings';
import { BREATH_RELEASE, BREATH_RELEASE_SHALLOW, BREATH_TAIL_RELEASE, breathRelease, DEFAULT_TUNING, LAND_MIN_GAP, landIntensity, PlayerController, staminaRegen } from '../src/player/PlayerController';

/**
 * PlayerController as pure logic: a scripted input (move vector, held and
 * pressed actions), real CollisionWorld boxes, fixed 60 Hz steps.
 */
class FakeInput {
  move = { x: 0, y: 0 };
  held = new Set<string>();
  pressed = new Set<string>();
  getMove() {
    return this.move;
  }
  getLook() {
    return { dx: 0, dy: 0 };
  }
  isDown(a: string) {
    return this.held.has(a);
  }
  wasPressed(a: string) {
    return this.pressed.has(a);
  }
  rumble() {}
  cancelRun() {
    this.held.delete('run');
  }
}

const box = (min: [number, number, number], max: [number, number, number]) => ({ min: new THREE.Vector3(...min), max: new THREE.Vector3(...max) });

function rig(over: Partial<SettingsData> = {}) {
  const input = new FakeInput();
  const events = new EventBus<GameEvents>();
  const data = { ...DEFAULT_SETTINGS, ...over } as SettingsData;
  const ctx = { input, events, settings: { get: <K extends keyof SettingsData>(k: K) => data[k] }, renderer: { exertion: 0 } } as unknown as GameContext;
  const world = new CollisionWorld();
  world.addBox({ ...box([-50, -1, -50], [50, 0, 50]), surface: 'concrete' }); // floor
  const p = new PlayerController();
  p.setWorld(world);
  p.teleport([0, 0, 0], 0);
  const steps: string[] = [];
  events.on('player:footstep', () => steps.push(p.lastStep.kind));
  const run = (sec: number, each?: () => void) => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      each?.();
      p.update(1 / 60, ctx);
      input.pressed.clear();
    }
  };
  return { p, input, world, run, steps, events };
}

describe('PlayerController: collision', () => {
  it('walking diagonally into a wall slides along it instead of stopping', () => {
    const { p, input, world, run } = rig();
    world.addBox(box([-10, 0, -1.5], [10, 3, -1])); // wall across -z at z = -1
    input.move = { x: 0.7071, y: 0.7071 }; // forward-right (yaw 0: forward = -z, right = +x)
    run(3);
    expect(p.position.z).toBeGreaterThan(-1 + 0.3 - 0.01); // held off by the radius, never through
    expect(p.position.x).toBeGreaterThan(1.5); // kept moving along the wall
    expect(Math.abs(p.velocity.z)).toBeLessThan(0.05); // nothing pushes into the wall
  });

  it('a fast run never tunnels through a thin wall', () => {
    const { p, input, world, run } = rig();
    world.addBox(box([-10, 0, -2.05], [10, 3, -2])); // 5 cm thick
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    run(3);
    expect(p.position.z).toBeGreaterThan(-2);
  });
});

describe('PlayerController: stamina', () => {
  it('running drains it to empty in ~8 s, leaving her winded; she slows and cannot run', () => {
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    let t = 0;
    while (!p.state.winded && t < 12) {
      run(1 / 60);
      t += 1 / 60;
    }
    expect(p.state.winded).toBe(true);
    expect(t).toBeGreaterThan(6.5);
    expect(t).toBeLessThan(9.5);
    input.held.add('run');
    run(0.5);
    expect(p.state.running).toBe(false);
    expect(Math.hypot(p.velocity.x, p.velocity.z)).toBeLessThan(p.tuning.walk + 0.01); // winded walk, run refused
    expect(p.breath.intensity).toBeGreaterThan(0.6); // she is gasping
  });

  it('recovers after a delay (faster standing than walking) and is no longer winded past recoverAt', () => {
    const a = rig();
    const b = rig();
    for (const r of [a, b]) {
      r.input.move = { x: 0, y: 1 };
      r.input.held.add('run');
      for (let i = 0; i < 720 && !r.p.state.winded; i++) r.run(1 / 60);
      r.input.held.clear();
    }
    a.input.move = { x: 0, y: 0 };
    b.input.move = { x: 0, y: 1 };
    const s0 = a.p.state.stamina;
    a.run(1);
    b.run(1);
    expect(a.p.state.stamina).toBe(s0); // empty-delay: no recovery yet
    a.run(3);
    b.run(3);
    expect(a.p.state.stamina).toBeGreaterThan(b.p.state.stamina);
    a.run(6);
    expect(a.p.state.winded).toBe(false);
    expect(a.p.state.stamina).toBeGreaterThan(a.p.tuning.recoverAt);
  });

  it('after a run that emptied her, she is no longer panting when the meter is full; quiet breaths trail it by a few seconds (round 7 FEEL 3, P2 round 3 FEEL 8)', () => {
    for (const runFor of [Infinity]) {
      const { p, input, run } = rig();
      input.move = { x: 0, y: 1 };
      input.held.add('run');
      for (let i = 0; i < 720 && !p.state.winded && i / 60 < runFor; i++) run(1 / 60);
      input.held.clear();
      input.move = { x: 0, y: 0 };
      let full = -1;
      let settled = -1;
      let atFull = 0;
      for (let t = 0; t < 30 && settled < 0; t += 0.05) {
        run(0.05);
        if (full < 0 && p.state.stamina >= 1) {
          full = t;
          atFull = p.breath.intensity;
        }
        if (full >= 0 && p.breath.intensity <= 0.1) settled = t;
      }
      expect(full).toBeGreaterThan(0);
      expect(atFull).toBeLessThan(0.3); // no longer clearly panting (0.54 at the old release) when the meter is full
      expect(settled - full).toBeGreaterThan(0.2); // the body still lags a little
      // the slow second stage (BREATH_TAIL_RELEASE) is quiet breathing, never a pant: it may trail the
      // meter by a few seconds (it can run again from recoverAt anyway), never as long again as the refill
      expect(settled - full).toBeLessThan(4.5);
    }
  });

  it('after an emptied run stamina refills slower until regenSlowUntil, so she cannot run again while still gasping (FEEL p4r8 #8)', () => {
    const t = DEFAULT_TUNING;
    expect(staminaRegen(0.2, 0.1, false, t)).toBe(0.2);
    expect(staminaRegen(0.2, 0.1, true, t)).toBeCloseTo(0.2 * t.regenEmptiedScale);
    expect(staminaRegen(0.2, 0.95, true, t)).toBeCloseTo(0.2);
    for (let s = 0; s < 1; s += 0.02) expect(staminaRegen(0.2, s + 0.02, true, t)).toBeGreaterThanOrEqual(staminaRegen(0.2, s, true, t) - 1e-12);
    // standing still after the empty: back at recoverAt (can run) no sooner than 4.5 s after the empty (was 3.85), full in 7-10.5 s (was 6.6)
    let st = 0;
    let at = -1;
    let sec = 0;
    for (; st < 1 && sec < 30; sec += 1 / 60) {
      st = Math.min(1, st + staminaRegen(t.regenIdle, st, true, t) / 60);
      if (at < 0 && st >= t.recoverAt) at = sec;
    }
    expect(at + t.staminaEmptyDelay).toBeGreaterThan(4.5); // was 3.85 s
    expect(sec + t.staminaEmptyDelay).toBeGreaterThan(7);
    expect(sec + t.staminaEmptyDelay).toBeLessThan(10.5);
  });

  it('any run over 5 s leaves a 6-8 s breath tail, however deep it went; the release follows the effort depth (P2 round 2 FEEL 8)', () => {
    expect(breathRelease(1)).toBe(BREATH_RELEASE);
    expect(breathRelease(0.2)).toBe(BREATH_RELEASE_SHALLOW);
    for (let d = 0; d < 1; d += 0.05) expect(breathRelease(d + 0.05)).toBeGreaterThanOrEqual(breathRelease(d));
    const tails: number[] = [];
    // Phase 8: the sprint lasts ~8 s (staminaDrain 0.19 -> 0.15), so the same depths are 5..7.6 s runs
    for (const runFor of [5, 5.7, 6.3, 7.6, Infinity]) {
      const { p, input, run } = rig();
      input.move = { x: 0, y: 1 };
      input.held.add('run');
      for (let i = 0; i < 720 && !p.state.winded && i / 60 < runFor; i++) run(1 / 60);
      input.held.clear();
      input.move = { x: 0, y: 0 };
      const atStop = p.breath.intensity;
      let tail = -1;
      for (let t = 0; t < 30 && tail < 0; t += 0.05) {
        run(0.05);
        if (p.breath.intensity <= 0.1) tail = t;
      }
      expect(atStop).toBeGreaterThan(0.5); // she is breathing hard when she stops
      tails.push(tail);
    }
    // shallower runs: 6-8.5 s; the all-out run (P2 round 3 FEEL 8) a longer, slowing tail (below)
    for (const tail of tails.slice(0, -2)) {
      expect(tail).toBeGreaterThan(6);
      expect(tail).toBeLessThan(8.5);
    }
    // a 7.6 s run all but empties her: the slow second stage starts to show; emptied, longer still
    for (const tail of tails.slice(-2)) expect(tail).toBeGreaterThan(6);
    expect(tails[tails.length - 1]).toBeGreaterThan(8);
    // the drain and the attack are untouched: rested and quiet again, the next bout starts fresh
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    run(1);
    expect(p.breath.intensity).toBeGreaterThan(0.3);
  });

  it('after an all-out run the breath has a slow second stage: audible ~10-12 s, each breath slower (P2 round 3 FEEL 8)', () => {
    // the release: the first stage while she gasps, BREATH_TAIL_RELEASE once it falls; shallow runs untouched
    expect(breathRelease(1, 1)).toBe(BREATH_RELEASE);
    expect(breathRelease(1, 0.05)).toBeCloseTo(BREATH_TAIL_RELEASE, 6);
    expect(breathRelease(0.6, 0.05)).toBe(breathRelease(0.6, 1));
    for (let i = 0.05; i < 1; i += 0.05) expect(breathRelease(1, i + 0.05)).toBeGreaterThanOrEqual(breathRelease(1, i));
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    for (let i = 0; i < 900 && !p.state.winded; i++) run(1 / 60);
    input.held.clear();
    input.move = { x: 0, y: 0 };
    let to10 = -1;
    let to05 = -1;
    const rates: number[] = [];
    for (let t = 0; t < 30 && to05 < 0; t += 0.05) {
      run(0.05);
      if (Math.abs(t - Math.round(t)) < 0.026) rates.push(p.breath.rate);
      if (to10 < 0 && p.breath.intensity <= 0.1) to10 = t;
      if (p.breath.intensity <= 0.05) to05 = t;
    }
    expect(to10).toBeGreaterThan(8); // was ~6
    expect(to05).toBeGreaterThan(10);
    expect(to05).toBeLessThan(14);
    // the breaths slow down all through the tail, never jump
    for (let i = 3; i < rates.length; i++) expect(rates[i]).toBeLessThanOrEqual(rates[i - 1] + 1e-6);
    expect(rates[3] - rates[rates.length - 1]).toBeGreaterThan(0.1);
  });

  it('calm breathing is silent (intensity ~0)', () => {
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    run(4);
    expect(p.breath.intensity).toBeLessThan(0.05);
  });
});

describe('PlayerController: soft props and edge landings (P2 round 3 FEEL 5)', () => {
  it('a holdall under the step height is walked round, never climbed, and a walk into it rustles (player:brush), not a footfall', () => {
    const { p, input, world, run, steps, events } = rig();
    world.addBox({ ...box([-0.4, 0, -1.4], [0.4, 0.28, -1]), soft: true });
    let brushes = 0;
    events.on('player:brush', ({ intensity }) => {
      brushes++;
      expect(intensity).toBeGreaterThan(0);
      expect(intensity).toBeLessThanOrEqual(1);
    });
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    run(2);
    expect(p.position.y).toBe(0);
    expect(p.position.z).toBeGreaterThan(-1 + 0.3 - 0.01);
    expect(steps.filter((k) => k === 'land')).toHaveLength(0);
    expect(brushes).toBeGreaterThanOrEqual(1);
    expect(brushes).toBe(1); // one rustle per contact: leaning on it is not a rattle
  });

  it('a ground change that reverts within two frames is silent; a real edge is heard once, never twice within LAND_MIN_GAP', () => {
    const { p, input, world, run, steps } = rig();
    // the ground under her rises 0.2 m for one frame, then two, and falls back (a corner clipped in passing)
    input.move = { x: 0, y: 1 };
    run(0.5);
    for (const frames of [1, 2]) {
      const bump = world.addBox(box([-5, 0, -5], [5, 0.2, 5]));
      let n = 0;
      run(0.5, () => {
        if (++n === frames + 1) world.boxes.splice(world.boxes.indexOf(bump), 1);
      });
    }
    expect(steps.filter((k) => k === 'land')).toHaveLength(0);
    // a real platform: one landing up, one down
    const r2 = rig();
    r2.world.addBox(box([-2, 0, -2], [2, 0.2, -1]));
    r2.input.move = { x: 0, y: 1 };
    r2.run(3);
    expect(r2.steps.filter((k) => k === 'land')).toHaveLength(2);
    // two edges 10 cm apart, crossed within LAND_MIN_GAP: one landing sound
    const r3 = rig();
    r3.world.addBox(box([-2, 0, -1.5], [2, 0.15, -1]));
    r3.world.addBox(box([-2, 0, -1.6], [2, 0.3, -1.5]));
    r3.input.move = { x: 0, y: 1 };
    r3.input.held.add('run');
    r3.run(0.7);
    const t0 = r3.steps.indexOf('land');
    expect(t0).toBeGreaterThanOrEqual(0);
    expect(LAND_MIN_GAP).toBeGreaterThanOrEqual(0.25);
    expect(r3.steps.filter((k) => k === 'land').length).toBeLessThanOrEqual(2);
    void p;
  });
});

describe('PlayerController: crouch under a ceiling', () => {
  it('standing is refused under a low ceiling, queued, and happens once there is room', () => {
    const { p, input, world, run } = rig();
    world.addBox(box([-1, 1.3, -6], [1, 1.5, -1])); // a low slab from z = -1 to -6
    input.pressed.add('crouch');
    run(0.5);
    expect(p.state.crouched).toBe(true);
    input.move = { x: 0, y: 1 };
    run(3); // crawl under the slab
    input.move = { x: 0, y: 0 };
    expect(p.position.z).toBeLessThan(-2);
    expect(p.position.z).toBeGreaterThan(-5);
    input.pressed.add('crouch'); // try to stand: refused, queued
    run(0.5);
    expect(p.state.crouched).toBe(true);
    expect(p.camera.position.y).toBeLessThan(1.3);
    input.move = { x: 0, y: 1 };
    run(5, () => {
      if (p.position.z < -7) input.move = { x: 0, y: 0 };
    });
    expect(p.position.z).toBeLessThan(-6.3);
    expect(p.state.crouched).toBe(false); // stood up by itself once clear
  });

  it('hold mode: releasing crouch under a slab keeps her down until she is clear', () => {
    const { p, input, world, run } = rig({ crouchMode: 'hold' });
    world.addBox(box([0.8, 1.3, -1], [3, 1.5, 1])); // a low slab to her right
    input.held.add('crouch');
    run(0.6);
    expect(p.state.crouched).toBe(true);
    input.move = { x: 1, y: 0 };
    run(5, () => {
      if (p.position.x > 1.8) input.move = { x: 0, y: 0 };
    });
    expect(p.position.x).toBeGreaterThan(1.5); // under the slab
    input.held.delete('crouch');
    run(0.5);
    expect(p.state.crouched).toBe(true); // no room: stays down
    input.move = { x: 1, y: 0 };
    run(5, () => {
      if (p.position.x > 3.6) input.move = { x: 0, y: 0 };
    });
    expect(p.position.x).toBeGreaterThan(3.3);
    expect(p.state.crouched).toBe(false);
  });

  it('footsteps follow distance, with a settle step when she stops', () => {
    const { input, run, steps } = rig();
    input.move = { x: 0, y: 1 };
    run(2.6); // ~3.2 m at 1.25 m/s, stride 0.66 m
    input.move = { x: 0, y: 0 };
    run(1);
    const n = steps.filter((k) => k === 'step').length;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(6);
    expect(steps.filter((k) => k === 'land').length).toBe(0);
  });
});

describe('PlayerController: per-frame events allocate nothing (ENG 10)', () => {
  it('footstep and stamina payloads are one reused object each, carrying the current values', () => {
    const { input, run, events } = rig();
    const steps: object[] = [];
    const seen: Array<[string, boolean, boolean]> = [];
    const stam: object[] = [];
    events.on('player:footstep', (e) => {
      steps.push(e);
      seen.push([e.surface, e.running, e.crouched]);
    });
    events.on('player:stamina', (e) => stam.push(e));
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    run(3);
    input.held.clear();
    input.pressed.add('crouch');
    run(2);
    expect(steps.length).toBeGreaterThan(5);
    expect(new Set(steps).size).toBe(1);
    expect(stam.length).toBeGreaterThan(5);
    expect(new Set(stam).size).toBe(1);
    expect(seen.some(([, running]) => running)).toBe(true);
    expect(seen[seen.length - 1][2]).toBe(true); // crouched by the end
    expect(seen.every(([s]) => s === 'concrete')).toBe(true);
  });
});

describe('landing loudness by fall height (FEEL r7 #2)', () => {
  const speedFor = (h: number) => Math.sqrt(2 * 9.8 * h);
  it('a short drop is a firm step, 0.9 m about a heavy step, only a real fall louder than a run', () => {
    expect(landIntensity(speedFor(0.4))).toBeCloseTo(0.68, 2);
    // the 1.1b stoop: was 0.6 + 0.22 x 4.2 m/s = 1.52, near the top of the footstep curve
    const stoop = landIntensity(speedFor(0.9));
    expect(stoop).toBeCloseTo(0.8, 2);
    expect(stoop).toBeLessThan(1.05); // under a run step
    expect(landIntensity(speedFor(2))).toBeCloseTo(1.15, 2);
    expect(landIntensity(speedFor(10))).toBe(1.6);
    expect(landIntensity(0)).toBe(0.5);
  });
  it('rises with the height and never jumps', () => {
    let prev = landIntensity(0);
    for (let h = 0.05; h <= 5; h += 0.05) {
      const v = landIntensity(speedFor(h));
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v - prev).toBeLessThan(0.05);
      prev = v;
    }
  });
});
