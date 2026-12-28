-- What a move changes elsewhere (supabase/migrations/0545_adoption_files.sql; docs/plans/2026-12-21-the-pound-plan.md, Task 8; issues #2499, #2467, #2508, #2457). No adoption is needed: each part moves a
-- mask with move_mask, as 0519-who-answers.sql does. An Act the game writes here is dated now(), the transaction's start; the Acts "before the move" are dated by hand.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
-- What a statement raised, as sqlstate, words and hint; null where it was taken.
create function pg_temp.said(stmt text) returns text language plpgsql as $$
declare c text; m text; h text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = returned_sqlstate, m = message_text, h = pg_exception_hint;
  return concat_ws(' | ', c, m, nullif(h, ''));
end $$;
create function pg_temp.as_player(who uuid, stmt text) returns text language plpgsql as $$
declare why text;
begin
  perform tests.become(who);
  why := pg_temp.said(stmt);
  perform tests.unbecome();
  return why;
end $$;
create function pg_temp.alerts_of(who uuid, k text, s text default null) returns bigint language sql security definer as $$
  select count(*) from alerts a where a.account = who and a.kind = k and a.sub is not distinct from coalesce(s, a.sub) $$;
create function pg_temp.quiet() returns void language sql security definer as $$ delete from broadcasts_due where true; delete from alerts where true; $$;

create temp table mv_who (name text primary key, id uuid not null);
grant select on mv_who to public;
create function pg_temp.who(n text) returns uuid language sql as $$ select id from mv_who where name = n $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare a uuid := tests.account('mv-' || label);
begin
  insert into wallets (account, balance) values (a, 500) on conflict (account) do update set balance = 500;
  return a;
end $$;
create function pg_temp.mask(owner uuid, name text) returns uuid language sql as $$ select tests.character(owner, 'Mv ' || name, 'alpha', now() - interval '10 days') $$;

-- ---- The world: a Boss and a Mod, three players and an admin, a veil, a plain card and a trap ----
do $$
declare seed jsonb;
begin
  seed := jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 7), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(2, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('moveLanded', jsonb_build_array('It is done: {move}.'), 'ruleSet', jsonb_build_array('On {board}: {rule}.'),
        'visitArrived', jsonb_build_array('{mod} is looking at this post under {rule}.'), 'visitFiled', jsonb_build_array('{mod} filed this post under {rule}.'),
        'appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'), 'reportDismissed', jsonb_build_array('{mod} dismisses {reporter} with a sigh.')),
      'systemMoveWords', jsonb_build_object('setRule', 'a rule')),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'mv-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'mv-boss', 'name', 'Mv Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'mv-m1', 'name', 'Mv Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb,
          'visitHours', jsonb_build_object('least', 3, 'most', 5), 'challenge', jsonb_build_object('kind', 'quiz', 'questions', 2),
          'quiz', jsonb_build_array(
            jsonb_build_object('question', 'Which is the oldest?', 'choices', jsonb_build_array('Moss', 'Stone', 'Dust'), 'answer', 'Stone'),
            jsonb_build_object('question', 'Which is the loudest?', 'choices', jsonb_build_array('Drum', 'Mouse'), 'answer', 'Drum')))),
      'firstStaff', jsonb_build_array('mv-m1'),
      'moves', jsonb_build_array(jsonb_build_object('key', 'setRule', 'structural', false, 'shapesBoard', false, 'offices', jsonb_build_array('boss', 'mod'))),
      'demands', jsonb_build_array(jsonb_build_object('key', 'postsOnBoard')),
      'predicates', jsonb_build_array(jsonb_build_object('key', 'noAllCaps', 'param', 'none', 'least', null, 'most', null, 'plain', 'no all-caps posts'))));
  perform seed_instance(seed);
  insert into mv_who (name, id) values ('a', pg_temp.player('a')), ('b', pg_temp.player('b')), ('c', pg_temp.player('c')), ('adm', pg_temp.player('adm'));
  insert into admins (account) values (pg_temp.who('adm'));
  insert into settings (key, value) values ('charactersPerPlayer', '2000') on conflict (key) do update set value = excluded.value;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('mv-plain', 'Mv Plain', 'salty', 'common', 'cast', '{post}', null, 9);
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts) values ('mv-snare', 'Mv Snare', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}}', '{post}', null);
end $$;

