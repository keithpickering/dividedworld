-- Giving up, waiting and taking back (supabase/migrations/0540_the_pound.sql; docs/plans/2026-12-21-the-pound-plan.md, Task 7), beside 0519-the-pound.acceptance.sql, which holds give_up and reclaim end to end, the
-- race of the two with another account, and a duel card on a waiting mask. This file holds what that one leaves open: the refusals that must tell nothing, the Acts only the two writers make, what a waiting mask's traps,
-- presence, presents, trophies and settlement do, the Turns, the times of a stay, and the races with the roster, a Turn and an admin. The accounts, masks and cards are this file's own (pd..., Pd ...). Races first.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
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
create function pg_temp.says(stmt text, words text, what text) returns void language plpgsql as $$
declare why text := pg_temp.said(stmt);
begin
  if why is null or position(words in why) = 0 then raise exception '%: %', what, coalesce(why, 'it was taken'); end if;
end $$;
create function pg_temp.open_stays(mask uuid) returns bigint language sql as $$
  select count(*) from pound_stays s where s.character = mask and not exists (select 1 from pound_leaves l where l.stay = s.id) $$;
-- Committed: an account, and a debuted mask of it with a class.
create function pg_temp.committed_mask(who uuid, mask uuid, name text) returns void language plpgsql as $$
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'pd-' || %1$L || '@test.invalid') on conflict do nothing;
    insert into accounts (id) values (%1$L) on conflict do nothing;
    insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, %3$L, now(), now());
    insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now());
  $sql$, who, mask, name));
end $$;
create function pg_temp.commit_given_up(who uuid, mask uuid) returns void language sql as $$
  select tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform give_up(%L); end $f$ $sql$, jsonb_build_object('sub', who, 'role', 'authenticated'), mask)) $$;
-- One statement run as `who`'s signed-in caller by the file's own role (the functions are not granted), for a race; null, or what it raised.
do $$ begin
  perform tests.commit($sql$
    create function tests.pd_racer(who uuid, stmt text) returns text language plpgsql as $f$
    begin
      perform set_config('lock_timeout', '20s', true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
      execute stmt;
      return null;
    exception when others then return sqlerrm;
    end $f$
  $sql$);
end $$;
-- `holder` runs and stays uncommitted; `stmt` is sent beside it and seen to wait on a lock (or to answer), then the holder commits. Answers what `stmt` raised, or null.
create function pg_temp.behind(holder_who uuid, holder text, who uuid, stmt text, what text) returns text language plpgsql as $$
declare url text := current_setting('kayfabb.scratch_url'); tries integer := 0; got text;
begin
  perform extensions.dblink_connect('pd_h', url);
  perform extensions.dblink_connect('pd_c', url);
  perform extensions.dblink_exec('pd_h', 'begin');
  perform * from extensions.dblink('pd_h', format('select tests.pd_racer(%L, %L)', holder_who, holder)) as x(n text) where x.n is not null;
  perform extensions.dblink_send_query('pd_c', format('select /* pd_c */ tests.pd_racer(%L, %L)', who, stmt));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%pd_c%' and pid <> pg_backend_pid() and wait_event_type = 'Lock') or extensions.dblink_is_busy('pd_c') = 0;
    tries := tries + 1;
    if tries > 1200 then raise exception '%: it neither waited nor answered', what; end if;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('pd_h', 'commit');
  select r into got from extensions.dblink_get_result('pd_c') as x(r text);
  perform * from extensions.dblink_get_result('pd_c') as x(r text);
  perform extensions.dblink_disconnect('pd_h');
  perform extensions.dblink_disconnect('pd_c');
  return got;
end $$;

-- ---- Two players' first give-ups of a season at once make one Pound thread ----
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); m uuid := gen_random_uuid(); n uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_mask(a, m, 'Pd First Of Season');
  perform pg_temp.committed_mask(b, n, 'Pd Also First');
  perform tests.commit('update seasons set pound_thread = null where ends_at is null');
  got := pg_temp.behind(a, format('select give_up(%L)', m), b, format('select give_up(%L)', n), 'a first give-up behind another');
  perform pg_temp.expect(got is null and pg_temp.open_stays(m) = 1 and pg_temp.open_stays(n) = 1, format('two first give-ups: %s', coalesce(got, 'a stay is missing')));
  perform pg_temp.expect((select count(distinct x.thread) from pound_stays s join acts x on x.id = s.act where s.character in (m, n)) = 1, 'two first give-ups of a season made two Pound threads');
end $$;

-- ---- A give-up waits for what holds the mask's row, and a settlement that holds its silent Turn ----
do $$
declare a uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'pd-adm-' || %1$L || '@test.invalid'); insert into accounts (id) values (%1$L); insert into admins (account) values (%1$L)$sql$, adm));
  perform pg_temp.committed_mask(a, m, 'Pd Retiring');
  got := pg_temp.behind(adm, format('select retire_character(%L)', m), a, format('select give_up(%L)', m), 'a give-up behind a retirement');
  perform pg_temp.expect(got = 'that character is retired; an admin can restore it', format('a give-up behind a retirement: %s', coalesce(got, 'taken')));
  perform pg_temp.expect(pg_temp.open_stays(m) = 0, 'a retired mask was left with an open stay');
  -- A settlement's masks_change lands the silent Turn and is not yet committed: the stay holds the class the mask ends up with.
  a := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m, 'Pd Landing');
  perform tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform turn(%L, 'beta', 'silent', false, false); end $f$ $sql$, jsonb_build_object('sub', a, 'role', 'authenticated'), m));
  got := pg_temp.behind(a, 'select masks_change(clock_timestamp())', a, format('select give_up(%L)', m), 'a give-up behind a masks_change');
  perform pg_temp.expect(got is null and (select c.class_key from class_now(m, 'infinity') c) = 'beta', format('setup: the Turn did not land beside the give-up: %s', got));
  perform pg_temp.expect((select s.class_key from pound_stays s where s.character = m) = 'beta', format('the stay''s class is %s, the mask''s is beta', (select s.class_key from pound_stays s where s.character = m)));
