import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import { BINDABLE_ACTIONS, RESERVED_KEYS, isBindableCode, type BindableAction } from '../core/Settings';
import type { UiText } from '../data/schema';
import { SETTING_ROWS, type SettingRow } from './settingRows';
import { HoldRepeat } from './holdRepeat';
import { fill, keyLabel } from '../ui/keyLabel';

export { fill, keyLabel } from '../ui/keyLabel';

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
/** Directions that auto-repeat while held (HoldRepeat: 0.4 s, then every 0.08 s). */
const PAD_DIRS = [PAD_UP, PAD_DOWN, PAD_LEFT, PAD_RIGHT] as const;

export { SETTING_ROWS } from './settingRows';

/** Segments in a slider bar. */
const BAR_SEGMENTS = 10;

type CardKind = 'start' | 'pause' | 'settings' | 'controls';

/** Title card actions: PRESS START, or CONTINUE / NEW GAME when a save exists. */
export interface StartOptions {
  hasSave: boolean;
  onStart: () => void;
  onContinue: () => void;
  onNewGame: () => void;
}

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
 * Every word on these cards is in src/data/ui.json (validated); the controls
 * strip shows the keys actually bound, the CONTROLS card shows each action's
 * key and gamepad button (for the pad layout chosen in SETTINGS).
 * The title card offers CONTINUE / NEW GAME when a save exists; the pause
 * card offers QUIT TO TITLE (ctx.game.toTitle()).
 * With REDUCE FLASHING on, every blink and flicker on the cards stops.
 *
 * Gamepad parity: the pause card's controls strip and hint follow
 * input.lastDevice (pad glyphs from ui.json strip[].pad once the pad was
 * used, keys again after a key press), live while the card is up. A held
 * d-pad or stick repeats after 0.4 s, then every 0.08 s (lists and sliders).
 */
