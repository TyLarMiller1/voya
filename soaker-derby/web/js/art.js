// Pictures and the few materials that bend them. Every booth is a flat arrangement of photographs (web/photo), so
// nothing here is lit: the light is in the pictures.
import * as T from '../vendor/three.module.min.js';
import { canvas, icon } from './paint.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rand = (a, b) => a + Math.random() * (b - a);
export const tex = (c) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
export const flat = (o) => new T.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, ...o });
export const spot = (stops) => tex(canvas(128, 128, (g) => { const G = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([a, c]) => G.addColorStop(a, c)); g.fillStyle = G; g.fillRect(0, 0, 128, 128); }));
const IT = {}; export const iconTex = (k) => (IT[k] ??= tex(canvas(128, 128, (g) => icon(g, k, 128))));

const img = {}, wait = {}, maps = {};
const get = (n) => (wait[n] ??= new Promise((ok, no) => { const i = new Image(); i.onload = () => { img[n] = i; ok(); }; i.onerror = () => { delete wait[n]; no(new Error(`photo/${n}`)); }; i.src = `photo/${n}.webp`; }));
/** Fetch pictures by name. Each is fetched once and tried again if the connection dropped it. */
export const load = (names) => Promise.all(names.map(get));
export const ready = (names) => names.every((n) => img[n]);
export const image = (n) => img[n];
export const photo = (n) => (maps[n] ??= (() => { const t = new T.Texture(img[n]); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.needsUpdate = true; return t; })());
/** Whole booths are big: keep only the one on show in the graphics memory. */
export function only(scene) { for (const n in maps) if (n.startsWith('booth-') && n !== scene) { maps[n].dispose(); delete maps[n]; } }

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** One racer in its owner's colours: silks, number cloth and (for real horses) the coat are recoloured apart, the shading kept. */
export function livery(kind, R, color, coat, n) {
  const pic = (q) => canvas(640, 416, (g) => g.drawImage(img[q], 0, 0, 640, 416)), c = pic('racer-' + kind), g = c.getContext('2d'), k = pic('racer-' + kind + '-mask').getContext('2d').getImageData(0, 0, 640, 416).data, im = g.getImageData(0, 0, 640, 416), d = im.data;
  const silk = hex(color), dark = silk.map((v) => v * 0.42 + 8), ct = coat && hex(coat[0]), ga = coat?.[1], ks = R.silk ?? 112, kc = R.cloth ?? 176;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue; const L = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, r = k[i] / 255, gr = k[i + 1] / 255, b = k[i + 2] / 255; // red silks, green cloth, blue coat
    if (b > 0.02 && ct) { const q = L / 78, s = Math.pow(q, ga), hi = Math.max(0, q - 1.55) * 95; for (let j = 0; j < 3; j++) d[i + j] += (clamp(ct[j] * s + hi, 0, 255) - d[i + j]) * b; }
    if (gr > 0.02) { const s = L / kc; for (let j = 0; j < 3; j++) d[i + j] += (clamp(dark[j] * s, 0, 255) - d[i + j]) * gr; }
    if (r > 0.02) { const q = L / ks, hi = Math.max(0, q - 1.35) * 80; for (let j = 0; j < 3; j++) d[i + j] += (clamp(silk[j] * q + hi, 0, 255) - d[i + j]) * r; }
  }
  g.putImageData(im, 0, 0);
  if (R.num) { const [x, y, s] = R.num; g.save(); g.translate(x, y); g.transform(1, 0.05, -0.1, 1, 0, 0); g.font = `900 ${s}px Georgia, "Times New Roman", serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f7f1e2'; g.shadowColor = '#0008'; g.shadowBlur = 3; g.fillText(n, 0, 2); g.restore(); }
  const t = tex(c); t.userData.own = 1; return t;
}

const TURN = 'vec2 turn(vec2 q, vec2 p, float a) { vec2 d = q - p; float c = cos(a), s = sin(a); return p + vec2(c * d.x - s * d.y, s * d.x + c * d.y); }';
/** A cast racer runs by bending its photograph: legs gather and reach, the body rocks, the post stays in its slot. */
export function racerMat(map, R) {
  const m = flat({ map, side: T.DoubleSide }), v2 = (a) => ({ value: new T.Vector2(...a) }), u = (m.userData.u = { uLeg: { value: 0 }, uRock: { value: 0 }, uHop: { value: 0 }, uTail: { value: 0 }, uNod: { value: 0 }, uOn: { value: R.legs ? 1 : 0 }, uFore: v2(R.fore || [450, 262]), uHind: v2(R.hind || [205, 258]), uTl: v2(R.tail || [168, 186]), uHd: v2(R.head || [440, 180]), uPost: v2(R.post || [365, 278]), uKnee: v2(R.knee || [258, 326]), uGap: { value: new T.Vector4(...(R.gap || [262, 312, 398, 440])) }, uRear: v2(R.rear || [232, 262]), uWag: { value: R.wag ?? 1 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform float uLeg, uRock, uHop, uTail, uNod, uOn; uniform vec2 uFore, uHind, uTl, uHd, uPost, uKnee, uRear; uniform vec4 uGap; uniform float uWag; ${TURN}`)
      .replace('#include <begin_vertex>', `vec2 q = vec2(uv.x * 640.0, (1.0 - uv.y) * 416.0), p0 = q;
      float low = smoothstep(uKnee.x, uKnee.y, p0.y) * uOn, fore = low * smoothstep(uGap.z, uGap.w, p0.x), hind = low * (1.0 - smoothstep(uGap.x, uGap.y, p0.x));
      q = turn(q, uFore, uLeg * fore); q = turn(q, uHind, -uLeg * 0.95 * hind);
      q = turn(q, uTl, uTail * uWag * (1.0 - smoothstep(uTl.x - 48.0, uTl.x + 10.0, p0.x)) * (1.0 - smoothstep(uRear.x, uRear.y, p0.y)));
      q = turn(q, uHd, uNod * smoothstep(uHd.x - 15.0, uHd.x + 80.0, p0.x) * (1.0 - smoothstep(215.0, 250.0, p0.y)));
      float post = smoothstep(uPost.y, uPost.y + 94.0, p0.y) * smoothstep(uPost.x - 65.0, uPost.x - 35.0, p0.x) * (1.0 - smoothstep(uPost.x + 35.0, uPost.x + 67.0, p0.x));
      vec2 b = turn(q, vec2(345.0, 240.0), uRock); b.y -= uHop; q = mix(b, q, post);
      vec3 transformed = position + vec3((q.x - p0.x) / 640.0, -(q.y - p0.y) / 640.0, 0.0);`);
  };
  m.customProgramCacheKey = () => 'racer'; return m;
}
/** The gun turns about its nozzle; its mount stays bolted to the counter and the arms trail off to the shoulders. */
export function gunMat(map) {
  const m = flat({ map }), u = (m.userData.u = { uTurn: { value: 0 }, uTip: { value: 0 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTurn, uTip;')
      .replace('#include <begin_vertex>', `vec2 q = vec2(uv.x * 672.0, (1.0 - uv.y) * 340.0), d = q - vec2(336.0, 48.0);
      float band = smoothstep(262.0, 280.0, q.x) * (1.0 - smoothstep(392.0, 410.0, q.x)), w = 1.0 - max(band * smoothstep(150.0, 215.0, q.y), smoothstep(170.0, 335.0, q.y) * 0.92);
      float a = uTurn * w, c = cos(a), s = sin(a); vec2 r = vec2(c * d.x - s * d.y, s * d.x + c * d.y) - d; r.y += uTip * w * smoothstep(60.0, 150.0, q.y);
      vec3 transformed = position + vec3(r.x, -r.y, 0.0) / 672.0;`);
  };
  m.customProgramCacheKey = () => 'gun'; return m;
}
/** A flame, kept moving by swaying the picture more towards its tip. */
export const clock = { value: 0 };
export function fireMat(map, seed, solid) { // solid: a picture with its own edges, for a pale wall where added light would vanish
  const m = flat({ map, blending: solid ? T.NormalBlending : T.AdditiveBlending }), u = { uT: clock, uS: { value: seed } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT, uS;')
      .replace('#include <map_fragment>', `vec2 f = vMapUv; float h = f.y * f.y; f.x += h * (0.09 * sin(f.y * 7.0 - uT * 9.0 + uS) + 0.05 * sin(f.y * 15.0 - uT * 15.0 + uS * 2.0)); f.y *= 1.0 + 0.1 * f.y * sin(uT * 11.0 + uS * 3.0);
      f = clamp(f, 0.002, 0.998); vec4 c = texture2D(map, f); diffuseColor *= c;`);
  };
  m.customProgramCacheKey = () => 'fire'; return m;
}
/** Night over the whole picture with one round hole of torchlight in it. */
export function nightMat() {
  return new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uAt: { value: new T.Vector2() }, uK: { value: 0 }, uTop: { value: 2 } },
    vertexShader: 'varying vec2 p; void main() { p = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec2 uAt; uniform float uK, uTop; varying vec2 p; void main() { float d = length(p - uAt), hole = 1.0 - smoothstep(0.42, 1.05, d); float a = mix(0.84, 0.3, smoothstep(uTop - 0.15, uTop + 0.5, p.y)); gl_FragColor = vec4(mix(vec3(0.012, 0.01, 0.03), vec3(1.0, 0.86, 0.55), hole * 0.35), uK * mix(a, 0.07, hole)); }' });
}
