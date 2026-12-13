Record, written 2026-12-12.

# The phone's HUD takes the tab, and the door loses its mark: plan

Carries out `docs/plans/2026-12-12-phone-hud-tab-design.md`. One PR from `main`, started after PR #1646 (the glass's
flat controls) has merged, since the design was settled on its faces. Its acceptance pack is
`docs/plans/2026-12-12-phone-hud-tab-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-12-phone-hud-tab-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node tools/test-e2e.mjs <spec>`). Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

The PR shows pictures taken with `npm run shots` or by hand: the phone's HUD signed in (within the cap, past it, a
card armed, at 200% text, at 320px), the hand's sheet open on a phone, and the door at 390px, 320px and 1440px.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is engine except the one string in Task 2, which is Divided World's and reaches the engine
through `FrontDoorUi.prompt.line` as it does now. No instance is named in the engine.

**Shared by the three specs.** Each opens a board story of the end-to-end build with reduced motion, at the size
given, and waits for `.kb-hud` to be visible:

- `DOOR`: `/?fixture=boards&story=boards-00-front-door--front-door`, at 1440 by 1000.
- `DOOR_PHONE`: `/?fixture=boards&story=boards-00-front-door--front-door-phone`, at 390 by 844.
- `CAP`: `/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap`, at 1440 by 1000.
- `CAP_PHONE`: `/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone`, at 390 by 844.

Boxes are `getBoundingClientRect()` in the window's pixels. `hud` is `.kb-hud`'s box; the tab's height is 24; the
window's center is its width over 2. "Inside X" for a point means `document.elementFromPoint` returns an element for
which `closest(X)` is not null. A text's own box is the union of the client rects of a `Range` over the element's
contents. A tolerance is 1px unless given.

## Task 1. The phone's HUD takes the tab

Model: sonnet

**Files:**
- `engine/ui/frame/frame.css`: the Phone board's block ("below the switch: the Phone board's HUD"). The glass's
  `border-top` and the rule that hides `.kb-hud-seam.kb-glass-seam` on the phone go; `.kb-hud-ground`'s
  `clip-path: none` on the phone goes, so `kb-glass-hud-tab` cuts it; `.kb-hud-glass`'s `overflow: clip` on the phone
  goes and the bar's own cut (`.kb-hud-bar`'s `clip-path` polygon, today under `:not([data-kb-layout='phone'])`)
  applies at every width, so a calm still stops where the glass does. The bar's grid takes the tab's row first:
  `.kb-hud-aura` in row 1 across every column, `justify-self: center`, as wide as what it holds; the avatar, the
  picker, the bell, Menu and Hand one row lower; the past-the-cap row under them. The rules for larger text
  (`[data-kb-text-size]:not([data-kb-text-size='100'])`) move each control one row lower and drop their own place for
  the aura. `.kb-hud-aura--empty` is drawn on the phone (its `display: none` goes), its sockets at 1.875rem with the
  phone's orb gap, its line still not drawn there. The header comments that say the phone is a plain band under a
  ruled seam, 124px, are rewritten to say what it is now.
- `engine/ui/orbs/Orbs.tsx`: a prop that leaves the past-the-cap note (`.kb-orbs-note`) out of what it draws, and the
  note exported as a component of its own, so the HUD can draw it elsewhere. The orbs board and the log keep the
  default.
- `engine/ui/frame/Hud.tsx`: on the Phone board the orbs' link draws no note of its own and keeps the way out in its
  name (visually hidden); the note is drawn in a row of its own after the controls, hidden from the accessibility
  tree, inside a `CalmRegion`. The measuring effect and the seam's points are unchanged: they already follow the
  aura's box at every width. The header comment's account of the phone is rewritten.
- The builder's tests: `engine/ui/frame/hud-seam.test.tsx`, `engine/ui/frame/Frame.test.tsx`,
  `engine/ui/orbs/` (the prop), and any e2e spec that reads the phone's HUD as 124px or its rows by place
  (`e2e/glass-text.spec.ts`, `e2e/a11y.spec.ts`, `e2e/onboarding-polish.spec.ts`) is brought to the new rows.

Boundary: engine/ui/frame/frame.css, engine/ui/frame/Hud.tsx, engine/ui/orbs/Orbs.tsx

Spec: `aura` is `.kb-hud-aura`'s box, `hand` is `.kb-hud-hand`'s. `--tab-b` and `--tab-c` are read from `.kb-hud`'s
inline style as numbers of pixels.

