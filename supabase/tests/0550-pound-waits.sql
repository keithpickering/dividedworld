-- The Pound's two waits (supabase/migrations/0550_pound_waits.sql; docs/plans/2026-12-23-pound-waits-plan.md, Task 1), beside 0550-pound-waits.acceptance.sql, which holds the refusals, the two columns, the
-- letters and the admin's retirement. This file holds what it leaves open: the races and a wait that ends while a call waits on a lock, a longer wait over a reclaim already waiting, a leave and a stay in one
-- instant, what is read before a stranger is refused, a stranger's code and hint, ruling after ruling, the rounding, and the grants. The accounts and masks are this file's own (pw2..., Pw2 ...). Races first: the
-- settings they need are committed, and a later block that changes one holds its row until the file rolls back.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
-- What a statement raised, as sqlstate, words and hint; null where it was taken.
create function pg_temp.said(who uuid, stmt text) returns text language plpgsql as $$
declare c text; m text; h text;
begin
  perform pg_temp.as_(who);
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = returned_sqlstate, m = message_text, h = pg_exception_hint;
  return concat_ws(' | ', c, m, nullif(h, ''));
end $$;
create function pg_temp.waits(v jsonb) returns void language sql as $$
  insert into settings (key, value) values ('poundWaits', v) on conflict (key) do update set value = excluded.value $$;
create function pg_temp.minute(at timestamptz) returns text language sql as $$
  select to_char(date_trunc('minute', at + interval '59.999999 seconds') at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' $$;
create function pg_temp.not_yet(at timestamptz) returns text language sql as $$
  select '55000 | you can take that character back from ' || pg_temp.minute(at) || ', unless somebody adopts it first | kayfabb.refusal' $$;
create function pg_temp.too_soon(at timestamptz) returns text language sql as $$
  select '55000 | that character came out of the Pound too recently; you can give it up from ' || pg_temp.minute(at) || ' | kayfabb.refusal' $$;
create function pg_temp.went_in(mask uuid) returns timestamptz language sql as $$
  select s.at from pound_stays s where s.character = mask and not exists (select 1 from pound_leaves l where l.stay = s.id) $$;
create function pg_temp.came_out(mask uuid) returns timestamptz language sql as $$
  select l.at from pound_stays s join pound_leaves l on l.stay = s.id where s.character = mask order by s.at desc limit 1 $$;
-- A mask's stays and leaves as if they had happened `by_` earlier.
create function pg_temp.shift_sql(mask uuid, by_ interval) returns text language sql as $$
  select format($sql$
    alter table pound_stays disable trigger pound_stays_no_update;
    alter table pound_leaves disable trigger pound_leaves_no_update;
    update pound_leaves l set at = l.at - %2$L::interval from pound_stays s where s.id = l.stay and s.character = %1$L;
    update pound_stays s set at = s.at - %2$L::interval where s.character = %1$L;
    alter table pound_stays enable always trigger pound_stays_no_update;
    alter table pound_leaves enable always trigger pound_leaves_no_update;
  $sql$, mask, by_) $$;
create function pg_temp.shift(mask uuid, by_ interval) returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
  execute pg_temp.shift_sql(mask, by_);
end $$;
create function pg_temp.writer(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin insert into wallets (account, balance) values (who, 500); return who; end $$;
create function pg_temp.mine(who uuid, mask uuid) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform tests.become(who);
  select to_jsonb(v) into j from my_characters v where v.id = mask;
  perform tests.unbecome();
  return j;
end $$;

-- ---- Committed, for the races ----
create function pg_temp.committed_writer(who uuid) returns void language sql as $$
  select tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'pw2-' || %1$L || '@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into wallets (account, balance) values (%1$L, 500);
  $sql$, who)) $$;
create function pg_temp.committed_mask(who uuid, mask uuid) returns void language plpgsql as $$
begin
  perform pg_temp.committed_writer(who);
  perform tests.commit(format($sql$
    insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, 'Pw2 ' || substr(%2$L, 1, 18), now(), now());
    insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now());
  $sql$, who, mask));
