-- The Pound, Task 7 (docs/plans/2026-12-21-the-pound-plan.md): give_up and reclaim, and what a waiting mask cannot do. The functions are not granted yet, so a caller
-- is the file's own role with the caller's claim set. That a signed-in player cannot run them yet is not asserted: Task 16 grants them, and this test stays. A race runs first, on rows it commits.
--
-- Not decided by the Spec, so not asserted: the other refusals' SQLSTATEs; the Pound thread's title; where an announced Turn's Act goes; what `here` does for a waiting mask
-- (refuse, or write nothing) as long as no box lists it; the order in which refusals that both apply are made.
--
-- The last block is a card played on a waiting mask. An ordinary card lands. A duel card (Loser Leaves Town: card_kinds.duel) is refused; that part is guarded on the column
-- existing and goes through dynamic SQL, so it runs only once that build is in, and on a database without the column it is skipped.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.open_stays(mask uuid) returns bigint language sql as $$
  select count(*) from pound_stays s where s.character = mask and not exists (select 1 from pound_leaves l where l.stay = s.id) $$;
create function pg_temp.written() returns text language sql as $$
  select concat_ws(',', (select count(*) from acts), (select count(*) from pound_stays), (select count(*) from pound_leaves), (select count(*) from threads)) $$;
-- What a refusal says, having written nothing.
create function pg_temp.refused(who uuid, stmt text, words text, what text) returns void language plpgsql as $$
declare before_ text := pg_temp.written(); why text;
begin
  perform pg_temp.as_(who);
  why := pg_temp.err(stmt);
  if why is null or position(words in why) = 0 then raise exception '%: %', what, coalesce(why, 'it was taken'); end if;
  if pg_temp.written() <> before_ then raise exception '%: something was written', what; end if;
end $$;
create function pg_temp.names(box jsonb) returns text language sql as $$
  select coalesce(string_agg(x ->> 'id', ','), '') from jsonb_array_elements(box -> 'names') x $$;

-- ---- A give-up, a reclaim and another account's attempt at once leave one open stay at most ----
do $$
declare
  url text := current_setting('kayfabb.scratch_url');
  round integer; a uuid; b uuid; m uuid; said text; got text[]; conn text; stmts text[]; whos uuid[]; i integer; tries integer; waiting integer;
begin
  perform tests.commit($sql$
    create function tests.pound_racer(who uuid, stmt text) returns text language plpgsql as $f$
    begin
      perform set_config('lock_timeout', '20s', true);
      perform pg_advisory_xact_lock_shared(4243);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
      execute stmt;
      return null;
    exception when others then return sqlerrm;
    end $f$
  $sql$);
  for round in 1 .. 8 loop
    a := gen_random_uuid(); b := gen_random_uuid(); m := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, %4$L), (%2$L, %5$L);
      insert into accounts (id) values (%1$L), (%2$L);
      insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, %6$L, now(), now());
      insert into class_history (character, class_key, started_at) values (%3$L, 'alpha', now());
    $sql$, a, b, m, 'gv-ra-' || round || '@test.invalid', 'gv-rb-' || round || '@test.invalid', 'Gv Raced ' || round));
    perform tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform give_up(%L); end $f$ $sql$, jsonb_build_object('sub', a, 'role', 'authenticated'), m));
    stmts := array[format('select reclaim(%L)', m), format('select give_up(%L)', m), format('select reclaim(%L)', m)];
    whos := array[a, a, b];
    got := array[]::text[];
    perform pg_advisory_lock(4243);
    for i in 1 .. 3 loop
      perform extensions.dblink_connect('pound_' || i, url);
      perform extensions.dblink_send_query('pound_' || i, format('select tests.pound_racer(%L, %L)', whos[i], stmts[i]));
    end loop;
    tries := 0;
    loop
      select count(*) into waiting from pg_locks l where l.locktype = 'advisory' and l.objid = 4243 and not l.granted and l.database = (select oid from pg_database where datname = current_database());
      exit when waiting >= 3;
      tries := tries + 1;
      if tries > 1200 then raise exception 'the three racers never reached the barrier'; end if;
      perform pg_sleep(0.025);
    end loop;
    perform pg_advisory_unlock(4243);
    for i in 1 .. 3 loop
      select r.said into said from extensions.dblink_get_result('pound_' || i) as r(said text);
      got := array_append(got, said);
      perform * from extensions.dblink_get_result('pound_' || i) as r(said text);
      perform extensions.dblink_disconnect('pound_' || i);
    end loop;
    if pg_temp.open_stays(m) > 1 then raise exception 'round %: % open stays: %', round, pg_temp.open_stays(m), got; end if;
    if got[3] is null then raise exception 'round %: another account''s attempt was taken: %', round, got; end if;
    if exists (select 1 from pound_stays where character = m and owner = b) then raise exception 'round %: a stay is the other account''s', round; end if;
  end loop;
