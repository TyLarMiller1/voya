import type { GameContext } from '../core/Game';
import type { System } from '../core/types';

/**
 * PHASE 2: timeline player for cutscenes.json (camera shots, lines, sounds,
 * post/fade, actors), with locked input.
 */
export class CutsceneSystem implements System {
  playing: string | null = null;
  private ctx!: GameContext;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  async play(id: string): Promise<void> {
    if (!this.ctx.data.cutscenes.cutscenes[id]) {
      console.warn(`[cutscenes] unknown cutscene "${id}"`);
      return;
    }
    console.debug(`[cutscenes] (stub) play ${id}`);
  }

  skip(): void {
    // PHASE 2
  }
}
