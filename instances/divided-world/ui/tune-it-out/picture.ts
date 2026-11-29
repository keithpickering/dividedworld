/**
 * Tune It Out's channel picture (docs/plans/2026-11-29-tune-it-out-channel-roll-design.md, section 4): the crop a rolling clip's copy takes from the video, so the strip's
 * second frame shows what `object-fit: cover` shows in the first. Pure: no DOM.
 */

/**
 * The part of a `sw` by `sh` source that `object-fit: cover` shows in a `dw` by `dh` box, centered, in the source's own pixels and not rounded (drawImage takes a fractional
 * source rectangle). A side that is not a positive finite number (a video with no metadata yet, a box not laid out) gives an empty crop, which the caller does not draw.
 */
export function coverCrop(sw: number, sh: number, dw: number, dh: number): { x: number; y: number; w: number; h: number } {
  const sized = (n: number): boolean => Number.isFinite(n) && n > 0;
  if (!sized(sw) || !sized(sh) || !sized(dw) || !sized(dh)) return { x: 0, y: 0, w: 0, h: 0 };
  const scale = Math.max(dw / sw, dh / sh);
  const w = dw / scale;
  const h = dh / scale;
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}
