/**
 * Zone-and-portal view culling for street blocks (PS1 games did the same with
 * hand-made zones): the city is a few corridors (her street, Main Street) that see
 * each other only through a junction mouth. A batch (one culling cell's draw calls)
 * or a person is drawn when
 *   - some part of it is nearer than `far` in view depth (three.js fog is by depth along
 *     the view direction, so past `far` in depth a thing is pure fog colour; culling by
 *     depth, never by plain distance, means nothing pops at the edges of the screen), and
 *   - its box touches the eye's zone, or it lies in another zone and some part of it
 *     is seen through a portal between the two (a 2D central projection of the box,
 *     clipped to the portal's far side, onto the portal's line overlaps the portal).
 * Everything here is 2D (XZ): buildings in these blocks are 10-13 m tall and the
 * occluding fronts are always nearer than what they hide, so nothing peeks over a
 * roof. Conservative: an eye outside every zone draws all; a box in two zones is drawn
 * from both.
 *
 * Per frame it allocates nothing. The boxes a scene tests every frame are records in one
 * Float64Array (CULL_STRIDE numbers each: minX, maxX, minZ, maxZ, minY, maxY, the home zone
 * mask and the far distance: `CB_*`), passed as the array and an offset (`boxVisible`); the
 * eye is a Float64Array too. ENG r6 #3: passing seven doubles per batch to a call V8 did not
 * inline boxed every one of them (1.1b's cull: ~19 kB of heap numbers a frame); an array and
 * a small integer are never boxed. `visible()` / `visiblePoint()` keep the plain-number API for
 * setup and tests (they go through a scratch record).
 *
 * Unreal: the zones are level streaming volumes / precomputed visibility cells, the
 * portals the junction's visibility portal (or HLOD distances); the far distance is
 * the fog's end (Exponential Height Fog cut-off, cull distance volumes).
 */

/** An XZ box, metres in the scene's frame. */
export interface XZBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A corridor of open street: the rectangles one can stand in or see straight along. */
export interface ViewZone {
  id: string;
  rects: XZBox[];
}

/** A gap between two zones on a line of constant z (x1 < x2): a junction's mouth. */
export interface ViewPortal {
  a: string;
  b: string;
  z: number;
  x1: number;
  x2: number;
}

/** Slots of a cull record (a box tested every frame) in a Float64Array, CULL_STRIDE apart. */
export const CB_MINX = 0;
export const CB_MAXX = 1;
export const CB_MINZ = 2;
export const CB_MAXZ = 3;
export const CB_MINY = 4;
export const CB_MAXY = 5;
/** The zones the box touches (a bit mask; homeMask), stored as a number. */
export const CB_HOME = 6;
/** The view depth past which it is not drawn (the fog's far end, or nearer for people). */
export const CB_FAR = 7;
export const CULL_STRIDE = 8;

const touches = (b: XZBox, r: XZBox) => b.maxX >= r.minX && b.minX <= r.maxX && b.maxZ >= r.minZ && b.minZ <= r.maxZ;

/** Eye slots: position and unit view direction. */
const E_X = 0, E_Y = 1, E_Z = 2, E_FX = 3, E_FY = 4, E_FZ = 5;

export class ViewCuller {
  private readonly zoneIdx = new Map<string, number>();
  /** Per portal: the zone index on its -z side and on its +z side, found once. */
  private readonly sides: { neg: number; pos: number }[] = [];
  /** The zone of the eye at the last setEye (-1 = none: draw everything in range). */
  private eyeZone = -1;
  /** The eye (E_* slots). */
  private readonly e = new Float64Array(6);
  /** The record visible() / visiblePoint() fill and test. */
  private readonly scratch = new Float64Array(CULL_STRIDE);

