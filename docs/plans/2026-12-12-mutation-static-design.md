Record, written 2026-12-12.

# The mutation check's static mutants, its count, its workers and its limit: design

After the mutation groups (#1620, `docs/plans/2026-12-12-mutation-groups-design.md`) the mutation check prices every PR it
used to time out on, and refuses them at its 40-minute limit: #1606 (caption levels) at 3,064 mutants and 2,342.7
minutes, #1591 (the Lens) at 220, #1552 (the Trading Post) at 1,657. The owner merged those PRs with the check red, and
does not want that to be the normal path. This design takes up #1626 (static mutants), #1628 (the final review's
follow-ups, the miscount among them), #1629 (the worker count) and the limits. Its questions were settled with the owner
in this session.

## 1. What was measured

On this session's machine (4 cores, 16 GB, the size of GitHub's `ubuntu-latest`), with a throwaway copy of the check
outside the repository that set Stryker's `ignoreStatic` and logged each group's plan.

**Where the price came from.** A *static* mutant is one Stryker sees run only while a module loads: a value written at
module level, or code a module runs as it loads. Coverage cannot tie it to a test, so Stryker runs every test of the run
for it, and `planCostMs` prices it at the run's whole dry run (148 to 365 s a group). Each group has its own copy.

| PR | static mutants a group (pure) | estimate today | estimate, static mutants not run | wall time, static mutants not run |
| --- | --- | --- | --- | --- |
| #1606, head `7ffe246f1` | 402 of 624 (group 3: 15 pure, 389 also covered by a test) | 2,342.7 min | 34.2 min | not run |
| #1591, head `83a7f00e` | 35 to 41 of 137 | 220.1 min | 46.7 min | **38 min** to the end, 8 survivors, peak 10.0 GB |

So the static mutants were nearly the whole of #1606's price and four fifths of #1591's, and the estimate, with them
left out, ran about 20% over the wall time on #1591 (a killed mutant stops at its first failing test; the estimate prices
every covering test).

