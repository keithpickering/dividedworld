-- Letters, the file, the ruling and the refund (supabase/migrations/0545_adoption_files.sql; docs/plans/2026-12-21-the-pound-plan.md, Task 8), beside 0520-letters.acceptance.sql and 0520-close-file.acceptance.sql,
-- which hold the refusals, the four verdicts and the refunds end to end. This file holds what they leave open: the races, what follows a mask to its adopter, a Turn that lands while the mask waits, a reclaim dropped
-- and asked again, what a placement clears, the Act's own guards, and what the service's reads scan. The accounts and masks are this file's own (af..., Af ...). Races first.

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
create function pg_temp.letter(who uuid, mask uuid, class text, body text) returns jsonb language plpgsql as $$
begin perform pg_temp.as_(who); return write_letter(mask, class, body); end $$;
create function pg_temp.reclaim_as(who uuid, mask uuid) returns jsonb language plpgsql as $$
begin perform pg_temp.as_(who); return reclaim(mask); end $$;
create function pg_temp.give_up_as(who uuid, mask uuid) returns void language plpgsql as $$
begin perform pg_temp.as_(who); perform give_up(mask); end $$;
create function pg_temp.writer(label text, balance integer default 500) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin insert into wallets (account, balance) values (who, balance); return who; end $$;
create function pg_temp.fill(who uuid, leaving integer default 0) returns void language plpgsql as $$
begin
  while (select count(*) from characters c where c.owner = who and c.retired_at is null and not waiting(c.id)) < 6 - leaving loop
    perform tests.character(who, 'Af Fill ' || substr(gen_random_uuid()::text, 1, 18));
  end loop;
end $$;
-- A file's closing time is made earlier, as if the hours had passed.
create function pg_temp.lapse(mask uuid, hours integer default 5) returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  update adoption_files f set closes_at = closes_at - make_interval(hours => hours) from pound_stays s where s.id = f.stay and s.character = mask;
  alter table adoption_files enable trigger user;
end $$;
create function pg_temp.letter_of(who uuid, mask uuid) returns uuid language sql as $$
  select l.id from adoption_letters l join adoption_files f on f.id = l.file join pound_stays s on s.id = f.stay where l.account = who and s.character = mask order by l.at desc limit 1 $$;

-- ---- Committed, for the races ----
create function pg_temp.committed_writer(who uuid) returns void language sql as $$
  select tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'af-' || %1$L || '@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into wallets (account, balance) values (%1$L, 500);
  $sql$, who)) $$;
create function pg_temp.committed_mask(who uuid, mask uuid) returns void language sql as $$
  select tests.commit(format($sql$
    insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, 'Af ' || substr(%2$L, 1, 18), now(), now());
    insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now());
  $sql$, who, mask)) $$;
-- A waiting mask of a fresh giver's, committed.
create function pg_temp.committed_waiting(giver uuid, mask uuid) returns void language plpgsql as $$
begin
  perform pg_temp.committed_writer(giver);
  perform pg_temp.committed_mask(giver, mask);
  perform tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform give_up(%L); end $f$ $sql$, jsonb_build_object('sub', giver, 'role', 'authenticated'), mask));
end $$;
create function pg_temp.committed_letter(who uuid, mask uuid) returns void language sql as $$
  select tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform write_letter(%L, 'beta', 'Take me.'); end $f$ $sql$, jsonb_build_object('sub', who, 'role', 'authenticated'), mask)) $$;
-- The mask's file closed `hours` ago, committed.
create function pg_temp.committed_stale(mask uuid, hours integer) returns void language sql as $$
  select tests.commit(format($sql$
    alter table adoption_files disable trigger user;
    update adoption_files f set closes_at = now() - make_interval(hours => %s) from pound_stays s where s.id = f.stay and s.character = %L;
    alter table adoption_files enable trigger user;
  $sql$, hours, mask)) $$;
create function pg_temp.committed_lapse(mask uuid) returns void language sql as $$ select pg_temp.committed_stale(mask, 1) $$;
create function pg_temp.close_sql(mask uuid, verdict text, writer uuid default null) returns text language sql as $$
  select format('select close_file(%L, %L, %L, %L, %L)', (select id from adoption_files f where f.stay in (select s.id from pound_stays s where s.character = mask) order by opened_at desc limit 1),
    verdict, case when writer is not null then pg_temp.letter_of(writer, mask) end, case when verdict in ('placed', 'nobody') then 'A line.' end, 'af-agency') $$;
create function pg_temp.letter_sql(mask uuid) returns text language sql as $$ select format('select write_letter(%L, %L, %L)', mask, 'beta', 'Take me.') $$;
do $$ begin
  perform tests.commit($sql$
    insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
    insert into settings (key, value) values ('pound', '{"letterPrice": 30, "fileHours": 1, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}') on conflict (key) do update set value = excluded.value;
    insert into characters (name, staff, staff_kind, debuted_at) values ('Af Agency', 'af-agency', 'persona', now());
    create function tests.af_racer(who uuid, stmt text) returns text language plpgsql as $f$
    declare got text;
    begin
      perform set_config('lock_timeout', '20s', true);
      perform set_config('request.jwt.claims', case when who is null then '' else jsonb_build_object('sub', who, 'role', 'authenticated')::text end, true);
      execute stmt into got;
      return got;
    exception when others then return 'ERR ' || sqlerrm;
    end $f$
  $sql$);
