import * as THREE from 'three';
import type { GameContext } from './Game';
import type { GoToOptions } from './SceneManager';
import { CollisionWorld } from './Collision';
import type { Surface, Vec3Tuple } from './types';
import type { SceneDef } from '../data/schema';
import { createPS1Material } from '../rendering/ps1Material';
import { IdleAnimator, findIdleClip } from '../assets/modelAnimation';

export interface GameScene {
  readonly id: string;
  readonly scene: THREE.Scene;
  readonly collision: CollisionWorld;
  readonly def: SceneDef;
  /**
   * Asset ids (assets.json) this scene uses. SceneManager preloads them
   * before load(), so getTexture/getModel return the real files, not
   * placeholders. Declare them once here instead of calling preload().
   */
  readonly assets?: readonly string[];
  /** Build geometry and request assets. */
  load(ctx: GameContext): Promise<void>;
  enter(ctx: GameContext, spawnId?: string): void;
  update(dt: number, ctx: GameContext): void;
  exit(ctx: GameContext): void;
  /** Free geometries, materials, textures. */
  dispose(): void;
  /** Advance model animations (idle clips) on game time, after update(). */
  updateAnimations?(dt: number): void;
  /**
   * End of the scene's lifetime: SceneManager calls it as the scene exits
   * (before any exit hook). BaseScene: `alive` turns false, `signal` aborts,
   * pending `wait()`s resolve false. Not for scene code to call.
   */
  retire?(): void;
}

export interface AddBoxOptions {
  size: Vec3Tuple;
  /** Centre of the bottom face. */
  pos: Vec3Tuple;
  rotY?: number;
  /** Texture asset id from assets.json. */
  texture?: string;
  color?: THREE.ColorRepresentation;
  /** Metres per texture repeat. */
  texScale?: number;
  surface?: Surface;
  collide?: boolean;
  name?: string;
  /** Subdivide so affine warping and vertex jitter stay sane (default ~1.5 m cells). */
  cell?: number;
  material?: THREE.Material;
}

export interface AddModelOptions {
  /** Add a collider fitted to the model's bounding box (rotated with it). */
  collide?: boolean;
  surface?: Surface;
  /** Collider name (defaults to the asset id). */
  name?: string;
  /** A soft prop (a holdall, a mattress): never stepped onto, a brush is cloth (BoxCollider.soft). */
  soft?: boolean;
}

/**
 * Shared scene plumbing: environment from scenes.json, spawns, and greybox
 * helpers. Every collider comes from a visible mesh: no invisible walls.
 */
export abstract class BaseScene implements GameScene {
  readonly scene = new THREE.Scene();
  readonly collision = new CollisionWorld();
  readonly def: SceneDef;
  /**
   * Asset ids this scene uses, preloaded by SceneManager before load():
   *   readonly assets = ['tex.concrete', 'model.tv'];
   */
  readonly assets: readonly string[] = [];
  protected ctx!: GameContext;
  private materialCache = new Map<string, THREE.Material>();
  private animators: IdleAnimator[] = [];
  private lifetime = new AbortController();

  /**
   * True until the scene exits (or is disposed unentered). Async scene code
   * checks it after every await it did not get from wait():
   *   if (!(await ctx.dialogue.play('1_3_010_peter')) || !this.alive) return;
   */
  get alive(): boolean {
    return !this.lifetime.signal.aborted;
  }

  /** Aborts when the scene exits: hand it to anything that takes an AbortSignal, or listen for 'abort'. */
  get signal(): AbortSignal {
    return this.lifetime.signal;
  }

  /** GameScene.retire: SceneManager ends the scene's lifetime on exit (idempotent). */
  retire(): void {
    if (!this.lifetime.signal.aborted) this.lifetime.abort();
  }

  /**
   * Scene-scoped wait on game time (pauses freeze it). Resolves true after
   * `seconds`, false as soon as the scene has exited (at once if it already
   * has), so a scripted beat never runs in the next scene or on the title:
   *   if (!(await this.wait(2))) return;
   */
  wait(seconds: number): Promise<boolean> {
    if (!this.alive) return Promise.resolve(false);
    // fade.hold resolves false when any scene exits (SceneManager.exitCurrent)
    return this.ctx.fade.hold(seconds).then((ok) => ok && this.alive);
  }

