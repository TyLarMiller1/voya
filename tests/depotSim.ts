/**
 * Depot Nine played without a picture: the real StealthSystem over the set's real colliders (the
 * UCX_ hulls of its GLBs) and scenes.json's watch, with Leah driven along a route by a small bot.
 * tests/depotStealth.test.ts uses it to say how often a careful, a first-time and a running player
 * are caught, and that the way through is there whatever the guards' phase.
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CollisionWorld } from '../src/core/Collision';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import { Flags } from '../src/core/Flags';
import { deltaDeg, yawToward } from '../src/stealth/stealthLogic';
import { StealthSystem } from '../src/stealth/StealthSystem';
import type { GameData } from '../src/data/validate';

type V2 = readonly [number, number];
export type Pace = 'walk' | 'crouch' | 'run' | 'creep';
/** One leg of a route: where to, how, what the dampener does as it starts, how long to stand first, and a rule to wait for. */
export interface Leg {
  to: V2;
  pace?: Pace;
  damp?: boolean;
  wait?: number;
  until?: (sim: DepotSim) => boolean;
  /** Another way, taken after an odd number of catches (what failed is not tried twice running). */
  alt?: V2;
  /** Saves here on arrival (the hall's and the office's checkpoints). */
  save?: string;
}

const SPEED: Record<Pace, number> = { walk: 1.7, creep: 1.05, crouch: 1.05, run: 4.7 };
const DT = 1 / 30;
const RADIUS = 0.3;

/** Anything: called, read or awaited, it does nothing. */
const nothing: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : nothing),
  apply: () => nothing,
});

function ucxBoxes(file: string): { lo: number[]; hi: number[] }[] {
  const b = readFileSync(file);
  const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  const out: { lo: number[]; hi: number[] }[] = [];
  for (const n of g.nodes ?? []) {
    if (!n.name?.startsWith('UCX_') || n.mesh === undefined) continue;
    const a = g.accessors[g.meshes[n.mesh].primitives[0].attributes.POSITION];
    const t = n.translation ?? [0, 0, 0];
    out.push({ lo: a.min.map((v: number, i: number) => v + t[i]), hi: a.max.map((v: number, i: number) => v + t[i]) });
  }
  return out;
}

