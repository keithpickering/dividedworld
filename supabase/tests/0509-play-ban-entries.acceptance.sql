-- Loser leaves town, Task 5: the Banlist entry of a play's ban (supabase/migrations/0509_play_ban_entries.sql).
-- play_ban owes the entry to whoever hears the ban's appeal; the head is the instance's copy for a loss or a tie, from the banned character's side; pending_ban_entries lists it with a
-- `duel`; post_ban_entry posts the head (and the model's line under it, never a stock line) in the season's Banlist, quoting nothing, once.
--
-- Not decided by the Spec, so not asserted: whether pending_ban_entries' duel names the card by key or by name, and the other side by name or by id (either is taken); what separates
-- the head from the model's line beyond white space; what post_ban_entry does where the copy is missing.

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
create function pg_temp.body(about uuid) returns text language sql as $$
  select a.payload ->> 'body' from outcome_posts o join acts a on a.id = o.post_act where o.about_act = about $$;
create function pg_temp.url(play uuid) returns text language sql as $$
  select '/t/' || p.thread::text || '#post-' || p.seq::text from acts k join acts p on p.id = k.target_act_id where k.id = play $$;

-- ---- With no one to hear an appeal, the ban stands and owes no entry ----
do $$
declare
  a uuid; b uuid; ban uuid;
begin
  insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
    on conflict (key) do update set value = excluded.value;
  perform pg_temp.duel_card('dbx', 'Dbx Duel');
  a := tests.character(tests.account('db-none-a'), 'Db None A'); b := tests.character(tests.account('db-none-b'), 'Db None B');
  ban := pg_temp.banned(b, pg_temp.duel('dbx', a, b, now() + interval '1 hour', now() + interval '25 hours'), 3);
  if appeal_hearer(ban) is not null then raise exception 'setup: there is a hearer before any staff: %', appeal_hearer(ban); end if;
  if exists (select 1 from bans_owed where ban_act = ban) then raise exception 'a ban with no one to write its entry owes one'; end if;
  if banned_until(b) is null then raise exception 'the ban does not stand'; end if;
end $$;

do $$ begin perform pg_temp.world(); end $$;

-- ---- The entry owed, its head, the pending list and the post ----
do $$
declare
  a uuid := pg_temp.fresh('Db Ent A'); b uuid := pg_temp.fresh('Db Ent B');
  play uuid; bban uuid; aban uuid; x acts%rowtype; o record; row jsonb; duel jsonb; head text; got jsonb; body text; boss uuid; banlist uuid; rest text;
begin
  play := pg_temp.play(a, b);
  bban := pg_temp.banned(b, play, 3, 250, -40);
  select * into x from acts where id = bban;
  select * into o from bans_owed where ban_act = bban;
  if not found then raise exception 'a play''s ban owes no entry'; end if;
  if o.staff is distinct from appeal_hearer(bban) or o.staff is distinct from 'db-boss' or o.season is distinct from (x.payload ->> 'season')::int then
    raise exception 'the owed entry is by % in season %', o.staff, o.season;
  end if;

  head := ban_entry_head(bban);
  if head is distinct from 'LOST Db Ent B|3|Dbx Duel|Db Ent A|-0.40|2.50| [url=' || pg_temp.url(play) || ']The post.[/url]' then raise exception 'the head of a lost ban is %', head; end if;

  select to_jsonb(p) into row from pending_ban_entries(50) p where p.ban_act = bban;
  if row is null then raise exception 'pending_ban_entries does not list a play''s ban'; end if;
  duel := row -> 'duel';
  if duel is null or not coalesce(duel ->> 'card' in ('Dbx Duel', 'dbx'), false) or not coalesce(duel ->> 'against' in ('Db Ent A', a::text), false)
     or duel -> 'amount' is distinct from '-40'::jsonb or duel -> 'against_amount' is distinct from '250'::jsonb or duel -> 'tied' is distinct from 'false'::jsonb then
    raise exception 'the pending entry''s duel is %', duel;
  end if;
  if row ->> 'rule' is not null or row ->> 'post_act' is distinct from (select target_act_id from acts where id = play)::text or row ->> 'banned' is distinct from 'Db Ent B'
     or row ->> 'staff' is distinct from 'db-boss' or row -> 'days' is distinct from '3'::jsonb then
    raise exception 'the pending entry is %', row;
  end if;

  got := post_ban_entry(bban, 'The card has spoken.', 'model');
  if got -> 'posted' is distinct from 'true'::jsonb then raise exception 'post_ban_entry did not post: %', got; end if;
  body := pg_temp.body(bban);
  boss := (select id from characters where staff = 'db-boss');
  banlist := (select s.banlist_thread from seasons s where s.number = o.season order by s.id desc limit 1);
  if banlist is null or (select a.thread from acts a where a.id = (got ->> 'post')::uuid) is distinct from banlist then raise exception 'the entry is not in the season''s Banlist'; end if;
  if (select c.character from acts c where c.id = (got ->> 'post')::uuid) is distinct from boss then raise exception 'the entry is not by the staff member who owes it'; end if;
  if body is null or left(body, length(head)) is distinct from head or right(body, length('The card has spoken.')) is distinct from 'The card has spoken.' then raise exception 'the entry reads %', body; end if;
  rest := substr(body, length(head) + 1, length(body) - length(head) - length('The card has spoken.'));
  if rest is distinct from '' and btrim(rest, E' \n\r\t') is distinct from '' then raise exception 'the entry holds more than the head and the line: %', body; end if;
  if rest = '' then raise exception 'the line is not under the head: %', body; end if;
  if strpos(body, '[quote') > 0 then raise exception 'the entry quotes a post: %', body; end if;

  got := post_ban_entry(bban, 'A second line.', 'model');
  if got -> 'existing' is distinct from 'true'::jsonb or got -> 'posted' is distinct from 'false'::jsonb then raise exception 'a second call answers %', got; end if;
  if (select count(*) from acts p where p.kind = 'post' and p.thread = banlist and p.character = boss) is distinct from 1::bigint then raise exception 'a second call posted again'; end if;

  -- The caster's side, stock: the head alone.
  aban := pg_temp.banned(a, pg_temp.play(a, b), 5, 0, 120);
  head := ban_entry_head(aban);
  if head is distinct from 'LOST Db Ent A|5|Dbx Duel|Db Ent B|0.00|1.20| [url=' || pg_temp.url((select (payload ->> 'play_act')::uuid from acts where id = aban)) || ']The post.[/url]' then
    raise exception 'the head of the caster''s ban is %', head;
  end if;
  got := post_ban_entry(aban, null, 'stock');
  if got -> 'posted' is distinct from 'true'::jsonb then raise exception 'a stock entry was not posted: %', got; end if;
  if btrim(pg_temp.body(aban), E' \n\r\t') is distinct from head then raise exception 'a stock entry is not the head alone: %', pg_temp.body(aban); end if;
end $$;

-- ---- A tie bans both, with an entry each ----
do $$
declare
  a uuid := pg_temp.fresh('Db Tie A'); b uuid := pg_temp.fresh('Db Tie B'); play uuid := pg_temp.play(a, b); aban uuid; bban uuid; got1 jsonb; got2 jsonb;
begin
  aban := pg_temp.banned(a, play, 3, 100, 100);
  bban := pg_temp.banned(b, play, 3, 100, 100);
  if ban_entry_head(bban) is distinct from 'TIED Db Tie B|3|Dbx Duel|Db Tie A|1.00|1.00| [url=' || pg_temp.url(play) || ']The post.[/url]'
     or ban_entry_head(aban) is distinct from 'TIED Db Tie A|3|Dbx Duel|Db Tie B|1.00|1.00| [url=' || pg_temp.url(play) || ']The post.[/url]' then
    raise exception 'the heads of a tie are % and %', ban_entry_head(aban), ban_entry_head(bban);
  end if;
  got1 := post_ban_entry(aban, null, 'stock');
  got2 := post_ban_entry(bban, null, 'stock');
  if got1 -> 'posted' is distinct from 'true'::jsonb or got2 -> 'posted' is distinct from 'true'::jsonb or got1 ->> 'post' is not distinct from got2 ->> 'post' then
    raise exception 'a tie does not post two entries: % and %', got1, got2;
  end if;
end $$;

-- ---- [holds] A ladder ban's head and pending row are as they were ----
do $$
declare
  c uuid := pg_temp.fresh('Db Lad C'); post uuid; ban uuid; head text; row jsonb; seq int; thread uuid;
begin
  thread := tests.thread('Db ladder');
  post := tests.post(c, thread, 'Filled the bar.');
  ban := (infract(c, 'severe', post, 'db-mod') ->> 'ban')::uuid;
  head := ban_entry_head(ban);
  select a.seq into seq from acts a where a.id = post;
  if head is null or head is distinct from 'LADDER Db Lad C|1|' || coalesce(punishment_words((select (payload ->> 'infraction_act')::uuid from acts where id = ban)), '') || '| [url=/t/' || thread || '#post-' || seq || ']The post.[/url]' then
    raise exception 'a ladder ban''s head is %', head;
  end if;
  select to_jsonb(p) into row from pending_ban_entries(50) p where p.ban_act = ban;
  if row is null then raise exception 'a ladder ban is not pending'; end if;
  if not row ? 'duel' or row ->> 'duel' is not null then raise exception 'a ladder ban''s pending row has duel %', row -> 'duel'; end if;
  if row ->> 'post_act' is distinct from post::text then raise exception 'a ladder ban''s post_act changed: %', row; end if;
end $$;
