Record, written 2026-12-23.

# Graffiti: a drawing that arrives is sprayed on (plan)

Carries out `docs/plans/2026-12-23-graffiti-spray-on-design.md`. Two PRs from `main`, one task each. The acceptance pack is
`docs/plans/2026-12-23-graffiti-spray-on-acceptance/`; PR 1 lays it as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-23-graffiti-spray-on-acceptance --pr 1`).

Every task goes test first: the builder's own failing test, its red run, then the code. No database, bucket or connector is touched.

**Flags.** None. PR 1 is the whole effect with its way out; PR 2 is a film.

**Start after** the PR of `docs/plans/2026-12-22-time-machine-moments-plan.md` Task 4 (#2469) is on main: it changes what the wall
is given under a rewind, and Task 1 has to stand on that.

**The layers.** Instance only. A task that finds it needs an engine change stops and says so.

## Task 1. The spray-on

Model: sonnet
PR: 1, after none

**Files:**

- `instances/divided-world/cards/graffiti/arrival.ts` (new, pure: no DOM, no clock): the timing, which drawings are arriving, and how
  much of a drawing is on. Its interface is the Spec's.
- `instances/divided-world/cards/graffiti/spray.ts`:
  - `Wall.of` takes a fifth argument, `shown: ReadonlyMap<string, number>`, the share of a draw's path that is on, by the draw's id. A draw
    it does not name is whole. Placement (`placements`) runs on the whole drawing first; a group is then laid with the strokes
    `sprayedTo` gives it, so a group stands where it will stand. A group part way on has no drips; a group wholly on has them only once
    its draw is whole, so no drip falls while the can is at work. A draw keeps its place in wall order and its mark's key whatever its
    share.
  - The field's key takes in how much of it is laid, so a finished group, and every other draw, keeps its field and its bitmaps from
    frame to frame. Only the group being sprayed is laid again.
  - `wall.nibOf(id)`.
- `instances/divided-world/cards/graffiti/Effect.tsx`:
  - Keeps an `Arrivals`, fed at every change of the wall's Acts (`readWall`) before the paint of that change, so an arriving drawing is
    never seen whole for a frame. Runs one animation frame loop while something is queued, takes its time from the frame's own
    timestamp, passes `shown` to `Wall.of`, and paints. The loop stops with the queue.
  - The file has a local `shareAt` already (a screen point's share of the box): import `arrival.ts`'s under another name.
  - `watched` is true when the frame is on the screen itself (its own observer, with no margin: `near` takes in a screen around it), `covered` is false, the
    document is visible, draw mode is shut and motion is not reduced. When it turns false with drawings queued, `putUp` puts them all up
    at once.
  - The landing: while `landing` is `covered`, the wall is not read into `Arrivals` (a first read then would count its draws as seen, and they would
    never go on): the draws not in `seen` are held at 0, and the ones already seen stay as they are. The read is made on `opened`. Where the
    wall's Acts are first read up to `FRESH_MS` after `opened`, they are still the card's first drawings. Where `landing` goes without an
    `opened`, everything is put up. `holdLandings(true)` from `opened` until the card's first drawings are on, and `false` on every other
    way out: they are put up, the wall was empty, or `FRESH_MS` has passed with no wall read. (An unmount releases it in the engine.)
  - In a moment the landing works the same (As it landed throws the card), and nothing else arrives.
  - The can: one element, only while something is being sprayed, in a slot of its own in the `air` band (`useBand`, `piece: 'can'`), drawn as
    `CanArt` is at `CAN_SHEET.cell` px, its nozzle at `nibOf`, its pose the sheet's cell for where that is in the wall's box, its color the
    line's. `aria-hidden`, no pointer events, `data-kb-spray-can`. It is moved by a style write in the frame loop, never by a render.
  - The root carries `data-kb-spraying`, the id of the draw going on, only while one is.
  - The sound: `useSound().play('graffiti.spray', ...)` once as each drawing starts, in a group of its own. Under reduced motion it plays
    once for a read that brought another's drawing to a wall that would otherwise be `watched`.
- `instances/divided-world/ui/cards/graffiti/ui.ts`: `entrance: true`, and `graffiti.spray` in `sounds`. Read what else `entrance` changes
  (`engine/ui/cards/types.ts`, `CardUi.entrance`) and give each a test here.
- `instances/divided-world/ui/sounds/graffiti-spray.mp3`: `docs/research/2026-12-23-graffiti-spray-on/graffiti-spray.mp3`, as it is, with its
  `sounds.json` entry (`source`, `license` and `maker` copied from `boo-1.mp3`'s; `node tools/measure-sounds.mjs` for the rest).
- `instances/divided-world/ui/sounds.ts`: the slot `graffiti.spray`, caption "A can sprays", the ink the pepperoni cards' sounds have,
  `incidental`, `level` 0.6 (by ear).
- `instances/divided-world/ui/graffiti/Wall.board.stories.tsx`: a story in which other characters' drawings arrive, one, then three at once.
- `e2e/graffiti.spec.ts`: another player's drawing is part way on, then whole, and a scrub of it holds.
- The PR leaves its license box unticked and says why: it carries an ElevenLabs sound.

**What it costs.** Measure the frame with the largest drawing the card's rules let through, on a full wall. If laying the group being
sprayed takes more than 6 ms at 1x CPU, lay it every other frame. The PR gives the numbers.

Boundary: instances/divided-world/cards/graffiti/arrival.ts, instances/divided-world/cards/graffiti/spray.ts, instances/divided-world/cards/graffiti/Effect.tsx, instances/divided-world/ui/sounds.ts, instances/divided-world/ui/cards/graffiti/ui.ts

Spec:

`arrival.ts`:

```ts
export const SPRAY_MS = 800;      // how long a drawing takes to go on, whatever is in it
export const MOST_ARRIVING = 3;   // the one going on and the two newest; the others are put up at once
export const FRESH_MS = 2000;     // how long after its landing the card's first drawing is still arriving
export const DOT_EMS = 0.8;       // the least a stroke counts as, so a dot takes time too

