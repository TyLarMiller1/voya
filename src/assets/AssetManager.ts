import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { attachLod, lodTwin, registerLod } from './modelLod';
import type { GLTFLoaderPlugin } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AssetEntry, AssetManifest } from '../data/schema';
import { makePlaceholderImage, makePlaceholderTexture } from '../rendering/proceduralTextures';
import { convertObjectToPS1, preparePS1Texture } from '../rendering/ps1Material';
import { makeMissingModel, makePlaceholderModel, prepareLoadedModel } from './placeholderModels';
import { poseAtIdle } from './modelAnimation';
import { makePlaceholderBuffer } from '../audio/placeholderAudio';

/**
 * Loads everything listed in /src/data/assets.json.
 * - src null/missing  -> placeholder built from the "placeholder" block
 * - src fails to load -> one console warning, then the placeholder
 * - unknown id        -> magenta box / silence + warning
 * Never throws, so a missing file can never break the game.
 *
 * Release: the cache used to keep every model and texture the demo
 * ever loaded, so GPU memory grew with the demo, not the scene. On each scene
 * change SceneManager calls release(keep, live) once the new scene is up: every
 * model and texture loaded from a file that the new scene and the title backdrop
 * do not declare, and that nothing in the new scene still references (a mesh
 * sharing its geometry, a material using its texture, a baked prop batch using
 * its atlas), is disposed and dropped; the next scene that lists it loads it
 * again. Placeholders (procedural, cheap, sometimes sharing module-level
 * resources) and audio buffers (not GPU memory) stay. Global textures (the
 * shared TV static, the glow falloff: userData.global) are never disposed.
 *
 * Shared GLB textures: the exporters write every atlas once, as
 * public/assets/textures/models/T_<Name>_D.png, and the GLBs point at it by a
 * relative glTF `uri` (art/lib/glbkit.py). A GLTFLoader plugin (SharedTextures)
 * resolves each uri to an absolute URL and hands every GLB the same THREE.Texture
 * for it: one fetch, one decode, one GPU upload, however many props use the
 * atlas (it was embedded in up to 28 GLBs and decoded once per GLB). Such a
 * texture carries `userData.sharedUri`; release() frees it only once no cached
 * model and nothing in the live scene uses it, and a model is no longer kept
 * alive just because the live scene shares its atlas.
 * Unreal: the streaming level's assets unload with it (soft references); the
 * T_*_D textures are separate assets there already.
 */
export class AssetManager {
  private models = new Map<string, THREE.Object3D>();
  private textures = new Map<string, THREE.Texture>();
  private audio = new Map<string, AudioBuffer | null>();
  private images = new Map<string, string>();
  private placeholders = new Set<string>();
  private warned = new Set<string>();
  /** Loads in flight, so two load(id) calls share one request. */
  private inflight = new Map<string, Promise<void>>();
  private audioCtx: BaseAudioContext | null = null;
  /** GLB textures by absolute URL (SharedTextures): one texture per atlas file, shared by every model. */
  private shared = new Map<string, Promise<THREE.Texture | null>>();
  private sharedLoaded = new Map<string, THREE.Texture>();

  constructor(
    readonly manifest: AssetManifest,
    private baseUrl: string,
  ) {}

  /** AudioSystem hands over its context so buffers decode at the right rate. */
  setAudioContext(ctx: BaseAudioContext): void {
    this.audioCtx = ctx;
  }

  url(src: string): string {
    if (/^(https?:|data:|blob:)/.test(src)) return src;
    return this.baseUrl + this.manifest.basePath + src;
  }

  has(id: string): boolean {
    return id in this.manifest.assets;
  }

  isPlaceholder(id: string): boolean {
    return this.placeholders.has(id);
  }

  entry(id: string): AssetEntry | undefined {
    return this.manifest.assets[id];
  }

  private warn(id: string, msg: string): void {
    if (this.warned.has(id)) return;
    this.warned.add(id);
    console.warn(`[assets] ${id}: ${msg}`);
  }

  async preload(ids: string[]): Promise<void> {
    await Promise.all(ids.map((id) => this.load(id)));
  }

