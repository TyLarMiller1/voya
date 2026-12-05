import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';

/**
 * "end": the demo's last card. The screen stays black, "Thanks for playing the demo"
 * (ui.json hud.endThanks) holds as a title card, then the game goes back to the title.
 * Input is locked (owner "end") so Leah can't walk in the dark. Never saved
 * (SaveSystem.canSave refuses "end"). Phase 7 builds the real ending
 * (2.7's catch) in front of it.
 * Unreal: a tiny level (or a widget on the last sequence's end) showing the card,
 * then OpenLevel to the title map.
 */
export default class EndCard extends BaseScene {
  readonly assets: string[] = [];

  constructor(ctx: GameContext) {
    super('end', ctx);
  }

  async load(_ctx: GameContext): Promise<void> {}

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    ctx.fade.cut(1);
    ctx.input.lock('end', { move: true, look: true });
    ctx.hud.setCinematic(true);
    void this.run(ctx);
  }

  private async run(ctx: GameContext): Promise<void> {
    if (!(await this.wait(1.2))) return;
    ctx.hud.showCard(ctx.data.ui.hud.endThanks, 6.5);
    if (!(await this.wait(8))) return;
    void ctx.game.toTitle();
  }

  exit(ctx: GameContext): void {
    ctx.hud.hideCard();
    ctx.hud.setCinematic(false);
  }
}
