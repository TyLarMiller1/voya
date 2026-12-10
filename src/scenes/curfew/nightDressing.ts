import * as THREE from 'three';
import { QUALITY } from '../../rendering/quality';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPS1Material } from '../../rendering/ps1Material';
import { glowMaterialFor, glowQuadGeometry, glowQuads } from '../../rendering/lighting';
import type { GlowDef } from '../../data/schema';

/**
 * The night street's light and weather for 1.3 (and the 2.7 chase on the same route).
 *
 * Glows (sets.json curfew_route `glows`, variant "night"): every glow is merged into ONE additive
 * decal mesh (glowMaterialFor, its quads' brightness in vertex colours; the lit windows draw their
 * cells of the window-states atlas, `tex.window.states`, and keep `fogFloor` of their light in the
 * fog, everything else fades to black with distance), so the sodium pools
 * under 25 lamps cost one draw call, the lit windows three. A glow's quads can be dimmed one by
 * one at runtime (`GlowMesh.setQuad`: the windows put out as the curfew sirens start) by writing
 * the quad's vertex colours in place (no allocation; uploaded only when one changed).
 *
 * Rain: a light drizzle around the eye, `RAIN_N` thin streaks in a RAIN_W x RAIN_W x RAIN_H box
 * centred on the camera. Each streak has a fixed place in a world-anchored lattice that wraps
 * round the camera (so walking through the rain moves past it, never with it), falls at
 * RAIN_SPEED with a little wind slant, and turns its width toward the eye every frame. One
 * dynamic geometry, rewritten in place (no allocation), one draw call.
 *
 * Unreal: glows are decal actors (DT_Glows: deferred decals with an emissive material, the
 * windows a material parameter per window instance); the rain a Niagara GPU sprite emitter
 * attached to the camera with world-space particles.
 */

export interface GlowMesh {
  id: string;
  mesh: THREE.Mesh;
  mat: THREE.MeshLambertMaterial;
  /** The glow's rest opacity (data). */
  base: number;
  /** Per quad: its data brightness (c). */
  c: Float32Array;
  /** Per quad: its current level (0..1, multiplies c). */
  level: Float32Array;
  /** Vertices per quad in the merged geometry. */
  vpq: number;
  dirty: boolean;
}

/** Build every glow of a list into one merged additive mesh each, added to `scene`. Load time only. */
export function buildGlowMeshes(
  scene: THREE.Scene,
  list: readonly GlowDef[],
  variant: string,
  own: <T extends THREE.Material>(m: T) => T,
  ownGeometry: (mesh: THREE.Mesh, geo: THREE.BufferGeometry) => void,
  texture?: (id: string) => THREE.Texture,
): Map<string, GlowMesh> {
  const out = new Map<string, GlowMesh>();
  for (const g of list) {
    if (g.variant !== undefined && g.variant !== variant) continue;
    const quads = glowQuads(g);
    if (!quads.length) continue;
    const mat = own(glowMaterialFor(g, texture));
    mat.vertexColors = true;
    const geos: THREE.BufferGeometry[] = [];
    const c = new Float32Array(quads.length);
    for (let i = 0; i < quads.length; i++) {
      c[i] = quads[i].c ?? 1;
      geos.push(glowQuadGeometry(g, quads[i]));
    }
    const vpq = geos[0].getAttribute('position').count;
    const geo = (geos.length === 1 ? geos[0] : mergeGeometries(geos, false))!;
    if (geo !== geos[0]) for (const pg of geos) pg.dispose();
    const mesh = new THREE.Mesh(geo, mat);
    ownGeometry(mesh, geo);
    mesh.name = `glow:${g.id}`;
    mesh.renderOrder = 1;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
    out.set(g.id, { id: g.id, mesh, mat, base: g.opacity, c, level: new Float32Array(quads.length).fill(1), vpq, dirty: false });
  }
  return out;
}

/** Set one quad's level (0..1) of a merged glow; uploaded by flushGlow. Allocation-free. */
export function setGlowQuad(g: GlowMesh, i: number, level: number): void {
  if (g.level[i] === level) return;
  g.level[i] = level;
  const col = g.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
  const arr = col.array as Float32Array;
  const v = g.c[i] * level;
  for (let k = i * g.vpq * 3, n = k + g.vpq * 3; k < n; k++) arr[k] = v;
  g.dirty = true;
}

