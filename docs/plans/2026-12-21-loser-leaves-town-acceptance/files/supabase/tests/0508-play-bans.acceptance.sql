-- Loser leaves town, Task 3: a ban that names a play, off the warn ladder (supabase/migrations/0508_play_bans.sql).
-- play_ban writes one `ban` Act naming the duel play, alerts the banned player and refuses anything but a side of a duel play; a ban names exactly one of infraction_act and play_act;
-- a play's ban neither empties the warn bar nor counts toward the ladder, but banned_until, unban and the player's own reads hold it.
--
-- Not decided by the Spec, so not asserted: the words and SQLSTATE of each refusal of play_ban and of the Act's own refusals; the order of the refusals; keys of the payload or the answer beyond those named.
-- A duel play here is written by hand as Task 6's cast writes it, so that this file stands before the cast does.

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

-- The warn bar of this file: 10 points, a ladder of 1, 3 and 7 days.
insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
do $$ begin perform pg_temp.duel_card('dbx', 'Dbx Duel'); end $$;

create function pg_temp.fresh(nm text) returns uuid language plpgsql as $$
begin
  return tests.character(tests.account('db-' || replace(lower(nm), ' ', '-')), nm);
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
create function pg_temp.bans(c uuid) returns bigint language sql as $$ select count(*) from acts where kind = 'ban' and payload ->> 'character' = c::text $$;
create function pg_temp.all_written() returns text language sql as $$ select (select count(*) from acts where kind = 'ban') || ' bans, ' || (select count(*) from alerts) || ' alerts' $$;
create function pg_temp.play(a uuid, b uuid) returns uuid language sql as $$ select pg_temp.duel('dbx', a, b, now() + interval '1 hour', now() + interval '25 hours') $$;
create function pg_temp.refused(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.strike(c uuid, band text) returns jsonb language plpgsql as $$
begin
  return infract(c, band, tests.post(c, tests.thread('Strike ' || band), 'Struck.'), 'db-mod');
end $$;
create function pg_temp.banned(who uuid, play uuid, days integer, caster_amount integer default 250, target_amount integer default 100) returns uuid language plpgsql as $$
declare ans jsonb;
begin
  ans := play_ban(who, play, days, caster_amount, target_amount);
  if ans ->> 'ban' is null or not exists (select 1 from acts x where x.id = (ans ->> 'ban')::uuid and x.kind = 'ban') then
    raise exception 'setup: play_ban wrote no ban (answered %)', ans;
  end if;
  return (ans ->> 'ban')::uuid;
end $$;

-- ---- What play_ban writes ----
do $$
declare
  a uuid := pg_temp.fresh('Db Caster'); b uuid := pg_temp.fresh('Db Target');
  play uuid := pg_temp.play(a, b); ans jsonb; x acts%rowtype; got record; side text;
  season int := coalesce((select max(number) from seasons), 0);
begin
  ans := play_ban(b, play, 3, 250, 100);
  if (select count(*) from acts where kind = 'ban') is distinct from 1 then raise exception 'play_ban wrote % ban Acts, not one (answered %)', (select count(*) from acts where kind = 'ban'), ans; end if;
  select * into x from acts where kind = 'ban';
  if x.character is not null then raise exception 'the ban has a character: %', x.character; end if;
  if x.thread is distinct from (select thread from acts where id = play) then raise exception 'the ban is not in the play''s thread'; end if;
  if x.payload ->> 'character' is distinct from b::text or x.payload -> 'days' is distinct from '3'::jsonb or x.payload ->> 'play_act' is distinct from play::text
     or (x.payload ->> 'season')::int is distinct from season then
    raise exception 'the ban''s payload is wrong: %', x.payload;
  end if;
  if x.payload ? 'infraction_act' then raise exception 'a play''s ban has an infraction_act: %', x.payload; end if;
  if (x.payload ->> 'until')::timestamptz is distinct from x.created_at + interval '3 days' then raise exception 'until is % and the ban was made at %', x.payload ->> 'until', x.created_at; end if;
  if x.payload #>> '{duel,card}' is distinct from 'dbx' or x.payload #>> '{duel,caster}' is distinct from a::text or x.payload #>> '{duel,target}' is distinct from b::text
     or x.payload #> '{duel,caster_amount}' is distinct from '250'::jsonb or x.payload #> '{duel,target_amount}' is distinct from '100'::jsonb then
    raise exception 'the ban''s duel is wrong: %', x.payload -> 'duel';
  end if;
  if ans ->> 'ban' is distinct from x.id::text or (ans ->> 'until')::timestamptz is distinct from (x.payload ->> 'until')::timestamptz then raise exception 'play_ban answered %', ans; end if;
  if (select count(*) from alerts where act = x.id) is distinct from 1 or not exists (select 1 from alerts where act = x.id and kind = 'ruling' and sub = 'ban' and account = pg_temp.owner(b)) then
    raise exception 'the banned player does not have one ruling alert of sub ban about the ban';
  end if;
  if banned_until(b) is distinct from (x.payload ->> 'until')::timestamptz then raise exception 'banned_until is % after a play''s ban', banned_until(b); end if;
  if pg_temp.bans(a) is distinct from 0 then raise exception 'the other side was banned'; end if;

  -- The caster's side: card, caster and target are read from the play, whichever side is banned.
  ans := play_ban(a, play, 2, 100, 250);
  select * into x from acts where id = (ans ->> 'ban')::uuid;
  if x.payload ->> 'character' is distinct from a::text or x.payload #>> '{duel,caster}' is distinct from a::text or x.payload #>> '{duel,target}' is distinct from b::text
     or x.payload #> '{duel,caster_amount}' is distinct from '100'::jsonb or x.payload #> '{duel,target_amount}' is distinct from '250'::jsonb then
    raise exception 'the caster''s ban is wrong: %', x.payload;
  end if;
  if (select count(*) from alerts where act = x.id and account = pg_temp.owner(a) and kind = 'ruling' and sub = 'ban') is distinct from 1 then raise exception 'the banned caster has no alert'; end if;
end $$;

-- ---- What play_ban refuses, writing nothing ----
do $$
declare
  a uuid := pg_temp.fresh('Db Ref A'); b uuid := pg_temp.fresh('Db Ref B'); c uuid := pg_temp.fresh('Db Ref C');
  t uuid := tests.thread('Db refusals'); post uuid := tests.post(b, t, 'A post.');
  play uuid := pg_temp.play(a, b); plain uuid; staff uuid; staffplay uuid; before text; bad record;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dbplain', 'Db Plain', 'salty', 'legendary', 'cast', '{character}', interval '2 days');
  plain := tests.act(a, 'card', t, jsonb_build_object('card', 'dbplain', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'Db Ref B', 'ends', now() + interval '1 day'), post);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Db Staff', 'db-staff', 'persona', now()) returning id into staff;
  perform set_config('kayfabb.staff_writer', 'on', true);
  staffplay := pg_temp.duel('dbx', a, staff, now() + interval '1 hour', now() + interval '25 hours');
  perform set_config('kayfabb.staff_writer', '', true);
  before := pg_temp.all_written();
  for bad in select * from (values
      ('a post for a play', b, post, 3),
      ('an id that is no Act', b, gen_random_uuid(), 3),
      ('a card with no duel', b, plain, 3),
      ('a character on neither side', c, play, 3),
      ('a staff character', staff, staffplay, 3),
      ('a length of 0 days', b, play, 0),
      ('a length of -1 days', b, play, -1)
    ) v(what, who, on_play, days)
  loop
    if pg_temp.refused(format('select play_ban(%L, %L, %s, 1, 2)', bad.who, bad.on_play, bad.days)) is null then raise exception 'play_ban did not refuse %', bad.what; end if;
    if pg_temp.all_written() is distinct from before then raise exception 'a refused play_ban (%) wrote something: %', bad.what, pg_temp.all_written(); end if;
  end loop;
end $$;

-- ---- No API role may execute it ----
do $$
declare
  a uuid := pg_temp.fresh('Db Api A'); b uuid := pg_temp.fresh('Db Api B'); play uuid := pg_temp.play(a, b);
  u uuid := pg_temp.owner(b); got text; r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(r, 'play_ban(uuid,uuid,integer,integer,integer)', 'execute') then raise exception '% may execute play_ban', r; end if;
    if r = 'anon' then perform tests.become_anon(); elsif r = 'authenticated' then perform tests.become(u); else perform tests.become_service(); end if;
    got := pg_temp.refused(format('select play_ban(%L, %L, 3, 1, 2)', b, play));
    perform tests.unbecome();
    if got is null or left(got, 5) is distinct from '42501' then raise exception 'a call of play_ban as % answered %', r, coalesce(got, 'no error'); end if;
  end loop;
end $$;

-- ---- The Act itself names exactly one of an infraction and a play ----
-- What an insert of a ban Act answers, the writer's flag on: null when accepted. Nothing it writes is kept.
create function pg_temp.try_ban(payload jsonb, thread uuid) returns text language plpgsql as $$
begin
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values (null, 'ban', thread, payload);
  raise exception 'db undo';
exception when others then
  if sqlerrm = 'db undo' then return null; end if;
  return sqlerrm;
end $$;

do $$
declare
  a uuid := pg_temp.fresh('Db Act A'); b uuid := pg_temp.fresh('Db Act B'); c uuid := pg_temp.fresh('Db Act C');
  play uuid := pg_temp.play(a, b); t uuid; inf uuid; other_thread uuid := tests.thread('Db elsewhere');
  duel jsonb; good jsonb; got text; bad record;
begin
  perform pg_temp.duel_card('dby', 'Dby Duel');
  t := (select thread from acts where id = play);
  -- A real infraction of b in the play's thread, so that a row naming one is refused only for the shape it has.
  inf := (infract(b, 'minor', tests.post(b, t, 'Warned.'), 'db-mod') ->> 'infraction')::uuid;
  duel := jsonb_build_object('card', 'dbx', 'caster', a, 'target', b, 'caster_amount', 250, 'target_amount', 100);
  good := jsonb_build_object('character', b, 'days', 3, 'until', now() + interval '3 days', 'season', 1, 'play_act', play, 'duel', duel);
  got := pg_temp.try_ban(good, t);
  if got is not null then raise exception 'a well formed ban naming a play was refused: %', got; end if;
  for bad in select * from (values
      ('both an infraction_act and a play_act', good || jsonb_build_object('infraction_act', inf), t),
      ('neither', good - 'play_act' - 'duel', t),
      ('a duel and neither', good - 'play_act', t),
      ('a play_act and no duel', good - 'duel', t),
      ('an infraction_act and a duel', (good - 'play_act') || jsonb_build_object('infraction_act', inf), t),
      ('a duel naming another card', jsonb_set(good, '{duel,card}', '"dby"'), t),
      ('a duel naming another caster', jsonb_set(good, '{duel,caster}', to_jsonb(c::text)), t),
      ('a duel naming another target', jsonb_set(good, '{duel,target}', to_jsonb(c::text)), t),
      ('a thread that is not the play''s', good, other_thread)
    ) v(what, payload, thread)
  loop
    if pg_temp.try_ban(bad.payload, bad.thread) is null then raise exception 'a ban with % was accepted', bad.what; end if;
  end loop;
end $$;

-- ---- Off the ladder ----
do $$
declare
  a uuid := pg_temp.fresh('Db Lad A'); b uuid := pg_temp.fresh('Db Lad B');
  r jsonb; ban uuid; x acts%rowtype; infs uuid[]; i uuid;
begin
  -- 6 live points on a bar of 10.
  infs := array[(pg_temp.strike(b, 'moderate') ->> 'infraction')::uuid, (pg_temp.strike(b, 'minor') ->> 'infraction')::uuid];
  if warn_points(b) is distinct from 6 then raise exception 'setup: the bar holds % points, not 6', warn_points(b); end if;
  perform pg_temp.banned(b, pg_temp.play(a, b), 3);
  if warn_points(b) is distinct from 6 then raise exception 'after a play''s ban warn_points answers %, not 6', warn_points(b); end if;
  foreach i in array infs loop
    if not punishment_running(i) then raise exception 'an infraction stopped running after a play''s ban'; end if;
  end loop;

  -- After a play's ban, filling the bar draws the ladder's first step.
  r := pg_temp.strike(b, 'minor');
  r := pg_temp.strike(b, 'minor');
  if r ->> 'ban' is null then raise exception 'the bar filled and no ban was written: %', r; end if;
  select * into x from acts where id = (r ->> 'ban')::uuid;
  if (x.payload ->> 'days')::int is distinct from 1 then raise exception 'the first ladder ban after a play''s ban is % days, not 1', x.payload ->> 'days'; end if;
  -- [holds] a ban infract writes is as it was.
  if x.payload ->> 'infraction_act' is null or x.payload ? 'play_act' or x.payload ? 'duel' then raise exception 'infract''s ban changed: %', x.payload; end if;

  -- One ladder ban and one play's ban this season: the next bar draws the second step, not the third.
  r := pg_temp.strike(b, 'severe');
  select * into x from acts where id = (r ->> 'ban')::uuid;
  if (x.payload ->> 'days')::int is distinct from 3 then raise exception 'after one ladder ban and one play''s ban the next is % days, not 3', x.payload ->> 'days'; end if;
end $$;

do $$
declare
  a uuid := pg_temp.fresh('Db Both A'); b uuid := pg_temp.fresh('Db Both B'); r jsonb; ban uuid;
begin
  r := pg_temp.strike(b, 'severe');
  if (select payload ->> 'days' from acts where id = (r ->> 'ban')::uuid) is distinct from '1' then raise exception 'setup: the ladder ban is not 1 day: %', r; end if;
  ban := pg_temp.banned(b, pg_temp.play(a, b), 3);
  if banned_until(b) is distinct from (select (payload ->> 'until')::timestamptz from acts where id = ban) or banned_until(b) <= (r ->> 'until')::timestamptz then
    raise exception 'banned_until is % with a 1 day ladder ban and a 3 day play''s ban running', banned_until(b);
  end if;
end $$;

-- ---- An unban lifts a play's ban ----
do $$
declare
  a uuid := pg_temp.fresh('Db Unb A'); b uuid := pg_temp.fresh('Db Unb B'); e uuid := pg_temp.fresh('Db Unb E');
  post uuid := tests.post(b, tests.thread('Db unban'), 'Before the ban.'); made uuid; played jsonb;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, discipline) values ('dbunban', 'Db Unban', 'sweet', 'legendary', 'cast', '{character}', '{"kind": "unban"}');
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner(e), 'dbunban', 'bought', 0);
  made := pg_temp.banned(b, pg_temp.play(a, b), 3);
  played := play_card(pg_temp.owner(e), 'dbunban', e, b, '{}', 0, '', 'character', post);
  if not exists (select 1 from ban_lifts l where l.ban = made and l.play = (played ->> 'id')::uuid) then raise exception 'an unban wrote no ban_lifts row for a play''s ban'; end if;
  if banned_until(b) is not null then raise exception 'banned_until is % after an unban of a play''s ban', banned_until(b); end if;
