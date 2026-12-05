import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ModelPlaceholder } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';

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
let staticSeed = 0x2545f491;
let staticMats: THREE.MeshLambertMaterial[] = [];
/** Reduce-flashing: the screens' brightness breathes far less. */
let staticCalm = false;

function rand8(): number {
  staticSeed ^= staticSeed << 13;
  staticSeed ^= staticSeed >>> 17;
  staticSeed ^= staticSeed << 5;
  return staticSeed & 255;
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
  figureGlow.value = (0.55 + 0.45 * (k / 0.95)) * figureNear;
  for (const m of staticMats) m.emissiveIntensity = k * (m.userData.staticGain as number);
  // glow halos swing harder than the screens, so the spill visibly crawls
  const g = 0.45 + (staticCalm ? 1.2 : 2.2) * (k - 0.82);
  for (const m of glowMats) m.opacity = (m.userData.glowBase as number) * g;
}

let staticK = 0.95;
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
    glowTex.needsUpdate = true;
  }
  return glowTex;
}

/** How a glow decal falls off across its quad. */
export type GlowFalloff = 'radial' | 'flat' | 'streak';

/**
 * Same 4x4 Bayer matrix as the post pass (postShader bayer4), on gl_FragCoord: the scene
 * renders at 320x240, so the decal's dither lands exactly on the PS1 pixel grid.
 */
