-- The indexes of the log's other sources (docs/plans/2026-12-27-log-page-reads-plan.md, Task 1; design docs/plans/2026-12-27-log-page-reads-design.md, section 4), and the drop of acts_fall_for (0361), which acts_fall_for_at
-- replaces: the same predicate and leading expression, so no query loses an index, with the falls of one character in time order.
--
-- Built and dropped concurrently, unlike the earlier indexes on acts (0400_pierce.sql, 0405_cut.sql, created plainly). A plain build holds every write of its table for as long as it reads the whole table. Three of these read
-- all of acts, and the live server has taken 39 seconds to read about 33,000 pages cold: a plain build would stop every post for as long as that. So this is a file of its own, outside any transaction (`concurrently` cannot
-- run in one; `supabase db push` sends such a file's statements one by one).
--
-- What it takes, and what a player waits for. Each statement takes `share update exclusive` on its table, which reads and writes both go past: a player waits for nothing. (Only what locks a whole table against writes, as search_reindex and card_leaves do, waits for a build; no player's act does, and the release seeds after its migrations.) It holds off vacuum, analyze and other schema changes
-- of that table meanwhile. The statement itself waits for the transactions already writing the table, and at its end for older snapshots of the database, so a long transaction delays the release and nothing else. Both
-- timeouts are off for that: a wait here stops no player, and either one firing would fail the release.
--
-- Run again after any failure. A failed concurrent build leaves an invalid index of the name, so each is dropped first; `create index concurrently if not exists` would keep the invalid one. acts_fall_for goes last, so on
-- a first run a fall is never without an index (a run again after that last drop rebuilds the new one with no old one beside it: slower reads for as long as the build). `set`, not `set local` (there is no transaction), and `reset` gives the next file the session's own.

set statement_timeout = 0;
set lock_timeout = 0;

drop index concurrently if exists public.card_ledger_line;
create index concurrently card_ledger_line on public.card_ledger (account, at desc, id desc) where offer is null;

drop index concurrently if exists public.face_down_line;
create index concurrently face_down_line on public.face_down (account, ends_at desc);

drop index concurrently if exists public.acts_ballot_line;
create index concurrently acts_ballot_line on public.acts ("character", created_at desc, id desc) where kind = 'ballot';

drop index concurrently if exists public.acts_appeal_line;
create index concurrently acts_appeal_line on public.acts ("character", created_at desc, id desc) where kind = 'appeal';

drop index concurrently if exists public.acts_fall_for_at;
create index concurrently acts_fall_for_at on public.acts ((payload ->> 'fall_for'), created_at desc) where kind = 'infraction' and payload ? 'fall_for';

drop index concurrently if exists public.acts_fall_for;

reset lock_timeout;
reset statement_timeout;
