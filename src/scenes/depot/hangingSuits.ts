import * as THREE from 'three';
import { bakePropMesh, type Prelight } from '../../core/props';
import { quadUVs } from './depotLogic';

/**
 * Suits hung one by one (SM_Depot_HungSuit on the bare hangers of SM_Depot_SuitRail_Bare, and in the
 * gaps of the _Nook rails): one mesh of cloth and one of screens for the lot (two draw calls), each
 * suit's vertices rewritten when it is turned, moved or taken away. Any of them can be given what a
 * hanging suit should not have: hands in its sleeves, legs under its hem (SM_Depot_HungSuit_Hands /
 * _Legs, folded to nothing until asked for).
 *
 * pose() lights the suit where it stands (the scene's baked light, per vertex): for a suit nobody is
 * watching. slide() only moves it (the curtain she pulls round herself), its light left as it was.
 * Unreal: one actor per suit, the hands and legs child meshes.
 */

export interface HungSuit {
  x: number;
  z: number;
  /** Which way its front (the chest unit) faces, degrees, model turn: 0 is +Z. */
  yaw: number;
  /** Leaning out from its hanger: metres at the hem per metre of drop. */
  lean: number;
  shown: boolean;
  /** Pool slots of its hands and legs, or -1. */
  hands: number;
  legs: number;
}

interface Part {
  pos: Float32Array;
  nor: Float32Array;
  count: number;
}

/** The hanger's height (m): what a lean turns about. */
const HANG_Y = 2.35;
const _l = new THREE.Vector3();

function part(model: THREE.Object3D, screen: boolean): { geo: THREE.BufferGeometry; part: Part; map: THREE.Texture | null } | null {
  let out: { geo: THREE.BufferGeometry; part: Part; map: THREE.Texture | null } | null = null;
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (out || !m.isMesh || o.name.startsWith('UCX_') || o.name.startsWith('emit_') !== screen) return;
    const geo = bakePropMesh(m, NO_LIGHT);
    out = {
      geo,
      part: { pos: (geo.getAttribute('position').array as Float32Array).slice(), nor: (geo.getAttribute('normal').array as Float32Array).slice(), count: geo.getAttribute('position').count },
      map: (m.material as THREE.MeshLambertMaterial).map ?? null,
    };
  });
  return out;
}

const NO_LIGHT: Prelight = (_x, _y, _z, _a, _b, _c, out) => out.set(0, 0, 0);

/** The light on the hands and legs, a share of the cloth's. */
const SKIN_LIGHT = 0.42;

export class HangingSuits {
  readonly suits: HungSuit[] = [];
  readonly body: THREE.Mesh;
  readonly screens: THREE.Mesh;
  private readonly suit: Part;
  private readonly screen: Part;
  private readonly hand: Part | null;
  private readonly leg: Part | null;
  /** Which suit each pool slot belongs to (-1 free). */
  private readonly handOf: number[];
  private readonly legOf: number[];
  private readonly posA: THREE.BufferAttribute;
  private readonly norA: THREE.BufferAttribute;
  private readonly litA: THREE.BufferAttribute;
  private readonly scrA: THREE.BufferAttribute;

