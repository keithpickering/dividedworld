import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CropError } from './crops.ts';

const encodeWebpWasm = vi.fn();
vi.mock('./wasm-webp.ts', () => ({ encodeWebpWasm }));

const { browserIo } = await import('./picture.ts');

const source = { tag: 'source' } as unknown as CanvasImageSource;
const picture = { source, width: 37, height: 21 } as never;

let canvas: { width: number; height: number; getContext: ReturnType<typeof vi.fn> };
let smoothingAtDraw: unknown[];
let drawImage: ReturnType<typeof vi.fn>;
let ctx: { imageSmoothingEnabled: boolean; drawImage: ReturnType<typeof vi.fn> };

beforeEach(() => {
  smoothingAtDraw = [];
  ctx = { imageSmoothingEnabled: true, drawImage: vi.fn() };
  drawImage = ctx.drawImage;
  drawImage.mockImplementation(() => { smoothingAtDraw.push(ctx.imageSmoothingEnabled); });
  canvas = { width: 300, height: 150, getContext: vi.fn(() => ctx) };
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement);
  encodeWebpWasm.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('browserIo.encodeLossless', () => {
  test('draws the picture 1:1 on a canvas of its own size with smoothing off', async () => {
    encodeWebpWasm.mockResolvedValue(new Blob(['x'], { type: 'image/webp' }));
    await browserIo.encodeLossless!(picture);
    expect(document.createElement).toHaveBeenCalledWith('canvas');
    expect(canvas.width).toBe(37);
    expect(canvas.height).toBe(21);
    expect(canvas.getContext).toHaveBeenCalledWith('2d');
    expect(smoothingAtDraw).toEqual([false]);
    expect(drawImage).toHaveBeenCalledWith(source, 0, 0, 37, 21);
  });

  test('encodes that canvas losslessly and returns the encoder\'s Blob', async () => {
    const blob = new Blob(['webp'], { type: 'image/webp' });
    encodeWebpWasm.mockResolvedValue(blob);
    const out = await browserIo.encodeLossless!(picture);
    expect(out).toBe(blob);
    expect(encodeWebpWasm).toHaveBeenCalledTimes(1);
    expect(encodeWebpWasm).toHaveBeenCalledWith(canvas, picture, { lossless: true });
  });

  test('a canvas with no 2d context rejects with a CropError', async () => {
    canvas.getContext.mockReturnValue(null);
    const err = await browserIo.encodeLossless!(picture).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CropError);
    expect((err as Error).message).toBe('This browser cannot cut pictures.');
    expect(encodeWebpWasm).not.toHaveBeenCalled();
  });

  test('an encoder failure rejects with a CropError', async () => {
    encodeWebpWasm.mockRejectedValue(new Error('wasm blew up'));
    const err = await browserIo.encodeLossless!(picture).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CropError);
    expect((err as Error).message).toBe('This browser could not save the picture.');
  });
});
