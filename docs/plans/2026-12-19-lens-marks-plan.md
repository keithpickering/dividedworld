Record, written 2026-12-19.

# The Lens wears its marks: plan

Carries out `docs/plans/2026-12-19-lens-marks-design.md` in four PRs, one task each, from `main`. The acceptance pack is
`docs/plans/2026-12-19-lens-marks-acceptance/`. Each PR lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-lens-marks-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code (`npx vitest run <file>`, one Playwright spec). Run `npm run typecheck` and `npm run build`
once at the end of each PR, with the tail in the PR, and `npm run mutate` before it is marked ready. No deployed
database, bucket or connector is touched.

**No flag.** Each PR leaves the Lens whole: PR 1 is a fix, PR 2 moves a form's name from a tab to the bar, PR 3 brings
the heading with the tabs that lose their words, and PR 4 draws a box round what is already there.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** All engine UI. No file names a card.

**Masks.** Nothing is sent or read that was not. A tab's count and spent look are its mark's, which everyone sees. A
live back's tab is the same for every back and every reader.

**Ways out.** No state is added.

## Task 1. The open tab stands wholly in its row

Model: sonnet
PR: 1, after none

Closes #907. Two causes, both on main. A placement clears the row's `scrollLeft` (the issue's). And the open tab is
centered before All is on the bar: All then narrows the row, and the tab overhangs it (about 16px on a phone, where the
issue says there is no fault).

**Files:**
- `engine/ui/glass/Float.tsx`, the placing effect (`now`): `scrolled` keeps each scrolled element's `scrollTop` and puts
  it back after `placeFloat`. Keep and put back `scrollLeft` as well, for any element scrolled either way. Its comment
  says both.
- `engine/ui/cards/Lens.tsx`: the layout effect that scrolls the open tab into view (on `card`) runs again when
  `showAll` changes, since All changes the row's width. This cause is read from the code and the measures, not yet
  shown: confirm it first, by the phone cases below staying red with the first fix alone.
- The builder's own tests: in the float's test file, an element in the box with a `scrollLeft` has it after a placement
  that cleared it; in `lens.test.tsx`, the open tab is scrolled into view again as All arrives.

Boundary: engine/ui/cards/Marks.board.stories.tsx

Spec:
- In the story `boards-01-marks--six-kinds` (`/?fixture=boards&story=boards-01-marks--six-kinds`) at 1440 by 1000, press
  the third mark of the post that has six kinds. Once the Lens has settled, and still a second later, the selected tab
  lies wholly inside the tab row (`.kb-lens-tabs`, the `tablist`): its left edge is not left of the row's, and its right
  edge is not right of the row's, each within 1px.
- The same for the fourth mark.
- The same at 390 by 844 (`boards-01-marks--six-kinds-phone`) for the second mark, and for the last, which is "+4" and
  opens the first kind it hides.

Acceptance: `e2e/lens-open-tab.acceptance.spec.ts`

## Task 2. A form names its own panel

Model: sonnet
PR: 2, after 1

**Files:**
- `engine/ui/cards/Lens.tsx`, `Lens`: while `onForm`,
  - the bar holds `<h2 className="kb-lens-form-title kb-glass-display">` with `formTabName(form)`, and a `Spinner`
    beside it while the form's read is busy. No tab strip and no All button are drawn.
  - the body (`.kb-lens-body`) is `role="region"`, named by that heading (`aria-labelledby`), with `aria-busy="true"`
    while the read is busy. On every other tab it stays the `tabpanel` it is.
  - focus goes to the body where it went to the form's tab: as the Lens opens on a form, and as a form opens over the
    visit's tab. The two layout effects that focus `tabs.current.get(open.card)` take this branch.
  - The module comment, and the comments that say a form is "the panel's one tab", say it is the panel's one view.
- `engine/ui/cards/lens.css`: `.kb-lens-form-title` takes the type step `--kb-glass-type-heading`, no margin, `min-width: 0`.
  A focused body draws no ring of its own (it takes focus as a frame's scrolling part does).
- `engine/ui/cards/Forms.tsx`: rename `formTabName` to `formName`, and its comment.
- Existing tests that find a form by its tab move to the heading or the region: `engine/ui/cards/forms.test.tsx`,
  `engine/ui/cards/lens.test.tsx`, `engine/ui/conduct/Report.test.tsx`, and any e2e spec or board that does.

Boundary: engine/ui/cards/Forms.tsx, engine/ui/cards/Lens.tsx, engine/ui/cards/Marks.tsx, engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

In a thread drawn with `test-world.tsx`, "the report" is the dialog named "Report this post" that a post's Report button
opens, and "the appeal" is the dialog named "Appeal on this post" that Appeal opens from a filed visit's tab.

- The report on post 2 has one level 2 heading, "Report post #2", and no element with the role `tab`, `tablist` or
  `tabpanel`. Once its read has landed its reason field (a `textbox`) is inside a `region` named "Report post #2".
- The appeal has the level 2 heading "Appeal", no `tab`, `tablist` or `tabpanel`, and a `region` named "Appeal" that
  holds its textbox.
- When the report opens, the region has focus. When the appeal opens over the visit's tab, the appeal's region has
  focus.
- While the report's read is out (the fake's `reportsLeft` held), the region has `aria-busy="true"` and there is no
  textbox. Once it lands there is a textbox and no `aria-busy`.
