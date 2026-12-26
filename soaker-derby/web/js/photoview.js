// The photographic booth. Every surface is cut from one photograph (web/photo) and laid out again in the space the
// game already uses, so the rules, the aim and the water work as in every other booth and it fits any screen.
// Distances in the photograph are "px" (it is 1344 x 756); K0 turns them into metres on the board.
import * as T from '../vendor/three.module.min.js';
import { D } from './sim.js';
import { COLORS } from './data.js';
import { canvas, nameTag } from './paint.js';
import { tex } from './models.js';
import { Stride } from './motion.js';

const K0 = 8.8 / 756, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, rand = (a, b) => a + Math.random() * (b - a), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = new T.Vector3(), V2 = new T.Vector3(), O = new T.Object3D(), COL = new T.Color(), YAX = new T.Vector3(0, 1, 0);
const COATS = [null, ['#c21d14', 1.25], ['#8f9296', 1.1], ['#2b2523', 1.5], ['#c98a45', 1.1], ['#ddd6cc', 0.75], ['#6d3517', 1.1], ['#4a2c1e', 1.35]]; // null keeps the bay of the photograph

const kit = {}; // small painted textures every race shares
const loaded = {}; let ready = null;
/** The photograph's pieces, fetched once, the first time somebody walks up to the booth. */
function art() {
  return (ready ??= Promise.all(['scene', 'sign', 'steel', 'counter', 'target', 'gun', 'horse', 'horse-mask'].map((n) => new Promise((ok, no) => { const i = new Image(); i.onload = () => { loaded[n] = i; ok(); }; i.onerror = () => no(new Error(`photo/${n}`)); i.src = `photo/${n}.webp`; }))).catch((e) => { ready = null; throw e; }));
}
const maps = {};
const photo = (n, wrap) => (maps[n] ??= (() => { const t = new T.Texture(loaded[n]); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; if (wrap) t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.needsUpdate = true; return t; })());
const flat = (o) => new T.MeshBasicMaterial({ toneMapped: false, transparent: true, depthWrite: false, ...o });
const spot = (stops) => tex(canvas(128, 128, (g) => { const G = g.createRadialGradient(64, 64, 0, 64, 64, 64); stops.forEach(([a, c]) => G.addColorStop(a, c)); g.fillStyle = G; g.fillRect(0, 0, 128, 128); }));

/** One horse in its owner's colours: silks, number cloth and coat are recoloured apart, the paint's shading kept. */
function livery(color, coat, n) {
  const c = canvas(640, 416, (g) => g.drawImage(loaded.horse, 0, 0)), g = c.getContext('2d'), k = canvas(640, 416, (q) => q.drawImage(loaded['horse-mask'], 0, 0)).getContext('2d').getImageData(0, 0, 640, 416).data, im = g.getImageData(0, 0, 640, 416), d = im.data;
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), silk = rgb(color), dark = silk.map((v) => v * 0.42 + 8), ct = coat && rgb(coat[0]), ga = coat?.[1];
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue; const L = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, r = k[i] / 255, gr = k[i + 1] / 255, b = k[i + 2] / 255; // red silks, green cloth, blue coat
    if (b > 0.02 && ct) { const q = L / 78, s = Math.pow(q, ga), hi = Math.max(0, q - 1.55) * 95; for (let j = 0; j < 3; j++) d[i + j] += (clamp(ct[j] * s + hi, 0, 255) - d[i + j]) * b; }
    if (gr > 0.02) { const s = L / 176; for (let j = 0; j < 3; j++) d[i + j] += (clamp(dark[j] * s, 0, 255) - d[i + j]) * gr; }
    if (r > 0.02) { const q = L / 112, hi = Math.max(0, q - 1.35) * 80; for (let j = 0; j < 3; j++) d[i + j] += (clamp(silk[j] * q + hi, 0, 255) - d[i + j]) * r; }
  }
  g.putImageData(im, 0, 0); g.save(); g.translate(292, 205); g.transform(1, 0.05, -0.1, 1, 0, 0); g.font = '900 47px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f7f1e2'; g.shadowColor = '#0008'; g.shadowBlur = 3; g.fillText(n, 0, 2); g.restore();
  const t = tex(c); t.userData.own = 1; t.anisotropy = 8; return t;
}

