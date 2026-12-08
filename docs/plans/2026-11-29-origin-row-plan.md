Record, written 2026-11-29.

# One row for every post: plan

The design is `docs/plans/2026-11-29-origin-row-design.md`; read it first. Section and decision numbers below are its.

Engine: Tasks 1 to 4. Divided World: Tasks 5 to 7. Task 8 checks them together in a browser. Each task tests first,
with its red run. No migration, no setting, no seed: one release.

**Order with the Below the Fold sounds plan.** `docs/plans/2026-11-29-below-the-fold-sounds-plan.md` (designed, not
built on this date) gives sounds to the row's fold and to the in-words bar this plan removes. If it has landed when
this plan is built, Task 5 moves whatever the in-words bar plays onto the row's path, so the ORIGIN box, the front door
and a moment sound as a thread does, and keeps its tests' meaning (one sound per press, everywhere). If it has not, the
build session says so in its PR and comments on that plan's PR or issue that the in-words bar is gone and every place
now has the row.

## Task 1. One row, for any place that draws a post

Model: sonnet

Files: `engine/ui/thread/row.tsx` (new), `engine/ui/thread/row.test.tsx` (new), `engine/ui/thread/fold.tsx`,
`engine/ui/thread/cover.tsx`, `engine/ui/thread/fill.tsx`, `engine/ui/thread/FoldBar.tsx`, `engine/ui/thread/fold.css`,
`engine/ui/thread/Post.tsx`, `engine/ui/cards/body.ts`, `engine/ui/cards/types.ts`.

- `row.tsx` exports `usePostRow({ plays, actId, eligible, now, cards, order, article, release })`, which calls
  `useRowFolding`, `useRowCovering` and `useRowFilling` as `Post.tsx` calls them today (lines 271 to 276) and returns
  `{ fold, cover, fill }`. `release` is the release a row's `Cover` is handed (`useReleaseEffect(plays)` by default; a
  moment's refuses, Task 3). `useRowCovering` takes it as a parameter instead of calling `useReleaseEffect` itself.
- `FoldedRow` takes the row's element class (`className`, default `kb-act-grid`) and always marks the element
  `data-kb-row=""`. `FoldBar`'s `marks` may be null (the ORIGIN box's bar, decision 2), and it draws no marks anchor
  then.
- `fold.css`: every rule on `.kb-act-grid > .kb-row-cover`, `.kb-act-grid:has(> .kb-row-cover)`,
  `.kb-act-grid > .kb-row-layer` and `.kb-act-grid:has(> .kb-row-layer)` is written on `[data-kb-row]` instead, so it
  holds for any row. The rules about `.kb-act-main` and the postbit stay on `.kb-act-grid`.
- `cover.tsx`'s inert pass (the layout effect over `g.children`) is unchanged; it runs on whatever row element it is
  given.
- `body.ts` exports `rowOf(el: Element): HTMLElement | null` (the nearest `[data-kb-row]` when `el` is inside a
  `.kb-row-layer` or `.kb-row-cover` of it, else null) and `areaOfRow(row: HTMLElement): HTMLElement | null` (the
  first `[data-kb-content-area]` inside the row that is not inside a nested `.kb-origin`). Instances find the row only
  through these (Task 5); nothing outside the engine names `.kb-act-grid`.
- `Post.tsx` uses `usePostRow`. Nothing it draws changes.
- `types.ts`: `EffectProps.fold`, `cover` and the `CardUi.foldsRow`, `coversRow`, `fillsRow` comments say they are
  given wherever a post is drawn with a row: a thread's post, the ORIGIN box, the front door and a moment; absent in
  History and Stick Around's lifted view.
- Tests first (`row.test.tsx`): `usePostRow` in a harness row over a `Plays` store gives the same `fold`, `cover` and
  `fill` that the three hooks give alone, for a fold, a cover and a fill play; the row's element carries `data-kb-row`
  under either class; `rowOf` finds the row from inside a layer and a cover and returns null from inside the words;
  `areaOfRow` skips a nested ORIGIN box's area. `fold.test.tsx` and `cover.test.tsx` stand.

## Task 2. Effects bind the row the same way live and in a moment

Model: sonnet

Files: `engine/ui/cards/Effects.tsx`, `engine/ui/cards/Effects.test.tsx`, `engine/ui/cards/moment.test.tsx`.

- Extract the row binding `PostEffects` does today (the `rowFold`, `rowCover`, `rowFill` reads at lines 273 to 275,
  the `fold` and `cover` props at 302 and 303, and the fill portal at 288 to 310) into one helper both `PostEffects`
  and `MomentEffects` call. Drop the `place === 'thread'` condition on a fill layer (line 288): a card fills a row
  wherever a `RowFillCtx` is given.
- `MomentEffect` stops omitting `fold` and `cover` and is given them, and its fills portal into the row, through that
  helper. A moment's effects read the row context they stand in; Task 3 makes it the moment's row.
