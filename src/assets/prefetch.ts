import type { AssetManifest } from '../data/schema';

/**
 * Next-scene prefetch: once a scene has been quiet for a few seconds after its fade-in
 * (SceneManager.idle), the next scene's chunk is imported and the files its `assets` list
 * names are fetched in the background, so the scene change over a real connection is not a
 * cold multi-megabyte load behind black.
 *
 * What it does and does not do:
 *  - Bytes only, into the browser's HTTP cache: every response body is read and dropped (a GLB's
 *    JSON chunk is parsed for its external texture uris, which are fetched too). Nothing is
 *    decoded, nothing is kept in JS memory, nothing goes to the GPU: AssetManager loads the
 *    scene as usual when it is entered, and its requests are served from the cache (GitHub
 *    Pages: max-age 600 s; a scene change comes well inside it).
 *  - One scene at a time: start() for another scene aborts the one in flight. Low priority
 *    (`fetch(..., { priority: 'low' })` where supported) and at most `concurrency` requests at
 *    once, so the playing scene's own streaming (audio buffers, late textures) goes first.
 *  - Release rules are unchanged (AssetManager.release): nothing prefetched is in its cache.
 *  - A failed request is dropped silently: the real load reports it.
 * Unreal: level streaming of the next sublevel (Load Stream Level, not made visible) while the
 * current one plays; the planner is the sublevel's asset list.
 */

/** A request the planner wants: its URL and what it is (a GLB is opened for its textures). */
export interface PrefetchItem {
  url: string;
  kind: 'model' | 'texture' | 'image' | 'audio';
}

/**
 * The files to fetch for a scene's declared asset ids: those with a file (`src`) not already
 * in the cache (`loaded(id)`), each URL once, models first (the largest and the slowest to
 * parse later), then textures and images, then audio. Ids missing from the manifest are
 * skipped (validation reports them elsewhere). Pure: unit-tested in tests/prefetch.test.ts.
 */
export function planPrefetch(
  ids: readonly string[],
  manifest: AssetManifest,
  url: (src: string) => string,
  loaded: (id: string) => boolean,
): PrefetchItem[] {
  const seen = new Set<string>();
  const out: PrefetchItem[] = [];
  const order: PrefetchItem['kind'][] = ['model', 'texture', 'image', 'audio'];
  for (let k = 0; k < order.length; k++) {
    for (let i = 0; i < ids.length; i++) {
      const e = manifest.assets[ids[i]];
      if (!e || e.type !== order[k] || !e.src || loaded(ids[i])) continue;
      const u = url(e.src);
      if (seen.has(u)) continue;
      seen.add(u);
      out.push({ url: u, kind: e.type });
    }
  }
  return out;
}

/**
 * The external image uris of a binary glTF (its JSON chunk's `images[].uri`), resolved against
 * the GLB's own URL (itself against the page) as absolute URLs; data: uris and buffer-view
 * images are skipped. [] for anything that is not
 * a GLB with a JSON chunk.
 */
export function glbImageUrls(buffer: ArrayBuffer, glbUrl: string): string[] {
  if (buffer.byteLength < 20) return [];
  const v = new DataView(buffer);
  // 'glTF' magic, then version and length; the first chunk: length, type 'JSON'
  if (v.getUint32(0, true) !== 0x46546c67) return [];
  const len = v.getUint32(12, true);
  if (v.getUint32(16, true) !== 0x4e4f534a || 20 + len > buffer.byteLength) return [];
  let json: { images?: { uri?: string }[] };
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len)));
  } catch {
    return [];
  }
  const out: string[] = [];
  const images = json.images ?? [];
  const page = typeof location !== 'undefined' ? location.href : 'http://localhost/';
  for (let i = 0; i < images.length; i++) {
    const uri = images[i].uri;
    if (!uri || uri.startsWith('data:')) continue;
    try {
      out.push(new URL(uri, new URL(glbUrl, page)).href);
    } catch {
      /* a bad uri: the real load reports it */
    }
  }
  return out;
}

export type FetchLike = (url: string, init?: RequestInit & { priority?: 'low' | 'high' | 'auto' }) => Promise<Response>;

/** Runs one scene's prefetch at a time (see the module comment). */
export class ScenePrefetcher {
  private abort: AbortController | null = null;
  private queue: PrefetchItem[] = [];
  private active = 0;
  private seen = new Set<string>();
  private sceneId: string | null = null;
  /** Files fetched for the current scene (tests, debug). */
  fetched = 0;
  /** Bytes fetched for the current scene (tests, debug). */
  bytes = 0;

  constructor(
    private readonly fetchFn: FetchLike,
    private readonly concurrency = 2,
    /** Absolute URLs that need no fetch (already loaded: AssetManager's shared GLB textures). */
    private readonly skip: (url: string) => boolean = () => false,
  ) {}

  /** The scene being (or last) prefetched, or null. */
  get scene(): string | null {
    return this.sceneId;
  }

  /** True when nothing is queued or in flight. */
  get idle(): boolean {
    return this.active === 0 && this.queue.length === 0;
  }

  /** Prefetch `items` for scene `id`, aborting any other scene's prefetch first. */
  start(id: string, items: readonly PrefetchItem[]): void {
    this.cancel();
    this.sceneId = id;
    this.abort = typeof AbortController === 'function' ? new AbortController() : null;
    for (let i = 0; i < items.length; i++) this.enqueue(items[i]);
    this.pump();
  }

  /** Drop what is queued (requests in flight finish: the real load is about to want them). */
  stopQueue(): void {
    this.queue.length = 0;
  }

  /** Abort everything for the current scene. */
  cancel(): void {
    this.abort?.abort();
    this.abort = null;
    this.queue.length = 0;
    this.seen.clear();
    this.sceneId = null;
    this.fetched = 0;
    this.bytes = 0;
  }

  private enqueue(item: PrefetchItem): void {
    if (this.seen.has(item.url) || this.skip(item.url)) return;
    this.seen.add(item.url);
    this.queue.push(item);
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length) {
      const item = this.queue.shift()!;
      this.active++;
      const signal = this.abort?.signal;
      void this.fetchOne(item, signal).finally(() => {
        // the slot is freed for whichever scene is queued now (an aborted request's too)
        this.active--;
        this.pump();
      });
    }
  }

  private async fetchOne(item: PrefetchItem, signal: AbortSignal | undefined): Promise<void> {
    try {
      const res = await this.fetchFn(item.url, { signal, priority: 'low' });
      if (!res.ok) return;
      const buf = await res.arrayBuffer();
      if (signal?.aborted) return;
      this.fetched++;
      this.bytes += buf.byteLength;
      if (item.kind === 'model') {
        const urls = glbImageUrls(buf, item.url);
        for (let i = 0; i < urls.length; i++) this.enqueue({ url: urls[i], kind: 'texture' });
      }
    } catch {
      /* aborted, offline, a 404: the scene's own load handles it */
    }
  }
}
