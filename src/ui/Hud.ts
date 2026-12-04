import './hud.css';
import type { Settings } from '../core/Settings';
import type { CaptionPriority, SubtitleConfig, UiText } from '../data/schema';
import { loadPixelFont } from './pixelFont';
import { CaptionStack, type SubEntry, type SubKind } from './captionStack';

export { MAX_SFX_CAPTIONS } from './captionStack';

/** Options for showCaption. */
export interface CaptionOptions {
  /** A scripted "sound" line from dialogue.json: ranks with spoken lines. */
  dialogue?: boolean;
  /** Sound-caption priority; default: subtitles.json's for this text, else "info". */
  priority?: CaptionPriority;
}

/** Seconds for the caption stack to reach a new lift (setCaptionLift). */
const LIFT_TIME = 0.3;

/**
 * Integer HUD scale for a 4:3 view: CSS pixels per HUD pixel, so every
 * pixel-font size is an exact multiple of the 5x7 design and strokes are even.
 */
export function hudScale(viewW: number, viewH: number): number {
  return Math.max(1, Math.floor(Math.min(viewW / 320, viewH / 240) + 1e-6));
}

type LayerName = 'subtitles' | 'prompt' | 'objective' | 'phone' | 'fade' | 'menu' | 'debug';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Script emphasis: *word* -> <em>word</em>. */
export function formatLine(text: string): string {
  return escapeHtml(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');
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
 * DOM overlay sized to the 4:3 view. Layers, bottom to top: subtitles,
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
export class Hud {
  private layers = {} as Record<LayerName, HTMLElement>;
  private promptEl: HTMLElement;
  private promptKey: HTMLElement;
  private promptText: HTMLElement;
  private lockHint: HTMLElement;
  private objEl: HTMLElement;
  private objText: HTMLElement;
  /** Seconds left for the objective line (game time; < 0 = not showing). */
  private objLeft = -1;
  private phoneEl: HTMLElement;
  private phoneTime!: HTMLElement;
  private phoneStatus!: HTMLElement;
  /** Seconds into the call (game time), or -1 with no call. */
  private phoneSecs = -1;
  private phoneShown = -1;
  /** Subtitles and captions on screen and what gives way when the band is full (see CaptionStack). */
  private subs = new CaptionStack<HTMLElement>((e) => e.payload.remove());
  /** Caption priority by text, from subtitles.json (AudioSystem passes text only). */
  private priorityByText = new Map<string, CaptionPriority>();
  private objLabel: HTMLElement;
  private noSig: HTMLElement;
  /** CSS pixels per HUD pixel (integer). */
  private scale = 1;
  private viewH = 480;
  /** Caption lift: target and current, fractions of the view height; the px last applied. */
  private liftNow = 0;
  private liftPx = 0;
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
    for (const name of ['subtitles', 'prompt', 'objective', 'phone', 'fade', 'menu', 'debug'] as LayerName[]) {
      const el = document.createElement('div');
      el.id = name;
      el.className = 'layer';
      root.appendChild(el);
      this.layers[name] = el;
    }
    root.style.setProperty('--grain', `url(${noiseTile(96, 'grain')})`);
    root.style.setProperty('--static', `url(${noiseTile(64, 'static')})`);
    this.fontReady = loadPixelFont();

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

    // Objective: label + text, top-left
    this.objEl = document.createElement('div');
    this.objEl.className = 'o';
    this.objLabel = document.createElement('div');
    this.objLabel.className = 'ol';
    this.objEl.appendChild(this.objLabel);
    this.objText = document.createElement('div');
    this.objText.className = 'ot';
    this.objEl.appendChild(this.objText);
    this.layers.objective.appendChild(this.objEl);

    // Phone (dialogue phoneCall sequences drive it): caller name + call timer, bottom-right.
    // The status ("INCOMING") blinks in the timer row; once connected the row is "● 01:23".
    this.phoneEl = document.createElement('div');
    this.phoneEl.className = 'ph';
    this.phoneEl.innerHTML =
      '<div class="ph-top"><span class="ph-sig"><i></i><i></i><i></i><i></i></span><span class="ph-bat"></span></div>' +
      '<div class="ph-name"></div><div class="ph-time"><span class="ph-status"></span><span class="ph-clock">00:00</span></div>';
    this.phoneStatus = this.phoneEl.querySelector('.ph-status') as HTMLElement;
    this.phoneTime = this.phoneEl.querySelector('.ph-clock') as HTMLElement;
    this.layers.phone.appendChild(this.phoneEl);

    // NO SIGNAL (lost WebGL context): a VCR card on the fade layer, filled by setText
    this.noSig = document.createElement('div');
    this.noSig.className = 'nosig';
    this.noSig.hidden = true;
    this.noSig.setAttribute('role', 'alert');
    this.layers.fade.appendChild(this.noSig);

    this.setSubtitleConfig(this.subCfg);
    this.applyAccessibility();
  }

  /** HUD copy from ui.json "hud". */
  setText(ui: UiText['hud']): void {
    this.objLabel.textContent = ui.objective;
    this.lockHint.textContent = ui.lockHint;
    const div = (cls: string, text: string) => {
      const d = document.createElement('div');
      d.className = cls;
      d.textContent = text;
      return d;
    };
    this.noSig.replaceChildren(
      div('osd', '\u25A0 ' + ui.noSignalOsd),
      div('title', ui.noSignal),
      div('body', ui.noSignalBody),
      div('hint', ui.noSignalHint),
      div('fx grain', ''),
      div('fx scan', ''),
      div('fx vignette', ''),
    );
  }

  /** The NO SIGNAL card (lost WebGL context) on the fade layer, over the frozen picture. */
  setNoSignal(on: boolean): void {
    this.noSig.hidden = !on;
    this.layers.fade.classList.toggle('on', on);
  }

  get noSignal(): boolean {
    return !this.noSig.hidden;
  }

  /** Settings the HUD itself honours: reduce flashing stops every blink and flicker-in. */
  applyAccessibility(): void {
    this.root.classList.toggle('reduce-flashing', this.settings.get('reduceFlashing'));
  }

  layer(name: LayerName): HTMLElement {
    return this.layers[name];
  }

  /** Match the canvas rect; --u is one HUD pixel, a whole number of CSS pixels (hudScale). */
  fit(rect: { x: number; y: number; w: number; h: number }): void {
    const r = { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
    Object.assign(this.root.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    this.scale = hudScale(r.w, r.h);
    this.viewH = r.h;
    this.root.style.setProperty('--u', `${this.scale}px`);
    this.applySubtitleSize();
    this.liftPx = -1; // re-apply the lift in the new pixel size
    this.applyLift();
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
    st.setProperty('--ambu', `${Math.max(1, px - 1)}px`);
  }

  /** Spoken line. Hidden only if the player turned subtitles off. Returns a remover. */
  showSubtitle(speaker: string | null, text: string, seconds: number): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const el = document.createElement('div');
    el.className = 'sub';
    const name = speaker && this.subCfg.showSpeakerNames ? `<span class="speaker">${escapeHtml(speaker)}</span>` : '';
    el.innerHTML = name + `<span class="line">${formatLine(text)}</span>`;
    return this.pushSub('line', text, el, seconds);
  }

  /**
   * Lift the whole caption/subtitle stack upward by a fraction of the view
   * height (0..0.15), so a suited figure's chest screen close to the player
   * is never covered. Scenes set it while they need it (0 restores); the
   * stack glides there in ~0.3 s of game time, in whole pixels.
   */
  captionLift = 0;
  setCaptionLift(v: number): void {
    this.captionLift = Math.min(0.15, Math.max(0, v || 0));
  }

  /** Lift actually applied right now (fraction of the view height). */
  get captionLiftNow(): number {
    return this.liftNow;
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
    const el = document.createElement('div');
    el.className = kind === 'line' ? 'sub caption' : `sub caption sfx ${kind}`;
    el.textContent = text;
    return this.pushSub(kind, text, el, seconds);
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
    if (!entry || !added) return () => {};
    this.layers.subtitles.appendChild(el);
    const e: SubEntry<HTMLElement> = entry;
    return () => this.subs.remove(e);
  }

  clearSubtitles(): void {
    this.subs.clear();
    this.layers.subtitles.replaceChildren();
  }

  /**
   * Advance HUD timers by game time. Game calls this every frame except while
   * paused (menu up, tab hidden), so subtitles, the objective line and the
   * call timer freeze with the game instead of running out behind the menu.
   */
  update(dt: number): void {
    this.subs.update(dt);
    if (this.liftNow !== this.captionLift) {
      // ease toward the target: ~95 % of the way in LIFT_TIME
      const k = Math.min(1, (dt * 3) / LIFT_TIME);
      this.liftNow += (this.captionLift - this.liftNow) * k;
      if (Math.abs(this.captionLift - this.liftNow) < 0.002) this.liftNow = this.captionLift;
      this.applyLift();
    }
    if (this.objLeft >= 0) {
      this.objLeft -= dt;
      if (this.objLeft < 0) this.objEl.classList.remove('show');
    }
    if (this.phoneSecs >= 0) {
      this.phoneSecs += dt;
      const whole = Math.floor(this.phoneSecs);
      if (whole !== this.phoneShown) {
        this.phoneShown = whole;
        this.phoneTime.textContent = formatClock(whole);
      }
    }
  }

  /** Interaction prompt under the crosshair area: "[E] Examine". */
  setPrompt(text: string | null, key = 'E'): void {
    if (!text) {
      this.promptEl.hidden = true;
      return;
    }
    this.promptKey.textContent = key;
    this.promptText.textContent = text;
    this.promptEl.hidden = false;
  }

  /** "CLICK TO LOOK AROUND" while the mouse is not captured during play. */
  setLockHint(on: boolean): void {
    this.lockHint.hidden = !on;
  }

  showObjective(text: string, seconds: number): void {
    this.objText.textContent = text;
    // restart the flicker-in even if it is already showing
    this.objEl.classList.remove('show');
    void this.objEl.offsetWidth;
    this.objEl.classList.add('show');
    this.objLeft = seconds;
  }

  /**
   * Phone call panel. `status` e.g. "INCOMING", "CONNECTED". While connected
   * the call timer counts up in game time from `startedAt` (performance.now
   * ms, default now); any other status blinks in its place.
   */
  showPhone(caller: string, status = 'CONNECTED', startedAt = performance.now()): void {
    (this.phoneEl.querySelector('.ph-name') as HTMLElement).textContent = caller;
    const connected = status === 'CONNECTED';
    this.phoneStatus.textContent = connected ? '\u25CF' : status;
    this.phoneEl.setAttribute('aria-label', `${caller}, ${status.toLowerCase()}`);
    this.phoneEl.classList.toggle('connected', connected);
    this.phoneEl.classList.toggle('ringing', status === 'INCOMING');
    this.phoneSecs = Math.max(0, (performance.now() - startedAt) / 1000);
    this.phoneShown = -1;
    this.update(0);
    this.phoneEl.classList.add('show');
    this.root.classList.add('phone-on');
  }

  hidePhone(): void {
    this.phoneSecs = -1;
    this.phoneEl.classList.remove('show', 'ringing', 'connected');
    this.root.classList.remove('phone-on');
  }

  /** Move the subtitle band up by the current lift, in whole CSS pixels (only when that changes). */
  private applyLift(): void {
    const px = Math.round(this.liftNow * this.viewH);
    if (px === this.liftPx) return;
    this.liftPx = px;
    this.layers.subtitles.style.transform = px ? `translateY(${-px}px)` : '';
  }
}
