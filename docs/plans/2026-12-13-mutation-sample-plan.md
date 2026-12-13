Record, written 2026-12-13.

# The mutation check holds a sample: plan

Carries out `docs/plans/2026-12-13-mutation-sample-design.md`. One PR from `main`, which closes #1599, #1626, #1628 and
#1629. It changes CLAUDE.md and adds acceptance amendments, so it waits on the owner. Its acceptance pack is
`docs/plans/2026-12-13-mutation-sample-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-mutation-sample-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only
`node tools/test-mutants.mjs` and the task's acceptance tests. Run `npm run typecheck` and `npm run build` once after the
last task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** Tools, a workflow and documents; nothing ships in the bundle. One release.

**The layers.** Tools only. Nothing here names an instance, and nothing in the engine or an instance changes.

**The masks, ways out, screens, copy.** None: no player sees or reaches anything this changes.

**The forms of a location.** Three are in play, and each function below says which it takes:

- *Report form*, a candidate's and a survivor's: line and column both 1-based, as in Stryker's JSON report and in an id
  `path:line:column mutator`. The instrumenter's own mutants are 0-based in both; a candidate is the instrumenter's
  location plus one in each.
- *Mutate form*, a Stryker `mutate` entry: `path:line:column-line:column`, lines 1-based and columns 0-based.
- *Babel form*, what the sample ignorer compares with a node's `loc`: lines 1-based, columns 0-based.

**What the stand-in sees.** The acceptance tests of Tasks 2 and 3 drive `checkMutants` with a stand-in for Stryker (its
`stryker` option). The contract:

- Each Stryker run is `process.execPath <stryker> run <config.json>`, in `root`. The config is JSON and holds
  `testRunner` (`'vitest'` or `'command'`), `mutate`, `jsonReporter.fileName`, `ignorers`, `plugins`,
  `dryRunTimeoutMinutes`, and for a vitest run `testFiles` (each path through `globEscape`) and `concurrency`. No run has
  `dryRunOnly`, and none has `logLevel: 'debug'`.
- Its environment holds `STRYKER_SAMPLE_FILE`, the path of a JSON file of the run's picks, and for a vitest run
  `TZ=America/Los_Angeles`.
- Its result is the JSON report at `jsonReporter.fileName`: `files[path].mutants[]`, each with `mutatorName`,
  `replacement`, `status` and `location.start` (report form).
- The candidates are listed by the real instrumenter in the check's own process; the stand-in replaces only the runs.

## Task 1. The sample

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`SAMPLE_LIMIT`, `MODULE_STRING_REASON`, `sampleRank`, `enumerateMutants`,
`sampleMutants`, new), `package.json` (`@stryker-mutator/instrumenter` at `^10.1.1` in `devDependencies`, the version
core pins today; `package-lock.json` with it), `tools/test-mutants.mjs`.

`enumerateMutants` builds `new Instrumenter(logger)` (from `@stryker-mutator/instrumenter`, with a logger that writes
nothing) and calls `instrument(files, { plugins: null, excludedMutations: [], ignorers: [moduleStrings], noHeader: true })`,
the options Stryker core passes (`{ ignorers, ...options.mutator }`, whose defaults are these), with each changed file's
ranges as its `mutate` (`{ start: { line: s - 1, column: 0 }, end: { line: e - 1, column: Number.MAX_SAFE_INTEGER } }`,
as core's project reader turns `path:s-e` into one). `moduleStrings` is an ignorer object whose `shouldIgnore(path)`
returns `MODULE_STRING_REASON` for a `StringLiteral` or `TemplateLiteral` node with no function parent
(`path.getFunctionParent()`) and no `ClassBody` above it. A mutant whose `status` is `Ignored` is not a candidate. The same
predicate is exported for Task 2's sample ignorer to share (`isModuleString(path)`), so the two cannot drift.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: the candidates of the fixture module
`tools/fixtures/mutants/age.ts` equal what a real Stryker run of it reports (the same ids, mutators and replacements), so
the enumeration and the run agree; a parse error names its file; the rank of a candidate does not change when a line is
inserted above it.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
export const SAMPLE_LIMIT = 50;
export const MODULE_STRING_REASON =
  'a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';
/** A mutant that may be sampled. Locations in report form: line and column 1-based; end likewise. */
type Candidate = {
  file: string, line: number, column: number, endLine: number, endColumn: number,
  mutatorName: string, replacement: string,
};
/**
 * Every mutant Stryker 10.1.1's instrumenter places on the changed ranges, with module-level strings left out, sorted by
 * file (JavaScript's default string order), then line, column, mutatorName and replacement. `ranges` are 1-based
 * inclusive line ranges; a mutant is placed when its whole node lies inside one. Runs no test.
 */
export function enumerateMutants(
  changed: { file: string, ranges: [number, number][] }[],
  read: (file: string) => string | null,
): Promise<{ candidates: Candidate[] } | { problem: string }>;
/** SHA-256, as lowercase hex, of JSON.stringify([file, lineText.trim(), mutatorName, replacement, occurrence]). */
export function sampleRank(file: string, lineText: string, mutatorName: string, replacement: string, occurrence: number): string;
/**
 * One candidate on each line, at most `limit` lines. A candidate's line text is line `line` of `read(file)`; its
 * occurrence is its index (from 0) among the same file's candidates with the same trimmed line text, mutatorName and
 * replacement, in the order `enumerateMutants` sorts. On each (file, line) the candidate whose `sampleRank` is lowest
 * (string order) is picked; ties do not occur, since the rank's inputs differ. When more than `limit` lines have a
 * pick, the `limit` picks whose ranks are lowest are kept. The result is sorted as `enumerateMutants` sorts.
 * `limit` is floored; under 1 (or NaN) it is 1.
 */
export function sampleMutants(candidates: Candidate[], read: (file: string) => string | null, limit?: number): Candidate[];
```

