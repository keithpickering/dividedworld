-- The Pound, Task 8 (docs/plans/2026-12-21-the-pound-plan.md): writing a letter for a waiting mask, its refusals, and what files_due and file_letters give the service.
-- The functions are not granted yet, so a caller is the file's own role with the caller's claim set. A file's closing time is moved back in adoption_files.closes_at,
-- which stands for hours passing.
--
-- Not decided by the Spec, so not asserted: the refusals' SQLSTATEs; the order in which refusals that both apply are made; whether the body is stored trimmed.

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
  select concat_ws(',', (select count(*) from acts), (select count(*) from wallet_events), (select count(*) from adoption_files), (select count(*) from adoption_letters),
                   (select coalesce(sum(balance), 0) from wallets)) $$;
create function pg_temp.refused(who uuid, mask uuid, class text, body text, words text, what text) returns void language plpgsql as $$
declare before_ text := pg_temp.written(); why text;
begin
  perform pg_temp.as_(who);
  why := pg_temp.err(format('select write_letter(%L, %L, %L)', mask, class, body));
  if why is null or position(words in why) = 0 then raise exception '%: %', what, coalesce(why, 'it was taken'); end if;
  if pg_temp.written() <> before_ then raise exception '%: something was written', what; end if;
end $$;

do $$
declare
  g uuid; x uuid; w uuid[]; i integer; full_ uuid; poor uuid; m uuid; m2 uuid; m3 uuid; turning uuid; live uuid; adm uuid := tests.account('lt-adm');
  answer jsonb; second jsonb; first_letter uuid; acts_n bigint; got uuid[]; keys text; f record; give_act uuid; file uuid; long text := repeat('a', 1000); why text; due text;
