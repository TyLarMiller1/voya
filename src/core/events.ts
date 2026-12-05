import type { GameState, Surface } from './types';
import type { ScareId } from '../data/schema';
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
  'objective:set': { id: string };
  'flag:set': { key: string; value: boolean | number };
  'cutscene:start': { id: string };
  /** completed: reached its end (played through or skipped); false when stopped. */
  'cutscene:end': { id: string; completed: boolean; skipped: boolean };
  'cutscene:custom': { name: string; payload?: unknown };
  'game:state': { from: GameState; to: GameState };
  'settings:changed': { key: keyof SettingsData };
  'stealth:spotted': Record<string, never>;
  'chase:caught': Record<string, never>;
  'save:written': { scene: string; checkpoint: string | null };
  /** A scene trigger asked for a scare from the library (Phase 4 plays it). */
  'scare:play': { id: ScareId; payload?: unknown };
  /** The game paused (menu up, tab hidden, GL context lost) or resumed. */
  'game:paused': { paused: boolean; reason: 'menu' | 'hidden' | 'context' };
  /** Free-form events fired from JSON ("do": "emit"). */
  custom: { event: string; payload?: unknown };
}
