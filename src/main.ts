import { Game } from './core/Game';
import { loadPixelFont } from './ui/pixelFont';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;
const boot = document.getElementById('boot');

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
 * Show a boot failure where the player is looking (the LOADING… screen),
 * in plain words, instead of leaving it on LOADING forever. Styled by
 * `#boot.failed` in hud.css: the pixel font (built in JS, no WebGL needed)
 * with CSS-only grain and scanlines, so even this screen feels like the game.
 */
function bootFailed(err: unknown): void {
  console.error('[boot] the game could not start:', err);
  if (!boot) return;
  void loadPixelFont();
  const webgl = isWebGLFailure(err);
  const title = webgl ? 'WebGL is unavailable' : 'The game could not start';
  const body = webgl
    ? 'DISTORTED LIGHT needs WebGL. Turn on hardware acceleration in your browser ' +
      '(Chrome / Edge: Settings > System > "Use graphics acceleration when available"; ' +
      'Firefox: Settings > General > Performance), update your graphics driver, then reload this page.'
    : 'Something went wrong while loading. Reload the page; if it keeps happening, the browser console (F12) has the details.';
  boot.hidden = false;
  boot.setAttribute('role', 'alert');
  boot.dataset.error = webgl ? 'webgl' : 'start';
  boot.className = 'failed';
  const el = (cls: string, text: string) => {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    return d;
  };
  boot.replaceChildren(
    el('osd', webgl ? '■ NO SIGNAL' : '■ STOP'),
    el('brand', 'DISTORTED LIGHT'),
    el('title', title.toUpperCase()),
    el('body', body),
    el('hint', 'RELOAD THE PAGE TO TRY AGAIN'),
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
