-- The nightly check beside players' writes (supabase/migrations/0692_nightly_log_check.sql; #2735). Each case holds one side open by the test's own hand, so the order is not the scheduler's:
--   1. a save under way when the check runs: the check does not wait for it, writes nothing under it and leaves its walks where they were; the next night finds nothing wrong;
--   2. a belt's trophy held by an award under way: the same, and a name that comes after the belt's is mended that night all the same;
--   3. a save sent while its name is being mended waits for the check's commit alone, and its own time is what stays;
--   4. a take-back that commits in the middle of a mend of its back's name: what the mend wrote over it is undone;
--   5. a row that a writer has under way on the very key being mended: the check gives up on it in a tenth of a second and not at the writer's pleasure, and ends that part's mending there, so that a part waits once at most.
--   6. the job itself, cut off by a time limit in its walk: what is new stays mended, the parts done stay done, no heartbeat, and its lock is let go;
--   7. two runs at once: the second is refused, though the first has committed since it began;
--   8. a walk that fails after the first commit: the job fails, with no heartbeat, and what is new stays mended.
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
  -- A run by its parts in one transaction, so that a writer finds the locks of the whole of it; the job itself, which commits each, is cases 6 to 8.
  perform extensions.dblink_exec('lcr_check', $f$
    create function pg_temp.night(newest integer default 50000, least_acts integer default 20000, least_rows integer default 10000) returns integer language plpgsql as $n$
    declare began timestamptz;
    begin
      perform start_landed_check(newest, least_acts, least_rows);
      began := (select run_began from landed_check);
      while check_landed_part() loop null; end loop;
      return coalesce((select c.found from landed_check c where c.found_at = began), 0);
    end $n$ $f$);
  perform pg_temp.expect(pg_temp.drift() is null, 'the fixture drifts');

  -- ---- 1. A save under way. ----
  perform tests.commit(format($q$update landed set at = at - interval '1 day' where what = 'save' and ref = %L$q$, k));
  perform extensions.dblink_exec('lcr_player', 'begin');
  perform extensions.dblink_exec('lcr_player', format($q$update effect_state set state = '{"scrub": 2}', saved_at = now() where play = %L$q$, k));
  began := clock_timestamp();
  n := pg_temp.ask('lcr_check', 'select pg_temp.night()::text');
  took := clock_timestamp() - began;
  perform pg_temp.expect(n = '1', 'beside a save under way the check found ' || n);
  perform pg_temp.expect(took < interval '5 seconds', 'the check waited for a save: ' || took);
  walk := pg_temp.ask('lcr_look', $q$select concat_ws(' ', walk_from, after_what || after_ref, walk_took, key_took, found, mended) from landed_check$q$);
  perform pg_temp.expect(walk = '-infinity  1 0', 'the check beside a save left ' || walk);
  perform extensions.dblink_exec('lcr_player', 'commit');
  perform pg_temp.expect(pg_temp.drift() is null, 'after the save committed: ' || pg_temp.drift());
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select pg_temp.night()::text') = '0', 'the next night found something');

  -- ---- 2. An award under way. ----
  perform tests.commit($q$delete from landed where what = 'lost'$q$);
  perform tests.commit(format($q$update landed set at = at - interval '1 day' where what = 'save' and ref = %L$q$, k));
  perform extensions.dblink_exec('lcr_player', 'begin');
  perform extensions.dblink_exec('lcr_player', format($q$insert into trophy_awards (trophy, character, by, at) values ('lcr-belt', %L, 'admin', now())$q$, a));
  began := clock_timestamp();
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select pg_temp.night()::text') = '2', 'the lost belt and the wrong save were not both found beside an award');
  took := clock_timestamp() - began;
  perform pg_temp.expect(took < interval '5 seconds', 'the check waited for an award: ' || took);
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select count(*)::text from landed where what = 'lost'$q$) = '0', 'the check mended a belt an award was writing');
  perform pg_temp.expect(pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '1', 'the name after the busy belt was not mended');
  perform extensions.dblink_exec('lcr_player', 'commit');
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select pg_temp.night()::text') = '1' and pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '1', 'the next night did not mend the belt');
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
  perform extensions.dblink_send_query('lcr_check', '/* lcr_mend */ select pg_temp.night()::text');
  perform pg_temp.waits('lcr_mend');
  perform extensions.dblink_send_query('lcr_player', format($q$/* lcr_save */ update effect_state set state = '{"scrub": 3}', saved_at = now() + interval '1 minute' where play = %L$q$, k));
  perform pg_temp.waits('lcr_save');
  perform extensions.dblink_exec('lcr_gate', 'commit');
  perform pg_temp.expect(pg_temp.answer('lcr_check') = '1', 'the wrong save was not found');
  perform pg_temp.answer('lcr_player');
  perform pg_temp.expect(pg_temp.ask('lcr_look', format($q$select (l.at = e.saved_at)::text from landed l join effect_state e on e.play::text = l.ref where l.what = 'save' and l.ref = %L$q$, k)) = 'true', 'the mend stayed over a later save');
  perform pg_temp.expect(pg_temp.drift() is null, 'a save beside a mend drifted: ' || pg_temp.drift());

  -- ---- 4. A take-back in the middle of a mend of its back. ----
  -- The part of the walk over landed alone, since what follows it would come to the name again and put it right. A row nothing says, for the wrong character; the mend reads that the back has no end yet, and then it has one.
  perform tests.commit(format($q$insert into landed values ('setEnd', %L, %L, now(), now(), null, null)$q$, s, b));
  perform tests.commit('select start_landed_check(); update landed_check set new_at = null, walk_due = 0 where one');
  perform extensions.dblink_exec('lcr_gate', 'begin'); perform * from extensions.dblink('lcr_gate', 'select pg_advisory_xact_lock(692692)::text') as x(n text);
  perform extensions.dblink_send_query('lcr_check', '/* lcr_mend */ select check_landed_part()::text');
  perform pg_temp.waits('lcr_mend');
  perform extensions.dblink_exec('lcr_player', format($q$insert into acts (character, kind, thread, target_act_id, payload) values (%L, 'take_back', %L, %L, jsonb_build_object('set', %L::uuid))$q$, a, t, p, s));
  perform extensions.dblink_exec('lcr_gate', 'commit');
  perform pg_temp.answer('lcr_check');
  perform pg_temp.expect(pg_temp.ask('lcr_look', format($q$select count(*)::text from landed where what = 'setEnd' and ref = %L and "character" = %L$q$, s, a)) = '1', 'the mend took away the row of a take-back that landed beside it');
  perform pg_temp.expect(pg_temp.ask('lcr_look', 'select run_mended::text from landed_check') = '0', 'the undone mend was counted');
  perform tests.commit(body);
  perform extensions.dblink_exec('lcr_check', 'reset application_name');
  perform pg_temp.ask('lcr_check', 'select pg_temp.night()::text');
  perform pg_temp.expect(pg_temp.drift() is null, 'the night after a take-back beside a mend: ' || pg_temp.drift());

  -- ---- 5. A row under way on the very key. ----
  perform tests.commit(format($q$delete from landed where what = 'setEnd' and ref = %L$q$, s));
  perform tests.commit(format($q$insert into landed values ('write', '692692692', %L, now(), now(), null, null)$q$, a));  -- a name after it
  perform extensions.dblink_exec('lcr_player', 'begin');
  perform pg_temp.ask('lcr_player', format($q$select refresh_landed('setEnd', %L)::text$q$, s));
  began := clock_timestamp();
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select pg_temp.night()::text') = '2', 'the missing setEnd and the extra writing were not both found');
  took := clock_timestamp() - began;
  perform pg_temp.expect(took < interval '5 seconds', 'the check waited on another''s row: ' || took);
  perform pg_temp.expect(pg_temp.ask('lcr_look', 'select mended::text from landed_check') = '1', 'beside another''s row the extra writing was not mended by the walk that comes to it');
  perform tests.commit(format($q$insert into landed values ('write', '692692692', %L, now(), now(), null, null)$q$, a));
  perform pg_temp.expect(pg_temp.ask('lcr_check', format($q$select concat_ws(' ', mended, finished) from mend_landed(array['setEnd', 'write'], array[%L, '692692692'])$q$, s)) = '0 f', 'a part went on to a name after one it had waited for');
  perform extensions.dblink_exec('lcr_player', 'commit');
  perform pg_temp.expect(pg_temp.ask('lcr_check', 'select pg_temp.night()::text') = '1', 'the night after a wait did not find the extra writing alone');
  perform pg_temp.expect(pg_temp.drift() is null, 'after another''s row committed: ' || pg_temp.drift());

  -- ---- 6. A run cut off by a time limit in its walk. ----
  -- The walk over landed is made to wait at a gate; the parts before it have committed.
  body := pg_get_functiondef('check_landed_part(integer, integer, interval)'::regprocedure);
  stopped := replace(body, E'  elsif phase = \'key\' then\n    size', E'  elsif phase = \'key\' then\n    perform pg_advisory_xact_lock(692693);\n    size');
  perform pg_temp.expect(stopped <> body, 'check_landed_part has no place for the gate');
  perform tests.commit(stopped);
  perform tests.commit(format($q$insert into job_runs (job, last_ok_at) values ('kayfabb-log-check', '2020-01-01Z') on conflict (job) do update set last_ok_at = excluded.last_ok_at; delete from landed where what = 'play' and ref = %L; update landed_check set walk_from = '-infinity', walk_took = null, walk_began = null, key_first = true where one$q$, k));
  perform extensions.dblink_exec('lcr_gate', 'begin'); perform * from extensions.dblink('lcr_gate', 'select pg_advisory_xact_lock(692693)::text') as x(n text);
  perform extensions.dblink_exec('lcr_check', 'set statement_timeout = ''2s''');
  begin
    perform extensions.dblink_exec('lcr_check', 'call check_landed()');
    raise exception 'the run was not cut off' using errcode = 'XX999';
  exception when query_canceled then null; end;
  perform pg_temp.expect(pg_temp.drift() is null, 'a run cut off in its walk undid the mending of what is new: ' || pg_temp.drift());
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select concat_ws(' ', walk_took, found, mended) from landed_check$q$) = '1 1 1', 'a run cut off in its walk left ' || pg_temp.ask('lcr_look', 'select to_jsonb(c)::text from landed_check c'));
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select last_ok_at::text from job_runs where job = 'kayfabb-log-check'$q$) like '2020-%', 'a run that was cut off recorded a heartbeat');
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select pg_try_advisory_xact_lock(hashtext('kayfabb'), hashtext('check_landed'))::text$q$) = 'true', 'a run that was cut off kept its lock');
  perform extensions.dblink_exec('lcr_check', 'reset statement_timeout');

  -- ---- 7. Two runs at once. ----
  perform extensions.dblink_send_query('lcr_check', '/* lcr_run */ call check_landed()');
  perform pg_temp.waits('lcr_run');  -- it has committed parts, and holds on
  begin
    perform extensions.dblink_exec('lcr_player', 'call check_landed()');
    raise exception 'two runs went on at once' using errcode = 'XX999';
  exception when lock_not_available then
    get stacked diagnostics n = message_text;
    perform pg_temp.expect(n = 'the log''s list is being checked already', 'a second run was stopped by something else than the first''s lock: ' || n);
  end;
  perform extensions.dblink_exec('lcr_gate', 'commit');
  perform * from extensions.dblink_get_result('lcr_check') as x(n text);
  perform * from extensions.dblink_get_result('lcr_check') as x(n text);
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select (last_ok_at > now() - interval '1 hour')::text from job_runs where job = 'kayfabb-log-check'$q$) = 'true', 'a run that ended well recorded no heartbeat');
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select pg_try_advisory_xact_lock(hashtext('kayfabb'), hashtext('check_landed'))::text$q$) = 'true', 'a run that ended well kept its lock');

  -- ---- 8. A walk that fails after the first commit. ----
  perform tests.commit(replace(stopped, 'perform pg_advisory_xact_lock(692693)', 'raise exception ''the secret is a name'' using errcode = ''P0002'''));
  perform tests.commit(format($q$update job_runs set last_ok_at = '2020-01-01Z' where job = 'kayfabb-log-check'; delete from landed where what = 'play' and ref = %L$q$, k));
  begin
    perform extensions.dblink_exec('lcr_check', 'call check_landed()');
    raise exception 'a run whose walk failed ended well' using errcode = 'XX999';
  exception when no_data_found then
    get stacked diagnostics n = message_text;
    perform pg_temp.expect(n = 'the check of the log''s list did not finish (P0002)', 'the failure says: ' || n);
  end;
  perform pg_temp.expect(pg_temp.drift() is null, 'a run whose walk failed undid the mending of what is new: ' || pg_temp.drift());
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select last_ok_at::text from job_runs where job = 'kayfabb-log-check'$q$) like '2020-%', 'a run whose walk failed recorded a heartbeat');
  perform pg_temp.expect(pg_temp.ask('lcr_look', $q$select pg_try_advisory_xact_lock(hashtext('kayfabb'), hashtext('check_landed'))::text$q$) = 'true', 'a run whose walk failed kept its lock');
  perform tests.commit(body);

  perform extensions.dblink_disconnect('lcr_look'); perform extensions.dblink_disconnect('lcr_check'); perform extensions.dblink_disconnect('lcr_player'); perform extensions.dblink_disconnect('lcr_gate');
end $$;
