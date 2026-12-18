Record, written 2026-12-18.

# A row's layers follow the frame's corners: plan

This carries out `docs/plans/2026-12-18-row-corners-design.md`. It is one PR, started from `main` at a00f5295 or later.
The acceptance pack is `docs/plans/2026-12-18-row-corners-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-row-corners-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task and put the tail in the PR.
No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape, so this is one release.

**The layers.** Engine: `engine/ui/thread/`, `engine/ui/cards/`. One instance line: AdFlock's `ui.ts` sets the new
`CardUi.leavesRow`, the interface that carries it into the engine. No engine file names a card.

**The masks.** Nothing is sent. Every measure is of the reader's own layout.

**Ways out.** No state is added. A landing, a cover, a fill and a moment end as they do now.

## Task 1. The row publishes its corners, and its layers take them

Model: sonnet

**Files:**

- `engine/ui/thread/thread.css`, in "The frame's corners":
  - A rule for every row, `[data-kb-post-row]`: `--kb-row-corner-tl`, `--kb-row-corner-tr`, `--kb-row-corner-br` and
    `--kb-row-corner-bl`, each `0px`; `border-radius` from the four in that order; and
    `--kb-row-clip: inset(0 round var(--kb-row-corner-tl) var(--kb-row-corner-tr) var(--kb-row-corner-br) var(--kb-row-corner-bl))`.
  - The two rules that round the row grid today (`.kb-acts > .kb-act:first-child > .kb-act-grid` and
    `:last-child`) set the corner properties instead of `border-radius`, with the same values
    (`--kb-acts-corner-left` on the left, `--kb-acts-corner` on the right). The phone block's rule that rounds the
    first post's grid under the hidden head does the same.
  - The section's opening comment says the row publishes its corners for the layers drawn over it, and names
    `--kb-row-clip` and `data-kb-row-layer`.
- `engine/ui/thread/fold.css`:
  - The open fold's rules that square the first post's grid (`... > .kb-fold-bar ~ .kb-act-grid`, at both widths) set
    `--kb-row-corner-tl` and `--kb-row-corner-tr` to `0px` on the grid. Their cells keep `border-radius: 0` as now.
  - One rule for every layer over a row: `[data-kb-post-row]:has(> [data-kb-row-layer])` is positioned, and
    `[data-kb-post-row] > [data-kb-row-layer]:not([data-kb-leaves]) { clip-path: var(--kb-row-clip); }`. Its comment
    says why the thrown card's layer and a `leavesRow` card's layer are not clipped.
  - The two `:has(> .kb-row-cover)` and `:has(> .kb-row-layer)` position rules are removed, now that the marked rule
    positions the row.
- `engine/ui/cards/landing.css`: the `:has(> .kb-landing-flood)` position rule is removed (the flood is marked). The
  header says the flood takes the row's corners and the card's layer does not.
- `engine/ui/thread/cover.tsx` (`useRowCovering`'s `host`): the `div.kb-row-cover` carries `data-kb-row-layer=""`,
  and `data-kb-leaves=""` when the drawn card's `CardUi.leavesRow` is true.
- `engine/ui/thread/fill.tsx` (`useRowFilling`'s `layers`): each `div.kb-row-layer` carries `data-kb-row-layer=""`,
  and `data-kb-leaves=""` when its card's `leavesRow` is true.
- `engine/ui/cards/Landing.tsx`: the flood's `div.kb-landing-flood` carries `data-kb-row-layer=""`. The card's layer
  does not. The header's "Where the flood is drawn" paragraph says the flood is cut to the row's corners.
- `engine/ui/cards/types.ts` (`CardUi`): `readonly leavesRow?: true`, documented as: the card's effect is drawn past
  the row's edge on purpose, so its row layer or cover is not cut to the row's corners, and it draws its own edge.
  It means nothing on a card that neither `fillsRow` nor `coversRow`. `rowOrderProblems` (`engine/ui/tips/problems.ts`)
  refuses `leavesRow` on such a card, beside its refusal of `fillsRow` with `coversRow`.
- `instances/divided-world/ui/cards/adflock/ui.ts`: `leavesRow: true`, with a comment: the windows hang
  `adFlock.overhang` past the row (`ui/adflock/Effect.tsx`).
- `e2e/theme-shape.spec.ts`: its frame-corner comment says the row's corners are now properties of the row as well,
  and the cases read the grid's computed `border-radius` as before.
- The builder's own tests:
  - `engine/ui/thread/cover.test.tsx` and `engine/ui/cards/Landing.test.tsx` (or the fill's test file): the host,
    the layer and the flood carry `data-kb-row-layer`; a `leavesRow` card's host carries `data-kb-leaves`; the
    thrown card's layer carries neither.
  - The `rowOrderProblems` refusal of `leavesRow` alone.

Boundary: engine/ui/thread/thread.css, engine/ui/thread/fold.css, engine/ui/cards/landing.css, engine/ui/cards/Landing.board.stories.tsx, instances/divided-world/ui/OriginEffects.board.stories.tsx

Spec:

The row's shape, read in a browser from the engine's own sheets (`engine/ui/tokens.css`, `engine/ui/base.css`,
`engine/ui/thread/thread.css`, `engine/ui/thread/fold.css`, `engine/ui/cards/landing.css`, with their `@import`s
removed), with `:root{--kb-radius:8px}` (an inner corner of 7px) or with no radius. The markup is a thread frame as
`e2e/theme-shape.spec.ts` builds it: `<div class="kb-acts">` holding `<article class="kb-act" ...>` posts, each with a
`<div class="kb-act-grid" data-kb-post-row>` row whose cells are `.kb-postbit`, `.kb-act-meta`, `.kb-act-main`,
`.kb-act-foot` and `.kb-act-panels`, and on a phone (390px wide) a `.kb-acts-head` first. A layer is a child of the
row, `<div data-kb-row-layer style="inset:0; z-index:50; pointer-events:auto; background:#f0f">`, given
`position:absolute` by the test or by its class (`kb-row-cover`, `kb-row-layer`, `kb-landing-flood`). The test makes
the row `position: relative` itself, so the table holds the clip and not the row's positioning. A point `(w − 1, …)`
is one pixel in from the padding box's right edge.

| Case | Point probed, from the row's padding box | `document.elementFromPoint` there is the layer |
| --- | --- | --- |
| 8px, last post side by side, bottom left | (1, h − 1) | no |
| 8px, last post side by side, bottom left | (4, h − 4) | yes |
| 8px, last post side by side, bottom right | (w − 1, h − 1) | no |
| 8px, first post side by side (no head), top left and top right | (1, 1) and (w − 1, 1) | no |
| 8px, first post, bottom left (not a frame corner) | (1, h − 1) | yes |
| 8px, a phone with the head, first post, top left | (1, 1) | no |
| 8px, an open fold on the first post (the bar takes the corners) | (1, 1) on the grid | yes |
| 8px, a nested reply last (`data-kb-under`) | (1, h − 1) and (w − 1, h − 1) | yes, and no |
| 8px, last post, the layer also carries `data-kb-leaves` | (1, h − 1) | yes |
| no radius, last post | (1, h − 1) | yes |
| 8px, last post, the layer is `div.kb-row-cover`, `div.kb-row-layer` or `div.kb-landing-flood`, marked, no inline position | (1, h − 1) and (4, h − 4) | no, and yes |

`w` and `h` are the row's `clientWidth` and `clientHeight`; the point is the row's padding box's top left plus the
offset. The row's computed `--kb-row-clip` is `inset(0px round …)` with the four corners (the test may read it, but the
table is the contract).

The engine's layers carry the mark, read in the stories (`/?fixture=boards&story=…`):

| Story | While or after | Element | Has `data-kb-row-layer` | Has `data-kb-leaves` |
| --- | --- | --- | --- | --- |
| `boards-35-landing--curtains` | the landing is over | `[data-kb-post-row] > .kb-row-cover` | yes | no |
| `boards-35-landing--hot-box` | the landing is over | `[data-kb-post-row] > .kb-row-layer` | yes | no |
| `boards-35-landing--salty` | while the flood is up (seen by a `MutationObserver` added before the page loads) | `[data-kb-post-row] > .kb-landing-flood` | yes | no |
| `boards-35-landing--salty` | while the card's layer is up | `[data-kb-post-row] > .kb-landing-layer` | no | no |
| `boards-26-origin-effects--ad-flock` | the box is drawn | `.kb-origin-row > .kb-row-layer` | yes | yes |

Acceptance: `e2e/row-corners.acceptance.spec.ts`, `e2e/row-layers.acceptance.spec.ts`

## Task 2. The moment's tag is placed in layout space

Model: sonnet

**Files:**

- `engine/ui/cards/body.ts`: a new exported `layoutOffset(el: HTMLElement): { readonly left: number; readonly top: number }`,
  the element's border box's top left corner in layout space: the sum of `offsetLeft` and `offsetTop` up its
  `offsetParent` chain, plus each `offsetParent`'s `clientLeft` and `clientTop`, to the end of the chain. It ignores
  every transform and translation and every scroll position. Its comment says it is for placing one box against
  another whose ancestors may be moved (a shake, an effect's transform), and that two boxes compared with it must sit
  in the same scrolling boxes.
- `engine/ui/cards/Moment.tsx` (`useRing`'s `measure`): the tag's `left`, `maxWidth` and `top` are worked out from
  `layoutOffset` of the moment (`el`), the body, the date (or the bar) and the bar's other items, and their
  `offsetWidth`, in place of `getBoundingClientRect`. The ring's placement and the words' clip are unchanged
  (both are measured within the area, where a shake cancels). The comment above the tag's lines says why: the date is
  outside the content area and the moment inside it, and the landing's shake moves only the area (`Landing.tsx`,
  "Why the shake takes `translate`").
- The builder's own tests: `engine/ui/cards/body.test.ts` for `layoutOffset` on a hand-made chain (jsdom has no layout,
  so the offsets are defined on the elements), and the red run of the acceptance spec on the base.

Boundary: engine/ui/cards/Moment.tsx, instances/divided-world/ui/whoops/Lens.board.stories.tsx

Spec:

In the stories `boards-01-lens--washed-clean-as-it-landed` (1440 × 1120) and
`boards-01-lens--washed-clean-as-it-landed-phone` (390 × 844), post `#post-41` shows Whoops!'s moment with its tag hung
on the date bar: `#post-41 .kb-moment-tag[data-kb-hung]`, beside `#post-41 .kb-act-meta > time`.

