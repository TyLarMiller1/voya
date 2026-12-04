import type { GameContext } from '../core/Game';
import type { System } from '../core/types';
import type { DialogueLine } from '../data/schema';

/**
 * PHASE 2: full dialogue (voice playback, phone UI, waitFor triggers, choices).
 * Phase 1 stub: proves the data path by showing each line as a timed subtitle.
 */
export class DialogueSystem implements System {
  isPlaying = false;
  private ctx!: GameContext;
  private cancel = false;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  /** Subtitle time when no voice file exists. */
  static durationFor(line: DialogueLine): number {
    if (line.duration) return line.duration;
    const words = line.text.split(/\s+/).filter(Boolean).length;
    return Math.max(1.5, words * 0.35 + 0.6);
  }

  async play(sequenceId: string): Promise<void> {
    const seq = this.ctx.data.dialogue.sequences[sequenceId];
    if (!seq) {
      console.warn(`[dialogue] unknown sequence "${sequenceId}"`);
      return;
    }
    console.debug(`[dialogue] (stub) play ${sequenceId}`);
    this.isPlaying = true;
    this.cancel = false;
    for (const line of seq.lines) {
      if (this.cancel) break;
      if (!this.ctx.flags.test(line.if)) continue;
      const speaker = line.speaker ? (this.ctx.data.dialogue.speakers[line.speaker]?.name ?? line.speaker) : null;
      const secs = DialogueSystem.durationFor(line);
      this.ctx.events.emit('dialogue:line', { id: line.id });
      if (line.type === 'sound') this.ctx.hud.showCaption(line.text, secs);
      else this.ctx.hud.showSubtitle(speaker, line.text, secs);
      await new Promise((r) => setTimeout(r, secs * 1000));
      this.ctx.events.emit('dialogue:lineEnd', { id: line.id });
    }
    this.isPlaying = false;
    this.ctx.events.emit('dialogue:sequenceEnd', { id: sequenceId });
  }

  stop(): void {
    this.cancel = true;
  }
}
