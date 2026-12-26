// The booth, drawn. Every surface is cut from one photograph per booth (web/photo/booth-*) and laid out in the space the
// rules use, so the aim and the water land where the rules say and the picture fits any screen.
// Distances in a photograph are "px" (they are all 1344 x 756); K0 turns them into metres on the board.
import * as T from '../vendor/three.module.min.js';
import { D } from './sim.js';
import { COLORS, GUNS } from './data.js';
import { canvas, nameTag } from './paint.js';
import { clamp, lerp, rand, tex, flat, spot, load, ready, photo, only, livery, racerMat, gunMat, nightMat, clock } from './art.js';
import { Pieces, NEEDS } from './props.js';
import { LOOK, RACER, HAT, COATS } from './looks.js';
import { Stride, pose, blank } from './motion.js';

const K0 = 8.8 / 756, V = new T.Vector3(), V2 = new T.Vector3(), O = new T.Object3D(), COL = new T.Color();
const kit = {}; // small painted textures every race shares

export class PhotoBooth {
  constructor(v, m, gunId) {
    this.v = v; this.m = m; this.gunId = gunId; this.on = false; this.streaks = []; this.show = 0; this.kit = kit;
    this.id = m.L.look; this.rule = m.L.rule; this.L = LOOK[this.id]; this.sign = 'sign-' + (m.title || m.L.week ? 'home' : this.id); // a travelling booth borrows its place and its rule
     this.R = RACER[m.L.racer]; const hats = Object.keys(HAT).map((h) => 'hat-' + h); // all of them: rivals are drawn at the start of a race, too late to fetch
    this.need = ['booth-' + this.id, this.sign, 'target-' + (this.L.target || 'fair'), 'gun-' + gunId, 'racer-' + m.L.racer, 'racer-' + m.L.racer + '-mask', 'p-balloon', ...hats, ...[...(NEEDS[this.rule] || []), ...(m.L.sock ? ['sock'] : [])].map((n) => 'p-' + n)];
  }
  /** Build at once if the pictures are here; otherwise as soon as they are, and try again if the connection dropped them. */
  start() {
    const go = () => { this.build(); this.on = true; load(GUNS.map((g) => 'gun-' + g.id)).catch(() => {}); }; if (ready(this.need)) { this.show = 1; return go(); }
    load(this.need).then(() => { if (this.v.photo === this) go(); }).catch(() => setTimeout(() => { if (this.v.photo === this) this.start(); }, 2500));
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
    const v = this.v, s = v.s, l = this.layout(), Z = this.v.zt, L = this.L, pic = 'booth-' + this.id; only(pic); const add = (o, x, y, z, ro) => { o.position.set(x, y, z); o.renderOrder = ro; o.frustumCulled = false; s.add(o); return o; }, plane = (w, h, m, x, y, z, ro, a = 1, b = 1) => add(new T.Mesh(new T.PlaneGeometry(w, h, a, b), m), x, y, z, ro); this.plane = plane;
    // scenery: two halves of the photograph, melted together where a narrow screen leaves the middle out
    const cut = l.L0 >= 83.9, over = 0.5, pad = 0.6, ys = [[top(48) + pad, -pad / Math.max(0.2, l.top - l.eaves) * 48], [l.eaves, 48], [l.board, 172], [l.track1, 255], [l.track0, 366], [l.steel - 0.02, 394]]; function top() { return l.top; }
    for (const side of cut ? [0, 1] : [0]) {
      const xs = cut ? (side ? [[-over, 0], [over, 1], [l.W / 2 + pad, 1]] : [[-l.W / 2 - pad, 1], [over, 1]]) : [[-l.W / 2 - pad, 1], [l.W / 2 + pad, 1]], P = [], U = [], C = [], I = [], nx = xs.length;
      for (const [y, py] of ys) for (const [x, a] of xs) { P.push(x, y, 0); U.push((side ? 1344 - l.L0 - (l.W / 2 - x) / l.kx : l.L0 + (x + l.W / 2) / l.kx) / 1344, 1 - py / 756); C.push(1, 1, 1, a); }
      for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; I.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setAttribute('color', new T.Float32BufferAttribute(C, 4)); g.setIndex(I); add(new T.Mesh(g, flat({ map: photo(pic), vertexColors: true })), 0, 0, Z, -30 + side);
    }
    const strip = (y0, y1, p0, p1, ro) => { const w = l.W + 1.2, m = plane(w, y0 - y1, flat({ map: photo(pic) }), 0, (y0 + y1) / 2, Z, ro), q = m.geometry.attributes.uv, span = w / K0 / 1344; for (let i = 0; i < 4; i++) q.setXY(i, 0.5 + (q.getX(i) - 0.5) * span, 1 - (i < 2 ? p0 : p1) / 756); };
    strip(l.steel, l.lip, 392.5, 583, -20); strip(l.lip, l.bot - 0.6, 583, 755, -19);
    plane(l.signW, l.signH, flat({ map: photo(this.sign) }), 0, l.signY, Z, -18);
    // bulbs: the sign's own, plus the strings under the awning where the screen shows them
    const glow = (kit.glow ??= spot([[0, '#fffbe8'], [0.12, '#ffe9b0cc'], [0.35, '#ffb84a44'], [1, '#ff9a2000']])), ks = l.signW / 810, B = [], at = (px, py) => B.push([(px - 405) * ks, l.signY + (64.5 - py) * ks, 30 * ks]);
    for (let i = 0; i < 32; i++) at(28 + i * 24.45, 9.6); for (const y of [33, 53, 73, 94]) at(804, y); for (let i = 31; i >= 0; i--) at(28 + i * 24.45, 115.4); for (const y of [95, 73, 53, 33]) at(6.5, y); this.nSign = B.length;
    if (L.strings) { const yOf = (py) => l.eaves + ((48 - py) / 48) * (l.top - l.eaves), yb = (py) => l.eaves - ((py - 48) / 124) * (l.eaves - l.board); for (const [px, py] of [[102.5, 17.4], [132.4, 35.2], [160, 50.4], [182.9, 64.4], [204.7, 76.7], [1240.8, 18], [1211.1, 35.4], [1185.4, 50.8], [1161.3, 64.3], [1140.3, 76.3]]) B.push([px < 600 ? this.xl(px) : this.xr(px), py < 48 ? yOf(py) : yb(py), 0.5]); }
    this.bulbs = new T.InstancedMesh(new T.PlaneGeometry(1, 1), flat({ map: glow, blending: T.AdditiveBlending, color: L.bulb || '#ffffff' }), B.length); B.forEach((b, i) => { O.position.set(b[0], b[1], 0); O.quaternion.identity(); O.scale.setScalar(b[2] * (i < this.nSign ? 1.5 : 1)); O.updateMatrix(); this.bulbs.setMatrixAt(i, O.matrix); }); add(this.bulbs, 0, 0, Z, -17); this.chase = -1;
    // bullseyes and their lamps
    const lampT = (kit.lampT ??= tex(canvas(96, 96, (g) => { const G = g.createRadialGradient(40, 36, 3, 48, 48, 36); G.addColorStop(0, '#ffffff'); G.addColorStop(0.3, '#c9b48e'); G.addColorStop(1, '#4a3b2a'); g.fillStyle = '#17120f'; g.beginPath(); g.arc(48, 48, 44, 0, 7); g.fill(); g.strokeStyle = '#8c8478'; g.lineWidth = 5; g.beginPath(); g.arc(48, 48, 40, 0, 7); g.stroke(); g.fillStyle = G; g.beginPath(); g.arc(48, 48, 33, 0, 7); g.fill(); })));
    kit.lampGlow ??= spot([[0, '#fff'], [0.2, '#ffe7a8ee'], [0.42, '#ffb03a77'], [1, '#ff8a0000']]); kit.fireGlow ??= spot([[0, '#ff9a3acc'], [0.4, '#ff5a1055'], [1, '#ff300000']]); kit.puff ??= spot([[0, '#fffc'], [0.4, '#fff5'], [1, '#fff0']]); kit.pool ??= spot([[0, '#ffdf9add'], [0.55, '#ffc45a66'], [1, '#ffa02000']]); kit.shade ??= spot([[0, '#000c'], [0.6, '#0008'], [1, '#0000']]);
    const lamps = (this.lamps = this.rule === 'derby'); this.face = photo('target-' + (L.target || 'fair')); this.boards = []; const up = this.rule === 'pond' ? 9 : 0, n = Math.ceil((l.W / 2 + 0.6) / 1.5); for (let i = -n; i <= n; i++) {
      const x = i * 1.5, mine = Math.abs(i) < (this.rule === 'train' ? 3 : 2); /* trains need the room */ if (mine && !lamps) continue; plane(1.22, 1.22, flat({ map: kit.shade, opacity: 0.55 }), x + 0.03, l.ty - 0.05, Z, -12 + up); const pool = plane(1.9, 1.7, flat({ map: kit.pool, blending: T.AdditiveBlending, opacity: 0 }), x, l.ty + 0.1, Z, -11 + up), face = plane(1.02, 1.02, flat({ map: this.face }), x, l.ty, Z, -10 + up), lamp = mine ? plane(0.23, 0.23, flat({ map: lampT }), x, l.ty + 0.68, Z, -9) : null, halo = mine ? plane(0.95, 0.95, flat({ map: kit.lampGlow, blending: T.AdditiveBlending, opacity: 0 }), x, l.ty + 0.68, Z, -8) : null;
      this.boards.push({ i, x, mine, pool, face, lamp, halo, k: 0, hit: -9 });
    }
    // the rest of the counter plays the boards on either side
    const free = this.boards.filter((b) => !b.mine).sort((a, b) => Math.abs(a.x) - Math.abs(b.x)); kit.jet ??= tex(canvas(64, 256, (g, w, h) => { const r = (a, b) => a + Math.random() * (b - a); for (let i = 0; i < 420; i++) { const x = 32 + (Math.random() + Math.random() + Math.random() - 1.5) * 17, L = r(24, 110), y0 = r(0, h), al = r(0.12, 0.5), wd = r(0.7, 2.6); for (const y of [y0, y0 - h]) { const G = g.createLinearGradient(0, y, 0, y + L); G.addColorStop(0, '#fff0'); G.addColorStop(0.5, `rgba(255,255,255,${al})`); G.addColorStop(1, '#fff0'); g.fillStyle = G; g.fillRect(x, y, wd, L); } } })); kit.jet.wrapT = T.RepeatWrapping;
    this.others = this.m.lanes.filter((q) => q.id !== this.m.me).slice(0, free.length).map((q, i) => { const b = free[i], x0 = b.x * 1.22, y0 = l.bot - 0.3, dx = b.x - x0, dy = l.ty - y0, t = kit.jet.clone(); t.userData.own = 1; const j = plane(0.2, Math.hypot(dx, dy), flat({ map: t, opacity: 0.9 }), (b.x + x0) / 2, (l.ty + y0) / 2, Z, this.rule === 'pond' ? 1 : -4); j.rotation.z = -Math.atan2(dx, dy); return { l: q, b, j, t }; });
    this.runners(l, Z, plane); this.gun(l, plane); this.pieces = new Pieces(this);
    if (L.glow) this.glow = plane(l.W + 1.4, 2 * v.tall + 1.4, flat({ map: (kit.rise ??= tex(canvas(16, 256, (g) => { const G = g.createLinearGradient(0, 0, 0, 256); G.addColorStop(0, '#ffffff22'); G.addColorStop(1, '#ffffff'); g.fillStyle = G; g.fillRect(0, 0, 16, 256); }))), blending: T.AdditiveBlending, color: L.glow }), 0, v.yc, Z, -2.95);
    if (L.storm) { this.bolt = 4; this.flash = plane(l.W + 1.4, l.top - l.steel + 0.6, flat({ color: '#b9cdf0', blending: T.AdditiveBlending, opacity: 0 }), 0, (l.top + 0.6 + l.steel) / 2, Z, -16.9); }
    if (this.m.sim.dark || this.rule === 'grand') { this.night = plane(l.W + 1.4, 2 * v.tall + 1.4, nightMat(), 0, v.yc, Z, 15); this.night.material.uniforms.uTop.value = l.steel; }
    this.dark = this.m.sim.dark ? 1 : 0;
    const vg = plane(l.W + 1.4, 2 * v.tall + 1.4, flat({ map: (kit.vig ??= tex(canvas(256, 256, (g) => { const G = g.createRadialGradient(128, 128, 70, 128, 128, 182); G.addColorStop(0, '#0a040000'); G.addColorStop(1, '#0a0400a8'); g.fillStyle = G; g.fillRect(0, 0, 256, 256); }))) }), 0, v.yc, Z, 1); vg.renderOrder = -3;
    this.veil = plane(l.W + 2, 2 * v.tall + 2, flat({ color: '#120a08' }), 0, v.yc, Z + 0.01, 60); this.veil.material.depthTest = false;
  }

