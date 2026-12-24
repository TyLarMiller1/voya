import * as THREE from 'three';
import type { GameContext } from '../../core/Game';
import type { BoxCollider, CollisionWorld } from '../../core/Collision';
import type { Watcher } from '../../stealth/StealthSystem';
import type { HangingSuits } from './hangingSuits';
import { Gaze, Trail, halfWidthDeg, inFrame, nearerSlot } from './rowHauntLogic';

/**
 * 2.6's haunts: among the rows of empty suits, some are not (haunts.json pool `2_6_rows`, four of
 * eight a playthrough). They only move when she is not looking, nothing is ever said about them, no
 * sound gives them away and none of them can touch her or stop her.
 *
 *  - 2_6_legs    under one suit of rack_b1, two bare legs stand on the concrete; look away and they
 *                stand under the next one, nearer.
 *  - 2_6_hands   on rack_e1 a sleeve ends in a hand; look away and there are more, until every one has.
 *  - 2_6_facing  rack_e3 has turned: every suit on it faces her, wherever she goes.
 *  - 2_6_gone    rack_b3 is one suit short. It is standing in the aisle on its own legs (marks
 *                haunt_gone_*); looked away from, it stands somewhere else; then it is back on its hanger.
 *  - 2_6_sync    one screen in the hall keeps time of its own, warm where the rest are cold; it is
 *                always on the rail she comes to next.
 *  - 2_6_follow  a guard, its screen dead, standing where she has just come from. Nearer when she
 *                looks again. Then not there.
 *  - 2_6_store   behind the store's chain-link somebody keeps pace with her (they move between looks).
 *  - 2_6_glass   the manifests photographed, somebody is at the office glass, looking in.
 *
 * The last three are one body (a guard's, its screens black, no torch), so one of them shows at a time.
 * Every move waits until the thing has been out of the picture (rowHauntLogic.inFrame, with a margin,
 * racks counted as see-through) for `hauntAway` s; it counts as noticed once held in her look.
 * Unreal: an actor component per haunt, ticking on the player camera's frustum.
 */
export type RowHaunt = '2_6_legs' | '2_6_hands' | '2_6_facing' | '2_6_gone' | '2_6_sync' | '2_6_follow' | '2_6_store' | '2_6_glass';

export interface RowHauntSetup {
  collision: CollisionWorld;
  /** The bare rails' suits, and each rail's slots by its row (south to north). */
  rails: HangingSuits;
  slots: Record<string, number[]>;
  /** The extra guard: hidden, its screens dead. */
  body: THREE.Object3D;
  /** The odd screen's glass: laid over one suit's screens. */
  odd: THREE.Mesh;
  /** Where the missing suit stands, in turn, and where the office's watcher does. */
  gone: readonly { x: number; z: number }[];
  glass: { x: number; z: number; yaw: number };
  /** Its line behind the store fence: z, and the x it keeps between. */
  store: { z: number; minX: number; maxX: number };
  away: number;
  range: number;
}

/** Half extents (m) of what stands where nothing stood: it is solid while it is there. */
const BODY_R = 0.24;
const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _d = new THREE.Vector3();
const _p = new THREE.Vector3();

const yawTo = (x: number, z: number, tx: number, tz: number) => (Math.atan2(tx - x, tz - z) * 180) / Math.PI;

export class RowHaunts {
  private readonly on = new Set<string>();
  private readonly gaze: Record<string, Gaze> = {};
  private readonly trail = new Trail(48, 0.8);
  private readonly solids = new Map<string, BoxCollider>();
  private half = 45;
  private t = 0;
  // each haunt's place in its own little story
  legsAt = -1;
  legsMoves = 0;
  private readonly rails: number[][];
  private readonly legsZ: number[];
  handsN = 0;
  facing = false;
  goneStage = 0;
  private readonly goneSuit: number;
  oddAt = -1;
  followStage = 0;
  private followT = 0;
  /** What the extra body is being now. */
  bodyAs: '' | RowHaunt = '';
  private glassT = 0;