end $$;

-- ---- The caller's own reads ----
do $$
declare
  a uuid := pg_temp.fresh('Db Read A'); b uuid := pg_temp.fresh('Db Read B');
  play uuid := pg_temp.play(a, b); bban uuid; aban uuid; lban uuid; inf uuid; r jsonb; got jsonb; side record;
begin
  -- An infraction dated before every ban below.
  inf := (pg_temp.strike(b, 'minor') ->> 'infraction')::uuid;
  alter table acts disable trigger acts_no_update;
  update acts set created_at = created_at - interval '1 hour' where id = inf;
  alter table acts enable always trigger acts_no_update;
  bban := pg_temp.banned(b, play, 3, 250, 100);
  perform tests.become(pg_temp.owner(b));
  got := (select to_jsonb(m) from my_infractions m where m.infraction = inf);
  perform tests.unbecome();
  if got is null then raise exception 'setup: my_infractions lost the infraction'; end if;
  if got ->> 'emptied_at' is not null then raise exception 'my_infractions says a play''s ban emptied the bar at %', got ->> 'emptied_at'; end if;

  aban := pg_temp.banned(a, play, 3, 250, 100);
  lban := (pg_temp.strike(b, 'severe') ->> 'ban')::uuid;
  if lban is null then raise exception 'setup: no ladder ban'; end if;

  perform tests.become(pg_temp.owner(b));
  got := (select to_jsonb(m) from my_infractions m where m.infraction = inf);
  if (got ->> 'emptied_at')::timestamptz is distinct from (select created_at from acts where id = lban) then raise exception 'emptied_at is % and not the ladder ban''s time', got ->> 'emptied_at'; end if;

  got := (select to_jsonb(m) from my_bans m where m.ban = bban);
  if got is null then raise exception 'my_bans holds no row for the banned character''s play ban'; end if;
  if got ->> 'play' is distinct from play::text or got ->> 'card' is distinct from 'dbx' or got ->> 'against' is distinct from a::text or got ->> 'against_name' is distinct from 'Db Read A'
     or got -> 'own_amount' is distinct from '100'::jsonb or got -> 'against_amount' is distinct from '250'::jsonb then
    raise exception 'my_bans from the target''s side: %', got;
  end if;
  if got ->> 'infraction' is not null or got ->> 'rule' is not null then raise exception 'a play''s ban has an infraction or a rule in my_bans: %', got; end if;
  got := (select to_jsonb(m) from my_bans m where m.ban = lban);
  if got is null then raise exception 'my_bans holds no ladder ban'; end if;
  if not (got ? 'play' and got ? 'card' and got ? 'against' and got ? 'against_name' and got ? 'own_amount' and got ? 'against_amount') then raise exception 'my_bans lacks a column: %', got; end if;
  if got ->> 'play' is not null or got ->> 'card' is not null or got ->> 'against' is not null or got ->> 'against_name' is not null or got ->> 'own_amount' is not null or got ->> 'against_amount' is not null then
    raise exception 'a ladder ban has duel columns: %', got;
  end if;
  if got ->> 'infraction' is null then raise exception 'a ladder ban lost its infraction'; end if;
  if exists (select 1 from my_bans m where m.ban = aban) then raise exception 'another player''s ban is in my_bans'; end if;
  perform tests.unbecome();

  perform tests.become(pg_temp.owner(a));
  got := (select to_jsonb(m) from my_bans m where m.ban = aban);
  if got is null or got ->> 'against' is distinct from b::text or got ->> 'against_name' is distinct from 'Db Read B'
     or got -> 'own_amount' is distinct from '250'::jsonb or got -> 'against_amount' is distinct from '100'::jsonb then
    raise exception 'my_bans from the caster''s side: %', got;
  end if;
  if exists (select 1 from my_bans m where m.ban in (bban, lban)) then raise exception 'the caster reads the target''s bans'; end if;
  perform tests.unbecome();
end $$;
