/** Small typed pub/sub. Systems talk through events; direct ctx calls are for commands. */
export class EventBus<M extends object> {
  private handlers = new Map<keyof M, Set<(p: never) => void>>();

  on<K extends keyof M>(key: K, fn: (payload: M[K]) => void): () => void {
    let set = this.handlers.get(key);
    if (!set) this.handlers.set(key, (set = new Set()));
    set.add(fn as (p: never) => void);
    return () => set!.delete(fn as (p: never) => void);
  }

  once<K extends keyof M>(key: K, fn: (payload: M[K]) => void): () => void {
    const off = this.on(key, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  emit<K extends keyof M>(key: K, payload: M[K]): void {
    const set = this.handlers.get(key);
    if (!set) return;
    for (const fn of [...set]) (fn as (p: M[K]) => void)(payload);
  }
}
