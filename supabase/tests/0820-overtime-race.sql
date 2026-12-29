-- Two runs of overtime at once add one row (supabase/migrations/0820_overtime.sql). The rows are committed first, through dblink, so it is a file of its own: the visit it leaves open would answer for the cases of the other.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

do $$
declare
  ann uuid := gen_random_uuid(); a uuid := gen_random_uuid(); t uuid := gen_random_uuid(); n bigint; tries integer := 0; marker text := 'os-second';
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'os-race@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into characters (id, owner, name, debuted_at) values (%2$L, %1$L, 'Os Racer', now());
    insert into class_history (character, class_key) values (%2$L, 'alpha');
    insert into characters (name, staff, staff_kind, debuted_at) values ('Os Race', 'os-race', 'persona', now());
    insert into threads (id, board, title) select %3$L, id, 'Os race' from boards where slug = 'general';
    insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'os-race', now() - interval '1 hour', now() + interval '30 seconds');
    insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 2, "perSession": 3}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
      on conflict (key) do update set value = excluded.value;
  $sql$, ann, a, t));
  perform tests.commit(format($sql$
    insert into acts (character, kind, thread, payload) select %L, 'post', %L, jsonb_build_object('body', format('@[Os Race](%%s)', id)) from characters where staff = 'os-race';
  $sql$, a, t));
  perform extensions.dblink_connect('os_a', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('os_b', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('os_a', 'begin');
  perform * from extensions.dblink('os_a', 'select run_overtime()::text') as r(said text);
  perform extensions.dblink_send_query('os_b', '/* ' || marker || ' */ select run_overtime()::text');
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid() and s.query like '%' || marker || ' */%' and s.wait_event = 'transactionid');
    tries := tries + 1;
    perform pg_temp.expect(extensions.dblink_is_busy('os_b') = 1 and tries < 800, 'the second run did not wait on the first');
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('os_a', 'commit');
  perform * from extensions.dblink_get_result('os_b', false) as r(said text);
  perform pg_temp.expect(extensions.dblink_error_message('os_b') = 'OK', 'the second run failed: ' || extensions.dblink_error_message('os_b'));
  perform extensions.dblink_disconnect('os_a');
  perform extensions.dblink_disconnect('os_b');
  select count(*) into n from staff_overtime o join staff_sessions s on s.id = o.session where s.staff = 'os-race';
  perform pg_temp.expect(n = 1, 'two runs at once added ' || n || ' rows');
end $$;
