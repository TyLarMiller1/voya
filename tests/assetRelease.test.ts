import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AssetManager } from '../src/assets/AssetManager';
import { debugFlag } from '../src/core/Debug';
import type { AssetManifest } from '../src/data/schema';

const manifest = (): AssetManifest =>
  ({
    basePath: 'assets/',
    assets: {
      'model.a': { type: 'model', src: 'models/a.glb', placeholder: { kind: 'box' } },
      'model.b': { type: 'model', src: 'models/b.glb', placeholder: { kind: 'box' } },
      'model.c': { type: 'model', src: 'models/c.glb', placeholder: { kind: 'box' } },
      'tex.x': { type: 'texture', src: 'textures/x.png', placeholder: { kind: 'grime' } },
    },
  }) as unknown as AssetManifest;

interface Internals {
  models: Map<string, THREE.Object3D>;
  textures: Map<string, THREE.Texture>;
}

function model(map: THREE.Texture, extra?: THREE.Texture): { root: THREE.Group; geo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial } {
  const geo = new THREE.BoxGeometry();
  const mat = new THREE.MeshBasicMaterial({ map });
  if (extra) mat.alphaMap = extra;
  const root = new THREE.Group();
  root.add(new THREE.Mesh(geo, mat));
  return { root, geo, mat };
}

describe('AssetManager.release', () => {
  it('frees what the next scene neither keeps nor uses, never a kept, live or global resource', () => {
    const am = new AssetManager(manifest(), '/');
    const inside = am as unknown as Internals;
    const global = new THREE.Texture();
    global.userData.global = true;
    const a = model(new THREE.Texture(), global); // scene-only: released
    const b = model(new THREE.Texture(), global); // in use by the live scene (a clone shares its geometry)
    const c = model(new THREE.Texture()); // kept by id
    const x = new THREE.Texture();
    inside.models.set('model.a', a.root);
    inside.models.set('model.b', b.root);
    inside.models.set('model.c', c.root);
    inside.textures.set('tex.x', x);
    const live = new THREE.Scene();
    live.add(new THREE.Mesh(b.geo, new THREE.MeshBasicMaterial({ map: global })));
    const spy = { a: vi.spyOn(a.geo, 'dispose'), b: vi.spyOn(b.geo, 'dispose'), c: vi.spyOn(c.geo, 'dispose'), g: vi.spyOn(global, 'dispose'), x: vi.spyOn(x, 'dispose') };

    const out = am.release(new Set(['model.c']), live);

    expect(out.sort()).toEqual(['model.a', 'tex.x']);
    expect(spy.a).toHaveBeenCalledOnce();
    expect(spy.b).not.toHaveBeenCalled();
    expect(spy.c).not.toHaveBeenCalled();
    expect(spy.g).not.toHaveBeenCalled(); // shared by every suited model
    expect(spy.x).toHaveBeenCalledOnce();
    expect(am.cachedIds.sort()).toEqual(['model.b', 'model.c']);
  });
});

describe('debugFlag', () => {
  it('is on for ?debug and ?debug=1, off without it and for 0 / false / off / no', () => {
    expect(debugFlag('')).toBe(false);
    expect(debugFlag('?debug')).toBe(true);
    expect(debugFlag('?debug=1')).toBe(true);
    expect(debugFlag('?scene=p1&debug=true')).toBe(true);
    for (const v of ['0', 'false', 'FALSE', 'off', 'no']) expect(debugFlag(`?debug=${v}`)).toBe(false);
  });
});
