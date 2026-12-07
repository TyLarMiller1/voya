import * as THREE from 'three';

/**
 * Two fullscreen passes model the signal chain of a 1998 PlayStation played through a worn
 * VHS deck on a CRT, in that order:
 *
 *  1. PS1 GPU   (ps1Fragment, 320x240 -> 320x240 RGBA8) gamma, brightness, split-tone grade,
 *               desaturate, Bayer 4x4 ordered dither into 15-bit colour. Runs once per
 *               low-res pixel, so the "VRAM" the tape reads holds real 15-bit pixels.
 *  2. VHS tape  (postFragment, 320x240 -> display) slow tape wobble, per-line jitter,
 *               head-switching noise in the bottom rows, an occasional tracking band
 *               (a few seconds every minute or so) with dropouts, horizontal chroma bleed (colour smears right of edges, luma stays
 *               sharp), reduced chroma, blotchy chroma noise, luma grain that crawls at 24 Hz
 *  3. CRT       scanlines that bloom shut on bright rows, edge and corner darkening
 *  then        suit static (uStatic: analogue TV snow with tearing and sync roll) and fade.
 *
 * Leah's own suit screen (SuitOverlay, `uSuit*`) is drawn in stage 1, into the 320x240
 * "VRAM" picture itself: the top edge of the boxy CRT strapped to her chest, seen at the
 * bottom of her view (suitBand below), so it is dithered to 15 bits and goes through the
 * tape and the tube like everything else she sees. Off (uSuit 0) it costs one branch.
 *
 * Everything except brightness, desaturate, static and fade scales with uStrength:
 * 0 = clean nearest-neighbour 320x240, 1 = full effect. Both passes share one uniforms
 * object. Display cost: 4 nearest taps of already-quantised pixels and a few hashes.
 */
