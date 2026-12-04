import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';
import { sceneLoader } from '../scenes';

interface SceneRequest {
  id: string;
  spawnId?: string;
}

/**
 * Loads one scene at a time (each scene file is its own chunk), preloads the
 * scene's declared `assets`, runs enter/exit hooks on every system, and
 * auto-saves at scene start.
 *
 * - A goTo() that arrives while a scene is loading is not dropped: the latest
 *   one is kept and runs as soon as the current load finishes (a cutscene
 *   that ends on a scene change during a load still gets there).
 * - A scene that is unknown, has no module yet, or fails to load never leaves
 *   a black screen: the error is logged, the fade is lifted, and the game
 *   falls back to scenes.json `startScene`.
 */
export class SceneManager {
  current: GameScene | null = null;
  private loading = false;
  private pending: SceneRequest | null = null;
  private busy: Promise<void> = Promise.resolve();

  constructor(private ctx: GameContext) {}

  /** True if the id is in scenes.json and has a scene file. */
  has(id: string): boolean {
    return !!sceneLoader(this.ctx.data.scenes, id);
  }

  get isLoading(): boolean {
    return this.loading;
  }

  /**
   * Go to a scene. Resolves when the queue of requested scenes has settled
   * (so `await goTo(a)` during another load waits for `a` too).
   */
  goTo(id: string, spawnId?: string): Promise<void> {
    if (this.loading) {
      if (this.pending) console.warn(`[scenes] "${this.pending.id}" replaced by "${id}" before it loaded`);
      this.pending = { id, spawnId };
      return this.busy;
    }
    this.loading = true;
    this.busy = this.drain({ id, spawnId });
    return this.busy;
  }

  private async drain(first: SceneRequest): Promise<void> {
    try {
      let next: SceneRequest | null = first;
      while (next) {
        this.pending = null;
        await this.load(next.id, next.spawnId, true);
        next = this.pending;
      }
    } finally {
      this.loading = false;
    }
  }

  private async load(id: string, spawnId: string | undefined, allowFallback: boolean): Promise<void> {
    const ctx = this.ctx;
    const start = ctx.data.scenes.startScene;
    const fallback = async (why: string): Promise<void> => {
      if (allowFallback && id !== start) {
        console.warn(`[scenes] ${why}; going to "${start}" instead`);
        return this.load(start, undefined, false);
      }
      console.warn(`[scenes] ${why}`);
      ctx.hud.setFade(0);
    };

    const loader = sceneLoader(ctx.data.scenes, id);
    if (!loader) {
      const why = ctx.data.scenes.scenes[id] ? `scene "${id}" has no scene file yet` : `unknown scene "${id}"`;
      // keep playing the current scene if there is one; only an empty screen needs the fallback
      if (this.current) {
        console.warn(`[scenes] ${why}; staying in "${this.current.id}"`);
        return;
      }
      return fallback(why);
    }

    ctx.hud.setFade(1);
    this.exitCurrent();
    let scene: GameScene | null = null;
    try {
      const mod = await loader();
      scene = new mod.default(ctx);
      if (scene.assets?.length) await ctx.assets.preload([...scene.assets]);
      await scene.load(ctx);
      this.current = scene;
      scene.enter(ctx, spawnId);
      for (const s of ctx.systems) s.onSceneEnter?.(scene, ctx);
      ctx.events.emit('scene:enter', { id });
      ctx.save.write(id);
      // compile shaders up front to avoid a hitch on first view
      ctx.renderer.webgl.compile(scene.scene, ctx.activeCamera);
      ctx.hud.setFade(0);
    } catch (e) {
      console.error(`[scenes] could not load "${id}":`, e);
      if (scene) {
        try {
          if (this.current === scene) this.exitCurrent();
          else scene.dispose();
        } catch {
          /* half-built scene */
        }
      }
      this.current = null;
      return fallback(`scene "${id}" failed to load`);
    }
  }

  private exitCurrent(): void {
    const ctx = this.ctx;
    const old = this.current;
    if (!old) return;
    this.current = null;
    for (const s of ctx.systems) s.onSceneExit?.(old, ctx);
    old.exit(ctx);
    ctx.events.emit('scene:exit', { id: old.id });
    old.dispose();
  }

  update(dt: number): void {
    this.current?.update(dt, this.ctx);
  }
}
