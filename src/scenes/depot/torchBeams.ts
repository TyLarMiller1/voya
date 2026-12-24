import * as THREE from 'three';

/**
 * The guards' torches: a soft beam, the glare of the lens and the pool on the floor, for all of them
 * in one additive mesh rewritten each frame (one draw call, no texture: every edge is a vertex colour
 * running down to black, so there is never a wedge). The beam is a strip turned to the eye round its
 * own axis, brightest at the lens and gone by its end; seen down its length it is nothing and the
 * glare takes over, brighter the straighter it points at her: she always knows when it is on her.
 * Unreal: a light shaft card and a lens sprite on the torch, the pool the spot light's own.
 */

const ROWS = 7;
const DISC = 14;
/** Vertices a torch: the strip (three across), and the pool (a centre and a rim) and the lens (a centre, a core ring, a rim). */
const STRIP = ROWS * 3;
const PER = STRIP + (DISC + 1) + (DISC * 2 + 1);
const _side = new THREE.Vector3();
const _to = new THREE.Vector3();
const _up = new THREE.Vector3();
const _p = new THREE.Vector3();

export class TorchBeams {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;

  constructor(readonly n: number, material: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * PER * 3), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(n * PER * 3), 3);
    const nor = new Float32Array(n * PER * 3);
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    const idx: number[] = [];
    for (let t = 0; t < n; t++) {
      const o = t * PER;
      for (let r = 0; r < ROWS - 1; r++)
        for (let c = 0; c < 2; c++) {
          const a = o + r * 3 + c;
          idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
        }
      for (let d = 0; d < 2; d++) {
        const c = o + STRIP + d * (DISC + 1);
        for (let k = 0; k < DISC; k++) idx.push(c, c + 1 + k, c + 1 + ((k + 1) % DISC));
      }
      const r1 = o + STRIP + DISC + 2;
      for (let k = 0; k < DISC; k++) {
        const j = (k + 1) % DISC;
        idx.push(r1 + k, r1 + DISC + k, r1 + j, r1 + j, r1 + DISC + k, r1 + DISC + j);
      }
    }
    geo.setIndex(idx);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * PER * 2).fill(0.5), 2));
    geo.setAttribute('color', this.col);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'depot:torches';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.updateMatrix();
  }

  private put(v: number, p: THREE.Vector3, c: number): void {
    this.pos.setXYZ(v, p.x, p.y, p.z);
    this.col.setXYZ(v, c, c, c);
  }

  /** Torch `i` dark. */
  off(i: number): void {
    (this.pos.array as Float32Array).fill(0, i * PER * 3, (i + 1) * PER * 3);
    this.pos.needsUpdate = true;
  }

  /**
   * Torch `i` at `from`, pointing along `dir` (unit), its beam `length` m long and `spread` m wide a
   * metre on at its end, `level` bright; `eye` the camera; `floor` metres along it where it meets the
   * floor (or -1: something is in the way).
   */
  set(i: number, from: THREE.Vector3, dir: THREE.Vector3, length: number, spread: number, level: number, eye: THREE.Vector3, floor: number): void {
    const o = i * PER;
    // the strip faces the eye round the beam's own axis
    _to.subVectors(eye, from);
    const dist = _to.length();
    _to.multiplyScalar(1 / Math.max(0.01, dist));
    _side.crossVectors(dir, _to);
    const sl = _side.length();
    if (sl > 1e-4) _side.multiplyScalar(1 / sl);
    // down its length there is no strip to see
    const strip = level * Math.min(1, sl * 1.6);
    for (let r = 0; r < ROWS; r++) {
      const u = r / (ROWS - 1);
      const w = 0.03 + spread * length * u;
      const c = strip * (1 - u) * (1 - u) * (r === 0 ? 0.6 : 1);
      for (let k = -1; k <= 1; k++) {
        _p.copy(from).addScaledVector(dir, length * u).addScaledVector(_side, w * k);
        this.put(o + r * 3 + k + 1, _p, k === 0 ? c : 0);
      }
    }
    // the pool on the floor, drawn out along the beam
    let v = o + STRIP;
    const show = floor > 0;
    const cx = from.x + dir.x * floor;
    const cz = from.z + dir.z * floor;
    const fl = Math.max(1e-3, Math.hypot(dir.x, dir.z));
    const fx = dir.x / fl;
    const fz = dir.z / fl;
    _p.set(cx, 0.02, cz);
    this.put(v++, _p, show ? level * 1.5 : 0);
    for (let k = 0; k < DISC; k++) {
      const a = (k / DISC) * Math.PI * 2;
      const l = Math.cos(a) * 1.7;
      const s = Math.sin(a) * 0.85;
      _p.set(cx + fx * l - fz * s, 0.02, cz + fz * l + fx * s);
      this.put(v++, _p, 0);
    }
    // the lens: a small hot core in a soft halo facing the eye, growing as it turns on her
    const face = Math.max(0, dir.dot(_to));
    const on = Math.pow(face, 24);
    const rad = 0.06 + 0.1 * face + on * (0.1 + 0.03 * Math.min(8, dist));
    _side.set(-_to.z, 0, _to.x).normalize();
    _up.crossVectors(_to, _side).normalize();
    _p.copy(from).addScaledVector(_to, 0.06);
    const px = _p.x;
    const py = _p.y;
    const pz = _p.z;
    const hot = level * (0.8 + 1.6 * face + 1.2 * on);
    this.put(v++, _p, hot);
    for (let ring = 0; ring < 2; ring++) {
      for (let k = 0; k < DISC; k++) {
        const a = (k / DISC) * Math.PI * 2;
        const rr = rad * (ring ? 1.6 : 0.42);
        _p.set(px, py, pz).addScaledVector(_side, Math.cos(a) * rr).addScaledVector(_up, Math.sin(a) * rr);
        this.put(v++, _p, ring ? 0 : hot * 0.2);
      }
    }
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
}
