Record, written 2026-12-12.

# The mutation check's static mutants, its count, its workers and its limit: plan

Carries out `docs/plans/2026-12-12-mutation-static-design.md`. One PR from `main`. It closes #1626, #1628 and #1629, and
refers to #1599 without closing it (the owner's question about PR #1591, answered once that PR runs the new check). The
PR changes CLAUDE.md (Task 5), so it waits on the owner (CLAUDE.md, "Merging"). Its acceptance pack is
`docs/plans/2026-12-12-mutation-static-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-12-mutation-static-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only
`node tools/test-mutants.mjs`, the task's acceptance test and the two laid acceptance tests of the mutation groups
(`tools/check-mutants-count.acceptance.test.ts`, `tools/check-mutants-groups.acceptance.test.ts`), which must stay green:
nothing here changes their contract. Run `npm run typecheck` and `npm run build` once after the last task, with the tail
in the PR. No database, bucket or connector is touched.

**Release order.** Tools, a workflow and CLAUDE.md; nothing ships in the bundle. One release.

**The layers.** Tools only. Nothing here names an instance, and nothing in the engine or an instance changes.

**The masks, ways out, screens, copy.** None: no player sees or reaches anything this changes.

**What the stand-in sees.** The acceptance tests drive `checkMutants` with a stand-in for Stryker (its `stryker` option).
The contract of `docs/plans/2026-12-12-mutation-groups-plan.md` holds unchanged, and adds:

- Every config the check writes has `ignorers: ['module-strings']`, and its `plugins` list holds `'@stryker-mutator/*'`
  and the absolute path of `tools/stryker-module-strings.mjs` (Task 1).
- A vitest pass-one plan (the file at `STRYKER_PLAN_FILE`) may hold `files: { <mutant id>: <path> }`, the file of each
  placed mutant. It is required when `static` holds an id that no `perTest` list holds (Task 2).
- A real run's report gives each mutant a `status` and may give a `statusReason`. `Ignored` with the reason
  `MODULE_STRING_REASON` (Task 1) is a module-level string; `Ignored` with any other reason is a static mutant the run
  left to a static run (Task 2).
- A main vitest group's config holds `ignoreStatic: true`; a static run's holds `ignoreStatic: false` (Task 2).
- Every config holds `concurrency` (Task 3).

## Task 1. Module-level strings held to no test, and each mutant counted once

Model: sonnet

**Files:** `tools/stryker-module-strings.mjs` (new: the ignorer plugin and its reason), `tools/check-mutants.mjs`
(`strykerConfig`: `ignorers` and `plugins` on every config, the plan writer's plugin kept on a vitest pass one beside it;
`checkMutants`: the estimate line's and the refusal's count, the summary line's count of module-level strings; the
header comment's paragraph on what is mutated), `tools/test-mutants.mjs`, `tools/build.mjs` only if its list of tools
outside the build needs the new file named (it is loaded by Stryker in a child, as `tools/stryker-plan-reporter.mjs` is).

The ignorer returns `MODULE_STRING_REASON` for a `StringLiteral` or `TemplateLiteral` path whose `getFunctionParent()` is
null and which has no `ClassBody` above it, and `undefined` for every other path. Its header says what it leaves out and
why, citing the design's section 2. `strykerConfig` puts `ignorers: ['module-strings']` and the plugin's absolute path
(beside `'@stryker-mutator/*'`) on every config; where the check adds the plan writer to a pass-one config today, it
keeps both plugins. The count in the estimate line and in the over-limit refusal is the sum of `counts[f]` over the
changed files that any run mutates, each once. The summary line counts the distinct keys every report that has them
gives `Ignored` with `MODULE_STRING_REASON`.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: on the real vitest fixture, a module-level string
added beside a changed function comes back `Ignored` with the reason and is not a survivor, while a string inside the
function stays a survivor when no test notices it; the refusal's file list names no file with 0 mutants (#1628, F3:
with the `n > 0` filter dropped, red).

Boundary: tools/stryker-module-strings.mjs, tools/check-mutants.mjs

Spec:

```js
// tools/stryker-module-strings.mjs
/** The reason Stryker reports a module-level string's mutant Ignored with. */
export const MODULE_STRING_REASON =
  'a string written at module level, outside any function: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';
