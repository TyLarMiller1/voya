import * as THREE from 'three';
import type { TexturePlaceholder } from '../data/schema';
import { preparePS1Texture } from './ps1Material';

/**
 * Placeholder textures that look hand-made rather than generated: small (64-128 px),
 * tileable, grimy, quantised to 15-bit colour like a PS1 VRAM texture, nearest filtered.
 *
 * Patterns (placeholder.pattern), colours are [a, b]:
 *   noise     wet concrete: mottled a/b, aggregate, tide-marked stains, water streaks, cracks
 *   checker   worn checker tiles a/b: +-15% per tile, missing and mismatched tiles,
 *             a filthy grout line, chipped corners, a crack, a grime gradient
 *   bricks    uneven bricks a in mortar b: chips, soot, rain streaks, salt bloom
 *   planks    floorboards a/b: grain, knots, end joints, nail heads, scuffs, dirty gaps
 *   solid     flat a with subtle mottling, scratches and a little grime (metal, paint)
 *   water     dark still water a with sparse, irregular glints b and floating scum
 *   grime     dirty plaster a with soft warped stains b, damp streaks, mould smudges, a crack
 *   tiles     off-white a and sick-green b tiles laid at random (<=1.3:1), dark grout, stains, chips
 *   static    analogue TV snow (a dark, b bright); jump texture.offset at ~24 Hz to animate
 *   rust      painted metal a corroding to rust b: blisters, pitting, drips
 *   asphalt   wet road a with aggregate, puddles that catch light b, tar-sealed cracks
 *   wallpaper faded stripes a/b, water stains, a lifting seam, mould at the skirting
 *   notice    a pasted public notice (paper a, ink b): suited figure, STAY BRIGHT. STAY SAFE.
 */
export const TEXTURE_PATTERNS = [
  'noise', 'checker', 'bricks', 'planks', 'solid', 'water',
  'grime', 'tiles', 'static', 'rust', 'asphalt', 'wallpaper', 'notice',
] as const;
export type ExtendedTexturePattern = (typeof TEXTURE_PATTERNS)[number];

type RGB = [number, number, number];

/** Seeded RNG so placeholder textures look the same every load. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Parse any CSS colour into 0..1 sRGB components. */
function parseColor(g: CanvasRenderingContext2D, css: string): RGB {
  g.fillStyle = '#000';
  g.fillStyle = css;
  const s = String(g.fillStyle);
  if (s.startsWith('#') && s.length === 7) {
    return [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255];
  }
  const m = s.match(/[\d.]+/g);
  return m ? [+m[0] / 255, +m[1] / 255, +m[2] / 255] : [0.5, 0.5, 0.5];
}

/** Float RGB image that wraps at the edges so everything tiles. */
class Img {
  readonly d: Float32Array;
  constructor(readonly n: number) {
    this.d = new Float32Array(n * n * 3);
  }
  private i(x: number, y: number): number {
    return (mod(Math.floor(y), this.n) * this.n + mod(Math.floor(x), this.n)) * 3;
  }
  get(x: number, y: number): RGB {
    const i = this.i(x, y);
    return [this.d[i], this.d[i + 1], this.d[i + 2]];
  }
  set(x: number, y: number, c: RGB): void {
    const i = this.i(x, y);
    this.d[i] = c[0];
    this.d[i + 1] = c[1];
    this.d[i + 2] = c[2];
  }
  mul(x: number, y: number, f: number, tint: RGB = [1, 1, 1]): void {
    const i = this.i(x, y);
    this.d[i] *= f * tint[0];
    this.d[i + 1] *= f * tint[1];
    this.d[i + 2] *= f * tint[2];
  }
  mix(x: number, y: number, c: RGB, t: number): void {
    const i = this.i(x, y);
    this.d[i] = lerp(this.d[i], c[0], t);
    this.d[i + 1] = lerp(this.d[i + 1], c[1], t);
    this.d[i + 2] = lerp(this.d[i + 2], c[2], t);
  }
  each(fn: (x: number, y: number) => void): void {
    for (let y = 0; y < this.n; y++) for (let x = 0; x < this.n; x++) fn(x, y);
  }
}

/** Toolkit shared by every pattern: tileable noise, stains, streaks, cracks. */
class Painter {
  readonly img: Img;
  readonly r: () => number;
  private seed: number;
  constructor(
    readonly n: number,
    seed: number,
  ) {
    this.img = new Img(n);
    this.r = rng(seed);
    this.seed = seed & 0xffff;
  }

