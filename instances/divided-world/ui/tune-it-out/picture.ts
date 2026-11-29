/** Tune It Out's channel picture (docs/plans/2026-11-29-tune-it-out-channel-roll-design.md, section 4). Pure: no DOM. */

/**
 * The part of a `sw` by `sh` source that `object-fit: cover` shows in a `dw` by `dh` box, centered: what the copy of a rolling clip takes from the video, so its
 * second frame matches the first. A side of 0 or less (a video with no metadata yet, a box not laid out) gives the whole source.
 */
export function coverCrop(sw: number, sh: number, dw: number, dh: number): { x: number; y: number; w: number; h: number } {
  if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return { x: 0, y: 0, w: sw, h: sh };
  const scale = Math.max(dw / sw, dh / sh);
  const w = dw / scale;
  const h = dh / scale;
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h };
}
