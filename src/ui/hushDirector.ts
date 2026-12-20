import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { Hud } from './Hud';
import { LUNGE_HUSH_MAX, LUNGE_HUSH_TAIL, SCARE_HUSH_TAIL, scareHushes } from './hushLogic';

/**
 * Drives the dread hush (Hud.setHush, rules in hushLogic.ts) from the game's own events, so no
 * scene hand-rolls it:
 *  - a scare that hushes (`scareHushes`: every jump, a slam, a reflection, an unfold, a grab, a
 *    static cutout) holds `scare:<id>` (mode 'total': she cannot act, so no hint either) from `scare:start` to SCARE_HUSH_TAIL s after `scare:end`;
 *  - a lunge in a chase holds `chase:lunge` from `chase:lunge` to LUNGE_HUSH_TAIL s after it gets
 *    up (`chase:rise`; at most LUNGE_HUSH_MAX s if the rise never comes);
 *  - a chase holds the one-caption rule (`chase`, mode 'captions') from `chase:start` to `chase:end`;
 *  - scene exit lets go of everything (scene beats a scene hushes itself: `BaseScene.hushHud`).
 * Unreal: the HUD subsystem bound to the same delegates.
 */
export function wireHush(events: EventBus<GameEvents>, hud: Hud): void {
  events.on('scare:start', (e) => {
    if (scareHushes(e.kind, e.jump)) hud.setHush(`scare:${e.id}`, true, { mode: 'total' });
  });
  events.on('scare:end', (e) => hud.setHush(`scare:${e.id}`, false, { after: SCARE_HUSH_TAIL }));
  events.on('chase:lunge', () => hud.setHush('chase:lunge', true, { after: LUNGE_HUSH_MAX }));
  events.on('chase:rise', () => hud.setHush('chase:lunge', false, { after: LUNGE_HUSH_TAIL }));
  events.on('chase:start', () => hud.setHush('chase', true, { mode: 'captions' }));
  events.on('chase:end', () => {
    hud.setHush('chase', false);
    hud.setHush('chase:lunge', false);
  });
  events.on('scene:exit', () => hud.clearHush());
}
