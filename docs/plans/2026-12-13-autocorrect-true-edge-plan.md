Record, written 2026-12-13.

# Autocorrect's true edge: plan

Carries out `docs/plans/2026-12-13-autocorrect-true-edge-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-autocorrect-true-edge-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-autocorrect-true-edge-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is Divided World's card, under `instances/divided-world/cards/autocorrect/`. The engine is
not touched.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the tape is one of the game's own pieces in its
own colors. The reference is `docs/research/2026-12-13-autocorrect-true-edge-bench/01-bench.html`, drawn with "True
edge, peel starts at the crease". It is a reference for the look, not code to copy: the build paints with the card's
own `paper.ts`, `fold.ts` and `foldpaint.ts`.

**Words used here.** A *stretch* is one run of tape still stuck on a piece, `[from, to, edges]` in the piece's pixels.
The *picked edge* is the end of a stretch a pick lifts. The *take* is how much tape a finished pick peels. The *tail*
is the loose end of peeled tape lying back over the tape, before the roll has wound it in.

## Task 1. The geometry: the take, the capped crease and the curl

Model: sonnet

**Files:** `instances/divided-world/cards/autocorrect/fold.ts` (`creaseAt` gains `most`; new `KEEP`, `CURL`,
`pickTake`, `Curl`, `curlAt`), `fold.test.ts`. `curlAt` reads `rollDiameter` from `tape.ts`.

Boundary: instances/divided-world/cards/autocorrect/fold.ts

Spec:

```ts
// instances/divided-world/cards/autocorrect/fold.ts
/** The least tape a pick leaves stuck on its stretch, px: a pick alone never takes a strip off. */
export const KEEP: 4;
/** Over how many pixels of peel, past the take, the tail curls into the roll. */
export const CURL: 16;
/** As today, with the crease's point on the top edge, `A[0]`, never past `most` (default: no cap). */
export function creaseAt(t: number, w: number, h: number, endTop: number, most?: number): Crease;
/**
 * How much tape a finished pick takes: from the picked edge to the finished fold's upright crease, and never so much
 * that less than KEEP is left of a stretch `room` long. `end` is the picked end's outline in the fold's frame
 * (`foldEnd`), `h` the piece's height.
 */