  constructor(private readonly ctx: GameContext, private readonly s: RowHauntSetup, ids: readonly string[]) {
    for (const id of ids) {
      this.on.add(id);
      this.gaze[id] = new Gaze();
    }
    this.rails = Object.values(s.slots);
    this.legsZ = s.slots.rack_b1.map((i) => s.rails.suits[i].z);
    this.goneSuit = s.slots.rack_b3?.[2] ?? -1;
    for (const k of ['gone', 'body']) {
      const b = s.collision.addBox({ min: new THREE.Vector3(-BODY_R, -50, -BODY_R), max: new THREE.Vector3(BODY_R, -48.2, BODY_R), soft: true, name: `haunt_${k}`, seeThrough: true });
      this.solids.set(k, b);
    }
    if (this.on.has('2_6_legs')) this.putLegs(this.s.slots.rack_b1.length - 3);
    if (this.on.has('2_6_hands')) this.addHands(1);
    if (this.on.has('2_6_gone')) this.placeGone(0);
    s.odd.visible = false;
    s.body.visible = false;
  }

  has(id: RowHaunt): boolean {
    return this.on.has(id);
  }

  /** The pickup: whatever was about is not any more. */
  end(): void {
    this.on.clear();
    this.s.body.visible = this.s.odd.visible = false;
    this.solid('body', null);
  }

  /** After a catch she is put back at a checkpoint: the way she came is no way she came. */
  respawn(): void {
    this.trail.clear();
    if (this.bodyAs) this.hideBody();
    this.followT = 0;
  }

  update(dt: number, watchers: readonly Watcher[], photographed: boolean): void {
    const cam = this.ctx.player.camera;
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    this.half = halfWidthDeg(cam.fov, cam.aspect) + 9;
    this.t += dt;
    const p = this.ctx.player.position;
    this.trail.add(p.x, p.z);
    if (this.on.has('2_6_legs')) this.legs(dt);
    if (this.on.has('2_6_hands')) this.hands(dt);
    if (this.on.has('2_6_facing')) this.face(dt);
    if (this.on.has('2_6_gone')) this.gone(dt);
    if (this.on.has('2_6_sync')) this.sync(dt);
    this.body(dt, watchers, photographed);
  }

  // ---------------------------------------------------------------- looking

  private framed(x: number, z: number): boolean {
    return inFrame(_eye.x, _eye.z, _fwd.x, _fwd.z, x, z, this.half);
  }

  /** Held near the middle of her view, near enough, nothing solid between (racks aside: `through`). */
  private looked(x: number, y: number, z: number, range: number, clear: boolean): boolean {
    _d.set(x - _eye.x, y - _eye.y, z - _eye.z);
    const d = _d.length();
    if (d > range || d < 1e-3) return false;
    _d.multiplyScalar(1 / d);
    if (_d.dot(_fwd) < 0.94) return false;
    return !clear || this.s.collision.raycast(_eye, _d, Math.max(0, d - 0.5), true) === null;
  }

  private note(id: RowHaunt, looked: boolean, framed: boolean, dt: number): Gaze {
    const g = this.gaze[id];
    if (g.step(looked, framed, dt)) this.ctx.haunts?.notice(id);
    return g;
  }

