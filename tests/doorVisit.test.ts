import { describe, expect, it } from 'vitest';
import { SHADOW_DEPTH, SHADOW_IN, SHADOW_OUT, doorShadow, leafBox, swingEase } from '../src/scenes/apartmentNight/doorVisit';
import { readGameData } from '../vite.config';

describe("2.5's visit at her door (doorVisit.ts)", () => {
  it('the line under the door darkens as the feet arrive, stays dark while they stand there, and comes back', () => {
    expect(doorShadow(-1, 2, false)).toBe(1);
    expect(doorShadow(SHADOW_IN / 2, 2, false)).toBeLessThan(1);
    expect(doorShadow(SHADOW_IN / 2, 2, false)).toBeGreaterThan(SHADOW_DEPTH);
    for (let t = SHADOW_IN; t < SHADOW_IN + 2; t += 0.05) {
      const k = doorShadow(t, 2, false);
      expect(k).toBeGreaterThanOrEqual(SHADOW_DEPTH - 0.07);
      expect(k).toBeLessThanOrEqual(SHADOW_DEPTH + 0.07);
    }
    expect(doorShadow(SHADOW_IN + 2 + SHADOW_OUT + 0.01, 2, false)).toBe(1);
  });

  it('REDUCE FLASHING: no waver while they stand', () => {
    for (let t = SHADOW_IN; t < SHADOW_IN + 2; t += 0.1) expect(doorShadow(t, 2, true)).toBe(SHADOW_DEPTH);
  });

  it('the swing eases out and ends at 1', () => {
    expect(swingEase(0)).toBe(0);
    expect(swingEase(1)).toBe(1);
    expect(swingEase(0.5)).toBeGreaterThan(0.5);
    expect(swingEase(2)).toBe(1);
  });

  it("the leaf's collider turns about the hinge with the leaf (same distance, three's rotation sense)", () => {
    const out = new Float64Array(2);
    leafBox(1.67, 2.44, 2.09, 2.44, 0, out);
    expect(out[0]).toBeCloseTo(1.67);
    expect(out[1]).toBeCloseTo(2.44);
    leafBox(1.67, 2.44, 2.09, 2.44, -Math.PI / 2, out);
    expect(Math.hypot(out[0] - 2.09, out[1] - 2.44)).toBeCloseTo(0.42);
    // three's Ry(-90 deg) takes -x to -z: a leaf running -x from its hinge swings into the room (-z)
    expect(out[0]).toBeCloseTo(2.09);
    expect(out[1]).toBeCloseTo(2.02);
  });

  it('the tin is a mark of 2.5 outside her door, with its open and look interactables gated on the visit', () => {
    const s = readGameData().scenes.scenes['2_5'];
    const tin = s.marks!.lunch_tin;
    expect(tin.model).toBe('model.prop.lunch_tin');
    expect(tin.pos[2]).toBeGreaterThan(2.5); // past the door's line, on the landing
    const ids = (s.interactables ?? []).map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(['2_5_door', '2_5_tin']));
    const door = s.interactables!.find((i) => i.id === '2_5_door')!;
    expect(JSON.stringify(door.if)).toContain('2_5_tin_left');
  });
});