  /** Load one asset (real file or placeholder) into the cache. Concurrent calls share one load. */
  load(id: string): Promise<void> {
    const running = this.inflight.get(id);
    if (running) return running;
    const p = this.loadOnce(id).finally(() => {
      this.inflight.delete(id);
      this.pendingTextures.delete(id);
      this.pendingModels.delete(id);
    });
    this.inflight.set(id, p);
    return p;
  }

  /** True once the asset is cached (preloaded, or a placeholder for an entry without src). */
  isLoaded(id: string): boolean {
    return this.textures.has(id) || this.models.has(id) || this.audio.has(id) || this.images.has(id);
  }

  private async loadOnce(id: string): Promise<void> {
    const e = this.manifest.assets[id];
    if (!e) {
      this.warn(id, 'not in assets.json');
      return;
    }
    switch (e.type) {
      case 'texture':
        if (this.textures.has(id)) return;
        this.textures.set(id, await this.loadTexture(id, e));
        return;
      case 'model':
        if (this.models.has(id)) return;
        this.models.set(id, await this.loadModel(id, e));
        return;
      case 'audio':
        if (this.audio.has(id)) return;
        this.audio.set(id, await this.loadAudio(id, e));
        return;
      case 'image':
        if (this.images.has(id)) return;
        this.images.set(id, await this.loadImage(id, e));
        return;
    }
  }

  private async loadTexture(id: string, e: Extract<AssetEntry, { type: 'texture' }>): Promise<THREE.Texture> {
    if (e.src) {
      try {
        const t = await new THREE.TextureLoader().loadAsync(this.url(e.src));
        return preparePS1Texture(t);
      } catch {
        this.warn(id, `could not load "${e.src}", using placeholder`);
      }
    }
    this.placeholders.add(id);
    return makePlaceholderTexture(id, e.placeholder);
  }

  private async loadModel(id: string, e: Extract<AssetEntry, { type: 'model' }>): Promise<THREE.Object3D> {
    if (e.src) {
      try {
        // the GLBs are meshopt-compressed (tools/glb-pack, EXT_meshopt_compression): the decoder
        // three ships (a small WASM module in the GLTFLoader chunk) decodes each bufferView on
        // this thread as the file arrives: the largest GLB decodes in about a millisecond
        const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        // GLTFLoader resolves a failed image to null itself; its plugin type just does not say so
        loader.register((parser) => new SharedTextures(parser as unknown as GLTFParserLike, this.sharedTexture) as unknown as GLTFLoaderPlugin);
        const gltf = await loader.loadAsync(this.url(e.src));
        const root = gltf.scene;
        await registerModelLods(root, gltf.parser);
        if (e.scale) root.scale.setScalar(e.scale);
        convertObjectToPS1(root);
        prepareLoadedModel(root);
        root.userData.animations = gltf.animations;
        poseAtIdle(root);
        return root;
      } catch {
        this.warn(id, `could not load "${e.src}", using placeholder`);
      }
    }
    this.placeholders.add(id);
    return makePlaceholderModel(e.placeholder);
  }

  private async loadAudio(id: string, e: Extract<AssetEntry, { type: 'audio' }>): Promise<AudioBuffer | null> {
    const ctx = this.audioCtx;
    if (!ctx) return null;
    if (e.src) {
      try {
        const res = await fetch(this.url(e.src));
        if (!res.ok) throw new Error(String(res.status));
        return await ctx.decodeAudioData(await res.arrayBuffer());
      } catch {
        this.warn(id, `could not load "${e.src}", using placeholder`);
      }
    }
    this.placeholders.add(id);
    try {
      return await makePlaceholderBuffer(ctx, e.placeholder, e.loop ?? false);
    } catch {
      return null;
    }
  }

  private async loadImage(id: string, e: Extract<AssetEntry, { type: 'image' }>): Promise<string> {
    if (e.src) {
      const url = this.url(e.src);
      const ok = await new Promise<boolean>((res) => {
        const img = new Image();
        img.onload = () => res(true);
        img.onerror = () => res(false);
        img.src = url;
      });
      if (ok) return url;
      this.warn(id, `could not load "${e.src}", using placeholder`);
    }
    this.placeholders.add(id);
    return makePlaceholderImage(e.placeholder.text);
  }