  /** Your horse always has the front plank, where you can see it; the others keep their order behind. */
  runners(l, Z, plane) {
    const m = this.m, me = m.my, kind = m.L.racer, R = this.R, SLOT = this.L.slots, real = R.coats, order = [...m.lanes.filter((q) => q === me), ...m.lanes.filter((q) => q !== me)], N = order.length; this.run = order.map((q, i) => {
      const f = (366 - SLOT[i]) / 111, k = lerp(1, 0.8, f), h = l.horse * k, y = lerp(l.track0, l.track1, f), ro = 0 + (N - i) * 0.1 - 2.9, sh = plane(h * 0.92, h * 0.17, flat({ map: kit.shade, opacity: 0.62 }), 0, 0, Z, ro - 0.05), r = plane(1, 0.65, racerMat(livery(kind, R, COLORS[q.c], real ? (q === me ? COATS[1] : COATS[[0, 2, 3, 4, 5, 6, 7][(i + 6) % 7]]) : null, m.lanes.indexOf(q) + 1), R), 0, 0, Z, ro, 40, 26); r.scale.setScalar(h);
      const nc = nameTag(q.n, COLORS[q.c], q === me), tg = tex(nc); tg.userData.own = 1; const tw = clamp(l.horse * 0.95, 1.05, 1.35), t = plane(tw, tw * 0.175, flat({ map: tg }), 0, 0, Z, 0.2); t.geometry.translate(-tw / 2, 0, 0);
      const hs = HAT[q.h] && R.hat, hat = hs ? plane(1, 1, flat({ map: photo('hat-' + q.h) }), 0, 0, Z, ro + 0.02) : null; const e = { l: q, r, t, sh, hat, hs: HAT[q.h], f, k, h, y, tw: (tw * nc.tagW) / 320, st: new Stride(q.p, i * 1.7), ps: blank(), fade: 1, i, d: 0 }; e.ahead = this.X(q.p, f, k) - h * 0.47 - e.tw < -l.W / 2 + 0.04; return e;
    });
  }

