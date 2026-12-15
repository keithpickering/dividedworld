Record, written 2026-12-15.

# The mutation check's price per pick: plan

Carries out `docs/plans/2026-12-15-mutation-pick-cost-design.md`. One PR from `main`, which closes #1677. It changes
CLAUDE.md, so it waits on the owner. Its acceptance pack is `docs/plans/2026-12-15-mutation-pick-cost-acceptance/`,
laid as the build's first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-15-mutation-pick-cost-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only
`node tools/test-mutants.mjs` and the task's acceptance tests. Run `npm run typecheck` and `npm run build` once after the
last task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** Tools and documents only; nothing ships in the bundle. One release.

**The layers.** Tools only. Nothing here names an instance, and nothing in the engine or an instance changes.

**The masks, ways out, screens, copy.** None: no player sees or reaches anything this changes.

**What the stand-in sees.** The acceptance tests drive `checkMutants` with a stand-in for Stryker (its `stryker` option),
under the contract of `docs/plans/2026-12-13-mutation-sample-plan.md` ("What the stand-in sees"), unchanged, with one
addition: a report's mutant may carry `static: true`. Real Stryker 10.1.1 writes `static` on each mutant of a
`perTest` run.

## Task 1. Static picks are held to no test

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`STATIC_REASON`, new; `strykerConfig`'s vitest config gains `ignoreStatic: true`;
`checkMutants` reads `static` from each report, returns `static`, and logs a static pick; the header comment's
paragraphs on the sample and the survivors), `tools/test-mutants.mjs`, `tools/fixtures/mutants/` (a fixture with a
static mutant, new).

In `realRunOf`, a report's mutant whose `status` is `Ignored` and whose `static` is `true` is recorded for its pick as
`static`, not as a status. It is not dropped as unplaced, which today makes a problem. The survivor rule then reads, for
each pick:

- the runs that tested it are those whose report lists it with a status other than static `Ignored`;
- no run tested it, and every run that mutated its file lists it as static `Ignored`: the pick is static;
- some run tested it: it is a survivor when every run that tested it reports `Survived` or `NoCoverage`;
- a run that mutated its file and lists it nowhere, or lists it `Ignored` without `static: true`: a problem, as today.

The node run's config does not get `ignoreStatic`: Stryker's options validator refuses it without `perTest` coverage.

Builder's tests in `tools/test-mutants.mjs`, each driven red first. On a real vitest fixture whose changed lines hold a
module-level array that a test reads (`export const SIZES = [1, 2]`, which loads once), the real check lists the pick
as static and runs no test for it. A poison `strykerConfig` without `ignoreStatic` makes the check run the pick, and
the case goes red. A poison that reads every `Ignored` as static turns a non-static `Ignored` pick into a pass, and the
case for it goes red.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
export const STATIC_REASON =
  'code that runs only as its file loads: held to no test (CLAUDE.md, "Built means the plan\'s tests pass")';
