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
  /** A chase began (ChaseSystem.start): the scene's id and the eater's path. */
  'chase:start': { scene: string; path: string };
  /** The eater lost her: `reason` sight (a wall between them) or burst (the dampener burned). */
  'chase:lost': { reason: 'sight' | 'burst' };
  /** The eater has her in sight again. */
  'chase:regained': Record<string, never>;
  /** The eater lunges at her (the near miss: it gathers itself to spring); `cause` what it will miss her on (lungeLogic.ts), `side` +1 her left. */
  'chase:lunge': { cause: 'slam' | 'skid' | 'tear'; side: number };
  /**
   * Its claws came down beside her and missed (it hit a solid first, or landed past her): her shot
   * of adrenaline is given; the scene plays her side (the look thrown toward it, the stumble on,
   * a tear at her coat for `tear`). `x y z` its chest there (world m).
   */
  'chase:miss': { cause: 'slam' | 'skid' | 'tear'; side: number; x: number; y: number; z: number };
  /**
   * Its body hit a solid on the lunge (the leap or the skid): `x y z` the point of impact (world m),
   * `speed` its speed into it (m/s), `surface` what it struck (by the collider's name: metal, wire,
   * brick).
   */
  'chase:slam': { x: number; y: number; z: number; speed: number; surface: 'metal' | 'wire' | 'brick' };
  /** It lies on the road after the miss (scrabbling), and it gets up (`chase:rise`). */
  'chase:down': Record<string, never>;
  'chase:rise': Record<string, never>;
  /** The eater caught her (not scripted): the fade and the restart follow. */
  'chase:caught': Record<string, never>;
  /** She reached the chase's scripted catch point: the scene takes the eater over. */
  'chase:scripted': Record<string, never>;
  /** The chase ended: caught, scripted, escaped (the path's end) or stopped (the scene, a scene exit). */
  'chase:end': { result: 'caught' | 'scripted' | 'escaped' | 'stopped' };
  /** A traversal move (ChaseSystem's Traversal): a vault started, or she entered / left a squeeze. */
  'traverse:vault': { id: string };
  'traverse:squeeze': { id: string; inside: boolean };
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
  /** She is back at the checkpoint's spawn after being caught, in a scene that restarts in place (GameScene.respawn). */
  'stealth:restart': { spawn: string };
  /** The dampener switched on or off (`empty`: it ran flat and died; `refused`: too flat to switch on). */
  'dampener:power': { on: boolean; empty: boolean; refused: boolean };
  /** The dampener's charge fell under its `low` share while in use. */
  'dampener:low': { level: number };
  /** The game paused (menu up, tab hidden, GL context lost) or resumed. */
  'game:paused': { paused: boolean; reason: 'menu' | 'hidden' | 'context' };
  /** Free-form events fired from JSON ("do": "emit"). */
  custom: { event: string; payload?: unknown };
}