| story | what is measured | what holds |
| --- | --- | --- |
| `CAP_PHONE` | `.kb-hud-seam` | its computed `display` is not `none` |
| `CAP_PHONE` | `aura` | centered on the window's center; its top is at or below `hud`'s top; its bottom is at or above `hand`'s top |
| `CAP_PHONE` | `--tab-b`, `--tab-c` | `aura`'s left less 20 and `aura`'s right plus 20; `--tab-b` is more than 28 |
| `CAP_PHONE` | `.kb-orbs-row` and `.kb-orbs-figures` | both inside `aura`'s box; their vertical centers within 2px of each other (`[holds]`) |
| `CAP_PHONE` | the points (4, `hud` top + 8) and (386, `hud` top + 8) | not inside `.kb-hud` |
| `CAP_PHONE` | the point (195, `hud` top + 8) | inside `.kb-hud` (`[holds]`) |
| `CAP_PHONE` | the drawn element (a box taller than 4px) whose text holds `est. past the cap` | exactly one; its top is at or below `hand`'s bottom (`[holds]`) |
| `CAP_PHONE` | the same element | not inside `.kb-hud-aura` (`closest` is null), and its box does not overlap `aura`'s |
| `CAP_PHONE` | the link whose name starts `My log` | its name holds `Spend some before the settlement, or it won't fit.` (`[holds]`) |
| `CAP_PHONE` | `--kb-hud-measured` on the root | `hud`'s height, rounded up (`[holds]`) |
| `CAP_PHONE` at 320 by 700 | the page and `.kb-hud-orbs` | the scrolling element's `scrollWidth` is at most 320, and the link's box is within the window's width (`[holds]`) |
| `DOOR_PHONE` | each `.kb-hud-socket` | six, each 30 by 30 (within 0.5px) |
| `DOOR_PHONE` | `aura` | centered on the window's center; `.kb-hud-sockets`' box is inside it; `--tab-b` and `--tab-c` as above; `--tab-b` is more than 28 |
| `DOOR_PHONE` | `.kb-hud-aura-line` | not drawn (no box, or a height of 0) (`[holds]`) |
| `DOOR_PHONE` | the points (4, `hud` top + 8) and (386, `hud` top + 8) | not inside `.kb-hud` |
| `CAP` | `--tab-b`, `--tab-c`, scaled by `.kb-hud`'s `currentCSSZoom` | `aura`'s left less 20 and right plus 20, within 2px (`[holds]`) |

Acceptance: `e2e/phone-hud-tab.acceptance.spec.ts`

The owner also checks by eye: the tab and its seam on a phone, signed in and on the front door; the past-the-cap line
under the controls; a card armed; 200% text; 320px.

## Task 2. The door: no mark, no legend, a centered block and the new line

Model: sonnet

**Files:**
- `engine/ui/frame/Hud.tsx` (the signed-out plate, the `CalmRegion` with class `kb-hud-door`, and the empty aura):
  the `.kb-hud-door-mark` span and the empty aura's `.kb-hud-aura-legend` are not drawn. The comment over the empty
  aura says the legend is left out because the line under the sockets says what they are.
