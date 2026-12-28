-- Every view the API roles may read is read as those roles (supabase/migrations/0461_view_reads_as_api_roles.sql).
--
-- A function a view calls is checked against the user reading the view, not the view's owner, so a view granted to anon or authenticated that calls a function those roles may not execute is a grant
-- that refuses every read: `permission denied for function staff_request_days` on moves_log, in the deployed log of 2026-11-28, is what this file was written for. The other files read their views as
-- postgres, which may execute everything, so none of them could see it.
--
-- 1. moves_log, with a staff request waiting (its lapses_at reads staff_request_days), a ruled one, a move and a visit, read as authenticated and as anon: each row as postgres reads it.
-- 2. The class, by the catalog: every function each view granted to anon, authenticated or service_role calls, directly or through the views it reads, is one that role may execute. This holds with no rows at all. my_cosmetic_log is
--    left out for service_role until #2383 settles its grant.
-- 3. The class, by reading: every view granted to anon or authenticated is read whole, every column of every row, as that role, over this file's world and the fixtures', and none is refused.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- ---- The world: a Boss and a Mod, a player, a thread with a request post, a request waiting and one ruled, a move and a visit ----
do $$
declare
  seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'vr-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'vr-boss', 'name', 'Views Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'vr-mod', 'name', 'Views Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('vr-mod'),
      'moves', jsonb_build_array(
        jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', '[]'::jsonb,
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'))));
  perform seed_instance(seed);
  insert into settings (key, value) values ('staffRequests', '{"daysMost": 4, "meetingMost": 10}') on conflict (key) do update set value = excluded.value;
  insert into boards (slug, name, description) values ('vr-games', 'Games', 'Talk about games.');
  perform tests.account('vr-ann');
  perform tests.character((select id from auth.users where email = 'vr-ann@test.invalid'), 'Vr Poster');
end $$;

create function pg_temp.poster() returns uuid language sql as $$ select id from characters where name = 'Vr Poster' $$;

-- A request post in a thread of its own and the staff member's turn reply to it, recorded as a request ruled `ruling` (a confer joins the queue by staff_requests' own trigger).
create function pg_temp.request(staff text, label text, ruling text) returns bigint language plpgsql as $$
declare
  t uuid;
  p0 uuid;
  r uuid;
  tn uuid;
  q bigint;
begin
  insert into threads (board, title) select b.id, 'Req ' || label from boards b where b.slug = 'vr-games' returning id into t;
  p0 := (write_staff_act(staff, 'post', t, null, jsonb_build_object('body', 'Staff opener ' || label)) ->> 'id')::uuid;
  r := tests.act(pg_temp.poster(), 'post', t, jsonb_build_object('body', 'Please move this thread ' || label), p0);
  tn := (write_staff_act(staff, 'post', t, r, jsonb_build_object('body', 'Turn reply ' || label)) ->> 'id')::uuid;
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office, at)
    values (r, t, pg_temp.poster(), staff, tn, ruling, 'mod', now() - interval '1 hour') returning id into q;
  return q;
end $$;

do $$
declare
  t uuid;
  post uuid;
begin
  perform pg_temp.request('vr-mod', 'waiting', 'confer');
  perform pg_temp.request('vr-mod', 'refused', 'reject');
  insert into threads (board, title) select b.id, 'Causes' from boards b where b.slug = 'vr-games' returning id into t;
  post := tests.post(pg_temp.poster(), t, 'A post.');
  -- A move of the Boss's, with its expiry (moves_log's first branch reads it through move_expires_at).
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act((select id from characters where staff = 'vr-boss'), 'move', t,
    jsonb_build_object('kind', 'setRule', 'body', 'A rule.', 'expires_at', now() + interval '2 days',
      'params', jsonb_build_object('board', (select id from boards where slug = 'vr-games'), 'predicate', 'noAllCaps', 'param', null, 'band', 'minor')),
    null, clock_timestamp());
  perform set_config('kayfabb.staff_writer', '', true);
  -- A Mod's visit to the post.
  perform write_staff_act('vr-mod', 'visit', t, post, jsonb_build_object(
    'charges', jsonb_build_array(jsonb_build_object('rule', 'Rule 1: no all-caps posts', 'rule_number', 1, 'board', (select board from threads where id = t), 'band', 'minor', 'cause', 'rule', 'about_act', post::text)),
    'ends_at', now() + interval '2 hours', 'challenge', jsonb_build_object('kind', 'distraction'), 'line', 'Looking.'));
end $$;

-- ---- 1. moves_log reads as authenticated and as anon, a waiting request's lapse included ----
do $$
declare
  as_postgres jsonb;
  seen jsonb;
  who text;
  lapses timestamptz;