export function createPostUniforms() {
  return {
    /** Linear HDR scene, 320x240 (input of the PS1 pass). */
    tScene: { value: null as THREE.Texture | null },
    /** 15-bit dithered PS1 frame, 320x240 RGBA8 (input of the display pass). */
    tPS1: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(320, 240) },
    uTime: { value: 0 },
    uStrength: { value: 1 },
    uBrightness: { value: 1 },
    uStatic: { value: 0 },
    uDesaturate: { value: 0 },
    uFade: { value: 0 },
    uFadeColor: { value: new THREE.Color(0, 0, 0) },
    /** Scanline strength (round 7: 1 -> 1.18, faint but visible at 1280x960). */
    uScanlines: { value: 1.18 },
    /** Extra VHS tape damage on top of uStrength: 0 = none, 1 = a badly chewed tape. */
    uTapeDamage: { value: 0 },
    /** CRT edge/corner darkening, 0..1 (scaled by uStrength). */
    uVignette: { value: 1 },
    /** Horizontal chroma bleed amount, 0..1 (scaled by uStrength). */
    uChromaBleed: { value: 1 },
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

export const ps1Fragment = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uStrength;
uniform float uBrightness;
uniform float uDesaturate;
uniform vec3 uShadowTint;
uniform float uGrade;
uniform float uCalm;
uniform float uSuit;
uniform float uSuitPower;
uniform float uSuitLevel;
uniform float uSuitThreat;
uniform float uSuitLook;
uniform float uSuitFlick;
uniform float uSuitTime;
varying vec2 vUv;

float shash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Leah's suit screen: the top of the boxy CRT strapped to her chest, at the bottom of her
// view. In low-res pixels (cell: x 0..319, y 0 = bottom). Its casing is a dark plastic box
// whose top edge bows a little (the glass's curvature, seen from just above) with rounded
// corners; inside a 3-4 px bezel the glass shows 15 Hz static in chunky cells, a dark sync
// bar rolling up it, a faint sheen across the curved glass; it spills a cold flicker of light
// up onto the bottom of the world. Looking down raises it into view and widens it (closer to
// the eye); looking up drops it out. An eater near (uSuitThreat) rolls it faster, tears its
// lines and lets static creep up the edges of her view. Display-referred colour (stage 1).
vec3 suitBand(vec3 c, vec2 cell) {
  float H = uRes.y;
  float u = (cell.x + 0.5) / uRes.x * 2.0 - 1.0;
  float look = clamp(uSuitLook, -1.0, 1.0);
  float down = max(look, 0.0);
  float hw = 0.80 + 0.17 * down;                       // half-width of the box, in u
  float au = abs(u);
  float slip = uSuitFlick * (shash(vec2(floor(uSuitTime * 30.0), 5.0)) - 0.3) * 3.0;   // vertical hold slip
  // at level pitch the glass shows ~20 px under the bezel: enough for the sync bar and the sheen to read
  float top0 = (H * (0.094 + 0.24 * down - 0.12 * max(-look, 0.0)) + slip) * uSuit;
  float rc = 0.14;                                     // corner radius, in u
  float k = max(0.0, (au - (hw - rc)) / rc);
  float drop = H * 0.05 * (1.0 - sqrt(max(0.0, 1.0 - k * k)));
  float top = top0 + H * 0.012 * (1.0 - (u / hw) * (u / hw)) - drop;
  float inBox = step(au, hw) * step(cell.y, top);
  float lev = uSuitLevel * uSuitPower;
  // light from the glass up onto the world just above the box (cold, flickering with the static)
  // the spill breathes with the 15 Hz picture; REDUCE FLASHING (uCalm) keeps it nearly steady
  float spillN = mix(0.75 + 0.5 * shash(vec2(floor(uSuitTime * 15.0), 3.0)), 1.0, 0.75 * uCalm);
  float above = max(cell.y - top, 0.0);
  float spill = (1.0 - inBox) * step(au, hw + 0.08) * exp(-above / (10.0 + 10.0 * down)) * (1.0 - 0.6 * au * au);
  c += vec3(0.55, 0.66, 0.78) * spill * lev * spillN * 0.09 * (1.0 + 0.6 * uSuitThreat);
  // static creeping up the edges of her view as an eater nears (never at rest)
  float th = uSuitThreat * uSuit;
  if (th > 0.01) {
    float edge = smoothstep(0.86, 1.0, au) * (1.0 - smoothstep(0.0, H * (0.12 + 0.55 * th), above + (1.0 - inBox) * 0.0));
    float en = shash(vec2(floor(cell.x * 0.5) + floor(uSuitTime * 15.0) * 17.0, cell.y + floor(uSuitTime * 15.0) * 29.0));
    c = mix(c, vec3(en * en) * vec3(0.85, 0.9, 0.95), edge * th * 0.45 * (1.0 - inBox) * lev);
  }
  if (inBox < 0.5) return c;
  // the casing: dark scuffed plastic; its rim catches a little light; lit from the glass inside
  float bz = 3.5 + 1.5 * down;                         // bezel thickness, px
  float bzu = bz * 2.0 / uRes.x;
  float edgeDist = min(top - cell.y, (hw - au) * uRes.x * 0.5);
  vec3 casing = vec3(0.052, 0.050, 0.047) * (0.85 + 0.3 * shash(floor(cell * 0.5)));
  casing += vec3(0.10, 0.10, 0.09) * step(edgeDist, 1.0);          // the rim
  casing += vec3(0.30, 0.36, 0.42) * lev * 0.12 * smoothstep(bz, 1.0, edgeDist) * spillN;
  if (edgeDist < bz) return casing;
  // the glass: glass-local y 0 at the frame bottom .. 1 at the bezel
  float gy = clamp(cell.y / max(top - bz, 1.0), 0.0, 1.0);
  float gx = u / max(hw - bzu, 0.05);
  float tf = floor(uSuitTime * 15.0);                  // 15 Hz, like every screen in the game
  // tearing: rows slide sideways as something nears
  float tear = uSuitThreat * (shash(vec2(cell.y, tf)) - 0.5) * 10.0;
  float sx = floor((cell.x + tear) * 0.5);             // cells streaked two pixels along the line
  float n = shash(vec2(sx + tf * 13.0, cell.y + tf * 7.0));
  float v = n * n;
  v = mix(v, 0.3, 0.35 * uCalm);
  // a dark sync bar rolls up the glass (faster with a threat), faint hum bars
  float roll = fract(cell.y / 38.0 - uSuitTime * (0.45 + 1.6 * uSuitThreat));
  v *= 1.0 - 0.6 * smoothstep(0.16, 0.0, abs(roll - 0.5));
  v *= 0.9 + 0.1 * sin(cell.y * 0.21 + uSuitTime * 2.3);
  // power: the picture opens from a bright line across the middle of the glass
  float half_ = abs(gy - 0.55);
  float open = smoothstep(uSuitPower * 0.6 + 0.01, uSuitPower * 0.6 - 0.02, half_);
  float line = (1.0 - uSuitPower) * smoothstep(0.035, 0.0, abs(half_ - uSuitPower * 0.6)) * step(0.02, uSuitPower);
  // curved glass: darker toward its edges; a faint sheen across it
  float vig = 1.0 - 0.45 * pow(abs(gx), 4.0) - 0.25 * (1.0 - gy) * (1.0 - gy);
  float sheen = smoothstep(0.07, 0.0, abs(gx * 0.35 + gy * 0.9 - 0.62)) * 0.06;
  vec3 glass = vec3(0.022, 0.026, 0.03);
  vec3 snow = vec3(v) * vec3(0.86, 0.93, 1.0) * 0.94 * uSuitLevel * (1.0 + 0.9 * uSuitFlick) * open;
  return glass + snow * vig + vec3(0.6, 0.7, 0.8) * line * uSuitLevel + vec3(sheen);
}

float bayer4(vec2 px) {
  vec2 p = mod(px, 4.0);
  // 4x4 Bayer matrix, row-major, built arithmetically (no array indexing in the hot path)
  float a = mod(p.x, 2.0), b = mod(p.y, 2.0);
  float c = floor(p.x * 0.5), d = floor(p.y * 0.5);
  float m = 4.0 * (2.0 * a * (1.0 - b) + 3.0 * (1.0 - a) * b + a * b)
          + (2.0 * c * (1.0 - d) + 3.0 * (1.0 - c) * d + c * d);
  return (m + 0.5) / 16.0;
}

const vec3 LUMA = vec3(0.299, 0.587, 0.114);

// Stage 1: what the PlayStation put in VRAM for this low-res pixel.
void main() {
  vec2 cell = floor(vUv * uRes);
  vec3 c = texture2D(tScene, (cell + 0.5) / uRes).rgb;
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));          // linear -> display
  c = pow(c, vec3(1.0 / uBrightness));
  // grade: cold shadows under warm light, mids a little drained
  float l = dot(c, LUMA);
  c = mix(c, vec3(l), 0.12 * uGrade);
  c += uShadowTint * uGrade * (1.0 - smoothstep(0.0, 0.3, l)) * smoothstep(0.0, 0.03, l);
  c = mix(c, vec3(dot(c, LUMA)), uDesaturate);
  if (uSuit > 0.0) c = suitBand(c, cell);
  // 15-bit: 5 bits per channel. The dither offset spans one 5-bit step, like the PS1 GPU.
  float b = mix(0.5, bayer4(cell), uStrength);
  gl_FragColor = vec4(floor(clamp(c, 0.0, 1.0) * 31.0 + b) / 31.0, 1.0);
}
`;

export const postFragment = /* glsl */ `
precision highp float;
uniform sampler2D tPS1;
uniform vec2 uRes;
uniform float uTime;
uniform float uStrength;
uniform float uStatic;
uniform float uFade;
uniform vec3 uFadeColor;
uniform float uScanlines;
uniform float uTapeDamage;
uniform float uVignette;
uniform float uChromaBleed;
uniform float uCalm;
varying vec2 vUv;

