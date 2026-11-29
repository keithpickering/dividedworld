/**
 * Tune It Out's channels (design section 4.3, and the clips design's section 4): the library is the owner's clips in the manifest's order, or the three drawn placeholders while there are none. Each drawn
 * channel is listed with its sound and caption, draws on a canvas at any size without throwing, and draws something. `library.ts` (the glob and the manifest) is mocked, so a library of any shape can
 * be built; this is a `.test.tsx` because it needs Vitest's module mocks, and `test:engine` runs only `.test.ts` under plain node.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';

const rows = vi.hoisted(() => ({ manifest: [] as { key: string; caption: string }[], urls: {} as Record<string, string> }));
vi.mock('./library.ts', () => ({ get MANIFEST() { return rows.manifest; }, get URLS() { return rows.urls; } }));

const load = async () => { vi.resetModules(); return import('./channels.ts'); };
afterEach(() => { rows.manifest = []; rows.urls = {}; });

/** A canvas that records the calls made on it and answers every property with a number or a function. */
function recorder() {
  const calls: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (typeof k === 'string' && k in t ? t[k] : (...args: unknown[]) => { calls.push(String(k)); return args.length; }),
    set: (t, k, v) => { t[k as string] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { g, calls };
}

describe('the drawn channels', () => {
  test('there are three, each with a unique key, a caption in brackets and a sound key (the card\'s ui test holds the keys to the instance\'s sounds)', async () => {
    const { CHANNELS } = await load();
    expect(CHANNELS).toHaveLength(3);
    expect(new Set(CHANNELS.map((c) => c.key)).size).toBe(3);
    for (const c of CHANNELS) {
      expect(c.caption).toMatch(/^\[.+\]$/u);
      expect(c.draw, `${c.key} is drawn`).toBeDefined();
      expect(c.sound).toMatch(/^tuneItOut\./u);
    }
  });

  test('each draws something at a phone\'s size and a desktop\'s, at the start of its second and the middle, without throwing', async () => {
    const { CHANNELS } = await load();
    for (const c of CHANNELS) for (const [w, h] of [[320, 200], [988, 420]] as const) for (const t of [0, 0.5, 7.3]) {
      const { g, calls } = recorder();
      c.draw!(g, t, w, h);
      expect(calls.length, `${c.key} at ${w}x${h}`).toBeGreaterThan(3);
    }
  });
});

describe('the library', () => {
  test('with no clips it is the three drawn channels', async () => {
    const { LIBRARY, CHANNELS } = await load();
    expect(LIBRARY).toEqual(CHANNELS);
  });

  test('with two clip rows it is those two, in the manifest\'s order, with their URLs and captions, and nothing drawn', async () => {
    rows.manifest = [{ key: 'zed', caption: 'a zed' }, { key: 'alf', caption: 'an alf' }];
    rows.urls = { './clips/zed.webm': '/z.webm', './clips/zed.mp4': '/z.mp4', './clips/alf.webm': '/a.webm', './clips/alf.mp4': '/a.mp4' };
    const { LIBRARY } = await load();
    expect(LIBRARY.map((c) => c.key)).toEqual(['zed', 'alf']);
    expect(LIBRARY[0]).toEqual({ key: 'zed', caption: 'a zed', clip: { webm: '/z.webm', mp4: '/z.mp4' } });
    expect(LIBRARY[1]!.clip).toEqual({ webm: '/a.webm', mp4: '/a.mp4' });
    expect(LIBRARY.every((c) => c.draw === undefined && c.sound === undefined)).toBe(true);
  });

  test('an .srt is attached only to its own key', async () => {
    rows.manifest = [{ key: 'one', caption: 'one' }, { key: 'two', caption: 'two' }];
    rows.urls = { './clips/one.webm': '/1.webm', './clips/one.mp4': '/1.mp4', './clips/one.srt': '/1.srt', './clips/two.webm': '/2.webm', './clips/two.mp4': '/2.mp4' };
    const { LIBRARY } = await load();
    expect(LIBRARY[0]!.clip!.srt).toBe('/1.srt');
    expect(LIBRARY[1]!.clip).not.toHaveProperty('srt');
  });

  test('a row with only one of its two files is left out, and the others stay', async () => {
    rows.manifest = [{ key: 'one', caption: 'one' }, { key: 'half', caption: 'half' }, { key: 'mp', caption: 'mp' }, { key: 'two', caption: 'two' }];
    rows.urls = { './clips/one.webm': '/1.webm', './clips/one.mp4': '/1.mp4', './clips/half.webm': '/h.webm', './clips/mp.mp4': '/m.mp4', './clips/two.webm': '/2.webm', './clips/two.mp4': '/2.mp4' };
    const { LIBRARY } = await load();
    expect(LIBRARY.map((c) => c.key)).toEqual(['one', 'two']);
  });

  test('a station\'s key finds its channel in the library, or the drawn ones, and a key nobody has finds none', async () => {
    const { channelOf, LIBRARY } = await load();
    expect(channelOf(LIBRARY[1]!.key)).toBe(LIBRARY[1]);
    expect(channelOf('nope')).toBeUndefined();
    expect(channelOf(undefined)).toBeUndefined();
  });
});
