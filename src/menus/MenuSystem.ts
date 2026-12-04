import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import type { SettingsData } from '../core/Settings';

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
const PAD_B = 1;
const PAD_START = 9;
const PAD_UP = 12;
const PAD_DOWN = 13;
const PAD_LEFT = 14;
const PAD_RIGHT = 15;

type NumKey = { [K in keyof SettingsData]: SettingsData[K] extends number ? K : never }[keyof SettingsData];
type BoolKey = { [K in keyof SettingsData]: SettingsData[K] extends boolean ? K : never }[keyof SettingsData];

/** One row of the settings list. All values persist through Settings.set. */
export type SettingOption =
  | { kind: 'range'; key: NumKey; label: string; min: number; max: number; step: number; fmt?: (v: number) => string }
  | { kind: 'toggle'; key: BoolKey; label: string }
  | { kind: 'choice'; key: keyof SettingsData; label: string; values: readonly (string | number)[]; names: readonly string[] };

export const SETTING_OPTIONS: readonly SettingOption[] = [
  { kind: 'range', key: 'sensitivity', label: 'MOUSE SENSITIVITY', min: 0.25, max: 3, step: 0.25, fmt: (v) => `x${v.toFixed(2)}` },
  { kind: 'toggle', key: 'invertY', label: 'INVERT Y' },
  { kind: 'choice', key: 'cameraMotion', label: 'CAMERA MOTION', values: [0, 0.5, 1], names: ['OFF', 'HALF', 'FULL'] },
  { kind: 'toggle', key: 'subtitles', label: 'SUBTITLES' },
  { kind: 'choice', key: 'subtitleSize', label: 'SUBTITLE SIZE', values: ['s', 'm', 'l'], names: ['SMALL', 'MEDIUM', 'LARGE'] },
  { kind: 'range', key: 'ps1Strength', label: 'PS1 EFFECT', min: 0, max: 1, step: 0.25 },
  { kind: 'range', key: 'brightness', label: 'BRIGHTNESS', min: 0.6, max: 1.4, step: 0.1 },
  { kind: 'range', key: 'master', label: 'MASTER VOLUME', min: 0, max: 1, step: 0.1 },
  { kind: 'range', key: 'music', label: 'MUSIC', min: 0, max: 1, step: 0.1 },
  { kind: 'range', key: 'voice', label: 'VOICE', min: 0, max: 1, step: 0.1 },
  { kind: 'range', key: 'effects', label: 'EFFECTS', min: 0, max: 1, step: 0.1 },
];

/** Segments in a slider bar. */
const BAR_SEGMENTS = 10;

interface CardOptions {
  /** A click anywhere on the card picks the default action (title card). */
  clickAnywhere?: boolean;
  /** Gamepad buttons that press the focused item. */
  padKeys?: number[];
  /** Escape / Backspace / B / Start go back (settings). */
  onBack?: () => void;
  /** data-action of the item to focus first (default: [data-default]). */
  focus?: string;
}

/**
 * Cards in the style of a 1998 PlayStation title screen played through a VCR:
 * the title card ("PRESS START": the click is needed for pointer lock and
 * audio unlock), the pause card and the settings list. Mouse, keyboard
 * (arrows, Enter, Space, Esc) and gamepad (d-pad / stick, A, B, Start) all work.
 *
 * PHASE 2: main menu (Continue / New Game).
 */
