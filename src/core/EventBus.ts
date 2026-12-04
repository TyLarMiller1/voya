type Handler = (p: never) => void;

/**
 * Small typed pub/sub. Systems talk through events; direct ctx calls are for commands.
 *
 * emit() allocates nothing: each key keeps an immutable snapshot array that is
 * rebuilt only by on()/off(). A handler that subscribes or unsubscribes during
 * an emit changes the next emit, never the one in progress (the loop keeps
 * iterating the old snapshot), so per-frame events (footsteps, stamina) are free.
 */
export class EventBus<M extends object> {
  private handlers = new Map<keyof M, readonly Handler[]>();

  on<K extends keyof M>(key: K, fn: (payload: M[K]) => void): () => void {
    const h = fn as Handler;
    this.handlers.set(key, [...(this.handlers.get(key) ?? []), h]);
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      const list = this.handlers.get(key);
      if (!list) return;
      const i = list.indexOf(h);
      if (i < 0) return;
      const next = list.slice(0, i).concat(list.slice(i + 1));
      if (next.length) this.handlers.set(key, next);
      else this.handlers.delete(key);
    };
  }

  once<K extends keyof M>(key: K, fn: (payload: M[K]) => void): () => void {
    const off = this.on(key, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  emit<K extends keyof M>(key: K, payload: M[K]): void {
    const list = this.handlers.get(key);
    if (!list) return;
    for (let i = 0; i < list.length; i++) (list[i] as (p: M[K]) => void)(payload);
  }

  /** Number of handlers on a key (tests, debug). */
  count(key: keyof M): number {
    return this.handlers.get(key)?.length ?? 0;
  }
}
