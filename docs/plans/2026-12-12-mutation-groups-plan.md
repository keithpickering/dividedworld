Record, written 2026-12-12.

# The mutation check's vitest run, counted first and run in groups: plan

Carries out `docs/plans/2026-12-12-mutation-groups-design.md`. One PR from `main`. It refers to #1559 and #1599 and
closes neither: each is the owner's question about a PR, answered once that PR runs the new check. Its acceptance pack
is `docs/plans/2026-12-12-mutation-groups-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-12-mutation-groups-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only
`node tools/test-mutants.mjs` and the task's acceptance test. Run `npm run typecheck` and `npm run build` once after the
last task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** Tools and a workflow's comment only; nothing ships in the bundle. One release.

**The layers.** Tools only. Nothing here names an instance, and nothing in the engine or an instance changes.

**The masks, ways out, screens, copy.** None: no player sees or reaches anything this changes.

**What the stand-in sees.** The acceptance tests drive `checkMutants` with a stand-in for Stryker (its `stryker`
option, which exists for this). The contract every task keeps:

- Each Stryker run is `process.execPath <stryker> run <config.json>`, in `root`. The config is JSON and holds, as today,
  `testRunner` (`'vitest'` or `'command'`), `mutate`, `jsonReporter.fileName`, `logLevel`, and `dryRunOnly: true` on a
  pass-one run. A vitest run holds `testFiles` (each path through `globEscape`), and its environment holds
  `TZ=America/Los_Angeles` and, in pass one, `STRYKER_PLAN_FILE`.
- The count pass (Task 1) is the only run with `logLevel: 'debug'`. It has `testRunner: 'command'`, `dryRunOnly: true`
  and every changed range in `mutate`.
- A run's output is read from its stdout and stderr together, as today: the count lines, `Instrumented <N> source file(s)
  with <M> mutant(s)`, `Initial test run succeeded. Ran <T> tests in <s> seconds (net <x> ms, overhead <y> ms).`, and
  `Initial test run timed out`. A real run's result is the JSON report at `jsonReporter.fileName`.

## Task 1. Count every changed file's mutants first, and leave out the files with none

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`mutantCounts`, new; `checkMutants`: the count pass first, the runs built from the
files with mutants, the over-limit refusal reading the same counts; the header comment's paragraph on how the tests are
chosen), `tools/test-mutants.mjs`.

The count pass is the config the over-limit branch writes today (`strykerConfig({ runner: 'node', tests: [], ... })` with
`dryRunOnly: true` and `logLevel: 'debug'`), moved before pass one and given every changed range. `mutantCounts` reads
its log. A file whose count is 0 is left out of `runs` before `testsFor` is asked about it, so it adds no tests and no
`mutate` entry to either run. The over-limit branch keeps its PROBLEM text and takes `topFiles` from these counts, with no
second count pass. Each changed file's log line gains its count.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: `mutantCounts` on a log with ANSI colors, on a path
with spaces, a missing file, a sum that disagrees, no total; and on the real fixture repository, a change that is only a
type (an `interface` field added to the fixture module) runs no dry run and passes, while a change with mutants beside it
still runs and names its survivors.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
/**
 * Each of `files`' mutant counts, from the log of a debug-level Stryker run (stdout and stderr together; ANSI colors are
 * ignored). The log holds one `Instrumented <path> (<n> mutant(s))` line for each file Stryker instrumented, 0 included,
 * and one `Instrumented <N> source file(s) with <M> mutant(s)` total.
 */
export function mutantCounts(log: string, files: string[]): { counts: Record<string, number> } | { problem: string };

export async function checkMutants(o: {
  base: string, answersText?: string, root?: string, log?: (line: string) => void, limitMinutes?: number,
  stryker?: string, dryRunTimeoutMinutes?: number,
}): Promise<{ ok: boolean, survivors: { key: string, answer: string | null }[], stale: string[], problems: string[], estimate?: number | null }>;
```

`mutantCounts`:

| log | files | result |
| --- | --- | --- |
| total `with 7 mutant(s)`; lines `engine/a.ts (7 mutant(s))`, `engine/b.ts (0 mutant(s))` | `['engine/a.ts', 'engine/b.ts']` | `{ counts: { 'engine/a.ts': 7, 'engine/b.ts': 0 } }` |
| the same, each line wrapped in ANSI color codes | the same | the same |
| total `with 3 mutant(s)`; line `web/my dir/[id].tsx (3 mutant(s))` | `['web/my dir/[id].tsx']` | `{ counts: { 'web/my dir/[id].tsx': 3 } }` |
| total `with 7 mutant(s)`; line `engine/a.ts (7 mutant(s))` only | `['engine/a.ts', 'engine/b.ts']` | a `problem` that holds `engine/b.ts` |
| total `with 9 mutant(s)`; lines `engine/a.ts (7 mutant(s))`, `engine/b.ts (0 mutant(s))` | `['engine/a.ts', 'engine/b.ts']` | a `problem` that holds `7` and `9` |
| lines `engine/a.ts (7 mutant(s))`, no total line | `['engine/a.ts']` | a `problem` |
| total `with 4 mutant(s)`; `engine/a.ts (2 mutant(s))` twice | `['engine/a.ts']` | a `problem` that holds `engine/a.ts` |
| total `with 2 mutant(s)`; line `engine/a.tsx (2 mutant(s))` | `['engine/a.ts']` | a `problem` that holds `engine/a.ts` (a path matches only itself) |
| two total lines, each `with 2 mutant(s)`; line `engine/a.ts (2 mutant(s))` | `['engine/a.ts']` | a `problem` |

