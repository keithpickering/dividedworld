Record, written 2026-12-17.

# The move band: plan

Carries out `docs/plans/2026-12-17-move-band-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-move-band-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-move-band-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`, `node tools/test-sql.mjs <name>`,
`node tools/test-e2e.mjs <spec>`). Run `npm run typecheck` and `npm run build` once after the last task, with the tail
in the PR. Postgres on localhost only: no deployed database, bucket or connector is touched.

The look and the sound are `docs/research/2026-12-17-move-band/bench.html` (its second version), opened from a
checkout. It is not code to copy: its air is its own shader, its colors are literals, and its band is the event band's
bench, which the engine has since built (`engine/ui/thread/EventBand.tsx`). Its stories' times are carried into Task 4's
Spec, compressed where the bench ran past five seconds.

**What the test-writer found the Spec left open, and how the pack settles it.** An end's `progress` is typed
`DemandProgress | null`, which allows `error`, but the Spec gives it exactly four keys: the pack asserts
`{done, of, met, checkedAt}` and never writes `error`. A meter's fraction is asserted only where it is exact (0, 0.25,
0.5, 1), since the Spec gives no number format for the rest. Left untested: the "created_at, then id" tie-break (equal
times cannot be written reliably), a `moveStrip` end with a missing or non-string `why`, and "latest end" through the
fake (its `seed.endMove` refuses a second end, so the SQL test carries it; "latest keep" is tested in both). The
builder's own tests may cover these.

**The migration's number.** 0493 is the next free number on `main` today. If another PR takes it first, the build
renumbers its migration, and since the pack's SQL test is named by the number, the renumber is an amendment and the PR
waits on the owner for it.

**No glass move is added.** The stories use the glass's moves as they are (`MOVE_NAMES` in
`engine/ui/glass/moves.ts`): a laid acceptance test pins that list, and a new move would be an amendment. A plate
stamped down is `pop`, a meter filling is `wipe`, a chip going hollow is `drain` played on its halves.

**The reveal's, the Turn's and the debut's band are unchanged.** `EventCard`, `eventCard`, `eventTimeline`,
`EventFace` and their laid tests are not touched: the move band is a face and a timeline of its own on the band's
machinery, which Task 6 shares between the two.

**Release order.** One migration. It adds a function and a key to `thread_page`'s answer, and a key to the payload of
the `move_end` Acts written from then on; an old client drops both, and the database's check on a `move_end`'s payload
already allows a key it does not name. One release.

**The layers.** Tasks 1 to 6, 8 and 9 are engine (Task 1's migration is the engine's SQL). Task 7 is Divided World's
sound. The six hits reach the engine through a new `UiInstance.eventBand.moveHits`, keyed by the engine's story names;
the role words through `UiInstance.copy` as today. No instance is named in the engine.

**The masks.** `moves_now` reads a move's Act, its end and keep Acts and its stored count, all of which every reader
already sees (the thread, the log, the board's notice). Nothing reads the caller or who owns a character. No Realtime
event is added. The band's playing is the reader's alone, as the event band's is.

**Ways out.** No state is added.

**The PR shows** pictures (`npm run shots` or by hand) of the band in force and in each of the five ended looks, a
kept move, and both strips, at 1440px and 390px, on the light and the dark board, in high contrast and with smoke off;
a screen recording of a landing, each ending and a live turnover, with sound, beside the bench.

## Task 1. What a move is now, and the count it ended on

Model: sonnet

**Files:**
- `supabase/migrations/0493_move_bands.sql`, new. Its header says what it does and why, after the house's migration
  headers, and names the design.
  - `end_move(move_act uuid, why text, by text)`, made again whole from
    `supabase/migrations/0437_move_threads.sql` (the latest), with the same signature, owner, grants and
    `search_path`. The one change: before it inserts the `move_end`, it reads the move's `open_moves` row, and where
    that row holds a stored count (`progress` not null, with no `error` key, and `checked_at` not null), the payload
    gains `progress`. The header lists the one change.
  - `moves_now(acts uuid[]) returns jsonb`, `stable`, `security definer` with the house's `search_path` (it reads
    `open_moves`, as `move_progress` does), granted to `authenticated` and revoked from `public` and `anon`, as
    `thread_page` is.
  - `thread_page`, made again whole from `supabase/migrations/0491_entrances.sql` (the latest), with the same
    arguments, grants, owner, `search_path`, `plan_cache_mode`, `jit` and `stable`. Its answer gains `moves`. Nothing
    else changes; the header lists the one change.
  - The house's guards on a new function pass as they stand; a guard that lists the functions a role may call gains
    it.
