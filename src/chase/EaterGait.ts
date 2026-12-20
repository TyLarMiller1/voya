import * as THREE from 'three';
import { EATER_GAIT, GAIT_DEFAULTS, GaitState, type GaitTuning } from './gaitLogic';
import { GAPE_AT, MENACE_DEFAULTS, MenaceState, type MenaceTuning } from './menaceLogic';

/** The eater's takes (art/build_soul_eater.py). */
export const EATER_TAKES = {
  idle: 'A_SoulEater_Idle',
  run: 'A_SoulEater_Run',
  gallop: 'A_SoulEater_Gallop',
  swipe: 'A_SoulEater_Swipe',
  shriek: 'A_SoulEater_Shriek',
} as const;

const _q = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const _f = new THREE.Vector3();
const _to = new THREE.Vector3();
const _hp = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);
/** The finger bones the menace lengthens (their first joints: the rest of each finger follows). */
const FINGER = /^(thumb|index|middle|ring|pinky)_01_[lr]$/;

/** A bone the menace moves, and its rest (its bind pose, as loaded). */
interface Rest {
  bone: THREE.Object3D;
  pos: THREE.Vector3;
  scale: THREE.Vector3;
  quat: THREE.Quaternion;
}

/**
 * EaterGait: the eater's body on the chase (GaitState's rules on its mixer). It owns the
 * locomotion actions of the model's mixer (the Takes' own, by clip) while the chase runs: every
 * action plays at time scale 0 and the gait sets its time from the ground covered and its
 * weight from the blend each frame, then the mixer poses the bones once. After the pose its head
 * is turned toward her (`track`: within `headTrack` m, at most `headMax` off its body, eased), so
 * a body that jerks and lopes carries a head that never leaves her.
 *
 * Over the takes it lays the menace (menaceLogic.ts: the wrongness no person has): the neck
 * drawn out, the forearms and hands pushed further down their bones, the fingers long, the model
 * a size up (its stride divided by it), the head rolled past any human range and jerked by
 * twitches, tipped right over when it stands still having lost her, and its seam held split by
 * the shriek take's open pose (`gape`) as it closes on her. The bones it moves are put back to
 * their rest before the mixer runs each frame, so a take that keys them and one that does not
 * both come out right.
 *
 * `sense(lost, dist)` then `step(dt, speed)` each frame before the mixer's update; `pose()` after it (the head);
 * `swipe()` / `shriek()` lay the one-shots over it; `release()` hands the mixer back (the Takes
 * play the ending's takes from there). Allocation-free per frame.
 *
 * Unreal: the eater's AnimBP (a locomotion blend space by speed with play rate = speed / stride,
 * the swipe and shriek montages in slots, the head a Look At node on `head`), see gaitLogic.ts.
 */
export class EaterGait {
  readonly state = new GaitState();
  tuning: GaitTuning = { ...GAIT_DEFAULTS };
  private idle: THREE.AnimationAction | null = null;
  private run: THREE.AnimationAction | null = null;
  private gallop: THREE.AnimationAction | null = null;
  private swipeA: THREE.AnimationAction | null = null;
  private shriekA: THREE.AnimationAction | null = null;
  private head: THREE.Object3D | null = null;
  /** The head's forward in its own frame (its bind pose's facing, the model's +Z). */
  private readonly headFwd = new THREE.Vector3(0, 0, 1);
  /** The head's turn toward her (0..1, eased) and its limit (rad). */
  private look = 0;
  headTrack = 16;
  headMax = THREE.MathUtils.degToRad(70);
  active = false;
  /** The wrongness laid over the takes (its numbers: the scene's `menace*` tuning). */
  readonly menace = new MenaceState();
  menaceTuning: MenaceTuning = { ...MENACE_DEFAULTS };
  /** What the scene tells it each frame: it has lost her, and its distance to her eye (m). */
  private lost = false;
  private dist = 99;
  /** The gape's share the scene allows (0: shut, e.g. in the ending's hand-over). */
  gapeScale = 1;
  /** A step ran since the last pose (pose() lays the menace once per step: a paused frame draws as it was). */
  private fresh = false;
  /** The gait's thresholds over its scale (begin): it drops to all fours at the same real speed whatever its size. */
  private stepTuning: GaitTuning = { ...GAIT_DEFAULTS };
  private neck: Rest | null = null;
  private neckRoot: Rest | null = null;
  private readonly spine: Rest[] = [];
  private readonly elbows: Rest[] = [];
  private readonly arms: Rest[] = [];
  private readonly fingers: Rest[] = [];

