-- An old Act answers to the player who made it (0519; docs/plans/2026-12-21-the-pound-plan.md, Task 4). The laid test (0517-who-answers.acceptance.sql) covers a few of the reads; this one covers each with the player
-- before a move and the player after it. In each part a mask M is A's and then B's, moved by move_mask; A's Acts are written before the move. An Act the game writes here is dated now(), the transaction's start, and
-- a move is dated after it (clock_timestamp()), so "before the move" holds for every Act made earlier in the file; an Act "after the move" is dated by hand.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

-- What a player's own call answers, as that player.
create function pg_temp.as_player(who uuid, stmt text) returns text language plpgsql as $$
declare why text;
begin
  perform tests.become(who);
  why := pg_temp.refusal(stmt);
  perform tests.unbecome();
  return why;
end $$;

create function pg_temp.alerts_of(who uuid, k text, s text default null) returns bigint language sql security definer as $$
  select count(*) from alerts a where a.account = who and a.kind = k and a.sub is not distinct from coalesce(s, a.sub) $$;
create function pg_temp.pokes(who uuid) returns bigint language sql security definer as $$ select count(*) from broadcasts_due b where b.event = 'self' and b.topic = 'account:' || who $$;
create function pg_temp.quiet() returns void language sql security definer as $$ delete from broadcasts_due where true; delete from alerts where true; $$;

create temp table wo_who (name text primary key, id uuid not null);
create function pg_temp.who(n text) returns uuid language sql as $$ select id from wo_who where name = n $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare a uuid := tests.account('wo-' || label);
begin
  insert into wallets (account, balance) values (a, 500) on conflict (account) do update set balance = 500;
  return a;
end $$;
-- A character of an account with its own wallet: `ch('a', 'M')`.
create function pg_temp.mask(owner uuid, name text) returns uuid language sql as $$ select tests.character(owner, 'Wo ' || name, 'alpha', now() - interval '10 days') $$;

-- ---- The world: the staff (a Boss, a bribe Mod, a quiz Mod) and the settings, seeded through seed_instance ----
do $$
declare seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'ruleSet', jsonb_build_array('On {board}: {rule}.'),
        'visitArrived', jsonb_build_array('{mod} is looking at this post under {rule}.'), 'visitFiled', jsonb_build_array('{mod} filed this post under {rule}.'),
        'appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'), 'reportDismissed', jsonb_build_array('{mod} dismisses {reporter} with a sigh.')),
      'systemMoveWords', jsonb_build_object('setRule', 'a rule')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'wo-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'wo-boss', 'name', 'Wo Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'wo-m1', 'name', 'Wo Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'quiz', 'questions', 2),
          'quiz', jsonb_build_array(
            jsonb_build_object('question', 'Which is the oldest?', 'choices', jsonb_build_array('Moss', 'Stone', 'Dust'), 'answer', 'Stone'),
            jsonb_build_object('question', 'Which is the loudest?', 'choices', jsonb_build_array('Drum', 'Mouse'), 'answer', 'Drum')))),
      'firstStaff', jsonb_build_array('wo-m1'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'))));
  perform seed_instance(seed);
  insert into wo_who (name, id) values ('a', pg_temp.player('a')), ('b', pg_temp.player('b')), ('c', pg_temp.player('c')), ('adm', pg_temp.player('adm'));
  insert into admins (account) values (pg_temp.who('adm'));
  -- Each part makes masks of its own for the same three players.
  insert into settings (key, value) values ('charactersPerPlayer', '2000') on conflict (key) do update set value = excluded.value;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('wo-veil', 'Wo Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'totals', 1);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('wo-plain', 'Wo Plain', 'salty', 'common', 'cast', '{post}', null, 9);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, wraps) values ('wo-box', 'Wo Present', 'sweet', 'uncommon', 'cast', '{post}', null, 1, true, true);
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values ('wo-snare', 'Wo Snare', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}}', '{post}', null);
end $$;

-- ---- holder_at and conduct_author: at the moment of a move, either side of it, and a mask moved away and back ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Wo holder');
  cut timestamptz := now() - interval '2 days'; back timestamptz := now() - interval '1 day';
  m uuid := pg_temp.mask(a, 'H M'); w uuid := pg_temp.mask(a, 'H W');
  cause uuid; p uuid; q uuid; r uuid; e uuid; veil uuid; host uuid := pg_temp.mask(pg_temp.who('c'), 'H C'); staff uuid := (select id from characters where staff = 'wo-m1'); said uuid;
begin
  cause := tests.post(host, t, 'cause');
  perform move_mask(m, b, cause, cut);
  perform move_mask(w, b, cause, cut);
  perform move_mask(w, a, cause, back);
  if holder_at(m, cut - interval '1 microsecond') is distinct from a or holder_at(m, cut) is distinct from b then raise exception 'holder_at at the moment of a move'; end if;
  if holder_at(w, cut - interval '1 second') is distinct from a or holder_at(w, cut) is distinct from b or holder_at(w, back) is distinct from a or holder_at(w, now()) is distinct from a then raise exception 'holder_at of a mask moved away and back'; end if;
  if holder_at(staff, now()) is not null or holder_at(gen_random_uuid(), now()) is not null or holder_at(null, now()) is not null then raise exception 'holder_at of staff, an unknown and no character'; end if;

  p := tests.post(m, t, 'at the move', cut);
  q := tests.post(m, t, 'just before', cut - interval '1 microsecond');
  if conduct_author(p) is distinct from b or conduct_author(q) is distinct from a then raise exception 'conduct_author at the moment of a move'; end if;
  r := tests.post(w, t, 'while B had it', cut + interval '1 hour');
  if conduct_author(r) is distinct from b then raise exception 'conduct_author while B held a mask that came back'; end if;
  said := (write_staff_act('wo-m1', 'post', t, null, '{"body": "From the staff."}') ->> 'id')::uuid;
  if conduct_author(cause) is distinct from pg_temp.who('c') or said is null or conduct_author(said) is not null then raise exception 'conduct_author of a staff Act'; end if;

  insert into conduct_decisions (version_act, admin, outcome) values (q, adm, 'none'), (p, adm, 'none');
  if (select author_account from conduct_decisions where version_act = q) is distinct from a or (select author_account from conduct_decisions where version_act = p) is distinct from b then
    raise exception 'a decision''s author_account is not who wrote the version';
  end if;

  -- A totals veil on a post made while B held W keeps the totals from A, and one on A's later post from B.
  veil := tests.act(host, 'card', t, '{"card": "wo-veil", "message": "", "config": {}, "layer": 1}', r, cut + interval '2 hours');
  insert into post_veils (play, post, veil, author, ends_at) values (veil, r, 'totals', w, now() + interval '1 day');
  if totals_withheld(r, b) is distinct from false or totals_withheld(r, a) is distinct from true then raise exception 'totals_withheld on a post of a mask that came back'; end if;
  p := tests.post(m, t, 'B''s, veiled', cut);
  e := tests.act(host, 'card', t, '{"card": "wo-veil", "message": "", "config": {}, "layer": 1}', p, cut);
  insert into post_veils (play, post, veil, author, ends_at) values (e, p, 'totals', m, now() + interval '1 day');
  if totals_withheld(p, b) is distinct from false or totals_withheld(p, a) is distinct from true then raise exception 'totals_withheld at the moment of a move'; end if;
end $$;

-- ---- write_alert_to: one row and one broadcast, the same shape as write_alert's ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Wo alert');
  m uuid := pg_temp.mask(a, 'W M'); p uuid; said jsonb; other jsonb;
