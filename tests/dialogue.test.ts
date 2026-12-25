import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BROADCAST_VOLUME, DEFAULT_PICKUP, DEFAULT_RING_PATTERN, DUCK_GAP_HOLD, DialogueSystem, LINE_SOUND, TYPE_SOUND, PICKUP_SOUND, RING_AUDIO_GRACE, RING_SOUND, RINGBACK_SOUND } from '../src/dialogue/DialogueSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { InputLocks } from '../src/core/Input';
import type { GameContext } from '../src/core/Game';
import type { DialogueData } from '../src/data/schema';
import { SUBTITLE_PAGE_CHARS, subtitlePages } from '../src/dialogue/DialogueSystem';

const LONG_A = 'Good morning, citizens. Last night, zero suited citizens were lost in Districts Two through Nine.';
const LONG_B = "Zero. That's not luck. That's you, staying bright.";

const dialogue: DialogueData = {
  version: 1,
  speakers: { leah: { name: 'LEAH' }, peter: { name: 'PETER' } },
  sequences: {
    a: { scene: 't', lines: [{ id: 't_010_leah', speaker: 'leah', text: 'One two three.', duration: 2 }, { id: 't_020_leah', speaker: 'leah', text: 'Four.', duration: 1 }] },
    b: { scene: 't', lines: [{ id: 't_030_peter', speaker: 'peter', text: 'Bee.', duration: 1 }] },
    long: { scene: 't', lines: [{ id: 't_035_peter', speaker: 'peter', text: `${LONG_A} ${LONG_B}`, duration: 6 }] },
    gated: {
      scene: 't',
      lines: [
        { id: 't_040_leah', speaker: 'leah', text: 'Skipped.', duration: 1, if: { flag: 'seen' } },
        { id: 't_050_leah', speaker: 'leah', text: 'Shown.', duration: 1, if: { flag: 'seen', equals: false } },
      ],
    },
    waits: {
      scene: 't',
      lines: [
        { id: 't_060_peter', speaker: 'peter', text: 'Go to the corner.', duration: 1 },
        { id: 't_070_peter', speaker: 'peter', text: 'There.', duration: 1, waitFor: { trigger: 'corner', timeout: 30 } },
        { id: 't_080_peter', speaker: 'peter', text: 'Later.', duration: 1, delay: 2 },
      ],
    },
    voiced: { scene: 't', lines: [{ id: 't_090_peter', speaker: 'peter', text: 'A short phrase with quite a few words in it.', delivery: 'phone' }] },
    broadcast: {
      scene: 't',
      lines: [
        { id: 't_095_halcyon', speaker: 'halcyon', text: 'Good morning, citizens.', delivery: 'broadcast', duration: 2 },
        { id: 't_096_leah', speaker: 'leah', text: 'Sure.', duration: 1 },
      ],
    },
    call: {
      scene: 't',
      phoneCall: { caller: 'peter' },
      lines: [
        { id: 't_100_peter', speaker: 'peter', text: 'Still walking.', duration: 2 },
        { id: 't_110_peter', speaker: 'peter', text: 'Almost there.', duration: 2 },
      ],
    },
    chained: { scene: 't', onEnd: [{ do: 'objective', id: 'next' }], lines: [{ id: 't_115_leah', speaker: 'leah', text: 'Moving on.', duration: 1 }] },
    locked: { scene: 't', lockInput: true, lines: [{ id: 't_120_leah', speaker: 'leah', text: 'Hold still.', duration: 1 }] },
    ringing: { scene: 't', phoneCall: { caller: 'peter', ring: true }, lines: [{ id: 't_130_peter', speaker: 'peter', text: 'You picked up.', duration: 1 }] },
    ringsOut: {
      scene: 't',
      phoneCall: {
        caller: 'peter',
        ring: { maxRings: 2, pickup: 0.4, callBack: 2 },
        onAnswer: [{ do: 'objective', id: 'listen' }],
        onMissed: [{ do: 'objective', id: 'call_back' }],
        onEnd: [{ do: 'objective', id: 'done' }],
      },
      lines: [{ id: 't_140_peter', speaker: 'peter', text: 'There you are.', duration: 1 }],
    },
    gaps: {
      scene: 't',
      lines: [
        { id: 't_150_peter', speaker: 'peter', text: 'One.', duration: 1 },
        { id: 't_160_peter', speaker: 'peter', text: 'Two, after a breath.', duration: 1, delay: 0.6 },
        { id: 't_170_peter', speaker: 'peter', text: 'Three, after a long pause.', duration: 1, delay: DUCK_GAP_HOLD + 0.5 },
      ],
    },
  },
};

/** What a line stays up after its recording ends (DialogueSystem). */
const VOICE_TAIL = 0.25;
/** Every spoken line with its recording, as long as the line. */
const RECORDED: Record<string, number> = Object.fromEntries(Object.values(dialogue.sequences).flatMap((q) => q.lines.map((l) => [`voice.${l.id}`, (l.duration ?? 1) - VOICE_TAIL])));