  /** Tileable value noise, 0..1. u,v in tile space (0..1), `period` lattice cells per tile. */
  vnoise(u: number, v: number, period: number, salt = 0): number {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const s = this.seed + salt * 7919;
    const h = (ix: number, iy: number) => hash2(mod(ix, period), mod(iy, period), s);
    return lerp(lerp(h(x0, y0), h(x0 + 1, y0), sx), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), sx), sy);
  }

  /** Tileable fractal noise, 0..1, at pixel coords. */
  fbm(x: number, y: number, period = 4, octaves = 4, salt = 0): number {
    let a = 0.5;
    let sum = 0;
    let norm = 0;
    let p = period;
    for (let o = 0; o < octaves; o++) {
      sum += a * this.vnoise(x / this.n, y / this.n, p, salt + o * 13);
      norm += a;
      a *= 0.5;
      p *= 2;
    }
    return sum / norm;
  }

  fill(fn: (x: number, y: number) => RGB): void {
    this.img.each((x, y) => this.img.set(x, y, fn(x, y)));
  }

  /** Per-pixel brightness jitter: the hand-painted speckle every PS1 texture has. */
  speckle(amount: number): void {
    this.img.each((x, y) => this.img.mul(x, y, 1 + (this.r() - 0.5) * amount));
  }

  /**
   * Dried liquid stains, hand-shaped and hard-edged: a domain-warped outline, a flat
   * field inside it (a second, smaller generation darker still), and a one-texel tide
   * line darker than both at every edge. Crisp at the texel; never an airbrushed blur.
   */
  stains(coverage: number, depth: number, tint: RGB = [1, 0.95, 0.82], salt = 3, period = 3): void {
    const n = this.n;
    const th = 0.66 - coverage * 0.38;
    const field = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        // the warp gives the outline its lobes and bays: a spill, not a cloud
        const wx = (this.fbm(x, y, period * 2, 2, salt + 40) - 0.5) * n * 0.22;
        const wy = (this.fbm(x, y, period * 2, 2, salt + 41) - 0.5) * n * 0.22;
        field[y * n + x] = this.fbm(x + wx, y + wy, period, 4, salt);
      }
    const at = (x: number, y: number) => field[mod(y, n) * n + mod(x, n)];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = at(x, y);
        if (v < th) continue;
        // an edge texel: a neighbour lies outside the stain
        const edge = at(x + 1, y) < th || at(x - 1, y) < th || at(x, y + 1) < th || at(x, y - 1) < th;
        const deep = v > th + 0.07;
        const f = edge ? 1 - depth * 0.62 : 1 - depth * (deep ? 0.5 : 0.34);
        this.img.mul(x, y, f, tint);
      }
  }

  /** The old soft blotches (kept for the public notice, whose print is on the KEEP list). */
  softStains(coverage: number, depth: number, tint: RGB = [1, 0.95, 0.82], salt = 3, period = 3): void {
    // fbm clusters around 0.5, so map coverage onto its useful range
    const th = 0.66 - coverage * 0.38;
    this.img.each((x, y) => {
      const v = this.fbm(x, y, period, 4, salt);
      const inside = smooth(th, th + 0.12, v);
      const rim = smooth(th - 0.012, th + 0.004, v) * (1 - smooth(th + 0.008, th + 0.03, v));
      const f = 1 - depth * (inside * 0.55 + rim * 0.35);
      if (f < 0.999) this.img.mul(x, y, f, [lerp(1, tint[0], inside), lerp(1, tint[1], inside), lerp(1, tint[2], inside)]);
    });
  }

  /**
   * Low-frequency dirt so no two repeats of a pattern look identical: in three flat
   * terraces with hard edges (a hand-painted CLUT ramp), not a smooth cloud.
   */
  dirt(amount: number, salt = 5): void {
    this.img.each((x, y) => {
      const v = this.fbm(x, y, 2, 3, salt);
      const step = v < 0.42 ? 0.3 : v < 0.56 ? 0.49 : 0.66;
      this.img.mul(x, y, 1 - amount * (step - 0.3));
    });
  }

  /** Vertical water/rust streaks running down from a start row. */
  streaks(count: number, strength: number, tint: RGB = [1, 1, 1], fromTop = true): void {
    const n = this.n;
    for (let s = 0; s < count; s++) {
      const x0 = Math.floor(this.r() * n);
      const y0 = fromTop ? 0 : Math.floor(this.r() * n);
      const len = Math.floor(n * (0.3 + this.r() * 0.7));
      const w = 1 + Math.floor(this.r() * 2.5);
      let x = x0;
      for (let k = 0; k < len; k++) {
        if (this.r() < 0.08) x += this.r() < 0.5 ? -1 : 1;
        const fade = 1 - k / len;
        for (let dx = 0; dx < w; dx++) {
          const edge = dx === 0 || dx === w - 1 ? 0.6 : 1;
          const f = 1 - strength * fade * edge * (0.6 + this.r() * 0.4);
          this.img.mul(x + dx, y0 + k, f, [lerp(1, tint[0], fade), lerp(1, tint[1], fade), lerp(1, tint[2], fade)]);
        }
      }
    }
  }

  /** Jagged crack: dark core with a one-pixel lit lip so it reads at 320x240. */
  crack(x: number, y: number, steps: number, strength = 0.45, branch = true): void {
    let a = this.r() * Math.PI * 2;
    for (let k = 0; k < steps; k++) {
      a += (this.r() - 0.5) * 1.1;
      x += Math.cos(a);
      y += Math.sin(a);
      this.img.mul(x, y, 1 - strength);
      this.img.mul(x + 1, y + 1, 1 + strength * 0.35);
      if (branch && k > 2 && this.r() < 0.07) this.crack(x, y, Math.floor(steps * 0.4), strength * 0.8, false);
    }
  }

  /**
   * Small dark mould/soot marks: lumpy, never pixel-scattered (scattered pixels in a 3 px
   * radius read as stencilled glyphs at 320x240). Each is a stretched, noise-edged blob in
   * two hard levels (a dark core inside a lighter skirt), no smooth falloff.
   */
  spots(count: number, strength: number, tint: RGB = [0.9, 1, 0.85]): void {
    for (let i = 0; i < count; i++) {
      const cx = this.r() * this.n;
      const cy = this.r() * this.n;
      const rad = 2 + this.r() * 3;
      const ang = this.r() * Math.PI;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const stretch = 1 + this.r() * 0.8;
      const str = strength * (0.6 + this.r() * 0.4);
      const salt = 200 + i;
      const R = Math.ceil(rad * stretch * 1.25) + 1;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const u = (dx * ca + dy * sa) / stretch;
          const v = -dx * sa + dy * ca;
          const wob = 0.75 + 0.5 * this.vnoise((cx + dx) / this.n, (cy + dy) / this.n, 16, salt);
          const d = Math.hypot(u, v) / (rad * wob);
          if (d >= 1) continue;
          const core = d < 0.55;
          this.img.mul(cx + dx, cy + dy, 1 - str * (core ? 0.85 : 0.4), core ? tint : [lerp(1, tint[0], 0.5), lerp(1, tint[1], 0.5), lerp(1, tint[2], 0.5)]);
        }
    }
  }

  /** Write to a canvas, quantised to 5 bits per channel like a PS1 VRAM texture. */
  toCanvas(cv: HTMLCanvasElement): void {
    const g = cv.getContext('2d')!;
    const out = g.createImageData(this.n, this.n);
    const d = this.img.d;
    for (let i = 0, j = 0; i < d.length; i += 3, j += 4) {
      out.data[j] = Math.round(clamp01(d[i]) * 31) * 8.226;
      out.data[j + 1] = Math.round(clamp01(d[i + 1]) * 31) * 8.226;
      out.data[j + 2] = Math.round(clamp01(d[i + 2]) * 31) * 8.226;
      out.data[j + 3] = 255;
    }
    g.putImageData(out, 0, 0);
  }
}

const scale = (c: RGB, f: number): RGB => [c[0] * f, c[1] * f, c[2] * f];
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const NICOTINE: RGB = [1.0, 0.9, 0.66];
const RUSTY: RGB = [1.05, 0.78, 0.55];
const MOULD: RGB = [0.85, 0.95, 0.8];

// ---------------------------------------------------------------------------
// patterns
// ---------------------------------------------------------------------------

