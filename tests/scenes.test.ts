import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { GameContext } from '../src/core/Game';
import type { ScenesData, TriggerDef } from '../src/data/schema';
import { EventBus } from '../src/core/EventBus';
import { Flags } from '../src/core/Flags';
import type { GameEvents } from '../src/core/events';

/** Fake scene files: 'good' loads after a tick, 'broken' throws in load(). */
const loaded: string[] = [];
/** Spawn each fake scene was entered at. */
const spawns: string[] = [];
vi.mock('../src/scenes', () => {
  const make = (id: string, fail = false) =>
    class {
      id = id;
      scene = {};
      def = {};
      async load() {
        await new Promise((r) => setTimeout(r, 5));
        if (fail) throw new Error('boom');
      }
      enter(_ctx: unknown, spawn: string) {
        loaded.push(id);
        spawns.push(spawn);
      }
      update() {}
      exit() {}
      dispose() {}
    };
  const files: Record<string, () => Promise<{ default: unknown }>> = {
    start: async () => ({ default: make('start') }),
    good: async () => ({ default: make('good') }),
    other: async () => ({ default: make('other') }),
    broken: async () => ({ default: make('broken', true) }),
  };
  return {
    sceneLoader: (scenes: ScenesData, id: string) => {
      const m = scenes.scenes[id]?.module;
      return (m && files[m]) || null;
    },
  };
});

const { SceneManager } = await import('../src/core/SceneManager');
const { TriggerSystem } = await import('../src/core/Triggers');

/** A fade that arrives at once, recording every level asked for (seconds 0 = cut). */
function fakeFade() {
  const log: string[] = [];
  const fade = {
    level: 0,
    to: vi.fn(async (level: number, seconds: number) => {
      fade.level = level;
      log.push(`${level}/${seconds}`);
      return true;
    }),
    cut: (level: number) => {
      fade.level = level;
      log.push(`${level}/cut`);
    },
  };
  return { fade, log };
}

function setup() {
  loaded.length = 0;
  spawns.length = 0;
  const scenes: ScenesData = {
    startScene: 'start',
    order: [],
    scenes: Object.fromEntries(
      ['start', 'good', 'other', 'broken', 'p1'].map((id) => [id, { title: id, module: id === 'p1' ? null : id, next: null }]),
    ),
  };
  const { fade, log } = fakeFade();
  const ctx = {
    data: { scenes },
    systems: [],
    events: { emit: vi.fn() },
    fade,
    save: { write: vi.fn() },
    objectives: { restore: vi.fn() },
    renderer: { webgl: { compile: vi.fn() } },
    activeCamera: {},
    player: { camera: {} },
  } as unknown as GameContext;
  return { sm: new SceneManager(ctx), fade, fadeLog: log, ctx };
}

