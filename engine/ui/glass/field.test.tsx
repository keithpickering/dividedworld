/**
 * The field's baked masks (field.ts, #1510): which class is shown for a window, one cache of decoded images shared by every window and let go a grace after
 * the last window wants them, and the set a hook shows: only a whole set, the old one until the new is whole, nothing where the images do not come.
 *
 * jsdom decodes no image, so the loader here is a stand-in that answers when the test says: what is counted is every URL asked for and every one let go, and
 * the live ones are exactly the set the cache holds.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldLayer, FieldMaskClass } from '../types.ts';
import { createMasks, fieldMasks, GRACE_MS, pickMaskClass, stretchOf, useFieldEnv, useFieldMasks } from './field.ts';
import { HAZE_CLASSES } from './haze-classes.ts';

const layer = (seed: number, travel = 100): FieldLayer => ({ kind: 'soft', lit: 'floor', scale: [1, 2], seed, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.5, drift: { seconds: 30, travel } });
const WIDE = [layer(1, 80), layer(2, 120)];
const NARROW = [layer(4, 40)];
const cls = (width: number, height: number, tag: string, n = 2, density = 1): FieldMaskClass => ({ width, height, density, urls: Array.from({ length: n }, (_, i) => `mask:${tag}/${i}`) });
const A = cls(1280, 720, 'a');
const B = cls(1440, 900, 'b');
const C = cls(1920, 1080, 'c');
const CLASSES = [A, B, C];

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); fieldMasks.reset(); fieldMasks.setLoader(() => Promise.resolve()); });

/** A loader that holds each answer until the test gives it, and counts what was asked. */
function manual() {
  const asked: string[] = [];
  const open = new Map<string, { ok: () => void; no: () => void }>();
  const load = vi.fn((url: string) => new Promise<unknown>((ok, no) => { asked.push(url); open.set(url, { ok: () => ok(url), no: () => no(new Error('no image')) }); }));
  return { asked, load, ok: (url: string) => open.get(url)!.ok(), no: (url: string) => open.get(url)!.no() };
}
const settle = async () => { await vi.advanceTimersByTimeAsync(0); };

describe('the class shown for a window', () => {
  it('is the class nearest the window, narrower first where two are as near', () => {
    expect(pickMaskClass(CLASSES, { width: 1440, height: 900 }, 1)).toBe(B);
    expect(pickMaskClass(CLASSES, { width: 1280, height: 720 }, 1)).toBe(A);
    expect(pickMaskClass(CLASSES, { width: 1899, height: 948 }, 1)).toBe(C);
    expect(pickMaskClass(CLASSES, { width: 3840, height: 2160 }, 1)).toBe(C);
    expect(pickMaskClass(CLASSES, { width: 320, height: 568 }, 1)).toBe(A);
    expect(pickMaskClass([], { width: 1440, height: 900 }, 1)).toBeNull();
  });

  it('weighs a stretch across against 15% and down against 25%: a tall window is nearer the class that is taller', () => {
    const upright = cls(700, 1000, 'up');
    const laptop = cls(940, 800, 'lap');
    expect(pickMaskClass([upright, laptop], { width: 768, height: 1024 }, 1)).toBe(upright);
    expect(pickMaskClass([upright, laptop], { width: 1024, height: 768 }, 1)).toBe(laptop);
    /* One unit is the edge of what a class is made for: 15% wider, or 25% taller. */
    expect(stretchOf({ width: 1000, height: 1000 }, { width: 1150, height: 1000 })).toBeCloseTo(1, 6);
    expect(stretchOf({ width: 1000, height: 1000 }, { width: 1000, height: 750 })).toBeCloseTo(1, 6);
    expect(stretchOf({ width: 1000, height: 1000 }, { width: 1000, height: 1000 })).toBe(0);
  });

  it('is shown the density nearest the screen\'s pixel ratio, and a ratio between two the denser: a screen of one pixel to a CSS pixel is not given the pixels only a denser one shows', () => {
    const b1 = cls(1440, 900, 'b1', 2, 1);
    const b2 = cls(1440, 900, 'b2', 2, 2);
    const both = [b1, b2];
    const view = { width: 1440, height: 900 };
    expect(pickMaskClass(both, view, 1)).toBe(b1);
    expect(pickMaskClass(both, view, 1.25)).toBe(b1);
    expect(pickMaskClass(both, view, 1.5)).toBe(b2);
    expect(pickMaskClass(both, view, 2)).toBe(b2);
    expect(pickMaskClass(both, view, 3)).toBe(b2);
    expect(pickMaskClass(both, view, 0.5)).toBe(b1);
    /* The density is chosen first, then the class: a nearer class at the other density does not win. */
    const near2 = cls(1920, 1000, 'n2', 2, 2);
    expect(pickMaskClass([b1, near2], { width: 1900, height: 990 }, 1)).toBe(b1);
    /* Where only one density is supplied it is the one shown at any ratio. */
    expect(pickMaskClass([b1], view, 3)).toBe(b1);
  });

  it('is within the tolerance of some class for every width the wide field is drawn at, 600px to 3680px, at a height its classes are made for', () => {
    for (const [width, height] of [[600, 900], [768, 1024], [1024, 768], [1100, 800], [1280, 720], [1366, 768], [1440, 900], [1536, 864], [1680, 1050], [1899, 948], [1920, 1080], [2560, 1440], [3440, 1440], [3680, 1800]] as const) {
      const near = pickMaskClass(HAZE_CLASSES.wide.map((c) => ({ ...c, density: 1 })), { width, height }, 1)!;
      expect(stretchOf(near, { width, height }), `${width}x${height}`).toBeLessThanOrEqual(1);
    }
    for (const [width, height] of [[320, 640], [360, 800], [375, 667], [390, 844], [412, 915], [430, 932], [599, 900]] as const) {
      const near = pickMaskClass(HAZE_CLASSES.narrow.map((c) => ({ ...c, density: 1 })), { width, height }, 1)!;
      expect(stretchOf(near, { width, height }), `${width}x${height}`).toBeLessThanOrEqual(1);
    }
  });
});

