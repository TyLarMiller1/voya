import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { drawLcdText, lcdTextWidth, LCD_CELL, LCD_GLYPHS } from '../shared/lcdGlyphs';

/**
 * Leah's phone's LCD through the long night (1.7) and the morning call (1.8): the call pages of the
 * same late-90s mono screen 1.2 reads Peter's text on (one canvas pixel per LCD dot, nearest-filtered,
 * backlit), put on the first-person rig's `phone_screen` while the phone is in her hand.
 *
 * Pages (`show(page, name)`), each drawn once when it changes, never per frame:
 *  - 'calling'   the number going out: the name, a handset, CALLING and three dots that step (2 Hz)
 *  - 'incoming'  a call coming in: the name over a bell that rocks (2 Hz), INCOMING
 *  - 'connected' the name over the call clock (MM:SS, one redraw a second)
 *  - 'noAnswer'  the name, NO ANSWER (the ring-back ran out)
 *  - 'idle'      the time of night in double-size digits (`setClock`), the date line under it
 * The words come from ui.json (`hud.phone*`), the names from dialogue.json speakers.
 * Unreal: a canvas render target on the phone's screen slot (or a UMG widget component), the
 * pages as widget switcher states.
 */

export const CALL_LCD_W = 48;
export const CALL_LCD_H = 42;

const GROUND = '#9fb47a';
const GROUND_EDGE = '#869c64';
const INK = '#1a2412';
const INK_SOFT = '#4a5c36';

export type CallPage = 'calling' | 'incoming' | 'connected' | 'noAnswer' | 'idle';

export interface CallWords {
  calling: string;
  incoming: string;
  noAnswer: string;
}

export class CallScreen {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshLambertMaterial;
  private readonly g: CanvasRenderingContext2D;
  private mesh: THREE.Mesh | null = null;
  private prev: THREE.Material | THREE.Material[] | null = null;
  private page: CallPage = 'idle';
  private name = '';
  /** The page's clock: seconds shown (connected), the animation step (calling, incoming). */
  private t = 0;
  private drawnKey = -1;
  private clockMin = 0;

  constructor(private readonly words: CallWords) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CALL_LCD_W;
    this.canvas.height = CALL_LCD_H;
    this.g = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    const t = new THREE.CanvasTexture(this.canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    // the rig's UVs are glTF's (v = 0 at the image's top), like the canvas's rows
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    this.texture = t;
    const m = createPS1Material({ map: t, color: '#d8e0c8', emissive: '#7e8c66' }) as THREE.MeshLambertMaterial;
    m.emissiveMap = t;
    this.material = m;
    this.redraw();
  }