end $$;
-- `holder` runs and stays uncommitted; `stmt` is sent beside it and seen to wait on a lock (or to answer), then the holder commits. Answers what `stmt` answered, 'ERR ...' where it raised.
create function pg_temp.behind(holder_who uuid, holder text, who uuid, stmt text, what text) returns text language plpgsql as $$
declare url text := current_setting('kayfabb.scratch_url'); tries integer := 0; got text; first text;
begin
  perform extensions.dblink_connect('af_h', url);
  perform extensions.dblink_connect('af_c', url);
  perform extensions.dblink_exec('af_h', 'begin');
  select n into first from extensions.dblink('af_h', format('select tests.af_racer(%L, %L)', holder_who, holder)) as x(n text);
  if first like 'ERR %' then raise exception '%: the holder raised %', what, first; end if;
  perform extensions.dblink_send_query('af_c', format('select /* af_c */ tests.af_racer(%L, %L)', who, stmt));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%af_c%' and datname = current_database() and pid <> pg_backend_pid() and wait_event_type = 'Lock') or extensions.dblink_is_busy('af_c') = 0;
    tries := tries + 1;
    if tries > 1200 then raise exception '%: it neither waited nor answered', what; end if;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('af_h', 'commit');
  select r into got from extensions.dblink_get_result('af_c') as x(r text);
  perform * from extensions.dblink_get_result('af_c') as x(r text);
  perform extensions.dblink_disconnect('af_h');
  perform extensions.dblink_disconnect('af_c');
  return got;
end $$;

-- For a race `behind` cannot stage: `stmt` is sent on a connection of its own, named `conn`, and seen to wait on a lock; one that answers at once raises, unless `may_answer`. `answer` reads what it answered and closes the connection.
create function pg_temp.sent(conn text, who uuid, stmt text, may_answer boolean default false) returns void language plpgsql as $$
declare tries integer := 0;
begin
  perform extensions.dblink_connect(conn, current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_send_query(conn, format('select /* %s */ tests.af_racer(%L, %L)', conn, who, stmt));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%/* ' || conn || ' */%' and datname = current_database() and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    if extensions.dblink_is_busy(conn) = 0 then
      if may_answer then exit; end if;
      raise exception '% answered without waiting', conn;
    end if;
    tries := tries + 1;
    if tries > 1200 then raise exception '% neither waited nor answered', conn; end if;
    perform pg_sleep(0.025);
  end loop;
end $$;
create function pg_temp.answer(conn text) returns text language plpgsql as $$
declare got text;
begin
  select r into got from extensions.dblink_get_result(conn) as x(r text);
  perform * from extensions.dblink_get_result(conn) as x(r text);
  perform extensions.dblink_disconnect(conn);
  return got;
end $$;
-- A connection that holds a row until it is released.
create function pg_temp.held(stmt text) returns void language plpgsql as $$
begin
  perform extensions.dblink_connect('af_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('af_h', 'begin');
  perform 1 from extensions.dblink('af_h', stmt) as x(n integer);
end $$;
create function pg_temp.released() returns void language plpgsql as $$
begin
  perform extensions.dblink_exec('af_h', 'commit');
  perform extensions.dblink_disconnect('af_h');
end $$;

-- ---- A reclaim against the first letter ----
do $$
declare g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  got := pg_temp.behind(w, pg_temp.letter_sql(m), g, format('select reclaim(%L)', m), 'a reclaim behind the first letter');
  perform pg_temp.expect(got::jsonb -> 'waits' = 'true' and waiting(m), 'a reclaim behind the first letter took the mask: ' || got);
  g := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  got := pg_temp.behind(g, format('select reclaim(%L)', m), w, pg_temp.letter_sql(m), 'a first letter behind a reclaim');
  perform pg_temp.expect(got = 'ERR that character is not in the Pound' and not exists (select 1 from adoption_letters l where l.account = w), 'a letter behind a reclaim: ' || coalesce(got, 'null'));
end $$;

-- ---- A letter against the writer's own spending: the price is charged on what is left ----
do $$
declare g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  got := pg_temp.behind(null, format('select wallet_move(%L, -490, ''play'', null, null)', w), w, pg_temp.letter_sql(m), 'a letter behind a spend');
  perform pg_temp.expect(got = 'ERR your wallet holds less than that' and (select balance = 10 from wallets where account = w), 'a letter behind a spend: ' || coalesce(got, 'null'));
end $$;

-- ---- A letter against the writer's own new character: the roster is counted after it ----
do $$
declare g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text; i integer;
begin
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  for i in 1 .. 5 loop perform pg_temp.committed_mask(w, gen_random_uuid()); end loop;
  got := pg_temp.behind(w, format('select create_character(%L, %L)', 'Af Sixth', 'alpha'), w, pg_temp.letter_sql(m), 'a letter behind a creation');
  perform pg_temp.expect(got = 'ERR your roster is full; giving up another character frees a slot', 'a letter behind a creation: ' || coalesce(got, 'null'));
end $$;

-- ---- A letter that waited past the close is refused by the clock, not by when it was sent ----
do $$
declare g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); w2 uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_writer(w2);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.held(format('select 1 from characters where id = %L for no key update', m));
  perform pg_temp.sent('af_1', w2, pg_temp.letter_sql(m));
  -- The file closes now, while the letter waits for the mask: after the letter's transaction began.
  perform tests.commit(format($sql$
    alter table adoption_files disable trigger user;
    update adoption_files f set closes_at = clock_timestamp() from pound_stays s where s.id = f.stay and s.character = %L;
    alter table adoption_files enable trigger user;
  $sql$, m));
  perform pg_temp.released();
  got := pg_temp.answer('af_1');
  perform pg_temp.expect(got = 'ERR this file has closed', 'a letter that waited past the close: ' || coalesce(got, 'null'));
end $$;

-- ---- A letter against the close ----
do $$
declare g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); w2 uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text; first_file uuid;
begin
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_writer(w2);
  perform pg_temp.committed_letter(w, m);
  got := pg_temp.behind(w2, pg_temp.letter_sql(m), null, pg_temp.close_sql(m, 'failed'), 'a close behind a letter');
  perform pg_temp.expect(got::jsonb -> 'closed' = 'true', 'a close behind a letter: ' || got);
  perform pg_temp.expect((select count(*) = 2 from letter_refunds r join adoption_letters l on l.id = r.letter where l.account in (w, w2)), 'a letter written as the file closed failed was not refunded');
  perform pg_temp.expect((select count(*) = 2 from wallets where account in (w, w2) and balance = 500), 'the two prices did not come back');
  -- The other way: the letter waits for the close and opens a new file.
  g := gen_random_uuid(); w := gen_random_uuid(); w2 := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_writer(w2);
  perform pg_temp.committed_letter(w, m);
  first_file := open_file_of(m);
  got := pg_temp.behind(null, pg_temp.close_sql(m, 'failed'), w2, pg_temp.letter_sql(m), 'a letter behind a close');
  perform pg_temp.expect(got not like 'ERR %', 'a letter behind a close: ' || got);
  perform pg_temp.expect(open_file_of(m) is distinct from first_file and not exists (select 1 from letter_refunds r join adoption_letters l on l.id = r.letter where l.account = w2), 'the letter behind a close joined the ruled file');
