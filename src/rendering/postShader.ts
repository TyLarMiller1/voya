import * as THREE from 'three';

/**
 * Two fullscreen passes develop the frame (Phase 8: the late-PS2 / early-PS3 look; the 320x240
 * "VRAM" stage, the 15-bit colour and the ordered dither are gone):
 *
 *  1. develop   (`developFragment`, its own pass at the scene target's size, so its cost follows
 *               the render scale) exposure, ACES filmic tone mapping of the linear HDR scene,
 *               sRGB, the player's brightness, the split-tone grade (cold shadows), desaturate,
 *               into an RGBA8 picture (a half-LSB dither against banding; luma in alpha for the
 *               edge filter). Until the owner's UHD 620 bench this ran per tap in the display
 *               pass, four times a display pixel: the largest single cost of the frame on an
 *               integrated GPU, and one the render scale could not lower.
 *     The rest is `postFragment`, at the display's resolution, reading the developed picture:
 *  1b. edge filter (`DL_FXAA`, the low tier, which has no MSAA): FXAA on the developed luma.
 *  2. suit      Leah's own suit screen (SuitOverlay, `uSuit*`): the top edge of the 2017 flat
 *               panel strapped to her chest, at the bottom of her view (suitBand), laid out on a
 *               320x240 design grid whatever the display's size. Off (uSuit 0): one branch.
 *  3. tape      only when a scene asks (uTapeDamage, a damage beat): wobble, per-line jitter,
 *               head-switching rows, a tracking band, dropouts. At rest the picture is still.
 *               A touch of horizontal chroma softness (uChromaBleed, composite video; three
 *               taps more, `DL_CHROMA`: not on the low tier) and a light film grain that crawls at 24 Hz and breaks up banding in dark fog.
 *  4. static    suit static (uStatic: analogue snow with tearing and a sync roll), scanlines
 *               (uScanlines, 0 at rest: a scene's CRT beat), a faint vignette, exertion
 *               darkening, the fade and the tape-black floor under it.
 *
 * Analogue effects (tape rows, snow, scanlines) are laid out on a virtual grid (uRes, 640x480
 * rows and columns whatever the display), so a beat reads the same on every screen.
 * Everything except brightness, desaturate, static and fade scales with uStrength (the
 * player's FILM EFFECT setting): 0 = a clean picture, 1 = full effect.
 *
 * uProbe 1 draws stages 1-2 only (no edge filter, grain, tape, static, vignette or fade): the renderer's
 * 320x240 RGBA8 probe of the developed picture (PS1Renderer.probeTarget: warm-up sync, tests).
 *
 * Unreal: the post-process material (tone mapper = ACES there already; the grade, the suit
 * band, the static and the tape beats as blendables).
 */
/** The analogue effects' virtual grid (tape rows, snow, scanline pairs). */
export const VIRTUAL_W = 640;
export const VIRTUAL_H = 480;
/** Leah's suit band is laid out in these design pixels (the old picture's size). */
export const SUIT_GRID_W = 320;
export const SUIT_GRID_H = 240;
/** Exposure ahead of ACES: the lift that makes every scene readable (gloomy, not pitch black). */
export const EXPOSURE = 1.7;
/** Post defaults at rest (resetPost puts them back). */
export const VIGNETTE_REST = 0.55;
export const CHROMA_REST = 0.12;
/** Film grain, peak-to-peak luma at full strength in the mids. */
export const GRAIN = 0.03;
/**
 * Tape black: the level a fade to black lands on (about RGB 9-10), with a crawling grain; the
 * HUD's cards and their opaque blacks use the same level (hud.css --tape-black).
 */
export const TAPE_BLACK = 0.037;

