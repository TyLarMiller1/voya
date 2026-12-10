import * as THREE from 'three';
import { QUALITY } from './quality';

/**
 * The game's one lit material, on Three's own Lambert (lights, shadows, fog, skinning for free).
 * Phase 8 (the owner's direction: late-PS2 / early-PS3) took the PS1 distortions out: no vertex
 * snapping, no affine texture warp, no per-vertex (Gouraud) light. What the patch adds now:
 *  - per-pixel Lambert light with shadow maps is Three's own (nothing replaced);
 *  - sky lift (`ps1Uniforms.uLiftSky / uLiftGround`): a hemisphere of fill light every lit
 *    surface gets, set per scene from its environment (BaseScene / SceneManager through
 *    `setSkyLift`). It is what makes a scene readable in its shadows without a light of its own
 *    (so the per-scene light count, and every scene that animates its ambient, is untouched);
 *  - prelit vertex light (`baked`, the `ps1Baked` attribute): fake pools, bounce and spill baked
 *    per vertex by placeProp, added as indirect light under the real lights;
 *  - alpha-tested cut-outs (chain-link, netting): a mipmapped coverage test that neither
 *    sparkles far away nor turns to blocks up close (FRAG_MAP).
 * The names keep their `PS1` prefix (createPS1Material is the one way to make a material; smoke
 * `ps1Materials` walks every scene graph for one made any other way).
 * Patched through onBeforeCompile. `three` is pinned to an exact version because
 * this depends on shader chunk names; patch() throws in DEV if a target moves.
 */

export const ps1Uniforms = {
  /** Sky lift: the fill light a surface facing up gets (linear RGB, a fraction of its albedo). */
  uLiftSky: { value: new THREE.Color(0, 0, 0) },
  /** Sky lift on a surface facing down (the ground's bounce). */
  uLiftGround: { value: new THREE.Color(0, 0, 0) },
  /** Gain on the prelit vertex light, every material at once (BAKE_GAIN at rest). */
  uBakeAll: { value: 1 },
  /** Gain on the real lights' direct light, every material at once (DIRECT_GAIN at rest). */
  uDirectGain: { value: 1 },
  /** 1: the detail grain on magnified textures (FRAG_MAP); 0 on the low graphics tier (quality.ts `detail`). */
  uDetail: { value: 1 },
};

/**
 * The balance between real and fake light (Phase 8). The PS1 look drew most of a lamp's pool with
 * baked vertex light and additive decals, because per-vertex light on coarse floors was blotchy;
 * neither can be shadowed. Now the real lights are per pixel and cast shadows, so they carry the
 * pools (DIRECT_GAIN on every real light's direct term, whatever intensity a scene animates) and
 * the baked fill steps back to what it is good at: bounce and spill where no real light reaches
 * (BAKE_GAIN on every prelit vertex; lighting.ts POOL_GAIN on the floor decals).
 */
export const BAKE_GAIN = 0.6;
export const DIRECT_GAIN = 1.5;
ps1Uniforms.uBakeAll.value = BAKE_GAIN;
ps1Uniforms.uDirectGain.value = DIRECT_GAIN;

/**
 * The sky lift from a scene's ambient colour and intensity (scenes.json `environment.ambient`):
 * every lit surface gets `LIFT_SKY` x the ambient from above and `LIFT_GROUND` x from below, plus a
 * cold neutral floor (`LIFT_FLOOR` from above, `LIFT_FLOOR_GROUND` of it from below) that is whole
 * in a dark scene and shrinks to `LIFT_FLOOR_DAY` of itself as the ambient reaches `LIFT_DAY_LUMA`:
 * the darkest night interior still shows its walls and ceiling (gloomy, never pitch black), a grey
 * day is not washed out. Pure but for the shared uniforms; allocation-free. `null` clears it
 * (a scene without an environment). `scale` (0..1, default 1) takes the whole lift down, floor
 * included: a scene that shuts the eye in the dark (P.1's closet) keeps only that share of it,
 * so what it looks out at stays the brightest thing in the frame.
 */