- `supabase/tests/e2e/0040-thread-page-same-across-0467.ts`, or whichever test freezes `thread_page`'s keys: the copy
  gains `moves`, and its comment says why.
- The builder's own tests: `supabase/tests/0493-move-bands.sql`: the plan of `moves_now` for a page's moves is index
  probes (an `explain` for one move with thousands of Acts in its thread), and the cases the acceptance test does not
  reach.

Boundary: supabase/migrations/0493_move_bands.sql

Spec:

`end_move(move_act, why, by)` writes its `move_end` as before, and its payload is `{why, by}` and, where the move's
`open_moves` row at that moment has `progress` not null and without an `error` key, and `checked_at` not null, also
`progress`: `{done, of, met, checkedAt}`, the `done`, `of` and `met` of the stored `progress` and `checkedAt` the row's
`checked_at` (as `move_progress(move_act)` answers it just before the end). Otherwise the payload has no `progress`
key. An end that writes nothing (the move already ended) is answered as before. Every other behavior of `end_move` is
as 0437 left it.

`moves_now(acts uuid[]) returns jsonb`: a JSON array with one object for each distinct id of `acts` that is the id of
an Act of kind `move`, and none for any other id; an empty or null `acts`, or a null or repeated id, adds nothing. No
order is promised. Each object:

| key | value |
| --- | --- |
| `act` | the move's id |
| `seq` | the move's number in its thread |
| `thread` | its thread's id |
| `character` | its character's id (the staff character who made it) |
| `office` | its `payload.office` where that is `boss` or `mod`, else null |
| `kind`, `params` | its `payload.kind` and `payload.params` |
| `demand` | its `payload.demand`, or null |
| `landedAt` | its `created_at` |
| `expiresAt` | `move_expires_at(act)`, or null |
| `progress` | where `end` is null and `demand` is not null: what `move_progress(act)` answers; else null |
| `end` | the latest `move_end` whose `target_act_id` is the move (by `created_at`, then `id`), as `{act, why, by, at, progress}`, where `at` is its `created_at` and `progress` its `payload.progress` or null; null where there is none |
| `keep` | the latest `move_keep` whose `target_act_id` is the move, as `{act, character, at}`; null where there is none |

Each object has these thirteen keys and no other; `end` has its five, `keep` its three, and an end's `progress` its
four. An ended move's `progress` is null, whatever `open_moves` holds.

Invariants:
- The answer is the same for every signed-in caller and depends on no one's ownership of a character.
- `anon` cannot call it.

`thread_page(...)`: its answer has `moves`, equal to `moves_now` of the ids of the page's Acts of kind `move` together
with the `target_act_id` of the page's Acts of kind `move_end` and `move_keep`. Every other key of the answer is as
before.

Acceptance: `supabase/tests/0493-move-bands.acceptance.sql`

## Task 2. A move now, in the API and the fake

Model: sonnet

**Files:**
- `engine/ui/data/api.ts`:
  - `export interface MoveNow`, with a comment naming the design:
    ```ts
    export interface MoveNow {
      readonly act: Id;
      readonly seq: number;
      readonly thread: Id;
      readonly character: Id | null;
      readonly office: 'boss' | 'mod' | null;
      readonly kind: string;
      readonly params: Readonly<Record<string, unknown>>;
      readonly demand: Demand | null;
      readonly landedAt: string;
      readonly expiresAt: string | null;
      readonly progress: DemandProgress | null;
      readonly end: (MoveEnd & { readonly act: Id; readonly progress: DemandProgress | null }) | null;
      readonly keep: { readonly act: Id; readonly character: Id; readonly at: string } | null;
    }
    ```
  - `KayfaApi.movesNow(acts: readonly Id[]): Promise<readonly MoveNow[]>`, beside `moveNotice`.
  - `ThreadPage` gains `readonly moves: readonly MoveNow[]`.
- `engine/ui/data/fake.ts`: `movesNow` answers as `moves_now` does, from the fake's Acts; `threadPage` carries
  `moves` as `thread_page` does; every place the fake writes a `move_end` (its tick, an admin's reversal, an appeal's
  ruling, a handover) writes `progress` as Task 1's `end_move` does, from `progressOf` of the move just before.
- `web/src/data/supabase.ts`: `movesNow` calls `moves_now` by `rpc`, in the chunks the other reads by id use;
  `threadPage` reads `moves` off the answer (an answer without it, from an older database, reads as `[]`).
- Every other implementation of `KayfaApi` in the repository (test worlds, stories' stubs) answers `movesNow` with
  `[]` and a thread page with `moves: []`.
- The builder's own tests: `web/src/data/supabase.test.tsx` (the rpc's name and arguments, the chunking, `moves` read
  and its absence), `engine/ui/data/fake.test.tsx` (the cases the acceptance test does not reach).

