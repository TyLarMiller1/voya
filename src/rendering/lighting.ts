import * as THREE from 'three';
import type { BakeEmitterDef, GlowDef, LightDef } from '../data/schema';
import { createGlowMaterial } from '../assets/placeholderModels';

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
 *
 * Glow decals (glowDef / glowQuads): additive quads that draw light where the real lights
 * cannot reach cheaply (a pool on the floor, the light in a window); `glows` in scenes.json /
 * sets.json. Unreal: DT_Glows rows -> decals or unlit additive planes.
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
    // the socket's position (or the authored `pos`, where the socket is authored) plus the offset
    const o = def.offset;
    const p = def.pos;
    if (at) light.position.set(at.x + (o ? o[0] : 0), at.y + (o ? o[1] : 0), at.z + (o ? o[2] : 0));
    else if (p) light.position.set(p[0] + (o ? o[0] : 0), p[1] + (o ? o[1] : 0), p[2] + (o ? o[2] : 0));
  }
  return light;
}

/** The target object of a spot or directional light (null otherwise). */
export function lightTarget(light: THREE.Light): THREE.Object3D | null {
  const l = light as THREE.SpotLight;
  return (l.isSpotLight || (light as THREE.DirectionalLight).isDirectionalLight) && l.target ? l.target : null;
}

/**
 * Give an existing light a def's values (a rig that moves its lights for another shot, 1.4's back
 * step): colour, intensity, range, decay and position (`pos` plus `offset`). The type is the light's.
 */
export function applyLight(light: THREE.Light, def: LightDef): void {
  light.color.set(def.color);
  light.intensity = def.intensity;
  const l = light as THREE.PointLight;
  if (l.isPointLight || (light as THREE.SpotLight).isSpotLight) {
    if (def.range !== undefined) l.distance = def.range;
    if (def.decay !== undefined) l.decay = def.decay;
  }
  const p = def.pos;
  const o = def.offset;
  if (p) light.position.set(p[0] + (o ? o[0] : 0), p[1] + (o ? o[1] : 0), p[2] + (o ? o[2] : 0));
}

// ---------------- glow decals (scenes.json / sets.json `glows`)

/** A glow quad as the scenes' decal builders take it: size, centre, turns in radians, brightness. */
export interface GlowQuad {
  w: number;
  h: number;
  pos: [number, number, number];
  rx?: number;
  ry?: number;
  c?: number;
  /** Atlas glows: the quad's cell of the atlas (row-major from the top left). */
  cell?: number;
}


/**
 * The glow `id` for `variant` (an entry without a variant serves every variant). Missing: a dark
 * stand-in (opacity 0, no quads) and one console warning, so a renamed id never crashes a scene.
 */
export function glowDef(list: readonly GlowDef[] | undefined, id: string, variant?: string): GlowDef {
  if (list) {
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (g.id === id && (g.variant === undefined || g.variant === variant)) return g;
    }
  }
  console.warn(`[lighting] no glow "${id}"${variant ? ` for variant "${variant}"` : ''}`);
  return { id, color: '#000000', opacity: 0, quads: [] };
}

/** A glow's quads with their turns in radians (GlowDef rx / ry are degrees). Load time only. */
export function glowQuads(def: GlowDef): GlowQuad[] {
  return def.quads.map((q) => ({ w: q.size[0], h: q.size[1], pos: q.pos, rx: q.rx === undefined ? undefined : q.rx * DEG, ry: q.ry === undefined ? undefined : q.ry * DEG, c: q.c, cell: q.cell }));
}

/**
 * An atlas glow's quad (GlowDef `falloff: "atlas"`, `grid: [cols, rows]`): point a PlaneGeometry's
 * UVs at cell `cell` of the atlas (row-major from the top left; a loaded texture's v runs up).
 * Load time only.
 */
export function glowCellUV(geo: THREE.BufferGeometry, cell: number, grid: readonly [number, number]): void {
  const [cols, rows] = grid;
  const n = Math.max(0, Math.floor(cell)) % (cols * rows);
  const cx = n % cols;
  const cy = Math.floor(n / cols);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (cx + uv.getX(i)) / cols, 1 - (cy + 1 - uv.getY(i)) / rows);
  }
  uv.needsUpdate = true;
}

const _gm4 = new THREE.Matrix4();
const _geul = new THREE.Euler();
const warnedAtlas = new Set<string>();

/**
 * The additive material of a glow (createGlowMaterial with the def's colour, opacity, falloff
 * and fog floor; an atlas glow's texture through `texture`, an assets.json id). Load time only.
 */
export function glowMaterialFor(def: GlowDef, texture?: (id: string) => THREE.Texture): THREE.MeshLambertMaterial {
  let atlas: THREE.Texture | undefined;
  if (def.falloff === 'atlas') {
    atlas = def.atlas && texture ? texture(def.atlas) : undefined;
    if (!atlas && !warnedAtlas.has(def.id)) {
      warnedAtlas.add(def.id);
      console.warn(`[lighting] glow "${def.id}": atlas "${def.atlas}" not given; drawn flat`);
    }
  }
  return createGlowMaterial(def.color, def.opacity, false, def.falloff ?? 'radial', 1, { atlas, fogFloor: def.fogFloor });
}

/**
 * One glow quad as world-placed geometry for a merged decal mesh: turned (rx, then ry), moved
 * to its centre, its brightness `c` in a vertex colour, an atlas glow's UVs on its cell.
 * Load time only.
 */
export function glowQuadGeometry(def: GlowDef, q: GlowQuad): THREE.PlaneGeometry {
  const pg = new THREE.PlaneGeometry(q.w, q.h);
  if (def.falloff === 'atlas' && def.grid) glowCellUV(pg, q.cell ?? 0, def.grid);
  pg.applyMatrix4(_gm4.makeRotationFromEuler(_geul.set(q.rx ?? 0, q.ry ?? 0, 0, 'YXZ')));
  pg.translate(q.pos[0], q.pos[1], q.pos[2]);
  pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pg.getAttribute('position').count * 3).fill(q.c ?? 1), 3));
  return pg;
}
