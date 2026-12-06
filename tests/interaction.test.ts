import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { InteractionSystem, INTERACT_HOLD_DOT, INTERACT_LOOK_DOT, INTERACT_RANGE, resolveInteractable } from '../src/interaction/InteractionSystem';
import type { InteractableDef } from '../src/data/schema';
import { CollisionWorld } from '../src/core/Collision';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import type { GameContext } from '../src/core/Game';

const photo: InteractableDef = { id: 'photo', pos: [0, 0.85, -1.5], radius: 0.35, prompt: 'Examine' };
const eye = new THREE.Vector3(0, 1.6, 0);
const look = (pitchDeg: number, yawDeg = 0) => {
  const p = THREE.MathUtils.degToRad(pitchDeg);
  const y = THREE.MathUtils.degToRad(yawDeg);
  return new THREE.Vector3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
};

describe('InteractionSystem look cone', () => {
  it('offers the item only when looked at almost straight on (dot > 0.97) within 2 m', () => {
    // straight at the photo
    const at = new THREE.Vector3(0, 0.85 - 1.6, -1.5).normalize();
    expect(InteractionSystem.pick([photo], eye, at)?.id).toBe('photo');
    // looking at the ceiling light overhead: no prompt
    expect(InteractionSystem.pick([photo], eye, look(50))).toBeNull();
    // level gaze, 27 degrees above the photo: outside the cone
    expect(InteractionSystem.pick([photo], eye, look(0))).toBeNull();
    // 20 degrees to the side
    const side = at.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(20));
    expect(side.dot(at)).toBeLessThan(INTERACT_LOOK_DOT);
    expect(InteractionSystem.pick([photo], eye, side)).toBeNull();
  });

  it('holds the focused item with hysteresis: two items side by side do not flip the prompt', () => {
    // a photo and a deadbolt 0.12 m apart at 1 m: the gaze half-way between them, swaying a little
    const a: InteractableDef = { id: 'photo', pos: [-0.06, 1.6, -1], radius: 0.05, prompt: 'Look' };
    const b: InteractableDef = { id: 'bolt', pos: [0.06, 1.6, -1], radius: 0.05, prompt: 'Check' };
    let cur: InteractableDef | null = InteractionSystem.pick([a, b], eye, look(0, 3.4)); // a little toward the photo (left)
    expect(cur?.id).toBe('photo');
    for (const yaw of [0.6, -0.5, 0.7, -0.6, 0.3]) {
      cur = InteractionSystem.pick([a, b], eye, look(0, yaw), undefined, null, cur);
      expect(cur?.id).toBe('photo');
    }
    // clearly onto the bolt: it takes the focus
    cur = InteractionSystem.pick([a, b], eye, look(0, -3.4), undefined, null, cur);
    expect(cur?.id).toBe('bolt');
    // at the cone's edge the focused item stays (down to INTERACT_HOLD_DOT); a new one would not show
    const edge = Math.acos((INTERACT_LOOK_DOT + INTERACT_HOLD_DOT) / 2) * (180 / Math.PI);
    expect(InteractionSystem.pick([photo], eye, look(-24.8 + edge))).toBeNull();
    const held = InteractionSystem.pick([photo], eye, new THREE.Vector3(0, 0.85 - 1.6, -1.5).normalize());
    const off = new THREE.Vector3(0, 0.85 - 1.6, -1.5).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(edge));
    expect(InteractionSystem.pick([photo], eye, off)).toBeNull();
    expect(InteractionSystem.pick([photo], eye, off, undefined, null, held)?.id).toBe('photo');
  });

  it('ignores items beyond reach and respects conditions', () => {
    const far: InteractableDef = { ...photo, id: 'far', pos: [0, 1.6, -(INTERACT_RANGE + 0.2)] };
    expect(InteractionSystem.pick([far], eye, look(0))).toBeNull();
    const gated: InteractableDef = { ...photo, id: 'gated', pos: [0, 1.6, -1], if: { flag: 'x' } };
    const no = { test: () => false };
    expect(InteractionSystem.pick([gated], eye, look(0), no)).toBeNull();
    expect(InteractionSystem.pick([gated], eye, look(0), { test: () => true })?.id).toBe('gated');
  });
});

describe('InteractionSystem line of sight and radius', () => {
  const at = new THREE.Vector3(0, 0.85 - 1.6, -1.5).normalize();

  it('a wall or a closed door between the eye and the item hides it', () => {
    const world = new CollisionWorld();
    expect(InteractionSystem.pick([photo], eye, at, undefined, world)?.id).toBe('photo');
    // a door 0.8 m in front of Leah, across the whole view
    world.addBox({ min: new THREE.Vector3(-1, 0, -0.85), max: new THREE.Vector3(1, 2.2, -0.75), name: 'door' });
    expect(InteractionSystem.pick([photo], eye, at, undefined, world)).toBeNull();
  });

  it("radius: the item's own collider (or the crate under it) never hides it", () => {
    const world = new CollisionWorld();
    // the crate the photo sits on: its top is at the photo's centre height
    world.addBox({ min: new THREE.Vector3(-0.3, 0, -1.8), max: new THREE.Vector3(0.3, 0.86, -1.2), name: 'crate' });
    expect(InteractionSystem.pick([photo], eye, at, undefined, world)?.id).toBe('photo');
    // with no radius the crate's near edge blocks the ray
    expect(InteractionSystem.pick([{ ...photo, radius: 0 }], eye, at, undefined, world)).toBeNull();
  });

  it('a blocked best candidate does not hide a visible one in the cone', () => {
    const world = new CollisionWorld();
    const hidden: InteractableDef = { ...photo, id: 'hidden', pos: [0, 0.95, -1.75], radius: 0.05 };
    const seen: InteractableDef = { ...photo, id: 'seen', pos: [0.02, 1.0, -1.2], radius: 0.05 };
    world.addBox({ min: new THREE.Vector3(-1, 0, -1.6), max: new THREE.Vector3(1, 2.2, -1.5) });
    const toHidden = new THREE.Vector3(0, 0.95 - 1.6, -1.75).normalize();
    expect(InteractionSystem.pick([hidden, seen], eye, toHidden)?.id).toBe('hidden'); // no world: the better aim wins
    expect(InteractionSystem.pick([hidden, seen], eye, toHidden, undefined, world)?.id).toBe('seen');
  });
});

