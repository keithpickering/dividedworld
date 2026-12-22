-- Acceptance (the list faces plan, Task 1): the reads that draw a character's name in a list carry its current square avatar, `avatar_square`
-- (character_profiles.avatar_square: the URL, or null for a character with none), on each row. standings_page and results_page (a table's
-- columns), season_page's standings and results rows, season_news's `detail.top` (a results item) and `detail.debuts` and `detail.turns` (a tally
-- item), admin_awards's `awards` and search_threads' and search_posts' `results`. A finished season's results show the face a character has now,
-- while the row's name stays the frozen one. Every key a read returned before is still returned, with the same value.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

create table pg_temp.lf (k text primary key, v uuid, s bigint);
grant all on pg_temp.lf to public;

-- Every element of `arr` names its character in `key` and carries `avatar_square`: the character's own current one (null for one with none).
-- Returns how many of the three fixture characters it saw, so a read that left one out is caught by the caller.
create function pg_temp.faces(arr jsonb, what text, key text default 'character') returns integer language plpgsql as $$
declare
  e jsonb; want text; seen integer := 0;
begin
  if arr is null or jsonb_typeof(arr) is distinct from 'array' then raise exception '%: not a list: %', what, arr; end if;
  for e in select x from jsonb_array_elements(arr) x loop
    if not (e ? 'avatar_square') then raise exception '%: a row has no avatar_square key: %', what, e; end if;
    select p.avatar_square into want from character_profiles p where p.character = (e ->> key)::uuid;
    if e -> 'avatar_square' is distinct from coalesce(to_jsonb(want), 'null'::jsonb) then
      raise exception '%: avatar_square is % but the character''s is % (row %)', what, e -> 'avatar_square', to_jsonb(want), e;
    end if;
    if (e ->> key)::uuid in (select v from pg_temp.lf where k in ('with', 'none', 'bare')) then seen := seen + 1; end if;
  end loop;
  return seen;
end $$;

select tests.unbecome();
do $$
declare
  viewer uuid := tests.account('lf-viewer'); adm uuid := tests.account('lf-admin');
  o1 uuid := tests.account('lf-o1'); o2 uuid := tests.account('lf-o2'); o3 uuid := tests.account('lf-o3');
  c_with uuid; c_none uuid; c_bare uuid;
  fin bigint; t uuid; t1 uuid; t2 uuid; t3 uuid;
