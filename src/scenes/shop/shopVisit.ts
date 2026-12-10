import * as THREE from 'three';
import { BaseScene } from '../../core/BaseScene';
import type { CastMemberDef } from '../../data/schema';
import { createPS1Material } from '../../rendering/ps1Material';
import { createGlowMaterial } from '../../assets/placeholderModels';
import { POOL_GAIN } from '../../rendering/lighting';
import { MAIN_STREET_TO_SHOP } from '../blocks/mainStreet';
import { bakeCharacterLight } from '../shared/characterLight';
import { FaceExpressions, faceAssetIds } from '../shared/faceExpressions';
import type { PropParts } from '../../core/props';

/**
 * Okoye's shop on a return visit (Act 2: 2.3 in the evening, 2.5b the morning after the call).
 * The same room and window as 1.2 (okoyeShop.ts), built the same way, with one fixed time of day
 * instead of 1.2's day-to-dusk:
 *  - the set (sets.json okoye_shop) with its emit slots (`glass` reading the kit atlas as its
 *    emissive mask, `tube`, `radio` (off: he does not play it on these visits), `dead_glass`,
 *    `lamp`, `scope` (a scene's own material: the tuning scope's canvas in 2.3, a dark tube in 2.5b));
 *  - Main Street through the window (sets.json main_street moved into the shop's frame, cut to the
 *    window's view, no colliders), baked with the street's daylight and darkened to `evening`
 *    (0 day .. 1 the blue hour: its batches' bake gain and colour; the sodium lamps lit with it);
 *  - Okoye from the scene's cast row (mark, fill rig), his idle, his face expressions, his chest
 *    and back screens turned well down.
 * Lights, sounds and marks are the scene's own rows (scenes.json 2_3 / 2_5b).
 *
 * Unreal: the 1.2 level (L_OkoyeShop) with the scene's own lighting scenario.
 */

export const SHOP_SET = 'okoye_shop';
/** The street rows that stay out of the window's view (as 1.2). */
const STREET_WITHIN = { minX: -16, maxX: 16, minZ: 3.8, maxZ: 26 };
const STREET_SKIP = new Set(['okoye_repair', 'street_bin_okoye']);
const STREET_SKY = new THREE.Color(0.5, 0.53, 0.57);
const STREET_EVENING_TINT = new THREE.Color(0.46, 0.62, 1.0);
const STREET_EVENING_GAIN = 0.3;
const SODIUM = new THREE.Color(1.0, 0.62, 0.25);
const GLASS_DAY = new THREE.Color('#aab2b6');
const GLASS_EVENING = new THREE.Color('#26324e');
const OKOYE_SCREEN = { gain: 0.65, tint: '#b4b8b4' };

/** The assets every shop visit needs (the scene adds its own). */
export function shopVisitAssets(scene: { setAssetsOf(...ids: string[]): string[] }): string[] {
  return [...scene.setAssetsOf(SHOP_SET, 'main_street'), 'model.prop.scope_knob', 'model.prop.scope_gain_knob', 'model.okoye', 'amb.shop.hum', 'amb.shop.street', 'sfx.shop.set_down', ...faceAssetIds('okoye')];
}

export abstract class ShopVisit extends BaseScene {
  /** setAssets for shopVisitAssets (protected on BaseScene). */
  setAssetsOf(...ids: string[]): string[] {
    return this.setAssets(...ids);
  }

  protected okoye!: THREE.Object3D;
  protected okoyeFace: FaceExpressions | null = null;
  protected readonly okoyeKey = { value: 1 };
  protected knob: THREE.Object3D | null = null;
  /** The scope's GAIN knob (SOCKET_Gain): the tuning minigame's second control. */
  protected gainKnob: THREE.Object3D | null = null;
  protected glassMat!: THREE.MeshLambertMaterial;
  protected lampMat!: THREE.MeshLambertMaterial;
  protected placed = new Map<string, PropParts>();
  private bakingStreet = false;
  private lampAt: readonly number[] = [0, 0, 0];

  protected get okoyeCast(): CastMemberDef {
    return this.castMember('okoye') ?? { model: 'model.okoye' };
  }

