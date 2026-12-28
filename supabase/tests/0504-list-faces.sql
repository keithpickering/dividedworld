-- Builder's cases for the faces in the lists (docs/plans/2026-12-17-list-faces-plan.md, Task 1), beside what 0504-list-faces.acceptance.sql holds: the faces on a roster
-- entry's and an announcements landing's names, a stored entry that is malformed or names no character, the same face for every caller, the redefined functions' security,
-- settings and grants, and the stored payload, which a read never writes.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'expected: %', what; end if;
end $$;

create table pg_temp.lf (k text primary key, v uuid);
grant all on pg_temp.lf to public;

select tests.unbecome();
do $$
declare
  o1 uuid := tests.account('bf-o1'); o2 uuid := tests.account('bf-o2'); other uuid := tests.account('bf-other');
  c_with uuid; c_none uuid;
  fin bigint; t uuid; ann uuid; tally uuid; roster uuid; w timestamptz := now() - interval '1 hour';
begin
  c_with := tests.character(o1, 'Bf With', 'alpha', now() - interval '90 days');
  c_none := tests.character(o2, 'Bf None', 'alpha', now() - interval '90 days');
  insert into character_profiles (character, avatar_square, square_frame) values (c_with, 'sq-bf.webp', '{"x": 0, "y": 0, "w": 1, "h": 1}');
  insert into pg_temp.lf values ('o1', o1), ('other', other), ('with', c_with), ('none', c_none);
  update standings set amount = 300 where character = c_with and season = (select id from current_season);
  insert into seasons (number, starts_at, ends_at, results_at) values (92, '1992-01-01', '1992-02-01', '1992-02-01') returning id into fin;
  insert into season_results (season, character, name, place, standing) values (fin, c_with, 'Bf With', 1, 30), (fin, c_none, 'Bf None', 2, 20);

  -- a tally whose stored entries are good, then malformed every way a payload could be
  t := tests.thread('Bf tally');
  tally := tests.act(null, 'tally', t, jsonb_build_object('season', 92, 'part', 1, 'of', 1,
    'debuts', jsonb_build_array(
      jsonb_build_object('character', c_with, 'name', 'first'), 7, 'a word', null, jsonb_build_array(1), jsonb_build_object('name', 'no character'),
      jsonb_build_object('character', 'not-a-uuid', 'name', 'bad'), jsonb_build_object('character', 12, 'name', 'number'),
      jsonb_build_object('character', gen_random_uuid(), 'name', 'nobody'), jsonb_build_object('character', c_none, 'name', 'last')),
    'turns', jsonb_build_array('a word', jsonb_build_object('name', 'no character'))), null, now() - interval '3 hours');

  -- a roster entry: the Turns its record landed
  insert into settlements (starts_at, ends_at, season) values (w - interval '1 hour', w, (select id from seasons where ends_at is null));
  roster := tests.act(c_with, 'post', tests.thread('Bf roster'), '{"body": "The Turns are in."}', null, now() - interval '2 hours');
  insert into roster_entries (window_end, season, acts, record) values (w, (select id from seasons where ends_at is null), array[roster],
    jsonb_build_object('landedCount', 2, 'landed', jsonb_build_array(jsonb_build_object('character', c_with, 'name', 'Bf With'), jsonb_build_object('character', c_none, 'name', 'Bf None'))));
  insert into news_landed (act, kind, landed_at) values (roster, 'roster', now() - interval '2 hours');

  -- an announcements landing: a debut and a Turn as a settlement wrote them before 0436
  ann := tests.thread('Bf announcements');
  perform tests.old_debut(c_with, ann, 'alpha', now() - interval '1 hour');
  perform tests.old_debut(c_none, ann, 'alpha', now() - interval '1 hour');
  insert into pg_temp.lf values ('tally', tally), ('roster', roster), ('ann', ann);
end $$;

-- ---- The redefined functions keep their security, volatility, settings and grants ----
do $$
declare
  f record; n integer := 0;