end $$;
create function pg_temp.committed_call(who uuid, stmt text) returns void language sql as $$
  select tests.commit(format($sql$ do $f$ begin perform set_config('request.jwt.claims', %L, true); perform %s; end $f$ $sql$, jsonb_build_object('sub', who, 'role', 'authenticated'), stmt)) $$;
do $$ begin
  perform tests.commit($sql$
    insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
    insert into settings (key, value) values ('pound', '{"letterPrice": 30, "fileHours": 1, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}') on conflict (key) do update set value = excluded.value;
    insert into settings (key, value) values ('poundWaits', '{"takeBack": {"unit": "hour", "count": 1}, "giveUp": {"unit": "hour", "count": 1}}') on conflict (key) do update set value = excluded.value;
    create function tests.pw2_racer(who uuid, stmt text) returns text language plpgsql as $f$
    declare got text;
    begin
      perform set_config('lock_timeout', '20s', true);
      perform set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
      execute stmt into got;
      return got;
    exception when others then return 'ERR ' || sqlerrm;
    end $f$
  $sql$);
end $$;
-- `holder` runs and stays uncommitted; `stmt` is sent beside it and seen to wait on a lock (or to answer); `pause` seconds pass; the holder commits. Answers what `stmt` answered, 'ERR ...' where it raised.
create function pg_temp.behind(holder_who uuid, holder text, who uuid, stmt text, what text, pause double precision default 0) returns text language plpgsql as $$
declare url text := current_setting('kayfabb.scratch_url'); tries integer := 0; got text; first text;
begin
  perform extensions.dblink_connect('pw2_h', url);
  perform extensions.dblink_connect('pw2_c', url);
  perform extensions.dblink_exec('pw2_h', 'begin');
  select n into first from extensions.dblink('pw2_h', format('select tests.pw2_racer(%L, %L)', holder_who, holder)) as x(n text);
  if first like 'ERR %' then raise exception '%: the holder raised %', what, first; end if;
  perform extensions.dblink_send_query('pw2_c', format('select /* pw2_c */ tests.pw2_racer(%L, %L)', who, stmt));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%pw2_c%' and pid <> pg_backend_pid() and wait_event_type = 'Lock') or extensions.dblink_is_busy('pw2_c') = 0;
    tries := tries + 1;
    if tries > 1200 then raise exception '%: it neither waited nor answered', what; end if;
    perform pg_sleep(0.025);
  end loop;
  perform pg_sleep(pause);
  perform extensions.dblink_exec('pw2_h', 'commit');
  select r into got from extensions.dblink_get_result('pw2_c') as x(r text);
  perform * from extensions.dblink_get_result('pw2_c') as x(r text);
  perform extensions.dblink_disconnect('pw2_h');
  perform extensions.dblink_disconnect('pw2_c');
  return got;
end $$;

-- ---- A give-up against a reclaim, both waits set ----
do $$
declare a uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_mask(a, m);
  -- reclaim reads for an open stay before any lock, so beside an uncommitted give-up it has nothing to take back; asked again it reads the stay and its wait.
  got := pg_temp.behind(a, format('select give_up(%L)', m), a, format('select reclaim(%L)', m), 'a reclaim beside a give-up');
  perform pg_temp.expect(got = 'ERR that character is not yours to take back' and waiting(m), 'a reclaim beside a give-up: ' || coalesce(got, 'null'));
  perform pg_temp.expect(pg_temp.said(a, format('select reclaim(%L)', m)) = pg_temp.not_yet(pg_temp.went_in(m) + interval '1 hour'), 'a reclaim after the give-up it raced is inside the wait');
  -- A give-up behind a reclaim reads the leave that reclaim wrote.
  perform tests.commit(pg_temp.shift_sql(m, interval '2 hours'));
  got := pg_temp.behind(a, format('select reclaim(%L)', m), a, format('select give_up(%L)', m), 'a give-up behind a reclaim');
  perform pg_temp.expect(got like 'ERR that character came out of the Pound too recently; you can give it up from %' and not waiting(m), 'a give-up behind a reclaim: ' || coalesce(got, 'null'));
end $$;

