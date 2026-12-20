import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { CaptionStack } from '../src/ui/captionStack';
import { HushState, LUNGE_HUSH_MAX, LUNGE_HUSH_TAIL, SCARE_HUSH_TAIL, scareHushes, type HushMode } from '../src/ui/hushLogic';
import { wireHush } from '../src/ui/hushDirector';
import type { Hud } from '../src/ui/Hud';
import subtitles from '../src/data/subtitles.json';
import ui from '../src/data/ui.json';
import scares from '../src/data/scares.json';

describe('HushState (the dread hush)', () => {
  it('holds while any owner holds, by mode', () => {
    const h = new HushState();
    expect(h.full).toBe(false);
    expect(h.set('a', true)).toBe(true);
    expect(h.full && h.captions).toBe(true);
    h.set('b', true, { mode: 'captions' });
    expect(h.set('a', false)).toBe(true);
    // a captions-only owner keeps the one-caption rule, not the HUD's hush
    expect(h.full).toBe(false);
    expect(h.captions).toBe(true);
    h.set('b', false);
    expect(h.captions).toBe(false);
    expect(h.owners).toEqual([]);
  });

  it('one owner letting go never frees another', () => {
    const h = new HushState();
    h.set('scare:x', true);
    h.set('scene:p1:taking', true);
    h.set('scare:x', false);
    expect(h.full).toBe(true);
    expect(h.owners).toEqual(['scene:p1:taking']);
  });

  it('a tail keeps the hush after the owner lets go, on game time', () => {
    const h = new HushState();
    h.set('s', true);
    expect(h.set('s', false, { after: 2 })).toBe(false);
    expect(h.full).toBe(true);
    expect(h.update(1.9)).toBe(false);
    expect(h.full).toBe(true);
    expect(h.update(0.2)).toBe(true);
    expect(h.full).toBe(false);
  });

  it('a timed hold lets go by itself; letting go of nothing is a no-op', () => {
    const h = new HushState();
    h.set('lunge', true, { after: 3 });
    h.update(2.9);
    expect(h.full).toBe(true);
    h.update(0.2);
    expect(h.full).toBe(false);
    expect(h.set('nobody', false)).toBe(false);
    expect(h.set('nobody', false, { after: 1 })).toBe(false);
    expect(h.full).toBe(false);
  });

  it('a tail never lengthens a shorter timed hold; holding again cancels a tail', () => {
    const h = new HushState();
    h.set('l', true, { after: 0.5 });
    h.set('l', false, { after: 5 });
    h.update(0.6);
    expect(h.full).toBe(false);
    h.set('m', true);
    h.set('m', false, { after: 1 });
    h.set('m', true);
    h.update(10);
    expect(h.full).toBe(true);
  });

  it("'total' also fades the essential hints; it counts as full", () => {
    const h = new HushState();
    h.set('scene:p1:taking', true);
    expect(h.total).toBe(false);
    expect(h.set('scare:2_7_yank', true, { mode: 'total' })).toBe(true);
    expect(h.total && h.full && h.captions).toBe(true);
    h.set('scare:2_7_yank', false);
    expect(h.total).toBe(false);
    expect(h.full).toBe(true);
  });

  it('clear lets go of everything (scene exit)', () => {
    const h = new HushState();
    h.set('a', true);
    h.set('b', true, { mode: 'captions', after: 9 });
    expect(h.clear()).toBe(true);
    expect(h.full || h.captions).toBe(false);
    expect(h.clear()).toBe(false);
  });

  it('jump scares and the kinds that put something on her hush; a flicker or the follower does not', () => {
    expect(scareHushes('flicker', true)).toBe(true);
    expect(scareHushes('windowSlam', false)).toBe(true);
    expect(scareHushes('reflection', false)).toBe(true);
    expect(scareHushes('unfold', false)).toBe(true);
    expect(scareHushes('grab', false)).toBe(true);
    expect(scareHushes('flicker', false)).toBe(false);
    expect(scareHushes('footstepsStop', false)).toBe(false);
  });

  it("every one of the demo's four jump scares hushes", () => {
    const list = (scares as unknown as { scares: Record<string, { kind: Parameters<typeof scareHushes>[0]; jump?: boolean }> }).scares;
    for (const id of ['1_3_door_reflection', '1_7_window_slam', '2_6_eater_unfold', '2_7_yank']) {
      const s = list[id];
      expect(s, id).toBeTruthy();
      expect(scareHushes(s.kind, !!s.jump), id).toBe(true);
    }
  });
});