/** A Stryker ignorer (PluginKind.Ignore): `shouldIgnore` returns MODULE_STRING_REASON for a StringLiteral or
 * TemplateLiteral node outside every function and every class body, and undefined for any other node. */
export class ModuleStrings { shouldIgnore(path: import('@babel/core').NodePath): string | undefined; }
/** Stryker's plugin list: one Ignore plugin named 'module-strings', the class above. */
export const strykerPlugins: unknown[];

// tools/check-mutants.mjs
export function strykerConfig(o: { runner: 'vitest' | 'node', mutate: string[], tests: string[], scratch: string, name: string, dryRunTimeoutMinutes?: number }): object;
export async function checkMutants(o: { /* as today */ }): Promise</* as today */>;
```

`ModuleStrings`, through Stryker's own instrumenter (`@stryker-mutator/instrumenter`'s `Instrumenter`, given
`ignorers: [new ModuleStrings()]` and one file, every line mutated). For each source, the mutants named are `Ignored`
with `statusReason` equal to `MODULE_STRING_REASON`, and every other mutant of the file has no `Ignored` status:

| source (`a.ts`) | Ignored | not Ignored (among others) |
| --- | --- | --- |
| `export const A = 'x';` | the `StringLiteral` of `'x'` | |
| `` export const T = `a${b}`; `` | the template's `StringLiteral` | |
| `export function f() { return 'x'; }` | none | the `StringLiteral` of `'x'` |
| `export const f = () => 'x';` | none | the `StringLiteral` of `'x'` |
| `export class C { a = 'x'; m() { return 'y'; } }` | none | both `StringLiteral`s |
| `export const R = /a+/;` | none | the `Regex` mutants |
| `export const S = { loop: true, k: 'v' };` | the `StringLiteral` of `'v'` | the `BooleanLiteral`, the `ObjectLiteral` |
| `slot('k', () => 'in');` | the `StringLiteral` of `'k'` | the `StringLiteral` of `'in'` |
| `if (x === 'y') run();` | the `StringLiteral` of `'y'` | the `ConditionalExpression` and `EqualityOperator` mutants |

`strykerConfig`, for `runner: 'vitest'` and for `runner: 'node'`: `ignorers` is `['module-strings']`, and `plugins` holds
`'@stryker-mutator/*'` and a path that ends `tools/stryker-module-strings.mjs` and exists.

`checkMutants`, with a stand-in Stryker on a scratch git repository:

- Every Stryker run it starts, the count pass included, is given a config whose `ignorers` holds `'module-strings'`.
- With `workers: 4`, two vitest test files and one changed file with 7 mutants, the estimate line (the logged line that
  starts `  estimate: `) holds `7 mutants`, not `14`; with `limitMinutes: 0`, the refusal (the problem that holds
  `over the limit`) starts `7 mutants`. With a second changed file of 5 mutants that only node tests import, both read
  `12 mutants`.
- When every run's report gives a mutant `Ignored` with `MODULE_STRING_REASON`, it is not in `survivors`, no problem
  names it, and the last logged line holds `1 module-level string`.
- The refusal's list of the files with the most mutants never names a file the count pass gave 0.

Acceptance: tools/check-mutants-strings.acceptance.test.ts

## Task 2. Static mutants run against their own file's tests

Model: sonnet

**Files:** `tools/stryker-plan-reporter.mjs` (the plan's `files`), `tools/check-mutants.mjs` (`planCostMs`: the
`ignoreStatic` argument; `staticFiles`, new; `decide`, new, in place of `survivors` and `runsOf` in `checkMutants`;
`estimateMinutes`: stages; `checkMutants`: `ignoreStatic` on the groups, the static runs, the second stage and its
deadline; the header comment's paragraphs on the runs, the survivors and the estimate), `tools/test-mutants.mjs`.

**The plan's `files`.** At `onDryRunCompleted` the plan writer reads, for each file in `options.mutate` (the part before
`:<start>-<end>`, its glob escapes undone), the sandbox's copy of that file under `options.tempDirName`, and maps every
id in a `stryMutAct_9fa48("<id>")` there to that file. A file it cannot read is left out of the map; the check finds the
gap (a pure static id with no file), so the writer never guesses.

**The static runs.** After the groups' first passes: `staticFiles` over their plans gives the files. For each, in path
order, its own vitest tests (`testsFor(file, ...).vitest`, already computed) dealt by `vitestGroups(tests, workers)`,
each a run named `static-<k>-<i>` (k counting the files from 1), labelled `static <i>/<n> <file>`, mutating that file's
changed ranges alone, `ignoreStatic: false`, its own plan file. The second stage is those runs and the node run, at most
`workers` Stryker runs at once in that order, the rest started as earlier ones end. Its deadline is the dry-run cap from
the stage's start: each pass-one run is given `dryRunTimeoutMinutes` = what is left, and a run with less than one minute
left is not started and is a problem that holds its label and `not started`. A static run's planned entry has
`phase: 'second'`, as has the node run's; the groups' keep `phase: 'vitest'`. The real runs: the groups at once, then the
second stage queued the same way.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: on the real vitest fixture, a module-level regex in a
changed file comes back `Ignored` from the groups and is decided by a static run (killed where a test reads it, a survivor
where none does); the plan writer's `files` on a real dry run maps each placed id to its file; the node run's first pass
starts only after every group's has ended, and its real run only after every group's real run (#1628, F1: with
`Promise.all` over all entries in either pass, red).

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
type Plan = { tests: { id: string, timeSpentMs: number }[], perTest: Record<string, (string | number)[]>, static: (string | number)[], files?: Record<string, string> };
/**
 * What Stryker's planner would price a vitest run's mutants at. A mutant in `static` and in no `perTest` list (pure
 * static) costs dryRunMs when ignoreStatic is false, and is not priced or counted when it is true. Any other mutant costs
 * the sum of its covering tests' times. Each priced mutant adds MUTANT_OVERHEAD_MS. Null when plan is not a Plan.
 */
export function planCostMs(plan: Plan, dryRunMs: number, ignoreStatic?: boolean): { mutantMs: number, covered: number } | null;
/**
 * The files with a pure static mutant in any of the plans, sorted, each once; a problem naming the id when a pure static
 * id has no file in its plan's `files`.
 */
export function staticFiles(plans: Plan[]): { files: string[] } | { problem: string };
/**
 * Which mutants the runs' reports leave standing. A report decides a key (`path:line:column mutator`) when it gives it a
 * status other than Ignored. `survivors`: keys at least one report decides and every deciding report gives Survived or
 * NoCoverage. `moduleStrings`: keys every report that has them gives Ignored with MODULE_STRING_REASON. `undecided`:
 * keys no report decides and not in moduleStrings. Each list sorted.
 */
export function decide(reports: { files?: Record<string, { mutants?: { mutatorName: string, status: string, statusReason?: string, location: { start: { line: number, column: number } } }[] }> }[]): { survivors: string[], moduleStrings: string[], undecided: string[] };
/**
 * Minutes the check is expected to take in all. Runs with the same `phase` are one stage; a run with no phase is a stage
 * of its own. A stage costs max(largest spentMs, Σ spentMs / w) + max(largest dryRunMs, Σ dryRunMs / w) + Σ mutantMs / w,
 * where w = max(1, concurrency). The stages are summed.
 */
export function estimateMinutes(runs: { mutantMs: number, dryRunMs: number, spentMs: number, phase?: string }[], concurrency: number): number;
```