export const LIFT_SKY = 0.9;
export const LIFT_GROUND = 0.35;
export const LIFT_FLOOR = 0.13;
export const LIFT_FLOOR_GROUND = 0.45;
export const LIFT_FLOOR_DAY = 0.3;
export const LIFT_DAY_LUMA = 0.12;
const _lift = new THREE.Color();
export function setSkyLift(ambient: { color: THREE.ColorRepresentation; intensity: number } | null, scale = 1): void {
  const sky = ps1Uniforms.uLiftSky.value;
  const ground = ps1Uniforms.uLiftGround.value;
  if (!ambient) {
    sky.setRGB(0, 0, 0);
    ground.setRGB(0, 0, 0);
    return;
  }
  _lift.set(ambient.color);
  const k = ambient.intensity;
  const luma = (0.2126 * _lift.r + 0.7152 * _lift.g + 0.0722 * _lift.b) * k;
  const f = LIFT_FLOOR * Math.max(LIFT_FLOOR_DAY, 1 - luma / LIFT_DAY_LUMA);
  const g = f * LIFT_FLOOR_GROUND;
  sky.setRGB(_lift.r * k * LIFT_SKY + f * 0.87, _lift.g * k * LIFT_SKY + f, _lift.b * k * LIFT_SKY + f * 1.2).multiplyScalar(scale);
  ground.setRGB(_lift.r * k * LIFT_GROUND + g * 0.95, _lift.g * k * LIFT_GROUND + g, _lift.b * k * LIFT_GROUND + g * 1.08).multiplyScalar(scale);
}

/**
 * Every shader chunk include patchPS1 replaces, per stage and per material kind. A CI
 * test asserts that THREE.ShaderLib still contains each one (three is pinned, but a
 * bump must fail loudly in tests, not only in DEV). `litFragment` targets apply to
 * MeshLambertMaterial only (ShaderLib.lambert); the rest to every patched material.
 */
export const PS1_PATCH_TARGETS = {
  vertex: ['#include <common>', '#include <project_vertex>'],
  fragment: ['#include <common>', '#include <map_fragment>'],
  litFragment: ['#include <lights_fragment_end>', '#include <shadowmap_pars_fragment>'],
  /** Patched by createGlowMaterial / createStaticMaterial (placeholderModels) on top. */
  emissive: ['#include <emissivemap_fragment>'],
} as const;

