import { describe, expect, it } from 'vitest';
import { checkData, type GameData } from '../src/data/validate';
import { readGameData, sceneModuleFiles } from '../vite.config';

const fresh = (): GameData => structuredClone(readGameData());

describe('checkData', () => {
  it('the shipped JSON in src/data has no errors', () => {
    const { errors } = checkData(readGameData(), sceneModuleFiles());
    expect(errors).toEqual([]);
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

  it('checks ui.json: title copy, controls strip entries and action names', () => {
    const d = fresh();
    d.ui.title.tone = '';
    d.ui.title.build = 'PHASE {phase}';
    d.ui.controls.push({ label: 'jump', actions: ['jump' as never] }, { label: '', key: 'X', actions: ['run'] } as never);
    delete (d.ui.actions as Partial<typeof d.ui.actions>).suit;
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/ui title\.tone: missing or empty/);
    expect(errors).toMatch(/unknown placeholder \{phase\}/);
    expect(errors).toMatch(/unknown action "jump"/);
    expect(errors).toMatch(/either "actions".*or "key"/);
    expect(errors).toMatch(/ui actions\.suit: missing/);
  });

  it('cutscene events must fit inside the cutscene', () => {
    const d = fresh();
    d.cutscenes.cutscenes.zz = { lockInput: true, skippable: true, duration: 2, events: [{ t: 3, do: 'emit', event: 'x' }] };
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/after the cutscene ends/);
  });
});
