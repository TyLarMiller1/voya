import type { GameState } from './types';

/** Why audio is held: the pause card, a hidden tab, a lost WebGL context. */
export type PauseReason = 'menu' | 'hidden' | 'context';

/** What the pause state machine drives. Game wires it to the real systems; tests use fakes. */
export interface PauseHost {
  getState(): GameState;
  setState(s: GameState): void;
  /** Audio held (true) or released; called only when that changes. `reason` is the hold that changed it. */
  onHold(held: boolean, reason: PauseReason): void;
  showPauseCard(resume: () => void): void;
  hideCard(): void;
  /** Capture (true) or release the mouse. */
  pointerLock(on: boolean): void;
  /** The NO SIGNAL card on the fade layer. */
  noSignal(on: boolean): void;
}

const live = (s: GameState) => s === 'playing' || s === 'cutscene';

/**
 * The game's pause state machine (pure: no DOM, no WebGL; unit-tested).
 *
 * Game time stops in state 'paused'. Two things can stop it, and play
 * resumes only when neither does:
 *   - 'menu': the pause card is up (Esc, Start, pointer lock lost, tab hidden);
 *     resume() closes it.
 *   - 'context': the WebGL context is lost; NO SIGNAL shows on the fade layer
 *     until the browser restores the context. Nothing is reloaded: the scene,
 *     triggers, dialogue and objective carry on exactly where they stopped.
 * Audio is held while any reason (menu, hidden tab, lost context) holds it.
 * A loss on the title card (or any non-play state) only shows NO SIGNAL.
 */
export class PauseController {
  /** State to return to when nothing stops the game any more ('playing' or 'cutscene'). */
  resumeTo: GameState = 'playing';
  /** What keeps the game in 'paused'. */
  readonly stoppedBy = new Set<'menu' | 'context'>();
  /** What holds audio. */
  readonly holds = new Set<PauseReason>();
  /**
   * Set when play resumes: the key or button that resumed (Esc, Start) is
   * still "pressed" for Input this frame and must not pause again. Game
   * clears it after the frame's pause check.
   */
  swallowPause = false;
  private lost = false;

  constructor(private host: PauseHost) {}

  get contextLost(): boolean {
    return this.lost;
  }

  /** Open the pause card: from play or a cutscene, or over NO SIGNAL (so the player comes back to a card). */
  pause(): void {
    const h = this.host;
    const s = h.getState();
    if (live(s)) {
      this.resumeTo = s;
      h.setState('paused');
    } else if (!(s === 'paused' && this.stoppedBy.has('context') && !this.stoppedBy.has('menu'))) return;
    this.stoppedBy.add('menu');
    h.pointerLock(false);
    this.hold('menu', true);
    h.showPauseCard(() => this.resume());
  }

  /**
   * Enter play (or a cutscene) from the title card or a menu. If the GL
   * context is lost at that moment, play starts paused behind NO SIGNAL.
   */
  startPlay(s: 'playing' | 'cutscene' = 'playing'): void {
    const h = this.host;
    if (!this.lost) {
      h.setState(s);
      return;
    }
    this.resumeTo = s;
    h.setState('paused');
    this.stoppedBy.add('context');
  }

  /** Close the pause card. Play resumes unless the GL context is still lost (then NO SIGNAL stays up). */
  resume(): void {
    const h = this.host;
    if (h.getState() !== 'paused' || !this.stoppedBy.has('menu')) return;
    this.stoppedBy.delete('menu');
    h.hideCard();
    this.hold('menu', false);
    this.continuePlay();
  }

  /**
   * Leave play for the title card (QUIT TO TITLE): the pause card closes
   * without resuming, its audio hold is released, the mouse is freed and
   * the state becomes 'menu'. A lost GL context keeps NO SIGNAL up (its
   * restore then has no play to resume).
   */
  toMenu(): void {
    const h = this.host;
    this.stoppedBy.clear();
    h.hideCard();
    h.pointerLock(false);
    this.hold('menu', false);
    h.setState('menu');
    this.swallowPause = false;
  }

  /** The browser took the WebGL context away. */
  onContextLost(): void {
    if (this.lost) return;
    this.lost = true;
    const h = this.host;
    const s = h.getState();
    if (live(s)) {
      this.resumeTo = s;
      h.setState('paused');
    }
    if (h.getState() === 'paused') this.stoppedBy.add('context');
    this.hold('context', true);
    h.noSignal(true);
  }

  /** The context is back (Three re-uploads its resources on the next render). */
  onContextRestored(): void {
    if (!this.lost) return;
    this.lost = false;
    this.host.noSignal(false);
    this.hold('context', false);
    if (this.stoppedBy.delete('context')) this.continuePlay();
  }

  /** Tab hidden / shown. `autoPause`: open the pause card on hide (off under ?autostart). */
  onHidden(hidden: boolean, autoPause: boolean): void {
    this.hold('hidden', hidden);
    if (hidden && autoPause) this.pause();
  }

  private continuePlay(): void {
    const h = this.host;
    if (this.stoppedBy.size || h.getState() !== 'paused') return;
    h.pointerLock(true);
    h.setState(this.resumeTo);
    this.swallowPause = true;
  }

  private hold(reason: PauseReason, on: boolean): void {
    const had = this.holds.size > 0;
    if (on) this.holds.add(reason);
    else this.holds.delete(reason);
    const has = this.holds.size > 0;
    if (had !== has) this.host.onHold(has, reason);
  }
}
