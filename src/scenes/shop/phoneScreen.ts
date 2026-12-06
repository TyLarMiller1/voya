import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';

/** The LCD in texels (the screen glass is 33 x 29 mm: about 48 x 42 pixels of the 320x240 frame in 1.2's text shot, so one texel each). */
export const PHONE_LCD_W = 48;
export const PHONE_LCD_H = 42;

// a backlit late-90s mono LCD: yellow-green ground, near-black pixels, a dimmer ghost of the segments
const GROUND = '#9fb47a';
const GROUND_EDGE = '#869c64';
const INK = '#1a2412';
const INK_SOFT = '#4a5c36';

/**
 * 3x5 pixel glyphs (rows top to bottom, 3 bits each, the high bit on the left): capitals, digits and
 * the message's punctuation. The LCD sets the text in capitals, as phones of the time did (the
 * words are the script's, unchanged: the HUD panel shows them as written).
 */
const GLYPHS: Record<string, number[]> = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7],
  F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2],
  K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2],
  Z: [7, 1, 2, 4, 7],
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [6, 1, 2, 4, 7], '3': [6, 1, 2, 1, 6], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 6, 1, 6], '6': [3, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 6],
  "'": [2, 2, 0, 0, 0], ',': [0, 0, 0, 2, 4], '.': [0, 0, 0, 0, 2], '!': [2, 2, 2, 0, 2], '?': [6, 1, 2, 0, 2],
  ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0], ' ': [0, 0, 0, 0, 0],
};
const CELL = 4; // glyph advance (3 + 1)
const LINE = 6; // line advance (5 + 1)

/** Words wrapped into lines of at most `cols` characters (a word longer than a line is cut). */
export function wrapLcd(text: string, cols: number): string[] {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i].slice(0, cols);
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= cols) cur += ' ' + w;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Leah's phone's screen in 1.2 (the one text message of the demo, made diegetic: ART r4 #5): a
 * CanvasTexture drawn with a 3x5 pixel font on the first-person rig's `phone_screen` (ViewArms.part),
 * nearest-filtered so it reads as LCD pixels through the 320x240 frame, backlit (its own emissive
 * material). Two pages: `notify(from)` (the envelope and the sender: the buzz) and `open(from,
 * text)` (the message). Redrawn only when the page changes; nothing per frame. `attach()` puts its
 * material on the screen (the UVs of the screen quad span the atlas's LCD region: the texture's
 * offset/repeat map that region onto the canvas), `detach()` puts the rig's own back.
 * Unreal: a canvas render target (or a UMG widget component) on the phone's screen material slot.
 */
export class PhoneScreen {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.Material;
  private readonly g: CanvasRenderingContext2D;
  private mesh: THREE.Mesh | null = null;
  private prev: THREE.Material | THREE.Material[] | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = PHONE_LCD_W;
    this.canvas.height = PHONE_LCD_H;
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
    this.clear();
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

  /** A blank, lit LCD. */
  clear(): void {
    const g = this.g;
    g.fillStyle = GROUND;
    g.fillRect(0, 0, PHONE_LCD_W, PHONE_LCD_H);
    // the backlight falls off a little at the glass's edge
    g.fillStyle = GROUND_EDGE;
    g.fillRect(0, 0, PHONE_LCD_W, 1);
    g.fillRect(0, PHONE_LCD_H - 1, PHONE_LCD_W, 1);
    g.fillRect(0, 0, 1, PHONE_LCD_H);
    g.fillRect(PHONE_LCD_W - 1, 0, 1, PHONE_LCD_H);
    this.texture.needsUpdate = true;
  }

  /** The buzz: the status bar, the envelope and "1 NEW", the sender under it. */
  notify(from: string, newLabel: string): void {
    this.clear();
    this.statusBar();
    this.envelope(18, 12);
    this.text(newLabel.toUpperCase(), Math.round((PHONE_LCD_W - newLabel.length * CELL + 1) / 2), 24, INK);
    const f = from.toUpperCase().slice(0, 11);
    this.text(f, Math.round((PHONE_LCD_W - f.length * CELL + 1) / 2), 32, INK);
    this.texture.needsUpdate = true;
  }

  /** The message open: the sender over a rule, the words wrapped under it. */
  open(from: string, message: string): void {
    this.clear();
    this.envelope(2, 2, true);
    this.text(from.toUpperCase().slice(0, 8), 13, 3, INK);
    const g = this.g;
    g.fillStyle = INK_SOFT;
    g.fillRect(2, 9, PHONE_LCD_W - 4, 1);
    const lines = wrapLcd(message, Math.floor((PHONE_LCD_W - 4 + 1) / CELL));
    const n = Math.min(lines.length, 5);
    for (let i = 0; i < n; i++) this.text(lines[i], 2, 12 + i * LINE, INK);
    this.texture.needsUpdate = true;
  }

  private statusBar(): void {
    const g = this.g;
    // signal bars (left) and the battery (right)
    g.fillStyle = INK;
    for (let i = 0; i < 4; i++) g.fillRect(2 + i * 2, 6 - i, 1, 1 + i);
    g.fillRect(PHONE_LCD_W - 9, 2, 6, 4);
    g.fillRect(PHONE_LCD_W - 3, 3, 1, 2);
    g.fillStyle = GROUND;
    g.fillRect(PHONE_LCD_W - 8, 3, 2, 2);
  }

  private envelope(x: number, y: number, small = false): void {
    const g = this.g;
    const w = small ? 9 : 12;
    const h = small ? 6 : 8;
    g.fillStyle = INK;
    g.fillRect(x, y, w, 1);
    g.fillRect(x, y + h - 1, w, 1);
    g.fillRect(x, y, 1, h);
    g.fillRect(x + w - 1, y, 1, h);
    // the flap: a V from the top corners to the middle
    const half = Math.floor(w / 2);
    for (let i = 1; i < half; i++) {
      const yy = y + Math.min(h - 2, Math.round((i * (h - 2)) / half));
      g.fillRect(x + i, yy, 1, 1);
      g.fillRect(x + w - 1 - i, yy, 1, 1);
    }
  }

  private text(s: string, x: number, y: number, color: string): void {
    const g = this.g;
    g.fillStyle = color;
    for (let i = 0; i < s.length; i++) {
      const rows = GLYPHS[s[i]] ?? GLYPHS['?'];
      const cx = x + i * CELL;
      for (let r = 0; r < 5; r++) {
        const bits = rows[r];
        if (bits & 4) g.fillRect(cx, y + r, 1, 1);
        if (bits & 2) g.fillRect(cx + 1, y + r, 1, 1);
        if (bits & 1) g.fillRect(cx + 2, y + r, 1, 1);
      }
    }
  }

  dispose(): void {
    this.detach();
    this.texture.dispose();
    this.material.dispose();
  }
}
