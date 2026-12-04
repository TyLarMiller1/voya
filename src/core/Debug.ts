import type { GameContext } from './Game';

/**
 * ?debug=1 overlay: fps, draw calls, triangles, position, surface.
 * Keys: [ and ] change PS1 effects strength, ` toggles the overlay.
 */
export class Debug {
  enabled: boolean;
  private el: HTMLElement;
  private t = 0;

  constructor(private ctx: GameContext) {
    this.enabled = new URLSearchParams(location.search).has('debug');
    this.el = ctx.hud.layer('debug');
  }

  update(dt: number, fps: number): void {
    const ctx = this.ctx;
    const inp = ctx.input;
    if (inp.keyPressedRaw('Backquote')) this.enabled = !this.enabled;
    if (this.enabled && inp.keyPressedRaw('BracketLeft')) ctx.settings.set('ps1Strength', Math.max(0, +(ctx.settings.get('ps1Strength') - 0.25).toFixed(2)));
    if (this.enabled && inp.keyPressedRaw('BracketRight')) ctx.settings.set('ps1Strength', Math.min(1, +(ctx.settings.get('ps1Strength') + 0.25).toFixed(2)));

    this.el.style.display = this.enabled ? '' : 'none';
    if (!this.enabled) return;
    this.t += dt;
    if (this.t < 0.25) return;
    this.t = 0;
    const p = ctx.player.position;
    const info = ctx.renderer.info;
    this.el.textContent =
      `${fps} fps\n` +
      `${info.drawCalls} calls  ${info.triangles} tris\n` +
      `pos ${p.x.toFixed(1)} ${p.y.toFixed(2)} ${p.z.toFixed(1)}\n` +
      `${ctx.player.state.surface}${ctx.player.state.crouched ? ' crouch' : ''}${ctx.player.state.running ? ' run' : ''}\n` +
      `ps1 ${ctx.settings.get('ps1Strength')}  ${ctx.state}`;
  }
}
