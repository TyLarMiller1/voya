import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { GameContext } from '../src/core/Game';
import type { ScenesData, TriggerDef } from '../src/data/schema';
import { EventBus } from '../src/core/EventBus';
import { Flags } from '../src/core/Flags';
import { InputLocks } from '../src/core/Input';
import type { GameEvents } from '../src/core/events';

/** Fake scene files: 'good' loads after a tick, 'broken' throws in load(). */
const loaded: string[] = [];
/** Spawn each fake scene was entered at. */
const spawns: string[] = [];
/** Called from every fake scene's enter() (a test sets it to act like scene code). */
const hooks: { onEnter: ((ctx: GameContext, id: string) => void) | null } = { onEnter: null };
/** Fetch failures left for the 'flaky' chunk (each call of its loader spends one); 'gone' always fails. */
const fetches = { flakyFails: 0, calls: 0 };
vi.mock('../src/scenes', () => {
  const make = (id: string, fail = false) =>
    class {
      id = id;
      scene = {};
      def: Record<string, unknown>;
      constructor(ctx: GameContext) {
        // like BaseScene: the scene's own scenes.json entry
        this.def = (ctx?.data?.scenes?.scenes[id] as unknown as Record<string, unknown>) ?? {};
      }
      async load() {
        await new Promise((r) => setTimeout(r, 5));
        if (fail) throw new Error('boom');
      }
      enter(ctx: GameContext, spawn: string) {
        loaded.push(id);
        spawns.push(spawn);
        hooks.onEnter?.(ctx, id);
      }
      update() {}
      exit() {}
      dispose() {}
    };
  const files: Record<string, () => Promise<{ default: unknown }>> = {
    start: async () => ({ default: make('start') }),
    good: async () => ({ default: make('good') }),
    other: async () => ({ default: make('other') }),
    slow: async () => ({ default: make('slow') }),
    broken: async () => ({ default: make('broken', true) }),
    flaky: async () => {
      fetches.calls++;
      if (fetches.flakyFails-- > 0) throw new TypeError('Failed to fetch dynamically imported module');
      return { default: make('flaky') };
    },
    gone: async () => {
      fetches.calls++;
      throw new TypeError('Failed to fetch dynamically imported module');
    },
    // a real BaseScene (scene lifetime: alive, signal, wait, requestScene)
    based: async () => {
      const { BaseScene } = await import('../src/core/BaseScene');
      return {
        default: class extends BaseScene {
          constructor(ctx: GameContext) {
            super('based', ctx);
          }
          async load() {}
        },
      };
    },
  };
  return {
    sceneLoader: (scenes: ScenesData, id: string) => {
      const m = scenes.scenes[id]?.module;
      return (m && files[m]) || null;
    },
  };
});

const { SceneManager } = await import('../src/core/SceneManager');
const { DEFAULT_TUNING } = await import('../src/player/PlayerController');
const { TriggerSystem } = await import('../src/core/Triggers');

/** A fade that arrives at once, recording every level asked for (seconds 0 = cut); counts changes like Fade. Holds wait for dropHolds / tick. */
function fakeFade() {
  const log: string[] = [];
  const holds: ((ok: boolean) => void)[] = [];
  const fade = {
    level: 0,
    changes: 0,
    holds,
    hold: (_s: number) => new Promise<boolean>((r) => holds.push(r)),
    /** Every hold elapses (as if its game time passed). */
    tick: () => holds.splice(0).forEach((r) => r(true)),
    dropHolds: vi.fn(() => holds.splice(0).forEach((r) => r(false))),
    to: vi.fn(async (level: number, seconds: number) => {
      fade.level = level;
      fade.changes++;
      log.push(`${level}/${seconds}`);
      return true;
    }),
    cut: (level: number) => {
      fade.level = level;
      fade.changes++;
      log.push(`${level}/cut`);
    },
  };
  return { fade, log };
}

/** Player and input as a scene may leave them (Phase 3+ scenes change these). */
function fakePlayerInput() {
  const camera = { name: 'player-camera' };
  const player = { camera, controlsCamera: true, tuning: { ...DEFAULT_TUNING }, position: new THREE.Vector3(), setWorld() {}, teleport() {} };
  const locks = new InputLocks();
  const input = {
    moveScale: 1,
    lookScale: 1,
    locks,
    lock: (owner: string, what?: { move?: boolean; look?: boolean }) => locks.lock(owner, what),
    unlock: (owner: string) => locks.unlock(owner),
    clearLocks: () => locks.clear(),
    get enabled(): [boolean, boolean] {
      return [locks.move, locks.look];
    },
  };
  return { player, input };
}

