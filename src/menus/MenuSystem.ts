import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import { BINDABLE_ACTIONS, PAD_ACTIONS, RESERVED_KEYS, isBindableButton, isBindableCode, type BindableAction, type PadAction } from '../core/Settings';
import type { UiText } from '../data/schema';
import { SETTING_ROWS, type SettingRow } from './settingRows';
import { PadPresence } from './padPresence';
import { HoldRepeat } from './holdRepeat';
import { controlKeys, fill, keyLabel, padFill, padLabel, setPadGlyphs } from '../ui/keyLabel';

export { fill, keyLabel } from '../ui/keyLabel';



/**
 * Photosensitive seizure warning before the first title card of a session:
 * it replaces LOADING in one cut, fully opaque, over a
 * title card whose words stay hidden. It holds at least NOTICE_TIMING.read
 * seconds (keys, clicks and pad buttons are swallowed meanwhile), then a
 * "PRESS ANY KEY" prompt appears (the pad's prompt instead as soon as a pad is
 * connected, before it presses anything: PadPresence) and the next input dismisses it: its words
 * fade out on black (textOut, then a beat of black), then the black dissolves into the title
 * (reveal). No frame shows both texts, and nothing reaches the title card
 * until the notice has gone. Shown once per browser tab session
 * (sessionStorage), on the menus' clock (frame(): real time while frames are drawn, so a hidden tab freezes it; ?autostart
 * never shows the title).
 */
export const NOTICE_TIMING = { read: 4, textOut: 0.45, black: 0.12, reveal: 0.6 } as const;
const NOTICE_KEY = 'distortedLight.notice.v1';
let noticeShown = false;
/** True once this tab session has shown the notice (a reload in the same tab skips it). */
function noticeSeen(): boolean {
  if (noticeShown) return true;
  try {
    return sessionStorage.getItem(NOTICE_KEY) === '1';
  } catch {
    return false;
  }
}
function markNoticeSeen(): void {
  noticeShown = true;
  try {
    sessionStorage.setItem(NOTICE_KEY, '1');
  } catch {
    /* storage refused: once per page load */
  }
}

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

/** True for actions on a remappable pad button (movement is on the stick). */
function isPadAction(a: string): a is PadAction {
  return (PAD_ACTIONS as readonly string[]).includes(a);
}

/** Segments in a slider bar. */
const BAR_SEGMENTS = 10;

type CardKind = 'start' | 'pause' | 'settings' | 'controls' | 'end';

/** One pending step of a card on the menus' clock (MenuSystem.later). */
interface MenuTimer {
  /** The clock time it runs at; -1 until the first frame after it was made. */
  at: number;
  /** Its delay (s). */
  s: number;
  gen: number;
  f: () => void;
}
/**
 * The most one frame may add to the menus' clock (s): a stall or a tab coming back never skips a
 * beat of the notice. A quarter second, so the clock keeps wall time down to 4 fps: at 0.1 a
 * machine drawing the title backdrop at 4-5 fps (a software rasteriser under the Phase 8 renderer)
 * held the 4 s notice for over 9 s.
 */
const MENU_STEP_MAX = 0.25;

/** Title card actions: PRESS START, or CONTINUE / NEW GAME when a save exists. */
export interface StartOptions {
  hasSave: boolean;
  onStart: () => void;
  onContinue: () => void;
  onNewGame: () => void;
}