  gun(l, plane) {
    const v = this.v, gd = v.dist - D, k = gd / v.dist, S = Math.min(0.74, (l.W * 0.98) / (580 * K0)), kg = K0 * S * k; this.gk = kg; // the hands stand at the muzzle, near the eye
    const g = (this.arms = plane(672 * kg, 340 * kg, gunMat(photo('gun-' + this.gunId)), 0, v.my - (170 - 48) * kg, v.gz, 12, 34, 20)); g.geometry.scale(1 / (672 * kg), 1 / (672 * kg), 1); g.scale.setScalar(672 * kg); g.visible = !!this.m.my;
    this.puff = plane(0.3 * k * 1.6, 0.3 * k * 1.6, flat({ map: (kit.puff ??= spot([[0, '#fffc'], [0.4, '#fff5'], [1, '#fff0']])), opacity: 0 }), 0, v.my, v.gz + 0.01, 11);
  }

  /** Muzzle height, as a height on the board: low enough to clear the bullseyes, high enough to show both hands. */
  static muzzle(v) { return Math.min(-0.06, v.yc - v.tall + 2.42); }

  fx(e) {
    if (!this.on) return; const v = this.v, spray = (n, sp, big = 1) => { v.M(e.x, e.y, e.z ?? D, V); for (let i = 0; i < n && v.pts.length < 250; i++) { const a = rand(-0.35, Math.PI + 0.35), q = rand(0.35, 1) * sp; v.pts.push({ x: V.x, y: V.y, z: V.z + 0.05, vx: Math.cos(a) * q, vy: Math.sin(a) * q, vz: rand(0, 0.5), r: rand(0.5, 1) * 0.016 * big, t: rand(0.25, 0.6), c: '#ffffff' }); } };
    const puff = (n, sp, c, sz = 1) => { v.M(e.x, e.y, e.z ?? D, V); for (let i = 0; i < n && v.pts.length < 250; i++) { const a = rand(0, 6.28), q = rand(0.3, 1) * sp; v.pts.push({ x: V.x, y: V.y, z: V.z, vx: Math.cos(a) * q, vy: Math.sin(a) * q + sp * 0.3, vz: 0, r: rand(0.5, 1) * 0.02 * sz, t: rand(0.35, 0.8), c }); } };
    if (e.k === 'hit') { spray(e.a > 0.9 ? 5 : 3, 2.3); const b = this.lamps && this.boards?.find((q) => q.mine && Math.abs(q.x - e.x) < 0.7); if (b) b.hit = this.v.time; } else if (e.k === 'splat' || e.k === 'tick') spray(3, 1.8); else if (e.k === 'burst') spray(40, 3.6, 1.6);
    else if (e.k === 'steam') puff(1, 1, '#d9d4cf', 4); else if (e.k === 'out') puff(20, 1.4, '#cfc9c4', 4); else if (e.k === 'eaten') puff(1, 0.5, '#ffd0a0'); else if (e.k === 'duck') { spray(10, 2.4, 1.3); if (e.gold) puff(18, 2.2, '#ffd23e', 1.4); } else if (e.k === 'pop') { spray(26, 3, 1.3); v.cheer(24, V.x, V.y, V.z + 0.3); }
    else if (e.k === 'can') { spray(14, 2.8, 1.3); puff(6, 1.6, '#e8e2d6', 2); } else if (e.k === 'puff') { spray(16, 2.6, 1.3); puff(10, 2, '#ffffff', 2); } else if (e.k === 'crack') { spray(26, 3, 1.5); puff(24, 2.6, '#c9efff', 2.6); } else if (e.k === 'cheer') v.cheer(60); else if (e.k === 'roar' || e.k === 'lost' || e.k === 'buzz') { v.shake = 0.4; if (e.k === 'lost') puff(22, 2.2, '#b6ff8a', 2); }
    else if (e.k === 'boo' || e.k === 'laugh' || e.k === 'goose') { puff(16, 2, '#e6defa', 1.6); v.shake = 0.35; } else if (e.k === 'attacked') v.shake = 0.6; else if (e.k === 'home') v.cheer(200);
  }

