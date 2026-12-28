-- Acceptance (the list faces plan, Task 1) [holds]: every key the reads returned before the faces came is still returned, with the same value.
-- It passes on the base and must go on passing. (The faces themselves are 0492-list-faces.acceptance.sql.)

select tests.unbecome();
do $$
declare
  viewer uuid := tests.account('lh-viewer'); adm uuid := tests.account('lh-admin'); o1 uuid := tests.account('lh-o1'); o2 uuid := tests.account('lh-o2');
  c1 uuid := tests.character(o1, 'Lh One', 'alpha', now() - interval '90 days'); c2 uuid := tests.character(o2, 'Lh Two', 'alpha', now() - interval '90 days');
  fin bigint; t uuid; r jsonb; e jsonb; n record; doc jsonb;
begin
  insert into admins (account) values (adm);
  update standings set amount = 300 where character = c1 and season = (select id from current_season);
  update standings set amount = 200 where character = c2 and season = (select id from current_season);
  insert into seasons (number, starts_at, ends_at, results_at) values (91, '1991-01-01', '1991-02-01', '1991-02-01') returning id into fin;
  insert into season_results (season, character, name, place, standing) values (fin, c1, 'Lh Old Name', 1, 30), (fin, c2, 'Lh Two', 2, 20);
  perform tests.act(null, 'tally', tests.thread('Lh tally'), jsonb_build_object('season', 91, 'part', 1, 'of', 1,
    'debuts', jsonb_build_array(jsonb_build_object('character', c1, 'name', 'Lh One')),
    'turns', jsonb_build_array(jsonb_build_object('character', c2, 'name', 'Lh Two', 'loudness', 'revealed', 'was', 'alpha', 'since', now() - interval '1 day'))), null, now() - interval '2 hours');
  insert into trophy_kinds (key, name, belt) values ('lh-pet', 'Pet', false);
  insert into trophy_awards (trophy, character, by, at) values ('lh-pet', c2, 'admin', now() - interval '1 hour');
  t := tests.thread('Lh zebrafish'); perform tests.post(c1, t, 'The zebrafish speaks.');

  perform tests.become(viewer);
  select to_jsonb(s) into e from standings_page(0, 50) s where s."character" = c1;
  if e ->> 'name' is distinct from 'Lh One' or (e ->> 'standing')::integer is distinct from 300 or (e ->> 'place')::integer is distinct from 1 then raise exception 'standings_page keys: %', e; end if;
  select to_jsonb(s) into e from results_page(91, 1) s where s."character" = c2;
  if e ->> 'name' is distinct from 'Lh Two' or (e ->> 'place')::integer is distinct from 2 or (e ->> 'standing')::integer is distinct from 20 or e -> 'shown' is distinct from '[]'::jsonb then raise exception 'results_page keys: %', e; end if;
  doc := season_page('results', 91, null, 1);
  if (doc ->> 'page')::integer is distinct from 1 or doc #>> '{results,0,name}' is distinct from 'Lh Old Name' or doc #>> '{results,1,place}' is distinct from '2' or not (doc ? 'finished' and doc ? 'season') then raise exception 'season_page results keys: %', doc; end if;
  doc := season_page('standings', null, null, 1);
  if not (doc ? 'size' and doc ? 'reveals' and doc ? 'turns') or doc #>> '{standings,0,name}' is distinct from 'Lh One' then raise exception 'season_page standings keys: %', doc; end if;
  select * into n from season_news(null, 20) x where x.kind = 'results' and x.season = 91;
  if n.detail #>> '{top,0,name}' is distinct from 'Lh Old Name' or n.detail #>> '{top,0,place}' is distinct from '1' or n.detail #>> '{top,0,standing}' is distinct from '30' or not (n.detail #> '{top,0}' ? 'shown') then raise exception 'season_news results keys: %', to_jsonb(n); end if;
  select * into n from season_news(null, 20) x where x.kind = 'tally';
  if n.detail #>> '{debuts,0,name}' is distinct from 'Lh One' or n.detail #>> '{turns,0,was}' is distinct from 'alpha' or n.detail #>> '{turns,0,loudness}' is distinct from 'revealed' then raise exception 'season_news tally keys: %', to_jsonb(n); end if;
  r := search_threads('zebrafish', null, null, null, null, false, null, null, 20);
  select x into e from jsonb_array_elements(r -> 'results') x where x ->> 'character' = c1::text;
  if e ->> 'name' is distinct from 'Lh One' or e ->> 'title' is distinct from 'Lh zebrafish' or not (e ? 'thread' and e ? 'act' and e ? 'seq' and e ? 'page' and e ? 'snippet' and e ? 'board_slug') then raise exception 'search_threads keys: %', e; end if;
  r := search_posts('zebrafish', null, null, null, null, false, null, null, 20);
  select x into e from jsonb_array_elements(r -> 'results') x where x ->> 'character' = c1::text;
  if e ->> 'name' is distinct from 'Lh One' or not (e ? 'thread' and e ? 'act' and e ? 'seq' and e ? 'snippet') then raise exception 'search_posts keys: %', e; end if;
  perform tests.unbecome();

  perform tests.become(adm);
  r := admin_awards(null, 20, null);
  select x into e from jsonb_array_elements(r -> 'awards') x where x ->> 'character' = c2::text;
  if e ->> 'to' is distinct from 'Lh Two' or e ->> 'trophy' is distinct from 'lh-pet' or e ->> 'name' is distinct from 'Pet' or e ->> 'reversed' is distinct from 'false' or not (e ? 'award' and e ? 'at' and e ? 'by' and e ? 'line' and e ? 'belt') then raise exception 'admin_awards keys: %', e; end if;
  if not (r ? 'kinds' and r ? 'more') then raise exception 'admin_awards: kinds and more are still returned'; end if;
  perform tests.unbecome();
end $$;
