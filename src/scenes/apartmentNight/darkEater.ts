import * as THREE from 'three';
import { setFigureGlow } from '../../assets/placeholderModels';
import { EaterGait } from '../../chase/EaterGait';
import { bareEater } from '../shared/eaterBare';

/** The leap out of the run: the last of the charge (s), and how far short of the end its face is on hers. */
const LEAP = 0.26;
const EATER_GLOW = 0.35;
/** Its whole body pitched forward as it runs (rad): its hands on the boards, its back low; and what is left of it in her face. */
const RUN_LEAN = 0.62;
const FACE_LEAN = 0.2;
/** The seam starts to split this far into the run (s): it is at its widest as it lands on her. */
const SPLIT_AT = 0.2;
/** Its mouth is this far ahead of its feet as it lands (m). */
const REACH = 0.8;
/** In her face its head is tipped down by a look at a point this far under her eye (m): the lower petal drops clear of the teeth. */
const TIP = 0.13;
const _h = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * The soul eater in Leah's flat (1.7's power cut, nightWatch.ts): bare, bent under a ceiling it is
 * too tall for. `stand` it at a place, its head tipped over on its side and turned to her, clicking;
 * `charge` it along a line at her on all fours, up into her face with the seam split. Its body is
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
  /** Where it runs from, toward her (unit). */
  private readonly from = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private d0 = 0;
  private screamed = false;
  /** How far the leap carries it off its line (its mouth to the middle of her view). */
  private readonly carry = new THREE.Vector3();

  constructor(
    readonly model: THREE.Object3D,
    /** The light in its throat (0 out). */
    private readonly maw: (k: number) => void,
  ) {
    bareEater(model);
    model.visible = false;
    model.rotation.order = 'YXZ';
    this.mixer = new THREE.AnimationMixer(model);
    this.gait = new EaterGait(model, this.mixer);
    this.head = model.getObjectByName('head') ?? null;
    this.mouth = model.getObjectByName('teeth_ring_1') ?? this.head;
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

  /** It comes: from `d` m along (dx, dz) out from her. */
  charge(eye: THREE.Vector3, dx: number, dz: number, d: number): void {
    this.gait.release();
    this.gait.begin(true);
    this.dir.set(-dx, 0, -dz);
    this.from.set(eye.x + dx * d, 0, eye.z + dz * d);
    this.d0 = d;
    this.screamed = false;
    this.carry.set(0, 0, 0);
    // already in its stride: never seen getting down to it
    this.gait.menaceTuning.rollRun = 13;
    for (let i = 0; i < 12; i++) this.gait.step(0.05, 6);
    this.gait.jerk();
    this.model.rotation.set(0, Math.atan2(-dx, -dz), 0);
    this.model.visible = true;
    setFigureGlow(this.model, 0.8);
  }

  /**
   * `t` s into a run of `run` s that ends with its face `near` m from her eye, then on over
   * `hold` s to `last` m, worrying at her (`shake` m): the picture goes into its mouth. Returns 0..1: how far it is through the run.
   */
  updateCharge(dt: number, t: number, run: number, near: number, last: number, hold: number, shake: number, eye: THREE.Vector3): number {
    const k = Math.min(1, t / run);
    const speed = this.d0 / run;
    const m = this.model;
    m.position.copy(this.from).addScaledVector(this.dir, Math.max(0, this.d0 - near - REACH) * k);
    if (!this.screamed && t > SPLIT_AT) {
      this.screamed = true;
      this.gait.shriek();
    }
    const air = t - (run - LEAP);
    if (air > LEAP * 0.35) this.gait.lunge('air', Math.min(air, LEAP), 0.05, LEAP * 1.5, 0.5);
    m.rotation.x = air > 0 ? THREE.MathUtils.lerp(RUN_LEAN, FACE_LEAN, THREE.MathUtils.smoothstep(air, 0, LEAP)) : RUN_LEAN;
    // where the leap has it already, so its head turns to her from there
    m.position.add(this.carry);
    this.gait.sense(false, this.d0 * (1 - k));
    this.gait.step(dt, speed);
    _p.copy(eye);
    if (air > 0) _p.y -= TIP * THREE.MathUtils.smoothstep(air, 0, LEAP);
    this.pose(dt, _p);
    // off the floor and into her face: its mouth carried to the middle of her view
    if (air > 0 && this.mouth) {
      const w = THREE.MathUtils.smoothstep(air, 0, LEAP);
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

  /** The gait's footfalls this frame. */
  get falls(): number {
    return this.gait.state.falls;
  }
}
