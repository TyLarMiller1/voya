import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';

/**
 * One short objective line at the top-right. It stays on screen for as long as there is an
 * objective (Settings objectiveShown, on by default: the owner's Phase 8 direction), hidden only
 * by a cutscene or a framed shot; the Objective key (Tab / Select) switches it off and on. Off,
 * it shows for `displaySeconds` when it changes, then steps out.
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

  /**
   * The Objective key (Tab / Select) switches the line on and off: it is Settings objectiveShown
   * (the SETTINGS row OBJECTIVE ON SCREEN), so the choice is kept. On: the line comes back and
   * stays; off: it steps out, and a new objective still shows for `displaySeconds`.
   */
  update(_dt: number, ctx: GameContext): void {
    if (!ctx.input.wasPressed('objective')) return;
    ctx.settings.set('objectiveShown', !ctx.settings.get('objectiveShown'));
  }
}
