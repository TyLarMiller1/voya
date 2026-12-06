/** A visible frame longer than this is a hitch (3 frames at 60 Hz: a stutter anyone sees). */
export const HITCH_MS = 50;

/**
 * Load hitches the player can see (ENG r6 #7): the worst real frame interval since the
 * current scene's picture came up, i.e. since its fade-in began lifting the black.
 *
 * Which intervals count: the interval that ends at frame K (Loop.rawDt) is spent mostly on
 * frame K-1's work, and while that runs the image on screen is frame K-2's. So an interval
 * counts only if frames K-2 and K-1 both showed a live picture (`visible`: state playing or
 * cutscene, fade below full black, tab shown, WebGL context alive). The stalls a scene change
 * puts on its black frames (module fetch, warm-up, and the first fade-in frame's own work,
 * which freezes the last black frame: measured ~1 s under SwiftShader) never count, nor does
 * the first interval back from a pause, a hidden tab (`interrupt()`) or a lost context; a
 * stall once the picture is up does, during the fade-in or in play. A real interval is
 * measured (unclamped), not the 50 ms-clamped game step.
 *
 * Game feeds it once per frame (`sample`, after the render) and resets it on every
 * `scene:enter`; the debug overlay shows it (`vis worst`), `window.__game.frameStats`
 * exposes it to the smoke test and a GPU pass. Allocation-free. Unreal: `stat unit` /
 * `stat unitgraph` and a hitch detector (`t.HitchThreshold`) over a level streaming in.
 */
export class FrameStats {
  /** Scene the numbers belong to (the last `scene:enter`). */
  sceneId: string | null = null;
  /** Worst visible frame interval since the picture came up, ms. */
  worstMs = 0;
  /** Seconds of visible play at which that worst frame happened. */
  worstAt = 0;
  /** Visible frames counted since the picture came up. */
  frames = 0;
  /** Visible frames over HITCH_MS. */
  hitches = 0;
  /** Seconds of visible play counted. */
  seconds = 0;
  /** Frame K-1 showed a live picture. */
  private prev = false;
  /** Frame K-2 showed a live picture (the image frozen during frame K-1's work). */
  private prev2 = false;

  /** A scene entered: start again (the black frames before its fade-in never count). */
  reset(sceneId: string | null): void {
    this.sceneId = sceneId;
    this.worstMs = 0;
    this.worstAt = 0;
    this.frames = 0;
    this.hitches = 0;
    this.seconds = 0;
    this.interrupt();
  }

  /** The chain of live frames is broken (the tab was hidden): the next intervals start afresh. */
  interrupt(): void {
    this.prev = false;
    this.prev2 = false;
  }

  /** One frame: `rawDt` the real seconds since the frame before, `visible` whether this frame shows a live picture. */
  sample(rawDt: number, visible: boolean): void {
    if (this.prev && this.prev2) {
      const ms = rawDt * 1000;
      this.frames++;
      this.seconds += rawDt;
      if (ms > HITCH_MS) this.hitches++;
      if (ms > this.worstMs) {
        this.worstMs = ms;
        this.worstAt = this.seconds;
      }
    }
    this.prev2 = this.prev;
    this.prev = visible;
  }
}
