import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { glbReady, glbTriangles, type Tri } from './glbTris';
import { coplanarPairs, visibleCoplanarPairs, type Unseen } from './coplanar';

/**
 * The peter_home kit (scene 1.4's SM_PH_* props, art/props/build_peter_*.py) has no layered faces
 * that z-fight: no two parallel faces within 5 mm of each other overlapping by more than 8 cm^2
 * where either side can be seen. The PS1 vertex snap moves a vertex up to half a 320x240 pixel,
 * so a decal, cloth or print laid 2-5 mm over a bigger face shimmers through it (the tablecloth
 * 2 mm over the dining table's top). The fix is in the source script: drop the hidden face, cut
 * the face round the overlay so both lie in one plane, or stand the layer 6 mm or more clear.
 *
 * 8 cm^2 is about a 3 cm square: at 1.5 m that is 3-4 pixels of a 320x240 frame; the pieces
 * under it (a shoe's sole on a slat, a pen on a pad) cannot show a shimmer.
 */

await glbReady();

const DIR = `${__dirname}/../public/assets/models/props/`;
const GAP = 0.005;
const MIN_AREA = 8e-4;

/** Room-space models: the space behind the shell's walls and under its floors is never seen. */
const ROOM = /Shell|Kitchen|Yard|Lino|KidsCorner|City/;
const roomUnseen: Unseen = (p) => p[0] < -3.801 || p[0] > 3.801 || p[2] > 3.201 || (p[2] < -3.001 && p[2] > -3.239);
/** Props stand on a floor at their pivot: below it is never seen (a bag's bottom on the boards). */
const floorUnseen: Unseen = (p) => p[1] < -0.001;

function hits(file: string) {
  const tris = glbTriangles(DIR + file);
  return visibleCoplanarPairs(tris, GAP, MIN_AREA, 0.999, { unseen: ROOM.test(file) ? roomUnseen : floorUnseen });
}

const quad = (y: number, x0: number, x1: number, z0: number, z1: number, mesh: string): Tri[] => [
  { a: [x0, y, z1], b: [x1, y, z1], c: [x1, y, z0], mesh, material: 0 },
  { a: [x0, y, z1], b: [x1, y, z0], c: [x0, y, z0], mesh, material: 0 },
];

describe('peter_home kit has no coplanar faces', () => {
  it('the detector flags a cloth 2 mm over a table top and passes one in the top\'s plane or 1 cm up', () => {
    const top = quad(0.75, -0.6, 0.6, -0.4, 0.4, 'top');
    expect(coplanarPairs([...top, ...quad(0.752, -0.5, 0.5, -0.3, 0.3, 'cloth')], GAP, MIN_AREA).length).toBeGreaterThan(0);
    expect(coplanarPairs([...top, ...quad(0.76, -0.5, 0.5, -0.3, 0.3, 'cloth')], GAP, MIN_AREA)).toHaveLength(0);
    // the fixed table: the top's face has a hole where the cloth lies (here: the cloth alone)
    expect(coplanarPairs(quad(0.75, -0.5, 0.5, -0.3, 0.3, 'cloth'), GAP, MIN_AREA)).toHaveLength(0);
  });

  const files = readdirSync(DIR).filter((f) => f.startsWith('SM_PH_') && f.endsWith('.glb')).sort();
  it('finds the kit', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files).toContain('SM_PH_DiningTable.glb');
  });
  for (const f of files) {
    it(f, () => {
      const found = hits(f).map((h) => `${h.a} / ${h.b}: ${(h.gap * 1000).toFixed(1)} mm apart, ${(h.area * 1e4).toFixed(0)} cm^2 at [${h.at.map((v) => v.toFixed(2)).join(', ')}]`);
      expect(found).toEqual([]);
    });
  }
});