- Extract the moment's store from `MomentEffects` into `momentStore(moment)` (the `createPlays` built from
  `parts.drawn` and `parts.states`), cached by the moment object in a `WeakMap`, and export it with `momentTime`.
  `MomentEffects` reads it, so the row (Task 3) and the moment's effects share one store.
- Tests first: in `moment.test.tsx`, a moment with a `foldsRow` card drawn inside a harness row given by `usePostRow`
  over `momentStore(moment)` hands that card's effect `fold`; a `coversRow` card gets `cover`; a `fillsRow` card's
  effect mounts in the row's layer and not around the words. In `Effects.test.tsx`, a fill in a `place="origin"` row is
  drawn in the layer. Existing tests stand.

## Task 3. A moment's row

Model: sonnet

Files: `engine/ui/thread/row.tsx`, `engine/ui/thread/row.test.tsx`, `engine/ui/thread/Post.tsx`,
`engine/ui/cards/Moment.tsx`.

- `row.tsx` exports `useMomentRow(moment: PlayMoment | null, run: number)`: the arguments `usePostRow` takes for a
  moment (decision 3), or null when `moment` is null. The store is `momentStore(moment)`, the act is
  `moment.version.id`, `now` is `momentTime(moment)`, and `release` refuses without asking as `momentRelease` does
  (`Effects.tsx`). `run` is the Lens store's run for the moment (Reset adds one): the row's fold and cover state is
  keyed by it, so Reset shuts what the reader opened.
- `Post.tsx`: while the Lens shows a moment of a play on this post (`useShownMoment(lens)` names it and
  `lens.kept(key)` holds it), the row is built from `useMomentRow`; otherwise from the live plays, as now. Back to now
  returns it to the live row.
- Tests first (`row.test.tsx`, or the post's own tests): a post whose live plays hold no fold, with a moment shown
  whose plays held a live Below the Fold, draws the fold's bar; Back to now takes it away; a curtain opened in the
  moment is shut again after Reset; a moment's `Cover` `release` refuses and sends nothing (the fake's
  `releaseEffect` count stays 0).

## Task 4. The ORIGIN box and the front door draw the row

Model: sonnet

Files: `engine/ui/spin/Origin.tsx`, `engine/ui/spin/spin.css`, `engine/ui/spin/Spin.test.tsx`,
`engine/ui/front-door/FrontDoor.tsx`, `engine/ui/front-door/FrontDoor.test.tsx`.

- `Origin.tsx`: everything under the band (`byline`, `.kb-origin-area`, the write job's late note and
  `.kb-origin-foot`) is drawn inside `FoldedRow` with `className="kb-origin-row"` (decision 2). The row's arguments:
  - where the box shows the post live (the `default` case): `usePostRow` over the box's `plays`, `originId`,
    `api.now()`, `eligible` `isPostLike(act.kind)`, the box's root element as `article`;
  - where the box shows a moment (`momentKey !== null`, the `MomentView` and `CharacterMoment` cases):
    `useMomentRow(kept, run)`, where `kept` is the read moment the box already holds (line 268) and `run` the Lens
    store's run for `momentKey`; while it is unread, no row state;
  - anything else (an update, a poll, a system line, an exchange): `eligible` false, so the row draws nothing extra.
  The fold's bar is given the byline's person and name, the post's seq, and `marks: null`.
- `spin.css`: `.kb-origin-row { position: relative; isolation: isolate; }`. The band is outside it, so a cover or a
  fill never reaches the band; the row's `inert` pass (cover.tsx) never reaches it either.
- `FrontDoor.tsx`'s `StagedPost`: `usePostRow` instead of `useRowFolding`, and `FoldedRow` given `cover` and `fill`.
  The header comment says the door's post has the whole row.
- Tests first: in `Spin.test.tsx`, a spun post with a live It's Curtains-like `coversRow` harness card draws its
  `Cover` inside `.kb-origin-row` with the band outside it and live (its link and marks focusable); a `foldsRow`
  harness card draws the fold's bar in the box and hides the byline and area until pressed; a `fillsRow` card mounts
  in the box's row layer; a box spun from a play whose moment held a fold draws the fold from the moment. In
  `FrontDoor.test.tsx`, a `coversRow` and a `fillsRow` harness card are drawn over the door's row.

## Task 5. Divided World's row cards lose their no-row paths

Model: sonnet

Files: `instances/divided-world/ui/below-the-fold/Effect.tsx` and `fold.css`,
`instances/divided-world/ui/its-curtains/Effect.tsx` and `curtains.css`, `instances/divided-world/ui/tune-it-out/Effect.tsx`
and `Cover.tsx`, `instances/divided-world/ui/hot-box/Effect.tsx`, `instances/divided-world/ui/adflock/Effect.tsx`,
and each one's `Effect.test.tsx` and `Cover.test.tsx`.

