/**
 * The dots that stand at the end of a tail still being written (docs/plans/2026-12-24-old-voice-pieces-design.md, section 2, look B of
 * docs/research/2026-12-24-old-voice-pieces/waiting-sign.html): the cursor types up to five, takes them back, and goes on. Pure, so
 * Effect.tsx's timer only has to say how long they have stood.
 */
/** How long each count stands, in milliseconds. */
export const DOT_MS = 450;
export const MOST_DOTS = 5;
/** Under reduced motion this many stand and do not change. */
export const STILL_DOTS = 3;

/** How many dots stand `ms` (at least 0) after they came to stand: none, one up to five, four down to one, and from the start again. */
export function dotsAt(ms: number): number {
  const step = Math.floor(ms / DOT_MS) % (MOST_DOTS * 2);
  return step <= MOST_DOTS ? step : MOST_DOTS * 2 - step;
}
