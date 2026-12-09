# Cold reads: plan

Record, written 2026-12-03. Carries out `docs/plans/2026-12-03-cold-reads-design.md` (its sections are cited as §N),
task by task.

Every task is test first: the test named, its red run recorded, then the code, then the green run. Every migration is
tested on Postgres on localhost; no task touches a deployed database or service. All of it is engine; no instance
content is involved and no interface changes. No state a player, a character or a post can be put in is added. No
response, payload, Realtime event or timing is computed from a private fact (§7): each staging task says what its steps
branch on. No setting changes shape, so nothing here is split over two releases. Two checks are added, each with its
poison: the cold budget (Task 1) and the helper check (Task 2).

Numbers: migrations start at `0466` and the SQL test is `0466`, the next free on main when this was written; a task
that finds them taken uses main's next, as earlier PRs have.

The order: 1, then 2, then 3 to 9 in order. Tasks 3 to 9 each rewrite one page and are one PR each, or one PR for all,
as the build session judges; each must be green on its own. A plan that lands on main between two of them and
redefines a staged page regenerates from the staged definition, never from an older one.

What every task may assume, from the code as it stood on 2026-12-03:

- `tools/test-sql.mjs` gives every file a clone of the template, with `track_functions = all`,
  `kayfabb.client_rpcs` (`ALLOWED_RPCS` joined by commas) and `kayfabb.scratch_url` (the clone's own URL) set on the
  database. `tests.commit(statements)` in `supabase/tests/setup/fixtures.sql` runs SQL on a dblink connection of its
  own and commits it; `tests.become(account)` sets the claims and the role for the transaction.
- `supabase/tests/0320-client-reads-plan-once.sql` requires every stable read in `ALLOWED_RPCS` to be `plpgsql` with
  `plan_cache_mode = force_generic_plan` and `jit = off`. Every function this plan rewrites keeps both.
- `tools/check-web-reads.mjs` holds `ALLOWED_RPCS` and `SCREEN_HELPERS`. A function a task adds for a page to call is
  added to `SCREEN_HELPERS` with its reason, as that file's comments require.
- A session that creates its temporary schema (its first temp table) changes its effective `search_path`, and every
  kept plan of a function with `set search_path = public, pg_temp` is made again. A measuring connection therefore
  creates no temp object between a read's first call and its measurement.

## Task 1. The cold budget (§4, §5)

Model: sonnet

**Files:** a new `supabase/tests/0466-cold-budget.sql`; `supabase/tests/setup/fixtures.sql` only if a fixture helper is
worth sharing.

**What:**
- The file commits its fixture through `tests.commit` (a fresh connection sees only committed rows; the clone is
  dropped after the file) and analyzes it:
  - **plain:** two accounts with a character each, a thread of 33 posts between them on a board, and nothing else on
    it. No play, poll, spin, visit or rewind.
  - **full:** a spun thread whose origin is a post with plays on it, holding a poll with ballots (the reader's own
    among them), posts with card plays in force and ended, a play with riders, an edited post, a live rewind, and a
    visit with its quiz where the fixtures can make one. The same accounts follow the thread, hold alerts and have log
    rows, so `log_page`, `alerts_page`, `boot` and `profile_page` have something to show.
- `pg_temp.cold_bytes(as_account uuid, call text) returns bigint`: opens a dblink connection to
  `current_setting('kayfabb.scratch_url')`, and on it, in one transaction, becomes the account (or anon when null),
  runs `select <call>` once, resets the role, and answers
  `(select sum(total_bytes) from pg_backend_memory_contexts)`; then disconnects. One connection for each measurement.
- A `values` list in the file: `(read, fixture, as_who, call, budget_bytes)`. One row at least for every stable
  function in `public` named in `kayfabb.client_rpcs`; two (plain and full) for `thread_page`, `board_page`,
  `log_page`, `boot`, `profile_page`, `alerts_page` and `index_page`. `as_who` is `reader`, `admin` or `anon`, whichever
  the read answers for. A read that only raises (`screen_refusal`, as `UNCOUNTABLE_READS` in `tools/test-sql.mjs`
  records) is in a second list of `(read, reason)` and has no row.
- The assertions:
  1. **Determinism:** `cold_bytes` of the plain `thread_page` call, taken three times, is one number. If it is not on
     CI's Postgres, stop and report: the design's measure does not hold there (§4).
  2. **Coverage:** every stable function in `public` named in `kayfabb.client_rpcs` has a row or a reason, or the file
     raises naming each that has neither.
  3. **The budgets:** every row's `cold_bytes` is at most its `budget_bytes`, or the file raises naming the read, the
     fixture, the figure and the budget, and the Postgres major version the budgets were set on.
  4. Each figure is printed with `raise notice`, so a run's log is the record of today's cost.
- **Setting the budgets:** each is the figure CI's Postgres 17 measures, rounded up to the next 100 kB, plus 5%. The
  figures come from the red run in CI (localhost here is Postgres 16 and measures differently). The PR lists every
  read's figure. These are today's costs, recorded before anything is rewritten.

**Red run first:** with every budget at 0, the file fails naming each read and its figure. That run is where the
figures are read from.

**Poison (in the file):** a planted stable `plpgsql` read, `public.planted_fat_read()`, whose one statement reads
`acts_public` 20 times in a union, measured against the budget of a planted lean one that reads it once: the check
must name the fat one. Then a planted stable read with no row and no reason, set through
`set_config('kayfabb.client_rpcs', …, true)`: the coverage assertion must name it.

## Task 2. Helpers a screen read reaches (§6)

Model: sonnet

**Files:** `supabase/tests/0466-cold-budget.sql`; a new `supabase/migrations/0466_screen_helpers_keep_plans.sql`.

**What:**
- `pg_temp.cold_bytes` becomes `pg_temp.cold_read`, answering the bytes and, from the same connection and
  transaction, the names of every `language sql` function in `public` whose `pg_stat_get_xact_function_calls` is above
  zero after the call. Postgres counts a call of a function it did not inline, so the list is exactly the `language sql`
  functions the read ran as functions.
- A `values` list `(name, reason)` of exemptions, the reason at least 20 characters: a function that must stay
  `language sql` says why (a policy or an index reads it, or it must stay inlinable somewhere a screen read does not
  reach it from).
- The assertion: over every row of Task 1's list, the union of those names, less the exempt, is empty; or the file
  raises naming each function and one read that reached it.
- The migration, for each function the red run names:
  - **`plpgsql` with a kept plan** (most): the same signature, return type, volatility, `security definer` or invoker,
    owner, grants and every setting it has, plus `plan_cache_mode = force_generic_plan` and `jit = off`; the body its
    statement in a `return` or `return query`, with `#variable_conflict use_column`, as
    `0368_client_reads_plan_once.sql` converted the client reads.
  - **Inlinable** (only an immutable, invoker, one-expression function with no table read, such as `post_kind`): its
    `set` clauses removed and every name in its body schema-qualified, so Postgres inlines it into its caller. Confirm
    each by `explain (verbose)` of a caller showing the expression and no function call. A function a policy, a
    generated column or an index expression uses keeps its volatility and is checked against `pg_depend` first.
  - A function read by something that needs it `language sql` goes on the exemption list instead.
- `0434_reads_bounded_on_any_plan.sql` records one function that broke as a kept SQL plan when an index it named was
  dropped; `plpgsql` makes its plan again, which is why this direction is safe. Do not add `enable_seqscan` or any
  other planner setting a function does not already have.
- After the migration, measure every budget again. A kept plan holds memory, so some rise: raise those rows to the new
  figure by Task 1's rule, and list each before and after in the PR, beside a warm `thread_page` timing before and after
  (the third call on one connection, localhost, median of five).

**Red run first:** the file fails naming every `language sql` function the reads reach.

**Poison (in the file):** a planted `language sql` stable function with `set search_path`, called from a planted
read: the check must name it; with the name on the exemption list it must not; and replaced by a `plpgsql` function it
must not.

## Task 3. `thread_page`, staged (§3)

Model: sonnet

**Files:** a new `supabase/migrations/0467_thread_page_staged.sql`; `supabase/tests/0466-cold-budget.sql` (budgets);
a new `supabase/tests/e2e/0466-thread-page-same-across-0467.ts`; `supabase/tests/0372-origin-scale.sql` and
`supabase/tests/0410-post-plays-scale.sql` (how they read the cost); any other test that lifts `thread_page`'s
statement from its definition (`grep -l "thread_page(uuid" supabase/tests` against `pg_get_functiondef`).

**The function today:** `thread_page(in_thread uuid, in_page integer, in_seq integer, per_page integer, effect_cards
text[])`, last defined by the highest-numbered migration that holds `function public.thread_page(` or
`function thread_page(`; read it from the replayed database with `pg_get_functiondef`, not from one file. A refusal for
`per_page`, then one `return (with … select jsonb_build_object(…))` of 43 materialized CTEs, in this order: `pp`,
`s`,
`pg`, `rng`; `range_acts`, `drawn`, `page_acts`, `page_posts`, `nested`, `posts`; `on_ids`, `on_all`, `on_posts`,
`ends_on_posts`, `above`, `kept_span`, `kept_reach`, `kept_window`, `kept`, `played`, `answers_on`, `vis`; `o_on`,
`o_act`, `o_ids`, `o_all`, `o_plays`, `o_shown`, `o_ends`, `o_cast`, `o_post`; `pl_post`, `pl_cur`, `pl_polls`,
`pl_voters`, `pl_cast`, `pl_mine`; `ids`, `who`, `wanted_plays`, `heads`; `spun`; `rw`.

**What:** the same function, in steps, each result in a `plpgsql` variable (a scalar, a `jsonb`, an array of ids, or
an array of a view's row type such as `acts_public[]`, read back with `unnest`). No temporary table (the function is
stable, and a temp schema remakes every plan). The groups above are the steps:

1. The range (`pp` to `rng`): one statement on `thread_open`. A thread that is not found answers as today.
2. The page's Acts (`range_acts` to `posts`): `acts_public` read once, by thread and seq range.
3. The plays on the page's posts (`on_ids` to `vis`): their ids from the definers that already answer them
   (`post_play_ids`, `play_rider_ids`, `post_kind_counts`), then `acts_public` read once by those ids.
4. The origin box (`o_*`): only when the range's row says the thread is spun (it has an origin Act or an origin
   place).
