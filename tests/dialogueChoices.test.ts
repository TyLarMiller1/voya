import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DialogueSystem } from '../src/dialogue/DialogueSystem';
import { CHOICE_ARM, ChoiceState, defaultChoice, visibleChoices, type ChoiceNav } from '../src/dialogue/choiceLogic';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { InputLocks } from '../src/core/Input';
import type { GameContext } from '../src/core/Game';
import type { GameState } from '../src/core/types';
import type { DialogueData, DialogueLine } from '../src/data/schema';
import { KNOWN_KEYS, checkData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';
import { CHOICE_COLUMNS, choiceRowName, convertAll } from '../tools/export-unreal/convert.mjs';

/**
 * Dialogue choices: the pure rules (choiceLogic.ts), the DialogueSystem run through a choice
 * point (flags, goto, sequence, the timeout's default, a pause under the plate, a stop), the
 * validation and the Unreal table (DT_DialogueChoices).
 */

const NONE: ChoiceNav = { step: 0, digit: 0, confirm: false, pick: -1 };
const nav = (o: Partial<ChoiceNav>): ChoiceNav => ({ ...NONE, ...o });

describe('ChoiceState (choiceLogic)', () => {
  it('starts on the default, ignores picks while arming, then picks by digit, click or confirm', () => {
    const s = new ChoiceState(3, 1, undefined);
    expect(s.focus).toBe(1);
    expect(s.update(0.1, nav({ digit: 1 }))).toBe(-1); // arming: a press on its way down never picks
    expect(s.update(0.1, nav({ confirm: true }))).toBe(-1);
    expect(s.update(0.1, nav({ step: 1 }))).toBe(-1); // ...but the focus moves
    expect(s.focus).toBe(2);
    s.update(CHOICE_ARM, NONE);
    expect(s.update(0.016, nav({ digit: 1 }))).toBe(0);
    expect(s.picked).toBe(0);
    expect(s.update(0.016, nav({ digit: 3 }))).toBe(-1); // picked once
    const c = new ChoiceState(2, 0, undefined);
    c.update(1, NONE);
    expect(c.update(0.016, nav({ pick: 1 }))).toBe(1);
    const f = new ChoiceState(3, 0, undefined);
    f.update(1, NONE);
    f.update(0.016, nav({ step: 1 }));
    expect(f.update(0.016, nav({ confirm: true }))).toBe(1);
  });

  it('holds the focus at the ends (no wrap) and ignores digits past the options', () => {
    const s = new ChoiceState(2, 0, undefined);
    s.update(1, NONE);
    s.update(0.016, nav({ step: -1 }));
    expect(s.focus).toBe(0);
    s.update(0.016, nav({ step: 1 }));
    s.update(0.016, nav({ step: 1 }));
    expect(s.focus).toBe(1);
    expect(s.update(0.016, nav({ digit: 3 }))).toBe(-1);
  });

  it('a timeout picks the default (not the focus); without one it waits forever', () => {
    const s = new ChoiceState(3, 2, 4);
    s.update(1, nav({ step: -1 }));
    expect(s.focus).toBe(1);
    expect(s.remaining).toBeCloseTo(0.75);
    expect(s.update(2.9, NONE)).toBe(-1);
    expect(s.update(0.2, NONE)).toBe(2);
    const w = new ChoiceState(2, 0, undefined);
    expect(w.update(3600, NONE)).toBe(-1);
    expect(w.remaining).toBe(1);
  });

  it('rearm() makes a press wait again (back from the pause card)', () => {
    const s = new ChoiceState(2, 0, undefined);
    s.update(1, NONE);
    s.rearm();
    expect(s.update(0.016, nav({ confirm: true }))).toBe(-1);
    s.update(CHOICE_ARM, NONE);
    expect(s.update(0.016, nav({ confirm: true }))).toBe(0);
  });

  it('visibleChoices filters by `if`; defaultChoice is the marked one, else the first', () => {
    const line: DialogueLine = {
      id: 'x_010_a',
      speaker: 'a',
      text: 'Hm?',
      choices: [
        { id: 'one', text: 'One', if: { flag: 'f' } },
        { id: 'two', text: 'Two' },
        { id: 'three', text: 'Three', default: true },
      ],
    };
    const flags = new Set<string>();
    const test = (c: unknown) => !c || flags.has((c as { flag: string }).flag);
    expect(visibleChoices(line, test).map((c) => c.id)).toEqual(['two', 'three']);
    flags.add('f');
    expect(visibleChoices(line, test).map((c) => c.id)).toEqual(['one', 'two', 'three']);
    expect(defaultChoice(visibleChoices(line, test))).toBe(2);
    expect(defaultChoice([{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }])).toBe(0);
  });
});

const dialogue: DialogueData = {
  version: 1,
  speakers: { leah: { name: 'LEAH' }, rep: { name: 'REP' } },
  sequences: {
    talk: {
      scene: 't',
      lines: [
        {
          id: 't_010_rep',
          speaker: 'rep',
          text: 'A question.',
          duration: 1,
          choiceTimeout: 5,
          choices: [
            { id: 'quiet', text: 'Stay quiet', default: true, goto: 't_040_rep', setFlags: { push: 0 } },
            { id: 'ask', text: 'Ask', setFlags: { push: 1, asked: true } },
            { id: 'more', text: 'More', sequence: 'more', if: { flag: 'unlocked' } },
          ],
        },
        { id: 't_020_leah', speaker: 'leah', text: 'Where?', duration: 1 },
        { id: 't_030_rep', speaker: 'rep', text: 'Elsewhere.', duration: 1, if: { flag: 'asked' } },
        { id: 't_040_rep', speaker: 'rep', text: 'Goodbye.', duration: 1 },
      ],
    },
    more: { scene: 't', lines: [{ id: 't_050_rep', speaker: 'rep', text: 'More.', duration: 1 }] },
  },
};

function setup() {
  const events = new EventBus<GameEvents>();
  const locks = new InputLocks();
  let navNow = { step: 0, digit: 0, confirm: false };
  const hud = {
    showSubtitle: () => () => {},
    showCaption: () => () => {},
    setPrompt: vi.fn(),
    showPhone: vi.fn(),
    hidePhone: vi.fn(),
    setPhoneHeld: vi.fn(),
    showChoices: vi.fn(),
    setChoiceKeys: vi.fn(),
    setChoiceFocus: vi.fn(),
    setChoiceTime: vi.fn(),
    setChoiceHeld: vi.fn(),
    takeChoiceClick: () => -1,
    hideChoices: vi.fn(),
  };
  const ui = vi.fn();
  const d = new DialogueSystem();
  const camera = new THREE.PerspectiveCamera();
  const ctx = {
    state: 'playing' as GameState,
    events,
    flags: new Flags(events),
    data: { dialogue, cutscenes: { cutscenes: {} }, subtitles: { captions: {} }, ui: { controls: { buttons: { '0': 'A' } } } },
    input: {
      lock: (o: string, w?: { move?: boolean; look?: boolean }) => locks.lock(o, w),
      unlock: (o: string) => locks.unlock(o),
      isDown: () => false,
      wasPressed: () => false,
      lastDevice: 'kbm',
      choiceNav: () => navNow,
    },
    settings: { binding: () => 'KeyE', padButton: () => 0, get: () => true },
    hud,
    assets: { manifest: { assets: {} }, has: () => false, load: () => Promise.resolve(), getAudio: () => null, isPlaceholder: () => true },
    audio: { play: () => ({ stop: vi.fn(), setVolume: vi.fn(), duration: 0 }), duck: vi.fn(), ui },
    cutscenes: { isPlaying: false, holdsPlayer: false },
    triggers: { isInside: () => false, hasFired: () => false, run: vi.fn() },
    player: { camera },
    setState(s: GameState) {
      const from = ctx.state;
      ctx.state = s;
      events.emit('game:state', { from, to: s });
    },
  };
  const g = ctx as unknown as GameContext;
  d.init(g);
  const lines: string[] = [];
  events.on('dialogue:line', ({ id }) => lines.push(id));
  const picks: string[] = [];
  events.on('dialogue:choice', ({ choice }) => picks.push(choice));
  const run = (secs: number) => {
    for (let t = 0; t < secs - 1e-9; t += 1 / 60) if (ctx.state === 'playing' || ctx.state === 'cutscene') d.update(1 / 60);
  };
  const press = (n: Partial<typeof navNow>) => {
    navNow = { step: 0, digit: 0, confirm: false, ...n };
    run(1 / 60);
    navNow = { step: 0, digit: 0, confirm: false };
  };
  return { d, ctx, hud, locks, lines, picks, run, press, ui };
}

describe('DialogueSystem choices', () => {
  it('the plate comes up after the line, holds her feet, and a digit sets the flags and branches', async () => {
    const { d, ctx, hud, locks, lines, picks, run, press } = setup();
    const done = d.play('talk');
    run(1.2);
    expect(d.choosing).toBe(true);
    expect(d.choicesOn('main')).toEqual(['Stay quiet', 'Ask']);
    expect(hud.showChoices).toHaveBeenCalledTimes(1);
    // two options shown (the third's `if` fails), number keys on the keyboard, on the default
    expect(hud.showChoices.mock.calls[0][0]).toEqual(['Stay quiet', 'Ask']);
    expect(hud.showChoices.mock.calls[0][1]).toEqual(['1', '2']);
    expect(hud.showChoices.mock.calls[0][3]).toBe(0);
    expect(locks.move).toBe(false);
    run(CHOICE_ARM + 0.05);
    press({ digit: 2 });
    expect(picks).toEqual(['ask']);
    expect(ctx.flags.get('asked')).toBe(true);
    expect(ctx.flags.get('push')).toBe(1);
    expect(hud.hideChoices).toHaveBeenCalled();
    expect(locks.move).toBe(true);
    run(5);
    await expect(done).resolves.toBe(true);
    expect(lines).toEqual(['t_010_rep', 't_020_leah', 't_030_rep', 't_040_rep']);
  });

  it('no input: the timeout picks the default and its goto skips ahead', async () => {
    const { d, ctx, lines, picks, run } = setup();
    const done = d.play('talk');
    run(1 + 5.2);
    expect(picks).toEqual(['quiet']);
    expect(ctx.flags.get('push')).toBe(0);
    run(2);
    await expect(done).resolves.toBe(true);
    expect(lines).toEqual(['t_010_rep', 't_040_rep']);
  });

  it('an option may carry the run on into another sequence', async () => {
    const { d, ctx, lines, run, press } = setup();
    ctx.flags.set('unlocked', true);
    const done = d.play('talk');
    run(1 + CHOICE_ARM + 0.1);
    press({ step: 1 });
    press({ step: 1 });
    press({ confirm: true });
    run(2);
    await expect(done).resolves.toBe(true);
    expect(lines).toEqual(['t_010_rep', 't_050_rep']);
  });

  it('a choice survives the pause card: its time freezes, and the press that closed the card never picks', () => {
    const { d, ctx, picks, run, press } = setup();
    void d.play('talk');
    run(1 + 1);
    ctx.setState('paused');
    ctx.events.emit('game:paused', { paused: true, reason: 'menu' });
    run(30); // no updates while paused: the timeout cannot run out
    ctx.setState('playing');
    ctx.events.emit('game:paused', { paused: false, reason: 'menu' });
    expect(d.choosing).toBe(true);
    press({ confirm: true }); // the confirm that resumed the game
    expect(picks).toEqual([]);
    run(CHOICE_ARM + 0.05);
    press({ digit: 1 });
    expect(picks).toEqual(['quiet']);
  });

  it('stop() (QUIT TO TITLE, a scene exit) takes the plate and its lock down, nothing picked', async () => {
    const { d, hud, locks, picks, run } = setup();
    const done = d.play('talk');
    run(1.2);
    expect(d.choosing).toBe(true);
    d.stop();
    await expect(done).resolves.toBe(false);
    expect(d.choosing).toBe(false);
    expect(hud.hideChoices).toHaveBeenCalled();
    expect(locks.move).toBe(true);
    expect(picks).toEqual([]);
  });
});

describe('choice data', () => {
  it('validation: option count, labels, goto direction, branch sequences, defaults, timeouts', () => {
    const base = structuredClone(readGameData());
    const seq = (lines: unknown) => ({ ...base, dialogue: { ...base.dialogue, sequences: { ...base.dialogue.sequences, x_bad: { scene: 'test_room', lines } } } });
    const errs = (lines: unknown) => checkData(seq(lines) as never, sceneModuleFiles()).errors.join('\n');
    const L = (extra: Record<string, unknown>) => [{ id: 'test_900_leah', speaker: 'leah', text: 'Well?', duration: 1, ...extra }, { id: 'test_910_leah', speaker: 'leah', text: 'Fine.', duration: 1 }];
    expect(errs(L({ choices: [{ id: 'a', text: 'A' }] }))).toMatch(/2-3 options|between 2 and 3|options/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A' }, { id: 'a', text: 'B' }] }))).toMatch(/duplicate|unique/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A label far too long to read' }, { id: 'b', text: 'B' }] }))).toMatch(/label|long/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A', goto: 'test_900_leah' }, { id: 'b', text: 'B' }] }))).toMatch(/goto/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A', sequence: 'nope' }, { id: 'b', text: 'B' }] }))).toMatch(/sequence/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A', default: true }, { id: 'b', text: 'B', default: true }] }))).toMatch(/default/);
    expect(errs(L({ choiceTimeout: 5 }))).toMatch(/choiceTimeout/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], choiceTimeout: 500 }))).toMatch(/choiceTimeout/);
    expect(errs(L({ choices: [{ id: 'a', text: 'A', default: true }, { id: 'b', text: 'B', goto: 'test_910_leah', setFlags: { k: true } }], choiceTimeout: 8 }))).toBe('');
  });

  it("2.1's three ways and 2.4's line that only a hard push hears are in the data", () => {
    const data = structuredClone(readGameData());
    const offer = data.dialogue.sequences['2_1_offer'].lines;
    const c = offer[0].choices!;
    expect(c.map((o) => o.id)).toEqual(['quiet', 'polite', 'hard']);
    expect(c.find((o) => o.id === 'hard')!.setFlags).toMatchObject({ '2_1_pushed_hard': true });
    expect(offer.filter((l) => JSON.stringify(l.if ?? null).includes('2_1_pushed_hard')).map((l) => l.id)).toEqual(['2_1_060_rep', '2_1_070_leah']);
    const call = data.dialogue.sequences['2_4_call'].lines;
    expect(call.find((l) => l.id === '2_4_070_peta')!.if).toEqual({ flag: '2_1_pushed_hard' });
    expect(checkData(data, sceneModuleFiles()).errors).toEqual([]);
  });

  it('DT_DialogueChoices: one row per option, every choice key has a column', () => {
    for (const k of KNOWN_KEYS.choice) expect(CHOICE_COLUMNS[k], k).toBeDefined();
    const all = convertAll(structuredClone(readGameData())) as Record<string, Record<string, unknown>[]>;
    const rows = all.DT_DialogueChoices;
    const hard = rows.find((r) => r.Name === choiceRowName('2_1_040_rep', 'hard'))!;
    expect(hard.Line).toBe('2_1_040_rep');
    expect(hard.Order).toBe(2);
    expect(hard.Label).toBe('Push back hard');
    expect(rows.find((r) => r.Name === choiceRowName('2_1_040_rep', 'quiet'))!.IsDefault).toBe(true);
    expect(rows.find((r) => r.Name === choiceRowName('2_1_040_rep', 'quiet'))!.Goto).toBe('2_1_090_rep');
    const timed = all.DT_Dialogue.find((r) => r.Name === '2_1_040_rep')!;
    expect(timed.ChoiceTimeout).toBe(12);
  });
});
