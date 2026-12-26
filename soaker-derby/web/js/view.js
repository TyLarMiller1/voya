// Draws a match. Reads Sim and Match, never writes to them.
// The board is 8 m from the muzzle; M() maps sim space to the world, sheared so the gun sits low in the picture
// on any screen shape while the water still lands exactly where the rules say.
import * as T from '../vendor/three.module.min.js';
import { D } from './sim.js';
import { COLORS } from './data.js';
import { BACK, THEME, canvas, signCanvas, lanePlate, nameTag } from './paint.js';
import { mat, mesh, tex, racer, trot, PIECE, board, well, gunModel, rival } from './models.js';
import { Stride } from './motion.js';
import { PhotoBooth } from './photoview.js';

const YO = -0.4, ZT = -5, TAU = Math.PI * 2, O = new T.Object3D(), V = new T.Vector3(), V2 = new T.Vector3(), UP = new T.Vector3(0, 1, 0), COL = new T.Color(), HIDE = new T.Matrix4().makeScale(0, 0, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a);
const AIR = { derby: ['#ffffff', 0, 0.02, 0, 0, 0], fair: ['#ffe9a8', 26, 0.02, 0.05, -0.08, 0], pond: ['#ffffff', 22, 0.02, 0.12, 0.05, 0], pier: ['#d9f4ff', 110, 0.012, 0.4, -9, 1], haunt: ['#b6ff6a', 26, 0.022, 0.1, 0.12, 0], orbit: ['#cfe8ff', 40, 0.02, 0.06, 0.03, 0], volcano: ['#ffb84a', 70, 0.024, 0.3, 0.9, 0], void: ['#ffb0e8', 50, 0.02, 0.5, 0.05, 0], reef: ['#e9ffff', 46, 0.04, 0.02, 0.7, 0], mirror: ['#ffe36a', 26, 0.025, 0.1, -0.2, 0], grand: ['#ffd860', 60, 0.03, 0.05, -0.5, 0] };

class Pool {
  constructor(geo, m, n, color) { this.m = new T.InstancedMesh(geo, m, n); this.m.frustumCulled = false; this.n = n; this.i = 0; if (color) for (let i = 0; i < n; i++) this.m.setColorAt(i, COL.set('#fff')); this.begin(); this.end(); }
  begin() { this.i = 0; }
  put(o = O, c) { if (this.i >= this.n) return; o.updateMatrix(); this.m.setMatrixAt(this.i, o.matrix); if (c) this.m.setColorAt(this.i, c); this.i++; }
  end() { this.m.count = this.i; this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; }
}

