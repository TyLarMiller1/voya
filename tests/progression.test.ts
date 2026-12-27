import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DUCK_GAP_HOLD, DialogueSystem } from '../src/dialogue/DialogueSystem';
import { InteractionSystem } from '../src/interaction/InteractionSystem';
import { CutsceneSystem } from '../src/cutscenes/CutsceneSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { InputLocks } from '../src/core/Input';
import { CollisionWorld } from '../src/core/Collision';
import type { GameContext } from '../src/core/Game';
import type { GameState } from '../src/core/types';
import type { CutsceneDef, DialogueData, InteractableDef } from '../src/data/schema';

/**
 * ENG r2 #1/#5: a line a scene's progress waits on ("progression": true) must never be
 * cut by an examine or an interactable's cutscene; and a cutscene that does stop one
 * (it owns the frame) resolves it false, which scene code treats as the end of the line.
 * Real DialogueSystem, InteractionSystem and CutsceneSystem on one context.
 */

const dialogue: DialogueData = {
  version: 1,
  speakers: { leah: { name: 'LEAH' }, peter: { name: 'PETER' } },
  sequences: {
    talk: { scene: 't', progression: true, lines: [{ id: 't_010_peter', speaker: 'peter', text: 'Come and find me.', duration: 3 }] },
    look_badge: { scene: 't', lines: [{ id: 't_020_leah', speaker: 'leah', text: 'His badge.', duration: 1 }] },
    memory: { scene: 't', lines: [{ id: 't_030_leah', speaker: 'leah', text: 'We used to play here.', duration: 1 }] },
    cine: {
      scene: 't',
      lines: [
        { id: 't_040_peter', speaker: 'peter', text: 'Later.', duration: 1 },
        { id: 't_050_leah', speaker: 'leah', text: 'Later.', duration: 1 },
      ],
    },
  },
};

const badgeCut: CutsceneDef = {
  lockInput: true,
  skippable: true,
  duration: 3,
  actors: [],
  events: [
    { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 1.6, 0], lookAt: [0, 1.6, -1], fov: 50 } },
    { t: 2, do: 'camera', mode: 'first' },
  ],
};

/** Two lines with a 0.9 s gap (FEEL r2 #7: the duck pumped here), then a long gap. */
const talkCut: CutsceneDef = {
  lockInput: true,
  skippable: true,
  duration: 8,
  actors: [],
  events: [
    { t: 0, do: 'camera', mode: 'third', from: { pos: [0, 1.6, 0], lookAt: [0, 1.6, -1], fov: 50 } },
    { t: 0.5, do: 'line', id: 't_040_peter' },
    { t: 2.4, do: 'line', id: 't_050_leah' },
    { t: 7, do: 'camera', mode: 'first' },
  ],
};

const eye = new THREE.Vector3(0, 1.6, 0);
const badge: InteractableDef = { id: 'badge', pos: [0, 1.6, -1.2], radius: 0.1, prompt: 'Examine', examine: 'look_badge', actions: [{ do: 'cutscene', id: 'badge_cut' }] };

