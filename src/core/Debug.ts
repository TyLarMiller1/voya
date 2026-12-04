import type { GameContext } from './Game';

/** Per-scene budgets from CLAUDE.md: shown amber when exceeded. */
const BUDGET_CALLS = 150;
const BUDGET_TRIS = 50_000;

/**
 * Developer overlay, on with `?debug=1` (also exposes `window.__game`).
 *
 * Keys (work while playing, overlay on):
 *   `  (backquote)  show / hide the overlay
 *   [  ]           PS1 effects strength down / up (0 .. 1 in steps of 0.25)
 *
 * Shows fps and worst frame time, draw calls and triangles for the 3D scene
 * (the post pass is subtracted), scene and game state, position and heading,
 * floor surface and movement state, PS1 strength.
 */
export class Debug {
  enabled: boolean;
  private el: HTMLElement;
  private t = 0;
  private worstDt = 0;
  private calls = 0;
  private tris = 0;

  constructor(private ctx: GameContext) {
    this.enabled = new URLSearchParams(location.search).has('debug');
    this.el = ctx.hud.layer('debug');
    // Count both render passes of a frame (scene + post); Debug resets the counters itself.
    ctx.renderer.webgl.info.autoReset = false;
  }

  update(dt: number, fps: number): void {
    const ctx = this.ctx;
    const inp = ctx.input;
    const info = ctx.renderer.webgl.info;
    // Frame totals minus the fullscreen post pass (1 call, 1 triangle).
    this.calls = Math.max(0, info.render.calls - 1);
    this.tris = Math.max(0, info.render.triangles - 1);
    info.reset();

    if (inp.keyPressedRaw('Backquote')) this.enabled = !this.enabled;
    if (this.enabled && inp.keyPressedRaw('BracketLeft')) ctx.settings.set('ps1Strength', Math.max(0, +(ctx.settings.get('ps1Strength') - 0.25).toFixed(2)));
    if (this.enabled && inp.keyPressedRaw('BracketRight')) ctx.settings.set('ps1Strength', Math.min(1, +(ctx.settings.get('ps1Strength') + 0.25).toFixed(2)));

    this.el.style.display = this.enabled ? '' : 'none';
    if (!this.enabled) return;
    this.worstDt = Math.max(this.worstDt, dt);
    this.t += dt;
    if (this.t < 0.25) return;
    this.t = 0;

    const p = ctx.player.position;
    const st = ctx.player.state;
    const yaw = ((((-ctx.player.yaw * 180) / Math.PI) % 360) + 360) % 360;
    const k = (s: string) => `<span class="k">${s}</span>`;
    const flag = (v: number, warn: number, bad: number, text: string) =>
      v >= bad ? `<span class="bad">${text}</span>` : v >= warn ? `<span class="warn">${text}</span>` : text;
    const moves = [st.crouched && 'crouch', st.running && 'run'].filter(Boolean).join(' ');

    this.el.innerHTML =
      `${k('fps')}   ${flag(-fps, -55, -30, String(fps))}  ${k('worst')} ${(this.worstDt * 1000).toFixed(1)}ms\n` +
      `${k('calls')} ${flag(this.calls, BUDGET_CALLS, BUDGET_CALLS * 2, String(this.calls))}  ${k('tris')} ${flag(this.tris, BUDGET_TRIS, BUDGET_TRIS * 2, this.tris >= 1000 ? (this.tris / 1000).toFixed(1) + 'k' : String(this.tris))}\n` +
      `${k('scene')} ${ctx.scenes.current?.id ?? '-'}  ${k('state')} ${ctx.state}\n` +
      `${k('pos')}   ${p.x.toFixed(1)} ${p.y.toFixed(2)} ${p.z.toFixed(1)}  ${k('hdg')} ${yaw.toFixed(0)}°\n` +
      `${k('floor')} ${st.surface}${moves ? '  ' + moves : ''}\n` +
      `${k('ps1')}   ${ctx.settings.get('ps1Strength').toFixed(2)}\n` +
      k('` hide  [ ] ps1 strength');
    this.worstDt = 0;
  }
}
