// @vitest-environment node
/**
 * The picture sheets' pure parts (e2e/story-shots.ts, `npm run shots`): how `compare` orders the screens by the share of
 * pixels that differ, which screens exist on one side only, how that share is counted between two pictures, and the PNG
 * reader it counts them with. A tool, not a guard: the browser half (`take`) is run by hand, so only these are held here.
 * Each case plants a pair of lists where the wrong answer (the input's own order, a one-sided list that includes a shared
 * screen, a share that ignores the part past the shorter picture) differs from the right one.
 */
import { deflateSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { decodePng, orderByDifference, screensOnOneSide, shareDiffering } from './story-shots.ts';

describe('orderByDifference', () => {
  test('puts the screen with the larger share first, and screens that did not change last', () => {
    const rows = [{ screen: 'a', share: 0 }, { screen: 'b', share: 0.25 }, { screen: 'c', share: 0.0001 }, { screen: 'd', share: 0.5 }];
    expect(orderByDifference(rows).map((r) => r.screen)).toEqual(['d', 'b', 'c', 'a']);
  });
  test('breaks a tie by name, so two runs list the same order, and leaves its input as it was', () => {
    const rows = [{ screen: 'z', share: 0.1 }, { screen: 'm', share: 0.1 }, { screen: 'a', share: 0.1 }];
    expect(orderByDifference(rows).map((r) => r.screen)).toEqual(['a', 'm', 'z']);
    expect(rows.map((r) => r.screen)).toEqual(['z', 'm', 'a']);
  });
});

describe('orderByDifference with unstable screens', () => {
  test('lists a stable difference before an unstable one however small, and an unchanged screen last', () => {
    const rows = [
      { screen: 'a', share: 0, unstable: false }, { screen: 'b', share: 0.9, unstable: true },
      { screen: 'c', share: 0.001, unstable: false }, { screen: 'd', share: 0.5, unstable: true }, { screen: 'e', share: 0, unstable: true },
    ];
    expect(orderByDifference(rows).map((r) => r.screen)).toEqual(['c', 'b', 'd', 'a', 'e']);
  });
});

describe('screensOnOneSide', () => {
  test('names each screen only one folder has, and none that both have', () => {
    expect(screensOnOneSide(['a', 'b', 'c'], ['b', 'c', 'd', 'e'])).toEqual({ before: ['a'], after: ['d', 'e'] });
  });
  test('is empty both ways for two folders that agree', () => {
    expect(screensOnOneSide(['a', 'b'], ['b', 'a'])).toEqual({ before: [], after: [] });
  });
});

const picture = (width: number, height: number, pixels: readonly (readonly [number, number, number, number])[]) => ({ width, height, data: Uint8Array.from(pixels.flat()) });
const WHITE = [255, 255, 255, 255] as const;
const BLACK = [0, 0, 0, 255] as const;

describe('shareDiffering', () => {
  test('is the share of pixels that differ at all', () => {
    expect(shareDiffering(picture(2, 2, [WHITE, WHITE, WHITE, WHITE]), picture(2, 2, [WHITE, BLACK, WHITE, WHITE]))).toBe(0.25);
  });
  test('is 0 for the same picture', () => {
    expect(shareDiffering(picture(2, 1, [WHITE, BLACK]), picture(2, 1, [WHITE, BLACK]))).toBe(0);
  });
  test('is 0 for pictures with no area, not NaN', () => {
    expect(shareDiffering({ width: 0, height: 0, data: new Uint8Array() }, { width: 0, height: 0, data: new Uint8Array() })).toBe(0);
  });
  test('counts the part of a taller picture the shorter lacks as differing', () => {
    // 1x1 against 1x2: the first pixel agrees, the second exists on one side only, so half of the larger area differs.
    expect(shareDiffering(picture(1, 1, [WHITE]), picture(1, 2, [WHITE, WHITE]))).toBe(0.5);
  });
});

describe('decodePng', () => {
  const chunk = (type: string, body: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); return Buffer.concat([len, Buffer.from(type), body, Buffer.alloc(4)]); };
  const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  /** A PNG around `scanlines` (each row's filter byte then its bytes), written by hand: 8-bit unless `depth` says otherwise. */
  const png = (width: number, height: number, color: number, scanlines: Buffer, { depth = 8, interlace = 0 } = {}) => {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = depth; header[9] = color; header[12] = interlace;
    return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0))]);
  };
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  /** The forward filter, written apart from the decoder's reverse of it: row `y` of `rows` (each a plain array of bytes) under filter `type`. */
  const filtered = (rows: readonly (readonly number[])[], type: number, bpp: number) => Buffer.concat(rows.map((row, y) => Buffer.from([type, ...row.map((x, i) => {
    const left = i >= bpp ? row[i - bpp]! : 0, up = y > 0 ? rows[y - 1]![i]! : 0, upLeft = y > 0 && i >= bpp ? rows[y - 1]![i - bpp]! : 0;
    const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][type]!;
    return (x - predicted) & 255;
  })])));

  /* Two rows of three RGBA pixels: the second row's bytes run above and below the first's, a flat stretch (left, up and up-left alike, where Paeth's ties go to left) and a spread one. */
  const ROWS = [
    [10, 20, 30, 255, 10, 20, 30, 255, 200, 5, 90, 128],
    [250, 1, 128, 0, 10, 20, 30, 255, 7, 240, 66, 255],
  ];
  const PIXELS = [...ROWS.flat()];
  for (const [type, name] of [[0, 'None'], [1, 'Sub'], [2, 'Up'], [3, 'Average'], [4, 'Paeth']] as const) {
    test(`reads two rows of three pixels written with the ${name} filter`, () => {
      const { width, height, data } = decodePng(png(3, 2, 6, filtered(ROWS, type, 4)));
      expect([width, height]).toEqual([3, 2]);
      expect([...data]).toEqual(PIXELS);
    });
  }
  /* Paeth's ties, which the PNG standard settles left, then up, then up-left: under the second row's second pixel, the red byte ties up with up-left (left 5, up 50, up-left 20) and the green ties left with up-left (left 50, up 5, up-left 20). */
  test('breaks Paeth ties as the standard orders them', () => {
    const rows = [[20, 20, 0, 255, 50, 5, 0, 255], [5, 50, 0, 255, 99, 98, 97, 255]];
    expect([...decodePng(png(2, 2, 6, filtered(rows, 4, 4))).data]).toEqual(rows.flat());
  });
  test('reads rows each under a different filter', () => {
    const mixed = Buffer.concat([filtered(ROWS.slice(0, 1), 1, 4), filtered(ROWS, 4, 4).subarray(1 + 12)]);
    expect([...decodePng(png(3, 2, 6, mixed)).data]).toEqual(PIXELS);
  });
  test('reads an RGB picture, whose pixels are opaque', () => {
    const rgb = [[1, 2, 3, 40, 50, 60], [7, 8, 9, 250, 251, 252]];
    const { data } = decodePng(png(2, 2, 2, filtered(rgb, 4, 3)));
    expect([...data]).toEqual([1, 2, 3, 255, 40, 50, 60, 255, 7, 8, 9, 255, 250, 251, 252, 255]);
  });

  const one = Buffer.from([0, 1, 2, 3, 255]);
  test('refuses a bit depth other than 8', () => { expect(() => decodePng(png(1, 1, 6, one, { depth: 16 }))).toThrow(/bit depth 16/); });
  test('refuses a color type that is neither RGB nor RGBA', () => { expect(() => decodePng(png(1, 1, 0, one))).toThrow(/color type 0/); });
  test('refuses an interlaced picture', () => { expect(() => decodePng(png(1, 1, 6, one, { interlace: 1 }))).toThrow(/interlace 1/); });
  test('refuses a filter that does not exist', () => { expect(() => decodePng(png(1, 1, 6, Buffer.from([5, 1, 2, 3, 255])))).toThrow(/filter 5/); });
});