function setup(recorded = false) {
  const events = new EventBus<GameEvents>();
  const locks = new InputLocks();
  const ducks = new Set<string>();
  const prompts: (string | null)[] = [];
  let pressed = false;
  const camera = new THREE.PerspectiveCamera(65, 4 / 3, 0.05, 60);
  camera.position.copy(eye);
  camera.lookAt(new THREE.Vector3(...badge.pos));
  camera.updateMatrixWorld();
  const d = new DialogueSystem();
  const cs = new CutsceneSystem();
  const ctx = {
    state: 'playing' as GameState,
    events,
    flags: new Flags(events),
    data: { dialogue, cutscenes: { cutscenes: { badge_cut: badgeCut, talk_cut: talkCut } }, subtitles: { captions: {} }, ui: { controls: { buttons: { '0': 'A' } } } },
    input: {
      lock: (o: string, w?: { move?: boolean; look?: boolean }) => locks.lock(o, w),
      unlock: (o: string) => locks.unlock(o),
      isDown: () => false,
      wasPressed: (a: string) => a === 'interact' && pressed,
      lastDevice: 'kbm',
    },
    settings: { binding: () => 'KeyE', padButton: () => 0, get: () => true },
    hud: {
      showSubtitle: () => () => {},
      showCaption: () => () => {},
      finishTyping: () => true,
      setPrompt: (t: string | null) => prompts.push(t),
      showCard: vi.fn(),
      hideCard: vi.fn(),
      setSkipHint: vi.fn(),
      setCinematic: vi.fn(),
      showPhone: vi.fn(),
      hidePhone: vi.fn(),
      setPhoneHeld: vi.fn(),
    },
    assets: { manifest: { assets: {} }, has: () => recorded, load: () => Promise.resolve(), getAudio: () => (recorded ? {} : null), isPlaceholder: () => !recorded },
    audio: {
      play: () => ({ stop: vi.fn(), setVolume: vi.fn(), duration: recorded ? 0.75 : 0 }),
      duck: (owner: string, on: boolean) => (on ? ducks.add(owner) : ducks.delete(owner)),
    },
    renderer: { internalSize: { w: 320, h: 240 }, desaturate: 0, vignette: 1, setStatic: vi.fn(), staticShare: () => 0 },
    fade: { to: vi.fn(() => Promise.resolve(true)), cut: vi.fn() },
    objectives: { set: vi.fn() },
    scenes: { current: { id: 't', collision: new CollisionWorld() }, request: vi.fn(() => Promise.resolve()) },
    player: { camera, controlsCamera: true, position: new THREE.Vector3(0, 0, 0), yaw: 0 },
    activeCamera: camera as THREE.Camera,
    dialogue: d,
    cutscenes: cs,
    triggers: {
      isInside: () => false,
      hasFired: () => false,
      run: (actions: { do: string; id?: string }[]) => {
        for (const a of actions) if (a.do === 'cutscene' && a.id) void cs.play(a.id);
      },
    },
    setState(s: GameState) {
      if (ctx.state === s) return;
      const from = ctx.state;
      ctx.state = s;
      events.emit('game:state', { from, to: s });
    },
  };
  const g = ctx as unknown as GameContext;
  d.init(g);
  cs.init(g);
  const ia = new InteractionSystem();
  ia.init(g);
  ia.register(badge);
  const ends: { id: string; completed: boolean }[] = [];
  events.on('dialogue:sequenceEnd', (e) => ends.push(e));
  /** One frame in Game.tick's order: interaction, dialogue, cutscenes. */
  const frame = (dt = 1 / 60) => {
    if (ctx.state === 'playing') ia.update(dt, g);
    if (ctx.state === 'playing' || ctx.state === 'cutscene') {
      d.update(dt);
      cs.update(dt, g);
    }
  };
  const run = (secs: number) => {
    for (let t = 0; t < secs - 1e-9; t += 1 / 60) frame();
  };
  const press = () => {
    pressed = true;
    frame();
    pressed = false;
  };
  return { d, cs, ia, ctx, ends, run, press, prompts, ducks };
}

