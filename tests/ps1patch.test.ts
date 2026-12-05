import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { patchPS1 } from '../src/rendering/ps1Material';

/**
 * The PS1 look patches Three's own shader chunks by name (ps1Material.ts,
 * replaceOnce). It throws only in DEV; a production build would warn once
 * and silently lose the vertex snap / affine / Gouraud look. `three` is
 * pinned, but this test is what makes an upgrade fail CI instead of shipping
 * a clean modern render.
 *
 * PATCH_TARGETS duplicates the chunk names patchPS1 replaces (ps1Material.ts
 * does not export its list): keep it in step when a patch is added. The
 * second test runs the real onBeforeCompile over Three's real shaders, so a
 * target added there and forgotten here still fails.
 */
const PATCH_TARGETS = {
  // every patched material
  vertex: ['#include <common>', '#include <project_vertex>'],
  fragment: ['#include <common>', '#include <map_fragment>'],
  // MeshLambertMaterial (createPS1Material): Gouraud lighting replaces the per-pixel loops
  lambertFragment: ['#include <lights_fragment_begin>', '#include <lights_fragment_maps>', '#include <lights_fragment_end>'],
};

/** Shader libs patchPS1 may meet: Lambert (createPS1Material, every scene material) and Basic (patchPS1 takes any material; an unlit one must work too). */
const LIBS = { lambert: 'MeshLambertMaterial', basic: 'MeshBasicMaterial' } as const;

describe('PS1 shader patch targets exist in the pinned Three.js', () => {
  it('ShaderLib.lambert and ShaderLib.basic contain every chunk the patch replaces', () => {
    for (const lib of Object.keys(LIBS) as (keyof typeof LIBS)[]) {
      const { vertexShader, fragmentShader } = THREE.ShaderLib[lib];
      for (const t of PATCH_TARGETS.vertex) expect(vertexShader, `${lib} vertex: ${t}`).toContain(t);
      for (const t of PATCH_TARGETS.fragment) expect(fragmentShader, `${lib} fragment: ${t}`).toContain(t);
    }
    for (const t of PATCH_TARGETS.lambertFragment) expect(THREE.ShaderLib.lambert.fragmentShader, `lambert fragment: ${t}`).toContain(t);
  });

  afterEach(() => vi.restoreAllMocks());

  it.each(Object.entries(LIBS))('patchPS1 on %s compiles against the real chunks with no missing target', (lib, type) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const mat = patchPS1(type === 'MeshLambertMaterial' ? new THREE.MeshLambertMaterial() : new THREE.MeshBasicMaterial());
    const src = THREE.ShaderLib[lib as keyof typeof LIBS];
    const shader = { vertexShader: src.vertexShader, fragmentShader: src.fragmentShader, uniforms: {} as Record<string, unknown> };
    // throws in DEV (vitest) or warns otherwise when a chunk is missing
    expect(() => mat.onBeforeCompile(shader as never, {} as never)).not.toThrow();
    expect(warn).not.toHaveBeenCalled();
    // the patch really went in
    expect(shader.vertexShader).toContain('uSnapRes');
    expect(shader.fragmentShader).toContain('vPs1Uv');
    expect(shader.uniforms).toHaveProperty('uJitter');
    if (type === 'MeshLambertMaterial') {
      expect(shader.vertexShader).toContain('vPs1LightFront');
      for (const t of PATCH_TARGETS.lambertFragment) expect(shader.fragmentShader).not.toContain(t);
    }
  });
});
