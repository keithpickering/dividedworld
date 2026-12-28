/**
 * The sources a piece of art is drawn from: its full size and its smaller copies (docs/plans/2026-12-19-art-copies-design.md,
 * 2.5 and 2.6). The browser picks the smallest that covers the width the art is drawn at, at its own screen's pixels. The
 * width is the element's own in CSS px: the board's scale is never read, since it is capped at 1 and so never draws a card wider.
 */
import type { ArtCopy } from './types.ts';

/** The width of a raster art's original (specs/card-art.md). */
export const ART_WIDTH = 1080;

/** The art's copies, narrowest first, then the art itself. */
const narrowestFirst = (src: string, copies: readonly ArtCopy[]): readonly ArtCopy[] => [...[...copies].sort((a, b) => a.width - b.width), { src, width: ART_WIDTH }];

/** An `<img>`'s sources for an art drawn `width` CSS px wide: its `src`, and `srcSet` and `sizes` where it has copies. */
export function artSources(src: string, copies: readonly ArtCopy[] | undefined, width: number): { readonly src: string; readonly srcSet?: string; readonly sizes?: string } {
  if (!copies?.length) return { src };
  return { src, srcSet: narrowestFirst(src, copies).map((c) => `${c.src} ${c.width}w`).join(', '), sizes: `${width}px` };
}

/** A CSS image for an art drawn `width` CSS px wide: `url(...)`, or an `image-set()` of its copies and itself, each at its density there. */
export function artImageSet(src: string, copies: readonly ArtCopy[] | undefined, width: number): string {
  if (!copies?.length) return `url("${src}")`;
  return `image-set(${narrowestFirst(src, copies).map((c) => `url("${c.src}") ${Number((c.width / width).toFixed(2))}x`).join(', ')})`;
}
