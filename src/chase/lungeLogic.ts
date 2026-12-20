/**
 * The eater's lunge as a body (2.7's near misses), pure and allocation-free (unit-tested in
 * tests/lungeLogic.test.ts). ChaseMind runs one while it lunges; ChaseSystem turns it into the
 * world (its feet off the path, its height, its turn) and gives it the set's solids (LungeWorld).
 *
 * The owner's note on the old near miss: "when the eater jumps at you your escape isn't obvious.
 * Kinda seems like hes got you and all of a sudden your free." The old one was a surge along the
 * path that stopped 1.35 m short of her for no reason she could see. This one is a body with
 * momentum, and every miss has a cause in the picture:
 *
 *  - gather (`chaseLungeGather` s): it gathers itself low, still coming at its speed.
 *  - air (`chaseLungeAir` s): it springs. The leap is aimed past where she will be when it comes
 *    down, `chaseLungePast` m on beyond her shoulder and `wide` m to her side (it throws itself at
 *    her back; she is not where it meant her to be, and it overshoots), at most
 *    `chaseLungeSpeed` m/s: a ballistic arc (g), its horizontal velocity carried whole. Nothing
 *    steers it once it is off the ground. So the miss happens beside and ahead of her, in her
 *    view: she sees what it struck.
 *  - The cause, chosen at the gather from what is ahead of her (ChaseSystem's probe of the set):
 *     'slam': a solid 2 to `chaseLungeReach` m ahead of where she will be, within ~22 deg of her
 *             running line (a car, a lamp post, the fence, a barrier, a wall): the leap is aimed
 *             into it (the aim's `past` and `wide`) and carries it into that thing, in her view. The sweep
 *             (LungeWorld.sweep: its body's width at knee and chest height, never through a
 *             solid) stops it at the face; it rebounds `chaseLungeRebound` of its speed and drops
 *             at its foot.
 *     'skid': open wet road: it lands past her shoulder and its feet go out from under it; it
 *             slides on with the speed it carried, the road taking `chaseLungeGrip` x g off it a
 *             second, turned broadside (`chaseLungeSpin` deg/s up to SPIN_MAX), into whatever is in
 *             the way (then a slam).
 *     'tear': as a skid, but its claws close on her coat on the way past (her look tugged back,
 *             her stride checked, a rip) and the coat tears free: the scene plays her side.
 *  - down (`chaseLungeDown` s): on the road at the foot of what it hit, scrabbling for grip.
 *  - rise (`chaseLungeRise` s): up onto all fours, turned back to her; then the chase again from
 *    where its body lies (ChaseMind takes its progress back from the body; the side offset `w`
 *    eases back onto the path at `chaseLungeRejoin` m/s while it runs), from a standstill: its
 *    speed builds at `chaseLungeAccel` m/s^2 (no instant rubber band out of a fall), and the next
 *    lunge waits `chaseLungeCooldown` s from here.
 *  - It springs only at a back running from it (her speed along the path over `chaseLungeFlee`
 *    m/s): standing still, it does not need to; it walks up and takes her.
 *  - It only springs when the leap can reach her: the speed the arc needs (her gap, her speed over
 *    the leap, `chaseLungePast`) within `chaseLungeSpeed` (leapSpeed).
 *
 * The time it costs (the slide, the slam, the scramble) is the gap she runs into. The frame is the
 * path's: `s` along it (m), `w` across it (m, + to the left of the way it runs), `y` its height
 * over the road (m). Unreal: a lunge task on the eater's controller: a Launch Character with the
 * computed velocity, the Character Movement's falling physics, a sweep (capsule) that ends it
 * on a blocking hit, Braking Friction set from the grip for the slide; the takes as montages.
 */

/** Gravity (m/s^2). */
export const G = 9.81;
/** The skid turns it broadside at most this far (rad, ~80 deg) from the way it slides. */
export const SPIN_MAX = 1.4;
/** Under this speed (m/s) a slide has stopped: it is down. */
export const SLIDE_STOP = 0.45;
/** The slam's crumple before it lies scrabbling (s). */
export const SLAM_SECONDS = 0.28;
/** A slam at this speed (m/s) floors it for `chaseLungeDown`; slower, less; harder, up to SLAM_FLOOR_MAX times. */
export const SLAM_FULL = 7;
export const SLAM_FLOOR_MAX = 1.4;
/** The share of its sideways speed it keeps through the landing (its hands take the rest), and of its speed along the way (it lands hard, half folding). */
export const LAND_SIDE_KEEP = 0.35;
export const LAND_FORWARD_KEEP = 0.6;
/** It veers this far (m) off her line toward its side over the gather, so the straight leap passes her shoulder clear of her. */
export const GATHER_VEER = 0.55;
/** It stops this far (m) short of a solid's face (its body's half-width at the shoulder). */
export const BODY_RADIUS = 0.42;

