import * as THREE from 'three';
import type { AudioHandle } from '../../audio/AudioSystem';
import type { GameContext } from '../../core/Game';
import type { BoxCollider, CollisionWorld } from '../../core/Collision';
import { FollowerSteps } from '../../scares/scareLogic';
import { DARK_WARN, FollowerMind, Trail, darkLevel, poseFor, restingPlace } from './followerLogic';
import type { FollowerTuning, KeepOut } from './followerLogic';

/**
 * 1.3's follower: the alley's man follows her home, and only moves when she is not looking.
 * One model (the scene's still figure), its rules in followerLogic.ts. This side of it:
 *
 *  - Watched = any of him (head, chest, shins, a body's width) inside the view with a clear line
 *    from her eye to his middle or either side, so he never moves while a sleeve of him shows. The
 *    place he goes to must be out of her sight as well.
 *  - Standing still he faces her, in one of POSES, changed only while unwatched: straight far off,
 *    then the head tipped over, a hand half raised, leaning, standing over her.
 *  - His footsteps (`sfx.scare.step`, at his own place) come a beat after hers while he follows
 *    unwatched, take two more when she stops, and stop.
 *  - Right behind her his static goes quiet (`hush`): the silence is what tells her. Looked at, it
 *    comes back. No sting anywhere; nothing happens to her.
 *  - Watched too long, the lights stutter out (the picture's exposure; her suit's band stays) and
 *    he has taken a step in the dark.
 *
 * The scene owns the model, its collider and its presence (ThreatPresence follows figPos).
 * No allocation per frame.
 */

/** Bone turns of a pose in the model's frame (+Y up, facing +Z, its left +X): bone, degrees about x, y, z. */
type Pose = readonly (readonly [string, number, number, number])[];
const POSES: readonly Pose[] = [
  [],
  [['neck_01', 0, 0, 12], ['head', 4, 0, 24]],
  [['neck_01', 0, 0, -8], ['head', 6, 0, -20], ['upperarm_r', -62, 0, 6], ['lowerarm_r', -28, 0, 0], ['hand_r', 34, 0, 0]],
  [['spine_01', 14, 0, 0], ['spine_02', 10, 0, 0], ['neck_01', -12, 0, 16], ['head', -8, 0, 32]],
  [['spine_01', -3, 0, 0], ['spine_03', 8, 0, 0], ['neck_01', 20, 0, 12], ['head', 2, 0, 26], ['clavicle_l', 0, 0, 10], ['clavicle_r', 0, 0, -10], ['upperarm_l', -14, 0, 0], ['upperarm_r', -14, 0, 0], ['lowerarm_l', -22, 0, 0], ['lowerarm_r', -22, 0, 0]],
];

/** ... and how much larger than a man he is in each: right behind her he stands over her. */
const POSE_SCALE = [1, 1, 1.02, 1.05, 1.1];

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _c = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qw = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _e = new THREE.Euler();

const HEIGHTS = [1.72, 1.2, 0.45];
const HALF_WIDTH = 0.42;
const DEG = Math.PI / 180;

export interface FollowerOptions extends FollowerTuning {
  /** Walks after her at this (m/s), and at this when he has fallen `lagFar` m behind. */
  speed: number;
  catchUp: number;
  lagFar: number;
  /** His static is silent, unwatched, inside this (m). */
  quietAt: number;
  stepVolume: number;
  keep: readonly KeepOut[];
}

export class Follower {
  readonly trail = new Trail();
  readonly mind: FollowerMind;
  /** He is on her trail (his model at his place on it). */
  active = false;
  /** Any of him in her sight at the last update. */
  watched = false;
  /** His static's level (0 right behind her, unwatched). */
  hush = 1;
  /** Metres to her as the crow flies. */
  distance = Infinity;
  /** The picture's light (the lights going out); 1 = on. */
  light = 1;
  pose = 0;
  /** Places he has taken since he started (smoke, debug). */
  moves = 0;
  private walk = 0;
  private stand = 0;
  private yaw = 0;
  private readonly steps: FollowerSteps;
  private t = 0;
  private quietSaid = false;
  private stepsSaid = -Infinity;
  private arc: AudioHandle | null = null;
  private readonly bones: THREE.Object3D[] = [];
  private poses: Float32Array[] = [];

  constructor(
    private readonly figure: THREE.Object3D,
    private readonly col: BoxCollider,
    private readonly collision: CollisionWorld,
    readonly o: FollowerOptions,
  ) {
    this.mind = new FollowerMind(o);
    this.steps = new FollowerSteps(0.17, 2);
    this.buildPoses();
  }