describe('the mask cache', () => {
  it('loads each URL once, and says it is ready when it has decoded', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    const stop = masks.acquire(A.urls);
    expect(m.asked).toEqual(A.urls);
    expect(masks.ready(A.urls[0]!)).toBe(false);
    const heard = vi.fn();
    masks.subscribe(heard);
    m.ok(A.urls[0]!);
    await settle();
    expect(masks.ready(A.urls[0]!)).toBe(true);
    expect(masks.ready(A.urls[1]!)).toBe(false);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it('is shared: a second window for the same set loads nothing', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    masks.acquire(A.urls);
    masks.acquire(A.urls);
    expect(m.load).toHaveBeenCalledTimes(2);
    for (const u of A.urls) m.ok(u);
    await settle();
    masks.acquire(A.urls);
    expect(m.load).toHaveBeenCalledTimes(2);
  });

  it('lets the images go a grace after the last window is gone, not at once: a crossing swaps one window for another', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    const hud = masks.acquire(A.urls);
    for (const u of A.urls) m.ok(u);
    await settle();
    hud();
    /* The page's window mounts in the same commit the HUD's goes: the set is there. */
    const page = masks.acquire(A.urls);
    expect(A.urls.every((u) => masks.ready(u))).toBe(true);
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(A.urls.every((u) => masks.ready(u))).toBe(true);
    expect(m.load).toHaveBeenCalledTimes(2);
    page();
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
    expect(A.urls.every((u) => masks.ready(u))).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(A.urls.some((u) => masks.ready(u))).toBe(false);
  });

  it('holds while any window of several is left, and a release called twice counts once', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    const one = masks.acquire(A.urls);
    const two = masks.acquire(A.urls);
    for (const u of A.urls) m.ok(u);
    await settle();
    one(); one(); one();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 3);
    expect(A.urls.every((u) => masks.ready(u))).toBe(true);
    two();
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    expect(A.urls.some((u) => masks.ready(u))).toBe(false);
  });

  it('does not keep an image that arrives after every window has left and the grace has run out, so a slow image cannot be held for nothing', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    const stop = masks.acquire(A.urls);
    stop();
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    for (const u of A.urls) m.ok(u);
    await settle();
    expect(A.urls.some((u) => masks.ready(u))).toBe(false);
  });

  it('keeps an image that arrives while a window has come back inside the grace', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    masks.acquire(A.urls)();
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
    masks.acquire(A.urls);
    for (const u of A.urls) m.ok(u);
    await settle();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(A.urls.every((u) => masks.ready(u))).toBe(true);
  });

  it('an image that does not come is not ready, and a window that wants it again tries again', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    masks.acquire(A.urls);
    m.no(A.urls[0]!);
    m.ok(A.urls[1]!);
    await settle();
    expect(masks.ready(A.urls[0]!)).toBe(false);
    expect(masks.ready(A.urls[1]!)).toBe(true);
    masks.acquire(A.urls);
    expect(m.asked.filter((u) => u === A.urls[0])).toHaveLength(2);
    expect(m.asked.filter((u) => u === A.urls[1])).toHaveLength(1);
  });

  it('subscribers hear each change, and the version is the same number until one', async () => {
    const m = manual();
    const masks = createMasks(m.load);
    const before = masks.get();
    expect(masks.get()).toBe(before);
    const heard = vi.fn();
    const off = masks.subscribe(heard);
    masks.acquire(B.urls);
    expect(heard).not.toHaveBeenCalled();
    m.ok(B.urls[0]!);
    await settle();
    expect(heard).toHaveBeenCalledTimes(1);
    expect(masks.get()).not.toBe(before);
    off();
    m.ok(B.urls[1]!);
    await settle();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('the real loader makes no throw where the browser has no decode (an older one, jsdom): it answers when the image has loaded, and rejects when it has not', async () => {
    const { loadMask } = await import('./field.ts');
    const made: { src: string; onload: () => void; onerror: () => void }[] = [];
    vi.stubGlobal('Image', class { src = ''; onload = () => {}; onerror = () => {}; constructor() { made.push(this); } });
    try {
      const good = loadMask('/assets/w-1.webp');
      const bad = loadMask('/assets/w-2.webp');
      expect(made.map((m) => m.src)).toEqual(['/assets/w-1.webp', '/assets/w-2.webp']);
      made[0]!.onload();
      made[1]!.onerror();
      await expect(good).resolves.toBe(made[0]);
      await expect(bad).rejects.toThrow();
    } finally { vi.unstubAllGlobals(); }
  });

  it('a loader that throws is an image that does not come, not an error in the page', async () => {
    const masks = createMasks(() => { throw new Error('no images here'); });
    expect(() => masks.acquire(A.urls)).not.toThrow();
    expect(A.urls.some((u) => masks.ready(u))).toBe(false);
  });

  it('the real loader decodes an image off the main thread and answers once it has', async () => {
    const { loadMask } = await import('./field.ts');
    const decode = vi.fn(() => Promise.resolve());
    const made: { src: string; decoding: string; crossOrigin: string }[] = [];
    vi.stubGlobal('Image', class { src = ''; decoding = ''; crossOrigin = ''; decode = decode; constructor() { made.push(this); } });
    try {
      await loadMask('/assets/w-1.webp');
      expect(decode).toHaveBeenCalledTimes(1);
      expect(made[0]).toMatchObject({ src: '/assets/w-1.webp', decoding: 'async' });
      /* As a mask-image is fetched, so the one request and the one cache entry serve both. */
      expect(made[0]!.crossOrigin).toBe('anonymous');
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('the set a window shows', () => {
  const view = { width: 1440, height: 900 };
  const setLoader = (m: ReturnType<typeof manual>) => fieldMasks.setLoader(m.load);

  it('is empty until every image of the class has decoded, then the whole class\'s URLs, in the field\'s order', async () => {
    const m = manual();
    setLoader(m);
    const { result } = renderHook(() => useFieldMasks(WIDE, CLASSES, view, 1));
    expect(result.current).toEqual([]);
    expect(m.asked).toEqual(B.urls);
    await act(async () => { m.ok(B.urls[0]!); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual([]);
    await act(async () => { m.ok(B.urls[1]!); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual(B.urls);
  });

  it('shows nothing while the field is not drawn (null layers), where the instance has no masks, and where a class has not a mask for each layer', async () => {
    const m = manual();
    setLoader(m);
    const none = renderHook(() => useFieldMasks(null, CLASSES, view, 1));
    expect(none.result.current).toEqual([]);
    const bare = renderHook(() => useFieldMasks(WIDE, undefined, view, 1));
    expect(bare.result.current).toEqual([]);
    const short = renderHook(() => useFieldMasks([layer(1), layer(2), layer(3)], CLASSES, view, 1));
    expect(short.result.current).toEqual([]);
    expect(m.asked).toEqual([]);
  });

  it('keeps the class it shows until the new one is whole when the window moves to another class: a resize never shows the ground in between', async () => {
    const m = manual();
    setLoader(m);
    const { result, rerender } = renderHook(({ v }) => useFieldMasks(WIDE, CLASSES, v, 1), { initialProps: { v: view } });
    await act(async () => { for (const u of B.urls) m.ok(u); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual(B.urls);
    rerender({ v: { width: 1920, height: 1080 } });
    expect(m.asked).toContain(C.urls[0]);
    expect(result.current).toEqual(B.urls);
    await act(async () => { m.ok(C.urls[0]!); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual(B.urls);
    await act(async () => { m.ok(C.urls[1]!); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual(C.urls);
  });

  it('keeps a class through a small resize and asks for nothing', async () => {
    const m = manual();
    setLoader(m);
    const { result, rerender } = renderHook(({ v }) => useFieldMasks(WIDE, CLASSES, v, 1), { initialProps: { v: view } });
    await act(async () => { for (const u of B.urls) m.ok(u); await vi.advanceTimersByTimeAsync(0); });
    const asked = m.load.mock.calls.length;
    rerender({ v: { width: 1500, height: 880 } });
    rerender({ v: { width: 1390, height: 910 } });
    expect(result.current).toEqual(B.urls);
    expect(m.load.mock.calls.length).toBe(asked);
  });

  it('shows another field\'s set not at all: the narrow layers do not wear the wide masks while theirs come', async () => {
    const m = manual();
    setLoader(m);
    const narrow = [cls(390, 844, 'n', 1)];
    const { result, rerender } = renderHook(({ w }) => (w ? useFieldMasks(WIDE, CLASSES, view, 1) : useFieldMasks(NARROW, narrow, { width: 390, height: 844 }, 1)), { initialProps: { w: true } });
    await act(async () => { for (const u of B.urls) m.ok(u); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual(B.urls);
    rerender({ w: false });
    expect(result.current).toEqual([]);
    await act(async () => { m.ok(narrow[0]!.urls[0]!); await vi.advanceTimersByTimeAsync(0); });
    expect(result.current).toEqual(narrow[0]!.urls);
  });

  it('is there at the first render of a second window whose set the first has decoded: a crossing draws no frame of ground', async () => {
    const m = manual();
    setLoader(m);
    const first = renderHook(() => useFieldMasks(WIDE, CLASSES, view, 1));
    await act(async () => { for (const u of B.urls) m.ok(u); await vi.advanceTimersByTimeAsync(0); });
    first.unmount();
    const seen: (readonly (string | undefined)[])[] = [];
    renderHook(() => { const urls = useFieldMasks(WIDE, CLASSES, view, 1); seen.push(urls); return urls; });
    expect(seen[0]).toEqual(B.urls);
  });

  it('gives its want back when its window goes, and the images go a grace after', async () => {
    const m = manual();
    setLoader(m);
    const { unmount } = renderHook(() => useFieldMasks(WIDE, CLASSES, view, 1));
    await act(async () => { for (const u of B.urls) m.ok(u); await vi.advanceTimersByTimeAsync(0); });
    expect(B.urls.every((u) => fieldMasks.ready(u))).toBe(true);
    unmount();
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    expect(B.urls.some((u) => fieldMasks.ready(u))).toBe(false);
  });
});

describe('the viewport the field is drawn to', () => {
  /* The probe is the one element field.ts lays out at 100lvh; jsdom lays out nothing, so its height is stubbed here. */
  let lvh: number;
  beforeEach(() => {
    /* The raster tests' stand-ins (their URL, the canvas the real rasterizer is handed) are not wanted here: rendering needs jsdom's own. */
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    lvh = 0;
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.hasAttribute('data-kb-field-probe') ? new DOMRect(0, 0, 0, lvh) : real.call(this);
    });
  });
  afterEach(() => { vi.restoreAllMocks(); document.querySelectorAll('[data-kb-field-probe]').forEach((e) => e.remove()); });

  const frame = () => act(async () => { window.dispatchEvent(new Event('resize')); await vi.advanceTimersByTimeAsync(50); });

  it('is the large viewport\'s height, so a phone\'s address bar showing or hiding neither stretches the clouds nor redraws a window', async () => {
    lvh = 900;
    vi.stubGlobal('innerHeight', 844);
    const seen: number[] = [];
    const { result } = renderHook(() => { const e = useFieldEnv(); seen.push(e.view.height); return e; });
    expect(result.current.view.height).toBe(900);
    const before = result.current;
    /* The bar hides: the visible viewport grows to the large one. */
    vi.stubGlobal('innerHeight', 900);
    await frame();
    /* And shows again. */
    vi.stubGlobal('innerHeight', 844);
    await frame();
    expect(result.current).toBe(before);
    expect(new Set(seen)).toEqual(new Set([900]));
  });

  it('is the window\'s inner height where the large viewport cannot be read (no lvh)', () => {
    vi.stubGlobal('innerHeight', 768);
    const { result } = renderHook(() => useFieldEnv());
    expect(result.current.view.height).toBe(768);
  });

  it('follows the pixel ratio: a zoom, or a window moved to another screen, is a change of the field\'s environment', async () => {
    lvh = 900;
    vi.stubGlobal('devicePixelRatio', 1);
    const { result } = renderHook(() => useFieldEnv());
    expect(result.current.dpr).toBe(1);
    vi.stubGlobal('devicePixelRatio', 2);
    await frame();
    expect(result.current.dpr).toBe(2);
  });
});
