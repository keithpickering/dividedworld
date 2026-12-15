Record, written 2026-12-15.

# The mutation check's price per pick: design

The mutation check holds a sample: one mutant on each changed line, at most 50 for a PR
(`docs/plans/2026-12-13-mutation-sample-design.md`, built in #1675). The sample bounds how many mutants run, but not
what each one costs. #1677 measured the built check on three large PRs, and #1606 reached the 30-minute cap. The owner
answered #1677 with its option 3: merge #1675 as it stood, and lower the cost per pick in a follow-up design. This is
that design. Its questions were settled with the owner in this session.

## 1. What was measured

The built check (main at 380a6ce) was run on #1606's head (7ffe246) against its base (1ccf1d49). The container had 4
cores and 15.7 GB, comparable to GitHub's `ubuntu-latest`. The limit was raised to 120 minutes so that the run could
finish, and Stryker's own log and JSON report were kept for each run.

#1606 changed 12 files. 50 lines were picked in 8 of them, and the picked files bring 188 vitest test files (4 groups
of 47) and 15 node test files. One pick in `engine/ui/data/api.ts` brings 142 vitest files, and one in
`engine/ui/data/fake.ts` brings 82.

| | as built | with `ignoreStatic` |
| --- | --- | --- |
| wall time | **41.9 min** (vitest 2/4 alone 40.7) | **18.1 min** |
| peak memory in use | 11.4 GB | 8.0 GB |
| each group's first pass (Stryker's dry run) | 7.2, 10.9, 5.1, 9.9 min | 7.5, 10.7, 5.4, 9.5 min |
| each group, whole run | 23.5 to 40.7 min | 7.7 to 16.8 min |
| node run | 1.1 min | 1.1 min |

Two costs remain after the sample, and they account for nearly all of the wall time:

- **Static mutants.** 20 or 21 of each group's 73 placed mutants were static: they sit in code that runs once, when
  its file loads (the `slot(...)` table of `instances/divided-world/ui/sounds.ts`, a default object in
  `engine/ui/data/api.ts`, an array in `engine/ui/account/appearanceRows.tsx`). Stryker cannot tell which test covers
  such a mutant, so it runs every test of the group for each one, in a fresh test environment. Stryker's own estimate
  in each group was that they took 92 to 99% of the mutant time. A static mutant that hangs a test runs until its
  timeout, which is set from the time of the whole group's tests. 15 of the 20 survived all of the group's tests: they
  are table entries, the kind of mutant the owner already chose to hold to no test as module-level strings
  (`docs/plans/2026-12-12-mutation-static-design.md`, section 2, kept by the sample).
- **The first pass.** Before any mutant runs, each group runs all of its test files once, one at a time in one
  process, to learn which test covers which mutant (`coverageAnalysis: 'perTest'`). That took 5 to 11 minutes a group,
  and it is about 60% of the wall time once the static mutants are gone. Its size is the union of every picked file's
  importers, which the sample does not bound: a single pick in a hub file brings most of the suite. The suite grew from
  410 test files to 794 in four weeks (#1673), and a hub file's importers grow with it.

## 2. Static picks are held to no test

**Decided (the owner): a pick that runs only when its file loads is held to no test.** The vitest runs set Stryker's
`ignoreStatic`. Stryker then marks a mutant `Ignored` when it is static and no test covers it during a test. When a
mutant is static and a test also covers it (a function called both at load and from a test, which Stryker calls hybrid),
Stryker runs only the tests that cover it.

- A pick that every run mutating its file reports `Ignored` with `static: true` is listed by the check as static, held
  to no test (`STATIC_REASON`). It is neither a survivor nor a problem, and it needs no answer. An answer that names it
  is stale.
- A pick that one run reports static and `Ignored` and another run tests (a hybrid pick covered by a test in only one
  group, or a pick the node run tests) is judged by the runs that tested it. It survives only when every one of them
  reports it `Survived` or `NoCoverage`.
- An `Ignored` pick without `static: true` is a problem, as today: the enumeration and the run disagree.
- The node run is unchanged. Stryker's command runner has no coverage analysis and so cannot tell static code apart, and
  each of its picks runs the run's node tests.

Weighed:

- *Hold static picks in a run of their own*, with a shorter timeout and a share of the cap. More code stays held, but a
  PR of table edits still fills its share and goes red.
- *Sample fewer static picks.* Stryker knows a mutant is static only after the first pass, so this would take a second
  run or a guess from the source. The `sounds.ts` picks lie inside a function (`slot`) that the module calls at load,
  so "no function above it" does not find them.

The cost is that the line of a static pick goes unchecked, even when another candidate on it would not have been
static. The pick is made before the run knows this, so the sample does not move to another candidate (section 6).

## 3. A test budget for the whole check

**Decided (the owner): the check runs at most 120 vitest test files (`VITEST_TEST_BUDGET`) and 40 node test files
(`NODE_TEST_BUDGET`).** Each budget is filled the same way, for its own runner:

1. **The PR's own tests always run.** A test file the PR adds or changes that reaches a picked file (`changedTests`,
   as `testsFor` already finds them) is chosen first, and counts toward the budget even past it.
