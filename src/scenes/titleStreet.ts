import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createPS1Material } from '../rendering/ps1Material';
import { createGlowMaterial, setFigureGlow } from '../assets/placeholderModels';
import { glowQuads } from '../rendering/lighting';
import { placeMainStreet } from './blocks/mainStreet';

/**
 * "title_main": the title card's key art (scenes.json `titleBackdrop`, framed by its
 * `titleView`). Main Street before dawn, in the block the demo walks by day (1.1b's
 * placement table, sets.json main_street, the part a camera low at the south kerb looking
 * west down the street can see): the road running off into the fog, rain coming down
 * through the last of the street lamps' sodium, and on the right third Okoye's lightbox
 * still on with its dead R and, under it in the lamp's pool, a suited figure standing
 * too still, turned to the camera, its chest screen snowing. Never played: not in scenes.json `order`, no colliders, no
 * triggers; PRESS START starts a new game (the first scene of the demo), never this.
 *
 * Slow life while the card is up (Game calls updateBackdrop(dt) in state 'menu' for a
 * scene entered as the backdrop): the rain falls (two stacked sheets of streaks sharing
 * one geometry, moved, never rebuilt), the lightbox's tube buzzes and now and then dips
 * (steady with REDUCE FLASHING), the figure's screen crawls with the shared static. It
 * never moves. Sound under the card (AudioSystem plays the world at TITLE_BED_DB while
 * the state is 'menu'): rain on the street, a breath of wind, the tube's buzz at the
 * sign, the figure's static far off and faint. Levelled to sit under the test room's
 * bed row: BS.1770 at outputNode under the card, I -35.2 / M -34.8 / S -35.1 LUFS
 * (the same through a 180 Hz high-pass), peaks -25 dBFS.
 *
 * Composition (titleView; ART r3 #13, r4 #10, r6 #9, r8 #2: the key art read murky, the figure a
 * few pixels, then the sign's letters fought the logo and the slogan): a low camera (1.5 m) on the
 * south kerb about 11 m from the figure, a 43 degree lens, tilted well up so the upper two thirds
 * are the dark facades and the dawn sky: the logo and the slogan sit in calm dark with nothing
 * lettered behind them. The road runs off into the fog on the left, the street lamp's sodium pool
 * on it; Okoye's lightbox (OKOYE'S REPAI, legible) is the one warm accent, in the lower right
 * (x ~0.73-0.89, below the slogan's line and right of the menu column, with or without CONTINUE),
 * and under it the figure stands in the lightbox's warm pool on the wet footway (x ~0.71, head at
 * y ~0.69, feet above the tagline), a dark silhouette against the pool, its chest screen snowing,
 * the lamp behind it putting a rim on its shoulder.
 * The wet street carries the light toward the camera: the lightbox's and the lamp's reflections
 * are streaks on the footway and the road (scenes.json `glows`: sign_pool, lamp_pool, sign_wet,
 * lamp_wet; the sign's dip dims its pool and reflections with it). The view is always
 * letterboxed to 4:3, so 16:9 windows frame it the same; smoke titleKeyArt projects the figure
 * and the sign into the view.
 *
 * Frame: mainStreet.ts (three.js, metres, +Y up, -Z north). Lights (scenes.json title_main
 * `lights`): the dawn sky (hemisphere) over the scenes.json ambient, the lamp behind the figure
 * (at the Light socket of row lamp_title), the lightbox (at okoye_repair's Sign socket): four.
 *
 * Unreal: a small title level (or a streaming sublevel of the Main Street level) with
 * a CineCamera at titleView, a Niagara rain sheet, the lightbox's emissive driven by a
 * curve (flicker off with the reduce-flashing setting), the figure an SK_ with no
 * animation; the beds as ambient sounds through the UI-title mix (TITLE_BED_DB).
 */


/**
 * What the camera can see (rows of the block whose pivot falls inside): the near half of Main.
 * East of x 46 is behind the camera (the block's far rows run on to x 68.5 for 1.1b).
 */
const VIEW = { minX: 6, maxX: 46, minZ: -66, maxZ: -38 };
/** Lamps lit at dawn (their heads): x on the north (z -50.8) and south (z -43.2) footways. */
const LIT_LAMPS = new Set(['27.6,-50.8', '16,-50.8', '37,-43.2']);

/** Rain: streaks in a box in front of the camera; two sheets, one above the other, fall and wrap. */
const RAIN_N = 260;
const RAIN_H = 9;
const RAIN_SPEED = 7.5;
const RAIN_DRIFT = 0.9;

/** The lightbox: steady glow, and the schedule of its buzzing dips (seconds between, and how long). */
const SIGN_GLOW = 0.95;