-- ---- A wait that ends while the call waits for the lock is over ----
do $$
declare a uuid := gen_random_uuid(); m uuid := gen_random_uuid(); got text;
begin
  perform pg_temp.committed_mask(a, m);
  perform pg_temp.committed_call(a, format('give_up(%L)', m));
  -- The take-back wait ends a second and a half from now.
  perform tests.commit(pg_temp.shift_sql(m, interval '1 hour' - interval '1500 milliseconds'));
  got := pg_temp.behind(a, format('select id from characters where id = %L for no key update', m), a, format('select reclaim(%L)', m), 'a reclaim whose wait ends behind a lock', 2);
  perform pg_temp.expect(got not like 'ERR %' and not waiting(m), 'a reclaim whose wait ended while it waited: ' || coalesce(got, 'null'));
  -- And the give-up wait, the same way.
  perform tests.commit(pg_temp.shift_sql(m, interval '1 hour' - interval '1500 milliseconds'));
  got := pg_temp.behind(a, format('select id from characters where id = %L for no key update', m), a, format('select give_up(%L)', m), 'a give-up whose wait ends behind a lock', 2);
  perform pg_temp.expect(got not like 'ERR %' and waiting(m), 'a give-up whose wait ended while it waited: ' || coalesce(got, 'null'));
end $$;

-- ---- A reclaim against the first letter, as the wait ends ----
do $$
declare a uuid; w uuid; m uuid; got text;
begin
  a := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_call(a, format('give_up(%L)', m));
  got := pg_temp.behind(w, format('select write_letter(%L, ''beta'', ''Take me.'')', m), a, format('select reclaim(%L)', m), 'a reclaim inside the wait behind the first letter');
  perform pg_temp.expect(got like 'ERR you can take that character back from %' and not exists (select 1 from pound_reclaims r join pound_stays s on s.id = r.stay where s.character = m),
    'a reclaim inside the wait behind the first letter: ' || coalesce(got, 'null'));

  a := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_call(a, format('give_up(%L)', m));
  perform tests.commit(pg_temp.shift_sql(m, interval '1 hour' - interval '1500 milliseconds'));
  got := pg_temp.behind(w, format('select write_letter(%L, ''beta'', ''Take me.'')', m), a, format('select reclaim(%L)', m), 'a reclaim behind the first letter as the wait ends', 2);
  perform pg_temp.expect(got like '{%"waits": true%' and waiting(m), 'a reclaim behind the first letter as the wait ends: ' || coalesce(got, 'null'));

  a := gen_random_uuid(); w := gen_random_uuid(); m := gen_random_uuid();
  perform pg_temp.committed_mask(a, m);
  perform pg_temp.committed_writer(w);
  perform pg_temp.committed_call(a, format('give_up(%L)', m));
  perform tests.commit(pg_temp.shift_sql(m, interval '2 hours'));
  got := pg_temp.behind(a, format('select reclaim(%L)', m), w, format('select write_letter(%L, ''beta'', ''Take me.'')', m), 'a first letter behind a reclaim past the wait');
  perform pg_temp.expect(got = 'ERR that character is not in the Pound', 'a first letter behind a reclaim past the wait: ' || coalesce(got, 'null'));
end $$;

-- ---- The functions read the clock, not the transaction's start ----
do $$
declare a uuid := pg_temp.writer('pw2-clock'); m uuid; t uuid := tests.thread('Pw2 clock'); why text;
begin
  m := tests.character(a, 'Pw2 Clock');
  perform pg_temp.waits('{"takeBack": {"unit": "hour", "count": 1}}');
  perform pg_temp.said(a, format('select give_up(%L)', m));
  -- The wait ends after this transaction began and before the call.
  perform pg_temp.shift(m, pg_temp.went_in(m) - (now() - interval '1 hour' + (clock_timestamp() - now())));
  perform pg_sleep(0.01);
  why := pg_temp.said(a, format('select post(%L, %L, %L)', t, m, 'Hi.'));
  perform pg_temp.expect(why = '55000 | that character is in the Pound; you can take it back from My characters | kayfabb.refusal', 'a post after a wait that ended inside the transaction: ' || coalesce(why, 'taken'));