  /**
   * `models`: the suit's, the hands' and the legs' (instances of the loaded props, not kept);
   * `material(map)` makes the cloth's material (baked, vertex-coloured), `glass` is the screens'.
   */
  constructor(
    models: { suit: THREE.Object3D; hands?: THREE.Object3D; legs?: THREE.Object3D },
    spots: readonly { x: number; z: number; yaw: number }[],
    pools: { hands: number; legs: number },
    private readonly light: Prelight,
    material: (map: THREE.Texture | null) => THREE.Material,
    glass: THREE.Material,
    name: string,
  ) {
    const none = { geo: new THREE.BufferGeometry(), part: { pos: new Float32Array(0), nor: new Float32Array(0), count: 0 }, map: null };
    const s = part(models.suit, false) ?? none;
    const e = part(models.suit, true) ?? none;
    const h = models.hands ? part(models.hands, false) : null;
    const l = models.legs ? part(models.legs, false) : null;
    this.suit = s.part;
    this.screen = e.part;
    this.hand = h?.part ?? null;
    this.leg = l?.part ?? null;
    this.handOf = new Array<number>(h ? pools.hands : 0).fill(-1);
    this.legOf = new Array<number>(l ? pools.legs : 0).fill(-1);
    const n = spots.length * this.suit.count + this.handOf.length * (this.hand?.count ?? 0) + this.legOf.length * (this.leg?.count ?? 0);
    const geo = new THREE.BufferGeometry();
    this.posA = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.norA = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.litA = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    const uv = new Float32Array(n * 2);
    const col = new Float32Array(n * 3).fill(1);
    let at = 0;
    const lay = (g: THREE.BufferGeometry, times: number) => {
      const u = g.getAttribute('uv')?.array as Float32Array | undefined;
      const c = g.getAttribute('color')?.array as Float32Array | undefined;
      const k = g.getAttribute('position')?.count ?? 0;
      for (let i = 0; i < times; i++, at += k) {
        if (u) uv.set(u, at * 2);
        if (c) col.set(c, at * 3);
      }
    };
    lay(s.geo, spots.length);
    if (h) lay(h.geo, this.handOf.length);
    if (l) lay(l.geo, this.legOf.length);
    geo.setAttribute('position', this.posA);
    geo.setAttribute('normal', this.norA);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('ps1Baked', this.litA);
    this.body = new THREE.Mesh(geo, material(s.map));
    this.body.name = `${name}:cloth`;
    // the screens: bakePropMesh unrolls each glass into two triangles; the whole static on each
    const q = quadCorners(this.screen);
    this.screen = q;
    const sg = new THREE.BufferGeometry();
    const sn = spots.length * q.count;
    this.scrA = new THREE.BufferAttribute(new Float32Array(sn * 3), 3);
    sg.setAttribute('position', this.scrA);
    const nor = new Float32Array(sn * 3);
    for (let i = 0; i < sn; i++) nor[i * 3 + 1] = 1;
    sg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    sg.setAttribute('uv', new THREE.BufferAttribute(quadUVs(sn), 2));
    const idx: number[] = [];
    for (let i = 0; i < sn; i += 4) idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    sg.setIndex(idx);
    this.screens = new THREE.Mesh(sg, glass);
    this.screens.name = `${name}:screens`;
    for (const m of [this.body, this.screens]) {
      // the suits move about in it: never culled by a stale bound (a few thousand triangles)
      m.frustumCulled = false;
      m.userData.noShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
    }
    for (const g of [s.geo, e.geo, h?.geo, l?.geo]) g?.dispose();
    for (const p of spots) this.suits.push({ x: p.x, z: p.z, yaw: p.yaw, lean: 0, shown: true, hands: -1, legs: -1 });
    for (let i = 0; i < this.suits.length; i++) this.pose(i);
  }

  /** Give suit `i` hands, or take them away. False when the pool is used up. */
  setHands(i: number, on: boolean): boolean {
    return this.setPart(i, on, 'hands', this.handOf);
  }

  /** Give suit `i` legs, or take them away. False when the pool is used up. */
  setLegs(i: number, on: boolean): boolean {
    return this.setPart(i, on, 'legs', this.legOf);
  }

  private setPart(i: number, on: boolean, key: 'hands' | 'legs', pool: number[]): boolean {
    const s = this.suits[i];
    if (on === s[key] >= 0) return true;
    if (on) {
      const k = pool.indexOf(-1);
      if (k < 0) return false;
      pool[k] = i;
      s[key] = k;
    } else {
      const k = s[key];
      pool[k] = -1;
      s[key] = -1;
      if (key === 'hands') this.fold(this.handAt(k), this.hand!.count);
      else this.fold(this.legAt(k), this.leg!.count);
    }
    this.pose(i);
    return true;
  }

  private handAt(k: number): number {
    return this.suits.length * this.suit.count + k * this.hand!.count;
  }
  private legAt(k: number): number {
    return this.suits.length * this.suit.count + this.handOf.length * (this.hand?.count ?? 0) + k * this.leg!.count;
  }

  /** Lay suit `i` where its row says, lit as it stands there. */
  pose(i: number): void {
    this.write(i, true);
    this.norA.needsUpdate = this.litA.needsUpdate = true;
  }

  /** Move suit `i` where its row says, its light left (a few cm of slide, every frame). */
  slide(i: number): void {
    this.write(i, false);
  }

