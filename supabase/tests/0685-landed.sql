-- landed: the kept list of what landed on, or came of, a character (supabase/migrations/0685_landed.sql; docs/plans/2026-12-27-log-page-reads-plan.md, Task 1), beside the plan's 0685-landed.acceptance.sql, which holds the definition of each
-- kind over rows written by hand. This file holds what that one leaves open:
--   * every writer the game has for a kind leaves the row it should, and no drift: play_card (a post, a character, a thread, a board), a back set and sprung by a real trigger (caught, and locked out), take_back, save_effect_state twice,
--     finish_card_write, reverse_card (a play and a lockout), apply_settlement deciding a duel and naming a class, close_poll_as_admin, a staff move of a thread, award_trophy and reverse_award, a belt changed after, and an award dated earlier;
--   * the three reversals that give a belt back to nobody, and a wrong `held_at`, `by` or `by_at` alone named by the drift check and mended;
--   * the failure policy: a definition that raises stops no player's act, the drift check names what is missing and refresh_landed mends it;
--   * a post, a reaction and a ballot run none of the table's triggers (the calls of the trigger functions are counted);
--   * each new index is the one EXPLAIN takes for its source's read;
--   * no API role reaches any new function or the table, but service_role the drift check.
-- The cards are this file's own (ld...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- Nothing drifts.
create function pg_temp.nodrift(label text) returns void language plpgsql as $$
begin
  if exists (select 1 from landed_drift()) then
    raise exception 'after %, landed drifts: %', label, (select jsonb_agg(to_jsonb(d)) from landed_drift() d);
  end if;
end $$;

-- The rows of one name are exactly one for `who` at `at` (and, with `by_who`, done by it at `by_at`), and nothing drifts.
create function pg_temp.row_is(label text, kind text, ref text, who uuid, at timestamptz, held timestamptz, by_who uuid default null, by_at timestamptz default null) returns void language plpgsql as $$
begin
  if not exists (select 1 from landed l where l.what = kind and l.ref = row_is.ref and l."character" = who and l.at = row_is.at and l.held_at = held and l.by is not distinct from by_who and l.by_at is not distinct from row_is.by_at) then
    raise exception '%: no % row for % at %: %', label, kind, who, row_is.at, (select jsonb_agg(to_jsonb(l)) from landed l where l.what = kind and l.ref = row_is.ref);
  end if;
  perform pg_temp.nodrift(label);
end $$;

create function pg_temp.hand(who uuid, variadic keys text[]) returns void language sql as $$
  insert into card_ledger (account, card, kind, price) select who, k, 'bought', 0 from unnest(keys) k, generate_series(1, 4)
$$;

create function pg_temp.made(a uuid) returns timestamptz language sql as $$ select created_at from acts where id = a $$;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('ld-ann'); bob uuid := tests.account('ld-bob'); cat uuid := tests.account('ld-cat'); boss uuid := tests.account('ld-admin');
  a uuid := tests.character(ann, 'Ld Ann', 'alpha', now() - interval '60 days'); b uuid := tests.character(bob, 'Ld Bob', 'alpha', now() - interval '60 days');
  b2 uuid := tests.character(bob, 'Ld Bob Two', 'alpha', now() - interval '60 days'); c uuid := tests.character(cat, 'Ld Cat', 'alpha', now() - interval '60 days');
  modc uuid; general uuid := (select id from boards where slug = 'general');
  t uuid := tests.thread('Ld thread'); t_b uuid := tests.thread('Ld opened by Bob'); t_m uuid := tests.thread('Ld moved');
  pa uuid; pa2 uuid; pa3 uuid; pa4 uuid; pb uuid; first_b uuid; poll uuid;
  k uuid; chr uuid; thr uuid; brd uuid; scribe uuid; s_trap uuid; s_taken uuid; s_lock uuid; s_one uuid; caught uuid; locked uuid; spr uuid;
  ended uuid; ended_lock uuid; dplay uuid; sc uuid; closed jsonb; mv uuid; aw uuid; aw2 uuid; old_aw uuid; mid_aw uuid; l_at timestamptz; e_at timestamptz;
  settle bigint; applied timestamptz; t0 timestamptz := now() - interval '10 days'; w bigint; said jsonb; seasons_end timestamptz;