export function createPostUniforms() {
  return {
    /** Linear HDR scene at the internal resolution (the display's, times the render scale): the develop pass's input. */
    tScene: { value: null as THREE.Texture | null },
    /** The developed picture (display colour, luma in alpha) at the internal resolution: the display pass's input. */
    tDev: { value: null as THREE.Texture | null },
    /** One texel of the developed picture (1 / its size): the edge filter's step. */
    uDevTexel: { value: new THREE.Vector2(1 / 640, 1 / 480) },
    /** The virtual grid the analogue effects are laid out on (tape rows, snow, scanlines). */
    uRes: { value: new THREE.Vector2(VIRTUAL_W, VIRTUAL_H) },
    /** The picture's width / height (Renderer.resize): the suit's panel keeps its size, centred, in a wider one. */
    uAspect: { value: 4 / 3 },
    /** Each bar's height now, a share of the picture's (Renderer.setBars; 0: none). */
    uBars: { value: 0 },
    /** 1 while a figure is let out over the bars, and its coverage (alpha). */
    uPop: { value: 0 },
    tPop: { value: null as THREE.Texture | null },
    /** Exposure ahead of the tone mapper (EXPOSURE; the renderer's `exposure`). */
    uExposure: { value: EXPOSURE },
    /** Display pixels per film-grain cell (the renderer sets it on resize: 1 up to ~1200 rows). */
    uGrainPx: { value: 1 },
    /** 1: the probe draw (develop + suit band only). */
    uProbe: { value: 0 },
    /** Exertion darkening 0..1 (PlayerController, through the renderer's `exertion`). */
    uExertion: { value: 0 },
    uTime: { value: 0 },
    uStrength: { value: 1 },
    uBrightness: { value: 1 },
    uStatic: { value: 0 },
    uDesaturate: { value: 0 },
    uFade: { value: 0 },
    uFadeColor: { value: new THREE.Color(0, 0, 0) },
    /** Scanline strength: 0 at rest (a sharp picture); a scene's CRT beat raises it. */
    uScanlines: { value: 0 },
    /** Extra VHS tape damage on top of uStrength: 0 = none, 1 = a badly chewed tape. */
    uTapeDamage: { value: 0 },
    /** Edge/corner darkening, 0..1 (scaled by uStrength): faint at rest. */
    uVignette: { value: VIGNETTE_REST },
    /** Horizontal chroma softness, 0..1 (scaled by uStrength): a trace at rest. */
    uChromaBleed: { value: CHROMA_REST },
    /** Split-tone grade: shadows lean toward this colour (bruise blue-green). Not tied to uStrength. */
    uShadowTint: { value: new THREE.Color(0.006, 0.028, 0.068) },
    /** 0..1 amount of the split-tone grade. */
    uGrade: { value: 1 },
    /** 1 with REDUCE FLASHING (a player setting, Game writes it): no one-frame tape dropouts. */
    uCalm: { value: 0 },
    // ---- Leah's suit screen (SuitOverlay writes these through PS1Renderer.setSuit) ----
    /** How far the chest screen is in view, 0 (off: nothing drawn) .. 1. */
    uSuit: { value: 0 },
    /** The tube's power: 0 dead black glass .. 1 a full picture (the power-on line opens to it). */
    uSuitPower: { value: 0 },
    /** Brightness of its static (strength x drop x cut-out), 0..1.5. */
    uSuitLevel: { value: 0 },
    /** Nearness of an eater (or a forced shift), 0..1: faster roll, tearing, static creeping up the edges. */
    uSuitThreat: { value: 0 },
    /** Camera pitch: -1 looking up .. 0 level .. +1 looking down (the box rises into view). */
    uSuitLook: { value: 0 },
    /** A flicker's jolt, 0..1 (brightness, vertical hold slip). */
    uSuitFlick: { value: 0 },
    /** The suit's own clock (s, game time: frozen while paused). */
    uSuitTime: { value: 0 },
  };
}

export const postVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Stage 1, its own pass at the scene target's size: the linear HDR scene to display colour.
 * Alpha carries the developed luma (the edge filter reads it). A half-LSB dither keeps the
 * RGBA8 picture from banding in dark fog; the display pass's grain crawls over it.
 */
export const developFragment = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform float uBrightness;
uniform float uExposure;
uniform float uDesaturate;
uniform vec3 uShadowTint;
uniform float uGrade;
varying vec2 vUv;

const vec3 LUMA = vec3(0.299, 0.587, 0.114);

float dhash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// ACES filmic (Stephen Hill's fit of the RRT + ODT, as three.js's ACESFilmicToneMapping, with its
// 1 / 0.6 pre-scale): highlights roll off instead of clipping, saturated lights go pale as they blow.
vec3 aces(vec3 c) {
  const mat3 IN = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 OUT = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = IN * (c / 0.6);
  vec3 a = c * (c + 0.0245786) - 0.000090537;
  vec3 b = c * (0.983729 * c + 0.4329510) + 0.238081;
  return clamp(OUT * (a / b), 0.0, 1.0);
}