  private write(i: number, lit: boolean): void {
    const s = this.suits[i];
    if (s.shown) this.lay(this.suit, this.posA, i * this.suit.count, s, lit);
    else this.fold(i * this.suit.count, this.suit.count);
    if (s.hands >= 0) this.lay(this.hand!, this.posA, this.handAt(s.hands), s, lit);
    if (s.legs >= 0) this.lay(this.leg!, this.posA, this.legAt(s.legs), s, lit);
    if (s.shown) this.lay(this.screen, this.scrA, i * this.screen.count, s, false);
    else (this.scrA.array as Float32Array).fill(0, i * this.screen.count * 3, (i + 1) * this.screen.count * 3);
    this.posA.needsUpdate = this.scrA.needsUpdate = true;
  }

  private fold(at: number, count: number): void {
    (this.posA.array as Float32Array).fill(0, at * 3, (at + count) * 3);
    this.posA.needsUpdate = true;
  }

  private lay(p: Part, to: THREE.BufferAttribute, at: number, s: HungSuit, lit: boolean): void {
    const a = (s.yaw * Math.PI) / 180;
    const c = Math.cos(a);
    const n = Math.sin(a);
    const out = to.array as Float32Array;
    const no = this.norA.array as Float32Array;
    const li = this.litA.array as Float32Array;
    // what is in the suits is dull, bruised skin: at the cloth's light its pale paint read as a white mannequin
    const k = p === this.leg || p === this.hand ? SKIN_LIGHT : 1;
    for (let v = 0; v < p.count; v++) {
      const y = p.pos[v * 3 + 1];
      const lx = p.pos[v * 3];
      const lz = p.pos[v * 3 + 2] + (HANG_Y - y) * s.lean;
      const o = (at + v) * 3;
      out[o] = s.x + c * lx + n * lz;
      out[o + 1] = y;
      out[o + 2] = s.z - n * lx + c * lz;
      if (!lit) continue;
      const nx = p.nor[v * 3];
      const nz = p.nor[v * 3 + 2];
      no[o] = c * nx + n * nz;
      no[o + 1] = p.nor[v * 3 + 1];
      no[o + 2] = -n * nx + c * nz;
      this.light(out[o], out[o + 1], out[o + 2], no[o], no[o + 1], no[o + 2], _l);
      li[o] = _l.x * k;
      li[o + 1] = _l.y * k;
      li[o + 2] = _l.z * k;
    }
  }

  /** Suit `i`'s screens' corners (four to a glass) in the world, pushed `out` m off the glass, into a buffer at `at`: a picture laid over them. */
  overlay(i: number, to: THREE.BufferAttribute, at: number, out: number): void {
    const s = this.suits[i];
    this.lay(this.screen, to, at, s, false);
    const a = to.array as Float32Array;
    const fx = Math.sin((s.yaw * Math.PI) / 180);
    const fz = Math.cos((s.yaw * Math.PI) / 180);
    for (let v = 0; v < this.screen.count; v++) {
      const sd = this.screen.pos[(v - (v % 4)) * 3 + 2] >= 0 ? out : -out;
      a[(at + v) * 3] += fx * sd;
      a[(at + v) * 3 + 2] += fz * sd;
    }
    to.needsUpdate = true;
  }

  /** Vertices of one suit's screens (four to a glass). */
  get screenCount(): number {
    return this.screen.count;
  }
}

/** Two triangles a glass (a, b, c, a, c, d as exported) back to its four corners, wound like quadUVs: (0,0) (1,0) (1,1) (0,1). */
function quadCorners(p: Part): Part {
  const quads = Math.floor(p.count / 6);
  const pos = new Float32Array(quads * 12);
  const nor = new Float32Array(quads * 12);
  for (let q = 0; q < quads; q++) {
    // the four distinct corners of the six
    const c: number[][] = [];
    for (let v = q * 6; v < q * 6 + 6; v++) {
      const at = [p.pos[v * 3], p.pos[v * 3 + 1], p.pos[v * 3 + 2]];
      if (!c.some((o) => Math.hypot(o[0] - at[0], o[1] - at[1], o[2] - at[2]) < 1e-4)) c.push(at);
    }
    while (c.length < 4) c.push(c[0] ?? [0, 0, 0]);
    const cx = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4;
    const cy = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
    const face = c[0][2] + c[2][2] >= 0 ? 1 : -1;
    c.sort((a, b) => Math.atan2(a[1] - cy, (a[0] - cx) * face) - Math.atan2(b[1] - cy, (b[0] - cx) * face));
    for (let k = 0; k < 4; k++) pos.set(c[k], (q * 4 + k) * 3);
  }
  return { pos, nor, count: quads * 4 };
}
