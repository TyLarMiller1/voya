import * as THREE from 'three';
import type { GameContext } from '../core/Game';
import type { GameScene } from '../core/BaseScene';
import type { TraversalDef } from '../data/schema';
import { crossX, crossZ, squeezeDepth, traversalLocal, vaultPose, vaultSide, type ChaseTuning, type TraversalLocal, type VaultPose } from './chaseLogic';

/** Sounds of the traversal moves (assets.json). */
export const TRAVERSE_AUDIO = {
  vault: 'sfx.traverse.vault',
  scrape: 'sfx.traverse.scrape',
} as const;

const DEG = Math.PI / 180;
/** Input lock owner while a vault carries her. */
const VAULT_LOCK = 'traverse:vault';
/** A squeeze counts as entered past this depth (0..1) and left under SQUEEZE_OUT (hysteresis). */
const SQUEEZE_IN = 0.5;
const SQUEEZE_OUT = 0.3;
/** The forward push (move input, 0..1) that counts as going on into a vault: any deliberate push, walk or run. */
const VAULT_PUSH = 0.3;

const _loc: TraversalLocal = { u: 0, v: 0 };
const _pose: VaultPose = { along: 0, lift: 0, tuck: 0, roll: 0 };
const _snd = new THREE.Vector3();

interface Row {
  id: string;
  def: TraversalDef;
}

/**
 * Traversal (owned by ChaseSystem, run every frame in any scene with scenes.json `traversal`):
 * the vault points and squeezes the chase routes through. Data: scenes.json `traversal.<name>`
 * (TraversalDef: kind, pos, yaw of the crossing axis, width, depth, a vault's height and
 * interactable); tuning `vault*` / `squeeze*` (chaseLogic.ts CHASE_DEFAULTS). Every obstacle and
 * every gap wall is a visible mesh with a collider the scene builds: this only moves her.
 *
 *  - Vault: standing within `vaultReach` m of a vault's face, inside its width, facing across it
 *    (within `vaultFaceDeg`), not crouched, with her feet free: pushing on into it (any forward
 *    push, VAULT_PUSH: a run, a walk, a winded stagger, or stopped against its face), or Interact
 *    on its `interact` interactable (its prompt), hops her over. A canned move: her feet are carried
 *    (PlayerController.carried: no collision, gravity or steps) across in `vaultTime` s (winded,
 *    `vaultWindedTime` times that, and she lands at her winded walk) on
 *    vaultPose's arc (over the top by `vaultClear`), the eye tucked `vaultTuck` and rolled
 *    `vaultRollDeg` at the crest, feet locked as `traverse:vault` (the look stays hers), the
 *    vault's sound (hands, coat, landing); she lands `vaultLand` m past the far face on the ground
 *    there and keeps her run (her speed going in, along the crossing). Event `traverse:vault`.
 *  - Squeeze: inside a gap's box her speed falls to `squeezeSpeed` of itself (a sidestep) and the
 *    camera rolls `squeezeRollDeg` (both eased over `squeezeEase` m at each end: never a snap), her
 *    shoulder scraping the wall every `squeezeScrapeEvery` m she moves. Event `traverse:squeeze
 *    { id, inside }`.
 * Camera motion (the roll) follows the cameraMotion setting (PlayerController scales it).
 *
 * Unreal: a traversal volume actor per row; the vault a montage with root motion (or a timeline
 * moving the capsule with collision off) triggered by an overlap + forward move input or the Interact action (slower montage play rate when winded);
 * the squeeze a volume that scales MaxWalkSpeed and adds a camera roll in the PlayerCameraManager.
 */
export class Traversal {
  private ctx!: GameContext;
  private T!: ChaseTuning;
  private rows: Row[] = [];
  private scene: GameScene | null = null;
  // the vault in progress
  private vaultRow: Row | null = null;
  private vaultT = 0;
  private side = 0;
  private u0 = 0;
  private u1 = 0;
  private v0 = 0;
  private y0 = 0;
  private y1 = 0;
  private exitSpeed = 0;
  /** This hop's time (s): `vaultTime`, longer by `vaultWindedTime` when she is winded. */
  private vaultDur = 0;
  private readonly carry = new THREE.Vector3();
  // the squeeze she is in
  private squeezeRow: Row | null = null;
  private squeezeK = 0;
  private scrapeLeft = 0;
  private readonly last = new THREE.Vector3();
  private readonly evVault = { id: '' };
  private readonly evSqueeze = { id: '', inside: false };
  private offUse: (() => void) | null = null;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  /** The scene's rows (prepareScene). */
  setup(scene: GameScene, T: ChaseTuning): void {
    this.reset();
    this.T = T;
    this.scene = scene;
    const rows = scene.def.traversal ?? {};
    for (const id of Object.keys(rows)) this.rows.push({ id, def: rows[id] });
    if (this.rows.length && this.rows.some((r) => r.def.interact)) {
      this.offUse = this.ctx.events.on('interact:use', ({ id }) => {
        for (let i = 0; i < this.rows.length; i++) if (this.rows[i].def.interact === id) this.vault(this.rows[i].id, true);
      });
    }
    this.last.copy(this.ctx.player.position);
  }

