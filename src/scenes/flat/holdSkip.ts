import type { GameContext } from '../../core/Game';
import { SKIP_HOLD, SKIP_HINT_SECONDS } from '../../cutscenes/CutsceneSystem';
import { keyLabel, padLabel } from '../../ui/keyLabel';

/** Seconds the hint lingers after the key is let go short of a skip (CutsceneSystem's own value). */
const LINGER = 1.2;

/**
 * Hold-to-skip for a beat the cutscene system does not skip by itself: P.1's opening (live
 * first-person dialogue, not a cutscene) and P.2's title cards (`skippable: false` on a first
 * playthrough), offered only once the beat has been seen (flat/seen.ts). The same gesture and
 * the same HUD chip as a skippable cutscene: hold Interact SKIP_HOLD s (a key already held
 * when it starts must be let go first), "HOLD [E] TO SKIP" top-right for the first
 * SKIP_HINT_SECONDS and while held (Hud.setSkipHint, ui.json hud.skipHold; the bound key, or
 * the interact pad button when the pad was used last). Game time: a pause freezes the hold.
 * update() returns true once, on the frame the hold completes; the caller does the skip.
 * Allocation-free per frame (the key's label is looked up when the chip appears or the device
 * changes). Unreal: the same Enhanced Input hold trigger the Level Sequences' skip uses.
 */
export class HoldToSkip {
  private active = false;
  private armed = false;
  private held = 0;
  private t = 0;
  private linger = 0;
  private shown = false;
  private step = -1;
  private pad = false;
  private key = '';

  constructor(private readonly ctx: GameContext) {}

  /** Start offering the skip (the chip shows for the first SKIP_HINT_SECONDS). */
  start(): void {
    this.active = true;
    this.armed = !this.ctx.input.isDown('interact');
    this.held = 0;
    this.t = 0;
    this.linger = 0;
  }

  /** Stop offering it (the chip goes at once). */
  stop(): void {
    this.active = false;
    this.show(false, 0);
  }

  get offering(): boolean {
    return this.active;
  }

  /** Call every frame while offered; true on the frame the hold completes (the offer then stops). */
  update(dt: number): boolean {
    if (!this.active) return false;
    this.t += dt;
    const down = this.ctx.input.isDown('interact');
    if (!down) {
      if (this.held > 0) this.linger = LINGER;
      this.armed = true;
      this.held = 0;
    } else if (this.armed) this.held += dt;
    if (this.linger > 0) this.linger -= dt;
    if (this.held >= SKIP_HOLD) {
      this.stop();
      return true;
    }
    this.show(this.t < SKIP_HINT_SECONDS || this.held > 0 || this.linger > 0, this.held / SKIP_HOLD);
    return false;
  }

  private show(on: boolean, progress: number): void {
    const ctx = this.ctx;
    if (!on) {
      if (this.shown) ctx.hud.setSkipHint(null, 0);
      this.shown = false;
      this.step = -1;
      return;
    }
    const pad = ctx.input.lastDevice === 'gamepad';
    const step = Math.min(12, Math.floor(progress * 12));
    if (this.shown && pad === this.pad && step === this.step) return;
    if (!this.shown || pad !== this.pad) this.key = pad ? padLabel(ctx.data.ui.controls, ctx.settings.padButton('interact')) : keyLabel(ctx.settings.binding('interact'));
    this.shown = true;
    this.pad = pad;
    this.step = step;
    ctx.hud.setSkipHint(this.key, step / 12);
  }
}
