# A half-built feature is dark

Incident. Five PRs were merged with the mutation check red because it ran past its 30-minute cap: #1784 (the debut
band, issue #1810), #1816 (the play landing), #1847 (the sweep settle), #1875 (card info) and #1892 (the move band). Each was
hand-checked by the owner, and their "Mutation" sections show one cause in three shapes: a hub file that brings a
suite of tests (`Thread.tsx` brought 16, `engine/ui/data/fake.ts` about 80), a sweep that counts as a nearest test (the
903-story `web/a11y.test.tsx`, #1853), and a node half that starts last and so never ran on a capped PR (#1892's ten
node "survivors"). The remedy the build-session skill named, "split the PR or merge it red", was an owner question each
time, and the owner always chose to merge red. A PR that big was big because a plan's tasks landed together: a task
could not merge alone, since main deploys daily and a half-built feature would reach dw.gripe
(`docs/plans/2026-12-18-smaller-prs-design.md`, sections 1 and 2).

The owner's words. In #1853 the owner pointed the other way: "maybe we just need to trend toward smaller PRs if we keep
running into this. Plans are split up into tasks already, so we could just start merging partial features behind
feature flags." On 2026-12-18: "One idea I had was feature flags + PRs for every task (or a few tasks) instead of one
giant one."

Incident. Settled on 2026-12-18, in the design session for smaller PRs. The owner first answered the session's ten
questions with every recommendation but the flags. The session then asked whether, without flags, a PR with a by-eye
check should wait on the owner's look, since every merged PR reaches dw.gripe in the next daily release, and the owner
took the flags back in. So the flags are build-time only: lit in tests, stories, the dev server and the e2e build, and
dark in every deployed build. An instance's admins cannot light one on a running instance, which the owner left for a
design of its own once the game has real users.

The owner's words. "Go with all the recommendations. We can skip feature flags for now but let's leave the idea open,
when we have real users it could become useful for other reasons." Then: "if the recommendations were made around the
idea of including flags, then we can go ahead and include them anyway. The case you mention is reason enough to have
them".

Incident. Extended on 2026-12-30. Asked about the rules for a game with players, the owner wanted flags used for timing
too. A lifting PR held until the owner's word does that with what is already built, to the nearest release. Lighting a
flag at a set minute on a running instance is still a design of its own.

The owner's words. "Yes sounds good. Prod nightlies can continue to work, but we may wish to use feature flags more
strategically in some cases, e.g. dropping a card at a certain time." (the owner, 2026-12-30).
