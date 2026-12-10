import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GOVERNOR_WINDOWS, QUALITY, TIERS, TIER_ORDER, TierGovernor, lowerTier, parseTierParam, pickTier, resolveTier, setQuality, tierBelow } from '../src/rendering/quality';
import { DynamicResolution } from '../src/rendering/dynamicResolution';
import { SHADOW_TAPS_DEFINE, createPS1Material, setShadowTaps, shadowParsChunk } from '../src/rendering/ps1Material';
import { DEFAULT_SETTINGS, SETTING_ENUMS } from '../src/core/Settings';
import { SETTING_ROWS } from '../src/menus/settingRows';
import ui from '../src/data/ui.json';

afterEach(() => setQuality('high'));

describe('graphics tiers: the table', () => {
  it('HIGH is the Phase 8 look; each tier down spends no more than the one above', () => {
    expect(TIERS.high).toMatchObject({ msaa: 4, fxaa: false, pixelRatio: 1.5, scaleMin: 0.5, scaleStart: 1, shadowSize: 1024, shadowPointSize: 512, shadowTaps: 5, shadowEvery: 1, chroma: true, detail: true, particles: 1, mirror: 1, mirrorEvery: 1 });
    for (let i = 1; i < TIER_ORDER.length; i++) {
      const lo = TIERS[TIER_ORDER[i - 1]];
      const hi = TIERS[TIER_ORDER[i]];
      for (const k of ['msaa', 'pixelRatio', 'scaleMin', 'scaleStart', 'shadowSize', 'shadowPointSize', 'shadowTaps', 'anisotropy', 'particles', 'mirror'] as const) expect(lo[k], k).toBeLessThanOrEqual(hi[k]);
      expect(lo.shadowEvery).toBeGreaterThanOrEqual(hi.shadowEvery);
      expect(lo.mirrorEvery).toBeGreaterThanOrEqual(hi.mirrorEvery);
    }
    // LOW: no MSAA but an edge filter in its place, no chroma taps, one shadow tap
    expect(TIERS.low).toMatchObject({ msaa: 0, fxaa: true, chroma: false, shadowTaps: 1 });
    // shadow maps stay powers of two or 3/4 of one; a render scale floor never under 0.4
    for (const t of TIER_ORDER) expect(TIERS[t].scaleMin).toBeGreaterThanOrEqual(0.4);
  });

  it('QUALITY is the live copy: setQuality writes every field and bumps the version', () => {
    setQuality('high');
    const v = QUALITY.version;
    setQuality('low');
    expect(QUALITY.tier).toBe('low');
    expect(QUALITY).toMatchObject(TIERS.low);
    expect(QUALITY.version).toBe(v + 1);
    setQuality('low');
    expect(QUALITY.version).toBe(v + 1);
  });

  it('tierBelow and lowerTier', () => {
    expect(tierBelow('high')).toBe('medium');
    expect(tierBelow('medium')).toBe('low');
    expect(tierBelow('low')).toBeNull();
    expect(lowerTier('high', 'low')).toBe('low');
    expect(lowerTier('medium', 'high')).toBe('medium');
  });
});

