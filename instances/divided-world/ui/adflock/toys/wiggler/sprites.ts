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
/** The feet's box at frame `f`: the last frame is nine rows, the rest twelve. */
export const feetBox = (f: number): Box => [FEET_X, FEET_Y[f]!, FEET_W, f === FEET_Y.length - 1 ? 9 : 12];
/** The flower the Wiggler leaves: the calm head's top ten rows. */
export const FLOWER: Box = [28, 190, 22, 10];
/** The feet's seven boxes. */
export const FEET_BOXES: readonly Box[] = FEET_Y.map((_, f) => feetBox(f));
/** The boxes whose art runs to their bottom edge (the feet, and the flower cut from the head's top rows), so only their top corners are clear. */
export const CUT_BOXES: readonly Box[] = [...FEET_BOXES, FLOWER];
/** Every box the toy draws. */
export const ALL_BOXES: readonly Box[] = [...CALM_HEADS, ANNOYED_HEAD, MAD_HEAD, LIT_HEAD, ...Object.values(SEGMENT_BOX), ...FEET_BOXES, FLOWER];
