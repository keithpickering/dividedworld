-- Loser leaves town, Task 8: the settlement decides the duel (supabase/migrations/0510_duel_settled.sql).
-- The settlement after the one a duel was played in bans the side with the lower sum of the settlement's ledger rows (both on a tie) through play_ban, writes one duel_results row, decides
-- once, leaves a failing duel's neighbors standing, and my_duels and log_page show the caller's own.
--
-- Not decided by the Spec, so not asserted: that a failing duel raises a warning (a SQL file cannot read one); the order duels are decided in; whether my_duels.card is the card's key or
-- its name (either is taken); where in log_page's answer `duels` sits (under `sources` or beside it, either is taken).

-- A card of kind duel, written straight into the catalog (the seed is Task 2's).
create function pg_temp.duel_card(k text, nm text, ban integer default 3, rest integer default 7, lasts interval default '2 days') returns void language sql as $$
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values (k, nm, 'salty', 'legendary', 'cast', '{character}', lasts, jsonb_build_object('banDays', ban, 'restDays', rest)) on conflict (key) do nothing $$;

-- A duel play written as the cast writes it (Task 6): the card Act on b's post, its play_reach row on b that ends at closes, and both duel_sides rows.
create function pg_temp.duel(card text, a uuid, b uuid, opens timestamptz, closes timestamptz, at timestamptz default now(), thread uuid default null) returns uuid language plpgsql as $$
declare t uuid := coalesce(thread, tests.thread('Duel ' || card)); post uuid; act uuid;
begin
  post := tests.post(b, t, 'Played from here.', at - interval '1 minute');
  act := tests.act(a, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b,
    'targetName', (select c.name from characters c where c.id = b), 'starts', opens, 'ends', closes), post, at);
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  if to_regclass('public.duel_sides') is not null then
    execute 'insert into duel_sides (play, "character", opens, closes) values ($1, $2, $4, $5), ($1, $3, $4, $5) on conflict do nothing' using act, a, b, opens, closes;
  end if;
  return act;
end $$;

insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
do $$ begin
  perform pg_temp.duel_card('dsx', 'Ds Duel', 3, 7);
  perform pg_temp.duel_card('dsy', 'Ds Long', 5, 7);
end $$;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dsplain', 'Ds Plain', 'salty', 'legendary', 'cast', '{character}', interval '1 day');

-- The windows: the one before all, W1 (the duels are played in it), W2 (their window, whose settlement decides them) and W3 after it.
create temporary table ds_base on commit drop as select now() - interval '4 days' as b;
create function pg_temp.at(days numeric) returns timestamptz language sql as $$ select b + days * interval '24 hours' from ds_base $$;
insert into settlements (starts_at, ends_at, season) select pg_temp.at(-1), pg_temp.at(0), id from seasons where ends_at is null;

create temporary table ds (k text primary key, v uuid) on commit drop;
grant select on ds to authenticated;
create function pg_temp.id(nm text) returns uuid language sql as $$ select v from ds where k = nm $$;
create function pg_temp.fresh(nm text, account uuid default null) returns uuid language plpgsql as $$
declare c uuid := tests.character(coalesce(account, tests.account('ds-' || replace(lower(nm), ' ', '-'))), nm);
begin
  insert into ds values (nm, c);
  return c;
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
-- A duel between two new characters, played in W1, whose window is W2; kept under `k`, its sides under `k A` and `k B`.
create function pg_temp.match(k text, card text default 'dsx', minutes integer default 60) returns uuid language plpgsql as $$
declare a uuid := pg_temp.fresh(k || ' A'); b uuid := pg_temp.fresh(k || ' B'); play uuid;
begin
  play := pg_temp.duel(card, a, b, pg_temp.at(1), pg_temp.at(2), pg_temp.at(0) + minutes * interval '1 minute');
  insert into ds values (k, play);
  return play;
end $$;
create function pg_temp.entry(who text, amount integer, reason text default 'reaction.received', params jsonb default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('player', pg_temp.owner(pg_temp.id(who)), 'character', pg_temp.id(who), 'reason', reason, 'amount', amount, 'params', params)) $$;
create function pg_temp.bans(play uuid) returns text language sql as $$
  select coalesce(string_agg(c.name, ' and ' order by c.name), 'nobody') from acts a join characters c on c.id = (a.payload ->> 'character')::uuid
  where a.kind = 'ban' and a.payload ->> 'play_act' = play::text $$;
