-- Overtime, the database (supabase/migrations/0820_overtime.sql; docs/plans/2026-12-29-summoned-staff-plan.md, Task 3), beside its acceptance file: what else is and is no summons, each edge of the window and of the
-- summons' ten minutes, the persona's next visit, the thirty minutes however the rows came to be, the tick, the presence boxes, two runs at once, and what it costs a busy instance.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now() - interval '10 days') returning id
$$;
create function pg_temp.tag(k text) returns text language sql as $$ select format('@[%s](%s)', name, id) from characters where staff = k $$;
create function pg_temp.bot(k text, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  return (write_staff_act(k, 'post', in_thread, quoting, jsonb_build_object('body', body)) ->> 'id')::uuid;
end $$;
-- A visit open from `from_` to `to_`, both counted from now, of the day `day_` days from today.
create function pg_temp.visit(k text, from_ interval default interval '-1 hour', to_ interval default interval '30 seconds', day_ integer default 0) returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date + day_, k, now() + from_, now() + to_) returning id
$$;
create function pg_temp.turn(k text, sess bigint, in_thread uuid) returns void language plpgsql as $$
declare made uuid;
begin
  made := pg_temp.bot(k, in_thread, 'A turn.');
  insert into pool_turns (day, staff, session, thread, post_act, quoting, chars) values ((now() at time zone 'utc')::date, k, sess, in_thread, made, made, 0);
end $$;
-- A visit that has gained `gained` since its drawn end, ending (with it) at `to_` from now.
create function pg_temp.gone_over(k text, gained interval, to_ interval default interval '30 seconds') returns bigint language plpgsql as $$
declare sess bigint;
begin
  sess := pg_temp.visit(k, interval '-3 hours', to_ - gained);
  insert into staff_overtime (session, until) values (sess, now() + to_);
  return sess;
end $$;
create function pg_temp.rows_of(sess bigint) returns bigint language plpgsql as $$ begin return (select count(*) from staff_overtime where session = sess); end $$;
create function pg_temp.gives(sess bigint) returns boolean language plpgsql as $$
declare had bigint := pg_temp.rows_of(sess);
begin
  perform run_overtime();
  return pg_temp.rows_of(sess) = had + 1;
end $$;
create function pg_temp.listed(sess bigint, at timestamptz default now()) returns jsonb language sql as $$
  select s from jsonb_array_elements(sessions_awake(at)) s where (s ->> 'session')::bigint = sess
$$;
create function pg_temp.named(k text, in_kind text default 'index', in_place uuid default null) returns bigint language sql as $$
  select count(*) from jsonb_array_elements(presence_box(in_kind, in_place) -> 'names') n where n ->> 'id' = (select id::text from characters where staff = k)
$$;
create function pg_temp.pool(turns jsonb default '{"waitHours": 48, "perThread": 2, "perSession": 3}') returns void language sql as $$
  insert into settings (key, value) values ('pool', jsonb_build_object('weekly', 20, 'holdback', 0.2, 'threadsWeekly', 1, 'cardRarityMost', 'common', 'priorityDays', 28, 'notesRead', 12, 'chatterThreadPosts', 8,
    'strengths', '{"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}'::jsonb,
    'sessions', '{"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}'::jsonb, 'turns', turns, 'charsPerDay', 1000000, 'readMost', 40000, 'chatterCron', '37 17 * * *'))
  on conflict (key) do update set value = excluded.value