end $$;

-- ---- An admin's retirement against the close ----
do $$
declare adm uuid := gen_random_uuid(); g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_writer(adm);
  perform tests.commit(format('insert into admins (account) values (%L)', adm));
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.committed_lapse(m);
  got := pg_temp.behind(null, pg_temp.close_sql(m, 'nobody'), adm, format('select retire_character(%L)', m), 'a retirement behind a close');
  perform pg_temp.expect(got not like 'ERR %' and not waiting(m), 'a retirement behind a close: ' || got);
  perform pg_temp.expect((select string_agg(l.how, ',') = 'retired' from pound_leaves l join pound_stays s on s.id = l.stay where s.character = m), 'the stay was not left once, as retired');
  g := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.committed_lapse(m);
  got := pg_temp.behind(adm, format('select retire_character(%L)', m), null, pg_temp.close_sql(m, 'nobody'), 'a close behind a retirement');
  perform pg_temp.expect(got like '%"why": "ruled"%', 'a close behind a retirement: ' || got);
  perform pg_temp.expect((select count(*) = 1 and bool_and(r.verdict = 'failed') from adoption_rulings r join adoption_files f on f.id = r.file join pound_stays s on s.id = f.stay where s.character = m), 'a retired mask''s file has another ruling');
  perform pg_temp.expect((select balance = 500 from wallets where account = w), 'the price did not come back');
end $$;

-- ---- A first letter, a retirement and the giver's reclaim at once: none deadlocks ----
do $$
declare
  adm uuid := gen_random_uuid(); g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); m uuid := gen_random_uuid();
  conn text; got text;
begin
  perform pg_temp.committed_writer(adm);
  perform tests.commit(format('insert into admins (account) values (%L)', adm));
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.held(format('select 1 from characters where id = %L for no key update', m));
  -- Each is seen to wait before the next is sent, so the letter is first at the mask's row and the retirement second.
  perform pg_temp.sent('af_1', w, pg_temp.letter_sql(m));
  perform pg_temp.sent('af_2', adm, format('select retire_character(%L)', m));
  perform pg_temp.sent('af_3', g, format('select reclaim(%L)', m));
  perform pg_temp.released();
  foreach conn in array array['af_1', 'af_2', 'af_3'] loop
    got := pg_temp.answer(conn);
    perform pg_temp.expect(case conn when 'af_3' then got = 'ERR that character is not yours to take back' else got not like 'ERR %' end, format('%s of a letter, a retirement and a reclaim: %s', conn, got));
  end loop;
  -- The file the letter opened was closed by the retirement, and the price came back.
  perform pg_temp.expect((select balance = 500 from wallets where account = w) and not exists (select 1 from adoption_files_open o join adoption_files f on f.id = o.file join pound_stays s on s.id = f.stay where s.character = m),
    'the file opened before the retirement took the mask was left open');
end $$;

-- ---- Two adoptions filling one roster ----
do $$
declare g uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); w uuid := gen_random_uuid(); m uuid := gen_random_uuid(); n uuid := gen_random_uuid(); got text; i integer;
begin
  perform pg_temp.committed_writer(w);
  for i in 1 .. 5 loop perform pg_temp.committed_mask(w, gen_random_uuid()); end loop;
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_waiting(g2, n);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.committed_letter(w, n);
  perform pg_temp.committed_lapse(m);
  perform pg_temp.committed_lapse(n);
  got := pg_temp.behind(null, pg_temp.close_sql(m, 'placed', w), null, pg_temp.close_sql(n, 'placed', w), 'a second adoption behind the first');
  perform pg_temp.expect(got = '{"why": "seat", "closed": false}', 'a second adoption into a full roster: ' || got);
  perform pg_temp.expect((select count(*) = 6 from characters c where c.owner = w and c.retired_at is null and not waiting(c.id)), 'the writer holds more than the cap');
  perform pg_temp.expect(open_file_of(n) is not null, 'the seat answer ruled the file');
end $$;

-- ---- A creation against the close ----
do $$
declare g uuid; w uuid; m uuid; got text; i integer;
begin
  g := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_writer(w);
  for i in 1 .. 5 loop perform pg_temp.committed_mask(w, gen_random_uuid()); end loop;
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.committed_lapse(m);
  got := pg_temp.behind(w, format('select create_character(%L, %L)', 'Af Last Slot', 'alpha'), null, pg_temp.close_sql(m, 'placed', w), 'a close behind a creation');
  perform pg_temp.expect(got like '%"why": "seat"%', 'a close behind a creation: ' || got);
  g := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_writer(w);
  for i in 1 .. 5 loop perform pg_temp.committed_mask(w, gen_random_uuid()); end loop;
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.committed_lapse(m);
  got := pg_temp.behind(null, pg_temp.close_sql(m, 'placed', w), w, format('select create_character(%L, %L)', 'Af Too Late', 'alpha'), 'a creation behind a close');
  perform pg_temp.expect(got like 'ERR a player runs at most %', 'a creation behind a close: ' || got);
  perform pg_temp.expect((select count(*) = 6 from characters c where c.owner = w and c.retired_at is null and not waiting(c.id)), 'the writer holds more than the cap');
