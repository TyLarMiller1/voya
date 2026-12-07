/**
 * The fall safety net (pure; unit-tested in tests/fallNet.test.ts).
 *
 * No player should ever leave the world: every walkable cell has a floor (smoke
 * `walkableFloodFill` proves it for every built scene). This is the last resort for a hole
 * a later change opens anyway: if Leah drops more than `FALL_NET_DROP` metres below the
 * last solid ground she stood on, PlayerController fades to black, puts her back on that
 * ground (a spot at least `FALL_NET_BACK` metres back along her path, so she is not left on
 * the lip of the same hole) and fades in; the first time it happens in a session it warns
 * once in the console, with where she fell.
 *
 * Fields are plain numbers (no allocation per frame).
 * Unreal: the CharacterMovementComponent's KillZ / a Fell() override that teleports the
 * pawn to its last walkable floor location behind a camera fade.
 */

/** Metres below the last solid ground at which the net catches her (no drop in the demo is half this). */
export const FALL_NET_DROP = 4;
/** The spot she is put back on lies at least this far back along her path from where she left the ground. */
export const FALL_NET_BACK = 0.75;
/** Fade out (s) before she is moved, and in (s) after. */
export const FALL_NET_FADE_OUT = 0.35;
export const FALL_NET_FADE_IN = 0.7;

export class FallNet {
  /** Height of the last solid ground she stood on (the net hangs FALL_NET_DROP under it). */
  groundY = 0;
  /** A breadcrumb on her path: a solid-ground position, moved on each time she gets FALL_NET_BACK from it. */
  crumbX = 0;
  crumbY = 0;
  crumbZ = 0;
  /** The breadcrumb before it (FALL_NET_BACK..2x behind her): the restore spot, valid once `hasAnchor`. */
  anchorX = 0;
  anchorY = 0;
  anchorZ = 0;
  hasAnchor = false;
  hasGround = false;

  /** A teleport or a scene entry: this is solid ground, and the history before it is gone. */
  reset(x: number, y: number, z: number): void {
    this.crumbX = this.anchorX = x;
    this.crumbY = this.anchorY = this.groundY = y;
    this.crumbZ = this.anchorZ = z;
    this.hasAnchor = true;
    this.hasGround = true;
  }

  /** She stands on real ground (a collider top under her) at (x, y, z) this frame. */
  noteGround(x: number, y: number, z: number): void {
    if (!this.hasGround) {
      this.reset(x, y, z);
      return;
    }
    this.groundY = y;
    const dx = x - this.crumbX;
    const dy = y - this.crumbY;
    const dz = z - this.crumbZ;
    if (dx * dx + dy * dy + dz * dz >= FALL_NET_BACK * FALL_NET_BACK) {
      this.anchorX = this.crumbX;
      this.anchorY = this.crumbY;
      this.anchorZ = this.crumbZ;
      this.hasAnchor = true;
      this.crumbX = x;
      this.crumbY = y;
      this.crumbZ = z;
    }
  }

  /** True when her feet at `y`, off solid ground, are past the net: put her back. */
  caught(y: number): boolean {
    return this.hasGround && y < this.groundY - FALL_NET_DROP;
  }

  /** Where to put her back: the anchor (or the breadcrumb when there is none yet). */
  get targetX(): number {
    return this.hasAnchor ? this.anchorX : this.crumbX;
  }
  get targetY(): number {
    return this.hasAnchor ? this.anchorY : this.crumbY;
  }
  get targetZ(): number {
    return this.hasAnchor ? this.anchorZ : this.crumbZ;
  }
}