end $$;

do $$
declare
  a uuid := tests.account('gv-a'); b uuid := tests.account('gv-b'); c uuid := tests.account('gv-c'); adm uuid := tests.account('gv-adm');
  t uuid; m uuid; m2 uuid; m3 uuid; m4 uuid; m5 uuid; banned uuid; bm uuid; theirs uuid; young uuid; gone uuid; csay uuid;
  answer jsonb; act jsonb; thr uuid; stay uuid; trapped uuid; target uuid; why text; n bigint; quote jsonb; box jsonb; inf uuid; newer uuid;
begin
  insert into admins (account) values (adm);
  insert into gear_kinds (key, rarity) values ('gv-hat', 'common');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('gv-quoter', 'Gv Quoter', 'salty', 'uncommon', 'cast', '{post}', null), ('gv-cast', 'Gv Cast', 'sweet', 'common', 'cast', '{post}', null);
  -- A season of this file's own, so the thread the race made in the first is not in the way.
  update seasons set ends_at = now() - interval '1 hour' where ends_at is null;
  insert into seasons (number, starts_at) values (2, now() - interval '1 hour');
  t := tests.thread('Gv');
  m := tests.character(a, 'Gvvwaiter', 'alpha', now() - interval '1 day');
  m2 := tests.character(a, 'Gv Second');
  m3 := tests.character(a, 'Gv Trapper');
  banned := tests.character(a, 'Gv Banned');
  young := tests.waiting(a, 'Gv Young');
  gone := tests.character(a, 'Gv Retired');
  csay := tests.character(c, 'Gv Cee');
  theirs := tests.character(b, 'Gv Theirs');
  update characters set retired_at = now() where id = gone;
  -- The mask's class changed since it was made.
  insert into class_history (character, class_key, started_at) values (m, 'beta', now() - interval '1 second');
  insert into pending_turns (character, class_key, loudness) values (m, 'alpha', 'silent');
  perform tests.queue_old_turn(m2, 'beta');
  insert into gear_worn (character, layer, gear, x, y, w, turn) values (m, 0, 'gv-hat', 0.5, 0.5, 0.5, 0);
  insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (m, 'index', null, null, now(), now(), now());
  target := tests.post(csay, t, 'Something to react to.');

  -- ---- Refusals, with nothing written ----
  perform pg_temp.refused(a, format('select give_up(%L)', theirs), 'you do not play that character', 'another player''s mask');
  perform pg_temp.refused(a, format('select give_up(%L)', young), 'that character debuts at the next settlement', 'a mask that has not debuted');
  perform pg_temp.refused(a, format('select give_up(%L)', gone), 'that character is retired; an admin can restore it', 'a retired mask');
  if exists (select 1 from pound_stays where character in (theirs, young, gone)) then raise exception 'a refused give_up opened a stay'; end if;

  -- ---- give_up ----
  perform pg_temp.as_(a);
  answer := give_up(m);
  act := answer -> 'act';
  if act ->> 'kind' is distinct from 'give_up' or act ->> 'character' is distinct from m::text or act -> 'payload' is distinct from '{}'::jsonb then raise exception 'the give_up Act: %', answer; end if;
  thr := (act ->> 'thread')::uuid;
  if answer -> 'thread' ->> 'id' is distinct from thr::text then raise exception 'the first give_up of a season does not answer its thread: %', answer; end if;
  if not exists (select 1 from threads th join boards bd on bd.id = th.board where th.id = thr and bd.is_system) then raise exception 'the Pound thread is not on The System''s board'; end if;
  if (select count(*) from pound_stays where character = m and owner = a and class_key = 'beta' and pound_stays.act = (answer -> 'act' ->> 'id')::uuid) is distinct from 1 or pg_temp.open_stays(m) <> 1 then
    raise exception 'the stay is not open with the caller, the class held and the Act';
  end if;
  if waiting(m) is distinct from true then raise exception 'the mask is not waiting'; end if;
  if exists (select 1 from pending_turns where character = m) then raise exception 'a silent pending Turn stayed'; end if;
  if exists (select 1 from gear_worn where character = m) or exists (select 1 from presence where character = m) then raise exception 'the mask''s gear or presence stayed'; end if;

  -- A second mask: the same thread, no new one; an announced Turn stays.
  answer := give_up(m2);
  if answer -> 'thread' is distinct from 'null'::jsonb then raise exception 'a later give_up answers a thread: %', answer; end if;
  if answer -> 'act' ->> 'thread' is distinct from thr::text then raise exception 'a later give_up used another thread'; end if;
  if not exists (select 1 from pending_turns where character = m2 and loudness = 'announced') then raise exception 'an announced pending Turn was deleted'; end if;

  -- A banned and warned mask goes like any other.
  perform set_config('kayfabb.warn_writer', 'on', true);
  bm := tests.post(banned, t, 'Bad.');
  inf := tests.act(null, 'infraction', t, jsonb_build_object('character', banned, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', (select board from threads where id = t),
                    'about_act', bm, 'visit_act', null, 'staff', 'gv-mod', 'expires_at', (now() + interval '14 days')::text));
  perform tests.act(null, 'ban', t, jsonb_build_object('character', banned, 'days', 3, 'until', (now() + interval '3 days')::text, 'infraction_act', inf, 'season', 2));
  perform set_config('kayfabb.warn_writer', '', true);
  if banned_until(banned) is null then raise exception 'the fixture''s ban does not hold'; end if;
  answer := give_up(banned);
  if answer -> 'act' ->> 'kind' is distinct from 'give_up' then raise exception 'a banned mask was not given up: %', answer; end if;

  perform pg_temp.refused(a, format('select give_up(%L)', m), 'that character is already in the Pound', 'a mask already waiting');

  -- ---- While it waits ----
  perform pg_temp.refused(a, format('select post(%L, %L, %L)', t, m, 'Hi.'), 'that character is in the Pound; you can take it back from My characters', 'a post through a waiting mask');
  perform pg_temp.refused(a, format('select react(%L, %L, %L)', target, m, 'up'), 'that character is in the Pound; you can take it back from My characters', 'a reaction through a waiting mask');
  perform pg_temp.refused(a, format('select turn(%L, %L, %L, false, false)', m, 'alpha', 'silent'), 'that character is in the Pound; you can take it back from My characters', 'a Turn of a waiting mask');
  insert into card_ledger (account, card, kind, price) values (a, 'gv-cast', 'bought', 0);
  perform pg_temp.refused(a, format('select play_card(%L, %L, %L, %L, %L, 0, %L)', a, 'gv-cast', m, target, '{}', ''), 'that character is in the Pound; you can take it back from My characters', 'a card through a waiting mask');

  -- In no presence box, and suggested by no mention.
  perform pg_temp.as_(a);
  perform pg_temp.err(format('select here(%L, null, %L)', 'index', m));
  perform pg_temp.err(format('select here(%L, %L, %L)', 'thread', t, m));
  if position(m::text in pg_temp.names(presence_box('index', null))) > 0 or position(m::text in pg_temp.names(presence_box('thread', t))) > 0 then raise exception 'a waiting mask is listed as present'; end if;
  if exists (select 1 from jsonb_array_elements(search_suggest('Gvvwaiter', array['characters'], null, false, 8) -> 'characters') x where x ->> 'id' = m::text) then
    raise exception 'a waiting mask is suggested';
  end if;

  -- ---- reclaim refuses a mask that is not waiting, and another player's stay, in the same words ----
  perform pg_temp.refused(a, format('select reclaim(%L)', m3), 'that character is not yours to take back', 'a mask that is not waiting');
  perform pg_temp.refused(b, format('select reclaim(%L)', m), 'that character is not yours to take back', 'another player''s waiting mask');

  -- Its player makes a new character in its slot, and the full roster then stops a reclaim.
  for n in 1 .. 6 - (select count(*) from characters ch where ch.owner = a and ch.retired_at is null and not waiting(ch.id)) loop
    perform tests.character(a, 'Gv Filler ' || n);
  end loop;
  perform pg_temp.as_(a);
  why := pg_temp.err(format('select give_up(%L)', m3));
  if why is not null then raise exception 'give_up with a full roster: %', why; end if;
  perform pg_temp.as_(a);
  why := pg_temp.err(format('select create_character(%L, %L)', 'Gv In Its Slot', 'alpha'));
  if why is not null then raise exception 'a waiting mask''s slot cannot be filled: %', why; end if;
  newer := (select id from characters where name = 'Gv In Its Slot');
  perform pg_temp.refused(a, format('select reclaim(%L)', m), 'your roster is full; giving up another character frees a slot', 'a reclaim with a full roster');

  -- ---- reclaim ----
  perform pg_temp.as_(a);
  perform give_up(newer);
  n := (select count(*) from class_history where character = m);
  answer := reclaim(m);
  if answer -> 'waits' is distinct from 'false'::jsonb then raise exception 'reclaim: %', answer; end if;
  act := answer -> 'act';
  if act ->> 'kind' is distinct from 'reclaim' or act ->> 'character' is distinct from m::text or act -> 'payload' is distinct from '{}'::jsonb or act ->> 'thread' is distinct from thr::text then
    raise exception 'the reclaim Act: %', answer;
  end if;
  if answer -> 'thread' is distinct from 'null'::jsonb then raise exception 'a reclaim in a season with its thread answers one: %', answer; end if;
  if pg_temp.open_stays(m) <> 0 or waiting(m) is distinct from false
     or (select count(*) from pound_leaves l join pound_stays s on s.id = l.stay where s.character = m and l.how = 'reclaim' and l.act = (answer -> 'act' ->> 'id')::uuid) is distinct from 1 then
    raise exception 'the reclaim did not close the stay';
  end if;
  if (select count(*) from class_history where character = m) is distinct from n or (select class_key from class_now(m, 'infinity')) is distinct from 'beta' then raise exception 'reclaim changed the mask''s class'; end if;
  if (select owner from characters where id = m) is distinct from a then raise exception 'reclaim changed the owner'; end if;
  why := pg_temp.err(format('select post(%L, %L, %L)', t, m, 'Back.'));
  if why is not null then raise exception 'a taken-back mask cannot post: %', why; end if;

  -- ---- A trap it set springs nothing while it waits, and again once taken back ----
  perform give_up((select id from characters where name = 'Gv Filler 1'));
  answer := reclaim(m3);
  insert into card_ledger (account, card, kind, price) values (a, 'gv-quoter', 'bought', 0);
  trapped := tests.post(m3, t, 'A trapped post.');
  perform set_card(a, 'gv-quoter', m3, trapped, '{}', 0);
  perform pg_temp.as_(a);
  perform give_up(m3);
  perform pg_temp.as_(c);
  quote := post(t, csay, 'Quoting while it waits.', trapped);
  if quote -> 'sprung' is not null or exists (select 1 from acts where kind = 'spring' and target_act_id = trapped) then raise exception 'a waiting mask''s trap sprang: %', quote; end if;
  perform pg_temp.as_(a);
  perform give_up((select id from characters where name = 'Gv Filler 2'));
  perform reclaim(m3);
  perform pg_temp.as_(c);
  quote := post(t, csay, 'Quoting after.', trapped);
  if quote -> 'sprung' is null or (select count(*) from acts where kind = 'spring' and target_act_id = trapped) is distinct from 1 then raise exception 'the trap did not spring once the mask was back: %', quote; end if;

  -- ---- An admin retires a waiting mask ----
  perform pg_temp.as_(a);
  stay := (select s.id from pound_stays s where s.character = m2 and not exists (select 1 from pound_leaves l where l.stay = s.id));
  perform tests.become(adm);
  why := pg_temp.err(format('select retire_character(%L)', m2));
  perform tests.unbecome();
  if why is not null then raise exception 'retiring a waiting mask: %', why; end if;
  if (select how from pound_leaves where pound_leaves.stay = (select s.id from pound_stays s where s.character = m2)) is distinct from 'retired' or waiting(m2) is distinct from false then
    raise exception 'retiring did not close the stay as retired';
  end if;
  perform pg_temp.refused(a, format('select reclaim(%L)', m2), '', 'a reclaim of a retired mask');
  -- A's roster: fill to six, then a restore asks for a slot.
  for n in 1 .. 6 - (select count(*) from characters ch where ch.owner = a and ch.retired_at is null and not waiting(ch.id)) loop
    perform tests.character(a, 'Gv More ' || n);
  end loop;
  perform tests.become(adm);
  why := pg_temp.err(format('select restore_character(%L)', m2));
  perform tests.unbecome();
  if why is null or why not like '%its player already runs 6 characters%' then raise exception 'restoring onto a full roster: %', coalesce(why, 'taken'); end if;

  -- ---- The next season makes its own thread ----
  update seasons set ends_at = now() - interval '1 minute' where ends_at is null;
  insert into seasons (number, starts_at) values (3, now() - interval '1 minute');
  perform pg_temp.as_(a);
  answer := give_up((select id from characters where name = 'Gv More 1'));
  if answer -> 'thread' ->> 'id' is null or answer -> 'thread' ->> 'id' = thr::text or answer -> 'act' ->> 'thread' is distinct from answer -> 'thread' ->> 'id' then
    raise exception 'a new season''s first give_up did not make its thread: %', answer;
  end if;

  if has_function_privilege('anon', 'give_up(uuid)', 'execute') or has_function_privilege('anon', 'reclaim(uuid)', 'execute') then raise exception 'a visitor can run give_up or reclaim'; end if;
