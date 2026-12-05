import { describe, expect, it, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkData, checkScript, normaliseScriptText, SCRIPT_PATHS, type GameData } from '../src/data/validate';
import { readGameData, readScript, sceneModuleFiles } from '../vite.config';
import { ObjectiveSystem } from '../src/objectives/ObjectiveSystem';
import { SaveSystem } from '../src/save/SaveSystem';
import { PauseController, type PauseHost } from '../src/core/PauseController';
import { HoldRepeat, REPEAT_DELAY_MS, REPEAT_RATE_MS } from '../src/menus/holdRepeat';
import { sanitizeSettings, DEFAULT_SETTINGS } from '../src/core/Settings';
import { SETTING_ROWS } from '../src/menus/settingRows';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import type { GameContext } from '../src/core/Game';
import type { GameState } from '../src/core/types';
import type { DialogueData } from '../src/data/schema';
import { TriggerSystem } from '../src/core/Triggers';

const fresh = (): GameData => structuredClone(readGameData());

// ------------------------------------------------------------ objectives
describe('ObjectiveSystem: an objective belongs to its scene', () => {
  function setup() {
    const events = new EventBus<GameEvents>();
    const hud = { showObjective: vi.fn(), clearObjective: vi.fn() };
    const data = { objectives: { displaySeconds: 5, objectives: { a: { text: 'A' }, b: { text: 'B' } } }, scenes: { order: ['s1', 's2'] } };
    const ctx = { events, hud, data, flags: new Flags(events) } as unknown as GameContext;
    const obj = new ObjectiveSystem();
    obj.init(ctx);
    (ctx as unknown as { objectives: ObjectiveSystem }).objectives = obj;
    return { obj, ctx, hud };
  }
  const scene = (objective?: string | null) => ({ def: { objective } }) as never;

  it('is cleared on scene exit, so a scene without one starts with none', () => {
    const { obj, hud } = setup();
    obj.onSceneEnter(scene('a'));
    expect(obj.current).toBe('a');
    obj.onSceneExit();
    expect(obj.current).toBeNull();
    expect(hud.clearObjective).toHaveBeenCalled();
    obj.onSceneEnter(scene(undefined));
    expect(obj.current).toBeNull();
    obj.onSceneEnter(scene(null)); // explicit none
    expect(obj.current).toBeNull();
    obj.onSceneEnter(scene('b'));
    expect(obj.current).toBe('b');
  });

  it('the auto-save written on entry stores the new scene\'s objective, not the old one', () => {
    const { obj, ctx } = setup();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    const save = new SaveSystem();
    save.init(ctx);
    obj.onSceneEnter(scene('a'));
    obj.onSceneExit();
    obj.onSceneEnter(scene(undefined)); // s2 has no objective
    save.write({ scene: 's2' });
    expect(JSON.parse(store.get('distortedLight.save.v1')!).objective).toBeNull();
    vi.unstubAllGlobals();
  });
});

// ---------------------------------------------------------------- saves
describe('SaveSystem.restore during play', () => {
  it('goes through scenes.request (end of frame), never goTo, and loads the flags after the old scene exits', async () => {
    const events = new EventBus<GameEvents>();
    const flags = new Flags(events);
    flags.set('old', true);
    const order: string[] = [];
    const scenes = {
      goTo: vi.fn(),
      request: vi.fn(async () => {
        order.push(`exit:${String(flags.get('restored'))}`);
        events.emit('scene:exit', { id: 'x' });
        order.push(`enter:${String(flags.get('restored'))}`);
      }),
    };
    const ctx = { state: 'playing' as GameState, events, flags, scenes, data: { scenes: { scenes: { s1: {} }, order: ['s1'] } } } as unknown as GameContext;
    const save = new SaveSystem();
    save.init(ctx);
    await save.restore({ v: 2, scene: 's1', spawn: 'b', checkpoint: 'cp', objective: 'o', flags: { restored: true }, savedAt: 0 });
    expect(scenes.goTo).not.toHaveBeenCalled();
    expect(scenes.request).toHaveBeenCalledWith('s1', { spawn: 'b', checkpoint: 'cp', objective: 'o', restored: true });
    expect(order).toEqual(['exit:undefined', 'enter:true']);
    // from the title card (not in play) it is a plain goTo
    (ctx as { state: GameState }).state = 'menu';
    await save.restore({ v: 2, scene: 's1', flags: {}, savedAt: 0 });
    expect(scenes.goTo).toHaveBeenCalledTimes(1);
  });
});

