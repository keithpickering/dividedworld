# Amendments

01 engine/ui/cards/finder.acceptance.test.ts (Task 2): the card info plan (`docs/plans/2026-12-17-card-info-plan.md`, Task 4) takes `describe` off `CardFace` and has the search read the card's EFFECT (`face.facts.effect`). The test's faces carry `says` in place of `describe`; each case that searched a `describe` gives the same words as `facts.effect`; the searched-field case names `effect`. Nothing else changes.
