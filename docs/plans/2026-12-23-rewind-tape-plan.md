Record, written 2026-12-23.

# The rewind's tape covers what the rewind brought back (plan)

Carries out `docs/plans/2026-12-23-rewind-tape-design.md`. Three PRs from `main`, one task each. The acceptance pack is
`docs/plans/2026-12-23-rewind-tape-acceptance/`; each PR's build lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-23-rewind-tape-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the tests for the changed
code. After the task run `npm run typecheck` and `npm run build` once, with the tails in the PR. No deployed database, bucket or connector
is touched. No migration.

**Flags.** None. PR 1 gives an effect something nothing reads yet. PR 2 draws the tape on it. PR 3 brings the full-screen cards in, with
their tape and every way out they have. Each stands complete on main.

**The mock-ups** are `docs/research/2026-12-23-rewind-tape/`. The band shivers on the bar too, which the mock-up's does not.

**Words used here.** The *picture* is the cards a live rewind draws as they stood (`Rewound.picture`). A card is *from the picture* where its
play is in `Standing.past`. An old rewind has no picture. The *present* is what "Return to present" shows.

## Task 1. The engine says which pieces a rewind brought back

Model: sonnet
PR: 1

**Files:**

- `engine/ui/cards/types.ts`: `BroughtPiece` and `EffectProps.brought`, as in the Spec.
- `engine/ui/cards/brought.ts` (new): a store of one row's pieces and its context. The row's parts put their elements in; `PostEffects`
  reads them out.
- `engine/ui/thread/fold.tsx` (`useRowFolding`, `FoldedRow`) and `engine/ui/thread/FoldBar.tsx`: whether the fold is from the picture, and
  in that case the bar's two elements: `over`, over the whole bar with its corners, and `line`, in the bar's flow after the number.
- `engine/ui/thread/cover.tsx` (`useRowCovering`): an `over` in the host of each cover whose every play is from the picture (`old`), the one
  drawn and the one under it. The piece is the outermost of them.
- `engine/ui/thread/fill.tsx` (`useRowFilling`): an `over` in the layer of each fill whose every play is from the picture. The piece is the
  outermost, and only while there is no cover piece. `over` is cut to the row (`--kb-row-clip`), also in a layer that leaves the row.
- `engine/ui/cards/Effects.tsx` (`PostEffects`, `BoundEffect`): `brought` for the effect of the card whose play is the rewind drawn.
- An `over` stands above everything the card draws in its piece, takes no pointer and is `aria-hidden` only where the card says so (the
  engine puts nothing on it).
- The builder's own tests, since the acceptance tests cannot see them: a post that never had a rewind has no `over` and no `line` in its
  page, and `pointer-events` is `none` on both (in the browser).

Boundary: engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx, engine/ui/cards/cue-view-fake.ts

Spec:

```ts
/** A piece a rewind brought back that stands outside the post's content area or over it. */
export interface BroughtPiece {
  readonly kind: 'bar' | 'cover' | 'fill' | 'view';
  /** An empty element over the whole piece and inside its edge. It takes no pointer. */
  readonly over: HTMLElement;
  /** An empty element in the piece's own line of words: after the post's number on a bar, in a view's title bar. Null on a cover and a fill. */
  readonly line: HTMLElement | null;
  /** For a bar, whether the row is shut behind it. True for every other kind. */
  readonly shut: boolean;
}
/** On EffectProps: given to the effect of the card whose play is the rewind drawn, live on a post. Absent for every other effect. */
readonly brought?: readonly BroughtPiece[];
```

- `brought` holds at most one piece of each kind, and never both a `cover` and a `fill`. It is empty where the rewind brought back no such
  card, where the rewind has no picture, and while the present is shown.
- A picture's card that folds the row gives a `bar`: `over` and `line` are inside `.kb-fold-bar`, `line` comes after `.kb-fold-seq` in the
  document, and `shut` follows the reader's press on the bar.
- A picture's card that covers the row gives a `cover` while it is shut for this reader: `over` is inside the row's `.kb-row-cover`, or its
  `.kb-row-under` where the cover drawn is one played after the rewind. Opened, it gives none; with another of the picture's still shut under
  it, the piece is that one's.
- A picture's card that fills the row gives a `fill` where there is no `cover` piece: `over` is inside its `.kb-row-layer`.
  With more than one, it is the outermost's.
