/** picture.ts's handling of a moving picture, over stand-ins for the browser's image, canvas and bitmap: jsdom has none. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Motion } from './moving/motion.ts';

const encodeWebpPixels = vi.fn();
vi.mock('./wasm-webp.ts', () => ({ encodeWebpWasm: vi.fn(), encodeWebpPixels }));

const { browserIo } = await import('./picture.ts');

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const gif = (n: number) => new Uint8Array([...ascii('GIF89a'), ...u16(4), ...u16(4), 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
  ...Array.from({ length: n }, () => [0x2c, 0, 0, 0, 0, ...u16(4), ...u16(4), 0, 2, 2, 0x44, 0x01, 0]).flat(), 0x3b]);

/** The size every image opens at; each test may change it. */
let natural = { width: 4, height: 4 };
let imageFails: (src: string) => boolean;
let made: string[];
let revoked: string[];
let calls: string[];
let bitmaps: { closed: boolean }[];
let bitmapFails: boolean;
let canvases: { width: number; height: number }[];
let drawFails: boolean;

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  crossOrigin = '';
  naturalWidth = 0;
  naturalHeight = 0;
  set src(value: string) {
    queueMicrotask(() => {
      if (imageFails(value)) { this.onerror?.(); return; }
      this.naturalWidth = natural.width;
      this.naturalHeight = natural.height;
      this.onload?.();
    });
  }
}

const realCreate = document.createElement.bind(document);
beforeEach(() => {
  natural = { width: 4, height: 4 };
  imageFails = () => false;
  made = [];
  revoked = [];
  calls = [];
  bitmaps = [];
  bitmapFails = false;
  canvases = [];
  drawFails = false;
  vi.stubGlobal('Image', FakeImage);
  vi.stubGlobal('ImageData', class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
  vi.stubGlobal('createImageBitmap', async () => {
    if (bitmapFails) throw new Error('no bitmap');
    const bitmap = { width: 4, height: 4, closed: false, close() { this.closed = true; } };
    bitmaps.push(bitmap);
    return bitmap;
  });
  URL.createObjectURL = vi.fn(() => { const url = `blob:${made.length}`; made.push(url); return url; });
  URL.revokeObjectURL = vi.fn((url: string) => { revoked.push(url); });
  vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
    if (tag !== 'canvas') return realCreate(tag);
    const canvas = { width: 0, height: 0 } as { width: number; height: number; getContext: unknown; toBlob: unknown };
    const note = (name: string) => (...args: unknown[]) => { calls.push(`${name} ${args.filter((a) => typeof a === 'number' || typeof a === 'string').join(' ')}`.trim()); };
    canvases.push(canvas);
    const ctx = {
      imageSmoothingQuality: 'low',
      drawImage: (...args: unknown[]) => { if (drawFails) throw new Error('draw'); note('draw')(...args); }, clearRect: note('clear'), putImageData: note('put'),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    };
    canvas.getContext = () => ctx;
    canvas.toBlob = (done: (b: Blob) => void, type = 'image/png') => { done(new Blob(['x'], { type })); };
    return canvas as unknown as HTMLElement;
  });
  encodeWebpPixels.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const file = (bytes: Uint8Array, type = 'image/gif') => new Blob([bytes as BlobPart], { type });

describe('browserIo.loadFile', () => {
  test('a picture that moves has its motion and its first frame, both released with it', async () => {
    const picture = await browserIo.loadFile(file(gif(2)));
    expect(picture.motion?.kind).toBe('moves');
    expect(picture.stillUrl).toBe('blob:1');
    expect(bitmaps.map((b) => b.closed)).toEqual([true]);
    picture.release();
    expect(revoked.sort()).toEqual(['blob:0', 'blob:1']);
  });

  test('a still picture is as before, with nothing more made', async () => {
    const picture = await browserIo.loadFile(file(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]), 'image/jpeg'));
    expect(picture.motion).toEqual({ kind: 'still' });
    expect(picture.stillUrl).toBeUndefined();
    expect(made).toEqual(['blob:0']);
  });

  test('frames of another size than the picture the browser opened are held, not cut wrongly', async () => {
    natural = { width: 8, height: 8 };
    const picture = await browserIo.loadFile(file(gif(2)));
    expect(picture.motion).toEqual({ kind: 'held', why: 'This picture\'s frames could not be read, so your avatar will stay still.' });
    /* Its still is what the browser itself draws first. */
    expect(picture.stillUrl).toBe('blob:1');
  });

  test('a first frame the browser cannot open holds the motion, and an <img> is tried before that', async () => {
    bitmapFails = true;
    const viaImg = await browserIo.loadFile(file(gif(2)));
    expect(viaImg.motion?.kind).toBe('moves');
    expect(revoked).toContain('blob:1');
    made = [];
    imageFails = (src) => src === 'blob:1';
    const neither = await browserIo.loadFile(file(gif(2)));
    expect(neither.motion?.kind).toBe('held');
    expect(neither.url).toBe('blob:0');
    /* What the browser opened still gives a first frame, drawn to a canvas. */
    expect(neither.stillUrl).toBe('blob:2');
  });

  test('where no first frame can be drawn at all, there is no stillUrl', async () => {
    vi.mocked(document.createElement).mockImplementation((tag: string) => {
      if (tag === 'canvas') throw new Error('no canvas');
      return realCreate(tag);
    });
    const picture = await browserIo.loadFile(file(gif(2)));
    expect(picture.motion?.kind).toBe('held');
    expect(picture.stillUrl).toBeUndefined();
  });

  test('a file that cannot be read for its motion still loads, held with why', async () => {
    const broken = file(gif(2));
    broken.slice = () => { throw new Error('unreadable'); };
    const picture = await browserIo.loadFile(broken);
    expect(picture.motion).toEqual({ kind: 'held', why: 'This picture\'s frames could not be read, so your avatar will stay still.' });
    expect(picture.url).toBe('blob:0');
  });
});