`enumerateMutants`, on the file `engine/g.ts` whose six lines are

```ts
export const NAME = 'kay';
export const LOUD = `${NAME}!`;
export function greet(age: number): string {
  return age >= 18 ? 'hello' : 'hi';
}
export class Box { label = 'box'; }
```

| changed ranges | candidates (`line:column-endLine:endColumn mutatorName replacement`) |
| --- | --- |
| `[[1, 6]]` | `3:44-5:2 BlockStatement {}`, `4:10-4:19 ConditionalExpression false`, `4:10-4:19 ConditionalExpression true`, `4:10-4:19 EqualityOperator age < 18`, `4:10-4:19 EqualityOperator age > 18`, `4:22-4:29 StringLiteral ""`, `4:32-4:36 StringLiteral ""`, `6:28-6:33 StringLiteral ""` |
| `[[4, 4]]` | the six on line 4 above (the block spans lines 3 to 5, so it is not inside the range) |
| `[[1, 2]]` | none: both lines are module-level strings |

(These are the instrumenter's output on 2026-12-13, measured in the design session; the replacement is the code text
that replaces the node, so `""` is two double quotes.)

- A file whose `read` is `null` is a `problem` that holds its path; so is a file that does not parse.
- `changed` with no files gives `{ candidates: [] }`.

`sampleMutants`:

- Given the eight candidates of `[[1, 6]]` above, it returns three: one on line 3 (the block, the line's only
  candidate), the one on line 4 whose `sampleRank` is lowest of the six, and the one on line 6.
- Given the same eight with `limit` 2, it returns the two of those three whose ranks are lowest.
- The result does not depend on the order of `candidates`.
- A file read with a blank line inserted at its top, its candidates' lines each one more, gives the same picks one line
  lower (the same mutatorName, replacement and column).
- Two lines with the same text in one file each have a pick; their candidates' occurrences are 0 and 1.
- 60 lines with a candidate each, and no `limit`, give 50.

Acceptance: tools/check-mutants-sample.acceptance.test.ts

