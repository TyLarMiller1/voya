import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelPlaceholder } from '../data/schema';
import { createPS1Material, type PS1MaterialOptions } from '../rendering/ps1Material';

/**
 * Low-poly stand-ins, used until real GLB files are listed in assets.json.
 * Each model is a few merged, vertex-coloured parts (1-3 draw calls) so they
 * read at 320x240 without textures: dark suits, dirty beige plastic, pale skin.
 * Screens share one animated TV-static texture.
 */

// ---------------------------------------------------------------------------
// Shared TV static: one small DataTexture, regenerated ~15 times a second by
// whichever screen material renders first in a frame. Integer arithmetic into
// a preallocated buffer: no per-refresh garbage. Chest, back and TV screens
// read different quarters so they never match; a quarter is 96x72 texels, so a
// noise cell on a chest screen is about one 320x240 pixel at 2 m.
// ---------------------------------------------------------------------------

const STATIC_W = 192;
const STATIC_H = 144;
const STATIC_HZ = 15;
/** Phosphor tint of the snow (#c8d4dc), as 0..256 multipliers. Also caps the peak at ~0.8. */
const TINT_R = 200;
const TINT_G = 212;
const TINT_B = 220;
let staticTex: THREE.DataTexture | null = null;
let staticData: Uint8Array | null = null;
let staticLast = -1;
/** xorshift state in a typed array: a module-level number this large would be boxed (allocated) on every step in V8. */
const staticSeed = new Int32Array([0x2545f491]);
let staticMats: THREE.MeshLambertMaterial[] = [];
/** Reduce-flashing: the screens' brightness breathes far less. */
let staticCalm = false;

function rand8(): number {
  let x = staticSeed[0];
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  staticSeed[0] = x;
  return x & 255;
}

function fillStatic(now: number): void {
  const d = staticData!;
  const H = STATIC_H;
  // a dark sync bar rolls down the picture at 0.5 Hz
  const bar = (((now * 0.5) % 1) * H) | 0;
  let i = 0;
  for (let y = 0; y < H; y++) {
    let dy = y - bar;
    if (dy < 0) dy = -dy;
    if (dy > H >> 1) dy = H - dy;
    // row gain in 1/256: ~45 % in the bar's core, easing out over 10 rows
    const rowGain = dy < 10 ? 115 + dy * 14 : 256;
    // per-line bias, and the odd torn bright line
    const bias = (rand8() >> 3) - 12 + (rand8() < 5 ? 60 : 0);
    let x = 0;
    while (x < STATIC_W) {
      // cells are streaked along the line: 2-4 texels wide, 1 tall
      const run = 2 + (rand8() % 3);
      let v = rand8();
      v = (v * v) >> 8; // darker mean, bright sparks
      v = (((v * 218) >> 8) + 22 + bias) * rowGain;
      v >>= 8;
      if (v < 0) v = 0;
      else if (v > 255) v = 255;
      const r = (v * TINT_R) >> 8;
      const g = (v * TINT_G) >> 8;
      const b = (v * TINT_B) >> 8;
      for (let k = 0; k < run && x < STATIC_W; k++, x++, i += 4) {
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
      }
    }
  }
}

function tickStatic(): void {
  const now = performance.now() / 1000;
  if (now - staticLast < 1 / STATIC_HZ) return;
  staticLast = now;
  tickSurge(now);
  fillStatic(now);
  staticTex!.needsUpdate = true;
  // the whole screen breathes a little, like a cheap tube
  const swing = staticCalm ? 0.06 : 0.25;
  const k = 0.82 + (rand8() / 255) * swing;
  staticK = k;
  // indexed loops: this runs every static refresh (hard rule: no iterator per frame)
  const glow = figureGlowLevel(k);
  const km = k * staticMaster[0];
  for (let i = 0; i < glowInstances.length; i++) glowInstances[i].gain.value = glow * glowInstances[i].near * staticMaster[0];
  for (let i = 0; i < staticMats.length; i++) staticMats[i].emissiveIntensity = km * (staticMats[i].userData.staticGain as number);
  // glow halos swing harder than the screens, so the spill visibly crawls
  const g = 0.45 + (staticCalm ? 1.2 : 2.2) * (k - 0.82);
  for (let i = 0; i < glowMats.length; i++) glowMats[i].opacity = (glowMats[i].userData.glowBase as number) * g * staticMaster[0];
}

/**
 * Brightness of a static screen material (createStaticMaterial), the one way to change it:
 * the gain is kept in `userData.staticGain`, which the shared ~15 Hz static refresh multiplies
 * by the tube's flicker (tickStatic), and it applies at once (no wait for the next refresh).
 * Never write `emissiveIntensity` of a static material: the refresh overwrites it, so a scene
 * that did saw its level snap back to the base 15 times a second, a photosensitive strobe
 * Scenes use BaseScene.screenGain (which also honours REDUCE FLASHING) on a
 * material of their own (BaseScene.liveScreen), never on the asset cache's shared one.
 */
export function setStaticGain(m: THREE.MeshLambertMaterial, gain: number): void {
  const g = gain > 0 ? gain : 0;
  m.userData.staticGain = g;
  m.emissiveIntensity = staticK * g * staticMaster[0];
}

/** The gain a static material shows at (its `userData.staticGain`; 1 for anything else). */
export function staticGainOf(m: THREE.Material): number {
  const g = m.userData.staticGain;
  return typeof g === 'number' ? g : 1;
}

/** True for a material made by createStaticMaterial. */
export function isStaticMaterial(m: THREE.Material): m is THREE.MeshLambertMaterial {
  return typeof m.userData.staticGain === 'number' && Array.isArray(m.userData.staticRect);
}

let staticK = 0.95;
/** Every screen's picture at once (setStaticMaster), in a typed array: no boxed double per refresh. */
const staticMaster = new Float32Array([1]);

/**
 * Every static screen, its glow halo and every suited figure's prelit glow at `k` (1 normal,
 * 0 dark): the scare library's static cut-out, when every screen goes black together. Applied
 * at once and kept by the ~15 Hz refresh; scene exit (ScareSystem) puts it back to 1.
 */
export function setStaticMaster(k: number): void {
  const v = k < 0 ? 0 : k > 1 ? 1 : k;
  if (v === staticMaster[0]) return;
  staticMaster[0] = v;
  for (let i = 0; i < staticMats.length; i++) staticMats[i].emissiveIntensity = staticK * v * (staticMats[i].userData.staticGain as number);
  const glow = figureGlowLevel(staticK);
  for (let i = 0; i < glowInstances.length; i++) glowInstances[i].gain.value = glow * glowInstances[i].near * v;
}

/** The screens' master level now (setStaticMaster). */
export function staticMasterLevel(): number {
  return staticMaster[0];
}
let glowMats: THREE.MeshLambertMaterial[] = [];

/**
 * Current brightness of the shared TV static (about 0.82..1.07), updated ~15
 * times a second. Scenes use it to pulse light spill in time with the screens.
 */
export function staticFlicker(): number {
  return staticK;
}

/** Reduce-flashing setting: the screens' brightness swing drops to a quarter. */
export function setStaticCalm(on: boolean): void {
  staticCalm = on;
}

let glowTex: THREE.DataTexture | null = null;

/**
 * 32x32 round falloff, white at the centre, in four hard bands (100 / 62 / 34 /
 * 14 %) whose edges wander a little, like a Gouraud pool on a coarse floor:
 * a PS1 light pool, not an airbrush and not a rug. Nearest-filtered.
 */
export function glowTexture(): THREE.DataTexture {
  if (!glowTex) {
    const N = 32;
    const d = new Uint8Array(N * N * 4);
    const bands = [255, 158, 87, 36];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = ((x + 0.5) / N - 0.5) * 2;
        const v = ((y + 0.5) / N - 0.5) * 2;
        // round, the band edges pushed in and out by a few low-frequency lobes
        const ang = Math.atan2(v, u);
        const wob = 1 + 0.07 * Math.sin(ang * 3 + 0.7) + 0.05 * Math.sin(ang * 5 + 2.1);
        const r = Math.sqrt(u * u + v * v) * wob;
        const band = Math.floor(r * 4.6);
        const val = r >= 1 ? 0 : (bands[band] ?? 0);
        const i = (y * N + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = val;
        d[i + 3] = 255;
      }
    glowTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    glowTex.magFilter = THREE.NearestFilter;
    glowTex.minFilter = THREE.NearestFilter;
    glowTex.generateMipmaps = false;
    glowTex.userData.global = true; // shared by every glow: AssetManager.release never disposes it
    glowTex.needsUpdate = true;
  }
  return glowTex;
}

/** How a glow decal falls off across its quad (`atlas`: the quad shows its cell of an atlas texture). */
export type GlowFalloff = 'radial' | 'flat' | 'streak' | 'halo' | 'capsule' | 'panel' | 'atlas' | 'bleed';

/**
 * Additive light in fog: a glow fades toward black with distance, never toward the fog
 * colour (three's fog mixes toward fogColor, which an additive blend ADDS: a fogged-out
 * window or pool stayed a pale card floating in the murk). `floor` keeps that share of
 * it at full fog (distant lit windows stay a few dim points).
 */
