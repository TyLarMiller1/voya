import { Game } from './core/Game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hud = document.getElementById('hud') as HTMLElement;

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
 * in plain words, instead of leaving it on LOADING forever.
 */
function bootFailed(err: unknown): void {
  console.error('[boot] the game could not start:', err);
  const boot = document.getElementById('boot');
  if (!boot) return;
  const webgl = isWebGLFailure(err);
  const title = webgl ? 'WebGL is unavailable' : 'The game could not start';
  const body = webgl
    ? 'DISTORTED LIGHT needs WebGL. Turn on hardware acceleration in your browser ' +
      '(Chrome / Edge: Settings → System → "Use graphics acceleration when available"; ' +
      'Firefox: Settings → General → Performance), update your graphics driver, then reload this page.'
    : 'Something went wrong while loading. Reload the page; if it keeps happening, the browser console (F12) has the details.';
  boot.setAttribute('role', 'alert');
  boot.dataset.error = webgl ? 'webgl' : 'start';
  Object.assign(boot.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    padding: '0 10%',
    textAlign: 'center',
    lineHeight: '1.6',
    zIndex: '10',
    background: '#000',
  });
  boot.replaceChildren();
  const h = document.createElement('div');
  h.textContent = title.toUpperCase();
  h.style.color = '#e3a54e';
  const p = document.createElement('div');
  p.textContent = body;
  p.style.maxWidth = '640px';
  boot.append(h, p);
  hud.style.display = 'none';
  canvas.style.display = 'none';
}

try {
  const game = new Game(canvas, hud);
  game.start().catch(bootFailed);
} catch (err) {
  bootFailed(err);
}