  constructor(
    private readonly root: THREE.Object3D,
    mixer: THREE.AnimationMixer,
  ) {
    const clips = (root.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    const find = (n: string) => {
      const c = clips.find((k) => k.name === n);
      return c ? mixer.clipAction(c) : null;
    };
    this.idle = find(EATER_TAKES.idle);
    this.run = find(EATER_TAKES.run);
    this.gallop = find(EATER_TAKES.gallop);
    this.swipeA = find(EATER_TAKES.swipe);
    this.shriekA = find(EATER_TAKES.shriek);
    this.head = root.getObjectByName('head') ?? null;
    const rest = (b: THREE.Object3D): Rest => ({ bone: b, pos: b.position.clone(), scale: b.scale.clone(), quat: b.quaternion.clone() });
    if (this.head) this.neck = rest(this.head);
    const nr = root.getObjectByName('neck_01');
    if (nr) this.neckRoot = rest(nr);
    root.traverse((o) => {
      if (!(o as THREE.Bone).isBone) return;
      if (/^(lowerarm|hand)_[lr]$/.test(o.name)) this.arms.push(rest(o));
      if (/^lowerarm_[lr]$/.test(o.name)) this.elbows.push(rest(o));
      else if (o.name === 'spine_02' || o.name === 'spine_03') this.spine.push(rest(o));
      else if (FINGER.test(o.name)) this.fingers.push(rest(o));
    });
    // the head's facing in its own frame, read in the bind pose: the model faces +Z
    if (this.head) {
      root.updateMatrixWorld(true);
      root.getWorldQuaternion(_qp);
      this.head.getWorldQuaternion(_q);
      this.headFwd.copy(FWD).applyQuaternion(_qp).applyQuaternion(_q.invert()).normalize();
    }
  }

  /** The takes it has (a GLB without the chase takes walks on its idle). */
  get ready(): boolean {
    return !!(this.idle && this.run && this.gallop);
  }

  /** Take the mixer: every gait action playing at time scale 0, weights from the gait. */
  begin(fours = false): void {
    this.state.reset();
    this.state.setFours(fours);
    this.menace.reset();
    this.look = 0;
    const sc = this.menaceTuning.scale > 0 ? this.menaceTuning.scale : 1;
    this.root.scale.setScalar(sc);
    const T = this.tuning;
    this.stepTuning = { standBelow: T.standBelow / sc, gallopFrom: T.gallopFrom / sc, gallopTo: T.gallopTo / sc, blend: T.blend };
    const acts = [this.idle, this.run, this.gallop, this.swipeA, this.shriekA];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      if (!a) continue;
      a.reset();
      a.setLoop(THREE.LoopRepeat, Infinity);
      a.clampWhenFinished = false;
      a.timeScale = 0;
      a.setEffectiveWeight(0);
      a.play();
    }
    this.active = true;
    this.apply(0);
  }

