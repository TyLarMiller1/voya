import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CollisionWorld, GRID_MIN, type BoxCollider } from '../src/core/Collision';

/** A seeded generator (mulberry32): the same worlds every run. */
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

/** A street-sized world: walls, kerbs, furniture, rotated props, soft bags, two ground slabs. */
function boxes(seed: number, n: number): BoxCollider[] {
  const r = rng(seed);
  const out: BoxCollider[] = [
    { min: new THREE.Vector3(-60, -0.2, -60), max: new THREE.Vector3(60, 0, 60), surface: 'concrete', name: 'ground' },
    { min: new THREE.Vector3(-20, 0, -40), max: new THREE.Vector3(20, 0.12, 40), surface: 'wood', name: 'slab' },
  ];
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * 80;
    const z = (r() - 0.5) * 80;
    const w = 0.1 + r() * (r() < 0.1 ? 8 : 1.5);
    const d = 0.1 + r() * 1.5;
    const y0 = r() < 0.7 ? 0 : r() * 2;
    const h = r() < 0.3 ? 0.05 + r() * 0.3 : 0.5 + r() * 3;
    out.push({
      min: new THREE.Vector3(x - w / 2, y0, z - d / 2),
      max: new THREE.Vector3(x + w / 2, y0 + h, z + d / 2),
      rotY: r() < 0.3 ? (r() - 0.5) * Math.PI : 0,
      surface: r() < 0.5 ? 'concrete' : 'wood',
      soft: r() < 0.05,
      name: `b${i}`,
    });
  }
  return out;
}

/** The same boxes in two worlds: one with the grid, one scanning every box. */
function worlds(list: BoxCollider[]): { grid: CollisionWorld; brute: CollisionWorld; gb: BoxCollider[]; bb: BoxCollider[] } {
  const grid = new CollisionWorld();
  const brute = new CollisionWorld();
  brute.broadphase = false;
  const clone = (b: BoxCollider): BoxCollider => ({ ...b, min: b.min.clone(), max: b.max.clone() });
  const gb = list.map((b) => grid.addBox(clone(b)));
  const bb = list.map((b) => brute.addBox(clone(b)));
  return { grid, brute, gb, bb };
}

describe('CollisionWorld broadphase (uniform grid) matches the brute-force scan', () => {
  it('resolveCircle, groundAt, ceilingAt and raycast agree over thousands of random queries', () => {
    for (const seed of [1, 7, 42]) {
      const { grid, brute } = worlds(boxes(seed, 600));
      expect(grid.boxes.length).toBeGreaterThan(GRID_MIN);
      const r = rng(seed * 31);
      const pa = new THREE.Vector3();
      const pb = new THREE.Vector3();
      const na = new THREE.Vector3();
      const nb = new THREE.Vector3();
      const dir = new THREE.Vector3();
      for (let q = 0; q < 3000; q++) {
        const x = (r() - 0.5) * 90;
        const z = (r() - 0.5) * 90;
        const feet = r() < 0.8 ? 0 : r() * 2;
        // a walking step: shorter than the radius (the contract PlayerController keeps)
        pa.set(x, feet, z);
        pb.set(x, feet, z);
        const hitA = grid.resolveCircle(pa, 0.3, feet, feet + 1.75, 0.35, na);
        const hitB = brute.resolveCircle(pb, 0.3, feet, feet + 1.75, 0.35, nb);
        expect(hitA).toBe(hitB);
        expect(pa.x).toBeCloseTo(pb.x, 9);
        expect(pa.z).toBeCloseTo(pb.z, 9);
        expect(na.x).toBeCloseTo(nb.x, 9);
        expect(grid.lastSoft?.name).toBe(brute.lastSoft?.name);
        const ga = grid.groundAt(x, z, feet, 0.35, 0.3);
        const ga2 = ga ? { ...ga } : null;
        const gb2 = brute.groundAt(x, z, feet, 0.35, 0.3);
        expect(ga2).toEqual(gb2 ? { ...gb2 } : null);
        expect(grid.ceilingAt(x, z, feet, 0.3)).toBe(brute.ceilingAt(x, z, feet, 0.3));
        const o = new THREE.Vector3(x, 0.2 + r() * 2, z);
        dir.set(r() - 0.5, (r() - 0.5) * 0.4, r() - 0.5).normalize();
        const max = r() < 0.9 ? r() * 12 : Infinity;
        const ra = grid.raycast(o, dir, max);
        const ra2 = ra ? { dist: ra.dist, name: ra.box.name } : null;
        const rb = brute.raycast(o, dir, max);
        expect(ra2).toEqual(rb ? { dist: rb.dist, name: rb.box.name } : null);
      }
    }
    // thousands of queries against the brute-force scan: over vitest's 5 s on a loaded machine
  }, 60_000);

  it('a box moved in place (a door, a walker) is found after sync(), whatever cell it moved to', () => {
    const { grid, brute, gb, bb } = worlds(boxes(3, 200));
    // the query point is empty at first
    const p = new THREE.Vector3(70, 0, 70);
    expect(grid.resolveCircle(p.clone(), 0.3, 0, 1.75, 0.35)).toBe(false);
    for (const [list, w] of [[gb, grid], [bb, brute]] as const) {
      const b = list[10];
      b.min.set(69.8, 0, 69.8);
      b.max.set(70.2, 2, 70.2);
      b.rotY = 0.3;
      w.sync();
    }
    const a = p.clone();
    const c = p.clone();
    expect(grid.resolveCircle(a, 0.3, 0, 1.75, 0.35)).toBe(true);
    brute.resolveCircle(c, 0.3, 0, 1.75, 0.35);
    expect(a.distanceTo(c)).toBeLessThan(1e-9);
    // moved again (now on the dynamic list): still found, and its old cell no longer blocks
    gb[10].min.set(-70.2, 0, -70.2);
    gb[10].max.set(-69.8, 2, -69.8);
    grid.sync();
    expect(grid.resolveCircle(p.clone(), 0.3, 0, 1.75, 0.35)).toBe(false);
    expect(grid.raycast(new THREE.Vector3(-72, 1, -70), new THREE.Vector3(1, 0, 0), 5)?.box).toBe(gb[10]);
  });

  it('a box added after the grid was built is found (the grid is rebuilt)', () => {
    const { grid } = worlds(boxes(5, 100));
    expect(grid.groundAt(75, 75, 0, 0.35)).toBeNull();
    grid.addBox({ min: new THREE.Vector3(74, 0, 74), max: new THREE.Vector3(76, 0.2, 76), surface: 'wood' });
    expect(grid.groundAt(75, 75, 0, 0.35)?.surface).toBe('wood');
  });

  it('queries allocate nothing: the same result objects come back', () => {
    const { grid } = worlds(boxes(9, 300));
    const a = grid.groundAt(0, 0, 0, 0.35);
    const b = grid.groundAt(1, 1, 0, 0.35);
    expect(a).toBe(b);
  });
});