function setup() {
  loaded.length = 0;
  spawns.length = 0;
  hooks.onEnter = null;
  const scenes: ScenesData = {
    startScene: 'start',
    order: [],
    scenes: Object.fromEntries(
      ['start', 'good', 'other', 'broken', 'p1', 'slow', 'based', 'flaky', 'gone'].map((id) => [id, { title: id, module: id === 'p1' ? null : id }]),
    ),
  };
  // 'slow' (scenes.json fades): fades in over 3 s and leaves with a hard cut
  Object.assign(scenes.scenes.slow, { fadeIn: 3, fadeOut: 0 });
  const { fade, log } = fakeFade();
  const { player, input } = fakePlayerInput();
  const ctx = {
    state: 'playing',
    data: { scenes },
    systems: [],
    events: { emit: vi.fn() },
    fade,
    save: { write: vi.fn() },
    objectives: { restore: vi.fn() },
    renderer: { webgl: { compile: vi.fn() }, resetPost: vi.fn() },
    activeCamera: player.camera,
    player,
    input,
  } as unknown as GameContext;
  return { sm: new SceneManager(ctx), fade, fadeLog: log, ctx, player, input };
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

  it('a throw while the old scene exits (its exit() or a system onSceneExit) still enters the next scene and lifts the fade', async () => {
    const { sm, fade, ctx, input } = setup();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const later = vi.fn();
    (ctx as unknown as { systems: unknown[] }).systems = [
      { onSceneExit: () => { throw new Error('system exit boom'); } },
      { onSceneExit: later },
    ];
    await sm.goTo('good');
    (sm.current as unknown as { exit: () => void }).exit = () => { throw new Error('scene exit boom'); };
    input.lock('cutscene:x');
    await sm.goTo('other');
    expect(sm.current?.id).toBe('other');
    expect(later).toHaveBeenCalled(); // the next system's onSceneExit still ran
    expect(input.enabled).toEqual([true, true]); // resetSceneState still ran
    expect(fade.level).toBe(0);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it('a scene with no file yet (p1) falls back to the start scene from an empty screen', async () => {
    const { sm } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await sm.goTo('p1');
    expect(sm.current?.id).toBe('start');
    expect(sm.has('p1')).toBe(false);
    warn.mockRestore();
  });

  describe('production (no devFallback): never the test room (ENG r4 #1)', () => {
    const quiet = () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      return () => {
        err.mockRestore();
        warn.mockRestore();
      };
    };
    const prod = () => {
      const t = setup();
      t.sm.devFallback = false;
      const missing = vi.fn();
      const failed = vi.fn();
      t.sm.onMissing = missing;
      t.sm.onLoadFailed = failed;
      fetches.calls = 0;
      fetches.flakyFails = 0;
      return { ...t, missing, failed };
    };

    it('a chunk that fails to fetch once is fetched again and the scene enters', async () => {
      const restore = quiet();
      const { sm, failed } = prod();
      fetches.flakyFails = 1;
      await sm.goTo('flaky');
      expect(fetches.calls).toBe(2);
      expect(sm.current?.id).toBe('flaky');
      expect(failed).not.toHaveBeenCalled();
      restore();
    });

    it('a chunk that fails twice shows the load-failure card over black and saves where the player was going', async () => {
      const restore = quiet();
      const { sm, failed, ctx, fade } = prod();
      await sm.goTo('gone', { autosave: true, spawn: 'door' });
      expect(fetches.calls).toBe(2);
      expect(sm.current).toBeNull();
      expect(loaded).not.toContain('start');
      expect(fade.level).toBe(1);
      expect(failed).toHaveBeenCalledWith('gone', expect.objectContaining({ fetchFailed: true }));
      expect(ctx.save.write).toHaveBeenCalledWith({ scene: 'gone', spawn: 'door' });
      restore();
    });

    it('a scene that throws while it is built shows the card but writes no save', async () => {
      const restore = quiet();
      const { sm, failed, ctx } = prod();
      await sm.goTo('broken', { autosave: true });
      expect(sm.current).toBeNull();
      expect(failed).toHaveBeenCalledWith('broken', expect.objectContaining({ fetchFailed: false }));
      expect(ctx.save.write).not.toHaveBeenCalled();
      restore();
    });

    it('an unknown scene or one with no file goes to the title (onMissing), not the start scene', async () => {
      const restore = quiet();
      const { sm, missing } = prod();
      await sm.goTo('p1');
      await sm.goTo('no_such_scene');
      expect(missing).toHaveBeenCalledTimes(2);
      expect(loaded).not.toContain('start');
      restore();
    });

    it('a scene with no file asked for over the title backdrop goes to the title, never staying in the backdrop (ENG r6 #1)', async () => {
      const restore = quiet();
      const { sm, missing } = prod();
      await sm.goTo('good', { backdrop: true });
      await sm.goTo('p1', { restored: true });
      expect(missing).toHaveBeenCalledWith('p1', expect.stringContaining('no scene file'));
      // a played scene still keeps playing
      await sm.goTo('other');
      await sm.goTo('p1');
      expect(sm.current?.id).toBe('other');
      expect(missing).toHaveBeenCalledTimes(1);
      restore();
    });
  });

  it('nextInOrder skips scenes with no file yet and ends with null', () => {
    const { sm, ctx } = setup();
    ctx.data.scenes.order = ['start', 'p1', 'good', 'other'];
    expect(sm.nextInOrder('start')).toBe('good');
    expect(sm.nextInOrder('good')).toBe('other');
    expect(sm.nextInOrder('other')).toBeNull();
    expect(sm.nextInOrder('based')).toBeNull();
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

  it('scenes.json fadeIn / fadeOut are the defaults; a goTo option wins over them', async () => {
    const { sm, fadeLog } = setup();
    await sm.goTo('slow');
    expect(fadeLog).toEqual(['1/cut', '0/3']);
    fadeLog.length = 0;
    await sm.goTo('good'); // leaving 'slow': its fadeOut 0 is a hard cut
    expect(fadeLog).toEqual(['1/cut', '0/0.8']);
    fadeLog.length = 0;
    await sm.goTo('slow', { fadeIn: 0.5 });
    expect(fadeLog.at(-1)).toBe('0/0.5');
  });

  it('a scene can start black: if it takes the fade over in enter(), SceneManager does not fade in', async () => {
    const { sm, fade, fadeLog } = setup();
    hooks.onEnter = (ctx, id) => {
      if (id === 'other') ctx.fade.cut(1); // e.g. P.1 opens on black, then fades in on its own cue
    };
    await sm.goTo('good');
    expect(fade.level).toBe(0);
    fadeLog.length = 0;
    await sm.goTo('other');
    expect(fade.level).toBe(1);
    expect(fadeLog).toEqual(['1/0.6', '1/cut']); // the fade-out, the scene's own cut; no fade-in
    // a scene that fades in its own way keeps its timing
    hooks.onEnter = (ctx) => void ctx.fade.to(0, 4);
    fadeLog.length = 0;
    await sm.goTo('good');
    expect(fadeLog).toEqual(['1/0.6', '0/4']);
  });

  it('scene-scoped engine state is reset on exit: camera, camera control, tuning, input lock and scales', async () => {
    const { sm, ctx, player, input } = setup();
    let seen: unknown = null;
    hooks.onEnter = (c, id) => {
      if (id === 'good') {
        // a scene that plays with everything (P.1 young Leah, 1.6 slow lock, a cutscene camera)
        c.activeCamera = { name: 'cutscene-camera' } as never;
        c.player.controlsCamera = false;
        Object.assign(c.player.tuning, { walk: 0.4, eyeStand: 1.15 });
        c.input.lock('cutscene');
        c.input.lock('scene', { look: false });
        c.input.moveScale = 0.2;
        c.input.lookScale = 0.3;
      } else seen = { cam: c.activeCamera, controls: c.player.controlsCamera, walk: c.player.tuning.walk, eye: c.player.tuning.eyeStand, enabled: [...input.enabled], move: c.input.moveScale, look: c.input.lookScale };
    };
    const tuningObject = player.tuning;
    await sm.goTo('good');
    expect(ctx.activeCamera).not.toBe(player.camera);
    await sm.goTo('other');
    // the next scene enters with the defaults
    expect(seen).toEqual({ cam: player.camera, controls: true, walk: DEFAULT_TUNING.walk, eye: DEFAULT_TUNING.eyeStand, enabled: [true, true], move: 1, look: 1 });
    expect(player.tuning).toBe(tuningObject); // assigned in place, not replaced
    expect(player.tuning).toEqual(DEFAULT_TUNING);
    expect(input.locks.owners).toEqual([]); // every owner's lock released
    expect(ctx.renderer.resetPost).toHaveBeenCalled(); // post state back to defaults
  });

  it('cancel(): a load in flight never enters (no auto-save) and the next goTo wins; a request waiting for flush resolves', async () => {
    const { sm, ctx } = setup();
    const doomed = sm.goTo('good', { autosave: true });
    sm.cancel();
    const title = sm.goTo('start', { backdrop: true });
    await Promise.all([doomed, title]);
    expect(loaded).toEqual(['start']); // 'good' loaded its file but never entered
    expect(ctx.save.write).not.toHaveBeenCalled();
    expect(sm.entry?.backdrop).toBe(true);
    const req = sm.request('other', { autosave: true });
    sm.cancel();
    await req; // resolves, nothing pending
    sm.flush();
    expect(sm.changePending).toBe(false);
    expect(sm.current?.id).toBe('start');
  });

  it('entry carries backdrop and the fired triggers of a restored checkpoint (only when restored)', async () => {
    const { sm } = setup();
    await sm.goTo('good', { fired: ['a'] });
    expect(sm.entry).toMatchObject({ id: 'good', restored: false, fired: [], backdrop: false });
    await sm.goTo('other', { restored: true, checkpoint: 'cp', fired: ['a', 'b'] });
    expect(sm.entry).toMatchObject({ restored: true, checkpoint: 'cp', fired: ['a', 'b'] });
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
    expect(sm.entry).toEqual({ id: 'good', spawn: 'alley', checkpoint: 'chase_b', restored: true, fired: [], backdrop: false });
    expect(ctx.objectives.restore).toHaveBeenCalledWith('run');
    expect(ctx.save.write).not.toHaveBeenCalled();
    await sm.goTo('other');
    expect(sm.entry).toEqual({ id: 'other', spawn: 'default', checkpoint: null, restored: false, fired: [], backdrop: false });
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

  it('request() outside play (title card, QUIT TO TITLE) is ignored: a stale continuation never loads or saves (review p1/p4)', async () => {
    const { sm, ctx } = setup();
    await sm.goTo('good');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // toTitle: state 'menu', the backdrop goes up
    ctx.state = 'menu';
    await sm.goTo('start', { backdrop: true });
    // a scene script's fade.hold(1).then(() => request(..., { autosave: true })) resolves now
    await sm.request('other', { autosave: true });
    sm.flush();
    expect(sm.changePending).toBe(false);
    expect(loaded).toEqual(['good', 'start']);
    expect(sm.entry?.backdrop).toBe(true);
    expect(ctx.save.write).not.toHaveBeenCalled();
    // a request made in play but flushed after play ended is dropped too
    ctx.state = 'playing';
    const late = sm.request('other', { autosave: true });
    ctx.state = 'menu';
    sm.flush();
    await late;
    expect(sm.current?.id).toBe('start');
    expect(ctx.save.write).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    // paused and cutscene still accept (a cutscene's scene cut, a restart from the pause flow)
    ctx.state = 'cutscene';
    const cut = sm.request('other');
    sm.flush();
    await cut;
    expect(sm.current?.id).toBe('other');
  });

  it('scene lifetime: wait() resolves true on time, false once the scene exits; requestScene from an exited scene is dropped', async () => {
    const { sm, fade, ctx } = setup();
    (ctx as unknown as { scenes: unknown }).scenes = sm;
    await sm.goTo('based');
    type Lifetime = { alive: boolean; signal: AbortSignal; wait(s: number): Promise<boolean>; requestScene(id: string, o?: object): Promise<void> };
    const scene = sm.current as unknown as Lifetime;
    expect(scene.alive).toBe(true);
    const onTime = scene.wait(1);
    fade.tick();
    expect(await onTime).toBe(true);

    const late = scene.wait(5);
    const hold = fade.hold(5); // a raw ctx.fade.hold from the same scene
    let aborted = false;
    scene.signal.addEventListener('abort', () => (aborted = true));
    await sm.goTo('good'); // the scene exits
    expect(await late).toBe(false);
    expect(await hold).toBe(false);
    expect(fade.dropHolds).toHaveBeenCalled();
    expect(scene.alive).toBe(false);
    expect(aborted).toBe(true);
    expect(await scene.wait(1)).toBe(false); // already gone: at once

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await scene.requestScene('other', { autosave: true });
    sm.flush();
    expect(sm.changePending).toBe(false);
    expect(sm.current?.id).toBe('good');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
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
      state: 'playing',
      events,
      flags,
      fade,
      ...fakePlayerInput(),
      data: { scenes: { startScene: 'start', order: [], scenes: { start: { module: 'start' }, good: { module: 'good' } } } },
      save: { write: vi.fn() },
      objectives: { restore: vi.fn() },
      renderer: { webgl: { compile() {} }, resetPost() {} },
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
    sm.current = sceneA as unknown as typeof sm.current;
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

describe("SceneManager: the room's audio is the scene's (ENG r3 #5)", () => {
  it("applies scenes.json roomTone / reverb before the scene's enter() and resets the room after every exit", async () => {
    const { sm, ctx } = setup();
    const log: string[] = [];
    Object.assign(ctx.data.scenes.scenes.good, { roomTone: 0.35, reverb: 'street' });
    (ctx as unknown as { audio: unknown }).audio = {
      enterSceneAudio: (def: { roomTone?: number; reverb?: string }) => log.push(`enter ${def.roomTone ?? 1} ${def.reverb ?? 'default'}`),
      resetSceneAudio: () => log.push('reset'),
    };
    hooks.onEnter = (_c, id) => log.push(`scene.enter ${id}`);
    try {
      await sm.goTo('good');
      await sm.goTo('other');
    } finally {
      hooks.onEnter = null;
    }
    expect(log).toEqual(['enter 0.35 street', 'scene.enter good', 'reset', 'enter 1 default', 'scene.enter other']);
  });
});