- A card played after the rewind that folds, covers or fills the row gives no piece, and nothing is added to what it draws.
- Every `over` and `line` is in the page while it is in `brought`, holds nothing the engine put there, and has `pointer-events: none`.
- No `over` or `line` element is in the page of a post with no live rewind.
- `brought` is the same array for as long as its pieces are the same.
- An effect in a moment or on a History version is given none.
- `view` is never given by this task.

Acceptance: engine/ui/thread/brought-pieces.acceptance.test.tsx

## Task 2. The tape goes on every piece

Model: sonnet
PR: 2

**Files:**

- `instances/divided-world/ui/time-machine/Effect.tsx`: the tape becomes one component drawn in the body's band slot or in a piece's `over`;
  the read-out goes to the front piece's `line`, or stands in its tape.
- `instances/divided-world/ui/time-machine/time-machine.css`: the bar's band is 12 px of the noise, drifting its height and shivering as the
  others do, and its foot is 4 px. The read-out in a `line`. Under 600 px, no date in a `line`.
- `instances/divided-world/ui/time-machine/Rewound.board.stories.tsx`: a story each for the bar shut and open, the curtain, the TV, AdFlock
  and Hot Box, light and dark, and the bar at 390 by 844.
- `engine/ui/thread/fold.css`: the bar gives the name way before the read-out where both do not fit.

Boundary: instances/divided-world/ui/time-machine/Effect.tsx, engine/ui/cards/types.ts, engine/ui/test-world.tsx, engine/ui/data/fake.ts

Spec:

For `TimeMachineEffect` given `brought`:

- **A tape** is a `.dw-tm-layer`. There is one in the `over` of every piece. There is one in the body where `brought` holds no `cover`, no
  `fill` and no `view`, and none in the body otherwise. With `brought` absent or empty it is drawn as before.
- Each tape holds the scanlines, the snow and the foot, and the drifting band (`.dw-tm-track`) unless motion is reduced. A piece's tape has
  the attribute `data-tm-piece` with the piece's kind; the body's has none.
- **The front** is the first of these that is there: the `view`; the `bar` if it is `shut`; the `cover`; else the body.
- **The read-out** (`.dw-tm-readout`) is drawn once. Front a `view` or a `bar`: in the piece's `line`. Front a `cover`: in its tape. Front the
  body: in the body's tape, or in the `fill`'s where the body has none.
- The hidden line `Showing this post as it was on <date>` is drawn once, beside the read-out: in the `line` for a `view` or a `bar`, in the
  `over` for a `cover`, else in the effect's own box as before. It is never inside an `aria-hidden` element.
- The rewind's streaks run in every tape on the page when the play is first drawn, and `REW` is the read-out's word while they run, as before.
- With a `view`, the words' own box has no strip above them and none below (`--dw-tm-strip: 0px`, set inline on that box). In every other case the strip is as it
  is today.
- A piece leaving `brought` takes its tape with it, and the read-out goes to the new front in the same render.
- Nothing the tape draws takes a pointer.

Acceptance: instances/divided-world/ui/time-machine/tape-pieces.acceptance.test.tsx

**What the owner sees before the merge:** screenshots at deviceScaleFactor 2 of each new story, and a clip of the bar, the curtain, AdFlock and
Hot Box moving.

## Task 3. Full-screen cards come back in a rewind

Model: sonnet
PR: 3

**Files:**

- `engine/ui/cards/Effects.tsx`: `playsInMoment` stays as it is for a moment. A rewind's picture draws a takeover too (`momentParts` and
  `momentDrawing` are told which they are for; the cache keeps the two apart), and `MomentEffect` gives one the real `reader`, `marks`,
  `holdScreen`, `release`, `released` and `panel`. A `view` piece in `brought`.
- `engine/ui/cards/standing.ts` (`usePictured`): a takeover is from the picture.
- `engine/ui/cards/release.ts`: the release of a rewind's takeover, below. `engine/ui/cards/plays.ts`: what it keeps in the page's memory.
- `engine/ui/cards/types.ts`: `EffectProps.panel`, and the notes on `moment`, `reader`, `release` and `marks` say what a takeover in a rewind gets.
- `engine/ui/glass/Overlay.tsx`: `onOver`, an element over the box and inside its cut corners.
- `instances/divided-world/ui/stick-around/Effect.tsx`, `HoldView.tsx`, `hold.css`: the panel's two elements, `line` standing in the title bar
  between the title and the caster's tag. `takeover.ts`: the watch is keyed by the effect that holds, not by the post, so two holds on one
  post do not take each other's place.