  draw(dt, inp) {
    const v = this.v, m = this.m, sim = m.sim, t = v.time, racing = m.ph === 'race', l = this.l; if (!this.on) { v.r.render(v.s, v.cam); return; }
    clock.value = t; this.show = Math.min(1, this.show + dt * 2.2); this.veil.material.opacity = 1 - this.show; this.veil.visible = this.show < 1;
    const R0 = this.R.gait === 'run'; for (const q of this.run) {
      const c = q.l, st = q.st; st.step(dt, c.p, c.v, racing && !c.fin && !c.out, c.fin ? 0.012 : 0); const x = this.X(st.p, q.f, q.k), u = q.r.material.userData.u, go = st.go, gather = R0 ? 0.5 - 0.5 * Math.cos(st.w) : 0; if (c.out) q.d = Math.min(1, q.d + dt * 1.5);
      const R = this.R, ps = pose(R.gait, st, t, q.i, q.ps); u.uLeg.value = ps.leg; u.uHop.value = ps.hop; u.uRock.value = ps.rock; u.uTail.value = ps.tail; u.uNod.value = ps.nod;
      q.r.position.set(x, q.y + (0.5 - 27 / 416) * 0.65 * q.h, v.zt); q.r.rotation.z = -q.d * 1.2; q.sh.position.set(x + 0.02, q.y, v.zt); q.sh.scale.x = 1 - 0.12 * go * gather; const a = c.out || c.gone ? 0.45 : 1; q.r.material.opacity = a;
      if (q.hat) { // the hat rides with the body: the same rock and hop as the picture under it
        const [hx, hy, ang] = R.hat, hs = q.hs, c0 = Math.cos(u.uRock.value), s0 = Math.sin(u.uRock.value), dx = hx - 345, dy = hy - 240, X = 345 + c0 * dx - s0 * dy, Y = 240 + s0 * dx + c0 * dy - u.uHop.value, z = q.h / 640, fall = q.r.rotation.z, px = (X - 320) * z, py = (208 - Y) * z, w0 = hs.w * (R.hat[3] || 1) * z;
        q.hat.position.set(q.r.position.x + px * Math.cos(fall) - py * Math.sin(fall), q.r.position.y + px * Math.sin(fall) + py * Math.cos(fall), v.zt); q.hat.rotation.z = fall - u.uRock.value + ang; q.hat.scale.set(w0, w0, 1); q.hat.material.opacity = a;
      }
      const room = x - q.h * 0.47 - q.tw + l.W / 2 - 0.04, want = q.ahead ? room < 0.14 : room < 0; q.fade = clamp(q.fade + (want === q.ahead ? dt : -dt) * 6, 0, 1); if (q.fade === 0) q.ahead = want;
      q.t.position.set(q.ahead ? x + q.h * 0.5 + q.tw : x - q.h * 0.47, q.y + q.h * 0.2, v.zt); q.t.material.opacity = (a < 1 ? 0.4 : 1) * q.fade;
    }
    if (this.lamps) { // which bullseye is lit
    const at = sim.v.at, nx = sim.v.next, blink = nx !== at && (v.calm ? 1 : Math.sin(sim.t * 22) > 0) ? 0.6 : 0, big = sim.big;
    for (const b of this.boards) {
      if (!b.mine) continue; const id = b.i + 1, want = id === at ? 1 : id === nx ? blink : 0; b.k += (want - b.k) * Math.min(1, dt * 16); const h = Math.max(0, 1 - (t - b.hit) * 5), full = id === at ? 1 : 0; b.lv = (b.lv ?? full) + (full - (b.lv ?? full)) * Math.min(1, dt * 10);
      b.pool.material.opacity = 0.75 * b.lv; b.halo.material.opacity = b.k; b.lamp.material.color.setScalar(0.55 + 0.75 * b.k); b.face.material.color.setScalar(0.5 + 0.55 * b.lv + 0.16 * h); b.face.scale.setScalar(lerp(1, big, b.lv) * (1 + h * 0.025 * Math.sin(t * 50)));
    }
    }
    for (const o of this.others) { const f = racing && o.l.f && !o.l.out; o.j.visible = !!f; if (f) { o.t.offset.y = -t * 2.4 - o.b.i * 0.3; o.t.repeat.y = 1.2; if (Math.random() < dt * 26 && v.pts.length < 230) { const a = rand(0, Math.PI), q = rand(0.6, 2); v.pts.push({ x: o.b.x + rand(-0.08, 0.08), y: l.ty, z: v.zt + 0.05, vx: Math.cos(a) * q, vy: Math.sin(a) * q, vz: 0, r: rand(0.007, 0.014), t: rand(0.2, 0.45), c: '#fff' }); } } }
    // bulbs run round the sign; the strings only breathe
    const ch = Math.floor(t * (m.ph === 'done' ? 12 : 5)); if (ch !== this.chase) { this.chase = ch; for (let i = 0; i < this.bulbs.count; i++) this.bulbs.setColorAt(i, COL.setScalar(i >= this.nSign ? 0.5 : (i + ch) % 3 ? 0.85 : 0.08)); this.bulbs.instanceColor.needsUpdate = true; }
    this.pieces.draw(sim, t, dt); this.mood(t, dt); this.water(sim, t, dt);
    // aim, gun, camera
    const a = v.M(sim.aimX, sim.aimY, D, V2); v.ret.position.set(a.x, a.y, a.z + 0.4); v.ret.visible = racing && !!m.my && !m.my.fin && !m.my.out; v.ret.children[1].material.color.set(sim.v.call?.c || '#fff'); v.ret.scale.setScalar((1 + (sim.firing ? Math.sin(t * 40) * 0.03 : 0.1)) * clamp(v.tall / 4.6, 1, 1.25));
    const kick = sim.firing ? Math.sin(t * 61) * 0.006 : 0, u = this.arms.material.userData.u, want = clamp(Math.atan2(a.x, 5.2) * 0.95, -0.4, 0.4); u.uTurn.value += (want + kick - u.uTurn.value) * Math.min(1, dt * 18); u.uTip.value += ((sim.aim.y - 1.45) * 7 + (sim.pump || 0) * 14 - u.uTip.value) * Math.min(1, dt * 12); this.puff.material.opacity = sim.firing ? 0.55 + Math.sin(t * 47) * 0.12 : 0;
    v.shake = Math.max(0, v.shake - dt); const sh = v.calm ? 0 : v.shake * 0.12; v.cam.position.set(Math.sin(t * 53) * sh + (v.calm ? 0 : clamp(sim.aim.x, -2, 2) * 0.05), v.yc + Math.cos(t * 47) * sh, v.zt + v.dist); v.cam.lookAt(0, v.yc, v.zt); if (sim.rollX && !v.calm) v.cam.rotateZ(sim.rollX * 0.05); v.r.render(v.s, v.cam);
  }