/** The cast horse gallops by bending the photograph: legs gather and reach, the body rocks, the post stays in its slot. */
function horseMat(map) {
  const m = flat({ map }), u = (m.userData.u = { uLeg: { value: 0 }, uRock: { value: 0 }, uHop: { value: 0 }, uTail: { value: 0 }, uNod: { value: 0 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform float uLeg, uRock, uHop, uTail, uNod;
      vec2 turn(vec2 q, vec2 p, float a) { vec2 d = q - p; float c = cos(a), s = sin(a); return p + vec2(c * d.x - s * d.y, s * d.x + c * d.y); }`)
      .replace('#include <begin_vertex>', `vec2 q = vec2(uv.x * 640.0, (1.0 - uv.y) * 416.0), p0 = q;
      float low = smoothstep(258.0, 326.0, p0.y), fore = low * smoothstep(398.0, 440.0, p0.x), hind = low * (1.0 - smoothstep(262.0, 312.0, p0.x));
      q = turn(q, vec2(450.0, 262.0), uLeg * fore); q = turn(q, vec2(205.0, 258.0), -uLeg * 0.95 * hind);
      q = turn(q, vec2(168.0, 186.0), uTail * (1.0 - smoothstep(120.0, 178.0, p0.x)) * (1.0 - smoothstep(232.0, 262.0, p0.y)));
      q = turn(q, vec2(440.0, 180.0), uNod * smoothstep(425.0, 520.0, p0.x) * (1.0 - smoothstep(215.0, 250.0, p0.y)));
      float post = smoothstep(278.0, 372.0, p0.y) * smoothstep(300.0, 330.0, p0.x) * (1.0 - smoothstep(400.0, 432.0, p0.x));
      vec2 b = turn(q, vec2(345.0, 240.0), uRock); b.y -= uHop; q = mix(b, q, post);
      vec3 transformed = position + vec3((q.x - p0.x) / 640.0, -(q.y - p0.y) / 640.0, 0.0);`);
  };
  m.customProgramCacheKey = () => 'derby-horse'; return m;
}
/** The gun turns about its nozzle; its mount stays bolted to the counter and the arms trail off to the shoulders. */
function gunMat(map) {
  const m = flat({ map }), u = (m.userData.u = { uTurn: { value: 0 }, uTip: { value: 0 } });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTurn, uTip;')
      .replace('#include <begin_vertex>', `vec2 q = vec2(uv.x * 672.0, (1.0 - uv.y) * 340.0), d = q - vec2(336.0, 48.0);
      float band = smoothstep(262.0, 280.0, q.x) * (1.0 - smoothstep(392.0, 410.0, q.x)), w = 1.0 - max(band * smoothstep(150.0, 215.0, q.y), smoothstep(170.0, 335.0, q.y) * 0.92);
      float a = uTurn * w, c = cos(a), s = sin(a); vec2 r = vec2(c * d.x - s * d.y, s * d.x + c * d.y) - d; r.y += uTip * w * smoothstep(60.0, 150.0, q.y);
      vec3 transformed = position + vec3(r.x, -r.y, 0.0) / 672.0;`);
  };
  m.customProgramCacheKey = () => 'derby-gun'; return m;
}

export class PhotoBooth {
  constructor(v, m, gunId) {
    this.v = v; this.m = m; this.gunId = gunId; this.on = false; this.streaks = []; this.lit = [0, 1, 0]; this.show = 0;
  }
  /** Build at once if the pictures are here; otherwise as soon as they are, and try again if the connection dropped them. */
  start() {
    const go = () => { this.build(); this.on = true; }; if (loaded.all) { this.show = 1; return go(); }
    art().then(() => { loaded.all = true; if (this.v.photo === this) go(); }).catch(() => setTimeout(() => { if (this.v.photo === this) this.start(); }, 2500));
  }

  /** Where everything goes on this shape of screen. Wide screens get the photograph as it is; narrow ones lose its middle, never its proportions. */
  layout() {
    const v = this.v, W = 2 * v.wide, top = v.yc + v.tall, bot = v.yc - v.tall, l = (this.l = { W, top, bot }); const kx = (l.kx = K0 * lerp(0.74, 1, clamp((W - 5.2) / 7, 0, 1)));
    l.L0 = Math.min((1344 - W / kx) / 2, 84); l.steel = 1.96; l.lip = -0.27; l.ty = 1.45 - 0.4;
    l.signW = Math.min(810 * K0, W * 0.97); l.signH = (l.signW * 129) / 810; const free = 130 * K0 - l.signH + (v.tall - 4.4);
    l.track0 = l.steel + 26 * K0; l.track1 = l.track0 + 111 * K0 + free * 0.5; l.board = l.track1 + 83 * K0 + free * 0.16; l.signY = l.board + l.signH / 2 - 0.02 + free * 0.04; l.eaves = l.signY + l.signH / 2 - 0.03;
    l.horse = clamp(W * 0.165, 1.12, 160 * K0); return l;
  }
  xl(px) { const l = this.l; return -l.W / 2 + (px - l.L0) * l.kx; }
  xr(px) { const l = this.l; return l.W / 2 - (1344 - l.L0 - px) * l.kx; }
  /** Row f (0 front, 1 back) of the track, progress p: the centre of the horse. */
  X(p, f, k) { const h = this.l.horse * k, a = this.xl(lerp(133, 258, f)) + h * 0.5 + 0.02, b = this.xr(lerp(1118, 1002, f)) - h * 0.44; return lerp(a, b, p); }

  build() {
    const v = this.v, s = v.s, l = this.layout(), Z = this.v.zt, add = (o, x, y, z, ro) => { o.position.set(x, y, z); o.renderOrder = ro; o.frustumCulled = false; s.add(o); return o; }, plane = (w, h, m, x, y, z, ro, a = 1, b = 1) => add(new T.Mesh(new T.PlaneGeometry(w, h, a, b), m), x, y, z, ro); this.plane = plane;
    // scenery: two halves of the photograph, melted together where a narrow screen leaves the middle out
    const cut = l.L0 >= 83.9, over = 0.5, pad = 0.6, ys = [[top(48) + pad, -pad / Math.max(0.2, l.top - l.eaves) * 48], [l.eaves, 48], [l.board, 172], [l.track1, 255], [l.track0, 366], [l.steel - 0.02, 394]]; function top() { return l.top; }
    for (const side of cut ? [0, 1] : [0]) {
      const xs = cut ? (side ? [[-over, 0], [over, 1], [l.W / 2 + pad, 1]] : [[-l.W / 2 - pad, 1], [over, 1]]) : [[-l.W / 2 - pad, 1], [l.W / 2 + pad, 1]], P = [], U = [], C = [], I = [], nx = xs.length;
      for (const [y, py] of ys) for (const [x, a] of xs) { P.push(x, y, 0); U.push((side ? 1344 - l.L0 - (l.W / 2 - x) / l.kx : l.L0 + (x + l.W / 2) / l.kx) / 1344, 1 - py / 394); C.push(1, 1, 1, a); }
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; I.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 4)); g.setIndex(I); add(new T.Mesh(g, flat({ map: photo('scene', 1), vertexColors: true })), 0, 0, Z, -30 + side);
    }
    const strip = (n, w, y0, y1, k, pw, z, ro) => { const m = plane(w, y0 - y1, flat({ map: photo(n, 1) }), 0, (y0 + y1) / 2, z, ro), q = m.geometry.attributes.uv, span = w / k / pw; for (let i = 0; i < 4; i++) q.setX(i, 0.5 + (q.getX(i) - 0.5) * span); return m; };
    strip('steel', l.W + 1.2, l.steel, l.lip, K0, 512, Z, -20); strip('counter', l.W + 1.2, l.lip, l.bot - 0.6, K0, 1344, Z, -19);
    plane(l.signW, l.signH, flat({ map: photo('sign') }), 0, l.signY, Z, -18);
    // bulbs: the sign's own, plus the strings under the awning where the screen shows them
    const glow = (kit.glow ??= spot([[0, '#fffbe8'], [0.12, '#ffe9b0cc'], [0.35, '#ffb84a44'], [1, '#ff9a2000']])), ks = l.signW / 810, B = [], at = (px, py) => B.push([(px - 405) * ks, l.signY + (64.5 - py) * ks, 30 * ks]);
    for (let i = 0; i < 32; i++) at(28 + i * 24.45, 9.6); for (const y of [33, 53, 73, 94]) at(804, y); for (let i = 31; i >= 0; i--) at(28 + i * 24.45, 115.4); for (const y of [95, 73, 53, 33]) at(6.5, y); this.nSign = B.length;
    const yOf = (py) => l.eaves + ((48 - py) / 48) * (l.top - l.eaves), yb = (py) => l.eaves - ((py - 48) / 124) * (l.eaves - l.board); for (const [px, py] of [[102.5, 17.4], [132.4, 35.2], [160, 50.4], [182.9, 64.4], [204.7, 76.7], [1240.8, 18], [1211.1, 35.4], [1185.4, 50.8], [1161.3, 64.3], [1140.3, 76.3]]) B.push([px < 600 ? this.xl(px) : this.xr(px), py < 48 ? yOf(py) : yb(py), 0.5]);
    this.bulbs = new T.InstancedMesh(new T.PlaneGeometry(1, 1), flat({ map: glow, blending: T.AdditiveBlending }), B.length); B.forEach((b, i) => { O.position.set(b[0], b[1], 0); O.quaternion.identity(); O.scale.setScalar(b[2] * (i < this.nSign ? 1.5 : 1)); O.updateMatrix(); this.bulbs.setMatrixAt(i, O.matrix); }); add(this.bulbs, 0, 0, Z, -17); this.chase = -1;
    // bullseyes and their lamps
    const lampT = (kit.lampT ??= tex(canvas(96, 96, (g) => { const G = g.createRadialGradient(40, 36, 3, 48, 48, 36); G.addColorStop(0, '#ffffff'); G.addColorStop(0.3, '#c9b48e'); G.addColorStop(1, '#4a3b2a'); g.fillStyle = '#17120f'; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill(); g.strokeStyle = '#8c8478'; g.lineWidth = 5; g.beginPath(); g.arc(48, 48, 40, 0, 7); g.stroke(); g.fillStyle = G; g.beginPath(); g.arc(48, 48, 33, 0, 7); g.fill(); })));
    kit.lampGlow ??= spot([[0, '#fff'], [0.2, '#ffe7a8ee'], [0.42, '#ffb03a77'], [1, '#ff8a0000']]); kit.pool ??= spot([[0, '#ffdf9add'], [0.55, '#ffc45a66'], [1, '#ffa02000']]); kit.shade ??= spot([[0, '#000c'], [0.6, '#0008'], [1, '#0000']]);
    this.boards = []; const n = Math.ceil((l.W / 2 + 0.6) / 1.5); for (let i = -n; i <= n; i++) {
      const x = i * 1.5, mine = Math.abs(i) < 2; plane(1.22, 1.22, flat({ map: kit.shade, opacity: 0.55 }), x + 0.03, l.ty - 0.05, Z, -12); const pool = plane(1.9, 1.7, flat({ map: kit.pool, blending: T.AdditiveBlending, opacity: 0 }), x, l.ty + 0.1, Z, -11), face = plane(1.02, 1.02, flat({ map: photo('target') }), x, l.ty, Z, -10), lamp = mine ? plane(0.23, 0.23, flat({ map: lampT }), x, l.ty + 0.68, Z, -9) : null, halo = mine ? plane(0.95, 0.95, flat({ map: kit.lampGlow, blending: T.AdditiveBlending, opacity: 0 }), x, l.ty + 0.68, Z, -8) : null;
      this.boards.push({ i, x, mine, pool, face, lamp, halo, k: 0, hit: -9 });
    }
    // the rest of the counter plays the boards on either side
    const free = this.boards.filter((b) => !b.mine).sort((a, b) => Math.abs(a.x) - Math.abs(b.x)); kit.jet ??= tex(canvas(64, 256, (g, w, h) => { const r = (a, b) => a + Math.random() * (b - a); for (let i = 0; i < 420; i++) { const x = 32 + (Math.random() + Math.random() + Math.random() - 1.5) * 17, L = r(24, 110), y0 = r(0, h), al = r(0.12, 0.5), wd = r(0.7, 2.6); for (const y of [y0, y0 - h]) { const G = g.createLinearGradient(0, y, 0, y + L); G.addColorStop(0, '#fff0'); G.addColorStop(0.5, `rgba(255,255,255,${al})`); G.addColorStop(1, '#fff0'); g.fillStyle = G; g.fillRect(x, y, wd, L); } } })); kit.jet.wrapT = T.RepeatWrapping;
    this.others = this.m.lanes.filter((q) => q.id !== this.m.me).slice(0, free.length).map((q, i) => { const b = free[i], x0 = b.x * 1.22, y0 = l.bot - 0.3, dx = b.x - x0, dy = l.ty - y0, t = kit.jet.clone(); t.userData.own = 1; const j = plane(0.2, Math.hypot(dx, dy), flat({ map: t, opacity: 0.9 }), (b.x + x0) / 2, (l.ty + y0) / 2, Z, -4); j.rotation.z = -Math.atan2(dx, dy); return { l: q, b, j, t }; });
    this.runners(l, Z, plane); this.gun(l, plane);
    const vg = plane(l.W + 1.4, 2 * v.tall + 1.4, flat({ map: (kit.vig ??= tex(canvas(256, 256, (g) => { const G = g.createRadialGradient(128, 128, 70, 128, 128, 182); G.addColorStop(0, '#0a040000'); G.addColorStop(1, '#0a0400a8'); g.fillStyle = G; g.fillRect(0, 0, 256, 256); }))) }), 0, v.yc, Z, 1); vg.renderOrder = -3;
    this.veil = plane(l.W + 2, 2 * v.tall + 2, flat({ color: '#120a08' }), 0, v.yc, Z + 0.01, 60); this.veil.material.depthTest = false;
  }

  /** Your horse always has the front plank, where you can see it; the others keep their order behind. */
  runners(l, Z, plane) {
    const m = this.m, me = m.my, order = [...m.lanes.filter((q) => q === me), ...m.lanes.filter((q) => q !== me)], N = order.length; this.run = order.map((q, i) => {
      const f = (i + 0.2) / Math.max(5, N), k = lerp(1, 0.8, f), h = l.horse * k, y = lerp(l.track0, l.track1, f), ro = 0 + (N - i) * 0.1 - 2.9, sh = plane(h * 0.92, h * 0.17, flat({ map: kit.shade, opacity: 0.62 }), 0, 0, Z, ro - 0.05), r = plane(1, 0.65, horseMat(livery(COLORS[q.c], q === me ? COATS[1] : COATS[[0, 2, 3, 4, 5, 6, 7][(i + 6) % 7]], m.lanes.indexOf(q) + 1)), 0, 0, Z, ro, 40, 26); r.scale.setScalar(h);
      const nc = nameTag(q.n, COLORS[q.c], q === me), tg = tex(nc); tg.userData.own = 1; const tw = clamp(l.horse * 0.95, 1.05, 1.35), t = plane(tw, tw * 0.175, flat({ map: tg }), 0, 0, Z, 0.2); t.geometry.translate(-tw / 2, 0, 0);
      const e = { l: q, r, t, sh, f, k, h, y, tw: (tw * nc.tagW) / 320, st: new Stride(q.p, i * 1.7), fade: 1, i, d: 0 }; e.ahead = this.X(q.p, f, k) - h * 0.47 - e.tw < -l.W / 2 + 0.04; return e;
    });
  }

  gun(l, plane) {
    const v = this.v, gd = v.dist - D, k = gd / v.dist, S = Math.min(0.74, (l.W * 0.98) / (580 * K0)), kg = K0 * S * k; this.gk = kg; // the hands stand at the muzzle, near the eye
    const g = (this.arms = plane(672 * kg, 340 * kg, gunMat(photo('gun')), 0, v.my - (170 - 48) * kg, v.gz, 12, 34, 20)); g.geometry.scale(1 / (672 * kg), 1 / (672 * kg), 1); g.scale.setScalar(672 * kg); g.visible = !!this.m.my;
    this.puff = plane(0.3 * k * 1.6, 0.3 * k * 1.6, flat({ map: (kit.puff ??= spot([[0, '#fffc'], [0.4, '#fff5'], [1, '#fff0']])), opacity: 0 }), 0, v.my, v.gz + 0.01, 11);
  }

  /** Muzzle height, as a height on the board: low enough to clear the bullseyes, high enough to show both hands. */
  static muzzle(v) { return Math.min(-0.06, v.yc - v.tall + 2.42); }

  fx(e) {
    const v = this.v, spray = (n, sp, big = 1) => { v.M(e.x, e.y, e.z ?? D, V); for (let i = 0; i < n && v.pts.length < 250; i++) { const a = rand(-0.35, Math.PI + 0.35), q = rand(0.35, 1) * sp; v.pts.push({ x: V.x, y: V.y, z: V.z + 0.05, vx: Math.cos(a) * q, vy: Math.sin(a) * q, vz: rand(0, 0.5), r: rand(0.5, 1) * 0.016 * big, t: rand(0.25, 0.6), c: '#ffffff' }); } };
    if (e.k === 'hit') { spray(e.a > 0.9 ? 5 : 3, 2.3); const b = this.boards?.find((q) => q.mine && Math.abs(q.x - e.x) < 0.7); if (b) b.hit = this.v.time; } else if (e.k === 'splat' || e.k === 'tick') spray(3, 1.8); else if (e.k === 'burst') spray(40, 3.6, 1.6); else if (e.k === 'pop') { spray(26, 3, 1.3); v.cheer(24, V.x, V.y, V.z + 0.3); }
    else if (e.k === 'attacked') v.shake = 0.6; else if (e.k === 'home') v.cheer(200);
  }

  draw(dt, inp) {
    const v = this.v, m = this.m, sim = m.sim, t = v.time, racing = m.ph === 'race', l = this.l; if (!this.on) { v.r.render(v.s, v.cam); return; }
    this.show = Math.min(1, this.show + dt * 2.2); this.veil.material.opacity = 1 - this.show; this.veil.visible = this.show < 1;
    // horses
    for (const q of this.run) {
      const c = q.l, st = q.st; st.step(dt, c.p, c.v, racing && !c.fin && !c.out, c.fin ? 0.012 : 0); const x = this.X(st.p, q.f, q.k), u = q.r.material.userData.u, w = st.w, run = st.run, go = st.go, gather = 0.5 - 0.5 * Math.cos(w); if (c.out) q.d = Math.min(1, q.d + dt * 1.5);
      u.uLeg.value = go * (0.26 + 0.4 * run) * gather; u.uHop.value = go * (3 + 13 * run) * (0.5 - 0.5 * Math.cos(w + 0.5)); u.uRock.value = go * (0.02 + 0.05 * run) * Math.sin(w - 0.4); u.uNod.value = go * (0.03 + 0.06 * run) * Math.sin(w + 0.6); u.uTail.value = 0.03 * Math.sin(t * 1.9 + q.i) + go * (0.08 + 0.1 * run) * Math.sin(w - 0.9) + 0.1 * run;
      q.r.position.set(x, q.y + (0.5 - 16 / 416) * 0.65 * q.h, v.zt); q.r.rotation.z = -q.d * 1.2; q.sh.position.set(x + 0.02, q.y + 0.01, v.zt); q.sh.scale.x = 1 - 0.12 * go * gather; const a = c.out || c.gone ? 0.45 : 1; q.r.material.opacity = a;
      const room = x - q.h * 0.47 - q.tw + l.W / 2 - 0.04, want = q.ahead ? room < 0.14 : room < 0; q.fade = clamp(q.fade + (want === q.ahead ? dt : -dt) * 6, 0, 1); if (q.fade === 0) q.ahead = want;
      q.t.position.set(q.ahead ? x + q.h * 0.5 + q.tw : x - q.h * 0.47, q.y + q.h * 0.2, v.zt); q.t.material.opacity = (a < 1 ? 0.4 : 1) * q.fade;
    }
    // which bullseye is lit
    const at = sim.v.at, nx = sim.v.next, blink = nx !== at && (v.calm ? 1 : Math.sin(sim.t * 22) > 0) ? 0.6 : 0, big = sim.big;
    for (const b of this.boards) {
      if (!b.mine) continue; const id = b.i + 1, want = id === at ? 1 : id === nx ? blink : 0; b.k += (want - b.k) * Math.min(1, dt * 16); const h = Math.max(0, 1 - (t - b.hit) * 5), full = id === at ? 1 : 0; b.lv = (b.lv ?? full) + (full - (b.lv ?? full)) * Math.min(1, dt * 10);
      b.pool.material.opacity = 0.75 * b.lv; b.halo.material.opacity = b.k; b.lamp.material.color.setScalar(0.55 + 0.75 * b.k); b.face.material.color.setScalar(0.5 + 0.55 * b.lv + 0.16 * h); b.face.scale.setScalar(lerp(1, big, b.lv) * (1 + h * 0.025 * Math.sin(t * 50)));
    }
    for (const o of this.others) { const f = racing && o.l.f && !o.l.out; o.j.visible = !!f; if (f) { o.t.offset.y = -t * 2.4 - o.b.i * 0.3; o.t.repeat.y = 1.2; if (Math.random() < dt * 26 && v.pts.length < 230) { const a = rand(0, Math.PI), q = rand(0.6, 2); v.pts.push({ x: o.b.x + rand(-0.08, 0.08), y: l.ty, z: v.zt + 0.05, vx: Math.cos(a) * q, vy: Math.sin(a) * q, vz: 0, r: rand(0.007, 0.014), t: rand(0.2, 0.45), c: '#fff' }); } } }
    // bulbs run round the sign; the strings only breathe
    const ch = Math.floor(t * (m.ph === 'done' ? 12 : 5)); if (ch !== this.chase) { this.chase = ch; for (let i = 0; i < this.bulbs.count; i++) this.bulbs.setColorAt(i, COL.setScalar(i >= this.nSign ? 0.5 : (i + ch) % 3 ? 0.85 : 0.08)); this.bulbs.instanceColor.needsUpdate = true; }
    v.pieces(sim, t, dt); this.water(sim, t, dt);
    // aim, gun, camera
    const a = v.M(sim.aimX, sim.aimY, D, V2); v.ret.position.set(a.x, a.y, a.z + 0.4); v.ret.visible = racing && !!m.my && !m.my.fin && !m.my.out; v.ret.scale.setScalar((1 + (sim.firing ? Math.sin(t * 40) * 0.03 : 0.1)) * clamp(v.tall / 4.6, 1, 1.25));
    const kick = sim.firing ? Math.sin(t * 61) * 0.006 : 0, u = this.arms.material.userData.u, want = clamp(Math.atan2(a.x, 5.2) * 0.95, -0.4, 0.4); u.uTurn.value += (want + kick - u.uTurn.value) * Math.min(1, dt * 18); u.uTip.value += ((sim.aim.y - 1.45) * 7 + (sim.pump || 0) * 14 - u.uTip.value) * Math.min(1, dt * 12); this.puff.material.opacity = sim.firing ? 0.55 + Math.sin(t * 47) * 0.12 : 0;
    v.shake = Math.max(0, v.shake - dt); const sh = v.calm ? 0 : v.shake * 0.12; v.cam.position.set(Math.sin(t * 53) * sh + (v.calm ? 0 : clamp(sim.aim.x, -2, 2) * 0.05), v.yc + Math.cos(t * 47) * sh, v.zt + v.dist); v.cam.lookAt(0, v.yc, v.zt); v.r.render(v.s, v.cam);
  }

  /** Water as the photograph has it: white, broken into threads, throwing off fine drops. */
  water(sim, t, dt) {
    const v = this.v, S = v.seg, B = v.ball, dr = sim.drops, last = this.last ??= [null, null, null]; last.fill(null); S.begin(); B.begin(); const arc = !!sim.G.arc, cz = v.zt + v.dist;
    const px = (p) => { const k = v.dist / (cz - p.z); return [p.x * k, (p.y - v.yc) * k, k]; }; // the picture plane, so threads lie along what the eye sees
    for (let i = dr.length - 1; i >= 0; i--) {
      const d = dr[i], p = v.M(d.x, d.y, d.z, V), r = d.r * (arc ? 1.5 : 0.8 + 0.5 * (d.z / D)), q = px(p), n = last[d.s], from = n && n.tr === d.tr ? n : !n && sim.firing && d.tr === sim.trig && !arc ? { q: px(V2.set(0, v.my, v.gz)), tr: d.tr } : null;
      if (from) { const dx = from.q[0] - q[0], dy = from.q[1] - q[1], len = Math.hypot(dx, dy); if (len > 0.001 && len < 2.6) { O.position.set(p.x + dx / 2 / q[2], p.y + dy / 2 / q[2], p.z); O.rotation.set(0, 0, -Math.atan2(dx, dy)); O.scale.set((r * 4.4), (len * 1.5 + r) / q[2], 1); if ((d.id ?? i) & 1) O.scale.x *= -1; S.put(O); } }
      else if (arc) { O.position.copy(p); O.rotation.set(0, 0, d.w || 0); O.scale.setScalar(r * 2.6); S.put(O); }
      O.position.set(p.x + Math.sin((d.id ?? i) * 7.3) * r * 0.9, p.y + Math.cos((d.id ?? i) * 5.1) * r * 0.9, p.z); O.rotation.set(0, 0, 0); O.scale.setScalar(r * 0.5); B.put(O); last[d.s] = { q, tr: d.tr };
    }
    O.rotation.set(0, 0, 0); S.end(); B.end();
    const g0 = 7, P = v.bits; P.begin(); let n = 0; for (const p of v.pts) { p.t -= dt; if (p.t <= 0) continue; p.vy -= g0 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const sp = Math.hypot(p.vx, p.vy); O.position.set(p.x, p.y, v.zt + 0.02); O.rotation.set(0, 0, -Math.atan2(p.vx, p.vy)); O.scale.set(p.r, p.r * (1 + sp * 2.2), p.r); P.put(O, COL.set(p.c)); v.pts[n++] = p; } v.pts.length = n; P.end(); O.rotation.set(0, 0, 0);
    v.paperStep(t, dt);
  }
  /** Water, drops and confetti for this look, in the pools the view already owns. */
  pools(Pool) {
    const streak = tex(canvas(64, 128, (g, w, h) => { const r = (a, b) => a + Math.random() * (b - a); const c = g.createLinearGradient(0, 0, w, 0); c.addColorStop(0.18, '#fff0'); c.addColorStop(0.5, '#ffffffa0'); c.addColorStop(0.82, '#fff0'); g.fillStyle = c; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${r(0.15, 0.7)})`; const x = 32 + (Math.random() + Math.random() - 1) * 22; g.fillRect(x, r(-10, h), r(0.6, 2.4), r(10, 60)); } g.globalCompositeOperation = 'destination-in'; const e = g.createLinearGradient(0, 0, 0, h); e.addColorStop(0, '#0000'); e.addColorStop(0.25, '#000'); e.addColorStop(0.75, '#000'); e.addColorStop(1, '#0000'); g.fillStyle = e; g.fillRect(0, 0, w, h); })); streak.userData.own = 1;
    const v = this.v, drop = spot([[0, '#fff'], [0.35, '#ffffffcc'], [1, '#fff0']]); drop.userData.own = 1;
    v.seg = new Pool(new T.PlaneGeometry(1, 1), flat({ map: streak, side: T.DoubleSide, color: '#f2f7fa' }), 420); v.ball = new Pool(new T.PlaneGeometry(1, 1), flat({ map: drop, opacity: 0.85 }), 420); v.bits = new Pool(new T.PlaneGeometry(2, 2), flat({ map: drop }), 260, true); v.seg.m.renderOrder = 10; v.ball.m.renderOrder = 10; v.bits.m.renderOrder = 9;
  }
}
