-- Every DELETE and UPDATE in a function says which rows it means, so pg-safeupdate lets it run.
-- A deployed Supabase instance loads pg-safeupdate into each session its `authenticator` role opens (`session_preload_libraries = supautils, safeupdate`): every PostgREST request, and so every Edge
-- Function's call. safeupdate refuses a DELETE or UPDATE whose WHERE is empty ("DELETE requires a WHERE clause", SQLSTATE 21000), inside a function or a trigger as anywhere else. On 28 November
-- making a thread on dw.gripe failed with "the action could not be completed; try again": live_lists_flush (0455), the deferred constraint trigger that drains live_list_queue at commit, drained it
-- with a bare `delete ... returning`, so every write that queued a live list (a post, a thread, a move) failed at commit, and none had landed since 0455 was applied. CI's Postgres loads no
-- safeupdate, so the suite passed. tools/check-qualified-writes.mjs now refuses a function the migrations leave with such a statement.
-- safeupdate tests whether the parsed WHERE is null, never what it says, so `where true` passes it and still means every row. Each function below is copied whole from its latest definition and changed
-- only there; create or replace keeps its owner and its grants.
--   1. live_lists_flush        (0455) drains the whole queue, `where true`. A trigger on client writes: reached under authenticator on every post.
--   2. search_rebuild_step     (0117) deletes and advances the one record, `where only_one` (the table's one row: its key is `only_one`, checked true). Its caller is the pg_cron job, as postgres, where
--                              no safeupdate is loaded; it is granted to service_role, which an Edge Function's PostgREST call holds.
--   3. backfill_thread_counters (0035), backfill_board_counts (0063), backfill_debuted_count (0043) rewrite every row, `where true`. Run by migrations, as postgres; granted to service_role.
-- 0074's `delete from settlement_claims;` is a statement of that migration, run once as it was applied, in no function, and is left as written, as every migration is.
-- No setting changes.

-- ---- live_lists_flush ----

create or replace function live_lists_flush() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  q record;
  ts uuid[] := '{}';
  extra uuid[] := '{}';
  listed jsonb;
  summary jsonb;
  boards uuid[] := '{}';
  bulk uuid[];
  b uuid;
  drained bigint := 0;
begin
  -- One firing for each queue row, but the first drains them all: a row at or below the highest id this transaction already drained has been sent, and returns at once, without reading the queue (a transaction of N
  -- statements would otherwise scan the drain's dead rows N times). A row queued after a flush has a higher id, so it flushes. The setting is transaction-local, and a rolled-back savepoint takes it back with the rows.
  if new.id <= coalesce(nullif(current_setting('kayfabb.live_flushed', true), ''), '0')::bigint then return null; end if;
  -- Every row: `where true`, since a deployed session refuses a DELETE with no WHERE (pg-safeupdate; 0462).
  for q in delete from live_list_queue d where true returning d.id, d.threads, d.boards loop
    ts := ts || q.threads;
    extra := extra || q.boards;
    drained := greatest(drained, q.id);
  end loop;
  perform set_config('kayfabb.live_flushed', greatest(drained, new.id)::text, true);
  if cardinality(ts) = 0 and cardinality(extra) = 0 then return null; end if;
  -- A board that more than live_bulk_threads() of its threads got a placed Act in, in this transaction, hears one `changed` and no per-thread `row` (5,000 rows to every reader, and 15 ms each to project).
  select coalesce(array_agg(x.board), array[]::uuid[]) into bulk from (
    select t.board from threads t where t.id in (select u from unnest(ts) u)
    group by t.board having count(*) > live_bulk_threads()) x;
  foreach b in array bulk loop
    perform broadcast_later('board:' || b, 'changed', '{}'::jsonb);
  end loop;
  -- A board is sent only when a thread thread_list lists produced a row on it: an unlisted thread (the Updates thread) changes neither the list nor the board's entry.
  for listed in select r from thread_rows((select coalesce(array_agg(distinct t.id), array[]::uuid[]) from threads t where t.id in (select u from unnest(ts) u) and t.board <> all (bulk))) r loop
    perform broadcast_later('board:' || (listed ->> 'board'), 'row', listed);
    boards := boards || (listed ->> 'board')::uuid;
  end loop;
  for b in select distinct x from unnest(boards || bulk || extra) x order by 1 loop
    summary := board_summary(b);
    if summary is not null then perform broadcast_later('index', 'board', summary); end if;
  end loop;
  return null;
end $$;

-- ---- search_rebuild_step ----

create or replace function search_rebuild_step(batch integer default 5000) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  rb search_rebuild%rowtype;
  lang regconfig := search_lang();
  n integer;
  last_act uuid;
begin
  select * into rb from search_rebuild for update skip locked;
  if not found then return 0; end if;
  with next as (select p.act from post_search p where rb.after_act is null or p.act > rb.after_act order by p.act limit batch),
       rewritten as (update post_search p set words = search_words_of(p.act, lang) from next where p.act = next.act returning p.act)
  select count(*)::integer, (array_agg(r.act order by r.act desc))[1] into n, last_act from rewritten r;
  -- The one record, by its key (pg-safeupdate refuses a DELETE or UPDATE with no WHERE; 0462).
  if n < batch then
    delete from search_rebuild where only_one;
  else
    update search_rebuild set after_act = last_act where only_one;
  end if;
  return n;
end $$;

-- ---- the backfills ----

create or replace function backfill_thread_counters() returns void
language sql set search_path = public, pg_temp as $$
  update threads t set last_at = (select max(a.created_at) from acts a where a.thread = t.id and a.seq is not null),
                       replies = (select count(*) from acts a where a.thread = t.id and a.kind = 'post' and a.seq > 1)
  where true
$$;

create or replace function backfill_board_counts() returns void
language sql set search_path = public, pg_temp as $$
  update board_thread_counts c set threads = case when c.shard = 0 then (select count(*) from thread_list t where t.board = c.board) else 0 end
  where true
$$;

create or replace function backfill_debuted_count() returns void
language sql set search_path = public, pg_temp as $$
  update debuted_count set characters = 0 where true;
  -- No row for no characters: a fresh instance's tables are empty until something is written (see 0043).
  insert into debuted_count as d (shard, characters) select 0, count(*) from characters where debuted_at is not null and staff is null having count(*) > 0
  on conflict (shard) do update set characters = excluded.characters
$$;
