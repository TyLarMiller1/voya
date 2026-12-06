import * as THREE from 'three';
import { createPS1Material } from '../../rendering/ps1Material';

/**
 * A character's own fill light, baked into its vertices (`ps1Baked`, the same prelit vertex
 * light the sets use: outgoing += albedo x baked x gain, Gouraud-interpolated). The rig is
 * in the MODEL's frame (+Y up, +Z the way the character faces, +X its left), so it turns
 * with them: a face fill that follows the actor, as a film crew's eye light does, and the
 * one way to keep faces readable under the 4-light rule when a character turns away from
 * the room's real lights to talk to Leah (ART r2 #4/#5).
 *
 * Two terms:
 *  - `fill`: a soft wrap-lit fill from `dir` (the room's bounce: boards, table cloth), full
 *    on the face (above `faceFrom`, ramping to `faceFull`), `body` of it below;
 *  - `screen` (suited characters): the chest screen's cool under-glow on the chin, the jaw
 *    and the underside of the nose: a point at `at` that lights what faces it within `reach`.
 *
 * Unreal: the same terms as a per-character lighting-channel light rig (a soft point light
 * attached to the head socket, lighting channel 2, and a rect light on the screen socket),
 * or baked into the vertex colour the master character material adds.
 */
export interface CharacterLightRig {
  /** Linear RGB fraction of albedo the fill adds on the face. */
  fill: readonly [number, number, number];
  /** Fill direction in the model's frame (toward the light). */
  dir: readonly [number, number, number];
  /** Lambert wrap (0 = hard terminator, 1 = lights the far side half as much). */
  wrap: number;
  /** Share of the fill on the body below the face. */
  body: number;
  /** Model-space heights (metres) where the face weighting starts and is full. */
  faceFrom: number;
  faceFull: number;
  /** A chest screen's under-glow (model frame). */
  screen?: { at: readonly [number, number, number]; color: readonly [number, number, number]; reach: number };
}

const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _d = new THREE.Vector3();
const _rel = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _nm = new THREE.Matrix3();

/**
 * Bake `rig` into every lit mesh of `root` (screens and emissive parts are skipped): each gets
 * a private geometry copy (`ownGeometry`, freed with the scene) with `ps1Baked` (replacing any
 * figure glow it carried: these characters are lit, not cut-outs), and a baked copy of its material (`own`), all sharing one `gain` uniform the
 * scene can ease (e.g. down outdoors). Call once, in load(), with the model posed as loaded.
 */
export function bakeCharacterLight(
  root: THREE.Object3D,
  rig: CharacterLightRig,
  ownGeometry: (mesh: THREE.Mesh, geo: THREE.BufferGeometry) => THREE.BufferGeometry,
  own: <T extends THREE.Material>(m: T) => T,
  gain: { value: number } = { value: 1 },
): { value: number } {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const L = _d.set(rig.dir[0], rig.dir[1], rig.dir[2]).normalize().clone();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material) || !o.visible) return;
    const mat = m.material as THREE.MeshLambertMaterial;
    if (mat.emissiveMap || m.name.startsWith('screen_') || m.name.startsWith('emit_') || mat.transparent) return;
    meshes.push(m);
  });
  for (const mesh of meshes) {
    const src = mesh.material as THREE.MeshLambertMaterial;
    const geo = ownGeometry(mesh, mesh.geometry.clone());
    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    if (!pos || !nrm) continue;
    const out = new Float32Array(pos.count * 3);
    _rel.multiplyMatrices(_inv, mesh.matrixWorld);
    _nm.getNormalMatrix(_rel);
    for (let i = 0; i < pos.count; i++) {
      _p.fromBufferAttribute(pos, i).applyMatrix4(_rel);
      _n.fromBufferAttribute(nrm, i).applyMatrix3(_nm).normalize();
      const face = smooth01((_p.y - rig.faceFrom) / Math.max(1e-3, rig.faceFull - rig.faceFrom));
      const k = (rig.body + (1 - rig.body) * face) * Math.max(0, (_n.dot(L) + rig.wrap) / (1 + rig.wrap));
      let r = rig.fill[0] * k;
      let g = rig.fill[1] * k;
      let b = rig.fill[2] * k;
      const S = rig.screen;
      if (S) {
        const dx = S.at[0] - _p.x;
        const dy = S.at[1] - _p.y;
        const dz = S.at[2] - _p.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < S.reach && d > 1e-4 && _p.y > S.at[1]) {
          const w = Math.max(0, (_n.x * dx + _n.y * dy + _n.z * dz) / d) * Math.pow(1 - d / S.reach, 1.5);
          r += S.color[0] * w;
          g += S.color[1] * w;
          b += S.color[2] * w;
        }
      }
      out[i * 3] = r;
      out[i * 3 + 1] = g;
      out[i * 3 + 2] = b;
    }
    geo.setAttribute('ps1Baked', new THREE.BufferAttribute(out, 3));
    mesh.material = own(
      createPS1Material({ map: src.map, color: src.color, emissive: src.emissive, vertexColors: src.vertexColors, side: src.side, alphaTest: src.alphaTest, baked: true, bakeGain: gain }),
    );
  }
  return gain;
}

function smooth01(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}
