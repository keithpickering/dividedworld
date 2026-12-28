-- The Pound opens (0575; docs/plans/2026-12-21-the-pound-plan.md, Task 16), beside the laid 0523-pound-opens and 0523-pound-closed: every read and call here is made as the API's role, on a world where a
-- character was given up, written for, placed and taken back, so a grant missing anywhere under a screen is a refusal here.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
-- What a signed-in player is answered, as the role itself; a refusal fails the file with what was asked. `who` null is a visitor.
create function pg_temp.read(who uuid, stmt text) returns jsonb language plpgsql as $$
declare res jsonb;
begin
  if who is null then perform tests.become_anon(); else perform tests.become(who); end if;
  execute stmt into res;
  perform tests.unbecome();
  return res;
end $$;
-- The SQLSTATE a statement ends with as that caller; 'ran' where it is taken.
create function pg_temp.code(who uuid, stmt text) returns text language plpgsql as $$
declare got text := 'ran';
begin
  begin
    if who is null then perform tests.become_anon(); else perform tests.become(who); end if;
    execute stmt;
  exception when others then
    got := sqlstate;
  end;
  perform tests.unbecome();
  return got;
end $$;

do $$
declare
  g uuid := tests.account('op-giver'); w uuid := tests.account('op-writer'); n uuid := tests.account('op-nobody');
  m uuid; held uuid; rival uuid; th uuid; play uuid; f uuid; j jsonb; s text; home uuid;
  one constant text := '[{"character": "%s"}]';
begin
  insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('charactersPerPlayer', '30') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Op Agency', 'op-agency', 'persona', now());
  insert into wallets (account, balance) values (g, 600), (w, 600), (n, 600);
  m := tests.character(g, 'Op Moved', 'alpha', now() - interval '30 days');
  held := tests.character(g, 'Op Held', 'alpha', now() - interval '30 days');
  rival := tests.character(n, 'Op Rival', 'alpha', now() - interval '30 days');

  -- A play's ban on the character that will move, so that punishments_now has something to say.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('op-duel', 'Op Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
  th := tests.thread('Op duel');
  play := tests.act(rival, 'card', th, jsonb_build_object('card', 'op-duel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', m, 'targetName', 'Op Moved', 'ends', now() + interval '1 day'), tests.post(m, th));
  perform play_ban(m, play, 1, 250, 100);

  -- Given up and written for by the players, as the API's role; ruled by the service.
  perform pg_temp.read(g, format('select give_up(%L)', m));
  perform pg_temp.read(w, format('select write_letter(%L, ''beta'', ''Mine.'')', m));
  j := pg_temp.read(w, 'select pound_page()');
  perform pg_temp.expect(j -> 'masks' @> format(replace(one, 'character', 'id'), m)::jsonb, 'pound_page as a player: ' || j::text);
  f := open_file_of(m);
  alter table adoption_files disable trigger user;
  update adoption_files set closes_at = now() - interval '1 minute' where id = f;
  alter table adoption_files enable trigger user;
  perform close_file(f, 'placed', (select l.id from adoption_letters l where l.file = f and l.account = w), 'Welcome.', 'op-agency');
  perform pg_temp.expect((select owner from characters where id = m) = w, 'the character did not move');

  -- A second one given up and taken back by its player.
  perform pg_temp.read(g, format('select give_up(%L)', held));
  j := pg_temp.read(g, format('select reclaim(%L)', held));
  perform pg_temp.expect(j -> 'act' ->> 'kind' = 'reclaim', 'reclaim as a player: ' || j::text);
  insert into standings (character, season, amount, name) values (m, standings_season(), 40, 'Op Moved') on conflict (character, season) do nothing;
  select thread into home from acts where kind = 'give_up' and character = m;

  -- punishments_now: the holder's own, and empty lists for the one who held it before and for a stranger.
  j := pg_temp.read(w, format('select punishments_now(%L)', m));
  perform pg_temp.expect(jsonb_array_length(j -> 'bans') = 1, 'punishments_now for the holder: ' || j::text);
  foreach s in array array[g::text, n::text] loop
    j := pg_temp.read(s::uuid, format('select punishments_now(%L)', m));
    perform pg_temp.expect(j = '{"bans": [], "bars": []}'::jsonb, 'punishments_now for another player: ' || j::text);
  end loop;

  -- The log's two sources.
  j := pg_temp.read(w, 'select log_page(null)') -> 'sources';
  perform pg_temp.expect(j -> 'letters' @> format(one, m)::jsonb, 'log_page letters: ' || (j -> 'letters')::text);
  j := pg_temp.read(g, 'select log_page(null)') -> 'sources';
  perform pg_temp.expect(j -> 'pound' @> format(one, m)::jsonb and j -> 'pound' @> format(one, held)::jsonb, 'log_page pound: ' || (j -> 'pound')::text);

  -- The placements beside the Turns, on every page that hands them.
  j := pg_temp.read(n, format('select thread_page(%L, 1, null, 25, array[]::text[])', home)) -> 'people';
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(j) p where p -> 'placements' @> format(one, m)::jsonb), 'thread_page holds no placement: ' || j::text);
  foreach s in array array[
    format('select profile_page(%L)', m), format('select record_page(%L, ''all'', 1)', m), 'select season_page(''rankings'', null, null, 1)'] loop
    j := pg_temp.read(n, s);
    perform pg_temp.expect(j -> 'placements' @> format(one, m)::jsonb, s || ' holds no placement: ' || coalesce((j -> 'placements')::text, j::text));
  end loop;
  j := pg_temp.read(w, 'select my_characters_page()') -> 'characters';
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(j) c where c -> 'placements' @> format(one, m)::jsonb), 'my_characters_page holds no placement: ' || j::text);

  -- What else a player's screens ask with a character waiting: none is refused. A refusal raises out of pg_temp.read.
  perform pg_temp.read(g, format('select give_up(%L)', held));
  j := pg_temp.read(g, 'select my_characters_page()') -> 'characters';
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(j) c where c ->> 'id' = held::text and c ->> 'in_pound_since' is not null), 'my_characters_page, a waiting character: ' || j::text);
  perform pg_temp.read(n, 'select boot()');
  perform pg_temp.read(n, 'select index_page()');
  perform pg_temp.read(n, 'select to_jsonb(array(select s from search_suggest(''Op'', array[''characters''], null, false, 8) s))');
  perform pg_temp.read(n, 'select to_jsonb(array(select c from current_standings c))');
  perform pg_temp.read(n, format('select to_jsonb(array(select p from placements_public p where p.character = %L))', m));

  -- A visitor: none of the five functions, none of the three views.
  foreach s in array array[format('select give_up(%L)', held), format('select reclaim(%L)', held), format('select write_letter(%L, ''beta'', ''x'')', held), 'select pound_page()',
                           format('select punishments_now(%L)', m), 'select * from placements_public', 'select * from my_letters', 'select * from my_pound'] loop
    perform pg_temp.expect(pg_temp.code(null, s) = '42501', 'anon, ' || s || ': ' || pg_temp.code(null, s));
  end loop;
end $$;