/** The set's colliders, hinged doors left open (the office's is, once she has opened it). */
export function depotWorld(data: GameData): CollisionWorld {
  const c = new CollisionWorld();
  const cache = new Map<string, ReturnType<typeof ucxBoxes>>();
  for (const p of data.sets!.sets.depot_nine.placements) {
    if (p.collide === false || p.name === 'office_door' || p.name === 'locker_peter') continue;
    const src = data.assets.assets[p.asset]?.src;
    if (!src) continue;
    let hulls = cache.get(src);
    if (!hulls) cache.set(src, (hulls = ucxBoxes(`public/assets/${src}`)));
    const rot = THREE.MathUtils.degToRad(p.rotY ?? 0);
    for (const h of hulls) {
      const m = new THREE.Vector3((h.lo[0] + h.hi[0]) / 2, 0, (h.lo[2] + h.hi[2]) / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
      const x = p.pos[0] + m.x;
      const z = p.pos[2] + m.z;
      const hx = (h.hi[0] - h.lo[0]) / 2;
      const hz = (h.hi[2] - h.lo[2]) / 2;
      c.addBox({
        min: new THREE.Vector3(x - hx, p.pos[1] + h.lo[1], z - hz),
        max: new THREE.Vector3(x + hx, p.pos[1] + h.hi[1], z + hz),
        rotY: rot,
        seeThrough: /fence/.test(p.asset),
      });
    }
  }
  return c;
}

/** Where she can walk, 20 cm cells: distance fields to a target, so a bot finds its way round the racks. */
class Nav {
  readonly nx = 205;
  readonly nz = 135;
  readonly free: Uint8Array;
  private readonly fields = new Map<number, Float32Array>();
  constructor(world: CollisionWorld) {
    this.free = new Uint8Array(this.nx * this.nz);
    const p = new THREE.Vector3();
    for (let j = 0; j < this.nz; j++)
      for (let i = 0; i < this.nx; i++) {
        p.set(this.x(i), 0, this.z(j));
        const inside = p.x > -1.7 && p.x < 37.7 && p.z < -0.35 && p.z > -25.7;
        this.free[j * this.nx + i] = inside && !world.resolveCircle(p, 0.33, 0, 1.7, 0.35) ? 1 : 0;
      }
  }
  x(i: number): number {
    return -2.4 + i * 0.2;
  }
  z(j: number): number {
    return -26.4 + j * 0.2;
  }
  cell(x: number, z: number): number {
    const i0 = Math.round((x + 2.4) / 0.2);
    const j0 = Math.round((z + 26.4) / 0.2);
    let best = j0 * this.nx + i0;
    let bd = Infinity;
    for (let dj = -4; dj <= 4; dj++)
      for (let di = -4; di <= 4; di++) {
        const k = (j0 + dj) * this.nx + i0 + di;
        const d = Math.hypot(this.x(i0 + di) - x, this.z(j0 + dj) - z);
        if (this.free[k] && d < bd) {
          bd = d;
          best = k;
        }
      }
    return best;
  }
  /** Cells away from `to`, everywhere. */
  field(to: number): Float32Array {
    let f = this.fields.get(to);
    if (f) return f;
    f = new Float32Array(this.nx * this.nz).fill(Infinity);
    f[to] = 0;
    const q = [to];
    for (let h = 0; h < q.length; h++) {
      const k = q[h];
      for (const d of [1, -1, this.nx, -this.nx]) {
        const n = k + d;
        if (this.free[n] && f[n] === Infinity) {
          f[n] = f[k] + 1;
          q.push(n);
        }
      }
    }
    this.fields.set(to, f);
    return f;
  }
  /** The next point to head for from (x, z) toward `to`: a few cells down the field. */
  toward(x: number, z: number, to: V2): V2 {
    const f = this.field(this.cell(to[0], to[1]));
    let k = this.cell(x, z);
    for (let s = 0; s < 3; s++) {
      let b = k;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const n = k + dj * this.nx + di;
          if (this.free[n] && this.free[k + di] && this.free[k + dj * this.nx] && f[n] < f[b]) b = n;
        }
      if (b === k) return to;
      k = b;
    }
    return [this.x(k % this.nx), this.z(Math.floor(k / this.nx))];
  }
  /** The nearest spot to (x, z) that `ok` accepts, within `max` cells of walking. */
  nearest(x: number, z: number, ok: (x: number, z: number) => boolean, max = 40): V2 | null {
    const s = this.cell(x, z);
    const seen = new Map<number, number>([[s, 0]]);
    const q = [s];
    for (let h = 0; h < q.length; h++) {
      const k = q[h];
      const px = this.x(k % this.nx);
      const pz = this.z(Math.floor(k / this.nx));
      if (ok(px, pz)) return [px, pz];
      const n0 = seen.get(k)!;
      if (n0 >= max) continue;
      for (const d of [1, -1, this.nx, -this.nx])
        if (this.free[k + d] && !seen.has(k + d)) {
          seen.set(k + d, n0 + 1);
          q.push(k + d);
        }
    }
    return null;
  }
}
const navs = new WeakMap<CollisionWorld, Nav>();
function navOf(w: CollisionWorld): Nav {
  let n = navs.get(w);
  if (!n) navs.set(w, (n = new Nav(w)));
  return n;
}

export interface Run {
  caught: string[];
  finished: boolean;
  seconds: number;
  /** The highest any watcher's meter stood, and how often one turned suspicious. */
  peak: number;
  suspicions: number;
  flat: number;
  /** The leg it was on when it ended. */
  leg: number;
}

export class DepotSim {
  readonly st = new StealthSystem();
  readonly pos = new THREE.Vector3();
  readonly eye = new THREE.PerspectiveCamera();
  crouched = false;
  moving = false;
  t = 0;
  spawn = 'default';
  caughtBy = '';
  suspicions = 0;
  flat = 0;
  readonly nav: Nav;
  private readonly ctx: GameContext;
  private readonly player;

