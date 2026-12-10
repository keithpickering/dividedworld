Record, written 2026-12-10.

# The build wait: plan

The design is `docs/plans/2026-12-10-build-wait-design.md`. Read it first, all of it. Built in one PR from `main`.

No test is loosened, skipped or deleted, and no assertion's meaning changes. No migration, and no deployed database,
bucket or connector is touched. CLAUDE.md is not changed. Every task is test first, and its red run is recorded in the
PR. This build runs under the skill as it stands when it starts: Task 5 changes the rule for the sessions after it.

## Task 1: `tools/test-sql-refusal.mjs` reads each recorded call once

Model: sonnet

Files: `tools/test-sql-refusal.mjs` only. `tools/test-sql.mjs` is not changed.

- Record the file's time alone before any change (`time node tools/test-sql-refusal.mjs`), for the PR.
- `read(state, status, out)` (about line 143) returns `records` as now and, beside it, an index built in one pass:
  for each record its database (`dbOf`), its body (`bodyOf`), and whether it is a file call (`isFile`), a clone made
  (`createdClone`) or a database dropped (`droppedDb`); and a map from each database to the positions of its calls.
  `dbOf`, `bodyOf`, `isFile`, `createdClone` and `droppedDb` keep their meaning and are computed once a record.
- The checks under "the template and a clone for each file" (about lines 290 to 365) ask the index: `cloneMade`,
  `settingsText`, `firstConnection`, `settingsOn`, `afterOf`, `lastUse`, `dropAt` and the "dropped only once" count
  each walk a database's own calls, never every record for every clone. Any other check that walks `records` inside
  a loop over clones or files is moved the same way.
- The allowed-URL case (`suite('postgres://postgres:pg@localhost:5432/postgres')`, about line 84): `suite` takes an
  optional file pattern, and this case passes the first assertion file's name. The ten refused cases are unchanged.
- Every check's name and count stay: the run ends `sql-refusal: 221 passed, 0 failed`, or the number main has then.

Tests first. This file is a self-test, so its red runs are its poisons. Before the change, and again after it, apply
each of these to `tools/test-sql.mjs` in a scratch copy of the tree, run the file, and record the failing check's
name; the same check must fail both times:
1. a clone's settings given after its first connection (move the `alter database … set` lines of `cloneSql` into a
   later call);
2. the after-file read made twice on one clone;
3. a clone never dropped (remove the drop for a passing file);
4. `session_preload_libraries` set on the template and not on the clone.

Record the file's time alone after the change. Done when it is under 200 s on the session's container and the four
poisons fail as before.

## Task 2: the e2e budget's hard line

Model: sonnet

Files: `tools/e2e-cost.mjs`, `tools/check-e2e-cost.mjs`, `tools/test-e2e-cost.mjs`.

- `tools/e2e-cost.mjs` exports `HARD_MINUTES = 20` beside `BUDGET_MINUTES`, with a comment: the budget is where a
  shard is asked for, the hard line is where the build fails, and it sits under the 25-minute `globalTimeout` of
  `playwright.config.ts`.
- `problems()` in `tools/check-e2e-cost.mjs` (about line 66): when the busiest shard's estimate is over
  `HARD_MINUTES` it adds a problem, `the busiest e2e shard is estimated at <x> min, over the hard line of 20: add a
  shard number to the e2e matrix in .github/workflows/web.yml`. Between the budget and the hard line the report's
  `over budget` line is unchanged and nothing fails. The file's header comment says so in place of "Neither one
  fails the build".
- Tests first, in `tools/test-e2e-cost.mjs`, beside the report cases (about line 243): an estimate of 21 minutes is a
  problem that names the hard line; 19 minutes is no problem and keeps the `over budget` line; 14 minutes has neither.
  Red run: the 21-minute case, before the change.

## Task 3: ten shards, and prices from the latest release

Model: inline

Files: `.github/workflows/web.yml`, `e2e/cost.json`.

- Refresh the prices from the latest green Release run's timings. List that run's artifacts
  (`gh api repos/keithpickering/dividedworld/actions/runs/<run>/artifacts`), download every `e2e-timings-<k>` zip
  (`gh api repos/keithpickering/dividedworld/actions/artifacts/<id>/zip`) into one directory, each unzipped to a folder
  of its own name, and run `node tools/e2e-cost.mjs --refresh <dir> --run <run>`. The tool refuses unless every shard
  is there and names one commit. Record `node tools/check-e2e-cost.mjs`'s report before and after.
- `web.yml`: the matrix is `shard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]`. The sizing comment above it gains the
  measurement of 2026-12-10 (design, sections 1 and 4) and says the prices are refreshed nightly by release.yml's
  `prices` job. `tools/check-release-workflows.mjs`'s R9 already holds the list to 1 to n.
- Done when the check's report puts the busiest of ten shards under 15 minutes with the refreshed prices. If it does
  not, stop and tell the owner the figure; do not add shards past ten.

## Task 4: the release's `prices` job

Model: sonnet

Files: `.github/workflows/release.yml`, `tools/check-release-workflows.mjs`, `tools/test-release-workflows.mjs`.

The job, after `web` and beside `schema`:

- `needs: [candidate, web]`, the same `if:` as `promote` (`needs.candidate.outputs.same != 'true'`),
  `runs-on: ubuntu-latest`, `timeout-minutes: 10`, `permissions` exactly `{ contents: write, issues: write }`, no
  `environment`, and no secret but `github.token`.