begin
  p := tests.post(m, t, 'x');
  perform pg_temp.quiet();
  perform write_alert_to(b, m, 'quote', null, p, a);
  said := (select x.payload from broadcasts_due x where x.topic = 'account:' || b and x.event = 'alert');
  if said is null or (select count(*) from alerts) is distinct from 1::bigint or said ->> 'id' is distinct from (select id::text from alerts) then raise exception 'one alert and its broadcast: %', said; end if;
  perform pg_temp.quiet();
  perform write_alert(m, 'quote', null, p, b);
  other := (select x.payload from broadcasts_due x where x.topic = 'account:' || a and x.event = 'alert');
  if (select array_agg(k order by k) from jsonb_object_keys(said) k) is distinct from (select array_agg(k order by k) from jsonb_object_keys(other) k)
     or (said - 'id' - 'at') is distinct from (other - 'id' - 'at') then raise exception 'write_alert''s broadcast differs from write_alert_to''s: % / %', said, other; end if;
  perform pg_temp.quiet();
  perform write_alert_to(null, m, 'quote', null, p, a);
  perform write_alert_to(a, m, 'quote', null, p, a);
  if exists (select 1 from alerts) or exists (select 1 from broadcasts_due where event = 'alert') then raise exception 'an alert for no account or for the actor'; end if;
end $$;

-- ---- A trap A set through M: it tells A when it springs after the move, and a veil it lands is A's cast; a quote by A's other mask strikes nobody ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Wo trap');
  m uuid := pg_temp.mask(a, 'T M'); own uuid := pg_temp.mask(a, 'T Own'); host uuid := pg_temp.mask(c, 'T Host'); other uuid := pg_temp.mask(c, 'T Other');
  p uuid; p2 uuid; set1 uuid; set2 uuid; said jsonb; spring uuid; laid uuid; v_cause uuid;
begin
  v_cause := tests.post(host, t, 'cause');
  p := tests.post(m, t, 'trapped one');
  p2 := tests.post(m, t, 'trapped two');
  insert into card_ledger (account, card, kind, price) values (a, 'wo-veil', 'bought', 0), (a, 'wo-veil', 'bought', 0);
  set1 := (set_card(a, 'wo-veil', m, p, '{}', 0) ->> 'id')::uuid;
  set2 := (set_card(a, 'wo-veil', m, p2, '{}', 0) ->> 'id')::uuid;
  perform move_mask(m, b, v_cause, clock_timestamp());

  perform pg_temp.quiet();
  perform tests.become(c);
  said := post(t, host, 'quoting it', p);
  perform tests.unbecome();
  spring := (said -> 'sprung' ->> 'id')::uuid;
  laid := (said -> 'sprung' -> 'struck' ->> 'id')::uuid;
  if spring is null or laid is null then raise exception 'the trap did not spring and land: %', said; end if;
  if (select count(*) from alerts where kind = 'trapSprang') is distinct from 1::bigint or pg_temp.alerts_of(a, 'trapSprang') is distinct from 1::bigint then raise exception 'trapSprang goes to A alone'; end if;
  if pg_temp.alerts_of(c, 'trapStruck') is distinct from 1::bigint then raise exception 'the quoter was not told the trap struck'; end if;
  if (select caster_account from post_veils where play = laid) is distinct from a then raise exception 'the veil a spring lands is A''s cast: %', (select caster_account from post_veils where play = laid); end if;
  if totals_withheld((said ->> 'id')::uuid, a) is distinct from false or totals_withheld((said ->> 'id')::uuid, b) is distinct from true then raise exception 'A does not see the totals it veiled'; end if;
  if play_payer(spring) is distinct from a or play_payer(laid) is distinct from a or play_payer(set1) is distinct from a then raise exception 'play_payer of a set, its spring and the card it lays'; end if;

  -- A quote by A's own other mask strikes nobody: A set it.
  perform pg_temp.quiet();
  perform tests.become(a);
  said := post(t, own, 'quoting my own trap', p2);
  perform tests.unbecome();
  if said -> 'sprung' is null then raise exception 'the second trap did not spring: %', said; end if;
  if pg_temp.alerts_of(a, 'trapStruck') is distinct from 0::bigint or pg_temp.alerts_of(b, 'trapStruck') is distinct from 0::bigint then raise exception 'A''s own quote told someone it struck'; end if;

  -- An admin ends the card the first spring laid: A (who paid) is told, B (who holds the mask now) is not told as the caster.
  perform pg_temp.quiet();
  perform tests.become(adm);
  perform reverse_card(laid);
  perform tests.unbecome();
  if pg_temp.alerts_of(a, 'cardEnded') is distinct from 1::bigint or (select count(*) from alerts where account = b and kind = 'cardEnded' and sub is null) is distinct from 0::bigint then
    raise exception 'the end of a sprung card: A % B %', pg_temp.alerts_of(a, 'cardEnded'), pg_temp.alerts_of(b, 'cardEnded');
  end if;
