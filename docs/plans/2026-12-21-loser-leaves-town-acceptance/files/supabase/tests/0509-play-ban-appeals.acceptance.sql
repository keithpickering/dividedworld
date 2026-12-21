-- Loser leaves town, Task 4: the appeal of a play's ban (supabase/migrations/0509_play_ban_appeals.sql).
-- open_appeal answers a play's ban with the duel's facts and no rule; the season's Boss hears it; close_appeal moves it as it moves a ladder ban, and it never touches the warn bar or
-- the ladder; spin_answer_place answers `on` as the post the play was played from.
--
-- Not decided by the Spec, so not asserted: other keys of the answer or of `details`; the lock open_appeal takes; the words of the ruling's post.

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

-- A season with a Boss and one Mod, the appeals switched on, a warn bar of 10 points with a ladder of 1, 3 and 7 days, and a ban's duel card.
create function pg_temp.world() returns void language plpgsql as $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 10), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15,
        'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'), 'banEntry', jsonb_build_array('The System shrugs at {banned}.'))),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'db-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'db-boss', 'name', 'Db Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'db-mod', 'name', 'Db Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('db-mod'))));
  update settings set value = value || jsonb_build_object('banlistThreadTitle', 'Season {season}: Banlist', 'banlistEntry', 'LADDER {character}|{days}|{rule}| [url={post}]The post.[/url]',
    'banlistDuelLost', 'LOST {character}|{days}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]',
    'banlistDuelTied', 'TIED {character}|{days}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]') where key = 'copy';
  perform pg_temp.duel_card('dbx', 'Dbx Duel');
end $$;

