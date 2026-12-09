import type { GameState, Surface } from './types';
import type { ScareId, ScareKind } from '../data/schema';
import type { SettingsData } from './Settings';

/** The single list of event names and payloads. */
export interface GameEvents {
  'scene:enter': { id: string };
  'scene:exit': { id: string };
  'trigger:enter': { id: string; scene: string };
  'trigger:exit': { id: string; scene: string };
  'player:footstep': { surface: Surface; running: boolean; crouched: boolean };
  /** Leah brushed a soft prop (BoxCollider.soft): 0..1 by how hard she walked into it. Payload reused. */
  'player:brush': { intensity: number };
  'player:stamina': { value: number };
  'interact:focus': { id: string | null };
  'interact:use': { id: string };
  'dialogue:line': { id: string };
  'dialogue:lineEnd': { id: string };
  /** completed is false when the sequence was stopped or preempted by another play(). */
  'dialogue:sequenceEnd': { id: string; completed: boolean };
  'dialogue:choice': { line: string; choice: string };
  /** `quiet`: set without the objective cue (a scene keeping a held beat clean of UI sound). */
  'objective:set': { id: string; quiet?: boolean };
  'flag:set': { key: string; value: boolean | number };
  'cutscene:start': { id: string };
  /** completed: reached its end (played through or skipped); false when stopped. */
  'cutscene:end': { id: string; completed: boolean; skipped: boolean };
  'cutscene:custom': { name: string; payload?: unknown };
  'game:state': { from: GameState; to: GameState };
  'settings:changed': { key: keyof SettingsData };
  'chase:caught': Record<string, never>;
  'save:written': { scene: string; checkpoint: string | null };
  /** A trigger (or a cutscene emit) asked for a scare from the library: ScareSystem plays it (once). */
  'scare:play': { id: ScareId; payload?: unknown };
  /** A scare of the library started (ScareSystem). */
  'scare:start': { id: ScareId; kind: ScareKind; jump: boolean };
  /** A scare ended: `completed` false when it was stopped (scene exit, QUIT TO TITLE). */
  'scare:end': { id: ScareId; kind: ScareKind; completed: boolean };
  /** Leah's suit screen switched on or off (SuitOverlay); `auto`: by itself. */
  'suit:power': { on: boolean; auto: boolean };
  /** A stealth watcher's awareness changed (StealthSystem): `state` unaware | suspicious | alerted. */
  'stealth:state': { id: string; state: 'unaware' | 'suspicious' | 'alerted' };
  /** Leah has been seen (a watcher alerted): the fade and the restart follow. */
  'stealth:spotted': { id: string };
  /** The dampener switched on or off (`empty`: it ran flat and died; `refused`: too flat to switch on). */
  'dampener:power': { on: boolean; empty: boolean; refused: boolean };
  /** The dampener's charge fell under its `low` share while in use. */
  'dampener:low': { level: number };
  /** The game paused (menu up, tab hidden, GL context lost) or resumed. */
  'game:paused': { paused: boolean; reason: 'menu' | 'hidden' | 'context' };
  /** Free-form events fired from JSON ("do": "emit"). */
  custom: { event: string; payload?: unknown };
}