// Hoskins' hash without sine: no visible lattice on integer inputs, stable on every GPU.
// Keep inputs small (time terms are wrapped) so precision holds after hours of play.
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

const vec3 LUMA = vec3(0.299, 0.587, 0.114);
// the tracking band's schedule (see main): slot length in seconds, odds of a band in a slot
const float BAND_SLOT = 19.0;
const float BAND_ODDS = 0.5;
// a tape dropout's peak lift in luma (was 0.6: a crisp white line; now ~60 % of that, softened)
const float dropAmt = 0.36;

// The tape reads VRAM: low-res pixel px (x may be fractional: the tape moves the picture
// horizontally in an analogue way, rows stay put). Nearest tap, already 15-bit.
vec3 ps1Pixel(vec2 px) {
  return texture2D(tPS1, (floor(px) + 0.5) / uRes).rgb;
}

vec3 rgb2yiq(vec3 c) {
  return vec3(dot(c, LUMA), dot(c, vec3(0.596, -0.274, -0.322)), dot(c, vec3(0.211, -0.523, 0.312)));
}
vec3 yiq2rgb(vec3 c) {
  return vec3(c.x + 0.956 * c.y + 0.621 * c.z, c.x - 0.272 * c.y - 0.647 * c.z, c.x - 1.106 * c.y + 1.703 * c.z);
}

