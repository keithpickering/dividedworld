# Amendments

01 engine/ui/cards/finder.acceptance.test.ts (Task 2): the card info plan (`docs/plans/2026-12-17-card-info-plan.md`, Task 4) takes `describe` off `CardFace` and has the search read the card's EFFECT (`face.facts.effect`). The test's faces carry `says` in place of `describe`; each case that searched a `describe` gives the same words as `facts.effect`; the searched-field case names `effect`. Nothing else changes.

02 engine/ui/guide/card-browser.acceptance.test.tsx (Task 4): the card info plan (`docs/plans/2026-12-17-card-info-plan.md`, Task 5) takes `describe` off `CardUi` (`effect` is required) and names the finder's group `Type`. Its cards carry an `effect` with the words their `describe` held, and no `describe`; the dialog is found holding that effect; the group is `Type`. Its cards also say how long they last (`lasts`), which the card facts now require of every card with a `CardUi`. Nothing else changes.