begin
  insert into admins (account) values (adm);
  perform pg_temp.setting('systemEnabled', 'true');
  delete from settings where key = 'pound';
  g := pg_temp.writer('lt-giver');
  for i in 1 .. 9 loop w[i] := pg_temp.writer('lt-w' || i); end loop;
  m := pg_temp.waiting_mask(g, 'Lt Waits');
  acts_n := (select count(*) from acts);

  -- ---- With no `pound` row: 50 orbs, 24 hours, 8 letters ----
  answer := pg_temp.letter(w[1], m, 'beta', 'Take me.');
  if answer ->> 'letter' is null then raise exception 'write_letter answered %', answer; end if;
  first_letter := (answer ->> 'letter')::uuid;
  if (answer ->> 'closes_at')::timestamptz is distinct from now() + interval '24 hours' then raise exception 'the file does not close 24 hours after: %', answer; end if;
  if (answer ->> 'balance')::integer is distinct from 450 or pg_temp.balance(w[1]) <> 450 then raise exception 'a letter did not cost 50: %', answer; end if;
  if (select count(*) from wallet_events e where e.account = w[1] and e.kind = 'letter' and e.change = -50 and e.ref = first_letter) is distinct from 1 then raise exception 'no letter event of -50 naming the letter'; end if;
  if (select count(*) from acts) is distinct from acts_n then raise exception 'writing a letter wrote an Act'; end if;
  second := pg_temp.letter(w[2], m, 'alpha', '  ' || long || '  ');
  if (second ->> 'closes_at')::timestamptz is distinct from (answer ->> 'closes_at')::timestamptz then raise exception 'a later letter did not join the file'; end if;
  -- The giver writes like any other.
  if pg_temp.letter(g, m, 'alpha', 'x') ->> 'letter' is null then raise exception 'the giver could not write'; end if;

  -- ---- Refusals, each with nothing written ----
  perform pg_temp.refused(w[1], m, 'beta', 'Again.', 'you already have a letter in this file', 'a second letter');
  live := tests.character(w[9], 'Lt Live');
  perform pg_temp.refused(w[3], live, 'beta', 'Hi.', 'that character is not in the Pound', 'a mask that is not waiting');
  perform pg_temp.refused(w[3], m, 'gamma', 'Hi.', 'there is no such class', 'a class that is none');
  perform pg_temp.refused(w[3], m, 'beta', '', 'a letter is 1 to 1000 characters', 'an empty body');
  perform pg_temp.refused(w[3], m, 'beta', '    ', 'a letter is 1 to 1000 characters', 'a body of spaces');
  perform pg_temp.refused(w[3], m, 'beta', long || 'a', 'a letter is 1 to 1000 characters', 'a body of 1001');
  poor := pg_temp.writer('lt-poor', 49);
  perform pg_temp.refused(poor, m, 'beta', 'Hi.', 'your wallet holds less than that', 'a short wallet');
  full_ := pg_temp.writer('lt-full');
  perform pg_temp.fill(full_);
  perform pg_temp.refused(full_, m, 'beta', 'Hi.', 'your roster is full; giving up another character frees a slot', 'a full roster');
  perform pg_temp.setting('systemEnabled', 'false');
  perform pg_temp.refused(w[3], m, 'beta', 'Hi.', 'the Pound is closed right now', 'The System off');
  delete from settings where key = 'systemEnabled';
  perform pg_temp.refused(w[3], m, 'beta', 'Hi.', 'the Pound is closed right now', 'no systemEnabled');
  perform pg_temp.setting('systemEnabled', 'true');
  for i in 3 .. 7 loop perform pg_temp.letter(w[i], m, 'alpha', 'Letter.'); end loop;
  perform pg_temp.refused(w[8], m, 'alpha', 'Ninth.', 'this file is full', 'a ninth letter');

  -- ---- The row's values ----
  perform pg_temp.setting('pound', '{"letterPrice": 7, "fileHours": 3, "staleHours": 48, "lettersMost": 2, "rulingsPerDay": 20}');
  m2 := pg_temp.waiting_mask(pg_temp.writer('lt-giver2'), 'Lt Waits Two');
  x := pg_temp.writer('lt-exact', 7);
  answer := pg_temp.letter(x, m2, 'beta', 'All I have.');
  if (answer ->> 'closes_at')::timestamptz is distinct from now() + interval '3 hours' or (answer ->> 'balance')::integer is distinct from 0 then raise exception 'the row''s price and hours: %', answer; end if;
  perform pg_temp.letter(w[1], m2, 'beta', 'Two.');
  perform pg_temp.refused(w[2], m2, 'beta', 'Three.', 'this file is full', 'a third letter where the most is two');

  -- ---- A file that has closed and is not ruled on ----
  perform pg_temp.setting('pound', '{"letterPrice": 7, "fileHours": 3, "staleHours": 48, "lettersMost": 20, "rulingsPerDay": 20}');
  perform pg_temp.lapse(100);
  perform pg_temp.refused(w[8], m, 'alpha', 'Late.', 'this file has closed', 'a letter after the file closed');

  -- ---- files_due: closed, unruled, no pending Turn, the stay begun before a settlement's end; oldest first ----
  delete from settlements where true;
  if exists (select 1 from files_due(10)) then raise exception 'a file is due with no settlement'; end if;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '3 hours', now() - interval '1 hour', (select max(id) from seasons), now());
  if exists (select 1 from files_due(10)) then raise exception 'a file is due whose stay began after every settlement ended'; end if;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
  -- A third mask's file closes after the other two, and a fourth mask has an announced Turn pending.
  m3 := pg_temp.waiting_mask(pg_temp.writer('lt-giver3'), 'Lt Waits Three');
  perform pg_temp.letter(w[8], m3, 'beta', 'Third.');
  x := pg_temp.writer('lt-giver4');
  turning := tests.character(x, 'Lt Turning', 'alpha', now() - interval '10 days');
  perform tests.queue_old_turn(turning, 'beta');
  perform pg_temp.as_(x);
  perform give_up(turning);
  perform pg_temp.letter(w[7], turning, 'beta', 'Turning.');
  perform pg_temp.lapse(4);
  -- m2 closed 101 hours before m3 and m did too, m2 having had 3 hours to m's 24.
  due := (select string_agg(d.character::text, ',' order by d.closes_at) from files_due(10) d);
  if due is distinct from concat_ws(',', m2, m, m3) and due is distinct from concat_ws(',', m, m2, m3) then raise exception 'files_due: %', (select jsonb_agg(to_jsonb(d)) from files_due(10) d); end if;
  if (select string_agg(d.character::text, ',') from files_due(10) d) is distinct from due then raise exception 'files_due is not oldest first'; end if;
  if (select string_agg(d.character::text, ',') from files_due(1) d) is distinct from split_part(due, ',', 1) then raise exception 'files_due(1) is not the oldest alone'; end if;
  select a.id into give_act from acts a where a.kind = 'give_up' and a.character = m;
  select * into f from files_due(10) d where d.character = m;
  if f.act is distinct from give_act or f.file is null or f.closes_at is null then raise exception 'files_due row: %', to_jsonb(f); end if;

  -- ---- file_letters: the letters whose writer has a slot and is not barred, by letter ----
  file := f.file;
  got := (select array_agg(l.letter) from file_letters(file) l);
  if coalesce(array_length(got, 1), 0) <> 8 or got is distinct from (select array_agg(t.letter order by t.letter) from unnest(got) t(letter)) then raise exception 'file_letters is not the eight letters ordered by letter: %', got; end if;
  select string_agg(distinct k, ',' order by k) into keys from file_letters(file) l, jsonb_object_keys(to_jsonb(l)) k;
  if keys is distinct from 'body,letter' then raise exception 'file_letters names more than the letter and its body: %', keys; end if;
  if (select btrim(l.body) from file_letters(file) l where l.letter = first_letter) is distinct from 'Take me.' then
    raise exception 'file_letters does not give the letter''s body';
  end if;
  perform pg_temp.fill(w[1]);
  insert into conduct_decisions (account, admin, outcome, note) values (w[2], adm, 'ban', '');
  got := (select array_agg(l.letter) from file_letters(file) l);
  if coalesce(array_length(got, 1), 0) <> 6 or first_letter = any (got)
     or exists (select 1 from wallet_events e where e.account = w[2] and e.kind = 'letter' and e.ref = any (got) and e.at = now() and e.change = -50) then
    raise exception 'file_letters keeps a writer with a full roster or a barred one: %', got;
  end if;

  -- ---- The service's are no client's, and a visitor writes no letter (a signed-in player does, once Task 16 grants it) ----
  if has_function_privilege('anon', 'write_letter(uuid, text, text)', 'execute') then raise exception 'anon can run write_letter'; end if;
  foreach why in array array['files_due(integer)', 'file_letters(uuid)', 'close_file(uuid, text, uuid, text, text)', 'refund_stale_files(integer)'] loop
    if has_function_privilege('anon', why, 'execute') or has_function_privilege('authenticated', why, 'execute') then raise exception 'anon or authenticated can run %', why; end if;
  end loop;
end $$;