begin
  insert into admins (account) values (adm);
  c_with := tests.character(o1, 'Lf With', 'alpha', now() - interval '90 days');
  c_none := tests.character(o2, 'Lf None', 'alpha', now() - interval '90 days');
  c_bare := tests.character(o3, 'Lf Bare', 'alpha', now() - interval '90 days');
  -- one with a square, one with a profile and no square, one with no profile row at all
  insert into character_profiles (character, avatar_square, square_frame) values (c_with, 'sq-lf.webp', '{"x": 0, "y": 0, "w": 1, "h": 1}');
  insert into character_profiles (character) values (c_none);
  insert into pg_temp.lf values ('with', c_with, null), ('none', c_none, null), ('bare', c_bare, null), ('viewer', viewer, null), ('admin', adm, null);

  -- the current season's standings
  update standings set amount = 300 where character = c_with and season = (select id from current_season);
  update standings set amount = 200 where character = c_none and season = (select id from current_season);
  update standings set amount = 100 where character = c_bare and season = (select id from current_season);

  -- a finished season, whose table froze a name that is no longer the character's
  insert into seasons (number, starts_at, ends_at, results_at) values (90, '1990-01-01', '1990-02-01', '1990-02-01') returning id into fin;
  insert into season_results (season, character, name, place, standing) values (fin, c_with, 'Lf Old Name', 1, 30), (fin, c_none, 'Lf None', 2, 20), (fin, c_bare, 'Lf Bare', 3, 10);

  -- an old tally naming debuts and Turns
  t := tests.thread('Lf tally');
  perform tests.act(null, 'tally', t, jsonb_build_object('season', 90, 'part', 1, 'of', 1,
    'debuts', jsonb_build_array(jsonb_build_object('character', c_with, 'name', 'Lf With'), jsonb_build_object('character', c_none, 'name', 'Lf None')),
    'turns', jsonb_build_array(jsonb_build_object('character', c_bare, 'name', 'Lf Bare', 'loudness', 'revealed', 'was', 'alpha', 'since', now() - interval '1 day'),
                               jsonb_build_object('character', c_with, 'name', 'Lf With', 'loudness', 'revealed', 'was', 'alpha', 'since', now() - interval '1 day'))), null, now() - interval '2 hours');

  -- an award each, one taken back
  insert into trophy_kinds (key, name, belt) values ('lf-pet', 'Pet', false);
  insert into trophy_awards (trophy, character, by, at) values ('lf-pet', c_with, 'admin', now() - interval '3 hours'), ('lf-pet', c_none, 'admin', now() - interval '2 hours'), ('lf-pet', c_bare, 'admin', now() - interval '1 hour');
  insert into trophy_reversals (award, by) select a.id, adm from trophy_awards a where a.character = c_bare and a.trophy = 'lf-pet';

  -- a thread each opened by the three, each matching the query
  t1 := tests.thread('Lf zebrafish with'); perform tests.post(c_with, t1, 'The zebrafish speaks.');
  t2 := tests.thread('Lf zebrafish none'); perform tests.post(c_none, t2, 'The zebrafish speaks.');
  t3 := tests.thread('Lf zebrafish bare'); perform tests.post(c_bare, t3, 'The zebrafish speaks.');
  insert into pg_temp.lf values ('finished', null, fin);
end $$;

-- ---- standings_page and results_page: the column, the URL or null ----
do $$
declare
  c_with uuid := (select v from pg_temp.lf where k = 'with'); c_none uuid := (select v from pg_temp.lf where k = 'none'); c_bare uuid := (select v from pg_temp.lf where k = 'bare');
  r record; arr jsonb;
begin
  perform tests.become((select v from pg_temp.lf where k = 'viewer'));
  select * into r from standings_page(0, 50) s where s."character" = c_with;
  if to_jsonb(r) -> 'avatar_square' is distinct from '"sq-lf.webp"'::jsonb then raise exception 'standings_page: the avatar one: %', to_jsonb(r); end if;
  select * into r from standings_page(0, 50) s where s."character" = c_none;
  if not (to_jsonb(r) ? 'avatar_square') or to_jsonb(r) -> 'avatar_square' is distinct from 'null'::jsonb then raise exception 'standings_page: the one with none: %', to_jsonb(r); end if;
  select * into r from standings_page(0, 50) s where s."character" = c_bare;
  if not (to_jsonb(r) ? 'avatar_square') or to_jsonb(r) -> 'avatar_square' is distinct from 'null'::jsonb then raise exception 'standings_page: the one with no profile: %', to_jsonb(r); end if;
  if pg_temp.faces((select jsonb_agg(to_jsonb(s)) from standings_page(0, 50) s), 'standings_page') is distinct from 3 then raise exception 'standings_page leaves a character out'; end if;

  select * into r from results_page(90, 1) s where s."character" = c_with;
  if to_jsonb(r) -> 'avatar_square' is distinct from '"sq-lf.webp"'::jsonb then raise exception 'results_page: the avatar one: %', to_jsonb(r); end if;
  select * into r from results_page(90, 1) s where s."character" = c_none;
  if not (to_jsonb(r) ? 'avatar_square') or to_jsonb(r) -> 'avatar_square' is distinct from 'null'::jsonb then raise exception 'results_page: the one with none: %', to_jsonb(r); end if;
  if pg_temp.faces((select jsonb_agg(to_jsonb(s)) from results_page(90, 1) s), 'results_page') is distinct from 3 then raise exception 'results_page leaves a character out'; end if;
  perform tests.unbecome();
