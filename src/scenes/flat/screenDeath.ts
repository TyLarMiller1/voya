import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';

/**
 * A CRT dying on screen (P.1's taking): the picture collapses to a bright horizontal line,
 * the line pinches to a dot in the middle of the glass, and the dot lingers and fades. The
 * scene takes the screen's own static to zero on the same frame (BaseScene.screenGain / its
 * staticGain), so what is left is black glass with this collapsing over it.
 *
 * It is a quad of its own just off the glass (an emissive PS1 material: its brightness is
 * the phosphor's), scaled about the screen's centre: no shader of the screen's is touched, so
 * it works on a rigid prop's `emit_screen` (ScreenDeath.onProp) and on a character's skinned
 * `screen_front` (ScreenDeath.onBone: the quad rides the bone the suit's box is bound to).
 *
 * Timing (SCREEN_DEATH, seconds): `squash` to the line, `pinch` to the dot, `dot` for the
 * afterglow. REDUCE FLASHING: no bright spike and no snap: the picture sinks to the line
 * and the dot over `calm*` and fades at `calmLevel` of the brightness.
 * update() allocates nothing. Unreal: a material parameter curve on the screen's material
 * (scale U/V about 0.5 and an emissive multiplier), triggered from the Sequencer.
 */
export const SCREEN_DEATH = {
  squash: 0.1,
  pinch: 0.18,
  dot: 0.75,
  line: 0.035,
  dotSize: 0.07,
  level: 2.4,
  calmSquash: 0.5,
  calmPinch: 0.5,
  calmDot: 0.9,
  calmLevel: 0.4,
};

const _scale = new THREE.Matrix4();
const _box = new THREE.Box3();
const _c = new THREE.Vector3();

export class ScreenDeath {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial;
  private t = -1;
  private calm = false;
  private readonly base = new THREE.Matrix4();

  /**
   * `parent`: what the glass moves with; `at`: the glass's centre in the parent's frame, its
   * +X along the picture's width, +Y its height, +Z out of the glass; `w`, `h` the picture (m).
   */
  constructor(parent: THREE.Object3D, at: THREE.Matrix4, private readonly w: number, private readonly h: number, own: <T extends THREE.Material>(m: T) => T) {
    this.material = own(createPS1Material({ color: '#000000', emissive: '#e8f2ff', noSnap: true }));
    this.material.polygonOffset = true;
    this.material.polygonOffsetFactor = -2;
    this.material.polygonOffsetUnits = -2;
    this.material.emissiveIntensity = 0;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.material);
    this.mesh.name = 'screen_death';
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.base.copy(at);
    this.mesh.matrix.copy(at);
    parent.add(this.mesh);
  }

  /** On a rigid screen mesh (a prop's `emit_screen`, its glass facing the mesh's +Z). */
  static onProp(screen: THREE.Mesh, own: <T extends THREE.Material>(m: T) => T): ScreenDeath {
    if (!screen.geometry.boundingBox) screen.geometry.computeBoundingBox();
    _box.copy(screen.geometry.boundingBox!);
    _box.getCenter(_c);
    const at = new THREE.Matrix4().makeTranslation(_c.x, _c.y, _box.max.z + 0.0015);
    return new ScreenDeath(screen, at, _box.max.x - _box.min.x, _box.max.y - _box.min.y, own);
  }

  /**
   * On a character's skinned screen (`screen_front`, its glass facing the model's +Z in the
   * bind pose), carried by `bone` (the chest the suit's box is bound to). Null without the bone.
   */
  static onBone(screen: THREE.Mesh, bone: string, own: <T extends THREE.Material>(m: T) => T): ScreenDeath | null {
    const sk = screen as THREE.SkinnedMesh;
    const i = sk.skeleton ? sk.skeleton.bones.findIndex((b) => b.name === bone) : -1;
    if (i < 0) return null;
    if (!sk.geometry.boundingBox) sk.geometry.computeBoundingBox();
    _box.copy(sk.geometry.boundingBox!);
    _box.getCenter(_c);
    // bind space -> the bone's own frame
    const at = new THREE.Matrix4().makeTranslation(_c.x, _c.y, _box.max.z + 0.002);
    at.premultiply(sk.bindMatrix).premultiply(sk.skeleton.boneInverses[i]);
    return new ScreenDeath(sk.skeleton.bones[i], at, _box.max.x - _box.min.x, _box.max.y - _box.min.y, own);
  }

  get running(): boolean {
    return this.t >= 0;
  }

  /** The picture collapses from now (`calm`: REDUCE FLASHING). */
  start(calm: boolean): void {
    this.t = 0;
    this.calm = calm;
    this.mesh.visible = true;
    this.apply();
  }

  /** Gone at once (a skip). */
  stop(): void {
    this.t = -1;
    this.mesh.visible = false;
    this.material.emissiveIntensity = 0;
  }

  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    this.apply();
  }

  private apply(): void {
    const S = SCREEN_DEATH;
    const squash = this.calm ? S.calmSquash : S.squash;
    const pinch = this.calm ? S.calmPinch : S.pinch;
    const dot = this.calm ? S.calmDot : S.dot;
    const level = this.calm ? S.calmLevel : S.level;
    const t = this.t;
    if (t >= squash + pinch + dot) {
      this.stop();
      return;
    }
    const a = Math.min(1, t / squash);
    const b = Math.min(1, Math.max(0, (t - squash) / pinch));
    const c = Math.max(0, (t - squash - pinch) / dot);
    const ea = a * a * (3 - 2 * a);
    const eb = b * b;
    const dotY = (S.dotSize * this.w) / this.h;
    const sy = 1 + (S.line - 1) * ea + (dotY - S.line) * eb;
    const sx = 1 + (S.dotSize - 1) * eb;
    // the phosphor: the whole picture's light crowded into the line, then the dot, then its afterglow
    const k = this.calm ? 1 - 0.3 * a : 0.45 + 0.55 * ea;
    this.material.emissiveIntensity = level * k * (1 - c) * (1 - c);
    this.mesh.matrix.copy(this.base).multiply(_scale.makeScale(sx, sy, 1));
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}
