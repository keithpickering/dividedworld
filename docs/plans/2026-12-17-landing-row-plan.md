Record, written 2026-12-17.

# A play's landing floods the whole row: plan

This carries out `docs/plans/2026-12-17-landing-row-design.md`. It is one PR, started from `main` once #1882 (covered
landings) has merged, because both change `engine/ui/cards/Landing.tsx` and its stories. Every file below is as #1882
leaves it. The acceptance pack is `docs/plans/2026-12-17-landing-row-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-landing-row-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task and put the tail in the PR.
No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape, so this is one release.

**The layers.** Engine only (`engine/ui/cards/`). No interface an instance supplies changes, no engine file names a
card, and no instance file changes.

**The masks.** Nothing is sent. The flood's place is computed in the browser from the reader's own layout.

**Ways out.** No state is added. A landing still ends by itself, by a press or a key in the row, or when its host goes.

## Task 1. Where a landing is drawn

Model: haiku

**Files:**

- `engine/ui/cards/landing-place.ts` (new, pure): `landingPlace` and the three constants in the Spec. The constants
  move here from `Landing.tsx` (`CARD_W`, `CARD_SHARE`, `CENTER_Y`). The file's header says what the numbers are: the
  card is centered on the content area, 45% of the way down it, and the flood is a circle from the card's center that
  reaches past every corner of the row (docs/plans/2026-12-17-landing-row-design.md).
- The builder's own test, `engine/ui/cards/landing-place.test.ts`: a row with no border, a row with a 1px border, and
  a content area off center in the row (a postbit to its left).

Boundary: engine/ui/cards/landing-place.ts

Spec:

```ts
// engine/ui/cards/landing-place.ts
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
export function landingPlace(frame: LandingFrame): LandingPlace;
```

With `ox = area.left - row.left - rowBorder.left` and `oy = area.top - row.top - rowBorder.top` (the area's top left
corner in the row's padding box):

| Output | Value |
| --- | --- |
| `card.width` | `min(CARD_W, CARD_SHARE * area.width)` |
| `origin.x` | `ox + area.width / 2` |
| `origin.y` | `oy + CENTER_Y * area.height` |
| `card.left` | `origin.x - card.width / 2` |
| `card.top` | `origin.y - 0.75 * card.width` |
| `radius` | `ceil(d) + 2`, where `d` is the greatest distance from `origin` to the four corners `(0, 0)`, `(rowInner.width, 0)`, `(0, rowInner.height)`, `(rowInner.width, rowInner.height)` |

A worked case: `area {left 200, top 150, width 600, height 200}`, `row {left 10, top 100, width 800, height 300}`,
`rowBorder {1, 1}` and `rowInner {798, 298}` give `card.width` 168, `origin {489, 139}`, `card {left 405, top 13}`,
and `radius` 517 (the farthest corner is `(0, 298)`, at a distance of about 514.2).

Invariants: `landingPlace` is pure and reads nothing but its argument. `card` and `origin` are the table's arithmetic,
not rounded; only `radius` is an integer. Sizes are never negative or NaN (they are a laid-out element's), and the
result for such an input is not specified. The radius is at least 2. For an area the same
size and place as the row's padding box, `origin` is `(width / 2, 0.45 * height)`. That is where #1816's flood opened
in the content area, so a post whose row is its content area lands exactly as before.

Acceptance: `engine/ui/cards/landing-place.acceptance.test.ts`

## Task 2. The flood is drawn in the row

Model: sonnet

The host's drawing has no acceptance pack. Its own tests and the stories check it.

**Files:**

- `engine/ui/cards/Landing.tsx` (`Landing`):
  - The run's start reads the area's and the row's rectangles, the row's `clientLeft`, `clientTop`, `clientWidth`
    and `clientHeight`, and keeps `landingPlace`'s result in the `View`. This replaces `cardBox` and `reach`, which
    are removed.
  - The `View` gains the flood's level, `rowZ(order, '') + 2`, beside the card's `+ 3`.
  - The flood (`div.kb-landing-flood.kb-glass-pane`) is portaled into `view.row` instead of `view.area`, with its
    level inline. Its face opens as `circle(0px at Xpx Ypx)` to `circle(radius px at Xpx Ypx)`, with `origin`'s
    `X` and `Y`.
  - The seam travels the row's `clientHeight` as the flood leaves.
  - The shake stays on `area`.
  - The file's header says the flood fills the post's row, over every cover and layer the row draws and under the
    card, with the design's reason.
- `engine/ui/cards/landing.css`:
  - `[data-kb-post-row]:has(> .kb-landing-flood)` is positioned, as the card layer's row is.
  - `[data-kb-post-row] > .kb-landing-flood` replaces `[data-kb-content-area] > .kb-landing-flood`. It keeps
    `position: absolute`, `inset: 0`, `overflow: clip` and `pointer-events: none`, takes `background: none` (because
    `.kb-act-grid > *` gives every cell the post's row color, as the card layer's rule says), and its `z-index` is
    the inline level.
  - The rule for the content area that has a flood is removed.
  - The face's starting `clip-path` is `circle(0)`, since the host now sets the center.
  - The header says the flood is in the row.
- `engine/ui/cards/landing-beats.ts`: the header and `LandingKind`'s comment say the flood covers the post's row.
- `engine/ui/cards/landings.ts` and `engine/ui/cards/useLanding.ts`: their headers say "covered the post's row" where
  they say "covered the post's content area".
- `engine/ui/cards/Landing.board.stories.tsx`:
  - `Origin`'s line says the flood fills the box's row, under its head.
  - Two stories are added, `HotBox` (Hot Box played on a bare post) and `Curtains` (It's Curtains played on a bare
    post), and the file's opening list names them.
- The builder's own tests:
  - `engine/ui/cards/Landing.test.tsx`: a cover's flood is a child of the row and not of the area, its inline
    `z-index` is one less than the card layer's, and its first keyframe's `clip-path` is centered on
    `landingPlace`'s origin. The existing case that looks for `:scope > .kb-landing-flood` in the area now looks in
    the row.
  - `e2e/play-landing.spec.ts`, test 1: the flood is found at `[data-kb-post-row] > .kb-landing-flood`, and the
    test's name and the file's list say "over its row". Add a check that the flood's box, measured while it is up,
    is the row's padding box: its left, top, width and height within 1px of the row's.

Acceptance: by eye: in the `Boards/NN Landing` stories, with game sounds on:

- In `HotBox`, the card is thrown, and the flood covers the whole post (the postbit, the date line, the words and the
  foot) before the smoke is drawn. It opens on the post already smoked.
- In `Curtains`, the flood covers the whole post and opens on the curtain, shut.
- In `Salty`, `Sweet` and `Pepperoni`, the flood fills the whole post, and the mark appears in the date line under
  it, not before it.
- In `Origin`, the flood fills the box under its ORIGIN band, byline included, and the band stays clear.
- In `Curtained` and `CurtainOnCurtain` (from #1882), the tap is unchanged, and the second curtain's flood is seen
  over the first curtain and opens on the new one.
- The card lands where it did and falls out through the post's foot.

## Review focus

- The flood is now over the row's covers and layers. A row card's `Cover` or layer that is drawn above
  `rowZ(order, '') + 2` would show through it; check the levels in `fold.css` and `cover.tsx`.
- The row is `inert` under a shut cover (`cover.tsx`). A flood portaled into the row while a cover is shut is a
  child of the grid; check that it is not made inert in a way that cancels its animation, and that it is taken out
  when the run ends.
- The flood's square corners on the thread's first and last posts, whose cells are rounded (`fold.css`), match a row
  cover's today. Check that they do not show past the frame.
- A Below the Fold landing: the row is drawn unfolded until the entrance slams it. Check that the flood is gone before
  the fold's own motion sets the row's transform.