  /** Light that moves: lava, lightning, and the dark. */
  mood(t, dt) {
    const v = this.v; if (this.glow) this.glow.material.opacity = v.calm ? 0.1 : 0.1 + 0.04 * Math.sin(t * 2.1) + 0.03 * Math.sin(t * 7.7) * Math.sin(t * 3.1);
    if (this.flash) { this.bolt -= dt; if (this.bolt < 0) this.bolt = rand(6, 11); const q = this.bolt < 0.5 && !v.calm ? this.bolt / 0.5 : 0; this.flash.material.opacity = q ? 0.34 * q * (0.6 + 0.4 * Math.sin(q * 26)) : 0; }
    if (this.night) { this.dark += ((this.m.sim.dark ? 1 : 0) - this.dark) * Math.min(1, dt * 2.5); const u = this.night.material.uniforms; u.uK.value = this.dark; u.uAt.value.set(v.ret.position.x, v.ret.position.y); this.night.visible = this.dark > 0.01; }
  }

  /** Water as the photograph has it: white, broken into threads, throwing off fine drops. */
  water(sim, t, dt) {
    const v = this.v, S = v.seg, B = v.ball, dr = sim.drops, last = this.last ??= [null, null, null]; last.fill(null); const A = v.blob, H = v.lob; S.begin(); B.begin(); A.begin(); H.begin(); const arc = !!sim.G.arc, blob = sim.blobs && !arc, cz = v.zt + v.dist;
    const px = (p) => { const k = v.dist / (cz - p.z); return [p.x * k, (p.y - v.yc) * k, k]; }; // the picture plane, so threads lie along what the eye sees
    for (let i = dr.length - 1; i >= 0; i--) {
      const d = dr[i], p = v.M(d.x, d.y, d.z, V), r = d.r * (arc ? 1.5 : 0.8 + 0.5 * (d.z / D)), q = px(p), n = last[d.s], from = blob || arc ? null : n && n.tr === d.tr ? n : !n && sim.firing && d.tr === sim.trig && !arc ? { q: px(V2.set(0, v.my, v.gz)), tr: d.tr } : null;
      if (blob) { const k = 0.18 * Math.sin(d.age * 9 + d.w), w = r * (3.3 + Math.sin(d.w)); O.position.copy(p); O.rotation.set(0, 0, Math.sin(d.age * 2 + d.w) * 0.5); O.scale.set(w * (1 + k), w * (1 - k), 1); A.put(O); continue; } // out here water is glass beads
      if (arc) { O.position.copy(p); O.rotation.set(0, 0, d.age * 5 + d.w); O.scale.setScalar(r * 2.8); H.put(O); continue; }
      if (from) { const dx = from.q[0] - q[0], dy = from.q[1] - q[1], len = Math.hypot(dx, dy); if (len > 0.001 && len < 2.6) { O.position.set(p.x + dx / 2 / q[2], p.y + dy / 2 / q[2], p.z); O.rotation.set(0, 0, -Math.atan2(dx, dy)); O.scale.set((r * 4.4), (len * 1.5 + r) / q[2], 1); if ((d.id ?? i) & 1) O.scale.x *= -1; S.put(O); } }
      O.position.set(p.x + Math.sin((d.id ?? i) * 7.3) * r * 0.9, p.y + Math.cos((d.id ?? i) * 5.1) * r * 0.9, p.z); O.rotation.set(0, 0, 0); O.scale.setScalar(r * 0.5); B.put(O); last[d.s] = { q, tr: d.tr };
    }
    O.rotation.set(0, 0, 0); S.end(); B.end(); A.end(); H.end();
    const g0 = this.L.float ?? (sim.g > 0 ? 7 : 0.6), P = v.bits; P.begin(); let n = 0; for (const p of v.pts) { p.t -= dt; if (p.t <= 0) continue; p.vy -= g0 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const sp = Math.hypot(p.vx, p.vy); O.position.set(p.x, p.y, v.zt + 0.02); O.rotation.set(0, 0, -Math.atan2(p.vx, p.vy)); O.scale.set(p.r, p.r * (1 + sp * 2.2), p.r); P.put(O, COL.set(p.c)); v.pts[n++] = p; } v.pts.length = n; P.end(); O.rotation.set(0, 0, 0);
    v.paperStep(t, dt); this.air(sim, t, dt);
  }
  /** Water, drops and confetti for this look, in the pools the view already owns. */
  pools(Pool) {
    const streak = tex(canvas(64, 128, (g, w, h) => { const r = (a, b) => a + Math.random() * (b - a); const c = g.createLinearGradient(0, 0, w, 0); c.addColorStop(0.18, '#fff0'); c.addColorStop(0.5, '#ffffffa0'); c.addColorStop(0.82, '#fff0'); g.fillStyle = c; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${r(0.15, 0.7)})`; const x = 32 + (Math.random() + Math.random() - 1) * 22; g.fillRect(x, r(-10, h), r(0.6, 2.4), r(10, 60)); } g.globalCompositeOperation = 'destination-in'; const e = g.createLinearGradient(0, 0, 0, h); e.addColorStop(0, '#0000'); e.addColorStop(0.25, '#000'); e.addColorStop(0.75, '#000'); e.addColorStop(1, '#0000'); g.fillStyle = e; g.fillRect(0, 0, w, h); })); streak.userData.own = 1;
    const v = this.v, drop = spot([[0, '#fff'], [0.35, '#ffffffcc'], [1, '#fff0']]); drop.userData.own = 1;
    v.seg = new Pool(new T.PlaneGeometry(1, 1), flat({ map: streak, side: T.DoubleSide, color: '#f2f7fa' }), 420); v.ball = new Pool(new T.PlaneGeometry(1, 1), flat({ map: drop, opacity: 0.85 }), 420); v.bits = new Pool(new T.PlaneGeometry(2, 2), flat({ map: drop }), 260, true);
    const bead = tex(canvas(128, 128, (g) => { const G = g.createRadialGradient(64, 64, 8, 64, 64, 60); G.addColorStop(0, '#bfe6ff30'); G.addColorStop(0.62, '#a9dcff50'); G.addColorStop(0.86, '#e6f7ffcc'); G.addColorStop(0.95, '#7fb6e8aa'); G.addColorStop(1, '#7fb6e800'); g.fillStyle = G; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(44, 38, 14, 8, -0.7, 0, 7); g.fill(); g.fillStyle = '#ffffff99'; g.beginPath(); g.arc(86, 90, 5, 0, 7); g.fill(); })); bead.userData.own = 1;
    const lob = tex(canvas(128, 128, (g) => { const G = g.createRadialGradient(48, 42, 4, 64, 64, 60); G.addColorStop(0, '#ffffff'); G.addColorStop(0.12, '#ff9c8a'); G.addColorStop(0.55, '#e8322b'); G.addColorStop(0.95, '#7d0d12'); G.addColorStop(1, '#7d0d1200'); g.fillStyle = G; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); })); lob.userData.own = 1;
    v.blob = new Pool(new T.PlaneGeometry(1, 1), flat({ map: bead }), 420); v.lob = new Pool(new T.PlaneGeometry(1, 1), flat({ map: lob }), 24); v.blob.m.renderOrder = v.lob.m.renderOrder = 10;
    // what hangs in the air: rain, embers, bubbles, dust
    const [n, kind, color] = this.L.air || [0]; this.motes = Array.from({ length: n }, () => [rand(-v.wide, v.wide), rand(v.yc - v.tall, v.yc + v.tall), rand(0.6, 1.4), Math.random() * 6.28]);
    const mt = kind === 'rain' ? tex(canvas(16, 128, (g) => { const G = g.createLinearGradient(0, 0, 0, 128); G.addColorStop(0, '#fff0'); G.addColorStop(0.7, '#ffffff'); G.addColorStop(1, '#fff0'); g.fillStyle = G; g.fillRect(6, 0, 4, 128); })) : kind === 'bubble' ? bead.clone() : drop.clone(); mt.userData.own = 1; v.airs = new Pool(new T.PlaneGeometry(1, 1), flat({ map: mt, color: color || '#fff', opacity: kind === 'rain' ? 0.4 : 0.85, blending: kind === 'ember' ? T.AdditiveBlending : T.NormalBlending }), Math.max(1, n)); v.airs.m.renderOrder = 8;
    v.s.add(v.blob.m, v.lob.m, v.airs.m); v.seg.m.renderOrder = 10; v.ball.m.renderOrder = 10; v.bits.m.renderOrder = 9;
  }

  air(sim, t, dt) {
    const v = this.v, A = v.airs, [n, kind, , vx = 0, vy = 0, size = 0.03] = this.L.air || [0]; A.begin(); if (n) { const top = v.yc + v.tall + 0.3, bot = v.yc - v.tall - 0.3, side = v.wide + 0.2, rain = kind === 'rain';
      for (const q of this.motes) { q[0] += (vx * (rain ? 1 : Math.sin(t * 0.9 + q[3])) + sim.wind * (rain ? 0.55 : 0.35)) * dt; q[1] += vy * q[2] * dt; if (q[1] < bot) q[1] = top; if (q[1] > top) q[1] = bot; if (q[0] > side) q[0] = -side; if (q[0] < -side) q[0] = side; O.position.set(q[0], q[1], v.zt + 0.02); O.rotation.set(0, 0, rain ? Math.atan2(vx + sim.wind * 0.55, -vy * q[2]) : 0); const k = size * q[2] * (kind === 'ember' ? 0.7 + 0.5 * Math.sin(t * 6 + q[3]) : 1); O.scale.set(rain ? size * 0.5 : k, rain ? size * 14 * q[2] : k, 1); A.put(O); } O.rotation.set(0, 0, 0); } A.end();
  }
}