function concrete(p: Painter, a: RGB, b: RGB): void {
  p.fill((x, y) => {
    const m = p.fbm(x, y, 4, 4);
    const fine = p.fbm(x, y, 16, 2, 9);
    return scale(mixc(a, b, smooth(0.35, 0.7, m)), 0.85 + fine * 0.3);
  });
  // aggregate: small light and dark stones
  for (let i = 0; i < p.n * p.n * 0.05; i++) {
    const x = p.r() * p.n;
    const y = p.r() * p.n;
    p.img.mul(x, y, p.r() < 0.5 ? 0.72 : 1.22);
  }
  p.stains(0.28, 0.55, NICOTINE, 3);
  p.streaks(2 + Math.floor(p.r() * 3), 0.35, [0.95, 1, 1.05]);
  for (let i = 0; i < 2; i++) p.crack(p.r() * p.n, p.r() * p.n, Math.floor(p.n * 0.35), 0.45);
  p.spots(3, 0.3, MOULD);
  p.speckle(0.12);
  p.dirt(0.35);
}

function checker(p: Painter, a: RGB, b: RGB): void {
  const tiles = 8;
  const s = p.n / tiles;
  const N = tiles * tiles;
  // a few tiles are gone (bare adhesive bed) or were replaced with a mismatched spare
  const gone = new Set<number>();
  const spare = new Set<number>();
  const missingCount = 2 + Math.floor(p.r() * 2);
  while (gone.size + spare.size < missingCount) {
    const t = Math.floor(p.r() * N);
    if (gone.has(t) || spare.has(t)) continue;
    (gone.size === 0 || p.r() < 0.5 ? gone : spare).add(t);
  }
  const spareCol = mixc(scale(a, 0.82), [0.42, 0.4, 0.33], 0.45);
  const tileCol: RGB[] = [];
  for (let ty = 0; ty < tiles; ty++)
    for (let tx = 0; tx < tiles; tx++) {
      const base = (tx + ty) % 2 ? a : b;
      const lum = base[0] + base[1] + base[2];
      // +-15 % per tile: hand-laid, different batches, different wear
      let c = scale(base, 0.85 + p.r() * 0.3);
      // drain the colour a little: old glaze greys out
      const l = (c[0] + c[1] + c[2]) / 3;
      c = mixc(c, [l, l, l], 0.18);
      if (lum > 1.2) c = mixc(c, [c[0] * NICOTINE[0], c[1] * NICOTINE[1], c[2] * NICOTINE[2]], 0.35 + p.r() * 0.6);
      if (spare.has(ty * tiles + tx)) c = scale(spareCol, 0.9 + p.r() * 0.15);
      tileCol.push(c);
    }
  const grout = scale(mixc(a, b, 0.5), 0.5);
  // one grout line (a row and part of a column) is filthy: black, uneven, spreading
  const dirtyRow = Math.floor(p.r() * tiles) * s;
  const dirtyCol = Math.floor(p.r() * tiles) * s;
  p.fill((x, y) => {
    const tx = Math.floor(x / s);
    const ty = Math.floor(y / s);
    const lx = x - tx * s;
    const ly = y - ty * s;
    const ti = ty * tiles + tx;
    if (gone.has(ti)) {
      // bare bed: dark, combed adhesive ridges, crumbs of the old tile at the rim
      const comb = (x + y) % 3 === 0 ? 0.8 : 1;
      if ((lx <= 1 || ly <= 1 || lx >= s - 1 || ly >= s - 1) && p.r() < 0.3) return scale(tileCol[ti], 0.7);
      return scale(grout, (0.55 + p.fbm(x, y, 16, 2, 5) * 0.35) * comb);
    }
    if (lx === 0 || ly === 0) {
      const dirty = y === dirtyRow || (x === dirtyCol && y > dirtyRow) ? 0.45 + p.r() * 0.25 : 0.75 + p.r() * 0.45;
      return scale(grout, dirty);
    }
    let c = tileCol[ti];
    // bevel: lit top-left, shaded bottom-right edge
    if (lx === 1 || ly === 1) c = scale(c, 1.06);
    if (lx === s - 1 || ly === s - 1) c = scale(c, 0.86);
    // dirt settles toward each tile's lower edge
    c = scale(c, 1 - 0.1 * (ly / s) * (ly / s));
    return scale(c, 0.93 + p.fbm(x, y, 8, 2, 4) * 0.14);
  });
  // the dirty grout bleeds onto the tiles beside it
  for (let x = 0; x < p.n; x++) {
    if (p.r() < 0.6) p.img.mul(x, dirtyRow + 1, 0.82);
    if (p.r() < 0.35) p.img.mul(x, dirtyRow - 1, 0.85);
  }
  // chipped corners show the grout bed
  for (let i = 0; i < tiles * 2; i++) {
    const tx = Math.floor(p.r() * tiles) * s;
    const ty = Math.floor(p.r() * tiles) * s;
    const cx = p.r() < 0.5 ? 1 : s - 1;
    const cy = p.r() < 0.5 ? 1 : s - 1;
    p.img.set(tx + cx, ty + cy, scale(grout, 0.9));
    if (p.r() < 0.5) p.img.set(tx + cx + (cx === 1 ? 1 : -1), ty + cy, scale(grout, 1.1));
  }
  // one cracked tile
  p.crack(Math.floor(p.r() * tiles) * s + s / 2, Math.floor(p.r() * tiles) * s + s / 2, Math.floor(s * 1.2), 0.5, false);
  // grime gradient: a big tileable smear of nicotine and soot, heavier in one wavering band
  p.img.each((x, y) => {
    const g = p.fbm(x, y, 1, 3, 31);
    const band = 0.5 + 0.5 * Math.sin((y / p.n + p.fbm(x, y, 2, 2, 32) * 0.4) * Math.PI * 2);
    const f = smooth(0.3, 0.75, g * 0.6 + band * 0.4);
    p.img.mul(x, y, 1 - 0.32 * f, [lerp(1, NICOTINE[0], f), lerp(1, NICOTINE[1], f), lerp(1, NICOTINE[2], f)]);
  });
  p.stains(0.3, 0.4, NICOTINE, 7);
  p.streaks(2, 0.25, RUSTY);
  p.speckle(0.06);
  p.dirt(0.3);
}

