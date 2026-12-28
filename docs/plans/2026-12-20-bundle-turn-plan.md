Record, written 2026-12-20.

# The bundle turn runs only when the bank can pay for a bundle: plan

Carries out `docs/plans/2026-12-20-bundle-turn-design.md`. One PR from `main`, which says `Closes #2118`. Its
acceptance pack is `docs/plans/2026-12-20-bundle-turn-acceptance/`; the build lays it as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-20-bundle-turn-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task run `npm run typecheck` and `npm run build` once, with the tails in the
PR. No deployed database, bucket or connector is touched.

Flags: none. Nothing a player reaches changes. The prompt's new sentence (Task 1) and the turn that keeps it (Task 2)
land together because neither stands on main without the other.

**Release order.** One release, with no setting reshaped and no migration. The record's new part outcome `skipped` is
written by the new function and read only by the rehearsal tools in the same PR.

**The layers.** All engine: `engine/system/meeting.ts`, `supabase/functions/meet/core.ts`,
`tools/rehearse/collect.ts`, `engine/rehearsal/report.ts`. No interface is added and no instance content changes.
`bundleMostParts` keeps its bounds (1 to 16); a value under two now means no bundle is offered.

**The masks.** No payload, Realtime event or timing is added. The meeting's record gains a skipped part's `left`, the
Boss's own bank less its own moves; the record is service-side and computed from nothing private.

**Ways out.** No state is added that a player, a character or a post can be put in.

**Existing tests.** Laid acceptance tests that touch the meeting (`engine/system/meeting-place.acceptance.test.ts`,
`engine/system/meeting-pitch.acceptance.test.ts`, `supabase/functions/meet/meet-place.acceptance.test.ts`,
`supabase/functions/meet/meet-pitch.acceptance.test.ts`) use banks of 2, 5, 5.9 and 8, at or above `BUNDLE_LEAST`, and
every string they read is unchanged where a bundle is offered. If one turns red anyway, the build stops and writes an
amendment for the owner. The builder's own tests that assume four calls (`supabase/functions/meet/core.test.ts`, its
fake's default bank 5.9) or "four turns" (`engine/system/meeting.test.ts`, around line 1567) are updated to the new
rule, each with the bank that says why.

## Task 1. The engine says when a bundle is offered and when its turn runs, and tells the Boss

Model: sonnet

**Files:** `engine/system/meeting.ts` (new exports beside `MEETING_PARTS`; `partAsk`; `MOVE_PLACE_WORDS`;
`meetingSystemPrompt`, its bundle line around line 567 and its "How you answer" line around line 604),
`engine/system/meeting.test.ts`. `BUNDLE_WORDS` stays in `engine/system/beats.ts` as it is.

Boundary: engine/system/meeting.ts

Spec:

```ts
/** A bundle is at least this many moves: one move alone is the moves turn's. */
export const BUNDLE_LEAST = 2;

/** Whether this meeting offers the Boss a bundle at all. */
export function bundleOffered(o: { readonly bank: number; readonly bundleMostParts: number }): boolean;

/** How many moves the moves turn answered: the length of its value's `moves` list; 0 for anything else. */
export function movesAnswered(movesPart: unknown): number;

/** The whole moves the bank holds for a bundle after the moves answered: never below 0. */
export function bundleLeft(o: { readonly bank: number; readonly movesAnswered: number }): number;

/** What the turn after the moves is. */
export type BundleTurn = 'bundle' | 'successor' | 'none';
export function bundleTurn(o: { readonly offered: boolean; readonly bank: number; readonly movesAnswered: number; readonly successor: boolean }): BundleTurn;

/** The schema and the rule of a turn that asks for the successor alone. */
export function successorSchema(): Record<string, unknown>;
export const SUCCESSOR_RULE: Rule;

/** The words that tell the Boss when a bundle's turn comes (said only where a bundle is offered). */
export const BUNDLE_TURN_WORDS: string;

/** MOVE_PLACE_WORDS without its bundle sentence, for a meeting that offers no bundle. */
export const MOVE_PLACE_WORDS_NO_BUNDLE: string;

export function partAsk(key: MeetingPartKey, o: { readonly successor: boolean; readonly bundle?: boolean }): string;
```

