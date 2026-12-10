import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PS1_PATCH_TARGETS as PATCH_TARGETS, PS1_PROGRAM_KEY, LIFT_FLOOR, clonePS1, createPS1Material, isPS1Material, patchPS1, preparePS1Texture, ps1Uniforms, setSkyLift } from '../src/rendering/ps1Material';

/**
 * The PS1 look patches Three's own shader chunks by name (ps1Material.ts,
 * replaceOnce). It throws only in DEV; a production build would warn once
 * and silently lose the sky lift, the prelit light and the cut-out test (Phase 8: the
 * vertex snap, the affine warp and the Gouraud light are gone, and must stay gone). `three` is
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
    for (const t of PATCH_TARGETS.litFragment) expect(THREE.ShaderLib.lambert.fragmentShader, `lambert fragment: ${t}`).toContain(t);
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
    expect(shader.fragmentShader).toContain('uLiftSky');
    expect(shader.uniforms).toHaveProperty('uLiftSky', ps1Uniforms.uLiftSky);
    expect(shader.uniforms).toHaveProperty('uBakeAll', ps1Uniforms.uBakeAll);
    expect(shader.vertexShader).toContain('ps1Baked');
    if (type === 'MeshLambertMaterial') {
      // the sky lift and the prelit light are added to three's own per-pixel light, which stays
      expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse += mix( uLiftGround, uLiftSky');
      for (const t of ['#include <lights_fragment_begin>', '#include <lights_fragment_maps>', '#include <lights_fragment_end>']) expect(shader.fragmentShader).toContain(t);
    }
  });

  it.each(Object.entries(LIBS))('the PS1 distortions are gone from %s: no vertex snap, no affine warp, no per-vertex light', (lib, type) => {
    const mat = patchPS1(type === 'MeshLambertMaterial' ? new THREE.MeshLambertMaterial() : new THREE.MeshBasicMaterial());
    const src = THREE.ShaderLib[lib as keyof typeof LIBS];
    const shader = { vertexShader: src.vertexShader, fragmentShader: src.fragmentShader, uniforms: {} as Record<string, unknown> };
    mat.onBeforeCompile(shader as never, {} as never);
    for (const gone of ['uSnapRes', 'uJitter', 'uAffine', 'vPs1Uv', 'vPs1LightFront', 'floor(ps1Pos']) {
      expect(shader.vertexShader, gone).not.toContain(gone);
      expect(shader.fragmentShader, gone).not.toContain(gone);
    }
    // the vertex stage projects exactly as three does (nothing moves gl_Position after project_vertex)
    expect(shader.vertexShader).toContain('#include <project_vertex>');
    expect(shader.vertexShader.split('gl_Position').length).toBe(src.vertexShader.split('gl_Position').length);
    // textures are sampled perspective-correct, at three's own uv
    expect(shader.fragmentShader).toContain('texture2D(map, vMapUv)');
  });

  it('world textures are filtered: bilinear, trilinear mipmaps, anisotropy (never nearest)', () => {
    const t = preparePS1Texture(new THREE.Texture());
    expect(t.magFilter).toBe(THREE.LinearFilter);
    expect(t.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(t.generateMipmaps).toBe(true);
    expect(t.anisotropy).toBeGreaterThanOrEqual(4);
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
  });

  it('the sky lift follows the scene ambient, brighter from above than below, never zero in a lit scene', () => {
    setSkyLift({ color: '#26303c', intensity: 0.16 });
    const sky = ps1Uniforms.uLiftSky.value;
    const ground = ps1Uniforms.uLiftGround.value;
    expect(sky.g).toBeGreaterThan(ground.g);
    expect(ground.g).toBeGreaterThan(0);
    expect(sky.b).toBeGreaterThan(sky.r); // the cold ambient keeps its colour
    const dark = sky.g;
    setSkyLift({ color: '#000000', intensity: 0 });
    expect(ps1Uniforms.uLiftSky.value.g).toBeCloseTo(LIFT_FLOOR, 5); // the floor: walls show in the darkest scene
    expect(LIFT_FLOOR).toBeGreaterThanOrEqual(0.08);
    setSkyLift({ color: '#8e989c', intensity: 0.7 });
    // a grey day: mostly its own ambient, the floor shrunk (not washed out)
    expect(ps1Uniforms.uLiftSky.value.g).toBeGreaterThan(dark * 1.5);
    expect(ps1Uniforms.uLiftSky.value.g).toBeLessThan(0.3);
    setSkyLift(null);
    expect(ps1Uniforms.uLiftSky.value.g).toBe(0);
    expect(ps1Uniforms.uLiftGround.value.g).toBe(0);
  });
});

describe('clonePS1: a copied material keeps the PS1 patch', () => {
  it('three\'s own clone() drops it (why clonePS1 exists)', () => {
    const src = createPS1Material({ noSnap: true });
    const plain = src.clone();
    expect(isPS1Material(plain)).toBe(false);
    expect(plain.customProgramCacheKey()).not.toBe(PS1_PROGRAM_KEY);
  });

  it('keeps the patch, the defines and the shared prelit gain; the copy is its own material', () => {
    const gain = { value: 0.5 };
    const src = createPS1Material({ baked: true, bakeGain: gain, noSnap: true, color: '#336699' });
    const copy = clonePS1(src);
    expect(copy).not.toBe(src);
    expect(isPS1Material(copy)).toBe(true);
    expect(copy.customProgramCacheKey()).toBe(PS1_PROGRAM_KEY);
    expect(copy.defines).toEqual({ PS1_BAKED: '' });
    expect(copy.defines).not.toBe(src.defines);
    expect(copy.userData.ps1BakeGain).toBe(gain);
    expect(copy.color.getHexString()).toBe('336699');
    copy.color.set('#ffffff');
    expect(src.color.getHexString()).toBe('336699');
    // the copy's program really is the patched one
    const shader = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} as Record<string, { value: number }> };
    copy.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain('uLiftSky');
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