begin
  for f in select p.oid::regprocedure as sig, p.proname, p.prosecdef, p.provolatile, p.proconfig
           from pg_proc p where p.pronamespace = 'public'::regnamespace
             and p.proname in ('standings_page', 'results_page', 'season_page', 'season_news', 'admin_awards', 'search_threads', 'search_posts') loop
    n := n + 1;
    perform pg_temp.expect(f.prosecdef = (f.proname in ('standings_page', 'season_news', 'admin_awards')), f.proname || ' keeps its security');
    perform pg_temp.expect(f.provolatile = 's', f.proname || ' is stable');
    perform pg_temp.expect(f.proconfig @> array['search_path=public, pg_temp', 'plan_cache_mode=force_generic_plan', 'jit=off'], f.proname || ' keeps its settings: ' || f.proconfig::text);
    perform pg_temp.expect(has_function_privilege('authenticated', f.sig, 'execute') and has_function_privilege('service_role', f.sig, 'execute')
                           and not has_function_privilege('anon', f.sig, 'execute'), f.proname || ' keeps its grants');
    perform pg_temp.expect(not exists (select 1 from pg_proc p, aclexplode(p.proacl) a where p.oid = f.sig and a.grantee = 0), f.proname || ' is not public');
  end loop;
  perform pg_temp.expect(n = 7, 'one of each of the seven, got ' || n);
  select p.oid::regprocedure as sig, p.prosecdef, p.provolatile, p.proconfig into f from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'news_faces';
  perform pg_temp.expect(not f.prosecdef and f.provolatile = 's' and f.proconfig @> array['search_path=public, pg_temp', 'plan_cache_mode=force_generic_plan', 'jit=off'], 'news_faces is an invoker, stable, with the reads'' settings');
  perform pg_temp.expect(not has_function_privilege('authenticated', f.sig, 'execute') and not has_function_privilege('anon', f.sig, 'execute'), 'news_faces is not a client''s to call');
end $$;

-- ---- A detail whose list is no list, or none at all, is as it was ----
do $$
begin
  perform pg_temp.expect(news_faces('{"turns": "not a list", "top": [], "other": [{"a": 1}]}') = '{"turns": "not a list", "top": [], "other": [{"a": 1}]}', 'what is no list is left alone');
  perform pg_temp.expect(news_faces(null) is null and news_faces('{}') = '{}', 'no detail stays no detail');
end $$;

-- ---- The news: a roster entry's and an announcements landing's names carry the face, a malformed entry fails nothing, and order holds ----
do $$
declare
  c_with uuid := (select v from pg_temp.lf where k = 'with'); c_none uuid := (select v from pg_temp.lf where k = 'none');
  n record; d jsonb; stored jsonb; after_read jsonb;
