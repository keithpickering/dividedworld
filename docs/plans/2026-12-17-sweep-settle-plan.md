Record, written 2026-12-17.

# When a story is settled: plan

Carries out `docs/plans/2026-12-17-sweep-settle-design.md` (issue #1834). One PR from `main`, `Closes #1834`. Its
acceptance pack is `docs/plans/2026-12-17-sweep-settle-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-sweep-settle-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After Task 3, run the whole sweep once (`npx vitest run web/a11y.test.tsx`, every part)
and put its tail in the PR, then run `HeadsWillRoll` alone ten times
(`npx vitest run web/a11y.test.tsx -t "HeadsWillRoll"`) and give the count. Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

The tasks go in this order so that the sweep stays green after each: once Task 3's settle waits for a card's code, the
ORIGIN story only settles if Task 1 has stopped the heads stepping in a box with no area.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Task 1 is Divided World's (`instances/divided-world/ui/heads-will-roll/`). Task 2 is engine
(`engine/ui/cards/`). Task 3 is the composition root's (`web/`). No interface between engine and instance changes: the
loading mark is the engine's own, and the instance's effect reads only its own box.

**The masks.** Nothing added is a response, a payload, a Realtime event or a timing another player can see. The heads
rest or step by the reader's own content area, and the loading mark is on the reader's own page and read by tests.

**Ways out.** No state is added that a player, a character or a post can be put in. Heads in a box with no area stand
still until the box has area, which is a layout's matter and no player's state.

## Task 1. The heads step only in a box with area

Model: sonnet

**Files:** `instances/divided-world/ui/heads-will-roll/Effect.tsx` (`HeadsWillRollEffect`: a `room` state, true while
the measured box (`bodyBox` in the box layout effect's `measure`) has width and height above 0. The frame effect's gate
and `drift` add it, and the header's "The cost" paragraph says so), `Effect.test.tsx` beside it (the builder's tests:
the gate, the drift, and a reel still running while the frames stop),
`instances/divided-world/ui/heads-will-roll/HeadsWillRoll.board.stories.tsx` (`atRest` and its comment go, and `still`
is `false`; the file's header says the stories draw the live effect, at rest in jsdom because its box has no area).

Boundary: instances/divided-world/ui/heads-will-roll/Effect.tsx, engine/ui/cards/types.ts, engine/ui/reactions/deck.ts

Spec:

```ts
// instances/divided-world/ui/heads-will-roll/Effect.tsx (unchanged signature)
export function HeadsWillRollEffect(props: EffectProps): JSX.Element;
```

The effect measures its box as on main: the nearest `[data-kb-content-area]` ancestor's client box, or its own
element's `getBoundingClientRect()` where there is none (`bodyOf`, `bodyBox`). It measures again whenever a
`ResizeObserver` it holds reports. "Has area" is width > 0 and height > 0 in that measure.

| Motion | `still` | in view | `covered` | box | frames requested, heads' `transform` changing across frames |
| --- | --- | --- | --- | --- | --- |
| full | false | yes | false | 300 × 200 | yes `[holds]` |
| full | false | yes | false | 0 × 0 | no: no `requestAnimationFrame` call is pending after the mount settles, and each head's `style.transform` is the same after any number of frames |
| full | false | yes | false | 300 × 200, then 0 × 0 (the observer reports) | yes, then none from the report on: a pending frame is cancelled and the transforms stop changing |
| full | false | yes | false | 0 × 0, then 300 × 200 (the observer reports) | none before the report, then yes from the report on (the frames after the report alone are `[holds]`) |
| full | false | no | false | 300 × 200 | no `[holds]` |
| full | true | yes | false | 300 × 200 | no `[holds]` |
| reduced | false | yes | false | 300 × 200 | no frames, and a set-down every 10 s moves the heads `[holds]` |
| reduced | false | yes | false | 0 × 0 | no frames; the set-down timer runs as with area `[holds]` |

In every row the heads are drawn as on main (each kind's head a button labeled as on main, in mass order, the React
head last) and painted once at their place: a head carries a `transform` from its first paint whether or not frames
run `[holds]`. A reel started on a head runs to its end and lands while the box has no area `[holds]`.

Acceptance: `instances/divided-world/ui/heads-will-roll/Effect.room.acceptance.test.tsx`

## Task 2. A content area says while a card's code is loading

Model: sonnet

**Files:** `engine/ui/cards/settling.ts` (`LOAD_PREFIX`, `LOADING_MARK`, `Settling.loading`, `createSettling`,
`markArea`; the header says what the loading mark is for and that nothing in play reads it),
`engine/ui/cards/settling.test.tsx` (the builder's tests), `engine/ui/cards/Loading.tsx` (its
header: its ids begin with `LOAD_PREFIX`, which is what makes the area say loading; the callers' ids in
`engine/ui/cards/Effects.tsx` and `engine/ui/thread/cover.tsx` already do, and they are written with the constant).

Boundary: engine/ui/cards/settling.ts, engine/ui/cards/Loading.tsx

Spec:

```ts
// engine/ui/cards/settling.ts
/** A busy key that begins with this is a card whose code is still loading (Loading.tsx's ids). */
export const LOAD_PREFIX = 'load:';
/** The attribute a content area carries while any store marking it has a loading key busy. */
export const LOADING_MARK = 'data-kb-loading';
export interface Settling {
  set(key: string, busy: boolean): void;          // unchanged
  busy(): boolean;                                 // unchanged
  /** Whether any busy key begins with LOAD_PREFIX. */
  loading(): boolean;
  /** Hear every change in busy() or in loading(); a set that changes neither tells no one. */
  subscribe(listener: () => void): () => void;
}
export function createSettling(): Settling;
export function markArea(area: Element, store: Settling): () => void;      // signature unchanged
export function markAreaIn(root: HTMLElement, store: Settling): () => void; // signature and behavior unchanged

// engine/ui/cards/Loading.tsx (unchanged signature)
export function Loading(props: { readonly settles: Settling; readonly id: string; readonly children?: ReactNode }): JSX.Element;
```

| Store calls, in order | `busy()` | `loading()` | listeners told |
| --- | --- | --- | --- |
| none | false | false | — |
| `set('load:post:x', true)` | true | true | once |
| then `set('load:post:x', false)` | false | false | once more |
| `set('post:x', true)` | true | false | once `[holds]` |
| `set('post:x', true)`, `set('load:post:y', true)` | true | true | twice (the second changes `loading()` only) |
| then `set('load:post:y', false)` | true | false | three times |
| then `set('load:post:y', false)` again | true | false | three times (no change, no one told) |
| `set('load:a', true)`, `set('load:b', true)`, `set('load:a', false)` | true | true | once (only the first changed either) |

`markArea(area, store)`: the area carries `SETTLING_MARK` exactly as on main `[holds]`, and carries `LOADING_MARK`
whenever any store currently marking it (by `markArea`, or by `markAreaIn` on a root whose content area it is) has
`loading()` true. Each change of a marking store's `loading()` updates the attribute at once. The function `markArea`
returns takes that store's part of both marks away; the area keeps a mark another store still holds.

`Loading`: while its fallback is drawn the store's `loading()` is true. When it unmounts, the key is cleared one
animation frame later (as on main for `busy()`), and at once where there is no `requestAnimationFrame`. A `Loading`
whose `id` does not begin with `LOAD_PREFIX` makes `busy()` true and `loading()` false.

Acceptance: `engine/ui/cards/settling.loading.acceptance.test.tsx`

## Task 3. The sweep settles on a page whose cards have loaded, over frames as well as time

Model: sonnet

**Files:** `web/a11y-stories.tsx` (`settled`: the two conditions below, the header line on what settled means, and
the counter of frames cancelled however the wait ends). The builder's own tests, if the pack does not hold what they
need, go in a new test file beside it.

Boundary: web/a11y-stories.tsx

Spec:

```ts
// web/a11y-stories.tsx (unchanged exports)
export type Found = { file: string; key: string; name: string; Story: Composed };
export const stories: Found[];
export async function show(found: Found): Promise<HTMLElement>;
```

`show` renders the story and waits (testing-library's `waitFor`, its timeout as configured: 5 s) until, at one check,
every one of these holds; otherwise it rejects with the last failed assertion:

1. no `[aria-busy="true"]` that is not a button or a link (as on main);
2. the container's text is longer than the floor (as on main);
3. no element in the container carries `data-kb-loading` (new);
4. the container's `innerHTML` has not changed for at least 100 ms (as on main) **and** for at least 3 animation
   frames (new).

A story with a play function is settled again after it, by the same rule. `show` resolves with the container as on
main. No animation-frame callback it requested is left pending once it resolves or rejects.

| A story that | `show` |
| --- | --- |
| draws a screen and holds still | resolves `[holds]` |
| draws a content area that carries `data-kb-loading` for 600 ms, then drops it and draws more words | resolves only after the mark is gone, with the words there |
| carries `data-kb-loading` and never drops it | rejects |
| changes its markup on every animation frame, on a thread stalled 150 ms every 300 ms | rejects |
| carries `data-kb-settling` and never drops it, and otherwise holds still | resolves `[holds]` |
| `Boards/26 Origin effects / HeadsWillRoll` | resolves, with at least one `.dw-hwr-head` drawn and no `data-kb-loading`; its `innerHTML` is the same 10 animation frames and 200 ms later |
| each `Boards/31 Heads Will Roll` story | resolves, and holds still 10 animation frames and 200 ms later `[holds]` |

Acceptance: `web/a11y-stories.settle.acceptance.test.tsx`

## Review focus

- The whole sweep's run after Task 3: a story that settled during a card's load on main now waits for the card. Any
  story that times out on `data-kb-loading` is a card whose fallback never went in jsdom, which is a finding to report,
  not a story to skip.
- The sweep's time: 3 frames sit inside the 100 ms already waited on an idle machine. Compare the parts' durations
  with a run on main on the same machine. A part much slower than main means frames are the slower bound there.
- Heads Will Roll in a browser: a box measured empty before layout gains area through the `ResizeObserver` and starts
  the frames. `e2e/season-two-cards.spec.ts` still sees the heads move, and a post that is hidden and shown again
  resumes.
- The card's own stories now draw the live effect in jsdom, not History's still. The sweep reads their buttons and
  labels as a reader with motion on meets them.
- `Settling.subscribe` now tells of loading-only changes. `markAreaIn` re-finds the area on each told change while
  busy. Check it costs nothing new on a busy thread of many posts, where cards load once each.
