-- The spun threads by time (docs/plans/2026-12-27-aura-multiplier-plan.md, Task 4), beside acts_posts_by_time: settlement_multiplier (0705) counts a week's spins by it, and without it reads all of acts at each settlement.
--
-- A file of its own, outside any transaction, and built concurrently, as 0686 is and for its reasons: a plain build would stop every post for as long as it reads acts. It takes no lock a player waits for, and nothing fails
-- without it: a settlement between 0705 and this one only counts more slowly. Run again after any failure: a failed concurrent build leaves an invalid index of the name, so it is dropped first.

set statement_timeout = 0;
set lock_timeout = 0;

drop index concurrently if exists public.acts_spins_by_time;
create index concurrently acts_spins_by_time on public.acts (created_at) where kind = 'spin';

reset lock_timeout;
reset statement_timeout;
