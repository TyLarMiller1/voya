import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { CutsceneSystem, SKIP_HOLD, ease, sortedEvents } from '../src/cutscenes/CutsceneSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { InputLocks } from '../src/core/Input';
import { PauseController } from '../src/core/PauseController';
import type { GameContext } from '../src/core/Game';
import type { GameState } from '../src/core/types';
import type { CutsceneDef, CutscenesData } from '../src/data/schema';

const base: CutsceneDef = {
  lockInput: true,
  skippable: true,
  duration: 6,
  actors: ['leah'],
  events: [
    // deliberately out of order: played sorted by t, equal times in file order
    { t: 2, do: 'sound', asset: 'sfx.b' },
    { t: 0, do: 'actor', id: 'leah', action: 'show' },
    { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 2, 0], lookAt: [0, 2, -1], fov: 50 }, to: { pos: [0, 2, -4], fov: 40 }, duration: 4, ease: 'linear' },
    { t: 1, do: 'line', id: 'test_010_leah' },
    { t: 2, do: 'sound', asset: 'sfx.c' },
    { t: 3, do: 'post', param: 'desaturate', to: 0.8, duration: 2 },
    { t: 4, do: 'camera', mode: 'first' },
    { t: 5, do: 'flag', key: 'seen', value: true },
    { t: 5, do: 'emit', event: 'cs.done' },
  ],
};

function setup(cutscenes: CutscenesData['cutscenes'] = { a: base }) {
  const events = new EventBus<GameEvents>();
  const locks = new InputLocks();
  const held = new Set<string>();
  const played: string[] = [];
  const stoppedSounds: string[] = [];
  const dialogueCalls: string[] = [];
  let mainLine: string | null = null;
  const playerCam = new THREE.PerspectiveCamera(65, 4 / 3, 0.05, 60);
  playerCam.position.set(0, 1.6, 0);
  const renderer = {
    internalSize: { w: 320, h: 240 },
    desaturate: 0,
    vignette: 1,
    shares: new Map<string, number>(),
    setStatic(o: string, v: number) {
      this.shares.set(o, v);
    },
    staticShare(o: string) {
      return this.shares.get(o) ?? 0;
    },
  };
  const ctx = {
    state: 'playing' as GameState,
    events,
    flags: new Flags(events),
    data: { cutscenes: { cutscenes }, ui: { controls: { buttons: { '0': 'A' } } } },
    input: {
      lock: (o: string, w?: { move?: boolean; look?: boolean }) => locks.lock(o, w),
      unlock: (o: string) => locks.unlock(o),
      isDown: (a: string) => held.has(a),
      lastDevice: 'kbm',
    },
    settings: { binding: () => 'KeyE', padButton: () => 0 },
    hud: { showCard: vi.fn(), hideCard: vi.fn(), setSkipHint: vi.fn() },
    dialogue: {
      playLine: (id: string) => {
        dialogueCalls.push(id);
        mainLine = id;
        return Promise.resolve(true);
      },
      play: (id: string) => {
        dialogueCalls.push(id);
        return Promise.resolve(true);
      },
      currentOn: (ch: string) => (ch === 'main' ? mainLine : null),
      stop: vi.fn(() => (mainLine = null)),
    },
    audio: {
      play: (id: string) => {
        played.push(id);
        return { stop: () => stoppedSounds.push(id), setVolume: vi.fn() };
      },
    },
    renderer,
    fade: { to: vi.fn(() => Promise.resolve(true)), cut: vi.fn() },
    objectives: { set: vi.fn() },
    scenes: { current: { id: 'room' }, request: vi.fn(() => Promise.resolve()) },
    player: { camera: playerCam, position: new THREE.Vector3(1, 0, 2), yaw: 0.5 },
    activeCamera: playerCam as THREE.Camera,
    setState(s: GameState) {
      if (ctx.state === s) return;
      const from = ctx.state;
      ctx.state = s;
      events.emit('game:state', { from, to: s });
    },
  };
  const sys = new CutsceneSystem();
  sys.init(ctx as unknown as GameContext);
  const actor = new THREE.Object3D();
  actor.visible = false;
  sys.registerActor('leah', actor, { atPlayer: true });
  const step = (secs: number, dt = 1 / 60) => {
    for (let t = 0; t < secs - 1e-9; t += dt) if (ctx.state === 'playing' || ctx.state === 'cutscene') sys.update(dt, ctx as unknown as GameContext);
  };
  return { sys, ctx, locks, held, played, stoppedSounds, dialogueCalls, actor, step, renderer, playerCam };
}

