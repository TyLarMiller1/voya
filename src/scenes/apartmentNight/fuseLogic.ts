/**
 * 1.7's power cut, its rules (pure, allocation-free; tests/fuseNight.test.ts; nightWatch.ts plays
 * them). One sentence the player can say out loud: IT IS ONLY THERE IN THE DARK.
 *
 *  off     the power is out, she finds the fuse box by her phone's light
 *  lit     she throws the breaker: the lights, and nobody in the room. It trips again
 *  there   her phone's light finds it: at the far end, its head tipped over on its side. It does
 *          not move while she has the light on it. The breaker is behind her: every
 *          `stepEvery` s she is not looking it is a place nearer. Throw it and it is gone; stare too
 *          long, or let it run out of places, and it comes
 *  relief  the lights hold. The room is empty. Her hands and feet are hers. Long enough to believe it
 *  black   they go, all at once, with her light. Nothing at all
 *  charge  the light: it is already on all fours, coming
 *  out     black. Nothing
 *  home    the lights come up; nobody; the wet tracks stop at her feet
 *
 * Unreal: an enum state machine on the apartment's watch actor; events drive the lights, the
 * eater's AnimBP and the Level Sequence of the charge.
 */
export interface FuseTuning {
  lit: number;
  /** Her look held on it (s) before her head is hers again. */
  show: number;
  stepEvery: number;
  /** The places it has (marks apt_eater_1 ...). */
  places: number;
  stareMax: number;
  relief: number;
  black: number;
  charge: number;
  /** Its face held in hers (s) after the run. */
  face: number;
  out: number;
}

export type FusePhase = 'off' | 'lit' | 'there' | 'relief' | 'black' | 'charge' | 'out' | 'home';
export type FuseEvent = '' | 'trip' | 'step' | 'again' | 'charge' | 'gone' | 'home';

export class FuseNight {
  phase: FusePhase = 'off';
  /** Seconds in the phase. */
  t = 0;
  /** Which place it stands at (0 the furthest). */
  place = 0;
  private away = 0;
  private stare = 0;

  constructor(readonly n: FuseTuning) {}

  reset(): void {
    this.phase = 'off';
    this.t = this.place = this.away = this.stare = 0;
  }

  private go(p: FusePhase): void {
    this.phase = p;
    this.t = 0;
  }

  /** She may reach for the breaker. */
  get canThrow(): boolean {
    return this.phase === 'off' || (this.phase === 'there' && this.t >= this.n.show);
  }

  /** There is power in the flat. */
  get power(): boolean {
    return this.phase === 'lit' || this.phase === 'relief' || this.phase === 'home';
  }

  /** The breaker thrown. `quiet`: the scare has been played in this save: the lights only come back. */
  throw(quiet = false): boolean {
    if (!this.canThrow) return false;
    this.go(quiet ? 'home' : this.phase === 'off' ? 'lit' : 'relief');
    return true;
  }

  /** She never went to the box: the breaker goes home by itself, and it has her all the same. */
  byItself(quiet = false): void {
    if (this.phase === 'off') this.go(quiet ? 'home' : 'relief');
  }

  /** `watched`: she has her light on it. */
  update(dt: number, watched: boolean): FuseEvent {
    const n = this.n;
    this.t += dt;
    switch (this.phase) {
      case 'lit':
        if (this.t < n.lit) return '';
        this.place = this.away = this.stare = 0;
        this.go('there');
        return 'trip';
      case 'there':
        if (this.t < n.show) return '';
        if (watched) {
          this.away = 0;
          this.stare += dt;
          if (this.stare < n.stareMax) return '';
        } else {
          this.away += dt;
          if (this.away < n.stepEvery) return '';
          this.away = 0;
          if (++this.place < n.places) return 'step';
        }
        this.go('black');
        return 'again';
      case 'relief':
        if (this.t < n.relief) return '';
        this.go('black');
        return 'again';
      case 'black':
        if (this.t < n.black) return '';
        this.go('charge');
        return 'charge';
      case 'charge':
        if (this.t < n.charge + n.face) return '';
        this.go('out');
        return 'gone';
      case 'out':
        if (this.t < n.out) return '';
        this.go('home');
        return 'home';
      default:
        return '';
    }
  }
}