// Stage 1: the linear HDR scene to display colour.
vec3 develop(vec3 hdr) {
  vec3 c = aces(max(hdr, 0.0) * uExposure);
  c = pow(c, vec3(1.0 / 2.2));                     // linear -> display
  c = pow(c, vec3(1.0 / uBrightness));
  // grade: cold shadows under warm light, mids a little drained
  float l = dot(c, LUMA);
  c = mix(c, vec3(l), 0.1 * uGrade);
  c += uShadowTint * uGrade * (1.0 - smoothstep(0.0, 0.3, l)) * smoothstep(0.0, 0.03, l);
  return mix(c, vec3(dot(c, LUMA)), uDesaturate);
}

void main() {
  vec3 c = develop(texture2D(tScene, vUv).rgb);
  float d = (dhash(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(c + d, 0.0, 1.0), dot(c, LUMA));
}
`;

export const postFragment = /* glsl */ `
precision highp float;
uniform sampler2D tDev;
uniform vec2 uDevTexel;
uniform vec2 uRes;
uniform float uAspect;
uniform float uBars;
uniform float uPop;
uniform sampler2D tPop;
uniform float uTime;
uniform float uStrength;
uniform float uGrainPx;
uniform float uProbe;
uniform float uExertion;
uniform float uStatic;
uniform float uFade;
uniform vec3 uFadeColor;
uniform float uScanlines;
uniform float uTapeDamage;
uniform float uVignette;
uniform float uChromaBleed;
uniform float uCalm;
uniform float uSuit;
uniform float uSuitPower;
uniform float uSuitLevel;
uniform float uSuitThreat;
uniform float uSuitLook;
uniform float uSuitFlick;
uniform float uSuitTime;
varying vec2 vUv;

const vec2 SUIT_GRID = vec2(${SUIT_GRID_W}.0, ${SUIT_GRID_H}.0);
const vec3 LUMA = vec3(0.299, 0.587, 0.114);
// a tape dropout's peak lift in luma
const float dropAmt = 0.36;

// Hoskins' hash without sine: no visible lattice on integer inputs, stable on every GPU.
// Keep inputs small (time terms are wrapped) so precision holds after hours of play.
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float shash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Leah's suit screen (Phase 8, the 2017 Halcyon panel): the top of the slim flat panel strapped
// to her chest, at the bottom of her view. In design pixels (cell: x 0..320, y 0 = bottom,
// continuous: its edges are sharp at the display's resolution; its static is cells of the
// grid). A straight-edged slab with tight corners: the satin top edge of its casing (a couple
// of pixels: the panel is thin), a hairline gloss bezel, then flat glass showing 15 Hz static in
// chunky cells, a dark sync bar rolling up it and a straight glare line across it (no tube
// curvature: evenly lit corner to corner); it spills a cold flicker of light up onto the
// bottom of the world. Looking down raises it into view and widens it (closer to the eye);
// looking up drops it out. An eater near (uSuitThreat) rolls it faster, tears its lines and
// lets static creep up the edges of her view. Power: the backlight comes up behind the
// picture (no tube opening from a line). Display-referred colour (stage 1).
// uv -> design pixels: 240 rows, x 0..320 over the middle 4:3 (beyond it at the sides of a wider picture)
vec2 suitCell(vec2 uv) {
  return vec2((uv.x - 0.5) * SUIT_GRID.y * uAspect + 0.5 * SUIT_GRID.x, uv.y * SUIT_GRID.y);
}

vec3 suitBand(vec3 c, vec2 cell) {
  float H = SUIT_GRID.y;
  float u = cell.x / SUIT_GRID.x * 2.0 - 1.0;
  float look = clamp(uSuitLook, -1.0, 1.0);
  float down = max(look, 0.0);
  float hw = 0.80 + 0.17 * down;                       // half-width of the panel, in u
  float au = abs(u);
  float slip = uSuitFlick * (shash(vec2(floor(uSuitTime * 30.0), 5.0)) - 0.3) * 3.0;   // the picture jumps a line or two
  // at level pitch the glass shows ~20 px under the bezel: enough for the sync bar and the glare to read
  float top0 = (H * (0.094 + 0.24 * down - 0.12 * max(-look, 0.0)) + slip) * uSuit;
  float rc = 0.035;                                    // corner radius, in u: a machined corner
  float k = max(0.0, (au - (hw - rc)) / rc);
  float drop = H * 0.014 * (1.0 - sqrt(max(0.0, 1.0 - k * k)));
  float top = top0 - drop;                             // a straight top edge: flat glass
  float inBox = step(au, hw) * step(cell.y, top);
  float lev = uSuitLevel * uSuitPower;
  // light from the glass up onto the world just above the panel (cold, flickering with the static)
  // the spill breathes with the 15 Hz picture; REDUCE FLASHING (uCalm) keeps it nearly steady
  float spillN = mix(0.75 + 0.5 * shash(vec2(floor(uSuitTime * 15.0), 3.0)), 1.0, 0.75 * uCalm);
  float above = max(cell.y - top, 0.0);
  float spill = (1.0 - inBox) * step(au, hw + 0.08) * exp(-above / (10.0 + 10.0 * down)) * (1.0 - 0.6 * au * au);
  c += vec3(0.55, 0.66, 0.78) * spill * lev * spillN * 0.09 * (1.0 + 0.6 * uSuitThreat);
  // static creeping up the edges of her view as an eater nears (never at rest)
  float th = uSuitThreat * uSuit;
  if (th > 0.01) {
    float edge = smoothstep(0.86, 1.0, au * SUIT_GRID.x / (SUIT_GRID.y * uAspect)) * (1.0 - smoothstep(0.0, H * (0.12 + 0.55 * th), above + (1.0 - inBox) * 0.0));
    float en = shash(vec2(floor(cell.x) + floor(uSuitTime * 15.0) * 17.0, floor(cell.y * 2.0) + floor(uSuitTime * 15.0) * 29.0));
    c = mix(c, vec3(en * en) * vec3(0.85, 0.9, 0.95), edge * th * 0.45 * (1.0 - inBox) * lev);
  }
  if (inBox < 0.5) return c;
  // the casing: the slab's top edge (satin plastic, seen from just above: thicker as she looks
  // down on it), then a hairline of gloss-black bezel; both lit a little by the glass
  float edgeTop = 2.2 + 1.6 * down;                    // the slab's top face, px
  float bz = edgeTop + 1.4 + 0.5 * down;               // ... plus the bezel
  float bzu = bz * 2.0 / SUIT_GRID.x;
  float dTop = top - cell.y;
  float dSide = (hw - au) * SUIT_GRID.x * 0.5;
  float edgeDist = min(dTop, dSide + edgeTop);         // the side bezels are the hairline only
  if (edgeDist < bz) {
    vec3 casing = vec3(0.085, 0.086, 0.088) * (0.92 + 0.16 * shash(floor(cell * vec2(0.25, 1.0))));   // satin, brushed along its length
    casing += vec3(0.11, 0.115, 0.12) * step(dTop, 0.9);                    // the back edge catches the light
    if (edgeDist >= edgeTop) casing = vec3(0.016, 0.017, 0.019) + vec3(0.05, 0.055, 0.06) * step(edgeDist, edgeTop + 0.6);   // gloss bezel, its lip
    casing += vec3(0.30, 0.36, 0.42) * lev * 0.10 * smoothstep(0.0, bz, edgeDist) * spillN;
    return casing;
  }
  // the glass: glass-local y 0 at the frame bottom .. 1 at the bezel
  float gy = clamp(cell.y / max(top - bz, 1.0), 0.0, 1.0);
  float gx = u / max(hw - bzu, 0.05);
  float tf = floor(uSuitTime * 15.0);                  // 15 Hz, like every screen in the game
  // tearing: rows slide sideways as something nears
  float srow = floor(cell.y * 2.0);                  // two static rows to a design pixel
  float tear = uSuitThreat * (shash(vec2(srow, tf)) - 0.5) * 10.0;
  float sx = floor(cell.x + tear);                     // cells streaked along the line
  float n = shash(vec2(sx + tf * 13.0, srow + tf * 7.0));
  float v = n * n;
  v = mix(v, 0.3, 0.35 * uCalm);
  // a dark sync bar rolls up the glass (faster with a threat), faint hum bars
  float roll = fract(cell.y / 38.0 - uSuitTime * (0.45 + 1.6 * uSuitThreat));
  v *= 1.0 - 0.6 * smoothstep(0.16, 0.0, abs(roll - 0.5));
  v *= 0.9 + 0.1 * sin(cell.y * 0.21 + uSuitTime * 2.3);
  // power: the backlight comes up behind the picture (a grey bloom first, the picture after it)
  float open = smoothstep(0.25, 0.9, uSuitPower);
  float back = smoothstep(0.02, 0.5, uSuitPower) * (1.0 - 0.75 * open);
  // flat glass: even to its corners (a trace of backlight fall-off), one straight glare line
  float vig = 1.0 - 0.10 * pow(abs(gx), 6.0) - 0.08 * (1.0 - gy);
  float sheen = smoothstep(0.012, 0.0, abs(gx * 0.5 + gy * 0.22 - 0.31)) * 0.05;
  vec3 glass = vec3(0.012, 0.014, 0.017);
  vec3 snow = vec3(v) * vec3(0.86, 0.93, 1.0) * 0.94 * uSuitLevel * (1.0 + 0.9 * uSuitFlick) * open;
  return glass + snow * vig + vec3(0.20, 0.24, 0.29) * back * uSuitLevel + vec3(sheen);
}

// The developed picture (stage 1's pass). Explicit lod: taps inside branches need no derivatives.
vec3 dev(vec2 uv) {
  return textureLod(tDev, uv, 0.0).rgb;
}

#ifdef DL_FXAA
// FXAA (Lottes' console variant) on the developed luma in alpha: the low tier's edge filter, in
// place of MSAA. Four luma taps on a flat pixel; four colour taps more along an edge.
vec3 devAA(vec2 uv) {
  vec4 m = textureLod(tDev, uv, 0.0);
  float lNW = textureLod(tDev, uv + vec2(-1.0, -1.0) * uDevTexel, 0.0).a;
  float lNE = textureLod(tDev, uv + vec2(1.0, -1.0) * uDevTexel, 0.0).a;
  float lSW = textureLod(tDev, uv + vec2(-1.0, 1.0) * uDevTexel, 0.0).a;
  float lSE = textureLod(tDev, uv + vec2(1.0, 1.0) * uDevTexel, 0.0).a;
  float lMin = min(m.a, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(m.a, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.03, lMax * 0.125)) return m.rgb;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), vec2(-8.0), vec2(8.0)) * uDevTexel;
  vec3 a = 0.5 * (textureLod(tDev, uv + dir * (1.0 / 3.0 - 0.5), 0.0).rgb + textureLod(tDev, uv + dir * (2.0 / 3.0 - 0.5), 0.0).rgb);
  vec3 b = a * 0.5 + 0.25 * (textureLod(tDev, uv - dir * 0.5, 0.0).rgb + textureLod(tDev, uv + dir * 0.5, 0.0).rgb);
  float lB = dot(b, LUMA);
  return (lB < lMin || lB > lMax) ? a : b;
}
#else
#define devAA dev
#endif

