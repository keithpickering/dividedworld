-- The Banlist entry of a play's ban (supabase/migrations/0509_play_ban_entries.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 5), beside the plan's 0509-play-ban-entries.acceptance.sql, which holds
-- the owed row, the heads of a loss and a tie, the pending row, the post and a ladder ban's head. This file holds what that one leaves open:
--   * `{banned}` in the model's line is filled, after the line is cut to 280, for a ladder ban and a play's ban;
--   * the sums, a model line that is blank, a card a reseed changed, copy the instance lacks, the tick's grace;
--   * the ruling of a play's ban's appeal is posted under its entry, and a ban that owed none posts no ruling;
--   * no API role runs any of it.
-- The cards and characters are this file's own (pb..., Pb ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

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
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'pb-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'pb-boss', 'name', 'Pb Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'pb-mod', 'name', 'Pb Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('pb-mod'))));
  update settings set value = value || jsonb_build_object('banlistThreadTitle', 'Season {season}: Banlist', 'banlistEntry', 'LADDER {character}|{days}| [url={post}]The post.[/url]',
    'banlistDuelLost', 'LOST {character}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]',
    'banlistDuelTied', 'TIED {character}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]') where key = 'copy';
end $$;

create function pg_temp.card() returns void language sql as $$
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('pbduel', 'Pb Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}')
  on conflict (key) do update set duel = excluded.duel, name = excluded.name $$;
