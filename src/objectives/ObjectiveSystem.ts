import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';

/**
 * One short objective line at the top-left, shown for a few seconds when it
 * changes and again when the player presses Tab (Select).
 *
 * Scope: an objective belongs to the scene it was set in. Leaving a scene
 * clears it (and its line on screen); the next scene's own objective
 * (scenes.json "objective"; absent or null = none) is set on entry, and a
 * save restores the one of the moment it was written (restore(), applied
 * after the scene's own). So the auto-save written on entry stores the new
 * scene's objective, never the previous scene's.
 */
export class ObjectiveSystem implements System {
  current: string | null = null;
  private ctx!: GameContext;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  /**
   * After the scene's enter() by design: the scene's scenes.json objective overwrites one set in
   * enter() (a scene that wants another objective at its start sets it after a wait, or in data).
   */
  onSceneEnter(scene: GameScene): void {
    if (scene.def.objective) this.set(scene.def.objective);
  }

  onSceneExit(): void {
    this.clear();
  }

  /** Set the objective; `quiet` leaves out the objective cue (AudioSystem's `ui.objective`). */
  set(id: string, opts?: { quiet?: boolean }): void {
    if (!this.ctx.data.objectives.objectives[id]) {
      console.warn(`[objectives] unknown objective "${id}"`);
      return;
    }
    this.current = id;
    this.ctx.events.emit('objective:set', { id, quiet: opts?.quiet === true });
    this.show();
  }

  /** No objective (the line on screen goes too). */
  clear(): void {
    this.current = null;
    this.ctx.hud.clearObjective();
  }

  /** Put back a saved objective (null = none), over the scene's own. */
  restore(id: string | null): void {
    if (id === null) {
      this.clear();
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
