// Stub, laid with the plan's acceptance pack (docs/plans/2026-12-17-landing-row-plan.md, Task 1): where a landing is drawn. The build replaces it.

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
export const CARD_W = 168;
export const CARD_SHARE = 0.42;
export const CENTER_Y = 0.45;
export function landingPlace(_frame: LandingFrame): LandingPlace {
  throw new Error('landingPlace: not built');
}