function setup(voices: Record<string, number> = {}) {
  const events = new EventBus<GameEvents>();
  const shown: string[] = [];
  const removed: string[] = [];
  const played: { id: string; phone?: boolean; bus?: string; loop?: boolean; at?: number; until?: number; volume?: number; stopped: boolean; stop: ReturnType<typeof vi.fn> }[] = [];
  /** Speech duck owners currently held (AudioSystem.duck). */
  const ducks = new Set<string>();
  /** Trigger state as TriggerSystem reports it. */
  const inside = new Set<string>();
  const fired = new Set<string>();
  const locks = new InputLocks();
  const input = {
    locks,
    lock: (owner: string, what?: { move?: boolean; look?: boolean }) => locks.lock(owner, what),
    unlock: (owner: string) => locks.unlock(owner),
    get enabled(): boolean[] {
      return [locks.move, locks.look];
    },
  };
  /** Trigger actions run by the dialogue system (phoneCall onAnswer / onMissed). */
  const actions: unknown[] = [];
  const ctx = {
    input,
    triggers: { isInside: (id: string) => inside.has(id), hasFired: (id: string) => fired.has(id), run: (a: unknown[]) => actions.push(...a) },
    events,
    flags: new Flags(events),
    data: { dialogue, subtitles: { captions: { [RING_SOUND]: { text: '[Phone ringing]', seconds: 2, priority: 'info' } } } },
    hud: {
      showSubtitle: (_s: string | null, text: string) => {
        shown.push(text);
        return () => removed.push(text);
      },
      showCaption: (text: string) => {
        shown.push(text);
        return () => removed.push(text);
      },
      showPhone: vi.fn(),
      hidePhone: vi.fn(),
      setPhoneHeld: vi.fn(),
      setPhoneHint: vi.fn(),
    },
    assets: {
      manifest: { assets: {} },
      has: (id: string) => id in voices,
      load: () => Promise.resolve(),
      getAudio: (id: string) => (id in voices ? {} : null),
      isPlaceholder: () => false,
    },
    audio: {
      play: (id: string, o: { phone?: boolean; bus?: string }) => {
        const h = { id, ...o, stopped: false, duration: voices[id], stop: vi.fn(() => (h.stopped = true)) };
        played.push(h);
        return h;
      },
      duck: (owner: string, on: boolean) => (on ? ducks.add(owner) : ducks.delete(owner)),
    },
  } as unknown as GameContext;
  const d = new DialogueSystem();
  d.init(ctx);
  const lines: string[] = [];
  events.on('dialogue:line', ({ id }) => lines.push(id));
  const ends: { id: string; completed: boolean }[] = [];
  events.on('dialogue:sequenceEnd', (e) => ends.push(e));
  /** Run the system for `secs` of game time in 1/60 s frames. */
  const run = (secs: number) => {
    for (let t = 0; t < secs; t += 1 / 60) d.update(1 / 60);
  };
  return { d, ctx, events, shown, removed, played, lines, ends, run, inside, fired, input, ducks, actions };
}

/** Phone sounds present in the manifest. */
const PHONE_SOUNDS = { [RING_SOUND]: 1, [PICKUP_SOUND]: 0.1, [LINE_SOUND]: 2 };

/** Let the call's sounds "load" (a resolved Promise.all). */
async function loaded() {
  for (let i = 0; i < 3; i++) await Promise.resolve();
}

/** Make `ctx.input.wasPressed` read from a set. */
function presses(ctx: GameContext): Set<string> {
  const pressed = new Set<string>();
  (ctx.input as unknown as { wasPressed: (a: string) => boolean }).wasPressed = (a) => pressed.has(a);
  return pressed;
}

