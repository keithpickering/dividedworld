Record, written 2026-12-09.

# Built means the plan's tests pass: acceptance packs, red on base, and mutation testing

This design was made with the owner in a design session. Each decision below is the owner's answer to a question put
to them, unless it is marked as the session's own choice, which the owner confirmed with the whole design. The plan is
`docs/plans/2026-12-09-acceptance-tests-plan.md`.

## 1. Why

The development loop is strict about process: each task's tests are written first, the red run is recorded, checks
are driven red on poisons, two reviewers read each task, and a final review reads the branch at a pinned head. It is not
strict about what "built" means. A plan describes its tests in prose. The implementer writes them, interprets them, and
can change them. In the Fan Site banner build (#1484, `docs/plans/2026-12-07-fan-site-banner-plan.md`, its plan gaps),
the test "no pit wider than 3" became "none six wide" once the physics turned out differently, a column test was
rewritten, and the start position moved. Each was honestly recorded as a plan gap, and none was approved before the
build went on. Recent builds recorded 10 to 12 plan gaps each (#1482, #1468).

A red run proves a test can fail. It does not prove the test checks what the plan meant, and when the same hand writes
the test and the code, nothing independent ever checks that. The owner: "the main benefit is that we know exactly what
'built' means before any implementation is written."

Three changes follow, the session's items 1 to 3:

1. Each task's **acceptance tests** are written before the build, from a spec the owner settles, through the task's
   public boundary, and the build never edits them without the owner.
2. CI proves those tests are **red on the base** the build starts from, failing on their assertions.
3. **Mutation testing** of the lines a PR changes proves the tests have teeth against the real implementation, which the
   planner could not see.

A fourth item from the same review, a merge gate that holds every PR to the loop, and a fifth, counting plan gaps, are
not part of this design.

## 2. Who writes the tests

**Decided: the design session writes the acceptance tests themselves, not criteria in prose.** Weighed:

- *Criteria in a structured format, tests by the implementer, tied by id.* Cheaper for the design session, but the
  implementer still decides what each criterion's test asserts.
- *Keep prose and make any change a stop.* No new format, and nothing mechanical sees a change.

What this costs, and how the design meets it:

- **A test written before its code cannot import that code.** A failure on a missing module is not a red run (the final
  review's charter, item 1). So the pack also holds **stubs**: the types and functions the tests import, each function
  throwing `not built`. The tests then typecheck and fail on their assertions or on the stub's error.
- **The plan will sometimes be wrong.** That is section 4.
- **The planner cannot test everything.** Internals and markup the design does not decide are the builder's. So tests
  come in two tiers: **acceptance tests**, frozen, from the plan; and **the builder's own tests**, which keep today's
  practice (written first, red run recorded) and are held to account by mutation testing (section 6).

### 2.1 Tests through the boundary only

After the plan PR was opened, the owner brought a second opinion (a Gemini conversation, "Should Unit Tests Be
Prewritten in an Agentic SWE Plan Doc?"). It agreed the builder must never grade its own work, and that immutability,
an amendment path and supplemental builder tests are right. It found the flaw in the first draft: tests written before
the code against whatever the plan stubbed lock in the planner's guesses about helpers, internal types and mocks, so
they verify how the code works and not what it produces. The owner accepted all four of its changes:

- **Each task names its boundary.** A `Boundary:` line names the modules a task's acceptance tests may reach, and a
  `Spec:` block fixes what is public there: signatures, a table of inputs and outputs, invariants and error states. A
  boundary is a module a caller outside the task uses: an engine interface, an exported rule, a SQL function, an Edge
  Function's payload, a screen as a reader uses it. A pure function or state machine with a fixed signature (a parser,
  a level generator, a reducer) may be its own boundary.
- **A check holds acceptance tests to the boundary** (section 3): they import only boundary modules and packages, and
  mock nothing in the repository. Time, randomness and the network may be faked.
- **A separate test-writer writes the pack.** The design session settles the spec with the owner, then briefs a fresh
  subagent with the spec alone and the boundary's files on the base. It writes the tests and stubs and reports any case
  the spec does not decide, which goes back to the owner, not into a guess. The pack goes into the plan PR, so the owner
  approves the tests before any build, written from the spec and not from the designer's picture of the code.
- **A bug fix carries a failing reproduction** as its acceptance test, through the boundary where the bug is seen.

Weighed and not taken: criteria in prose with the builder writing the tests, tagged by id. The session had suggested it
as a middle ground; it hands the builder its own grading again, which both opinions said to avoid.

## 3. The acceptance pack

**Decided: tests and stubs live in a pack beside the plan, and the build lays them in.** Weighed:

- *On main at their real paths, marked expected-to-fail.* Needs an expected-fail marker in each of four runners, and
  main carries stubs for features not yet built.
- *Only on the plan's unmerged branch, the build branching from it.* The owner's merge of the plan no longer carries
  the tests, and plans could not be built side by side from main.

The pack is `docs/plans/<date>-<slug>-acceptance/`, holding:

- `manifest.json`: the plan's path; `boundary`, each task's boundary modules (stub targets, or modules that exist on
  the base); and one entry per file with its `source` (in the pack), its `target` (where it is laid), its `task`, and its
  `kind`: `test`, `stub` (a whole new file) or `stub-patch` (a unified diff applied to a file that exists).
- the test files and the stubs, under `files/`, at their target paths.
- `amendments/`, empty until a build needs one (section 4).

**The session's choice: an acceptance test is always a whole new file**, named so the existing runners already pick it
up and nothing else is: `*.acceptance.test.ts` (node), `*.acceptance.test.tsx` (vitest), `e2e/*.acceptance.spec.ts`
(Playwright), `supabase/tests/NNNN-*.acceptance.sql` (the SQL suite). Freezing a whole file never reaches inside a file
the builder also edits.

**The session's choice: every test case fails before the build, unless its name holds `[holds]`.** Some cases guard
what already works and must keep working ("a theme without a toy mounts nothing"). The plan marks them, so the plan,
not the run, says which cases are guards. A `[holds]` case must pass on the base.

**Every task carries an `Acceptance:` line.** It names the task's acceptance test files, or it reads
`Acceptance: by eye: <what the owner checks, and the stories or pages that show it>`. A visual task (a theme redraw, a
new drawing) is judged by a person, and the plan says so rather than pretending a test settles it. The owner chose
this over a pixel baseline, which cannot exist before the drawing does, and over leaving it to the design session case
by case. A check refuses a task with neither, in every plan dated on or after the day this design is built. A task
with acceptance tests also carries its `Boundary:` line and `Spec:` block (section 2.1).

**The boundary check.** `check-acceptance.mjs` reads each acceptance test in TypeScript and refuses, by line: an import of
a repository module that is not its task's boundary and is not a shared test helper the check names (the SQL fixtures'
`tests.*`, `web/test-setup.ts`); and any module mock (`vi.mock`, `vi.doMock`, `mock.module`) of a repository path. Faked
timers, a seeded `random` passed in, and a stubbed `fetch` are allowed. An e2e acceptance test reaches the app through
the browser and a SQL one through its functions, so the import rule does not apply to them; the mock rule does.

`tools/acceptance.mjs lay <pack>` is the build's first step. It copies each `test` and `stub`, refusing a target that
already exists, and applies each `stub-patch` with `git apply`, refusing one that does not apply cleanly.

## 4. Frozen, and amended only through the owner

**Decided: a build that finds an acceptance test wrong writes an amendment and goes on; the PR waits on the owner to
merge.** Weighed:

- *Stop the task and ask now.* The tightest control, but a build with ten amendments waits on ten answers.
- *A reviewer approves minor amendments.* Sorting minor from major is the same judgment that drifted before.

An amendment is `amendments/<NN>-<test file's name>`, the whole new text of that test, beside a line in
`amendments/README.md` that names it, its task and its reason. `check-acceptance.mjs`, a build step, holds every laid
acceptance test byte-identical to its pack's source, or to the newest amendment for it.

**The session's choice: the freeze is permanent.** A later PR that changes an acceptance test (a refactor that renames
what it imports) writes an amendment too. Weakening an acceptance test can then never pass quietly.

A PR that adds an amendment is marked: CI's acceptance job prints `acceptance amended` with the list, and the PR waits
on the owner. CLAUDE.md's Merging permission gains that exception (section 7). The owner reads every amendment of a
build together, at merge.

## 5. Red on base

**Decided: CI proves the acceptance tests are red on the base, and only the acceptance tests.** Weighed:

- *The builder's tests too.* A refactor's test, or one that pins behavior that already exists, passes on its base
  legitimately and would need an exemption list. Mutation testing holds those tests to account instead.
- *No CI job, trusting the design session's recorded run.* The red run stays a claim in prose.

`tools/acceptance-red.mjs --base <ref> <pack>` checks out `<ref>` in a scratch worktree, lays the pack there, runs the
type check, then runs each acceptance file with its own runner and reads each case's result. It fails unless every case
whose name lacks `[holds]` failed, and every `[holds]` case passed. A case that failed on a missing module or export, a
syntax error, or a timeout counts as not red: the stubs exist so that never happens.

It runs in a new workflow, `.github/workflows/acceptance.yml`, which, unlike Build, runs on `docs/plans/**` too:

- **On a plan PR**, for each pack the PR adds, it runs against the PR's base. The design session's red run becomes a
  CI result.
- **On a build PR**, for each pack whose tests the PR lays, it runs against the merge base. The Build, Web and SQL
  workflows prove the same tests green on the head.

## 6. Mutation testing

**Decided: Stryker, on TypeScript only, on the lines a PR changes.** Weighed:

- *Stryker plus an in-house mutator for SQL.* Most of the game's rules are SQL, but the mutator is a new tool with its
  own self-tests. **Recorded as open** for a later design.
- *An in-house mutator for everything.* It reinvents what Stryker does well for TypeScript.

`tools/mutate.mjs --base <ref>` reads `git diff <ref>` for changed lines in non-test TypeScript under `engine/`,
`instances/`, `web/` and `supabase/functions/`, and runs Stryker 10 with `mutate` set to those line ranges:

- Files whose tests are vitest's run with `@stryker-mutator/vitest-runner`, with per-test coverage.
- Files whose tests are `node --test` files run with Stryker's command runner. Its command runs only the test files
  whose relative imports reach the changed module.

**Decided: every survivor is answered; there is no score.** Weighed: a score floor (a fixed number lets one survivor that
matters pass while another PR fails on harmless ones), and a report with no gate (back to a reviewer's judgment). A
surviving mutant is killed by a new test, or listed in the PR description under `## Equivalent mutants`, one line each,
`path:line mutator: reason`, where the change cannot alter behavior. `.github/workflows/mutation.yml` runs on ready PRs
and again when the description is edited, and fails while any survivor is unanswered. The final review reads each
equivalent-mutant claim.

The build session runs `npm run mutate` before it marks a PR ready. The final review's charter item 1 then reads the
acceptance job's red run and the survivors' answers, instead of breaking code by hand in a scratch copy.

## 7. The rule, and the skills

**Decided: a new section in CLAUDE.md** rather than only rewording what is there, so the incident has its record:

> **Built means the plan's tests pass. A plan's acceptance tests are written before the code, and the build never
> edits them; a test the build finds wrong is an amendment the owner merges.**

Its record, `docs/working-rules/built-means-the-plan-s-tests-pass.md`, tells the Fan Site drift and quotes the owner.
"How a task starts here" is reworded: the design session settles each task's boundary and spec, a test-writer writes
the acceptance tests from them, and the build lays them in. The Merging bullet gains the exception for a PR that adds an
amendment. The design-session skill gains the boundary and spec, the test-writer's brief, the pack, the stubs, the
`Acceptance:` line, the bug fix's reproduction and the red run. The build-session skill gains laying in, the freeze, amendments, `npm run mutate`,
`Equivalent mutants`, and charter item 1's new reading.

The PR that builds this changes CLAUDE.md, so it waits on the owner.

## 8. Open

1. A SQL mutator (section 6).
2. Building independent tasks in parallel. The pack makes it possible, since every task's definition of done exists
   before any is built; the build skill still builds one task at a time.
3. Bootstrapping. This design's own plan is written before the pack exists, so its tests are described in prose and
   built the old way. The first plan written after it is built is the first with a pack.
4. Whether e2e acceptance tests on the base are worth their CI time. They run in this design; if the acceptance job
   proves slow, the owner decides.
