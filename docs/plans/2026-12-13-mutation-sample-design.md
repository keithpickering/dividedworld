Record, written 2026-12-13.

# The mutation check holds a sample: design

The mutation check (`tools/check-mutants.mjs`, `.github/workflows/mutation.yml`) holds every mutant of every line a PR
changes to a test that kills it. This design changes it to hold a fixed sample of them: one mutant on each changed line,
at most 50 for a PR. It supersedes `docs/plans/2026-12-12-mutation-static-design.md`, which was merged (#1638) and never
built, and it answers #1599, #1626, #1628 and #1629. Its questions were settled with the owner in this session.

## 1. What was seen

From 2026-12-11 16:55 to 2026-12-12 22:38 UTC the Mutation workflow ran a check on 17 PRs and failed 57 times. The
causes, read from each failed run's log:

| cause | when |
| --- | --- |
| the vitest dry run past its 12-minute cap | nearly every failure before #1620 merged (2026-12-12 09:15 UTC), on #1575, #1606, #1552 and #1591 |
| over the estimate's limit of 40 minutes | #1552 at 53.5 minutes before #1620; #1591 at 220.1 after it |
| a test that failed only inside Stryker's run | 7 runs of #1645, a timing race in `web/src/App.test.tsx`'s crossing tests, root-caused and fixed in #1645 itself |
| a survivor with no answer, or a malformed `## Equivalent mutants` | the rest |

#1620 (the mutation groups) ended the dry-run timeouts. What it exposed is the price: #1606 was estimated at 2,342.7
minutes, #1552 at 1,657, #1591 at 220. The owner merged #1575, #1606 and #1552 with the check red, and #1591 waits. #1638
designed the next step: module-level strings held to no test, other static mutants in runs of their own, one pool of
test processes, and the limit raised from 40 to 90 minutes with the job at 125.

The owner, on reading those figures: "The discrepancies I am seeing can be up to thousands of minutes against budgets of
a couple hours or so. Even a couple hours seems like a very long time for something that runs on every PR. A job of
2000+ hours is rejected because the idea is sort of fundamentally absurd. I'm wondering where the logic that we need to
do that comes from."

## 2. Where the rule came from

`docs/plans/2026-12-09-acceptance-tests-design.md` answered one incident, the Fan Site banner build (#1484), whose builder
rewrote the plan's tests to fit the code. Its first two changes answer that incident: acceptance tests written before the
code and frozen, and CI proving them red on the base. The third, mutation testing of the lines a PR changes, had no
incident of its own. It stood in for what the final reviewer did by hand: break a few lines in a scratch copy and watch a
test go red. That was a spot check. The design made it a proof of every line ("every survivor is answered; there is no
score"), and weighed a score floor and a report with no gate, but not a sample. Every change to the check since has
been about affording that one decision.

The price is honest, not a fault of the estimate: a mutant costs the run of the tests that cover it, a UI mutant's tests
are jsdom files of seconds each, and #1552 had 5,676 mutants.

## 3. A sample, still a gate

**Decided (the owner): the check holds a sample of the changed lines' mutants, and each sampled survivor is still killed
or answered.** Weighed:

- *A gate on logic only*: every line of code that node tests cover, and none that jsdom tests cover. The UI would go
  unheld, and which side of the line a file falls on is a choice a PR could game.
- *Advisory only*: survivors reported to the final reviewer, nothing blocks. The check would stop being a check.
- *Keep every line* (#1638). The cost stays a function of a PR's size, and a large PR is split or merged red.

A sample bounds the cost by construction and keeps the spot check, automated: each changed line is a place a reviewer
might have broken. Google's published practice (Petrović and Ivanković, "State of Mutation Testing at Google", ICSE
2018) is likewise at most one mutant to a line.

## 4. The sample

**Decided (the owner): one mutant on each changed line, at most 50 for a PR** (`SAMPLE_LIMIT`). Weighed: a share of each
PR's mutants with no cap (#1552 would sample about 570, and the cost is unbounded again), and every mutant of files a plan
marks as logic (a new plan field, and the logic-only gate through a side door).

- **The candidates** are every mutant Stryker's instrumenter (`@stryker-mutator/instrumenter`, 10.1.1, run in the check's
  own process) places on the changed ranges, as `changedLines` and `dropGlobRanges` give them today, with no test run. A
  changed line's mutants are those whose start is on it; a mutant that spans lines (a block) belongs to its first.
  Measured: the 141 mutants of `engine/ui/log/Settlement.tsx:60-150` are listed in 0.8 s.
- **Module-level strings are not candidates.** A string or template literal with no function above it and no class body
  above it is held to no test: the owner's decision in #1638, section 2, kept. Its mutants are table prose, captions,
  inks, keys and card summaries, where a test that killed one would restate the table. A string inside a function or a
  class body stays a candidate. Measured: 315 of `instances/divided-world/ui/sounds.ts`'s 392 mutants are module-level
  strings.
- **The pick is stable across pushes.** Each candidate's rank is the SHA-256 of its file, the trimmed text of its start
  line, its mutator, its replacement, and its occurrence (its index among the file's candidates with the same text,
  mutator and replacement). On each line the candidate with the lowest rank is picked; when more than 50 lines have one,
  the 50 lines whose picks rank lowest are kept. The rank reads no commit and no line number, so a push that does not
  touch a line keeps its pick, and the answer given for it stays an answer. A line moved by an edit above it keeps its
  pick too, though its id (`path:line:column mutator`) changes, and its answer is restated.
- **Answers are as today**: `path:line:column mutator: reason`, one line each, under exactly `## Equivalent mutants`.

## 5. Running only the sample

**Decided: each Stryker run mutates the sampled mutants' exact spans, and a sample ignorer leaves every other node in
them unmutated.** Stryker 10 takes a `mutate` entry with columns (`path:line:column-line:column`), and mutates every node
the span holds: the picked node, the nodes inside it, and the picked node's other mutators. An ignorer plugin
(`tools/stryker-sample.mjs`, `PluginKind.Ignore`, the way Stryker's own `angular` ignorer works) is given the run's picks
and ignores any node that is neither a picked node nor an ancestor of one. What runs, then, is each picked node's own
mutants: the picked one and its siblings on that node (`>=` gives `>`, `<`, `true` and `false`). The check counts only
the picked mutant; its siblings' results are read and dropped. The ignorer knows a node's file from Babel's
`path.hub.file.opts.filename`, measured on 10.1.1.

Weighed: mutating whole changed lines and dropping what was not picked (every mutant of a sampled line runs, and a
block's span is a function); placing one mutant at a time (Stryker has no such option).

**What stays:** `changedLines`, `dropGlobRanges`, `testsFor` and its rule (the tests that import the file directly, and
the PR's own tests that reach it), the vitest groups and their deal, the rule that a mutant survives only if every run
that tests it reports it `Survived` or `NoCoverage`, the node run after the groups, the survivors' ids and the answers.
Only a file with a picked mutant brings tests, so a hub file brings its importers only when one of its lines is picked.

**What goes:** the count pass, the first pass and its dry runs (`dryRunOnly`), `parseDryRun`, `mutantCounts`,
`planCostMs`, `MUTANT_OVERHEAD_MS`, `estimateMinutes`, `topFiles`, `ESTIMATE_LIMIT_MINUTES`, `DRY_RUN_TIMEOUT_MINUTES`,
`COUNT_TIMEOUT_MINUTES` and `tools/stryker-plan-reporter.mjs`. They priced a run before spending on it, and a run of at most
50 mutants has nothing to price. #1638's static runs go with them: a static mutant in the sample runs every test of its
group, as Stryker runs one, and the sample bounds how many there are.

**One pool of test processes** (the owner's decision in #1638, section 5, kept, #1629). The check runs at most
`cores × min(cores, 4)` test processes, lowered to what three quarters of the machine's memory holds at 650 MiB each, and
never under 1: 16 on GitHub's 4-core, 16 GB runner, as today. The vitest groups, which run at once, share it: each gets
`concurrency: max(1, floor(pool / groups))`. The node run, alone, keeps Stryker's default.

## 6. The time bound

**Decided (the owner): one cap on the whole check, 30 minutes (`CHECK_LIMIT_MINUTES`), and no estimate.** Each Stryker run
is given what is left of the cap, as its process's timeout and as Stryker's `dryRunTimeoutMinutes`. A run that the cap
ends is a PROBLEM that names it and the cap. The job's `timeout-minutes` is 40: the cap and room for checkout and
`npm ci`. `--limit-minutes N` sets the cap for a local run. Weighed: keeping the first pass and an estimate under a
30-minute limit (a whole dry run more on every PR, to refuse a run that a sample of 50 rarely makes); a time box that
counts whatever finished and never fails (not deterministic: a rerun can reach a mutant the first did not, and find a
survivor).

The cap is the build's to confirm: it measures the new check on the heads of #1591, #1606 and #1552, whose estimates were
220.1, 2,342.7 and 1,657 minutes, and puts the wall times in its PR. A cap that the measured runs come near is a question
for the owner, not a number the build moves.

## 7. An answer without a rerun

**Decided (the owner): an edit to a PR's description re-reads the last run's survivors instead of running the check
again.** Today every answer costs a whole run; #1645 ran the check 37 times. #1638 left this open.

- A full run (opened, synchronize, reopened, ready for review) that ends with no PROBLEM writes its result:
  `{ version: 1, head, sample, survivors }`, the PR's head commit, the sampled ids and the surviving ids. The workflow
  uploads it as the artifact `mutation-survivors-<head sha>`, kept 14 days.
- An edit that changes the body (`changes.body`) looks for that artifact for the PR's head. Found, it checks the body's
  answers against the saved survivors and passes or fails in seconds, with no install and no Stryker. Not found (the run
  was cancelled, failed with a PROBLEM, or has not finished), it runs the check in full.
- The answers are read by `tools/mutation-answers.mjs`, which imports nothing outside Node, so the edit's path needs no
  `npm ci`. `check-mutants.mjs` uses the same `answers` from it.
- A full run and an answers run have separate concurrency groups, so an edit never cancels a full run in progress. A
  title-only edit runs nothing, as today.

Weighed: keeping the full rerun (minutes and an `npm ci` for every answer).

## 8. The rule

CLAUDE.md, "Built means the plan's tests pass", says the check "holds every line a PR changes". It is reworded to hold a
sample: "holds a sample of the lines a PR changes, one mutant on each and at most 50 for a PR (module-level strings
excepted), to a test that notices it changing". Its record, `docs/working-rules/built-means-the-plan-s-tests-pass.md`,
gains this incident and the owner's words. The build-session skill's mutation lines lose the over-limit refusal and gain
the answers run. The PR that builds this changes CLAUDE.md and adds acceptance amendments, so it waits on the owner
(CLAUDE.md, "Merging").

## 9. What is superseded

- `docs/plans/2026-12-12-mutation-static-design.md` and its plan stay as written, as records. Its acceptance pack is
  never laid: this design's PR adds an empty amendment for each of its four tests, so a build on it would lay nothing,
  and its stubs are left unlaid.
- `docs/plans/2026-12-12-mutation-groups-acceptance/`'s two laid tests (`tools/check-mutants-count.acceptance.test.ts`,
  `tools/check-mutants-groups.acceptance.test.ts`) test the count pass and the estimate, which go. The build replaces
  each with an empty amendment in that pack. What of them still holds (a file with no candidate brings no tests; the
  groups' deal and run at once; the survivor rule across groups; the node run after them) is in this design's pack.
- #1599, #1626, #1628 and #1629 close when the build merges, each with a link to it (#1628's F4, the overstated count,
  goes with the count line).

## 10. Open

- **Retiring tests.** The owner asked whether tests are superseded or deleted once what they guard no longer exists. Of
  805 test files ever added, one was deleted, with its feature; the suite went from 410 test files to 794 in four weeks,
  about 230,000 lines, and a laid acceptance test leaves only by an empty amendment the owner merges. No practice exists
  for retiring a test. Each test that imports a file adds to the price of every mutant of it, so this bears on the
  check, but it is a design of its own; filed as #1673.
- **A line's id moves with an edit above it.** The pick is stable; its `path:line:column` is not, so an answer is restated
  after an edit above its line. An id that does not move is a change to the answers' form, left until it costs.
- **SQL** is still not mutated (`docs/plans/2026-12-09-acceptance-tests-design.md`, section 8).
