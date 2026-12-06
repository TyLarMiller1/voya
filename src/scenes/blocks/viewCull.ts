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
 * from both. Pure and allocation-free per test.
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

const touches = (b: XZBox, r: XZBox) => b.maxX >= r.minX && b.minX <= r.maxX && b.maxZ >= r.minZ && b.minZ <= r.maxZ;

export class ViewCuller {
  private readonly zoneIdx = new Map<string, number>();
  /** Per portal: the zone index on its -z side and on its +z side, found once. */
  private readonly sides: { neg: number; pos: number }[] = [];
  /** The zone of the eye at the last setEye (-1 = none: draw everything in range). */
  private eyeZone = -1;
  private ex = 0;
  private ey = 0;
  private ez = 0;
  private fx = 0;
  private fy = 0;
  private fz = -1;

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

  /** Where the eye is this frame and where it looks (unit vector). */
  setEye(x: number, y: number, z: number, fx: number, fy: number, fz: number): void {
    this.ex = x;
    this.ey = y;
    this.ez = z;
    this.fx = fx;
    this.fy = fy;
    this.fz = fz;
    this.eyeZone = this.zoneAt(x, z);
  }

  /** Nearest view depth of a box (a linear function: its minimum is at a corner). */
  depthOf(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number): number {
    const dx = (this.fx >= 0 ? minX : maxX) - this.ex;
    const dy = (this.fy >= 0 ? minY : maxY) - this.ey;
    const dz = (this.fz >= 0 ? minZ : maxZ) - this.ez;
    return dx * this.fx + dy * this.fy + dz * this.fz;
  }

  /** Is a box (its home mask, its height span) drawn from the eye set last? */
  visible(minX: number, maxX: number, minZ: number, maxZ: number, home: number, minY = 0, maxY = 14, far = this.far): boolean {
    if (this.depthOf(minX, maxX, minY, maxY, minZ, maxZ) > far) return false;
    const ex = this.ex;
    const ez = this.ez;
    const zi = this.eyeZone;
    if (zi < 0 || home & (1 << zi)) return true;
    for (let i = 0; i < this.portals.length; i++) {
      const s = this.sides[i];
      const p = this.portals[i];
      let other: number;
      if (s.neg === zi) other = s.pos;
      else if (s.pos === zi) other = s.neg;
      else continue;
      if (other < 0 || !(home & (1 << other))) continue;
      if (seenThrough(ex, ez, p, minX, maxX, minZ, maxZ)) return true;
    }
    return false;
  }

  /** A person (a box of half-size `r` round x, z, 1.9 m tall from y), home zones found now; `far` overrides. */
  visiblePoint(x: number, z: number, r: number, y = 0, far = this.far): boolean {
    let home = 0;
    for (let i = 0; i < this.zones.length; i++) {
      const rs = this.zones[i].rects;
      for (let k = 0; k < rs.length; k++) {
        const q = rs[k];
        if (x + r >= q.minX && x - r <= q.maxX && z + r >= q.minZ && z - r <= q.maxZ) home |= 1 << i;
      }
    }
    if (!home) home = ~0; // somewhere no zone covers: never culled by zones, only by distance
    return this.visible(x - r, x + r, z - r, z + r, home, y, y + 1.9, far);
  }
}

/**
 * Does any part of the box, beyond the portal's line as seen from the eye, project onto
 * the portal's span? (The eye must be on the other side of the line.)
 */
function seenThrough(ex: number, ez: number, p: ViewPortal, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const pz = p.z;
  if (ez === pz) return true;
  // clip the box to the far side of the line
  let z0 = minZ;
  let z1 = maxZ;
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
