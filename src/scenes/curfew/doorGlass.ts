import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { QUALITY } from '../../rendering/quality';

/**
 * The glass in Leah's street door (SM_DoorGlass_Street's emit_glass, sets.json curfew_route row
 * `leah_door_glass`): a cheap planar reflection, as a late-90s engine would do a mirror. The
 * street behind her is drawn a second time from the eye reflected in the glass's plane (three's
 * Reflector maths: the virtual camera, an oblique near plane on the glass so nothing behind the
 * door is drawn) into a small target the size of the game's own 320x240 image, and the glass
 * shows it, darkened and tinted like night glass, through the same post pass as everything
 * else. Each glass vertex takes its UV from its projection through the virtual camera, written
 * in place each frame (no allocation): screen-linear, exactly what the PS1 material's affine
 * interpolation draws.
 *
 * Only what the scene hands in as `extras` is drawn in the mirror pass alone: Leah's own body
 * (she is never drawn in first person; in the glass she is a dark shape with her suit's static
 * on her chest). Jump 1's figure is not drawn here: the scare library (reflection kind,
 * src/scares/reflectionSlot.ts) masks it onto this same glass with the stencil, over this
 * picture, at the mirror image of where it stands behind her.
 *
 * Cost (the owner's UHD 620 bench: the stoop ran at half the street's frame rate, the mirror's
 * 640x480 lit pass being nearly twice the pixels of the main view at the render scale's floor):
 * the target is MIRROR_W x MIRROR_H x the graphics tier's `mirror` scale (quality.ts: 320x240 on
 * low, 480x360 on medium), and on the low tier it is redrawn every second frame (`mirrorEvery`:
 * the glass holds the last picture and its projection for the frame between; small, dark, wired
 * glass does not show it). One extra scene pass, only while the glass is within REFLECT_NEAR m, in front of the eye
 * and inside the eye's view frustum (her stoop, facing the door), with the scene's culler run from
 * the virtual eye out to REFLECT_CULL m (what the small dark glass can show; past it the fog has
 * most of it) and a REFLECT_FAR far plane. Counted in the frame's budget (Renderer.countPass: the
 * renderer sums every pass of a frame), measured per pass in `drawCalls`.
 *
 * Unreal: a Planar Reflection actor on the door glass (or a SceneCapture2D on a render target
 * shown by the glass material); Leah's body "Visible in Scene Capture Only".
 */

/** Drawn within this distance of the glass (m), when it is in view. */
export const REFLECT_NEAR = 7;
/** The mirror camera's far plane (m). */
const REFLECT_FAR = 16;
/** The scene's batches are drawn in the mirror only within this view depth of the virtual eye (m). */
export const REFLECT_CULL = 14;
/** How the glass dims and tints what it reflects (night glass over a dark hallway). */
const GLASS_TINT = '#7d8994';

const _eye = new THREE.Vector3();
const _view = new THREE.Vector3();
const _target = new THREE.Vector3();
const _look = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const _plane = new THREE.Plane();
const _clip = new THREE.Vector4();
const _q = new THREE.Vector4();
const _p = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _vp = new THREE.Matrix4();

/** The mirror pass's target at the high tier (a reflection in grimy wired glass needs no more), filtered; x `QUALITY.mirror` below it. */
export const MIRROR_W = 640;
export const MIRROR_H = 480;