  /**
   * An asset with a real file asked for before it was loaded: this call gets
   * the placeholder, the file starts loading now, and later calls get the
   * real thing. The placeholder is NOT cached, so the real file is never
   * locked out. List the id in the scene's `assets` to avoid this.
   */
  private notPreloaded(id: string): void {
    if (import.meta.env.DEV) this.warn(`${id}#preload`, `used before it was loaded: placeholder this time, loading "${this.manifest.assets[id]?.src}" now (add it to the scene's assets list)`);
    void this.load(id);
  }

  /**
   * A fresh clone, PS1 materials already applied. Load first (a scene's
   * `assets` list, or preload) or get a placeholder now. Every mesh in the
   * clone shares geometry with the cached original and is marked
   * `userData.shared = true`, so scene disposal leaves it alone.
   */
  getModel(id: string): THREE.Object3D {
    let m = this.models.get(id);
    if (!m) {
      const e = this.manifest.assets[id];
      if (e?.type === 'model' && e.src) {
        this.notPreloaded(id);
        return cloneModel(this.syncPlaceholderModel(id, e.placeholder));
      }
      if (e?.type === 'model') {
        this.placeholders.add(id);
        m = makePlaceholderModel(e.placeholder);
      } else {
        this.warn(id, 'not a model in assets.json');
        m = makeMissingModel();
      }
      this.models.set(id, m);
    }
    return cloneModel(m);
  }

  /** Placeholder models handed out while the real file loads, one per id (shared geometry, like any cached model). */
  private pendingModels = new Map<string, THREE.Object3D>();
  private syncPlaceholderModel(id: string, p: Parameters<typeof makePlaceholderModel>[0]): THREE.Object3D {
    let m = this.pendingModels.get(id);
    if (!m) {
      m = makePlaceholderModel(p);
      this.pendingModels.set(id, m);
    }
    return m;
  }

  getTexture(id: string): THREE.Texture {
    let t = this.textures.get(id);
    if (!t) {
      const e = this.manifest.assets[id];
      if (e?.type === 'texture' && e.src) {
        this.notPreloaded(id);
        let p = this.pendingTextures.get(id);
        if (!p) {
          p = makePlaceholderTexture(id, e.placeholder);
          this.pendingTextures.set(id, p);
        }
        return p;
      }
      if (e?.type === 'texture') {
        this.placeholders.add(id);
        t = makePlaceholderTexture(id, e.placeholder);
      } else {
        this.warn(id, 'not a texture in assets.json');
        t = makePlaceholderTexture(id, { pattern: 'checker', colors: ['#ff00ff', '#000000'] });
      }
      this.textures.set(id, t);
    }
    return t;
  }
  /** Placeholder textures handed out while the real file loads (one per id, not the cache). */
  private pendingTextures = new Map<string, THREE.Texture>();

  /** null means silence (e.g. a voice line whose file is not supplied yet). */
  getAudio(id: string): AudioBuffer | null {
    return this.audio.get(id) ?? null;
  }

  /**
   * Forget a decoded audio buffer (a playing source keeps its own reference and plays on); the
   * next load() decodes it again from the HTTP cache. Only DialogueSystem uses it, for the voice
   * lines of scenes left behind: the demo's speech decoded is ~80 MB, a scene's a few.
   */
  dropAudio(id: string): void {
    if (!this.inflight.has(id)) this.audio.delete(id);
  }

  /** Ids of the decoded audio buffers held now. */
  audioIds(): IterableIterator<string> {
    return this.audio.keys();
  }

  getImage(id: string): string {
    return this.images.get(id) ?? makePlaceholderImage(id);
  }

  /**
   * The one texture for a GLB image's absolute URL (SharedTextures): loaded by the first GLB
   * that asks, then handed to every other. A failed load is not cached (the next GLB tries
   * again; GLTFLoader leaves that material without its map).
   */
  private readonly sharedTexture = (url: string, load: () => Promise<THREE.Texture | null>): Promise<THREE.Texture | null> => {
    let p = this.shared.get(url);
    if (!p) {
      p = load().then((t) => {
        if (!t) {
          this.shared.delete(url);
          return null;
        }
        t.userData.sharedUri = url;
        preparePS1Texture(t);
        this.sharedLoaded.set(url, t);
        return t;
      });
      this.shared.set(url, p);
    }
    return p;
  };

