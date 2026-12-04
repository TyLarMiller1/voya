import type { GameState, Surface } from './types';
import type { SettingsData } from './Settings';

/** The single list of event names and payloads. */
export interface GameEvents {
  'scene:enter': { id: string };
  'scene:exit': { id: string };
  'trigger:enter': { id: string; scene: string };
  'trigger:exit': { id: string; scene: string };
  'player:footstep': { surface: Surface; running: boolean; crouched: boolean };
  'player:stamina': { value: number };
  'interact:focus': { id: string | null };
  'interact:use': { id: string };
  'dialogue:line': { id: string };
  'dialogue:lineEnd': { id: string };
  'dialogue:sequenceEnd': { id: string };
  'dialogue:choice': { line: string; choice: string };
  'objective:set': { id: string };
  'flag:set': { key: string; value: boolean | number };
  'cutscene:start': { id: string };
  'cutscene:end': { id: string };
  'cutscene:custom': { name: string; payload?: unknown };
  'game:state': { from: GameState; to: GameState };
  'settings:changed': { key: keyof SettingsData };
  'stealth:spotted': Record<string, never>;
  'chase:caught': Record<string, never>;
  'save:written': { scene: string };
  /** Free-form events fired from JSON ("do": "emit"). */
  custom: { event: string; payload?: unknown };
}
