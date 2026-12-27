import * as THREE from 'three';
import { setFigureGlow } from '../../assets/placeholderModels';
import { EaterGait } from '../../chase/EaterGait';
import { MENACE_DEFAULTS } from '../../chase/menaceLogic';
import { reach } from '../shared/armReach';
import { bareEater } from '../shared/eaterBare';

const EATER_GLOW = 0.35;
/** The share of its coming in which it only stands over her, its face splitting; then it comes down. */
const OVER = 0.3;
/** Its seam splits this far in (s): at its widest till the black. */
const SPLIT_AT = 0.1;
/** In her face its head is tipped down by a look at a point this far under her eye (m): the lower petal drops clear of the teeth. */
const TIP = 0.13;
const _h = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * The soul eater in Leah's flat (1.7's power cut, nightWatch.ts): bare, bent under a ceiling it is
 * too tall for. `stand` it at a place, its head tipped over on its side and turned to her, clicking;
 * `reachTo` its hand past her; `charge` it: over her, then its split face down into hers. Its body is
 * the chase's (EaterGait: the takes by the ground it covers, the menace over them), so it moves
 * here as it will in 2.7. Allocation-free per frame.
 * Unreal: the chase's AnimBP; the charge a Level Sequence with its head on a Look At and an offset
 * that lands the `head` bone in front of the camera.
 */
export class DarkEater {
  private readonly mixer: THREE.AnimationMixer;
  private readonly gait: EaterGait;
  private readonly head: THREE.Object3D | null;
  /** The middle of its mouth (its teeth's ring). */
  private readonly mouth: THREE.Object3D | null;
  private readonly teeth: THREE.Object3D[] = [];
  /** From it toward her (unit). */
  private readonly dir = new THREE.Vector3();
  private d0 = 0;
  private split = false;
  private readonly armR: THREE.Object3D[] = [];
  private readonly armL: THREE.Object3D[] = [];
  /** How far it is carried off its feet (its mouth to the middle of her view). */
  private readonly carry = new THREE.Vector3();

  constructor(
    readonly model: THREE.Object3D,
    /** The light in its throat (0 out). */
    private readonly maw: (k: number) => void,
  ) {
    bareEater(model);
    model.visible = false;
    this.mixer = new THREE.AnimationMixer(model);
    this.gait = new EaterGait(model, this.mixer);
    // its arms their own length: held out in her light, the chase's stretch leaves the wrists bare
    this.gait.menaceTuning = { ...this.gait.menaceTuning, arm: 0 };
    this.head = model.getObjectByName('head') ?? null;
    this.mouth = model.getObjectByName('teeth_ring_1') ?? this.head;
    for (const n of ['upperarm_', 'lowerarm_', 'hand_']) {
      const l = model.getObjectByName(`${n}l`);
      const r = model.getObjectByName(`${n}r`);
      if (l) this.armL.push(l);
      if (r) this.armR.push(r);
    }
    model.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = false;
      if (o.name.startsWith('teeth_ring_')) this.teeth.push(o);
    });
  }

  get visible(): boolean {
    return this.model.visible;
  }

  hide(): void {
    this.model.visible = false;
    this.maw(0);
    this.gait.release();
  }

  /** Put it at (x, z), turned to (tx, tz). */
  stand(x: number, z: number, tx: number, tz: number): void {
    const m = this.model;
    if (!this.gait.active) this.gait.begin(false);
    this.gait.menaceTuning.rollRun = MENACE_DEFAULTS.rollRun;
    this.gait.menaceTuning.twitchDeg = MENACE_DEFAULTS.twitchDeg;
    m.position.set(x, 0, z);
    m.rotation.set(0, Math.atan2(tx - x, tz - z), 0);
    m.visible = true;
    setFigureGlow(m, EATER_GLOW);
  }

  /** A snap of its head. */
  jerk(): void {
    this.gait.jerk();
  }

  /** Standing in her light. */
  updateStand(dt: number, eye: THREE.Vector3): void {
    const m = this.model.position;
    this.gait.sense(true, Math.hypot(eye.x - m.x, eye.z - m.z));
    this.gait.step(dt, 0);
    this.pose(dt, eye);
  }

  /** After `updateStand`: its left hand (`left`) or right laid out to `at`, `w` of the way (0 its side). */
  reachTo(left: boolean, at: THREE.Vector3, w: number): void {
    const a = left ? this.armL : this.armR;
    if (a.length < 3 || w <= 0) return;
    this.model.updateMatrixWorld(true);
    a[0].getWorldPosition(_p);
    _p.y += 0.7;
    reach(a[0], a[1], a[2], at, _p, w);
  }

  /** It has her: stood over her, `d` m from her eye along (dx, dz), its face already going. */
  charge(eye: THREE.Vector3, dx: number, dz: number, d: number): void {
    this.dir.set(-dx, 0, -dz);
    this.stand(eye.x + dx * d, eye.z + dz * d, eye.x, eye.z);
    this.d0 = d;
    this.carry.set(0, 0, 0);
    // square to her: no twitch, no roll (its mouth is the picture)
    this.gait.menaceTuning.rollRun = this.gait.menaceTuning.twitchDeg = 0;
    this.split = false;
    setFigureGlow(this.model, 0.8);
  }

  /**
   * `t` s in: it stands over her (OVER of `run`), then its face comes down into hers, `near` m from
   * her eye at `run`, then on over `hold` s to `last` m, worrying at her (`shake` m): the picture
   * goes into its mouth. Returns 0..1: how far it is down.
   */
  updateCharge(dt: number, t: number, run: number, near: number, last: number, hold: number, shake: number, eye: THREE.Vector3): number {
    const k = Math.min(1, t / run);
    const w = THREE.MathUtils.smoothstep(k, OVER, 1);
    const m = this.model;
    if (!this.split && t >= SPLIT_AT) {
      this.split = true;
      this.gait.shriek();
    }
    this.gait.sense(false, this.d0 * (1 - w));
    this.gait.step(dt, 0);
    // (past her eye: a look at it from a hand's breadth would let go)
    _p.copy(eye).addScaledVector(this.dir, 0.6 * w);
    _p.y -= TIP * w;
    this.pose(dt, _p);
    if (this.mouth && w > 0) {
      this.mouth.getWorldPosition(_h).sub(this.carry);
      const over = THREE.MathUtils.clamp((t - run) / hold, 0, 1);
      _p.copy(eye).addScaledVector(this.dir, -THREE.MathUtils.lerp(near, last, over * over));
      const s = k >= 1 ? shake : 0;
      _p.x += Math.sin(t * 61) * s;
      _p.y += Math.sin(t * 47 + 1) * s;
      m.position.sub(this.carry);
      this.carry.copy(_p.sub(_h)).multiplyScalar(w);
      m.position.add(this.carry);
      m.updateMatrixWorld(true);
    }
    return k;
  }

  /** The middle of its head (world). */
  face(out: THREE.Vector3): THREE.Vector3 {
    return this.head ? this.head.getWorldPosition(out) : out.copy(this.model.position).setY(1.7);
  }

  private pose(dt: number, eye: THREE.Vector3): void {
    this.mixer.update(dt);
    this.gait.pose(eye, dt);
    const open = this.gait.opening;
    this.maw(0.8 + 1 * open);
    for (let i = 0; i < this.teeth.length; i++) this.teeth[i].rotateY((dt * open * 5) * (i % 2 ? -1 : 1));
  }
}
