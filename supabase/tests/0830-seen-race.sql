-- A pass and a turn on one reply at once (supabase/migrations/0830_seen.sql): the second waits on the persona's lock and is refused, in either order, so a reply is answered or passed over and never both. The
-- rows are committed first, through dblink, so it is a file of its own.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

do $$
declare
  ann uuid := gen_random_uuid(); a uuid := gen_random_uuid(); t uuid := gen_random_uuid();
  first_ text; second_ text; k text; sess bigint; r uuid; n bigint; tries integer; marker text; who text;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'se-race@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into characters (id, owner, name, debuted_at) values (%2$L, %1$L, 'Se Racer', now());
    insert into class_history (character, class_key) values (%2$L, 'alpha');
    insert into threads (id, board, title) select %3$L, id, 'Se race' from boards where slug = 'general';
    insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 6, "perSession": 10}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
      on conflict (key) do update set value = excluded.value;
  $sql$, ann, a, t));
  foreach who in array array['pass', 'turn'] loop
    k := 'se-race-' || who;
    r := gen_random_uuid();
    marker := 'se-second-' || who;
    perform tests.commit(format($sql$
      insert into characters (name, staff, staff_kind, debuted_at) values (%2$L, %1$L, 'persona', now());
      insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, %1$L, now() - interval '1 hour', now() + interval '1 hour');
    $sql$, k, initcap(replace(k, '-', ' '))));
    perform tests.commit(format($sql$
      insert into acts (id, character, kind, thread, payload) select %1$L, %2$L, 'post', %3$L, jsonb_build_object('body', format('@[%%s](%%s)', name, id)) from characters where staff = %4$L;
    $sql$, r, a, t, k));
    select id into sess from staff_sessions where staff = k;
    first_ := format('select pass_summons(%L, %s, %L, array[%L]::uuid[], 1)::text', k, sess, t, r);
    second_ := format('select write_staff_turn(%L, %s, %L, %L, array[%L]::uuid[], ''Yes.'', 1)::text', k, sess, t, r, r);
    if who = 'turn' then
      select second_, first_ into first_, second_;
    end if;
    perform extensions.dblink_connect('se_a', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_connect('se_b', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_exec('se_a', 'begin');
    perform * from extensions.dblink('se_a', first_) as x(said text);
    perform extensions.dblink_send_query('se_b', '/* ' || marker || ' */ ' || second_);
    tries := 0;
    loop
      perform pg_stat_clear_snapshot();
      exit when exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid() and s.query like '%' || marker || ' */%' and s.wait_event = 'advisory');
      tries := tries + 1;
      perform pg_temp.expect(extensions.dblink_is_busy('se_b') = 1 and tries < 800, who || ' first: the second did not wait on the lock');
      perform pg_sleep(0.025);
    end loop;
    perform extensions.dblink_exec('se_a', 'commit');
    perform * from extensions.dblink_get_result('se_b', false) as x(said text);
    perform pg_temp.expect(extensions.dblink_error_message('se_b') like '%waiting%' or extensions.dblink_error_message('se_b') like '%answered once%', who || ' first: the second said ' || extensions.dblink_error_message('se_b'));
    perform extensions.dblink_disconnect('se_a');
    perform extensions.dblink_disconnect('se_b');
    select (select count(*) from acts x where x.kind = 'seen' and x.target_act_id = r) + (select count(*) from pool_answered p where p.reply = r) into n;
    perform pg_temp.expect(n = 1, who || ' first: the reply was answered or passed ' || n || ' times');
    perform pg_temp.expect((select passed from summons_settled where act = r) = (who = 'pass'), who || ' first: the settled row is the other''s');
  end loop;
end $$;

-- Two passes at once, each on its own post by one character: the second waits, then finds the character owed and is refused.
do $$
declare
  k text := 'se-race-two'; a uuid := (select id from characters where name = 'Se Racer'); t uuid := (select id from threads where title = 'Se race');
  sess bigint; r uuid[] := array[gen_random_uuid(), gen_random_uuid()]; tries integer := 0; marker text := 'se-second-two';
begin
  perform tests.commit(format($sql$
    insert into characters (name, staff, staff_kind, debuted_at) values ('Se Race Two', %1$L, 'persona', now());
    insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, %1$L, now() - interval '1 hour', now() + interval '1 hour');
  $sql$, k));
  perform tests.commit(format($sql$
    insert into acts (id, character, kind, thread, payload) select x, %2$L, 'post', %3$L, jsonb_build_object('body', format('@[%%s](%%s)', c.name, c.id)) from characters c, unnest(%1$L::uuid[]) x where c.staff = %4$L;
  $sql$, r, a, t, k));
  select id into sess from staff_sessions where staff = k;
  perform extensions.dblink_connect('se_a', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('se_b', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('se_a', 'begin');
  perform * from extensions.dblink('se_a', format('select pass_summons(%L, %s, %L, array[%L]::uuid[], 1)::text', k, sess, t, r[1])) as x(said text);
  perform extensions.dblink_send_query('se_b', '/* ' || marker || ' */ ' || format('select pass_summons(%L, %s, %L, array[%L]::uuid[], 1)::text', k, sess, t, r[2]));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid() and s.query like '%' || marker || ' */%' and s.wait_event = 'advisory');
    tries := tries + 1;
    perform pg_temp.expect(extensions.dblink_is_busy('se_b') = 1 and tries < 800, 'the second pass did not wait on the lock');
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('se_a', 'commit');
  perform * from extensions.dblink_get_result('se_b', false) as x(said text);
  perform pg_temp.expect(extensions.dblink_error_message('se_b') like '%twice running%', 'the second pass said ' || extensions.dblink_error_message('se_b'));
  perform extensions.dblink_disconnect('se_a');
  perform extensions.dblink_disconnect('se_b');
  perform pg_temp.expect((select count(*) from acts x where x.kind = 'seen' and x.target_act_id = any (r)) = 1, 'one character was passed over twice running');
end $$;
