/**
 * The field's rasters (field.ts): one set of `blob:` URLs shared by every window, held per field,
 * width class and device pixel ratio, and given back when any of those changes or the last window
 * is gone. A long session of crossings must not grow memory, so these count every URL made and
 * every URL revoked: at any moment the live ones are exactly the set the cache holds.
 *
 * jsdom has no canvas, so the rasterizer here is a stand-in that makes a URL the way the real one
 * does (`URL.createObjectURL`), and `URL`'s two functions are mocked to count.
 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FieldLayer } from '../types.ts';
import { createRasters, fieldRasters, GRACE_MS, HAZE_IDLE_MS, HAZE_PATIENCE_MS, HAZE_QUIET_MS, hazeProbe, rasterize, rasterizeHaze, rasterSize, setHazeWorker, useFieldEnv, type Rasterize } from './field.ts';
import { drawHaze } from './haze.ts';

vi.mock('./haze.ts', () => ({ drawHaze: vi.fn() }));

const layer = (seed: number, travel = 100): FieldLayer => ({ kind: 'soft', lit: 'floor', scale: [1, 2], seed, cut: [0.3, 0.8], reach: 0.5, base: 0.1, max: 0.5, drift: { seconds: 30, travel } });
const WIDE = [layer(1, 80), layer(2, 120), layer(3, 160)];
const NARROW = [layer(4, 40), layer(5, 60)];
const VIEW = { width: 1440, height: 900 };

let made: string[];
let revoked: string[];
let n: number;

beforeEach(() => {
  made = []; revoked = []; n = 0;
  vi.stubGlobal('URL', Object.assign(function URL() {}, {
    createObjectURL: vi.fn(() => { const u = `blob:test/${n++}`; made.push(u); return u; }),
    revokeObjectURL: vi.fn((u: string) => { revoked.push(u); }),
  }));
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const raster = (): Rasterize => vi.fn(async () => URL.createObjectURL(new Blob()));
const live = () => made.filter((u) => !revoked.includes(u));
const settle = async () => { await vi.advanceTimersByTimeAsync(0); };

describe('the raster cache', () => {
  it('rasterizes each layer once, at the viewport plus the layer\'s travel, and says so', async () => {
    const r = raster();
    const rasters = createRasters(r);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    expect(r).toHaveBeenCalledTimes(3);
    expect(r).toHaveBeenNthCalledWith(1, WIDE[0], { width: 1520, height: 900 }, 1);
    expect(r).toHaveBeenNthCalledWith(3, WIDE[2], { width: 1600, height: 900 }, 1);
    expect(rasters.get().urls).toEqual(['blob:test/0', 'blob:test/1', 'blob:test/2']);
    expect(rasters.get().key).toBe(rasters.keyOf(WIDE, 1));
  });

  it('is shared: a second window for the same field makes nothing', async () => {
    const r = raster();
    const rasters = createRasters(r);
    rasters.acquire(WIDE, 1, VIEW);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    expect(r).toHaveBeenCalledTimes(3);
    expect(made).toHaveLength(3);
  });

  it('revokes every URL when the width class changes, and keeps only the new class\'s', async () => {
    const rasters = createRasters(raster());
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    const wide = [...made];
    rasters.acquire(NARROW, 1, { width: 390, height: 844 });
    await settle();
    expect(revoked).toEqual(wide);
    expect(live()).toHaveLength(2);
    expect(rasters.get().urls).toEqual(live());
  });

  it('revokes the first set when a second, different layers array is asked for at the same size and ratio', async () => {
    const rasters = createRasters(raster());
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    const first = [...made];
    rasters.acquire([layer(9), layer(10)], 1, VIEW);
    await settle();
    expect(revoked).toEqual(first);
    expect(live()).toHaveLength(2);
  });

  it('revokes every URL when the device pixel ratio changes (a zoom, or a window moved to another screen)', async () => {
    const r = raster();
    const rasters = createRasters(r);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    const first = [...made];
    rasters.acquire(WIDE, 2, VIEW);
    await settle();
    expect(revoked).toEqual(first);
    expect(r).toHaveBeenLastCalledWith(WIDE[2], { width: 1600, height: 900 }, 2);
    expect(live()).toHaveLength(3);
  });

  it('caps the ratio at 2: a ratio of 3 is the same raster as 2, and the key says so', () => {
    const rasters = createRasters(raster());
    expect(rasters.keyOf(WIDE, 3)).toBe(rasters.keyOf(WIDE, 2));
    expect(rasters.keyOf(WIDE, 1)).not.toBe(rasters.keyOf(WIDE, 2));
  });

  it('gives the rasters back a grace after the last window is gone, not at once: a crossing swaps one window for another', async () => {
    const rasters = createRasters(raster());
    const off = rasters.acquire(WIDE, 1, VIEW);
    await settle();
    off();
    expect(revoked).toEqual([]);
    /* The crossing's new window comes before the grace ends: nothing is made again, nothing is lost. */
    const on = rasters.acquire(WIDE, 1, VIEW);
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(made).toHaveLength(3);
    expect(revoked).toEqual([]);
    on();
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1);
    expect(revoked).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(revoked).toHaveLength(3);
    expect(rasters.get().urls).toEqual([]);
  });

  it('holds while any window of several is left', async () => {
    const rasters = createRasters(raster());
    const a = rasters.acquire(WIDE, 1, VIEW);
    const b = rasters.acquire(WIDE, 1, VIEW);
    await settle();
    a();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(revoked).toEqual([]);
    b();
    await vi.advanceTimersByTimeAsync(GRACE_MS);
    expect(revoked).toHaveLength(3);
  });

  it('a release called twice counts once', async () => {
    const rasters = createRasters(raster());
    const a = rasters.acquire(WIDE, 1, VIEW);
    const b = rasters.acquire(WIDE, 1, VIEW);
    await settle();
    a(); a();
    await vi.advanceTimersByTimeAsync(GRACE_MS * 2);
    expect(revoked).toEqual([]);
    b();
  });

  it('revokes a URL that arrives after its field was given up, so a slow raster cannot leak', async () => {
    const finish: ((u: string) => void)[] = [];
    const slow: Rasterize = vi.fn(() => new Promise<string>((res) => { finish.push(res); }));
    const rasters = createRasters(slow);
    rasters.acquire(WIDE, 1, VIEW);
    rasters.acquire(NARROW, 1, { width: 390, height: 844 });
    /* The first layer of the wide set answers now: nobody wants it. */
    finish[0]!(URL.createObjectURL(new Blob()));
    await settle();
    expect(revoked).toEqual(['blob:test/0']);
    expect(rasters.get().urls.filter((u) => u !== null)).toEqual([]);
  });

  it('a layer that cannot be rasterized stays undrawn, and the others are drawn', async () => {
    const some: Rasterize = vi.fn(async (l) => { if (l.seed === 2) throw new Error('no canvas'); return URL.createObjectURL(new Blob()); });
    const rasters = createRasters(some);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    expect(rasters.get().urls).toEqual(['blob:test/0', null, 'blob:test/1']);
  });

  it('keeps the raster, stretched, through a small resize, and rasterizes again, debounced, past a stretch the eye would see', async () => {
    const r = raster();
    const rasters = createRasters(r);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    const first = [...made];
    rasters.resize({ width: 1400, height: 880 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(r).toHaveBeenCalledTimes(3);
    /* A drag: only the last size, once the window has been still. */
    rasters.resize({ width: 1000, height: 900 });
    rasters.resize({ width: 900, height: 900 });
    await vi.advanceTimersByTimeAsync(100);
    expect(r).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(r).toHaveBeenCalledTimes(6);
    expect(r).toHaveBeenLastCalledWith(WIDE[2], { width: 1060, height: 900 }, 1);
    /* The old URLs go once the new are in, so no frame is without smoke, and none stays. */
    expect(revoked).toEqual(first);
    expect(live()).toHaveLength(3);
  });

  it('keeps the old raster until the new one is whole: a resize never shows the ground in between', async () => {
    let calls = 0;
    const gate: { open: () => void } = { open: () => {} };
    const waiting = new Promise<void>((res) => { gate.open = res; });
    const r: Rasterize = vi.fn(async () => { if (calls++ >= 3) await waiting; return URL.createObjectURL(new Blob()); });
    const rasters = createRasters(r);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    rasters.resize({ width: 800, height: 900 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(rasters.get().urls).toEqual(['blob:test/0', 'blob:test/1', 'blob:test/2']);
    expect(revoked).toEqual([]);
    gate.open();
    await settle();
    expect(revoked).toEqual(['blob:test/0', 'blob:test/1', 'blob:test/2']);
    expect(rasters.get().urls).toEqual(['blob:test/3', 'blob:test/4', 'blob:test/5']);
  });

  it('keeps a layer\'s old raster, and does not revoke it, when that layer fails in a resize rebuild', async () => {
    let calls = 0;
    const r: Rasterize = vi.fn(async (l) => { if (calls++ >= 3 && l.seed === 2) throw new Error('no memory'); return URL.createObjectURL(new Blob()); });
    const rasters = createRasters(r);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    expect(rasters.get().urls).toEqual(['blob:test/0', 'blob:test/1', 'blob:test/2']);
    rasters.resize({ width: 800, height: 900 });
    await vi.advanceTimersByTimeAsync(1000);
    /* The layer that failed is still the old one, still live; the others are new, and their old ones are given back. */
    expect(rasters.get().urls).toEqual(['blob:test/3', 'blob:test/1', 'blob:test/4']);
    expect(revoked).toEqual(['blob:test/0', 'blob:test/2']);
    expect(live()).toEqual(['blob:test/1', 'blob:test/3', 'blob:test/4']);
  });

  it('does not grow over many crossings: the live URLs are the field\'s, however often a window comes and goes', async () => {
    const rasters = createRasters(raster());
    for (let i = 0; i < 50; i++) {
      const off = rasters.acquire(WIDE, 1, VIEW);
      await vi.advanceTimersByTimeAsync(50);
      off();
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(made).toHaveLength(3);
    expect(live()).toHaveLength(3);
  });

  it('subscribers hear each change, and a snapshot is the same object until one', async () => {
    const rasters = createRasters(raster());
    const heard = vi.fn();
    const stop = rasters.subscribe(heard);
    const before = rasters.get();
    expect(rasters.get()).toBe(before);
    rasters.acquire(WIDE, 1, VIEW);
    await settle();
    expect(heard).toHaveBeenCalled();
    expect(rasters.get()).not.toBe(before);
    stop();
  });
});

describe('the raster\'s size', () => {
  it('is the size in CSS pixels times the ratio capped at 2, and never past the pixel budget of 2 million', () => {
    expect(rasterSize({ width: 1440, height: 900 }, 1)).toEqual({ width: 1440, height: 900, scale: 1 });
    expect(rasterSize({ width: 390, height: 844 }, 3)).toEqual({ width: 780, height: 1688, scale: 2 });
    const capped = rasterSize({ width: 1440, height: 900 }, 3);
    expect(capped.width * capped.height).toBeLessThanOrEqual(2_000_000);
    expect(capped.scale).toBeGreaterThan(1);
    expect(capped.scale).toBeLessThan(2);
    const huge = rasterSize({ width: 3840, height: 2160 }, 2);
    expect(huge.width * huge.height).toBeLessThanOrEqual(2_000_000);
    expect(huge.scale).toBeGreaterThan(0);
  });
});

describe('the real rasterizer', () => {
  /* jsdom has no WebGL: the drawing (haze.ts's `drawHaze`) is a stand-in here, and what is held is what the rasterizer does around it. */
  const stage = (canvas: object) => { vi.spyOn(document, 'createElement').mockReturnValue(canvas as HTMLCanvasElement); };
  const png = () => (done: (b: Blob) => void) => done(new Blob());

  beforeEach(() => { vi.mocked(drawHaze).mockReset(); });

  it('throws where the haze cannot be drawn (no WebGL), and makes no URL', async () => {
    vi.mocked(drawHaze).mockImplementation(() => { throw new Error('this browser has no WebGL for the field'); });
    stage({ getContext: () => null, toBlob: png(), width: 0, height: 0 });
    await expect(rasterize(layer(1), VIEW, 1)).rejects.toThrow('WebGL');
    expect(revoked).toEqual([]);
  });

  it('draws the haze at the raster\'s pixels and returns the PNG\'s URL', async () => {
    const canvas = { getContext: () => null, toBlob: png(), width: 0, height: 0 };
    stage(canvas);
    const l = layer(7);
    const url = await rasterize(l, VIEW, 1);
    expect(drawHaze).toHaveBeenCalledWith(canvas, l, VIEW, rasterSize(VIEW, 1));
    expect(url).toBe('blob:test/0');
  });

  it('draws with the layer\'s own size, so the mail bake and the page draw a layer one way (one function, haze.ts)', async () => {
    stage({ getContext: () => null, toBlob: png(), width: 0, height: 0 });
    await rasterize(layer(7), { width: 1000, height: 600 }, 2);
    expect(drawHaze).toHaveBeenCalledWith(expect.anything(), expect.anything(), { width: 1000, height: 600 }, rasterSize({ width: 1000, height: 600 }, 2));
  });

  it('zeroes the canvas and loses the WebGL context once it has the PNG, so no context outlives the draw', async () => {
    const loseContext = vi.fn();
    const canvas = { getContext: () => ({ getExtension: (n: string) => (n === 'WEBGL_lose_context' ? { loseContext } : null) }), toBlob: png(), width: 5, height: 5 };
    stage(canvas);
    await rasterize(layer(1), VIEW, 1);
    expect(loseContext).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it('loses the context and zeroes the canvas when drawHaze throws after a context exists', async () => {
    const loseContext = vi.fn();
    const getExtension = vi.fn((n: string) => (n === 'WEBGL_lose_context' ? { loseContext } : null));
    vi.mocked(drawHaze).mockImplementation(() => { throw new Error('the program would not link'); });
    const canvas = { getContext: (k: string) => (k === 'webgl' ? { getExtension } : null), toBlob: png(), width: 5, height: 5 };
    stage(canvas);
    await expect(rasterize(layer(1), VIEW, 1)).rejects.toThrow('link');
    expect(getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect(loseContext).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
  });

  it('loses the context and zeroes the canvas when the canvas gives no image, and throws', async () => {
    const loseContext = vi.fn();
    const canvas = { getContext: () => ({ getExtension: () => ({ loseContext }) }), toBlob: (done: (b: null) => void) => done(null), width: 5, height: 5 };
    stage(canvas);
    await expect(rasterize(layer(1), VIEW, 1)).rejects.toThrow('no image');
    expect(loseContext).toHaveBeenCalledOnce();
    expect(canvas.width).toBe(0);
  });
});

describe('the page\'s own rasterizer: the haze is baked after the content has painted, one layer to a task', () => {
  /*
   * The first frame's cost. The shader runs on the main thread (software GL in a headless browser, a slow GPU anywhere), and four layers
   * drawn in the one task that mounts the glass held the page's own content behind them (e2e/load.spec.ts: the first thread row at 5.4s
   * for 4.7s before the haze was a shader). So the page's cache draws nothing until a frame has been painted, and then one layer a
   * frame, so what is on the page paints between the layers.
   */
  const png = () => (done: (b: Blob) => void) => done(new Blob());
  beforeEach(() => {
    vi.mocked(drawHaze).mockReset();
    vi.spyOn(document, 'createElement').mockImplementation(() => ({ getContext: () => null, toBlob: png(), width: 0, height: 0 }) as unknown as HTMLCanvasElement);
    fieldRasters.reset();
  });
  afterEach(() => { fieldRasters.reset(); vi.restoreAllMocks(); });

  it('draws nothing in the task that asks, and no more than one layer in any task after it', async () => {
    const painted: number[] = [];
    const frames = vi.spyOn(window, 'requestAnimationFrame');
    fieldRasters.acquire(WIDE, 1, VIEW);
    /* Everything that is ready now has run: the microtasks, and the timers due at once. */
    await vi.advanceTimersByTimeAsync(0);
    expect(drawHaze).toHaveBeenCalledTimes(0);
    /* Then every timer, one at a time: a task's worth each. */
    let before = 0;
    for (let i = 0; i < 100 && vi.getTimerCount() > 0; i++) {
      await vi.advanceTimersToNextTimerAsync();
      const now = vi.mocked(drawHaze).mock.calls.length;
      painted.push(now - before);
      before = now;
    }
    expect(Math.max(...painted)).toBe(1);
    expect(drawHaze).toHaveBeenCalledTimes(WIDE.length);
    /* Each layer waited for a frame of its own to be painted. */
    expect(frames.mock.calls.length).toBeGreaterThanOrEqual(WIDE.length);
    expect(fieldRasters.get().urls).toHaveLength(WIDE.length);
  });
});

describe('the haze in a worker: the shader\'s wait is not the page\'s', () => {
  /*
   * A WebGL canvas read back (toBlob) blocks the thread that reads it until the shader is done, and where the shader runs on the CPU (a
   * headless browser's software GL, a slow GPU) that is 100 to 300ms a layer: four of them in the thread that paints held the page's own
   * content back (e2e/load.spec.ts), and drawn after the first frame they stalled the next 1.2s of clicks and frames (the same spec's
   * 300ms windows, e2e/pack-reveal.spec.ts's 120 frames). A worker's OffscreenCanvas draws the same pixels and blocks only the worker.
   */
  class FakeWorker {
    static all: FakeWorker[] = [];
    posted: { id: number; layer: FieldLayer; size: { width: number; height: number }; pixels: { width: number; height: number } }[] = [];
    ended = false;
    private on: Record<string, ((e: unknown) => void)[]> = {};
    constructor() { FakeWorker.all.push(this); }
    addEventListener(kind: string, fn: (e: unknown) => void) { (this.on[kind] ??= []).push(fn); }
    postMessage(m: FakeWorker['posted'][number]) { this.posted.push(m); }
    terminate() { this.ended = true; }
    emit(kind: string, e: unknown) { for (const fn of this.on[kind] ?? []) fn(e); }
    answer(i: number, extra: object = { png: new Blob() }) { this.emit('message', { data: { id: this.posted[i]!.id, ...extra } }); }
  }
  beforeEach(() => {
    FakeWorker.all = [];
    vi.mocked(drawHaze).mockReset();
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('OffscreenCanvas', class {});
    setHazeWorker(() => new FakeWorker() as unknown as Worker);
  });
  afterEach(() => { hazeProbe.reset(); setHazeWorker(null); });

  it('draws a layer in the worker and draws nothing on this thread', async () => {
    const made = vi.spyOn(document, 'createElement');
    const url = rasterizeHaze(layer(7), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    expect(FakeWorker.all).toHaveLength(1);
    expect(FakeWorker.all[0]!.posted).toHaveLength(1);
    expect(FakeWorker.all[0]!.posted[0]).toMatchObject({ layer: layer(7), size: VIEW, pixels: rasterSize(VIEW, 1) });
    FakeWorker.all[0]!.answer(0);
    expect(await url).toBe('blob:test/0');
    expect(drawHaze).not.toHaveBeenCalled();
    expect(made).not.toHaveBeenCalledWith('canvas');
  });

  it('answers each layer its own: four posted at once come back in any order', async () => {
    const all = [1, 2, 3, 4].map((n) => rasterizeHaze(layer(n), VIEW, 1));
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    const w = FakeWorker.all[0]!;
    expect(w.posted.map((m) => m.layer.seed)).toEqual([1, 2, 3, 4]);
    w.answer(2); w.answer(0); w.answer(3); w.answer(1);
    /* The URLs are made as the answers come (3rd layer's first), and each goes to the layer it was drawn for. */
    expect(await Promise.all(all)).toEqual(['blob:test/1', 'blob:test/3', 'blob:test/0', 'blob:test/2']);
  });

  it('rejects with the worker\'s own words where it cannot draw (no WebGL there), and does not draw on this thread instead', async () => {
    const url = rasterizeHaze(layer(1), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    FakeWorker.all[0]!.answer(0, { error: 'this browser has no WebGL for the field' });
    await expect(url).rejects.toThrow('no WebGL');
    expect(drawHaze).not.toHaveBeenCalled();
  });

  it('ends after the last layer by HAZE_IDLE_MS, and starts again for the next', async () => {
    const first = rasterizeHaze(layer(1), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    FakeWorker.all[0]!.answer(0);
    await first;
    await vi.advanceTimersByTimeAsync(HAZE_IDLE_MS - 1);
    expect(FakeWorker.all[0]!.ended).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWorker.all[0]!.ended).toBe(true);
    const next = rasterizeHaze(layer(2), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    expect(FakeWorker.all).toHaveLength(2);
    FakeWorker.all[1]!.answer(0);
    await next;
  });

  it('a worker that cannot load is let go, and the layers it was holding are drawn here, a frame after one has painted', async () => {
    vi.spyOn(document, 'createElement').mockImplementation(() => ({ getContext: () => null, toBlob: (done: (b: Blob) => void) => done(new Blob()), width: 0, height: 0 }) as unknown as HTMLCanvasElement);
    const url = rasterizeHaze(layer(1), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    FakeWorker.all[0]!.emit('error', { message: 'could not load', filename: '', lineno: 0 });
    expect(FakeWorker.all[0]!.ended).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(await url).toBe('blob:test/0');
    expect(drawHaze).toHaveBeenCalledTimes(1);
    /* And it is not tried again: the next layer goes straight to this thread. */
    const next = rasterizeHaze(layer(2), VIEW, 1);
    await vi.advanceTimersByTimeAsync(100);
    await next;
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('gives the worker nothing until the page has been quiet for HAZE_QUIET_MS: a layer is one draw that cannot be stopped, and a press just after it begins waits on it', async () => {
    const url = rasterizeHaze(layer(1), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS - 1);
    expect(FakeWorker.all).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWorker.all[0]!.posted).toHaveLength(1);
    FakeWorker.all[0]!.answer(0);
    await url;
  });

  it('a press or a key starts the quiet over', async () => {
    const url = rasterizeHaze(layer(1), VIEW, 1);
    await vi.advanceTimersByTimeAsync(500);
    document.dispatchEvent(new Event('pointerdown'));
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS - 1);
    expect(FakeWorker.all).toHaveLength(0);
    document.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS - 1);
    expect(FakeWorker.all).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWorker.all[0]!.posted).toHaveLength(1);
    FakeWorker.all[0]!.answer(0);
    await url;
  });

  it('a press while the worker draws ends it, and the layers it has not answered are given to a new one after the quiet, from the start', async () => {
    const all = [1, 2, 3].map((n) => rasterizeHaze(layer(n), VIEW, 1));
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    const first = FakeWorker.all[0]!;
    expect(first.posted.map((m) => m.layer.seed)).toEqual([1, 2, 3]);
    first.answer(0);
    document.dispatchEvent(new Event('pointerdown'));
    expect(first.ended).toBe(true);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS - 1);
    expect(FakeWorker.all).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const second = FakeWorker.all[1]!;
    expect(second.posted.map((m) => m.layer.seed)).toEqual([2, 3]);
    /* What the ended worker had half drawn is never answered, and if it were it would not be heard. */
    first.answer(1);
    second.answer(0); second.answer(1);
    expect(await Promise.all(all)).toEqual(['blob:test/0', 'blob:test/1', 'blob:test/2']);
  });

  it('a player who never stops pressing still gets the haze, HAZE_PATIENCE_MS after the first layer was asked', async () => {
    const url = rasterizeHaze(layer(1), VIEW, 1);
    for (let t = 0; t < HAZE_PATIENCE_MS - 500; t += 500) { document.dispatchEvent(new Event('pointerdown')); await vi.advanceTimersByTimeAsync(500); }
    expect(FakeWorker.all).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(FakeWorker.all[0]!.posted).toHaveLength(1);
    /* And once it has been waited for, a press no longer ends it. */
    document.dispatchEvent(new Event('pointerdown'));
    expect(FakeWorker.all[0]!.ended).toBe(false);
    FakeWorker.all[0]!.answer(0);
    await url;
  });

  it('listens to nothing once every layer is answered: a press then leaves the worker to its idle end', async () => {
    const url = rasterizeHaze(layer(1), VIEW, 1);
    await vi.advanceTimersByTimeAsync(HAZE_QUIET_MS);
    FakeWorker.all[0]!.answer(0);
    await url;
    document.dispatchEvent(new Event('pointerdown'));
    expect(FakeWorker.all[0]!.ended).toBe(false);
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
});