end $$;

-- ---- A reclaim and a creation at once never pass the cap; a Turn and a retirement behind a give-up or a reclaim see it ----
do $$
declare
  a uuid; m uuid; adm uuid := gen_random_uuid(); got text; cap integer := (setting('charactersPerPlayer'))::integer; i integer; held integer;
begin
  -- A roster of the cap with one of them waiting: one slot, which a reclaim and a creation both want.
  a := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m, 'Pd Cap Waiter');
  perform pg_temp.commit_given_up(a, m);
  for i in 1 .. cap - 1 loop perform pg_temp.committed_mask(a, gen_random_uuid(), 'Pd Cap ' || i); end loop;
  got := pg_temp.behind(a, format('select create_character(%L, %L)', 'Pd Cap New', 'alpha'), a, format('select reclaim(%L)', m), 'reclaim behind a creation');
  select count(*) into held from characters c where c.owner = a and c.retired_at is null and not waiting(c.id);
  perform pg_temp.expect(held <= cap, format('a creation and a reclaim at once hold %s masks of %s', held, cap));
  perform pg_temp.expect(got = 'your roster is full; giving up another character frees a slot', format('a reclaim behind a creation: %s', coalesce(got, 'taken')));
  -- And the other way round.
  a := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m, 'Pd Cap Other');
  perform pg_temp.commit_given_up(a, m);
  for i in 1 .. cap - 1 loop perform pg_temp.committed_mask(a, gen_random_uuid(), 'Pd Cap Other ' || i); end loop;
  got := pg_temp.behind(a, format('select reclaim(%L)', m), a, format('select create_character(%L, %L)', 'Pd Cap Late', 'alpha'), 'a creation behind a reclaim');
  select count(*) into held from characters c where c.owner = a and c.retired_at is null and not waiting(c.id);
  perform pg_temp.expect(held <= cap and got is not null, format('a reclaim and a creation at once hold %s masks of %s: %s', held, cap, coalesce(got, 'taken')));

  -- A Turn asked while the give-up is uncommitted is refused once it commits, and leaves nothing to land on the waiting mask.
  a := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m, 'Pd Turner');
  got := pg_temp.behind(a, format('select give_up(%L)', m), a, format('select turn(%L, %L, %L, false, false)', m, 'beta', 'silent'), 'a Turn behind a give-up');
  perform pg_temp.expect(got = 'that character is in the Pound; you can take it back from My characters', format('a Turn behind a give-up: %s', coalesce(got, 'taken')));
  perform pg_temp.expect(not exists (select 1 from pending_turns p where p.character = m), 'a silent Turn was written for a mask given up while it waited');

  -- An admin's retirement behind a reclaim, and a reclaim behind a retirement: one stay, closed once, and a retired mask is not taken back.
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'pd-adm-' || %1$L || '@test.invalid'); insert into accounts (id) values (%1$L); insert into admins (account) values (%1$L)$sql$, adm));
  a := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m, 'Pd Retired Late');
  perform pg_temp.commit_given_up(a, m);
  got := pg_temp.behind(a, format('select reclaim(%L)', m), adm, format('select retire_character(%L)', m), 'a retirement behind a reclaim');
  perform pg_temp.expect(got is null and pg_temp.open_stays(m) = 0, format('a retirement behind a reclaim: %s', got));
  perform pg_temp.expect((select count(*) from pound_leaves l join pound_stays s on s.id = l.stay where s.character = m) = 1, 'the stay was left twice');
  a := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m, 'Pd Retired First');
  perform pg_temp.commit_given_up(a, m);
  got := pg_temp.behind(adm, format('select retire_character(%L)', m), a, format('select reclaim(%L)', m), 'a reclaim behind a retirement');
  perform pg_temp.expect(got = 'that character is not yours to take back', format('a reclaim behind a retirement: %s', coalesce(got, 'taken')));
  perform pg_temp.expect((select string_agg(l.how, ',') from pound_leaves l join pound_stays s on s.id = l.stay where s.character = m) = 'retired', 'the retirement did not close the stay as retired');
end $$;