end $$;

-- ---- A cast's veil names its payer: land_rows runs before the `played` row is written, so it takes who holds the caster now ----
do $$
declare
  c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo cast veil');
  p uuid; played uuid;
begin
  p := tests.post(pg_temp.mask(pg_temp.who('a'), 'CV M'), t, 'veiled by a cast');
  insert into card_ledger (account, card, kind, price) values (c, 'wo-veil', 'bought', 0);
  played := (play_card(c, 'wo-veil', pg_temp.mask(c, 'CV Host'), p, '{}', 0, '') ->> 'id')::uuid;
  if (select caster_account from post_veils where play = played) is distinct from c then raise exception 'the veil a cast lands is its payer''s: %', (select caster_account from post_veils where play = played); end if;
  if totals_withheld(p, c) is distinct from false then raise exception 'the caster does not see the totals it veiled'; end if;
end $$;

-- ---- fire_hint: the hinted Act's maker ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Wo hint');
  m uuid := pg_temp.mask(a, 'F M'); p uuid;
begin
  p := tests.post(m, t, 'hint me');
  perform move_mask(m, b, p, clock_timestamp());
  perform pg_temp.quiet();
  if fire_hint(p, 'divisive') is distinct from true then raise exception 'the hint did not fire'; end if;
  if pg_temp.alerts_of(a, 'hint') is distinct from 1::bigint or pg_temp.alerts_of(b, 'hint') is distinct from 0::bigint then raise exception 'the hint goes to A'; end if;
  if fire_hint(p, 'divisive') is distinct from false or pg_temp.alerts_of(a, 'hint') is distinct from 1::bigint then raise exception 'a hint fires once'; end if;
end $$;

-- ---- A present A gave, opened after A's mask moved: the veil it lands is A's cast, and the gift's payer is A ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo present');
  m uuid := pg_temp.mask(a, 'G M'); host uuid := pg_temp.mask(c, 'G Host'); p uuid; box uuid; got jsonb; landed uuid;
begin
  p := tests.post(host, t, 'a present comes here');
  insert into card_ledger (account, card, kind, price) values (a, 'wo-box', 'bought', 0), (a, 'wo-veil', 'bought', 0);
  box := (play_card(a, 'wo-box', m, p, '{}', 0, '', 'post', null, null, null, null, '{}', null, 'wo-veil', '{}', 0) ->> 'id')::uuid;
  perform move_mask(m, b, p, clock_timestamp());
  perform pg_temp.quiet();
  perform open_gift(c, box);
  -- The open pokes the opener and the giver of then (A): B, who holds the giver's mask now, is not told a present was opened.
  if pg_temp.pokes(a) is distinct from 1::bigint or pg_temp.pokes(b) is distinct from 0::bigint or pg_temp.pokes(c) is distinct from 1::bigint then
    raise exception 'an open after the giver''s mask moved: A % B % C %', pg_temp.pokes(a), pg_temp.pokes(b), pg_temp.pokes(c);
  end if;
  select x.id into landed from acts x where x.kind = 'card' and x.payload ? 'opened' and x.target_act_id = p;
  if landed is null then raise exception 'the gift did not land'; end if;
  if play_payer(landed) is distinct from a then raise exception 'the payer of a card from a present is its giver'; end if;
  if (select caster_account from post_veils where play = landed) is distinct from a then raise exception 'the veil a present lands is A''s cast'; end if;
end $$;

-- ---- The money and the alerts of a failed written card: the payer ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo write refund');
  m uuid := pg_temp.mask(a, 'R M'); p uuid; play uuid; held bigint;
begin
  p := tests.post(pg_temp.mask(c, 'R Host'), t, 'written on');
  play := tests.act(m, 'card', t, '{"card": "wo-plain", "message": "", "config": {}, "layer": 1}', p);
  insert into card_ledger (account, card, kind, act, price) values (a, 'wo-plain', 'played', play, 0);
  insert into card_writes (play, post, version) values (play, p, p);
  perform move_mask(m, b, p, clock_timestamp());
  perform pg_temp.quiet();
  held := (select count(*) from card_ledger where account = a and card = 'wo-plain' and kind = 'returned');
  if (refund_card_write(play) ->> 'refunded')::boolean is distinct from true then raise exception 'not refunded'; end if;
  if pg_temp.alerts_of(a, 'cardEnded', 'refunded') is distinct from 1::bigint or pg_temp.alerts_of(b, 'cardEnded', 'refunded') is distinct from 0::bigint then raise exception 'the refunded alert goes to the payer'; end if;
  if (select count(*) from card_ledger where account = a and card = 'wo-plain' and kind = 'returned') is distinct from held + 1 then raise exception 'the card goes back to the payer'; end if;
end $$;

-- ---- reverse_card: A's play tells A once after the move, and a play on A's own other mask tells A once ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Wo reverse');
  m uuid := pg_temp.mask(a, 'V M'); own uuid := pg_temp.mask(a, 'V Own'); host uuid := pg_temp.mask(c, 'V Host');
  p uuid; mine uuid; play1 uuid; play2 uuid; back uuid; lock_set uuid; spring uuid; held uuid;
