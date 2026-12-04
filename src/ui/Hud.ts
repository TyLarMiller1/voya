import './hud.css';
import type { Settings } from '../core/Settings';

type LayerName = 'subtitles' | 'prompt' | 'objective' | 'phone' | 'fade' | 'menu' | 'debug';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Script emphasis: *word* -> <em>word</em>. */
export function formatLine(text: string): string {
  return escapeHtml(text).replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/**
 * DOM overlay sized to the 4:3 view. Layers: subtitles, prompt, objective,
 * phone, fade, menu, debug.
 */
export class Hud {
  private layers = {} as Record<LayerName, HTMLElement>;
  private promptEl: HTMLElement;
  private objEl: HTMLElement;
  private objTimer = 0;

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
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'p';
    this.promptEl.style.display = 'none';
    this.layers.prompt.appendChild(this.promptEl);
    this.objEl = document.createElement('div');
    this.objEl.className = 'o';
    this.layers.objective.appendChild(this.objEl);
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
    el.innerHTML = (speaker ? `<span class="speaker">${escapeHtml(speaker)}:</span>` : '') + formatLine(text);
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

  setPrompt(text: string | null): void {
    if (!text) {
      this.promptEl.style.display = 'none';
      return;
    }
    this.promptEl.textContent = text;
    this.promptEl.style.display = '';
  }

  showObjective(text: string, seconds: number): void {
    this.objEl.textContent = text;
    this.objEl.classList.add('show');
    clearTimeout(this.objTimer);
    this.objTimer = window.setTimeout(() => this.objEl.classList.remove('show'), seconds * 1000);
  }

  setFade(opacity: number, color = '#000'): void {
    const f = this.layers.fade;
    f.style.background = color;
    f.style.opacity = String(opacity);
  }
}
