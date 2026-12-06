import { describe, expect, it } from 'vitest';
import { ScenePrefetcher, glbImageUrls, planPrefetch, type FetchLike } from '../src/assets/prefetch';
import type { AssetManifest } from '../src/data/schema';

const manifest = {
  version: 1,
  basePath: 'assets/',
  assets: {
    'model.a': { type: 'model', src: 'models/a.glb', placeholder: { kind: 'box' } },
    'model.b': { type: 'model', src: 'models/b.glb', placeholder: { kind: 'box' } },
    'model.dup': { type: 'model', src: 'models/a.glb', placeholder: { kind: 'box' } },
    'model.none': { type: 'model', src: null, placeholder: { kind: 'box' } },
    'tex.t': { type: 'texture', src: 'textures/t.png', placeholder: { pattern: 'checker' } },
    'sfx.s': { type: 'audio', src: 'audio/s.ogg', placeholder: { kind: 'silence' } },
    'sfx.none': { type: 'audio', src: null, placeholder: { kind: 'silence' } },
    'ui.logo': { type: 'image', src: 'ui/logo.png', placeholder: { pattern: 'flat' } },
  },
} as unknown as AssetManifest;
const url = (src: string): string => '/base/' + manifest.basePath + src;

/** A minimal GLB: the 12-byte header and one JSON chunk. */
function glb(json: object): ArrayBuffer {
  let text = JSON.stringify(json);
  while (text.length % 4) text += ' ';
  const body = new TextEncoder().encode(text);
  const buf = new ArrayBuffer(20 + body.length);
  const v = new DataView(buf);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, buf.byteLength, true);
  v.setUint32(12, body.length, true);
  v.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buf, 20).set(body);
  return buf;
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe('planPrefetch', () => {
  it('lists each file once, models first, then textures and images, then audio; skips no-src, loaded and unknown ids', () => {
    const ids = ['sfx.s', 'tex.t', 'model.b', 'model.a', 'model.dup', 'model.none', 'sfx.none', 'ui.logo', 'nope'];
    const plan = planPrefetch(ids, manifest, url, (id) => id === 'model.b');
    expect(plan).toEqual([
      { url: '/base/assets/models/a.glb', kind: 'model' },
      { url: '/base/assets/textures/t.png', kind: 'texture' },
      { url: '/base/assets/ui/logo.png', kind: 'image' },
      { url: '/base/assets/audio/s.ogg', kind: 'audio' },
    ]);
  });
  it('is empty when everything is loaded', () => {
    expect(planPrefetch(Object.keys(manifest.assets), manifest, url, () => true)).toEqual([]);
  });
});

describe('glbImageUrls', () => {
  it("reads a GLB's external image uris against its own URL, skipping data: and buffer-view images", () => {
    const b = glb({ asset: { version: '2.0' }, images: [{ uri: '../textures/models/T_A_D.png' }, { uri: 'data:image/png;base64,AAAA' }, { bufferView: 0 }] });
    expect(glbImageUrls(b, 'http://h/base/assets/models/a.glb')).toEqual(['http://h/base/assets/textures/models/T_A_D.png']);
  });
  it('returns [] for anything else', () => {
    expect(glbImageUrls(new ArrayBuffer(8), 'http://h/a.glb')).toEqual([]);
    expect(glbImageUrls(new TextEncoder().encode('not a glb at all, just some text').buffer, 'http://h/a.glb')).toEqual([]);
  });
});

describe('ScenePrefetcher', () => {
  /** A fake fetch: records calls; each resolves when release(url) is called, rejects on abort. */
  function fakeFetch(bodies: Record<string, ArrayBuffer> = {}) {
    const calls: string[] = [];
    const waiting = new Map<string, () => void>();
    const aborted: string[] = [];
    const fn: FetchLike = (u, init) =>
      new Promise((res, rej) => {
        calls.push(u);
        init?.signal?.addEventListener('abort', () => {
          aborted.push(u);
          rej(new Error('aborted'));
        });
        waiting.set(u, () => res(new Response(bodies[u] ?? new ArrayBuffer(10))));
      });
    const release = async (u: string): Promise<void> => {
      waiting.get(u)?.();
      waiting.delete(u);
      await settle();
    };
    return { fn, calls, release, aborted };
  }

  it('keeps at most `concurrency` requests in flight and asks for low priority', async () => {
    const f = fakeFetch();
    let priority: unknown;
    const p = new ScenePrefetcher((u, init) => ((priority = init?.priority), f.fn(u, init)), 2);
    p.start('s1', [{ url: 'a', kind: 'audio' }, { url: 'b', kind: 'audio' }, { url: 'c', kind: 'audio' }]);
    expect(f.calls).toEqual(['a', 'b']);
    expect(priority).toBe('low');
    await f.release('a');
    expect(f.calls).toEqual(['a', 'b', 'c']);
    await f.release('b');
    await f.release('c');
    expect(p.idle).toBe(true);
    expect(p.fetched).toBe(3);
    expect(p.bytes).toBe(30);
  });

  it("follows a GLB's textures, once each, skipping ones already loaded", async () => {
    const body = glb({ images: [{ uri: 'T_A_D.png' }, { uri: 'T_B_D.png' }] });
    const f = fakeFetch({ 'http://h/m/a.glb': body, 'http://h/m/b.glb': body });
    const p = new ScenePrefetcher(f.fn, 1, (u) => u.endsWith('T_B_D.png'));
    p.start('s', [{ url: 'http://h/m/a.glb', kind: 'model' }, { url: 'http://h/m/b.glb', kind: 'model' }]);
    await f.release('http://h/m/a.glb');
    await f.release('http://h/m/b.glb');
    await f.release('http://h/m/T_A_D.png');
    expect(f.calls).toEqual(['http://h/m/a.glb', 'http://h/m/b.glb', 'http://h/m/T_A_D.png']);
    expect(p.idle).toBe(true);
  });

  it('one scene at a time: start() for another scene aborts the first and drops its queue', async () => {
    const f = fakeFetch();
    const p = new ScenePrefetcher(f.fn, 1);
    p.start('s1', [{ url: 'a', kind: 'audio' }, { url: 'b', kind: 'audio' }]);
    p.start('s2', [{ url: 'x', kind: 'audio' }]);
    await settle();
    expect(f.aborted).toEqual(['a']);
    expect(p.scene).toBe('s2');
    await f.release('x');
    expect(f.calls).toEqual(['a', 'x']);
    expect(p.fetched).toBe(1);
  });

  it('stopQueue() lets the requests in flight finish and drops the rest', async () => {
    const f = fakeFetch();
    const p = new ScenePrefetcher(f.fn, 1);
    p.start('s1', [{ url: 'a', kind: 'audio' }, { url: 'b', kind: 'audio' }]);
    p.stopQueue();
    await f.release('a');
    expect(f.calls).toEqual(['a']);
    expect(f.aborted).toEqual([]);
    expect(p.idle).toBe(true);
  });

  it('a failed request is dropped without a throw', async () => {
    const p = new ScenePrefetcher(() => Promise.reject(new Error('offline')), 2);
    p.start('s', [{ url: 'a', kind: 'audio' }]);
    await settle();
    expect(p.idle).toBe(true);
    expect(p.fetched).toBe(0);
  });
});
