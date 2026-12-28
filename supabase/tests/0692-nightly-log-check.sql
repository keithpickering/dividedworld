-- The nightly check of `landed` (supabase/migrations/0692_nightly_log_check.sql; #2735). Two sessions at once are in 0692-nightly-log-check-race.sql.
--
--  1. landed_refs_between over all time names what landed_refs() names, all fourteen kinds present; and the walk's parts, end to end, name it too
--  2. each kind's row, missing, wrong in each column and extra, planted old: found and mended within the nights the migration states, by the definition, and nothing else is written
--  3. drift in what is new is mended the next night, wherever the walks are; so is a settlement's, on an old card
--  4. the record: a night that finds something keeps when and how many; one that finds none keeps the last that did; the walks turn over
--  5. a failure raises with the SQLSTATE alone, and moves no walk
--  6. an instance that grows by more than a night's least part: a pass ends in its nights all the same, Acts that land during the run or after the last Act included; a night at its ceiling still takes a part of each, and says it is behind
--  7. a night's reads are its part's, and not the instance's
--  8. the job: scheduled daily, its heartbeat, its grace; the Jobs page's read shows the record to an admin alone; no API role reaches any of it

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.at(n numeric) returns timestamptz language sql immutable as $$ select timestamptz '2026-03-01 00:00:00+00' + n * interval '1 minute' $$;
create function pg_temp.drift() returns text language sql as $$ select string_agg(what || ' ' || ref || ': ' || why, '; ') from landed_drift() $$;

-- A night, a day after the last: a run by its parts, as the job's procedure drives it (that commits, so it is in the race file). How many rows it found.
create function pg_temp.night(newest integer default 50000, least_acts integer default 20000, least_rows integer default 10000, pass integer default 30, ceiling interval default '60 seconds', part integer default 2000) returns integer language plpgsql as $$
declare parts integer := 0; began timestamptz;
begin
  update landed_check set walk_began = walk_began - interval '1 day', key_began = key_began - interval '1 day' where one;
  perform start_landed_check(newest, least_acts, least_rows, pass);
  began := (select run_began from landed_check);
  while check_landed_part(part, part, ceiling) loop
    parts := parts + 1;
    if parts > 200 then raise exception 'the run never ends: %', (select to_jsonb(c) from landed_check c); end if;
  end loop;
  return coalesce((select c.found from landed_check c where c.found_at = began), 0);
end $$;

select tests.unbecome();

-- Every kind of row, from rows written as the game's writers leave them, in March 2026. The names used below are kept in lc_one.
create temp table lc_one (what text, ref text);
do $$
declare
  ann uuid := tests.account('lc-ann'); bob uuid := tests.account('lc-bob'); boss uuid := tests.account('lc-boss');
  a uuid := tests.character(ann, 'Lc Ann', 'alpha', '2025-01-01Z'); a2 uuid := tests.character(ann, 'Lc Ann Two', 'alpha', '2025-01-01Z');
  b uuid := tests.character(bob, 'Lc Bob', 'alpha', '2025-01-01Z'); m uuid;
  t uuid := tests.thread('Lc thread'); t_m uuid := tests.thread('Lc moved'); season bigint := (select id from seasons order by id limit 1);
  pa uuid; pb uuid; k uuid; k2 uuid; duel uuid; score uuid; poll uuid; trap uuid; lock_back uuid; spr uuid; s bigint; aw uuid; n integer;
begin
  insert into admins (account) values (boss);
  insert into move_kinds (key, structural, shapes_board, lasting) values ('moveThread', false, false, true) on conflict (key) do nothing;
  insert into characters (name, staff, staff_kind, debuted_at, created_at) values ('Lc Mod', 'lc-mod', 'persona', '2025-01-01Z', '2025-01-01Z') returning id into m;
  insert into settlements (starts_at, ends_at, season, applied_at) values ('2026-02-01Z', '2026-02-02Z', season, '2026-02-02 01:00Z');
  pa := tests.post(a, t, 'Ann.', pg_temp.at(1)); pb := tests.post(b, t, 'Bob.', pg_temp.at(2));
  perform tests.post(a, t_m, 'Ann opens.', pg_temp.at(3));
  -- play, save, write
  k := tests.act(b, 'card', t, '{"card": "splat"}', pa, pg_temp.at(10));
  insert into effect_state (play, state, saved_by, saved_at) values (k, '{"scrub": 1}', a, pg_temp.at(11));
  insert into card_texts (play, version, text, created_at) values (k, pa, 'Words.', pg_temp.at(12));
  -- an end: endCast, endMine
  k2 := tests.act(b, 'card', t, '{"card": "sweetie"}', pa, pg_temp.at(13));
  perform set_config('kayfabb.card_end_writer', 'on', true);
  perform tests.act(null, 'card_end', t, '{"why": "reversed", "by": "admin"}', k2, pg_temp.at(14));
  perform set_config('kayfabb.card_end_writer', '', true);
  -- setEnd, sprung and taken back; caught
  trap := tests.act(b, 'set', t, '{}', pb, pg_temp.at(20));
  insert into face_down (play, account, card, post, thread, round, ends_at) values (trap, bob, 'sweetie', pb, t, (select id from settlements order by id desc limit 1), '2099-01-01Z');
  spr := tests.act(b, 'spring', t, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', trap), pb, pg_temp.at(21));
  k2 := tests.act(a, 'card', t, jsonb_build_object('card', 'splat', 'caught', trap), pb, pg_temp.at(22));
  insert into card_ledger (account, card, kind, act, price, at) values (ann, 'splat', 'played', k2, 7, pg_temp.at(22.5));
  lock_back := tests.act(a, 'set', t, '{}', pa, pg_temp.at(23));
  insert into face_down (play, account, card, post, thread, round, ends_at) values (lock_back, ann, 'sweetie', pa, t, (select id from settlements order by id desc limit 1), '2099-01-01Z');
  perform tests.act(a, 'take_back', t, jsonb_build_object('set', lock_back), pa, pg_temp.at(24));
  -- duel, scoredAs
  duel := tests.act(a, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'character', 'character', b, 'targetName', 'Lc Bob'), pb, pg_temp.at(30));
  insert into play_reach (play, reach, "character", ends_at, started_at) values (duel, 'character', b, '2099-01-01Z', pg_temp.at(30));
  insert into settlements (starts_at, ends_at, season, applied_at) values (pg_temp.at(31), pg_temp.at(32), season, pg_temp.at(33)) returning id into s;
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, target_ban) values (s, duel, a, b, 2, 1,
    tests.act(null, 'ban', t, jsonb_build_object('character', b, 'days', 1, 'until', pg_temp.at(5000), 'season', 1, 'play_act', duel,
      'duel', jsonb_build_object('card', 'sweetie', 'caster', a, 'target', b, 'caster_amount', 2, 'target_amount', 1)), null, pg_temp.at(33)));
  perform set_config('kayfabb.warn_writer', '', true);
  score := tests.act(a2, 'card', t, '{"card": "sweetie"}', pb, pg_temp.at(34));
  insert into settlements (starts_at, ends_at, season, applied_at) values (pg_temp.at(35), pg_temp.at(36), season, pg_temp.at(37)) returning id into s;
  insert into scored_as (settlement, "character", class_key, play) values (s, a2, 'beta', score);
  -- close, moved
  poll := tests.act(a, 'poll', t, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', pa, pg_temp.at(40));
  perform tests.act(null, 'poll_close', t, '{"by": "admin"}', poll, pg_temp.at(41));
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act(m, 'move', t_m, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', t_m, 'board', (select id from boards where slug = 'the-system'))), null, pg_temp.at(42));
  perform set_config('kayfabb.staff_writer', '', true);
  -- lost, reversed, beltBack
  insert into trophy_kinds (key, name, belt) values ('lc-belt', 'Lc Belt', true), ('lc-pet', 'Lc Pet', false);
  insert into trophy_awards (trophy, character, by, at) values ('lc-belt', b, 'admin', pg_temp.at(50)), ('lc-pet', b, 'admin', pg_temp.at(50));
  insert into trophy_awards (trophy, character, by, at) values ('lc-belt', a, 'admin', pg_temp.at(51)) returning id into aw;
  insert into trophy_reversals (award, at, by) values (aw, pg_temp.at(52), boss);
  -- Padding, so that a walk has several parts: 20 posts between and after.
  for n in 1..20 loop perform tests.post(b, t, 'Post ' || n, pg_temp.at(60 + n)); end loop;
  set constraints all immediate;
  set constraints all deferred;
  insert into lc_one select distinct on (l.what) l.what, l.ref from landed l order by l.what, l.ref;
  perform pg_temp.expect((select count(*) from lc_one) = 14, 'the fixture lacks a kind: ' || (select string_agg(what, ', ') from lc_one));
  perform pg_temp.expect(pg_temp.drift() is null, 'the fixture drifts: ' || pg_temp.drift());
  -- A night's share goes by the planner's counts, which a rollback leaves as the last analyze set them: an earlier file's would do for this one's.
  analyze acts; analyze landed;
end $$;

-- ---- 1. The names ----
do $$
declare wrong text; from_at timestamptz := '-infinity'; to_at timestamptz; parts integer := 0;
begin
  select string_agg(coalesce(x.what, y.what) || ' ' || coalesce(x.ref, y.ref), ', ') into wrong
    from (select * from landed_refs_between('-infinity', 'infinity')) x full join (select distinct * from landed_refs()) y on y.what = x.what and y.ref = x.ref where x.what is null or y.what is null;
  perform pg_temp.expect(wrong is null, 'landed_refs_between and landed_refs name different things: ' || wrong);
  perform pg_temp.expect((select count(distinct what) from landed_refs()) = 14, 'landed_refs() names fewer than the fourteen kinds');
  create temp table lc_parts (what text, ref text);
  loop
    to_at := coalesce((select created_at from acts where created_at >= from_at order by created_at offset 3 limit 1), 'infinity');
    insert into lc_parts select * from landed_refs_between(from_at, to_at);
    parts := parts + 1;
    exit when to_at = 'infinity';
    from_at := to_at + interval '1 microsecond';
  end loop;
  perform pg_temp.expect(parts > 5, 'the walk had ' || parts || ' parts');
  perform pg_temp.expect(not exists (select * from landed_refs() except select * from lc_parts), 'a name falls between two parts of the walk');
end $$;

-- ---- 2. Old drift of every kind ----

-- Nights until nothing drifts, 5 new Acts, 7 Acts and 4 rows a night; at most `most`.
create function pg_temp.nights(label text, most integer) returns integer language plpgsql as $$
declare n integer := 0; found_rows integer := 0;
begin
  while pg_temp.drift() is not null loop
    if n >= most then raise exception '%: still drifts after % nights: %', label, n, pg_temp.drift(); end if;
    found_rows := found_rows + pg_temp.night(5, 7, 4);
    n := n + 1;
  end loop;
  if found_rows is distinct from 1 then raise exception '%: % rows were found, not 1', label, found_rows; end if;
  return n;
end $$;

do $$
declare
  k record; fault text; n integer; slowest integer := 0;
  acts_nights integer := ceil((select count(*) from acts) / 7.0) + 1; rows_nights integer := ceil((select count(*) from landed) / 4.0) + 1;
  kept jsonb; stranger uuid := gen_random_uuid(); acts_were jsonb;
begin
  select jsonb_agg(to_jsonb(l) order by l.what, l.ref, l."character") into kept from landed l;
  select jsonb_agg(to_jsonb(a) order by a.id) into acts_were from acts a;
  perform pg_temp.expect(acts_nights > 5 and rows_nights > 4, 'the walks are too short to show anything');
  for k in select * from lc_one order by what loop
    foreach fault in array array['missing', 'at', 'held_at', 'by', 'by_at', 'extra on the name', 'extra with no source'] loop
      -- One row of the name (a duel has two).
      case fault
        when 'missing' then delete from landed l where (l.what, l.ref, l."character") = (select x.what, x.ref, x."character" from landed x where x.what = k.what and x.ref = k.ref order by x."character" limit 1);
        when 'at' then update landed l set at = at + interval '1 second' where (l.what, l.ref, l."character") = (select x.what, x.ref, x."character" from landed x where x.what = k.what and x.ref = k.ref order by x."character" limit 1);
        when 'held_at' then update landed l set held_at = held_at - interval '1 second' where (l.what, l.ref, l."character") = (select x.what, x.ref, x."character" from landed x where x.what = k.what and x.ref = k.ref order by x."character" limit 1);
        when 'by' then update landed l set by = stranger where (l.what, l.ref, l."character") = (select x.what, x.ref, x."character" from landed x where x.what = k.what and x.ref = k.ref order by x."character" limit 1);
        when 'by_at' then update landed l set by_at = coalesce(by_at, at) + interval '1 second' where (l.what, l.ref, l."character") = (select x.what, x.ref, x."character" from landed x where x.what = k.what and x.ref = k.ref order by x."character" limit 1);
        when 'extra on the name' then insert into landed values (k.what, k.ref, stranger, pg_temp.at(1), pg_temp.at(1), null, null);
        else insert into landed values (k.what, case when k.what in ('write', 'scoredAs') then '999999999' else stranger::text end, stranger, pg_temp.at(1), pg_temp.at(1), null, null);
      end case;
      perform pg_temp.expect(pg_temp.drift() is not null, k.what || ', ' || fault || ': nothing was planted');
      n := pg_temp.nights(k.what || ', ' || fault, case when fault = 'missing' then acts_nights else rows_nights end);
      slowest := greatest(slowest, n);
      perform pg_temp.expect((select jsonb_agg(to_jsonb(l) order by l.what, l.ref, l."character") from landed l) = kept, k.what || ', ' || fault || ': landed is not as it was');
    end loop;
  end loop;
  perform pg_temp.expect(slowest > 2, 'every fault was found in ' || slowest || ' nights: the walks were not what found them');
  perform pg_temp.expect((select jsonb_agg(to_jsonb(a) order by a.id) from acts a) = acts_were, 'the check changed an Act');
  -- What a night that mends writes: landed and its own record, counted by the transaction's own statistics.
  create temp table lc_wrote as select t.relname, t.n_tup_ins + t.n_tup_upd + t.n_tup_del as n from pg_stat_xact_user_tables t where t.schemaname = 'public';
  delete from landed where what = 'duel' or what = 'save';
  perform pg_temp.expect(pg_temp.night() = 3, 'the duel and the save were not found');
  perform pg_temp.expect((select string_agg(t.relname::text, ',' order by t.relname::text) from pg_stat_xact_user_tables t join lc_wrote w on w.relname = t.relname where t.schemaname = 'public' and t.n_tup_ins + t.n_tup_upd + t.n_tup_del > w.n) = 'landed,landed_check',
    'the check wrote elsewhere: ' || (select string_agg(t.relname::text, ',') from pg_stat_xact_user_tables t join lc_wrote w on w.relname = t.relname where t.schemaname = 'public' and t.n_tup_ins + t.n_tup_upd + t.n_tup_del > w.n));
end $$;

-- ---- 3. What is new ----
do $$
declare a uuid := (select id from characters where name = 'Lc Ann'); b uuid := (select id from characters where name = 'Lc Bob'); t uuid := tests.thread('Lc new'); p uuid; k uuid; s bigint; w text; spot integer; old_card uuid := gen_random_uuid();
begin
  p := tests.post(a, t, 'New.');
  k := tests.act(b, 'card', t, '{"card": "splat"}', p);
  insert into effect_state (play, state, saved_by) values (k, '{"scrub": 1}', a);
  -- A settlement of today, of an old card.
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '2 hours', now() - interval '1 hour', (select id from seasons order by id limit 1), now()) returning id into s;
  insert into scored_as (settlement, "character", class_key, play) select s, x."character", 'beta', x.play from scored_as x where x.settlement <> s limit 1;
  for spot in 1..8 loop
    foreach w in array array['play', 'save', 'scoredAs'] loop
      delete from landed where what = w and ref = case when w = 'scoredAs' then s::text else k::text end;
      perform pg_temp.expect(found, w || ' had no row to take away');
    end loop;
    perform pg_temp.expect(pg_temp.night(5, 1, 1) = 3, 'new drift was not found the next night, with the walks at step ' || spot);
    perform pg_temp.expect(pg_temp.drift() is null, 'new drift was not mended the next night');
  end loop;
  -- After a good run, new means since two days before it, however few that leaves.
  insert into job_runs (job, last_ok_at) values ('kayfabb-log-check', now()) on conflict (job) do update set last_ok_at = excluded.last_ok_at;
  delete from landed where what = 'play' and ref = k::text;
  perform pg_temp.expect(pg_temp.night(1000, 1, 1) = 1, 'drift since the last good run was not found');
  delete from landed where what = 'play' and ref = (select ref from lc_one where what = 'play');
  update landed_check set walk_from = 'infinity', after_what = 'zz' where one;
  perform pg_temp.expect(pg_temp.night(1000, 1, 1) = 0, 'an old row was read as new');
  -- However long ago the good run was, no more than the newest Acts.
  update job_runs set last_ok_at = '2020-01-01Z' where job = 'kayfabb-log-check';
  update landed_check set walk_from = 'infinity', after_what = 'zz', after_ref = '' where one;
  perform pg_temp.expect(pg_temp.night(5, 1, 1) = 0, 'after a long stop, a night read past the newest Acts');
  -- And the two days before the good run: the card is a day older than this one.
  update job_runs set last_ok_at = now() + interval '1 day' where job = 'kayfabb-log-check';
  delete from landed where what = 'play' and ref = k::text;
  update landed_check set walk_from = 'infinity', after_what = 'zz', after_ref = '' where one;
  perform pg_temp.expect(pg_temp.night(1000, 1, 1) = 1, 'drift of the day before the last good run was not found');
  update job_runs set last_ok_at = now() where job = 'kayfabb-log-check';
  perform refresh_landed('play', (select ref from lc_one where what = 'play'));
end $$;

-- A run cut off before what is new was all looked at is gone on with from there by the next, so that a time limit shorter than the new part cannot stop every night at the same place.
do $$
declare first timestamptz; cut timestamptz;
begin
  update job_runs set last_ok_at = '2020-01-01Z' where job = 'kayfabb-log-check';
  perform start_landed_check();
  first := (select new_at from landed_check);
  perform check_landed_part(7);
  perform check_landed_part(7);
  cut := (select new_at from landed_check);
  perform pg_temp.expect(cut > first, 'two parts of what is new did not come on');
  perform start_landed_check();
  perform pg_temp.expect((select new_at = cut from landed_check), 'a run after one that was cut off begins what is new at ' || (select new_at from landed_check) || ' again');
  while check_landed_part() loop null; end loop;
  perform start_landed_check();
  perform pg_temp.expect((select new_at = first from landed_check), 'a run after one that ended does not look at what is new again');
  while check_landed_part() loop null; end loop;
  update job_runs set last_ok_at = now() where job = 'kayfabb-log-check';
end $$;

-- Runs that are always cut off after one part of a walk take the walks in turn, so that neither stands still.
do $$
declare r landed_check%rowtype;
begin
  update landed_check set walk_from = '-infinity', after_what = '', after_ref = '' where one;
  for n in 1..2 loop
    perform start_landed_check(1, 7, 4);
    perform check_landed_part();  -- what is new
    perform check_landed_part(7, 4);
  end loop;
  select * into r from landed_check;
  perform pg_temp.expect(r.walk_from > '-infinity' and r.after_what > '', 'after two runs cut off in their first walk, the walks stand at ' || to_jsonb(r)::text);
  -- And where every second run is cut off before it has come to a walk.
  update landed_check set run_began = null, walk_from = '-infinity', after_what = '', after_ref = '' where one;
  update job_runs set last_ok_at = '2020-01-01Z' where job = 'kayfabb-log-check';
  for n in 1..4 loop
    perform start_landed_check(10, 7, 4);
    perform check_landed_part(7, 4);
    if n % 2 = 1 then perform pg_temp.expect((select new_at is not null from landed_check), 'what is new was one part');
    else perform check_landed_part(7, 4); end if;
  end loop;
  select * into r from landed_check;
  perform pg_temp.expect(r.walk_from > '-infinity' and r.after_what > '', 'with every second run cut off before the walks, they stand at ' || to_jsonb(r)::text);
  update job_runs set last_ok_at = now() where job = 'kayfabb-log-check';
end $$;

-- A walk that fails every time does not stop the other: a row whose ref is no name, which landed_rows raises on, and the walk over the sources comes on all the same.
do $$
declare r landed_check%rowtype; n integer; was timestamptz; came integer := 0;
begin
  insert into landed values ('caught', 'oops', (select id from characters where name = 'Lc Ann'), now(), now(), null, null);
  update landed_check set walk_from = '-infinity', walk_began = null, after_what = '', after_ref = '' where one;
  for n in 1..6 loop
    was := (select walk_from from landed_check);
    perform start_landed_check(1, 7, 1000);
    perform check_landed_part();  -- what is new
    -- What a run commits before it fails: its first part, or nothing where that is the one that fails.
    begin
      perform check_landed_part(7, 1000);
    exception when invalid_text_representation then null; end;
    if (select walk_from from landed_check) > was then came := came + 1; end if;
  end loop;
  perform pg_temp.expect(came >= 3, 'beside a walk that always fails, the other came on in ' || came || ' of 6 runs');
  -- A run past its ceiling, after one that was cut off, takes a part of each still.
  delete from landed where ref = 'oops';
  for n in 1..2 loop
    perform start_landed_check(1, 7, 4);
    perform check_landed_part();
    update landed_check set walk_from = '-infinity', walk_began = now(), after_what = '', after_ref = '' where one;
    perform check_landed_part(7, 4);
    perform start_landed_check(1, 7, 4);
    perform check_landed_part();
    update landed_check set walk_from = '-infinity', walk_began = now(), after_what = '', after_ref = '' where one;
    while check_landed_part(7, 4, '0') loop null; end loop;
    select * into r from landed_check;
    perform pg_temp.expect(r.walk_from > '-infinity' and r.after_what > '', 'a run past its ceiling, after one cut off, took no part of a walk: ' || to_jsonb(r)::text);
    perform start_landed_check(1, 7, 4);
    while check_landed_part() loop null; end loop;
  end loop;
end $$;

-- ---- 4. The record ----
do $$
declare r landed_check%rowtype; was landed_check%rowtype; seen integer := 0; n integer;
begin
  delete from landed_check where true;
  perform pg_temp.expect(pg_temp.night() = 0, 'a sound list was found wrong');
  select * into r from landed_check;
  perform pg_temp.expect(r.found_at is null and r.found is null and r.mended is null, 'a run that found nothing says it found something');
  delete from landed where what = 'duel';
  perform pg_temp.expect(pg_temp.night() = 2, 'the duel''s two rows were not both counted');
  select * into r from landed_check;
  perform pg_temp.expect(r.found_at > now() and r.found = 2 and r.mended = 2, 'the record of a mend is ' || to_jsonb(r)::text);
  update landed_check set found_at = '2026-05-01Z' where one;
  perform pg_temp.night();
  select * into r from landed_check;
  perform pg_temp.expect(r.found_at = '2026-05-01Z' and r.found = 2 and r.mended = 2, 'a run that found nothing changed the last that did: ' || to_jsonb(r)::text);
  -- Both walks turn over: each passes its start again.
  update landed_check set walk_from = '-infinity', after_what = '', after_ref = '' where one;
  for n in 1..60 loop
    select * into was from landed_check;
    perform pg_temp.night(1, 7, 4);
    select * into r from landed_check;
    perform pg_temp.expect(r.walk_from is distinct from was.walk_from and (r.after_what, r.after_ref) is distinct from (was.after_what, was.after_ref), 'a walk stood still');
    if r.walk_from = '-infinity' then seen := seen | 1; end if;
    if r.after_what = '' then seen := seen | 2; end if;
  end loop;
  perform pg_temp.expect(seen = 3, 'a walk never started over');
end $$;

-- A part's mending ends after its second. With a mend that takes longer, the names left are gone on with at once; past the night's ceiling they are left, each walk stays, and the next night mends them.
do $$
declare r landed_check%rowtype; body text := pg_get_functiondef('refresh_landed(text, text)'::regprocedure); slow text := replace(body, '  delete from landed l', E'  perform pg_sleep(1.05);\n  delete from landed l');
  broken constant text := $q$delete from landed where what = 'duel' or (what = 'save' and ref = (select e.play::text from effect_state e order by e.saved_at desc limit 1))$q$;  -- today's save; an older one lies behind the walk
begin
  perform pg_temp.expect(slow <> body, 'refresh_landed has no place for the pause');
  update landed_check set walk_from = '-infinity', after_what = '', after_ref = '' where one;
  perform pg_temp.night(1, 7, 4);
  update job_runs set last_ok_at = '2020-01-01Z' where job = 'kayfabb-log-check';  -- so that both are new
  execute broken;
  execute slow;
  perform start_landed_check();
  perform check_landed_part();
  select * into r from landed_check;
  perform pg_temp.expect(r.run_mended = 2 and r.found = 2 and r.new_at is not null and pg_temp.drift() is not null, 'a part past its second left ' || to_jsonb(r)::text);
  perform pg_temp.expect(pg_temp.night() = 1 and pg_temp.drift() is null, 'the names a part left were not gone on with');
  execute broken;
  -- What is new is gone on with whatever the time; a walk past the night's ceiling is not.
  perform start_landed_check();
  perform check_landed_part(ceiling => '0');
  select * into r from landed_check;
  perform pg_temp.expect(r.run_mended = 2 and r.new_at is not null, 'a new part past its second and the night''s ceiling left ' || to_jsonb(r)::text);
  update landed_check set new_at = null, walk_from = '-infinity', key_first = false where one;
  execute broken;
  perform check_landed_part(ceiling => '0');
  select * into r from landed_check;
  perform pg_temp.expect(r.walk_due = 0 and r.walk_from = '-infinity' and cardinality(r.left_refs) = 2, 'a walk past its second and the night''s ceiling left ' || to_jsonb(r)::text);
  execute body;
  perform pg_temp.night();
  perform pg_temp.expect(pg_temp.drift() is null, 'the next night did not mend what was left');
  update job_runs set last_ok_at = now() where job = 'kayfabb-log-check';
end $$;

-- ---- 5. A failure ----
do $$
declare said text; state text; was landed_check%rowtype; now_is landed_check%rowtype; k uuid := (select ref::uuid from lc_one where what = 'play');
begin
  perform pg_temp.night(1, 7, 4);
  select * into was from landed_check;
  delete from landed where what = 'play';
  alter function landed_rows(text, text) rename to landed_rows_kept;
  create function public.landed_rows(what text, ref text) returns setof landed language plpgsql stable as $f$ begin raise exception 'the secret is %', ref using errcode = 'P0002'; end $f$;
  begin
    perform pg_temp.night(100, 1000, 1000);
    raise exception 'a broken definition was a good run' using errcode = 'XX999';
  exception when others then
    get stacked diagnostics said = message_text, state = returned_sqlstate;
  end;
  perform pg_temp.expect(state = 'P0002' and said = 'the check of the log''s list did not finish (P0002)', 'the failure says: ' || state || ' ' || said);
  drop function public.landed_rows(text, text);
  alter function landed_rows_kept(text, text) rename to landed_rows;
  select * into now_is from landed_check;
  perform pg_temp.expect((now_is.walk_from, now_is.after_what, now_is.after_ref, now_is.found_at) is not distinct from (was.walk_from, was.after_what, was.after_ref, was.found_at), 'a run that failed moved a walk');
  perform refresh_landed(n.what, n.ref) from landed_refs() n where n.what = 'play';
  perform pg_temp.expect(pg_temp.drift() is null, 'the test left drift');
end $$;

-- ---- 6. An instance that grows faster than a night's least part ----
-- 5 Acts and 4 rows a night at least, a pass of 6 nights, and 9 plays (18 Acts, 9 rows) more every night: a walk of 5 falls 13 further behind each time. What is broken lies past both walks, and past what is new.
do $$
declare
  a uuid := (select id from characters where name = 'Lc Ann'); b uuid := (select id from characters where name = 'Lc Bob'); t uuid := tests.thread('Lc growth');
  old_save uuid; p uuid; n integer := 0; i integer; turned integer := 0; r landed_check%rowtype;
begin
  for i in 1..60 loop
    p := tests.post(a, t, 'Before ' || i, now() - interval '90 days' + i * interval '1 minute');
    old_save := tests.act(b, 'card', t, '{"card": "splat"}', p, now() - interval '90 days' + i * interval '1 minute' + interval '1 second');
  end loop;
  insert into effect_state (play, state, saved_by) values (old_save, '{"scrub": 1}', a);
  perform pg_temp.expect(pg_temp.drift() is null, 'the growing instance drifts before it starts');
  delete from landed_check where true;
  delete from landed where what = 'save';
  insert into landed values ('write', '999999999', a, now(), now(), null, null);
  while pg_temp.drift() is not null loop
    perform pg_temp.expect(n < 6, 'with more Acts a night than its least part, after a pass of 6 nights: ' || pg_temp.drift());
    for i in 1..9 loop
      p := tests.post(a, t, 'Grown ' || n || ' ' || i, now() - interval '80 days' + n * interval '1 day' + i * interval '1 minute');
      perform tests.act(b, 'card', t, '{"card": "splat"}', p, now() - interval '80 days' + n * interval '1 day' + i * interval '1 minute' + interval '1 second');
    end loop;
    perform pg_temp.night(1, 5, 4, 6);
    n := n + 1;
  end loop;
  perform pg_temp.expect(n > 2, 'the growing instance was mended in ' || n || ' nights: the walks were not what found it');
  -- And every pass after it ends in its nights too.
  update landed_check set walk_from = '-infinity', walk_began = null, after_what = '', after_ref = '', key_began = null where one;
  for n in 1..18 loop
    for i in 1..9 loop
      p := tests.post(a, t, 'More ' || n || ' ' || i, now() - interval '60 days' + n * interval '1 day' + i * interval '1 minute');
      perform tests.act(b, 'card', t, '{"card": "splat"}', p, now() - interval '60 days' + n * interval '1 day' + i * interval '1 minute' + interval '1 second');
    end loop;
    perform pg_temp.night(1, 5, 4, 6);
    select * into r from landed_check;
    perform pg_temp.expect(coalesce(r.walk_took, 0) <= 6 and coalesce(r.key_took, 0) <= 6 and coalesce(r.walk_began > now() - interval '5 days', true) and coalesce(r.key_began > now() - interval '5 days', true) and (r.walk_began is null) = (r.walk_from = '-infinity') and (r.key_began is null) = (r.after_what = ''), 'after night ' || n || ' the walks stand at ' || to_jsonb(r)::text);
    if r.walk_began is null then turned := turned | 1; end if;
    if r.key_began is null then turned := turned | 2; end if;
  end loop;
  perform pg_temp.expect(turned = 3, 'a walk never ended a pass in 18 nights');
end $$;

-- A pass's last night, two Acts to a part and one more landing before each: the pass ends that night, and what lay behind the count is looked at.
do $$
declare a uuid := (select id from characters where name = 'Lc Ann'); t uuid := tests.thread('Lc last night'); n integer := 0; r landed_check%rowtype;
begin
  update landed_check set walk_began = now() - interval '29 days', walk_from = (select x.created_at from acts x order by x.created_at desc offset 20 limit 1), walk_took = null where one;
  perform start_landed_check(1, 5, 4, 30);
  loop
    perform tests.post(a, t, 'During ' || n, clock_timestamp());
    exit when not check_landed_part(2, 4);
    n := n + 1;
    perform pg_temp.expect(n < 200, 'a night beside a player who posts never ends');
  end loop;
  select * into r from landed_check;
  perform pg_temp.expect(r.walk_began is null and r.walk_took = 30, 'with a post landing during a pass''s last night, the walk stands at ' || to_jsonb(r)::text);
end $$;

-- A part whose last Act is the last there is: what is dated after it (a settlement's row, here two minutes from now) is looked at before the pass ends.
do $$
declare s bigint; n integer := 0; was timestamptz := (select last_ok_at from job_runs where job = 'kayfabb-log-check');
begin
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '4 hours', now() - interval '3 hours', (select id from seasons order by id limit 1), now() + interval '2 minutes') returning id into s;
  insert into scored_as (settlement, "character", class_key, play) select s, x."character", 'beta', x.play from scored_as x where x.settlement <> s limit 1;
  delete from landed where what = 'scoredAs' and ref = s::text;
  perform pg_temp.expect(found, 'the late settlement had no row to take away');
  update job_runs set last_ok_at = now() + interval '9 days' where job = 'kayfabb-log-check';  -- so that nothing is new
  update landed_check set walk_began = null, walk_from = (select x.created_at from acts x order by x.created_at desc offset 11 limit 1) where one;
  loop
    perform pg_temp.night(1, 12, 4);
    n := n + 1;
    exit when (select walk_began is null from landed_check);
    perform pg_temp.expect(n < 5, 'the walk did not end its pass');
  end loop;
  perform pg_temp.expect(pg_temp.drift() is null, 'a pass that ended on the last Act went by what is dated after it: ' || pg_temp.drift());
  update job_runs set last_ok_at = was where job = 'kayfabb-log-check';
end $$;

-- A night whose ceiling has gone by before it starts still takes a part of each walk, so every pass ends; and one that took too many nights is said on the Jobs page, while it goes on and after.
do $$
declare n integer := 0; j record; boss uuid := tests.account('lc-boss-three'); r landed_check%rowtype; seen_now boolean := false;
begin
  insert into admins (account) values (boss);
  delete from landed_check where true;
  loop
    perform pg_temp.night(1, 5, 9, 30, '0', 5);
    n := n + 1;
    select * into r from landed_check;
    perform tests.become(boss);
    select x.behind, x.behind_now into j from admin_jobs() x where x.job = 'kayfabb-log-check';
    perform tests.unbecome();
    exit when r.walk_took is not null and r.key_took is not null;
    if n <= 30 then perform pg_temp.expect(j.behind is null, 'on night ' || n || ' the page says ' || to_jsonb(j)::text);
    elsif r.walk_began is not null then seen_now := true; perform pg_temp.expect(j.behind = n and j.behind_now, 'on night ' || n || ' of a pass the page says ' || to_jsonb(j)::text); end if;
    perform pg_temp.expect(n < 200, 'a night past its ceiling took no part of a walk: ' || to_jsonb(r)::text);
  end loop;
  perform pg_temp.expect(seen_now and r.walk_took > 30, 'the pass took ' || r.walk_took || ' nights: too few to show anything');
  perform pg_temp.expect(j.behind = greatest(r.walk_took, r.key_took) and not j.behind_now, 'after a pass of ' || r.walk_took || ' nights the page says ' || to_jsonb(j)::text);
  -- Nothing is behind for the time of day: the night a pass is on is that of its last run.
  update landed_check set walk_took = null, key_took = null, key_began = null, walk_began = now() - interval '29 days 14 hours', last_run = now() - interval '14 hours' where one;
  perform tests.become(boss);
  perform pg_temp.expect((select x.behind is null from admin_jobs() x where x.job = 'kayfabb-log-check'), 'fourteen hours after a pass''s thirtieth night it is behind');
  perform tests.unbecome();
  update landed_check set walk_began = null, walk_took = 30, key_took = 30 where one;
  perform tests.become(boss);
  perform pg_temp.expect((select x.behind is null from admin_jobs() x where x.job = 'kayfabb-log-check'), 'a pass of 30 nights is behind');
  perform tests.unbecome();
end $$;

-- ---- 7. A night's cost ----

-- The rows of a table read so far in this transaction (by index or in sequence), as 0655-jobs-page-read.sql counts them.
create function pg_temp.reads(t regclass) returns bigint language sql as $$
  select pg_stat_get_xact_tuples_returned(t) + coalesce((select sum(pg_stat_get_xact_tuples_returned(i.indexrelid)) from pg_index i where i.indrelid = t), 0)::bigint
$$;
create function pg_temp.grow(cards integer, days_ago integer) returns void language plpgsql as $$
declare a uuid := (select id from characters where name = 'Lc Ann'); b uuid := (select id from characters where name = 'Lc Bob'); t uuid := (select thread from acts where "character" = a and kind = 'post' order by created_at limit 1);
begin
  set local session_replication_role = replica;
  with p as (insert into acts (id, "character", kind, thread, payload, seq, created_at)
             select gen_random_uuid(), a, 'post', t, '{"body": "Grown."}', 1000000 * days_ago + g, now() - days_ago * interval '1 day' + g * interval '2 seconds' from generate_series(1, cards) g returning id, created_at)
  insert into acts (id, "character", kind, thread, target_act_id, payload, created_at) select gen_random_uuid(), b, 'card', t, p.id, '{"card": "splat"}', p.created_at + interval '1 second' from p;
  set local session_replication_role = origin;
  insert into landed select w.* from landed_refs() n cross join lateral landed_rows(n.what, n.ref) w where n.what = 'play' on conflict do nothing;
  analyze acts; analyze landed;
end $$;
do $$
declare size integer; before bigint[]; cost bigint[]; part numeric[]; whole bigint;
begin
  foreach size in array array[4000, 12000] loop
    perform pg_temp.grow(size, case size when 4000 then 100 else 50 end);
    update landed_check set walk_from = '-infinity', walk_began = null, after_what = '', after_ref = '', key_began = null where one;
    perform pg_temp.night(200, 300, 100);  -- past the fixture's own rows, onto the grown ones
    part := array[greatest(300, ceil((select reltuples from pg_class where oid = 'acts'::regclass) / 25)), greatest(100, ceil((select reltuples from pg_class where oid = 'landed'::regclass) / 25))];
    before := array[pg_temp.reads('acts'), pg_temp.reads('landed')];
    perform pg_temp.expect(pg_temp.night(200, 300, 100) = 0, 'the grown list drifts');
    cost := array[pg_temp.reads('acts') - before[1], pg_temp.reads('landed') - before[2]];
    perform pg_temp.expect(cost[1] between part[1] and 12 * (part[1] + 200) and cost[2] between part[2] and 8 * (part[1] + part[2] + 200), 'BOUND a night read ' || cost[1] || ' entries of acts for a part of ' || part[1] || ', and ' || cost[2] || ' of landed for a part of ' || part[2] || ', with ' || size || ' more cards');
  end loop;
  before := array[pg_temp.reads('acts')];
  perform count(*) from landed_drift();
  whole := pg_temp.reads('acts') - before[1];
  perform pg_temp.expect(whole > 30000, 'the meter saw the whole check read ' || whole || ' entries: it cannot tell a bound');
end $$;

-- ---- 8. The job, its read and who reaches it ----
do $$
declare c record; r record; f record; who text; boss uuid := tests.account('lc-boss-two'); ann uuid := tests.account('lc-player'); said text;
begin
  insert into admins (account) values (boss);
  select * into c from cron.job where jobname = 'kayfabb-log-check';
  perform pg_temp.expect(c.schedule = '13 9 * * *' and c.command = 'call public.check_landed()', 'the job is ' || coalesce(c.schedule || ' ' || c.command, 'not scheduled'));
  -- The bounds the job runs with, which it takes from the defaults: the cases above give their own.
  perform pg_temp.expect(pg_get_function_arguments('start_landed_check'::regproc) = 'newest_acts integer DEFAULT 50000, least_acts integer DEFAULT 20000, least_rows integer DEFAULT 10000, pass_nights integer DEFAULT landed_pass_nights()'
    and pg_get_function_arguments('check_landed_part'::regproc) = 'part_acts integer DEFAULT 2000, part_rows integer DEFAULT 2000, ceiling interval DEFAULT ''00:01:00''::interval',
    'the job''s bounds are ' || pg_get_function_arguments('start_landed_check'::regproc) || '; ' || pg_get_function_arguments('check_landed_part'::regproc));
  perform pg_temp.expect((select 'lock_timeout=100ms' = any (proconfig) from pg_proc where oid = 'mend_landed'::regproc), 'a mend may wait for a player''s write longer than a tenth of a second');
  delete from job_runs where job = 'kayfabb-log-check';
  perform schedule_log_check();
  perform pg_temp.expect(exists (select 1 from job_runs where job = 'kayfabb-log-check' and last_ok_at is null), 'scheduling the job did not begin its row');
  perform pg_temp.expect((select count(*) from cron.job where jobname = 'kayfabb-log-check') = 1, 'the job is scheduled twice');
  delete from landed where what = 'duel';
  perform pg_temp.night();
  insert into settings (key, value) values ('jobGraceMinutes', '{"kayfabb-log-check": 30}') on conflict (key) do update set value = excluded.value;

  perform tests.become(boss);
  select j.found_at, j.found, j.mended into r from admin_jobs() j where j.job = 'kayfabb-log-check';
  perform pg_temp.expect(r.found_at > now() and r.found = 2 and r.mended = 2, 'an admin is shown ' || to_jsonb(r)::text);
  perform pg_temp.expect((select count(*) from admin_jobs() j where j.job <> 'kayfabb-log-check' and num_nonnulls(j.found_at, j.found, j.mended, j.behind, j.behind_now) > 0) = 0, 'another job shows the check''s record');
  perform tests.become(ann);
  begin
    perform admin_jobs();
    raise exception 'a player read the jobs' using errcode = 'XX999';
  exception when others then get stacked diagnostics said = message_text; end;
  perform tests.unbecome();
  perform pg_temp.expect(said = 'only an admin reads the jobs', 'a player''s read says: ' || said);

  perform pg_temp.expect(not has_function_privilege('anon', 'admin_jobs()', 'execute') and has_function_privilege('authenticated', 'admin_jobs()', 'execute'), 'admin_jobs is not granted as it was');
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    for f in select p.oid::regprocedure as fn from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('landed_refs_between', 'landed_drift_in', 'mend_landed', 'landed_pass_nights', 'landed_nights', 'start_landed_check', 'check_landed_part', 'check_landed', 'schedule_log_check') loop
      perform pg_temp.expect(not has_function_privilege(who, f.fn, 'execute'), who || ' may call ' || f.fn);
    end loop;
    perform pg_temp.expect(not has_table_privilege(who, 'landed_check', 'select, insert, update, delete, truncate'), who || ' reaches landed_check');
  end loop;
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'landed_check'::regclass), 'landed_check has no row-level security');
end $$;