begin
  p := tests.post(host, t, 'C''s post');
  mine := tests.post(own, t, 'A''s other mask''s post');
  insert into card_ledger (account, card, kind, price) values (a, 'wo-plain', 'bought', 0), (a, 'wo-plain', 'bought', 0);
  play1 := (play_card(a, 'wo-plain', m, p, '{}', 0, '') ->> 'id')::uuid;
  play2 := (play_card(a, 'wo-plain', m, mine, '{}', 0, '') ->> 'id')::uuid;
  -- A lockout A's mask set and sprang: locks C.
  held := tests.post(m, t, 'A''s trapped post');
  lock_set := tests.act(m, 'set', t, '{}', held, now() - interval '1 hour');
  insert into face_down (play, account, card, post, thread, round, ends_at) values (lock_set, a, 'wo-snare', held, t, 1, now() + interval '3 days');
  spring := tests.act(m, 'spring', t, jsonb_build_object('set', lock_set::text, 'card', 'wo-snare', 'trigger', 'cast', 'did', 'lockedOut', 'locks', host::text, 'until', (now() + interval '1 day')::text), held);
  perform move_mask(m, b, p, clock_timestamp());

  perform tests.become(adm);
  perform pg_temp.quiet();
  perform reverse_card(play1);
  if pg_temp.alerts_of(a, 'cardEnded') is distinct from 1::bigint or pg_temp.alerts_of(c, 'cardEnded', 'onYours') is distinct from 1::bigint or pg_temp.alerts_of(b, 'cardEnded') is distinct from 0::bigint then
    raise exception 'a play of A''s ended after the move';
  end if;
  perform pg_temp.quiet();
  perform reverse_card(play2);
  if pg_temp.alerts_of(a, 'cardEnded') is distinct from 1::bigint or pg_temp.alerts_of(b, 'cardEnded') + pg_temp.alerts_of(c, 'cardEnded') is distinct from 0::bigint then raise exception 'a play on A''s own other mask tells A once: %', pg_temp.alerts_of(a, 'cardEnded'); end if;
  perform pg_temp.quiet();
  perform reverse_card(spring);
  if pg_temp.alerts_of(a, 'cardEnded') is distinct from 1::bigint or pg_temp.alerts_of(c, 'cardEnded', 'onYours') is distinct from 1::bigint or pg_temp.alerts_of(b, 'cardEnded') is distinct from 0::bigint then
    raise exception 'a lockout ended after the move';
  end if;
  perform tests.unbecome();
end $$;

-- ---- A card Act with no record of its payment (no write makes one) tells who held the mask when it was made ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Wo unpaid');
  m uuid := pg_temp.mask(a, 'Y M'); p uuid; play uuid; cut timestamptz := now() - interval '1 hour';
begin
  p := tests.post(pg_temp.mask(pg_temp.who('c'), 'Y Host'), t, 'x');
  play := tests.act(m, 'card', t, '{"card": "wo-plain", "message": "", "config": {}, "layer": 1}', p, cut - interval '1 hour');
  perform move_mask(m, b, p, cut);
  perform pg_temp.quiet();
  perform tests.become(adm);
  perform reverse_card(play);
  perform tests.unbecome();
  if pg_temp.alerts_of(a, 'cardEnded') is distinct from 1::bigint or pg_temp.alerts_of(b, 'cardEnded') is distinct from 0::bigint then raise exception 'the holder when the play was made: A % B %', pg_temp.alerts_of(a, 'cardEnded'), pg_temp.alerts_of(b, 'cardEnded'); end if;
end $$;

-- ---- Appeals, rulings and the pokes ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Wo appeals');
  m uuid; hit jsonb; ap uuid; closed jsonb; verdict text; punished uuid;
begin
  foreach verdict in array array['upheld', 'overturned', 'refunded'] loop
    m := pg_temp.mask(a, 'P ' || verdict);
    hit := infract(m, 'moderate', tests.post(m, t, 'bad ' || verdict), 'wo-m1');
    punished := (hit ->> 'infraction')::uuid;
    perform tests.become(a);
    ap := (open_appeal(m, punished, 'No.') ->> 'appeal')::uuid;
    perform tests.unbecome();
    perform move_mask(m, b, punished, clock_timestamp());
    perform pg_temp.quiet();
    if verdict = 'refunded' then
      perform refund_appeal(ap, 'failed');
      perform refund_appeal(ap, 'failed');
      if pg_temp.alerts_of(a, 'ruling', 'appealRefunded') is distinct from 1::bigint or pg_temp.alerts_of(b, 'ruling') is distinct from 0::bigint then raise exception 'the refunded appeal tells A'; end if;
    else
      closed := close_appeal(ap, verdict, null, 'wo-m1');
      -- A retried ruling says nothing again.
      perform close_appeal(ap, verdict, null, 'wo-m1');
      if pg_temp.alerts_of(a, 'ruling', 'appealAnswered') is distinct from 1::bigint or pg_temp.alerts_of(b, 'ruling') is distinct from 0::bigint then raise exception 'the % ruling tells A alone', verdict; end if;
      -- An overturned appeal also gives the price back, which pokes A's wallet.
      if pg_temp.pokes(a) is distinct from (case when verdict = 'upheld' then 1 else 2 end)::bigint then raise exception 'the % ruling pokes A: %', verdict, pg_temp.pokes(a); end if;
      if pg_temp.pokes(b) is distinct from (case when verdict = 'upheld' then 0 else 1 end)::bigint then raise exception 'the % ruling pokes B %', verdict, pg_temp.pokes(b); end if;
    end if;
  end loop;
end $$;

-- ---- An increased ruling after the mask moved: A hears the ruling, and B, who holds the mask now, hears of the warning or ban it adds; with no move the one alert tells it all ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Wo increased');
  m uuid; ap uuid; hit jsonb; closed jsonb; filled integer; moves boolean; want text;
begin
  for filled, moves in select * from (values (1, true), (2, true), (2, false)) x(filled, moves) loop
    m := pg_temp.mask(a, format('P up %s %s', filled, moves));
    for i in 1..filled loop hit := infract(m, 'moderate', tests.post(m, t, 'bad'), 'wo-m1'); end loop;
    if hit ->> 'ban' is not null then raise exception 'the bar filled before the appeal'; end if;
    perform tests.become(a);
    ap := (open_appeal(m, (hit ->> 'infraction')::uuid, 'No.') ->> 'appeal')::uuid;
    perform tests.unbecome();
    if moves then perform move_mask(m, b, ap, clock_timestamp()); end if;
    perform pg_temp.quiet();
    closed := close_appeal(ap, 'increased', null, 'wo-m1');
    perform close_appeal(ap, 'increased', null, 'wo-m1');
    want := case when filled = 2 then 'ban' else 'warning' end;
    if (closed ->> 'ban' is not null) is distinct from (filled = 2) then raise exception 'an increase over % infraction(s): %', filled, closed; end if;
    if pg_temp.alerts_of(a, 'ruling', 'appealAnswered') is distinct from 1::bigint or pg_temp.alerts_of(a, 'ruling') is distinct from 1::bigint then raise exception 'the increased ruling tells A once'; end if;
    if pg_temp.alerts_of(b, 'ruling', want) is distinct from (case when moves then 1 else 0 end)::bigint or pg_temp.alerts_of(b, 'ruling') is distinct from (case when moves then 1 else 0 end)::bigint then
      raise exception 'the % an increase adds tells who holds the mask now (moved: %): %', want, moves, pg_temp.alerts_of(b, 'ruling'); end if;
    if moves and not exists (select 1 from alerts x where x.account = b and x.sub = want and x.act = (closed ->> case when filled = 2 then 'ban' else 'infraction' end)::uuid) then raise exception 'the alert of the % names its Act', want; end if;
  end loop;
