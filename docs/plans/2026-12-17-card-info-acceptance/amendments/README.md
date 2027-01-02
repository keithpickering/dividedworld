# Amendments

01 engine/ui/cards/facts.acceptance.test.ts (Task 1): the type row's two "no kinds" cases passed `undefined` to `valueOf`'s `k` parameter, whose default is Divided World's kinds, so `cardFacts` was always given kinds and no build could return "Cast" or "Set". Those two cases call `cardFacts` with no kinds argument; what they expect is unchanged.

02 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): the owner's answer on #1874 ("Go with B"): the Lens plan's rule that a face line never says you or your wins. The 33 summaries that did are reworded without them, at most 120 code points each; no other field of the copy changes. The owner approves the new lines in the PR.

03 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): Present For You's EFFECT said "nobody else sees what's inside until they do", which `tools/check-privacy-copy.mjs` refuses: an admin can see it, so copy promises only "no other player" (#1145, #1147). It now says "no other player sees what's inside until they do"; nothing else changes from 02.

04 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): the owner's answer on #2086 (via #2085): AdFlock's effect gains "Some ads have minigames, and some play music." after "Some close buttons are false.", now that the adflock-toys lift deals toy ads and music. Nothing else changes from 03.

05 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): Loser Leaves Town joins the instance (`docs/plans/2026-12-21-loser-leaves-town-plan.md`, Task 12): the count goes from 57 to 58, the copy gains that card's entry, since it must hold one entry for each card, in the plan's words but for the face line (that plan's amendment 09), and Ultra Happy Heart's effect says "A ban from a full warn bar still counts" where it said "It still counts". Nothing else changes from 04. The owner approved it on 2026-12-23 (#2507).

06 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): Time Machine's effect, which Task 6 of `docs/plans/2026-12-22-time-machine-moments-plan.md` rewords now that the card goes back to a moment and brings its cards back as they looked. The owner approved the line, relayed by the coordinating session on 2026-12-23. Nothing else changes from 05.

07 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): Cut to Pieces joins the instance (`docs/plans/2026-12-28-cut-to-pieces-plan.md`, Task 6): the count goes from 58 to 59 and the copy gains that card's entry, since it must hold one entry for each card, in the design's words. Nothing else changes from 06.

08 instances/divided-world/ui/cards.card-info.acceptance.test.tsx (Task 2): the owner's decision of 2027-01-01 (docs/plans/2027-01-01-card-economy-design.md) halves what Whoops! and Autocorrect charge for length, so those two cards' extra lines say the new numbers. Nothing else changes from the amendment before it.
