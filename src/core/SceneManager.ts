import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';
import { sceneRegistry } from '../scenes';

/**
 * Loads one scene at a time (each scene file is its own chunk), runs
 * enter/exit hooks on every system, and auto-saves at scene start.
 */
export class SceneManager {
  current: GameScene | null = null;
  private loading = false;

  constructor(private ctx: GameContext) {}

  has(id: string): boolean {
    return id in sceneRegistry;
  }

  async goTo(id: string, spawnId?: string): Promise<void> {
    if (this.loading) return;
    const loader = sceneRegistry[id];
    if (!loader) {
      console.warn(`[scenes] no scene file for "${id}" yet`);
      return;
    }
    this.loading = true;
    const ctx = this.ctx;
    try {
      ctx.hud.setFade(1);
      if (this.current) {
        const old = this.current;
        for (const s of ctx.systems) s.onSceneExit?.(old, ctx);
        old.exit(ctx);
        ctx.events.emit('scene:exit', { id: old.id });
        old.dispose();
        this.current = null;
      }
      const mod = await loader();
      const scene = new mod.default(ctx);
      await scene.load(ctx);
      this.current = scene;
      scene.enter(ctx, spawnId);
      for (const s of ctx.systems) s.onSceneEnter?.(scene, ctx);
      ctx.events.emit('scene:enter', { id });
      ctx.save.write(id);
      // compile shaders up front to avoid a hitch on first view
      ctx.renderer.webgl.compile(scene.scene, ctx.player.camera);
      ctx.hud.setFade(0);
    } finally {
      this.loading = false;
    }
  }

  update(dt: number): void {
    this.current?.update(dt, this.ctx);
  }
}
