Record, written 2026-12-24. Brought up to main of 2026-12-26 (c51bc7df9) before its build; the design is unchanged.

# You Were Saying?: the words land in pieces (plan)

Carries out `docs/plans/2026-12-24-old-voice-pieces-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-24-old-voice-pieces-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-24-old-voice-pieces-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the tests for the code it changes
(`node tools/test-sql.mjs <file>`, `node --experimental-strip-types --test <file>`, `npx vitest run <file>`). After the last task,
run `npm run typecheck` and `npm run build` once, with the tail in the PR, and `npm run mutate` before the PR is marked ready. The SQL suite
runs against Postgres on localhost. No deployed database, bucket or connector is touched, and applying the migrations to an instance is the owner's
go-ahead.

**Dark.** One PR, so no flag.

**Release order.** One release. Two settings are added and none changes shape. The migrations land first: until the functions deploy, the old
`act` still writes a cast itself and the old `write` answers the kick, and both call the new SQL with the arguments they know. An old
worker's claim is two minutes, so a slow old call can be made twice. The first finish is kept, as ever.

**An amendment, for the owner.** One laid test of One press happens once holds the kick this plan removes: `supabase/functions/act/once.acceptance.test.ts` hands `handleAction` a
`write` and expects it to be called. Task 4 lays `docs/plans/2026-12-24-one-press-acceptance/amendments/01-once.acceptance.test.ts`, which changes only what Task 4 lists. So the build's
PR waits on the owner. No other laid test on main changes.

**Inside a claimed press.** Since One press happens once, `act` makes a play, an edit and an opened present through `act_once` or `act_once_for` (0570), which run the write by `run_call` (0605) in one
transaction. The kick is made by the trigger on the Act, inside that transaction, so it needs nothing of the claim: `pg_net` sends it only if the press commits, and a press sent again finds its
kept answer and runs no write, so no trigger fires. `run_call`'s list of the claim's own functions does not change.

**Numbers.** `0640_card_write_pieces.sql` and `0645_card_write_piece_settings.sql`, above main's newest (0615). If main moves past them, renumber them and their SQL tests (`tools/check-migration-order.mjs`).

**Words used here.** The *words so far* are `card_writes.sofar`. A *piece* is what one model call adds to them. The *share* is
`cardWriteFullShare` (0.9). The *length* is the tokens the play bought, cut to `writeTokensMost`.

## Task 1. The queue holds the words so far

Model: sonnet

**Files:**
- `supabase/migrations/0640_card_write_pieces.sql`. Its header says what it does and why, and names the definition each copied function comes from.
  - `card_writes` gains `sofar text` (null, or 1 to 4000 characters), `progress_at timestamptz` (null until the first claim), `tries integer not
    null default 0`, `stops integer not null default 0` and `opens boolean not null default false`.
  - `kick_writer()`: `kick_outbox` (0490) for `/functions/v1/write`, with `timeout_milliseconds := 150000`. It sends once a transaction, held by the
    transaction-local setting `kayfabb.writer_kicked`. A missing secret sends nothing, and what it throws is a warning.
  - `card_writes_enqueue()` (0149, its only definition): a cast's insert calls `kick_writer()`. An edit's upsert also sets `sofar`, `progress_at` to null, `tries`, `stops` to 0
    and `opens` to false, and does not kick (its settle wait has not passed).
  - `claim_card_writes(most integer, only_post uuid default null, at_once integer default null)` (0532, still its latest): the two-argument function is dropped and this one
    made with the same grants. It takes a transaction advisory lock where `at_once` is given, and takes at most `at_once` less the jobs held now
    (`claimed_until` in the future). A claim is for two minutes, adds one to `tries` as to `attempts`, and sets `progress_at` to now where it is null. It takes a job's
    `sofar`, `stops` and `opens` as they are; where the version moved on, an edit has already reset them.
  - `renew_card_write` (0354, its only definition): two minutes.
  - `save_card_piece`, `release_card_write`, `pass_card_writes`: new, below. Security definer, granted to service_role alone.
  - `finish_card_write` (0149, its only definition): its event goes through `broadcast_later`.
  - `post_tails` (0532, still its latest): the waiting row's text.
- `supabase/tests/0146-card-writes.sql`, `0301-card-write-claim-renewal.sql`, `0164-conduct-leaks.sql` (it names `claim_card_writes` by its signature) and any other test that holds a five-minute claim or counts requests,
  brought to the new lease and the kick. `0532-hidden-version-texts.sql` keeps its list of the functions that read `card_texts`.
  `e2e/0028-cold-read-budget.ts` measures `thread_page`, which calls `post_tails`: it runs on Postgres 17 only, so read its figures in the workflow's run.
- The builder's own `supabase/tests/0640-card-write-pieces.sql`, with a race in the manner of `0146-race-card-writes.sql`: two claims with `at_once` 1 at
  the same moment hand out one job between them. `supabase/tests/0146-card-writes-at-scale.sql`, which holds only `my_posts_written_on` today, gains a bounded claim timed at a
  busy queue's length.

Boundary: supabase/migrations/0640_card_write_pieces.sql

Spec: under the harness of `supabase/tests/setup/` (`net.http_post` inserts into `net.http_request_queue`; `vault.decrypted_secrets` is a plain table).
"The secrets" are rows `kayfabb_functions_url = 'https://fn.test'` and `kayfabb_jobs_key = 'jobs-key'`. "A new transaction" is stood for by
clearing `kayfabb.writer_kicked` and `kayfabb.outbox_kicked` with `set_config(name, '', true)`. "Now" is `clock_timestamp()`. "Held" means claimed with `claimed_until` in the future, and `at_once`
counts the jobs held on the whole board, whatever `only_post` says.

- `claim_card_writes(most, only_post, at_once)` answers the job objects it answers today, each with these keys as well: `sofar` (text or null), `stops`
  (integer), `opens` (boolean), `tries` (integer, this claim counted), `quietMs` (whole milliseconds from `progress_at` to now, at least 0; under 1000 on a
  first claim) and `cleared` (whether the author has cleared this play for this version, `effect_cleared`).
- `save_card_piece(play uuid, version uuid, attempts integer, sofar text, stops integer, opens boolean) returns text`: `'on'`, `'over'` or `'lost'`.
- `release_card_write(play uuid, version uuid, attempts integer, wait integer default 0) returns boolean`: whether the claim was the caller's.
- `pass_card_writes() returns boolean`: whether a job could be claimed now, in which case it calls `kick_writer()`.

| Given | When | Then |
|---|---|---|
| the secrets | a play of a writing card lands on a post | one request to `https://fn.test/functions/v1/write`, headers holding `apikey = jobs-key`, body `{}` |
| the secrets | an edit of a post with a live writing play | the job is queued again; no request to `/functions/v1/write` |
| the secrets | a play of a writing card through `act_once_for` | one request to `/functions/v1/write` |
| the same press, sent again in a new transaction | `act_once_for` with the same id and digest | `again` true and the same answer; no second job; no request |
| no secrets | a play of a writing card | the job is queued; no request; no error |
| a job waiting | it is claimed | held for between 115 and 125 seconds from now; `attempts` and `tries` 1; `sofar` null; `stops` 0; `opens` false; `cleared` false |
| three jobs on three posts | `claim_card_writes(10, null, 2)`, then the same again | two jobs, then none |
| two held, one waiting | `claim_card_writes(10)` | the third (no bound where `at_once` is null) |
| a job claimed | `save_card_piece(play, version, 1, 'one two', 0, false)` | `'on'`; the row's `sofar` is `one two`, `tries` 0, `progress_at` now, held about two minutes; one `card_text` row in `broadcasts_due` on `thread:<thread>`, its payload the play and the version alone; no `card_texts` row |
| the same | a save with other `attempts`, or another version, or after the claim ran out, or for a play an admin ended | `'lost'`; the row is unchanged; no event |
| words so far `one two` | a save of `one` or of `two three` | an error, SQLSTATE 22023; the row is unchanged |
| words so far `one two`, last grown 90 seconds ago, the claim held | a save of `one two` again, `stops` 1, `opens` true | `'on'`; `stops` and `opens` are saved, `tries` is 0 and the claim is renewed; `progress_at` is unchanged; no event |
| a job claimed, its play cleared for this version by its author (`effect_state`) | a save of new words | `'over'`; the words are saved and the event sent |
| words so far saved, `stops` 1, `opens` true | the claim runs out and the job is claimed again | the job carries `sofar`, `stops` 1, `opens` true; `attempts` 2, `tries` 1 |
| claims that run out three times with no save | the fourth claim | `tries` 4 |
| a job claimed | `release_card_write(play, version, 1)` | true; it can be claimed at once; `tries` 0 before that claim; the words so far stay |
| a job at `tries` 2 | it is released | `tries` 1 |
| a job claimed | `release_card_write(play, version, 1, 15)` | true; a claim now takes nothing; `not_before` is about 15 seconds on |
| the same | a release with other `attempts` | false; the row is unchanged |
| a job last grown 90 seconds ago | it is claimed | `quietMs` at least 90000 and under 100000 |
| the secrets, a job waiting, a new transaction | `pass_card_writes()` | true; one request to `/functions/v1/write` |
| no secrets, a job waiting | `pass_card_writes()` | true; no request |
| the only jobs are held, or not yet due (`not_before`), or behind an earlier play's on their post | `pass_card_writes()` | false; no request |
| words so far saved | `post_tails(array[post])` | the play's row has `text` the words so far, `waiting` true, `failed` false, `created_at` null |
| the same, and that version hidden by an admin (`version_hidden`) | `post_tails` | the row is there with `waiting` true and `text` null |
| words so far saved | an edit of the post | the job is at the new version with `sofar` null, `stops` 0, `opens` false, `tries` 0, `progress_at` null; `post_tails` gives a waiting row with no text for it |
| words so far saved | `finish_card_write(play, version, <text>, null)` | one `card_texts` row; the job is gone |
| the secrets, a new transaction | `finish_card_write` | the `card_text` event is queued and one request goes to `/functions/v1/outbox` |