-- ---- A reclaim of what is not the caller's is one refusal, asked for before any lock ----
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); m uuid := gen_random_uuid(); url text := current_setting('kayfabb.scratch_url'); got text;
begin
  perform pg_temp.committed_mask(a, m, 'Pd Held');
  perform pg_temp.committed_mask(b, gen_random_uuid(), 'Pd Stranger');
  perform pg_temp.commit_given_up(a, m);
  -- The mask's row is held by another session: a stranger's reclaim answers at once, as for any mask.
  perform extensions.dblink_connect('pd_h', url);
  perform extensions.dblink_exec('pd_h', 'begin');
  perform * from extensions.dblink('pd_h', format('select id::text from characters where id = %L for no key update', m)) as x(n text);
  perform set_config('lock_timeout', '1s', true);
  perform pg_temp.as_(b);
  got := pg_temp.said(format('select reclaim(%L)', m));
  perform extensions.dblink_exec('pd_h', 'rollback');
  perform extensions.dblink_disconnect('pd_h');
  perform pg_temp.expect(got = '42501 | that character is not yours to take back | kayfabb.refusal', format('a stranger''s reclaim of a held row: %s', coalesce(got, 'taken')));
  -- A give-up takes the account's row before the mask's, the order a creation takes them, so it waits while another write of the account holds it.
  perform extensions.dblink_connect('pd_h', url);
  perform extensions.dblink_exec('pd_h', 'begin');
  perform * from extensions.dblink('pd_h', format('select id::text from accounts where id = %L for no key update', b)) as x(n text);
  perform set_config('lock_timeout', '1s', true);
  got := pg_temp.said(format('select give_up(%L)', (select c.id from characters c where c.owner = b limit 1)));
  perform extensions.dblink_exec('pd_h', 'rollback');
  perform extensions.dblink_disconnect('pd_h');
  perform pg_temp.expect(got like '55P03 %', format('a give-up beside a held account row: %s', coalesce(got, 'taken')));
end $$;

do $$
declare
  a uuid := tests.account('pd-a'); b uuid := tests.account('pd-b'); barred uuid := tests.account('pd-barred'); adm uuid := tests.account('pd-adm2');
  t uuid; m uuid; own uuid; theirs uuid; other uuid; bm uuid; staffer uuid; refusal text; x text; answer jsonb; act acts%rowtype; before_replies integer;
  plain text := 'that character is in the Pound; you can take it back from My characters';
begin
  insert into admins (account) values (adm) on conflict do nothing;
  t := tests.thread('Pd');
  m := tests.character(a, 'Pd Waiter');
  own := tests.character(a, 'Pd Own');
  theirs := tests.character(b, 'Pd Theirs');
  other := tests.character(b, 'Pd Theirs Waiting');
  bm := tests.character(barred, 'Pd Barred');
  select id into staffer from characters where staff is not null limit 1;
  perform pg_temp.as_(b);
  perform give_up(other);
  perform pg_temp.as_(a);
  answer := give_up(m);

  -- ---- One refusal for every mask that is not the caller's to take back ----
  refusal := '42501 | that character is not yours to take back | kayfabb.refusal';
  foreach x in array array[own::text, theirs::text, other::text, coalesce(staffer::text, gen_random_uuid()::text), gen_random_uuid()::text] loop
    perform pg_temp.expect(pg_temp.said(format('select reclaim(%L)', x)) = refusal, format('reclaim of %s: %s', x, pg_temp.said(format('select reclaim(%L)', x))));
  end loop;
  -- Another player's waiting mask given up: ownership is asked first, so nothing says it waits.
  perform pg_temp.says(format('select give_up(%L)', other), 'you do not play that character', 'give_up of another player''s waiting mask');

  -- ---- A barred account ----
  perform pg_temp.as_(barred);
  perform give_up(bm);
  insert into conduct_decisions (account, admin, outcome, until, note) values (barred, adm, 'ban', null, 'pd');
  perform pg_temp.says(format('select reclaim(%L)', bm), 'this account is banned | kayfabb.barred', 'a barred account''s reclaim');
  perform pg_temp.says(format('select give_up(%L)', bm), 'this account is banned | kayfabb.barred', 'a barred account''s give_up');
  perform pg_temp.as_(a);

  -- ---- The Act ----
  select * into act from acts where id = (answer -> 'act' ->> 'id')::uuid;
  perform pg_temp.expect(act.seq is not null and act.target_act_id is null and act.payload = '{}', format('the give_up Act: %s', to_jsonb(act)));
  perform pg_temp.expect((select th.replies = 0 and th.next_seq > act.seq from threads th where th.id = act.thread), 'a give_up counts as a reply, or takes no place');
  perform pg_temp.expect((select s.at = act.created_at and s.at > now() from pound_stays s where s.character = m), 'the stay and its Act are not of the moment after the locks');
  perform pg_temp.expect((select act.thread = x2.pound_thread from seasons x2 where x2.ends_at is null), 'the season does not hold the thread');
  perform pg_temp.expect(exists (select 1 from instance_thread_rows() r where r.id = act.thread), 'the Pound thread is not one of the instance''s');
  perform pg_temp.expect((select th.title from threads th where th.id = act.thread) like 'Season %: The Pound', 'the thread''s title');
  perform pg_temp.expect(exists (select 1 from act_self_characters(act.id) w where w.character = m and w.at is null) and 'give_up' = any (self_kinds()) and 'reclaim' = any (self_kinds()), 'the holder is not poked at a give_up');
  -- Only the two writers, and the setting is not left on behind them.
  perform pg_temp.says(format('select tests.act(%L, %L, %L)', own, 'give_up', t), 'written only through give_up and reclaim', 'a give_up written by hand');
  perform pg_temp.says(format('select tests.act(%L, %L, %L)', m, 'reclaim', t), 'written only through give_up and reclaim', 'a reclaim written by hand');
  -- The payload is {} and nothing else, whoever writes it.
  perform set_config('kayfabb.pound_writer', 'on', true);
  perform pg_temp.says(format('select tests.act(%L, %L, %L, %L)', own, 'give_up', t, '{"why": "x"}'), 'acts_give_up_payload', 'a give_up with words');
  perform pg_temp.says(format('select tests.act(%L, %L, %L, %L)', m, 'reclaim', t, '{"why": "x"}'), 'acts_reclaim_payload', 'a reclaim with words');
  perform set_config('kayfabb.pound_writer', '', true);
  -- A waiting mask writes no other Act, whatever passed played_by before the give-up committed.
  perform pg_temp.says(format('select tests.post(%L, %L)', m, t), plain, 'an Act by a waiting mask');
  perform pg_temp.says(format('select tests.act(%L, %L, %L, %L)', m, 'announce', t, '{"what": "turn", "ahead": true}'), plain, 'an announcement ahead by a waiting mask');

  -- ---- Gear ----
  insert into settings (key, value) values ('cosmetics', '{"gear": {"wornMost": 3, "reach": 0.4}, "trophies": {"shownMost": 3}, "events": {"windowMinutes": 15, "dayMost": 4, "outcomes": {"line": 70, "gear": 20, "card": 10}, "gearRarity": {"common": 80}, "cardRarity": {"common": 80}, "eventRarity": {"common": 80}}}') on conflict (key) do update set value = excluded.value;
  perform pg_temp.says(format('select set_outfit(%L, %L, %L)', a, m, '[]'), plain, 'dressing a waiting mask');
  perform pg_temp.says(format('select show_trophies(%L, %L, %L)', a, m, '{}'), plain, 'showing a waiting mask''s trophies');

  -- ---- React and spin take both Acts ----
  answer := reclaim(m);
  perform pg_temp.expect((select l.at >= s.at and l.at = k.created_at from pound_leaves l join pound_stays s on s.id = l.stay join acts k on k.id = l.act where s.character = m), 'a stay ends before it began, or not at its Act''s moment');
  perform give_up(m);
  perform pg_temp.expect((select count(*) = 1 from (select s.at, lag(l.at) over (order by s.at) as left_at from pound_stays s left join pound_leaves l on l.stay = s.id where s.character = m) q where q.left_at is not null and q.at >= q.left_at), 'a second stay begins before the last ended');
  perform reclaim(m);
  declare gu uuid; rc uuid;
  begin
    select id into gu from acts where character = m and kind = 'give_up' order by created_at limit 1;
    select id into rc from acts where character = m and kind = 'reclaim' order by created_at limit 1;
    perform tests.become(b);
    perform react(gu, theirs, 'up');
    perform react(rc, theirs, 'up');
    perform spin(gu, theirs, 'Spun from the Pound');
    perform spin(rc, theirs, 'Spun from the Pound again');
    perform tests.unbecome();
  end;
