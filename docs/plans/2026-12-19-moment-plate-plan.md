Record, written 2026-12-19.

# As it landed: a plate and a ring around the whole row (plan)

Carries out `docs/plans/2026-12-19-moment-plate-design.md` (issue #2002). Five PRs from `main`. Its acceptance pack is
`docs/plans/2026-12-19-moment-plate-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-moment-plate-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the
tails in the PR, and the PR's e2e specs with `node tools/test-e2e.mjs <spec> --trace off`. No database, bucket or
connector is touched.

Flags: moment-plate

**What the flag covers.** `moment-plate` is an engine flag (`engine/flags.ts`, `engineFlags`), read as
`engineFlags.lit('moment-plate', WHERE)` (`engine/ui/where.ts`). Dark, a moment is framed as it is on main today: the
chamfered ring on the content area, the tag, the strip, the clip. Lit, it is framed as the design says. PR 1 (the
Lens's loader) reads no flag and is live when it merges. PR 2 adds the plate's parts, which nothing draws. PR 3 adds
the flag and draws the plate in a thread, with the inert foot and its way out (Back to now) together. PR 4 does the
ORIGIN boxes and Stick Around's view. PR 5 lifts the flag and deletes the old frame. Between PR 3 and PR 5 a lit build
shows the old frame in the places PR 4 has not reached yet; each still has its Reset and Back to now, so no cut
separates a state from its way out.

**Release order.** No migration, function or setting: one release per PR, in any order the `after` lines allow.

**The layers.** Engine: `engine/ui/cards/` (the frame, the plate, the Lens), `engine/ui/thread/` (the post row),
`engine/ui/spin/` (the ORIGIN box), `engine/flags.ts`. Divided World: Stick Around's view and hold ring
(`instances/divided-world/ui/stick-around/`) and the stories. The interface between them is the engine's
`MomentSlotCtx` (Task 2): a place that shows a post in a bordered box gives the element the plate is drawn into and the
element the ring surrounds, and the engine marks that framed element with `data-kb-moment`, which the instance's hold
ring reads. No engine file names a card.

**The masks.** Nothing is read, sent, broadcast or timed that is not today. The plate's words are computed from the
moment already read for the page; the lines moved to the Lens are the strip's own (`momentParts`), which name cards
and characters as the strip did and never a player.

**Ways out.** One state is added: a post's foot is inert while a moment shows over it. It ends on Back to now (on the
plate, which is outside the row and so outside every row cover), on As it landed pressed again, and on the Lens
closing (Esc), all on the screen where it shows. Tasks 3 and 4 build the state and these together.

**World.** The plate and the ring are glass (`docs/plans/2026-10-29-two-worlds-design.md`;
`docs/research/2026-12-03-glass-language/glass-look.html`): the glass's ground, text and body face, plain words, never
in character, the one color the play's ink (`inkOf`) or its card's alignment's. The pictures the owner chose from are
in `docs/plans/2026-12-19-moment-plate-pictures/`.

**Copy.** The plate: the frame's label ("As it landed", "As it was spun", "The present"), the time, "Reset", "Back to
now" or "Back to the rewind", and "Nothing you do here is saved." The Lens, under the pressed As it landed: the
strip's lines as they read today (what became of the play with its full stop, "Also on the post then: …", "What else
was on the post then wasn't recorded.").

## Task 1. The Lens's actions load with the loader alone

Model: sonnet
PR: 1, after none

**Files:**

- `engine/ui/cards/Lens.tsx` (`AsItLanded`, `TakeBack`): the tile always holds its label and a `Spinner`, stacked in
  one cell, as `GlassButton` does (`engine/ui/glass/Button.tsx`); `aria-busy` is as today.
- `engine/ui/cards/lens.css` (the rule at `.kb-lens-action[aria-busy='true']`, "its spinner stands beside its label"):
  replaced by the stack. At rest the label shows and the loader is hidden and still; busy, the label is hidden with its
  width kept and the loader shows, centered; the cursor is `progress`; the fade is the glass button's
  (`engine/ui/glass/parts.css`, `.kb-glass-button .kb-glass-label` and the rules after it), with its reduced-motion
  rule. `.kb-lens-tab`'s loader is left as it is.
- `instances/divided-world/ui/whoops/Lens.board.stories.tsx`: a story `AsItLandedLoading` (id
  `boards-01-lens--as-it-landed-loading`), `LensWhoopsWho`'s world with the top play's As it landed pressed and its
  moment's read never answering, so the tile stays busy. Its line in the file's header comment.
- The builder's own tests: in `engine/ui/cards/lens.test.tsx`, a busy As it landed and a busy Take back each hold a
  label and a loader in one stack, and neither tile has a loader's sibling text node.

Boundary: instances/divided-world/ui/whoops/Lens.board.stories.tsx, engine/ui/cards/Lens.tsx

Spec:

Story `boards-01-lens--as-it-landed-loading` at 1440 × 1120 (`/?fixture=boards&story=<id>`): post #41's Lens is open
on Whoops!, and in the first `.kb-lens-row` the button named "As it landed" has `aria-busy="true"` and stays so.

| Case | Expected |
| --- | --- |
| The busy tile's height | equals the height of the "Spin thread" tile in the same row, within 0.5px (one line) |
| The busy tile's width | equals the width of the "As it landed" tile in the second `.kb-lens-row`, which is at rest, within 0.5px |
| Its `.kb-kit-tile-label` | computed `opacity` is `0` once 400ms have passed; its box still has a width above 0 |
| Its `.kb-spinner` | is visible (computed `opacity` `1`), and its horizontal center is within 1px of the label's horizontal center |
| `[holds]` The tile at rest in the second row | its label's computed `opacity` is `1` |

The first four fail on the base, where the story does not exist. The last is read in
`boards-01-lens--lens-whoops-who`, which exists on the base, in its second row. "Once 400ms have passed" is counted
from the tile turning busy.

Acceptance: `e2e/lens-action-loader.acceptance.spec.ts`, and by eye: the owner opens the story and sees one line, no
jump in the row, and the loader centered.

## Task 2. The plate and the slot a place gives it

Model: sonnet
PR: 2, after none

**Files:**

- `engine/ui/cards/MomentPlate.tsx` (new) and `engine/ui/cards/moment-plate.css` (new, `/* world: glass */`): the
  plate, as the Spec gives it. One line on a desktop; it wraps on a phone, the note last and to the right where there
  is room. Ground `--kb-glass-ground`, text `--kb-glass-text`, the glass's body face at the label size, the label in
  the strong weight, the time and the note quieter, Reset and the back button underlined links as `.kb-moment-reset`
  and `.kb-moment-back` are today (`engine/ui/cards/moment.css`), an edge in `--kb-moment-ink` on the side that meets
  the row. `position: relative` and a level above the row's layers and the landing's (`engine/ui/thread/fold.css`,
  `engine/ui/cards/landing.css`), so nothing a moment draws takes a press from it.
- `engine/ui/cards/moment-slot.tsx` (new): `MomentSlotCtx`, a context of
  `{ plate: HTMLElement | null; frame: HTMLElement | null; keep: boolean } | null`. `plate` is the element a place
  wants the plate portaled into, `frame` the bordered box the ring surrounds, `keep` whether the page is what scrolls
  there. Its header comment says what a place that shows a post in a bordered box owes a moment (the design's
  section 2.6).
- `engine/ui/cards/moment-plate.css` also holds the ring, `.kb-moment-edge`: an `aria-hidden` layer that takes no
  pointer, a 2px solid line in `--kb-moment-ink` standing 2px outside its box, with a 2px line of the glass's ground
  between; `CanvasText` in forced colors; it takes its box's corner radii.
- A story for the owner, `engine/ui/cards/MomentPlate.stories.tsx`: the plate alone, as a moment's, a spin's and the
  present's, at a desktop's width and a phone's.
- The builder's own tests: `engine/ui/cards/MomentPlate.test.tsx`.

Boundary: engine/ui/cards/MomentPlate.tsx, engine/ui/thread/lines.tsx

Spec:

```ts
// engine/ui/cards/MomentPlate.tsx
export function MomentPlate(props: {
  /** "As it landed", "As it was spun" or "The present". */
  readonly label: string;
  /** The moment's time, ISO; left out where it is not known or the frame names none. */
  readonly at?: string | undefined;
  /** Said after the label where the moment is not read: "Loading the moment…", "The moment did not load." */
  readonly status?: string | null;
  readonly reset?: (() => void) | undefined;
  /** Given the pressed button, so the caller can keep focus. */
  readonly back?: ((from: HTMLElement) => void) | undefined;
  /** Default "Back to now". */
  readonly backLabel?: string;
  /** Whether it says "Nothing you do here is saved." Default false. */
  readonly note?: boolean;
  /** How many times the moment has been reset while shown. Default 0. */
  readonly run?: number;
  /** The play's ink, set as `--kb-moment-ink` on the plate. */
  readonly ink?: string | undefined;
  /** Scroll the page by the plate's height as it comes and goes. Default false. */
  readonly keep?: boolean;
}): React.ReactElement;
```

What it renders (`when` is `engine/ui/thread/lines.tsx`'s):

| Part | Rendered |
| --- | --- |
| Root | one `div.kb-moment-plate` with `role="group"` and `aria-label` `label` alone, or `` `${label}, ${when(at)}` `` with `at` |
| Label | the text `label`, in an element with class `kb-moment-plate-label` |
| Time | with `at`: a `<time>` with `dateTime={at}` and the text `when(at)`; without, no `<time>` |
| Status | with a non-null `status`: that text; else nothing |
| Reset | with `reset`: a `button` named "Reset"; a press focuses the button, then calls `reset` once |
| Back | with `back`: a `button` named `backLabel`; a press calls `back` once with that button |
| Note | with `note`: a `p` whose text is exactly `Nothing you do here is saved.`; else none |
| Said | one element with `role="status"` and class `kb-visually-hidden`: empty at `run` 0; "As it landed again." at an odd `run`; "As it landed again." followed by one no-break space (U+00A0) at an even `run` above 0 |
| Ink | with `ink`: the root's inline `--kb-moment-ink` is `ink` |
| Order | in the document: label, time, status, Reset, back, note |

Invariants:

- With no `reset` there is no button named "Reset"; with no `back`, no second button.
- `keep`, at mount, where the root's `offsetHeight` is `h > 0`: `window.scrollBy` is called once with
  `{ top: h, behavior: 'instant' }`. At unmount: once with `{ top: -h, behavior: 'instant' }`, `h` the last height it
  scrolled for. With `keep` false, or `h` 0, `window.scrollBy` is never called.
- Rerendering with a new `run` or `status` does not call `window.scrollBy`.

- It renders with no `MomentSlotCtx` given, and where `ResizeObserver` is not defined.
- The said line is "As it landed again." whatever `label` is.

(jsdom has no layout: the acceptance test defines `offsetHeight` on `HTMLElement.prototype` and spies on
`window.scrollBy`. A change of height while mounted is scrolled for by its difference; that is the builder's test,
with a `ResizeObserver` stand-in.)

Acceptance: `engine/ui/cards/MomentPlate.acceptance.test.tsx`

## Task 3. A moment in a thread wears the plate

Model: sonnet
PR: 3, after 2

**Files:**

- `engine/flags.ts`: `engineFlags = flags({ 'moment-plate': { plan: 'docs/plans/2026-12-19-moment-plate-plan.md' } })`.
- `engine/ui/where.ts`: `WHERE` reads the mode as the literal `import.meta.env?.MODE` (and `PROD` likewise), handed to
  `whereOf` as an object it builds, or `undefined` where there is no `import.meta.env`. Today it reads the whole
  `import.meta.env` through a cast, which Vite fixes when it transforms the file, so a test cannot see the module as a
  deployed build does (`vi.stubEnv('MODE', 'production')` leaves `WHERE` `'dev'`; the literal form follows it). This
  is the first flag read in the web build, and Task 5's test needs it. `whereOf` and its table in
  `engine/ui/where.test.ts` are unchanged; a new case there stubs the mode, resets the modules and reads `WHERE`
  `'deployed'`.
- `engine/ui/cards/Moment.tsx` (`MomentFrame`, `useRing`, `MomentView`): where the flag is lit and a `MomentSlotCtx`
  is given, the frame draws no `.kb-moment-ring`, no `.kb-moment-tag` and no list; sets no `data-kb-clipped` on the
  words and no `data-kb-moment-clipped` on the body; portals a `MomentPlate` into the slot's `plate` (label, `at`,
  status, Reset, back with `backToNow`'s focus, `note` unless `bare`, `run`, ink, the slot's `keep`); and, while it is
  mounted, sets `data-kb-moment` on the slot's `frame` (`moment`, or `present` for the `bare` frame) and
  `--kb-moment-ink` beside it, and takes both off when it goes. `.kb-moment` keeps `tabIndex={-1}` and drops
  `role="group"` and its label: the plate is the group. Where the flag is dark, or no slot is given, it is as on main.
- `engine/ui/thread/Post.tsx`: the post gives the slot. A `div.kb-moment-plate-slot` in the article, before the row
  and its fold bar (through `FoldedRow`'s `before`, `engine/ui/thread/fold.tsx`), empty and of no height when no
  moment shows; `frame` is the article; `keep` true. A `.kb-moment-edge` (Task 2) in the article whose box is the
  plate's slot and the row together, drawn only under `article[data-kb-moment]`: its top is the slot's top, not the
  article's (the article's top is the spacer between posts, `.kb-act + .kb-act` in `engine/ui/thread/thread.css`). The
  first post's plate takes the row's top corners (`--kb-row-corner-*`) and the row squares its own while the plate is
  on.
- `engine/ui/thread/Post.tsx` (`Actions`) and `engine/ui/thread/thread.css`: while `momentHere` and the flag is lit,
  `footer.kb-act-foot` and `div.kb-act-panels` are `inert` and carry `data-kb-unavailable`, drawn at reduced opacity.
  Not for the present's frame.
- `engine/ui/cards/Effects.tsx` (the present's `MomentFrame`, the `MomentView` beside it): unchanged calls; the slot
  reaches them by context.
- `engine/ui/cards/Lens.tsx` (`AsItLanded`) and `engine/ui/cards/lens.css`: where the flag is lit, under the pressed
  tile of a play whose moment is read, the lines `momentParts` gives (`engine/ui/cards/Effects.tsx`): `own` with its
  full stop, "Also on the post then: " and `named` joined by ", ", and "What else was on the post then wasn't
  recorded." where the moment was not recorded; each a `p.kb-lens-note` inside one `div.kb-lens-then`, which spans
  the row's foot. None of them where there is nothing to say. `momentParts` and what it needs move to a module of
  their own if the import would otherwise turn in a circle.
- `instances/divided-world/ui/stick-around/hold.css`: the hold's ring (the two rules on
  `article:has(> .kb-act-grid > .kb-act-main .kb-hold)`) does not apply to `article[data-kb-moment]`.
- Amendments, in this PR, which then waits on the owner:
  - `docs/plans/2026-12-18-row-corners-acceptance/amendments/01-moment-tag-shake.acceptance.spec.ts`, empty, with
    `e2e/moment-tag-shake.acceptance.spec.ts` deleted, and the README line
    `01 e2e/moment-tag-shake.acceptance.spec.ts (Task 2): removed; the tag it places is gone (docs/plans/2026-12-19-moment-plate-plan.md, Task 3)`.
  - `docs/plans/2026-12-18-front-door-moments-acceptance/amendments/01-FrontDoor.moments.acceptance.test.tsx`: the
    laid test with one change, in `landed`: it waits for the group named `/^As it landed/` as now, then returns
    `article(n)`. The group is the plate, which holds the label and the two buttons, and the post's words and effects
    are in the post. The README line says so and cites this task.
- The builder's own tests, rewritten for the lit frame: `engine/ui/cards/moment.test.tsx`,
  `engine/ui/cards/lens.test.tsx` (the lines under the tile, from the fixture that reads "Also on the post then:
  Slabby" today), `engine/ui/thread/row.test.tsx`; and `e2e/moment.spec.ts`, `e2e/its-curtains.spec.ts` (the moment
  case finds Back to now with the curtain shut), with `e2e/moment-tag-place.spec.ts` deleted.

Boundary: instances/divided-world/ui/whoops/Lens.board.stories.tsx, instances/divided-world/ui/its-curtains/ItsCurtains.board.stories.tsx, instances/divided-world/ui/time-machine/TimeMachine.board.stories.tsx, engine/ui/thread/Post.tsx, engine/ui/cards/Moment.tsx

Spec:

Stories are opened as `/?fixture=boards&story=<id>` at 1440 × 1120 unless a case says a phone (390 × 844). "The row" is
the post's `[data-kb-post-row]`, "the plate" its `.kb-moment-plate`, "the edge" its `.kb-moment-edge`. Each case waits
for the fonts and for the replayed landing to end (no `.kb-landing-layer` or `.kb-landing-flood`).

**W. `boards-01-lens--washed-clean-as-it-landed` and its `-phone` twin: `#post-41` shows Whoops!'s moment.**

| Case | Expected |
| --- | --- |
| W1 The plate | visible in `#post-41`; `role="group"`, its name starts "As it landed"; it holds buttons "Reset" and "Back to now" and the text "Nothing you do here is saved." |
| W2 Its place | it is not inside the row; its bottom edge is the row's top edge, and its left and right edges are the row's, each within 1px |
| W3 The old frame | `#post-41` holds no `.kb-moment-ring`, no `.kb-moment-tag`, no `.kb-moment-list`; `.kb-act-meta > time` is visible and the element at its center is the `time` or inside it |
| W4 The edge | `#post-41` has `data-kb-moment="moment"`; the edge's box is the plate and the row together (top the plate's top; left, right and bottom the row's), within 1px; its computed `pointer-events` is `none` |
| W5 The hold's ring | `#post-41`'s computed `box-shadow` is `none` (the story's post is held by Stick Around); after Back to now it is not `none` |
| W6 The foot | `#post-41 .kb-act-foot` has the `inert` attribute and a computed `opacity` below 1; after Back to now it has neither |
| W7 No mask | `#post-41 .kb-moment-body`'s computed `clip-path` is `none`, and the content area has no `data-kb-moment-clipped` |
| W8 Desktop only: the page does not jump | with the page scrolled so that it has moved at least the plate's height, the row's `getBoundingClientRect().top` is the same, within 1px, before and after Back to now; and the same before and after As it landed is pressed again in the Lens (measured once the plate is back) |
| `[holds]` W9 Reset | after Reset, `#post-41 .kb-moment` is still there |

**C. `boards-28-it-s-curtains--one-shut`: the curtained post (`article:has(.dw-curtain-button)`, marked by the test
before it opens anything).** The test opens the curtain (a click on `.dw-curtain-button`), waits for `.kb-row-cover`
to go, opens the post's It's Curtains mark, and presses As it landed in the Lens (opening the plays' fold first where
the tile is not visible), as `e2e/its-curtains.spec.ts` does. The moment's curtain is then shut over the row.

| Case | Expected |
| --- | --- |
| C1 | the row holds one `.kb-row-cover`, and the plate is visible |
| C2 | the element at the center of the plate's "Back to now" is that button, and no ancestor of it is `inert` |
| C3 | a click on it ends the moment: the post holds no `.kb-moment` and no plate |

**P. `boards-34-time-machine--played`.** The test opens the first `.kb-mark`'s Lens and presses the button whose name
matches `/present/i`.

| Case | Expected |
| --- | --- |
| P1 | the post showing `.kb-moment` has `data-kb-moment="present"` and a plate named "The present" with a button "Back to the rewind" |
| P2 | the plate has no "Reset" and no "Nothing you do here is saved." |
| P3 | the post's `.kb-act-foot` is not `inert` |

All but W9 fail on the base. P1 to P3 find the plate by its class, since the base's frame is also a group named "The
present", and P2 and P3 first see a visible plate, so neither passes for want of one. P1's name is exactly "The
present". In C2 (and L2 of Task 4) "is that button" means the element at the point is the button or inside it. In W8
the test scrolls by at least three plate heights first; the first measure of the second pair is taken after Back to
now.

Acceptance: `e2e/moment-plate.acceptance.spec.ts`, and by eye: the owner opens the Lens story with a play that says
"Also on the post then" (the builder names it in the PR) and reads the lines under As it landed; opens the phone
story and toggles As it landed to see the plate come and go without the post moving under the Lens sheet; and opens a
Minimal Green thread's first post in a moment to see the plate take the frame's rounded corners.

## Task 4. The ORIGIN boxes and Stick Around's view

Model: sonnet
PR: 4, after 3

**Files:**

- `engine/ui/spin/Origin.tsx` and `engine/ui/spin/spin.css`, where the flag is lit:
  - Every box gives a `MomentSlotCtx`: a `div.kb-moment-plate-slot` first in `.kb-origin`, above `.kb-origin-head` and
    outside `.kb-origin-row`; `frame` is `.kb-origin`; `keep` true.
  - A live box opened to As it landed (`PostEffects`' `MomentView`, which has `back`): the plate with Reset, Back to
    now and the note, and a `.kb-moment-edge` whose box is `.kb-origin`'s.
  - A box whose content the moment is (the `MomentView`s with no `back`: a play on a post, and `CharacterMoment`):
    `MomentFrame` draws the plate there too, with no back and no edge (`data-kb-moment` is not set). The head no
    longer says " · as it landed" or " · as it was spun" and draws no `.kb-origin-reset`; the plate says the label
    and carries Reset. The box's foot keeps `own`, `named` and the not-recorded line and drops "Nothing you do to
    this post is saved."; with none of the three, the foot's list is not drawn.
  - `.kb-origin .kb-hold`'s ring (`instances/divided-world/ui/stick-around/hold.css`) does not apply inside
    `.kb-origin[data-kb-moment]`.
- `instances/divided-world/ui/stick-around/HoldView.tsx` and `hold.css`: the view's post box gives the slot: a
  `div.kb-moment-plate-slot` first in `article.kb-hold-post`, `frame` that article, `keep` false. `.kb-hold-post`'s
  own ring gives way to the edge under `[data-kb-moment]`.
- The builder's own tests: `engine/ui/spin/Spin.test.tsx` (the head, the foot and the plate of each kind of box),
  `e2e/origin-effects.spec.ts` 33c and 33d (33d's subject, the unhung tag, is gone: the case is removed), a test
  beside `HoldView.tsx` that a moment moved into the view draws its plate in the view's box, and
  `e2e/origin-landing-grows.spec.ts` where it names the tag.

Boundary: instances/divided-world/ui/OriginEffects.board.stories.tsx, engine/ui/spin/Origin.tsx

Spec:

Stories of `instances/divided-world/ui/OriginEffects.board.stories.tsx`, opened as
`/?fixture=boards&story=boards-26-origin-effects--<name>` at 1440 × 1120. "The box" is the group named "Origin"
(`.kb-origin`).

**L. `curtains-landed`: a live box opened to As it landed.** The test presses the box's mark whose name contains
", 1 play", opens the fold "1 play · Spritey" in the Lens where it is shut, and presses As it landed, as
`e2e/origin-effects.spec.ts` 33c does. The moment's curtain is then shut over the box's row.

| Case | Expected |
| --- | --- |
| L1 | the box holds a visible plate, outside `.kb-origin-row`, whose bottom edge is `.kb-origin-head`'s top edge within 1px |
| L2 | the element at the center of the plate's "Back to now" is that button, with no `inert` ancestor, while `.kb-origin-row` holds a `.kb-row-cover` |
| L3 | the box has `data-kb-moment="moment"` and an edge whose box is the box's own, within 1px |
| L4 | a click on "Back to now" leaves the box with no plate and no `data-kb-moment` |

**S. `chair-landed`: a play-spun box, whose content the moment is.**

| Case | Expected |
| --- | --- |
| S1 | the box holds a visible plate above `.kb-origin-head`, named "As it landed…", with a button "Reset", the text "Nothing you do here is saved.", and no "Back to now" |
| S2 | the box has no `data-kb-moment` and holds no `.kb-moment-edge` |
| S3 | `.kb-origin-head`'s text does not contain "as it landed", and the box holds no `.kb-origin-reset` |
| S4 | the box's text does not contain "Nothing you do to this post is saved." |
| `[holds]` S5 | the box's content area still holds the moment's words (`.kb-moment`) |

All but S5 fail on the base. S2 first sees a visible plate. In S1 "above" means the plate's bottom edge is at or over
the head's top edge, within 1px. L2's cover is at least one `.kb-row-cover` in `.kb-origin-row`.

Acceptance: `e2e/moment-plate-origin.acceptance.spec.ts`, and by eye: the owner opens the story glitter-spun and reads the
plate's "As it was spun", and is shown by the builder (a recording or a story named in the PR) a moment carried into
Stick Around's view with its plate on the view's post box.

## Task 5. The flag is lifted and the old frame goes

Model: sonnet
PR: 5, after 1, 4
Lifts: moment-plate

**Files:**

- `engine/flags.ts`: the registry entry deleted; the type check then finds every read.
- `engine/ui/cards/Moment.tsx`: `useRing`, the ring, the tag, the list, `TAG_GAP`, `MASKED` and the `listInto` path a
  thread used are deleted with the dark branch; the header comment and `MomentFrame`'s are rewritten to describe the
  plate (they cite the design). A frame with no slot (none exists) draws its plate in flow above its words and no
  edge.
- `engine/ui/cards/moment.css`: the ring, the tag, the hung tag, the clip and the band-layer clip rules go; the strip
  stays only as the ORIGIN box's foot draws it.
- `engine/ui/cards/body.ts`: `layoutOffset` goes if nothing else calls it, with its test.
- `engine/ui/cards/Lens.tsx`, `engine/ui/thread/Post.tsx`, `engine/ui/spin/Origin.tsx`,
  `instances/divided-world/ui/stick-around/HoldView.tsx`: the dark branches go.
- `engine/ui/thread/thread.css`, `engine/ui/spin/spin.css`, `instances/divided-world/ui/console-slog/slog.css`: their
  mentions of `.kb-moment-list` and the tag are brought in line with what is left.
- Comments that describe the old frame, where they stand in current files (`engine/ui/cards/Lens.tsx`,
  `instances/divided-world/ui/whoops/Lens.board.stories.tsx`, `engine/ui/cards/Marks.board.stories.tsx`,
  `instances/divided-world/ui/OriginEffects.board.stories.tsx`).
- No Guide, tip or welcome copy names the frame (the build checks `instances/divided-world/guide/` for "As it
  landed" and says what it found in the PR).

Boundary: engine/ui/cards/Moment.tsx, engine/ui/cards/moment-slot.tsx, engine/ui/test-world.tsx

Spec:

The frame as a deployed build draws it. The test stubs the build's mode to a deployed one before it imports anything
of the engine (`vi.stubEnv('MODE', 'production')`, then `vi.resetModules()` and dynamic imports), so
`engine/ui/where.ts`'s `WHERE` is `'deployed'`. It renders, in a test world (`engine/ui/test-world.tsx`), a
`MomentFrame` from `engine/ui/cards/Moment.tsx` with a `play`, `read="read"`, a `back`, a `reset`, `named={[]}` and
`unrecorded={false}`, inside a `MomentSlotCtx.Provider` whose `plate` and `frame` are two elements the test made.

| Case | Expected |
| --- | --- |
| D1 | the test's `plate` element holds a `.kb-moment-plate` with buttons "Reset" and "Back to now" |
| D2 | the test's `frame` element has `data-kb-moment="moment"` |
| D3 | the document holds no `.kb-moment-ring` and no `.kb-moment-tag` |

All three fail before the lift: the flag is dark in a deployed build, and the frame is main's. They can only be red on
this PR's base because Task 3 made `engine/ui/where.ts` follow a stubbed mode. `engine/ui/cards/moment-slot.tsx` is
Task 2's; the pack ships its stub with Task 2, so this PR lays the test alone.

Acceptance: `engine/ui/cards/moment-plate-lift.acceptance.test.tsx`

## Review focus

- A lit build between PR 3 and PR 5 runs the new frame in tests while the deployed build runs the old one, whose
  tests PR 3 rewrote: the dark branch must be main's code unmoved, not a rewrite.
- The scroll correction and the Lens sheet's own keeping of the moment in view (`replaying`, `engine/ui/cards/Lens.tsx`)
  both move the page on a phone when a moment opens: that they do not fight, and that Reset, a resize and a plate that
  wraps to a second line scroll by the difference and no more.
- The plate's unmount scrolls back by its height even when the reader has since scrolled to the page's top; that the
  browser's clamp is the only effect.
- `data-kb-moment` and `--kb-moment-ink` are set on an element the frame does not own (the article, the box): that
  they are taken off on Back to now, on the Lens closing, on a moment moving to another post, and on the post
  unmounting with a moment shown.
- The inert foot when a panel (the spin form, History) was open as the moment began, and focus that was inside it.
- A row effect that leaves the row upward (AdFlock's overhang, the thrown card) against the plate's level, and a row
  cover's `inert` sweep (`engine/ui/thread/cover.tsx`) and the landing's cells (`engine/ui/shine/landing.ts`,
  `landPost`), neither of which may take the plate's slot for a cell of the row.
- The Lens's lines name cards and characters as the strip did: that a face-down play still reads "a card set face
  down" there and nothing of its card.
- A busy instance: one moment shows on a page at a time, so the plate, the edge and the correction are one each; a
  slot `div` and an edge per post on a long page must cost nothing while no moment shows.
