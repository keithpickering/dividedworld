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
