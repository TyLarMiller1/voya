import type { GameContext } from './Game';
import { HITCH_MS } from './frameStats';

/** Per-scene budgets from CLAUDE.md: shown amber when exceeded. */
/** The view's budget: every eye pass of a frame summed (the main pass, the arms overlay, a mirror or lens). */
export const BUDGET_CALLS = 150;
export const BUDGET_TRIS = 50_000;
/** The shadow maps' budget: every casting light's passes of a frame summed (renderer.shadowInfo). */
export const BUDGET_SHADOW_CALLS = 200;
export const BUDGET_SHADOW_TRIS = 130_000;

/**
 * Is `?debug` on in this query string? `?debug`, `?debug=1`, `?debug=true` and any other
 * value turn it on; `?debug=0`, `false`, `off` and `no` (any case) turn it off, like no
 * `debug` at all (`?debug=0` opened the overlay). Pure (tested).
 */
export function debugFlag(search: string): boolean {
  const v = new URLSearchParams(search).get('debug');
  if (v === null) return false;
  return !/^(0|false|off|no)$/i.test(v.trim());
}

/**
 * Developer overlay, on with `?debug=1` (also exposes `window.__game`).
 * Only available with `?debug` or in the dev server: in a normal build the
 * keys below do nothing, so a player can never open it by accident.
 *
 * Keys:
 *   `  (backquote)  show / hide the overlay
 *   [  ]           PS1 effects strength down / up (0 .. 1 in steps of 0.25)
 *
 * Shows fps and worst real frame time (unclamped, from Loop.rawDt) of the last quarter second,
 * the worst visible frame since the scene's fade-in (ctx.frameStats: `vis` worst ms, when in
 * seconds of visible play, hitches over HITCH_MS; a load hitch the player sees, amber over 33 ms,
 * red over 50 ms), draw calls and triangles for the 3D scene
 * (the post pass is subtracted), scene and game state, position and heading,
 * floor surface, movement state and stamina, PS1 strength.
 */
export class Debug {
  enabled: boolean;
  /** ?debug or the dev server: the overlay and its keys exist at all. */
  readonly allowed: boolean;
  private el: HTMLElement;
  private t = 0;
  private worstDt = 0;
  private calls = 0;
  private tris = 0;

  constructor(private ctx: GameContext) {
    this.enabled = debugFlag(location.search);
    this.allowed = this.enabled || import.meta.env.DEV;
    this.el = ctx.hud.layer('debug');
    this.el.style.display = 'none';
  }

  /** dt: the clamped game step; rawDt: the real time since the last frame. */
  update(dt: number, fps: number, rawDt = dt): void {
    if (!this.allowed) return;
    const ctx = this.ctx;
    const inp = ctx.input;
    // the frame's scene passes summed (Renderer.beginFrame resets the counters; a mirror or lens pass counts)
    const info = ctx.renderer.info;
    this.calls = info.drawCalls;
    this.tris = info.triangles;

    if (inp.keyPressedRaw('Backquote')) this.enabled = !this.enabled;
    if (this.enabled && inp.keyPressedRaw('BracketLeft')) ctx.settings.set('ps1Strength', Math.max(0, +(ctx.settings.get('ps1Strength') - 0.25).toFixed(2)));
    if (this.enabled && inp.keyPressedRaw('BracketRight')) ctx.settings.set('ps1Strength', Math.min(1, +(ctx.settings.get('ps1Strength') + 0.25).toFixed(2)));

    this.el.style.display = this.enabled ? '' : 'none';
    if (!this.enabled) return;
    this.worstDt = Math.max(this.worstDt, rawDt);
    this.t += dt;
    if (this.t < 0.25) return;
    this.t = 0;

    const p = ctx.player.position;
    const fs = ctx.frameStats;
    const st = ctx.player.state;
    const sh = ctx.renderer.shadowInfo;
    const size = ctx.renderer.internalSize;
    const yaw = ((((-ctx.player.yaw * 180) / Math.PI) % 360) + 360) % 360;
    const k = (s: string) => `<span class="k">${s}</span>`;
    const flag = (v: number, warn: number, bad: number, text: string) =>
      v >= bad ? `<span class="bad">${text}</span>` : v >= warn ? `<span class="warn">${text}</span>` : text;
    // the body's floor and gait only while Leah walks: on the end card, a title backdrop or a
    // frozen beat the last surface stood on would read as live (ENG r10: a stale "floor tile")
    const body = ctx.state === 'playing' && !ctx.player.frozen;
    const moves = body ? [st.crouched && 'crouch', st.running && 'run'].filter(Boolean).join(' ') : '';

    this.el.innerHTML =
      `${k('fps')}   ${flag(-fps, -55, -30, String(fps))}  ${k('worst')} ${(this.worstDt * 1000).toFixed(1)}ms\n` +
      `${k('vis')}   ${flag(fs.worstMs, 33.4, HITCH_MS, `${fs.worstMs.toFixed(1)}ms`)} @${fs.worstAt.toFixed(1)}s  ${k('hitch')} ${flag(fs.hitches, 1, 3, String(fs.hitches))}\n` +
      `${k('calls')} ${flag(this.calls, BUDGET_CALLS, BUDGET_CALLS * 2, String(this.calls))}  ${k('tris')} ${flag(this.tris, BUDGET_TRIS, BUDGET_TRIS * 2, this.tris >= 1000 ? (this.tris / 1000).toFixed(1) + 'k' : String(this.tris))}\n` +
      `${k('shdw')}  ${flag(sh.drawCalls, BUDGET_SHADOW_CALLS, BUDGET_SHADOW_CALLS * 2, String(sh.drawCalls))}  ${k('tris')} ${flag(sh.triangles, BUDGET_SHADOW_TRIS, BUDGET_SHADOW_TRIS * 2, (sh.triangles / 1000).toFixed(1) + 'k')}  ${k('res')} ${size.w}x${size.h}  ${k('gfx')} ${ctx.renderer.tier}${ctx.renderer.tierAuto ? '*' : ''}\n` +
      `${k('scene')} ${ctx.scenes.current?.id ?? '-'}  ${k('state')} ${ctx.state}\n` +
      `${k('pos')}   ${p.x.toFixed(1)} ${p.y.toFixed(2)} ${p.z.toFixed(1)}  ${k('hdg')} ${yaw.toFixed(0)}°\n` +
      `${k('floor')} ${body ? st.surface : '-'}${moves ? '  ' + moves : ''}\n` +
      `${k('stam')}  ${flag(st.winded ? 1 : 0, 1, 2, `${Math.round(st.stamina * 100)}%${st.winded ? ' winded' : ''}`)}\n` +
      `${k('film')}  ${ctx.settings.get('ps1Strength').toFixed(2)}\n` +
      k('` hide  [ ] film effect');
    this.worstDt = 0;
  }
}