export default class TitleStreet extends BaseScene {
  readonly assets = [...this.setAssets('main_street'), 'model.figure', 'amb.rain.distant', 'amb.street.wind', 'sfx.buzz.tube', 'sfx.static.suit'];

  private rain: THREE.Mesh[] = [];
  private rainBase = 0;
  private t = 0;
  private signMat!: THREE.MeshLambertMaterial;
  private signLight: THREE.Light | null = null;
  /** The lightbox's light at rest (scenes.json title_main light 'sign'). */
  private readonly signPower = this.lightDef('sign').intensity;
  private dipAt = 0;
  private dipLeft = 0;
  private dipDepth = 0;
  /** The figure: scenes.json title_main mark `figure` (under Okoye's lightbox, on the north footway, turned to the camera down the street). */
  private readonly fig = this.mark('figure');
  private readonly figPos = new THREE.Vector3(this.fig.pos[0], 1.3, this.fig.pos[2]);
  private readonly signPos = new THREE.Vector3();
  /** The figure model (its baked glow is its own: setFigureGlow(model, k)). */
  private figure: THREE.Object3D | null = null;
  /** The sign's pool and reflections: their materials and rest opacities (they dip with the tube). */
  private signGlows: { mat: THREE.MeshLambertMaterial; base: number }[] = [];

  constructor(ctx: GameContext) {
    super('title_main', ctx);
  }

  async load(_ctx: GameContext): Promise<void> {
    // dawn: a cold blue-grey sky, the street still in the lamps' last sodium (scenes.json light 'sky')
    this.addLights(this.def.lights, { only: ['sky'] });

    this.signMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffd2a0', noSnap: true }));
    this.signMat.emissiveIntensity = SIGN_GLOW;
    const lampMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffb25a', noSnap: true }));
    lampMat.emissiveIntensity = 1.0;

    // the block's rows whose pivot the camera can see (sets.json main_street), no colliders: the
    // lightbox and the three lit lamps' lenses glow, the others are dark; the lamp over the figure
    // throws its pool and the lightbox its spill (their socket lights), the others are only lenses
    const lights = new Map<string, THREE.Light>();
    const placed = placeMainStreet(this, {
      within: VIEW,
      collide: false,
      sign: this.signMat,
      lamp: (p) => (LIT_LAMPS.has(`${p.pos[0]},${p.pos[2]}`) ? lampMat : undefined),
      lights: this.def.lights,
      lightsOut: lights,
    });
    this.flushProps();
    this.signLight = lights.get('sign') ?? null;
    const sign = placed.get('okoye_repair')?.sockets.get('Sign');
    if (sign) this.signPos.copy(sign);

    // the figure: no idle, ever
    this.figure = this.addModel('model.figure', this.fig.pos, this.fig.yaw);
    this.figure.name = 'figure_title';

    this.buildGlows();
    this.buildRain();
  }

