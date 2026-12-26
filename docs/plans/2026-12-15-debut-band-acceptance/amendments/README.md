# Amendments

01 supabase/tests/0489-entrances.acceptance.sql (Task 1): the move band (docs/plans/2026-12-17-move-band-plan.md, Task 1; PR #1892) adds `moves` to thread_page's answer, so the list of the keys the page had gains `moves`. Nothing else changes.
02 supabase/tests/0489-entrances.acceptance.sql (Task 1): The Pound (docs/plans/2026-12-21-the-pound-plan.md, Task 9) hands a screen each character's placements beside its Turns, so the list of the keys of a person gains `placements`, and the refusal's own count of them says so. Nothing else changes.
03 supabase/tests/0489-entrances.acceptance.sql (Task 1): the Pound's re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 1) gives each person `returns` and `returning`, so the list of the keys of a person gains both, and the refusal's own count of them says so. Nothing else changes.
04 engine/ui/data/entrances.acceptance.test.tsx (Task 2): the Pound's re-debut (docs/plans/2026-12-21-the-pound-re-debut-plan.md, Task 2) gives each answer of `entrances` `returns` and `returning`, so every expected answer gains `returns: [], returning: false`: nobody in this test is ever adopted. Nothing else changes.
