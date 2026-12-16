import { describe, expect, test } from 'vitest';
import { CropError, type Picture, type PictureIo, type Rect } from '../profile-edit/crops.ts';
import { webpSize } from '../profile-edit/webp.ts';
import { trophyArt } from './trophy-art.ts';

/* ---- WebP files, built byte by byte: VP8L for lossless, VP8 for lossy, no color profile ---- */
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const chunk = (kind: string, data: readonly number[]) => [...ascii(kind), ...le32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
const riff = (c: number[]) => Uint8Array.from([...ascii('RIFF'), ...le32(4 + c.length), ...ascii('WEBP'), ...c]);
const lossless = (w: number, h: number, pad = 20) => riff(chunk('VP8L', [0x2f, ...le32((w - 1) | ((h - 1) << 14)), ...Array<number>(pad).fill(0)]));
const lossy = (w: number, h: number) => riff(chunk('VP8 ', [0x10, 0, 0, 0x9d, 0x01, 0x2a, w & 255, w >> 8, h & 255, h >> 8, 0, 0]));
const blob = (b: Uint8Array) => new Blob([b as BlobPart], { type: 'image/webp' });

interface Size { width: number; height: number }
interface Recorder {
  readonly io: PictureIo;
  readonly encoded: { out: Size; quality: number }[];
  readonly losslessCalls: Picture[];
  released: number;
}
/** An io whose files decode as a picture of `natural`; `lossless` is what encodeLossless answers (by default a lossless WebP of the picture's own size). */
function recorder(natural: Size, losslessAnswer?: (picture: Picture) => Uint8Array): Recorder {
  const r: Recorder = {
    encoded: [], losslessCalls: [], released: 0,
    io: {
      async loadFile(): Promise<Picture> {
        return { ...natural, url: 'blob:x', source: {} as CanvasImageSource, release: () => { r.released += 1; } };
      },
      async loadUrl(): Promise<Picture> { throw new Error('not used'); },
      async encode(_p: Picture, _cut: Rect, out: Size, quality: number) {
        r.encoded.push({ out, quality });
        return blob(lossy(out.width, out.height));
      },
      async encodeLossless(picture: Picture) {
        r.losslessCalls.push(picture);
        return blob(losslessAnswer ? losslessAnswer(picture) : lossless(picture.width, picture.height));
      },
    } as PictureIo,
  };
  return r;
}

/** What trophyArt answers. */
interface Answer { width: number; height: number; blob: Blob }
async function ask(r: Recorder): Promise<Answer> {
  return (await trophyArt(r.io, new File(['x'], 'a.png'))) as unknown as Answer;
}
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

describe('an admin\'s small picture is kept pixel for pixel', () => {
  test('a 16 by 14 picture is encoded lossless once, never lossy, and answers its size and the lossless bytes', async () => {
    const r = recorder({ width: 16, height: 14 });
    const answer = await ask(r);
    expect(r.losslessCalls).toHaveLength(1);
    expect(r.encoded).toHaveLength(0);
    expect({ width: answer.width, height: answer.height }).toEqual({ width: 16, height: 14 });
    expect(await bytesOf(answer.blob)).toEqual(lossless(16, 14));
    expect(r.released).toBe(1);
  });

  test('a 1 by 1 picture is lossless too', async () => {
    const r = recorder({ width: 1, height: 1 });
    const answer = await ask(r);
    expect(r.losslessCalls).toHaveLength(1);
    expect({ width: answer.width, height: answer.height }).toEqual({ width: 1, height: 1 });
  });

  test('a 17 by 16 picture is not a sprite: encoded lossy at 17 by 16, never lossless', async () => {
    const r = recorder({ width: 17, height: 16 });
    const answer = await ask(r);
    expect(r.losslessCalls).toHaveLength(0);
    expect(r.encoded.length).toBeGreaterThan(0);
    expect(r.encoded[0]!.out).toEqual({ width: 17, height: 16 });
    expect({ width: answer.width, height: answer.height }).toEqual({ width: 17, height: 16 });
  });

  test('[holds] a 96 by 48 picture is drawn down lossy at 48 by 24', async () => {
    const r = recorder({ width: 96, height: 48 });
    await trophyArt(r.io, new File(['x'], 'a.png'));
    expect(r.encoded[0]!.out).toEqual({ width: 48, height: 24 });
  });

  test('a 96 by 48 picture answers 48 by 24', async () => {
    const answer = await ask(recorder({ width: 96, height: 48 }));
    expect({ width: answer.width, height: answer.height }).toEqual({ width: 48, height: 24 });
    expect(webpSize(await bytesOf(answer.blob))).toEqual({ width: 48, height: 24 });
  });

  test('a lossless picture over 16 KB is refused in words', async () => {
    const over = recorder({ width: 16, height: 16 }, () => lossless(16, 16, 16 * 1024 + 2 - 12 - 8 - 5));
    await expect(trophyArt(over.io, new File(['x'], 'a.png'))).rejects.toThrow(CropError);
    const again = recorder({ width: 16, height: 16 }, () => lossless(16, 16, 16 * 1024 + 2 - 12 - 8 - 5));
    await expect(trophyArt(again.io, new File(['x'], 'a.png'))).rejects.toThrow('The picture is too large (16 KB at most), so nothing was sent. Choose a smaller picture.');
    expect(again.released).toBe(1);
  });

  test('a lossless picture that came out another size is refused', async () => {
    const r = recorder({ width: 16, height: 16 }, () => lossless(15, 16));
    await expect(trophyArt(r.io, new File(['x'], 'a.png'))).rejects.toThrow('The picture came out a different size than asked, so nothing was sent.');
    expect(r.released).toBe(1);
  });

  test('[holds] a 96 by 48 picture is released once', async () => {
    const r = recorder({ width: 96, height: 48 });
    await trophyArt(r.io, new File(['x'], 'a.png'));
    expect(r.released).toBe(1);
  });

  test('a lossless answer of another size rejects, and the picture is released once', async () => {
    const bad = recorder({ width: 16, height: 16 }, () => lossless(15, 16));
    await expect(trophyArt(bad.io, new File(['x'], 'a.png'))).rejects.toThrow(CropError);
    expect(bad.released).toBe(1);
  });
});