  /**
   * The light on the wet street (scenes.json title_main `glows`): the pools under the lightbox and
   * the lamp, and their reflections smeared toward the camera. One additive decal mesh per glow.
   */
  private buildGlows(): void {
    const list = this.def.glows ?? [];
    this.signGlows = [];
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      const quads = glowQuads(g);
      if (!quads.length) continue;
      const mat = this.own(createGlowMaterial(g.color, g.opacity, false, g.falloff ?? 'radial'));
      mat.vertexColors = true;
      const geos: THREE.BufferGeometry[] = [];
      for (const q of quads) {
        const pg = new THREE.PlaneGeometry(q.w, q.h);
        pg.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(q.rx ?? 0, q.ry ?? 0, 0, 'YXZ')));
        pg.translate(q.pos[0], q.pos[1], q.pos[2]);
        pg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pg.getAttribute('position').count * 3).fill(q.c ?? 1), 3));
        geos.push(pg);
      }
      const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false)!;
      if (geo !== geos[0]) for (const pg of geos) pg.dispose();
      const mesh = new THREE.Mesh(geo, mat);
      this.ownGeometry(mesh, geo);
      mesh.name = `glow:${g.id}`;
      mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.scene.add(mesh);
      if (g.id.startsWith('sign')) this.signGlows.push({ mat, base: g.opacity });
    }
  }

  /** Thin vertical streaks, slightly slanted with the wind, in a box the camera looks through. */
  private buildRain(): void {
    const view = this.def.titleView;
    const cx = view ? view.pos[0] : 20;
    const cz = view ? view.pos[2] : -42;
    const lx = view ? view.look[0] - cx : 1;
    const lz = view ? view.look[2] - cz : -1;
    const len = Math.hypot(lx, lz) || 1;
    const fx = lx / len;
    const fz = lz / len;
    // a streak faces back along the view; its width runs across it
    const rx = -fz;
    const rz = fx;
    const pos = new Float32Array(RAIN_N * 4 * 3);
    const idx: number[] = [];
    let seed = 0x2545f491;
    const rnd = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) % 100000) / 100000;
    };
    for (let i = 0; i < RAIN_N; i++) {
      const d = 3.2 + rnd() * 16; // distance along the view
      const across = (rnd() - 0.5) * (0.9 * d + 2);
      const x = cx + fx * d + rx * across;
      const z = cz + fz * d + rz * across;
      const y = rnd() * RAIN_H;
      const l = 0.3 + rnd() * 0.3;
      const w = 0.002 + d * 0.0016; // about one 320x240 pixel wide at any distance (fov 40)
      const k = i * 12;
      // bottom-left, bottom-right, top-right, top-left; the top leans into the wind
      pos.set([x - rx * w, y, z - rz * w, x + rx * w, y, z + rz * w, x + rx * w + RAIN_DRIFT * 0.08, y + l, z + rz * w, x - rx * w + RAIN_DRIFT * 0.08, y + l, z - rz * w], k);
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = createPS1Material({ color: '#000000', emissive: '#8c9aa4', transparent: true, opacity: 0.26, side: THREE.DoubleSide, noSnap: true });
    mat.depthWrite = false;
    this.own(mat);
    for (let k = 0; k < 2; k++) {
      const m = new THREE.Mesh(geo, mat);
      m.name = 'rain';
      m.frustumCulled = false;
      m.renderOrder = 2;
      this.ownGeometry(m, geo);
      this.rain.push(m);
      this.scene.add(m);
    }
    this.rainBase = 0;
  }

  enter(ctx: GameContext, spawnId?: string): void {
    super.enter(ctx, spawnId);
    this.t = 0;
    this.dipAt = 2.5;
    this.dipLeft = 0;
    if (this.figure) setFigureGlow(this.figure, 0.45);
    // the beds (stopped as the scene exits: BaseScene.loop)
    this.loop('amb.rain.distant', { volume: 0.17, noCaption: true, fadeIn: 2.5, offset: 1.3 }, 0.6);
    this.loop('amb.street.wind', { volume: 0.07, noCaption: true, fadeIn: 3, offset: 4.1 }, 0.6);
    this.loop('sfx.buzz.tube', { volume: 0.025, position: this.signPos, refDistance: 2, noCaption: true, fadeIn: 2 }, 0.6);
    this.loop('sfx.static.suit', { volume: 0.035, position: this.figPos, refDistance: 1, rolloff: 0, noCaption: true, fadeIn: 4, offset: 2.2 }, 0.6);
    this.place(0);
  }

  /** The card's slow life (Game: state 'menu', this scene entered as the backdrop). */
  updateBackdrop(dt: number, ctx: GameContext): void {
    this.t += dt;
    this.place(dt);
    this.flicker(dt, ctx.settings.get('reduceFlashing'));
  }

  /** Played (a ?scene= jump): the same life. */
  update(dt: number, ctx: GameContext): void {
    this.updateBackdrop(dt, ctx);
  }

  private place(dt: number): void {
    this.rainBase -= RAIN_SPEED * dt;
    if (this.rainBase < -RAIN_H) this.rainBase += RAIN_H;
    for (let k = 0; k < this.rain.length; k++) {
      const m = this.rain[k];
      m.position.y = this.rainBase + k * RAIN_H;
      m.position.x = -this.rainBase * RAIN_DRIFT * 0.08;
    }
  }

  /** The lightbox: steady, and now and then a tube buzz dips it for a beat (never with REDUCE FLASHING). */
  private flicker(dt: number, reduce: boolean): void {
    let k = 1;
    if (!reduce) {
      if (this.dipLeft > 0) {
        this.dipLeft -= dt;
        // a ragged dip: two quick steps down and back
        k = this.dipLeft > 0.09 && this.dipLeft < 0.2 ? 1 - this.dipDepth * 0.5 : 1 - this.dipDepth;
        if (this.dipLeft <= 0) k = 1;
      } else if (this.t >= this.dipAt) {
        const r = fract(Math.sin(this.t * 12.9898) * 43758.5453);
        this.dipLeft = 0.14 + r * 0.22;
        this.dipDepth = 0.35 + r * 0.4;
        this.dipAt = this.t + 4 + r * 7;
      }
    }
    this.signMat.emissiveIntensity = SIGN_GLOW * k;
    if (this.signLight) this.signLight.intensity = this.signPower * k;
    for (let i = 0; i < this.signGlows.length; i++) this.signGlows[i].mat.opacity = this.signGlows[i].base * k;
  }

  exit(_ctx: GameContext): void {
    if (this.figure) setFigureGlow(this.figure, 0);
  }

  dispose(): void {
    super.dispose();
    this.rain = [];
  }
}

function fract(v: number): number {
  return v - Math.floor(v);
}
