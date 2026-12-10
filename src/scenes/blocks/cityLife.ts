import * as THREE from 'three';
import { clonePS1, createPS1Material } from '../../rendering/ps1Material';
import { cellOf } from '../../core/BaseScene';
import type { PropParts } from '../../core/props';
import type { GlowDef, SetPlacement } from '../../data/schema';
import { SteamPlume } from '../apartmentNight/steam';
import { buildGlowMeshes, flushGlow, setGlowQuad, type GlowMesh } from '../curfew/nightDressing';

/**
 * The lived-in layer of the city blocks (Phase 8): sets.json `main_street_life` (over
 * `main_street`: 1.1b) and `curfew_life` (over `curfew_route`: 1.3, 2.2, a thin layer in 2.7),
 * written by art/sets/city_life.py from the base sets' facades; the pieces are
 * art/props/build_city_life.py (`model.life.*`).
 *
 * A scene lays it per culling cell with its own placeSet / flushProps loop (the cells from
 * `lifeCells`, the emit slot from `life.emit`, each row's parts to `life.take`) so the batches
 * join its culler, then calls `life.finish` for what moves:
 *   - the ROOMS blade sign (row `rooms_sign`, emit slot `sign`): three letters burn steady, two
 *     stutter on a light-style pattern (`SIGN_PATTERN`, `SIGN_RATE` letters a second; REDUCE
 *     FLASHING: a slow swell between 0.55 and 1, never dark). By day (`night` false) the tubes
 *     are dead glass.
 *   - steam off the footway grates (rows tagged `life_steam`, at `SOCKET_Steam`): SteamPlume.
 *   - the people at the windows (glows `watchers` / `lit_rooms`, tex.window.watchers): additive
 *     decals in the window recesses; each watcher's screen breathes like static, re-rolled
 *     `WATCH_STEP` times a second, a few quads a step (REDUCE FLASHING: steady).
 * `update(dt, calm)` runs them without allocating.
 *
 * Unreal: the rows are DT_SetPlacements like any set; the sign a material instance with a
 * flicker curve, the steam a Niagara emitter at the socket, the watchers decals (DT_Glows).
 */

/** The sign's stutter: a dark, m normal, z a surge (as the flicker scare's patterns). */
const SIGN_PATTERN = 'mmmmammmmmmmmamammmmmmmmmmmmaaammmmmmmmmmmmmmmmmmmammmmmmmmmmmm';
const SIGN_RATE = 9;
const SIGN_ON = 1.5;
/** How often the watchers' screens re-roll (Hz) and how many quads a step. */
const WATCH_STEP = 6;
const WATCH_PER_STEP = 5;
const STEAM = { puffs: 9, life: 4.2, rise: 0.62, size0: 0.22, size1: 1.05, bright: 0.34, lean: [0.1, 0.04] as [number, number] };

export interface CityLifeOptions {
  /** Night: the sign burns, the glows at full strength. Day: dead tubes, the glows at `dayGlow`. */
  night: boolean;
  /** The watchers' strength by day (of the data opacity). */
  dayGlow?: number;
  own: <T extends THREE.Material>(m: T) => T;
}

/** A set's rows bucketed into square cells of `cell` m by pivot; `keep` filters. */
export function lifeCells(rows: readonly SetPlacement[], cell: number, keep?: (p: SetPlacement) => boolean): Set<number>[] {
  const cells = new Map<string, Set<number>>();
  for (let i = 0; i < rows.length; i++) {
    if (keep && !keep(rows[i])) continue;
    const key = cellOf(rows[i].pos[0], rows[i].pos[2], cell);
    let list = cells.get(key);
    if (!list) cells.set(key, (list = new Set()));
    list.add(i);
  }
  return [...cells.values()];
}

