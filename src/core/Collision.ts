import * as THREE from 'three';
import type { Surface } from './types';

/**
 * Axis-aligned boxes (optionally rotated about Y). No physics library.
 * Every collider is created from a visible mesh (see BaseScene.addBox), so
 * there are never invisible walls.
 *
 * Broadphase: a world with GRID_MIN boxes or more keeps a uniform grid over XZ (GRID_CELL m
 * cells, built once when boxes are added: in practice at load) and every query (resolveCircle,
 * groundAt, ceilingAt, raycast) tests only the boxes in the cells it touches, in their original
 * order, so the result is the brute-force scan's (tests/collision.test.ts compares them). A box
 * spanning more than GRID_BIG_CELLS cells (a ground slab) is in a short list every query tests.
 * Boxes move in place (a hinged door, a walker, the family's soft boxes): sync() (once a frame,
 * from SceneManager before the scene's update and from PlayerController before it moves)
 * compares every box with the bounds it was filed under and moves a changed one to the dynamic
 * list, tested by every query from then on. Queries allocate nothing (typed scratch arrays).
 * Unreal: the physics scene's broadphase; colliders are UCX hulls / Box components.
 */
export interface BoxCollider {
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** Rotation about Y around the box centre, radians. */
  rotY?: number;
  surface?: Surface;
  name?: string;
  /**
   * A soft prop (a holdall, a mattress): never stepped onto, however low (Leah
   * walks round it: a bag is not a stair), and a brush against it is cloth, not
   * a footfall (PlayerController emits player:brush). Its top is not ground.
   */
  soft?: boolean;
  /**
   * Chain-link (1.3's fence across the alley): blocks her body but not sight or sound: a raycast
   * with `sight` passes through it (a figure seen and heard through the wire). Set by the scene on
   * the colliders placeProp returns.
   */
  seeThrough?: boolean;
}

const _local = new THREE.Vector3();
const _ray = new THREE.Ray();
const _box = new THREE.Box3();
const _hit = new THREE.Vector3();
/** Below this many boxes every query scans them all (the grid would not pay for itself). */
export const GRID_MIN = 48;
/** Grid cell size (m). */
export const GRID_CELL = 2;
/** A box over more cells than this is tested by every query instead of being filed in cells. */
const GRID_BIG_CELLS = 64;
/** A ray whose segment spans more cells than this scans every box (none in play does). */
const GRID_RAY_CELLS = 256;
/** Floats per box in the snapshot: min xyz, max xyz, rotY. */
const SNAP = 7;
/** resolveCircle's push axis inside a box (kept as doubles: see there). */
const _axis = new Float64Array(2);
/** A soft box blocks anything whose feet are less than this (m) above its top. */
const SOFT_CLEAR = 0.02;

/** Result of groundAt. */
export interface GroundHit {
  y: number;
  surface: Surface;
}
/** Result of raycast. */
export interface RayHit {
  dist: number;
  box: BoxCollider;
}

export class CollisionWorld {
  readonly boxes: BoxCollider[] = [];

  /**
   * Add a collider; returns the one stored (keep that reference to move or remove it). Every
   * stored box has the same shape (all fields, one order, rotY a number): the per-frame loops
   * over `boxes` stay monomorphic, so reading `b.rotY` or `b.min.y` never boxes a double (the varied literal shapes made those loads megamorphic, ~0.3 KB of garbage a frame).
   */
  addBox(c: BoxCollider): BoxCollider {
    const b: BoxCollider = { min: c.min, max: c.max, rotY: c.rotY ?? 0, surface: c.surface, name: c.name ?? '', soft: !!c.soft, seeThrough: !!c.seeThrough };
    this.boxes.push(b);
    return b;
  }

  clear(): void {
    this.boxes.length = 0;
    this.builtLen = -1;
  }

  // ---- broadphase (see the module comment) ----
  /** False: every query scans every box (the reference the grid is tested against). Set before the first query. */
  broadphase = true;
  /** boxes.length the grid was built for (-1: none; a different length rebuilds it). */
  private builtLen = -1;
  private gridOn = false;
  private gx0 = 0;
  private gz0 = 0;
  private gnx = 0;
  private gnz = 0;
  /** CSR cell lists: cellStart[c]..cellStart[c + 1] index cellItems. */
  private cellStart = new Int32Array(1);
  private cellItems = new Int32Array(0);
  /** Boxes every query tests: too big for cells, or moved since the grid was built (by index, ascending). */
  private always = new Int32Array(0);
  private alwaysLen = 0;
  private dynamic = new Uint8Array(0);
  private snap = new Float64Array(0);
  /** Per-box query stamps (dedupe) and the candidate list of the current query. */
  private mark = new Uint32Array(0);
  private stamp = 0;
  private cand = new Int32Array(0);
  private candLen = 0;

