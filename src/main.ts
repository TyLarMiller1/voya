import { Game } from './core/Game';
import { loadPixelFont } from './ui/pixelFont';
import { hudScale } from './ui/Hud';
import uiJson from './data/ui.json';
import type { UiText } from './data/schema';

const ui = (uiJson as unknown as UiText).boot;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;
const boot = document.getElementById('boot');
// LOADING from ui.json (index.html carries a fallback for the moment before this script runs)
if (boot && !boot.className) boot.textContent = ui.loading;

/** True when the failure is the browser refusing to give us WebGL. */
function isWebGLFailure(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? err);
  if (/webgl|context|gpu/i.test(msg)) return true;
  // Confirm with a throwaway canvas: no context here means no WebGL at all.
  try {
    const c = document.createElement('canvas');
    return !(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return true;
  }
}

/**
 * Size the boot card like the in-game NO SIGNAL card: the same 4:3 view the
 * renderer letterboxes into, the same whole-pixel HUD unit (hudScale), so
 * --g here equals --u in the game and the two cards share size, line
 * height and layout. Offsets put the OSD in the view's corner.
 */
function fitBootCard(el: HTMLElement): void {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const w = Math.min(W, (H * 4) / 3);
  const h = (w * 3) / 4;
  el.style.setProperty('--g', `${hudScale(w, h)}px`);
  el.style.setProperty('--vx', `${Math.round((W - w) / 2)}px`);
  el.style.setProperty('--vy', `${Math.round((H - h) / 2)}px`);
  el.style.setProperty('--vw', `${Math.round(w)}px`);
}

/**
 * Show a boot failure where the player is looking (the LOADING… screen),
 * in plain words, instead of leaving it on LOADING forever. Styled by
 * `#boot.failed` in hud.css to match the NO SIGNAL card: the pixel font
 * (built in JS, no WebGL needed) with CSS-only grain and scanlines. Every
 * word is in ui.json "boot".
 */
function bootFailed(err: unknown): void {
  console.error('[boot] the game could not start:', err);
  if (!boot) return;
  void loadPixelFont();
  const webgl = isWebGLFailure(err);
  boot.hidden = false;
  boot.setAttribute('role', 'alert');
  boot.dataset.error = webgl ? 'webgl' : 'start';
  boot.className = 'failed';
  fitBootCard(boot);
  window.addEventListener('resize', () => fitBootCard(boot));
  const el = (cls: string, text: string) => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    return d;
  };
  boot.replaceChildren(
    el('osd', '■ ' + (webgl ? ui.webglOsd : ui.startOsd)),
    el('brand', ui.brand),
    el('title', webgl ? ui.webglTitle : ui.startTitle),
    el('body', webgl ? ui.webglBody : ui.startBody),
    el('hint', ui.hint),
  );
  hud.style.display = 'none';
  canvas.style.display = 'none';
}

try {
  const game = new Game(canvas, hud, boot);
  game.start().catch(bootFailed);
} catch (err) {
  bootFailed(err);
}
