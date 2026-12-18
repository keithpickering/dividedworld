-- moves_now and end_move, the builder's own tests (the move band plan, Task 1; supabase/migrations/0493_move_bands.sql). The acceptance test (0493-move-bands.acceptance.sql) holds the table of what each answer is; these hold what it does not
-- reach: the plan of moves_now for a move whose thread holds thousands of Acts is index probes (no read of the thread, no Seq Scan on acts), a tick that counts a move and ends it in one pass records the count it just stored, a count that
-- cannot be recorded (an `error` key even one that holds null, a missing checked_at, a stored value that is not a count) leaves no progress key, only the four keys of a count are copied, and the latest end and keep are settled by id at an
-- equal created_at.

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


-- The statement of moves_now (the one `return (select ...)` of its plpgsql body), lifted from its own definition with `acts` given as a literal list, planned. The function has `set search_path` and is a definer, so it is not inlined and its body cannot be explained through a call.
create function pg_temp.plan_of(ids uuid[]) returns jsonb language plpgsql as $$
declare def text := pg_get_functiondef('moves_now(uuid[])'::regprocedure); stmt text; plan jsonb;
begin
  stmt := substring(def from '(?s)\$function\$\s*begin\s*return \((select .*?)\);\s*end\s*\$function\$');
  if stmt is null then raise exception 'moves_now is not one select that can be lifted: %', def; end if;
  stmt := replace(stmt, 'moves_now.acts', quote_literal(ids::text) || '::uuid[]');
  execute 'explain (format json) ' || stmt into plan;
  return plan;
end $$;


select tests.unbecome();
do $$
declare
  ann uuid := tests.account('mbo-ann'); pc uuid := tests.character(ann, 'Mbo Player');
  boss uuid := pg_temp.boss(); boss2 uuid; mod uuid := pg_temp.mod();
  sys uuid := pg_temp.sysboard_thread('Mbo moves'); busy uuid := pg_temp.sysboard_thread('Mbo busy'); general uuid := (select id from boards where slug = 'general');
  base timestamptz := now() - interval '10 days';
  plain jsonb := jsonb_build_object('kind', 'renameBoard', 'body', 'Words.', 'params', jsonb_build_object('board', general, 'name', 'Mbo Palace', 'premise', 'Toast.', 'description', 'Toast board.'));
  dem jsonb := jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', general, 'count', 12));
  m uuid; m2 uuid; endact uuid; e1 uuid; e2 uuid; k1 uuid; k2 uuid; one jsonb; plan jsonb; node jsonb; i integer; j integer; tries integer;
  uses integer := 0; seq_on_acts integer := 0; counted_at timestamptz := now() - interval '3 hours'; p uuid; expect_id uuid; got_id uuid; ids uuid[] := '{}';