create function pg_temp.fresh(nm text) returns uuid language plpgsql as $$
declare a uuid := tests.account('db-' || replace(lower(nm), ' ', '-'));
begin
  insert into wallets (account, balance) values (a, 600);
  return tests.character(a, nm);
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
create function pg_temp.play(a uuid, b uuid) returns uuid language sql as $$ select pg_temp.duel('dbx', a, b, now() + interval '1 hour', now() + interval '25 hours') $$;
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
create function pg_temp.refused(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.appeal(who uuid, ban uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(pg_temp.owner(who));
  got := open_appeal(who, ban, 'I did nothing wrong.');
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.appeal_refusal(who uuid, ban uuid) returns text language plpgsql as $$
declare got text;
begin
  perform tests.become(pg_temp.owner(who));
  got := pg_temp.refused(format('select open_appeal(%L, %L, %L)', who, ban, 'Again.'));
  perform tests.unbecome();
  return got;
end $$;

do $$ begin perform pg_temp.world(); end $$;

-- ---- open_appeal of a play's ban, by the banned character ----
do $$
declare
  a uuid := pg_temp.fresh('Db Ap A'); b uuid := pg_temp.fresh('Db Ap B');
  play uuid := pg_temp.play(a, b); ban uuid; got jsonb; d jsonb; x acts%rowtype; post uuid; before int;
begin
  ban := pg_temp.banned(b, play, 3, 250, -40);
  select * into x from acts where id = ban;
  select balance into before from wallets where account = pg_temp.owner(b);
  got := pg_temp.appeal(b, ban);
  d := got -> 'details';
  if got ->> 'post' is not null then raise exception 'the appeal of a play''s ban names a post: %', got ->> 'post'; end if;
  if d ->> 'kind' is distinct from 'ban' or (d ->> 'filed_at')::timestamptz is distinct from x.created_at or d -> 'days' is distinct from '3'::jsonb
     or (d ->> 'until')::timestamptz is distinct from (x.payload ->> 'until')::timestamptz or d ->> 'card' is distinct from 'Dbx Duel' or d ->> 'against' is distinct from 'Db Ap A'
     or d -> 'amount' is distinct from '-40'::jsonb or d -> 'against_amount' is distinct from '250'::jsonb or d -> 'tied' is distinct from 'false'::jsonb then
    raise exception 'the details of a play''s ban are %', d;
  end if;
  if d ?| array['band', 'points', 'rule', 'filed_by'] then raise exception 'the details of a play''s ban have a filing''s keys: %', d; end if;
  if got ->> 'staff' is distinct from 'db-boss' then raise exception 'the hearer is % and not the season''s Boss', got ->> 'staff'; end if;
  if got ->> 'kind' is distinct from 'ban' or got ->> 'punishment' is distinct from ban::text or got -> 'price' is distinct from '50'::jsonb or got ->> 'thread' is distinct from x.thread::text then
    raise exception 'the answer is %', got;
  end if;
  if (select balance from wallets where account = pg_temp.owner(b)) is distinct from before - 50 then raise exception 'the appeal''s price was not paid'; end if;

  -- Once only.
  if pg_temp.appeal_refusal(b, ban) is distinct from '55000 this punishment has already been appealed; each punishment is appealed once' then raise exception 'a second appeal: %', pg_temp.appeal_refusal(b, ban); end if;

  -- The post the play was played from is where the appeal's answer is.
  post := (select target_act_id from acts where id = play);
  got := spin_answer_place((got ->> 'appeal')::uuid);
  if got -> 'on' ->> 'kind' is distinct from 'post' or got -> 'on' ->> 'thread' is distinct from (select thread from acts where id = post)::text
     or (got -> 'on' ->> 'seq')::int is distinct from (select seq from acts where id = post) then
    raise exception 'spin_answer_place answers on as %', got -> 'on';
  end if;
end $$;

-- ---- The other side cannot appeal it; a tie and the caster's side ----
do $$
declare
  a uuid := pg_temp.fresh('Db Tie A'); b uuid := pg_temp.fresh('Db Tie B'); play uuid := pg_temp.play(a, b); bban uuid; aban uuid; d jsonb;
begin
  bban := pg_temp.banned(b, play, 3, 100, 100);
  aban := pg_temp.banned(a, play, 3, 100, 100);
  if pg_temp.appeal_refusal(a, bban) is distinct from 'P0002 that is not a punishment of this character' then raise exception 'the other side appealed: %', pg_temp.appeal_refusal(a, bban); end if;
  d := pg_temp.appeal(a, aban) -> 'details';
  if d -> 'tied' is distinct from 'true'::jsonb or d -> 'amount' is distinct from '100'::jsonb or d -> 'against_amount' is distinct from '100'::jsonb or d ->> 'against' is distinct from 'Db Tie B' then
    raise exception 'the details of a tie, from the caster''s side: %', d;
  end if;
  a := pg_temp.fresh('Db Cast A'); b := pg_temp.fresh('Db Cast B');
  d := pg_temp.appeal(a, pg_temp.banned(a, pg_temp.play(a, b), 3, 20, 300)) -> 'details';
  if d -> 'amount' is distinct from '20'::jsonb or d -> 'against_amount' is distinct from '300'::jsonb or d ->> 'against' is distinct from 'Db Cast B' then raise exception 'the details from the caster''s side: %', d; end if;
end $$;

-- ---- The four rulings, and the bar and the ladder afterwards ----
do $$
declare
  verdict text; a uuid; b uuid; ban uuid; ap uuid; x acts%rowtype; made timestamptz; own timestamptz; got jsonb; want timestamptz; r jsonb; paid int;
begin
  foreach verdict in array array['overturned', 'upheld', 'reduced', 'increased'] loop
    a := pg_temp.fresh('Db Rule A ' || verdict); b := pg_temp.fresh('Db Rule B ' || verdict);
    perform pg_temp.strike(b, 'moderate');
    perform pg_temp.strike(b, 'minor');
    ban := pg_temp.banned(b, pg_temp.play(a, b), 4);
    select * into x from acts where id = ban;
    own := (x.payload ->> 'until')::timestamptz;
    ap := (pg_temp.appeal(b, ban) ->> 'appeal')::uuid;
    select balance into paid from wallets where account = pg_temp.owner(b);
    got := close_appeal(ap, verdict);
    if got ->> 'verdict' is distinct from verdict or got ->> 'staff' is distinct from 'db-boss' then raise exception 'close_appeal % answered %', verdict, got; end if;
    want := case verdict when 'upheld' then own when 'reduced' then x.created_at + interval '48 hours' when 'increased' then own + interval '48 hours' end;
    if banned_until(b) is distinct from want then raise exception 'after % banned_until is % and not %', verdict, banned_until(b), want; end if;
    if verdict = 'overturned' and (select balance from wallets where account = pg_temp.owner(b)) is distinct from paid + 50 then raise exception 'an overturned appeal was not refunded'; end if;
    if warn_points(b) is distinct from 6 then raise exception 'after % the bar holds % points, not 6', verdict, warn_points(b); end if;
    r := pg_temp.strike(b, 'severe');
    if (select payload ->> 'days' from acts where id = (r ->> 'ban')::uuid) is distinct from '1' then
      raise exception 'after a play''s ban was %, the next ladder ban is % days, not 1', verdict, (select payload ->> 'days' from acts where id = (r ->> 'ban')::uuid);
    end if;
  end loop;
end $$;

-- ---- The budget is as it was ----
do $$
declare a uuid := pg_temp.fresh('Db Bud A'); b uuid := pg_temp.fresh('Db Bud B'); ban uuid;
begin
  ban := pg_temp.banned(b, pg_temp.play(a, b), 3);
  update settings set value = jsonb_set(value, '{judgmentsPerDay}', '1') where key = 'modBots';
  -- One a day, and this file has filed more than one.
  if pg_temp.appeal_refusal(b, ban) is distinct from '55000 the Mods have heard all the appeals they will today; appeals open again after midnight UTC' then
    raise exception 'with no judgments left today: %', pg_temp.appeal_refusal(b, ban);
  end if;
end $$;
