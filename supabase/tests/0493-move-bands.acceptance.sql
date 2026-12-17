-- What a move is now, and the count it ended on (the move band plan, Task 1; supabase/migrations/0493_move_bands.sql).
--
-- 1. moves_now answers one object for each distinct id that is a move and none for any other id; an empty or null list, a null or a repeated id adds nothing.
-- 2. The keys of an object: act, seq, thread, character, office (boss or mod, else null), kind, params, demand, landedAt, expiresAt, progress (a move in force with a demand: move_progress), end, keep.
-- 3. end_move writes {why, by}, and `progress` {done, of, met, checkedAt} where the move's stored count was counted and has no error; otherwise no progress key. An end that writes nothing answers as before.
-- 4. `end` is the latest move_end of the move (by created_at, then id), `keep` the latest move_keep.
-- 5. The answer is the same for every signed-in caller; anon cannot call it.
-- 6. thread_page has `moves`: moves_now of the page's moves and of the targets of the page's ends and keeps.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
-- The elements of an array in an order that compares.
create function pg_temp.sorted(j jsonb) returns jsonb language sql as $$
  select coalesce(jsonb_agg(e order by e ->> 'act'), '[]'::jsonb) from jsonb_array_elements(j) e
$$;
-- The one element of the answer for an Act, or null.
create function pg_temp.one(acts uuid[], act uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(moves_now(acts)) e where e ->> 'act' = act::text
$$;
create function pg_temp.boss() returns uuid language plpgsql as $$
declare made uuid;
begin
  select id into made from characters where staff = 'mb-boss';
  if made is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Mb Boss', 'mb-boss', 'persona', now()) returning id into made; end if;
  update seasons set boss = 'mb-boss' where ends_at is null and boss is distinct from 'mb-boss';
  return made;
end $$;
create function pg_temp.boss2() returns uuid language plpgsql as $$
declare made uuid;
begin
  select id into made from characters where staff = 'mb-boss2';
  if made is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Mb Boss Two', 'mb-boss2', 'persona', now()) returning id into made; end if;
  update seasons set boss = 'mb-boss2' where ends_at is null and boss is distinct from 'mb-boss2';
  return made;
end $$;
create function pg_temp.mod() returns uuid language plpgsql as $$
declare made uuid;
begin
  select id into made from characters where staff = 'mb-mod';
  if made is null then insert into characters (name, staff, staff_kind, debuted_at) values ('Mb Mod', 'mb-mod', 'persona', now()) returning id into made; end if;
  return made;
end $$;
create function pg_temp.sysboard_thread(title text) returns uuid language sql as $$
  insert into threads (board, title) select id, title from boards where is_system returning id
$$;
-- A move written as the tick writes it, at a time of the test's choosing.
create function pg_temp.move(in_thread uuid, payload jsonb, at timestamptz, by uuid default null) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  written := tests.act(coalesce(by, pg_temp.boss()), 'move', in_thread, payload, null, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return written;
end $$;
create function pg_temp.keep(move uuid, in_thread uuid, by uuid, at timestamptz) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  written := tests.act(by, 'move_keep', in_thread, '{}', move, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return written;
end $$;
-- A move's end at a time of the test's choosing, past end_move, as the one writer's setting allows.
create function pg_temp.end_at(move uuid, in_thread uuid, why text, by text, at timestamptz) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at) values (null, 'move_end', in_thread, move, jsonb_build_object('why', why, 'by', by), at) returning id into written;
  perform set_config('kayfabb.move_end_writer', '', true);
  return written;
end $$;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('mb-ann'); bob uuid := tests.account('mb-bob');
  pc uuid := tests.character(ann, 'Mb Player');
  boss uuid := pg_temp.boss(); boss2 uuid; mod uuid := pg_temp.mod();
  sys uuid := pg_temp.sysboard_thread('Mb moves'); general uuid := (select id from boards where slug = 'general');
  base timestamptz := now() - interval '10 days';
  post uuid := tests.post(pc, tests.thread('Mb talk'));
  plain jsonb := jsonb_build_object('kind', 'renameBoard', 'body', 'Words.', 'params', jsonb_build_object('board', general, 'name', 'Mb Palace', 'premise', 'Toast.', 'description', 'Toast board.'));
  dem jsonb := jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', general, 'count', 12));
  m_demand uuid; m_boss uuid; m_mod uuid; m_none uuid; m_admin uuid; m_expiring uuid; m_plain uuid;
  got jsonb; one jsonb; e jsonb; counted_at timestamptz := now() - interval '2 hours';
  ended jsonb; endact uuid; i integer; ids uuid[];
  k1 uuid; k2 uuid; e1 uuid; e2 uuid; m_two uuid; m_keep uuid;
  unknown uuid := gen_random_uuid();
  who text;
begin
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do update set structural = excluded.structural;
  insert into demand_kinds (key) values ('postsOnBoard') on conflict do nothing;

  m_demand := pg_temp.move(sys, plain || jsonb_build_object('office', 'boss', 'demand', dem, 'expires_at', now() + interval '2 days'), base);
  m_boss := pg_temp.move(sys, plain || jsonb_build_object('office', 'boss'), base + interval '1 hour');
  m_mod := pg_temp.move(sys, plain || jsonb_build_object('office', 'mod'), base + interval '2 hours', mod);
  m_none := pg_temp.move(sys, plain, base + interval '3 hours');
  m_admin := pg_temp.move(sys, plain || jsonb_build_object('office', 'admin'), base + interval '4 hours');

  -- Which ids answer: each distinct move once, and no other id.
  perform pg_temp.expect(moves_now(null) = '[]'::jsonb and moves_now('{}') = '[]'::jsonb, format('an empty or null list answered %s and %s', moves_now(null), moves_now('{}')));
  perform pg_temp.expect(moves_now(array[unknown, post]) = '[]'::jsonb, format('an unknown id and a post answered %s', moves_now(array[unknown, post])));
  perform pg_temp.expect(moves_now(array[null::uuid]) = '[]'::jsonb, 'a null id answered');
  got := moves_now(array[m_demand, m_demand, null, unknown, post, m_boss, m_demand]);
  perform pg_temp.expect(jsonb_typeof(got) = 'array' and jsonb_array_length(got) = 2, format('two distinct moves among noise answered %s', got));
  perform pg_temp.expect((select array_agg(x ->> 'act' order by x ->> 'act') from jsonb_array_elements(got) x) = (select array_agg(w::text order by w::text) from unnest(array[m_demand, m_boss]) w), format('the wrong moves answered: %s', got));

  -- The keys of an object, for a move in force with a demand and a count stored by the tick.
  update open_moves set progress = '{"done": 7, "of": 12, "met": false}'::jsonb, checked_at = counted_at where move_act = m_demand;
  one := pg_temp.one(array[m_demand], m_demand);
  perform pg_temp.expect(one is not null, 'the move did not answer');
  perform pg_temp.expect((one ->> 'seq')::integer = (select seq from acts where id = m_demand), 'seq: ' || one::text);
  perform pg_temp.expect((one ->> 'thread')::uuid = sys and (one ->> 'character')::uuid = boss, 'thread or character: ' || one::text);
  perform pg_temp.expect(one ->> 'office' = 'boss' and one ->> 'kind' = 'renameBoard', 'office or kind: ' || one::text);
  perform pg_temp.expect(one -> 'params' = (select payload -> 'params' from acts where id = m_demand), 'params: ' || one::text);
  perform pg_temp.expect(one -> 'demand' = dem, 'demand: ' || one::text);
  perform pg_temp.expect((one ->> 'landedAt')::timestamptz = base, 'landedAt: ' || one::text);
  perform pg_temp.expect((one ->> 'expiresAt')::timestamptz = move_expires_at(m_demand) and move_expires_at(m_demand) is not null, 'expiresAt: ' || one::text);
  perform pg_temp.expect(one -> 'progress' = move_progress(m_demand) and (one #>> '{progress,done}')::integer = 7 and (one #>> '{progress,of}')::integer = 12 and (one #>> '{progress,checkedAt}')::timestamptz = counted_at, 'progress: ' || one::text);
  perform pg_temp.expect(jsonb_typeof(one -> 'end') = 'null' and jsonb_typeof(one -> 'keep') = 'null', 'end or keep of a move in force: ' || one::text);
  perform pg_temp.expect((select count(*) from jsonb_object_keys(one)) = 13, 'the object has other keys than the thirteen: ' || one::text);

  -- A move not yet counted answers what move_progress answers; a move with no demand has no progress; the office is boss or mod, else null.
  one := pg_temp.one(array[m_boss, m_mod, m_none, m_admin], m_boss);
  perform pg_temp.expect(jsonb_typeof(one -> 'demand') = 'null' and jsonb_typeof(one -> 'progress') = 'null' and jsonb_typeof(one -> 'expiresAt') = 'null' and one ->> 'office' = 'boss', 'a move with no demand: ' || one::text);
  one := pg_temp.one(array[m_mod], m_mod);
  perform pg_temp.expect(one ->> 'office' = 'mod' and (one ->> 'character')::uuid = mod, 'a Mod''s move: ' || one::text);
  perform pg_temp.expect(jsonb_typeof(pg_temp.one(array[m_none], m_none) -> 'office') = 'null', 'a move with no office: ' || pg_temp.one(array[m_none], m_none)::text);
  perform pg_temp.expect(jsonb_typeof(pg_temp.one(array[m_admin], m_admin) -> 'office') = 'null', 'a move with another office: ' || pg_temp.one(array[m_admin], m_admin)::text);
  update open_moves set progress = null, checked_at = null where move_act = m_demand;
  one := pg_temp.one(array[m_demand], m_demand);
  perform pg_temp.expect(one -> 'progress' = move_progress(m_demand) and jsonb_typeof(one #> '{progress,checkedAt}') = 'null', 'a move not yet counted: ' || one::text);

  -- end_move: its payload carries the count it ended on, as move_progress answered it just before.
  update open_moves set progress = '{"done": 12, "of": 12, "met": true}'::jsonb, checked_at = counted_at where move_act = m_demand;
  ended := end_move(m_demand, 'met', 'tick');
  perform pg_temp.expect((ended ->> 'ended')::boolean and (ended ->> 'act') is not null, 'end_move answered ' || ended::text);
  endact := (ended ->> 'act')::uuid;
  perform pg_temp.expect((select payload ->> 'why' = 'met' and payload ->> 'by' = 'tick' and payload -> 'progress' is not null from acts where id = endact), 'the end payload: ' || (select payload::text from acts where id = endact));
  perform pg_temp.expect((select (payload #>> '{progress,done}')::integer = 12 and (payload #>> '{progress,of}')::integer = 12 and (payload #>> '{progress,met}')::boolean and (payload #>> '{progress,checkedAt}')::timestamptz = counted_at from acts where id = endact), 'the end''s progress: ' || (select payload::text from acts where id = endact));
  perform pg_temp.expect((select (select count(*) from jsonb_object_keys(payload -> 'progress')) = 4 from acts where id = endact), 'progress has other keys than done, of, met, checkedAt');
  -- an end that writes nothing is answered as before
  perform pg_temp.expect(end_move(m_demand, 'expired', 'tick') = jsonb_build_object('act', endact, 'ended', false), 'a second end answered ' || end_move(m_demand, 'expired', 'tick')::text);
  perform pg_temp.expect((select count(*) from acts where kind = 'move_end' and target_act_id = m_demand) = 1, 'a second end was written');
  -- an ended move's progress is null whatever open_moves holds (a row left behind with a stored count)
  insert into open_moves (move_act, landed_at, progress, checked_at) values (m_demand, base, '{"done": 3, "of": 12, "met": false}'::jsonb, counted_at) on conflict (move_act) do update set progress = excluded.progress, checked_at = excluded.checked_at;
  perform pg_temp.expect(jsonb_typeof(pg_temp.one(array[m_demand], m_demand) -> 'progress') = 'null', 'an ended move with a stored count has a progress: ' || pg_temp.one(array[m_demand], m_demand)::text);
  delete from open_moves where move_act = m_demand;
  -- the move read after its end: no progress, an end object
  one := pg_temp.one(array[m_demand], m_demand);
  e := one -> 'end';
  perform pg_temp.expect(jsonb_typeof(one -> 'progress') = 'null', 'an ended move still has a progress: ' || one::text);
  perform pg_temp.expect((e ->> 'act')::uuid = endact and e ->> 'why' = 'met' and e ->> 'by' = 'tick' and (e ->> 'at')::timestamptz = (select created_at from acts where id = endact), 'end: ' || e::text);
  perform pg_temp.expect((e #>> '{progress,done}')::integer = 12 and (e #>> '{progress,of}')::integer = 12 and (e #>> '{progress,met}')::boolean and (e #>> '{progress,checkedAt}')::timestamptz = counted_at, 'end.progress: ' || e::text);
  perform pg_temp.expect((select count(*) from jsonb_object_keys(e -> 'progress')) = 4, 'end.progress has other keys than done, of, met, checkedAt: ' || e::text);
  perform pg_temp.expect((select count(*) from jsonb_object_keys(e)) = 5, 'end has other keys than act, why, by, at, progress: ' || e::text);

  -- No count: none stored; never counted (checked_at null); a count with an error; a move with no demand. None of them has a progress key in the end's payload, and end.progress is null.
  for i in 1..4 loop
    m_two := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '5 hours' + i * interval '1 minute');
    if i = 2 then update open_moves set progress = '{"done": 1, "of": 5, "met": false}'::jsonb, checked_at = null where move_act = m_two; end if;
    if i = 3 then update open_moves set progress = '{"done": 0, "of": 0, "met": false, "error": "22023"}'::jsonb, checked_at = counted_at where move_act = m_two; end if;
    if i = 4 then update open_moves set progress = null, checked_at = counted_at where move_act = m_two; end if;
    endact := (end_move(m_two, 'expired', 'tick') ->> 'act')::uuid;
    perform pg_temp.expect((select not payload ? 'progress' and payload ->> 'why' = 'expired' and payload ->> 'by' = 'tick' from acts where id = endact), format('case %s: an end with no count has a progress key: %s', i, (select payload::text from acts where id = endact)));
    perform pg_temp.expect(jsonb_typeof(pg_temp.one(array[m_two], m_two) #> '{end,progress}') = 'null', format('case %s: end.progress is not null', i));
  end loop;
  endact := (end_move(m_boss, 'reversed', 'admin') ->> 'act')::uuid;
  perform pg_temp.expect((select not payload ? 'progress' and payload ->> 'by' = 'admin' from acts where id = endact), 'a move with no demand has a progress key in its end');
  perform pg_temp.expect(pg_temp.one(array[m_boss], m_boss) #>> '{end,by}' = 'admin' and pg_temp.one(array[m_boss], m_boss) #>> '{end,why}' = 'reversed', 'end of a reversed move');

  -- The latest end: a move may have two (a superseded one and another), the later by created_at.
  m_two := pg_temp.move(sys, plain, base + interval '6 hours');
  e1 := pg_temp.end_at(m_two, sys, 'superseded', 'tick', base + interval '7 hours');
  e2 := pg_temp.end_at(m_two, sys, 'reversed', 'admin', base + interval '8 hours');
  one := pg_temp.one(array[m_two], m_two);
  perform pg_temp.expect((one #>> '{end,act}')::uuid = e2 and one #>> '{end,why}' = 'reversed', 'the later end is not the end: ' || one::text);
  m_two := pg_temp.move(sys, plain, base + interval '6 hours');
  e1 := pg_temp.end_at(m_two, sys, 'reversed', 'admin', base + interval '7 hours');
  e2 := pg_temp.end_at(m_two, sys, 'superseded', 'tick', base + interval '8 hours');
  one := pg_temp.one(array[m_two], m_two);
  perform pg_temp.expect((one #>> '{end,act}')::uuid = e2 and one #>> '{end,why}' = 'superseded', 'the later end (superseded) is not the end: ' || one::text);

  -- The latest keep: {act, character, at}.
  -- (A keep is by the season's Boss, of a move in force in its own thread that is not already the Boss's: the second keep is by the next Boss.)
  m_keep := pg_temp.move(sys, plain || jsonb_build_object('office', 'mod'), base + interval '9 hours', mod);
  k1 := pg_temp.keep(m_keep, sys, boss, base + interval '10 hours');
  one := pg_temp.one(array[m_keep], m_keep);
  perform pg_temp.expect((one #>> '{keep,act}')::uuid = k1 and (one #>> '{keep,character}')::uuid = boss, 'the only keep: ' || one::text);
  boss2 := pg_temp.boss2();
  k2 := pg_temp.keep(m_keep, sys, boss2, base + interval '11 hours');
  perform pg_temp.boss();
  one := pg_temp.one(array[m_keep], m_keep);
  perform pg_temp.expect((one #>> '{keep,act}')::uuid = k2 and (one #>> '{keep,character}')::uuid = boss2 and (one #>> '{keep,at}')::timestamptz = base + interval '11 hours', 'keep: ' || one::text);
  perform pg_temp.expect((select count(*) from jsonb_object_keys(one -> 'keep')) = 3, 'keep has other keys than act, character, at: ' || one::text);
  perform pg_temp.expect(jsonb_typeof(one -> 'end') = 'null' and jsonb_typeof(pg_temp.one(array[m_none], m_none) -> 'keep') = 'null', 'end or keep of a move with none');

  -- The same for every signed-in caller; anon cannot call it.
  ids := array[m_demand, m_boss, m_mod, m_none, m_keep];
  got := moves_now(ids);
  perform tests.become(ann);
  perform pg_temp.expect(pg_temp.sorted(moves_now(ids)) = pg_temp.sorted(got), 'a player sees another answer');
  perform tests.become(bob);
  perform pg_temp.expect(pg_temp.sorted(moves_now(ids)) = pg_temp.sorted(got), 'another player sees another answer');
  perform tests.become_anon();
  who := pg_temp.refusal(format('select moves_now(%L::uuid[])', ids::text));
  perform tests.unbecome();
  perform pg_temp.expect(who like '42501%', 'anon called moves_now: ' || coalesce(who, 'no refusal'));
  perform pg_temp.expect(not has_function_privilege('anon', 'moves_now(uuid[])', 'execute') and has_function_privilege('authenticated', 'moves_now(uuid[])', 'execute'), 'the grants are not authenticated only');
end $$;

-- thread_page: `moves` is moves_now of the page's moves and of the targets of the page's ends and keeps, so a page that holds only an end or a keep carries the move it is of.
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('mb2-ann'); pc uuid := tests.character(ann, 'Mb2 Player');
  boss uuid := pg_temp.boss(); mod uuid := pg_temp.mod();
  general uuid := (select id from boards where slug = 'general');
  base timestamptz := now() - interval '3 days';
  plain jsonb := jsonb_build_object('kind', 'renameBoard', 'body', 'Words.', 'params', jsonb_build_object('board', general, 'name', 'Mb2 Palace', 'premise', 'Toast.', 'description', 'Toast board.'));
  ta uuid := pg_temp.sysboard_thread('Mb2 A'); tb uuid := pg_temp.sysboard_thread('Mb2 B'); tplain uuid := tests.thread('Mb2 plain');
  ma uuid; ma2 uuid; mb uuid; page jsonb; want jsonb; n integer;
begin
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do update set structural = excluded.structural;
  ma := pg_temp.move(ta, plain || jsonb_build_object('office', 'boss'), base);
  ma2 := pg_temp.move(ta, plain || jsonb_build_object('office', 'mod'), base + interval '1 hour', mod);
  mb := pg_temp.move(tb, plain, base + interval '2 hours');
  perform end_move(ma, 'expired', 'tick');
  perform pg_temp.keep(ma2, ta, boss, now());
  perform tests.post(pc, ta, 'A word.', now());

  -- The whole thread on one page: two moves, an end and a keep.
  perform tests.become(ann);
  page := thread_page(ta, 1, null, null, null);
  perform tests.unbecome();
  perform pg_temp.expect(page ? 'moves' and jsonb_typeof(page -> 'moves') = 'array', 'the page has no moves array: ' || left(page::text, 300));
  want := moves_now(array[ma, ma2]);
  perform pg_temp.expect(jsonb_array_length(want) = 2 and pg_temp.sorted(page -> 'moves') = pg_temp.sorted(want), format('the moves of a thread of two moves: %s', page -> 'moves'));
  perform pg_temp.expect(jsonb_typeof(pg_temp.one(array[ma], ma) -> 'end') = 'object' and jsonb_typeof(pg_temp.one(array[ma2], ma2) -> 'keep') = 'object', 'the page''s moves carry their end and keep');

  -- A thread with one move and nothing else.
  perform tests.become(ann);
  page := thread_page(tb, 1, null, null, null);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.sorted(page -> 'moves') = pg_temp.sorted(moves_now(array[mb])), format('the moves of a thread of one move: %s', page -> 'moves'));

  -- A page that holds only the end of a move, or only a keep, carries that move: one Act to a page, the end and the keep each on a page of its own.
  perform tests.become(ann);
  for n in 1..5 loop
    page := thread_page(ta, n, null, 1, null);
    exit when jsonb_array_length(page -> 'acts') = 0;
    if page -> 'acts' -> 0 ->> 'kind' = 'move_end' then
      perform pg_temp.expect(jsonb_array_length(page -> 'acts') = 1 and pg_temp.sorted(page -> 'moves') = pg_temp.sorted(moves_now(array[ma])), format('a page of an end only: %s', page -> 'moves'));
      perform set_config('mb.saw_end', 'yes', true);
    elsif page -> 'acts' -> 0 ->> 'kind' = 'move_keep' then
      perform pg_temp.expect(jsonb_array_length(page -> 'acts') = 1 and pg_temp.sorted(page -> 'moves') = pg_temp.sorted(moves_now(array[ma2])), format('a page of a keep only: %s', page -> 'moves'));
      perform set_config('mb.saw_keep', 'yes', true);
    elsif page -> 'acts' -> 0 ->> 'kind' = 'post' then
      perform pg_temp.expect(page -> 'moves' = '[]'::jsonb, format('a page of a post only: %s', page -> 'moves'));
    end if;
  end loop;
  perform tests.unbecome();
  perform pg_temp.expect(current_setting('mb.saw_end', true) = 'yes' and current_setting('mb.saw_keep', true) = 'yes', 'no page held only an end, or only a keep (the test cannot reach them)');

  perform tests.become(ann);
  page := thread_page(tplain, 1, null, null, null);
  perform tests.unbecome();
  perform pg_temp.expect(page -> 'moves' = '[]'::jsonb, format('a thread with no move has moves %s', page -> 'moves'));
end $$;