void main() {
  float S = uStrength;
  float dmg = S * (1.0 + 2.0 * uTapeDamage);
  vec2 uv = vUv;
  float row = floor(uv.y * uRes.y);           // low-res row 0 = bottom of the screen
  float rowT = row / uRes.y;
  float tf = mod(floor(uTime * 24.0), 509.0);  // tape noise steps at ~24 Hz
  float lineRnd = hash(vec2(row, tf));

  // ---------------- Stage 2: VHS tape transport ----------------
  // slow wobble of the whole picture + a little per-line jitter, in low-res pixels
  float shift = (sin(uTime * 1.3 + rowT * 5.0) * 0.22 + sin(uTime * 0.37 + rowT * 17.0) * 0.14) * dmg;
  shift += (lineRnd - 0.5) * 0.12 * dmg * (1.0 + 4.0 * uTapeDamage);

  // tracking band: an event, not an overlay (a 0.3 floor kept it on screen almost
  // always, across faces in cutscene singles). Time runs in BAND_SLOT s slots; a slot holds one
  // band with odds BAND_ODDS (more with tape damage), never two slots running (so bands are
  // usually 40-120 s apart, about 75 s on average, mostly a clean picture), at a random moment
  // of the slot, for 2.5-5 s: it eases in, tears while it drifts up the screen, eases out.
  // uTapeDamage still forces it on (a damage beat). REDUCE FLASHING (uCalm) keeps it, softer.
  float bandPos = fract(uTime * 0.045 + 0.3);
  float bd = abs(rowT - bandPos);
  bd = min(bd, 1.0 - bd);
  float bSlot = floor(uTime / BAND_SLOT);
  float bOdds = BAND_ODDS + 0.5 * uTapeDamage;
  float bHere = step(hash(vec2(bSlot, 41.0)), bOdds) * (1.0 - step(hash(vec2(bSlot - 1.0, 41.0)), bOdds));
  float bU = uTime - bSlot * BAND_SLOT;
  float bAt = 1.0 + hash(vec2(bSlot, 43.0)) * (BAND_SLOT - 7.0);
  float bDur = 2.5 + 2.5 * hash(vec2(bSlot, 47.0));
  float bEnv = smoothstep(bAt, bAt + 0.8, bU) * (1.0 - smoothstep(bAt + bDur - 1.2, bAt + bDur, bU));
  float bandOn = clamp(bHere * bEnv + uTapeDamage, 0.0, 1.0);
  float band = smoothstep(0.045, 0.0, bd) * dmg * bandOn * (1.0 - 0.5 * uCalm);
  shift += band * (lineRnd - 0.3) * 3.0;

  // head-switching noise: the bottom few rows skew right and shimmer
  float head = smoothstep(4.0, 0.0, row) * S;
  shift += head * (3.0 + lineRnd * 4.0);

  // rare dropout: a pale streak along one line for one frame. A worn oxide fleck, not a flash:
  // about 60 % of white at its core (dropAmt), tapering softly to both ends, with a faint
  // smear on the next row down. REDUCE FLASHING (uCalm) turns it off.
  float dropRow = hash(vec2(tf, 7.0));
  float dropOn = step(0.985 - 0.04 * uTapeDamage, hash(vec2(tf, 3.0))) * (1.0 - uCalm);
  float dRow = (rowT - dropRow) * uRes.y;  // in low-res rows: the streak's row is [-0.5, 0.5)
  float rowW = step(-0.5, dRow) * step(dRow, 0.5) + 0.3 * step(-1.5, dRow) * step(dRow, -0.5);
  float dropX = hash(vec2(tf, 11.0));
  float dropHalf = 0.04 + 0.08 * hash(vec2(tf, 13.0));
  float dropTaper = 1.0 - smoothstep(0.25, 1.0, abs(uv.x - dropX) / dropHalf);
  float dropout = dropOn * rowW * dropTaper * S;

  // suit static tears the picture as it rises
  float stc = clamp(uStatic, 0.0, 1.0);
  shift += stc * stc * (hash(vec2(floor(row * 0.25), mod(floor(uTime * 30.0), 499.0))) - 0.5) * 18.0;

  vec2 px = vec2(uv.x * uRes.x + shift, uv.y * uRes.y);

  // luma from the pixel itself; chroma from a short trail to the left (bleeds rightwards)
  vec3 c0 = ps1Pixel(px);
  float bleed = uChromaBleed * S;
  vec3 c1 = ps1Pixel(px - vec2(1.0 + bleed, 0.0));
  vec3 c2 = ps1Pixel(px - vec2(2.0 + 2.0 * bleed, 0.0));
  vec3 c3 = ps1Pixel(px + vec2(1.0, 0.0));
  vec3 y0 = rgb2yiq(c0);
  vec3 chroma = rgb2yiq(c0 * 0.3 + c1 * 0.3 + c2 * 0.25 + c3 * 0.15);
  vec3 yiq = vec3(y0.x, mix(y0.yz, chroma.yz, bleed));

  // tape chroma is weak and noisy: lower saturation, blotchy colour noise along the line
  yiq.yz *= 1.0 - 0.1 * S;
  vec2 cn = vec2(hash(vec2(floor(px.x * 0.125) + tf, row)), hash(vec2(floor(px.x * 0.125) - tf, row + 91.0))) - 0.5;
  yiq.yz += cn * 0.01 * S * (0.3 + smoothstep(0.0, 0.3, y0.x) + band);

  // luma grain, horizontally stretched like tape noise, crawling at 24 Hz; stronger in the band.
  // Kept under half a 5-bit step in shadows and mids, so the PS1's ordered dither
  // still reads as a pattern in gradients instead of drowning in noise.
  float grain = hash(vec2(floor(px.x * 0.5) + tf * 7.0, row + tf * 13.0)) - 0.5;
  float gAmt = 0.022 * (0.3 + 0.7 * smoothstep(0.05, 0.4, y0.x));
  yiq.x += grain * (gAmt + band * 0.12 + head * 0.15) * S;
  // the band also lifts and washes the line a little
  yiq.x += band * 0.04 * (lineRnd + 0.3);
  yiq.x += dropout * dropAmt;

  vec3 c = yiq2rgb(yiq);

  // ---------------- suit static: analogue TV snow ----------------
  if (stc > 0.0) {
    // snow is finer than the game pixels horizontally, smeared along the line
    float sx = floor(uv.x * uRes.x * 2.0);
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

  // ---------------- Stage 3: CRT ----------------
  // scanlines at display resolution, one per low-res row; bright rows bloom them shut
  float f = fract(uv.y * uRes.y);
  float lum = clamp(dot(c, LUMA), 0.0, 1.0);
  float prof = smoothstep(0.35, 0.65, f) * (1.0 - smoothstep(0.92, 1.0, f));
  float depth = 0.2 * S * uScanlines * (1.0 - 0.55 * lum);
  c *= (1.0 - depth * prof) / (1.0 - depth * 0.5);   // keep average brightness

  // tube edges: soft vignette, darker corners
  vec2 q = uv * 2.0 - 1.0;
  q.x *= 1.1;
  float vig = 1.0 - dot(q * q, q * q) * 0.08 - dot(q, q) * 0.06;
  c *= mix(1.0, clamp(vig, 0.0, 1.0), uVignette * S);

  c = mix(c, uFadeColor, uFade);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
