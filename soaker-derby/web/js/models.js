// Every solid thing, built from shapes in code: painted-tin racers, targets, guns, onlookers.
import * as T from '../vendor/three.module.min.js';
import { canvas, targetCanvas, clownCanvas, icon } from './paint.js';
import { POWERS } from './data.js';
import { pose, blank } from './motion.js';

export const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, ...o });
export const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o; };
export const tex = (c) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
const group = (...k) => { const g = new T.Group(); g.add(...k.filter(Boolean)); return g; };
const cyl = (r0, r1, h, m, n = 20) => new T.Mesh(new T.CylinderGeometry(r0, r1, h, n), m);
const ball = (r, m, x = 0, y = 0, z = 0) => mesh(new T.SphereGeometry(r, 18, 14), m, x, y, z);
const INK = '#1d0d33', GOLD = () => mat('#ffc83a', { metalness: 0.75, roughness: 0.28 });

/** A smooth closed outline (100 units = 1 m) pressed out of tin. */
function tin(pts, m, depth = 0.1, z = 0) {
  const p = pts.map(([x, y]) => new T.Vector2(x / 100, y / 100)), c = new T.CatmullRomCurve3(p.map((v) => new T.Vector3(v.x, v.y, 0)), true, 'catmullrom', 0.5).getPoints(p.length * 4);
  const s = new T.Shape(c.slice(0, -1).map((v) => new T.Vector2(v.x, v.y)));
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.014, bevelSegments: 2, curveSegments: 4 }); g.translate(0, 0, z - depth / 2);
  return new T.Mesh(g, m);
}
const eye = (x, y, z, r = 0.035, c = '#fff') => group(ball(r, mat(c, { roughness: 0.2 }), x, y, z), ball(r * 0.6, mat(INK, { roughness: 0.1 }), x + r * 0.35, y, z + r * 0.62));

const HORSE = [[-34, 30], [-31, 43], [-18, 48], [0, 44], [14, 48], [23, 63], [28, 78], [34, 86], [37, 97], [43, 87], [52, 79], [63, 68], [63, 60], [54, 57], [46, 62], [42, 54], [39, 38], [33, 25], [20, 21], [0, 23], [-18, 20], [-30, 21]];
const MANE = [[10, 47], [18, 62], [24, 78], [33, 90], [37, 86], [31, 76], [27, 62], [20, 48]], MANE2 = [[4, 50], [6, 60], [13, 60], [12, 72], [20, 73], [20, 85], [29, 85], [35, 95], [38, 84], [30, 70], [24, 54], [14, 44]];
const TAIL = [[-31, 43], [-42, 47], [-54, 40], [-62, 22], [-60, 12], [-50, 22], [-42, 32], [-32, 33]], LEG = [[-6, 3], [7, 3], [5, -12], [4, -24], [9, -30], [-4, -30], [-3, -22], [-4, -10]];
const legs = (m, hoof, xs = [-25, -17, 24, 31]) => xs.map((x, i) => { const L = group(tin(LEG, m, 0.05), mesh(new T.BoxGeometry(0.13, 0.05, 0.09), hoof, 0.025, -0.29, 0)); L.position.set(x / 100, 0.25, i % 2 ? 0.05 : -0.05); return L; });

