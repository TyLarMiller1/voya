import type * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { ScareDef } from '../data/schema';

/**
 * What a scene registers for the scare library to act on (`ctx.scares.target(name, t)` in
 * enter(); cleared when the scene exits). Which shape a kind needs:
 *  - flicker: FlickerTarget (lights and/or emissive materials, or `onLevel` for a light the
 *    scene animates itself);
 *  - windowSlam: PaneTarget (the pane that shudders, the figure posed outside it, hidden);
 *  - reflection: ReflectionTarget (the glass rectangle and the figure that appears in it);
 *  - footstepsStop: PathTarget (points), when the path is not a scenes.json `paths` entry;
 *  - screenFlash: ScreenTarget (the picture's mesh, hidden, and the screen it stands in for);
 *  - unfold: UnfoldTarget (the figure, hidden; its face's height; the scene's call to start its take);
 *  - grab: GrabTarget (the scene's call on the hit).
 */
export interface FlickerTarget {
  /** Lights whose intensity follows the flicker (x their intensity when it starts). */
  lights?: THREE.Light[];
  /** Emissive materials (a bulb, a tube's diffuser) whose emissiveIntensity follows it. */
  materials?: THREE.Material[];
  /** Where its buzz sounds (default: the first light's world position). */
  at?: THREE.Vector3;
  /**
   * A light the scene animates itself (its own flicker, a swing): the library calls this with the
   * level each frame (0 dark .. 1 normal .. ~2 surge) and the scene multiplies it into its own
   * value; also readable as `ctx.scares.levelOf(name)`. Nothing else is written then.
   */
  onLevel?: (k: number) => void;
}

export interface PaneTarget {
  /** The glass (or the whole window) that shudders when hit (moved along its local z). */
  pane: THREE.Object3D;
  /** The figure the scene has posed outside it at its mark, hidden: shown on the hit, hidden after. */
  figure: THREE.Object3D;
  /** Where the slam sounds (default: the pane's world position). */
  at?: THREE.Vector3;
  /**
   * The window's opening (world centre, normal into the room, size) when the wall behind the pane
   * is solid (a glowing pane on a wall, the usual cheap window): the figure is then masked to the
   * opening with the stencil (ReflectionSlot, unmirrored), so it shows through the glass and the
   * bars in front still cover it. Omit when the window really is a hole.
   */
  opening?: { center: THREE.Vector3; normal: THREE.Vector3; width: number; height: number };
}

export interface ReflectionTarget {
  /** The reflective glass: its centre (world), its outward normal (toward the viewer), width and height (m), its up. */
  glass: { center: THREE.Vector3; normal: THREE.Vector3; width: number; height: number };
  /**
   * The figure that shows in it (a model the scene added, hidden). The library poses it at the
   * mirror image of a point `behind` m behind Leah and masks it to the glass with the stencil
   * (reflectionSlot.ts), so whatever is really behind the glass never hides it.
   */
  figure: THREE.Object3D;
}

export interface PathTarget {
  /** World points (metres), in walking order. */
  points: THREE.Vector3[];
}

export interface ScreenTarget {
  /**
   * The picture: a copy of the screen's mesh the scene made at load (same geometry, its UVs
   * 0..1 across the glass, a PS1 material of the scene's own with the picture as its emissive
   * map), parented beside the screen and hidden, so the warm-up compiles it. Shown for the beat.
   */
  image: THREE.Object3D;
  /** What the picture stands in for (the screen meshes): hidden while it shows. */
  hide?: THREE.Object3D[];
  /** The picture's materials: their emissiveIntensity is scaled by the beat's level (REDUCE FLASHING dims it). */
  materials?: THREE.MeshLambertMaterial[];
  /** Where its sound plays (default: the picture's world position). */
  at?: THREE.Vector3;
}

export interface UnfoldTarget {
  /** The figure (a model the scene added, hidden): moved behind her, turned to her and shown on the start. */
  figure: THREE.Object3D;
  /** The height of its face over its feet (m): her look rises to it. */
  face: number;
  /**
   * Where its face is now (world), when the scene can say: her look follows it instead of `face`,
   * and holds it in the middle of the picture however it moves.
   */
  aim?: (out: THREE.Vector3) => THREE.Vector3;
  /**
   * The moment of the scare, when the scene keeps it (its face is in hers, its seam splits): the
   * sting waits for this once she is turned to it, and `hold` counts from it. Absent: as she turns.
   */
  strike?: () => boolean;
  /** Called as it is shown (the scene starts its unfold take, its own light). */
  onShow?: () => void;
}

export interface GrabTarget {
  /** The scene's grab (the arms' take, the camera's drop): called on the hit, with the sting. */
  onHit: () => void;
}

export type ScareTarget = FlickerTarget | PaneTarget | ReflectionTarget | PathTarget | ScreenTarget | UnfoldTarget | GrabTarget;

/** One running scare (src/scares/kinds/*): built by ScareSystem.play, ticked on game time. */
export interface ScareRunner {
  /** Advance by `dt` game seconds; true when it has finished. */
  update(dt: number): boolean;
  /** Put everything it changed back (finished, or cut short by a scene exit). Idempotent. */
  stop(): void;
}

/** What a kind's runner is built with. */
export interface ScareEnv<D extends ScareDef = ScareDef> {
  ctx: GameContext;
  id: string;
  def: D;
  /** The registered target named by def.target (null for kinds without one). */
  target: ScareTarget | null;
  /** Play the jump sting (only when def.jump): `{ scare: true }` audio. */
  sting(): void;
  /** Report a flicker target's level (ctx.scares.levelOf). */
  setLevel(name: string, k: number): void;
}