  constructor(readonly zones: ViewZone[], readonly portals: ViewPortal[], public far: number) {
    zones.forEach((z, i) => this.zoneIdx.set(z.id, i));
    for (const p of portals) {
      const a = this.zoneIdx.get(p.a) ?? -1;
      const b = this.zoneIdx.get(p.b) ?? -1;
      // which of the two lies on the portal's -z side: the one with more of its rects' centres there
      const side = (zi: number) => {
        let s = 0;
        for (const r of zones[zi]?.rects ?? []) s += (r.minZ + r.maxZ) / 2 < p.z ? -1 : 1;
        return s;
      };
      this.sides.push(side(a) <= side(b) ? { neg: a, pos: b } : { neg: b, pos: a });
    }
    this.e[E_FZ] = -1;
  }

  /** Zone index of a point (first zone with a rect holding it), -1 if none. */
  zoneAt(x: number, z: number): number {
    for (let i = 0; i < this.zones.length; i++) {
      const rs = this.zones[i].rects;
      for (let k = 0; k < rs.length; k++) {
        const r = rs[k];
        if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) return i;
      }
    }
    return -1;
  }

  /** Bit mask of the zones a box touches (its "home" zones). Compute once per static box. */
  homeMask(b: XZBox): number {
    let m = 0;
    for (let i = 0; i < this.zones.length; i++) {
      const rs = this.zones[i].rects;
      for (let k = 0; k < rs.length; k++) if (touches(b, rs[k])) m |= 1 << i;
    }
    return m;
  }

  /**
   * Fill a cull record at `o` of `rec` (setup, once per static box): its bounds, its home zones
   * and the depth past which it is culled (default: the fog's far end).
   */
  writeRecord(rec: Float64Array, o: number, b: XZBox, minY: number, maxY: number, far = this.far): void {
    rec[o + CB_MINX] = b.minX;
    rec[o + CB_MAXX] = b.maxX;
    rec[o + CB_MINZ] = b.minZ;
    rec[o + CB_MAXZ] = b.maxZ;
    rec[o + CB_MINY] = minY;
    rec[o + CB_MAXY] = maxY;
    rec[o + CB_HOME] = this.homeMask(b);
    rec[o + CB_FAR] = far;
  }

  /** Where the eye is this frame and where it looks (unit vector), from a camera's world pose. */
  setEyeFrom(pos: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }): void {
    const e = this.e;
    e[E_X] = pos.x;
    e[E_Y] = pos.y;
    e[E_Z] = pos.z;
    e[E_FX] = dir.x;
    e[E_FY] = dir.y;
    e[E_FZ] = dir.z;
    this.eyeZone = this.zoneAt(e[E_X], e[E_Z]);
  }

  /** Where the eye is this frame and where it looks (unit vector). */
  setEye(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    const e = this.e;
    e[E_X] = x;
    e[E_Y] = y;
    e[E_Z] = z;
    e[E_FX] = fx;
    e[E_FY] = fy;
    e[E_FZ] = fz;
    this.eyeZone = this.zoneAt(x, z);
  }

  /** Nearest view depth of the record at `o` (a linear function: its minimum is at a corner). */
  depthAt(rec: Float64Array, o: number): number {
    const e = this.e;
    const fx = e[E_FX];
    const fy = e[E_FY];
    const fz = e[E_FZ];
    const dx = (fx >= 0 ? rec[o + CB_MINX] : rec[o + CB_MAXX]) - e[E_X];
    const dy = (fy >= 0 ? rec[o + CB_MINY] : rec[o + CB_MAXY]) - e[E_Y];
    const dz = (fz >= 0 ? rec[o + CB_MINZ] : rec[o + CB_MAXZ]) - e[E_Z];
    return dx * fx + dy * fy + dz * fz;
  }

  /** Is the record at `o` of `rec` drawn from the eye set last? Allocation-free. */
  boxVisible(rec: Float64Array, o: number): boolean {
    if (this.depthAt(rec, o) > rec[o + CB_FAR]) return false;
    const zi = this.eyeZone;
    const home = rec[o + CB_HOME] | 0;
    if (zi < 0 || home & (1 << zi)) return true;
    for (let i = 0; i < this.portals.length; i++) {
      const s = this.sides[i];
      let other: number;
      if (s.neg === zi) other = s.pos;
      else if (s.pos === zi) other = s.neg;
      else continue;
      if (other < 0 || !(home & (1 << other))) continue;
      if (seenThrough(this.e, this.portals[i], rec, o)) return true;
    }
    return false;
  }

  /** Is a box (its home mask, its height span) drawn from the eye set last? (Setup and tests: per-frame code uses boxVisible.) */
  visible(minX: number, maxX: number, minZ: number, maxZ: number, home: number, minY = 0, maxY = 14, far = this.far): boolean {
    const r = this.scratch;
    r[CB_MINX] = minX;
    r[CB_MAXX] = maxX;
    r[CB_MINZ] = minZ;
    r[CB_MAXZ] = maxZ;
    r[CB_MINY] = minY;
    r[CB_MAXY] = maxY;
    r[CB_HOME] = home;
    r[CB_FAR] = far;
    return this.boxVisible(r, 0);
  }

  /**
   * A person: the record at `o` holds a box of half-size r round x, z (CB_MINX..CB_MAXZ), its
   * height span and its far; its home zones are found now (it moves) and written to CB_HOME.
   * The caller updates the bounds in place each frame (personRecord), so nothing is boxed.
   */
  pointVisible(rec: Float64Array, o: number): boolean {
    const minX = rec[o + CB_MINX];
    const maxX = rec[o + CB_MAXX];
    const minZ = rec[o + CB_MINZ];
    const maxZ = rec[o + CB_MAXZ];
    let home = 0;
    for (let i = 0; i < this.zones.length; i++) {
      const rs = this.zones[i].rects;
      for (let k = 0; k < rs.length; k++) {
        const q = rs[k];
        if (maxX >= q.minX && minX <= q.maxX && maxZ >= q.minZ && minZ <= q.maxZ) home |= 1 << i;
      }
    }
    if (!home) home = ~0; // somewhere no zone covers: never culled by zones, only by distance
    rec[o + CB_HOME] = home;
    return this.boxVisible(rec, o);
  }

  /** A person (a box of half-size `r` round x, z, 1.9 m tall from y), home zones found now; `far` overrides. (Setup and tests.) */
  visiblePoint(x: number, z: number, r: number, y = 0, far = this.far): boolean {
    personRecord(this.scratch, 0, x, z, r, y, far);
    return this.pointVisible(this.scratch, 0);
  }
}

