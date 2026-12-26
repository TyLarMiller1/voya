/**
 * 1.7's power cut, its rules (pure, allocation-free; tests/fuseNight.test.ts; nightWatch.ts plays
 * them). One sentence the player can say out loud: IT IS ONLY THERE IN THE DARK.
 *
 *  off     the power is out, she finds the fuse box by her phone's light
 *  lit     she throws the breaker: the lights, and nobody in the room. It trips again
 *  there   her phone's light finds it: at the far end, its head tipped over on its side. It does
 *          not move while she has the light on it. The breaker is behind her: every
 *          `stepEvery` s she is not looking it is a place nearer. The breaker will not catch: she
 *          has to hold it up (`jam` s in all), her back to the room. It does not take her while she
 *          holds: it is at her shoulder. Caught, it is gone; let go with it there, or stare too
 *          long, and it comes
 *  relief  the lights hold. The room is empty. Her hands and feet are hers. Long enough to believe it
 *  black   they go, all at once, with her light. Nothing at all
 *  search  her light: it is not where it was. It is nowhere she looks
 *  behind  one click, at her ear
 *  charge  her head comes round, and it is already in the air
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
  /** The breaker held up this long in all (s) before it catches. */
  jam: number;
  /** Her light on nothing (s), then from the click behind her to its coming. */
  search: number;
  behind: number;
  charge: number;
  /** Its face held in hers (s) after the run. */
  face: number;
  out: number;
}

export type FusePhase = 'off' | 'lit' | 'there' | 'relief' | 'black' | 'search' | 'behind' | 'charge' | 'out' | 'home';
export type FuseEvent = '' | 'trip' | 'step' | 'free' | 'again' | 'search' | 'behind' | 'charge' | 'gone' | 'home';

export class FuseNight {
  phase: FusePhase = 'off';
  /** Seconds in the phase. */
  t = 0;
  /** Which place it stands at (0 the furthest). */
  place = 0;
  /** Seconds the stuck breaker has been held up. */
  held = 0;
  private away = 0;
  private stare = 0;

  constructor(readonly n: FuseTuning) {}

  reset(): void {
    this.phase = 'off';
    this.t = this.place = this.held = this.away = this.stare = 0;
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

  /** The breaker is stuck: it has to be held up. */
  get jammed(): boolean {
    return this.phase === 'there';
  }

  /** 0..1 through holding it. */
  get jamK(): number {
    return Math.min(1, this.held / this.n.jam);
  }

  /** It is at her shoulder: the last of its places. */
  get close(): boolean {
    return this.phase === 'there' && this.place >= this.n.places - 1;
  }

  /** The breaker thrown (not when it is `jammed`: that is held, `update`). `quiet`: the scare has been played in this save: the lights only come back. */
  throw(quiet = false): boolean {
    if (this.phase !== 'off') return false;
    this.go(quiet ? 'home' : 'lit');
    return true;
  }

  /** She never went to the box: the breaker goes home by itself, and it has her all the same. */
  byItself(quiet = false): void {
    if (this.phase === 'off') this.go(quiet ? 'home' : 'relief');
  }

  /** `watched`: she has her light on it; `holding`: she is holding the breaker up. */
  update(dt: number, watched: boolean, holding = false): FuseEvent {
    const n = this.n;
    this.t += dt;
    switch (this.phase) {
      case 'lit':
        if (this.t < n.lit) return '';
        this.place = this.held = this.away = this.stare = 0;
        this.go('there');
        return 'trip';
      case 'there':
        if (this.t < n.show) return '';
        if (holding) {
          this.held += dt;
          if (this.held >= n.jam) {
            this.go('relief');
            return 'free';
          }
        }
        if (watched) {
          this.away = 0;
          this.stare += dt;
          if (this.stare < n.stareMax) return '';
        } else {
          this.away += dt;
          if (holding && this.close) this.away = 0; // at her shoulder; and a breath's grace when she lets go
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
        this.go('search');
        return 'search';
      case 'search':
        if (this.t < n.search) return '';
        this.go('behind');
        return 'behind';
      case 'behind':
        if (this.t < n.behind) return '';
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