  /**
   * Scene-scoped scene change (scenes.request at the end of the frame): dropped
   * with a warning once this scene has exited, so a late continuation can never
   * change (or auto-save) the scene that replaced it. Resolves once the change
   * is done or dropped.
   */
  requestScene(id: string, opts?: GoToOptions): Promise<void> {
    if (!this.alive) {
      console.warn(`[scenes] "${this.id}" has exited: its request for "${id}" is ignored`);
      return Promise.resolve();
    }
    return this.ctx.scenes.request(id, opts);
  }

  constructor(
    readonly id: string,
    ctx: GameContext,
  ) {
    this.ctx = ctx;
    const def = ctx.data.scenes.scenes[id];
    if (!def) throw new Error(`scene "${id}" missing from scenes.json`);
    this.def = def;
    this.applyEnvironment();
  }

  private applyEnvironment(): void {
    const env = this.def.environment;
    if (!env) return;
    const bg = new THREE.Color(env.background);
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(env.fog.color, env.fog.near, env.fog.far);
    this.scene.add(new THREE.AmbientLight(env.ambient.color, env.ambient.intensity));
  }

  abstract load(ctx: GameContext): Promise<void>;

  enter(ctx: GameContext, spawnId = 'default'): void {
    const spawn = this.def.spawns?.[spawnId] ?? this.def.spawns?.default;
    ctx.player.setWorld(this.collision);
    if (spawn) ctx.player.teleport(spawn.pos, spawn.yaw);
  }

  update(_dt: number, _ctx: GameContext): void {}

  /**
   * Loop a model's idle clip (an authored GLB's `A_<Name>_Idle`) on game time.
   * Null for a model without one (a placeholder), so callers can fall back to
   * moving parts themselves. Updated after the scene's update(), only while the
   * model is visible; bones the clip does not key stay free for scene code.
   */
  playIdle(obj: THREE.Object3D, clipName?: string, startAt = 0): IdleAnimator | null {
    const clip = findIdleClip(obj, clipName);
    if (!clip) return null;
    const a = new IdleAnimator(obj, clip);
    if (startAt) a.setTime(startAt);
    this.animators.push(a);
    return a;
  }

  /** GameScene.updateAnimations: SceneManager calls it every frame after update(). */
  updateAnimations(dt: number): void {
    for (let i = 0; i < this.animators.length; i++) this.animators[i].update(dt);
  }

  exit(_ctx: GameContext): void {}

  /**
   * Give a mesh geometry of its own (e.g. a baked copy of a cloned model's
   * shared geometry) and mark it as the scene's, so dispose() frees it.
   * Without this a clone keeps `userData.shared` from AssetManager and its
   * private copy would leak one GPU buffer set per scene load.
   */
  protected ownGeometry<T extends THREE.BufferGeometry>(mesh: THREE.Mesh, geometry?: T): T {
    if (geometry) mesh.geometry = geometry;
    mesh.userData.shared = false;
    return mesh.geometry as T;
  }

