import './hud.css';
import type { Settings } from '../core/Settings';
import type { CaptionPriority, SubtitleConfig, UiText } from '../data/schema';
import { loadPixelFont } from './pixelFont';
import { HushState, type HushMode } from './hushLogic';
import { CaptionStack, type SubEntry, type SubKind } from './captionStack';
import { controlKeys, type ControlSource } from './keyLabel';

export { MAX_SFX_CAPTIONS } from './captionStack';

/** Options for showCaption. */
export interface CaptionOptions {
  /** A scripted "sound" line from dialogue.json: ranks with spoken lines. */
  dialogue?: boolean;
  /** Sound-caption priority; default: subtitles.json's for this text, else "info". */
  priority?: CaptionPriority;
}

/**
 * What Hud.hint() reads. The HUD has no game context of its own: MenuSystem.init attaches
 * this (the story flags, the device used last, the bindings and ui.json).
 */
export interface HintEnv {
  flags: { get(key: string): boolean | number | undefined; set(key: string, value: boolean | number): void };
  input: { readonly lastDevice: 'kbm' | 'gamepad' };
  settings: ControlSource;
  ui: () => UiText;
}

/** Options for hint(). */
export interface HintOptions {
  /** Show it again although it has been shown (its `hint_<id>` flag is set). */
  again?: boolean;
}

/** Options for setPrompt. */
export interface PromptOptions {
  /**
   * Where the prompt sits: 'centre' (under the reticle, the interaction prompt) or 'corner'
   * (top-left, title-safe, where the objective line lives during play, which a framed close-up
   * clears: a control hint over a framed shot, e.g. the tuning dial, so it never covers the thing
   * it is about; the key box over its words, so it stays narrow). Either way on the HUD's plate
   * (bare words over the scope's cream KESTREL label could not be read).
   * Default: 'corner' for ui.json hud.tuneHint, else 'centre'.
   */
  dock?: 'centre' | 'corner';
}

/**
 * Phone panel state: the status word comes from ui.json hud (phoneIncoming / phoneDialing / phoneConnected / phoneMissed /
 * phoneNoAnswer / phoneEnded). 'noAnswer': a call Leah made rang out (1.7's redials); drawn like 'missed' (the word held
 * still). 'ended': the far end dropped mid-call (1.6, DialogueSystem.dropLine): the clock stops where the line died and
 * blinks beside the status word, the signal bars go dark; it stays until the scene takes the panel down.
 * 'noSignal': the Phone key pressed when no call can go out (1.7 after the hush, PhoneDialer.deadLine);
 * drawn like 'missed', held a moment (ui.json hud.phoneNoSignal).
 */
export type PhoneState = 'incoming' | 'dialing' | 'connected' | 'missed' | 'noAnswer' | 'ended' | 'noSignal';

/**
 * Integer HUD scale (320x240 HUD pixels fit in the view; a wider one has room at the sides): CSS pixels per HUD pixel, so every
 * pixel-font size is an exact multiple of the 5x7 design and strokes are even.
 */
export function hudScale(viewW: number, viewH: number): number {
  return Math.max(1, Math.floor(Math.min(viewW / 320, viewH / 240) + 1e-6));
}

/**
 * Font pixel (CSS px) of an ambience caption: one step under the subtitle pixel `subPx`,
 * but never under the legible floor AMBIENCE_MIN_PX(scale): 2 CSS px per font pixel from
 * a HUD scale of 2 (640x480) up (a 1-px 5x7 font was barely legible there), the
 * subtitle's own size below that. Ambience stays the dimmer, thinner caption by colour and
 * plate, not by being unreadable.
 */
export function ambiencePixel(subPx: number, scale: number): number {
  return Math.max(Math.min(subPx, AMBIENCE_MIN_PX(scale)), subPx - 1, 1);
}

/** The smallest ambience caption font pixel at a HUD scale: 2 px from scale 2 up, 1 below. */
export const AMBIENCE_MIN_PX = (scale: number): number => (scale >= 2 ? 2 : 1);

/** Seconds a fresh cutscene card holds the skip hint back (then it sits dimmed under the card). */
export const CARD_SKIP_HOLD = 1.5;

/** Title-safe margin, as a fraction of the view height (the low caption band never comes closer to the edge). */
export const TITLE_SAFE = 0.05;

/** The choice plate's timeout bar is drawn in this many steps (its transforms are built once). */
const CHOICE_BAR_STEPS = 64;
const CHOICE_BAR_SCALES: readonly string[] = Array.from({ length: CHOICE_BAR_STEPS + 1 }, (_, i) => `scaleX(${(i / CHOICE_BAR_STEPS).toFixed(4)})`);

/** A text message's plate stays until the scene takes it down (showMessage / hideMessage): its time never runs out first. */
const MESSAGE_SECONDS = 1e6;

type LayerName = 'subtitles' | 'prompt' | 'objective' | 'phone' | 'card' | 'fade' | 'menu' | 'debug';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Script emphasis: *word* -> <em>word</em>. */
export function formatLine(text: string): string {
  return escapeHtml(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/** How a line types on (showSubtitle): letters a second, and what is heard for them. */
export interface Typing {
  cps: number;
  /** Called every TYPE_TICK letters (spaces are silent). */
  tick: () => void;
}
/** Letters to a click. */
export const TYPE_TICK = 3;

/**
 * A line typing itself on. The whole line is laid out from its first frame (the letters to come
 * are there, unseen), so the plate never grows or re-wraps under the reader. Unreal: the
 * subtitle widget's rich text, its reveal driven the same way.
 */
export class TypedText {
  private readonly parts: { shown: Text; rest: Text; text: string }[] = [];
  private part = 0;
  private at = 0;
  private due = 0;
  private letters = 0;

  constructor(line: HTMLElement, private readonly type: Typing) {
    const nodes: Text[] = [];
    const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) nodes.push(walk.currentNode as Text);
    for (const n of nodes) {
      const rest = document.createElement('span');
      rest.className = 'untyped';
      const r = document.createTextNode(n.data);
      rest.appendChild(r);
      n.parentNode!.insertBefore(rest, n.nextSibling);
      this.parts.push({ shown: n, rest: r, text: n.data });
      n.data = '';
    }
  }

  /** A frame of typing; false once it is all up. */
  update(dt: number): boolean {
    this.due += dt * this.type.cps;
    let click = false;
    while (this.due >= 1) {
      this.due--;
      const p = this.parts[this.part];
      if (!p) return false;
      const c = p.text[this.at++];
      if (c && c !== ' ' && this.letters++ % TYPE_TICK === 0) click = true;
      if (this.at >= p.text.length) {
        this.put(p, p.text.length);
        this.part++;
        this.at = 0;
      }
    }
    const p = this.parts[this.part];
    if (p) this.put(p, this.at);
    if (click) this.type.tick();
    return !!p;
  }

  private put(p: { shown: Text; rest: Text; text: string }, n: number): void {
    if (p.shown.data.length === n) return;
    p.shown.data = p.text.slice(0, n);
    p.rest.data = p.text.slice(n);
  }

  finish(): boolean {
    const more = this.part < this.parts.length;
    for (; this.part < this.parts.length; this.part++) this.put(this.parts[this.part], this.parts[this.part].text.length);
    return more;
  }
}

/**
 * Balanced subtitle plate: a line that wraps is given the narrowest width
 * that keeps the same number of lines, so the lines come out about even
 * ("PETER: Leah? It's me. / Just testing the line.") instead of a long line
 * over a one-word widow, and the plate hugs the text. Measured once when the
 * plate appears (a few layouts of one small element; never per frame), in
 * whole HUD pixels. No-op where there is no layout (unit tests).
 */
export function balancePlate(el: HTMLElement, unit: number): void {
  el.style.maxWidth = '';
  const h = el.offsetHeight;
  const w = el.offsetWidth;
  if (!h || !w) return;
  const lineH = parseFloat(getComputedStyle(el).lineHeight) || 0;
  if (!lineH || h < lineH * 1.8) return; // one line: nothing to balance
  const step = Math.max(1, unit);
  let lo = Math.ceil(w / 2 / step); // never narrower than half: the same line count needs at least that
  let hi = Math.ceil(w / step);
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    el.style.maxWidth = `${mid * step}px`;
    if (el.offsetHeight > h) lo = mid + 1;
    else hi = mid;
  }
  el.style.maxWidth = `${hi * step}px`;
}

