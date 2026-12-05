import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CollisionWorld } from '../src/core/Collision';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import type { GameContext } from '../src/core/Game';
import { DEFAULT_SETTINGS, type SettingsData } from '../src/core/Settings';
import { BREATH_RELEASE, BREATH_RELEASE_SHALLOW, breathRelease, PlayerController } from '../src/player/PlayerController';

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
  it('running drains it to empty in ~6 s, leaving her winded; she slows and cannot run', () => {
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    let t = 0;
    while (!p.state.winded && t < 12) {
      run(1 / 60);
      t += 1 / 60;
    }
    expect(p.state.winded).toBe(true);
    expect(t).toBeGreaterThan(4.5);
    expect(t).toBeLessThan(8.5);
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

  it('after a run that emptied her, the body lags the meter by about a second: breath settles to 0.1 close behind a full stamina (round 7 FEEL 3)', () => {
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
      expect(settled - full).toBeLessThan(1.5); // ...but never makes the player wait 3x longer
    }
  });

  it('any run over 4 s leaves a 6-8 s breath tail, however deep it went; the release follows the effort depth (P2 round 2 FEEL 8)', () => {
    expect(breathRelease(1)).toBe(BREATH_RELEASE);
    expect(breathRelease(0.2)).toBe(BREATH_RELEASE_SHALLOW);
    for (let d = 0; d < 1; d += 0.05) expect(breathRelease(d + 0.05)).toBeGreaterThanOrEqual(breathRelease(d));
    const tails: number[] = [];
    for (const runFor of [4, 4.5, 5, 6, Infinity]) {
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
    for (const tail of tails) {
      expect(tail).toBeGreaterThan(6);
      expect(tail).toBeLessThan(8.5);
    }
    // the drain and the attack are untouched: rested and quiet again, the next bout starts fresh
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    input.held.add('run');
    run(1);
    expect(p.breath.intensity).toBeGreaterThan(0.3);
  });

  it('calm breathing is silent (intensity ~0)', () => {
    const { p, input, run } = rig();
    input.move = { x: 0, y: 1 };
    run(4);
    expect(p.breath.intensity).toBeLessThan(0.05);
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