end $$;

-- ---- A trap: a waiting setter springs nothing, and spring_facts reads both sides for every back ----
do $$
declare
  a uuid := tests.account('pd-s'); b uuid := tests.account('pd-q'); t uuid; setter uuid; quoter uuid; pst uuid; quoted_post uuid; back uuid; duel uuid; fd face_down%rowtype; f spring_facts; kind text; who uuid; spr jsonb;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('pdmove', 'Pd Move', 'salty', 'uncommon', 'cast', '{post}', null);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('pdduel', 'Pd Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}');
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches) values ('pdsnare', 'Pd Snare', 'salty', 'legendary', 'set', '{"trigger": {"on": "cast"}, "outcome": {"kind": "refund"}, "match": {"upTo": "legendary"}}', '{post}');
  t := tests.thread('Pd traps');
  insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null and not exists (select 1 from settlements);
  foreach kind in array array['pdmove', 'pdduel'] loop
    setter := tests.character(a, 'Pd Setter ' || kind);
    quoter := tests.character(b, 'Pd Quoter ' || kind);
    pst := tests.post(setter, t, 'Trapped.');
    quoted_post := tests.post(quoter, t, 'A quote of it.');
    insert into card_ledger (account, card, kind, price) values (a, kind, 'bought', 0);
    perform set_card(a, kind, setter, pst, '{}', 0);
    select * into fd from face_down x where x.post = pst;
    f := spring_facts(fd, 'quote', quoted_post, null);
    perform pg_temp.expect(f.setter_waiting is false, kind || ': the setter does not wait yet');
    perform pg_temp.expect(kind <> 'pdduel' or f.duel_ok, 'a duel back on a sound quoter is refused: ' || to_jsonb(f)::text);
    perform pg_temp.as_(a);
    perform give_up(setter);
    f := spring_facts(fd, 'quote', quoted_post, null);
    perform pg_temp.expect(f.setter_waiting is true and f.duel_ok is false, kind || ': a waiting setter: ' || to_jsonb(f)::text);
    perform pg_temp.expect(spring_traps('quote', pst, quoted_post) is null and not exists (select 1 from acts s where s.kind = 'spring' and s.target_act_id = pst), kind || ': a waiting mask''s trap sprang');
    perform pg_temp.as_(a);
    perform reclaim(setter);
    perform pg_temp.as_(b);
    perform give_up(quoter);
    f := spring_facts(fd, 'quote', quoted_post, null);
    perform pg_temp.expect(f.setter_waiting is false and f.duel_ok is false, kind || ': a waiting quoter''s duel is not refused: ' || to_jsonb(f)::text);
    perform pg_temp.as_(b);
    perform reclaim(quoter);
  end loop;
  -- A cast back on a waiting mask's post: the cast meets no back, and lands.
  setter := tests.character(a, 'Pd Reverser');
  quoter := tests.character(b, 'Pd Caster');
  pst := tests.post(setter, t, 'Guarded.');
  insert into card_ledger (account, card, kind, price) values (a, 'pdsnare', 'bought', 0), (b, 'pdmove', 'bought', 0);
  perform set_card(a, 'pdsnare', setter, pst, '{}', 0);
  perform pg_temp.as_(a);
  perform give_up(setter);
  spr := play_card(b, 'pdmove', quoter, pst, '{}', 0);
  perform pg_temp.expect(spr -> 'sprung' is null and not exists (select 1 from acts s where s.kind = 'spring' and s.target_act_id = pst), 'a trap sprang on a cast at a waiting mask: ' || spr::text);