  /** Hand the mixer back: every gait action stopped (the scene's Takes play from here). */
  release(): void {
    if (!this.active) return;
    this.active = false;
    this.fresh = false;
    this.restBones();
    this.root.scale.setScalar(1);
    const acts = [this.idle, this.run, this.gallop, this.swipeA, this.shriekA];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      if (!a) continue;
      a.stop();
      a.timeScale = 1;
      a.setEffectiveWeight(1);
    }
  }

  swipe(): void {
    this.state.swipe();
  }
  /** A snap of its head now (a miss, a shriek). */
  jerk(): void {
    this.menace.jerk();
  }
  /** What it knows this frame: it has lost her (`lost`), and how far her eye is (m). */
  sense(lost: boolean, dist: number): void {
    this.lost = lost;
    this.dist = dist;
  }

  /** The bones the menace moves back at their rest (before the mixer: a keyed take overwrites, an unkeyed one keeps it). */
  private restBones(): void {
    if (this.neck) this.neck.bone.position.copy(this.neck.pos);
    if (this.neckRoot) this.neckRoot.bone.quaternion.copy(this.neckRoot.quat);
    for (let i = 0; i < this.spine.length; i++) this.spine[i].bone.quaternion.copy(this.spine[i].quat);
    for (let i = 0; i < this.elbows.length; i++) this.elbows[i].bone.quaternion.copy(this.elbows[i].quat);
    for (let i = 0; i < this.arms.length; i++) this.arms[i].bone.position.copy(this.arms[i].pos);
    for (let i = 0; i < this.fingers.length; i++) this.fingers[i].bone.scale.copy(this.fingers[i].scale);
  }
  shriek(): void {
    this.state.shriek();
  }

  /** Advance the gait at ground speed `speed` (m/s) and set the actions' times and weights (call before the mixer's update). */
  step(dt: number, speed: number): void {
    if (!this.active) return;
    // a size up: its stride is longer by its scale, so the phase follows speed / scale (no skating)
    const sc = this.menaceTuning.scale > 0 ? this.menaceTuning.scale : 1;
    this.state.step(dt, speed / sc, this.stepTuning);
    this.menace.step(dt, speed, this.lost, this.dist, this.menaceTuning);
    this.restBones();
    this.fresh = true;
    this.apply(dt);
  }

  private apply(dt: number): void {
    const g = this.state;
    if (this.idle) {
      this.idle.time = (this.idle.time + dt) % Math.max(0.01, this.idle.getClip().duration);
      this.idle.setEffectiveWeight(g.wIdle);
    }
    if (this.run) {
      this.run.time = g.runTime;
      this.run.setEffectiveWeight(g.wRun);
    }
    if (this.gallop) {
      this.gallop.time = g.gallopTime;
      this.gallop.setEffectiveWeight(g.wGallop);
    }
    if (this.swipeA) {
      this.swipeA.time = g.swipeT >= 0 ? Math.min(g.swipeT, EATER_GAIT.swipeSeconds - 0.001) : 0;
      this.swipeA.setEffectiveWeight(g.wSwipe);
    }
    if (this.shriekA) {
      // shrieking: the take; else held at its open pose by the gape (the seam ajar on its light)
      const shrieking = g.shriekT >= 0;
      this.shriekA.time = shrieking ? Math.min(g.shriekT, EATER_GAIT.shriekSeconds - 0.001) : GAPE_AT;
      this.shriekA.setEffectiveWeight(shrieking ? g.wShriek : this.menace.gape * this.gapeScale);
    }
  }

  /** The seam's opening now (0 shut .. 1 the shriek's widest): the scene lights the throat by it. */
  get opening(): number {
    const g = this.state;
    if (g.shriekT >= 0) return Math.sin(Math.PI * Math.min(1, g.shriekT / EATER_GAIT.shriekSeconds));
    return this.menace.gape * this.gapeScale;
  }

  /**
   * After the mixer has posed it: the menace's proportions, then its head turned toward `eye`
   * (world), eased over ~0.2 s, within `headTrack` m and at most `headMax` off the pose's own
   * facing, then rolled over by the menace (`roll`, about the way it faces). Once per step
   * (a paused frame keeps the pose). Allocation-free.
   */
  pose(eye: THREE.Vector3, dt: number): void {
    const h = this.head;
    if (!this.active || !this.fresh) return;
    this.fresh = false;
    const M = this.menaceTuning;
    // the neck drawn out, the forearms and hands further down their bones, the fingers long
    if (this.neck) this.neck.bone.position.multiplyScalar(1 + M.neck);
    // the neck bent forward at its root (about its own x: the bones' frames are the Blender rig's, +x across)
    if (this.neckRoot && M.neckBend) this.neckRoot.bone.rotateX(THREE.MathUtils.degToRad(M.neckBend));
    // hunched over, and the elbows bent back past straight
    const hk = THREE.MathUtils.degToRad(M.hunch) / Math.max(1, this.spine.length);
    for (let i = 0; i < this.spine.length; i++) this.spine[i].bone.rotateX(hk);
    for (let i = 0; i < this.elbows.length; i++) this.elbows[i].bone.rotateX(THREE.MathUtils.degToRad(M.elbow));
    for (let i = 0; i < this.arms.length; i++) this.arms[i].bone.position.multiplyScalar(1 + M.arm);
    const thin = 1 / Math.sqrt(Math.max(0.2, M.finger));
    for (let i = 0; i < this.fingers.length; i++) this.fingers[i].bone.scale.multiply(_f.set(thin, M.finger, thin));
    if (!h || !h.parent) return;
    this.root.updateMatrixWorld(true);
    h.getWorldPosition(_hp);
    _to.subVectors(eye, _hp);
    const d = _to.length();
    const want = d > 0.3 && d < this.headTrack ? 1 : 0;
    this.look += (want - this.look) * (1 - Math.exp(-dt / 0.2));
    if (this.look >= 0.01) {
      _to.multiplyScalar(1 / d);
      h.getWorldQuaternion(_q);
      _f.copy(this.headFwd).applyQuaternion(_q);
      const ang = _f.angleTo(_to);
      if (ang > 1e-4) {
        _qd.setFromUnitVectors(_f, _to);
        // clamped and eased: a share of the turn
        const k = (Math.min(ang, this.headMax) / ang) * this.look;
        _qd.slerp(_q.identity(), 1 - k);
        // world turn -> the head's local rotation: local' = parent^-1 * (qd * world)
        h.getWorldQuaternion(_q);
        _q.premultiply(_qd);
        h.parent.getWorldQuaternion(_qp);
        h.quaternion.copy(_qp.invert().multiply(_q));
      }
    }
    // the roll: over on its side about the way the face points
    const roll = this.menace.roll;
    if (Math.abs(roll) > 1e-4) {
      h.getWorldQuaternion(_q);
      _f.copy(this.headFwd).applyQuaternion(_q);
      _qd.setFromAxisAngle(_f, roll);
      _q.premultiply(_qd);
      h.parent.getWorldQuaternion(_qp);
      h.quaternion.copy(_qp.invert().multiply(_q));
    }
  }
}
