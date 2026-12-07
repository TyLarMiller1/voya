import type { GameContext } from '../../core/Game';

/**
 * 1.3's link to Leah's suit (`ctx.suit`, src/suit/SuitOverlay.ts) and the scare library
 * (`ctx.scares`, src/scares/ScareSystem.ts), written against their documented contract (Phase 4
 * brief: switchOn({ auto }) / switchOff / isOn / setStrength / setThreat / flicker / drop /
 * forceShift; target(name, object) / play(id) -> Promise). Both systems are reached through this
 * one adapter so the scene never calls a member the build does not have: with a system absent
 * (a build without it) every call is a no-op and `has*` is false, and the scene plays its own
 * stand-in (curfewWalk.ts: the switch-on burst on the renderer's static, the door glass's own
 * reflection and sting).
 *
 * Unreal: the suit is a component on Leah's pawn (USuitOverlayComponent), the scares a
 * subsystem (UScareSubsystem) with data assets per instance; this adapter disappears.
 */

export interface SuitApi {
  switchOn(opts?: { auto?: boolean }): void;
  switchOff(): void;
  readonly isOn: boolean;
  setStrength(x: number, seconds?: number): void;
  setThreat(owner: string, distance: number | null): void;
  flicker(): void;
  drop(seconds: number): void;
  forceShift(seconds: number): void;
}

export interface ScaresApi {
  target(name: string, object: unknown): void;
  play(id: string): Promise<boolean>;
}

type WithSystems = GameContext & { suit?: Partial<SuitApi>; scares?: Partial<ScaresApi> };

export class SuitLink {
  constructor(private readonly ctx: GameContext) {}

  private get suit(): Partial<SuitApi> | undefined {
    return (this.ctx as WithSystems).suit;
  }

  private get scares(): Partial<ScaresApi> | undefined {
    return (this.ctx as WithSystems).scares;
  }

  /** The suit overlay exists in this build. */
  get hasSuit(): boolean {
    return typeof this.suit?.switchOn === 'function';
  }

  /** The scare library exists in this build. */
  get hasScares(): boolean {
    return typeof this.scares?.play === 'function';
  }

  get isOn(): boolean {
    return !!this.suit?.isOn;
  }

  switchOn(auto: boolean): void {
    this.suit?.switchOn?.({ auto });
  }

  switchOff(): void {
    this.suit?.switchOff?.();
  }

  setStrength(x: number, seconds?: number): void {
    this.suit?.setStrength?.(x, seconds);
  }

  setThreat(owner: string, distance: number | null): void {
    this.suit?.setThreat?.(owner, distance);
  }

  flicker(): void {
    this.suit?.flicker?.();
  }

  drop(seconds: number): void {
    this.suit?.drop?.(seconds);
  }

  forceShift(seconds: number): void {
    this.suit?.forceShift?.(seconds);
  }

  target(name: string, object: unknown): void {
    this.scares?.target?.(name, object);
  }

  /** Play a scare instance; resolves false at once when the library is absent. */
  play(id: string): Promise<boolean> {
    const s = this.scares;
    return typeof s?.play === 'function' ? s.play(id) : Promise.resolve(false);
  }
}