anon and authenticated can execute none of `claim_card_writes`, `renew_card_write`, `save_card_piece`, `release_card_write`, `pass_card_writes` and `kick_writer`.
service_role can execute all but `kick_writer`.

Acceptance: `supabase/tests/0640-card-write-pieces.acceptance.sql`

## Task 2. Two settings

Model: sonnet

**Files:**
- `engine/rules/types.ts`: `cardWritePieceTokens?` and `cardWriteQuietSeconds?`, documented. They are optional, as `door`, `linkSignals` and `poundWaits` are: six laid acceptance tests hold
  whole settings of their own, and a new required one would break them. The comments of `cardWriteFullShare` and `cardWriteTopUps` say
  what they mean now (design, section 3.6).
- `engine/rules/instance.ts`: their rules, their names in `OPTIONAL_SETTINGS`, and `writePiecesOf(settings)`, beside `linkSignalsOf`, the one place the defaults 75 and 300 live. `instances/divided-world/settings.ts`: 75 and 300.
- `supabase/migrations/0645_card_write_piece_settings.sql`: `settings_held`, copied whole from its latest (0570) with the two branches beside
  `cardWriteTopUps`'s, in the same words.
- `README.md`, the old voice's settings: the two, and what the older two now mean. "Five instance settings" becomes seven.
- The builder's tests: `engine/rules/instance.test.ts`, `instances/divided-world/settings.test.ts`, `supabase/tests/0079-settings-held.sql`.

