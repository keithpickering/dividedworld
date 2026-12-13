/**
 * The bar's face: the pixel lettering a group's rank bar is drawn in, and the measure of words against the bar.
 *
 * The face was drawn for the bar in `docs/plans/2026-12-13-group-bars-design.md` and is the engine's own; it
 * is not taken from another font. Each glyph is 7 rows of '#' (ink) and '.' (none). The bar draws capitals,
 * so words are measured uppercased. This module imports nothing but types.
 */

/** The bar in art pixels: its size, and the room its lettering has (88, less the edge, the bevel and the outline each side). */
export const BAR = Object.freeze({ width: 88, height: 15, room: 82 } as const);

/** Each character the face has, as 7 rows of '#' (ink) and '.' (none), every row of a glyph the same length. */
export const GLYPHS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  "0": Object.freeze(['.##.', '#..#', '#.##', '##.#', '#..#', '#..#', '.##.']),
  "1": Object.freeze(['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###']),
  "2": Object.freeze(['.##.', '#..#', '...#', '..#.', '.#..', '#...', '####']),
  "3": Object.freeze(['###.', '...#', '...#', '.##.', '...#', '...#', '###.']),
  "4": Object.freeze(['#..#', '#..#', '#..#', '####', '...#', '...#', '...#']),
  "5": Object.freeze(['####', '#...', '#...', '###.', '...#', '...#', '###.']),
  "6": Object.freeze(['.##.', '#...', '#...', '###.', '#..#', '#..#', '.##.']),
  "7": Object.freeze(['####', '...#', '...#', '..#.', '.#..', '.#..', '.#..']),
  "8": Object.freeze(['.##.', '#..#', '#..#', '.##.', '#..#', '#..#', '.##.']),
  "9": Object.freeze(['.##.', '#..#', '#..#', '.###', '...#', '...#', '.##.']),
  "A": Object.freeze(['.##.', '#..#', '#..#', '####', '#..#', '#..#', '#..#']),
  "B": Object.freeze(['###.', '#..#', '#..#', '###.', '#..#', '#..#', '###.']),
  "C": Object.freeze(['.###', '#...', '#...', '#...', '#...', '#...', '.###']),
  "D": Object.freeze(['###.', '#..#', '#..#', '#..#', '#..#', '#..#', '###.']),
  "E": Object.freeze(['####', '#...', '#...', '###.', '#...', '#...', '####']),
  "F": Object.freeze(['####', '#...', '#...', '###.', '#...', '#...', '#...']),
  "G": Object.freeze(['.###', '#...', '#...', '#.##', '#..#', '#..#', '.###']),
  "H": Object.freeze(['#..#', '#..#', '#..#', '####', '#..#', '#..#', '#..#']),
  "I": Object.freeze(['#', '#', '#', '#', '#', '#', '#']),
  "J": Object.freeze(['...#', '...#', '...#', '...#', '#..#', '#..#', '.##.']),
  "K": Object.freeze(['#..#', '#..#', '#.#.', '##..', '#.#.', '#..#', '#..#']),
  "L": Object.freeze(['#...', '#...', '#...', '#...', '#...', '#...', '####']),
  "M": Object.freeze(['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#']),
  "N": Object.freeze(['#..#', '##.#', '##.#', '#.##', '#.##', '#..#', '#..#']),
  "O": Object.freeze(['.##.', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.']),
  "P": Object.freeze(['###.', '#..#', '#..#', '###.', '#...', '#...', '#...']),
  "Q": Object.freeze(['.##.', '#..#', '#..#', '#..#', '#..#', '#.#.', '.#.#']),
  "R": Object.freeze(['###.', '#..#', '#..#', '###.', '#.#.', '#..#', '#..#']),
  "S": Object.freeze(['.###', '#...', '#...', '.##.', '...#', '...#', '###.']),
  "T": Object.freeze(['###', '.#.', '.#.', '.#.', '.#.', '.#.', '.#.']),
  "U": Object.freeze(['#..#', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.']),
  "V": Object.freeze(['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..']),
  "W": Object.freeze(['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.']),
  "X": Object.freeze(['#..#', '#..#', '#..#', '.##.', '#..#', '#..#', '#..#']),
  "Y": Object.freeze(['#.#', '#.#', '#.#', '.#.', '.#.', '.#.', '.#.']),
  "Z": Object.freeze(['####', '...#', '..#.', '.#..', '.#..', '#...', '####']),
  "'": Object.freeze(['#', '#', '.', '.', '.', '.', '.']),
  ".": Object.freeze(['.', '.', '.', '.', '.', '.', '#']),
  "-": Object.freeze(['...', '...', '...', '###', '...', '...', '...']),
  "!": Object.freeze(['#', '#', '#', '#', '#', '.', '#']),
  "?": Object.freeze(['###.', '...#', '...#', '.##.', '.#..', '....', '.#..']),
  " ": Object.freeze(['..', '..', '..', '..', '..', '..', '..']),
});

/** The width of the words as the bar letters them, in art pixels, or null when a character has no glyph. */
export function barWidth(words: string): number | null {
  let total = 0;
  let first = true;
  for (const ch of words.toUpperCase()) {
    const rows = Object.hasOwn(GLYPHS, ch) ? GLYPHS[ch]! : undefined;
    if (rows === undefined) return null;
    total += rows[0]!.length + (first ? 0 : 1);
    first = false;
  }
  return total;
}

/** What the face has, as a sentence fragment for an instance author. */
const FACE_HAS = "A to Z, 0 to 9, the space, the straight apostrophe ' and . - ! ?";

/**
 * Problems with a bar's words, each a sentence; none when they fit. `what` names the words in the sentence
 * ("its badge", "its name (it has no badge)"); alone they are "the words".
 */
export function barProblems(words: string, what = 'the words'): string[] {
  const lacking: string[] = [];
  for (const ch of words) {
    if (![...ch.toUpperCase()].every((u) => Object.hasOwn(GLYPHS, u)) && !lacking.includes(ch)) lacking.push(ch);
  }
  if (lacking.length > 0) return [`${what} uses ${lacking.map((c) => JSON.stringify(c)).join(', ')}, which the bar's face lacks; the face has ${FACE_HAS}`];
  const width = barWidth(words)!;
  if (width > BAR.room) return [`${what} is ${width} art pixels wide; the bar has room for ${BAR.room}`];
  return [];
}