end $$;

-- ---- A write that passed played_by before its give-up committed is told the wait too (acts_well_formed) ----
do $$
declare a uuid := pg_temp.writer('pw2-late'); m uuid; t uuid := tests.thread('Pw2 late'); stmt text; why text; ends timestamptz;
begin
  m := tests.character(a, 'Pw2 Late');
  stmt := format('insert into acts (character, kind, thread, payload) values (%L, ''post'', %L, ''{"body": {"type": "doc", "text": "late"}}'')', m, t);
  perform pg_temp.waits('{"takeBack": {"unit": "hour", "count": 1}}');
  perform pg_temp.said(a, format('select give_up(%L)', m));
  ends := pg_temp.went_in(m) + interval '1 hour';
  why := pg_temp.said(a, stmt);
  perform pg_temp.expect(why = '55000 | that character is in the Pound; you can take it back from ' || pg_temp.minute(ends) || ', unless somebody adopts it first | kayfabb.refusal', 'a late write inside the wait: ' || coalesce(why, 'taken'));
  perform pg_temp.shift(m, interval '1 hour');
  why := pg_temp.said(a, stmt);
  perform pg_temp.expect(why = '55000 | that character is in the Pound; you can take it back from My characters | kayfabb.refusal', 'a late write after the wait: ' || coalesce(why, 'taken'));
end $$;

-- ---- A longer wait over a reclaim already waiting ----
do $$
declare a uuid := pg_temp.writer('pw2-long'); w uuid := pg_temp.writer('pw2-long-w'); m uuid; file uuid; why text; got jsonb; ends timestamptz;
begin
  m := tests.character(a, 'Pw2 Long');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pw2 Agency', 'pw2-agency', 'persona', now());
  perform pg_temp.waits('{"takeBack": {"unit": "hour", "count": 1}}');
  perform pg_temp.said(a, format('select give_up(%L)', m));
  perform pg_temp.shift(m, interval '2 hours');
  perform pg_temp.said(w, format('select write_letter(%L, ''beta'', ''Take me.'')', m));
  perform pg_temp.as_(a);
  got := reclaim(m);
  perform pg_temp.expect(got -> 'waits' = 'true', 'the reclaim did not wait on the file: ' || got::text);
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 3}}');
  ends := pg_temp.went_in(m) + interval '3 days';
  why := pg_temp.said(a, format('select reclaim(%L)', m));
  perform pg_temp.expect(why = pg_temp.not_yet(ends), 'asked again under a longer wait: ' || coalesce(why, 'taken'));
  perform pg_temp.expect((pg_temp.mine(a, m) ->> 'take_back_opens_at')::timestamptz = ends, 'take_back_opens_at does not hold the longer wait over a waiting reclaim');
  perform pg_temp.expect((select count(*) from pound_reclaims r join pound_stays s on s.id = r.stay where s.character = m) = 1, 'the waiting reclaim did not stand');
end $$;

-- ---- A stay and a leave in one instant ----
do $$
declare a uuid := pg_temp.writer('pw2-tie'); m uuid; act uuid; t uuid := tests.thread('Pw2 tie'); first uuid; second uuid; at_ timestamptz := now() - interval '1 hour'; why text; j jsonb;
begin
  m := tests.character(a, 'Pw2 Tie');
  perform pg_temp.waits('{"giveUp": {"unit": "day", "count": 3}}');
  act := tests.post(m, t, 'Before.');
  -- A reclaim's leave and the next stay at one time, and that stay retired: the latest stay is the retired one, so there is no wait.
  insert into pound_stays ("character", owner, class_key, act, at) values (m, a, 'alpha', act, at_ - interval '1 hour') returning id into first;
  insert into pound_leaves (stay, how, at) values (first, 'reclaim', at_);
  insert into pound_stays ("character", owner, class_key, act, at) values (m, a, 'alpha', act, at_) returning id into second;
  j := pg_temp.mine(a, m);
  perform pg_temp.expect(j ->> 'give_up_opens_at' is null and j ->> 'take_back_opens_at' is null, 'an open stay begun as the one before ended: ' || j::text);
  insert into pound_leaves (stay, how, at) values (second, 'retired', at_);
  j := pg_temp.mine(a, m);
  perform pg_temp.expect(j ->> 'give_up_opens_at' is null, 'a retired latest stay over an older reclaim of the same instant: ' || (j ->> 'give_up_opens_at'));
  why := pg_temp.said(a, format('select give_up(%L)', m));
  perform pg_temp.expect(why is null, 'give_up with a retired latest stay over an older reclaim: ' || why);