  /**
   * Cell range of the XZ rectangle in _bb, clamped to the grid (into _cr). The rectangle goes
   * through a module scratch object, not arguments: doubles passed to a call that is not inlined
   * are boxed (a heap number each), and the queries run every substep.
   */
  private cellRange(): boolean {
    const inv = 1 / GRID_CELL;
    let i0 = Math.floor((_bb.x0 - this.gx0) * inv);
    let i1 = Math.floor((_bb.x1 - this.gx0) * inv);
    let k0 = Math.floor((_bb.z0 - this.gz0) * inv);
    let k1 = Math.floor((_bb.z1 - this.gz0) * inv);
    if (i1 < 0 || k1 < 0 || i0 >= this.gnx || k0 >= this.gnz) {
      _cr.i0 = 0;
      _cr.i1 = -1;
      _cr.k0 = 0;
      _cr.k1 = -1;
      return false;
    }
    if (i0 < 0) i0 = 0;
    if (k0 < 0) k0 = 0;
    if (i1 >= this.gnx) i1 = this.gnx - 1;
    if (k1 >= this.gnz) k1 = this.gnz - 1;
    _cr.i0 = i0;
    _cr.i1 = i1;
    _cr.k0 = k0;
    _cr.k1 = k1;
    return true;
  }

  /** The XZ bounds of box `b` in the world (a rotated box: its rotated corners' bounds) into _bb. */
  private static worldBounds(b: BoxCollider): void {
    if (!b.rotY) {
      _bb.x0 = b.min.x;
      _bb.x1 = b.max.x;
      _bb.z0 = b.min.z;
      _bb.z1 = b.max.z;
      return;
    }
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const hx = (b.max.x - b.min.x) / 2;
    const hz = (b.max.z - b.min.z) / 2;
    const c = Math.abs(Math.cos(b.rotY));
    const s = Math.abs(Math.sin(b.rotY));
    const ex = hx * c + hz * s;
    const ez = hx * s + hz * c;
    _bb.x0 = cx - ex;
    _bb.x1 = cx + ex;
    _bb.z0 = cz - ez;
    _bb.z1 = cz + ez;
  }

