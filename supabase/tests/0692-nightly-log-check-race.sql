-- The nightly check beside players' writes (supabase/migrations/0692_nightly_log_check.sql; #2735). Each case holds one side open by the test's own hand, so the order is not the scheduler's:
--   1. a save under way when the check runs: the check does not wait for it, writes nothing under it and leaves its walks where they were; the next night finds nothing wrong;
--   2. a belt's trophy held by an award under way: the same, and a name that comes after the belt's is mended that night all the same;
--   3. a save sent while its name is being mended waits for the check's commit alone, and its own time is what stays;
--   4. a take-back that commits in the middle of a mend of its back's name: what the mend wrote over it is undone;
--   5. a row that a writer has under way on the very key being mended: the check gives up on it in a tenth of a second and not at the writer's pleasure, and ends the night there, so that it waits once at most.
-- For 3 and 4 the mend is stopped half way: refresh_landed is given a stop after it has read the definition (its own text, with one statement more), and is put back at the end.
-- Committed rows, so every name is this file's (lcr...). A run that waits for a writer waits for as long as the test holds it, so its time is bounded:
-- kayfabb-sql: alone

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

-- What one statement answers on a connection (its first column, as text).
create function pg_temp.ask(conn text, stmt text) returns text language sql as $$ select n from extensions.dblink(conn, stmt) as x(n text) $$;
create function pg_temp.drift() returns text language sql as $$ select pg_temp.ask('lcr_look', $q$select string_agg(what || ' ' || why, ', ') from landed_drift()$q$) $$;
-- Takes what an async query answered, and its end.
create function pg_temp.answer(conn text) returns text language plpgsql as $$
declare out text;
begin
  select n into out from extensions.dblink_get_result(conn) as x(n text);
  perform * from extensions.dblink_get_result(conn) as x(n text);
  return out;
end $$;

