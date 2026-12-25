import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { DYN_RES_DEFAULTS, DynamicResolution } from '../src/rendering/dynamicResolution';
import { CHROMA_REST, EXPOSURE, GRAIN, VIGNETTE_REST, createPostUniforms, developFragment, postFragment } from '../src/rendering/postShader';
import { MAX_PIXEL_RATIO, PROBE_H, PROBE_W, SOFTWARE_ROWS, isSoftwareRenderer, parsePinnedScale, BAR_LENS, BAR_SHARE, fitView } from '../src/rendering/Renderer';
import { SHADOW_NEAR, createLight, followSunShadows, gateShadowCasters, prepareShadows } from '../src/rendering/lighting';
import { createPS1Material } from '../src/rendering/ps1Material';
import { createGlowMaterial } from '../src/assets/placeholderModels';
import type { LightDef } from '../src/data/schema';

/**
 * Phase 8, the owner's direction: late-PS2 / early-PS3. These guard the new look the way the
 * old tests guarded the PS1 one: the picture is developed in one pass at the display's
 * resolution (no 320x240 stage, no 15-bit colour, no ordered dither), tone-mapped, with a light
 * grain; the resolution follows the frame time; the key lights cast shadows.
 */
describe('post pass: a sharp developed picture, no PS1 stage', () => {
  it('has no low-resolution stage, no 15-bit quantise and no ordered dither', () => {
    expect(postFragment + developFragment).not.toMatch(/bayer|31\.0|tPS1|ps1Pixel/);
    // the scene is developed at its own uv, and the developed picture sampled at its own uv
    // (filtered), never snapped to a cell grid
    expect(developFragment).toMatch(/develop\(texture2D\(tScene, vUv\)\.rgb\)/);
    expect(postFragment).toMatch(/vec3 c0 = devAA\(suv\);/);
    expect(postFragment).not.toMatch(/floor\(vUv \* uRes\)/);
    expect(createPostUniforms()).not.toHaveProperty('tPS1');
  });

  it('tone-maps (ACES) with an exposure lift, then encodes for the display', () => {
    expect(developFragment).toMatch(/vec3 c = aces\(max\(hdr, 0\.0\) \* uExposure\);/);
    expect(developFragment.indexOf('aces(max(hdr')).toBeLessThan(developFragment.indexOf('pow(c, vec3(1.0 / 2.2))'));
    expect(EXPOSURE).toBeGreaterThan(1);
    expect(createPostUniforms().uExposure.value).toBe(EXPOSURE);
  });

  it('develops once a scene pixel, in a pass of its own: the display pass never tone-maps (the UHD 620 bench)', () => {
    // the display pass reads the developed picture only: its cost per display pixel is taps and
    // the cheap effects, and the tone mapping's cost follows the render scale
    expect(postFragment).not.toMatch(/aces\(|tScene|uExposure/);
    expect(postFragment).toMatch(/uniform sampler2D tDev;/);
    expect(developFragment.match(/develop\(/g)!.length).toBe(2); // its definition and one call
    // luma in alpha for the edge filter; a dither against banding in the 8-bit picture
    expect(developFragment).toMatch(/gl_FragColor = vec4\(.*dot\(.*LUMA\)\)/);
    // the chroma taps and the edge filter are compile-time choices of the tier
    expect(postFragment).toMatch(/#ifdef DL_CHROMA/);
    expect(postFragment).toMatch(/#ifdef DL_FXAA/);
    const u = createPostUniforms();
    expect(u).toHaveProperty('tDev');
    expect(u).toHaveProperty('uDevTexel');
  });

  it('at rest: no scanlines, a faint vignette, a trace of chroma softness, a light grain', () => {
    const u = createPostUniforms();
    expect(u.uScanlines.value).toBe(0);
    expect(u.uVignette.value).toBe(VIGNETTE_REST);
    expect(VIGNETTE_REST).toBeLessThanOrEqual(0.6);
    expect(u.uChromaBleed.value).toBe(CHROMA_REST);
    expect(CHROMA_REST).toBeLessThanOrEqual(0.2);
    expect(u.uTapeDamage.value).toBe(0);
    // grain: under 2 % of full scale either way, in display pixels
    expect(GRAIN).toBeLessThanOrEqual(0.04);
    expect(postFragment).toMatch(/floor\(gl_FragCoord\.xy \/ uGrainPx\)/);
  });

  it('the tape is still at rest: wobble, band, head switching and dropouts all scale with uTapeDamage', () => {
    expect(postFragment).toMatch(/float dmg = S \* uTapeDamage \*/);
    expect(postFragment).toMatch(/float head = smoothstep\(8\.0, 0\.0, row\) \* min\(dmg, 1\.0\);/);
    expect(postFragment).toMatch(/float bandOn = clamp\(uTapeDamage \* 1\.5, 0\.0, 1\.0\);/);
    expect(postFragment).toMatch(/\* step\(0\.001, uTapeDamage\);/);
  });

  it('the scene-driven effects are all still there: static, desaturate, grade, fade, exertion, tape black', () => {
    for (const u of ['uStatic', 'uDesaturate', 'uGrade', 'uShadowTint', 'uFade', 'uFadeColor', 'uExertion', 'uTapeDamage', 'uChromaBleed', 'uScanlines', 'uVignette', 'uCalm', 'uBrightness', 'uStrength'])
      expect(postFragment + developFragment, u).toContain(`uniform ${u === 'uShadowTint' || u === 'uFadeColor' ? 'vec3' : 'float'} ${u};`);
    // exertion and the fade come last, after the vignette; the probe skips them
    expect(postFragment.indexOf('uExertion * mix')).toBeGreaterThan(postFragment.indexOf('uVignette * S'));
    expect(postFragment.indexOf('mix(c, uFadeColor, uFade)')).toBeGreaterThan(postFragment.indexOf('uExertion * mix'));
    expect(postFragment.indexOf('if (uProbe > 0.5)')).toBeLessThan(postFragment.indexOf('float grain ='));
  });

  it('glow decals fall off smoothly (no quantised, dithered rings)', () => {
    const m = createGlowMaterial('#ffaa66', 0.5, false, 'radial');
    const shader = { vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader, uniforms: {} };
    m.onBeforeCompile(shader as never, {} as never);
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance *= gf;');
    expect(shader.fragmentShader).not.toMatch(/floor\(gf \* 8\.0|sqrt\(gf\) \* 16\.0/);
    m.dispose();
  });
});

describe('renderer: resolution rules', () => {
  it('the probe keeps the old picture size (the smoke reads it), the display ratio is capped', () => {
    expect([PROBE_W, PROBE_H]).toEqual([320, 240]);
    expect(MAX_PIXEL_RATIO).toBe(1.5);
    expect(SOFTWARE_ROWS).toBeGreaterThanOrEqual(240);
  });

  it('the picture fills a 4:3 to 16:9 window; ultrawide and tall windows are boxed', () => {
    expect(fitView(1920, 1080)).toEqual({ x: 0, y: 0, w: 1920, h: 1080 });
    expect(fitView(1366, 768)).toEqual({ x: 0, y: 0, w: 1366, h: 768 });
    expect(fitView(1920, 1200)).toEqual({ x: 0, y: 0, w: 1920, h: 1200 });
    expect(fitView(1280, 960)).toEqual({ x: 0, y: 0, w: 1280, h: 960 });
    expect(fitView(2560, 1080)).toEqual({ x: 320, y: 0, w: 1920, h: 1080 });
    expect(fitView(800, 1200)).toEqual({ x: 0, y: 300, w: 800, h: 600 });
  });

  it('the bars close a 16:9 picture to about 2.35:1, the lens giving back part of the height', () => {
    expect(16 / 9 / (1 - 2 * BAR_SHARE)).toBeCloseTo(2.34, 2);
    expect((1 - 2 * BAR_SHARE) / (1 - 2 * BAR_LENS * BAR_SHARE)).toBeGreaterThan(0.85);
  });

  it('knows a software rasteriser by its name', () => {
    expect(isSoftwareRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)')).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('Microsoft Basic Render Driver')).toBe(true);
    // Firefox reports a sanitised name ("<family>, or similar"): Mesa's software rasteriser keeps its name
    expect(isSoftwareRenderer('llvmpipe, or similar')).toBe(true);
    expect(isSoftwareRenderer('Mesa Intel(R) HD Graphics 400, or similar')).toBe(false);
    expect(isSoftwareRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
    expect(isSoftwareRenderer('Apple M1')).toBe(false);
    expect(isSoftwareRenderer('')).toBe(false);
  });

  it('?res= pins the render scale, clamped to 0.25..1', () => {
    expect(parsePinnedScale('')).toBeNull();
    expect(parsePinnedScale('?scene=1_3&autostart=1')).toBeNull();
    expect(parsePinnedScale('?res=0.5')).toBe(0.5);
    expect(parsePinnedScale('?scene=1_3&res=1')).toBe(1);
    expect(parsePinnedScale('?res=4')).toBe(1);
    expect(parsePinnedScale('?res=0.01')).toBe(0.25);
    expect(parsePinnedScale('?res=0')).toBeNull();
    expect(parsePinnedScale('?res=abc')).toBeNull();
  });
});

describe('DynamicResolution', () => {
  const run = (d: DynamicResolution, ms: number, seconds: number): number => {
    let changes = 0;
    for (let t = 0; t < seconds * 1000; t += ms) if (d.frame(ms)) changes++;
    return changes;
  };

  it('holds full resolution at a steady 60 fps', () => {
    const d = new DynamicResolution();
    expect(run(d, 16.7, 60)).toBe(0);
    expect(d.scale).toBe(1);
  });

  it('steps down after two slow seconds, and on down to the floor while it stays slow', () => {
    const d = new DynamicResolution();
    run(d, 25, 1.5);
    expect(d.scale).toBe(1); // one slow window is not enough
    run(d, 25, 1);
    expect(d.scale).toBeCloseTo(DYN_RES_DEFAULTS.down, 5);
    run(d, 25, 30);
    expect(d.scale).toBe(DYN_RES_DEFAULTS.min);
    // and never under it
    run(d, 40, 30);
    expect(d.scale).toBe(DYN_RES_DEFAULTS.min);
  });

  it('a single stall (a scene load, a hidden tab) is not a slow frame', () => {
    const d = new DynamicResolution();
    for (let i = 0; i < 20; i++) {
      run(d, 16.7, 0.9);
      d.frame(800);
    }
    expect(d.scale).toBe(1);
  });

  it('comes back up after a calm spell, one step at a time', () => {
    const d = new DynamicResolution();
    run(d, 25, 5);
    const low = d.scale;
    expect(low).toBeLessThan(1);
    run(d, 16.7, DYN_RES_DEFAULTS.calmWindows - 2);
    expect(d.scale).toBe(low);
    run(d, 16.7, 4);
    expect(d.scale).toBeGreaterThan(low);
    run(d, 16.7, 120);
    expect(d.scale).toBe(1);
  });

  it('a step up that does not hold backs off: each retry waits twice as long', () => {
    const d = new DynamicResolution();
    run(d, 25, 5);
    const low = d.scale;
    // a machine that holds 60 at `low` and not one step above it
    const ups: number[] = [];
    let t = 0;
    let was = d.scale;
    for (let i = 0; i < 400_000 && ups.length < 3; i++) {
      const ms = d.scale > low + 1e-6 ? 25 : 16.7;
      d.frame(ms);
      t += ms;
      if (d.scale > was) ups.push(t);
      was = d.scale;
    }
    expect(ups.length).toBe(3);
    const gap1 = ups[1] - ups[0];
    const gap2 = ups[2] - ups[1];
    expect(gap2).toBeGreaterThan(gap1 * 1.5);
    expect(d.scale).toBeLessThanOrEqual(low / DYN_RES_DEFAULTS.down + 1e-6);
  });

  it('allocates nothing per frame and ignores nonsense', () => {
    const d = new DynamicResolution();
    expect(d.frame(0)).toBe(false);
    expect(d.frame(-5)).toBe(false);
    expect(d.frame(NaN)).toBe(false);
    expect(d.scale).toBe(1);
  });
});

describe('shadows from the key lights', () => {
  const def = (o: Partial<LightDef>): LightDef => ({ id: 'l', type: 'point', color: '#ffffff', intensity: 1, pos: [0, 2, 0], ...o });

  it('a light def with "shadow" casts; without it, it does not', () => {
    expect(createLight(def({})).castShadow).toBe(false);
    const p = createLight(def({ shadow: true, range: 6 })) as THREE.PointLight;
    expect(p.castShadow).toBe(true);
    expect(p.shadow.camera.far).toBe(6);
    // the near plane starts past the light's own fitting, so a shade never blacks out the room
    expect(p.shadow.camera.near).toBe(SHADOW_NEAR);
    const s = createLight(def({ type: 'spot', shadow: true, range: 9, target: [0, 0, 0], angle: 30 })) as THREE.SpotLight;
    expect(s.castShadow).toBe(true);
    expect(s.shadow.mapSize.x).toBeGreaterThanOrEqual(256);
    // a hemisphere light has no shadow to cast
    expect(createLight(def({ type: 'hemisphere', ground: '#000000', shadow: true })).castShadow).toBe(false);
  });

  it('a dark casting light draws no map (after its first), without changing the light count', () => {
    const scene = new THREE.Scene();
    const lit = createLight(def({ shadow: true, range: 6 })) as THREE.PointLight;
    const dark = createLight(def({ shadow: true, range: 6, intensity: 0 })) as THREE.PointLight;
    scene.add(lit, dark, createLight(def({})));
    // the first frame draws both (the map exists from the warm-up)
    expect(gateShadowCasters(scene)).toBe(2);
    expect(lit.shadow.autoUpdate).toBe(true);
    expect(dark.shadow.autoUpdate).toBe(false);
    lit.shadow.needsUpdate = false; // what three does once a map is drawn
    dark.shadow.needsUpdate = false;
    expect(gateShadowCasters(scene)).toBe(1);
    expect(dark.castShadow).toBe(true);
    dark.intensity = 2;
    expect(gateShadowCasters(scene)).toBe(2);
    expect(dark.shadow.autoUpdate).toBe(true);
  });

  it('a sun\'s shadow box follows the eye, snapped to whole texels, its direction the data\'s', () => {
    const sun = createLight(def({ type: 'directional', shadow: true, pos: [-12, 30, 14], target: [0, 0, -20] })) as THREE.DirectionalLight;
    const scene = new THREE.Scene();
    scene.add(sun, sun.target);
    const eye = new THREE.PerspectiveCamera();
    eye.position.set(31.234, 1.6, -52.871);
    eye.updateMatrixWorld();
    followSunShadows(scene, eye);
    const dir = new THREE.Vector3().subVectors(sun.position, sun.target.position).normalize();
    const want = new THREE.Vector3(-12, 30, 34).normalize();
    expect(dir.distanceTo(want)).toBeLessThan(1e-6);
    expect(sun.target.position.distanceTo(eye.position)).toBeLessThan(0.1);
    const at = sun.target.position.clone();
    // a sub-texel move of the eye does not move the map
    eye.position.x += 0.004;
    eye.updateMatrixWorld();
    followSunShadows(scene, eye);
    expect(sun.target.position.equals(at)).toBe(true);
  });

  it('solid lit meshes cast and receive; lights, glass, glows, hulls and backdrops only receive', () => {
    const root = new THREE.Group();
    const box = new THREE.BoxGeometry(1, 1, 1);
    const add = (name: string, m: THREE.Material | THREE.Material[], user?: Record<string, unknown>): THREE.Mesh => {
      const mesh = new THREE.Mesh(box, m);
      mesh.name = name;
      if (user) Object.assign(mesh.userData, user);
      root.add(mesh);
      return mesh;
    };
    const wall = add('wall', createPS1Material({ color: '#888888' }));
    const hidden = add('prop_shown_later', createPS1Material({ color: '#888888' }));
    hidden.visible = false;
    const bulb = add('bulb', createPS1Material({ color: '#000000', emissive: '#ffd2a0' }));
    const glass = add('glass', createPS1Material({ color: '#88aacc', transparent: true, opacity: 0.4 }));
    const glow = add('pool', createGlowMaterial('#ffaa66', 0.5, false));
    const hull = add('UCX_wall_01', createPS1Material({}));
    const emit = add('emit_screen', createPS1Material({}));
    const marked = add('sky_card', createPS1Material({}), { noShadow: true });
    const unlit = add('backdrop', new THREE.MeshBasicMaterial());
    const multi = add('lamp', [createPS1Material({}), createPS1Material({ color: '#000000', emissive: '#ffffff' })]);
    prepareShadows(root);
    for (const m of [wall, hidden]) expect(m.castShadow, m.name).toBe(true);
    for (const m of [bulb, glass, glow, hull, emit, marked, unlit, multi]) expect(m.castShadow, m.name).toBe(false);
    for (const m of [wall, hidden, bulb, glass, multi]) expect(m.receiveShadow, m.name).toBe(true);
  });
});
