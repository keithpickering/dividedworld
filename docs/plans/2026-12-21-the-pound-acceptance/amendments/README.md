# Amendments

01 supabase/tests/0515-character-owners.acceptance.sql (Task 2): `tools/test-sql.mjs` refuses to run a file that compares a select with `<>`, because such a check passes when the select finds no row; the seven counts compared with `<>` now use `is distinct from`. Each assertion is otherwise the same, and none is looser.
02 supabase/tests/0516-reads-by-stretch.acceptance.sql (Task 3): the last block wrote `duel_results` rows that the table's own check refuses, because the side with less Aura (or both on a tie) must name its ban (0513). Each duel is now played by the character the result calls its caster, and the caster's ban is written and named. What is asserted is unchanged.