export class MenuSystem implements System {
  private ctx!: GameContext;
  private el!: HTMLElement;
  private clockTimer = 0;
  private padRaf = 0;
  private gen = 0;
  private padPrev = new Set<number>();
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private kind: string | null = null;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.el = ctx.hud.layer('menu');
  }

  get isOpen(): boolean {
    return this.el.classList.contains('show');
  }

  /** 'start' | 'pause' | 'settings' while a card is up, else null. */
  get screen(): string | null {
    return this.isOpen ? this.kind : null;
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
         <div class="items"><button type="button" class="press" data-action="start" data-default aria-label="Press start"><span class="pt">PRESS START</span></button></div>
         <div class="hint">click &middot; Enter &middot; &#x2715;/A &middot; START</div>
       </div>
       <div class="foot">
         <div class="build">DEMO DISC &middot; PHASE 1 &mdash; ${esc(where.toUpperCase())}</div>
         <div class="note">Systems check only. Walk, look, crouch, listen.</div>
         <div class="tone">Headphones on. Something here stands too still.</div>
         ${this.controls()}
       </div>`,
      () => onStart(),
      { clickAnywhere: true },
    );
  }

  showPause(onResume: () => void, focus?: string): void {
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
         <div class="items">
           <button type="button" data-action="resume" data-default>RESUME</button>
           <button type="button" data-action="settings">SETTINGS</button>
         </div>
         <div class="hint">click &middot; Enter &middot; &#x2715;/A &middot; START</div>
       </div>
       <div class="foot">${this.controls()}</div>`,
      (action) => {
        if (action === 'settings') this.showSettings(() => this.showPause(onResume, 'settings'));
        else onResume();
      },
      { padKeys: [PAD_A], focus, onBack: undefined },
    );
    // Start on the pause card resumes straight away.
    this.extraPad = (pressed) => pressed(PAD_START) && onResume();
  }

  /** Settings list. Changes apply and persist immediately; Back (Esc / B) calls onBack. */
  showSettings(onBack: () => void): void {
    const rows = SETTING_OPTIONS.map(
      (o, i) => `<button type="button" class="opt" data-i="${i}"${i === 0 ? ' data-default' : ''}><span class="ol">${o.label}</span><span class="ov">${this.valueHtml(o)}</span></button>`,
    ).join('');
    this.open(
      'settings',
      `<div class="osd osd-tl">&#x25A0; MENU</div>
       <div class="osd osd-tr">SP <span>${timecode(performance.now() - BOOT)}</span></div>
       <div class="center">
         <div class="big">SETTINGS</div>
         <div class="opts">
           ${rows}
           <div class="sep"></div>
           <div class="acts">
             <button type="button" class="back" data-action="back">BACK</button>
             <button type="button" data-action="reset">DEFAULTS</button>
           </div>
         </div>
         <div class="hint">&#x25C0; &#x25B6; change &middot; Enter select &middot; Esc/B back</div>
       </div>`,
      (action) => {
        if (action === 'back') onBack();
        else if (action === 'reset') {
          this.ctx.settings.reset();
          this.refreshRows();
        }
      },
      { padKeys: [PAD_A], onBack },
    );
    this.extraPad = (pressed) => pressed(PAD_START) && onBack();

    // Rows: click cycles toggles/choices; the arrows step; a click on a bar sets it.
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.opt')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const i = Number(b.dataset.i);
        const o = SETTING_OPTIONS[i];
        const t = e.target as HTMLElement;
        const me = e as MouseEvent;
        if (t.closest('.arr')) this.adjust(i, t.closest('.arr')!.classList.contains('l') ? -1 : 1);
        else if (o.kind === 'range' && t.closest('.bar') && me.detail > 0) {
          const r = t.closest('.bar')!.getBoundingClientRect();
          const f = Math.min(1, Math.max(0, (me.clientX - r.left) / r.width));
          this.setRange(i, o.min + Math.round((f * (o.max - o.min)) / o.step) * o.step);
        } else if (o.kind === 'range') {
          // keyboard Enter / gamepad A on a slider: step up, wrapping to the minimum
          const v = this.ctx.settings.get(o.key);
          this.setRange(i, v >= o.max - 1e-6 ? o.min : v + o.step);
        } else this.adjust(i, 1);
      });
    }
  }

  hide(): void {
    this.el.classList.remove('show');
    this.el.innerHTML = '';
    this.kind = null;
    this.gen++;
    this.extraPad = null;
    clearInterval(this.clockTimer);
    cancelAnimationFrame(this.padRaf);
    this.padRaf = 0;
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    this.keyHandler = null;
  }

  // ----------------------------------------------------------- settings rows

  /** Step a row by dir (-1 / +1). Toggles flip; choices cycle; ranges clamp. */
  adjust(i: number, dir: number): void {
    const o = SETTING_OPTIONS[i];
    const s = this.ctx.settings;
    if (o.kind === 'toggle') s.set(o.key, !s.get(o.key));
    else if (o.kind === 'choice') {
      const cur = o.values.indexOf(s.get(o.key) as never);
      const n = o.values.length;
      s.set(o.key, o.values[(Math.max(0, cur) + dir + n) % n] as never);
    } else this.setRange(i, s.get(o.key) + dir * o.step);
    this.refreshRow(i);
  }

  private setRange(i: number, v: number): void {
    const o = SETTING_OPTIONS[i];
    if (o.kind !== 'range') return;
    const snapped = +Math.min(o.max, Math.max(o.min, Math.round((v - o.min) / o.step) * o.step + o.min)).toFixed(3);
    this.ctx.settings.set(o.key, snapped);
    this.refreshRow(i);
  }

  private valueHtml(o: SettingOption): string {
    const s = this.ctx.settings;
    let val: string;
    if (o.kind === 'toggle') val = s.get(o.key) ? 'ON' : 'OFF';
    else if (o.kind === 'choice') val = o.names[Math.max(0, o.values.indexOf(s.get(o.key) as never))] ?? String(s.get(o.key));
    else if (o.fmt) val = o.fmt(s.get(o.key));
    else {
      const f = (s.get(o.key) - o.min) / (o.max - o.min);
      val = `<span class="bar" style="--seg:${Math.round(f * BAR_SEGMENTS)}" aria-label="${Math.round(f * 100)}%"></span>`;
    }
    return `<span class="arr l">&#x25C0;</span><span class="val">${val}</span><span class="arr r">&#x25B6;</span>`;
  }

  private refreshRow(i: number): void {
    const ov = this.el.querySelector(`button.opt[data-i="${i}"] .ov`);
    if (ov) ov.innerHTML = this.valueHtml(SETTING_OPTIONS[i]);
  }

  private refreshRows(): void {
    SETTING_OPTIONS.forEach((_, i) => this.refreshRow(i));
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

  /** Card-specific gamepad extras (e.g. Start resumes), checked after the common ones. */
  private extraPad: ((pressed: (b: number) => boolean) => void) | null = null;

  private open(kind: 'start' | 'pause' | 'settings', html: string, onAction: (action: string) => void, opts: CardOptions = {}): void {
    this.hide();
    this.kind = kind;
    const padKeys = opts.padKeys ?? [PAD_A, PAD_START];
    this.el.innerHTML = `<div class="screen ${kind}">${html}
      <div class="fx grain"></div><div class="fx band"></div><div class="fx scan"></div><div class="fx vignette"></div>
      ${kind === 'pause' ? '<div class="fx pausebar"></div>' : ''}</div>`;
    this.el.classList.add('show');
    const gen = this.gen;

    // Every action fires at most once per card; a card that replaces this one bumps gen.
    let done = false;
    const act = (action: string) => {
      if (done || gen !== this.gen) return;
      if (action !== 'reset') done = true;
      onAction(action);
    };
    const defaultAction = (this.el.querySelector('[data-default]') as HTMLElement | null)?.dataset.action ?? 'default';
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        act(b.dataset.action!);
      });
    }
    // the cursor follows the mouse, as on a console menu
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button')) b.addEventListener('mouseenter', () => b.focus({ preventScroll: true }));
    if (opts.clickAnywhere) this.el.querySelector('.screen')!.addEventListener('click', () => act(defaultAction));
    const first = (opts.focus && this.el.querySelector(`[data-action="${opts.focus}"]`)) || this.el.querySelector('[data-default]');
    (first as HTMLElement | null)?.focus({ preventScroll: true });

    // running VCR counter on the title card
    const tc = this.el.querySelector('.tc');
    if (tc) this.clockTimer = window.setInterval(() => (tc.textContent = timecode(performance.now() - BOOT)), 500);

    const focusedRow = (): number => {
      const f = document.activeElement as HTMLElement | null;
      return f && this.el.contains(f) && f.dataset.i !== undefined ? Number(f.dataset.i) : -1;
    };

    // keyboard: arrows move the highlight / change a value, Enter/Space click (native), Esc backs out
    this.keyHandler = (e: KeyboardEvent) => {
      if (gen !== this.gen) return;
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        e.preventDefault();
        this.moveFocus(e.code === 'ArrowDown' ? 1 : -1);
      } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const i = focusedRow();
        if (i >= 0) {
          e.preventDefault();
          this.adjust(i, e.code === 'ArrowRight' ? 1 : -1);
        }
      } else if ((e.code === 'Escape' || e.code === 'Backspace') && opts.onBack) {
        e.preventDefault();
        if (!done) {
          done = true;
          opts.onBack();
        }
      } else if ((e.code === 'Enter' || e.code === 'Space') && !(document.activeElement instanceof HTMLButtonElement && this.el.contains(document.activeElement))) {
        e.preventDefault();
        act(defaultAction);
      }
    };
    window.addEventListener('keydown', this.keyHandler);

    // gamepad: the game loop does not update systems while a card is up, so poll here
    this.padPrev = this.padButtons();
    const poll = () => {
      if (gen !== this.gen) return;
      const now = this.padButtons();
      const pressed = (b: number) => now.has(b) && !this.padPrev.has(b);
      this.padPrev = now;
      if (pressed(PAD_DOWN)) this.moveFocus(1);
      if (pressed(PAD_UP)) this.moveFocus(-1);
      if (pressed(PAD_LEFT) || pressed(PAD_RIGHT)) {
        const i = focusedRow();
        if (i >= 0) this.adjust(i, pressed(PAD_RIGHT) ? 1 : -1);
      }
      if (pressed(PAD_B) && opts.onBack && !done) {
        done = true;
        opts.onBack();
      } else if (padKeys.some(pressed)) {
        const f = document.activeElement;
        if (f instanceof HTMLButtonElement && this.el.contains(f)) f.click();
        else act(defaultAction);
      } else if (gen === this.gen) this.extraPad?.(pressed);
      if (gen === this.gen) this.padRaf = requestAnimationFrame(poll);
    };
    this.padRaf = requestAnimationFrame(poll);
  }

  private padButtons(): Set<number> {
    const out = new Set<number>();
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      pad.buttons.forEach((b, i) => b.pressed && out.add(i));
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      if (y > 0.6) out.add(PAD_DOWN);
      if (y < -0.6) out.add(PAD_UP);
      if (x > 0.6) out.add(PAD_RIGHT);
      if (x < -0.6) out.add(PAD_LEFT);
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
