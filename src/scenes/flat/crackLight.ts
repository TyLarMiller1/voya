import * as THREE from 'three';
import { createGlowMaterial } from '../../assets/placeholderModels';

/**
 * The light on the closet leaves' lips during P.1's hold (ART r6 #7: the leaves framed the crack
 * as two dead blue-black planes). Each leaf (SM_Flat_ClosetDoor / ...R: slab along local x
 * -w/2..w/2, the hinge at -w/2, the free edge at +w/2, 4 cm thick) gets two additive streaks
 * on its inner face, parented to the leaf so they swing with it:
 *  - `rim`: a thin warm line down the free edge, the hall's candlelight catching the crack's
 *    lips (the frame is framed, not blacked out); it gutters with the candles and dies with the
 *    hall candle in the scare's silence;
 *  - `lick`: a wider cold wash low on the same edge, her set's static flickering up the inside
 *    of the leaf from her lap (driven by the set's light, so it flickers, falters and goes black
 *    with it).
 * The leaves' own faces are lit by the set's real light (tessellated in build_flat.py so the
 * Gouraud falloff shows across them). Hidden outside the hold. Allocation-free per frame.
 * Unreal: two emissive decal / card components on BP_ClosetDoor's leaf (M_CrackRim, M_CrackLick),
 * their Intensity parameters driven by the hold's level blueprint.
 */
/** Rim and lick sizes on the leaf (m): width across the leaf, height, centre height. */
const RIM = { w: 0.014, h: 1.86, y: 0.98, inset: 0.006 };
const LICK = { w: 0.07, h: 0.7, y: 0.42, inset: 0.03 };
/** Half the leaf's thickness plus a hair, so the streaks sit on the inner face. */
const FACE = 0.0235;

export interface CrackLeaf {
  /** The leaf's model (its local frame: the slab along x, the inner face at `inner` z). */
  model: THREE.Object3D;
  /** Leaf width (m). */
  width: number;
  /** +1: the inner face is at local +z; -1: at -z. */
  inner: 1 | -1;
}

export class CrackLight {
  private readonly rimMat: THREE.MeshLambertMaterial;
  private readonly lickMat: THREE.MeshLambertMaterial;
  private readonly meshes: THREE.Mesh[] = [];

  constructor(leaves: readonly CrackLeaf[], own: <T extends THREE.Material>(m: T) => T, warm: THREE.ColorRepresentation, cold: THREE.ColorRepresentation) {
    this.rimMat = own(createGlowMaterial(warm, 0, false, 'streak'));
    this.lickMat = own(createGlowMaterial(cold, 0, false, 'streak'));
    for (const l of leaves) {
      for (const [def, mat] of [[RIM, this.rimMat], [LICK, this.lickMat]] as const) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(def.w, def.h), mat);
        m.position.set(l.width / 2 - def.inset, def.y, l.inner * FACE);
        // a PlaneGeometry faces +z: turned round for a leaf whose inner face is at -z
        if (l.inner < 0) m.rotation.y = Math.PI;
        m.renderOrder = 3;
        m.visible = false;
        l.model.add(m);
        this.meshes.push(m);
      }
    }
  }

  /** Show or hide every streak (the hold only). */
  set visible(on: boolean) {
    for (let i = 0; i < this.meshes.length; i++) this.meshes[i].visible = on;
  }

  /** Opacities now: the warm rim (0..1) and the cold lick (0..1). */
  set(rim: number, lick: number): void {
    this.rimMat.opacity = rim;
    this.lickMat.opacity = lick;
  }
}