end $$;

-- ---- A punishment of A's time appealed by B: B is the appellant, A the player punished ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Wo adopted appeal');
  m uuid := pg_temp.mask(a, 'P adopted'); p uuid; inf uuid; ap uuid; cut timestamptz := now() - interval '1 hour';
begin
  p := tests.post(m, t, 'bad', cut - interval '2 hours');
  perform set_config('kayfabb.warn_writer', 'on', true);
  inf := tests.act(null, 'infraction', t, jsonb_build_object('character', m, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', (select x.board from threads x where x.id = t), 'about_act', p, 'visit_act', null,
    'staff', 'wo-m1', 'expires_at', now() + interval '1 day'), null, cut - interval '1 hour');
  perform set_config('kayfabb.warn_writer', '', true);
  perform move_mask(m, b, p, cut);
  perform tests.become(b);
  ap := (open_appeal(m, inf, 'It was not me.') ->> 'appeal')::uuid;
  perform tests.unbecome();
  perform pg_temp.quiet();
  perform close_appeal(ap, 'upheld', null, 'wo-m1');
  if pg_temp.alerts_of(b, 'ruling', 'appealAnswered') is distinct from 1::bigint or pg_temp.alerts_of(a, 'ruling') is distinct from 0::bigint then raise exception 'the ruling tells the appellant'; end if;
  if pg_temp.pokes(a) is distinct from 1::bigint or pg_temp.pokes(b) is distinct from 1::bigint then raise exception 'an upheld ruling on an adopted mask''s old punishment: A % B %', pg_temp.pokes(a), pg_temp.pokes(b); end if;
end $$;

-- ---- A report: judged and refunded, to the reporter of the time ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo reports');
  m uuid := pg_temp.mask(a, 'Q M'); victim uuid := pg_temp.mask(c, 'Q Victim'); rep uuid; rep2 uuid; p1 uuid; p2 uuid;
begin
  p1 := tests.post(victim, t, 'one');
  p2 := tests.post(victim, t, 'two');
  perform tests.become(a);
  rep := (open_report(m, p1, 'Why.') ->> 'report')::uuid;
  rep2 := (open_report(m, p2, 'Why.') ->> 'report')::uuid;
  perform tests.unbecome();
  perform move_mask(m, b, rep, clock_timestamp());
  perform pg_temp.quiet();
  perform close_report(rep, 'dismissed', null, null, 'wo-m1');
  perform close_report(rep, 'dismissed', null, null, 'wo-m1');
  perform refund_report(rep2);
  perform refund_report(rep2);
  if pg_temp.alerts_of(a, 'ruling', 'reportJudged') is distinct from 1::bigint or pg_temp.alerts_of(a, 'ruling', 'reportRefunded') is distinct from 1::bigint then raise exception 'A hears of its reports'; end if;
  if pg_temp.alerts_of(b, 'ruling') is distinct from 0::bigint or pg_temp.pokes(b) is distinct from 0::bigint then raise exception 'B heard of A''s report'; end if;
end $$;

-- ---- A conduct decision: the hide alerts the writer alone ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Wo decide');
  m uuid := pg_temp.mask(a, 'D M'); p uuid;
begin
  p := tests.post(m, t, 'hide me');
  perform move_mask(m, b, p, clock_timestamp());
  perform pg_temp.quiet();
  perform tests.become(adm);
  perform decide(null, p, 'hide');
  perform tests.unbecome();
  if pg_temp.alerts_of(a, 'conduct', 'hide') is distinct from 1::bigint or pg_temp.alerts_of(b, 'conduct') is distinct from 0::bigint then raise exception 'the hide tells A alone'; end if;
  if (select character from alerts where account = a and kind = 'conduct') is distinct from m then raise exception 'the alert names the post''s character'; end if;
end $$;

-- ---- One quiz try for each player, by who held each interceptor when it tried ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo quiz');
  m uuid := pg_temp.mask(a, 'I M'); a2 uuid := pg_temp.mask(a, 'I A two'); b2 uuid := pg_temp.mask(b, 'I B two'); w uuid := pg_temp.mask(a, 'I W'); gone uuid := pg_temp.mask(a, 'I Gone');
  p uuid; v uuid; bank jsonb; wrong text; said text; why text;
