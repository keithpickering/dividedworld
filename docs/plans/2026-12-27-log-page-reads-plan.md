Record, written 2026-12-27.

# My log stays fast however large the instance grows: plan

Carries out `docs/plans/2026-12-27-log-page-reads-design.md`. Its pack is `docs/plans/2026-12-27-log-page-reads-acceptance/`.

| PR | What | A player sees |
|---|---|---|
| 1 | `landed`, the kept list, with its triggers, backfill and drift check, and the indexes | Nothing |
| 2 | The views written again over it, and the new read, granted to nobody | The same log, sooner |
| 3 | The grant, and the web and the fake moved to the new read | The new page, whole older pages, tabs that fill |
| 4 | The old read removed, a release later | Nothing |

**No flag.** PRs 1 and 2 put nothing new in a player's reach, and PR 3 lands whole.

**Releases.** PRs 1 to 3 may go out in one release, since migrations deploy before the web. **PR 4 merges only once a
release holding PR 3 has deployed**, so that a page left open across that release still has the read it calls. The coordinating
session checks that before it dispatches PR 4.

**PR 4 waits on the owner's merge.** It adds one acceptance amendment (Task 4).

**#2464** (the ballots and poll closes steps of today's `log_page`) is a small fix of its own, which the coordinating session reports the owner approved on 2026-12-27, and another
session builds on `claude/log-ballots-by-id-2464`. This plan is written as if it had landed, and PR 2 is built after it is on main.

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above
main's newest when built; the numbers here are main's of 2026-12-27, with 0670 left to #2713 and 0680 to #2464. A function or view is changed from its newest
definition: replay the migrations and read it with `pg_get_functiondef` or `pg_get_viewdef`, since `log_page` has been changed by 0517, 0519, 0545,
0555 and 0575, and some of those patch it.

**The masks.** Design, section 8. **Ways out.** No state is added.

