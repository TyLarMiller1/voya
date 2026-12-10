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
/** The cap's notch on the hold bar, and the listen lamp (a small amber pilot on the tube's rim). */
const NOTCH = '#5c8a64';
const LAMP_DIM = '#3a2c12';
const LAMP_ON = '#ffc860';
const LAMP_HALF = '#d89838';

/**
 * The diegetic presentation of the tuning minigame: an oscilloscope tube drawn
 * into a 96x108 CanvasTexture (nearest-filtered, so it reads as phosphor pixels
 * through the 320x240 frame), shown on the scope's `emit_screen` part.
 *  - an amber ghost: the current layer's target wave (TuningLayerDef frequency,
 *    phase, amplitude);
 *  - the green trace: the live wave at the dial's frequency, with vertical
 *    noise scaled by the layer's `noise` x (1 - match) and snow dots, so the
 *    picture clears as the wave matches;
 *  - a hold bar along the bottom (progress to lock) and a brief bloom-free flash
 *    of the trace when a layer locks; the ghost follows the drifting target
 *    (st.target). While a scene caps the hold (TuningState.capped, 1.2 under the
 *    talk) the bar shows a notch at the cap and fills only to it, and the listen
 *    lamp (an amber pilot left of the bar) is dim; matched at the cap
 *    (TuningState.listening) the lamp glows, breathing slowly, the bar rests on the
 *    notch and the trace sits still: nothing is wrong with the dial, she is
 *    listening. The wander's motion shows as interference snow
 *    (`interference(k)`, the minigame feeds it the drift's speed), so a target
 *    sliding off reads as the radio, not as the dial slipping;
 *  - two knobs (Phase 8, a puzzle with `gain`): the trace's noise, crawl and snow follow the
 *    frequency alone and its height the GAIN knob, against the ghost's; amber brackets on the
 *    right edge mark the height to reach with a green tick riding the live one (drawGain), two
 *    pilots by the hold bar light for FREQ and GAIN, and the trace burns white with both on;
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
  private noise = 0;
  private lampT = 0;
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
    // graticule, as etched on a real tube's faceplate: a solid border, 6 x 7
    // divisions dotted inside it, the centre axes solid and brighter with five minor ticks per
    // division; drawn once, blitted per redraw
    this.grid = document.createElement('canvas');
    this.grid.width = SCOPE_W;
    this.grid.height = SCOPE_H;
    const gg = this.grid.getContext('2d') as CanvasRenderingContext2D;
    const W = SCOPE_W;
    const GH = SCOPE_H - 10; // the bottom 10 rows are the hold bar's strip
    const DX = W / 6;
    const DY = GH / 7;
    const cx = W / 2;
    const cy = Math.floor(GH / 2);
    gg.fillStyle = GRID;
    for (let i = 1; i < 6; i++) for (let y = 2; y < GH - 2; y += 2) gg.fillRect(Math.round(i * DX), y, 1, 1);
    for (let j = 1; j < 7; j++) for (let x = 2; x < W - 2; x += 2) gg.fillRect(x, Math.round(j * DY), 1, 1);
    gg.fillRect(0, 0, W, 1);
    gg.fillRect(0, GH - 1, W, 1);
    gg.fillRect(0, 0, 1, GH);
    gg.fillRect(W - 1, 0, 1, GH);
    // the major ticks where each division meets the border, two texels in
    for (let i = 1; i < 6; i++) {
      gg.fillRect(Math.round(i * DX), 1, 1, 2);
      gg.fillRect(Math.round(i * DX), GH - 3, 1, 2);
    }
    for (let j = 1; j < 7; j++) {
      gg.fillRect(1, Math.round(j * DY), 2, 1);
      gg.fillRect(W - 3, Math.round(j * DY), 2, 1);
    }
    gg.fillStyle = GRID_MID;
    gg.fillRect(1, cy, W - 2, 1);
    gg.fillRect(cx, 1, 1, GH - 2);
    for (let k = 1; k < 30; k++) gg.fillRect(Math.round((k * DX) / 5), cy - 1, 1, 3);
    for (let k = 1; k < 35; k++) gg.fillRect(cx - 1, Math.round((k * DY) / 5), 3, 1);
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

  /** Interference from the wander (0..1, a level, not a burst): a little snow while the target slides. */
  interference(k: number): void {
    this.noise = k;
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
    this.lampT += dt;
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
    // the frequency alone clears the trace (noise, crawl, snow); the gain shows as its height
    // against the ghost's, so the picture says which knob is still off (a one-knob puzzle: m = match)
    const m = st.freqMatch;
    const two = st.hasGain;
    const liveAmp = st.amplitude;
    // the target: an amber ghost (it wanders while the puzzle drifts: st.target carries the offset)
    const tf = st.target;
    g.fillStyle = GHOST;
    let prev = mid - waveAt(0, tf, L.phase, L.amplitude) * amp;
    for (let x = 1; x < W; x += 1) {
      const y = mid - waveAt(x / (W - 1), tf, L.phase, L.amplitude) * amp;
      if ((x & 1) === 0) this.vline(x, prev, y);
      prev = y;
    }
    // the live trace: dial frequency, drifting phase until matched, noise until matched (the
    // wander's interference adds a little, but never while she is listening: the trace sits still)
    const listening = st.listening;
    const snowK = this.snow + (listening ? 0 : this.noise * 0.35);
    const noise = L.noise * (1 - m) * amp + snowK * amp * 0.6;
    const ph = L.phase + (1 - m) * this.phase * 2.2;
    // both knobs on: the trace burns brighter (the lock's flash brighter still)
    g.fillStyle = this.flash > 0.5 || (two && st.inTolerance) ? TRACE_HOT : TRACE;
    prev = mid - waveAt(0, st.frequency, ph, liveAmp) * amp;
    for (let x = 1; x < W; x++) {
      const y = mid - waveAt(x / (W - 1), st.frequency, ph, liveAmp) * amp + (this.rand() * 2 - 1) * noise;
      this.vline(x, prev, y);
      prev = y;
    }
    // snow: dots that thin out as the wave matches
    const dots = Math.round((1 - m) * 90 + this.snow * 500 + (listening ? 0 : this.noise * 60));
    g.fillStyle = SNOW;
    for (let i = 0; i < dots; i++) g.fillRect((this.rand() * W) | 0, (this.rand() * (H - 10)) | 0, 1, 1);
    // hold bar (progress to lock) and one pip per layer; under a cap the bar has a notch at the cap
    // and the listen lamp sits left of it (lit while matched at the cap: st.listening)
    const capped = st.capped;
    if (two) this.drawGain(st, mid, amp);
    const bx = capped ? 12 : 4;
    // two pilots right of the bar on a two-knob puzzle: FREQ (left) and GAIN, lit while each is on
    const pilots = two ? 13 : 0;
    const bw = W - 4 - bx - st.layerCount * 6 - pilots;
    g.fillStyle = GRID_MID;
    g.fillRect(bx, H - 6, bw, 2);
    g.fillStyle = LOCK;
    g.fillRect(bx, H - 6, Math.round(bw * st.progress), 2);
    if (capped) {
      const nx = bx + Math.round(bw * Math.min(1, st.holdCap / st.def.hold));
      g.fillStyle = NOTCH;
      g.fillRect(nx, H - 8, 1, 6);
      // the lamp: dim, or a slow breath (never a blink: no flashing) while she listens
      const on = listening ? 0.5 + 0.5 * Math.sin(this.lampT * 2.4) : -1;
      g.fillStyle = on < 0 ? LAMP_DIM : on > 0.5 ? LAMP_ON : LAMP_HALF;
      g.fillRect(3, H - 8, 6, 6);
      if (on >= 0) {
        g.fillStyle = LAMP_ON;
        g.fillRect(4, H - 7, 4, 4);
        // the matched bar rests on the notch in the lamp's amber
        g.fillStyle = LAMP_HALF;
        g.fillRect(bx, H - 6, Math.round(bw * st.progress), 2);
      }
    }
    if (two) {
      const px = bx + bw + 3;
      g.fillStyle = st.done || st.freqInTolerance ? LAMP_ON : LAMP_DIM;
      g.fillRect(px, H - 8, 4, 6);
      g.fillStyle = st.done || st.gainInTolerance ? LAMP_ON : LAMP_DIM;
      g.fillRect(px + 6, H - 8, 4, 6);
    }
    for (let i = 0; i < st.layerCount; i++) {
      g.fillStyle = i < st.layer || st.done ? LOCK : GRID_MID;
      g.fillRect(W - 4 - (st.layerCount - i) * 6 + 2, H - 7, 4, 4);
    }
    g.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  /**
   * The gain's read-out (a two-knob puzzle): on the tube's right edge a pair of amber brackets
   * at the target's peaks (where the wave's crests must reach) and a green tick riding the live
   * amplitude between them, top and bottom; the tick sits in the bracket when the gain is on.
   */
  private drawGain(st: TuningState, mid: number, amp: number): void {
    const g = this.g;
    const W = SCOPE_W;
    const ty = Math.round(st.gainTarget * amp);
    const ly = Math.round(st.amplitude * amp);
    const tol = Math.max(1, Math.round((st.def.gain?.tolerance ?? 0) * amp));
    g.fillStyle = GHOST;
    for (let s = -1; s <= 1; s += 2) {
      const y = Math.round(mid + s * ty);
      g.fillRect(W - 8, y - tol, 6, 1);
      g.fillRect(W - 8, y + tol, 6, 1);
      g.fillRect(W - 3, y - tol, 1, tol * 2 + 1);
    }
    g.fillStyle = st.gainInTolerance ? TRACE_HOT : TRACE;
    g.fillRect(W - 9, Math.round(mid - ly), 5, 1);
    g.fillRect(W - 9, Math.round(mid + ly), 5, 1);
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