- Steps: check out `main` (not the candidate: the commit lands on main's head); Node 22 with the npm cache;
  `npm ci --no-audit --no-fund` (the check lists the suite through Playwright's CLI, which needs no browser);
  `actions/download-artifact@v4` with `pattern: e2e-timings-*` into a directory, one folder an artifact;
  `node tools/e2e-cost.mjs --refresh <dir> --run "$RUN_ID"`, the run id through `env:`.
- Then one step that commits and pushes. If `git diff --quiet e2e/cost.json`, it says so in the step summary and
  ends. Otherwise it commits as `github-actions[bot]` with the subject `e2e prices from release run <id>` and runs
  exactly `git push origin HEAD:refs/heads/main`. On a rejected push it fetches main, resets to it, runs the refresh
  again, commits and pushes once more; a second rejection writes "main moved twice; tomorrow's release refreshes the
  prices" to the summary and exits 0. A refresh the tool refuses exits non-zero: the job is red and the release is
  not held.
- A last step runs `node tools/check-e2e-cost.mjs` on the refreshed file. When its output holds the `over budget`
  line, it files an issue titled exactly `e2e: the busiest shard is over budget; add a shard`, with the report's
  lines as its body, through `gh api` with `GH_TOKEN: ${{ github.token }}`, unless an open issue has that title.
- `promote` and every backend job do not need `prices`. `report`'s `needs` and its `RESULTS` gain `prices`, so the
  summary names it; `report` already runs on `always()`.

The check. `tools/check-release-workflows.mjs` gains R18, and R3's "only promote pushes" admits `prices`:

- R3: the stray-push list leaves out `prices` as well as `promote`.
- R18: `prices` exists; needs `candidate` and `web`; no job needs `prices` but `report`; its `permissions` are
  exactly `{ contents: write, issues: write }`; it names no `environment`; its only secret expression is
  `github.token`; every `git push` line in it is exactly `git push origin HEAD:refs/heads/main` (so no force, no `+`,
  no delete, no other ref); its checkout's `ref` is `main`; it has no `continue-on-error`; and no other workflow, and
  no other job of release.yml, pushes to `refs/heads/main`. The header comment gains R18 in the style of R17.

Tests first, in `tools/test-release-workflows.mjs`, each a planted defect that must be named by its rule: the job
missing; `promote` needing `prices`; `schema` needing `prices`; permissions widened to `pull-requests: write`;
permissions dropped; an `environment: production`; a secret named in a step; `git push --force origin
HEAD:refs/heads/main`; a `+HEAD:refs/heads/main` refspec; a push to `refs/heads/production` from `prices`; a push to
main from `promote`; a push to main from build.yml; the checkout's ref the candidate's SHA; `continue-on-error` on
the push step. And one green: the real release.yml passes. Red run: each planted defect before R18 exists.

## Task 5: the build-session skill

Model: inline

File: `.claude/skills/build-session/SKILL.md`. Three replacements, the words exact.

1. Under "Working", the bullet that begins "During tasks, run only the tests for the code changed." becomes:

   > - During tasks, run only the tests for the code changed. Once after all tasks, and again on any head after the
   >   final review, run `npm run build -- --without-ui`: the type check and every step but the unit tests, the list
   >   CI's `build` job runs, in about five minutes. The full build is CI's. It runs the unit tests in shards, the SQL
   >   suite, the rehearsal and the e2e flows on every push to a ready PR, so a session never runs `npm run build`
   >   whole to wait on what CI is already running (`docs/plans/2026-12-10-build-wait-design.md`).

2. In "Review, inside this session", step 4: "gets a **delta review** and a full build on the new head" becomes
   "gets a **delta review**, and CI green on the new head".

3. Under "The PR", the paragraph's sentences from "**Mark it ready before the final review**" to "never a foreground
   `sleep`." become:

   > **Mark it ready before the final review**, once `npm run build -- --without-ui` is green and the description
   > holds everything but the final review, so CI runs on the head the review will read. Then subscribe to the PR's
   > events (`subscribe_pr_activity`), leave one check-in 40 minutes out in case an event is lost, and end the turn:
   > nothing polls and nothing sleeps. A failed job wakes the session: read that job's log, find the root cause, fix
   > it tests first and push, which starts CI again on the new head. A job cancelled at its time limit with no test
   > failed is re-run alone, once (`rerun-failed-jobs`); a second cancellation is filed as an issue. When every job is
   > green on the head, the final review starts. A session with no PR events (a terminal on the owner's machine)
   > waits with a background until-loop whose timeout is written out, never a foreground `sleep`.

Run `node tools/check-doc-references.mjs` and `node tools/check-working-rules.mjs`; both stay green.

## The PR

Records: the time of `tools/test-sql-refusal.mjs` alone before and after, Task 1's four poisons each failing the same
check before and after, Task 2's and Task 4's red runs, `check-e2e-cost`'s report before and after the refresh, and
CI's job times on the PR's own green run beside the table in the design's section 1.

## Review focus

- Task 1's index must not let a check pass that failed before: a record with no database, or two clones whose names
  share a prefix, read through a map keyed by name.
- The `prices` job writes to main from a workflow. What it can push is one file's commit, fast-forward only; R18's
  planted defects are the proof, and the reviewer reads the job for a path they do not cover (a second `run:` line
  that pushes through a variable, an action that pushes).
- A push by `github.token` starts no workflow, so `migration-order.yml` does not run on the prices commit. It changes
  no migration; the reviewer confirms the job can stage nothing but `e2e/cost.json`.
- A refresh on main's head with timings from the candidate: tests added to main since the candidate are priced by
  fallback, and entries for tests main has dropped are harmless to `check-e2e-cost`. The reviewer confirms both from
  `refresh()` and `manifestProblems()`.
- The issue the job files: one open issue at most, whatever the number of nights over budget.
- The skill's new wait: a session whose green event is lost still reaches the final review, by the check-in.