  /**
   * Frees what the scene built itself. Meshes cloned from AssetManager
   * (userData.shared) share geometry with the asset cache and are skipped,
   * so the next scene reuses their GPU buffers instead of re-uploading them
   * (ownGeometry() hands a mesh back to the scene). Skeletons are per clone
   * (SkeletonUtils.clone), never shared: their bone textures are always freed.
   */
  dispose(): void {
    this.retire();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.shared) m.geometry.dispose();
      // idempotent: several SkinnedMeshes of one clone may share a skeleton
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton?.dispose();
    });
    for (const mat of this.materialCache.values()) mat.dispose();
    this.materialCache.clear();
    for (const a of this.animators) a.dispose();
    this.animators = [];
  }

  // ---------------- greybox helpers ----------------

  protected material(texture?: string, color: THREE.ColorRepresentation = 0xffffff): THREE.Material {
    const key = `${texture ?? ''}|${new THREE.Color(color).getHexString()}`;
    let m = this.materialCache.get(key);
    if (!m) {
      m = createPS1Material({ map: texture ? this.ctx.assets.getTexture(texture) : null, color });
      this.materialCache.set(key, m);
    }
    return m;
  }

  /** Tessellated box with world-scaled UVs. Adds a matching collider unless collide=false. */
  addBox(o: AddBoxOptions): THREE.Mesh {
    const [w, h, d] = o.size;
    const cell = o.cell ?? 1.5;
    const geo = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / cell)), Math.max(1, Math.ceil(h / cell)), Math.max(1, Math.ceil(d / cell)));
    worldScaleUVs(geo, o.texScale ?? 2);
    const mesh = new THREE.Mesh(geo, o.material ?? this.material(o.texture, o.color));
    mesh.position.set(o.pos[0], o.pos[1] + h / 2, o.pos[2]);
    if (o.rotY) mesh.rotation.y = o.rotY;
    if (o.name) mesh.name = o.name;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.scene.add(mesh);
    if (o.collide !== false) {
      this.collision.addBox({
        min: new THREE.Vector3(o.pos[0] - w / 2, o.pos[1], o.pos[2] - d / 2),
        max: new THREE.Vector3(o.pos[0] + w / 2, o.pos[1] + h, o.pos[2] + d / 2),
        rotY: o.rotY,
        surface: o.surface,
        name: o.name,
      });
    }
    return mesh;
  }

  addPointLight(pos: Vec3Tuple, color: THREE.ColorRepresentation, intensity: number, distance: number): THREE.PointLight {
    const l = new THREE.PointLight(color, intensity, distance, 1.6);
    l.position.set(...pos);
    this.scene.add(l);
    return l;
  }

  /**
   * Place a model from assets.json. With `collide`, the collider is computed from
   * the model's own bounding box (measured in its unrotated local frame, then
   * registered with the same Y rotation), so swapping in a real GLB of a
   * different size needs only a path change in assets.json.
   */
  addModel(assetId: string, pos: Vec3Tuple, rotYDeg = 0, opts: AddModelOptions = {}): THREE.Object3D {
    const m = this.ctx.assets.getModel(assetId);
    const rotY = THREE.MathUtils.degToRad(rotYDeg);
    if (opts.collide) {
      // measure at the origin, unrotated (the asset's scale is kept)
      m.position.set(0, 0, 0);
      m.rotation.set(0, 0, 0);
      m.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(m);
      if (!box.isEmpty()) {
        // Collision rotates a box about its own centre, the model rotates about
        // its origin: move the box centre by the same rotation so they agree.
        const cx = (box.min.x + box.max.x) / 2;
        const cz = (box.min.z + box.max.z) / 2;
        const hx = (box.max.x - box.min.x) / 2;
        const hz = (box.max.z - box.min.z) / 2;
        const c = Math.cos(rotY);
        const s = Math.sin(rotY);
        const wx = pos[0] + cx * c + cz * s;
        const wz = pos[2] - cx * s + cz * c;
        this.collision.addBox({
          min: new THREE.Vector3(wx - hx, pos[1] + Math.max(0, box.min.y), wz - hz),
          max: new THREE.Vector3(wx + hx, pos[1] + box.max.y, wz + hz),
          rotY: rotY || undefined,
          surface: opts.surface,
          name: opts.name ?? assetId,
          soft: opts.soft || undefined,
        });
      }
    }
    m.position.set(...pos);
    m.rotation.set(0, rotY, 0);
    this.scene.add(m);
    return m;
  }
}

/** Planar UVs in metres per face, so textures tile at a constant world size. */
function worldScaleUVs(geo: THREE.BufferGeometry, metresPerRepeat: number): void {
  geo.computeBoundingBox();
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    let u: number;
    let v: number;
    if (ay > 0.5) {
      u = x;
      v = z;
    } else if (ax > 0.5) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uv.setXY(i, u / metresPerRepeat, v / metresPerRepeat);
  }
  uv.needsUpdate = true;
}