/** Upload a merged glow's vertex colours if a quad changed this frame. */
export function flushGlow(g: GlowMesh): void {
  if (!g.dirty) return;
  g.dirty = false;
  (g.mesh.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
}

// ---------------------------------------------------------------- rain

/** Streaks, the box they fill round the eye (m), their fall (m/s) and the wind's slant (m per m of fall). */
export const RAIN_N = 340;
const RAIN_W = 16;
const RAIN_H = 9;
const RAIN_SPEED = 8.5;
const RAIN_SLANT_X = 0.07;
const RAIN_SLANT_Z = 0.03;
/**
 * A streak's half width (m): `RAIN_HALF_NEAR` + `RAIN_HALF_PER_M` per metre from the eye, about a
 * pixel and a half of a 1080-row picture across at any distance (the 65 degree view: one such
 * pixel is 1.18 mm per metre). Until Phase 8 it was one pixel of the 320x240 picture (0.003 +
 * 0.0019 d), which at display resolution drew every streak as a 3 px bar.
 */
export const RAIN_HALF_NEAR = 0.0012;
export const RAIN_HALF_PER_M = 0.0008;
/** The streaks' own light: brighter than the old wide streak's #8b98a3, so the thinner line keeps the rain's weight at the scenes' opacities. */
const RAIN_COLOR = '#aab8c3';

export class Rain {
  readonly mesh: THREE.Mesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly pos: Float32Array;
  /** Per streak: lattice x, z, phase y (m), length (m). */
  private readonly sx = new Float32Array(RAIN_N);
  private readonly sz = new Float32Array(RAIN_N);
  private readonly sy = new Float32Array(RAIN_N);
  private readonly sl = new Float32Array(RAIN_N);
  private fall = 0;

  constructor(opacity: number) {
    let seed = 0x13a7c0de;
    const rnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 100000) / 100000;
    };
    for (let i = 0; i < RAIN_N; i++) {
      this.sx[i] = rnd() * RAIN_W;
      this.sz[i] = rnd() * RAIN_W;
      this.sy[i] = rnd() * RAIN_H;
      this.sl[i] = 0.32 + rnd() * 0.3;
    }
    this.pos = new Float32Array(RAIN_N * 4 * 3);
    const idx = new Uint16Array(RAIN_N * 6);
    for (let i = 0; i < RAIN_N; i++) {
      const b = i * 4;
      idx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6);
    }
    this.geo = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(this.pos, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', pa);
    const nrm = new Float32Array(RAIN_N * 4 * 3);
    for (let i = 0; i < RAIN_N * 4; i++) nrm[i * 3 + 1] = 1;
    this.geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = createPS1Material({ color: '#000000', emissive: RAIN_COLOR, transparent: true, opacity, side: THREE.DoubleSide, noSnap: true });
    mat.depthWrite = false;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'rain';
    // the graphics tier's share of the streaks (quality.ts `particles`: 0.6 on low), fixed for the scene's life
    this.geo.setDrawRange(0, Math.max(1, Math.round(RAIN_N * QUALITY.particles)) * 6);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  get material(): THREE.MeshLambertMaterial {
    return this.mesh.material as THREE.MeshLambertMaterial;
  }

  get geometry(): THREE.BufferGeometry {
    return this.geo;
  }

  /** Fall by dt and wrap the streaks round the eye (world position ex, ey, ez). Allocation-free. */
  update(dt: number, ex: number, ey: number, ez: number): void {
    this.fall += RAIN_SPEED * dt;
    if (this.fall > RAIN_H * 64) this.fall -= RAIN_H * 64;
    const x0 = ex - RAIN_W / 2;
    const z0 = ez - RAIN_W / 2;
    const y0 = ey - 3;
    const p = this.pos;
    for (let i = 0; i < RAIN_N; i++) {
      // world-anchored lattice place, wrapped into the box round the eye
      let lx = (this.sx[i] - x0) % RAIN_W;
      if (lx < 0) lx += RAIN_W;
      let lz = (this.sz[i] - z0) % RAIN_W;
      if (lz < 0) lz += RAIN_W;
      let ly = (this.sy[i] - this.fall) % RAIN_H;
      if (ly < 0) ly += RAIN_H;
      const x = x0 + lx;
      const z = z0 + lz;
      const y = y0 + ly;
      const l = this.sl[i];
      // width across the view: about a display pixel and a half at any distance
      const dx = x - ex;
      const dz = z - ez;
      const d = Math.sqrt(dx * dx + dz * dz) || 1;
      const w = RAIN_HALF_NEAR + d * RAIN_HALF_PER_M;
      const rx = (-dz / d) * w;
      const rz = (dx / d) * w;
      const tx = RAIN_SLANT_X * l;
      const tz = RAIN_SLANT_Z * l;
      const k = i * 12;
      p[k] = x - rx;
      p[k + 1] = y;
      p[k + 2] = z - rz;
      p[k + 3] = x + rx;
      p[k + 4] = y;
      p[k + 5] = z + rz;
      p[k + 6] = x + rx + tx;
      p[k + 7] = y + l;
      p[k + 8] = z + rz + tz;
      p[k + 9] = x - rx + tx;
      p[k + 10] = y + l;
      p[k + 11] = z - rz + tz;
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }
}
