import * as THREE from 'three';
import { QUALITY } from '../../rendering/quality';
import type { GameContext } from '../../core/Game';
import { createPS1Material } from '../../rendering/ps1Material';

/**
 * Leah's eye at the front door's peephole (1.7, "Through the peephole: an empty hallway, lit by a
 * flickering bulb. Down at the end, something just out of the light. The player blinks, and it's
 * gone."): a real fisheye look-through, not a vignette.
 *
 * How it is drawn (two passes, both through the PS1 pipeline):
 *  1. `render()` (the scene's beforeRender) draws the landing from the lens (`at`, looking out along
 *     +Z, the door's outside) with a very wide rectilinear camera (FOV_DEG) into a small square
 *     target (RT_SIZE, nearest: the hallway's pixels stay chunky);
 *  2. that picture is laid on a disc in front of a viewer camera parked off the set (OFFSTAGE, under
 *     the street, nothing else in its 3 m frustum); the scene draws the disc as its frame
 *     (`ctx.activeCamera = camera`). The disc's UVs are bent into an equidistant fisheye
 *     (`fisheyeRadius`: a point at angle theta from the lens's axis sits at r = theta / thetaMax on the
 *     disc), so the middle of the hall is magnified and its ends curl round the rim, the way a
 *     door viewer shows a corridor. A black surround, a brass bezel and the dark of the lens's
 *     own glass close it in; the renderer's vignette and chroma bleed (scene-owned post, reset on
 *     exit) soften the rim.
 * The eye can move a little in the viewer: the player's look turns the lens camera within LOOK_YAW /
 * LOOK_PITCH of the door's axis (player.lookLimit, eased at the edge), so she can find the end of
 * the hall herself. `blink()` closes two lids over the disc (BLINK_SHUT / HOLD / OPEN: heavier than
 * a resting blink); `onShut` runs on the frame they meet (the scene hides what was there).
 *
 * Nothing per frame allocates; the target, the disc and the materials are made once (load) and
 * freed by dispose(). The extra pass only runs while the eye is at the door.
 * Unreal: a SceneCapture2D at the lens (FOV 150, a 384 render target) shown on a disc in front of a
 * peephole camera, the fisheye in the disc's material (UV remap); the lids a widget animation.
 */

/** The lens camera's full field of view (degrees, rectilinear, square target). */
export const FOV_DEG = 150;
/** The disc shows rays out to this angle from the axis (degrees): just inside the camera's half-angle. */
export const THETA_MAX_DEG = 74;
/** The hallway picture's size in pixels (square). */
export const RT_SIZE = 384;
/** How far the eye may look round inside the viewer (degrees). */
export const LOOK_YAW = 32;
export const LOOK_PITCH = 18;
/** The blink: lids shut, held, open (s). */
export const BLINK_SHUT = 0.13;
export const BLINK_HOLD = 0.12;
export const BLINK_OPEN = 0.24;
/** Where the viewer camera waits, out of every set's way (under the street, the street being 8 m down). */
const OFFSTAGE = new THREE.Vector3(0, -60, 0);
/** The disc: its distance in front of the viewer and its radius (fills ~92 % of the frame's height). */
const DISC_D = 0.5;
const VIEW_FOV = 50;
const DISC_R = DISC_D * Math.tan(THREE.MathUtils.degToRad(VIEW_FOV / 2)) * 0.92;
const RINGS = 14;
const SEGMENTS = 48;

/**
 * The equidistant fisheye: a ray `theta` radians off the lens's axis sits at r = theta / thetaMax on
 * the disc (0 centre, 1 rim); the rectilinear target holds it at tan(theta) / tan(half-FOV) of its
 * half-width. Returns that target radius (0..1) for a disc radius `r`.
 */
export function fisheyeRadius(r: number, thetaMaxDeg = THETA_MAX_DEG, fovDeg = FOV_DEG): number {
  const theta = Math.min(1, Math.max(0, r)) * THREE.MathUtils.degToRad(thetaMaxDeg);
  return Math.tan(theta) / Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
}

/** 0 open .. 1 shut, `t` seconds into a blink (-1: none). */
export function lidAmount(t: number): number {
  if (t < 0) return 0;
  const s = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  if (t < BLINK_SHUT) return s(t / BLINK_SHUT);
  if (t < BLINK_SHUT + BLINK_HOLD) return 1;
  return 1 - s((t - BLINK_SHUT - BLINK_HOLD) / BLINK_OPEN);
}

