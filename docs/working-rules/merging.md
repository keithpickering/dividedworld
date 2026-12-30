# Merging

Incident. On 2026-10-30 a planning session was dispatching build sessions through the glass build plan
(`docs/plans/2026-10-30-glass-build-plan.md`), and every part's PR waited on the owner to merge it before the next
part could start from main. The owner, in that session: "To clarify in case you need explicit permission, I will allow
you to merge these PRs as they come in. The app is not deployed anywhere so there is no risk involved." The
permission is held to what the owner gave it for: build and plan PRs while nothing is deployed. A change to the rules
themselves stays the owner's to merge.

Incident. Rewritten on 2026-11-22. A test instance of Divided World had been deployed for some time, so the bullet's
condition "while no instance is deployed" was already false while merges went on under it. The coordinating session
asked whether to keep merging or to hold each merge. The condition is now players, not deployment, and it ends where
"Nobody is waiting on a hotfix" ends: when the owner says the game has players. Merging changes no deployed database,
so the bullet says that a migration reaches an instance only on the owner's go-ahead. The owner's own PRs are included
because the owner had been asking for them to be merged by name (#916, #981).

The owner's words. "We do have an instance deployed albeit only as a test. Claude.md is a bit outdated there" and "You
can go ahead and rewrite the rule and put it up as a PR, treat it as standing permission for the time being" (the
owner, 2026-11-22).

Incident. Narrowed on 2026-11-28. The bullet held back "a PR that turns on a rule the owner was asked about". The ban
stamp's final review (#1284) asked the owner how "A response never proves a private fact" applied to the HUD's
device storage after sign-out (#1293). The owner answered, the build carried the answer, and the coordinating session
merged the PR once it was green. The builder then noted that the PR turned on a rule the owner had been asked about.
The clause had been written for the other kind of question, the one "A rule that fights the product is asked about,
not obeyed into a worse product" files, where the rule itself is in doubt and the work waits until the answer is
written into the rule. A question about applying a rule in one case leaves the rule as it stands, and once its answer
is recorded the PR that builds it is like any other.

The owner's words. "No worries, I think your behavior was more justified than the rule itself. We can probably adjust
that rule slightly." and "Yes, open the PR with that wording, thanks." (the owner, 2026-11-28).

Incident. Extended on 2026-12-10. A plan's acceptance tests are frozen once laid, and a test the build finds wrong
becomes an amendment, or an empty one that removes it. Nothing red stops that PR, so the bullet says it waits on the
owner: weakening a test must never pass by the coordinating session's merge alone
(`docs/plans/2026-12-09-acceptance-tests-design.md`, sections 4 and 7).

Incident. Extended on 2026-12-18, in the design session for smaller PRs
(`docs/plans/2026-12-18-smaller-prs-design.md`, section 2.6). A plan now lands in several PRs, and a PR with a by-eye
or by-ear check reaches dw.gripe in the next daily release once it merges. The session asked whether, with no flags, such
a PR should wait on the owner's look. The owner reversed an earlier skip of the flags because of that case. A PR whose
plan's flag still covers what it changes changes nothing a player sees, so it merges once it is green, without waiting
on its checks, and fixes from the look go into a later PR of the chain. The plan's lifting PR waits until every by-eye
and by-ear check of the plan is answered.

The owner's words. "if the recommendations were made around the idea of including flags, then we can go ahead and
include them anyway. The case you mention is reason enough to have them" (the owner, 2026-12-18).

Incident. Extended on 2026-12-21. Several plans were being built at once, and each pack that held a migration had been
written with the next free number. #1978's pack was written with 0495 and 0496, and by 2026-12-21 its build had
renumbered both three times as other work took the numbers first. Two of its amendments changed nothing but those
numbers, and they waited on the owner beside the ones that changed what a test checks. The plans for #846, Loser Leaves
Town and The Pound were about to meet the same thing. The coordinating session asked for a standing permission. A
renumbering changes nothing a test checks, so the owner's look guards nothing there; the clause of 2026-12-10 is about
a test made weaker, and it still holds for every other amendment.

The owner's words. "Yep, open the PR adding that permission" (the owner, 2026-12-21, asked whether to add a permission to
merge an amendment that changes only a migration's number and mentions of it).

Incident. Rewritten on 2026-12-30, for the opening of registration. The permission held while no instance had players.
The release had run every night since it was built, applying whatever migrations had merged, so with players a merge is
what puts a change in front of them, and the old line that merging changes no deployed database no longer told a
session enough. The coordinating session proposed to go on merging what passes its checks and reviews, with database
changes, anything touching sign-in, privacy or bans, and changes to what players earn or pay waiting for the owner's
yes, and to tell the owner of anything risky before the night's release. The owner agreed, and kept the nightly
releases.

The owner's words. "Yes sounds good. Prod nightlies can continue to work, but we may wish to use feature flags more
strategically in some cases, e.g. dropping a card at a certain time." (the owner, 2026-12-30).
