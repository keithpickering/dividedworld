# Cold reads

Record, written 2026-12-03. The design session with the owner, after `thread_page` kept timing out on the deployed
instance's nano and the owner doubted that hardware was the only bottleneck. Its plan is
`docs/plans/2026-12-03-cold-reads-plan.md`. Each decision below was asked one at a time and answered by the owner,
except where a section says it is the session's own choice. The owner confirmed the summary before the plan was
written.

## 1. What was found

Read-only on the deployed instance (migrations through 0465), and by replaying every migration on Postgres on
localhost.

- **The data is not the cost.** The instance holds 389 Acts; `acts` is 1.5 MB, and every read was served from shared
  buffers.
- **A first call on a connection costs far more than a later one.** `thread_page` for a 56-Act thread, as an account,
  on the instance: 1,113 ms and 17,491 buffer hits on a connection's first call, 113 ms and 4,150 on its second. On
  localhost, for a 33-post thread: about 230 ms and about 15 ms.
- **Almost every real call is a first call.** `pg_stat_statements` over 30 days: 3,908 calls of `thread_page`, mean
  1,081 ms, which is the cold figure. The plan-once design (`docs/plans/2026-11-13-plan-once-design.md`) keeps a plan
  for the life of a connection, and the connections do not live: the youngest PostgREST backend was 74 seconds old on
  an instance that had been up for weeks. The session believes PostgREST closes a pooled connection idle for about 30
  seconds; that setting was not confirmed (§9).
- **Every page is the same shape.** On localhost, first call and second call on a connection, and the memory the
  connection holds after the first (a connection that has done nothing holds 1.4 MB):

  | Read | Cold | Warm | Held after |
  |---|---|---|---|
  | `thread_page` | 219 ms | 15 ms | 18 MB |
  | `log_page` | 141 ms | 8 ms | 16 MB |
  | `boot` | 110 ms | 5 ms | 8 MB |
  | `board_page` | 71 ms | 4 ms | 10 MB |
  | `profile_page` | 60 ms | 6 ms | 7 MB |
  | `alerts_page` | 48 ms | 2 ms | 7 MB |
  | `index_page` | 39 ms | 1 ms | 7 MB |

  One connection that has served these seven holds 40 MB.
- **Where a cold `thread_page` goes.** Its body is one statement of 43 materialized CTEs. Prepared on its own, that
  statement takes about 135 ms to plan and 15 ms to run; its generic plan is about 2,000 lines and scans `acts` 71
  times. With `acts_public` swapped for a plain table of the same rows, planning falls to about 57 ms: the view, read 19
  times, is a little over half of it. Planned part by part (noisy to a few milliseconds): the thread, its page range,
  the posts and the plays on them take about 37 ms; the origin box about 35 ms more; polls about 47 ms more; heads, spun
  threads, rewinds and the assembly the rest. A thread with no origin and no poll pays for all of it.
- **A warm call is fatter than it needs to be.** About half of a warm `thread_page` on localhost is `language sql`
  helpers that cannot be inlined (`post_version`, 2.6 ms for 20 posts; `quote_hidden`, `warn_points`, `shown_payload`,
  `post_kind` and others). One warm call scanned `acts` sequentially 77 times.
- **The timeouts.** In the 24 hours before the session: 25 calls of `/rpc/thread_page`, median 2.2 s, p95 15 s, five
  answered 5xx. The session's reading is a cold call sharing the nano's CPU with the minute's cron burst; no single
  failure was traced.
- **A cold call is not only a quiet instance's problem.** A kept plan is thrown away, on every connection, when a
  table it reads is analyzed. A busy instance analyzes `acts`, `presence` and the count tables often, so its pages
  replan often; and each connection that keeps its plans holds tens of megabytes for them.

So the owner's doubt holds. A micro doubles the room; it does not change what a cold call costs or how often one is
made.

Also found, and not this design's (§2): Edge Functions polled the database about 13,000 times in a day against 25 page
reads; `system_tick` averages 84 ms every minute; `cron.job_run_details` is 160 MB of the instance's 203 MB and is
never purged.

## 2. Scope: cold reads here, idle polling next (the owner's choice)

This design is the screens' reads. The idle polling, `system_tick` and the purge of `cron.job_run_details` are a second
design, taken up after this one. Weighed: reads alone, with nothing said about polling; and everything in one design,
which would have made the reads wait on questions about polling that need their own measurements.

## 3. The shape of a page read: staged (the owner's choice)

