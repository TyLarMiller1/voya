import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { CollisionWorld } from '../src/core/Collision';
import { makeStateSetter } from '../src/core/stateSetter';
import type { GameState } from '../src/core/types';

describe('EventBus', () => {
  it('delivers payloads in subscription order and unsubscribes', () => {
    const bus = new EventBus<GameEvents>();
    const got: string[] = [];
    const offA = bus.on('scene:enter', ({ id }) => got.push(`a:${id}`));
    bus.on('scene:enter', ({ id }) => got.push(`b:${id}`));
    bus.emit('scene:enter', { id: 'x' });
    offA();
    offA(); // twice is harmless
    bus.emit('scene:enter', { id: 'y' });
    expect(got).toEqual(['a:x', 'b:x', 'b:y']);
    expect(bus.count('scene:enter')).toBe(1);
  });

  it('subscribing or unsubscribing during an emit only affects the next emit', () => {
    const bus = new EventBus<GameEvents>();
    const got: string[] = [];
    let offB = () => {};
    bus.on('custom', ({ event }) => {
      got.push(`a:${event}`);
      offB();
      bus.on('custom', ({ event: e }) => got.push(`late:${e}`));
    });
    offB = bus.on('custom', ({ event }) => got.push(`b:${event}`));
    bus.emit('custom', { event: '1' });
    expect(got).toEqual(['a:1', 'b:1']);
  });

  it('once() fires a single time', () => {
    const bus = new EventBus<GameEvents>();
    const fn = vi.fn();
    bus.once('chase:caught', fn);
    bus.emit('chase:caught', {});
    bus.emit('chase:caught', {});
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('Flags.test', () => {
  const make = () => new Flags(new EventBus<GameEvents>());

  it('passes null / undefined conditions', () => {
    expect(make().test(null)).toBe(true);
    expect(make().test(undefined)).toBe(true);
  });

  it('treats an unset flag as false (or 0 for numbers)', () => {
    const f = make();
    expect(f.test({ flag: 'x' })).toBe(false);
    expect(f.test({ flag: 'x', equals: false })).toBe(true);
    expect(f.test({ flag: 'x', equals: true })).toBe(false);
    expect(f.test({ flag: 'n', equals: 0 })).toBe(true);
    expect(f.test({ flag: 'n', equals: 1 })).toBe(false);
  });

  it('compares set values exactly and combines with not / all / any', () => {
    const f = make();
    f.set('pushed', true);
    f.set('calls', 2);
    expect(f.test({ flag: 'pushed' })).toBe(true);
    expect(f.test({ flag: 'pushed', equals: false })).toBe(false);
    expect(f.test({ flag: 'calls', equals: 2 })).toBe(true);
    expect(f.test({ not: { flag: 'pushed' } })).toBe(false);
    expect(f.test({ all: [{ flag: 'pushed' }, { flag: 'calls', equals: 2 }] })).toBe(true);
    expect(f.test({ all: [{ flag: 'pushed' }, { flag: 'nope' }] })).toBe(false);
    expect(f.test({ any: [{ flag: 'nope' }, { flag: 'pushed' }] })).toBe(true);
  });

  it('emits flag:set and round-trips through save data', () => {
    const bus = new EventBus<GameEvents>();
    const seen = vi.fn();
    bus.on('flag:set', seen);
    const f = new Flags(bus);
    f.set('a', 3);
    expect(seen).toHaveBeenCalledWith({ key: 'a', value: 3 });
    const g = new Flags(bus);
    g.load(f.toJSON());
    expect(g.get('a')).toBe(3);
  });
});

describe('CollisionWorld', () => {
  const box = (min: [number, number, number], max: [number, number, number], extra: object = {}) => ({
    min: new THREE.Vector3(...min),
    max: new THREE.Vector3(...max),
    ...extra,
  });

  it('resolveCircle pushes a cylinder out of a wall and reports the normal', () => {
    const w = new CollisionWorld();
    w.addBox(box([1, 0, -5], [2, 3, 5])); // wall at x = 1..2
    const p = new THREE.Vector3(0.9, 0, 0); // radius 0.3 overlaps by 0.2
    const n = new THREE.Vector3();
    expect(w.resolveCircle(p, 0.3, 0, 1.7, 0.3, n)).toBe(true);
    expect(p.x).toBeCloseTo(0.7, 5);
    expect(n.x).toBeLessThan(0);
    expect(n.z).toBeCloseTo(0, 5);
  });

  it('resolveCircle ignores boxes low enough to step onto and boxes overhead', () => {
    const w = new CollisionWorld();
    w.addBox(box([-1, 0, -1], [1, 0.2, 1])); // step
    w.addBox(box([-1, 2.5, -1], [1, 3, 1])); // ceiling slab
    const p = new THREE.Vector3(0, 0, 0);
    expect(w.resolveCircle(p, 0.3, 0, 1.7, 0.3)).toBe(false);
    expect(p.x).toBe(0);
  });

  it('resolveCircle settles a concave corner', () => {
    const w = new CollisionWorld();
    w.addBox(box([1, 0, -5], [2, 3, 5]));
    w.addBox(box([-5, 0, 1], [5, 3, 2]));
    const p = new THREE.Vector3(0.9, 0, 0.9);
    w.resolveCircle(p, 0.3, 0, 1.7, 0.3);
    expect(p.x).toBeLessThanOrEqual(0.7 + 1e-6);
    expect(p.z).toBeLessThanOrEqual(0.7 + 1e-6);
  });

  it('resolveCircle respects rotated boxes', () => {
    const w = new CollisionWorld();
    // a 2 m x 0.2 m wall centred at the origin, turned 90 degrees: it now runs along z
    w.addBox(box([-1, 0, -0.1], [1, 3, 0.1], { rotY: Math.PI / 2 }));
    const p = new THREE.Vector3(0.25, 0, 0.5);
    expect(w.resolveCircle(p, 0.3, 0, 1.7, 0.3)).toBe(true);
    expect(p.x).toBeCloseTo(0.4, 4);
    const q = new THREE.Vector3(0.6, 0, 0.5); // clear of it
    expect(w.resolveCircle(q, 0.3, 0, 1.7, 0.3)).toBe(false);
  });

  it('groundAt finds the highest reachable top with its surface, and null off the edge', () => {
    const w = new CollisionWorld();
    w.addBox(box([-5, -0.1, -5], [5, 0, 5]));
    w.addBox(box([0, 0, 0], [2, 0.25, 2], { surface: 'wood' }));
    w.addBox(box([0, 0, 0], [2, 1.5, 0.5])); // too high to step onto
    const g = w.groundAt(1, 1, 0, 0.3);
    expect(g).not.toBeNull();
    expect(g!.y).toBeCloseTo(0.25);
    expect(g!.surface).toBe('wood');
    const g2 = w.groundAt(-3, -3, 0, 0.3);
    expect(g2!.y).toBe(0);
    expect(g2!.surface).toBe('concrete');
    expect(w.groundAt(20, 20, 0, 0.3)).toBeNull();
  });

  it('a soft box (a holdall) is never ground and blocks however low it is; lastSoft names it (FEEL r3 #5)', () => {
    const w = new CollisionWorld();
    w.addBox(box([-5, -0.1, -5], [5, 0, 5]));
    const bag = w.addBox(box([0, 0, 0], [0.6, 0.28, 0.4], { soft: true }));
    // under the step height, yet not a stair
    expect(w.groundAt(0.3, 0.2, 0, 0.32)!.y).toBe(0);
    const p = new THREE.Vector3(-0.2, 0, 0.2);
    expect(w.resolveCircle(p, 0.3, 0, 1.7, 0.32)).toBe(true);
    expect(p.x).toBeCloseTo(-0.3, 4);
    expect(w.lastSoft).toBe(bag);
    // the same box, hard, is stepped onto and pushes nothing
    bag.soft = false;
    const q = new THREE.Vector3(-0.2, 0, 0.2);
    expect(w.resolveCircle(q, 0.3, 0, 1.7, 0.32)).toBe(false);
    expect(w.lastSoft).toBeNull();
    expect(w.groundAt(0.3, 0.2, 0, 0.32)!.y).toBeCloseTo(0.28);
  });

  it('groundAt does not allocate: it reuses one result object', () => {
    const w = new CollisionWorld();
    w.addBox(box([-5, -0.1, -5], [5, 0, 5]));
    const a = w.groundAt(0, 0, 0, 0.3);
    const b = w.groundAt(1, 1, 0, 0.3);
    expect(a).toBe(b);
  });

  it('ceilingAt reports the lowest overhead box', () => {
    const w = new CollisionWorld();
    w.addBox(box([-1, 1.2, -1], [1, 1.4, 1]));
    w.addBox(box([-1, 2.5, -1], [1, 3, 1]));
    expect(w.ceilingAt(0, 0, 0, 0.3)).toBeCloseTo(1.2);
    expect(w.ceilingAt(5, 5, 0, 0.3)).toBe(Infinity);
  });

  it('raycast hits the nearest box within range', () => {
    const w = new CollisionWorld();
    const near = w.addBox(box([-1, 0, -3], [1, 2, -2]));
    w.addBox(box([-1, 0, -8], [1, 2, -7]));
    const hit = w.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 10);
    expect(hit?.box).toBe(near);
    expect(hit?.dist).toBeCloseTo(2);
    expect(w.raycast(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 1)).toBeNull();
  });

  it('a seeThrough box (chain-link) blocks a ray but not a line of sight (sight = true), and still blocks her body', () => {
    const w = new CollisionWorld();
    const fence = w.addBox(box([-1, 0, -3], [1, 2, -2.9]));
    fence.seeThrough = true;
    const back = w.addBox(box([-1, 0, -8], [1, 2, -7]));
    const o = new THREE.Vector3(0, 1, 0);
    const d = new THREE.Vector3(0, 0, -1);
    expect(w.raycast(o, d, 10)?.box).toBe(fence);
    expect(w.raycast(o, d, 10, true)?.box).toBe(back);
    const p = new THREE.Vector3(0, 0, -2.7);
    w.resolveCircle(p, 0.3, 0, 1.6, 0.3);
    expect(p.z).toBeGreaterThan(-2.65);
  });
});

describe('makeStateSetter (ctx.setState): a correction made inside game:state is queued, never nested (ENG r2 #7)', () => {
  it('every listener hears the outer change first, with ctx.state equal to its "to"; then the correction', () => {
    const events = new EventBus<GameEvents>();
    const ctx = { state: 'paused' as GameState };
    const setState = makeStateSetter(ctx, events);
    const heard: string[] = [];
    // first listener: CutsceneSystem's rule (a resume to 'playing' while a cutscene holds the screen is 'cutscene')
    events.on('game:state', ({ to }) => {
      if (to === 'playing') setState('cutscene');
    });
    // a later listener (AudioSystem, the HUD...) records what it hears and what ctx.state says meanwhile
    events.on('game:state', ({ from, to }) => heard.push(`${from}->${to} (state ${ctx.state})`));
    setState('playing');
    expect(heard).toEqual(['paused->playing (state playing)', 'playing->cutscene (state cutscene)']);
    expect(ctx.state).toBe('cutscene'); // final by the time setState returns
    heard.length = 0;
    setState('cutscene'); // no change, no event
    expect(heard).toEqual([]);
    // a handler that keeps flipping cannot loop forever
    const flip = new EventBus<GameEvents>();
    const set2 = makeStateSetter({ state: 'menu' as GameState }, flip);
    let n = 0;
    flip.on('game:state', ({ to }) => {
      n++;
      set2(to === 'playing' ? 'cutscene' : 'playing');
    });
    set2('playing');
    expect(n).toBeLessThanOrEqual(16);
    // a throwing listener leaves the setter usable
    const b3 = new EventBus<GameEvents>();
    const c3 = { state: 'menu' as GameState };
    const set3 = makeStateSetter(c3, b3);
    const off = b3.on('game:state', () => {
      throw new Error('x');
    });
    expect(() => set3('playing')).toThrow('x');
    off();
    set3('paused');
    expect(c3.state).toBe('paused');
  });
});
