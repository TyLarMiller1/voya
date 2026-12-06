import { describe, expect, it } from 'vitest';
import { CB_HOME, CULL_STRIDE, ViewCuller, personRecord } from '../src/scenes/blocks/viewCull';
import { MAIN_STREET_PORTALS, MAIN_STREET_ZONES } from '../src/scenes/blocks/mainStreet';

/**
 * 1.1b's view culler (ENG r7 #6) on the Main Street block's own zones and portal: her street
 * (x -6.5..6.5, z -40.5..24, two alleys east) and Main Street (z -54.5..-40.5) meet only
 * through the junction mouth at z -40.5, x -6.5..6.5. Fog far 40 m (walkToWork).
 */
const FAR = 40;
const culler = () => new ViewCuller(MAIN_STREET_ZONES, MAIN_STREET_PORTALS, FAR);
const NORTH = [0, 0, -1] as const;

function box(c: ViewCuller, minX: number, maxX: number, minZ: number, maxZ: number, minY = 0, maxY = 12): boolean {
  return c.visible(minX, maxX, minZ, maxZ, c.homeMask({ minX, maxX, minZ, maxZ }), minY, maxY);
}

describe('ViewCuller (1.1b street block)', () => {
  it('finds the eye zone and a box\'s home zones', () => {
    const c = culler();
    expect(c.zoneAt(0, 0)).toBe(0); // her street
    expect(c.zoneAt(10, -5)).toBe(0); // the first alley
    expect(c.zoneAt(-30, -47)).toBe(1); // Main Street
    expect(c.zoneAt(-30, 0)).toBe(-1); // inside a building block
    expect(c.homeMask({ minX: -1, maxX: 1, minZ: -42, maxZ: -39 })).toBe(0b11); // straddles the mouth
    expect(c.homeMask({ minX: 20, maxX: 22, minZ: 0, maxZ: 2 })).toBe(0);
  });

  it('draws a cell of her own street in front of her and inside the fog', () => {
    const c = culler();
    c.setEye(0, 1.6, 10, ...NORTH);
    expect(box(c, -6.5, -3, -5, 1)).toBe(true);
    expect(box(c, 3, 6.5, 5, 11)).toBe(true); // beside her: depth ~-1, never culled by plain distance
  });

  it('culls a cell whose nearest part is past the fog in view depth', () => {
    const c = culler();
    c.setEye(0, 1.6, 20, ...NORTH);
    // nearest face at z -21: 41 m deep
    expect(box(c, -6.5, 6.5, -27, -21)).toBe(false);
    // same cell, a step closer: 39 m
    c.setEye(0, 1.6, 18, ...NORTH);
    expect(box(c, -6.5, 6.5, -27, -21)).toBe(true);
    // turned away (looking south): the cell lies behind her, depth negative, so kept (the frustum culls it)
    c.setEye(0, 1.6, 20, 0, 0, 1);
    expect(box(c, -6.5, 6.5, -27, -21)).toBe(true);
  });

  it('culls by depth, not distance: a cell far to the side but shallow in view depth is kept', () => {
    const c = new ViewCuller(MAIN_STREET_ZONES, MAIN_STREET_PORTALS, 10);
    c.setEye(0, 1.6, -47, -1, 0, 0); // on Main Street, looking west
    expect(box(c, -44.5, -40, -54, -50)).toBe(false); // 40 m along the view: fogged
    c.setEye(0, 1.6, -47, 0, 0, -1); // looking north: the same cell is only ~3 m deep
    expect(box(c, -44.5, -40, -54, -50)).toBe(true);
  });

  it('shows a Main Street cell seen through the junction mouth', () => {
    const c = culler();
    c.setEye(0, 1.6, -22, ...NORTH);
    // straight through the mouth
    expect(box(c, -3, 3, -52, -46)).toBe(true);
    // round the corner: its projection onto z -40.5 falls left of the mouth (x < -6.5)
    expect(box(c, -44, -36, -54, -48)).toBe(false);
    // stand in the mouth: the same cell is now in her zone (Main Street) and drawn
    c.setEye(0, 1.6, -45, ...NORTH);
    expect(box(c, -44, -36, -54, -48)).toBe(true);
  });

  it('shows a cell straddling the mouth from both zones, and hides a street cell from Main Street round the corner', () => {
    const c = culler();
    c.setEye(-30, 1.6, -47, 1, 0, 0); // on Main Street west of the junction, looking east
    expect(box(c, -2, 2, -43, -38)).toBe(true); // touches both zones
    // the street's cell beyond the mouth: from x -30 its projection on z -40.5 is east of the mouth
    expect(box(c, 3, 6.5, -20, -14)).toBe(false);
    c.setEye(0, 1.6, -47, 0, 0, 1); // in front of the mouth, looking down her street
    expect(box(c, 3, 6.5, -20, -14)).toBe(true);
  });

  it('draws everything in range from an eye outside every zone (conservative)', () => {
    const c = culler();
    c.setEye(-30, 1.6, 0, 1, 0, 0); // inside a block (a cutscene camera)
    expect(box(c, -44, -36, -54, -48)).toBe(true);
    expect(box(c, 3, 6.5, -20, -14)).toBe(true);
  });

  it('culls people by their own far (sooner than the fog) and finds a walker\'s zones as it moves', () => {
    const c = culler();
    c.setEye(0, 1.6, 10, ...NORTH);
    const rec = new Float64Array(CULL_STRIDE * 2);
    personRecord(rec, CULL_STRIDE, 0, -25, 0.3, 0, FAR - 2.5);
    expect(c.pointVisible(rec, CULL_STRIDE)).toBe(true); // ~34.7 m deep
    personRecord(rec, CULL_STRIDE, 0, -29, 0.3, 0, FAR - 2.5);
    expect(c.pointVisible(rec, CULL_STRIDE)).toBe(false); // ~38.7 m: past the people's margin
    expect(rec[CULL_STRIDE + CB_HOME]).toBe(1); // her street
    // a walker on Main Street out of the mouth's sight line
    c.setEye(0, 1.6, -20, ...NORTH);
    expect(c.visiblePoint(-30, -47, 0.3)).toBe(false);
    expect(c.visiblePoint(0, -47, 0.3)).toBe(true);
    // somewhere no zone covers: culled by distance only
    expect(c.visiblePoint(-20, -30, 0.3)).toBe(true);
  });

  it('boxVisible agrees with visible() on a stored record', () => {
    const c = culler();
    const rec = new Float64Array(CULL_STRIDE);
    const b = { minX: -3, maxX: 3, minZ: -52, maxZ: -46 };
    c.writeRecord(rec, 0, b, 0, 12);
    for (const z of [-22, -10, 0, 18]) {
      c.setEye(0, 1.6, z, ...NORTH);
      expect(c.boxVisible(rec, 0)).toBe(box(c, b.minX, b.maxX, b.minZ, b.maxZ));
    }
  });
});
