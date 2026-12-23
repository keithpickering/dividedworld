# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 supabase/tests/0510-rewind-moments.acceptance.sql (Task 1): two faults no migration can satisfy. The cap case saves an edit at m(50), while its 105 plays are up and since ended, so by the Spec's own test 3 that edit is itself an offered moment and the newest; the case expected the 100 newest plays and now expects the 99 newest plays and the edit. The append-only case's `update` and `delete` have no `where`, which pg-safeupdate (loaded in every session of the SQL suite) refuses with 21000 before a trigger can answer 55000; each gains `where true`. Nothing else changes.
02 supabase/tests/0517-rewind-walls.acceptance.sql (Task 4): renumbered from 0511 because main took 0511 (0511_duel_cast.sql) first and has since reached 0515, and #2458, open, holds 0516; only the number in the file's name changes, and the test's text, which names no number, is unchanged.
