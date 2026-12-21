/**
 * The Wiggler toy's sprite sheet and the boxes of it the toy draws (design section 5.1), in the sheet's px: x, y, width, height. The sheet is `wiggler-sprites.png`, made by `make-sprites.py` from the
 * owner's front-door sheet with its white background made transparent, so the stage's sky and floor show behind him. It is the same size with every sprite at the same place; the front door keeps its own GIF.
 * The sprites face LEFT.
 */
import sheet from './wiggler-sprites.png?url';

/** A box of the sheet: x, y, width, height, in the sheet's px. */
export type Box = readonly [number, number, number, number];
export type SpriteColor = 'yellow' | 'pink' | 'red';

export const SHEET_URL: string = sheet;
export const CALM_HEADS: readonly Box[] = [[28, 190, 22, 24], [52, 190, 23, 24]];
export const ANNOYED_HEAD: Box = [29, 220, 22, 24];
export const MAD_HEAD: Box = [56, 221, 22, 24];
export const LIT_HEAD: Box = [84, 221, 23, 24];
export const SEGMENT_BOX: Readonly<Record<SpriteColor, Box>> = { yellow: [78, 202, 12, 12], pink: [93, 202, 12, 12], red: [108, 202, 12, 12] };
export const FEET_Y = [45, 63, 79, 95, 111, 128, 146] as const;
export const FEET_X = 107;
export const FEET_W = 40;
/** The feet's box height, sheet rows: every frame is twelve. Frame 6 is frame 0's art (the hop): its art ends at row 156 and row 157 is blank, so its twelve rows stop short of the solid bar that starts at row 158. */
export const FEET_H = 12;
/** The feet's box at frame `f`. */
export const feetBox = (f: number): Box => [FEET_X, FEET_Y[f]!, FEET_W, FEET_H];
/** One leg of the feet: the columns it fills in the feet's box (`x`, `w`, sheet px from the box's left) and the row its art starts at (`top`, sheet rows from the box's top). */
export interface Leg { readonly x: number; readonly w: number; readonly top: number }
const hop: readonly Leg[] = [{ x: 8, w: 4, top: 0 }, { x: 16, w: 4, top: 0 }, { x: 24, w: 4, top: 0 }, { x: 34, w: 4, top: 0 }];
/**
 * The legs of each walk frame, which the body stands on (Toy.tsx): the runs of columns whose art starts in the box's first two rows, read from the sheet (sprites.test.tsx holds this table to it). Frames 0 and 6 are the hop, every leg
 * up a row; in frames 1 to 5 the legs start at row 1 and the one lifted foot at row 0. The short bump at the box's left (columns 2 to 5, from row 5) is a toe, not a leg, and is not listed.
 */
export const LEGS: readonly (readonly Leg[])[] = [
  hop,
  [{ x: 8, w: 4, top: 1 }, { x: 17, w: 4, top: 0 }, { x: 26, w: 4, top: 1 }, { x: 34, w: 4, top: 1 }],
  [{ x: 8, w: 4, top: 1 }, { x: 16, w: 4, top: 1 }, { x: 25, w: 4, top: 0 }, { x: 34, w: 4, top: 1 }],
  [{ x: 8, w: 4, top: 1 }, { x: 16, w: 4, top: 1 }, { x: 24, w: 4, top: 1 }, { x: 34, w: 4, top: 0 }],
  [{ x: 8, w: 4, top: 1 }, { x: 16, w: 4, top: 1 }, { x: 25, w: 4, top: 0 }, { x: 34, w: 4, top: 1 }],
  [{ x: 8, w: 4, top: 1 }, { x: 17, w: 4, top: 0 }, { x: 26, w: 4, top: 1 }, { x: 34, w: 4, top: 1 }],
  hop,
];
/**
 * How far above its box's bottom edge each column of a body part's art ends, in sheet rows (0: the art reaches the bottom row; -1: the column is empty), for each head and segment box, keyed `x,y` of the box (a head's frames and a segment's
 * colors differ in color, not in shape, but each is listed). A segment is a circle and a head a round face with a snout, so the art's bottom is not its box's: Toy.tsx reads this to stand a part where the leg under it reaches the art itself.
 * sprites.test.tsx holds it to the sheet.
 */
export const SILHOUETTE: Readonly<Record<string, readonly number[]>> = {
  '28,190': [7, 6, 5, 5, 5, 5, 5, 5, 3, 2, 1, 1, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5],
  '52,190': [7, 6, 5, 5, 5, 5, 5, 5, 3, 2, 1, 1, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5, 14],
  '29,220': [7, 6, 5, 5, 5, 5, 5, 5, 3, 2, 1, 1, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5],
  '56,221': [7, 6, 5, 5, 5, 5, 5, 5, 3, 2, 1, 1, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5],
  '84,221': [7, 6, 5, 5, 5, 5, 5, 5, 3, 2, 1, 1, 0, 0, 0, 0, 0, 1, 1, 2, 3, 5, 14],
  '78,202': [3, 2, 1, 0, 0, 0, 0, 0, 0, 1, 2, 3],
  '93,202': [3, 2, 1, 0, 0, 0, 0, 0, 0, 1, 2, 3],
  '108,202': [3, 2, 1, 0, 0, 0, 0, 0, 0, 1, 2, 3],
};
/** The flower the Wiggler leaves: the calm head's top ten rows. */
export const FLOWER: Box = [28, 190, 22, 10];
/** The feet's seven boxes. */
export const FEET_BOXES: readonly Box[] = FEET_Y.map((_, f) => feetBox(f));
/** The boxes whose art runs to their bottom edge (the feet, and the flower cut from the head's top rows), so only their top corners are clear. */
export const CUT_BOXES: readonly Box[] = [...FEET_BOXES, FLOWER];
/** Every box the toy draws. */
export const ALL_BOXES: readonly Box[] = [...CALM_HEADS, ANNOYED_HEAD, MAD_HEAD, LIT_HEAD, ...Object.values(SEGMENT_BOX), ...FEET_BOXES, FLOWER];
