Record, written 2026-12-16.

# The reaction picker's tiles fill their quadrant: plan

Carries out `docs/plans/2026-12-16-picker-stretch-design.md`. One PR from `main`, after PR #1781 (the reaction grid)
has merged. Its acceptance pack is `docs/plans/2026-12-16-picker-stretch-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-16-picker-stretch-acceptance`). The pack is written once #1781 is on
main, because it is proved red against main.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is engine (`engine/ui/reactions/`, `e2e/`). The layout reads counts and a width; it names
no kind, card or instance.

**The world.** The glass. No screen, flow or copy is added.

**The masks.** The layout is computed from the kinds on offer and the card plays on the post, all public.

**Ways out.** No state is added.

**The PR waits on the owner**: Task 2 amends the reaction grid pack's laid test.

## Task 1. The layout, as a pure module

Model: sonnet

**Files:** new `engine/ui/reactions/layout.ts`, `engine/ui/reactions/layout.test.ts`.

Boundary: engine/ui/reactions/layout.ts

Spec:

```ts
// engine/ui/reactions/layout.ts
export const MIN_TILE = 44; // px: the narrowest a tile may be
export const TILE_GAP = 4;  // px: between tiles (reactions.css, --kb-glass-space-2xs)

export interface QuadrantLayout {
  /** `columns`: card kinds stand in stacks beside the house block. `rows`: they stand in rows on the cross's side of it. */
  readonly mode: 'columns' | 'rows';
  /** How many tiles each row of the house block holds, top to bottom. */
  readonly house: readonly number[];
  /** `columns`: how many card kinds each stack holds, the stack beside the house block first. `rows`: how many each row holds, the row beside the house block first. */
  readonly cards: readonly number[];
}

/** `house` and `cards` count the kinds on offer; `width` is the px the quadrant's tiles share. */
export function layQuadrant(house: number, cards: number, width: number): QuadrantLayout;

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/**
 * Each tile's box in the whole grid, where a quadrant is a unit square: Heat at (0,0), Hype at (1,0), Groan at (0,1),
 * Calm at (1,1). One array for each quadrant, in that order; within it the house kinds in order, then the card kinds.
 */
export function boxes(layouts: readonly [QuadrantLayout, QuadrantLayout, QuadrantLayout, QuadrantLayout]): readonly (readonly Box[])[];

/** The index, in the flattened boxes, of the tile a key moves to from `at`, or null when it moves nowhere. */
export function step(all: readonly Box[], at: number, key: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): number | null;

/** The width a quadrant's tiles share before the screen has been measured. */
export function quadrantWidth(place: 'popover' | 'sheet', windowWidth: number): number;
```

`layQuadrant`:
- With no house kinds the card kinds are laid as the house: `layQuadrant(0, c, w)` equals `layQuadrant(c, 0, w)`.
- The house block is two across and then down: `house` is `[]` for 0, `[1]` for 1, `[2]` for 2, `[2, 1]` for 3,
  `[2, 2]` for 4, `[2, 2, 1]` for 5.
- With no card kinds: `mode` is `'columns'` and `cards` is `[]`.
- Columns: a stack holds as many card kinds as the house block has rows, the last stack what remains. The quadrant's
  columns `n` are the house block's (1 for one house kind, else 2) plus the stacks. Columns hold when
  `(width - TILE_GAP * (n - 1)) / n >= MIN_TILE`.
- Rows, when columns do not hold: a row holds `k = max(1, floor((width + TILE_GAP) / (MIN_TILE + TILE_GAP)))` card
  kinds, the last row what remains.