vec3 rgb2yiq(vec3 c) {
  return vec3(dot(c, LUMA), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312)));
}
vec3 yiq2rgb(vec3 c) {
  return vec3(c.x + 0.956 * c.y + 0.621 * c.z, c.x - 0.272 * c.y - 0.647 * c.z, c.x - 1.106 * c.y + 1.703 * c.z);
}

void main() {
  vec2 uv = vUv;
  if (uProbe > 0.5) {
    vec3 p = dev(uv);
    if (uSuit > 0.0) p = suitBand(p, suitCell(uv));
    gl_FragColor = vec4(clamp(p, 0.0, 1.0), 1.0);
    return;
  }
  float S = uStrength;
  // tape transport: nothing at rest; a damage beat (uTapeDamage) wobbles, tears and bands
  float dmg = S * uTapeDamage * (1.0 + 2.0 * uTapeDamage);
  float row = floor(uv.y * uRes.y);           // virtual row 0 = bottom of the screen
  float rowT = row / uRes.y;
  float tf = mod(floor(uTime * 24.0), 509.0);  // tape noise steps at ~24 Hz
  float lineRnd = hash(vec2(row, tf));

  // ---------------- tape (in virtual pixels) ----------------
  float shift = (sin(uTime * 1.3 + rowT * 5.0) * 0.44 + sin(uTime * 0.37 + rowT * 17.0) * 0.28) * dmg;
  shift += (lineRnd - 0.5) * 0.24 * dmg * (1.0 + 4.0 * uTapeDamage);

  // tracking band: only while the tape is damaged; it tears while it drifts up the screen
  float bandPos = fract(uTime * 0.045 + 0.3);
  float bd = abs(rowT - bandPos);
  bd = min(bd, 1.0 - bd);
  float bandOn = clamp(uTapeDamage * 1.5, 0.0, 1.0);
  float band = smoothstep(0.045, 0.0, bd) * dmg * bandOn * (1.0 - 0.5 * uCalm);
  shift += band * (lineRnd - 0.3) * 6.0;

  // head-switching noise: the bottom few rows skew right and shimmer (damaged tape only)
  float head = smoothstep(8.0, 0.0, row) * min(dmg, 1.0);
  shift += head * (6.0 + lineRnd * 8.0);

  // rare dropout under damage: a pale streak along one line for one frame. REDUCE FLASHING: off.
  float dropRow = hash(vec2(tf, 7.0));
  float dropOn = step(0.985 - 0.04 * uTapeDamage, hash(vec2(tf, 3.0))) * (1.0 - uCalm) * step(0.001, uTapeDamage);
  float dRow = (rowT - dropRow) * uRes.y;
  float rowW = step(-0.5, dRow) * step(dRow, 1.5) + 0.3 * step(-2.5, dRow) * step(dRow, -0.5);
  float dropX = hash(vec2(tf, 11.0));
  float dropHalf = 0.04 + 0.08 * hash(vec2(tf, 13.0));
  float dropTaper = 1.0 - smoothstep(0.25, 1.0, abs(uv.x - dropX) / dropHalf);
  float dropout = dropOn * rowW * dropTaper * S;

  // suit static tears the picture as it rises
  float stc = clamp(uStatic, 0.0, 1.0);
  shift += stc * stc * (hash(vec2(floor(row * 0.125), mod(floor(uTime * 30.0), 499.0))) - 0.5) * 36.0;

  vec2 suv = vec2(uv.x + shift / uRes.x, uv.y);
  vec2 vpx = vec2(1.0 / uRes.x, 0.0);

  // luma from the pixel itself; chroma from a short trail to the left (bleeds rightwards)
  vec3 c0 = devAA(suv);
  if (uSuit > 0.0) c0 = suitBand(c0, suitCell(suv));
  vec3 y0 = rgb2yiq(c0);
  vec3 yiq = y0;
#ifdef DL_CHROMA
  float bleed = uChromaBleed * S;
  if (bleed > 0.001) {
    vec3 c1 = dev(suv - vpx * (1.0 + bleed));
    vec3 c2 = dev(suv - vpx * (2.0 + 2.0 * bleed));
    vec3 c3 = dev(suv + vpx);
    vec3 chroma = rgb2yiq(c0 * 0.3 + c1 * 0.3 + c2 * 0.25 + c3 * 0.15);
    yiq.yz = mix(y0.yz, chroma.yz, min(bleed, 1.0));
    // a worn tape's colour: weaker, blotchy along the line (grows with the bleed and the band)
    yiq.yz *= 1.0 - 0.1 * min(bleed, 1.0);
    vec2 cn = vec2(hash(vec2(floor(suv.x * uRes.x * 0.0625) + tf, row)), hash(vec2(floor(suv.x * uRes.x * 0.0625) - tf, row + 91.0))) - 0.5;
    yiq.yz += cn * 0.01 * S * (max(bleed - ${CHROMA_REST.toFixed(3)}, 0.0) + band) * (0.3 + smoothstep(0.0, 0.3, y0.x));
  }
#endif

  // film grain: fine, at the display's own pixels, crawling at 24 Hz; lighter in the blacks.
  // It also dithers the 8-bit output, so fog and dark gradients never band.
  vec2 gp = floor(gl_FragCoord.xy / uGrainPx);
  float grain = hash(gp + vec2(tf * 7.0, tf * 13.0)) + hash(gp.yx + vec2(tf * 3.0, tf * 17.0)) - 1.0;
  float gAmt = ${GRAIN.toFixed(3)} * 0.5 * (0.35 + 0.65 * smoothstep(0.02, 0.4, y0.x));
  yiq.x += grain * (gAmt + band * 0.12 + head * 0.15) * S;
  yiq.x += band * 0.04 * (lineRnd + 0.3);
  yiq.x += dropout * dropAmt;

  vec3 c = yiq2rgb(yiq);

  // ---------------- suit static: analogue TV snow ----------------
  if (stc > 0.0) {
    // snow is fine horizontally, smeared along the line
    float sx = floor(uv.x * uRes.x);
    float sf = mod(floor(uTime * 60.0), 997.0);
    float s1 = hash(vec2(sx + sf * 3.0, row + sf * 7.0));
    float s2 = hash(vec2(sx - 1.0 + sf * 3.0, row + sf * 7.0));
    float snow = pow(mix(s1, s2, 0.45), 1.7) * 1.6;
    // line-to-line gain, a dark sync bar rolling slowly down, faint hum bars
    snow *= 0.7 + 0.5 * hash(vec2(row, sf + 17.0));
    float roll = fract(rowT + uTime * 0.6);
    snow *= 1.0 - 0.55 * smoothstep(0.08, 0.0, abs(roll - 0.5));
    snow *= 0.9 + 0.1 * sin(rowT * 6.2832 * 2.0 + uTime * 3.0);
    vec3 snowCol = vec3(snow) * vec3(0.96, 1.0, 1.04);
    // low static is interference over the picture: sparkle, tearing, colour drains;
    // high static swallows it, with the picture ghosting through until the very end
    vec3 ghost = vec3(dot(c, LUMA)) * 0.85 + c * 0.15;
    c = mix(c, ghost, smoothstep(0.0, 0.7, stc));
    c += max(snow - 0.55, 0.0) * 0.9 * stc;
    c = mix(c, snowCol, smoothstep(0.15, 1.0, stc) * 0.94);
  }

  // ---------------- scanlines (a scene's CRT beat; 0 at rest) ----------------
  // one per pair of virtual rows; bright rows bloom them shut
  float f = fract(uv.y * uRes.y * 0.5);
  float lum = clamp(dot(c, LUMA), 0.0, 1.0);
  float prof = smoothstep(0.35, 0.65, f) * (1.0 - smoothstep(0.92, 1.0, f));
  float depth = 0.2 * S * uScanlines * (1.0 - 0.55 * lum);
  c *= (1.0 - depth * prof) / (1.0 - depth * 0.5);   // keep average brightness

  // lens edges: a soft vignette, a little darker in the corners
  vec2 q = uv * 2.0 - 1.0;
  q.x *= 1.1;
  float vig = 1.0 - dot(q * q, q * q) * 0.08 - dot(q, q) * 0.06;
  c *= mix(1.0, clamp(vig, 0.0, 1.0), uVignette * S);

  // exertion: the mean darkening over the frame is ~uExertion, ~0.7x at the centre and ~1.5x in
  // the corners (the edges close in first, like tunnel vision). Independent of uStrength.
  { vec2 eq = uv * 2.0 - 1.0; c *= 1.0 - uExertion * mix(0.7, 1.5, clamp(dot(eq, eq) * 0.5, 0.0, 1.0)); }

  // the bars: a matte near-black card laid over the picture's top and bottom, a faint lit lip at its inner
  // edge (so they read against a dark room); a figure let out covers them
  if (uBars > 0.0005) {
    float e = (min(uv.y, 1.0 - uv.y) - uBars) * 240.0;   // design pixels inside the picture (< 0: on the bar)
    float bar = 1.0 - smoothstep(-0.25, 0.25, e);
    vec3 card = vec3(0.026, 0.028, 0.031) * (0.92 + 0.16 * hash(gp + vec2(tf * 3.0, 11.0)));
    card += vec3(0.075, 0.083, 0.092) * smoothstep(-1.1, -0.5, e);
    float outK = uPop > 0.5 ? smoothstep(0.25, 0.75, texture2D(tPop, suv).a) : 0.0;
    c = mix(c, card, bar * (1.0 - outK));
  }

  c = mix(c, uFadeColor, uFade);
  // tape black: a fade to black lands on the tape's noise floor (about RGB 9-10 with a crawling
  // grain), never digital black; scaled by the fade, by how dark its colour is and by uStrength.
  // The HUD's cards use the same level (hud.css --tape-black).
  {
    float tb = uFade * (1.0 - clamp(dot(uFadeColor, LUMA), 0.0, 1.0)) * S;
    float tn = hash(gp.yx + vec2(tf * 5.0, tf * 11.0)) - 0.5;
    float tl = ${TAPE_BLACK.toFixed(3)} + tn * 0.02 + band * 0.035 * (lineRnd + 0.4) + head * 0.05 * lineRnd;
    tl *= 1.0 - 0.3 * prof * step(0.001, uScanlines);
    c += vec3(tl * 0.94, tl, tl * 1.08) * tb;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
