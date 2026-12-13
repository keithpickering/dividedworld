/**
 * The smooth bar's measure: how wide words come out on the gel and flat bars, which letter them in a system font
 * (docs/plans/2026-12-13-bar-styles-design.md, section 5). Unlike the pixel bar's face there is no glyph to count, so
 * the width is worked out from each character's advance, and the advances are the widest face in the bar's stack
 * (DejaVu Sans Bold), rounded up, so words that fit here fit in any face the stack falls to. This module imports nothing
 * but types.
 */

/** The gel and flat bars in screen pixels: their size, and the room their lettering has (144, less the edge and the outline each side). */
export const SMOOTH = Object.freeze({ width: 144, height: 19, room: 140 } as const);

/** The bar's letter-spacing, 0.09em, in thousandths of an em; it follows every character, the last too. */
const SPACING = 90;

/** Each character the bar measures, as its advance in thousandths of an em: DejaVu Sans Bold's, the widest face in the bar's stack, rounded up. */
export const ADVANCES: Readonly<Record<string, number>> = Object.freeze({
  "0": 696, "1": 696, "2": 696, "3": 696, "4": 696, "5": 696, "6": 696, "7": 696, "8": 696, "9": 696,
  "A": 774, "B": 763, "C": 734, "D": 831, "E": 684, "F": 684, "G": 821, "H": 837, "I": 373, "J": 373,
  "K": 775, "L": 638, "M": 996, "N": 837, "O": 851, "P": 733, "Q": 851, "R": 771, "S": 721, "T": 683,
  "U": 813, "V": 774, "W": 1104, "X": 771, "Y": 725, "Z": 726,
  " ": 349, "'": 307, ".": 380, "-": 416, "!": 457, "?": 581,
});

/** The width of the words as the gel and flat bars letter them, in whole screen pixels rounded up, or null when a character has no advance. */
export function smoothWidth(words: string): number | null {
  let thousandths = 0;
  for (const ch of words.toUpperCase()) {
    if (!Object.hasOwn(ADVANCES, ch)) return null;
    thousandths += ADVANCES[ch]! + SPACING;
  }
  // The bar's type is 10px, so a thousandth of an em is a hundredth of a pixel.
  return Math.ceil(thousandths / 100);
}

/** Problems with the words on the gel and flat bars, each a sentence; none when they fit. `what` names the words in the sentence; alone they are "the text". */
export function smoothProblems(words: string, what = 'the text'): string[] {
  const width = smoothWidth(words);
  // A character the bars lack is the pixel face's problem to report (`barProblems`).
  if (width === null || width <= SMOOTH.room) return [];
  return [`${what} is ${width} pixels wide on the gel and flat bars; they have room for ${SMOOTH.room}`];
}