export class View {
  constructor(cv) {
    const r = (this.r = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })); r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.08; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.cam = new T.PerspectiveCamera(38, 1, 0.1, 60); this.pr = Math.min(devicePixelRatio || 1, 2); this.slow = 0; this.shake = 0; this.time = 0; this.off = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const e = new T.Scene(); e.background = new T.Color('#3a2a66'); const eb = (c, k, x, y, z, w, h, d) => { const b = mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) }), x, y, z); e.add(b); }; eb('#fff3d6', 7, 0, 6, 2, 8, 0.3, 4); eb('#ffd0a0', 4, -6, 1, 1, 0.3, 4, 4); eb('#90d8ff', 4, 6, 1, 1, 0.3, 4, 4); eb('#ffffff', 3, 0, 1, 7, 4, 1, 0.3);
    const pm = new T.PMREMGenerator(r); this.env = pm.fromScene(e, 0.03).texture; pm.dispose();
    this.glowTex = tex(canvas(64, 64, (g) => { const G = g.createRadialGradient(32, 32, 0, 32, 32, 32); G.addColorStop(0, '#fff'); G.addColorStop(0.25, '#ffffff77'); G.addColorStop(1, '#fff0'); g.fillStyle = G; g.fillRect(0, 0, 64, 64); }));
    this.backs = {}; this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.w = w; this.h = h; this.r.setPixelRatio(this.pr); this.r.setSize(w, h, false); this.fit(); if (this.args) this.load(...this.args); }
  fit() {
    const a = this.w / this.h, t = Math.tan((19 * Math.PI) / 180), d = Math.max(4.4 / t, 2.62 / (t * a)); this.dist = d; this.tall = d * t; this.wide = d * t * a;
    this.yc = 2.12; this.cam.aspect = a; this.cam.far = d + 14; this.cam.updateProjectionMatrix();
    this.half = clamp(this.wide - 0.45, 2.3, 6.4); this.sp = clamp(0.53 + (this.tall - 4.4) * 0.11, 0.53, 0.72); this.lane0 = 2.42; this.top = this.lane0 + 5 * this.sp + 0.12;
    this.zt = ZT; this.gz = ZT + D; const gd = d - D, gh = gd * t; this.gs = clamp(gh / 1.42, 0.75, 1.9); this.my = this.yc - 0.6 * gh; if (this.args?.[0].L.photo) this.my = this.yc + (PhotoBooth.muzzle(this) - this.yc) * (gd / d); this.off = this.my - (-1.1 + YO);
  }
  M(x, y, z, o = V) { return o.set(x, y + YO + this.off * (1 - z / D), ZT + D - z); }
  X(p) { return -this.half + 0.62 * this.rs + p * (2 * this.half - 1.3 * this.rs - 0.1); }
  /** Screen point -> aim on the board. */
  pick(cx, cy) { V.set((cx / this.w) * 2 - 1, 1 - (cy / this.h) * 2, 0.5).unproject(this.cam).sub(this.cam.position); const k = (ZT - this.cam.position.z) / V.z; return { x: this.cam.position.x + V.x * k, y: this.cam.position.y + V.y * k - YO }; }
  get perPx() { return (2 * this.tall) / this.h; }

  load(m, gunId) {
    this.args = [m, gunId]; this.match = m; if (this.s) this.drop(); this.fit(); this.photo = m.L.photo ? new PhotoBooth(this, m, gunId) : null;
    const id = m.L.id, th = (this.th = THEME[id]), s = (this.s = new T.Scene()), H = this.half, top = this.top, me = m.my; s.environment = this.env; s.environmentIntensity = 0.55; s.background = new T.Color(th.shelf);
    this.hemi = new T.HemisphereLight(...th.hemi); s.add(this.hemi);
    const k = (this.key = new T.DirectionalLight(...th.key)); k.position.set(-4, 9, 7); k.target.position.set(0, 1.5, ZT); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); Object.assign(k.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 26 }); k.shadow.bias = -0.002; k.shadow.radius = 3; s.add(k, k.target);
    this.torch = new T.SpotLight('#fff3cf', 0, 22, 0.13, 0.55, 0.6); this.torch.position.set(0, this.my + 0.4, 2.5); s.add(this.torch, this.torch.target); this.dk = 0;
    if (this.photo) { this.crewed = []; this.waves = this.sock = null; this.flames = []; this.run = []; this.water_(s, id, gunId); this.photo.start(); return; }
    // the painted world behind the booth
    this.backs[id] ??= tex(canvas(2048, 1024, BACK[id])); const bk = (this.back = mesh(new T.PlaneGeometry(24, 12), new T.MeshLambertMaterial({ map: this.backs[id], emissiveMap: this.backs[id], emissive: '#fff', emissiveIntensity: 0.42 }), 0, 2.2, ZT - 0.75)); bk.receiveShadow = true; s.add(bk);
    this.frame_(s, th, H, top, m.title || m.L.name); this.lanes_(s, th, H, m); this.crew(s, H, m); this.props(s, id, th);
    // counter and gun
    const gs = this.gs, cy = this.my - 0.36 * gs, cz = this.gz + 0.35 * gs, cw = 9 * gs; const ct = mesh(new T.BoxGeometry(cw, 0.1 * gs, 1.1 * gs), mat(th.wood, { roughness: 0.45 }), 0, cy, cz), fr = mesh(new T.BoxGeometry(cw, 0.07 * gs, 0.06), mat(th.trim), 0, cy + 0.03, cz - 0.56 * gs); ct.receiveShadow = true; s.add(ct, fr);
    const stripes = tex(canvas(512, 64, (g, w, h) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? th.a : th.b; g.fillRect((i * w) / 16, 0, w / 16, h); } })); stripes.wrapS = T.RepeatWrapping; s.add(mesh(new T.BoxGeometry(2 * H + 1, 1.6, 0.1), mat('#fff', { map: stripes }), 0, this.yc - this.tall - 0.35, ZT + 1.2));
    if (me || !m.my) { const g = (this.gun = gunModel(gunId, COLORS[me ? me.c : 0])); g.scale.setScalar(gs); g.position.set(0, this.my, this.gz); s.add(g); const st = mesh(new T.CylinderGeometry(0.05 * gs, 0.09 * gs, 0.34 * gs, 16), mat(th.trim, { metalness: 0.5, roughness: 0.3 }), 0, this.my - 0.22 * gs, this.gz + 0.5 * gs); s.add(st); }
    this.water_(s, id, gunId);
  }
  /** Water, splashes, air, the aiming ring. */
  water_(s, id, gunId) {
    const H = this.half, top = this.top, m = this.match; const wm = new T.MeshStandardMaterial({ color: '#8fdcff', emissive: gunId === 'frost' ? '#7fe6ff' : '#2b8fe0', emissiveIntensity: 0.42, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.92, envMapIntensity: 2.2 });
    this.seg = new Pool(new T.CylinderGeometry(1, 1, 1, 8, 1, true), wm, 300); this.ball = new Pool(new T.SphereGeometry(1, 14, 10), wm, 420); this.bits = new Pool(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ roughness: 0.15, emissive: '#fff', emissiveIntensity: 0.12, envMapIntensity: 1.5 }), 260, true); if (this.photo) this.photo.pools(Pool); this.paper = new Pool(new T.PlaneGeometry(1, 0.55), new T.MeshBasicMaterial({ side: T.DoubleSide }), 220, true); this.air = new Pool(new T.SphereGeometry(1, 6, 5), new T.MeshBasicMaterial({ color: AIR[id][0], transparent: true, opacity: 0.75 }), 120); s.add(this.seg.m, this.ball.m, this.bits.m, this.paper.m, this.air.m); this.pts = []; this.conf = [];
    this.mote = Array.from({ length: AIR[id][1] }, () => [rand(-H, H), rand(-2, top), rand(ZT - 0.3, 1), Math.random() * TAU]);
    const ret = (this.ret = new T.Group()), rm = (c, o = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false }); ret.add(new T.Mesh(new T.RingGeometry(0.135, 0.185, 36), rm(INKY, 0.7)), new T.Mesh(new T.RingGeometry(0.145, 0.175, 36), rm('#fff')), new T.Mesh(new T.CircleGeometry(0.028, 16), rm('#fff'))); for (let i = 0; i < 4; i++) { const t = mesh(new T.PlaneGeometry(0.025, 0.09), rm('#fff'), Math.sin(i * 1.571) * 0.23, Math.cos(i * 1.571) * 0.23, 0); t.rotation.z = -i * 1.571; ret.add(t); } ret.children.forEach((c, i) => { c.renderOrder = 20 + i; }); s.add(ret);
    this.map = new Map(); if (this.photo) { this.map.set(m.sim.tg.id, new T.Group()); this.air.m.visible = false; } this.wells = []; if (m.sim.wells) for (const w of m.sim.wells) { const g = well(); this.wells.push([w, g]); s.add(g); }
    this.intro = 1; this.lastRow = '';
  }
  drop() { const keep = new Set(Object.values(this.backs)); keep.add(this.glowTex); this.s.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const M of o.material ? [o.material].flat() : []) { if (M.map?.userData.own && !keep.has(M.map)) M.map.dispose(); M.dispose(); } if (o.isInstancedMesh) o.dispose(); }); this.key.shadow.map?.dispose(); this.s = null; }

  frame_(s, th, H, top, name) {
    const own = (t) => { t.userData.own = 1; return t; }, z = ZT + 1.35, K = 1 + z * 0; const px = H + 0.2, hw = px + 0.2;
    // posts, sign, scalloped awning, side curtains
    const pt = own(tex(canvas(64, 256, (g, w, h) => { g.fillStyle = th.b; g.fillRect(0, 0, w, h); g.fillStyle = th.a; for (let i = -1; i < 5; i++) { g.beginPath(); g.moveTo(0, i * 64 + 64); g.lineTo(w, i * 64); g.lineTo(w, i * 64 + 32); g.lineTo(0, i * 64 + 96); g.fill(); } }))); pt.wrapS = pt.wrapT = T.RepeatWrapping; pt.repeat.set(1, 3);
    for (const q of [-1, 1]) { const p = mesh(new T.CylinderGeometry(0.13, 0.13, 10, 20), mat('#fff', { map: pt, roughness: 0.4 }), q * px, 1.5, z - 1.1); p.castShadow = true; s.add(p); for (let i = 0; i < 9; i++) { const c = mesh(new T.BoxGeometry(0.62, 12, 0.12 + (i % 2) * 0.08), mat(i % 2 ? th.a : th.b, { roughness: 0.8 }), q * (px + 0.42 + i * 0.6), 2, z - 1.4); s.add(c); } }
    const sw = Math.min(2 * H + 0.3, 7.4), sh = sw < 5.4 ? 0.84 : 0.72, sy = top + sh / 2 + 0.1, st = own(tex(signCanvas(name, th, 1024, Math.round((1024 * sh) / sw)))); this.sign = mesh(new T.BoxGeometry(sw, sh, 0.16), [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? mat('#fff', { map: st, emissiveMap: st, emissive: '#fff', emissiveIntensity: 0.4 }) : mat(th.trim))), 0, sy, z - 0.55); s.add(this.sign);
    const n = Math.round(H * 2.6) * 2 + 1, w = (2 * hw) / n, sc = new T.Shape(); sc.moveTo(-w / 2, 0.36); sc.lineTo(w / 2, 0.36); sc.lineTo(w / 2, 0); sc.absarc(0, 0, w / 2, 0, -Math.PI, true); const g = new T.ExtrudeGeometry(sc, { depth: 0.04, bevelEnabled: false, curveSegments: 12 }); for (const c of [0, 1]) { const im = new T.InstancedMesh(g, mat(c ? th.a : th.b, { roughness: 0.8 }), n); let j = 0; for (let i = c; i < n; i += 2) { O.position.set(-hw + w * (i + 0.5), top + 0.06, z - 0.85); O.rotation.set(-0.16, 0, 0); O.scale.set(1, 1, 1); O.updateMatrix(); im.setMatrixAt(j++, O.matrix); } im.count = j; im.castShadow = true; im.frustumCulled = false; s.add(im); }
    s.add(mesh(new T.BoxGeometry(2 * hw, 3, 0.2), mat(th.a, { roughness: 0.8 }), 0, top + 1.9, z - 1.0));
    // chasing bulbs, each with a painted halo in place of a bloom pass
    const P = []; const a = sw / 2 - 0.02, b = sh / 2 - 0.0, nx = Math.round(sw * 4), ny = 3; for (let i = 0; i < nx; i++) P.push([-a + (2 * a * i) / nx, sy + b, z - 0.42]); for (let i = 0; i < ny; i++) P.push([a, sy + b - (2 * b * i) / ny, z - 0.42]); for (let i = 0; i < nx; i++) P.push([a - (2 * a * i) / nx, sy - b, z - 0.42]); for (let i = 0; i < ny; i++) P.push([-a, sy - b + (2 * b * i) / ny, z - 0.42]); for (const q of [-1, 1]) for (let i = 0; i < 16; i++) P.push([q * px, top - 0.3 - i * 0.42, z - 0.93]);
    this.bulbs = new T.InstancedMesh(new T.SphereGeometry(0.042, 10, 8), new T.MeshBasicMaterial(), P.length); this.halo = new T.InstancedMesh(new T.PlaneGeometry(0.42, 0.42), new T.MeshBasicMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), P.length); P.forEach((p, i) => { O.rotation.set(0, 0, 0); O.scale.set(1, 1, 1); O.position.set(...p); O.updateMatrix(); this.bulbs.setMatrixAt(i, O.matrix); O.position.z += 0.05; O.updateMatrix(); this.halo.setMatrixAt(i, O.matrix); }); this.bulbs.frustumCulled = this.halo.frustumCulled = false; s.add(this.bulbs, this.halo); this.chase = -1;
  }

  lanes_(s, th, H, m) {
    this.rs = clamp(this.sp * 0.96, 0.5, 0.68); this.run = []; const own = (t) => { t.userData.own = 1; return t; };
    const N = m.lanes.length; m.lanes.forEach((l, i) => {
      const y = this.lane0 + i * this.sp, z = ZT + 0.35 - i * 0.12, mine = l.id === m.me, c = COLORS[l.c];
      const sh = mesh(new T.BoxGeometry(2 * H, 0.05, 0.42), mat(mine ? '#ffffff' : th.shelf, { roughness: 0.6 }), 0, y, z), pl = mesh(new T.BoxGeometry(2 * H, 0.09, 0.03), mat('#fff', { map: own(tex(lanePlate(l.n, c, mine))), emissive: c, emissiveIntensity: mine ? 0.45 : 0.12 }), 0, y - 0.01, z + 0.22); sh.receiveShadow = sh.castShadow = true; s.add(sh, pl);
      const r = racer(m.L.racer, c); r.scale.setScalar(this.rs); r.position.set(this.X(l.p), y + 0.06, z); s.add(r);
      const nc = nameTag(l.n, c, mine), tg = tex(nc); tg.userData.own = 1; const tw = 2 * this.rs, t = mesh(new T.PlaneGeometry(tw, tw * 0.175), new T.MeshBasicMaterial({ map: tg, transparent: true, depthWrite: false }), 0, 0, 0); t.geometry.translate(-tw / 2, 0, 0); t.renderOrder = 4; s.add(t);
      this.run.push({ l, r, t, tw: (tw * nc.tagW) / 320, y, z, p: l.p, s: new Stride(l.p, i * 1.7), ahead: this.X(l.p) - 0.6 * this.rs - (tw * nc.tagW) / 320 < -this.half + 0.02, fade: 1, i });
    });
    const chk = own(tex(canvas(32, 256, (g) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#1d0d33' : '#fff'; g.fillRect(x * 16, y * 16, 16, 16); } }))); chk.magFilter = T.NearestFilter; const fh = N * this.sp + 0.1; s.add(mesh(new T.PlaneGeometry(0.16, fh), mat('#fff', { map: chk, emissiveMap: chk, emissive: '#fff', emissiveIntensity: 0.35 }), this.X(1) + 0.5 * this.rs, this.lane0 + fh / 2 - 0.05, ZT - 0.42));
    this.flames = [0, 1, 2].map(() => { const f = PIECE.fire(); f.scale.setScalar(0.11); f.visible = false; s.add(f); return f; });
  }

  /** Neighbours at the counter, as many as the screen has room for. */
  crew(s, H, m) {
    this.crewed = []; const spots = [-3.15, 3.15, -4.75, 4.75].filter((x) => Math.abs(x) + 0.55 < H + 0.2);
    m.lanes.filter((l) => l.id !== m.me).slice(0, spots.length).forEach((l, i) => {
      const x = spots[i], c = COLORS[l.c], b = board(0.34, c); b.position.set(x, 0.75, ZT + 0.05); const zr = this.gz - 3.6, k = (this.cam.aspect > 0 ? this.dist + ZT - zr : 1) / this.dist, bx = x * k * 1.03, by = this.yc - this.tall * k + 0.92; const r = rival(c, l.h, i); r.position.set(bx, by, zr); r.traverse((o) => { o.castShadow = o.isMesh; });
      const a = new T.Vector3(bx + 0.26, by - 0.18, zr - 0.7), e = b.position.clone(), mid = a.clone().lerp(e, 0.5); mid.y += 0.5; const w = new T.Mesh(new T.TubeGeometry(new T.QuadraticBezierCurve3(a, mid, e), 14, 0.03, 7), new T.MeshStandardMaterial({ color: '#9fe2ff', emissive: '#2b8fe0', emissiveIntensity: 0.45, transparent: true, opacity: 0.8, roughness: 0.08 })); s.add(b, r, w); this.crewed.push({ l, b, r, w, e, i });
    });
  }

  props(s, id, th) {
    this.sock = null; if (id === 'pond') for (let i = 0; i < 3; i++) { const sh = new T.Shape(); sh.moveTo(-2.56, -0.36); for (let x = -2.56; x <= 2.56; x += 0.08) sh.lineTo(x, 0.03 * Math.cos(x * 9 + i)); sh.lineTo(2.56, -0.36); const w = mesh(new T.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }), mat(['#2fb4c4', '#2197ad', '#187f99'][i], { roughness: 0.3 }), 0, 0, 0); this.M(0, 0.35 + i * 0.72 - 0.25, 7.4 + i * 0.3, w.position); w.position.z += 0.22; w.userData.wave = i; w.receiveShadow = true; s.add(w); (this.waves ??= []).push(w); } else this.waves = null;
    if (id === 'pond') this.waves = this.waves.slice(-3);
    if (id === 'pier') { const g = new T.Group(), c = new T.Group(); for (let i = 0; i < 5; i++) { const k = mesh(new T.CylinderGeometry(0.15 - i * 0.017, 0.133 - i * 0.017, 0.2, 18, 1, true), mat(i % 2 ? '#fff4e2' : '#e8392f', { side: T.DoubleSide })); k.rotation.z = Math.PI / 2; k.position.x = 0.1 + i * 0.2; c.add(k); } g.add(mesh(new T.CylinderGeometry(0.025, 0.025, 0.9), mat('#fff'), 0, -0.45, 0), c); g.position.set(-1.95, 2.35, ZT + 0.5); this.sock = c; s.add(g); }
    if (id === 'haunt') for (const [x, y] of this.match.sim.v.win) { const g = new T.Group(), fr = mat(th.trim, { roughness: 0.6 }); g.add(mesh(new T.PlaneGeometry(1.0, 1.05), mat('#140a28', { roughness: 1 }), 0, 0, -0.18)); for (const q of [-1, 1]) g.add(mesh(new T.BoxGeometry(0.09, 1.2, 0.14), fr, q * 0.52, 0, 0), mesh(new T.BoxGeometry(1.25, 0.1, q > 0 ? 0.16 : 0.26), fr, 0, q * 0.57, 0)); g.position.set(x, y + YO, ZT - 0.2); s.add(g); }
  }

  /** A moment from Sim.ev or Match.ev. */
  fx(e) {
    if (this.photo) return this.photo.fx(e);
    const at = (n, c, sp, sz, up = 0.6) => { this.M(e.x, e.y, e.z ?? D, V); for (let i = 0; i < n && this.pts.length < 250; i++) this.pts.push({ x: V.x, y: V.y, z: V.z + 0.12, vx: rand(-1, 1) * sp, vy: (rand(-1, 1) + up) * sp, vz: rand(0.2, 1) * sp, r: rand(0.5, 1) * sz, t: rand(0.35, 0.8), c }); };
    if (e.k === 'hit') at(e.a > 0.9 ? 4 : 2, e.a > 0.9 ? '#ffe680' : '#a9e6ff', 1.7, 0.035); else if (e.k === 'splat' || e.k === 'tick') at(2, '#a9e6ff', 1.3, 0.03); else if (e.k === 'burst') at(34, '#9fe2ff', 3.2, 0.06);
    else if (e.k === 'steam') at(1, '#ffffff', 1, 0.07, 1.6); else if (e.k === 'out') at(20, '#ffffff', 1.4, 0.1, 1.5); else if (e.k === 'eaten') at(1, '#ff9ad6', 0.5, 0.02); else if (e.k === 'pop') { at(26, '#fff3b0', 2.6, 0.05); this.cheer(24, V.x, V.y, V.z + 0.3); } else if (e.k === 'duck') at(16, e.gold ? '#ffd23e' : '#bff0ff', 2.2, 0.045); else if (e.k === 'boo' || e.k === 'laugh' || e.k === 'goose') { at(16, '#d7b8ff', 2, 0.05); this.shake = 0.35; }
    else if (e.k === 'attacked') this.shake = 0.6; else if (e.k === 'home') this.cheer(200);
  }
  cheer(n, x = null, y, z) { for (let i = 0; i < n && this.conf.length < 215; i++) this.conf.push(x === null ? { x: rand(-this.half, this.half), y: this.top + rand(0, 2), z: rand(ZT + 1, 0), vx: rand(-0.4, 0.4), vy: rand(-1.4, -0.4), vz: 0, t: 5, a: Math.random() * TAU, c: COLORS[i % 8] } : { x, y, z, vx: rand(-2, 2), vy: rand(0, 3), vz: rand(0, 1.5), t: 1.6, a: Math.random() * TAU, c: COLORS[i % 8] }); }

  draw(dt, inp) {
    const m = this.match, sim = m.sim, s = this.s, th = this.th; this.time += dt; const t = this.time, racing = m.ph === 'race';
    // drop resolution on slow devices before anything stutters for long
    this.slow = this.slow * 0.97 + (dt > 0.024 ? 0.03 : 0); if (this.slow > 0.75 && this.pr > 0.8) { this.pr = Math.max(0.8, this.pr * 0.8); this.slow = 0; this.r.setPixelRatio(this.pr); this.r.setSize(this.w, this.h, false); if (this.pr < 1.2) this.r.shadowMap.autoUpdate = false; } if (!this.r.shadowMap.autoUpdate) this.r.shadowMap.needsUpdate = (this.odd = !this.odd); // half as often, never frozen
    if (this.photo) return this.photo.draw(dt, inp);
    this.dk += ((sim.dark ? 1 : 0) - this.dk) * Math.min(1, dt * 2.5); const dk = this.dk, L = 1 - dk; this.hemi.intensity = th.hemi[2] * (0.16 + 0.84 * L); this.key.intensity = th.key[1] * (0.1 + 0.9 * L); this.back.material.emissiveIntensity = 0.42 * (0.14 + 0.86 * L); s.environmentIntensity = 0.55 * (0.25 + 0.75 * L); this.torch.intensity = dk * 60;
    // racers
    for (const q of this.run) {
      const l = q.l; q.s.step(dt, l.p, l.v, racing && !l.fin && !l.out, l.fin ? 0.012 : 0); q.p = q.s.p; const x = this.X(q.p); trot(q.r, q.s, t, q.i * 1.7); q.r.position.x = x;
      const drop = l.out ? Math.min(1, (q.d = (q.d || 0) + dt * 1.5)) : 0; q.r.rotation.x = -drop * 1.5; q.r.position.z = q.z - drop * 0.2;
      // the name rides behind, or in front while there is no room behind; it fades across rather than jumping
      const room = x - 0.6 * this.rs - q.tw + this.half - 0.02, want = q.ahead ? room < 0.12 : room < 0; q.fade = clamp(q.fade + (want === q.ahead ? dt : -dt) * 6, 0, 1); if (q.fade === 0) q.ahead = want;
      q.t.position.set(q.ahead ? x + 0.62 * this.rs + q.tw : x - 0.6 * this.rs, q.y + 0.42 * this.rs, q.z + 0.1); q.t.material.opacity = (l.gone || l.out ? 0.4 : 1) * q.fade;
    }
    const fires = sim.ents.filter((e) => e.type === 'fire' && !e.down).length, mine = this.run.find((q) => q.l.id === m.me); this.flames.forEach((f, i) => { f.visible = i < fires && !!mine; if (f.visible) { f.position.set(this.X(mine.p) + 0.62 * this.rs + i * 0.17, mine.y + 0.14, mine.z + 0.1); f.scale.y = 0.11 + Math.sin(t * 14 + i) * 0.02; } });
    for (const c of this.crewed) { const on = racing && c.l.f && !c.l.out; c.w.visible = !!on; if (on) c.w.material.opacity = 0.72 + Math.sin(t * 30 + c.i) * 0.08; c.b.userData.face.material.emissiveIntensity = on ? 0.45 : 0.12; c.r.userData.head.rotation.z = Math.sin(t * 1.3 + c.i) * 0.09; c.r.userData.head.rotation.x = on ? -0.12 : 0.05; if (c.r.userData.prop) c.r.userData.prop.rotation.y = t * 8; if (on && Math.random() < dt * 14) this.pts.push({ x: c.e.x, y: c.e.y, z: c.e.z + 0.1, vx: rand(-1, 1), vy: rand(0, 1.6), vz: rand(0.2, 1), r: 0.03, t: 0.4, c: '#a9e6ff' }); }
    this.pieces(sim, t, dt); this.water(sim, t, dt);
    // aim, gun, camera
    const a = this.M(sim.aimX, sim.aimY, D, V2); this.ret.position.set(a.x, a.y, a.z + 0.4); this.ret.visible = racing && !!m.my && !m.my.fin && !m.my.out; const rs = 1 + (sim.firing ? Math.sin(t * 40) * 0.03 : 0.1); this.ret.scale.setScalar(rs * clamp(this.tall / 4.6, 1, 1.25)); this.torch.target.position.copy(a);
    if (this.gun) { const T_ = D / (sim.G.speed * sim.vmul), lift = 0.5 * (sim.g + (sim.G.arc && sim.g > 0 ? sim.G.arc : 0)) * T_ * T_ * sim.L.comp; V.set(a.x, a.y + lift * 0.9, a.z); const g = this.gun; g.position.set(0, this.my, this.gz); g.lookAt(g.position.x * 2 - V.x, g.position.y * 2 - V.y, g.position.z * 2 - V.z); if (sim.firing) g.position.z += 0.03 * this.gs * Math.abs(Math.sin(t * 34)); g.position.z += (sim.pump || 0) * 0.08 * this.gs; }
    this.intro = m.ph === 'count' ? clamp((m.count - 0.6) / 3, 0, 1) : this.intro * Math.exp(-dt * 6); const e = this.calm ? 0 : this.intro * this.intro; this.shake = Math.max(0, this.shake - dt); const sh = this.calm ? 0 : this.shake * 0.12; this.cam.position.set(Math.sin(t * 53) * sh + (this.calm ? 0 : (sim.aim.x * 0.05)), this.yc + 0.15 + e * 1.3 + Math.cos(t * 47) * sh, ZT + this.dist + e * -3.2); this.cam.lookAt(0, this.yc + e * 1.5, ZT);
    // bulbs
    const ch = Math.floor(t * (m.ph === 'done' ? 12 : 5)); if (ch !== this.chase) { this.chase = ch; COL.set(th.bulb); for (let i = 0; i < this.bulbs.count; i++) { const on = (i + ch) % 3 !== 0; COL.set(th.bulb).multiplyScalar(on ? 1.15 : 0.35); this.bulbs.setColorAt(i, COL); COL.set(th.bulb).multiplyScalar(on ? 0.42 : 0.03); this.halo.setColorAt(i, COL); } this.bulbs.instanceColor.needsUpdate = this.halo.instanceColor.needsUpdate = true; }
    this.r.render(s, this.cam);
  }

  pieces(sim, t, dt) {
    const s = this.s, seen = this.seen ??= new Set(); seen.clear();
    for (const e of sim.ents) {
      seen.add(e.id); let g = this.map.get(e.id); if (!g) { g = PIECE[e.type](e, this.th); g.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; }); this.map.set(e.id, g); s.add(g); }
      const u = g.userData, d = e.down || 0; this.M(e.x, e.y, e.z, g.position); let r = sim.reach(e), k = 1; if (e.up !== undefined) { k = Math.max(0.001, e.up); g.position.y -= (1 - k) * 0.4; } g.visible = k > 0.02 && Math.abs(e.x) < 5;
      if (u.face && e.type === 'target') { const h = Math.max(0, 1 - (sim.t - (e.hit ?? -9)) * 5); u.face.material.emissiveIntensity = 0.18 + h * 0.5; r *= 1 + h * 0.035 * Math.sin(t * 50); if (e.puffer) g.rotation.y = Math.sin(t) * 0.12; }
      if (e.type === 'mirror') { u.face.visible = !!e.real && !!e.show; u.clown.visible = !!e.laugh && sim.v.ph === 'shoot'; if (u.clown.visible) g.rotation.z = Math.sin(t * 16) * 0.12; else g.rotation.z = 0; }
      if (u.flip) { if (e.vx < 0) g.rotation.y = Math.PI; g.position.y += Math.sin(t * 4 + e.id) * 0.02; if (d) g.rotation.x = -Math.min(1.5, d * 9) * Math.sign(e.vx || 1) * (e.vx < 0 ? -1 : 1); if (d > 0.35) g.position.y -= (d - 0.35) * 1.6; } else if (d) k *= Math.max(0.001, 1 - d * (e.type === 'balloon' ? 12 : 3));
      if (u.fire) g.children.forEach((f, i) => { f.scale.set(1 + Math.sin(t * 9 + i * 2) * 0.07, 1 + Math.sin(t * 13 + i * 1.7 + e.id) * 0.14, 1); }); if (u.wings) { u.wings.forEach((w) => { w.rotation.z = Math.sin(t * 9) * 0.6; }); g.rotation.y = (Math.sign(e.vx) * Math.PI) / 2.4; } if (u.tumble) { g.rotation.set(t * 0.5 + e.id, t * 0.37, 0); } if (e.type === 'balloon') g.rotation.z = Math.sin(t * 2 + e.id) * 0.12;
      g.scale.set(r * k, r * k * (u.pulse ? 1 + Math.sin(t * 4) * 0.12 : 1), r * k);
    }
    for (const [id, g] of this.map) if (!seen.has(id)) { s.remove(g); g.traverse((o) => { if (o.geometry) { o.geometry.dispose(); o.material.dispose?.(); } }); this.map.delete(id); }
    for (const [w, g] of this.wells) { this.M(w.x, w.y, w.z, g.position); g.scale.setScalar(0.55 + w.m * 0.035); g.userData.disc.rotation.z = -t * 1.8; }
    if (this.waves) this.waves.forEach((w, i) => { w.position.x = Math.sin(t * 1.2 + i * 2) * 0.12; });
    if (this.sock) { const w = clamp(sim.wind / 7, -1, 1); this.sock.rotation.set(0, w < 0 ? Math.PI : 0, -0.95 * (1 - Math.min(1, Math.abs(w) * 1.6)) + Math.sin(t * 11) * 0.06); }
  }

  water(sim, t, dt) {
    const S = this.seg, B = this.ball, dr = sim.drops, arc = !!sim.G.arc, last = [null, null, null]; S.begin(); B.begin(); O.rotation.set(0, 0, 0);
    for (let i = dr.length - 1; i >= 0; i--) {
      const d = dr[i], blob = sim.blobs && !arc, p = this.M(d.x, d.y, d.z, V), r = d.r * (blob ? 1.35 + 0.5 * Math.sin(d.w) : arc ? 1 : 0.72 + 0.5 * (d.z / D)) * (this.gs > 1.2 ? 1.15 : 1);
      O.position.copy(p); O.quaternion.identity(); if (blob) { const q = 0.18 * Math.sin(d.age * 9 + d.w); O.scale.set(r * (1 + q), r * (1 - q), r * (1 + q * 0.5)); } else O.scale.setScalar(r); B.put();
      if (!blob && !arc) { const n = last[d.s]; const link = (x, y, z, r0) => { V2.set(x, y, z).sub(p); const l = V2.length(); if (l < 0.001 || l > 2.2) return; O.position.set(p.x + V2.x / 2, p.y + V2.y / 2, p.z + V2.z / 2); O.quaternion.setFromUnitVectors(UP, V2.multiplyScalar(1 / l)); O.scale.set(r, l, r); S.put(); }; if (n && n.tr === d.tr) link(n.px, n.py, n.pz); else if (!n && sim.firing && d.tr === sim.trig) link(0, this.my, this.gz); (last[d.s] ??= {}); last[d.s].tr = d.tr; last[d.s].px = p.x; last[d.s].py = p.y; last[d.s].pz = p.z; }
    }
    S.end(); B.end();
    const g0 = sim.g * 0.8, P = this.bits; P.begin(); let n = 0; for (const p of this.pts) { p.t -= dt; if (p.t <= 0) continue; p.vy -= g0 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; O.position.set(p.x, p.y, p.z); O.scale.setScalar(p.r * Math.min(1, p.t * 4)); O.quaternion.identity(); P.put(O, COL.set(p.c)); this.pts[n++] = p; } this.pts.length = n; P.end();
    this.paperStep(t, dt);
    const A = this.air, [, , sz, vx, vy, rain] = AIR[sim.L.id], top = this.top; A.begin(); for (const q of this.mote) { q[0] += (vx * (rain ? 1 : Math.sin(t + q[3])) + sim.wind * 0.6) * dt; q[1] += vy * dt * (rain ? 1 : 0.6 + 0.4 * Math.sin(q[3])); const H = this.half; if (q[1] < -2.4) q[1] = top; if (q[1] > top + 0.1) q[1] = -2.3; if (q[0] > H) q[0] = -H; if (q[0] < -H) q[0] = H; O.position.set(q[0], q[1], q[2]); O.rotation.set(0, 0, rain ? sim.wind * 0.07 : 0); O.scale.set(sz, rain ? sz * 14 : sz, sz); A.put(); } A.end(); O.rotation.set(0, 0, 0);
  }
  paperStep(t, dt) {
    const C = this.paper; C.begin(); let n = 0; for (const p of this.conf) { p.t -= dt; if (p.t <= 0 || p.y < -3) continue; p.vy += (-1.1 - p.vy) * dt * 1.6; p.vx *= 1 - dt; p.x += (p.vx + Math.sin(t * 3 + p.a) * 0.3) * dt; p.y += p.vy * dt; p.z += p.vz * dt; O.position.set(p.x, p.y, p.z); O.rotation.set(t * 4 + p.a, t * 3 + p.a, p.a); O.scale.setScalar(0.12); C.put(O, COL.set(p.c)); this.conf[n++] = p; } this.conf.length = n; C.end(); O.rotation.set(0, 0, 0);
  }
}
const INKY = '#1d0d33';
