import * as THREE from 'three';
import { talk } from '../../assets/modelAnimation';
import { FaceExpressions, FACE_LIDS, hasFaceVariant, type FaceAssetSource } from '../shared/faceExpressions';
import type { EyeLids } from '../shared/eyelids';
import { FACE_POSES, Startle, approach, dartAt, hash01, sobAt, tremor, type ActingFace } from './actingLogic';

/**
 * A cast member acting over their take (P.1's family; owner: "they look and move like early-2000s
 * puppets: stiff, faces flat while the voices plead and panic"). The takes carry the business
 * (A_Father_Strap / Brace / Order, A_Mother_KneelOffer / Fret / Dread, A_LeahYoung_Hush...);
 * this layer, applied after the mixer each frame, carries the life on top of them:
 *  - the face: an expression (actingLogic FACE_POSES) on the brow and mouth-corner bones, eased
 *    in, with the painted atlas swapped to match (faceExpressions.ts: terror, cry, shout, fear,
 *    sad), the lids held to the expression's opening (EyeLids, with blinks of its own so a held
 *    stare is never dead) and the mouth's rest opening while they are not speaking;
 *  - the fear in the body: shoulders up, the chest curled, a quick shallow breath, hands that
 *    shake (`fear`, eased; a face raises it);
 *  - startles: `flinch(k)` kicks a damped spring: the shoulders snap up, the head ducks and
 *    turns from the sound, the chest curls, a blink and a gasp on the jaw;
 *  - the head: turned to a point (the one speaking, a sound) with a quick turn and a slower
 *    settle, darting while it listens (no eye bones: the head does the eyes' work);
 *  - a sob's hitches (`sob`).
 * Rotations are about the character's own axes (model frame: +X their left, +Y up, +Z facing),
 * turned into each bone's parent frame, parents first. Allocation-free per frame.
 *
 * Unreal: an Anim Blueprint layer after the take's slot (Transform (Modify) Bone nodes whose
 * alphas are these curves; the face a pose asset per expression), set from the Level Sequence
 * or DT_Acting by line.
 */
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const _mq = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _r = new THREE.Quaternion();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _hp = new THREE.Vector3();
const _m3 = new THREE.Matrix3();
const _m4 = new THREE.Matrix4();
const _dart = { yaw: 0, pitch: 0 };

/** Tuning of one actor's layer (scenes.json p1 tuning `act*`, read by p1.ts). */
export interface ActingTuning {
  /** How much of a face's bone pose is laid on (1 = FACE_POSES as written). */
  face: number;
  /** Seconds to ease into a new face. */
  faceIn: number;
  /** Shoulders up at full fear (radians). */
  shoulders: number;
  /** The hands' shake at full fear (radians). */
  shake: number;
  /** The head's turn to a look target at most (radians off the body's facing). */
  lookMax: number;
  /** The startle's depth at strength 1 (radians of curl). */
  flinch: number;
}

export const ACTING_DEFAULTS: ActingTuning = { face: 1, faceIn: 0.25, shoulders: 0.12, shake: 0.05, lookMax: 1.1, flinch: 0.16 };

export class CastActor {
  private readonly bones: Record<string, THREE.Object3D | null> = {};
  /**
   * Every bone the layer moves, with the take's pose under it and what the layer wrote: a bone
   * the take does not key (the mixer leaves it alone) is put back on its base before the layer
   * is laid on again, so nothing accumulates frame to frame.
   */
  private readonly tracked: { bone: THREE.Object3D; basePos: THREE.Vector3; baseQuat: THREE.Quaternion; wrotePos: THREE.Vector3; wroteQuat: THREE.Quaternion }[] = [];
  private readonly face: FaceExpressions | null;
  private expr: ActingFace = 'neutral';
  /** The face bones' pose now (blended toward FACE_POSES[expr]). */
  private browIn = 0;
  private browUp = 0;
  private cornerOut = 0;
  private cornerUp = 0;
  private jawRest = 0;
  private fearTo = 0;
  private fearNow = 0.25;
  private readonly startle = new Startle(2.4, 0.5);
  /** The side the last startle turned the head from (-1 / +1). */
  private flinchSide = 1;
  private lookOn = false;
  private readonly look = new THREE.Vector3();
  private lookW = 0;
  private lookTau = 0.3;
  private lookYaw = 0;
  private lookPitch = 0;
  private sobTo = 0;
  private sobNow = 0;
  private sobT = 0;
  private t = 0;
  /** This frame's startle and sob (set by ease()). */
  private fl = 0;
  private sobK = 0;
  private nextBlink = 2;
  /** Darts while listening (0 = none, 1 = full). */
  dartK = 1;
  /** Speaking now (the lip flap owns the jaw): set by the scene from the dialogue events. */
  speaking = false;
  /**
   * Out of the eye's view (set by the scene each frame): the layer only eases its state on
   * (face, fear, startle), poses nothing and commits nothing, so the bones show the take until
   * it is seen again and nothing is left over (restoreBase sees the take's own pose).
   */
  unseen = false;