/** The design numbers it runs on (CHASE_DEFAULTS rows of the same names). */
export interface LungeTuning {
  chaseLungeGather: number;
  chaseLungeAir: number;
  chaseLungeSpeed: number;
  chaseLungePast: number;
  chaseLungeWide: number;
  chaseLungeGrip: number;
  chaseLungeSpin: number;
  chaseLungeRebound: number;
  chaseLungeDown: number;
  chaseLungeRise: number;
  chaseLungeRejoin: number;
  chaseLungeReach: number;
  chaseLungeAccel: number;
  chaseLungeFlee: number;
}

export const LUNGE_DEFAULTS: LungeTuning = {
  chaseLungeGather: 0.16,
  chaseLungeAir: 0.7,
  chaseLungeSpeed: 14,
  chaseLungePast: 2.2,
  chaseLungeWide: 1.1,
  chaseLungeGrip: 0.9,
  chaseLungeSpin: 150,
  chaseLungeRebound: 0.22,
  chaseLungeDown: 0.8,
  chaseLungeRise: 0.55,
  chaseLungeRejoin: 1.6,
  chaseLungeReach: 7,
  chaseLungeAccel: 5,
  chaseLungeFlee: 3,
};

export type LungeCause = 'slam' | 'skid' | 'tear';
export type LungePhase = 'none' | 'gather' | 'air' | 'slide' | 'slam' | 'down' | 'rise';

/** What happened in the last step (bits; several can in one frame). */
export const LUNGE_START = 1;
export const LUNGE_LEAP = 2;
/** The claws come down beside her (the landing, or the slam if it hit first): the miss. */
export const LUNGE_STRIKE = 4;
/** Its body hits a solid. */
export const LUNGE_SLAM = 8;
/** It lies on the road (the slide stopped, or the slam crumpled). */
export const LUNGE_DOWN = 16;
export const LUNGE_RISE = 32;
export const LUNGE_DONE = 64;

/**
 * The set's solids for a lunge, in the path's frame (ChaseSystem: path points, the collision
 * world's boxes). `sweep` is its body moving from (s0, w0) to (s1, w1): the share of the way it
 * gets before a solid (0..1), or -1 when the way is clear; the solid's face stops it BODY_RADIUS
 * short.
 */
export interface LungeWorld {
  sweep(s0: number, w0: number, s1: number, w1: number): number;
}

/** The choice of what it will miss her on (ChaseSystem's probe), read by LungeBody.spring. */
export interface LungeAim {
  cause: LungeCause;
  /** +1: past her left (w +), -1: her right. */
  side: number;
  /** How far to her side it comes down (m, >= 0). */
  wide: number;
  /**
   * How far past where she will be it comes down (m along the path); absent or < 0: `chaseLungePast`.
   * A crash aimed at a solid ahead of her sets it (ChaseSystem's `aim()`), so it meets the solid in her view.
   */
  past?: number;
}

/**
 * The body of one lunge. `start()` at the gather; `step()` each frame with her progress and
 * offset and her speed along the path; read `s`, `w`, `y`, `heading` (rad, in the path frame: 0
 * runs along +s, + turns toward +w), `spin` (the skid's broadside turn, rad), `phase`, `t`
 * (s into the phase), `events` (bits of the last step), `impact` (its speed into a solid, m/s).
 */
export class LungeBody {
  phase: LungePhase = 'none';
  cause: LungeCause = 'skid';
  side = 1;
  wide = 0;
  /** The leap's aim past her (m along the path); < 0: `chaseLungePast`. */
  past = -1;
  s = 0;
  w = 0;
  y = 0;
  vs = 0;
  vw = 0;
  vy = 0;
  t = 0;
  /** Seconds since the gather began. */
  total = 0;
  heading = 0;
  spin = 0;
  events = 0;
  impact = 0;
  /** The strike has happened this lunge. */
  struck = false;
  /** It hit a solid this lunge. */
  slammed = false;
  /** The share of its speed it rebounds off a solid (the tuning's, set each step). */
  private rebound = LUNGE_DEFAULTS.chaseLungeRebound;

  get active(): boolean {
    return this.phase !== 'none';
  }

