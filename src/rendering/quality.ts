/**
 * Graphics quality tiers (Phase 8, after the owner's first real-GPU bench: an Intel UHD 620 ran
 * 15-43 fps at the render scale's floor with 16-51 draw calls: bound by per-pixel cost, not by
 * triangles or calls). One table, `TIERS`, says what each tier spends per pixel; the renderer,
 * the lit material, the lights and the few scene effects that scale read the live copy `QUALITY`.
 *
 * The setting (SETTINGS > GRAPHICS, `settings.graphics`): `auto` picks from the GPU's name
 * (`pickTier`: Intel HD / UHD and older Iris -> low; Iris Xe, Arc and Radeon integrated graphics ->
 * medium; discrete cards and Apple silicon -> high; unknown -> medium) and steps down a tier while
 * playing if frames stay slow with the render scale already at its floor (`TierGovernor`); the
 * step it learned is kept for that GPU (`loadLearnedTier` / `saveLearnedTier`) until the player
 * picks AUTO again. `low` / `medium` / `high` pin it. `?gfx=low|medium|high` pins it for one page
 * load (profiling, `?bench`, the smoke test).
 *
 * What a tier changes (docs/UNREAL_HANDOFF.md "Graphics tiers" maps each to an Unreal
 * scalability group):
 *  - `msaa`: samples of the HDR scene target; `fxaa`: a cheap edge filter in the post pass instead;
 *  - `pixelRatio`: the most of the display's pixel ratio the drawing buffer uses;
 *  - `scaleMin` / `scaleStart`: the dynamic render scale's floor and where it starts;
 *  - `shadowSize` / `shadowPointSize`: a spot or sun map's side, a point light's cube face;
 *    `shadowTaps`: hardware-PCF taps per shadowed light; `shadowEvery`: maps redrawn every n frames;
 *  - `chroma`: the post pass's three extra taps for the composite-video colour softness;
 *  - `detail`: the lit material's detail grain on magnified textures;
 *  - `anisotropy`: world textures' anisotropic filtering;
 *  - `particles`: the share of rain streaks and dust motes drawn;
 *  - `mirror`: the scale of a scene's extra-pass target (1.3's door mirror, 1.7's peephole lens);
 *    `mirrorEvery`: a planar mirror redrawn every n frames.
 * Never changed by a tier: materials, the light set, what casts, the grade, the HUD.
 *
 * Pure but for `QUALITY` (the live copy) and the two localStorage helpers; tests/quality.test.ts.
 */
export type GraphicsTier = 'low' | 'medium' | 'high';
export type GraphicsSetting = 'auto' | GraphicsTier;

export interface TierSettings {
  msaa: 0 | 2 | 4;
  fxaa: boolean;
  pixelRatio: number;
  scaleMin: number;
  scaleStart: number;
  shadowSize: number;
  shadowPointSize: number;
  shadowTaps: 1 | 3 | 5;
  shadowEvery: 1 | 2;
  chroma: boolean;
  detail: boolean;
  anisotropy: number;
  particles: number;
  mirror: number;
  mirrorEvery: 1 | 2;
}

export const TIERS: Readonly<Record<GraphicsTier, Readonly<TierSettings>>> = {
  low: { msaa: 0, fxaa: true, pixelRatio: 1, scaleMin: 0.4, scaleStart: 0.71, shadowSize: 512, shadowPointSize: 256, shadowTaps: 1, shadowEvery: 2, chroma: false, detail: false, anisotropy: 2, particles: 0.6, mirror: 0.5, mirrorEvery: 2 },
  medium: { msaa: 2, fxaa: false, pixelRatio: 1.25, scaleMin: 0.5, scaleStart: 1, shadowSize: 768, shadowPointSize: 384, shadowTaps: 3, shadowEvery: 1, chroma: true, detail: true, anisotropy: 4, particles: 1, mirror: 0.75, mirrorEvery: 1 },
  high: { msaa: 4, fxaa: false, pixelRatio: 1.5, scaleMin: 0.5, scaleStart: 1, shadowSize: 1024, shadowPointSize: 512, shadowTaps: 5, shadowEvery: 1, chroma: true, detail: true, anisotropy: 8, particles: 1, mirror: 1, mirrorEvery: 1 },
};

export const TIER_ORDER: readonly GraphicsTier[] = ['low', 'medium', 'high'];

/**
 * The tier in effect: every field of its row, its name, and `version` (bumped on each change, so a
 * scene effect that sized something from it can tell). Written only by `setQuality` (the renderer).
 */
export const QUALITY: TierSettings & { tier: GraphicsTier; version: number } = { ...TIERS.high, tier: 'high', version: 0 };

export function setQuality(tier: GraphicsTier): void {
  if (QUALITY.tier === tier && QUALITY.version > 0) return;
  Object.assign(QUALITY, TIERS[tier]);
  QUALITY.tier = tier;
  QUALITY.version++;
}

/** The next tier down (null at the bottom). */
export function tierBelow(tier: GraphicsTier): GraphicsTier | null {
  const i = TIER_ORDER.indexOf(tier);
  return i > 0 ? TIER_ORDER[i - 1] : null;
}

