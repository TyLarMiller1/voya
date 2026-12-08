/**
 * The night routine's rules (1.5 "The Two A.M. Call", 1.6 "The Last Call"), pure and
 * unit-tested (tests/nightRoutine.test.ts): what Leah has done of the routine she runs every
 * night while Peter walks home on speakerphone, and which objective names what is left.
 *
 * The routine (script.md 1.5: "make tea, check locks, look out the window"):
 *  1. answer the phone (the ring's own hint asks; no objective while it rings),
 *  2. switch the kettle on (`tea`),
 *  3. check the three locks while it boils (`locks`: the deadbolt, the knob lock, the chain,
 *     any order),
 *  4. pour the tea once it has boiled (`pour`; named even if she gets there first: she hears it
 *     come to the boil),
 *  5. look out of the window (`window`: standing at it, looking down at the street),
 *  6. 1.5 only: once the call is over, get some sleep (`sleep`: the couch).
 * The objective always names the first step not done, so a player who does them out of order
 * (pours before the locks, looks out early) is never told to do what is already done.
 *
 * Unreal: a small UObject (UNightRoutine) on the level Blueprint: the same booleans as
 * GameplayTags, `NextStep()` as here; objective ids come from DT_Objectives.
 */

/** The three locks of the front door (bit flags in RoutineState.locks). */
export const NIGHT_LOCKS = ['upper', 'lower', 'chain'] as const;
export type NightLock = (typeof NIGHT_LOCKS)[number];
export const ALL_LOCKS = 0b111;

export type NightStep = 'tea' | 'locks' | 'pour' | 'window' | 'sleep';

export interface RoutineState {
  answered: boolean;
  kettleOn: boolean;
  boiled: boolean;
  poured: boolean;
  /** Bit per lock checked (NIGHT_LOCKS order). */
  locks: number;
  windowSeen: boolean;
  callOver: boolean;
}

export function newRoutine(): RoutineState {
  return { answered: false, kettleOn: false, boiled: false, poured: false, locks: 0, windowSeen: false, callOver: false };
}

/** Mark a lock checked; returns true when this check completed the set of three. */
export function checkLock(s: RoutineState, lock: NightLock): boolean {
  const i = NIGHT_LOCKS.indexOf(lock);
  if (i < 0) return false;
  const was = s.locks;
  s.locks |= 1 << i;
  return was !== ALL_LOCKS && s.locks === ALL_LOCKS;
}

export function locksDone(s: RoutineState): boolean {
  return s.locks === ALL_LOCKS;
}

/**
 * The next step of the routine, or null when there is none to name (the phone still ringing;
 * everything done in 1.6, whose ending is the call's). `sleep`: whether the scene ends on the
 * couch (1.5).
 */
export function nextStep(s: RoutineState, sleep: boolean): NightStep | null {
  if (!s.answered) return null;
  // the goodnight ends the routine: a chore left undone is dropped (no kettle after "Night, Peta")
  if (sleep && s.callOver) return 'sleep';
  if (!s.kettleOn) return 'tea';
  if (!locksDone(s)) return 'locks';
  if (!s.poured) return 'pour';
  if (!s.windowSeen) return 'window';
  if (sleep && s.callOver) return 'sleep';
  return null;
}