`counts` holds exactly the keys of `files`. The sum compared with the total is over every per-file line in the log,
including files not in `files`. A line is `Instrumented <path> (<n> mutant(s))` at the end of a log line, after any log
prefix (`11:00:00 (1) DEBUG Instrumenter `); the total is `Instrumented <N> source file(s) with <M> mutant(s)`.

`checkMutants`, with a stand-in Stryker on a scratch git repository whose diff against `base` changes the files named:

- The first Stryker run is the count pass, every time there are changed lines, and it has ended before any other
  Stryker run starts.
- A changed file the count pass gives 0 mutants appears in no later run's `mutate`, and a test file that imports only it
  appears in no later run's `testFiles` or command. The log has a line that holds the file's path and `0 mutants` (the
  rest of its wording is the build's). A test file that imports both that file and a changed file with mutants stays in
  the run.
- When every changed file has 0 mutants, the count pass is the only Stryker run, `ok` is true, `problems` is empty, and
  an answer in `answersText` is returned in `stale`.
- When the count pass's log fails `mutantCounts` (a changed file with no line), `ok` is false, `problems` has one line,
  which holds that file's path, and the count pass is the only Stryker run.
- With no changed lines, no Stryker runs at all (as today).

Acceptance: tools/check-mutants-count.acceptance.test.ts

## Task 2. The vitest run in groups that run at once

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`vitestGroups`, new; `estimateMinutes`, a `phase` on a run; `checkMutants`: a
`workers` option, one vitest run for each group, the groups' pass one and real runs started together, a problem naming its
group; the header comment's paragraphs on the runs and the estimate; the comment on `DRY_RUN_TIMEOUT_MINUTES`),
`tools/test-mutants.mjs`.

`runs` holds `vitest-1` ... `vitest-<n>` in place of `vitest`, each with all of the vitest run's files and its group's
tests, and `node` as today. Each group's config is `strykerConfig({ runner: 'vitest', name: 'vitest-<i>', ... })` with no
`concurrency`, so Stryker keeps its default. In pass one the groups run with `Promise.all`, each with its own
`STRYKER_PLAN_FILE`, then the node run; the real runs the same. Each vitest group's planned entry carries
`phase: 'vitest'`. `runsOf` is unchanged: a vitest group is a run whose files include every vitest file. A problem from a
group's run says `stryker (vitest <i>/<n>)` where it says `stryker (vitest)` today. The estimate's line and the
over-limit refusal read `estimateMinutes` with the phases and `workers`. `leave` and the timeouts reach every group's
process group, as they reach one run's now.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: on the real vitest fixture with two test files (the
strong and the weak one) and `workers: 2`, two groups run and the survivors equal those of the same fixture with
`workers: 1`; a group's dry run past its cap names its group; and the poison that the survivor rule is per group: a
mutant one group killed is not a survivor.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
/**
 * The vitest run's groups: the test files, duplicates dropped, sorted by path (JavaScript's default string order), file k
 * of the sorted list in group k mod n, where n = min(max(1, floor(workers)), the number of files). Each group keeps the
 * sorted order. No files: [].
 */
export function vitestGroups(tests: string[], workers: number): string[][];

/**
 * Minutes the check is expected to take in all. Runs with the same `phase` run at once: the phase costs its largest
 * `spentMs`, plus its largest `dryRunMs`, plus the sum of its `mutantMs` over `max(1, concurrency)`. A run with no
 * `phase` is a phase of its own (its spentMs + dryRunMs + mutantMs / max(1, concurrency)). The phases are summed.
 */
export function estimateMinutes(runs: { mutantMs: number, dryRunMs: number, spentMs: number, phase?: string }[], concurrency: number): number;

