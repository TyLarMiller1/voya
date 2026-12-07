import * as THREE from 'three';

/**
 * PS1 look on Three's own Lambert material (lights, fog, skinning for free):
 *  - vertex snapping to the 320x240 pixel grid (polygon jitter): the PS1 GTE had no
 *    sub-pixel precision, so every vertex lands on a whole screen pixel
 *  - affine (screen-linear) texture mapping, blended toward perspective-correct by
 *    raising the interpolation weight to a power: uAffine * uAffineMax = 1 is pure PS1
 *    affine, lower values keep the swim on big polygons without the nausea
 *  - per-vertex (Gouraud) lighting, as the PS1 GTE did it and as three's Lambert did
 *    before r151: irradiance from every light is computed at the vertices and interpolated,
 *    so a lamp over a tessellated floor gives faceted, blotchy triangular pools instead of
 *    a smooth per-pixel falloff. Front and back irradiance for double-sided materials.
 *    Emissive, vertex colours, maps, alphaTest and fog stay on Three's own chunks.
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

/**
 * Every shader chunk include patchPS1 replaces, per stage and per material kind. A CI
 * test can assert that THREE.ShaderLib still contains each one (three is pinned, but a
 * bump must fail loudly in tests, not only in DEV). `gouraud` targets apply to
 * MeshLambertMaterial only (ShaderLib.lambert); the rest to every patched material.
 */
export const PS1_PATCH_TARGETS = {
  vertex: ['#include <common>', '#include <project_vertex>'],
  fragment: ['#include <common>', '#include <map_fragment>'],
  gouraudFragment: ['#include <lights_fragment_begin>', '#include <lights_fragment_maps>', '#include <lights_fragment_end>'],
  /** Patched by createGlowMaterial / createStaticMaterial (placeholderModels) on top. */
  emissive: ['#include <emissivemap_fragment>'],
} as const;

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
#ifdef PS1_BAKED
attribute vec3 ps1Baked;
varying vec3 vPs1Baked;
#endif
`;

const VERT_LIGHT_PARS = /* glsl */ `
varying vec3 vPs1LightFront;
#ifdef DOUBLE_SIDED
varying vec3 vPs1LightBack;
#endif
#include <lights_pars_begin>
`;

/**
 * Gouraud irradiance (Three's light uniforms, falloff and units; the fragment multiplies
 * by BRDF_Lambert exactly as the per-pixel path would). Runs after project_vertex, where
 * mvPosition and transformedNormal (skinned, morphed, FLIP_SIDED-aware) are in view space.
 */
const VERT_LIGHT = /* glsl */ `
{
  vec3 ps1N = normalize( transformedNormal );
  vec3 ps1P = mvPosition.xyz;
  vec3 ps1Front = getAmbientLightIrradiance( ambientLightColor );
  #ifdef DOUBLE_SIDED
  vec3 ps1Back = ps1Front;
  #endif
  #if defined( USE_LIGHT_PROBES )
  ps1Front += getLightProbeIrradiance( lightProbe, ps1N );
  #ifdef DOUBLE_SIDED
  ps1Back += getLightProbeIrradiance( lightProbe, - ps1N );
  #endif
  #endif
  IncidentLight ps1L;
  float ps1Dot;
  #if NUM_POINT_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
    getPointLightInfo( pointLights[ i ], ps1P, ps1L );
    ps1Dot = dot( ps1N, ps1L.direction );
    ps1Front += saturate( ps1Dot ) * ps1L.color;
    #ifdef DOUBLE_SIDED
    ps1Back += saturate( - ps1Dot ) * ps1L.color;
    #endif
  }
  #pragma unroll_loop_end
  #endif
  #if NUM_SPOT_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
    getSpotLightInfo( spotLights[ i ], ps1P, ps1L );
    ps1Dot = dot( ps1N, ps1L.direction );
    ps1Front += saturate( ps1Dot ) * ps1L.color;
    #ifdef DOUBLE_SIDED
    ps1Back += saturate( - ps1Dot ) * ps1L.color;
    #endif
  }
  #pragma unroll_loop_end
  #endif
  #if NUM_SUN_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_SUN_LIGHTS; i ++ ) {
    getSunLightInfo( sunLights[ i ], ps1L );
    ps1Dot = dot( ps1N, ps1L.direction );
    ps1Front += saturate( ps1Dot ) * ps1L.color;
    #ifdef DOUBLE_SIDED
    ps1Back += saturate( - ps1Dot ) * ps1L.color;
    #endif
  }
  #pragma unroll_loop_end
  #endif
  #if NUM_DIR_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
    getDirectionalLightInfo( directionalLights[ i ], ps1L );
    ps1Dot = dot( ps1N, ps1L.direction );
    ps1Front += saturate( ps1Dot ) * ps1L.color;
    #ifdef DOUBLE_SIDED
    ps1Back += saturate( - ps1Dot ) * ps1L.color;
    #endif
  }
  #pragma unroll_loop_end
  #endif
  #if NUM_HEMI_LIGHTS > 0
  #pragma unroll_loop_start
  for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
    ps1Front += getHemisphereLightIrradiance( hemisphereLights[ i ], ps1N );
    #ifdef DOUBLE_SIDED
    ps1Back += getHemisphereLightIrradiance( hemisphereLights[ i ], - ps1N );
    #endif
  }
  #pragma unroll_loop_end
  #endif
  vPs1LightFront = ps1Front;
  #ifdef DOUBLE_SIDED
  vPs1LightBack = ps1Back;
  #endif
}
`;

const VERT_SNAP = /* glsl */ `
#include <project_vertex>
#ifndef PS1_NO_SNAP
{
  vec4 ps1Pos = gl_Position;
  if (ps1Pos.w > 0.05) {
    ps1Pos.xy /= ps1Pos.w;
    ps1Pos.xy = floor(ps1Pos.xy * uSnapRes + 0.5) / uSnapRes;
    ps1Pos.xy *= ps1Pos.w;
    gl_Position = mix(gl_Position, ps1Pos, uJitter);
  }
}
#endif
#ifdef USE_MAP
{
  // Interpolating (uv * k, k) and dividing per fragment gives weights k / w.
  // k = w -> affine (PS1); k = 1 -> perspective-correct; k = w^a in between.
  float ps1W = gl_Position.w;
  float ps1K = ps1W * pow(max(abs(ps1W), 1e-4), uAffine * uAffineMax - 1.0);
  vPs1Uv = vec3(vMapUv * ps1K, ps1K);
}
#endif
#ifdef PS1_BAKED
vPs1Baked = ps1Baked;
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