export function pickTake(end: Jag, h: number, room: number): number;
/** How `rolled` pixels of tape taken up from an end are drawn, where a finished pick there takes `take`. */
export interface Curl {
  /** The loose tail's length, px of tape, measured from the end. */
  readonly tail: number;
  /** How far the tail is turned back about the peel line, degrees: 150 lies back as the finished fold does. */
  readonly angle: number;
  /** How much of the finished fold's shade and shadow the tail has, 0 to 1. */
  readonly fold: number;
  /** The roll's diameter, px: 0 while there is no roll yet. */
  readonly diameter: number;
}
export function curlAt(rolled: number, take: number): Curl;
```

`creaseAt(t, w, h, endTop)` with no `most`, and with `most` at or above today's `A[0]`, returns exactly what it returns
on main (`[holds]`). With a smaller `most`, `A[0]` is `most`; `A[1]`, `n` and `angle` are as on main.

`pickTake(end, h, room)` is `max(0, min(creaseAt(1, 0, h, end[0][0]).A[0], room - KEEP))`. `creaseAt(1, …).A[0]` is
`endTop + h * 1.24 / √2`. An empty `end` counts its first point as 0.

| `end` | `h` | `room` | `pickTake` |
| --- | --- | --- | --- |
| `[[0, 0], [0, 20]]` | 20 | 200 | 17.5362 |
| `[[2.5, 0], [1, 20]]` | 20 | 200 | 20.0362 |
| `[[0, 0], [0, 20]]` | 20 | 20 | 16 |
| `[[0, 0], [0, 20]]` | 20 | 4 | 0 |
| `[[0, 0], [0, 20]]` | 20 | 3 | 0 |
| `[[0, 0], [0, 20]]` | 20 | `Infinity` | 17.5362 |

`curlAt(rolled, take)`, with `u = smoothstep((rolled - take) / CURL)` clamped to 0..1 (`smoothstep(v) = v * v * (3 - 2v)`)
and `rollDiameter(r) = √(9 + 0.55 r)`:

- `rolled <= 0`: `{ tail: 0, angle: 150, fold: 0, diameter: 0 }`.
- `0 < rolled <= take`: the tape taken up is all tail. `{ tail: rolled, angle: 150, fold: rolled / take, diameter: 0 }`.
- `rolled > take`: `tail = take * (1 - u)`, `angle = 150 - 40 * u`, `fold = 1 - u`,
  `diameter = rollDiameter(rolled) * (1 - tail / rolled)`.

| `rolled` | `take` | `tail` | `angle` | `fold` | `diameter` |
| --- | --- | --- | --- | --- | --- |
| 0 | 20 | 0 | 150 | 0 | 0 |
| -5 | 20 | 0 | 150 | 0 | 0 |
| 10 | 20 | 10 | 150 | 0.5 | 0 |
| 20 | 20 | 20 | 150 | 1 | 0 |
| 28 | 20 | 10 | 130 | 0.5 | 3.1755 |
| 36 | 20 | 0 | 110 | 0 | 5.3666 |
| 100 | 20 | 0 | 110 | 0 | 8 |
| 8 | 0 | 0 | 130 | 0.5 | 3.6606 |
| 16 | 0 | 0 | 110 | 0 | 4.2190 |

Invariants: for a fixed `take > 0`, `tail` and `diameter` are continuous in `rolled` (no step of `rolled` by 0.01
changes either by more than 0.05); `tail <= rolled`; past `take + CURL` the diameter is exactly `rollDiameter(rolled)`,
today's roll.

Numbers in the tables are to four places; a test compares within 0.0001.

Acceptance: instances/divided-world/cards/autocorrect/fold.true-edge.acceptance.test.ts

## Task 2. The hands: a finished pick takes its corner

Model: sonnet

**Files:** `instances/divided-world/cards/autocorrect/hands.ts` (`stepWork` where a pick comes up; `Work` gains the
hold's offset; `view` says each roll's root; the header comment's "The author's peel" and "Travel" paragraphs),
`hands.test.ts` (the builder's tests that assume a pick moves nothing are rewritten to the new rule, each named in the
PR), `Effect.test.tsx` where a test counts on the old rule.

The piece's `id` is its paper's seed (`Effect.tsx` draws piece `index` of a strip with the seed `${strip.key}:${index}`,
which is `PieceSpec.id`), so the hands read the picked end's outline with `foldEnd(side, edge, edges, w, h, id)`.

Boundary: instances/divided-world/cards/autocorrect/hands.ts, instances/divided-world/cards/autocorrect/fold.ts

Spec:

```ts
// instances/divided-world/cards/autocorrect/hands.ts
export interface PieceView {
  // …as on main, and each roll says where its tape is rooted:
  readonly rolls: readonly {
    readonly x: number; readonly side: Side; readonly rolled: number; readonly live: boolean;
    /** Where the rolled tape is rooted, the piece's px: the piece's end, the neighbor stretch's edge, or where a roll last fell. */
    readonly from: number;
    /** The root's outline: 0 the piece's own torn end, 1 a straight cut (a neighbor's edge), 2 a tear (where a roll fell). */
    readonly cut: 0 | 1 | 2;
  }[];
}
```

Everything else public on `Hands` keeps its signature.

**When a pick comes up** (the tick in which the hold reaches `pickMs`), on side `side` of stretch `s` of a piece
`w` by `h` with id `id`, where `edge` is the picked edge (`s[0]` on side `a`, `s[1]` on side `b`) and
`take = pickTake(foldEnd(side, edge, s[2], w, h, id), h, s[1] - s[0])`:

- `picked` is said once, as on main (`[holds]`).
- When `take > 0`: the picked edge moves in by `take` (side `a`: `s[0] + take`; side `b`: `s[1] - take`) and its kind
  is 1, a peel line. The other edge and its kind are untouched. The next `drain()` holds one `change` for the strip.
  `view(id).rolls` holds one live roll: `{ x: <the new edge>, side, rolled: take, live: true, from: <the old edge's
  root>, cut }`. `view(id).corner` is null.
- When `take` is 0 (a stretch `KEEP` long or less): the stuck model does not change and no `change` is said. The rest of
  that hold is as on main, with no offset: the acceptance tests leave it to the builder's own.
- `travel().peel` does not count the take. `travel().corner` is as on main.

**The rest of that hold.** Let `x0` be the hand's `x` in the tick the pick came up and `e0` the edge just after the
take. Until the hand lets go, the line's lead is the hand's travel less the line's: on side `a`,
`(hand.x - x0) - (edge - e0)`; on side `b`, the same mirrored. So:

- A hand held still moves nothing: after any further time the stuck model is the same, `strain` is null and
  `travel()` reads no peel and no unroll.
- A hand moved 20px into the tape, given a second, leaves the edge at `e0 + 20` (side `a`), within 0.5px, and
  `travel().peel` near 20.
- A hand moved 10px back toward the end leaves the edge at `e0 - 10` within 0.5px: the roll unrolls, as on main.
- A hand moved back past the end unrolls to the root: on a strip's own end the stretch is whole again with its kind 0,
  `view(id).rolls` is empty, and `sharesOf` is `[[0, 1, 0]]`.

**Letting go** right after the pick leaves the roll waiting: `view(id).rolls` is
`[{ x: e0, side, rolled: take, live: false, from, cut }]`, and on a piece 200 wide picked at its start `sharesOf` is
`[[round4(take / 200), 1, 3]]`.

**A waiting roll grabbed** follows the hand itself, with no offset, as on main (`[holds]`): pressed 5px ahead of its
line and held still, the line comes to the hand.

**A key's peel** (`keyDown(strip, 'peel')`): the pick takes the corner as a hand's does, then the line goes on at
`pace`. 200ms after the pick came up the edge is past `take` and no further than `take + pace * 0.25`.

**A tear.** A piece `[[50, 200, 6]]` with `drops: [50]`, picked at its start: `take` is read from the tear's own
outline (`foldEnd('a', 50, 6, …)`), the edge is `50 + take`, the roll's `from` is 50 and its `cut` is 2. Unrolled all
the way back, the stretch is `[[50, 200, 6]]` again.

**The roots.** A roll whose tape is rooted at the piece's end has `from` 0 (side `a`) or the piece's width (side `b`)
and `cut` 0. One rooted at a neighbor stretch's edge has that edge and `cut` 1. One rooted where a roll fell has the
drop and `cut` 2. A waiting roll saved on main's rule, such as `[[60, 200, 3]]` with no drops, reads
`{ x: 60, side: 'a', rolled: 60, live: false, from: 0, cut: 0 }`.

**Short stretches.** A piece 20 wide and 20 high, picked at its start: the stretch is `[[16, 20, 3]]`. A piece 4 wide:
unchanged, `[[0, 4, 0]]`, and no `change`.

**Unchanged** (`[holds]`): a pick let go before it is up takes nothing; a hand that moves past `slop` before the pick
is up peeks and takes nothing; a reader's press never picks; a held piece (`held: true`) never picks; the line never
moves before the pick is up.

The test's settings: `{ pace: 90, pickMs: 450, give: 34, peekStayMs: 300, peekSettle: 300, reduced: false, slop: 8,
cornerDelayMs: 150, author: true }`, a piece `{ id: 's:0:0', strip: 's:0', index: 0, w: 200, h: 20, stuck: [[0, 200,
0]], open: true, under: [], held: false }`, time in ticks of 16ms.

Acceptance: instances/divided-world/cards/autocorrect/hands.true-edge.acceptance.test.ts

## Task 3. The roll's start is drawn: the tail, and the roll that grows under it

Model: sonnet

**Files:** `instances/divided-world/cards/autocorrect/foldpaint.ts` (new `paintTail`, beside `paintFold`, from the
kept `FoldFaces`; `paintFold` passes the crease its cap), `Effect.tsx` (`Piece`: each roll is drawn from `curlAt`),
`autocorrect.css` (`.dw-ac-roll` and the tail), `drop.ts` (the falling copy carries the tail), and their tests
(`foldpaint.test.tsx`, `Effect.test.tsx`, `drop.test.tsx`).

What is built:

- For each roll in `view.rolls`, `Piece` reads its root's outline, `end = foldEnd(side, from, <cut as that side's
  kind>, w, h, seed)`, and `curl = curlAt(rolled, pickTake(end, h, Infinity))`.
- **The cylinder** is `curl.diameter` wide where it was `rollDiameter(rolled)`, placed as today, and is not drawn
  under 0.6px. The element a roll is found by (`[data-kb-ac-roll="live"]`, `"waiting"`) is there whenever the roll is in
  the view, cylinder or not, since the drop and the tests find the roll by it.
- **The tail**, while `curl.tail` is above 0.4px, is painted by `paintTail` on a canvas over the piece (the fold's
  canvas, or one like it, with `FOLD_PAD` around it and no pointer): the `tail` pixels of the tape's sticky side
  nearest the root, with the root's own outline as its free end, hinged at the peel line and turned back over the stuck
  tape by `curl.angle`, with no perspective, as `paintFold` turns the fold about its crease. Its shade is the fold's
  darkest, `rgb(80 60 25 / .2)`, at the hinge, falling to that times `curl.fold` at the free end. Its shadow is the
  fold's own at `t = curl.fold` (`paintFold`'s blur and offsets). While no cylinder is drawn, the thin lit line the
  fold has runs along the peel line.
- **The handoff.** The last frame of a pick (`paintFold` at `t = 1`) and the first frame after it (`paintTail` at
  `rolled = take`) are the same picture: the same crease, the same outline, the same shade and shadow. `paintFold`
  caps its crease at the picked stretch's length less `KEEP` (`creaseAt`'s `most`), so a short stretch hands over the
  same way.
- **The faces** are made once and kept while a tail shows, as a pick's are, so a frame of pull is image draws and never
  a redrawn paper. A waiting roll with a tail (a pick let go) draws it too, on load and on every screen.
- **The drop.** A roll that falls while it has a tail (a tear in its first pixels) falls with it: `dropRoll`'s copy
  carries the tail's pixels. Under reduced motion nothing falls, as today.
- **Both ends, every outline.** Side `b` is side `a` mirrored. A root with `cut` 2 turns the tear's ragged cut; `cut` 1
  a straight one.

The builder's tests cover what can be read without pixels: the cylinder's width from `curlAt`; no cylinder and a tail
canvas at `rolled = take`; no tail past `take + CURL`; the roll's element present through all three; `paintTail`'s
calls on a recording context (the clip to the tail's columns, the turn, the shadow), as `foldpaint.test.tsx` does for
`paintFold`; the falling copy holding the tail.

Acceptance: by eye: on the PR's preview, on a phone and a desktop, the owner picks a strip's end and pulls slowly. The
fold stays where it stands when the buzz comes, its torn edge curls into a roll over the next few pixels, and pushing
the roll back brings the edge out again and lays the corner down. It matches the bench's section 2, bottom row, on a
light and a dark board, at the right end as at the left, and at a tear.

## Task 4. The peek's flap is the tape's own sticky side

Model: sonnet

**Files:** `instances/divided-world/cards/autocorrect/Effect.tsx` (`Piece`'s flap), `autocorrect.css` (`.dw-ac-flap`),
`foldpaint.ts` if the underside's canvas is made there, and `Effect.test.tsx`.

What is built:

- The flap keeps its element, `.dw-ac-flap` with `data-kb-ac-flap`, its width (the lift), its hinge, and `flapOf`'s
  angle and perspective: nothing about where it stands changes, and the tests that read its width and transform hold.
- Its content is the underside (`drawUnderside`) of the tape the peek lifted: the stuck tape from the lifted edge to
  the fold, cut as the body is cut (its stuck stretches and any torn outline), with the lifted edge's own outline
  (`foldEnd` for that side, by that edge's kind) as the flap's free end. Where a peek lifts across a peeled gap, the gap
  is open in the flap too.
- It darkens toward its hinge as today. Today's band of gloss and the plain gradient go. The shade and the shadow
  follow the tape's outline, never the box's: no shade or shadow shows in a notch of the torn end.
- The underside is painted once when a peek's flap appears on a piece (and again if the piece, its size or the lifted
  end changes), never per frame: a frame of a peek changes the flap's width and transform only.
- Side `b` is side `a` mirrored. A chain's lower pieces each get their own flap, as today.

The builder's tests: the flap holds a painted canvas of its piece's underside; a frame of lift repaints nothing (a
recording context sees no new draw); the flap's free end is clipped by the lifted end's outline for a strip's end and
for a tear; the old gloss is gone.

Acceptance: by eye: on the PR's preview, on a phone and a desktop, the owner drags a strip's end as a reader. The
flap's free end is the torn end it lifted, at every lift from a few pixels to the whole strip, at either end, while it
stays up and as it lays down. It matches the bench's section 1, "True edge" row, on a light and a dark board.

## Task 5. The comments and the story

Model: inline

**Files:** `instances/divided-world/cards/autocorrect/Effect.tsx` and `autocorrect.css` (the header comments say what
the flap, the tail and the roll now are), `hands.ts` (its header, if Task 2 left any of it), and
`instances/divided-world/ui/autocorrect/Autocorrect.board.stories.tsx` (the `half` story's saved state, or one beside
it, holds a strip whose peel stopped inside the take and one inside the curl, so the waiting tail is on the board for
the eye and for the visual check).

Acceptance: by eye: the story shows a waiting tail at each of the two stages, on a light and a dark board.

## Review focus

- What the change does to tape an instance already holds: a saved peel line within the take and `CURL` of an end now
  draws a tail where it drew a small roll. Nothing is migrated; check a state saved on main's rule draws sensibly.
- The take is in the author's pixels and saved as shares: on a screen that breaks the strip's lines elsewhere, the same
  share is another length, and the tail it draws is that screen's own. Check nothing assumes the two agree.
- A pick let go now saves where it saved nothing: check the debounced save sends one state for a pick and its
  unroll, and that a pick followed at once by a pull sends no more than a pull did.
- The hold's offset: a resize, a `sync` that retakes the model, a second pointer and a key pressed mid-hold must not
  leave an offset on a later grab.
- Two picks on one short stretch, one at each end: the second must still leave `KEEP`.
- A roll that anchors its end to a peek (`anchored`): a picked corner let go now anchors that end. Check a reader's
  peek on such a strip lifts from the other end, as with any waiting roll.
- The frame cost of `paintTail` on a phone during the first pixels of a pull, and of a chain of flaps in a deep stack.
- The handoff's picture: `paintFold` at 1 against `paintTail` at the take, at a strip's end, at a tear, and on a short
  stretch, on both sides.
