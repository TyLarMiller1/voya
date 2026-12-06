import type { GameContext } from '../core/Game';
import type { System } from '../core/types';

/** One save slot in localStorage. */
export interface SaveData {
  v: 2;
  /** Scene to start in. */
  scene: string;
  /** Spawn id in that scene (scenes.json "spawns"); absent = "default". */
  spawn?: string;
  /** Checkpoint id when saved by a "checkpoint" action mid-scene (a chase restart point). */
  checkpoint?: string;
  /** Objective at the time of saving, restored over the scene's own (null = none; absent = the scene's own). */
  objective?: string | null;
  /** Checkpoint saves: ids of the scene's triggers that had fired (they stay fired on restore). */
  fired?: string[];
  flags: Record<string, boolean | number>;
  savedAt: number;
}

/** What a write names; flags and the current objective are added by SaveSystem. */
export interface SavePoint {
  scene: string;
  spawn?: string;
  checkpoint?: string;
}

const KEY = 'distortedLight.save.v1';

/**
 * Auto-save and checkpoints (localStorage). Main menu: Continue / New Game.
 *
 * - SceneManager writes when a player-started entry reaches a scene
 *   (goTo { autosave: true }): the scene start. Loading the page, the title
 *   backdrop, ?scene= and a context restore never write.
 * - A trigger's { "do": "checkpoint", "id": "...", "spawn": "..." } writes a
 *   mid-scene restart point: the same scene, that spawn, the objective of the
 *   moment, every flag and the triggers that have fired (restored as fired,
 *   so once / timer triggers before the checkpoint never replay).
 * - Only scenes listed in scenes.json "order" (the real game) are ever saved:
 *   test_room is not in it, so it is never a checkpoint. Data, not code.
 *   (`?testsave` lets the start scene save too, to try the flow in the test room.)
 * - restore() (Continue, or "caught: restart at the last checkpoint") puts the
 *   flags back and goes to the scene, spawn and objective of the save.
 */