/** As today, with `ignoreStatic: true` in a vitest run's config, and no `ignoreStatic` key in a node run's. */
export function strykerConfig(o: {
  runner: 'vitest' | 'node', mutate: string[], tests: string[], scratch: string, name: string,
  dryRunTimeoutMinutes?: number, concurrency?: number,
}): object;
export async function checkMutants(o: { /* as today */ }): Promise<{
  ok: boolean, survivors: { key: string, answer: string | null }[], stale: string[], problems: string[],
  sample: string[],
  /** each static pick's id, `path:line:column mutatorName`, sorted */
  static: string[],
}>;
```

`strykerConfig`:

| runner | `ignoreStatic` | `coverageAnalysis` |
| --- | --- | --- |
| `vitest` | `true` | `perTest` (as today) |
| `node` | no such key | `off` (as today) |

`checkMutants`, with a stand-in Stryker on a scratch git repository, as in
`tools/check-mutants-run.acceptance.test.ts`:

- Every vitest run's config has `ignoreStatic: true`. The node run's config has no `ignoreStatic` key.
- A pick that every run's report lists with `status: 'Ignored'` and `static: true` is in `static`, not in `survivors`,
  and not in any problem. `ok` is true when nothing else fails. The log has a line holding its id and `held to no test`.
- With `workers: 2` and a pick in a file that both groups test: when group 1 reports it static `Ignored` and group 2
  `Survived`, it is a survivor and not in `static`. When group 1 reports it static `Ignored` and group 2 `Killed`, it is
  in neither.
- A pick in a file that has both vitest and node tests, which the vitest runs report static `Ignored` and the node run
  `Survived`, is a survivor. When the node run reports it `Killed`, it is in neither.
- A pick that a report lists with `status: 'Ignored'` and no `static` (or `static: false`) is a problem that holds its
  id, and `ok` is false.
- An answer that names a static pick is in `stale`.
- With `survivorsOut` and no problem, the written file's `survivors` leaves out the static picks, and its `sample` holds
  them.
- `static` is `[]` when no changed line has a pick, and when there are no changed lines.

Acceptance: tools/check-mutants-static-picks.acceptance.test.ts

## Task 2. A test budget for the whole check

Model: sonnet

**Files:** `tools/check-mutants.mjs` (`VITEST_TEST_BUDGET`, `NODE_TEST_BUDGET`, `rankTests`, `budgetTests`, new;
`checkMutants` gains `testBudget` and puts `testsFor`'s lists through `budgetTests` for each runner before the groups are
dealt; its log line for each picked file; the header comment's paragraph on which tests run), `tools/test-mutants.mjs`.

In `checkMutants`, after the sample: for each file with a pick, `testsFor` as today. Then, for each runner, the files'
lists go through `budgetTests` with the PR's own tests (`prTests`) and that runner's budget. A file whose `testsFor`
found no test at all goes to the node run with the command that tests nothing, as today. Budgeting never leaves a file
with tests at none, by rule 2 of `budgetTests`. A file's runs are decided by its lists before budgeting, as today. The
vitest groups are dealt from the union of the chosen vitest tests, and the node run's command holds the chosen node
tests.

Each picked file's log line holds its path, its picks, and for each runner `<chosen> of <found>`, for example
`engine/ui/data/api.ts: 1 sampled; 40 of 142 vitest file(s), 3 of 12 node test file(s) chosen within the budget`.
When a runner's budget left out any test, one line says so:
`budget: 120 of 188 vitest test file(s) run (VITEST_TEST_BUDGET)`.

Builder's tests in `tools/test-mutants.mjs`, each driven red first: `rankTests` and `budgetTests` on the spec's tables,
and the real check on the fixtures with a budget of 1, which runs the namesake test and not the other importer.
Poisons: a `budgetTests` that skips rule 2 leaves a file with no test, and a `rankTests` that drops namesake first ranks
the far test first; each turns its case red.

Boundary: tools/check-mutants.mjs

Spec:

```js
// tools/check-mutants.mjs
export const VITEST_TEST_BUDGET = 120;
export const NODE_TEST_BUDGET = 40;
/**
 * `tests` (paths relative to the repository) ranked for the source file `file`: a namesake first (a test whose base
 * name up to its first `.` equals `file`'s base name up to its first `.`), then more leading folders shared with
 * `file`'s folder, then path order (JavaScript's default string order). Namesakes are ranked among themselves by the
 * same folder rule, then path. Duplicates are dropped. Pure.
 */
export function rankTests(file: string, tests: string[]): string[];
/**
 * The tests chosen for each file within `budget`:
 *   1. every test in `prTests` that is in any file's `tests` is chosen;
 *   2. then each file, in path order, adds its first test by `rankTests` (nothing when it is already chosen);
 *   3. then round-robin: in rounds over the files in path order, each file walks its tests by `rankTests` past those
 *      already chosen and adds the first one not yet chosen, until the chosen count reaches `budget` or no file has a
 *      test left to add.
 * Steps 1 and 2 hold even past `budget`. Returns one entry for each entry of `lists`, in path order, each holding the
 * file's tests that were chosen, in `rankTests` order. `budget` is floored; NaN or under 0 is 0. Pure.
 */