begin
  p := tests.post(pg_temp.mask(c, 'I Author'), t, 'visited');
  v := (start_visit(p, 'wo-m1', jsonb_build_object('rule_number', 1, 'board', (select x.board from threads x where x.id = t), 'band', 'minor', 'cause', 'rule', 'about_act', p, 'rule', 'Rule 1')) ->> 'visit')::uuid;
  bank := bank_quiz_for(v);
  perform write_visit_quiz(v, 'bank', bank ->> 'question', bank -> 'choices', bank ->> 'answer');
  wrong := (select x from jsonb_array_elements_text(bank -> 'choices') x where x is distinct from bank ->> 'answer' limit 1);
  said := pg_temp.as_player(a, format('select intercept(%L, %L, %L)', m, v, wrong));
  if said is not null then raise exception 'A''s first try refused: %', said; end if;
  perform move_mask(m, b, p, clock_timestamp());
  why := pg_temp.as_player(a, format('select intercept(%L, %L, %L)', a2, v, wrong));
  if why is distinct from 'you''ve already answered this quiz with one of your characters' then raise exception 'A through another mask: %', why; end if;
  why := pg_temp.as_player(b, format('select intercept(%L, %L, %L)', m, v, wrong));
  if why is distinct from 'this character has already tried this visit' then raise exception 'B through M: %', why; end if;
  why := pg_temp.as_player(b, format('select intercept(%L, %L, %L)', b2, v, wrong));
  if why is not null then raise exception 'B through another mask: %', why; end if;
  -- A mask moved away and back: A's try through it is A's, and B's own try is B's.
  perform move_mask(w, b, p, clock_timestamp());
  perform move_mask(w, a, p, clock_timestamp());
  why := pg_temp.as_player(a, format('select intercept(%L, %L, %L)', w, v, wrong));
  if why is distinct from 'you''ve already answered this quiz with one of your characters' then raise exception 'A through a mask that came back: %', why; end if;
  -- A's stretch of a mask ends when it moves: a try B makes through it afterwards is no try of A's. The move is an hour back, because every Act of this block has the block's own time.
  perform move_mask(gone, b, p, now() - interval '1 hour');
  p := tests.post(pg_temp.mask(c, 'I Author two'), t, 'visited too');
  v := (start_visit(p, 'wo-m1', jsonb_build_object('rule_number', 1, 'board', (select x.board from threads x where x.id = t), 'band', 'minor', 'cause', 'rule', 'about_act', p, 'rule', 'Rule 1')) ->> 'visit')::uuid;
  bank := bank_quiz_for(v);
  perform write_visit_quiz(v, 'bank', bank ->> 'question', bank -> 'choices', bank ->> 'answer');
  wrong := (select x from jsonb_array_elements_text(bank -> 'choices') x where x is distinct from bank ->> 'answer' limit 1);
  why := pg_temp.as_player(b, format('select intercept(%L, %L, %L)', gone, v, wrong));
  if why is not null then raise exception 'B''s try through that mask on the second visit: %', why; end if;
  why := pg_temp.as_player(a, format('select intercept(%L, %L, %L)', a2, v, wrong));
  if why is not null then raise exception 'A after B''s try through the mask A gave up: %', why; end if;
end $$;

-- ---- The day's report count, A->B->A: each player's own stretch, and it agrees with my_reports_left ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo count');
  m uuid := pg_temp.mask(a, 'N M'); victim uuid := pg_temp.mask(c, 'N Victim'); posts uuid[] := '{}'; i integer; said text; lefts integer;
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  step interval;
begin
  step := (now() - day_start) / 4;
  for i in 1 .. 5 loop
    posts := posts || tests.post(victim, t, 'n' || i, now() - interval '2 days');
  end loop;
  perform set_config('kayfabb.report_writer', 'on', true);
  perform tests.act(m, 'report', t, '{"reason": "A"}', posts[1], day_start + step);
  perform tests.act(m, 'report', t, '{"reason": "A"}', posts[2], day_start + step);
  perform tests.act(m, 'report', t, '{"reason": "B"}', posts[3], day_start + 3 * step);
  perform set_config('kayfabb.report_writer', '', true);
  -- All three moments are past, so what is reported now is A's second stretch.
  perform move_mask(m, b, posts[1], day_start + 2 * step);
  perform move_mask(m, a, posts[1], day_start + 7 * step / 2);
  perform tests.become(a);
  select r."left" into lefts from my_reports_left r where r."character" = m;
  perform tests.unbecome();
  said := pg_temp.as_player(a, format('select open_report(%L, %L, ''r'')', m, posts[4]));
  if lefts is distinct from 1 or said is not null then raise exception 'A back with the mask: left %, third %', lefts, said; end if;
  said := pg_temp.as_player(a, format('select open_report(%L, %L, ''r'')', m, posts[5]));
  if said is distinct from 'this character has made its 3 reports for today' then raise exception 'A''s fourth: %', said; end if;
end $$;

-- ---- take_back: only the setter's account, while it holds the setter; the two new refusals; a refused take back changes nothing ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo take back');
  m uuid := pg_temp.mask(a, 'K M'); other uuid := pg_temp.mask(a, 'K Other'); host uuid := pg_temp.mask(c, 'K Host'); bm uuid := pg_temp.mask(b, 'K B');
  m2 uuid := pg_temp.mask(a, 'K M2'); posts uuid[] := '{}'; sets uuid[] := '{}'; i integer; why text; before bigint; till text; said jsonb; back uuid; gone uuid;
  nothing constant text := 'there is no face-down card to take back there';
begin
  for i in 1 .. 3 loop
    posts := posts || tests.post(m, t, 'trapped ' || i);
    insert into card_ledger (account, card, kind, price) values (a, 'wo-plain', 'bought', 0);
    sets := sets || (set_card(a, 'wo-plain', m, posts[i], '{}', 0) ->> 'id')::uuid;
  end loop;
  -- While A holds M, A's other mask gets nothing: as before.
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', a, other, sets[1]));
  if why is distinct from nothing then raise exception 'A''s wrong mask while holding the setter: %', why; end if;
  -- The second sprung before the move: nothing for either.
  perform tests.become(c);
  said := post(t, host, 'quoting it', posts[2]);
  perform tests.unbecome();
  if said -> 'sprung' is null then raise exception 'the trap did not spring'; end if;
  -- An ended back.
  back := tests.act(m, 'set', t, '{}', posts[3], now() - interval '2 days');
  insert into face_down (play, account, card, post, thread, round, ends_at) values (back, a, 'wo-plain', posts[3], t, 2, now() - interval '1 day');

  perform move_mask(m, b, posts[1], clock_timestamp());
  till := (select to_char(f.ends_at at time zone 'UTC', 'FMMon FMDD, YYYY') from face_down f where f.play = sets[1]);
  before := (select count(*) from acts) + (select count(*) from card_ledger);
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', b, m, sets[1]));
  if why is distinct from 'that card was set by another player, so it can''t be taken back; it ends by itself on ' || till then raise exception 'B through the setter: %', why; end if;
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', a, other, sets[1]));
  if why is distinct from 'the character that set that card is no longer yours, so it can''t be taken back; it ends by itself on ' || till then raise exception 'A without the setter: %', why; end if;
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', c, host, sets[1]));
  if why is distinct from nothing then raise exception 'a stranger: %', why; end if;
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', b, bm, sets[1]));
  if why is distinct from nothing then raise exception 'B through a mask that is not the setter: %', why; end if;
  foreach gone in array array[sets[2], back] loop
    why := pg_temp.refusal(format('select take_back(%L, %L, %L)', b, m, gone));
    if why is distinct from nothing then raise exception 'B, a back that is over: %', why; end if;
    why := pg_temp.refusal(format('select take_back(%L, %L, %L)', a, other, gone));
    if why is distinct from nothing then raise exception 'A, a back that is over: %', why; end if;
  end loop;
  if (select count(*) from acts) + (select count(*) from card_ledger) is distinct from before then raise exception 'a refused take back wrote something'; end if;
  -- Moved back, A takes it back as before.
  perform move_mask(m, a, posts[1], clock_timestamp());
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', a, m, sets[1]));
  if why is not null then raise exception 'A after the move back: %', why; end if;
