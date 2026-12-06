import * as THREE from 'three';
import { waveAt, type TuningState } from './tuningLogic';

/** Scope screen size in texels (the tube is a little taller than wide; small and chunky like the rest of the PS1 frame). */
export const SCOPE_W = 96;
export const SCOPE_H = 108;
/** Redraws per second (the canvas re-uploads at most this often). */
export const SCOPE_HZ = 30;

// phosphor palette: P31 green on a dark tube, the target trace an amber ghost
const BG = '#061008';
const GRID = '#123220';
const GRID_MID = '#1c4a2c';
const GHOST = '#7a5a1c';
const TRACE = '#8cf0a0';
const TRACE_HOT = '#e4ffe8';
const SNOW = '#3c7a4c';
const LOCK = '#c8ffd4';

/**
 * The diegetic presentation of the tuning minigame: an oscilloscope tube drawn
 * into a 128x96 CanvasTexture (nearest-filtered, so it reads as phosphor pixels
 * through the 320x240 frame), shown on the scope's `emit_screen` part.
 *  - an amber ghost: the current layer's target wave (TuningLayerDef frequency,
 *    phase, amplitude);
 *  - the green trace: the live wave at the dial's frequency, with vertical
 *    noise scaled by the layer's `noise` x (1 - match) and snow dots, so the
 *    picture clears as the wave matches;
 *  - a hold bar along the bottom (progress to lock; hidden while a scene caps
 *    the hold, TuningState.capped) and a brief bloom-free flash of the trace
 *    when a layer locks; the ghost follows the drifting target (st.target);
 *  - `disturb(k)`: a burst of snow (an interruption: a surge through the set).
 * Game time only (update(dt)), redrawn at SCOPE_HZ; no allocations per frame
 * (constant fill styles, fillRect per column). Unreal: a canvas render target
 * or a material driven by the same parameters (DT_Tuning).
 */
export class TuningScope {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  private readonly g: CanvasRenderingContext2D;
  private readonly grid: HTMLCanvasElement;
  private acc = 0;
  private phase = 0;
  private seed = 1;
  private flash = 0;
  private snow = 0;
  /** 0..1 brightness of the whole tube (power on/off). */
  power = 1;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCOPE_W;
    this.canvas.height = SCOPE_H;
    this.g = this.canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    // the scope's glass is UV-mapped with v = 0 at the top of the tube (glTF), like the canvas rows
    this.texture.flipY = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    // graticule (8 x 6 divisions, dotted, the centre line brighter): drawn once, blitted per redraw
    this.grid = document.createElement('canvas');
    this.grid.width = SCOPE_W;
    this.grid.height = SCOPE_H;
    const gg = this.grid.getContext('2d') as CanvasRenderingContext2D;
    const W = SCOPE_W;
    const H = SCOPE_H;
    gg.fillStyle = GRID;
    for (let x = 0; x <= W; x += 16) for (let y = 0; y < H - 10; y += 2) gg.fillRect(x === W ? W - 1 : x, y, 1, 1);
    for (let y = 0; y <= H - 10; y += 14) for (let x = 0; x < W; x += 2) gg.fillRect(x, Math.min(y, H - 11), 1, 1);
    gg.fillStyle = GRID_MID;
    for (let x = 0; x < W; x += 2) gg.fillRect(x, (H - 10) / 2, 1, 1);
    this.clear();
  }

  /** A blank, dark tube. */
  clear(): void {
    const g = this.g;
    g.fillStyle = BG;
    g.fillRect(0, 0, SCOPE_W, SCOPE_H);
    this.texture.needsUpdate = true;
  }

  /** A burst of snow over the trace, fading over about a second. */
  disturb(k: number): void {
    this.snow = Math.max(this.snow, k);
  }

  /** Flash the trace (a layer locked). */
  locked(): void {
    this.flash = 1;
  }

  private rand(): number {
    // xorshift: deterministic, allocation-free
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s;
    return ((s >>> 0) % 10000) / 10000;
  }

  /** Advance on game time and redraw at SCOPE_HZ. */
  update(dt: number, st: TuningState): void {
    this.phase += dt * 1.3;
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.snow = Math.max(0, this.snow - dt * 0.9);
    this.acc += dt;
    if (this.acc < 1 / SCOPE_HZ) return;
    this.acc = 0;
    this.draw(st);
  }

  private draw(st: TuningState): void {
    const g = this.g;
    const W = SCOPE_W;
    const H = SCOPE_H;
    const mid = (H - 10) / 2;
    const amp = mid - 4;
    g.globalAlpha = 1;
    g.fillStyle = BG;
    g.fillRect(0, 0, W, H);
    if (this.power <= 0) {
      this.texture.needsUpdate = true;
      return;
    }
    g.globalAlpha = this.power;
    g.drawImage(this.grid, 0, 0);

    const L = st.def.layers[Math.min(st.layer, st.def.layers.length - 1)];
    const m = st.match;
    // the target: an amber ghost (it wanders while the puzzle drifts: st.target carries the offset)
    const tf = st.target;
    g.fillStyle = GHOST;
    let prev = mid - waveAt(0, tf, L.phase, L.amplitude) * amp;
    for (let x = 1; x < W; x += 1) {
      const y = mid - waveAt(x / (W - 1), tf, L.phase, L.amplitude) * amp;
      if ((x & 1) === 0) this.vline(x, prev, y);
      prev = y;
    }
    // the live trace: dial frequency, drifting phase until matched, noise until matched
    const noise = L.noise * (1 - m) * amp + this.snow * amp * 0.6;
    const ph = L.phase + (1 - m) * this.phase * 2.2;
    g.fillStyle = this.flash > 0.5 ? TRACE_HOT : TRACE;
    prev = mid - waveAt(0, st.frequency, ph, L.amplitude) * amp;
    for (let x = 1; x < W; x++) {
      const y = mid - waveAt(x / (W - 1), st.frequency, ph, L.amplitude) * amp + (this.rand() * 2 - 1) * noise;
      this.vline(x, prev, y);
      prev = y;
    }
    // snow: dots that thin out as the wave matches
    const dots = Math.round((1 - m) * 90 + this.snow * 500);
    g.fillStyle = SNOW;
    for (let i = 0; i < dots; i++) g.fillRect((this.rand() * W) | 0, (this.rand() * (H - 10)) | 0, 1, 1);
    // hold bar (progress to lock) and one pip per layer; while a scene caps the hold (st.capped) the
    // bar is not drawn at all, so nothing sits frozen part-full while the lock is held back
    if (!st.capped) {
      g.fillStyle = GRID_MID;
      g.fillRect(4, H - 6, W - 8 - st.layerCount * 6, 2);
      g.fillStyle = LOCK;
      g.fillRect(4, H - 6, Math.round((W - 8 - st.layerCount * 6) * st.progress), 2);
    }
    for (let i = 0; i < st.layerCount; i++) {
      g.fillStyle = i < st.layer || st.done ? LOCK : GRID_MID;
      g.fillRect(W - 4 - (st.layerCount - i) * 6 + 2, H - 7, 4, 4);
    }
    g.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  /** A 1 px wide vertical run from y0 to y1 (a continuous trace without paths). */
  private vline(x: number, y0: number, y1: number): void {
    const a = Math.round(Math.min(y0, y1));
    const b = Math.round(Math.max(y0, y1));
    this.g.fillRect(x, a, 1, Math.max(1, b - a + 1));
  }

  dispose(): void {
    this.texture.dispose();
  }
}
