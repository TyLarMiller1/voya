import * as THREE from 'three';

/**
 * PS1 look on Three's own Lambert material (lights, fog, skinning for free):
 *  - vertex snapping to the 320x240 pixel grid (polygon jitter): the PS1 GTE had no
 *    sub-pixel precision, so every vertex lands on a whole screen pixel
 *  - affine (screen-linear) texture mapping, blended toward perspective-correct by
 *    raising the interpolation weight to a power: uAffine * uAffineMax = 1 is pure PS1
 *    affine, lower values keep the swim on big polygons without the nausea
 * Patched through onBeforeCompile. `three` is pinned to an exact version because
 * this depends on shader chunk names; patch() throws in DEV if a target moves.
 */

export const ps1Uniforms = {
  /** Half the snap grid in NDC units: (160, 120) = whole pixels at 320x240. Renderer sets it. */
  uSnapRes: { value: new THREE.Vector2(160, 120) },
  /** 0..1, driven by the PS1 strength setting. */
  uJitter: { value: 1 },
  /** 0..1, driven by the PS1 strength setting. */
  uAffine: { value: 1 },
  /** How affine full strength is (1 = pure PS1). BaseScene's ~1.5 m cells look right at ~0.8. */
  uAffineMax: { value: 0.8 },
};

export function setPS1Strength(s: number): void {
  ps1Uniforms.uJitter.value = s;
  ps1Uniforms.uAffine.value = s;
}

function replaceOnce(src: string, target: string, replacement: string): string {
  if (!src.includes(target)) {
    const msg = `[ps1Material] shader chunk "${target}" not found; Three.js changed?`;
    if (import.meta.env.DEV) throw new Error(msg);
    console.warn(msg);
    return src;
  }
  return src.replace(target, replacement);
}

const VERT_PARS = /* glsl */ `
uniform vec2 uSnapRes;
uniform float uJitter;
uniform float uAffine;
uniform float uAffineMax;
#ifdef USE_MAP
varying vec3 vPs1Uv;
#endif
`;

const VERT_SNAP = /* glsl */ `
#include <project_vertex>
{
  vec4 ps1Pos = gl_Position;
  if (ps1Pos.w > 0.05) {
    ps1Pos.xy /= ps1Pos.w;
    ps1Pos.xy = floor(ps1Pos.xy * uSnapRes + 0.5) / uSnapRes;
    ps1Pos.xy *= ps1Pos.w;
    gl_Position = mix(gl_Position, ps1Pos, uJitter);
  }
}
#ifdef USE_MAP
{
  // Interpolating (uv * k, k) and dividing per fragment gives weights k / w.
  // k = w -> affine (PS1); k = 1 -> perspective-correct; k = w^a in between.
  float ps1W = gl_Position.w;
  float ps1K = ps1W * pow(max(abs(ps1W), 1e-4), uAffine * uAffineMax - 1.0);
  vPs1Uv = vec3(vMapUv * ps1K, ps1K);
}
#endif
`;

const FRAG_PARS = /* glsl */ `
#ifdef USE_MAP
varying vec3 vPs1Uv;
#endif
`;

const FRAG_MAP = /* glsl */ `
#ifdef USE_MAP
  vec2 ps1Uv = vPs1Uv.xy / vPs1Uv.z;
  diffuseColor *= texture2D(map, ps1Uv);
#endif
`;

const PATCHED = new WeakSet<THREE.Material>();

export function patchPS1<T extends THREE.Material>(m: T): T {
  if (PATCHED.has(m)) return m;
  PATCHED.add(m);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnapRes = ps1Uniforms.uSnapRes;
    shader.uniforms.uJitter = ps1Uniforms.uJitter;
    shader.uniforms.uAffine = ps1Uniforms.uAffine;
    shader.uniforms.uAffineMax = ps1Uniforms.uAffineMax;
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\n' + VERT_PARS);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <project_vertex>', VERT_SNAP);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>', '#include <common>\n' + FRAG_PARS);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <map_fragment>', FRAG_MAP);
  };
  m.customProgramCacheKey = () => 'ps1';
  return m;
}

export interface PS1MaterialOptions {
  map?: THREE.Texture | null;
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  transparent?: boolean;
  opacity?: number;
  vertexColors?: boolean;
  side?: THREE.Side;
  alphaTest?: number;
}

/** The only way scenes should create materials. */
export function createPS1Material(o: PS1MaterialOptions = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({
    map: o.map ?? null,
    color: o.color ?? 0xffffff,
    emissive: o.emissive ?? 0x000000,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    vertexColors: o.vertexColors ?? false,
    side: o.side ?? THREE.FrontSide,
    alphaTest: o.alphaTest ?? 0,
  });
  return patchPS1(m);
}

export function preparePS1Texture(t: THREE.Texture): THREE.Texture {
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 1;
  t.needsUpdate = true;
  return t;
}

/** Replace any loaded (e.g. GLTF) materials with patched Lambert equivalents. */
export function convertObjectToPS1(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const convert = (src: THREE.Material): THREE.Material => {
      const s = src as THREE.MeshStandardMaterial;
      if (s.map) preparePS1Texture(s.map);
      const m = createPS1Material({
        map: s.map ?? null,
        color: s.color ?? 0xffffff,
        emissive: s.emissive ?? 0x000000,
        transparent: s.transparent,
        opacity: s.opacity,
        vertexColors: s.vertexColors,
        side: s.side,
        alphaTest: s.alphaTest,
      });
      src.dispose();
      return m;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
    mesh.castShadow = mesh.receiveShadow = false;
  });
}
