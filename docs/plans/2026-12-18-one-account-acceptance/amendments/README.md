# Amendments

(A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.)

01 supabase/tests/0498-one-address.acceptance.sql (Task 1): renumbered from 0495 because main took 0495 (0495_staff_pitches.sql), 0496 (0496_move_places.sql) and 0497 (0497_ruling_posts_in_place.sql) first; the only change to the text is the migration numbers in its header comment.
02 supabase/tests/0499-link-signals.acceptance.sql (Task 2): renumbered from 0496 for the same reason as 01, its migration now 0499 and Task 1's 0498; the only change to the text is the migration numbers in its header comment.
03 engine/rules/throwaway.acceptance.test.ts (Task 4): the look-alike that only ends in a listed name is plainmailinator.com, not notmailinator.com: the CC0 list the plan names carries notmailinator.com itself (fetched 2026-12-19), so the Spec's own rule makes it a throwaway; the case meant a domain off the list that ends in a listed name, and plainmailinator.com is that. Nothing else changes.
04 engine/ui/account/SignIn.one-account.acceptance.test.tsx (Task 6): the owner's answer on #1980 renames the hidden input's name attribute from website to kb_xq7, a meaningless name autofill does not target; the wire key door.website is unchanged, so only the selector and the two titles that name the input change.
05 instances/divided-world/one-account.acceptance.test.ts (Task 7): the owner's answer to design question 5 fills the eighth section's number from the characters-per-player setting at render time, so the section's text holds the guide's {{setting:charactersPerPlayer}} marker instead of the word six; the test asserts the marker and that the instance holds that setting. The filled words are tested beside the screen, in instances/divided-world/ui/conduct.test.tsx. Nothing else changes.
06 supabase/functions/account/core.one-account.acceptance.test.ts (Task 5): the owner's answer to design question 6 changes the 429's words from "too many asks from here or for this address; try again within the hour" to "too many requests from here or for this address; try again within the hour"; only that constant changes.