  constructor(readonly data: GameData, readonly world: CollisionWorld) {
    this.nav = navOf(world);
    const events = new EventBus<GameEvents>();
    const flags = new Flags(events);
    flags.set('2_6_watch', true);
    flags.set('2_5_has_dampener', true);
    events.on('stealth:spotted', ({ id }) => (this.caughtBy = id));
    events.on('stealth:state', ({ state }) => {
      if (state === 'suspicious') this.suspicions++;
    });
    events.on('dampener:power', ({ empty }) => {
      if (empty) this.flat++;
    });
    this.player = { position: this.pos, camera: this.eye, state: { crouched: false, running: false, moving: false }, arms: nothing };
    this.ctx = {
      state: 'playing', flags, events, data, player: this.player, activeCamera: this.eye,
      settings: { get: () => false }, input: { wasPressed: () => false, lock: () => {}, unlock: () => {} },
      assets: { getModel: () => new THREE.Group() },
      audio: nothing, hud: nothing, suit: nothing, renderer: nothing, fade: nothing, save: nothing, scenes: nothing,
    } as unknown as GameContext;
    this.st.init(this.ctx);
    this.restart('default');
  }

  restart(spawn: string): void {
    const def = this.data.scenes.scenes['2_6'];
    this.spawn = spawn;
    this.caughtBy = '';
    this.st.setDampener(false);
    if (this.st.watchers.length) this.st.resetWatch(spawn);
    else this.st.prepareScene({ id: '2_6', def, collision: this.world, scene: new THREE.Scene() } as unknown as GameScene);
    const p = def.spawns![spawn].pos;
    this.pos.set(p[0], p[1], p[2]);
    this.crouched = this.moving = false;
  }

  /** One frame standing (dir null) or moving toward a point. True when it is there. */
  frame(to: V2 | null, pace: Pace): boolean {
    this.crouched = pace === 'crouch' || pace === 'creep';
    let there = to === null;
    this.moving = false;
    if (to) {
      there = Math.hypot(to[0] - this.pos.x, to[1] - this.pos.z) < 0.2;
      const n = this.nav.toward(this.pos.x, this.pos.z, to);
      const dx = n[0] - this.pos.x;
      const dz = n[1] - this.pos.z;
      const d = Math.max(1e-6, Math.hypot(dx, dz));
      const m = Math.min(d, SPEED[pace] * DT);
      if (!there) {
        this.pos.x += (dx / d) * m;
        this.pos.z += (dz / d) * m;
        this.world.resolveCircle(this.pos, RADIUS, 0, this.crouched ? 1.1 : 1.7, 0.35);
        this.moving = true;
      }
    }
    const s = this.player.state;
    s.crouched = this.crouched;
    s.running = this.moving && pace === 'run';
    s.moving = this.moving;
    this.eye.position.set(this.pos.x, this.crouched ? 0.95 : 1.6, this.pos.z);
    this.st.update(DT, this.ctx);
    this.t += DT;
    return there;
  }

  guard(id: string): { x: number; z: number; yaw: number; d: number; state: string } {
    const w = this.st.watcher(id)!;
    return { x: w.pos.x, z: w.pos.z, yaw: deltaDeg(0, w.yaw), d: Math.hypot(w.pos.x - this.pos.x, w.pos.z - this.pos.z), state: w.state };
  }