## Task 2. Running only the sample

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`checkMutants`: the candidates and the sample in place of the count pass, one pass of
real runs, the sample ignorer in every run, the pool, the cap, a picked mutant no run reported as a PROBLEM; `strykerConfig`
gains `ignorers`, `plugins`, `concurrency` and the cap as `dryRunTimeoutMinutes`; `sampleEntry`, `testProcesses`,
`CHECK_LIMIT_MINUTES`, new; `parseArgs`'s `--limit-minutes` now sets the cap; removed: `parseDryRun`, `mutantCounts`,
`planCostMs`, `MUTANT_OVERHEAD_MS`, `estimateMinutes`, `topFiles`, `ESTIMATE_LIMIT_MINUTES`, `DRY_RUN_TIMEOUT_MINUTES`,
`COUNT_TIMEOUT_MINUTES`; the header comment rewritten for the sample), `tools/stryker-sample.mjs` (new),
`tools/stryker-plan-reporter.mjs` (deleted), `tools/test-mutants.mjs`,
`docs/plans/2026-12-12-mutation-groups-acceptance/amendments/` (two empty amendments and their README lines, below).

**The sample ignorer**, `tools/stryker-sample.mjs`: a Stryker plugin (`declareValuePlugin(PluginKind.Ignore, 'sample',
...)`) that reads `STRYKER_SAMPLE_FILE` once. Its `shouldIgnore(path)` takes the node's file from
`path.hub.file.opts.filename` (made relative to `process.cwd()` when absolute; the build confirms on the real fixture
which Stryker gives inside its sandbox) and returns a reason (`not in the mutation sample`) for a node that lies inside a
pick's span in its file and is neither a pick (its `loc` equal to the pick's span, Babel form) nor an ancestor of one. It
also returns `MODULE_STRING_REASON` where `isModuleString(path)` holds, so a run places no mutant the enumeration left
out. It never throws on a node with no `loc`.

**The run.** After `changedLines` and `dropGlobRanges`: `enumerateMutants`, then `sampleMutants`. A changed file with no
pick brings no tests and is logged with its path and `0 sampled`. Each file with a pick gets `testsFor`'s tests as today;
the vitest runs are `vitestGroups` of their tests, which run at once, then the node run. Each run's `mutate` is
`sampleEntry` of the picks of its files, and its sample file holds those picks in Babel form. `concurrency` for each vitest
group is `max(1, floor(testProcesses(cores, memoryBytes) / groups))`; the node run's config has no `concurrency`. The cap
starts when `checkMutants` starts: each run is given the minutes left as `dryRunTimeoutMinutes` and as its process's
timeout, and a run ended by it is a problem. The survivor rule is today's, read for picks only: a pick is a survivor when
every run that mutated its file reports it `Survived` or `NoCoverage`; a mutant in a report that is not a pick (a pick's
sibling on its node) is read and dropped; a pick that no report lists is a problem that names it (the enumeration and the
run disagree), never a pass.

**The amendments.** `tools/check-mutants-count.acceptance.test.ts` and `tools/check-mutants-groups.acceptance.test.ts`
(laid by `docs/plans/2026-12-12-mutation-groups-plan.md`) test the count pass, the first pass and the estimate, which go.
Each is replaced by an empty amendment in `docs/plans/2026-12-12-mutation-groups-acceptance/amendments/`:
`01-check-mutants-count.acceptance.test.ts` and `02-check-mutants-groups.acceptance.test.ts`, with the README lines

```
01 tools/check-mutants-count.acceptance.test.ts (Task 1): removed; the count pass is gone (docs/plans/2026-12-13-mutation-sample-design.md, section 5), and what still holds of it is in tools/check-mutants-run.acceptance.test.ts.
02 tools/check-mutants-groups.acceptance.test.ts (Task 2): removed; the first pass and the estimate are gone (docs/plans/2026-12-13-mutation-sample-design.md, section 5), and what still holds of it is in tools/check-mutants-run.acceptance.test.ts.
```

and the two files deleted in the same commit.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: on the real fixtures (node and vitest), the report
of a run holds mutants on the picked nodes only, and the survivors equal the picks that the weak test leaves; a pick on a
line inside another pick's span (the fixture's block on line 1 and its comparison on line 2) is placed; a poison sample
ignorer that ignores nothing makes the first case fail; a poison that ignores the picks themselves makes a pick that no
report lists, which is a problem; `strykerConfig` carries the cap. The self-test's checks of the removed parts go with
them, and its mutation.yml checks move to Task 3.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
export const CHECK_LIMIT_MINUTES = 30;
/** A pick as a Stryker mutate entry (mutate form): `${globEscape(file)}:${line}:${column - 1}-${endLine}:${endColumn - 1}`. */
export function sampleEntry(c: Candidate): string;
/**
 * The pool of test processes: max(1, min(cores * min(cores, 4), floor(0.75 * memoryBytes / (650 * 2 ** 20)))).
 */
