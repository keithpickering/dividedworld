# Amendments

(A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.)

01 supabase/tests/0497-one-address.acceptance.sql (Task 1): renumbered from 0495 because main took 0495 (0495_staff_pitches.sql) first and the move-places build, run at the same time, takes 0496; the only change to the text is the migration numbers in its header comment.
02 supabase/tests/0498-link-signals.acceptance.sql (Task 2): renumbered from 0496 for the same reason as 01, its migration now 0498 and Task 1's 0497; the only change to the text is the migration numbers in its header comment.
03 engine/rules/throwaway.acceptance.test.ts (Task 4): the look-alike that only ends in a listed name is plainmailinator.com, not notmailinator.com: the CC0 list the plan names carries notmailinator.com itself (fetched 2026-12-19), so the Spec's own rule makes it a throwaway; the case meant a domain off the list that ends in a listed name, and plainmailinator.com is that. Nothing else changes.