2. **Every picked file gets its first-ranked test**, even past the budget, so no file with an importer runs untested.
   At most 50 files can be picked, so the overshoot is bounded.
3. **Then round-robin.** The picked files are taken in path order. In its turn, each file walks its ranked importers
   past those already chosen and adds the first one not yet chosen. Rounds continue until the budget is reached or
   every file's list is exhausted. A test already chosen for another file counts for every file it imports, at no cost
   to the budget.

**A file's importers are ranked (`rankTests`)** by:

1. **Namesake.** A test file whose name up to its first `.` equals the source file's name up to its first `.` comes
   first: `api.test.ts` and `api.acceptance.test.ts` for `api.ts`.
2. **Nearness.** Then the test files sharing more leading folders with the source file come first.
3. **Path order.** Ties go by path in JavaScript's default string order.

The ranking reads only paths, so a push that touches no test keeps the same choice. The tests a file is run against are
its importers that were chosen, and the runs' test files are the union of the chosen files. The log line for each
picked file says how many importers it has and how many were chosen, for each runner.

Weighed:

- *A budget for each picked file* (say 24 importers). Simpler, but a PR with many picked hub files still multiplies it.
- *No budget for now.* #1606 fits at 18 minutes once static picks are held to no test, but the first pass grows with
  the suite, and the 30-minute cap would end it again. That would put the question off, not answer it ("Weigh a design
  at the scale of a busy instance").

**The cost of the budget.** A pick that only a far-off importer would kill now survives, and the builder adds a test
nearer to the code or answers it. The ranking puts first the tests written for the file. The rule's "tests that import
it directly" becomes "the nearest of them, within a budget". The number is chosen so that each of the 4 groups' first
pass holds about 30 files, about 5 minutes on #1606's measurements. The build measures it (section 5).

**The node budget.** The node run has no coverage analysis, so each pick runs every node test of its run, one file after
another. Its cost is the number of picks times the number of node files, and it grows faster than the vitest pass. On
#1606 it took 1.1 minutes with 15 files. 40 leaves it room and bounds it.

## 4. What stays

The sample (`enumerateMutants`, `sampleMutants`, the 50-pick limit, module-level strings) stays, and so do the groups,
the pool of test processes and the 30-minute cap. The survivor rule across runs, the answers, and the saved result for
an edit to the description stay too. The saved file's shape (`version: 1`) is unchanged: a static pick is not a
survivor, so it is not saved as one, and `recheck` reads it as today. The workflow is unchanged.

## 5. The rule, and the measurement

CLAUDE.md, "Built means the plan's tests pass", is reworded in its last paragraph to say both decisions:

> `tools/check-mutants.mjs` (`npm run mutate`) holds a sample of the lines a PR changes, one mutant on each and at most
> 50 for a PR, to a test that notices it changing. Module-level strings, and code that runs only as its file loads, are
> held to no test. A sampled survivor is killed by a new test or answered in the PR description under exactly
> `## Equivalent mutants`, one line `path:line:column mutator: reason`. It runs each sampled file against the nearest
> of the tests that import it directly, within a budget for the whole check, plus every test the PR adds or changes,
> and is not transitive.

Its record (`docs/working-rules/built-means-the-plan-s-tests-pass.md`) gains this design's measurement and the owner's
answer to #1677. The build-session skill's mutation lines say that a static pick needs no answer, and that a survivor
whose file had importers left out by the budget is killed by a nearer test or answered.

The PR changes CLAUDE.md, so it waits on the owner (CLAUDE.md, "Merging").

The build measures the check again on #1591, #1606 and #1552, as #1675 did, on a 4-core 16 GB machine, and records the
wall times and peak memory in the PR. A wall time over 15 minutes, or a peak over 10 GB, is a question for the owner,
not a number the build moves.

## 6. Open

- **A static pick moving to another candidate.** Picking again after the first pass would check more lines, but it
  costs a second run. This is left until a PR shows lines whose only picks were static, and whose code mattered.
- **Retiring tests** (#1673) lowers every importer's price, and it stays a design of its own.
- **Choosing tests by what they cover**, rather than by path, would need a coverage map kept between runs. The budget
  is the bound until a measurement shows the path ranking choosing badly.