describe('AUTO: the tier from the GPU name', () => {
  const cases: Array<[string, string]> = [
    // the owner's laptop
    ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (Intel, Intel(R) Iris(R) Plus Graphics 640 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (Intel, Mesa Intel(R) UHD Graphics (CML GT2), OpenGL 4.6)', 'low'],
    ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (Intel, Intel(R) Arc(TM) A750 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (AMD, AMD Radeon(TM) 680M Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (AMD, AMD Radeon(TM) Vega 3 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (AMD, AMD Radeon(TM) R5 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'low'],
    ['ANGLE (AMD, AMD Radeon RX 6600 XT Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high'],
    ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high'],
    ['ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'high'],
    ['ANGLE (NVIDIA, NVIDIA GeForce MX150 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (NVIDIA, NVIDIA GeForce GT 1030 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (NVIDIA, NVIDIA GeForce 940MX Direct3D11 vs_5_0 ps_5_0, D3D11)', 'medium'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'high'],
    ['Apple A15 GPU', 'medium'],
    ['Adreno (TM) 640', 'low'],
    ['Mali-G78', 'low'],
    ['', 'medium'],
    ['Some Future GPU', 'medium'],
  ];
  for (const [gpu, tier] of cases) it(`${gpu || '(no name)'} -> ${tier}`, () => expect(pickTier(gpu)).toBe(tier));

  it('resolveTier: a pin wins, then the setting, then the guess capped by what AUTO learned', () => {
    const uhd = 'Intel(R) UHD Graphics 620';
    const rtx = 'NVIDIA GeForce RTX 3060';
    expect(resolveTier('auto', uhd, null)).toBe('low');
    expect(resolveTier('high', uhd, null)).toBe('high');
    expect(resolveTier('auto', rtx, null)).toBe('high');
    expect(resolveTier('auto', rtx, 'medium')).toBe('medium');
    // what it learned never raises the guess
    expect(resolveTier('auto', uhd, 'high')).toBe('low');
    expect(resolveTier('low', rtx, null, 'high')).toBe('high');
    expect(resolveTier('auto', rtx, 'low', 'medium')).toBe('medium');
  });

  it('?gfx= pins a tier; anything else is no pin', () => {
    expect(parseTierParam('?gfx=low')).toBe('low');
    expect(parseTierParam('?bench&gfx=MEDIUM&x=1')).toBe('medium');
    expect(parseTierParam('?gfx=high')).toBe('high');
    expect(parseTierParam('?gfx=auto')).toBeNull();
    expect(parseTierParam('?gfx=ultra')).toBeNull();
    expect(parseTierParam('?bench')).toBeNull();
    expect(parseTierParam('')).toBeNull();
  });
});

describe('AUTO: the step down while playing', () => {
  it('steps after GOVERNOR_WINDOWS slow windows in a row at the scale floor, once', () => {
    const g = new TierGovernor();
    for (let i = 0; i < GOVERNOR_WINDOWS - 1; i++) expect(g.window(true, true)).toBe(false);
    expect(g.window(true, true)).toBe(true);
    // the count starts over after a step
    expect(g.window(true, true)).toBe(false);
  });

  it('a window that is not slow, or with the scale off its floor, starts the count over', () => {
    const g = new TierGovernor(3);
    g.window(true, true);
    g.window(true, true);
    expect(g.window(false, true)).toBe(false);
    g.window(true, true);
    g.window(true, true);
    expect(g.window(true, false)).toBe(false);
    g.window(true, true);
    g.window(true, true);
    expect(g.window(true, true)).toBe(true);
    g.window(true, true);
    g.reset();
    g.window(true, true);
    expect(g.window(true, true)).toBe(false);
  });

  it('the dynamic render scale reports its windows and its floor; a tier reconfigures it', () => {
    const d = new DynamicResolution();
    expect(d.atFloor).toBe(false);
    expect(d.windows).toBe(0);
    // slow frames until it sits on the floor
    for (let i = 0; i < 4000 && !d.atFloor; i++) d.frame(60);
    expect(d.atFloor).toBe(true);
    expect(d.scale).toBeCloseTo(0.5, 5);
    expect(d.lastSlow).toBe(true);
    expect(d.windows).toBeGreaterThan(0);
    // LOW: a lower floor, a start under 1
    expect(d.configure(TIERS.low.scaleMin, TIERS.low.scaleStart)).toBe(true);
    expect(d.scale).toBeCloseTo(TIERS.low.scaleStart, 5);
    expect(d.atFloor).toBe(false);
    for (let i = 0; i < 6000 && !d.atFloor; i++) d.frame(60);
    expect(d.scale).toBeCloseTo(TIERS.low.scaleMin, 5);
    // the same scale again is no change
    expect(d.configure(TIERS.low.scaleMin, TIERS.low.scaleMin)).toBe(false);
  });
});

describe('shadow taps by tier', () => {
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;

  it("three's PCF chunk is found and wrapped: 5 taps untouched by default, 3 or 1 behind the define", () => {
    const out = shadowParsChunk();
    expect(out).not.toBe(src);
    expect(out.startsWith(`#ifndef ${SHADOW_TAPS_DEFINE}\n#define ${SHADOW_TAPS_DEFINE} 5\n#endif\n`)).toBe(true);
    // both filters (2D maps and cube maps) carry the three branches
    expect(out.match(new RegExp(`#if ${SHADOW_TAPS_DEFINE} == 1`, 'g'))!.length).toBe(2);
    expect(out.match(new RegExp(`#elif ${SHADOW_TAPS_DEFINE} == 3`, 'g'))!.length).toBe(2);
    // three's own five taps are still there, whole
    expect(out).toContain('vogelDiskSample( 4, 5, phi )');
    expect(out).toContain('for ( int i = 0; i < 5; i ++ )');
    expect(out).toContain('vogelDiskSample( 2, 3, phi )');
    expect(out).toContain('for ( int i = 0; i < 3; i ++ )');
    // removing our branches' text leaves nothing of three's missing
    for (const line of src.split('\n').map((l) => l.trim()).filter((l) => l.length > 12)) expect(out, line).toContain(line);
  });

  it('a chunk three changed is left as it was (a warning in production, a throw in dev)', () => {
    const moved = src.replace(/vogelDiskSample/g, 'poissonSample');
    let out = moved;
    try {
      out = shadowParsChunk(moved);
    } catch (e) {
      expect(String(e)).toMatch(/Three\.js changed/);
    }
    expect(out).toBe(moved);
  });

  it('setShadowTaps sets the define on a lit material and flags it once; 5 removes it', () => {
    const m = createPS1Material({ color: '#888888' });
    const v0 = m.version;
    expect(setShadowTaps(m, 5)).toBe(false);
    expect(setShadowTaps(m, 1)).toBe(true);
    expect((m as unknown as { defines: Record<string, unknown> }).defines[SHADOW_TAPS_DEFINE]).toBe(1);
    expect(m.version).toBe(v0 + 1);
    expect(setShadowTaps(m, 1)).toBe(false);
    expect(setShadowTaps(m, 3)).toBe(true);
    expect(setShadowTaps(m, 5)).toBe(true);
    expect((m as unknown as { defines: Record<string, unknown> }).defines[SHADOW_TAPS_DEFINE]).toBeUndefined();
    // a material without the patch is never touched
    const raw = new THREE.MeshLambertMaterial();
    expect(setShadowTaps(raw, 1)).toBe(false);
    m.dispose();
    raw.dispose();
  });
});

describe('the GRAPHICS setting', () => {
  it('is AUTO by default, sanitised to its four values, with a row and copy', () => {
    expect(DEFAULT_SETTINGS.graphics).toBe('auto');
    expect(SETTING_ENUMS.graphics).toEqual(['auto', 'low', 'medium', 'high']);
    expect(SETTING_ROWS.some((r) => r.key === 'graphics')).toBe(true);
    const s = (ui as unknown as { settings: { rows: Record<string, string>; values: Record<string, Record<string, string>> } }).settings;
    expect(s.rows.graphics).toBe('GRAPHICS');
    expect(s.values.graphics).toEqual({ auto: 'AUTO', low: 'LOW', medium: 'MEDIUM', high: 'HIGH' });
  });
});
