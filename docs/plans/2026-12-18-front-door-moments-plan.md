Record, written 2026-12-18.

# As it landed on the front door: plan

Carries out `docs/plans/2026-12-18-front-door-moments-design.md`. One PR, from `main`. Its acceptance pack is
`docs/plans/2026-12-18-front-door-moments-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-front-door-moments-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task, and put its tail in the PR.
No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Engine only (`engine/ui/front-door/`, `engine/ui/tips/problems.ts`). `FrontDoorUi` doesn't change
shape, no engine file names a card, and no instance file changes. Divided World's door already meets the new layer
check (its Autocorrects are layers 1 to 3 in list order, its Feelin' Fabs 1 and 2).

**The masks.** The staged times and moments are computed from the instance's committed words alone, the same for every
visitor. The door still calls no API method. No response, payload, Realtime event or timing is added.

**Ways out.** A moment shown on the door has Back to now and Reset, and goes when its Lens closes, as in a thread. A
reload shows the live door. No other state is added.

## Task 1. The door's staged times and moments

Model: sonnet

**Files:**

- `engine/ui/front-door/moments.ts` (new): `STAGED_NOW`, `stagedPostAt`, `stagedPlayAt` and `stagedMoment`, as the
  Spec gives them. Its header comment cites the design's section 2.
- `engine/ui/tips/problems.ts` (`frontDoorProblems`): two new problems, as the Spec gives them. A play whose card
  stacks (`CardRules.stack` above 1, `rules/cards.ts`) has a layer that does not rise with list order among the post's plays of that card. A post has more than 1,439 plays,
  the most whose staged minutes fit in the day before the next post.
- The builder's own tests: `engine/ui/front-door/moments.test.ts`, the door cases in the problems test beside
  `problems.ts`, and Divided World's door giving no problem, in `instances/divided-world/ui/front-door.test.tsx`.

Boundary: engine/ui/front-door/moments.ts, engine/ui/tips/problems.ts

Spec:

```ts
// engine/ui/front-door/moments.ts
import type { Act, PlayMoment } from '../data/api.ts';

/** The door's own "now", the instant its rows, ends and effects are judged at: '2026-01-01T00:00:00.000Z'. */
export const STAGED_NOW: string;

/** When the door's post `i` (0-based) of `n` was written: `n - i` days before STAGED_NOW, as an ISO string (`toISOString()`). */
export function stagedPostAt(i: number, n: number): string;

/** When post `i`'s play `j` (0-based, in list order) landed: `j + 1` minutes after `stagedPostAt(i, n)`, as an ISO string. */
export function stagedPlayAt(i: number, j: number, n: number): string;

/**
 * Play `j`'s moment on the door: `post` is the post's Act as the door draws it, `plays` its card Acts in list order.
 *   version:  post (the same object)
 *   layers:   [{ act: plays[j], state: null }, then { act: plays[k], state: null } for k = 0 .. j-1, in list order]
 *   above:    []
 *   recorded: true
 *   at:       plays[j].createdAt
 */