end $$;

-- ---- Presence, suggestions, reading, trophies ----
do $$
declare
  a uuid := tests.account('pd-p'); b uuid := tests.account('pd-r'); t uuid; m uuid; own uuid; box jsonb; answer jsonb; seq integer;
begin
  t := tests.thread('Pd presence');
  m := tests.character(a, 'Pdpresent');
  perform tests.post(m, t, 'Here first.');
  insert into trophy_kinds (key, name, boss_gives) values ('pd-trophy', 'Pd Trophy', true);
  perform pg_temp.expect(trophy_award_problem('pd-trophy', m) is null, 'a sound mask is refused a trophy');
  perform pg_temp.as_(a);
  perform give_up(m);
  -- A row a poll that raced the give-up wrote after it: not listed, and here writes none.
  insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (m, 'index', null, null, now(), now(), now());
  perform pg_temp.expect(not exists (select 1 from presence_listed l where l.id = m), 'a waiting mask is listed present');
  delete from presence where character = m;
  insert into standings (season, "character", amount) values (standings_season(), m, 1) on conflict (season, "character") do nothing;
  perform pg_temp.expect((select c.in_pound from current_standings c where c."character" = m), 'a waiting mask''s standing does not say so');
  -- Taken back, it is listed again, and so after a second time given up and taken back (#2457).
  for i in 1..2 loop
    perform pg_temp.as_(a);
    if i = 2 then
      perform give_up(m);
      insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (m, 'index', null, null, now(), now(), now());
      perform pg_temp.expect(not exists (select 1 from presence_listed l where l.id = m), 'a mask given up again is listed present');
      delete from presence where character = m;
    end if;
    perform reclaim(m);
    insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (m, 'index', null, null, now(), now(), now());
    perform pg_temp.expect(exists (select 1 from presence_listed l where l.id = m), format('a mask taken back %s time(s) is not listed present', i));
    perform pg_temp.expect((select not c.in_pound from current_standings c where c."character" = m), format('the standing of a mask taken back %s time(s) says it waits', i));
    delete from presence where character = m;
  end loop;
  -- Two stays dated the same: the open one is the one that counts, whichever was written first.
  insert into pound_stays (character, owner, class_key, act, at) select m, s.owner, s.class_key, s.act, now() + interval '1 hour' from pound_stays s where s.character = m order by s.at desc limit 1;
  insert into pound_leaves (stay, how) select s.id, 'reclaim' from pound_stays s where s.character = m and s.at = now() + interval '1 hour';
  insert into pound_stays (character, owner, class_key, act, at) select m, s.owner, s.class_key, s.act, s.at from pound_stays s where s.character = m order by s.at desc limit 1;
  insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (m, 'index', null, null, now(), now(), now());
  perform pg_temp.expect(not exists (select 1 from presence_listed l where l.id = m), 'a waiting mask whose stay ties with an ended one is listed present');
  perform pg_temp.expect((select c.in_pound from current_standings c where c."character" = m), 'the standing of a mask whose stay ties with an ended one does not say it waits');
  delete from presence where character = m;
  insert into pound_leaves (stay, how) select s.id, 'reclaim' from pound_stays s where s.character = m and not exists (select 1 from pound_leaves l where l.stay = s.id);
  perform pg_temp.as_(a);
  perform give_up(m);
  perform here('index', null, m);
  perform pg_temp.expect(not exists (select 1 from presence p where p.character = m), 'here wrote a row for a waiting mask');
  perform pg_temp.expect(not exists (select 1 from suggest_characters('Pdpresent', 8) s where s.id = m), 'a waiting mask is suggested');
  perform pg_temp.expect(trophy_award_problem('pd-trophy', m) = 'that character is in the Pound', format('a trophy for a waiting mask: %s', trophy_award_problem('pd-trophy', m)));
  perform pg_temp.expect(trophy_award_facts(jsonb_build_array(jsonb_build_object('trophy', 'pd-trophy', 'character', m))) -> 'barred' ? m::text, 'a waiting mask is not barred');
  -- A player whose only mask waits reads as an account with none; a mask that waits cannot be read through.
  perform pg_temp.says(format('select mark_read(%L, 1, %L)', t, m), 'that character is in the Pound', 'reading through a waiting mask');
  perform mark_read(t, 1);
  perform pg_temp.expect(exists (select 1 from thread_reads r where r.thread = t and r.reader = a), 'a player with only waiting masks adds no view of their own');
  -- A mask with a sound one beside it still reads through it alone.
  own := tests.character(b, 'Pd Reader');
  perform pg_temp.as_(b);
  perform mark_read(t, 1);
  perform pg_temp.expect(not exists (select 1 from thread_reads r where r.thread = t and r.reader = b), 'a player with a mask added a view without it');
end $$;

-- ---- Presents: a waiting author opens nothing; a waiting giver's present goes back, and a card given is given ----
do $$
declare
  ann uuid := tests.account('pd-ann'); bob uuid := tests.account('pd-bob'); t uuid; giver uuid; author uuid; post uuid; box uuid; gone uuid; opened jsonb; held integer; how text;
begin
  insert into settings (key, value) values ('postEffects', '8') on conflict (key) do update set value = excluded.value;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, wraps) values ('pdbox', 'Pd Present', 'sweet', 'uncommon', 'cast', '{post}', null, 4, true, true);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('pdinside', 'Pd Inside', 'salty', 'common', 'cast', '{post}', null);
  insert into wallets (account, balance) values (ann, 600), (bob, 600) on conflict (account) do update set balance = 600;
  t := tests.thread('Pd presents');
  giver := tests.character(ann, 'Pd Giver');
  author := tests.character(bob, 'Pd Author');
  post := tests.post(author, t, 'Mine.');
  insert into card_ledger (account, card, kind, price) values (ann, 'pdbox', 'bought', 0), (ann, 'pdbox', 'bought', 0), (ann, 'pdbox', 'bought', 0), (ann, 'pdinside', 'bought', 0), (ann, 'pdinside', 'bought', 0), (ann, 'pdinside', 'bought', 0);
  box := (play_card(ann, 'pdbox', giver, post, '{}', 150, '', 'post', null, null, null, null, '{}', null, 'pdinside', '{}', 0, null, 'spring') ->> 'id')::uuid;
  gone := (play_card(ann, 'pdbox', giver, post, '{}', 150, '', 'post', null, null, null, null, '{}', null, 'pdinside', '{}', 0, null, 'give') ->> 'id')::uuid;
  perform pg_temp.as_(bob);
  perform give_up(author);
  perform pg_temp.says(format('select open_gift(%L, %L)', bob, box), 'that character is in the Pound', 'a waiting author opened a present');
  perform pg_temp.as_(bob);
  perform reclaim(author);
  perform pg_temp.as_(ann);
  perform give_up(giver);
  held := card_held(ann, 'pdinside');
  opened := open_gift(bob, box);
  perform pg_temp.expect(opened ->> 'did' = 'returned' and opened -> 'why' = 'null'::jsonb and opened -> 'open' -> 'payload' -> 'why' = 'null'::jsonb, 'a waiting giver''s present: ' || opened::text);
  perform pg_temp.expect(card_held(ann, 'pdinside') = held + 1 and not exists (select 1 from acts k where k.kind = 'card' and k.payload ->> 'card' = 'pdinside'), 'the card did not go back, or landed');
  opened := open_gift(bob, gone);
  perform pg_temp.expect(opened ->> 'did' = 'given' and card_held(bob, 'pdinside') = 1, 'a card given by a waiting mask: ' || opened::text);
