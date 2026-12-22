/**
 * The sources a piece of art is drawn from: its full size and its smaller copies (docs/plans/2026-12-19-art-copies-plan.md,
 * Task 3). A stub: it builds nothing yet.
 */

/** One smaller copy of a piece of art (`ArtCopy` in types.ts, once it is there). */
interface Copy { readonly src: string; readonly width: number }

/** The width of a full-size raster art, in px. */
export const ART_WIDTH = 1080;

/** An `<img>`'s `src`, and its `srcSet` and `sizes` where the art has copies, for art drawn `width` px wide. */
export function artSources(_src: string, _copies: readonly Copy[] | undefined, _width: number): { readonly src: string; readonly srcSet?: string; readonly sizes?: string } {
  throw new Error('artSources: not built yet');
}

/** A CSS image for art drawn `width` px wide: `url(...)`, or an `image-set(...)` of the art and its copies. */
export function artImageSet(_src: string, _copies: readonly Copy[] | undefined, _width: number): string {
  throw new Error('artImageSet: not built yet');
}
