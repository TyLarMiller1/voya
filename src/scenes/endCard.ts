import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';

/**
 * "end": the demo's last screen. The picture is black and silent (no body: the player is
 * frozen, so there is no fall into the void, no landing thud, no step or breath; FEEL r1 #1),
 * then after END_BLACK seconds the end screen comes up (ctx.game.endScreen ->
 * MenuSystem.showEnd): "Thanks for playing the demo" (ui.json hud.endThanks) fades in over
 * the logo, the tease line and the buttons (links.json entries with a url, PLAY AGAIN,
 * MAIN MENU). It stays until the player picks one. Reaching it clears the save
 * (SaveSystem.complete), so the title never offers CONTINUE back into the last scene.
 * Never saved itself (SaveSystem.canSave refuses "end"). Phase 7 builds the real ending
 * (2.7's catch) in front of it and its music (the rock track on the fade-in).
 * Unreal: a tiny level (or the last sequence's end) with WBP_EndScreen, input mode UI only.
 */
export const END_BLACK = 1.0;

export default class EndCard extends BaseScene {
  readonly assets: string[] = [];

  constructor(ctx: GameContext) {
    super('end', ctx);
  }

  async load(_ctx: GameContext): Promise<void> {}

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    // no body in the dark: nothing falls, lands, steps or breathes
    ctx.player.frozen = true;
    ctx.input.lock('end', { move: true, look: true });
    ctx.hud.setCinematic(true);
    void this.run(ctx);
  }

  private async run(ctx: GameContext): Promise<void> {
    // one full second of black and silence (the spec's hard cut), then the screen
    if (!(await this.wait(END_BLACK))) return;
    ctx.game.endScreen();
  }

  exit(ctx: GameContext): void {
    ctx.hud.setCinematic(false);
  }
}