export class DoorReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly camera = new THREE.PerspectiveCamera(65, 4 / 3, 0.05, REFLECT_FAR);
  readonly material: THREE.MeshLambertMaterial;
  /** Objects drawn only in the mirror pass (her body, the figure). */
  readonly extras: THREE.Object3D[] = [];
  /** Draw calls of the last mirror pass (debug, smoke). */
  drawCalls = 0;
  /** Is the reflection showing this frame (redrawn, or held from the frame before). */
  drawn = false;
  /** Was the mirror pass drawn this frame (false on a held frame: nothing to count). */
  redrew = false;
  /** Frames the glass has been in view in a row (the low tier redraws on every `mirrorEvery`-th). */
  private run = 0;
  private glass: THREE.Mesh | null = null;
  /** The glass's world vertices (read once), and its uv buffer written per frame. */
  private verts = new Float32Array(0);
  private readonly centre = new THREE.Vector3();
  private readonly normal = new THREE.Vector3();
  /** The glass's world bounds (the frustum test). */
  private readonly bounds = new THREE.Box3();

  constructor(width: number, height: number) {
    const k = QUALITY.mirror;
    this.target = new THREE.WebGLRenderTarget(Math.max(16, Math.round(width * k)), Math.max(12, Math.round(height * k)), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      generateMipmaps: false,
      samples: 0,
      type: THREE.UnsignedByteType,
    });
    this.material = createPS1Material({ color: '#000000', emissive: GLASS_TINT, noSnap: true });
    this.material.emissiveMap = this.target.texture;
    this.material.emissiveIntensity = 1;
  }

  /**
   * The glass mesh (placeProp's emit part, world-space geometry of the scene's own), its centre
   * (SOCKET_Glass) and the direction it faces (the street). Load time.
   */
  attach(glass: THREE.Mesh, centre: THREE.Vector3, normal: THREE.Vector3): void {
    this.glass = glass;
    this.centre.copy(centre);
    this.normal.copy(normal).normalize();
    const pos = glass.geometry.getAttribute('position');
    this.verts = new Float32Array(pos.count * 3);
    this.bounds.makeEmpty();
    for (let i = 0; i < pos.count; i++) {
      this.bounds.expandByPoint(_p.set(pos.getX(i), pos.getY(i), pos.getZ(i)));
      this.verts[i * 3] = pos.getX(i);
      this.verts[i * 3 + 1] = pos.getY(i);
      this.verts[i * 3 + 2] = pos.getZ(i);
    }
    const uv = glass.geometry.getAttribute('uv') as THREE.BufferAttribute;
    uv.setUsage(THREE.DynamicDrawUsage);
  }

  /** The glass's centre (world, on its face). */
  get glassCentre(): THREE.Vector3 {
    return this.centre;
  }

  /**
   * Draw the reflection for the camera about to render (beforeRender), if the glass is near and
   * in front of it. `cull(cam)` sets the scene's batches for the virtual eye. Allocation-free.
   */
  render(webgl: THREE.WebGLRenderer, scene: THREE.Scene, eyeCam: THREE.Camera, cull: (cam: THREE.Camera) => void): boolean {
    this.drawn = false;
    this.redrew = false;
    const glass = this.glass;
    if (!glass) return false;
    eyeCam.getWorldPosition(_eye);
    _view.subVectors(this.centre, _eye);
    // behind the glass, or too far for it to read
    if (_view.dot(this.normal) > 0 || _view.length() > REFLECT_NEAR) return this.out();
    // not in the eye's view (she faces away): nothing to draw
    _vp.copy(eyeCam.matrixWorld).invert().premultiply(eyeCam.projectionMatrix);
    _frustum.setFromProjectionMatrix(_vp);
    if (!_frustum.intersectsBox(this.bounds)) return this.out();
    // the low tier: every second frame in view the glass keeps the picture (and the UVs) it has
    if (this.run++ % QUALITY.mirrorEvery !== 0) {
      this.drawn = true;
      return true;
    }

    // the virtual camera: the eye reflected in the glass's plane (three's Reflector)
    _view.reflect(this.normal).negate().add(this.centre);
    _rot.extractRotation(eyeCam.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_eye);
    _target.subVectors(this.centre, _look).reflect(this.normal).negate().add(this.centre);
    const cam = this.camera;
    cam.position.copy(_view);
    cam.up.set(0, 1, 0).applyMatrix4(_rot).reflect(this.normal);
    cam.lookAt(_target);
    cam.far = REFLECT_FAR;
    cam.updateMatrixWorld();
    const src = eyeCam as THREE.PerspectiveCamera;
    cam.fov = src.fov;
    cam.aspect = src.aspect;
    cam.near = src.near;
    cam.updateProjectionMatrix();

    // the glass's UVs: each vertex through the virtual camera (before the oblique clip: x, y unchanged)
    const uv = glass.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const ua = uv.array as Float32Array;
    const v = this.verts;
    for (let i = 0; i < uv.count; i++) {
      _p.set(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]).project(cam);
      ua[i * 2] = _p.x * 0.5 + 0.5;
      ua[i * 2 + 1] = _p.y * 0.5 + 0.5;
    }
    uv.needsUpdate = true;

    // oblique near plane on the glass: nothing behind the door is drawn
    _plane.setFromNormalAndCoplanarPoint(this.normal, this.centre).applyMatrix4(cam.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const e = cam.projectionMatrix.elements;
    _q.set((Math.sign(_clip.x) + e[8]) / e[0], (Math.sign(_clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _clip.multiplyScalar(2 / _clip.dot(_q));
    e[2] = _clip.x;
    e[6] = _clip.y;
    e[10] = _clip.z + 1 - 0.003;
    e[14] = _clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    // the pass: her body in, the glass itself out
    cull(cam);
    glass.visible = false;
    for (let i = 0; i < this.extras.length; i++) this.extras[i].visible = true;
    const prev = webgl.getRenderTarget();
    const info = webgl.info.render;
    const calls0 = info.calls;
    webgl.setRenderTarget(this.target);
    webgl.clear();
    webgl.render(scene, cam);
    webgl.setRenderTarget(prev);
    this.drawCalls = info.calls - calls0;
    for (let i = 0; i < this.extras.length; i++) this.extras[i].visible = false;
    glass.visible = true;
    this.drawn = true;
    this.redrew = true;
    return true;
  }

  /** The glass is out of view: the next frame it shows is drawn afresh. */
  private out(): boolean {
    this.run = 0;
    return false;
  }

  dispose(): void {
    this.target.dispose();
  }
}