`bundleOffered`: true exactly when `Math.floor(bank) >= BUNDLE_LEAST` and `bundleMostParts >= BUNDLE_LEAST`. A bank
or a `bundleMostParts` that is not a finite number is false.

| bank | bundleMostParts | bundleOffered |
| --- | --- | --- |
| 1.99 | 4 | false |
| 2 | 4 | true |
| 2.5 | 2 | true |
| 5 | 1 | false |
| -1 | 4 | false |
| NaN | 4 | false |

`movesAnswered`: `{moves: [a, b]}` is 2, `{moves: []}` 0, `{}` 0, `{moves: 'x'}` 0, `null` 0, `undefined` 0,
`[1, 2]` 0. The entries are counted whatever they hold.

`bundleLeft`: `Math.max(0, Math.floor(bank) - movesAnswered)`, and 0 for a bank that is not a finite number.

| bank | movesAnswered | bundleLeft |
| --- | --- | --- |
| 3.86 | 2 | 1 |
| 5.9 | 1 | 4 |
| 1.5 | 3 | 0 |
| 0.4 | 0 | 0 |
| 4 | 2 | 2 |

`bundleTurn`: `'bundle'` when `offered` and `bundleLeft({bank, movesAnswered}) >= BUNDLE_LEAST`; otherwise
`'successor'` when `successor`; otherwise `'none'`.

| offered | bank | movesAnswered | successor | bundleTurn |
| --- | --- | --- | --- | --- |
| true | 5.9 | 1 | false | bundle |
| true | 4 | 2 | false | bundle |
| true | 3.86 | 2 | false | none |
| true | 3.86 | 2 | true | successor |
| false | 9 | 0 | false | none |
| false | 9 | 0 | true | successor |
| true | 5.9 | 1 | true | bundle |
| true | NaN | 0 | false | none |

`successorSchema()` is built as `partSchema` builds a part's schema, from an object rule holding the asked form of
`successor` alone. So its top-level keys are those of `partSchema('bundle')`, its `properties` has exactly one key,
`successor`, deep-equal to `partSchema('bundle').properties.successor`, and its `required` names `successor` exactly
where `partSchema('bundle').required` does. `SUCCESSOR_RULE` deep-equals
`{type: 'object', fields: {successor: MEETING_FIELDS.successor}}`.

`BUNDLE_TURN_WORDS` is exactly:
`A bundle is at least two moves. Its turn comes only if your moves leave at least two in your bank: each move you make now is one fewer for a bundle, and if your moves leave fewer than two, there is no bundle this meeting.`

`MOVE_PLACE_WORDS` is unchanged. `MOVE_PLACE_WORDS_NO_BUNDLE` is `MOVE_PLACE_WORDS` with the substring
`Your bundle lands in one place, which you name in "bundle_place" with your staff. ` removed.

`partAsk(key, o)`: `o.bundle` absent or true gives exactly what `partAsk(key, {successor})` gives today, for every key.
With `bundle: false`:

| key | successor | answer |
| --- | --- | --- |
| moves | either | `MEETING_PARTS[0].ask`, as today |
| bundle | true | `Your moves stand as you answered them. They leave fewer than two moves in your bank, so there is no bundle this meeting. This turn is your successor: answer successor if you name one, and leave it out if you do not.` |
| bundle | false | throws an `Error` whose message contains `no bundle turn` |
| staff | either | `What you answered stands, and there is no bundle this meeting. This turn is your staff: answer orders and patrols, and points, the talking points you give each persona that posts, requests if any wait for your ruling, and pitch if a persona has a thread worth pitching.` |
| self | either | `What you answered stands, and there is no bundle this meeting. This last turn is yourself: answer the minutes of the meeting you just held, and beats, farewell, handoff and recap if you were given beats to play or told to write a farewell.` |

`meetingSystemPrompt(f)`: the offer is `bundleOffered({bank: f.bank, bundleMostParts: f.settings.bundleMostParts})`.

