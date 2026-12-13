/** Stub for the acceptance pack: the smooth bar's measure. The build replaces this file. */

/** The gel and flat bars in screen pixels: their size, and the room their lettering has. */
export const SMOOTH: { readonly width: 144; readonly height: 19; readonly room: 140 } = { width: 0, height: 0, room: 0 } as unknown as { readonly width: 144; readonly height: 19; readonly room: 140 };
/** Each character the bar measures, as its advance in thousandths of an em. */
export const ADVANCES: Readonly<Record<string, number>> = {};
/** The width of the words as the gel and flat bars letter them, in whole screen pixels rounded up, or null when a character has no advance. */
export function smoothWidth(_words: string): number | null { throw new Error('smoothWidth: not built'); }
/** Problems with the words on the gel and flat bars, each a sentence; none when they fit. */
export function smoothProblems(_words: string, _what?: string): string[] { throw new Error('smoothProblems: not built'); }
