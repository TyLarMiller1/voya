import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';

/**
 * The time of night, and the one clock in Leah's flat that shows it: the red LED of the old
 * decoder box on the TV cabinet's open shelf (SM_Apt_TVCabinet), a 7-segment "3:14" glowing in the
 * dark under the set. 1.7 is "night until dawn": the clock is how the night is felt to pass.
 *
 *  - `minutes`: minutes after midnight (fractional). The night runs on its own at `rate` night
 *    minutes per game second (slow: a few minutes over a beat), and the scene moves it on in
 *    jumps at the time cuts (`runTo(target, seconds)`: the digits roll forward through every
 *    minute, eased, so a cut reads as time passing, not a number swapped).
 *  - The face is a CanvasTexture (24 x 9 px: four 7-segment digits and the colon), nearest-filtered
 *    so its segments are a few chunky pixels at 320 x 240, redrawn only when the minute changes or
 *    the colon blinks (1 Hz; held lit with REDUCE FLASHING). Unlit segments ghost at a fifth: an LED
 *    behind a smoked window. The quad sits on the box's face at the scene's mark (`at`, facing +X).
 * Unreal: BP_DecoderClock (a material with a digits atlas and a TimeOfNight parameter driven by
 * the level's night clock; the time cuts are Sequencer tracks on that parameter).
 */

const W = 24;
const H = 9;
/** Segments a..g of each digit (a top, b top-right, c bottom-right, d bottom, e bottom-left, f top-left, g middle). */
const SEGS: readonly number[] = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
const LIT = '#ff3a1c';
const GHOST = '#3a0c06';
const DARK = '#080202';

/** "3:14" for minutes after midnight (12-hour, no leading zero), as the decoder shows it. */
export function clockText(minutes: number): string {
  const m = Math.floor(minutes) % (24 * 60);
  const h24 = Math.floor(m / 60);
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const mm = m % 60;
  return `${h}:${mm < 10 ? '0' : ''}${mm}`;
}

/** An eased roll from `from` to `to` minutes over `seconds` (u in 0..1 of the roll). */
export function rollMinutes(from: number, to: number, u: number): number {
  const k = u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
  return from + (to - from) * k;
}

export class NightClock {
  readonly mesh: THREE.Mesh;
  /** Minutes after midnight. */
  minutes: number;
  /** Night minutes per game second while it runs on its own. */
  rate = 0.1;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly mat: THREE.MeshLambertMaterial;
  private readonly geo: THREE.PlaneGeometry;
  private drawnMin = -1;
  private drawnColon = -1;
  private colonT = 0;
  private roll: { from: number; to: number; t: number; secs: number } | null = null;
  /** Hold the colon lit (REDUCE FLASHING). */
  calm = false;
  /** 0..1: the LED's brightness (a time cut dims nothing: the dawn's grey only drowns it). */
  set glow(v: number) {
    this.mat.emissiveIntensity = v;
  }

  constructor(start: number, at: readonly [number, number, number], width = 0.09) {
    this.minutes = start;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    const t = new THREE.CanvasTexture(this.canvas);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.colorSpace = THREE.SRGBColorSpace;
    this.tex = t;
    this.mat = createPS1Material({ color: '#000000', emissive: '#ffffff', noSnap: true });
    this.mat.emissiveMap = t;
    this.geo = new THREE.PlaneGeometry(width, (width * H) / W);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.name = 'decoder_clock';
    this.mesh.position.set(at[0], at[1], at[2]);
    this.mesh.rotation.y = Math.PI / 2; // the box's face looks into the room (+X)
    this.draw();
  }

  /** Roll the digits on to `to` minutes over `seconds` (game time). */
  runTo(to: number, seconds: number): void {
    this.roll = { from: this.minutes, to, t: 0, secs: Math.max(0.01, seconds) };
  }

  /** True while a roll is under way. */
  get rolling(): boolean {
    return this.roll !== null;
  }

  update(dt: number): void {
    const r = this.roll;
    if (r) {
      r.t += dt;
      this.minutes = rollMinutes(r.from, r.to, r.t / r.secs);
      if (r.t >= r.secs) this.roll = null;
    } else this.minutes += this.rate * dt;
    this.colonT += dt;
    const colon = this.calm || r ? 1 : this.colonT % 1 < 0.5 ? 1 : 0;
    if (Math.floor(this.minutes) !== this.drawnMin || colon !== this.drawnColon) this.draw(colon);
  }

  private draw(colon = 1): void {
    const g = this.g;
    this.drawnMin = Math.floor(this.minutes);
    this.drawnColon = colon;
    g.fillStyle = DARK;
    g.fillRect(0, 0, W, H);
    const text = clockText(this.minutes);
    const digits = text.replace(':', '');
    // four cells: a blank first digit before 10 o'clock
    const cells = digits.length === 3 ? [-1, +digits[0], +digits[1], +digits[2]] : [+digits[0], +digits[1], +digits[2], +digits[3]];
    const xs = [1, 6, 13, 18];
    for (let i = 0; i < 4; i++) this.digit(xs[i], 1, cells[i]);
    g.fillStyle = colon ? LIT : GHOST;
    g.fillRect(11, 3, 1, 1);
    g.fillRect(11, 5, 1, 1);
    this.tex.needsUpdate = true;
  }

  /** One 7-segment digit, 4 x 7 px, its unlit segments ghosted (-1: every segment ghosted). */
  private digit(x: number, y: number, d: number): void {
    const g = this.g;
    const on = d >= 0 ? SEGS[d] : 0;
    const seg = (bit: number, sx: number, sy: number, w: number, h: number): void => {
      g.fillStyle = on & bit ? LIT : GHOST;
      g.fillRect(x + sx, y + sy, w, h);
    };
    seg(0x01, 1, 0, 2, 1); // a
    seg(0x02, 3, 1, 1, 2); // b
    seg(0x04, 3, 4, 1, 2); // c
    seg(0x08, 1, 6, 2, 1); // d
    seg(0x10, 0, 4, 1, 2); // e
    seg(0x20, 0, 1, 1, 2); // f
    seg(0x40, 1, 3, 2, 1); // g
  }

  dispose(): void {
    this.tex.dispose();
    this.mat.dispose();
    this.geo.dispose();
  }
}