`planCostMs` (O is MUTANT_OVERHEAD_MS; tests `t1` 10 ms, `t2` 20 ms; `perTest: { t1: ['1', '2'], t2: ['2'] }`):

| `static` | dryRunMs | ignoreStatic | result |
| --- | --- | --- | --- |
| `[]` | 1000 | false | `{ mutantMs: 10 + 30 + 2O, covered: 2 }` |
| `['3']` | 1000 | false | `{ mutantMs: 10 + 30 + 1000 + 3O, covered: 3 }` |
| `['3']` | 1000 | true | `{ mutantMs: 10 + 30 + 2O, covered: 2 }` |
| `['2', '3']` | 1000 | true | `{ mutantMs: 10 + 30 + 2O, covered: 2 }` (2 is hybrid: its tests) |
| `['2', '3']` | 1000 | false | `{ mutantMs: 10 + 1000 + 1000 + 3O, covered: 3 }` (as today: static costs the dry run) |
| omitted (`argument 3`) | | | as `false` |

`staticFiles`:

| plans | result |
| --- | --- |
| `[{ ..., perTest: { t: ['1'] }, static: ['2'], files: { '1': 'a.ts', '2': 'b.ts' } }]` | `{ files: ['b.ts'] }` |
| the same twice, the second with `static: ['1']` | `{ files: ['b.ts'] }` (1 is covered: hybrid) |
| `[{ ..., static: ['2'], files: { '2': 'b.ts' } }, { ..., static: ['5'], files: { '5': 'a.ts' } }]` | `{ files: ['a.ts', 'b.ts'] }` |
| `[{ ..., static: [] }]` (no `files`) | `{ files: [] }` |
| `[{ ..., static: ['2'], files: {} }]` | a `problem` that holds `2` |