export class SaveSystem implements System {
  private ctx!: GameContext;
  /**
   * `?testsave` (testing only): the start scene (the test room) saves too, so
   * the autosave, a checkpoint, QUIT TO TITLE and CONTINUE can be tried before
   * the story scenes exist. Without it the test room never touches the save.
   */
  testSaves = false;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.testSaves = typeof location !== 'undefined' && new URLSearchParams(location.search).has('testsave');
  }

  hasSave(): boolean {
    return this.load() !== null;
  }

  /**
   * The save, or null if there is none, it is corrupt, or nothing playable is left of it.
   * A save names a scene of scenes.json; whether that scene has a file in this build is
   * settled by resolveSaveScene (ENG r6 #1): a save outliving a deploy whose scene list
   * differs never drops the player into the title backdrop. See resolveSaveScene.
   */
  load(): SaveData | null {
    let raw: unknown;
    try {
      const s = localStorage.getItem(KEY);
      if (!s) return null;
      raw = JSON.parse(s);
    } catch {
      return null;
    }
    const data = this.ctx.data.scenes;
    const save = parseSave(raw, (id) => id in data.scenes);
    if (!save) return null;
    return resolveSaveScene(save, data.order, (id) => this.ctx.scenes.has(id));
  }

  /** True if this scene may be saved (it is part of the demo flow in scenes.json "order"). */
  canSave(scene: string): boolean {
    const s = this.ctx.data.scenes;
    // "end" is the end card: saving it would make CONTINUE open on "Thanks for playing"
    if (scene === 'end') return false;
    return s.order.includes(scene) || (this.testSaves && scene === s.startScene);
  }

  write(point: SavePoint): boolean {
    if (!this.canSave(point.scene)) return false;
    const data: SaveData = {
      v: 2,
      scene: point.scene,
      objective: this.ctx.objectives?.current ?? null,
      flags: this.ctx.flags.toJSON(),
      savedAt: Date.now(),
    };
    if (point.spawn) data.spawn = point.spawn;
    if (point.checkpoint) {
      data.checkpoint = point.checkpoint;
      const fired = this.ctx.triggers?.firedIds() ?? [];
      if (fired.length) data.fired = fired;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      this.ctx.events.emit('save:written', { scene: point.scene, checkpoint: point.checkpoint ?? null });
      return true;
    } catch {
      return false; /* storage full or blocked */
    }
  }

  /**
   * Continue / restart at the last checkpoint: flags back as saved, then the
   * saved scene at its spawn, with its objective. Never writes the save.
   * Resolves false if there is no save.
   */
  async restore(data: SaveData | null = this.load()): Promise<boolean> {
    if (!data) return false;
    const ctx = this.ctx;
    const opts = { spawn: data.spawn, checkpoint: data.checkpoint, objective: data.objective, restored: true, fired: data.fired };
    // During play (the chase's "caught: restart at the checkpoint") the change
    // goes through request(): it starts at the end of the frame, so the old
    // scene is never exited in the middle of the caller's update. The flags
    // are put back at that moment too, after the old scene's exit.
    if (ctx.state === 'playing' || ctx.state === 'cutscene') {
      const off = ctx.events.once('scene:exit', () => ctx.flags.load(data.flags));
      await ctx.scenes.request(data.scene, opts);
      off();
      return true;
    }
    ctx.flags.load(data.flags);
    await ctx.scenes.goTo(data.scene, opts);
    return true;
  }

  /**
   * The demo has been finished (the end screen): the save is cleared, so the title offers a
   * new game, never CONTINUE back into the last scene before the end (FEEL r1 #11). Chosen
   * over a "completed" mark: the demo has one path and nothing to carry into a second run,
   * and a cleared save is the state every other part of the flow already handles. The full
   * game (chapter select, NG+) would keep a completed mark here instead.
   */
  complete(): void {
    this.clear();
  }

  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Map a parsed save onto the scenes this build can play (pure; unit-tested; ENG r6 #1).
 *
 * - The saved scene has a scene file: the save as it is.
 * - It is in scenes.json "order" but has no file in this build (a save from a build with
 *   more scenes, or a scene pulled back out): CONTINUE goes to the nearest earlier scene
 *   in "order" that has a file, at its scene start: default spawn, that scene's own
 *   objective, no checkpoint and no fired triggers (they belong to the missing scene),
 *   the flags kept (progress the player made stays made). Chosen over hiding CONTINUE:
 *   the player keeps the furthest point this build can honestly put them at, and a
 *   scene start is the state every scene is built to enter from.
 * - Nothing earlier in "order" has a file (or the scene is not in "order" at all, or it is
 *   the end card, which is never written): null, so the title offers no CONTINUE.
 * A scene outside "order" that has a file (the test room, saved under `?testsave`) loads as saved.
 * Unreal: the save game's level name is checked against the packaged maps the same way.
 */
export function resolveSaveScene(save: SaveData, order: readonly string[], hasFile: (id: string) => boolean): SaveData | null {
  if (save.scene === 'end') return null; // never written (canSave): the end card is not a place to continue from
  if (hasFile(save.scene)) return save;
  const i = order.indexOf(save.scene);
  for (let k = i - 1; k >= 0; k--) {
    const id = order[k];
    if (id === 'end' || !hasFile(id)) continue;
    return { v: 2, scene: id, flags: save.flags, savedAt: save.savedAt };
  }
  return null;
}

/**
 * Validate stored save data (pure; unit-tested). Accepts the current v2 and
 * the scene-start-only v1 (read as a v2 with no spawn and no objective).
 */
export function parseSave(raw: unknown, sceneExists: (id: string) => boolean = () => true): SaveData | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  if ((d.v !== 1 && d.v !== 2) || typeof d.scene !== 'string' || !sceneExists(d.scene)) return null;
  const flags: Record<string, boolean | number> = {};
  if (d.flags && typeof d.flags === 'object' && !Array.isArray(d.flags)) {
    for (const [k, v] of Object.entries(d.flags as Record<string, unknown>)) if (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) flags[k] = v;
  }
  const out: SaveData = {
    v: 2,
    scene: d.scene,
    flags,
    savedAt: typeof d.savedAt === 'number' ? d.savedAt : 0,
  };
  if (typeof d.objective === 'string' || d.objective === null) out.objective = d.objective;
  if (typeof d.spawn === 'string' && d.spawn) out.spawn = d.spawn;
  if (typeof d.checkpoint === 'string' && d.checkpoint) out.checkpoint = d.checkpoint;
  if (out.checkpoint && Array.isArray(d.fired)) {
    const fired = d.fired.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64).slice(0, 256);
    if (fired.length) out.fired = fired;
  }
  return out;
}