Boundary: engine/ui/data/api.ts, engine/ui/data/fake.ts

Spec:

The fake's `movesNow(ids)` follows Task 1's table and invariants for `moves_now`, read from the fake's own Acts: one
entry for each distinct id that is a `move` Act and none for any other; `progress` is what the fake's `moveNotice`
gives as `progress` for the move while it has no end and has a demand, else null; `end` and `keep` are the latest
`move_end` and `move_keep` targeting the move. A `move_end` the fake writes has `payload.progress` equal to
`{done, of, met, checkedAt}` of the move's progress just before the end where that progress has a non-null `checkedAt`
and no `error`, and no `progress` key otherwise; `end.progress` reads it back. The fake's `threadPage(...)` has `moves`
equal to `movesNow` of its page's `move` Acts' ids and the targets of its page's `move_end` and `move_keep` Acts.

Acceptance: `engine/ui/data/moves-now.acceptance.test.tsx`

## Task 3. What a move's band and strip say

Model: sonnet

**Files:**
- `engine/ui/thread/move-card.ts`, new, pure. Its header names the design. It reads the engine's catalogs
  (`engine/system/moves.ts`, `engine/system/demands.ts`) and `engine/ui/board/move-words.ts`, and nothing of the
  screen.
- The builder's tests: `engine/ui/thread/move-card.test.ts`.

Boundary: engine/ui/thread/move-card.ts

Spec:

```ts
export type MoveStory = 'land' | 'met' | 'drain' | 'struck' | 'short' | 'handover';
export type MoveCap = 'met' | 'gone' | 'down' | 'hand';
export interface MoveCardInput {
  readonly move: MoveNow;
  /** Who made it, as a sentence begins ("The Boss", "A Moderator"): `officeRole` of the instance's copy and `move.office`. */
  readonly role: string;
  /** The keeper's name where `move.keep` is set and the page knows it, else null. */
  readonly keeper: string | null;
  /** A date in words ("Dec 17"). */
  readonly date: (iso: string) => string;
}
export interface MoveCard {
  readonly state: 'force' | 'ended';
  readonly story: MoveStory;
  readonly label: string;
  readonly chip: { readonly text: string; readonly meter: number | null; readonly lit: boolean };
  readonly plate: { readonly word: string; readonly cap: MoveCap; readonly hollow: boolean } | null;
  readonly ghost: string;
  readonly sub: string;
  readonly said: string;
  readonly playKey: string;
}
export function moveCard(input: MoveCardInput): MoveCard;
export interface MoveStripCard { readonly kind: 'ended' | 'kept'; readonly tag: string; readonly plate: string; readonly said: string }
export function moveStrip(act: { readonly kind: 'move_end' | 'move_keep'; readonly payload: Readonly<Record<string, unknown>> }, keeper: string | null): MoveStripCard;
```

**An end's words**, by its `why` (and for `reversed`, its `by`). `why` is `move.end.why` for `moveCard`, and the
Act's `payload.why` for `moveStrip`; a `why` not in the table reads as the last row.

| why | story | plate word | cap | hollow | how |
| --- | --- | --- | --- | --- | --- |
| `met` | `met` | `Demand met` | `met` | false | `its demand was met` |
| `expired` | `drain` | `Ran out` | `gone` | false | `it ran out` |
| `reversed`, `by` is `admin` | `struck` | `Reversed` | `down` | false | `an admin reversed it` |
| `reversed`, any other `by` | `struck` | `Reversed` | `down` | false | `it was reversed` |
| `overturned` | `struck` | `Overturned` | `down` | false | `it was overturned on appeal` |
| `unmet` | `short` | `Stripped` | `down` | false | `its demand was not met by its check` |
| `superseded` | `handover` | `Set aside` | `hand` | true | `it ended at the handover` |
| `spent` | `handover` | `Used up` | `hand` | true | `it was used up at the handover` |
| anything else | `struck` | `Ended` | `down` | false | `it ended` |

**`moveCard`.** `state` is `ended` where `move.end` is not null, else `force`. `story` is `land` in force, else the
table's. `label` is `moveLabel(move.kind, role)` (move-words.ts). `plate` is null in force, else the table's word, cap
and hollow. `ghost` is `In force` in force, else the plate's word. `playKey` is `move.act` in force, and
`` `${move.act}:${move.end.act}` `` once ended.

A **count** is a progress `p` that is not null, whose `checkedAt` is not null, that has no `error`, and whose `of` is
above 0. Where it is one, "its way out" is `wayOut(move.demand, p, move.expiresAt)` (move-words.ts), for example
`WAY OUT: 7 OF 12 POSTERS`.