  /**
   * Walk a route from the current spawn. Caught: back to the last leg that saved (it stands
   * `retryWait(n)` s there first, a player getting their bearings), until done or `max` catches.
   */
  play(legs: readonly Leg[], o: { firstWait?: number; retryWait?: (n: number) => number; max?: number; limit?: number; attention?: number } = {}): Run {
    const run: Run = { caught: [], finished: false, seconds: 0, peak: 0, suspicions: 0, flat: 0, leg: 0 };
    let i = 0;
    let from = 0;
    let wait = o.firstWait ?? 0;
    let legT = 0;
    /** The leg's rule has held once: she has set off. */
    let going = false;
    let react = 0;
    let calm = 0;
    let cover: V2 | null = null;
    let reacting = false;
    let noticed = false;
    let seed = 1 + Math.round((o.firstWait ?? 0) * 10);
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (this.t < (o.limit ?? 900)) {
      const l = legs[i];
      if (!l) {
        run.finished = true;
        break;
      }
      if (legT === 0) {
        going = false;
        if (l.damp !== undefined) this.st.setDampener(l.damp);
        wait += l.wait ?? 0;
      }
      legT += DT;
      let there = false;
      if (wait > 0) {
        wait -= DT;
        this.frame(null, this.crouched ? 'crouch' : 'walk');
      } else if (l.until && !going && !(going = l.until(this))) this.frame(null, this.crouched ? 'crouch' : 'walk');
      else {
        // a player with eyes: a guard coming her way, noticed (or not), sends her after a moment out
        // of its sight, crouched, until it has gone by; more careful after every catch
        const threat = !!o.attention && this.threatened();
        if (threat && !noticed) {
          noticed = true;
          reacting = rnd() < o.attention! + 0.15 * run.caught.length;
          react = 0;
          cover = null;
        }
        if (threat) calm = 0;
        else if (noticed && (calm += DT) > 1.5) noticed = reacting = false;
        if (reacting) react += DT;
        if (reacting && react > 0.5 && !l.damp) {
          if (!cover || threat) cover = this.nav.nearest(this.pos.x, this.pos.z, (x, z) => this.unseen(x, z)) ?? cover;
          this.frame(cover, cover && Math.hypot(cover[0] - this.pos.x, cover[1] - this.pos.z) < 0.25 ? 'crouch' : 'walk');
        } else there = this.frame(l.alt && run.caught.length % 2 ? l.alt : l.to, l.pace ?? 'walk');
      }
      run.peak = Math.max(run.peak, this.st.suspicion);
      if (this.caughtBy) {
        run.caught.push(`${this.caughtBy}@${this.pos.x.toFixed(1)},${this.pos.z.toFixed(1)}`);
        if (run.caught.length >= (o.max ?? 25)) break;
        this.restart(this.spawn);
        i = from;
        legT = 0;
        noticed = reacting = false;
        wait = o.retryWait?.(run.caught.length) ?? 1;
        continue;
      }
      if (there) {
        if (l.save) {
          this.spawn = l.save;
          from = i + 1;
        }
        i++;
        legT = 0;
      }
    }
    run.leg = i;
    run.seconds = this.t;
    run.suspicions = this.suspicions;
    run.flat = this.flat;
    return run;
  }

  /** No guard within 10 m has a line to a crouched head here, or it is a hiding place. */
  private unseen(x: number, z: number): boolean {
    for (const h of this.st.hideSpots) if (Math.abs(x - h.x) < h.hx - 0.1 && Math.abs(z - h.z) < h.hz - 0.1) return true;
    for (const w of this.st.watchers) {
      if (w.kind !== 'guard' || w.distance > 10) continue;
      const d = new THREE.Vector3(x, 0.95, z).sub(w.eye);
      const n = d.length();
      if (this.world.raycast(w.eye, d.divideScalar(n), n - 0.2, true) === null) return false;
    }
    return true;
  }

  /** A guard within 9 m, in plain sight, facing her way (or close enough to walk into). */
  threatened(): boolean {
    for (const w of this.st.watchers) {
      if (w.kind !== 'guard' || w.distance > 9) continue;
      const off = Math.abs(((yawToward(w.pos.x, w.pos.z, this.pos.x, this.pos.z) - w.yaw + 540) % 360) - 180);
      if ((off < 75 || w.distance < 3.5) && this.clear(w.eye)) return true;
    }
    return false;
  }

  private clear(eye: THREE.Vector3): boolean {
    const d = new THREE.Vector3().subVectors(this.eye.position, eye);
    const n = d.length();
    return this.world.raycast(eye, d.divideScalar(n), n - 0.2, true) === null;
  }
}