const GLOW_FRAG = /* glsl */ `
#ifdef USE_EMISSIVEMAP
{
  vec2 gq = vEmissiveMapUv * 2.0 - 1.0;
  float gf;
  #if PS1_GLOW == 0
  // radial pool, its rim pushed in and out by a few lobes so it is never a perfect disc
  float ga = atan(gq.y, gq.x);
  float gr = length(gq) * (1.0 + 0.07 * sin(ga * 3.0 + 0.7) + 0.05 * sin(ga * 5.0 + 2.1));
  gf = pow(clamp(1.0 - gr, 0.0, 1.0), 1.25);
  #elif PS1_GLOW == 1
  gf = 1.0;
  #else
  // streak: bright along its length, falling off across it and toward both ends
  gf = clamp(1.0 - abs(gq.x), 0.0, 1.0) * clamp(1.4 - 1.4 * abs(gq.y), 0.0, 1.0);
  #endif
  vec2 gp = mod(floor(gl_FragCoord.xy), 4.0);
  float a = mod(gp.x, 2.0), b = mod(gp.y, 2.0);
  float c = floor(gp.x * 0.5), d = floor(gp.y * 0.5);
  float m = 4.0 * (2.0 * a * (1.0 - b) + 3.0 * (1.0 - a) * b + a * b) + (2.0 * c * (1.0 - d) + 3.0 * (1.0 - c) * d + c * d);
  // six levels, ordered-dithered between them: no contour rings, no airbrush
  gf = floor(gf * 6.0 + (m + 0.5) / 16.0) / 6.0;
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
 * falloff (radial pool, flat sliver or streak) quantised to three levels with the
 * post pass's 4x4 Bayer dither between them, tinted by `color`. If `flicker`, its
 * opacity follows the shared static so it crawls in time with the screens.
 */
export function createGlowMaterial(color: THREE.ColorRepresentation, opacity: number, flicker = true, falloff: GlowFalloff = 'radial'): THREE.MeshLambertMaterial {
  const m = createPS1Material({ color: '#000000', emissive: color, transparent: true, opacity });
  m.emissiveMap = glowTexture();
  m.blending = THREE.AdditiveBlending;
  m.depthWrite = false;
  // decals are big single quads over finely cut, vertex-snapped floors: the snap moves
  // each triangle's depth a little, so pull glows forward (slope-scaled) or a whole
  // floor cell can poke through a pool at grazing angles
  m.polygonOffset = true;
  m.polygonOffsetFactor = -4;
  m.polygonOffsetUnits = -4;
  m.fog = true;
  m.defines = { ...(m.defines ?? {}), PS1_GLOW: falloff === 'radial' ? 0 : falloff === 'flat' ? 1 : 2 };
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    base.call(m, shader, renderer);
    if (!shader.fragmentShader.includes('#include <emissivemap_fragment>')) {
      console.warn('[placeholderModels] emissivemap_fragment not found; Three.js changed?');
      return;
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', GLOW_FRAG);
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

function staticTexture(): THREE.DataTexture {
  if (!staticTex) {
    staticData = new Uint8Array(STATIC_W * STATIC_H * 4);
    fillStatic(0);
    staticTex = new THREE.DataTexture(staticData, STATIC_W, STATIC_H, THREE.RGBAFormat);
    staticTex.magFilter = THREE.NearestFilter;
    staticTex.minFilter = THREE.NearestFilter;
    staticTex.generateMipmaps = false;
    staticTex.colorSpace = THREE.SRGBColorSpace;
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

/**
 * Emissive material showing the shared TV static. gain scales its brightness; `rect`
 * (u0, v0, u1, v1) is the part of the static texture the screen shows, for the CRT pass.
 */
export function createStaticMaterial(tint: THREE.ColorRepresentation = '#ffffff', gain = 1, rect: [number, number, number, number] = [0, 0, 1, 1]): THREE.MeshLambertMaterial {
  const m = createPS1Material({ color: '#000000', emissive: tint });
  m.emissiveMap = staticTexture();
  m.emissiveIntensity = gain;
  m.userData.staticGain = gain;
  m.onBeforeRender = tickStatic;
  m.defines = { ...(m.defines ?? {}), PS1_CRT: '' };
  const crtRect = { value: new THREE.Vector4(...rect) };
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
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uCrtRect;\nuniform float uCrtTime;\nuniform float uCrtSurge;\nuniform float uCrtHum;')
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
 * The signature image: a faceless person with a boxy CRT rig strapped to the
 * chest and back, both screens hissing static. Slightly wrong: too tall, too
 * narrow in the shoulders, arms a hand too long and held off the body, head
 * cocked on a long neck, a dark stocking pulled down over it, no face at all.
 * Dark cloth everywhere so the chest screen is the brightest thing on it.
 * Faces +z. About 900 triangles, 4 draw calls.
 */
function buildSuitedFigure(b: Builder, root: THREE.Group, _vmat: THREE.Material, height: number, coatHex: string): void {
  const s = height / 1.85;
  // cloth gets a small woven-noise texture so it is not flat greybox
  // baked: the chest screen's cold under-glow and the tube's rim live in the vertices
  // (ps1Baked), scaled every static refresh so the glow crawls with the picture
  const cloth = createPS1Material({ color: '#ffffff', vertexColors: true, map: clothTexture(), baked: true, bakeGain: figureGlow });
  // near-black cloth: the coat must stay darker than the wet floor and walls
  // behind it, so the figure cuts out as a silhouette instead of dissolving
  const coat = shade(coatHex, 1.0);
  const coatDark = shade(coatHex, 0.82);
  const coatEdge = shade(coatHex, 0.55);
  const trousers = shade(coatHex, 0.9, -0.05);
  const shoe = new THREE.Color('#0b0a0a');
  const glove = new THREE.Color('#141414'); // gloved: no pale flesh anywhere
  const plastic = new THREE.Color('#37332b'); // nicotine-beige rig housing, grimed dark: the screen is the only bright thing
  const plasticDark = new THREE.Color('#191714');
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
    B(0.09, 0.36, 0.11, sx * 0.25, 1.2, 0, coat, 0, 0, sx * 0.07);
    B(0.08, 0.4, 0.1, sx * 0.268, 0.83, 0.01, coatDark, 0, 0, sx * 0.02);
    B(0.088, 0.04, 0.108, sx * 0.272, 0.645, 0.01, coatEdge); // cuff
    // gloved hand: a tapered block, a little thinner at the knuckles, and the
    // long fingers hanging together past the hem, tapering to a point
    taper(0.05, 0.04, 0.16, 0.62, sx * 0.272, 0.545, 0.015, glove);
    taper(0.034, 0.012, 0.13, 0.55, sx * 0.268, 0.4, 0.02, glove, sx * 0.04);
  }

  // --- the rig: a shallow CRT box on the chest (about 9 cm deep in profile) ---
  const cz = 0.115 + 0.045;
  B(0.42, 0.34, 0.09, 0, 1.17, cz, plastic);
  // bezel lip
  B(0.42, 0.04, 0.02, 0, 1.32, cz + 0.055, plasticDark);
  B(0.42, 0.05, 0.02, 0, 1.025, cz + 0.055, plasticDark);
  B(0.04, 0.34, 0.02, -0.19, 1.17, cz + 0.055, plasticDark);
  B(0.04, 0.34, 0.02, 0.19, 1.17, cz + 0.055, plasticDark);
  // a single knob on the bottom rail
  B(0.03, 0.03, 0.02, 0.15, 1.025, cz + 0.07, '#3a3630');
  // the back box, plainer, with a bent stub antenna
  const bz = -0.115 - 0.04;
  B(0.38, 0.32, 0.08, 0, 1.2, bz, plastic);
  B(0.38, 0.04, 0.02, 0, 1.34, bz - 0.05, plasticDark);
  B(0.38, 0.04, 0.02, 0, 1.06, bz - 0.05, plasticDark);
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
  chest.position.set(0, 1.175 * s, (cz + 0.05) * s);
  const backScreen = new THREE.Mesh(screenPlane(0.3 * s, 0.22 * s, 0.5, 0.5, 1, 1, 0.009 * s), createStaticMaterial('#ffffff', 0.85, [0.5, 0.5, 1, 1]));
  backScreen.position.set(0, 1.2 * s, (bz - 0.045) * s);
  backScreen.rotation.y = Math.PI;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.56 * s, 0.44 * s), createGlowMaterial('#bcd0d0', 0.05));
  halo.position.set(0, 1.17 * s, (cz + 0.07) * s);
  halo.renderOrder = 2;
  halo.name = 'halo';
  // the glass is domed: the tube behind Leah catches on it as one soft diagonal glint
  const glint = new THREE.Mesh(new THREE.PlaneGeometry(0.035 * s, 0.13 * s), createGlowMaterial('#dfeee8', 0.45, false, 'streak'));
  glint.position.set(-0.1 * s, 1.215 * s, (cz + 0.064) * s);
  glint.rotation.z = -0.75;
  glint.renderOrder = 3;
  root.add(chest, backScreen, halo, glint);

  // faceless head on its own pivot (scenes may twitch it): a tight dark stocking pulled
  // down over a long skull, the same cloth as the coat, no hood rim and no hole. The
  // stocking is drawn flat across the face, so all that is left of a face is a faint
  // ridge of a nose under the cloth, and the front is the darkest value on
  // the whole figure. A long neck in the same cloth. Cocked and dropped a few degrees
  // at rest: listening.
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 1.62 * s, 0.02 * s);
  head.rotation.set(0.12, 0, 0.15);
  const hb = new Builder();
  // skull: a 16 x 12 sphere pulled into a long egg, 0.162 m wide, 0.245 m tall (an
  // eighth narrower and a tenth taller than a person's: wrong without being cartoon)
  const RX = 0.081;
  const RY = 0.1225;
  const RZ = 0.094;
  const CY = 0.118;
  const skull = new THREE.SphereGeometry(1, 16, 12);
  const sp = skull.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    const ux = sp.getX(i);
    const uy = sp.getY(i);
    const uz = sp.getZ(i);
    // jaw narrower than the crown, the back of the skull fuller than the face
    const jaw = Math.max(0, -uy);
    let x = ux * RX * (1 - 0.2 * jaw * jaw);
    // the occiput swells out behind, above the nape: a skull, not an egg, from the side
    const occ = uz < 0 ? Math.max(0, 1 - Math.abs(uy - 0.15) / 0.6) : 0;
    let z = uz * RZ * (uz < 0 ? 1.04 + 0.14 * occ : 1 - 0.16 * jaw * jaw);
    const y = uy * RY;
    if (uz > 0) {
      // the stocking drawn taut and flat across the face
      const band = Math.max(0, 1 - Math.abs(uy + 0.05) / 0.75);
      z = Math.min(z, RZ * (0.8 + 0.2 * (1 - band)));
      // under it, the faint ridge of a nose (one vertex column on the centre line)
      const mid = Math.exp(-((x / 0.011) * (x / 0.011)));
      if (uy > -0.42 && uy < 0.12) z += 0.008 * mid * (1 - Math.abs(uy + 0.15) / 0.3);
    }
    if (Math.abs(x) < 1e-6) x = 0;
    sp.setXYZ(i, x * s, (y + CY) * s, z * s);
  }
  // smooth normals (computed while indexed): a stocking over a skull, not a faceted gem
  skull.computeVertexNormals();
  const skullGeo = skull.toNonIndexed();
  skull.dispose();
  // a shade darker than the coat: a big smooth surface reads lighter than folded cloth
  const stocking = shade(coatHex, 0.8);
  hb.add(skullGeo, stocking, 0, 0, 0);
  // the neck, a little forward of the skull's centre, into the collar
  hb.add(new THREE.CylinderGeometry(0.047 * s, 0.056 * s, 0.17 * s, 8), stocking, 0, -0.05 * s, -0.008 * s, 0.22);
  const headMesh = hb.build(cloth, 0.25 * s, 1);
  // the front of the stocking: darker than everything else on the figure, in one smooth
  // fall from the crown to the chin (no band, no hole: just the cloth gone darker as it
  // turns toward you), so the light from the tube behind only ever rims the very top
  {
    const nrm = headMesh.geometry.getAttribute('normal');
    const col = headMesh.geometry.getAttribute('color');
    for (let i = 0; i < nrm.count; i++) {
      const k = Math.min(1, Math.max(0, (nrm.getZ(i) + 0.15) / 0.75));
      const f = 1 - 0.42 * k * k * (3 - 2 * k);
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

/** Runtime scale of the figure's baked light (follows the static's brightness). */
const figureGlow = { value: 0 };
let figureNear = 0;

/**
 * How much of the suited figure's prelit light (screen under-glow, tube rim) shows:
 * 0 = none, 1 = all. Scenes drive it from the player's distance: from 3 m out the
 * figure stays the flat black cut-out of the signature image, and only up close does
 * the chest screen visibly light its wearer. Shared by every placeholder figure.
 */
export function setFigureGlow(k: number): void {
  figureNear = k < 0 ? 0 : k > 1 ? 1 : k;
  figureGlow.value = (0.55 + 0.45 * (staticK / 0.95)) * figureNear;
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
    if (head) glow *= p.y < 1.58 * s ? 1 : Math.min(1, Math.max(0, (-n.y - 0.1) / 0.45));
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
    clothTex.needsUpdate = true;
  }
  return clothTex;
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
  const mat = new THREE.Color('#b9b09a');
  const fz = d / 2;
  b.box(w, h, d, 0, h / 2, 0, frame);
  b.box(w * 0.8, h * 0.82, 0.004, 0, h / 2, fz + 0.002, mat);
  // stand
  b.box(w * 0.25, h * 0.75, 0.01, 0, h * 0.37, -d / 2 - h * 0.12, frame, -0.35);
  const print = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.6, h * 0.615), createPS1Material({ map: printTexture() }));
  print.position.set(0, h * 0.53, fz + 0.0045);
  print.name = 'print';
  root.add(print);
}

let printTex: THREE.DataTexture | null = null;

/**
 * The photograph: two friends, waist up, shoulder to shoulder against a pale washed-out
 * wall. Left, taller, short dark hair, a dark coat; right, longer dark hair falling past
 * the jaw, a muted blue coat. Faded toward sepia, a warm light leak in one corner.
 * Chunky, high-contrast shapes: they read at 320x240 from a metre and a half.
 */
function printTexture(): THREE.DataTexture {
  if (!printTex) {
    const W = 24;
    const H = 32;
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
        // a pale washed-out wall behind them, a little darker toward the bottom
        let c: [number, number, number] = [0.66 - y * 0.005, 0.64 - y * 0.005, 0.56 - y * 0.005];
        const inHead = (cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
        // left: taller, short dark hair, a dark coat
        const aBody = y >= 15 && Math.abs(x - 7) < 3.6 + (y - 15) * 0.35;
        const aHead = inHead(7, 10, 3.1, 3.7);
        const aHair = inHead(7, 8.4, 3.4, 2.6) && y < 8.6;
        // right: shorter, dark hair down past the jaw, a muted blue coat
        const bBody = y >= 19 && Math.abs(x - 17) < 3.4 + (y - 19) * 0.35;
        const bHead = inHead(17, 14, 2.9, 3.5);
        const bHair = (inHead(17, 13, 3.6, 3.9) && !(Math.abs(x - 17) < 2.2 && y > 12)) || (Math.abs(x - 17) > 2.2 && Math.abs(x - 17) < 3.6 && y >= 12 && y < 19);
        if (bBody) c = [0.22, 0.27, 0.38];
        if (bHair) c = [0.12, 0.09, 0.08];
        if (bHead) c = [0.95, 0.8, 0.66];
        if (aBody) c = [0.16, 0.14, 0.12];
        if (aHead) c = [0.94, 0.78, 0.64];
        if (aHair) c = [0.1, 0.08, 0.07];
        // eyes and a mouth: dark texels, enough to make them faces
        if ((y === 10 && (x === 6 || x === 8)) || (y === 14 && (x === 16 || x === 18))) c = [0.25, 0.17, 0.15];
        if ((y === 12 && x === 7) || (y === 16 && x === 17)) c = [0.5, 0.26, 0.22];
        // fade toward sepia, a warm light leak in the top right corner
        const l = (c[0] + c[1] + c[2]) / 3;
        c = [c[0] * 0.8 + l * 0.2 * 1.1, c[1] * 0.8 + l * 0.2, c[2] * 0.8 + l * 0.2 * 0.8];
        const leak = Math.max(0, 1 - Math.hypot(x - W, y) / 8);
        c = [c[0] + leak * 0.3, c[1] + leak * 0.15, c[2] + leak * 0.03];
        const n = 0.92 + r() * 0.12;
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