`chip`, in the first row that holds:

| the move | `text` | `meter` | `lit` |
| --- | --- | --- | --- |
| in force, a demand, `move.progress` a count | its way out | `min(1, done / of)` | `done >= of` |
| in force, a demand, otherwise | `WAY OUT: NOT COUNTED YET` | null | false |
| ended, a demand, `move.end.progress` a count | its way out | `min(1, done / of)` | `done >= of` or `why` is `met` |
| ended, a demand, `why` is `met` | `WAY OUT: MET` | 1 | true |
| ended, a demand, otherwise | `WAY OUT: NOT RECORDED` | null | false |
| no demand, `moveKind(move.kind)?.lasting` | `STAYS UNTIL REVERSED` | null | false |
| no demand, `move.kind` is `nameSuccessor` | `ENDS AT THE HANDOVER` | null | false |
| no demand, `move.expiresAt` not null | `RUNS OUT ` and `date(move.expiresAt)` in capitals | null | false |
| no demand, otherwise | `IN FORCE` | null | false |

`sub` is these parts, in this order, each present only where its fact is, joined by ` · `:
`Landed ${date(landedAt)}`; where `move.keep` is set, `Kept by ${keeper} ${date(keep.at)}`, or `Kept ${date(keep.at)}`
where `keeper` is null; once ended, `Ended ${date(end.at)}`; where the chip's count is shown (the first and third rows
above), `Counted ${date(checkedAt)}` of that count.

`said`, the band's sentence for a screen reader (the move's sentence is read after it, from the line):
- in force: `` `${label}. It is in force.` ``, then, where the chip shows a count, `` ` ${done} of ${of} ${unit}, counted ${date(checkedAt)}.` ``
  (with `unit` the demand kind's unit, `one` where `of` is 1 and `many` otherwise, in lower case), then, where `move.keep` is set,
  `` ` ${keeper} kept it.` `` (or `` ` It was kept.` `` where `keeper` is null).
- ended: `` `${label}. It has ended: ${how}.` ``, and nothing more, whether or not it was kept.

**`moveStrip`.**
- A `move_end`: `kind` `ended`, `tag` `Move ended`, `plate` the table's word, `said` `` `A move has ended: ${how}.` ``
- A `move_keep`: `kind` `kept`, `tag` `Move kept`; `plate` `` `Kept by ${keeper}` `` and `said`
  `` `${keeper} kept this move.` ``, or `Kept` and `This move was kept.` where `keeper` is null.

Both are pure: equal inputs give equal outputs, and nothing given is changed.

Acceptance: `engine/ui/thread/move-card.acceptance.test.ts`

## Task 4. The move band's beats

Model: sonnet

**Files:**
- `engine/ui/thread/move-timeline.ts`, new, pure, after `engine/ui/thread/event-timeline.ts`: its header names the
  design and the bench, and says which of the bench's times were compressed to stay under five seconds.
- The builder's tests: `engine/ui/thread/move-timeline.test.ts`.

Boundary: engine/ui/thread/move-timeline.ts, engine/ui/thread/move-card.ts

Spec:

```ts
export type MovePart = 'window' | 'seams' | 'star' | 'eyebrow' | 'name' | 'ghost' | 'chip' | 'meter' | 'scan'
  | 'blade' | 'chevron' | 'plate' | 'pane' | 'bloom' | 'glint' | 'line' | 'foot';
export interface MoveBeat { readonly at: number; readonly ms: number; readonly part: MovePart; readonly move: MoveName | 'run' }
export interface MoveTimeline {
  readonly beats: readonly MoveBeat[];
  readonly stings: readonly { readonly at: number; readonly cue: EventCue }[];
  readonly hitAt: number;
  readonly endsAt: number;
}
export function moveTimeline(story: MoveStory, pace?: number, turnover?: boolean): MoveTimeline;
export function moveRestCue(story: MoveStory): EventCue;
```

`MoveName` is `engine/ui/glass/moves.ts`'s, `EventCue` is `engine/ui/thread/event-timeline.ts`'s, `MoveStory` is
Task 3's. Times are milliseconds from the start; a beat is `(at, ms, part, move)`.

**The opening**, in every story: `(0, 520, window, open)`, `(60, 900, seams, run)`, `(300, 420, star, wipe)`,
`(450, 420, eyebrow, fade)`, `(520, 560, name, rise)`, `(500, 2600, ghost, drift)`; stings `(0, open)` and
`(560, latch)`.

**The hit**, where a story has one with a punch, at `h`: `(h, 420, pane, punch)`, `(h, 1500, bloom, flare)`,
`(h + 120, 700, glint, glint)`.

**The stories**, with `S` = 1200 and `E` the story's end:

| story | beats | stings | `hitAt` | punch | `E` |
| --- | --- | --- | --- | --- | --- |
| `land` | `(S+200, 300, chip, slam)`, `(S+515, 700, meter, wipe)` | `(S+200, arrive)`, `(S+415, hit)` | S+415 | yes | S+1115 |
| `met` | `(S, 380, chip, wipe)`, `(S+700, 260, meter, wipe)`, `(S+1150, 260, blade, cross)`, `(S+1290, 520, chip, drain)`, `(S+1750, 300, chevron, fade)`, `(S+1900, 300, plate, slam)` | `(S+700, latch)`, `(S+1090, blade)`, `(S+1900, arrive)`, `(S+2115, hit)` | S+2115 | yes | S+2700 |
| `drain` | `(S, 380, chip, wipe)`, `(S+1300, 900, chip, drain)`, `(S+1900, 300, chevron, fade)`, `(S+2050, 600, plate, wipe)` | `(S+2050, latch)`, `(S+2050, hit)` | S+2050 | no | S+2700 |
| `struck` | `(S, 380, chip, wipe)`, `(S+1000, 300, plate, pop)`, `(S+1200, 260, blade, cross)`, `(S+1260, 300, chevron, fade)`, `(S+1340, 520, chip, drain)` | `(S+1000, arrive)`, `(S+1140, blade)`, `(S+1230, hit)` | S+1230 | yes | S+1900 |
| `short` | `(S, 380, chip, wipe)`, `(S+400, 1000, scan, sweep)`, `(S+1350, 260, blade, cross)`, `(S+1490, 520, chip, drain)`, `(S+1900, 300, chevron, fade)`, `(S+2050, 300, plate, slam)` | `(S+1290, blade)`, `(S+2050, arrive)`, `(S+2265, hit)` | S+2265 | yes | S+2850 |
| `handover` | `(S, 380, chip, wipe)`, `(S+600, 700, chip, drain)`, `(S+1500, 300, chevron, fade)`, `(S+1600, 500, plate, wipe)` | `(S+1600, latch)`, `(S+1700, hit)` | S+1700 | no | S+2200 |

Then, in every story, `(E, 520, line, fade)` and `(E+150, 520, foot, fade)`. A story's beats are the opening's, the
story's, the hit's where it has a punch, and these two; its stings the opening's and the story's. `beats` and `stings`
are in ascending `at` (two may share one; the order of two with the same `at` is not promised). No beat has the part
`air`, and no story's beats name a part not in `MovePart`. `endsAt` is the latest `at + ms` of any beat; it is at most
5000 in every story.

**A turnover** (`turnover` true): the beats without the opening's six (no `window`, `seams`, `star`, `eyebrow`,
`name` or `ghost` beat), and the stings without `(0, open)` and `(560, latch)`; every remaining `at`, and `hitAt`, is
1100 less than the default's, and `endsAt` is the latest end of the remaining beats.

