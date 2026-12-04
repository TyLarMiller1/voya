import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { GameScene } from '../src/core/BaseScene';
import type { AssetManifest, TriggerDef } from '../src/data/schema';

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
  return { makePlaceholderModel: () => model('placeholder'), makeMissingModel: () => model('missing') };
});
vi.mock('../src/audio/placeholderAudio', () => ({ makePlaceholderBuffer: async () => null }));
const gltfLoad = vi.fn<(url: string) => Promise<{ scene: THREE.Object3D; animations: unknown[] }>>();
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    loadAsync(url: string) {
      return gltfLoad(url);
    }
  },
}));

const { TriggerSystem } = await import('../src/core/Triggers');
const { AssetManager } = await import('../src/assets/AssetManager');
const { BaseScene } = await import('../src/core/BaseScene');
const { SaveSystem } = await import('../src/save/SaveSystem');
const { Settings, sanitizeSettings, DEFAULT_SETTINGS } = await import('../src/core/Settings');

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
    const ctx = { events, flags, player } as unknown as GameContext;
    const sys = new TriggerSystem();
    sys.init(ctx);
    sys.onSceneEnter({ id: 'room', def: { title: 'room', module: null, next: null, triggers } } as unknown as GameScene);
    const log: string[] = [];
    events.on('trigger:enter', ({ id }) => log.push(`enter:${id}`));
    events.on('trigger:exit', ({ id }) => log.push(`exit:${id}`));
    const at = (x: number, z: number, dt = 1 / 60) => {
      player.position.set(x, 0, z);
      sys.update(dt, ctx);
    };
    return { sys, flags, log, at, ctx };
  }

  const box = (id: string, extra: Partial<TriggerDef> = {}): TriggerDef =>
    ({ id, shape: 'box', pos: [0, 1, 0], size: [2, 2, 2], actions: [{ do: 'setFlag', key: `hit_${id}`, value: true }], ...extra }) as TriggerDef;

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
    const { sys, flags, log, at } = setup([{ id: 't', shape: 'timer', after: 2, if: { flag: 'go' }, actions: [{ do: 'setFlag', key: 'rang', value: true }] }]);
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
      },
    }) as unknown as AssetManifest;

  let texLoad: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    texLoad = vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async (url: string) => {
      if (url.includes('missing')) throw new Error('404');
      return Object.assign(new THREE.Texture(), { name: `file:${url}` });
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
    expect(warn.mock.calls.filter((c) => String(c[0]).includes('could not load')).length).toBe(1);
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
    const ctx = { data: { scenes: { scenes: { s: { title: 's', module: null, next: null } } } }, assets: am } as unknown as GameContext;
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
});

// ---------------------------------------------------------------- save, settings
describe('SaveSystem', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const events = new EventBus<GameEvents>();
    const flags = new Flags(events);
    const save = new SaveSystem();
    save.init({ events, flags } as unknown as GameContext);
    const written: string[] = [];
    events.on('save:written', ({ scene }) => written.push(scene));
    return { save, flags, written };
  }

  it('writes the scene and flags, and reads them back', () => {
    const { save, flags, written } = setup();
    flags.set('pushedHard', true);
    save.write('1_3');
    expect(written).toEqual(['1_3']);
    const d = save.load();
    expect(d?.scene).toBe('1_3');
    expect(d?.flags).toEqual({ pushedHard: true });
    expect(save.hasSave()).toBe(true);
    save.clear();
    expect(save.hasSave()).toBe(false);
  });

  it('the test room is never a checkpoint', () => {
    const { save, written } = setup();
    save.write('test_room');
    expect(written).toEqual([]);
    expect(save.load()).toBeNull();
  });

  it('corrupt or foreign save data reads as no save', () => {
    const { save } = setup();
    localStorage.setItem('distortedLight.save.v1', '{oops');
    expect(save.load()).toBeNull();
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 2, scene: 'p1' }));
    expect(save.load()).toBeNull();
    localStorage.setItem('distortedLight.save.v1', JSON.stringify({ v: 1, scene: 3 }));
    expect(save.load()).toBeNull();
  });
});

describe('Settings', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
  afterEach(() => vi.unstubAllGlobals());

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
});