- `[holds]` Esc closes the report, and focus is back on the Report button.
- `[holds]` a Lens opened from a card's mark has a `tablist`, a `tab` and a `tabpanel`.

Acceptance: `engine/ui/cards/lens-form-title.acceptance.test.tsx`; and by eye: the owner opens a report and an appeal,
docked and as a sheet, and checks the title in the bar and the form under it.

## Task 3. The tabs are the marks, and the card's name is a heading

Model: sonnet
PR: 3, after 2

**Files:**
- `engine/ui/cards/mark-face.tsx`, new: what a mark and a Lens's tab both draw, so the two cannot differ. `Marks.tsx`
  imports `Lens.tsx`, so this module imports neither. It holds:
  - the icon: the art's `mark`, the swatch where there is none, or a live back's `kb-card-back` and its cloud;
  - the count of a kind (`Mark`'s `counted`, before a rewind's hidden plays are taken off): the store's `took || all`
    for the kind, else the plays that took, else all of them;
  - the ink (`inkOf(...) ?? art?.color`).

  `Mark` reads all three from it and looks as it does now. The stopwatch (`Stopwatch`, `Visit.tsx`) is exported for the
  visit's tab.
- `engine/ui/cards/Lens.tsx`:
  - `PreparedTab` draws a mark-like tile: `kb-lens-tab kb-meta-tile kb-glass-lit`, and no longer `kb-glass-tab`. It never
    wears `kb-mark`: the strip and `TakeBack` find marks by that class. It carries `data-kb-card`, `data-kb-alignment`
    and `data-kb-spent="true"` as a mark does, and the ink as a mark's inline properties. Inside: the icon, the count as
    `×N` (`aria-hidden`, class `kb-lens-tab-count`) when it is over 1, the name in a visually hidden
    `.kb-lens-tab-name`, the spinner while busy, and the bar (`.kb-glass-tab-bar`) on the open tab.
  - The description: for each card's tab, a `hidden` span beside the `tablist` (a `tablist` holds only tabs), named by
    the tab's `aria-describedby`, saying `playsPhrase(count)`, then ", ended" for one play or ", all ended" for more
    where the kind is spent. The visit's tab has none.
  - The count on a tab is its mark's, but plays a live rewind hides are still counted: the Lens lists them.
  - Spent is `kindSpent(plays, now, keeping, useMomentThen(...))`, as the mark judges it.
  - The heading: the body's first content after `.kb-lens-fade-top`, on a card's tab and the visit's, not while the grid
    shows and not on a form: `<h2 className="kb-lens-title kb-glass-display">{name}</h2>`.
  - `showAll`: the row overflows when `scrollWidth` is over the width it would have with All gone, which is
    `clientWidth` plus, while All is drawn, All's width and its left margin and the bar's gap. Write it as a pure
    exported function beside `fadeOf`, with its own tests.
  - `TabIcon` in `KindsGrid` stays as it is, names and all. The module comment's list of rows gains the heading.
- `engine/ui/cards/lens.css`: the tab is 44px tall and at least 52px wide with a 1.75rem icon; border, fill, spent and
  forced-colors rules follow `marks.css`'s for a mark (the open tab: 22% of the ink over the field; forced colors: a
  double border). Its focus ring is the glass's, with no board-ink ring (`--kb-fg`), since it stands on glass. The name
  tab's type rules go. `.kb-lens-title` takes `--kb-glass-type-heading`, `margin: var(--kb-glass-space-xs) 0 0`.
- `engine/ui/glass/tabs.css` and `marks.css`: their comments say the Lens's tabs are tiles that follow the marks.
- Tests that read a tab's words, icon or face: `engine/ui/cards/lens.test.tsx`, `kept.test.tsx`, `backs.test.tsx`,
  `e2e/glass-rest.spec.ts`, `e2e/glass-lit-ink.spec.ts`, and the boards.

Boundary: engine/ui/cards/Lens.tsx, engine/ui/cards/Marks.tsx, engine/ui/cards/plays.ts, engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

In a thread drawn with `test-world.tsx`, the Lens opened from a post's mark. "The tab's count" is the text of
`.kb-lens-tab-count` in it; "spent" is `data-kb-spent="true"` on it.