/**
 * Stretcher bond at real proportions: 16 courses of 5 bricks a tile (128 px: a brick is
 * about 24 x 7 texels, 3.3:1 like a 215 x 65 mm brick). The mortar is pulled most of the
 * way toward the brick's own value, so the courses read as courses without striping into
 * moire against the dither; the colour lives in the bricks (each fired differently, a
 * few spalled, one or two missing) and in one or two big stains per tile.
 */
function bricks(p: Painter, a: RGB, b: RGB): void {
  const rows = 16;
  const bh = p.n / rows;
  const perRow = 5;
  const bw = p.n / perRow;
  // mortar: lime gone grey-brown with the brick dust in it, close to the brick in value
  const mortar = mixc(b, scale(a, 0.82), 0.42);
  p.fill((x, y) => scale(mortar, 0.86 + p.fbm(x, y, 16, 2, 2) * 0.28));
  for (let row = 0; row < rows; row++) {
    const off = (row % 2 ? bw / 2 : 0) + Math.floor((p.r() - 0.5) * 4);
    // jittered joints, uneven mortar (1-2 px)
    const joints: number[] = [];
    for (let k = 0; k < perRow; k++) joints.push(Math.round(off + k * bw + (p.r() - 0.5) * 4));
    // now and then a half-brick (a closer) breaks the bond
    if (p.r() < 0.3) {
      const k = Math.floor(p.r() * perRow);
      joints.splice(k + 1, 0, Math.round(off + (k + 0.5) * bw));
    }
    const nb = joints.length;
    const mTop = p.r() < 0.25 ? 2 : 1;
    for (let k = 0; k < nb; k++) {
      const x0 = joints[k] + 1;
      const x1 = (k + 1 < nb ? joints[k + 1] : joints[0] + p.n) - (p.r() < 0.3 ? 1 : 0);
      // brick colour: every one fired differently, within a narrower band than before
      // (a few burnt dark, a few orange, some leached pale, most dull; the hue drifts)
      const roll = p.r();
      let col = scale(a, 0.86 + p.r() * 0.28); // value +-14 %
      if (roll < 0.08) col = scale(col, 0.84 + p.r() * 0.08);
      else if (roll > 0.88) col = [col[0] * 1.15, col[1] * 1.0, col[2] * 0.85];
      else if (roll > 0.8) col = mixc(col, [0.42, 0.38, 0.34], 0.3);
      const hue = (p.r() - 0.5) * 0.1;
      col = [col[0] * (1 + hue), col[1], col[2] * (1 - hue)];
      const y0 = row * bh + mTop;
      const y1 = row * bh + bh - 1;
      // a few faces have spalled (frost blew the face off: rough, recessed, dark
      // with a crumbly lit lip) and one is missing outright (a black hole)
      const fate = p.r();
      const missing = fate < 0.008;
      const spalled = !missing && fate < 0.08;
      const sx0 = x0 + Math.floor(p.r() * (x1 - x0) * 0.4);
      const sx1 = x1 - Math.floor(p.r() * (x1 - x0) * 0.35);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          let c = scale(col, 0.88 + p.fbm(x, y, 16, 2, 11) * 0.24);
          if (y === y0) c = scale(c, 1.06); // lit top arris
          if (y === y1 - 1) c = scale(c, 0.92);
          if (missing) {
            c = scale(b, y === y1 - 1 ? 0.6 : 0.3 + p.r() * 0.08);
          } else if (spalled && x >= sx0 && x < sx1) {
            c = scale(mixc(col, [0.5, 0.36, 0.28], 0.4), 0.74 + p.r() * 0.2);
            if (y === y0) c = scale(c, 0.7); // the shelf above casts into the pit
            if (y === y1 - 1) c = scale(col, 1.04); // broken lip
          }
          p.img.set(x, y, c);
        }
      // chipped arrises
      for (let c = 0; c < 2; c++) {
        if (p.r() < 0.5) {
          const cx = x0 + Math.floor(p.r() * (x1 - x0));
          p.img.set(cx, p.r() < 0.5 ? y0 : y1 - 1, mortar);
        }
      }
    }
    // a soft shadow in the mortar bed under each course
    for (let x = 0; x < p.n; x++) p.img.mul(x, row * bh + bh - 1, 0.86);
  }
  // mortar loss: joints raked out by damp, darker (not black: that is what striped)
  p.img.each((x, y) => {
    const c = p.img.get(x, y);
    const isMortar = Math.abs(c[0] - mortar[0]) < 0.05 && Math.abs(c[2] - mortar[2]) < 0.05;
    if (isMortar && p.fbm(x, y, 6, 2, 23) > 0.58) p.img.mul(x, y, 0.72);
  });
  // soot: smoke-blackened patches across the bond, in two hard-edged levels
  p.img.each((x, y) => {
    const v = p.fbm(x, y, 2, 3, 27);
    if (v > 0.62) p.img.mul(x, y, 0.7, [0.95, 0.97, 1.02]);
    else if (v > 0.56) p.img.mul(x, y, 0.85, [0.95, 0.97, 1.02]);
  });
  // salt bloom (efflorescence)
  p.img.each((x, y) => {
    const e = p.fbm(x, y, 3, 3, 21);
    if (e > 0.62 && p.r() < 0.7) p.img.mix(x, y, [0.5, 0.48, 0.45], smooth(0.62, 0.78, e) * 0.2);
  });
  // one or two big stains per tile: a damp bloom with a dark tide line round it,
  // so no two metres of wall repeat cleanly
  const big = 1 + (p.r() < 0.6 ? 1 : 0);
  for (let i = 0; i < big; i++) {
    const cx = p.r() * p.n;
    const cy = p.r() * p.n;
    const rad = 20 + p.r() * 16;
    const R = Math.ceil(rad * 1.4);
    const salt = 300 + i;
    const tint: RGB = i === 0 ? [0.86, 0.94, 0.9] : [1.0, 0.9, 0.78];
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const wob = 0.7 + 0.6 * p.vnoise((cx + dx) / p.n, (cy + dy) / p.n, 8, salt);
        const dd = Math.hypot(dx, dy * 1.3) / (rad * wob);
        if (dd >= 1.05) continue;
        // a flat bloom with a hard one-texel tide line: dried, not airbrushed
        if (dd >= 1) continue;
        const rim = dd > 0.93;
        p.img.mul(cx + dx, cy + dy, rim ? 0.66 : 0.8, tint);
      }
  }
  p.streaks(4 + Math.floor(p.r() * 3), 0.3, [0.9, 0.95, 1]);
  p.spots(5, 0.3, MOULD);
  p.speckle(0.08);
  p.dirt(0.3);
}

