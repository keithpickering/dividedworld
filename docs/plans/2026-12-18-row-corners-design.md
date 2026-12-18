Record, written 2026-12-18.

# A row's layers follow the frame's corners: design

This answers #1827, the final review of the landing row (`docs/plans/2026-12-17-landing-row-design.md`, PR #1896, merged
as a00f5295):

> The landing flood's square corners on the thread's first and last posts. In a theme whose `--kb-radius` is about 4px
> or more (Minimal Green, 8px), the flood (`[data-kb-post-row] > .kb-landing-flood`, `inset: 0`, no radius) paints about
> 3px past the rounded frame while it is shut. A row cover (`.kb-row-cover`) and a fill layer (`.kb-row-layer`) do the
> same today, so the three are probably best fixed together.

The plan is `docs/plans/2026-12-18-row-corners-plan.md`. The session put its questions to the owner through the
coordinating session, which relayed the answers. The owner's words:

> #1827: this same thing happens on "as it landed" with the frame's chamfered corners, might be smart to get it fixed
> everywhere at once

Asked which layer crossed the chamfer, the owner answered: "I think it might have been the landing flood. The minimal
green one is worth fixing too though". Shown that in a moment the replayed flood covers the whole row and the ring
around the words only, so that cutting the flood to the ring would leave the postbit and date line clear, the owner
said:

> I think we can consider this a no op now. The landing flood now covers the entire post row which works well enough
> for this purpose. However I am seeing a smaller bug where the "as it landed" frame heading itself is a few pixels too
> far to the left as the flood is happening

So this design does two things: the row's layers take the frame's rounded corners (section 1), and the moment's tag
stays where it hangs while the post shakes (section 2). The chamfer work is dropped (section 4).

## 0. What is there today

- **The thread's frame is rounded by a theme.** `.kb-acts` has `border-radius: var(--kb-radius)` (`engine/ui/thread/thread.css`).
  The house theme's radius is 0. Minimal Green's is 8px (`instances/divided-world/ui/themes/minimal-green.css`).
- **The corners are drawn cell by cell, and nothing clips.** "The frame's corners" in `thread.css` (with the folded
  bar's rules in `fold.css` and the phone's in a media block) give each cell that meets a frame corner
  `border-radius: var(--kb-acts-corner)`, one pixel inside the frame's 1px edge. Which cell that is depends on the
  layout: side by side, stacked, a line of the game's, a phone's one column, a folded bar, open panels, a card line, a
  nested reply. The post's grid, the row (`.kb-act-grid`, `[data-kb-post-row]`), takes the corners too, because its
  own ground shows between the cells.