export class MenuSystem implements System {
  private ctx!: GameContext;
  private el!: HTMLElement;
  private clockTimer = 0;
  private padRaf = 0;
  private gen = 0;
  private padPrev = new Set<number>();
  private repeat = new Map<number, HoldRepeat>(PAD_DIRS.map((b) => [b, new HoldRepeat()]));
  /** Directions held when the card opened: they act only after being released once. */
  private padBlocked = new Set<number>();
  /** Device the controls strip / hint were drawn for. */
  private stripDevice: 'kbm' | 'gamepad' = 'kbm';
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private kind: CardKind | null = null;
  /** Action waiting for a key on the CONTROLS card, with its cancel/finish hook. */
  private capture: { action: BindableAction; stop: () => void } | null = null;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.el = ctx.hud.layer('menu');
  }

  private get ui(): UiText {
    return this.ctx.data.ui;
  }

  /** Common OSD corners: label top-left, VCR counter top-right. */
  private osd(left: string, live = false): string {
    return `<div class="osd osd-tl">${left}</div>
       <div class="osd osd-tr">SP <span${live ? ' class="tc"' : ''}>${timecode(performance.now() - BOOT)}</span></div>`;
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

  showStart(opts: StartOptions): void {
    const ui = this.ui.title;
    const items = opts.hasSave
      ? `<button type="button" data-action="continue" data-default>${esc(ui.continue)}</button>
         <button type="button" data-action="new">${esc(ui.newGame)}</button>`
      : `<button type="button" class="press" data-action="start" data-default aria-label="${esc(ui.press)}"><span class="pt">${esc(ui.press)}</span></button>`;
    this.open(
      'start',
      `${this.osd(`&#x25B6; ${esc(ui.osd)}`, true)}
       <div class="center">
         ${this.logo()}
         <div class="slogan">${esc(ui.slogan)}</div>
         <div class="items${opts.hasSave ? ' menu' : ''}">${items}</div>
       </div>
       <div class="foot"><div class="tone">${esc(ui.tone)}</div></div>`,
      (action) => {
        if (action === 'continue') opts.onContinue();
        else if (action === 'new') opts.onNewGame();
        else opts.onStart();
      },
      // with a save, a stray click must not pick for the player
      { clickAnywhere: !opts.hasSave },
    );
  }

  showPause(onResume: () => void, focus?: string): void {
    const ctx = this.ctx;
    const ui = this.ui.pause;
    const scene = ctx.scenes.current;
    const where = scene ? (scene.def.title ?? scene.id) : '';
    const objId = ctx.objectives.current;
    const obj = objId ? ctx.data.objectives.objectives[objId]?.text : null;
    this.open(
      'pause',
      `${this.osd(`<span class="blink">&#x2016;</span> ${esc(ui.osd)}`)}
       <div class="center">
         <div class="big">${esc(ui.title)}</div>
         <div class="where">${esc(where.toUpperCase())}</div>
         ${obj ? `<div class="obj"><b>${esc(ui.objective)}</b>${esc(obj)}</div>` : ''}
         <div class="items">
           <button type="button" data-action="resume" data-default>${esc(ui.resume)}</button>
           <button type="button" data-action="settings">${esc(ui.settings)}</button>
           <button type="button" data-action="quit">${esc(ui.quit)}</button>
         </div>
         <div class="hint">${esc(this.pauseHint())}</div>
       </div>
       <div class="foot">${this.controls()}</div>`,
      (action) => {
        if (action === 'settings') this.showSettings(() => this.showPause(onResume, 'settings'));
        else if (action === 'quit') void ctx.game.toTitle();
        else onResume();
      },
      // Esc / Backspace / B resume, like Start: the card is one press away from play.
      { padKeys: [PAD_A], focus, onBack: onResume },
    );
    this.extraPad = (pressed) => pressed(PAD_START) && onResume();
  }

  /** Settings list. Changes apply and persist immediately; Back (Esc / B) calls onBack. */
  showSettings(onBack: () => void, focus?: string): void {
    const ui = this.ui.settings;
    const rows = SETTING_ROWS.map(
      (o, i) =>
        `<button type="button" class="opt" data-i="${i}" data-key="${o.key}"${i === 0 ? ' data-default' : ''}><span class="ol">${esc(ui.rows[o.key] ?? o.key)}</span><span class="ov">${this.valueHtml(o)}</span></button>`,
    ).join('');
    this.open(
      'settings',
      `${this.osd(`&#x25A0; ${esc(ui.osd)}`)}
       <div class="center">
         <div class="big">${esc(ui.title)}</div>
         <div class="opts">
           <div class="list" tabindex="-1">
             ${rows}
             <button type="button" class="opt link" data-action="controls"><span class="ol">${esc(ui.controls)}</span><span class="ov"><span class="val">${esc(ui.controlsValue)}</span></span></button>
           </div>
           <div class="more up" aria-hidden="true">&#x25B2;</div>
           <div class="more down" aria-hidden="true">&#x25BC;</div>
           <div class="sep"></div>
           <div class="acts">
             <button type="button" class="back" data-action="back">${esc(ui.back)}</button>
             <button type="button" data-action="reset">${esc(ui.defaults)}</button>
           </div>
         </div>
         <div class="hint">${esc(ui.hint)}</div>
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
        const o = SETTING_ROWS[i];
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
   * CONTROLS: one row per rebindable action, with its key and its gamepad
   * button (for the pad layout chosen in SETTINGS). Enter / click / A on a
   * row waits for a key ("PRESS A KEY"); Esc or B cancels. A key that another
   * action had is swapped: that action takes the old key, and the status
   * line says so. DEFAULT KEYS restores all of them.
   */
  showControls(onBack: () => void): void {
    const ui = this.ui.controls;
    const names = this.ui.actions;
    const sticks = ui.sticks[this.ctx.settings.get('padLayout')] ?? ui.sticks.standard;
    const rows = BINDABLE_ACTIONS.map(
      (a, i) =>
        `<button type="button" class="opt bind" data-bind="${a}"${i === 0 ? ' data-default' : ''}><span class="ol">${esc(names[a])}</span><span class="ov"><span class="val key"></span><span class="pad">${esc(fill(ui.pad[a], sticks))}</span></span></button>`,
    ).join('');
    const layoutName = this.ui.settings.values.padLayout?.[this.ctx.settings.get('padLayout')] ?? this.ctx.settings.get('padLayout');
    this.open(
      'controls',
      `${this.osd(`&#x25A0; ${esc(ui.osd)}`)}
       <div class="center">
         <div class="big">${esc(ui.title)}</div>
         <div class="opts">
           <div class="head" aria-hidden="true"><span class="ol"></span><span class="ov"><span class="val">${esc(ui.keyHeader)}</span><span class="pad">${esc(ui.padHeader)}</span></span></div>
           <div class="list">${rows}</div>
           <div class="layout">${esc(fill(ui.layout, { layout: layoutName }))}</div>
           <div class="padnote">${esc(ui.padNote)}</div>
           <div class="status" aria-live="polite"></div>
           <div class="acts">
             <button type="button" class="back" data-action="back">${esc(ui.back)}</button>
             <button type="button" data-action="reset">${esc(ui.defaults)}</button>
           </div>
         </div>
         <div class="hint">${esc(ui.hint)}</div>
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
    const o = SETTING_ROWS[i];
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
    const o = SETTING_ROWS[i];
    if (o.kind !== 'range') return;
    const snapped = +Math.min(o.max, Math.max(o.min, Math.round((v - o.min) / o.step) * o.step + o.min)).toFixed(3);
    this.ctx.settings.set(o.key, snapped);
    this.refreshRow(i);
  }

  private valueHtml(o: SettingRow): string {
    const s = this.ctx.settings;
    const ui = this.ui.settings;
    let val: string;
    if (o.kind === 'toggle') val = esc(s.get(o.key) ? ui.on : ui.off);
    else if (o.kind === 'choice') val = esc(ui.values[o.key]?.[String(s.get(o.key))] ?? String(s.get(o.key)));
    else if (o.fmt === 'times') val = `x${s.get(o.key).toFixed(2)}`;
    else {
      const f = (s.get(o.key) - o.min) / (o.max - o.min);
      val = `<span class="bar" style="--seg:${Math.round(f * BAR_SEGMENTS)}" aria-label="${Math.round(f * 100)}%"></span>`;
    }
    return `<span class="arr l">&#x25C0;</span><span class="val">${val}</span><span class="arr r">&#x25B6;</span>`;
  }

  private refreshRow(i: number): void {
    const ov = this.el.querySelector(`button.opt[data-i="${i}"] .ov`);
    if (ov) ov.innerHTML = this.valueHtml(SETTING_ROWS[i]);
  }

  private refreshRows(): void {
    SETTING_ROWS.forEach((_, i) => this.refreshRow(i));
  }

  // ------------------------------------------------------------ controls rows

  /** Key names on every CONTROLS row, conflicts marked, status line updated. */
  private refreshBindings(message?: string): void {
    const s = this.ctx.settings;
    const ui = this.ui.controls;
    const names = this.ui.actions;
    const conflicts = s.conflicts();
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.bind')) {
      const a = b.dataset.bind as BindableAction;
      const val = b.querySelector('.val') as HTMLElement;
      const waiting = this.capture?.action === a;
      b.classList.toggle('waiting', waiting);
      b.classList.toggle('conflict', conflicts.has(a));
      const code = s.binding(a);
      // Tab always shows the objective too (a fixed key): say so beside a rebound key
      val.textContent = waiting ? ui.pressKey : keyLabel(code) + (a === 'objective' && code !== 'Tab' ? ui.tabToo : '');
    }
    const status = this.el.querySelector('.status');
    if (!status) return;
    let bad = false;
    if (message !== undefined) status.textContent = message;
    else if (this.capture) status.textContent = fill(ui.waiting, { action: names[this.capture.action] });
    else if (conflicts.size) {
      // only possible with keys stored before swapping existed: name it until the player fixes it
      const first = [...conflicts][0];
      const code = s.binding(first);
      status.textContent = fill(ui.conflict, { key: keyLabel(code), actions: s.actionsOn(code).map((a) => names[a]).join(ui.and) });
      bad = true;
    } else status.textContent = '';
    status.classList.toggle('bad', bad);
  }

  /** Wait for the next key for `action`. Esc (or gamepad B) cancels; reserved keys are refused; a taken key is swapped. */
  private beginCapture(action: BindableAction, row: HTMLButtonElement): void {
    this.capture?.stop();
    const gen = this.gen;
    const ui = this.ui.controls;
    const onKey = (e: KeyboardEvent) => {
      // Capture phase on window: the card's own keys (arrows, Esc = back) and Input never see it.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') {
        stop();
        this.refreshBindings(ui.cancelled);
        return;
      }
      if (RESERVED_KEYS.has(e.code) || !e.code) {
        this.refreshBindings(fill(ui.reserved, { key: keyLabel(e.code || e.key) }));
        return;
      }
      stop();
      const s = this.ctx.settings;
      // swap only when the old key can go to the other action (not a fixed key such as Tab)
      const before = s.binding(action);
      const r = isBindableCode(before) ? s.bindSwap(action, e.code) : (s.bind(action, e.code), { swapped: null, oldKey: before });
      this.refreshBindings(
        r.swapped ? fill(ui.swapped, { key: keyLabel(e.code), other: this.ui.actions[r.swapped], old: keyLabel(r.oldKey) }) : undefined,
      );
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

  /**
   * Controls strip from ui.json "strip": with the keyboard, the keys the
   * player has actually bound ("WASD" when all four are single letters);
   * when the gamepad was used last, each entry's `pad` glyph (sticks named
   * for the PAD LAYOUT preset).
   */
  private controls(): string {
    const s = this.ctx.settings;
    const pad = this.ctx.input.lastDevice === 'gamepad';
    this.stripDevice = pad ? 'gamepad' : 'kbm';
    const sticks = this.ui.controls.sticks[s.get('padLayout')] ?? this.ui.controls.sticks.standard;
    const items = this.ui.strip.map((c) => {
      let k: string;
      if (pad) k = fill(c.pad, sticks);
      else if (c.actions) {
        const labels = c.actions.map((a) => keyLabel(s.binding(a)));
        k = labels.every((l) => l.length === 1) ? labels.join('') : labels.join('/');
      } else k = c.key;
      return `<span><b>${esc(k)}</b>${esc(c.label)}</span>`;
    });
    return `<div class="controls${pad ? ' pad' : ''}">${items.join('')}</div>`;
  }

  /** The pause card's hint line, for the device used last. */
  private pauseHint(): string {
    return this.ctx.input.lastDevice === 'gamepad' ? this.ui.pause.padHint : this.ui.pause.hint;
  }

  /** The device changed while the pause card is up: redraw its strip and hint. */
  private refreshDevice(): void {
    if (this.kind !== 'pause') return;
    const dev = this.ctx.input.lastDevice === 'gamepad' ? 'gamepad' : 'kbm';
    if (dev === this.stripDevice) return;
    const foot = this.el.querySelector('.foot');
    if (foot) foot.innerHTML = this.controls();
    const hint = this.el.querySelector('.center .hint');
    if (hint) hint.textContent = this.pauseHint();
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
      this.ctx.input.lastDevice = 'kbm';
      this.refreshDevice();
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
    // a direction already held as the card opens (the press that opened it) waits for its release
    this.padBlocked = new Set(PAD_DIRS.filter((b) => this.padPrev.has(b)));
    for (const r of this.repeat.values()) r.reset();
    const poll = () => {
      if (gen !== this.gen) return;
      const now = this.padButtons();
      // compare with the buttons held last poll: capture them before moving on
      const prev = this.padPrev;
      const pressed = (b: number) => now.has(b) && !prev.has(b);
      this.padPrev = now;
      if (now.size) this.ctx.input.lastDevice = 'gamepad';
      this.refreshDevice();
      // held directions: a press, then auto-repeat (HoldRepeat)
      const t = performance.now();
      const fire = (b: number): boolean => {
        if (this.padBlocked.has(b)) {
          if (!now.has(b)) this.padBlocked.delete(b);
          return false;
        }
        return this.repeat.get(b)!.update(now.has(b) && !this.capture, t);
      };
      const up = fire(PAD_UP);
      const down = fire(PAD_DOWN);
      const left = fire(PAD_LEFT);
      const right = fire(PAD_RIGHT);
      if (this.capture) {
        // waiting for a keyboard key: B cancels, nothing else moves
        if (pressed(PAD_B)) {
          this.capture.stop();
          this.refreshBindings(this.ui.controls.cancelled);
        }
      } else {
        if (down) this.moveFocus(1);
        if (up) this.moveFocus(-1);
        if (left || right) {
          const i = focusedRow();
          if (i >= 0) this.adjust(i, right ? 1 : -1);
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
