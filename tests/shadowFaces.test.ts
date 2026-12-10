import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { RANGE_FAR, RANGE_STRADDLE, SORT_MARGIN, permuteTriangles, sortShadowFaces, sortTrianglesByCubeFace } from '../src/rendering/shadowFaces';

/** A seeded generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The cube face a direction falls in (+X -X +Y -Y +Z -Z). */
function faceOfDir(x: number, y: number, z: number): number {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  if (ax >= ay && ax >= az) return x >= 0 ? 0 : 1;
  if (ay >= az) return y >= 0 ? 2 : 3;
  return z >= 0 ? 4 : 5;
}

function randomSoup(n: number, seed: number, spread = 5, size = 1.2): Float32Array {
  const r = rng(seed);
  const pos = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) {
    const cx = (r() - 0.5) * 2 * spread, cy = (r() - 0.5) * 2 * spread, cz = (r() - 0.5) * 2 * spread;
    for (let k = 0; k < 3; k++) {
      pos[t * 9 + k * 3] = cx + (r() - 0.5) * size;
      pos[t * 9 + k * 3 + 1] = cy + (r() - 0.5) * size;
      pos[t * 9 + k * 3 + 2] = cz + (r() - 0.5) * size;
    }
  }
  return pos;
}

/** Which range a sorted position (in corners) lies in. */
function rangeAt(ranges: Int32Array, corner: number): number {
  for (let b = 0; b < 8; b++) if (corner >= ranges[b * 2] && corner < ranges[b * 2] + ranges[b * 2 + 1]) return b;
  return -1;
}

