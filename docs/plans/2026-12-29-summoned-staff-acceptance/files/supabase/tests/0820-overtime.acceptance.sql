-- Acceptance: a visit that somebody is still talking to runs over (docs/plans/2026-12-29-summoned-staff-plan.md, Task 3).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now()) returning id
$$;
create function pg_temp.tag(k text) returns text language sql as $$ select format('@[%s](%s)', name, id) from characters where staff = k $$;
create function pg_temp.say(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select owner from characters where id = through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;
create function pg_temp.bot(k text, in_thread uuid, body text) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  r := write_staff_act(k, 'post', in_thread, null, jsonb_build_object('body', body));
  return (r ->> 'id')::uuid;
end $$;
-- A visit open from `from_` to `to_`, both counted from now.
create function pg_temp.visit(k text, from_ interval default interval '-1 hour', to_ interval default interval '1 hour') returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() + from_, now() + to_) returning id
$$;
insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 2, "perSession": 3}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
  on conflict (key) do update set value = excluded.value;
create function pg_temp.awake(sess bigint) returns jsonb language sql as $$
  select s from jsonb_array_elements(sessions_awake(now())) s where (s ->> 'session')::bigint = sess
$$;
create function pg_temp.ends(sess bigint) returns timestamptz language sql as $$ select (pg_temp.awake(sess) ->> 'endsAt')::timestamptz $$;
create function pg_temp.rows_of(sess bigint) returns integer language plpgsql as $$
declare n integer;
begin
  execute 'select count(*) from staff_overtime where session = $1' into n using sess;
  return n;
end $$;
create function pg_temp.present(k text) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(presence_box('index', null) -> 'names') n where n ->> 'id' = (select id::text from characters where staff = k))
$$;
create function pg_temp.turn(k text, sess bigint, in_thread uuid) returns void language plpgsql as $$
declare made uuid;
begin
  made := pg_temp.bot(k, in_thread, 'A turn.');
  insert into pool_turns (day, staff, session, thread, post_act, quoting, chars) values ((now() at time zone 'utc')::date, k, sess, in_thread, made, made, 0);
end $$;
create function pg_temp.answer(k text, sess bigint, in_thread uuid, r uuid) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform write_staff_turn(k, sess, in_thread, r, array[r], 'Answering.', 0);
  perform tests.unbecome();
end $$;

do $$
declare
  ann uuid := tests.account('ov-ann');
  annie uuid := tests.character(ann, 'Ov Annie');
  t uuid := tests.thread('Overtime');
  t1 uuid := tests.thread('First'); t2 uuid := tests.thread('Second'); t3 uuid := tests.thread('Third');
  sess bigint; said uuid; r uuid; drawn timestamptz; role_name text;