- `instances/divided-world/ui/stick-around/Hold.board.stories.tsx`: the view under a rewind, light, dark and on a phone.
- The builder's own tests, since the acceptance tests cannot see them: `holdScreen` holds the page's tips back while a rewind's takeover is
  up, and "As it landed" shown under a rewind keeps the takeover around it.

Boundary: engine/ui/cards/types.ts, engine/ui/thread/Thread.tsx, engine/ui/loaded.tsx, engine/ui/data/fake.ts, engine/ui/test-world.tsx, engine/ui/cards/cue-view-fake.ts, instances/divided-world/ui/index.ts, instances/divided-world/index.ts, instances/divided-world/cards/time-machine.ts, instances/divided-world/cards/stick-around/hold.ts

Spec:

```ts
/** On EffectProps: given to a takeover drawn from a rewind's picture, live on a post. The card says where its panel is while it is up, and null when it is not. */
readonly panel?: (at: { readonly over: HTMLElement; readonly line: HTMLElement | null } | null) => void;
```

- Under a live rewind with a picture, a takeover in the picture is drawn once, from the picture (`moment` is given, `at` the moment's time),
  outside every other effect of the post. A takeover played between the point and the rewind is not drawn.
- It is given `reader` as on a live post (`author` where the reader plays the post's author, `caster` where they play the takeover's caster),
  the post's `marks`, and a `holdScreen` that works. `save` refuses as in any moment.
- `released` is empty at first, whatever the reader had released before the rewind.
- `release(play)` answers ok, and `released` then holds `play`. When every takeover of the picture is released, the engine asks
  `api.releaseEffect` once, for the **rewind's** play, and before that it asks nothing. Where that is refused, the answer is the refusal and
  `play` is not released. It never asks for the takeover's own play.
  (`release_effect` takes any card's play today, a rewind's among them, and a page's releases already answer for it: no SQL changes.)
- A page opened with the rewind's play among the reader's releases gives `released` holding every takeover of the picture.
- With the present shown, the takeover is the live post's again: its own `released`, and a `release` of its own play. The same once the
  rewind has ended.
- A new rewind is a play of its own, so the reader is held again.
- Between `panel(at)` and `panel(null)`, `brought` has a `view` with those elements. A takeover played after the rewind is given no `panel`.
- In "As it landed" a takeover is not drawn, and is named; on a History version it is not drawn. Both as before. `[holds]`
- A takeover drawn from a rewind's picture stays around a moment shown from the Lens, as a live post's does, and holds whoever it held.
- Stick Around, under a Time Machine with a picture: a reader who had checked its box is held again; the panel holds one tape, one read-out
  and one hidden line, and the body's tape is not drawn; checking the box closes the panel, and it does not come back on this page or on a
  page opened anew while the rewind is up; the post's author and Stick Around's caster are not held, and the Time Machine's caster is.

Acceptance: engine/ui/thread/rewound-takeover.acceptance.test.tsx, instances/divided-world/ui/stick-around/rewound-hold.acceptance.test.tsx

**What the owner sees before the merge:** screenshots of the three stories, and a clip of a reader being pulled in under a rewind and let go.

## Review focus

- A rewind already up when this ships, with a Stick Around on its post: its readers are held again once. Nothing else about it changes.
- The words are moved between the thread and the panel without a remount (`appendChild`): the body's tape, its strip and the band slots must
  follow, in both directions, with a Whoops! and an AdFlock on the post.
- Curtains open, shut again by Encore, and stacked, with a clean one over a rewound one: the tape never flashes on or off a frame early.
- A post in an ORIGIN box and on the front door has a row of its own: the pieces are that row's and never the thread's.
- Return to present pressed from the panel's own marks: the panel closes, focus and the page's scroll come back, and nothing stays inert.
- Two readings of "from the picture" that disagree (the row's, the effects', the marks', the Lens's) for a takeover.
- A release refused because an admin ended the rewind while the box was being checked.
- The cost of a tape over a long row beside Hot Box's smoke on a phone.
- A mask: `released` of a rewind is read by its own reader alone.
