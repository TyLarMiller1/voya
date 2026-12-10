import * as THREE from 'three';

/**
 * The one look of every phone screen from 1.1 on (2017: Leah's and Peter's phones are smartphones,
 * a slim glass slab with a lit touchscreen; the prologue's 1999 has none). A portrait canvas the
 * size of the glass (62 x 126 mm on the rig's `phone_screen` and on SM_Apt_Phone's `emit_screen`),
 * a dark wallpaper, white type, a status bar, round call buttons. The three drawers share it:
 * shop/phoneScreen.ts (1.2's text), apartmentNight/callScreen.ts (the calls in her hand) and
 * apartmentNight/tablePhone.ts (the phone lying on a table, 1.5/1.6, and Peter's in 2.6).
 * Pages are redrawn only when they change; nothing here runs per frame.
 * Unreal: one UMG widget (WBP_Phone) on the phone's screen slot, these pages its switcher states.
 */
export const SMART_W = 128;
export const SMART_H = 260;

export const SMART = {
  off: '#050607',
  top: '#131a24',
  bottom: '#080b10',
  ink: '#eef1f4',
  soft: '#8d98a6',
  rule: '#2a3340',
  bubble: '#2b3340',
  answer: '#35c46a',
  decline: '#e0483e',
  accent: '#6fb4ff',
} as const;

const FACE = 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** A canvas texture set up as a phone's screen (glTF UVs: v = 0 at the image's top). */
export function smartTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** A canvas of the screen's size and its 2D context. */
export function smartCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = SMART_W;
  c.height = SMART_H;
  return [c, c.getContext('2d', { alpha: false }) as CanvasRenderingContext2D];
}

/** The glass switched off. */
export function smartOff(g: CanvasRenderingContext2D): void {
  g.fillStyle = SMART.off;
  g.fillRect(0, 0, SMART_W, SMART_H);
}

/** The lit wallpaper (a dark blue-grey falling to black) and the status bar: signal (of 4), the battery. */
export function smartGround(g: CanvasRenderingContext2D, signal = 4): void {
  const grad = g.createLinearGradient(0, 0, 0, SMART_H);
  grad.addColorStop(0, SMART.top);
  grad.addColorStop(1, SMART.bottom);
  g.fillStyle = grad;
  g.fillRect(0, 0, SMART_W, SMART_H);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i < signal ? SMART.ink : SMART.rule;
    g.fillRect(7 + i * 4, 11 - i * 2, 3, 2 + i * 2);
  }
  g.fillStyle = SMART.ink;
  g.fillRect(SMART_W - 22, 6, 14, 7);
  g.fillRect(SMART_W - 8, 8, 2, 3);
  g.fillStyle = SMART.top;
  g.fillRect(SMART_W - 21, 7, 12, 5);
  g.fillStyle = SMART.ink;
  g.fillRect(SMART_W - 20, 8, 7, 3);
}

/** Text in the phone's face, `px` high; `align` about `x`. */
export function smartText(g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, color: string = SMART.ink, align: CanvasTextAlign = 'center', weight = 500): void {
  g.font = `${weight} ${px}px ${FACE}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(s, x, y);
}

/** `text` wrapped to lines no wider than `width` at `px` (a word longer than a line stays whole). */
export function smartWrap(g: CanvasRenderingContext2D, text: string, width: number, px: number, weight = 500): string[] {
  g.font = `${weight} ${px}px ${FACE}`;
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < words.length; i++) {
    const next = cur ? cur + ' ' + words[i] : words[i];
    if (cur && g.measureText(next).width > width) {
      out.push(cur);
      cur = words[i];
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}

/** A filled disc (a call button, a contact's picture). */
export function smartDisc(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

/** A rounded plate (a notification, a message bubble). */
export function smartPlate(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
  g.fill();
}

/** A handset drawn in `color` inside a call button at (x, y); `down` turns it over (the end-call button). */
export function smartHandset(g: CanvasRenderingContext2D, x: number, y: number, color: string, down = false): void {
  g.strokeStyle = color;
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.beginPath();
  if (down) g.arc(x, y + 6, 8, Math.PI * 1.2, Math.PI * 1.8);
  else g.arc(x - 3, y - 3, 8, Math.PI * 0.05, Math.PI * 0.45);
  g.stroke();
}

/** A contact's head and shoulders in a disc (no photo). */
export function smartContact(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  smartDisc(g, x, y, r, SMART.rule);
  smartDisc(g, x, y - r * 0.22, r * 0.34, SMART.soft);
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.clip();
  smartDisc(g, x, y + r * 0.95, r * 0.62, SMART.soft);
  g.restore();
}

/** The call's name with the contact's picture over it. */
export function smartCaller(g: CanvasRenderingContext2D, name: string, y = 62): void {
  smartContact(g, SMART_W / 2, y, 24);
  smartText(g, name, SMART_W / 2, y + 44, name.length > 9 ? 17 : 22, SMART.ink, 'center', 600);
}

/** mm:ss. */
export function smartClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60) % 100;
  const ss = s % 60;
  return `${mm < 10 ? '0' : ''}${mm}:${ss < 10 ? '0' : ''}${ss}`;
}

/** The screen quad's UV rectangle mapped onto the whole canvas. */
export function smartFit(texture: THREE.Texture, mesh: THREE.Mesh): void {
  const uv = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv || uv.count === 0) return;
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
  texture.repeat.set(ru, rv);
  texture.offset.set(-u0 * ru, -v0 * rv);
}