describe('DialogueSystem', () => {
  it('fromLine starts a sequence at that line (a restore resuming a call); an unknown line warns and plays from the start', async () => {
    const { d, lines, run } = setup();
    const done = d.play('call', { fromLine: 't_110_peter' });
    await loaded();
    run(3);
    await expect(done).resolves.toBe(true);
    expect(lines).toEqual(['t_110_peter']);
    lines.length = 0;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const again = d.play('call', { fromLine: 't_999_nobody' });
      await loaded();
      run(5);
      await expect(again).resolves.toBe(true);
      expect(lines).toEqual(['t_100_peter', 't_110_peter']);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('a ringing call rings a double ring (two bursts, then quiet) until Phone answers; pickup click, line hiss, a beat, then the line', async () => {
    const { d, ctx, lines, played, run, shown, removed } = setup(PHONE_SOUNDS);
    const pressed = presses(ctx);
    const done = d.play('ringing');
    await loaded();
    run(0.1);
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'incoming');
    expect(d.ringing).toBe(true);
    const cycle = DEFAULT_RING_PATTERN.reduce((a, b) => a + b, 0);
    expect(DEFAULT_RING_PATTERN.length).toBe(4); // on, off, on, off: a double ring
    const bursts = () => played.filter((p) => p.id === RING_SOUND);
    expect(bursts().length).toBe(1);
    run(DEFAULT_RING_PATTERN[0] + 0.05);
    expect(bursts()[0].stop).toHaveBeenCalled(); // each burst is cut at the end of its "on" step
    run(DEFAULT_RING_PATTERN[1]);
    expect(bursts().length).toBe(2); // the second ring of the pair
    run(cycle - 0.5);
    expect(bursts().length).toBe(3); // next cycle
    expect(lines).toEqual([]);
    // "[Phone ringing]" went up once and stays for as long as it rings
    expect(shown.filter((s) => s === '[Phone ringing]').length).toBe(1);
    expect(removed).not.toContain('[Phone ringing]');
    pressed.add('phone');
    run(1 / 60);
    pressed.clear();
    expect(removed).toContain('[Phone ringing]'); // gone the moment it is answered
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'connected');
    expect(d.ringing).toBe(false);
    expect(played.some((p) => p.id === PICKUP_SOUND)).toBe(true);
    const hiss = played.find((p) => p.id === LINE_SOUND)!;
    expect(hiss).toMatchObject({ bus: 'voice', phone: true, loop: true });
    expect(lines).toEqual([]); // the open line first: no word on the frame of the press
    run(DEFAULT_PICKUP - 0.1);
    expect(lines).toEqual([]);
    run(0.15);
    expect(lines).toEqual(['t_130_peter']);
    run(1.2);
    await expect(done).resolves.toBe(true);
    expect(hiss.stop).toHaveBeenCalled(); // the line closes with the call
  });

  it('dropLine: the open line dies and the panel stops counting (ended, clock frozen); no-op while it rings', async () => {
    const { d, ctx, played, run } = setup(PHONE_SOUNDS);
    const pressed = presses(ctx);
    void d.play('ringing');
    await loaded();
    run(0.1);
    d.dropLine(); // still ringing: nothing to drop
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'incoming');
    pressed.add('phone');
    run(1 / 60);
    pressed.clear();
    const hiss = played.find((p) => p.id === LINE_SOUND)!;
    d.dropLine();
    expect(hiss.stop).toHaveBeenCalled();
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'ended');
  });

  it('unanswered: rings out after maxRings (MISSED, onMissed), Phone calls back (CALLING, ring-back in the earpiece), then onAnswer and the lines', async () => {
    const { d, ctx, lines, played, run, actions, removed } = setup(PHONE_SOUNDS);
    const pressed = presses(ctx);
    const done = d.play('ringsOut');
    await loaded();
    const cycle = DEFAULT_RING_PATTERN.reduce((a, b) => a + b, 0);
    run(cycle * 2 - 0.2);
    expect(d.ringing).toBe(true);
    expect(d.rings).toBe(1);
    run(0.3);
    expect(d.ringing).toBe(false);
    expect(d.missed).toBe(true);
    expect(removed).toContain('[Phone ringing]');
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'missed');
    expect(ctx.hud.setPhoneHint).toHaveBeenLastCalledWith('', 'callBack');
    expect(actions).toEqual([{ do: 'objective', id: 'call_back' }]);
    const ringsBefore = played.filter((p) => p.id === RING_SOUND).length;
    run(10); // it waits for Leah
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(ringsBefore);
    expect(lines).toEqual([]);
    pressed.add('phone');
    run(1 / 60);
    pressed.clear();
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'dialing');
    run(1);
    const ringBack = played.filter((p) => p.id === RING_SOUND).slice(ringsBefore);
    expect(ringBack.length).toBeGreaterThan(0);
    expect(ringBack[0]).toMatchObject({ phone: true, bus: 'voice' }); // in the earpiece
    run(1.1);
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'connected');
    expect(actions).toEqual([
      { do: 'objective', id: 'call_back' },
      { do: 'objective', id: 'listen' },
    ]);
    run(0.5);
    expect(lines).toEqual(['t_140_peter']);
    run(1.1);
    await expect(done).resolves.toBe(true);
    // Leah hangs up: the handset clack, then onEnd (the call's objective is done)
    expect(actions.at(-1)).toEqual({ do: 'objective', id: 'done' });
    expect(played.filter((p) => p.id === PICKUP_SOUND).length).toBe(2);
  });

  it("a sequence's onEnd (1.4's chain) runs when it plays through or is cut short in play, never on the way out, never for playLine", async () => {
    const { d, ctx, run, actions } = setup();
    const c = ctx as unknown as { state: string };
    c.state = 'playing';
    const done = d.play('chained');
    run(1.2);
    await expect(done).resolves.toBe(true);
    expect(actions).toEqual([{ do: 'objective', id: 'next' }]);
    // stopped during play (preempted by an examine, a cutscene): the chain still moves on
    actions.length = 0;
    void d.play('chained');
    run(0.3);
    d.stop('main');
    expect(actions).toEqual([{ do: 'objective', id: 'next' }]);
    // stopped from the pause card (QUIT TO TITLE): nothing runs
    actions.length = 0;
    void d.play('chained');
    run(0.3);
    c.state = 'paused';
    d.stop();
    expect(actions).toEqual([]);
    // one line of it on its own is not the sequence
    c.state = 'playing';
    const one = d.playLine('t_115_leah');
    run(1.2);
    await expect(one).resolves.toBe(true);
    expect(actions).toEqual([]);
  });

  it('onEnd runs only when the call is heard to its end: a call stopped mid-way (scene exit, another call) runs none', async () => {
    const { d, ctx, run, actions } = setup(PHONE_SOUNDS);
    const pressed = presses(ctx);
    void d.play('ringsOut');
    await loaded();
    pressed.add('phone');
    run(1 / 60);
    pressed.clear();
    run(0.6);
    d.stop('phone');
    run(2);
    expect(actions).toEqual([{ do: 'objective', id: 'listen' }]);
  });

  it('ring on the audio clock (FEEL r2 #6): bursts are scheduled at exact pattern times whatever the frame rate; nothing rings after the last cycle', async () => {
    const { d, ctx, played } = setup(PHONE_SOUNDS);
    const ac = { currentTime: 100, state: 'running' };
    (ctx.audio as unknown as { ctx: typeof ac }).ctx = ac;
    void d.play('ringsOut'); // maxRings 2
    await loaded();
    // ragged frames around 23 fps: the audio clock moves with real time, the frames jitter
    const frames = [0.031, 0.052, 0.044, 0.061, 0.038, 0.049];
    let i = 0;
    const step = (secs: number) => {
      for (let t = 0; t < secs; ) {
        const f = frames[i++ % frames.length];
        ac.currentTime += f;
        t += f;
        d.update(f);
      }
    };
    d.update(0); // the ring starts on this frame's clock
    const t0 = ac.currentTime;
    step(9);
    const bursts = played.filter((p) => p.id === RING_SOUND);
    const cycle = DEFAULT_RING_PATTERN.reduce((a, b) => a + b, 0);
    const want = [0, 0.6, cycle, cycle + 0.6];
    expect(bursts.length).toBe(want.length); // two cycles, then MISSED: no third pair scheduled ahead
    const lead = bursts[0].at! - t0;
    expect(lead).toBeGreaterThanOrEqual(0);
    expect(lead).toBeLessThan(0.05);
    bursts.forEach((b, k) => {
      expect(b.at! - bursts[0].at!).toBeCloseTo(want[k], 9); // sample-exact spacing, no frame jitter
      expect(b.until! - b.at!).toBeCloseTo(DEFAULT_RING_PATTERN[0], 9); // each cut at the end of its "on" step
    });
    expect(d.missed).toBe(true);
    // missed once the second cycle's quiet step has passed on the audio clock, not before
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'missed');
  });

  it('a call held by a cutscene: the bursts already scheduled are stopped, and the panel steps off screen until the cutscene lets go', async () => {
    const { d, ctx, played } = setup(PHONE_SOUNDS);
    const ac = { currentTime: 5, state: 'running' };
    (ctx.audio as unknown as { ctx: typeof ac }).ctx = ac;
    const c = ctx as unknown as { state: string; cutscenes: { holdsPlayer: boolean } };
    c.state = 'playing';
    c.cutscenes = { holdsPlayer: false };
    void d.play('ringing');
    await loaded();
    for (let k = 0; k < 40; k++) {
      ac.currentTime += 1 / 60;
      d.update(1 / 60);
    }
    expect(ctx.hud.setPhoneHeld).not.toHaveBeenCalledWith(true);
    c.state = 'cutscene';
    c.cutscenes.holdsPlayer = true;
    d.update(1 / 60);
    expect(ctx.hud.setPhoneHeld).toHaveBeenLastCalledWith(true);
    for (const b of played.filter((p) => p.id === RING_SOUND)) expect(b.stop).toHaveBeenCalled();
    c.state = 'playing';
    c.cutscenes.holdsPlayer = false;
    d.update(1 / 60);
    expect(ctx.hud.setPhoneHeld).toHaveBeenLastCalledWith(false);
  });

  it('a call that starts during a cutscene shows no INCOMING panel over the shot', async () => {
    const { d, ctx } = setup(PHONE_SOUNDS);
    const c = ctx as unknown as { state: string; cutscenes: { holdsPlayer: boolean } };
    c.state = 'cutscene';
    c.cutscenes = { holdsPlayer: true };
    void d.play('ringing');
    expect(ctx.hud.setPhoneHeld).toHaveBeenLastCalledWith(true);
  });

  it('a cutscene holds the ring: no bursts, no caption, Phone ignored, the count frozen; it rings again after', async () => {
    const { d, ctx, played, run, removed, shown } = setup(PHONE_SOUNDS);
    const pressed = presses(ctx);
    const c = ctx as unknown as { state: string; cutscenes: { holdsPlayer: boolean } };
    c.state = 'playing';
    c.cutscenes = { holdsPlayer: false };
    void d.play('ringing');
    await loaded();
    run(0.1);
    c.state = 'cutscene';
    c.cutscenes.holdsPlayer = true;
    run(0.1);
    expect(removed).toContain('[Phone ringing]');
    const n = played.filter((p) => p.id === RING_SOUND).length;
    pressed.add('phone');
    run(8);
    pressed.clear();
    expect(d.ringing).toBe(true); // F during the cutscene did not answer
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(n);
    expect(d.rings).toBe(0);
    // the shot held after a "scene" event still holds it, in state 'playing'
    c.state = 'playing';
    run(1);
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(n);
    c.cutscenes.holdsPlayer = false;
    run(0.05);
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(n + 1);
    expect(shown.filter((s) => s === '[Phone ringing]').length).toBe(2);
    pressed.add('phone');
    run(1 / 60);
    expect(d.ringing).toBe(false);
  });

  it('a main-channel line ending (an examine) while the phone rings keeps the ANSWER hint; on MISSED the REDIAL hint too (ENG r3 #1)', async () => {
    const { d, ctx, run } = setup(PHONE_SOUNDS);
    const hint = ctx.hud.setPhoneHint as ReturnType<typeof vi.fn>;
    void d.play('ringing');
    await loaded();
    run(0.1);
    expect(hint).toHaveBeenLastCalledWith('');
    void d.play('b'); // an examine on 'main'
    run(1.5);
    void d.play('b');
    void d.play('a'); // preempted twice, then plays out
    run(4);
    expect(d.ringing).toBe(true);
    expect(hint.mock.calls.some((c) => c[0] === null)).toBe(false);
    d.stop('phone');
    expect(hint).toHaveBeenLastCalledWith(null); // the call itself ending takes it down

    const m = setup(PHONE_SOUNDS);
    void m.d.play('ringsOut');
    await loaded();
    m.run(DEFAULT_RING_PATTERN.reduce((a, b) => a + b, 0) * 2 + 0.2);
    expect(m.d.missed).toBe(true);
    void m.d.play('b');
    m.run(1.5);
    expect(m.ctx.hud.setPhoneHint).toHaveBeenLastCalledWith('', 'callBack');
  });

  it('relabels the ANSWER / REDIAL hint when the player switches to the pad mid-ring', async () => {
    const { d, ctx, run } = setup(PHONE_SOUNDS);
    const input = ctx.input as unknown as { lastDevice: string };
    input.lastDevice = 'kbm';
    (ctx as unknown as { settings: unknown }).settings = { binding: () => 'KeyF', padButton: () => 3 };
    (ctx.data as unknown as { ui: unknown }).ui = { controls: { buttons: { '3': 'Y' } } };
    const hint = ctx.hud.setPhoneHint as ReturnType<typeof vi.fn>;
    void d.play('ringing');
    await loaded();
    run(0.1);
    const kbm = hint.mock.calls.at(-1)![0];
    input.lastDevice = 'gamepad';
    run(1 / 60);
    const pad = hint.mock.calls.at(-1)![0];
    expect(pad).not.toBe(kbm);
    const n = hint.mock.calls.length;
    run(1);
    expect(hint.mock.calls.length).toBe(n); // relabelled once, not every frame
  });

  it('SUBTITLES off then on: the ringing call caption and the line being spoken come back (ENG r3 #6)', async () => {
    const { d, ctx, events, shown, removed, run } = setup(PHONE_SOUNDS);
    let subs = true;
    (ctx as unknown as { settings: unknown }).settings = { get: () => subs, binding: () => 'KeyF', padButton: () => 3 };
    (ctx.data as unknown as { ui: unknown }).ui = { controls: { buttons: { '3': 'Y' } } };
    void d.play('ringing');
    void d.play('a');
    await loaded();
    run(0.1);
    subs = false;
    events.emit('settings:changed', { key: 'subtitles' });
    expect(removed).toEqual(expect.arrayContaining(['[Phone ringing]', 'One two three.']));
    subs = true;
    events.emit('settings:changed', { key: 'subtitles' });
    expect(shown.filter((s) => s === '[Phone ringing]').length).toBe(2);
    expect(shown.filter((s) => s === 'One two three.').length).toBe(2);
  });

  it('after a resume whose AudioContext is not running yet, the ring is held (no bursts queued on it), then rings on the game clock past the grace (ENG r3 #9)', async () => {
    const { d, ctx, played, shown } = setup(PHONE_SOUNDS);
    const ac = { currentTime: 5, state: 'suspended' };
    (ctx.audio as unknown as { ctx: typeof ac }).ctx = ac;
    (ctx.audio as unknown as { isPaused: boolean }).isPaused = false;
    (ctx as unknown as { state: string }).state = 'playing';
    void d.play('ringing');
    await loaded();
    for (let k = 0; k < 30; k++) d.update(1 / 60);
    expect(d.ringing).toBe(true);
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(0);
    expect(shown).not.toContain('[Phone ringing]'); // held like a cutscene holds it
    // the context starts: the ring starts on the audio clock
    ac.state = 'running';
    for (let k = 0; k < 10; k++) {
      ac.currentTime += 1 / 60;
      d.update(1 / 60);
    }
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(1);
    expect(played.find((p) => p.id === RING_SOUND)!.at).toBeGreaterThan(5);

    // a context that never starts (no gesture comes): past the grace it rings silently, captioned
    const s = setup(PHONE_SOUNDS);
    (s.ctx.audio as unknown as { ctx: unknown }).ctx = { currentTime: 0, state: 'suspended' };
    (s.ctx.audio as unknown as { isPaused: boolean }).isPaused = false;
    void s.d.play('ringing');
    await loaded();
    s.run(RING_AUDIO_GRACE + 0.5);
    expect(s.shown).toContain('[Phone ringing]');
    expect(s.played.filter((p) => p.id === RING_SOUND).length).toBe(0);
  });

  it('holds the speech duck through a short pause between two lines, lets it go before a long one', async () => {
    const { d, run, ducks } = setup(RECORDED);
    void d.play('gaps');
    await loaded();
    let releasedInShortGap = false;
    for (let t = 0; t < 2.5; t += 1 / 60) {
      d.update(1 / 60);
      if (!ducks.size) releasedInShortGap = true;
    }
    expect(releasedInShortGap).toBe(false); // 0.6 s breath between lines 1 and 2: no swell and drop
    run(0.2); // line 2 over: a pause longer than DUCK_GAP_HOLD follows
    expect(ducks.size).toBe(0);
    run(DUCK_GAP_HOLD + 0.5);
    expect(ducks.size).toBe(1);
  });

  it('ducks the effects bus while a spoken line is up (either channel, a recording under it), held across back-to-back lines, released between and on stop', async () => {
    const { d, run, ducks } = setup(RECORDED);
    void d.play('waits');
    await loaded();
    run(0.1);
    expect([...ducks]).toEqual(['dialogue:main']);
    run(1); // 't_070_peter' waits for a trigger: nothing is being said
    expect(ducks.size).toBe(0);
    void d.play('call');
    await loaded();
    run(0.1);
    expect([...ducks]).toEqual(['dialogue:phone']);
    let gaps = 0;
    for (let t = 0; t < 3.5; t += 1 / 60) {
      d.update(1 / 60);
      if (!ducks.has('dialogue:phone')) gaps++;
    }
    expect(gaps).toBe(0); // two lines back to back never release in between
    void d.play('a');
    await loaded();
    run(0.1);
    expect(ducks.has('dialogue:main') && ducks.has('dialogue:phone')).toBe(true);
    d.stop();
    expect(ducks.size).toBe(0);
  });

  it('plays lines in order on game time and resolves true at the end', async () => {
    const { d, lines, removed, run } = setup();
    const done = d.play('a');
    run(0.1);
    expect(lines).toEqual(['t_010_leah']);
    run(1.5);
    expect(lines).toEqual(['t_010_leah']); // 2 s line still up
    run(0.6);
    expect(lines).toEqual(['t_010_leah', 't_020_leah']);
    expect(removed).toEqual(['One two three.']);
    run(1.1);
    expect(d.isPlaying).toBe(false);
    await expect(done).resolves.toBe(true);
  });

  it('does not advance while the game is paused (no update calls)', () => {
    const { d, lines, run } = setup();
    void d.play('a');
    run(0.1);
    // paused: wall time passes, update() is not called
    expect(lines).toEqual(['t_010_leah']);
    run(1);
    expect(lines).toEqual(['t_010_leah']);
  });

  it('stop() then play(b) never lets A continue (generation token)', async () => {
    const { d, lines, ends, run } = setup();
    const a = d.play('a');
    run(0.1);
    d.stop();
    const b = d.play('b');
    run(5);
    expect(lines).toEqual(['t_010_leah', 't_030_peter']);
    await expect(a).resolves.toBe(false);
    await expect(b).resolves.toBe(true);
    expect(ends).toEqual([
      { id: 'a', completed: false },
      { id: 'b', completed: true },
    ]);
  });

  it('play() preempts the sequence already playing and clears its subtitle', async () => {
    const { d, lines, removed, run } = setup();
    const a = d.play('a');
    run(0.1);
    const b = d.play('b');
    expect(removed).toContain('One two three.');
    run(5);
    expect(lines).toEqual(['t_010_leah', 't_030_peter']);
    await expect(a).resolves.toBe(false);
    await expect(b).resolves.toBe(true);
  });

  it('skips lines whose condition fails (unset flag equals false)', () => {
    const { d, lines, run } = setup();
    void d.play('gated');
    run(3);
    expect(lines).toEqual(['t_050_leah']);
  });

  it('waitFor holds a line until its trigger fires; delay waits game time', () => {
    const { d, lines, events, run } = setup();
    void d.play('waits');
    run(5);
    expect(lines).toEqual(['t_060_peter']);
    events.emit('trigger:enter', { id: 'corner', scene: 't' });
    run(0.1);
    expect(lines).toEqual(['t_060_peter', 't_070_peter']);
    run(1 + 1.5);
    expect(lines.length).toBe(2); // 2 s delay not over
    run(1);
    expect(lines).toEqual(['t_060_peter', 't_070_peter', 't_080_peter']);
  });

  it('waitFor a trigger the player is already standing in does not wait', () => {
    const { d, lines, inside, run } = setup();
    inside.add('corner');
    void d.play('waits');
    run(1.2);
    expect(lines).toEqual(['t_060_peter', 't_070_peter']);
  });

  it('waitFor a once trigger that already fired does not wait (or hang until its timeout)', () => {
    const { d, lines, fired, run } = setup();
    fired.add('corner');
    void d.play('waits');
    run(1.2);
    expect(lines).toEqual(['t_060_peter', 't_070_peter']);
  });

  it('waitFor a trigger never entered gives up after its timeout', () => {
    const { d, lines, run } = setup();
    void d.play('waits');
    run(29);
    expect(lines).toEqual(['t_060_peter']);
    run(3);
    expect(lines).toEqual(['t_060_peter', 't_070_peter']);
  });

  it('plays voice.<line id> on the voice bus (phone filter for phone delivery) and times the line by it', async () => {
    const { d, played, lines, run } = setup({ 'voice.t_090_peter': 0.5 });
    void d.play('voiced');
    run(0.1);
    expect(played).toEqual([]); // waits for its voice to load first
    await new Promise((r) => setTimeout(r, 0));
    run(0.1);
    expect(played).toEqual([expect.objectContaining({ id: 'voice.t_090_peter', bus: 'voice', phone: true, noCaption: true })]);
    run(0.8); // 0.5 s voice + 0.25 s tail, far shorter than the word-count time
    expect(d.isPlaying).toBe(false);
    expect(lines).toEqual(['t_090_peter']);
  });

  it('a line with no recording plays nothing in its place, and leaves the room as loud as it was', async () => {
    const { d, played, run, ducks } = setup({ [TYPE_SOUND]: 0.04 });
    void d.play('voiced');
    await new Promise((r) => setTimeout(r, 0));
    run(0.1);
    expect(played.filter((p) => p.id !== TYPE_SOUND)).toEqual([]);
    expect(ducks.size).toBe(0);
  });

  it('voices off: the line is read, not heard: no voice file, no duck, and time enough to say it aloud', async () => {
    const { d, ctx, played, run, ducks } = setup({ 'voice.t_090_peter': 0.5 });
    (ctx as unknown as { settings: unknown }).settings = { get: (k: string) => k !== 'voices' };
    const line = dialogue.sequences.voiced.lines[0];
    void d.play('voiced');
    await new Promise((r) => setTimeout(r, 0));
    run(0.9);
    expect(played.filter((p) => p.id.startsWith('voice.'))).toEqual([]);
    expect(ducks.size).toBe(0);
    expect(d.isPlaying).toBe(true);
    const need = DialogueSystem.readSeconds(line);
    expect(need).toBeGreaterThanOrEqual(DialogueSystem.durationFor(line));
    // 175 words a minute is a brisk read aloud: a long line still has room for it
    const words = 'word '.repeat(30).trim();
    expect(DialogueSystem.readSeconds({ id: 'x', text: words } as never)).toBeGreaterThan((30 / 175) * 60);
    run(need);
    expect(d.isPlaying).toBe(false);
  });

  it('a broadcast line plays through the TV set chain at broadcastSource, under the anchor, without the speech duck (FEEL r3 #5)', async () => {
    const { d, played, run, ducks } = setup(RECORDED);
    const at = new THREE.Vector3(-2.5, 0.8, -0.1);
    d.broadcastSource = at;
    void d.play('broadcast');
    await new Promise((r) => setTimeout(r, 0));
    run(0.1);
    const m = played.filter((p) => p.id === `voice.${dialogue.sequences.broadcast.lines[0].id}`) as unknown as { tv?: boolean; position?: THREE.Vector3; volume: number; phone?: boolean }[];
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ tv: true, position: at, phone: false });
    expect(ducks.size).toBe(0); // the set is the room's own sound
    run(2.2);
    const leah = played.filter((p) => p.id === `voice.${dialogue.sequences.broadcast.lines[1].id}`)[0] as unknown as { tv?: boolean; volume: number };
    expect(leah.tv).toBeUndefined();
    expect(m[0].volume / leah.volume).toBeCloseTo(BROADCAST_VOLUME, 6);
    expect(ducks.size).toBe(1); // Leah's line ducks as usual
    d.onSceneExit();
    expect(d.broadcastSource).toBeNull();
  });

  it('a voiced broadcast line: its file through the TV chain at the set, timed by the file, no duck', async () => {
    const seq = dialogue.sequences.broadcast;
    const first = `voice.${seq.lines[0].id}`;
    const { d, played, run, ducks, lines } = setup({ [first]: 1.5 });
    const at = new THREE.Vector3(-2.5, 0.8, -0.1);
    d.broadcastSource = at;
    void d.play('broadcast');
    await new Promise((r) => setTimeout(r, 0));
    run(0.1);
    expect(played.map((p) => p.id)).toEqual([first]);
    expect(played[0]).toMatchObject({ tv: true, position: at, phone: false, bus: 'voice', volume: BROADCAST_VOLUME });
    expect(played[0].loop).toBeUndefined();
    expect(ducks.size).toBe(0);
    run(1.5); // the file's 1.5 s and a short tail, not the line's authored time
    run(0.4 + (seq.lines[1].delay ?? 0));
    expect(lines).toEqual([seq.lines[0].id, seq.lines[1].id]);
  });

  it('spokenSeconds: the voice file\'s length when one is loaded, else the reading time (what a jaw follows)', () => {
    const line = dialogue.sequences.voiced.lines[0];
    const none = setup();
    expect(DialogueSystem.spokenSeconds(line, none.ctx.assets)).toBeCloseTo(DialogueSystem.durationFor(line));
    const assets = { has: () => true, isPlaceholder: () => false, getAudio: () => ({ duration: 2.75 }) };
    expect(DialogueSystem.spokenSeconds(line, assets)).toBe(2.75);
    expect(DialogueSystem.spokenSeconds(line, { ...assets, isPlaceholder: () => true })).toBeCloseTo(DialogueSystem.durationFor(line));
  });

  it('a scene\'s voices load with the scene (sceneAssets), and prepareScene lets go of the other scenes\' (never another kind of sound)', () => {
    const { d, ctx } = setup();
    const here = dialogue.sequences.a.lines.map((l) => `voice.${l.id}`);
    const held = new Set(['voice.old_010_leah', 'sfx.phone.ring', here[0]]);
    Object.assign(ctx.assets, {
      has: (id: string) => id.startsWith('voice.t_0'),
      audioIds: () => held.keys(),
      dropAudio: (id: string) => held.delete(id),
    });
    const ids = d.sceneAssets('t');
    expect(ids).toEqual(expect.arrayContaining(here));
    expect(ids.every((id) => id.startsWith('voice.t_'))).toBe(true);
    expect(d.sceneAssets('nowhere')).toEqual([]);
    d.prepareScene({ id: 't' });
    expect([...held].sort()).toEqual(['sfx.phone.ring', here[0]].sort());
  });

  it('the call-back rings back with the earpiece dual tone (sfx.phone.ringback), not the room bell (FEEL r3 #4)', async () => {
    const { d, ctx, played, run } = setup({ ...PHONE_SOUNDS, [RINGBACK_SOUND]: 0.4 });
    const pressed = presses(ctx);
    void d.play('ringsOut');
    await loaded();
    run(DEFAULT_RING_PATTERN.reduce((a, b) => a + b, 0) * 2 + 0.2);
    expect(d.missed).toBe(true);
    const bells = played.filter((p) => p.id === RING_SOUND).length;
    pressed.add('phone');
    run(1 / 60);
    pressed.clear();
    run(1.5);
    expect(played.filter((p) => p.id === RING_SOUND).length).toBe(bells);
    const back = played.filter((p) => p.id === RINGBACK_SOUND);
    expect(back.length).toBeGreaterThan(0);
    expect(back[0]).toMatchObject({ phone: true, bus: 'voice', volume: 1 });
  });

  it('without a voice file the word-count formula sets the time', () => {
    const line = dialogue.sequences.voiced.lines[0];
    expect(DialogueSystem.durationFor(line)).toBeCloseTo(10 * 0.35 + 0.6);
    expect(DialogueSystem.voiceId(line)).toBe('voice.t_090_peter');
    expect(DialogueSystem.voiceId({ ...line, voice: 'vo.custom' })).toBe('vo.custom');
  });

  it('channels: an examine line on "main" does not stop a phone call; each channel preempts only itself', async () => {
    const { d, lines, removed, ends, run, ctx } = setup();
    const call = d.play('call'); // phoneCall: the 'phone' channel by default
    run(0.5);
    expect(d.currentOn('phone')).toBe('call');
    const examine = d.play('b', { channel: 'main' }); // Leah examines something mid-call
    run(0.2);
    expect(d.currentOn('main')).toBe('b');
    expect(d.currentOn('phone')).toBe('call');
    expect(removed).not.toContain('Still walking.'); // the call's subtitle stays up beside hers
    run(1.5);
    await expect(examine).resolves.toBe(true);
    run(2.5);
    await expect(call).resolves.toBe(true);
    expect(lines).toEqual(['t_100_peter', 't_030_peter', 't_110_peter']);
    expect(ends.map((e) => `${e.id}:${e.completed}`)).toEqual(['b:true', 'call:true']);
    expect(ctx.hud.showPhone).toHaveBeenCalledWith('PETER', 'connected');
    expect(ctx.hud.hidePhone).toHaveBeenCalledTimes(1);
    // a new call preempts the old call only; stop('phone') leaves 'main' alone
    const c1 = d.play('call');
    const m = d.play('a');
    const c2 = d.play('call');
    await expect(c1).resolves.toBe(false);
    d.stop('phone');
    await expect(c2).resolves.toBe(false);
    expect(d.currentOn('main')).toBe('a');
    d.stop();
    await expect(m).resolves.toBe(false);
    expect(d.isPlaying).toBe(false);
  });

  it('lockInput: input is off while the sequence plays and back on when it ends or is stopped', async () => {
    const { d, run, input } = setup();
    const done = d.play('locked');
    expect(d.inputLocked).toBe(true);
    expect(input.enabled).toEqual([false, false]);
    run(1.2);
    await expect(done).resolves.toBe(true);
    expect(d.inputLocked).toBe(false);
    expect(input.enabled).toEqual([true, true]);
    void d.play('locked');
    d.play('a'); // preempted: the lock goes with it
    expect(input.enabled).toEqual([true, true]);
    expect(d.inputLocked).toBe(false);
  });

  it('playLine: one line of any sequence by id, now (no delay / waitFor / if), same channels and preemption; a phone call line keeps the phone voice', async () => {
    const { d, lines, shown, run, played, ends } = setup({ 'voice.t_100_peter': 1 });
    const a = d.playLine('t_080_peter'); // has delay: 2 in its sequence: ignored here
    run(0.05);
    expect(lines).toEqual(['t_080_peter']);
    expect(shown).toEqual(['Later.']);
    expect(d.currentOn('main')).toBe('t_080_peter');
    const b = d.playLine('t_070_peter'); // waitFor in its sequence: ignored; preempts the first
    await expect(a).resolves.toBe(false);
    run(0.05);
    expect(lines.at(-1)).toBe('t_070_peter');
    run(1.1);
    await expect(b).resolves.toBe(true);
    expect(ends.at(-1)).toEqual({ id: 't_070_peter', completed: true });
    // a line of a phone call, on the phone channel: phone filter on, no phone UI, main untouched
    void d.play('a');
    const c = d.playLine('t_100_peter', { channel: 'phone' });
    await new Promise((r) => setTimeout(r, 0)); // its voice loads first
    run(0.05);
    expect(played.at(-1)).toMatchObject({ id: 'voice.t_100_peter', phone: true, bus: 'voice' });
    expect(d.currentOn('main')).toBe('a');
    run(1.4);
    await expect(c).resolves.toBe(true);
    expect(d.currentOn('main')).toBe('a');
    await expect(d.playLine('nope')).resolves.toBe(false);
  });

  it('lockInput is owner-keyed: a locked dialogue ending never frees input another owner (a cutscene) still holds', async () => {
    const { d, run, input } = setup();
    input.lock('cutscene');
    const done = d.play('locked');
    expect(input.locks.owners.sort()).toEqual(['cutscene', 'dialogue:main']);
    run(1.2);
    await expect(done).resolves.toBe(true);
    expect(input.enabled).toEqual([false, false]); // the cutscene still holds it
    expect(input.locks.owners).toEqual(['cutscene']);
    input.unlock('cutscene');
    expect(input.enabled).toEqual([true, true]);
    // and the other way round: the cutscene ends first, the dialogue keeps its lock
    void d.play('locked');
    input.lock('cutscene');
    input.unlock('cutscene');
    expect(input.enabled).toEqual([false, false]);
    d.stop();
    expect(input.enabled).toEqual([true, true]);
  });
});

