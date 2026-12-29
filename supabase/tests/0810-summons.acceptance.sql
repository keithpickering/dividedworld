-- Acceptance: the minute job's question, what a visit's turns are counted from, and what the two reads answer (docs/plans/2026-12-29-summoned-staff-plan.md, Task 2).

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
insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 2, "perSession": 3}, "charsPerDay": 1000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
  on conflict (key) do update set value = excluded.value;
-- A turn the visit has taken, in a thread, of `n` characters, `ago` before now.
create function pg_temp.turn(k text, sess bigint, in_thread uuid, n integer default 0, ago interval default interval '0') returns void language plpgsql as $$
declare made uuid;
begin
  made := pg_temp.bot(k, in_thread, 'A turn.');
  insert into pool_turns (day, staff, session, thread, post_act, quoting, at, chars)
  values ((now() at time zone 'utc')::date, k, sess, in_thread, made, made, now() - ago, n);
end $$;
create function pg_temp.tick() returns boolean language plpgsql as $$ begin return summons_tick(); end $$;
create function pg_temp.waiting(k text) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := pool_waiting(array[k], now() - interval '48 hours');
  perform tests.unbecome();
  return got;
end $$;

do $$
declare
  ann uuid := tests.account('sn-ann');
  annie uuid := tests.character(ann, 'Sn Annie');
  t uuid := tests.thread('Summons');
  t1 uuid := tests.thread('First'); t2 uuid := tests.thread('Second'); t3 uuid := tests.thread('Third');
  sess bigint; other bigint; got jsonb; before bigint; said uuid; r uuid; role_name text; f text;
