import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';

export type { Vec3Tuple, Surface } from '../data/schema';

export type GameState = 'boot' | 'menu' | 'playing' | 'paused' | 'cutscene' | 'ended';

/** Every gameplay system implements the parts of this it needs. */
export interface System {
  init?(ctx: GameContext): void | Promise<void>;
  update?(dt: number, ctx: GameContext): void;
  onSceneEnter?(scene: GameScene, ctx: GameContext): void;
  onSceneExit?(scene: GameScene, ctx: GameContext): void;
}
