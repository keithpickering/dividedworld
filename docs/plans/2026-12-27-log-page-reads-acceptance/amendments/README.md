# Amendments

01 supabase/tests/0690-log-page-newest.acceptance.sql (Task 2): a `ledger` row now also has `multiplier`, because the Aura multiplier plan's Task 4 (docs/plans/2026-12-27-aura-multiplier-plan.md, migration 0705) has every `log_page` hand on what its settlement counted by; that one word is added to the row's columns and nothing else in the file changes. The owner approved it on 2026-12-28.
02 supabase/tests/0790-log-page-one.acceptance.sql (Task 4): renumbered from 0700, because main's newest migration is 0785 (0785_warm_reads.sql) and open PR #2860 holds 0800; only the number in the file's name changes, and the test's text, which names no number, is unchanged.
