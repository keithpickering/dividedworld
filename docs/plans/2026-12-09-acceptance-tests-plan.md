Record, written 2026-12-09.

# Built means the plan's tests pass: plan

This is the plan for `docs/plans/2026-12-09-acceptance-tests-design.md`. It is written before acceptance packs exist,
so its tests are described in prose and built the old way: each written first, with its red run (the design's section
8, item 3). The build that carries it out writes `Acceptance:` lines nowhere, and the date it lands is the first day the
new rule holds.

All of it is tooling: no migration, no setting, no Act, no response a player sees, and no word a player reads. Nothing
here is engine or instance code: every file is under `tools/`, `.github/`, `docs/`, `.claude/skills/` or is
`CLAUDE.md` and `package.json`. Tasks 1 to 4 build the pack and its checks, 5 the mutation gate, 6 the workflows, and 7
the rule and the skills, last, so every path they name exists.

Every check here is a `check-*.mjs` beside a `test-*.mjs` that drives it red, as `tools/build.mjs` requires. A check that
needs what the build has not got (a base ref, Postgres, a browser, a PR's description) goes in `OUTSIDE_THE_BUILD` with
its reason, as `check-migration-order.mjs` does, and its test runs in the build.

## The names, in one place

| Name | What it is |
|---|---|
| pack | `docs/plans/<date>-<slug>-acceptance/`: `manifest.json`, `files/`, `amendments/` |
| `manifest.json` | `{ "plan": "<path>", "boundary": { "<task>": ["<module path>"] }, "files": [{ "source", "target", "task", "kind" }] }`, `kind` one of `test`, `stub`, `stub-patch` |
| `Boundary:` | a task's line naming the modules its acceptance tests may reach; the same list as the manifest's `boundary` for that task |
| `Spec:` | a task's block fixing what is public at its boundary: signatures, an input and output table, invariants, error states |
| shared test helpers | `HELPERS` in `tools/check-acceptance.mjs`: `supabase/tests/setup/fixtures.sql`'s `tests.*` and `web/test-setup.ts`, the only repository modules an acceptance test may use beside its boundary |
| acceptance test | a whole new file: `*.acceptance.test.ts`, `*.acceptance.test.tsx`, `e2e/*.acceptance.spec.ts` or `supabase/tests/NNNN-*.acceptance.sql` |
| `[holds]` | in a case's name: the case passes on the base and must keep passing. For SQL, where the file is the case, the file is named `NNNN-*.holds.acceptance.sql` |
| amendment | `amendments/<NN>-<test file's base name>`, the test's whole new text, and a line in `amendments/README.md`: `<NN> <target> (Task <n>): <reason>` |
| `ACCEPTANCE_FROM` | the date in `tools/check-acceptance.mjs` from which a plan's tasks need an `Acceptance:` line: the day Task 2 merges |
| `## Equivalent mutants` | a heading in a PR's description; under it, one line a survivor: `path:line mutator: reason` |

## Task 1: the pack, and laying it in

Model: sonnet

Files: `tools/acceptance.mjs` (new), `tools/test-acceptance-lay.mjs` (new), `tools/fixtures/acceptance/` (new),
`tools/build.mjs` (`STEPS`).

`tools/acceptance.mjs` exports `readPack(dir)`, which reads and validates `manifest.json`, and `layPack(dir, root)`.
Run as `node tools/acceptance.mjs lay <pack>`, it lays the pack into the working tree.

- `readPack` refuses, naming the entry: a `kind` not in the list; a `source` not under the pack's `files/`, or missing;
  a `test` whose `target` does not match the acceptance test names above; two entries with one `target`; a `plan` that
  does not exist.
- `layPack` copies each `test` and `stub` to its target, refusing one whose target exists, and applies each `stub-patch`
  with `git apply --check` first, then `git apply`, refusing one that does not apply. It lays nothing unless every entry
  can be laid. It prints each target it wrote.

Tests first (`tools/test-acceptance-lay.mjs`, on fixture packs under `tools/fixtures/acceptance/`, laid into a scratch
copy of a tiny tree in `os.tmpdir()`):
- a good pack lays its test, its stub and its patch, and the files equal the pack's;
- each of `readPack`'s refusals, by the entry's name;
- a test whose target exists, and a patch that does not apply, each lay nothing at all.

Add `node tools/test-acceptance-lay.mjs` to `STEPS`.

## Task 2: the freeze and the `Acceptance:` line

Model: sonnet

Files: `tools/check-acceptance.mjs` (new), `tools/test-acceptance.mjs` (new), `tools/build.mjs` (`STEPS`).

`check-acceptance.mjs` reads every pack under `docs/plans/` (with `readPack` from Task 1) and fails, naming the file:
- when a `test` target exists and differs from its pack's source and from the newest amendment for it (newest by `NN`);
- when an amendment file has no line in `amendments/README.md`, or a line names no file;
- when a plan named `docs/plans/<date>-*-plan.md` with `<date>` on or after `ACCEPTANCE_FROM` has a `## Task` section
  with no line starting `Acceptance:`, or one whose text names a file no pack entry lays and does not start
  `Acceptance: by eye:`, or `Acceptance: by eye:` with nothing after it; and in such a plan, a task with acceptance
  tests that has no `Boundary:` line or no `Spec:` block, or whose `Boundary:` line differs from its manifest's
  `boundary` list;
- when an acceptance test in TypeScript (`*.acceptance.test.ts`, `*.acceptance.test.tsx`) imports, by a relative or
  repository path, a module that is neither in its task's `boundary` nor in `HELPERS`. Packages are allowed;
- when any acceptance test, e2e included, mocks a module of the repository: `vi.mock`, `vi.doMock`, or `mock.module`
  naming a relative or repository path. `vi.useFakeTimers`, `mock.timers`, a stubbed `globalThis.fetch` and a `random`
  passed in are allowed.

The check reads imports with TypeScript's own parser (`ts.preProcessFile`), never a regular expression, so an import
split over lines or a dynamic `import()` is seen.

A target that does not exist yet passes: the plan is merged and the build has not started. `ACCEPTANCE_FROM` is set to
the date the build PR is opened, and its comment says why plans before it are records the check leaves alone.

Tests first (`tools/test-acceptance.mjs`, each on a scratch tree):
- poison: a laid test with one character changed is red, by name;
- the same change written as an amendment with its README line is green; with the line missing, red;
- two amendments to one test: the newer is held, and the older alone is red;
- poison: a plan dated on `ACCEPTANCE_FROM` with a task lacking `Acceptance:` is red; dated the day before, green;
- `Acceptance: by eye:` with text is green; with none, red.
- poison: an acceptance test importing an internal helper of its task (not in `boundary`) is red, naming the line; the
  same import as a dynamic `import()`, and split over two lines, each red;
- importing its boundary module, a package or `web/test-setup.ts` is green;
- poison: `vi.mock('../level.ts')` in an acceptance test is red; `vi.mock('node:fs')` names a package, so it is
  green; `vi.useFakeTimers()` is green;
- poison: a task's `Boundary:` line naming a module its manifest does not is red; a task with tests and no `Spec:`, red.

Add `node tools/test-acceptance.mjs` then `node tools/check-acceptance.mjs` to `STEPS`, the check right after its test.

## Task 3: red on base

Model: sonnet

Files: `tools/check-acceptance-red.mjs` (new), `tools/test-acceptance-red.mjs` (new), `tools/fixtures/acceptance-red/`
(new), `tools/test-sql.mjs` (`--report`'s file entries), `tools/build.mjs` (`STEPS`, `OUTSIDE_THE_BUILD`).

`node tools/check-acceptance-red.mjs --base <ref> <pack>...`:
1. `git worktree add` a scratch worktree at `<ref>` and symlink the repository's `node_modules` into it.
2. Lay each pack there (Task 1), then run `npm run typecheck` there. A type error fails the run, by file.
3. Run each acceptance file with its own runner and a machine-readable report:
   - `*.acceptance.test.ts`: `node --experimental-strip-types --test --test-reporter=junit`;
   - `*.acceptance.test.tsx`: `vitest run <file> --reporter=json`;
   - `e2e/*.acceptance.spec.ts`: `node tools/test-e2e.mjs <file> --reporter=json`;
   - `supabase/tests/*.acceptance.sql`: `node tools/test-sql.mjs <name> --report=<path>`.
4. Judge each case with the exported pure function `judge(cases)`, where a case is
   `{ file, name, outcome: 'passed' | 'failed' | 'timedOut', error }`. A case is red when it failed with an error that is
   not a missing module or export, a syntax error, `function … does not exist`, `relation … does not exist`, or a
   timeout. The run fails unless every case without `[holds]` is red and every `[holds]` case passed. It prints one line
   a case with its verdict, and removes the worktree whatever happens.

`tools/test-sql.mjs`: each entry of `--report`'s `files` gains `error`, the first line of the failure's message (`null`
when it passed). `gatherFailures` is unchanged and still holds every other field.

Tests first (`tools/test-acceptance-red.mjs`; `judge` on literal cases, and one end-to-end run of the check on a
fixture pack of node tests against `HEAD` in this repository):
- poison: a case that passes on the base, without `[holds]`, is red, by name;
- poison: a case that fails on `Cannot find module` (and one each for a missing export and a syntax error) counts as
  not red;
- a `[holds]` case that fails is red; one that passes is green;
- a timed-out case is not red;
- the end-to-end fixture: a stub throwing `not built` and its test pass the check; the same pack with its stub left out
  fails it on the missing module; the worktree is gone after both.

Add `node tools/test-acceptance-red.mjs` to `STEPS`, and `tools/check-acceptance-red.mjs` to `OUTSIDE_THE_BUILD`: it
needs a base ref, Postgres and a browser, it runs in `.github/workflows/acceptance.yml`, and
`tools/test-acceptance-red.mjs` drives it red in the build.

## Task 4: which packs a PR brings

Model: sonnet

Files: `tools/acceptance.mjs` (`packsFor`), `tools/test-acceptance-lay.mjs`.

`packsFor(changed, packs)` is pure. `changed` is `git diff --name-status <base>...HEAD`, and `packs` is every pack's
manifest. It returns `{ planned, laid, amended }`:
- `planned`: packs whose `manifest.json` the PR adds (a plan PR);
- `laid`: packs with a `test` target the PR adds (a build PR);
- `amended`: amendment files the PR adds, each with its pack.

`node tools/acceptance.mjs select --base <ref>` prints the three as JSON, for the workflow.

Tests first: a diff adding a manifest is `planned`; one adding a laid test is `laid`; one adding an amendment is
`amended`; a diff touching only a plan's prose is none of them; a diff that edits (`M`) an acceptance test without an
amendment is none of them here, because Task 2 refuses it.

## Task 5: the mutation gate

Model: sonnet

Files: `package.json` (devDependencies `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` at 10, script
`mutate`), `package-lock.json`, `tools/check-mutants.mjs` (new), `tools/test-mutants.mjs` (new),
`tools/fixtures/mutants/` (new), `tools/build.mjs` (`OUTSIDE_THE_BUILD`, and `STEPS` if it fits, below), `.gitignore`
(Stryker's `.stryker-tmp/` and `reports/mutation/`).

`node tools/check-mutants.mjs --base <ref> [--answers <file>]`, and `npm run mutate` as `node tools/check-mutants.mjs
--base origin/main`. Its pure parts are exported:
- `changedLines(diff)`: the added lines of a `git diff -U0 <ref>` as `{ file, ranges }`, kept only for `.ts`/`.tsx`
  files under `engine/`, `instances/`, `web/` and `supabase/functions/` that are not tests, stories or acceptance files.
- `testsReaching(file, testFiles, read)`: the test files whose relative imports reach `file`, transitively, split by
  runner: `.test.tsx` and anything vitest's config includes is vitest's, `.test.ts` is `node --test`'s.
- `survivors(report)`: from Stryker's JSON report (the mutation-testing-report schema), each mutant whose status is
  `Survived` or `NoCoverage`, as `path:line mutator`.
- `answers(text)`: the `path:line mutator: reason` lines under `## Equivalent mutants` in a PR description, refusing a
  line with no reason.

It then runs Stryker once for each runner that has files, with `mutate` set to `file:start-end` for each range. The
vitest run uses `@stryker-mutator/vitest-runner` with `coverageAnalysis: 'perTest'`. The node run uses the command
runner, whose command is `node --experimental-strip-types --test` on the files `testsReaching` found. It prints each
survivor with its answer or `unanswered`, and fails while any is unanswered. With no changed lines it prints that and
passes. An answer naming no survivor is printed as stale, and does not fail the run.

Tests first (`tools/test-mutants.mjs`; the pure parts on literals, then end to end on `tools/fixtures/mutants/`, a small
module with one strong `node --test` test and one weak one):
- `changedLines` keeps a changed engine line and drops a test, a story, an acceptance file and a markdown file;
- `testsReaching` follows an import two files deep, and splits `.test.ts` from `.test.tsx`;
- `answers` reads the heading's lines and refuses one with no reason;
- poison: the weak test leaves a survivor and the check is red, naming it;
- the same survivor answered is green; the strong test kills it, and the check is green with no answers.

Measure `test-mutants.mjs`'s time. Under 30 s on this machine, it goes in `STEPS` and in `SERIAL` (it spawns Stryker's
own workers). Over that, it runs in `.github/workflows/mutation.yml` before the check, and it goes in
`OUTSIDE_THE_BUILD` with its measured time as the reason. `tools/check-mutants.mjs` goes in `OUTSIDE_THE_BUILD`: it needs
a base ref and a PR's description, and it runs in `mutation.yml`.

## Task 6: the workflows

Model: sonnet

Files: `.github/workflows/acceptance.yml` (new), `.github/workflows/mutation.yml` (new), `tools/test-acceptance-red.mjs`
and `tools/test-mutants.mjs` (one assertion each on their workflow).

`acceptance.yml`: on `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`) with **no** `paths-ignore`,
and `workflow_dispatch`. It skips drafts as `build.yml` does. One job, with a Postgres service as `sql.yml` has and
Playwright's browser as `web.yml` installs it:
1. Fetch the base (`git fetch --no-tags origin "$GITHUB_BASE_REF"`), then run `node tools/acceptance.mjs select --base
   FETCH_HEAD`.
2. For `planned` packs, `node tools/check-acceptance-red.mjs --base FETCH_HEAD <packs>`.
3. For `laid` packs, the same against `$(git merge-base FETCH_HEAD HEAD)`.
4. For `amended`, print `acceptance amended` and each amendment's README line to the job summary, and pass. The PR waits
   on the owner by CLAUDE.md's Merging bullet (Task 7), not by a red job.
With nothing selected, the job prints that and passes.

`mutation.yml`: on `pull_request` (`opened`, `synchronize`, `reopened`, `ready_for_review`, `edited`), skipping drafts,
`paths-ignore: ['docs/**']`. It writes `github.event.pull_request.body` to a file through an environment variable (never
interpolated into the script), then runs `node tools/check-mutants.mjs --base <merge base> --answers <file>`.

The assertions: `test-acceptance-red.mjs` reads `acceptance.yml` and fails if it ignores `docs/plans/**`; `test-mutants.mjs`
reads `mutation.yml` and fails if `edited` is not among its types, or if the body is interpolated into a `run:` line.
Each is driven red once on an edited copy.

## Task 7: the rule and the skills

Model: sonnet

Files: `CLAUDE.md`, `docs/working-rules/built-means-the-plan-s-tests-pass.md` (new), `docs/working-rules/merging.md`,
`docs/working-rules/how-a-task-starts-here.md`, `.claude/skills/design-session/SKILL.md`,
`.claude/skills/build-session/SKILL.md`.

- `CLAUDE.md`, a new section after "A guard that has never been red is not known to work", headed "Built means the
  plan's tests pass", whose bold sentence is: **A plan's acceptance tests are written before the code, and the build
  never edits them; a test the build finds wrong is an amendment the owner merges.** Its prose says: the design session
  settles each task's boundary and spec with the owner, and a separate test-writer writes the acceptance tests and the
  stubs they import into a pack beside the plan, testing only through the boundary and mocking nothing in the repository; a case fails before the
  build unless it is marked `[holds]`; `tools/check-acceptance.mjs` holds each laid test to its pack or its newest
  amendment for good; `.github/workflows/acceptance.yml` proves the pack red on its base; a visual task says
  `Acceptance: by eye:` and what the owner checks; the builder's own tests are written first as before, and
  `tools/check-mutants.mjs` holds every line a PR changes to a test that notices it changing, or to an answer saying why
  no test can.
- "How a task starts here": "each step tests first, with its red run" becomes the plan's acceptance tests written by the
  design session and laid in by the build, and the builder's own tests first with their red run.
- The Merging bullet gains: a PR that adds an acceptance amendment waits on the owner.
- `docs/working-rules/built-means-the-plan-s-tests-pass.md`: the Fan Site drift (the pit test that became "none six
  wide", from `docs/plans/2026-12-07-fan-site-banner-plan.md`'s plan gaps, in #1484), and the owner's words from this
  design's section 1. `merging.md` and `how-a-task-starts-here.md` each gain a dated paragraph saying what changed and
  why, pointing at this design.
- The design-session skill's "What it writes": each task's `Boundary:` line and `Spec:` block, settled with the owner;
  a bug fix's reproduction through the boundary where the bug is seen; the `Acceptance:` line on every task; then the
  test-writer, a fresh Sonnet subagent briefed with the plan's `Boundary:` lines and `Spec:` blocks alone, the
  boundary's files as they stand on main, `[holds]`, the boundary check's rules and the pack's shape, and asked to
  report every case the spec does not decide. Those cases go to the owner and back into the spec, never into a guess.
  The design session then reads the tests against the spec, shows the red run by laying the pack in a scratch worktree
  with `tools/check-acceptance-red.mjs`, and commits the pack with the plan.
- The build-session skill: lay the pack in as the first commit; never edit an acceptance test, write an amendment
  instead and list it in the PR under `Acceptance amendments`; run `npm run mutate` before marking ready and answer each
  survivor; the final review's charter item 1 reads the acceptance job's run and each `## Equivalent mutants` line, and
  breaks code by hand only for SQL, which mutation testing does not reach.

Tests first: `node tools/check-working-rules.mjs` and `node tools/check-doc-references.mjs` are red with the section added
and no record (the red run), then green with it.

## Review focus

- The boundary check cannot be stepped around: an import through a re-export barrel that is itself a boundary module,
  a path alias, or a `require` each resolves to the module it really loads.

- The freeze has no way around it: a renamed or moved acceptance file, a test deleted outright, or a `[holds]` mark
  added to a case to make the base run green, each passes no check unnoticed.
- `judge` reads the runners' real reports: each runner's actual output for a missing import is classified as not red,
  shown on a real run and not only a literal.
- The acceptance job removes its worktree and leaves nothing behind on a failure, a timeout or a cancelled run.
- The PR description reaches `check-mutants.mjs` without ever being run as shell.
- Mutation testing's time on a busy PR: a change touching a module that many test files reach runs each mutant against
  all of them. Say what the worst PR of the last month would cost, and what bounds it.
- `ACCEPTANCE_FROM` leaves every plan before it alone, and refuses the first plan after it that lacks the line.