begin
  perform pg_temp.expect(to_regprocedure('run_overtime()') is not null, 'there is no run_overtime()');
  perform pg_temp.persona('ov-one'); perform pg_temp.persona('ov-two');

  -- A tag, on a visit about to end: ten more minutes from its end.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
    r := pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform run_overtime();
    perform pg_temp.expect(pg_temp.ends(sess) = now() + interval '10 minutes 30 seconds', 'a tag did not give ten minutes from the end');
    perform pg_temp.expect((pg_temp.awake(sess) ->> 'overtimeLeft')::integer = 20, 'overtimeLeft is not 20');
    perform pg_temp.expect((select (s ->> 'endsAt')::timestamptz from jsonb_array_elements(sessions_day((now() at time zone 'utc')::date)) s where (s ->> 'session')::bigint = sess) = now() + interval '30 seconds',
      'sessions_day does not answer the drawn end');
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 1 and pg_temp.ends(sess) = now() + interval '10 minutes 30 seconds', 'run twice in a minute added twice');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- A quote, on a visit whose end has just passed: the visit is on again.
  begin
    said := pg_temp.bot('ov-one', t, 'Going soon.');
    r := pg_temp.say(annie, t, format('[quote=%s]Going soon.[/quote] Wait.', said), said);
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '-1 minute');
    perform pg_temp.expect(pg_temp.awake(sess) is null and not pg_temp.present('ov-one'), 'the visit had not ended');
    perform run_overtime();
    perform pg_temp.expect(pg_temp.ends(sess) = now() + interval '9 minutes', 'a quote did not give ten minutes from the end');
    perform pg_temp.expect(pg_temp.present('ov-one'), 'presence does not name a persona in overtime');
    perform pg_temp.answer('ov-one', sess, t, r);
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- A summons already answered counts.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
    r := pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform pg_temp.answer('ov-one', sess, t, r);
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 1, 'an answered summons gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Nobody summoned it; only staff names it; another persona was summoned.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime with nobody calling');
    perform pg_temp.bot('ov-two', t, 'Ask ' || pg_temp.tag('ov-one'));
    perform pg_temp.say(annie, t, pg_temp.tag('ov-two'));
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime for a staff post, or for another persona''s summons');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- A summons more than ten minutes old.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
    perform tests.post(annie, t, pg_temp.tag('ov-one'), now() - interval '11 minutes');
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime for a summons eleven minutes old');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Too early, and too late.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '2 minutes');
    perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime with more than a minute left');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '-3 minutes');
    perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime for a visit ended three minutes ago');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- A visit that has taken its turns.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
    perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform pg_temp.turn('ov-one', sess, t1); perform pg_temp.turn('ov-one', sess, t2); perform pg_temp.turn('ov-one', sess, t3);
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime with the visit''s turns all taken');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- The only summons is in a thread that has had its turns in the visit.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
    perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform pg_temp.turn('ov-one', sess, t); perform pg_temp.turn('ov-one', sess, t);
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 0, 'overtime for a thread with no turn left');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Thirty minutes in three rows, and no more. The earlier rows are written here: now() stands still in a transaction.
  begin
    drawn := now() + interval '30 seconds' - interval '20 minutes';
    insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'ov-one', now() - interval '2 hours', drawn) returning id into sess;
    insert into staff_overtime (session, until, at) values (sess, drawn + interval '10 minutes', drawn), (sess, drawn + interval '20 minutes', drawn + interval '10 minutes');
    perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 3 and pg_temp.ends(sess) = drawn + interval '30 minutes', 'the third extension was not given');
    perform pg_temp.expect((pg_temp.awake(sess) ->> 'overtimeLeft')::integer = 0, 'overtimeLeft is not 0 after thirty minutes');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    drawn := now() + interval '30 seconds' - interval '30 minutes';
    insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'ov-one', now() - interval '2 hours', drawn) returning id into sess;
    insert into staff_overtime (session, until, at) values (sess, drawn + interval '10 minutes', drawn), (sess, drawn + interval '20 minutes', drawn + interval '10 minutes'),
      (sess, drawn + interval '30 minutes', drawn + interval '20 minutes');
    perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform run_overtime();
    perform pg_temp.expect(pg_temp.rows_of(sess) = 3 and pg_temp.ends(sess) = drawn + interval '30 minutes', 'a visit gained more than thirty minutes');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- After the extended end the visit is over.
  begin
    sess := pg_temp.visit('ov-one', interval '-1 hour', interval '-20 minutes');
    insert into staff_overtime (session, until, at) values (sess, now() - interval '10 minutes', now() - interval '20 minutes');
    r := pg_temp.say(annie, t, pg_temp.tag('ov-one'));
    perform pg_temp.expect(pg_temp.awake(sess) is null, 'sessions_awake lists a visit past its extended end');
    perform pg_temp.expect(not pg_temp.present('ov-one'), 'presence names a persona past its extended end');
    perform tests.become_service();
    perform pg_temp.expect(pg_temp.refused(format('select write_staff_turn(%L, %s, %L, %L, array[%L]::uuid[], %L, 0)', 'ov-one', sess, t, r, r, 'Late.')), 'a turn was written past the extended end');
    perform tests.unbecome();
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- staff_overtime is append-only and closed to every API role.
  sess := pg_temp.visit('ov-one', interval '-1 hour', interval '30 seconds');
  perform pg_temp.say(annie, t, pg_temp.tag('ov-one'));
  perform run_overtime();
  perform pg_temp.expect(pg_temp.rows_of(sess) = 1, 'no overtime row to guard');
  perform pg_temp.expect(pg_temp.refused('update staff_overtime set until = until'), 'staff_overtime takes an update');
  perform pg_temp.expect(pg_temp.refused('delete from staff_overtime'), 'staff_overtime takes a delete');
  perform pg_temp.expect(pg_temp.refused('truncate staff_overtime'), 'staff_overtime takes a truncate');
  foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_table_privilege(role_name, 'staff_overtime', 'select, insert, update, delete'), role_name || ' may read or write staff_overtime');
  end loop;
end $$;