create function pg_temp.rows(play uuid) returns bigint language sql as $$ select count(*) from duel_results r where r.play = rows.play $$;
-- The duel's row and its bans: the two sums, and who was banned ('A', 'B' or 'both').
create function pg_temp.decided(k text, a_sum integer, b_sum integer, banned text, settled bigint, days integer default 3) returns void language plpgsql as $$
declare r duel_results%rowtype; pl uuid := pg_temp.id(k); a uuid := pg_temp.id(k || ' A'); b uuid := pg_temp.id(k || ' B'); x acts%rowtype; side uuid; own integer; other integer; ban uuid;
begin
  if pg_temp.rows(pl) is distinct from 1::bigint then raise exception '%: % duel_results rows', k, pg_temp.rows(pl); end if;
  select * into r from duel_results d where d.play = pl;
  if r.settlement is distinct from settled or r.caster is distinct from a or r.target is distinct from b or r.caster_amount is distinct from a_sum or r.target_amount is distinct from b_sum then
    raise exception '%: the row is % (sums wanted % and %)', k, to_jsonb(r), a_sum, b_sum;
  end if;
  if (r.caster_ban is not null) is distinct from (banned in ('A', 'both')) or (r.target_ban is not null) is distinct from (banned in ('B', 'both')) then
    raise exception '%: banned should be %, the row is %', k, banned, to_jsonb(r);
  end if;
  if (select count(*) from acts a2 where a2.kind = 'ban' and a2.payload ->> 'play_act' = pl::text) is distinct from (case banned when 'both' then 2 else 1 end)::bigint then
    raise exception '%: banned should be %, the bans are of %', k, banned, pg_temp.bans(pl);
  end if;
  foreach side in array array[a, b] loop
    ban := case when side = a then r.caster_ban else r.target_ban end;
    continue when ban is null;
    own := case when side = a then a_sum else b_sum end;
    other := case when side = a then b_sum else a_sum end;
    select * into x from acts where id = ban;
    if x.kind is distinct from 'ban' or x.payload ->> 'character' is distinct from side::text or x.payload ->> 'play_act' is distinct from pl::text or x.payload -> 'days' is distinct from to_jsonb(days) then
      raise exception '%: the ban is %', k, x.payload;
    end if;
    if x.payload -> 'duel' -> (case when side = a then 'caster_amount' else 'target_amount' end) is distinct from to_jsonb(own)
       or x.payload -> 'duel' -> (case when side = a then 'target_amount' else 'caster_amount' end) is distinct from to_jsonb(other) then
      raise exception '%: the ban''s amounts are %', k, x.payload -> 'duel';
    end if;
    if banned_until(side) is null or banned_until(side) < (x.payload ->> 'until')::timestamptz then raise exception '%: the banned side is not banned', k; end if;
  end loop;
end $$;

-- ---- The duels ----
do $$
declare owner uuid := tests.account('ds-both'); a uuid; b uuid; play uuid; at_thread uuid; post uuid;
begin
  -- The first of these, by the time it was played, is the one made to fail.
  perform pg_temp.match('Ds Fail', 'dsx', 10);
  perform pg_temp.match('Ds Low'); perform pg_temp.match('Ds High', 'dsy'); perform pg_temp.match('Ds None');
  perform pg_temp.match('Ds Neither'); perform pg_temp.match('Ds Tie'); perform pg_temp.match('Ds Neg'); perform pg_temp.match('Ds Payout');
  perform pg_temp.match('Ds Ended'); perform pg_temp.match('Ds Late'); perform pg_temp.match('Ds Bar'); perform pg_temp.match('Ds Retired');

  -- One player on both sides.
  a := pg_temp.fresh('Ds Own A', owner); b := pg_temp.fresh('Ds Own B', owner);
  insert into ds values ('Ds Own', pg_temp.duel('dsx', a, b, pg_temp.at(1), pg_temp.at(2), pg_temp.at(0) + interval '1 hour'));
  -- A card with no duel, on a character, in the same window.
  a := pg_temp.fresh('Ds Plain A'); b := pg_temp.fresh('Ds Plain B');
  at_thread := tests.thread('Ds plain');
  post := tests.post(b, at_thread, 'Plain.', pg_temp.at(0));
  insert into ds values ('Ds Plain', tests.act(a, 'card', at_thread, jsonb_build_object('card', 'dsplain', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b,
    'targetName', 'Ds Plain B', 'ends', pg_temp.at(2)), post, pg_temp.at(0) + interval '1 hour'));
  -- A duel played in W2, the window being settled: the next settlement's to decide.
  a := pg_temp.fresh('Ds Next A'); b := pg_temp.fresh('Ds Next B');
  insert into ds values ('Ds Next', pg_temp.duel('dsx', a, b, pg_temp.at(2), pg_temp.at(3), pg_temp.at(1) + interval '1 hour'));

  -- An admin's end before the window closed, and one after.
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
    select null, 'card_end', thread, id, '{"why": "reversed", "by": "admin"}', pg_temp.at(1.5) from acts where id = pg_temp.id('Ds Ended');
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
    select null, 'card_end', thread, id, '{"why": "reversed", "by": "admin"}', pg_temp.at(2.5) from acts where id = pg_temp.id('Ds Late');
  perform set_config('kayfabb.card_end_writer', '', true);
  -- A side banned from its warn bar during the window, and a side that retired.
  perform infract(pg_temp.id('Ds Bar A'), 'severe', tests.post(pg_temp.id('Ds Bar A'), tests.thread('Ds bar'), 'Too far.'), 'ds-mod');
  update characters set retired_at = now() where id = pg_temp.id('Ds Retired A');