function planks(p: Painter, a: RGB, b: RGB): void {
  const count = 4;
  const ph = p.n / count;
  const plank: { col: RGB; joint: number; col2: RGB; phase: number }[] = [];
  for (let i = 0; i < count; i++) {
    const base = i % 2 ? a : b;
    plank.push({
      col: scale(base, 0.85 + p.r() * 0.25),
      col2: scale(base, 0.8 + p.r() * 0.3),
      joint: Math.floor(p.r() * p.n),
      phase: p.r() * 10,
    });
  }
  p.fill((x, y) => {
    const i = Math.floor(y / ph);
    const ly = y - i * ph;
    const pk = plank[i];
    const before = mod(x - pk.joint, p.n) < p.n / 2;
    const base = before ? pk.col : pk.col2;
    // grain: distorted stripes along the board
    const warp = p.fbm(x, y, 4, 3, 30 + i) * 6;
    const g = Math.sin((ly + warp + pk.phase) * 1.9);
    let f = 0.86 + 0.14 * g + (p.fbm(x, y, 32, 1, 40) - 0.5) * 0.12;
    if (g > 0.85) f *= 0.82; // dark late-wood lines
    if (ly === 0) f *= 0.35; // gap between boards
    if (ly === 1) f *= 1.08;
    if (ly === ph - 1) f *= 0.8;
    if (x === pk.joint) f *= 0.4; // end joint
    return scale(base, f);
  });
  // knots
  for (let k = 0; k < 2 + Math.floor(p.r() * 2); k++) {
    const i = Math.floor(p.r() * count);
    const cx = p.r() * p.n;
    const cy = i * ph + 2 + p.r() * (ph - 4);
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.hypot(dx / 1.6, dy);
        if (d < 2.6 && Math.floor(cy + dy) > i * ph) p.img.mul(cx + dx, cy + dy, d < 1 ? 0.5 : 0.75 + 0.15 * Math.sin(d * 4));
      }
  }
  // nail heads either side of each joint
  for (const [i, pk] of plank.entries()) {
    for (const dx of [-2, 2]) {
      p.img.mul(pk.joint + dx, i * ph + 2, 0.45);
      p.img.mul(pk.joint + dx, i * ph + ph - 3, 0.45);
    }
  }
  // scuffed walking line and dirt
  p.img.each((x, y) => {
    const w = p.fbm(x, y, 2, 3, 50);
    if (w > 0.55) p.img.mix(x, y, scale(mixc(a, b, 0.5), 1.15), (w - 0.55) * 0.9);
  });
  p.stains(0.22, 0.5, [0.9, 0.85, 0.75], 6);
  p.speckle(0.08);
  p.dirt(0.3);
}

function solid(p: Painter, a: RGB): void {
  p.fill((x, y) => scale(a, 0.92 + p.fbm(x, y, 4, 3) * 0.14));
  // scratches
  for (let s = 0; s < 4; s++) {
    let x = p.r() * p.n;
    let y = p.r() * p.n;
    const dx = (p.r() - 0.5) * 2;
    const dy = (p.r() - 0.5) * 0.6;
    for (let k = 0; k < 4 + p.r() * 8; k++) {
      p.img.mul(x, y, 1.18);
      x += dx;
      y += dy;
    }
  }
  p.stains(0.2, 0.15, [0.95, 0.9, 0.8], 4, 4);
  p.speckle(0.05);
}


function water(p: Painter, a: RGB, b: RGB): void {
  const n = p.n;
  // dark body: slow swells as two or three hand-painted CLUT levels
  p.fill((x, y) => {
    const wx = (p.fbm(x, y, 2, 2, 63) - 0.5) * n * 0.3;
    const swell = p.fbm(x + wx, y, 3, 3, 60);
    const t = smooth(0.3, 0.75, swell);
    const level = t < 0.33 ? 0.78 : t < 0.7 ? 0.9 : 1.0;
    return scale(a, level * (0.95 + p.fbm(x, y, 8, 2, 62) * 0.1));
  });
  // ripple crests: long, thin, wavering bands across the surface, broken into slivers
  // with gaps, so the sheen reads as moving water at 320x240 and never as a stripe grid
  p.img.each((x, y) => {
    const warp = (p.fbm(x, y, 2, 3, 64) - 0.5) * 9;
    const crest = Math.sin(((y + warp) / n) * Math.PI * 2 * 7);
    if (crest < 0.8) return;
    const broken = p.fbm(x, y, 6, 2, 65);
    if (broken < 0.45) return;
    p.img.mix(x, y, b, clamp01((crest - 0.8) * 5) * smooth(0.45, 0.62, broken) * 0.55);
  });
  // a faint, broken sheen where the surface faces the light
  p.img.each((x, y) => {
    const sh = p.fbm(x, y * 2, 3, 3, 66);
    if (sh > 0.6) p.img.mix(x, y, b, smooth(0.6, 0.75, sh) * 0.14);
  });
  // two or three glints, long and flat (a ripple's crest catching light, never a
  // speck: specks read as snow), each different
  const glints = 2 + Math.floor(p.r() * 2);
  for (let i = 0; i < glints; i++) {
    let x = p.r() * n;
    const y = p.r() * n;
    const len = 6 + Math.floor(p.r() * 5);
    const strength = 0.35 + p.r() * 0.3;
    for (let k = 0; k < len; k++) {
      const mid = 1 - Math.abs(k / Math.max(1, len - 1) - 0.5) * 1.4;
      if (p.r() < 0.9) p.img.mix(x, y, b, clamp01(strength * mid));
      x += 1;
    }
  }
  // oily scum
  p.img.each((x, y) => {
    const s = p.fbm(x, y, 4, 3, 70);
    if (s > 0.66) p.img.mix(x, y, [0.14, 0.13, 0.1], smooth(0.66, 0.78, s) * 0.25);
  });
  p.speckle(0.04);
}