  /** Every pose's bone rotations, worked out once (load): runtime only copies quaternions. */
  private buildPoses(): void {
    const names = new Set<string>();
    for (const p of POSES) for (const [n] of p) names.add(n);
    for (const n of names) {
      const b = this.figure.getObjectByName(n);
      if (b) this.bones.push(b);
    }
    const rest = this.bones.map((b) => b.quaternion.clone());
    const root = new THREE.Quaternion();
    for (const pose of POSES) {
      for (let i = 0; i < this.bones.length; i++) this.bones[i].quaternion.copy(rest[i]);
      this.figure.updateMatrixWorld(true);
      this.figure.getWorldQuaternion(root);
      for (const [name, x, y, z] of pose) {
        const b = this.figure.getObjectByName(name);
        if (!b?.parent) continue;
        // turned about its own head in the model's frame
        _q.setFromEuler(_e.set(x * DEG, y * DEG, z * DEG));
        _q.premultiply(root).multiply(_qw.copy(root).invert());
        b.getWorldQuaternion(_qw).premultiply(_q);
        b.quaternion.copy(_qw.premultiply(b.parent.getWorldQuaternion(_qp).invert()));
        b.updateMatrixWorld(true);
      }
      const out = new Float32Array(this.bones.length * 4);
      for (let i = 0; i < this.bones.length; i++) this.bones[i].quaternion.toArray(out, i * 4);
      this.poses.push(out);
    }
    this.setPose(0);
  }

  /** Stand him in POSES[i] (only ever while unseen). */
  setPose(i: number): void {
    this.pose = i;
    this.figure.scale.setScalar(POSE_SCALE[i]);
    const q = this.poses[i];
    for (let k = 0; k < this.bones.length; k++) this.bones[k].quaternion.fromArray(q, k * 4);
  }

  /** The scene is entered: nobody follows, the trail starts where she stands. */
  reset(): void {
    this.trail.clear();
    this.mind.reset();
    this.active = this.watched = this.quietSaid = false;
    this.hush = this.light = 1;
    this.distance = Infinity;
    this.moves = 0;
    this.stepsSaid = -Infinity;
    this.t = 0;
    this.setPose(0);
  }

  /** Leah stepped (player:footstep). */
  hers(): void {
    this.steps.hers(this.t);
  }

  /**
   * Take him from where he stands onto her trail, `u` s into the closing: only once the trail is
   * long enough and both his places are out of her sight. False: not yet.
   */
  join(ctx: GameContext, u: number): boolean {
    this.mind.reset(u);
    const s = this.trail.total - Math.max(this.mind.gap(true), 6);
    if (this.trail.length < 9) return false;
    const p = ctx.player.position;
    const at = restingPlace(this.trail, s, s - 6, p.x, p.z, this.o.min, this.o.keep);
    if (at < 0 || this.inSight(ctx, this.trail.outX, this.trail.outY, this.trail.outZ)) return false;
    this.walk = this.stand = at;
    this.active = true;
    this.place(ctx, at);
    return true;
  }

  /** Stop following: the scene has the model back, standing straight. */
  release(): void {
    this.active = false;
    this.arc?.stop(0.02);
    this.arc = null;
    this.hush = this.light = 1;
    this.distance = Infinity;
    this.setPose(0);
  }

  /** Put him `s` m along the trail, facing her, in the pose of his distance. He is out of her sight. */
  private place(ctx: GameContext, s: number): void {
    this.trail.at(s);
    const f = this.figure.position;
    if (Math.hypot(f.x - this.trail.outX, f.z - this.trail.outZ) > 0.02) this.moves++;
    f.set(this.trail.outX, this.trail.outY, this.trail.outZ);
    this.stand = s;
    this.col.min.set(f.x - 0.26, f.y, f.z - 0.26);
    this.col.max.set(f.x + 0.26, f.y + 1.85, f.z + 0.26);
    this.face(ctx);
  }

  private face(ctx: GameContext): void {
    const f = this.figure.position;
    const p = ctx.player.position;
    this.distance = Math.hypot(p.x - f.x, p.z - f.z);
    this.yaw = Math.atan2(p.x - f.x, p.z - f.z);
    this.figure.rotation.y = this.yaw;
    const want = poseFor(this.distance, this.mind.looks);
    if (want !== this.pose) this.setPose(want);
  }