describe('progression lines', () => {
  it('an examine (and its cutscene) cannot cut a progression line: the prompt is held while it plays', async () => {
    const { d, cs, ia, ctx, ends, run, press } = setup();
    run(0.1);
    expect(ia.target?.id).toBe('badge'); // looking at the badge: its prompt is up
    const talk = d.play('talk');
    expect(d.progressionPlaying).toBe(true);
    run(0.5);
    press(); // E on the badge mid-line
    expect(ia.target).toBe(null);
    expect(cs.isPlaying).toBe(false);
    expect(d.currentOn('main')).toBe('talk');
    run(3);
    await expect(talk).resolves.toBe(true);
    expect(ends).toEqual([{ id: 'talk', completed: true }]);
    // the line over: the badge can be used again (examine + its cutscene)
    run(0.1);
    expect(ia.target?.id).toBe('badge');
    press();
    expect(cs.isPlaying).toBe(true);
    expect(ctx.state).toBe('cutscene');
  });

  it('a cutscene started some other way still stops the line (it owns the frame) and says so: completed false', async () => {
    const { d, cs, ends, run } = setup();
    const talk = d.play('talk');
    run(0.5);
    void cs.play('badge_cut');
    await expect(talk).resolves.toBe(false);
    expect(ends).toEqual([{ id: 'talk', completed: false }]);
    expect(d.progressionPlaying).toBe(false);
  });

  it('an ordinary play on the channel waits for the progression line instead of cutting it; stop() drops a waiting play', async () => {
    const { d, run, ends } = setup();
    const talk = d.play('talk');
    run(0.5);
    const mem = d.play('memory'); // e.g. a trigger's dialogue action
    expect(d.currentOn('main')).toBe('talk');
    run(2.6);
    await expect(talk).resolves.toBe(true);
    expect(d.currentOn('main')).toBe('memory');
    run(1.2);
    await expect(mem).resolves.toBe(true);
    expect(ends.map((e) => e.id)).toEqual(['talk', 'memory']);
    // a newer waiting play replaces the older one; stop() drops what waits
    void d.play('talk');
    const a = d.play('memory');
    const b = d.play('look_badge');
    await expect(a).resolves.toBe(false);
    d.stop();
    await expect(b).resolves.toBe(false);
    expect(d.isPlaying).toBe(false);
  });

  it('a progression play preempts another progression line, and a play waiting on the first keeps waiting', async () => {
    const { d, run } = setup();
    const first = d.play('talk');
    const mem = d.play('memory');
    const second = d.play('talk');
    await expect(first).resolves.toBe(false);
    expect(d.currentOn('main')).toBe('talk');
    run(3.2);
    await expect(second).resolves.toBe(true);
    run(1.2);
    await expect(mem).resolves.toBe(true);
  });

  it("a cutscene's lines hold the speech duck through a short gap, and let it go at a long one or when play resumes", async () => {
    const { cs, ctx, run, ducks } = setup(true);
    void cs.play('talk_cut');
    run(0.55);
    await new Promise((r) => setTimeout(r, 0));
    run(0.05);
    expect(ducks.size).toBeGreaterThan(0);
    // line 1 ends at 1.5, line 2 starts at 2.4: the duck never lets go between them
    let released = false;
    for (let t = 0; t < 2.2; t += 1 / 60) {
      run(1 / 60);
      await Promise.resolve();
      if (!ducks.size) released = true;
    }
    expect(released).toBe(false);
    expect(ducks.has('dialogue:main')).toBe(true);
    expect(ducks.has('dialogue:main:gap')).toBe(false); // line 2 took it over
    // line 2 ends at 3.4; nothing follows: the gap hold lasts DUCK_GAP_HOLD, then the room comes back
    run(1.1);
    expect(ducks.size).toBe(1);
    run(DUCK_GAP_HOLD);
    expect(ducks.size).toBe(0);
    expect(ctx.state).toBe('cutscene');
  });

  it('the gap duck is released at once when the cutscene hands back to play, or the dialogue is stopped', async () => {
    const { d, cs, ctx, run, ducks } = setup(true);
    void cs.play('talk_cut');
    run(0.55);
    await new Promise((r) => setTimeout(r, 0));
    run(1.05); // line 1 just over: gap held
    expect([...ducks]).toEqual(['dialogue:main:gap']);
    d.stop();
    expect(ducks.size).toBe(0);
    // and a played-through line while in play (not a cutscene) never holds a gap
    ctx.setState('playing');
    cs.stop();
    void d.playLine('t_040_peter');
    run(1.2);
    expect(ducks.size).toBe(0);
  });
});
