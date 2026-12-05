import { Game } from './core/Game';
import { loadPixelFont } from './ui/pixelFont';
import { hudScale, noiseTile } from './ui/Hud';
import uiJson from './data/ui.json';
import type { UiText } from './data/schema';

const ui = (uiJson as unknown as UiText).boot;
const canvas = document.getElementById('game') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;
const boot = document.getElementById('boot');

/**
 * The first screen of the game, styled like every other card (the cut to the
 * photosensitivity notice is seamless): black, the VCR OSD (LOADING… top left,
 * the tape counter top right), the brand faint in the middle, and the menus'
 * own grain at 24 Hz, scanlines and vignette over it. Every word from ui.json
 * "boot" (index.html carries a plain fallback for the moment before this runs).
 */
function showLoading(el: HTMLElement): void {
  void loadPixelFont();
  el.className = 'loading';
  fitBootCard(el);
  const fit = () => (el.hidden ? window.removeEventListener('resize', fit) : fitBootCard(el));
  window.addEventListener('resize', fit);
  el.style.setProperty('--grain', `url(${noiseTile(96, 'grain')})`);
  const div = (cls: string, text: string) => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    return d;
  };
  el.replaceChildren(
    div('osd', '\u25B6 ' + ui.loading),
    div('osd osd-tr', 'SP 0:00:00'),
    div('brand', ui.brand),
    div('fx grain', ''),
    div('fx scan', ''),
    div('fx vignette', ''),
  );
}
if (boot && !boot.className) showLoading(boot);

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
  const g = hudScale(w, h);
  el.style.setProperty('--g', `${g}px`);
  // the small hint: half the body size, still a whole number of pixels per font pixel
  el.style.setProperty('--gs', `${Math.max(1, Math.floor(g / 2))}px`);
  el.style.setProperty('--vx', `${Math.round((W - w) / 2)}px`);
  el.style.setProperty('--vy', `${Math.round((H - h) / 2)}px`);
  el.style.setProperty('--vw', `${Math.round(w)}px`);
}

/**
 * Show a boot failure where the player is looking (the LOADING… screen),
 * in plain words, instead of leaving it on LOADING forever. Styled by
 * `#boot.failed` in hud.css as the in-game NO SIGNAL card: the pixel font
 * (built in JS, no WebGL needed), dim snow behind the words, and the menus'
 * own overlays (the same .fx grain at 24 Hz, scanlines and vignette, from
 * the same noise tiles). Two short lines and a small browser hint; every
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
  boot.style.setProperty('--grain', `url(${noiseTile(96, 'grain')})`);
  boot.style.setProperty('--static', `url(${noiseTile(64, 'static')})`);
  boot.replaceChildren(
    el('fx snow', ''),
    el('osd', '■ ' + (webgl ? ui.webglOsd : ui.startOsd)),
    el('brand', ui.brand),
    el('title', webgl ? ui.webglTitle : ui.startTitle),
    el('body', webgl ? ui.webglBody : ui.startBody),
    el('hint', webgl ? ui.webglHint : ui.startHint),
    el('fx grain', ''),
    el('fx scan', ''),
    el('fx vignette', ''),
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