  /** On the ground and out of it (slid, slammed, down or rising): her window. */
  get grounded(): boolean {
    return this.phase === 'slide' || this.phase === 'slam' || this.phase === 'down' || this.phase === 'rise';
  }

  reset(): void {
    this.phase = 'none';
    this.events = 0;
    this.t = this.total = 0;
    this.y = this.vy = 0;
    this.spin = 0;
    this.impact = 0;
    this.struck = this.slammed = false;
  }

  /** The gather: at (s, w), coming at `speed` m/s along the path. */
  start(s: number, w: number, speed: number, aim: LungeAim): void {
    this.reset();
    this.phase = 'gather';
    this.cause = aim.cause;
    this.side = aim.side >= 0 ? 1 : -1;
    this.wide = Math.max(0, aim.wide);
    this.past = aim.past !== undefined && aim.past >= 0 ? aim.past : -1;
    this.s = s;
    this.w = w;
    this.vs = Math.max(0, speed);
    this.vw = 0;
    this.heading = 0;
    this.events = LUNGE_START;
  }

  /**
   * One frame: her progress `herS`, offset `herW`, speed along the path `herV` (m/s), the set's
   * solids (`world`, null: open ground everywhere).
   */
  step(dt: number, herS: number, herW: number, herV: number, T: LungeTuning, world: LungeWorld | null): void {
    this.events = 0;
    if (this.phase === 'none' || !(dt > 0)) return;
    this.rebound = T.chaseLungeRebound >= 0 ? T.chaseLungeRebound : 0;
    this.t += dt;
    this.total += dt;
    switch (this.phase) {
      case 'gather': {
        // low and gathering, still coming (a little slower: the weight going down into its haunches),
        // veering off her line to the side it will pass her on (its leap comes past her shoulder, never through her)
        this.vw = (this.side * GATHER_VEER) / Math.max(0.05, T.chaseLungeGather);
        this.move(dt * 0.85, world);
        if (this.phase === 'gather' && this.t >= T.chaseLungeGather) this.spring(herS, herW, herV, T);
        break;
      }
      case 'air': {
        this.vy -= G * dt;
        this.y += this.vy * dt;
        this.move(dt, world);
        if (this.phase !== 'air') break;
        if (this.y <= 0 && this.vy < 0) {
          this.y = 0;
          this.vy = 0;
          // the hands hit the road first: most of the sideways throw is taken there, the rest slides on
          this.vw *= LAND_SIDE_KEEP;
          this.vs *= LAND_FORWARD_KEEP;
          this.enter('slide');
          this.strike();
        }
        break;
      }
      case 'slide': {
        this.friction(dt, T);
        // a skid turns it broadside (the way it is thrown), its claws scrabbling at the road
        this.spin = Math.min(SPIN_MAX, this.spin + ((T.chaseLungeSpin * Math.PI) / 180) * dt);
        this.move(dt, world);
        if (this.phase === 'slide' && Math.hypot(this.vs, this.vw) < SLIDE_STOP) this.down();
        break;
      }
      case 'slam': {
        if (this.y > 0) {
          this.vy -= G * dt;
          this.y = Math.max(0, this.y + this.vy * dt);
        }
        this.friction(dt, T);
        this.move(dt, null);
        if (this.t >= SLAM_SECONDS && this.y <= 0) this.down();
        break;
      }
      case 'down': {
        this.friction(dt, T);
        this.move(dt, null);
        if (this.t >= this.downFor(T)) {
          this.vs = this.vw = 0;
          this.enter('rise');
          this.events |= LUNGE_RISE;
        }
        break;
      }
      case 'rise': {
        // up and turned back toward her (the heading eases round to her)
        const want = Math.atan2(herW - this.w, herS - this.s);
        this.heading += wrapPi(want - this.heading) * Math.min(1, dt * 6);
        this.spin *= Math.max(0, 1 - dt * 5);
        if (this.t >= T.chaseLungeRise) {
          this.phase = 'none';
          this.events |= LUNGE_DONE;
        }
        break;
      }
    }
  }

  /**
   * How long it lies (s): `chaseLungeDown` after a skid; after a slam, by how hard it hit (a bump
   * at a walk is shaken off at a quarter of it, a full-tilt crash floors it up to SLAM_FLOOR_MAX
   * times as long: SLAM_FULL m/s is the leap's own speed).
   */
  downFor(T: LungeTuning): number {
    if (!this.slammed) return T.chaseLungeDown;
    const k = this.impact / SLAM_FULL;
    return T.chaseLungeDown * (k < 0.25 ? 0.25 : k > SLAM_FLOOR_MAX ? SLAM_FLOOR_MAX : k);
  }

