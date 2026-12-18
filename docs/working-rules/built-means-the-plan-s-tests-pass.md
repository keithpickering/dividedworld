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

Incident. Narrowed again on 2026-12-15, after #1677. The built check (main at 380a6ce) was run on #1606's head (7ffe246)
against its base (1ccf1d49), on 4 cores and 15.7 GB, with the limit raised to 120 minutes and once more with Stryker's
`ignoreStatic` (`docs/plans/2026-12-15-mutation-pick-cost-design.md`, section 1). 50 lines were picked in 8 files, which
bring 188 vitest test files and 15 node test files. As built the run took 41.9 minutes (vitest group 2 of 4 alone 40.7) at a peak of 11.4 GB in use; with `ignoreStatic` it
took 18.1 minutes at 8.0 GB. Each group's first pass took 7.2, 10.9, 5.1 and 9.9 minutes as built and 7.5, 10.7, 5.4 and
9.5 with it; each group's whole run took 23.5 to 40.7 minutes as built and 7.7 to 16.8 with it; the node run took 1.1
minutes in both. Static mutants, 20 or 21 of each group's 73, took 92 to 99% of the mutant time, and the first pass over
the union of every picked file's importers took about 60% of what was left.

The owner's words. "Merge it as is and design the per-mutant cost follow-up" (the answer to #1677). Two decisions
followed. A pick that runs only as its file loads is held to no test, as module-level strings already were. The check
runs at most 120 vitest test files and 40 node test files, each file's nearest importers first, so a pick a far-off
importer alone would kill now survives and is killed by a nearer test or answered.

Incident. Extended on 2026-12-18, in the design session for smaller PRs
(`docs/plans/2026-12-18-smaller-prs-design.md`, sections 1 and 2). Five PRs ran the mutation check past its 30-minute
cap and were merged red by the owner: #1784, #1816, #1847, #1875 and #1892. A hub file brought a suite of tests, a
sweep counted as a nearest test (#1853), and the node half started last and never ran. A plan now marks the PRs it
lands in, one build session builds each, and the build of a PR lays only its own tasks' tests, proved red on its merge
base. The mutation check holds a hub file to its nearest few tests, never a sweep, leaves the dev and test doubles out,
deals its sample across files and starts the node half with the others. A pick the cap leaves untested is reported so,
and the build splits its PR along the plan's tasks; only a one-task PR that still runs past the cap is the owner's
question.

The owner's words. "maybe we just need to trend toward smaller PRs if we keep running into this. Plans are split up into
tasks already, so we could just start merging partial features behind feature flags." (the owner, in #1853) and "One idea
I had was feature flags + PRs for every task (or a few tasks) instead of one giant one." (the owner, 2026-12-18). The
session's ten recommendations were all accepted.