export async function checkMutants(o: { /* Task 1's options */ workers?: number }): Promise</* as Task 1 */>;
// workers: the groups' count bound and the estimate's concurrency; default defaultConcurrency(os.availableParallelism()).
```

`vitestGroups`:

| call | result |
| --- | --- |
| `vitestGroups(['c', 'a', 'b', 'e', 'd'], 2)` | `[['a', 'c', 'e'], ['b', 'd']]` |
| `vitestGroups(['a', 'b'], 4)` | `[['a'], ['b']]` |
| `vitestGroups([], 4)` | `[]` |
| `vitestGroups(['b', 'a', 'a'], 1)` | `[['a', 'b']]` |
| `vitestGroups(['a', 'b', 'c'], 0)` | `[['a', 'b', 'c']]` |
| `vitestGroups(['web/a.test.tsx', 'web/Z.test.tsx', 'engine/x.test.tsx'], 3)` | `[['engine/x.test.tsx'], ['web/Z.test.tsx'], ['web/a.test.tsx']]` |
| `vitestGroups(['a', 'b', 'c'], 2.7)` | `[['a', 'c'], ['b']]` |
| `vitestGroups(['a', 'b', 'c'], -3)` | `[['a', 'b', 'c']]` |

`estimateMinutes` (M is 60,000 ms):

| runs | concurrency | minutes |
| --- | --- | --- |
| `[{ mutantMs: 4M, dryRunMs: M, spentMs: M }]` | 4 | 3 |
| `[{ mutantMs: 4M, dryRunMs: 2M, spentMs: 3M, phase: 'vitest' }, { mutantMs: 8M, dryRunMs: 5M, spentMs: 6M, phase: 'vitest' }]` | 4 | 14 |
| the two above and `{ mutantMs: 4M, dryRunMs: M, spentMs: M }` | 4 | 17 |
| the two above with no `phase` | 4 | 19 |
| `[{ mutantMs: 4M, dryRunMs: M, spentMs: M }]` | 0 | 6 |

`checkMutants`, with a stand-in Stryker on a scratch git repository:

- With `workers: 2` and a changed file with mutants that five vitest test files import, pass one starts two vitest
  `dryRunOnly` runs, whose `testFiles` are `vitestGroups` of the five (escaped) and whose `mutate` lists are equal, and
  those two runs are running at the same time (each stand-in run records its start and end; the intervals overlap).
  The real run then starts two vitest runs with the same `testFiles` and `mutate`, and those two run at the same time
  too.
- Group i, in `stryker (vitest <i>/<n>)` and wherever a group is named, is the i-th list `vitestGroups` returns,
  counting from 1.
- The returned `estimate` is `estimateMinutes` over the planned runs, the vitest groups with `phase: 'vitest'`, each
  run's `spentMs` the wall time of its own pass-one run, and `concurrency` the `workers` option.
- With `workers: 4` and two such test files, there are two groups, not four.
- A mutant (`path:line:column mutator`) that one group's report gives `Survived` and another's `Killed` is not in
  `survivors`; one that every group's report gives `Survived` or `NoCoverage` is, and `ok` is false while it has no answer.
- When one group's pass-one output holds `Initial test run timed out`, `ok` is false, a problem holds `vitest 2/2` (the
  group that timed out) and `timed out`, and no real run starts.
- The node run is not one of the groups: a changed file with node tests only is mutated in one `testRunner: 'command'`
  run, as today.

Acceptance: tools/check-mutants-groups.acceptance.test.ts

## Task 3. The workflow's comment, and the check measured on the PRs that timed out

Model: sonnet

**Files:** `.github/workflows/mutation.yml` (the comment above `timeout-minutes`: the vitest groups at once, then the
node run, each stage's dry run capped at 12), and the PR description.

The measurement is this task's work: on this session's machine (4 cores and 16 GB, as GitHub's `ubuntu-latest`), run
`node tools/check-mutants.mjs --base <merge base>` from a checkout of PR #1552's head (`claude/zealous-ritchie-5em1xi`) and
of PR #1591's (`claude/sleepy-archimedes-n3k1ov`), each against its merge base with `main`, while sampling the machine's
used memory every 5 seconds. Record in the PR, for each: the counts line, the groups and their test files, the estimate
line, the whole wall time, and the peak memory used. A run the estimate refuses is a result, recorded as one. A peak over
12 GB is a finding for the owner, put in the PR as a question and not built around.

Acceptance: by eye: the PR's description records both measurements, and the owner reads the peak memory and the wall
times against the job's 75 minutes.

## Review focus

- Memory: n groups at full workers is up to n × workers test processes, plus a Stryker parent each; Task 3's peak is the
  only measurement of it on a large set.
- A file whose count is 0 because Stryker cannot mutate it (a parse failure, a glob range left out) is pruned silently;
  check that a count of 0 comes from an instrumented file and never from a file Stryker skipped.
- The estimate's phase assumes the groups' mutant phases share the cores evenly; compare Task 3's estimate with its wall
  time.
- `web/a11y.test.tsx` is eight projects in one file and would land in one group whole; nothing brings it into a run
  today.
- Cleanup: a signal or a timeout during the groups must reach every group's process group, and every group's sandbox is
  under the one scratch directory removed in the `finally`.
