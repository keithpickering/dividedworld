Record, written 2026-12-13.

# Graffiti's wet paint and rendered can: plan

Carries out `docs/plans/2026-12-13-graffiti-wet-paint-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-graffiti-wet-paint-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-graffiti-wet-paint-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration, no setting and no payload changes: one release. No Act is read differently by the
server; `engine/rules/surface.ts` and `instances/divided-world/cards/graffiti.ts` are not changed.

**The layers.** Every task is Divided World's content, under `instances/divided-world/cards/graffiti/` and
`instances/divided-world/cards/whoops/cursor.ts`. The engine is not changed.

**The look.** The board for the paint; the glass for the toolbar and the Draw tile
(`docs/plans/2026-10-29-two-worlds-design.md`). The reference is the session's mock,
`docs/research/2026-12-13-graffiti-paint/mock/index.html` (its `README.md` says how to build it), and its pictures
`01-light.jpg`, `02-dark.jpg` (the lower wall of each) and `03-can.jpg`. The mock's `paint2.ts` is a draft for
looking at, with no cells, sponge or cache. Where this plan differs from the mock, the plan stands.

**Ways out.** A drip is the one thing added that lies over a post's words: it is drawn only while the paint at its
root is there, so scrubbing (a reader, on their screen) or washing (the author, for everyone) the line removes it.

**The masks.** Nothing here reads a private fact: a drip comes from a stroke's public points.

## Task 1. Where a line runs

Model: inline

**Files:** `instances/divided-world/cards/graffiti/drips.ts` (new), its test (the builder's, new beside it).

Boundary: instances/divided-world/cards/graffiti/drips.ts

Spec:

```ts
export const DRIPS: {
  readonly most: 5;            // the most drips a line has
  readonly perEms: 9;          // about one drip for each this many ems of line
  readonly length: readonly [0.8, 2.5];   // a drip's length, ems
  readonly width: readonly [0.16, 0.28];  // a drip's radius, as a share of the line's radius
  readonly bulb: readonly [1.1, 1.5];     // the bulb's radius at its foot, as a share of the drip's
  readonly sway: 0.4;          // how far to the side of a point a root may be, as a share of the line's radius
  readonly drop: 0.55;         // how far under a point a root is, as a share of the line's radius
};
/** A drip in the units its line's points are in: its root, how far it falls (y grows downward), its radius and its bulb's. */
export interface Drip { readonly x: number; readonly y: number; readonly length: number; readonly r: number; readonly bulb: number }
/** The drips of one line. `points` are the line's, `cap` its cap, `em` how many of the points' units one em is (1 for a group in ems). */
export function dripsOf(points: readonly (readonly [number, number])[], cap: string, em?: number): readonly Drip[];
```

The line's radius is `CAPS_EM[cap] / 2 * em` and its length is the sum of the distances between its points, both in
the points' units; `lengthEms` is that length over `em`.

| input | result |
| --- | --- |
| `cap` is `'skinny'`, or not a cap, or `points` is empty, or `em` is not a finite number over 0 | `[]` |
| a `'stock'` or `'fat'` line | between `min(most, floor(lengthEms / perEms))` and `min(most, ceil(lengthEms / perEms) + 1)` drips |
| a line of one point, or of no length | 0 or 1 drip |

For every drip of every line: `length` is from `length[0] * em` to `length[1] * em`; `r` is from `width[0]` to
`width[1]` times the line's radius; `bulb` is from `bulb[0]` to `bulb[1]` times `r`; there is a point `p` of the
line with `|x - p[0]|` at most `sway` times the line's radius and `y` equal to `p[1]` plus `drop` times the line's
radius (to 1e-9).

The same `points`, `cap` and `em` give the same drips, in the same order, on every call. Two fat lines of 30 ems or more
whose points differ in one coordinate by 0.01 em give drips that differ. Scaling: the
drips of `points` scaled by `k` with `em` scaled by `k` are the first's drips with every number scaled by `k`
(to 1e-6 of each number), so a group drawn at another size has the same drips. The points are read to a hundredth
of an em for the seed, as the speckle's are (`seedOf(points, 100)` in `spray.ts`, on the points over `em`).

Decided readings: `em` left out is 1, and an `em` that is not a number gives `[]`; a cap is one of `CAPS_EM`'s own
names, exactly as spelled; the difference case moves one point's x or y by `0.01 * em` across a hundredth, so the
seed's rounding changes; the scaling rule is relative (1e-6 of each number); every number of a drip is finite. Not
promised: which point a drip hangs from, whether two drips share a root, and whether lines that differ by less than
a hundredth of an em share their drips.

Acceptance: `instances/divided-world/cards/graffiti/drips.acceptance.test.ts`

## Task 2. The painter

Model: sonnet

**Files:** `instances/divided-world/cards/graffiti/spray.ts` (`Field`: its constructor's bounds, `lay`, `raster`,
`drawTo`, `haloAlpha`; `Wall.paint`), `spray.test.tsx`; `instances/divided-world/cards/graffiti/Compose.tsx` (the
line in progress); `tools/check-effect-canvas.mjs` only if the count of canvases in `spray.ts` changes (with its
self-test).

Acceptance: by eye: the stories of `instances/divided-world/ui/graffiti/Wall.board.stories.tsx` and a new story
there, `Paint` (the mock's six lines on a light and on a dark post, one of them half scrubbed), beside the session's
`01-light.jpg` and `02-dark.jpg`. The owner checks the smooth edges, the light on the lines, the drips, the mist, and
that scrubbing a line takes its drips with it.

What does not change, and the builder's existing tests keep holding it: the cells (`CELL`, `core`, `halo`, `dot`,
`touched`), `COATS`, `CLEAN`, `disc`, `cut`, `apply`, `coatsAt`, `inked`, `inkedNear`, `spanOf`, `hitAt`, placement,
the log and the reuse of a field over a rebuild, and that a pass with no paint holds no bitmap.

- **The bitmap.** A field's core pass is rastered at `RASTER` px to a cell (2: one CSS px), not one. A field whose
  bitmap would pass a set area (the builder sets it so a wall at its 120 groups stays inside the memory a wall may
  take today times four) falls back to one px a cell. `drawTo` draws it over the same bounds.
- **The edge.** At lay time the field keeps, per raster px, how far inside a line's edge it is (the greatest over
  the field's lines, a byte), so the core's alpha at a px of an untouched cell is that edge feathered over about
  1.5 px. A cell the sponge has touched draws as today (`coreAlpha`), smoothed between cells.
- **The light.** In `raster` alone: a height from the cell's coats times the line's dome (heavier along the middle,
  from the same kept distance), its slope toward the top left brightening the color (toward white, at most 0.34) and
  away from it darkening it (at most 0.3), and a sheen of at most 0.07 where the height is greatest. Computed in
  color, written as plain pixels: no composite operation and no blend mode.
- **The mist.** The halo pass draws round dots from the stroke's own seed in place of the per-cell glow, most of
  them fine and within 1.9 radii, a dot's alpha at most 0.75 and scaled by `halo` at its cell over `COATS.line`, so a
  pass of the sponge thins it and two clear it, as the test "thinned paint takes the halo with it" holds today. The
  speckle's dots are round. The test "the overspray is at most 0.35" is rewritten to the new ceiling.
- **The drips.** For each stock or fat stroke, `dripsOf(points, cap, em)` in the group's units, placed as the
  stroke's points are. The field's bounds grow to hold them, clipped to the box. A drip is drawn in the core pass, lit
  as the line is, where the core is clean, at the alpha of the core at its root cell (`coreAlpha`), and not at all
  once that cell is clean. It lays no coat: `core`, `inked`, `hitAt`, `spanOf` and the count never see it.
- **A line in progress.** `Compose.tsx` knows the stroke the pointer is still drawing (`live`). The draft's Act
  marks it, and the painter lays that stroke with no drips; on `lift` the draft is painted again and its drips show.
- **Cost.** A raster still happens only when a field changed. The builder measures a scrub on the `Paint` story at
  4x CPU slowdown before and after and puts both numbers in the PR.

## Task 3. The can's pictures

Model: sonnet

**Files:** `docs/research/2026-12-13-graffiti-paint/can.py` (its `README.md` gains a section, "The build");
`instances/divided-world/cards/graffiti/can-paint.webp`, `can-over.webp` (new);
`instances/divided-world/licenses.json` (the two pictures declared, as `cards/whoops/sponge-sheet.webp` is);
`instances/divided-world/cards/graffiti/can-sheet.ts` (new: the sheet's numbers) and its test (the builder's).

Acceptance: by eye: in the PR, the whole sheet in three colors (black, white and yellow) on a light and a dark
ground, beside the session's `03-can.jpg`. The owner checks that it reads as a spray can at the toolbar's size, that
black and white cans both keep their shape, and that no pose looks squat.

- Run `can.py` (`pip install bpy pillow numpy` in a scratch venv, `python -I`) at 144 px a cell, 5 by 5, 64 samples
  or more. Refine the model by eye first: the top row's poses (the can seen from under its foot) are turned so the
  body shows; the label and stripe stay; the nozzle's tip stays at one point of every cell.
- `can-sheet.ts` exports `CAN_SHEET = { n: 5, cell: 72, tip: { x, y } }` (the tip as shares of a cell, the numbers
  `can.py` prints) and `CAN_UPRIGHT = { col: 2, row: 4 }`.
- The builder's test holds: both pictures are `n * 144` px square; `can-paint.webp` is white everywhere it is not
  clear; in every cell the paint mask's nearest painted pixel to the tip is within 12 px of it at 144 px a cell (the
  ring under the nozzle), so the tip is where the sheet says; the two pictures together are at most 160 KB.

## Task 4. The can on the screen

Model: sonnet

**Files:** `instances/divided-world/cards/whoops/cursor.ts` (`CAN_SVG`, `CAN_AT`, `CAN_PX`, `CAN_TILT`, and where the
can is placed and colored), `cursor.test.ts`; `instances/divided-world/cards/graffiti/Toolbar.tsx` (`CanArt`),
`Toolbar.test.tsx`; `instances/divided-world/cards/graffiti/Effect.tsx` (the Draw tile's icon), `graffiti.css`;
`instances/divided-world/cards/graffiti/can.svg.ts` (removed, with whatever test names it).

Acceptance: by eye: the `Drawing` story of `Wall.board.stories.tsx` and its `Phone` twin. The owner checks the
toolbar's fourteen cans, the chosen can lifted and lit, the Draw tile, and, moving a mouse over the post in draw
mode, that the can's nozzle is at the pointer and the can leans as the pointer crosses the post.

- **One element, two layers.** A can is an element with the can's color as its background cut by `can-paint.webp`
  as a mask (`mask-image`, with `-webkit-mask-image`), and `can-over.webp` drawn over it, both at
  `background-size: 500% 500%` and positioned to the cell. No blend mode (`tools/check-effect-blend.mjs`).
- **The cursor.** The can's cell is `poseOf(host, x, y)`, as the sponge's is, written only when it changes; its
  color is `--kb-can-color` as today; its hot spot is `CAN_SHEET.tip`, so the spray's puff starts where it does
  today. It is shown at 72 px a cell. The sheet is warmed as the sponge's is.
- **The toolbar and the tile.** `CanArt` draws the upright cell in the color it is given, `aria-hidden` as today.
  The can keeps its color under forced colors (`forced-color-adjust: none` on the can alone), since the color is
  what the control means; the control's name and its pressed state are unchanged.
- **Retired.** `can.svg.ts` and its `CAN_VIEWBOX`, `CAN_NOZZLE`, `canShapes`, `canMarkup` go; nothing else names
  them (`cursor.ts` and `Toolbar.tsx` are their only users).

## Review focus

- A wall at its bounds (120 groups, 3,000 points): the memory of rasters at 2 px a cell, and the fall back's
  threshold; many walls on one page, each dropped off screen as today.
- A scrub's frame time: the light and the edge are computed per raster px of a pressed field on every press.
- A drip's root at the edge of a sponge pass: the drip must fade with its root cell and never flicker between two
  presses.
- A drip on a group that placement shrank or moved (a text group whose mark moved after an edit): it follows the
  group, at the group's scale.
- A draft repainted on `lift`: the drips appear in one frame; a drawer who undoes a stroke loses that stroke's drips.
- The reader's own scrub against the server's count: nothing in the count changed, and a drip must not make a wall
  look fuller than the meter says by much (five thin runs a line).
- The cursor's mask on Safari (`-webkit-mask-image` with `mask-position` percentages) and under forced colors.