describe('subtitle pages', () => {
  it('a long line reads in pages of whole sentences (commas, then the middle word, when one sentence is too long); the words stay word for word', () => {
    const text = `${LONG_A} ${LONG_B} In thirty days, we celebrate together. Unity Night. One city, one signal, no more fear.`;
    const pages = subtitlePages(text);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.join(' ')).toBe(text);
    for (const p of pages) expect(p.length).toBeLessThanOrEqual(SUBTITLE_PAGE_CHARS);
    expect(subtitlePages('No more fear. Sure.')).toEqual(['No more fear. Sure.']);
    // one sentence with no commas, longer than a page: split near its middle word
    const run = Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ');
    const halves = subtitlePages(run, 120);
    expect(halves.length).toBe(2);
    expect(halves.join(' ')).toBe(run);
    expect(Math.abs(halves[0].length - halves[1].length)).toBeLessThan(12);
  });

  it('DialogueSystem shows a long line page by page over its time, by length, and takes each page down for the next', async () => {
    const { d, shown, removed, run, lines } = setup();
    void d.play('long');
    await loaded();
    run(0.05);
    expect(lines).toEqual(['t_035_peter']);
    const pages = subtitlePages(`${LONG_A} ${LONG_B}`);
    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(shown).toEqual([pages[0]]);
    const total = pages.reduce((n, p) => n + p.length, 0);
    const firstEnds = (pages[0].length / total) * 6;
    run(firstEnds - 0.2);
    expect(shown).toEqual([pages[0]]);
    run(0.3);
    expect(shown).toEqual(pages.slice(0, 2));
    expect(removed).toEqual([pages[0]]);
    run(6);
    expect(shown).toEqual(pages);
    expect(removed).toEqual(pages);
  });
});