begin
  perform pg_temp.expect(to_regprocedure('summons_tick()') is not null, 'there is no summons_tick()');
  perform pg_temp.persona('sn-one'); perform pg_temp.persona('sn-two'); perform pg_temp.persona('sn-bench'); perform pg_temp.persona('sn-read');
  perform pg_temp.expect(pg_temp.tick() is false, 'true with nobody online and nothing waiting');

  -- No persona online, though one has a summons.
  begin
    perform pg_temp.say(annie, t, pg_temp.tag('sn-one'));
    perform pg_temp.expect(pg_temp.tick() is false, 'true with no persona online');
    perform pg_temp.visit('sn-one', interval '-2 hours', interval '-1 hour');
    perform pg_temp.visit('sn-one', interval '1 hour', interval '2 hours');
    perform pg_temp.expect(pg_temp.tick() is false, 'true with visits only past and to come');
    perform pg_temp.visit('sn-one');
    perform pg_temp.expect(pg_temp.tick() is true, 'false with a persona online and a summons waiting');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Online with none, while the only summons waits on a persona that is not.
  begin
    perform pg_temp.visit('sn-one');
    perform pg_temp.expect(pg_temp.tick() is false, 'true with an online persona that has no summons');
    perform pg_temp.say(annie, t, pg_temp.tag('sn-two'));
    perform pg_temp.expect(pg_temp.tick() is false, 'true where the only summons waits on a persona not online');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Without a posting office a persona is not online.
  begin
    insert into staff_offices (staff, office, cause) values ('sn-bench', 'benched', 'admin');
    perform pg_temp.visit('sn-bench');
    perform pg_temp.say(annie, t, pg_temp.tag('sn-bench'));
    perform pg_temp.expect(pg_temp.tick() is false, 'true for a benched persona');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- A visit that has taken its turns.
  begin
    sess := pg_temp.visit('sn-one');
    perform pg_temp.say(annie, t, pg_temp.tag('sn-one'));
    perform pg_temp.turn('sn-one', sess, t1); perform pg_temp.turn('sn-one', sess, t2);
    perform pg_temp.expect(pg_temp.tick() is true, 'false with a turn left in the visit');
    perform pg_temp.turn('sn-one', sess, t3);
    perform pg_temp.expect(pg_temp.tick() is false, 'true with the visit''s turns all taken');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- The only thread with a summons has had its turns in the visit; a summons in another thread counts.
  begin
    sess := pg_temp.visit('sn-one');
    perform pg_temp.say(annie, t, pg_temp.tag('sn-one'));
    perform pg_temp.turn('sn-one', sess, t);
    perform pg_temp.expect(pg_temp.tick() is true, 'false with a turn left in the thread');
    perform pg_temp.turn('sn-one', sess, t);
    perform pg_temp.expect(pg_temp.tick() is false, 'true where the only thread has had its turns');
    perform pg_temp.say(annie, t1, pg_temp.tag('sn-one'));
    perform pg_temp.expect(pg_temp.tick() is true, 'false with a summons in a thread with room');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- The last 24 hours' characters.
  begin
    sess := pg_temp.visit('sn-one');
    other := pg_temp.visit('sn-two');
    perform pg_temp.say(annie, t, pg_temp.tag('sn-one'));
    perform pg_temp.turn('sn-two', other, t1, 5000, interval '25 hours');
    perform pg_temp.turn('sn-two', other, t2, 999, interval '23 hours');
    perform pg_temp.expect(pg_temp.tick() is true, 'false under the day''s characters');
    perform pg_temp.turn('sn-two', other, t3, 1, interval '1 hour');
    perform pg_temp.expect(pg_temp.tick() is false, 'true with the day''s characters spent');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- turn_chars_since: turns and paid attempts from `since`; neither unpaid attempts nor a pick's spend.
  begin
    sess := pg_temp.visit('sn-one');
    before := turn_chars_since(now() - interval '2 hours');
    perform pg_temp.turn('sn-one', sess, t1, 100, interval '1 hour');
    perform pg_temp.turn('sn-one', sess, t2, 200, interval '3 hours');
    insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values
      ((now() at time zone 'utc')::date, 'sn-one', sess, t1, 'refused', true, now() - interval '1 hour', 30),
      ((now() at time zone 'utc')::date, 'sn-one', sess, t1, 'failed', false, now() - interval '1 hour', 4000),
      ((now() at time zone 'utc')::date, 'sn-one', sess, t1, 'rejected', true, now() - interval '3 hours', 50000);
    said := pg_temp.bot('sn-one', t3, 'A pick.');
    insert into pool_spends (day, staff, trigger, post_act, at, chars) values ((now() at time zone 'utc')::date, 'sn-one', 'named', said, now() - interval '1 hour', 600000);
    perform pg_temp.expect(turn_chars_since(now() - interval '2 hours') - before = 130, 'turn_chars_since counted ' || (turn_chars_since(now() - interval '2 hours') - before) || ', not 130');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- sessions_awake answers the visit's start and end beside what it did.
  sess := pg_temp.visit('sn-read', interval '-20 minutes', interval '25 minutes');
  got := (select s from jsonb_array_elements(sessions_awake(now())) s where (s ->> 'session')::bigint = sess);
  perform pg_temp.expect((got ->> 'startsAt')::timestamptz = now() - interval '20 minutes' and (got ->> 'endsAt')::timestamptz = now() + interval '25 minutes', 'sessions_awake does not answer the visit''s start and end');
  perform pg_temp.expect(got ->> 'staff' = 'sn-read' and (got ->> 'spent')::integer = 0 and got -> 'spentByThread' = '{}'::jsonb, 'sessions_awake lost a field');

  -- pool_waiting answers when the persona's latest attempt in the thread failed.
  said := pg_temp.bot('sn-read', t, 'Well?');
  r := pg_temp.say(annie, t, format('[quote=%s]Well?[/quote] Yes.', said), said);
  got := pg_temp.waiting('sn-read') -> 0;
  perform pg_temp.expect(got is not null and got ->> 'failedAt' is null, 'failedAt with no attempt is not null');
  insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values
    ((now() at time zone 'utc')::date, 'sn-read', sess, t, 'failed', false, now() - interval '10 minutes', 0),
    ((now() at time zone 'utc')::date, 'sn-read', sess, t, 'failed', false, now() - interval '3 minutes', 0),
    ((now() at time zone 'utc')::date, 'sn-read', sess, t1, 'failed', false, now() - interval '1 minute', 0);
  got := pg_temp.waiting('sn-read') -> 0;
  perform pg_temp.expect((got ->> 'failedAt')::timestamptz = now() - interval '3 minutes', 'failedAt is not the latest failed attempt in the thread: ' || coalesce(got ->> 'failedAt', 'null'));
  insert into pool_attempts (day, staff, session, thread, outcome, paid, at, chars) values ((now() at time zone 'utc')::date, 'sn-read', sess, t, 'refused', true, now() - interval '2 minutes', 0);
  got := pg_temp.waiting('sn-read') -> 0;
  perform pg_temp.expect(got ->> 'failedAt' is null, 'failedAt stays after an attempt of another kind');

  -- Who may call.
  perform pg_temp.expect(has_function_privilege('service_role', 'turn_chars_since(timestamptz)', 'execute'), 'service_role may not call turn_chars_since');
  foreach f in array array['summons_tick()', 'turn_chars_since(timestamptz)', 'schedule_summons()'] loop
    perform pg_temp.expect(to_regprocedure(f) is not null, 'there is no ' || f);
    foreach role_name in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(role_name, f, 'execute'), role_name || ' may call ' || f);
    end loop;
  end loop;
end $$;
