# Amendments

01 engine/rules/duel.acceptance.test.ts (Task 1): the staff loop plan (`docs/plans/2026-12-21-staff-loop-plan.md`, PR 3, #2224), merged after this test was laid, makes `pool.backoff` required in `instanceProblems`, so the test's written-out instance gains `backoff: { keep: 0.5 }` in its `pool` (Divided World's own value). Without it the `[holds]` case fails on main (#2313). No assertion changes.
02 engine/rules/duel-copy.acceptance.test.ts (Task 5): likewise, the test's written-out instance gains `backoff: { keep: 0.5 }` in its `pool`; without it the `[holds]` case fails when the test is laid. The test is not laid yet: the build of PR 5 lays it and then copies this amendment over it. No assertion changes.