## Task 1. The kept list and the indexes

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0685_landed.sql`; `supabase/tests/0685-landed.sql`; `tools/test-sql.mjs` and `tools/test-sql-drift.mjs` (the drift
read after each file names `landed` too); `tools/import-instance.mjs` (the drift check at the end of an import); `supabase/tests/e2e/0003-export.ts` (`HELD`, and
an export short of a `landed` row refused, as `play_post`'s case is); `supabase/tests/0005-default-deny.sql`.

**The pattern** is `play_post`'s (0408): one function defines a row, triggers call one refresh, the backfill and the drift check use the same function.

- `landed_rows(what text, ref text) returns setof landed`: the one definition, a branch for each kind, so a call plans only its own. It is taken from the views' own text (`my_posts_played_on`,
  `my_effects_saved`, `my_posts_written_on`, `my_cards_ended`, `my_caught`, `my_face_down`, `my_duels`, `my_scored_as`, `my_poll_closes`, `my_threads_moved`,
  and `cosmetic_log_rows` for the last three), without the part that asks who the caller is.
- `landed_refs()`: every `(what, ref)` that could have a row. The backfill is `landed_refs()` through `landed_rows`; the drift check compares that with the table, both ways.
- `refresh_landed(what, ref)`: deletes the rows of that name and writes the definition's.
- The triggers hold no rule. They are on `acts` (with a `when` naming the kinds, so any other Act runs none), `play_reach`, `card_texts`, `effect_state` (insert, delete, and an update
  that changes `saved_at`), `card_ledger` (a `played` row), `duel_results`, `scored_as`, `thread_departures`, `trophy_awards` and `trophy_reversals`. Several of
  these rows are written after the Act they belong to, so each trigger refreshes every name its row could complete. The builder's test
  drives every writer (`play_card`, `place_set`, a spring, a take-back, `save_effect`, `write_card_text`, `reverse_card`, a settlement with a duel, `close_poll`, a thread move, an award and its reversal)
  and finds no drift after each.
- `landed_drift()` answers `(what, ref, why)`, granted to `service_role` alone.

The table's key is `(what, ref, character)`; its index is `(character, what, at desc)`. Row-level security is on and nothing is granted.

The indexes for the sources whose character or account and time are in one table: `card_ledger (account, at desc, id desc) where offer is null`; `face_down (account, ends_at desc)`;
`acts (character, created_at desc, id desc)` for `ballot`, and the same for `appeal`; `acts ((payload ->> 'fall_for'), created_at desc)` for an infraction with a `fall_for`, in place of
`acts_fall_for`. Each one's test shows it used, and none is added that `EXPLAIN` does not use in Task 2.

The builder's own tests also cover: the backfill, on a database built from the migrations before this one with rows written there (`databaseBefore`, as `0047-own-reads-same-across-0517.ts` does); two
sessions saving one effect at once; and the drift check driven red by a row removed, a row added and a row moved in time.

Boundary: supabase/migrations/0685_landed.sql, supabase/tests/setup/fixtures.sql

Spec:

```sql
table landed (what text, ref text, character uuid, at timestamptz, held_at timestamptz, by uuid, by_at timestamptz)
function landed_drift() returns table (what text, ref text, why text)
```

One row for each thing that landed on, or came of, a character. `at` is the time the log shows it at. `held_at` is the moment that decides whose line it
is. `by` and `by_at` are the character that did it and when, for the kinds that leave out a player's own doing, and null for the rest.

| `what` | One row for | `ref` | `character` | `at` | `held_at` | `by`, `by_at` |
|---|---|---|---|---|---|---|
| `play` | a `card` Act by a character on a post, a character or a thread | the play | the post's author, the character, or the character that started the thread | the play's time | the same | the caster, the play's time |
| `save` | an effect saved on a card on a post | the play | the post's author | `effect_state.saved_at` | the same | the caster, the play's time |
| `write` | a `card_texts` row of a card on a post | its id | the post's author | its `created_at` | the same | null |
| `endCast` | an admin's `card_end` of a play or of a lockout's spring | the `card_end` | the caster, or the back's setter | the end's time | the play's time; for a spring, its back's | null |
| `endMine` | the same `card_end`, for a play on a post, a character or a thread, or a lockout | the `card_end` | as `play`'s; for a lockout, the character locked out | the end's time | the end's time | the caster and the play's time; for a spring, its setter and its back's time |
| `setEnd` | a back that sprang or was taken back | the back's `set` Act | its setter | the spring's or the take-back's time | the `set` Act's time | null |
| `caught` | a `card` Act a trap caught | the play | the caster | its `played` row's `at` in `card_ledger` | the play's time | null |
| `duel` | each side of a `duel_results` row | the play | that side | the settlement's `ends_at` | the settlement's `applied_at` | null |
| `scoredAs` | a `scored_as` row | the settlement's id | its character | the settlement's `ends_at` | the play's time | null |
| `close` | an admin's `poll_close` | the `poll_close` | the poll's author | its time | the same | null |
| `moved` | a `thread_departures` row a move made | the move | the character that started the thread | the move's time | the same | null |
| `reversed` | a `trophy_reversals` row | the award | the award's character | the reversal's `at` | the same | null |
| `lost` | an award of a belt that another character held | the new award | the character that held it | the new award's `at` | the same | null |
| `beltBack` | a reversal of a belt's award that gave it back to the one before | the reversed award | the character that has it again | the reversal's `at` | the same | null |

- A card on a board has no `play` and no `endMine` row. It has an `endCast` row where an admin ends it.
- A card Act a trap caught still has the `play` row of what it was aimed at. (The log shows it today.)
- A back whose time passed with no spring and no take-back has no `setEnd` row.
- An `endCast` and an `endMine` row are both kept where one player holds both characters. The read chooses.
- Saving an effect again moves the one row's `at`. It never makes a second.
- A row is there as soon as the write that made it commits. No call is needed.
- A character given up or adopted changes no row.
- An Act of any other kind (a post, a reaction, a ballot, a report) makes no row.
- `card_texts` rows of a `set` or a `spring` make no `write` row.
- A `save` row is there while its `effect_state` row is, and goes with it.
- `landed_drift()` answers no row when the table agrees with the Acts. It names, by `what` and `ref`, a row that was removed, a row that belongs to nothing, and a row whose `at` or `character` was changed. `why` is never empty.
- `anon`, `authenticated` and `service_role` cannot read or write `landed`. Only `service_role` can call `landed_drift()`.

Acceptance: `supabase/tests/0685-landed.acceptance.sql`

## Task 2. The views over the list, and the new read

Model: sonnet
PR: 2

**Files:** `supabase/migrations/0690_log_page_newest.sql`; `supabase/tests/0690-log-page-newest.sql`; a new file under `supabase/tests/e2e/` for the same-answer proof; `supabase/tests/e2e/0028-cold-read-budget.ts` (cases of the new
read under `log_page`, on its three fixtures); `tools/check-owner-reads.mjs`; `supabase/tests/0005-default-deny.sql`.

**The views.** `my_posts_played_on`, `my_effects_saved`, `my_posts_written_on`, `my_cards_ended`, `my_caught`, `my_duels`, `my_scored_as`, `my_poll_closes` and `my_threads_moved` are written again: from
`my_stretches()` to `landed` by `character`, `what` and `held_at` inside the stretch, without the rows whose `by` the caller held at `by_at`, then to the Acts for the words. Each
keeps its columns, their order, its options and its grants, and answers the same rows. Each must be quick both ways it is asked: a player's newest 200, and 200 rows by name.

**The new read**, `log_page(in_before timestamptz, in_most integer)`, security invoker, with the settings today's has, and with no default for `in_most` until Task 4 (with one,
`log_page(null)` would be ambiguous). It runs in steps, and a step whose lines are not on the page is never planned:

1. `log_keys(in_before timestamptz, in_most integer) returns table (what text, ref text, at timestamptz)`, security definer, for `auth.uid()` alone. For each source, the newest `in_most + 1` keys at or before the cursor, by index, then the newest `in_most + 1`
   of them all. Where all of those are one instant, every key of that instant instead.
2. The page's edge (design, section 5).
3. The details, from the views by name: `where play = any (…)` and the like. The wallet's, the cards' and the gear's rows are read by their own ids, with the columns `my_wallet_events`, `my_card_ledger` and
   `cosmetic_log_rows` give. The cosmetics take a function by kind and id with `cosmetic_log_rows`'s own text; a trade's lines are built by `trade_give_lines` and its fellows, as `my_trade_log_rows` does. The ballots and
   poll closes look up each one's poll and post by id (#2464's shape).
4. What the lines name: `log_reached(uuid[]) returns uuid[]`, security definer, follows the pointers today's walk follows, two steps, over `acts` alone; then `acts_public` is read once for the ids it answers. Today's walk
   reads `acts_public` at every step.
5. The people: `id`, `name`, `joined`, `staff`, `office` and `group` from `characters_public`, with no profile and no cosmetics.
6. The rest as today: threads, boards, the saves' states, what the caller's boxes hold, standings, season, `heldSince`.

The keys, by source: a settlement the caller has ledger lines in, by its `ends_at` (its lines, its shares: one key); `wallet_events`; `card_ledger` with no `offer`; the time-ended backs, whose returned card and
`setEnds` row are one instant; `packs` as `my_packs` dates them; `surface_marks` and `surface_cuts` (one key for a wash); ballots, reports, appeals, infractions, bans (held by `my_bans`' own `held_at`), falls and group moves from `acts`;
random events, `gear_ledger`, awards; the three trade events; letters; the Pound's rows; and `landed`'s 14 kinds. `crowd` follows the page's crowd wallet rows, as today.

Everything it adds is granted to nobody in this PR. `revoke all … from public, anon, authenticated, service_role`.

The builder's own tests also cover:

- **The same lines as today.** On the cold-read shapes and the rows `0047-own-reads-same-across-0517.ts` plants, for every account: each view answers the same before and after the migration; and the pages of the new
  read, joined from the first to the last, hold exactly the rows of the views, source by source.
- **The cost.** With 20,000 plays, saves and ballots of other players planted, a newcomer's page reads no more buffers than before they were. With 20,000 of the player's own, a page reads no more than a stated number. Both
  are counted in buffers, never in milliseconds.
- **The cold budgets**, read on the workflow's Postgres 17. The plain case (no line at all) must be well under today's 14.0 MB, since almost no step is planned.
- The figures of the design's section 7 again, for the finished function, in the PR's description.

Boundary: supabase/migrations/0685_landed.sql, supabase/migrations/0690_log_page_newest.sql, supabase/tests/setup/fixtures.sql

Spec:

```sql
function log_page(in_before timestamptz, in_most integer) returns jsonb   -- beside log_page(in_before timestamptz)
```

*A line* is one row of a source in the answer's `sources`, except that a settlement's `ledger` rows are together one line, at its `ends_at`, and `crowd` rows are none. A back whose time passed gives a `cards` row and a `setEnds` row; the two are one line.

- It answers for the caller alone, as `log_page(null)` does. It holds every key `log_page(null)` holds, each of `sources`' keys too (`setPasses` stays, empty), and two more: `before` and `newestSettlement`. A row of a source has the same columns.
- **The page.** With `in_most` lines or fewer at or before `in_before`, it holds them all and `before` is null. With more, it holds exactly the lines newer than the `(in_most + 1)`th newest's time, and `before` is that time.
- `in_before` null starts at the newest. A line at exactly `in_before` is on the page.
- **Walking.** Calling again with each answer's `before` until it is null shows every line once: none twice, none missed, of every kind.
- **One instant.** Lines of one instant are never split. Where the newest `in_most + 1` lines are all of one instant, the page is every line of that instant, however many, and `before` is one microsecond earlier, or null where nothing is older.
- `in_most` below 1 is 1, over 200 is 200, and null is 200.
- **Every kind comes on every page**: ballots, poll closes, moved threads, trades, draws, washes and scored-as rows too, on a page asked with a cursor.
- The rows of each source come in the order `log_page(null)` gives them: newest first by the source's own time, and within one instant by the same columns.
- `shares` holds the shares of the page's settlements and of no other.
- `scoredAs` holds the scored-as rows on the page, each a line at its settlement's `ends_at`.
- `acts` holds every Act the page's lines name, as `log_page(null)` does, and none that only an older line names. It holds the `turns`' Acts on every page.
- `threads`, `boards`, `states` and `gives` hold what the page's lines and Acts name, as `log_page(null)`'s do for its own.
- `people` holds the others the page's lines name, and every character the caller once held and does not now. Each has `id`, `name`, `joined`, `staff`, `office` and `group`, and no `profile`.
- `turns` holds, for each of the caller's characters, only the announced Turn dated at its class's start, where there is one.
- **`newestSettlement`** is null where no settlement holds a ledger line or crowd pay of the caller's. Otherwise it is `{"ends_at": …, "from": …}`, whatever page is asked for: the `ends_at` of the newest that does, and the latest of
  that and the times of the caller's own wallet rows for it. A page asked with `from` as its cursor holds that settlement and those wallet rows.
- **Whose line it is** is the views' rule: an Act of a character's belongs to whoever held it then. A play by one of a player's characters on another's post, both held by them, is not in `playsOnMine`, and an admin's end of it is there once, as `cast`.
- `anon`, `authenticated` and `service_role` cannot call it until Task 3 grants it. (Not asserted: Task 3 changes it. A test grants what it calls, inside its own transaction: every function named `log_page` or `log_keys` or `log_reached`.)
- `log_page(null)` answers as it did `[holds]`.

Acceptance: `supabase/tests/0690-log-page-newest.acceptance.sql`, `supabase/tests/0690-log-page-newest.holds.acceptance.sql`

## Task 3. The screens

Model: sonnet
PR: 3

**Files:** `supabase/migrations/0695_log_page_newest_granted.sql`; `engine/ui/data/api.ts` (`LogPage.newestSettlement`); `engine/ui/data/log-page.ts` (`newestLines`, `assembleLog`); `engine/ui/data/fake.ts` (`log`, `logPage`);
`web/src/data/supabase.ts` (`logPage`); `engine/ui/log/useLog.ts` (`mergeLogs`, `older`, the filling); `engine/ui/log/Log.tsx`, `engine/ui/log/Settlement.tsx`; `engine/ui/glass-docs.ts` (`loadLog`, `LogDoc.settled`);
`tools/check-web-reads.mjs`; their tests (the cases of `engine/ui/log/Log.test.tsx` and `Settlement.test.tsx` that answer an older page through `api.log` answer it through `logPage`); `e2e/glass-load.spec.ts` where it counts the log's requests.

- **The grant.** `log_page(timestamptz, integer)`, `log_keys` and `log_reached` to `authenticated`, and to nobody else. `anon` is refused, as it is today.
- **The web's `logPage`** calls `log_page` with `in_before` and `in_most: LOG_ROWS`, turns the sources into rows as now, and does not cut: `assembleLog(read, before)` makes the `Log`. An answer with no `before` key has none older.
- **The fake** cuts by the same rule, `newestLines`, over every row it holds at or before the cursor.
- **`older`** calls `logPage(before)` and joins its Acts, people, titles, states and boxes to what is held. The Acts that cut a Gimmick (`actsCutting`) and the Acts the Pound's lines link are read as `loadLog` reads them: one function for both. `around` goes.
- **`log(before)`** stays in `KayfaApi` as it is, for the laid tests that call it. No screen calls it: `SettlementOnLoad`, with no boot, asks `logPage(null)`.
- **`loadLog`**, where the page stops short of the newest settlement, reads a second page from `newestSettlement.from` and hands it on as `LogDoc.settled`. The summary draws from it. The log does not. It is the one case with a second page.

Boundary: supabase/migrations/0695_log_page_newest_granted.sql, supabase/tests/setup/fixtures.sql, engine/ui/data/api.ts, engine/ui/data/log-page.ts, engine/ui/data/fake.ts, engine/ui/log/useLog.ts, engine/ui/log/Log.tsx, engine/ui/log/Settlement.tsx, engine/ui/log/lines.ts, engine/ui/glass-docs.ts, engine/ui/test-world.tsx, web/src/data/supabase.ts

Spec:

```ts
/* engine/ui/data/api.ts */
interface LogPage { /* as today, and: */ readonly newestSettlement?: { readonly endsAt: string; readonly from: string } | null }
/* engine/ui/data/log-page.ts */
function newestLines(read: LogRead, limit?: number): Log          // limit defaults to LOG_ROWS, 200
function assembleLog(read: LogRead, before: string | null): Log   // every row of `read`, uncut
/* engine/ui/log/useLog.ts */
function mergeLogs(newer: Log, older: Log): Log
const OWN_LINES = 20, FILL_READS = 5
/* engine/ui/glass-docs.ts */
interface LogDoc { /* as today, and: */ readonly settled?: LogPage }
```

**The grant.** `authenticated` can call `log_page(null, 200)` and `anon` is refused it (42501).

**Note, 2026-12-28 (a gap this plan left, settled in PR 3 on the coordinating session's word, #2752).** `log_keys` as Task 2 made it
answered a wallet row's, a card row's and a granted gear's own id as `ref`. Each is a counter the whole instance shares, so two of a
player's own would count the rows written between them. 0695 makes `log_keys` again before the grant, with a null `ref` for those three:
`log_page` asks only whether such a key is there, or how many. The rest of what the three functions answer was read for the same fault. One
stays: a granted gear's `id` in `log_page`'s cosmetics rows, which `cosmetic_log_rows` and today's `log_page` already answer. It and a
check for the kind wait with #2752's other two boxes.

**`newestLines(read, limit)`**, where `read` holds every row at or before a cursor, follows Task 2's page rule, with a settlement's ledger rows one line, and shares and crowd rows none.

- With `limit` lines or fewer it keeps every row and `before` is null. With more, it keeps the rows newer than the `(limit + 1)`th newest line's time, and `before` is that time.
- Where the newest `limit + 1` lines are one instant it keeps all of that instant, and `before` is the microsecond before it, or null where nothing is older.
- 150 wallet rows and 150 card rows at 300 different times keep the newest 200 of both together, not 150 and 150.
- A crowd row is kept where its settlement's `crowd` wallet row is.

**`assembleLog(read, before)`** keeps every row, files the shares under their settlements' lines as `cutLog` does, and gives `before` back.

**`mergeLogs(newer, older)`** keeps every row of both, newer first, for every field of `Log`, `draws`, `wallsDrawn` and `scoredAs` among them. A field neither has is absent `[holds]`. The cursor is `older`'s. A settlement on both is there
once: the one with lines, where only one has them. A crowd row on both is there once.

**The web's `logPage(before)`** makes one request to `rpc/log_page`, with `in_before` and `in_most: 200`, and for a page with no played Gimmick, no face-down card and no Pound line no other. `log.before` is the answer's `before`; an answer with no `before` key has none older, and one with no `newestSettlement` key has none. It keeps every row the answer holds: 250
wallet rows are 250. `newestSettlement` is the answer's, with `endsAt` and `from`.

**Show older lines.** A press calls `logPage` with the page's cursor and calls `log` never. Every kind of line on the older page shows, and every line that was on screen stays. A failed read keeps the lines and says "The older lines could not be read. Try again."

**A tab that fills.** *An own line* is a row whose `characters` holds the tab's character.

- With a character's tab open, fewer than `OWN_LINES` own lines, and more to read, the log reads the next page by itself, and again, until there are `OWN_LINES`, nothing is older, or it has made `FILL_READS` reads for this opening of the tab.
- Every opening of a tab starts a count of its own, coming back to one among them. On All it never reads by itself, but for the settlement below.
- A line of the player's that belongs to no character (a purchase) shows on every tab and is no own line.
- After `FILL_READS` reads "Show older lines" is there and reads one page a press, as ever.
- A read that fails stops the filling and says so. It is not tried again by itself.
- With `open` in the navigation's state and that settlement on no page read, the log reads on in the same way, on any tab, until it is, within the same `FILL_READS`.
- One read is out at a time.

**Nothing has settled.** The log says "Nothing has settled for you yet." only where no settlement is on the pages read and `newestSettlement` is null or absent.
Where `newestSettlement` is set and no settlement is read, a tab with no lines says "Nothing on these pages is <name>'s yet.", as it does today beside a settlement of another character's.

**The summary.** Where the first page's `before` is at or after `newestSettlement.endsAt`, `loadLog` calls `logPage` once more with `from`, and its document has that page as `settled`. Otherwise it makes no second call and has no `settled`.
`SettlementScreen` draws the newest settlement of `settled` where the document has one, else the page's. `LogScreen` draws the page.

**Note, 2026-12-28 (found by PR 3's final review, #2767; the coordinating session asked for it in PR 3).** `from` is when the settlement's
pay was written. A settlement applied late can have over a page of the player's lines between its end and its pay, so the page from `from`
stops short of it too, and the summary said "Nothing has settled for you yet." Only there, `loadLog` makes a third call, `logPage` with
`newestSettlement.endsAt`, and `settled` is the two pages joined: the settlement's lines from the third, its pay from the second. A failed
second or third read fails the load, so the player reads "This screen didn't load" with Try again, never the wrong words.

**The fake.** `logPage(before)` answers `newestSettlement` by Task 2's rule, and pages by `newestLines`.

Acceptance: `supabase/tests/0695-log-page-newest-granted.acceptance.sql`, `engine/ui/data/newest-lines.acceptance.test.ts`, `engine/ui/log/older-pages.acceptance.test.tsx`, `web/src/data/log-page-newest.acceptance.test.tsx`, and by eye: a quiet character's tab filling in on a phone and a desktop, and the summary after a very busy day

## Task 4. The old read goes

Model: sonnet
PR: 4

**Files:** `supabase/migrations/0790_log_page_one.sql`; `web/src/data/supabase.ts` (`log`, `readLogViews`, `readGives`, `readBacks`' callers); `engine/ui/data/log-page.ts` (`cutLog`, `readLogPage`, `readLogPageNow`, `justBefore` where unused) and its tests;
`tools/check-web-reads.mjs`, `tools/check-owner-reads.mjs`, `supabase/tests/0005-default-deny.sql`, `supabase/tests/e2e/0028-cold-read-budget.ts` (the old cases go); the SQL tests that read today's `log_page` by a key that changed (the people's faces, the older Turns).

- `log_page(timestamptz)` is dropped, and `log_page(timestamptz, integer)` made again with `in_most` 200 by default. The 50 or so SQL tests that call `log_page(null)` then test the new read.
- `my_cosmetic_log`, `my_gives`, `cosmetic_log_rows` and `my_trade_log_rows` are dropped where nothing reads them. The other `my_*` views stay: the new read asks them.
- `KayfaApi.log(before)` stays, as `(await logPage(before)).log`: three laid acceptance tests call the fake's.
- **The amendment.** `web/src/data/report-visit-opened.acceptance.test.tsx` (`docs/plans/2026-12-21-backfire-no-visit-plan.md`, Task 3) holds that the web reads `visit_opened` from the view `my_reports`, in two cases. The web reads no view for the log after this. The build
  amends that file without those two cases, keeps the case that reads it from `log_page`, and lists it in the PR, which waits on the owner.

Boundary: supabase/migrations/0685_landed.sql, supabase/migrations/0690_log_page_newest.sql, supabase/migrations/0790_log_page_one.sql, supabase/tests/setup/fixtures.sql

Spec:

- There is one function named `log_page`.
- For a player with lines, `log_page(null)`, `log_page(null, 200)` and `log_page(in_before => null)` answer the same document, with `before` and `newestSettlement` in it.
- `authenticated` can call it and `anon` is refused (42501).

Acceptance: `supabase/tests/0790-log-page-one.acceptance.sql`

## Review focus

- **A writer the triggers miss.** Every path that writes one of `landed`'s kinds, a raw insert by a staff function among them, and rows written after their Act in the same transaction. Drift after each.
- **An instance that already holds Acts.** The backfill's time and lock on the live one, and Acts older than a column or a table a definition reads.
- **A plan that turns bad with the data.** The views by name and by owner, on Postgres 17, for a newcomer and for a player with tens of thousands of rows. A generic plan is kept for the connection's life.
- **Two rules that must agree.** `newestLines` in the fake and the page rule in SQL, on ties, on one instant and on the last page.
- **Settlement ids and time.** `log_keys` may take a player's newest settlements by id only if ids rise with `ends_at`.
- **The masks.** `log_keys` and `log_reached` called straight by a player: nothing of another's, and nothing `acts_public` would not show, a play under a veil and a secret ballot among them.
- **A mask that moved.** Its lines before and after, for both players, and the summary of a settlement scored while another held it.
- **Lines whose other half is older.** With 200 lines a page the pack bought long before it was opened, the present and the appeal more often stand alone. Their words must still be true.
- **The filling tab.** A tab changed while a read is out, a read that lands after the page is left, focus and a screen reader while lines arrive by themselves, and no reads begun for a page only prefetched.
- **Two releases.** An old page on the new server, and the new page the moment the migrations have landed.