function horse(body, mane, saddle, o = {}) {
  const tail = tin(TAIL.map(([x, y]) => [x + 31, y - 38]), mane, 0.07); tail.position.set(-0.31, 0.38, 0);
  const g = group(tin(HORSE, body, 0.13), tin(o.mane2 ? MANE2 : MANE, mane, 0.17), tail, eye(0.46, 0.76, 0.085, 0.038, o.eye));
  if (saddle) g.add(tin([[-14, 47], [8, 46], [10, 30], [-2, 25], [-15, 30]], saddle, 0.18), tin([[-11, 50], [6, 49], [5, 44], [-11, 44]], o.gold || GOLD(), 0.2), tin([[41, 84], [45, 84], [55, 58], [51, 58]], saddle, 0.16));
  const L = legs(body, o.hoof || mat(INK)); g.add(...L); g.userData.legs = L; g.userData.tail = tail; return g;
}
const RACERS = {
  horse: (c) => horse(mat('#fff4e2'), mat(c), mat(c)),
  gold: (c) => horse(mat('#ffc83a', { metalness: 0.85, roughness: 0.25 }), mat(c), mat(c), { gold: mat('#fff4e2') }),
  bones: (c) => { const b = mat('#efeaff', { emissive: '#b9a8ff', emissiveIntensity: 0.35 }), g = horse(mat('#35235c'), mat(c, { emissive: c, emissiveIntensity: 0.8 }), null, { eye: '#c8ff5a', hoof: b, mane2: 1 }); for (let i = 0; i < 5; i++) g.add(tin([[-16 + i * 9, 45], [-13 + i * 9, 45], [-10 + i * 9, 34], [-13 + i * 9, 25], [-16 + i * 9, 25], [-13 + i * 9, 34]], b, 0.17)); g.add(tin([[-30, 44], [24, 50], [32, 78], [29, 79], [20, 53], [-30, 47]], b, 0.18), tin([[33, 82], [46, 80], [60, 66], [58, 61], [46, 66], [36, 72]], b, 0.17)); return g; },
  unicorn: (c) => { const g = horse(mat('#ffffff', { roughness: 0.3 }), mat(c), mat('#ffd02e'), { mane2: 1 }), h = mesh(new T.ConeGeometry(0.035, 0.3, 10), GOLD(), 0.5, 0.95, 0); h.rotation.z = -0.5; g.add(h); return g; },
  astro: (c) => { const g = horse(mat('#f4f7ff', { roughness: 0.35 }), mat(c), mat(c)); g.add(mesh(new T.SphereGeometry(0.27, 22, 16), new T.MeshStandardMaterial({ color: '#bfeaff', transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false }), 0.46, 0.76, 0)); const t = cyl(0.08, 0.1, 0.34, mat(c, { roughness: 0.3 })); t.rotation.z = 1.57; t.position.set(-0.18, 0.58, 0); const f = mesh(new T.ConeGeometry(0.08, 0.4, 12).translate(0, 0.2, 0), new T.MeshBasicMaterial({ color: '#ffb52e' }), -0.34, 0.58, 0); f.rotation.z = 1.57; g.add(t, f); g.userData.flame = f; return g; },
  dragon: (c) => { const b = mat(c), y = mat('#ffd23e'), g = horse(b, y, null, { mane2: 1, eye: '#fff36a' }); const w = [-1, 1].map((s) => { const W = group(tin([[0, 0], [10, 36], [-2, 58], [-20, 40], [-26, 48], [-38, 26], [-46, 28], [-44, 6], [-20, 4]], mat(c, { emissive: c, emissiveIntensity: 0.25 }), 0.03)); W.position.set(-0.02, 0.44, 0.08 * s); W.userData.s = s; return W; }); g.add(...w); for (const x of [0.36, 0.42]) { const h = mesh(new T.ConeGeometry(0.025, 0.16, 8), y, x - 0.02, 0.98, 0); h.rotation.z = 0.5; g.add(h); } g.userData.wings = w; return g; },
  duck: (c) => { const g = group(tin([[-40, 26], [-50, 46], [-32, 38], [-12, 36], [4, 42], [10, 54], [9, 68], [19, 79], [32, 78], [39, 67], [36, 54], [36, 38], [28, 20], [8, 8], [-20, 8], [-35, 15]], mat(c), 0.2), tin([[36, 68], [50, 66], [56, 60], [44, 57], [35, 58]], mat('#ff9a1f'), 0.13), tin([[-28, 32], [-6, 34], [10, 28], [2, 16], [-18, 15], [-32, 24]], mat('#fff8e6'), 0.26), eye(0.27, 0.69, 0.12)); g.position.y = 0.1; return group(g); },
  seahorse: (c) => { const g = group(tin([[38, 70], [23, 73], [17, 86], [4, 90], [-8, 82], [-9, 64], [-17, 50], [-15, 32], [-5, 19], [-2, 6], [8, -2], [19, 2], [19, 12], [11, 13], [10, 7], [6, 10], [9, 22], [17, 34], [18, 48], [11, 58], [15, 63], [38, 64]], mat(c), 0.14), tin([[-10, 60], [-30, 58], [-26, 48], [-32, 42], [-24, 36], [-14, 36]], mat('#ffe08a'), 0.05), tin([[-2, 88], [-6, 102], [2, 97], [6, 106], [10, 97], [18, 99], [15, 86]], GOLD(), 0.08), eye(0.08, 0.77, 0.09, 0.045)); for (let i = 0; i < 4; i++) g.add(tin([[-10 + i, 26 + i * 8], [14, 26 + i * 8], [14, 29 + i * 8], [-10 + i, 29 + i * 8]], mat('#ffffff', { transparent: true, opacity: 0.5 }), 0.165)); return group(g); },
  saucer: (c) => { const s = new T.Mesh(new T.LatheGeometry([[0, 0], [0.2, 0.01], [0.3, 0.07], [0.52, 0.16], [0.52, 0.2], [0.26, 0.29], [0, 0.31]].map(([x, y]) => new T.Vector2(x, y)), 32), mat('#c9d2ee', { metalness: 0.7, roughness: 0.25 })); const g = group(s, ball(0.13, mat('#8df07a'), 0, 0.42, 0), eye(0.05, 0.46, 0.11, 0.04), eye(-0.06, 0.46, 0.11, 0.04), mesh(new T.SphereGeometry(0.25, 22, 12, 0, 6.3, 0, 1.6), new T.MeshStandardMaterial({ color: c, transparent: true, opacity: 0.45, roughness: 0.05, depthWrite: false }), 0, 0.28, 0)); for (let i = 0; i < 10; i++) g.add(ball(0.035, new T.MeshBasicMaterial({ color: i % 2 ? c : '#fff6c0' }), Math.cos(i * 0.628) * 0.5, 0.18, Math.sin(i * 0.628) * 0.5)); g.position.y = 0.15; g.userData.spin = 1; const o = group(g); o.userData.disc = g; return o; },
};
/** A racer about 1 m long, facing +x, feet at 0. */
export function racer(kind, color) { const r = RACERS[kind](color), g = group(r); for (const k in r.userData) g.userData[k] = r.userData[k]; g.userData.body = r; g.userData.gait = { duck: 'waddle', seahorse: 'swim', saucer: 'hover' }[kind] || 'run'; g.userData.pose = blank(); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return g; }
/** Pose a racer for its stride (motion.js). t is the clock for idle movement. */
export function trot(g, s, t, i) {
  const u = g.userData, o = pose(u.gait, s, t, i, u.pose), run = s.run;
  u.body.rotation.z = o.lean; u.body.position.y = o.y; if (u.legs) for (let k = 0; k < 4; k++) u.legs[k].rotation.z = o.legs[k]; if (u.tail) u.tail.rotation.z = o.tail;
  u.wings?.forEach((q) => { q.rotation.x = q.userData.s * (0.35 + Math.sin(t * 7 + i) * (0.3 + 0.15 * run)); });
  if (u.flame) u.flame.scale.set(0.8 + run * 0.4, 0.3 + run + Math.sin(t * 17) * 0.07 + Math.sin(t * 11.3) * 0.05, 0.8 + run * 0.4); if (u.disc) u.disc.rotation.y = t * 1.5;
}

