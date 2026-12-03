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
  test('counts the part of a taller picture the shorter lacks as differing', () => {
    // 1x1 against 1x2: the first pixel agrees, the second exists on one side only, so half of the larger area differs.
    expect(shareDiffering(picture(1, 1, [WHITE]), picture(1, 2, [WHITE, WHITE]))).toBe(0.5);
  });
});

describe('decodePng', () => {
  /** A PNG with the filters a browser's encoder uses on a flat picture: 8-bit RGBA, no interlace, filter type 0 on a row and Sub on the next. */
  test('reads rows written with no filter and with Sub', () => {
    const rows = Buffer.concat([
      Buffer.from([0, 10, 20, 30, 255, 40, 50, 60, 255]),
      Buffer.from([1, 1, 2, 3, 0, 1, 2, 3, 0]),
    ]);
    const header = Buffer.alloc(13);
    header.writeUInt32BE(2, 0); header.writeUInt32BE(2, 4); header[8] = 8; header[9] = 6;
    const chunk = (type: string, body: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(body.length); return Buffer.concat([len, Buffer.from(type), body, Buffer.alloc(4)]); };
    const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
    const { width, height, data } = decodePng(png);
    expect([width, height]).toEqual([2, 2]);
    expect([...data]).toEqual([10, 20, 30, 255, 40, 50, 60, 255, 1, 2, 3, 0, 2, 4, 6, 0]);
  });
});
