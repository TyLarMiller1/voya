import * as THREE from 'three';

/**
 * One draw call per material for a set laid in view-culled cells.
 *
 * The street and depot scenes flush their props a 6 m cell at a time (BaseScene.flushProps), so
 * the view culler can hide what is past the fog or behind a corner: one static mesh per cell
 * and texture. Each drawn cell was a draw call of its own: 96 of the depot's 140 calls, about
 * 70 of 1.1b's 131 at its busiest corner. `CellDraw` moves every cell mesh that shares a
 * material into one THREE.BatchedMesh: the cells keep their own vertex ranges in one buffer,
 * and three draws the visible ones with a single multi-draw call (WEBGL_multi_draw), nearest
 * first (early depth test), culled against the frustum of whichever camera draws: the eye, a
 * shadow light, 1.3's door mirror. Triangles drawn are the same; draw calls drop to one per
 * material and pass.
 *
 * The scene's code does not change shape: it still owns its `Batch` records, whose `mesh` is now
 * a record only (out of the scene graph, its geometry handed over), and still writes
 * `mesh.visible` from the view culler; `sync()` after that loop copies the flags that changed
 * to the batched instances. A material with a single cell, or a browser without
 * WEBGL_multi_draw (`renderer.multiDraw` false: three has no fallback there), keeps its plain
 * meshes: the same picture, the old draw calls.
 *
 * No per-frame allocation here: `sync()` is an indexed loop over typed arrays. The batched
 * mesh's own culling and sort (three's internals) reuse their pools.
 *
 * Unreal: nothing to port; the engine batches static meshes itself (instanced static meshes
 * per cell, or Nanite / HLOD on the level built from DT_SetPlacements).
 */
export class CellDraw {
  /** The batched meshes made (one per shared material), in the scene graph. */
  readonly merged: THREE.BatchedMesh[] = [];
  private readonly owner: (THREE.BatchedMesh | null)[] = [];
  private readonly slot: Int32Array;
  private readonly shown: Uint8Array;

  /**
   * @param scene     the graph the cell meshes are in (the batched meshes join it)
   * @param meshes    the scene's cell meshes, in the order of its batch records; their final
   *                  geometry (strip passes done). Kept by reference: `sync()` reads `visible`.
   * @param multiDraw `ctx.renderer.multiDraw`
   */
  constructor(scene: THREE.Object3D, private readonly meshes: readonly THREE.Mesh[], multiDraw: boolean) {
    this.slot = new Int32Array(meshes.length).fill(-1);
    this.shown = new Uint8Array(meshes.length).fill(1);
    for (let i = 0; i < meshes.length; i++) this.owner.push(null);
    if (!multiDraw) return;
    const groups = new Map<string, number[]>();
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      const g = m.geometry;
      // only what the merge can hold: one material, plain triangles, in this scene's graph
      if (Array.isArray(m.material) || m.parent !== scene || g.groups.length > 0 || !g.getAttribute('position')) continue;
      const key = `${m.material.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}${m.userData.noShadow ? 1 : 0}|${m.renderOrder}|${g.index ? 'i' : 'n'}|${Object.keys(g.attributes).sort().join(',')}`;
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push(i);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      let verts = 0;
      let indices = 0;
      for (const i of list) {
        verts += meshes[i].geometry.getAttribute('position').count;
        indices += meshes[i].geometry.index?.count ?? 0;
      }
      const first = meshes[list[0]];
      const batched = new THREE.BatchedMesh(list.length, verts, indices, first.material as THREE.Material);
      batched.name = `cells:${first.name}`;
      batched.castShadow = first.castShadow;
      batched.receiveShadow = first.receiveShadow;
      batched.renderOrder = first.renderOrder;
      if (first.userData.noShadow) batched.userData.noShadow = true;
      batched.matrixAutoUpdate = false;
      for (const i of list) {
        const m = meshes[i];
        m.updateMatrixWorld();
        const id = batched.addInstance(batched.addGeometry(m.geometry));
        batched.setMatrixAt(id, m.matrixWorld);
        batched.setVisibleAt(id, m.visible);
        this.owner[i] = batched;
        this.slot[i] = id;
        this.shown[i] = m.visible ? 1 : 0;
        // the cell mesh stays as the scene's record (bounds, `visible`); its vertices live in the batch now
        scene.remove(m);
        m.geometry.dispose();
        m.geometry = EMPTY;
      }
      batched.computeBoundingBox();
      batched.computeBoundingSphere();
      scene.add(batched);
      this.merged.push(batched);
    }
  }

  /** How many of the scene's cell meshes were moved into batched meshes. */
  get count(): number {
    let n = 0;
    for (let i = 0; i < this.slot.length; i++) if (this.slot[i] >= 0) n++;
    return n;
  }

  /** After the view culler wrote `mesh.visible`: pass the flags that changed on to the batches. Allocation-free. */
  sync(): void {
    const meshes = this.meshes;
    const shown = this.shown;
    for (let i = 0; i < meshes.length; i++) {
      const v = meshes[i].visible ? 1 : 0;
      if (v === shown[i]) continue;
      shown[i] = v;
      const o = this.owner[i];
      if (o !== null) o.setVisibleAt(this.slot[i], v === 1);
    }
  }
}

/** What a moved cell's record mesh holds: nothing to draw, nothing to free. */
const EMPTY = new THREE.BufferGeometry();
