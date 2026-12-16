Record, written 2026-12-16.

# The reaction picker's tiles fill their quadrant: design

A design session with the owner. The 4×4 picker of `docs/plans/2026-12-15-reaction-grid-design.md` was built
(PR #1781), and the owner found its quadrants mostly empty: a 2×2 of 52px tiles in a quadrant about 247px wide, and a
row added to every quadrant when a card adds a kind to one. Three restyles were mocked
(`docs/research/2026-12-16-picker-restyle/`); the owner chose A, Stretch ("it reminds me of metro UI"). This design
follows the 2026-12-15 one, which stays as written. Where the two differ, this one holds. No plan is written yet: it
waits on #1781 reaching main, since its acceptance pack is proved red against main.

## 0. Where it starts

- **The picker** (`engine/ui/reactions/Picker.tsx`, `reactions.css`) is a 2×2 of quadrants in a 540px popover, or a
  sheet on a phone. Each quadrant's kinds are a grid of fixed tiles, two across (`KIND_COLUMNS`): 52px in the popover,
  48px on the sheet. The popover pushes them to the quadrant's outer side.
- **A card's kinds** (`LocalKind`, from a `reaction` card's plays; in Divided World only Overreaction, three to a post,
  each in any quadrant) follow the quadrant's own on a third row. The grid's rows are one height, so one such kind
  makes all four quadrants a row taller.
- **Fewer than four.** A picker opened with `onlyNew` (by a card that draws the post's reactions; in Divided World,
  Heads Will Roll) leaves out every kind already on the post, so a quadrant can hold three, two, one or none.
- **The arrow keys** move by a row and column each button carries (`cells`, `target`), which assume every quadrant has
  the same columns.
- **The pack laid by #1781** holds `cells` to that row layout (`engine/ui/reactions/retired.acceptance.test.tsx`,
  "the picker's layout").

## 1. A quadrant is always full

**Decided.** A quadrant's tiles share its whole width and height. No tile has a fixed width. The popover keeps its
540px, and `POPOVER_WIDTH`, `POPOVER_ROOM` and the sheet's breakpoint are unchanged.

- **The house block.** A quadrant's own kinds are two across, in the instance's order, against the quadrant's outer
  side, so with four the 2026-12-15 layout holds: the strongest kind is in the grid's corner.
- **Sizes, by eye.** In the popover a row of tiles is 58px tall and an emoji is 30px. On the sheet a row is 52px. The
  owner checks these in the build.
- *Rejected:* B, Hug (a narrow popover with the cards' kinds in a strip of their own) and C, Dock (fixed tiles, the
  quadrant's name filling the inner half). Both are in the research folder with what each left open.

## 2. A card's kinds: columns, then a row

**Decided: one rule on every screen.** A card's kinds take columns of their own on the quadrant's inner side, two to a
column, the first beside the house block. A kind alone in its column is as tall as both rows. The house tiles narrow to
make room. This holds while every tile in the quadrant stays at least 44px wide, the usual smallest press target.

When another column would make a tile narrower than 44px, none of that quadrant's card kinds take columns. They share
one extra row on the cross's side of the house block instead, and wrap to a further row when they would be narrower
than 44px there. The grid's rows stay one height, so the other quadrants' tiles grow taller and stay full. A quadrant
is never laid out with both.

- In the popover a quadrant's tiles are about 223px wide in all: columns hold up to four card kinds (four columns of
  about 53px). Divided World reaches three.
- On the sheet at 390px a quadrant's tiles share about 151px: one column fits (three tiles of about 48px), so one or
  two card kinds take it and the grid does not grow. Three share one row of three, as mocked. On a 360px phone no
  column fits and the first card kind takes the row.
- The owner first answered 48px. At 48px a 390px phone fits no column and only two to a row, so three card kinds were
  two extra rows, which the mockup did not show. Asked again with that case, the owner chose 44px.
- *Rejected:* columns always. Three card kinds in one quadrant on a phone are 35px tiles, under the 44px a press wants.
- *Rejected:* columns in the popover and a row on the sheet, with no width rule. An instance with more reaction cards
  than Divided World could push the popover's tiles under 44px with nothing to catch it.

## 3. Fewer than four: the tiles that remain grow

**Decided.** The house block is laid by how many kinds it holds: two across and then down, and a last kind alone on its
row is as wide as the row. Two kinds are one row of two tall tiles; one kind is one tile; none leaves the quadrant its
name on its tint. A quadrant with no kinds of its own lays its card kinds as its house block.

- The corner layout of the 2026-12-15 design holds only for a full quadrant. That is accepted: `onlyNew` opens on a
  post already busy with a card's effect, and a full look matters more there than a kind's usual place.
- *Rejected:* each kind keeps its cell and a missing one leaves a hole. That is the empty look this restyle removes.
- *Rejected:* a kind already on the post is drawn dimmed in its cell. It changes what that picker offers.

## 4. A card's kind has a dashed edge

**Decided.** A card's kind is drawn as any tile with a dashed pale edge in place of the solid one. A kind the player
has left keeps its solid outline, which wins over the dashed edge. The tile's accessible name is unchanged.

- *Rejected:* no difference, as today.
- *Rejected:* the accessible name ends "added by a card". The owner chose the edge alone.
- **Open:** a screen reader user is not told what the dashed edge shows. The card's own notice on the post says in
  words that the reaction is on offer there and nowhere else, which is the same fact.

## 5. The arrow keys go by what is drawn

**Decided.** Left, Right, Up and Down move to the nearest tile in that direction whose side overlaps the current
tile's, and among several the one nearest its center. So Down from a wide tile above two narrow ones lands on the one
under its middle, and a tall card tile is reached from either row it spans. Home and End, the one tab stop, and what
Enter does are unchanged.

The move is worked out from the layout itself (each tile's place and span, as section 2 lays them), not from the
screen, so the rule is a pure function with a table of cases.

- *Rejected:* matching columns counted from the outer edge. A card's column has nothing to match in a quadrant
  without one.
- *Rejected:* Up and Down stop at a quadrant's edge. It takes away a move the picker has.

## 6. What this does to the laid pack

The 2026-12-15 pack's two `cells` cases hold the row layout this design replaces, and a build never edits a laid test
(CLAUDE.md, "Built means the plan's tests pass"). The plan carries an amendment that removes them, with this design's
cases in its own pack, so **the build's PR waits on the owner**.

## 7. Layers, world, masks, ways out

- **Engine only**: `engine/ui/reactions/` (the picker, its styles, a pure layout module) and the React board's
  departures in `e2e/boards/03-react.ts`. The engine names no kind and no card; the layout reads counts and a width.
- **The world** is the glass. No screen, flow or copy is added. The hint under the grid is unchanged.
- **Not in this design:** the Strategy Guide's grid (`engine/ui/guide/markers.tsx`) and the reactions row's tiles.
- **The masks.** The layout is computed from the kinds on offer and the card plays on the post, all public. Nothing is
  computed from who reacted or who owns what.
- **Ways out.** No state is added that a player, a character or a post is held in.
- **No database, setting or migration** changes: one release.

## 8. Open

- Whether the picker animates when its layout changes while open (a card's kind lands on the post). Nothing here asks
  for it: the tiles are redrawn in their new places.
- Section 4's open point.