export function testProcesses(cores: number, memoryBytes: number): number;
export async function checkMutants(o: {
  base: string, answersText?: string, root?: string, log?: (line: string) => void,
  stryker?: string, workers?: number, limitMinutes?: number, cores?: number, memoryBytes?: number,
}): Promise<{
  ok: boolean, survivors: { key: string, answer: string | null }[], stale: string[], problems: string[],
  sample: string[],
}>;
// workers: the groups' bound, default defaultConcurrency(os.availableParallelism()).
// limitMinutes: the cap, default CHECK_LIMIT_MINUTES. cores and memoryBytes: the pool's inputs, default
// os.availableParallelism() and os.totalmem().
// sample: each pick's id, `path:line:column mutatorName`, sorted.
```

`sampleEntry`:

| candidate | entry |
| --- | --- |
| `engine/g.ts`, 4:10-4:19 | `engine/g.ts:4:9-4:18` |
| `web/[id].tsx`, 3:44-5:2 | `web/[[]id[]].tsx:3:43-5:1` |

`testProcesses` (G is 2 ** 30):

| cores | memoryBytes | result |
| --- | --- | --- |
| 4 | 16 G | 16 |
| 8 | 16 G | 18 |
| 16 | 64 G | 64 |
| 1 | 1 G | 1 |
| 2 | 0.5 G | 1 |
| 4 | 0 | 1 |

`checkMutants`, with a stand-in Stryker on a scratch git repository whose diff against `base` changes the files named
(the candidates come from the real instrumenter):

- No Stryker run has `dryRunOnly` or `logLevel: 'debug'`; every run is a real run with a report.
- `sample` is the ids of `sampleMutants(enumerateMutants(...))` over the changed ranges, and each run's `mutate` is
  exactly `sampleEntry` of the picks in the files it mutates, sorted as the picks are.
- Each run's `ignorers` holds `'sample'`, its `plugins` holds the path of `tools/stryker-sample.mjs` under `root`'s
  repository (`tools/stryker-sample.mjs` resolved from the check's own directory), and the file `STRYKER_SAMPLE_FILE`
  names holds a JSON array with one `{ file, start: { line, column }, end: { line, column } }` for each of the run's
  picks, in Babel form (lines as the pick's, columns one less).
- A changed file whose lines are only module-level strings (or only types) has no pick: no run's `mutate` names it, a
  test file that imports only it is in no run's `testFiles` or command, and the log has a line holding its path and
  `0 sampled`. When no changed file has a pick, no Stryker run starts, `ok` is true, and an answer in `answersText` is
  returned in `stale`.
- With no changed lines, no Stryker run starts (as today).
- With `workers: 2` and a changed file with a pick that five vitest test files import, two vitest runs start, whose
  `testFiles` are `vitestGroups` of the five (escaped), whose `mutate` lists are equal, and which run at the same time
  (their intervals overlap). Each has `concurrency` `max(1, floor(testProcesses(cores, memoryBytes) / 2))`, with the
  `cores` and `memoryBytes` passed. A problem from group i says `vitest <i>/2`.
- A changed file with node tests only is mutated in one `testRunner: 'command'` run, which starts after every vitest run
  has ended, and whose config has no `concurrency`.
- A pick that one group's report gives `Survived` and another's `Killed` is not in `survivors`; one that every group's
  report gives `Survived` or `NoCoverage` is, and `ok` is false while it has no answer. A report's mutant that is not a
  pick (the same node, another mutator) is never in `survivors`, whatever its status.
- A pick that no run's report lists is a problem that holds its id, and `ok` is false.
- Each run's `dryRunTimeoutMinutes` is at most `limitMinutes`. With `limitMinutes` 0.05 and a stand-in that sleeps 10
  seconds before it writes its report, `ok` is false, a problem holds the run's label and the word `limit`, and the
  check returns within 20 seconds.
- An answer whose id is not a survivor is in `stale`, as today.

Acceptance: tools/check-mutants-run.acceptance.test.ts

## Task 3. An answer without a rerun

Model: sonnet

**Files:** `tools/mutation-answers.mjs` (new: `HEADING` and `answers`, moved from `tools/check-mutants.mjs`, which
imports them from here; `recheck`; a command line), `tools/check-mutants.mjs` (`checkMutants`' `head` and
`survivorsOut`; `parseArgs`' `--head` and `--survivors-out`), `.github/workflows/mutation.yml`, `tools/test-mutants.mjs`
(its mutation.yml checks, rewritten).

`tools/mutation-answers.mjs` imports only Node's own modules. Its command line,
`node tools/mutation-answers.mjs --saved <file> --answers <file> --head <sha>`, logs the lines `checkMutants` logs for its
survivors, stale answers and problems, and exits 0 when `ok`, else 1.

**The workflow.** One job, `mutation`, as today, so an answers run and a full run are the same check:

- `on` and `paths-ignore` as today. `permissions: { contents: read, actions: read }`.
- `concurrency.group` is `mutation-<ref>-<kind>`, where the kind is `meta` for an edit that does not change the body,
  `answers` for one that does, and `run` otherwise; `cancel-in-progress: true`. The job's `if:` skips a draft and a
  `meta` edit, as today.
- `timeout-minutes: 40`.
- The body goes into an environment variable and then a file, never into a `run:` line, as today. The head is
  `github.event.pull_request.head.sha`, passed by environment variable.
- On an answers run, the first step looks for an unexpired artifact named `mutation-survivors-<head sha>` (`gh api
  repos/<repo>/actions/artifacts?name=...`, the newest) and downloads and unzips it. Found, the job checks out, sets up
  Node, and runs `node tools/mutation-answers.mjs --saved ... --answers ... --head "$HEAD_SHA"`, with no `npm ci`, and ends.
- Otherwise (any other run, or an answers run with no artifact) it runs in full, as today, with
  `--head "$HEAD_SHA" --survivors-out "$RUNNER_TEMP/survivors.json"`, then uploads that file, when it exists, as
  `mutation-survivors-<head sha>` with `retention-days: 14` (`actions/upload-artifact@v4`, `if: always()`).
- The header comment says all of this, with the cap and the way out of a run the cap ends: split the PR, or the owner
  merges it with this check red.

Builder's tests in `tools/test-mutants.mjs`, each driven red first, as poisons on the workflow's text (the checks that
exist today for `edited`, the body's path, pipefail, the job's `if:` and the concurrency group, kept and adjusted): the
answers path with `npm ci` in it; an artifact name without the head sha; a `retention-days` other than 14; a concurrency
group that puts a body edit with full runs; a `timeout-minutes` under the cap plus 5; the head interpolated into a `run:`
line.

Boundary: tools/mutation-answers.mjs, tools/check-mutants.mjs

Spec:

```js
// tools/mutation-answers.mjs
export const HEADING = '## Equivalent mutants';
/** As `answers` in tools/check-mutants.mjs today, unchanged: `path:line:column mutator` to its reason. Throws on a malformed line. */
export function answers(text: string): Map<string, string>;
/**
 * The check's answer for a saved result, with no run: each saved survivor with its answer (or null), sorted by id; the
 * answers that name no saved survivor, as `id: reason`; and the problems. `ok` when no survivor is unanswered and there is
 * no problem.
 */