export function budgetTests(
  lists: { file: string, tests: string[] }[], prTests: string[], budget: number,
): { file: string, tests: string[] }[];
export async function checkMutants(o: {
  /* as today, and Task 1's */
  testBudget?: { vitest: number, node: number },
}): Promise</* as Task 1 */>;
// testBudget: default { vitest: VITEST_TEST_BUDGET, node: NODE_TEST_BUDGET }.
```

`rankTests('engine/ui/data/api.ts', tests)`, `tests` in any order:

| tests | result |
| --- | --- |
| `web/src/App.test.tsx`, `engine/ui/data/api.test.ts`, `engine/ui/log/Log.test.tsx`, `engine/ui/data/fake.test.ts`, `engine/rules/api.acceptance.test.ts`, `engine/ui/board/Board.test.tsx` | `engine/ui/data/api.test.ts`, `engine/rules/api.acceptance.test.ts`, `engine/ui/data/fake.test.ts`, `engine/ui/board/Board.test.tsx`, `engine/ui/log/Log.test.tsx`, `web/src/App.test.tsx` |
| `[]` | `[]` |
| `b.test.ts`, `a.test.ts` (no folder) | `a.test.ts`, `b.test.ts` (no folder is shared with `engine/ui/data`) |

`budgetTests`, with

- `engine/a.ts`: `web/w.test.ts`, `engine/x2.test.ts`, `engine/a.test.ts`, `engine/x1.test.ts`, `engine/x3.test.ts`
  (ranked `engine/a.test.ts`, `engine/x1.test.ts`, `engine/x2.test.ts`, `engine/x3.test.ts`, `web/w.test.ts`), and
- `engine/b.ts`: `web/w.test.ts`, `engine/b.test.ts`, `web/v.test.ts`, `engine/x1.test.ts`
  (ranked `engine/b.test.ts`, `engine/x1.test.ts`, `web/v.test.ts`, `web/w.test.ts`):

| prTests | budget | `engine/a.ts` | `engine/b.ts` |
| --- | --- | --- | --- |
| `web/v.test.ts` | 4 | `engine/a.test.ts`, `engine/x1.test.ts` | `engine/b.test.ts`, `engine/x1.test.ts`, `web/v.test.ts` |
| `web/v.test.ts` | 1 | `engine/a.test.ts` | `engine/b.test.ts`, `web/v.test.ts` |
| none | 2 | `engine/a.test.ts` | `engine/b.test.ts` |
| none | 3 | `engine/a.test.ts`, `engine/x1.test.ts` | `engine/b.test.ts`, `engine/x1.test.ts` |
| none | 100 | all five | all four |
| `tools/elsewhere.test.ts` | 2 | `engine/a.test.ts` | `engine/b.test.ts` (a PR test in no list is not chosen) |

- A file whose `tests` is empty gets `[]`. `lists` empty gives `[]`.
- The result does not depend on the order of `lists`, of each `tests`, or of `prTests`.
- `budget` 2.9 acts as 2; `NaN` and -1 act as 0.

`checkMutants`, with a stand-in Stryker on a scratch git repository:

- With `workers: 1`, a changed file `engine/m/core.ts` with a pick, which the vitest test files `engine/m/core.test.tsx`,
  `engine/m/a.test.tsx`, `engine/m/b.test.tsx`, `engine/n/c.test.tsx` and `web/d.test.tsx` import, and
  `testBudget: { vitest: 2, node: 40 }`: the one vitest run's `testFiles` are `engine/m/core.test.tsx` and
  `engine/m/a.test.tsx`, escaped, and the log has a line holding `engine/m/core.ts` and `2 of 5`.
- The same with a PR that also changes `web/d.test.tsx`: the run's `testFiles` hold `web/d.test.tsx` and
  `engine/m/core.test.tsx`, and no other.
- A changed file with node tests only, `engine/m/rule.ts`, imported by the node test files `engine/m/rule.test.ts`,
  `engine/m/x.test.ts` and `tools/y.test.ts`, with `testBudget: { vitest: 120, node: 1 }`: the node run's command names
  `engine/m/rule.test.ts` and neither of the others.
- Without `testBudget`, a file that 3 vitest test files import runs against all 3, and no log line starts with `budget:`.
- With a budget that leaves tests out, one log line starts with `budget:` and holds `of` and the budget's name.

Acceptance: tools/check-mutants-budget.acceptance.test.ts

## Task 3. The rule, the skill, and the check measured

Model: sonnet

**Files:** `CLAUDE.md` ("Built means the plan's tests pass", its last paragraph), `docs/working-rules/built-means-the-plan-s-tests-pass.md`,
`.claude/skills/build-session/SKILL.md` (its `npm run mutate` lines), and the PR description.

- CLAUDE.md's last paragraph of the section becomes the text in the design's section 5, word for word. The rest of the
  section is unchanged.
- The record gains an incident dated 2026-12-15: the design's section 1 table, and the owner's answer to #1677 ("Merge
  it as is and design the per-mutant cost follow-up").
- The build-session skill's `npm run mutate` lines say that a static pick needs no answer, and that a survivor whose file
  had importers left out by the budget is killed by a test nearer to the code or answered.
- **The measurement.** On a machine of 4 cores and 16 GB, run `node tools/check-mutants.mjs --base <merge base>` from a
  checkout of each of PR #1591's, #1606's and #1552's heads, against its merge base, with the built check copied in
  over theirs. Do it as #1675's Task 4 did, and with `node_modules` a real directory, not a symlink: Stryker's sandbox
  cannot resolve `vitest` through a symlinked one. Record in the PR, for each: the picks, the static picks, each runner's
  chosen and found test files, the wall time, the peak memory in use (sampled every 5 seconds), and the survivors. A
  wall time over 15 minutes, or a peak over 10 GB, is a question for the owner in the PR, not a number the build moves.

Acceptance: by eye: the owner reads the reworded rule and its record, and the PR's three measurements against the
15-minute and 10 GB lines.

## Review focus

- Stryker 10.1.1's `static` field and `ignoreStatic` on a real run: a hybrid pick (static, and covered by a test) must
  run its covering tests and not be dropped. Check this against the real fixture, not only the stand-in.
- What the budget does to survivors: a pick that a far importer would have killed now survives. Compare each measured
  PR's survivors with #1675's, and name any whose killing test the budget left out.
- A PR whose own tests alone exceed a budget: steps 1 and 2 run past it. Check the vitest groups and the pool still
  hold, and what such a PR costs.
- The ranking reads paths only: a renamed test or a moved source file changes the choice, and so can the pick a prior
  answer was for. Check that a survivor answered before a rename is reported stale, not silently dropped.
- The node run's cost is picks times chosen node files. Check that 40 bounds it at 50 picks on a measured PR.