$$;
create function pg_temp.cost(stmt text) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, buffers, format json) ' || stmt into plan;
  return (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;
create temp table made (name text primary key, id uuid not null);

do $$
declare
  ann uuid := tests.account('os-ann'); bob uuid := tests.account('os-bob');
  a uuid := tests.character(ann, 'Os Ann'); b uuid := tests.character(bob, 'Os Bob');
  t uuid := tests.thread('Os'); t1 uuid := tests.thread('Os one'); t2 uuid := tests.thread('Os two'); spun uuid := tests.thread('Os spun');
  one uuid; other uuid; sess bigint; second bigint; r uuid; said uuid; vplay uuid; sset uuid; sys uuid; shut uuid; drawn timestamptz; got jsonb; said_b jsonb;
begin
  perform pg_temp.expect(to_regprocedure('run_overtime()') is not null, 'there is no run_overtime()');
  insert into made values ('a', a);
  one := pg_temp.persona('os-one'); perform pg_temp.persona('os-two');
  other := pg_temp.bot('os-two', t, 'Two speaks.');
  said := pg_temp.bot('os-one', t, 'One speaks.');

  -- ---- no pool row: nothing, and no error ----
  begin
    delete from settings where key = 'pool';
    sess := pg_temp.visit('os-one');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(not pg_temp.gives(sess), 'no pool row: overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  perform pg_temp.pool();

  -- ---- what a summons is ----
  begin
    sess := pg_temp.visit('os-one');
    perform tests.act(a, 'post', t, '{"body": "A plain reply."}', said);
    perform pg_temp.expect(pg_temp.gives(sess), 'a plain reply gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('os-one');
    r := tests.act(a, 'spin', spun, jsonb_build_object('title', 'T', 'body', 'Spun at ' || pg_temp.tag('os-one')), said);
    perform pg_temp.expect((select seq from acts where id = r) = 1 and pg_temp.gives(sess), 'a spin''s opening tag gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('os-one');
    perform tests.act(a, 'post', t, '{"body": "To the other."}', other);
    perform tests.act(a, 'post', t1, '{"body": "From another thread."}', said);
    perform tests.post(a, t, 'Nothing to anyone.');
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a reply to another persona, one from another thread, or a post to nobody');
    -- Just now, within the summons' ten minutes (pg_temp.bot writes an hour ago): a reply and a tag.
    perform set_config('kayfabb.staff_act_at', now()::text, true);
    perform write_staff_act('os-two', 'post', t, said, jsonb_build_object('body', 'A reply from staff. ' || pg_temp.tag('os-one')));
    perform pg_temp.expect((select count(*) from post_quotes q where q.quoted = said) > 0, 'the world: the staff reply is not listed');
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a staff character''s reply');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- A reply to an old post of the persona counts for as long as the waiting reads would list it (waitHours, 48, and priorityDays, 28: 30 days back), and no longer: a reply never answered keeps nobody online.
  begin
    perform set_config('kayfabb.staff_act_at', (now() - interval '30 days')::text, true);
    r := (write_staff_act('os-one', 'post', t, null, '{"body": "Thirty days ago."}') ->> 'id')::uuid;
    perform set_config('kayfabb.staff_act_at', (now() - interval '30 days 1 second')::text, true);
    second := pg_temp.visit('os-one');
    perform tests.act(a, 'post', t, '{"body": "A late reply."}', (write_staff_act('os-one', 'post', t, null, '{"body": "A second more."}') ->> 'id')::uuid);
    perform pg_temp.expect(not exists (select 1 from pool_waiting_rows(array['os-one'], now() - interval '48 hours')), 'the world: a reply to a post past 30 days waits');
    perform pg_temp.expect(not pg_temp.gives(second), 'overtime for a reply to a post too old to be answered under');
    perform tests.act(a, 'post', t, '{"body": "Just in time."}', r);
    perform pg_temp.expect(exists (select 1 from pool_waiting_rows(array['os-one'], now() - interval '48 hours')), 'the world: a reply to a post of 30 days does not wait');
    perform pg_temp.expect(pg_temp.gives(second), 'a reply to a post of 30 days gave no overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- what is left out, as the waiting reads leave it out: each would say who is behind a veil, or keep a persona for a thread it takes no part in ----
  begin
    if stand_in() is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Os Anon', 'os-anon', 'anonymous', now()); end if;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('osveil', 'Os Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict (key) do nothing;
    sess := pg_temp.visit('os-one');
    r := tests.act(a, 'post', t, jsonb_build_object('body', 'Veiled ' || pg_temp.tag('os-one')), said);
    vplay := tests.act(b, 'card', t, '{"card": "osveil", "reach": "post"}', r);
    insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (vplay, r, 'author', a, bob, now() + interval '1 day', 'post');
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a veiled summoner');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('osveil', 'Os Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict (key) do nothing;
    if stand_in() is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Os Anon', 'os-anon', 'anonymous', now()); end if;
    sess := pg_temp.visit('os-one');
    perform tests.act(a, 'post', t, '{"body": "Who said that?"}', said);
    vplay := tests.act(b, 'card', t, '{"card": "osveil", "reach": "post"}', said);
    insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (vplay, said, 'author', one, bob, now() + interval '1 day', 'post');
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a reply to a veiled post of the persona');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('os-one');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform set_config('kayfabb.staff_writer', 'on', true);
    sset := tests.act(one, 'set', t, '{}', said);
    perform tests.act(one, 'spring', t, jsonb_build_object('card', 'osback', 'trigger', 'cast', 'did', 'lockedOut', 'set', sset::text, 'locks', one::text, 'until', (now() + interval '1 day')::text), said);
    perform set_config('kayfabb.staff_writer', '', true);
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a thread the persona is locked out of');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    select id into sys from boards where is_system;
    if sys is null then insert into boards (slug, name, is_system) values ('os-system', 'Os System', true) returning id into sys; end if;
    insert into threads (board, title) values (sys, 'Os on the system board') returning id into shut;
    sess := pg_temp.visit('os-one');
    perform tests.post(a, shut, pg_temp.tag('os-one'));
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a thread on a board shut to staff');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the window: an end within the next minute, or passed in the last two, and the summons of the last ten ----
  begin
    perform tests.post(a, t, pg_temp.tag('os-one'));
    foreach got in array array['{"to": "1 minute", "yes": true}', '{"to": "1 minute 0.001 seconds", "yes": false}', '{"to": "-2 minutes", "yes": true}', '{"to": "-2 minutes -0.001 seconds", "yes": false}']::jsonb[] loop
      begin
        sess := pg_temp.visit('os-one', interval '-1 hour', (got ->> 'to')::interval);
        perform pg_temp.expect(pg_temp.gives(sess) = (got ->> 'yes')::boolean, 'a drawn end at ' || (got ->> 'to'));
        raise exception 'undo';
      exception when others then if sqlerrm <> 'undo' then raise; end if;
      end;
      -- The same edges for an end that is overtime's.
      begin
        sess := pg_temp.gone_over('os-one', interval '10 minutes', (got ->> 'to')::interval);
        perform pg_temp.expect(pg_temp.gives(sess) = (got ->> 'yes')::boolean, 'an extended end at ' || (got ->> 'to'));
        raise exception 'undo';
      exception when others then if sqlerrm <> 'undo' then raise; end if;
      end;
    end loop;
    sess := pg_temp.visit('os-one', interval '10 seconds', interval '40 seconds');
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a visit not yet begun');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  foreach got in array array['{"ago": "10 minutes", "yes": true}', '{"ago": "10 minutes 0.001 seconds", "yes": false}']::jsonb[] loop
    begin
      sess := pg_temp.visit('os-one');
      perform tests.post(a, t, pg_temp.tag('os-one'), now() - (got ->> 'ago')::interval);
      perform pg_temp.expect(pg_temp.gives(sess) = (got ->> 'yes')::boolean, 'a tag ' || (got ->> 'ago') || ' old');
      raise exception 'undo';
    exception when others then if sqlerrm <> 'undo' then raise; end if;
    end;
    begin
      sess := pg_temp.visit('os-one');
      perform tests.act(a, 'post', t, '{"body": "A reply."}', said, now() - (got ->> 'ago')::interval);
      perform pg_temp.expect(pg_temp.gives(sess) = (got ->> 'yes')::boolean, 'a reply ' || (got ->> 'ago') || ' old');
      raise exception 'undo';
    exception when others then if sqlerrm <> 'undo' then raise; end if;
    end;
  end loop;

  -- ---- the pool row's limits, and a summons in a thread with room beside one with none ----
  begin
    sess := pg_temp.visit('os-one');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.turn('os-one', sess, t1); perform pg_temp.turn('os-one', sess, t2);
    begin
      perform pg_temp.expect(pg_temp.gives(sess), 'no overtime with one turn of the visit left');
      raise exception 'undo';
    exception when others then if sqlerrm <> 'undo' then raise; end if;
    end;
    perform pg_temp.pool('{"waitHours": 48, "perThread": 2, "perSession": 2}');
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime with the visit''s turns taken');
    perform pg_temp.pool('{"waitHours": 48, "perThread": 1, "perSession": 5}');
    perform pg_temp.turn('os-one', sess, t);
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime with the thread''s turns taken');
    perform tests.post(a, spun, pg_temp.tag('os-one'));
    perform pg_temp.expect(pg_temp.gives(sess), 'a full thread kept another thread''s summons from counting');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- only the persona about to leave, and only the one called ----
  begin
    sess := pg_temp.visit('os-one'); second := pg_temp.visit('os-two', interval '-1 hour', interval '1 hour');
    perform tests.post(a, t, pg_temp.tag('os-one') || pg_temp.tag('os-two'));
    perform pg_temp.expect(pg_temp.gives(sess) and pg_temp.rows_of(second) = 0, 'overtime for a persona with an hour left');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the next visit: one visit at a time ----
  begin
    sess := pg_temp.visit('os-one');
    perform pg_temp.visit('os-two', interval '30 seconds', interval '1 hour');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(pg_temp.gives(sess), 'another persona''s next visit kept this one from its overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.gone_over('os-one', interval '10 minutes', interval '4 minutes');
    drawn := (select ends_at from staff_sessions where id = sess);
    insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'os-one', drawn, drawn + interval '1 hour');
    perform pg_temp.expect(session_ends_at(sess) = drawn, 'an adjacent next visit does not take over at the drawn end');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    -- A visit drawn over another is no next one.
    sess := pg_temp.gone_over('os-one', interval '10 minutes', interval '4 minutes');
    perform pg_temp.visit('os-one', interval '-2 hours', interval '1 hour');
    perform pg_temp.expect(session_ends_at(sess) = now() + interval '4 minutes', 'an overlapping visit ended this one');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('os-one');
    second := pg_temp.visit('os-one', interval '30 seconds', interval '1 hour');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a persona that is not leaving: its next visit is adjacent');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    -- The next visit began between the drawn end and now (drawn at midnight, or a late job).
    sess := pg_temp.visit('os-one', interval '-1 hour', interval '-1 minute');
    second := pg_temp.visit('os-one', interval '-30 seconds', interval '1 hour');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(not pg_temp.gives(sess), 'overtime for a visit whose next has begun');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.visit('os-one');
    second := pg_temp.visit('os-one', interval '5 minutes 30 seconds', interval '1 hour');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(pg_temp.gives(sess), 'no overtime with the next visit five minutes off');
    perform pg_temp.expect((pg_temp.listed(sess) ->> 'endsAt')::timestamptz = now() + interval '5 minutes 30 seconds', 'overtime does not end where the next visit starts: ' || pg_temp.listed(sess)::text);
    perform pg_temp.expect(session_ends_at(second) = now() + interval '1 hour', 'the next visit''s end changed');
    perform pg_temp.expect(pg_temp.listed(sess, now() + interval '5 minutes 29 seconds') is not null and pg_temp.listed(second, now() + interval '5 minutes 29 seconds') is null, 'before the next visit');
    perform pg_temp.expect(pg_temp.listed(sess, now() + interval '5 minutes 30 seconds') is null and pg_temp.listed(second, now() + interval '5 minutes 30 seconds') is not null, 'two visits at once');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    -- The next day's visits are drawn after the overtime was given.
    sess := pg_temp.gone_over('os-one', interval '10 minutes', interval '4 minutes');
    perform pg_temp.expect(pg_temp.named('os-one') = 1 and pg_temp.listed(sess) is not null, 'the visit in overtime is not on');
    second := pg_temp.visit('os-one', interval '-1 minute', interval '1 hour', 1);
    perform pg_temp.expect(session_ends_at(sess) = now() - interval '1 minute', 'a visit in overtime did not give way to the next');
    perform pg_temp.expect(pg_temp.listed(sess) is null and pg_temp.listed(second) is not null and pg_temp.named('os-one') = 1, 'two visits after the next was drawn: ' || sessions_awake(now())::text);
    perform tests.become_service();
    r := said;
    perform pg_temp.expect(pg_temp.refused(format('select write_staff_turn(%L, %s, %L, %L, array[%L]::uuid[], %L, 0)', 'os-one', sess, t, r, r, 'Late.')), 'a turn in a visit the next has taken over');
    perform tests.unbecome();
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    -- Another persona's visit takes nothing over.
    sess := pg_temp.gone_over('os-one', interval '10 minutes', interval '4 minutes');
    perform pg_temp.visit('os-two', interval '-1 minute', interval '1 hour');
    perform pg_temp.expect(session_ends_at(sess) = now() + interval '4 minutes', 'another persona''s visit ended this one');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- a visit of yesterday's, past midnight: the day it was drawn for plays no part ----
  begin
    sess := pg_temp.visit('os-one', interval '-1 hour', interval '-1 minute', -1);
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(pg_temp.gives(sess) and pg_temp.listed(sess) is not null and pg_temp.named('os-one') = 1, 'yesterday''s visit is not extended');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- thirty minutes, however the rows came to be ----
  begin
    perform tests.post(a, t, pg_temp.tag('os-one'));
    sess := pg_temp.visit('os-one');
    perform pg_temp.expect((pg_temp.listed(sess) ->> 'overtimeLeft')::integer = 30, 'overtimeLeft before any overtime');
    sess := pg_temp.gone_over('os-two', interval '25 minutes');
    perform pg_temp.expect((pg_temp.listed(sess) ->> 'overtimeLeft')::integer = 5, 'overtimeLeft after 25 minutes');
    drawn := (select ends_at from staff_sessions where id = sess);
    perform tests.post(a, t, pg_temp.tag('os-two'));
    perform pg_temp.expect(pg_temp.gives(sess), 'five more were not given');
    perform pg_temp.expect(session_ends_at(sess) = drawn + interval '30 minutes', 'more than five: ' || (session_ends_at(sess) - drawn));
    perform pg_temp.expect((pg_temp.listed(sess) ->> 'overtimeLeft')::integer = 0 and not pg_temp.gives(sess), 'past thirty minutes');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    sess := pg_temp.gone_over('os-one', interval '40 minutes');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect((pg_temp.listed(sess) ->> 'overtimeLeft')::integer = 0 and not pg_temp.gives(sess), 'a row past thirty minutes: ' || pg_temp.listed(sess)::text);
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- the tick: it extends first, so a summons just before the end is answered even by a late job ----
  begin
    sess := pg_temp.visit('os-one', interval '-1 hour', interval '-1 minute');
    perform tests.post(a, t, pg_temp.tag('os-one'));
    perform pg_temp.expect(summons_tick() is true and pg_temp.rows_of(sess) = 1, 'the tick did not extend the visit and say yes');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  perform pg_temp.expect((select provolatile from pg_proc where oid = 'summons_tick()'::regprocedure) = 'v' and (select provolatile from pg_proc where oid = 'run_overtime()'::regprocedure) = 'v', 'a write in a function that is not volatile');

  -- ---- open from its start, up to its end and not at it, drawn or extended ----
  begin
    sess := pg_temp.visit('os-one', interval '-1 hour', interval '0');
    second := pg_temp.visit('os-two', interval '0', interval '1 hour');
    perform pg_temp.expect((select array_agg(o.id order by o.id) from sessions_open(now()) o where o.id in (sess, second)) = array[second], 'a drawn visit''s own start and end');
    insert into staff_overtime (session, until) values (sess, now() + interval '1 minute');
    perform pg_temp.expect(exists (select 1 from sessions_open(now() + interval '59 seconds') o where o.id = sess) and not exists (select 1 from sessions_open(now() + interval '1 minute') o where o.id = sess),
      'an extended visit''s end');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- a thread's box and its board's name a persona in overtime ----
  begin
    sess := pg_temp.visit('os-one', interval '-1 hour', interval '-1 minute');
    perform pg_temp.expect(pg_temp.named('os-one', 'thread', t) = 0 and pg_temp.named('os-one', 'board', (select board from threads where id = t)) = 0, 'the boxes name a persona whose visit ended');
    insert into staff_overtime (session, until) values (sess, now() + interval '9 minutes');
    perform pg_temp.expect(pg_temp.named('os-one', 'thread', t) = 1 and pg_temp.named('os-one', 'board', (select board from threads where id = t)) = 1, 'the boxes do not name a persona in overtime');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- one row for one end ----
  sess := pg_temp.visit('os-one');
  insert into staff_overtime (session, until) values (sess, now() + interval '10 minutes');
  perform pg_temp.expect(pg_temp.refused(format('insert into staff_overtime (session, until) values (%s, %L)', sess, now() + interval '10 minutes')), 'two rows for one end');
end $$;

-- ---- grants ----
do $$
declare f text; role_name text;
begin
  foreach f in array array['overtime_most()', 'session_ends_at(bigint)', 'sessions_open(timestamptz)', 'run_overtime()', 'summons_tick()'] loop
    foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(role_name, f, 'execute'), role_name || ' may call ' || f);
    end loop;
  end loop;
end $$;

-- ---- At a busy instance's scale: a quiet minute costs what is near its end, never the visits, posts and tags of the past ----
do $$
declare
  a uuid := (select id from made where name = 'a'); t uuid; bot uuid; n bigint; scans jsonb; got jsonb; sess bigint; first uuid;
begin
  delete from settings where key = 'pool';
  perform pg_temp.pool();
  bot := pg_temp.persona('os-busy');
  t := tests.thread('Os busy');
  insert into staff_sessions (day, staff, starts_at, ends_at)
  select (now() at time zone 'utc')::date - 30, 'os-busy', now() - interval '30 days' - g * interval '1 hour', now() - interval '30 days' - g * interval '1 hour' + interval '30 minutes' from generate_series(1, 5000) g;
  insert into staff_overtime (session, until) select s.id, s.ends_at + interval '10 minutes' from staff_sessions s where s.staff = 'os-busy';
  -- Old posts, each a tag of the persona and a reply to one post, so that both of the summons' lists are long.
  first := tests.post(a, t, 'First.', now() - interval '1 day');
  insert into acts (character, kind, thread, payload, target_act_id, created_at)
  select a, 'post', t, jsonb_build_object('body', format('@[Os Busy](%s) %s', bot, g)), first, now() - interval '1 hour' - g * interval '1 second' from generate_series(1, 5000) g;
  perform pg_temp.expect((select count(*) from post_quotes where quoted = first) = 5000, 'the world: the replies are not listed');
  analyze staff_sessions; analyze staff_overtime; analyze acts; analyze persona_tags; analyze post_quotes; analyze characters; analyze threads;
  -- One plan, kept, and made once before it is counted: a session's first calls also read the catalogs to plan, which is no cost of the history's.
  set local plan_cache_mode = force_generic_plan;
  perform run_overtime(); perform sessions_awake(now()); perform count(*) from sessions_open(now());
  scans := (select jsonb_object_agg(relname, seq_scan) from pg_stat_xact_user_tables where relname in ('staff_sessions', 'staff_overtime', 'acts', 'persona_tags', 'post_quotes'));
  n := pg_temp.cost('select run_overtime()');
  perform pg_temp.expect(n < 40, 'a quiet run over 5,000 old visits touched ' || n || ' buffers');
  n := pg_temp.cost('select count(*) from sessions_open(now())');
  perform pg_temp.expect(n < 60, 'the open visits over 5,000 old ones touched ' || n || ' buffers');
  -- One persona about to leave, and nobody has called for ten minutes.
  sess := pg_temp.visit('os-busy');
  analyze staff_sessions;
  -- Planned again after the analyze, and counted after that.
  perform run_overtime();
  n := pg_temp.cost('select run_overtime()');
  perform pg_temp.expect(pg_temp.rows_of(sess) = 0 and n < 200, 'a leaving persona nobody calls touched ' || n || ' buffers');
  got := (select jsonb_object_agg(relname, seq_scan) from pg_stat_xact_user_tables where relname in ('staff_sessions', 'staff_overtime', 'acts', 'persona_tags', 'post_quotes'));
  perform pg_temp.expect(got = scans, 'overtime reads a table of history whole: ' || got::text || ' after ' || scans::text);
end $$;