  constructor(
    readonly obj: THREE.Object3D,
    readonly key: string,
    assets: FaceAssetSource | null,
    private readonly lids: EyeLids | null,
    private readonly tune: ActingTuning,
    private readonly seed = 0,
  ) {
    for (const n of ['spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'neck_01', 'head', 'hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r', 'brow_l', 'brow_r', 'lip_corner_l', 'lip_corner_r']) {
      const bone = obj.getObjectByName(n) ?? null;
      this.bones[n] = bone;
      if (bone) {
        this.tracked.push({ bone, basePos: bone.position.clone(), baseQuat: bone.quaternion.clone(), wrotePos: new THREE.Vector3(NaN), wroteQuat: new THREE.Quaternion(NaN) });
      }
    }
    this.face = assets ? FaceExpressions.for(obj, assets) : null;
    this.nextBlink = 1 + 2 * hash01(seed, 1);
  }

  /** The face now (the one asked for last). */
  get current(): ActingFace {
    return this.expr;
  }

  /** Wear `expr`: the bones ease to it, the painted face and the lids change now. */
  setFace(expr: ActingFace): void {
    if (expr === this.expr) return;
    this.expr = expr;
    const painted = expr === 'neutral' || hasFaceVariant(this.key, expr) ? expr : expr === 'terror' ? 'fear' : expr === 'cry' ? 'sad' : 'neutral';
    this.face?.set(painted);
    this.lids?.hold(expr === 'neutral' ? null : FACE_LIDS[expr]);
  }

  /** The fear in the body at least (0..1; a face may ask for more), eased toward over ~a second. */
  setFear(k: number): void {
    this.fearTo = Math.max(0, Math.min(1, k));
  }

  /** A startle of `strength` (0..1+), the head turned from a sound on `side` (-1 their right, +1 their left, 0 none). */
  flinch(strength: number, side = 0): void {
    this.startle.kick(strength);
    this.flinchSide = side === 0 ? (hash01(this.seed, this.t) < 0.5 ? -1 : 1) : side;
    if (strength > 0.35) this.lids?.blink();
  }

  /** Turn the head to world point (x, y, z): `tau` s to get there (a sound: quick; a speaker: slower). */
  lookAt(x: number, y: number, z: number, tau = 0.3): void {
    this.look.set(x, y, z);
    this.lookOn = true;
    this.lookTau = tau;
  }

  /** Hand the head back to the take. */
  lookOff(): void {
    this.lookOn = false;
  }

  /** Crying: the sob's hitches through the chest and head (0..1). */
  setSob(k: number): void {
    this.sobTo = Math.max(0, Math.min(1, k));
  }

  /** After the takes (and the lip flap) have posed the body. */
  apply(dt: number): void {
    const o = this.obj;
    if (!o.visible) return;
    this.t += dt;
    if (this.unseen) {
      this.ease(dt);
      return;
    }
    // split in steps that read their inputs from fields: each stays small enough for V8 to
    // inline its helpers, so no double is boxed across a call (the allocation bound)
    this.restoreBase();
    this.ease(dt);
    o.getWorldQuaternion(_mq);
    this.poseBody();
    this.poseHead(dt);
    this.poseHands();
    this.poseFace();
    this.stepBlink(dt);
    o.updateMatrixWorld(true);
  }

  /** A bone the take left alone goes back to its base before the layer is laid on again. */
  private restoreBase(): void {
    for (let i = 0; i < this.tracked.length; i++) {
      const k = this.tracked[i];
      if (k.bone.position.equals(k.wrotePos)) k.bone.position.copy(k.basePos);
      else k.basePos.copy(k.bone.position);
      if (k.bone.quaternion.equals(k.wroteQuat)) k.bone.quaternion.copy(k.baseQuat);
      else k.baseQuat.copy(k.bone.quaternion);
    }
  }

  /** The face, the fear, the sob and the startle eased on by `dt`. */
  private ease(dt: number): void {
    const tune = this.tune;
    const p = FACE_POSES[this.expr];
    const tau = Math.max(0.02, tune.faceIn) / 3;
    this.browIn = approach(this.browIn, p.browIn * tune.face, tau, dt);
    this.browUp = approach(this.browUp, p.browUp * tune.face, tau, dt);
    this.cornerOut = approach(this.cornerOut, p.cornerOut * tune.face, tau, dt);
    this.cornerUp = approach(this.cornerUp, p.cornerUp * tune.face, tau, dt);
    this.jawRest = approach(this.jawRest, p.jaw, tau, dt);
    this.fearNow = approach(this.fearNow, Math.max(this.fearTo, p.tense), 0.8, dt);
    this.sobNow = approach(this.sobNow, this.sobTo, 0.6, dt);
    if (this.sobNow > 0.01) this.sobT += dt;
    this.fl = this.startle.step(dt);
    this.sobK = this.sobNow > 0.01 ? this.sobNow * sobAt(this.seed, this.sobT) : 0;
  }

  /** The chest curled by fear, a startle and the sob's catches; the breath quick and shallow; the shoulders up. */
  private poseBody(): void {
    const b = this.bones;
    const tune = this.tune;
    const fear = this.fearNow;
    const fl = this.fl;
    const sob = this.sobK;
    const breathHz = 0.3 + 0.55 * fear;
    const breath = Math.sin(this.t * 2 * Math.PI * breathHz + this.seed) * (0.006 + 0.012 * fear);
    this.turn(b.spine_02, AX_X, breath + 0.05 * fl + 0.03 * sob);
    this.turn(b.spine_03, AX_X, 0.025 * fear + tune.flinch * 0.6 * fl + 0.04 * sob);
    const sh = tune.shoulders * (0.6 * fear + 1.4 * Math.max(0, fl)) + 0.05 * sob;
    this.turn(b.clavicle_l, AX_Z, sh);
    this.turn(b.clavicle_r, AX_Z, -sh);
  }

  /** The head: the look, the darts, the startle's duck and turn from the sound. */
  private poseHead(dt: number): void {
    const b = this.bones;
    const tune = this.tune;
    const fear = this.fearNow;
    const fl = this.fl;
    if (this.lookOn && b.head) {
      b.head.getWorldPosition(_hp);
      const dx = this.look.x - _hp.x;
      const dz = this.look.z - _hp.z;
      _v.set(dx, 0, dz).applyQuaternion(_r.copy(_mq).invert());
      let yaw = Math.atan2(_v.x, _v.z);
      yaw = Math.max(-tune.lookMax, Math.min(tune.lookMax, yaw));
      const pitch = Math.max(-0.4, Math.min(0.35, Math.atan2(_hp.y - this.look.y, Math.hypot(dx, dz))));
      this.lookYaw = approach(this.lookYaw, yaw, this.lookTau, dt);
      this.lookPitch = approach(this.lookPitch, pitch * 0.6, this.lookTau, dt);
      this.lookW = approach(this.lookW, 1, this.lookTau, dt);
    } else {
      this.lookW = approach(this.lookW, 0, 0.5, dt);
    }
    dartAt(this.seed, this.t, fear, _dart);
    const dk = this.dartK * (0.4 + 0.6 * fear) * (1 - Math.min(1, Math.abs(fl) * 2));
    const yaw = this.lookYaw * this.lookW + _dart.yaw * dk - 0.25 * this.flinchSide * Math.max(0, fl);
    const pitch = this.lookPitch * this.lookW + _dart.pitch * dk + 0.18 * fl * tune.flinch / 0.16 + 0.05 * this.sobK;
    this.turn(b.neck_01, AX_Y, yaw * 0.35);
    this.turn(b.neck_01, AX_X, pitch * 0.35);
    this.turn(b.head, AX_Y, yaw * 0.65);
    this.turn(b.head, AX_X, pitch * 0.65);
  }

  /** The hands shake with fear, a startle and the sob. */
  private poseHands(): void {
    const b = this.bones;
    const t = this.t;
    const shake = this.tune.shake * (this.fearNow * this.fearNow + 0.6 * Math.max(0, this.fl) + 0.3 * this.sobK);
    if (shake <= 0.0005) return;
    this.turn(b.hand_l, AX_X, shake * tremor(this.seed, t));
    this.turn(b.hand_r, AX_X, shake * tremor(this.seed + 5, t));
    this.turn(b.lowerarm_l, AX_Z, 0.4 * shake * tremor(this.seed + 9, t));
    this.turn(b.lowerarm_r, AX_Z, 0.4 * shake * tremor(this.seed + 13, t));
  }

  /** The brows and mouth corners (their left +x), and the mouth at rest when not speaking. */
  private poseFace(): void {
    const b = this.bones;
    const t = this.t;
    const fear = this.fearNow;
    const sob = this.sobK;
    const tr = fear > 0.6 ? 0.00025 * tremor(this.seed + 2, t) : 0;
    this.offset(b.brow_l, -this.browIn, this.browUp + tr);
    this.offset(b.brow_r, this.browIn, this.browUp + tr);
    this.offset(b.lip_corner_l, this.cornerOut, this.cornerUp + 0.5 * tr - 0.0012 * sob);
    this.offset(b.lip_corner_r, -this.cornerOut, this.cornerUp + 0.5 * tr - 0.0012 * sob);
    // parted by the face, a gasp on a startle, the sob's catch
    if (!this.speaking) talk(this.obj, Math.min(1, this.jawRest + 0.45 * Math.max(0, this.fl) + 0.25 * sob + (fear > 0.8 ? 0.04 * tremor(this.seed + 4, t) : 0)));
  }

  /** A blink of its own while the lids are held (a held stare is never dead). */
  private stepBlink(dt: number): void {
    this.nextBlink -= dt;
    if (this.nextBlink > 0) return;
    this.nextBlink = (this.expr === 'terror' ? 3.5 : this.expr === 'cry' ? 1.6 : 2.6) * (0.6 + 0.8 * hash01(this.seed + 11, this.t));
    if (this.lids?.holding) this.lids.blink();
  }

  /**
   * Call once a frame after every layer over the takes (this one and the scene's own: a glance,
   * a reach, a tremble): what the bones hold now is what the next apply() takes as untouched by
   * the mixer, so no layer over a held channel ever accumulates frame on frame.
   */
  commit(): void {
    if (this.unseen) return;
    for (let i = 0; i < this.tracked.length; i++) {
      const k = this.tracked[i];
      k.wrotePos.copy(k.bone.position);
      k.wroteQuat.copy(k.bone.quaternion);
    }
  }

  /** Turn bone `bone` by `angle` about the character's own axis `axis` (model frame), in its parent's frame. */
  private turn(bone: THREE.Object3D | null, axis: THREE.Vector3, angle: number): void {
    if (!bone || !bone.parent || Math.abs(angle) < 1e-5) return;
    bone.parent.getWorldQuaternion(_pq);
    // world rotation = M * R(axis, angle) * M^-1; local = P^-1 * world * P
    _r.setFromAxisAngle(axis, angle);
    _q.copy(_mq).multiply(_r);
    _r.copy(_mq).invert();
    _q.multiply(_r);
    _r.copy(_pq).invert().multiply(_q).multiply(_pq);
    bone.quaternion.premultiply(_r);
  }

  /** Move face bone `bone` by (x their left, y up) metres of the character's frame. */
  private offset(bone: THREE.Object3D | null, x: number, y: number): void {
    if (!bone || !bone.parent || (Math.abs(x) < 1e-7 && Math.abs(y) < 1e-7)) return;
    bone.parent.updateWorldMatrix(true, false);
    // the character's frame -> world (rotation and scale of the model) -> the parent's local
    _v.set(x, y, 0);
    _m3.setFromMatrix4(this.obj.matrixWorld);
    _v.applyMatrix3(_m3);
    _m4.copy(bone.parent.matrixWorld).invert();
    _m3.setFromMatrix4(_m4);
    _v.applyMatrix3(_m3);
    bone.position.add(_v);
  }
}
