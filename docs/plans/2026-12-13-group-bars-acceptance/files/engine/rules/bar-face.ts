/** Stub for the acceptance pack: the bar's face. The build replaces this file. */

/** The bar in art pixels: its size, and the room its lettering has (88, less the edge, the bevel and the outline each side). */
export const BAR: { readonly width: number; readonly height: number; readonly room: number } = { width: 0, height: 0, room: 0 };
/** Each character the face has, as 7 rows of '#' (ink) and '.' (none), every row of a glyph the same length. */
export const GLYPHS: Readonly<Record<string, readonly string[]>> = {};
/** The width of the words as the bar letters them, in art pixels, or null when a character has no glyph. */
export function barWidth(_words: string): number | null { throw new Error('barWidth: not built'); }
/** Problems with a bar's words, each a sentence; none when they fit. */
export function barProblems(_words: string): string[] { throw new Error('barProblems: not built'); }