export class Peephole {
  /** The viewer camera: the scene's frame while the eye is at the door. */
  readonly camera = new THREE.PerspectiveCamera(VIEW_FOV, 4 / 3, 0.05, 3);
  /** The lens: looks out onto the landing. */
  readonly lens = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.03, 30);
  readonly target: THREE.WebGLRenderTarget;
  private readonly rig = new THREE.Group();
  private readonly lidTop: THREE.Mesh;
  private readonly lidBottom: THREE.Mesh;
  private readonly ownGeos: THREE.BufferGeometry[] = [];
  private readonly ownMats: THREE.Material[] = [];
  private active = false;
  private blinkT = -1;
  private shutFired = false;
  /** The lens's rest heading (radians; +Z out of the door is PI). */
  private baseYaw = Math.PI;
  /** Runs on the frame the lids meet. */
  onShut: (() => void) | null = null;

  /** `type`: the main frame's target type (half float where the GPU renders to it, else bytes). */
  constructor(scene: THREE.Scene, at: readonly [number, number, number], type: THREE.TextureDataType = THREE.UnsignedByteType) {
    // the graphics tier's extra-pass scale (quality.ts `mirror`: 192 on low, 288 on medium), fixed for the scene's life
    const side = Math.max(64, Math.round(RT_SIZE * QUALITY.mirror));
    this.target = new THREE.WebGLRenderTarget(side, side, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      generateMipmaps: false,
      type,
    });
    this.lens.position.set(at[0], at[1], at[2]);
    this.lens.rotation.set(0, this.baseYaw, 0, 'YXZ');
    this.camera.position.copy(OFFSTAGE);
    this.camera.rotation.set(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.rig.position.copy(OFFSTAGE);
    this.rig.name = 'peephole_rig';
    scene.add(this.rig);

    // the disc, its UVs bent into the fisheye
    const disc = new THREE.RingGeometry(0, DISC_R, SEGMENTS, RINGS);
    const pos = disc.getAttribute('position') as THREE.BufferAttribute;
    const uv = disc.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r = Math.hypot(x, y) / DISC_R;
      const k = r > 1e-6 ? (fisheyeRadius(r) * 0.5) / r : 0;
      uv.setXY(i, 0.5 + (x / DISC_R) * k, 0.5 + (y / DISC_R) * k);
    }
    this.ownGeos.push(disc);
    // the glass: the hallway's own light through a dim, slightly green lens
    const glass = this.mat(createPS1Material({ color: '#000000', emissive: '#d4e0cc', noSnap: true }));
    glass.emissiveMap = this.target.texture;
    glass.fog = false;
    const discMesh = new THREE.Mesh(disc, glass);
    discMesh.position.set(0, 0, -DISC_D);
    discMesh.name = 'peephole_glass';
    this.rig.add(discMesh);
    // the brass ring of the viewer and the black of the door round it
    const bezel = new THREE.RingGeometry(DISC_R * 0.985, DISC_R * 1.07, SEGMENTS, 1);
    this.ownGeos.push(bezel);
    const brass = this.mat(createPS1Material({ color: '#000000', emissive: '#3a2c14', noSnap: true }));
    brass.fog = false;
    const bezelMesh = new THREE.Mesh(bezel, brass);
    bezelMesh.position.set(0, 0, -DISC_D + 0.001);
    this.rig.add(bezelMesh);
    const black = this.mat(createPS1Material({ color: '#000000', emissive: '#000000', noSnap: true }));
    black.fog = false;
    const surround = new THREE.PlaneGeometry(4, 4);
    this.ownGeos.push(surround);
    const back = new THREE.Mesh(surround, black);
    back.position.set(0, 0, -DISC_D - 0.01);
    this.rig.add(back);
    // the lids: two black planes that meet over the disc
    const lid = new THREE.PlaneGeometry(1.2, DISC_R * 1.3);
    this.ownGeos.push(lid);
    this.lidTop = new THREE.Mesh(lid, black);
    this.lidBottom = new THREE.Mesh(lid, black);
    this.lidTop.renderOrder = this.lidBottom.renderOrder = 4;
    this.rig.add(this.lidTop, this.lidBottom);
    this.placeLids(0);
    this.rig.visible = false;
  }

  private mat<T extends THREE.Material>(m: T): T {
    this.ownMats.push(m);
    return m;
  }

  get isActive(): boolean {
    return this.active;
  }

  /** True while the lids are moving. */
  get blinking(): boolean {
    return this.blinkT >= 0;
  }

  /**
   * The eye to the door: the frame becomes the viewer (`ctx.activeCamera`), the player's look is held
   * in the viewer's cone and turns the lens. `favour` (radians, + toward world +X when the door
   * faces +Z): an eye pressed to a door viewer off its axis sees down one end of the corridor; the
   * lens opens turned that much and the cone (LOOK_YAW, widened by half of it) is centred half-way,
   * so she can still look straight out.
   */
  open(ctx: GameContext, favour = 0): void {
    this.active = true;
    this.rig.visible = true;
    this.blinkT = -1;
    this.placeLids(0);
    ctx.activeCamera = this.camera;
    const p = ctx.player;
    this.yaw0 = p.yaw;
    this.pitch0 = p.pitch;
    p.pitch = 0;
    p.yaw = this.yaw0 + favour;
    p.lookLimit = {
      yaw: this.yaw0 + favour / 2,
      yawRange: THREE.MathUtils.degToRad(LOOK_YAW) + Math.abs(favour) / 2,
      pitchMin: -THREE.MathUtils.degToRad(LOOK_PITCH),
      pitchMax: THREE.MathUtils.degToRad(LOOK_PITCH),
      soft: 0.12,
    };
    this.aim(ctx);
  }

  private yaw0 = 0;
  private pitch0 = 0;

  /** Back from the door: the player's own eyes, her look as it was. */
  close(ctx: GameContext): void {
    if (!this.active) return;
    this.active = false;
    this.rig.visible = false;
    this.blinkT = -1;
    if (ctx.activeCamera === this.camera) ctx.activeCamera = ctx.player.camera;
    ctx.player.lookLimit = null;
    ctx.player.yaw = this.yaw0;
    ctx.player.pitch = this.pitch0;
  }

  /** One blink now. */
  blink(): void {
    this.blinkT = 0;
    this.shutFired = false;
  }

  /** The lens turned by the player's look (relative to her heading at the door). */
  private aim(ctx: GameContext): void {
    let dy = ctx.player.yaw - this.yaw0;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.lens.rotation.set(ctx.player.pitch, this.baseYaw + dy, 0, 'YXZ');
    this.lens.updateMatrixWorld();
  }

  /** The lens's direction now (world, unit): what the eye is looking at through the door. */
  lookDir(out: THREE.Vector3): THREE.Vector3 {
    return this.lens.getWorldDirection(out);
  }

  update(dt: number, ctx: GameContext): void {
    if (!this.active) return;
    this.aim(ctx);
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const k = lidAmount(this.blinkT);
      this.placeLids(k);
      if (!this.shutFired && this.blinkT >= BLINK_SHUT) {
        this.shutFired = true;
        this.onShut?.();
      }
      if (this.blinkT >= BLINK_SHUT + BLINK_HOLD + BLINK_OPEN) {
        this.blinkT = -1;
        this.placeLids(0);
      }
    }
  }

  /** Lids at `k` (0 open, 1 shut): each covers half the disc at 1, with a little overlap. */
  private placeLids(k: number): void {
    const h = DISC_R * 1.3;
    const reach = DISC_R * 1.02 * k;
    // a lid's inner edge sits at +-(DISC_R + margin) open and at 0 shut
    const edge = DISC_R * 1.08 - reach;
    this.lidTop.position.set(0, edge + h / 2, -DISC_D + 0.004);
    this.lidBottom.position.set(0, -edge - h / 2, -DISC_D + 0.004);
    this.lidTop.visible = this.lidBottom.visible = k > 0.001;
  }

  /** The scene's beforeRender: draw the landing through the lens into the target (only while open). */
  render(ctx: GameContext, scene: THREE.Scene): void {
    if (!this.active) return;
    const r = ctx.renderer.webgl;
    const prev = r.getRenderTarget();
    const wasVisible = this.rig.visible;
    this.rig.visible = false;
    r.setRenderTarget(this.target);
    r.render(scene, this.lens);
    r.setRenderTarget(prev);
    this.rig.visible = wasVisible;
    // the lens pass counts in the frame's budget (the viewer's own pass draws only the disc)
    ctx.renderer.countPass();
  }

  dispose(): void {
    this.rig.removeFromParent();
    for (const g of this.ownGeos) g.dispose();
    for (const m of this.ownMats) m.dispose();
    this.target.dispose();
  }
}