end $$;

-- ---- Two closes of one file: one ruling, one move, one refund ----
do $$
declare g uuid := gen_random_uuid(); w uuid := gen_random_uuid(); w2 uuid := gen_random_uuid(); m uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_writer(adm);
  perform pg_temp.committed_waiting(g, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_writer(w2);
  perform pg_temp.committed_letter(w, m);
  perform pg_temp.committed_letter(w2, m);
  perform tests.commit(format('insert into admins (account) values (%L); insert into conduct_decisions (account, admin, outcome, note) values (%L, %L, ''ban'', '''')', adm, w2, adm));
  perform pg_temp.committed_lapse(m);
  got := pg_temp.behind(null, pg_temp.close_sql(m, 'placed', w), null, pg_temp.close_sql(m, 'placed', w), 'a second close behind the first');
  perform pg_temp.expect(got = '{"why": "ruled", "closed": false}', 'two closes: ' || got);
  perform pg_temp.expect((select count(*) = 2 from character_owners o where o.character = m), 'two closes moved the mask twice');
  perform pg_temp.expect((select count(*) = 1 from wallet_events e where e.account = w2 and e.kind = 'refund'), 'two closes refunded twice');
  perform pg_temp.expect((select count(*) = 1 from acts a where a.kind = 'placement' and a.target_act_id = (select s.act from pound_stays s where s.character = m)), 'two closes wrote two placements');
end $$;

-- ---- Two closes in a season with no Pound thread yet: the second waits for the one that makes it, and does not hand it on as new ----
do $$
declare g uuid; w uuid; m uuid; masks uuid[] := '{}'; got text; i integer;
begin
  for i in 1 .. 2 loop
    g := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
    perform pg_temp.committed_waiting(g, m);
    perform pg_temp.committed_writer(w);
    perform pg_temp.committed_letter(w, m);
    perform pg_temp.committed_lapse(m);
    masks := masks || m;
  end loop;
  perform tests.commit('update seasons set pound_thread = null where ends_at is null');
  got := pg_temp.behind(null, pg_temp.close_sql(masks[1], 'nobody'), null, pg_temp.close_sql(masks[2], 'nobody'), 'a close behind the one that makes the thread');
  perform pg_temp.expect(got::jsonb -> 'closed' = 'true' and got::jsonb -> 'thread' = 'null', 'the second close: ' || got);
  perform pg_temp.expect((select count(distinct a.thread) = 1 from acts a join pound_stays s on s.act = a.target_act_id where a.kind = 'placement' and s.character = any (masks)), 'the two rulings are in two threads');
end $$;

-- ---- The sweep closes several stale files at once ----
do $$
declare g uuid; w uuid; m uuid; got text; i integer; masks uuid[] := '{}'; writers uuid[] := '{}';
begin
  for i in 1 .. 3 loop
    g := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
    perform pg_temp.committed_waiting(g, m);
    perform pg_temp.committed_writer(w);
    perform pg_temp.committed_letter(w, m);
    perform pg_temp.committed_stale(m, 50);
    masks := masks || m; writers := writers || w;
  end loop;
  select n into got from extensions.dblink(current_setting('kayfabb.scratch_url'), 'select refund_stale_files(100)::text') as x(n text);
  perform pg_temp.expect(got = '3', 'the sweep of three stale files answered ' || coalesce(got, 'null'));
  perform pg_temp.expect((select count(*) = 3 from wallets x where x.account = any (writers) and x.balance = 500), 'the sweep did not give every price back');
end $$;

-- ---- The sweep beside a writer with a letter in a later file: every account is taken before any mask ----
do $$
declare g uuid; w uuid := gen_random_uuid(); m uuid; masks uuid[] := '{}'; ids uuid[]; got text; letter text; i integer;
begin
  -- The one the sweep waits for comes before the one that writes, in the order it takes them.
  ids := array(select x from (values (gen_random_uuid()), (gen_random_uuid())) v(x) order by x);
  for i in 1 .. 2 loop
    g := gen_random_uuid(); m := gen_random_uuid();
    perform pg_temp.committed_waiting(g, m);
    masks := masks || m;
  end loop;
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_letter(w, masks[1]);
  for i in 1 .. 2 loop
    perform pg_temp.committed_writer(ids[i]);
    perform pg_temp.committed_letter(ids[i], masks[2]);
  end loop;
  perform pg_temp.committed_stale(masks[1], 60);
  perform pg_temp.committed_stale(masks[2], 50);
  perform pg_temp.held(format('select 1 from accounts where id = %L for no key update', ids[1]));
  perform pg_temp.sent('af_1', null, 'select refund_stale_files(100)');
  -- With the sweep holding no mask yet, the letter waits for nothing and is refused at once.
  perform pg_temp.sent('af_2', ids[2], pg_temp.letter_sql(masks[1]), true);
  perform pg_temp.released();
  letter := pg_temp.answer('af_2');
  got := pg_temp.answer('af_1');
  perform pg_temp.expect(got = '2' and letter = 'ERR this file has closed', format('the sweep: %s, the letter beside it: %s', got, letter));
end $$;

-- ---- The sweep beside one that holds the season and then pays: the season is taken before any wallet ----
do $$
declare g uuid; w uuid := gen_random_uuid(); m uuid; masks uuid[] := '{}'; got text; paid text; i integer;
begin
  for i in 1 .. 2 loop
    g := gen_random_uuid(); m := gen_random_uuid();
    perform pg_temp.committed_waiting(g, m);
    masks := masks || m;
  end loop;
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_letter(w, masks[1]);
  perform pg_temp.committed_letter(w, masks[2]);
  -- The second file's giver waits to take the mask back, so its close writes in the season's thread.
  perform tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform reclaim(%L); end $f$ $sql$, jsonb_build_object('sub', g, 'role', 'authenticated'), m));
  perform pg_temp.committed_stale(masks[1], 60);
  perform pg_temp.committed_stale(masks[2], 50);
  perform pg_temp.held('select 1 from seasons where ends_at is null for no key update');
  perform pg_temp.sent('af_1', null, 'select refund_stale_files(100)');
  select r into paid from extensions.dblink('af_h', format('select tests.af_racer(null, %L)', format('select balance from wallets where account = %L for no key update', w))) as x(r text);
  perform pg_temp.released();
  got := pg_temp.answer('af_1');
  perform pg_temp.expect(got = '2' and paid = '440', format('the sweep: %s, the wallet beside it: %s', got, paid));
  perform pg_temp.expect(not waiting(masks[2]), 'the waiting reclaim did not land');
end $$;

-- ======== In the file's own transaction ========
do $$ begin
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
end $$;

-- ---- A duel's ban follows the mask to its adopter ----
do $$
declare
  t uuid := tests.thread('Af duels'); o uuid[] := '{}'; c uuid[] := '{}'; p uuid; opens timestamptz; closes timestamptz; w uuid; entries jsonb := '[]'; got jsonb; i integer; why text;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('afmatch', 'Af Match', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}');
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null;
  for i in 1 .. 2 loop
    o := o || tests.account('af-duel-' || i);
    c := c || tests.character(o[i], 'Af Duel ' || i, 'alpha', now() - interval '10 days');
    entries := entries || jsonb_build_array(jsonb_build_object('player', o[i], 'character', c[i], 'reason', 'reaction.received', 'amount', case when i = 1 then 100 else 250 end));
  end loop;
  insert into card_ledger (account, card, kind, price) values (o[1], 'afmatch', 'bought', 0);
  p := (play_card(o[1], 'afmatch', c[1], c[2], '{}', 0, '', 'character', tests.post(c[2], t, 'Cast at.')) ->> 'id')::uuid;
  select s.opens, s.closes into opens, closes from duel_sides s where s.play = p and s.character = c[1];
  perform pg_temp.give_up_as(o[1], c[1]);
  perform pg_temp.expect(apply_settlement((select max(ends_at) from settlements), opens, '[]') -> 'applied' = 'true', 'the window before the duel was not applied');
  got := apply_settlement(opens, closes, entries);
  perform pg_temp.expect(got -> 'applied' = 'true' and banned_until(c[1]) > now(), format('the waiting mask was not banned: %s %s', got, (select jsonb_agg(to_jsonb(r)) from duel_results r where r.play = p)));
  w := pg_temp.writer('af-duel-w');
  perform pg_temp.letter(w, c[1], 'alpha', 'Me.');
  perform pg_temp.lapse(c[1]);
  perform close_file(open_file_of(c[1]), 'placed', pg_temp.letter_of(w, c[1]), 'x', 'af-agency');
  perform pg_temp.expect((select owner = w from characters where id = c[1]) and banned_until(c[1]) > now(), 'the ban did not stay with the adopted mask');
  perform pg_temp.as_(w);
  why := pg_temp.said(format('select post(%L, %L, %L)', t, c[1], 'Banned?'));
  perform pg_temp.expect(why like '%this character is banned until%', 'the adopter''s post through the banned mask: ' || coalesce(why, 'taken'));
  perform tests.become(w);
  perform pg_temp.expect((select m.banned_until > now() from my_characters m where m.id = c[1]), 'the adopter''s My characters shows no ban');
  perform tests.unbecome();
end $$;

-- ---- An announced Turn that lands while the mask waits, then a reclaim or an adoption ----
do $$
declare g uuid := pg_temp.writer('af-turn-g'); w uuid := pg_temp.writer('af-turn-w'); back uuid; gone uuid; n bigint;
begin
  back := tests.character(g, 'Af Turn Back', 'alpha', now() - interval '10 days');
  gone := tests.character(g, 'Af Turn Gone', 'alpha', now() - interval '10 days');
  perform tests.queue_old_turn(back, 'beta');
  perform tests.queue_old_turn(gone, 'beta');
  perform pg_temp.give_up_as(g, back);
  perform pg_temp.give_up_as(g, gone);
  -- Asked and landed before this transaction's now(), as a Turn of an earlier window is.
  update pending_turns set asked_at = now() - interval '2 hours' where character in (back, gone);
  perform masks_change(now() - interval '1 hour');
  perform pg_temp.expect((select class_key from class_now(back, 'infinity')) = 'beta' and (select class_key from class_now(gone, 'infinity')) = 'beta', 'setup: the Turns did not land');
  n := (select count(*) from class_history where character = back);
  perform pg_temp.reclaim_as(g, back);
  perform pg_temp.expect((select class_key from class_now(back, 'infinity')) = 'beta' and (select count(*) from class_history where character = back) = n, 'a reclaim changed the class that landed while it waited');
  perform pg_temp.letter(w, gone, 'alpha', 'Me.');
  perform pg_temp.lapse(gone);
  perform close_file(open_file_of(gone), 'placed', pg_temp.letter_of(w, gone), 'x', 'af-agency');
  perform pg_temp.expect((select class_key from class_now(gone, 'infinity')) = 'alpha' and (select max(started_at) from class_history where character = gone) = now(), 'the adoption did not start the letter''s class');
end $$;

-- ---- The giver's own letter is chosen while their reclaim waits: they have the mask back, so they are told that alone ----
do $$
declare
  g uuid := pg_temp.writer('af-own-giver');
  m uuid;
  got jsonb;
begin
  m := tests.character(g, 'Af Mine Again', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.letter(g, m, 'beta', 'Mine again.');
  perform pg_temp.reclaim_as(g, m);
  perform pg_temp.lapse(m, 30);
  got := close_file(open_file_of(m), 'placed', pg_temp.letter_of(g, m), 'Back you go.', 'af-agency');
  perform pg_temp.expect(got -> 'closed' = 'true' and (select string_agg(a.sub, ',' order by a.sub) from alerts a where a.account = g and a.character = m and a.kind = 'ruling') = 'letterChosen',
    'the giver whose own letter was chosen was told: ' || coalesce((select string_agg(a.sub, ',' order by a.sub) from alerts a where a.account = g and a.character = m), 'nothing'));
end $$;

-- ---- Only a placement names a letter: one named with any other verdict is a program's mistake, and nothing is written ----
do $$
declare g uuid := pg_temp.writer('af-stray-g'); w uuid := pg_temp.writer('af-stray-w'); m uuid; file uuid; verdict text; letter uuid; got text;
begin
  m := tests.character(g, 'Af Stray', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.letter(w, m, 'beta', 'One.');
  perform pg_temp.lapse(m, 30);
  file := open_file_of(m);
  foreach verdict in array array['nobody', 'failed', 'off'] loop
    foreach letter in array array[gen_random_uuid(), pg_temp.letter_of(w, m)] loop
      got := pg_temp.said(format('select close_file(%L, %L, %L, %L, %L)', file, verdict, letter, 'x', 'af-agency'));
      perform pg_temp.expect(got = '22023 | only a placement names a letter', format('%s with a letter named: %s', verdict, coalesce(got, 'it was taken')));
      perform pg_temp.expect(open_file_of(m) = file, verdict || ' with a letter named closed the file');
    end loop;
  end loop;
end $$;

-- ---- A reclaim dropped as full and asked again on a second file ----
do $$
declare g uuid := pg_temp.writer('af-full-g'); w uuid := pg_temp.writer('af-full-w'); m uuid; got jsonb; its_stay uuid;
begin
  m := tests.character(g, 'Af Full', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  select s.id into its_stay from pound_stays s where s.character = m;
  perform pg_temp.letter(w, m, 'beta', 'One.');
  perform pg_temp.reclaim_as(g, m);
  perform pg_temp.fill(g);
  perform pg_temp.lapse(m);
  perform close_file(open_file_of(m), 'nobody', null, 'No.', 'af-agency');
  perform pg_temp.expect((select string_agg(e.how || ' ' || e.why, ',') from pound_reclaim_ends e where e.stay = its_stay) = 'dropped full' and waiting(m), 'the reclaim was not dropped as full');
  perform pg_temp.letter(w, m, 'beta', 'Again.');
  got := pg_temp.reclaim_as(g, m);
  perform pg_temp.expect(got -> 'waits' = 'true' and (select count(*) from pound_reclaims r where r.stay = its_stay) = 2, 'a dropped reclaim could not be asked again on a later file: ' || got::text);
  update characters set retired_at = now() where id in (select c.id from characters c where c.owner = g and c.id <> m limit 1);
  perform pg_temp.lapse(m);
  got := close_file(open_file_of(m), 'nobody', null, 'No.', 'af-agency');
  perform pg_temp.expect(got -> 'reclaim' ->> 'kind' = 'reclaim' and not waiting(m), 'the reclaim asked again did not land');
end $$;

-- ---- Why a letter's price came back, as its refund says it ----
do $$
declare g uuid; w uuid; full_one uuid; m uuid; verdict text; n integer := 0;
begin
  foreach verdict in array array['placed', 'nobody', 'failed', 'off'] loop
    n := n + 1;
    g := pg_temp.writer('af-why-g' || n); w := pg_temp.writer('af-why-w' || n); full_one := pg_temp.writer('af-why-f' || n);
    m := tests.character(g, 'Af Why ' || n, 'alpha', now() - interval '10 days');
    perform pg_temp.give_up_as(g, m);
    perform pg_temp.letter(w, m, 'beta', 'One.');
    perform pg_temp.letter(full_one, m, 'beta', 'Two.');
    perform pg_temp.fill(full_one);
    perform pg_temp.lapse(m);
    perform close_file(open_file_of(m), verdict, case when verdict = 'placed' then pg_temp.letter_of(w, m) end, case when verdict in ('placed', 'nobody') then 'x' end, 'af-agency');
    -- A ruling gives back only what was set aside; a file with no ruling gives every price back, and says which way it ended.
    perform pg_temp.expect((select r.why from letter_refunds r where r.letter = pg_temp.letter_of(full_one, m)) is not distinct from (case when verdict in ('placed', 'nobody') then 'setAside' else verdict end)
        and (select r.why from letter_refunds r where r.letter = pg_temp.letter_of(w, m)) is not distinct from (case when verdict in ('placed', 'nobody') then null else verdict end),
      format('a file closed %s says of its refunds: the full writer %s, the other %s', verdict, (select r.why from letter_refunds r where r.letter = pg_temp.letter_of(full_one, m)), (select r.why from letter_refunds r where r.letter = pg_temp.letter_of(w, m))));
  end loop;
end $$;

-- ---- Which Act the giver's alert about a waiting reclaim names: the reclaim that landed, the ruling that dropped it, or the give-up where nothing else was written ----
do $$
declare g uuid; w uuid; m uuid; verdict text; is_full boolean; got jsonb; told alerts%rowtype; stay_act uuid; n integer := 0;
begin
  for verdict, is_full in values ('nobody', false), ('failed', false), ('nobody', true), ('failed', true) loop
    n := n + 1;
    g := pg_temp.writer('af-tell-g' || n); w := pg_temp.writer('af-tell-w' || n);
    m := tests.character(g, 'Af Tell ' || n, 'alpha', now() - interval '10 days');
    perform pg_temp.give_up_as(g, m);
    perform pg_temp.letter(w, m, 'beta', 'One.');
    perform pg_temp.reclaim_as(g, m);
    if is_full then perform pg_temp.fill(g); end if;
    perform pg_temp.lapse(m);
    got := close_file(open_file_of(m), verdict, null, case when verdict = 'nobody' then 'x' end, 'af-agency');
    select s.act into stay_act from pound_stays s where s.character = m;
    select a.* into told from alerts a where a.account = g and a.character = m and a.kind = 'ruling';
    perform pg_temp.expect(told.sub = (case when is_full then 'reclaimDropped' else 'reclaimLanded' end)
        and told.act = coalesce((got -> 'reclaim' ->> 'id')::uuid, (got -> 'act' ->> 'id')::uuid, stay_act),
      format('a reclaim at a file closed %s, a full roster %s: told %s of the Act of kind %s', verdict, is_full, told.sub, (select a.kind from acts a where a.id = told.act)));
  end loop;
end $$;

-- ---- A reclaim dropped by a failed file: with no Act to say so, the giver's screen is told to read again ----
do $$
declare g uuid := pg_temp.writer('af-drop-g'); w uuid := pg_temp.writer('af-drop-w'); m uuid;
begin
  m := tests.character(g, 'Af Drop', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.letter(w, m, 'beta', 'One.');
  perform pg_temp.reclaim_as(g, m);
  perform pg_temp.fill(g);
  delete from broadcasts_due where true;
  perform close_file(open_file_of(m), 'failed', null, null, null);
  perform pg_temp.expect(waiting(m) and exists (select 1 from broadcasts_due where topic = 'account:' || g and event = 'self'), 'the giver was not told to read again');
end $$;

-- ---- The class asked for starts at the adoption even where the mask already holds it, so the Turn's cooldown runs from it ----
do $$
declare g uuid := pg_temp.writer('af-held-g'); w uuid := pg_temp.writer('af-held-w'); m uuid;
begin
  m := tests.character(g, 'Af Held', 'beta', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.letter(w, m, 'beta', 'One.');
  perform pg_temp.lapse(m);
  perform close_file(open_file_of(m), 'placed', pg_temp.letter_of(w, m), 'x', 'af-agency');
  perform pg_temp.expect((select max(started_at) = now() from class_history where character = m), 'the class the mask already held did not start again at the adoption');
end $$;

-- ---- What a placement clears, and what it pokes ----
do $$
declare g uuid := pg_temp.writer('af-left-g'); w uuid := pg_temp.writer('af-left-w'); m uuid; t uuid := tests.thread('Af leftovers'); before_ bigint;
begin
  insert into gear_kinds (key, rarity) values ('af-hat', 'common');
  m := tests.character(g, 'Af Left', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.letter(w, m, 'beta', 'One.');
  perform pg_temp.lapse(m);
  -- Left by a write that passed its check before the give-up committed.
  insert into gear_worn (character, layer, gear, x, y, w, turn) values (m, 0, 'af-hat', 0.5, 0.5, 0.5, 0);
  insert into presence (character, place_kind, place, board, place_since, online_since, seen_at) values (m, 'thread', t, (select board from threads where id = t), now(), now(), now());
  delete from broadcasts_due where true;
  perform close_file(open_file_of(m), 'placed', pg_temp.letter_of(w, m), 'x', 'af-agency');
  perform pg_temp.expect((select k.kind = 'placement' and k.target_act_id = s.act from character_owners o join acts k on k.id = o.cause_act join pound_stays s on s.character = o.character where o.character = m and o.owner = w),
    'the adopter''s ownership does not name the placement that gave it');
  perform pg_temp.expect(not exists (select 1 from gear_worn where character = m), 'the old player''s gear stayed on the mask');
  perform pg_temp.expect(not exists (select 1 from presence where character = m), 'the mask stayed in a presence box');
  perform pg_temp.expect(exists (select 1 from broadcasts_due where topic = 'account:' || g and event = 'self') and exists (select 1 from broadcasts_due where topic = 'account:' || w and event = 'self'),
    'the giver and the adopter were not both told to read again');
end $$;

-- ---- The Act's payload and its writer ----
do $$
declare g uuid := pg_temp.writer('af-act-g'); m uuid; bot uuid; own uuid; give_act uuid; t uuid; why text; other uuid;
begin
  m := tests.character(g, 'Af Act', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  select s.act into give_act from pound_stays s where s.character = m;
  select a.thread into t from acts a where a.id = give_act;
  select id into bot from characters where staff = 'af-agency';
  own := tests.character(g, 'Af Own');
  other := tests.post(own, t, 'Not a give-up.');
  foreach why in array array['{"verdict": "placed", "line": ""}', format('{"verdict": "placed", "line": "%s"}', repeat('a', 281)), '{"verdict": "maybe", "line": "x"}',
                             '{"verdict": "nobody", "line": "x", "letter": "y"}', '{"verdict": "nobody"}', '{"verdict": "nobody", "line": 3}'] loop
    perform pg_temp.expect(pg_temp.said(format('select write_staff_act(%L, %L, %L, %L, %L)', 'af-agency', 'placement', t, give_act, why)) like '23514 | %acts_placement_payload%', 'a placement''s payload was taken: ' || why);
  end loop;
  perform pg_temp.expect(pg_temp.said(format('select write_staff_act(%L, %L, %L, %L, %L)', 'af-agency', 'placement', t, give_act, '{"verdict": "nobody", "line": "x"}')) is null, 'a sound placement was refused');
  perform pg_temp.expect(pg_temp.said(format('select write_staff_act(%L, %L, %L, %L, %L)', 'af-agency', 'placement', t, other, '{"verdict": "nobody", "line": "x"}')) like '%a placement is of a give_up%', 'a placement of a post was taken');
  why := pg_temp.said(format('insert into acts (character, kind, thread, target_act_id, payload) values (%L, %L, %L, %L, %L)', own, 'placement', t, give_act, '{"verdict": "nobody", "line": "x"}'));
  perform pg_temp.expect(why like '%a placement is a staff character''s Act%', 'a player''s placement: ' || coalesce(why, 'taken'));
  perform set_config('kayfabb.staff_writer', 'on', true);
  why := pg_temp.said(format('insert into acts (character, kind, thread, target_act_id, payload) values (%L, %L, %L, %L, %L)', own, 'placement', t, give_act, '{"verdict": "nobody", "line": "x"}'));
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect(why like '%a placement is a staff character''s Act%', 'a player''s placement with the staff setting on: ' || coalesce(why, 'taken'));
end $$;

-- ---- A ruling of a file that has not closed is a program's error ----
do $$
declare g uuid := pg_temp.writer('af-early-g'); w uuid := pg_temp.writer('af-early-w'); m uuid; why text;
begin
  m := tests.character(g, 'Af Early', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.letter(w, m, 'beta', 'One.');
  foreach why in array array[pg_temp.close_sql(m, 'nobody'), pg_temp.close_sql(m, 'placed', w)] loop
    perform pg_temp.expect(pg_temp.said(why) = '55000 | that file has not closed', 'a ruling before the close: ' || coalesce(pg_temp.said(why), 'taken'));
  end loop;
  perform pg_temp.expect(close_file(open_file_of(m), 'off', null, null, 'af-agency') -> 'closed' = 'true', 'an open file could not be closed as off');
end $$;

-- ---- write_letter answers the giver as it answers anyone ----
do $$
declare g uuid := pg_temp.writer('af-same-g', 29); x uuid := pg_temp.writer('af-same-x', 29); rich uuid := pg_temp.writer('af-same-r'); m uuid; a jsonb; b jsonb; said_g text; said_x text;
begin
  m := tests.character(g, 'Af Same', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  perform pg_temp.as_(g);
  said_g := pg_temp.said(format('select write_letter(%L, %L, %L)', m, 'beta', 'x'));
  perform pg_temp.as_(x);
  said_x := pg_temp.said(format('select write_letter(%L, %L, %L)', m, 'beta', 'x'));
  perform pg_temp.expect(said_g = said_x and said_g like '%your wallet holds less than that%', format('a short wallet: the giver %s, a stranger %s', said_g, said_x));
  update wallets set balance = 500 where account in (g, x);
  a := pg_temp.letter(g, m, 'beta', 'x');
  b := pg_temp.letter(x, m, 'beta', 'x');
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(a) k) = (select array_agg(k order by k) from jsonb_object_keys(b) k) and a ->> 'closes_at' = b ->> 'closes_at' and a ->> 'balance' = b ->> 'balance',
    format('the giver''s answer %s, a stranger''s %s', a, b));
end $$;

-- ---- files_due reads the open list, not the history ----
do $$
declare g uuid := pg_temp.writer('af-plan-g'); w uuid := pg_temp.writer('af-plan-w'); m uuid; its_stay uuid; reads bigint;
begin
  m := tests.character(g, 'Af Plan', 'alpha', now() - interval '10 days');
  perform pg_temp.give_up_as(g, m);
  select s.id into its_stay from pound_stays s where s.character = m;
  insert into adoption_files (stay, closes_at) select its_stay, now() - interval '100 days' from generate_series(1, 3000);
  insert into settlements (starts_at, ends_at, season) select now() + interval '1 hour', now() + interval '2 hours', max(id) from seasons;
  perform pg_temp.letter(w, m, 'beta', 'One.');
  perform pg_temp.expect(not exists (select 1 from files_due(1000) d where d.character = m), 'a file still open to letters is due');
  perform pg_temp.lapse(m, 30);
  analyze adoption_files;
  analyze adoption_files_open;
  reads := (select x.entries + x.fetched from tests.xstats() x where x.rel = 'adoption_files');
  perform pg_temp.expect((select count(*) from files_due(1000) d where d.character = m) = 1, 'the open file is not due');
  reads := (select x.entries + x.fetched from tests.xstats() x where x.rel = 'adoption_files') - reads;
  perform pg_temp.expect(reads < 200, format('files_due read %s rows of 3001 files', reads));
end $$;

-- ---- Nobody but the service role reads or runs any of it, but a player's write_letter (0565) ----
do $$
declare fn text; who text; tbl text;
begin
  foreach who in array array['anon', 'authenticated'] loop
    foreach fn in array array['pound_setting()', 'roster_full(uuid)', 'set_aside(uuid)', 'open_file_of(uuid)', 'write_reclaim(uuid, uuid, uuid)', 'write_letter(uuid, text, text)', 'files_due(integer)', 'file_letters(uuid)',
                              'close_file(uuid, text, uuid, text, text)', 'refund_stale_files(integer)'] loop
      -- A player writes letters (0565); the rest stays the service's.
      perform pg_temp.expect(has_function_privilege(who, fn, 'execute') = (who = 'authenticated' and fn = 'write_letter(uuid, text, text)'), who || ' may or may not run ' || fn || ', the other way about');
    end loop;
    foreach tbl in array array['adoption_files', 'adoption_files_open', 'adoption_letters', 'adoption_rulings', 'letter_refunds', 'pound_reclaims', 'pound_reclaim_ends'] loop
      perform pg_temp.expect(not has_table_privilege(who, tbl, 'select'), who || ' can read ' || tbl);
    end loop;
  end loop;
  foreach tbl in array array['adoption_files', 'adoption_letters', 'adoption_rulings', 'letter_refunds', 'pound_reclaims', 'pound_reclaim_ends'] loop
    perform pg_temp.expect(not has_table_privilege('service_role', tbl, 'insert, update, delete'), 'service_role can write ' || tbl);
  end loop;
end $$;
