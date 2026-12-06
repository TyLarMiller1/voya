import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';

/**
 * "end": the demo's last screen. The picture is black and silent (no body: the player is
 * frozen, so there is no fall into the void, no landing thud, no step or breath; FEEL r1 #1),
 * then after END_BLACK seconds the end screen comes up (ctx.game.endScreen ->
 * MenuSystem.showEnd): "Thanks for playing the demo" (ui.json hud.endThanks) fades in over
 * the logo, the tease line and the buttons (links.json entries with a url, PLAY AGAIN,
 * MAIN MENU). It stays until the player picks one. Reaching it clears the save
 * (SaveSystem.complete), so the title never offers CONTINUE back into the last scene.
 * Never saved itself (SaveSystem.canSave refuses "end"). Phase 7 builds the real ending
 * (2.7's catch) in front of it.
 *
 * Music (spec: "the rock breakdown hits on the fade ... music keeps playing, loops
 * cleanly"): `music.endRock` (assets.json; a placeholder synth until the track exists) on
 * the music bus, looping, starts with the end screen, as "Thanks for playing the demo"
 * steps up: a short attack (END_MUSIC.attack), so it lands as a hit, not a swell. Levelled
 * to the cutscene bed row: END_MUSIC.volume puts it at I -22 LUFS at the output (BS.1770 at
 * outputNode, default volumes; measured I -22.0 / M -21.2 / S -21.9, -24.2 I through a 180 Hz
 * high-pass, peaks -12 dBFS). It plays until the
 * player picks: PLAY AGAIN or MAIN MENU leave this scene, and exit() fades it out over
 * END_MUSIC.release while the screen fades (never cut). The black second before it stays
 * silent (the spec's hard cut).
 * Unreal: a tiny level (or the last sequence's end) with WBP_EndScreen, input mode UI only;
 * the music an Audio Component on the Music Sound Class, faded out on the level's end.
 */
export const END_BLACK = 1.0;

/** The end music: linear gain on the music bus, attack and release seconds. */
export const END_MUSIC = { volume: 0.54, attack: 0.12, release: 1.6 } as const;

export default class EndCard extends BaseScene {
  readonly assets: string[] = ['music.endRock'];
  private music: AudioHandle | null = null;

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
    // the breakdown hits as the thanks line steps up; it loops until the player picks
    this.music = ctx.audio.play('music.endRock', { loop: true, volume: END_MUSIC.volume, fadeIn: END_MUSIC.attack });
  }

  exit(ctx: GameContext): void {
    this.music?.stop(END_MUSIC.release);
    this.music = null;
    ctx.hud.setCinematic(false);
  }
}