const FRAG_LIGHT_PARS = /* glsl */ `
#ifdef PS1_BAKED
varying vec3 vPs1Baked;
uniform float uPs1BakeGain;
#endif
varying vec3 vPs1LightFront;
#ifdef DOUBLE_SIDED
varying vec3 vPs1LightBack;
#endif
`;

/** Replaces Three's per-pixel light loops: interpolated vertex irradiance, Lambert BRDF. */
const FRAG_LIGHT = /* glsl */ `
{
  #ifdef DOUBLE_SIDED
  vec3 ps1Irr = gl_FrontFacing ? vPs1LightFront : vPs1LightBack;
  #else
  vec3 ps1Irr = vPs1LightFront;
  #endif
  reflectedLight.directDiffuse += ps1Irr * BRDF_Lambert( material.diffuseColor );
  #ifdef PS1_BAKED
  // prelit vertex light (PS1 games baked their fake lights the same way): outgoing = albedo x baked
  reflectedLight.indirectDiffuse += vPs1Baked * uPs1BakeGain * material.diffuseColor;
  #endif
}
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
    shader.uniforms.uPs1BakeGain = (m.userData.ps1BakeGain as { value: number } | undefined) ?? { value: 1 };
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\n' + VERT_PARS);
    const gouraud = m.type === 'MeshLambertMaterial';
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <project_vertex>', VERT_SNAP + (gouraud ? VERT_LIGHT : ''));
    if (gouraud) shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\n' + VERT_LIGHT_PARS);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>', '#include <common>\n' + FRAG_PARS + (gouraud ? FRAG_LIGHT_PARS : ''));
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <map_fragment>', FRAG_MAP);
    if (gouraud) {
      // lights_lambert_fragment (which fills `material`) stays; the per-pixel loops go.
      shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <lights_fragment_begin>', FRAG_LIGHT);
      shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <lights_fragment_maps>', '');
      shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <lights_fragment_end>', '');
    }
  };
  m.customProgramCacheKey = () => 'ps1-gouraud';
  return m;
}

/** True when `m` carries the PS1 patch (createPS1Material, convertObjectToPS1, clonePS1). */
export function isPS1Material(m: THREE.Material): boolean {
  return PATCHED.has(m);
}

/**
 * The only way to copy a PS1 material. three's `Material.clone()` copies neither
 * `onBeforeCompile` nor `customProgramCacheKey` nor `defines`, so a plain clone renders as
 * stock Lambert (no vertex snap, no affine warp, per-pixel light) and loses PS1_NO_SNAP /
 * PS1_BAKED. This clones, puts the defines back, keeps the prelit gain shared with the
 * source (a { value } that flickers both, as createPS1Material's `bakeGain` is meant to)
 * and patches the copy. A material that was not PS1 to begin with is patched too: the
 * copy is always a PS1 material (tests/ps1patch.test.ts; smoke `ps1Materials` walks every
 * scene graph for a material that is not).
 */
export function clonePS1<T extends THREE.Material>(src: T): T {
  const m = src.clone() as T;
  const defs = (src as unknown as { defines?: Record<string, unknown> }).defines;
  if (defs) (m as unknown as { defines?: Record<string, unknown> }).defines = { ...defs };
  if (src.userData.ps1BakeGain) m.userData.ps1BakeGain = src.userData.ps1BakeGain;
  return patchPS1(m);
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
  /**
   * Prelit vertex light: the geometry carries a `ps1Baked` vec3 attribute (linear,
   * fraction of albedo added on top of the real lights). Fake light pools, bounce and
   * spill baked per vertex and Gouraud-interpolated, as PS1 games did. `bakeGain`
   * (a shared { value } object) scales it at runtime, e.g. to flicker with a screen.
   */
  baked?: boolean;
  bakeGain?: { value: number };
  /**
   * Skip the vertex snap (affine mapping and Gouraud light stay). Only for thin emissive
   * light sources (a fluorescent diffuser, a bulb's glass, a lamp lens): a part one or two
   * pixels wide that snaps folds into a kinked sliver, and a light source is the one thing
   * the eye locks onto. Everything lit stays snapped.
   */
  noSnap?: boolean;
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
  if (o.noSnap) m.defines = { ...(m.defines ?? {}), PS1_NO_SNAP: '' };
  if (o.baked) {
    m.defines = { ...(m.defines ?? {}), PS1_BAKED: '' };
    m.userData.ps1BakeGain = o.bakeGain ?? { value: 1 };
  }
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
      // a shared GLB atlas (AssetManager SharedTextures) is prepared once, when it loads: a
      // needsUpdate per model would re-upload it for every prop that uses it
      if (s.map && !s.map.userData.sharedUri) preparePS1Texture(s.map);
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
