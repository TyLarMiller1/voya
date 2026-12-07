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
    expect(d.scenes.scenes['2_7'].module).toBeNull();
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
      { id: 'ok', shape: 'timer', after: 12, actions: [{ do: 'scare', id: 'test_flicker' }] },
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
      { id: 't3', shape: 'box', pos: [0, 0, 0], size: [1, 1, 1], actions: [{ do: 'scene', id: 'test_room' }, { do: 'flag', key: 'k', value: true }] },
    ];
    d.subtitles.captions['sfx.drip'] = { text: '[Water drips]', seconds: 2, priority: 'loud' as never, colour: 'red' } as never;
    (d.objectives.objectives.test_done as Record<string, unknown>).hint = 'x';
    (d.cutscenes.cutscenes.test_corridor.events.find((e) => e.do === 'line') as Record<string, unknown>).line = 'x';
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
  it('cutscenes: audio assets only (music on the music bus), cards need a duration, no lockInput sequences, state only after the hand-over', () => {
    const d = fresh();
    d.assets.assets['mus.wrongbus'] = { type: 'audio', bus: 'sfx', src: null };
    d.dialogue.sequences.zz_locked = { scene: 'test_room', lockInput: true, lines: [{ id: 'test_990_leah', speaker: 'leah', text: 'x' }] };
    const tex = Object.entries(d.assets.assets).find(([, a]) => a.type === 'texture')![0];
    d.cutscenes.cutscenes.bad = {
      lockInput: true,
      skippable: true,
      duration: 8,
      events: [
        { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 1, 0], lookAt: [0, 1, -1] } },
        { t: 0, do: 'sound', asset: tex },
        { t: 0, do: 'music', action: 'play', asset: 'mus.wrongbus' },
        { t: 0.5, do: 'card', text: 'NIGHT ONE' } as never,
        { t: 1, do: 'sequence', id: 'zz_locked' },
        { t: 2, do: 'camera', mode: 'first', duration: 1.5 },
        { t: 2.5, do: 'line', id: 'test_040_leah' }, // during the glide: fine
        { t: 3.5, do: 'flag', key: 'ok', value: true }, // state after the hand-over: fine
        { t: 4, do: 'sound', asset: 'sfx.drip' }, // Leah walks again: not cutscene business
        { t: 5, do: 'camera', mode: 'third', from: { pos: [0, 1, 0], lookAt: [0, 1, -1] } },
      ],
    };
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(new RegExp(`cutscene bad: sound "${tex.replace(/\./g, '\\.')}" is a texture, not audio`));
    expect(errors).toMatch(/cutscene bad: music "mus\.wrongbus" is on the sfx bus/);
    expect(errors).toMatch(/at t=0\.5: a card needs a positive "duration"/);
    expect(errors).toMatch(/cutscene bad: sequence "zz_locked" has "lockInput"/);
    expect(errors).toMatch(/Leah has her eyes and input back at t=3\.5 .*found "sound" at t=4, "camera" at t=5$/m);
    expect(errors).not.toMatch(/"line" at t=2\.5|"flag" at t=3\.5/);
    // the shipped corridor cutscene passes
    expect(checkData(fresh(), sceneModuleFiles()).errors).toEqual([]);
  });
  it('cutscene "sound" volume: a linear gain from 0 to 2; an interactable "sound" is a known audio asset', () => {
    const d = fresh();
    const ev = d.cutscenes.cutscenes.test_corridor.events.find((e) => e.do === 'sound') as { volume?: unknown };
    ev.volume = 3;
    const door = d.scenes.scenes.test_room.interactables!.find((i) => i.sound)!;
    door.sound = 'sfx.nope';
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/volume must be a number from 0 to 2/);
    expect(errors).toMatch(/sfx\.nope/);
  });
  it('phone calls: ring settings checked (on/off pairs, whole rings, seconds), onAnswer / onMissed are checked trigger actions', () => {
    const d = fresh();
    d.dialogue.sequences.zz_call = {
      scene: 'test_room',
      phoneCall: {
        caller: 'peter',
        ring: { pattern: [0.4, 0.2, 0.4], maxRings: 1.5, pickup: -1, volume: 9, typo: 1 } as never,
        onAnswer: [{ do: 'objective', id: 'no_such_objective' }],
        onMissed: [{ do: 'emit', event: 'missed' }],
      },
      lines: [{ id: 'test_980_peter', speaker: 'peter', text: 'x' }],
    };
    d.dialogue.sequences.zz_forever = { scene: 'test_room', phoneCall: { caller: 'peter', ring: true, onMissed: [{ do: 'emit', event: 'never' }] }, lines: [{ id: 'test_970_peter', speaker: 'peter', text: 'x' }] };
    const report = checkData(d, sceneModuleFiles());
    const errors = report.errors.join('\n');
    expect(errors).toMatch(/dialogue zz_call phoneCall\.ring: unknown key "typo"/);
    expect(errors).toMatch(/"pattern" must be on\/off pairs/);
    expect(errors).toMatch(/"maxRings" must be a whole number/);
    expect(errors).toMatch(/"pickup" must be seconds/);
    expect(errors).toMatch(/"volume" must be 0-4/);
    expect(errors).toMatch(/dialogue zz_call phoneCall\.onAnswer: unknown objective "no_such_objective"/);
    expect(report.warnings.join('\n')).toMatch(/dialogue zz_forever: phoneCall "onMissed" never runs/);
    // the shipped test call (double ring, 5 rings, objectives on answer / missed / hang-up) is valid
    expect(fresh().dialogue.sequences.test_call.phoneCall?.onAnswer).toEqual([{ do: 'objective', id: 'test_listen' }]);
    expect(fresh().dialogue.sequences.test_call.phoneCall?.onEnd).toEqual([{ do: 'objective', id: 'test_done' }]);
  });
  it('phone calls: onEnd (hang-up) actions are checked trigger actions', () => {
    const d = fresh();
    d.dialogue.sequences.test_call.phoneCall!.onEnd = [{ do: 'objective', id: 'no_such_objective' }];
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/dialogue test_call phoneCall\.onEnd: unknown objective "no_such_objective"/);
    (d.dialogue.sequences.test_call.phoneCall as unknown as Record<string, unknown>).onend = [];
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/unknown key "onend" \(did you mean "onEnd"\?\)/);
  });
  it('one name for setting a flag: "flag" in trigger actions and cutscene events; the old "setFlag" gets a did-you-mean', () => {
    const d = fresh();
    d.scenes.scenes.test_room.triggers!.push({ id: 'zz_old', shape: 'box', pos: [0, 1, 0], size: [1, 1, 1], actions: [{ do: 'setFlag', key: 'k', value: true } as never] });
    d.cutscenes.cutscenes.test_corridor.events.push({ t: 1, do: 'setFlag', key: 'k', value: true } as never);
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/trigger zz_old: unknown action "do": "setFlag" \(did you mean "flag"\?/);
    expect(errors).toMatch(/cutscene test_corridor event at t=1: unknown "do": "setFlag" \(did you mean "flag"\?/);
    // any other unknown "do" still gets the closest name
    d.cutscenes.cutscenes.test_corridor.events.push({ t: 1, do: 'camra' } as never);
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/unknown "do": "camra" \(did you mean "camera"\?\)/);
  });
  it('cutscene cameras: pos equal to lookAt (no direction) is rejected, a partial "to" checked with "from"; a lockInput cutscene needs a camera', () => {
    const d = fresh();
    d.cutscenes.cutscenes.zz_cam = {
      lockInput: false,
      skippable: true,
      duration: 4,
      events: [
        { t: 0, do: 'camera', mode: 'third', from: { pos: [1, 1.5, 2], lookAt: [1, 1.5, 2] } },
        { t: 1, do: 'camera', mode: 'third', from: { pos: [0, 1.5, 0], lookAt: [0, 1.5, -2] }, to: { pos: [0, 1.5, -2] }, duration: 1 },
        { t: 3, do: 'camera', mode: 'first', duration: 1 },
      ],
    };
    d.cutscenes.cutscenes.zz_frozen = { lockInput: true, skippable: true, duration: 2, events: [{ t: 0, do: 'emit', event: 'x' }] };
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/cutscene zz_cam event at t=0: camera\.from "pos" equals its "lookAt"/);
    expect(errors).toMatch(/cutscene zz_cam event at t=1: camera\.to "pos" equals its "lookAt"/);
    expect(errors).toMatch(/cutscene zz_frozen: "lockInput" is true but it has no "camera" event/);
  });

  it('cutscene events: a "third" cut carries its fov; an optional "name" (stable export row id) is unique and well-formed', () => {
    const d = fresh();
    d.cutscenes.cutscenes.zz_named = {
      lockInput: false,
      skippable: true,
      duration: 4,
      events: [
        { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 1.5, 0], lookAt: [0, 1.5, -2] }, name: 'wide' },
        { t: 1, do: 'emit', event: 'x', name: 'wide' },
        { t: 2, do: 'emit', event: 'y', name: '0150_camera' },
        { t: 3, do: 'emit', event: 'z', name: 'ok_name' },
      ],
    };
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/zz_named event at t=0: camera\.from needs "fov"/);
    expect(errors).toMatch(/zz_named: two events are named "wide"/);
    expect(errors).toMatch(/zz_named event at t=2: "name" must start with a letter/);
    expect(errors).not.toMatch(/ok_name/);
  });

  it("checks a line's volume (a quiet line: over 0 up to 1) and the 1.4 tall-man line uses it", () => {
    const d = fresh();
    const tall = d.dialogue.sequences['1_4_june_tall_man'].lines[0];
    expect(tall.volume).toBeGreaterThan(0);
    expect(tall.volume).toBeLessThan(1);
    tall.volume = 1.5;
    d.dialogue.sequences['1_4_june_star'].lines[0].volume = 0;
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/1_4_060_june[^\n]*"volume" is a linear gain/);
    expect(errors).toMatch(/1_4_010_june[^\n]*"volume" is a linear gain/);
  });
});
