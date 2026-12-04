import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { CollisionWorld } from '../core/Collision';
import type { Surface, System, Vec3Tuple } from '../core/types';

const UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();

/**
 * First-person controller: slow, heavy walk; run; crouch (toggle); head bob;
 * footsteps by surface. Stamina/breathing arrives in Phase 2.
 */
export class PlayerController implements System {
  readonly camera = new THREE.PerspectiveCamera(65, 4 / 3, 0.05, 60);
  /** Feet position. */
  readonly position = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  readonly velocity = new THREE.Vector3();
  readonly state = { running: false, crouched: false, moving: false, grounded: true, surface: 'concrete' as Surface, stamina: 1 };

  /** Scenes may override (young Leah in P.1 is slower and shorter). */
  tuning = { walk: 1.6, run: 3.6, crouch: 0.9, eyeStand: 1.6, eyeCrouch: 0.95, radius: 0.3, stepHeight: 0.32, accel: 9, bobAmount: 0.035 };

  /** When false the camera is driven by a cutscene. */
  controlsCamera = true;

  private world: CollisionWorld | null = null;
  private eye = 1.6;
  private bobPhase = 0;
  private strideDist = 0;
  private vy = 0;

  setWorld(world: CollisionWorld): void {
    this.world = world;
  }

  teleport(pos: Vec3Tuple, yawDeg: number): void {
    this.position.set(pos[0], pos[1], pos[2]);
    this.yaw = THREE.MathUtils.degToRad(yawDeg);
    this.pitch = 0;
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.state.crouched = false;
    this.eye = this.tuning.eyeStand;
    this.syncCamera(0);
  }

  update(dt: number, ctx: GameContext): void {
    const input = ctx.input;
    const t = this.tuning;

    // ----- look -----
    const look = input.getLook(dt, ctx.settings.get('sensitivity'));
    this.yaw -= look.dx;
    this.pitch -= look.dy * (ctx.settings.get('invertY') ? -1 : 1);
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.48, 1.48);

    // ----- crouch toggle (can't stand up under a low ceiling) -----
    if (input.wasPressed('crouch')) {
      if (!this.state.crouched) this.state.crouched = true;
      else if (this.canStand()) this.state.crouched = false;
    }

    // ----- move -----
    const m = input.getMove();
    this.state.moving = Math.hypot(m.x, m.y) > 0.05;
    this.state.running = input.isDown('run') && this.state.moving && !this.state.crouched && m.y > 0.1;
    const speed = this.state.crouched ? t.crouch : this.state.running ? t.run : t.walk;

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.crossVectors(_fwd, UP);
    _move.set(0, 0, 0).addScaledVector(_fwd, m.y).addScaledVector(_right, m.x).multiplyScalar(speed);
    // heavy: ease velocity towards the target
    const k = 1 - Math.exp(-t.accel * dt);
    this.velocity.x += (_move.x - this.velocity.x) * k;
    this.velocity.z += (_move.z - this.velocity.z) * k;

    const before = this.position.clone();
    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    // ----- collision + ground -----
    const height = this.state.crouched ? t.eyeCrouch + 0.15 : t.eyeStand + 0.15;
    if (this.world) {
      this.world.resolveCircle(this.position, t.radius, this.position.y, this.position.y + height, t.stepHeight);
      const g = this.world.groundAt(this.position.x, this.position.z, this.position.y, t.stepHeight, t.radius);
      if (g && g.y >= this.position.y - 0.05) {
        // step up / stay on ground
        this.position.y = g.y;
        this.vy = 0;
        this.state.grounded = true;
        this.state.surface = g.surface;
      } else {
        this.vy -= 9.8 * dt;
        this.position.y += this.vy * dt;
        const floor = g ? g.y : -50;
        if (this.position.y <= floor) {
          this.position.y = floor;
          this.vy = 0;
          this.state.grounded = true;
          if (g) this.state.surface = g.surface;
        } else this.state.grounded = false;
      }
    }

    // ----- footsteps + head bob, by distance actually travelled -----
    const travelled = Math.hypot(this.position.x - before.x, this.position.z - before.z);
    const stride = this.state.running ? 0.95 : this.state.crouched ? 0.55 : 0.75;
    if (this.state.grounded && travelled > 0.0005) {
      this.strideDist += travelled;
      this.bobPhase += (travelled / stride) * Math.PI;
      if (this.strideDist >= stride) {
        this.strideDist -= stride;
        ctx.events.emit('player:footstep', { surface: this.state.surface, running: this.state.running, crouched: this.state.crouched });
      }
    } else {
      // settle the bob back to centre
      this.bobPhase += (Math.round(this.bobPhase / Math.PI) * Math.PI - this.bobPhase) * Math.min(1, dt * 6);
    }

    // eye height eases between stand and crouch
    const targetEye = this.state.crouched ? t.eyeCrouch : t.eyeStand;
    this.eye += (targetEye - this.eye) * Math.min(1, dt * 10);
    this.syncCamera(this.state.running ? 1.6 : 1);
  }

  private canStand(): boolean {
    if (!this.world) return true;
    const ceil = this.world.ceilingAt(this.position.x, this.position.z, this.position.y, this.tuning.radius);
    return ceil - this.position.y > this.tuning.eyeStand + 0.15;
  }

  private syncCamera(bobScale: number): void {
    if (!this.controlsCamera) return;
    const bob = Math.abs(Math.sin(this.bobPhase)) * this.tuning.bobAmount * bobScale;
    const sway = Math.sin(this.bobPhase) * this.tuning.bobAmount * 0.5 * bobScale;
    this.camera.position.set(this.position.x, this.position.y + this.eye - bob, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, sway * 0.15, 'YXZ');
    this.camera.updateMatrixWorld();
  }
}
