# Amendments

01 engine/ui/cards/lens-fit.acceptance.test.tsx (Task 4): the owner replaced the measured default with "Who opens while a play of the kind is up now, folded when all have ended" (#1591, 2026-12-12; design section 1), so the cases now drive Who's default by live and ended plays and the body's heights play no part.

02 instances/divided-world/ui/summaries.acceptance.test.tsx (Task 1): the card info plan (`docs/plans/2026-12-17-card-info-plan.md`, Task 3) lets a summary be a function of the instance's settings, so its numbers follow them; the owner's answer on #1874 ("Go with B") keeps this test's rule. Each case reads a function summary under the test world's settings; the no-you case is unchanged.

03 engine/ui/cards/lens-about.acceptance.test.tsx (Task 3): the card info plan (`docs/plans/2026-12-17-card-info-plan.md`, Task 5) takes `describe` off `CardUi` and makes `effect` required, so the stand-in card carries `effect` with the same words in place of `describe`. Nothing else changes.

04 engine/ui/cards/lens-fit.acceptance.test.tsx (Task 4): as 03; the stand-in cards carry `effect` in place of `describe`, with the same words. Nothing else changes.