5. Polls (`pl_*`): only when an Act of the page, or the origin Act, is a poll or a ballot.
6. Heads (`ids` to `heads`): one statement over the ids the earlier steps gathered.
7. `spun`, and rewinds (`rw`): `rw` only when `post_rewind_plays` answers a play for the page's posts.
8. The assembly: the `jsonb_build_object` of today, from the variables.

Every branch is on a public fact about the page. None reads the caller: the caller's own ballots (`pl_mine`) run
whenever step 5 runs. Where two steps today read the same rows of `acts_public` (a play that is both on a post and in
the origin box), the later step takes them from the earlier variable. `acts_public` is read at most twice for a plain
thread and three times for a full one; if the code needs a third or fourth, say why in the PR. Keep the settings, the
grants, the owner and `stable`, and add any function the steps call to `SCREEN_HELPERS`.

**Tests, first:**
- **The same answer.** `0466-thread-page-same-across-0467.ts`, an upgrade test as `supabase/tests/e2e/psql-db.ts`
  describes (`databaseBefore`): in the database before `0467`, build the plain and the full thread (Task 1's fixtures,
  shared through `fixtures.sql` if they are not already) and a thread of three pages, and record `thread_page`'s
  answer for each, as the reader, as the other account and as anon, for page 1, a middle page, the last page, an
  `in_seq`, and a `per_page`; apply `0467`; the answers must be equal as `jsonb`, each named when it is not. Fields
  that read the clock are compared after the same fixed `now` is used on both sides, never dropped. Red first: with a
  `0467` that changes one field.