end $$;

-- ---- A wash: the waiting mask's player still washes its posts ----
do $$
declare
  ann uuid := tests.account('pd-w'); bob uuid := tests.account('pd-d'); t uuid; author uuid; drawer uuid; post uuid; cast_on uuid; took jsonb; n integer;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('pdwall', 'Pd Wall', 'salty', 'rare', 'cast', '{post}', 1, true);
  t := tests.thread('Pd walls');
  author := tests.character(ann, 'Pd Washer');
  drawer := tests.character(bob, 'Pd Drawer');
  post := tests.post(author, t, 'Draw on me.');
  insert into card_ledger (account, card, kind, price) values (bob, 'pdwall', 'bought', 0);
  cast_on := (play_card(bob, 'pdwall', drawer, post, '{}', 0) ->> 'id')::uuid;
  perform draw_on_surface(bob, drawer, cast_on, '{"groups": []}', repeat('k', 3000) || repeat('0', 7000), '[]', 4000);
  perform pg_temp.as_(ann);
  perform give_up(author);
  perform pg_temp.says(format('select draw_on_surface(%L, %L, %L, %L, %L, %L, 4000)', ann, author, cast_on, '{"groups": []}', repeat('0', 9000) || repeat('k', 1000), '[]'), 'that character is in the Pound', 'a waiting mask drew');
  perform wash_surface(ann, author, cast_on, '{"cuts": []}', jsonb_build_array(jsonb_build_object('draw', (select draw from surface_coats c where c.play = cast_on), 'takes', repeat('E', 1000) || repeat('0', 9000))));
  perform pg_temp.expect(exists (select 1 from acts k where k.kind = 'wash' and k.character = author), 'the wash was not written');
end $$;