  /** Could any of a body standing at (x, y, z) be in the picture? Generous: a yes too many only holds him. */
  inSight(ctx: GameContext, x: number, y: number, z: number): boolean {
    const cam = ctx.activeCamera as THREE.PerspectiveCamera;
    cam.getWorldPosition(_c);
    const dist = Math.hypot(x - _c.x, z - _c.z);
    if (dist > this.o.lagFar * 2.2) return false;
    const tan = Math.tan(cam.fov * DEG * 0.5);
    let framed = false;
    for (let i = 0; i < HEIGHTS.length && !framed; i++) {
      _p.set(x, y + HEIGHTS[i], z).applyMatrix4(cam.matrixWorldInverse);
      const depth = -_p.z;
      if (depth < -HALF_WIDTH) continue;
      const w = Math.max(depth, 0.05);
      if (Math.abs(_p.x) - HALF_WIDTH < w * tan * cam.aspect * 1.12 && Math.abs(_p.y) < w * tan * 1.3 + 0.5) framed = true;
    }
    if (!framed) return false;
    // his middle and both sides, square to the line to him
    const sx = -(z - _c.z) / Math.max(dist, 0.1);
    const sz = (x - _c.x) / Math.max(dist, 0.1);
    for (let k = -1; k <= 1; k++) {
      for (let i = 0; i < 2; i++) {
        _d.set(x + sx * k * HALF_WIDTH - _c.x, y + HEIGHTS[i] - _c.y, z + sz * k * HALF_WIDTH - _c.z);
        const d = _d.length();
        if (d < 0.9) return true;
        if (this.collision.raycast(_c, _d.divideScalar(d), d - 0.7, true) === null) return true;
      }
    }
    return false;
  }

  /** One frame of play. `call`: Peter is on the line. Returns true when he has moved (his presence follows). */
  update(dt: number, ctx: GameContext, call: boolean): boolean {
    this.t += dt;
    const f = this.figure.position;
    const p = ctx.player.position;
    this.distance = Math.hypot(p.x - f.x, p.z - f.z);
    this.watched = this.inSight(ctx, f.x, f.y, f.z);
    this.mind.update(dt, this.watched, call);
    let moved = false;

    this.updateDark(ctx);
    if (this.mind.darkStep()) {
      const near = this.trail.total - Math.max(this.o.min, this.distance - this.o.darkStep);
      const at = restingPlace(this.trail, near, this.stand + 0.2, p.x, p.z, this.o.min, this.o.keep);
      this.mind.looks++;
      const was = this.pose;
      if (at > 0) {
        this.walk = at;
        this.place(ctx, at);
      } else this.face(ctx);
      // no nearer place (the gate, her stoop): another pose all the same, never nothing
      if (this.pose === was) this.setPose(was >= 3 ? was - 1 : was + 1);
      moved = true;
    } else if (this.mind.free) {
      const goal = this.trail.total - this.mind.gap(call);
      const lag = this.trail.total - this.walk;
      const v = lag > this.o.lagFar ? this.o.catchUp : this.o.speed;
      if (goal > this.walk) this.walk = Math.min(goal, this.walk + v * dt);
      if (this.walk > this.stand + 0.05) {
        const at = restingPlace(this.trail, this.walk, this.stand + 0.05, p.x, p.z, this.o.min, this.o.keep);
        if (at > 0 && !this.inSight(ctx, this.trail.outX, this.trail.outY, this.trail.outZ)) {
          this.place(ctx, at);
          moved = true;
        }
      }
      if (!moved) this.face(ctx);
    }

    // right behind her and unwatched: nothing to hear. Looked at, the static comes back
    const quiet = !this.watched && this.distance < this.o.quietAt;
    this.hush += ((quiet ? 0 : 1) - this.hush) * Math.min(1, dt * (quiet ? 1.6 : 5));
    if (quiet && this.hush < 0.15 && !this.quietSaid && !call) {
      this.quietSaid = true;
      ctx.audio.caption('sfx.static.suit.stop');
    }
    this.footsteps(ctx, call);
    return moved;
  }

  /** The lights: a buzz as they stutter, the picture's exposure (the scene multiplies it in), the hum of the street cut. */
  private updateDark(ctx: GameContext): void {
    const t = this.mind.dark;
    this.light = darkLevel(t, !!ctx.settings.get('reduceFlashing'));
    if (t >= 0 && t < DARK_WARN && !this.arc) this.arc = ctx.audio.play('sfx.scare.arc', { volume: 0.4 });
    else if ((t < 0 || t >= DARK_WARN) && this.arc) {
      this.arc.stop({ fade: 0.02, keepCaption: true });
      this.arc = null;
    }
  }

  private footsteps(ctx: GameContext, call: boolean): void {
    let due = false;
    while (this.steps.due(this.t)) due = true;
    if (!due || this.watched || this.distance > 16 || this.mind.dark >= 0) return;
    const run = ctx.player.lastStep.intensity > 0.85 ? 1.35 : 1;
    ctx.audio.play('sfx.scare.step', { position: this.figure.position, refDistance: 1.6, volume: this.o.stepVolume * run, noCaption: true, threat: true });
    if (!call && this.distance < 9 && this.t - this.stepsSaid > 18) {
      this.stepsSaid = this.t;
      ctx.audio.caption('sfx.scare.steps', 'threat');
    }
  }
}
