-- Two writes at once leave landed as the Acts say (supabase/migrations/0685_landed.sql; docs/plans/2026-12-27-log-page-reads-plan.md, Task 1). Each race holds the first write uncommitted while the second is sent, sees the second
-- wait, then commits the first, so the order is the test's own and not the scheduler's:
--   * one effect saved twice at once: the second save's refresh meets the first's row and leaves one, at its own time;
--   * a belt given to two characters at once: without the trophy's lock each award would refresh with the other unseen and the loser's `lost` row would be missing;
--   * an award taken back beside a later award of the belt: without the lock the later award's `lost` row would name the holder just taken back;
--   * a trophy made a belt beside an award of it: without the lock the award would read a cup, and have no `lost` row.
-- Committed rows, so every name is this file's (ldr...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- Waits until a dblink query carrying `marker` waits on a lock.
create function pg_temp.waits(marker text) returns void language plpgsql as $$
declare tries integer := 0;
begin
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where datname = current_database() and query like '%' || marker || '%' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    tries := tries + 1;
    if tries > 1200 then raise exception 'the statement marked % never waited', marker; end if;
    perform pg_sleep(0.025);
  end loop;
end $$;

-- `first` runs on one connection and stays uncommitted; `second` is sent on another and must wait; `first` commits and `second` finishes.
create function pg_temp.race_held(first text, second text) returns void language plpgsql as $$
begin
  perform extensions.dblink_connect('ldr_a', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('ldr_b', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('ldr_a', 'begin');
  perform extensions.dblink_exec('ldr_a', first);
  perform extensions.dblink_send_query('ldr_b', '/* ldr_second */ ' || second);
  perform pg_temp.waits('ldr_second');
  perform extensions.dblink_exec('ldr_a', 'commit');
  perform * from extensions.dblink_get_result('ldr_b') as x(n text);
  perform * from extensions.dblink_get_result('ldr_b') as x(n text);
  perform extensions.dblink_disconnect('ldr_a');
  perform extensions.dblink_disconnect('ldr_b');
end $$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); t uuid := gen_random_uuid(); p uuid := gen_random_uuid(); k uuid := gen_random_uuid();
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'ldr-ann@test.invalid'), (%2$L, 'ldr-bob@test.invalid');
    insert into accounts (id) values (%1$L), (%2$L);
    insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, 'Ldr Ann', now(), now()), (%4$L, %2$L, 'Ldr Bob', now(), now()), (%5$L, %2$L, 'Ldr Bob Two', now(), now());
    insert into class_history (character, class_key, started_at) values (%3$L, 'alpha', now()), (%4$L, 'alpha', now()), (%5$L, 'alpha', now());
    insert into threads (id, board, title) select %6$L, bd.id, 'Ldr' from boards bd where bd.slug = 'general';
    insert into acts (id, character, kind, thread, payload) values (%7$L, %3$L, 'post', %6$L, '{"body": "Saved on."}');
    insert into acts (id, character, kind, thread, target_act_id, payload) values (%8$L, %4$L, 'card', %6$L, %7$L, '{"card": "splat"}');
    insert into trophy_kinds (key, name, belt) values ('ldr-belt', 'Ldr Belt', true);
  $sql$, ann, bob, a, b, c, t, p, k));

  perform pg_temp.race_held(
    format($q$insert into effect_state (play, state, saved_by, saved_at) values (%L, '{"scrub": 1}', %L, clock_timestamp())$q$, k, a),
    format($q$insert into effect_state (play, state, saved_by, saved_at) values (%L, '{"scrub": 2}', %L, clock_timestamp()) on conflict (play) do update set state = excluded.state, saved_at = excluded.saved_at$q$, k, a));
  perform pg_temp.expect((select count(*) from landed where what = 'save' and ref = k::text) = 1, 'two saves at once did not leave one row');
  perform pg_temp.expect((select at from landed where what = 'save' and ref = k::text) = (select saved_at from effect_state where play = k), 'the row is not at the last save');
  perform pg_temp.expect(not exists (select 1 from landed_drift() d where d.ref = k::text), 'two saves at once drifted');

  perform pg_temp.race_held(
    format($q$insert into trophy_awards (trophy, character, by, at) values ('ldr-belt', %L, 'admin', now())$q$, a),
    format($q$insert into trophy_awards (trophy, character, by, at) values ('ldr-belt', %L, 'admin', now())$q$, b));
  perform pg_temp.expect(exists (select 1 from landed where what = 'lost' and "character" = a), 'the belt''s loser has no row');
  perform pg_temp.expect(not exists (select 1 from landed_drift()), 'two awards of one belt at once drifted: ' || (select coalesce(string_agg(what || ' ' || why, ', '), '') from landed_drift()));

  perform tests.commit(format($sql$
    insert into trophy_kinds (key, name, belt) values ('ldr-back', 'Ldr Back', true), ('ldr-cup', 'Ldr Cup', false);
    insert into trophy_awards (trophy, character, by, at) values ('ldr-back', %1$L, 'admin', now() - interval '3 days'), ('ldr-back', %2$L, 'admin', now() - interval '2 days'), ('ldr-cup', %1$L, 'admin', now() - interval '3 days');
  $sql$, a, b));
  perform pg_temp.race_held(
    format($q$insert into trophy_reversals (award, at, by) select id, now() - interval '1 day', %L from trophy_awards where trophy = 'ldr-back' and "character" = %L$q$, ann, b),
    format($q$insert into trophy_awards (trophy, character, by, at) values ('ldr-back', %L, 'admin', now())$q$, c));
  perform pg_temp.expect(not exists (select 1 from landed_drift()), 'an award taken back beside a later one drifted: ' || (select coalesce(string_agg(what || ' ' || why, ', '), '') from landed_drift()));

  perform pg_temp.race_held(
    $q$update trophy_kinds set belt = true where key = 'ldr-cup'$q$,
    format($q$insert into trophy_awards (trophy, character, by, at) values ('ldr-cup', %L, 'admin', now())$q$, b));
  perform pg_temp.expect(exists (select 1 from landed l join trophy_awards w on w.id::text = l.ref where w.trophy = 'ldr-cup' and l.what = 'lost' and l."character" = a), 'a cup made a belt beside an award: no lost row');
  perform pg_temp.expect(not exists (select 1 from landed_drift()), 'a cup made a belt beside an award drifted: ' || (select coalesce(string_agg(what || ' ' || why, ', '), '') from landed_drift()));
end $$;
