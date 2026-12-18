/**
 * Where a landing is drawn: the card's box and the flood's center and radius, in the post's row (docs/plans/2026-12-17-landing-row-plan.md, Task 1; the design is
 * docs/plans/2026-12-17-landing-row-design.md). The numbers are these. The card is centered on the content area, 45% of the way down it, so a post whose row is
 * its content area lands as it always did. The flood is a circle from the card's center that reaches past every corner of the row, not of the area, because the
 * flood fills the whole row, postbit and all, and a corner the circle misses would show the row's own color through it. The radius is the farthest corner's
 * distance rounded up, plus 2 px, so no corner is left showing at the last frame of the flood.
 *
 * This module is pure arithmetic over a laid-out frame. It reads nothing but its argument, so the host that measures the row and the tests that check it read
 * one set of numbers.
 */

export interface Box { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
export interface LandingFrame {
  /** The content area's border box in the viewport (`getBoundingClientRect`). */
  readonly area: Box;
  /** The row's border box in the viewport (`getBoundingClientRect`). */
  readonly row: Box;
  /** The row's left and top border widths (`clientLeft`, `clientTop`). */
  readonly rowBorder: { readonly left: number; readonly top: number };
  /** The row's padding box, which the landing's layers fill (`clientWidth`, `clientHeight`). */
  readonly rowInner: { readonly width: number; readonly height: number };
}
export interface LandingPlace {
  /** The card's box, in the row's padding box (its origin is the padding box's top left corner). Its height is 1.5 times its width. */
  readonly card: { readonly left: number; readonly top: number; readonly width: number };
  /** The flood's center, in the same coordinates: the card's center. */
  readonly origin: { readonly x: number; readonly y: number };
  /** The flood's radius when it is shut, in px: an integer that reaches past every corner of the row's padding box. */
  readonly radius: number;
}

/** The card's width in px, at most: a card is never wider than this, however wide the content area is. */
export const CARD_W = 168;
/** The card's width as a share of the content area's width, when the area is too narrow for `CARD_W`. */
export const CARD_SHARE = 0.42;
/** How far down the content area the card's center sits, as a share of the area's height (0 is the top edge, 1 the bottom). */
export const CENTER_Y = 0.45;

export function landingPlace(frame: LandingFrame): LandingPlace {
  const { area, row, rowBorder, rowInner } = frame;
  // The area's top left corner, in the row's padding box.
  const ox = area.left - row.left - rowBorder.left;
  const oy = area.top - row.top - rowBorder.top;

  const cardWidth = Math.min(CARD_W, CARD_SHARE * area.width);
  const x = ox + area.width / 2;
  const y = oy + CENTER_Y * area.height;

  return {
    card: { left: x - cardWidth / 2, top: y - 0.75 * cardWidth, width: cardWidth },
    origin: { x, y },
    radius: reachOf({ x, y }, rowInner),
  };
}

/**
 * The flood's radius from `origin` to the farthest corner of a padding box `inner` wide and high, both in the row's padding box: the distance rounded up, plus
 * 2 px. `landingPlace` takes it as the run starts, and the host again from the same center whenever the row is resized under the flood (issue #1940: a row
 * that grew while the landing played was left with its lower corners bare).
 */
export function reachOf(origin: { readonly x: number; readonly y: number }, inner: { readonly width: number; readonly height: number }): number {
  // The flood must reach the row's farthest corner, so it takes the greatest distance to the four corners of the padding box.
  const corners = [
    [0, 0],
    [inner.width, 0],
    [0, inner.height],
    [inner.width, inner.height],
  ] as const;
  let farthest = 0;
  for (const [cx, cy] of corners) farthest = Math.max(farthest, Math.hypot(cx - origin.x, cy - origin.y));
  return Math.ceil(farthest) + 2;
}
