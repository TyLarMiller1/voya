import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import type { AssetManifest, TriggerDef } from '../src/data/schema';
import { PropBatches } from '../src/core/props';

// --- light stand-ins for the DOM / WebGL parts AssetManager and BaseScene pull in
vi.mock('../src/rendering/proceduralTextures', () => ({
  makePlaceholderTexture: (id: string) => Object.assign(new THREE.Texture(), { name: `placeholder:${id}` }),
  makePlaceholderImage: (text: string) => `data:placeholder,${text}`,
}));
vi.mock('../src/assets/placeholderModels', () => {
  const model = (name: string) => {
    const g = new THREE.Group();
    g.name = name;
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    return g;
  };
  return { makePlaceholderModel: () => model('placeholder'), makeMissingModel: () => model('missing'), prepareLoadedModel: () => {} };
});
vi.mock('../src/audio/placeholderAudio', () => ({ makePlaceholderBuffer: async () => null }));
const gltfLoad = vi.fn<(url: string, loader?: { plugins: ((parser: unknown) => unknown)[] }) => Promise<{ scene: THREE.Object3D; animations: unknown[] }>>();
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    plugins: ((parser: unknown) => unknown)[] = [];
    register(p: (parser: unknown) => unknown) {
      this.plugins.push(p);
      return this;
    }
    setMeshoptDecoder() {
      return this;
    }
    loadAsync(url: string) {
      return gltfLoad(url, this);
    }
  },
}));

const { TriggerSystem } = await import('../src/core/Triggers');
const { AssetManager } = await import('../src/assets/AssetManager');
const { BaseScene } = await import('../src/core/BaseScene');
const { SaveSystem, parseSave, resolveSaveScene } = await import('../src/save/SaveSystem');
const { Settings, sanitizeSettings, DEFAULT_SETTINGS, resolvePadButtons, DEFAULT_PAD_BUTTONS } = await import('../src/core/Settings');