function grime(p: Painter, a: RGB, b: RGB): void {
  const n = p.n;
  const k = n / 64; // features are drawn in 64-px units, so 128 px only adds crispness
  // plaster body: broad mottling, then a hard per-texel grain (trowel marks and
  // aggregate) so the surface reads texel by texel up close, never as a blurred photo
  p.fill((x, y) => scale(a, 0.86 + p.fbm(x, y, 4, 4) * 0.14 + p.fbm(x, y, 8, 3, 85) * 0.06));
  p.img.each((x, y) => {
    const g = hash2(x, y, 4242);
    // coarse grain in 2x1 texel runs (plaster is dragged sideways by the float)
    const run = hash2(Math.floor(x / 2), y, 4243);
    p.img.mul(x, y, 1 + (run - 0.5) * 0.1 + (g - 0.5) * 0.06);
  });
  // hard-edged stains in colour b: domain-warped, thresholded with a one-texel edge and
  // a darker tide line, the way a dried water stain actually looks
  p.img.each((x, y) => {
    const wx = (p.fbm(x, y, 4, 2, 82) - 0.5) * n * 0.25;
    const wy = (p.fbm(x, y, 4, 2, 83) - 0.5) * n * 0.25;
    const v = p.fbm(x + wx, y + wy, 4, 4, 80);
    if (v > 0.57) {
      p.img.mix(x, y, b, 0.2);
      p.img.mul(x, y, 0.95, NICOTINE);
    } else if (v > 0.56) p.img.mul(x, y, 0.84, NICOTINE);
  });
  // a second, smaller generation of stains, nicotine-dark, also hard-edged
  p.img.each((x, y) => {
    const v = p.fbm(x, y, 5, 3, 181);
    if (v > 0.67) p.img.mul(x, y, 0.9, NICOTINE);
    else if (v > 0.66) p.img.mul(x, y, 0.82, NICOTINE);
  });
  // damp running down: 1-2 texel streaks with a darker head where each run stopped
  for (let s = 0; s < 5; s++) {
    let x = Math.floor(p.r() * n);
    const y0 = Math.floor(p.r() * n);
    const len = Math.floor(n * (0.2 + p.r() * 0.45));
    const w = p.r() < 0.4 ? 2 : 1;
    const str = 0.12 + p.r() * 0.1;
    for (let yy = 0; yy < len; yy++) {
      if (p.r() < 0.06) x += p.r() < 0.5 ? -1 : 1;
      const fade = 1 - yy / len;
      for (let dx = 0; dx < w; dx++) p.img.mul(x + dx, y0 + yy, 1 - str * (0.4 + 0.6 * fade), [1, 0.96, 0.86]);
    }
    for (let dx = -1; dx <= w; dx++) p.img.mul(x + dx, y0 + len, 1 - str * 1.2, [1, 0.92, 0.8]);
  }
  // chips knocked out of the skim coat: small irregular pits, a dark hole with a pale
  // broken lip on the lit side
  for (let c = 0; c < 7 * k; c++) {
    const cx = Math.floor(p.r() * n);
    const cy = Math.floor(p.r() * n);
    const r = 1 + Math.floor(p.r() * 2 * k);
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r + p.r() * 2) continue;
        p.img.mul(cx + dx, cy + dy, 0.62, [1, 0.97, 0.9]);
      }
    for (let dx = -r; dx <= r; dx++) p.img.mul(cx + dx, cy - r - 1, 1.18);
  }
  // two hand-drawn cracks: dark core, a pale lip, a branch or two
  p.crack(n * (0.2 + p.r() * 0.2), n * (0.1 + p.r() * 0.2), Math.floor(n * 0.36), 0.45);
  p.crack(n * (0.6 + p.r() * 0.2), n * (0.5 + p.r() * 0.2), Math.floor(n * 0.24), 0.38);
  p.spots(4, 0.28, MOULD);
  p.speckle(0.07);
  p.dirt(0.32);
}

/**
 * Institutional wall tiles, one texture = one wall's tiled height (floor at the bottom
 * row, the capping at the top): dirty cream (a) laid at random with a few greyed green
 * spares (b), within 1.25:1 of each other in luminance, never a checker. Every tile has
 * drifted on its own toward nicotine or grey; the grout is a dirty mid-grey, not ink, so
 * the wall never reads as graph paper. Rising damp from the floor: the lower rows go
 * darker and greener, their grout wider and blacker, under a wavering flood tide line.
 * One tile missing (dark adhesive bed), two cracked, a few corners knocked off,
 * glaze crazing, rust weeping down from one joint.
 */
