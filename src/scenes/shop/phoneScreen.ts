import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { SMART, SMART_H, SMART_W, smartCanvas, smartContact, smartFit, smartGround, smartPlate, smartText, smartTexture, smartWrap } from '../shared/smartScreen';

/** The screen in canvas pixels (the glass is 62 x 126 mm: shared/smartScreen.ts). */
export const PHONE_LCD_W = SMART_W;
export const PHONE_LCD_H = SMART_H;

/**
 * Leah's phone's screen in 1.2 (the one text message of the demo, made diegetic): a
 * CanvasTexture on the first-person rig's `phone_screen` (ViewArms.part), a 2017 smartphone's
 * touchscreen (shared/smartScreen.ts: the look every phone of the demo shares), lit (its own
 * emissive material). Two pages: `notify(from)` (the lock screen's notification: the buzz) and
 * `open(from, text)` (the message thread, his words in a bubble, as written). Redrawn only when
 * the page changes; nothing per frame. `attach()` puts its material on the screen (the UVs of the
 * screen quad span the atlas's screen region: the texture's offset/repeat map that region onto the
 * canvas), `detach()` puts the rig's own back.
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
    [this.canvas, this.g] = smartCanvas();
    this.texture = smartTexture(this.canvas);
    const m = createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true }) as THREE.MeshLambertMaterial;
    m.emissiveMap = this.texture;
    this.material = m;
    this.clear();
  }

  /** Put the screen on `mesh` (the rig's `phone_screen`), mapping its UV rectangle onto the canvas. */
  attach(mesh: THREE.Mesh | null): void {
    this.detach();
    if (!mesh) return;
    smartFit(this.texture, mesh);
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

  /** A lit, empty screen. */
  clear(): void {
    smartGround(this.g);
    this.texture.needsUpdate = true;
  }

  /** The buzz: the lock screen with one notification, the sender and "1 new". */
  notify(from: string, newLabel: string): void {
    const g = this.g;
    smartGround(g);
    smartPlate(g, 8, 92, SMART_W - 16, 50, 9, SMART.bubble);
    this.envelope(18, 108);
    smartText(g, from, 44, 109, 15, SMART.ink, 'left', 600);
    smartText(g, newLabel, 44, 127, 11, SMART.soft, 'left');
    this.texture.needsUpdate = true;
  }

  /** The message open: the sender over a rule, the words in a bubble under it. */
  open(from: string, message: string): void {
    const g = this.g;
    smartGround(g);
    smartContact(g, 20, 34, 9);
    smartText(g, from, 35, 35, 15, SMART.ink, 'left', 600);
    g.fillStyle = SMART.rule;
    g.fillRect(0, 50, SMART_W, 1);
    const px = 13;
    const lines = smartWrap(g, message, SMART_W - 38, px);
    const n = Math.min(lines.length, 11);
    let wide = 0;
    for (let i = 0; i < n; i++) wide = Math.max(wide, g.measureText(lines[i]).width);
    smartPlate(g, 8, 62, Math.ceil(wide) + 18, n * (px + 4) + 14, 10, SMART.bubble);
    for (let i = 0; i < n; i++) smartText(g, lines[i], 17, 62 + 7 + (px + 4) * (i + 0.5), px, SMART.ink, 'left');
    this.texture.needsUpdate = true;
  }

  private envelope(x: number, y: number): void {
    const g = this.g;
    smartPlate(g, x, y - 8, 20, 15, 2, SMART.accent);
    g.strokeStyle = SMART.bubble;
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(x + 1, y - 7);
    g.lineTo(x + 10, y + 1);
    g.lineTo(x + 19, y - 7);
    g.stroke();
  }

  dispose(): void {
    this.detach();
    this.texture.dispose();
    this.material.dispose();
  }
}
