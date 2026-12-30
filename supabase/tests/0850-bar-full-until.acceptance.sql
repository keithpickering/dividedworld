-- The page knows when a full bar's ban ends (docs/plans/2026-12-29-warn-thermometer-plan.md, Task 1, spec 1 to 7).
--
-- Not decided by the Spec, so not asserted: a ruling that shortens or lengthens the bar's ban without ending it; which other keys a head of thread_page carries.

-- A card of kind duel and a duel play written by hand, as supabase/tests/0507-play-bans.acceptance.sql writes them.
create function pg_temp.duel_card(k text) returns void language sql as $$
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values (k, k, 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}'::jsonb) on conflict (key) do nothing $$;

create function pg_temp.duel(a uuid, b uuid) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Bf duel'); post uuid; act uuid; opens timestamptz := now() + interval '1 hour'; closes timestamptz := now() + interval '25 hours';
begin
  post := tests.post(b, t, 'Played from here.', now() - interval '1 minute');
  act := tests.act(a, 'card', t, jsonb_build_object('card', 'bfduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b,
    'targetName', (select c.name from characters c where c.id = b), 'starts', opens, 'ends', closes), post, now());
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  insert into duel_sides (play, "character", opens, closes) values (act, a, opens, closes), (act, b, opens, closes) on conflict do nothing;
  return act;
end $$;

insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
do $$ begin perform pg_temp.duel_card('bfduel'); end $$;

create function pg_temp.fresh(nm text) returns uuid language sql as $$
  select tests.character(tests.account('bf-' || replace(lower(nm), ' ', '-')), nm) $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;

-- A severe infraction fills the bar of ten at once: the ban infract wrote.
create function pg_temp.fill(c uuid, t uuid) returns uuid language plpgsql as $$
declare ans jsonb;
begin
  ans := infract(c, 'severe', tests.post(c, t, 'Struck.'), 'bf-mod');
  if ans ->> 'ban' is null or (ans ->> 'until')::timestamptz <= now() then raise exception 'setup: filling the bar wrote no running ban (answered %)', ans; end if;
  return (ans ->> 'ban')::uuid;
end $$;

create function pg_temp.play_banned(c uuid, days integer) returns uuid language plpgsql as $$
declare a uuid := pg_temp.fresh('Bf Caster ' || substr(gen_random_uuid()::text, 1, 8)); ans jsonb;
begin
  ans := play_ban(c, pg_temp.duel(a, c), days, 250, 100);
  if ans ->> 'ban' is null or (ans ->> 'until')::timestamptz <= now() then raise exception 'setup: play_ban wrote no running ban (answered %)', ans; end if;
  return (ans ->> 'ban')::uuid;
end $$;

create function pg_temp.until_of(ban uuid) returns timestamptz language sql as $$ select (payload ->> 'until')::timestamptz from acts where id = ban $$;

-- ---- 1, 2: no ban, then the bar fills ----
do $$
declare c uuid := pg_temp.fresh('Bf One'); ban uuid;
begin
  if banned_until(c) is not null then raise exception 'setup: a new character is banned'; end if;
  if bar_full_until(c) is not null then raise exception 'spec 1: a character with no ban has bar_full_until %', bar_full_until(c); end if;
  ban := pg_temp.fill(c, tests.thread('Bf one'));
  if banned_until(c) is distinct from pg_temp.until_of(ban) then raise exception 'setup: banned_until is % and the ban ends %', banned_until(c), pg_temp.until_of(ban); end if;
  if bar_full_until(c) is distinct from banned_until(c) then raise exception 'spec 2: after the bar filled, bar_full_until is % and banned_until is %', bar_full_until(c), banned_until(c); end if;
end $$;

-- ---- 3: a play's ban alone ----
do $$
declare c uuid := pg_temp.fresh('Bf Play');
begin
  perform pg_temp.play_banned(c, 3);
  if banned_until(c) is null then raise exception 'setup: banned_until is null after play_ban'; end if;
  if bar_full_until(c) is not null then raise exception 'spec 3: after play_ban alone bar_full_until is %', bar_full_until(c); end if;
end $$;