/** Write a person's box (half-size r round x, z, 1.9 m tall from y) and far into the record at `o`. */
export function personRecord(rec: Float64Array, o: number, x: number, z: number, r: number, y: number, far: number): void {
  rec[o + CB_MINX] = x - r;
  rec[o + CB_MAXX] = x + r;
  rec[o + CB_MINZ] = z - r;
  rec[o + CB_MAXZ] = z + r;
  rec[o + CB_MINY] = y;
  rec[o + CB_MAXY] = y + 1.9;
  rec[o + CB_FAR] = far;
}

/**
 * Does any part of the record's box, beyond the portal's line as seen from the eye, project
 * onto the portal's span? (The eye must be on the other side of the line.)
 */
function seenThrough(e: Float64Array, p: ViewPortal, rec: Float64Array, o: number): boolean {
  const ex = e[E_X];
  const ez = e[E_Z];
  const pz = p.z;
  if (ez === pz) return true;
  const minX = rec[o + CB_MINX];
  const maxX = rec[o + CB_MAXX];
  // clip the box to the far side of the line
  let z0 = rec[o + CB_MINZ];
  let z1 = rec[o + CB_MAXZ];
  if (ez > pz) z1 = Math.min(z1, pz);
  else z0 = Math.max(z0, pz);
  if (z0 > z1) return false;
  // project the clipped box's corners onto z = pz from the eye
  let lo = Infinity;
  let hi = -Infinity;
  for (let c = 0; c < 4; c++) {
    const cx = c & 1 ? maxX : minX;
    const cz = c & 2 ? z1 : z0;
    const den = cz - ez;
    if (den === 0) return true;
    const x = ex + (cx - ex) * ((pz - ez) / den);
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return hi >= p.x1 && lo <= p.x2;
}