begin
  stored := (select jsonb_build_object('tally', (select payload from acts where id = (select v from pg_temp.lf where k = 'tally')),
                                       'roster', (select jsonb_agg(record) from roster_entries),
                                       'ann', (select jsonb_agg(payload order by seq) from acts where thread = (select v from pg_temp.lf where k = 'ann'))));
  perform tests.become((select v from pg_temp.lf where k = 'other'));

  select * into n from season_news(null, 20) x where x.kind = 'tally' and x.act = (select v from pg_temp.lf where k = 'tally');
  d := n.detail -> 'debuts';
  perform pg_temp.expect(jsonb_array_length(d) = 10, 'every stored entry is still there: ' || d::text);
  perform pg_temp.expect((d -> 0) = jsonb_build_object('character', c_with, 'name', 'first', 'avatar_square', 'sq-bf.webp'), 'the first entry, with its face: ' || d::text);
  perform pg_temp.expect((d -> 1) = '7' and (d -> 2) = '"a word"' and (d -> 3) = 'null' and (d -> 4) = '[1]', 'an element that is no object is as it was stored: ' || d::text);
  perform pg_temp.expect((select bool_and(e -> 'avatar_square' = 'null') from jsonb_array_elements(d) with ordinality t(e, i) where i between 6 and 10), 'no character found gives null: ' || d::text);
  perform pg_temp.expect((d #>> '{9,name}') = 'last', 'order holds: ' || d::text);
  perform pg_temp.expect(n.detail -> 'turns' = '["a word", {"name": "no character", "avatar_square": null}]', 'the turns too: ' || n.detail::text);

  select * into n from season_news(null, 20) x where x.kind = 'roster';
  perform pg_temp.expect(n.detail #> '{turns,0,avatar_square}' = '"sq-bf.webp"' and n.detail #> '{turns,1,avatar_square}' = 'null', 'a roster entry''s names carry the face: ' || n.detail::text);

  select * into n from season_news(null, 20) x where x.kind = 'tally' and x.thread = (select v from pg_temp.lf where k = 'ann');
  perform pg_temp.expect(n.detail #>> '{debuts,0,name}' = 'Bf With' and n.detail #> '{debuts,0,avatar_square}' = '"sq-bf.webp"'
                         and n.detail #> '{debuts,1,avatar_square}' = 'null' and n.detail -> 'turns' = '[]', 'an announcements landing''s names carry the face: ' || n.detail::text);

  perform tests.unbecome();
  -- the alerts read the news too (an internal helper of theirs), and go on reading it past the malformed entries
  perform * from alerts_news(null, 20);

  after_read := (select jsonb_build_object('tally', (select payload from acts where id = (select v from pg_temp.lf where k = 'tally')),
                                           'roster', (select jsonb_agg(record) from roster_entries),
                                           'ann', (select jsonb_agg(payload order by seq) from acts where thread = (select v from pg_temp.lf where k = 'ann'))));
  perform pg_temp.expect(after_read = stored and not (stored::text like '%avatar_square%'), 'a read writes no face into a payload or a record');
end $$;

-- ---- The face is the same whoever asks ----
do $$
declare
  owner_saw jsonb; other_saw jsonb; service_saw jsonb;
  read_all constant text := $q$select jsonb_build_object(
      'standings', (select jsonb_agg(s.avatar_square) from standings_page(0, 50) s),
      'results', (select jsonb_agg(r.avatar_square) from results_page(92, 1) r),
      'page_s', (select jsonb_agg(x -> 'avatar_square') from jsonb_array_elements(season_page('standings', null, null, 1) -> 'standings') x),
      'page_r', (select jsonb_agg(x -> 'avatar_square') from jsonb_array_elements(season_page('results', 92, null, 1) -> 'results') x),
      'news', (select jsonb_agg(n.detail order by n.at, n.kind) from season_news(null, 20) n),
      'posts', (select jsonb_agg(x -> 'avatar_square') from jsonb_array_elements(search_posts('Turns', null, null, null, null, false, 'newest', null, 20) -> 'results') x))$q$;
begin
  perform tests.become((select v from pg_temp.lf where k = 'o1'));
  execute read_all into owner_saw;
  perform tests.unbecome();
  perform tests.become((select v from pg_temp.lf where k = 'other'));
  execute read_all into other_saw;
  perform tests.unbecome();
  perform tests.become_service();
  execute read_all into service_saw;
  perform tests.unbecome();
  perform pg_temp.expect(owner_saw #> '{results,0}' = '"sq-bf.webp"' and owner_saw #> '{posts,0}' = '"sq-bf.webp"', 'the face is there to compare: ' || owner_saw::text);
  perform pg_temp.expect(owner_saw = other_saw and owner_saw = service_saw, format('every caller reads the same: %s / %s / %s', owner_saw, other_saw, service_saw));
end $$;

-- A search hit with no character is reachable: a post under an author's veil comes back with `character` null where no stand-in is seeded (shown_author gives stand_in(), which is then null). Its face is null
-- with its name, since both are read by the character the hit shows. Where the stand-in is seeded, 0305-veil-sweep.sql looks for the veiled author's face in both searches.
