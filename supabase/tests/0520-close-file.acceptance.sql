-- The Pound, Task 8 (docs/plans/2026-12-21-the-pound-plan.md): close_file, the stale refund, a waiting reclaim, and retiring a mask with an open file. The functions
-- are not granted yet, so a caller is the file's own role with the caller's claim set. A file's closing time is moved back in adoption_files.closes_at, which stands
-- for hours passing.
--
-- Not decided by the Spec, so not asserted: the words and SQLSTATEs of the errors; the cause of the ownership row a placement writes.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.letter(who uuid, mask uuid, class text, body text) returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return write_letter(mask, class, body);
end $$;
create function pg_temp.writer(label text, balance integer default 500) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin
  insert into wallets (account, balance) values (who, balance);
  return who;
end $$;
create function pg_temp.balance(who uuid) returns integer language sql as $$ select balance from wallets where account = who $$;
-- A mask of the giver's, given up. Its class began ten days ago.
create function pg_temp.waiting_mask(giver uuid, label text) returns uuid language plpgsql as $$
declare m uuid := tests.character(giver, label, 'alpha', now() - interval '10 days');
begin
  perform pg_temp.as_(giver);
  perform give_up(m);
  return m;
end $$;
create function pg_temp.fill(who uuid) returns void language plpgsql as $$
begin
  while (select count(*) from characters c where c.owner = who and c.retired_at is null and not waiting(c.id)) < 6 loop
    perform tests.character(who, 'Fill ' || substr(gen_random_uuid()::text, 1, 18));
  end loop;
end $$;
-- A file's closing time is made earlier, as if the hours had passed: now() does not move within this file.
create function pg_temp.lapse(hours integer) returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  execute 'update adoption_files set closes_at = closes_at - make_interval(hours => $1) where true' using hours;
  alter table adoption_files enable trigger user;
end $$;
create function pg_temp.setting(k text, v jsonb) returns void language sql as $$
  insert into settings (key, value) values (k, v) on conflict (key) do update set value = excluded.value $$;
create function pg_temp.written() returns text language sql as $$
  select concat_ws(',', (select count(*) from acts), (select count(*) from wallet_events), (select count(*) from adoption_rulings), (select count(*) from pound_leaves),
                   (select count(*) from character_owners), (select count(*) from letter_refunds), (select coalesce(sum(balance), 0) from wallets), (select count(*) from alerts)) $$;
create function pg_temp.file_of(mask uuid) returns uuid language sql as $$ select file from files_due(1000) d where d.character = mask $$;
-- The letter a writer paid for last.
create function pg_temp.letter_of(who uuid) returns uuid language sql as $$ select e.ref from wallet_events e where e.account = who and e.kind = 'letter' order by e.id desc limit 1 $$;
create function pg_temp.refunded(who uuid, letter uuid, price integer) returns boolean language sql as $$
  select count(*) = 1 from wallet_events e where e.account = who and e.kind = 'refund' and e.ref = letter and e.change = price $$;
create function pg_temp.any_refund(letter uuid) returns boolean language sql as $$ select exists (select 1 from wallet_events e where e.kind = 'refund' and e.ref = letter) $$;
create function pg_temp.told(who uuid, what text) returns boolean language sql as $$ select exists (select 1 from alerts a where a.account = who and a.kind = 'ruling' and a.sub = what) $$;
create function pg_temp.how(mask uuid) returns text language sql as $$
  select l.how from pound_leaves l join pound_stays s on s.id = l.stay where s.character = mask order by l.at desc limit 1 $$;
create function pg_temp.reclaim_as(who uuid, mask uuid) returns jsonb language plpgsql as $$
begin perform pg_temp.as_(who); return reclaim(mask); end $$;
create function pg_temp.answer_ok(answer jsonb, what text) returns void language plpgsql as $$
begin
  if answer -> 'closed' is distinct from 'true'::jsonb or not (answer ? 'act' and answer ? 'thread' and answer ? 'reclaim') then raise exception '%: %', what, answer; end if;
end $$;