  /** Leave the scene: let go of her (SceneManager resets the player's carry and camera shaping too). */
  reset(): void {
    const ctx = this.ctx;
    if (ctx && (this.vaultRow || this.squeezeRow)) {
      ctx.player.carried = null;
      ctx.player.traverseLift = ctx.player.traverseRoll = 0;
      ctx.player.traverseSpeed = 1;
      ctx.input.unlock(VAULT_LOCK);
    }
    this.offUse?.();
    this.offUse = null;
    this.rows = [];
    this.scene = null;
    this.vaultRow = this.squeezeRow = null;
    this.vaultT = this.squeezeK = this.scrapeLeft = 0;
  }

  /** The vault in progress (its name), or null. */
  get vaulting(): string | null {
    return this.vaultRow ? this.vaultRow.id : null;
  }
  /** The squeeze she is in (past half depth), or null. */
  get squeezing(): string | null {
    return this.squeezeRow ? this.squeezeRow.id : null;
  }
  /** How deep in a squeeze she is now (0..1). */
  get squeezeDepth(): number {
    return this.squeezeK;
  }

  /**
   * Vault `id` now if she can (in reach, inside its width, facing across within `vaultFaceDeg`;
   * `loose`: within 90 degrees, as Interact on its prompt asks). False when she cannot.
   */
  vault(id: string, loose = false): boolean {
    const row = this.rows.find((r) => r.id === id);
    if (!row || row.def.kind !== 'vault' || this.vaultRow) return false;
    const p = this.ctx.player;
    if (p.state.crouched || p.frozen || p.carried || !this.ctx.input.canMove) return false;
    const hx = -Math.sin(p.yaw);
    const hz = -Math.cos(p.yaw);
    const side = vaultSide(row.def, p.position.x, p.position.z, hx, hz, this.T.vaultReach, loose ? 89 : this.T.vaultFaceDeg, p.tuning.radius);
    if (!side) return false;
    this.begin(row, side);
    return true;
  }

  update(dt: number, ctx: GameContext): void {
    if (!this.rows.length) return;
    if (this.vaultRow) {
      if (ctx.state === 'playing') this.stepVault(dt, ctx);
      return;
    }
    if (ctx.state !== 'playing') return;
    const p = ctx.player;
    // pushing on into a vault point (a run, a walk, a winded stagger, or pressed against it) hops her over
    if (!p.state.crouched && ctx.input.canMove && !p.frozen && !p.carried && ctx.input.getMove().y > VAULT_PUSH) {
      const hx = -Math.sin(p.yaw);
      const hz = -Math.cos(p.yaw);
      const vx = p.velocity.x;
      const vz = p.velocity.z;
      for (let i = 0; i < this.rows.length; i++) {
        const r = this.rows[i];
        if (r.def.kind !== 'vault') continue;
        const side = vaultSide(r.def, p.position.x, p.position.z, hx, hz, this.T.vaultReach, this.T.vaultFaceDeg, p.tuning.radius);
        // and not moving away from it (stopped against its face counts: the push is the intent)
        if (side && (vx * crossX(r.def.yaw) + vz * crossZ(r.def.yaw)) * -side > -0.05) {
          this.begin(r, side);
          return;
        }
      }
    }
    this.stepSqueeze(dt, ctx);
  }

  // ---------------------------------------------------------------- vault

