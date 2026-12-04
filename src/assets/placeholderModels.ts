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
// whichever screen material renders first in a frame. No per-frame allocation.
// Chest, back and TV screens read different quarters so they never match.
// ---------------------------------------------------------------------------

const STATIC_W = 64;
const STATIC_H = 48;
const STATIC_HZ = 15;
let staticTex: THREE.DataTexture | null = null;
let staticData: Uint8Array | null = null;
let staticLast = -1;
let staticSeed = 0x2545f491;
let staticMats: THREE.MeshLambertMaterial[] = [];

function rand8(): number {
  staticSeed ^= staticSeed << 13;
  staticSeed ^= staticSeed >>> 17;
  staticSeed ^= staticSeed << 5;
  return staticSeed & 255;
}

function fillStatic(now: number): void {
  const d = staticData!;
  // a soft rolling band (vertical hold) and the odd torn line
  const band = ((now * 0.37) % 1) * STATIC_H;
  for (let y = 0; y < STATIC_H; y++) {
    const dy = Math.abs(y - band);
    const bandBoost = dy < 4 ? 40 - dy * 10 : 0;
    const rowBias = (rand8() >> 3) - 16 + bandBoost;
    const torn = rand8() < 10;
    for (let x = 0; x < STATIC_W; x++) {
      let v = rand8();
      v = (v * v) >> 8; // darker mean, bright sparks
      v = v * 0.85 + 30 + rowBias + (torn ? 70 : 0);
      v = v < 0 ? 0 : v > 255 ? 255 : v;
      const i = (y * STATIC_W + x) * 4;
      d[i] = v * 0.9;
      d[i + 1] = v * 0.96;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
  }
}

function tickStatic(): void {
  const now = performance.now() / 1000;
  if (now - staticLast < 1 / STATIC_HZ) return;
  staticLast = now;
  fillStatic(now);
  staticTex!.needsUpdate = true;
  // the whole screen breathes a little, like a cheap tube
  const k = 0.82 + (rand8() / 255) * 0.25;
  staticK = k;
  for (const m of staticMats) m.emissiveIntensity = k * (m.userData.staticGain as number);
  // glow halos swing harder than the screens, so the spill visibly crawls
  const g = 0.45 + 2.2 * (k - 0.82);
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

let glowTex: THREE.DataTexture | null = null;

/** 32x32 soft rounded-rectangle falloff, white at the centre. Nearest-filtered: banded like PS1 gouraud. */
export function glowTexture(): THREE.DataTexture {
  if (!glowTex) {
    const N = 32;
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = Math.abs((x + 0.5) / N - 0.5) * 2;
        const v = Math.abs((y + 0.5) / N - 0.5) * 2;
        // superellipse distance: squarish core, round edge
        const r = Math.pow(Math.pow(u, 3) + Math.pow(v, 3), 1 / 3);
        const f = Math.max(0, 1 - r);
        const val = Math.round(255 * f * f);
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

/**
 * Additive, unlit light spill (a halo around a screen, a pool on the floor):
 * the glow texture tinted by `color`. If `flicker`, its opacity follows the
 * shared static so it crawls in time with the screens.
 */
export function createGlowMaterial(color: THREE.ColorRepresentation, opacity: number, flicker = true): THREE.MeshLambertMaterial {
  const m = createPS1Material({ color: '#000000', emissive: color, transparent: true, opacity });
  m.emissiveMap = glowTexture();
  m.blending = THREE.AdditiveBlending;
  m.depthWrite = false;
  m.fog = true;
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

/** Emissive material showing the shared TV static. gain scales its brightness. */
export function createStaticMaterial(tint: THREE.ColorRepresentation = '#dfe6e2', gain = 1): THREE.MeshLambertMaterial {
  const m = createPS1Material({ color: '#000000', emissive: tint });
  m.emissiveMap = staticTexture();
  m.emissiveIntensity = gain;
  m.userData.staticGain = gain;
  m.onBeforeRender = tickStatic;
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

/** Plane facing +z whose UVs sample one sub-rectangle [u0,v0]-[u1,v1] of the static texture. */
function screenPlane(w: number, h: number, u0: number, v0: number, u1: number, v1: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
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
      if (Math.min(w, h, d) <= 0.05) buildFramedPanel(b, w, h, d, color);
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
      buildFramedPanel(b, w, h, d, color);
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
 * cocked on a long neck, wrapped in a dark stocking hood with no face at all.
 * Dark cloth everywhere so the chest screen is the brightest thing on it.
 * Faces +z. About 900 triangles, 4 draw calls.
 */
function buildSuitedFigure(b: Builder, root: THREE.Group, _vmat: THREE.Material, height: number, coatHex: string): void {
  const s = height / 1.85;
  // cloth gets a small woven-noise texture so it is not flat greybox
  const cloth = createPS1Material({ color: '#ffffff', vertexColors: true, map: clothTexture() });
  // near-black cloth: the coat must stay darker than the wet floor and walls
  // behind it, so the figure cuts out as a silhouette instead of dissolving
  const coat = shade(coatHex, 1.0);
  const coatDark = shade(coatHex, 0.82);
  const coatEdge = shade(coatHex, 0.55);
  const trousers = shade(coatHex, 0.9, -0.05);
  const shoe = new THREE.Color('#0b0a0a');
  const skin = new THREE.Color('#161616'); // gloved / stockinged: no pale flesh anywhere
  const plastic = new THREE.Color('#4c473d'); // nicotine-beige rig housing, grimed
  const plasticDark = new THREE.Color('#221f1c');
  const strap = new THREE.Color('#141210');
  const tape = new THREE.Color('#6a6b66');

  const B = (w: number, h: number, d: number, x: number, y: number, z: number, c: THREE.ColorRepresentation, rx = 0, ry = 0, rz = 0) =>
    b.box(w * s, h * s, d * s, x * s, y * s, z * s, c, rx, ry, rz);

  // shoes and legs (knees turned in a fraction)
  B(0.11, 0.07, 0.27, -0.09, 0.035, 0.03, shoe);
  B(0.11, 0.07, 0.27, 0.09, 0.035, 0.03, shoe);
  B(0.12, 0.9, 0.14, -0.085, 0.52, 0, trousers, 0, 0, -0.025);
  B(0.12, 0.9, 0.14, 0.085, 0.52, 0, trousers, 0, 0, 0.025);
  // long coat: chest, waist, flared skirt to the knee, a split at the back
  B(0.38, 0.42, 0.23, 0, 1.28, 0, coat);
  B(0.34, 0.26, 0.22, 0, 0.95, 0, coat);
  B(0.37, 0.38, 0.25, 0, 0.66, -0.005, coatDark);
  B(0.012, 0.3, 0.01, 0, 0.62, -0.132, coatEdge);
  // front edge of the coat and the hem: darker seams that catch no light
  B(0.015, 0.36, 0.01, 0.03, 0.66, 0.128, coatEdge);
  B(0.38, 0.03, 0.26, 0, 0.485, -0.005, coatEdge);
  // pockets
  B(0.1, 0.015, 0.01, -0.11, 0.76, 0.128, coatEdge);
  B(0.1, 0.015, 0.01, 0.11, 0.76, 0.128, coatEdge);
  // narrow, sloping shoulders
  B(0.15, 0.08, 0.22, -0.17, 1.47, 0, coat, 0, 0, 0.42);
  B(0.15, 0.08, 0.22, 0.17, 1.47, 0, coat, 0, 0, -0.42);
  // arms held a hand's width off the body, dead straight and too long
  // (fingertips below mid-thigh): daylight between arm and coat in silhouette
  for (const sx of [-1, 1]) {
    B(0.09, 0.42, 0.11, sx * 0.25, 1.23, 0, coat, 0, 0, sx * 0.07);
    B(0.08, 0.4, 0.1, sx * 0.268, 0.83, 0.01, coatDark, 0, 0, sx * 0.02);
    B(0.088, 0.04, 0.108, sx * 0.272, 0.645, 0.01, coatEdge); // cuff
    B(0.07, 0.2, 0.09, sx * 0.272, 0.53, 0.015, skin); // hand
    B(0.025, 0.09, 0.06, sx * 0.258, 0.4, 0.02, skin); // fingers past the hem
  }
  // long neck, an open collar folded flat against it (no box: it read as a pedestal)
  B(0.075, 0.16, 0.08, 0, 1.59, 0.01, skin, 0.12);
  B(0.07, 0.1, 0.015, -0.05, 1.5, 0.11, coatEdge, 0.2, 0, -0.5);
  B(0.07, 0.1, 0.015, 0.05, 1.5, 0.11, coatEdge, 0.2, 0, 0.5);

  // --- the rig: CRT box on the chest ---
  const cz = 0.115 + 0.085;
  B(0.42, 0.34, 0.17, 0, 1.17, cz, plastic);
  // bezel lip
  B(0.42, 0.04, 0.02, 0, 1.32, cz + 0.095, plasticDark);
  B(0.42, 0.05, 0.02, 0, 1.025, cz + 0.095, plasticDark);
  B(0.04, 0.34, 0.02, -0.19, 1.17, cz + 0.095, plasticDark);
  B(0.04, 0.34, 0.02, 0.19, 1.17, cz + 0.095, plasticDark);
  // knob, duct tape across a cracked corner
  B(0.03, 0.03, 0.02, 0.15, 1.025, cz + 0.11, '#3a3630');
  B(0.16, 0.035, 0.005, -0.13, 1.29, cz + 0.107, tape, 0, 0, 0.6);
  B(0.12, 0.03, 0.005, -0.15, 1.27, cz + 0.109, shade('#6a6b66', 0.8), 0, 0, -0.3);
  // the back box, plainer, with a bent stub antenna
  const bz = -0.115 - 0.065;
  B(0.38, 0.32, 0.13, 0, 1.2, bz, plastic);
  B(0.38, 0.04, 0.02, 0, 1.34, bz - 0.075, plasticDark);
  B(0.38, 0.04, 0.02, 0, 1.06, bz - 0.075, plasticDark);
  B(0.02, 0.22, 0.02, 0.13, 1.45, bz, '#2b2b2b', 0.3, 0, -0.35);
  // straps over the shoulders and around the waist, battery on the hip
  B(0.05, 0.025, 0.5, -0.11, 1.5, 0.005, strap, 0, 0, 0.3);
  B(0.05, 0.025, 0.5, 0.11, 1.5, 0.005, strap, 0, 0, -0.3);
  B(0.4, 0.045, 0.3, 0, 0.99, 0.005, strap);
  B(0.09, 0.13, 0.06, 0.2, 0.9, 0.06, '#24221f');
  B(0.012, 0.012, 0.15, 0.2, 0.99, 0.13, '#111');

  const body = b.build(cloth, 1.0 * s, 0.55);
  body.name = 'body';
  root.add(body);

  // screens (separate material: emissive static). The chest is the brightest
  // thing on the figure; a soft cold halo spills past the bezel onto the coat.
  const screen = createStaticMaterial('#e4ecea', 1.35);
  const chest = new THREE.Mesh(screenPlane(0.34 * s, 0.25 * s, 0, 0, 0.5, 0.5), screen);
  chest.position.set(0, 1.175 * s, (cz + 0.0855) * s);
  const backScreen = new THREE.Mesh(screenPlane(0.3 * s, 0.22 * s, 0.5, 0.5, 1, 1), createStaticMaterial('#dfe6e2', 1.1));
  backScreen.position.set(0, 1.2 * s, (bz - 0.0655) * s);
  backScreen.rotation.y = Math.PI;
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(0.6 * s, 0.48 * s), createGlowMaterial('#bcd0d0', 0.12));
  halo.position.set(0, 1.17 * s, (cz + 0.108) * s);
  halo.renderOrder = 2;
  halo.name = 'halo';
  root.add(chest, backScreen, halo);

  // faceless head on its own pivot (scenes may twitch it): a dark stocking hood
  // pulled tight, the face a flat blank plane. No brow, no features: in profile
  // it is just a smooth dark egg on a long neck.
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 1.66 * s, 0.025 * s);
  head.rotation.set(0.14, 0, 0.1); // chin down, cocked: listening
  const hb = new Builder();
  const skull = new THREE.IcosahedronGeometry(1, 1);
  const sp = skull.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    // flatten the face: the cloth is drawn taut across it
    const z = sp.getZ(i);
    if (z > 0.55) sp.setZ(i, 0.55 + (z - 0.55) * 0.35);
    // a slightly narrower jaw
    const y = sp.getY(i);
    if (y < -0.3) sp.setX(i, sp.getX(i) * (1 + (y + 0.3) * 0.25));
  }
  skull.computeVertexNormals();
  hb.add(skull, skin, 0, 0.12 * s, 0.0, 0, 0, 0, 0.11 * s, 0.125 * s, 0.12 * s);
  // the hood gathered at the neck, a darker knot of cloth
  hb.add(new THREE.CylinderGeometry(0.085 * s, 0.07 * s, 0.06 * s, 7), shade('#161616', 0.6), 0, 0.01 * s, -0.01 * s);
  const headMesh = hb.build(cloth, 0.25 * s, 0.7);
  head.add(headMesh);
  // the blank face: cloth stretched flat, a barely-there darker plane, caught
  // only at the chin by the chest screen's cold glow (an emissive gradient that
  // flickers with the static). Never brighter than the coat. No features.
  const face = new THREE.Mesh(new THREE.CircleGeometry(1, 10), createUnderglowMaterial('#141a1b', '#141a1b', 0.28, coat));
  face.scale.set(0.064 * s, 0.086 * s, 1);
  face.position.set(0, 0.105 * s, 0.086 * s);
  face.rotation.x = -0.12;
  face.name = 'face';
  head.add(face);
  root.add(head);
  // a worn sheen on the crown, shoulders and rig tops: Lambert only shows it where
  // a light from above or behind reaches, so backlit it reads as a rim
  rimSheen(headMesh, 2.2);
  rimSheen(body, 1.6);
}

let underTex: THREE.DataTexture | null = null;

/**
 * Lambert material with a faint emissive that is strongest at the bottom of its
 * UVs: a surface lit from below by a screen. Flickers with the shared static.
 */
function createUnderglowMaterial(
  color: THREE.ColorRepresentation,
  glow: THREE.ColorRepresentation,
  gain: number,
  ceiling?: THREE.Color,
): THREE.MeshLambertMaterial {
  if (!underTex) {
    const H = 16;
    const d = new Uint8Array(4 * H * 4);
    for (let y = 0; y < H; y++) {
      // only the bottom third (the chin) catches the screen; the rest is dead cloth
      const v = Math.round(255 * Math.pow(Math.max(0, 1 - y / (H * 0.4)), 2.2));
      for (let x = 0; x < 4; x++) {
        const i = (y * 4 + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
    }
    underTex = new THREE.DataTexture(d, 4, H, THREE.RGBAFormat);
    underTex.magFilter = THREE.NearestFilter;
    underTex.minFilter = THREE.NearestFilter;
    underTex.generateMipmaps = false;
    underTex.needsUpdate = true;
  }
  const base = new THREE.Color(color);
  const em = new THREE.Color(glow);
  if (ceiling) {
    // clamp: the peak glow (static flicker tops out ~1.07x) and the albedo may
    // never exceed the cloth around it, so the face can never read as a light
    const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const cap = Math.max(1e-4, lum(ceiling));
    const glowPeak = lum(em) * gain * 1.07;
    if (glowPeak > cap) em.multiplyScalar(cap / glowPeak);
    if (lum(base) > cap * 1.2) base.multiplyScalar((cap * 1.2) / lum(base));
  }
  const m = createPS1Material({ color: base, emissive: em });
  m.emissiveMap = underTex;
  m.emissiveIntensity = gain;
  m.userData.staticGain = gain;
  m.onBeforeRender = tickStatic;
  staticMats.push(m);
  m.addEventListener('dispose', () => {
    staticMats = staticMats.filter((x) => x !== m);
  });
  return m;
}

function rimSheen(mesh: THREE.Mesh, k: number): void {
  const nrm = mesh.geometry.getAttribute('normal');
  const col = mesh.geometry.getAttribute('color');
  for (let i = 0; i < nrm.count; i++) {
    const up = Math.max(0, nrm.getY(i)) * 0.7 + Math.max(0, -nrm.getZ(i)) * 0.5;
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
        let v = 0.78 + 0.14 * cols[x] + 0.1 * r();
        if (y % 4 === 0) v -= 0.06;
        if (r() < 0.05) v -= 0.18; // lint, stains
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
  const scr = new THREE.Mesh(screenPlane(w * 0.8, h * 0.66, 0.5, 0, 1, 0.5), createStaticMaterial('#cfe2e8', 1.35));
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

/** Slatted crate with darker edge battens and a diagonal brace on each side. */
function buildCrate(b: Builder, w: number, h: number, d: number, hex: string): void {
  const body = shade(hex, 1);
  const batten = shade(hex, 0.62, 0.02);
  const brace = shade(hex, 0.85);
  const t = Math.min(w, h, d) * 0.08;
  b.box(w - t, h - t, d - t, 0, h / 2, 0, body);
  // slat gaps: thin dark grooves
  for (let i = 1; i < 4; i++) {
    const y = (h * i) / 4;
    b.box(w - t * 0.5, 0.012, d - t * 0.5, 0, y, 0, shade(hex, 0.4));
  }
  // 12 edge battens
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) b.box(t, h, t, (sx * (w - t)) / 2, h / 2, (sz * (d - t)) / 2, batten);
  for (const sy of [t / 2, h - t / 2]) {
    for (const sz of [-1, 1]) b.box(w, t, t, 0, sy, (sz * (d - t)) / 2, batten);
    for (const sx of [-1, 1]) b.box(t, t, d, (sx * (w - t)) / 2, sy, 0, batten);
  }
  // diagonal braces
  const diagX = Math.atan2(h - 2 * t, w - 2 * t);
  const lx = Math.hypot(w - 2 * t, h - 2 * t);
  for (const sz of [-1, 1]) b.box(lx, t * 0.9, t * 0.6, 0, h / 2, (sz * d) / 2, brace, 0, 0, sz * diagX);
  const diagZ = Math.atan2(h - 2 * t, d - 2 * t);
  const lz = Math.hypot(d - 2 * t, h - 2 * t);
  for (const sx of [-1, 1]) b.box(t * 0.6, t * 0.9, lz, (sx * w) / 2, h / 2, 0, brace, sx * diagZ);
  // stencil block on the front: a faded shipping mark
  b.box(w * 0.32, h * 0.12, 0.005, -w * 0.12, h * 0.62, d / 2 + t * 0.32, shade(hex, 1.35, 0.05));
}

/**
 * Thin box: a framed photograph propped on a stand. Frame, pale mat, a faded
 * print of two figures standing close. Faces +z.
 */
function buildFramedPanel(b: Builder, w: number, h: number, d: number, hex: string): void {
  const frame = shade(hex, 0.45, 0.05);
  const mat = new THREE.Color('#b9b09a');
  const print = shade(hex, 0.95, 0.08);
  const fz = d / 2;
  b.box(w, h, d, 0, h / 2, 0, frame);
  b.box(w * 0.8, h * 0.82, 0.004, 0, h / 2, fz + 0.002, mat);
  b.box(w * 0.64, h * 0.56, 0.004, 0, h * 0.54, fz + 0.004, print);
  // two figures, one taller, a shoulder touching
  b.box(w * 0.12, h * 0.34, 0.003, -w * 0.08, h * 0.45, fz + 0.007, shade(hex, 0.4));
  b.box(w * 0.09, h * 0.09, 0.003, -w * 0.08, h * 0.66, fz + 0.007, shade(hex, 0.4));
  b.box(w * 0.1, h * 0.27, 0.003, w * 0.06, h * 0.42, fz + 0.007, shade(hex, 0.48));
  b.box(w * 0.08, h * 0.08, 0.003, w * 0.06, h * 0.59, fz + 0.007, shade(hex, 0.48));
  // a pale light leak across a corner
  b.box(w * 0.2, h * 0.2, 0.003, w * 0.2, h * 0.7, fz + 0.006, '#c9b48a');
  // stand
  b.box(w * 0.25, h * 0.75, 0.01, 0, h * 0.37, -d / 2 - h * 0.12, frame, -0.35);
}

/** Bright magenta box: an asset id that is missing from assets.json. */
export function makeMissingModel(): THREE.Object3D {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), createPS1Material({ color: '#ff00ff', emissive: '#550055' }));
  m.position.y = 0.2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}
