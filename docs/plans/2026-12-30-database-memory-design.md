# What fills the database server's memory: design

Record, written 2026-12-30.

**Status: a draft.** Section 1 is measured. Section 2 is what this session proposes; the owner has decided none of it yet, except that `warmConnections` goes to 0 on the live
database for now. The plan is written once section 4's questions are answered.

## 1. What was found

On 2026-12-30 at about 16:04 UTC Divided World's database (Supabase's free plan, Nano) stalled until it was restarted; it recovered at about 16:51. **What triggered the stall is not known.**
Memory, the disk's IO budget and a fault of the host are all still open. This design is about the shortage of memory that was there all day, and does not claim it as the cause.

**How it was measured.** Postgres 17.12 with pg_cron on localhost, every migration through 0870, and PostgREST 14.1. The figures in the table are from one thread of twenty posts and 128 MB of shared buffers. The
temporary files and the shared buffers in use were measured later, with the live 280 MB and about 9,000 Acts. Memory is a process's private memory as the operating system counts it (`RssAnon`). The live figures are
the owner's dashboard readings, and one read-only statement the owner approved, run once at 17:38 UTC on 2026-12-30.

**The shortage is older than the warm reads.** `docs/plans/2026-11-15-warm-reads-design.md`, section 1, recorded 1.44 GB committed and a standing 450 MB of swap. On 2026-12-30 it was 1.45 GB and about 300 MB.

| What | Memory | When |
|---|---|---|
| Postgres's shared memory, 280 MB of it shared buffers (read live) | up to 270 to 280 MB, as pages are touched | grows after a restart, then stays |
| Two connections kept warm (0785) | about 70 MB, 35 each | all the time |
| PostgREST's copy of the schema (296 relations, 984 functions) | about 24 MB: 31 MB against 7 with an empty database | all the time, if the live PostgREST shares the machine |
| Planning one page on a new connection | a peak of 13 to 23 MB; 34 for a whole warm ping | a moment |
| The minute jobs, each on a connection of its own | about 4 MB each; six at once reached 19 | under a tenth of a second here |
| An idle connection | 3.4 MB | while open |

- **A warm connection costs more than was recorded.** Postgres's own count (`pg_backend_memory_contexts`) is 22 MB, and the README's 26 comes from that count. The process holds 35. The other 13 is taken to be
  memory freed after planning and not given back to the system.
- **The README's 105 MB for a planning is out of date.** The highest peak seen was 34 MB. The fixture has no polls, spins or card plays, which make a page plan more, so 34 is not the ceiling.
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

**Where local numbers may not carry over.** Times do not: this machine has memory to spare and a fast disk. A page with polls, spins and plays needs more. The platform's extensions differ.

**What an admin is shown today.** The Jobs page and the hourly `.github/workflows/job-health.yml` say that a job has stopped. The nightly log check compares players' logs with the Acts and says nothing about the server.
So a stall is reported within about an hour of starting, and a shortage before one is not reported at all.

## 2. What is proposed

1. **Warm reads stay off on Nano.** They cost about 70 MB, the largest thing here that can be switched off. What is lost: the first page after a quiet spell plans again. `boot`'s mean on the live server was 612 ms before the job
   (`docs/plans/2026-12-28-first-arrival-design.md`, section 1), against about 15 ms at best. They come back as they are, at 2, on a server with 1 GB or more. A busy instance's own traffic keeps its connections warm.
2. **Micro is still the recommendation, on a corrected reason.** Nano could be made to fit more nearly: warm reads off frees about 70 MB, and shared buffers at 128 MB would free up to about 150. That leaves little for the
   file cache, no warm reads, and no room to grow. Micro has 1 GB, and costs about $10 a month more, since the owner already pays for a Pro plan. Section 2.1 is the move.
3. **The minute jobs stay separate if the board moves to Micro.** One job for all of them would save about 15 to 25 MB for a fraction of a second each minute. It would cost each job its own schedule, history and
   failure, which the Jobs page reads. Their cost does not grow with players. If the board stays on Nano, lower shared buffers first (`supabase postgres-config update --config shared_buffers=128MB`, which restarts the
   database), and merge the jobs second. The setting outlives a change of compute size, so it must be deleted on a move to Micro.
4. **The schema's size is left alone.** Moving functions no client calls out of the schema PostgREST reads could save part of its 24 MB. Players can call 269 of the 992 functions that are not triggers, but the edge functions call others
   through the same API, so it is a design of its own. It is recorded, not planned.
5. **An early warning from long runs, not late starts.** Late starts would not have warned of this stall. The longest job run might have, weakly. It is proposed only if the history shows few such runs on good days. Divided World's
   hourly check could also read swap and disk IO from Supabase's Metrics API, which is in beta.
6. **The README's pool arithmetic is corrected**: 35 MB for each connection, and the planning peak as measured on a full page.

### 2.1 Moving to Micro

From Supabase's documentation, read 2026-12-30. Two steps, each the owner's:
1. **Transfer the project to the paid organization.** No downtime is stated from Free to Pro. The project ref, address, API keys, signing keys, connection strings and function secrets stay the same, so the release's project ref and
   keys still work. The owner must own the source organization and be at least a developer in the target. Any GitHub connection made inside Supabase must be removed first, and roles scoped to the project too. An access token scoped
   to the old organization stops working. The README says the release's `SUPABASE_ACCESS_TOKEN` is the account's; run Release once after the move to prove it.
2. **Change the size to Micro.** The project stays on Nano until this is done, and is billed at Micro's price from the transfer. The change usually takes under two minutes of downtime.

It gains daily backups kept for seven days, which Supabase promises only for paid plans. Afterwards, clear the hand-made mark on `warmConnections` so the next seed writes 2.

## 3. The rules

No Act changes, and no state is added that a player, a character or a post can be put in. A job's start time is computed from no private fact, and the new line is an admin's alone. The Jobs page and its read are
the engine's; the Metrics API, the compute size and `warmConnections` are Divided World's.

## 4. Open

- What triggered the stall. Memory, disk IO and the host are all still possible.
- What wrote the temporary files on the live server, and how often long job runs happen on a good day. One more read-only statement would answer both.
- How much memory Supabase's own services take.
- Whether the owner moves the board to Micro, which settles proposals 1 to 3.
