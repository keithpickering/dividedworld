# Amendments

01 supabase/tests/0770-first-arrival-reads.acceptance.sql (Task 1): `anon` may not select from `thread_last`. The Spec granted it "as `thread_list` is", but `thread_list` is `authenticated`'s and never `anon`'s (0079), so the grant would show a signed-out visitor the listed threads' titles, last times and last posters, against the front door's design (no real post, character or count signed out). The test now holds that `anon` has no select, and its read as a visitor is gone; nothing else changes. The owner approved it on 2026-12-29.
