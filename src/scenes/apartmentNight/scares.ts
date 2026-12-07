import type { GameContext } from '../../core/Game';

/**
 * The night scenes' bridge to the scare library (the shared contract: `ctx.scares`, src/scares,
 * data in src/data/scares.json, one entry per authored instance). A scene names its instances and
 * what they act on; when the library is in the build and has the instance, it plays it (once per
 * save, counted when `jump`); otherwise the scene's own staging runs (`local`), so the scene plays
 * the same either way and never waits on a system that is not there.
 *
 * 1.7's instances (scares.json, kind in brackets): `1_7_landing_flicker` (flicker: target
 * `1_7_landing_bulb`, the landing's bulb material), `1_7_hush` (staticCutout: every static source
 * to silence before the knock), `1_7_window_slam` (windowSlam, jump: target `1_7_window`, the
 * pane, and the figure at mark `apt_slam_figure`). Jump 2 of the demo's three.
 *
 * Unreal: the scare library is a subsystem; these are DT_Scares rows the level's Blueprint fires.
 */

/** The library's surface this bridge uses (as the contract names it). */
interface ScareLibrary {
  play(id: string): Promise<boolean>;
  target(name: string, what: unknown): void;
  has?(id: string): boolean;
}

function library(ctx: GameContext): ScareLibrary | null {
  const s = (ctx as unknown as { scares?: ScareLibrary }).scares;
  return s && typeof s.play === 'function' && typeof s.target === 'function' ? s : null;
}

/** True when the scare library is in the build and has the authored instance `id`. */
export function scareAuthored(ctx: GameContext, id: string): boolean {
  const lib = library(ctx);
  if (!lib) return false;
  if (typeof lib.has === 'function') return lib.has(id);
  const data = (ctx.data as unknown as { scares?: { scares?: { id: string }[] } | { id: string }[] }).scares;
  const list = Array.isArray(data) ? data : data?.scares;
  return !!list?.some((s) => s.id === id);
}

/** Register what a scare acts on (a no-op without the library). */
export function scareTarget(ctx: GameContext, name: string, what: unknown): void {
  library(ctx)?.target(name, what);
}

/**
 * Play the instance `id` through the library when it is authored there, else run `local` (the
 * scene's own staging). Resolves when it has played (false if the scene left first).
 */
export async function playScare(ctx: GameContext, id: string, local: () => Promise<boolean> | boolean): Promise<boolean> {
  const lib = library(ctx);
  if (lib && scareAuthored(ctx, id)) return lib.play(id);
  return local();
}