  /** Put the screen on `mesh` (the rig's `phone_screen`), mapping its UV rectangle onto the canvas. */
  attach(mesh: THREE.Mesh | null): void {
    this.detach();
    if (!mesh) return;
    const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (uv && uv.count > 0) {
      let u0 = Infinity;
      let u1 = -Infinity;
      let v0 = Infinity;
      let v1 = -Infinity;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        if (u < u0) u0 = u;
        if (u > u1) u1 = u;
        if (v < v0) v0 = v;
        if (v > v1) v1 = v;
      }
      const ru = u1 - u0 > 1e-6 ? 1 / (u1 - u0) : 1;
      const rv = v1 - v0 > 1e-6 ? 1 / (v1 - v0) : 1;
      this.texture.repeat.set(ru, rv);
      this.texture.offset.set(-u0 * ru, -v0 * rv);
    }
    this.prev = mesh.material;
    mesh.material = this.material;
    this.mesh = mesh;
  }

  /** Give the rig its own screen material back. */
  detach(): void {
    if (this.mesh && this.prev) this.mesh.material = this.prev;
    this.mesh = null;
    this.prev = null;
  }

  /** The time of night on the idle page (minutes after midnight). */
  setClock(minutes: number): void {
    const m = Math.floor(minutes);
    if (m === this.clockMin) return;
    this.clockMin = m;
    if (this.page === 'idle') this.redraw();
  }

  /** Show a page for `name` (a call's other end; ignored on 'idle'). The page's clock starts at 0. */
  show(page: CallPage, name = ''): void {
    this.page = page;
    this.name = name.toUpperCase().slice(0, 11);
    this.t = 0;
    this.redraw();
  }

  get current(): CallPage {
    return this.page;
  }

  /** Per frame while shown: steps the dots / the bell (2 Hz) and the call clock (1 Hz); redraws only on a change. */
  update(dt: number): void {
    this.t += dt;
    const key = this.page === 'connected' ? Math.floor(this.t) : this.page === 'calling' || this.page === 'incoming' ? Math.floor(this.t * 2) : 0;
    if (key !== this.drawnKey) this.redraw();
  }

  private redraw(): void {
    const g = this.g;
    const W = CALL_LCD_W;
    const H = CALL_LCD_H;
    g.fillStyle = GROUND;
    g.fillRect(0, 0, W, H);
    // the backlight falls off a little at the glass's edge
    g.fillStyle = GROUND_EDGE;
    g.fillRect(0, 0, W, 1);
    g.fillRect(0, H - 1, W, 1);
    g.fillRect(0, 0, 1, H);
    g.fillRect(W - 1, 0, 1, H);
    this.statusBar();
    const centre = (s: string, y: number, c = INK): void => drawLcdText(g, s, Math.round((W - lcdTextWidth(s)) / 2), y, c);
    switch (this.page) {
      case 'calling': {
        const step = Math.floor(this.t * 2);
        this.drawnKey = step;
        centre(this.name, 11);
        this.handset(19, 19);
        const word = this.words.calling.toUpperCase();
        const dots = step % 4;
        const x = Math.round((W - lcdTextWidth(word) - 3 * LCD_CELL) / 2);
        drawLcdText(g, word, x, 31, INK);
        for (let i = 0; i < dots; i++) g.fillRect(x + lcdTextWidth(word) + 2 + i * 3, 35, 1, 1);
        break;
      }
      case 'incoming': {
        const step = Math.floor(this.t * 2);
        this.drawnKey = step;
        centre(this.name, 11);
        this.bell(20, 18, step % 2 === 0 ? -1 : 1);
        centre(this.words.incoming.toUpperCase(), 31);
        break;
      }
      case 'connected': {
        const s = Math.floor(this.t);
        this.drawnKey = s;
        centre(this.name, 11);
        const mm = Math.floor(s / 60);
        const ss = s % 60;
        centre(`${mm < 10 ? '0' : ''}${mm}:${ss < 10 ? '0' : ''}${ss}`, 22);
        break;
      }
      case 'noAnswer': {
        this.drawnKey = 0;
        centre(this.name, 11);
        g.fillStyle = INK_SOFT;
        g.fillRect(4, 19, W - 8, 1);
        const words = this.words.noAnswer.toUpperCase().split(' ');
        for (let i = 0; i < words.length && i < 2; i++) centre(words[i], 23 + i * 7);
        break;
      }
      case 'idle': {
        this.drawnKey = 0;
        const h = Math.floor(this.clockMin / 60) % 24;
        const m = this.clockMin % 60;
        this.big(`${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`, 12);
        break;
      }
    }
    this.texture.needsUpdate = true;
  }

  /** The status bar: signal bars (left; one bar at night in her flat), the battery (right). */
  private statusBar(): void {
    const g = this.g;
    g.fillStyle = INK;
    for (let i = 0; i < 4; i++) g.fillRect(2 + i * 2, 6 - i, 1, 1 + i);
    g.fillStyle = INK_SOFT;
    // the upper bars ghosted: a weak signal (the dead spot she tells herself he is in)
    for (let i = 2; i < 4; i++) g.fillRect(2 + i * 2, 6 - i, 1, 1 + i);
    g.fillStyle = INK;
    g.fillRect(CALL_LCD_W - 9, 2, 6, 4);
    g.fillRect(CALL_LCD_W - 3, 3, 1, 2);
    g.fillStyle = GROUND;
    g.fillRect(CALL_LCD_W - 8, 3, 3, 2);
  }

  /** A handset glyph (10 x 6 dots). */
  private handset(x: number, y: number): void {
    const g = this.g;
    g.fillStyle = INK;
    g.fillRect(x + 1, y, 8, 2);
    g.fillRect(x, y + 1, 3, 4);
    g.fillRect(x + 7, y + 1, 3, 4);
  }

  /** A bell glyph (8 x 8 dots), rocked a dot to one side. */
  private bell(x: number, y: number, tilt: number): void {
    const g = this.g;
    g.fillStyle = INK;
    g.fillRect(x + 3 + tilt, y, 2, 1);
    g.fillRect(x + 2 + tilt, y + 1, 4, 1);
    g.fillRect(x + 1 + (tilt > 0 ? 1 : 0), y + 2, 6, 3);
    g.fillRect(x, y + 5, 8, 1);
    g.fillRect(x + 3, y + 6, 2, 1);
  }

  /** Double-size text (each dot 2 x 2), centred. */
  private big(s: string, y: number): void {
    const g = this.g;
    const w = lcdTextWidth(s) * 2;
    const x0 = Math.round((CALL_LCD_W - w) / 2);
    g.fillStyle = INK;
    for (let i = 0; i < s.length; i++) drawBigGlyph(g, s[i], x0 + i * LCD_CELL * 2, y);
  }

  dispose(): void {
    this.detach();
    this.texture.dispose();
    this.material.dispose();
  }
}

/** One glyph at double size (each LCD dot 2 x 2 canvas pixels). */
function drawBigGlyph(g: CanvasRenderingContext2D, ch: string, x: number, y: number): void {
  const rows = LCD_GLYPHS[ch] ?? LCD_GLYPHS['?'];
  for (let r = 0; r < 5; r++) {
    const bits = rows[r];
    for (let c = 0; c < 3; c++) if (bits & (4 >> c)) g.fillRect(x + c * 2, y + r * 2, 2, 2);
  }
}
