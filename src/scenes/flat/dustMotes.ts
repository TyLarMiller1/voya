import * as THREE from 'three';
import { QUALITY } from '../../rendering/quality';
import { createGlowMaterial } from '../../assets/placeholderModels';

/**
 * Dust in a beam of light (P.2's dawn: the bedroom window's light across the first shot, the
 * shaft on the two dead sets). Each mote is a pair of tiny crossed glow
 * quads (one facing z, one facing x, so it reads from any side) in one merged mesh and one
 * draw call; every frame the positions are rewritten in place (no allocation): a slow wander
 * round its home point (rise and sink, never fall), and a size that swells and shrinks to
 * nothing on its own phase, so a mote catches the light, turns out of it and catches it again.
 * Placement is deterministic (a fixed hash, never Math.random).
 * Unreal: a Niagara GPU sprite emitter per beam volume (spawn in a box, curl-noise drift,
 * sprite size over a sine), M_DustMote additive.
 */
export interface MoteVolume {
  /** Box centre and half-extents (world, m). */
  centre: readonly [number, number, number];
  half: readonly [number, number, number];
  /** Share of the motes in this volume (0..1; the shares should add up to 1). */
  share: number;
}

/**
 * A mote's size at its brightest (m): about two and a half display pixels across at 3 m (1080
 * rows), its radial falloff leaving a core of one. It was 0.022 until Phase 8 (a pixel and a half
 * of the 320x240 picture), which at display resolution drew each mote as a soft 6 px ball.
 */
export const SIZE = 0.009;
/** How far a mote wanders from its home (m, per axis). */
const WANDER = [0.16, 0.12, 0.16] as const;

function hash(i: number, k: number): number {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class DustMotes {
  readonly mesh: THREE.Mesh;
  private readonly home: Float32Array;
  private readonly phase: Float32Array;
  private readonly pos: THREE.BufferAttribute;
  private readonly n: number;
  private readonly rate: number;
  private t = 0;

  /**
   * `count` motes over `volumes`; `drift` their speed (m/s, roughly); `own` registers the
   * material with the scene (freed on dispose); the geometry is the scene's (ownGeometry).
   */
  constructor(count: number, volumes: readonly MoteVolume[], drift: number, color: THREE.ColorRepresentation, opacity: number, own: <T extends THREE.Material>(m: T) => T) {
    const n = (this.n = Math.max(0, Math.floor(count)));
    this.rate = drift / Math.max(1e-3, WANDER[0]);
    this.home = new Float32Array(n * 3);
    this.phase = new Float32Array(n * 4);
    let vi = 0;
    let acc = volumes.length ? volumes[0].share : 1;
    for (let i = 0; i < n; i++) {
      while (vi < volumes.length - 1 && (i + 0.5) / n > acc) acc += volumes[++vi].share;
      const v = volumes[vi];
      for (let k = 0; k < 3; k++) this.home[i * 3 + k] = v.centre[k] + (hash(i, k) * 2 - 1) * v.half[k];
      for (let k = 0; k < 4; k++) this.phase[i * 4 + k] = hash(i, k + 3) * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    // 2 quads x 4 vertices per mote; uv for the glow's radial falloff
    const position = new Float32Array(n * 8 * 3);
    const uv = new Float32Array(n * 8 * 2);
    const index: number[] = [];
    for (let i = 0; i < n; i++) {
      for (let q = 0; q < 2; q++) {
        const b = i * 8 + q * 4;
        uv.set([0, 0, 1, 0, 1, 1, 0, 1], b * 2);
        index.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
    this.pos = new THREE.BufferAttribute(position, 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(index);
    // the graphics tier's share of the motes (quality.ts `particles`: 0.6 on low), fixed for the scene's life
    geo.setDrawRange(0, Math.max(1, Math.round(n * QUALITY.particles)) * 12);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    const mat = own(createGlowMaterial(color, opacity, false, 'radial'));
    mat.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.update(0);
  }

  /** Advance the drift by `dt` seconds (game time) and rewrite the quads in place. */
  update(dt: number): void {
    this.t += dt;
    const t = this.t * this.rate;
    const p = this.pos.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const ph = i * 4;
      const a = this.phase[ph];
      const b = this.phase[ph + 1];
      const c = this.phase[ph + 2];
      const x = this.home[i * 3] + WANDER[0] * Math.sin(t * 0.61 + a) * Math.cos(t * 0.23 + b);
      // a slow rise and sink: warm air off the floor, never a fall
      const y = this.home[i * 3 + 1] + WANDER[1] * Math.sin(t * 0.37 + b);
      const z = this.home[i * 3 + 2] + WANDER[2] * Math.cos(t * 0.53 + c) * Math.sin(t * 0.19 + a);
      // catching the light and turning out of it
      const s = Math.max(0, Math.sin(this.t * (0.5 + 0.35 * (this.phase[ph + 3] / 6.283)) + c)) * SIZE * 0.5;
      const o = i * 24;
      // quad facing z
      p[o] = x - s; p[o + 1] = y - s; p[o + 2] = z;
      p[o + 3] = x + s; p[o + 4] = y - s; p[o + 5] = z;
      p[o + 6] = x + s; p[o + 7] = y + s; p[o + 8] = z;
      p[o + 9] = x - s; p[o + 10] = y + s; p[o + 11] = z;
      // quad facing x
      p[o + 12] = x; p[o + 13] = y - s; p[o + 14] = z - s;
      p[o + 15] = x; p[o + 16] = y - s; p[o + 17] = z + s;
      p[o + 18] = x; p[o + 19] = y + s; p[o + 20] = z + s;
      p[o + 21] = x; p[o + 22] = y + s; p[o + 23] = z - s;
    }
    this.pos.needsUpdate = true;
  }
}