-- ---- #2499: a cast that waits on its post while its character moves names the player who paid, in the veil as in the ledger ----
do $$
declare
  url text := current_setting('kayfabb.scratch_url'); payer uuid := gen_random_uuid(); next uuid := gen_random_uuid(); author uuid := gen_random_uuid();
  caster uuid := gen_random_uuid(); theirs uuid := gen_random_uuid(); thread uuid := gen_random_uuid(); board uuid; post uuid := gen_random_uuid(); got text; tries integer := 0; veil_of uuid; paid_by uuid; cast_act uuid;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'mv-race-p@test.invalid'), (%2$L, 'mv-race-n@test.invalid'), (%3$L, 'mv-race-a@test.invalid');
    insert into accounts (id) values (%1$L), (%2$L), (%3$L) on conflict do nothing;
    insert into wallets (account, balance) values (%1$L, 500) on conflict (account) do update set balance = 500;
    insert into characters (id, owner, name, created_at, debuted_at) values (%4$L, %1$L, 'Mv Race Caster', now() - interval '9 days', now() - interval '9 days'), (%5$L, %3$L, 'Mv Race Author', now() - interval '9 days', now() - interval '9 days');
    insert into class_history (character, class_key, started_at) values (%4$L, 'alpha', now() - interval '9 days'), (%5$L, 'alpha', now() - interval '9 days');
    insert into threads (id, board, title) select %6$L, b.id, 'Mv race' from boards b order by b.name limit 1;
    insert into acts (id, character, kind, thread, payload) values (%7$L, %5$L, 'post', %6$L, '{"body": "veil me"}');
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('mv-race-veil', 'Mv Race Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'totals', 1);
    insert into card_ledger (account, card, kind, price) values (%1$L, 'mv-race-veil', 'bought', 0);
  $sql$, payer, next, author, caster, theirs, thread, post));
  perform extensions.dblink_connect('mv_h', url);
  perform extensions.dblink_connect('mv_c', url);
  -- The post is held, so the cast passes its check (the caster is the payer's) and waits for the post.
  perform extensions.dblink_exec('mv_h', 'begin');
  perform * from extensions.dblink('mv_h', format('select id::text from acts where id = %L for no key update', post)) as x(n text);
  perform * from extensions.dblink('mv_c', format('select set_config(''request.jwt.claims'', %L, false)', jsonb_build_object('sub', payer, 'role', 'authenticated')::text)) as x(n text);
  perform extensions.dblink_send_query('mv_c', format('select /* mv_c */ play_card(%L, %L, %L, %L, ''{}'', 0, '''') ->> ''id''', payer, 'mv-race-veil', caster, post));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%mv_c%' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    tries := tries + 1;
    if tries > 1200 then raise exception 'the cast did not wait on its post'; end if;
    perform pg_sleep(0.025);
  end loop;
  perform tests.commit(format('do $m$ begin perform move_mask(%L, %L, %L); end $m$', caster, next, post));
  perform extensions.dblink_exec('mv_h', 'commit');
  select r into got from extensions.dblink_get_result('mv_c') as x(r text);
  perform * from extensions.dblink_get_result('mv_c') as x(r text);
  perform extensions.dblink_disconnect('mv_h');
  perform extensions.dblink_disconnect('mv_c');
  cast_act := got::uuid;
  select v.caster_account into veil_of from post_veils v where v.play = cast_act;
  select l.account into paid_by from card_ledger l where l.kind = 'played' and l.act = cast_act;
  perform pg_temp.expect(paid_by = payer, format('the ledger row names the payer: %s', paid_by));
  perform pg_temp.expect(veil_of = paid_by, format('the veil''s caster is the ledger''s account: veil %s, ledger %s (the mask''s new player is %s)', veil_of, paid_by, next));
end $$;

-- ---- #2467: a post an admin hid is edited only by the player who wrote the hidden version ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Mv hidden');
  m uuid := pg_temp.mask(a, 'E M'); own uuid := pg_temp.mask(a, 'E Own');
  refusal constant text := '42501 | An admin hid this post, so it can''t be edited. Only an admin can bring it back. | kayfabb.refusal';
  early uuid; late uuid; plain uuid; the_edit uuid; outcome text; why text; before bigint;
begin
  foreach outcome in array array['hide', 'hideUntilEdited'] loop
    early := tests.post(m, t, 'hidden before the move ' || outcome, now() - interval '3 days');
    why := pg_temp.as_player(adm, format('select decide(null, %L, %L)', early, outcome));
    perform pg_temp.expect(why is null, 'the hide: ' || why);
  end loop;
  early := (select a1.id from acts a1 where a1.payload ->> 'body' = 'hidden before the move hide');
  late := tests.post(m, t, 'hidden after the move', now() - interval '3 days');
  plain := tests.post(m, t, 'never hidden', now() - interval '3 days');
  perform move_mask(m, b, plain, now() - interval '2 days');
  perform pg_temp.as_player(adm, format('select decide(null, %L, %L)', late, 'hideUntilEdited'));
  before := (select count(*) from acts);
  for why in select pg_temp.as_player(b, format('select edit_post(%L, %L, ''new words'')', x.id, m)) from acts x where x.id in (early, late) or x.payload ->> 'body' = 'hidden before the move hideUntilEdited' loop
    perform pg_temp.expect(why = refusal, 'the new player''s edit of a hidden post: ' || coalesce(why, 'it was taken'));
  end loop;
  perform pg_temp.expect((select count(*) from acts) = before, 'a refused edit wrote');
  perform tests.become(b);
  perform pg_temp.expect(my_hidden_version(early) is null and my_hidden_version(late) is null, 'the new player is shown nothing of the hidden version');
  perform tests.unbecome();
  why := pg_temp.as_player(b, format('select edit_post(%L, %L, ''new words'')', plain, m));
  perform pg_temp.expect(why is null, 'a post that is not hidden: ' || why);
  why := pg_temp.as_player(adm, format('select decide(null, %L, ''unhide'')', early));
  why := pg_temp.as_player(b, format('select edit_post(%L, %L, ''after the unhide'')', early, m));
  perform pg_temp.expect(why is null, 'after an admin''s unhide: ' || why);
  -- What counts is who wrote the version that shows: here the old player's edit, of a post whose first version was never hidden.
  late := tests.post(m, t, 'edited before the move', now() - interval '3 days');
  the_edit := tests.act(m, 'edit', t, '{"body": "the edit an admin hid"}', late, now() - interval '3 days' + interval '1 hour');
  why := pg_temp.as_player(adm, format('select decide(null, %L, ''hideUntilEdited'')', the_edit));
  perform pg_temp.expect(why is null, 'the hide of an edit: ' || why);
  why := pg_temp.as_player(b, format('select edit_post(%L, %L, ''new words'')', late, m));
  perform pg_temp.expect(why = refusal, 'the new player''s edit of a post whose edit is hidden: ' || coalesce(why, 'it was taken'));
  -- A version the new player wrote is theirs to edit, hidden or not.
  late := tests.post(m, t, 'the new player''s', now() - interval '1 day');
  perform pg_temp.as_player(adm, format('select decide(null, %L, ''hideUntilEdited'')', late));
  why := pg_temp.as_player(b, format('select edit_post(%L, %L, ''mended'')', late, m));
  perform pg_temp.expect(why is null, 'the new player''s own hidden version: ' || why);
  -- Moved away and back, the writer edits their own hidden version as before.
  late := tests.post(own, t, 'away and back', now() - interval '5 days');
  perform pg_temp.as_player(adm, format('select decide(null, %L, ''hideUntilEdited'')', late));
  perform move_mask(own, b, late, now() - interval '4 days');
  perform move_mask(own, a, late, now() - interval '3 days');
  why := pg_temp.as_player(a, format('select edit_post(%L, %L, ''mended'')', late, own));
  perform pg_temp.expect(why is null, 'the writer who has the mask back: ' || why);
end $$;

-- ---- #2508: the writer who no longer holds the character is told only an admin can bring the post back ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Mv alert');
  m uuid := pg_temp.mask(a, 'W M'); w uuid := pg_temp.mask(a, 'W Waits'); p uuid; q uuid;
begin
  p := tests.post(m, t, 'x', now() - interval '3 days');
  q := tests.post(w, t, 'y', now() - interval '3 days');
  perform move_mask(m, b, p, now() - interval '2 days');
  perform pg_temp.quiet();
  perform pg_temp.as_player(adm, format('select decide(null, %L, ''hideUntilEdited'')', p));
  perform pg_temp.expect(pg_temp.alerts_of(a, 'conduct', 'hideMoved') = 1 and pg_temp.alerts_of(a, 'conduct') = 1 and pg_temp.alerts_of(b, 'conduct') = 0,
    format('the writer after a move: %s', (select string_agg(account::text || ' ' || sub, ', ') from alerts where kind = 'conduct')));
  perform pg_temp.expect((select outcome from conduct_decisions where version_act = p order by id desc limit 1) = 'hideUntilEdited', 'the decision keeps its outcome');
  -- Their mail asks for no edit either, and carries no `until`; the new holder is sent none. Read by the decision, since earlier parts mailed these players too.
  perform pg_temp.expect((select string_agg(x.template || ' ' || (x.account = a) || ' ' || (x.facts ? 'until') || ' ' || (x.facts ->> 'words'), ',') from mail_outbox x join conduct_decisions d on d.id = x.decision where d.version_act = p) = 'hiddenMoved true false x',
    format('the mail after a move: %s', (select string_agg(x.template, ',') from mail_outbox x join conduct_decisions d on d.id = x.decision where d.version_act = p)));
  -- A mask given up and still waiting has not moved.
  insert into pound_stays (character, owner, class_key, act) values (w, a, 'alpha', q);
  perform pg_temp.quiet();
  perform pg_temp.as_player(adm, format('select decide(null, %L, ''hideUntilEdited'')', q));
  perform pg_temp.expect(pg_temp.alerts_of(a, 'conduct', 'hideUntilEdited') = 1 and pg_temp.alerts_of(a, 'conduct') = 1, 'a waiting mask''s writer reads the words as before');
  perform pg_temp.expect((select string_agg(x.template, ',') from mail_outbox x join conduct_decisions d on d.id = x.decision where d.version_act = q) = 'hiddenUntilEdited', 'and is mailed as before');
  -- A plain hide after a move is said as ever.
  perform pg_temp.quiet();
  perform pg_temp.as_player(adm, format('select decide(null, %L, ''hide'')', p));
  perform pg_temp.expect(pg_temp.alerts_of(a, 'conduct', 'hide') = 1, 'a plain hide');
end $$;

-- ---- #2508: a ruling that lengthens a ban is told to whoever holds the mask, once ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Mv longer');
  m uuid; hit jsonb; ap uuid; moved boolean; i integer; closed jsonb;
begin
  foreach moved in array array[true, false] loop
    m := pg_temp.mask(a, 'L ' || moved);
    for i in 1..3 loop hit := infract(m, 'moderate', tests.post(m, t, 'bad ' || i), 'mv-m1'); end loop;
    perform pg_temp.expect(hit ->> 'ban' is not null, 'three moderate infractions ban');
    perform tests.become(a);
    ap := (open_appeal(m, (hit ->> 'ban')::uuid, 'No.') ->> 'appeal')::uuid;
    perform tests.unbecome();
    if moved then perform move_mask(m, b, ap, clock_timestamp()); end if;
    perform pg_temp.quiet();
    closed := close_appeal(ap, 'increased');
    perform pg_temp.expect((closed ->> 'until')::timestamptz > (select (x.payload ->> 'until')::timestamptz from acts x where x.id = (hit ->> 'ban')::uuid), 'the ban is longer: ' || closed::text);
    perform close_appeal(ap, 'increased');
    perform pg_temp.expect(pg_temp.alerts_of(a, 'ruling', 'appealAnswered') = 1, 'the appellant hears once');
    perform pg_temp.expect(pg_temp.alerts_of(b, 'ruling', 'appealAnswered') = (case when moved then 1 else 0 end)::bigint and pg_temp.alerts_of(b, 'ruling') = (case when moved then 1 else 0 end)::bigint,
      format('the mask''s holder, moved %s: %s', moved, pg_temp.alerts_of(b, 'ruling')));
    perform pg_temp.expect((select count(*) from alerts where kind = 'ruling') = (case when moved then 2 else 1 end)::bigint, 'no second alert for a mask that never moved');
  end loop;
end $$;

-- ---- #2508: a ruling that does not lengthen a ban is told to the player who appealed, and not to whoever holds the character now ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Mv shorter');
  m uuid; hit jsonb; ap uuid; verdict text; i integer; closed jsonb;
begin
  foreach verdict in array array['reduced', 'overturned', 'upheld'] loop
    update wallets set balance = 500 where account = a;
    m := pg_temp.mask(a, 'S ' || verdict);
    for i in 1..3 loop hit := infract(m, 'moderate', tests.post(m, t, 'bad ' || i), 'mv-m1'); end loop;
    perform tests.become(a);
    ap := (open_appeal(m, (hit ->> 'ban')::uuid, 'No.') ->> 'appeal')::uuid;
    perform tests.unbecome();
    perform move_mask(m, b, ap, clock_timestamp());
    perform pg_temp.quiet();
    closed := close_appeal(ap, verdict, 'So be it.');
    perform pg_temp.expect(closed ->> 'verdict' = verdict and pg_temp.alerts_of(a, 'ruling', 'appealAnswered') = 1, format('%s: the appellant hears once: %s', verdict, closed));
    perform pg_temp.expect(pg_temp.alerts_of(b, 'ruling') = 0, format('a ban %s was told to the character''s new player', verdict));
  end loop;
end $$;

-- ---- #2457: a retired character is not moved ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); t uuid := tests.thread('Mv retired'); m uuid := pg_temp.mask(a, 'R M'); p uuid; why text;
begin
  p := tests.post(m, t, 'x');
  update characters set retired_at = now() where id = m;
  why := pg_temp.said(format('select move_mask(%L, %L, %L)', m, b, p));
  perform pg_temp.expect(why = '22023 | a retired character is not moved', 'a move of a retired mask: ' || coalesce(why, 'it was taken'));
  perform pg_temp.expect((select owner from characters where id = m) = a and not exists (select 1 from character_owners where character = m and from_at > '-infinity'), 'a refused move wrote');
end $$;

-- ---- #2457: an ended card on a post is listed in the log of the player the alert told, the holder when it was ended ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c'); adm uuid := pg_temp.who('adm');
  t uuid := tests.thread('Mv ended'); th uuid := tests.thread('Mv ended thread');
  then_at timestamptz := now() - interval '3 days';
  m uuid := pg_temp.mask(a, 'C M'); own uuid := pg_temp.mask(a, 'C Own'); host uuid := pg_temp.mask(c, 'C Host');
  p uuid; cause uuid; on_post uuid; on_char uuid; on_thread uuid; lock_set uuid; spring uuid; self_play uuid; held uuid; plays uuid[]; one uuid; got text; seen bigint;
begin
  cause := tests.post(host, t, 'cause', then_at);
  p := tests.post(m, t, 'A''s post', then_at);
  perform tests.act(m, 'post', th, '{"body": "opener"}', null, then_at);
  on_post := tests.act(host, 'card', t, '{"card": "mv-plain", "message": "", "config": {}, "layer": 1}', p, then_at);
  on_char := tests.act(host, 'card', t, jsonb_build_object('card', 'mv-plain', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', m::text), cause, then_at);
  insert into play_reach (play, reach, character, ends_at, started_at) values (on_char, 'character', m, now() + interval '1 day', then_at);
  on_thread := tests.act(host, 'card', t, jsonb_build_object('card', 'mv-plain', 'message', '', 'config', '{}'::jsonb, 'reach', 'thread', 'thread', th::text), cause, then_at);
  insert into play_reach (play, reach, thread, ends_at, started_at) values (on_thread, 'thread', th, now() + interval '1 day', then_at);
  lock_set := tests.act(host, 'set', t, '{}', cause, then_at);
  spring := tests.act(host, 'spring', t, jsonb_build_object('set', lock_set::text, 'card', 'mv-snare', 'trigger', 'cast', 'did', 'lockedOut', 'locks', m::text, 'until', (now() + interval '1 day')::text), cause, then_at);
  -- A card A's other mask put on the moved mask's post is A's own cast, and nobody's "on mine" of A's.
  self_play := tests.act(own, 'card', t, '{"card": "mv-plain", "message": "", "config": {}, "layer": 2}', p, then_at);
  plays := array[on_post, on_char, on_thread, spring];
  perform move_mask(m, b, cause, now() - interval '1 day');
  foreach one in array plays || self_play loop
    perform pg_temp.quiet();
    begin
      perform tests.become(adm);
      perform reverse_card(one);
      perform tests.unbecome();
    end;
    got := (select string_agg(account::text || ':' || sub, ',' order by sub) from alerts where kind = 'cardEnded' and sub = 'onYours');
    if one = self_play then
      perform pg_temp.expect(got = b || ':onYours', 'A''s own card on the moved post tells B as the target: ' || coalesce(got, 'nobody'));
    else
      perform pg_temp.expect(got = b || ':onYours', format('the alert of play %s goes to B: %s', array_position(plays, one), coalesce(got, 'nobody')));
    end if;
  end loop;
  perform tests.become(b);
  select string_agg(array_position(plays || self_play, e.play)::text || e.side, ',' order by array_position(plays || self_play, e.play), e.side) into got from my_cards_ended e;
  perform tests.unbecome();
  perform pg_temp.expect(got = '1onMine,2onMine,3onMine,4onMine,5onMine', 'B''s log lists what B was told of: ' || coalesce(got, 'nothing'));
  perform tests.become(a);
  select string_agg(array_position(plays || self_play, e.play)::text || e.side, ',' order by array_position(plays || self_play, e.play), e.side) into got from my_cards_ended e;
  perform tests.unbecome();
  perform pg_temp.expect(got = '5cast', 'A''s log lists its own cast alone: ' || coalesce(got, 'nothing'));
  -- The mask back with A: what ended while B held it stays B's.
  perform move_mask(m, a, cause, clock_timestamp());
  perform tests.become(a);
  select count(*) into seen from my_cards_ended e where e.side = 'onMine';
  perform tests.unbecome();
  perform pg_temp.expect(seen = 0, format('A, the mask back, lists ends told to B: %s', seen));
end $$;

-- ---- #2457: the player who set a trap, then lost the character that set it, reads why it cannot be taken back ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b'); c uuid := pg_temp.who('c');
  t uuid := tests.thread('Mv take back');
  m uuid := pg_temp.mask(a, 'K M'); other uuid := pg_temp.mask(a, 'K Other'); host uuid := pg_temp.mask(c, 'K Host');
  p uuid; p2 uuid; s uuid; s2 uuid; till text; why text; yours constant text := 'P0001 | the character that set that card is no longer yours, so it can''t be taken back; it ends by itself on ';
  plays constant text := '42501 | you do not play that character | kayfabb.refusal';
begin
  p := tests.post(m, t, 'trapped');
  p2 := tests.post(m, t, 'trapped two');
  insert into card_ledger (account, card, kind, price) values (a, 'mv-plain', 'bought', 0), (a, 'mv-plain', 'bought', 0);
  s := (set_card(a, 'mv-plain', m, p, '{}', 0) ->> 'id')::uuid;
  s2 := (set_card(a, 'mv-plain', m, p2, '{}', 0) ->> 'id')::uuid;
  till := (select to_char(f.ends_at at time zone 'UTC', 'FMMon FMDD, YYYY') from face_down f where f.play = s);
  -- Waiting, and still A's: as before.
  insert into pound_stays (character, owner, class_key, act) values (m, a, 'alpha', p);
  why := pg_temp.said(format('select take_back(%L, %L, %L)', a, m, s));
  perform pg_temp.expect(why = '55000 | that character is in the Pound; you can take it back from My characters | kayfabb.refusal', 'a waiting setter: ' || coalesce(why, 'it was taken'));
  insert into pound_leaves (stay, how) select id, 'reclaim' from pound_stays where character = m;
  perform move_mask(m, b, p, clock_timestamp());
  why := pg_temp.said(format('select take_back(%L, %L, %L)', a, m, s));
  perform pg_temp.expect(why = yours || till || ' | kayfabb.refusal', 'A through the setter it lost: ' || coalesce(why, 'it was taken'));
  why := pg_temp.said(format('select take_back(%L, %L, %L)', a, other, s));
  perform pg_temp.expect(why = yours || till || ' | kayfabb.refusal', 'A through another mask: ' || coalesce(why, 'it was taken'));
  -- A caller who set nothing there gets played_by's answer first.
  why := pg_temp.said(format('select take_back(%L, %L, %L)', c, m, s));
  perform pg_temp.expect(why = plays, 'a stranger through a mask not theirs: ' || coalesce(why, 'it was taken'));
  -- A back that is over is no back to anyone.
  insert into acts (character, kind, thread, target_act_id, payload) values (m, 'take_back', t, p2, jsonb_build_object('set', s2::text));
  why := pg_temp.said(format('select take_back(%L, %L, %L)', a, m, s2));
  perform pg_temp.expect(why = plays, 'A, a back that is over: ' || coalesce(why, 'it was taken'));
  -- Nor is one whose time has passed: it is not said to end on a date behind it.
  set constraints all immediate;
  set constraints all deferred;
  alter table face_down disable trigger face_down_no_update;
  update face_down f set ends_at = now() - interval '1 day' where f.play = s;
  alter table face_down enable always trigger face_down_no_update;
  why := pg_temp.said(format('select take_back(%L, %L, %L)', a, m, s));
  perform pg_temp.expect(why = plays, 'A, a back whose time has passed: ' || coalesce(why, 'it was taken'));
end $$;

-- ---- The log's duel line: the log says since when the caller has held each character that was ever away ----
do $$
declare
  a uuid := pg_temp.who('a'); b uuid := pg_temp.who('b');
  t uuid := tests.thread('Mv held');
  m uuid := pg_temp.mask(a, 'H M'); steady uuid := pg_temp.mask(a, 'H Steady'); back timestamptz := now() - interval '1 day'; p uuid; got jsonb; theirs jsonb;
begin
  p := tests.post(steady, t, 'x');
  perform move_mask(m, b, p, now() - interval '2 days');
  perform move_mask(m, a, p, back);
  perform tests.become(a);
  got := log_page(null) -> 'heldSince';
  perform tests.become(b);
  theirs := log_page(null) -> 'heldSince';
  perform tests.unbecome();
  -- Earlier parts moved masks of these players too, so only this part's two are asked about.
  perform pg_temp.expect((select string_agg(x ->> 'character' || ' ' || ((x ->> 'at')::timestamptz = back), ',') from jsonb_array_elements(got) x where x ->> 'character' in (m::text, steady::text)) = m || ' true',
    'A''s held since: ' || coalesce(got::text, 'none'));
  perform pg_temp.expect(theirs is not null and not exists (select 1 from jsonb_array_elements(theirs) x where x ->> 'character' in (m::text, steady::text)), 'B holds neither: ' || coalesce(theirs::text, 'none'));
end $$;