**What the static mutants are.** Counted by syntax over the changed lines: on #1606, 327 are strings written at module
level, outside any function, 306 of them in `instances/divided-world/ui/sounds.ts`'s slot table (captions, inks, keys,
`'important'` and `'incidental'`) and 12 in `engine/ui/data/api.ts`. On #1591, nearly all are the 35 cards' `summary`
sentences in their `ui.ts` (Whoops!'s "in your ink" became "with ink"). The rest are booleans (`loop: true`), object and
array literals, regexes and code a module runs as it loads (`slot()`'s body, called once for each row).

**A static mutant against its own file's tests.** `sounds.ts`'s changed lines run against the 6 vitest files `testsFor`
gives it: a dry run of 14.8 s (388 tests). With module-level strings left out, 59 static mutants remain: about 4 minutes
of the 4 workers. With them, 365: about 23 minutes. Of #1606's other files, `engine/ui/account/appearanceRows.tsx` (3
test files, a 22 s dry run) has 5 pure static mutants left, and `engine/ui/audio/captions.ts` (17 test files, 81 s) none.
`api.ts`'s 142 vitest files, run alone, passed the 12-minute dry-run cap.

**#1552** is 5,676 ordinary mutants (`fake.ts` 816, `PostOffer.tsx` 715, `TradingPost.tsx` 715, ...), all eight tasks of
its plan in one PR. Nothing in this design brings it under any limit worth having; it is the size a PR is split at.

## 2. Module-level strings are held to no test

**Decided (the owner): a string written at module level, outside any function or class body, is left out of the
mutation check; Stryker reports it Ignored with that reason, and the check counts it.** The owner asked whether holding
module-level values to a test had any real benefit. The answer was: for some, and Stryker cannot tell which by itself.
Stryker has no number mutator, so `const CAP = 2000` makes no mutant at all; what does are regexes, booleans, objects and
arrays, code run at load, and strings. The strings are table prose, captions, inks, keys and card summaries, where a test
that would kill the mutant restates the table. The rest is logic. Weighed:

- *Every static mutant held, in own-file runs (section 3).* No exemption; #1606 would carry about 23 minutes of
  `sounds.ts` alone, and a PR that edits a large table would be split or merged red.
- *No static mutant held* (`ignoreStatic` everywhere). The cheapest; regexes, booleans and load-time code at module level
  would go unheld too.
- *Ignore static mutants and give each table a test of its shape* (the coordinator's proposal). A shape test notices a
  row removed, not a value changed, so it holds less than it seems to, and the rule would still need rewording.

How: a Stryker ignorer plugin, `tools/stryker-module-strings.mjs` (Stryker 10's `ignorers` option and
`PluginKind.Ignore`, the way Stryker's own `angular` ignorer works). For a `StringLiteral` or `TemplateLiteral` node with
no function parent and no class body above it, it returns the reason
`a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan's tests pass")`.
Stryker then reports that mutant `Ignored`, places no mutant switch for it, and runs nothing for it. Every run the check
starts loads it, the count pass included. A string inside a function (a message built at call time, `slot()`'s error)
stays held.

The rule in CLAUDE.md gains one sentence naming the exemption, and its record gains this incident and the owner's words
(plan, Task 4). The PR that builds it therefore waits on the owner (CLAUDE.md, "Merging").

## 3. The other static mutants run against their own file's tests

**Decided: the vitest groups skip static mutants (Stryker's `ignoreStatic: true`), and each changed file that has one
gets static runs of its own: its own tests, `testsFor`'s, dealt into groups as the main run is, with `ignoreStatic`
off.** This holds a static mutant to the tests close to its file, the rule the check already keeps ("each changed line
gets a test close to it"), at the price of that file's tests and not the whole PR's. Weighed: run every static mutant in
one extra run over the union of their files' tests (one mutant in `sounds.ts` would then pay for `api.ts`'s 142 files);
predict static mutants by syntax before any run (it cannot see code a module runs at load inside a function, such as
`slot()`'s body, which only a run shows).

- **Which files.** Each group's first pass already writes its plan (`tools/stryker-plan-reporter.mjs`). The plan gains
  `files`: each mutant id the run placed, mapped to its file, read from the sandbox's instrumented files at the end of the
  dry run (each placed mutant appears there as `stryMutAct_9fa48("<id>")`; Stryker is pinned at 10.1.1, and
  `tools/test-mutants.mjs` holds the map through a real dry run). A *pure* static mutant is one in `static` and in no
  test's `perTest`. A file with a pure static mutant in any group gets static runs. A pure static id with no file in
  `files` is a PROBLEM, never a guess. A static mutant a test also covers (*hybrid*) runs in the groups against its
  covering tests, which is what Stryker does with `ignoreStatic` on.
- **Its runs.** The file's own vitest tests (`testsFor(file).vitest`, the tests that import it directly and the PR's own
  that reach it) dealt by `vitestGroups(tests, workers)`. Each run mutates that file's changed ranges alone, with
  `ignoreStatic` off. A hub such as `api.ts` is dealt into as many groups as the main run; a small file into as many as
  it has tests. Each is named `static <i>/<n> <file>`, with its own name, sandbox, report and plan file.
- **What it repeats.** A static run also runs its file's other mutants, against its own tests, and it prices them; the
  cost is small, since they are priced at their covering tests.
- **When.** After the groups' first pass, the second stage: the static runs' first passes and the node run's, together,
  at most `workers` Stryker runs at once and the rest queued (section 5). The stage has the dry-run cap as its own
  deadline: each run is given what is left of it as its dry-run timeout, and a run with less than a minute left is not
  started and is a PROBLEM that names it. So the first pass stays the count,
  two stages and the estimate. The real runs follow the same order: the groups, then the second stage.

**Which run decides a mutant.** A run *decides* a mutant when its report gives it a status other than `Ignored`. A
mutant survives when at least one run decides it and every run that decides it reports it `Survived` or `NoCoverage`.
For the runs the check has today this is the rule it keeps ("survives only if it survived in each"). A mutant that no run
decides is not a survivor if every report gives the module-string reason (section 2), and is a PROBLEM otherwise (a
static mutant no static run reached), never a pass.

## 4. The count says each mutant once

**Decided: the estimate line and the over-limit refusal count each mutant once** (#1628, F4). The groups each mutate
every vitest file, so summing their counts said `23766 mutants` for #1552's 5,676. The count is the sum of the count
pass's counts over the files any run mutates, each file once, and the line says that module-level strings are among
them: `estimate: 1190 mutants (module-level strings counted, not run), about ... minutes`. After the real runs the
summary line adds how many module-level strings were left out, from the reports' `Ignored` reasons.

## 5. One pool of workers

**Decided (the owner): the check runs at most a fixed number of test processes in all, shared by the runs that run at
once** (#1629). Today n groups each keep Stryker's default worker count: 16 test processes on 4 cores (measured at 10.3
and 10.0 GB of 16), 49 on 8, 225 on 16.

- The pool is `cores × min(cores, 4)` test processes (16 on 4 cores, as measured; 32 on 8; 64 on 16), lowered to what
  the machine's memory holds at 650 MiB each (10.3 GB over 16 processes, measured) in three quarters of its memory, and
  never under 1. On GitHub's runner: min(16, floor(0.75 × 16 GiB / 650 MiB) = 18) = 16, as today.
- At most `workers` (`defaultConcurrency(cores)`, 4 on GitHub) Stryker runs run at once. Each gets
  `concurrency: max(1, floor(pool / runs running at once))`: 4 groups on GitHub get 4 each, as today.
- Weighed: `2 × cores` in all (8 on GitHub, slower there by an amount never measured; the design of #1620 measured one
  worker a group at 1.8 times the wall of four); leaving it (a laptop with more cores than memory runs out of it).

The estimate still divides mutant time by `workers`: the cores are what the processes share.

## 6. The estimate

**Decided: a stage costs, for its first pass and its repeated dry runs each, the larger of its longest run and its runs'
total over `workers`, plus its mutant time over `workers`.**
`max(max spent, Σ spent / workers) + max(max dry run, Σ dry runs / workers) + Σ mutant time / workers`. For runs that all
run at once (n ≤ workers, the groups today) the first two terms are the longest run's, as now; for a queued stage (many
static runs) they are the queue's. A pure static mutant in a group is priced at 0 (it is `Ignored` there); in a static run
it is priced at that run's dry run, as Stryker's planner prices it. The node run's mutants are priced as today, the count
times its command (module-level strings included, which errs high).

## 7. The limits

**Decided (the owner): the estimate's limit is 90 minutes, and the job's 125.** Weighed: keeping 40 (#1591 refused by
about 7 minutes of estimate though it ran in 38); 240 (a red check four hours later, near GitHub's 6-hour cap). The
repository is public, so Actions minutes cost nothing; what the limit costs is waiting, and an edit to a PR's description
runs the whole check again.

- The budget: the count pass's cap (3) + two first-pass stages of the dry-run cap (12 each) + the limit (90) = 117,
  leaving 8 of `mutation.yml`'s 125 for checkout and install, as today's arithmetic does.
- The dry-run cap stays 12: every dry run is a group's or a static run's share of a dealt set.
- A Stryker run's own timeout, 60 minutes today (`RUN_TIMEOUT_MS`), becomes the limit in force: with a 90-minute
  estimate one group's real run may pass 60, and the job's timeout stays the hard bound.

What the PRs above would cost under this design, from section 1's measurements: #1606 about 34 minutes plus `sounds.ts`'s
static runs (about 4) and any other file's: under 90. #1591 about 47 estimated, 38 run: under 90. #1552 well over 1,000:
refused, and split. The build measures #1606 and #1591 again on the built check (plan, Task 4).

## 8. Also in this change

#1628's F1 to F3 are tests the check lacks, and are written with the task they touch: the node run's place after the
groups in both passes (F1), a group label's `n` with fewer groups than workers (F2), and the refusal never naming a file
with 0 mutants (F3).

## 9. What does not change

`testsFor` and its rule, the count pass and its cap, the groups' deal, the answers and the survivors' ids, the node run,
the workflow's triggers, and the way out of a refusal: split the PR, or the owner merges it with the check red.

## 10. Open

- An edit to a PR's description runs the whole check again, though only the answers changed. With a 90-minute limit that
  is a long wait for an answered survivor. Re-reading the last run's survivors instead is a design of its own.
- A file whose changed mutants are all module-level strings still brings its tests into the groups, and their dry run is
  spent on mutants that come back `Ignored`. Leaving such a file out needs a count of placed mutants before the groups
  start, which the count pass's log cannot give; it is left for when a PR shows the cost.
- The estimate ran about 20% over the wall time on #1591. One measurement is not a calibration; the build's measurements
  add two more.
- #1599 (the Lens) stays the owner's question about its PR until that PR runs the new check.
