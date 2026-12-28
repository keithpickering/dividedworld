-- One player's reactions to one Act are taken in turn (supabase/migrations/0620_reactions_in_turn.sql). Each case's rows are committed first; the file's own transaction holds nothing the sessions wait on.
--
--  1. two different kinds sent at once both land, through one character or two, and through act_once
--  2. the same kind sent twice at once lands once, and the other is told what it is told today
--  3. at the cap's last place one of two lands, and the other is told the cap's own words
--  4. a second reaction waits for the first, and goes on whether the first landed or was undone
--  5. nobody else waits there: not another player on that Act, nor the same player on another
--  6. the request's own lock (0570) is taken first

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
-- A session of its own, signed in as `who`, with a transaction open. No wait in it lasts more than ten seconds.
create function pg_temp.open(conn text, who uuid) returns void language plpgsql as $$
begin
  perform extensions.dblink_connect(conn, current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec(conn, format('set request.jwt.claims = %L', jsonb_build_object('sub', who, 'role', 'authenticated')));
  perform extensions.dblink_exec(conn, 'set role authenticated');
  perform extensions.dblink_exec(conn, 'set lock_timeout = ''10s''');
  perform extensions.dblink_exec(conn, 'begin');
end $$;
create function pg_temp.pid(conn text) returns integer language sql as $$
  select r.pid from extensions.dblink(conn, 'select pg_backend_pid()') as r(pid integer);
$$;
create function pg_temp.react(target uuid, through uuid, kind text) returns text language sql as $$
  select format('select react(%L, %L, %L)::text', target, through, kind);
$$;
-- Runs `stmt` on `conn` and fails where it has to wait for a lock.
create function pg_temp.at_once(conn text, stmt text, what text) returns void language plpgsql as $$
begin
  perform extensions.dblink_exec(conn, 'set local lock_timeout = ''1s''');
  perform * from extensions.dblink(conn, stmt) as r(said text);
exception when lock_not_available then
  raise exception '% waited', what;
end $$;
create function pg_temp.advisory(of_pid integer) returns text[] language plpgsql as $$
begin
  return (select coalesce(array_agg(l.classid || ':' || l.objid || ':' || l.objsubid order by l.classid, l.objid), '{}') from pg_locks l
          where l.pid = of_pid and l.locktype = 'advisory' and l.granted);
end $$;

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); b1 uuid := gen_random_uuid(); c1 uuid := gen_random_uuid();
  t uuid := gen_random_uuid(); p uuid; q uuid; said text[]; one text; way text; undone boolean; waiter integer; held text[]; whole text[];
  cap_words constant text := 'you have left 3 reactions here, the most there are';
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'turn-ann@test.invalid'), (%2$L, 'turn-bob@test.invalid'), (%3$L, 'turn-cat@test.invalid');
    insert into accounts (id) values (%1$L), (%2$L), (%3$L);
    insert into characters (id, owner, name, debuted_at) values
      (%4$L, %1$L, 'Turn Ann', now()), (%5$L, %1$L, 'Turn Ann Two', now()), (%6$L, %2$L, 'Turn Bob', now()), (%7$L, %3$L, 'Turn Cat', now());
    insert into class_history (character, class_key) values (%4$L, 'alpha'), (%5$L, 'alpha'), (%6$L, 'alpha'), (%7$L, 'alpha');
    insert into threads (id, board, title) select %8$L, id, 'In turn' from boards where slug = 'general';
    create table public.t_posts (id uuid primary key, n integer generated always as identity);
    insert into t_posts (id) select gen_random_uuid() from generate_series(1, 50);
    insert into acts (id, character, kind, thread, payload) select id, %6$L, 'post', %8$L, '{"body": "React to me."}' from t_posts;
  $sql$, ann, bob, cat, a1, a2, b1, c1, t));

  -- 1. Two kinds at once. Before 0620 nearly every round lost one to "you reacted here twice at once".
  for i in 1 .. 24 loop
    select id into p from t_posts where n = i;
    way := (array['one character', 'two characters', 'act_once'])[1 + i % 3];
    if way = 'act_once' then
      said := tests.race(ann, format('select act_once(gen_random_uuid(), ''d'', ''react'', %L::jsonb)', jsonb_build_object('target', p, 'through', a1, 'reaction', 'up')),
                         ann, format('select act_once(gen_random_uuid(), ''d'', ''react'', %L::jsonb)', jsonb_build_object('target', p, 'through', a1, 'reaction', 'boo')));
    else
      said := tests.race(ann, pg_temp.react(p, a1, 'up'), ann, pg_temp.react(p, case way when 'two characters' then a2 else a1 end, 'boo'));
    end if;
    perform pg_temp.expect(said[1] is null and said[2] is null, format('round %s: of two kinds sent at once (%s), one was refused: %s', i, way, said));
    perform pg_temp.expect((select array_agg(r.slot::integer order by r.slot) from reactions r where r.act = p and r.reactor_account = ann) = '{1,2}', format('round %s: the two did not take the first two slots', i));
    perform pg_temp.expect((select jsonb_object_agg(x.kind, x.count) from reaction_tallies x where x.act = p) = '{"up": 1, "boo": 1}', format('round %s: the tally is not the two', i));
  end loop;

  -- 2. One kind twice.
  for i in 25 .. 32 loop
    select id into p from t_posts where n = i;
    said := tests.race(ann, pg_temp.react(p, a1, 'up'), ann, pg_temp.react(p, a2, 'up'));
    perform pg_temp.expect((said[1] is null) <> (said[2] is null) and coalesce(said[1], said[2]) = 'you have already left that reaction here', format('round %s: one kind sent twice said %s', i, said));
    perform pg_temp.expect((select x.count from reaction_tallies x where x.act = p and x.kind = 'up') = 1, format('round %s: one kind counted twice', i));
  end loop;

  -- 3. One place left, and two for it.
  for i in 33 .. 40 loop
    select id into p from t_posts where n = i;
    perform tests.commit(format('begin; select tests.become(%L); %s; %s; commit;', ann, pg_temp.react(p, a1, 'up'), pg_temp.react(p, a2, 'boo')));
    said := tests.race(ann, pg_temp.react(p, a1, 'calm'), ann, pg_temp.react(p, a2, 'meh'));
    perform pg_temp.expect((said[1] is null) <> (said[2] is null) and coalesce(said[1], said[2]) = cap_words, format('round %s: two for the last place said %s', i, said));
    perform pg_temp.expect((select count(*) from reactions r where r.act = p and r.reactor_account = ann) = 3, format('round %s: not three reactions', i));
  end loop;

  -- 4. The second waits for the first, and then reads what the first left.
  for i in 41 .. 42 loop
    undone := i = 42;
    select id into p from t_posts where n = i;
    perform pg_temp.open('first', ann);
    perform pg_temp.open('second', ann);
    perform pg_temp.at_once('first', pg_temp.react(p, a1, 'up'), 'the first reaction');
    waiter := pg_temp.pid('second');
    perform extensions.dblink_send_query('second', pg_temp.react(p, a2, 'up'));
    for n in 1 .. 800 loop
      perform pg_stat_clear_snapshot();
      exit when exists (select 1 from pg_locks l where l.pid = waiter and l.locktype = 'advisory' and not l.granted);
      perform pg_temp.expect(extensions.dblink_is_busy('second') = 1 and n < 800, 'the second reaction did not wait its turn');
      perform pg_sleep(0.025);
    end loop;
    perform extensions.dblink_exec('first', case when undone then 'rollback' else 'commit' end);
    select r.said into one from extensions.dblink_get_result('second', false) as r(said text);
    one := extensions.dblink_error_message('second');
    perform * from extensions.dblink_get_result('second', false) as r(said text);
    perform pg_temp.expect(one like case when undone then 'OK' else '%you have already left that reaction here%' end, format('after the first %s, the second said %s', case when undone then 'was undone' else 'landed' end, one));
    perform extensions.dblink_exec('second', 'commit');
    perform pg_temp.expect((select array_agg(r.reactor_character) from reactions r where r.act = p) = array[case when undone then a2 else a1 end], 'the one that landed is not the one that should');
    perform extensions.dblink_disconnect('first');
    perform extensions.dblink_disconnect('second');
  end loop;

  -- 5. A session holds Ann's place on one Act, and nothing else: the tally of an Act is one row and one lock for everyone (0409), and is waited for as it always was. Ann waits there, which shows
  -- the place is the one react takes; Cat does not, nor Ann on another Act.
  select id into p from t_posts where n = 43;
  select id into q from t_posts where n = 44;
  perform pg_temp.open('holder', ann);
  perform pg_temp.open('ann', ann);
  perform pg_temp.open('cat', cat);
  perform * from extensions.dblink('holder', format('select pg_advisory_xact_lock(hashtextextended(%L, 0))::text', 'kayfabb.react.' || ann || '.' || p)) as r(said text);
  held := pg_temp.advisory(pg_temp.pid('holder'));
  perform pg_temp.at_once('cat', pg_temp.react(p, c1, 'boo'), 'another player''s reaction to the same Act');
  perform pg_temp.at_once('ann', pg_temp.react(q, a1, 'up'), 'the same player''s reaction to another Act');
  -- Cat's is undone first, so that only the place is left to wait for.
  perform extensions.dblink_exec('cat', 'rollback');
  one := '';
  begin
    perform pg_temp.at_once('ann', pg_temp.react(p, a2, 'up'), 'the same player');
  exception when raise_exception then one := sqlerrm;
  end;
  perform pg_temp.expect(one = 'the same player waited', 'the held place is not the one react takes: ' || one);
  perform extensions.dblink_exec('ann', 'rollback');
  perform extensions.dblink_exec('holder', 'rollback');

  -- 6. Through act_once the request's lock comes first, so a copy that waits for its press holds no reaction's place.
  perform extensions.dblink_exec('ann', 'begin');
  perform pg_temp.open('ann2', ann);
  one := gen_random_uuid()::text;
  perform pg_temp.at_once('ann', format('select act_once(%L, ''d'', ''react'', %L::jsonb)::text', one, jsonb_build_object('target', p, 'through', a1, 'reaction', 'up')), 'the first press');
  whole := pg_temp.advisory(pg_temp.pid('ann'));
  perform pg_temp.expect(cardinality(held) = 1 and held <@ whole, format('a press does not hold its reaction''s place: %s, not %s', whole, held));
  waiter := pg_temp.pid('ann2');
  perform extensions.dblink_send_query('ann2', format('select act_once(%L, ''d'', ''react'', %L::jsonb)::text', one, jsonb_build_object('target', p, 'through', a1, 'reaction', 'up')));
  for n in 1 .. 800 loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_locks l where l.pid = waiter and l.locktype = 'advisory' and not l.granted);
    perform pg_temp.expect(n < 800, 'a copy of a press did not wait for the press');
    perform pg_sleep(0.025);
  end loop;
  perform pg_temp.expect(pg_temp.advisory(waiter) = '{}', 'a copy of a press holds a lock while it waits for the press');
  perform extensions.dblink_exec('ann', 'commit');
  perform * from extensions.dblink_get_result('ann2', false) as r(said text);
  perform pg_temp.expect(extensions.dblink_error_message('ann2') = 'OK', 'the copy was refused: ' || extensions.dblink_error_message('ann2'));
  perform * from extensions.dblink_get_result('ann2', false) as r(said text);
  perform extensions.dblink_exec('ann2', 'commit');
  perform pg_temp.expect((select count(*) from reactions r where r.act = p) = 1, 'a press and its copy left more than one reaction');
  perform extensions.dblink_disconnect('ann');
  perform extensions.dblink_disconnect('ann2');
  perform extensions.dblink_disconnect('cat');
  perform extensions.dblink_disconnect('holder');
end $$;

-- Who may call it is as it was.
do $$
begin
  perform pg_temp.expect(has_function_privilege('authenticated', 'react(uuid, uuid, text)', 'execute') and not has_function_privilege('anon', 'react(uuid, uuid, text)', 'execute'), 'react''s grants changed');
end $$;