- **Offered:** the prompt holds `MOVE_PLACE_WORDS`, the bundle line as today (from `BUNDLE_WORDS` through "or
  blank."), and `BUNDLE_TURN_WORDS` on its own line directly after it. The section's lines are joined by a newline, as
  they are today, so the bundle line, one `\n`, then `BUNDLE_TURN_WORDS`.
- **Not offered:** the prompt holds `MOVE_PLACE_WORDS_NO_BUNDLE` and neither `BUNDLE_WORDS`, `BUNDLE_TURN_WORDS`,
  `bundle_place` nor the text `"bundle"` (with its quotes).
- **The "How you answer" sentence:** it begins `How you answer. The meeting is answered in ` and names the turns in
  order. The staff part's field list leaves out `bundle_place` where no bundle is offered.

| offered | successorAllowed | the sentence holds |
| --- | --- | --- |
| true | false | `in up to four turns`; `then the "bundle" part (bundle, successor), only if your moves leave at least two in your bank` |
| true | true | `in four turns`; `then the "bundle" part (bundle, successor; successor alone if your moves leave fewer than two in your bank)` |
| false | true | `in four turns`; `then the "successor" part (successor)`; no `"bundle" part` |
| false | false | `in three turns`; no `"bundle" part` and no `"successor" part` |

Every other line of the prompt is unchanged.

Acceptance: `engine/system/bundle-turn.acceptance.test.ts`

**Tests first** (the builder's own, beside the laid ones): `meeting.test.ts`'s "answered in four turns" case is held to
a bank that offers a bundle and no successor ("up to four turns"), and a case for each other row of the table. Run them
red against the code as it is, then write the code.

## Task 2. The meeting skips the bundle turn it cannot pay for

Model: sonnet

**Files:** `supabase/functions/meet/core.ts` (the parts loop, around lines 532–570; `PartResult`, line 182; a
`SUCCESSOR_TOKENS` constant beside `PART_TOKENS`), `supabase/functions/meet/core.test.ts`.

Boundary: supabase/functions/meet/core.ts, engine/system/meeting.ts, instances/divided-world/index.ts, supabase/functions/_shared/rpc.ts

Spec: the meeting, run through its exported entry as `core.test.ts` and `meet-place.acceptance.test.ts` run it (a fake
database answering `bank_now`, a fake model recording each `chat` request), behaves as follows. `bank` is the value the
prompt is given (`bank_now` plus what the Mods did not spend).

- The offer is `bundleOffered({bank, bundleMostParts: settings.bundleMostParts})`. After the moves call, the turn is
  `bundleTurn({offered, bank, movesAnswered: movesAnswered(<the moves part's kept value, or {} if it was not kept>),
  successor: successorAllowed})`.
- **`'bundle'`:** four meeting calls, every request and message exactly as today.
- **`'successor'`:** four meeting calls. The second has `schema` `successorSchema()`, `rules` `SUCCESSOR_RULE`,
  `maxTokens` 1000, and its last message is `partAsk('bundle', {successor: true, bundle: false})`. The turn keeps
  only its own field, `successor`, as every turn keeps only its own fields. A `bundle` or any other field in its answer
  is dropped and never reaches the payload.
- **A successor-only turn that is not kept** is recorded as `{part: 'successor', outcome: 'failed' | 'rejected',
  error}`, and the staff and self calls still run, shown `(this part was not kept: …)` as any part that was not kept.
- **`'none'`:** three meeting calls (moves, staff, self). No message, user or assistant, stands for the bundle between
  the moves answer and the staff ask.
- **Asks after the moves:** the staff and self calls' last messages are `partAsk(key, {successor: successorAllowed,
  bundle: turn === 'bundle'})`.
- **The record:** `record.parts` holds one entry per turn in order. A skipped turn is exactly
  `{part: 'bundle', outcome: 'skipped', left: bundleLeft({bank, movesAnswered})}`, and a successor-only turn is
  `{part: 'successor', outcome: 'ok'}` (or `rejected` or `failed` with its `error`, as any part). A skipped turn makes
  no model call.
- **A meeting that keeps no part** closes as today; a skipped entry is neither kept nor failed.

| bank | moves answered | successor allowed | meeting calls | `record.parts[1]` |
| --- | --- | --- | --- | --- |
| 5.9 | 1 | no | 4 | `{part: 'bundle', outcome: 'ok'}` |
| 3.86 | 2 | no | 3 | `{part: 'bundle', outcome: 'skipped', left: 1}` |
| 1.5 | 0 | no | 3 | `{part: 'bundle', outcome: 'skipped', left: 1}` |
| 1.5 | 0 | yes | 4 | `{part: 'successor', outcome: 'ok'}` |
| 5.9 | 0, the moves call failing | no | 4 | `{part: 'bundle', outcome: 'ok'}` |

Acceptance: `supabase/functions/meet/meet-bundle-turn.acceptance.test.ts`

**Tests first:** each row of the table in `core.test.ts`, with a successor allowed in the last week of meltdown as the
existing successor tests set it; the existing tests that count four calls are held to a bank that pays for a bundle.

## Task 3. The rehearsal pairs each part with its call by the schema it asked

Model: sonnet

**Files:** `tools/rehearse/collect.ts` (`askOf`, `partCall`, `meetingParts`, lines 75–106),
`tools/rehearse/collect.test.ts`, `engine/rehearsal/report.ts` (the part's line, around line 127, and the
`LogMeetingPart.outcome` comment), `engine/rehearsal/report.test.ts`.

Boundary: tools/rehearse/collect.ts, engine/rehearsal/report.ts, engine/system/meeting.ts

Spec:

- **`meetingParts(record, calls)`** keeps its signature and its answer for a record with no parts. Each recorded part
  is paired with the first call not yet taken whose request's `schema.properties` has exactly these keys:
  - for a key of `MEETING_PARTS`, the keys of `partSchema(key).properties`;
  - for `successor`, the keys of `successorSchema().properties`.

  The last message's text plays no part in the pairing.
- **A part with no call:** a part whose outcome is `skipped`, or whose name is none of these, takes no call. Its
  `sent`, `answer` and `replayed` are null, and its `error` is the record's `error`, or null where there is none.
- **Calls in either order:** two calls of different parts are paired by their schemas even when they arrive out of
  order.
- **The report:** a part whose outcome is `skipped` renders its heading as `Part bundle: skipped`, with no `Error:`
  text. In place of `No call was kept for this part.` it shows
  `<p class="none">Skipped: the bank could not pay for a bundle, so the turn was not asked.</p>`. It is not counted in
  the meeting's `no call was kept for N parts` note. Every other outcome renders as today.

Acceptance: `tools/rehearse/bundle-turn-collect.acceptance.test.ts`, `engine/rehearsal/bundle-turn-report.acceptance.test.ts`

**Tests first:** `collect.test.ts`'s existing cases build calls by their asks; each is moved to build them by schema,
plus a case for a skipped bundle and one for a successor turn.

## Review focus

- A meeting retried after a failure (a `meetings` row reopened by `begin_meeting`'s generic close) reads the bank again;
  check that the turn it chooses comes from that run's bank and moves, never from the failed run's record.
- The cautious count: a move the repair later drops leaves the bundle skipped. Check that nothing else reads the
  skipped entry's `left` as the bank the database will hold.
- The prompt where no bundle is offered: check every section that names a bundle (the staff section's `bundle_place`,
  the requests section's order "after your own moves and your bundle", the beats text) and say in the PR which
  mentions stay and why.
- A successor-only turn whose answer is rejected (`AnswerRejected`): the acceptance pack covers only a failed call,
  since a rejection cannot be made through Task 2's boundary. Check that a rejected one is recorded `rejected` with its
  error, as any part's is.
- The ledger: a skipped turn writes no `model_calls` row. Check that no reader of the ledger (job health, the cost
  queries in `docs/plans/2026-12-04-staff-recap-design.md`) counts meeting calls as four per meeting.