  /** Whether a shared GLB texture (absolute URL) is loaded (the next-scene prefetch skips it). */
  hasSharedTexture(url: string): boolean {
    return this.sharedLoaded.has(url);
  }

  /** Shared GLB textures in the cache (absolute URLs; tests and tools). */
  get sharedTextureUrls(): string[] {
    return [...this.sharedLoaded.keys()];
  }

  /** Ids of the models and textures in the cache (tests and tools). */
  get cachedIds(): string[] {
    return [...this.models.keys(), ...this.textures.keys()];
  }

  /**
   * Dispose and forget every file-loaded model and texture that is not in `keep` and that
   * nothing under `live` (the scene now on screen) still uses: no mesh shares its geometry,
   * no material uses its material or texture. Returns the ids released. A load in flight,
   * a placeholder and a global texture are never touched. Call it only between scenes,
   * after the old scene was disposed (its clones share the cache's geometry).
   */
  release(keep: ReadonlySet<string>, live: THREE.Object3D | null): string[] {
    const inUse = collectResources(live);
    const out: string[] = [];
    const releasable = (id: string): boolean => {
      if (keep.has(id) || this.placeholders.has(id) || this.inflight.has(id)) return false;
      const e = this.manifest.assets[id];
      return !!e && !!e.src;
    };
    for (const [id, root] of this.models) {
      if (!releasable(id)) continue;
      const own = collectResources(root);
      // a shared atlas the live scene uses keeps only the atlas, not the model (below)
      if (intersects(own.geometries, inUse.geometries) || intersects(own.materials, inUse.materials) || intersectsOwned(own.textures, inUse.textures)) continue;
      for (const g of own.geometries) g.dispose();
      for (const m of own.materials) m.dispose();
      for (const t of own.textures) if (!t.userData.sharedUri) t.dispose();
      for (const s of own.skeletons) s.dispose();
      this.models.delete(id);
      out.push(id);
    }
    // shared GLB textures: freed once no cached model and nothing live uses them
    if (this.sharedLoaded.size) {
      const held = new Set<THREE.Texture>(inUse.textures);
      for (const root of this.models.values()) for (const t of collectResources(root).textures) held.add(t);
      for (const [url, tex] of this.sharedLoaded) {
        if (held.has(tex)) continue;
        tex.dispose();
        this.sharedLoaded.delete(url);
        this.shared.delete(url);
      }
    }
    for (const [id, tex] of this.textures) {
      if (!releasable(id) || inUse.textures.has(tex) || tex.userData.global) continue;
      tex.dispose();
      this.textures.delete(id);
      out.push(id);
    }
    return out;
  }
}

interface Resources {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
  skeletons: Set<THREE.Skeleton>;
}

/** Every geometry, material, texture (material slots and shader uniforms) and skeleton under `root`. */
function collectResources(root: THREE.Object3D | null): Resources {
  const r: Resources = { geometries: new Set(), materials: new Set(), textures: new Set(), skeletons: new Set() };
  if (!root) return r;
  const addTex = (v: unknown): void => {
    // a global texture (the shared static, the glow falloff) is on every suited model and
    // never disposed, so it says nothing about whether a model is still in use
    if (v && (v as THREE.Texture).isTexture && !(v as THREE.Texture).userData.global) r.textures.add(v as THREE.Texture);
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) {
      r.geometries.add(mesh.geometry);
      // a character's coarse twin (modelLod.ts) lives and dies with its full geometry: a clone
      // drawing either keeps the model, and a release frees both
      const twin = lodTwin(mesh.geometry);
      if (twin) r.geometries.add(twin);
    }
    const skinned = o as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) r.skeletons.add(skinned.skeleton);
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      r.materials.add(m);
      for (const k of Object.keys(m)) addTex((m as unknown as Record<string, unknown>)[k]);
      const u = (m as THREE.ShaderMaterial).uniforms;
      if (u) for (const k of Object.keys(u)) addTex(u[k]?.value);
    }
  });
  return r;
}

