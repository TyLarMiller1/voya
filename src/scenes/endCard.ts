import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';

/**
 * "end": the demo's last screen. The picture is black and silent (no body: the player is
 * frozen, so there is no fall into the void, no landing thud, no step or breath; FEEL r1 #1),
 * then after `black` seconds the end screen comes up (ctx.game.endScreen ->
 * MenuSystem.showEnd): "Thanks for playing the demo" (ui.json hud.endThanks) steps in above
 * the logo, then the tease line and the buttons (links.json entries with a url, PLAY AGAIN,
 * MAIN MENU). It stays until the player picks one. Reaching it clears the save
 * (SaveSystem.complete), so the title never offers CONTINUE back into the last scene.
 * Never saved itself (SaveSystem.canSave refuses "end"). Phase 7 builds the real ending
 * (2.7's catch) in front of it.
 *
 * The black is a TRUE second of silence (FEEL r7 #6: it measured -39..-44 dBFS, the room
 * tone and the last scene's tails): scenes.json end `roomTone` 0, and as the scene enters
 * every bus (effects, voice, music) and the reverb return are taken to 0 over `hush` s, so
 * the back step's reverb, a breath or a ringing one-shot cannot run on under the black; the
 * black (`black`, 1.15 s) leaves a full second of digital silence after that hush (measured
 * at outputNode after 1.4: -30 LUFS momentary as 1.4 exits, under -140 within 0.2 s, silent
 * until the music). The previous scene's own fade-out happens before this scene enters, so
 * nothing of it overlaps the black.
 *
 * Music (spec: "the rock breakdown hits on the fade ... music keeps playing, loops
 * cleanly"): `music.endRock` (assets.json; a placeholder synth until the track exists) on
 * the music bus, looping, starts with the end screen, as "Thanks for playing the demo"
 * steps up: a short attack (`musicAttack`), so it lands as a hit out of the silence, not a
 * swell. Level (`musicVolume` 0.3, FEEL r7 #6: at 0.54 it arrived ~15 dB over the end of the
 * back step): 5 dB lower, BS.1770 at outputNode at default volumes: I -27.0 / M -26.4 /
 * S -27.0 LUFS, peaks -17.5 dBFS, -29.2 I through a 180 Hz high-pass (was I -22.0); a real
 * track is levelled to S about -27 LUFS. It plays until
 * the player picks: PLAY AGAIN or MAIN MENU leave this scene, and the scene's exit fades it
 * out over `musicRelease` while the screen fades (never cut); AudioSystem's scene:exit
 * brings the buses back to 1.
 * Design numbers: scenes.json end `tuning` (DT_SceneTuning); END_BLACK / END_MUSIC are the
 * fallbacks.
 * Unreal: a tiny level (or the last sequence's end) with WBP_EndScreen, input mode UI only;
 * the black a Sound Mix that pulls every Sound Class to 0 for `black` s; the music an Audio
 * Component on the Music Sound Class, faded out on the level's end.
 */
export const END_BLACK = 1.15;

/** The end music: linear gain on the music bus, attack and release seconds (fallbacks for scenes.json end tuning). */
export const END_MUSIC = { volume: 0.3, attack: 0.12, release: 1.6 } as const;

/** Seconds to take the last scene's tails to silence as the black starts (fallback). */
const END_HUSH = 0.12;

const BUSES = ['sfx', 'voice', 'music'] as const;

export default class EndCard extends BaseScene {
  readonly assets: string[] = ['music.endRock'];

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
    // a true second of silence: every bus to 0 (the tails of the scene before, the room tone's glide)
    const hush = this.tuningValue('hush', END_HUSH);
    for (let i = 0; i < BUSES.length; i++) ctx.audio.fadeBus(BUSES[i], 0, hush);
    // and the room's return: the tail already ringing in the last scene's reverb is cut with them
    ctx.audio.setReverb({ ...ctx.audio.reverb, wet: 0 }, hush);
    void this.run(ctx);
  }

  private async run(ctx: GameContext): Promise<void> {
    // one full second of black and silence (the spec's hard cut), then the screen
    if (!(await this.wait(this.tuningValue('black', END_BLACK)))) return;
    ctx.game.endScreen();
    // the breakdown hits as the thanks line steps up, out of the silence; it loops until the player picks.
    // Only the music bus comes back (nothing else plays on this card); it was silent, so it opens at once.
    ctx.audio.stopBus('music', 0);
    ctx.audio.fadeBus('music', 1, 0.01);
    // scene-scoped (BaseScene.loop): faded out over musicRelease as the scene exits
    this.loop(
      'music.endRock',
      { volume: this.tuningValue('musicVolume', END_MUSIC.volume), fadeIn: this.tuningValue('musicAttack', END_MUSIC.attack) },
      this.tuningValue('musicRelease', END_MUSIC.release),
    );
  }

  exit(ctx: GameContext): void {
    ctx.hud.setCinematic(false);
  }
}