begin
  insert into admins (account) values (boss);
  insert into settings (key, value) values ('oldVoice', 'true') on conflict (key) do update set value = excluded.value;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('moveThread', false, false, true) on conflict (key) do nothing;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ld Mod', 'ld-mod', 'persona', now()) returning id into modc;
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, stack, writes, scores_as, duel) values
    ('ldplay', 'Ld Play', 'salty', 'legendary', 'cast', null, '{post,character,thread,board}', interval '3 days', 8, false, false, null),
    ('ldsweet', 'Ld Sweet', 'salty', 'common', 'cast', null, '{post}', null, 8, false, false, null),
    ('ldscribe', 'Ld Scribe', 'salty', 'uncommon', 'cast', null, '{post}', null, 3, true, false, null),
    ('ldoff', 'Ld Off', 'salty', 'uncommon', 'cast', null, '{character}', interval '2 days', 5, false, true, null),
    ('ldduel', 'Ld Duel', 'salty', 'legendary', 'cast', null, '{character}', interval '2 days', 1, false, false, '{"banDays": 1, "restDays": 1}'),
    ('ldback', 'Ld Back', 'sweet', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "match": {"flavors": ["salty"]}}', '{post}', null, 1, false, false, null),
    ('ldlock', 'Ld Lock', 'sweet', 'uncommon', 'set', '{"trigger": {"on": "cast"}, "match": {"flavors": ["salty"]}, "outcome": {"kind": "lockout", "hours": 2}}', '{post}', null, 1, false, false, null)
  on conflict (key) do nothing;
  perform pg_temp.hand(ann, 'ldplay', 'ldsweet', 'ldback', 'ldlock');
  perform pg_temp.hand(bob, 'ldplay', 'ldsweet', 'ldscribe', 'ldback', 'ldoff', 'ldduel');
  insert into wallets (account, balance) values (bob, 600) on conflict (account) do update set balance = 600;

  pa := tests.post(a, t, 'Ann.'); pa2 := tests.post(a, t, 'Ann two.'); pa3 := tests.post(a, t, 'Ann three.'); pa4 := tests.post(a, t, 'Ann four.');
  pb := tests.post(b, t, 'Bob.'); first_b := tests.post(b, t_b, 'Bob opens.');
  perform tests.post(a, t_m, 'Ann opens.'); perform tests.post(b, t_m, 'Bob replies.');

  -- ---- play_card: a post, a character, a thread, a board. ----
  perform tests.become_service();
  k := (play_card(bob, 'ldplay', b, pa, '{}', 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.row_is('a play on a post', 'play', k::text, a, pg_temp.made(k), pg_temp.made(k), b, pg_temp.made(k));
  perform tests.become_service();
  chr := (play_card(bob, 'ldplay', b, a, '{}', 0, '', 'character', pa) ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.row_is('a play on a character', 'play', chr::text, a, pg_temp.made(chr), pg_temp.made(chr), b, pg_temp.made(chr));
  perform tests.become_service();
  thr := (play_card(bob, 'ldplay', b, t_b, '{}', 0, '', 'thread', first_b) ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.row_is('a play on a thread', 'play', thr::text, b, pg_temp.made(thr), pg_temp.made(thr), b, pg_temp.made(thr));
  perform tests.become_service();
  brd := (play_card(bob, 'ldplay', b, general, '{}', 0, '', 'board', pa, in_board_thread => t) ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.expect(not exists (select 1 from landed where what = 'play' and ref = brd::text), 'a play on a board has a play row');
  perform pg_temp.nodrift('a play on a board');

  -- ---- A back set and sprung by a cast that meets it: setEnd, and the cast caught. ----
  perform tests.become_service();
  s_trap := (set_card(ann, 'ldback', a, pa2, '{}', 0) ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.expect(not exists (select 1 from landed where what = 'setEnd' and ref = s_trap::text), 'a live back has a setEnd row');
  perform pg_temp.nodrift('a back set');
  perform tests.become_service();
  caught := (play_card(bob, 'ldsweet', b, pa2, '{}', 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  spr := (select id from acts where kind = 'spring' and payload ->> 'set' = s_trap::text);
  perform pg_temp.expect(spr is not null, 'the back did not spring');
  perform pg_temp.row_is('a sprung back', 'setEnd', s_trap::text, a, pg_temp.made(spr), pg_temp.made(s_trap));
  l_at := (select min(at) from card_ledger where act = caught and kind = 'played');
  perform pg_temp.row_is('a caught cast', 'caught', caught::text, b, l_at, pg_temp.made(caught));
  -- A play with a gift card has two played rows: one row.
  insert into card_ledger (account, card, kind, act, price) values (bob, 'ldsweet', 'played', caught, 0);
  perform pg_temp.expect((select count(*) from card_ledger where act = caught and kind = 'played') = 2, 'no second played row');
  perform pg_temp.row_is('a caught cast with two played rows', 'caught', caught::text, b, l_at, pg_temp.made(caught));

  -- ---- A back taken back. ----
  perform tests.become_service();
  s_taken := (set_card(ann, 'ldback', a, pa3, '{}', 0) ->> 'id')::uuid;
  perform take_back(ann, a, s_taken);
  perform tests.unbecome();
  perform pg_temp.row_is('a back taken back', 'setEnd', s_taken::text, a, pg_temp.made((select id from acts where kind = 'take_back' and payload ->> 'set' = s_taken::text)), pg_temp.made(s_taken));

  -- ---- save_effect_state twice. ----
  perform tests.become_service();
  perform save_effect_state(ann, a, k, '{"scrub": 1}');
  perform tests.unbecome();
  perform pg_temp.row_is('a save', 'save', k::text, a, (select saved_at from effect_state where play = k), (select saved_at from effect_state where play = k), b, pg_temp.made(k));
  perform pg_sleep(0.01);
  perform tests.become_service();
  perform save_effect_state(ann, a, k, '{"scrub": 2}');
  perform tests.unbecome();
  perform pg_temp.row_is('saved again', 'save', k::text, a, (select saved_at from effect_state where play = k), (select saved_at from effect_state where play = k), b, pg_temp.made(k));
  perform pg_temp.expect((select count(*) from landed where what = 'save' and ref = k::text) = 1, 'saving again made a second row');

  -- ---- finish_card_write. ----
  perform tests.become_service();
  scribe := (play_card(bob, 'ldscribe', b, pa4, '{}', 50, '', tokens => 100) ->> 'id')::uuid;
  said := finish_card_write(scribe, pa4, 'Written on Ann.', null);
  perform tests.unbecome();
  w := (select id from card_texts where play = scribe);
  perform pg_temp.row_is('finish_card_write', 'write', w::text, a, (select created_at from card_texts where id = w), (select created_at from card_texts where id = w));

  -- ---- reverse_card: a play, and a lockout. ----
  perform tests.become(boss);
  perform reverse_card(k);
  perform tests.unbecome();
  ended := (select id from acts where kind = 'card_end' and target_act_id = k);
  e_at := pg_temp.made(ended);
  perform pg_temp.row_is('an ended play, for the caster', 'endCast', ended::text, b, e_at, pg_temp.made(k));
  perform pg_temp.row_is('an ended play, for the target', 'endMine', ended::text, a, e_at, e_at, b, pg_temp.made(k));
  perform tests.become_service();
  s_lock := (set_card(ann, 'ldlock', a, pa3, '{}', 0) ->> 'id')::uuid;
  locked := (play_card(bob, 'ldsweet', b2, pa3, '{}', 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  spr := (select id from acts where kind = 'spring' and payload ->> 'set' = s_lock::text);
  perform pg_temp.expect((select payload ->> 'did' from acts where id = spr) = 'lockedOut', 'the spring is no lockout');
  perform tests.become(boss);
  perform reverse_card(spr);
  perform tests.unbecome();
  ended_lock := (select id from acts where kind = 'card_end' and target_act_id = spr);
  perform pg_temp.row_is('an ended lockout, for the setter', 'endCast', ended_lock::text, a, pg_temp.made(ended_lock), pg_temp.made(s_lock));
  perform pg_temp.row_is('an ended lockout, for the locked', 'endMine', ended_lock::text, b2, pg_temp.made(ended_lock), pg_temp.made(ended_lock), a, pg_temp.made(s_lock));

  -- ---- apply_settlement: a duel decided and a class named. ----
  insert into settlements (starts_at, ends_at, season) values (t0, t0 + interval '1 day', (select id from seasons where ends_at is null));
  sc := tests.act(b, 'card', t, jsonb_build_object('card', 'ldoff', 'message', '', 'config', '{"class": "beta"}'::jsonb, 'reach', 'character', 'character', a, 'ends', t0 + interval '2 days', 'starts', t0 + interval '1 day', 'targetName', 'x'), pa, t0 + interval '1 hour');
  insert into play_reach (play, reach, "character", ends_at) values (sc, 'character', a, t0 + interval '2 days');
  dplay := tests.act(a, 'card', t, jsonb_build_object('card', 'ldduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'starts', t0 + interval '1 day', 'ends', t0 + interval '2 days', 'targetName', 'x'), pb, t0 + interval '2 hours');
  insert into play_reach (play, reach, "character", ends_at) values (dplay, 'character', b, t0 + interval '2 days');
  insert into duel_sides (play, "character", opens, closes) values (dplay, a, t0 + interval '1 day', t0 + interval '2 days'), (dplay, b, t0 + interval '1 day', t0 + interval '2 days');
  perform pg_temp.nodrift('a duel cast');
  perform tests.become_service();
  perform apply_settlement(t0 + interval '1 day', t0 + interval '2 days', '[]');
  perform tests.unbecome();
  select s.id, s.applied_at into settle, applied from settlements s where s.ends_at = t0 + interval '2 days';
  perform pg_temp.expect(exists (select 1 from duel_results where play = dplay) and exists (select 1 from scored_as where settlement = settle), 'the settlement wrote no duel or no class: ' || (select count(*) from duel_results)::text);
  perform pg_temp.row_is('a duel, the caster''s side', 'duel', dplay::text, a, t0 + interval '2 days', applied);
  perform pg_temp.row_is('a duel, the target''s side', 'duel', dplay::text, b, t0 + interval '2 days', applied);
  perform pg_temp.row_is('a class named', 'scoredAs', settle::text, a, t0 + interval '2 days', pg_temp.made(sc));

  -- ---- close_poll_as_admin, and a staff move of a thread. ----
  poll := tests.act(a, 'poll', t, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', pa);
  perform tests.become(boss);
  closed := close_poll_as_admin(poll);
  perform tests.unbecome();
  perform pg_temp.row_is('an admin''s close', 'close', closed -> 'act' ->> 'id', a, pg_temp.made((closed -> 'act' ->> 'id')::uuid), pg_temp.made((closed -> 'act' ->> 'id')::uuid));
  perform tests.become_service();
  mv := (write_staff_act('ld-mod', 'move', t_b, null, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', t_m, 'board', (select id from boards where slug = 'the-system')))) ->> 'id')::uuid;
  perform tests.unbecome();
  perform pg_temp.row_is('a moved thread', 'moved', mv::text, a, pg_temp.made(mv), pg_temp.made(mv));

  -- ---- award_trophy, reverse_award, a belt changed after, and an award dated earlier. ----
  insert into trophy_kinds (key, name, belt) values ('ld-belt', 'Ld Belt', true), ('ld-cup', 'Ld Cup', false);
  perform tests.become(boss);
  aw := (award_trophy('ld-belt', a) ->> 'award')::uuid;
  perform tests.unbecome();
  perform pg_temp.nodrift('a first belt');
  perform tests.become(boss);
  aw2 := (award_trophy('ld-belt', b) ->> 'award')::uuid;
  perform tests.unbecome();
  perform pg_temp.row_is('a belt lost', 'lost', aw2::text, a, (select at from trophy_awards where id = aw2), (select at from trophy_awards where id = aw2));
  perform tests.become(boss);
  perform reverse_award(aw2);
  perform tests.unbecome();
  perform pg_temp.row_is('a belt taken back', 'reversed', aw2::text, b, (select at from trophy_reversals where award = aw2), (select at from trophy_reversals where award = aw2));
  perform pg_temp.row_is('a belt come back', 'beltBack', aw2::text, a, (select at from trophy_reversals where award = aw2), (select at from trophy_reversals where award = aw2));
  -- An award dated before aw: aw now takes the belt from it.
  insert into trophy_awards (trophy, character, by, at) values ('ld-belt', c, 'admin', now() - interval '30 days') returning id into old_aw;
  perform pg_temp.row_is('an award dated earlier', 'lost', aw::text, c, (select at from trophy_awards where id = aw), (select at from trophy_awards where id = aw));
  -- The kind stops being a belt, and becomes one again (seed_instance writes it).
  insert into trophy_awards (trophy, character, by) values ('ld-cup', a, 'admin');
  insert into trophy_awards (trophy, character, by) values ('ld-cup', b, 'admin') returning id into old_aw;
  perform pg_temp.expect(not exists (select 1 from landed where what = 'lost' and ref = old_aw::text), 'a cup has a lost row');
  update trophy_kinds set belt = true where key = 'ld-cup';
  perform pg_temp.row_is('a cup made a belt', 'lost', old_aw::text, a, (select at from trophy_awards where id = old_aw), (select at from trophy_awards where id = old_aw));
  update trophy_kinds set belt = false where key in ('ld-cup', 'ld-belt');
  perform pg_temp.expect(not exists (select 1 from landed l join trophy_awards t2 on t2.id::text = l.ref where l.what in ('lost', 'beltBack') and t2.trophy in ('ld-cup', 'ld-belt')), 'a kind no longer a belt kept its rows');
  perform pg_temp.nodrift('a belt no longer one');

  -- One statement writing two awards of a belt: it refreshes from the earlier, so an award between them loses its belt to the earlier one.
  insert into trophy_kinds (key, name, belt) values ('ld-two', 'Ld Two', true), ('ld-three', 'Ld Three', true), ('ld-four', 'Ld Four', true);
  insert into trophy_awards (trophy, character, by, at) values ('ld-two', a, 'admin', now() - interval '10 days') returning id into mid_aw;
  insert into trophy_awards (trophy, character, by, at) values ('ld-two', b, 'admin', now() - interval '30 days'), ('ld-two', c, 'admin', now());
  perform pg_temp.row_is('two awards in one statement', 'lost', mid_aw::text, b, (select at from trophy_awards where id = mid_aw), (select at from trophy_awards where id = mid_aw));
  perform pg_temp.nodrift('two awards in one statement');

  -- The same for two reversals in one statement: the earlier reaches an award that the later does not.
  insert into trophy_awards (trophy, character, by, at) values ('ld-three', a, 'admin', now() - interval '30 days') returning id into aw;
  insert into trophy_awards (trophy, character, by, at) values ('ld-three', b, 'admin', now() - interval '20 days') returning id into aw2;
  insert into trophy_awards (trophy, character, by, at) values ('ld-three', c, 'admin', now() - interval '10 days') returning id into mid_aw;
  insert into trophy_reversals (award, at, by) values (aw2, now() - interval '15 days', boss), (aw, now() - interval '5 days', boss);
  perform pg_temp.row_is('two reversals in one statement', 'lost', mid_aw::text, a, (select at from trophy_awards where id = mid_aw), (select at from trophy_awards where id = mid_aw));
  perform pg_temp.nodrift('two reversals in one statement');

  -- A reversal dated before its own award, which only a hand-dated row can be (nothing in the schema forbids it): an award between the two still changes who gets the belt back.
  insert into trophy_awards (trophy, character, by, at) values ('ld-four', a, 'admin', now() - interval '10 days');
  insert into trophy_awards (trophy, character, by, at) values ('ld-four', b, 'admin', now() + interval '1 day') returning id into aw2;
  insert into trophy_reversals (award, at, by) values (aw2, now(), boss);
  insert into trophy_awards (trophy, character, by, at) values ('ld-four', c, 'admin', now() + interval '12 hours');
  perform pg_temp.row_is('a belt come back past a later-dated award', 'beltBack', aw2::text, c, now(), now());
  perform pg_temp.nodrift('an award between a reversal and its own award');

  -- A belt's reversal that gives it back to nobody, by each of beltBack's three exclusions, each on a belt of its own. The `reversed` row beside each shows the reversal was kept.
  insert into trophy_kinds (key, name, belt) values ('ld-later', 'Ld Later', true), ('ld-gone', 'Ld Gone', true), ('ld-same', 'Ld Same', true);
  -- A later award stands: c holds the belt, so taking back b's gives a nothing.
  insert into trophy_awards (trophy, character, by, at) values ('ld-later', a, 'admin', now() - interval '30 days'), ('ld-later', c, 'admin', now() - interval '10 days');
  insert into trophy_awards (trophy, character, by, at) values ('ld-later', b, 'admin', now() - interval '20 days') returning id into aw;
  insert into trophy_reversals (award, at, by) values (aw, now(), boss);
  perform pg_temp.row_is('a belt taken back under a later award', 'reversed', aw::text, b, now(), now());
  perform pg_temp.expect(not exists (select 1 from landed where what = 'beltBack' and ref = aw::text), 'a belt came back past a later award that stands');
  -- The earlier award was itself taken back, and there is none before it.
  insert into trophy_awards (trophy, character, by, at) values ('ld-gone', a, 'admin', now() - interval '30 days') returning id into aw2;
  insert into trophy_awards (trophy, character, by, at) values ('ld-gone', b, 'admin', now() - interval '20 days') returning id into aw;
  insert into trophy_reversals (award, at, by) values (aw2, now() - interval '1 day', boss);
  insert into trophy_reversals (award, at, by) values (aw, now(), boss);
  perform pg_temp.row_is('a belt taken back after the one before it', 'reversed', aw::text, b, now(), now());
  perform pg_temp.expect(not exists (select 1 from landed where what = 'beltBack' and ref = aw::text), 'a belt came back to an award itself taken back');
  -- The holder before is the same character.
  insert into trophy_awards (trophy, character, by, at) values ('ld-same', a, 'admin', now() - interval '30 days');
  insert into trophy_awards (trophy, character, by, at) values ('ld-same', a, 'admin', now() - interval '20 days') returning id into aw;
  insert into trophy_reversals (award, at, by) values (aw, now(), boss);
  perform pg_temp.row_is('a belt taken back from its holder before', 'reversed', aw::text, a, now(), now());
  perform pg_temp.expect(not exists (select 1 from landed where what = 'beltBack' and ref = aw::text), 'a belt came back to the character it was taken from');

  -- A play_reach written after an end of its play. No writer of the game does that (place_cast writes the reach with the play, before anyone can end it), so it is written by hand; the trigger names the end's rows all the same.
  k := tests.act(b, 'card', t, '{"card": "splat", "reach": "thread"}', pa);
  perform set_config('kayfabb.card_end_writer', 'on', true);
  ended := tests.act(null, 'card_end', t, '{"why": "reversed", "by": "admin"}', k);
  perform set_config('kayfabb.card_end_writer', '', true);
  perform pg_temp.expect(not exists (select 1 from landed where ref = ended::text), 'an end of a play with no reach yet has a row');
  insert into play_reach (play, reach, thread, ends_at) values (k, 'thread', t, now() + interval '1 day');
  perform pg_temp.row_is('the reach after the end, for the caster', 'endCast', ended::text, b, pg_temp.made(ended), pg_temp.made(k));
  perform pg_temp.nodrift('a reach written after the end');

  -- ---- Drift: a row removed, added, moved. ----
  create temp table ld_row on commit drop as select * from landed where what = 'write' and ref = w::text;
  delete from landed where what = 'write' and ref = w::text;
  perform pg_temp.expect((select count(*) from landed_drift() d where d.what = 'write' and d.ref = w::text) = 1, 'a removed row is not named');
  insert into landed select * from ld_row;
  insert into landed (what, ref, "character", at, held_at) values ('write', '999999999', a, now(), now());
  perform pg_temp.expect((select count(*) from landed_drift() d where d.what = 'write' and d.ref = '999999999') = 1, 'a stray row is not named');
  delete from landed where ref = '999999999';
  update landed set at = at + interval '1 second' where what = 'write' and ref = w::text;
  perform pg_temp.expect((select count(*) from landed_drift() d where d.what = 'write' and d.ref = w::text) = 1, 'a moved row is not named');
  perform refresh_landed(d.what, d.ref) from (select distinct what, ref from landed_drift()) d;
  perform pg_temp.nodrift('refreshed');

  -- A wrong held_at, by or by_at alone, `at` right: the drift check names the row and refresh_landed mends it. held_at decides whose line it is.
  declare was jsonb; wrong record; begin
    select to_jsonb(l) into was from landed l where l.what = 'play' and l.ref = chr::text;
    perform pg_temp.expect(was ->> 'by' is not null, 'the play on a character has no row with a by');
    for wrong in select * from (values ('held_at', 'held_at = held_at + interval ''1 second'''), ('by', format('by = %L', c)), ('by_at', 'by_at = by_at + interval ''1 second''')) v(col, change) loop
      execute format('update landed set %s where what = ''play'' and ref = %L', wrong.change, chr);
      perform pg_temp.expect((select count(*) from landed_drift() d where d.what = 'play' and d.ref = chr::text) = 1, format('a wrong %s is not named', wrong.col));
      perform refresh_landed('play', chr::text);
      perform pg_temp.expect((select to_jsonb(l) from landed l where l.what = 'play' and l.ref = chr::text) = was, format('refresh_landed did not mend a wrong %s', wrong.col));
      perform pg_temp.nodrift(format('a wrong %s mended', wrong.col));
    end loop;
  end;

  -- ---- An unchanged row is not written again. ----
  declare was xid; begin
    select xmin into was from landed where what = 'write' and ref = w::text;
    perform refresh_landed('write', w::text);
    perform pg_temp.expect((select xmin from landed where what = 'write' and ref = w::text) = was, 'refresh_landed rewrote an unchanged row');
  end;
end $$;

-- ---- A post, a reaction and a ballot run none of the triggers. ----
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('ld-q-ann'); a uuid := tests.character(ann, 'Ld Q Ann'); t uuid := tests.thread('Ld quiet'); p uuid; poll uuid;
  bea uuid := tests.account('ld-q-bea'); b uuid := tests.character(bea, 'Ld Q Bea');
  ran text := $q$select coalesce(sum(calls), 0)::bigint from pg_stat_xact_user_functions where funcname like 'landed\_on\_%'$q$;
  before bigint; after bigint;
begin
  perform pg_stat_force_next_flush();
  execute ran into before;
  p := tests.post(a, t, 'Quiet.');
  poll := tests.act(a, 'poll', t, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', p);
  perform tests.act(a, 'ballot', t, '{"picks": [0]}', poll);
  perform tests.become(bea);
  perform react(p, b, 'up');
  perform tests.unbecome();
  execute ran into after;
  perform pg_temp.expect(after = before, format('a post, a ballot or a reaction ran a landed trigger (%s calls)', after - before));
  -- And the counter sees one that does run.
  perform tests.act(a, 'card', t, '{"card": "sweetie"}', p);
  execute ran into after;
  perform pg_temp.expect(after > before, 'the counter saw no trigger run for a card');
end $$;

-- ---- The failure policy: a definition that raises stops no act; the drift check names what is missing, and refresh_landed mends it. ----
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('ld-x-ann'); bob uuid := tests.account('ld-x-bob'); a uuid := tests.character(ann, 'Ld X Ann'); b uuid := tests.character(bob, 'Ld X Bob');
  t uuid := tests.thread('Ld failing'); p uuid := tests.post(a, t, 'Failed on.'); k uuid; real_def text;
begin
  perform pg_temp.hand(bob, 'ldplay');
  real_def := pg_get_functiondef('public.landed_rows(text,text)'::regprocedure);
  execute $f$create or replace function public.landed_rows(what text, ref text) returns setof public.landed language plpgsql as $b$ begin raise exception 'ld poisoned'; end $b$ $f$;
  perform tests.become_service();
  k := (play_card(bob, 'ldplay', b, p, '{}', 0, '') ->> 'id')::uuid;
  perform tests.unbecome();
  execute real_def;
  perform pg_temp.expect(k is not null and exists (select 1 from acts where id = k), 'the play did not land');
  perform pg_temp.expect(exists (select 1 from landed_drift() d where d.what = 'play' and d.ref = k::text), 'the drift check does not name the missing row');
  perform refresh_landed(d.what, d.ref) from (select distinct what, ref from landed_drift()) d;
  perform pg_temp.nodrift('mended');
  perform pg_temp.expect(not exists (select 1 from pg_proc f join pg_namespace n on n.oid = f.pronamespace where n.nspname = 'public' and f.proname like 'landed\_on\_%'
                                     and not (f.prosrc ~ 'exception when others then' and f.prosrc ~ 'raise log' and f.prosrc !~ 'raise (notice|warning|exception|info)')), 'a trigger function can stop an act or tell a client');
  perform pg_temp.expect((select count(*) from pg_proc f where f.proname like 'landed\_on\_%') = 11, 'the trigger functions are not the eleven this file knows');
end $$;

-- ---- No API role reaches the table or a function, but the service role the drift check. ----
select tests.unbecome();
do $$
declare bad text;
begin
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'public.landed'::regclass), 'landed has no row-level security');
  select string_agg(r.role || ' ' || p.priv, ', ') into bad from (values ('anon'), ('authenticated'), ('service_role')) r(role), (values ('select'), ('insert'), ('update'), ('delete')) p(priv)
    where has_table_privilege(r.role, 'public.landed', p.priv);
  perform pg_temp.expect(bad is null, 'these reach landed: ' || bad);
  select string_agg(r.role || ' ' || f.oid::regprocedure::text, ', ') into bad
    from pg_proc f join pg_namespace n on n.oid = f.pronamespace and n.nspname = 'public'
    cross join (values ('anon'), ('authenticated'), ('service_role')) r(role)
    where (f.proname like 'landed%' or f.proname like 'refresh\_landed%') and has_function_privilege(r.role, f.oid, 'execute') and not (f.proname = 'landed_drift' and r.role = 'service_role');
  perform pg_temp.expect(bad is null, 'these can call: ' || bad);
  perform pg_temp.expect(has_function_privilege('service_role', 'public.landed_drift()', 'execute'), 'service_role cannot ask the drift check');
end $$;

-- ---- Each index is the one the planner takes for its source's read, with rows enough planted. ----
select tests.unbecome();
do $$
declare
  t uuid := tests.thread('Ld plans'); who uuid := gen_random_uuid(); plan text; read record;
begin
  perform set_config('session_replication_role', 'replica', true);
  create temp table ld_who on commit drop as select n, case when n = 1 then who else gen_random_uuid() end as id from generate_series(1, 30) n;
  insert into card_ledger (account, card, kind, price, at) select w.id, 'ldplay', 'bought', 0, now() - (g || ' seconds')::interval from ld_who w, generate_series(1, 1500) g;
  insert into face_down (play, account, card, post, thread, round, ends_at) select gen_random_uuid(), w.id, 'ldback', gen_random_uuid(), t, 1, now() - (g || ' seconds')::interval from ld_who w, generate_series(1, 1000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at) select w.id, 'ballot', t, gen_random_uuid(), '{"picks": [0]}', now() - (g || ' seconds')::interval from ld_who w, generate_series(1, 1000) g;
  insert into acts (character, kind, thread, target_act_id, payload, created_at) select w.id, 'appeal', t, gen_random_uuid(), '{"plea": "No."}', now() - (g || ' seconds')::interval from ld_who w, generate_series(1, 1000) g;
  insert into acts (character, kind, thread, payload, created_at)
    select null, 'infraction', t, jsonb_build_object('character', w.id, 'band', 'minor', 'points', 1, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', gen_random_uuid(), 'visit_act', null, 'staff', 'ld-mod',
      'expires_at', now()::text, 'fall_play', gen_random_uuid(), 'fall_for', w.id), now() - (g || ' seconds')::interval from ld_who w, generate_series(1, 1000) g;
  insert into landed (what, ref, "character", at, held_at) select 'play', gen_random_uuid()::text, w.id, now() - (g || ' seconds')::interval, now() from ld_who w, generate_series(1, 1000) g;
  perform set_config('session_replication_role', 'origin', true);
  analyze card_ledger; analyze face_down; analyze acts; analyze landed;
  for read in
    select * from (values
      ('card_ledger_line', format('select id from card_ledger where account = %L and offer is null and at <= now() order by at desc, id desc limit 201', who)),
      ('face_down_line', format('select play from face_down where account = %L and ends_at <= now() order by ends_at desc limit 201', who)),
      ('acts_ballot_line', format('select id from acts where "character" = %L and kind = ''ballot'' and created_at <= now() order by created_at desc, id desc limit 201', who)),
      ('acts_appeal_line', format('select id from acts where "character" = %L and kind = ''appeal'' and created_at <= now() order by created_at desc, id desc limit 201', who)),
      ('acts_fall_for_at', format('select id from acts where kind = ''infraction'' and payload ? ''fall_for'' and (payload ->> ''fall_for'') = %L order by created_at desc limit 201', who)),
      ('landed_line', format('select ref from landed where "character" = %L and what = ''play'' and at <= now() order by at desc limit 201', who))) v(idx, q)
  loop
    execute 'explain (format json) ' || read.q into plan;
    perform pg_temp.expect(plan like '%"' || read.idx || '"%', format('%s is not used: %s', read.idx, plan));
  end loop;
  perform pg_temp.expect(to_regclass('public.acts_fall_for') is null, 'acts_fall_for is still there (0686 drops it)');
end $$;
