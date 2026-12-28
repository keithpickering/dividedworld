/**
 * The Wiggler's sprite file (sprites.ts): the sheet the toy draws is an RGBA PNG whose sprites stand on transparent corners, so the stage's sky and floor show behind him and not a white box. Decoded here with node's zlib.
 */
import { describe, expect, test, vi } from 'vitest';
import { ALL_BOXES, CUT_BOXES, FEET_BOXES } from './sprites.ts';
import { SIGNATURE, decode, px, sheet } from './sheet.fixtures.ts';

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
    expect(FEET_BOXES).toEqual([[107, 45, 40, 12], [107, 63, 40, 12], [107, 79, 40, 12], [107, 95, 40, 12], [107, 111, 40, 12], [107, 128, 40, 12], [107, 146, 40, 12]]);
    expect(feetBox(0)).toEqual([107, 45, 40, 12]);
    expect(feetBox(6)).toEqual([107, 146, 40, 12]);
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

  /* The feet's legs are what the body stands on (Toy.tsx), so the table of them is the sheet's: a leg is a run of columns whose art starts in the box's first two rows, with that row as its top. */
  test('LEGS lists the legs of each walk frame as the sheet draws them', async () => {
    /* Imported afresh, so the table is built inside the test and a change to a row is seen by it. */
    vi.resetModules();
    const { FEET_BOXES, LEGS } = await import('./sprites.ts');
    const png = decode(sheet());
    const read = (f: number): { x: number; w: number; top: number }[] => {
      const [bx, by, bw, bh] = FEET_BOXES[f]!;
      const tops = Array.from({ length: bw }, (_, c) => { for (let r = 0; r < bh; r++) if (px(png, bx + c, by + r)[3] === 255) return r; return bh; });
      const legs: { x: number; w: number; top: number }[] = [];
      for (let c = 0; c < bw; c++) {
        if (tops[c]! > 1) continue;
        const last = legs.at(-1);
        if (last && last.x + last.w === c && last.top === tops[c]) last.w++; else legs.push({ x: c, w: 1, top: tops[c]! });
      }
      return legs;
    };
    expect(LEGS.length).toBe(7);
    for (let f = 0; f < 7; f++) expect(LEGS[f], `frame ${f}`).toEqual(read(f));
    /* Frames 0 and 6 are the same art, the hop: every leg's top is the box's first row. */
    expect(LEGS[0]!.every((l) => l.top === 0)).toBe(true);
    expect(LEGS[0]!.length).toBe(4);
  });

  test('frame 6\'s box holds all its art and stops short of the solid bar under it: its last row is blank, the next row is the bar', () => {
    const png = decode(sheet());
    const [bx, by, bw, bh] = FEET_BOXES[6]!;
    for (let c = 0; c < bw; c++) { expect(px(png, bx + c, by + bh - 1)[3], `last row, column ${c}`).toBe(0); expect(px(png, bx + c, by + bh)[3], `bar, column ${c}`).toBe(255); }
    /* Frame 6 is frame 0's art, so the two boxes hold the same pixels. */
    for (let r = 0; r < 12; r++) for (let c = 0; c < bw; c++) expect(px(png, bx + c, by + r)[3] === 255, `${c},${r}`).toBe(px(png, FEET_BOXES[0]![0] + c, FEET_BOXES[0]![1] + r)[3] === 255);
  });

  test('SILHOUETTE lists, for each head and segment box, how far each column\'s art ends above the box\'s bottom', async () => {
    /* Imported afresh, so the table is built inside the test and a change to a row is seen by it. */
    vi.resetModules();
    const { ANNOYED_HEAD, CALM_HEADS, LIT_HEAD, MAD_HEAD, SEGMENT_BOX, SILHOUETTE } = await import('./sprites.ts');
    const png = decode(sheet());
    const boxes = [...CALM_HEADS, ANNOYED_HEAD, MAD_HEAD, LIT_HEAD, ...Object.values(SEGMENT_BOX)];
    expect(Object.keys(SILHOUETTE).sort()).toEqual(boxes.map(([x, y]) => `${x},${y}`).sort());
    for (const [x, y, w, h] of boxes) {
      const read = Array.from({ length: w }, (_, c) => { for (let k = 0; k < h; k++) if (px(png, x + c, y + h - 1 - k)[3] === 255) return k; return -1; });
      expect(SILHOUETTE[`${x},${y}`], `box ${x},${y}`).toEqual(read);
    }
  });
});