| call | result |
| --- | --- |
| `layQuadrant(4, 0, 222)` | `{ mode: 'columns', house: [2, 2], cards: [] }` |
| `layQuadrant(4, 1, 222)` | `{ mode: 'columns', house: [2, 2], cards: [1] }` |
| `layQuadrant(4, 3, 222)` | `{ mode: 'columns', house: [2, 2], cards: [2, 1] }` |
| `layQuadrant(4, 4, 222)` | `{ mode: 'columns', house: [2, 2], cards: [2, 2] }` |
| `layQuadrant(4, 5, 222)` | `{ mode: 'rows', house: [2, 2], cards: [4, 1] }` |
| `layQuadrant(4, 1, 151)` | `{ mode: 'columns', house: [2, 2], cards: [1] }` |
| `layQuadrant(4, 2, 151)` | `{ mode: 'columns', house: [2, 2], cards: [2] }` |
| `layQuadrant(4, 3, 151)` | `{ mode: 'rows', house: [2, 2], cards: [3] }` |
| `layQuadrant(4, 4, 151)` | `{ mode: 'rows', house: [2, 2], cards: [3, 1] }` |
| `layQuadrant(4, 1, 136)` | `{ mode: 'rows', house: [2, 2], cards: [1] }` |
| `layQuadrant(4, 3, 136)` | `{ mode: 'rows', house: [2, 2], cards: [2, 1] }` |
| `layQuadrant(4, 2, 163)` | `{ mode: 'columns', house: [2, 2], cards: [2] }` |
| `layQuadrant(3, 0, 222)` | `{ mode: 'columns', house: [2, 1], cards: [] }` |
| `layQuadrant(2, 1, 222)` | `{ mode: 'columns', house: [2], cards: [1] }` |
| `layQuadrant(1, 2, 222)` | `{ mode: 'columns', house: [1], cards: [1, 1] }` |
| `layQuadrant(0, 0, 222)` | `{ mode: 'columns', house: [], cards: [] }` |
| `layQuadrant(0, 3, 222)` | `{ mode: 'columns', house: [2, 1], cards: [] }` |
| `layQuadrant(4, 1, 0)` | `{ mode: 'rows', house: [2, 2], cards: [1] }` |

`boxes`, inside a quadrant's unit square:
- The house block is at the quadrant's outer side: the left for Heat and Groan, the right for Hype and Calm.
- Columns: every column is `1 / n` wide. The house block's rows are each `1 / rows` tall, and a row's tiles share the
  house block's width equally, in order from the left. The stacks follow inward from the house block, and a stack's
  kinds share its height equally, top to bottom.
- Rows: the house rows and the card rows are bands of equal height that fill the square. The card rows are on the
  cross's side: under the house block in Heat and Hype, over it in Groan and Calm, the row beside the house block
  first. A band's tiles share the whole width equally, from the left.
- A quadrant with no tiles has no boxes.
- Invariants: a quadrant's boxes do not overlap, and with at least one tile their areas sum to 1.

| quadrant, layout | boxes |
| --- | --- |
| Heat, `{ columns, [2, 2], [] }` | `(0,0,.5,.5) (.5,0,.5,.5) (0,.5,.5,.5) (.5,.5,.5,.5)` |
| Hype, `{ columns, [2, 2], [1] }` | house `(1+1/3,0,1/3,.5) (1+2/3,0,1/3,.5) (1+1/3,.5,1/3,.5) (1+2/3,.5,1/3,.5)`, card `(1,0,1/3,1)` |
| Hype, `{ columns, [2, 2], [2, 1] }` | house in the right half, quarters wide; cards `(1.25,0,.25,.5) (1.25,.5,.25,.5) (1,0,.25,1)` |
| Groan, `{ rows, [2, 2], [1] }` | card `(0,1,1,1/3)`, house `(0,1+1/3,.5,1/3) (.5,1+1/3,.5,1/3) (0,1+2/3,.5,1/3) (.5,1+2/3,.5,1/3)`, returned house first |
| Heat, `{ columns, [2, 1], [] }` | `(0,0,.5,.5) (.5,0,.5,.5) (0,.5,1,.5)` |

`step`:
- A candidate for `ArrowRight` starts at or past the current tile's right edge and overlaps it vertically by more
  than nothing. The nearest by that gap wins; among equals, the one whose center is nearest the current tile's center
  across the direction; among equals still, the lower index. The other three keys mirror it. Edges are compared with a
  tolerance of 1e-9.
- No candidate: null.