A heavy page read stops being one statement. It becomes a few `plpgsql` steps, each a small statement whose result is
held in a variable:

1. The page's range: the thread or board, the page, its bounds.
2. The Acts the range holds, read through `acts_public` once, and from them the ids of everything else the page
   shows.
3. Those other Acts (the plays on the page's posts, their riders), read through `acts_public` by id, once.
4. Each optional part, only when the page has one: a spun thread's origin box, polls, a visit's quiz, rewinds.
5. The assembly of the answer from the variables.

`plpgsql` plans a statement the first time it runs, so a part that does not run is never planned, and a plain thread
costs what a plain thread holds. `acts_public` is read two or three times for a page where it is read 19 times today.
(The summary the owner confirmed said once, and once more for an origin box; reading the code showed the plays on a
page's posts are found from the posts, so they are a second read. The budget of §4 holds the count, whatever it is.)

What a step may branch on is a public fact about the page: it is a spun thread, a post on it is a poll, a rewind play
is live on it. No step is skipped or run because of who the caller is (§7).

Weighed:
- **One statement and a cheaper `acts_public`.** It reaches every reader of the view at once, the client's own
  selects included. It reopens the veil's design and the guards of `0434_reads_bounded_on_any_plan.sql`, its gain on
  `thread_page` stops at the 135 to 57 ms above, and every page still plans the parts it does not show.
- **Staged pages, with the cheaper view open** (chosen). Staging leaves the view read two or three times a page, which
  shrinks what a cheaper view could still save; it is taken up only if the client's own selects show slow (§9).

What each page answers does not change: same arguments, same JSON, same refusals, same grants, owner, `search_path`
and the plan-once settings.

## 4. The budget: memory after a cold call (the owner's choice)

A test opens a fresh connection for a read, calls it once, and reads how many bytes the connection holds
(`pg_backend_memory_contexts`). Over the read's budget, the suite fails. Four fresh connections that each called
`thread_page` once held exactly 18,713,512 bytes, 10,901,824 of them cached plans: the figure is the same on every
run, it is the memory the nano is short of, and it rises and falls with how much a read plans.

Weighed: the size of each statement's plan counted from the plan, as the scale tests read plans, which needs a list of
a staged page's statements and helpers that could drift from the function; and time against a calibration query, which
is what a player feels but varies with the machine and with what else CI is running.

- A page that has optional parts is measured on two fixtures: a plain one and a full one. The plain budget is the
  tight one, since it is what shows the optional parts were not planned.
- A budget is the measured figure and a small margin. A change that needs more raises the number in its own PR, where
  a reviewer sees it.
- The figure differs between Postgres versions (localhost here runs 16, CI and the instance 17). Budgets are set from
  CI's version, and the test names that version when a budget fails on another (the session's own choice).

## 5. Which reads (the owner's choice)

Every stable function in `ALLOWED_RPCS` (`tools/check-web-reads.mjs`, the one list of what the screens call) has a
budget, so a read added later cannot ship without one. A read that is light today has today's figure recorded, so it
cannot grow unseen. The seven heaviest pages are staged, heaviest first: `thread_page`, `log_page`, `board_page`,
`boot`, `profile_page`, `alerts_page`, `index_page`. A page that staging gains little is left as it is, with the
figures that say so in its PR.

Weighed: budgets for the seven only, which needs a second list of the pages that matter; and `thread_page` alone, with
the rest in a later design, though the other pages are cold as often and share the same CPU.

The budget test needs one thing the plan-once check avoided: the arguments to call each read with. It holds them
beside each budget, and fails when a stable read in `ALLOWED_RPCS` has no row (the session's own choice; there is no
measuring a read without calling it).

## 6. The helpers a page reaches (the owner's choice)

Every `language sql` function a screen read calls, that Postgres does not inline, becomes `plpgsql` with a kept plan;
or, where it is a pure one-line helper, loses what stops it being inlined. A check holds it: in the same fresh
connections the budget test opens, Postgres's own function statistics (`track_functions`) name every `language sql`
function the read called, and one that is not on an exemption list, with its reason, fails the suite. The plan-once
design passed these helpers over because it had no way to find what a page reaches without reading function bodies for
names; the statistics count the calls themselves.

Weighed: only the helpers measured as costly today, which leaves the next one free to arrive as `language sql`; and
leaving helpers out, with the warm cost open.

The check sees what the fixtures reach, so a helper only a rare branch calls can be missed; the full fixture exists to
keep that small. A kept plan holds memory, so converting helpers moves some budgets up; the task records each. One
caution from `0434_reads_bounded_on_any_plan.sql`: a function there was moved to `plpgsql` because a kept SQL plan
named an index that a later statement dropped. Each conversion keeps the function's own settings, and the tests that
already call it are what show it still answers.

## 7. What the change keeps

No state a player, a character or a post can be put in is added, so there is no way out to name. All of it is engine;
no instance content is involved and no interface changes.

Masks. A step runs or not on a public fact about the page, so what a staged page plans and how long it takes says
only what any reader of the page could already see. The caller's own ballots are read when the page has a poll, whoever
the caller is. A plan is kept per connection, never per account: a connection's first call of a part is slower than its
later ones whoever makes it, and which connection a request lands on is the pool's choice. The budget test and the
helper check read memory and call counts in a test database and add no response.

## 8. After it ships

The two measurements of §1 are read again on the instance once the migrations are applied: `thread_page` on a
connection's first and second call, and the edge logs' median and p95 by RPC over a day. A build session touches no
deployed database, so the session that dispatches it, or the owner, reads them.

## 9. Open

- **A cheaper-to-plan `acts_public`** (§3). Taken up if the client's own selects on the view
  (`web/src/data/supabase.ts`) show slow once the pages are staged.
- **The pool's idle time.** Whether PostgREST's idle timeout is what ends the connections, and whether Supabase lets an
  instance raise it, was not confirmed. Nothing here depends on it: a longer-lived connection keeps more plans and
  holds more memory, and a busy instance replans after each analyze anyway.
- **The second design** (§2): idle polling by the Edge Functions, `system_tick` when nothing is due, and the purge of
  `cron.job_run_details`.

## Amendment, 2026-12-03: what an earlier design had already settled

Written the same day, after the build session stopped at Task 1 and asked. The design session had not read
`docs/plans/2026-11-15-warm-reads-design.md` or `supabase/tests/e2e/0028-cold-read-budget.ts`. The sections above are
left as written; where they differ from this amendment, the amendment holds. None of the owner's five decisions
changes.

- **§1, the pool.** It is not unconfirmed. The warm-reads design found the same thing (nearly every call a
  connection's first), declared Divided World's Data API pool (`instances/divided-world/data-api.json`: a pool of 2,
  idle 60 s) and has the release keep the deployed project at it. The three PostgREST backends this session saw are
  that pool and its listener. So the claim here is narrower than §1 puts it: a connection is reused while someone is
  clicking, and a read is cold after a quiet stretch, a pool restart, or an analyze. The 30-day mean cited in §1 spans
  the days before that design shipped and proves less than §1 says; the last day's figures (median 2.2 s, five 5xx in
  25 calls) and the cold and warm measurements stand.
- **§3 is the design the warm-reads design left open** (its §8, "Pages reading the view once": "the rewrite is a
  design of its own then, with these figures"). Its figures and this session's agree: 18.3 MB held after a cold
  `thread_page` there, 18.7 here.
- **§4, the budget exists.** `0028-cold-read-budget.ts` already measures what a fresh connection keeps after each
  screen function's first call and holds it to a recorded budget, with its poison, in both directions (a budget far
  above its measurement fails too), on Postgres 17 only, with who is online pinned. Its measure counts the catalog cache
  by the bytes it uses and every other context by its blocks (issue #968, the owner's choice), which is steadier than
  the plain sum §4 describes. The owner's choice in §4 was that measure in kind; 0028's is the one kept. What this
  design adds to 0028 is the plain and full pair for each of the seven pages. No second budget file is made.
- **§5, the list.** 0028 budgets the screen functions (`boot`, every `_page`, the search reads; the rule in
  `supabase/tests/e2e/screen-functions.ts`). The owner's choice was every stable read in `ALLOWED_RPCS`. 0028 gains the
  stable reads on that list it does not already hold, read from the same setting the plan-once check reads, so there is
  still one list.
- **§6, the helper check** uses 0028's fresh connections, in an end-to-end file beside it.
- **§9, "The pool's idle time"** is closed: declared at 60 s, the most Supabase's management API takes.
- **The figures in §1 and §4** were taken on Postgres 16 on localhost by a plain sum of `total_bytes`. They are not
  comparable with 0028's budgets (`thread_page` 15.1 MB, `log_page` 13.7, `board_page` 9.5, `boot` 6.4, `index_page`
  5.9, `profile_page` 5.8, `alerts_page` 5.4), which are the workflow's Postgres 17 by 0028's measure. The budgets a
  task lowers are 0028's.