-- ---- A silent Turn is withdrawn; an announced one lands while the mask waits, and a reclaim returns that class ----
do $$
declare a uuid := tests.account('pd-t'); t uuid; silent uuid; loud uuid; quiet uuid; said_at uuid; ahead bigint;
begin
  t := tests.thread('Pd turns');
  silent := tests.character(a, 'Pd Silent', 'alpha', now() - interval '30 days');
  loud := tests.character(a, 'Pd Loud', 'alpha', now() - interval '30 days');
  perform pg_temp.as_(a);
  perform turn(silent, 'beta', 'silent', false, false);
  perform turn(loud, 'beta', 'announced', true, true, t);
  perform give_up(silent);
  perform give_up(loud);
  perform pg_temp.expect(not exists (select 1 from pending_turns p where p.character = silent), 'a silent Turn stayed');
  perform pg_temp.expect(exists (select 1 from pending_turns p where p.character = loud), 'an announced Turn was withdrawn');
  -- The settlement lands it, as apply_settlement does.
  perform masks_change(now() + interval '1 minute');
  perform pg_temp.expect((select class_key from class_now(loud, 'infinity')) = 'beta' and (select class_key from class_now(silent, 'infinity')) = 'alpha', 'the announced Turn did not land');
  perform pg_temp.as_(a);
  perform reclaim(loud);
  perform pg_temp.expect((select class_key from class_now(loud, 'infinity')) = 'beta', 'the reclaim did not return the class landed on');
  -- One queued before announcements were written ahead: its landing writes one, by the waiting mask.
  perform pg_temp.as_(a);
  quiet := tests.character(a, 'Pd Queued', 'alpha', now() - interval '30 days');
  perform tests.queue_old_turn(quiet, 'beta', true, true);
  perform give_up(quiet);
  perform masks_change(now() + interval '1 minute');
  perform pg_temp.expect((select class_key from class_now(quiet, 'infinity')) = 'beta', 'a queued announced Turn did not land on a waiting mask');
end $$;

-- ---- The settlement and the roster: neither Act is an Act that earns, or a newcomer, or an entrance ----
do $$
declare
  a uuid := tests.account('pd-z'); b uuid := tests.account('pd-y'); t uuid; m uuid; voter uuid; got jsonb; ws timestamptz; we timestamptz; gu uuid; answer jsonb;
begin
  t := tests.thread('Pd settle');
  m := tests.character(a, 'Pd Fresh');
  voter := tests.character(b, 'Pd Voter');
  perform pg_temp.as_(a);
  answer := give_up(m);
  gu := (answer -> 'act' ->> 'id')::uuid;
  ws := now() - interval '1 hour'; we := now() + interval '1 hour';
  got := settlement_input(ws, we);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(got -> 'acts') e where e ->> 'id' = gu::text), 'an unread give_up is a window Act');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(estimate_input(a, we) -> 'acts') e where e ->> 'id' = gu::text), 'the estimate reads an unread give_up as a window Act');
  perform pg_temp.expect(not exists (select 1 from roster_newcomers(we) n where n.who = m), 'a give_up makes a newcomer');
  perform pg_temp.expect((select e.entered = false from character_entrances(array[m]) e), 'a give_up is an entrance');
  -- Its first public Act is looked for past the Pound's: a mask that has posted since is listed by that post.
  perform pg_temp.as_(a);
  perform reclaim(m);
  perform tests.post(m, t, 'My first words.', clock_timestamp());
  perform pg_temp.expect((select n.thread = t from roster_newcomers(now() + interval '1 hour') n where n.who = m), 'a newcomer is listed by a Pound Act');
  -- A mask whose older post was never listed (before the last entry's window) is not made a newcomer again by giving up.
  m := tests.character(a, 'Pd Old Hand', 'alpha', now() - interval '40 days');
  perform tests.post(m, t, 'Long ago.', now() - interval '30 days');
  insert into roster_entries (window_end, season) select (select max(x.ends_at) from settlements x), s.number from seasons s where s.ends_at is null;
  perform pg_temp.expect(not exists (select 1 from roster_newcomers(now() + interval '1 hour') n where n.who = m), 'setup: an old post is listed');
  perform pg_temp.as_(a);
  perform give_up(m);
  perform pg_temp.expect(not exists (select 1 from roster_newcomers(now() + interval '1 hour') n where n.who = m), 'a give_up lists an old hand as a newcomer');
  -- A reaction left on one is read as any other is.
  perform tests.become(b);
  perform react(gu, voter, 'up');
  perform tests.unbecome();
  got := settlement_input(ws, we);
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(got -> 'acts') e where e ->> 'id' = gu::text), 'a reacted give_up is not sent');
end $$;

-- ---- The estimate asks whether an Act's totals are withheld once for the Act, and not at all where only the caller reacted (#2457) ----
do $$
declare
  a uuid := tests.account('pd-est-a'); others uuid[] := '{}'; t uuid; mine uuid; voters uuid[] := '{}'; p uuid; theirs uuid; i integer; k integer; before_calls bigint; asked bigint; got jsonb;
begin
  t := tests.thread('Pd estimate');
  mine := tests.character(a, 'Pd Est Author');
  for i in 1 .. 3 loop
    others := others || tests.account('pd-est-' || i);
    voters := voters || tests.character(others[i], 'Pd Est Voter ' || i);
  end loop;
  for k in 1 .. 2 loop
    p := tests.post(mine, t, 'Reacted to.', now());
    for i in 1 .. 3 loop
      perform tests.become(others[i]);
      perform react(p, voters[i], 'up');
      perform tests.unbecome();
    end loop;
  end loop;
  theirs := tests.post(voters[1], t, 'Only the caller reacts.', now());
  perform tests.become(a);
  perform react(theirs, mine, 'up');
  perform tests.unbecome();
  set local track_functions = 'all';
  before_calls := coalesce((select f.calls from pg_stat_xact_user_functions f where f.funcid = 'totals_withheld(uuid, uuid)'::regprocedure), 0);
  got := estimate_input(a, now() + interval '1 hour');
  asked := coalesce((select f.calls from pg_stat_xact_user_functions f where f.funcid = 'totals_withheld(uuid, uuid)'::regprocedure), 0) - before_calls;
  perform pg_temp.expect(jsonb_array_length(got -> 'reactions') = 7, format('setup: the estimate reads %s reactions of 7', jsonb_array_length(got -> 'reactions')));
  perform pg_temp.expect(asked = 2, format('totals_withheld was asked %s times for 2 Acts with another''s reaction', asked));
