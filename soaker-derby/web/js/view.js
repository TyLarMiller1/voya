// The window on a match: canvas, camera, the map between screen and board, confetti and the aiming ring. The booth itself is
// drawn by photoview.js. Reads Sim and Match, never writes to them.
// The board is 8 m from the muzzle; M() maps sim space to the world, sheared so the gun sits low in the picture
// on any screen shape while the water still lands exactly where the rules say.
import * as T from '../vendor/three.module.min.js';
import { D } from './sim.js';
import { COLORS } from './data.js';
import { PhotoBooth } from './photoview.js';

const YO = -0.4, ZT = -5, TAU = Math.PI * 2, INK = '#1d0d33', O = new T.Object3D(), V = new T.Vector3(), COL = new T.Color();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random() * (b - a);

class Pool {
  constructor(geo, m, n, color) { this.m = new T.InstancedMesh(geo, m, n); this.m.frustumCulled = false; this.n = n; this.i = 0; if (color) for (let i = 0; i < n; i++) this.m.setColorAt(i, COL.set('#fff')); this.begin(); this.end(); }
  begin() { this.i = 0; }
  put(o = O, c) { if (this.i >= this.n) return; o.updateMatrix(); this.m.setMatrixAt(this.i, o.matrix); if (c) this.m.setColorAt(this.i, c); this.i++; }
  end() { this.m.count = this.i; this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; }
}

export class View {
  constructor(cv) {
    const r = (this.r = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })); r.toneMapping = T.NoToneMapping;
    this.cam = new T.PerspectiveCamera(38, 1, 0.1, 60); this.pr = Math.min(devicePixelRatio || 1, 2); this.slow = 0; this.shake = 0; this.time = 0; this.off = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.zt = ZT; this.size();
  }
  size() { const w = innerWidth, h = innerHeight; this.w = w; this.h = h; this.r.setPixelRatio(this.pr); this.r.setSize(w, h, false); this.fit(); if (this.args) this.load(...this.args); }
  fit() {
    const a = this.w / this.h, t = Math.tan((19 * Math.PI) / 180), d = Math.max(4.4 / t, 2.62 / (t * a)); this.dist = d; this.tall = d * t; this.wide = d * t * a;
    this.yc = 2.12; this.cam.aspect = a; this.cam.far = d + 14; this.cam.updateProjectionMatrix(); this.half = clamp(this.wide - 0.45, 2.3, 6.4); this.top = this.yc + this.tall;
    this.gz = ZT + D; this.my = this.yc + (PhotoBooth.muzzle(this) - this.yc) * ((d - D) / d); this.off = this.my - (-1.1 + YO);
  }
  M(x, y, z, o = V) { return o.set(x, y + YO + this.off * (1 - z / D), ZT + D - z); }
  /** Screen point -> aim on the board. */
  pick(cx, cy) { V.set((cx / this.w) * 2 - 1, 1 - (cy / this.h) * 2, 0.5).unproject(this.cam).sub(this.cam.position); const k = (ZT - this.cam.position.z) / V.z; return { x: this.cam.position.x + V.x * k, y: this.cam.position.y + V.y * k - YO }; }
  get perPx() { return (2 * this.tall) / this.h; }

  load(m, gunId) {
    this.args = [m, gunId]; this.match = m; if (this.s) this.drop(); this.fit(); const s = (this.s = new T.Scene()); s.background = new T.Color('#120a08'); this.pts = []; this.conf = [];
    this.photo = new PhotoBooth(this, m, gunId); this.photo.pools(Pool); this.paper = new Pool(new T.PlaneGeometry(1, 0.55), new T.MeshBasicMaterial({ side: T.DoubleSide }), 220, true); this.paper.m.renderOrder = 14; s.add(this.seg.m, this.ball.m, this.bits.m, this.paper.m);
    const ret = (this.ret = new T.Group()), rm = (c, o = 1) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthTest: false }), put = (g, c, o) => { const q = new T.Mesh(g, rm(c, o)); ret.add(q); return q; }; put(new T.RingGeometry(0.135, 0.185, 36), INK, 0.7); put(new T.RingGeometry(0.145, 0.175, 36), '#fff'); put(new T.CircleGeometry(0.028, 16), '#fff');
    for (let i = 0; i < 4; i++) { const q = put(new T.PlaneGeometry(0.025, 0.09), '#fff'); q.position.set(Math.sin(i * 1.571) * 0.23, Math.cos(i * 1.571) * 0.23, 0); q.rotation.z = -i * 1.571; } ret.children.forEach((c, i) => { c.renderOrder = 20 + i; }); s.add(ret); this.photo.start();
  }
  drop() { this.s.traverse((o) => { if (o.geometry) o.geometry.dispose(); for (const M of o.material ? [o.material].flat() : []) { if (M.map?.userData.own) M.map.dispose(); M.dispose(); } if (o.isInstancedMesh) o.dispose(); }); this.s = null; }

  /** A moment from Sim.ev or Match.ev. */
  fx(e) { this.photo.fx(e); }
  cheer(n, x = null, y, z) { for (let i = 0; i < n && this.conf.length < 215; i++) this.conf.push(x === null ? { x: rand(-this.half, this.half), y: this.top + rand(0, 2), z: ZT + 0.1, vx: rand(-0.4, 0.4), vy: rand(-1.4, -0.4), vz: 0, t: 5, a: Math.random() * TAU, c: COLORS[i % 8] } : { x, y, z, vx: rand(-2, 2), vy: rand(0, 3), vz: rand(0, 1.5), t: 1.6, a: Math.random() * TAU, c: COLORS[i % 8] }); }

  draw(dt, inp) {
    this.time += dt; // drop resolution on slow devices before anything stutters for long
    this.slow = this.slow * 0.97 + (dt > 0.024 ? 0.03 : 0); if (this.slow > 0.75 && this.pr > 0.8) { this.pr = Math.max(0.8, this.pr * 0.8); this.slow = 0; this.r.setPixelRatio(this.pr); this.r.setSize(this.w, this.h, false); }
    this.photo.draw(dt, inp);
  }
  paperStep(t, dt) {
    const C = this.paper; C.begin(); let n = 0; for (const p of this.conf) { p.t -= dt; if (p.t <= 0 || p.y < -3) continue; p.vy += (-1.1 - p.vy) * dt * 1.6; p.vx *= 1 - dt; p.x += (p.vx + Math.sin(t * 3 + p.a) * 0.3) * dt; p.y += p.vy * dt; p.z += p.vz * dt; O.position.set(p.x, p.y, p.z); O.rotation.set(t * 4 + p.a, t * 3 + p.a, p.a); O.scale.setScalar(0.12); C.put(O, COL.set(p.c)); this.conf[n++] = p; } this.conf.length = n; C.end(); O.rotation.set(0, 0, 0);
  }
}
