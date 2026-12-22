-- Loser leaves town, Task 2: the catalog (supabase/migrations/0506_duel_catalog.sql).
-- card_kinds.duel is null or an object of exactly banDays and restDays, whole numbers from 1 to 365, on a cast kind that reaches a character alone (the check card_kinds_duel);
-- seed_instance writes it, clears it when a reseed drops it, and refuses a malformed one in the engine's words before anything is written.
--
-- Not decided by the Spec, so not asserted: a JSON null written straight into the column; the exact words and SQLSTATE of seed_instance's refusals beyond naming the card's key in quotes and `duel`.

-- What a direct insert of a card row answers: null when it is accepted, else the SQLSTATE and the constraint's name. Nothing it writes is kept.
create function pg_temp.row_of(play text, reaches text[], duel text) returns text language plpgsql as $$
declare c text; s text;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick, duel)
  values ('dc-row', 'Dc Row', 'salty', 'legendary', play, reaches, interval '2 days', case when play = 'use' then '{"kind": "ward", "upTo": "common"}'::jsonb end, duel::jsonb);
  raise exception 'dc undo';
exception when others then
  if sqlerrm = 'dc undo' then return null; end if;
  get stacked diagnostics c = constraint_name, s = returned_sqlstate;
  return s || ' ' || coalesce(c, '') || case when coalesce(c, '') = '' then sqlerrm else '' end;
end $$;

