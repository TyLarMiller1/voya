import { describe, expect, it, vi } from 'vitest';
import { DialogueSystem } from '../src/dialogue/DialogueSystem';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/events';
import { Flags } from '../src/core/Flags';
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
  },
};

function setup(voices: Record<string, number> = {}) {
  const events = new EventBus<GameEvents>();
  const shown: string[] = [];
  const removed: string[] = [];
  const played: { id: string; phone?: boolean; bus?: string }[] = [];
  /** Trigger state as TriggerSystem reports it. */
  const inside = new Set<string>();
  const fired = new Set<string>();
  const ctx = {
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
  return { d, ctx, events, shown, removed, played, lines, ends, run, inside, fired };
}

describe('DialogueSystem', () => {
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
});
