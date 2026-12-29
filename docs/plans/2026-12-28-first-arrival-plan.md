Record, written 2026-12-28.

# A faster first arrival: plan

Carries out `docs/plans/2026-12-28-first-arrival-design.md`. Its pack is `docs/plans/2026-12-28-first-arrival-acceptance/`.

| PR | What | A player sees |
|---|---|---|
| 1 | `boot`, `index_page` and the online box cost less to plan | A somewhat faster first page |
| 2 | The setting `warmConnections` | Nothing: nothing reads it |
| 3 | The job that keeps the connections warm | A faster first page after a quiet spell |

**No flag.** Design, section 5. **PR 3 waits on the owner**, since it amends a laid test (Task 3).

**Every task** goes test first. No deployed database, bucket or connector is touched. A migration takes the next free number above main's newest when built; the numbers here
leave 0750 to #2797, and 0760 and 0765 to #2808. A function or view is copied whole from its newest definition, with only the change named; replay the migrations and read it with `pg_get_functiondef` or `pg_get_viewdef`.

**One release or several.** Migrations deploy first, then the seed, the functions and the web. Nothing changes shape. Until the seed writes the setting the job is off, and records its runs.

**The masks and the ways out.** Design, section 5.

## Task 1. Cheaper reads

Model: sonnet
PR: 1

**Files:** `supabase/migrations/0770_first_arrival_reads.sql`; `supabase/tests/0770-first-arrival-reads.sql`; `supabase/tests/0005-default-deny.sql` (the readable list); `tools/check-web-reads.mjs` (`ALLOWED_READS`);
`supabase/tests/e2e/0028-cold-read-budget.ts` (budgets).

- `thread_last`: `threads t` left joined to `acts l` on `l.thread = t.id and l.seq = t.next_seq - 1`, with `thread_open`'s own `last_character` expression, its test that leaves out the Updates thread, and `thread_list`'s test of `unlisted_threads`.
  Granted to `anon` and `authenticated`, as `thread_list` is; `kayfabb_digest` gets nothing.
- `boot` and `index_page`: `thread_list t` becomes `thread_last t`, and nothing else changes. Both keep `security invoker`, their grants and their settings.
- `presence_listed`: its staff arm reads `acts x` with `and not author_veil_covers(x.id)` added. Its columns, their order and its (absent) grants stay.
- **Budgets.** Lower each budget 0028 says is far above its figure, and `boot`'s, `index_page`'s and `thread_page`'s to the file's own rule, all from the workflow's Postgres 17. List them in the PR. Put `thread_page (plain)`'s new figure on #2784.
- **Your own tests:** at 200 threads on a board, `thread_last` for that board's newest is an index read; a planted `thread_last` without the veil test is red.

Boundary: supabase/migrations/0770_first_arrival_reads.sql, supabase/tests/setup/fixtures.sql

Spec:

- `public.thread_last` is a view with the columns `board`, `id`, `title`, `last_at`, `last_character`, in that order. `anon` and `authenticated` may select from it.
- Its rows are exactly `select board, id, title, last_at, last_character from public.thread_list`, for: a plain thread, a thread with several posts, a thread with no Act, a thread the Updates setting names (`updatesThread`; in neither), and an unlisted one (`unlisted_threads`; in neither).
- `boot()` and `index_page()` do not read `thread_list`: neither function's source names it.
- `presence_listed` does not depend on the view `acts_public`.
- `[holds]` For a signed-in player, `boot() -> 'boards'` and `index_page() -> 'boards'` give each board's `last_thread`, `last_title`, `last_at` and `last_character` as `thread_list`'s newest row for that board by `last_at` has them, and nulls for a board with no thread.
- `[holds]` A staff persona who posted inside the presence window is in `presence_listed` with `staff` true, once for each thread, with the time of its newest post there. One whose only post is older than the window is not, and neither is one whose only post inside it has its author hidden by a live veil.

Acceptance: `supabase/tests/0770-first-arrival-reads.acceptance.sql`, `supabase/tests/0770-first-arrival-reads.holds.acceptance.sql`

## Task 2. The setting

Model: haiku
PR: 2, after none