end $$;

-- ---- A card played on a waiting mask: an ordinary one lands; a duel card, where the database has duels, is refused ----
do $$
declare
  a uuid; b uuid; waiter uuid; own uuid; theirs uuid; t uuid; post uuid; who uuid; through uuid; stmt text; duels boolean; before text; after text; landed jsonb;
  code text; words text; hint text; wanted text := 'Gd Waiter is waiting in the Pound and earns no Aura, so it cannot be in Gd Duel';
begin
  duels := exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'card_kinds' and column_name = 'duel');
  a := tests.account('gd-a');
  b := tests.account('gd-b');
  waiter := tests.character(a, 'Gd Waiter');
  own := tests.character(a, 'Gd Own');
  theirs := tests.character(b, 'Gd Stranger');
  t := tests.thread('Gd');
  post := tests.post(waiter, t, 'Written before the Pound.');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('gd-mark', 'Gd Mark', 'salty', 'uncommon', 'cast', '{character}', interval '1 day');
  insert into card_ledger (account, card, kind, price) values (a, 'gd-mark', 'bought', 0), (b, 'gd-mark', 'bought', 0);
  perform pg_temp.as_(a);
  perform give_up(waiter);
  if waiting(waiter) is distinct from true then raise exception 'the mask is not waiting'; end if;

  landed := play_card(b, 'gd-mark', theirs, waiter, '{}', 0, '', 'character', post);
  if not exists (select 1 from acts where id = (landed ->> 'id')::uuid and kind = 'card') then raise exception 'an ordinary card on a waiting mask did not land: %', landed; end if;

  if not duels then return; end if;
  execute $q$insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('gd-duel', 'Gd Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}')$q$;
  insert into card_ledger (account, card, kind, price) values (a, 'gd-duel', 'bought', 0), (b, 'gd-duel', 'bought', 0);
  foreach through in array array[own, theirs] loop
    who := case when through = own then a else b end;
    stmt := format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', who, 'gd-duel', through, waiter, '{}', '', 'character', post);
    execute $q$select (select count(*) from acts) || ' Acts, ' || (select count(*) from play_reach) || ' reaches, ' || (select count(*) from duel_sides) || ' duel sides'$q$ into before;
    code := null; words := null; hint := null;
    begin
      execute stmt;
    exception when others then
      get stacked diagnostics code = returned_sqlstate, words = message_text, hint = pg_exception_hint;
    end;
    if words is null then raise exception 'a duel card on a waiting mask landed (caster %)', case when through = own then 'the giver''s own other character' else 'a stranger''s' end; end if;
    if code is distinct from '22023' or hint is distinct from 'kayfabb.refusal' or words is distinct from wanted then
      raise exception 'a duel card on a waiting mask is refused otherwise: % "%" hint "%", not 22023 "%"', code, words, hint, wanted;
    end if;
    execute $q$select (select count(*) from acts) || ' Acts, ' || (select count(*) from play_reach) || ' reaches, ' || (select count(*) from duel_sides) || ' duel sides'$q$ into after;
    if after is distinct from before then raise exception 'a refused duel card wrote something: % then %', before, after; end if;
    if card_held(who, 'gd-duel') is distinct from 1 then raise exception 'a refused duel card left the hand: % held', card_held(who, 'gd-duel'); end if;
  end loop;

  perform pg_temp.as_(a);
  perform reclaim(waiter);
  begin
    execute stmt;
    words := null;
  exception when others then
    get stacked diagnostics words = message_text;
  end;
  if words = wanted then raise exception 'a duel card on a reclaimed mask is still refused for the Pound: %', words; end if;
end $$;