/** In-memory localStorage for node. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

// ------------------------------------------------------------------ triggers
describe('TriggerSystem', () => {
  function setup(triggers: TriggerDef[]) {
    const events = new EventBus<GameEvents>();
    const flags = new Flags(events);
    const player = { position: new THREE.Vector3(0, 0, 10) };
    const scenes = { changePending: false, request: vi.fn(() => {
      scenes.changePending = true;
      return Promise.resolve();
    }) };
    const save = { write: vi.fn() };
    const ctx = { events, flags, player, scenes, save } as unknown as GameContext;
    const sys = new TriggerSystem();
    sys.init(ctx);
    sys.prepareScene({ id: 'room', def: { title: 'room', module: null, triggers } } as unknown as GameScene);
    const log: string[] = [];
    events.on('trigger:enter', ({ id }) => log.push(`enter:${id}`));
    events.on('trigger:exit', ({ id }) => log.push(`exit:${id}`));
    const at = (x: number, z: number, dt = 1 / 60) => {
      player.position.set(x, 0, z);
      sys.update(dt, ctx);
    };
    return { sys, flags, log, at, ctx, scenes, save };
  }

  const box = (id: string, extra: Partial<TriggerDef> = {}): TriggerDef =>
    ({ id, shape: 'box', pos: [0, 1, 0], size: [2, 2, 2], actions: [{ do: 'flag', key: `hit_${id}`, value: true }], ...extra }) as TriggerDef;

  it('box: enter runs its actions, exit is reported, isInside/hasFired follow the player', () => {
    const { sys, flags, log, at } = setup([box('door')]);
    at(0, 10);
    expect(sys.isInside('door')).toBe(false);
    expect(sys.hasFired('door')).toBe(false);
    at(0, 0);
    expect(log).toEqual(['enter:door']);
    expect(flags.get('hit_door')).toBe(true);
    expect(sys.isInside('door')).toBe(true);
    expect(sys.hasFired('door')).toBe(true);
    at(0, 0);
    expect(log).toEqual(['enter:door']); // staying inside is not a new enter
    at(0, 10);
    expect(log).toEqual(['enter:door', 'exit:door']);
    expect(sys.isInside('door')).toBe(false);
    expect(sys.hasFired('door')).toBe(true);
    at(0, 0);
    expect(log).toEqual(['enter:door', 'exit:door', 'enter:door']); // not once: fires again
  });

  it('box once: fires the first time only', () => {
    const { log, at } = setup([box('door', { once: true })]);
    at(0, 0);
    at(0, 10);
    at(0, 0);
    expect(log).toEqual(['enter:door', 'exit:door']);
  });

  it('box with a failing condition does not fire until the condition holds on a later entry', () => {
    const { sys, flags, log, at } = setup([box('door', { if: { flag: 'key' } })]);
    at(0, 0);
    expect(log).toEqual([]);
    expect(sys.isInside('door')).toBe(true);
    expect(sys.hasFired('door')).toBe(false);
    flags.set('key', true);
    at(0, 10);
    at(0, 0);
    expect(log).toEqual(['exit:door', 'enter:door']);
  });

  it('timer: fires once after `after` seconds of game time, waiting for its condition', () => {
    const { sys, flags, log, at } = setup([{ id: 't', shape: 'timer', after: 2, if: { flag: 'go' }, actions: [{ do: 'flag', key: 'rang', value: true }] }]);
    for (let i = 0; i < 3; i++) at(0, 10, 1);
    expect(log).toEqual([]); // 3 s, but the condition is false
    flags.set('go', true);
    at(0, 10, 0.1);
    expect(log).toEqual(['enter:t']);
    expect(flags.get('rang')).toBe(true);
    expect(sys.hasFired('t')).toBe(true);
    at(0, 10, 5);
    expect(log).toEqual(['enter:t']);
  });

  it('onExit actions run when the player leaves a box whose actions ran on entry', () => {
    const zone = box('corridor', { if: { flag: 'lit' }, onExit: [{ do: 'flag', key: 'left_corridor', value: true }] } as Partial<TriggerDef>);
    const { flags, at } = setup([zone]);
    at(0, 0); // condition false: enter actions skipped, so no exit actions either
    at(0, 10);
    expect(flags.get('left_corridor')).toBeUndefined();
    flags.set('lit', true);
    at(0, 0);
    expect(flags.get('hit_corridor')).toBe(true);
    at(0, 10);
    expect(flags.get('left_corridor')).toBe(true);
  });

  it('a scene action is deferred (SceneManager.request) and ends the frame for the old scene: no later action or trigger runs', () => {
    const { log, at, flags, scenes } = setup([
      box('exit_door', { actions: [{ do: 'scene', id: 'next', spawn: 'porch' }] }),
      box('line_zone', { size: [4, 2, 4] }),
    ]);
    at(0, 0);
    expect(scenes.request).toHaveBeenCalledWith('next', { spawn: 'porch', autosave: true });
    expect(log).toEqual(['enter:exit_door']); // line_zone overlapping the door never fires
    expect(flags.get('hit_line_zone')).toBeUndefined();
    at(0, 0, 1); // nor on later frames while the change is pending
    expect(log).toEqual(['enter:exit_door']);
  });

  it('checkpoint action saves this scene, its spawn and checkpoint id', () => {
    const { at, save } = setup([box('cp', { actions: [{ do: 'checkpoint', id: 'chase_b', spawn: 'alley' }] })]);
    at(0, 0);
    expect(save.write).toHaveBeenCalledWith({ scene: 'room', spawn: 'alley', checkpoint: 'chase_b' });
  });

  it('checkpoint restore: triggers fired before the checkpoint start fired (once boxes and timers never replay); a fresh entry re-arms them', () => {
    const defs = [
      box('scare', { once: true }),
      { id: 'tick', shape: 'timer', after: 1, actions: [{ do: 'flag', key: 'ticked', value: true }] } as TriggerDef,
      box('cp', { once: true, pos: [0, 1, 20], actions: [{ do: 'checkpoint', id: 'chase_b', spawn: 'alley' }] }),
    ];
    const { sys, at, flags, log } = setup(defs);
    at(0, 0, 2); // the once scare and the timer fire
    at(0, 20); // the checkpoint
    expect(sys.firedIds().sort()).toEqual(['cp', 'scare', 'tick']);
    // caught: the scene is entered again from the checkpoint save
    const ctx = { events: new EventBus<GameEvents>(), flags, player: { position: new THREE.Vector3(0, 0, 20) }, save: { write: vi.fn() }, scenes: { changePending: false, entry: { id: 'room', restored: true, fired: ['scare', 'tick', 'cp'] } } } as unknown as GameContext;
    const again = new TriggerSystem();
    again.init(ctx);
    again.prepareScene({ id: 'room', def: { triggers: defs } } as unknown as GameScene);
    const fired: string[] = [];
    ctx.events.on('trigger:enter', ({ id }) => fired.push(id));
    for (const z of [20, 0, 10, 0]) {
      ctx.player.position.set(0, 0, z);
      again.update(1, ctx);
    }
    expect(fired).toEqual([]); // nothing replays
    expect(again.hasFired('scare')).toBe(true);
    expect(log.filter((l) => l.startsWith('enter:'))).toEqual(['enter:scare', 'enter:tick', 'enter:cp']);
    // a plain (not restored) entry re-arms everything
    (ctx.scenes as unknown as { entry: { restored: boolean } }).entry.restored = false;
    again.prepareScene({ id: 'room', def: { triggers: defs } } as unknown as GameScene);
    expect(again.firedIds()).toEqual([]);
  });

  it('unknown ids are neither inside nor fired; a new scene resets everything', () => {
    const { sys, at } = setup([box('door')]);
    at(0, 0);
    expect(sys.isInside('nope')).toBe(false);
    expect(sys.hasFired('nope')).toBe(false);
    sys.onSceneExit();
    expect(sys.hasFired('door')).toBe(false);
  });
});

// -------------------------------------------------------------------- assets
describe('AssetManager', () => {
  const manifest = (): AssetManifest =>
    ({
      basePath: 'assets/',
      assets: {
        'tex.real': { type: 'texture', src: 'textures/real.png', placeholder: { pattern: 'noise', colors: ['#000'] } },
        'tex.broken': { type: 'texture', src: 'textures/missing.png', placeholder: { pattern: 'noise', colors: ['#000'] } },
        'tex.none': { type: 'texture', placeholder: { pattern: 'noise', colors: ['#000'] } },
        'model.real': { type: 'model', src: 'models/real.glb', placeholder: { shape: 'box' } },
        'model.none': { type: 'model', placeholder: { shape: 'box' } },
        'model.b': { type: 'model', src: 'models/b.glb', placeholder: { shape: 'box' } },
      },
    }) as unknown as AssetManifest;

  let texLoad: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    texLoad = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async (url: string) => {
      if (url.includes('missing')) throw new Error('404');
      return Object.assign(new THREE.Texture(), { name: `file:${url}` }) as unknown as THREE.Texture<HTMLImageElement>;
    });
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    gltfLoad.mockReset();
  });
  afterEach(() => {
    texLoad.mockRestore();
    warn.mockRestore();
  });

  it('getTexture before preload: placeholder now, real file afterwards (the placeholder is not cached)', async () => {
    const am = new AssetManager(manifest(), '/');
    const early = am.getTexture('tex.real');
    expect(early.name).toBe('placeholder:tex.real');
    expect(am.getTexture('tex.real')).toBe(early); // same stand-in while loading
    expect(texLoad).toHaveBeenCalledTimes(1); // the load started in the background, once
    await am.load('tex.real');
    const late = am.getTexture('tex.real');
    expect(late.name).toBe('file:/assets/textures/real.png');
    expect(am.isPlaceholder('tex.real')).toBe(false);
    expect(warn.mock.calls.join('\n')).toMatch(/tex\.real.*before it was loaded/);
  });

  it('a file that fails to load: one warning, then the placeholder for good', async () => {
    const am = new AssetManager(manifest(), '/');
    await am.preload(['tex.broken', 'tex.broken']);
    expect(am.getTexture('tex.broken').name).toBe('placeholder:tex.broken');
    expect(am.isPlaceholder('tex.broken')).toBe(true);
    expect(warn.mock.calls.filter((c: unknown[]) => String(c[0]).includes('could not load')).length).toBe(1);
  });

  it('concurrent loads of one id share one request', async () => {
    const am = new AssetManager(manifest(), '/');
    await Promise.all([am.load('tex.real'), am.load('tex.real'), am.preload(['tex.real'])]);
    expect(texLoad).toHaveBeenCalledTimes(1);
  });

  it('no src: the placeholder is the asset (cached, no request)', () => {
    const am = new AssetManager(manifest(), '/');
    const t = am.getTexture('tex.none');
    expect(am.getTexture('tex.none')).toBe(t);
    expect(am.isPlaceholder('tex.none')).toBe(true);
    expect(texLoad).not.toHaveBeenCalled();
  });

  it('unknown ids never throw: a warning and a stand-in', () => {
    const am = new AssetManager(manifest(), '/');
    expect(am.getTexture('tex.nope')).toBeInstanceOf(THREE.Texture);
    expect(am.getModel('model.nope').name).toBe('missing');
    expect(warn).toHaveBeenCalled();
  });

  it('getModel before preload: placeholder clone now, the GLB once loaded', async () => {
    const glb = new THREE.Group();
    glb.name = 'glb';
    glb.add(new THREE.Mesh(new THREE.BoxGeometry()));
    gltfLoad.mockResolvedValue({ scene: glb, animations: [] });
    const am = new AssetManager(manifest(), '/');
    expect(am.getModel('model.real').name).toBe('placeholder');
    await am.load('model.real');
    expect(am.getModel('model.real').name).toBe('glb');
    expect(gltfLoad).toHaveBeenCalledTimes(1);
  });

  it('GLB atlases by uri: one texture shared by every model, freed only when no model or live scene uses it (ENG r4 #4)', async () => {
    const decoded: string[] = [];
    // a GLB with one material whose map is the shared atlas at ../textures/T_A_D.png
    gltfLoad.mockImplementation(async (url, loader) => {
      const parser = {
        json: { textures: [{ source: 0 }], images: [{ uri: '../textures/T_A_D.png' }] },
        options: { path: url.replace(/[^/]*$/, '') },
        textureLoader: {},
        loadTextureImage: async () => {
          decoded.push(url);
          return new THREE.Texture();
        },
      };
      const plugin = loader?.plugins[0](parser) as { loadTexture(i: number): Promise<THREE.Texture> };
      const map = await plugin.loadTexture(0);
      const scene = new THREE.Group();
      scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ map })));
      return { scene, animations: [] };
    });
    const am = new AssetManager(manifest(), '/');
    await am.preload(['model.real', 'model.b']);
    const mapOf = (o: THREE.Object3D) => ((o.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial).map;
    const a = am.getModel('model.real');
    const b = am.getModel('model.b');
    expect(mapOf(a)).toBeTruthy();
    expect(mapOf(a)).toBe(mapOf(b)); // one texture for the atlas
    expect(decoded.length).toBe(1); // fetched and decoded once
    expect(am.sharedTextureUrls.length).toBe(1);
    const tex = mapOf(a) as THREE.Texture;
    const disposed = vi.fn();
    tex.addEventListener('dispose', disposed);
    // the next scene keeps model.b: model.real goes, the atlas stays (model.b still uses it)
    expect(am.release(new Set(['model.b']), null)).toEqual(['model.real']);
    expect(disposed).not.toHaveBeenCalled();
    // a live scene still drawing the atlas (a baked prop batch) keeps it, not model.b
    const live = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ map: tex }));
    expect(am.release(new Set(), live)).toEqual(['model.b']);
    expect(disposed).not.toHaveBeenCalled();
    am.release(new Set(), null);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(am.sharedTextureUrls.length).toBe(0);
  });

  it('model clones share geometry with the cache and are marked userData.shared', () => {
    const am = new AssetManager(manifest(), '/');
    const a = am.getModel('model.none');
    const b = am.getModel('model.none');
    const meshA = a.children[0] as THREE.Mesh;
    const meshB = b.children[0] as THREE.Mesh;
    expect(meshA.geometry).toBe(meshB.geometry);
    expect(meshA.userData.shared).toBe(true);
    expect(a.userData.shared).toBe(true);
  });
});

// ------------------------------------------------------------- scene dispose
describe('BaseScene.dispose', () => {
  it('disposes geometry the scene built, never geometry shared with the asset cache', async () => {
    const am = new AssetManager({ basePath: '', assets: { 'model.crate': { type: 'model', placeholder: { shape: 'box' } } } } as unknown as AssetManifest, '/');
    const ctx = { data: { scenes: { scenes: { s: { title: 's', module: null } } } }, assets: am } as unknown as GameContext;
    class S extends BaseScene {
      readonly assets = ['model.crate'];
      async load() {}
    }
    const scene = new S('s', ctx);
    const own = scene.addBox({ size: [1, 1, 1], pos: [0, 0, 0] });
    const model = scene.addModel('model.crate', [0, 0, 0]);
    const shared = (model.children[0] as THREE.Mesh).geometry;
    const ownDispose = vi.spyOn(own.geometry, 'dispose');
    const sharedDispose = vi.spyOn(shared, 'dispose');
    scene.dispose();
    expect(ownDispose).toHaveBeenCalled();
    expect(sharedDispose).not.toHaveBeenCalled();
    expect(scene.assets).toEqual(['model.crate']);
  });

  it('frees a baked copy taken with ownGeometry() and the skeleton (bone texture) of a skinned clone', () => {
    const am = new AssetManager({ basePath: '', assets: { 'model.crate': { type: 'model', placeholder: { shape: 'box' } } } } as unknown as AssetManifest, '/');
    const ctx = { data: { scenes: { scenes: { s: { title: 's', module: null } } } }, assets: am } as unknown as GameContext;
    class S extends BaseScene {
      async load() {}
      bake(mesh: THREE.Mesh) {
        return this.ownGeometry(mesh, mesh.geometry.clone());
      }
    }
    const scene = new S('s', ctx);
    // a cloned model whose mesh gets a private (baked) copy of the shared geometry
    const model = scene.addModel('model.crate', [0, 0, 0]);
    const mesh = model.children[0] as THREE.Mesh;
    const shared = mesh.geometry;
    const baked = scene.bake(mesh);
    expect(baked).not.toBe(shared);
    expect(mesh.userData.shared).toBe(false);
    // a skinned clone (AssetManager marks clones shared): geometry stays, the per-clone skeleton goes
    const bone = new THREE.Bone();
    const skel = new THREE.Skeleton([bone]);
    skel.computeBoneTexture();
    const skinned = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    skinned.add(bone);
    skinned.bind(skel);
    skinned.userData.shared = true;
    scene.scene.add(skinned);
    const boneTex = skel.boneTexture!;
    const bakedDispose = vi.spyOn(baked, 'dispose');
    const sharedDispose = vi.spyOn(shared, 'dispose');
    const skinnedGeoDispose = vi.spyOn(skinned.geometry, 'dispose');
    const boneTexDispose = vi.spyOn(boneTex, 'dispose');
    scene.dispose();
    expect(bakedDispose).toHaveBeenCalled();
    expect(sharedDispose).not.toHaveBeenCalled();
    expect(skinnedGeoDispose).not.toHaveBeenCalled();
    expect(boneTexDispose).toHaveBeenCalledTimes(1);
    expect(skel.boneTexture).toBeNull();
  });

  it("frees a casting light's shadow map (a render target three never frees with the light)", () => {
    const am = new AssetManager({ basePath: '', assets: {} } as unknown as AssetManifest, '/');
    const ctx = { data: { scenes: { scenes: { s: { title: 's', module: null } } } }, assets: am } as unknown as GameContext;
    class S extends BaseScene {
      async load() {}
    }
    const scene = new S('s', ctx);
    const lamp = new THREE.PointLight(0xffffff, 1, 5);
    lamp.castShadow = true;
    const plain = new THREE.AmbientLight(0xffffff, 0.1); // no shadow at all: nothing to free, no throw
    scene.scene.add(lamp, plain);
    const shadowDispose = vi.spyOn(lamp.shadow, 'dispose');
    scene.dispose();
    expect(shadowDispose).toHaveBeenCalledTimes(1);
  });
});

// ------------------------------------------------------------- authored props
describe('PropBatches: alpha-tested (glTF MASK) props batch apart', () => {
  it('a cutout map gets its own batch, alpha-tested at its cutoff; opaque props with the same map do not', () => {
    const b = new PropBatches();
    const map = new THREE.Texture();
    map.name = 'T_CityCutout_D';
    const tri = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
      return g;
    };
    b.add(tri(), map, false, 0.5);
    b.add(tri(), map, false, 0.5);
    b.add(tri(), map);
    const meshes = b.flush(new THREE.Group());
    expect(meshes.map((m) => m.name).sort()).toEqual(['batch:prop:T_CityCutout_D', 'batch:prop:T_CityCutout_D:cut']);
    const cut = meshes.find((m) => m.name.endsWith(':cut'))!;
    expect((cut.material as THREE.Material).alphaTest).toBe(0.5);
    expect(cut.geometry.getAttribute('position').count).toBe(6);
    const opaque = meshes.find((m) => !m.name.endsWith(':cut'))!;
    expect((opaque.material as THREE.Material).alphaTest).toBe(0);
    b.dispose();
  });
});

describe('BaseScene.placeProp (ENG r4 #3): UCX colliders follow position, yaw and scale', () => {
  /** An SM_ prop as art/props exports it: a visible mesh, its UCX_ box (off-centre), an emit_ part and a socket. */
  function makeProp(): THREE.Object3D {
    const root = new THREE.Group();
    const vis = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1, 0.6).translate(0.2, 0.5, 0), new THREE.MeshLambertMaterial());
    vis.name = 'SM_Crate';
    const ucx = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1, 0.6).translate(0.2, 0.5, 0), new THREE.MeshLambertMaterial());
    ucx.name = 'UCX_SM_Crate_00';
    const emit = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1).translate(0, 1.05, 0), new THREE.MeshLambertMaterial());
    emit.name = 'emit_bulb';
    const socket = new THREE.Object3D();
    socket.name = 'SOCKET_Light';
    socket.position.set(0, 1, 0);
    root.add(vis, ucx, emit, socket);
    return root;
  }
  function setup() {
    const ctx = { data: { scenes: { scenes: { s: { title: 's', module: null } } } }, assets: { getModel: () => makeProp() } } as unknown as GameContext;
    class S extends BaseScene {
      async load() {}
      flush() {
        return this.flushProps();
      }
    }
    return new S('s', ctx);
  }
  /** World AABB of a collider (Collision: world = Ry(rotY) * local about the box centre). */
  function worldAabb(b: { min: THREE.Vector3; max: THREE.Vector3; rotY?: number }) {
    const r = b.rotY ?? 0;
    const c = Math.cos(r);
    const s = Math.sin(r);
    const cx = (b.min.x + b.max.x) / 2;
    const cz = (b.min.z + b.max.z) / 2;
    const hx = (b.max.x - b.min.x) / 2;
    const hz = (b.max.z - b.min.z) / 2;
    const ex = Math.abs(hx * c) + Math.abs(hz * s);
    const ez = Math.abs(hx * s) + Math.abs(hz * c);
    return { min: [cx - ex, b.min.y, cz - ez], max: [cx + ex, b.max.y, cz + ez] };
  }
  it('a scaled prop gets a scaled collider (0.5 x 2 x 0.5 about the pivot)', () => {
    const scene = setup();
    const parts = scene.placeProp('model.prop.crate', [1, 0, 2], { scale: [0.5, 2, 0.5] });
    expect(parts.colliders).toHaveLength(1);
    const b = parts.colliders[0];
    expect(b.name).toBe('UCX_SM_Crate_00');
    expect(b.rotY ?? 0).toBe(0); // unturned (CollisionWorld stores every box with a numeric rotY)
    expect([b.min.x, b.min.y, b.min.z]).toEqual([expect.closeTo(0.9, 6), expect.closeTo(0, 6), expect.closeTo(1.85, 6)]);
    expect([b.max.x, b.max.y, b.max.z]).toEqual([expect.closeTo(1.3, 6), expect.closeTo(2, 6), expect.closeTo(2.15, 6)]);
    expect(scene.collision.boxes).toContain(b);
    // the socket moves with the scale too
    expect(parts.sockets.get('Light')!.toArray()).toEqual([expect.closeTo(1, 6), expect.closeTo(2, 6), expect.closeTo(2, 6)]);
  });

  it('at any yaw and scale the collider covers exactly the placed UCX mesh (never an invisible wall)', () => {
    for (const rotY of [0, 30, 90, 166, -131]) {
      for (const scale of [[1, 1, 1], [0.7, 0.7, 0.7], [1.4, 0.5, 0.8]] as [number, number, number][]) {
        const scene = setup();
        const [b] = scene.placeProp('m', [-2, 0.2, 3], { rotY, scale }).colliders;
        // the UCX mesh as the prop draws it
        const root = makeProp();
        root.position.set(-2, 0.2, 3);
        root.rotation.set(0, THREE.MathUtils.degToRad(rotY), 0);
        root.scale.set(...scale);
        root.updateMatrixWorld(true);
        const want = new THREE.Box3().setFromObject(root.getObjectByName('UCX_SM_Crate_00')!);
        const got = worldAabb(b);
        for (let k = 0; k < 3; k++) {
          expect(got.min[k], `rotY ${rotY} scale ${scale} min[${k}]`).toBeCloseTo(want.min.getComponent(k), 5);
          expect(got.max[k], `rotY ${rotY} scale ${scale} max[${k}]`).toBeCloseTo(want.max.getComponent(k), 5);
        }
      }
    }
  });

  it('soft / collide:false / mirror; emit parts with a material; visible meshes batched by flushProps()', () => {
    const scene = setup();
    expect(scene.placeProp('m', [0, 0, 0], { soft: true, surface: 'wood' }).colliders[0]).toMatchObject({ soft: true, surface: 'wood' });
    expect(scene.placeProp('m', [0, 0, 0], { collide: false }).colliders).toHaveLength(0);
    expect(scene.placeProp('m', [0, 0, 0], { mirrorY: 0.05 }).colliders).toHaveLength(0);
    expect(scene.collision.boxes).toHaveLength(1);
    // no emit material: the light part is left out; with one, it is drawn with it
    expect(scene.placeProp('m', [0, 0, 0], { collide: false }).emits).toHaveLength(0);
    const em = new THREE.MeshLambertMaterial();
    const lit = scene.placeProp('m', [0, 0, 0], { collide: false, emitMaterial: em });
    expect(lit.emits).toHaveLength(1);
    expect(lit.emits[0].material).toBe(em);
    // the UCX box is never drawn; every visible mesh lands in one batch (one texture), the mirror in its own
    const meshes = scene.flush();
    expect(meshes.map((m) => m.name).sort()).toEqual(['batch:mirror:prop:plain', 'batch:prop:plain']);
    const main = meshes.find((m) => m.name === 'batch:prop:plain')!;
    // 4 placed non-mirror visible meshes x 36 vertices (a box, non-indexed), with the baked light attribute
    expect(main.geometry.getAttribute('position').count).toBe(4 * 36);
    expect(main.geometry.getAttribute('ps1Baked')).toBeDefined();
    expect(scene.flush()).toHaveLength(0);
    scene.dispose();
  });
});