Boundary: engine/rules/instance.ts, engine/rules/test-instance.ts, instances/divided-world/index.ts, supabase/migrations/0645_card_write_piece_settings.sql

Spec:
- `cardWritePieceTokens` is a whole number from 16 to 256, and `cardWriteQuietSeconds` a whole number from 60 to 3600. `instanceProblems` names the setting
  for a value outside, a fraction and a string. It finds nothing wrong at either end of each range, or with either setting absent.
- `writePiecesOf(settings)` answers `{ tokens, quietSeconds }`: the settings' own values, and 75 and 300 where they are absent.
- Divided World's instance holds 75 and 300.
- In SQL, an insert or an update of either key in `settings` outside its range, or of a value that is not a whole number, raises SQLSTATE 23514 and
  names the key. Both ends of each range are taken.

Acceptance: `engine/rules/card-write-pieces.acceptance.test.ts`, `instances/divided-world/card-write-pieces-instance.acceptance.test.ts`, `supabase/tests/0645-card-write-piece-settings.acceptance.sql`

## Task 3. A completion that carries on, and a frame that lets it

Model: sonnet

**Files:**
- `engine/system/validate.ts`, `cutCompletion`: a third value of `lines`, `'onward'`: `'many'`, but the leading white space is kept as it joins on.
- `engine/system/model.ts`, `CompletionRequest`: `lines` takes `'onward'`; `mostMs?: number`, the longest the whole call may take, its retries with it.
- `supabase/functions/_shared/models/index.ts`: `mostMs` is no second clock. The layer already ends every call by `ModelOptions.deadline` (#2602, #2610); a call that carries `mostMs` ends by the
  nearer of that and its own start plus `mostMs`, and the layer's one `left()` reads that time. So the rules in place hold it too: an attempt has at most the time left, none starts with under
  `LEAST_ATTEMPT_MS` (20 seconds) left, and a call with no room for one is `NotSent`, with no ledger row. The run's deadline alone is not enough for a writer that makes several calls: one
  begun early in a run could last two minutes, which is as long as the claim it runs on.
- `engine/system/scrub.ts`, `scrubbedComplete`: a last argument, `whole?: (value: string) => string`, the text the check reads in place of the value.
- `engine/rules/cards.ts`, `WriteFrameInput`: `onward?: boolean`, documented: the next words go straight on from `sofar`, with no break.
- `instances/divided-world/cards/you-were-saying/frame.ts`: with `onward` true the prompt ends where `sofar` ends.
- The builder's tests beside each.

Boundary: engine/system/validate.ts, engine/system/scrub.ts, engine/system/model.ts, supabase/functions/_shared/models/index.ts, supabase/functions/_shared/models/transport.ts, instances/divided-world/cards/you-were-saying/frame.ts, engine/rules/cards.ts, engine/rules/test-instance.ts

Spec:
- `cutCompletion(text, stop, most, 'onward', pattern?)` is `'many'` in its stops, its pattern, its cap, its collapsed blank lines, its trimmed end and its
  refusal of nothing. It differs at the start alone: leading white space that holds one newline is kept as `\n`, two or more as `\n\n`, white space with no newline
  as one space, and none as none. `' and'` stays `' and'`; `'\n\nThen'` stays `'\n\nThen'`; `'  \n Then'` is `'\nThen'`; `'s of it'` stays. The white space kept counts toward the cap, as `'many'`'s one space does. `'many'` and `'one'` are unchanged `[holds]`.
- `scrubbedComplete(models, request, words, beforeAgain, whole)`: with `whole`, the check reads `whole(value)` and the result's value is the model's own. With words
  so far `call 555-123` and a value `-4567 now`, `whole` joining the two is a hit, though neither alone is. Without `whole` nothing changes `[holds]`.
- `models(...).complete({ ..., mostMs })`, on the test's clock: with a `fetch` that refuses 15 seconds after each request and `mostMs` 60,000, it fails with `TransportFailure` no later than 60,000 ms
  on, after at least one retry. With `mostMs` unset there are three retries, as now `[holds]`. With `mostMs` 30,000 and a `fetch` that never answers until it is aborted, it fails with
  `TransportFailure` at 30,000 ms and has its one ledger row, with the run's `deadline` further off as with none. With the `deadline` nearer than `mostMs`, the `deadline` holds it `[holds]`. With `mostMs` under
  `LEAST_ATTEMPT_MS` it fails with `NotSent` and `fetch` is never called.
- `youWereSayingFrame({ ..., sofar, onward: true })`: the prompt ends with `sofar` (its line breaks as spaces) and nothing after it. With `onward` false or absent and
  words so far, it ends with a paragraph break `[holds]`. With `sofar` empty, `onward` changes nothing. Over budget, the end of `sofar` is kept.

Acceptance: `engine/system/onward.acceptance.test.ts`, `supabase/functions/_shared/models/most-ms.acceptance.test.ts`, `instances/divided-world/cards/you-were-saying/frame-onward.acceptance.test.ts`

## Task 4. The writer works in pieces

Model: sonnet

**Files:**
- `supabase/functions/_shared/worker.ts`: `workerAge()`, milliseconds since the module loaded, and `WORKER_LIFE_MS = 150_000`, with the reason (design, 3.3).
- `supabase/functions/write/core.ts`: rewritten to the spec below, its header with it. `MOST_ATTEMPTS`, `BUDGET_MS`, `WRITE_DEADLINE_MS` and the options `concurrency` and `budgetMs` go. `AT_ONCE = 3`
  takes `CONCURRENCY`'s place. `CALLS_END_MS = WORKER_LIFE_MS - 10_000` is the worker's age by which every call has ended, and `PIECE_MOST_MS = 60_000` the most one call takes; a call starts while
  `age() + PIECE_MOST_MS <= CALLS_END_MS`, which is until 80 seconds. `WriteOptions` is `{ now?, age? }`.
- `supabase/functions/write/handler.ts`: the call to `runWrites` as it now is, with its models built, first thing, by `modelsUntil(<now> + CALLS_END_MS - workerAge(), ...)`: #2610's deadline, counted from the
  worker's start and not the request's, since a request may reach a worker that is already old. Its header, and `write/index.ts`'s, say the kick comes from the database.
- `supabase/functions/write/kick.ts` and `kick.test.ts`: deleted. The database's kick runs the handler, so nothing else calls the writer.
- `supabase/functions/act/core.ts`, `act/index.ts`: `handleAction`'s `write`, `postThatMayWrite` and the `kickWrites` wiring go, with the import of `models` that only it used and the comments that name the kick.
- `docs/plans/2026-12-24-one-press-acceptance/amendments/01-once.acceptance.test.ts`, its line in that folder's `README.md`, and the laid test to match it. The change: the `write` handed to `handleAction`, the
  `wrote` list and each line that reads it go; the case "an edit written once still kicks the card texts its post waits for" goes; "a present opened once still sends its Acts and kicks the gift's write"
  becomes "a present opened once still sends its Acts" and keeps its count of 2; the header no longer names the text kick. The README's line:
  `01 supabase/functions/act/once.acceptance.test.ts (Task 2): the database starts the writer when a cast lands (docs/plans/2026-12-24-old-voice-pieces-plan.md, Task 4), so the act function kicks nothing and takes no write. Nothing else changes.`
- The builder's tests:
  - `act/core.test.ts`. These go with the kick: "the kick: a play of a card that writes kicks the writer for its post, after the answer", "the kick: a play of another card makes no claim at all", "the kick: an edit
    kicks, since any post may have a tail waiting", "the kick: a refused play or edit kicks nothing, ..." and their helper `kickedBy`. "The work after a play runs in one order" keeps the live updates and no call
    after them. The present's test (#1274) keeps the tokens and the refusal and loses its two `kickedBy` cases. The two cases on `tokens` stay, with the instance they share.
  - `write/kick.test.ts` goes whole. It is #2624's test that the kick's models carry the deadline; `write/handler.test.ts` holds that for the one path left, with a deadline counted from the worker's age.
  - `write/core.test.ts`, with its five tests of the run's time (#2610) in the new terms: a provider that never answers ends each call at 60 seconds and gives its job back; no call outlives `CALLS_END_MS`; and
    `NotSent` gives the job back where it left it claimed or finished the tail.
  - `supabase/tests/e2e/0020-you-were-saying.ts`: `handleAction` with no `write`, the worker run after each action, a cast of several pieces whose words are read from
    `post_tails` between two of them, and a cast that a worker too old to finish hands to a second.

Boundary: supabase/functions/write/core.ts, supabase/functions/_shared/worker.ts, supabase/functions/_shared/rpc.ts, supabase/functions/_shared/instance.ts, supabase/functions/_shared/models/index.ts, supabase/functions/_shared/models/transport.ts, supabase/functions/act/core.ts, engine/system/model.ts, engine/system/tokens.ts, engine/rules/cards.ts, engine/rules/types.ts

Spec: `runWrites(db, models, instance, settings, most, onlyPost?, { now?, age? })`, over a fake `Db` that records its calls and a fake `Models`. `age` answers the worker's age
in milliseconds. A job is what `claim_card_writes` answers (Task 1). The tests' tokenizer is the instance's.

*Claims.* Every claim is `claim_card_writes { most, only_post, at_once: 3 }`, `most` the smaller of the run's own and 3. Up to three jobs are worked at once, and the run goes on
claiming until a claim is empty or no call can start. With `age` 80,001 from the start it claims nothing, calls no `pass_card_writes`, and answers zero counts.

*A call.* It asks for `maxTokens` = the smaller of `writePiecesOf(settings).tokens` and what is owed (the length less the tokens in the words so far), with `mostMs` 60,000 and the card's sampling, ban,
stops and `ignoreEos` as now. The frame is given `sofar`, a `budget` of `oldVoiceWindow` less what is owed (not less what is asked), and `onward`: true where there
are words so far and `opens` is false. `lines` is `'onward'` where `onward` is true and `'many'` otherwise. The words become `sofar` with the value after it; where `opens` is true, with a paragraph break
between and the value's leading white space off.

*After an answer.* It ended early where its token count is under the share of what was asked.
- Whether it finishes the tail is judged first, on the answer whole (the "done" line below). An answer that finishes the tail keeps its end: nothing of it is dropped, whatever was asked (design, 3.6).
- Not early, and the tail not finished by it: a last word with no white space or `. , ! ? ; : ) " ' …` after it is dropped with the white space before it, unless it is all there is of
  the answer.
- Early: `stops` goes up by one and `opens` is true for the next call. Otherwise `opens` is false.
- The tail is done when its count reaches the share of the length, or it ended early with `stops` already at `cardWriteTopUps`, or the words have no room left under 4,000 characters (a call's `maxChars` is
  the smaller of six for each token asked and the room left, the break counted). Then
  `finish_card_write` with the whole text, and no save of the last piece.
- Otherwise `save_card_piece { play, version, attempts, sofar, stops, opens }`. `'on'` goes on to the next call. `'over'` finishes with the words as saved. `'lost'` leaves the job: no
  finish, no release, no count.

*The scrubber* reads each answer as the words would be saved with it: the words so far, the join, and the value, whole where it finishes the tail and with any unfinished last word dropped where
it does not.

*Before a call.* The job's first call in this claim runs on the claim. Before the scrubber's second call `renew_card_write` is asked, and false leaves the job as `'lost'` does. Where no call can start, the scrubber's
second among them, the job is released with `wait` 0. A run that claimed a job and stopped because no call could start calls `pass_card_writes` once, when all its jobs are given back or done. A run that stopped at an
empty claim does not. A call that the model layer answers with `NotSent` (the time ran out between the check and the call) could not start either: the job is released with `wait` 0, the run claims no more, and it
passes on.

*Failures.* "Ends" means `finish_card_write` with the words so far where there are any, and with the predicate as `failed` where there are none.

| The job or the call | What happens |
|---|---|
| `TransportFailure` or `AnswerLost`, and `quietMs` at the claim, plus the time since then, or the time since the words last grew in this claim, is under `writePiecesOf(settings).quietSeconds` | `release_card_write` with `wait` 15; no finish |
| the same, at or past it | ends, `unreachable` |
| any other `AnswerRejected` | ends, its predicate; but `nonEmpty` on a call with `onward` true counts as ending early (`stops` up by one, a new paragraph next, saved with the same words) while `stops` is under `cardWriteTopUps` |
| `tries` over 3, the old voice off, a card that is gone or no longer writes, no length recorded | ends, `unreachable`, with no call |
| the post's visible words are empty | ends, `emptyPost`, with no call |
| `cleared` true with words so far | finishes with those words, with no call |
| `cleared` true with none | written as any other (its first save answers `'over'`) |
| a job claimed with `quietMs` past the limit | gets its call before it is given up on |
| a `DatabaseError`, `TransportError` or `LedgerWriteFailed` | the run stops and throws |
| any other error | logged by the play and the error's name, counted `errored`, left claimed |

`handleAction` for a play of a card that writes, and for an edit, makes no `claim_card_writes` call on either connection. `workerAge()` is a number at least 0 that does not go down.

Cases the tests hold: a 300-token job of 75-token answers makes one finish whose text is the pieces joined with nothing between them, and each `save_card_piece`
begins with the one before; a run whose `age` passes 80,000 after the second piece releases with the words saved and passes on once, and a second run given that job
finishes with the same beginning; an answer that finishes the tail keeps its last word though less was asked than was owed; a listed word split over two pieces is never in a save or a finish; an outage from the start releases, and past the limit refunds.

Acceptance: `supabase/functions/write/pieces.acceptance.test.ts`, `supabase/functions/act/no-writer.acceptance.test.ts`

## Task 5. The page knows a tail that is still growing

Model: sonnet

**Files:**
- `engine/ui/data/api.ts`, `Tail`: `text` on a waiting row is the words so far. `engine/ui/cards/types.ts`, `Written`: `{ text; waiting?: true }`.
- `engine/ui/cards/written.ts`, `resolveWritten`. `engine/ui/cards/tails.ts`: its header (an event now comes with each piece; the timer stays as the fallback).
- `engine/ui/data/fake.ts`: `seed.piece(play, version, sofar, { quiet? })`, beside `seed.text`: the words so far on the waiting job, and the `card_text` event. A queued
  job starts with none, `tails` gives them (null while the version is hidden), and `piece` throws for a play with no job at that version.
- The builder's tests: `written.test.ts`, `tails.test.tsx`, `fake.test.tsx`, and the reads of `Written` in `Effects.tsx` (`WriteLateNote` still counts a growing tail as waiting).

Boundary: engine/ui/cards/written.ts, engine/ui/cards/tails.ts, engine/ui/cards/types.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/rules/test-instance.ts, engine/ui/test-world.tsx

Spec:
- `resolveWritten(rows, versions, drawn, 'current')`: a waiting row at the version with a text gives `{ text, waiting: true }`; with none, `{ waiting: true }` `[holds]`; a finished row `{ text }`, with no `waiting` key `[holds]`.
- In mode `'version'` a waiting row gives no entry, whatever its text.
- The fake: after a cast of a card that writes, `seed.piece(play, version, 'one two')` makes `api.tails([post])` answer the play's row with `text: 'one two'`, `waiting: true`, `failed: false`, `createdAt: null`, and calls the
  thread's `onText` with the play and the version (not with `quiet`). An edit gives a waiting row at the new version with no text. `seed.text(...)` then gives one row at that version, not waiting.
  While an admin has hidden the version, the waiting row's `text` is null. `seed.piece` throws for a play with no job at that version.

Acceptance: `engine/ui/cards/growing.acceptance.test.ts`, `engine/ui/data/fake-pieces.acceptance.test.tsx`

## Task 6. The dots

Model: sonnet

**Files:**
- `instances/divided-world/cards/you-were-saying/dots.ts`: `DOT_MS = 450`, `MOST_DOTS = 5`, `STILL_DOTS = 3`, and `dotsAt(ms)`.
- `instances/divided-world/cards/you-were-saying/Effect.tsx`: while a live play is waiting and every word there is has typed, the block ends with one element,
  `data-kb-dots`, `aria-hidden`: a space, the dots, then the cursor, in place of the cursor and its place. It is an inline block that does not wrap, as wide as five dots and the cursor, so the post does not change
  height as they cycle. Its own timer runs only while the post is in view and the dots stand. A tail with words and more to come is the control it is with
  words alone. The header's paragraphs on waiting, on the screen reader and on moments are brought to this.
- `.../tail.css`: the dots' box, on the tail's ground, the cursor in it not blinking.
- The builder's tests: `Effect.test.tsx` (two of its cases change with the dots: where a chain's cursor stands, and the one that hears the page, which must not hear a dot; it holds the stylesheet's checks too), a board story of the three states (waiting with nothing, waiting with words, done) in the light and dark
  themes, and `e2e/you-were-saying.spec.ts` for a tail that grows.

Boundary: instances/divided-world/cards/you-were-saying/Effect.tsx, instances/divided-world/cards/you-were-saying/dots.ts, engine/ui/cards/types.ts, engine/ui/cards/claims.ts, engine/ui/data/api.ts, engine/ui/test-world.tsx

Spec: `written` is the effect's map from play to `Written`. "Seen" is the observer saying the block is in view, on a post that is not covered. A dot is a `.` in the element's text; its width is CSS's. The dots' time counts from when they first stand in view, and they begin from none each time they come to stand.
- `dotsAt(ms)` for `ms` at least 0 is 0, 1, 2, 3, 4, 5, 4, 3, 2, 1, each for 450 ms, then from the start.
- `{ waiting: true }` alone, seen: `[data-kb-dots]` holds no dot at first, one after 450 ms, five after 2,250 and four after 2,700, and the cursor is inside it. No word is drawn.
- `{ text, waiting: true }`, seen: the words type in at the card's rate with no `[data-kb-dots]`, which comes when the last character has. When a longer text with the same
  beginning arrives, the dots go, what was shown stays, and only the new words type. When it arrives with no `waiting`, they type and the dots do not come back.
- Reduced motion: the words show at once, `[data-kb-dots]` holds three dots, and they do not change as time passes.
- The status holds `You Were Saying? is still writing.` from when the waiting begins, or the page opens on a tail still being written, until the last text comes. It does not change as pieces land or dots move, and is then empty.
- `{ text, waiting: true }` is the button a finished tail is, named with the words so far. While it is held, and until it has typed back after a hold is let go, there are no dots; then they stand again. A piece that lands during a hold adds nothing to what shows while the hold lasts. When it is let go, the words type back and the new ones after them (held by the builder's own test). An author's erase to the end saves `{ cleared: <version> }` once for the play, and
  words that arrive after it are not drawn.
- Out of view, or on a covered post, no dot moves: the dots stand at what they were or at none. `still` (History) and a moment draw no dots.
- Two plays, the first `{ text }` and the second `{ waiting: true }`: the first's words, then the dots `[data-kb-dots]` once.

Acceptance: `instances/divided-world/cards/you-were-saying/dots.acceptance.test.ts`, `instances/divided-world/cards/you-were-saying/growing-tail.acceptance.test.tsx`

## Task 7. The dots on the board, by eye

Model: inline

**Files:** none of its own. The build puts the story's three states and a recording of a tail growing over three pieces in the PR, in both themes and at a phone's width.

Acceptance: by eye: the owner checks that the dots read as the voice thinking and match look B of `docs/research/2026-12-24-old-voice-pieces/waiting-sign.html`, that the seams between pieces do not show, and that nothing under the post moves as the dots cycle.

## Review focus

- A worker the platform ends in the middle of a call: the words so far stay, the job is taken again within about three minutes (the lease, then the minute job), and nobody is charged twice.
- Two workers on one job after a lease runs out: whether a save by the first can land over the second's, given that `attempts` tells them apart.
- A kick for every hand-on: that no path can start a new worker forever while nothing is written (a worker too old to claim passes nothing on, and a failed call waits for the minute job).
- The advisory lock in a claim: one short transaction at a time on the whole queue, measured at a busy queue's length by the case Task 1 adds to
  `supabase/tests/0146-card-writes-at-scale.sql`.
- The claim's `at_once` counts held jobs whose worker died until their lease ends: up to two minutes with fewer than three at work.
- Jobs already waiting on an instance when the migration lands (every new column has a default, and a job claimed by an old worker finishes as before).
- A hidden version: the words so far of a hidden post reach no reader and no model.
- The scrubber across a paragraph break, and a dropped part of a word that the voice then never finishes.
- An edit in the middle of a hold, an erase as a piece lands, and a reader who has erased the tail on their own screen while it still grows.
- A mask slipping: the event and the row carry the play, the version and the words, and nothing about who cast it beyond what the play's Act already shows.
