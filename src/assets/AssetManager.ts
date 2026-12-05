import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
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
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const gltf = await new GLTFLoader().loadAsync(this.url(e.src));
        const root = gltf.scene;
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

  getImage(id: string): string {
    return this.images.get(id) ?? makePlaceholderImage(id);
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
  return c;
}