- The heading. On a card's tab the `tabpanel` holds one level 2 heading, the card's name, before the card's line
  (`.kb-lens-about`) in document order. Moving to another tab by the arrow keys or a press changes it to that card's. On
  a live back's tab it is "Card back", and the hidden card's name is nowhere in the Lens. On the visit's tab it is "On a
  visit" while the visit is open. While the All grid shows there is no level 2 heading in the Lens.
- The name. `[holds]` `getByRole('tab', { name: 'Card 1' })`, an exact name, finds Card 1's tab.
- No words. A card's tab shows no name: the element whose text is the name, inside the tab, has the class
  `kb-visually-hidden`.
- The count, the spent look and the description:

  | The kind's plays on the post | Count | Spent | The tab's accessible description |
  |---|---|---|---|
  | one, live | none | no | "1 play" |
  | three, live | "×3" | no | "3 plays" |
  | one, ended | none | yes | "1 play, ended" |
  | three, all ended | "×3" | yes | "3 plays, all ended" |
  | three, one still live | "×3" | no | "3 plays" |

  A play is ended here by an admin (`card_end`). The count is the same as the mark's own (`.kb-mark-count` of that
  kind's mark on the post), and the tab is spent exactly when the mark is.
- An end while the Lens is open. When the last live play of a kind ends, through the fake as any live Act arrives, its
  tab becomes spent and its description gains the ending.
- The icons. A live back's tab draws `.kb-card-back`, and the visit's draws `svg.kb-visit-watch`.
- `[holds]` a card with `art.mark` draws an `img` with that `src` in its tab.
- `[holds]` a tab never has the class `kb-mark`.
- `[holds]` All shows when the row overflows and not when it fits (the row's `clientWidth` and `scrollWidth` set on the
  element, then a `scroll` on it), and opens the grid, whose entries show the cards' names.

Acceptance: `engine/ui/cards/lens-mark-tabs.acceptance.test.tsx`; and by eye: in the Lens and Marks board stories, and
on a post with a visit and one with a card back, docked and as a sheet, the owner checks the tabs against the marks,
the open tab's fill, a spent tab, a tab with a count, the heading, and that five or so cards fit before All shows.

## Task 4. The controls stand in a box

Model: sonnet
PR: 4, after 3

**Files:**
- `engine/ui/cards/Lens.tsx`, `Lens`: where `view.controls.length > 0` on a card's tab, the State section and the Act
  section are drawn inside `<fieldset className="kb-lens-controls"><legend>Controls</legend>…</fieldset>`. Otherwise the
  State section is drawn as now. Both sections keep their classes. The module comment says so.
- `engine/ui/cards/lens.css`: `.kb-lens-controls` has `min-width: 0`, a `--kb-glass-line-edge` border in
  `--kb-glass-control-edge`, the `s` step of padding at its sides and foot, and the `s` step over and under it. Its
  legend is in the display face at the label step, in capitals, `--kb-glass-text-2`, with room either side so the border
  breaks round it. It keeps a system border in forced colors. A skewed tile's slant and focus ring stay inside it.

Boundary: engine/ui/cards/Lens.tsx, engine/ui/cards/Marks.tsx, engine/ui/cards/plays.ts, engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx

Spec:

In a thread drawn with `test-world.tsx`, with a test card whose effect calls `show` with a `CardView`. "The box" is the
element with the role `group` and the name "Controls" in the Lens.

- A view with one `press` control, a `state`, an `ends` and a `report`: the box holds the state, the ends, the report
  and the control's button, in that order. The card's line (`.kb-lens-about`) is before the box and outside it. Who's
  button (`.kb-lens-fold`) is after the box and outside it.
- `[holds]` a view with no controls, and a card with no effect at all: there is no box, and the state still shows in the
  `tabpanel`, after the card's line and before Who's button.
- The effect's view changes from one control to none while the Lens is open: the box goes and the state (the new view's)
  shows. Changing back brings the box.
- Beside a card that has the box, moving to the tab of a card with no controls draws no box.
- While the All grid shows, and on the visit's tab, there is no box.
- `[holds]` pressing the control runs it once.

Acceptance: `engine/ui/cards/lens-controls-box.acceptance.test.tsx`; and by eye: the owner opens Whoops! and It's
Curtains (a box) and Autocorrect (none), docked and as a sheet.

## Review focus

- A tab and its mark say the same of a kind: the count, the spent look and the ink come from one module. Check a
  rewind (Time Machine), an ORIGIN box (`then`) and a moment (As it landed), where the mark's judgment has cases.
- A live back's tab gives nothing away: no card's name, ink, icon or alignment, on its setter's screen too.
- Focus: opening a form, and a form closing, never leaves focus on the page's body. Nor does a control that takes itself
  away (the last scrub) as the box goes with it.
- All cannot flicker: at every row width, showing All and hiding it each lead to a steady answer.
- Each tab judges spent on a clock. Check a Lens on a post with very many kinds arms no more timers than its marks do.