end $$;

-- ---- The pokes of other Acts: the player a change is about ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo pokes');
  cut timestamptz := now() - interval '1 day';
  m uuid := pg_temp.mask(a, 'S M'); host uuid := pg_temp.mask(c, 'S Host'); p uuid; mine uuid; inf uuid; ban uuid; play uuid; spring uuid; box uuid;
begin
  p := tests.post(host, t, 'x');
  perform move_mask(m, b, p, cut);
  -- A lockout of M sprung while A held it, ended after: its locked mask reads it at the spring's time (A), and M's state changes for B.
  box := tests.act(host, 'set', t, '{}', p, cut - interval '2 hours');
  insert into face_down (play, account, card, post, thread, round, ends_at) values (box, c, 'wo-snare', p, t, 1, now() + interval '1 day');
  spring := tests.act(host, 'spring', t, jsonb_build_object('set', box::text, 'card', 'wo-snare', 'trigger', 'cast', 'did', 'lockedOut', 'locks', m::text, 'until', (now() + interval '1 day')::text), p, cut - interval '1 hour');
  perform pg_temp.quiet();
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t, spring, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
  if pg_temp.pokes(a) is distinct from 1::bigint or pg_temp.pokes(b) is distinct from 1::bigint then raise exception 'an ended lockout: A % B %', pg_temp.pokes(a), pg_temp.pokes(b); end if;
  -- A ban lifted and an infraction relieved: the holder then and the holder now, once each.
  mine := tests.post(m, t, 'mine', cut - interval '3 hours');
  perform set_config('kayfabb.warn_writer', 'on', true);
  inf := tests.act(null, 'infraction', t, jsonb_build_object('character', m, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', mine, 'visit_act', null, 'staff', 'wo-m1', 'expires_at', now() + interval '1 day'), null, cut - interval '1 hour');
  ban := tests.act(null, 'ban', t, jsonb_build_object('character', m, 'days', 1, 'until', now() + interval '1 day', 'season', 1, 'infraction_act', inf), null, cut - interval '1 hour');
  play := tests.act(host, 'card', t, '{"card": "wo-plain", "message": "", "config": {}, "layer": 1}', p);
  perform pg_temp.quiet();
  insert into ban_lifts (play, ban) values (play, ban);
  if pg_temp.pokes(a) is distinct from 1::bigint or pg_temp.pokes(b) is distinct from 1::bigint then raise exception 'a lifted ban: A % B %', pg_temp.pokes(a), pg_temp.pokes(b); end if;
  perform pg_temp.quiet();
  insert into warn_reliefs (play, infraction, points) values (play, inf, 1);
  if pg_temp.pokes(a) is distinct from 1::bigint or pg_temp.pokes(b) is distinct from 1::bigint then raise exception 'a relief: A % B %', pg_temp.pokes(a), pg_temp.pokes(b); end if;
  -- Ending the card that lifted it pokes both as well, through ban_lifts.
  perform pg_temp.quiet();
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t, play, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
  if pg_temp.pokes(a) is distinct from 1::bigint or pg_temp.pokes(b) is distinct from 1::bigint then raise exception 'the end of a lift: A % B %', pg_temp.pokes(a), pg_temp.pokes(b); end if;
  -- A new ban is the holder's now.
  perform pg_temp.quiet();
  perform set_config('kayfabb.warn_writer', 'on', true);
  perform tests.act(null, 'ban', t, jsonb_build_object('character', m, 'days', 1, 'until', now() + interval '1 day', 'season', 1, 'infraction_act', inf));
  if pg_temp.pokes(a) is distinct from 0::bigint or pg_temp.pokes(b) is distinct from 1::bigint then raise exception 'a new ban: A % B %', pg_temp.pokes(a), pg_temp.pokes(b); end if;
end $$;

-- ---- Who may run the new functions ----
do $$
declare f text;
begin
  foreach f in array array['holder_at(uuid, timestamptz)', 'play_payer(uuid)', 'write_alert_to(uuid, uuid, text, text, uuid, uuid)', 'act_self_characters(uuid)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or has_function_privilege('public', f, 'execute') then raise exception 'a client can call %', f; end if;
  end loop;
  if has_function_privilege('service_role', 'play_payer(uuid)', 'execute') or has_function_privilege('service_role', 'act_self_characters(uuid)', 'execute') then raise exception 'service_role calls what nothing asked it to'; end if;
  if not has_function_privilege('service_role', 'holder_at(uuid, timestamptz)', 'execute') then raise exception 'service_role lacks holder_at'; end if;
end $$;

-- ---- With many characters, the reads on a page and on a write find theirs by key ----
do $$
declare
  a uuid := pg_temp.who('a');
  t uuid := tests.thread('Wo scale');
  m uuid := pg_temp.mask(a, 'Z M'); p uuid; inf uuid; veil uuid; i integer; before bigint; after bigint; owner uuid;
begin
  for i in 1 .. 1500 loop
    owner := tests.account('wo-z' || i);
    perform tests.character(owner, 'Wo Z ' || i);
  end loop;
  p := tests.post(m, t, 'z');
  veil := tests.act(m, 'card', t, '{"card": "wo-veil", "message": "", "config": {}, "layer": 1}', p);
  insert into post_veils (play, post, veil, author, ends_at) values (veil, p, 'totals', m, now() + interval '1 day');
  perform set_config('kayfabb.warn_writer', 'on', true);
  inf := tests.act(null, 'infraction', t, jsonb_build_object('character', m, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', p, 'visit_act', null, 'staff', 'wo-m1', 'expires_at', now() + interval '1 day'));
  analyze characters; analyze character_owners; analyze acts; analyze post_veils;
  before := (select coalesce(sum(x.seq_scan), 0) from pg_stat_xact_user_tables x where x.relname in ('characters', 'character_owners'));
  for i in 1 .. 20 loop
    perform totals_withheld(p, a);
    perform conduct_author(p);
    perform tests.act(null, 'ban', t, jsonb_build_object('character', m, 'days', 1, 'until', now() + interval '1 day', 'season', 1, 'infraction_act', inf));
  end loop;
  after := (select coalesce(sum(x.seq_scan), 0) from pg_stat_xact_user_tables x where x.relname in ('characters', 'character_owners'));
  if after is distinct from before then raise exception 'a read by key scanned characters or character_owners % times', after - before; end if;
end $$;

-- ---- The log's line about a saved effect (#2484): the player who held the post's character when it was saved ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo saves');
  m uuid := pg_temp.mask(a, 'E M'); own uuid := pg_temp.mask(a, 'E Own'); host uuid := pg_temp.mask(c, 'E Host');
  p uuid; early uuid; late uuid; self_play uuid; got uuid[]; page uuid[]; whose text; cut timestamptz;
begin
  insert into card_ledger (account, card, kind, price) values (c, 'wo-plain', 'bought', 0), (c, 'wo-plain', 'bought', 0), (a, 'wo-plain', 'bought', 0);
  p := tests.post(m, t, 'played on');
  early := (play_card(c, 'wo-plain', host, p, '{}', 0, '') ->> 'id')::uuid;
  late := (play_card(c, 'wo-plain', host, p, '{}', 0, '') ->> 'id')::uuid;
  self_play := (play_card(a, 'wo-plain', own, p, '{}', 0, '') ->> 'id')::uuid;
  perform save_effect_state(a, m, early, '{"n": 1}');
  perform save_effect_state(a, m, self_play, '{"n": 1}');
  cut := clock_timestamp();
  perform move_mask(m, b, p, cut);
  -- The mask A played on its own post with moves too: that play is still A's own, whoever holds the mask now.
  perform move_mask(own, b, p, cut);
  -- B saves a card played while A held the mask, at the very moment of the move: that moment is B's.
  perform save_effect_state(b, m, late, '{"n": 2}');
  update effect_state set saved_at = cut where play = late;

  foreach whose in array array['a', 'b'] loop
    perform tests.become(pg_temp.who(whose));
    got := (select coalesce(array_agg(x.play order by x.play), '{}') from my_effects_saved x where x.post = p);
    page := (select coalesce(array_agg((e ->> 'play')::uuid order by e ->> 'play'), '{}') from jsonb_array_elements(log_page(null) -> 'sources' -> 'saves') e where e ->> 'post' = p::text);
    perform tests.unbecome();
    if got is distinct from array[case whose when 'a' then early else late end] or page is distinct from got then
      raise exception 'the saves of %: view %, log_page %', whose, got, page;
    end if;
  end loop;
  -- The play's own moment no longer decides it: the old view would give A the save B made.
  perform tests.become(c);
  if exists (select 1 from my_effects_saved x where x.post = p) then raise exception 'the caster reads a save on another''s post'; end if;
  perform tests.unbecome();
  if has_table_privilege('anon', 'my_effects_saved', 'select') or has_table_privilege('authenticated', 'my_effects_saved', 'insert') or not has_table_privilege('authenticated', 'my_effects_saved', 'select') then
    raise exception 'my_effects_saved''s grants';
  end if;
end $$;

-- ---- With many Acts, take_back finds whether a back was sprung or taken back by key: a taken back one and both refusals read a handful of Acts, not the table ----
create function pg_temp.acts_read() returns bigint language sql as $$
  select coalesce(sum(x.seq_tup_read + coalesce(x.idx_tup_fetch, 0)), 0)::bigint from pg_stat_xact_user_tables x where x.relname = 'acts' $$;
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Wo take back scale');
  m uuid := pg_temp.mask(a, 'KS M'); other uuid := pg_temp.mask(a, 'KS Other'); host uuid := pg_temp.mask(c, 'KS Host'); posts uuid[] := '{}'; sets uuid[] := '{}'; i integer; why text; before bigint; read bigint;
begin
  for i in 1 .. 1000 loop
    perform tests.post(host, t, 'many ' || i);
  end loop;
  for i in 1 .. 2 loop
    posts := posts || tests.post(m, t, 'scale ' || i);
    insert into card_ledger (account, card, kind, price) values (a, 'wo-plain', 'bought', 0);
    sets := sets || (set_card(a, 'wo-plain', m, posts[i], '{}', 0) ->> 'id')::uuid;
  end loop;
  analyze acts; analyze face_down; analyze characters;
  before := pg_temp.acts_read();
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', a, m, sets[1]));
  read := pg_temp.acts_read() - before;
  if why is not null or read > 100 then raise exception 'a take back read % Acts (%)', read, why; end if;
  perform move_mask(m, b, posts[2], clock_timestamp());
  before := pg_temp.acts_read();
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', a, other, sets[2]));
  read := pg_temp.acts_read() - before;
  if why is null or why not like 'the character that set that card is no longer yours%' or read > 100 then raise exception 'the setter''s account without the setter read % Acts (%)', read, why; end if;
  before := pg_temp.acts_read();
  why := pg_temp.refusal(format('select take_back(%L, %L, %L)', b, m, sets[2]));
  read := pg_temp.acts_read() - before;
  if why is null or why not like 'that card was set by another player%' or read > 100 then raise exception 'the setter''s new holder read % Acts (%)', read, why; end if;
end $$;