// ------------------------------------------------------- pause -> title
describe('PauseController.toMenu (QUIT TO TITLE)', () => {
  it('closes the card without resuming, frees audio and the mouse, and leaves play for the menu', () => {
    const log: string[] = [];
    let state: GameState = 'playing';
    const host: PauseHost = {
      getState: () => state,
      setState: (s) => {
        state = s;
        log.push(`state:${s}`);
      },
      onHold: (held, reason) => log.push(`audio:${held ? 'held' : 'free'}(${reason})`),
      showPauseCard: () => log.push('card'),
      hideCard: () => log.push('nocard'),
      pointerLock: (on) => log.push(`lock:${on}`),
      noSignal: (on) => log.push(`nosignal:${on}`),
    };
    const pc = new PauseController(host);
    pc.pause();
    log.length = 0;
    pc.toMenu();
    expect(state).toBe('menu');
    expect(log).toEqual(['nocard', 'lock:false', 'audio:free(menu)', 'state:menu']);
    expect(pc.stoppedBy.size).toBe(0);
    pc.resume(); // a stale resume from the old card does nothing
    expect(state).toBe('menu');
  });
});

// ------------------------------------------------------- menus: repeat
describe('HoldRepeat (held d-pad / stick in menus)', () => {
  it('fires on press, again after 0.4 s, then every 0.08 s; never in bursts; release resets', () => {
    const r = new HoldRepeat();
    const fired: number[] = [];
    for (let t = 0; t <= 800; t += 16) if (r.update(true, t)) fired.push(t);
    expect(REPEAT_DELAY_MS).toBe(400);
    expect(REPEAT_RATE_MS).toBe(80);
    expect(fired[0]).toBe(0);
    expect(fired[1]).toBeGreaterThanOrEqual(400);
    expect(fired[1]).toBeLessThan(420);
    expect(fired.length).toBe(1 + 1 + Math.floor((800 - fired[1]) / 80));
    // a 1 s hitch fires once, not twelve times
    expect(r.update(true, 2000)).toBe(true);
    expect(r.update(true, 2016)).toBe(false);
    expect(r.update(false, 2032)).toBe(false);
    expect(r.update(true, 2048)).toBe(true); // a new press fires at once
  });
});

// --------------------------------------------------------- new settings
describe('Settings: pad invert Y, subtitle backing, mono audio', () => {
  it('have defaults, rows, and are sanitised', () => {
    expect(DEFAULT_SETTINGS.padInvertY).toBe(false);
    expect(DEFAULT_SETTINGS.monoAudio).toBe(false);
    expect(DEFAULT_SETTINGS.subtitleBackground).toBe(0.75);
    const keys = SETTING_ROWS.map((r) => r.key);
    expect(keys).toEqual(expect.arrayContaining(['padInvertY', 'subtitleBackground', 'monoAudio']));
    const s = sanitizeSettings({ padInvertY: 'yes', monoAudio: true, subtitleBackground: 0.6 });
    expect(s.padInvertY).toBe(false); // wrong type: default
    expect(s.monoAudio).toBe(true);
    expect(s.subtitleBackground).toBe(0.5); // snapped to the 0.25 step
    expect(sanitizeSettings({ subtitleBackground: 7 }).subtitleBackground).toBe(1);
  });
});