  /** Nearest distance (m) from her to a rail's suits; whether any of them is in frame. */
  private rail(name: string): { d: number; framed: boolean; near: number } {
    const p = this.ctx.player.position;
    const list = this.s.slots[name];
    RAIL.d = Infinity;
    RAIL.framed = false;
    RAIL.near = list[0];
    for (let i = 0; i < list.length; i++) {
      const s = this.s.rails.suits[list[i]];
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < RAIL.d) {
        RAIL.d = d;
        RAIL.near = list[i];
      }
      if (!RAIL.framed && this.framed(s.x, s.z)) RAIL.framed = true;
    }
    return RAIL;
  }

  // ---------------------------------------------------------------- on the rails

  private putLegs(k: number): void {
    const list = this.s.slots.rack_b1;
    if (this.legsAt >= 0) this.s.rails.setLegs(list[this.legsAt], false);
    this.legsAt = k;
    this.s.rails.setLegs(list[k], true);
  }

  private legs(dt: number): void {
    const list = this.s.slots.rack_b1;
    const s = this.s.rails.suits[list[this.legsAt]];
    const p = this.ctx.player.position;
    const g = this.note('2_6_legs', this.looked(s.x, 0.35, s.z, this.s.range, false), this.framed(s.x, s.z), dt);
    if (!g.seen || g.away < this.s.away || this.legsMoves >= 4 || Math.hypot(s.x - p.x, s.z - p.z) > 12) return;
    const zs = this.legsZ;
    const to = nearerSlot(this.legsAt, zs, p.z, 0.7);
    if (to === this.legsAt || this.framed(this.s.rails.suits[list[to]].x, zs[to])) return;
    this.legsMoves++;
    this.putLegs(to);
    g.reset();
  }

  private addHands(n: number): void {
    const list = this.s.slots.rack_e1;
    // from the middle outward
    for (let k = 0; k < list.length && this.handsN < n; k++) {
      const i = list[(3 + (k % 2 ? (k + 1) >> 1 : -(k >> 1)) + list.length) % list.length];
      if (this.s.rails.suits[i].hands >= 0) continue;
      this.s.rails.setHands(i, true);
      this.handsN++;
    }
  }

  private hands(dt: number): void {
    const r = this.rail('rack_e1');
    const s = this.s.rails.suits[r.near];
    // the ones that have them hang at the middle of the rail
    const mid = this.s.rails.suits[this.s.slots.rack_e1[3]];
    const g = this.note('2_6_hands', this.looked(s.hands >= 0 ? s.x : mid.x, 1.35, s.hands >= 0 ? s.z : mid.z, 5, false), r.framed, dt);
    if (g.away < this.s.away || r.d > 11 || this.handsN >= this.s.slots.rack_e1.length) return;
    if (!g.seen && this.handsN > 1) return;
    this.addHands(this.handsN < 3 ? 3 : this.s.slots.rack_e1.length);
    g.reset();
  }

  private face(dt: number): void {
    const r = this.rail('rack_e3');
    const s = this.s.rails.suits[r.near];
    const g = this.note('2_6_facing', this.facing && this.looked(s.x, 1.6, s.z, 7, false), r.framed, dt);
    if (g.away < this.s.away || r.d > 13) return;
    // turned to where she is now, no two quite alike; again whenever she has looked away and moved
    const p = this.ctx.player.position;
    const list = this.s.slots.rack_e3;
    const turn = yawTo(s.x, s.z, p.x, p.z);
    if (this.facing && Math.abs(((turn - s.yaw + 540) % 360) - 180) < 8) return;
    for (let i = 0; i < list.length; i++) {
      const u = this.s.rails.suits[list[i]];
      u.yaw = yawTo(u.x, u.z, p.x, p.z) + ((i * 37) % 7) - 3;
      this.s.rails.pose(list[i]);
    }
    this.facing = true;
    g.away = 0;
  }

  /** The missing suit at its place `k` (its legs and hands on), or back on its hanger. */
  private placeGone(k: number): void {
    const { rails, slots, gone } = this.s;
    const s = rails.suits[this.goneSuit];
    this.goneStage = k;
    const at = gone[k];
    const hang = rails.suits[slots.rack_b3[1]];
    const p = this.ctx.player.position;
    s.x = at ? at.x : hang.x;
    s.z = at ? at.z : hang.z + (rails.suits[slots.rack_b3[3]].z - hang.z) / 2;
    s.yaw = at ? yawTo(s.x, s.z, p.x, p.z) : hang.yaw;
    rails.setLegs(this.goneSuit, !!at);
    rails.setHands(this.goneSuit, !!at);
    rails.pose(this.goneSuit);
    this.solid('gone', at ?? null);
  }

  private gone(dt: number): void {
    const s = this.s.rails.suits[this.goneSuit];
    if (this.goneStage >= this.s.gone.length) return;
    const p = this.ctx.player.position;
    const framed = this.framed(s.x, s.z);
    const g = this.note('2_6_gone', this.looked(s.x, 1.3, s.z, this.s.range, true), framed, dt);
    if (g.away < this.s.away) return;
    if (!g.seen) {
      // not found yet: it goes on facing her
      const y = yawTo(s.x, s.z, p.x, p.z);
      if (Math.abs(((y - s.yaw + 540) % 360) - 180) > 12) {
        s.yaw = y;
        this.s.rails.pose(this.goneSuit);
      }
      return;
    }
    const to = this.s.gone[this.goneStage + 1];
    const hang = this.s.rails.suits[this.s.slots.rack_b3[1]];
    if (this.framed(to ? to.x : hang.x, to ? to.z : hang.z) || (to && Math.hypot(to.x - p.x, to.z - p.z) < 3)) return;
    this.placeGone(this.goneStage + 1);
    g.reset();
  }

  private sync(dt: number): void {
    const { rails, odd } = this.s;
    const s = this.oddAt >= 0 ? rails.suits[this.oddAt] : null;
    const framed = !!s && this.framed(s.x, s.z);
    const g = this.note('2_6_sync', !!s && this.looked(s.x, 1.7, s.z, 8, false), framed, dt);
    if (g.away < this.s.away) return;
    const p = this.ctx.player.position;
    if (s && !g.seen && Math.hypot(s.x - p.x, s.z - p.z) < 7) return;
    // the nearest hanging suit still ahead of her on the way east, not on screen
    let best = -1;
    let bd = 14;
    for (let r = 0; r < this.rails.length; r++)
      for (let k = 0; k < this.rails[r].length; k++) {
        const i = this.rails[r][k];
        const u = rails.suits[i];
        const d = Math.hypot(u.x - p.x, u.z - p.z);
        if (i === this.oddAt || i === this.goneSuit || d < 2.4 || d > bd || this.framed(u.x, u.z)) continue;
        best = i;
        bd = d;
      }
    if (best < 0) {
      if (s) g.away = 0;
      return;
    }
    this.oddAt = best;
    rails.overlay(best, odd.geometry.getAttribute('position') as THREE.BufferAttribute, 0, 0.012);
    odd.visible = true;
    g.reset();
  }

  // ---------------------------------------------------------------- the extra body

  private solid(k: string, at: { x: number; z: number } | null): void {
    const b = this.solids.get(k)!;
    const x = at ? at.x : 0;
    const z = at ? at.z : 0;
    b.min.set(x - BODY_R, at ? 0 : -50, z - BODY_R);
    b.max.set(x + BODY_R, at ? 1.8 : -48.2, z + BODY_R);
  }

  private showBody(as: RowHaunt, x: number, z: number, yaw: number): void {
    const b = this.s.body;
    this.bodyAs = as;
    b.position.set(x, 0, z);
    b.rotation.y = (yaw * Math.PI) / 180;
    b.visible = true;
    this.solid('body', { x, z });
    this.gaze[as].reset();
  }

  private hideBody(): void {
    this.bodyAs = '';
    this.s.body.visible = false;
    this.solid('body', null);
  }

  private body(dt: number, watchers: readonly Watcher[], photographed: boolean): void {
    const p = this.ctx.player.position;
    const as = this.bodyAs;
    if (as) {
      const b = this.s.body.position;
      const framed = this.framed(b.x, b.z);
      const g = this.note(as, this.looked(b.x, 1.4, b.z, as === '2_6_store' ? 16 : 12, true), framed, dt);
      if (g.away < this.s.away) return;
      if (as === '2_6_store') return this.pace(p, g);
      if (as === '2_6_glass') {
        if (g.seen || Math.hypot(b.x - p.x, b.z - p.z) > 13) this.leave(as);
        return;
      }
      // the one behind her: seen, it is nearer the next time; seen twice, it is gone. Never seen, it keeps coming after her
      if (g.seen) {
        this.followStage++;
        this.hideBody();
        this.followT = this.followStage >= 2 ? Infinity : 0;
      } else if (g.away > 9 || Math.hypot(b.x - p.x, b.z - p.z) > 12) {
        this.hideBody();
        this.followT = 0;
      }
      return;
    }
    if (photographed && this.on.has('2_6_glass')) {
      const at = this.s.glass;
      this.glassT += dt;
      if (this.glassT < 60 && !this.framed(at.x, at.z) && Math.hypot(at.x - p.x, at.z - p.z) < 10) return this.showBody('2_6_glass', at.x, at.z, at.yaw);
    }
    if (this.on.has('2_6_store') && p.z < -14 && p.x > this.s.store.minX - 3 && p.x < this.s.store.maxX + 2) {
      const x = this.storeX(p.x);
      if (!this.framed(x, this.s.store.z)) return this.showBody('2_6_store', x, this.s.store.z, yawTo(x, this.s.store.z, p.x, p.z));
    }
    if (this.on.has('2_6_follow') && this.followT < Infinity) {
      this.followT += dt;
      if (this.followT < (this.followStage ? 1.2 : 6)) return;
      const at = this.behind(this.followStage ? 4.2 : 6.5, this.followStage ? 6.5 : 10, watchers);
      if (at) this.showBody('2_6_follow', at.x, at.z, yawTo(at.x, at.z, p.x, p.z));
    }
  }

  private leave(id: RowHaunt): void {
    this.hideBody();
    this.on.delete(id);
  }

  private storeX(x: number): number {
    return Math.min(this.s.store.maxX, Math.max(this.s.store.minX, x));
  }

  /** Behind the fence it is level with her again, a little nearer each time it has been seen. */
  private pace(p: THREE.Vector3, g: Gaze): void {
    if (p.z > -12 || p.x > this.s.store.maxX + 3) return this.hideBody();
    const b = this.s.body.position;
    const x = this.storeX(p.x);
    if (Math.abs(x - b.x) < 1.2 || this.framed(x, b.z)) return;
    const seen = g.seen;
    this.showBody('2_6_store', x, b.z, yawTo(x, b.z, p.x, p.z));
    if (seen) this.gaze['2_6_store'].away = 0;
  }

  /** A spot on the way she came, `min` to `max` m off, out of the picture, in clear sight if she turned, room to stand, no guard by it. */
  private behind(min: number, max: number, watchers: readonly Watcher[]): { x: number; z: number } | null {
    const tr = this.trail;
    const p = this.ctx.player.position;
    for (let k = 4; k < tr.count; k++) {
      const i = tr.at(k);
      const x = tr.xs[i];
      const z = tr.zs[i];
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < min || d > max || this.framed(x, z)) continue;
      _d.set(x - _eye.x, 1.4 - _eye.y, z - _eye.z);
      const n = _d.length();
      if (this.s.collision.raycast(_eye, _d.multiplyScalar(1 / n), n, true) !== null) continue;
      _p.set(x, 0, z);
      if (this.s.collision.resolveCircle(_p, 0.32, 0, 1.8, 0.35)) continue;
      let ok = true;
      for (let j = 0; j < watchers.length; j++) {
        const w = watchers[j];
        if (Math.hypot(w.pos.x - x, w.pos.z - z) < (w.kind === 'guard' ? 5 : 1.8)) ok = false;
      }
      if (ok) {
        SPOT.x = x;
        SPOT.z = z;
        return SPOT;
      }
    }
    return null;
  }
}

const RAIL = { d: 0, framed: false, near: 0 };
const SPOT = { x: 0, z: 0 };
