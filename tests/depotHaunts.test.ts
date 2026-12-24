/** 2.6's haunts among the rows (src/scenes/depot/rowHauntLogic.ts, haunts.json pool 2_6_rows) and the unfold's aim and strike. */
import { describe, expect, it } from 'vitest';
import { GAZE_SECONDS, Gaze, Trail, halfWidthDeg, inFrame, nearerSlot } from '../src/scenes/depot/rowHauntLogic';
import { readGameData } from '../vite.config';

const data = readGameData();

describe('they only move when she is not looking', () => {
  it('inFrame: inside the horizontal field, never outside it; at her feet counts as in', () => {
    // facing -Z, half 45 deg
    expect(inFrame(0, 0, 0, -1, 0, -5, 45)).toBe(true);
    expect(inFrame(0, 0, 0, -1, 4.9, -5, 45)).toBe(true);
    expect(inFrame(0, 0, 0, -1, 5.2, -5, 45)).toBe(false);
    expect(inFrame(0, 0, 0, -1, 0, 5, 45)).toBe(false);
    expect(inFrame(0, 0, 0, -1, 0.3, 0.3, 45)).toBe(true);
    // looking straight down she could see anything near
    expect(inFrame(0, 0, 0, 0, 0, 5, 45)).toBe(true);
  });
  it('halfWidthDeg: half the horizontal field', () => {
    expect(halfWidthDeg(90, 1)).toBeCloseTo(45);
    expect(halfWidthDeg(60, 4 / 3)).toBeCloseTo(37.6, 0);
  });
  it('Gaze: a glance is not a look; seen sticks; away counts only out of the picture', () => {
    const g = new Gaze();
    for (let t = 0; t < GAZE_SECONDS - 0.06; t += 0.05) expect(g.step(true, true, 0.05)).toBe(false);
    g.step(false, true, 0.05);
    expect(g.seen).toBe(false);
    let fired = 0;
    for (let t = 0; t < 1; t += 0.05) if (g.step(true, true, 0.05)) fired++;
    expect(fired).toBe(1);
    expect(g.away).toBe(0);
    g.step(false, false, 0.4);
    g.step(false, false, 0.4);
    expect(g.away).toBeCloseTo(0.8);
    g.step(false, true, 0.1);
    expect(g.away).toBe(0);
    expect(g.seen).toBe(true);
  });
  it('Trail: a point a step, newest first, the oldest dropped', () => {
    const t = new Trail(4, 1);
    for (let i = 0; i <= 60; i++) t.add(i * 0.1, 0);
    expect(t.count).toBe(4);
    expect(t.xs[t.at(0)]).toBeCloseTo(6, 0);
    expect(t.xs[t.at(3)]).toBeLessThan(t.xs[t.at(0)] - 2.9);
    expect(t.at(4)).toBe(-1);
  });
  it('nearerSlot: one slot at a time toward her, never the one at her elbow', () => {
    const zs = [0, -0.6, -1.2, -1.8, -2.4];
    expect(nearerSlot(4, zs, 0, 0.5)).toBe(3);
    expect(nearerSlot(1, zs, 0, 0.5)).toBe(1);
    expect(nearerSlot(0, zs, -2.4, 0.5)).toBe(1);
  });
});

describe('the pool', () => {
  it('eight haunts among the rows, four a playthrough; nothing written on screen about any of them', () => {
    const h = data.haunts!;
    expect(h.pools['2_6_rows']).toEqual({ scene: '2_6', draw: 4 });
    const ids = Object.keys(h.haunts).filter((k) => h.haunts[k].pool === '2_6_rows');
    expect(ids).toHaveLength(8);
    for (const id of ids) expect(data.subtitles.captions[id]).toBeUndefined();
  });
});
