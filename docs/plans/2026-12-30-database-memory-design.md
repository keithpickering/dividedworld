# What fills the database server's memory: design

Record, written 2026-12-30.

The owner's decision settles it: the board on Nano is the test instance, and the true launch is a fresh project on Micro, by the README's "Relaunching on a new project". So this design is a record of what was
measured, what the README now says, and what to do if the test board stalls again. It has no plan, since nothing is left to build.

## 1. What was found

On 2026-12-30 at about 16:04 UTC Divided World's database (Supabase's free plan, Nano) stalled until it was restarted; it recovered at about 16:51. **What triggered the stall is not known.**
Memory, the disk's IO budget and a fault of the host are all still open. This design is about the shortage of memory that was there all day, and does not claim it as the cause.

**How it was measured.** Postgres 17.12 with pg_cron on localhost, every migration through 0870, and PostgREST 14.1. The minute jobs, PostgREST and WAL were
measured on one thread of twenty posts with 128 MB of shared buffers. The full pages, the temporary files and the shared buffers in use were measured later, with the live 280 MB and about 9,000 Acts. Memory is a process's private memory as the operating system counts it (`RssAnon`). The live figures are
the owner's dashboard readings, and one read-only statement the owner approved, run once at 17:38 UTC on 2026-12-30.

**The shortage is older than the warm reads.** `docs/plans/2026-11-15-warm-reads-design.md`, section 1, recorded 1.44 GB committed and a standing 450 MB of swap. On 2026-12-30 it was 1.45 GB and about 300 MB.

| What | Memory | When |
|---|---|---|
| Postgres's shared memory, 280 MB of it shared buffers (read live) | up to 270 to 280 MB, as pages are touched | grows after a restart, then stays |
| Two connections kept warm (0785) | about 70 MB, 35 each; about 90, 45 each, where the pages hold a poll, a spin and card plays | all the time |
| Two connections that have served every kind of page | about 130 MB, 65 each | until they close |
| PostgREST's copy of the schema (296 relations, 984 functions) | about 24 MB: 31 MB against 7 with an empty database | all the time, if the live PostgREST shares the machine |
| One page on a new connection, at its peak | 13 to 23 MB; 37 for a full thread page | a moment; most of it stays |
| The minute jobs, each on a connection of its own | about 4 MB each; six at once reached 19 | under a tenth of a second here |
| An idle connection | 3.4 MB | while open |

- **A connection costs more than was recorded.** Seven pages in turn (`boot`, the index, a board, a full thread, a profile, My log and Alerts) leave it holding 65 MB, the same in three runs, and a second round adds nothing. Postgres's own
  count (`pg_backend_memory_contexts`) is 47, and the README's 26 came from that count on the pages of November. The rest is taken to be memory freed after planning and not given back to the system.
- **The README's 105 MB for a planning is out of date.** No peak was more than about 8 MB above what the connection then kept, and the peak over all seven pages was the 65 it kept.
- **Why a connection's plans are large.** After one ping it holds about 330 kept statements: about 12 MB of plans and their sources, 4 MB of catalog cache and 2 MB of compiled functions.
- **The jobs' connections repeat work.** Seven jobs' SQL read 4,919 pages on seven connections and 2,369 on one, which peaked at 5.5 MB.
- **WAL is mostly not ours.** Six jobs wrote about 30 kB in 75 seconds. Two or three 16 MB segments closed on a two-minute timer give the 32 to 48 MB seen every five minutes. The live timer is 120 seconds.
- **Shared buffers are probably the largest single item.** 280 MB is 69% of the machine, where a quarter is the usual advice. The repository sets no value, so it is taken to be Supabase's; their documentation states no default.
  Locally a warm ping, four more pages and the minute jobs together touched 14 MB of them, and 20 with the nightly log check. The live database is larger, at 452 MB.
- **Temporary files: 1.1 TB since 2026-10-29**, 151,811 files of about 7.3 MB, or 1.7 a minute. No page or job tried here wrote one, at 9,000 Acts and the live `work_mem`. Reading `pg_stat_statements` did, every time: one file
  as large as all the query text it holds, 12.3 MB here. The live server runs Supabase's metrics exporter, so its regular reads are the likely source. This is not confirmed live.

**What it adds up to.** The dashboard's 286 MB used, about 120 MB of cache and about 300 MB of swap come to about 706 MB on a machine with 404. Shared buffers are counted in the cache or in swap, and not in the 286. So this session's first
reading, that 450 MB or more was beyond any cut, was wrong: up to 270 MB of the whole is shared memory, which has a setting.

**Before the stall**, from pg_cron's history since 2026-12-26:
- Jobs did not start late. The median start was 0.13 to 0.29 s after the minute in every hour. Then 351 runs failed with "job startup timeout", from 16:05 to 16:50.
- Jobs ran longer from the hour the release with the warm reads landed: the 95th percentile went from 0.16 to 0.60 s to 0.46 to 1.43 s. It was 0.14 s after the restart with warm reads off. That release carried other
  changes, and a restart also helps, so this is a correlation.
- In the half hour before, the longest run of a five-minute period reached 3.2 and 4.8 s. How often that happens on a good day has not been read.

**Where local numbers may not carry over.** Times do not: this machine has memory to spare and a fast disk. A page with more kinds of card on it may need more. The platform's extensions differ.