/** The lower of two tiers. */
export function lowerTier(a: GraphicsTier, b: GraphicsTier): GraphicsTier {
  return TIER_ORDER.indexOf(a) <= TIER_ORDER.indexOf(b) ? a : b;
}

/**
 * AUTO's first guess from the GPU's name (WEBGL_debug_renderer_info's unmasked renderer, e.g.
 * "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)"). Conservative:
 * a wrong guess upward costs frames until the governor steps down, a wrong guess downward only
 * some polish the player can turn back up. Pure.
 */
export function pickTier(gpu: string): GraphicsTier {
  const n = gpu.toLowerCase();
  if (!n.trim()) return 'medium';
  // phones and tablets
  if (/adreno|mali|powervr|videocore|tegra/.test(n)) return 'low';
  if (/apple/.test(n)) return /apple a\d/.test(n) ? 'medium' : 'high';
  if (/nvidia|geforce|quadro|rtx|gtx/.test(n)) {
    // low-end laptop parts: MX150..MX570, GT 7xx..10xx, the 8xxM / 9xxM families
    if (/\bmx\s?\d{3}|\bgt\s?\d{3,4}|\b[89]\d0mx?\b|nvs/.test(n)) return 'medium';
    return 'high';
  }
  if (/radeon|amd|\bati\b/.test(n)) {
    if (/\brx\b|radeon pro|firepro|\bw\d{4}/.test(n)) return 'high';
    // old integrated parts: Vega 3, R2..R7, HD 6000-8000
    if (/vega\s?3\b|\br[2-7]\b|\bhd\s?\d{4}/.test(n)) return 'low';
    // Radeon(TM) Graphics, Vega 6-11, 660M / 680M / 760M / 780M / 890M
    return 'medium';
  }
  if (/intel/.test(n)) {
    // discrete Arc (A380, A750, B580 ...)
    if (/arc.*\b[ab]\d{3}/.test(n)) return 'high';
    if (/arc|iris\(r\)\s*xe|iris\s*xe/.test(n)) return 'medium';
    // HD, UHD (620, 630, 7xx and the Xe-LP "UHD Graphics"), Iris 5xx / 6xx, Iris Plus, Iris Pro
    return 'low';
  }
  return 'medium';
}

/** `?gfx=low|medium|high`: a tier pinned for this page load (null when absent or unknown). Pure. */
export function parseTierParam(search: string): GraphicsTier | null {
  const m = /[?&]gfx=([a-z]+)/i.exec(search);
  if (!m) return null;
  const v = m[1].toLowerCase();
  return v === 'low' || v === 'medium' || v === 'high' ? v : null;
}

/**
 * The tier to run: a pinned one (`?gfx=`), else the setting, else (AUTO) the GPU's guess, never
 * above what AUTO learned on this GPU. Pure.
 */
export function resolveTier(setting: GraphicsSetting, gpu: string, learned: GraphicsTier | null, pinned: GraphicsTier | null = null): GraphicsTier {
  if (pinned) return pinned;
  if (setting !== 'auto') return setting;
  const guess = pickTier(gpu);
  return learned ? lowerTier(guess, learned) : guess;
}

/**
 * AUTO's step down while playing. The renderer feeds it once per dynamic-resolution window (about
 * a second of drawn frames): `slow` when the window's mean frame was over budget, `atFloor` when
 * the render scale has no further to go. `windows` slow windows in a row at the floor return true
 * once: step a tier down. Any window that is not slow, or not at the floor, starts the count
 * over. Pure; allocation-free.
 */
export const GOVERNOR_WINDOWS = 3;
export class TierGovernor {
  private run = 0;
  constructor(private readonly windows = GOVERNOR_WINDOWS) {}

  window(slow: boolean, atFloor: boolean): boolean {
    if (!slow || !atFloor) {
      this.run = 0;
      return false;
    }
    if (++this.run < this.windows) return false;
    this.run = 0;
    return true;
  }

  reset(): void {
    this.run = 0;
  }
}

const LEARNED_KEY = 'distortedLight.autoGraphics.v1';

/** The tier AUTO stepped down to on this GPU in an earlier session (null: none, another GPU, no storage). */
export function loadLearnedTier(gpu: string): GraphicsTier | null {
  try {
    const raw = localStorage.getItem(LEARNED_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { gpu?: unknown; tier?: unknown };
    if (v.gpu !== gpu) return null;
    return v.tier === 'low' || v.tier === 'medium' || v.tier === 'high' ? v.tier : null;
  } catch {
    return null;
  }
}

/** Keep (or with null, forget) what AUTO learned on this GPU. */
export function saveLearnedTier(gpu: string, tier: GraphicsTier | null): void {
  try {
    if (tier) localStorage.setItem(LEARNED_KEY, JSON.stringify({ gpu, tier }));
    else localStorage.removeItem(LEARNED_KEY);
  } catch {
    /* no storage: AUTO starts from its guess each time */
  }
}