describe('CaptionStack.single (one sound caption during a hush)', () => {
  const stack = () => new CaptionStack<number>(() => {});

  it('the most important caption wins, the newest of equals', () => {
    const s = stack();
    s.setSingle(true);
    s.push('info', '[A lamp pops]', 2, 0);
    s.push('threat', '[A heavy crash]', 2, 0);
    expect(s.entries.map((e) => e.text)).toEqual(['[A heavy crash]']);
    // a lesser sound is refused while the threat is up
    expect(s.push('info', '[Cloth rips]', 2, 0).entry).toBeNull();
    // an equal one replaces it: the latest sound is the one heard
    s.push('threat', '[An inhuman shriek]', 2, 0);
    expect(s.entries.map((e) => e.text)).toEqual(['[An inhuman shriek]']);
    expect(s.sfx).toBe(1);
  });

  it('turning it on trims the band to its strongest caption; a line keeps its place', () => {
    const s = stack();
    s.push('line', 'Leah! Run!', 3, 0);
    s.push('threat', '[Static roars]', 2, 0);
    s.update(0);
    const t = stack();
    t.push('info', '[A lamp pops]', 2, 0);
    t.push('threat', '[Static roars]', 2, 0);
    expect(t.sfx).toBe(2);
    t.setSingle(true);
    expect(t.entries.map((e) => e.text)).toEqual(['[Static roars]']);
    expect(s.lines).toBe(1);
    expect(s.sfx).toBe(1);
  });

  it('off again, two captions may stack as before', () => {
    const s = stack();
    s.setSingle(true);
    s.setSingle(false);
    s.push('info', '[A lamp pops]', 2, 0);
    s.push('threat', '[Static roars]', 2, 0);
    expect(s.sfx).toBe(2);
  });
});

describe('wireHush (scares, lunges and the chase drive the hush)', () => {
  function rig() {
    const events = new EventBus<GameEvents>();
    const h = new HushState();
    const hud = {
      setHush: (owner: string, on: boolean, opts?: { mode?: HushMode; after?: number }) => void h.set(owner, on, opts),
      clearHush: () => void h.clear(),
    } as unknown as Hud;
    wireHush(events, hud);
    return { events, h };
  }

  it('a jump scare hushes from its start to a tail after its end', () => {
    const { events, h } = rig();
    events.emit('scare:start', { id: '1_7_window_slam', kind: 'windowSlam', jump: true });
    expect(h.full).toBe(true);
    // she cannot act in it: no hint either
    expect(h.total).toBe(true);
    events.emit('scare:end', { id: '1_7_window_slam', kind: 'windowSlam', completed: true });
    expect(h.full).toBe(true);
    h.update(SCARE_HUSH_TAIL + 0.01);
    expect(h.full).toBe(false);
  });

  it('a flicker leaves the HUD up', () => {
    const { events, h } = rig();
    events.emit('scare:start', { id: 'test_scare_flicker', kind: 'flicker', jump: false });
    expect(h.full).toBe(false);
  });

  it('a lunge hushes until a beat after it gets up, and at most LUNGE_HUSH_MAX without a rise', () => {
    const { events, h } = rig();
    events.emit('chase:start', { scene: '2_7', path: 'chase' });
    expect(h.full).toBe(false);
    expect(h.captions).toBe(true);
    events.emit('chase:lunge', { cause: 'slam', side: 1 });
    expect(h.full).toBe(true);
    events.emit('chase:rise', {});
    h.update(LUNGE_HUSH_TAIL - 0.1);
    expect(h.full).toBe(true);
    h.update(0.2);
    expect(h.full).toBe(false);
    events.emit('chase:lunge', { cause: 'skid', side: -1 });
    h.update(LUNGE_HUSH_MAX + 0.01);
    expect(h.full).toBe(false);
    expect(h.captions).toBe(true);
    events.emit('chase:end', { result: 'escaped' });
    expect(h.captions).toBe(false);
  });

  it('scene exit lets go of every hush', () => {
    const { events, h } = rig();
    events.emit('scare:start', { id: '2_7_yank', kind: 'grab', jump: true });
    events.emit('chase:start', { scene: '2_7', path: 'chase' });
    events.emit('scene:exit', { id: '2_7' });
    expect(h.full || h.captions).toBe(false);
  });
});

describe('captions describe sounds, briefly', () => {
  const caps = (subtitles as { captions: Record<string, { text: string }> }).captions;

  it('every caption is short and bracketed', () => {
    for (const [id, c] of Object.entries(caps)) {
      expect(c.text, id).toMatch(/^\[.+\]$/);
      expect(c.text.length, `${id}: "${c.text}" is long for a caption`).toBeLessThanOrEqual(52);
    }
  });

  it('no caption narrates the action instead of the sound (the owner\'s examples)', () => {
    const narrated = ['[Something tears her off her feet]', '[It crashes into it]', '[Her coat tears]', '[A struggle in the hall]'];
    const texts = Object.values(caps).map((c) => c.text);
    for (const n of narrated) expect(texts, n).not.toContain(n);
  });

  it('the hints a hush must not hide are the ones she needs to live through it', () => {
    const hints = (ui as unknown as { hints: Record<string, { essential?: boolean }> }).hints;
    for (const id of ['hold_still', 'crouch', 'chase_gap', 'chase_vault', 'chase_burst']) expect(hints[id]?.essential, id).toBe(true);
    for (const id of ['move', 'june_count', 'night_window', 'dawn_window', 'phone_redial']) expect(hints[id]?.essential, id).toBeFalsy();
  });
});
