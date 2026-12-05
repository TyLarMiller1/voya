import type { EventBus } from './EventBus';
import type { GameEvents } from './events';
import type { GameState } from './types';

/**
 * ctx.setState: change the game state and emit `game:state { from, to }`.
 *
 * Re-entrant changes are queued, never nested (ENG r2 #7). A `game:state`
 * handler may correct the state it is told about (CutsceneSystem turns a
 * resume to 'playing' into 'cutscene' while a cutscene holds the screen).
 * Emitted nested, every listener after that handler would hear the
 * correction ('playing' -> 'cutscene') BEFORE the change that caused it
 * ('paused' -> 'playing'), and ctx.state would disagree with the payload it
 * was still delivering. Instead the outer emit finishes first (every
 * listener sees it, with ctx.state equal to its `to`), then the correction
 * is applied and emitted from there; the last request wins if several queue
 * up. By the time the outer setState returns, ctx.state is final.
 *
 * Unreal: the GameInstance subsystem's SetState broadcasts its delegate the
 * same way (defer a SetState made inside the broadcast until it returns).
 */
export function makeStateSetter(target: { state: GameState }, events: EventBus<GameEvents>): (to: GameState) => void {
  let emitting = false;
  let queued: GameState | null = null;
  return (to: GameState): void => {
    if (emitting) {
      queued = to;
      return;
    }
    let next: GameState | null = to;
    emitting = true;
    try {
      // a handler that keeps correcting would loop: 16 hops is far more than any real chain
      for (let hops = 0; next !== null && hops < 16; hops++) {
        const from = target.state;
        if (from === next) break;
        target.state = next;
        queued = null;
        events.emit('game:state', { from, to: next });
        next = queued;
      }
    } finally {
      emitting = false;
      queued = null;
    }
  };
}
