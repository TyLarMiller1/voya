import type { GameContext } from '../../core/Game';
import type { AudioHandle } from '../../audio/AudioSystem';

/**
 * A sound that carries over a scene change (P.1 -> P.2: young Leah's TV hissing over the
 * black). The scene that hands it over plays the loop with `persist: true` (so its exit does
 * not fade it) and calls handOver(); the next scene's enter() takes it with adopt(). If the
 * scene entered next is not the one named (QUIT TO TITLE during the black, a restart), the
 * sound is stopped on that scene's `scene:enter`, so it can never outlive the bridge.
 * Never depends on load time: the loop keeps playing through the load.
 * Unreal: an Audio Component on a persistent actor (or the GameInstance's audio subsystem)
 * handed from one level to the next during a seamless travel.
 */
interface Pending {
  handle: AudioHandle;
  to: string;
  off: () => void;
}

const bridges = new Map<string, Pending>();

/** Keep `handle` (a persistent loop) playing into scene `to`, under `key`. */
export function handOver(ctx: GameContext, key: string, handle: AudioHandle, to: string, fadeIfDropped = 0.6): void {
  drop(key, 0);
  // adopt() in the target's enter() runs before its scene:enter: a sound still pending at any
  // scene:enter was not taken (another scene came in), so it stops
  const off = ctx.events.on('scene:enter', () => drop(key, fadeIfDropped));
  bridges.set(key, { handle, to, off });
}

/** Scene `id` takes the sound handed over to it under `key` (null when there is none: it starts its own). */
export function adopt(key: string, id: string): AudioHandle | null {
  const p = bridges.get(key);
  if (!p || p.to !== id) return null;
  bridges.delete(key);
  p.off();
  return p.handle;
}

function drop(key: string, fade: number): void {
  const p = bridges.get(key);
  if (!p) return;
  bridges.delete(key);
  p.off();
  p.handle.stop(fade);
}