do $$
declare
  url text := current_setting('kayfabb.scratch_url'); body text; stopped text; began timestamptz; took interval; walk text; n text;
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); t uuid := gen_random_uuid(); p uuid := gen_random_uuid(); k uuid := gen_random_uuid(); s uuid := gen_random_uuid();
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'lcr-ann@test.invalid'), (%2$L, 'lcr-bob@test.invalid');
    insert into accounts (id) values (%1$L), (%2$L);
    insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, 'Lcr Ann', now(), now()), (%4$L, %2$L, 'Lcr Bob', now(), now());
    insert into class_history (character, class_key, started_at) values (%3$L, 'alpha', now()), (%4$L, 'alpha', now());
    insert into threads (id, board, title) select %5$L, bd.id, 'Lcr' from boards bd where bd.slug = 'general';
    insert into acts (id, character, kind, thread, payload, created_at) values (%6$L, %3$L, 'post', %5$L, '{"body": "Saved on."}', now() - interval '1 hour');  -- a time of its own, so that a walk of one Act has more to come
    insert into acts (id, character, kind, thread, target_act_id, payload) values (%7$L, %4$L, 'card', %5$L, %6$L, '{"card": "splat"}'), (%8$L, %3$L, 'set', %5$L, %6$L, '{}');
    insert into settlements (starts_at, ends_at, season, applied_at) select '2020-01-01Z', '2020-01-02Z', min(id), '2020-01-02Z' from seasons;
    insert into face_down (play, account, card, post, thread, round, ends_at) select %8$L, %1$L, 'sweetie', %6$L, %5$L, max(id), '2099-01-01Z' from settlements;
    insert into effect_state (play, state, saved_by, saved_at) values (%7$L, '{"scrub": 1}', %3$L, now() - interval '1 hour');
    insert into trophy_kinds (key, name, belt) values ('lcr-belt', 'Lcr Belt', true);
    insert into trophy_awards (trophy, character, by, at) values ('lcr-belt', %3$L, 'admin', now() - interval '2 days'), ('lcr-belt', %4$L, 'admin', now() - interval '1 day');
  $sql$, ann, bob, a, b, t, p, k, s));
  perform extensions.dblink_connect('lcr_look', url); perform extensions.dblink_connect('lcr_check', url); perform extensions.dblink_connect('lcr_player', url); perform extensions.dblink_connect('lcr_gate', url);
  perform pg_temp.expect(pg_temp.drift() is null, 'the fixture drifts');

  -- ---- 1. A save under way. ----
  perform tests.commit(format($q$delete from landed where what = 'save' and ref = %L$q$, k));
  perform extensions.dblink_exec('lcr_player', 'begin');
  perform extensions.dblink_exec('lcr_player', format($q$update effect_state set state = '{"scrub": 2}', saved_at = now() where play = %L$q$, k));
  began := clock_timestamp();
  n := pg_temp.ask('lcr_check', 'select check_landed(50000, 1, 1)');  -- parts so small that a walk that moved would show
  took := clock_timestamp() - began;
  perform pg_temp.expect(n = '1', 'beside a save under way the check found ' || n);
  perform pg_temp.expect(took < interval '5 seconds', 'the check waited for a save: ' || took);
  walk := pg_temp.ask('lcr_look', $q$select concat_ws(' ', walk_from, walk_nights, after_what || after_ref, key_nights, found, mended) from landed_check$q$);
  perform pg_temp.expect(walk = '-infinity 0  0 1 0', 'the check beside a save left ' || walk);
  perform extensions.dblink_exec('lcr_player', 'commit');
  perform pg_temp.expect(pg_temp.drift() is null, 'after the save committed: ' || pg_temp.drift());
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select check_landed()') = '0', 'the next night found something');

  -- ---- 2. An award under way. ----
  perform tests.commit($q$delete from landed where what = 'lost'$q$);
  perform tests.commit(format($q$update landed set at = at - interval '1 day' where what = 'save' and ref = %L$q$, k));
  perform extensions.dblink_exec('lcr_player', 'begin');
  perform extensions.dblink_exec('lcr_player', format($q$insert into trophy_awards (trophy, character, by, at) values ('lcr-belt', %L, 'admin', now())$q$, a));
  began := clock_timestamp();
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select check_landed()') = '2', 'the lost belt and the wrong save were not both found beside an award');
  took := clock_timestamp() - began;
  perform pg_temp.expect(took < interval '5 seconds', 'the check waited for an award: ' || took);
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select count(*)::text from landed where what = 'lost'$q$) = '0', 'the check mended a belt an award was writing');
  perform pg_temp.expect(pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '1', 'the name after the busy belt was not mended');
  perform extensions.dblink_exec('lcr_player', 'commit');
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select check_landed()') = '1' and pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '1', 'the next night did not mend the belt');
  perform pg_temp.expect(pg_temp.drift() is null, 'after the award: ' || pg_temp.drift());

  -- ---- The stop, half way through a mend. ----
  body := pg_get_functiondef('refresh_landed(text, text)'::regprocedure);
  stopped := replace(body, '  delete from landed l', E'  if current_setting(\'application_name\') = \'lcr\' then perform set_config(\'lock_timeout\', \'0\', true); perform pg_advisory_xact_lock(692692); perform set_config(\'lock_timeout\', \'100ms\', true); end if;\n  delete from landed l');
  perform pg_temp.expect(stopped <> body, 'refresh_landed has no place for the stop');
  perform tests.commit(stopped);
  perform extensions.dblink_exec('lcr_check', $q$set application_name = 'lcr'$q$);

  -- ---- 3. A save sent while its name is being mended. ----
  perform tests.commit(format($q$update landed set at = at - interval '1 day' where what = 'save' and ref = %L$q$, k));
  perform extensions.dblink_exec('lcr_gate', 'begin'); perform * from extensions.dblink('lcr_gate', 'select pg_advisory_xact_lock(692692)::text') as x(n text);
  perform extensions.dblink_send_query('lcr_check', '/* lcr_mend */ select check_landed()::text');
  perform pg_temp.waits('lcr_mend');
  perform extensions.dblink_send_query('lcr_player', format($q$/* lcr_save */ update effect_state set state = '{"scrub": 3}', saved_at = now() + interval '1 minute' where play = %L$q$, k));
  perform pg_temp.waits('lcr_save');
  perform extensions.dblink_exec('lcr_gate', 'commit');
  perform pg_temp.expect(pg_temp.answer('lcr_check') = '1', 'the wrong save was not found');
  perform pg_temp.answer('lcr_player');
  perform pg_temp.expect(pg_temp.ask('lcr_look', format($q$select (l.at = e.saved_at)::text from landed l join effect_state e on e.play::text = l.ref where l.what = 'save' and l.ref = %L$q$, k)) = 'true', 'the mend stayed over a later save');
  perform pg_temp.expect(pg_temp.drift() is null, 'a save beside a mend drifted: ' || pg_temp.drift());

  -- ---- 4. A take-back in the middle of a mend of its back. ----
  -- A row nothing says, for the wrong character; the mend reads that the back has no end yet, and then it has one.
  perform tests.commit(format($q$insert into landed values ('setEnd', %L, %L, now(), now(), null, null)$q$, s, b));
  perform extensions.dblink_exec('lcr_gate', 'begin'); perform * from extensions.dblink('lcr_gate', 'select pg_advisory_xact_lock(692692)::text') as x(n text);
  perform extensions.dblink_send_query('lcr_check', '/* lcr_mend */ select check_landed()::text');
  perform pg_temp.waits('lcr_mend');
  perform extensions.dblink_exec('lcr_player', format($q$insert into acts (character, kind, thread, target_act_id, payload) values (%L, 'take_back', %L, %L, jsonb_build_object('set', %L::uuid))$q$, a, t, p, s));
  perform extensions.dblink_exec('lcr_gate', 'commit');
  perform pg_temp.answer('lcr_check');
  perform pg_temp.expect(pg_temp.ask('lcr_look', format($q$select count(*)::text from landed where what = 'setEnd' and ref = %L and "character" = %L$q$, s, a)) = '1', 'the mend took away the row of a take-back that landed beside it');
  perform pg_temp.expect(pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '0', 'the undone mend was counted');
  perform tests.commit(body);
  perform extensions.dblink_exec('lcr_check', 'reset application_name');
  perform pg_temp.ask('lcr_check', 'select check_landed()');
  perform pg_temp.expect(pg_temp.drift() is null, 'the night after a take-back beside a mend: ' || pg_temp.drift());

  -- ---- 5. A row under way on the very key. ----
  perform tests.commit(format($q$delete from landed where what = 'setEnd' and ref = %L$q$, s));
  perform tests.commit(format($q$insert into landed values ('write', '692692692', %L, now(), now(), null, null)$q$, a));  -- a name after it
  perform extensions.dblink_exec('lcr_player', 'begin');
  perform pg_temp.ask('lcr_player', format($q$select refresh_landed('setEnd', %L)::text$q$, s));
  began := clock_timestamp();
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select check_landed()') = '2', 'the missing setEnd and the extra writing were not both found');
  took := clock_timestamp() - began;
  perform pg_temp.expect(took < interval '5 seconds', 'the check waited on another''s row: ' || took);
  perform pg_temp.expect(pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '0', 'the check went on to a name after one it had waited for');
  perform extensions.dblink_exec('lcr_player', 'commit');
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select check_landed()') = '1', 'the night after a wait did not find the extra writing alone');
  perform pg_temp.expect(pg_temp.drift() is null, 'after another''s row committed: ' || pg_temp.drift());

  perform extensions.dblink_disconnect('lcr_look'); perform extensions.dblink_disconnect('lcr_check'); perform extensions.dblink_disconnect('lcr_player'); perform extensions.dblink_disconnect('lcr_gate');
end $$;
