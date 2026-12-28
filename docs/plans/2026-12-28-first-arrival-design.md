Record, written 2026-12-28.

# A faster first arrival: design

Settled with the owner on 2026-12-28, through the session that dispatched this one: the owner approved every recommendation in sections 2 to 5.
The plan is `docs/plans/2026-12-28-first-arrival-plan.md`. It follows `docs/plans/2026-11-15-warm-reads-design.md` (the pool of two) and
`docs/plans/2026-12-03-cold-reads-design.md` (staged pages, the cold-read budget).

## 1. What was found

**The deployed instance**, read by the owner on 2026-12-28 (migrations through 0688, pg_cron 1.6.4):

| Read | Calls | Mean | Standard deviation | Least | Most |
|---|---|---|---|---|---|
| `boot` | 1,124 | 612.5 ms | 864.2 | 14.6 | 7,120.6 |
| `index_page` | 1,989 | 382.1 ms | 682.0 | 5.3 | 7,587.5 |

The Data API held two request connections, last used 39 and 100 seconds before. Each had done almost all its work in its first moment, so each was
opened for one visit. (A third, 42 days old, is taken to be the API's schema listener.)

**On localhost** (Postgres 16, main's migrations, 33 masks, 54 threads). With 400 posts and with 8,000 the figures were the same to 2 ms, so data
is not the cost.

| Read | First call on a connection | Later calls | After `discard plans` |
|---|---|---|---|
| `boot()` | 45 ms, 11,800 pages | 2 ms, 240 pages | 27 ms |
| `index_page()` | 41 ms, 10,100 pages | 1.3 ms, 165 pages | 26 ms |

So of `boot`'s 45 ms about 26 is planning, 17 is loading the catalog and compiling functions, and 2 is reading.

- **Why so many calls are first calls.** PostgREST gives a request the connection idle longest and replaces one idle past its limit. Divided World's limit is
  60 s, the most Supabase takes. The limit is applied only when a request comes: with a limit of 6 s, connections left alone for 18 s were still open on PostgREST 14, and the
  next request replaced the one it took. So a connection seen idle for 100 s fits a limit of 60 s. Nothing here depends on the exact limit, as long as it is over 30 s.
- **0670 probably made it more common.** Until then the minute jobs called the Data API every minute. An idle minute no longer does. This was not measured.
- **What is planned.** `boot` and `index_page` read `thread_list` for each board's last thread. They want four columns, and plan a view that joins 18 tables to describe
  where a spun thread came from. The online box reads `acts_public`, which works out what each post shows, for two columns.
- **What a player waits for.** The first page draws when `boot` and the page's own read have both landed. They run side by side, so the slower one counts.

## 2. Two changes (the owner's choice)

1. **The reads cost less to plan** (section 3). It helps every cold read, whatever made it cold.
2. **The connections stay warm** (section 4). It removes the cold read from an ordinary arrival, on every page it covers.

| Index arrival, localhost | `boot` | `index_page` |
|---|---|---|
| Cold today | 45 ms | 41 ms |
| Cold, cheaper reads | 32 ms | 20 ms |
| Kept warm, through PostgREST (today's reads: about 55 ms cold) | about 5 ms | about 4 ms |

Weighed and left:
- **Fewer indexes on `acts`.** It has 74, and the planner looks at each one. Dropping 59 saved about 7 ms of planning and cost about 10 ms of reading.
- **Boot without the session's reads before it.** They cost under 3 ms in the database, so it saves one round trip at most, and a page would be asked for before it is known who asks.
- **Parts of boot after the first paint.** No part is large once section 3 is done: the largest, the player's characters, is about 6 ms of a cold call. The HUD would fill in
  late again, which `docs/plans/2026-11-05-forum-load-design.md` removed.
- **One call for boot and the page.** They would run one after the other: 69 ms cold, against 45 side by side.
- **A longer idle limit.** 60 s is Supabase's most.

## 3. Cheaper reads

- **`thread_last`**, a new view: a board's threads, each with `board`, `id`, `title`, `last_at` and `last_character`, exactly as `thread_list` answers those columns: the same threads left out
  (the Updates thread, an unlisted one) and the same stand-in for a veiled author. `boot` and `index_page` read it in place of `thread_list`.
- **`presence_listed`** reads `acts` in place of `acts_public`, leaving out a post whose author a live veil covers (`author_veil_covers`, the function `acts_public` itself asks). The answer is the same:
  `acts_public` gives such a post to the stand-in, which the view already leaves out.

What `boot`, `index_page` and `presence_box` answer does not change. `board_page` and `thread_page` use the online box too, so they plan a little less. That gives
`thread_page (plain)` some room under its budget (#2784).

## 4. Keeping the connections warm

**The job.** `kayfabb-warm-reads` runs every minute (`* * * * *`). It sends one ping for each connection to keep, all at once, commits, waits until 30 seconds after it began, and
sends them again. A ping is a `pg_net` request to the Data API's `warm_reads`, made as the service role with the jobs key and address the other jobs use.

**A ping** calls what a visit calls: `whoami`, `my_bar`, `conduct_accepted`, `boot`, `index_page`, `board_page` and `thread_page` (the owner's choice of pages). It reads the thread with the newest post, and that
thread's board. A connection then holds about 22 MB, inside the 26 the pool was sized for. My log, Alerts and profiles stay cold, since each adds memory a small server lacks.

**The setting** is `warmConnections`, a whole number from 0 to 10. 0, or no setting, is off. Divided World's is 2, its pool's size, and a test holds the two equal.

What settles each doubt:

- **Every connection is reached.** Pings sent together go to different connections. On PostgREST 13 and 14, 48 of 48 pairs did in one test. In another, which cut every connection first,
  22 of 24 did. The two misses were not traced; every arrival after those rounds was warm. Pings spaced out one at a time were tried and dropped: on PostgREST 13 the pool fell to one connection and nothing opened the second.
- **One is busy.** Both pings use the free one. The busy one stays open because it is in use, and is warmed on a later round.
- **A player arrives during a ping.** Their request waits for a connection. A warm ping took about 11 ms on localhost and a cold one about 190; the deployed instance is slower. This happens at most twice a minute, and only while a ping runs.
- **A refresh of statistics, or a release, drops plans.** After rows changed and were analyzed, `boot` and `index_page` took 47 and 43 ms, as cold as a new connection. After one round, 4 ms each. So the cold window is at most about 30 seconds, and section 3 is what
  helps inside it. A release that replaces a function is expected to act the same and was not measured.
- **A ping cut by a statement timeout** keeps the plans it had made: one cut at 70 ms left `boot` and `index_page` warm.
- **The wait.** The job's session sleeps for about half of each minute and holds one of the database's connections and one of pg_cron's places (32 by default). The whole run is about 30 seconds, under the two-minute statement limit Supabase is understood to give its `postgres` role (not read here). A lower limit would end the run after its first round, and the Jobs page would still say the job runs. pg_cron never runs a job beside
  itself: a late run queues one more, which pings early and does no harm.
- **Its history** is 1,440 rows a day beside about 9,000 today, and 0660 prunes them after a week.
- **A scheduler that takes only minutes** is enough. A schedule of `30 seconds` was refused, since the Jobs page cannot read one and would call the job stopped.
- **A busy instance.** Its own traffic keeps connections warm. The pings cost the same whatever its size: twice a minute for each connection, with each read bounded by a page.

**The Jobs page.** The job records a good run from inside `warm_reads`, after its reads. So a ping that is refused or fails shows as a stopped job, not a running one. With the setting at 0 the job itself records the run.
The row's words are "Keeps the pages ready for the next visitor".

**Not proven:** that Supabase's Data API takes the jobs key in `apikey`, as its Edge Functions do. If it does not, the Jobs page says the job is stopped, and pages load as they do today. Section 6 checks it.

## 5. The masks, the ways out and the layers

- **The masks.** A ping reads as an account from `admins`, inside the database, and answers nothing. Only the service role may call it. The API's request log holds the function's name and no account. A ping read no more than that account may read. It calls no `here` and no
  `mark_read`: a ping on localhost changed no table, so it is nobody's presence, view or visit. Its one write will be the job's own row. Which connection is warm does not depend on who asks.
- **`thread_last`** is granted to players, and holds only columns `thread_list` already gives them.
- **Ways out.** No state is added to a player, a character or a post. A stopped job leaves pages as they are today.
- **Layers.** All of it is engine but the number, which is Divided World's. A self-hosted Supabase has the same address and the same two PostgREST settings.
- **No flag.** Neither change is a feature a player can reach half of.

## 6. After the release

Once the third PR is live and an hour has passed, this read-only statement says whether it works. The owner runs it, or approves its being run:

```sql
select
  (select jsonb_build_object('last_good_run', now() - r.last_ok_at) from job_runs r where r.job = 'kayfabb-warm-reads') as job,
  (select jsonb_agg(jsonb_build_object('age', now() - backend_start, 'idle', now() - state_change) order by backend_start)
     from pg_stat_activity where usename = 'authenticator') as pool,
  (select jsonb_object_agg(coalesce(h.status_code::text, 'no answer'), h.n) from (select status_code, count(*) as n from net._http_response where created > now() - interval '1 hour' group by 1) h) as answers,
  (select jsonb_agg(jsonb_build_object('q', left(query, 60), 'calls', calls, 'mean', round(mean_exec_time::numeric, 1), 'total', round(total_exec_time::numeric), 'min', round(min_exec_time::numeric, 1)))
     from pg_stat_statements where query ilike '%"boot"%' or query ilike '%"index_page"%' or query ilike '%"warm_reads"%') as reads;
```

- **Working:** the last good run is under a minute old, two connections besides the listener are many minutes old and idle under about 30 seconds, and the answers are 200s or 204s (the other jobs' requests are counted among them).
- **The key is refused:** 401 or 403 among the answers, and no good run.
- **The gain:** `boot`'s mean since the release, which is the change in `total` over the change in `calls` against the figures in section 1. `warm_reads`' own mean is what a ping costs.

## 7. Open

- **What a ping costs on the deployed instance.** The session's guess is about 1% of one core. Section 6 measures it. If it is far more, the setting is the way back.
- **`thread_page`** is still the slowest cold read (72 ms on localhost), so on a thread's address section 3 alone saves almost nothing. Only the pings help there.
