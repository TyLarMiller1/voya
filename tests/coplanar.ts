import type { Tri } from './glbTris';

/**
 * Near-coplanar face pairs: two parallel triangles (normals within ~2.5 degrees either way
 * round), their planes under `gap` m apart, whose outlines overlap by more than `minArea` m^2
 * seen along the normal. Such a pair z-fights under the PS1 vertex snap and the depth buffer at
 * room scale (the 1.4 tablecloth 2 mm over the table top). The GLB materials are double-sided,
 * so back-to-back faces count too; only two faces pressed face to face (a contact, each hiding
 * the other's front) are not reported.
 */
export interface CoplanarHit {
  a: string;
  b: string;
  gap: number;
  area: number;
  at: [number, number, number];
  /** The two triangles. */
  ta: Tri;
  tb: Tri;
}

interface Pre {
  n: [number, number, number];
  d: number;
  min: [number, number, number];
  max: [number, number, number];
  t: Tri;
}

const sub = (a: readonly number[], b: readonly number[]): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: readonly number[], b: readonly number[]): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Keep the part of `poly` on the inner side of edge a -> b (Sutherland-Hodgman, 2D). */
function clip(poly: number[][], a: number[], b: number[], sign: number): number[][] {
  const out: number[][] = [];
  const side = (p: number[]): number => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const sp = side(p);
    const sq = side(q);
    if (sp >= 0) out.push(p);
    if (sp >= 0 !== sq >= 0) {
      const k = sp / (sp - sq);
      out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
    }
  }
  return out;
}

function area2(poly: number[][]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    s += p[0] * q[1] - q[0] * p[1];
  }
  return s / 2;
}

function pre(t: Tri): Pre | null {
  const c = cross(sub(t.b, t.a), sub(t.c, t.a));
  const len = Math.hypot(c[0], c[1], c[2]);
  if (len < 1e-9) return null;
  const n: [number, number, number] = [c[0] / len, c[1] / len, c[2] / len];
  return {
    n,
    d: dot(n, t.a),
    min: [Math.min(t.a[0], t.b[0], t.c[0]), Math.min(t.a[1], t.b[1], t.c[1]), Math.min(t.a[2], t.b[2], t.c[2])],
    max: [Math.max(t.a[0], t.b[0], t.c[0]), Math.max(t.a[1], t.b[1], t.c[1]), Math.max(t.a[2], t.b[2], t.c[2])],
    t,
  };
}

/** Overlap area (m^2) of two triangles projected on the plane with normal n. */
function overlap(n: readonly number[], s: Tri, t: Tri): number {
  const u = Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]);
  const ul = Math.hypot(u[0], u[1], u[2]);
  const U = [u[0] / ul, u[1] / ul, u[2] / ul];
  const V = cross(n, U);
  const p2 = (p: readonly number[]): number[] => [dot(p, U), dot(p, V)];
  let poly = [p2(s.a), p2(s.b), p2(s.c)];
  const tt = [p2(t.a), p2(t.b), p2(t.c)];
  const sign = Math.sign(area2(tt)) || 1;
  for (let i = 0; i < 3 && poly.length; i++) poly = clip(poly, tt[i], tt[(i + 1) % 3], sign);
  return poly.length < 3 ? 0 : Math.abs(area2(poly));
}

/** Ray-triangle (Moller-Trumbore): distance along d to the hit, or -1. */
function rayTri(o: readonly number[], d: readonly number[], t: Tri): number {
  const e1 = sub(t.b, t.a);
  const e2 = sub(t.c, t.a);
  const p = cross(d, e2);
  const det = dot(e1, p);
  if (Math.abs(det) < 1e-12) return -1;
  const inv = 1 / det;
  const s = sub(o, t.a);
  const u = dot(s, p) * inv;
  if (u < 0 || u > 1) return -1;
  const q = cross(s, e1);
  const v = dot(d, q) * inv;
  if (v < 0 || u + v > 1) return -1;
  const k = dot(e2, q) * inv;
  return k > 0 ? k : -1;
}

/** The centroid of the overlap of two triangles (projected on a's plane), in 3D on a's plane. */
function sampleOn(a: Pre, b: Tri): number[] | null {
  const n = a.n;
  const u = Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]);
  const ul = Math.hypot(u[0], u[1], u[2]);
  const U = [u[0] / ul, u[1] / ul, u[2] / ul];
  const V = cross(n, U);
  const p2 = (p: readonly number[]): number[] => [dot(p, U), dot(p, V)];
  let poly = [p2(a.t.a), p2(a.t.b), p2(a.t.c)];
  const tt = [p2(b.a), p2(b.b), p2(b.c)];
  const sign = Math.sign(area2(tt)) || 1;
  for (let i = 0; i < 3 && poly.length; i++) poly = clip(poly, tt[i], tt[(i + 1) % 3], sign);
  if (poly.length < 3) return null;
  let x = 0;
  let y = 0;
  for (const q of poly) {
    x += q[0];
    y += q[1];
  }
  x /= poly.length;
  y /= poly.length;
  return [U[0] * x + V[0] * y + n[0] * a.d, U[1] * x + V[1] * y + n[1] * a.d, U[2] * x + V[2] * y + n[2] * a.d];
}

/** Unit-ish directions for the escape test: the side's normal and four leaning 45 degrees off it. */
function fan(n: readonly number[]): number[][] {
  const u0 = Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0]);
  const ul = Math.hypot(u0[0], u0[1], u0[2]);
  const u = [u0[0] / ul, u0[1] / ul, u0[2] / ul];
  const v = cross(n, u);
  const out = [n.slice()];
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    out.push([n[0] + u[0] * a + v[0] * b, n[1] + u[1] * a + v[1] * b, n[2] + u[2] * a + v[2] * b].map((x) => x / Math.SQRT2));
  }
  return out;
}