**Files:** `engine/rules/types.ts` (`Settings.warmConnections?: number`, with what it does); `engine/rules/instance.ts` (its rule beside `crowdPayMost`'s, `OPTIONAL_SETTINGS`); `engine/rules/instance.test.ts` where it lists the optional settings;
`instances/divided-world/settings.ts` (`warmConnections: 2`, with a line naming `data-api.json`); `supabase/migrations/0775_warm_connections_setting.sql` (`settings_held`, copied whole, with one branch: `when 'warmConnections' then case when not setting_whole(v, 0, 10) then 'a whole number from 0 to 10' end`);
`supabase/tests/0079-settings-held.sql`.

`screen_settings` does not gain it: no screen reads it.

Boundary: engine/rules/instance.ts, engine/rules/test-instance.ts, instances/divided-world/index.ts, instances/divided-world/data-api.json, supabase/migrations/0775_warm_connections_setting.sql, supabase/tests/setup/fixtures.sql

Spec:

- `warmConnections` may be left out, and the test instance has none `[holds]`.
- When given it is a whole number from 0 to 10. Anything else is a problem naming `warmConnections`: -1, 11, 1.5, `"2"`, `null`, `true`, `{}`, `[]`.
- The database takes and refuses the same values in the settings row `warmConnections`, on an insert and on an update, and refuses with SQLSTATE 23514, naming the key.
- Divided World's is 2, `instanceProblems` lists nothing for it, and it equals `pool` in `instances/divided-world/data-api.json`.

Acceptance: `engine/rules/warm-connections-setting.acceptance.test.ts`, `instances/divided-world/warm-connections.acceptance.test.ts`, `supabase/tests/0775-warm-connections-setting.acceptance.sql`

## Task 3. The job

Model: sonnet
PR: 3, after 1, 2

**Files:** `supabase/migrations/0785_warm_reads.sql`; `supabase/tests/0785-warm-reads.sql`; an end-to-end file under `supabase/tests/e2e/`; `engine/rules/jobs.ts` and `jobs.test.ts`; `engine/ui/admin/Jobs.tsx`, `Jobs.test.tsx`; `engine/ui/data/fake.ts` (its schedules);
`instances/divided-world/settings.ts` (`jobGraceMinutes`, 10); `supabase/tests/0450-job-health.sql`, `supabase/tests/e2e/0003-export.ts`, `tools/test-job-health.mjs` (the counts and lists of jobs); `README.md` (step 2.5 on the pool: the setting, and that it is
changed with `pool`; the list of jobs; the check of design section 6).

**`warm_reads()`**, plpgsql, `security invoker` (a role cannot be set inside a definer), granted to `service_role` alone:

1. Take an account from `admins` (the first by id). With none, go to 5.
2. Take the thread of the newest post (`acts_posts_by_time` serves it) and that thread's board's slug, and every key of `card_kinds`.
3. For the transaction only: `request.jwt.claims` to that account's, `role` to `authenticated`.
4. Call `whoami()`, `conduct_accepted()`, `my_bar()`, `boot()`, `index_page()`, `board_page(slug, 1, keys)` and `thread_page(thread, 1, null, null, keys)`, the last two only when there is a thread. Set `role` back to `service_role`.
5. `record_job_run('kayfabb-warm-reads')`. Last, so that a ping that failed records nothing, and two pings at once wait on the row only for a moment.

**`send_warm_pings(pings integer)`**, a definer function granted to nobody: reads the two Vault secrets as `kick_outbox` does (0490), and makes `pings` `net.http_post` requests to `<url>/rest/v1/rpc/warm_reads`. With either secret missing it sends nothing.

**`keep_warm()`**, a procedure with no arguments, no `set` and no `security definer`, since either forbids a commit; every name in it is qualified. It reads the setting and commits. At 0, or with no setting, it records the run and returns. Otherwise it sends, commits, sleeps until 30 seconds
after it began, sends and commits. The 30 is read from `kayfabb.warm_gap_seconds` where a session sets it, which only the end-to-end test does.

**`schedule_warm_reads()`**, as `schedule_outbox` is: `cron.schedule('kayfabb-warm-reads', '* * * * *', 'call public.keep_warm()')`, then `note_job_scheduled`. The migration calls it. `settings_held` is copied again with the job among those `jobGraceMinutes` may name.

**The Jobs page.** `JobSpec` gains `readonly dataApi?: true`, and the new job is `{ name: 'kayfabb-warm-reads', fn: null, dataApi: true, about: 'Keeps the pages ready for the next visitor', defaultGraceMinutes: 10 }`, between `kayfabb-view-counts` and `kayfabb-write`.
For it the diagnosis names the Vault entries as a function job's does, and says to add a missing one. When both are there and pg_cron's last run succeeded, its next step reads: "The pings are sent and the Data API never answers well. Look at the API's log in Supabase."

**The amendment.** `engine/rules/jobs.acceptance.test.ts` holds that there are fourteen jobs. Write `docs/plans/2026-12-13-outbox-kick-acceptance/amendments/04-jobs.acceptance.test.ts` with fifteen, only the count and its words changed, and its README line. List it in the PR, which waits on the owner.

**Your own tests**, each red first:
- Through dblink or psql, outside a transaction, with the gap set to 1: `call keep_warm()` with the setting at 2 commits two requests, then two more; at 0, none, and the run is recorded.
- On a fresh connection, after one `warm_reads()` as the service role, another player's `boot()` and `index_page()` make no new plan: what the connection holds grows by less than 0.2 MB. Poison: `warm_reads` without its `role` change, if that turns it red; else without its `boot` call.
- What a connection holds after `warm_reads()` has a budget, on Postgres 17, by 0028's measure and rule.
- An instance with no admin, and one with no post: recorded, no error.

Boundary: supabase/migrations/0775_warm_connections_setting.sql, supabase/migrations/0785_warm_reads.sql, supabase/tests/setup/fixtures.sql, engine/rules/jobs.ts

Spec:

- `JOBS` lists `kayfabb-warm-reads`: `fn` is null, `dataApi` is true, `defaultGraceMinutes` is 10, `about` is "Keeps the pages ready for the next visitor", and the entry is frozen. No other job has `dataApi`. The names are in order.
- `cron.job` holds `kayfabb-warm-reads` with the schedule `* * * * *` and the command `call public.keep_warm()`.
- `public.warm_reads()` returns void. `service_role` may execute it; `anon` and `authenticated` may not.
- Called as `service_role`, with an admin who has a character, and a thread with a post: it raises nothing; `job_runs.last_ok_at` for the job becomes now; `current_user` is `service_role` again after it; and no row of `presence`, `reading`, `thread_reads`, `acts` or `account_preferences` is added, changed or removed.
- That one call runs `whoami`, `conduct_accepted`, `my_bar`, `boot`, `index_page`, `board_page` and `thread_page`, each at least once (`pg_stat_get_xact_function_calls`, which the suite's `track_functions` counts).
- With no row in `admins`, or with an admin and no post anywhere, it raises nothing and records the run.
- `public.send_warm_pings(pings integer)`: neither `anon`, `authenticated` nor `service_role` may execute it. With the Vault's `kayfabb_functions_url` at `https://fn.test` and `kayfabb_jobs_key` at `jobs-key`, `send_warm_pings(2)` queues exactly two requests in `net.http_request_queue`, each to
  `https://fn.test/rest/v1/rpc/warm_reads`, with the headers `{"Content-Type": "application/json", "apikey": "jobs-key"}` and the body `{}`. `send_warm_pings(0)` queues none. With either secret missing it queues none and raises nothing.
- Sending records no run: `job_runs.last_ok_at` for the job is unchanged by `send_warm_pings`.
- The setting `jobGraceMinutes` takes `{"kayfabb-warm-reads": 10}`, and still refuses a name that is no job with 23514.

Acceptance: `engine/rules/warm-reads-job.acceptance.test.ts`, `supabase/tests/0785-warm-reads.acceptance.sql`

## Review focus

- **`keep_warm` has no acceptance test**, since a procedure that commits cannot run inside the suite's transaction. Does the builder's own end-to-end test show both rounds, each committed before the next wait, and the run recorded at 0 and with no setting?
- **The same answer.** Do `thread_last` and `presence_listed` answer as before for an Act already on an instance: a thread whose last Act is not a post, a veil that ended, a veiled persona's post, two threads of a board with one `last_at`?
- **A mask.** Can anything a player reads tell that a ping ran, or for whom: a row, a Realtime event, the Jobs page, an error's text? Is every setting `warm_reads` makes local to its transaction, so that the pooled connection keeps no account and no role, also when a read throws half way?
- **Memory.** Two cold pings plan at the same moment, on the smallest server. Is that no worse than two visitors arriving cold, which the pool was sized for?
- **The wait.** Does `keep_warm` hold a lock or an old snapshot while it sleeps, and what does a cancel or a restart in the middle leave behind?
- **The pool raised later.** With `pool` null or above 10, what does the test that holds the two numbers equal tell the owner?
- **Cost at scale.** Is each read `warm_reads` makes to choose its thread and account bounded on a busy instance?
