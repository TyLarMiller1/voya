import * as THREE from 'three';
import { EATER_GAIT, GAIT_DEFAULTS, GaitState, type GaitTuning } from './gaitLogic';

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

/**
 * EaterGait: the eater's body on the chase (GaitState's rules on its mixer). It owns the
 * locomotion actions of the model's mixer (the Takes' own, by clip) while the chase runs: every
 * action plays at time scale 0 and the gait sets its time from the ground covered and its
 * weight from the blend each frame, then the mixer poses the bones once. After the pose its head
 * is turned toward her (`track`: within `headTrack` m, at most `headMax` off its body, eased), so
 * a body that jerks and lopes carries a head that never leaves her.
 *
 * `step(dt, speed)` each frame before the mixer's update; `pose()` after it (the head);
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
    this.look = 0;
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
  shriek(): void {
    this.state.shriek();
  }

  /** Advance the gait at ground speed `speed` (m/s) and set the actions' times and weights (call before the mixer's update). */
  step(dt: number, speed: number): void {
    if (!this.active) return;
    this.state.step(dt, speed, this.tuning);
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
      this.shriekA.time = g.shriekT >= 0 ? Math.min(g.shriekT, EATER_GAIT.shriekSeconds - 0.001) : 0;
      this.shriekA.setEffectiveWeight(g.wShriek);
    }
  }

  /**
   * After the mixer has posed it: its head turned toward `eye` (world), eased over ~0.2 s, within
   * `headTrack` m and at most `headMax` off the pose's own facing. Allocation-free.
   */
  pose(eye: THREE.Vector3, dt: number): void {
    const h = this.head;
    if (!this.active || !h || !h.parent) return;
    this.root.updateMatrixWorld(true);
    h.getWorldPosition(_hp);
    _to.subVectors(eye, _hp);
    const d = _to.length();
    const want = d > 0.3 && d < this.headTrack ? 1 : 0;
    this.look += (want - this.look) * (1 - Math.exp(-dt / 0.2));
    if (this.look < 0.01) return;
    _to.multiplyScalar(1 / d);
    h.getWorldQuaternion(_q);
    _f.copy(this.headFwd).applyQuaternion(_q);
    const ang = _f.angleTo(_to);
    if (ang < 1e-4) return;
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
