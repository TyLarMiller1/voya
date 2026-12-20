/**
 * Doors against bodies, on the floor plan (pure, no three.js: tests/p1Physics.test.ts).
 *
 * The flat's doors (FlatScene.addDoor / setDoor) swing about a vertical hinge: the slab runs from
 * the hinge along (cos yaw, -sin yaw) in the game's x/z, yaw = closed + sign * deg, `width` long,
 * `thick` deep. A body is a set of circles on the floor plan (a pelvis, a knee, a shoulder, a
 * head: whatever a pose puts in the leaf's reach). A leaf that sweeps through a circle is a door
 * going through someone (the owner's P.1 playtest: "the door goes through Leah's mom and the
 * eater when they close it"): `sweepClearance` samples a swing and returns the worst clearance
 * (negative = inside the body), so a staging change that puts anyone in a door's way fails a test.
 *
 * Also a walked or dragged path through a door frame (`frameClearance`): the body's circle along
 * the path against the frame's two jambs.
 *
 * Unreal: the same check is a sweep of the door's collision against the cast's capsules in the
 * Level Sequence's editor validation (or simply the physics asset at runtime).
 */

/** A hinged leaf on the floor plan (game frame: x right, z toward the viewer; degrees). */
export interface LeafPlan {
  hx: number;
  hz: number;
  /** The shut yaw (deg), as the door mark's yaw. */
  closed: number;
  /** +1 / -1: which way it opens (FLAT_DOORS sign). */
  sign: number;
  width: number;
  /** The slab's depth (m); the kit's leaves are 0.04. */
  thick: number;
}

/** A body part's footprint on the floor plan: centre and radius (m). */
export interface BodyCircle {
  x: number;
  z: number;
  r: number;
  /** A name for the report (e.g. "mother knee"). */
  name?: string;
}

const D2R = Math.PI / 180;

/**
 * The leaf of a door mark: the hinge from the shut slab's base centre (`at`) and yaw, as
 * FlatScene.addDoor places it (pivot = centre - (cos closed, -sin closed) * width / 2).
 */
export function leafFromMark(at: readonly [number, number, number], yawDeg: number, sign: number, width: number, thick = 0.04): LeafPlan {
  const c = yawDeg * D2R;
  return { hx: at[0] - (Math.cos(c) * width) / 2, hz: at[2] + (Math.sin(c) * width) / 2, closed: yawDeg, sign, width, thick };
}

/** The leaf's free edge at `deg` open: [x, z]. */
export function leafTip(l: LeafPlan, deg: number): [number, number] {
  const y = (l.closed + l.sign * deg) * D2R;
  return [l.hx + Math.cos(y) * l.width, l.hz - Math.sin(y) * l.width];
}

/** Distance from (px, pz) to the segment a-b. */
export function segDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const L = dx * dx + dz * dz;
  let u = L > 0 ? ((px - ax) * dx + (pz - az) * dz) / L : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const qx = ax + dx * u - px;
  const qz = az + dz * u - pz;
  return Math.sqrt(qx * qx + qz * qz);
}

/** Clearance (m) between the leaf at `deg` and a body circle: < 0 the slab is inside it. */
export function leafClearance(l: LeafPlan, deg: number, c: BodyCircle): number {
  const [tx, tz] = leafTip(l, deg);
  return segDistance(c.x, c.z, l.hx, l.hz, tx, tz) - c.r - l.thick / 2;
}

/** The worst clearance over a swing from `from` to `to` degrees (sampled every `step` deg), and where. */
export function sweepClearance(l: LeafPlan, from: number, to: number, bodies: readonly BodyCircle[], step = 1): { clearance: number; deg: number; body: string } {
  let worst = Infinity;
  let at = from;
  let who = '';
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / step));
  for (let i = 0; i <= n; i++) {
    const deg = from + ((to - from) * i) / n;
    for (let j = 0; j < bodies.length; j++) {
      const k = leafClearance(l, deg, bodies[j]);
      if (k < worst) {
        worst = k;
        at = deg;
        who = bodies[j].name ?? `#${j}`;
      }
    }
  }
  return { clearance: worst, deg: at, body: who };
}

/**
 * A pose's body circles at a mark: `parts` in the model's own frame (x its left, z its front, as
 * three.js loads the kit: Blender -Y forward is +Z) turned by the model's yaw (deg, as
 * `rotation.y`) and moved to (x, z).
 */
export function placeBody(x: number, z: number, yawDeg: number, parts: readonly BodyCircle[]): BodyCircle[] {
  const y = yawDeg * D2R;
  const c = Math.cos(y);
  const s = Math.sin(y);
  const out: BodyCircle[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    // rotation about +Y by y: x' = x cos + z sin, z' = -x sin + z cos
    out.push({ x: x + p.x * c + p.z * s, z: z - p.x * s + p.z * c, r: p.r, name: p.name });
  }
  return out;
}

/**
 * A body of radius `r` walked or dragged along `points` ([x, y, z] as scenes.json paths) through
 * a door frame whose opening runs from (ax, az) to (bx, bz) (the two jambs' inner faces): the
 * worst clearance to either jamb edge wherever the body overlaps the frame's line inside the
 * opening (negative where it overlaps the wall past either jamb), sampled every 2 cm. Infinity when
 * the path never comes within `r` of the line.
 */
export function frameClearance(points: readonly (readonly number[])[], r: number, ax: number, az: number, bx: number, bz: number): number {
  let worst = Infinity;
  const fx = bx - ax;
  const fz = bz - az;
  const side = (x: number, z: number): number => fx * (z - az) - fz * (x - ax);
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1];
    const q = points[i];
    const len = Math.hypot(q[0] - p[0], q[2] - p[2]);
    const n = Math.max(1, Math.ceil(len / 0.02));
    for (let k = 0; k <= n; k++) {
      const x = p[0] + ((q[0] - p[0]) * k) / n;
      const z = p[2] + ((q[2] - p[2]) * k) / n;
      // only near the frame's line: within the body's radius of it, inside the opening's span
      const L = Math.hypot(fx, fz);
      const off = Math.abs(side(x, z)) / L;
      if (off > r) continue;
      const u = ((x - ax) * fx + (z - az) * fz) / (L * L);
      if (u < -0.5 || u > 1.5) continue;
      // inside the opening: clear of both jamb edges; past either end of it the body is in the wall
      const inside = u >= 0 && u <= 1;
      const c = inside ? Math.min(Math.hypot(x - ax, z - az), Math.hypot(x - bx, z - bz)) - r : off - r;
      if (c < worst) worst = c;
    }
  }
  return worst;
}