const GLOW_FOG = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
  float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth);
  #else
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor.rgb *= 1.0 - fogFactor * (1.0 - PS1_GLOW_FOG_FLOOR);
#endif
`;

/**
 * Same 4x4 Bayer matrix as the post pass (postShader bayer4), on gl_FragCoord: the scene
 * renders at 320x240, so the decal's dither lands exactly on the PS1 pixel grid.
 */
const GLOW_FRAG = /* glsl */ `
#if defined(USE_EMISSIVEMAP) && PS1_GLOW == 5
{
  // atlas: a lit window's room drawn from its cell of the window-states atlas (nearest, the
  // texture's own pixels: curtains, a blind, a figure's back, a TV's blue), no falloff
  totalEmissiveRadiance *= texture2D(emissiveMap, vEmissiveMapUv).rgb;
  #ifdef USE_COLOR
  totalEmissiveRadiance *= vColor.rgb;
  #endif
}
#elif defined(USE_EMISSIVEMAP)
{
  vec2 gq = vEmissiveMapUv * 2.0 - 1.0;
  float gf;
  #if PS1_GLOW == 0
  // radial pool, its rim pushed in and out by a few lobes so it is never a perfect disc.
  // Normalised so even the most pushed-out lobe dies before the quad's edge (/0.86: the
  // lobes take at most 12 % off the radius), and a bell-shaped falloff that reaches zero
  // with zero slope: no visible rectangle round a halo, no hard rim round a pool
  float ga = atan(gq.y, gq.x);
  float gr = length(gq) * (1.0 + 0.07 * sin(ga * 3.0 + 0.7) + 0.05 * sin(ga * 5.0 + 2.1)) / 0.86;
  gf = clamp((exp(-3.2 * gr * gr) - 0.0408) / 0.9592, 0.0, 1.0);
  #elif PS1_GLOW == 1
  gf = 1.0;
  #elif PS1_GLOW == 2
  // streak: bright along its length, falling off across it and toward both ends
  gf = clamp(1.0 - abs(gq.x), 0.0, 1.0) * clamp(1.4 - 1.4 * abs(gq.y), 0.0, 1.0);
  #elif PS1_GLOW == 6
  // panel: a screen's light through plaster or a blind: a soft-cornered rectangle (a superellipse
  // core, its edge eased over the middle fifth of the quad) on a faint round skirt that is gone
  // before the quad's edge, so the shape reads as a lit oblong, never as a cut-out card
  vec2 ga = abs(gq);
  vec2 g4 = ga * ga * ga * ga;
  float gr = sqrt(sqrt(g4.x * g4.x + g4.y * g4.y));
  float gk = 1.0 - smoothstep(0.4, 0.66, gr);
  float gsk = clamp(1.0 - length(gq) / 0.98, 0.0, 1.0);
  gf = min(1.0, 0.82 * gk + 0.3 * gsk * gsk);
  #elif PS1_GLOW == 7
  // bleed: a chest screen's light through plaster (1.7, FEEL p4r8 #3: a 'panel' read as a flat grey
  // card). No corners at all: an uneven blob, taller than wide, brightest a little above its middle,
  // its rim pushed in and out by lobes so the feather is never even, gone before the quad's edge;
  // and the screen's static in it: coarse cells (12 x 9 over the quad) re-rolled on glowStep (the
  // owner steps it at 15 Hz; REDUCE FLASHING: slowly), each 0.62..1, so it crawls like a picture
  float ga = atan(gq.y, gq.x);
  vec2 gb = vec2(gq.x, (gq.y - 0.12) * 0.86);
  float gr = length(gb) * (1.0 + 0.11 * sin(ga * 2.0 + 1.3) + 0.07 * sin(ga * 5.0 + 0.4) + 0.04 * sin(ga * 9.0 + 2.6)) / 0.8;
  float gk = clamp((exp(-2.4 * gr * gr) - 0.0907) / 0.9093, 0.0, 1.0);
  vec2 gcell = floor(vEmissiveMapUv * vec2(12.0, 9.0));
  float gh = fract(sin(dot(gcell, vec2(12.9898, 78.233)) + glowStep * 7.31) * 43758.5453);
  gf = gk * (0.62 + 0.38 * gh);
  #else
  // halo (3): round; capsule (4): a round-ended bar along the quad's y, PS1_GLOW_ASPECT = h / w.
  // A tight core over a long soft skirt that is gone by 80 % of the half-width, so the quad's
  // edge is never reached and no outline (square, octagon) can show
  #if PS1_GLOW == 4
  vec2 gc = vec2(gq.x, max(abs(gq.y) * PS1_GLOW_ASPECT - (PS1_GLOW_ASPECT - 1.0), 0.0));
  #else
  vec2 gc = gq;
  #endif
  float gr = clamp(length(gc) / 0.8, 0.0, 1.0);
  gf = (1.0 - gr) * (1.0 - gr) * (0.35 + 0.65 * exp(-7.0 * gr * gr));
  #endif
  vec2 gp = mod(floor(gl_FragCoord.xy), 4.0);
  float a = mod(gp.x, 2.0), b = mod(gp.y, 2.0);
  float c = floor(gp.x * 0.5), d = floor(gp.y * 0.5);
  float m = 4.0 * (2.0 * a * (1.0 - b) + 3.0 * (1.0 - a) * b + a * b) + (2.0 * c * (1.0 - d) + 3.0 * (1.0 - c) * d + c * d);
  #if PS1_GLOW >= 3
  // halos quantise in a perceptual (square-root) space, sixteen levels: in linear light
  // a halo's first step over black is the brightest jump the eye sees (it drew a hard
  // stair-stepped ring); here the outermost level is ~2 % of a 1/8 step and the rim
  // dissolves into scattered dark-orange pixels
  float gs = floor(sqrt(gf) * 16.0 + (m + 0.5) / 16.0) / 16.0;
  gf = gs * gs;
  #else
  // eight levels, ordered-dithered between them: no contour rings, no airbrush; the
  // last step thins out to scattered pixels, so a pool's edge is dither, never a line
  gf = floor(gf * 8.0 + (m + 0.5) / 16.0) / 8.0;
  #endif
  totalEmissiveRadiance *= gf;
  #ifdef USE_COLOR
  // per-quad brightness for merged decals (vertex colours): one draw call, many levels
  totalEmissiveRadiance *= vColor.rgb;
  #endif
}
#endif
`;

/**
 * Additive, unlit light spill (a halo around a screen, a pool on the floor): a smooth
 * falloff (radial pool, flat sliver, streak, round `halo` or `capsule` of `aspect` = h / w
 * for a strip light, `panel`: a screen's soft oblong through a wall) quantised to eight levels (halos: sixteen, perceptual) with the
 * post pass's 4x4 Bayer dither between them, tinted by `color`. If `flicker`, its
 * opacity follows the shared static so it crawls in time with the screens.
 */
export function createGlowMaterial(
  color: THREE.ColorRepresentation,
  opacity: number,
  flicker = true,
  falloff: GlowFalloff = 'radial',
  aspect = 1,
  opts: { atlas?: THREE.Texture; fogFloor?: number } = {},
): THREE.MeshLambertMaterial {
  const m = createPS1Material({ color: '#000000', emissive: color, transparent: true, opacity });
  m.emissiveMap = falloff === 'atlas' && opts.atlas ? opts.atlas : glowTexture();
  m.blending = THREE.AdditiveBlending;
  m.depthWrite = false;
  // decals are big single quads over finely cut, vertex-snapped floors: the snap moves
  // each triangle's depth a little, so pull glows forward (slope-scaled) or a whole
  // floor cell can poke through a pool at grazing angles
  m.polygonOffset = true;
  m.polygonOffsetFactor = -4;
  m.polygonOffsetUnits = -4;
  m.fog = true;
  // an atlas glow without its texture draws flat (one warning upstream), never the falloff disc's corner
  const kind = falloff === 'atlas' && !opts.atlas ? 'flat' : falloff;
  m.defines = {
    ...(m.defines ?? {}),
    PS1_GLOW: { radial: 0, flat: 1, streak: 2, halo: 3, capsule: 4, atlas: 5, panel: 6, bleed: 7 }[kind],
    PS1_GLOW_FOG_FLOOR: Math.min(1, Math.max(0, opts.fogFloor ?? 0)).toFixed(3),
  };
  if (falloff === 'capsule') m.defines.PS1_GLOW_ASPECT = Math.max(1, aspect).toFixed(3);
  // the bleed's static cells: its owner writes `userData.glowStep.value` (glowStep(), no allocation)
  const step = { value: 0 };
  if (kind === 'bleed') m.userData.glowStep = step;
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    if (!shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
      console.warn('[placeholderModels] emissivemap_fragment not found; Three.js changed?');
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', GLOW_FRAG).replace('#include <fog_fragment>', GLOW_FOG);
    if (kind === 'bleed') {
      shader.uniforms.glowStep = step;
      shader.fragmentShader = 'uniform float glowStep;\n' + shader.fragmentShader;
    }
  };
  if (flicker) {
    m.userData.glowBase = opacity;
    glowMats.push(m);
    m.addEventListener('dispose', () => {
      glowMats = glowMats.filter((x) => x !== m);
    });
  }
  return m;
}

/** Re-roll a `bleed` glow's static cells (createGlowMaterial): any number; the cells change when it does. */
export function setGlowStep(m: THREE.Material, step: number): void {
  const u = m.userData.glowStep as { value: number } | undefined;
  if (u) u.value = step;
}

function staticTexture(): THREE.DataTexture {
  if (!staticTex) {
    staticData = new Uint8Array(STATIC_W * STATIC_H * 4);
    fillStatic(0);
    staticTex = new THREE.DataTexture(staticData, STATIC_W, STATIC_H, THREE.RGBAFormat);
    staticTex.magFilter = THREE.NearestFilter;
    staticTex.minFilter = THREE.NearestFilter;
    staticTex.generateMipmaps = false;
    staticTex.colorSpace = THREE.SRGBColorSpace;
    staticTex.userData.global = true; // every screen shows it: AssetManager.release never disposes it
    staticTex.needsUpdate = true;
  }
  return staticTex;
}

/**
 * A cheap CRT on top of the snow (screens only): the curved glass falls off toward the
 * corners (about 30 % darker there), a broad, faint hum bar crawls slowly up the
 * picture (the mains beating against the field rate), the whole tube surges brighter
 * for a moment now and then, and one bright pixel rings the glass where it meets the
 * bezel. `uCrtRect` is the screen's sub-rectangle of the shared static texture.
 *
 * Under the picture, whatever its gain, the tube's own glass (ART p4r2 #11: a dead screen read as
 * a flat black hole in the texture): dead grey-green phosphor glass, a little lighter where the
 * bulge faces the room and darker into the corners, a soft sheen high on the left where the
 * glass catches the room's brightest light, and a few specks of dust in chunky cells (24 x 18
 * across the screen, so they hold at 320 x 240). It is lit by nothing: it stands for the room
 * reflected in the glass, `uCrtGlass` (per material, setScreenGlass; DEAD_GLASS by default), so a
 * scene raises it with the light in the room (1.7's dawn). On a live screen it only lifts the
 * snow's blacks a hair and lays the sheen over it. Unreal: M_Screen's dead-glass layer (an
 * emissive add under the static, scalar parameter GlassLevel).
 */
const CRT_FRAG = /* glsl */ `
#include <emissivemap_fragment>
#ifdef USE_EMISSIVEMAP
{
  vec2 cq = (vEmissiveMapUv - uCrtRect.xy) / (uCrtRect.zw - uCrtRect.xy) * 2.0 - 1.0;
  float r2 = 0.5 * dot(cq * cq, vec2(1.0));
  float vig = 1.0 - 0.36 * r2 * sqrt(r2);
  float hb = fract(cq.y * 0.5 + 0.5 - uCrtTime * 0.11);
  float hum = 0.96 + uCrtHum * smoothstep(0.0, 0.22, hb) * (1.0 - smoothstep(0.22, 0.55, hb));
  totalEmissiveRadiance *= vig * hum * uCrtSurge;
  vec2 px = max(fwidth(cq), vec2(1e-4));
  vec2 e = (1.0 - abs(cq)) / px;
  if (min(e.x, e.y) < 1.0) totalEmissiveRadiance += vec3(0.13, 0.15, 0.16) * uCrtSurge;
  vec2 gc = floor((cq * 0.5 + 0.5) * vec2(24.0, 18.0));
  float dust = step(0.94, fract(sin(dot(gc, vec2(12.9898, 78.233))) * 43758.5453));
  vec2 sq = (cq - vec2(-0.42, -0.5)) * vec2(1.0, 1.7);
  float sheen = exp(-dot(sq, sq) / 0.09);
  float bulge = 0.45 + 0.55 * (1.0 - min(1.0, r2));
  totalEmissiveRadiance += uCrtGlass * (bulge * vec3(0.52, 0.64, 0.58) + sheen * vec3(1.5, 1.6, 1.6) + dust * vec3(0.36, 0.36, 0.33));
}
#endif
`;
const crtTime = { value: 0 };
const crtSurge = { value: 1 };
const crtHum = { value: 0.14 };
let surgeAt = -1;
let surgeNext = 5;
let surgeLen = 0.2;

/** Occasional brief surges of the tubes (reduce flashing: rarer, smaller, softer). */
function tickSurge(now: number): void {
  crtTime.value = now;
  crtHum.value = staticCalm ? 0.06 : 0.14;
  if (now >= surgeNext) {
    surgeAt = now;
    surgeLen = 0.12 + Math.random() * 0.18;
    surgeNext = now + (staticCalm ? 9 : 4) + Math.random() * (staticCalm ? 10 : 6);
  }
  const st = now - surgeAt;
  if (st >= 0 && st < surgeLen) {
    const k = Math.sin((st / surgeLen) * Math.PI);
    crtSurge.value = 1 + (staticCalm ? 0.07 : 0.32) * k;
  } else crtSurge.value = 1;
}

/** A static screen's dead glass at level 1 (setScreenGlass): the room's light in the tube's glass. */
const DEAD_GLASS = new THREE.Color(0.06, 0.066, 0.064);

/**
 * How much of the room's light a static screen's glass shows (the dead-glass layer under the
 * picture, CRT_FRAG): 1 = DEAD_GLASS, 0 = none. A scene's own material only (BaseScene.liveScreen
 * copies); allocation-free, so it may be eased per frame.
 */
export function setScreenGlass(m: THREE.MeshLambertMaterial, level: number): void {
  const u = m.userData.crtGlass as { value: THREE.Color } | undefined;
  if (u) u.value.copy(DEAD_GLASS).multiplyScalar(level > 0 ? level : 0);
}

/**
 * Emissive material showing the shared TV static. gain scales its brightness; `rect`
 * (u0, v0, u1, v1) is the part of the static texture the screen shows, for the CRT pass.
 */
export function createStaticMaterial(tint: THREE.ColorRepresentation = '#ffffff', gain = 1, rect: [number, number, number, number] = [0, 0, 1, 1]): THREE.MeshLambertMaterial {
  const m = createPS1Material({ color: '#000000', emissive: tint });
  m.emissiveMap = staticTexture();
  m.emissiveIntensity = gain;
  m.userData.staticGain = gain;
  // what BaseScene.liveScreen needs to give a screen a copy of this material
  m.userData.staticRect = [rect[0], rect[1], rect[2], rect[3]];
  m.userData.staticTint = '#' + new THREE.Color(tint).getHexString();
  m.onBeforeRender = tickStatic;
  m.defines = { ...(m.defines ?? {}), PS1_CRT: '' };
  const crtRect = { value: new THREE.Vector4(...rect) };
  const crtGlass = { value: new THREE.Color(DEAD_GLASS) };
  m.userData.crtGlass = crtGlass;
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    if (!shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
      console.warn('[placeholderModels] emissivemap_fragment not found; Three.js changed?');
      return;
    }
    shader.uniforms.uCrtRect = crtRect;
    shader.uniforms.uCrtTime = crtTime;
    shader.uniforms.uCrtSurge = crtSurge;
    shader.uniforms.uCrtHum = crtHum;
    shader.uniforms.uCrtGlass = crtGlass;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uCrtRect;\nuniform float uCrtTime;\nuniform float uCrtSurge;\nuniform float uCrtHum;\nuniform vec3 uCrtGlass;')
      .replace('#include <emissivemap_fragment>', CRT_FRAG);
  };
  staticMats.push(m);
  m.addEventListener('dispose', () => {
    staticMats = staticMats.filter((x) => x !== m);
  });
  return m;
}

// ---------------------------------------------------------------------------
// Tiny vertex-colour builder: boxes and other shapes in, one merged mesh out.
// ---------------------------------------------------------------------------

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();

class Builder {
  private parts: THREE.BufferGeometry[] = [];

  /** Box centred at (x, y, z), optional Euler rotation (radians). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: THREE.ColorRepresentation, rx = 0, ry = 0, rz = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }

  add(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): this {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    _q.setFromEuler(_e.set(rx, ry, rz));
    _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
    geo.applyMatrix4(_m);
    _c.set(color);
    const n = geo.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.parts.push(geo);
    return this;
  }

  /** Scale the colour of the last part's up-facing (`top`) and sideways-facing (`side`) faces. */
  tintFaces(top: number, side: number): this {
    const g = this.parts[this.parts.length - 1];
    const nrm = g.getAttribute('normal');
    const col = g.getAttribute('color');
    for (let i = 0; i < nrm.count; i++) {
      const f = nrm.getY(i) > 0.5 ? top : Math.abs(nrm.getX(i)) > 0.5 ? side : 1;
      col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
    }
    return this;
  }

  /**
   * Merge into one mesh. Vertices get a baked "ambient occlusion" ramp:
   * darker near the ground (y=0) and on downward faces, so props sit in the dirt.
   */
  build(material: THREE.Material, aoHeight = 1, aoMin = 0.55): THREE.Mesh {
    const geo = mergeGeometries(this.parts, false)!;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const col = geo.getAttribute('color');
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, pos.getY(i) / aoHeight));
      let f = aoMin + (1 - aoMin) * Math.sqrt(t);
      if (nrm.getY(i) < -0.5) f *= 0.7;
      col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
    }
    return new THREE.Mesh(geo, material);
  }
}

function shade(hex: string, f: number, warm = 0): THREE.Color {
  const c = new THREE.Color(hex).multiplyScalar(f);
  c.r *= 1 + warm;
  c.b *= 1 - warm;
  return c;
}

/**
 * Plane facing +z whose UVs sample one sub-rectangle [u0,v0]-[u1,v1] of the static
 * texture. With `bulge`, it is subdivided and domed toward +z like CRT glass (the
 * extra vertices also keep affine warping from smearing the picture up close).
 */
function screenPlane(w: number, h: number, u0: number, v0: number, u1: number, v1: number, bulge = 0): THREE.PlaneGeometry {
  const g = bulge > 0 ? new THREE.PlaneGeometry(w, h, 6, 4) : new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv');
  const pos = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    if (bulge > 0) {
      const x = (pos.getX(i) / w) * 2;
      const y = (pos.getY(i) / h) * 2;
      pos.setZ(i, bulge * (1 - 0.6 * x * x) * (1 - 0.6 * y * y) - bulge * 0.16);
    }
  }
  return g;
}

// ---------------------------------------------------------------------------

export function makePlaceholderModel(p: ModelPlaceholder): THREE.Object3D {
  const color = p.color ?? '#888888';
  const vmat = createPS1Material({ color: '#ffffff', vertexColors: true });
  const root = new THREE.Group();
  const b = new Builder();

  switch (p.shape) {
    case 'box': {
      const [w, h, d] = p.size ?? [0.5, 0.5, 0.5];
      if (Math.min(w, h, d) <= 0.05) buildFramedPanel(b, w, h, d, color, root);
      else buildCrate(b, w, h, d, color);
      root.add(b.build(vmat, Math.max(h, 0.3)));
      break;
    }
    case 'crate': {
      const [w, h, d] = p.size ?? [0.8, 0.8, 0.8];
      buildCrate(b, w, h, d, color);
      root.add(b.build(vmat, Math.max(h, 0.3)));
      break;
    }
    case 'photo': {
      const [w, h, d] = p.size ?? [0.2, 0.26, 0.03];
      buildFramedPanel(b, w, h, d, color, root);
      root.add(b.build(vmat, Math.max(h, 0.3)));
      break;
    }
    case 'plane': {
      const [w, h] = p.size ?? [1, 1, 0];
      b.add(new THREE.PlaneGeometry(w, h), color, 0, h / 2, 0);
      root.add(b.build(vmat, h, 0.8));
      break;
    }
    case 'cylinder': {
      // drum / bin: body plus darker rolled rims
      const [w, h] = p.size ?? [0.5, 1, 0.5];
      const r = w / 2;
      b.add(new THREE.CylinderGeometry(r, r, h, 8), color, 0, h / 2, 0);
      for (const y of [0.02, h * 0.33, h * 0.66, h - 0.02]) b.add(new THREE.CylinderGeometry(r + 0.015, r + 0.015, 0.035, 8, 1, true), shade(color, 0.6), 0, y, 0);
      root.add(b.build(vmat, h));
      break;
    }
    case 'humanoid':
      buildSuitedFigure(b, root, vmat, p.height ?? 1.85, color);
      break;
    case 'person':
      buildPerson(root, p.height ?? 1.68, color);
      break;
    case 'tv':
      buildTV(b, root, vmat, p.size ?? [0.4, 0.32, 0.32], color);
      break;
    case 'door':
      buildDoor(b, p.size ?? [0.9, 2.05, 0.06], color);
      root.add(b.build(vmat, 2.05, 0.6));
      break;
  }
  return root;
}

/**
 * The signature image: a faceless person with a real CRT box (20 cm deep, it
 * juts out in profile) strapped to the chest and a smaller one on the back, both
 * screens hissing static. Slightly wrong: too tall, too narrow in the shoulders,
 * arms a hand too long and held off the body, head cocked, a nylon stocking pulled
 * down over a low-poly skull, no face at all. Dark cloth everywhere so the chest
 * screen is the brightest thing on it. Faces +z. About 900 triangles, 5 draw calls.
 */
function buildSuitedFigure(b: Builder, root: THREE.Group, _vmat: THREE.Material, height: number, coatHex: string): void {
  const s = height / 1.85;
  // cloth gets a small woven-noise texture so it is not flat greybox
  // baked: the chest screen's cold under-glow and the tube's rim live in the vertices
  // (ps1Baked), scaled every static refresh so the glow crawls with the picture
  const cloth = figureMaterial({ color: '#ffffff', vertexColors: true, map: clothTexture() });
  // near-black cloth: the coat must stay darker than the wet floor and walls
  // behind it, so the figure cuts out as a silhouette instead of dissolving
  const coat = shade(coatHex, 1.0);
  const coatDark = shade(coatHex, 0.82);
  const coatEdge = shade(coatHex, 0.55);
  const trousers = shade(coatHex, 0.9, -0.05);
  const shoe = new THREE.Color('#0b0a0a');
  const glove = new THREE.Color('#141414'); // gloved: no pale flesh anywhere
  // nicotine-beige rig housing, grimed: a step lighter than the coat so the box reads
  // as a box (not more coat) in profile, still far below the screen
  const plastic = new THREE.Color('#4f493c');
  const plasticDark = new THREE.Color('#2a2620');
  /** The housing's top and side faces, a worn lighter edge that catches the tube. */
  const plasticEdge = new THREE.Color('#6e6552');
  const webbing = new THREE.Color('#4a4838'); // olive webbing: a shade lighter than the coat, so the straps read
  const buckle = new THREE.Color('#57554c');

  const B = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.ColorRepresentation, rx = 0, ry = 0, rz = 0) =>
    b.box(w * s, h * s, d * s, x * s, y * s, z * s, c, rx, ry, rz);
  /** A tapered four-sided block (a hand, a finger): wider at the top. */
  const taper = (top: number, bottom: number, h: number, depth: number, x: number, y: number, z: number, c: THREE.Color, rz = 0) =>
    b.add(new THREE.CylinderGeometry(top * s, bottom * s, h * s, 4, 1), c, x * s, y * s, z * s, 0, Math.PI / 4, rz, 1, 1, depth);

  // shoes and legs (knees turned in a fraction)
  B(0.11, 0.07, 0.27, -0.09, 0.035, 0.03, shoe);
  B(0.11, 0.07, 0.27, 0.09, 0.035, 0.03, shoe);
  B(0.12, 0.9, 0.14, -0.085, 0.52, 0, trousers, 0, 0, -0.025);
  B(0.12, 0.9, 0.14, 0.085, 0.52, 0, trousers, 0, 0, 0.025);
  // long coat: chest, waist, flared skirt to the knee, a split at the back
  B(0.38, 0.38, 0.23, 0, 1.26, 0, coat);
  B(0.34, 0.26, 0.22, 0, 0.95, 0, coat);
  B(0.37, 0.38, 0.25, 0, 0.66, -0.005, coatDark);
  B(0.012, 0.3, 0.01, 0, 0.62, -0.132, coatEdge);
  // front edge of the coat and the hem: darker seams that catch no light
  B(0.015, 0.36, 0.01, 0.03, 0.66, 0.128, coatEdge);
  B(0.38, 0.03, 0.26, 0, 0.485, -0.005, coatEdge);
  // pockets
  B(0.1, 0.015, 0.01, -0.11, 0.76, 0.128, coatEdge);
  B(0.1, 0.015, 0.01, 0.11, 0.76, 0.128, coatEdge);
  // one yoke for both shoulders: a single extruded profile, two hard flat planes
  // sloping down from the collar to a sharp shoulder point, then straight down the
  // arm: a heavy coat with a box strapped over it, not a rounded mannequin
  {
    const half: [number, number][] = [
      [0.0, 0.068], [0.05, 0.066], [0.262, 0.004], [0.292, -0.01], [0.302, -0.036], [0.304, -0.17],
    ];
    const shape = new THREE.Shape();
    shape.moveTo(-0.15 * s, -0.12 * s);
    for (let i = half.length - 1; i >= 0; i--) shape.lineTo(-half[i][0] * s, half[i][1] * s);
    for (let i = 1; i < half.length; i++) shape.lineTo(half[i][0] * s, half[i][1] * s);
    shape.lineTo(0.15 * s, -0.12 * s);
    shape.closePath();
    const depth = 0.235 * s;
    const yoke = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
    yoke.translate(0, 0, -depth / 2);
    // world-scale UVs for the cloth weave (Extrude's own UVs are in metres already)
    const uv = yoke.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2.6, uv.getY(i) * 2.6);
    b.add(yoke, coat, 0, 1.46 * s, 0);
  }
  // arms held a hand's width off the body, dead straight and too long
  // (fingertips below mid-thigh): daylight between arm and coat in silhouette
  for (const sx of [-1, 1]) {
    // (a few centimetres forward of the coat's side seam, so they show in profile)
    B(0.09, 0.36, 0.11, sx * 0.25, 1.2, 0.03, coat, 0, 0, sx * 0.07);
    B(0.08, 0.4, 0.1, sx * 0.268, 0.83, 0.04, coatDark, 0, 0, sx * 0.02);
    B(0.088, 0.04, 0.108, sx * 0.272, 0.645, 0.04, coatEdge); // cuff
    // gloved hand: a tapered block, a little thinner at the knuckles, and the
    // long fingers hanging together past the hem, tapering to a point
    taper(0.05, 0.04, 0.16, 0.62, sx * 0.272, 0.545, 0.045, glove);
    taper(0.034, 0.012, 0.13, 0.55, sx * 0.268, 0.4, 0.05, glove, sx * 0.04);
  }

  // --- the rig: a real CRT box on the chest, 20 cm deep: in profile it juts out
  // past the arms like a television strapped to a man, which is what it is ---
  const cz = 0.115 + 0.1;
  B(0.42, 0.34, 0.2, 0, 1.17, cz, plastic);
  b.tintFaces(1.55, 1.3); // the top and sides catch the tube: a lighter edge against the walls
  // bezel lip
  B(0.42, 0.04, 0.02, 0, 1.32, cz + 0.105, plasticDark);
  B(0.42, 0.05, 0.02, 0, 1.025, cz + 0.105, plasticDark);
  B(0.04, 0.34, 0.02, -0.19, 1.17, cz + 0.105, plasticDark);
  B(0.04, 0.34, 0.02, 0.19, 1.17, cz + 0.105, plasticDark);
  // a one-centimetre worn rim round the housing's front top and side edges: one
  // low-res pixel at 1.5 m that keeps the box's corner against the corridor wall
  B(0.42, 0.01, 0.012, 0, 1.335, cz + 0.094, plasticEdge);
  for (const ex of [-1, 1]) B(0.01, 0.34, 0.012, ex * 0.205, 1.17, cz + 0.094, plasticEdge);
  // vents along the side panels
  for (const ex of [-1, 1]) for (const vy of [1.1, 1.14, 1.18]) B(0.004, 0.012, 0.12, ex * 0.211, vy, cz - 0.02, plasticDark);
  // a single knob on the bottom rail
  B(0.03, 0.03, 0.02, 0.15, 1.025, cz + 0.12, '#3a3630');
  // the back box, plainer and 16 cm deep, with a bent stub antenna
  const bz = -0.115 - 0.08;
  B(0.38, 0.32, 0.16, 0, 1.2, bz, plastic);
  b.tintFaces(1.45, 1.25);
  B(0.38, 0.04, 0.02, 0, 1.34, bz - 0.09, plasticDark);
  B(0.38, 0.04, 0.02, 0, 1.06, bz - 0.09, plasticDark);
  B(0.02, 0.22, 0.02, 0.13, 1.45, bz, '#2b2b2b', 0.3, 0, -0.35);
  // two webbing straps over the shoulders: from the chest box's top corners,
  // up over the yoke, down to the back box. A buckle on each front run.
  for (const sx of [-1, 1]) {
    const x = sx * 0.1;
    B(0.045, 0.2, 0.012, x, 1.42, 0.125, webbing, -0.55);
    B(0.05, 0.012, 0.25, x, 1.527, -0.005, webbing);
    B(0.045, 0.2, 0.012, x, 1.42, -0.135, webbing, 0.55);
    B(0.05, 0.035, 0.016, x, 1.37, 0.152, buckle, -0.55);
  }
  // waist strap and a battery pack on the hip, its lead running up to the box
  B(0.4, 0.045, 0.3, 0, 0.99, 0.005, webbing);
  B(0.09, 0.13, 0.06, 0.2, 0.9, 0.06, '#24221f');
  B(0.012, 0.012, 0.11, 0.2, 0.99, 0.11, '#111');

  const body = b.build(cloth, 1.0 * s, 0.55);
  body.name = 'body';
  root.add(body);

  // screens (separate material: emissive static). The chest is the brightest
  // thing on the figure; a faint cold halo spills past the bezel onto the coat.
  const screen = createStaticMaterial('#ffffff', 1.0, [0, 0, 0.5, 0.5]);
  // curved glass, sitting 5 mm proud of the housing (it z-fought the box face and
  // lost half the picture up close), bulging another centimetre at the middle
  const chest = new THREE.Mesh(screenPlane(0.34 * s, 0.25 * s, 0, 0, 0.5, 0.5, 0.011 * s), screen);
  chest.position.set(0, 1.175 * s, (cz + 0.105) * s);
  const backScreen = new THREE.Mesh(screenPlane(0.3 * s, 0.22 * s, 0.5, 0.5, 1, 1, 0.009 * s), createStaticMaterial('#ffffff', 0.85, [0.5, 0.5, 1, 1]));
  backScreen.position.set(0, 1.2 * s, (bz - 0.085) * s);
  backScreen.rotation.y = Math.PI;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.56 * s, 0.44 * s), createGlowMaterial('#bcd0d0', 0.05));
  halo.position.set(0, 1.17 * s, (cz + 0.12) * s);
  halo.renderOrder = 2;
  halo.name = 'halo';
  // the glass is domed: the tube behind Leah catches on it as one soft diagonal glint
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.035 * s, 0.13 * s), createGlowMaterial('#dfeee8', 0.45, false, 'streak'));
  glint.position.set(-0.1 * s, 1.215 * s, (cz + 0.114) * s);
  glint.rotation.z = -0.75;
  glint.renderOrder = 3;
  root.add(chest, backScreen, halo, glint);

  // faceless head on its own pivot (scenes may twitch it): a dark nylon stocking pulled
  // down over a long skull, no hood rim and no hole. Low-poly on purpose (10 x 8, flat
  // shaded): hard planes that wobble with the vertex snap, a centre ridge where a nose
  // pushes the cloth out, and across where the eyes should be the nylon is dragged
  // into one pulled crease (stockingTexture). Cloth over a face, and nothing under it.
  // A short neck in the same cloth. Cocked and dropped a few degrees at rest: listening.
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 1.59 * s, 0.02 * s);
  head.rotation.set(0.12, 0, 0.15);
  const hb = new Builder();
  // skull: a 10 x 8 sphere pulled into a long egg, 0.162 m wide, 0.245 m tall (an
  // eighth narrower and a tenth taller than a person's: wrong without being cartoon).
  // phiStart puts a vertex column dead centre on the face: the ridge of the nose.
  const RX = 0.081;
  const RY = 0.1225;
  const RZ = 0.094;
  const CY = 0.118;
  const skull = new THREE.SphereGeometry(1, 10, 8, Math.PI / 10);
  const sp = skull.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    const ux = sp.getX(i);
    const uy = sp.getY(i);
    const uz = sp.getZ(i);
    // jaw narrower than the crown, the back of the skull fuller than the face
    const jaw = Math.max(0, -uy);
    let x = ux * RX * (1 - 0.22 * jaw * jaw);
    // the occiput swells out behind, above the nape: a skull, not an egg, from the side
    const occ = uz < 0 ? Math.max(0, 1 - Math.abs(uy - 0.15) / 0.6) : 0;
    let z = uz * RZ * (uz < 0 ? 1.04 + 0.14 * occ : 1 - 0.16 * jaw * jaw);
    const y = uy * RY;
    if (uz > 0) {
      // the stocking drawn taut and flat across the face; the eye row sinks a little
      // under the brow, so the crease has a plane to fold under
      const band = Math.max(0, 1 - Math.abs(uy + 0.05) / 0.75);
      z = Math.min(z, RZ * (0.8 + 0.2 * (1 - band)));
      if (Math.abs(uy) < 0.05) z -= 0.006;
    }
    if (Math.abs(x) < 1e-6) x = 0;
    sp.setXYZ(i, x * s, (y + CY) * s, z * s);
  }
  // flat normals: every face its own hard plane (computed after de-indexing)
  const skullGeo = skull.toNonIndexed();
  skull.dispose();
  skullGeo.computeVertexNormals();
  // grey nylon, lighter than the coat: unlit (from 3 m out, or with the screen's glow
  // faded) it is still a black cut-out against the tube; up close the chest screen
  // finds its planes, the seam and the crease
  const stocking = new THREE.Color('#34363a');
  hb.add(skullGeo, stocking, 0, 0, 0);
  // the neck, a little forward of the skull's centre, into the collar (a fifth shorter
  // than it was: in profile it read as a periscope)
  const neck = new THREE.CylinderGeometry(0.047 * s, 0.056 * s, 0.136 * s, 6);
  const nuv = neck.getAttribute('uv');
  for (let i = 0; i < nuv.count; i++) nuv.setXY(i, 0.3 + nuv.getX(i) * 0.4, nuv.getY(i) * 0.25); // plain knit, below the crease
  hb.add(neck, stocking, 0, -0.037 * s, -0.008 * s, 0.22);
  const stockingMat = figureMaterial({ color: '#ffffff', vertexColors: true, map: stockingTexture() });
  const headMesh = hb.build(stockingMat, 0.25 * s, 1);
  // the front of the stocking: darker than the rest of the head as it turns toward you,
  // so the light from the tube behind only ever rims the very top
  {
    const nrm = headMesh.geometry.getAttribute('normal');
    const col = headMesh.geometry.getAttribute('color');
    for (let i = 0; i < nrm.count; i++) {
      const k = Math.min(1, Math.max(0, (nrm.getZ(i) + 0.15) / 0.75));
      const f = 1 - 0.3 * k * k * (3 - 2 * k);
      col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
    }
  }
  head.add(headMesh);
  root.add(head);
  // a worn sheen on the crown only: the tube behind and above catches it as a
  // one-pixel cold rim on top of the head; the body's sheen stays on the rig tops
  rimSheen(headMesh, 1.7, true);
  rimSheen(body, 1.5, false);
  // the screen lights its wearer from below; the tube behind rims the crown and shoulders
  head.updateMatrix();
  bakeFigureLight(body, null, s, cz, 1, 1, false);
  bakeFigureLight(headMesh, head.matrix, s, cz, 5, 0.8, true);
}

/**
 * The suited figures' baked light (screen under-glow, tube rim: the `ps1Baked` attribute)
 * is scaled per model, never globally. Every figure material is made against the shared
 * `sharedGlow` (0 unless a scene still uses the deprecated setFigureGlow(k): a figure
 * nobody drives stays the flat black cut-out of the signature image).
 * setFigureGlow(model, k) gives that one model figure materials of its
 * own with their own gain (once; marked `userData.instanceMaterial`, freed by
 * BaseScene.dispose), so a still figure lighting up as Leah nears it never lights the
 * citizens' suits on the same street (the glow was module-global).
 * Unreal: a scalar parameter on the figure's dynamic material instance, driven by the
 * same distance curve.
 */
interface FigureGlow {
  /** Uniform shared by this model's own figure materials. */
  gain: { value: number };
  /** 0..1 as the scene set it (distance); times the static's flicker at each refresh. */
  near: number;
}
/** Every figure that has no glow of its own (the deprecated numeric setFigureGlow drives it). */
const sharedGlow: FigureGlow = { gain: { value: 0 }, near: 0 };
let glowInstances: FigureGlow[] = [sharedGlow];
/** Options each figure material was made with, so a model can be given copies of its own. */
const figureMatOpts = new WeakMap<THREE.Material, PS1MaterialOptions>();
/** Model -> its own glow (kept out of userData, which Object3D.clone copies as JSON). */
const figureGlows = new WeakMap<THREE.Object3D, FigureGlow>();

/** The baked glow at full nearness for the static's flicker `k` (~0.82..1.07). */
function figureGlowLevel(k: number): number {
  return 0.55 + 0.45 * (k / 0.95);
}

/** A figure material: its baked light stays off until setFigureGlow gives its model a gain. */
function figureMaterial(o: PS1MaterialOptions): THREE.MeshLambertMaterial {
  const m = createPS1Material({ ...o, baked: true, bakeGain: sharedGlow.gain });
  figureMatOpts.set(m, o);
  return m;
}

/**
 * How much of this figure's prelit light (screen under-glow, tube rim) shows: 0 = none,
 * 1 = all. Scenes drive it from the player's distance to that figure (from 3 m out it stays
 * the flat black cut-out; only up close does the chest screen visibly light its wearer):
 *   setFigureGlow(this.figure, smoothstep(3.2, 1.5, d));
 * The first call gives the model figure materials of its own (it allocates then only);
 * after that it is two field writes. A model without figure materials is unaffected.
 * @deprecated form `setFigureGlow(k)`: every figure without a glow of its own at once (the
 * old module-global behaviour: in 1.1b the citizens lit up with the still figure). Pass the model.
 */
export function setFigureGlow(model: THREE.Object3D, k: number): void;
/** @deprecated pass the model: setFigureGlow(model, k). */
export function setFigureGlow(k: number): void;
export function setFigureGlow(a: THREE.Object3D | number, b?: number): void {
  if (typeof a === 'number') {
    sharedGlow.near = a < 0 ? 0 : a > 1 ? 1 : a;
    sharedGlow.gain.value = figureGlowLevel(staticK) * sharedGlow.near;
    return;
  }
  const model = a;
  const k = b ?? 0;
  let inst = figureGlows.get(model);
  if (!inst) {
    const own: FigureGlow = { gain: { value: 0 }, near: 0 };
    inst = own;
    figureGlows.set(model, own);
    const swapped = new Map<THREE.Material, THREE.MeshLambertMaterial>();
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const opts = figureMatOpts.get(mesh.material);
      if (!opts) return;
      let m = swapped.get(mesh.material);
      if (!m) {
        m = createPS1Material({ ...opts, baked: true, bakeGain: own.gain });
        m.userData.instanceMaterial = true;
        m.addEventListener('dispose', () => {
          glowInstances = glowInstances.filter((x) => x !== own);
        });
        swapped.set(mesh.material, m);
      }
      mesh.material = m;
    });
    if (swapped.size) glowInstances.push(own);
  }
  inst.near = k < 0 ? 0 : k > 1 ? 1 : k;
  inst.gain.value = figureGlowLevel(staticK) * inst.near;
}

/**
 * Prelit light on the suited figure, in its local frame (faces +z):
 *  - under-glow: the chest screen as a soft cold emitter a hand in front of the glass.
 *    It finds the jaw's underside and the neck, the coat front round and below
 *    the rig, the gloves. Falls off with distance squared, wrapped a little.
 *  - rim: the tube hangs behind and above; up- and side-facing faces of the head and
 *    shoulders catch a faint cold edge, so the egg head separates from the dark.
 * `toLocal` places head geometry (it hangs off its own pivot) in the figure frame.
 */
function bakeFigureLight(mesh: THREE.Mesh, toLocal: THREE.Matrix4 | null, s: number, cz: number, glowGain: number, rimGain: number, head: boolean): void {
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const out = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = toLocal ? new THREE.Matrix3().getNormalMatrix(toLocal) : null;
  const ex = 0;
  const ey = 1.12 * s;
  const ez = (cz + 0.16) * s;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nrm, i);
    if (toLocal) {
      p.applyMatrix4(toLocal);
      n.applyMatrix3(nm!).normalize();
    }
    // under-glow
    const dx = ex - p.x;
    const dy = ey - p.y;
    const dz = ez - p.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const d = Math.sqrt(d2);
    const facing = Math.max(0, ((dx * n.x + dy * n.y + dz * n.z) / d + 0.35) / 1.35);
    // only what is in front of the rig sees the glass
    const front = Math.min(1, Math.max(0, (p.z + 0.02 * s) / (0.12 * s)));
    let glow = glowGain * Math.min(3.5, (0.2 * facing * front) / (d2 / (s * s) + 0.05));
    // on the head the screen finds only what faces down at it: the underside of the
    // jaw and the front of the neck. The face itself, square above the glass, stays
    // the darkest thing on the figure.
    if (head) glow *= p.y < 1.55 * s ? 1 : Math.max(1.7 * Math.max(0, n.z), Math.min(1, Math.max(0, (-n.y - 0.1) / 0.45)));
    // rim: up- and side-facing, upper body only (on the head the crown only: the back
    // of the skull stays as dark as the coat)
    const up = Math.max(0, n.y);
    const side = Math.max(0, Math.abs(n.x) - 0.55) / 0.45;
    const back = head ? 0 : Math.max(0, -n.z);
    const high = Math.min(1, Math.max(0, (p.y / s - 1.25) / 0.2));
    const rim = rimGain * high * (0.9 * up * up + (head ? 0.15 : 0.6) * side + 0.35 * back);
    out[i * 3] = glow * 0.62 + rim * 0.42;
    out[i * 3 + 1] = glow * 0.8 + rim * 0.62;
    out[i * 3 + 2] = glow * 0.95 + rim * 0.58;
  }
  geo.setAttribute('ps1Baked', new THREE.BufferAttribute(out, 3));
}

/**
 * Brighten vertices that face up (and, unless crownOnly, back): Lambert only
 * shows it where a light from above or behind reaches, so backlit it reads as a rim.
 */
function rimSheen(mesh: THREE.Mesh, k: number, crownOnly: boolean): void {
  const nrm = mesh.geometry.getAttribute('normal');
  const col = mesh.geometry.getAttribute('color');
  for (let i = 0; i < nrm.count; i++) {
    const ny = Math.max(0, nrm.getY(i));
    const up = crownOnly ? ny * ny * ny : ny * 0.7 + Math.max(0, -nrm.getZ(i)) * 0.5;
    const f = 1 + (k - 1) * Math.min(1, up);
    col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
  }
}

let stockingTex: THREE.DataTexture | null = null;

/**
 * 32x32 nylon for the head (sphere UVs: u = 0.2 is the centre of the face, v = 0.5 the
 * eye line): a fine knit of vertical wales, a seam down the middle of the face and the
 * back, and across the eyes one pulled crease: a dark fold with the stretched, shinier
 * nylon above it thinning out toward the temples, and pull lines dragging down and out
 * from its ends. A multiplier on the stocking's near-black vertex colour.
 */
function stockingTexture(): THREE.DataTexture {
  if (!stockingTex) {
    const N = 32;
    const d = new Uint8Array(N * N * 4);
    let seed = 0x2545f491;
    const r = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    const FX = 6.4; // texel column of the face's centre (u = 0.2)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        // knit: alternate wales a touch lighter, speckle, a ladder run down one cheek
        let v = 0.52 + (x % 2 ? 0.05 : -0.03) + 0.08 * r();
        if (x === 10 && y > 4 && y < 15) v -= 0.14;
        // distance round the head from the face's centre, in texels (wraps)
        const du = Math.min(Math.abs(x - FX), N - Math.abs(x - FX));
        const front = Math.max(0, 1 - du / 8.5);
        // the seams: front (through the nose) and back
        const seam = Math.abs(x - FX) < 0.6 || Math.abs(x - (FX + 16)) < 0.6;
        if (seam) v -= 0.14;
        if (Math.abs(x - (FX + 1)) < 0.6 && y > 6) v += 0.08;
        // the pulled crease across the eyes (rows run bottom-up: y = 16 is the eye line)
        if (front > 0) {
          const sag = du * du * 0.04; // the fold dips toward the temples
          const cy = 15.5 - sag;
          if (Math.abs(y - cy) < 0.8) v = 0.14 + (seam ? 0.08 : 0); // the fold (the seam rides over it)
          else if (y > cy && y < cy + 3.2) v += 0.48 * front * (1 - (y - cy) / 4.5); // stretched, shinier nylon above
          else if (y < cy && y > cy - 2) v -= 0.12 * front; // shadow under the fold
          // pull lines dragging down and out from the crease's ends
          const t = (du - 3) / 5;
          if (t > 0 && t < 1 && Math.abs(y - (cy - 1.5 - t * 6)) < 0.55) v -= 0.18 * (1 - t);
        }
        const c = Math.round(255 * Math.min(1, Math.max(0, v)));
        const i = (y * N + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = c;
        d[i + 3] = 255;
      }
    stockingTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    stockingTex.magFilter = THREE.NearestFilter;
    stockingTex.minFilter = THREE.NearestFilter;
    stockingTex.wrapS = stockingTex.wrapT = THREE.RepeatWrapping;
    stockingTex.generateMipmaps = false;
    stockingTex.colorSpace = THREE.SRGBColorSpace;
    stockingTex.userData.global = true; // module-level, shared: never released with a model
    stockingTex.needsUpdate = true;
  }
  return stockingTex;
}

let clothTex: THREE.DataTexture | null = null;

/** 16x16 woven-noise multiplier for cloth: vertical fold streaks, speckle, a darker weft. */
function clothTexture(): THREE.DataTexture {
  if (!clothTex) {
    const N = 16;
    const d = new Uint8Array(N * N * 4);
    let seed = 0x9e3779b9;
    const r = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    const cols = Array.from({ length: N }, () => r());
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        // fold streaks down the cloth, a darker weft every fourth row, lint and stains:
        // strong enough to read on near-black wool once the chest screen lights it
        let v = 0.62 + 0.3 * cols[x] + 0.12 * r();
        if (y % 4 === 0) v -= 0.12;
        if (r() < 0.06) v -= 0.25;
        const c = Math.round(255 * Math.min(1, Math.max(0, v)));
        const i = (y * N + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = c;
        d[i + 3] = 255;
      }
    clothTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
    clothTex.magFilter = THREE.NearestFilter;
    clothTex.minFilter = THREE.NearestFilter;
    clothTex.wrapS = clothTex.wrapT = THREE.RepeatWrapping;
    clothTex.generateMipmaps = false;
    clothTex.colorSpace = THREE.SRGBColorSpace;
    clothTex.userData.global = true; // module-level, shared: never released with a model
    clothTex.needsUpdate = true;
  }
  return clothTex;
}

/**
 * An ordinary person, no suit: Leah's stand-in for third-person shots. A
 * knee-length wool coat buttoned against the cold, a rust scarf (the one warm
 * colour on her), dark jeans, worn boots, shoulder-length dark hair, a pale
 * face and bare hands: everything the suited figure is not. Faces +z, feet at
 * y = 0. Three parts so a cutscene can give her life (ActorOptions.idle):
 *   "legs" (static), "body" (pivot at the hips: coat, arms, scarf), and
 *   "head" (a child of body, pivot at the neck). About 600 triangles, 3 draws.
 */
function buildPerson(root: THREE.Group, height: number, coatHex: string): void {
  const s = height / 1.68;
  const cloth = createPS1Material({ color: '#ffffff', vertexColors: true, map: clothTexture() });
  const skinMat = createPS1Material({ color: '#ffffff', vertexColors: true });
  const coat = shade(coatHex, 1);
  const coatDark = shade(coatHex, 0.72);
  const denim = new THREE.Color('#1c2129');
  const boot = new THREE.Color('#141110');
  const scarf = new THREE.Color('#6a3424');
  const skin = new THREE.Color('#9a8070');
  const hair = new THREE.Color('#17120f');
  const hip = 0.92 * s;
  const cyl = (rt: number, rb: number, h: number, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg);

  // legs: jeans from under the coat hem down to scuffed boots, weight on the left foot
  const legs = new Builder();
  for (const [x, lean] of [[-0.09, 0.02], [0.095, -0.05]] as const) {
    legs.add(cyl(0.068 * s, 0.056 * s, 0.6 * s, 6), denim, x * s, 0.4 * s, 0, lean);
    legs.box(0.11 * s, 0.1 * s, 0.25 * s, x * s, 0.05 * s, 0.035 * s, boot).tintFaces(1.3, 0.85);
  }
  const legMesh = legs.build(cloth, hip, 0.5);
  legMesh.name = 'legs';
  root.add(legMesh);

  // body: pivot at the hips so a breath and a shift of weight move everything above them
  const body = new THREE.Group();
  body.name = 'body';
  body.position.y = hip;
  root.add(body);
  const up = new Builder();
  // coat: a tapered wool tube, flattened front to back, flaring a little to the hem
  up.add(cyl(0.2 * s, 0.25 * s, 0.62 * s, 8), coat, 0, 0.1 * s, 0, 0, 0, 0, 1, 1, 0.72);
  up.add(cyl(0.25 * s, 0.27 * s, 0.32 * s, 8), coatDark, 0, -0.36 * s, 0, 0, 0, 0, 1, 1, 0.74);
  // shoulders (a touch round: she is tired), lapels and a belt pulled tight
  up.add(cyl(0.12 * s, 0.205 * s, 0.12 * s, 8), coat, 0, 0.46 * s, -0.01 * s, 0.08, 0, 0, 1, 1, 0.72);
  up.box(0.05 * s, 0.32 * s, 0.02 * s, -0.06 * s, 0.24 * s, 0.14 * s, coatDark, 0, 0, 0.18);
  up.box(0.05 * s, 0.32 * s, 0.02 * s, 0.06 * s, 0.24 * s, 0.14 * s, coatDark, 0, 0, -0.18);
  up.add(cyl(0.215 * s, 0.215 * s, 0.045 * s, 8), coatDark, 0, -0.04 * s, 0, 0, 0, 0, 1, 1, 0.74);
  // scarf wound twice at the throat, one tail down the front
  up.add(cyl(0.085 * s, 0.11 * s, 0.1 * s, 7), scarf, 0, 0.55 * s, 0, 0, 0, 0, 1, 1, 0.9);
  up.box(0.07 * s, 0.26 * s, 0.025 * s, 0.05 * s, 0.38 * s, 0.155 * s, shade('#6a3424', 0.8), 0.08, 0, -0.05);
  // arms hang close, hands half in the coat pockets' shadow
  for (const sx of [-1, 1]) {
    up.add(cyl(0.058 * s, 0.05 * s, 0.56 * s, 6), coat, sx * 0.215 * s, 0.2 * s, 0.01 * s, 0.05, 0, sx * 0.07);
    up.box(0.07 * s, 0.09 * s, 0.05 * s, sx * 0.235 * s, -0.11 * s, 0.03 * s, skin);
  }
  const upper = up.build(cloth, 0.6 * s, 0.75);
  upper.name = 'torso';
  body.add(upper);

  // head on a neck pivot, slightly bowed
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.62 * s, 0);
  head.rotation.x = 0.12;
  body.add(head);
  const hb = new Builder();
  hb.add(cyl(0.045 * s, 0.05 * s, 0.08 * s, 6), skin, 0, 0.03 * s, 0);
  hb.add(new THREE.IcosahedronGeometry(0.1 * s, 0), skin, 0, 0.15 * s, 0.01 * s, 0, 0, 0, 0.88, 1.12, 0.95);
  // hair: a cap over the crown and down the back to the shoulders, a fringe to one side
  hb.add(new THREE.IcosahedronGeometry(0.108 * s, 0), hair, 0, 0.17 * s, -0.012 * s, 0, 0, 0, 0.95, 1.05, 1);
  hb.add(cyl(0.095 * s, 0.115 * s, 0.2 * s, 7), hair, 0, 0.085 * s, -0.035 * s, 0.12, 0, 0, 1, 1, 0.62);
  hb.box(0.09 * s, 0.05 * s, 0.03 * s, -0.03 * s, 0.215 * s, 0.075 * s, hair, 0, 0, 0.3);
  // tired eyes: two dark smudges, nothing more at 320x240
  for (const sx of [-1, 1]) hb.box(0.035 * s, 0.014 * s, 0.01 * s, sx * 0.036 * s, 0.155 * s, 0.093 * s, '#3a2a24');
  const headMesh = hb.build(skinMat, 1, 1);
  head.add(headMesh);
}

/** Portable CRT: housing, tapered back, bezel, buttons, bent rabbit ears. Faces +z. */
function buildTV(b: Builder, root: THREE.Group, vmat: THREE.Material, size: [number, number, number], hex: string): void {
  const [w, h, d] = size;
  const body = shade(hex, 1);
  const dark = shade(hex, 0.55);
  b.box(w, h, d * 0.62, 0, h / 2, d * 0.19, body);
  b.box(w * 0.72, h * 0.74, d * 0.38, 0, h * 0.47, -d * 0.31, dark);
  // bezel
  const fz = d * 0.5 + 0.008;
  b.box(w, h * 0.12, 0.016, 0, h * 0.94, fz, dark);
  b.box(w, h * 0.2, 0.016, 0, h * 0.1, fz, dark);
  b.box(w * 0.1, h, 0.016, -w * 0.45, h / 2, fz, dark);
  b.box(w * 0.1, h, 0.016, w * 0.45, h / 2, fz, dark);
  // buttons and a tuning dial
  for (let i = 0; i < 4; i++) b.box(0.025, 0.015, 0.01, -w * 0.3 + i * 0.04, h * 0.09, fz + 0.012, '#9c968a');
  b.box(0.04, 0.04, 0.02, w * 0.33, h * 0.1, fz + 0.015, '#151412');
  // rabbit ears, one bent
  b.box(0.012, 0.34, 0.012, -0.05, h + 0.15, -0.05, '#3a3a3a', 0, 0, 0.45);
  b.box(0.012, 0.3, 0.012, 0.06, h + 0.12, -0.05, '#3a3a3a', 0.2, 0, -0.75);
  b.box(0.09, 0.03, 0.06, 0, h + 0.015, -0.05, dark);
  root.add(b.build(vmat, h, 0.7));
  const scr = new THREE.Mesh(screenPlane(w * 0.8, h * 0.66, 0.5, 0, 1, 0.5), createStaticMaterial('#f4fbff', 1.0, [0.5, 0, 1, 0.5]));
  scr.position.set(0, h * 0.53, fz - 0.004);
  root.add(scr);
}

/** Steel-cased basement door: two panels, kick plate, wired glass, hasp and padlock. Faces +z. */
function buildDoor(b: Builder, size: [number, number, number], hex: string): void {
  const [w, h, d] = size;
  const body = shade(hex, 1);
  const panel = shade(hex, 1.18, 0.03);
  const metal = new THREE.Color('#4a4a46');
  const brass = new THREE.Color('#7d6a3e');
  b.box(w, h, d, 0, h / 2, 0, body);
  for (const sz of [1, -1]) {
    const z = sz * (d / 2 + 0.008);
    b.box(w * 0.7, h * 0.34, 0.016, 0, h * 0.27, z, panel);
    b.box(w * 0.7, h * 0.17, 0.016, 0, h * 0.53, z, panel);
    b.box(w * 0.94, 0.22, 0.012, 0, 0.12, sz * (d / 2 + 0.006), metal); // kick plate
    // wired-glass window: black pane set back into the door (a scene may light it), wire cross
    b.box(0.3, 0.36, 0.004, 0, h * 0.8, sz * (d / 2 + 0.003), '#0b0e10');
    b.box(0.3, 0.012, 0.02, 0, h * 0.8, z, '#5a5a52');
    b.box(0.012, 0.36, 0.02, 0, h * 0.8, z, '#5a5a52');
    b.box(0.34, 0.03, 0.02, 0, h * 0.8 + 0.195, z, body);
    b.box(0.34, 0.03, 0.02, 0, h * 0.8 - 0.195, z, body);
    // lever handle and escutcheon
    b.box(0.05, 0.2, 0.012, w / 2 - 0.09, 1.0, sz * (d / 2 + 0.006), brass);
    b.box(0.14, 0.025, 0.03, w / 2 - 0.13, 1.05, sz * (d / 2 + 0.025), brass);
  }
  // front face wear (+z): a black hand-smear round the lever, boot scuffs and
  // bright scratches on the kick plate, a grey bloom of damp along the bottom
  const fz = d / 2 + 0.024; // just proud of the panels
  b.box(0.2, 0.26, 0.002, w / 2 - 0.13, 1.03, fz - 0.005, shade(hex, 0.55));
  const scuffs: [number, number, number, number][] = [
    [-0.22, 0.09, 0.16, 0.05], [0.05, 0.16, 0.22, 0.04], [0.24, 0.06, 0.12, 0.06], [-0.05, 0.05, 0.09, 0.03],
  ];
  for (const [x, y, sw, sh] of scuffs) b.box(sw, sh, 0.002, x, y, d / 2 + 0.016, '#202120', 0, 0, (x * 7) % 0.3);
  for (const [x, y, a] of [[-0.12, 0.14, 0.2], [0.15, 0.09, -0.12], [0.0, 0.19, 0.05]] as const) b.box(0.14, 0.006, 0.002, x, y, d / 2 + 0.0175, '#7a7a70', 0, 0, a);
  b.box(w * 0.98, 0.1, 0.002, 0, 0.26, fz - 0.007, shade(hex, 0.7, -0.05));
  // hasp across the gap and a fat padlock: this door is not opening
  b.box(0.16, 0.05, 0.012, w / 2 + 0.03, 1.32, d / 2 + 0.012, metal);
  b.box(0.08, 0.09, 0.04, w / 2 - 0.02, 1.24, d / 2 + 0.04, '#4e3c20');
  b.box(0.05, 0.05, 0.012, w / 2 - 0.02, 1.31, d / 2 + 0.04, '#5c5a52');
  // rust has wept out of the lock for years: brown bleed down the paint
  const rustCols = ['#4a2a16', '#3a2414', '#5a3218'];
  const runs: [number, number, number][] = [[-0.035, 0.42, 0.03], [-0.005, 0.62, 0.02], [0.02, 0.3, 0.025], [0.045, 0.5, 0.012]];
  runs.forEach(([dx, len, rw], i) => b.box(rw, len, 0.002, w / 2 - 0.02 + dx, 1.2 - len / 2, fz - 0.003, rustCols[i % 3]));
  b.box(0.12, 0.08, 0.002, w / 2 - 0.02, 1.2, fz - 0.003, '#3e2614');
}

/** 3x5 stencil digits (bits left to right), for crate markings. */
const STENCIL: Record<string, number[]> = {
  '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [7, 1, 7, 4, 7], '3': [7, 1, 3, 1, 7], '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 7, 1, 7], '6': [7, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 7],
};

/**
 * Packing crate: straight horizontal boards on every side (each board its own shade,
 * dark gaps between them showing the carcass), a board lid, darker corner posts and
 * rails, and a stencilled lot number in faded black paint on the front. The number
 * comes from the crate's size, so two crates of one size match (a lot), others differ.
 */
function buildCrate(b: Builder, w: number, h: number, d: number, hex: string): void {
  let seed = Math.floor((w * 97 + h * 89 + d * 83) * 1000) | 1;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 8) & 0xffff) / 65536;
  };
  const gap = shade(hex, 0.28);
  const batten = shade(hex, 0.62, 0.02);
  const t = Math.min(w, h, d) * 0.08;
  // the carcass, seen only through the gaps between boards
  b.box(w - t, h - t, d - t, 0, h / 2, 0, gap);
  const rows = 4;
  const g = 0.014; // gap between boards
  const ph = (h - 2 * t) / rows;
  const bt = t * 0.55; // board thickness
  const board = () => shade(hex, 0.78 + rnd() * 0.36, (rnd() - 0.5) * 0.12);
  for (let r = 0; r < rows; r++) {
    const y = t + ph * (r + 0.5);
    for (const sz of [-1, 1]) b.box(w - 2 * t, ph - g, bt, 0, y, sz * (d / 2 - bt / 2), board());
    for (const sx of [-1, 1]) b.box(bt, ph - g, d - 2 * t, sx * (w / 2 - bt / 2), y, 0, board());
  }
  // lid: boards running side to side, flush with the rails
  const lw = (d - 2 * t) / rows;
  for (let r = 0; r < rows; r++) b.box(w - 2 * t, bt, lw - g, 0, h - bt / 2, -d / 2 + t + lw * (r + 0.5), board());
  // corner posts and top/bottom rails
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) b.box(t, h, t, (sx * (w - t)) / 2, h / 2, (sz * (d - t)) / 2, batten);
  for (const sy of [t / 2, h - t / 2]) {
    for (const sz of [-1, 1]) b.box(w, t, t, 0, sy, (sz * (d - t)) / 2, batten);
    for (const sx of [-1, 1]) b.box(t, t, d, (sx * (w - t)) / 2, sy, 0, batten);
  }
  // stencilled lot number, front upper left, faded black paint (rows merged into runs)
  const paint = shade(hex, 0.3, -0.02);
  const num = String(10 + (Math.floor(w * 37 + h * 13) % 89));
  const c = h * 0.034;
  const fz = d / 2 + 0.002;
  let x0 = -w / 2 + t + c * 2;
  const y0 = h - t - ph * 0.35;
  for (const ch of num) {
    const rowsBits = STENCIL[ch] ?? STENCIL['0'];
    for (let ry = 0; ry < 5; ry++) {
      let rx = 0;
      while (rx < 3) {
        if (!((rowsBits[ry] >> (2 - rx)) & 1)) {
          rx++;
          continue;
        }
        let run = 1;
        while (rx + run < 3 && (rowsBits[ry] >> (2 - rx - run)) & 1) run++;
        // stencil bridges: the painted run stops short of its neighbour by a hair
        b.box(c * run - c * 0.18, c * 0.82, 0.002, x0 + c * (rx + run / 2), y0 - c * ry, fz, paint);
        rx += run;
      }
    }
    x0 += c * 4;
  }
  // a painted bar under the number
  b.box(c * 7.6, c * 0.6, 0.002, -w / 2 + t + c * 2 + c * 3.6, y0 - c * 6.3, fz, paint);
}

/**
 * Thin box: a framed photograph propped on a stand. Frame, pale mat, and the print
 * itself on its own small texture (24 x 32 texels, see printTexture): two people
 * shoulder to shoulder, one taller, pale faces under dark hair. Faces +z.
 */
function buildFramedPanel(b: Builder, w: number, h: number, d: number, hex: string, root: THREE.Group): void {
  // a cheap gilt frame: it catches candlelight as a warm rim round the print
  const frame = shade(hex, 0.85, 0.1);
  const mat = new THREE.Color('#4a3e30'); // a dark card mount, so the snapshot's white border reads
  const fz = d / 2;
  b.box(w, h, d, 0, h / 2, 0, frame);
  b.box(w * 0.8, h * 0.82, 0.004, 0, h / 2, fz + 0.002, mat);
  // stand
  b.box(w * 0.25, h * 0.75, 0.01, 0, h * 0.37, -d / 2 - h * 0.12, frame, -0.35);
  // the snapshot, slipped a little crooked in its mount
  const print = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.66, h * 0.64), createPS1Material({ map: printTexture() }));
  print.position.set(0, h * 0.52, fz + 0.0045);
  print.rotation.z = 0.05;
  print.name = 'print';
  root.add(print);
}

let printTex: THREE.DataTexture | null = null;

/**
 * The photograph: a faded snapshot, a white border round it gone the colour of weak
 * tea. Two friends, waist up, shoulder to shoulder, small in the frame against a pale
 * wall with a darker doorway behind: no faces drawn, just two pale ovals under dark
 * hair, the way a cheap camera and twenty years of sun leave them. Left, taller, a
 * dark coat; right, hair past the jaw, a muted blue coat, her head tipped toward him.
 * Everything washed toward yellow, the blacks lifted, a warm light leak in one corner,
 * a crease across one corner. Stands in for Leah and Peter.
 */
function printTexture(): THREE.DataTexture {
  if (!printTex) {
    const W = 26;
    const H = 32;
    const B = 2; // white border
    const BB = 5; // the border is wider at the bottom, like a print from a booth
    const d = new Uint8Array(W * H * 4);
    let seed = 0x51ed27;
    const r = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 1000) / 1000;
    };
    for (let row = 0; row < H; row++)
      for (let x = 0; x < W; x++) {
        const y = H - 1 - row; // 0 = top of the print
        let c: [number, number, number];
        const border = x < B || x >= W - B || y < B || y >= H - BB;
        if (border) {
          // photo paper: off-white, yellowed, grubbier toward the edges
          const edge = Math.min(x, W - 1 - x, y, H - 1 - y) === 0 ? 0.88 : 1;
          c = [0.86 * edge, 0.82 * edge, 0.7 * edge];
        } else {
          const ix = x - B; // 0..21
          const iy = y - B; // 0..24
          // a pale wall, a darker doorway behind them on the right, a floor line
          c = [0.6 - iy * 0.004, 0.57 - iy * 0.004, 0.48 - iy * 0.004];
          if (ix >= 14 && ix <= 19 && iy >= 3) c = [0.4, 0.37, 0.32];
          const inHead = (cx: number, cy: number, rx: number, ry: number) => ((ix - cx) / rx) ** 2 + ((iy - cy) / ry) ** 2 < 1;
          // left (Peter): taller, short dark hair, dark coat
          const aBody = iy >= 13 && Math.abs(ix - 7) < 2.6 + (iy - 13) * 0.45;
          const aHead = inHead(7, 10, 1.9, 2.4);
          const aHair = inHead(7, 9, 2.1, 1.9) && iy < 9.2;
          // right (Leah): shorter, hair past the jaw, muted blue coat, head tipped in
          const bBody = iy >= 15 && Math.abs(ix - 14) < 2.4 + (iy - 15) * 0.45;
          const bHead = inHead(13.6, 12.2, 1.8, 2.2);
          const bHair = inHead(13.8, 11.6, 2.3, 2.6) && !(Math.abs(ix - 13.4) < 1.5 && iy > 11);
          if (bHair) c = [0.2, 0.16, 0.13];
          if (bBody) c = [0.3, 0.34, 0.42];
          if (bHead) c = [0.84, 0.72, 0.6];
          if (aBody) c = [0.24, 0.21, 0.18];
          if (aHair) c = [0.18, 0.14, 0.11];
          if (aHead && !aHair) c = [0.82, 0.7, 0.58];
          // faded: blacks lifted, everything washed toward yellow
          const l = (c[0] + c[1] + c[2]) / 3;
          c = [0.18 + 0.72 * (c[0] * 0.7 + l * 0.3) * 1.05, 0.16 + 0.72 * (c[1] * 0.7 + l * 0.3), 0.1 + 0.72 * (c[2] * 0.7 + l * 0.3) * 0.82];
          // a warm light leak in the top right corner
          const leak = Math.max(0, 1 - Math.hypot(ix - 22, iy) / 9);
          c = [c[0] + leak * 0.25, c[1] + leak * 0.12, c[2] + leak * 0.02];
        }
        // a crease across the bottom left corner, a lighter line through everything
        if (Math.abs(x - (y - 20)) < 0.5) c = [c[0] * 1.15, c[1] * 1.15, c[2] * 1.12];
        const n = 0.94 + r() * 0.1;
        const i = (row * W + x) * 4;
        d[i] = Math.round(255 * Math.min(1, c[0] * n));
        d[i + 1] = Math.round(255 * Math.min(1, c[1] * n));
        d[i + 2] = Math.round(255 * Math.min(1, c[2] * n));
        d[i + 3] = 255;
      }
    printTex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
    printTex.magFilter = THREE.NearestFilter;
    printTex.minFilter = THREE.NearestFilter;
    printTex.generateMipmaps = false;
    printTex.colorSpace = THREE.SRGBColorSpace;
    printTex.userData.global = true; // module-level, shared: never released with a model
    printTex.needsUpdate = true;
  }
  return printTex;
}

/** Bright magenta box: an asset id that is missing from assets.json. */
export function makeMissingModel(): THREE.Object3D {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), createPS1Material({ color: '#ff00ff', emissive: '#550055' }));
  m.position.y = 0.2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// ---------------------------------------------------------------------------
// Authored character models (art/build_*.py -> public/assets/models/*.glb)
// ---------------------------------------------------------------------------

/**
 * A `UCX_` collision hull: data (propColliders, Unreal convex collision), never drawn.
 * (`SOCKET_` empties draw nothing and stay visible: scenes parent lights to them, P.2's set.)
 */
export function isCollisionHull(name: string): boolean {
  return name.startsWith('UCX_');
}

/**
 * An optional part of an authored character (`opt_*`: Okoye's `opt_rig`, 2.7's signal rig): hidden
 * when the GLB loads, like a hull; a scene that wants it sets the clone's mesh visible.
 */
export function isOptionalPart(name: string): boolean {
  return name.startsWith('opt_');
}

/**
 * Move a geometry's UVs (whatever their range) onto `rect` (u0, v0, u1, v1) of the static
 * texture, keeping their orientation (idempotent: a screen already on a quarter maps onto
 * the same rect again). BaseScene.liveScreen uses it on a screen's own geometry copy.
 */
export function remapUVs(geo: THREE.BufferGeometry, rect: readonly [number, number, number, number]): void {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!uv) return;
  let u0 = Infinity;
  let v0 = Infinity;
  let u1 = -Infinity;
  let v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i));
    u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i));
    v1 = Math.max(v1, uv.getY(i));
  }
  const du = u1 - u0 || 1;
  const dv = v1 - v0 || 1;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, rect[0] + ((uv.getX(i) - u0) / du) * (rect[2] - rect[0]), rect[1] + ((uv.getY(i) - v0) / dv) * (rect[3] - rect[1]));
  }
  uv.needsUpdate = true;
}

/** Mesh names in an authored model that show the shared static, and the quarter of it each reads. */
const SCREEN_MESHES: Record<string, { rect: [number, number, number, number]; gain: number; glint: boolean }> = {
  screen_front: { rect: [0, 0, 0.5, 0.5], gain: 1.0, glint: true },
  screen_back: { rect: [0.5, 0.5, 1, 1], gain: 0.85, glint: false },
};

/**
 * Hook AssetManager runs on a loaded GLB after convertObjectToPS1 (once, on the
 * cached original; clones share what it sets up):
 *  - meshes named `screen_front` / `screen_back` get the animated TV static (their
 *    0..1 UVs are moved onto their quarter of the shared texture; a `screenGain` extra
 *    on the mesh, 0..1, dims it, and a dimmed screen (< 0.75) gets no halo); the front one also
 *    gets the faint cold halo and the glass glint of the placeholder figure, parented
 *    to the bone the screen rides (spine_03) so they follow the idle.
 *  - a mesh carrying the `_ps1baked` vertex attribute (the screen's prelit glow and the
 *    rim light, baked in Blender) gets a baked PS1 material scaled per model by
 *    setFigureGlow(model, k), exactly like the placeholder figure's cloth.
 *  - `UCX_*` collision hulls (data for propColliders / Unreal's convex collision) are
 *    hidden, once, here. Every clone (getModel, addModel, placeProp) inherits it, so no
 *    scene hides them itself. Colliders do not depend on visibility (propColliders reads
 *    the hulls' geometry). `opt_*` meshes (a character's optional part, Okoye's `opt_rig`) too:
 *    a scene shows its clone's part itself.
 * Anything else stays as convertObjectToPS1 made it.
 */
export function prepareLoadedModel(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const screens: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (isCollisionHull(o.name) || isOptionalPart(o.name)) o.visible = false;
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry;
    const baked = geo.getAttribute('_ps1baked');
    if (baked) {
      geo.setAttribute('ps1Baked', baked);
      geo.deleteAttribute('_ps1baked');
      const src = mesh.material as THREE.MeshLambertMaterial;
      // `side` carried over: SK_SoulEater's peel (its head's opening layers) is double-sided
      mesh.material = figureMaterial({ map: src.map, color: src.color, vertexColors: src.vertexColors, side: src.side });
      src.dispose();
    }
    if (SCREEN_MESHES[mesh.name]) screens.push(mesh);
  });
  for (const mesh of screens) {
    const s = SCREEN_MESHES[mesh.name];
    const [u0, v0, u1, v1] = s.rect;
    const uv = mesh.geometry.getAttribute('uv');
    if (uv) {
      // glTF UVs run v down; the static texture's rows run up
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + (1 - uv.getY(i)) * (v1 - v0));
      uv.needsUpdate = true;
    }
    (mesh.material as THREE.Material).dispose();
    // `screenGain` (a Blender custom property on the screen object, glTF extras): a dimmed
    // screen (the kids' suits run theirs low indoors) shows the static at that fraction
    const dim = typeof mesh.userData.screenGain === 'number' ? Math.min(1, Math.max(0, mesh.userData.screenGain)) : 1;
    mesh.material = createStaticMaterial('#ffffff', s.gain * dim, s.rect);
    if (s.glint && dim >= 0.75) addScreenGlow(root, mesh);
  }
}

/** The suit halo's size over the glass: the bezel's outline (GLASS 0.8375 x 0.79 of the housing's front). */
export const HALO_GROW = 1.2;

/**
 * A screen's halo or glint quad. It rides the bone the screen is skinned to (so it follows
 * the idle), not the screen itself, so `visible` would not cascade from the screen: its
 * `visible` is its own flag AND its screen's. Hide the screen (a suit taken off, a part
 * hidden) and its glow goes with it, with no scene code to keep in step (Peter
 * wore the glint over his bare jacket all through 1.4). The screen is found by name
 * (`userData.glowOf`, JSON-safe, so it survives every clone) in the nearest ancestor that
 * holds it, once per instance; clones resolve their own copy. Unreal: the glow is part of
 * the screen's material (an emissive layer), so hiding the screen component hides it.
 */
export class ScreenGlow extends THREE.Mesh {
  /** The quad's own visibility (the `visible` setter writes it). */
  ownVisible = true;
  private screen: THREE.Object3D | null = null;

  /** The screen this glow belongs to, found by name above it (null until it is in a model). */
  screenOf(): THREE.Object3D | null {
    if (this.screen) return this.screen;
    const name = this.userData.glowOf as string | undefined;
    if (!name) return null;
    for (let a = this.parent; a; a = a.parent) {
      const s = a.getObjectByName(name);
      if (s) return (this.screen = s);
    }
    return null;
  }

  override copy(source: this, recursive?: boolean): this {
    super.copy(source, recursive);
    this.ownVisible = source.ownVisible;
    this.screen = null;
    return this;
  }
}
// an accessor over Object3D's `visible` field (declared here: TypeScript will not let a
// subclass turn a field into an accessor). Object3D's constructor writes it through the setter.
Object.defineProperty(ScreenGlow.prototype, 'visible', {
  configurable: true,
  get(this: ScreenGlow): boolean {
    if (!this.ownVisible) return false;
    const s = this.screenOf();
    return s ? s.visible : true;
  },
  set(this: ScreenGlow, v: boolean) {
    this.ownVisible = v;
  },
});

/** The front screen's halo and glint, on the bone the screen is skinned to (placed from the bind pose); both show only while the screen does (ScreenGlow). */
function addScreenGlow(root: THREE.Object3D, mesh: THREE.Mesh): void {
  const geo = mesh.geometry;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const size = bb.getSize(new THREE.Vector3());
  // in the bind pose the mesh's space is the model's: the screen faces +z
  const centre = bb.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
  const front = new THREE.Vector3(0, 0, bb.max.z).applyMatrix4(mesh.matrixWorld).z;
  const skinned = mesh as THREE.SkinnedMesh;
  const bone: THREE.Object3D = (skinned.isSkinnedMesh && skinned.skeleton?.bones.find((b) => b.name === 'spine_03')) || root.getObjectByName('spine_03') || root;
  bone.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(bone.matrixWorld).invert();
  const toBone = new THREE.Quaternion();
  bone.matrixWorld.decompose(new THREE.Vector3(), toBone, new THREE.Vector3());
  toBone.invert();
  const place = (obj: THREE.Object3D, x: number, y: number, z: number, rz = 0): void => {
    obj.position.set(x, y, z).applyMatrix4(inv);
    obj.quaternion.copy(toBone).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz));
    bone.add(obj);
  };
  // the halo covers the glass and its bezel only (1.22 x the glass is the housing's front):
  // grown past it, it laid a smooth pale-blue bib over the wearer's collar, neck and chin
  // (art review r3). The light on the wearer is baked/lit by the scene, never this quad.
  const halo = new ScreenGlow(new THREE.PlaneGeometry(size.x * HALO_GROW, size.y * HALO_GROW), createGlowMaterial('#bcd0d0', 0.05, true, 'halo'));
  halo.name = 'halo';
  halo.userData.glowOf = mesh.name;
  halo.renderOrder = 2;
  place(halo, centre.x, centre.y, front + 0.012);
  const glint = new ScreenGlow(new THREE.PlaneGeometry(0.035, 0.13), createGlowMaterial('#dfeee8', 0.45, false, 'streak'));
  glint.name = 'glint';
  glint.userData.glowOf = mesh.name;
  glint.renderOrder = 3;
  place(glint, centre.x - size.x * 0.3, centre.y + size.y * 0.16, front + 0.006, -0.75);
}