describe('CutsceneSystem', () => {
  it('easing curves: ends fixed, in slow then fast, out the reverse, inOut symmetric', () => {
    for (const k of ['linear', 'in', 'out', 'inOut'] as const) {
      expect(ease(k, 0)).toBe(0);
      expect(ease(k, 1)).toBe(1);
      expect(ease(k, -1)).toBe(0);
      expect(ease(k, 2)).toBe(1);
    }
    expect(ease('in', 0.5)).toBeLessThan(0.5);
    expect(ease('out', 0.5)).toBeGreaterThan(0.5);
    expect(ease('inOut', 0.5)).toBeCloseTo(0.5);
    expect(ease('inOut', 0.25)).toBeCloseTo(1 - ease('inOut', 0.75));
  });

  it('sorts events by t, keeping file order for equal times', () => {
    const s = sortedEvents(base).map((e) => `${e.t}:${e.do}`);
    expect(s).toEqual(['0:actor', '0:camera', '1:line', '2:sound', '2:sound', '3:post', '4:camera', '5:flag', '5:emit']);
    expect(sortedEvents(base)).toBe(sortedEvents(base)); // cached
  });

  it('plays in time order on game time: state cutscene, lock owner, third-person camera, then back', async () => {
    const { sys, ctx, locks, played, dialogueCalls, actor, step } = setup();
    const done = sys.play('a');
    // t = 0 events fire inside play(): the first frame is already the shot
    expect(ctx.state).toBe('cutscene');
    expect(ctx.activeCamera).toBe(sys.camera);
    expect(locks.isLocked('cutscene:a')).toBe(true);
    expect(locks.move || locks.look).toBe(false);
    expect(actor.visible).toBe(true);
    expect(actor.position.x).toBe(1);
    expect(sys.camera.aspect).toBeCloseTo(320 / 240);
    step(0.9);
    expect(dialogueCalls).toEqual([]);
    step(0.2);
    expect(dialogueCalls).toEqual(['test_010_leah']);
    step(1);
    expect(played).toEqual(['sfx.b', 'sfx.c']);
    step(2);
    expect(ctx.activeCamera).toBe(ctx.player.camera);
    expect(actor.visible).toBe(false); // a stand-in never stays in front of the first-person camera
    step(2.2);
    expect(await done).toBe(true);
    expect(ctx.state).toBe('playing');
    expect(locks.isLocked()).toBe(false);
    expect(ctx.flags.get('seen')).toBe(true);
  });

  it('a large frame fires every event it passed, in order', () => {
    const { sys, ctx, played, dialogueCalls } = setup();
    void sys.play('a');
    const seen: string[] = [];
    ctx.events.on('custom', ({ event }) => seen.push(event));
    sys.update(5.5, ctx as unknown as GameContext);
    expect(dialogueCalls).toEqual(['test_010_leah']);
    expect(played).toEqual(['sfx.b', 'sfx.c']);
    expect(seen).toEqual(['cs.done']);
  });

  it('eases the camera between shots and the fov with it', () => {
    const { sys, step } = setup();
    void sys.play('a');
    expect(sys.camera.position.z).toBeCloseTo(0);
    expect(sys.camera.fov).toBeCloseTo(50);
    step(2);
    expect(sys.camera.position.z).toBeCloseTo(-2, 1);
    expect(sys.camera.fov).toBeCloseTo(45, 0);
  });

  it('animates a post parameter on game time and keeps its end value', () => {
    const { sys, renderer, step } = setup();
    void sys.play('a');
    step(4);
    expect(renderer.desaturate).toBeCloseTo(0.4, 1);
    step(1.1);
    expect(renderer.desaturate).toBeCloseTo(0.8);
  });

  it('pause freezes it and returns to the cutscene (whatever state the pause card remembers)', () => {
    const { sys, ctx, dialogueCalls, step } = setup();
    const pause = new PauseController({
      getState: () => ctx.state,
      setState: (s) => ctx.setState(s),
      onHold: () => {},
      showPauseCard: () => {},
      hideCard: () => {},
      pointerLock: () => {},
      noSignal: () => {},
    });
    void sys.play('a');
    step(0.5);
    pause.pause();
    expect(ctx.state).toBe('paused');
    step(3); // nothing updates while paused
    expect(sys.time).toBeCloseTo(0.5, 1);
    expect(dialogueCalls).toEqual([]);
    pause.resumeTo = 'playing'; // even a stale resume target lands back in the cutscene
    pause.resume();
    expect(ctx.state).toBe('cutscene');
    step(0.6);
    expect(dialogueCalls).toEqual(['test_010_leah']);
  });

  it('holding Interact skips to the end state: flags, post targets, first person; lines and sounds stop', async () => {
    const { sys, ctx, held, stoppedSounds, renderer, actor, locks, step } = setup();
    const ended: unknown[] = [];
    ctx.events.on('cutscene:end', (p) => ended.push({ ...p }));
    const done = sys.play('a');
    step(2.1);
    held.add('interact');
    step(SKIP_HOLD * 0.5);
    expect(sys.isPlaying).toBe(true);
    expect(ctx.hud.setSkipHint).toHaveBeenCalled();
    step(SKIP_HOLD * 0.6);
    expect(sys.isPlaying).toBe(false);
    expect(await done).toBe(true);
    expect(ended).toEqual([{ id: 'a', completed: true, skipped: true }]);
    expect(ctx.flags.get('seen')).toBe(true);
    expect(renderer.desaturate).toBe(0.8);
    expect(ctx.activeCamera).toBe(ctx.player.camera);
    expect(actor.visible).toBe(false);
    expect(stoppedSounds.sort()).toEqual(['sfx.b', 'sfx.c']);
    expect(ctx.dialogue.stop).toHaveBeenCalledWith('main');
    expect(locks.isLocked()).toBe(false);
    expect(ctx.state).toBe('playing');
  });

  it('a key held from before the cutscene must be let go before a hold counts', () => {
    const { sys, held, step } = setup();
    held.add('interact');
    void sys.play('a');
    step(SKIP_HOLD * 2);
    expect(sys.isPlaying).toBe(true);
    held.delete('interact');
    step(0.1);
    held.add('interact');
    step(SKIP_HOLD + 0.1);
    expect(sys.isPlaying).toBe(false);
  });

  it('not skippable: holding does nothing', () => {
    const { sys, held, step } = setup({ a: { ...base, skippable: false } });
    void sys.play('a');
    step(0.1);
    held.add('interact');
    step(2);
    expect(sys.isPlaying).toBe(true);
  });

  it('only releases its own lock owner', async () => {
    const { sys, locks, step } = setup();
    locks.lock('dialogue:main');
    const done = sys.play('a');
    step(6.2);
    expect(await done).toBe(true);
    expect(locks.isLocked('dialogue:main')).toBe(true);
    expect(locks.isLocked('cutscene:a')).toBe(false);
  });

  it('a new play() preempts: the old one resolves false', async () => {
    const { sys, ctx, locks } = setup({ a: base, b: { ...base, duration: 1, events: [] } });
    const first = sys.play('a');
    const second = sys.play('b');
    expect(await first).toBe(false);
    expect(sys.playing).toBe('b');
    expect(locks.isLocked('cutscene:a')).toBe(false);
    expect(locks.isLocked('cutscene:b')).toBe(true);
    sys.update(1.1, ctx as unknown as GameContext);
    expect(await second).toBe(true);
  });

  it('the scene exiting stops it (false), camera and lock back, actors forgotten', async () => {
    const { sys, ctx, locks, step } = setup();
    const done = sys.play('a');
    step(1);
    sys.onSceneExit({} as never, ctx as unknown as GameContext);
    expect(await done).toBe(false);
    expect(ctx.activeCamera).toBe(ctx.player.camera);
    expect(locks.isLocked()).toBe(false);
    expect(ctx.state).toBe('playing');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    void sys.play('a'); // its actor is gone with the old scene: warned, never a crash
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('stopped while paused: the resume comes back to play, not a dead cutscene', () => {
    const { sys, ctx } = setup();
    void sys.play('a');
    ctx.setState('paused');
    sys.stop();
    ctx.setState('cutscene'); // what the pause card would resume to
    expect(ctx.state).toBe('playing');
  });

  it('a "scene" event requests the change, holds the shot and resolves true', async () => {
    const def: CutsceneDef = {
      lockInput: true,
      skippable: false,
      duration: 3,
      events: [
        { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 2, 0], lookAt: [0, 2, -1] } },
        { t: 1, do: 'scene', id: 'next', fadeOut: 1 },
      ],
    };
    const { sys, ctx, locks, step } = setup({ s: def });
    ctx.scenes.request = vi.fn(() => new Promise<void>(() => {})); // the change is on its way (fading out)
    const done = sys.play('s');
    step(1.1);
    expect(await done).toBe(true);
    expect(ctx.scenes.request).toHaveBeenCalledWith('next', expect.objectContaining({ autosave: true, fadeOut: 1 }));
    expect(ctx.activeCamera).toBe(sys.camera); // held through the fade-out
    expect(locks.isLocked('cutscene:s')).toBe(true);
    sys.onSceneExit({} as never, ctx as unknown as GameContext);
    expect(locks.isLocked()).toBe(false);
  });

  it('a "scene" change that is dropped (no scene file) gives Leah back her eyes and control', async () => {
    const def: CutsceneDef = {
      lockInput: true,
      skippable: false,
      duration: 3,
      events: [
        { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 2, 0], lookAt: [0, 2, -1] } },
        { t: 1, do: 'scene', id: 'nowhere' },
      ],
    };
    const { sys, ctx, locks, step } = setup({ s: def });
    void sys.play('s');
    step(1.1);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.activeCamera).toBe(ctx.player.camera);
    expect(locks.isLocked()).toBe(false);
  });

  it('a "first" camera with a duration glides into the player eye, then hands over', () => {
    const def: CutsceneDef = {
      lockInput: true,
      skippable: false,
      duration: 4,
      events: [
        { t: 0, do: 'camera', mode: 'third', from: { pos: [4, 3, 4], lookAt: [0, 1.6, 0], fov: 40 } },
        { t: 1, do: 'camera', mode: 'first', duration: 2, ease: 'inOut' },
      ],
    };
    const { sys, ctx, step, playerCam } = setup({ g: def });
    void sys.play('g');
    step(2.02);
    expect(ctx.activeCamera).toBe(sys.camera);
    const d = sys.camera.position.distanceTo(playerCam.position);
    expect(d).toBeGreaterThan(0.5);
    expect(d).toBeLessThan(new THREE.Vector3(4, 3, 4).distanceTo(playerCam.position));
    step(1.1);
    expect(ctx.activeCamera).toBe(playerCam);
    expect(sys.camera.position.distanceTo(playerCam.position)).toBeLessThan(1e-3);
    expect(sys.camera.fov).toBeCloseTo(65);
  });

  it('unknown cutscene or actor: a warning, never a crash', async () => {
    const def: CutsceneDef = { lockInput: false, skippable: false, duration: 1, events: [{ t: 0, do: 'actor', id: 'ghost', action: 'show' }] };
    const { sys, ctx } = setup({ x: def });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sys.play('nope')).toBe(false);
    void sys.play('x');
    void sys.play('x');
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('ghost')).length).toBe(1);
    expect(ctx.state).toBe('cutscene');
    warn.mockRestore();
  });
});
