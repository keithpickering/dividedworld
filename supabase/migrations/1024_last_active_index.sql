-- The index of last active (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 2; design docs/plans/2027-01-01-profiles-and-people-design.md, sections 3 and 10): each character's posts, spun threads and card
-- plays newest first, without the cards a trap laid (their payload names a `spring`), so that last_active (1025_members.sql) is one walk down it. last_active's WHERE clause says the predicate in the same words.
--
-- Built concurrently, as 0686_log_line_indexes.sql builds its indexes on acts: a plain build holds every post for as long as it reads the whole table. So this is a file of its own, outside any transaction
-- (`concurrently` cannot run in one; `supabase db push` sends such a file's statements one by one).
--
-- What it takes, and what a player waits for. `share update exclusive` on acts, which reads and writes both go past: a player waits for nothing. The build took 0.12 s over 100,000 Acts and 0.9 s over 1,000,000 on a local Postgres 16; a
-- server reading acts cold from disk takes longer, and still holds no one. It holds off vacuum, analyze and other schema changes of acts
-- meanwhile, and waits for the transactions already writing it and at its end for older snapshots, so a long transaction delays the release and nothing else. Both timeouts are off for that.
--
-- Run again after any failure: a failed concurrent build leaves an invalid index of the name, so it is dropped first. `set`, not `set local` (there is no transaction), and `reset` gives the next file the session's own.

set statement_timeout = 0;
set lock_timeout = 0;

drop index concurrently if exists public.acts_last_active;
create index concurrently acts_last_active on public.acts ("character", created_at desc) where kind in ('post', 'spin', 'card') and not (kind = 'card' and payload ? 'spring');

reset lock_timeout;
reset statement_timeout;