-- ---- 4: both, the play's ending later ----
do $$
declare c uuid := pg_temp.fresh('Bf Both'); bar uuid; play uuid;
begin
  bar := pg_temp.fill(c, tests.thread('Bf both'));
  play := pg_temp.play_banned(c, 3);
  if pg_temp.until_of(play) <= pg_temp.until_of(bar) then raise exception 'setup: the play''s ban ends % and the bar''s %', pg_temp.until_of(play), pg_temp.until_of(bar); end if;
  if banned_until(c) is distinct from pg_temp.until_of(play) then raise exception 'spec 4: banned_until is % and the later ban ends %', banned_until(c), pg_temp.until_of(play); end if;
  if bar_full_until(c) is distinct from pg_temp.until_of(bar) then raise exception 'spec 4: bar_full_until is % and the bar''s ban ends %', bar_full_until(c), pg_temp.until_of(bar); end if;
end $$;

-- ---- 4: both, the bar's ending later ----
do $$
declare c uuid := pg_temp.fresh('Bf Longer'); bar uuid; play uuid; was jsonb := (select value from settings where key = 'warnBar');
begin
  -- A ladder of five days for this one fill, so that the bar's ban outlasts a one day play's ban.
  update settings set value = jsonb_set(value, '{banDays}', '[5, 5, 5]') where key = 'warnBar';
  bar := pg_temp.fill(c, tests.thread('Bf longer'));
  update settings set value = was where key = 'warnBar';
  play := pg_temp.play_banned(c, 1);
  if pg_temp.until_of(bar) <= pg_temp.until_of(play) then raise exception 'setup: the bar''s ban ends % and the play''s %', pg_temp.until_of(bar), pg_temp.until_of(play); end if;
  if banned_until(c) is distinct from pg_temp.until_of(bar) then raise exception 'setup: banned_until is % and the later ban ends %', banned_until(c), pg_temp.until_of(bar); end if;
  if bar_full_until(c) is distinct from pg_temp.until_of(bar) then raise exception 'spec 4: with the bar''s ban ending later, bar_full_until is % and it ends %', bar_full_until(c), pg_temp.until_of(bar); end if;
end $$;

-- ---- 5: an appeal's ruling ends the bar's ban ----
-- The appeal and its ruling are written as supabase/tests/0106-warn-bar.sql writes them; an overturned ban's ruling names the moment it landed as the end.
create function pg_temp.overturn(c uuid, ban uuid, ruler uuid) returns void language plpgsql as $$
declare t uuid := (select thread from acts where id = ban); ap uuid;
begin
  perform set_config('kayfabb.appeal_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (c, 'appeal', t, ban, '{"plea": "Please."}') returning id into ap;
  perform set_config('kayfabb.appeal_writer', '', true);
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (ruler, 'appeal_ruling', t, ap,
    jsonb_build_object('appeal_act', ap::text, 'verdict', 'overturned', 'points_delta', 0, 'until', now(), 'line', 'Gone.'));
  perform set_config('kayfabb.staff_writer', '', true);
end $$;

do $$
declare c uuid := pg_temp.fresh('Bf Appeal'); d uuid := pg_temp.fresh('Bf Appeal Play'); t uuid := tests.thread('Bf appeal'); ruler uuid; cban uuid; dban uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Bf Ruler', 'bf-ruler', 'persona', now()) returning id into ruler;
  cban := pg_temp.fill(c, t);
  dban := pg_temp.fill(d, t);
  perform pg_temp.play_banned(d, 3);
  perform pg_temp.overturn(c, cban, ruler);
  perform pg_temp.overturn(d, dban, ruler);
  if banned_until(c) is not null then raise exception 'setup: the overturned ban still holds until %', banned_until(c); end if;
  if banned_until(d) is null then raise exception 'setup: the play''s ban does not hold'; end if;
  if bar_full_until(c) is not null then raise exception 'spec 5: after a ruling ended the bar''s ban, bar_full_until is %', bar_full_until(c); end if;
  if bar_full_until(d) is not null then raise exception 'spec 5: with the bar''s ban ruled over and a play''s running, bar_full_until is %', bar_full_until(d); end if;
end $$;

-- ---- 5: an unban lifts the bar's ban ----
do $$
declare
  c uuid := pg_temp.fresh('Bf Unban'); e uuid := pg_temp.fresh('Bf Unbanner');
  t uuid := tests.thread('Bf unban'); post uuid := tests.post(c, t, 'Before the ban.'); made uuid; played jsonb;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, discipline) values ('bfunban', 'Bf Unban', 'sweet', 'legendary', 'cast', '{character}', '{"kind": "unban"}');
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner(e), 'bfunban', 'bought', 0);
  made := pg_temp.fill(c, t);
  played := play_card(pg_temp.owner(e), 'bfunban', e, c, '{}', 0, '', 'character', post);
  if not exists (select 1 from ban_lifts l where l.ban = made and l.play = (played ->> 'id')::uuid) or banned_until(c) is not null then
    raise exception 'setup: the unban did not lift the ban (banned_until %)', banned_until(c);
  end if;
  if bar_full_until(c) is not null then raise exception 'spec 5: after an unban bar_full_until is %', bar_full_until(c); end if;