/** Where a camera can never be (the void behind a room's walls): a side starting there is unseen. */
export type Unseen = (p: readonly number[]) => boolean;

/**
 * Can the overlap at c be seen from side `s` (+1: along a's normal, -1: against it)? The side
 * starts just past both faces; it is blocked by a face (not one of the pair) lying flat on the
 * overlap within the gap (a mug's underside on the worktop), or when every ray of a fan from
 * there hits something within `reach` m (inside a closed part: two interpenetrating boxes
 * leave coplanar faces inside each other that nobody ever sees), or when it starts in the void.
 */
function sideSeen(c: readonly number[], n: readonly number[], s: number, lo: number, hi: number, gap: number, h: CoplanarHit, tris: readonly Pre[], reach: number, unseen?: Unseen): boolean {
  const dir = [n[0] * s, n[1] * s, n[2] * s];
  // the nearer member's distance from c on this side, and the start just past it
  const near = s > 0 ? hi : -lo;
  const off = near + 0.002;
  const o = [c[0] + dir[0] * off, c[1] + dir[1] * off, c[2] + dir[2] * off];
  if (unseen?.(o)) return false;
  const back = [c[0] - dir[0] * 0.01, c[1] - dir[1] * 0.01, c[2] - dir[2] * 0.01];
  for (const t of tris) {
    if (t.t === h.ta || t.t === h.tb) continue;
    const k = rayTri(back, dir, t.t);
    // a face on the overlap, on this side, within the gap of the nearer member
    if (k > 0 && k - 0.01 >= near - 0.0001 && k - 0.01 <= near + gap) return false;
  }
  for (const d of fan(dir)) {
    let hit = false;
    for (const t of tris) {
      const k = rayTri(o, d, t.t);
      if (k > 0 && k < reach) {
        hit = true;
        break;
      }
    }
    if (!hit) return true;
  }
  return false;
}

/**
 * Like coplanarPairs, but only pairs whose overlap can be seen from one side or the other (the
 * materials are double-sided): see sideSeen.
 */
export function visibleCoplanarPairs(tris: readonly Tri[], gap = 0.005, minArea = 1e-4, cosTol = 0.999, opts: { reach?: number; unseen?: Unseen } = {}): CoplanarHit[] {
  const ps: Pre[] = [];
  for (const t of tris) {
    const p = pre(t);
    if (p) ps.push(p);
  }
  const reach = opts.reach ?? 1.5;
  return coplanarPairs(tris, gap, minArea, cosTol).filter((h) => {
    const a = ps.find((p) => p.t === h.ta);
    if (!a) return true;
    const c = sampleOn(a, h.tb);
    if (!c) return false;
    const tb = h.tb;
    // the members' planes along a's normal: a at 0, b at ob
    const ob = (dot(a.n, tb.a) + dot(a.n, tb.b) + dot(a.n, tb.c)) / 3 - a.d;
    const lo = Math.min(0, ob);
    const hi = Math.max(0, ob);
    return sideSeen(c, a.n, 1, lo, hi, gap, h, ps, reach, opts.unseen) || sideSeen(c, a.n, -1, lo, hi, gap, h, ps, reach, opts.unseen);
  });
}

/** Planes closer than this (m) are one plane: opposite faces there are a contact. */
const CONTACT = 0.00005;

/**
 * Every pair of parallel faces (either way round: the GLB materials are double-sided) whose
 * planes are at most `gap` m apart and whose outlines overlap by more than `minArea` m^2, except
 * back-to-back contacts.
 */
export function coplanarPairs(tris: readonly Tri[], gap = 0.005, minArea = 1e-4, cosTol = 0.999): CoplanarHit[] {
  const ps: Pre[] = [];
  for (const t of tris) {
    const p = pre(t);
    if (p) ps.push(p);
  }
  ps.sort((x, y) => x.min[0] - y.min[0]);
  const hits: CoplanarHit[] = [];
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j];
      if (b.min[0] > a.max[0] + gap) break;
      if (b.min[1] > a.max[1] + gap || b.max[1] < a.min[1] - gap || b.min[2] > a.max[2] + gap || b.max[2] < a.min[2] - gap) continue;
      const facing = dot(a.n, b.n);
      if (Math.abs(facing) < cosTol) continue;
      // the gap between the planes: b's corners measured to a's plane
      const oa = dot(a.n, b.t.a) - a.d;
      const ob = dot(a.n, b.t.b) - a.d;
      const oc = dot(a.n, b.t.c) - a.d;
      const g = Math.max(Math.abs(oa), Math.abs(ob), Math.abs(oc));
      if (g > gap) continue;
      // facing opposite ways: face to face (b in front of a, each facing the other) is a
      // contact (a box's underside standing on a table, a frame's back on the wall): nobody
      // gets between them, and each is covered by its own solid; back to back (b behind a)
      // shows both, a through the other (double-sided)
      if (facing < 0 && (oa + ob + oc) / 3 >= -CONTACT) continue;
      const area = overlap(a.n, a.t, b.t);
      if (area <= minArea) continue;
      hits.push({ a: a.t.mesh, b: b.t.mesh, gap: g, area, at: [a.t.a[0], a.t.a[1], a.t.a[2]], ta: a.t, tb: b.t });
    }
  }
  return hits;
}