/** The share of the path that is on `ms` after a drawing started. */
export function shareAt(ms: number): number;

/** A group's strokes with `share` of the DRAW's path on. `groups` are the draw payload's own. */
export interface SprayGroup { readonly unit: 'em' | 'image'; readonly em?: number; readonly strokes: readonly { readonly can: string; readonly cap: string; readonly points: readonly (readonly [number, number])[] }[] }
export interface Sprayed {
  readonly groups: readonly { readonly state: 'none' | 'part' | 'whole'; readonly strokes: SprayGroup['strokes'] }[];
  /** Where the nozzle is: the group's index, the point in that group's units, and the can. Null at a share of 0 or less, and of 1 or more. */
  readonly nib: { readonly group: number; readonly at: readonly [number, number]; readonly can: string } | null;
}
export function sprayedTo(groups: readonly SprayGroup[], share: number): Sprayed;

/** Which drawings are arriving on one wall, on one screen. `queue[0]` is the one going on. */
export interface Arrivals { readonly seen: ReadonlySet<string> | null; readonly queue: readonly string[] }
export const NO_ARRIVALS: Arrivals;   // { seen: null, queue: [] }
export function readWall(was: Arrivals, draws: readonly { readonly id: string; readonly character: string | null }[], how: { readonly watched: boolean; readonly landed: boolean; readonly own: string | null }): Arrivals;
export function finished(was: Arrivals, id: string): Arrivals;
export function putUp(was: Arrivals): Arrivals;
```

`shareAt`: 0 at 0 ms and before; 1 at `SPRAY_MS` and after; 0.5 at half; never falls as `ms` grows; a number that is not finite is 1 (a
drawing is never left off).

`sprayedTo`:

- A stroke's length is the sum of its segments in ems (an `image` group's points are in image widths, so its lengths are multiplied by
  `em`, or by 1 where it has none), and at least `DOT_EMS`. A draw's path is its strokes' lengths, group by group, stroke by stroke, in order.
- `share` of 0 or less: every group `none` with no strokes. Of 1 or more, or not finite: every group `whole` with the strokes it was given.
- Between: the strokes before the point reached are whole, those after are absent, and the one it is in ends exactly there, its earlier
  points unchanged and its last point on the segment reached. A one-point stroke that has been started is there as it is. A stroke shorter than
  `DOT_EMS` goes on evenly over its `DOT_EMS`: half of them reached is half the stroke. A group with every stroke whole is `whole`, one with
  none is `none`, the rest are `part`; a group given no strokes at all is `whole` above a share of 0.
- At a share that falls exactly on a vertex, or between two strokes or groups, either reading is right; no test asks.
- `nib.at` is the last point of the last stroke given, and `nib.can` that stroke's can. A share that is not finite has none.
- A larger share never gives fewer strokes, nor a shorter path. No input is changed. No groups, or groups with no strokes: no throw, a null nib.

`readWall`, with `draws` oldest first:

| Case | `seen` after | `queue` after |
|---|---|---|
| the first read (`seen` null), `landed` false | every id | empty |
| the first read, `landed` and `watched` | every id | every draw not `own`'s, oldest first, held to `MOST_ARRIVING` |
| a later read with new ids, `watched` | old and new ids | the queue, then the new draws not `own`'s, held to `MOST_ARRIVING` |
| any read, not `watched` | old and new ids | empty |
| an id in `seen` that left and is back | unchanged | not queued |
| an id in the queue that is no longer among `draws` | kept in `seen` | taken out |
| a later read, whatever `landed` says | as the later reads above | as the later reads above |

Held to `MOST_ARRIVING`: with more, the first stays and the newest `MOST_ARRIVING - 1` stay, in order. `own` null matches no draw, and a draw
whose `character` is null is somebody else's. `finished` takes the id out of the queue wherever it is and leaves `seen`; `putUp` empties the queue.
Each returns the same object where nothing changes.

`Wall.of(acts, layout, chunks, prev, shown)`, `shown` a `ReadonlyMap<string, number>` from a draw's id to its share, with groups drawn on a box anchor and `wall.groups` read:

- With no `shown`, or an empty one, or a share of 1: exactly the wall of today.
- With a share of 0: no ink of that draw (`hitAt` false all over it), and the other draws' ink is what it was.
- With a share between: that draw's ink is a part of the whole one's (`hitAt` true only where it is true of the whole wall), some and not all of it. Each of its
  groups that is there stands where the whole one does (`ox`, `oy`, `sx`, `sy`, `scale`), and has no drips (`drips` is empty).
- A draw after it in the wall still has its own `act`, the number it has with the whole wall.
- Built over a `prev` whose `shown` differs in one draw alone, every other draw's `Field` is the same object.
- `wall.nibOf(id)`: `{ x, y, can }`, `sprayedTo`'s nib for that share in px of the box, or null where the draw is whole, not started or not there.
- Whether a group not yet started is in `wall.groups` with no ink, or not in it, is the build's.

The effect, mounted as a post's (`Effect` of `cards/graffiti/Effect.tsx`, in a content area with a size). Watched, as `readWall` has it, means here: the
post is on the screen, `covered` is false, the document is visible, the reader is not in draw mode, and motion is not reduced. Landed means `landing` is
`opened`, or was last `opened` within `FRESH_MS` before the wall was first read. A wall is not read while its `landing` is `covered`: that waits for
`opened`, and is then the first read of a wall never read before, or a later read of one that was.

- `[holds]` A first wall of draws with `landing` absent: the root has no `data-kb-spraying`, and there is no `[data-kb-spray-can]`.
- `[holds]` Under reduced motion a drawing that arrives sets neither.
- A drawing by another character added to a wall already read: within two frames `data-kb-spraying` is its id, and `[data-kb-spray-can]` is in the
  document while it goes on. After `SPRAY_MS` and a frame or two both are gone.
- `[holds]` One by the reader's own character: neither.
- Two by another character added at once: the older's id first, then the newer's, never both, and both done after twice `SPRAY_MS` and a few frames.
- While one goes on, `covered` turning true: both gone within two frames, and still gone when `covered` is false again. The same for the post leaving the
  screen, the document being hidden, and the reader opening draw mode.
- A wall whose `landing` is `covered`: neither while it is. Once `landing` is `opened`, the first draw's id and the can within two frames, then gone as
  above. `holdLandings` has been called with true by the time it goes on, and is last called with false once it is done.
- `[holds]` A wall whose `landing` is `covered` and then absent, with no `opened`: neither, then or after.
- `[holds]` A wall already read, given a `landing` of `covered` and then `opened` with no new draw: neither, throughout. With a new draw added while it is
  `covered`: neither until `opened`, and then that draw's id alone.

`instances/divided-world/ui/sounds.ts` has a slot `graffiti.spray` on the `game` bus, no loop, caption "A can sprays". Graffiti's `ui` has `entrance` true
and lists the key in `sounds`, beside the sponge's three.

Acceptance: `instances/divided-world/cards/graffiti/arrival.acceptance.test.ts`, `instances/divided-world/cards/graffiti/spray.arrival.acceptance.test.tsx`, `instances/divided-world/cards/graffiti/Effect.arrival.acceptance.test.tsx`, `instances/divided-world/ui/sounds.graffiti-spray.acceptance.test.ts`

## Task 2. The deck's Graffiti and pile-up, shot with it

Model: sonnet
PR: 2, after 1

**Files:**

- `tools/deck/segments/22-graffiti.mjs`: the take as the owner approved it (#2474, 908555fa), with each drawing sprayed on by the game itself. The
  first tag goes on once the landing has ended. A gap (`GAPS`) is now counted from the end of the drawing before, so the wall still
  stands for a beat between two. The words are read clear before the last drawing goes on over them. Its checks that count paint wait
  for `data-kb-spraying` to go.
- `tools/deck/segments/pile-up.mjs`: the pile-up as approved, with Reply Guy in D-Guy's place (#2486) and its Graffiti sprayed on.
- The two takes' previews, stills and notes under `docs/research/2026-12-21-effects-deck/`, and the run sheet's beats for both.
- The film steps the page's own clock: check first, on one drawing, that the can and the sound keep to it.

It starts when #2474 and #2486's PR are on main. If the final film is ready before this is, the film uses the takes already approved.

Acceptance: by eye: the owner watches the new Graffiti and the new pile-up, with sound

## Review focus

- A rewind that puts a wall back, or ends, and a remount part way through a drawing: nothing already shown is sprayed again.
- The first drawing on a slow page: the effect's code or the wall's strokes arriving after the landing has ended. The wall is never left bare.
- A drawing washed off, shredded or pruned while it goes on, and a wash saved against it by the author while it is part way.
- A reader scrubbing as a drawing goes on over the patch: their stroke is kept, and the paint that comes after it is on top.
- `entrance` on a card that had none: the landing's cover no longer waits for the wall to settle, and an owed landing under a shut cover.
- The frame's cost on a phone, with the largest drawing and a full wall.
