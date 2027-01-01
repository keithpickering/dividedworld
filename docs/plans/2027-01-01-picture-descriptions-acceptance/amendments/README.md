# Amendments

A test found wrong is an amendment, `amendments/<NN>-<test file's base name>`, with a line here:
`<NN> <target> (Task <n>): <reason>`.

01 supabase/tests/0985-pictures.acceptance.sql (Task 3): renumbered from 0970, because main took 0980 (0980_picture_words.sql, #3100) first and the release refuses a migration numbered below one already applied; only the number in the file's name changes, and the test's text, which names no number, is unchanged.
