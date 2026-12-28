-- Ownership over time (supabase/migrations/0514_character_owners.sql; docs/plans/2026-12-21-the-pound-plan.md, Task 2), beside the plan's 0515-character-owners.acceptance.sql, which holds the Spec's
-- table, the first row, the agreement at commit and the plain refusals. This file holds what that one leaves open:
--   * two moves, two stays, and a move beside a creation, at once;
--   * what a move held uncommitted leaves alone;
--   * move_mask's refusals for a null or unknown argument, and a move where the constraints are set immediate;
--   * the guards under session_replication_role = replica, and what service_role may run and may not write;
--   * the slot a waiting mask frees, on create_character and restore_character, and the words without one;
--   * the reads by index at some thousands of rows.
-- The accounts and characters are this file's own (co..., Co ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.said(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;

-- A committed account holding `n` masks, "<tag> 1" to "<tag> n".
create function pg_temp.roster(tag text, n integer) returns uuid language plpgsql as $$
declare u uuid := gen_random_uuid();
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, %2$L); insert into accounts (id, created_at) values (%1$L, '2000-01-01');
    do $f$ begin perform tests.character(%1$L, %3$L || ' ' || g) from generate_series(1, %4$s) g; end $f$ $sql$, u, tag || '@test.invalid', tag, n));
  return u;
end $$;
create function pg_temp.mask(named text) returns uuid language sql as $$ select id from characters where name = named $$;

