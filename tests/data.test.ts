import { describe, expect, it } from 'vitest';
import { checkData, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';

const fresh = (): GameData => structuredClone(readGameData());

describe('checkData', () => {
  it('the shipped JSON in src/data has no errors', () => {
    const { errors } = checkData(readGameData(), sceneModuleFiles());
    expect(errors).toEqual([]);
  });

  it('every pad button a card may name has a glyph (a reserved d-pad press reads "D-PAD ▲ is reserved", not "BUTTON 12")', async () => {
    const { padLabel, fill } = await import('../src/ui/keyLabel');
    const ui = readGameData().ui.controls;
    expect(padLabel(ui, 12)).toBe('D-PAD ▲');
    expect(fill(ui.padReserved, { button: padLabel(ui, 12) })).not.toMatch(/BUTTON \d/);
    for (const b of [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16]) expect(padLabel(ui, b)).not.toMatch(/^BUTTON/);
  });

  it('finds the scene files the same way the game does', () => {
    expect(sceneModuleFiles()).toContain('testRoom');
    expect(sceneModuleFiles()).not.toContain('index');
  });

  it('a scene module must be a real file in src/scenes', () => {
    const d = fresh();
    d.scenes.scenes.test_room.module = 'testRoomTypo';
    const { errors } = checkData(d, sceneModuleFiles());
    expect(errors.join('\n')).toMatch(/module.*testRoomTypo.*no file src\/scenes\/testRoomTypo\.ts/);
  });

  it('a scene with module null is fine (not built yet)', () => {
    const d = fresh();
    expect(d.scenes.scenes.p1.module).toBeNull();
    expect(checkData(d, sceneModuleFiles()).errors).toEqual([]);
  });

  it('checks a scene titleView (the title backdrop camera): [x, y, z] pos and look, fov 20..90, no stray keys', () => {
    const d = fresh();
    expect(d.scenes.scenes.test_room.titleView?.pos).toHaveLength(3);
    d.scenes.scenes.test_room.titleView = { pos: [0, 1], look: [0, 1, 'x'], fov: 120, aim: 1 } as never;
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/titleView: "pos" and "look" must be \[x, y, z\]/);
    expect(errors).toMatch(/titleView: "fov" must be 20\.\.90/);
    expect(errors).toMatch(/titleView.*unknown key "aim"/);
  });

  it('catches references to things that do not exist', () => {
    const d = fresh();
    d.scenes.scenes.test_room.triggers = [
      { id: 't1', shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], actions: [{ do: 'dialogue', sequence: 'nope' }] },
      { id: 't2', shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], actions: [{ do: 'objective', id: 'nope' }] },
      { id: 't2', shape: 'box', pos: [0, 0, 0], size: [0, 1, 1], actions: [{ do: 'scene', id: 'nowhere' }] },
      { id: 't4', shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], actions: [{ do: 'jump' } as never] },
    ];
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/unknown dialogue sequence "nope"/);
    expect(errors).toMatch(/unknown objective "nope"/);
    expect(errors).toMatch(/duplicate trigger id "t2"/);
    expect(errors).toMatch(/size must be positive/);
    expect(errors).toMatch(/unknown scene "nowhere"/);
    expect(errors).toMatch(/unknown action "do": "jump"/);
  });

  it('validates timer triggers and scare actions', () => {
    const d = fresh();
    d.scenes.scenes.test_room.triggers = [
      { id: 'ok', shape: 'timer', after: 12, actions: [{ do: 'scare', id: 'flicker' }] },
      { id: 'noAfter', shape: 'timer', after: -1, actions: [{ do: 'checkpoint' }] },
      { id: 'badScare', shape: 'timer', after: 1, actions: [{ do: 'scare', id: 'boo' as never }] },
      { id: 'badShape', shape: 'sphere' as never, actions: [{ do: 'checkpoint' }] } as never,
    ];
    const errors = checkData(d, sceneModuleFiles()).errors;
    const text = errors.join('\n');
    expect(text).not.toMatch(/trigger ok:/);
    expect(text).toMatch(/trigger noAfter: timer needs "after"/);
    expect(text).toMatch(/unknown scare "boo"/);
    expect(text).toMatch(/trigger badShape: unknown shape "sphere"/);
  });

  it('catches dialogue mistakes', () => {
    const d = fresh();
    const seq = d.dialogue.sequences.test_hello;
    seq.lines.push({ id: seq.lines[0].id, speaker: 'ghost', text: '' });
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/duplicate line id/);
    expect(errors).toMatch(/unknown speaker "ghost"/);
    expect(errors).toMatch(/empty text/);
  });

  it('checks ui.json: every menu string, placeholders, setting rows and values, pad glyphs, strip and action names', () => {
    const d = fresh();
    d.ui.title.tone = '';
    d.ui.pause.title = 'PAUSED {phase}';
    d.ui.controls.swapped = '{key} WAS {other}'; // fewer placeholders is fine
    (d.ui.title as Record<string, string>).build = 'PHASE 1';
    d.ui.strip.push({ label: 'jump', actions: ['jump' as never] } as never, { label: '', key: 'X', actions: ['run'] } as never);
    delete (d.ui.actions as Partial<typeof d.ui.actions>).suit;
    delete d.ui.settings.rows.reduceFlashing;
    d.ui.settings.rows.fov = 'FIELD OF VIEW';
    delete d.ui.settings.values.cameraMotion['0.5'];
    delete (d.ui.controls.pad as Partial<typeof d.ui.controls.pad>).left;
    delete d.ui.controls.buttons['3'];
    d.ui.controls.buttons['17'] = 'UP';
    delete (d.ui.hud as Partial<typeof d.ui.hud>).noSignal;
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/ui title\.tone: missing or empty/);
    expect(errors).toMatch(/ui pause\.title: unknown placeholder \{phase\}/);
    expect(errors).not.toMatch(/controls\.swapped/);
    expect(errors).toMatch(/ui title: unknown key "build"/);
    expect(errors).toMatch(/unknown action "jump"/);
    expect(errors).toMatch(/either "actions".*or "key"/);
    expect(errors).toMatch(/ui actions\.suit: missing/);
    expect(errors).toMatch(/ui settings\.rows\.reduceFlashing: missing/);
    expect(errors).toMatch(/ui settings\.rows: unknown key "fov"/);
    expect(errors).toMatch(/ui settings\.values\.cameraMotion\.0\.5: missing/);
    expect(errors).toMatch(/ui controls\.pad\.left: missing/);
    expect(errors).toMatch(/ui controls\.buttons\.3: missing/);
    expect(errors).toMatch(/ui controls\.buttons: unknown key "17"/);
    expect(errors).toMatch(/ui hud\.noSignal: missing/);
  });

  it('rejects misspelled or unknown keys everywhere, with a suggestion', () => {
    const d = fresh();
    const line = d.dialogue.sequences.test_hello.lines[0] as unknown as Record<string, unknown>;
    line.waitfor = { trigger: 'test_water' };
    (d.dialogue.sequences.test_hello as unknown as Record<string, unknown>).lockinput = true;
    const room = d.scenes.scenes.test_room as unknown as Record<string, unknown>;
    room.objectve = 'test_done';
    d.scenes.scenes.test_room.triggers = [
      { id: 't1', shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], onexit: [], actions: [{ do: 'dialogue', sequence: 'test_hello', seq: 1 } as never] } as never,
      { id: 't2', shape: 'timer', after: 1, pos: [0, 0, 0], actions: [{ do: 'checkpoint', id: 'a', spawn: 'nowhere' }] } as never,
      { id: 't3', shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], actions: [{ do: 'scene', id: 'test_room' }, { do: 'setFlag', key: 'k', value: true }] },
    ];
    d.subtitles.captions['sfx.drip'] = { text: '[Water drips]', seconds: 2, priority: 'loud' as never, colour: 'red' } as never;
    (d.objectives.objectives.test_done as Record<string, unknown>).hint = 'x';
    (d.cutscenes.cutscenes.test_corridor.events[7] as Record<string, unknown>).line = 'x';
    (d.links!.steam as Record<string, unknown>).href = 'x';
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/line test_010_leah: unknown key "waitfor" \(did you mean "waitFor"\?\)/);
    expect(errors).toMatch(/dialogue test_hello: unknown key "lockinput" \(did you mean "lockInput"\?\)/);
    expect(errors).toMatch(/scene test_room: unknown key "objectve" \(did you mean "objective"\?\)/);
    expect(errors).toMatch(/trigger t1: unknown key "onexit" \(did you mean "onExit"\?\)/);
    expect(errors).toMatch(/trigger t1 action "dialogue": unknown key "seq"/);
    expect(errors).toMatch(/trigger t2: unknown key "pos"/);
    expect(errors).toMatch(/checkpoint spawn "nowhere" is not a spawn of scene test_room/);
    expect(errors).toMatch(/trigger t3: actions after "scene" never run/);
    expect(errors).toMatch(/caption sfx\.drip: unknown key "colour"/);
    expect(errors).toMatch(/caption sfx\.drip: unknown priority "loud"/);
    expect(errors).toMatch(/objective test_done: unknown key "hint"/);
    expect(errors).toMatch(/cutscene test_corridor event at t=6\.6 "line": unknown key "line"/);
    expect(errors).toMatch(/links steam: unknown key "href"/);
  });

  it('cutscene events must fit inside the cutscene', () => {
    const d = fresh();
    d.cutscenes.cutscenes.zz = { lockInput: true, skippable: true, duration: 2, events: [{ t: 3, do: 'emit', event: 'x' }] };
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/after the cutscene ends/);
  });
  it('cutscenes: nothing after "scene", actors declared, camera moves timed, objectives known, ui skip hint', () => {
    const d = fresh();
    d.cutscenes.cutscenes.bad = {
      lockInput: true,
      skippable: true,
      duration: 5,
      actors: ['leah'],
      events: [
        { t: 2, do: 'scene', id: 'test_room' },
        { t: 3, do: 'flag', key: 'late', value: true },
        { t: 0, do: 'actor', id: 'ghost', action: 'show' },
        { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 1, 0], lookAt: [0, 1, -1] }, to: { fov: 30 } },
        { t: 1, do: 'camera', mode: 'first', from: { pos: [0, 1, 0], lookAt: [0, 1, -1] } },
        { t: 1, do: 'camera', mode: 'third', from: { pos: [0, 1, 0], lookAt: [0, 1, -1] }, ease: 'bounce' as never },
        { t: 1, do: 'objective', id: 'no_such_objective' },
        { t: 1, do: 'fade', color: 'black', duration: 1 },
      ],
    };
    const report = checkData(d, sceneModuleFiles());
    const errors = report.errors.join('\n');
    expect(errors).toMatch(/cutscene bad: events after "scene" never run .*"flag" at t=3/);
    expect(errors).toMatch(/cutscene bad: actor "ghost" is not in the cutscene's "actors" list/);
    expect(errors).toMatch(/a camera move \("to"\) needs a positive "duration"/);
    expect(errors).toMatch(/a "first" camera is Leah's eyes/);
    expect(errors).toMatch(/unknown ease "bounce"/);
    expect(errors).toMatch(/cutscene bad: unknown objective "no_such_objective"/);
    expect(errors).toMatch(/fade "color" must be "#rrggbb"/);
    expect(report.warnings.join('\n')).toMatch(/cutscene bad: events are not in time order/);
    (d.ui.hud as Record<string, string>).skipHold = 'HOLD {button} TO SKIP';
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/ui hud\.skipHold: unknown placeholder \{button\}/);
  });
});