end $$;

create function pg_temp.fail_one() returns trigger language plpgsql as $$
begin
  if new.play = pg_temp.id('Ds Fail') then raise exception 'ds: this duel fails'; end if;
  return new;
end $$;
create trigger ds_fail_one before insert on duel_results for each row execute function pg_temp.fail_one();

-- ---- W1: nothing is decided by the window the duels were played in. W2 decides them. ----
do $$
declare got jsonb; w2 bigint; w3 bigint; entries jsonb; bans bigint; results bigint;
begin
  got := apply_settlement(pg_temp.at(0), pg_temp.at(1), jsonb_build_array(pg_temp.entry('Ds Low A', 1000)));
  if got -> 'applied' is distinct from 'true'::jsonb then raise exception 'setup: W1 was not applied: %', got; end if;
  if exists (select 1 from duel_results) or exists (select 1 from acts where kind = 'ban' and payload ? 'play_act') then raise exception 'the window a duel was played in decided it'; end if;

  entries := jsonb_build_array(
    pg_temp.entry('Ds Fail A', 100), pg_temp.entry('Ds Fail B', 250),
    pg_temp.entry('Ds Low A', 100), pg_temp.entry('Ds Low B', 250),
    pg_temp.entry('Ds High A', 250), pg_temp.entry('Ds High B', 100),
    pg_temp.entry('Ds None B', 100),
    pg_temp.entry('Ds Tie A', 100), pg_temp.entry('Ds Tie B', 100),
    pg_temp.entry('Ds Neg A', -50),
    pg_temp.entry('Ds Payout A', 100), pg_temp.entry('Ds Payout B', 100), pg_temp.entry('Ds Payout B', 30, 'card.payout', '{"card": "dsplain"}'),
    pg_temp.entry('Ds Ended A', 100), pg_temp.entry('Ds Ended B', 250),
    pg_temp.entry('Ds Late A', 100), pg_temp.entry('Ds Late B', 250),
    pg_temp.entry('Ds Bar A', 100), pg_temp.entry('Ds Bar B', 250),
    pg_temp.entry('Ds Retired A', 100), pg_temp.entry('Ds Retired B', 250),
    pg_temp.entry('Ds Own A', 300), pg_temp.entry('Ds Own B', 200),
    pg_temp.entry('Ds Next A', 500));
  got := apply_settlement(pg_temp.at(1), pg_temp.at(2), entries);
  if got -> 'applied' is distinct from 'true'::jsonb then raise exception 'W2 was not applied: %', got; end if;
  w2 := (got ->> 'settlement')::bigint;
  if not exists (select 1 from duel_results) then raise exception 'the settlement after a duel''s window decided no duel'; end if;

  perform pg_temp.decided('Ds Low', 100, 250, 'A', w2);
  perform pg_temp.decided('Ds High', 250, 100, 'B', w2, 5);
  perform pg_temp.decided('Ds None', 0, 100, 'A', w2);
  perform pg_temp.decided('Ds Neither', 0, 0, 'both', w2);
  perform pg_temp.decided('Ds Tie', 100, 100, 'both', w2);
  perform pg_temp.decided('Ds Neg', -50, 0, 'A', w2);
  perform pg_temp.decided('Ds Payout', 100, 130, 'A', w2);
  perform pg_temp.decided('Ds Own', 300, 200, 'B', w2);
  perform pg_temp.decided('Ds Late', 100, 250, 'A', w2);
  perform pg_temp.decided('Ds Retired', 100, 250, 'A', w2);
  perform pg_temp.decided('Ds Bar', 100, 250, 'A', w2);
  if (select count(*) from acts where kind = 'ban' and payload ->> 'character' = pg_temp.id('Ds Bar A')::text) is distinct from 2::bigint then raise exception 'a side banned from its warn bar does not have both bans'; end if;

  if pg_temp.rows(pg_temp.id('Ds Ended')) is distinct from 0::bigint or pg_temp.bans(pg_temp.id('Ds Ended')) is distinct from 'nobody' then raise exception 'a duel an admin ended was decided'; end if;
  if duel_rest_until(pg_temp.id('Ds Ended A')) is not null or duel_rest_until(pg_temp.id('Ds Ended B')) is not null then raise exception 'a duel an admin ended rests its sides'; end if;
  if pg_temp.rows(pg_temp.id('Ds Next')) is distinct from 0::bigint or pg_temp.bans(pg_temp.id('Ds Next')) is distinct from 'nobody' then raise exception 'a play made in the window being settled was decided by it'; end if;
  if pg_temp.rows(pg_temp.id('Ds Plain')) is distinct from 0::bigint or pg_temp.bans(pg_temp.id('Ds Plain')) is distinct from 'nobody' then raise exception 'a card with no duel was decided'; end if;
  -- The failing duel: nothing of it, and the settlement and every other duel (above) stand.
  if pg_temp.rows(pg_temp.id('Ds Fail')) is distinct from 0::bigint or pg_temp.bans(pg_temp.id('Ds Fail')) is distinct from 'nobody' then raise exception 'a duel that failed left a ban or a row'; end if;
  if not exists (select 1 from settlements where id = w2) or not exists (select 1 from ledger where settlement = w2) then raise exception 'a failing duel took the settlement with it'; end if;

  -- The same window again.
  select count(*) into bans from acts where kind = 'ban';
  select count(*) into results from duel_results;
  got := apply_settlement(pg_temp.at(1), pg_temp.at(2), entries);
  if got -> 'applied' is distinct from 'false'::jsonb or got ->> 'reason' is distinct from 'already settled' then raise exception 'W2 again answered %', got; end if;
  if (select count(*) from acts where kind = 'ban') is distinct from bans or (select count(*) from duel_results) is distinct from results then raise exception 'the same window applied again decided again'; end if;

  -- The next window decides only the duel played in the one before it, on its own rows.
  got := apply_settlement(pg_temp.at(2), pg_temp.at(3), jsonb_build_array(pg_temp.entry('Ds Next B', 70)));
  if got -> 'applied' is distinct from 'true'::jsonb then raise exception 'W3 was not applied: %', got; end if;
  w3 := (got ->> 'settlement')::bigint;
  perform pg_temp.decided('Ds Next', 0, 70, 'A', w3);
  if (select count(*) from duel_results) is distinct from results + 1 or (select count(*) from acts where kind = 'ban') is distinct from bans + 1 then raise exception 'a later settlement decided an earlier duel again'; end if;
