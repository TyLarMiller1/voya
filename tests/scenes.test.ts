import { describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../src/core/Game';
import type { ScenesData } from '../src/data/schema';

/** Fake scene files: 'good' loads after a tick, 'broken' throws in load(). */
const loaded: string[] = [];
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
      enter() {
        loaded.push(id);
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

function setup() {
  loaded.length = 0;
  const scenes: ScenesData = {
    startScene: 'start',
    order: [],
    scenes: Object.fromEntries(
      ['start', 'good', 'other', 'broken', 'p1'].map((id) => [id, { title: id, module: id === 'p1' ? null : id, next: null }]),
    ),
  };
  const fades: number[] = [];
  const ctx = {
    data: { scenes },
    systems: [],
    events: { emit: vi.fn() },
    hud: { setFade: (v: number) => fades.push(v) },
    save: { write: vi.fn() },
    renderer: { webgl: { compile: vi.fn() } },
    activeCamera: {},
    player: { camera: {} },
  } as unknown as GameContext;
  return { sm: new SceneManager(ctx), fades };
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
    const { sm, fades } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await sm.goTo('broken');
    expect(sm.current?.id).toBe('start');
    expect(fades.at(-1)).toBe(0);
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
});