end $$;

-- ---- A duel settled while its loser waits: both sides read the match in my_duels, and the loser the ban in my_bans, while the mask waits and after it is taken back ----
do $$
declare
  t uuid; side text; c uuid[] := '{}'; o uuid[] := '{}'; p uuid[] := '{}'; k integer; mine uuid; other uuid; opens timestamptz; closes timestamptz; got jsonb; entries jsonb := '[]'; time_ text; i integer;
begin
  t := tests.thread('Pd duels');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('pdmatch', 'Pd Match', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}');
  insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null and not exists (select 1 from settlements);
  -- Two duels, casters first: c[1] casts at c[2], c[3] casts at c[4]. The first's caster and the second's target lose, and are given up before the settlement.
  for i in 1 .. 4 loop
    o := o || tests.account('pd-match-' || i);
    c := c || tests.character(o[i], 'Pd Match ' || i);
    entries := entries || jsonb_build_array(jsonb_build_object('player', o[i], 'character', c[i], 'reason', 'reaction.received', 'amount', case when i in (1, 4) then 100 else 250 end));
  end loop;
  foreach k in array array[1, 3] loop
    insert into card_ledger (account, card, kind, price) values (o[k], 'pdmatch', 'bought', 0);
    p := p || (play_card(o[k], 'pdmatch', c[k], c[k + 1], '{}', 0, '', 'character', tests.post(c[k + 1], t, 'Cast at.')) ->> 'id')::uuid;
  end loop;
  select s.opens, s.closes into opens, closes from duel_sides s where s.play = p[1] and s.character = c[1];
  foreach k in array array[1, 4] loop
    perform pg_temp.as_(o[k]);
    perform give_up(c[k]);
  end loop;
  perform pg_temp.expect(apply_settlement((select max(ends_at) from settlements), opens, '[]') -> 'applied' = 'true', 'the window before the duels'' was not applied');
  got := apply_settlement(opens, closes, entries);
  perform pg_temp.expect(got -> 'applied' = 'true' and (select count(*) from duel_results r where r.play = any (p)) = 2, format('the duels were not decided: %s', got));
  foreach time_ in array array['waits', 'is taken back'] loop
    for i in 1 .. 4 loop
      mine := c[i];
      other := c[case i when 1 then 2 when 2 then 1 when 3 then 4 else 3 end];
      perform tests.become(o[i]);
      perform pg_temp.expect((select count(*) = 1 and bool_and(m."character" = mine and m.against = other and m.amount = case when i in (1, 4) then 100 else 250 end and (m.ban is not null) = (i in (1, 4))) from my_duels m),
        format('side %s''s my_duels while the loser %s: %s', i, time_, (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from my_duels m)));
      if i in (1, 4) then
        perform pg_temp.expect((select count(*) = 1 and bool_and(b."character" = mine and b.against = other and b.until > now()) from my_bans b), format('side %s''s my_bans while its mask %s', i, time_));
      end if;
      perform tests.unbecome();
    end loop;
    if time_ = 'waits' then
      foreach k in array array[1, 4] loop
        perform pg_temp.as_(o[k]);
        perform reclaim(c[k]);
      end loop;
    end if;
  end loop;
end $$;

-- ---- The season's first Pound Act may be a reclaim, which answers the thread it made; a stay a retirement closes never ends before it began ----
do $$
declare a uuid := tests.account('pd-first'); adm uuid := tests.account('pd-first-adm'); m uuid; answer jsonb; s_at timestamptz; l_at timestamptz;
begin
  insert into admins (account) values (adm);
  m := tests.character(a, 'Pd Next Season', 'alpha', now() - interval '30 days');
  perform pg_temp.as_(a);
  perform give_up(m);
  update seasons set pound_thread = null where ends_at is null;
  answer := reclaim(m);
  perform pg_temp.expect(answer -> 'thread' ->> 'id' = (select x.pound_thread::text from seasons x where x.ends_at is null), format('a reclaim that made the season''s thread answered %s', answer -> 'thread'));
  perform give_up(m);
  answer := reclaim(m);
  perform pg_temp.expect(answer -> 'thread' = 'null'::jsonb, format('a reclaim in a thread already made answered %s', answer -> 'thread'));
  -- now() is this transaction's start, before the stay: a retirement that began first and waited for the give-up is in the same place.
  perform give_up(m);
  perform pg_temp.as_(adm);
  perform retire_character(m);
  select s.at, l.at into s_at, l_at from pound_stays s join pound_leaves l on l.stay = s.id and l.how = 'retired' where s.character = m;
  perform pg_temp.expect(l_at >= s_at, format('a retirement ended a stay at %s that began at %s', l_at, s_at));
end $$;

-- ---- Nobody but the service role runs any of it ----
do $$
declare fn text; who text;
begin
  foreach fn in array array['give_up(uuid)', 'reclaim(uuid)', 'pound_thread(bigint)'] loop
    foreach who in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(who, fn, 'execute'), who || ' can run ' || fn);
    end loop;
    perform pg_temp.expect(has_function_privilege('service_role', fn, 'execute'), 'service_role cannot run ' || fn);
  end loop;
end $$;