export function recheck(saved: unknown, answersText: string, head: string): {
  ok: boolean, survivors: { key: string, answer: string | null }[], stale: string[], problems: string[],
};

// tools/check-mutants.mjs
export async function checkMutants(o: { /* Task 2's options */ head?: string, survivorsOut?: string }): Promise</* as Task 2 */>;
// head: the commit the result is for; default `git rev-parse HEAD` in root.
// survivorsOut: when the check ends with no problem, the path it writes
// { version: 1, head, sample, survivors } to (sample: the picks' ids; survivors: every survivor's id, answered or not,
// sorted). When it ends with a problem, it writes nothing there.
```

`recheck`, with `saved = { version: 1, head: 'abc', sample: ['engine/a.ts:7:3 EqualityOperator', 'engine/a.ts:9:1 BlockStatement'], survivors: ['engine/a.ts:7:3 EqualityOperator'] }`:

| answersText | head | result |
| --- | --- | --- |
| `## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator: same either way\n` | `'abc'` | `ok` true; one survivor, answered `same either way`; no stale; no problems |
| `''` | `'abc'` | `ok` false; one survivor, answer `null` |
| `## Equivalent mutants\n- engine/a.ts:9:1 BlockStatement: r\n` | `'abc'` | `ok` false; the survivor unanswered; `stale` is `['engine/a.ts:9:1 BlockStatement: r']` |
| the first row's | `'def'` | `ok` false; a problem that holds `abc` and `def` |
| `## Equivalent mutants\n- engine/a.ts:7:3 EqualityOperator:\n` | `'abc'` | `ok` false; a problem that holds `no reason` |