const face = (r, map, z) => mesh(new T.CircleGeometry(r, 40), new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.18, roughness: 0.5 }), 0, 0, z);
let TT, CT, IT = {};
export const targetTex = () => (TT ??= tex(targetCanvas())), clownTex = () => (CT ??= tex(clownCanvas())), iconTex = (k) => (IT[k] ??= tex(canvas(128, 128, (g) => icon(g, k, 128))));
export function board(r, trim) { const rim = new T.Mesh(new T.TorusGeometry(r * 1.03, r * 0.09, 12, 44), mat(trim, { metalness: 0.4, roughness: 0.35 })), back = cyl(r, r, 0.08, mat('#6b2a3a'), 40); back.rotation.x = 1.57; back.position.z = -0.05; const f = face(r, targetTex(), 0.005), g = group(back, f, rim); g.userData.face = f; return g; }

const flame = (h, c) => mesh(new T.LatheGeometry([[0, 0], [0.5, 0.08], [0.62, 0.3], [0.42, 0.62], [0.12, 0.9], [0, 1]].map(([x, y]) => new T.Vector2(x * h * 0.6, y * h)), 14), new T.MeshBasicMaterial({ color: c }));
/** The board pieces, by Sim entity. Radius 1 unless noted; the view scales them to the entity. */
export const PIECE = {
  target: (e, th) => { if (!e.puffer) return board(1, th.trim); const g = group(ball(0.96, mat('#ffcf4a')), mesh(new T.CircleGeometry(0.72, 36), face(1, targetTex(), 0).material, 0, 0, 0.93)); g.userData.face = g.children[1]; const m = mat('#ff9a2e'); for (let i = 0; i < 46; i++) { const a = i * 2.399, y = 1 - (i / 45) * 2, q = Math.sqrt(1 - y * y), v = new T.Vector3(Math.cos(a) * q, y, Math.sin(a) * q); if (v.z > 0.55) continue; const s = mesh(new T.ConeGeometry(0.07, 0.32, 7), m); s.position.copy(v).multiplyScalar(1.05); s.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v); g.add(s); } for (const s of [-1, 1]) g.add(eye(s * 0.42, 0.72, 0.62, 0.17)); return g; },
  mirror: (e, th) => { const gl = mesh(new T.CircleGeometry(1, 40), new T.MeshStandardMaterial({ color: '#cfe6ff', metalness: 0.95, roughness: 0.08 }), 0, 0, 0), f = face(0.84, targetTex(), 0.02), c = face(0.84, clownTex(), 0.03), rim = new T.Mesh(new T.TorusGeometry(1.08, 0.13, 12, 40), GOLD()); const g = group(gl, f, c, rim); for (let i = 0; i < 8; i++) g.add(ball(0.09, mat(th.trim), Math.cos(i * 0.785) * 1.22, Math.sin(i * 0.785) * 1.22, 0)); Object.assign(g.userData, { face: f, clown: c }); return g; },
  duck: (e) => {
    const goose = e.kind === 'goose', c = goose ? mat('#ffffff') : e.kind === 'gold' ? mat('#ffc83a', { metalness: 0.85, roughness: 0.2 }) : mat('#ffd84a');
    const b = goose ? [[-46, 20], [-54, 38], [-34, 32], [-10, 34], [8, 36], [14, 56], [14, 82], [22, 94], [34, 92], [38, 82], [31, 74], [31, 50], [34, 32], [26, 12], [0, 2], [-26, 5]] : [[-40, 26], [-50, 46], [-32, 38], [-12, 36], [4, 42], [10, 54], [9, 68], [19, 79], [32, 78], [39, 67], [36, 54], [36, 38], [28, 20], [8, 8], [-20, 8], [-35, 15]];
    const k = goose ? [[35, 88], [56, 82], [56, 77], [35, 78]] : [[36, 68], [50, 66], [56, 60], [44, 57], [35, 58]], o = group(tin(b, c, 0.2), tin(k, mat(goose ? '#ff5a1f' : '#ff9a1f'), 0.13), tin([[-28, 30], [-6, 32], [10, 26], [2, 14], [-18, 13], [-32, 22]], mat(goose ? '#b9c6dd' : '#ffb21f'), 0.26), eye(0.27, goose ? 0.86 : 0.69, 0.12, 0.04));
    if (goose) o.add(tin([[20, 95], [34, 90], [34, 87], [20, 91]], mat(INK), 0.24)); else { const d = mesh(new T.CircleGeometry(0.13, 24), new T.MeshStandardMaterial({ map: targetTex() }), -0.1, 0.23, 0.165); o.add(d); }
    o.position.y = -0.42; const g = group(o); g.scale.setScalar(2); const w = group(g); w.userData.flip = 1; return w;
  },
  ghost: () => { const g = group(tin([[-72, -90], [-78, 0], [-60, 70], [0, 100], [60, 70], [78, 0], [72, -90], [48, -70], [24, -94], [0, -70], [-24, -94], [-48, -70]], mat('#f4f0ff', { emissive: '#a99aff', emissiveIntensity: 0.45 }), 0.2)); for (const s of [-1, 1]) g.add(ball(0.15, mat(INK), s * 0.27, 0.3, 0.1)); const m = ball(0.17, mat(INK), 0, -0.12, 0.1); m.scale.y = 1.4; g.add(m); return g; },
  fire: () => { const a = flame(2.3, '#ff4a12'), b = flame(1.6, '#ff9a1f'), c = flame(0.95, '#fff08a'); b.position.z = 0.35; c.position.z = 0.7; const g = group(a, b, c); g.children.forEach((q) => { q.position.y = -1; }); g.userData.fire = 1; return g; },
  balloon: (e) => { const c = POWERS[e.kind].color, b = ball(1, mat(c, { roughness: 0.18, emissive: c, emissiveIntensity: 0.25 })); b.scale.y = 1.14; const s = mesh(new T.PlaneGeometry(1.15, 1.15), new T.MeshBasicMaterial({ map: iconTex(e.kind), transparent: true, depthWrite: false }), 0, 0, 1.04), k = mesh(new T.ConeGeometry(0.16, 0.24, 10), mat(c), 0, -1.22, 0), l = cyl(0.02, 0.02, 1.4, mat('#fff')); l.position.y = -2; return group(b, k, l, s); },
  gull: () => { const w = [-1, 1].map((s) => { const W = mesh(new T.BoxGeometry(1.1, 0.07, 0.42), mat('#e9eef2')); W.geometry.translate(0.55, 0, 0); const h = group(W); h.rotation.y = s > 0 ? 0 : Math.PI; h.userData.s = s; return h; }), g = group(ball(0.5, mat('#fff')), ball(0.3, mat('#fff'), 0, 0.35, 0.35), mesh(new T.ConeGeometry(0.1, 0.4, 8), mat('#ff9a1f'), 0, 0.3, 0.75), ...w); g.children[2].rotation.x = 1.57; g.userData.wings = w; return g; },
  rock: (e) => { const g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new T.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.92 + 0.14 * Math.sin(v.x * 5 + e.id) * Math.cos(v.y * 4 + v.z * 3)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); const r = group(new T.Mesh(g, mat('#a08fb8', { roughness: 0.9, flatShading: true }))); r.userData.tumble = 1; return r; },
  jelly: () => { const m = new T.MeshStandardMaterial({ color: '#ff8fd0', emissive: '#ff5fb8', emissiveIntensity: 0.4, transparent: true, opacity: 0.82, roughness: 0.2 }), g = group(mesh(new T.SphereGeometry(1, 24, 12, 0, 6.3, 0, 1.7), m)); for (let i = 0; i < 7; i++) { const t = cyl(0.07, 0.02, 1.5, m, 6); t.position.set(Math.cos(i * 0.9) * 0.6, -0.8, Math.sin(i * 0.9) * 0.5); g.add(t); } g.add(eye(-0.25, 0.25, 0.92, 0.12), eye(0.3, 0.25, 0.9, 0.12)); g.userData.pulse = 1; return g; },
};

