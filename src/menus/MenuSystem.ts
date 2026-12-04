import type { GameContext } from '../core/Game';
import type { System } from '../core/types';

/**
 * Phase 1: a click-to-play card (needed for pointer lock and audio unlock)
 * and a pause card. PHASE 2: full main menu, pause menu and settings.
 */
export class MenuSystem implements System {
  private ctx!: GameContext;
  private el!: HTMLElement;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.el = ctx.hud.layer('menu');
  }

  private card(html: string, onClick: () => void): void {
    this.el.innerHTML = `<div class="card">${html}</div>`;
    this.el.classList.add('show');
    const btn = this.el.querySelector('button');
    btn?.addEventListener('click', onClick, { once: true });
    btn?.focus();
  }

  showStart(onStart: () => void): void {
    const logo = this.ctx.assets.getImage('ui.logo');
    this.card(
      `<img src="${logo}" alt="DISTORTED LIGHT" style="width:70%;image-rendering:pixelated" />
       <p class="dim">Phase 1 — test room</p>
       <button type="button">Click to play</button>
       <p class="dim">WASD move · Mouse look · Shift run · C crouch · Tab objective · Esc pause</p>`,
      onStart,
    );
  }

  showPause(onResume: () => void): void {
    this.card(`<h1>PAUSED</h1><button type="button">Resume</button>`, onResume);
  }

  hide(): void {
    this.el.classList.remove('show');
    this.el.innerHTML = '';
  }
}
