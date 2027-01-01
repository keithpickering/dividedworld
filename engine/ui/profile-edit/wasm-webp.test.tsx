import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const init = vi.fn(async () => ({}));
const encode = vi.fn(async (_image: unknown, _options?: unknown) => new ArrayBuffer(4));
vi.mock('@jsquash/webp/encode.js', () => ({ init, default: encode }));
vi.mock('@jsquash/webp/codec/enc/webp_enc.wasm?url', () => ({ default: '/enc.wasm' }));

const fakeCanvas = () => ({ getContext: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }) }) }) as unknown as HTMLCanvasElement;

let compile: ReturnType<typeof vi.fn>;
let fetched: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.resetModules();
  init.mockClear();
  encode.mockClear();
  compile = vi.fn(async () => ({}));
  fetched = vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
  vi.stubGlobal('fetch', fetched);
  vi.spyOn(WebAssembly, 'compile').mockImplementation(compile as never);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the WebAssembly encoder', () => {
  test('is fetched and compiled once for two encodes', async () => {
    const { encodeWebpWasm } = await import('./wasm-webp.ts');
    const a = await encodeWebpWasm(fakeCanvas(), { width: 1, height: 1 }, { quality: 0.9 });
    await encodeWebpWasm(fakeCanvas(), { width: 1, height: 1 }, { quality: 0.5 });
    expect(a.type).toBe('image/webp');
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(compile).toHaveBeenCalledTimes(1);
    expect(init).toHaveBeenCalledTimes(1);
    expect(encode).toHaveBeenCalledTimes(2);
  });

  test('a quality is passed to the encoder as a percent, and lossless as lossless 1, exact 1', async () => {
    const { encodeWebpWasm } = await import('./wasm-webp.ts');
    await encodeWebpWasm(fakeCanvas(), { width: 1, height: 1 }, { quality: 0.8 });
    expect(encode.mock.calls[0]?.[1]).toEqual({ quality: 80 });
    await encodeWebpWasm(fakeCanvas(), { width: 1, height: 1 }, { lossless: true });
    expect(encode.mock.calls[1]?.[1]).toEqual({ lossless: 1, exact: 1 });
  });

  test('the pixels are read from the canvas\'s 2d context, and a canvas that has none is said so', async () => {
    const { encodeWebpWasm } = await import('./wasm-webp.ts');
    const getContext = vi.fn((_kind: string) => null);
    await expect(encodeWebpWasm({ getContext } as unknown as HTMLCanvasElement, { width: 1, height: 1 }, { quality: 0.9 })).rejects.toThrow('no 2d context');
    expect(getContext).toHaveBeenCalledWith('2d');
  });

  test('a failed load is tried again on the next encode', async () => {
    const { encodeWebpWasm } = await import('./wasm-webp.ts');
    fetched.mockResolvedValueOnce({ ok: false });
    await expect(encodeWebpWasm(fakeCanvas(), { width: 1, height: 1 }, { quality: 0.9 })).rejects.toThrow();
    await encodeWebpWasm(fakeCanvas(), { width: 1, height: 1 }, { quality: 0.9 });
    expect(compile).toHaveBeenCalledTimes(1);
  });
});