do $$
declare
  adm uuid := tests.account('cf-adm');
  g uuid; w1 uuid; w2 uuid; w3 uuid; w4 uuid; x uuid; c uuid; bot uuid; csay uuid;
  m uuid; t uuid; give_act uuid; thr uuid; file uuid; other_file uuid; other uuid; answer jsonb; again jsonb; act jsonb; before_ text;
  l1 uuid; l2 uuid; l3 uuid; l4 uuid; closes timestamptz; trapped uuid; quote jsonb; n bigint; why text; said jsonb; verdict text; next_thr text;
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('cf-quoter', 'Cf Quoter', 'salty', 'uncommon', 'cast', '{post}', null);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Cf Agency', 'cf-agency', 'persona', now()) returning id into bot;
  perform pg_temp.setting('systemEnabled', 'true');
  perform pg_temp.setting('pound', '{"letterPrice": 30, "fileHours": 1, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}');
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
  c := tests.account('cf-c');
  csay := tests.character(c, 'Cf Cee');
  t := tests.thread('Cf');

  -- ======== placed ========
  g := pg_temp.writer('cf-g1'); w1 := pg_temp.writer('cf-p1'); w2 := pg_temp.writer('cf-p2'); w3 := pg_temp.writer('cf-p3'); w4 := pg_temp.writer('cf-p4'); x := pg_temp.writer('cf-bystander');
  m := tests.character(g, 'Cf One', 'alpha', now() - interval '10 days');
  insert into card_ledger (account, card, kind, price) values (g, 'cf-quoter', 'bought', 0);
  trapped := tests.post(m, t, 'A trapped post.');
  perform set_card(g, 'cf-quoter', m, trapped, '{}', 0);
  perform pg_temp.as_(g);
  perform give_up(m);
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  perform pg_temp.letter(w2, m, 'alpha', 'Two.'); l2 := pg_temp.letter_of(w2);
  perform pg_temp.letter(w3, m, 'alpha', 'Three.'); l3 := pg_temp.letter_of(w3);
  perform pg_temp.letter(w4, m, 'alpha', 'Four.'); l4 := pg_temp.letter_of(w4);
  if l1 is null then raise exception 'no letter was paid for'; end if;
  perform pg_temp.fill(w3);
  insert into conduct_decisions (account, admin, outcome, note) values (w4, adm, 'ban', '');
  perform pg_temp.lapse(5);
  file := pg_temp.file_of(m);
  if file is null then raise exception 'the file is not due'; end if;
  select a.id, a.thread into give_act, thr from acts a where a.kind = 'give_up' and a.character = m;

  -- ---- Errors, with nothing written ----
  before_ := pg_temp.written();
  if pg_temp.err(format('select close_file(%L, %L, %L, %L, %L)', file, 'placed', gen_random_uuid(), 'x', 'cf-agency')) is null then raise exception 'a chosen that is no letter was taken'; end if;
  if pg_temp.err(format('select close_file(%L, %L, null, %L, %L)', file, 'placed', 'x', 'cf-agency')) is null then raise exception 'placed with no chosen was taken'; end if;
  if pg_temp.err(format('select close_file(%L, %L, null, %L, %L)', file, 'maybe', 'x', 'cf-agency')) is null then raise exception 'an unknown verdict was taken'; end if;
  -- ---- A chosen letter that is set aside: the seat ----
  foreach other in array array[l3, l4] loop
    answer := close_file(file, 'placed', other, 'x', 'cf-agency');
    if answer -> 'closed' is distinct from 'false'::jsonb or answer ->> 'why' is distinct from 'seat' then raise exception 'choosing a set-aside letter: %', answer; end if;
  end loop;
  if pg_temp.written() <> before_ then raise exception 'an error or a seat answer wrote something'; end if;

  -- ---- The placement ----
  insert into presence_hidden (character) values (m);
  insert into estimates (account, made_at, window_from, answer) values (g, now(), now(), '{}'), (w1, now(), now(), '{}'), (x, now(), now(), '{}');
  answer := close_file(file, 'placed', l1, 'Go on, then.', 'cf-agency');
  perform pg_temp.answer_ok(answer, 'placed');
  act := answer -> 'act';
  if act ->> 'kind' is distinct from 'placement' or act ->> 'character' is distinct from bot::text or act ->> 'thread' is distinct from thr::text or act ->> 'target_act_id' is distinct from give_act::text
     or act -> 'payload' is distinct from '{"verdict": "placed", "line": "Go on, then."}'::jsonb then
    raise exception 'the placement Act: %', act;
  end if;
  if position(g::text in act::text) > 0 or position(w1::text in act::text) > 0 or position(l1::text in act::text) > 0 then raise exception 'the placement Act names a player or a letter: %', act; end if;
  if answer -> 'reclaim' is distinct from 'null'::jsonb then raise exception 'placed with no waiting reclaim answered one: %', answer; end if;
  if answer -> 'thread' is distinct from 'null'::jsonb then raise exception 'close_file answers a thread it did not make: %', answer; end if;
  if (select owner from characters where id = m) is distinct from w1 or held_by(m, w1, now()) is distinct from true then raise exception 'the mask did not move to the chosen writer'; end if;
  if (select class_key from class_now(m, 'infinity')) is distinct from 'beta' or (select max(started_at) from class_history where character = m) < now() then raise exception 'the letter''s class did not start at the adoption'; end if;
  perform pg_temp.as_(w1);
  if pg_temp.err(format('select turn(%L, %L, %L, false, false)', m, 'alpha', 'silent')) is null then raise exception 'the cooldown does not run from the adoption'; end if;
  if pg_temp.how(m) is distinct from 'adoption' or waiting(m) then raise exception 'the stay did not close as adoption'; end if;
  if exists (select 1 from presence_hidden where character = m) then raise exception 'the mask''s presence_hidden stayed'; end if;
  if exists (select 1 from estimates where account in (g, w1)) then raise exception 'a saved estimate of the two players stayed'; end if;
  if not exists (select 1 from estimates where account = x) then raise exception 'a bystander''s estimate was deleted'; end if;
  if not pg_temp.refunded(w3, l3, 30) or not pg_temp.refunded(w4, l4, 30) then raise exception 'a set-aside letter was not refunded'; end if;
  if pg_temp.any_refund(l1) or pg_temp.any_refund(l2) then raise exception 'a kept letter was refunded'; end if;
  if not pg_temp.told(w1, 'letterChosen') or not pg_temp.told(w2, 'letterNotChosen') or not pg_temp.told(w3, 'letterRefunded') or not pg_temp.told(w4, 'letterRefunded') or not pg_temp.told(g, 'adopted') then
    raise exception 'an alert of the placement is missing: %', (select jsonb_agg(jsonb_build_array(a.account, a.sub)) from alerts a where a.kind = 'ruling');
  end if;
  if pg_temp.told(w3, 'letterNotChosen') or pg_temp.told(w4, 'letterNotChosen') then raise exception 'a set-aside writer was told letterNotChosen'; end if;
  if pg_temp.told(w2, 'letterRefunded') or pg_temp.told(w2, 'letterChosen') or pg_temp.told(g, 'letterChosen') then raise exception 'an alert went to the wrong player'; end if;

  -- ---- A second run moves nothing ----
  before_ := pg_temp.written();
  foreach verdict in array array['placed', 'nobody', 'failed', 'off'] loop
    again := close_file(file, verdict, case when verdict = 'placed' then l2 end, 'x', 'cf-agency');
    if again -> 'closed' is distinct from 'false'::jsonb or again ->> 'why' is distinct from 'ruled' then raise exception 'a ruled file, closed again as %: %', verdict, again; end if;
  end loop;
  if pg_temp.written() <> before_ then raise exception 'a second run wrote something'; end if;

  -- ---- The old player's trap springs again ----
  perform pg_temp.as_(c);
  quote := post(t, csay, 'Quoting after the adoption.', trapped);
  if quote -> 'sprung' is null then raise exception 'the trap did not spring after the adoption: %', quote; end if;

  -- ======== the giver wrote, and a waiting reclaim meets an adoption ========
  g := pg_temp.writer('cf-g2');
  m := pg_temp.waiting_mask(g, 'Cf Two');
  perform pg_temp.letter(g, m, 'beta', 'Mine.'); l1 := pg_temp.letter_of(g);
  perform pg_temp.lapse(5);
  n := (select count(*) from character_owners where character = m);
  perform close_file(pg_temp.file_of(m), 'placed', l1, 'x', 'cf-agency');
  if (select owner from characters where id = m) is distinct from g or pg_temp.how(m) is distinct from 'adoption' then raise exception 'the giver''s own letter did not win the mask back'; end if;
  if (select count(*) from character_owners where character = m) is distinct from n then raise exception 'the giver''s own letter wrote an ownership row'; end if;
  if (select class_key from class_now(m, 'infinity')) is distinct from 'beta' or (select max(started_at) from class_history where character = m) < now() then
    raise exception 'the giver''s own letter''s class did not start at the adoption';
  end if;
  if pg_temp.told(g, 'adopted') then raise exception 'the writer who gave the mask up was told adopted'; end if;
  if not pg_temp.told(g, 'letterChosen') then raise exception 'the giver who wrote was not told letterChosen'; end if;

  g := pg_temp.writer('cf-g3'); w1 := pg_temp.writer('cf-r1');
  m := pg_temp.waiting_mask(g, 'Cf Three');
  said := pg_temp.letter(w1, m, 'alpha', 'Me.'); l1 := pg_temp.letter_of(w1);
  closes := (said ->> 'closes_at')::timestamptz;
  -- reclaim waits while the file is unruled, needing no slot.
  perform pg_temp.fill(g);
  n := (select count(*) from acts);
  answer := pg_temp.reclaim_as(g, m);
  if answer -> 'waits' is distinct from 'true'::jsonb or (answer ->> 'closes_at')::timestamptz is distinct from closes then raise exception 'reclaim with an open file: %', answer; end if;
  again := pg_temp.reclaim_as(g, m);
  if again -> 'waits' is distinct from 'true'::jsonb or again ->> 'closes_at' is distinct from answer ->> 'closes_at' then raise exception 'reclaim asked again: %', again; end if;
  if (select count(*) from acts) is distinct from n or not waiting(m) then raise exception 'a waiting reclaim wrote an Act or closed the stay'; end if;
  perform pg_temp.lapse(5);
  again := pg_temp.reclaim_as(g, m);
  if again -> 'waits' is distinct from 'true'::jsonb then raise exception 'reclaim with a closed, unruled file: %', again; end if;
  answer := close_file(pg_temp.file_of(m), 'placed', l1, 'x', 'cf-agency');
  perform pg_temp.answer_ok(answer, 'placed over a waiting reclaim');
  if answer -> 'reclaim' is distinct from 'null'::jsonb or (select owner from characters where id = m) is distinct from w1 then raise exception 'a waiting reclaim beat an adoption: %', answer; end if;
  if not pg_temp.told(g, 'reclaimDropped') or pg_temp.told(g, 'reclaimLanded') then raise exception 'the giver was not told the reclaim was dropped'; end if;
  if pg_temp.told(g, 'adopted') then raise exception 'a giver whose reclaim an adoption dropped was also told adopted'; end if;

  -- ======== nobody, and a reclaim that lands ========
  g := pg_temp.writer('cf-g4'); w1 := pg_temp.writer('cf-s1'); w2 := pg_temp.writer('cf-s2');
  m := pg_temp.waiting_mask(g, 'Cf Four');
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  perform pg_temp.letter(w2, m, 'beta', 'Two.'); l2 := pg_temp.letter_of(w2);
  perform pg_temp.fill(w2);
  perform pg_temp.reclaim_as(g, m);
  perform pg_temp.lapse(5);
  file := pg_temp.file_of(m);
  select a.id into give_act from acts a where a.kind = 'give_up' and a.character = m;
  answer := close_file(file, 'nobody', null, 'Not one.', 'cf-agency');
  perform pg_temp.answer_ok(answer, 'nobody');
  act := answer -> 'act';
  if act ->> 'kind' is distinct from 'placement' or act -> 'payload' is distinct from '{"verdict": "nobody", "line": "Not one."}'::jsonb or act ->> 'target_act_id' is distinct from give_act::text then
    raise exception 'the nobody Act: %', act;
  end if;
  if answer -> 'reclaim' ->> 'kind' is distinct from 'reclaim' or answer -> 'reclaim' ->> 'character' is distinct from m::text then raise exception 'the waiting reclaim did not land: %', answer; end if;
  if waiting(m) or pg_temp.how(m) is distinct from 'reclaim' or (select owner from characters where id = m) is distinct from g then raise exception 'the landed reclaim left the mask waiting or moved'; end if;
  if pg_temp.any_refund(l1) or not pg_temp.refunded(w2, l2, 30) then raise exception 'nobody refunds other than the set-aside letter alone'; end if;
  if not pg_temp.told(g, 'reclaimLanded') or not pg_temp.told(w1, 'letterNotChosen') or not pg_temp.told(w2, 'letterRefunded') then raise exception 'an alert of nobody is missing'; end if;
  if pg_temp.told(w2, 'letterNotChosen') then raise exception 'a set-aside writer was told letterNotChosen under nobody'; end if;
  if answer -> 'thread' is distinct from 'null'::jsonb then raise exception 'nobody answers a thread it did not make: %', answer; end if;

  -- ======== nobody with a full roster: the reclaim is dropped, the mask waits, and a new file opens ========
  g := pg_temp.writer('cf-g5'); w1 := pg_temp.writer('cf-u1');
  m := pg_temp.waiting_mask(g, 'Cf Five');
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  perform pg_temp.reclaim_as(g, m);
  perform pg_temp.fill(g);
  perform pg_temp.lapse(5);
  file := pg_temp.file_of(m);
  answer := close_file(file, 'nobody', null, 'No.', 'cf-agency');
  perform pg_temp.answer_ok(answer, 'nobody, full roster');
  if answer -> 'reclaim' is distinct from 'null'::jsonb or not waiting(m) then raise exception 'a reclaim landed on a full roster: %', answer; end if;
  if not pg_temp.told(g, 'reclaimDropped') or pg_temp.any_refund(l1) then raise exception 'dropped reclaim: alert or refund wrong'; end if;
  said := pg_temp.letter(w1, m, 'alpha', 'Again.');
  if (said ->> 'closes_at')::timestamptz is distinct from now() + interval '1 hour' then raise exception 'a letter after nobody did not open a new file: %', said; end if;
  perform pg_temp.lapse(5);
  other_file := pg_temp.file_of(m);
  if other_file is null or other_file = file then raise exception 'the new file is not due as a new file'; end if;

  -- ======== failed and off: no Act, every price back ========
  foreach verdict in array array['failed', 'off'] loop
    g := pg_temp.writer('cf-g-' || verdict); w1 := pg_temp.writer('cf-1-' || verdict); w2 := pg_temp.writer('cf-2-' || verdict);
    m := pg_temp.waiting_mask(g, 'Cf ' || verdict);
    perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
    perform pg_temp.letter(w2, m, 'beta', 'Two.'); l2 := pg_temp.letter_of(w2);
    perform pg_temp.fill(w2);
    perform pg_temp.lapse(5);
    file := pg_temp.file_of(m);
    n := (select count(*) from acts);
    answer := close_file(file, verdict, null, null, 'cf-agency');
    perform pg_temp.answer_ok(answer, verdict);
    if answer -> 'act' is distinct from 'null'::jsonb or answer -> 'reclaim' is distinct from 'null'::jsonb or (select count(*) from acts) is distinct from n then raise exception '% wrote an Act: %', verdict, answer; end if;
    if not pg_temp.refunded(w1, l1, 30) or not pg_temp.refunded(w2, l2, 30) or pg_temp.balance(w1) <> 500 then raise exception '% did not give every price back', verdict; end if;
    if not pg_temp.told(w1, 'letterRefunded') or not pg_temp.told(w2, 'letterRefunded') then raise exception '% told no one of the refund', verdict; end if;
    if not waiting(m) then raise exception '% took the mask out of the Pound', verdict; end if;
    said := pg_temp.letter(w1, m, 'alpha', 'Again.');
    if said ->> 'letter' is null then raise exception 'no new letter after %', verdict; end if;
    -- A waiting reclaim lands or drops as for nobody.
    perform pg_temp.reclaim_as(g, m);
    if verdict = 'off' then perform pg_temp.fill(g); end if;
    perform pg_temp.lapse(5);
    answer := close_file(pg_temp.file_of(m), verdict, null, null, 'cf-agency');
    if verdict = 'failed' and (answer -> 'reclaim' ->> 'kind' is distinct from 'reclaim' or waiting(m) or not pg_temp.told(g, 'reclaimLanded')) then raise exception 'failed did not land the reclaim: %', answer; end if;
    if verdict = 'off' and (answer -> 'reclaim' is distinct from 'null'::jsonb or not waiting(m) or not pg_temp.told(g, 'reclaimDropped')) then raise exception 'off did not drop the reclaim on a full roster: %', answer; end if;
  end loop;

  -- ======== refund_stale_files ========
  -- Every file still open is closed first, so that the count is this part's own.
  perform pg_temp.lapse(5);
  perform close_file(d.file, 'off', null, null, 'cf-agency') from files_due(1000) d;
  g := pg_temp.writer('cf-g6'); w1 := pg_temp.writer('cf-v1'); w2 := pg_temp.writer('cf-v2');
  m := pg_temp.waiting_mask(g, 'Cf Six');
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  perform pg_temp.reclaim_as(g, m);
  -- One whose mask has a pending Turn, which files_due leaves out.
  x := pg_temp.writer('cf-g7');
  other := tests.character(x, 'Cf Seven', 'alpha', now() - interval '10 days');
  perform tests.queue_old_turn(other, 'beta');
  perform pg_temp.as_(x);
  perform give_up(other);
  perform pg_temp.letter(w2, other, 'beta', 'Two.'); l2 := pg_temp.letter_of(w2);
  -- Closed 47 hours ago, with 48 to go stale: nothing.
  perform pg_temp.lapse(48);
  n := refund_stale_files(100);
  if n <> 0 or pg_temp.any_refund(l1) then raise exception 'a file closed 47 hours ago went stale: %', n; end if;
  perform pg_temp.lapse(2);
  n := refund_stale_files(1);
  if n <> 1 then raise exception 'refund_stale_files(1) answered %', n; end if;
  n := refund_stale_files(100);
  if n <> 1 then raise exception 'the second stale file: %', n; end if;
  if not pg_temp.refunded(w1, l1, 30) or not pg_temp.refunded(w2, l2, 30) then raise exception 'a stale file did not refund its letters'; end if;
  if waiting(m) or pg_temp.how(m) is distinct from 'reclaim' then raise exception 'a stale file did not land its waiting reclaim'; end if;
  if refund_stale_files(100) <> 0 then raise exception 'a stale file was closed twice'; end if;
  -- staleHours is the row's.
  perform pg_temp.setting('pound', '{"letterPrice": 30, "fileHours": 1, "staleHours": 2, "lettersMost": 8, "rulingsPerDay": 20}');
  w1 := pg_temp.writer('cf-y1');
  m := pg_temp.waiting_mask(pg_temp.writer('cf-g8'), 'Cf Eight');
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  perform pg_temp.lapse(4);
  if refund_stale_files(100) <> 1 or not pg_temp.refunded(w1, l1, 30) then raise exception 'a file 3 hours past with staleHours 2 did not go stale'; end if;

  -- ======== retiring a waiting mask with an open file ========
  g := pg_temp.writer('cf-g9'); w1 := pg_temp.writer('cf-z1');
  m := pg_temp.waiting_mask(g, 'Cf Nine');
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  perform tests.become(adm);
  why := pg_temp.err(format('select retire_character(%L)', m));
  perform tests.unbecome();
  if why is not null then raise exception 'retiring a waiting mask with an open file: %', why; end if;
  if not pg_temp.refunded(w1, l1, 30) or pg_temp.how(m) is distinct from 'retired' or waiting(m) then raise exception 'retiring did not close the file as failed and the stay as retired'; end if;
  perform pg_temp.lapse(5);
  if exists (select 1 from files_due(1000) d where d.character = m) then raise exception 'the retired mask''s file is still due'; end if;

  -- ======== the thread is answered by the call that makes it ========
  w1 := pg_temp.writer('cf-n1'); w2 := pg_temp.writer('cf-n2');
  m := pg_temp.waiting_mask(pg_temp.writer('cf-g10'), 'Cf Ten');
  perform pg_temp.letter(w1, m, 'beta', 'One.'); l1 := pg_temp.letter_of(w1);
  other := pg_temp.waiting_mask(pg_temp.writer('cf-g11'), 'Cf Eleven');
  perform pg_temp.letter(w2, other, 'beta', 'Two.'); l2 := pg_temp.letter_of(w2);
  perform pg_temp.lapse(10);
  file := pg_temp.file_of(m);
  other_file := pg_temp.file_of(other);
  update seasons set ends_at = now() where ends_at is null;
  insert into seasons (number, starts_at) select max(number) + 1, now() from seasons;
  answer := close_file(file, 'placed', l1, 'x', 'cf-agency');
  perform pg_temp.answer_ok(answer, 'placed in a season with no Pound thread yet');
  next_thr := answer -> 'thread' ->> 'id';
  if next_thr is null or next_thr = thr::text or answer -> 'act' ->> 'thread' is distinct from next_thr then raise exception 'the call that made the thread does not answer it: %', answer; end if;
  answer := close_file(other_file, 'placed', l2, 'x', 'cf-agency');
  if answer -> 'thread' is distinct from 'null'::jsonb or answer -> 'act' ->> 'thread' is distinct from next_thr then raise exception 'the next call answers a thread: %', answer; end if;
end $$;