  /** The shop kit's atlas (T_OkoyeShop_D), from the door's cached model (null with a placeholder). */
  private kitAtlas(): THREE.Texture | null {
    let atlas: THREE.Texture | null = null;
    this.ctx.assets.getModel('model.prop.shop_front_door').traverse((o) => {
      const m = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.MeshLambertMaterial) : null;
      if (!atlas && m && !Array.isArray(m) && m.map && !o.name.startsWith('emit_')) atlas = m.map;
    });
    return atlas;
  }

  /**
   * Build the visit: the street (`evening` 0 day .. 1 blue hour), the shop with `scopeMat` on its
   * tube, the scene's lights (returned by id), Okoye. Call in load(); flushProps() after.
   */
  protected buildShop(evening: number, scopeMat: THREE.MeshLambertMaterial): Map<string, THREE.Light> {
    const lights = this.addLights(this.def.lights);
    this.lampAt = this.setPos(SHOP_SET, 'bench_lamp');

    // the street through the window, darkened to the hour
    const sodium = this.own(createPS1Material({ color: '#000000', emissive: '#000000', noSnap: true }));
    sodium.emissive.copy(SODIUM).multiplyScalar(evening);
    this.bakingStreet = true;
    this.placeSet('main_street', {
      ...MAIN_STREET_TO_SHOP,
      within: STREET_WITHIN,
      collide: false,
      filter: (p) => !p.name || !STREET_SKIP.has(p.name),
      emit: { lamp: sodium },
    });
    const batches = this.flushProps();
    this.bakingStreet = false;
    const gain = 1 + (STREET_EVENING_GAIN - 1) * evening;
    for (const b of batches) {
      const m = b.material as THREE.MeshLambertMaterial;
      const g = m.userData.ps1BakeGain as { value: number } | undefined;
      if (g) g.value = gain;
      if (m.isMeshLambertMaterial) m.color.setRGB(1, 1, 1).lerp(STREET_EVENING_TINT, evening);
    }
    const street = lights.get('street_lamp') as THREE.PointLight | undefined;
    if (street) street.intensity *= evening;
    if (evening > 0) {
      // the sodium pool under the lamp across the road
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 5.2), this.own(createGlowMaterial('#ffb050', 0.62 * POOL_GAIN * evening, false, 'radial')));
      this.ownGeometry(pool, pool.geometry);
      pool.rotation.x = -Math.PI / 2;
      const head = this.lightDef('street_lamp').pos ?? [0, 0, 0];
      pool.position.set(head[0], 0.012, head[2] + 0.9);
      this.scene.add(pool);
    }

    // the shop
    this.glassMat = this.own(createPS1Material({ color: '#000000', emissive: '#aab2b6', transparent: true, opacity: 0.3 }));
    this.glassMat.emissive.copy(GLASS_DAY).lerp(GLASS_EVENING, evening);
    const atlas = this.kitAtlas();
    if (atlas) {
      this.glassMat.emissiveMap = atlas;
      this.glassMat.needsUpdate = true;
    }
    const tube = this.own(createPS1Material({ color: '#000000', emissive: '#d4e0d4', noSnap: true }));
    this.lampMat = this.own(createPS1Material({ color: '#000000', emissive: '#ffd49a', noSnap: true }));
    const radio = this.own(createPS1Material({ color: '#000000', emissive: '#000000' }));
    const deadGlass = this.own(createPS1Material({ color: '#000000', emissive: '#4a5250' }));
    this.placed = this.placeSet(SHOP_SET, { emit: { glass: this.glassMat, tube, radio, dead_glass: deadGlass, lamp: this.lampMat, scope: scopeMat } });
    const lamp = lights.get('lamp');
    const lp = this.placed.get('bench_lamp')?.sockets.get('Light');
    if (lamp && lp) lamp.position.copy(lp);
    const dial = this.placed.get('scope')?.sockets.get('Dial');
    if (dial) this.knob = this.addModel('model.prop.scope_knob', [dial.x, dial.y, dial.z], 0);
    const gainAt = this.placed.get('scope')?.sockets.get('Gain');
    if (gainAt) this.gainKnob = this.addModel('model.prop.scope_gain_knob', [gainAt.x, gainAt.y, gainAt.z], 0);

    // Okoye
    const mark = this.mark(this.okoyeCast.mark ?? 'okoye');
    this.okoye = this.addModel(this.okoyeCast.model, mark.pos, mark.yaw, { collide: true, name: 'okoye' });
    this.playIdle(this.okoye);
    bakeCharacterLight(this.okoye, this.characterLight(this.okoyeCast.light ?? 'okoye'), (m, g) => this.ownGeometry(m, g), (m) => this.own(m), this.okoyeKey);
    this.okoyeFace = FaceExpressions.for(this.okoye, this.ctx.assets, { inPlace: true });
    this.okoye.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.name === 'screen_front' || m.name === 'screen_back')) this.liveScreen(m, undefined, OKOYE_SCREEN.gain, OKOYE_SCREEN.tint);
    });
    return lights;
  }

  /** The shop's beds (scenes.json `sounds` hum and street: the street through the glass, occluded). */
  protected startBeds(hum: number, street: number): void {
    this.playSound('hum', { volume: hum, noCaption: true });
    const s = this.playSound('street', { volume: street, noCaption: true, occlusion: true });
    s.setOcclusion(1, 0);
  }

  /** Baked light as 1.2: the street's daylight sky; in the shop the window's pool and the bench lamp's. */
  protected prelight(x: number, y: number, z: number, _nx: number, ny: number, nz: number, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    if (this.bakingStreet) {
      const sky = 0.62 + 0.38 * Math.max(0, ny) - 0.18 * Math.max(0, -ny);
      const low = y < 2.5 ? 0.88 + 0.12 * (y / 2.5) : 1;
      return out.set(STREET_SKY.r * sky * low, STREET_SKY.g * sky * low, STREET_SKY.b * sky * low);
    }
    const toWin = Math.max(0, nz * 0.7 + ny * 0.5);
    const dz = 3.5 - z;
    if (dz > -0.3 && x > -2.9 && x < 2.4) {
      const fall = Math.max(0, 1 - dz / 4.2) * toWin * (y < 2.4 ? 1 : 0.4);
      out.set(0.08 * fall, 0.09 * fall, 0.1 * fall);
    }
    const lx = x - this.lampAt[0] - 0.25;
    const ly = y - 0.95;
    const lz = z - this.lampAt[2];
    const d2 = lx * lx + ly * ly * 2 + lz * lz;
    if (d2 < 0.9) {
      const k = (1 - d2 / 0.9) * 0.1 * Math.max(0.2, ny);
      out.x += k;
      out.y += k * 0.72;
      out.z += k * 0.42;
    }
    return out;
  }
}