describe('what the browser is given back', () => {
  const sizes = () => canvases.map((c) => [c.width, c.height]);

  test('the first frame\'s canvas is emptied once its picture is made', async () => {
    await browserIo.loadFile(file(gif(2)));
    expect(sizes()).toEqual([[0, 0]]);
  });

  test('a first frame that cannot be drawn is still closed, and its canvas emptied', async () => {
    drawFails = true;
    await browserIo.loadFile(file(gif(2)));
    expect(bitmaps.map((b) => b.closed)).toEqual([true]);
    expect(sizes()).toEqual([[0, 0], [0, 0]]);
  });
});

describe('browserIo.loadUrl', () => {
  const answer = (body: Uint8Array, status = 200) => vi.fn(async () => new Response(body as BlobPart, { status }));

  test('an address that moves takes its frames from the moving file beside it', async () => {
    const fetched = answer(gif(2));
    vi.stubGlobal('fetch', fetched);
    natural = { width: 8, height: 8 };
    const picture = await browserIo.loadUrl('https://x.test/a.moves.webp');
    expect(fetched).toHaveBeenCalledWith('https://x.test/a.moving.webp');
    expect(picture.motion?.kind).toBe('moves');
    expect(picture.url).toBe('https://x.test/a.moves.webp');
  });

  test('a moving file of another shape, or none, is held and never an error', async () => {
    vi.stubGlobal('fetch', answer(gif(2)));
    natural = { width: 8, height: 12 };
    expect((await browserIo.loadUrl('https://x.test/a.moves.webp')).motion?.kind).toBe('held');
    vi.stubGlobal('fetch', answer(gif(2), 404));
    expect((await browserIo.loadUrl('https://x.test/a.moves.webp')).motion?.kind).toBe('held');
  });

  test('a still address fetches nothing', async () => {
    const fetched = answer(gif(2));
    vi.stubGlobal('fetch', fetched);
    const picture = await browserIo.loadUrl('https://x.test/a.webp');
    expect(picture.motion).toBeUndefined();
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('browserIo.encodeMoving', () => {
  const motion = (): Extract<Motion, { kind: 'moves' }> => {
    const frame = { x: 0, y: 0, width: 4, height: 4, ms: 100, after: 'restore' as const, over: false, file: new Uint8Array(1), type: 'image/gif' };
    return { kind: 'moves', width: 4, height: 4, frames: [frame, { ...frame, after: 'keep', over: true }], keep: [{ index: 0, ms: 100 }, { index: 1, ms: 100 }] };
  };
  const still = (w: number, h: number) => {
    const data = [0x2f, (w - 1) & 255, ((w - 1) >> 8) | (((h - 1) & 3) << 6), (h - 1) >> 2, 0, 0];
    return new Uint8Array([...ascii('RIFF'), 18, 0, 0, 0, ...ascii('WEBP'), ...ascii('VP8L'), data.length, 0, 0, 0, ...data]);
  };

  test('draws each frame, cuts it at the size asked, reads it at 24 by 24, and encodes at the quality', async () => {
    encodeWebpPixels.mockImplementation(async (pixels: { width: number; height: number }) => new Blob([still(pixels.width, pixels.height) as BlobPart]));
    const counts: number[] = [];
    const got = await browserIo.encodeMoving!(motion(), { x: 1, y: 0, width: 2, height: 3 }, { width: 6, height: 8 }, 0.6, 1000, (done) => counts.push(done));
    expect(got.file?.type).toBe('image/webp');
    expect(got.flashes).toBe(false);
    expect(counts).toEqual([1, 2]);
    expect(encodeWebpPixels.mock.calls[0]![1]).toEqual({ quality: 0.6 });
    expect([encodeWebpPixels.mock.calls[0]![0].width, encodeWebpPixels.mock.calls[0]![0].height]).toEqual([6, 8]);
    /* The first frame: kept beneath, cleared, drawn, cut, read small, then put back. */
    expect(calls.slice(0, 7)).toEqual(['clear 0 0 4 4', 'draw 0 0', 'clear 0 0 6 8', 'draw 1 0 2 3 0 0 6 8', 'clear 0 0 24 24', 'draw 0 0 24 24', 'put 0 0']);
    expect(bitmaps.every((b) => b.closed)).toBe(true);
  });

  test('a pass empties its three canvases, also when it is stopped or fails', async () => {
    encodeWebpPixels.mockImplementation(async (pixels: { width: number; height: number }) => new Blob([still(pixels.width, pixels.height) as BlobPart]));
    const pass = (onFrame?: () => void) => browserIo.encodeMoving!(motion(), { x: 0, y: 0, width: 4, height: 4 }, { width: 6, height: 8 }, 0.6, 1000, onFrame);
    const empty = [[0, 0], [0, 0], [0, 0]];
    await pass();
    expect(canvases.map((c) => [c.width, c.height])).toEqual(empty);
    canvases = [];
    await expect(pass(() => { throw new Error('left'); })).rejects.toThrow('left');
    expect(canvases.map((c) => [c.width, c.height])).toEqual(empty);
    canvases = [];
    encodeWebpPixels.mockRejectedValue(new Error('wasm'));
    await expect(pass()).rejects.toThrow('wasm');
    expect(canvases.map((c) => [c.width, c.height])).toEqual(empty);
  });

  test('a file past its limit comes back as none', async () => {
    encodeWebpPixels.mockImplementation(async (pixels: { width: number; height: number }) => new Blob([still(pixels.width, pixels.height) as BlobPart]));
    expect((await browserIo.encodeMoving!(motion(), { x: 0, y: 0, width: 4, height: 4 }, { width: 6, height: 8 }, 0.6, 10)).file).toBeNull();
  });
});
