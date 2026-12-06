import * as THREE from 'three';
import type { BakeEmitterDef, LightDef } from '../data/schema';

/**
 * Scene lighting from data: the real lights (scenes.json / sets.json `lights`) and the baked
 * fill (`bake`), one implementation for every scene and set.
 *
 * Real lights (createLight / BaseScene.addLights): point, spot, directional and hemisphere
 * lights with the values the data gives (colour, intensity at rest, range = three.js
 * `distance`, decay default 1.6, a spot's half angle in degrees and penumbra, a target point).
 * A light with `socket` stands at that socket of a placed prop plus `offset` (the scene
 * resolves the socket; the authored `pos` is the fallback). What moves a light (a candle's
 * flicker, a tube's stutter, a TV's picture) stays the scene's code, named by the light's
 * `flicker`. Unreal: DT_Lights rows -> Point / Spot / Directional / Sky light actors (or light
 * components on the prop's socket); intensity is the three.js value, calibrated once.
 *
 * Baked fill (bakeEmitters): what placeProp bakes into a prop's vertices (BaseScene.prelight,
 * the `ps1Baked` attribute: linear light added on top of the real lights as a fraction of the
 * albedo). Each emitter is a Lambert source with a wrap term, a (1 - d / radius)^pow falloff
 * and an optional facing (`dir`: only what is in front of it is lit). A scene's prelight()
 * starts from its own bounce term (code: a few lines of zone logic per room) and adds its
 * emitters with this. Unreal: DT_BakeEmitters rows -> static point lights that only feed the
 * lightmap (or a vertex-colour bake) with the same falloff.
 */

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Add the light of `list` at a vertex (x, y, z) with normal (nx, ny, nz) to `out`, scaled by
 * `gain`. Allocation-free (it runs per vertex while props bake). Returns `out`.
 */
export function bakeEmitters(list: readonly BakeEmitterDef[], x: number, y: number, z: number, nx: number, ny: number, nz: number, out: THREE.Vector3, gain = 1): THREE.Vector3 {
  for (let i = 0; i < list.length; i++) {
    const E = list[i];
    const p = E.pos;
    const dx = p[0] - x;
    const dy = p[1] - y;
    const dz = p[2] - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= E.radius) continue;
    const inv = d < 1e-3 ? 0 : 1 / d;
    const lam = d < 1e-3 ? 1 : (dx * nx + dy * ny + dz * nz) * inv;
    const facing = Math.max(0, (lam + E.wrap) / (1 + E.wrap));
    if (facing <= 0) continue;
    let front = 1;
    const dir = E.dir;
    if (dir) front = clamp01((-(dx * dir[0] + dy * dir[1] + dz * dir[2]) * inv + 0.15) / 0.5);
    const w = Math.pow(1 - d / E.radius, E.pow ?? 2) * facing * front;
    const c = E.color;
    if (gain === 1) {
      out.x += c[0] * w;
      out.y += c[1] * w;
      out.z += c[2] * w;
    } else {
      out.x += c[0] * w * gain;
      out.y += c[1] * w * gain;
      out.z += c[2] * w * gain;
    }
  }
  return out;
}

const DEG = Math.PI / 180;

/**
 * A three.js light for a light def. `at` (a resolved socket position) replaces `pos`, plus the
 * def's `offset`. A spot or directional light's target object is positioned but not added:
 * the caller adds `light` and `(light as SpotLight).target` to the scene (BaseScene.addLights).
 */
export function createLight(def: LightDef, at?: THREE.Vector3 | null): THREE.Light {
  let light: THREE.Light;
  switch (def.type) {
    case 'spot': {
      const l = new THREE.SpotLight(def.color, def.intensity, def.range ?? 0, (def.angle ?? 45) * DEG, def.penumbra ?? 0, def.decay ?? 1.6);
      const t = def.target ?? [0, 0, 0];
      l.target.position.set(t[0], t[1], t[2]);
      light = l;
      break;
    }
    case 'directional': {
      const l = new THREE.DirectionalLight(def.color, def.intensity);
      const t = def.target ?? [0, 0, 0];
      l.target.position.set(t[0], t[1], t[2]);
      light = l;
      break;
    }
    case 'hemisphere':
      light = new THREE.HemisphereLight(def.color, def.ground ?? '#000000', def.intensity);
      break;
    default:
      light = new THREE.PointLight(def.color, def.intensity, def.range ?? 0, def.decay ?? 1.6);
  }
  light.name = def.id;
  if (def.type !== 'hemisphere') {
    const o = def.offset;
    if (at) light.position.set(at.x + (o ? o[0] : 0), at.y + (o ? o[1] : 0), at.z + (o ? o[2] : 0));
    else if (def.pos) light.position.set(def.pos[0], def.pos[1], def.pos[2]);
  }
  return light;
}

/** The target object of a spot or directional light (null otherwise). */
export function lightTarget(light: THREE.Light): THREE.Object3D | null {
  const l = light as THREE.SpotLight;
  return (l.isSpotLight || (light as THREE.DirectionalLight).isDirectionalLight) && l.target ? l.target : null;
}