end $$;

-- ---- Nothing of a wait is read before a stranger is refused, or for a mask that is not waiting ----
do $$
declare
  a uuid := pg_temp.writer('pw2-read'); b uuid := pg_temp.writer('pw2-read-b'); held uuid; returned uuid; never uuid; free uuid; t uuid := tests.thread('Pw2 read');
  before_ bigint; said_ text[]; one uuid;
begin
  held := tests.character(a, 'Pw2 Held'); returned := tests.character(a, 'Pw2 Returned'); never := tests.character(a, 'Pw2 Never'); free := tests.character(a, 'Pw2 Free');
  perform pg_temp.waits('{"giveUp": {"unit": "day", "count": 3}}');
  perform pg_temp.said(a, format('select give_up(%L)', returned));
  perform pg_temp.said(a, format('select reclaim(%L)', returned));
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 3}, "giveUp": {"unit": "day", "count": 3}}');
  perform pg_temp.said(a, format('select give_up(%L)', held));
  set local track_functions = 'all';
  select coalesce(sum(calls), 0) into before_ from pg_stat_xact_user_functions where funcname in ('span_interval', 'pound_take_back_at', 'refusal_time_up', 'waiting_refusal');
  -- A stranger's sqlstate, words and hint are one for a mask inside a wait, and for one never in the Pound.
  foreach one in array array[held, returned, never] loop
    said_ := said_ || pg_temp.said(b, format('select reclaim(%L)', one)) || pg_temp.said(b, format('select give_up(%L)', one));
  end loop;
  perform pg_temp.expect(said_[1] = '42501 | that character is not yours to take back | kayfabb.refusal' and said_[3] = said_[1] and said_[5] = said_[1], 'a stranger''s reclaim: ' || said_::text);
  perform pg_temp.expect(said_[2] = '42501 | you do not play that character | kayfabb.refusal' and said_[4] = said_[2] and said_[6] = said_[2], 'a stranger''s give_up: ' || said_::text);
  perform pg_temp.expect((select coalesce(sum(calls), 0) from pg_stat_xact_user_functions where funcname in ('span_interval', 'pound_take_back_at', 'refusal_time_up', 'waiting_refusal')) = before_, 'a wait was read for a stranger');
  perform pg_temp.as_(a);
  perform played_by(free, a);
  perform pg_temp.expect((select coalesce(sum(calls), 0) from pg_stat_xact_user_functions where funcname in ('span_interval', 'pound_take_back_at', 'refusal_time_up', 'waiting_refusal')) = before_, 'played_by read a wait for a mask that is not waiting');
  -- The counter counts: a waiting mask's own player does read it.
  perform pg_temp.said(a, format('select played_by(%L, %L)', held, a));
  perform pg_temp.expect((select coalesce(sum(calls), 0) from pg_stat_xact_user_functions where funcname = 'pound_take_back_at') > 0, 'the call counts are not being kept, so the two checks above prove nothing');
end $$;