export function well() { const g = group(ball(0.34, new T.MeshBasicMaterial({ color: '#05010d' }))); const map = tex(canvas(256, 256, (c) => { for (let i = 0; i < 260; i++) { const a = i * 2.4, r = 52 + (i % 74); c.strokeStyle = ['#ff7ac0', '#ffd27a', '#8f7bff', '#fff'][i % 4]; c.globalAlpha = 0.6 * (1 - (r - 52) / 76); c.lineWidth = 3; c.beginPath(); c.arc(128, 128, r, a, a + 0.9); c.stroke(); } })); const d = mesh(new T.PlaneGeometry(1.9, 1.9), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); g.add(d, new T.Mesh(new T.TorusGeometry(0.36, 0.022, 10, 48), new T.MeshBasicMaterial({ color: '#ffe9c0' }))); g.userData.disc = d; return g; }

/** First-person guns. The muzzle sits at the origin, the barrel runs back along +z. */
export function gunModel(id, color) {
  const brass = mat('#ffc24a', { metalness: 0.8, roughness: 0.25, envMapIntensity: 2.4, emissive: '#7a4a08', emissiveIntensity: 0.35 }), dark = mat('#2b1a48', { roughness: 0.4 }), col = mat(color, { roughness: 0.3 }), g = new T.Group();
  const tube = (r0, r1, l, m, z, x = 0, y = 0) => { const c = cyl(r0, r1, l, m, 24); c.rotation.x = -Math.PI / 2; c.position.set(x, y, z + l / 2); g.add(c); return c; }, ring = (r, z, m = brass, x = 0, y = 0, t = 0.018) => { const o = new T.Mesh(new T.TorusGeometry(r, t, 10, 28), m); o.position.set(x, y, z); g.add(o); }, grip = (z, m = dark) => { const b = mesh(new T.CapsuleGeometry(0.06, 0.2, 6, 12), m, 0, -0.2, z); b.rotation.x = 0.35; g.add(b); };
  if (id === 'triple') { for (const x of [-0.1, 0, 0.1]) { tube(0.03, 0.036, 0.5, brass, 0, x); ring(0.036, 0.01, col, x); } g.add(mesh(new T.CapsuleGeometry(0.13, 0.22, 8, 18).rotateZ(1.57), col, 0, 0, 0.55)); tube(0.09, 0.11, 0.4, dark, 0.6); grip(0.75); }
  else if (id === 'pump') { tube(0.045, 0.05, 0.7, dark, 0); ring(0.055, 0.01, col); tube(0.085, 0.085, 0.24, col, 0.2); g.add(mesh(new T.CapsuleGeometry(0.13, 0.4, 8, 18).rotateX(1.57), mat('#39e08a', { transparent: true, opacity: 0.85, roughness: 0.1 }), 0, 0.2, 0.62)); tube(0.1, 0.1, 0.5, col, 0.5); grip(0.85); }
  else if (id === 'frost') { const ice = mat('#c9f6ff', { roughness: 0.08, emissive: '#5fd0ff', emissiveIntensity: 0.35 }); tube(0.05, 0.075, 0.6, ice, 0); for (let i = 0; i < 4; i++) ring(0.075 + i * 0.012, 0.08 + i * 0.12, mat('#fff')); for (let i = 0; i < 6; i++) { const s = mesh(new T.ConeGeometry(0.035, 0.2, 5), ice, Math.cos(i) * 0.1, Math.sin(i) * 0.1, 0.62); s.rotation.set(-1.2, 0, i); g.add(s); } tube(0.12, 0.1, 0.4, col, 0.58); grip(0.8); }
  else if (id === 'hose') { tube(0.075, 0.05, 0.12, brass, 0); tube(0.05, 0.1, 0.42, brass, 0.1); ring(0.1, 0.5, col, 0, 0, 0.03); tube(0.12, 0.12, 0.6, mat('#d8352a', { roughness: 0.8 }), 0.52); for (const z of [0.62, 0.78, 0.94]) ring(0.122, z, mat('#fff4e2'), 0, 0, 0.012); grip(0.46, brass); }
  else if (id === 'mortar') { const b = tube(0.17, 0.14, 0.62, col, 0); b.material.side = T.DoubleSide; ring(0.175, 0.01, brass, 0, 0, 0.03); ring(0.15, 0.5, brass, 0, 0, 0.025); g.add(ball(0.17, brass, 0, 0, 0.66)); for (const s of [-1, 1]) { const w = cyl(0.15, 0.15, 0.05, dark, 20); w.rotation.z = 1.57; w.position.set(s * 0.22, -0.1, 0.5); g.add(w); } }
  else { tube(0.034, 0.046, 0.5, brass, 0); ring(0.045, 0.01); ring(0.055, 0.46); tube(0.085, 0.1, 0.3, brass, 0.48); ring(0.1, 0.52, col); ring(0.1, 0.74, col); g.add(ball(0.1, brass, 0, 0, 0.8)); grip(0.62); g.add(mesh(new T.CapsuleGeometry(0.02, 0.1, 4, 8), brass, 0, -0.12, 0.5)); }
  return g;
}

