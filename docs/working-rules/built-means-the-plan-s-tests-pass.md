# Built means the plan's tests pass

Incident. The Fan Site banner build (#1484) changed the plan's own tests while it built. The test "no pit wider than 3"
became "none six wide" once the physics turned out differently, a column test was rewritten, and the start position
moved. Each was recorded honestly as a plan gap (`docs/plans/2026-12-07-fan-site-banner-plan.md`, its plan gaps), and
none was approved before the build went on. Recent builds recorded 10 to 12 plan gaps each (#1482, #1468). A red run
proves a test can fail, not that it checks what the plan meant, and when one hand writes the test and the code nothing
independent checks either.

The owner's words. "the main benefit is that we know exactly what 'built' means before any implementation is written."
(design section 1, `docs/plans/2026-12-09-acceptance-tests-design.md`).

Incident. Shaped on 2026-12-09, after the plan PR was opened. The owner brought a second opinion that found a flaw in
the first draft: tests written before the code, against whatever the plan stubbed, lock in the planner's guesses about
helpers and internals and verify how the code works instead of what it produces. The owner accepted its changes: each
task names a boundary, the tests reach only the boundary and mock nothing in the repository, and a separate test-writer
writes them from the spec (design section 2.1).

Incident. Narrowed on 2026-12-10, in PR #1511. Mutation testing first ran each changed file against every test that
reached it through any chain of imports. A shared UI file reached by most of the suite took 20 to 36 minutes to run its
first test pass. The owner chose to run each changed file against the tests that import it directly, plus every test the
PR adds or changes: each changed line gets a test close to it.

Incident. Narrowed again on 2026-12-13. From 2026-12-11 16:55 to 2026-12-12 22:38 UTC the Mutation workflow ran a check
on 17 PRs and failed 57 times: the vitest dry run past its 12-minute cap on #1575, #1606, #1552 and #1591 (nearly every
failure before #1620 merged on 2026-12-12 at 09:15 UTC), a run over the estimate's limit of 40 minutes (#1552 at 53.5
minutes before #1620, #1591 at 220.1 after it), a timing race in `web/src/App.test.tsx` that failed only inside
Stryker's run (7 runs of #1645), and survivors with no answer or a malformed `## Equivalent mutants`. #1620 ended the
dry-run timeouts and exposed the price: #1606 was estimated at 2,342.7 minutes, #1552 at 1,657 and #1591 at 220. The
owner merged #1575, #1606 and #1552 with the check red, and #1591 waited. The rule's "every line" had no incident of its
own: mutation testing stood in for what the final reviewer did by hand, breaking a few lines in a scratch copy and
watching a test go red, which was a spot check. The acceptance-tests design made it a proof of every line, and every
change to the check since was about affording that one decision (`docs/plans/2026-12-13-mutation-sample-design.md`,
section 2). The rule now holds a sample of the lines a PR changes, one mutant on each and at most 50 for a
PR, module-level strings excepted.

The owner's words. "The discrepancies I am seeing can be up to thousands of minutes against budgets of a couple hours or
so. Even a couple hours seems like a very long time for something that runs on every PR. A job of 2000+ hours is
rejected because the idea is sort of fundamentally absurd. I'm wondering where the logic that we need to do that comes
from." (design section 1, `docs/plans/2026-12-13-mutation-sample-design.md`).
