import * as THREE from 'three';
import { createGlowMaterial } from '../../assets/placeholderModels';

/**
 * Steam off the kettle's spout and the mug (1.5, 1.6): a handful of soft puffs rising from a
 * point, swelling and thinning as they go, leaning a little with the room's draught. Each puff
 * is two crossed quads of one additive glow material (`halo` falloff: no quad edge ever shows,
 * dithered to the post pass's levels); every puff of a plume is one merged mesh, moved in
 * place each frame (no allocation), its brightness through the vertex colour. `level` (0..1)
 * is how hard it steams: a boiling kettle 1, a cup of tea ~0.4, the tea gone cold 0 (the puffs
 * already up finish rising and fade; none start).
 *
 * Unreal: a Niagara sprite emitter (spawn rate x level, size over life, alpha over life,
 * a small curl noise), translucent unlit, its colour from the scene's light.
 */
export interface SteamOptions {
  puffs: number;
  /** Seconds a puff lives. */
  life: number;
  /** Rise speed (m/s) and the puff's size at birth and death (m, half-width). */
  rise: number;
  size0: number;
  size1: number;
  /** Peak brightness of a puff (the glow's vertex colour). */
  bright: number;
  /** Draught: lean (m/s) along x and z. */
  lean: [number, number];
}

export class SteamPlume {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial;
  level = 0;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly age: Float32Array;
  private readonly seed: Float32Array;
  private readonly origin = new THREE.Vector3();
  private t = 0;

  constructor(
    origin: THREE.Vector3,
    readonly o: SteamOptions,
    color: THREE.ColorRepresentation = '#c4c8c4',
  ) {
    this.origin.copy(origin);
    const n = o.puffs;
    this.pos = new Float32Array(n * 8 * 3);
    this.col = new Float32Array(n * 8 * 3);
    this.age = new Float32Array(n).fill(-1);
    this.seed = new Float32Array(n);
    const uv = new Float32Array(n * 8 * 2);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const b = i * 8;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3, b + 4, b + 6, b + 5, b + 5, b + 6, b + 7);
      for (let q = 0; q < 2; q++) {
        const u = (b + q * 4) * 2;
        uv.set([0, 1, 1, 1, 0, 0, 1, 0], u);
      }
      this.seed[i] = Math.random();
      // staggered so a plume never starts as one clump
      this.age[i] = -(i / n) * o.life;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(origin.clone().setY(origin.y + o.rise * o.life * 0.5), o.rise * o.life + o.size1 * 2);
    this.material = createGlowMaterial(color, 1, false, 'halo');
    this.material.vertexColors = true;
    this.material.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = true;
    this.update(0);
  }

  /** Per frame (no allocation). */
  update(dt: number): void {
    this.t += dt;
    const o = this.o;
    const p = this.pos;
    const c = this.col;
    const ox = this.origin.x;
    const oy = this.origin.y;
    const oz = this.origin.z;
    for (let i = 0; i < o.puffs; i++) {
      let a = this.age[i] + dt;
      if (a >= o.life) a = this.level > 0.02 ? a - o.life : o.life; // reborn only while it steams
      this.age[i] = a;
      const k = a < 0 || a >= o.life ? -1 : a / o.life;
      const s = this.seed[i];
      const alive = k >= 0;
      // up, swelling, curling a little, leaning with the draught
      const kk = alive ? k : 0;
      const y = oy + kk * o.rise * o.life * (0.8 + 0.4 * s);
      const curl = Math.sin(this.t * (1.3 + s) + s * 6.28) * 0.012 * kk;
      const x = ox + o.lean[0] * a + curl;
      const z = oz + o.lean[1] * a + Math.cos(this.t * (1.1 + s) + s * 3.1) * 0.012 * kk;
      const r = alive ? o.size0 + (o.size1 - o.size0) * kk : 0;
      // fade in fast, out slow; the plume's level scales the puffs born under it
      const f = alive ? Math.min(1, k * 6) * (1 - k) * (1 - k) * o.bright * Math.min(1, this.level * 1.2) : 0;
      const v = i * 24;
      p[v] = x - r; p[v + 1] = y + r; p[v + 2] = z;
      p[v + 3] = x + r; p[v + 4] = y + r; p[v + 5] = z;
      p[v + 6] = x - r; p[v + 7] = y - r; p[v + 8] = z;
      p[v + 9] = x + r; p[v + 10] = y - r; p[v + 11] = z;
      p[v + 12] = x; p[v + 13] = y + r; p[v + 14] = z - r;
      p[v + 15] = x; p[v + 16] = y + r; p[v + 17] = z + r;
      p[v + 18] = x; p[v + 19] = y - r; p[v + 20] = z - r;
      p[v + 21] = x; p[v + 22] = y - r; p[v + 23] = z + r;
      for (let j = 0; j < 24; j++) c[v + j] = f;
    }
    const g = this.mesh.geometry;
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