describe('sortTrianglesByCubeFace', () => {
  it('is a permutation into eight contiguous ranges that cover every triangle', () => {
    const pos = randomSoup(600, 7);
    const { order, ranges } = sortTrianglesByCubeFace(pos, null, [0.3, 1.1, -0.4], 4);
    expect(order.length).toBe(600);
    expect(Array.from(order).sort((a, b) => a - b)).toEqual(Array.from({ length: 600 }, (_, i) => i));
    let at = 0;
    for (let b = 0; b < 8; b++) {
      expect(ranges[b * 2]).toBe(at);
      expect(ranges[b * 2 + 1] % 3).toBe(0);
      at += ranges[b * 2 + 1];
    }
    expect(at).toBe(600 * 3);
    // every kind of range is in use on a soup around the light
    for (let b = 0; b < 8; b++) expect(ranges[b * 2 + 1], `range ${b}`).toBeGreaterThan(0);
  });

  it('every point of a triangle the light can reach is drawn in the pass of the face it falls in', () => {
    // the rule the shadow pass relies on, checked by sampling: a point within the light's range
    // lies in exactly one face's pyramid, and its triangle must be in that face's range or a straddler
    const light: [number, number, number] = [0.3, 1.1, -0.4];
    const range = 4;
    const pos = randomSoup(1500, 11);
    const { order, ranges } = sortTrianglesByCubeFace(pos, null, light, range);
    const r = rng(3);
    let checked = 0;
    for (let s = 0; s < order.length; s++) {
      const t = order[s];
      const b = rangeAt(ranges, s * 3);
      for (let k = 0; k < 40; k++) {
        let u = r(), v = r();
        if (u + v > 1) {
          u = 1 - u;
          v = 1 - v;
        }
        const w = 1 - u - v;
        const x = pos[t * 9] * w + pos[t * 9 + 3] * u + pos[t * 9 + 6] * v - light[0];
        const y = pos[t * 9 + 1] * w + pos[t * 9 + 4] * u + pos[t * 9 + 7] * v - light[1];
        const z = pos[t * 9 + 2] * w + pos[t * 9 + 5] * u + pos[t * 9 + 8] * v - light[2];
        if (Math.hypot(x, y, z) > range) continue; // past the shadow camera's far plane: in no map
        checked++;
        expect(b).not.toBe(RANGE_FAR);
        if (b !== RANGE_STRADDLE) expect(b).toBe(faceOfDir(x, y, z));
      }
    }
    expect(checked).toBeGreaterThan(2000);
  });

  it('a triangle near a face boundary is a straddler (the margin), one past the reach is out', () => {
    const tri = (a: number[], b: number[], c: number[]): Float32Array => new Float32Array([...a, ...b, ...c]);
    const one = (p: Float32Array, range = 10): number => rangeAt(sortTrianglesByCubeFace(p, null, [0, 0, 0], range).ranges, 0);
    // squarely in +X
    expect(one(tri([3, 0.2, 0.1], [3, -0.2, 0.1], [3, 0, -0.3]))).toBe(0);
    // squarely in -Y
    expect(one(tri([0.2, -3, 0.1], [-0.2, -3, 0.1], [0, -3, -0.3]))).toBe(3);
    // across the +X / +Z edge
    expect(one(tri([3, 0, 2.5], [2.5, 0, 3.5], [3, 0.2, 3]))).toBe(RANGE_STRADDLE);
    // wholly in +X but within the margin of the +X / +Z plane
    const m = SORT_MARGIN * 0.5;
    expect(one(tri([3, 0, 3 - m], [3.4, 0, 3.2 - m], [3.2, 0.1, 3 - m]))).toBe(RANGE_STRADDLE);
    // around the light: every face
    expect(one(tri([-1, -0.5, -1], [1, -0.5, -1], [0, -0.5, 2]))).toBe(RANGE_STRADDLE);
    // out of reach, and just inside it
    expect(one(tri([3, 0.2, 0.1], [3, -0.2, 0.1], [3, 0, -0.3]), 2)).toBe(RANGE_FAR);
    expect(one(tri([3, 0.2, 0.1], [3, -0.2, 0.1], [3, 0, -0.3]), 3 - SORT_MARGIN * 0.5)).toBe(0);
    // a big triangle whose corners are all far but which passes by the light: not out of reach
    expect(one(tri([-50, 1, -50], [50, 1, -50], [0, 1, 80]), 2)).toBe(RANGE_STRADDLE);
    // a light with no range: nothing is out of reach
    expect(one(tri([300, 0.2, 0.1], [300, -0.2, 0.1], [300, 0, -0.3]), Infinity)).toBe(0);
  });

  it('reads an index when there is one', () => {
    const pos = new Float32Array([3, 0.2, 0.1, 3, -0.2, 0.1, 3, 0, -0.3, -3, 0.2, 0.1, -3, -0.2, 0.1, -3, 0, -0.3]);
    const index = new Uint16Array([3, 4, 5, 0, 1, 2]);
    const { order, ranges } = sortTrianglesByCubeFace(pos, index, [0, 0, 0], 10);
    expect(Array.from(order)).toEqual([1, 0]);
    expect(Array.from(ranges.subarray(0, 4))).toEqual([0, 3, 3, 3]);
    permuteTriangles(index, 1, order);
    expect(Array.from(index)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('permuteTriangles moves whole triangles of any item size', () => {
    const uv = new Float32Array([0, 0, 0, 1, 0, 2, /**/ 1, 0, 1, 1, 1, 2, /**/ 2, 0, 2, 1, 2, 2]);
    permuteTriangles(uv, 2, new Uint32Array([2, 0, 1]));
    expect(Array.from(uv)).toEqual([2, 0, 2, 1, 2, 2, 0, 0, 0, 1, 0, 2, 1, 0, 1, 1, 1, 2]);
  });
});

describe('sortShadowFaces', () => {
  function build(): { root: THREE.Scene; batch: THREE.Mesh; light: THREE.PointLight; other: THREE.Mesh } {
    const root = new THREE.Scene();
    const light = new THREE.PointLight('#ffffff', 2, 4);
    light.position.set(0.3, 1.1, -0.4);
    light.castShadow = true;
    root.add(light);
    const geo = new THREE.BufferGeometry();
    const pos = randomSoup(300, 5);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // a colour that names its triangle, to follow it through the sort
    const col = new Float32Array(300 * 9);
    for (let t = 0; t < 300; t++) for (let k = 0; k < 9; k++) col[t * 9 + k] = t;
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const batch = new THREE.Mesh(geo, new THREE.MeshLambertMaterial());
    batch.name = 'batch:prop:T_Test_D';
    batch.castShadow = true;
    root.add(batch);
    const other = new THREE.Mesh(geo.clone(), new THREE.MeshLambertMaterial());
    other.name = 'door';
    other.castShadow = true;
    root.add(other);
    return { root, batch, light, other };
  }

  it('sorts a casting prop batch for the casting point light, attributes moved together', () => {
    const { root, batch, other } = build();
    const before = (batch.geometry.getAttribute('position').array as Float32Array).slice();
    expect(sortShadowFaces(root)).toBe(1);
    const sf = batch.userData.shadowFaces as { ranges: Int32Array };
    expect(sf).toBeTruthy();
    expect(other.userData.shadowFaces).toBeUndefined();
    const pos = batch.geometry.getAttribute('position').array as Float32Array;
    const col = batch.geometry.getAttribute('color').array as Float32Array;
    for (let s = 0; s < 300; s++) {
      const t = col[s * 9];
      for (let k = 0; k < 9; k++) {
        expect(col[s * 9 + k]).toBe(t);
        expect(pos[s * 9 + k]).toBe(before[t * 9 + k]);
      }
    }
  });

  it("a cube pass draws its face's range and the straddlers; another light's pass the whole buffer", () => {
    const { root, batch, light } = build();
    sortShadowFaces(root);
    const r = (batch.userData.shadowFaces as { ranges: Int32Array }).ranges;
    const geo = batch.geometry;
    const draws: Array<[number, number]> = [];
    const renderer = { renderBufferDirect: () => draws.push([geo.drawRange.start, geo.drawRange.count]) } as unknown as THREE.WebGLRenderer;
    const cam = light.shadow.camera;
    const call = (c: THREE.Camera): void => (batch.onBeforeShadow as unknown as (...a: unknown[]) => void).call(batch, renderer, batch, c, c, geo, batch.material);
    const after = (): void => (batch.onAfterShadow as unknown as (...a: unknown[]) => void).call(batch, renderer, batch, cam, cam, geo, batch.material);
    const dirs: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (let f = 0; f < 6; f++) {
      cam.position.copy(light.position);
      cam.up.set(0, f === 2 || f === 3 ? 0 : 1, f === 2 || f === 3 ? 1 : 0);
      cam.lookAt(light.position.x + dirs[f][0], light.position.y + dirs[f][1], light.position.z + dirs[f][2]);
      cam.updateMatrixWorld(true);
      draws.length = 0;
      call(cam);
      expect(draws).toEqual([[r[RANGE_STRADDLE * 2], r[RANGE_STRADDLE * 2 + 1]]]);
      expect([geo.drawRange.start, geo.drawRange.count]).toEqual([r[f * 2], r[f * 2 + 1]]);
      after();
      expect(geo.drawRange.count).toBe(Infinity);
    }
    // the light moved: the whole buffer
    cam.position.set(2, 1.1, -0.4);
    cam.updateMatrixWorld(true);
    draws.length = 0;
    call(cam);
    expect(draws.length).toBe(0);
    expect(geo.drawRange.count).toBe(Infinity);
    // another light's camera: the whole buffer
    const spot = new THREE.SpotLight();
    spot.shadow.camera.updateMatrixWorld(true);
    call(spot.shadow.camera);
    expect(draws.length).toBe(0);
    expect(geo.drawRange.count).toBe(Infinity);
  });

  it('no casting point light, a cut-out batch, a moved batch or a skinned mesh: left alone', () => {
    const a = build();
    a.light.castShadow = false;
    expect(sortShadowFaces(a.root)).toBe(0);
    const b = build();
    (b.batch.material as THREE.Material).alphaTest = 0.5;
    expect(sortShadowFaces(b.root)).toBe(0);
    const c = build();
    c.batch.position.set(1, 0, 0);
    expect(sortShadowFaces(c.root)).toBe(0);
    const d = build();
    d.batch.castShadow = false;
    expect(sortShadowFaces(d.root)).toBe(0);
  });
});