end $$;

-- ---- 5: the bar's ban's end has passed ----
do $$
declare c uuid := pg_temp.fresh('Bf Past'); d uuid := pg_temp.fresh('Bf Past Play'); t uuid := tests.thread('Bf past'); bans uuid[];
begin
  bans := array[pg_temp.fill(c, t), pg_temp.fill(d, t)];
  -- now() does not move inside a file, so both bar bans are written back into the past.
  alter table acts disable trigger acts_no_update;
  update acts set created_at = now() - interval '2 days', payload = jsonb_set(payload, '{until}', to_jsonb(now() - interval '1 day')) where id = any (bans);
  alter table acts enable always trigger acts_no_update;
  if banned_until(c) is not null or banned_until(d) is not null then raise exception 'setup: a ban written into the past still holds'; end if;
  if bar_full_until(c) is not null then raise exception 'spec 5: once the bar''s ban has ended bar_full_until is %', bar_full_until(c); end if;
  -- The same with a play's ban still running.
  perform pg_temp.play_banned(d, 3);
  if banned_until(d) is null then raise exception 'setup: the play''s ban does not hold'; end if;
  if bar_full_until(d) is not null then raise exception 'spec 5: with the bar''s ban ended and a play''s running, bar_full_until is %', bar_full_until(d); end if;
end $$;

-- ---- 6: thread_page's heads ----
do $$
declare
  barred uuid := pg_temp.fresh('Bf Page Bar'); played uuid := pg_temp.fresh('Bf Page Play'); free uuid := pg_temp.fresh('Bf Page Free');
  t uuid := tests.thread('Bf page'); reader uuid := pg_temp.owner(free); r jsonb; head jsonb; who record;
begin
  perform tests.post(played, t, 'A post.');
  perform tests.post(free, t, 'A post.');
  perform pg_temp.fill(barred, t);
  perform pg_temp.play_banned(played, 3);
  perform tests.become(reader);
  r := thread_page(t, 1, null, 100, '{}');
  perform tests.unbecome();

  head := (select p -> 'character' from jsonb_array_elements(r -> 'people') p where p -> 'character' ->> 'id' = barred::text);
  if head is null or head ->> 'banned_until' is null then raise exception 'setup: the page has no banned head for the bar''s character: %', head; end if;
  if (head ->> 'bar_full_until')::timestamptz is distinct from (head ->> 'banned_until')::timestamptz then
    raise exception 'spec 6: the head of a character banned from the bar is %', head;
  end if;

  for who in select * from (values ('banned by a play', played, true), ('not banned', free, false)) v(what, id, banned) loop
    head := (select p -> 'character' from jsonb_array_elements(r -> 'people') p where p -> 'character' ->> 'id' = who.id::text);
    if head is null or (head ->> 'banned_until' is not null) is distinct from who.banned then raise exception 'setup: the head of the character % is %', who.what, head; end if;
    if not (head ? 'bar_full_until') or jsonb_typeof(head -> 'bar_full_until') is distinct from 'null' then
      raise exception 'spec 6: the head of the character % should have bar_full_until null: %', who.what, head;
    end if;
  end loop;
end $$;

-- ---- 7: who may execute it ----
do $$ begin
  if has_function_privilege('anon', 'bar_full_until(uuid)', 'execute') then raise exception 'spec 7: anon may execute bar_full_until'; end if;
  if not has_function_privilege('authenticated', 'bar_full_until(uuid)', 'execute') then raise exception 'spec 7: authenticated may not execute bar_full_until'; end if;
end $$;