function tiles(p: Painter, a: RGB, b: RGB): void {
  const n = p.n;
  const count = 8;
  const s = n / count;
  const N = count * count;
  const lumOf = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const la = lumOf(a);
  const lb = lumOf(b);
  if (la > lb * 1.25) b = scale(b, (la / 1.25) / lb);
  else if (lb > la * 1.25) a = scale(a, (lb / 1.25) / la);
  // the flood's tide line (texture rows from the top), wavering a texel or two
  const tideY = Math.round(n * 0.7);
  const tideAt = (x: number) => tideY + Math.round((p.fbm(x, 0, 4, 2, 95) - 0.5) * 6);
  const missing = new Set<number>();
  const cracked = new Set<number>();
  const chipped = new Set<number>();
  // keep the hole and the cracks off the capping row and out of the black damp band
  const pick = () => (1 + Math.floor(p.r() * (count - 3))) * count + Math.floor(p.r() * count);
  missing.add(pick());
  while (cracked.size < 2) {
    const t = pick();
    if (!missing.has(t)) cracked.add(t);
  }
  while (chipped.size < 4) {
    const t = Math.floor(p.r() * N);
    if (!missing.has(t) && !cracked.has(t)) chipped.add(t);
  }
  const cols: RGB[] = [];
  for (let i = 0; i < N; i++) {
    const green = p.r() < 0.14;
    let c = scale(green ? b : a, 0.88 + p.r() * 0.16);
    // each tile drifts on its own: toward nicotine, toward cold grey, or stays cream
    const drift = p.r();
    if (drift < 0.4) c = mixc(c, [c[0] * NICOTINE[0], c[1] * NICOTINE[1], c[2] * NICOTINE[2]], 0.3 + p.r() * 0.6);
    else if (drift < 0.7) {
      const l = (c[0] + c[1] + c[2]) / 3;
      c = mixc(c, [l * 0.94, l * 0.97, l], 0.4 + p.r() * 0.5);
    }
    cols.push(c);
  }
  const grout = scale(mixc(a, b, 0.5), 0.58);
  p.fill((x, y) => {
    const tx = Math.floor(x / s);
    const ty = Math.floor(y / s);
    const lx = x - tx * s;
    const ly = y - ty * s;
    const ti = ty * count + tx;
    // rising damp: 0 above the band, 1 at the floor
    const damp = smooth(n * 0.55, n, y);
    // grout: 1 texel, 2 in the damp rows; dirtier and darker toward the floor
    const gw = damp > 0.35 ? 2 : 1;
    if (lx < gw || ly < gw) return scale(grout, (0.85 + p.r() * 0.3) * (1 - 0.55 * damp));
    if (missing.has(ti)) {
      // bare bed: dark combed adhesive, a ragged lip of broken tile
      if ((lx === gw || ly === gw || lx === s - 1) && p.r() < 0.5) return scale(cols[ti], 0.7);
      return scale(grout, (0.32 + p.fbm(x, y, 16, 2, 5) * 0.2) * ((x + y) % 3 === 0 ? 0.75 : 1));
    }
    let c = cols[ti];
    if (chipped.has(ti) && lx + ly <= gw + 3) return scale(grout, 0.75); // a corner knocked off
    // soft bevel: the glaze catches light along the top, dirt along the bottom
    if (ly === gw) c = scale(c, 1.05);
    if (ly === s - 1 || lx === s - 1) c = scale(c, 0.9);
    // dirt settles in each tile's lower edge
    c = scale(c, 1 - 0.08 * (ly / s) * (ly / s));
    return scale(c, 0.94 + p.fbm(x, y, 8, 2, 4) * 0.12);
  });
  // the damp band: tiles stained dark and green from the floor up to the tide line
  p.img.each((x, y) => {
    const t = tideAt(x);
    if (y > t) {
      const k = 0.55 + 0.25 * smooth(t, n, y) + (p.fbm(x, y, 4, 2, 96) - 0.5) * 0.2;
      p.img.mul(x, y, 1 - 0.5 * k, [0.92, 1, 0.82]);
    } else if (y === t || y === t - 1) p.img.mul(x, y, y === t ? 0.6 : 0.82, [1, 0.95, 0.8]);
    else if (y > n * 0.5) p.img.mul(x, y, 1 - 0.18 * smooth(n * 0.5, t, y), [1, 0.97, 0.88]);
  });
  // two cracked tiles: a dark hairline running across, a pale lip beside it
  for (const ti of cracked) {
    const tx = (ti % count) * s;
    const ty = Math.floor(ti / count) * s;
    let x = tx + 2 + p.r() * 3;
    const slope = 0.6 + p.r() * 0.8;
    for (let y = ty + 2; y < ty + s - 1; y++) {
      x += slope * (0.6 + p.r() * 0.8) * (p.r() < 0.15 ? -1 : 1);
      const xi = Math.min(tx + s - 2, Math.max(tx + 2, Math.round(x)));
      p.img.mul(xi, y, 0.45);
      p.img.mul(xi + 1, y, 1.08);
    }
  }
  // glaze crazing: fine dark lines on a few tiles
  for (let i = 0; i < 3; i++) p.crack(p.r() * n, p.r() * n * 0.6, Math.floor(s * 1.2), 0.18, false);
  p.stains(0.3, 0.3, NICOTINE, 90);
  p.streaks(2, 0.3, RUSTY);
  p.spots(4, 0.25, MOULD);
  p.speckle(0.05);
  p.dirt(0.28);
}

/**
 * A public notice pasted to a pillar (placeholder art): a faceless figure in a
 * distortion suit, its chest screen a white block, over two lines of blocky
 * print, "STAY BRIGHT." and "STAY SAFE.", on yellowed paper. Water has run down
 * it, the print has bled, the bottom corner is torn away. a = paper, b = ink.
 */
const FONT3x5: Record<string, number[]> = {
  S: [7, 4, 7, 1, 7], T: [7, 2, 2, 2, 2], A: [2, 5, 7, 5, 5], Y: [5, 5, 2, 2, 2], B: [6, 5, 6, 5, 6], R: [6, 5, 6, 5, 5],
  I: [7, 2, 2, 2, 7], G: [7, 4, 5, 5, 7], H: [5, 5, 7, 5, 5], F: [7, 4, 6, 4, 4], E: [7, 4, 6, 4, 7], '.': [0, 0, 0, 0, 2], ' ': [0, 0, 0, 0, 0],
};
function notice(p: Painter, a: RGB, b: RGB): void {
  const n = p.n;
  p.fill((x, y) => scale(a, 0.88 + p.fbm(x, y, 8, 2) * 0.2));
  // a heavy border rule
  p.img.each((x, y) => {
    if (x === 2 || x === n - 3 || y === 2 || y === n - 3) p.img.set(x, y, scale(b, 1.2));
  });
  // the figure: head, shoulders, coat; the chest screen left as bare paper, hatched
  const cx = n / 2;
  const top = Math.round(n * 0.1);
  const u = n / 64;
  p.img.each((x, y) => {
    const dx = (x - cx) / u;
    const dy = (y - top) / u;
    const head = (dx * dx) / 16 + ((dy - 5) * (dy - 5)) / 30 < 1;
    const neck = Math.abs(dx) < 2 && dy >= 9 && dy < 12;
    const body = dy >= 11 && dy < 36 && Math.abs(dx) < 7 + Math.min(4, (dy - 11) * 0.8);
    if (head || neck || body) {
      const screen = dy >= 16 && dy < 25 && Math.abs(dx) < 6;
      p.img.set(x, y, screen ? ((x + y) % 2 ? scale(a, 1.08) : scale(a, 0.8)) : scale(b, 0.9 + p.r() * 0.15));
    }
  });
  // two lines of 3x5 block print, scaled to the texture
  const lines = ['STAY BRIGHT.', 'STAY SAFE.'];
  const cw = 4 * u;
  lines.forEach((line, li) => {
    const w = line.length * cw - u;
    const x0 = Math.round((n - w) / 2);
    const y0 = Math.round(n * 0.66 + li * 7 * u);
    for (let ci = 0; ci < line.length; ci++) {
      const rows = FONT3x5[line[ci]] ?? FONT3x5[' '];
      for (let ry = 0; ry < 5; ry++)
        for (let rx = 0; rx < 3; rx++) {
          if (!((rows[ry] >> (2 - rx)) & 1)) continue;
          for (let sy = 0; sy < u; sy++) for (let sx = 0; sx < u; sx++) p.img.set(x0 + ci * cw + rx * u + sx, y0 + ry * u + sy, scale(b, 0.85 + p.r() * 0.2));
        }
    }
  });
  // water ran down from the top: long tide-marked runs, the ink bled a little
  p.streaks(4, 0.35, [1.0, 0.92, 0.7]);
  p.softStains(0.4, 0.45, NICOTINE, 141);
  // the bottom-right corner torn away: what shows is the dark pillar behind
  p.img.each((x, y) => {
    const tear = x + y * 0.8 + (p.r() - 0.5) * 3;
    if (tear > n * 1.62) p.img.set(x, y, [0.07, 0.07, 0.065]);
    else if (tear > n * 1.58) p.img.mul(x, y, 1.15); // a pale torn fibre edge
  });
  p.speckle(0.06);
  p.dirt(0.3);
}
function tvStatic(p: Painter, a: RGB, b: RGB): void {
  const n = p.n;
  const rowGain: number[] = [];
  for (let y = 0; y < n; y++) rowGain.push(0.75 + p.r() * 0.35 + (p.r() < 0.06 ? 0.35 : 0));
  p.fill((x, y) => {
    // horizontally smeared snow: neighbouring pixels share some energy
    const s = 0.6 * hash2(x, y, 7) + 0.4 * hash2(x - 1, y, 7);
    const v = clamp01(Math.pow(s, 1.6) * 1.5 * rowGain[y]);
    return mixc(a, b, v);
  });
}

