# An obstacle blocks only what it sits on: the plan

Record, written 2026-11-29. Carries out `docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md` (#1335). The
CLAUDE.md rule and its record are in the design's PR, not in a task here. Eight tasks, in order: the engine first, then
the three cards, then the browser cases. Each goes test first, with its red run shown. Postgres on localhost only; no task
touches a deployed database, bucket or connector, and none changes an Act already written. Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. The PR says `Closes #1335`.

Every header comment a task's change makes false is rewritten in the same task: Hot Box's ("Screen readers and the
keyboard", "The row"), Whoops!'s ("Screen readers"), Console Slog's ("Screen readers", "The mash"), and
`EffectProps`'s.

## Task 1. The engine: the cover contract

Model: sonnet

Files: `engine/ui/cards/types.ts`, a new `engine/ui/cards/obscure.ts` and its test, `engine/ui/cards/Effects.tsx` and
`engine/ui/cards/Effects.test.tsx`.

- `types.ts`: `Obscured` and `EffectProps.obscure`, with doc comments from the design's section 5:
  ```ts
  export interface Obscured {
    /** Covered now at this point (viewport px), for a press, a copy or a quote. Given a press's `timeStamp`, what that press itself opened is left out. */
    readonly at: (x: number, y: number, press?: number) => boolean;
    /** Covered for Tab and a screen reader. Absent means `at`. */
    readonly reading?: (x: number, y: number) => boolean;
    /** Bumped when `reading` may have changed. */
    readonly version: number;
  }
  readonly obscure: (cover: Obscured | null) => void;
  ```
- `obscure.ts`: a per-post store of the covers by card key (`createCovers()`: `set(key, cover | null)`, `all()`, `subscribe`),
  a React context for it, `useCovers()` for an effect or a redrawer inside the words (the covers and a version that
  changes when any does), and `pressCovered(event): boolean` (a WeakSet of the press events the gate judged covered,
  and the mousedown, click and auxclick of the same press).
- `Effects.tsx`: `PostEffects` makes one store per post (as `claims` is made), hands each `BoundEffect` an `obscure` bound
  to its card key (stable across renders), provides the context around the words box, and clears a card's cover when its
  effect unmounts. `MomentEffects` and `VersionEffects` hand their effects the same. Every existing `EffectProps` fixture
  in tests gains `obscure: () => {}`.

Tests first (`obscure.test.ts`, `Effects.test.tsx`):
- The store: a set then a set of null leaves no cover; a subscriber hears each change once; `all()` keeps the card order.
- A mounted `PostEffects` with a stub card that calls `obscure(cover)`: `useCovers()` inside the words sees it; on unmount
  of that card it is gone.
- `pressCovered` is false for an event it never saw.

## Task 2. The engine: the press gate

Model: sonnet

Files: a new `engine/ui/cards/press-gate.ts` and its test, `engine/ui/cards/Effects.tsx`.

- `usePressGate(wordsBox, covers)`: while any cover is registered, one capture `pointerdown` listener on the words box.
  At `pointerdown`, if the target is not inside `[data-kb-over-ink]` (`liftedOver`, `engine/ui/cards/body.ts`) and any
  cover's `at(clientX, clientY, event.timeStamp)` is true, the press is marked (into `pressCovered`'s set). The
  pointer-down is never stopped or prevented. Its following `mousedown`, `click`, `auxclick` and `selectstart` (capture,
  on the words box, until the pointer goes up and its click has fired or 1 s has passed) are marked, `preventDefault`ed
  and stopped. No listener while no cover is registered.
- `PostEffects` (and the moment's frame) runs it on the words box it draws (`plain`, and `WordsIn`'s element under a
  compose).

Tests first (`press-gate.test.ts`, jsdom, a stub cover):
- A press at a covered point: its click on a link inside does not navigate (the click's default is prevented) and a
  React `onClick` inside does not run; its pointer-down still reaches a listener on an ancestor.
- A press at an open point: the link's click and the `onClick` run.
- A press on an element inside `[data-kb-over-ink]` at a covered point is never swallowed.
- `at` is given the press's `timeStamp`.
- With the cover set to null, the listener is gone (no `at` is asked).

## Task 3. The engine: the words judged, the covered pieces, Tab and focus

Model: sonnet

Files: a new `engine/ui/bbcode/cover.tsx`, `engine/ui/bbcode/render.tsx`, `engine/ui/bbcode/bbcode.css`, a new
`engine/ui/cards/judge.ts`, `engine/ui/cards/Effects.tsx`, their tests.

- `cover.tsx`: a context the renderer reads, `{ on: boolean; covered: readonly (readonly [number, number])[] }` (offsets
  into the visible text, word-aligned, sorted, not overlapping), and `CoverPieces` to provide it.
- `render.tsx`: `BbCode` walks the tree (`visibleWalk`) when runs are laid or the cover is `on`. With the cover on,
  `layeredText` cuts each piece also at the covered ranges' ends and draws each piece inside a
  `<span data-kb-at={offset}>`, inside whatever run draws it (`run.render` is given each cut part, as it is for a standing
  cut). A covered part's span also carries `data-kb-covered`, `aria-hidden="true"` and `data-kb-quotable="hidden"`. A
  replace stretch is drawn once inside one span at its start. With the cover off, nothing changes (the existing tests stay
  green unchanged).
- `bbcode.css`: `[data-kb-covered] { user-select: none; -webkit-user-select: none; }`.
- `judge.ts`, pure apart from measuring: `judgeWords(root, attr, isCovered)` reads the text in `[attr]` pieces under
  `root`, measures each word's box with a range (`getClientRects`, as `readLines` does in
  `instances/divided-world/cards/whoops/lines.ts`), samples it along its middle (51 points, as `coveredLines`), and returns
  the covered offset ranges, merged where covered words meet. A browser that cannot measure a range returns every piece
  covered while any cover is registered (the old block behavior). `reachable(root, isCovered)` sets `tabindex="-1"` on
  each focusable (`a[href]`, `button`, `[tabindex]`, `input`, `select`, `textarea`, `summary`) whose text lies wholly in
  `[data-kb-covered]`, or with no text whose box center is covered, keeping what it found in a WeakMap, and restores it
  when it is open again. A focusable inside `[data-kb-over-ink]` is never touched.
- `Effects.tsx`: a `useJudgedWords` in `PostEffects`. When the covers' versions change, the words box resizes, or the
  words are drawn again, it runs `judgeWords(wordsBox, 'data-kb-at', p => covers.some(c => (c.reading ?? c.at)(p)))` in a
  layout effect, sets the result into `CoverPieces` (only when it differs, so no loop), then runs `reachable`. Never on a
  pointer move. If the focused element became unreachable, focus goes to `.kb-mark[data-kb-card="<key>"]` on the post, for
  the cover that hid it (`preventScroll`).

Tests first:
- Renderer (`render.test.tsx`): with the cover on and `covered: [[4, 9]]`, the text "the quick brown" draws "quick" in a
  covered span and the rest in plain `data-kb-at` spans whose offsets are right. With Autocorrect-style wrap runs over
  "quick", the run's element is still drawn and the covered span is inside it. A replace stretch is one span.
- `judge.test.ts` (jsdom with stubbed `getClientRects` per word): half-covered words are covered, a quarter-covered one is
  not; neighbors merge; a link whose words are all covered gets `tabindex="-1"` and is restored when uncovered; a link
  with one open word keeps its own tabindex; a button with no text is judged at its center; a focusable inside
  `[data-kb-over-ink]` is untouched.
- `Effects.test.tsx`: focus on a link that becomes covered moves to the card's mark.
- The poison for the renderer's "nothing changes with the cover off": render a post with the cover off and compare its
  markup with the markup before the change, kept as a fixture. Plant a `data-kb-at` span drawn with the cover off; the
  test goes red.

## Task 4. The engine: copy and the selection quote

Model: sonnet

Files: `engine/ui/thread/SelectionQuote.tsx` and its test, a new `engine/ui/cards/copy.ts` and its test,
`engine/ui/cards/Effects.tsx`.

- `SelectionQuote.tsx`: `shownWords(body, range, judge?)` takes an optional judge: a text node's words are measured and a
  word covered by `judge` at its box center row is left out, as a skipped element is (no double spaces, lines kept).
  `readRange` asks the post's covers (`at` with no press) through a registry it reads by body
  (`engine/ui/cards/obscure.ts` exports `coversOfBody(body)`, filled by `PostEffects`). Its existing tests stay green.
- `copy.ts`: a `copy` listener on the words box while a cover is registered. When the selection lies inside it, it sets
  `clipboardData` `text/plain` to `shownWords` with the covers' `at` judge and prevents the default. A selection reaching
  outside the post's words is left to the browser.

Tests first:
- `shownWords` with a judge that covers the middle word of three drops it; with no judge it is unchanged.
- A copy event inside a covered post's words puts only the open words on the clipboard; with no cover it is not touched.
- `readRange` on a covered post quotes only the open words.

## Task 5. Whoops! follows the rule

Model: sonnet

Files: `instances/divided-world/cards/whoops/Effect.tsx` and `Effect.test.tsx`.

- Remove `inert={hidden}` on the layout and the hidden copy of the uncovered lines (`read`). Keep the news of the lines a
  scrub has just uncovered (`uncovered`).
- Call `obscure` with a cover while any layer is live: `at(x, y)` maps the point into the box's shares (`now.current.size`,
  the surface's rect) and is true where any live, not locally clean layer's `LayerInk.covers` is true, or any layer while
  the ink is not built yet (nothing is read before the model says what is). No `reading` (it is `at`). `version` bumps
  when a stroke ends, a saved state is built, the box is measured again or a layer is washed clean. `obscure(null)` once
  every layer is clean.
- A press on ink still starts a scrub (the gate never stops the pointer-down).

Tests first:
- The layout is never `inert`, with ink on every line.
- `obscure` is given a cover while ink is live, and null once every layer is clean.
- `at` is true over a splat's center and false over a point a stroke washed.
- `version` changes after a stroke ends and not during a move.

## Task 6. Hot Box follows the rule

Model: sonnet

Files: `instances/divided-world/ui/hot-box/Effect.tsx`, `smoke.ts`, `Effect.test.tsx`, `smoke.test.ts`.

- Remove the `inert` Hot Box sets: on the row's words box (`lent`, which keeps its forced-colors mask) and on its own
  `dw-hotbox-words`. Keep the focus rule for the end of the waved window only where the engine has not already moved it.
- `smoke.ts`: `coveredForPress(x, y, clearings, trail, radius, now, reduced, forced)`: true where `covered(...)` is above
  `SMOKE.trailHard` (`!hardOpen(...)` under forced colors). Each `Clearing` and `TrailPoint` gains an optional `by`, the
  `timeStamp` of the event that opened it.
- Call `obscure` while a play is drawn (not aired clean, no moment shown):
  - `at(x, y, press)`: the point in the box's px, waved window or aired band open, else `coveredForPress` over every
    clearing and trail point but those whose `by` equals `press`.
  - `reading(x, y)`: the same, over the sweep's clearing and its trail alone (with the waved window and aired band).
  - `version`: bumped when the waved window starts or ends, the aired band moves, or the sweep's clearing has moved a
    `SMOKE.trailStep` of a radius since the last bump.
- The sweep rests: `stop` keeps the sweep's clearing open where it is (a resting clearing, `leftAt` null) instead of
  closing it, until the hold starts again or the effect unmounts. The Lens's "ends" line says the rest plainly, from the
  design's section 3.
- `obscure(null)` when no play is drawn.

Tests first:
- `smoke.test.ts`: `coveredForPress` is false inside an open clearing's core and true on bare fog; true beyond the edge's
  half; under forced colors it follows `hardOpen`; a clearing whose `by` is the press is left out.
- `Effect.test.tsx`: the words box is never `inert` while the smoke stands; `at` is false under a mouse's clearing and
  true on fog; `reading` is unchanged by a pointer's clearing and false under a released sweep's resting clearing, which
  stays open after `SMOKE.roll` has passed; holding again moves it.
- A first touch's own clearing does not open `at` for that press; the next touch there does.

## Task 7. Console Slog under a cover

Model: sonnet

Files: `instances/divided-world/ui/console-slog/Effect.tsx`, `slog.css`, `Effect.test.tsx`.

- `onPointerDown` and `onClick` do nothing for a press `pressCovered` reports (a tap on smoke clears and types nothing).
- The terminal reads `useCovers()`. Its shown and rest text groups (`textNodes`) carry `data-kb-slog-at={unit index}`; a
  layout effect runs `judgeWords(pre, 'data-kb-slog-at', ...)` with the covers' `reading` when the covers' versions, the
  columns or `shown` change, and the covered unit ranges cut the groups, drawn with `data-kb-covered`,
  `aria-hidden="true"` and `user-select: none`. The prompt bar is a control with no words, which the engine's
  `reachable` judges at its center. No terminal element is `inert`.

Tests first:
- A covered press (a stub cover and the engine's gate) types nothing; an open one types.
- With a stub cover over the second half of the terminal, the typed text there is drawn covered and the first half is not.
- The bar gets `tabindex="-1"` while its center is covered and its own back once open.

## Task 8. The browser cases

Model: sonnet

Files: a new `e2e/obstacles.spec.ts`, seeded through `__kbFake` as `e2e/season-two-cards.spec.ts` does (a post by
Spritey, cards cast by a third player's character). Each case names its poison and `KB_POISON` plants it, as that spec's
do, with every key in a `POISON_KEYS` list.

- **Hot Box, phone, touch** (`hasTouch`, 390 by 844): Console Slog under Hot Box. A first tap on the terminal types
  nothing; a second tap at the same spot within the touch's hold types; ten taps type more than nothing. Poison
  `gate-stuck`: the words box made `inert` again after drawing; the second tap's assertion goes red.
- **Hot Box, mouse**: a link in the words under smoke. A click at the link with the mouse resting there opens it (a
  `popup` or navigation event); a click on the same link after moving the clearing away does not. Poison `gate-open`:
  the press gate's listener removed (`pressCovered` never true); the second click's assertion goes red.
- **Hot Box, keyboard**: Tab never reaches the link under smoke; hold Wave the smoke until its clearing passes the link
  and let go: after `SMOKE.roll` has passed, Tab reaches the link. Poison `sweep-closes`: the resting clearing closed on
  release; the Tab assertion goes red.
- **Whoops!, partial scrub**: a post of several lines with a link on its second line. Scrub the second line only. The link
  is clickable and reachable by Tab; a link on an inked line is neither. Select from the scrubbed line into an inked one and
  copy (`navigator.clipboard.readText` with clipboard permissions granted): only the scrubbed words are copied. The
  selection quote's text matches. Poison `copy-all`: the copy listener removed; the clipboard assertion goes red.
- **A screen reader's view**: the accessibility tree (`page.accessibility.snapshot` of the post) holds the scrubbed line's
  words and none of an inked line's. Poison `spans-open`: every `[data-kb-covered]`'s `aria-hidden` removed; the
  assertion goes red.

Each case runs at the cost `tools/e2e-cost.mjs` reads; refresh `e2e/cost.json` as that tool says.

## Review focus

- A post that had a cover and already had layers: does the renderer's cutting at covered ranges keep every standing trail,
  mark and wrap run drawing exactly once (THIS's note, Laugh Track's cues, Autocorrect's tape)?
- The judging pass runs in a layout effect and writes back into the renderer's context: a loop that never settles (a
  covered span changing the words' wrap, and so the judging) must be impossible, not just unlikely.
- Cost at a busy page: many covered posts, long posts. Judging measures every word of a post; it must run only on the
  triggers named, and a page of covered posts must not judge them all on one post's version bump.
- `tabindex` written by the engine on React-drawn elements: an element React later draws with its own `tabIndex` must not
  lose it on restore.
- The press gate's timing: the mousedown, click and selection start of a covered press are swallowed, and nothing of the
  next press is.
- A selection or a focused element held while a stroke ends or the sweep moves: the redrawn spans must not throw focus or
  selection elsewhere except by the stated focus rule.
- Nothing here reads who wrote the post or who cast a card, and nothing is sent.