create function pg_temp.fresh(nm text) returns uuid language plpgsql as $$
declare a uuid := tests.account(replace(lower(nm), ' ', '-'));
begin
  insert into wallets (account, balance) values (a, 600);
  return tests.character(a, nm);
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
create function pg_temp.play(a uuid, b uuid) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Pb duel'); post uuid;
begin
  post := tests.post(b, t, 'Played from here.');
  return tests.act(a, 'card', t, jsonb_build_object('card', 'pbduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'x', 'ends', now() + interval '1 day'), post);
end $$;
create function pg_temp.url(play uuid) returns text language sql as $$
  select '/t/' || p.thread::text || '#post-' || p.seq::text from acts k join acts p on p.id = k.target_act_id where k.id = play $$;
-- b's ban, from a fresh pair's play.
create function pg_temp.banned(nm text, caster_amount integer default 250, target_amount integer default 100) returns uuid language plpgsql as $$
declare a uuid := pg_temp.fresh(nm || ' A'); b uuid := pg_temp.fresh(nm || ' B');
begin
  perform pg_temp.card();
  return (play_ban(b, pg_temp.play(a, b), 3, caster_amount, target_amount) ->> 'ban')::uuid;
end $$;
create function pg_temp.body(about uuid) returns text language sql as $$
  select a.payload ->> 'body' from outcome_posts o join acts a on a.id = o.post_act where o.about_act = about $$;
create function pg_temp.appealed(ban uuid) returns uuid language plpgsql as $$
declare c uuid; got jsonb;
begin
  select (a.payload ->> 'character')::uuid into c from acts a where a.id = ban;
  perform tests.become(pg_temp.owner(c));
  got := open_appeal(c, ban, 'I did nothing wrong.');
  perform tests.unbecome();
  return (got ->> 'appeal')::uuid;
end $$;

-- ---- A play's ban laid with no one to hear an appeal owes no entry, and a later ruling posts nothing and no error ----
create temporary table pb_early (ban uuid);
do $$
declare ban uuid;
begin
  ban := pg_temp.banned('Pb Early');
  perform pg_temp.expect(appeal_hearer(ban) is null and not exists (select 1 from bans_owed o where o.ban_act = ban), 'a ban with no hearer owes an entry');
  insert into pb_early values (ban);
end $$;

do $$ begin perform pg_temp.world(); end $$;

do $$
declare ban uuid := (select e.ban from pb_early e); ruling uuid;
begin
  ruling := (close_appeal(pg_temp.appealed(ban), 'upheld') ->> 'ruling_act')::uuid;
  perform pg_temp.expect(ruling is not null, 'the appeal was not ruled on');
  perform pg_temp.expect(not exists (select 1 from outcome_posts o where o.about_act in (ban, ruling)), 'a ban that owed no entry has an outcome post');
end $$;

-- ---- {banned} in the model's line is filled, after the cut to 280 ----
do $$
declare
  c uuid := pg_temp.fresh('Pb Lad'); post uuid := tests.post(c, tests.thread('Pb ladder'), 'Filled the bar.'); ban uuid;
begin
  ban := (infract(c, 'severe', post, 'pb-mod') ->> 'ban')::uuid;
  perform post_ban_entry(ban, 'Goodbye, {banned}.', 'model');
  perform pg_temp.expect(right(pg_temp.body(ban), 18) = E'\n\nGoodbye, Pb Lad.', format('a ladder ban''s entry reads %s', pg_temp.body(ban)));
end $$;
do $$
declare ban uuid := pg_temp.banned('Pb Fill'); line text := repeat('x', 272) || '{banned}';
begin
  perform pg_temp.expect(length(line) = 280, 'setup: a line of 280');
  perform post_ban_entry(ban, line, 'model');
  perform pg_temp.expect(pg_temp.body(ban) = ban_entry_head(ban) || E'\n\n' || repeat('x', 272) || 'Pb Fill B', format('a play''s ban entry reads %s', pg_temp.body(ban)));
end $$;

-- ---- The sums, from the banned character's side ----
do $$
declare ban uuid; other uuid; head text; play uuid; row jsonb;
begin
  ban := pg_temp.banned('Pb Sum', -5, -40);
  select a.payload ->> 'play_act' into play from acts a where a.id = ban;
  head := ban_entry_head(ban);
  perform pg_temp.expect(head = 'LOST Pb Sum B|Pb Duel|Pb Sum A|-0.40|-0.05| [url=' || pg_temp.url(play) || ']The post.[/url]', format('the head is %s', head));
  -- Laid in a statement of its own: ban_entry_head is stable, so it would not see a ban its own argument laid.
  other := pg_temp.banned('Pb Big', 1234567, 0);
  head := ban_entry_head(other);
  perform pg_temp.expect(head like 'LOST Pb Big B|Pb Duel|Pb Big A|0.00|12345.67| %', format('the head is %s', head));
  other := pg_temp.banned('Pb Small', 2000, 120);
  head := ban_entry_head(other);
  perform pg_temp.expect(head like 'LOST Pb Small B|Pb Duel|Pb Small A|1.20|20.00| %', format('the head is %s', head));
  select to_jsonb(p) into row from pending_ban_entries(50) p where p.ban_act = ban;
  perform pg_temp.expect(row -> 'duel' = jsonb_build_object('card', 'Pb Duel', 'against', 'Pb Sum A', 'amount', -40, 'against_amount', -5, 'tied', false), format('the pending duel is %s', row -> 'duel'));
  perform pg_temp.expect(row ->> 'thread' = (select thread::text from acts where id = (row ->> 'post_act')::uuid) and row ->> 'post_act' = (select target_act_id::text from acts where id = play), format('the pending row is %s', row));
end $$;

-- ---- A blank model line is stock: the head alone, never a stock line ----
do $$
declare ban uuid := pg_temp.banned('Pb Blank'); got jsonb;
begin
  got := post_ban_entry(ban, E' \n ', 'model');
  perform pg_temp.expect((got ->> 'posted')::boolean, format('it answers %s', got));
  perform pg_temp.expect(pg_temp.body(ban) = ban_entry_head(ban), format('the entry reads %s', pg_temp.body(ban)));
  perform pg_temp.expect((select o.source from outcome_posts o where o.about_act = ban) = 'stock', 'a blank line is recorded as the model''s');
end $$;

-- ---- A card whose duel a reseed has dropped, and a card gone from the catalog, still give a head and a pending row ----
do $$
declare ban uuid := pg_temp.banned('Pb Gone');
begin
  update card_kinds set duel = null where key = 'pbduel';
  perform pg_temp.expect(ban_entry_head(ban) like 'LOST Pb Gone B|Pb Duel|%', format('with no duel the head is %s', ban_entry_head(ban)));
  perform pg_temp.expect((select p.duel ->> 'card' from pending_ban_entries(50) p where p.ban_act = ban) = 'Pb Duel', 'with no duel the pending row is gone');
  delete from card_kinds where key = 'pbduel';
  perform pg_temp.expect(ban_entry_head(ban) like 'LOST Pb Gone B|pbduel|%', format('with no card the head is %s', ban_entry_head(ban)));
  perform pg_temp.expect((select p.duel ->> 'card' from pending_ban_entries(50) p where p.ban_act = ban) = 'pbduel', 'with no card the pending row is gone');
end $$;

-- ---- Copy the instance lacks: the refusal names the key that applies, nothing is posted, the ban stands ----
do $$
declare
  missing text; ban uuid; got jsonb; err text; kept jsonb; tie boolean;
begin
  foreach missing in array array['banlistDuelTied', 'banlistDuelLost', 'banlistThreadTitle'] loop
    tie := missing = 'banlistDuelTied';
    ban := pg_temp.banned('Pb No ' || missing, 100, case when tie then 100 else 50 end);
    select value into kept from settings where key = 'copy';
    update settings set value = value - missing where key = 'copy';
    got := post_ban_entry(ban, 'Gone.', 'model');
    update settings set value = kept where key = 'copy';
    select o.error into err from outcome_posts o where o.about_act = ban and o.post_act is null;
    perform pg_temp.expect(got ->> 'posted' = 'false' and err like '%copy.' || missing || ';%', format('without %s it answers %s and records %s', missing, got, err));
    perform pg_temp.expect(banned_until((select (a.payload ->> 'character')::uuid from acts a where a.id = ban)) is not null, 'the ban does not stand');
  end loop;
end $$;

-- ---- The ruling of a play's ban's appeal is posted under its entry, which the ruling posts from stock where it is still owed ----
do $$
declare
  ban uuid; posted boolean; ruling uuid; entry uuid; said text; head text;
begin
  foreach posted in array array[false, true] loop
    ban := pg_temp.banned('Pb Appeal ' || posted);
    head := ban_entry_head(ban);
    if posted then perform post_ban_entry(ban, 'The card spoke.', 'model'); end if;
    ruling := (close_appeal(pg_temp.appealed(ban), 'upheld') ->> 'ruling_act')::uuid;
    select o.post_act into entry from outcome_posts o where o.about_act = ban and o.kind = 'banned';
    perform pg_temp.expect(entry is not null, format('the entry is not posted (posted first: %s)', posted));
    perform pg_temp.expect(pg_temp.body(ban) = head || case when posted then E'\n\nThe card spoke.' else '' end, format('the entry reads %s', pg_temp.body(ban)));
    said := pg_temp.body(ruling);
    perform pg_temp.expect(said like '[quote=' || entry || ']%' and said like '%Pb Appeal ' || posted || ' B down.', format('the ruling reads %s', said));
    perform pg_temp.expect((select a.thread from acts a join outcome_posts o on o.post_act = a.id where o.about_act = ruling) = (select a.thread from acts a where a.id = entry), 'the ruling is not beside its entry');
  end loop;
end $$;

-- ---- The tick past the grace posts the head alone ----
do $$
declare ban uuid := pg_temp.banned('Pb Tick'); got jsonb;
begin
  update bans_owed_open set at = now() - interval '1 day' where ban_act = ban;
  got := system_tick();
  perform pg_temp.expect(pg_temp.body(ban) = ban_entry_head(ban), format('after %s the entry reads %s', got, pg_temp.body(ban)));
end $$;

-- ---- No API role runs any of it; the staff run's three stay the service role's ----
do $$
declare f text; r text; want boolean;
begin
  foreach f in array array['play_ban(uuid,uuid,integer,integer,integer)', 'ban_duel(jsonb)', 'ban_entry_head(uuid)', 'pending_ban_entries(integer)', 'post_ban_entry(uuid,text,text)'] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      want := r = 'service_role' and f ~ '^(ban_entry_head|pending_ban_entries|post_ban_entry)';
      perform pg_temp.expect(has_function_privilege(r, f, 'execute') = want, format('%s may run %s: %s', r, f, not want));
    end loop;
  end loop;
end $$;