export function stagedMoment(post: Act, plays: readonly Act[], j: number): PlayMoment;
```

| call | answer |
| --- | --- |
| `stagedPostAt(0, 3)` | `'2025-12-29T00:00:00.000Z'` |
| `stagedPostAt(2, 3)` | `'2025-12-31T00:00:00.000Z'` |
| `stagedPlayAt(2, 0, 3)` | `'2025-12-31T00:01:00.000Z'` |
| `stagedPlayAt(1, 3, 3)` | `'2025-12-30T00:04:00.000Z'` |

Invariants:

- For any `n` ≥ 1 and posts of at most 1,439 plays, the times in list order (post 0, its plays, post 1, its plays, ...)
  are strictly increasing, and every one is before `STAGED_NOW`.
- `stagedMoment` holds no play listed after `j`, and every layer's `state` is null, whatever states the door gives.

Errors: `stagedPostAt` throws a `RangeError` unless `0 ≤ i < n` and both are integers. `stagedPlayAt` also throws one
unless `0 ≤ j < 1440`. `stagedMoment` throws one unless `j` is an integer and `0 ≤ j < plays.length`.

`instanceUiProblems(ui, instance)`, the door's new problems (each one string, in the words given, with `<i>` the post's
index):

- A post whose plays of one stacking card (`stack` above 1) have layers (absent counts as 1) that do not strictly rise in list order:
  `front door post <i> plays "<card>" at layer <a> after layer <b>; a later play stacks higher`, one for each play that
  breaks the rise, in list order by post then play, `<b>` being the layer of the play of that card just before it
  (plays of other cards between them are no part of the rise). A non-stacking card's plays
  are not held to this rule.
- A post with more than 1,439 plays: `front door post <i> has <count> plays; a post holds at most 1,439`, `<count>` in plain digits (`1440`).
- Divided World's own door gives no problem. An acceptance test may not import an instance, so this is the builder's
  own test, beside `instances/divided-world/ui/front-door.ts`.

Acceptance: `engine/ui/front-door/moments.acceptance.test.ts`, `engine/ui/tips/front-door-layers.acceptance.test.ts`

## Task 2. As it landed on the door

Model: sonnet

**Files:**

- `engine/ui/front-door/FrontDoor.tsx`:
  - `STAGED_AT` goes. Each staged post's `createdAt` is `stagedPostAt(i, n)`, and each play's `stagedPlayAt(i, j, n)`
    (`n` = `door.posts.length`). Saved states and draws are stamped with their play's time. The row's and the
    effects' `now` is `Date.parse(STAGED_NOW)`.
  - In `stores`, the plays' Acts are also kept for each post, in list order, so each play's moment is
    `stagedMoment(post act, that post's play Acts, j)`.
  - A `SeedMoments` component, drawn first inside `LensProvider` and before any `Post`, calls
    `useLensStore().seedMoment(play id, moment)` for every staged play during its render, as `spin/Origin.tsx` seeds
    its page's moment. The As it landed button then finds the moment kept and reads nothing.
  - `Post` passes `moments` (true) to `PostMarks`, and gives `PostEffects` a `bodyOf` that draws a version's words as
    the live body does (`BbCode` over `version.currentPayload.body`, `forgedList` of it). It takes the moment's row as
    `thread/Post.tsx` does: `useShownMoment`, whether the shown play is one of this post's, `lens.kept` and `lens.run`
    for it, and `useMomentRow` spread over `usePostRow`'s arguments.
  - The header comment loses "As it landed" from the list of what the door has no place for, and says what the door's
    moments are (the design's sections 2 and 3).
- `engine/ui/test-world.tsx` (`WorldOptions`, `renderIn`): an optional `frontDoor` (`InstanceUi['frontDoor']`) that
  replaces the test instance's door. The pack lays it as a stub-patch, and the builder keeps it.
- `engine/ui/front-door/FrontDoor.test.tsx`: the case that asserts no As it landed now asserts it is there. Spin thread
  and Go to post are still absent.

Boundary: engine/ui/front-door/FrontDoor.tsx, engine/ui/front-door/moments.ts

Spec: `FrontDoor()`, drawn with `renderInWorld` and an instance UI whose `frontDoor` the test gives (test cards whose
`Effect` draws what it is given):

- Every play staged on a post has a button named "As it landed" in its Lens row. The Lens still has no "Spin thread"
  button and no "Go to post" link.
- Pressing it draws the post's moment in place of its body: the tag reads "As it landed", with buttons "Reset" and
  "Back to now". No method of the world's API is called, before the press or after (`playMoment` included).
- In play `j`'s moment, the effects drawn are those of the post's plays `0 .. j`, and none listed after `j`. Each is
  given no saved state, even where the door gives the play one (play `j`'s landing is checked by eye, Task 3).
- Back to now draws the live post again: every play's effect, with the door's saved states.
- Reset draws play `j`'s effect again from its landing (it remounts).
- The Lens row of post `i`'s play `j` gives its time as `<time dateTime="stagedPlayAt(i, j, n)">`.
- A door with one post and no plays draws as before ([holds]).

Acceptance: `engine/ui/front-door/FrontDoor.moments.acceptance.test.tsx`

## Task 3. The owner's look

Model: inline

**Files:** none beyond Task 2. The builder opens Divided World's door in the PR's deploy preview (signed out) and
gives the owner the address.

Acceptance: by eye: on the signed-out front door, each play's As it landed replays it in its post. Steel Chair's
chair flies onto #6 over the two Feelin' Fabs and the Overreaction. Autocorrect's third tape lands over the first two
on #5, and its first tape lands alone. Whoops on #1 splats at full ink, then Back to now shows the wash. Reset runs
each one again, and the Lens rows show times minutes apart.

## Review focus

- A card that reads its play's time (an end, a countdown, a "played" line) now sees a time days before the door's
  "now" instead of at it: check that no staged play reads as ended or changed on the live door.
- `SeedMoments` must seed before any mark's As it landed can prefetch (`useRest` → `read.early()` reads
  `api.playMoment` while a key is unkept): a signed-out visitor must cause no request.
- Plays of different cards on one post are ordered by layer first, then time (`inPlayOrder`, cards/plays.ts): with
  layers rising in list order and times in list order, the live door and each moment must draw the plays in the same
  stack.
- A row card in a moment (Below the Fold's fold, It's Curtains' curtain) keeps its moment state apart from the live
  row's (`stateKey`), so Back to now finds the curtain the visitor opened still open.
