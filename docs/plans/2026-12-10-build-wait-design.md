Record, written 2026-12-10.

# The build wait: design

A design session with the owner. Build sessions were taking a long time because each ran the whole build in its own
container, where it reached a 30-minute limit, and then waited on CI as well. The owner asked for two things: a faster
build, and rules under which a session does not sit waiting on a build CI already runs. The plan is
`docs/plans/2026-12-10-build-wait-plan.md`.

## 1. What was measured

All on 2026-12-10, main at b9265e0b.

**The 30 minutes.** `.claude/skills/build-session/SKILL.md` has a build session run `npm run build` before the PR and
again on every head after the final review. A command the session runs in the background is stopped at 30 minutes
unless it names a longer limit. On an idle container with 4 CPUs the build took 1,376 s (23 minutes): `npm run test:ui`
1,127 s, `node tools/test-sql-refusal.mjs` 588 s, `npm run test:engine` 90 s, `npm run typecheck` 76 s, and every other
step together under two minutes of the pool. A container that is busy, or a suite a little larger, reaches the limit
with nothing wrong, and the run starts over. That local run repeats CI's Build workflow, which splits the unit tests
over three runners; the session then waits on CI with a polling loop.

**CI on a ready PR**, the last six green runs of each workflow:

| Workflow | Jobs | Longest job |
|---|---|---|
| Web (e2e) | 7 shards | 15 to 26 min |
| Build | `build` and 3 `ui` shards | 9 to 15 min |
| SQL | 4 shards and `sql-total` | 10 to 14 min |
| Rehearsal | 1 | 7 to 11 min |

A ready PR is green about 26 minutes after a push, and the slowest e2e shard sets that.

**`tools/test-sql-refusal.mjs`.** In CI's `build` job it was 509 s of a 653 s run (run 48489642965's Build). Alone on
the idle container it took 475 s, timed by phase:

| Phase | Seconds | What it is |
|---|---|---|
| The allowed-URL case | 44 | one run of the whole suite against the recording `psql`, to show a `psql` was reached |
| The 27 runs made ready beforehand | 117 | three at a time; each replays 319 migrations through a Node process per `psql` call |
| The checks on the whole run's records | 256 | each check walks all 2,303 recorded calls once for every clone, and `dbOf` and `bodyOf` split a call's full text each time they are asked |
| The rest | 58 | the hang, the signals, the gather cases |

The 256 seconds are the file's own arithmetic, not the suite's work.

**The e2e shards.** `e2e/cost.json` prices each test so the shards carry equal work. It was last measured on
2026-11-26 (run 45850575464). The suite has grown from 5,502 tests to 6,538 since. `tools/check-e2e-cost.mjs` puts the
busiest of seven shards at 16.0 minutes against the budget of 15; shard 1's tests in run 48489642965 took 2,779 s over
two workers, 23 minutes. The earlier design (`docs/plans/2026-11-26-e2e-cost-shards-design.md`, section 4) left the
refresh to "whoever reads the tail's report", and its over-budget line is a report that fails nothing. Nobody read it.

**SQL shard 1** is as long as one file: `0425-pool-read-bounded.sql`, 409 s, a scale test. The shards are cut by
position in the sorted list.

**The unit tests** are 2,659 s of file time over 397 files; the story sweep (`web/a11y.test.tsx`, eight parts) is
1,402 s of it.

## 2. What a build session runs, and how it waits

**Decided (the owner, 2026-12-10): CI is the full build.**

- During tasks a session runs only the tests for the code it changed, as now.
- Once after all tasks, and again on any head after the final review, it runs `npm run build -- --without-ui`: the
  type check and every step but the unit tests, which is the list CI's `build` job runs. With section 3 built this is
  about five minutes, short enough to run in the foreground.
- It marks the PR ready, subscribes to the PR's events and ends its turn. Nothing polls and nothing sleeps. A failed
  job wakes it: it reads that job's log, finds the root cause, fixes it tests first and pushes. Green on every job
  wakes it to start the final review.
- A job cancelled at its time limit with no test failed is re-run alone, once. A second cancellation is filed as an
  issue, because a limit reached twice is a sizing fault and not a runner's bad day.
- After a delta review the rule is the same: CI green on the new head stands where "a full build on the new head"
  stood.
