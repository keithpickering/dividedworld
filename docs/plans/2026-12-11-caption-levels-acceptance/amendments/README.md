# Amendments

01 engine/ui/account/Settings.caption-levels.acceptance.test.tsx (Task 3): main's glass `Choice` (merged while this was built) draws each radio under a tab face with `pointer-events: none` on the input, so a click on the input is refused; the two choosing cases click the radio's label, as `Settings.test.tsx` does for every row. What each case chooses and expects is unchanged.

02 instances/divided-world/ui/sounds.caption-levels.acceptance.test.ts (Task 4): the card info plan (`docs/plans/2026-12-17-card-info-plan.md`, Task 5) takes `describe` off `CardUi`. The case that read Laugh Track's `describe` reads its `effect(settings)`, which holds `Captions show every sound unless a reader turns them off.`. Nothing else changes.

03 instances/divided-world/ui/sounds.caption-levels.acceptance.test.ts (Task 4): the Deplatformer plan (`docs/plans/2027-01-01-deplatformer-plan.md`, Task 6) adds `deplatformer.bell`, the ring bell that says a chair is coming, as an important sound, and this case lists the important slots exactly. The list gains that one key. Nothing else changes.