`decide` (S Survived, K Killed, N NoCoverage, I Ignored with another reason, M Ignored with `MODULE_STRING_REASON`; one
mutant each, `a.ts` line 1 column 1, `StringLiteral`):

| statuses in the reports that have the key | survivors | moduleStrings | undecided |
| --- | --- | --- | --- |
| S | the key | | |
| S, K | | | |
| S, N | the key | | |
| I, S | the key | | |
| I, K | | | |
| I, I | | | the key |
| M, M | | the key | |
| M | | the key | |
| I, M | | | the key |

`estimateMinutes` (M is 60,000 ms), beside the mutation groups' cases, which keep their results:

| runs | concurrency | minutes |
| --- | --- | --- |
| eight runs `{ mutantMs: 0, dryRunMs: 4M, spentMs: 4M, phase: 'second' }` | 4 | 16 |
| two runs `{ mutantMs: 4M, dryRunMs: M, spentMs: 2M, phase: 'second' }` | 4 | 5 |
| eight runs as the first row and `{ mutantMs: 8M, dryRunMs: 10M, spentMs: 10M, phase: 'second' }` | 4 | 23 |

`checkMutants`, with a stand-in Stryker on a scratch git repository:

- Every main vitest group's config holds `ignoreStatic: true`.
- When a group's plan has a pure static id whose `files` maps it to a changed file `a.ts` that three vitest test files
  import, and `workers` is 2, the check starts, after every group's pass-one run has ended, two vitest pass-one runs whose
  `mutate` holds only `a.ts`'s ranges, whose `testFiles` are `vitestGroups` of those three files with 2 workers, and
  whose configs hold `ignoreStatic: false`. A problem from one names `static 1/2 a.ts` or `static 2/2 a.ts`.
- When no group's plan has a pure static id, no static run starts.
- When a pure static id has no file in its plan's `files`, `ok` is false, a problem holds the id, and no real run starts.
- A key the groups' reports give `Ignored` (another reason) and a static run's report gives `Killed` is not a survivor; one
  the static run gives `Survived` is, and `ok` is false while it has no answer.
- A key every report gives `Ignored` with a reason other than `MODULE_STRING_REASON` is a problem that holds the key.
- With `workers: 1`, a node run and two static runs, no two of the second stage's Stryker runs overlap in time, and the
  node run's pass one starts after every group's pass one has ended.