- **The row's layers are square.** Three engine layers are drawn over the whole row as its children, `position:
  absolute; inset: 0`, with no radius and no clip:
  - a card's cover host, `div.kb-row-cover` (`engine/ui/thread/cover.tsx`, `fold.css`), and its loading fallback
    `.kb-row-cover-wait`, which paints the post's row color;
  - a fill layer, `div.kb-row-layer` (`engine/ui/thread/fill.tsx`, `fold.css`), that Hot Box and AdFlock draw into;
  - the landing flood, `div.kb-landing-flood` (`engine/ui/cards/Landing.tsx`, `engine/ui/cards/landing.css`).
  The thrown card's layer, `div.kb-landing-layer`, is also a full-row child. It is unclipped on purpose: the card
  comes in from outside the frame and falls out through its foot.
- **Seen.** In Minimal Green, a full-row layer on the thread's last post paints a square corner past the frame's 8px
  curve: the frame's black page shows outside the curve, and the layer fills it. Every layer above does this on the
  first post's top corners and the last post's bottom corners.
- **The "As it landed" tag.** Over a live post, `MomentFrame` hangs its tag ("As it landed · Reset · Back to now") on the
  post's date bar (`useRing` in `engine/ui/cards/Moment.tsx`). The tag is a child of the moment, which is inside the
  content area. Its `left` is measured as the date's left edge, `getBoundingClientRect`, minus the moment's own left
  edge, and it is measured again on every render and on every resize the moment, the body or the bar reports.
- **The landing shakes the content area.** When the lead play hits, the host moves the area by the `translate`
  property for 220ms (`SHAKE`, `Landing.tsx`). The date bar is outside the area and does not move.

## 1. The row's layers take the frame's corners

### 1.1 The root cause

The frame's shape is said only by the cells. Each rule names a cell in a layout and gives it a radius, and the row
grid's own radius is one more such rule. A layer added to the row inherits none of it. It is a new box at the row's
size, square unless someone writes it another rule. No one clips the row, and on purpose, because two things drawn in
it must leave it: the thrown card, and AdFlock's windows, which hang `adFlock.overhang` (14px) past the row's border.
So every full-row layer added since the frame was rounded (the cover, the fill, the flood) was born square, and the
next one will be too.

### 1.2 What is decided

1. **The row publishes its shape once.** The row (`[data-kb-post-row]`) carries its four corners as custom
   properties, `--kb-row-corner-tl`, `-tr`, `-br` and `-bl`, 0px by default. Its own `border-radius` reads them, and
   it publishes one clip, `--kb-row-clip: inset(0 round <tl> <tr> <br> <bl>)`, built from them. The thread's corner
   rules that today give the row grid a radius set these properties instead: first post, last post, the folded first
   post's grid (which gives its top corners up to the bar), the phone's block and a nested reply (whose left corner is
   0). The rules for the cells are unchanged. A place that draws a row with a shape of its own (the ORIGIN box, the
   front door, a later one) sets the same four properties. Today the ORIGIN box is square in every theme, so it keeps the
   defaults.
2. **A layer over the row marks itself, and one rule clips it.** Every engine layer drawn over the whole row carries
   `data-kb-row-layer`, and one rule clips it: `[data-kb-post-row] > [data-kb-row-layer] { clip-path:
   var(--kb-row-clip) }`. The cover host, the fill layer and the flood carry the mark. A new layer gets the frame's
   corners by carrying it. The clip cuts what is drawn inside the layer too, so a card's cover or fill needs no corner
   rule of its own.
3. **What leaves the row on purpose is not clipped.** The thrown card's layer carries no mark. A card whose effect is
   meant to hang past the row says so with a new `CardUi.leavesRow?: true`, and its fill layer or cover host carries
   `data-kb-leaves`, which the rule leaves unclipped. AdFlock sets it: its overhang is the joke. A card that sets
   `leavesRow` draws its own edge, as AdFlock does today (its flock layer is clipped to the row plus the overhang).
4. **The fold's shade is already right.** While a fold moves, the row is `overflow: hidden` with its own radius, so its
   `::after` shade is cut to the row's corners. Nothing changes there.

### 1.3 Alternatives weighed

| Question | Chosen | Weighed |
| --- | --- | --- |
| Where the shape lives | Four corner properties and one clip on the row | A radius on each layer, written per layer and per layout: the fault itself |
| How a layer takes it | `clip-path` from the row's clip, on a marked layer | `border-radius: inherit` and `overflow: clip`: also round, but it can never be another shape, and a later frame drawn cut or notched would need a second mechanism |
| What is marked | An attribute, `data-kb-row-layer` | A list of classes in one selector, which a new layer must remember to join: two lists that must agree |
| What leaves | An opt-out, `CardUi.leavesRow`, on the card | Clip the whole row, which cuts the thrown card and AdFlock's overhang |
| Corner shape | `inset(round)` today | CSS `corner-shape: bevel`, which only Chromium draws |

## 2. The moment's tag stays where it hangs

### 2.1 The root cause

Shown in a browser (Boards/01 Lens, "Washed clean, as it landed", Reset pressed): before the landing the tag's left
edge and the date's are both at 187.17px. When the lead hits, the content area wears `translate: 3.28px -2.40px`, and a
render in that frame measures the tag again. Its `left` is computed as 3.10px, and the tag stays there, 3px off the
date, until the flood has gone and a later render measures it again. The direction depends on which frame of the shake
the render catches: the shake goes left, right and back.

The cause is that the tag's place is measured from two boxes on either side of the shake. The date is outside the
content area. The moment, which the tag is placed against, is inside it. `getBoundingClientRect` reads each box where it
is drawn, translation included. So a measure taken while the area is moved puts the area's offset into the tag's
`left`, and the tag keeps the offset after the area has gone home. The ring and the words' clip are not touched: each is
measured from two boxes inside the area, and the offset cancels. The tag's `top` cancels the same way. Only its `left`
and its `maxWidth` read the bar.

### 2.2 What is decided

The tag is placed in layout space: by the boxes as laid out, before any transform or translation drawn on them. A
measure taken while the area shakes, or while an effect moves the area with its own `transform`, gives the place the tag
has at rest. The plan does this with offsets (`offsetLeft`, `offsetTop`, `clientLeft` and `clientTop` up the
`offsetParent` chain, from the tag's containing box and the bar's items to their nearest common ancestor). Those
offsets ignore transforms, and both chains pass through the same scrolling boxes, so scrolling cancels too. While the
area is translated the tag is drawn moving with it, because it is the area's child. When the shake ends it is back on
the date.

### 2.3 Alternatives weighed

| Question | Chosen | Weighed |
| --- | --- | --- |
| Measure | Layout space, through offsets | Measure again when the shake ends: the tag is still off for the 220ms and after any other transform |
| Measure | Layout space, through offsets | Subtract the area's current `translate`: the shake's own case only, and not an effect's `transform` or a transformed ancestor |
| Where the tag lives | Where it is, in the moment | Hang it in the date bar (outside the area): it would not shake, but it would leave the content area's levels over ink (`data-kb-over-ink`) that keep Reset and Back to now pressable over an effect |
| Should the tag shake | Yes, with the words, for 220ms | Hold it still: needs it outside the area, as above |

## 3. The rules

- **An effect fills the post, border to border.** The row is the box the flood, a cover and a fill fill. With this
  change they fill it to its inner edge at the corners too, instead of a rectangle a few pixels past the frame. AdFlock
  still leaves it, which is the joke the rule allows; `leavesRow` is where a card says so.
- **An obstacle blocks only what it sits on.** A clip also cuts hit testing. The part cut away is outside the frame's
  curve, where no word or control of the post is, and the cells under a shut cover are inert as before. What a reader
  presses inside the row is unchanged.
- **An accessible path costs what the obstacle costs.** Nothing is added. Forced colors and high contrast draw the
  layers as before, inside the same corners.
- **No player is ever stuck.** No state is added. Reset and Back to now stay on the tag, which is now always beside the
  date.
- **A response never proves a private fact.** Nothing is sent. Every measure is the reader's own layout.
- **The fiction may lie; the log never does.** The log is untouched.
- **Weigh a design at the scale of a busy instance.** One custom property on each row and one clip on each drawn
  layer. The tag's measure reads a handful of offsets where it read rectangles.
- **KayfaBB never knows which instance it runs.** Engine: the row's shape, the mark, the rule, `CardUi.leavesRow` and
  the tag's measure. Instance: AdFlock's `ui.ts` sets `leavesRow: true`, through the `CardUi` interface. No engine file
  names a card.
- **Portable by construction.** No SQL and no vendor client.

## 4. Dropped, and open

- **The moment's chamfer.** The owner's first report put "As it landed" beside the rounded corners. In a moment the
  replayed flood covers the whole row, as it does for a live landing, and the chamfered ring is drawn around the words
  inside it. The owner considered the two options (cut everything the moment draws to the ring, or grow the ring to the
  row) and chose neither: the flood covering the row "works well enough". The ring's mask on the words is unchanged.
- **Open.** Nothing.
