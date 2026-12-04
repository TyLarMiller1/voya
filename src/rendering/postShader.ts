import * as THREE from 'three';

/**
 * One fullscreen pass from the 320x240 target to the canvas:
 * nearest upscale, linear->sRGB, brightness, desaturate, VHS grain, suit static,
 * ordered (Bayer 4x4) dither into 15-bit colour, scanlines, tracking band, fade.
 * uStrength (Settings > PS1 effects strength) scales grain, dither pattern and scanlines.
 */
export function createPostUniforms() {
  return {
    tScene: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(320, 240) },
    uTime: { value: 0 },
    uStrength: { value: 1 },
    uBrightness: { value: 1 },
    uStatic: { value: 0 },
    uDesaturate: { value: 0 },
    uFade: { value: 0 },
    uFadeColor: { value: new THREE.Color(0, 0, 0) },
    uScanlines: { value: 1 },
  };
}

export const postVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const postFragment = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uRes;
uniform float uTime;
uniform float uStrength;
uniform float uBrightness;
uniform float uStatic;
uniform float uDesaturate;
uniform float uFade;
uniform vec3 uFadeColor;
uniform float uScanlines;
varying vec2 vUv;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float bayer4(vec2 px) {
  int x = int(mod(px.x, 4.0));
  int y = int(mod(px.y, 4.0));
  int i = x + y * 4;
  // 4x4 Bayer matrix, row-major
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0;
}

void main() {
  vec2 px = floor(vUv * uRes);
  vec3 c = texture2D(tScene, (px + 0.5) / uRes).rgb;

  // linear -> display
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = pow(c, vec3(1.0 / uBrightness));
  c = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114))), uDesaturate);

  // VHS grain on the low-res grid, stepped at ~24 Hz
  float n = hash(px + floor(uTime * 24.0) * 17.0) - 0.5;
  c += n * 0.07 * uStrength;

  // Suit static (Phase 4 drives uStatic)
  float st = hash(px * 1.7 + floor(uTime * 60.0) * 3.1);
  c = mix(c, vec3(st), uStatic);

  // Ordered dither + 15-bit (5 bits per channel) quantise
  float b = bayer4(px);
  c = floor(clamp(c, 0.0, 1.0) * 31.0 + mix(0.5, b, uStrength)) / 31.0;

  // Scanlines at display resolution: darken the lower half of each low-res row
  float sl = 1.0 - 0.2 * uStrength * uScanlines * step(0.5, fract(vUv.y * uRes.y));
  c *= sl;

  // Faint rolling VHS tracking band
  c += 0.035 * uStrength * smoothstep(0.02, 0.0, abs(fract(vUv.y - uTime * 0.07) - 0.5));

  c = mix(c, uFadeColor, uFade);
  gl_FragColor = vec4(c, 1.0);
}
`;