end $$;

-- ---- season_page ----
do $$
declare
  doc jsonb;
begin
  perform tests.become((select v from pg_temp.lf where k = 'viewer'));
  doc := season_page('standings', null, null, 1);
  if pg_temp.faces(doc -> 'standings', 'season_page standings') is distinct from 3 then raise exception 'season_page standings leaves a character out: %', doc -> 'standings'; end if;
  doc := season_page('results', 90, null, 1);
  if pg_temp.faces(doc -> 'results', 'season_page results') is distinct from 3 then raise exception 'season_page results leaves a character out: %', doc -> 'results'; end if;
  perform tests.unbecome();
end $$;

-- ---- season_news ----
do $$
declare
  n record; seen_top integer := 0; seen_debuts integer := 0; seen_turns integer := 0;
begin
  perform tests.become((select v from pg_temp.lf where k = 'viewer'));
  for n in select * from season_news(null, 20) loop
    if n.kind = 'results' and n.season = 90 then seen_top := seen_top + pg_temp.faces(n.detail -> 'top', 'season_news top'); end if;
    if n.kind = 'tally' then
      seen_debuts := seen_debuts + pg_temp.faces(n.detail -> 'debuts', 'season_news debuts');
      seen_turns := seen_turns + pg_temp.faces(n.detail -> 'turns', 'season_news turns');
    end if;
  end loop;
  if seen_top is distinct from 3 then raise exception 'the results item''s top three: saw % of the three', seen_top; end if;
  if seen_debuts is distinct from 2 then raise exception 'the tally''s debuts: saw %, want 2', seen_debuts; end if;
  if seen_turns is distinct from 2 then raise exception 'the tally''s turns: saw %, want 2', seen_turns; end if;
  perform tests.unbecome();
end $$;

-- ---- admin_awards ----
do $$
declare
  r jsonb;
begin
  perform tests.become((select v from pg_temp.lf where k = 'admin'));
  r := admin_awards(null, 20, null);
  if pg_temp.faces(r -> 'awards', 'admin_awards') is distinct from 3 then raise exception 'admin_awards leaves an award out: %', r -> 'awards'; end if;
  if not exists (select 1 from jsonb_array_elements(r -> 'awards') e where (e ->> 'reversed')::boolean and e ? 'avatar_square') then raise exception 'a reversed award carries the face too: %', r -> 'awards'; end if;
  perform tests.unbecome();
end $$;

-- ---- search_threads and search_posts ----
do $$
declare
  r jsonb;
begin
  perform tests.become((select v from pg_temp.lf where k = 'viewer'));
  r := search_threads('zebrafish', null, null, null, null, false, null, null, 20);
  if jsonb_array_length(r -> 'results') is distinct from 3 then raise exception 'search_threads: three threads match: %', r; end if;
  if pg_temp.faces(r -> 'results', 'search_threads') is distinct from 3 then raise exception 'search_threads: %', r -> 'results'; end if;
  r := search_posts('zebrafish', null, null, null, null, false, null, null, 20);
  if jsonb_array_length(r -> 'results') is distinct from 3 then raise exception 'search_posts: three posts match: %', r; end if;
  if pg_temp.faces(r -> 'results', 'search_posts') is distinct from 3 then raise exception 'search_posts: %', r -> 'results'; end if;
  perform tests.unbecome();
end $$;

-- ---- A character whose avatar changes after its season ended: the new URL, and the frozen name ----
do $$
declare
  c_with uuid := (select v from pg_temp.lf where k = 'with');
  r record;