begin
  select jsonb_agg(to_jsonb(m) order by m.kind, m.id) into as_postgres from moves_log m where m.staff in ('vr-boss', 'vr-mod');
  perform pg_temp.expect((select count(distinct e ->> 'kind') from jsonb_array_elements(as_postgres) e) = 3, format('the world reaches moves_log''s move, visit and request rows: %s', as_postgres));
  select (m.params ->> 'lapses_at')::timestamptz into lapses from moves_log m where m.kind = 'request' and m.staff = 'vr-mod' and m.params ->> 'ruling' = 'confer';
  perform pg_temp.expect(lapses = (select q.at + interval '4 days' from staff_requests q where q.ruling = 'confer' and q.staff = 'vr-mod'), format('a waiting request lapses daysMost (4) days after it was asked, not at %s', lapses));
  foreach who in array array['authenticated', 'anon'] loop
    begin
      if who = 'authenticated' then perform tests.become((select id from auth.users where email = 'vr-ann@test.invalid')); else perform tests.become_anon(); end if;
      select jsonb_agg(to_jsonb(m) order by m.kind, m.id) into seen from moves_log m where m.staff in ('vr-boss', 'vr-mod');
      perform tests.unbecome();
    exception when insufficient_privilege then
      perform tests.unbecome();
      raise exception 'moves_log read as % is refused: %', who, sqlerrm;
    end;
    perform pg_temp.expect(seen = as_postgres, format('moves_log read as %s is not what postgres reads: %s', who, seen));
  end loop;
end $$;

-- ---- 2. Every function a granted view calls is one its reader may execute (the catalog) ----
-- A view's rule depends on each function and operator it calls (pg_depend); a view it reads is followed to its own, since its calls are checked against the same reader. A materialized view is not
-- followed: its functions ran at its refresh. What the catalog cannot see: a call inside the body of a function the view calls (pg_depend stops at that function; a security definer's body runs as its
-- owner, but an invoker's runs as the reader) and a policy on a table a security_invoker view reads. Section 3 reads every view as its reader, and is the backstop for those.
do $$
declare
  bad text;
begin
  with recursive granted as (
    select r.role, c.oid as view
    from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated'), ('service_role')) r(role)
    where n.nspname = 'public' and c.relkind = 'v' and has_table_privilege(r.role, c.oid, 'select')
      and not (r.role = 'service_role' and c.relname = 'my_cosmetic_log')
  ), reads(role, view, rel) as (
    select g.role, g.view, g.view from granted g
    union
    select d.role, d.view, ref.oid
    from reads d join pg_rewrite rw on rw.ev_class = d.rel
    join pg_depend dp on dp.classid = 'pg_rewrite'::regclass and dp.objid = rw.oid and dp.refclassid = 'pg_class'::regclass
    join pg_class ref on ref.oid = dp.refobjid and ref.relkind = 'v' and ref.oid <> d.rel
  ), calls as (
    select d.role, d.view, dp.refobjid as fn
    from reads d join pg_rewrite rw on rw.ev_class = d.rel
    join pg_depend dp on dp.classid = 'pg_rewrite'::regclass and dp.objid = rw.oid and dp.refclassid = 'pg_proc'::regclass
    union
    select d.role, d.view, o.oprcode::oid
    from reads d join pg_rewrite rw on rw.ev_class = d.rel
    join pg_depend dp on dp.classid = 'pg_rewrite'::regclass and dp.objid = rw.oid and dp.refclassid = 'pg_operator'::regclass
    join pg_operator o on o.oid = dp.refobjid
  )
  select string_agg(format('%s reads %s, which calls %s', c.role, c.view::regclass, c.fn::regprocedure), '; ' order by c.role, c.view::regclass::text, c.fn::regprocedure::text) into bad
  from calls c where not has_function_privilege(c.role, c.fn, 'execute');
  if bad is not null then raise exception 'a view its reader cannot read: %', bad; end if;
end $$;

-- ---- 3. Every granted view reads whole as its reader (the executor) ----
-- Every column of every row (to_jsonb of the row, so no column can be planned away), as the player of this file's world for authenticated and as a visitor for anon.
do $$
declare
  v record;
  bad text := '';
  n integer := 0;
begin
  for v in
    select r.role, c.relname
    from pg_class c join pg_namespace ns on ns.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(role)
    where ns.nspname = 'public' and c.relkind in ('v', 'm') and has_table_privilege(r.role, c.oid, 'select')
    order by 1, 2
  loop
    n := n + 1;
    begin
      if v.role = 'authenticated' then perform tests.become((select id from auth.users where email = 'vr-ann@test.invalid')); else perform tests.become_anon(); end if;
      execute format('select count(to_jsonb(x)) from (select * from public.%I) x', v.relname);
      perform tests.unbecome();
    exception
      when insufficient_privilege then
        perform tests.unbecome();
        bad := bad || format(E'\n  %s reading %s: %s', v.role, v.relname, sqlerrm);
      when others then
        raise exception '% reading %: % %', v.role, v.relname, sqlstate, sqlerrm;
    end;
  end loop;
  perform pg_temp.expect(n > 50, format('only %s view reads were found to make', n));
  if bad <> '' then raise exception 'a view its reader cannot read:%', bad; end if;
end $$;
