import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PS1_PATCH_TARGETS as PATCH_TARGETS, clonePS1, createPS1Material, isPS1Material, patchPS1 } from '../src/rendering/ps1Material';

/**
 * The PS1 look patches Three's own shader chunks by name (ps1Material.ts,
 * replaceOnce). It throws only in DEV; a production build would warn once
 * and silently lose the vertex snap / affine / Gouraud look. `three` is
 * pinned, but this test is what makes an upgrade fail CI instead of shipping
 * a clean modern render.
 *
 * The chunk names come from ps1Material.ts (PS1_PATCH_TARGETS), the list the
 * patch itself uses; the second test runs the real onBeforeCompile over
 * Three's real shaders as well.
 */
/** Shader libs patchPS1 may meet: Lambert (createPS1Material, every scene material) and Basic (patchPS1 takes any material; an unlit one must work too). */
const LIBS = { lambert: 'MeshLambertMaterial', basic: 'MeshBasicMaterial' } as const;

describe('PS1 shader patch targets exist in the pinned Three.js', () => {
  it('ShaderLib.lambert and ShaderLib.basic contain every chunk the patch replaces', () => {
    for (const lib of Object.keys(LIBS) as (keyof typeof LIBS)[]) {
      const { vertexShader, fragmentShader } = THREE.ShaderLib[lib];
      for (const t of PATCH_TARGETS.vertex) expect(vertexShader, `${lib} vertex: ${t}`).toContain(t);
      for (const t of PATCH_TARGETS.fragment) expect(fragmentShader, `${lib} fragment: ${t}`).toContain(t);
    }
    for (const t of PATCH_TARGETS.gouraudFragment) expect(THREE.ShaderLib.lambert.fragmentShader, `lambert fragment: ${t}`).toContain(t);
    // glow / static materials (placeholderModels, Lambert via createPS1Material) patch the emissive chunk
    for (const t of PATCH_TARGETS.emissive) expect(THREE.ShaderLib.lambert.fragmentShader, `lambert emissive: ${t}`).toContain(t);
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
      for (const t of PATCH_TARGETS.gouraudFragment) expect(shader.fragmentShader).not.toContain(t);
    }
  });
});

describe('clonePS1: a copied material keeps the PS1 patch', () => {
  it('three\'s own clone() drops it (why clonePS1 exists)', () => {
    const src = createPS1Material({ noSnap: true });
    const plain = src.clone();
    expect(isPS1Material(plain)).toBe(false);
    expect(plain.customProgramCacheKey()).not.toBe('ps1-gouraud');
  });

  it('keeps the patch, the defines and the shared prelit gain; the copy is its own material', () => {
    const gain = { value: 0.5 };
    const src = createPS1Material({ baked: true, bakeGain: gain, noSnap: true, color: '#336699' });
    const copy = clonePS1(src);
    expect(copy).not.toBe(src);
    expect(isPS1Material(copy)).toBe(true);
    expect(copy.customProgramCacheKey()).toBe('ps1-gouraud');
    expect(copy.defines).toEqual({ PS1_NO_SNAP: '', PS1_BAKED: '' });
    expect(copy.defines).not.toBe(src.defines);
    expect(copy.userData.ps1BakeGain).toBe(gain);
    expect(copy.color.getHexString()).toBe('336699');
    copy.color.set('#ffffff');
    expect(src.color.getHexString()).toBe('336699');
    // the copy's program really is the patched one
    const shader = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} as Record<string, { value: number }> };
    copy.onBeforeCompile(shader as never, {} as never);
    expect(shader.vertexShader).toContain('uSnapRes');
    expect(shader.uniforms.uPs1BakeGain).toBe(gain);
  });

  it('a stock material passed in comes out patched', () => {
    expect(isPS1Material(clonePS1(new THREE.MeshLambertMaterial()))).toBe(true);
  });

  it('no game code clones a material any other way', () => {
    // a material's clone() outside ps1Material.ts is the bug clonePS1 fixes (testRoom.ts's
    // pendant shade rendered as stock Lambert); smoke `ps1Materials` checks the live graphs
    const bad: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (f.endsWith('.ts') && !p.endsWith('ps1Material.ts')) {
          readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
            if (/(material|Material|Mat|mat)\b[\w\s.[\]]*\)?\.clone\(\)/.test(line) && !/matrix|Matrix/.test(line)) bad.push(`${p}:${i + 1}: ${line.trim()}`);
          });
        }
      }
    };
    walk(join(__dirname, '..', 'src'));
    expect(bad).toEqual([]);
  });
});
