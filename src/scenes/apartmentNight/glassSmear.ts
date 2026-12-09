import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';

/**
 * What Jump 2 leaves on the glass (1.7, FEEL p4r10 #2): two greasy palm prints and the misted
 * print of its face, where the figure's take (A_SuitedFigure_SlamHit) pressed them to the pane.
 * Three small quads of one PS1 material (texture `tex.glass.smear`, art/ui/build_glass_smear.py:
 * a palm cell and a face cell), placed once from the figure's own bones a beat after the hit (so
 * they sit where its hands and head actually are, whatever x it took along the sill), faded in
 * while it is still pressed there and left on the glass after it is gone. Built hidden in the
 * scene's load (the warm-up compiles them); `place()` allocates nothing per frame.
 * Unreal: a decal actor per print on the pane (MI_GlassSmear), spawned by the slam's sequence.
 */
export class GlassSmear {
  readonly material: THREE.MeshLambertMaterial;
  readonly meshes: THREE.Mesh[] = [];
  private k = -1;
  private readonly fadeIn: number;
  private readonly peak: number;

  /**
   * @param fadeIn seconds the prints take to come up after place()
   * @param peak their opacity once up
   */
  constructor(parent: THREE.Object3D, texture: THREE.Texture, fadeIn = 0.25, peak = 0.85) {
    this.fadeIn = fadeIn;
    this.peak = peak;
    this.material = createPS1Material({ map: texture, color: '#b8bcc0', emissive: '#2c2e32', transparent: true, opacity: 0 });
    this.material.depthWrite = false;
    for (let i = 0; i < 3; i++) {
      const face = i === 2;
      const geo = new THREE.PlaneGeometry(face ? 0.2 : 0.11, face ? 0.4 : 0.22);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let j = 0; j < uv.count; j++) uv.setX(j, uv.getX(j) * 0.5 + (face ? 0.5 : 0));
      const m = new THREE.Mesh(geo, this.material);
      m.name = face ? 'smear_face' : `smear_palm_${i}`;
      m.visible = false;
      m.renderOrder = 11; // over the figure (10) pressed behind it
      m.frustumCulled = false;
      parent.add(m);
      this.meshes.push(m);
    }
  }

  /**
   * Put the prints where the figure's palms and face are now, on the glass plane z = `glassZ`
   * (world; the pane faces +Z into the room), and start their fade in.
   */
  place(figure: THREE.Object3D, glassZ: number): void {
    figure.updateMatrixWorld(true);
    const head = figure.getObjectByName('head');
    const sides = ['l', 'r'];
    for (let i = 0; i < 2; i++) {
      const hand = figure.getObjectByName(`hand_${sides[i]}`);
      const knuckle = figure.getObjectByName(`middle_01_${sides[i]}`);
      const m = this.meshes[i];
      if (!hand || !knuckle) { m.visible = false; continue; }
      hand.getWorldPosition(_a);
      knuckle.getWorldPosition(_b);
      // the cell's palm pad (v ~0.38) on the palm's centre, half way from the wrist to the knuckles
      _d.subVectors(_b, _a).normalize();
      m.position.set((_a.x + _b.x) * 0.5 + _d.x * 0.01, (_a.y + _b.y) * 0.5 + _d.y * 0.01, glassZ);
      // the fingers' line on the glass; the thumb (the cell's right) toward its head
      m.rotation.set(0, 0, -Math.atan2(_b.x - _a.x, _b.y - _a.y));
      const headX = head ? head.getWorldPosition(_c).x : figure.position.x;
      m.scale.set(_a.x > headX ? -1 : 1, 1, 1);
      m.visible = true;
    }
    const f = this.meshes[2];
    if (head) {
      head.getWorldPosition(_c);
      // the head bone sits at the top of the neck: the face's middle is ~0.1 m on up it
      f.position.set(_c.x, _c.y + 0.1, glassZ + 0.001);
      f.visible = true;
    } else f.visible = false;
    this.k = 0;
    this.material.opacity = 0;
  }

  /** Fade the prints in after place(); they then stay. */
  update(dt: number): void {
    if (this.k < 0 || this.k >= 1) return;
    this.k = Math.min(1, this.k + dt / Math.max(0.01, this.fadeIn));
    this.material.opacity = this.peak * this.k;
  }

  /** True once placed (smoke: the prints are on the glass after the hit). */
  get placed(): boolean {
    return this.k >= 0;
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
