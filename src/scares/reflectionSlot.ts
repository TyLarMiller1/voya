import * as THREE from 'three';
import type { ReflectionTarget } from './types';

/**
 * A "figure in the glass" for the reflection scare, without a second render of the scene.
 *
 * The figure is a real model posed at the mirror image of where it would stand behind Leah
 * (behind the glass, as a reflection appears), and it is masked to the glass with the stencil
 * buffer, drawn after every opaque surface:
 *  1. mask (renderOrder 1000): a quad over the glass, no colour, no depth write, depth-tested,
 *     writes stencil REF where the glass is actually visible (a post in front of it keeps it);
 *  2. depth reset (1001): the same quad, drawn only where the stencil is REF, at the far plane
 *     with depthFunc Always: whatever really stands behind the glass (a lobby wall, a door
 *     frame) can no longer hide the reflection;
 *  3. the figure (1002+): stencil-tested to REF, depth-tested against itself (so it sorts its
 *     own limbs), drawn in its own materials. The scene's own glass is transparent and draws
 *     after it, tinting it like real glass.
 * The figure's materials are the asset cache's shared ones, so the stencil test is switched on
 * for its draw calls only (onBeforeRender / onAfterRender put every value back), never stored.
 * Cost while hidden: nothing (the figure and quads are invisible). While shown: 2 quads and the
 * figure's draws. The render target has a stencil buffer (PS1Renderer).
 *
 * Unreal: a planar reflection is the expensive way; the cheap one is this: Custom Depth /
 * Stencil on the reflected figure's mesh with a stencil mask material on the glass, or a
 * Scene Capture of the figure alone composited into the glass material.
 */
export const REFLECTION_STENCIL = 7;
const ORDER = 1000;

/** Saved material state across one draw (one figure draw at a time: module scratch, no allocation). */
const saved = { stencilWrite: false, stencilFunc: 0, stencilRef: 0, stencilZPass: 0, stencilFail: 0, stencilZFail: 0, stencilFuncMask: 0, stencilWriteMask: 0 };

function before(this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material): void {
  saved.stencilWrite = m.stencilWrite;
  saved.stencilFunc = m.stencilFunc;
  saved.stencilRef = m.stencilRef;
  saved.stencilZPass = m.stencilZPass;
  saved.stencilFail = m.stencilFail;
  saved.stencilZFail = m.stencilZFail;
  saved.stencilFuncMask = m.stencilFuncMask;
  saved.stencilWriteMask = m.stencilWriteMask;
  m.stencilWrite = true;
  m.stencilFunc = THREE.EqualStencilFunc;
  m.stencilRef = REFLECTION_STENCIL;
  m.stencilFuncMask = 0xff;
  m.stencilWriteMask = 0;
  m.stencilZPass = THREE.KeepStencilOp;
  m.stencilFail = THREE.KeepStencilOp;
  m.stencilZFail = THREE.KeepStencilOp;
}

function after(this: THREE.Object3D, _r: THREE.WebGLRenderer, _s: THREE.Scene, _c: THREE.Camera, _g: THREE.BufferGeometry, m: THREE.Material): void {
  m.stencilWrite = saved.stencilWrite;
  m.stencilFunc = saved.stencilFunc as THREE.StencilFunc;
  m.stencilRef = saved.stencilRef;
  m.stencilZPass = saved.stencilZPass as THREE.StencilOp;
  m.stencilFail = saved.stencilFail as THREE.StencilOp;
  m.stencilZFail = saved.stencilZFail as THREE.StencilOp;
  m.stencilFuncMask = saved.stencilFuncMask;
  m.stencilWriteMask = saved.stencilWriteMask;
}

/**
 * Something that stands in front of the figure in the glass (1.3: Leah's own reflection, FEEL
 * p4r10 #3: drawn over by the figure, her reflection left the pane and the figure read as someone
 * inside the lobby). Drawn after the figure (ORDER + 3), stencil-masked to the glass the same way
 * and depth-tested against it, so the figure stands behind her shoulder, never over it. The scene
 * poses the object at its mirror image and calls `mask(true)` for the main pass only (the same
 * object may also draw in a planar reflection pass: `mask(false)` puts it back first). The meshes
 * are listed once; mask() allocates nothing.
 */
export class ReflectionOccluder {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly orders: number[] = [];
  private readonly culled: boolean[] = [];
  private readonly befores: THREE.Mesh['onBeforeRender'][] = [];
  private readonly afters: THREE.Mesh['onAfterRender'][] = [];
  /** The object's own materials and their colours, dimmed while masked (`dim`). */
  private readonly mats: THREE.MeshLambertMaterial[] = [];
  private readonly colors: THREE.Color[] = [];
  private on = false;

  /**
   * @param dim its colours scaled by this while masked (uniform values only: no new program; 1 =
   *   as lit). Posed behind the glass it is lit from the wrong side (1.3: the stoop's lamp on her
   *   face, brighter than her reflection a frame before): dimmed it matches the glass's picture
   */
  constructor(readonly object: THREE.Object3D, private readonly dim = 1) {
    object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const list = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of list) {
        const l = mat as THREE.MeshLambertMaterial;
        if (!l.color || this.mats.includes(l)) continue;
        this.mats.push(l);
        this.colors.push(l.color.clone());
      }
      this.meshes.push(m);
      this.orders.push(m.renderOrder);
      this.culled.push(m.frustumCulled);
      this.befores.push(m.onBeforeRender);
      this.afters.push(m.onAfterRender);
    });
  }

  mask(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i];
      m.renderOrder = on ? ORDER + 3 : this.orders[i];
      m.onBeforeRender = on ? before : this.befores[i];
      m.onAfterRender = on ? after : this.afters[i];
      m.frustumCulled = on ? false : this.culled[i];
    }
    if (this.dim === 1) return;
    for (let i = 0; i < this.mats.length; i++) {
      const l = this.mats[i];
      if (on) {
        this.colors[i].copy(l.color);
        l.color.multiplyScalar(this.dim);
      } else {
        l.color.copy(this.colors[i]);
      }
    }
  }

  get masked(): boolean {
    return this.on;
  }
}