function rust(p: Painter, a: RGB, b: RGB): void {
  p.fill((x, y) => scale(a, 0.9 + p.fbm(x, y, 8, 2) * 0.15));
  p.img.each((x, y) => {
    const v = p.fbm(x, y, 6, 4, 100);
    const t = smooth(0.45, 0.6, v);
    if (t > 0) {
      const pit = p.fbm(x, y, 32, 1, 101);
      p.img.mix(x, y, scale(b, 0.7 + pit * 0.5), t);
    }
    // blistered paint edge
    if (v > 0.43 && v < 0.47) p.img.mul(x, y, 1.15);
    if (v > 0.47 && v < 0.5) p.img.mul(x, y, 0.7);
  });
  p.streaks(5, 0.3, [1.1, 0.75, 0.5], false);
  p.spots(5, 0.4, [1, 0.8, 0.65]);
  p.speckle(0.12);
  p.dirt(0.3);
}

function asphalt(p: Painter, a: RGB, b: RGB): void {
  p.fill((x, y) => scale(a, 0.85 + p.fbm(x, y, 8, 3) * 0.3));
  for (let i = 0; i < p.n * p.n * 0.12; i++) p.img.mul(p.r() * p.n, p.r() * p.n, p.r() < 0.6 ? 1.35 : 0.7);
  // puddles: smoother, darker, catching light at the edge
  p.img.each((x, y) => {
    const v = p.fbm(x, y, 3, 3, 110);
    if (v > 0.58) {
      p.img.mix(x, y, scale(a, 0.6), 0.6);
      const sheen = p.fbm(x, y, 6, 2, 111);
      if (sheen > 0.6) p.img.mix(x, y, b, (sheen - 0.6) * 1.6);
    } else if (v > 0.55) p.img.mix(x, y, b, 0.25);
  });
  // tar-sealed cracks: dark glossy lines
  for (let i = 0; i < 3; i++) p.crack(p.r() * p.n, p.r() * p.n, Math.floor(p.n * 0.5), 0.55);
  p.speckle(0.1);
  p.dirt(0.25);
}

function wallpaper(p: Painter, a: RGB, b: RGB): void {
  const n = p.n;
  const stripe = n / 8;
  p.fill((x, y) => {
    const sx = mod(x, stripe * 2);
    let c = sx < stripe ? a : mixc(a, b, 0.7);
    // small repeating motif in the pale stripe
    if (sx >= stripe && mod(y + (sx > stripe * 1.5 ? 4 : 0), 8) < 2 && mod(sx - stripe, stripe) > stripe * 0.3 && mod(sx - stripe, stripe) < stripe * 0.7)
      c = scale(b, 0.85);
    return scale(c, 0.9 + p.fbm(x, y, 8, 2) * 0.15);
  });
  // faded and yellowed from the top
  p.img.each((x, y) => p.img.mul(x, y, 1, [1, 0.97, 0.88 + 0.08 * (y / n)]));
  // lifting seam: shadow then a pale torn edge
  const seam = Math.floor(p.r() * n);
  for (let y = 0; y < n; y++) {
    const lift = p.fbm(seam, y, 4, 2, 120) > 0.5;
    p.img.mul(seam, y, lift ? 0.45 : 0.75);
    if (lift) p.img.mix(seam + 1, y, [0.75, 0.72, 0.62], 0.6);
  }
  p.stains(0.35, 0.6, NICOTINE, 121);
  p.streaks(3, 0.3, NICOTINE);
  p.spots(5, 0.45, MOULD);
  p.speckle(0.06);
  p.dirt(0.35);
}

/** Small canvas texture (64-128 px) drawn from a pattern description. */
export function makePlaceholderTexture(id: string, p: TexturePlaceholder): THREE.Texture {
  const size = Math.max(16, Math.min(256, p.size ?? 64));
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const cols = (p.colors.length ? p.colors : ['#555']).map((c) => parseColor(g, c));
  const a = cols[0];
  const b = cols[1] ?? scale(a, 1.25);
  const painter = new Painter(size, hashString(id));
  const pattern = p.pattern as string as ExtendedTexturePattern;

  switch (pattern) {
    case 'noise': concrete(painter, a, b); break;
    case 'checker': checker(painter, a, b); break;
    case 'bricks': bricks(painter, a, b); break;
    case 'planks': planks(painter, a, b); break;
    case 'water': water(painter, a, b); break;
    case 'grime': grime(painter, a, b); break;
    case 'tiles': tiles(painter, a, b); break;
    case 'notice': notice(painter, a, b); break;
    case 'static': tvStatic(painter, a, b); break;
    case 'rust': rust(painter, a, b); break;
    case 'asphalt': asphalt(painter, a, b); break;
    case 'wallpaper': wallpaper(painter, a, b); break;
    case 'solid':
    default: solid(painter, a); break;
  }
  painter.toCanvas(cv);

  const tex = new THREE.CanvasTexture(cv);
  return preparePS1Texture(tex);
}

/** Placeholder image (e.g. logo) as a data URL. */
export function makePlaceholderImage(text: string): string {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#d8d2c4';
  g.font = 'bold 54px "Courier New", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 64);
  return cv.toDataURL('image/png');
}
