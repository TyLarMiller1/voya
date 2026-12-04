import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import { BINDABLE_ACTIONS, RESERVED_KEYS, SETTING_RANGES, type BindableAction, type BoolSettingKey, type NumSettingKey, type SettingsData } from '../core/Settings';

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

const KEY_NAMES: Record<string, string> = {
  ShiftLeft: 'SHIFT',
  ShiftRight: 'R-SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'R-CTRL',
  AltLeft: 'ALT',
  AltRight: 'R-ALT',
  Space: 'SPACE',
  Tab: 'TAB',
  Enter: 'ENTER',
  Backspace: 'BKSP',
  CapsLock: 'CAPS',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  PageUp: 'PG UP',
  PageDown: 'PG DN',
};

/** Short on-screen name of a KeyboardEvent.code: KeyW -> "W", ShiftLeft -> "SHIFT", Numpad8 -> "NUM 8". */
export function keyLabel(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1];
  m = /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code);
  if (m) return `NUM ${m[1].toUpperCase()}`;
  return code.toUpperCase();
}

// Standard gamepad mapping
const PAD_A = 0;
const PAD_B = 1;
const PAD_START = 9;
const PAD_UP = 12;
const PAD_DOWN = 13;
const PAD_LEFT = 14;
const PAD_RIGHT = 15;

/** One row of the settings list. All values persist through Settings.set. */
export type SettingOption =
  | { kind: 'range'; key: NumSettingKey; label: string; min: number; max: number; step: number; fmt?: (v: number) => string }
  | { kind: 'toggle'; key: BoolSettingKey; label: string }
  | { kind: 'choice'; key: keyof SettingsData; label: string; values: readonly (string | number)[]; names: readonly string[] };

/** A slider row; its range and step come from SETTING_RANGES (the same limits Settings clamps stored values to). */
const range = (key: NumSettingKey, label: string, fmt?: (v: number) => string): SettingOption => ({ kind: 'range', key, label, ...SETTING_RANGES[key], fmt });
const times = (v: number) => `x${v.toFixed(2)}`;

export const SETTING_OPTIONS: readonly SettingOption[] = [
  range('sensitivity', 'MOUSE SENSITIVITY', times),
  range('padSensitivity', 'PAD SENSITIVITY', times),
  { kind: 'toggle', key: 'invertY', label: 'INVERT Y' },
  { kind: 'choice', key: 'runMode', label: 'RUN', values: ['hold', 'toggle'], names: ['HOLD', 'TOGGLE'] },
  { kind: 'choice', key: 'crouchMode', label: 'CROUCH', values: ['toggle', 'hold'], names: ['TOGGLE', 'HOLD'] },
  { kind: 'choice', key: 'cameraMotion', label: 'CAMERA MOTION', values: [0, 0.5, 1], names: ['OFF', 'HALF', 'FULL'] },
  { kind: 'toggle', key: 'subtitles', label: 'SUBTITLES' },
  { kind: 'choice', key: 'subtitleSize', label: 'SUBTITLE SIZE', values: ['s', 'm', 'l'], names: ['SMALL', 'MEDIUM', 'LARGE'] },
  range('ps1Strength', 'PS1 EFFECT'),
  range('brightness', 'BRIGHTNESS'),
  range('master', 'MASTER VOLUME'),
  range('music', 'MUSIC'),
  range('voice', 'VOICE'),
  range('effects', 'EFFECTS'),
];

/** Segments in a slider bar. */
const BAR_SEGMENTS = 10;

type CardKind = 'start' | 'pause' | 'settings' | 'controls';

interface CardOptions {
  /** A click anywhere on the card picks the default action (title card). */
  clickAnywhere?: boolean;
  /** Gamepad buttons that press the focused item. */
  padKeys?: number[];
  /** Escape / Backspace / B go back (settings, controls) or resume (pause). */
  onBack?: () => void;
  /** data-action of the item to focus first (default: [data-default]). */
  focus?: string;
}