const FAR_VERT = /* glsl */ `
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  p.z = p.w * 0.999999;
  gl_Position = p;
}`;
const NEAR_VERT = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const NO_FRAG = /* glsl */ `void main() { gl_FragColor = vec4(0.0); }`;

/**
 * The glass's mask quads and the figure's draw override. Build once per target (in the scene's
 * enter(), so the warm-up compiles the quads); `dispose()` on scene exit.
 */
export class ReflectionSlot {
  readonly figure: THREE.Object3D;
  readonly center = new THREE.Vector3();
  readonly normal = new THREE.Vector3();
  private readonly mask: THREE.Mesh;
  private readonly reset: THREE.Mesh;
  private readonly geo: THREE.PlaneGeometry;
  private readonly mats: THREE.ShaderMaterial[];
  /** The glass's size (m). */
  readonly width: number;
  readonly height: number;
  /** The figure's head (its middle) above its feet (m): from its bounds at registration. */
  readonly headHeight: number;
  /** The figure's own scale at registration (the reflection mirrors its x). */
  private readonly baseScale = new THREE.Vector3();

  constructor(t: ReflectionTarget, parent: THREE.Object3D) {
    this.figure = t.figure;
    this.center.copy(t.glass.center);
    this.normal.copy(t.glass.normal).normalize();
    this.baseScale.copy(t.figure.scale);
    this.width = t.glass.width;
    this.height = t.glass.height;
    t.figure.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(t.figure);
    // the crown less half a head; a figure without bounds (a placeholder) stands 1.8 m
    this.headHeight = box.isEmpty() ? 1.68 : Math.max(0.5, box.max.y - t.figure.position.y - 0.12);
    this.geo = new THREE.PlaneGeometry(t.glass.width, t.glass.height);
    // stencil and depth utility passes: they draw no colour at all (not surface materials)
    const maskMat = new THREE.ShaderMaterial({ vertexShader: NEAR_VERT, fragmentShader: NO_FRAG, colorWrite: false, depthWrite: false, depthTest: true });
    maskMat.stencilWrite = true;
    maskMat.stencilRef = REFLECTION_STENCIL;
    maskMat.stencilFunc = THREE.AlwaysStencilFunc;
    maskMat.stencilZPass = THREE.ReplaceStencilOp;
    const resetMat = new THREE.ShaderMaterial({ vertexShader: FAR_VERT, fragmentShader: NO_FRAG, colorWrite: false, depthWrite: true, depthTest: true, depthFunc: THREE.AlwaysDepth });
    resetMat.stencilWrite = true;
    resetMat.stencilRef = REFLECTION_STENCIL;
    resetMat.stencilFunc = THREE.EqualStencilFunc;
    resetMat.stencilWriteMask = 0;
    this.mats = [maskMat, resetMat];
    this.mask = new THREE.Mesh(this.geo, maskMat);
    this.reset = new THREE.Mesh(this.geo, resetMat);
    // the quad faces along the normal, a hair in front of the glass
    for (const m of [this.mask, this.reset]) {
      m.position.copy(this.center).addScaledVector(this.normal, 0.004);
      m.lookAt(m.position.x + this.normal.x, m.position.y + this.normal.y, m.position.z + this.normal.z);
      m.frustumCulled = false;
      m.visible = false;
      m.name = 'reflection_mask';
      parent.add(m);
    }
    this.mask.renderOrder = ORDER;
    this.reset.renderOrder = ORDER + 1;
    t.figure.visible = false;
    t.figure.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.renderOrder = ORDER + 2;
      mesh.onBeforeRender = before;
      mesh.onAfterRender = after;
      // the mirrored figure stands where the frustum test would cull it (behind the wall)
      mesh.frustumCulled = false;
    });
  }

  /** Show or hide the reflection (the figure and its mask). */
  set shown(v: boolean) {
    this.mask.visible = this.reset.visible = v;
    this.figure.visible = v;
  }
  get shown(): boolean {
    return this.figure.visible;
  }

  private readonly _p = new THREE.Vector3();
  private readonly _f = new THREE.Vector3();

  /**
   * Pose the figure as the reflection of one standing at `feet` (world) facing `facing`
   * (unit, XZ): mirrored across the glass plane, its left and right swapped (scale x negated).
   */
  pose(feet: THREE.Vector3, facing: THREE.Vector3): void {
    const n = this.normal;
    const c = this.center;
    const d = (feet.x - c.x) * n.x + (feet.y - c.y) * n.y + (feet.z - c.z) * n.z;
    this._p.set(feet.x - 2 * d * n.x, feet.y, feet.z - 2 * d * n.z);
    const fd = facing.x * n.x + facing.z * n.z;
    this._f.set(facing.x - 2 * fd * n.x, 0, facing.z - 2 * fd * n.z);
    const fig = this.figure;
    fig.position.copy(this._p);
    fig.rotation.set(0, Math.atan2(this._f.x, this._f.z), 0);
    fig.scale.set(-this.baseScale.x, this.baseScale.y, this.baseScale.z);
    fig.updateMatrix();
    fig.updateMatrixWorld(true);
  }

  dispose(): void {
    this.mask.removeFromParent();
    this.reset.removeFromParent();
    this.geo.dispose();
    for (const m of this.mats) m.dispose();
    this.figure.scale.copy(this.baseScale);
    this.figure.visible = false;
  }
}