export function hat(id, color) {
  const c = mat(color, { roughness: 0.5 }), d = mat('#231038'), g = new T.Group();
  if (id === 'party') { g.add(mesh(new T.ConeGeometry(0.17, 0.42, 20), c, 0, 0.2, 0), ball(0.06, mat('#fff4e2'), 0, 0.43, 0)); }
  if (id === 'top') { const b = cyl(0.32, 0.32, 0.03, d, 28), t = cyl(0.21, 0.18, 0.34, d, 28), r = cyl(0.187, 0.184, 0.07, c, 28); t.position.y = 0.18; r.position.y = 0.05; g.add(b, t, r); }
  if (id === 'prop') { g.add(mesh(new T.SphereGeometry(0.26, 20, 10, 0, 6.3, 0, 1.5), c, 0, -0.04, 0)); const p = group(mesh(new T.BoxGeometry(0.42, 0.015, 0.07), mat('#ffd02e'))); p.position.y = 0.28; g.add(p, mesh(new T.CylinderGeometry(0.015, 0.015, 0.1), d, 0, 0.24, 0)); g.userData.prop = p; }
  if (id === 'crown') { const m = GOLD(), b = cyl(0.21, 0.19, 0.12, m, 24); g.add(b); for (let i = 0; i < 7; i++) { const a = i * 0.8976; g.add(mesh(new T.ConeGeometry(0.055, 0.16, 6), m, Math.cos(a) * 0.19, 0.13, Math.sin(a) * 0.19), ball(0.03, c, Math.cos(a) * 0.19, 0.22, Math.sin(a) * 0.19)); } }
  return g;
}
/** Another player at the counter, seen from behind. */
export function rival(color, hatId, i) {
  const skin = mat(['#f0b98d', '#8d5a3a', '#d99a6c', '#5c3a28', '#ffd2ae'][i % 5], { roughness: 0.7 }), hair = mat(['#3a1c14', '#d8892b', '#1a1220', '#8a2f1f', '#e9d9b8'][(i * 3) % 5], { roughness: 0.9 }), c = mat(color, { roughness: 0.75 });
  const b = mesh(new T.CapsuleGeometry(0.3, 0.45, 8, 20), c, 0, -0.55, 0), h = ball(0.24, skin, 0, 0.12, 0), k = ball(0.255, hair, 0, 0.16, 0.03); k.scale.set(1, 0.95, 0.95); const H = hat(hatId, color); H.position.y = 0.33;
  const head = group(h, k, H, ball(0.06, skin, -0.24, 0.1, -0.02), ball(0.06, skin, 0.24, 0.1, -0.02)); const arm = mesh(new T.CapsuleGeometry(0.075, 0.5, 6, 12).rotateX(1.35), c, 0.26, -0.32, -0.3); const g = group(b, head, arm); g.userData = { head, prop: H.userData.prop }; return g;
}
