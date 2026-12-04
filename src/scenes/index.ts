import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';

export type SceneModule = { default: new (ctx: GameContext) => GameScene };

/**
 * One file per scene. Each is lazy-loaded as its own chunk.
 * Keys are the scene ids from /src/data/scenes.json.
 */
export const sceneRegistry: Record<string, () => Promise<SceneModule>> = {
  test_room: () => import('./testRoom'),
};
