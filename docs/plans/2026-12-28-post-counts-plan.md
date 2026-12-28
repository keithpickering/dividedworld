Record, written 2026-12-28.

# The staff's post counts stay quick all season: plan

Carries out `docs/plans/2026-12-28-post-counts-design.md`. Its pack is `docs/plans/2026-12-28-post-counts-acceptance/`.

| PR | What | Closes |
|---|---|---|
| 1 | The three counts read the index | #2704 |
| 2 | The outgoing Boss's facts are the copy saved at the handover | F2 of #491 (tick it there; the issue stays open) |

The two PRs touch different functions and may build at once. There is no flag: nothing new is in a player's reach.

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above main's newest when built: the numbers here
are guesses past 0750, which #2797 holds, so expect to renumber. A function is changed from its newest definition: replay the
migrations and read it with `pg_get_functiondef`. **No index is added.**

## Task 1. The counts read the index

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0760_post_counts.sql`; `supabase/tests/0760-post-counts.sql`; `supabase/tests/0050-digest.sql` (its two lists
of what the digest's role may call gain `posts_by_board`); `supabase/tests/0005-default-deny.sql` if it asks for the new functions.

- `posts_by_board(since timestamptz, until timestamptz) returns table (board uuid, posts integer)`: every post with `created_at` in `[since, until)`, grouped by thread first, then by `threads.board`.
  `plpgsql`, `stable security definer`, `set search_path = public, pg_temp`, `set jit = off`. Executed by `service_role` and `kayfabb_digest` only: the digest's role
  has no grant on `acts`, so it needs a definer. It answers counts by board and nothing else.
- `hidden_posts_between(since timestamptz, until timestamptz) returns table (post uuid, at timestamptz)`: the posts of that stretch whose newest version is hidden. It starts from the distinct posts of `conduct_decisions` with outcome `hide` or `hideUntilEdited`,
  with `at >= since - interval '1 day'` (a decision comes after its post, and the day covers two transactions that began the other way round), looks
  each up in `acts` by id, and asks `version_hidden(newest edit or the post, the post)`. The newest edit is by `created_at desc, id desc`, as `acts_public` has it. `service_role` only.
- `digest_boards`: `board_posts` reads `posts_by_board(until - make_interval(days => board_days), until)`. Its owner stays `kayfabb_digest`.
- `handoff_facts`: `posts` reads `posts_by_board(s.starts_at, s.ends_at + interval '1 microsecond')`, since a season's own end is included today.
- `site_activity`: posts by UTC day from the index, less `hidden_posts_between` by the same day. The window's own count comes from the same pass. The refusals, the first whole day, the empty days and the `0` for no whole day stay as they are.

The builder's own tests also cover: the three functions' answers equal their old bodies' (kept in the test under other names) over a fixture with
posts hidden, shown again, hidden until edited and then edited, under a live author veil, on a moved thread, and at the exact edges of a window, a UTC day and a season; and
that no plan of the three reads `acts` by a sequential scan at 20,000 planted posts. The header of `0325_digest_boards.sql` is a record and is left alone.

Boundary: supabase/migrations/0760_post_counts.sql, supabase/tests/setup/fixtures.sql

Spec:

```sql
function site_activity(since timestamptz, until timestamptz, season_start timestamptz) returns jsonb   -- {"posts": n, "medianDay": m}
function digest_boards(since timestamptz, until timestamptz) returns jsonb                              -- {"list": [{"id", "name", "premise", "posts"}], ...}
function handoff_facts(in_season bigint) returns jsonb                                                  -- {"busiest": [{"board", "name", "posts"}], "quietest": [...], ...}
```

All three exist on main, and their signatures, refusals and answers stay as they are.

**What is counted** (every line here holds on main today):
- `site_activity.posts`: posts with `created_at` in `[since, until)` that are not hidden now. `medianDay`: the median count of the same over each whole UTC day from the first midnight at or after `season_start` to the start of `until`'s day. A day with none counts 0, and it is 0 where there is no whole day.
- `digest_boards`: a board's `posts` is every post in `[until - 21 days, until)` (`digestBoardDays`, 21 where unset) on a thread that is on that board now, hidden or not.
- `handoff_facts`: a board's `posts` is every post from the season's start to its end, both included, on a thread that is on that board now, hidden or not. An open season has no end.
- A post is hidden when `acts_public.hidden` says so of it: its newest version (its latest edit, or the post itself) is hidden by the admins' decisions. So a `hide` of it hides it, and an `unhide` or an `approve` of the hidden version after that shows it again.
  A post hidden by one `hideUntilEdited` is shown again by an edit made after that decision. A `hide` that names an older version than the newest one, made after the newest was written, does not hide the post. A decision is never dated before its post, so what the counts say of one that is, is not held.
- A post under a live author veil is counted in all three. (On main the two board counts drop it on an instance with no `anonymous` character. Every seeded instance has one, and the build may count it either way.)

**What it costs** (new; fails on main). Pages are the shared hit and read blocks of `explain (analyze, buffers, format json) select f(...)` for a second call in the same session, with `jit` off and the planted tables analyzed. Between the same fixture
with 1,000 posts and with 5,000, none hidden, written in time order, spread evenly over the same 20 threads and the same 10 days inside the season and the 21 days, each of the three reads at most 800 pages more: one page for every 5 posts added.

**Who may call them** is as it is today: `service_role`, and neither `anon` nor `authenticated`.

Acceptance: `supabase/tests/0760-post-counts.acceptance.sql` (the cost), `supabase/tests/0760-post-counts.holds.acceptance.sql` (what is counted, and who may call)

## Task 2. The outgoing Boss's facts are the saved copy

Model: sonnet
PR: 2, after none

**Files:** `supabase/migrations/0765_saved_handover_facts.sql`; `supabase/tests/0765-saved-handover-facts.sql`; `supabase/tests/0188-handoffs.sql` and `supabase/tests/0448-arc-announcements.sql` only where they state the old behavior.

- `handoff_fact_keys() returns text[]`: the seven keys of `handoff_facts`. The builder's test compares it with the keys `handoff_facts` answers, both ways, so a fact added later fails until it is listed.
- `facts_at_handover(in_handover bigint, in_season bigint) returns jsonb`: the `handover_facts` row where it has every key; `handoff_facts(in_season) || saved` where it lacks one; `handoff_facts(in_season)` where there is none. `plpgsql`,
  so `handoff_facts` runs only on the branches that need it. Granted to `service_role` alone.
- `admin_queue` (`todos`) and `predecessor_handoff` call it with the handover's id and the season they pass today. `meeting_context`'s `handoffFacts`, `arc_plot` and `handover_facts_write` do not change.

Boundary: supabase/migrations/0765_saved_handover_facts.sql, supabase/tests/setup/fixtures.sql

Spec:

```sql
function admin_queue() returns jsonb           -- an admin's call; the to-dos' `facts`, one for each handover that changed the Boss and is not cleared
function predecessor_handoff() returns jsonb   -- {"staff", "season", "note", "facts"}, or null
table handover_facts (handover bigint primary key references season_handovers (id), facts jsonb, at timestamptz)   -- insert only
```

All exist on main. A row of `handover_facts` is written by the trigger `season_handovers_facts` when a handover with an outgoing Boss is.

- `facts` in both is the handover's `handover_facts` row, exactly, where that row has all of `created`, `merged`, `closed`, `beats`, `moves`, `busiest` and `quietest`.
- So a post written, or a board renamed, after the handover changes neither. (On main today it does.)
- Where the row lacks some of those keys, each key it has is the row's, and each it lacks is what `handoff_facts` of that season answers now.
- Where the handover has no row, `facts` is what `handoff_facts` of that season answers now, as on main.
- That season is the handover's own where its `cause` is `departure`, and the season before it otherwise.
- Every other key of both answers is as it is on main.

Acceptance: `supabase/tests/0765-saved-handover-facts.acceptance.sql`, `supabase/tests/0765-saved-handover-facts.holds.acceptance.sql` (a handover with no row, and the other keys)

## Review focus

- `hidden_posts_between`'s one-day margin: a decision whose `at` is earlier than its post by more than that would leave a hidden post counted. Look for any writer or import that could make one.
- The growth of the hidden look-up on an instance with many decisions, and what a table not vacuumed lately adds to the index read.
- `posts_by_board` runs as its owner for the digest's role: that it answers counts by board and nothing else.
- The season's inclusive end: a post at exactly `ends_at` is counted by the season that ends and by the one that starts, as today.
- `facts_at_handover` on an instance whose handovers 0448 backfilled, and on a departure, whose season goes on after the copy was made.
- The cold-read budget on the workflow's Postgres 17, since `admin_queue` changes and this could not be run on Postgres 16.