**Pace**: for a finite `pace` above 0 (default 1), the beats and stings are those at pace 1 (with the turnover applied
first), in the same order with the same parts, moves and cues, and every `at`, `ms`, `hitAt` and `endsAt` is
`Math.round` of the pace-1 value times `pace`, except that an `ms` is never below 1. Any other `pace` throws a
`RangeError`.

`moveRestCue(story)` is `'hit'` for every story.

Acceptance: `engine/ui/thread/move-timeline.acceptance.test.ts`

## Task 5. The move band's face, and the strip

Model: sonnet

**Files:**
- `engine/ui/thread/MoveFace.tsx`, new, after `engine/ui/thread/EventFace.tsx`: drawn from a `MoveCard` by props
  alone, reading no context. It reuses the event face's class names wherever a part is the same part (so the band finds
  them as it finds the event face's), and adds `kb-move-*` for the chip, its meter and the sub line.
- `engine/ui/thread/MoveStrip.tsx`, new: the strip, drawn from a `MoveStripCard` by props alone.
- `engine/ui/thread/move-band.css`, new, `/* world: glass */`, after `engine/ui/thread/event-band.css` and the bench:
  the chip in bare steel (filled while it stands, hollow and slipped along the cut once drained, hollow and unslipped
  where its story drains it whole), the meter along its foot (lit in the glass's cyan where `data-kb-lit`), the outcome
  plate in bare steel with its cap's pattern by `data-kb-cap` and its hollow form by `data-kb-hollow`, no class color
  anywhere; the strip as one slim bar of the glass. Colors are the glass's tokens; no literal a token already names.
- The builder's tests: `engine/ui/thread/MoveFace.test.tsx`, `engine/ui/thread/MoveStrip.test.tsx`.

Boundary: engine/ui/thread/MoveFace.tsx, engine/ui/thread/MoveStrip.tsx, engine/ui/thread/move-card.ts

Spec:

`MoveFace({ card, star, meta, line, controls })`: `card` a `MoveCard` (Task 3); `star`, `meta` (the move's date and
permalink) and `line` (the move's sentence) are nodes; `controls` is a node or absent. "Hidden" means inside an element
with `aria-hidden="true"` (or being one); "read" means not hidden.

| element | what holds |
| --- | --- |
| the root | the one element rendered: a `div` with class `kb-move-face`, `data-kb-move-story` the card's `story` and `data-kb-move-state` its `state` |
| `.kb-event-said` | one; a `p` that also has class `kb-visually-hidden`; its text is `card.said`; read; first in the document's order |
| `.kb-event-star` | one; holds `star`; hidden |
| `.kb-event-kind` | one; its text is `Move`; hidden |
| `.kb-event-meta` | one; holds `meta`; read |
| `.kb-event-name` | one; its text is `card.label`; hidden |
| `.kb-move-chip` | one; hidden; `data-kb-lit` present exactly when `card.chip.lit`; it holds two `.kb-event-half`, each with text `card.chip.text`, and one `.kb-event-blade` |
| `.kb-move-meter` | inside the chip, exactly when `card.chip.meter` is not null: one, whose `style` sets `--kb-move-meter` to the meter times 100 followed by `%` |
| `.kb-event-scan` | inside the chip, one exactly when `card.story` is `short`; else none |
| `.kb-event-bloom` | one; hidden |
| `.kb-event-chevron`, `.kb-event-plate` | where `card.plate` is null, none; else one each, hidden |
| `.kb-event-plate` | `data-kb-cap` the plate's `cap`; `data-kb-hollow` present exactly when `hollow`; holds one `.kb-event-cap`, one `.kb-event-word` whose text is the plate's `word`, and one `.kb-event-glint` |
| `.kb-event-ghost` | one; its text is `card.ghost`; hidden |
| `.kb-event-line` | one; holds `line`; read |
| `.kb-move-sub` | one; its text is `card.sub`; read |
| `.kb-event-controls` | only when `controls` is given, one; holds `controls`; read |
| `.kb-event-from`, `.kb-event-mount`, `.kb-event-shutters`, `.kb-event-effect` | none |

`MoveStrip({ strip, line, toMove, meta })`: `strip` a `MoveStripCard` (Task 3); `line` the move's sentence, `toMove`
the link up to the move, `meta` the Act's date and permalink, all nodes.

| element | what holds |
| --- | --- |
| the root | the one element rendered: a `div` with class `kb-move-strip` and `data-kb-strip` the strip's `kind` |
| `.kb-move-strip-said` | one; a `p` that also has class `kb-visually-hidden`; its text is `strip.said`; read; first in the document's order |
| `.kb-move-strip-tag` | one; its text is `strip.tag`; hidden |
| `.kb-move-strip-plate` | one; its text is `strip.plate`; hidden |
| `.kb-move-strip-line` | one; holds `line`; read |
| `.kb-move-strip-meta` | one; holds `toMove` and `meta`, in that order; read |

Acceptance: `engine/ui/thread/MoveFace.acceptance.test.tsx`, `engine/ui/thread/MoveStrip.acceptance.test.tsx`

## Task 6. One band, two faces

Model: sonnet

**Files:**
- `engine/ui/thread/GlassBand.tsx`, new: the band's machinery taken out of `EventBand.tsx` whole (the window, the
  haze near the view, the seams' light, the pane, the calm region, what has played, the line of bands, the framed
  watch, the entrance's beats and stings, the rest cue, Replay), parameterized by what differs between the two faces:
  the face (a node), the parts' selectors, a timeline at a pace, the rest cue, the sound key of a cue, whether and when
  the air turns or thickens, and the band's play key. The module-level `seen`, `waiting` and `running` stay one set and
  one line for both faces, so an event band and a move band on one page play in turn.
- `engine/ui/thread/EventBand.tsx`: the event band on `GlassBand`, with the same props and the same behavior.
  `resetEventBands` stays exported from here. `engine/ui/thread/EventBand.test.tsx` passes unchanged: it is the guard
  that the move left the event band as it was.
- `engine/ui/thread/MoveBand.tsx`, new: the move band on `GlassBand`, with `MoveFace` and `moveTimeline`. Its props:
  the `MoveNow`, the star and meta nodes, the line node, the keeper's name, and a link down to the end or keep (a node,
  or absent). It builds its card with `moveCard`.
  - **The play key** is the card's `playKey`. A band whose play key changes while it is mounted (an end that arrives
    live) is a new entrance: it is not seen, it joins the line when it has been framed for `FRAMED_MS`, and it plays
    `moveTimeline(story, pace, true)`, the turnover, with no opening. A keep changes the star, the sub and the sentence
    at rest and plays nothing. A band mounted at a play key already seen is at rest with no sound.
  - **The air** never turns and never thickens: the house's, in every story.
  - **The sound** of a cue: `hit` is `ui.eventBand.moveHits?.[story] ?? ui.eventBand.cues.hit`; every other cue is
    `ui.eventBand.cues[cue]`.