  /** (Re)build the grid if boxes were added or removed since it was built. */
  private ensureGrid(): void {
    const n = this.boxes.length;
    if (n === this.builtLen) return;
    this.builtLen = n;
    this.gridOn = this.broadphase && n >= GRID_MIN;
    if (this.mark.length < n) {
      this.mark = new Uint32Array(n);
      this.cand = new Int32Array(n);
    }
    if (!this.gridOn) return;
    const boxes = this.boxes;
    // grid extent: every box's bounds (big ones included: queries outside are clamped)
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      CollisionWorld.worldBounds(boxes[i]);
      if (_bb.x0 < x0) x0 = _bb.x0;
      if (_bb.z0 < z0) z0 = _bb.z0;
      if (_bb.x1 > x1) x1 = _bb.x1;
      if (_bb.z1 > z1) z1 = _bb.z1;
    }
    this.gx0 = x0;
    this.gz0 = z0;
    this.gnx = Math.max(1, Math.ceil((x1 - x0) / GRID_CELL) + 1);
    this.gnz = Math.max(1, Math.ceil((z1 - z0) / GRID_CELL) + 1);
    const cells = this.gnx * this.gnz;
    const start = new Int32Array(cells + 1);
    this.dynamic = new Uint8Array(n);
    this.snap = new Float64Array(n * SNAP);
    this.always = new Int32Array(n);
    this.alwaysLen = 0;
    // CSR cell lists: count each cell's boxes, prefix-sum, then fill (build time only: may allocate)
    const big = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const b = boxes[i];
      this.snapshot(i, b);
      CollisionWorld.worldBounds(b);
      this.cellRange();
      if ((_cr.i1 - _cr.i0 + 1) * (_cr.k1 - _cr.k0 + 1) > GRID_BIG_CELLS) {
        big[i] = 1;
        this.always[this.alwaysLen++] = i;
        continue;
      }
      for (let k = _cr.k0; k <= _cr.k1; k++) for (let j = _cr.i0; j <= _cr.i1; j++) start[k * this.gnx + j + 1]++;
    }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    const items = new Int32Array(start[cells]);
    const fill = start.slice(0, cells);
    for (let i = 0; i < n; i++) {
      if (big[i]) continue;
      CollisionWorld.worldBounds(boxes[i]);
      this.cellRange();
      for (let k = _cr.k0; k <= _cr.k1; k++) for (let j = _cr.i0; j <= _cr.i1; j++) items[fill[k * this.gnx + j]++] = i;
    }
    this.cellStart = start;
    this.cellItems = items;
  }

  private snapshot(i: number, b: BoxCollider): void {
    const o = i * SNAP;
    const sn = this.snap;
    sn[o] = b.min.x;
    sn[o + 1] = b.min.y;
    sn[o + 2] = b.min.z;
    sn[o + 3] = b.max.x;
    sn[o + 4] = b.max.y;
    sn[o + 5] = b.max.z;
    sn[o + 6] = b.rotY ?? 0;
  }

  /**
   * Find boxes moved since the grid was built and test them in every query from now on (see the
   * module comment). Call once a frame before queries; cheap (a compare per box), allocation-free.
   */
  sync(): void {
    this.ensureGrid();
    if (!this.gridOn) return;
    const boxes = this.boxes;
    const sn = this.snap;
    let added = false;
    for (let i = 0; i < boxes.length; i++) {
      if (this.dynamic[i]) continue;
      const b = boxes[i];
      const o = i * SNAP;
      if (sn[o] === b.min.x && sn[o + 1] === b.min.y && sn[o + 2] === b.min.z && sn[o + 3] === b.max.x && sn[o + 4] === b.max.y && sn[o + 5] === b.max.z && sn[o + 6] === (b.rotY ?? 0)) continue;
      this.dynamic[i] = 1;
      // a big box is already in `always`
      let present = false;
      for (let a = 0; a < this.alwaysLen; a++) if (this.always[a] === i) present = true;
      if (!present) {
        this.always[this.alwaysLen++] = i;
        added = true;
      }
    }
    if (added) sortInts(this.always, this.alwaysLen);
  }

  /** Candidate boxes (ascending index) whose cells meet the XZ rectangle in _bb, into cand / candLen. */
  private gather(): void {
    const st = ++this.stamp;
    if (st === 0xffffffff) {
      this.mark.fill(0);
      this.stamp = 1;
    }
    const mark = this.mark;
    const cand = this.cand;
    let n = 0;
    for (let a = 0; a < this.alwaysLen; a++) {
      const i = this.always[a];
      if (mark[i] !== this.stamp) {
        mark[i] = this.stamp;
        cand[n++] = i;
      }
    }
    if (this.cellRange()) {
      const start = this.cellStart;
      const items = this.cellItems;
      for (let k = _cr.k0; k <= _cr.k1; k++)
        for (let j = _cr.i0; j <= _cr.i1; j++) {
          const c = k * this.gnx + j;
          for (let e = start[c]; e < start[c + 1]; e++) {
            const i = items[e];
            if (mark[i] !== this.stamp) {
              mark[i] = this.stamp;
              cand[n++] = i;
            }
          }
        }
    }
    sortInts(cand, n);
    this.candLen = n;
  }

  /**
   * Transform a world XZ point into the box's local (unrotated) frame.
   * Same convention as THREE's `mesh.rotation.y` (world = Ry(rotY) * local),
   * so a collider always matches the visible, rotated mesh.
   */
  private toLocal(b: BoxCollider, x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    if (!b.rotY) return out.set(x, 0, z);
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const s = Math.sin(b.rotY);
    const c = Math.cos(b.rotY);
    const dx = x - cx;
    const dz = z - cz;
    return out.set(cx + dx * c - dz * s, 0, cz + dx * s + dz * c);
  }

  /**
   * Push a vertical cylinder (pos = feet) out of every box that overlaps its
   * Y span [feetY + stepHeight, headY]. Boxes below the step height are walked onto,
   * except soft ones (BoxCollider.soft), which block from just above the feet.
   * `lastSoft` is set to a soft box that pushed (null when none did).
   *
   * Callers must keep each move shorter than ~radius (PlayerController
   * sub-steps), so a thin wall can never be skipped. Several passes settle
   * concave corners, where pushing out of one wall pushes into the other.
   * If `normal` is given it receives the sum of push directions (unnormalised,
   * zero when nothing was hit), used to cancel velocity into the wall so the
   * player slides instead of grinding.
   * Returns true when anything pushed.
   */
  resolveCircle(pos: THREE.Vector3, radius: number, feetY: number, headY: number, stepHeight: number, normal?: THREE.Vector3): boolean {
    let any = false;
    normal?.set(0, 0, 0);
    this.lastSoft = null;
    this.ensureGrid();
    const grid = this.gridOn;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      // the pass's boxes: those near the circle (a push moves it at most ~radius per box; the
      // margin keeps every box the brute-force pass could reach after earlier pushes)
      const reach = radius * 3 + 0.25;
      if (grid) {
        setRect(pos.x - reach, pos.z - reach, pos.x + reach, pos.z + reach);
        this.gather();
      }
      const count = grid ? this.candLen : this.boxes.length;
      for (let ci = 0; ci < count; ci++) {
        const b = this.boxes[grid ? this.cand[ci] : ci];
        if (b.max.y <= feetY + (b.soft ? SOFT_CLEAR : stepHeight) || b.min.y >= headY) continue;
        // the circle's centre in the box's local frame (toLocal, written out: this loop runs for
        // every candidate box, and doubles passed to a call that is not inlined are boxed)
        const rot = b.rotY ?? 0;
        let px = pos.x;
        let pz = pos.z;
        let sn = 0.0;
        let cs = 1.0;
        if (rot !== 0) {
          const cx = (b.min.x + b.max.x) * 0.5;
          const cz = (b.min.z + b.max.z) * 0.5;
          sn = Math.sin(rot);
          cs = Math.cos(rot);
          const ox = px - cx;
          const oz = pz - cz;
          px = cx + ox * cs - oz * sn;
          pz = cz + ox * sn + oz * cs;
        }
        const qx = Math.max(b.min.x, Math.min(px, b.max.x));
        const qz = Math.max(b.min.z, Math.min(pz, b.max.z));
        let dx = px - qx;
        let dz = pz - qz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        let push = 0.0;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          push = radius - d;
          dx /= d;
          dz /= d;
        } else {
          // Centre is inside the box: push out along the shortest axis. The axis goes through a
          // Float64Array so dx / dz stay doubles (a phi of small-integer constants and doubles boxes).
          const left = px - b.min.x;
          const right = b.max.x - px;
          const back = pz - b.min.z;
          const front = b.max.z - pz;
          const m = Math.min(left, right, back, front);
          _axis[0] = m === left ? -1 : m === right ? 1 : 0;
          _axis[1] = m === back ? -1 : m === front ? 1 : 0;
          if (_axis[0] !== 0 && _axis[1] !== 0) _axis[1] = 0;
          dx = _axis[0];
          dz = _axis[1];
          push = m + radius;
        }
        // back to world axes
        const wx = dx * cs + dz * sn;
        const wz = -dx * sn + dz * cs;
        pos.x += wx * push;
        pos.z += wz * push;
        if (normal) {
          normal.x += wx;
          normal.z += wz;
        }
        moved = true;
        any = true;
        if (b.soft) this.lastSoft = b;
      }
      if (!moved) break;
    }
    return any;
  }

  /** The soft box (BoxCollider.soft) that pushed in the last resolveCircle, or null. */
  lastSoft: BoxCollider | null = null;

  private readonly groundOut: GroundHit = { y: 0, surface: 'concrete' };
  private readonly rayOut: RayHit = { dist: 0, box: null as unknown as BoxCollider };

  /**
   * Highest walkable top under (x,z) that is at most stepHeight above feetY.
   * Allocation-free: the returned object is reused by the next call, so read
   * it (or copy it) before calling again.
   */
  groundAt(x: number, z: number, feetY: number, stepHeight: number, radius = 0): Readonly<GroundHit> | null {
    let found = false;
    let bestY = -Infinity;
    let surface: Surface = 'concrete';
    const r = radius * 0.5;
    this.ensureGrid();
    const grid = this.gridOn;
    if (grid) {
      setRect(x - r, z - r, x + r, z + r);
      this.gather();
    }
    const count = grid ? this.candLen : this.boxes.length;
    for (let ci = 0; ci < count; ci++) {
      const b = this.boxes[grid ? this.cand[ci] : ci];
      const top = b.max.y;
      if (top > feetY + stepHeight || b.soft) continue;
      if (found && top <= bestY) continue;
      const p = this.toLocal(b, x, z, _local);
      if (p.x < b.min.x - r || p.x > b.max.x + r || p.z < b.min.z - r || p.z > b.max.z + r) continue;
      found = true;
      bestY = top;
      surface = b.surface ?? 'concrete';
    }
    if (!found) return null;
    this.groundOut.y = bestY;
    this.groundOut.surface = surface;
    return this.groundOut;
  }

  /** Lowest ceiling above (x,z) starting at feetY (for "can I stand up?"). */
  ceilingAt(x: number, z: number, feetY: number, radius: number): number {
    let best = Infinity;
    this.ensureGrid();
    const grid = this.gridOn;
    if (grid) {
      setRect(x - radius, z - radius, x + radius, z + radius);
      this.gather();
    }
    const count = grid ? this.candLen : this.boxes.length;
    for (let ci = 0; ci < count; ci++) {
      const b = this.boxes[grid ? this.cand[ci] : ci];
      if (b.min.y <= feetY + 0.05) continue;
      const p = this.toLocal(b, x, z, _local);
      if (p.x < b.min.x - radius || p.x > b.max.x + radius || p.z < b.min.z - radius || p.z > b.max.z + radius) continue;
      best = Math.min(best, b.min.y);
    }
    return best;
  }

  /**
   * Ray against the boxes (rotated boxes are tested in their own frame). Used for
   * interaction and view cones. `sight`: a line of sight or of sound, which passes `seeThrough`
   * boxes (chain-link). Allocation-free: the returned object is reused.
   */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number, sight = false): Readonly<RayHit> | null {
    let bestDist = Infinity;
    let bestBox: BoxCollider | null = null;
    this.ensureGrid();
    // the segment's XZ bounds (a ray of unbounded length, or a long one, scans every box)
    let grid = this.gridOn && Number.isFinite(maxDist);
    if (grid) {
      const ex = origin.x + dir.x * maxDist;
      const ez = origin.z + dir.z * maxDist;
      const x0 = Math.min(origin.x, ex);
      const x1 = Math.max(origin.x, ex);
      const z0 = Math.min(origin.z, ez);
      const z1 = Math.max(origin.z, ez);
      const span = (Math.floor(x1 / GRID_CELL) - Math.floor(x0 / GRID_CELL) + 1) * (Math.floor(z1 / GRID_CELL) - Math.floor(z0 / GRID_CELL) + 1);
      if (span > GRID_RAY_CELLS) grid = false;
      else {
        setRect(x0, z0, x1, z1);
        this.gather();
      }
    }
    const count = grid ? this.candLen : this.boxes.length;
    for (let ci = 0; ci < count; ci++) {
      const b = this.boxes[grid ? this.cand[ci] : ci];
      if (sight && b.seeThrough) continue;
      _box.min.copy(b.min);
      _box.max.copy(b.max);
      if (b.rotY) {
        // move the ray (not the box) into the box's local frame
        const cx = (b.min.x + b.max.x) / 2;
        const cz = (b.min.z + b.max.z) / 2;
        const s = Math.sin(b.rotY);
        const c = Math.cos(b.rotY);
        const ox = origin.x - cx;
        const oz = origin.z - cz;
        _ray.origin.set(cx + ox * c - oz * s, origin.y, cz + ox * s + oz * c);
        _ray.direction.set(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c);
      } else _ray.set(origin, dir);
      if (!_ray.intersectBox(_box, _hit)) continue;
      const d = _hit.distanceTo(_ray.origin);
      if (d <= maxDist && d < bestDist) {
        bestDist = d;
        bestBox = b;
      }
    }
    if (!bestBox) return null;
    this.rayOut.dist = bestDist;
    this.rayOut.box = bestBox;
    return this.rayOut;
  }
}

/** Cell range scratch (CollisionWorld.cellRange). */
const _cr = { i0: 0, i1: -1, k0: 0, k1: -1 };
/** The XZ rectangle of a grid lookup (CollisionWorld.worldBounds, setRect; read by cellRange). */
const _bb = { x0: 0.5, x1: 0.5, z0: 0.5, z1: 0.5 };

/** Put a query rectangle in _bb (small enough to inline: its doubles never cross a real call). */
function setRect(x0: number, z0: number, x1: number, z1: number): void {
  _bb.x0 = x0;
  _bb.z0 = z0;
  _bb.x1 = x1;
  _bb.z1 = z1;
}

/** Insertion sort of a[0..n) ascending (candidate lists are short and mostly sorted already). */
function sortInts(a: Int32Array, n: number): void {
  for (let i = 1; i < n; i++) {
    const v = a[i];
    let j = i - 1;
    while (j >= 0 && a[j] > v) {
      a[j + 1] = a[j];
      j--;
    }
    a[j + 1] = v;
  }
}