- The returned `estimate` is `estimateMinutes` over the planned runs, the groups with `phase: 'vitest'` and the static
  runs and the node run with `phase: 'second'`, and `concurrency` the `workers` option (not the pool).
- A static run's own plan prices that run and nothing else: its static ids start no further runs.

Acceptance: tools/check-mutants-static.acceptance.test.ts

## Task 3. One pool of workers

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`workerPool` and `runConcurrency`, new; `strykerConfig`: a `concurrency`
argument; `checkMutants`: a `pool` option, each run's `concurrency`; the header comment's paragraph on the workers),
`tools/test-mutants.mjs`.

A run's `concurrency` is `runConcurrency(pool, r)`, where r is how many Stryker runs its stage runs at once: the groups'
count for a group, `min(workers, runs in the second stage)` for a static run or the node run, 1 for the count pass.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: the label of the second of two groups under
`workers: 4` is `vitest 2/2` (#1628, F2: with `${workers}` for the n, red); `strykerConfig` without a `concurrency`
argument writes none (the count pass's stays Stryker's default).

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
/** Test processes the check runs at most, in all: max(1, min(cores × min(cores, 4), floor(0.75 × totalBytes / (650 × 2 ** 20)))). */
export function workerPool(cores: number, totalBytes: number): number;
/** One Stryker run's workers when `runsAtOnce` runs share the pool: max(1, floor(pool / max(1, runsAtOnce))). */
export function runConcurrency(pool: number, runsAtOnce: number): number;
export async function checkMutants(o: { /* as Task 2 */ pool?: number }): Promise</* as today */>;
// pool: default workerPool(os.availableParallelism(), os.totalmem()).
```

| call | result |
| --- | --- |
| `workerPool(4, 16 * 2 ** 30)` | 16 |
| `workerPool(8, 32 * 2 ** 30)` | 32 |
| `workerPool(8, 16 * 2 ** 30)` | 18 |
| `workerPool(16, 64 * 2 ** 30)` | 64 |
| `workerPool(2, 2 ** 30)` | 1 |
| `workerPool(1, 0)` | 1 |
| `runConcurrency(16, 4)` | 4 |
| `runConcurrency(16, 3)` | 5 |
| `runConcurrency(2, 4)` | 1 |
| `runConcurrency(16, 0)` | 16 |

`checkMutants`, with a stand-in Stryker on a scratch git repository:

- With `workers: 4`, `pool: 16` and four or more vitest test files, each of the four groups' configs, in both passes,
  holds `concurrency: 4`. With `pool: 6`, each holds `concurrency: 1`.
- With `workers: 2`, `pool: 8` and two vitest test files, each group's config holds `concurrency: 4`.
- A static run's and the node run's configs hold `runConcurrency(pool, min(workers, runs in the second stage))`.

Acceptance: tools/check-mutants-pool.acceptance.test.ts

## Task 4. The limit: 90 minutes, and the job's 125

Model: inline

**Files:** `tools/check-mutants.mjs` (`ESTIMATE_LIMIT_MINUTES`; `RUN_TIMEOUT_MS` replaced by `runTimeoutMs`; the
comments on the constants and the header's budget paragraph), `.github/workflows/mutation.yml` (`timeout-minutes: 125`
and its comment), `tools/test-mutants.mjs` (the budget checks at its lines on the limit and the 75: the count, two
first-pass stages and the limit fit the job with 8 minutes to spare; a run's timeout is the limit; the poisons move with
them, a `timeout-minutes` under 125 failing).

`runTimeoutMs(limitMinutes)` is what `run` is given for every real run (the count pass and the pass-one runs keep their
own caps). The header's arithmetic becomes 3 + 2 × 12 + 90 = 117 of the 125.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
export const ESTIMATE_LIMIT_MINUTES: 90;
export const DRY_RUN_TIMEOUT_MINUTES: 12;
export const COUNT_TIMEOUT_MINUTES: 3;
/** One real Stryker run's limit, in ms: the estimate's limit in force. */
export function runTimeoutMs(limitMinutes: number): number;  // limitMinutes × 60,000
```

- `ESTIMATE_LIMIT_MINUTES` is 90, `DRY_RUN_TIMEOUT_MINUTES` 12, `COUNT_TIMEOUT_MINUTES` 3.
- `.github/workflows/mutation.yml`'s `timeout-minutes` is at least `COUNT_TIMEOUT_MINUTES + 2 × DRY_RUN_TIMEOUT_MINUTES +
  ESTIMATE_LIMIT_MINUTES + 8`.
- `runTimeoutMs(90)` is 5,400,000 and `runTimeoutMs(2.5)` is 150,000.
- `parseArgs(['--base', 'x']).limitMinutes` is 90.

Acceptance: tools/check-mutants-limit.acceptance.test.ts

## Task 5. The rule's sentence, its record, and the check measured

Model: inline

**Files:** `CLAUDE.md` (the section "Built means the plan's tests pass"), `docs/working-rules/built-means-the-plan-s-tests-pass.md`,
the PR description.

In CLAUDE.md, after the sentence that ends "`path:line:column mutator: reason`.", add:

> A string written at module level, outside any function or class body (a table's prose, a caption, a card's summary),
> is held to no test: Stryker reports it ignored, and the check counts it.

`tools/check-working-rules.mjs` must stay green. In the record, append:

> Incident. Narrowed on 2026-12-12 (`docs/plans/2026-12-12-mutation-static-design.md`). After the mutation groups, the
> check priced the PRs it used to time out on, and refused them: caption levels (#1606) at 2,342.7 minutes, the Lens
> (#1591) at 220. Static mutants, values computed as a module loads, were nearly all of #1606's price and four fifths of
> the Lens's, because coverage cannot tie one to a test and Stryker runs every test for it. Most were strings in tables:
> 306 in the sound slot table, the 35 cards' summaries. The owner merged both with the check red.
>
> The owner's words. "Is there any real benefit to including module level values in this rule? If not we can change
> Claude.md. If it is truly beneficial then we can go with your rec". Regexes, booleans and code run at load are logic,
> and stay held, against their own file's tests; a module-level string is table prose, and is held to no test.

Measured on the built check, on a 4-core machine, each from a checkout of the PR's head against its base, the estimate
and (under 90) the wall time to the end and the peak memory used, in the PR description:

- #1606, head `7ffe246f16b92ecf292913682e948630f1a31244`, base `1ccf1d49fb5f94ecc154eea4c4e82c80b53ccac1`;
- #1591, head `83a7f00ea22afc6643fa7968c87315bd9d2cb21e`, base `dca14b07252b09a693ee348084e3182214640944`;
- #1552, head `0464b9a8`, base `e01b7777`: the estimate and the refusal only.

The design measured, with static mutants left out and no static runs: #1606 at 34.2 minutes estimated; #1591 at 46.7
estimated and 38 run. A figure far from these is explained in the PR.

Acceptance: by eye: the owner reads the CLAUDE.md sentence and the record's entry, and the measured table in the PR.

## Review focus

- The plan writer's `files` reads Stryker's instrumented output (`stryMutAct_9fa48`), an internal of Stryker 10.1.1: does
  `tools/test-mutants.mjs` drive it through a real dry run, so an upgrade that changes it fails there and not silently?
- A mutant the groups leave `Ignored` as static must be decided by a static run, or be a PROBLEM: is there any path
  (a static file with no vitest tests, a static run that left no report, a plan without `files`) where it is neither?
- The second stage's queue and deadline: can a run start after the deadline, or a slot be held by a run that has ended,
  and do a signal and a timeout still reach every queued run's process group?
- The pool on a machine with little memory: `workerPool` can fall to 1, and with four groups each still runs; check
  nothing divides by zero or runs `concurrency: 0`.
- Cost at a busy PR's scale: a PR whose hub file (`api.ts`, 142 importers) has pure static mutants gets up to `workers`
  static runs each repeating that file's whole test set; the estimate must price them, not the wall find them.
- The estimate's stage formula must give the mutation groups' acceptance cases their old results.