  private begin(row: Row, side: number): void {
    const ctx = this.ctx;
    const p = ctx.player;
    const d = row.def;
    traversalLocal(d, p.position.x, p.position.z, _loc);
    const half = d.depth / 2;
    this.vaultRow = row;
    this.vaultT = 0;
    this.side = side;
    this.u0 = _loc.u;
    this.u1 = -side * (half + this.T.vaultLand);
    this.v0 = _loc.v;
    this.y0 = p.position.y;
    // the ground past the far face (at the obstacle's foot level, a step either way)
    const ex = d.pos[0] + crossX(d.yaw) * this.u1 + crossZ(d.yaw) * this.v0;
    const ez = d.pos[2] + crossZ(d.yaw) * this.u1 - crossX(d.yaw) * this.v0;
    const g = this.scene?.collision.groundAt(ex, ez, d.pos[1] + p.tuning.stepHeight, p.tuning.stepHeight * 2, p.tuning.radius);
    this.y1 = g ? g.y : d.pos[1];
    const winded = p.state.winded;
    this.vaultDur = this.T.vaultTime * (winded ? Math.max(1, this.T.vaultWindedTime) : 1);
    this.exitSpeed = winded ? p.tuning.walk * p.tuning.windedWalk : Math.min(p.tuning.run, Math.max(p.tuning.walk, Math.hypot(p.velocity.x, p.velocity.z)));
    this.carry.copy(p.position);
    p.carried = this.carry;
    ctx.input.lock(VAULT_LOCK, { move: true });
    ctx.audio.play(TRAVERSE_AUDIO.vault, { position: _snd.set(d.pos[0], d.pos[1] + (d.height ?? 0.8), d.pos[2]), refDistance: 1.5, reverb: 0.15 });
    this.evVault.id = row.id;
    ctx.events.emit('traverse:vault', this.evVault);
  }

  private stepVault(dt: number, ctx: GameContext): void {
    const row = this.vaultRow!;
    const d = row.def;
    const T = this.T;
    const p = ctx.player;
    this.vaultT += dt;
    const u = Math.min(1, this.vaultT / Math.max(0.1, this.vaultDur));
    vaultPose(u, (d.height ?? 0.8) + d.pos[1] - Math.max(this.y0, this.y1), T.vaultClear, T.vaultTuck, _pose);
    const along = this.u0 + (this.u1 - this.u0) * _pose.along;
    const ax = crossX(d.yaw);
    const az = crossZ(d.yaw);
    this.carry.set(
      d.pos[0] + ax * along + az * this.v0,
      this.y0 + (this.y1 - this.y0) * _pose.along + _pose.lift,
      d.pos[2] + az * along - ax * this.v0,
    );
    p.traverseLift = _pose.tuck;
    p.traverseRoll = -this.side * _pose.roll * T.vaultRollDeg * DEG;
    if (u < 1) return;
    // landed: her feet back on the ground, her run carried on across
    p.carried = null;
    p.position.copy(this.carry);
    p.traverseLift = p.traverseRoll = 0;
    p.velocity.set(-this.side * ax * this.exitSpeed, 0, -this.side * az * this.exitSpeed);
    ctx.input.unlock(VAULT_LOCK);
    this.vaultRow = null;
    this.last.copy(p.position);
  }

  // ---------------------------------------------------------------- squeeze

  private stepSqueeze(dt: number, ctx: GameContext): void {
    const p = ctx.player;
    const T = this.T;
    let k = 0;
    let best: Row | null = null;
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i];
      if (r.def.kind !== 'squeeze') continue;
      const kk = squeezeDepth(r.def, p.position.x, p.position.z, T.squeezeEase);
      if (kk > k) {
        k = kk;
        best = r;
      }
    }
    if (k === 0 && this.squeezeK === 0 && !this.squeezeRow) {
      // nowhere near a squeeze (most frames): nothing to shape
      this.last.copy(p.position);
      return;
    }
    this.squeezeK = k;
    p.traverseSpeed = 1 - (1 - T.squeezeSpeed) * k;
    p.traverseRoll = k * T.squeezeRollDeg * DEG;
    const moved = Math.hypot(p.position.x - this.last.x, p.position.z - this.last.z);
    this.last.copy(p.position);
    // in and out (hysteresis), with an event each way
    if (!this.squeezeRow && best && k >= SQUEEZE_IN) {
      this.squeezeRow = best;
      this.scrapeLeft = T.squeezeScrapeEvery * 0.4;
      this.squeezeEvent(best.id, true);
    } else if (this.squeezeRow && k < SQUEEZE_OUT) {
      const id = this.squeezeRow.id;
      this.squeezeRow = null;
      this.squeezeEvent(id, false);
    }
    if (this.squeezeRow && moved > 0 && moved < 1) {
      this.scrapeLeft -= moved;
      if (this.scrapeLeft <= 0) {
        this.scrapeLeft += T.squeezeScrapeEvery;
        // at her shoulder, on the wall she leans on
        _snd.set(p.position.x, p.position.y + 1.35, p.position.z);
        ctx.audio.play(TRAVERSE_AUDIO.scrape, { position: _snd, refDistance: 1, volume: 0.6 + 0.4 * k, reverb: 0.1 });
      }
    }
    void dt;
  }

  private squeezeEvent(id: string, inside: boolean): void {
    this.evSqueeze.id = id;
    this.evSqueeze.inside = inside;
    this.ctx.events.emit('traverse:squeeze', this.evSqueeze);
  }
}
