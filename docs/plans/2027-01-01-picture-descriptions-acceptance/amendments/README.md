# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 supabase/functions/_shared/pictures/open.acceptance.test.ts (Task 2): the clock moved by hand now waits for a digest that is under way before it moves on, since a digest is worked out off the main thread and a busy machine ran the 20 seconds out before it was done (#3118); what every case checks is unchanged
02 supabase/tests/0985-pictures.acceptance.sql (Task 3): renumbered from 0970, because main took 0980 (0980_picture_words.sql, #3100) first and the release refuses a migration numbered below one already applied; only the number in the file's name changes, and the test's text, which names no number, is unchanged.
03 supabase/tests/1005-pictures-live.acceptance.sql (Task 5): renumbered from 0990, because 1000 (1000_connections.sql, #3134) reaches the live database first and the release refuses a migration numbered below one already applied; only the number in the file's name changes, and the test's text, which names no number, is unchanged.