-- `first` runs in a transaction that stays open; `second` is sent beside it and seen to wait, or to answer; then the first commits. Answers whether the second waited, and its error.
create function pg_temp.held(first text, second text) returns jsonb language plpgsql as $$
declare tries integer := 0; waited boolean; got text;
begin
  perform extensions.dblink_connect('co_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('co_s', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('co_h', 'begin');
  perform * from extensions.dblink('co_h', first) as x(n text);
  perform extensions.dblink_send_query('co_s', format('select public.co_try(%L) /* co_s */', second));
  loop
    perform pg_stat_clear_snapshot();
    waited := exists (select 1 from pg_stat_activity where datname = current_database() and query like '%co_s */' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    exit when waited or extensions.dblink_is_busy('co_s') = 0;
    tries := tries + 1;
    if tries > 1200 then raise exception 'the second statement neither waited nor answered'; end if;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('co_h', 'commit');
  select r into got from extensions.dblink_get_result('co_s') as x(r text);
  perform * from extensions.dblink_get_result('co_s') as x(r text);
  perform extensions.dblink_disconnect('co_h');
  perform extensions.dblink_disconnect('co_s');
  return jsonb_build_object('waited', waited, 'said', got);
end $$;

-- ---- At once. Committed rows, so first. ----
do $$
declare
  a1 uuid; a2 uuid; src uuid; full5 uuid; other5 uuid; m uuid; m1 uuid; m2 uuid; t uuid := gen_random_uuid(); act uuid := gen_random_uuid(); got text[]; h jsonb; landed integer;
begin
  perform tests.commit('create function public.co_try(stmt text) returns text language plpgsql as $f$ begin set local lock_timeout = ''20s''; execute stmt; return null; exception when others then return sqlerrm; end $f$');
  src := pg_temp.roster('co-src', 6); a1 := pg_temp.roster('co-one', 0); a2 := pg_temp.roster('co-two', 0); full5 := pg_temp.roster('co-five', 5); other5 := pg_temp.roster('co-mixed', 5);
  m := pg_temp.mask('co-src 1'); m1 := pg_temp.mask('co-src 2'); m2 := pg_temp.mask('co-src 3');

  -- One mask, two accounts, one first instant: one move.
  got := tests.race_service(format('select move_mask(%L, %L, null, %L)', m, a1, '2030-01-01'), format('select move_mask(%L, %L, null, %L)', m, a2, '2030-01-01'));
  select count(*) into landed from unnest(got) s where s is null;
  perform pg_temp.expect(landed = 1 and coalesce(got[1], got[2]) like 'a move is later%', format('two moves of one mask at once: %s', got));
  perform pg_temp.expect((select count(*) from character_owners where "character" = m) = 2, 'two moves of one mask left other than one move');

  -- One slot, two moves to it: one lands.
  got := tests.race_service(format('select move_mask(%L, %L, null)', m1, full5), format('select move_mask(%L, %L, null)', m2, full5));
  select count(*) into landed from unnest(got) s where s is null;
  perform pg_temp.expect(landed = 1 and coalesce(got[1], got[2]) = 'a player runs at most 6 characters', format('two moves to one free slot: %s', got));
  perform pg_temp.expect((select count(*) from characters where owner = full5) = 6, 'two moves to one free slot passed the cap');

  -- A move and a creation for one free slot.
  got := tests.race_as(other5, 'select create_character(''Co Raced'', ''alpha'')', null, format('select move_mask(%L, %L, null)', pg_temp.mask('co-src 4'), other5));
  select count(*) into landed from unnest(got) s where s is null;
  perform pg_temp.expect(landed = 1 and coalesce(got[1], got[2]) = 'a player runs at most 6 characters', format('a move beside a creation: %s', got));
  perform pg_temp.expect((select count(*) from characters where owner = other5) = 6, 'a move beside a creation passed the cap');

  -- Two stays of one mask: the second waits for the first and is refused.
  perform tests.commit(format('insert into threads (id, board, title) select %L, b.id, ''Co race'' from boards b where b.slug = ''general''; insert into acts (id, character, kind, thread, payload) values (%L, %L, ''post'', %L, ''{"body": "x"}'')', t, act, pg_temp.mask('co-src 5'), t));
  h := pg_temp.held(format('insert into pound_stays (character, owner, class_key, act) values (%L, %L, ''alpha'', %L) returning id::text', pg_temp.mask('co-src 5'), src, act),
                    format('insert into pound_stays (character, owner, class_key, act) values (%L, %L, ''alpha'', %L)', pg_temp.mask('co-src 5'), src, act));
  perform pg_temp.expect((h ->> 'waited')::boolean and h ->> 'said' = 'that character already has an open stay', format('two stays at once: %s', h));
  perform pg_temp.expect((select count(*) from pound_stays where "character" = pg_temp.mask('co-src 5')) = 1, 'two stays at once left other than one');

  -- A move held uncommitted leaves a post by the mask, and a read of it, alone.
  h := pg_temp.held(format('select move_mask(%L, %L, null)::text', pg_temp.mask('co-src 6'), a1),
                    format('select tests.post(%L, %L, ''beside'')', pg_temp.mask('co-src 6'), t));
  perform pg_temp.expect(not (h ->> 'waited')::boolean and h ->> 'said' is null, format('a post by a moving mask: %s', h));
  h := pg_temp.held(format('select move_mask(%L, %L, null)::text', pg_temp.mask('co-src 6'), a2),
                    format('select owner from characters where id = %L', pg_temp.mask('co-src 6')));
  perform pg_temp.expect(not (h ->> 'waited')::boolean and h ->> 'said' is null, format('a read of a moving mask: %s', h));

  -- The agreement, on a mask that is committed, so that no check its own creation queued stands in for the one asked here: a bare owner, and a bare row, each refused by its own table's trigger.
  got[1] := pg_temp.said(format('do $x$ begin update characters set owner = %L where id = %L; set constraints all immediate; end $x$', a1, pg_temp.mask('co-src 5')));
  perform pg_temp.expect(got[1] like '23514 %', 'a bare owner on a committed mask: ' || coalesce(got[1], 'it passed'));
  got[1] := pg_temp.said(format('do $x$ begin insert into character_owners ("character", owner, from_at) values (%L, %L, now()); set constraints all immediate; end $x$', pg_temp.mask('co-src 5'), a1));
  perform pg_temp.expect(got[1] like '23514 %', 'a bare row on a committed mask: ' || coalesce(got[1], 'it passed'));
end $$;

-- ---- Refusals, immediate constraints, guards and grants. ----
do $$
declare
  a uuid := tests.account('co-r-a'); b uuid := tests.account('co-r-b');
  m uuid := tests.character(a, 'Co R Mask'); n bigint; tbl text; said text; stmt text;
begin
  n := (select count(*) from character_owners);
  foreach stmt in array array[
    format('select move_mask(null, %L, null)', b), format('select move_mask(%L, null, null)', m), format('select move_mask(%L, %L, null, null)', m, b), format('select move_mask(%L, %L, null, %L)', m, b, 'infinity'),
    format('select move_mask(%L, %L, null)', gen_random_uuid(), b), format('select move_mask(%L, %L, null)', m, gen_random_uuid())] loop
    said := pg_temp.said(stmt);
    perform pg_temp.expect(said ~ '^(P0002|22023) ', format('%s: %s', stmt, coalesce(said, 'it landed')));
  end loop;
  perform pg_temp.expect((select count(*) from character_owners) = n and (select owner from characters where id = m) = a, 'a refused move wrote');

  -- Where the caller has set the constraints immediate, a new mask and a move still pass.
  set constraints all immediate;
  said := pg_temp.said(format('select tests.character(%L, %L)', b, 'Co R Now'));
  perform pg_temp.expect(said is null, 'a new mask under immediate constraints: ' || said);
  said := pg_temp.said(format('select move_mask(%L, %L, null)', m, b));
  perform pg_temp.expect(said is null, 'a move under immediate constraints: ' || said);
  set constraints all deferred;

  insert into pound_stays (character, owner, class_key, act) values (m, b, 'alpha', tests.post(m, tests.thread('Co R')));
  insert into pound_leaves (stay, how) select id, 'retired' from pound_stays where "character" = m;

  perform set_config('session_replication_role', 'replica', true);
  foreach tbl in array array['character_owners', 'pound_stays', 'pound_leaves'] loop
    said := pg_temp.said(format('update %I set %I = now() where true', tbl, case when tbl = 'character_owners' then 'from_at' else 'at' end));
    perform pg_temp.expect(said like '%never edited or removed%', format('an update of %s as a replica: %s', tbl, coalesce(said, 'it landed')));
    said := pg_temp.said(format('delete from %I where true', tbl));
    perform pg_temp.expect(said like '%never edited or removed%', format('a delete from %s as a replica: %s', tbl, coalesce(said, 'it landed')));
    said := pg_temp.said(format('truncate %I cascade', tbl));
    perform pg_temp.expect(said like '%never edited or removed%', format('a truncate of %s as a replica: %s', tbl, coalesce(said, 'it landed')));
  end loop;
  perform set_config('session_replication_role', 'origin', true);

  perform tests.become_service();
  perform pg_temp.expect(held_by(m, b, now()) and not waiting(m) and exists (select 1 from stretches_of(b)), 'service_role does not read through the three reads');
  said := pg_temp.said(format('select move_mask(%L, %L, null, now() + interval %L)', m, a, '1 second'));
  perform pg_temp.expect(said is null, 'service_role cannot move a mask: ' || said);
  foreach tbl in array array['character_owners', 'pound_stays', 'pound_leaves'] loop
    perform pg_temp.expect(exists (select 1 from information_schema.tables where table_name = tbl), tbl);
    foreach stmt in array array[format('insert into %I select * from %I', tbl, tbl), format('update %I set %I = now() where true', tbl, case when tbl = 'character_owners' then 'from_at' else 'at' end), format('delete from %I where true', tbl)] loop
      said := pg_temp.said(stmt);
      perform pg_temp.expect(said like '42501 %', format('service_role: %s: %s', stmt, coalesce(said, 'it landed')));
    end loop;
  end loop;
  perform tests.unbecome();
end $$;

-- ---- A waiting mask's slot. ----
do $$
declare
  c uuid := tests.account('co-w'); adm uuid := tests.account('co-w-admin'); t uuid := tests.thread('Co W'); w uuid; old uuid; said text;
begin
  insert into admins (account) values (adm);
  old := tests.character(c, 'Co W Old');
  update characters set retired_at = now() where id = old;
  w := tests.character(c, 'Co W Waits');
  for i in 1..5 loop perform tests.character(c, 'Co W Live ' || i); end loop;

  perform tests.become(c);
  said := pg_temp.said('select create_character(''Co W Seventh'', ''alpha'')');
  perform tests.become(adm);
  perform pg_temp.expect(said = 'P0001 a player runs at most 6 characters', format('a seventh with none waiting: %s', said));
  said := pg_temp.said(format('select restore_character(%L)', old));
  perform pg_temp.expect(said = 'P0001 its player already runs 6 characters; one retired frees a slot', format('a restore with none waiting: %s', said));
  perform tests.unbecome();
  -- An owner written as it was is no move, so a full roster does not refuse it.
  said := pg_temp.said(format('update characters set owner = owner where owner = %L', c));
  perform pg_temp.expect(said is null, 'an owner written as it was, on a full roster: ' || said);

  insert into pound_stays (character, owner, class_key, act) values (w, c, 'alpha', tests.post(w, t));
  perform tests.become(adm);
  said := pg_temp.said(format('select restore_character(%L)', old));
  perform pg_temp.expect(said is null, 'a restore beside a waiting mask: ' || said);
  perform tests.unbecome();
  update characters set retired_at = now() where id = old;
  perform tests.become(c);
  said := pg_temp.said('select create_character(''Co W Seventh'', ''alpha'')');
  perform pg_temp.expect(said is null, 'a creation beside a waiting mask: ' || said);
  said := pg_temp.said('select create_character(''Co W Eighth'', ''alpha'')');
  perform pg_temp.expect(said = 'P0001 a player runs at most 6 characters', format('an eighth: %s', said));
  perform tests.unbecome();
end $$;

-- ---- The reads at some thousands of rows. The keys are skipped (a replica's write), since only the plans are read. ----
do $$
declare who uuid := gen_random_uuid(); one uuid := gen_random_uuid(); plan text; before record; after record;
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into character_owners ("character", owner, from_at) select gen_random_uuid(), gen_random_uuid(), '-infinity' from generate_series(1, 5000);
  insert into character_owners ("character", owner, from_at) select one, gen_random_uuid(), timestamptz '2000-01-01' + g * interval '1 hour' from generate_series(1, 2000) g;
  insert into character_owners ("character", owner, from_at) values (one, who, '2001-01-01');
  insert into pound_stays (character, owner, class_key, act) select gen_random_uuid(), who, 'alpha', gen_random_uuid() from generate_series(1, 5000);
  perform set_config('session_replication_role', 'origin', true);
  analyze character_owners;
  analyze pound_stays;

  execute format('explain (format json) select * from stretches_of(%L)', who) into plan;
  perform pg_temp.expect(plan not like '%Function Scan%' and plan like '%character_owners_owner%' and plan like '%character_owners_pkey%' and plan not like '%Seq Scan%', 'stretches_of is not inlined onto the indexes: ' || plan);

  select sum(scans) filter (where rel = 'character_owners') as seq, sum(scans) filter (where rel = 'character_owners_pkey') as key, sum(fetched) filter (where rel = 'character_owners') as rows into before from tests.xstats();
  perform pg_temp.expect(held_by(one, who, '2001-01-01'), 'held_by at the planted row');
  select sum(scans) filter (where rel = 'character_owners') as seq, sum(scans) filter (where rel = 'character_owners_pkey') as key, sum(fetched) filter (where rel = 'character_owners') as rows into after from tests.xstats();
  perform pg_temp.expect(after.key > before.key and after.rows - before.rows <= 2, format('held_by reads by the key and one row: %s then %s', before, after));

  select sum(scans) filter (where rel = 'pound_stays_by_character') as key, sum(fetched) filter (where rel = 'pound_stays') as rows into before from tests.xstats();
  perform pg_temp.expect(not waiting(one), 'waiting of a mask with no stay');
  select sum(scans) filter (where rel = 'pound_stays_by_character') as key, sum(fetched) filter (where rel = 'pound_stays') as rows into after from tests.xstats();
  perform pg_temp.expect(after.key > before.key and after.rows = before.rows, format('waiting reads by the index: %s then %s', before, after));
end $$;
