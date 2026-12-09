import type { Condition, DialogueChoice, DialogueLine } from '../data/schema';

/**
 * Dialogue choices, the pure rules (no DOM, no audio, no input device): which options a
 * choice point offers, which one is the default, and the plate's state from one frame to the
 * next (focus, the timeout, the arming delay). DialogueSystem owns the run and the side
 * effects (flags, branching, the HUD plate, the lock); tests/dialogueChoices.test.ts covers this.
 *
 * Data (dialogue.json): a line with `choices` is a choice point. The line is spoken first; when
 * its time is up the plate comes up in the subtitle band with the line's subtitle held above it,
 * and the run waits there. Each option is `{ id, text, setFlags?, goto?, sequence?, if?, default? }`:
 * `text` is a short UI label (never a spoken line: what Leah then says is the next line of the
 * script), `if` hides the option when its condition fails (a choice point with no option left is
 * passed by), `setFlags` are set on the pick, `goto` jumps to a later line of the same sequence,
 * `sequence` carries the run on into another sequence of the scene (the play() promise resolves
 * when that one ends). With neither, the run goes on with the next line.
 *
 * No input: `choiceTimeout` on the line (seconds of game time) picks the option marked
 * `default` (else the first) when it runs out, with a thin bar on the plate draining meanwhile;
 * without it the plate waits for as long as it takes. The demo's choice points all carry a
 * timeout: a conversation does not wait forever, and silence is itself a choice.
 *
 * Unreal: DT_DialogueChoices rows (one per option) and DT_Dialogue.ChoiceTimeout; the dialogue
 * subsystem's choice state and a UMG choice widget in the subtitle band.
 */

/** Seconds after the plate comes up (or the game resumes under it) before a press can pick. */
export const CHOICE_ARM = 0.3;
/** Most options a choice point may offer (validated). */
export const MAX_CHOICES = 3;
/** Fewest options a choice point may offer (validated). */
export const MIN_CHOICES = 2;
/** Longest option label, in characters (a short UI label, validated). */
export const CHOICE_LABEL_MAX = 24;

/** One frame of choice input (Input.choiceNav, or a pointer click on a row). */
export interface ChoiceNav {
  /** -1 = focus up, +1 = focus down, 0 = none. */
  step: number;
  /** A number key pressed: 1-based (0 = none). Picks that option at once. */
  digit: number;
  /** Confirm pressed (Interact, Enter, a mouse click): picks the focused option. */
  confirm: boolean;
  /** A row clicked with the pointer: its index (-1 = none). Picks it at once. */
  pick: number;
}

/** The options of a choice line that pass their `if` (in order). */
export function visibleChoices(line: DialogueLine, test: (c: Condition | undefined) => boolean): DialogueChoice[] {
  const out: DialogueChoice[] = [];
  const list = line.choices;
  if (!list) return out;
  for (let i = 0; i < list.length; i++) if (test(list[i].if)) out.push(list[i]);
  return out;
}

/** Index of the option a timeout picks: the one marked `default`, else the first. */
export function defaultChoice(options: readonly DialogueChoice[]): number {
  for (let i = 0; i < options.length; i++) if (options[i].default) return i;
  return 0;
}

/**
 * The plate's state: `count` options, the focused one (starts on the default), the time left
 * before the timeout picks (Infinity: none), and the arming delay (CHOICE_ARM: a key already on
 * its way down as the plate appears, or the press that closed the pause card, never picks).
 */
export class ChoiceState {
  focus: number;
  left: number;
  arm = CHOICE_ARM;
  /** The index picked (-1 until then). */
  picked = -1;

  constructor(
    readonly count: number,
    readonly defaultIndex: number,
    readonly timeout: number | undefined,
  ) {
    this.focus = Math.max(0, Math.min(count - 1, defaultIndex));
    this.left = timeout !== undefined && timeout > 0 ? timeout : Infinity;
  }

  /** The game came back from a pause under the plate: wait CHOICE_ARM again before a press counts. */
  rearm(): void {
    this.arm = CHOICE_ARM;
  }

  /** Share of the timeout still left (1 with none). */
  get remaining(): number {
    return this.left === Infinity || !this.timeout ? 1 : Math.max(0, this.left / this.timeout);
  }

  /**
   * One frame: `dt` of game time and this frame's input. Returns the index picked this frame
   * (and keeps it in `picked`), or -1. A pick happens once; later calls return -1.
   */
  update(dt: number, nav: ChoiceNav): number {
    if (this.picked >= 0 || this.count <= 0) return -1;
    if (this.arm > 0) {
      this.arm -= dt;
      // the focus may move while arming (nothing is picked by it); presses that pick wait
      if (nav.step) this.move(nav.step);
    } else {
      if (nav.pick >= 0 && nav.pick < this.count) return this.choose(nav.pick);
      if (nav.digit >= 1 && nav.digit <= this.count) return this.choose(nav.digit - 1);
      if (nav.step) this.move(nav.step);
      if (nav.confirm) return this.choose(this.focus);
    }
    if (this.left !== Infinity) {
      this.left -= dt;
      if (this.left <= 0) return this.choose(this.defaultIndex);
    }
    return -1;
  }

  private move(step: number): void {
    // held at the ends (a menu that wraps loses the player's place)
    this.focus = Math.max(0, Math.min(this.count - 1, this.focus + (step < 0 ? -1 : 1)));
  }

  private choose(i: number): number {
    this.picked = Math.max(0, Math.min(this.count - 1, i));
    this.focus = this.picked;
    return this.picked;
  }
}
