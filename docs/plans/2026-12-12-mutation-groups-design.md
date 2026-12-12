Record, written 2026-12-12.

# The mutation check's vitest run, counted first and run in groups: design

The mutation check (`tools/check-mutants.mjs`, `.github/workflows/mutation.yml`; design
`docs/plans/2026-12-09-acceptance-tests-design.md`, section 6) refuses every large UI PR with the same line:

```
PROBLEM   stryker (vitest) dry run timed out: it ran past its timeout of 12 minutes (dryRunTimeoutMinutes), ...
```

Issues #1559 (the Trading Post, PR #1552) and #1599 (the Lens, PR #1591) each wait on the owner because of it, and
`claude/friendly-mendel-izyoeq` failed the same way. This design finds the cause and changes the check so that a PR's
vitest run fits its limits by how it is run, not by how small the PR is.

## 1. The cause

Two things meet.

**Stryker's vitest dry run is serial.** `@stryker-mutator/vitest-runner` 10.1.1 starts Vitest with `maxWorkers: 1`
whatever the config says (`dist/src/vitest-test-runner.js`, `#getVitestPoolConfig`). The dry run, which prices every
mutant and which the real run repeats, runs every test file of the run one after another. Measured on this repository's
4-core machine, the 93 vitest files that import `engine/ui/cards/types.ts`:

| run | wall |
| --- | --- |
| `vitest run` (4 workers) | 4.4 min (12.8 min of CPU) |
| `vitest run --maxWorkers=1` | 10.9 min |

Stryker's per-test coverage adds to the second, and GitHub's runner is no faster, so 12 minutes was always going to be
crossed near a hundred files. The cap of 12 (`DRY_RUN_TIMEOUT_MINUTES`, 2026-12-10) was set by dividing the job's 75
minutes; it was never set against what a serial run of a real test set costs.

**A hub file brings its importers, mutants or not.** `testsFor` gives a changed file every test that imports it
directly, before anything knows whether the change has a mutant. The three failing PRs:

| PR | changed files | vitest test files in the run | after leaving out files with 0 mutants |
| --- | --- | --- | --- |
| #1591, the Lens | 39 | 107 | 70 |
| #1552, the Trading Post | 46 | 269 of about 410 | 170 |
| `friendly-mendel` | 53 | 209 | 192 |

The biggest contributors had no mutants at all: `engine/ui/test-world.tsx` (206 importers, a three-line change),
`engine/ui/data/api.ts` (143), `engine/ui/cards/types.ts` (100, a type annotation). Stryker does not skip its dry run
when there are no mutants.

Leaving out the files with no mutants is right and cheap, and it is not enough: 170 files run serially is about twenty
minutes. The dry run has to stop being serial.

## 2. Count first, then choose the tests

**Decided: the check counts each changed file's mutants before it chooses any test, and a file with none brings no
tests.** Weighed: no pruning, relying on the groups alone (simpler, but CPU spent on tests that guard nothing in the PR,
and a type-only PR still pays a full dry run).

The count pass already exists: when an estimate is over the limit, the check runs Stryker once under the command runner,
with a command that tests nothing, `dryRunOnly` at debug level, for its per-file counts. It moves to the front and runs
on every check, over every changed range (10 to 23 seconds on the three PRs above).

- Stryker's instrumenter logs one `Instrumented <path> (<n> mutant(s))` line for every file it instruments, a file with
  0 included, and one `Instrumented <N> source file(s) with <M> mutant(s)` total. The count is trusted only when every
  changed file has its line and the lines sum to the total. Anything else is a PROBLEM; a missing line is never read as 0.
- A changed file with 0 mutants is logged as such, brings no tests to either run and is mutated by neither.
- When every changed file has 0 mutants, the check passes with no dry run, and stale answers are printed as they are
  with no changed lines.
- The over-limit refusal names the biggest files from these counts, and no longer runs a count pass of its own.

## 3. The vitest run in groups

**Decided: the vitest run is split into groups that run at once, and a mutant survives only if it survived in every
group.** Weighed:

- *Patch Stryker's vitest runner* to drop `maxWorkers: 1`. The smallest diff, but a fork of an upstream tool, per-test
  coverage across workers is not something Stryker supports, and every upgrade would need checking again.