begin
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do update set structural = excluded.structural;
  insert into demand_kinds (key) values ('postsOnBoard') on conflict do nothing;

  -- The plan: a move in a thread of 3,000 Acts, among other moves, each with an end and some with a keep. The reads of the move's latest end and latest keep are by an index on target_act_id, and acts is never read in sequence.
  m := pg_temp.move(busy, plain || jsonb_build_object('office', 'mod'), base, mod);
  for i in 1..3000 loop
    p := tests.post(pc, busy, 'Busy ' || i, base + interval '1 hour' + i * interval '1 second');
    if i % 10 = 0 then perform tests.act(pc, 'card', busy, '{"card": "splat"}', p, base + interval '1 hour' + i * interval '1 second' + interval '1 millisecond'); end if;
  end loop;
  for i in 1..60 loop
    -- A keep is of a Mod Bot's move still in force, so every third move is a Mod Bot's and kept, and the others of the even ones are ended.
    if i % 3 = 0 then
      m2 := pg_temp.move(busy, plain || jsonb_build_object('office', 'mod'), base + i * interval '1 minute', mod);
      perform pg_temp.keep(m2, busy, boss, base + i * interval '1 minute' + interval '2 seconds');
    else
      m2 := pg_temp.move(busy, plain || jsonb_build_object('office', 'boss'), base + i * interval '1 minute');
      if i % 2 = 0 then perform pg_temp.end_at(m2, busy, 'expired', 'tick', base + i * interval '1 minute' + interval '1 second'); end if;
    end if;
    ids := ids || m2;
  end loop;
  perform pg_temp.keep(m, busy, boss, base + interval '2 hours');
  perform pg_temp.end_at(m, busy, 'reversed', 'admin', base + interval '3 hours');
  analyze acts;
  perform pg_temp.expect((select count(*) from acts where thread = busy) > 3000, 'the busy thread is not busy');
  plan := pg_temp.plan_of(array[m]);
  for node in select x.v from jsonb_path_query(plan, '$.**') x(v) where jsonb_typeof(x.v) = 'object' loop
    if node ->> 'Relation Name' = 'acts' and node ->> 'Node Type' like '%Index%' then uses := uses + 1; end if;
    if node ->> 'Node Type' = 'Seq Scan' and node ->> 'Relation Name' = 'acts' then seq_on_acts := seq_on_acts + 1; end if;
  end loop;
  perform pg_temp.expect(seq_on_acts = 0, format('the plan reads acts in sequence: %s', plan));
  perform pg_temp.expect(uses >= 3, format('the plan holds %s index reads of acts (the move, its end, its keep), fewer than three: %s', uses, plan));
  -- And the same for a page of sixty moves at once.
  plan := pg_temp.plan_of(ids);
  seq_on_acts := 0;
  for node in select x.v from jsonb_path_query(plan, '$.**') x(v) where jsonb_typeof(x.v) = 'object' loop
    if node ->> 'Node Type' = 'Seq Scan' and node ->> 'Relation Name' = 'acts' then seq_on_acts := seq_on_acts + 1; end if;
  end loop;
  perform pg_temp.expect(seq_on_acts = 0, format('the plan for sixty moves reads acts in sequence: %s', plan));
  one := moves_now(array[m]) -> 0;
  perform pg_temp.expect(one #>> '{end,why}' = 'reversed' and (one #>> '{keep,character}')::uuid = boss, 'the busy move''s end and keep: ' || one::text);

  -- A tick that counts a move and ends it in one pass: the count stored a statement before the end is the count the end records, to the microsecond.
  m := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '1 day');
  update open_moves set progress = '{"done": 9, "of": 12, "met": false}'::jsonb, checked_at = clock_timestamp() where move_act = m returning checked_at into counted_at;
  endact := (end_move(m, 'expired', 'tick') ->> 'act')::uuid;
  perform pg_temp.expect((select (payload #>> '{progress,done}')::integer = 9 and (payload #>> '{progress,of}')::integer = 12 and (payload #>> '{progress,met}')::boolean is false and (payload #>> '{progress,checkedAt}')::timestamptz = counted_at from acts where id = endact),
                         'the end did not record the count just stored: ' || (select payload::text from acts where id = endact));
  perform pg_temp.expect((select payload ->> 'checkedAt' is null and (select count(*) from jsonb_object_keys(payload)) = 3 from acts where id = endact), 'the end payload holds keys other than why, by and progress');

  -- Only the count's four keys are copied: a stored count with a note of the tick's own is not recorded whole.
  m := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '1 day 1 minute');
  update open_moves set progress = '{"done": 1, "of": 2, "met": false, "note": "x"}'::jsonb, checked_at = counted_at where move_act = m;
  endact := (end_move(m, 'unmet', 'tick') ->> 'act')::uuid;
  perform pg_temp.expect((select (select count(*) from jsonb_object_keys(payload -> 'progress')) = 4 and not payload -> 'progress' ? 'note' from acts where id = endact), 'a stored note was copied: ' || (select payload::text from acts where id = endact));

  -- A count that cannot be recorded: an error key that holds null is still an error key; a row that is gone has none.
  m := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '1 day 2 minutes');
  update open_moves set progress = '{"done": 0, "of": 0, "met": false, "error": null}'::jsonb, checked_at = counted_at where move_act = m;
  endact := (end_move(m, 'expired', 'tick') ->> 'act')::uuid;
  perform pg_temp.expect((select not payload ? 'progress' from acts where id = endact), 'a count with a null error was recorded');
  m := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '1 day 3 minutes');
  delete from open_moves where move_act = m;
  endact := (end_move(m, 'expired', 'tick') ->> 'act')::uuid;
  perform pg_temp.expect((select not payload ? 'progress' and payload ->> 'why' = 'expired' from acts where id = endact), 'a move with no open_moves row recorded a count');
  perform pg_temp.expect(jsonb_typeof(moves_now(array[m]) -> 0 #> '{end,progress}') = 'null', 'end.progress of a move that recorded none is not null');
  -- An end written before the change, or by hand, whose progress is not a count, answers null and not the stray value.
  m := pg_temp.move(sys, plain, base + interval '1 day 4 minutes');
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at) values (null, 'move_end', sys, m, '{"why": "expired", "by": "tick", "progress": "7 of 12"}', base + interval '1 day 5 minutes');
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect(jsonb_typeof(moves_now(array[m]) -> 0 #> '{end,progress}') = 'null', 'a stray progress string was answered: ' || (moves_now(array[m]) -> 0)::text);

  -- A stored progress that is not an object (a jsonb string, an array) is no count: the end records none.
  m := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '1 day 6 minutes');
  update open_moves set progress = '"7 of 12"'::jsonb, checked_at = counted_at where move_act = m;
  endact := (end_move(m, 'expired', 'tick') ->> 'act')::uuid;
  perform pg_temp.expect((select not payload ? 'progress' from acts where id = endact), 'a stored string was recorded as a count: ' || (select payload::text from acts where id = endact));
  m := pg_temp.move(sys, plain || jsonb_build_object('demand', dem), base + interval '1 day 7 minutes');
  update open_moves set progress = '[9, 12]'::jsonb, checked_at = counted_at where move_act = m;
  endact := (end_move(m, 'expired', 'tick') ->> 'act')::uuid;
  perform pg_temp.expect((select not payload ? 'progress' from acts where id = endact), 'a stored array was recorded as a count');

  -- The tick itself: a move whose demand it finds met in this pass, with an older, unmet count stored beforehand, ends on the count the tick just read, not the one it replaced.
  declare
    tg uuid := (select id from boards where slug = 'general'); tpc uuid := tests.character(tests.account('mbo-tick'), 'Mbo Ticker'); tth uuid := tests.thread('Mbo tick thread');
    tm uuid; stale timestamptz := now() - interval '1 hour'; ran jsonb; fresh jsonb;
  begin
    update open_moves set checked_at = now() where true;
    tm := pg_temp.move(sys, plain || jsonb_build_object('demand', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', tg, 'count', 1))), now() - interval '30 minutes');
    perform tests.post(tpc, tth, 'Meets the demand.', now() - interval '10 minutes');
    update open_moves set progress = '{"done": 0, "of": 1, "met": false}'::jsonb, checked_at = stale where move_act = tm;
    ran := system_tick();
    perform pg_temp.expect((ran ->> 'met')::integer >= 1, 'the tick did not meet the move: ' || ran::text);
    fresh := (select payload -> 'progress' from acts where kind = 'move_end' and target_act_id = tm);
    perform pg_temp.expect(fresh is not null and (fresh ->> 'met')::boolean is true and (fresh ->> 'done')::integer >= (fresh ->> 'of')::integer and (fresh ->> 'checkedAt')::timestamptz > stale,
                           'the end recorded the previous tick''s count and not the one just read: ' || coalesce(fresh::text, 'none'));
  end;

  -- At an equal created_at the later end is the one with the greater id, whichever way the ids fall: five moves, each with a superseded end and another at one instant.
  for i in 1..5 loop
    m := pg_temp.move(sys, plain, base + interval '2 days' + i * interval '1 minute');
    e1 := pg_temp.end_at(m, sys, 'superseded', 'tick', base + interval '3 days');
    e2 := pg_temp.end_at(m, sys, 'reversed', 'admin', base + interval '3 days');
    expect_id := (select x.id from (select e1 as id union all select e2) x order by x.id desc limit 1);
    got_id := (moves_now(array[m]) -> 0 #>> '{end,act}')::uuid;
    perform pg_temp.expect(got_id = expect_id, format('case %s: the end at an equal time is %s and not the greater id %s', i, got_id, expect_id));
  end loop;
  -- The same for two keeps at one instant, by two Bosses.
  m := pg_temp.move(sys, plain || jsonb_build_object('office', 'mod'), base + interval '4 days', mod);
  k1 := pg_temp.keep(m, sys, boss, base + interval '5 days');
  boss2 := pg_temp.boss2();
  k2 := pg_temp.keep(m, sys, boss2, base + interval '5 days');
  expect_id := greatest(k1, k2);
  one := moves_now(array[m]) -> 0;
  perform pg_temp.expect((one #>> '{keep,act}')::uuid = expect_id, format('the keep at an equal time is %s and not the greater id %s', one #>> '{keep,act}', expect_id));
  perform pg_temp.expect((one #>> '{keep,character}')::uuid = (select "character" from acts where id = expect_id), 'the keep''s character is not its Act''s');

  -- The function is stable, a definer, with the house search_path, and not callable by anon or public.
  perform pg_temp.expect((select provolatile from pg_proc where oid = 'moves_now(uuid[])'::regprocedure) = 's' and (select prosecdef from pg_proc where oid = 'moves_now(uuid[])'::regprocedure), 'moves_now is not a stable definer');
  perform pg_temp.expect((select proconfig::text from pg_proc where oid = 'moves_now(uuid[])'::regprocedure) like '%pg_temp%', 'moves_now has no search_path ending pg_temp');
  perform pg_temp.expect(not has_function_privilege('public', 'moves_now(uuid[])', 'execute'), 'public can call it');
end $$;