  private enter(p: LungePhase): void {
    this.phase = p;
    this.t = 0;
  }

  private strike(): void {
    if (this.struck) return;
    this.struck = true;
    this.events |= LUNGE_STRIKE;
  }

  private down(): void {
    this.vs *= 0.3;
    this.vw *= 0.3;
    this.enter('down');
    this.events |= LUNGE_DOWN;
  }

  /** The spring: velocity for an arc that comes down `past` beyond her shoulder, `wide` to her side. */
  private spring(herS: number, herW: number, herV: number, T: LungeTuning): void {
    const A = Math.max(0.1, T.chaseLungeAir);
    const sL = herS + Math.max(0, herV) * A + (this.past >= 0 ? this.past : T.chaseLungePast);
    const wL = herW + this.side * this.wide;
    // never slower than it came, never faster than it can throw itself
    const vs = Math.min(T.chaseLungeSpeed, Math.max(this.vs, (sL - this.s) / A));
    let vw = (wL - this.w) / A;
    const vwMax = T.chaseLungeSpeed * 0.6;
    vw = vw < -vwMax ? -vwMax : vw > vwMax ? vwMax : vw;
    this.vs = vs;
    this.vw = vw;
    this.vy = (G * A) / 2;
    this.heading = Math.atan2(vw, vs);
    this.enter('air');
    this.events |= LUNGE_LEAP;
  }

  /** The road's grip on a sliding body: its speed falls by grip x g a second. */
  private friction(dt: number, T: LungeTuning): void {
    const v = Math.hypot(this.vs, this.vw);
    if (v < 1e-6) return;
    const k = Math.max(0, v - T.chaseLungeGrip * G * dt) / v;
    this.vs *= k;
    this.vw *= k;
  }

  /** Move by its velocity; a solid on the way stops it at the face: the slam. */
  private move(dt: number, world: LungeWorld | null): void {
    const s1 = this.s + this.vs * dt;
    const w1 = this.w + this.vw * dt;
    const f = world ? world.sweep(this.s, this.w, s1, w1) : -1;
    if (f < 0) {
      this.s = s1;
      this.w = w1;
      return;
    }
    this.s += (s1 - this.s) * f;
    this.w += (w1 - this.w) * f;
    if (this.phase === 'slam' || this.phase === 'down' || this.phase === 'rise') {
      this.vs = this.vw = 0;
      return;
    }
    // the hit: its speed into the solid, a rebound off it, and it drops at its foot
    this.impact = Math.hypot(this.vs, this.vw);
    this.vs *= -this.rebound;
    this.vw *= -this.rebound;
    if (this.vy > 0) this.vy = 0;
    this.slammed = true;
    this.enter('slam');
    this.events |= LUNGE_SLAM;
    this.strike();
  }
}

/** The horizontal speed (m/s) a leap needs from `gap` m behind her, her moving at `herV` m/s. */
export function leapSpeed(gap: number, herV: number, T: Pick<LungeTuning, 'chaseLungeAir' | 'chaseLungePast'>): number {
  const A = Math.max(0.1, T.chaseLungeAir);
  return (gap + Math.max(0, herV) * A + T.chaseLungePast) / A;
}

/** An angle wrapped to [-pi, pi). */
export function wrapPi(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t < 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/**
 * Where it may not start a lunge: path stretches (pairs [a, b] in m) round the points that leave
 * the road (the path's arcs over the lot wall and the heap: more than `lift` m over the first
 * point's ground): from `reach` m before such a point (a lunge covers that much road ahead of
 * where it starts) to `past` m after it (a lunge needs flat road under the whole of it).
 */
export function lungeBlocks(pointsY: readonly number[], pointsS: readonly number[], lift = 0.4, reach = 2, past = 3): number[] {
  const out: number[] = [];
  const base = pointsY.length ? pointsY[0] : 0;
  for (let i = 0; i < pointsY.length; i++) {
    if (pointsY[i] - base <= lift) continue;
    out.push(pointsS[i] - reach, pointsS[i] + past);
  }
  return out;
}

/** Is `s` inside one of the blocked stretches? */
export function lungeBlocked(blocks: readonly number[] | undefined, s: number): boolean {
  if (!blocks) return false;
  for (let i = 0; i + 1 < blocks.length; i += 2) if (s >= blocks[i] && s <= blocks[i + 1]) return true;
  return false;
}
