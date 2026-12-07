import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import setsJson from '../src/data/sets.json';
import type { BakeEmitterDef, SetsData } from '../src/data/schema';
import { apartmentLight, brassLight, type AptBake, type ApartmentLight } from '../src/sets/apartment';
import { bakeEmitters } from '../src/rendering/lighting';
import { MAIN_STREET_PORTALS, MAIN_STREET_TO_SHOP, MAIN_STREET_ZONES } from '../src/scenes/blocks/mainStreet';

/*
 * The apartment's baked light moved from code to data (sets.json apartment `bakeModel`): the
 * data-driven apartmentLight must bake exactly what the hand-written one did. REFERENCE is that
 * function as it was (its constants inline), kept here only to prove the move changed nothing.
 */
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
function reference(mode: ApartmentLight, emitters: readonly BakeEmitterDef[], x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  const day = mode === 'morning';
  if (z < -2.62 || y < -0.4) {
    const k = day ? 1 : 0.12;
    const up = ny > 0.5 ? 1.05 : ny < -0.5 ? 0.45 : 0.82;
    return out.set(0.62 * k * up, 0.66 * k * up, 0.7 * k * up);
  }
  if (z > 2.5) {
    const dx = 1.6 - x;
    const dy = 2.3 - y;
    const dz = 3.25 - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const lam = d < 1e-3 ? 1 : Math.max(0, ((dx * nx + dy * ny + dz * nz) / d + 0.4) / 1.4);
    const w = Math.pow(clamp01(1 - d / 4.2), 1.5) * lam;
    return out.set(0.05 + 0.85 * w, 0.045 + 0.58 * w, 0.035 + 0.25 * w);
  }
  const hi = clamp01(y / 2.6);
  const win = day ? 0.45 + 0.55 * clamp01((-z + 2.4) / 4.8) : 0.5;
  const ex = clamp01(Math.min(x + 3, 3 - x) / 0.9);
  const ez = clamp01(Math.min(z + 2.4, 2.4 - z) / 0.9);
  const corner = 0.4 + 0.6 * Math.min(1, ex + ez) * (0.55 + 0.45 * Math.max(ex, ez));
  const b = (day ? 1.05 : 0.35) * (0.45 + 0.55 * hi) * win * corner * (ny < -0.5 ? 1.15 : ny > 0.5 ? 0.6 : 1);
  if (day) out.set(0.058 * b, 0.06 * b, 0.062 * b);
  else out.set(0.05 * b, 0.058 * b, 0.066 * b);
  bakeEmitters(emitters, x, y, z, nx, ny, nz, out);
  return out;
}
const GLINT = { morning: { p: [-0.3, 1.6, -2.5], col: [0.95, 0.74, 0.4] }, night: { p: [-2.4, 0.9, -0.1], col: [0.34, 0.4, 0.5] } };
function referenceBrass(mode: Exclude<ApartmentLight, 'dawn'>, emitters: readonly BakeEmitterDef[], x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
  reference(mode, emitters, x, y, z, nx, ny, nz, out);
  const g = GLINT[mode];
  const dx = g.p[0] - x;
  const dy = g.p[1] - y;
  const dz = g.p[2] - z;
  const inv = 1 / Math.max(1e-3, Math.sqrt(dx * dx + dy * dy + dz * dz));
  const lam = Math.max(0, (dx * nx + dy * ny + dz * nz) * inv);
  const w = lam ** 5;
  const up = Math.max(0, -ny) * 0.5 + 0.1;
  out.x = out.x * 1.15 + g.col[0] * w * 0.2 + 0.05 * up;
  out.y = out.y * 1.15 + g.col[1] * w * 0.2 + 0.035 * up;
  out.z = out.z * 1.15 + g.col[2] * w * 0.2 + 0.015 * up;
  return out;
}

const apt = (setsJson as unknown as SetsData).sets.apartment;

describe('the apartment bake is data (sets.json apartment bakeModel)', () => {
  for (const mode of ['morning', 'night'] as const) {
    it(`bakes exactly what the hand-written light did (${mode}: room, street, landing, emitters, brass glint)`, () => {
      const bake: AptBake = { mode, emitters: apt.bake![mode], model: apt.bakeModel![mode] };
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const n = new THREE.Vector3();
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      let worst = 0;
      for (let i = 0; i < 4000; i++) {
        // the room, the street below and beyond the window, the landing, and the edges between them
        const x = -4 + rnd() * 10;
        const y = -1 + rnd() * 4;
        const z = -3.2 + rnd() * 7.5;
        n.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        if (i % 5 === 0) n.set(0, i % 2 ? 1 : -1, 0);
        apartmentLight(bake, x, y, z, n.x, n.y, n.z, a);
        reference(mode, bake.emitters, x, y, z, n.x, n.y, n.z, b);
        worst = Math.max(worst, a.distanceTo(b));
        brassLight(bake, x, y, z, n.x, n.y, n.z, a);
        referenceBrass(mode, bake.emitters, x, y, z, n.x, n.y, n.z, b);
        worst = Math.max(worst, a.distanceTo(b));
      }
      expect(worst).toBeLessThan(1e-9);
    });
  }

  it("1.1b's culler zones and portals and 1.2's shop frame come from sets.json main_street", () => {
    expect(MAIN_STREET_ZONES.map((z) => [z.id, z.rects.length])).toEqual([['street', 3], ['main', 2]]);
    expect(MAIN_STREET_ZONES[0].rects[0]).toEqual({ minX: -6.5, maxX: 6.5, minZ: -40.5, maxZ: 24 });
    expect(MAIN_STREET_PORTALS).toEqual([{ a: 'street', b: 'main', z: -40.5, x1: -6.5, x2: 6.5 }]);
    expect(MAIN_STREET_TO_SHOP).toEqual({ offset: [-31, -0.15, 57.2], rotY: 0 });
  });
});
