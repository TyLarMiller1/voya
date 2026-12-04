import './hud.css';
import type { Settings } from '../core/Settings';
import type { SubtitleConfig } from '../data/schema';
import { loadPixelFont } from './pixelFont';

/** Sound-effect captions on screen at once (one while a dialogue line is up). */
export const MAX_SFX_CAPTIONS = 2;
const MAX_SFX_WITH_LINE = 1;
/** Dialogue lines on screen at once. */
const MAX_LINES = 2;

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
 * Every size in hud.css is a multiple of --u, one 320x240 game pixel in CSS
 * pixels, and text uses the built-in 5x7 "DL Pixel" font at one font pixel
 * per game pixel, so the UI sits on the same chunky grid as the 3D image at
 * any window size.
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
  /**
   * Subtitles and captions on screen with their remaining game seconds.
   * `sfx` marks a sound-effect caption (AudioSystem); dialogue lines,
   * including dialogue "sound" lines, have priority over them.
   */
  private subs: { el: HTMLElement; left: number; sfx: boolean }[] = [];
  /** subtitles.json; set by setSubtitleConfig (defaults until then, e.g. in tests). */
  private subCfg: Pick<SubtitleConfig, 'maxCharsPerLine' | 'showSpeakerNames' | 'sizes'> = {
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
    this.lockHint.textContent = 'CLICK TO LOOK AROUND';
    this.layers.prompt.appendChild(this.lockHint);

    // Objective: label + text, top-left
    this.objEl = document.createElement('div');
    this.objEl.className = 'o';
    this.objEl.innerHTML = '<div class="ol">OBJECTIVE</div>';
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

    this.setSubtitleConfig(this.subCfg);
  }

  layer(name: LayerName): HTMLElement {
    return this.layers[name];
  }

  /** Match the canvas rect; --u is one low-res (320x240) pixel in CSS pixels. */
  fit(rect: { x: number; y: number; w: number; h: number }): void {
    Object.assign(this.root.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    this.root.style.setProperty('--u', `${rect.w / 320}px`);
  }

  /**
   * Subtitle look from subtitles.json: the size scale for each setting, whether
   * speaker names show, and the line width (maxCharsPerLine characters of the
   * pixel font at the current size). Game calls it once with the data.
   */
  setSubtitleConfig(cfg: Pick<SubtitleConfig, 'maxCharsPerLine' | 'showSpeakerNames' | 'sizes'>): void {
    this.subCfg = cfg;
    this.layers.subtitles.style.setProperty('--subchars', String(cfg.maxCharsPerLine));
    this.applySubtitleSize(cfg.sizes);
  }

  /** Apply the subtitleSize setting (sizes from subtitles.json; defaults to the configured ones). */
  applySubtitleSize(sizes: Record<'s' | 'm' | 'l', number> = this.subCfg.sizes): void {
    this.subCfg = { ...this.subCfg, sizes };
    this.layers.subtitles.style.setProperty('--subscale', String(sizes[this.settings.get('subtitleSize')] ?? 1));
  }

  /** Spoken line. Hidden only if the player turned subtitles off. Returns a remover. */
  showSubtitle(speaker: string | null, text: string, seconds: number): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const el = document.createElement('div');
    el.className = 'sub';
    const name = speaker && this.subCfg.showSpeakerNames ? `<span class="speaker">${escapeHtml(speaker)}</span>` : '';
    el.innerHTML = name + `<span class="line">${formatLine(text)}</span>`;
    return this.pushSub(el, seconds, false);
  }

  /**
   * Important non-voice sound, e.g. "[Curfew sirens]". Sound-effect captions
   * (the default, from AudioSystem) are capped at MAX_SFX_CAPTIONS and sit
   * above the dialogue line; `dialogue` = true is a scripted "sound" line
   * from dialogue.json, which ranks with spoken lines.
   */
  /**
   * Lift the caption/subtitle stack upward by a fraction of the view height
   * (0..0.15), e.g. so a suited figure's chest screen close to the player is
   * never covered. Scenes set it every frame they need it; 0 restores.
   */
  captionLift = 0;
  setCaptionLift(v: number): void {
    this.captionLift = Math.min(0.15, Math.max(0, v));
  }

  showCaption(text: string, seconds: number, dialogue = false): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const el = document.createElement('div');
    el.className = dialogue ? 'sub caption' : 'sub caption sfx';
    el.textContent = text;
    return this.pushSub(el, seconds, !dialogue);
  }

  /** How many dialogue lines and sound captions are on screen (for tests and tools). */
  get subtitleCount(): { lines: number; sfx: number } {
    let sfx = 0;
    for (const s of this.subs) if (s.sfx) sfx++;
    return { lines: this.subs.length - sfx, sfx };
  }

  private pushSub(el: HTMLElement, seconds: number, sfx: boolean): () => void {
    const layer = this.layers.subtitles;
    layer.appendChild(el);
    const entry = { el, left: seconds, sfx };
    this.subs.push(entry);
    // Keep the bottom band short: at most two dialogue lines and two sound
    // captions (one while a line is up), dropping the oldest of a kind first.
    const dropOldest = (pred: (s: { sfx: boolean }) => boolean) => {
      const i = this.subs.findIndex(pred);
      if (i >= 0) this.subs.splice(i, 1)[0].el.remove();
    };
    const count = () => this.subtitleCount;
    while (count().lines > MAX_LINES) dropOldest((s) => !s.sfx);
    while (count().sfx > (count().lines ? MAX_SFX_WITH_LINE : MAX_SFX_CAPTIONS)) dropOldest((s) => s.sfx);
    return () => {
      const i = this.subs.indexOf(entry);
      if (i >= 0) this.subs.splice(i, 1);
      el.remove();
    };
  }

  clearSubtitles(): void {
    this.subs.length = 0;
    this.layers.subtitles.replaceChildren();
  }

  /**
   * Advance HUD timers by game time. Game calls this every frame except while
   * paused (menu up, tab hidden), so subtitles, the objective line and the
   * call timer freeze with the game instead of running out behind the menu.
   */
  update(dt: number): void {
    for (let i = this.subs.length - 1; i >= 0; i--) {
      const s = this.subs[i];
      s.left -= dt;
      if (s.left <= 0) {
        s.el.remove();
        this.subs.splice(i, 1);
      }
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

  setFade(opacity: number, color = '#000'): void {
    const f = this.layers.fade;
    f.style.background = color;
    f.style.opacity = String(opacity);
  }
}