end $$;

-- ---- duel_results is insert only and no client's ----
do $$
declare r text; refused boolean;
begin
  refused := false;
  begin update duel_results set caster_amount = caster_amount + 1; exception when others then refused := true; end;
  if not refused then raise exception 'duel_results takes an update'; end if;
  refused := false;
  begin delete from duel_results; exception when others then refused := true; end;
  if not refused then raise exception 'duel_results takes a delete'; end if;
  if not (select relrowsecurity from pg_class where oid = 'duel_results'::regclass) then raise exception 'duel_results has no row security'; end if;
  if exists (select 1 from pg_policy where polrelid = 'duel_results'::regclass) then raise exception 'duel_results has a policy'; end if;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(r, 'duel_results', 'select, insert, update, delete') or has_any_column_privilege(r, 'duel_results', 'select, insert, update') then raise exception '% holds a grant on duel_results', r; end if;
  end loop;
end $$;

-- ---- The caller's own reads ----
do $$
declare got jsonb; doc jsonb; rows jsonb; want record; u uuid; n bigint;
begin
  -- A target who was not banned.
  u := pg_temp.owner(pg_temp.id('Ds Low B'));
  perform tests.become(u);
  select count(*) into n from my_duels;
  if n is distinct from 1::bigint then raise exception 'my_duels has % rows for a player with one side', n; end if;
  select to_jsonb(m) into got from my_duels m;
  perform tests.unbecome();
  if got ->> 'play' is distinct from pg_temp.id('Ds Low')::text or got ->> 'character' is distinct from pg_temp.id('Ds Low B')::text or got ->> 'against' is distinct from pg_temp.id('Ds Low A')::text
     or got ->> 'against_name' is distinct from 'Ds Low A' or not coalesce(got ->> 'card' in ('dsx', 'Ds Duel'), false) or got -> 'amount' is distinct from '250'::jsonb or got -> 'against_amount' is distinct from '100'::jsonb then
    raise exception 'my_duels from the unbanned side: %', got;
  end if;
  if got ->> 'ban' is not null or got ->> 'ban_until' is not null then raise exception 'an unbanned side has a ban in my_duels: %', got; end if;
  if (got ->> 'against_ban_until')::timestamptz is distinct from (select (payload ->> 'until')::timestamptz from acts where kind = 'ban' and payload ->> 'play_act' = got ->> 'play') then
    raise exception 'against_ban_until is %', got ->> 'against_ban_until';
  end if;
  if (got ->> 'starts_at')::timestamptz is distinct from pg_temp.at(1) or (got ->> 'ends_at')::timestamptz is distinct from pg_temp.at(2)
     or (got ->> 'settlement')::bigint is distinct from (select id from settlements where ends_at = pg_temp.at(2)) then
    raise exception 'my_duels'' settlement and window: %', got;
  end if;

  -- The side that was banned.
  perform tests.become(pg_temp.owner(pg_temp.id('Ds Low A')));
  select to_jsonb(m) into got from my_duels m;
  doc := log_page(null);
  perform tests.unbecome();
  if got ->> 'ban' is distinct from (select id::text from acts where kind = 'ban' and payload ->> 'play_act' = got ->> 'play') or got ->> 'ban_until' is null or got ->> 'against_ban_until' is not null
     or got -> 'amount' is distinct from '100'::jsonb or got -> 'against_amount' is distinct from '250'::jsonb then
    raise exception 'my_duels from the banned side: %', got;
  end if;
  rows := coalesce(doc -> 'sources' -> 'duels', doc -> 'duels');
  if rows is null or jsonb_array_length(rows) is distinct from 1 or rows -> 0 ->> 'play' is distinct from pg_temp.id('Ds Low')::text
     or rows -> 0 -> 'amount' is distinct from '100'::jsonb or rows -> 0 ->> 'against_name' is distinct from 'Ds Low B' then
    raise exception 'log_page''s duels are %', rows;
  end if;
  select e into got from jsonb_array_elements(doc -> 'sources' -> 'bans') e where e ->> 'play' = pg_temp.id('Ds Low')::text;
  if got is null or not coalesce(got ->> 'card' in ('dsx', 'Ds Duel'), false) or got ->> 'against' is distinct from pg_temp.id('Ds Low B')::text or got ->> 'against_name' is distinct from 'Ds Low B'
     or got -> 'own_amount' is distinct from '100'::jsonb or got -> 'against_amount' is distinct from '250'::jsonb then
    raise exception 'log_page''s bans row is %', doc -> 'sources' -> 'bans';
  end if;

  -- One player on both sides: a row each.
  perform tests.become(pg_temp.owner(pg_temp.id('Ds Own A')));
  select count(*) into n from my_duels where play = pg_temp.id('Ds Own') and "character" in (pg_temp.id('Ds Own A'), pg_temp.id('Ds Own B'));
  if n is distinct from 2::bigint or (select count(distinct "character") from my_duels) is distinct from 2::bigint or (select count(*) from my_duels) is distinct from 2::bigint then
    raise exception 'a player on both sides reads % rows', n;
  end if;
  perform tests.unbecome();

  -- A player with neither side.
  u := tests.account('ds-neither-side');
  perform tests.become(u);
  select count(*) into n from my_duels;
  perform tests.unbecome();
  if n is distinct from 0::bigint then raise exception 'a player with neither side reads % duels', n; end if;
end $$;
