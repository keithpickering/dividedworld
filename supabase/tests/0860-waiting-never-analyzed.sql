-- The waiting reads on a database that has never been analyzed (supabase/migrations/0860_waiting_reads_by_key.sql; #2882), which is what a large instance is just after an import. One persona has 200,000 summonses
-- behind it (half answered, half passed over, as the writes leave them), older than any wait; 35 summonses wait (30 tags, half of them in the thread of the whole history, and 5 replies), on a board of 20,000
-- threads in a forum of 20,000 characters. The planner is left with what it has of a table nobody has analyzed: no statistics, and a size guessed from its pages. Autovacuum cannot change that here: it sees
-- no uncommitted row. Each read is made as the app makes it and held to a block limit; on the reads as they stood each was in the hundreds of thousands of blocks or more.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.cost(stmt text) returns bigint language plpgsql as $$
declare plan json;
begin
  execute 'explain (analyze, buffers, format json) ' || stmt into plan;
  return (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;

do $$
declare
  me uuid := tests.character(tests.account('na-me'), 'Na Me'); mine uuid; one uuid; t uuid := tests.thread('Na'); old_t uuid := tests.thread('Na old');
  general uuid; said uuid; sess bigint; waiting uuid[]; got uuid[]; cost bigint; costs text := ''; r record; t_ text;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Na One', 'na-one', 'persona', now() - interval '100 days') returning id into one;
  insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 6, "perSession": 10}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
    on conflict (key) do update set value = excluded.value;
  -- A visit about to end, so that the tick's overtime reads the summonses too.
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'na-one', now() - interval '1 hour', now() + interval '30 seconds') returning id into sess;
  select board, owner into general, mine from threads, characters where threads.id = t and characters.id = me;

  -- The history, written past the triggers as an import writes it: the rows each write would have left.
  set local session_replication_role = replica;
  insert into characters (owner, name, name_key, name_look, debuted_at) select mine, 'Na ' || n, 'na ' || n, 'na ' || n, now() from generate_series(1, 20000) n;
  insert into threads (board, origin_board, title) select general, general, 'Na many ' || n from generate_series(1, 20000) n;
  -- 200,000 tags of the persona by a player, 40 to 100 days old.
  insert into acts (character, kind, thread, payload, seq, created_at)
    select me, 'post', old_t, '{"body": "Old."}', n, now() - interval '40 days' - n * interval '20 seconds' from generate_series(1, 200000) n;
  insert into persona_tags (act, tagged, thread, at) select a.id, one, a.thread, a.created_at from acts a where a.thread = old_t;
  -- The odd ones answered, each by a post of the persona that quotes it; the even ones passed over.
  insert into acts (character, kind, thread, payload, target_act_id, seq, created_at)
    select one, 'post', old_t, '{"body": "Answered."}', a.id, 200000 + a.seq, a.created_at from acts a where a.thread = old_t and a.seq % 2 = 1;
  insert into post_quotes (act, n, quoted, at) select p.id, 1, p.target_act_id, p.created_at from acts p where p.character = one;
  insert into pool_turns (id, day, staff, session, thread, post_act, quoting, chars, at) overriding system value
    select p.seq, p.created_at::date, 'na-one', 0, old_t, p.id, p.target_act_id, 0, p.created_at from acts p where p.character = one;
  insert into pool_answered (reply, staff, turn) select p.target_act_id, 'na-one', p.seq from acts p where p.character = one;
  insert into summons_settled (act, staff, author, by_act, passed, at) select p.target_act_id, 'na-one', me, p.id, false, p.created_at from acts p where p.character = one;
  insert into summons_settled (act, staff, author, by_act, passed, at) select a.id, 'na-one', me, a.id, true, a.created_at from acts a where a.thread = old_t and a.character = me and a.seq % 2 = 0;
  insert into pool_attempts (id, day, staff, session, thread, outcome, paid, chars, at) overriding system value
    select a.seq, a.created_at::date, 'na-one', 0, old_t, 'passed', true, 0, a.created_at from acts a where a.thread = old_t and a.character = me and a.seq % 2 = 0;
  insert into pool_attempt_replies (attempt, reply) select a.seq, a.id from acts a where a.thread = old_t and a.character = me and a.seq % 2 = 0;

  -- What waits: 30 tags, half in the history's thread, and 5 replies to a post of the persona.
  insert into acts (character, kind, thread, payload, seq) select me, 'post', case when n % 2 = 0 then t else old_t end, '{"body": "Now."}', 500000 + n from generate_series(1, 30) n;
  insert into persona_tags (act, tagged, thread, at) select a.id, one, a.thread, a.created_at from acts a where a.seq between 500001 and 500030 and a.thread in (t, old_t);
  insert into acts (character, kind, thread, payload, seq, created_at) values (one, 'post', t, '{"body": "Mine."}', 1, now() - interval '1 hour') returning id into said;
  insert into acts (character, kind, thread, payload, target_act_id, seq) select me, 'post', t, '{"body": "A reply."}', said, 100 + n from generate_series(1, 5) n;
  insert into post_quotes (act, n, quoted, at) select a.id, 1, said, a.created_at from acts a where a.target_act_id = said;
  set local session_replication_role = origin;
  select array_agg(a.id order by a.id) into waiting from acts a where a.thread in (t, old_t) and a.character = me and (a.seq between 500001 and 500030 or a.target_act_id = said);

  -- Never analyzed.
  foreach t_ in array array['acts', 'persona_tags', 'post_quotes', 'summons_settled', 'pool_answered', 'pool_turns', 'pool_attempts', 'pool_attempt_replies', 'threads', 'characters'] loop
    update pg_class set reltuples = -1, relpages = 0, relallvisible = 0 where oid = t_::regclass;
    delete from pg_statistic where starelid = t_::regclass;
  end loop;

  for r in select * from (values
    ('pool_waiting_rows', $q$select act from pool_waiting_rows(array['na-one'], now() - interval '48 hours')$q$, waiting, 3400),
    ('pool_waiting_in_thread', format($q$select act from pool_waiting_in_thread(%L, array['na-one'], now() - interval '48 hours')$q$, t),
      (select array_agg(a.id order by a.id) from acts a where a.id = any (waiting) and a.thread = t), 900),
    ('pool_waiting_in_thread', format($q$select act from pool_waiting_in_thread(%L, array['na-one'], now() - interval '48 hours')$q$, old_t),
      (select array_agg(a.id order by a.id) from acts a where a.id = any (waiting) and a.thread = old_t), 900),
    ('pool_waiting_in_board', format($q$select act from pool_waiting_in_board(%L, array['na-one'], now() - interval '48 hours')$q$, general), waiting, 1500)
  ) v(name, stmt, want, most) loop
    execute 'select array_agg(x.act order by x.act) from (' || r.stmt || ') x' into got;
    perform pg_temp.expect(got = r.want, format('%s lists %s of %s waiting', r.name, cardinality(got), cardinality(r.want)));
    discard plans;
    cost := pg_temp.cost(r.stmt);
    costs := costs || format(' %s %s,', r.name, cost);
    perform pg_temp.expect(cost < r.most, format('%s reads %s blocks on a database never analyzed', r.name, cost));
  end loop;
  discard plans;
  cost := pg_temp.cost('select summons_tick()');
  perform pg_temp.expect(cost < 20000, format('summons_tick reads %s blocks on a database never analyzed', cost));
  perform pg_temp.expect(summons_tick() and (select count(*) from staff_overtime o where o.session = sess) = 1, 'the tick does not see the summonses');
  raise notice 'blocks, never analyzed:% summons_tick %', costs, cost;
end $$;