// --------------------------------------------------------- scene fades
describe('scene fades in the data', () => {
  it('a trigger "scene" action passes fadeOut / fadeIn to the scene change', () => {
    const request = vi.fn(async () => {});
    const ctx = { scenes: { changePending: false, request } } as unknown as GameContext;
    const t = new TriggerSystem();
    t.init(ctx);
    t.run([{ do: 'scene', id: 'p2', spawn: 'closet', fadeOut: 0, fadeIn: 2.5 }]);
    expect(request).toHaveBeenCalledWith('p2', { spawn: 'closet', autosave: true, fadeOut: 0, fadeIn: 2.5 });
  });

  it('the validator knows fadeIn / fadeOut on scenes, "scene" actions and cutscene "scene" events, and checks their range', () => {
    const d = fresh();
    Object.assign(d.scenes.scenes.test_room, { fadeIn: 0, fadeOut: 1.5 });
    d.scenes.scenes.test_room.triggers!.push({ id: 'door_out', shape: 'box', pos: [0, 1, 0], size: [1, 1, 1], actions: [{ do: 'scene', id: 'test_room', fadeOut: 0, fadeIn: 3 }] });
    expect(checkData(d, sceneModuleFiles()).errors).toEqual([]);
    Object.assign(d.scenes.scenes.test_room, { fadeIn: -1 });
    (d.scenes.scenes.test_room.triggers!.at(-1)!.actions[0] as { fadeIn: unknown }).fadeIn = 'slow';
    const errors = checkData(d, sceneModuleFiles()).errors.join('\n');
    expect(errors).toMatch(/scene test_room fadeIn: must be seconds/);
    expect(errors).toMatch(/door_out action "scene" fadeIn: must be seconds/);
  });

  it('"objective": null is a valid "no objective"; an unknown id is not', () => {
    const d = fresh();
    d.scenes.scenes.test_room.objective = null;
    expect(checkData(d, sceneModuleFiles()).errors).toEqual([]);
    d.scenes.scenes.test_room.objective = 'nope';
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/unknown objective "nope"/);
  });

  it('every controls-strip entry has a pad glyph (pause card on a gamepad)', () => {
    const d = fresh();
    delete (d.ui.strip[0] as { pad?: string }).pad;
    expect(checkData(d, sceneModuleFiles()).errors.join('\n')).toMatch(/ui strip\[0\]\.pad: missing or empty/);
  });
});

// ----------------------------------------------------------- script.md
describe('dialogue is word for word from script.md', () => {
  const script = readScript();

  it('script.md is looked for at the repository root, then src/data', () => {
    expect(SCRIPT_PATHS).toEqual(['script.md', 'src/data/script.md']);
    const root = join(__dirname, '..');
    const first = SCRIPT_PATHS.find((p) => existsSync(join(root, p)));
    expect(script?.path ?? null).toBe(first ?? null);
  });

  it('every non-test line in dialogue.json appears verbatim in script.md (skipped with a warning while it is absent)', () => {
    if (!script) {
      console.warn(`[script] script.md not found (${SCRIPT_PATHS.join(', ')}): the word-for-word check is skipped`);
      return;
    }
    expect(checkScript(readGameData().dialogue, script.text)).toEqual([]);
  });

  it('normalises whitespace, *emphasis*, escapes and quote styles, but not wording', () => {
    const text = '**LEAH:** I’m *early* for\n  being late… “Halcyon says.”';
    const dialogue = (t: string, id = '1_2_010_leah'): DialogueData => ({
      version: 1,
      speakers: { leah: { name: 'LEAH' } },
      sequences: { '1_2_talk': { scene: '1_2', lines: [{ id, speaker: 'leah', text: t }] } },
    });
    expect(normaliseScriptText('I’m  *early*\n')).toBe("I'm early");
    expect(checkScript(dialogue("I'm early for being late... \"Halcyon says.\""), text)).toEqual([]);
    expect(checkScript(dialogue("I'm *early* for being late…"), text)).toEqual([]);
    // a paraphrase fails, with the line named
    const bad = checkScript(dialogue("I'm early for being late again"), text);
    expect(bad.length).toBe(1);
    expect(bad[0]).toMatch(/1_2_010_leah.*not word for word/);
    // test_ sequences and sound captions are not script text
    expect(checkScript({ ...dialogue('anything'), sequences: { test_x: dialogue('anything').sequences['1_2_talk'] } }, text)).toEqual([]);
    const sound = dialogue('[Curfew sirens]');
    sound.sequences['1_2_talk'].lines[0].type = 'sound';
    expect(checkScript(sound, text)).toEqual([]);
  });
});