- `engine/ui/frame/frame.css` (the door's rules, from `.kb-hud-plate--door` to `.kb-hud-door-in`): the mark's two
  rules go. `.kb-hud-door-words` is as wide as `.kb-hud-door`, with no padding of its own, and sets
  `text-align: center`; the heading and the line take its width and set no alignment of their own. The line sets
  `text-wrap: balance`. At a desk the plate keeps its size; the heading and the line take the glass's type steps
  nearest 36px and 20px, and `.kb-hud-door` keeps at least 24px clear of the plate's slanted edges. On the phone the
  heading takes a step above today's subhead; Register and Sign in share one row (`minmax(0, 1fr) auto`), with the
  note in a row under them across both columns, centered; a lone button takes the row.
- `instances/divided-world/ui/front-door.ts`: `prompt.line` becomes
  `Divided World: a forum and a fighting game all-in-one.` The owner's words; they are not reworded.
- The builder's tests: `engine/ui/frame/Frame.test.tsx` (the signed-out HUD), and the closed and open registration
  modes' rows there, which no story shows.

Boundary: engine/ui/frame/frame.css, engine/ui/frame/Hud.tsx, instances/divided-world/ui/front-door.ts

Spec: `title` is `.kb-hud-door-title`, `line` is `.kb-hud-door-line`, `join` is `.kb-hud-door-join`, `signIn` is
`.kb-hud-door-in`, `note` is `.kb-hud-door-note`, `words` is `.kb-hud-door-words`.

| story | what is measured | what holds |
| --- | --- | --- |
| `DOOR`, `DOOR_PHONE` | `.kb-hud-door-mark` | none in the document |
| `DOOR`, `DOOR_PHONE` | `.kb-hud-aura--empty` | holds no `.kb-hud-aura-legend`, and its text does not hold `Aura` as a word of its own before the sockets |
| `CAP` | `.kb-hud-aura-legend` | drawn, its text starting `Aura` (`[holds]`) |
| `DOOR`, `DOOR_PHONE` | `line`'s text | `Divided World: a forum and a fighting game all-in-one.` |
| `DOOR`, `DOOR_PHONE` | `title`'s text | `Who will you play?` (`[holds]`) |
| `DOOR`, `DOOR_PHONE` | `words`, `title`, `line` | `words`' computed `text-align` is `center`, and so are `title`'s and `line`'s; `title`'s and `line`'s boxes are each as wide as `words`' content box |
| `DOOR`, `DOOR_PHONE` | `title`'s own text box, and `line`'s | each centered on `words`' center |
| `DOOR_PHONE` | `words` | its left is at most 17 and its right at least 373; its center is the window's center |
| `DOOR_PHONE` | the order down the sheet | `.kb-hud-sockets`' bottom, `title`'s top, `line`'s top, `join`'s top: each at or below the one before |
| `DOOR_PHONE` | `join`, `signIn` | their vertical centers within 1px; `join` is left of `signIn` (its center's x is less) and wider |
| `DOOR_PHONE` | `note` | its top is at or below `join`'s bottom less 1; its computed `text-align` is `center` |
| `DOOR_PHONE` | `line`'s text | on one line (one distinct top among its client rects) |
| `DOOR_PHONE` at 320 by 700 | `line`'s text | on two lines, the shorter at least 60% of the longer; the scrolling element's `scrollWidth` is at most 320 (`[holds]`) |
| `DOOR` | `title`'s text | on one line (`[holds]`) |
| `DOOR` | `title`'s computed `font-size` | at least 1.6 times `line`'s and at most twice it (the design's 36px over 20px is 1.8) |
| `DOOR` | `hud` | 212px tall (`[holds]`) |
| `DOOR` | `.kb-hud-door`'s box | inside `.kb-hud-plate--door > .kb-hud-plate-in`'s box (`[holds]`) |

Acceptance: `e2e/phone-hud-tab-door.acceptance.spec.ts`

The owner also checks by eye: the door at a desk (the heading's size against the line, the room at the plate's
slanted edges), and on a phone at 390px and 320px.

## Task 3. The hand's sheet meets the shoulders

Model: sonnet

**Files:**
- `engine/ui/frame/frame.css` ("the Phone board's sheet"): `.kb-hand-drawer.kb-glass-pane`'s `bottom` is the HUD's
  measured height less the tab's 24px; its `max-height` is still measured from the HUD's measured height. Its foot is
  cut along the tab's outline (a `clip-path` from `--tab-a` to `--tab-d`, mirrored: the sheet keeps the two shoulders
  and gives up the tab), and it pads its foot by the tab's height plus `--kb-glass-space-m`, so what it holds ends
  that far above the tab's top. `.kb-hand-vending` keeps its side margins. The comment says why.
- `engine/ui/frame/Hud.tsx`: the tab's four points (`tabVars`) are set on the drawer as well as on the HUD, since the
  drawer is a sibling of the HUD's section and inherits nothing from it.
- The builder's tests: `engine/ui/frame/hand-modal.test.tsx` (the points on the drawer).

Boundary: engine/ui/frame/frame.css, engine/ui/frame/Hud.tsx

Spec: `CAP_PHONE`. The Hand button (`.kb-hud-hand`) is pressed and `.kb-hand-drawer` is waited for until visible.
`sheet` is `.kb-hand-drawer`'s box, `hud` is measured while the sheet is open.

| what is measured | what holds |
| --- | --- |
| `sheet`'s bottom | `hud`'s top plus 24 |
| the points (4, `hud` top + 8) and (386, `hud` top + 8) | inside `.kb-hand-drawer` |
| the point (195, `hud` top + 8) | inside `.kb-hud` and not inside `.kb-hand-drawer` (`[holds]`) |
| `.kb-hand-vending`'s bottom | at or above `hud`'s top less 16 (within 0.5px) |
| `sheet`'s top | at or below 47 (`[holds]`) |
| after Escape | `.kb-hand-drawer` is hidden and `.kb-hud-hand` has focus (`[holds]`) |

Acceptance: `e2e/phone-hud-tab-hand.acceptance.spec.ts`

The owner also checks by eye: the sheet open on a phone, with the tab in front of its foot and room under the Vending
Machine button; the same with no Vending Machine button.

## Review focus

- Presses on the shoulders: the two transparent strips pass a press to the page under them. Check nothing a reader
  needs (a post's last control, the new-posts bar, a tip, a toast) can come to rest under the tab's flanks where it
  looks clear and is covered, or under the band where it looked clear before.
- The hand open: the faded, inert tab stands in front of the sheet's foot. Check a press on it closes the hand as a
  press on the HUD's other faded parts does, that the swallowed click still holds, and that the cut sheet's scroll at
  large text does not carry its parts under the tab.
- The past-the-cap line drawn outside the link: a screen reader hears it once, in the link's name, and never twice;
  the drawn copy is not focusable and is not announced.
- The bar's cut on the phone: a calm's feather, the focus rings of the controls in the row under the tab, and the
  avatar that "stands above its neighbors" are not clipped by the polygon the bar now takes at every width.
- Widths between the phone and the scaled desk layout, 320px, and 200% text: the tab's points leave the window
  cleanly (a cut corner, then a straight edge) and nothing overflows across.
- Everything that stands on `--kb-hud-measured` (toasts, captions, tips, the thread's new-posts bar, the page's foot)
  after the height grew by the tab.