/** The program cache key of every patched material (smoke `ps1Materials` reads it). */
export const PS1_PROGRAM_KEY = 'dl-lit';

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
#ifdef PS1_BAKED
attribute vec3 ps1Baked;
varying vec3 vPs1Baked;
#endif
`;

const VERT_MAIN = /* glsl */ `
#include <project_vertex>
#ifdef PS1_BAKED
vPs1Baked = ps1Baked;
#endif
`;

const FRAG_PARS = /* glsl */ `
#ifdef PS1_BAKED
varying vec3 vPs1Baked;
uniform float uPs1BakeGain;
uniform float uBakeAll;
#endif
uniform vec3 uLiftSky;
uniform vec3 uLiftGround;
uniform float uDirectGain;
uniform float uDetail;
float ps1Hash(vec2 p) {
  vec3 p3 = fract(vec3(mod(p, 1024.0).xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

/**
 * Detail grain: the world's textures are small (64-256 px), and magnified through a bilinear
 * filter they go soft. Where a texel is magnified, a fine value noise fixed to the surface
 * (DETAIL_PER_TEXEL cells to a source texel, so it follows each texture's own density, and a
 * character's skin as it moves) modulates the albedo by +-DETAIL_AMOUNT / 2: plaster, cloth and
 * concrete keep a tooth up close instead of a smear, as a detail map did on that era's hardware.
 * It fades out as its cells near a pixel (no shimmer at a distance, nothing at all far away).
 * Unreal: a detail-texture node in the master material (world-aligned noise x albedo, faded by depth).
 */
export const DETAIL_PER_TEXEL = 3;
export const DETAIL_AMOUNT = 0.2;

/** The cut on a magnified cut-out's filtered alpha (under 0.5: a 1-texel diagonal wire stays one line, not beads). */
export const CUT_NEAR_EDGE = 0.47;

/**
 * Alpha-tested surfaces (chain-link, netting, puddles, chalk: USE_ALPHATEST). Their texture is
 * mipmapped and filtered (preparePS1CutoutTexture), so a mesh finer than a pixel averages to its
 * coverage (a 1-texel wire on 8-texel diamonds: ~0.23):
 *  - magnified (a texel a pixel or more): cut on the filtered alpha at CUT_NEAR_EDGE, sharpened
 *    by the alpha's own screen-space slope, so a wire is a clean line about a texel thick at any
 *    resolution (with MSAA's alpha-to-coverage off: the edge is one pixel wide);
 *  - minified: the coverage is cut against a fine noise in display pixels: a stable even
 *    stipple, never the moire and crawling sparkle of point-sampled wire, never the vanishing
 *    a plain alpha test of a mip does.
 * Unreal: M_CityCutout's opacity mask (mipmapped alpha, DitherTemporalAA off).
 */
const FRAG_MAP = /* glsl */ `
#ifdef USE_MAP
  vec4 ps1Tex = texture2D(map, vMapUv);
  #ifdef USE_ALPHATEST
  {
    vec2 ps1Ts = vec2(textureSize(map, 0));
    vec2 ps1Fw = fwidth(vMapUv * ps1Ts);
    if (max(ps1Fw.x, ps1Fw.y) < 1.0) {
      ps1Tex.a = ps1Tex.a > ${CUT_NEAR_EDGE.toFixed(3)} ? 1.0 : 0.0;
    } else {
      // interleaved gradient noise (Jimenez): a fine, even stipple in display pixels with no visible
      // matrix, so coverage reads as a tone, not a pattern
      float ps1B = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      ps1Tex.a = ps1Tex.a > 0.04 + 0.92 * ps1B ? 1.0 : 0.0;
    }
  }
  #endif
  diffuseColor *= ps1Tex;
  {
    vec2 ps1Dp = vMapUv * vec2(textureSize(map, 0)) * ${DETAIL_PER_TEXEL.toFixed(1)};
    vec2 ps1Dw = fwidth(ps1Dp);
    float ps1Da = clamp(1.0 - max(ps1Dw.x, ps1Dw.y) * 0.8, 0.0, 1.0) * uDetail;
    if (ps1Da > 0.0) {
      vec2 ps1Di = floor(ps1Dp);
      vec2 ps1Df = fract(ps1Dp);
      ps1Df = ps1Df * ps1Df * (3.0 - 2.0 * ps1Df);
      float ps1Dn = mix(mix(ps1Hash(ps1Di), ps1Hash(ps1Di + vec2(1.0, 0.0)), ps1Df.x),
                        mix(ps1Hash(ps1Di + vec2(0.0, 1.0)), ps1Hash(ps1Di + vec2(1.0, 1.0)), ps1Df.x), ps1Df.y);
      diffuseColor.rgb *= 1.0 + (ps1Dn - 0.5) * ${DETAIL_AMOUNT.toFixed(2)} * ps1Da;
    }
  }
#endif
`;

/**
 * After Three's own per-pixel lights and shadows: the sky lift (a hemisphere of fill by the
 * surface's facing, world up) and the prelit vertex light, both as indirect diffuse.
 */
const FRAG_LIGHT = /* glsl */ `
{
  reflectedLight.directDiffuse *= uDirectGain;
  // world-space up component of the view-space normal (viewMatrix's second column is world +Y in view space)
  float ps1Up = dot( normal, vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ) );
  reflectedLight.indirectDiffuse += mix( uLiftGround, uLiftSky, ps1Up * 0.5 + 0.5 ) * material.diffuseColor;
  #ifdef PS1_BAKED
  // prelit vertex light: outgoing = albedo x baked
  reflectedLight.indirectDiffuse += vPs1Baked * ( uPs1BakeGain * uBakeAll ) * material.diffuseColor;
  #endif
}
#include <lights_fragment_end>
`;

/**
 * Shadow filter taps by graphics tier (quality.ts `shadowTaps`). Three's PCF takes five
 * hardware-filtered taps on a rotated Vogel disk per shadowed light (each a 2x2 bilinear compare);
 * this is its own `shadowmap_pars_fragment` with the tap count behind the material define
 * `DL_SHADOW_TAPS` (set by `setShadowTaps`; absent = 5, three's own code untouched): 3 taps of the
 * same disk, or 1 tap straight down the light's ray (the hardware's bilinear compare alone: an
 * edge a texel soft, no noise). A define, not a uniform: the taps are texture reads with
 * comparison samplers, which a fill-bound integrated GPU pays for whether a branch skips them
 * or not. Built once; throws in DEV if three's chunk moved (tests/ps1patch.test.ts).
 * Unreal: sg.ShadowQuality (the filter's sample count).
 */
export const SHADOW_TAPS_DEFINE = 'DL_SHADOW_TAPS';
let shadowChunk: string | null = null;
export function shadowParsChunk(src: string = THREE.ShaderChunk.shadowmap_pars_fragment): string {
  if (shadowChunk !== null && src === THREE.ShaderChunk.shadowmap_pars_fragment) return shadowChunk;
  const fail = (what: string): string => {
    const msg = `[ps1Material] shadowmap_pars_fragment: ${what} not found; Three.js changed?`;
    if (import.meta.env.DEV) throw new Error(msg);
    console.warn(msg);
    return src;
  };
  // the 2D maps (spot, directional): five taps summed x 0.2
  const flat = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/.exec(src);
  if (!flat) return fail('the 2D PCF taps');
  const tap = (i: number, n: number): string => `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, ${n}, phi ) * radius, shadowCoord.z ) )`;
  let out = src.replace(
    flat[0],
    `#if ${SHADOW_TAPS_DEFINE} == 1
				shadow = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );
				#elif ${SHADOW_TAPS_DEFINE} == 3
				shadow = ( ${tap(0, 3)} + ${tap(1, 3)} + ${tap(2, 3)} ) * 0.3333333;
				#else
				${flat[0]}
				#endif`,
  );
  // the cube maps (point lights): a five-tap loop x 0.2
  const cube = /shadow = 0\.0;\s*for \( int i = 0; i < 5; i \+\+ \) \{[\s\S]*?\}\s*shadow \*= 0\.2;/.exec(out);
  if (!cube) return fail('the cube PCF loop');
  const three3 = cube[0].replace('i < 5', 'i < 3').replace('vogelDiskSample( i, 5, phi )', 'vogelDiskSample( i, 3, phi )').replace('shadow *= 0.2;', 'shadow *= 0.3333333;');
  if (three3 === cube[0] || !three3.includes('i < 3') || !three3.includes('( i, 3, phi )') || !three3.includes('0.3333333')) return fail('the cube PCF loop\'s tap count');
  out = out.replace(
    cube[0],
    `#if ${SHADOW_TAPS_DEFINE} == 1
			shadow = texture( shadowMap, vec4( bd3D, depthA + depthB / max( max( absDir.x, absDir.y ), absDir.z ) ) );
			#elif ${SHADOW_TAPS_DEFINE} == 3
			${three3}
			#else
			${cube[0]}
			#endif`,
  );
  out = `#ifndef ${SHADOW_TAPS_DEFINE}\n#define ${SHADOW_TAPS_DEFINE} 5\n#endif\n` + out;
  if (src === THREE.ShaderChunk.shadowmap_pars_fragment) shadowChunk = out;
  return out;
}

/**
 * Give a lit material the tier's shadow tap count (its define; 5 = none: three's own five taps).
 * Returns true when it changed (the material is flagged to recompile: do it under a load's black
 * or a menu, never in play). The renderer calls it for every material of an entered scene.
 */
export function setShadowTaps(m: THREE.Material, taps: number): boolean {
  if (m.type !== 'MeshLambertMaterial' || !PATCHED.has(m)) return false;
  const defs = (m as unknown as { defines?: Record<string, unknown> }).defines;
  const now = defs && defs[SHADOW_TAPS_DEFINE] !== undefined ? Number(defs[SHADOW_TAPS_DEFINE]) : 5;
  if (now === taps) return false;
  const next: Record<string, unknown> = { ...(defs ?? {}) };
  if (taps === 5) delete next[SHADOW_TAPS_DEFINE];
  else next[SHADOW_TAPS_DEFINE] = taps;
  (m as unknown as { defines?: Record<string, unknown> }).defines = next;
  m.needsUpdate = true;
  return true;
}

const PATCHED = new WeakSet<THREE.Material>();

export function patchPS1<T extends THREE.Material>(m: T): T {
  if (PATCHED.has(m)) return m;
  PATCHED.add(m);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLiftSky = ps1Uniforms.uLiftSky;
    shader.uniforms.uLiftGround = ps1Uniforms.uLiftGround;
    shader.uniforms.uBakeAll = ps1Uniforms.uBakeAll;
    shader.uniforms.uDirectGain = ps1Uniforms.uDirectGain;
    shader.uniforms.uDetail = ps1Uniforms.uDetail;
    shader.uniforms.uPs1BakeGain = (m.userData.ps1BakeGain as { value: number } | undefined) ?? { value: 1 };
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <common>', '#include <common>\n' + VERT_PARS);
    shader.vertexShader = replaceOnce(shader.vertexShader, '#include <project_vertex>', VERT_MAIN);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <common>', '#include <common>\n' + FRAG_PARS);
    shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <map_fragment>', FRAG_MAP);
    if (m.type === 'MeshLambertMaterial') {
      shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <lights_fragment_end>', FRAG_LIGHT);
      shader.fragmentShader = replaceOnce(shader.fragmentShader, '#include <shadowmap_pars_fragment>', shadowParsChunk());
    }
  };
  m.customProgramCacheKey = () => PS1_PROGRAM_KEY;
  return m;
}

/** True when `m` carries the PS1 patch (createPS1Material, convertObjectToPS1, clonePS1). */
export function isPS1Material(m: THREE.Material): boolean {
  return PATCHED.has(m);
}

/**
 * The only way to copy a PS1 material. three's `Material.clone()` copies neither
 * `onBeforeCompile` nor `customProgramCacheKey` nor `defines`, so a plain clone renders as
 * stock Lambert (no sky lift, no prelit light, a plain alpha test) and loses PS1_BAKED. This clones, puts the defines back, keeps the prelit gain shared with the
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
  /** Kept for callers from the PS1 look (thin emissive parts skipped the vertex snap): nothing snaps now, it does nothing. */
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
  if (o.baked) {
    m.defines = { ...(m.defines ?? {}), PS1_BAKED: '' };
    m.userData.ps1BakeGain = o.bakeGain ?? { value: 1 };
  }
  return patchPS1(m);
}

/**
 * Anisotropic filtering on world textures (clamped by three to what the GPU offers): floors and
 * long walls stay crisp at grazing angles. The high tier's value; `QUALITY.anisotropy` is the
 * tier's (the renderer re-sets every texture of an entered scene to it).
 */
export const TEXTURE_ANISOTROPY = 8;

/**
 * A world texture's sampler: bilinear with trilinear mipmaps and anisotropy (the small hand-made
 * textures are soft up close, as on a PS2; the detail layer in the material gives them grain),
 * repeating, sRGB.
 */
export function preparePS1Texture(t: THREE.Texture): THREE.Texture {
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = QUALITY.anisotropy;
  t.needsUpdate = true;
  return t;
}

/**
 * A cut-out's texture (an alpha-tested material's map: the city kit's chain-link atlas): filtered
 * and mipmapped like every world texture (FRAG_MAP's cut sees a fine mesh's coverage at a distance).
 * Once per texture (a shared GLB atlas is re-uploaded once).
 */
export function preparePS1CutoutTexture(t: THREE.Texture): void {
  if (t.userData.ps1Cutout) return;
  t.userData.ps1Cutout = true;
  t.generateMipmaps = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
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
      if (s.map && s.alphaTest > 0) preparePS1CutoutTexture(s.map);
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
  });
}
