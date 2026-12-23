# Amendments

01 supabase/tests/0515-character-owners.acceptance.sql (Task 2): `tools/test-sql.mjs` refuses to run a file that compares a select with `<>`, because such a check passes when the select finds no row; the seven counts compared with `<>` now use `is distinct from`. Each assertion is otherwise the same, and none is looser.
