import type { GameContext } from './Game';
import type { GameScene } from './BaseScene';

export type { Vec3Tuple, Surface } from '../data/schema';

export type GameState = 'boot' | 'menu' | 'playing' | 'paused' | 'cutscene' | 'ended';

/** Every gameplay system implements the parts of this it needs. */
export interface System {
  init?(ctx: GameContext): void | Promise<void>;
  update?(dt: number, ctx: GameContext): void;
  /**
   * The scene's own starting state (its scenes.json row), applied BEFORE the scene's enter(), so
   * whatever enter() then sets (a checkpoint restore switching the suit on, a scare target) wins.
   * SceneManager calls it after enterSceneAudio, before scene.enter.
   */
  /**
   * Asset ids this system needs loaded with scene `id` (SceneManager preloads them with the
   * scene's own `assets`, under the load's black): DialogueSystem's voice lines.
   */
  sceneAssets?(id: string, ctx: GameContext): string[];
  prepareScene?(scene: GameScene, ctx: GameContext): void;
  /** After the scene's enter(): only work that must follow it (it may overwrite what enter() set). */
  onSceneEnter?(scene: GameScene, ctx: GameContext): void;
  onSceneExit?(scene: GameScene, ctx: GameContext): void;
}
