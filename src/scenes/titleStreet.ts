import * as THREE from 'three';
import { BaseScene } from '../core/BaseScene';
import type { GameContext } from '../core/Game';
import type { AudioHandle } from '../audio/AudioSystem';
import { createPS1Material } from '../rendering/ps1Material';
import { setFigureGlow } from '../assets/placeholderModels';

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
 * Composition (titleView, ART r3 #13): a low camera (1.3 m) on the south kerb, tilted up
 * so the dawn sky carries the logo; the road runs off into the fog left of centre; the
 * whole lightbox (OKOYE'S REPAI) and the figure in its pool sit in the right third, clear
 * of the right edge and of the slogan at 4:3 (the view is always letterboxed to 4:3, so
 * 16:9 windows frame it the same).
 *
 * Frame: mainStreet.ts (three.js, metres, +Y up, -Z north). Lights: the dawn sky
 * (hemisphere) over the scenes.json ambient, the lamp over the figure, the lightbox: four.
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
const SIGN_LIGHT = 2.4;

export default class TitleStreet extends BaseScene {
  readonly assets = [...this.setAssets('main_street'), 'model.figure', 'amb.rain.distant', 'amb.street.wind', 'sfx.buzz.tube', 'sfx.static.suit'];

  private ownMats: THREE.Material[] = [];
  private rain: THREE.Mesh[] = [];
  private rainBase = 0;
  private t = 0;
  private signMat!: THREE.MeshLambertMaterial;
  private signLight: THREE.PointLight | null = null;
  private dipAt = 0;
  private dipLeft = 0;
  private dipDepth = 0;
  private sounds: AudioHandle[] = [];
  /** The figure: scenes.json title_main mark `figure` (under Okoye's lightbox, on the north footway, turned to the camera down the street). */
  private readonly fig = this.mark('figure');
  private readonly figPos = new THREE.Vector3(this.fig.pos[0], 1.3, this.fig.pos[2]);
  private readonly signPos = new THREE.Vector3();

  constructor(ctx: GameContext) {
    super('title_main', ctx);
  }

  async load(_ctx: GameContext): Promise<void> {
    // dawn: a cold blue-grey sky, the street still in the lamps' last sodium
    const sky = new THREE.HemisphereLight('#6a7c8c', '#241f1c', 0.7);
    this.scene.add(sky);

    this.signMat = createPS1Material({ color: '#000000', emissive: '#ffd2a0', noSnap: true });
    this.signMat.emissiveIntensity = SIGN_GLOW;
    const lampMat = createPS1Material({ color: '#000000', emissive: '#ffb25a', noSnap: true });
    lampMat.emissiveIntensity = 1.0;
    this.ownMats.push(this.signMat, lampMat);

    // the block's rows whose pivot the camera can see (sets.json main_street), no colliders: the
    // lightbox and the three lit lamps' lenses glow, the others are dark
    this.placeSet('main_street', {
      within: VIEW,
      collide: false,
      emit: (p) => (p.emit === 'sign' ? this.signMat : p.emit === 'lamp' && LIT_LAMPS.has(`${p.pos[0]},${p.pos[2]}`) ? lampMat : undefined),
      each: (p, parts) => {
        if (p.emit === 'lamp') {
          const s = parts.sockets.get('Light');
          const [x, , z] = p.pos;
          // the lamp over the figure throws its pool; the others are only their lenses (four lights at most)
          if (LIT_LAMPS.has(`${x},${z}`) && s && x > 20 && z < -50) this.addPointLight([s.x, s.y - 0.4, s.z], '#ffa24a', 3.2, 11);
        } else if (p.name === 'okoye_repair') {
          const s = parts.sockets.get('Sign');
          if (s) {
            this.signPos.copy(s);
            this.signLight = this.addPointLight([s.x, s.y - 0.6, s.z + 1.2], '#ffb06a', SIGN_LIGHT, 7);
          }
        }
      },
    });
    this.flushProps();

    // the figure: no idle, ever
    this.addModel('model.figure', this.fig.pos, this.fig.yaw).name = 'figure_title';

    this.buildRain();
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
    this.ownMats.push(mat);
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
    setFigureGlow(0.3);
    const audio = ctx.audio;
    audio.setReverb('street');
    audio.setRoomTone(0.3, 0.5);
    this.sounds = [
      audio.play('amb.rain.distant', { loop: true, volume: 0.17, noCaption: true, fadeIn: 2.5, offset: 1.3 }),
      audio.play('amb.street.wind', { loop: true, volume: 0.07, noCaption: true, fadeIn: 3, offset: 4.1 }),
      audio.play('sfx.buzz.tube', { loop: true, volume: 0.025, position: this.signPos, refDistance: 2, noCaption: true, fadeIn: 2 }),
      audio.play('sfx.static.suit', { loop: true, volume: 0.035, position: this.figPos, refDistance: 1, rolloff: 0, noCaption: true, fadeIn: 4, offset: 2.2 }),
    ];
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
    if (this.signLight) this.signLight.intensity = SIGN_LIGHT * k;
  }

  exit(ctx: GameContext): void {
    for (const s of this.sounds) s.stop(0.6);
    this.sounds = [];
    ctx.audio.setRoomTone(1, 0.5);
    setFigureGlow(0);
  }

  dispose(): void {
    super.dispose();
    for (const m of this.ownMats) m.dispose();
    this.ownMats = [];
    this.rain = [];
  }
}

function fract(v: number): number {
  return v - Math.floor(v);
}