- *Choose fewer tests* (a cap on importers, the nearest ones). One serial run kept, the gate weakened: a changed line
  held only by the tests that happened to be chosen.
- *Raise the cap and the job's limit.* A 270-file serial dry run is past 30 minutes and the real run repeats it; the job
  would pass two hours and the cause would stay.

**How the files are dealt.** **Decided: round-robin by path, as the build's `ui` shards** (`tools/vitest-sequencer.ts`):
the test files sorted by path, file k in group k mod n. Weighed: a per-file cost table refreshed nightly as
`e2e/cost.json` is (the best balance, at the price of a data file, a refresh step with its own self-test, and a rule for
files not yet priced), and re-dealing the real run by the times pass one measured (fresh data for free, but pass one's
estimate would then describe groups the real run does not run). Over 70 to 270 files the deal evens out unless one
file dominates, and each group's dry run has its own cap, so an unlucky group is named.

**How many, and how they share the machine.** **Decided: n = min(workers, test files), every time, and each group's
Stryker keeps its default worker count.** `workers` is `defaultConcurrency(os.availableParallelism())`, 4 on GitHub's
runner. Weighed: splitting only past a threshold (a few seconds saved on a small PR, for a second path and a number to
tune). The worker count was measured on `engine/ui/log/lines.ts:135-200` (165 mutants, 7 test files, two groups):

| run | wall | survivors | peak memory used |
| --- | --- | --- | --- |
| one run, as today | 264 s | 70 | |
| two groups, 1 worker each | 462 s | 70, the same keys | |
| two groups, 4 workers each | 254 s | 70, the same keys | 5.6 GB |

With one worker each, the group whose tests covered most mutants ran its mutants alone. With every group at full
workers, a group that finishes hands its cores to the others through the operating system. The risk is memory: four
groups of four workers is up to 16 test processes on a 16 GB runner, measured by the build (plan, Task 3).

**What each group runs.** Every group mutates all of the vitest run's ranges and runs its own test files. A mutant no
test of a group covers is NoCoverage there at once, with no test run; a mutant a group's tests reach through another
module is tested there too. So a mutant survives only if it survived in every group, which is the rule the check already
applies across its two runners ("a mutant of a file that two runs mutate survives only if it survived in each"): each
group is a run. The experiment above showed the intersection of the two groups' survivors equal to the single run's.

Each group has its own name (`vitest-1` ... `vitest-n`), sandbox, report and plan file. The groups' pass one runs at
once, and so do their real runs; the node run follows the vitest groups, as it does now. A problem names its group as
`stryker (vitest <i>/<n>)`.

## 4. The estimate and the limits

**Decided: runs that run at once are priced as one phase.** A phase's minutes are its slowest pass one, plus its slowest
dry run, plus the sum of its runs' mutant time spread over the workers. A run alone (the node run) is priced as today.

The limits stay: a dry run's cap of 12 minutes (now per group), the estimate's limit of 40, the job's 75. Pass one is
still at most two capped stages, the vitest groups at once and then the node run, so `2 × 12 + 40` still holds the
first pass twice and leaves 11 minutes of the 75 for checkout and install.

## 5. What does not change

- Test-only helpers that are not `.test` files (`engine/ui/test-world.tsx`, `engine/rules/test-system.ts`,
  `instances/divided-world/cards/test-kit.ts`, `*.fixtures.ts`) stay mutated like product code. A helper line no test
  notices is worth knowing about, and with counting and groups their importers are a cost the job can afford.
  (`engine/ui/data/fake.ts` is product code: the demo and the in-memory backend run on it.)
- `testsFor`, the answers, the survivors' ids, the node run and the workflow's triggers.
- The way out of a refusal: split the PR, or the owner merges it with the check red.

## 6. Open

- The other follow-ups of #1519 (F2 to F8, F10 and the task reviews' leftovers) are untouched. One of them, the real run's
  repeated dry run reusing the 12-minute cap, has more room now that each group's dry run is a share of the whole.
- `web/a11y.test.tsx` is eight projects in one file. Should a change ever bring it into the vitest run, all eight run in
  one group. Nothing imports a changed file through it today; the plan's review focus names it.
- #1559 and #1599 stay the owner's questions until their PRs run the new check.
