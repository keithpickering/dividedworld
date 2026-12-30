# What fills the database server's memory: design

Record, written 2026-12-30.

**Status: a draft.** Section 1 is measured. Section 2 is what this session proposes; the owner has decided none of it yet, except that `warmConnections` goes to 0 on the live
database for now. The plan is written once section 4's questions are answered.

## 1. What was found

On 2026-12-30 at about 16:04 UTC Divided World's database (Supabase's free plan, Nano) stalled until it was restarted; it recovered at about 16:51. **What triggered the stall is not known.**
Memory, the disk's IO budget and a fault of the host are all still open. This design is about the shortage of memory that was there all day, and does not claim it as the cause.

**How it was measured.** Postgres 17.12 with pg_cron on localhost, every migration through 0870, 128 MB of shared buffers (a guess at the live value), PostgREST 14.1, and one thread of twenty posts.
Memory is a process's private memory as the operating system counts it (`RssAnon`). No deployed database was read. The live figures are the owner's dashboard readings.

**The shortage is older than the warm reads.** `docs/plans/2026-11-15-warm-reads-design.md`, section 1, recorded 1.44 GB committed and a standing 450 MB of swap. On 2026-12-30 it was 1.45 GB and about 300 MB.

| What | Memory | When |
|---|---|---|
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
- **WAL is mostly not ours.** Six jobs wrote about 30 kB in 75 seconds. Two or three 16 MB segments closed on a two-minute timer give the 32 to 48 MB seen every five minutes. The timer's live value has not been read.

**What it adds up to.** Used memory and swap come to about 586 MB on a machine with 404. Ours is roughly 100 to 140 of it. That leaves about 450 to 490 MB that these cuts cannot reach, which is more
than the machine has. It is a subtraction and not a reading of Supabase's own share.

**Where local numbers may not carry over.** Times do not: this machine has memory to spare and a fast disk. A page with polls, spins and plays needs more. Shared buffers and the platform's extensions differ.

**What an admin is shown today.** The Jobs page and the hourly `.github/workflows/job-health.yml` say that a job has stopped. The nightly log check compares players' logs with the Acts and says nothing about the server.
So a stall is reported within about an hour of starting, and a shortage before one is not reported at all.

## 2. What is proposed

1. **Warm reads stay off on Nano.** They cost about 70 MB, the largest thing here that can be switched off. What is lost: the first page after a quiet spell plans again. `boot`'s mean on the live server was 612 ms before the job
   (`docs/plans/2026-12-28-first-arrival-design.md`, section 1), against about 15 ms at best. They come back as they are, at 2, on a server with 1 GB or more. A busy instance's own traffic keeps its connections warm.
2. **Micro is the honest answer.** The cuts ease Nano and do not make the board fit it. Micro has 1 GB. It needs Supabase's Pro plan, $25 a month, whose $10 of compute credit covers one Micro.
3. **The minute jobs stay separate if the board moves to Micro.** One job for all of them would save about 15 to 25 MB for a fraction of a second each minute. It would cost each job its own schedule, history and
   failure, which the Jobs page reads. Their cost does not grow with players. If the board stays on Nano, merging them is the next cut.
4. **The schema's size is left alone.** Moving functions no client calls out of the schema PostgREST reads could save part of its 24 MB. Players can call 269 of the 992 functions that are not triggers, but the edge functions call others
   through the same API, so it is a design of its own. It is recorded, not planned.
5. **An early warning.** The Jobs page and the hourly check say when jobs start late, which pg_cron's own history shows on any instance. The threshold waits on the live history: if jobs did not start late before the stall,
   this would not have warned anyone. Divided World's hourly check could also read swap and disk IO from Supabase's Metrics API, which is in beta, and whose use on the free plan is not confirmed.
6. **The README's pool arithmetic is corrected**: 35 MB for each connection, and the planning peak as measured on a full page.

## 3. The rules

No Act changes, and no state is added that a player, a character or a post can be put in. A job's start time is computed from no private fact, and the new line is an admin's alone. The Jobs page and its read are
the engine's; the Metrics API, the compute size and `warmConnections` are Divided World's.

## 4. Open

- What triggered the stall. The live run history may show whether the server was slowing before it.
- How much memory Supabase's own services take on a nearly empty Nano project.
- Whether the owner moves the board to Micro, which settles proposals 1 and 3.
- Whether late job starts give warning early enough to be worth building.
