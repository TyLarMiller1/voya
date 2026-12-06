import * as THREE from 'three';
import { ease as easeCurve, type CutsceneEase } from './CutsceneSystem';

/**
 * A camera key a scene directs itself: eye, look-at point (world frame, metres), vertical
 * fov (degrees), and optionally the shot's own light (a face key / fill that belongs to the
 * framing: on with the shot, eased with the move, off when a shot without one takes over).
 */
export interface ShotKey {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  light?: ShotLight | null;
}

/** A shot's light: where it stands, its colour, intensity and reach (a point light, decay 1.6 like BaseScene.addPointLight). */
export interface ShotLight {
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
}

/**
 * ShotMover: the shared camera mover for shots a scene directs itself while the game is
 * still live (no CutsceneSystem run: input, the HUD and the state stay the scene's). It
 * eases one camera from its current pose to a ShotKey over game time with CutsceneSystem's
 * own curves (`ease`), so a scene-directed move and a cutscene move glide identically, and
 * cross-fades the shot's light on one point light the scene lends it.
 *
 * Why not CutsceneSystem: a cutscene is a fixed timeline that owns state `cutscene`, locks
 * input as `cutscene:<id>`, hides the HUD and hands back to first person at its end. The
 * 1.2 bench is none of that: its cuts are keyed on dialogue line events of unknown timing
 * (tuning.json `bench.cues`), the tuning dial stays live under them (input.dialInput, the
 * scope's hint and objective on screen), and it ends when the player solves the puzzle.
 *
 * Allocation-free per frame. Unreal: a CineCameraActor driven by a Level Sequence whose
 * camera cuts the cues trigger (DT_TuningShots / DT_TuningCues); a shot's light is a point
 * light keyed in the same sequence (the `Light*` columns of DT_TuningShots).
 */
export class ShotMover {
  private readonly p0 = new THREE.Vector3();
  private readonly p1 = new THREE.Vector3();
  private readonly q0 = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();
  private static readonly UP = new THREE.Vector3(0, 1, 0);
  private f0 = 50;
  private f1 = 50;
  private t = 0;
  private dur = 0;
  private kind: CutsceneEase = 'inOut';
  /** The light the shots use (lent by the scene; null: shots light nothing). */
  private light: THREE.PointLight | null = null;
  private readonly lc0 = new THREE.Color();
  private readonly lc1 = new THREE.Color();
  private readonly lp0 = new THREE.Vector3();
  private readonly lp1 = new THREE.Vector3();
  private li0 = 0;
  private li1 = 0;
  private ld0 = 1;
  private ld1 = 1;

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  /** Lend the mover a point light for the shots' `light` (it owns its pose and intensity until `releaseLight`). */
  useLight(light: THREE.PointLight | null): void {
    this.light = light;
    if (light) light.intensity = 0;
  }

  /** Give the light back (off), e.g. when the scene needs it for something else. */
  releaseLight(): void {
    if (this.light) this.light.intensity = 0;
    this.light = null;
    this.li0 = this.li1 = 0;
  }

  /** Start at the camera's current pose (e.g. the player's eyes) with no move in flight. */
  from(eye: THREE.Camera, fov: number): void {
    eye.updateMatrixWorld();
    eye.getWorldPosition(this.camera.position);
    eye.getWorldQuaternion(this.camera.quaternion);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.t = this.dur = 0;
  }

  /** From the camera's current pose to `shot` over `dur` s (0 = a hard cut, light included). */
  to(shot: ShotKey, dur: number, kind: CutsceneEase = 'inOut'): void {
    const cam = this.camera;
    cam.updateMatrixWorld();
    cam.getWorldPosition(this.p0);
    cam.getWorldQuaternion(this.q0);
    this.f0 = cam.fov;
    this.p1.copy(shot.pos);
    this.m.lookAt(shot.pos, shot.look, ShotMover.UP);
    this.q1.setFromRotationMatrix(this.m);
    this.f1 = shot.fov;
    const L = this.light;
    if (L) {
      // the light eases from what it is now; a shot without one fades it out where it stands
      this.lp0.copy(L.position);
      this.lc0.copy(L.color);
      this.li0 = L.intensity;
      this.ld0 = L.distance || 1;
      const s = shot.light;
      if (s) {
        this.lp1.copy(s.pos);
        this.lc1.copy(s.color);
        this.li1 = s.intensity;
        this.ld1 = s.distance;
        if (this.li0 <= 0) {
          // from dark: no slide across the room, it comes up in place
          this.lp0.copy(s.pos);
          this.lc0.copy(s.color);
          this.ld0 = s.distance;
        }
      } else {
        this.lp1.copy(this.lp0);
        this.lc1.copy(this.lc0);
        this.ld1 = this.ld0;
        this.li1 = 0;
      }
    }
    this.t = 0;
    this.dur = dur;
    this.kind = kind;
    if (dur <= 0) this.apply(1);
  }

  update(dt: number): void {
    if (this.t >= this.dur) return;
    this.t = Math.min(this.dur, this.t + dt);
    this.apply(easeCurve(this.kind, this.t / this.dur));
  }

  /** No move in flight. */
  get done(): boolean {
    return this.t >= this.dur;
  }

  private apply(k: number): void {
    const cam = this.camera;
    cam.position.lerpVectors(this.p0, this.p1, k);
    cam.quaternion.slerpQuaternions(this.q0, this.q1, k);
    const f = this.f0 + (this.f1 - this.f0) * k;
    if (f !== cam.fov) {
      cam.fov = f;
      cam.updateProjectionMatrix();
    }
    const L = this.light;
    if (L) {
      L.position.lerpVectors(this.lp0, this.lp1, k);
      L.color.copy(this.lc0).lerp(this.lc1, k);
      L.intensity = this.li0 + (this.li1 - this.li0) * k;
      L.distance = this.ld0 + (this.ld1 - this.ld0) * k;
    }
  }
}
