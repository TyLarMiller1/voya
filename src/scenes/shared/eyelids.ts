import * as THREE from 'three';

/**
 * A character's eyes under scene control (ART r6 #3: Leah's close-up on "Don't." caught her
 * mid-blink, eyes shut, on the act's key line). Authored humanoids carry an upper lid on its
 * own bone each side (`eyelid_upper_l` / `eyelid_upper_r`, peoplekit.build_head; not on the
 * Mannequin: retargeting ignores them); the takes scale each along its length, 1 = shut,
 * the character's rest opening (Leah 0.11) = open, and key their blinks into that scale.
 *
 * EyeLids overrides the takes' lids after the animators have run (call `apply(dt)` after
 * BaseScene.updateAnimations, e.g. `super.updateAnimations(dt); this.lids.apply(dt);`):
 *  - `hold(open)`: hold the eyes at `open` (1 = the character's rest opening, 0 = shut,
 *    above 1 = wider, to 1.2); the take's own blinks are suppressed. `hold(null)` hands the
 *    lids back to the take (eased over EASE_S).
 *    `hold(open, { snap: true })` lands on `open` this frame: no ease, and any blink of
 *    blink()'s in progress is cut (the eyes open at once: a cut to a close-up on a line).
 *  - `blink()`: one blink now (shut in 0.1 s, held 0.05 s, open over 0.17 s, as the takes'),
 *    also while held: the way to place a blink BEFORE a line, never during it.
 *  - `cancelBlink()`: drop blink()'s blink in progress; the lids are back on the hold (or
 *    the take) on the next apply(). A take's own blinks are covered by a hold, not by this.
 *  - `restScale` is read from the model's takes (the widest the lid opens in any clip).
 * Allocation-free per frame. A model without lid bones gives `EyeLids.for(...) === null`.
 *
 * Unreal: the lid bones are on SK_<Name> (they are not Mannequin bones; the retarget skips
 * them); this is an AnimBP layer (a "LidsOverride" blend with a float curve for the opening
 * and a Blink montage slot) the Level Sequence drives with a float track.
 */
const BLINK_SHUT = 0.1;
const BLINK_HOLD = 0.05;
const BLINK_OPEN = 0.17;
const BLINK_S = BLINK_SHUT + BLINK_HOLD + BLINK_OPEN;
/** Hand-over between the take's lids and a hold (s). */
const EASE_S = 0.12;

export class EyeLids {
  /** The lids' scale along the bone when open at rest (from the takes). */
  readonly restScale: number;
  private target: number | null = null;
  /** 0 = the take's lids, 1 = the hold's. */
  private weight = 0;
  private held = 1;
  private blinkT = -1;

  private constructor(private readonly bones: readonly THREE.Object3D[], restScale: number) {
    this.restScale = restScale;
  }

  /** The lids of `model` (a clone from AssetManager: its takes in userData.animations), or null. */
  static for(model: THREE.Object3D): EyeLids | null {
    const l = model.getObjectByName('eyelid_upper_l');
    const r = model.getObjectByName('eyelid_upper_r');
    if (!l || !r) return null;
    let rest = 1;
    const clips = (model.userData.animations as THREE.AnimationClip[] | undefined) ?? [];
    for (let i = 0; i < clips.length; i++) {
      const tracks = clips[i].tracks;
      for (let j = 0; j < tracks.length; j++) {
        const t = tracks[j];
        if (!t.name.startsWith('eyelid_upper_l') || !t.name.endsWith('.scale')) continue;
        for (let k = 1; k < t.values.length; k += 3) rest = Math.min(rest, t.values[k]);
      }
    }
    return new EyeLids([l, r], rest < 1 ? rest : 0.15);
  }

  /** Hold the eyes at `open` (1 = rest opening, 0 = shut, up to 1.2 = wide), or hand them back to the take (null). */
  hold(open: number | null, opts?: { snap?: boolean }): void {
    this.target = open === null ? null : Math.max(0, Math.min(1.2, open));
    if (opts?.snap) {
      this.weight = open === null ? 0 : 1;
      this.blinkT = -1;
    }
  }

  /** Cut a blink() in progress: the eyes are open (on the hold or the take) at the next apply(). */
  cancelBlink(): void {
    this.blinkT = -1;
  }

  /** True while a blink() is under way. */
  get blinking(): boolean {
    return this.blinkT >= 0;
  }

  /** One blink now (also while held). */
  blink(): void {
    this.blinkT = 0;
  }

  /** True while held (not the take's lids). */
  get holding(): boolean {
    return this.target !== null;
  }

  /** After the animators: the hold (eased in and out) and any blink over the take's lids. */
  apply(dt: number): void {
    const want = this.target === null ? 0 : 1;
    const step = dt / EASE_S;
    this.weight = want > this.weight ? Math.min(want, this.weight + step) : Math.max(want, this.weight - step);
    if (this.target !== null) this.held = this.target;
    let shut = 0;
    if (this.blinkT >= 0) {
      const t = this.blinkT;
      shut = t < BLINK_SHUT ? smooth(t / BLINK_SHUT) : t < BLINK_SHUT + BLINK_HOLD ? 1 : 1 - smooth((t - BLINK_SHUT - BLINK_HOLD) / BLINK_OPEN);
      this.blinkT += dt;
      if (this.blinkT >= BLINK_S) this.blinkT = -1;
    }
    if (this.weight <= 0 && shut <= 0) return;
    // the held opening as a scale: 1 -> restScale, 0 -> 1 (shut), 1.2 -> wider than rest
    const heldScale = Math.max(0.02, 1 - (1 - this.restScale) * this.held);
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i];
      const s = b.scale.y + (heldScale - b.scale.y) * this.weight;
      b.scale.y = s + (1 - s) * shut;
    }
  }
}

function smooth(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * (3 - 2 * t);
}