/** The end screen's buttons: links.json entries with a url (others stay hidden), PLAY AGAIN, MAIN MENU. */
export interface EndOptions {
  links: Record<string, { label: string; url: string }>;
  /** What the player noticed (HauntDirector.tally). */
  noticed: { noticed: number; total: number };
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

/**
 * End screen steps (seconds from the card opening; the menus' clock, frame(): a hidden tab freezes it):
 * the headline "Thanks for playing the demo" lands on black with the end music's drop (the
 * music starts as the card opens, END_MUSIC.attack; the line cuts in over 0.2 s),
 * then the logo under it, then the tease line and the buttons, which only act from `armed`
 * on (a key still held from play, or one mashed through the black, never picks for the
 * player). Opacity transitions: REDUCE FLASHING keeps them. Timed to the drop's bars (chaseFoley
 * METAL_BPM 200: a bar is 1.2 s): the thanks on the downbeat, the logo two bars on, the buttons
 * on the fourth bar's crash.
 */
export const END_TIMING = { thanks: 0.03, logo: 2.4, buttons: 4.8, armed: 5.0 } as const;

/** Seconds the title card's copy takes to step out once play has started (MenuSystem.hide), and the longest it may stay. */
export const GHOST_OUT = 0.6;
export const GHOST_MAX = 15;

interface CardOptions {
  /** Seconds before any action or back is accepted (the end screen's reveal). */
  armAfter?: number;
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
 *
 * The gamepad is polled from frame(), which Game.tick calls every frame in
 * every state (the loop keeps running behind a card): there is one rAF chain
 * in the game, and the poll allocates nothing per frame.
 */
export class MenuSystem implements System {
  private ctx!: GameContext;
  /** Undefined until init(). */
  private el!: HTMLElement;
  /**
   * The menus' clock (s): frame()'s wall-time steps, each capped at MENU_STEP_MAX, so it runs only
   * while the game draws frames: a hidden tab (no rAF) or a stall adds nothing (the notice
   * and the counter ran on setTimeout / setInterval and timed out unseen behind a hidden tab).
   */
  private clock = 0;
  private clockLast = 0;
  /** The tape's counter (ms on the menus' clock since boot): the title's SP counter shows it. */
  private tapeMs = 0;
  /** The title's running counter element and when it next steps (menus' clock). */
  private tc: HTMLElement | null = null;
  private tcNext = 0;
  /** Pending steps of the open card (the notice's beats, the end card's reveal), on the menus' clock; a card change drops them. */
  private timers: MenuTimer[] = [];
  /** Input listeners of the notice (swallow everything until it has gone). */
  private noticeListeners: [string, (e: Event) => void][] = [];
  /** While the notice is up: the card's gamepad poll hands presses here instead (true = a press this poll). */
  private noticePad: ((pressed: boolean, connected: boolean) => void) | null = null;
  /** A pad was connected at the last poll (readPad). */
  private padConnected = false;
  private gen = 0;
  /** Buttons held this poll and last poll (two sets swapped each poll: no allocation per frame). */
  private padNow = new Set<number>();
  private padPrev = new Set<number>();
  /** The open card's gamepad poll; Game.tick calls frame() -> this once per frame (one rAF chain). */
  private padPoll: (() => void) | null = null;
  private repeat = new Map<number, HoldRepeat>(PAD_DIRS.map((b) => [b, new HoldRepeat()]));
  /** Directions held when the card opened: they act only after being released once. */
  private padBlocked = new Set<number>();
  /** Device the controls strip / hint were drawn for. */
  private stripDevice: 'kbm' | 'gamepad' = 'kbm';
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private kind: CardKind | null = null;
  /** Action waiting for a key on the CONTROLS card, with its cancel/finish hook. */
  private capture: { action: BindableAction; stop: () => void } | null = null;
  /** Pad action waiting for a button on the CONTROLS card (polled in the card's gamepad poll). */
  private padCapture: { action: PadAction; row: HTMLButtonElement; stop: () => void } | null = null;
  /** The click being handled came from gamepad A (the CONTROLS card then remaps the button, not the key). */
  private padClick = false;

  init(ctx: GameContext): void {
    this.ctx = ctx;
    this.el = ctx.hud.layer('menu');
    // the HUD's one-time hints (Hud.hint) read the flags, the device used last, the bindings
    // and ui.json: the menus own that same picture of the controls (the strip, the CONTROLS card)
    ctx.hud.attachHints({ flags: ctx.flags, input: ctx.input, settings: ctx.settings, ui: () => ctx.data.ui });
    // one pad glyph family everywhere (keyLabel.ts): the SETTINGS choice, live
    setPadGlyphs(ctx.settings.get('padGlyphs'));
    ctx.events.on('settings:changed', ({ key }) => {
      if (key === 'padGlyphs') setPadGlyphs(ctx.settings.get('padGlyphs'));
    });
  }

  private get ui(): UiText {
    return this.ctx.data.ui;
  }

  /** Common OSD corners: label top-left, VCR counter top-right (the tape's time since boot, or `ms`). */
  private osd(left: string, live = false, ms = this.tapeMs): string {
    return `<div class="osd osd-tl">${left}</div>
       <div class="osd osd-tr">SP <span${live ? ' class="tc"' : ''}>${timecode(ms)}</span></div>`;
  }

  /**
   * The run's play time (ms): real time while the state is `playing` or `cutscene` (a frame's
   * share capped at 100 ms, so a hidden tab or a stalled frame adds nothing), from the last NEW
   * GAME / PRESS START / PLAY AGAIN (CONTINUE keeps counting). The end card's STOP counter holds
   * it (it showed the page's time since boot, 0:00:01 after a jump to the end).
   * Unreal: the game instance's play time.
   */
  playMs = 0;
  private playLast = 0;

  get isOpen(): boolean {
    // asked before init() too (Game is reachable while it boots): no menu yet, none open
    return this.el?.classList.contains('show') ?? false;
  }

  /** 'start' | 'pause' | 'settings' | 'controls' while a card is up, else null. */
  get screen(): CardKind | null {
    return this.isOpen ? this.kind : null;
  }

  /** The action waiting for a key on the CONTROLS card, or null. */
  get capturing(): BindableAction | null {
    return this.capture?.action ?? null;
  }

  /** The pad action waiting for a button on the CONTROLS card, or null. */
  get capturingPad(): PadAction | null {
    return this.padCapture?.action ?? null;
  }

  showStart(opts: StartOptions, focus?: string): void {
    const ui = this.ui.title;
    // SETTINGS on the title: REDUCE FLASHING (and the rest) before any gameplay frame
    const settings = `<button type="button" class="alt" data-action="settings">${esc(ui.settings)}</button>`;
    const items = opts.hasSave
      ? `<button type="button" data-action="continue" data-default>${esc(ui.continue)}</button>
         <button type="button" data-action="new">${esc(ui.newGame)}</button>
         ${settings}`
      : `<button type="button" class="press" data-action="start" data-default aria-label="${esc(ui.press)}"><span class="pt">${esc(ui.press)}</span></button>
         ${settings}`;
    const notice = !noticeSeen();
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
        else if (action === 'new') {
          this.playMs = 0;
          opts.onNewGame();
        } else if (action === 'settings') this.showSettings(() => this.showStart(opts, 'settings'));
        else {
          this.playMs = 0;
          opts.onStart();
        }
      },
      // with a save, a stray click must not pick for the player
      { clickAnywhere: !opts.hasSave, focus },
    );
    if (notice) {
      markNoticeSeen();
      this.showNotice();
    }
  }