describe('SceneManager', () => {
  it('queues a request made while loading instead of dropping it', async () => {
    const { sm } = setup();
    const first = sm.goTo('good');
    void sm.goTo('other'); // arrives mid-load
    await first;
    expect(loaded).toEqual(['good', 'other']);
    expect(sm.current?.id).toBe('other');
  });

  it('keeps only the latest pending request', async () => {
    const { sm } = setup();
    const first = sm.goTo('good');
    void sm.goTo('other');
    void sm.goTo('start');
    await first;
    expect(loaded).toEqual(['good', 'start']);
  });

  it('a scene that fails to load falls back to the start scene and lifts the fade', async () => {
    const { sm, fade } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await sm.goTo('broken');
    expect(sm.current?.id).toBe('start');
    expect(fade.level).toBe(0);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
    warn.mockRestore();
  });

  it('a scene with no file yet (p1) falls back to the start scene from an empty screen', async () => {
    const { sm } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await sm.goTo('p1');
    expect(sm.current?.id).toBe('start');
    expect(sm.has('p1')).toBe(false);
    warn.mockRestore();
  });

  it('a scene with no file yet keeps the current scene when one is playing', async () => {
    const { sm } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await sm.goTo('good');
    await sm.goTo('p1');
    expect(sm.current?.id).toBe('good');
    warn.mockRestore();
  });

  it('fades: a hard cut to black from an empty screen, a timed fade out from a scene, a timed fade in after', async () => {
    const { sm, fadeLog } = setup();
    await sm.goTo('good');
    expect(fadeLog).toEqual(['1/cut', '0/0.8']);
    fadeLog.length = 0;
    await sm.goTo('other', { fadeOut: 0.25, fadeIn: 0 });
    expect(fadeLog).toEqual(['1/0.25', '0/0']);
  });

  it('auto-saves only when the entry asks for it (player-started), never on a plain load', async () => {
    const { sm, ctx } = setup();
    await sm.goTo('good'); // boot / title backdrop / ?scene=
    expect(ctx.save.write).not.toHaveBeenCalled();
    await sm.goTo('other', { autosave: true, spawn: 'porch' });
    expect(ctx.save.write).toHaveBeenCalledWith({ scene: 'other', spawn: 'porch' });
    expect(spawns.at(-1)).toBe('porch');
  });

  it('a restore enters at the saved spawn and checkpoint, puts the saved objective back, and does not save', async () => {
    const { sm, ctx } = setup();
    await sm.goTo('good', { spawn: 'alley', checkpoint: 'chase_b', objective: 'run', restored: true });
    expect(spawns.at(-1)).toBe('alley');
    expect(sm.entry).toEqual({ id: 'good', spawn: 'alley', checkpoint: 'chase_b', restored: true });
    expect(ctx.objectives.restore).toHaveBeenCalledWith('run');
    expect(ctx.save.write).not.toHaveBeenCalled();
    await sm.goTo('other');
    expect(sm.entry).toEqual({ id: 'other', spawn: 'default', checkpoint: null, restored: false });
  });

  it('request() waits for flush(): the scene is never exited mid-frame', async () => {
    const { sm } = setup();
    await sm.goTo('good');
    const done = sm.request('other');
    expect(sm.changePending).toBe(true);
    expect(sm.current?.id).toBe('good'); // still up until the frame ends
    sm.flush();
    await done;
    expect(sm.current?.id).toBe('other');
    expect(sm.changePending).toBe(false);
  });
});

describe('scene change from a trigger (review repro: exit door overlapping a dialogue zone)', () => {
  it('no trigger of the old scene fires after its scene action, and nothing plays into the next scene', async () => {
    const events = new EventBus<GameEvents>();
    const flags = new Flags(events);
    const triggers = new TriggerSystem();
    const dialogue = { play: vi.fn(async () => true), onSceneExit: vi.fn() };
    const { fade } = fakeFade();
    const ctx = {
      events,
      flags,
      fade,
      player: { position: new THREE.Vector3(0, 0, 0), camera: {} },
      data: { scenes: { startScene: 'start', order: [], scenes: { start: { module: 'start' }, good: { module: 'good' } } } },
      save: { write: vi.fn() },
      objectives: { restore: vi.fn() },
      renderer: { webgl: { compile() {} } },
      activeCamera: {},
      dialogue,
    } as unknown as GameContext;
    (ctx as unknown as { systems: unknown[] }).systems = [triggers, dialogue];
    triggers.init(ctx);
    const sm = new SceneManager(ctx);
    (ctx as unknown as { scenes: unknown }).scenes = sm;
    const defs: TriggerDef[] = [
      { id: 'exit_door', shape: 'box', pos: [0, 1, 0], size: [2, 2, 2], actions: [{ do: 'scene', id: 'good' }] },
      { id: 'line_zone', shape: 'box', pos: [0, 1, 0], size: [4, 2, 4], actions: [{ do: 'dialogue', sequence: 'a_line' }] },
    ];
    const sceneA = { id: 'start', scene: {}, def: { triggers: defs }, enter() {}, update() {}, exit() {}, dispose() {} };
    sm.current = sceneA as never;
    triggers.onSceneEnter(sceneA as never);
    const fired: string[] = [];
    events.on('trigger:enter', (p) => fired.push(`${p.id}@${sm.current?.id ?? 'null'}`));

    triggers.update(1 / 60, ctx); // the frame: exit_door fires and asks for the scene
    expect(fired).toEqual(['exit_door@start']);
    expect(dialogue.play).not.toHaveBeenCalled();
    expect(sm.current?.id).toBe('start'); // not exited inside the trigger loop

    sm.flush(); // end of frame (Game.tick)
    await vi.waitFor(() => expect(sm.current?.id).toBe('good'));
    expect(dialogue.onSceneExit).toHaveBeenCalledTimes(1);
    expect(dialogue.play).not.toHaveBeenCalled();
    expect(ctx.save.write).toHaveBeenCalledWith({ scene: 'good', spawn: undefined }); // walked through a door: auto-save
  });
});
