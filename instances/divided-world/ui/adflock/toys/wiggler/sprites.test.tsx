/**
 * The Wiggler's sprite file (sprites.ts): the sheet the toy draws is an RGBA PNG whose sprites stand on transparent corners, so the stage's sky and floor show behind him and not a white box. Decoded here with node's zlib.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, test, vi } from 'vitest';
import { ALL_BOXES, CUT_BOXES, SHEET_URL } from './sprites.ts';

interface Png { readonly width: number; readonly height: number; readonly colorType: number; readonly bitDepth: number; readonly rgba: Uint8Array }

const SIGNATURE = '89504e470d0a1a0a';

/** Decodes an 8-bit RGBA PNG; for any other file it says what it found and has no pixels. */
function decode(file: Buffer): Png {
  const found = file.subarray(0, 8).toString('hex');
  if (found !== SIGNATURE) return { width: 0, height: 0, colorType: -1, bitDepth: 0, rgba: new Uint8Array(0) };
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), bitDepth = file[24]!, colorType = file[25]!;
  const idat: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const len = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') idat.push(file.subarray(at + 8, at + 8 + len));
    at += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= 4 ? rgba[y * stride + i - 4]! : 0, b = y > 0 ? rgba[(y - 1) * stride + i]! : 0, c = i >= 4 && y > 0 ? rgba[(y - 1) * stride + i - 4]! : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rgba[y * stride + i] = (x + [0, a, b, (a + b) >> 1, paeth][filter]!) & 255;
    }
  }
  return { width, height, colorType, bitDepth, rgba };
}

/** The file the toy imports: its URL is the path from the repository root. */
const sheet = (): Buffer => readFileSync(resolve(process.cwd(), SHEET_URL.replace(/[?#].*$/, '').replace(/^\//, '')));
const px = (png: Png, x: number, y: number): [number, number, number, number] => { const i = (y * png.width + x) * 4; return [png.rgba[i]!, png.rgba[i + 1]!, png.rgba[i + 2]!, png.rgba[i + 3]!]; };

describe('the sprite file the toy imports', () => {
  /* The art in a box is exactly the sprite meant: the boxes are where the sheet holds each sprite, in the sheet's px (x, y, width, height). */
  test('each sprite is cut from the sheet at its place', async () => {
    /* The file is imported afresh here, so its tables are built inside the test and a change to one is seen by it. */
    vi.resetModules();
    const { ALL_BOXES, ANNOYED_HEAD, CALM_HEADS, CUT_BOXES, FEET_BOXES, FLOWER, LIT_HEAD, MAD_HEAD, SEGMENT_BOX, feetBox } = await import('./sprites.ts');
    expect(CALM_HEADS).toEqual([[28, 190, 22, 24], [52, 190, 23, 24]]);
    expect(ANNOYED_HEAD).toEqual([29, 220, 22, 24]);
    expect(MAD_HEAD).toEqual([56, 221, 22, 24]);
    expect(LIT_HEAD).toEqual([84, 221, 23, 24]);
    expect(SEGMENT_BOX).toEqual({ yellow: [78, 202, 12, 12], pink: [93, 202, 12, 12], red: [108, 202, 12, 12] });
    expect(FLOWER).toEqual([28, 190, 22, 10]);
    expect(FEET_BOXES).toEqual([[107, 45, 40, 12], [107, 63, 40, 12], [107, 79, 40, 12], [107, 95, 40, 12], [107, 111, 40, 12], [107, 128, 40, 12], [107, 146, 40, 9]]);
    expect(feetBox(0)).toEqual([107, 45, 40, 12]);
    expect(feetBox(6)).toEqual([107, 146, 40, 9]);
    expect(CUT_BOXES).toEqual([...FEET_BOXES, FLOWER]);
    expect(ALL_BOXES).toEqual([...CALM_HEADS, ANNOYED_HEAD, MAD_HEAD, LIT_HEAD, SEGMENT_BOX.yellow, SEGMENT_BOX.pink, SEGMENT_BOX.red, ...FEET_BOXES, FLOWER]);
  });

  test('is an 8-bit RGBA PNG the size of the owner\'s sheet', () => {
    const file = sheet();
    expect(file.subarray(0, 8).toString('hex')).toBe(SIGNATURE);
    const png = decode(file);
    expect(png.colorType).toBe(6);
    expect(png.bitDepth).toBe(8);
    expect([png.width, png.height]).toEqual([188, 390]);
  });

  test('every sprite box has transparent corners (the feet and the flower: the top two, their art fills the bottom row) and some opaque color that is not white', () => {
    const png = decode(sheet());
    expect(png.colorType).toBe(6);
    for (const [x, y, w, h] of ALL_BOXES) {
      const feet = CUT_BOXES.some((f) => f[0] === x && f[1] === y);
      const corners = feet ? [[x, y], [x + w - 1, y]] : [[x, y], [x + w - 1, y], [x, y + h - 1], [x + w - 1, y + h - 1]];
      for (const [cx, cy] of corners as [number, number][]) expect(px(png, cx, cy)[3], `corner ${cx},${cy} of box ${x},${y}`).toBe(0);
      let colored = 0;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const [r, g, b, a] = px(png, i, j); if (a === 255 && !(r === 255 && g === 255 && b === 255)) colored++; }
      expect(colored, `box ${x},${y}`).toBeGreaterThan(0);
    }
  });
});