// ---------------------------------------------------------------- save, settings
describe('SaveSystem', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const events = new EventBus<GameEvents>();
    const flags = new Flags(events);
    const save = new SaveSystem();
    const objectives = { current: '2_6_photograph' as string | null };
    const built = new Set(['test_room', '1_3', '2_7', 'end']);
    const scenes = { goTo: vi.fn(async () => {}), has: (id: string) => built.has(id) };
    const data = { scenes: { startScene: 'test_room', order: ['1_3', '2_7', 'end'], scenes: { test_room: {}, '1_3': {}, '2_7': {}, end: {} } } };
    save.init({ events, flags, objectives, scenes, data } as unknown as GameContext);
    const written: string[] = [];
    events.on('save:written', ({ scene, checkpoint }) => written.push(checkpoint ? `${scene}#${checkpoint}` : scene));
    return { save, flags, written, objectives, scenes, built, data };
  }

  it('a save for a scene with no file in this build continues at the nearest earlier built scene, at its start (ENG r6 #1)', () => {
    const { save, built, data } = setup();
    data.scenes.order = ['p1', '1_2', '1_3', '2_7', 'end'];
    Object.assign(data.scenes.scenes, { p1: {}, '1_2': {} });
    built.add('p1');
    built.add('1_2');
    built.delete('1_3');
    built.delete('2_7');
    const put = (d: unknown) => localStorage.setItem('distortedLight.save.v1', JSON.stringify(d));
    put({ v: 2, scene: '2_7', spawn: 'bus', checkpoint: 'chase', fired: ['a'], objective: '2_7_run', flags: { met: true }, savedAt: 9 });
    // 2_7 and 1_3 have no file: back to 1_2's start, flags kept, the missing scene's spawn/checkpoint/objective dropped
    expect(save.load()).toEqual({ v: 2, scene: '1_2', flags: { met: true }, savedAt: 9 });
    expect(save.hasSave()).toBe(true);
    // nothing earlier is built: no CONTINUE
    built.delete('p1');
    built.delete('1_2');
    expect(save.load()).toBeNull();
    // a built scene loads as saved
    built.add('2_7');
    expect(save.load()).toMatchObject({ scene: '2_7', spawn: 'bus', checkpoint: 'chase' });
    // a crafted save of the end card: none; a built scene outside "order" (the test room, ?testsave) loads as saved
    put({ v: 2, scene: 'end', flags: {} });
    expect(save.load()).toBeNull();
    put({ v: 2, scene: 'test_room', flags: {} });
    expect(save.load()).toMatchObject({ scene: 'test_room' });
  });

  it('resolveSaveScene is pure: built as is, else the nearest earlier built scene, else null', () => {
    const base = { v: 2 as const, scene: 'c', spawn: 's', flags: { f: 1 }, savedAt: 1 };
    const order = ['a', 'b', 'c', 'end'];
    expect(resolveSaveScene(base, order, () => true)).toBe(base);
    expect(resolveSaveScene(base, order, (id) => id === 'a')).toEqual({ v: 2, scene: 'a', flags: { f: 1 }, savedAt: 1 });
    expect(resolveSaveScene(base, order, (id) => id === 'end')).toBeNull();
    expect(resolveSaveScene({ ...base, scene: 'x' }, order, (id) => id !== 'x')).toBeNull(); // not in order, no file
    expect(resolveSaveScene({ ...base, scene: 'x' }, order, () => true)).not.toBeNull(); // not in order, built
  });

  it('never saves the "end" card, even though it is in the order', () => {
    const { save, written } = setup();
    expect(save.canSave('end')).toBe(false);
    expect(save.canSave('2_7')).toBe(true);
    save.write({ scene: 'end' });
    expect(written).toEqual([]);
  });

  it('writes the scene, spawn, checkpoint, objective and flags, and reads them back', () => {
    const { save, flags, written } = setup();
    flags.set('pushedHard', true);
    save.write({ scene: '2_7', spawn: 'bus', checkpoint: 'chase_bus' });
    expect(written).toEqual(['2_7#chase_bus']);
    const d = save.load();
    expect(d).toMatchObject({ v: 2, scene: '2_7', spawn: 'bus', checkpoint: 'chase_bus', objective: '2_6_photograph', flags: { pushedHard: true } });
    expect(save.hasSave()).toBe(true);
    save.clear();
    expect(save.hasSave()).toBe(false);
  });

  it('a checkpoint save stores the fired triggers and restore() passes them on; parseSave keeps only sane ids', async () => {
    const { save, scenes } = setup();
    (save as unknown as { ctx: { triggers: unknown } }).ctx.triggers = { firedIds: () => ['scare', 'cp'] };
    save.write({ scene: '2_7', spawn: 'bus', checkpoint: 'chase_bus' });
    expect(save.load()?.fired).toEqual(['scare', 'cp']);
    await save.restore();
    expect(scenes.goTo).toHaveBeenCalledWith('2_7', expect.objectContaining({ restored: true, checkpoint: 'chase_bus', fired: ['scare', 'cp'] }));
    save.write({ scene: '2_7' }); // a scene-start save: nothing has fired yet, no list
    expect(save.load()?.fired).toBeUndefined();
    expect(parseSave({ v: 2, scene: 'a', checkpoint: 'c', fired: ['ok', 3, '', 'x'.repeat(65)], flags: {} })?.fired).toEqual(['ok']);
    expect(parseSave({ v: 2, scene: 'a', fired: ['ok'], flags: {} })?.fired).toBeUndefined(); // no checkpoint, no list
  });

  it('only scenes in scenes.json "order" are saved: the test room never is', () => {
    const { save, written } = setup();
    expect(save.write({ scene: 'test_room' })).toBe(false);
    expect(written).toEqual([]);
    expect(save.load()).toBeNull();
  });

  it('restore() puts the flags back and goes to the saved scene, spawn, checkpoint and objective (never writing)', async () => {
    const { save, flags, scenes, written } = setup();
    flags.set('pushedHard', true);
    save.write({ scene: '2_7', spawn: 'bus', checkpoint: 'chase_bus' });
    flags.clear();
    flags.set('later', 1);
    expect(await save.restore()).toBe(true);
    expect(flags.toJSON()).toEqual({ pushedHard: true });
    expect(scenes.goTo).toHaveBeenCalledWith('2_7', { spawn: 'bus', checkpoint: 'chase_bus', objective: '2_6_photograph', restored: true });
    expect(written).toEqual(['2_7#chase_bus']);
    save.clear();
    expect(await save.restore()).toBe(false);
  });

  it('reads an old v1 save (scene start, no objective: the scene keeps its own)', () => {
    const { save } = setup();
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 1, scene: '1_3', flags: { a: true, junk: 'x' }, savedAt: 5 }));
    const d = save.load()!;
    expect(d).toEqual({ v: 2, scene: '1_3', flags: { a: true }, savedAt: 5 });
    expect('objective' in d).toBe(false);
  });

  it('corrupt, foreign or stale save data reads as no save', () => {
    const { save } = setup();
    localStorage.setItem('distortedLight.save.v1', '{oops');
    expect(save.load()).toBeNull();
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 3, scene: '1_3' }));
    expect(save.load()).toBeNull();
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 2, scene: 3 }));
    expect(save.load()).toBeNull();
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 2, scene: 'cut_scene_removed' }));
    expect(save.load()).toBeNull();
  });
});

