import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';

/**
 * One short objective line at the top-left, shown for a few seconds when it
 * changes and again when the player presses Tab (Select). A scene's own
 * objective (scenes.json "objective") is set on entry; a save restores the
 * one of the moment it was written (restore()).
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

  /** Put back a saved objective (null = none), over the scene's own. */
  restore(id: string | null): void {
    if (id === null) {
      this.current = null;
      return;
    }
    this.set(id);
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