begin
  update character_profiles set avatar_square = 'new-sq.webp' where character = c_with;
  perform tests.become((select v from pg_temp.lf where k = 'viewer'));
  select * into r from results_page(90, 1) s where s."character" = c_with;
  if to_jsonb(r) -> 'avatar_square' is distinct from '"new-sq.webp"'::jsonb then raise exception 'a finished season shows the face the character has now: %', to_jsonb(r); end if;
  if r.name is distinct from 'Lf Old Name' then raise exception 'the row''s name is still the frozen one: %', to_jsonb(r); end if;
  perform tests.unbecome();
end $$;

-- ---- Every key each read returned before is still returned, with the same value ----
do $$
declare
  c_with uuid := (select v from pg_temp.lf where k = 'with'); c_none uuid := (select v from pg_temp.lf where k = 'none');
  r jsonb; e jsonb; n record; doc jsonb;
begin
  perform tests.become((select v from pg_temp.lf where k = 'viewer'));
  select to_jsonb(s) into e from standings_page(0, 50) s where s."character" = c_with;
  if e ->> 'name' is distinct from 'Lf With' or (e ->> 'standing')::integer is distinct from 300 or (e ->> 'place')::integer is distinct from 1 then raise exception 'standings_page keys: %', e; end if;
  select to_jsonb(s) into e from results_page(90, 1) s where s."character" = c_none;
  if e ->> 'name' is distinct from 'Lf None' or (e ->> 'place')::integer is distinct from 2 or (e ->> 'standing')::integer is distinct from 20 or e -> 'shown' is distinct from '[]'::jsonb then raise exception 'results_page keys: %', e; end if;
  doc := season_page('results', 90, null, 1);
  if (doc ->> 'page')::integer is distinct from 1 or doc #>> '{results,0,name}' is distinct from 'Lf Old Name' or doc #>> '{results,1,place}' is distinct from '2' then raise exception 'season_page results keys: %', doc; end if;
  select * into n from season_news(null, 20) x where x.kind = 'results' and x.season = 90;
  if n.detail #>> '{top,0,name}' is distinct from 'Lf Old Name' or n.detail #>> '{top,0,place}' is distinct from '1' or n.detail #>> '{top,0,standing}' is distinct from '30' or not (n.detail #> '{top,0}' ? 'shown') or n.season is distinct from 90 then
    raise exception 'season_news results keys: %', to_jsonb(n);
  end if;
  select * into n from season_news(null, 20) x where x.kind = 'tally';
  if n.detail #>> '{debuts,0,name}' is distinct from 'Lf With' or n.detail #>> '{turns,0,was}' is distinct from 'alpha' or n.detail #>> '{turns,0,loudness}' is distinct from 'revealed' then raise exception 'season_news tally keys: %', to_jsonb(n); end if;
  r := search_threads('zebrafish', null, null, null, null, false, null, null, 20);
  select x into e from jsonb_array_elements(r -> 'results') x where x ->> 'character' = c_with::text;
  if e ->> 'name' is distinct from 'Lf With' or e ->> 'title' is distinct from 'Lf zebrafish with' or not (e ? 'thread' and e ? 'act' and e ? 'seq' and e ? 'page' and e ? 'snippet' and e ? 'board_slug') then raise exception 'search_threads keys: %', e; end if;
  perform tests.unbecome();

  perform tests.become((select v from pg_temp.lf where k = 'admin'));
  r := admin_awards(null, 20, null);
  select x into e from jsonb_array_elements(r -> 'awards') x where x ->> 'character' = c_none::text;
  if e ->> 'to' is distinct from 'Lf None' or e ->> 'trophy' is distinct from 'lf-pet' or e ->> 'name' is distinct from 'Pet' or e ->> 'reversed' is distinct from 'false' or not (e ? 'award' and e ? 'at' and e ? 'by' and e ? 'line' and e ? 'belt') then raise exception 'admin_awards keys: %', e; end if;
  if not (r ? 'kinds' and r ? 'more') then raise exception 'admin_awards: kinds and more are still returned'; end if;
  perform tests.unbecome();
end $$;
