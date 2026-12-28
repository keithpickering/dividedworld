-- The appeal of a play's ban (supabase/migrations/0508_play_ban_appeals.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 4), beside the plan's 0508-play-ban-appeals.acceptance.sql, which holds
-- the details, the hearer, the rulings, the bar and the ladder, and spin_answer_place from the target's side. This file holds what that one leaves open:
--   * my_appeals.post_seq and moves_log's params.post answer the post a play was played from, for the caster's ban and the target's;
--   * a ladder ban's, an infraction's and a group move's are what they were ([holds]);
--   * a visitor and a signed-in player both read moves_log with a play's ban's ruling in it;
--   * the details have the Spec's keys and no other, spin_answer_place answers the caster's ban too, and a card gone from the catalog is named by its key.
-- The cards and characters are this file's own (pa..., Pa ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.fresh(nm text) returns uuid language plpgsql as $$
declare a uuid := tests.account(replace(lower(nm), ' ', '-'));
begin
  insert into wallets (account, balance) values (a, 600);
  return tests.character(a, nm);
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
create function pg_temp.play(a uuid, b uuid) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Pa duel'); post uuid;
begin
  perform tests.post(b, t, 'Said first.');
  post := tests.post(b, t, 'Played from here.');
  return tests.act(a, 'card', t, jsonb_build_object('card', 'paduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'x', 'ends', now() + interval '1 day'), post);
end $$;
create function pg_temp.seq_of_played(play uuid) returns integer language sql as $$ select p.seq from acts k join acts p on p.id = k.target_act_id where k.id = play $$;
create function pg_temp.opened(c uuid, punishment uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(pg_temp.owner(c));
  got := open_appeal(c, punishment, 'I did nothing wrong.');
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.mine(c uuid, appeal uuid) returns integer language plpgsql as $$
declare got integer; n integer;
begin
  perform tests.become(pg_temp.owner(c));
  select count(*), max(m.post_seq) into n, got from my_appeals m where m.appeal = mine.appeal;
  perform tests.unbecome();
  if n <> 1 then raise exception 'my_appeals has % rows for the appeal', n; end if;
  return got;
end $$;
-- The ruling's line of the log, as a role reads it: a visitor (null) or the player.
create function pg_temp.logged(c uuid, ruling uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  if c is null then
    set local role anon;
  else
    perform tests.become(pg_temp.owner(c));
  end if;
  select l.params into got from moves_log l where l.id = ruling;
  if c is null then reset role; else perform tests.unbecome(); end if;
  if got is null then raise exception 'moves_log has no row for the ruling'; end if;
  return got;
end $$;
create function pg_temp.ruled(appeal uuid) returns uuid language plpgsql as $$
begin
  return (close_appeal(appeal, 'upheld') ->> 'ruling_act')::uuid;
end $$;

do $$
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
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'pa-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'pa-boss', 'name', 'Pa Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'pa-mod', 'name', 'Pa Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('pa-mod'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'conferGroup', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'), 'derived', jsonb_build_array('groupName'))))));
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('paduel', 'Pa Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
  insert into group_kinds (key, name, color, source, tone) values ('paTrial', 'Pa Trial', '#d2691e', 'conferred', 'punishment');
end $$;

-- ---- A play's ban: the post the play was played from, from either side's ban ----
do $$
declare
  a uuid := pg_temp.fresh('Pa Caster'); b uuid := pg_temp.fresh('Pa Target'); play uuid := pg_temp.play(a, b); want integer; c uuid; ban uuid; ap uuid; ruling uuid; o jsonb; side text;
begin
  want := pg_temp.seq_of_played(play);
  perform pg_temp.expect(want = 2, 'setup: the play is on the second post of its thread');
  foreach side in array array['target', 'caster'] loop
    c := case side when 'target' then b else a end;
    ban := (play_ban(c, play, 3, 100, 250) ->> 'ban')::uuid;
    ap := (pg_temp.opened(c, ban) ->> 'appeal')::uuid;
    perform pg_temp.expect(pg_temp.mine(c, ap) is not distinct from want, format('my_appeals.post_seq of the %s''s play ban is %s, not %s', side, pg_temp.mine(c, ap), want));
    o := spin_answer_place(ap);
    perform pg_temp.expect((o #>> '{on,seq}')::integer is not distinct from want, format('spin_answer_place of the %s''s play ban answers on as %s', side, o -> 'on'));
    ruling := pg_temp.ruled(ap);
    perform pg_temp.expect((pg_temp.logged(c, ruling) ->> 'post')::integer is not distinct from want, format('a player''s moves_log of the %s''s play ban says post %s', side, pg_temp.logged(c, ruling) -> 'post'));
    perform pg_temp.expect((pg_temp.logged(null, ruling) ->> 'post')::integer is not distinct from want, format('a visitor''s moves_log of the %s''s play ban says post %s', side, pg_temp.logged(null, ruling) -> 'post'));
  end loop;
end $$;

-- ---- The details are the Spec's keys alone, and a card gone from the catalog is named by its key ----
do $$
declare
  a uuid := pg_temp.fresh('Pa Keys A'); b uuid := pg_temp.fresh('Pa Keys B'); play uuid := pg_temp.play(a, b); d jsonb; keys text;
  spec constant text := 'against,against_amount,amount,card,days,filed_at,kind,tied,until';
begin
  d := pg_temp.opened(b, (play_ban(b, play, 3, 100, 250) ->> 'ban')::uuid) -> 'details';
  keys := (select string_agg(k, ',' order by k collate "C") from jsonb_object_keys(d) k);
  perform pg_temp.expect(keys = spec, format('the details of a play''s ban have the keys %s', keys));
  -- The other side's ban, filed once the card has left the catalog (the play still names it by its key).
  keys := (play_ban(a, play, 3, 100, 250) ->> 'ban');
  delete from card_kinds where key = 'paduel';
  d := pg_temp.opened(a, keys::uuid) -> 'details';
  perform pg_temp.expect(d ->> 'card' = 'paduel', format('a card gone from the catalog is named %s', d ->> 'card'));
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('paduel', 'Pa Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
end $$;

-- ---- [holds] A ladder ban, an infraction and a group move answer as they did ----
do $$
declare
  a uuid := pg_temp.fresh('Pa Hold A'); b uuid := pg_temp.fresh('Pa Hold B'); c uuid := pg_temp.fresh('Pa Hold C'); t uuid := tests.thread('Pa holds'); post uuid; want integer; got jsonb; ap uuid; ruling uuid; m uuid;
begin
  -- A ladder ban.
  perform tests.post(a, t, 'Before.');
  post := tests.post(a, t, 'Struck.');
  want := (select seq from acts where id = post);
  got := infract(a, 'severe', post, 'pa-mod');
  ap := (pg_temp.opened(a, (got ->> 'ban')::uuid) ->> 'appeal')::uuid;
  perform pg_temp.expect(pg_temp.mine(a, ap) is not distinct from want, format('a ladder ban''s my_appeals.post_seq is %s', pg_temp.mine(a, ap)));
  ruling := pg_temp.ruled(ap);
  perform pg_temp.expect((pg_temp.logged(null, ruling) ->> 'post')::integer is not distinct from want, format('a ladder ban''s moves_log says %s', pg_temp.logged(null, ruling)));
  -- An infraction.
  post := tests.post(b, t, 'Struck too.');
  want := (select seq from acts where id = post);
  got := infract(b, 'minor', post, 'pa-mod');
  ap := (pg_temp.opened(b, (got ->> 'infraction')::uuid) ->> 'appeal')::uuid;
  perform pg_temp.expect(pg_temp.mine(b, ap) is not distinct from want, format('an infraction''s my_appeals.post_seq is %s', pg_temp.mine(b, ap)));
  ruling := pg_temp.ruled(ap);
  perform pg_temp.expect((pg_temp.logged(null, ruling) ->> 'post')::integer is not distinct from want, format('an infraction''s moves_log says %s', pg_temp.logged(null, ruling)));
  -- A group move.
  perform set_config('kayfabb.staff_writer', 'on', true);
  m := tests.act((select id from characters where staff = 'pa-boss'), 'move', (select (value #>> '{}')::uuid from settings where key = 'systemAnnouncements'),
    jsonb_build_object('kind', 'conferGroup', 'body', 'Moved.', 'params', jsonb_build_object('character', c, 'group', 'paTrial'), 'expires_at', now() + interval '4 days'));
  perform set_config('kayfabb.staff_writer', '', true);
  ap := (pg_temp.opened(c, m) ->> 'appeal')::uuid;
  perform pg_temp.expect(pg_temp.mine(c, ap) is null, format('a group move''s my_appeals.post_seq is %s', pg_temp.mine(c, ap)));
  ruling := pg_temp.ruled(ap);
  got := pg_temp.logged(null, ruling);
  perform pg_temp.expect(got -> 'post' = 'null'::jsonb and got ->> 'punishment' = 'move' and got ->> 'group' = 'paTrial', format('a group move''s moves_log says %s', got));
end $$;