/** mm:ss for the phone call timer. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Small noise tile as a data URL, used for DOM grain (menus) and the static
 * that fills the title logo. Generated once; the CSS crawls it at ~24 Hz.
 */
export function noiseTile(size: number, mode: 'grain' | 'static'): string {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  if (!g) return '';
  const img = g.createImageData(size, size);
  let seed = mode === 'grain' ? 1337 : 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < size * size; i++) {
    const v = rnd();
    const o = i * 4;
    if (mode === 'grain') {
      // sparse light and dark specks, mostly transparent
      const light = v > 0.5;
      const c = light ? 235 : 0;
      img.data[o] = c;
      img.data[o + 1] = light ? 228 : 0;
      img.data[o + 2] = light ? 210 : 0;
      img.data[o + 3] = Math.abs(v - 0.5) > 0.42 ? 34 : Math.abs(v - 0.5) > 0.3 ? 12 : 0;
    } else {
      // opaque TV static, biased bright so letters stay readable
      const c = Math.round(90 + Math.pow(v, 0.6) * 165);
      img.data[o] = c;
      img.data[o + 1] = c;
      img.data[o + 2] = c;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}

/**
 * DOM overlay sized to the view (4:3 to 16:9). Layers, bottom to top: subtitles,
 * prompt, objective, phone, fade, menu, debug.
 *
 * Every size in hud.css is a multiple of --u: a whole number of CSS pixels
 * (hudScale: 3 at 720p, 4 at 960 and 1080 lines), so the built-in 5x7
 * "DL Pixel" font is always drawn at an integer multiple of its design size,
 * with even strokes and no smoothing, and every position is a whole pixel.
 * Subtitle sizes (subtitles.json "sizes") are rounded to whole font pixels.
 *
 * Copy (OBJECTIVE, CLICK TO LOOK AROUND, NO SIGNAL) comes from ui.json
 * "hud" through setText().
 */
/** Cells in the dampener's battery meter (Hud.setDampener). */
export const DAMPENER_CELLS = 8;

export class Hud {
  private layers = {} as Record<LayerName, HTMLElement>;
  private promptEl: HTMLElement;
  private promptKey: HTMLElement;
  private promptText: HTMLElement;
  private lockHint: HTMLElement;
  private objEl: HTMLElement;
  private objText: HTMLElement;
  /** Seconds left for the objective line (game time; < 0 = not counting: hidden, or pinned). */
  private objLeft = -1;
  /** The objective line stays up while there is an objective (Settings objectiveShown; setObjectivePinned). */
  private objPinned = true;
  /** There is an objective to show (showObjective .. clearObjective). */
  private objHas = false;
  /** The one-time hint under the objective line (hint()): element, id shown, seconds left, device drawn for. */
  private hintEl: HTMLElement;
  private hintId: string | null = null;
  private hintLeft = -1;
  private hintPad = false;
  private hintEnv: HintEnv | null = null;
  /** Flag names by hint id (made once: hint() may be called every frame). */
  private hintFlags = new Map<string, string>();
  private hintMissing = new Set<string>();
  /** Seconds the cutscene card has been up (the skip hint waits under a fresh card). */
  private cardAge = -1;
  private phoneEl: HTMLElement;
  private phoneTime!: HTMLElement;
  private phoneStatus!: HTMLElement;
  /** Seconds into the call (game time, counted only while connected), or -1 with no call. */
  private phoneSecs = -1;
  private phoneShown = -1;
  private phoneState: PhoneState | null = null;
  /** Status words by phone state, from ui.json hud. */
  private phoneWords: Record<PhoneState, string> = { incoming: 'INCOMING', dialing: 'CALLING', connected: 'CONNECTED', missed: 'MISSED', noAnswer: 'NO ANSWER', ended: 'LOST', noSignal: 'NO SIGNAL' };
  /** ui.json hud.phoneMessage: how a text message is announced to a screen reader (showMessage). */
  private messageWord = 'MESSAGE';
  /** The text message's plate in the subtitle band (showMessage), its remover and its words; null when none. */
  private msgEl: HTMLElement | null = null;
  private msgRemove: (() => void) | null = null;
  private msgText: string | null = null;
  private msgFrom = '';
  /** A framed close-up owns the frame (setFramed): the objective line steps aside. */
  private framed = false;
  /** The dread hush (setHush; rules in hushLogic.ts): owners holding it, and what it hides. */
  private hush = new HushState();
  /** Subtitles and captions on screen and what gives way when the band is full (see CaptionStack). */
  private subs = new CaptionStack<HTMLElement>((e) => {
    e.payload.remove();
    this.promptDirty = true;
  });
  /** The prompt must sit above the subtitle block: re-measured (on the next update) only when either changes. */
  private promptDirty = false;
  private promptLift = 0;
  /** Caption priority by text, from subtitles.json (AudioSystem passes text only). */
  private priorityByText = new Map<string, CaptionPriority>();
  private objLabel: HTMLElement;
  /** Cutscene title card (showCard) and the seconds it has left (game time; < 0 = none). */
  private cardEl: HTMLElement;
  private cardText: HTMLElement;
  private cardLeft = -1;
  /** "HOLD [E] TO SKIP" (setSkipHint): text before / after the key, the key box and the hold bar. */
  private skipEl: HTMLElement;
  private skipPre: HTMLElement;
  private skipKey: HTMLElement;
  private skipPost: HTMLElement;
  private skipBar: HTMLElement;
  /** The dampener's meter (StealthSystem: setDampener), bottom-left. */
  private dmpEl: HTMLElement;
  private dmpLabel: HTMLElement;
  private dmpCells: HTMLElement[] = [];
  private dmpLit = -1;
  private dmpMode = '';
  private dmpFlatWord = 'FLAT';
  private dmpWord = 'DAMPENER';
  private noSig: HTMLElement;
  /** The fault card (Loop: frames keep throwing): the NO SIGNAL card's look, its own words. */
  private faultCard: HTMLElement;
  /** The load-failure card (SceneManager could not fetch or build a scene): NO SIGNAL's look and a RELOAD button. */
  private loadFailCard: HTMLElement;
  private loadFailButton: HTMLButtonElement | null = null;
  private onReload: (() => void) | null = null;
  /** CSS pixels per HUD pixel (integer). */
  private scale = 1;
  /**
   * The set around the picture: what the view (4:3 to 16:9) leaves in a wider (or taller)
   * window are the CRT's surround, not digital black. An element behind the canvas (#surround,
   * the first child of #app) carries the tape black, the tube's faint glass halo just outside
   * the picture (.sframe at the view rect, a box-shadow that never reaches inside it) and the
   * menus' grain continuing very dimly over the bars (.sgrain, moved by transform so the
   * compositor scrolls it without repainting). Shown only when the view is boxed; the picture
   * and every HUD layer sit on top, so menus get the same surround. Unreal: the viewport's
   * letterbox colour plus a UMG border image with the same halo and grain.
   */
  private surround: HTMLElement | null = null;
  private surroundFrame: HTMLElement | null = null;
  /** Compact low caption band (setCaptionLow). */
  private low = false;
  /** True between setCinematic(true) and setCinematic(false): no ambience captions (quietAmbience). */
  private cinematic = false;
  /** subtitles.json; set by setSubtitleConfig (defaults until then, e.g. in tests). */
  private subCfg: Pick<SubtitleConfig, 'maxCharsPerLine' | 'showSpeakerNames' | 'sizes'> & Partial<Pick<SubtitleConfig, 'captions'>> = {
    maxCharsPerLine: 42,
    showSpeakerNames: true,
    sizes: { s: 0.8, m: 1, l: 1.3 },
  };
  /** Resolves once the pixel font is registered (false = fallback font). */
  readonly fontReady: Promise<boolean>;

  constructor(
    readonly root: HTMLElement,
    private settings: Settings,
  ) {
    for (const name of ['subtitles', 'prompt', 'objective', 'phone', 'card', 'fade', 'menu', 'debug'] as LayerName[]) {
      const el = document.createElement('div');
      el.id = name;
      el.className = 'layer';
      root.appendChild(el);
      this.layers[name] = el;
    }
    const grain = `url(${noiseTile(96, 'grain')})`;
    root.style.setProperty('--grain', grain);
    root.style.setProperty('--static', `url(${noiseTile(64, 'static')})`);
    const app = root.parentElement;
    if (app) {
      const sur = document.createElement('div');
      sur.id = 'surround';
      sur.setAttribute('aria-hidden', 'true');
      sur.style.setProperty('--grain', grain);
      const g = document.createElement('div');
      g.className = 'sgrain';
      const f = document.createElement('div');
      f.className = 'sframe';
      sur.append(g, f);
      app.insertBefore(sur, app.firstChild);
      this.surround = sur;
      this.surroundFrame = f;
    }
    this.fontReady = loadPixelFont();
    // plates balanced in the fallback font are re-measured in the pixel font
    void this.fontReady.then(() => this.rebalance());

    // Interaction prompt: [key] text
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'p';
    this.promptEl.hidden = true;
    this.promptKey = document.createElement('span');
    this.promptKey.className = 'key';
    this.promptText = document.createElement('span');
    this.promptText.className = 'pt';
    this.promptEl.append(this.promptKey, this.promptText);
    this.layers.prompt.appendChild(this.promptEl);

    // Shown when the browser refused pointer lock: one click brings the mouse back.
    this.lockHint = document.createElement('div');
    this.lockHint.className = 'lockhint';
    this.lockHint.hidden = true;
    this.layers.prompt.appendChild(this.lockHint);

    // Objective: label + text, top-left; a one-time hint (hint()) stacks under it in the same column
    const col = document.createElement('div');
    col.className = 'ocol';
    this.objEl = document.createElement('div');
    this.objEl.className = 'o';
    this.objLabel = document.createElement('div');
    this.objLabel.className = 'ol';
    this.objEl.appendChild(this.objLabel);
    this.objText = document.createElement('div');
    this.objText.className = 'ot';
    this.objEl.appendChild(this.objText);
    this.hintEl = document.createElement('div');
    this.hintEl.className = 'hint';
    this.hintEl.setAttribute('role', 'note');
    col.append(this.objEl, this.hintEl);
    this.layers.objective.appendChild(col);

    // Phone (dialogue phoneCall sequences drive it): caller name + call timer, bottom-right.
    // The status ("INCOMING") blinks in the timer row; once connected the row is "● 01:23".
    this.phoneEl = document.createElement('div');
    this.phoneEl.className = 'ph';
    this.phoneEl.innerHTML =
      '<div class="ph-top"><span class="ph-sig"><i></i><i></i><i></i><i></i></span><span class="ph-bat"></span></div>' +
      '<div class="ph-name"></div><div class="ph-time"><span class="ph-status"></span><span class="ph-clock">00:00</span></div>' +
      '<div class="ph-hint" hidden><span class="key"></span><span class="ph-hint-t"></span></div>';
    this.phoneStatus = this.phoneEl.querySelector('.ph-status') as HTMLElement;
    this.phoneTime = this.phoneEl.querySelector('.ph-clock') as HTMLElement;
    this.layers.phone.appendChild(this.phoneEl);

    // Cutscene title card, centred; and the skip hint, top-right (where nothing else lives)
    this.cardEl = document.createElement('div');
    this.cardEl.className = 'card';
    this.cardEl.innerHTML = '<div class="rule"></div><div class="ct"></div><div class="rule"></div>';
    this.cardText = this.cardEl.querySelector('.ct') as HTMLElement;
    this.layers.card.appendChild(this.cardEl);
    // the menus' grain and scanlines over the card's words (shown with the card: hud.css .card-fx)
    for (const fx of ['grain', 'scan']) {
      const d = document.createElement('div');
      d.className = `fx ${fx} card-fx`;
      this.layers.card.appendChild(d);
    }
    this.skipEl = document.createElement('div');
    this.skipEl.className = 'skip';
    this.skipEl.innerHTML = '<div class="sk-row"><span class="sk-pre"></span><span class="key"></span><span class="sk-post"></span></div><div class="sk-track"><div class="sk-bar"></div></div>';
    this.skipPre = this.skipEl.querySelector('.sk-pre') as HTMLElement;
    this.skipKey = this.skipEl.querySelector('.key') as HTMLElement;
    this.skipPost = this.skipEl.querySelector('.sk-post') as HTMLElement;
    this.skipBar = this.skipEl.querySelector('.sk-bar') as HTMLElement;
    this.layers.card.appendChild(this.skipEl);

    // the dampener's battery (StealthSystem.setDampener): a label and DAMPENER_CELLS cells, bottom-left
    this.dmpEl = document.createElement('div');
    this.dmpEl.className = 'dmp';
    this.dmpEl.setAttribute('aria-hidden', 'true');
    this.dmpLabel = document.createElement('span');
    this.dmpLabel.className = 'dmp-l';
    const cells = document.createElement('span');
    cells.className = 'dmp-c';
    for (let i = 0; i < DAMPENER_CELLS; i++) {
      const c = document.createElement('i');
      cells.appendChild(c);
      this.dmpCells.push(c);
    }
    this.dmpEl.append(this.dmpLabel, cells);
    this.layers.objective.appendChild(this.dmpEl);

    // NO SIGNAL (lost WebGL context): a VCR card on the fade layer, filled by setText
    this.noSig = document.createElement('div');
    this.noSig.className = 'nosig';
    this.noSig.hidden = true;
    this.noSig.setAttribute('role', 'alert');
    this.layers.fade.appendChild(this.noSig);
    this.faultCard = document.createElement('div');
    this.faultCard.className = 'nosig fault';
    this.faultCard.hidden = true;
    this.faultCard.setAttribute('role', 'alert');
    this.layers.fade.appendChild(this.faultCard);
    this.loadFailCard = document.createElement('div');
    this.loadFailCard.className = 'nosig fault loadfail';
    this.loadFailCard.hidden = true;
    this.loadFailCard.setAttribute('role', 'alert');
    this.layers.fade.appendChild(this.loadFailCard);

    this.setSubtitleConfig(this.subCfg);
    this.applyAccessibility();
    this.applySubtitleBackground();
  }

  /** HUD copy from ui.json "hud". */
  setText(ui: UiText['hud']): void {
    this.objLabel.textContent = ui.objective;
    this.lockHint.textContent = ui.lockHint;
    this.tuneHintText = ui.tuneHint;
    this.phoneWords = { incoming: ui.phoneIncoming, dialing: ui.phoneDialing, connected: ui.phoneConnected, missed: ui.phoneMissed, noAnswer: ui.phoneNoAnswer ?? 'NO ANSWER', ended: ui.phoneEnded ?? 'LOST', noSignal: ui.phoneNoSignal ?? 'NO SIGNAL' };
    this.messageWord = ui.phoneMessage;
    this.phoneHintText = { answer: ui.phoneAnswer, callBack: ui.phoneCallBack };
    this.choiceWord = ui.choicePick ?? 'CHOOSE';
    this.dmpWord = ui.dampener ?? 'DAMPENER';
    this.dmpFlatWord = ui.dampenerFlat ?? 'FLAT';
    if (this.dmpMode) this.dmpLabel.textContent = this.dmpMode === 'flat' ? this.dmpFlatWord : this.dmpWord;
    const [pre, post = ''] = ui.skipHold.split('{key}');
    this.skipPre.textContent = pre.trimEnd();
    this.skipPost.textContent = post.trimStart();
    const div = (cls: string, text: string) => {
      const d = document.createElement('div');
      d.className = cls;
      d.textContent = text;
      return d;
    };
    const card = (osd: string, title: string, body: string, hint: string) => [
      // dim TV snow behind the words (~15 % luma): a dead channel, not a flat card
      div('fx snow', ''),
      div('osd', '\u25A0 ' + osd),
      div('title', title),
      div('body', body),
      div('hint', hint),
      div('fx grain', ''),
      div('fx scan', ''),
      div('fx vignette', ''),
    ];
    this.noSig.replaceChildren(...card(ui.noSignalOsd, ui.noSignal, ui.noSignalBody, ui.noSignalHint));
    this.faultCard.replaceChildren(...card(ui.faultOsd, ui.fault, ui.faultBody, ui.faultHint));
    const lf: HTMLElement[] = card(ui.loadFailOsd, ui.loadFail, ui.loadFailBody, ui.faultHint);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reload';
    btn.textContent = ui.loadFailReload;
    btn.addEventListener('click', () => this.onReload?.());
    this.loadFailButton = btn;
    lf.splice(4, 0, btn); // under the body, above the hint
    this.loadFailCard.replaceChildren(...lf);
  }

  /** The NO SIGNAL card (lost WebGL context) on the fade layer, over the frozen picture. */
  setNoSignal(on: boolean): void {
    this.noSig.hidden = !on;
    this.syncFadeLayer();
  }

  /** The fault card (Game: the loop's frames keep throwing), on the fade layer like NO SIGNAL. */
  setFault(on: boolean): void {
    this.faultCard.hidden = !on;
    this.syncFadeLayer();
  }

  /**
   * The load-failure card (Game, from SceneManager.onLoadFailed): on the fade layer like NO
   * SIGNAL, with a RELOAD button (focused, so Enter / Space press it; Game maps the pad's A /
   * Start to `onReload` too). Off: hidden, the callback dropped.
   */
  setLoadFailed(on: boolean, onReload?: () => void): void {
    this.loadFailCard.hidden = !on;
    this.onReload = on ? (onReload ?? null) : null;
    this.syncFadeLayer();
    if (on) this.loadFailButton?.focus({ preventScroll: true });
  }

  get loadFailed(): boolean {
    return !this.loadFailCard.hidden;
  }

  private syncFadeLayer(): void {
    this.layers.fade.classList.toggle('on', !this.noSig.hidden || !this.faultCard.hidden || !this.loadFailCard.hidden);
  }

  get fault(): boolean {
    return !this.faultCard.hidden;
  }

  get noSignal(): boolean {
    return !this.noSig.hidden;
  }

  /** Settings the HUD itself honours: reduce flashing stops every blink and flicker-in. */
  applyAccessibility(): void {
    this.root.classList.toggle('reduce-flashing', this.settings.get('reduceFlashing'));  }

  /** The subtitleBackground setting: opacity of the plate behind subtitles and captions (--subbg). */
  applySubtitleBackground(): void {
    const v = String(this.settings.get('subtitleBackground'));
    this.layers.subtitles.style.setProperty('--subbg', v);
    // the prompt's and the hints' plates read it too (hud.css --hintbg: never thinner than PLATE_FLOOR)
    this.root.style.setProperty('--subbg', v);
  }

  layer(name: LayerName): HTMLElement {
    return this.layers[name];
  }

  /** Match the canvas rect; --u is one HUD pixel, a whole number of CSS pixels (hudScale). */
  fit(rect: { x: number; y: number; w: number; h: number }): void {
    const r = { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
    Object.assign(this.root.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    this.scale = hudScale(r.w, r.h);
    this.root.style.setProperty('--u', `${this.scale}px`);
    if (this.surround && this.surroundFrame) {
      this.surround.style.setProperty('--u', `${this.scale}px`);
      this.surround.classList.toggle('boxed', r.x > 0 || r.y > 0 || r.w < window.innerWidth - 1 || r.h < window.innerHeight - 1);
      Object.assign(this.surroundFrame.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
    // title-safe bottom margin (the low caption band): 5 % of the view, in whole HUD pixels
    this.root.style.setProperty('--safeb', `${Math.ceil((r.h * TITLE_SAFE) / this.scale - 1e-6) * this.scale}px`);
    this.promptDirty = true;
    this.applySubtitleSize();
  }

  /** The phone panel came or went: the subtitle band moves aside for it (hud.css), plates re-balance. */
  private setPhoneOn(on: boolean): void {
    if (this.root.classList.contains('phone-on') === on) return;
    this.root.classList.toggle('phone-on', on);
    this.rebalance();
  }

  /**
   * Subtitle look from subtitles.json: the size scale for each setting, whether
   * speaker names show, and the line width (maxCharsPerLine characters of the
   * pixel font at the current size). Game calls it once with the data.
   */
  setSubtitleConfig(cfg: Pick<SubtitleConfig, 'maxCharsPerLine' | 'showSpeakerNames' | 'sizes'> & Partial<Pick<SubtitleConfig, 'captions'>>): void {
    this.subCfg = cfg;
    this.priorityByText.clear();
    for (const c of Object.values(cfg.captions ?? {})) this.priorityByText.set(c.text, c.priority ?? 'info');
    this.layers.subtitles.style.setProperty('--subchars', String(cfg.maxCharsPerLine));
    this.applySubtitleSize(cfg.sizes);
  }

  /**
   * Apply the subtitleSize setting (sizes from subtitles.json). The scale is
   * rounded to whole font pixels: --subu is the subtitle font pixel, --ambu
   * the (one step smaller) ambience caption pixel.
   */
  applySubtitleSize(sizes: Record<'s' | 'm' | 'l', number> = this.subCfg.sizes): void {
    this.subCfg = { ...this.subCfg, sizes };
    const k = sizes[this.settings.get('subtitleSize')] ?? 1;
    const px = Math.max(1, Math.round(this.scale * k));
    const st = this.layers.subtitles.style;
    st.setProperty('--subu', `${px}px`);
    st.setProperty('--ambu', `${ambiencePixel(px, this.scale)}px`);
    this.rebalance();
  }

  /** Spoken line. Hidden only if the player turned subtitles off. Returns a remover. */
  showSubtitle(speaker: string | null, text: string, seconds: number, type?: Typing): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const el = document.createElement('div');
    el.className = 'sub';
    const name = speaker && this.subCfg.showSpeakerNames ? `<span class="speaker">${escapeHtml(speaker)}</span>` : '';
    el.innerHTML = name + `<span class="line">${formatLine(text)}</span>`;
    const off = this.pushSub('line', text, el, seconds);
    if (!type) return off;
    const t = new TypedText(el.querySelector('.line') as HTMLElement, type);
    this.typed.push(t);
    return () => {
      const i = this.typed.indexOf(t);
      if (i >= 0) this.typed.splice(i, 1);
      off();
    };
  }

  /** Lines still typing on. */
  private readonly typed: TypedText[] = [];

  /** The words still typing on are all up now. False when none were. */
  finishTyping(): boolean {
    let any = false;
    for (let i = 0; i < this.typed.length; i++) any = this.typed[i].finish() || any;
    this.typed.length = 0;
    return any;
  }

  /**
   * Low band, for when something stands in the middle of the view (a suited
   * figure close by): the stack drops to the very bottom of the frame (a
   * 3-pixel margin, thinner plates; ambience captions wait), in the player's
   * chosen size and the usual order (the threat caption above the spoken
   * line), so it stays under the figure's chest screen. Scenes turn it on
   * while they need it; scene exit turns it off.
   */
  setCaptionLow(on: boolean): void {
    on = !!on;
    if (on === this.low) return;
    this.low = on;
    this.layers.subtitles.classList.toggle('low', on);
    this.promptDirty = true;
    this.rebalance(); // the low band is wider: a plate balanced for the normal band would keep its extra line
  }

  /** True while the low band is on. */
  get captionLow(): boolean {
    return this.low;
  }

  /**
   * @deprecated Captions never rise any more (they sat over a figure's
   * chest): any lift > 0 now means the low band (setCaptionLow).
   */
  setCaptionLift(v: number): void {
    this.setCaptionLow(v > 0);
  }

  /**
   * Important non-voice sound, e.g. "[Curfew sirens]". Sound captions (from
   * AudioSystem) carry a priority (subtitles.json, or opts.priority): see
   * CaptionStack for what gives way when the band is full. The same text is
   * never stacked twice (its time is extended, on game time).
   * `dialogue` (or opts.dialogue) = a scripted "sound" line from
   * dialogue.json, which ranks with spoken lines.
   */
  showCaption(text: string, seconds: number, opts: boolean | CaptionOptions = false): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const o: CaptionOptions = typeof opts === 'boolean' ? { dialogue: opts } : opts;
    const kind: SubKind = o.dialogue ? 'line' : (o.priority ?? this.priorityByText.get(text) ?? 'info');
    // a composed cutscene frame, and a phone call (ringing, calling or connected), hold no
    // ambience caption (rain, a far siren): threat and info captions (the cutscene's own
    // sounds, [Phone ringing] among them) and every line still show
    if (kind === 'ambience' && this.quietAmbience) return () => {};
    const el = document.createElement('div');
    el.className = kind === 'line' ? 'sub caption' : `sub caption sfx ${kind}`;
    el.textContent = text;
    return this.pushSub(kind, text, el, seconds);
  }

  /** Take a sound caption down now by its text (a sound cut short by the scene); a no-op when it is not up. */
  dropCaption(text: string): void {
    const list = this.subs.entries;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].kind !== 'line' && list[i].text === text) this.subs.remove(list[i]);
  }

  /** How many dialogue lines and sound captions are on screen (for tests and tools). */
  get subtitleCount(): { lines: number; sfx: number } {
    return { lines: this.subs.lines, sfx: this.subs.sfx };
  }

  /** Sound captions on screen with their priority (tests and tools). */
  get captionsShown(): { text: string; kind: SubKind }[] {
    return this.subs.entries.map((e) => ({ text: e.text, kind: e.kind }));
  }

  private pushSub(kind: SubKind, text: string, el: HTMLElement, seconds: number): () => void {
    const { entry, added } = this.subs.push(kind, text, seconds, el);
    if (!entry) return () => {};
    if (added) {
      this.layers.subtitles.appendChild(el);
      balancePlate(el, this.scale);
      this.promptDirty = true;
    }
    // an extended caption hands back the same remover: whoever stops the sound can still take it down
    const e: SubEntry<HTMLElement> = entry;
    return () => this.subs.remove(e);
  }

  /** Re-balance every plate on screen (the band's width changed: a resize, the size setting, the phone panel). */
  private rebalance(): void {
    const kids = this.layers.subtitles.children;
    for (let i = 0; i < kids.length; i++) balancePlate(kids[i] as HTMLElement, this.scale);
    this.promptDirty = true;
  }

  clearSubtitles(): void {
    this.typed.length = 0;
    this.subs.clear();
    this.layers.subtitles.replaceChildren();
    // the choice plate is not a subtitle: it stays up whatever the SUBTITLES setting
    if (this.choiceEl) this.layers.subtitles.appendChild(this.choiceEl);
    this.promptDirty = true;
    // a text message is the words on screen, not a voice: it stays (showMessage)
    if (this.msgText !== null && this.msgRemove) this.showMessage(this.msgFrom, this.msgText);
  }

  /**
   * Keep the interaction prompt clear of the subtitle block (a phone line and
   * an examine line can stack tall): lift it to sit just above the topmost
   * subtitle plate. Layout is read only after the prompt or the subtitles changed.
   */
  private placePrompt(): void {
    this.promptDirty = false;
    const p = this.promptEl;
    if (p.hidden) return;
    if (p.classList.contains('dock')) {
      // docked in the corner: nothing to clear
      if (this.promptLift) p.style.transform = '';
      this.promptLift = 0;
      return;
    }
    // the topmost plate on screen: not the first child, since sound captions are drawn above the
    // line by CSS order (a caption added after the line sits over it: the prompt once landed on it)
    const kids = this.layers.subtitles.children;
    let top = Infinity;
    for (let i = 0; i < kids.length; i++) {
      const k = (kids[i] as HTMLElement).getBoundingClientRect();
      if (k.height > 0 && k.top < top) top = k.top;
    }
    let lift = 0;
    if (top < Infinity) {
      const r = p.getBoundingClientRect();
      const natural = r.bottom + this.promptLift; // where it sits with no lift
      const gap = Math.round(r.height * 0.4);
      lift = Math.max(0, Math.ceil(natural + gap - top));
    }
    if (lift !== this.promptLift) {
      this.promptLift = lift;
      p.style.transform = lift ? `translateY(${-lift}px)` : '';
    }
  }

  /**
   * Advance HUD timers by game time. Game calls this every frame except while
   * paused (menu up, tab hidden), so subtitles, the objective line and the
   * call timer freeze with the game instead of running out behind the menu.
   */
  update(dt: number): void {
    if (this.hush.update(dt)) this.applyHush();
    this.subs.update(dt);
    for (let i = this.typed.length - 1; i >= 0; i--) if (!this.typed[i].update(dt)) this.typed.splice(i, 1);
    if (this.promptDirty) this.placePrompt();
    if (this.cardLeft >= 0) {
      this.cardLeft -= dt;
      if (this.cardAge >= 0) {
        this.cardAge += dt;
        if (this.cardAge >= CARD_SKIP_HOLD) {
          this.cardAge = -1;
          this.root.classList.remove('card-fresh');
        }
      }
      if (this.cardLeft < 0) this.hideCard();
    }
    if (this.hintLeft >= 0) {
      this.hintLeft -= dt;
      if (this.hintLeft < 0) this.hideHint();
      // the keys follow the device used last (a pad press relabels them as pad glyphs)
      else if (this.hintEnv && (this.hintEnv.input.lastDevice === 'gamepad') !== this.hintPad) this.drawHint();
    }
    if (this.objLeft >= 0 && !this.objPinned) {
      this.objLeft -= dt;
      if (this.objLeft < 0) this.objEl.classList.remove('show');
    }
    if (this.phoneSecs >= 0) {
      // the call timer counts only once the call is connected
      if (this.phoneState === 'connected') this.phoneSecs += dt;
      const whole = Math.floor(this.phoneSecs);
      if (whole !== this.phoneShown) {
        this.phoneShown = whole;
        this.phoneTime.textContent = formatClock(whole);
      }
    }
  }

  /**
   * Interaction prompt under the crosshair area: "[E] Examine". `key` is the
   * label of what to press (InteractionSystem passes the bound key, or the
   * pad button when the gamepad was used last); empty hides the key box.
   */
  setPrompt(text: string | null, key = '', opts: PromptOptions = {}): void {
    if (!text) {
      this.promptEl.hidden = true;
      return;
    }
    this.promptKey.textContent = key;
    this.promptKey.hidden = !key;
    this.promptText.textContent = text;
    // a control hint for a framed close-up (the tuning dial: ui.json hud.tuneHint) docks in the
    // top-left corner (the objective line's place, which the framing clears: setFramed), so the
    // scope it names stays clear; the shots keep that corner free (tuning.json shots)
    const dock = opts.dock ?? (text === this.tuneHintText ? 'corner' : 'centre');
    this.promptEl.classList.toggle('dock', dock === 'corner');
    this.promptEl.hidden = false;
    this.placePrompt();
  }

  /** ui.json hud.tuneHint: the prompt text that docks in the corner by default (setPrompt). */
  private tuneHintText = '\u0000';

  /** The prompt as shown: { key, text }, or null when hidden (tests and tools). */
  get prompt(): { key: string; text: string } | null {
    return this.promptEl.hidden ? null : { key: this.promptKey.textContent ?? '', text: this.promptText.textContent ?? '' };
  }

  /** "CLICK TO LOOK AROUND" while the mouse is not captured during play. */
  setLockHint(on: boolean): void {
    this.lockHint.hidden = !on;
  }

  /**
   * A cutscene title card: one line of text centred between two thin rules,
   * for `seconds` of game time (frozen while paused). Steps in and out like
   * the rest of the HUD (no flicker with reduce flashing).
   */
  showCard(text: string, seconds: number, image: string | null = null): void {
    // `image` (a logo): drawn in place of the words, at the HUD's whole-pixel scale; the text is its alt
    if (image) {
      const img = document.createElement('img');
      img.src = image;
      img.alt = text;
      img.className = 'card-img';
      this.cardText.replaceChildren(img);
    } else this.cardText.textContent = text;
    this.cardEl.classList.toggle('logo', !!image);
    this.cardEl.classList.remove('show');
    void this.cardEl.offsetWidth;
    this.cardEl.classList.add('show');
    this.cardLeft = seconds;
    // the card is the brightest thing on screen: the skip hint waits CARD_SKIP_HOLD, then sits dimmed under it
    this.cardAge = 0;
    this.root.classList.add('card-on', 'card-fresh');
  }

  hideCard(): void {
    this.cardLeft = -1;
    this.cardAge = -1;
    this.cardEl.classList.remove('show');
    this.root.classList.remove('card-on', 'card-fresh');
  }

  /**
   * Cutscene framing: the objective line and the interaction prompt step aside, and
   * ambience-priority captions are taken down and refused until it ends (a shot holds
   * one caption at most: threat/info captions, dialogue and the phone stay).
   */
  setCinematic(on: boolean): void {
    this.root.classList.toggle('cine', on);
    this.cinematic = on;
    if (on) this.dropAmbience();
  }

  /** True while ambience captions are refused: a cutscene, or a phone call that is ringing, calling or connected. */
  private get quietAmbience(): boolean {
    return this.cinematic || (this.phoneState !== null && this.phoneState !== 'missed');
  }

  /** Take down the ambience captions on screen (a cutscene or a call has started). */
  private dropAmbience(): void {
    for (let i = this.subs.entries.length - 1; i >= 0; i--) if (this.subs.entries[i].kind === 'ambience') this.subs.remove(this.subs.entries[i]);
  }

  /** The title card's text while it shows, else null (tests and tools). */
  get card(): string | null {
    if (this.cardLeft < 0) return null;
    const img = this.cardText.querySelector('img');
    return img ? img.alt : this.cardText.textContent;
  }

  /**
   * The cutscene skip hint (ui.json hud.skipHold, the key in a key box like
   * the prompt's) with a hold bar filled to `progress` (0..1); null hides it.
   * CutsceneSystem calls it only when something shown changes.
   */
  setSkipHint(key: string | null, progress = 0): void {
    if (key === null) {
      this.skipEl.classList.remove('show');
      this.root.classList.remove('skip-on');
      return;
    }
    if (this.skipKey.textContent !== key) this.skipKey.textContent = key;
    this.skipBar.style.transform = `scaleX(${Math.max(0, Math.min(1, progress))})`;
    this.skipEl.classList.add('show');
    // out of a cutscene (P.1's taking: HOLD TO SKIP while "Hold still." is up) the objective
    // column steps down under it, so the two never sit on each other (hud.css .skip-on)
    this.root.classList.add('skip-on');
  }

  /**
   * The dampener's battery meter (StealthSystem): `level` 0..1 in DAMPENER_CELLS cells, `mode`
   * 'on' (in use), 'low' (in use or resting low: the last cell blinks, steady with REDUCE
   * FLASHING), 'flat' (run flat: the label reads ui.json hud.dampenerFlat) or '' (hidden). Bottom-
   * left, the objective line's type on the prompt's plate; a cutscene hides it. Touches the DOM only
   * when a cell or the mode changes.
   */
  setDampener(level: number, mode: '' | 'on' | 'low' | 'flat'): void {
    const lit = mode ? Math.max(0, Math.min(DAMPENER_CELLS, Math.ceil(level * DAMPENER_CELLS - 1e-6))) : -1;
    if (mode !== this.dmpMode) {
      this.dmpMode = mode;
      this.dmpEl.classList.toggle('show', !!mode);
      this.dmpEl.classList.toggle('low', mode === 'low' || mode === 'flat');
      if (mode) this.dmpLabel.textContent = mode === 'flat' ? this.dmpFlatWord : this.dmpWord;
    }
    if (lit === this.dmpLit) return;
    this.dmpLit = lit;
    for (let i = 0; i < this.dmpCells.length; i++) this.dmpCells[i].classList.toggle('on', i < lit);
  }

  /** The dampener meter as shown: `<mode> <cells lit>`, or null when hidden (tests and tools). */
  get dampener(): string | null {
    return this.dmpMode ? `${this.dmpMode} ${this.dmpLit}` : null;
  }

  /** The skip hint as shown: its key, or null when hidden (tests and tools). */
  get skipHint(): string | null {
    return this.skipEl.classList.contains('show') ? this.skipKey.textContent : null;
  }

  /** Hide the objective line now (a scene change clears the objective); a hint under it goes too. */
  clearObjective(): void {
    this.objHas = false;
    this.objLeft = -1;
    this.objEl.classList.remove('show');
    this.hideHint();
  }

  /** Attach what hint() reads (MenuSystem.init does, once). */
  attachHints(env: HintEnv): void {
    this.hintEnv = env;
  }

  /**
   * A one-time hint (ui.json hints[id]): key boxes with their labels (the bound keys, or the
   * pad glyphs while the pad is the device used last, relabelled live) and/or a line of text,
   * under the objective line, top-left, so it never covers a subtitle or the middle of the
   * view. Shown once per save: it sets the story flag `hint_<id>`, which saves with the game
   * (NEW GAME clears it; a restart from an earlier checkpoint may teach it again). Stays
   * `seconds` of game time (frozen while paused), hidden in cutscenes and under menus.
   * Returns true if it was shown now. Cheap enough to call every frame (no allocation once
   * the flag is set): a scene can ask for it from update() when its condition holds.
   * `{ again: true }` shows it even though its flag is set (a teaching hint re-armed because the
   * player is stuck in that situation again); never while it is already on screen. Call it once
   * when the stuck condition starts, not every frame (it would come back each time it runs out).
   * Unreal: a HUD widget fed from DT_Hints, the flag in the save game.
   */
  hint(id: string, opts?: HintOptions): boolean {
    const env = this.hintEnv;
    if (!env) return false;
    let flag = this.hintFlags.get(id);
    if (flag === undefined) {
      flag = `hint_${id}`;
      this.hintFlags.set(id, flag);
    }
    if (env.flags.get(flag) && !(opts?.again && !(this.hintLeft >= 0 && this.hintId === id))) return false;
    const def = env.ui().hints?.[id];
    if (!def) {
      if (!this.hintMissing.has(id)) console.warn(`[hud] no hint "${id}" in ui.json hints`);
      this.hintMissing.add(id);
      return false;
    }
    env.flags.set(flag, true);
    this.hintId = id;
    this.hintLeft = def.seconds;
    this.drawHint();
    this.hintEl.classList.remove('show');
    void this.hintEl.offsetWidth;
    this.hintEl.classList.add('show');
    return true;
  }

  /** The id of the hint on screen, or null (tests and tools). */
  get hintShown(): string | null {
    return this.hintLeft >= 0 ? this.hintId : null;
  }

  /** Take the hint down now (it steps out like the objective line). */
  hideHint(): void {
    this.hintLeft = -1;
    this.hintEl.classList.remove('show');
  }

  /** Build the hint's boxes and line for the device used last (on show and on a device change only). */
  private drawHint(): void {
    const env = this.hintEnv;
    const def = env && this.hintId ? env.ui().hints?.[this.hintId] : undefined;
    if (!env || !def) return;
    const pad = env.input.lastDevice === 'gamepad';
    this.hintPad = pad;
    const ui = env.ui();
    const rows = (def.keys ?? []).map((k) => {
      const boxes = controlKeys(k, ui.controls, env.settings, pad)
        .map((l) => `<span class="key">${escapeHtml(l)}</span>`)
        .join('');
      return `<span class="hr"><span class="hk">${boxes}</span><span class="hl">${escapeHtml(k.label)}</span></span>`;
    });
    const keys = rows.length ? `<div class="hrow">${rows.join('')}</div>` : '';
    const text = def.text ? `<div class="ht">${formatLine(def.text)}</div>` : '';
    this.hintEl.innerHTML = keys + text;
    this.hintEl.classList.toggle('pad', pad);
    // an essential hint (one she needs to live through the moment) stays up through a dread hush
    this.hintEl.classList.toggle('essential', !!def.essential);
  }

  /**
   * The objective line, top-right (title-safe; the hint column hangs under it). Pinned (the
   * default: Settings objectiveShown) it stays up for as long as there is an objective; unpinned
   * it shows `seconds` of game time, then steps out. A cutscene or a framed shot hides it either
   * way (setCinematic, setFramed). The same words again do not restart the flicker-in while it
   * is up (a scene that re-sets its objective every step must not blink the corner).
   * Unreal: the objective widget anchored top-right, its visibility bound to the setting.
   */
  showObjective(text: string, seconds: number): void {
    const same = this.objHas && this.objText.textContent === text && this.objEl.classList.contains('show');
    this.objHas = true;
    this.objLeft = seconds;
    if (same) return;
    this.objText.textContent = text;
    // restart the flicker-in for new words
    this.objEl.classList.remove('show');
    void this.objEl.offsetWidth;
    this.objEl.classList.add('show');
  }

  /**
   * Settings objectiveShown: pinned, the line is up whenever there is an objective; unpinned, a
   * line on screen steps out now (the next change shows it for its few seconds again).
   */
  setObjectivePinned(on: boolean): void {
    if (on === this.objPinned) return;
    this.objPinned = on;
    if (on) {
      if (this.objHas && !this.objEl.classList.contains('show')) this.objEl.classList.add('show');
    } else {
      this.objLeft = -1;
      this.objEl.classList.remove('show');
    }
  }

  /** The objective line as shown: its words, or null when it is not up (tests and tools). */
  get objectiveLine(): string | null {
    return this.objEl.classList.contains('show') ? this.objText.textContent : null;
  }

  /**
   * Phone call panel: caller name and state. While 'connected' the call
   * timer counts up in game time, from `secondsIn` (default 0); 'incoming'
   * and 'dialing' blink their status word (ui.json hud) in its place and the
   * timer does not run. Calling it again with a new state keeps the panel
   * and the timer (incoming -> connected starts the count at secondsIn).
   */
  showPhone(caller: string, state: PhoneState = 'connected', secondsIn = 0): void {
    (this.phoneEl.querySelector('.ph-name') as HTMLElement).textContent = caller;
    const connected = state === 'connected';
    const ended = state === 'ended';
    const word = this.phoneWords[state] ?? state;
    this.phoneStatus.textContent = connected ? '\u25CF' : word;
    this.phoneEl.setAttribute('aria-label', `${caller}, ${word.toLowerCase()}`);
    this.phoneEl.classList.toggle('connected', connected);
    this.phoneEl.classList.toggle('ringing', state === 'incoming');
    this.phoneEl.classList.toggle('missed', state === 'missed' || state === 'noAnswer' || state === 'noSignal');
    this.phoneEl.classList.toggle('ended', ended);
    this.phoneEl.dataset.state = state;
    // the call clock exists only while connected, and frozen once the line has died (MISSED / INCOMING / CALLING show no 00:00)
    this.phoneTime.hidden = !connected && !ended;
    // a dropped line keeps the time it died at; any other change of state starts the count again
    if (ended) {
      if (this.phoneSecs < 0) this.phoneSecs = Math.max(0, secondsIn);
    } else if (this.phoneState !== state || this.phoneSecs < 0) this.phoneSecs = Math.max(0, secondsIn);
    this.phoneState = state;
    if (this.quietAmbience) this.dropAmbience();
    this.phoneShown = -1;
    this.update(0);
    this.phoneEl.classList.add('show');
    this.setPhoneOn(!this.phoneHeld);
  }

  /**
   * A text message, read on the phone in Leah's hand (the scene draws it on the phone's own
   * screen). Its legible copy is one plate in the subtitle band, like a line said aloud: an
   * envelope mark and the sender (in the speakers' amber) before the words. It replaces the
   * old second phone in the corner (the text showed twice), because the 3D view
   * is a fixed 320x240 picture: the in-hand LCD's letters are a few game pixels tall at every
   * window size, so they read as a message arriving, not as reliable copy. The plate is shown
   * whatever the SUBTITLES setting (it is the text on screen, not a voice), stays until
   * hideMessage() / hidePhone(), and a subtitles-off sweep (clearSubtitles) puts it back. No
   * phone panel comes up. Unreal: the message line on the subtitle widget, from DT_TextMessages.
   */
  showMessage(from: string, text: string): void {
    this.hideMessage();
    const el = document.createElement('div');
    el.className = 'sub msg';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-label', `${from}, ${this.messageWord.toLowerCase()}: ${text}`);
    el.innerHTML = `<span class="speaker"><i class="env" aria-hidden="true"></i>${escapeHtml(from)}</span><span class="line">${formatLine(text)}</span>`;
    this.msgEl = el;
    this.msgText = text;
    this.msgFrom = from;
    this.msgRemove = this.pushSub('line', text, el, MESSAGE_SECONDS);
  }

  /** Take the text message's plate down (the phone is put away). */
  hideMessage(): void {
    const remove = this.msgRemove;
    this.msgRemove = null;
    this.msgEl = null;
    this.msgText = null;
    remove?.();
  }

  /** The text message while its plate is up, else null (tests and tools). */
  get message(): string | null {
    return this.msgText !== null && !!this.msgEl?.isConnected ? this.msgText : null;
  }

  // ------------------------------------------------------------------ choice plate

  /** ui.json hud.choicePick: the word beside the confirm key on the choice plate. */
  private choiceWord = 'CHOOSE';
  private choiceEl: HTMLElement | null = null;
  private choiceRows: HTMLElement[] = [];
  private choiceKeys: HTMLElement[] = [];
  private choiceBar: HTMLElement | null = null;
  private choiceFootKey: HTMLElement | null = null;
  private choiceFocusAt = -1;
  /** The timer bar's last drawn step (CHOICE_BAR_STEPS), so the style is written only when it moves. */
  private choiceBarStep = -1;
  private choiceLabels: string[] | null = null;
  /** A row clicked with the pointer (unlocked): DialogueSystem reads it once (takeChoiceClick). */
  private choiceClick = -1;

  /**
   * A dialogue choice point (DialogueSystem, src/dialogue/choiceLogic.ts): a plate in the
   * subtitle band, under the line it answers, one row per option (`labels`: short UI labels,
   * never spoken lines). `keys` are the row key boxes (the number keys on the keyboard; empty
   * strings on a pad, where the focused row carries the arrow), `confirm` the key or pad glyph
   * that picks the focused row, drawn in the footer beside ui.json hud.choicePick. `timed`
   * draws the timeout's bar under the rows (setChoiceTime). Shown whatever the SUBTITLES setting
   * (it is a control, not a caption); hidden under the pause card like every subtitle, and held
   * off while a cutscene owns the frame (setChoiceHeld). A pointer click on a row (pointer
   * unlocked) is read back by takeChoiceClick(). Unreal: the choice widget in the subtitle band.
   */
  showChoices(labels: readonly string[], keys: readonly string[], confirm: string, focus: number, timed: boolean): void {
    this.hideChoices();
    const el = document.createElement('div');
    el.className = 'choices';
    el.setAttribute('role', 'listbox');
    el.setAttribute('aria-label', this.choiceWord);
    this.choiceRows = [];
    this.choiceKeys = [];
    for (let i = 0; i < labels.length; i++) {
      const row = document.createElement('div');
      row.className = 'ch-row';
      row.setAttribute('role', 'option');
      const k = document.createElement('span');
      k.className = 'key';
      const t = document.createElement('span');
      t.className = 'ch-t';
      t.textContent = labels[i];
      row.append(k, t);
      row.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.choiceClick = i;
      });
      el.appendChild(row);
      this.choiceRows.push(row);
      this.choiceKeys.push(k);
    }
    const foot = document.createElement('div');
    foot.className = 'ch-foot';
    const fk = document.createElement('span');
    fk.className = 'key';
    const fw = document.createElement('span');
    fw.textContent = this.choiceWord;
    foot.append(fk, fw);
    el.appendChild(foot);
    this.choiceFootKey = fk;
    if (timed) {
      const bar = document.createElement('div');
      bar.className = 'ch-bar';
      el.appendChild(bar);
      this.choiceBar = bar;
    }
    this.choiceEl = el;
    this.choiceLabels = labels.slice();
    this.choiceFocusAt = -1;
    this.choiceBarStep = -1;
    this.choiceClick = -1;
    this.setChoiceKeys(keys, confirm);
    this.setChoiceFocus(focus);
    this.layers.subtitles.appendChild(el);
    this.promptDirty = true;
  }

  /** Relabel the plate's key boxes (the device or the pad's glyph family changed). */
  setChoiceKeys(keys: readonly string[], confirm: string): void {
    for (let i = 0; i < this.choiceKeys.length; i++) {
      const k = this.choiceKeys[i];
      const label = keys[i] ?? '';
      k.textContent = label;
      k.classList.toggle('mark', !label);
    }
    if (this.choiceFootKey) this.choiceFootKey.textContent = confirm;
  }

  /** Move the focus mark to row `i`. */
  setChoiceFocus(i: number): void {
    if (i === this.choiceFocusAt) return;
    this.choiceFocusAt = i;
    for (let r = 0; r < this.choiceRows.length; r++) {
      const on = r === i;
      this.choiceRows[r].classList.toggle('on', on);
      this.choiceRows[r].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  /** The timeout bar's length, 0..1 (drawn in CHOICE_BAR_STEPS whole steps: no per-frame string). */
  setChoiceTime(k: number): void {
    const bar = this.choiceBar;
    if (!bar) return;
    const step = Math.max(0, Math.min(CHOICE_BAR_STEPS, Math.round(k * CHOICE_BAR_STEPS)));
    if (step === this.choiceBarStep) return;
    this.choiceBarStep = step;
    bar.style.transform = CHOICE_BAR_SCALES[step];
  }

  /** Hold the plate off screen (a cutscene owns the frame) and bring it back, as it was. */
  setChoiceHeld(held: boolean): void {
    this.choiceEl?.classList.toggle('held', held);
  }

  /** A row clicked with the pointer since the last call (-1: none); reading clears it. */
  takeChoiceClick(): number {
    const c = this.choiceClick;
    this.choiceClick = -1;
    return c;
  }

  /** Take the plate down. */
  hideChoices(): void {
    if (!this.choiceEl) return;
    this.choiceEl.remove();
    this.choiceEl = null;
    this.choiceRows = [];
    this.choiceKeys = [];
    this.choiceBar = null;
    this.choiceFootKey = null;
    this.choiceLabels = null;
    this.choiceClick = -1;
    this.promptDirty = true;
  }

  /** The plate's labels while it is up (and not held), else null (tests and tools). */
  get choices(): string[] | null {
    return this.choiceEl && !this.choiceEl.classList.contains('held') ? this.choiceLabels : null;
  }

  /** The focused row while the plate is up, else -1 (tests and tools). */
  get choiceFocus(): number {
    return this.choiceEl ? this.choiceFocusAt : -1;
  }

  /**
   * A framed close-up owns the frame (1.2's bench shots: the scope, Okoye, the phone in her
   * hand): the objective line and a hint under it step aside, so nothing sits on the framed
   * subject (the objective lay over the scope's KESTREL plate). The objective
   * stays set; it shows again when the framing ends. Control hints dock in its top-left
   * corner (setPrompt dock 'corner') meanwhile. Scenes turn it off as they leave the framing
   * (and on exit).
   */
  setFramed(on: boolean): void {
    this.framed = !!on;
    this.root.classList.toggle('framed', this.framed);
  }

  /**
   * The dread hush (hushLogic.ts): while any owner holds it (`mode` 'full', the default) the
   * objective line and every hint not marked `essential` in ui.json fade out over HUSH_FADE s
   * (hud.css `#hud.hush`: an opacity fade, kept under REDUCE FLASHING and reduced motion) and
   * at most one sound caption is up (CaptionStack.setSingle); 'total' fades the essential hints
   * too (a moment she cannot act in); 'captions' holds only the one-caption rule. The objective stays set: when the last owner lets go it fades back if
   * the OBJECTIVE ON SCREEN setting has it up. The interaction prompt, the skip hint, the
   * phone panel and the dampener meter stay (she acts on them). `after`: see HushState.set.
   * Driven by HushDirector (scares, lunges, the chase) and by scenes (`BaseScene.hushHud`);
   * cleared on scene exit (clearHush).
   */
  setHush(owner: string, on: boolean, opts: { mode?: HushMode; after?: number } = {}): void {
    if (this.hush.set(owner, on, opts)) this.applyHush();
  }

  /** Let go of every hush (scene exit, QUIT TO TITLE). */
  clearHush(): void {
    if (this.hush.clear()) this.applyHush();
  }

  /** True while the full hush holds the objective line and hints off; `hushOwners` names who (tests and tools). */
  get hushed(): boolean {
    return this.hush.full;
  }

  /** True while the total hush holds every hint off, essential ones too (tests and tools). */
  get hushedAll(): boolean {
    return this.hush.total;
  }

  get hushOwners(): string[] {
    return this.hush.owners;
  }

  private applyHush(): void {
    this.root.classList.toggle('hush', this.hush.full);
    this.root.classList.toggle('hush-all', this.hush.total);
    this.subs.setSingle(this.hush.captions);
  }

  /** True while a framed close-up holds the objective line off (setFramed). */
  get isFramed(): boolean {
    return this.framed;
  }

  /** The panel is held off screen while a cutscene owns the frame (setPhoneHeld). */
  private phoneHeld = false;

  /**
   * Hold the phone panel off screen (a cutscene owns the frame: DialogueSystem
   * calls it as the cutscene starts and ends) without ending the call: its
   * state, caller and clock are kept, and it comes back as it was (with its
   * flicker-in). The subtitle band takes its full width meanwhile.
   */
  setPhoneHeld(held: boolean): void {
    this.phoneHeld = held;
    this.phoneEl.classList.toggle('held', held);
    this.setPhoneOn(!held && this.phoneSecs >= 0);
  }

  private phoneHintText: Record<'answer' | 'callBack', string> = { answer: 'ANSWER', callBack: 'REDIAL' };

  /**
   * Under a ringing phone (or a missed call): what to press (`key`: the
   * Phone key or pad button, in a key box) and what it does beside it
   * (ui.json hud.phoneAnswer / phoneCallBack). null hides it.
   */
  setPhoneHint(key: string | null, what: 'answer' | 'callBack' = 'answer'): void {
    const h = this.phoneEl.querySelector('.ph-hint') as HTMLElement;
    h.hidden = key === null;
    if (key === null) return;
    (h.querySelector('.key') as HTMLElement).textContent = key;
    (h.querySelector('.ph-hint-t') as HTMLElement).textContent = this.phoneHintText[what];
  }

  /** Phone state while the panel is up, else null. */
  get phone(): PhoneState | null {
    return this.phoneSecs >= 0 ? this.phoneState : null;
  }

  hidePhone(): void {
    this.phoneSecs = -1;
    this.phoneState = null;
    this.phoneEl.classList.remove('show', 'ringing', 'connected', 'missed', 'ended', 'held');
    this.phoneHeld = false;
    this.hideMessage();
    this.setPhoneHint(null);
    this.setPhoneOn(false);
  }
}