- `saved` that is not an object with `version` 1, a string `head`, and string arrays `sample` and `survivors` (`null`,
  `{}`, `version: 2`, a number in `survivors`) gives `ok` false and one problem, with no survivors.
- `answers` from `tools/check-mutants.mjs` and from `tools/mutation-answers.mjs` are the same function.
- `checkMutants` with `survivorsOut`, on a run whose stand-in reports one pick `Survived` and the rest `Killed`, with no
  problem, writes a file that `recheck` reads back, with the same `answersText` and `head`, to the same `ok`, `survivors`
  and `stale` the run returned; its `sample` equals the run's `sample`. With a problem (a pick no report lists), the file
  does not exist afterwards.

Acceptance: tools/mutation-answers.acceptance.test.ts

## Task 4. The rule, the skills, and the check measured

Model: sonnet

**Files:** `CLAUDE.md` ("Built means the plan's tests pass", its last paragraph), `docs/working-rules/built-means-the-plan-s-tests-pass.md`,
`.claude/skills/build-session/SKILL.md` (its `npm run mutate` lines), and the PR description.

- CLAUDE.md's sentence becomes: "`tools/check-mutants.mjs` (`npm run mutate`) holds a sample of the lines a PR changes,
  one mutant on each and at most 50 for a PR, module-level strings excepted, to a test that notices it changing: a
  sampled survivor is killed by a new test or answered in the PR description under exactly `## Equivalent mutants`, one
  line `path:line:column mutator: reason`. It runs each sampled file against the tests that import it directly, plus
  every test the PR adds or changes, and is not transitive." The rest of the section is unchanged.
- The record gains an incident: the dates and figures of the design's section 1, that the rule's "every line" was a
  spot check made exhaustive (section 2), and the owner's words quoted there.
- The build-session skill's lines on `npm run mutate` lose the over-limit refusal and the `--limit-minutes` advice for
  it, and say that a check the cap ends is a question to the owner, and that an edit to the description is checked
  against the last run in seconds.
- **The measurement.** On a machine of 4 cores and 16 GB (GitHub's `ubuntu-latest`), run
  `node tools/check-mutants.mjs --base <merge base>` from a checkout of each of PR #1591's, #1606's and #1552's heads
  (`refs/pull/<n>/head`), against its merge base with the `main` it was opened on, with the built check copied in over
  theirs. Record in the PR, for each: the candidates, lines and picks, the groups and their test files, the wall time and
  the peak memory used (sampled every 5 seconds). A wall time over 20 minutes, or a peak over 12 GB, is a question for
  the owner in the PR, not a number the build moves.

Acceptance: by eye: the owner reads the reworded rule and its record, and the PR's three measurements against the
30-minute cap.

## Review focus

- The enumeration and the run must place the same mutants: a pick the run never places is a PROBLEM by Task 2's spec,
  but a run that places a mutant on a picked node the enumeration never listed would be dropped silently as a sibling.
  Check both use the same parser and the same ignorer predicate on Stryker 10.1.1, and that an upgrade of either package
  is caught by Task 1's fixture test.
- The sample ignorer's file names inside Stryker's sandbox (absolute or relative), and a picked node inside another
  pick's span.
- A static mutant in the sample (a module-level regex, object or call) runs every test of its group; how many a sample
  of 50 can hold, and what one costs on a hub file, against the cap.
- An answers run and a full run for the same head finishing out of order: which one the PR's check shows.
- The artifact lookup's permissions on a PR from a fork, where the token is read-only.
- Memory: the pool on GitHub's runner is 16, as measured before; Task 4's peaks are the check on three large PRs.