| Case | Expected |
| --- | --- |
| At rest, once the page is up and the moment's replayed landing is over (no `.kb-landing-layer` or `.kb-landing-flood`) | the tag's `getBoundingClientRect().left` equals the date's, within 0.5px |
| The content area given `translate: -6px 0` by the test, then the viewport made 1px wider and back (so every observer measures again), then the translate removed and one frame waited | the tag's left equals the date's, within 0.5px |
| As the case above, with `transform: translateX(-6px)` on the content area | the same |

The last two cases fail on the base: a measure taken while the area is moved puts the area's offset into the tag's
place, and the tag keeps it after the area is back. They move the area themselves rather than wait for the landing's
shake, because whether a render falls inside the 220ms shake is a matter of timing (the design's section 2.1 shows one
that did; the red run of a Reset-and-sample case passed on the base once in two stories).

Acceptance: `e2e/moment-tag-shake.acceptance.spec.ts`

## Task 3. Seen in the themes

Model: inline

No code. The builder takes the screenshots below in the PR's description, at a device scale factor of 2.

Acceptance: by eye: in Minimal Green (`?theme=minimal-green` while signed out, or the theme picker), on a thread whose
first and last posts are in view:

- The `Boards/35 Landing` stories `Salty`, `HotBox` and `Curtains`, with the landing post made the last one (or a
  thread whose last post takes a play): while the flood is shut, its bottom corners follow the frame's curve, and no
  colored corner shows outside the frame. The same for Hot Box's smoke and the curtain, shut, after the landing.