describe('InteractionSystem prompt and events', () => {
  function setup(device: 'kbm' | 'gamepad' = 'kbm', interactKey = 'KeyE') {
    const events = new EventBus<GameEvents>();
    const camera = new THREE.PerspectiveCamera();
    camera.position.copy(eye);
    camera.lookAt(new THREE.Vector3(...photo.pos));
    camera.updateMatrixWorld();
    const prompts: [string | null, string][] = [];
    const examined: unknown[] = [];
    let pressed = false;
    const settings = { binding: () => interactKey, padButton: (_a: string) => 0 };
    const input = { lastDevice: device as 'kbm' | 'gamepad', wasPressed: (a: string) => a === 'interact' && pressed };
    const dialogue = { inputLocked: false, play: (...a: unknown[]) => examined.push(a) };
    const ctx = {
      state: 'playing',
      events,
      flags: { test: () => true },
      settings,
      input,
      player: { camera, controlsCamera: true },
      scenes: { current: { collision: new CollisionWorld() } },
      dialogue,
      triggers: { run: () => {} },
      hud: { setPrompt: (t: string | null, k: string) => prompts.push([t, k]) },
      data: { ui: { controls: { buttons: { '0': 'A ✕', '5': 'RB' } } } },
    } as unknown as GameContext;
    const sys = new InteractionSystem();
    sys.init(ctx);
    sys.register({ ...photo, examine: 'look_photo' });
    return { sys, ctx, events, prompts, examined, settings, input, dialogue, press: (v: boolean) => (pressed = v) };
  }

  it('shows the key actually bound to Interact, and the pad button once the pad was used', () => {
    const { sys, ctx, prompts, events, settings, input } = setup('kbm', 'KeyR');
    sys.update(1 / 60, ctx);
    expect(prompts.at(-1)).toEqual(['Examine', 'R']);
    sys.update(1 / 60, ctx);
    expect(prompts.length).toBe(1); // not rewritten every frame
    input.lastDevice = 'gamepad';
    sys.update(1 / 60, ctx);
    expect(prompts.at(-1)).toEqual(['Examine', 'A ✕']);
    // a rebind while looking at it shows up at once
    input.lastDevice = 'kbm';
    settings.binding = () => 'KeyG';
    events.emit('settings:changed', { key: 'keyBindings' });
    sys.update(1 / 60, ctx);
    expect(prompts.at(-1)).toEqual(['Examine', 'G']);
    // and a pad remap (Interact on RB) the same way
    input.lastDevice = 'gamepad';
    settings.padButton = () => 5;
    events.emit('settings:changed', { key: 'padBindings' });
    sys.update(1 / 60, ctx);
    expect(prompts.at(-1)).toEqual(['Examine', 'RB']);
  });

  it('emits interact:focus on target changes and interact:use on use; examine plays on the main channel', () => {
    const { sys, ctx, events, examined, press, dialogue, prompts } = setup();
    const focus: (string | null)[] = [];
    const use: string[] = [];
    events.on('interact:focus', (p) => focus.push(p.id));
    events.on('interact:use', (p) => use.push(p.id));
    sys.update(1 / 60, ctx);
    press(true);
    sys.update(1 / 60, ctx);
    press(false);
    expect(focus).toEqual(['photo']);
    expect(use).toEqual(['photo']);
    expect(examined).toEqual([['look_photo', { channel: 'main' }]]);
    // a lockInput sequence plays: no prompt, nothing to use
    dialogue.inputLocked = true;
    press(true);
    sys.update(1 / 60, ctx);
    expect(focus).toEqual(['photo', null]);
    expect(prompts.at(-1)).toEqual([null, '']);
    expect(use).toEqual(['photo']);
  });
});

describe('resolveInteractable (scenes.json `at`: an interactable on a scene mark)', () => {
  const marks = { apt_photo: { pos: [0.6, 1.62, 2.395] as [number, number, number] } };
  it('puts an `at` interactable on its mark plus its offset', () => {
    const r = resolveInteractable({ id: 'p', at: 'apt_photo', offset: [0, -0.15, 0], radius: 0.3, prompt: 'Look' } as InteractableDef, marks);
    expect(r.pos?.[0]).toBeCloseTo(0.6);
    expect(r.pos?.[1]).toBeCloseTo(1.47);
    expect(r.pos?.[2]).toBeCloseTo(2.395);
  });
  it('leaves a `pos` interactable as written', () => {
    expect(resolveInteractable(photo, marks)).toBe(photo);
  });
});