- A session with no PR events (a terminal on the owner's machine) keeps the background until-loop, with its timeout
  written out.

This changes `.claude/skills/build-session/SKILL.md` and nothing in CLAUDE.md. "How a task starts here" asks that a
claim of done be shown with the output that proves it; CI's run on the head is that output.

Weighed:
- *A trimmed local build as the gate, then the same wait.* Safer against one wasted CI round, but it is what was
  decided, less the name: the trimmed run is kept, and it is five minutes.
- *The full local build with a longer limit.* The session still waits twice for one answer. Rejected.
- *CI on drafts, so every task's push is tested.* A ready PR starts 20 jobs after this design; a draft pushed after
  every task would start them a dozen times a build. Rejected: marking the PR ready stays the request for CI.

## 3. `tools/test-sql-refusal.mjs`

**Decided: read each recorded call once.** The checks over a run's records build one index when the run is read: for
each call its database, its body and what it is (a file, a clone made, a database dropped, an after-file read), and for
each database the positions of its calls. Every check then asks the index. The checks assert what they assert now;
none is removed or loosened. The allowed-URL case runs one assertion file, not the suite: it exists to show that a
`psql` was reached.

The 27 runs keep their Node process per `psql` call. Replacing it would change what the file drives (a child that is
spawned, bounded and killed), and with the checks fixed those runs are two minutes of a file the pool runs beside
everything else.

Expected, not yet measured: the file at about 2.5 minutes alone, and CI's `build` job at about 6.

## 4. The e2e shards

**Decided (the owner, 2026-12-10): ten shards, about 15 minutes a job.** The owner's GitHub plan runs 40 jobs at once.
A ready PR then starts 20 (10 e2e, 4 Build, 5 SQL, 1 Rehearsal), so two PRs run side by side with none queued.
Run 48489642965's seven shards held about 16,000 test-seconds; over ten shards and two workers that is about 13.5
minutes of tests a shard, and a job a minute longer.

Weighed: eight shards (about 22 minutes, only back inside the budget) and twelve or more (about 12 minutes, 22 jobs or
more a PR, so two PRs would queue).

**Decided (the owner, 2026-12-10): the daily release refreshes the prices.** The release already runs the whole suite
on main's head every night. A new job, `prices`, runs after `web`: it takes that run's timings, runs the refresh the
tool already has (`node tools/e2e-cost.mjs --refresh`), and pushes `e2e/cost.json` to main as one data-only commit
when it changed. The push is a fast-forward and never forced. If main moved while the job ran, it starts again from
main's new head once, and after that leaves the refresh to the next night and says so in the run's summary. `promote`
does not need `prices`, so a refresh that fails never holds a release.

Weighed:
- *The same job opens a PR.* Nothing lands on main unreviewed, but a PR a workflow opens starts no CI, and someone
  merges a prices file every day or lets them pile up. Rejected.
- *A session refreshes when a check asks.* No workflow change, but it turns an unrelated PR red, and parallel PRs
  conflict on one file. Rejected.

The earlier design rejected fetching another run's artifacts at CI time, for "Portable by construction". This keeps
that: the prices a run packs by are a committed file, and only the job that writes the file reads GitHub.

**Decided by this session, for the owner's review in the PR: the budget becomes two lines.** A refresh can raise the
prices on main with no PR's doing, so a failure at the budget would turn every open PR red for work it did not add.
- At the budget (15 minutes) the check reports, as now, and the `prices` job files an issue asking for another shard,
  unless one with that title is already open. Any session can take it: it is one number added to web.yml's matrix.
- At a hard line (20 minutes, where a job is still inside the 25-minute `globalTimeout` of `playwright.config.ts`) the
  check fails the build. A PR that adds that much e2e work adds the shard in the same change.

## 5. What was left alone

- **The SQL shards.** Dealing files by measured cost would level them at about 8 minutes, with the 409 s file as the
  floor. It needs a second price file, with the staleness this design has just had to cure in the first, to shorten a
  job that is not the longest wait. Not taken.
- **The unit tests.** With section 2 they no longer run whole in a session, and CI's three shards finish inside the
  e2e time. Not taken.
- **A fix push runs every workflow again.** A fix is new code, and a workflow that passed on the old head has not seen
  it. Only a runner's fault gets the re-run of the failed jobs alone.

## 6. Open

- Whether a green run's events always reach a subscribed session is not shown by anything read here. The skill has the
  session leave itself one check-in 40 minutes after a push, so a lost event costs a bounded wait.
- The two figures in section 3 are estimates until the build session records the file's time before and after.
