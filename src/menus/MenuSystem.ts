import type { GameContext } from '../core/Game';
import type { System } from '../core/types';

/** Controls strip shown on the title and pause cards (matches CLAUDE.md). */
const CONTROLS: [string, string][] = [
  ['WASD', 'move'],
  ['MOUSE', 'look'],
  ['SHIFT', 'run'],
  ['C', 'crouch'],
  ['E', 'use'],
  ['TAB', 'objective'],
  ['ESC', 'pause'],
];

const BOOT = performance.now();

/** VCR counter, H:MM:SS. */
function timecode(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Small deterministic hash so the logo's letters always glitch the same uneven way. */
function rand(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// Standard gamepad mapping
const PAD_A = 0;
const PAD_START = 9;
const PAD_UP = 12;
const PAD_DOWN = 13;

/**
 * Phase 1 cards in the style of a 1998 PlayStation title screen played
 * through a VCR: the title card ("click to play": needed for pointer lock and
 * audio unlock) and the pause card. Mouse, keyboard (arrows, Enter, Space)
 * and gamepad (d-pad, A/Cross, Start) all work.
 *
 * PHASE 2: full main menu (Continue / New Game), pause menu and settings.
 */
export class MenuSystem implements System {
  private ctx!: GameContext;
  private el!: HTMLElement;
  private clockTimer = 0;
  private padRaf = 0;
  private gen = 0;
  private padPrev = new Set<number>();
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.el = ctx.hud.layer('menu');
  }

  get isOpen(): boolean {
    return this.el.classList.contains('show');
  }

  showStart(onStart: () => void): void {
    const ctx = this.ctx;
    const startId = ctx.data.scenes.startScene;
    const where = ctx.data.scenes.scenes[startId]?.title ?? startId;
    this.open(
      'start',
      `<div class="osd osd-tl">&#x25B6; PLAY</div>
       <div class="osd osd-tr">SP <span class="tc">${timecode(performance.now() - BOOT)}</span></div>
       <div class="center">
         ${this.logo()}
         <div class="slogan">&ldquo;STAY BRIGHT. STAY SAFE.&rdquo;</div>
         <div class="items"><button type="button" data-default>CLICK TO PLAY</button></div>
         <div class="hint">or press Enter &middot; &#x2715;/A &middot; START</div>
       </div>
       <div class="foot">
         <div class="build">DEMO DISC &middot; PHASE 1 &mdash; ${esc(where.toUpperCase())}</div>
         <div class="note">Systems check only. Walk, look, crouch, listen.</div>
         <div class="tone">Headphones on. Something here stands too still.</div>
         ${this.controls()}
       </div>`,
      true,
      onStart,
    );
  }

  showPause(onResume: () => void): void {
    const ctx = this.ctx;
    const scene = ctx.scenes.current;
    const where = scene ? (scene.def.title ?? scene.id) : '';
    const objId = ctx.objectives.current;
    const obj = objId ? ctx.data.objectives.objectives[objId]?.text : null;
    this.open(
      'pause',
      `<div class="osd osd-tl"><span class="blink">&#x2016;</span> PAUSE</div>
       <div class="osd osd-tr">SP <span>${timecode(performance.now() - BOOT)}</span></div>
       <div class="center">
         <div class="big">PAUSED</div>
         <div class="where">${esc(where.toUpperCase())}</div>
         ${obj ? `<div class="obj"><b>OBJECTIVE</b>${esc(obj)}</div>` : ''}
         <div class="items"><button type="button" data-default>RESUME</button></div>
         <div class="hint">click &middot; Enter &middot; &#x2715;/A &middot; START</div>
       </div>
       <div class="foot">${this.controls()}</div>`,
      false,
      onResume,
      [PAD_A, PAD_START],
    );
  }

  hide(): void {
    this.el.classList.remove('show');
    this.el.innerHTML = '';
    this.gen++;
    clearInterval(this.clockTimer);
    cancelAnimationFrame(this.padRaf);
    this.padRaf = 0;
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    this.keyHandler = null;
  }

  // ------------------------------------------------------------------ parts

  /** Real ui.logo image if one is supplied, else the typographic placeholder. */
  private logo(): string {
    const assets = this.ctx.assets;
    if (assets.has('ui.logo') && !assets.isPlaceholder('ui.logo')) {
      return `<h1 class="logo"><img src="${assets.getImage('ui.logo')}" alt="DISTORTED LIGHT" /></h1>`;
    }
    const letters = [...'DISTORTED']
      .map((ch, i) => {
        const dur = (3.2 + rand(i, 1) * 5).toFixed(2);
        const delay = (-rand(i, 2) * 6).toFixed(2);
        return `<span style="--dur:${dur}s;--delay:${delay}s">${ch}</span>`;
      })
      .join('');
    return `<h1 class="logo" aria-label="Distorted Light">
        <span class="l1" data-text="DISTORTED" aria-hidden="true">${letters}</span>
        <span class="l2" aria-hidden="true"><i></i>LIGHT<i></i></span>
      </h1>`;
  }

  private controls(): string {
    return `<div class="controls">${CONTROLS.map(([k, v]) => `<span><b>${k}</b>${v}</span>`).join('')}</div>`;
  }

  // ------------------------------------------------------------- mechanics

  private open(kind: 'start' | 'pause', html: string, clickAnywhere: boolean, onChoose: () => void, padKeys = [PAD_A, PAD_START]): void {
    this.hide();
    this.el.innerHTML = `<div class="screen ${kind}">${html}
      <div class="fx grain"></div><div class="fx band"></div><div class="fx scan"></div><div class="fx vignette"></div>
      ${kind === 'pause' ? '<div class="fx pausebar"></div>' : ''}</div>`;
    this.el.classList.add('show');

    let done = false;
    const choose = (e?: Event) => {
      e?.stopPropagation();
      if (done) return;
      done = true;
      onChoose();
    };
    const buttons = [...this.el.querySelectorAll('button')];
    for (const b of buttons) b.addEventListener('click', choose);
    if (clickAnywhere) this.el.querySelector('.screen')!.addEventListener('click', choose);
    (this.el.querySelector('[data-default]') as HTMLElement | null)?.focus({ preventScroll: true });

    // running VCR counter on the title card
    const tc = this.el.querySelector('.tc');
    if (tc) this.clockTimer = window.setInterval(() => (tc.textContent = timecode(performance.now() - BOOT)), 500);

    // keyboard: arrows move the highlight, Enter/Space click (native)
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        e.preventDefault();
        this.moveFocus(e.code === 'ArrowDown' ? 1 : -1);
      } else if ((e.code === 'Enter' || e.code === 'Space') && !(document.activeElement instanceof HTMLButtonElement)) {
        e.preventDefault();
        choose();
      }
    };
    window.addEventListener('keydown', this.keyHandler);

    // gamepad: the game loop does not update systems while a card is up, so poll here
    this.padPrev = this.padButtons();
    const gen = this.gen;
    const poll = () => {
      if (gen !== this.gen) return;
      const now = this.padButtons();
      const pressed = (b: number) => now.has(b) && !this.padPrev.has(b);
      if (pressed(PAD_DOWN)) this.moveFocus(1);
      if (pressed(PAD_UP)) this.moveFocus(-1);
      if (padKeys.some(pressed)) {
        const f = document.activeElement;
        if (f instanceof HTMLButtonElement && this.el.contains(f)) f.click();
        else choose();
      }
      this.padPrev = now;
      if (gen === this.gen) this.padRaf = requestAnimationFrame(poll);
    };
    this.padRaf = requestAnimationFrame(poll);
  }

  private padButtons(): Set<number> {
    const out = new Set<number>();
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      pad.buttons.forEach((b, i) => b.pressed && out.add(i));
      const y = pad.axes[1] ?? 0;
      if (y > 0.6) out.add(PAD_DOWN);
      if (y < -0.6) out.add(PAD_UP);
    }
    return out;
  }

  private moveFocus(dir: number): void {
    const buttons = [...this.el.querySelectorAll('button')];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i + dir + buttons.length) % buttons.length].focus({ preventScroll: true });
  }
}