export class CityLife {
  private readonly steady: THREE.MeshLambertMaterial;
  private readonly flick: THREE.MeshLambertMaterial;
  private readonly plumes: SteamPlume[] = [];
  private readonly steamAt: THREE.Vector3[] = [];
  private watchers: GlowMesh | null = null;
  /** Every glow mesh of the layer (a scene hides them with its culler if it wants). */
  glows: Map<string, GlowMesh> = new Map();
  private t = 0;
  private step = 0;
  private seed = 0x5eed1e;
  private signOn = false;

  constructor(private readonly o: CityLifeOptions) {
    const tube = o.night ? '#ff5a3c' : '#000000';
    this.steady = o.own(createPS1Material({ color: o.night ? '#000000' : '#8c8478', emissive: tube, noSnap: true }));
    this.steady.emissiveIntensity = o.night ? SIGN_ON : 0;
    this.flick = o.own(clonePS1(this.steady));
    this.signOn = o.night;
  }

  /** placeSet's `emit` for the layer's rows. */
  readonly emit = (p: SetPlacement): THREE.MeshLambertMaterial | undefined => (p.emit === 'sign' ? this.steady : undefined);

  /** placeSet's `each`: the sign's stuttering letters, the grates' sockets. */
  readonly take = (p: SetPlacement, parts: PropParts): void => {
    if (p.emit === 'sign') {
      for (const e of parts.emits) {
        if (!e.name.startsWith('emit_flicker')) continue;
        if (this.steady.emissiveMap && !this.flick.emissiveMap) this.flick.emissiveMap = this.steady.emissiveMap;
        if (this.steady.map && !this.flick.map) this.flick.map = this.steady.map;
        e.material = this.flick;
      }
      // by day the dead tubes show as what they are: pale glass letters on the box
      if (!this.o.night && this.steady.emissiveMap) this.steady.map = this.flick.map = this.steady.emissiveMap;
    }
    if (p.tag === 'life_steam') {
      const s = parts.sockets.get('Steam');
      if (s) this.steamAt.push(s);
    }
  };

  /** Build what moves (after the rows are laid). Load time. */
  finish(
    scene: THREE.Scene,
    glows: readonly GlowDef[],
    ownGeometry: (mesh: THREE.Mesh, geo: THREE.BufferGeometry) => void,
    texture: (id: string) => THREE.Texture,
  ): void {
    this.glows = buildGlowMeshes(scene, glows, this.o.night ? 'night' : 'day', this.o.own, ownGeometry, texture);
    this.watchers = this.glows.get('watchers') ?? null;
    if (!this.o.night) for (const g of this.glows.values()) g.mat.opacity = g.base * (this.o.dayGlow ?? 0.5);
    for (const at of this.steamAt) {
      const p = new SteamPlume(at, STEAM, this.o.night ? '#8f9aa0' : '#c9cdca');
      p.level = 1;
      this.o.own(p.material);
      scene.add(p.mesh);
      this.plumes.push(p);
    }
  }

  private rnd(): number {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s;
    return ((s >>> 0) % 4096) / 4096;
  }

  /** Per frame (no allocation). `calm`: REDUCE FLASHING. */
  update(dt: number, calm: boolean): void {
    this.t += dt;
    for (let i = 0; i < this.plumes.length; i++) this.plumes[i].update(dt);
    if (this.signOn) {
      let k: number;
      if (calm) k = 0.78 + 0.22 * Math.sin(this.t * 0.9);
      else {
        const ch = SIGN_PATTERN.charCodeAt(Math.floor(this.t * SIGN_RATE) % SIGN_PATTERN.length);
        k = ch === 97 ? 0.04 : ch === 122 ? 1.3 : 1;
      }
      this.flick.emissiveIntensity = SIGN_ON * k;
    }
    const w = this.watchers;
    if (w && !calm) {
      const step = Math.floor(this.t * WATCH_STEP);
      if (step !== this.step) {
        this.step = step;
        const n = w.level.length;
        for (let j = 0; j < WATCH_PER_STEP; j++) setGlowQuad(w, Math.floor(this.rnd() * n) % n, 0.72 + 0.28 * this.rnd());
        flushGlow(w);
      }
    }
  }
}