- First, a check: a test (or a search the PR quotes) of every place that draws a row card's effect with no `fold`,
  `cover` or row layer after Tasks 1 to 4. The design expects only Stick Around's lifted view, for a fill card (design
  section 4). Remove a no-row path only where nothing reaches it; a path kept says in its header which place is its.
- Below the Fold: the in-words bar, its `ownOpen` state and its styles in `fold.css` go; the effect draws `children`
  and tells the Lens the row's state, with `fold.toggle` as its control. Its header loses the "two places" paragraph.
  See the note on the sounds plan above.
- It's Curtains: the overlay, `ownOpen`, `ownEncore`, the measure, `.dw-curtain-host` and `.dw-curtain-overlay` go;
  the effect draws `children`. `Curtain.tsx` is used by `Cover.tsx` alone.
- Tune It Out: the `rowless` branch in `Effect.tsx` and the `rowless` prop of `TvSet` go. Its row lookups
  (`closest('.kb-act-grid')`) use `rowOf` and `areaOfRow` (Task 1).
- Hot Box and AdFlock: their `.kb-act-grid` lookups use `rowOf` and `areaOfRow`. Their around-the-words path goes
  unless the check above keeps it.
- Each header comment that lists "the ORIGIN box, the front door, a moment, History" as places with no row says the
  places as they now are.
- Tests first: each card's test of its no-row path is replaced by one asserting that, given `fold` or `cover`, the
  effect draws `children` alone and its Lens view is unchanged; Tune It Out's and Hot Box's row lookups are tested
  inside a `.kb-origin-row` harness row as well as a `.kb-act-grid` one. A test that a no-row path's absence would not
  turn red is not counted: the build quotes one red run per card.

## Task 6. Steel Chair's room is there before the curtain opens

Model: sonnet

Files: `instances/divided-world/ui/steel-chair/Effect.tsx`, `instances/divided-world/ui/steel-chair/Effect.test.tsx`.

- The room (`giveRoom`, `giveHeight`, `roomNow`, the `ROOM_MARK` and `ROOM_VAR` marks) moves out of the main effect
  into an effect of its own that runs whether or not `covered` is true, keyed by the live plays' objects and the host.
  It takes its marks off in its own cleanup. The main effect keeps its `covered` early return for arming, throwing and
  sound, and no longer touches the room.
- Tests first: with `covered` true and one live play, the content area carries `data-dw-chair-room` and
  `--dw-chair-room` at the rolled object's `roomHeightOf`; turning `covered` false leaves both unchanged; ending the
  play takes both off. Red on today's code.

## Task 7. Stories

Model: sonnet

Files: `instances/divided-world/ui/OriginEffects.board.stories.tsx`.

- Add `Curtains`, `CurtainsOverChair` (a Steel Chair under It's Curtains), `Fold`, `TuneItOut` (exists; check it now
  covers the row), `AdFlock` (exists; likewise) and `FoldLanded` (a thread spun from a Below the Fold play, so the box
  shows the moment's fold). A `Phone` twin for `Curtains` and `Fold`. The header's list says what each shows.

## Task 8. In a browser

Model: sonnet

Files: `e2e/origin-effects.spec.ts`, `e2e/fold.spec.ts`, `e2e/its-curtains.spec.ts`.

- `origin-effects.spec.ts`: for `Curtains`, `TuneItOut`, `AdFlock` and `Fold`, the cover's (or layer's, or bar's)
  rect is the `.kb-origin-row`'s, starting at the band's bottom edge and filling the box's other three borders, and
  the band's link is pressable while it is shut. For `Fold`, a press to open sets `data-kb-fold-moving` during the
  unfold (motion full) and none under Motion Off. For `CurtainsOverChair`, the box's height before the curtain is
  opened equals its height a second after, within 1 px. For `FoldLanded`, the bar is drawn from the moment.
- `fold.spec.ts` and `its-curtains.spec.ts`: a thread post's "As it landed" for a play that landed under a fold or a
  curtain shows it at row level, and Back to now returns the live row.
- Watch one: run the `Curtains` and `Fold` stories at 1440 by 1120 and at the phone's twin, and screenshot each, shut
  and open, for the PR, with the open question in the design's section 5 (the moment's ring) answered by eye.

## Review focus

- A moment's row and its effects must share one store (`momentStore`): two stores for one moment would give a fill's
  portal a host keyed for the other and draw it twice or not at all.
- The ORIGIN box's `inert` pass must stop at the row: a cover that made the band inert would trap the reader without
  the Lens, the box's way out.
- Reset must shut a moment's row, and Back to now must drop it with no remount of the live row's cells.
- Removing a no-row path must not strand a place that still reaches one (Stick Around's lifted view with Hot Box or
  AdFlock inside it).
- CSS moved from `.kb-act-grid` to `[data-kb-row]` must not change a thread's row (e2e/fold.spec.ts and the
  board-snapshot boards stand unchanged).
- The front door's covers and fills run on its staged clock, with nothing sent: its staged stores take no release.
