-- Acceptance for Task 4 of docs/plans/2027-01-02-staff-drawings-plan.md: the record and the limit. The numbers are the spec's.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.limits(weekly integer, per integer) returns void language sql as $$
  insert into settings (key, value) values ('drawings', jsonb_build_object('weekly', weekly, 'perPersona', per))
    on conflict (key) do update set value = excluded.value
$$;
-- A claim kept under a file, as drawn `ago`.
create function pg_temp.drawn(staff_key text, ago interval default '0', shows text default 'A picture.', sprites jsonb default '[]') returns uuid language plpgsql as $$
declare d uuid;
begin
  d := claim_drawing(staff_key);
  perform pg_temp.expect(d is not null, 'no place to draw for ' || staff_key);
  perform keep_drawing(d, 'f-' || d::text || '.png', shows, 'bg #000', 0, sprites);
  update staff_drawings set at = clock_timestamp() - ago where id = d;
  return d;
end $$;

-- 2: two claims at once never pass a limit between them. The rows are committed through dblink.
do $$
declare
  c record;
  first_ text; second_ text; tries integer;
begin
  for c in select * from (values ('the weekly limit', 1, 20, 'race-a', 'race-b'), ('the persona''s limit', 20, 1, 'race-c', 'race-c')) as v(name, weekly, per, one, two) loop
    perform tests.commit('delete from staff_drawings where true');
    perform tests.commit(format($q$insert into settings (key, value) values ('drawings', '{"weekly": %s, "perPersona": %s}') on conflict (key) do update set value = excluded.value$q$, c.weekly, c.per));
    perform extensions.dblink_connect('dr_a', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_connect('dr_b', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_exec('dr_a', 'begin');
    select said into first_ from extensions.dblink('dr_a', format('select claim_drawing(%L)::text', c.one)) as x(said text);
    perform pg_temp.expect(first_ is not null, '2: the first claim at ' || c.name || ' was refused');
    perform extensions.dblink_send_query('dr_b', format('/* dr-second */ select claim_drawing(%L)::text', c.two));
    tries := 0;
    loop
      perform pg_stat_clear_snapshot();
      exit when extensions.dblink_is_busy('dr_b') = 0
        or exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.pid <> pg_backend_pid() and s.query like '/* dr-second */%' and s.wait_event_type = 'Lock');
      tries := tries + 1;
      perform pg_temp.expect(tries < 800, '2: the second claim neither answered nor waited');
      perform pg_sleep(0.025);
    end loop;
    perform extensions.dblink_exec('dr_a', 'commit');
    select said into second_ from extensions.dblink_get_result('dr_b') as x(said text);
    perform extensions.dblink_disconnect('dr_a');
    perform extensions.dblink_disconnect('dr_b');
    perform pg_temp.expect(second_ is null, '2: two claims at once passed ' || c.name);
  end loop;
  perform tests.commit('delete from staff_drawings where true');
end $$;

-- 1: SQL's settings_held refuses what instanceProblems names.
do $$
declare v text; taken boolean;
begin
  foreach v in array array['{"weekly": 0, "perPersona": 0}', '{"weekly": 20, "perPersona": 20}'] loop
    insert into settings (key, value) values ('drawings', v::jsonb) on conflict (key) do update set value = excluded.value;
  end loop;
  foreach v in array array['{"weekly": -1, "perPersona": 2}', '{"weekly": 21, "perPersona": 2}', '{"weekly": 1.5, "perPersona": 2}', '{"weekly": "3", "perPersona": 2}',
    '{"weekly": 3, "perPersona": -1}', '{"weekly": 3, "perPersona": 21}', '{"weekly": 3, "perPersona": null}', '{"weekly": 3}', '{"perPersona": 2}', '{}',
    '{"weekly": 3, "perPersona": 2, "extra": 1}', '5', '"on"', '[3, 2]', 'null'] loop
    taken := true;
    begin
      insert into settings (key, value) values ('drawings', v::jsonb) on conflict (key) do update set value = excluded.value;
    exception when others then taken := false;
    end;
    perform pg_temp.expect(not taken, '1: settings_held took ' || v);
  end loop;
end $$;

-- 2: the limits, and what counts.
do $$
declare d uuid; e uuid; i integer;
begin
  delete from staff_drawings where true;
  perform pg_temp.limits(3, 2);
  d := claim_drawing('p1');
  perform pg_temp.expect(d is not null, '2: a first claim was refused');
  perform pg_temp.expect((select count(*) from staff_drawings where id = d and staff = 'p1' and file is null and why is null and post is null and at > now() - interval '1 minute') = 1, '2: the claim''s row');
  perform pg_temp.expect(claim_drawing('p1') is not null, '2: a second claim was refused');
  perform pg_temp.expect(claim_drawing('p1') is null, '2: a persona claimed past perPersona');
  perform pg_temp.expect(claim_drawing('p2') is not null, '2: another persona was refused under the weekly limit');
  perform pg_temp.expect(claim_drawing('p3') is null, '2: a claim passed the weekly limit');

  -- A claim with no file counts for ten minutes.
  update staff_drawings set at = clock_timestamp() - interval '9 minutes' where true;
  perform pg_temp.expect(claim_drawing('p3') is null, '2: a claim nine minutes old did not count');
  update staff_drawings set at = clock_timestamp() - interval '11 minutes' where true;
  perform pg_temp.expect(claim_drawing('p1') is not null, '2: a claim with no file counted after ten minutes');

  -- One with a file counts for seven days.
  delete from staff_drawings where true;
  perform pg_temp.limits(1, 1);
  d := pg_temp.drawn('p1', interval '6 days 23 hours');
  perform pg_temp.expect(claim_drawing('p1') is null, '2: a drawing under seven days old did not count');
  perform pg_temp.expect(claim_drawing('p2') is null, '2: a drawing did not count toward the week');
  update staff_drawings set at = clock_timestamp() - interval '7 days 1 minute' where id = d;
  perform pg_temp.expect(claim_drawing('p1') is not null, '2: a drawing over seven days old still counted');

  -- Five failures in 24 hours stop every persona.
  delete from staff_drawings where true;
  perform pg_temp.limits(20, 20);
  for i in 1..4 loop
    d := claim_drawing('f' || i);
    perform fail_drawing(d, 'it broke');
  end loop;
  e := claim_drawing('p1');
  perform pg_temp.expect(e is not null, '2: four failures stopped a claim');
  perform fail_drawing(e, 'it broke too');
  perform pg_temp.expect(claim_drawing('p9') is null, '2: a claim after five failures in 24 hours');
  perform pg_temp.expect(drawing_room('p9') ->> 'room' = 'false', '6: room after five failures');
  update staff_drawings set at = clock_timestamp() - interval '25 hours' where id = e;
  perform pg_temp.expect(claim_drawing('p9') is not null, '2: a failure over 24 hours old still counted');

  -- A missing setting, or a 0, gives no place.
  delete from staff_drawings where true;
  delete from settings where key = 'drawings';
  perform pg_temp.expect(claim_drawing('p1') is null, '2: a claim with no setting');
  perform pg_temp.expect(drawing_room('p1') ->> 'room' = 'false', '6: room with no setting');
  perform pg_temp.limits(0, 5);
  perform pg_temp.expect(claim_drawing('p1') is null, '2: a claim with weekly 0');
  perform pg_temp.limits(5, 0);
  perform pg_temp.expect(claim_drawing('p1') is null, '2: a claim with perPersona 0');
end $$;

-- 3, 4, 5: keeping, posting, failing.
do $$
declare
  d uuid; p uuid; bad text; taken boolean; r staff_drawings;
  ann uuid := tests.account('dr-ann'); me uuid; t uuid;
begin
  delete from staff_drawings where true;
  perform pg_temp.limits(20, 1);
  d := claim_drawing('p1');
  foreach bad in array array['a.gif', 'A.png', 'a/b.png', '../a.png', '.png', 'a.png?x=1', 'a b.png', 'a', repeat('a', 81) || '.png', E'a.png\nb'] loop
    taken := true;
    begin
      perform keep_drawing(d, bad, 's', 'src', 0, '[]');
    exception when others then taken := false;
    end;
    perform pg_temp.expect(not taken, '3: keep_drawing took the file ' || to_json(bad));
  end loop;
  perform keep_drawing(d, repeat('a', 80) || '.png', 'A hill.', 'bg #000', 3, '[{"name": "s", "colors": {"a": "#000"}, "rows": ["a"]}]');
  select * into r from staff_drawings where id = d;
  perform pg_temp.expect(r.file = repeat('a', 80) || '.png' and r.shows = 'A hill.' and r.source = 'bg #000' and r.skipped = 3 and r.sprites = '[{"name": "s", "colors": {"a": "#000"}, "rows": ["a"]}]'::jsonb and r.why is null, '3: what keep_drawing kept');

  me := tests.character(ann, 'Dr Ann');
  t := tests.thread('Drawings');
  p := tests.post(me, t);
  perform post_drawing(d, p);
  perform pg_temp.expect((select post from staff_drawings where id = d) = p, '4: post_drawing did not keep the post');

  perform pg_temp.expect(claim_drawing('p1') is null, '2: a kept drawing did not count');
  perform fail_drawing(d, 'the post was not written');
  select * into r from staff_drawings where id = d;
  perform pg_temp.expect(r.why = 'the post was not written' and r.file is null, '5: what fail_drawing kept');
  perform pg_temp.expect(claim_drawing('p1') is not null, '5: a failed drawing''s place was not free at once');
end $$;

-- 6, 7, 8: drawing_room.
do $$
declare
  ann uuid := tests.account('dr-bea'); boss uuid := tests.account('dr-admin');
  me uuid; t uuid; room jsonb; before_ bigint; d uuid; i integer;
  posts uuid[] := '{}';
  one constant jsonb := '[{"name": "a", "colors": {"x": "#111111"}, "rows": ["x"]}, {"name": "b", "colors": {"x": "#222222"}, "rows": ["x"]}]';
  two constant jsonb := '[{"name": "c", "colors": {"x": "#333333"}, "rows": ["x"]}, {"name": "a", "colors": {"x": "#444444"}, "rows": ["xx"]}]';
  three constant jsonb := '[{"name": "d", "colors": {"x": "#555555"}, "rows": ["x"]}]';
begin
  delete from staff_drawings where true;
  perform pg_temp.limits(20, 20);
  me := tests.character(ann, 'Dr Bea');
  t := tests.thread('More drawings');
  for i in 1..8 loop posts := posts || tests.post(me, t); end loop;

  room := drawing_room('p1');
  perform pg_temp.expect(room = '{"room": true, "sprites": [], "recent": []}'::jsonb, '7: drawing_room with no drawings gave ' || coalesce(room::text, 'null'));

  perform post_drawing(pg_temp.drawn('p1', '4 hours', 'First.', one), posts[1]);
  perform post_drawing(pg_temp.drawn('p1', '3 hours', 'Second.', two), posts[2]);
  perform post_drawing(pg_temp.drawn('p1', '2 hours', 'Third.', three), posts[3]);
  -- Not this persona's, not posted, and one an admin will hide.
  perform post_drawing(pg_temp.drawn('p2', '1 hour', 'Another''s.', '[{"name": "other", "colors": {}, "rows": ["."]}]'), posts[4]);
  perform pg_temp.drawn('p1', '30 minutes', 'Unposted.', '[{"name": "unposted", "colors": {}, "rows": ["."]}]');
  perform post_drawing(pg_temp.drawn('p1', '20 minutes', 'Hidden.', '[{"name": "hidden", "colors": {}, "rows": ["."]}]'), posts[5]);
  insert into admins (account) values (boss);
  perform tests.become(boss);
  perform decide(null, posts[5], 'hide');
  perform tests.unbecome();

  select count(*) into before_ from staff_drawings;
  room := drawing_room('p1');
  perform pg_temp.expect(room ->> 'room' = 'true', '6: room');
  perform drawing_room('p1');
  perform pg_temp.expect((select count(*) from staff_drawings) = before_, '6: asking for room changed the table');
  perform pg_temp.expect(room -> 'recent' = '["Third.", "Second.", "First."]'::jsonb, '7, 8: recent was ' || (room -> 'recent')::text);
  perform pg_temp.expect(room -> 'sprites' = jsonb_build_array(three -> 0, two -> 0, two -> 1, one -> 1), '7, 8: sprites were ' || (room -> 'sprites')::text);

  perform post_drawing(pg_temp.drawn('p1', '10 minutes', 'Fourth.'), posts[6]);
  perform pg_temp.expect(drawing_room('p1') -> 'recent' = '["Fourth.", "Third.", "Second."]'::jsonb, '7: recent is the last 3');

  -- Twelve own sprites, the most recently used first.
  select jsonb_agg(jsonb_build_object('name', 'n' || g, 'colors', '{}'::jsonb, 'rows', '["."]'::jsonb) order by g) into room from generate_series(1, 11) g;
  perform post_drawing(pg_temp.drawn('p1', '5 minutes', 'Fifth.', room), posts[7]);
  perform pg_temp.expect((select jsonb_agg(s ->> 'name' order by o) from jsonb_array_elements(drawing_room('p1') -> 'sprites') with ordinality as x(s, o))
    = (select jsonb_agg(n order by o) from unnest(array['n1','n2','n3','n4','n5','n6','n7','n8','n9','n10','n11','d']) with ordinality as y(n, o)), '7: the 12 most recently used sprites');

  -- room says what claim_drawing would do.
  perform pg_temp.limits(20, 1);
  perform pg_temp.expect(drawing_room('p1') ->> 'room' = 'false', '6: room at the persona''s limit');
  perform pg_temp.limits(1, 20);
  perform pg_temp.expect(drawing_room('p3') ->> 'room' = 'false', '6: room at the weekly limit');
end $$;

-- The table, the indexes and the functions; 9: who may reach them.
do $$
declare
  f regprocedure; got text; role_ text;
begin
  select string_agg(attname || ' ' || format_type(atttypid, atttypmod), ', ' order by attname) into got from pg_attribute where attrelid = 'public.staff_drawings'::regclass and attnum > 0 and not attisdropped;
  perform pg_temp.expect(got = 'at timestamp with time zone, file text, id uuid, post uuid, shows text, skipped integer, source text, sprites jsonb, staff text, why text', 'the table''s columns are ' || got);
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'public.staff_drawings'::regclass), 'the table has no row security');
  perform pg_temp.expect(not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'staff_drawings'), 'the table has a policy');
  perform pg_temp.expect(exists (select 1 from pg_indexes where tablename = 'staff_drawings' and indexdef like '%(staff, at%'), 'there is no index on (staff, at)');
  perform pg_temp.expect(exists (select 1 from pg_indexes where tablename = 'staff_drawings' and indexdef like '%(at%'), 'there is no index on (at)');
  foreach role_ in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_table_privilege(role_, 'public.staff_drawings', 'select, insert, update, delete'), '9: ' || role_ || ' may reach the table');
  end loop;
  foreach f in array array['public.claim_drawing(text)', 'public.keep_drawing(uuid,text,text,text,integer,jsonb)', 'public.post_drawing(uuid,uuid)', 'public.fail_drawing(uuid,text)', 'public.drawing_room(text)']::regprocedure[] loop
    perform pg_temp.expect(not has_function_privilege('anon', f, 'execute'), '9: anon may call ' || f::text);
    perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute'), '9: authenticated may call ' || f::text);
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), '9: service_role may not call ' || f::text);
    perform pg_temp.expect((select prosecdef and exists (select 1 from unnest(proconfig) c where c ~ '^search_path=.*pg_temp$') from pg_proc where oid = f), f::text || ' is not security definer with a search_path ending in pg_temp');
  end loop;
end $$;
