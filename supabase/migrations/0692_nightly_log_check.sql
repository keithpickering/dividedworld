-- The nightly check of `landed` (#2735; the owner, 2026-12-28: run the check every night on a deployed instance, let it mend what it finds by itself, and show it on the admins' Jobs page).
--
-- 0685's triggers never stop a player's act: where keeping a row fails, the act lands without it, and a player's log would lack a line. landed_drift() names every such row by computing the whole list again, which reads every Act there is and
-- so grows forever. This checks a part of it each night and mends what differs. Every row is judged by landed_rows (0685), the one definition, and mended by refresh_landed. No Act and no other table of the game is written.
--
--   1. landed_check          the job's record, one row: how far each walk has come and since when, the run under way, and the last run that found something: when, how many rows, how many it mended. It names no character or player, and no post but in the
--                            names a run has left to look at again.
--   2. landed_refs_between   the names (what, ref) of what was written between two times. landed_refs() (0685) is the same names over all time, and supabase/tests/0692-nightly-log-check.sql holds the two equal.
--   3. landed_drift_in       of the names given, those whose rows differ from landed_rows, and by how many rows.
--   4. mend_landed           mends the names given, beside players' writes.
--   5. check_landed          the job: start_landed_check begins a run, check_landed_part looks at a part of it and mends what differs, and the procedure calls the second until none is left, committing each.
--   6. schedule_log_check    the job `kayfabb-log-check`, 09:13 UTC each day, recorded as job health prescribes (0450). Scheduled again after an import (tools/import-instance.mjs).
--   7. admin_jobs            copied from 0655, with the record beside its job.
--   8. settings_held         copied whole from 0688_aura_multiplier_setting.sql, with `kayfabb-log-check` among the jobs jobGraceMinutes may name.
--
-- What a run looks at, in parts of 2,000 Acts or rows:
--   * what is new, all of it and first: everything written since two days before the last good run, and never more than the newest 50,000 Acts. So a row a trigger failed to keep is mended the next night, whatever becomes of the walks.
--   * a walk over the sources in time order (all that share the last one's time with it), which finds a row that is missing, however old.
--   * a walk over landed itself in the key's order, which finds a row that is wrong, or that nothing says.
-- The walks turn about, and take turns to go first, each to its share of the night, and stop where they are 60 seconds after the run began; each takes one part at least. A share is a twenty-fifth of the whole, and 20,000 Acts and 10,000 rows at least, so a pass of the whole
-- is meant to take at most 30 nights, and fewer on a smaller instance: ceil(Acts / 20,000) and ceil(rows / 10,000), 19 and 12 for 368,000 Acts and 118,000 rows that do not grow. From the thirtieth night of a pass a walk has no share and goes on to
-- its end. Only the ceiling, or a name a player is writing, can stop it then, and the Jobs page says how many nights the pass has taken. So a row the walk has yet to come to is looked at within its pass, and one it has just gone by within the next: 60 nights at most, unless the page
-- says it is behind.
-- A night's cost is that of the new part, then of a twenty-fifth of the instance, and no more than about a minute of walking.
-- What waits for a walk though it is new: what lies past the newest 50,000 Acts, and a save or a writing on a card played over two days before the last good run (neither table can be asked for its newest),
-- and the older awards of a trophy that has just become a belt or stopped being one.
--
-- The parts and the time limit. Each part is committed as it is done, so a run that is cut off or fails keeps what it had mended and how far each walk had come, and loses one part at most. A CALL is one statement to the server, so all the parts of a run
-- share one statement_timeout. The next run goes on with what is new from where a run that was cut off had come to. Where the limit is shorter than the run, the run is cut off each night, what is new is mended all the same, the walks still come on, and the Jobs page and tools/check-job-health.mjs read the job stopped.
-- One run at a time: a second is refused while the first goes on, and fails. The lock is let go when the work ends, fails or is cut off. A limit that lands in the very commit cannot be caught, and the lock then goes with the session: pg_cron's ends after
-- each run, and where the job was called by hand, closing that session is the way out.
--
-- Beside a player's write. The looking takes no lock, and is one statement on one snapshot for each part; an act and its row commit together, so a write under way is never taken for drift. Only a name that differed is then locked and mended:
--   * each mend looks again first, and once more after refresh_landed, in statements of their own (READ COMMITTED: each sees what has committed by then). If a write landed in between, what refresh_landed wrote is undone.
--   * the two sources that can change under a name are held first: a save's effect_state row, and a belt's trophy by the lock its writers take (kayfabb.landed_belt). A name of any other kind only ever gains its rows.
--   * a name a player is writing is left and the next one taken. The one wait there can be in a part, for a row being written on the very key, lasts a tenth of a second and ends the part's mending, so the job is in a ring of waits with a player's act no longer than that.
--     A part's mending ends after a second whatever is left, and the locks go with the part's commit just after. Until then a write waits only where it writes a name just mended, or gives or takes back a belt one of whose names was: about a second at most.
-- A part left unfinished that mended something is gone on with at once: what is new whatever the time, a walk until the ceiling. What was left to a writer is looked at again: by the walk that found it, which stays where it was for the night, and while it is new by the next nights' new part; after that the walk comes to it.
--
-- A failure (a definition that raises, a time limit) undoes the part under way and records no good run, so the Jobs page and tools/check-job-health.mjs read the job stopped. The message carries the SQLSTATE alone: the database's own could quote a reference.
-- A row whose ref is no name at all (a word where an id belongs) is such a failure, each night until it is taken out by hand: only a hand's edit can write one, and landed_rows (0685) raises on it.
-- Masks: nothing here is granted to any API role, and what an admin is shown is a time and counts.

-- ---- 1. landed_check ----

create table public.landed_check (
  one boolean primary key default true check (one),
  -- Where each walk goes on from: the sources from this time on, and landed after this name.
  walk_from timestamptz not null default '-infinity',
  after_what text not null default '',
  after_ref text not null default '',
  -- When the pass each is on began (null between two passes), and how many nights its last one took.
  walk_began timestamptz,
  key_began timestamptz,
  walk_took integer,
  key_took integer,
  -- When the last run began, however it ended.
  last_run timestamptz,
  -- Which walk goes first, turned about each time a run comes to the walks: so runs that are always cut off, or fail in one walk, do not stop the other.
  key_first boolean not null default true,
  -- The last run that found something.
  found_at timestamptz,
  found integer,
  mended integer,
  -- The run under way: when it began, where its new part goes on from (null once done), what each walk has yet to take tonight (null: all there is) and the parts it has taken, the rows mended, and the names left. A run that was cut off
  -- leaves these behind; the next takes its new part from there, and begins the rest again.
  run_began timestamptz,
  new_at timestamptz,
  walk_due bigint,
  key_due bigint,
  walk_parts integer not null default 0,
  key_parts integer not null default 0,
  run_mended integer not null default 0,
  left_whats text[] not null default '{}',
  left_refs text[] not null default '{}',
  check ((found_at is null) = (found is null) and (found is null) = (mended is null) and found > 0 and mended between 0 and found)
);
alter table public.landed_check enable row level security;
revoke all on table public.landed_check from public, anon, authenticated, service_role;

-- ---- 2. landed_refs_between ----

-- Both ends are in it. A save, a writing and a departure go by their Act's time, a duel's result and a class scored by their settlement's; trophy_reversals is an admin's handful, read whole.
create function public.landed_refs_between(since timestamptz, until timestamptz) returns table (what text, ref text)
language sql stable security definer set search_path = public, pg_temp set jit = off
as $$
  with a as materialized (
    select x.id, x.kind, x."character", x.payload from acts x
    where x.created_at >= since and x.created_at <= until and x.kind in ('card', 'card_end', 'spring', 'take_back', 'poll_close', 'move')
  )
  select v.what, v.ref
  from a
  cross join lateral (values
      ('play', case when a.kind = 'card' and a."character" is not null then a.id::text end),
      ('caught', case when a.kind = 'card' and a.payload ? 'caught' then a.id::text end),
      ('endCast', case when a.kind = 'card_end' then a.id::text end),
      ('endMine', case when a.kind = 'card_end' then a.id::text end),
      ('setEnd', case when a.kind in ('spring', 'take_back') then a.payload ->> 'set' end),
      ('close', case when a.kind = 'poll_close' then a.id::text end)) v(what, ref)
  where v.ref is not null
  union select 'save', e.play::text from a join effect_state e on e.play = a.id where a.kind = 'card'
  union select 'write', x.id::text from a join card_texts x on x.play = a.id where a.kind = 'card'
  union select 'moved', d.act::text from a join thread_departures d on d.act = a.id where a.kind = 'move'
  union select 'duel', d.play::text from settlements s join duel_results d on d.settlement = s.id where s.applied_at >= since and s.applied_at <= until
  union select 'scoredAs', c.settlement::text from settlements s join scored_as c on c.settlement = s.id where s.applied_at >= since and s.applied_at <= until
  union select 'lost', w.id::text from trophy_awards w join trophy_kinds k on k.key = w.trophy and k.belt where w.at >= since and w.at <= until
  union select 'reversed', r.award::text from trophy_reversals r where r.at >= since and r.at <= until
  union select 'beltBack', r.award::text from trophy_reversals r join trophy_awards w on w.id = r.award join trophy_kinds k on k.key = w.trophy and k.belt where r.at >= since and r.at <= until
$$;
revoke all on function public.landed_refs_between(timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- ---- 3. landed_drift_in ----

create function public.landed_drift_in(whats text[], refs text[]) returns table (what text, ref text, differs integer)
language sql stable security definer set search_path = public, pg_temp set jit = off
as $$
  with n as materialized (select distinct u.what, u.ref from unnest(whats, refs) u(what, ref)),
  said as materialized (select w.* from n cross join lateral landed_rows(n.what, n.ref) w),
  held as materialized (select l.* from n join landed l on l.what = n.what and l.ref = n.ref)
  select coalesce(s.what, h.what), coalesce(s.ref, h.ref), count(*)::integer
  from said s
  full join held h on h.what = s.what and h.ref = s.ref and h."character" = s."character"
  where s.what is null or h.what is null or (s.at, s.held_at, s.by, s.by_at) is distinct from (h.at, h.held_at, h.by, h.by_at)
  group by 1, 2
$$;
revoke all on function public.landed_drift_in(text[], text[]) from public, anon, authenticated, service_role;

-- ---- 4. mend_landed ----

-- How many rows it mended, and whether it got through every name.
create function public.mend_landed(whats text[], refs text[], out mended integer, out finished boolean)
language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '100ms' as $$
declare
  ends_at constant timestamptz := clock_timestamp() + interval '1 second';
  w text;
  r text;
  n integer;
  may_wait boolean;
begin
  mended := 0;
  finished := true;
  for w, r in select u.what, u.ref from unnest(whats, refs) u(what, ref) order by u.what, u.ref loop
    if clock_timestamp() > ends_at then finished := false; exit; end if;
    may_wait := false;
    begin
      if w in ('lost', 'beltBack') then
        if exists (select 1 from trophy_awards a where a.id = r::uuid and not pg_try_advisory_xact_lock(hashtext('kayfabb.landed_belt'), hashtext(a.trophy))) then
          raise lock_not_available;
        end if;
      elsif w = 'save' then
        perform 1 from effect_state e where e.play = r::uuid for share nowait;
      end if;
      -- Again, now that the sources are held: a player's write may have put it right since.
      select d.differs into n from landed_drift_in(array[w], array[r]) d;
      if n is not null then
        may_wait := true;
        perform refresh_landed(w, r);
        may_wait := false;
        if exists (select 1 from landed_drift_in(array[w], array[r])) then raise serialization_failure; end if;
        mended := mended + n;
      end if;
    exception when lock_not_available or serialization_failure then
      -- A player is writing it. Their own trigger keeps it, and the next run looks again.
      finished := false;
      exit when may_wait;  -- its lock was waited for: one wait to a part
    end;
  end loop;
end $$;
revoke all on function public.mend_landed(text[], text[]) from public, anon, authenticated, service_role;

-- ---- 5. A run ----

-- The nights a pass is meant to take, and past which the Jobs page says the check is behind.
create function public.landed_pass_nights() returns integer language sql immutable set search_path = public, pg_temp as $$ select 30 $$;
revoke all on function public.landed_pass_nights() from public, anon, authenticated, service_role;

-- Begins a run: where the new part starts, and how much of each walk is tonight's. A share is a twenty-fifth of the planner's own count of the table, so that a pass has some nights in hand; on the pass's last night, and past it, there is no share
-- and a walk goes on to its end. The sizes are arguments for the tests; the job gives none.
create function public.start_landed_check(newest_acts integer default 50000, least_acts integer default 20000, least_rows integer default 10000, pass_nights integer default landed_pass_nights()) returns void
language plpgsql security definer set search_path = public, pg_temp set jit = off as $$
declare
  began constant timestamptz := clock_timestamp();
begin
  insert into landed_check default values on conflict do nothing;
  update landed_check c set
    run_began = began,
    last_run = began,
    new_at = coalesce(greatest(
      (select r.last_ok_at - interval '2 days' from job_runs r where r.job = 'kayfabb-log-check'),
      (select a.created_at from acts a order by a.created_at desc offset newest_acts - 1 limit 1),
      case when c.run_began is not null then c.new_at end), '-infinity'),  -- where a run that was cut off had come to
    walk_began = coalesce(c.walk_began, began),
    key_began = coalesce(c.key_began, began),
    walk_due = case when landed_nights(c.walk_began, began) >= pass_nights then null
                    else greatest(least_acts, ceil((select t.reltuples from pg_class t where t.oid = 'public.acts'::regclass) / 25)) end,
    key_due = case when landed_nights(c.key_began, began) >= pass_nights then null
                   else greatest(least_rows, ceil((select t.reltuples from pg_class t where t.oid = 'public.landed'::regclass) / 25)) end,
    walk_parts = 0, key_parts = 0, run_mended = 0, left_whats = '{}', left_refs = '{}'
  where c.one;
exception when others then
  raise exception 'the check of the log''s list did not finish (%)', sqlstate using errcode = sqlstate;
end $$;

-- Which night of a pass a run is: the first is 1. Rounded, since a run begins a little earlier or later than the one before.
create function public.landed_nights(began timestamptz, run timestamptz) returns integer language sql immutable set search_path = public, pg_temp as $$
  select coalesce(round(extract(epoch from run - began) / 86400)::integer, 0) + 1
$$;
revoke all on function public.landed_nights(timestamptz, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.start_landed_check(integer, integer, integer, integer) from public, anon, authenticated, service_role;

-- One part of the run under way: looks at it, mends what differs, and moves on. False when there was none left, which ends the run.
create function public.check_landed_part(part_acts integer default 2000, part_rows integer default 2000, ceiling interval default '60 seconds') returns boolean
language plpgsql security definer set search_path = public, pg_temp set jit = off as $$
declare
  c landed_check%rowtype;
  late boolean;
  phase text;
  size bigint;
  here timestamptz;
  part_to timestamptz;
  to_what text;
  to_ref text;
  whats text[];
  refs text[];
  part_mended integer;
  all_done boolean;
  again boolean;
  still integer;
begin
  select * into c from landed_check for update;
  if c.run_began is null then return false; end if;
  late := clock_timestamp() >= c.run_began + ceiling;
  -- What is new first, all of it; then the walks turn about, each at least once and neither past the ceiling.
  phase := case
    when c.new_at is not null then 'new'
    when c.walk_due is distinct from 0 and (not late or c.walk_parts = 0) and (c.walk_parts < c.key_parts or (c.walk_parts = c.key_parts and not c.key_first) or c.key_due is not distinct from 0) then 'walk'
    when c.key_due is distinct from 0 and (not late or c.key_parts = 0) then 'key' end;

  if phase in ('new', 'walk') then
    here := case phase when 'new' then c.new_at else c.walk_from end;
    size := case phase when 'new' then part_acts else least(part_acts, coalesce(c.walk_due, part_acts)) end;
    -- The last time of the part; none when it reaches the end. Never '-infinity', which has no next.
    select greatest(x.created_at, timestamptz '0001-01-01 00:00:00Z') into part_to from (select a.created_at from acts a where a.created_at >= here order by a.created_at offset size - 1 limit 1) x;
    select array_agg(d.what), array_agg(d.ref) into whats, refs
    from (select array_agg(b.what) as w, array_agg(b.ref) as r from landed_refs_between(here, coalesce(part_to, 'infinity')) b) n
    cross join lateral landed_drift_in(n.w, n.r) d;
  elsif phase = 'key' then
    size := least(part_rows, coalesce(c.key_due, part_rows));
    select l.what, l.ref into to_what, to_ref from landed l where (l.what, l.ref) > (c.after_what, c.after_ref) order by l.what, l.ref offset size - 1 limit 1;
    select array_agg(d.what), array_agg(d.ref) into whats, refs
    from (select array_agg(b.what) as w, array_agg(b.ref) as r
          from (select l.what, l.ref from landed l where (l.what, l.ref) > (c.after_what, c.after_ref) order by l.what, l.ref limit size) b) n
    cross join lateral landed_drift_in(n.w, n.r) d;
  end if;

  select m.mended, m.finished into part_mended, all_done from mend_landed(coalesce(whats, '{}'), coalesce(refs, '{}')) m;
  c.run_mended := c.run_mended + part_mended;
  -- A part left unfinished that mended something is gone on with at once: what is new whatever the time, a walk until the ceiling. One that mended nothing is left, since the names it has are being written: a walk stays there for the night, and what is new is looked at again the next.
  again := not all_done and part_mended > 0 and (phase = 'new' or not late);
  if not all_done and not again then
    c.left_whats := c.left_whats || whats;
    c.left_refs := c.left_refs || refs;
  end if;
  if phase = 'new' and not again then
    c.new_at := part_to + interval '1 microsecond';
    if c.new_at is null then c.key_first := not c.key_first; end if;
  elsif phase = 'walk' then
    c.walk_parts := c.walk_parts + 1;
    if again then null;
    elsif not all_done then c.walk_due := 0;
    elsif part_to is null then c.walk_from := '-infinity'; c.walk_due := 0; c.walk_took := landed_nights(c.walk_began, c.run_began); c.walk_began := null;
    else c.walk_from := part_to + interval '1 microsecond'; c.walk_due := c.walk_due - size; end if;
  elsif phase = 'key' then
    c.key_parts := c.key_parts + 1;
    if again then null;
    elsif not all_done then c.key_due := 0;
    elsif to_what is null then c.after_what := ''; c.after_ref := ''; c.key_due := 0; c.key_took := landed_nights(c.key_began, c.run_began); c.key_began := null;
    else c.after_what := to_what; c.after_ref := to_ref; c.key_due := c.key_due - size; end if;
  end if;

  -- The record: what the run has mended, and of the names it left, the rows that differ still.
  if c.run_mended > 0 or phase is null then
    select coalesce(sum(d.differs), 0) into still from landed_drift_in(c.left_whats, c.left_refs) d;
    if c.run_mended + still > 0 then
      c.found_at := c.run_began;
      c.found := c.run_mended + still;
      c.mended := c.run_mended;
    end if;
  end if;
  if phase is null then
    c.run_began := null;
    c.left_whats := '{}';
    c.left_refs := '{}';
  end if;
  update landed_check t set (walk_from, after_what, after_ref, walk_began, key_began, walk_took, key_took, found_at, found, mended, run_began, new_at, walk_due, key_due, walk_parts, key_parts, key_first, run_mended, left_whats, left_refs)
    = (c.walk_from, c.after_what, c.after_ref, c.walk_began, c.key_began, c.walk_took, c.key_took, c.found_at, c.found, c.mended, c.run_began, c.new_at, c.walk_due, c.key_due, c.walk_parts, c.key_parts, c.key_first, c.run_mended, c.left_whats, c.left_refs)
  where t.one;
  return phase is not null;
exception when others then
  raise exception 'the check of the log''s list did not finish (%)', sqlstate using errcode = sqlstate;
end $$;
revoke all on function public.check_landed_part(integer, integer, interval) from public, anon, authenticated, service_role;

-- The job: a run, each part committed as it is done, and the heartbeat last. A CALL is one statement to the server, so all of a run shares one statement_timeout; being cut off by it loses the part under way and no more. A procedure that commits can
-- neither be a definer's nor set a search_path, so every name here is written whole; the functions it calls are both.
-- One run at a time, by a lock of the session, since a transaction's would go at the first commit. It is let go on the way out, an error or a time limit in the work included; a session that ends, as the job's does after every run, lets it go whatever happened.
create procedure public.check_landed()
language plpgsql as $$
declare
  more boolean;
begin
  if not pg_catalog.pg_try_advisory_lock(pg_catalog.hashtext('kayfabb'), pg_catalog.hashtext('check_landed')) then
    raise exception 'the log''s list is being checked already' using errcode = 'lock_not_available';
  end if;
  begin
    perform public.start_landed_check();
  exception when query_canceled or others then
    perform pg_catalog.pg_advisory_unlock(pg_catalog.hashtext('kayfabb'), pg_catalog.hashtext('check_landed'));
    raise;
  end;
  commit;
  loop
    begin
      more := public.check_landed_part();
      if not more then perform public.record_job_run('kayfabb-log-check'); end if;
    exception when query_canceled or others then
      perform pg_catalog.pg_advisory_unlock(pg_catalog.hashtext('kayfabb'), pg_catalog.hashtext('check_landed'));
      raise;
    end;
    commit;
    exit when not more;
  end loop;
  perform pg_catalog.pg_advisory_unlock(pg_catalog.hashtext('kayfabb'), pg_catalog.hashtext('check_landed'));
end $$;
revoke all on procedure public.check_landed() from public, anon, authenticated, service_role;

-- ---- 6. schedule_log_check ----

create function public.schedule_log_check() returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  id bigint;
begin
  id := cron.schedule('kayfabb-log-check', '13 9 * * *', 'call public.check_landed()');
  perform note_job_scheduled('kayfabb-log-check');
  return id;
end $$;
revoke all on function public.schedule_log_check() from public, anon, authenticated, service_role;
select schedule_log_check();

-- ---- 7. admin_jobs ----

-- Its columns change, so it is dropped and made again, with the grant 0450 gave it and no other.
drop function admin_jobs();
create function admin_jobs() returns table (job text, schedule text, active boolean, first_seen timestamptz, last_ok_at timestamptz, grace jsonb,
                                            last_status text, last_message text, last_start timestamptz, url_set boolean, key_set boolean,
                                            found_at timestamptz, found integer, mended integer, behind integer, behind_now boolean)
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  url_ok boolean;
  key_ok boolean;
begin
  perform only_admins('reads the jobs');
  select coalesce(bool_or(coalesce(btrim(d.decrypted_secret), '') <> '') filter (where d.name = 'kayfabb_functions_url'), false),
         coalesce(bool_or(coalesce(btrim(d.decrypted_secret), '') <> '') filter (where d.name = 'kayfabb_jobs_key'), false)
    into url_ok, key_ok from vault.decrypted_secrets d where d.name in ('kayfabb_functions_url', 'kayfabb_jobs_key');
  return query
  with recent as (
    -- The bound is on the runs read, before any job is asked for: a filter inside it would walk on past 20,000 to fill the limit.
    select d.runid, d.jobid, d.status, d.return_message, d.start_time from cron.job_run_details d order by d.runid desc limit 20000
  )
  select s.job, s.schedule, s.active, s.first_seen, s.last_ok_at, s.grace, l.status, l.return_message, l.start_time, url_ok, key_ok, k.found_at, k.found, k.mended,
         -- The nights of the pass under way once they are too many, else those of the last pass where they were.
         case when b.now_at > landed_pass_nights() then b.now_at when b.last > landed_pass_nights() then b.last end, k.one and b.now_at > landed_pass_nights()
  from job_status() s
  left join cron.job c on c.jobname = s.job
  left join (
    select distinct on (d.jobid) d.jobid, d.status, d.return_message, d.start_time
    from recent d
    order by d.jobid, d.start_time desc nulls last, d.runid desc
  ) l on l.jobid = c.jobid
  left join landed_check k on s.job = 'kayfabb-log-check'
  left join lateral (select greatest(k.walk_took, k.key_took) as last, landed_nights(least(k.walk_began, k.key_began), k.last_run) as now_at) b on k.one
  order by s.job;
end $$;
revoke execute on function admin_jobs() from public, anon;
grant execute on function admin_jobs() to authenticated;

-- ---- 8. settings_held ----

create or replace function public.settings_held()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v jsonb := new.value;
  why text;
  shape text;
  phase text;
  pkey text;
  kinds text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention', 'tradeTaken', 'tradeExpired', 'tradeClosed'];
begin
  why := case new.key
    when 'walletCap' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'vote' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'halving' then case when not coalesce(jsonb_typeof(v) = 'number' and setting_positive(v) and (v #>> '{}')::numeric <= 1, false)
      then 'a fraction above 0 and at most 1' end
    when 'revealPerk' then case when not coalesce(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 1, false) then 'a number from 0 to 1' end
    -- How many days a post's debate is followed (0391): a whole number of days, at least 1 and at most 365 (as digestBoardDays and movedStubDays are), so the `::integer` and the interval the inputs build from it cannot overflow.
    when 'debateDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'reactionCap' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'postEffects' then case when not setting_whole(v, 1, 16) then 'a whole number of effects, at least 1 and at most 16' end
    when 'crowdPayEach' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdFloor' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdPayMost' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'charactersPerPlayer' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'settlementCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'viewCountCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'meetingCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    -- The spans the earlier triggers hold, but let through with a field missing.
    when 'settlementLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'seasonLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'turnCooldown' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'inviteLifetime' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'setLasts' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'editGrace' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'presenceWindow' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'registrationMode' then case when v not in ('"open"', '"invite"', '"closed"') then '"open", "invite" or "closed"' end
    when 'postMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionsMax' then case when not setting_whole(v, 2, 100) then 'a whole number of options, at least 2 and at most 100' end
    when 'pollQuestionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollLastsMin' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'pollLastsMax' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'titleMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'postsPerPage' then case when not setting_whole(v, 1) then 'a whole number of posts, at least 1' end
    when 'hotReplies' then case when not setting_whole(v, 1) then 'a whole number of replies, at least 1' end
    when 'presenceNames' then case when not setting_whole(v, 1) then 'a whole number of names, at least 1' end
    when 'presencePollSeconds' then case when not setting_whole(v, 10, 300) then 'a whole number of seconds from 10 to 300' end
    when 'cardSettings' then case when not setting_named_numbers(v) then 'an object of named numbers' end
    when 'systemEnabled' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'oldVoice' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'cardWriteSettleSeconds' then case when not setting_whole(v, 0, 600) then 'a whole number of seconds, at least 0 and at most 600' end
    -- The old voice's window (§4 of docs/plans/2026-11-12-old-voice-window-design.md), in the words engine/rules/instance.ts gives each.
    when 'oldVoiceWindow' then case when not setting_whole(v, 64, 1000000) then 'a whole number of tokens from 64 to 1,000,000' end
    when 'oldVoiceTokenizer' then case when v not in ('"gpt2"', '"bytes"') then '"gpt2" or "bytes"' end
    when 'oldVoicePromptFloor' then case when not setting_whole(v, 1) then 'a whole number of tokens, at least 1' end
    when 'cardWriteFullShare' then case when not coalesce(case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between 0 and 1 end, false) then 'a number from 0 to 1' end
    when 'cardWriteTopUps' then case when not setting_whole(v, 0, 5) then 'a whole number from 0 to 5' end
    when 'cardWritePieceTokens' then case when not setting_whole(v, 16, 256) then 'a whole number of tokens from 16 to 256' end
    when 'cardWriteQuietSeconds' then case when not setting_whole(v, 60, 3600) then 'a whole number of seconds from 60 to 3600' end
    when 'hints' then case when not coalesce(jsonb_typeof(v) = 'object'
        and setting_whole(v -> 'least', 1)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0.5 and (v ->> 'share')::numeric <= 1
        and jsonb_typeof(v -> 'split') = 'number' and setting_positive(v -> 'split') and (v ->> 'split')::numeric <= 0.5
        and setting_span(v -> 'window', array['minute', 'day', 'week', 'month']), false)
      then 'an object giving least (a whole number of reactions, at least 1), share (above 0.5, at most 1), split (above 0, at most 0.5) and window (a span: a unit of minute, day, week or month and a whole count from 1 to 1000)' end
    when 'toastDefaults' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or (e #>> '{}') <> all (kinds))
        and (select count(*) = count(distinct e) from jsonb_array_elements(v) e), false)
      then 'a list of the kinds of alert that toast (' || array_to_string(kinds, ', ') || '), each named once' end
    when 'phases' then null  -- below: it needs a loop
    when 'inheritanceGraceDays' then case when not setting_whole(v, 0) then 'a whole number of days, at least 0' end
    when 'rosterRecentExcluded' then case when not setting_whole(v, 0) then 'a whole number of Bosses, at least 0' end
    when 'structuralHoldHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'microEventDailyCalls' then case when not setting_whole(v, 0) then 'a whole number of calls, at least 0' end
    when 'digestThreads' then case when not setting_whole(v, 1, 25) then 'a whole number of threads, at least 1 and at most 25' end
    when 'digestExcerpts' then case when not setting_whole(v, 1, 20) then 'a whole number of posts, at least 1 and at most 20' end
    -- How many conversations with waiting replies the digest shows a pool persona (0415): a whole number from 0 to 12, as DIGEST_MOST.conversations holds.
    when 'digestConversations' then case when not setting_whole(v, 0, 12) then 'a whole number of conversations, at least 0 and at most 12' end
    -- The digest's per-day lists and the standouts' span (0433, docs/plans/2026-11-25-digest-sees-the-board-design.md, section 4): a whole number of each per day of the window, from 1 to DIGEST_MOST's ceiling,
    -- and the span in days of the standouts, from 1 to 30 (DIGEST_MOST.standoutDays); the instance's values are held by engine/rules/instance.ts too.
    when 'digestPolls' then case when not setting_whole(v, 1, 20) then 'a whole number of polls, at least 1 and at most 20' end
    when 'digestSpins' then case when not setting_whole(v, 1, 20) then 'a whole number of spun threads, at least 1 and at most 20' end
    when 'digestPlays' then case when not setting_whole(v, 1, 20) then 'a whole number of plays, at least 1 and at most 20' end
    when 'digestStandoutDays' then case when not setting_whole(v, 1, 30) then 'a whole number of days, at least 1 and at most 30' end
    when 'digestBoards' then case when not setting_whole(v, 1, 30) then 'a whole number of boards, at least 1 and at most 30' end
    when 'digestBoardDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'movedStubDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'bundleMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'bundleAuthoredMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'farewellWindowHours' then case when not setting_whole(v, 1, 720) then 'a whole number of hours, at least 1 and at most 720' end
    -- How long a meeting's talking point is read by a persona's posts (0465): whole hours from 1 to 168.
    when 'talkingPointsHours' then case when not setting_whole(v, 1, 168) then 'a whole number of hours, at least 1 and at most 168' end
    -- The most days between two meetings (the staff recap design, section 8): a whole number from 1 to 7, CATCH_UP_DAYS.
    when 'meetingFloorDays' then case when not setting_whole(v, 1, 7) then 'a whole number of days, at least 1 and at most 7' end
    when 'digestExcerptChars' then case when not setting_whole(v, 1, 1000) then 'a whole number of characters, at least 1 and at most 1000' end
    when 'memoryOpinions' then case when not setting_whole(v, 1) then 'a whole number of opinions, at least 1' end
    when 'memoryGrudges' then case when not setting_whole(v, 1) then 'a whole number of grudges, at least 1' end
    when 'memoryWheelhouse' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'memoryRealWorld' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'boardNameMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'moveExpiryMostDays' then case when not setting_whole(v, 1) then 'a whole number of days, at least 1' end
    when 'moveExpiryLeastHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'demandCheckMinutes' then case when not setting_whole(v, 1, 1440) then 'a whole number of minutes, at least 1 and at most 1440' end
    when 'demandChecksPerTick' then case when not setting_whole(v, 1, 1000) then 'a whole number of moves, at least 1 and at most 1000' end
    when 'searchLanguage' then case when not coalesce(jsonb_typeof(v) = 'string' and exists (select 1 from pg_ts_config c where c.cfgname = v #>> '{}'), false)
      then 'the name of a text search configuration this database holds (english or simple, for example)' end
    when 'searchRankPool' then case when not setting_whole(v, 100, 100000) then 'a whole number of matches from 100 to 100,000' end
    -- The staff's own stock lines and what is owed (0445, docs/plans/2026-11-25-persona-lines-design.md, sections 1.2 and 1.5): personaLines is held by setting_personalines, and owedLines gives the grace, the day's cap and a run's cap.
    when 'personaLines' then case when not setting_personalines(v) then 'an object of objects, each key of a persona''s set holding a non-empty list of non-blank lines' end
    when 'owedLines' then case when not coalesce(jsonb_typeof(v) = 'object' and setting_whole(v -> 'graceMinutes', 1, 1440) and setting_whole(v -> 'perDay', 0, 10000) and setting_whole(v -> 'perRun', 1, 200), false)
      then 'an object giving graceMinutes (a whole number of minutes from 1 to 1440), perDay (a whole number from 0 to 10000) and perRun (a whole number from 1 to 200)' end
    -- The Trading Post (0483): offerHours, openMost, linesMost and copiesMost, each a whole number in its bound, and no other field (engine/rules/instance.ts tradingRule says the same).
    when 'trading' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['offerHours', 'openMost', 'linesMost', 'copiesMost']))
        and setting_whole(v -> 'offerHours', 1, 720) and setting_whole(v -> 'openMost', 1, 50) and setting_whole(v -> 'linesMost', 1, 20) and setting_whole(v -> 'copiesMost', 1, 500), false)
      then 'an object giving offerHours (how long an offer stays open, a whole number of hours from 1 to 720), openMost (the most offers one account holds open, 1 to 50), linesMost (the most lines on a side, 1 to 20) and copiesMost (the most copies on a side, 1 to 500), and no other field' end
    -- The Pound (0515): letterPrice, fileHours, staleHours, lettersMost and rulingsPerDay, each a whole number in its bound, and no other field (engine/rules/instance.ts poundRule says the same).
    when 'pound' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['letterPrice', 'fileHours', 'staleHours', 'lettersMost', 'rulingsPerDay']))
        and setting_whole(v -> 'letterPrice', 1, 10000) and setting_whole(v -> 'fileHours', 1, 720) and setting_whole(v -> 'staleHours', 1, 720)
        and setting_whole(v -> 'lettersMost', 2, 20) and setting_whole(v -> 'rulingsPerDay', 0, 1000), false)
      then 'an object giving letterPrice (what a letter costs, in hundredths, a whole number from 1 to 10000), fileHours (how long a file takes letters, 1 to 720), staleHours (how long a closed file waits for its ruling, 1 to 720), lettersMost (the most letters a file holds, 2 to 20) and rulingsPerDay (the most rulings in a day, 0 to 1000), and no other field' end
    -- The Pound's waits (0550): an object of takeBack and giveUp, each left out or a span of hours, days or weeks, at most 60 days long, and no other field (engine/rules/instance.ts poundWaitsRule says the same).
    when 'poundWaits' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['takeBack', 'giveUp']) or not (setting_span(e.value, array['hour', 'day', 'week'])
          and setting_whole(e.value -> 'count', 1, case e.value ->> 'unit' when 'hour' then 1000 when 'day' then 60 when 'week' then 8 end))), false)
      then 'an object giving takeBack (how long after a character is given up before its player can take it back) and giveUp (how long after it comes out of the Pound before it can be given up), each left out or a span: a unit of hour, day or week and a whole count of at least 1, at most 1000 hours, 60 days or 8 weeks, and no other field' end
    -- The Aura multiplier (0688): exactly reactionsPerPost, days, typicalPosts, least and most, each in its bounds, least and most each a multiple of 0.05 (engine/rules/instance.ts auraMultiplierRule says the same). The casts wait behind the types.
    when 'auraMultiplier' then case when not coalesce(case when jsonb_typeof(v) = 'object' and jsonb_typeof(v -> 'reactionsPerPost') = 'number'
          and jsonb_typeof(v -> 'least') = 'number' and jsonb_typeof(v -> 'most') = 'number'
        then not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['reactionsPerPost', 'days', 'typicalPosts', 'least', 'most']))
          and setting_positive(v -> 'reactionsPerPost') and (v ->> 'reactionsPerPost')::numeric <= 100
          and setting_whole(v -> 'days', 1, 90) and setting_whole(v -> 'typicalPosts', 1, 1000)
          and (v ->> 'least')::numeric between 0.05 and 1 and (v ->> 'least')::numeric % 0.05 = 0
          and (v ->> 'most')::numeric between 1 and 10 and (v ->> 'most')::numeric % 0.05 = 0 end, false)
      then 'an object giving reactionsPerPost (the average reactions a post at which the multiplier is 1, above 0 and at most 100), days (how many days are averaged, a whole number from 1 to 90), typicalPosts (how many posts at that average are mixed in, a whole number from 1 to 1000), least (a multiple of 0.05 from 0.05 to 1) and most (a multiple of 0.05 from 1 to 10), and no other field' end
    -- Job health (0450): some of the scheduled jobs, each a grace of whole minutes from 1 to 1440; a job left out keeps its default.
    when 'jobGraceMinutes' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-outbox', 'kayfabb-requests', 'kayfabb-log-check']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts, kayfabb-outbox, kayfabb-requests, kayfabb-log-check), each a grace of a whole number of minutes from 1 to 1440' end
    when 'pool' then setting_pool(v)
    when 'modBots' then setting_modbots(v)
    -- How long a conferred request waits for a meeting, and how many a meeting reads (0424): setting_staffrequests.
    when 'staffRequests' then setting_staffrequests(v)
    when 'warnBar' then setting_warnbar(v)
    when 'pronouns' then case when not pronouns_hold(pronouns_lowered(v)) then 'an object of five words of 1 to 12 letters each (an apostrophe or a hyphen between two letters is allowed) and a plural, true or false' end
    when 'apology' then setting_apology(v)
    when 'conduct' then setting_conduct(v)
    when 'conductVersion' then case when not setting_whole(v, 1) then 'a whole number, at least 1 (the version of the code of conduct)' end
    when 'conductSections' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) is distinct from 'string' or btrim(e #>> '{}', E' \t\n\r\f\v') = ''), false)
      then 'an array of section keys, each a non-blank string' end
    when 'cosmetics' then setting_cosmetics(v)
    -- The pack an account's first character is given (0377): the key of a pack, or null for none. That it names a fixed pack of the instance is the instance check's (engine/rules/instance.ts) and
    -- welcome_pack_kind's: a name that is no fixed pack grants nothing.
    when 'startingPack' then case when not (jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}', E' \t\n\r\f\v') <> '')) then 'the key of a fixed pack, or null for none' end
    when 'modelTiers' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'strong') = 'string' and btrim(v ->> 'strong', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'steady') = 'string' and btrim(v ->> 'steady', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'light') = 'string' and btrim(v ->> 'light', E' \t\n\r\f\v') <> '', false)
      then 'an object naming a model id for "strong", for "steady" and for "light"' end
    -- A persona's daily recap (the staff recap design, sections 1, 4 and 7; engine/rules/instance.ts recapRule, in the same words): each factor a number above 1, every other field a whole number, at least 1, with the ceilings.
    when 'recap' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'pivotalSiteFactor') = 'number' and (v ->> 'pivotalSiteFactor')::numeric > 1
        and jsonb_typeof(v -> 'pivotalCrowdFactor') = 'number' and (v ->> 'pivotalCrowdFactor')::numeric > 1
        and setting_whole(v -> 'pivotalCrowdLeast', 1) and setting_whole(v -> 'diaryDays', 1, 30) and setting_whole(v -> 'itemsMost', 1, 12)
        and setting_whole(v -> 'looseEndsMost', 1, 8) and setting_whole(v -> 'changesMost', 1, 10) and setting_whole(v -> 'looseEndDays', 1, 30)
        and setting_whole(v -> 'threadsMost', 1) and setting_whole(v -> 'postsMost', 1) and setting_whole(v -> 'repliesMost', 1), false)
      then 'an object of pivotalSiteFactor and pivotalCrowdFactor, each a number above 1, and of pivotalCrowdLeast, diaryDays, itemsMost, looseEndsMost, changesMost, looseEndDays, threadsMost, postsMost and repliesMost, each a whole number, at least 1 (diaryDays and looseEndDays at most 30, itemsMost at most 12, looseEndsMost at most 8, changesMost at most 10)' end
    -- The Door (the one-account plan, Task 3; engine/rules/instance.ts doorRule, in the same words): every field given, none beyond them.
    when 'door' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['ipHeader', 'perIp', 'perAddress', 'minSeconds', 'throwaway']))
        and (v -> 'ipHeader' = 'null'::jsonb or (jsonb_typeof(v -> 'ipHeader') = 'string' and (v ->> 'ipHeader') ~ '^[a-z0-9-]{1,64}$'))
        and setting_whole(v -> 'perIp', 1, 1000) and setting_whole(v -> 'perAddress', 1, 1000)
        and setting_whole(v -> 'minSeconds', 0, 60) and jsonb_typeof(v -> 'throwaway') = 'boolean', false)
      then 'an object giving ipHeader (null, or a header name of 1 to 64 lowercase letters, digits and hyphens), perIp and perAddress (whole numbers from 1 to 1000), minSeconds (a whole number from 0 to 60) and throwaway (true or false)' end
    -- The link signals (engine/rules/instance.ts linkSignalsRule): the votes a link needs, the days they are counted over, the share one author must hold, and the days a network is remembered.
    when 'linkSignals' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['votes', 'days', 'share', 'networkDays']))
        and setting_whole(v -> 'votes', 1, 10000) and setting_whole(v -> 'days', 1, 365) and setting_whole(v -> 'networkDays', 1, 365)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0 and (v ->> 'share')::numeric <= 1, false)
      then 'an object giving votes (a whole number from 1 to 10000), days and networkDays (whole numbers from 1 to 365) and share (a number above 0 and at most 1)' end
    else null
  end;
  if new.key = 'phases' then
    shape := 'an object of honeymoon, reign and meltdown, each holding its numbers (honeymoon and meltdown also their days) as whole numbers, at least 1';
    if jsonb_typeof(v) <> 'object' then raise exception 'phases is %', shape using errcode = '23514'; end if;
    foreach phase in array array['honeymoon', 'reign', 'meltdown'] loop
      if jsonb_typeof(v -> phase) is distinct from 'object' then raise exception 'phases is %; "%" is missing', shape, phase using errcode = '23514'; end if;
      foreach pkey in array case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                                 else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end loop
        if not setting_whole(v -> phase -> pkey, 1) then raise exception 'phases is %; "%.%" is not', shape, phase, pkey using errcode = '23514'; end if;
      end loop;
      select k into pkey from jsonb_object_keys(v -> phase) k
        where k <> all (case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                             else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end) limit 1;
      if pkey is not null then raise exception 'phases is %; "%.%" is not a number a phase holds', shape, phase, pkey using errcode = '23514'; end if;
    end loop;
  end if;
  -- The least a poll may last is held against the most, whichever is written (the other's row is read as it stands; a row that is not a span is that row's own refusal, never this one).
  if why is null and new.key = 'pollLastsMin' and setting_span((select g.value from settings g where g.key = 'pollLastsMax'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) > span_interval((select g.value from settings g where g.key = 'pollLastsMax')) then
    why := 'a span no longer than pollLastsMax';
  end if;
  if why is null and new.key = 'pollLastsMax' and setting_span((select g.value from settings g where g.key = 'pollLastsMin'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) < span_interval((select g.value from settings g where g.key = 'pollLastsMin')) then
    why := 'a span no shorter than pollLastsMin';
  end if;
  if why is not null then raise exception '% is %', new.key, why using errcode = '23514'; end if;
  return new;
end $function$
;