With all four quadrants `{ columns, [2, 2], [] }` and the sixteen indexed 0 to 15 (Heat 0 to 3, Hype 4 to 7, Groan 8 to
11, Calm 12 to 15):

| from, key | to |
| --- | --- |
| 1, Right | 4 |
| 3, Down | 9 |
| 0, Left | null |
| 0, Up | null |
| 10, Up | 8 |
| 12, Left | 9 |

With Hype `{ columns, [2, 2], [1] }` (its card kind index 8, Groan 9 to 12, Calm 13 to 16):

| from, key | to |
| --- | --- |
| 1, Right | 8 |
| 3, Right | 8 |
| 8, Right | 4 |
| 8, Left | 1 |
| 8, Down | 13 |
| 13, Up | 8 |
| 14, Up | 7 |
| 4, Down | 6 |

`quadrantWidth('popover', anything)` is 222. `quadrantWidth('sheet', 390)` is 151 and `quadrantWidth('sheet', 414)` is
163: `floor((windowWidth - 32 - 8) / 2) - 24`.

The acceptance test is written for `node:test`, as the audio captions' test beside the mixer is: the screens' vitest
project runs only its tsx tests.

Acceptance: `engine/ui/reactions/layout.acceptance.test.ts`

## Task 2. The picker draws the layout and moves by it

Model: sonnet

**Files:** `engine/ui/reactions/Picker.tsx` (the quadrant's markup; `move`; `cells`, `target` and `KIND_COLUMNS`
removed, and the `data-kb-row`, `data-kb-col`, `data-kb-columns` and `--kb-picker-columns` they fed),
`engine/ui/reactions/reactions.css` (only what the new markup needs to stand; Task 3 styles it),
`engine/ui/reactions/Reactions.test.tsx` (the keys' and the columns' cases), `engine/ui/reactions/retired.acceptance.test.tsx`
through the amendment below.

- Each quadrant is laid by `layQuadrant(house, cards, width)`, where `house` counts the instance's kinds it offers and
  `cards` the live card kinds. `width` is the quadrant's tiles' width as drawn, watched with a `ResizeObserver` where
  the screen has one, and `quadrantWidth(place, window.innerWidth)` until it has been measured or where there is none.
- The arrow keys call `step` over `boxes` of the four layouts. Home and End are unchanged.
- The DOM order of a quadrant's buttons is unchanged: the house kinds, then the card kinds.
- **The amendment.** `docs/plans/2026-12-15-reaction-grid-acceptance/amendments/01-retired.acceptance.test.tsx` is the
  laid test without its `describe('the picker\'s layout', …)` block and its import of `KIND_COLUMNS` and `cells`, with
  the README line `01 engine/ui/reactions/retired.acceptance.test.tsx (Task 3): the three layout cases hold the row
  layout that docs/plans/2026-12-16-picker-stretch-design.md replaces; its own pack holds the new layout.` The build
  lists it in the PR.

Boundary: engine/ui/reactions/Picker.tsx, engine/ui/reactions/Reactions.tsx, engine/ui/reactions/layout.ts, engine/ui/test-world.tsx, engine/ui/data/fake.ts

Spec: in a window of jsdom's default width the picker opens as the popover, and nothing is measured, so every
quadrant's width is 222.

- Each quadrant's group (`role="group"`, named by its label) carries `data-kb-layout`, `columns` or `rows`.
- A card kind's button carries `data-kb-card`; an instance kind's does not.
- A post with no card kinds: four groups, each `columns`, each with its four buttons in the instance's order
  (`[holds]` for the buttons and their names).
- A post with one live card kind in a quadrant: that group is `columns` and holds five buttons, the card kind's last.
- A post with five live card kinds in one quadrant: that group is `rows`.
- A card kind whose play an admin ended is not a button (`[holds]`).
- The keys, on a post with one card kind in the top-right quadrant, focus starting on the top-left quadrant's second
  kind: Right focuses the card kind; Right again focuses the top-right quadrant's first kind; from the card kind, Down
  focuses the bottom-right quadrant's first kind.