**What an admin is shown today.** The Jobs page and the hourly `.github/workflows/job-health.yml` say that a job has stopped. The nightly log check compares players' logs with the Acts and says nothing about the server.
So a stall is reported within about an hour of starting, and a shortage before one is not reported at all.

## 2. What was decided

1. **The launch project is on Micro** (the owner's choice). It has 1 GB, and costs about $10 a month beside the Pro plan the owner already pays for. The README's step 2 and its relaunch steps now say so. There the pool is 2, `warmConnections` is 2
   and `shared_buffers` stays as Supabase sets it for the size.
2. **`warmConnections` is 2 on the new project on purpose.** It comes from the code at the first seed. The 0 set by hand is the test project's alone, and the nightly seed keeps it there, since a row changed by hand is marked as tuned.
3. **The test board stays on Nano with warm reads off** (the owner's choice). What is lost: the first page after a quiet spell plans again. `boot`'s mean there was 612 ms before the job
   (`docs/plans/2026-12-28-first-arrival-design.md`, section 1), against about 15 ms at best.
4. **The README's pool arithmetic is corrected**: 65 MB for each connection, and nothing added for planning.

**Weighed and not done:**
- **One job for all the minute jobs.** It would save about 15 to 25 MB for a fraction of a second each minute, and cost each job its own schedule, history and failure, which the Jobs page reads. Their cost does not grow with players.
- **Fewer functions in the schema PostgREST reads.** This could save part of 24 MB. Players can call 269 of the 992 functions that are not triggers, but the edge functions call others through the same API, so it is a design of its own.
- **Moving the test project to the paid organization.** Supabase's documentation states no downtime and the same project ref and keys. It is not needed, since the launch project is new.

**On a busy instance** a connection's memory follows the number of page kinds, not of players or Acts. A larger pool costs 65 MB for each connection, and the README's arithmetic says how to choose one.

## 3. If the test board stalls again

Each step is the owner's. Neither is part of any plan.
1. **Before restarting it, if it still answers, or soon after**, run the statement in section 5. It only reads. It says what wrote the temporary files, which statements read the disk most, the largest tables, and on how many five-minute
   periods of each day a job ran long.
2. **Lower `shared_buffers` to 128 MB**, which restarts the database:

   ```bash
   supabase postgres-config update --config shared_buffers=128MB --remote=<ref> --experimental
   ```

   It could free up to about 150 MB. Supabase's documentation does not say whether the free plan allows it. The value outlives a change of compute size, so delete it (`supabase postgres-config delete --config shared_buffers`) before giving
   the project a larger one.

## 4. Open

- **What triggered the stall.** Memory, disk IO and the host are all still possible.
- **Whether an early warning is worth building.** Late job starts would not have warned of this stall. Long runs might have, weakly: 3.2 and 4.8 s in the half hour before. How often a good day has such runs is not known, and the statement in
  section 5 would show it. Supabase's Metrics API gives disk IO and other server readings, and is in beta.
- **What wrote the temporary files**, which the same statement would show.
- **How much memory Supabase's own services take.**

No Act changes, no state is added that a player, a character or a post can be put in, and nothing here answers from a private fact.

## 5. The statement

It ran on localhost and has not been run on the live server. It reads up to 45,000 rows of job history and writes one temporary file of about 7 MB. It returns the first 160 characters of up to 16 statements; their values are normally
replaced with placeholders, but read the result before passing it on.

```sql
with texts as materialized (
  select queryid, calls, temp_blks_written, shared_blks_read, total_exec_time, length(query) as len, left(regexp_replace(query, '\s+', ' ', 'g'), 160) as q, userid::regrole::text as who from pg_stat_statements
), runs as materialized (
  select date_bin('5 minutes', start_time, '2026-01-01') as t, extract(epoch from end_time - start_time) as secs
  from cron.job_run_details where runid > (select max(runid) - 45000 from cron.job_run_details) and start_time is not null and end_time is not null and command not like '%keep_warm%'
), longest as (select t, max(secs) as most from runs group by t)
select jsonb_build_object(
  'statements', (select jsonb_build_object('n', count(*), 'text_bytes', sum(len)) from texts),
  'since', (select stats_reset from pg_stat_statements_info),
  'spills', (select jsonb_agg(x) from (select who, calls, pg_size_pretty(temp_blks_written * 8192) as written, round(temp_blks_written * 8.0 / 1024 / greatest(calls, 1), 1) as mb_each, q from texts where temp_blks_written > 0 order by temp_blks_written desc limit 8) x),
  'disk_readers', (select jsonb_agg(x) from (select who, calls, pg_size_pretty(shared_blks_read * 8192) as read, round(total_exec_time) as ms, q from texts order by shared_blks_read desc limit 8) x),
  'largest', (select jsonb_agg(x) from (select c.oid::regclass::text as name, pg_size_pretty(pg_total_relation_size(c.oid)) as size from pg_class c where c.relkind in ('r', 'm', 't') and c.relnamespace <> 'pg_toast'::regnamespace order by pg_total_relation_size(c.oid) desc limit 10) x),
  'long_runs_by_day', (select jsonb_agg(x order by x.day) from (select date_trunc('day', t) as day, count(*) as periods, count(*) filter (where most > 1.5) as over_1_5, count(*) filter (where most > 3) as over_3, round(max(most)::numeric, 1) as most from longest group by 1) x),
  'shared_buffers_from', (select jsonb_build_object('source', source, 'default', boot_val, 'file_value', reset_val) from pg_settings where name = 'shared_buffers')
) as reading;
```
