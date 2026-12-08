import * as THREE from 'three';
import type { GlowDef } from '../../data/schema';
import { createGlowMaterial, setGlowStep } from '../../assets/placeholderModels';
import { glowQuads } from '../../rendering/lighting';

/**
 * "Neighbors' suit screens glow through the walls" (1.7): cold static light that was not there a
 * moment ago, at chest height on the plaster, as if someone stood right behind the wall facing in,
 * and in windows across the street, one by one. Each source is a glow of the scene's data
 * (scenes.json 1_7 `glows`, ids listed by the scene: a soft halo and a screen-shaped core, additive
 * decals, one draw each) whose opacity the scene drives: `level` 0..1 (the bleed rising, held,
 * cut), times a stepped 15 Hz flicker of a screen's static (a hash of the step, per source, so no
 * two breathe together; REDUCE FLASHING: a slow smooth drift instead) over a slow breath (~4.5 s,
 * +-14 %). Their falloff is `bleed` (FEEL p4r8 #3: the `panel` oblong read as a flat grey card): an
 * uneven cornerless blob in a cold blue-green, crawling with the static's coarse cells, re-rolled on
 * the same 15 Hz steps as the flicker (REDUCE FLASHING: twice a second). Sources come up staggered
 * by `delay` (s, per source, from the scene's data order) so the room fills one neighbour at a time.
 * No allocation per frame. Unreal: decal actors (M_ScreenBleed: an emissive with a flicker
 * parameter) faded by the level Blueprint; DT_Glows carries their placement.
 */

/** A deterministic hash of an integer step and a seed, 0..1. */
export function stepNoise(step: number, seed: number): number {
  let h = (step * 374761393 + seed * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** The static's flicker for a source at time `t`: 15 Hz steps between 0.55 and 1 (calm: a slow drift 0.75..1). */
export function staticBreath(t: number, seed: number, calm: boolean): number {
  if (calm) return 0.875 + 0.125 * Math.sin(t * 0.9 + seed * 1.7);
  const s = Math.floor(t * 15);
  return 0.55 + 0.45 * stepNoise(s, seed);
}

interface Source {
  meshes: THREE.Mesh[];
  mat: THREE.MeshLambertMaterial;
  base: number;
  delay: number;
  seed: number;
}

export class ScreenBleed {
  /** 0 (dark) .. 1 (every source up): where the bleed stands. */
  private levelNow = 0;
  private target = 0;
  private rate = 1;
  /** Seconds since the bleed began rising (the stagger counts from here). */
  private t = 0;
  private readonly sources: Source[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];

  /** Build the glows `defs` (one material each, a mesh per quad) into `scene`; `stagger` s between one source and the next. */
  constructor(scene: THREE.Scene, defs: readonly GlowDef[], stagger: number) {
    for (let i = 0; i < defs.length; i++) {
      const g = defs[i];
      const quads = glowQuads(g);
      if (!quads.length) continue;
      const q0 = quads[0];
      const mat = createGlowMaterial(g.color, 0, false, g.falloff ?? 'radial', q0.w / q0.h);
      const meshes: THREE.Mesh[] = [];
      for (const q of quads) {
        const geo = new THREE.PlaneGeometry(q.w, q.h);
        this.geos.push(geo);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(q.pos[0], q.pos[1], q.pos[2]);
        mesh.rotation.set(q.rx ?? 0, q.ry ?? 0, 0, 'YXZ');
        mesh.name = `bleed:${g.id}`;
        mesh.renderOrder = 1;
        mesh.visible = false;
        scene.add(mesh);
        meshes.push(mesh);
      }
      this.sources.push({ meshes, mat, base: g.opacity, delay: i * stagger, seed: i + 1 });
    }
  }

  /** Rise to `level` (0..1) over `seconds`; from dark the stagger starts over. */
  to(level: number, seconds: number): void {
    if (this.levelNow <= 0.001 && level > 0) this.t = 0;
    this.target = level;
    this.rate = seconds > 0 ? 1 / seconds : Infinity;
  }

  /** Cut to dark at once (the static drops out: the silence before the knock). */
  cut(): void {
    this.target = this.levelNow = 0;
    for (let i = 0; i < this.sources.length; i++) {
      const src = this.sources[i];
      src.mat.opacity = 0;
      for (let k = 0; k < src.meshes.length; k++) src.meshes[k].visible = false;
    }
  }

  get level(): number {
    return this.levelNow;
  }

  update(dt: number, calm: boolean): void {
    if (this.levelNow === this.target && this.levelNow === 0) return;
    this.t += dt;
    const step = this.rate * dt;
    this.levelNow = this.target > this.levelNow ? Math.min(this.target, this.levelNow + step) : Math.max(this.target, this.levelNow - step);
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i];
      // each source comes up on its own beat (rising only: falling, they go together)
      const rising = this.target >= this.levelNow;
      const own = rising ? Math.min(this.levelNow, Math.max(0, (this.t - s.delay) * this.rate)) : this.levelNow;
      // the static's 15 Hz flicker over a slow breath (someone standing behind the plaster, ~4.5 s)
      const breath = 0.86 + 0.14 * Math.sin(this.t * 1.4 + s.seed * 2.1);
      const o = s.base * own * staticBreath(this.t, s.seed, calm) * breath;
      s.mat.opacity = o;
      // the static crawling in it: its cells re-rolled with the flicker's steps (calm: slowly)
      setGlowStep(s.mat, Math.floor(this.t * (calm ? 2 : 15)) + s.seed * 101);
      const on = o > 0.002;
      for (let k = 0; k < s.meshes.length; k++) s.meshes[k].visible = on;
    }
  }

  /** The materials and geometries (the scene's: freed with it). */
  dispose(): void {
    for (const s of this.sources) {
      for (const m of s.meshes) m.removeFromParent();
      s.mat.dispose();
    }
    for (const g of this.geos) g.dispose();
  }
}