- `engine/ui/types.ts`: `export type MoveBandStory = 'land' | 'met' | 'drain' | 'struck' | 'short' | 'handover';` beside
  `EventBandCue`, and `eventBand` gains `readonly moveHits?: Readonly<Partial<Record<MoveBandStory, string>>>`.
  `MoveBand.tsx` holds `MoveBandStory` and `MoveStory` to one list, as `EventBand.tsx` holds the cues
  (`SAME_CUES`).
- The builder's tests: `engine/ui/thread/MoveBand.test.tsx`: at rest under reduced motion it sounds its story's
  `moveHits` once when framed, and `cues.hit` where the instance gives no `moveHits`; a card whose `playKey` changes
  while mounted and framed plays once more, with no `window` beat, and a remount at that key plays nothing; a keep
  arriving changes the star and plays nothing; an event band and a move band framed together play one after the
  other.

Acceptance: by eye: on the bench's thread, the band in force and in each ending plays as the bench does, at smooth
and at snappy; a live end turns the band over where it stands without the window reopening; a page with a reveal band
and a move band plays them one after the other.

## Task 7. Six hits

Model: sonnet

**Files:**
- `instances/divided-world/ui/sounds/event/make.mjs`: six `SHAPES` entries beside `debut`, written by the same `hit`,
  and the files `event-hit-move-land.wav`, `event-hit-move-met.wav`, `event-hit-move-drain.wav`,
  `event-hit-move-struck.wav`, `event-hit-move-short.wav`, `event-hit-move-handover.wav`. Its header lists them. The
  shapes are the bench's `HITS` (`land`, `met`, `expired` for `drain`, `struck`, `short`, `handover`), at the bench's
  levels. The other twelve files' bytes do not change: the script's one scale is set by the loudest file, so if one of
  these would be the loudest, the build lowers its levels (all of its strikes by one factor) until it is not, and says
  so in the header and the PR.
