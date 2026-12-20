import * as THREE from 'three';
import { createGlowMaterial } from '../../assets/placeholderModels';

/**
 * P.1's siege seen, not captioned: the landing's light round the barricaded front door (Phase 8
 * P.1 rebuild, the owner: "not scary at all"). The flat is candle-dark; outside the door the
 * stairwell is lit, so the door is drawn in lines of cold light where it does not meet its frame:
 *  - `top`: a thin streak along the head of the frame, over the door;
 *  - `latch`: a thin streak down the latch side, from the chest's top to the head; it widens
 *    as the door is forced in against its chain (open(): the gap the fingers come through);
 *  - `sweep`: a soft hot spot that travels along the latch gap and the head: something moving
 *    on the landing in front of the light (or a torch held to the crack). It slows and stops
 *    when whatever it is stands at their door (`stand`), and it is what dips the lines.
 * Placed in the door's frame (world: the jamb at the latch edge, the head), never on the slab,
 * so the lines stay put while the slab swings. Additive glow quads (createGlowMaterial: 'streak'
 * and 'radial'), three draw calls, allocation-free per frame.
 * Unreal: three emissive cards on BP_FrontDoor's frame (M_DoorGap), their intensity and the
 * hot spot's position driven by the level blueprint's siege curve.
 */
export interface DoorGapFrame {
  /** The jamb's face toward the room (world x of the plane the lines sit in). */
  x: number;
  /** Hinge z and latch z of the opening (world), and the head's height. */
  hingeZ: number;
  latchZ: number;
  head: number;
  /** The lowest the latch line shows (the barricade's top on that side). */
  low: number;
}

const LINE_W = 0.018;

export class DoorGap {
  private readonly top: THREE.Mesh;
  private readonly latch: THREE.Mesh;
  private readonly spot: THREE.Mesh;
  private readonly topMat: THREE.MeshLambertMaterial;
  private readonly latchMat: THREE.MeshLambertMaterial;
  private readonly spotMat: THREE.MeshLambertMaterial;
  private readonly f: DoorGapFrame;
  /** The hot spot's place along the path (0 latch foot .. 1 the head's far end) and its speed. */
  private along = 0.3;
  private dir = 1;
  /** 0..1: how much of the landing's light is in the gap now (the scene's level). */
  level = 0;
  /** 0..1: something stands in front of the light (the lines dip, the spot stops on the latch). */
  stand = 0;
  /** Degrees the door is forced in (the latch line widens with it). */
  openDeg = 0;

  constructor(parent: THREE.Object3D, frame: DoorGapFrame, color: THREE.ColorRepresentation, own: <T extends THREE.Material>(m: T) => T) {
    this.f = frame;
    this.topMat = own(createGlowMaterial(color, 0, false, 'streak'));
    this.latchMat = own(createGlowMaterial(color, 0, false, 'streak'));
    this.spotMat = own(createGlowMaterial(color, 0, false, 'radial'));
    const len = frame.latchZ - frame.hingeZ;
    // the head: a streak lies along its quad's y, so the quad is turned a quarter about its normal
    this.top = new THREE.Mesh(new THREE.PlaneGeometry(LINE_W, len), this.topMat);
    this.top.rotation.set(0, -Math.PI / 2, Math.PI / 2, 'YXZ');
    this.top.position.set(frame.x, frame.head - 0.01, (frame.hingeZ + frame.latchZ) / 2);
    const h = frame.head - frame.low;
    this.latch = new THREE.Mesh(new THREE.PlaneGeometry(1, h), this.latchMat);
    this.latch.rotation.set(0, -Math.PI / 2, 0);
    this.latch.position.set(frame.x, frame.low + h / 2, frame.latchZ - 0.01);
    this.latch.scale.x = LINE_W;
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), this.spotMat);
    this.spot.rotation.set(0, -Math.PI / 2, 0);
    for (const m of [this.top, this.latch, this.spot]) {
      m.renderOrder = 3;
      m.userData.noShadow = true;
      m.castShadow = false;
      parent.add(m);
    }
    this.place();
  }

  set visible(on: boolean) {
    this.top.visible = this.latch.visible = this.spot.visible = on;
  }

  /** The hot spot's place on the path: up the latch gap (0..0.5), then along the head (0.5..1). */
  private place(): void {
    const f = this.f;
    const a = this.along;
    if (a < 0.5) {
      const u = a / 0.5;
      this.spot.position.set(f.x - 0.005, f.low + (f.head - f.low) * u, f.latchZ - 0.02);
    } else {
      const u = (a - 0.5) / 0.5;
      this.spot.position.set(f.x - 0.005, f.head - 0.02, f.latchZ - (f.latchZ - f.hingeZ) * u);
    }
  }

  /** Each frame: `t` the scene's clock (s), `calm` REDUCE FLASHING. */
  update(dt: number, t: number, calm: boolean): void {
    const lv = this.level;
    // the landing's light is never steady: a slow breathing and, unless calm, a fluorescent tick
    const breathe = 0.78 + 0.22 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1.1);
    const tick = calm ? 1 : Math.floor(t * 13) % 17 === 0 ? 0.45 : 1;
    // what stands at the door takes most of it
    const block = 1 - 0.72 * this.stand;
    // the spot wanders the gap, slowing as something comes to stand in it (it stops on the latch, chest high)
    const speed = 0.11 * (1 - this.stand);
    this.along += this.dir * speed * dt;
    if (this.along > 0.95) this.dir = -1;
    else if (this.along < 0.12) this.dir = 1;
    if (this.stand > 0) this.along += (0.32 - this.along) * Math.min(1, dt * 2 * this.stand);
    this.place();
    // forced in against the chain, the latch gap widens and floods: the line grows to a wedge
    const open = Math.max(0, this.openDeg);
    this.latch.scale.x = LINE_W + 0.0045 * open;
    this.latchMat.opacity = lv * breathe * tick * block * (0.55 + 0.06 * open);
    this.topMat.opacity = lv * breathe * tick * block * 0.42;
    this.spotMat.opacity = lv * tick * (0.32 + 0.25 * this.stand) * (0.75 + 0.25 * breathe);
  }
}
