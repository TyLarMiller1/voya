import { describe, expect, it, vi } from 'vitest';
import { DialogueSystem, RING_PERIOD } from '../src/dialogue/DialogueSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
import { InputLocks } from '../src/core/Input';
import type { GameContext } from '../src/core/Game';
import type { DialogueData } from '../src/data/schema';

const dialogue: DialogueData = {
  version: 1,
  speakers: { leah: { name: 'LEAH' }, peter: { name: 'PETER' } },
  sequences: {
    a: { scene: 't', lines: [{ id: 't_010_leah', speaker: 'leah', text: 'One two three.', duration: 2 }, { id: 't_020_leah', speaker: 'leah', text: 'Four.', duration: 1 }] },
    b: { scene: 't', lines: [{ id: 't_030_peter', speaker: 'peter', text: 'Bee.', duration: 1 }] },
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
    call: {
      scene: 't',
      phoneCall: { caller: 'peter' },
      lines: [
        { id: 't_100_peter', speaker: 'peter', text: 'Still walking.', duration: 2 },
        { id: 't_110_peter', speaker: 'peter', text: 'Almost there.', duration: 2 },
      ],
    },
    locked: { scene: 't', lockInput: true, lines: [{ id: 't_120_leah', speaker: 'leah', text: 'Hold still.', duration: 1 }] },
    ringing: { scene: 't', phoneCall: { caller: 'peter', ring: true }, lines: [{ id: 't_130_peter', speaker: 'peter', text: 'You picked up.', duration: 1 }] },
  },
};

function setup(voices: Record<string, number> = {}) {
  const events = new EventBus<GameEvents>();
  const shown: string[] = [];
  const removed: string[] = [];
  const played: { id: string; phone?: boolean; bus?: string }[] = [];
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
  const ctx = {
    input,
    triggers: { isInside: (id: string) => inside.has(id), hasFired: (id: string) => fired.has(id) },
    events,
    flags: new Flags(events),
    data: { dialogue },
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
        played.push({ id, ...o });
        return { duration: voices[id], stop: vi.fn() };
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
  return { d, ctx, events, shown, removed, played, lines, ends, run, inside, fired, input, ducks };
}

describe('DialogueSystem', () => {
  it('a ringing call rings (INCOMING, a burst every RING_PERIOD) until Phone answers it, then plays', async () => {
    const { d, ctx, lines, played, run } = setup({ 'sfx.phone.ring': 1 });
    const pressed = new Set<string>();
    (ctx.input as unknown as { wasPressed: (a: string) => boolean }).wasPressed = (a) => pressed.has(a);
    const done = d.play('ringing');
    await Promise.resolve(); // the ring sound "loads"
    await Promise.resolve();
    run(0.1);
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'incoming');
    expect(d.ringing).toBe(true);
    run(RING_PERIOD + 0.1);
    expect(played.filter((p) => p.id === 'sfx.phone.ring').length).toBe(2);
    expect(lines).toEqual([]);
    pressed.add('phone');
    run(1 / 60);
    pressed.clear();
    expect(ctx.hud.showPhone).toHaveBeenLastCalledWith('PETER', 'connected');
    expect(d.ringing).toBe(false);
    expect(lines).toEqual(['t_130_peter']);
    run(1.2);
    await expect(done).resolves.toBe(true);
  });

  it('ducks the effects bus while a spoken line is up (either channel, silent placeholder too), held across back-to-back lines, released between and on stop', () => {
    const { d, run, ducks } = setup();
    void d.play('waits');
    run(0.1);
    expect([...ducks]).toEqual(['dialogue:main']); // a line with no voice file still ducks
    run(1); // 't_070_peter' waits for a trigger: nothing is being said
    expect(ducks.size).toBe(0);
    void d.play('call');
    run(0.1);
    expect([...ducks]).toEqual(['dialogue:phone']);
    let gaps = 0;
    for (let t = 0; t < 3.5; t += 1 / 60) {
      d.update(1 / 60);
      if (!ducks.has('dialogue:phone')) gaps++;
    }
    expect(gaps).toBe(0); // two lines back to back never release in between
    void d.play('a');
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
    expect(played).toEqual([{ id: 'voice.t_090_peter', bus: 'voice', phone: true, noCaption: true }]);
    run(0.8); // 0.5 s voice + 0.25 s tail, far shorter than the word-count time
    expect(d.isPlaying).toBe(false);
    expect(lines).toEqual(['t_090_peter']);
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