- `instances/divided-world/ui/sounds/sounds.json` and `instances/divided-world/ui/credits.ts`: the files listed and
  credited as their siblings are.
- `instances/divided-world/ui/sounds.ts`: a slot for each, `event.hit-move-<story>`, with the glass's caption ink,
  `incidental`, on the game bus, as the class hits; their captions: `Steel slams down` (land), `Steel rings out, rising`
  (met), `Steel fades` (drain), `Steel is struck hard` (struck), `Steel clangs` (short), `Steel taps twice` (handover).
- `instances/divided-world/ui/event-band.ts`: `moveHits`, each story to its slot, and the header names the design.
- The builder's tests: `instances/divided-world/ui/event-sounds.test.ts` (the script writes the committed bytes of all
  eighteen) and `instances/divided-world/ui/sounds.test.ts` (the slot set).

The set of important captions does not change, so `sounds.caption-levels.acceptance.test.ts` passes untouched.

Acceptance: by eye: the owner hears the six files beside the bench's hits, at the class hits' level.

## Task 8. The band at the move, the strips at the end and the keep

Model: sonnet

**Files:**
- `engine/ui/thread/Post.tsx`:
  - `ActArticle`: where `act.kind` is `move` and the page holds its `MoveNow`, a row of its own before its article, as
    the debut's is (`DebutBand`): a `div` with classes `kb-act kb-act-move`, `data-kb-event=""` and `data-kb-move=""`,
    holding `MoveBand` with the move's `MoveNow`; the star is `faceOf` of the holder (the keep's character, else the
    move's); the meta is the move's `time` and permalink; the line is `MoveSentence` (`engine/ui/board/MoveSentence.tsx`)
    with the move's kind, params and act, the page's board names and the character a group move names, followed by a
    full stop; the keeper's name is the page's name for the keep's character; and the link down is "How it ended" to
    the end's permalink, or "The keep" to the keep's, where the page holds one of them. Where the page does not hold
    the move's `MoveNow` (a read that failed), no band is drawn and the post shows its tag as today.
  - `Body`, `case 'move'`: `MoveTag` and `GroupMoveLine` are not drawn where the band is (the band says both); the
    stock line, reactions and signature are as today.
  - `Body`, `case 'move_end'` and `case 'move_keep'`: `MoveStrip`, from `moveStrip` of the Act and the keeper's name,
    with the line of the move it names (from the page's `MoveNow` for the Act's `target`), a link up to the move's
    permalink ("↑ The move"), and the Act's own date and permalink. The article is plain, as a band's is (no postbit,
    no date row). Where the page does not hold the move, the strip's line is empty and its link is to the Act's
    `target` by id.