- AdFlock on the last post: its windows still hang past the row's edge, corners included.
- The thrown card still comes in from outside the frame and falls out through its foot.
- In the House theme (square corners) nothing changes.
- "As it landed" on a post (Whoops!'s Lens, As it landed, then Reset): through the landing the tag stays on the post's
  date, and shakes with the words for a moment when the card hits, and is back on the date at once.

## Review focus

- A full-row layer an instance draws without the engine's host (a card that appends its own absolute child to the
  row) is not marked and stays square. The engine's three hosts are the only full-row children today; the reviewer
  checks `instances/` for any other child of `[data-kb-post-row]`.
- `clip-path` on the cover host also cuts hit testing at the frame's corners: check that no control a card's Cover
  draws sits in a corner (It's Curtains' button is the whole box; Tune It Out's dials sit on the right edge, away from
  the corners by their plate's margin).
- `layoutOffset` walks to the end of the `offsetParent` chain. A `position: fixed` ancestor ends the chain early for
  both the tag's boxes and the date's alike only when both are inside it: check that the moment over a post never has
  one inside a fixed box and the other outside (Stick Around's lifted view moves the words; the tag is not hung there,
  `bar` is null).
- The fold's `overflow: hidden` while it moves already cuts the row: a layer clipped by both is cut twice to the same
  curve, which is harmless, but check the fold's motion in Minimal Green on an end post with Hot Box on it.