- **The budget.** In `0466-cold-budget.sql`, the plain `thread_page` budget drops to the staged figure by Task 1's
  rule, and the full one to its own. Red first: the new plain budget against the unstaged function, the design's poison
  (§4); record that run in the PR.
- **The scale tests.** `0372-origin-scale.sql` and `0410-post-plays-scale.sql` lift `thread_page`'s one statement out
  of its definition and count rows in its plan, which a staged function does not have. They count instead from the
  transaction's own statistics, which see every step and helper: before and after one call in a transaction,
  `pg_stat_get_xact_numscans`, `pg_stat_get_xact_tuples_returned` and `pg_stat_get_xact_tuples_fetched` of `acts`,
  `play_post`, `post_kinds` and of the indexes each bound names (the functions take an index's oid as they take a
  table's). Each existing bound keeps its number or says in the file why the new measure moves it, and each file's
  existing poison (an index dropped, a helper that answers a post's whole history) is run red again under the new
  measure. A bound that the new measure cannot express is reported to the owner, not dropped.
- The 34 assertion files that call `thread_page` are the rest of the proof; all green.

**Record in the PR:** the plain and full figures before and after; a cold and a warm timing before and after
(localhost, median of five fresh connections); and the count of sequential scans of `acts` in one warm call before and
after.

## Tasks 4 to 9. The other six pages

Each of these is Task 3's recipe on one page, and each starts by measuring, as the design session measured
`thread_page` (§1): read the function from the replayed database, prepare its statement with its arguments as
parameters under `plan_cache_mode = force_generic_plan`, and take the planning time of the statement cut off after each
group of CTEs, on a fresh connection each time, median of three. That says which parts cost and which a plain page
could skip. Then:

- Stage the page where a part can be skipped on a plain fixture, or a view read several times can be read once.
- Leave it where neither is so: change nothing, keep its recorded budget, and say so in the PR with the figures (§5).
  That is a finished task.

**Files, for each:** a new migration (the next number); `supabase/tests/0466-cold-budget.sql` (the page's budgets
lowered to the staged figures by Task 1's rule); a new `supabase/tests/e2e/NNNN-<page>-same-across-MMMM.ts` (the same
answer across the migration, as Task 3's, on the fixtures the task names, each read as the reader, as the other
account and as anon where the page answers anon); and any test that lifts the page's statement from its definition
(`pg_get_functiondef`), reworked as Task 3 reworks the two scale tests. **Record in each PR** what Task 3 records.

What each page is today, from its definition as it stood on 2026-12-03, and what its steps may branch on:

### Task 4. `log_page(in_before timestamptz)`

Model: sonnet

Last defined by `0463_giftbox_gives.sql`; 28 kB, the second heaviest. One statement: about 25 sources of the caller's
own rows, each a view (`my_ledger`, `my_wallet_events`, `my_card_ledger`, `my_packs`, `my_posts_played_on`,
`my_posts_written_on`, `my_draws`, `my_walls_drawn_on`, `my_face_down`, `my_caught`, `my_cards_ended`,
`my_infractions`, `my_bans`, `my_falls_taken`, `my_group_moves`, `my_reports`, `my_appeals`, `cosmetic_log_rows`,
`my_ledger_shares`, `my_crowd_paid`, `my_scored_as`, `my_ballots`, `my_threads_moved`, `turns_announced`, `gift_box`),
merged into one page by time (`walk`); then the Acts the page names through `acts_public` once (`ac`, `reach`); then
the people, threads, boards, standings and gifts those rows show (`pe`, `th`, `gv` and the rest).

The sources must all be read to know which rows are the page's, so they are planned whatever the page holds, and the
measurement may show most of the cost is there. If so, stage only what follows `walk` (each kind's detail only when the
page holds a row of that kind) and report the sources' share to the owner as a finding: a kept table of log rows would
be a design of its own, not this task. Every branch here is on the caller's own page, shown only to them, which no
other account's request can observe; say so in the migration's header. Fixtures: an account with an empty log, the full
account, and a second page by `in_before`.

### Task 5. `board_page(in_slug text, in_page integer, effect_cards text[])`

Model: sonnet

Last defined by `0448_arc_announcements.sql`. CTEs: `b` (`boards_now`), `p` (`board_counts`), `went`
(`board_closed_to`), `page_ids` (`board_page_ids`), `sticky_ids` (`staff_stickies`), `fetched` and `listed`
(`thread_list`), `stickies`, `pins` (`pinned_threads`), `banner` (`effects_above`), `marked`, `wanted`, `threads`,
`people`; then `board_stubs`, `effect_state`, `effect_releases`, `reaction_tallies`, `my_reactions`, `reading`,
`thread_view_counts`, `profile_cosmetics`, `presence_box`, `my_alerts_unread`.

Candidates to run only when the board has one: where a closed board's threads went, stubs, staff stickies, pins, the
banner and its effect rows. Each is a public fact about the board. `my_reactions` and `reading` are the caller's and
run for every signed-in caller alike, never only when the caller has reacted or read. Fixtures: an open board of plain
threads, a board with pins, stubs, a sticky and a board card, a closed board, and page 2.

### Task 6. `boot()`

Model: sonnet

Last defined by `0386_crowd_boot.sql`. Reads `screen_settings`, `whoami`, `account_preferences`, `my_characters`,
`profile_cosmetics`, `character_profiles`, `characters_public`, `my_wallet`, `my_cards`, `thread_list`, `is_admin`,
`my_alerts_unread`, `next_settlement_at`, `settlements`, `my_ledger`, `my_crowd_paid`.

The first branch is signed in or not: anon's `boot` needs none of the `my_*` parts. Beyond that, a part may run only
when the caller has what it shows (a character, a settlement to see); those are the caller's own facts, seen only by
them. Fixtures: anon, a new account with no character, and the full account.

### Task 7. `profile_page(in_character uuid)`

Model: sonnet

Last defined by `0434_reads_bounded_on_any_plan.sql`. CTEs: `c` (`characters_public`), `sid` (`stand_in_acts`), then
`acts_public`, `rv` (`class_reveals`), `tn` (`turns_announced`), with `profile_cosmetics`, `character_profiles`,
`character_post_counts`, `standing_place`, `settlements`, `current_season`, `acts`, `my_alerts_unread`.

A branch is on a public fact about the profiled character (it is the stand-in, it has a reveal or an announced Turn),
never on who owns it or whether the caller does: a profile read by its owner and by a stranger runs the same steps.
0434 made the stand-in's Acts a read of their own (`stand_in_acts`); keep that as it is. Fixtures: a plain character, a
character with a reveal and a Turn, and the stand-in's profile, each read as its owner where it has one, as another
account and as anon.

### Task 8. `alerts_page(in_before timestamptz)`

Model: sonnet

Last defined by `0423_rulings_alerts.sql`. Reads `my_alerts` for the caller's page, `alert_line_refs` and `chain` for
what each alert points at, `acts_public` once for those Acts (`ac`), then threads (`th`), `account_preferences`,
`my_account_opened`, `profile_cosmetics`, `character_profiles`, `characters_public`, `reading`.

The caller's own page, as Task 4: what follows the page of alerts may run only when the page holds an alert that needs
it. Fixtures: no alerts, one of each kind the fixtures can make, and a second page.

### Task 9. `index_page()`

Model: sonnet

Last defined by `0368_client_reads_plan_once.sql`; the lightest of the seven (about 7 MB cold on localhost, 1.4 MB of
it a connection's own). CTE `bs` (`thread_list`), then `profile_cosmetics`, `presence_box`, `my_alerts_unread`. It has
little to skip; the measurement decides, and leaving it is the likely outcome.

**Then, for the whole plan:** list every read's budget as Task 1 recorded it and as it stands now, in the last PR,
with the note that the instance's own figures are read by the owner or a design session after the migrations are
applied (§8).

## Review focus

- **The same answer for Acts an instance already holds.** The same-answer tests compare the fixtures' pages. Does a
  staged page answer the same for shapes the fixtures lack: a thread whose origin post is itself a poll, an ended play
  with riders, a post edited and then rewound, a veiled author, a secret ballot, a page past the last?
- **A mask in a branch.** Does any step of `thread_page`, `board_page` or `profile_page` run, skip or read more because
  of who the caller is, who owns a character, a class, or who reacted? In `log_page`, `boot` and `alerts_page`, is every
  branch on the caller's own facts only, and unobservable to another account?
- **A generic plan over an array.** A staged step reads by `= any($1)` or `unnest($1)` with no knowledge of the
  array's length. At a busy instance's scale (a page of 50 posts, a post of 5,000 plays, a thread of 6,000 posts), is
  each step an index read, as the reworked scale tests claim, and were their poisons seen red under the new measure?
- **The budget as a measure.** Is `cold_bytes` one number on CI across reruns and shards? Does a budget fail for a
  reason other than the read (a fixture another task grew, autovacuum analyzing mid-file, a Postgres minor version)?
- **Helpers.** Did any converted helper change what it answers under a role or a `search_path` it was not tested
  with? Is any function made inlinable now inlined somewhere it exposes a table to a role that could not read it? Does
  anything in `pg_depend` (a policy, an index, a generated column) hold a function that was converted?
- **Memory, the other way.** Converting helpers keeps more plans. Is the total a connection holds after the seven
  pages lower than the 40 MB the design measured, and by how much?

## Amendment, 2026-12-03: the budget already exists

Written the same day, after the build session stopped at Task 1 and asked (the design's own amendment says why). The
tasks above are left as written; where they differ from this amendment, the amendment holds. Listed in the build's PR
under `Plan gaps`, against Task 1.

**No `supabase/tests/0466-cold-budget.sql` is made.** Everywhere a task above names that file, it means
`supabase/tests/e2e/0028-cold-read-budget.ts`, with its measure (`keptBytes`), its rule for setting a budget (the
workflow's Postgres 17 figure, rounded up to one decimal, plus 0.3 MB), its far-under check, its Postgres 17 gate and
its pin on who is online, all unchanged. 0028 refuses to measure on another major version, so on a machine with
Postgres 16 the figures come from the workflow's run; say so in the PR rather than loosen the gate.

**Task 1 becomes: extend 0028.**
- `BUDGETS` is keyed by function today. It gains a fixture for each entry, so the seven pages (`thread_page`,
  `log_page`, `board_page`, `boot`, `profile_page`, `alerts_page`, `index_page`) each hold a `plain` and a `full`
  budget; every other function keeps its one. 0028's existing call for each of the seven (its thread of twenty posts
  and five plays, and so on) is not the plain one: the plain fixture is Task 1's (posts only), the full one Task 1's
  full fixture, built in 0028's own committed fixture beside what is there, with the presence pin still holding
  (`onlineFaults`): the new accounts' masks are not online.
- The names 0028 requires a budget for are `screenNames` today. They become that set and every stable function in
  `public` named in `kayfabb.client_rpcs` (read from the database's setting, as
  `supabase/tests/0320-client-reads-plan-once.sql` reads it; no copy), less `UNCOUNTABLE_READS` (`tools/test-sql.mjs`).
  `budgetFaults` already names a function with no budget and a budget with no function; drive it red on a planted
  stable read in the setting.
- Task 1's determinism assertion, its in-file fat-read poison and its `raise notice` of figures are dropped: 0028
  has each already (three identical measurements in its own design, the thirty-reads poison, the table in a failure's
  message).
- **Red run first:** the workflow's run with the new entries at 0 MB, which is where their figures are read from.

**Task 2's check** is a new end-to-end file beside 0028 (the next free number in `supabase/tests/e2e/`), which takes a
fresh connection for each of 0028's calls the way 0028 does (export what it needs from 0028 rather than copy it) and
reads `pg_stat_get_xact_function_calls` there. The exemption list and the poison live in that file. The migration is
as Task 2 says. After it, 0028's budgets are set again from the workflow's run where they moved, in either direction.

**Tasks 3 to 9** lower budgets in 0028. Task 3's poison (the unstaged `thread_page` against the new plain budget) is
recorded from the workflow's run.