- `engine/ui/thread/lines.tsx`: `MoveEndLine` and `MoveKeepLine` are deleted, and every import of them; nothing else
  draws them.
- `engine/ui/thread/thread.css`, `/* world: board */`: `.kb-act-move` is the band's cell as `.kb-act-debut` is; the
  strip's article is the column's width with no padding.
- `engine/ui/thread/Thread.tsx`:
  - The page holds its `moves` by the move's id, from the thread page.
  - A live `move_end` sets its target's `end` from the Act (`act`, `payload.why`, `payload.by`, `createdAt`,
    `payload.progress` or null) and its `progress` to null; a live `move_keep` sets its target's `keep` from the Act.
    Where the page does not hold the target, or a live `move` arrives, the page reads it with `api.movesNow`, beside
    the reads `ensurePeople` makes. A keeper the page does not hold is read with `ensurePeople`.
  - A read of a page that answers after a live end or keep it does not yet hold does not undo it, as the debut's live
    entrance is kept (`liveEntrance`).
- `engine/ui/spin/Origin.tsx`: unchanged; a move in the ORIGIN box is drawn as today.
- `tools/check-css-classes.mjs`: any hook the rows add for a script alone is listed.
- The builder's tests: `engine/ui/thread/Thread.test.tsx`: a page with a move draws one band before its post and no
  tag; an end on the page draws a strip and the band its ended look; an end on a later page draws its strip with the
  move's sentence; a live end turns the band over and adds the strip; a live keep swaps the band's star; a page whose
  `moves` lacks a move draws its post with its tag; `lines.test.tsx` loses the two deleted lines' cases.

Acceptance: by eye: the bench's thread in the app, against the bench: a move in force, each ending, a keep, a bundle
of three moves in one thread, a page of the old archive thread with many moves, and a live end on a thread left open;
past the borders at a desk and edge to edge on a phone; the post under the band with its postbit, reactions and
signature; the strips at the end and the keep, and the memo after them.

## Task 9. Stories, the guards' lists, and pictures

Model: sonnet

**Files:**
- `engine/ui/thread/MoveBand.board.stories.tsx`, new, after `engine/ui/thread/EventBand.board.stories.tsx`: a move's
  thread in force, after each ending, after a keep, and a bundle, each at rest and as a phone's. The fake's moves for
  them are made through the fake's own actions (a move landed, ended or kept), not by setting fields.
- `e2e/glass-screens.ts`: the move stories join the screens `e2e/glass-text.spec.ts` and `e2e/glass-layout.spec.ts`
  read, under reduced motion and in high contrast.
- `e2e/glass-rest.spec.ts`: a move band's story at rest: nothing blurs but the pane's face and the seams' bloom, and
  the flare is gone.
- `e2e/a11y.spec.ts`: the move stories.

Acceptance: by eye: the pictures the PR shows, listed at the top of this plan.

## Review focus

- Acts an instance already holds: every move becomes a band and every end and keep a strip, including the old
  archive thread, where a page may hold dozens of moves. Does such a page stay smooth, and does the queue let a reader
  scroll past without a run of sounds?
- An end written before this change has no recorded count: does every screen that shows an ended move say "not
  recorded" rather than guess, and does nothing read a count from an `open_moves` row that is gone?
- The cost of `moves_now` on a busy instance: its reads of a move's latest end and keep must be index probes on
  `target_act_id`, not scans of the thread, for a move whose thread holds thousands of Acts; and `thread_page`'s first
  call on a connection (`supabase/tests/e2e/0028-cold-read-budget.ts`).
- A lasting move can end more than once (set aside at a handover, then reversed): the band takes the latest end, and
  each `move_end` draws its own strip in its own words.
- The turnover's second run: a band whose play key changes while it waits in the line, or while another band plays,
  or twice in quick succession (an end then a reversal), plays its ending once, and a remount at the new key plays
  nothing.
- The event band after the move: `GlassBand` takes the machinery out of `EventBand.tsx`, so every behavior the event
  band had (once a page-open, the line, rest sounds, Replay, the haze near the view) must hold unchanged; its tests are
  the guard.
- The end's `progress` is read from `open_moves` inside `end_move` before the row goes: a tick that counts and ends
  the same move in one pass must record the count it just stored.
