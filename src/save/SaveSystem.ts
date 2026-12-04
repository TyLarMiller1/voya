import type { GameContext } from '../core/Game';
import type { System } from '../core/types';

export interface SaveData {
  v: 1;
  scene: string;
  flags: Record<string, boolean | number>;
  savedAt: number;
}

const KEY = 'distortedLight.save.v1';

/** Auto-save at the start of every scene (local storage). Main menu: Continue / New Game. */
export class SaveSystem implements System {
  private ctx!: GameContext;

  init(ctx: GameContext): void {
    this.ctx = ctx;
  }

  hasSave(): boolean {
    return this.load() !== null;
  }

  load(): SaveData | null {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const d = JSON.parse(raw) as SaveData;
      return d && d.v === 1 && typeof d.scene === 'string' ? d : null;
    } catch {
      return null;
    }
  }

  write(scene: string): void {
    // The test room is never a checkpoint for the real game.
    if (scene === 'test_room') return;
    const data: SaveData = { v: 1, scene, flags: this.ctx.flags.toJSON(), savedAt: Date.now() };
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      this.ctx.events.emit('save:written', { scene });
    } catch {
      /* storage full or blocked */
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
}
