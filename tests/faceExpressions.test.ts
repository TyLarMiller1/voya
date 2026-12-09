import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as THREE from 'three';
import {
  FACE_CHARACTERS,
  FACE_EXPRESSIONS,
  FACE_LIDS,
  FaceExpressions,
  faceAssetIds,
  setExpression,
  type FaceAssetSource,
} from '../src/scenes/shared/faceExpressions';
import { createPS1Material } from '../src/rendering/ps1Material';
import manifest from '../src/data/assets.json';

const ROOT = resolve(__dirname, '..');

function atlas(name: string): THREE.Texture {
  const t = new THREE.Texture();
  t.userData.sharedUri = `http://x/assets/textures/models/T_${name}_D.png`;
  return t;
}

/** A character clone: a head mesh on the cast atlas, a suit mesh on another, sharing the cache's materials. */
function person(name: string, shared?: { head: THREE.MeshLambertMaterial; suit: THREE.MeshLambertMaterial }) {
  const head = shared?.head ?? createPS1Material({ map: atlas(name) });
  const suit = shared?.suit ?? createPS1Material({ map: atlas(`${name}Suit`) });
  const root = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BufferGeometry(), head);
  const lid = new THREE.Mesh(new THREE.BufferGeometry(), head);
  const s = new THREE.Mesh(new THREE.BufferGeometry(), suit);
  root.add(body, lid, s);
  return { root, body, lid, suit: s, head, suitMat: suit };
}

function assets(loaded: string[], placeholder: string[] = []): FaceAssetSource & { tex: Map<string, THREE.Texture> } {
  const tex = new Map<string, THREE.Texture>();
  for (const id of loaded) tex.set(id, new THREE.Texture());
  return {
    tex,
    has: (id) => id.startsWith('tex.face.'),
    getTexture: (id) => tex.get(id) ?? new THREE.Texture(),
    isPlaceholder: (id) => placeholder.includes(id),
    get cachedIds() {
      return [...tex.keys()];
    },
  };
}

describe('face expressions', () => {
  it('swaps the head atlas on a material of the model\'s own, never the cache\'s', () => {
    const a = assets(faceAssetIds('leah'));
    const p = person('Leah');
    const other = person('Leah', { head: p.head, suit: p.suitMat });
    const f = FaceExpressions.for(p.root, a)!;
    expect(f).not.toBeNull();
    expect(f.key).toBe('leah');
    const own = p.body.material as THREE.MeshLambertMaterial;
    expect(own).not.toBe(p.head);
    expect(p.lid.material).toBe(own); // one copy for every mesh on the atlas
    expect(own.userData.instanceMaterial).toBe(true); // BaseScene.dispose frees it
    expect(p.suit.material).toBe(p.suitMat); // the suit's atlas is not a face
    expect(f.set('sad')).toBe(true);
    expect(own.map).toBe(a.tex.get('tex.face.leah.sad'));
    expect(own.map!.flipY).toBe(false); // the GLB atlas's UVs
    expect(p.head.map!.userData.sharedUri).toMatch(/T_Leah_D/); // the cache's material untouched
    expect(other.body.material).toBe(p.head); // another clone keeps its face
    expect(f.current).toBe('sad');
    expect(f.set('neutral')).toBe(true);
    expect(own.map).toBe(p.head.map);
  });

  it('hangs the loaded variants on the material (warm uploads them, release keeps them)', () => {
    const a = assets(faceAssetIds('peter'));
    const p = person('Peter');
    FaceExpressions.for(p.root, a);
    const rec = p.body.material as unknown as Record<string, unknown>;
    for (const e of ['sad', 'smile', 'fear']) expect(rec[`face_${e}`]).toBe(a.tex.get(`tex.face.peter.${e}`));
  });

  it('leaves the face alone when a variant is missing, placeholder or not loaded', () => {
    const a = assets(['tex.face.dana.sad', 'tex.face.dana.fear'], ['tex.face.dana.fear']);
    const p = person('Dana');
    const f = FaceExpressions.for(p.root, a)!;
    const own = p.body.material as THREE.MeshLambertMaterial;
    const base = own.map;
    expect(f.set('smile')).toBe(false);
    expect(f.set('fear')).toBe(false);
    expect(own.map).toBe(base);
    expect(f.current).toBe('neutral');
    expect(f.has('sad')).toBe(true);
    expect(f.set('sad')).toBe(true);
  });

  it('is null for a model without variants; a second for() reuses the copy and restores neutral', () => {
    expect(FaceExpressions.for(person('June').root, assets([]))).toBeNull();
    const a = assets(faceAssetIds('okoye_young'));
    const p = person('OkoyeYoung');
    const f1 = FaceExpressions.for(p.root, a)!;
    f1.set('fear');
    const own = p.body.material;
    const f2 = FaceExpressions.for(p.root, a)!;
    expect(p.body.material).toBe(own);
    expect((own as THREE.MeshLambertMaterial).map).toBe(p.head.map);
    expect(f2.key).toBe('okoye_young');
    expect(setExpression(p.root, 'smile', a)).toBe(true);
  });

  it('inPlace swaps a scene-owned (baked) material directly, keeping its shared gain', () => {
    const a = assets(faceAssetIds('peter'));
    const gain = { value: 0.7 };
    const baked = createPS1Material({ map: atlas('Peter'), baked: true, bakeGain: gain });
    const p = person('Peter', { head: baked, suit: createPS1Material({ map: atlas('PeterSuit') }) });
    const f = FaceExpressions.for(p.root, a, { inPlace: true })!;
    expect(p.body.material).toBe(baked);
    expect(f.set('smile')).toBe(true);
    expect(baked.map).toBe(a.tex.get('tex.face.peter.smile'));
    expect(baked.userData.ps1BakeGain).toBe(gain);
    f.set('neutral');
    expect(baked.map!.userData.sharedUri).toMatch(/T_Peter_D/);
  });

  it('lid cues and ids cover every expression and character', () => {
    for (const e of FACE_EXPRESSIONS) expect(FACE_LIDS[e]).toBeGreaterThan(0);
    expect(FACE_LIDS.fear).toBeGreaterThan(1);
    expect(FACE_LIDS.sad).toBeLessThan(1);
    expect(FACE_LIDS.rolled).toBeLessThan(1);
    expect(faceAssetIds('leah')).toEqual(['tex.face.leah.sad', 'tex.face.leah.smile', 'tex.face.leah.fear', 'tex.face.leah.rolled']);
    // rolled is Leah's only (2.7's soul pull)
    expect(faceAssetIds('peter')).toEqual(['tex.face.peter.sad', 'tex.face.peter.smile', 'tex.face.peter.fear']);
  });

  it('every variant asset is in assets.json, ships, and equals its art/textures source', () => {
    const entries = (manifest as { basePath: string; assets: Record<string, { type: string; src: string | null }> }).assets;
    const bad: string[] = [];
    for (const id of faceAssetIds(...FACE_CHARACTERS)) {
      const e = entries[id];
      if (!e || e.type !== 'texture' || !e.src) {
        bad.push(`${id}: missing`);
        continue;
      }
      const shipped = join(ROOT, 'public/assets', e.src);
      const name = e.src.split('/').pop()!;
      const src = join(ROOT, 'art/textures', name);
      if (!existsSync(shipped)) bad.push(`${id}: ${e.src} not shipped`);
      else if (!existsSync(src)) bad.push(`${id}: no source art/textures/${name}`);
      else if (!readFileSync(src).equals(readFileSync(shipped))) bad.push(`${id}: differs from art/textures/${name}`);
    }
    expect(bad).toEqual([]);
  });
});
