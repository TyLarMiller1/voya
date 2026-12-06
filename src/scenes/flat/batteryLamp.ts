import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';
import { createGlowMaterial } from '../../assets/placeholderModels';

/**
 * The battery lamp on the small TV young Leah carries in P.1 (split out of p1.ts): a strip on
 * the set's front panel under the dials, in the BATT window painted on SM_PortableTV, with a
 * soft halo round it so it reads at 320x240 (several pixels in the first-person hold).
 *
 * States (TvBattery's level, flat/tvBattery.ts): green while all is well (muted, so it never
 * outshouts the screens: ART r4 #11); amber, blinking at `blinkLow` Hz, once the battery is
 * low; red, blinking at `blinkEmpty` Hz, below 45 % of `low`; off at 0. REDUCE FLASHING: a
 * slow smooth pulse instead of the on/off blink (never dark). `held` 0 (the scare's silence:
 * her own set black for a breath) puts it out with the screen.
 * Allocation-free per frame. Unreal: an emissive material instance on the set's lamp
 * (M_BatteryLamp: Colour, Blink, Halo) driven from the TvBattery component.
 */
/** The lamp: a strip on the front panel (SM_PortableTV frame: +z front, +y up, m). */
const LED_AT: [number, number, number] = [0.066, 0.056, 0.0772];
const LED_SIZE: [number, number] = [0.034, 0.011];
/** The halo's opacity: faint while all is well, stronger once the lamp warns (low / empty). */
const HALO_OK = 0.24;
const HALO_WARN = 0.5;
/** Its colours: muted green; amber and red are the alarm. */
const GREEN = new THREE.Color('#58b84e');
const AMBER = new THREE.Color('#ffb02a');
const RED = new THREE.Color('#ff2a14');
const DIM = new THREE.Color('#3a0804');
const OFF = new THREE.Color('#000000');

export interface LampRates {
  /** Blink rate (Hz) when low; and near empty (both well under 3 Hz). */
  blinkLow: number;
  blinkEmpty: number;
}

export class BatteryLamp {
  /** The strip's material (its emissive is the lamp's colour now: the smoke reads it). */
  readonly led: THREE.MeshLambertMaterial;
  readonly halo: THREE.MeshLambertMaterial;

  /** Build the lamp on `tv` (its materials through the scene's `own`, so the scene frees them). */
  constructor(tv: THREE.Object3D, own: <T extends THREE.Material>(m: T) => T, private readonly rates: LampRates) {
    this.led = own(createPS1Material({ color: '#000000', emissive: '#58b84e', noSnap: true }));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(LED_SIZE[0], LED_SIZE[1], 0.003), this.led);
    strip.position.set(...LED_AT);
    tv.add(strip);
    this.halo = own(createGlowMaterial('#58b84e', HALO_OK, false, 'radial'));
    // a tight halo, a little past the strip: it reads at 320x240 without becoming a green blob
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(LED_SIZE[0] * 1.8, LED_SIZE[1] * 2.8), this.halo);
    halo.position.set(LED_AT[0], LED_AT[1], LED_AT[2] + 0.003);
    halo.renderOrder = 4;
    tv.add(halo);
  }

  /**
   * The lamp now: `level` 0..1, `low` the battery's low mark (TvBattery def.low), `isLow` the
   * battery's own verdict, `t` game time (s), `calm` REDUCE FLASHING, `held` 0 or 1.
   */
  update(level: number, low: number, isLow: boolean, t: number, calm: boolean, held: number): void {
    const led = this.led;
    let on = 1;
    let haloK = HALO_WARN;
    if (level <= 0) {
      led.emissive.copy(OFF);
      on = 0;
    } else if (level < low * 0.45) {
      on = calm ? 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * 0.6) : Math.floor(t * this.rates.blinkEmpty * 2) % 2 ? 1 : 0;
      led.emissive.copy(DIM).lerp(RED, on);
    } else if (isLow) {
      on = calm ? 0.75 + 0.25 * Math.sin(t * Math.PI * 2 * 0.5) : Math.floor(t * this.rates.blinkLow * 2) % 2 ? 1 : 0.12;
      led.emissive.copy(AMBER).multiplyScalar(on);
    } else {
      led.emissive.copy(GREEN);
      haloK = HALO_OK;
    }
    this.halo.emissive.copy(led.emissive);
    this.halo.opacity = haloK * on * held;
    if (held === 0) led.emissive.setScalar(0);
  }
}
