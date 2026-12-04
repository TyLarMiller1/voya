import * as THREE from 'three';

/**
 * PS1 look on Three's own Lambert material (lights, fog, skinning for free):
 *  - vertex snapping to a low-res grid (polygon jitter)
 *  - affine (screen-linear) texture mapping
 * Patched through onBeforeCompile. `three` is pinned to an exact version because
 * this depends on shader chunk names; patch() throws in DEV if a target moves.
 */

export const ps1Uniforms = {
  uSnapRes: { value: new THREE.Vector2(160, 120) },
  uJitter: { value: 1 },
  uAffine: { value: 1 },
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
#ifdef USE_MAP
varying vec3 vPs1Uv;
#endif
`;

const VERT_SNAP = /* glsl */ `
#include <project_vertex>
{
  vec4 ps1Pos = gl_Position;
  ps1Pos.xyz /= ps1Pos.w;
  ps1Pos.xy = floor(ps1Pos.xy * uSnapRes + 0.5) / uSnapRes;
  ps1Pos.xyz *= ps1Pos.w;
  gl_Position = mix(gl_Position, ps1Pos, uJitter);
}
#ifdef USE_MAP
  vPs1Uv = vec3(vMapUv * gl_Position.w, gl_Position.w);
#endif
`;

const FRAG_PARS = /* glsl */ `
uniform float uAffine;
#ifdef USE_MAP
varying vec3 vPs1Uv;
#endif
`;

const FRAG_MAP = /* glsl */ `
#ifdef USE_MAP
  vec2 ps1Uv = mix(vMapUv, vPs1Uv.xy / vPs1Uv.z, uAffine);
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