function intersects<T>(a: Set<T>, b: Set<T>): boolean {
  for (const x of a) if (b.has(x)) return true;
  return false;
}

/** intersects() over a model's own textures only (a shared GLB atlas is the cache's, not the model's). */
function intersectsOwned(a: Set<THREE.Texture>, b: Set<THREE.Texture>): boolean {
  for (const x of a) if (!x.userData.sharedUri && b.has(x)) return true;
  return false;
}

/**
 * The coarse index buffers a packed character GLB carries (a primitive's `extras.lod1`, an
 * accessor index: tools/glb-pack) become each geometry's coarse twin (modelLod.ts). A file
 * without them, or an accessor that does not load, leaves the model as it is.
 */
async function registerModelLods(root: THREE.Object3D, parser: { getDependency(type: string, index: number): Promise<unknown> } | undefined): Promise<void> {
  if (!parser) return;
  const todo: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g && typeof g.userData?.lod1 === 'number' && !todo.includes(g)) todo.push(g);
  });
  for (const g of todo) {
    try {
      const index = (await parser.getDependency('accessor', g.userData.lod1 as number)) as THREE.BufferAttribute | null;
      if (index && (index as THREE.BufferAttribute).isBufferAttribute) registerLod(g, index);
    } catch {
      // no coarse mesh: the full one is drawn at every distance
    }
    delete g.userData.lod1;
  }
}

/** The slice of GLTFLoader's parser SharedTextures uses. */
interface GLTFParserLike {
  json: { textures?: { source?: number }[]; images?: { uri?: string }[] };
  options: { path: string };
  textureLoader: unknown;
  loadTextureImage(textureIndex: number, sourceIndex: number, loader: unknown): Promise<THREE.Texture | null>;
}

/**
 * GLTFLoader plugin: a texture whose image is an external file (glTF `uri`, not embedded,
 * not a data: URI) comes from AssetManager's one-per-URL cache, so every GLB that uses an
 * atlas shares one THREE.Texture (one decode, one upload). Embedded images load as before.
 * The texture's sampler is not part of the key: preparePS1Texture sets nearest filtering and
 * repeat wrapping on every model texture anyway.
 */
class SharedTextures {
  readonly name = 'DL_shared_textures';

  constructor(
    private parser: GLTFParserLike,
    private cache: (url: string, load: () => Promise<THREE.Texture | null>) => Promise<THREE.Texture | null>,
  ) {}

  loadTexture(textureIndex: number): Promise<THREE.Texture | null> | null {
    const json = this.parser.json;
    const source = json.textures?.[textureIndex]?.source;
    const uri = source === undefined ? undefined : json.images?.[source]?.uri;
    if (!uri || uri.startsWith('data:')) return null; // embedded: GLTFLoader's own path
    const url = THREE.LoaderUtils.resolveURL(uri, this.parser.options.path);
    const parser = this.parser;
    const abs = typeof location === 'undefined' ? url : new URL(url, location.href).href;
    return this.cache(abs, () => parser.loadTextureImage(textureIndex, source as number, parser.textureLoader));
  }
}

/**
 * Clone a cached model. Skinned models go through SkeletonUtils.clone so each
 * copy's SkinnedMeshes bind to the copy's own bones (Object3D.clone would bind
 * them to the cached original's skeleton, and every instance would animate as one).
 * Animation clips are shared by reference: Object3D.copy deep-copies userData via
 * JSON, which is slow for clips and turns them into plain objects.
 */
function cloneModel(m: THREE.Object3D): THREE.Object3D {
  const anims: unknown = m.userData.animations;
  if (anims !== undefined) delete m.userData.animations;
  let skinned = false;
  m.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
  });
  let c: THREE.Object3D;
  try {
    c = skinned ? cloneSkinned(m) : m.clone(true);
  } finally {
    if (anims !== undefined) m.userData.animations = anims;
  }
  if (anims !== undefined) c.userData.animations = anims;
  // geometry is shared with the cached original: scenes must not dispose it
  c.traverse((o) => (o.userData.shared = true));
  // a character's meshes swap to their coarse index buffer past LOD_FAR (modelLod.ts)
  attachLod(c);
  return c;
}