/**
 * Cards in the style of a 1998 PlayStation title screen played through a VCR:
 * the title card ("PRESS START": the click is needed for pointer lock and
 * audio unlock), the pause card, the settings list and the CONTROLS
 * (key rebinding) list. Mouse, keyboard (arrows, Enter, Space, Esc) and
 * gamepad (d-pad / stick, A, B, Start) all work everywhere.
 *
 * Esc / Backspace / B: pause card -> resume; settings -> pause card;
 * controls -> settings; while waiting for a key -> cancel the rebind.
 *
 * User-facing copy (title lines, controls strip, action names) is in
 * src/data/ui.json; the controls strip shows the keys actually bound.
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
  private kind: CardKind | null = null;
  /** Action waiting for a key on the CONTROLS card, with its cancel/finish hook. */
  private capture: { action: BindableAction; stop: () => void } | null = null;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.el = ctx.hud.layer('menu');
  }

  get isOpen(): boolean {
    return this.el.classList.contains('show');
  }

  /** 'start' | 'pause' | 'settings' | 'controls' while a card is up, else null. */
  get screen(): CardKind | null {
    return this.isOpen ? this.kind : null;
  }

  /** The action waiting for a key on the CONTROLS card, or null. */
  get capturing(): BindableAction | null {
    return this.capture?.action ?? null;
  }

  showStart(onStart: () => void): void {
    const ctx = this.ctx;
    const ui = ctx.data.ui.title;
    const startId = ctx.data.scenes.startScene;
    const where = ctx.data.scenes.scenes[startId]?.title ?? startId;
    this.open(
      'start',
      `<div class="osd osd-tl">&#x25B6; PLAY</div>
       <div class="osd osd-tr">SP <span class="tc">${timecode(performance.now() - BOOT)}</span></div>
       <div class="center">
         ${this.logo()}
         <div class="slogan">${esc(ui.slogan)}</div>
         <div class="items"><button type="button" class="press" data-action="start" data-default aria-label="Press start"><span class="pt">${esc(ui.press)}</span></button></div>
         <div class="hint">${esc(ui.hint)}</div>
       </div>
       <div class="foot">
         <div class="build">${esc(ui.build.replace('{scene}', where.toUpperCase()))}</div>
         <div class="note">${esc(ui.note)}</div>
         <div class="tone">${esc(ui.tone)}</div>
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
         <div class="hint">Enter select &middot; Esc/B resume &middot; START resume</div>
       </div>
       <div class="foot">${this.controls()}</div>`,
      (action) => {
        if (action === 'settings') this.showSettings(() => this.showPause(onResume, 'settings'));
        else onResume();
      },
      // Esc / Backspace / B resume, like Start: the card is one press away from play.
      { padKeys: [PAD_A], focus, onBack: onResume },
    );
    this.extraPad = (pressed) => pressed(PAD_START) && onResume();
  }

  /** Settings list. Changes apply and persist immediately; Back (Esc / B) calls onBack. */
  showSettings(onBack: () => void, focus?: string): void {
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
           <div class="list" tabindex="-1">
             ${rows}
             <button type="button" class="opt link" data-action="controls"><span class="ol">CONTROLS</span><span class="ov"><span class="val">KEYS &#x25B6;</span></span></button>
           </div>
           <div class="more up" aria-hidden="true">&#x25B2;</div>
           <div class="more down" aria-hidden="true">&#x25BC;</div>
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
        else if (action === 'controls') this.showControls(() => this.showSettings(onBack, 'controls'));
        else if (action === 'reset') {
          this.ctx.settings.reset();
          this.refreshRows();
        }
      },
      { padKeys: [PAD_A], onBack, focus },
    );
    this.extraPad = (pressed) => pressed(PAD_START) && onBack();
    this.wireScrollList();

    // Rows: click cycles toggles/choices; the arrows step; a click on a bar sets it.
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.opt[data-i]')) {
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

  /**
   * CONTROLS: one row per rebindable action. Enter / click / A on a row waits
   * for a key ("PRESS A KEY"); Esc or B cancels. Rows that share a key are
   * marked and named in the status line. DEFAULT KEYS restores all of them.
   */
  showControls(onBack: () => void): void {
    const names = this.ctx.data.ui.actions;
    const rows = BINDABLE_ACTIONS.map(
      (a, i) =>
        `<button type="button" class="opt bind" data-bind="${a}"${i === 0 ? ' data-default' : ''}><span class="ol">${esc(names[a])}</span><span class="ov"><span class="val key"></span></span></button>`,
    ).join('');
    this.open(
      'controls',
      `<div class="osd osd-tl">&#x25A0; MENU</div>
       <div class="osd osd-tr">SP <span>${timecode(performance.now() - BOOT)}</span></div>
       <div class="center">
         <div class="big">CONTROLS</div>
         <div class="opts">
           <div class="list">${rows}</div>
           <div class="status" aria-live="polite"></div>
           <div class="acts">
             <button type="button" class="back" data-action="back">BACK</button>
             <button type="button" data-action="reset">DEFAULT KEYS</button>
           </div>
         </div>
         <div class="hint">Enter rebind &middot; Esc/B back</div>
       </div>`,
      (action) => {
        if (action === 'back') onBack();
        else if (action === 'reset') {
          this.ctx.settings.resetBindings();
          this.refreshBindings();
        }
      },
      { padKeys: [PAD_A], onBack },
    );
    this.extraPad = (pressed) => pressed(PAD_START) && !this.capture && onBack();
    this.refreshBindings();
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.bind')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = b.dataset.bind as BindableAction;
        if (this.capture?.action === action) this.capture.stop();
        else this.beginCapture(action, b);
      });
    }
  }

  hide(): void {
    this.capture?.stop();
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

  // ------------------------------------------------------------ controls rows

  /** Key names on every CONTROLS row, conflicts marked, status line updated. */
  private refreshBindings(message?: string): void {
    const s = this.ctx.settings;
    const conflicts = s.conflicts();
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.bind')) {
      const a = b.dataset.bind as BindableAction;
      const val = b.querySelector('.val') as HTMLElement;
      const waiting = this.capture?.action === a;
      b.classList.toggle('waiting', waiting);
      b.classList.toggle('conflict', conflicts.has(a));
      const code = s.binding(a);
      // Tab always shows the objective too (a fixed key): say so beside a rebound key
      val.textContent = waiting ? 'PRESS A KEY' : keyLabel(code) + (a === 'objective' && code !== 'Tab' ? '+TAB' : '');
    }
    const status = this.el.querySelector('.status');
    if (!status) return;
    if (message !== undefined) status.textContent = message;
    else if (this.capture) status.textContent = 'Press a key for ' + this.ctx.data.ui.actions[this.capture.action] + ' · Esc cancels';
    else if (conflicts.size) {
      const names = this.ctx.data.ui.actions;
      const first = [...conflicts][0];
      const code = s.binding(first);
      status.textContent = `! ${keyLabel(code)} is bound to ${s.actionsOn(code).map((a) => names[a]).join(' and ')}`;
    } else status.textContent = '';
    status.classList.toggle('bad', !!conflicts.size && !this.capture && message === undefined);
  }

  /** Wait for the next key for `action`. Esc (or gamepad B) cancels; reserved keys are refused. */
  private beginCapture(action: BindableAction, row: HTMLButtonElement): void {
    this.capture?.stop();
    const gen = this.gen;
    const onKey = (e: KeyboardEvent) => {
      // Capture phase on window: the card's own keys (arrows, Esc = back) and Input never see it.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        stop();
        this.refreshBindings('Cancelled');
        return;
      }
      if (RESERVED_KEYS.has(e.code) || !e.code) {
        this.refreshBindings(`${keyLabel(e.code || e.key)} is reserved · press another key`);
        return;
      }
      stop();
      this.ctx.settings.bind(action, e.code);
      this.refreshBindings();
      row.focus({ preventScroll: true });
    };
    const stop = () => {
      window.removeEventListener('keydown', onKey, true);
      if (this.capture?.stop === stop) this.capture = null;
      if (gen === this.gen) this.refreshBindings();
    };
    window.addEventListener('keydown', onKey, true);
    this.capture = { action, stop };
    this.refreshBindings();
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

  /** Controls strip from ui.json, with the keys the player has actually bound ("WASD" when all four are single letters). */
  private controls(): string {
    const s = this.ctx.settings;
    const items = this.ctx.data.ui.controls.map((c) => {
      let k: string;
      if (c.actions) {
        const labels = c.actions.map((a) => keyLabel(s.binding(a)));
        k = labels.every((l) => l.length === 1) ? labels.join('') : labels.join('/');
      } else k = c.key;
      return `<span><b>${esc(k)}</b>${esc(c.label)}</span>`;
    });
    return `<div class="controls">${items.join('')}</div>`;
  }

  /**
   * Settings list taller than the card: it scrolls to keep the focused row in
   * view (no browser scrollIntoView: that would also scroll the HUD), with
   * ▲ / ▼ marks while there is more above or below.
   */
  private wireScrollList(): void {
    const list = this.el.querySelector<HTMLElement>('.opts .list');
    const opts = this.el.querySelector<HTMLElement>('.opts');
    if (!list || !opts) return;
    const marks = () => {
      opts.classList.toggle('more-up', list.scrollTop > 3);
      opts.classList.toggle('more-down', list.scrollTop + list.clientHeight < list.scrollHeight - 3);
    };
    list.addEventListener('focusin', (e) => {
      const row = e.target as HTMLElement;
      // first / last row: all the way, padding included, so no stale ▲ / ▼
      if (row === list.firstElementChild) list.scrollTop = 0;
      else if (row === list.lastElementChild) list.scrollTop = list.scrollHeight;
      else {
        const top = row.offsetTop - list.offsetTop;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight;
      }
      marks();
    });
    list.addEventListener('scroll', marks);
    marks();
    // the focused row may start below the fold (e.g. back from CONTROLS)
    const f = document.activeElement as HTMLElement | null;
    if (f && list.contains(f)) f.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  }

  // ------------------------------------------------------------- mechanics

  /** Card-specific gamepad extras (e.g. Start resumes), checked after the common ones. */
  private extraPad: ((pressed: (b: number) => boolean) => void) | null = null;

  private open(kind: CardKind, html: string, onAction: (action: string) => void, opts: CardOptions = {}): void {
    this.hide();
    this.kind = kind;
    const padKeys = opts.padKeys ?? [PAD_A, PAD_START];
    // .controls is the controls strip's class, so the CONTROLS card is .controls-card
    this.el.innerHTML = `<div class="screen ${kind === 'controls' ? 'controls-card' : kind}">${html}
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
    const back = () => {
      if (done || gen !== this.gen || !opts.onBack) return;
      done = true;
      opts.onBack();
    };
    const defaultAction = (this.el.querySelector('[data-default]') as HTMLElement | null)?.dataset.action ?? 'default';
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        act(b.dataset.action!);
      });
    }
    // the cursor follows the mouse, as on a console menu (not while a rebind waits for its key)
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button'))
      b.addEventListener('mouseenter', () => {
        if (!this.capture) b.focus({ preventScroll: true });
      });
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
      if (gen !== this.gen || this.capture) return;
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
        back();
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
      if (this.capture) {
        // waiting for a keyboard key: B cancels, nothing else moves
        if (pressed(PAD_B)) {
          this.capture.stop();
          this.refreshBindings('Cancelled');
        }
      } else {
        if (pressed(PAD_DOWN)) this.moveFocus(1);
        if (pressed(PAD_UP)) this.moveFocus(-1);
        if (pressed(PAD_LEFT) || pressed(PAD_RIGHT)) {
          const i = focusedRow();
          if (i >= 0) this.adjust(i, pressed(PAD_RIGHT) ? 1 : -1);
        }
        if (pressed(PAD_B) && opts.onBack) back();
        else if (padKeys.some(pressed)) {
          const f = document.activeElement;
          if (f instanceof HTMLButtonElement && this.el.contains(f)) f.click();
          else act(defaultAction);
        } else if (gen === this.gen) this.extraPad?.(pressed);
      }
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
