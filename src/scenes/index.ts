import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { ScenesData } from '../data/schema';

export type SceneModule = { default: new (ctx: GameContext) => GameScene };
export type SceneLoader = () => Promise<SceneModule>;

/**
 * One file per scene, found automatically: every `src/scenes/<name>.ts`
 * (except this file) is its own lazy-loaded chunk, keyed by file name.
 * scenes.json links a scene id to its file with `"module": "<name>"`, so
 * adding a scene is: write the file, set `module`. Nothing to register here.
 */
const files = import.meta.glob<SceneModule>(['./*.ts', '!./index.ts']);

export const sceneModules: Record<string, SceneLoader> = Object.fromEntries(
  Object.entries(files).map(([path, load]) => [path.replace(/^\.\/(.+)\.ts$/, '$1'), load]),
);

/** Module (file) names that exist, for the data validator. */
export const sceneModuleNames = (): string[] => Object.keys(sceneModules);

/** Loader for a scene id, or null when the id is unknown or has no module file yet. */
export function sceneLoader(scenes: ScenesData, id: string): SceneLoader | null {
  const mod = scenes.scenes[id]?.module;
  return (mod && sceneModules[mod]) || null;
}