create function pg_temp.card(k text, extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object('key', k, 'name', initcap(k), 'alignment', 'salty', 'rarity', 'legendary', 'play', 'cast', 'reaches', jsonb_build_array('character'),
    'lasts', jsonb_build_object('unit', 'day', 'count', 2)) || extra $$;
create function pg_temp.seed(cards jsonb, more jsonb default '{}') returns text language plpgsql as $$
begin
  perform seed_instance(jsonb_build_object('settings', '{}'::jsonb, 'classes', coalesce(more -> 'classes', '[]'::jsonb), 'boards', coalesce(more -> 'boards', '[]'::jsonb), 'cards', cards));
  return null;
exception when others then
  return sqlerrm;
end $$;
create function pg_temp.duel_of_key(k text) returns jsonb language sql as $$ select duel from card_kinds where key = k $$;

-- ---- The column's constraint ----
do $$
declare
  good text := '{"banDays": 3, "restDays": 7}';
  got text; bad record;
begin
  -- The refused rows first: they are what the column lacks without the constraint.
  got := pg_temp.row_of('cast', '{character}', '{"banDays": 0, "restDays": 7}');
  if got is null then raise exception 'card_kinds accepted a duel with a banDays of 0'; end if;
  if got is distinct from '23514 card_kinds_duel' then raise exception 'a duel with a banDays of 0 was refused by % and not by the check card_kinds_duel', got; end if;

  for bad in select * from (values
      ('banDays 366', 'cast', '{character}', '{"banDays": 366, "restDays": 7}'),
      ('banDays 1.5', 'cast', '{character}', '{"banDays": 1.5, "restDays": 7}'),
      ('banDays a string', 'cast', '{character}', '{"banDays": "3", "restDays": 7}'),
      ('banDays missing', 'cast', '{character}', '{"restDays": 7}'),
      ('banDays null', 'cast', '{character}', '{"banDays": null, "restDays": 7}'),
      ('restDays 0', 'cast', '{character}', '{"banDays": 3, "restDays": 0}'),
      ('restDays 366', 'cast', '{character}', '{"banDays": 3, "restDays": 366}'),
      ('restDays 1.5', 'cast', '{character}', '{"banDays": 3, "restDays": 1.5}'),
      ('restDays a string', 'cast', '{character}', '{"banDays": 3, "restDays": "7"}'),
      ('restDays missing', 'cast', '{character}', '{"banDays": 3}'),
      ('an empty object', 'cast', '{character}', '{}'),
      ('a third key', 'cast', '{character}', '{"banDays": 3, "restDays": 7, "stack": 1}'),
      ('true', 'cast', '{character}', 'true'),
      ('a list', 'cast', '{character}', '[3, 7]'),
      ('a number', 'cast', '{character}', '3'),
      ('a use card', 'use', '{character}', '{"banDays": 3, "restDays": 7}'),
      ('a card on a post', 'cast', '{post}', '{"banDays": 3, "restDays": 7}'),
      ('a card on a thread', 'cast', '{thread}', '{"banDays": 3, "restDays": 7}'),
      ('a card on a post or a character', 'cast', '{post,character}', '{"banDays": 3, "restDays": 7}'),
      ('a card on a character or a thread', 'cast', '{character,thread}', '{"banDays": 3, "restDays": 7}')
    ) v(what, play, reaches, duel)
  loop
    -- The row without its duel is one the catalog takes, so a refusal is the duel's.
    if pg_temp.row_of(bad.play, bad.reaches::text[], null) is not null then raise exception 'setup: a % row with no duel was refused: %', bad.what, pg_temp.row_of(bad.play, bad.reaches::text[], null); end if;
    got := pg_temp.row_of(bad.play, bad.reaches::text[], bad.duel);
    if got is distinct from '23514 card_kinds_duel' then raise exception 'a duel on %: expected 23514 from card_kinds_duel, got %', bad.what, coalesce(got, 'the row accepted'); end if;
  end loop;

  if pg_temp.row_of('cast', '{character}', good) is not null then raise exception 'a well formed duel was refused: %', pg_temp.row_of('cast', '{character}', good); end if;
  if pg_temp.row_of('cast', '{character}', '{"banDays": 1, "restDays": 1}') is not null then raise exception 'a duel of 1 and 1 was refused'; end if;
  if pg_temp.row_of('cast', '{character}', '{"banDays": 365, "restDays": 365}') is not null then raise exception 'a duel of 365 and 365 was refused'; end if;
  if pg_temp.row_of('cast', '{character}', null) is not null then raise exception 'a row with no duel was refused'; end if;
end $$;

-- ---- seed_instance writes it ----
do $$
declare got text;
begin
  got := pg_temp.seed(jsonb_build_array(pg_temp.card('dcx-one', '{"duel": {"banDays": 3, "restDays": 7}}'), pg_temp.card('dcx-none', '{}'), pg_temp.card('dcx-null', '{"duel": null}')));
  if got is not null then raise exception 'a seed with a well formed duel was refused: %', got; end if;
  if pg_temp.duel_of_key('dcx-one') is distinct from '{"banDays": 3, "restDays": 7}'::jsonb then raise exception 'seed_instance did not write the duel: %', pg_temp.duel_of_key('dcx-one'); end if;
  if pg_temp.duel_of_key('dcx-none') is not null then raise exception 'a card with no duel key has duel %', pg_temp.duel_of_key('dcx-none'); end if;
  if pg_temp.duel_of_key('dcx-null') is not null then raise exception 'a card with a null duel has duel %, not a null column', pg_temp.duel_of_key('dcx-null'); end if;

  got := pg_temp.seed(jsonb_build_array(pg_temp.card('dcx-one', '{"duel": {"banDays": 5, "restDays": 2}}')));
  if got is not null then raise exception 'a reseed changing the duel was refused: %', got; end if;
  if pg_temp.duel_of_key('dcx-one') is distinct from '{"banDays": 5, "restDays": 2}'::jsonb then raise exception 'a reseed did not change the duel: %', pg_temp.duel_of_key('dcx-one'); end if;

  got := pg_temp.seed(jsonb_build_array(pg_temp.card('dcx-one', '{}')));
  if got is not null then raise exception 'a reseed dropping the duel was refused: %', got; end if;
  if pg_temp.duel_of_key('dcx-one') is not null then raise exception 'a reseed that drops the duel key left %', pg_temp.duel_of_key('dcx-one'); end if;
end $$;

-- ---- A malformed duel is refused before anything is written, naming the card and `duel` ----
do $$
declare
  bad record; got text;
  more jsonb := jsonb_build_object('classes', jsonb_build_array(jsonb_build_object('key', 'dcclass', 'name', 'Dc Class')),
                                   'boards', jsonb_build_array(jsonb_build_object('slug', 'dc-board', 'name', 'Dc Board')));
begin
  for bad in select * from (values
      ('a use card', '{"play": "use", "gimmick": {"kind": "ward", "upTo": "common"}, "duel": {"banDays": 3, "restDays": 7}}'),
      ('a post card', '{"reaches": ["post"], "duel": {"banDays": 3, "restDays": 7}}'),
      ('a post or character card', '{"reaches": ["post", "character"], "duel": {"banDays": 3, "restDays": 7}}'),
      ('banDays 0', '{"duel": {"banDays": 0, "restDays": 7}}'),
      ('banDays 366', '{"duel": {"banDays": 366, "restDays": 7}}'),
      ('banDays 1.5', '{"duel": {"banDays": 1.5, "restDays": 7}}'),
      ('banDays a string', '{"duel": {"banDays": "3", "restDays": 7}}'),
      ('banDays missing', '{"duel": {"restDays": 7}}'),
      ('restDays 0', '{"duel": {"banDays": 3, "restDays": 0}}'),
      ('restDays 366', '{"duel": {"banDays": 3, "restDays": 366}}'),
      ('restDays missing', '{"duel": {"banDays": 3}}'),
      ('a stack of 2', '{"stack": 2, "duel": {"banDays": 3, "restDays": 7}}'),
      ('scoresAs', '{"scoresAs": true, "duel": {"banDays": 3, "restDays": 7}}')
    ) v(what, extra)
  loop
    got := pg_temp.seed(jsonb_build_array(pg_temp.card('dcx-fine', '{}'), pg_temp.card('dcx-bad', bad.extra::jsonb)), more);
    if got is null then raise exception 'seed_instance accepted a duel on %', bad.what; end if;
    if strpos(got, '"dcx-bad"') = 0 or strpos(got, 'duel') = 0 then raise exception 'the refusal of a duel on % does not name the card and `duel`: %', bad.what, got; end if;
    if exists (select 1 from card_kinds where key in ('dcx-fine', 'dcx-bad')) or exists (select 1 from class_kinds where key = 'dcclass') or exists (select 1 from boards where slug = 'dc-board') then
      raise exception 'a refused seed (a duel on %) wrote something', bad.what;
    end if;
  end loop;
end $$;