-- ---- Ruled nobody day after day: one reclaim after the wait lands at the next close ----
do $$
declare a uuid := pg_temp.writer('pw2-run'); w uuid := pg_temp.writer('pw2-run-w'); m uuid; why text; got jsonb; file uuid; answer jsonb; day integer;
begin
  m := tests.character(a, 'Pw2 Run');
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 3}}');
  perform pg_temp.said(a, format('select give_up(%L)', m));
  -- files_due gives a file once the window its mask was given up in has settled.
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
  for day in 1..4 loop
    why := pg_temp.said(w, format('select write_letter(%L, ''beta'', ''Take me.'')', m));
    perform pg_temp.expect(why is null, format('the letter of day %s: %s', day, why));
    if day = 4 then
      perform pg_temp.as_(a);
      got := reclaim(m);
      perform pg_temp.expect(got -> 'waits' = 'true', 'the reclaim after the wait did not wait on the file: ' || got::text);
    else
      why := pg_temp.said(a, format('select reclaim(%L)', m));
      perform pg_temp.expect(why = pg_temp.not_yet(pg_temp.went_in(m) + interval '3 days'), format('reclaim on day %s: %s', day, why));
    end if;
    set constraints all immediate;
    set constraints all deferred;
    alter table adoption_files disable trigger user;
    update adoption_files f set closes_at = now() - interval '1 hour' from adoption_files_open o where o.file = f.id;
    alter table adoption_files enable trigger user;
    select d.file into file from files_due(1000) d where d.character = m;
    answer := close_file(file, 'nobody', null, 'Then so.', 'pw2-agency');
    if day < 4 then
      perform pg_temp.expect(waiting(m) and answer -> 'reclaim' = 'null', format('the close of day %s: %s', day, answer));
      perform pg_temp.shift(m, interval '1 day 1 minute');
    end if;
  end loop;
  perform pg_temp.expect(not waiting(m) and answer -> 'reclaim' ->> 'kind' = 'reclaim', 'the reclaim did not land at the next close: ' || answer::text);
end $$;

-- ---- A time is said rounded up to the minute, and a wait is over at the moment it ends ----
do $$
declare a uuid := pg_temp.writer('pw2-min'); m uuid; why text; j jsonb;
begin
  perform pg_temp.expect(refusal_time_up('2027-01-02 16:10:00+00') = '2027-01-02 16:10 UTC', 'a whole minute: ' || refusal_time_up('2027-01-02 16:10:00+00'));
  perform pg_temp.expect(refusal_time_up('2027-01-02 16:10:00.000001+00') = '2027-01-02 16:11 UTC', 'just past a minute: ' || refusal_time_up('2027-01-02 16:10:00.000001+00'));
  perform pg_temp.expect(refusal_time_up('2027-01-02 23:59:00.5+00') = '2027-01-03 00:00 UTC', 'past the last minute of a day: ' || refusal_time_up('2027-01-02 23:59:00.5+00'));
  m := tests.character(a, 'Pw2 Minute');
  perform pg_temp.waits('{"takeBack": {"unit": "hour", "count": 1}, "giveUp": {"unit": "hour", "count": 1}}');
  perform pg_temp.said(a, format('select give_up(%L)', m));
  -- At the instant it ends, by the view's now().
  perform pg_temp.shift(m, pg_temp.went_in(m) - (now() - interval '1 hour'));
  j := pg_temp.mine(a, m);
  perform pg_temp.expect(j ->> 'take_back_opens_at' is null, 'take_back_opens_at at the instant the wait ends: ' || (j ->> 'take_back_opens_at'));
  why := pg_temp.said(a, format('select reclaim(%L)', m));
  perform pg_temp.expect(why is null, 'reclaim once the wait has ended: ' || why);
  perform pg_temp.shift(m, pg_temp.came_out(m) - (now() - interval '1 hour'));
  j := pg_temp.mine(a, m);
  perform pg_temp.expect(j ->> 'give_up_opens_at' is null, 'give_up_opens_at at the instant the wait ends: ' || (j ->> 'give_up_opens_at'));
end $$;

-- ---- No function that answers a wait is a player's ----
do $$
declare who text; fn text;
begin
  foreach who in array array['anon', 'authenticated'] loop
    foreach fn in array array['pound_take_back_at(uuid)', 'refusal_time_up(timestamptz)', 'waiting_refusal(uuid)'] loop
      perform pg_temp.expect(not has_function_privilege(who, fn, 'execute'), who || ' can run ' || fn);
    end loop;
  end loop;
  perform pg_temp.expect(not has_table_privilege('anon', 'my_characters', 'select'), 'anon can read my_characters');
end $$;