- The keys on a post with no card kinds move as Task 1's first table says, by the buttons' names (`[holds]`).
- Opened with `onlyNew` on a post that holds three of a quadrant's four kinds: that group holds one button, the
  others hold their four, and every group is `columns`.
- Opened with `onlyNew` on a post that holds all four of a quadrant's kinds: that group holds no button, still
  shows its label, and is `columns`.

Acceptance: `engine/ui/reactions/stretch.acceptance.test.tsx`

## Task 3. The look, the stories and the React board

Model: sonnet

**Files:** `engine/ui/reactions/reactions.css` (`.kb-picker-grid`, `.kb-picker-quad`, `.kb-picker-kinds`,
`.kb-picker-kind`, the sheet's rules), `engine/ui/reactions/Reactions.stories.tsx` (`PickerCardKind`'s words; new
stories for three card kinds spread over three quadrants, three in one quadrant, each also on the sheet, and an
`onlyNew` picker with a quadrant of three, one and none), `e2e/boards/03-react.ts` (the departure's words and the
groups' sizes), and any e2e spec that reads a picker tile's size.

- A quadrant's tiles fill its width and height, with `TILE_GAP` between them. No tile has a set width.
- The grid's rows stay one height. A row of tiles is at least 58px tall in the popover and 52px on the sheet, and an
  emoji is 30px in both. A quadrant in `rows` makes the grid's row taller, and the other quadrant's tiles grow with it.
- The house block is at the quadrant's outer side and the stacks or card rows on its inner side, as `boxes` places
  them. The label stays where it is.
- A button with `data-kb-card` has a dashed edge in `--kb-glass-pale` at `--kb-glass-line-edge`. `data-kb-own` keeps
  its solid frame over it. The lit state and the focus ring are unchanged.
- A quadrant with no kinds shows its label on its tint at the height of a row of tiles.
- The popover's width, its room and the sheet's breakpoint are unchanged (`POPOVER_WIDTH`, `POPOVER_ROOM`).
- `reactions.css` and `layout.ts` agree on the gap and on the widths `quadrantWidth` gives: a test reads the popover
  as drawn in the end-to-end build and holds its quadrant's tiles' width to `quadrantWidth('popover', …)`, and the same
  on the sheet at 390px.
- Reference pictures: `docs/research/2026-12-16-picker-restyle/a-stretch-desktop.png` and `a-stretch-phone.png`.

Acceptance: by eye: the owner opens the picker's stories in the popover and on the sheet and checks that every
quadrant is full with no card kinds, with one, with three spread out and with three in one quadrant; that a lone card
kind's tile is as tall as both rows, in the popover and on the sheet at 390px; that three card kinds in one quadrant
share a row on that sheet; that a card
kind's edge is dashed; that the `onlyNew` quadrants of three, one and none read well; and that the tiles' height and
the emoji's size feel right.

## Review focus

- **The width the layout is given against the width that is drawn.** At a larger text size, a zoomed page or a sheet
  between 390px and 540px, check that a tile is never drawn narrower than 44px, and that the first paint's fallback
  and the measured width do not make the picker jump between `columns` and `rows` as it opens.
- **A layout that changes while the picker is open.** A card's kind lands or is ended by an admin while a player's
  focus is in the grid. Check that focus stays on a tile that still exists and the one tab stop survives.
- **Focus and the grid tip.** `useTip('grid', …)` cuts the grid out; check its cut-out against the taller rows.
- **What reads the removed exports.** `cells`, `target`, `KIND_COLUMNS`, `data-kb-row` and `data-kb-col`: grep `e2e/`
  and `engine/ui/` once more against main.
- **The screen reader's order.** The DOM order is house kinds then card kinds, while the popover draws a right
  quadrant's card kinds to the left of its house kinds. Check that reading order and Tab still make sense.
- **The plays the acceptance test hands the row.** `stretch.acceptance.test.tsx` builds its own plays store, shaped
  as `localKindsOf` reads a play today (`card`, `config.emoji`, `config.quadrant`, `reversed`). A build that changes
  that reading needs an amendment, not a quiet edit.
- **The dashed edge** is not told to a screen reader user (design section 4, open).
