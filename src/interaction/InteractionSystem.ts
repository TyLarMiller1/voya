import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { System } from '../core/types';
import type { InteractableDef } from '../data/schema';

/**
 * PHASE 2: look-at prompts within 2 m, examine lines, use actions.
 * Phase 1 stub: registers the scene's interactables so the data path is proven.
 */
export class InteractionSystem implements System {
  readonly items = new Map<string, InteractableDef>();

  onSceneEnter(scene: GameScene): void {
    this.clear();
    for (const def of scene.def.interactables ?? []) this.register(def);
  }

  register(def: InteractableDef): void {
    this.items.set(def.id, def);
  }

  clear(): void {
    this.items.clear();
  }

  update(_dt: number, _ctx: GameContext): void {
    // PHASE 2
  }
}
