import type * as THREE from 'three';

/**
 * The soul eater in its true form wears no suit (the owner, Phase 8: "the eaters don't have the
 * TVs on them"; script: only an eater in disguise wears a screen). SK_SoulEater still carries the
 * chest rig it was built from (art/build_soul_eater.py: the mesh `suit`, its straps and battery,
 * and the screens `screen_front` / `screen_back`), shared with the figure kit; every scene that
 * shows it takes those parts off here, once, after `addModel` (P.1 does the same in its own
 * `addEater`). Its light is its seam's: the pale cold light out of the crack in its head and its
 * throat (`maw_glow`), never a panel of static on its chest. In Unreal: the parts hidden on the
 * skeletal mesh component (or not imported), the light a point light on the `head` socket.
 */
export const EATER_RIG_PARTS: readonly string[] = ['suit', 'screen_front', 'screen_back'];

/** Hide the chest rig on an SK_SoulEater instance (nothing else is touched). */
export function bareEater(model: THREE.Object3D): void {
  model.traverse((o) => {
    if (EATER_RIG_PARTS.includes(o.name)) o.visible = false;
  });
}