  /**
   * The end screen (spec "End screen"): "Thanks for playing the demo" (ui.json hud.endThanks)
   * over the DISTORTED LIGHT logo, the tease line under it (end.tease), then the buttons: one
   * per links.json entry whose url is filled in (opened in a new tab; an empty url keeps its
   * button hidden), PLAY AGAIN (a new game) and MAIN MENU (the title). It stays until the
   * player picks one: Esc / B do nothing here. Same grain and scanlines as every card.
   * Unreal: WBP_EndScreen, its link buttons from DT_Links.
   */
  showEnd(opts: EndOptions): void {
    const ui = this.ui.end;
    const { noticed: n, total } = opts.noticed;
    const noticed = fill(n >= total ? ui.noticedAll : ui.noticed, { n: String(n), total: String(total) });
    const links = Object.entries(opts.links).filter(([, l]) => l.url && /^(https?:\/\/|mailto:)/.test(l.url));
    const linkItems = links.map(([id, l]) => `<button type="button" class="link" data-action="link:${esc(id)}">${esc(l.label.toUpperCase())}</button>`).join('');
    this.open(
      'end',
      `${this.osd(`&#x25A0; ${esc(ui.osd)}`, false, this.playMs)}
       <div class="center">
         <div class="thanks es">${esc(this.ui.hud.endThanks)}</div>
         <div class="es es-logo">${this.logo()}</div>
         <div class="tease es es-late">${esc(ui.tease)}</div>
         <div class="noticed es es-late">${esc(noticed)}</div>
         <div class="items menu es es-late">
           ${linkItems}
           <button type="button" data-action="again" data-default>${esc(ui.playAgain)}</button>
           <button type="button" data-action="menu">${esc(ui.mainMenu)}</button>
         </div>
       </div>`,
      (action) => {
        if (action.startsWith('link:')) {
          const l = opts.links[action.slice(5)];
          if (l?.url) window.open(l.url, '_blank', 'noopener');
        } else if (action === 'again') {
          this.playMs = 0;
          opts.onPlayAgain();
        }
        else if (action === 'menu') opts.onMainMenu();
      },
      { armAfter: END_TIMING.armed, padKeys: [PAD_A] },
    );
    const screen = this.el.querySelector<HTMLElement>('.screen.end');
    if (!screen) return;
    const gen = this.gen;
    const later = (s: number, f: () => void) => this.later(s, gen, f);
    later(END_TIMING.thanks, () => screen.classList.add('s1'));
    later(END_TIMING.logo, () => screen.classList.add('s2'));
    later(END_TIMING.buttons, () => screen.classList.add('s3'));
    later(END_TIMING.armed, () => (this.el.querySelector('[data-default]') as HTMLElement | null)?.focus({ preventScroll: true }));
  }

  /** True while the photosensitivity notice is on screen. */
  get noticeUp(): boolean {
    return !!this.el?.querySelector('.notice');
  }

  /** True once the notice has been up long enough to read and the next input dismisses it. */
  get noticeReady(): boolean {
    return !!this.el?.querySelector('.notice.ready:not(.out)');
  }

  /**
   * The photosensitive seizure warning (copy: ui.json title.notice*), opaque
   * from its first frame, over the title card (whose words are hidden: .held).
   * Every key, click and pad press is swallowed while it is up; after
   * NOTICE_TIMING.read seconds the prompt appears and the next one dismisses
   * it. Fades are CSS transitions, so REDUCE FLASHING (which stops animations)
   * keeps them.
   */
  private showNotice(): void {
    const ui = this.ui.title;
    const screen = this.el.querySelector<HTMLElement>('.screen.start');
    if (!screen) return;
    const n = document.createElement('div');
    n.className = 'notice';
    n.dataset.t0 = String(performance.now());
    n.setAttribute('role', 'alertdialog');
    n.setAttribute('aria-label', ui.noticeHead);
    n.innerHTML = `<div class="nt-text">
        <div class="nt-head">${esc(ui.noticeHead)}</div><div class="nt-rule"></div>
        <p class="nt-body">${esc(ui.noticeBody)}</p><p class="nt-body">${esc(ui.noticeBody2)}</p>
        <p class="nt-hint">${esc(ui.noticeHint)}</p>
        <div class="nt-prompt"><span class="nt-cur">&#x25B6;</span><span class="nt-pt"></span></div>
      </div>`;
    // under the grain and scanlines: the notice is part of the same worn tape
    screen.insertBefore(n, screen.querySelector('.fx'));
    // the title's words stay hidden until the notice's words have gone; no lock-on roll under it
    screen.classList.add('held', 'noticed');
    const gen = this.gen;
    const T = NOTICE_TIMING;
    const later = (s: number, f: () => void) => this.later(s, gen, f);
    const prompt = n.querySelector('.nt-pt') as HTMLElement;
    const setPrompt = () => (prompt.textContent = this.ctx.input.lastDevice === 'gamepad' ? ui.noticePadPrompt : ui.noticePrompt);
    setPrompt();
    let ready = false;
    let out = false;
    const dismiss = () => {
      if (!ready || out) return;
      out = true;
      // the accepted press is a gesture: audio starts here, so the title card is not silent
      // (the backdrop's beds fade in under it at TITLE_BED_DB; a pad press, not a gesture, arms the next one)
      void this.ctx.audio.unlock();
      // the notice is opaque: the backdrop's own fade-in (game time, slowed on a slow machine by
      // the dt clamp) has nothing to show under it. Finish it now, so the notice's reveal dissolves
      // straight into the key art instead of seconds of black after it (~4 s).
      const fade = this.ctx.fade;
      if (fade && fade.level > 0) fade.cut(0);
      n.classList.add('out');
      later(T.textOut + T.black, () => {
        // the words are gone: the black dissolves into the title, whose words appear under it
        screen.classList.remove('held');
        n.classList.add('reveal');
        later(T.reveal, () => {
          n.remove();
          this.endNoticeInput();
          (this.el.querySelector('[data-default]') as HTMLElement | null)?.focus({ preventScroll: true });
        });
      });
    };
    later(T.read, () => {
      ready = true;
      n.classList.add('ready');
    });
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const onKey = (e: Event) => {
      swallow(e);
      this.ctx.input.lastDevice = 'kbm';
      setPrompt();
      if (!(e as KeyboardEvent).repeat) dismiss();
    };
    const onPointer = (e: Event) => {
      swallow(e);
      if (e.type === 'pointerdown') dismiss();
    };
    this.noticeListeners = [
      ['keydown', onKey],
      ['keyup', swallow],
      ['pointerdown', onPointer],
      ['pointerup', onPointer],
      ['mousedown', onPointer],
      ['mouseup', onPointer],
      ['click', onPointer],
    ];
    for (const [type, f] of this.noticeListeners) window.addEventListener(type, f, { capture: true });
    // the prompt speaks to a pad as soon as one is there, before it presses anything
    const presence = new PadPresence();
    this.noticePad = (pressed, connected) => {
      const dev = presence.poll(connected);
      if (dev && !(dev === 'kbm' && this.ctx.input.lastDevice !== 'gamepad')) {
        this.ctx.input.lastDevice = dev;
        setPrompt();
      }
      if (!pressed) return;
      this.ctx.input.lastDevice = 'gamepad';
      setPrompt();
      dismiss();
    };
  }

  private endNoticeInput(): void {
    for (const [type, f] of this.noticeListeners) window.removeEventListener(type, f, { capture: true });
    this.noticeListeners = [];
    this.noticePad = null;
  }

  showPause(onResume: () => void, focus?: string): void {
    const ctx = this.ctx;
    const ui = this.ui.pause;
    const scene = ctx.scenes.current;
    const where = scene ? (scene.def.title ?? scene.id) : '';
    // the objective as the player has it now: none while a cutscene holds the screen or its shot
    // (a paused cutscene showed the gameplay objective it had already moved past; a hand-over sets the next one)
    const objId = ctx.cutscenes?.holdsPlayer ? null : ctx.objectives.current;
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
        else if (action === 'quit') this.showQuitConfirm(onResume);
        else onResume();
      },
      // Esc / Backspace / B resume, like Start: the card is one press away from play.
      { padKeys: [PAD_A], focus, onBack: onResume },
    );
    this.confirming = false;
    this.extraPad = (pressed) => pressed(PAD_START) && onResume();
  }

  /** True while QUIT TO TITLE's confirm step is on the pause card. */
  confirming = false;

  /**
   * QUIT TO TITLE's confirm step (one press used to drop everything since the
   * last save): the pause card's look and place (same kind, so `screen` stays 'pause' and a
   * hidden tab or a lost context treat it the same), the question (ui.json pause.confirmTitle)
   * and what it costs (confirmBody), RETURN (the default: a stray Enter never quits) and QUIT.
   * RETURN, Esc / Backspace / B go back to the pause card on QUIT TO TITLE; Start resumes play
   * as it does on the pause card; only QUIT calls game.toTitle(). Keyboard, mouse and pad alike.
   * Unreal: a confirm widget pushed over WBP_Pause (CommonUI's confirmation dialog).
   */
  showQuitConfirm(onResume: () => void): void {
    const ctx = this.ctx;
    const ui = this.ui.pause;
    const back = () => this.showPause(onResume, 'quit');
    this.open(
      'pause',
      `${this.osd(`<span class="blink">&#x2016;</span> ${esc(ui.osd)}`)}
       <div class="center confirm">
         <div class="big">${esc(ui.confirmTitle)}</div>
         <div class="ask">${esc(ui.confirmBody)}</div>
         <div class="items">
           <button type="button" data-action="return" data-default>${esc(ui.confirmReturn)}</button>
           <button type="button" data-action="quit">${esc(ui.confirmQuit)}</button>
         </div>
         <div class="hint">${esc(this.confirmHint())}</div>
       </div>
       <div class="foot">${this.controls()}</div>`,
      (action) => {
        if (action === 'quit') void ctx.game.toTitle();
        else back();
      },
      { padKeys: [PAD_A], onBack: back },
    );
    this.confirming = true;
    this.extraPad = (pressed) => pressed(PAD_START) && onResume();
  }

  private confirmHint(): string {
    return this.ctx.input.lastDevice === 'gamepad' ? padFill(this.ui.pause.confirmPadHint, this.ui.controls) : this.ui.pause.confirmHint;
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
         <div class="hint">${esc(this.settingsHint())}</div>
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
    this.stripDevice = this.ctx.input.lastDevice === 'gamepad' ? 'gamepad' : 'kbm';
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
          // keyboard Enter / gamepad A (or a click on its label) leaves a slider alone: only the
          // arrows, ◀ ▶ and the bar change it (Enter nudged a sensitivity by surprise)
        } else this.adjust(i, 1);
      });
    }
  }

  /**
   * CONTROLS: one row per rebindable action, with its key and its gamepad
   * button (movement on the stick of the pad layout chosen in SETTINGS).
   * Keys: Enter / a click on a row waits for a key ("PRESS A KEY"); Esc or B
   * cancels. Pad buttons: A on a row, or a click on its PAD cell, waits for
   * a button ("PRESS A BUTTON"); Start or Esc cancels. Either way a key or
   * button another action had is swapped (that action takes the old one) and
   * the status line says so. DEFAULTS restores keys and buttons.
   */
  showControls(onBack: () => void): void {
    const ui = this.ui.controls;
    const names = this.ui.actions;
    const rows = BINDABLE_ACTIONS.map(
      (a, i) =>
        `<button type="button" class="opt bind" data-bind="${a}"${i === 0 ? ' data-default' : ''}><span class="ol">${esc(names[a])}</span><span class="ov"><span class="val key"></span><span class="pad${isPadAction(a) ? ' btn' : ''}"></span></span></button>`,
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
           <div class="padnote">${esc(padFill(ui.padNote, ui))}</div>
           <div class="status" aria-live="polite"></div>
           <div class="acts">
             <button type="button" class="back" data-action="back">${esc(ui.back)}</button>
             <button type="button" data-action="reset">${esc(ui.defaults)}</button>
           </div>
         </div>
         <div class="hint">${esc(padFill(ui.hint, ui))}</div>
       </div>`,
      (action) => {
        if (action === 'back') onBack();
        else if (action === 'reset') {
          this.ctx.settings.resetBindings();
          this.ctx.settings.resetPadBindings();
          this.refreshBindings();
        }
      },
      { padKeys: [PAD_A], onBack },
    );
    this.extraPad = (pressed) => pressed(PAD_START) && !this.capture && !this.padCapture && onBack();
    this.refreshBindings();
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.bind')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = b.dataset.bind as BindableAction;
        const fromPad = this.padClick;
        this.padClick = false;
        // gamepad A on the row, or a click on its PAD cell: the pad button
        const padCell = fromPad || !!(e.target as HTMLElement | null)?.closest?.('.pad');
        if (padCell) {
          if (this.padCapture?.action === action) this.padCapture.stop();
          else if (isPadAction(action)) this.beginPadCapture(action, b);
          else this.refreshBindings(fill(ui.padStick, { action: names[action] }));
          return;
        }
        if (this.capture?.action === action) this.capture.stop();
        else this.beginCapture(action, b);
      });
    }
  }

  /** Once per frame from Game.tick (any state): polls the gamepad for the open card. */
  frame(): void {
    const now = performance.now();
    const st = this.ctx.state;
    if (this.playLast > 0 && (st === 'playing' || st === 'cutscene')) this.playMs += Math.min(100, Math.max(0, now - this.playLast));
    this.playLast = now;
    // the menus' clock: a frame's share, capped (a hidden tab draws no frames, so its time never counts)
    const step = this.clockLast > 0 ? Math.min(MENU_STEP_MAX, Math.max(0, (now - this.clockLast) / 1000)) : 0;
    this.clockLast = now;
    this.clock += step;
    this.tapeMs += step * 1000;
    this.runTimers();
    if (this.tc && this.clock >= this.tcNext) {
      this.tcNext = this.clock + 0.5;
      this.tc.textContent = timecode(this.tapeMs);
    }
    this.padPoll?.();
    if (this.ghost) this.ghostFrame();
  }

  /** Run `f` `s` seconds from now on the menus' clock, unless the card (generation `gen`) has gone by then. */
  private later(s: number, gen: number, f: () => void): void {
    // counted from the next frame's clock (`at` is set there): the frame in progress when it was
    // made started before it, and its step must not count toward it (the notice came up to one
    // step early)
    this.timers.push({ at: -1, s, gen, f });
  }

  /** The menus' clock in seconds (tests and tools: it stands still while no frames are drawn). */
  get time(): number {
    return this.clock;
  }

  private runTimers(): void {
    const list = this.timers;
    for (let i = 0; i < list.length; ) {
      const t = list[i];
      if (t.gen !== this.gen) list.splice(i, 1);
      else if (t.at < 0) {
        t.at = this.clock + t.s;
        i++;
      } else if (this.clock >= t.at) {
        list.splice(i, 1);
        t.f();
      } else i++;
    }
  }

  /**
   * Take the open card down. The title card does not vanish under PRESS START / CONTINUE /
   * NEW GAME: a copy of it stays on screen, inert (no focus, no clicks, not `isOpen`), its
   * grain still crawling, while the backdrop fades to black and the next scene loads and
   * warms up, then steps out once that scene is up and play has started (ghostFrame). So
   * the screen is never a dead black between the title and the first frame of play, and
   * the words leave on smooth frames, after the load's long ones.
   */
  hide(): void {
    const leaving = this.kind === 'start' && this.isOpen ? (this.el.querySelector('.screen') as HTMLElement | null) : null;
    const ghost = leaving ? (leaving.cloneNode(true) as HTMLElement) : null;
    this.close();
    if (!ghost) return;
    ghost.querySelector('.notice')?.remove();
    ghost.classList.add('ghost');
    ghost.classList.remove('held', 'noticed');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    this.el.appendChild(ghost);
    this.el.classList.add('ghosting');
    this.ghost = ghost;
    this.ghostOut = 0;
    this.ghostSince = performance.now();
  }

  /** The title card's copy (hide()), and when it started to step out (performance.now(); 0 = not yet). */
  private ghost: HTMLElement | null = null;
  private ghostOut = 0;
  private ghostSince = 0;

  /**
   * The ghost waits while a scene loads or the title still owns the screen (state menu), then
   * steps out (hud.css .ghost.out: GHOST_OUT seconds, stepped opacity) and is removed. Wall
   * time: the game is not playing yet. It never outstays GHOST_MAX, whatever happens.
   */
  private ghostFrame(): void {
    const now = performance.now();
    if (!this.ghostOut && ((!this.ctx.scenes.isLoading && this.ctx.state !== 'menu') || now - this.ghostSince > GHOST_MAX * 1000)) {
      this.ghostOut = now;
      this.ghost!.classList.add('out');
    }
    if (this.ghostOut && now - this.ghostOut > GHOST_OUT * 1000 + 100) this.dropGhost();
  }

  private dropGhost(): void {
    this.ghost?.remove();
    this.ghost = null;
    this.el.classList.remove('ghosting');
  }

  /** True while the title card's copy is still on screen (tests and tools). */
  get ghosting(): boolean {
    return !!this.ghost;
  }

  private close(): void {
    this.dropGhost();
    this.capture?.stop();
    this.padCapture?.stop();
    this.el.classList.remove('show');
    this.el.innerHTML = '';
    this.kind = null;
    this.confirming = false;
    this.gen++;
    this.extraPad = null;
    this.tc = null;
    this.timers.length = 0;
    this.endNoticeInput();
    this.padPoll = null;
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
    this.ctx.audio.ui('tick');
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

  /** Key and pad names on every CONTROLS row, conflicts marked, status line updated. */
  private refreshBindings(message?: string): void {
    const s = this.ctx.settings;
    const ui = this.ui.controls;
    const names = this.ui.actions;
    const conflicts = s.conflicts();
    const sticks = ui.sticks[s.get('padLayout')] ?? ui.sticks.standard;
    const buttons = s.padButtons();
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button.bind')) {
      const a = b.dataset.bind as BindableAction;
      const val = b.querySelector('.val') as HTMLElement;
      const pad = b.querySelector('.pad') as HTMLElement;
      const waiting = this.capture?.action === a;
      const waitingPad = this.padCapture?.action === a;
      b.classList.toggle('waiting', waiting);
      b.classList.toggle('waiting-pad', waitingPad);
      b.classList.toggle('conflict', conflicts.has(a));
      const code = s.binding(a);
      // Tab always shows the objective too (a fixed key): say so beside a rebound key
      val.textContent = waiting ? ui.pressKey : keyLabel(code) + (a === 'objective' && code !== 'Tab' ? ui.tabToo : '');
      pad.textContent = waitingPad ? ui.pressButton : isPadAction(a) ? padLabel(ui, buttons[a]) : fill(ui.pad[a as keyof typeof ui.pad], sticks);
    }
    const status = this.el.querySelector('.status');
    if (!status) return;
    let bad = false;
    if (message !== undefined) status.textContent = message;
    else if (this.capture) status.textContent = fill(ui.waiting, { action: names[this.capture.action] });
    else if (this.padCapture) status.textContent = padFill(ui.padWaiting, ui, { action: names[this.padCapture.action] });
    else if (conflicts.size) {
      // only possible with keys stored before swapping existed: name it until the player fixes it
      const first = [...conflicts][0];
      const code = s.binding(first);
      status.textContent = fill(ui.conflict, { key: keyLabel(code), actions: s.actionsOn(code).map((a) => names[a]).join(ui.and) });
      bad = true;
    } else status.textContent = '';
    status.classList.toggle('bad', bad);
  }

  /**
   * Wait for the next pad button for `action` (polled by the card's gamepad
   * poll: pollPadCapture). Start or Esc cancels; Start, the d-pad and Home
   * are refused; a button another action had is swapped.
   */
  private beginPadCapture(action: PadAction, row: HTMLButtonElement): void {
    this.capture?.stop();
    this.padCapture?.stop();
    const gen = this.gen;
    const onKey = (e: KeyboardEvent) => {
      // a key while waiting for a button: Esc cancels, nothing else reaches the card or Input
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape' && !e.repeat) {
        stop();
        this.refreshBindings(this.ui.controls.cancelled);
      }
    };
    const stop = () => {
      window.removeEventListener('keydown', onKey, true);
      if (this.padCapture?.stop === stop) this.padCapture = null;
      if (gen === this.gen) this.refreshBindings();
    };
    window.addEventListener('keydown', onKey, true);
    this.padCapture = { action, row, stop };
    this.refreshBindings();
  }

  /** One poll of a pad capture: the first button pressed this poll binds (or cancels / is refused). No allocation. */
  private pollPadCapture(): void {
    const cap = this.padCapture;
    if (!cap) return;
    const ui = this.ui.controls;
    for (let b = 0; b < 17; b++) {
      if (!this.padPressed(b)) continue;
      if (b === PAD_START) {
        cap.stop();
        this.refreshBindings(ui.cancelled);
        return;
      }
      if (!isBindableButton(b)) {
        this.refreshBindings(fill(ui.padReserved, { button: padLabel(ui, b) }));
        return;
      }
      cap.stop();
      const r = this.ctx.settings.bindPadSwap(cap.action, b);
      this.refreshBindings(r.swapped ? fill(ui.padSwapped, { button: padLabel(ui, b), other: this.ui.actions[r.swapped], old: padLabel(ui, r.oldButton) }) : undefined);
      cap.row.focus({ preventScroll: true });
      return;
    }
  }

  /** Wait for the next key for `action`. Esc (or gamepad B) cancels; reserved keys are refused; a taken key is swapped. */
  private beginCapture(action: BindableAction, row: HTMLButtonElement): void {
    this.capture?.stop();
    this.padCapture?.stop();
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
        <span class="l1" data-text="DISTORTED" aria-hidden="true"><span class="lw">${letters}</span></span>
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
    const items = this.ui.strip.map((c) => {
      // the bound keys, or the pad glyphs ({button}: the button the player has that action on)
      const labels = controlKeys(c, this.ui.controls, s, pad);
      // WASD reads as one word; longer key names keep a slash between them
      const k = labels.every((l) => l.length === 1) ? labels.join('') : labels.join('/');
      return `<span><b>${esc(k)}</b>${esc(c.label)}</span>`;
    });
    return `<div class="controls${pad ? ' pad' : ''}">${items.join('')}</div>`;
  }

  /** The pause card's hint line, for the device used last. */
  private pauseHint(): string {
    return this.ctx.input.lastDevice === 'gamepad' ? padFill(this.ui.pause.padHint, this.ui.controls) : this.ui.pause.hint;
  }

  /** The settings card's hint line, for the device used last (no "Enter" on a pad). */
  private settingsHint(): string {
    return this.ctx.input.lastDevice === 'gamepad' ? padFill(this.ui.settings.padHint, this.ui.controls) : this.ui.settings.hint;
  }

  /** The device changed while the pause or settings card is up: redraw its strip and hint. */
  private refreshDevice(): void {
    if (this.kind !== 'pause' && this.kind !== 'settings') return;
    const dev = this.ctx.input.lastDevice === 'gamepad' ? 'gamepad' : 'kbm';
    if (dev === this.stripDevice) return;
    this.stripDevice = dev;
    const hint = this.el.querySelector('.center .hint');
    if (this.kind === 'settings') {
      if (hint) hint.textContent = this.settingsHint();
      return;
    }
    const foot = this.el.querySelector('.foot');
    if (foot) foot.innerHTML = this.controls();
    if (hint) hint.textContent = this.confirming ? this.confirmHint() : this.pauseHint();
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
    this.close();
    this.kind = kind;
    const padKeys = opts.padKeys ?? [PAD_A, PAD_START];
    // .controls is the controls strip's class, so the CONTROLS card is .controls-card
    this.el.innerHTML = `<div class="screen ${kind === 'controls' ? 'controls-card' : kind}">${html}
      <div class="fx grain"></div><div class="fx band"></div><div class="fx scan"></div><div class="fx vignette"></div>
      ${kind === 'pause' ? '<div class="fx pausebar"></div>' : ''}</div>`;
    this.el.classList.add('show');
    const gen = this.gen;

    // Every action fires at most once per card; a card that replaces this one bumps gen.
    // (A link button opens its page and the card stays: it may be pressed again.)
    let done = false;
    const armedAt = this.clock + (opts.armAfter ?? 0);
    const act = (action: string) => {
      if (done || gen !== this.gen || this.clock < armedAt) return;
      if (action !== 'reset' && !action.startsWith('link:')) done = true;
      this.ctx.audio.ui(action === 'back' || action === 'resume' ? 'back' : 'select');
      onAction(action);
    };
    const back = () => {
      if (done || gen !== this.gen || !opts.onBack || this.clock < armedAt) return;
      done = true;
      this.ctx.audio.ui('back');
      opts.onBack();
    };
    const defaultAction = (this.el.querySelector('[data-default]') as HTMLElement | null)?.dataset.action ?? 'default';
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        act(b.dataset.action!);
      });
    }
    // the cursor follows the mouse, as on a console menu (not while a rebind waits for its key).
    // Only a mouse that really moves: a pointer parked over the list must not pull the cursor
    // back when the arrows / d-pad scroll rows under it (the browser's synthetic hover events).
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('button'))
      b.addEventListener('mousemove', (e) => {
        if (e.movementX === 0 && e.movementY === 0) return;
        if (!this.capture && !this.padCapture && document.activeElement !== b) {
          b.focus({ preventScroll: true });
          this.ctx.audio.ui('move');
        }
      });
    if (opts.clickAnywhere) this.el.querySelector('.screen')!.addEventListener('click', () => act(defaultAction));
    const first = (opts.focus && this.el.querySelector(`[data-action="${opts.focus}"]`)) || this.el.querySelector('[data-default]');
    // a card that arms later (the end screen) focuses its default once it is armed
    if (!opts.armAfter) (first as HTMLElement | null)?.focus({ preventScroll: true });

    // running VCR counter on the title card: frame() steps it on the menus' clock
    this.tc = this.el.querySelector<HTMLElement>('.tc');
    this.tcNext = this.clock + 0.5;

    const focusedRow = (): number => {
      const f = document.activeElement as HTMLElement | null;
      return f && this.el.contains(f) && f.dataset.i !== undefined ? Number(f.dataset.i) : -1;
    };

    // keyboard: arrows move the highlight / change a value, Enter/Space click (native), Esc backs out
    this.keyHandler = (e: KeyboardEvent) => {
      if (gen !== this.gen || this.capture || this.padCapture) return;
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

    // gamepad: polled from frame() (Game.tick), not a loop of its own
    // buttons held as the card opens (the press that opened it) are the first poll's "last poll":
    // the poll swaps padNow into padPrev, so they are read into padNow here
    this.readPad(this.padNow);
    this.padPrev.clear();
    // a direction already held as the card opens waits for its release
    this.padBlocked.clear();
    for (const b of PAD_DIRS) if (this.padNow.has(b)) this.padBlocked.add(b);
    for (const r of this.repeat.values()) r.reset();
    this.padPoll = () => {
      if (gen !== this.gen) return;
      // swap: last poll's buttons become prev, then read this poll's into the other set
      const prev = this.padPrev;
      this.padPrev = this.padNow;
      this.padNow = prev;
      this.readPad(this.padNow);
      const now = this.padNow;
      // the photosensitivity notice takes every press while it is up (nothing reaches the title)
      if (this.noticePad) {
        let pressed = false;
        for (let b = 0; b < 17; b++) if (this.padPressed(b)) pressed = true;
        this.noticePad(pressed, this.padConnected);
        return;
      }
      if (now.size) this.ctx.input.lastDevice = 'gamepad';
      this.refreshDevice();
      // pad button capture on the CONTROLS card: the next button press binds
      if (this.padCapture) {
        this.pollPadCapture();
        return;
      }
      // held directions: a press, then auto-repeat (HoldRepeat)
      const t = performance.now();
      const up = this.fireDir(PAD_UP, t);
      const down = this.fireDir(PAD_DOWN, t);
      const left = this.fireDir(PAD_LEFT, t);
      const right = this.fireDir(PAD_RIGHT, t);
      if (this.capture) {
        // waiting for a keyboard key: B cancels, nothing else moves
        if (this.padPressed(PAD_B)) {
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
        if (this.padPressed(PAD_B) && opts.onBack) back();
        else if (padKeys.some(this.padPressed)) {
          const f = document.activeElement;
          if (f instanceof HTMLButtonElement && this.el.contains(f)) {
            this.padClick = true;
            f.click();
            this.padClick = false;
          } else act(defaultAction);
        } else if (gen === this.gen) this.extraPad?.(this.padPressed);
      }
    };
  }

  /** Pressed this poll (held now, not last poll). Bound once: passed around without allocating. */
  private padPressed = (b: number): boolean => this.padNow.has(b) && !this.padPrev.has(b);

  /** A held direction: a press, then auto-repeat. A direction held as the card opened acts only after its release. */
  private fireDir(b: number, t: number): boolean {
    const now = this.padNow;
    if (this.padBlocked.has(b)) {
      if (!now.has(b)) this.padBlocked.delete(b);
      return false;
    }
    return this.repeat.get(b)!.update(now.has(b) && !this.capture, t);
  }

  /** Buttons held on every pad (left stick as d-pad) into `out` (cleared first). */
  private readPad(out: Set<number>): void {
    out.clear();
    const pads = navigator.getGamepads?.() ?? [];
    this.padConnected = false;
    for (let p = 0; p < pads.length; p++) {
      const pad = pads[p];
      if (!pad || pad.connected === false) continue;
      this.padConnected = true;
      const buttons = pad.buttons;
      for (let i = 0; i < buttons.length; i++) if (buttons[i].pressed) out.add(i);
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      if (y > 0.6) out.add(PAD_DOWN);
      if (y < -0.6) out.add(PAD_UP);
      if (x > 0.6) out.add(PAD_RIGHT);
      if (x < -0.6) out.add(PAD_LEFT);
    }
  }

  private moveFocus(dir: number): void {
    const buttons = [...this.el.querySelectorAll('button')];
    if (!buttons.length) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(i + dir + buttons.length) % buttons.length].focus({ preventScroll: true });
    if (buttons.length > 1) this.ctx.audio.ui('move');
  }
}
