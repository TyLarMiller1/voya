import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';

/**
 * One short objective line at the top-left, shown for a few seconds when it
 * changes. PHASE 2 adds "press Tab to show again" polish and save/restore.
 */
export class ObjectiveSystem implements System {
  current: string | null = null;
  private ctx!: GameContext;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  onSceneEnter(scene: GameScene): void {
    if (scene.def.objective) this.set(scene.def.objective);
  }

  set(id: string): void {
    if (!this.ctx.data.objectives.objectives[id]) {
      console.warn(`[objectives] unknown objective "${id}"`);
      return;
    }
    this.current = id;
    this.ctx.events.emit('objective:set', { id });
    this.show();
  }

  show(): void {
    if (!this.current) return;
    const o = this.ctx.data.objectives;
    this.ctx.hud.showObjective(o.objectives[this.current].text, o.displaySeconds);
  }

  update(_dt: number, ctx: GameContext): void {
    if (ctx.input.wasPressed('objective')) this.show();
  }
}
