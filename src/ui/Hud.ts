import './hud.css';
import type { Settings } from '../core/Settings';
import { loadPixelFont } from './pixelFont';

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
function noiseTile(size: number, mode: 'grain' | 'static'): string {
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
  private objEl: HTMLElement;
  private objText: HTMLElement;
  private objTimer = 0;
  private phoneEl: HTMLElement;
  private phoneTimer = 0;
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

    // Objective: label + text, top-left
    this.objEl = document.createElement('div');
    this.objEl.className = 'o';
    this.objEl.innerHTML = '<div class="ol">OBJECTIVE</div>';
    this.objText = document.createElement('div');
    this.objText.className = 'ot';
    this.objEl.appendChild(this.objText);
    this.layers.objective.appendChild(this.objEl);

    // Phone (Phase 2 drives it): caller name + call timer, bottom-right
    this.phoneEl = document.createElement('div');
    this.phoneEl.className = 'ph';
    this.phoneEl.innerHTML =
      '<div class="ph-top"><span class="ph-sig"><i></i><i></i><i></i><i></i></span><span class="ph-bat"></span></div>' +
      '<div class="ph-name"></div><div class="ph-status"></div><div class="ph-time">00:00</div>';
    this.layers.phone.appendChild(this.phoneEl);

    this.applySubtitleSize();
  }

  layer(name: LayerName): HTMLElement {
    return this.layers[name];
  }

  /** Match the canvas rect; --u is one low-res (320x240) pixel in CSS pixels. */
  fit(rect: { x: number; y: number; w: number; h: number }): void {
    Object.assign(this.root.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
    this.root.style.setProperty('--u', `${rect.w / 320}px`);
  }

  applySubtitleSize(sizes: Record<'s' | 'm' | 'l', number> = { s: 0.8, m: 1, l: 1.3 }): void {
    this.layers.subtitles.style.setProperty('--subscale', String(sizes[this.settings.get('subtitleSize')]));
  }

  /** Spoken line. Hidden only if the player turned subtitles off. Returns a remover. */
  showSubtitle(speaker: string | null, text: string, seconds: number): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const el = document.createElement('div');
    el.className = 'sub';
    el.innerHTML = (speaker ? `<span class="speaker">${escapeHtml(speaker)}</span>` : '') + `<span class="line">${formatLine(text)}</span>`;
    return this.pushSub(el, seconds);
  }

  /** Important non-voice sound, e.g. "[Curfew sirens]". */
  showCaption(text: string, seconds: number): () => void {
    if (!this.settings.get('subtitles')) return () => {};
    const el = document.createElement('div');
    el.className = 'sub caption';
    el.textContent = text;
    return this.pushSub(el, seconds);
  }

  private pushSub(el: HTMLElement, seconds: number): () => void {
    const layer = this.layers.subtitles;
    layer.appendChild(el);
    while (layer.children.length > 3) layer.firstElementChild!.remove();
    const id = window.setTimeout(() => el.remove(), seconds * 1000);
    return () => {
      clearTimeout(id);
      el.remove();
    };
  }

  clearSubtitles(): void {
    this.layers.subtitles.replaceChildren();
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

  showObjective(text: string, seconds: number): void {
    this.objText.textContent = text;
    // restart the flicker-in even if it is already showing
    this.objEl.classList.remove('show');
    void this.objEl.offsetWidth;
    this.objEl.classList.add('show');
    clearTimeout(this.objTimer);
    this.objTimer = window.setTimeout(() => this.objEl.classList.remove('show'), seconds * 1000);
  }

  /**
   * Phone call panel (Phase 2 dialogue drives it). `status` e.g. "INCOMING",
   * "CONNECTED". The timer counts up from `startedAt` (performance.now ms).
   */
  showPhone(caller: string, status = 'CONNECTED', startedAt = performance.now()): void {
    const q = (c: string) => this.phoneEl.querySelector(c) as HTMLElement;
    q('.ph-name').textContent = caller;
    q('.ph-status').textContent = status;
    const time = q('.ph-time');
    const tick = () => (time.textContent = formatClock((performance.now() - startedAt) / 1000));
    tick();
    clearInterval(this.phoneTimer);
    this.phoneTimer = window.setInterval(tick, 250);
    this.phoneEl.classList.toggle('ringing', status === 'INCOMING');
    this.phoneEl.classList.add('show');
    this.root.classList.add('phone-on');
  }

  hidePhone(): void {
    clearInterval(this.phoneTimer);
    this.phoneEl.classList.remove('show', 'ringing');
    this.root.classList.remove('phone-on');
  }

  setFade(opacity: number, color = '#000'): void {
    const f = this.layers.fade;
    f.style.background = color;
    f.style.opacity = String(opacity);
  }
}