describe('Settings', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  it('pad buttons: every action exactly one button, never two on one; overrides first-wins; sanitised and persisted; swap and reset', () => {
    expect(resolvePadButtons(null)).toEqual(DEFAULT_PAD_BUTTONS);
    // interact on B with no swap stored: crouch loses B and takes the first free bindable button
    const r = resolvePadButtons({ interact: 1 });
    expect(r.interact).toBe(1);
    expect(new Set(Object.values(r)).size).toBe(6);
    expect(r.crouch).not.toBe(1);
    // refused: Start (9), d-pad (12), Home (16), not a number; a button claimed twice keeps the first action
    expect(resolvePadButtons({ run: 9, crouch: 12, phone: 16, suit: '2' as never })).toEqual(DEFAULT_PAD_BUTTONS);
    expect(resolvePadButtons({ run: 5, crouch: 5 })).toMatchObject({ run: 5, crouch: 1 });
    // stored junk is cleaned on load
    const clean = sanitizeSettings({ padBindings: { run: 5, crouch: 5, jump: 3, phone: 9, suit: 2.5, objective: 8 } });
    expect(clean.padBindings).toEqual({ run: 5 }); // crouch lost the duplicate, objective 8 is its default
    expect(sanitizeSettings({ padBindings: [1, 2] }).padBindings).toEqual({});

    const events = new EventBus<GameEvents>();
    const changed: string[] = [];
    events.on('settings:changed', ({ key }) => changed.push(key));
    const st = new Settings(events);
    // Interact onto Y (Phone's): swapped, Phone takes A
    expect(st.bindPadSwap('interact', 3)).toEqual({ swapped: 'phone', oldButton: 0 });
    expect(st.padButtons()).toMatchObject({ interact: 3, phone: 0 });
    expect(changed).toEqual(['padBindings']);
    // free button: no swap; refused button: nothing changes
    expect(st.bindPadSwap('run', 4)).toEqual({ swapped: null, oldButton: 10 });
    expect(st.bindPadSwap('run', 9)).toEqual({ swapped: null, oldButton: 4 });
    expect(st.padButton('run')).toBe(4);
    // persisted, and reloaded the same
    expect(new Settings(new EventBus<GameEvents>()).padButtons()).toEqual(st.padButtons());
    // SETTINGS > DEFAULTS keeps the remap; the CONTROLS reset clears it
    st.reset();
    expect(st.padButton('run')).toBe(4);
    st.resetPadBindings();
    expect(st.padButtons()).toEqual(DEFAULT_PAD_BUTTONS);
  });

  it('sanitises stored data: unknown keys, wrong types, out-of-range numbers, bad enums', () => {
    const s = sanitizeSettings({
      master: 7,
      music: -1,
      voice: 'loud',
      sensitivity: Number.NaN,
      padSensitivity: 2,
      invertY: 'yes',
      subtitles: false,
      subtitleSize: 'xl',
      runMode: 'toggle',
      crouchMode: 'sometimes',
      brightness: 0.1,
      hacked: true,
      __proto__: { polluted: true },
    });
    expect(s.master).toBe(1);
    expect(s.music).toBe(0);
    expect(s.voice).toBe(DEFAULT_SETTINGS.voice);
    expect(s.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
    expect(s.padSensitivity).toBe(2);
    expect(s.invertY).toBe(false);
    expect(s.subtitles).toBe(false);
    expect(s.subtitleSize).toBe('m');
    expect(s.runMode).toBe('toggle');
    expect(s.crouchMode).toBe('toggle');
    expect(s.brightness).toBe(0.6);
    expect(Object.keys(s).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    // snapped to the menu's steps, so every stored value is one the menu can show
    expect(sanitizeSettings({ cameraMotion: 0.3, master: 0.46 })).toMatchObject({ cameraMotion: 0.5, master: 0.5 });
  });

  it('keyBindings keeps only known actions bound to key codes', () => {
    const s = sanitizeSettings({ keyBindings: { forward: 'KeyI', back: 42, jump: 'Space', run: 'Escape', crouch: '<img>', phone: 'Numpad5' } });
    expect(s.keyBindings).toEqual({ forward: 'KeyI', phone: 'Numpad5' });
    expect(sanitizeSettings({ keyBindings: ['KeyW'] }).keyBindings).toEqual({});
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('junk')).toEqual(DEFAULT_SETTINGS);
  });

  it('the constructor survives corrupt storage and persists sanitised values', () => {
    localStorage.setItem('distortedLight.settings.v1', '{not json');
    expect(new Settings(new EventBus<GameEvents>()).all()).toEqual(DEFAULT_SETTINGS);
    localStorage.setItem('distortedLight.settings.v1', JSON.stringify({ master: 3, subtitleSize: 'l' }));
    const s = new Settings(new EventBus<GameEvents>());
    expect(s.get('master')).toBe(1);
    expect(s.get('subtitleSize')).toBe('l');
  });

  it('bind / conflicts / resetBindings; reset() keeps the key bindings', () => {
    const events = new EventBus<GameEvents>();
    const changed: string[] = [];
    events.on('settings:changed', ({ key }) => changed.push(key));
    const s = new Settings(events);
    expect(s.binding('forward')).toBe('KeyW');
    s.bind('forward', 'KeyE');
    expect(s.binding('forward')).toBe('KeyE');
    expect(s.actionsOn('KeyE')).toEqual(['forward', 'interact']);
    expect([...s.conflicts()].sort()).toEqual(['forward', 'interact']);
    expect(changed).toEqual(['keyBindings']);
    expect(JSON.parse(localStorage.getItem('distortedLight.settings.v1')!).keyBindings).toEqual({ forward: 'KeyE' });
    s.bind('forward', 'Escape'); // reserved: ignored
    expect(s.binding('forward')).toBe('KeyE');
    s.set('master', 0.2);
    s.reset();
    expect(s.get('master')).toBe(DEFAULT_SETTINGS.master);
    expect(s.binding('forward')).toBe('KeyE');
    s.resetBindings();
    expect(s.binding('forward')).toBe('KeyW');
    expect(s.conflicts().size).toBe(0);
    // binding() reports what Input actually does: forward keeps ArrowUp when W is taken, so no conflict
    s.bind('interact', 'KeyW');
    expect(s.binding('forward')).toBe('ArrowUp');
    expect(s.keyMap().KeyW).toBe('interact');
    expect(s.conflicts().size).toBe(0);
    // Tab stays the objective key (fixed): a rebind adds a key beside it
    s.bind('objective', 'KeyO');
    expect(s.keyMap().Tab).toBe('objective');
    expect(s.keyMap().KeyO).toBe('objective');
    s.bind('objective', 'Tab');
    expect(s.all().keyBindings.objective).toBeUndefined();
  });

  it('bindSwap: a taken key is swapped, so two actions never share one and nothing is left keyless', () => {
    const s = new Settings(new EventBus<GameEvents>());
    // BACK takes E: INTERACT gets BACK's old S
    expect(s.bindSwap('back', 'KeyE')).toEqual({ swapped: 'interact', oldKey: 'KeyS' });
    expect(s.binding('back')).toBe('KeyE');
    expect(s.binding('interact')).toBe('KeyS');
    expect(s.conflicts().size).toBe(0);
    expect(s.keyMap().KeyE).toBe('back');
    expect(s.keyMap().KeyS).toBe('interact');
    // and back again: both overrides disappear (defaults)
    expect(s.bindSwap('back', 'KeyS')).toEqual({ swapped: 'interact', oldKey: 'KeyE' });
    expect(s.all().keyBindings).toEqual({});
    // a free key is no swap
    expect(s.bindSwap('forward', 'KeyI')).toEqual({ swapped: null, oldKey: 'KeyW' });
    expect(s.binding('forward')).toBe('KeyI');
    // reserved keys are refused
    expect(s.bindSwap('forward', 'Escape').swapped).toBeNull();
    expect(s.binding('forward')).toBe('KeyI');
  });

  it('padLayout is a sanitised choice; padSticks says which stick moves', async () => {
    const { padSticks } = await import('../src/core/Settings');
    expect(sanitizeSettings({ padLayout: 'southpaw' }).padLayout).toBe('southpaw');
    expect(sanitizeSettings({ padLayout: 'lefty' }).padLayout).toBe('standard');
    expect(sanitizeSettings({ reduceFlashing: true }).reduceFlashing).toBe(true);
    expect(sanitizeSettings({ reduceFlashing: 'yes' }).reduceFlashing).toBe(false);
    expect(padSticks('standard')).toEqual({ move: 'left', look: 'right' });
    expect(padSticks('southpaw')).toEqual({ move: 'right', look: 'left' });
  });
});
