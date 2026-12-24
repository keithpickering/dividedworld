-- The Pound's two waits, Task 1 (docs/plans/2026-12-23-pound-waits-plan.md): how long a given-up character stays before its player can take it back, how long after
-- it comes out before it can go in again, and the two times my_characters tells its player.
--
-- The functions of the Pound are not granted yet, so a caller is the file's own role with the caller's claim set; my_characters is read as a signed-in player.
-- now() does not move within this file and the waits are read on clock_timestamp(), so time passes by moving a character's stays and leaves back (shift), all of one
-- character's together, so their order holds. A wait's end is held by margins of two minutes each side, never at the instant. File closing times are moved back in
-- adoption_files.closes_at.
--
-- Not decided by the Spec, so not asserted: a refusal's SQLSTATE; which refusal is made where two apply other than the take-back wait over a full roster. Not asserted,
-- though the Spec settles it: what reclaim and my_characters say under a longer wait set while a reclaim already waits on a file.

create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.setting(k text, v jsonb) returns void language sql as $$
  insert into settings (key, value) values (k, v) on conflict (key) do update set value = excluded.value $$;
create function pg_temp.waits(v jsonb) returns void language plpgsql as $$
begin
  if v is null then delete from settings where key = 'poundWaits';
  else perform pg_temp.setting('poundWaits', v);
  end if;
end $$;
create function pg_temp.written() returns text language sql as $$
  select concat_ws(',', (select count(*) from acts), (select count(*) from pound_stays), (select count(*) from pound_leaves), (select count(*) from threads),
                   (select count(*) from wallet_events)) $$;
-- What a call says when it is refused (SQLSTATE and message), or null when it is taken.
create function pg_temp.err(who uuid, stmt text) returns text language plpgsql as $$
begin
  perform pg_temp.as_(who);
  execute stmt;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;
-- A refusal in exactly these words, marked as one a player is shown (the hint), with nothing written.
create function pg_temp.refused(who uuid, stmt text, words text, what text) returns void language plpgsql as $$
declare before_ text := pg_temp.written(); why text; hinted text;
begin
  perform pg_temp.as_(who);
  begin
    execute stmt;
  exception when others then
    get stacked diagnostics why = message_text, hinted = pg_exception_hint;
  end;
  if why is null then raise exception '%: it was taken; expected "%"', what, words; end if;
  if why is distinct from words then raise exception '%: said "%", expected "%"', what, why, words; end if;
  if hinted is distinct from 'kayfabb.refusal' then raise exception '%: the hint is "%", so its player would not be shown the words', what, hinted; end if;
  if pg_temp.written() is distinct from before_ then raise exception '%: something was written', what; end if;
end $$;
create function pg_temp.give(who uuid, mask uuid, what text) returns void language plpgsql as $$
declare why text := pg_temp.err(who, format('select give_up(%L)', mask));
begin
  if why is not null then raise exception '%: give_up was refused: %', what, why; end if;
  if waiting(mask) is distinct from true then raise exception '%: after give_up the character is not waiting', what; end if;
end $$;
create function pg_temp.back(who uuid, mask uuid, waits boolean, what text) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.as_(who);
  begin
    answer := reclaim(mask);
  exception when others then
    raise exception '%: reclaim was refused: %', what, sqlerrm;
  end;
  if answer -> 'waits' is distinct from to_jsonb(waits) then raise exception '%: reclaim answered %, expected waits %', what, answer, waits; end if;
  if waiting(mask) is distinct from waits then raise exception '%: after that answer, waiting is %', what, waiting(mask); end if;
  return answer;
end $$;

-- Time passes for one character: its stays and its leaves are moved back together.
create function pg_temp.shift(mask uuid, by_ interval) returns void language plpgsql as $$
begin
  set constraints all immediate;
  set constraints all deferred;
  alter table pound_stays disable trigger pound_stays_no_update;
  alter table pound_leaves disable trigger pound_leaves_no_update;
  update pound_leaves l set at = l.at - by_ from pound_stays s where s.id = l.stay and s.character = mask;
  update pound_stays s set at = s.at - by_ where s.character = mask;
  alter table pound_stays enable always trigger pound_stays_no_update;
  alter table pound_leaves enable always trigger pound_leaves_no_update;
end $$;
-- The open stay's beginning, and the latest stay's leave.
create function pg_temp.went_in(mask uuid) returns timestamptz language sql as $$
  select s.at from pound_stays s where s.character = mask and not exists (select 1 from pound_leaves l where l.stay = s.id) $$;
create function pg_temp.came_out(mask uuid) returns timestamptz language sql as $$
  select l.at from pound_stays s left join pound_leaves l on l.stay = s.id where s.character = mask order by s.at desc limit 1 $$;
create function pg_temp.how(mask uuid) returns text language sql as $$
  select l.how from pound_leaves l join pound_stays s on s.id = l.stay where s.character = mask order by s.at desc limit 1 $$;
-- A time as a refusal says it: in UTC, rounded up to the minute.
create function pg_temp.said(at timestamptz) returns text language sql as $$
  select to_char(date_trunc('minute', at + interval '59.999999 seconds') at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' $$;
create function pg_temp.not_yet(at timestamptz) returns text language sql as $$
  select 'you can take that character back from ' || pg_temp.said(at) || ', unless somebody adopts it first' $$;
create function pg_temp.too_soon(at timestamptz) returns text language sql as $$
  select 'that character came out of the Pound too recently; you can give it up from ' || pg_temp.said(at) $$;

-- The character's row of my_characters as its reader sees it, signed in; null when the reader has no such row.
create function pg_temp.mine(who uuid, mask uuid) returns jsonb language plpgsql as $$
declare j jsonb;
begin
  perform tests.become(who);
  select to_jsonb(v) into j from my_characters v where v.id = mask;
  perform tests.unbecome();
  return j;
end $$;
-- The two columns hold these (null: no wait ahead).
create function pg_temp.opens(who uuid, mask uuid, take_back timestamptz, give timestamptz, what text) returns void language plpgsql as $$
declare j jsonb := pg_temp.mine(who, mask);
begin
  if j is null then raise exception '%: its player has no my_characters row for it', what; end if;
  if not j ? 'take_back_opens_at' then raise exception '%: my_characters has no take_back_opens_at column', what; end if;
  if not j ? 'give_up_opens_at' then raise exception '%: my_characters has no give_up_opens_at column', what; end if;
  if (j ->> 'take_back_opens_at')::timestamptz is distinct from take_back then
    raise exception '%: take_back_opens_at is %, expected %', what, coalesce(j ->> 'take_back_opens_at', 'null'), coalesce(take_back::text, 'null');
  end if;
  if (j ->> 'give_up_opens_at')::timestamptz is distinct from give then
    raise exception '%: give_up_opens_at is %, expected %', what, coalesce(j ->> 'give_up_opens_at', 'null'), coalesce(give::text, 'null');
  end if;
end $$;

create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin
  insert into wallets (account, balance) values (who, 500);
  return who;
end $$;
create function pg_temp.mask(who uuid, label text) returns uuid language sql as $$
  select tests.character(who, label, 'alpha', now() - interval '10 days') $$;
create function pg_temp.fill(who uuid) returns void language plpgsql as $$
begin
  while (select count(*) from characters c where c.owner = who and c.retired_at is null and not waiting(c.id)) < 6 loop
    perform tests.character(who, 'Fill ' || substr(gen_random_uuid()::text, 1, 18));
  end loop;
end $$;

-- A letter, paid for; answers the letter's ledger ref, which close_file takes as the chosen one.
create function pg_temp.letter(who uuid, mask uuid, what text) returns uuid language plpgsql as $$
begin
  perform pg_temp.as_(who);
  begin
    perform write_letter(mask, 'beta', 'Take me.');
  exception when others then
    raise exception '%: the letter was refused: %', what, sqlerrm;
  end;
  return (select e.ref from wallet_events e where e.account = who and e.kind = 'letter' order by e.id desc limit 1);
end $$;
-- Every open file's closing time passes, and the character's file is ruled on.
create function pg_temp.rule(mask uuid, verdict text, chosen uuid, what text) returns jsonb language plpgsql as $$
declare file uuid; answer jsonb;
begin
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  execute 'update adoption_files set closes_at = closes_at - interval ''5 hours'' where true';
  alter table adoption_files enable trigger user;
  select d.file into file from files_due(1000) d where d.character = mask;
  if file is null then raise exception '%: the file is not due', what; end if;
  answer := close_file(file, verdict, chosen, 'Then so.', 'cf-agency');
  if answer -> 'closed' is distinct from 'true'::jsonb then raise exception '%: close_file answered %', what, answer; end if;
  return answer;
end $$;

-- ======== The columns are there, and with no poundWaits nothing is held back ========
do $$
declare
  a uuid := pg_temp.player('pw-none'); m uuid; t uuid := tests.thread('Pw none'); v jsonb;
begin
  m := pg_temp.mask(a, 'Pw Free');
  perform pg_temp.waits(null);
  perform pg_temp.opens(a, m, null, null, 'a character never in the Pound, no row');

  foreach v in array array[null::jsonb, '{}'::jsonb] loop
    perform pg_temp.waits(v);
    perform pg_temp.give(a, m, 'no waits');
    perform pg_temp.opens(a, m, null, null, 'no waits, waiting');
    perform pg_temp.refused(a, format('select post(%L, %L, %L)', t, m, 'Hi.'), 'that character is in the Pound; you can take it back from My characters', 'no waits, a post');
    perform pg_temp.back(a, m, false, 'no waits, at once');
    perform pg_temp.opens(a, m, null, null, 'no waits, back');
    perform pg_temp.give(a, m, 'no waits, in again at once');
    perform pg_temp.back(a, m, false, 'no waits, back again');
  end loop;
end $$;

-- ======== The take-back wait ========
do $$
declare
  a uuid := pg_temp.player('pw-tb'); b uuid := pg_temp.player('pw-tb-other');
  m uuid; never uuid; t uuid := tests.thread('Pw tb'); csay uuid; target uuid;
  ends timestamptz; stranger_in text; stranger_past text; stranger_never text; full_ uuid; fm uuid;
  soon constant text := ', unless somebody adopts it first';
  pound constant text := 'that character is in the Pound; you can take it back from ';
  nothing constant text := 'that character is not yours to take back';
  stmts text[]; s text; theirs_stmts text[];
begin
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 2}}');
  m := pg_temp.mask(a, 'Pw Held');
  never := pg_temp.mask(a, 'Pw Never');
  csay := tests.character(b, 'Pw Cee');
  target := tests.post(csay, t, 'Something to react to.');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('pw-cast', 'Pw Cast', 'sweet', 'common', 'cast', '{post}', null);
  insert into card_ledger (account, card, kind, price) values (a, 'pw-cast', 'bought', 0), (b, 'pw-cast', 'bought', 0);

  perform pg_temp.give(a, m, 'takeBack of 2 days');
  ends := pg_temp.went_in(m) + interval '2 days';
  perform pg_temp.opens(a, m, ends, null, 'waiting inside the take-back wait');
  if pg_temp.mine(b, m) is not null then raise exception 'another account reads the character in my_characters'; end if;

  perform pg_temp.refused(a, format('select reclaim(%L)', m), pg_temp.not_yet(ends), 'reclaim inside the wait');
  stranger_in := pg_temp.err(b, format('select reclaim(%L)', m));
  perform pg_temp.refused(b, format('select reclaim(%L)', m), nothing, 'a stranger''s reclaim inside the wait');
  stranger_never := pg_temp.err(b, format('select reclaim(%L)', never));
  if stranger_never is distinct from stranger_in then raise exception 'a stranger tells a waiting character from one never in the Pound: "%" and "%"', stranger_in, stranger_never; end if;

  stmts := array[
    format('select post(%L, %L, %L)', t, m, 'Hi.'),
    format('select react(%L, %L, %L)', target, m, 'up'),
    format('select turn(%L, %L, %L, false, false)', m, 'beta', 'silent'),
    format('select play_card(%L, %L, %L, %L, %L, 0, %L)', a, 'pw-cast', m, target, '{}', '')];
  theirs_stmts := stmts[1:3] || format('select play_card(%L, %L, %L, %L, %L, 0, %L)', b, 'pw-cast', m, target, '{}', '');
  foreach s in array stmts loop
    perform pg_temp.refused(a, s, pound || pg_temp.said(ends) || soon, 'its player, inside the wait: ' || s);
  end loop;
  foreach s in array theirs_stmts loop
    perform pg_temp.refused(b, s, 'you do not play that character', 'a stranger, inside the wait: ' || s);
  end loop;

  -- Two minutes short of the end, it still holds; two past it, it does not.
  perform pg_temp.shift(m, interval '2 days' - interval '2 minutes');
  ends := pg_temp.went_in(m) + interval '2 days';
  perform pg_temp.refused(a, format('select reclaim(%L)', m), pg_temp.not_yet(ends), 'reclaim two minutes before the end');
  perform pg_temp.opens(a, m, ends, null, 'two minutes before the end');
  perform pg_temp.shift(m, interval '4 minutes');
  perform pg_temp.opens(a, m, null, null, 'waiting past the take-back wait');
  stranger_past := pg_temp.err(b, format('select reclaim(%L)', m));
  if stranger_past is distinct from stranger_in then raise exception 'a stranger''s reclaim says otherwise past the wait: "%" then "%"', stranger_in, stranger_past; end if;
  foreach s in array stmts loop
    perform pg_temp.refused(a, s, pound || 'My characters', 'its player, past the wait: ' || s);
  end loop;
  foreach s in array theirs_stmts loop
    perform pg_temp.refused(b, s, 'you do not play that character', 'a stranger, past the wait: ' || s);
  end loop;
  perform pg_temp.back(a, m, false, 'past the wait with no file');
  perform pg_temp.opens(a, m, null, null, 'back, with no giveUp');
  -- With no giveUp it goes in again at once, and a new take-back wait begins from the new stay.
  perform pg_temp.give(a, m, 'no giveUp: in again at once');
  ends := pg_temp.went_in(m) + interval '2 days';
  perform pg_temp.refused(a, format('select reclaim(%L)', m), pg_temp.not_yet(ends), 'the second stay has its own wait');

  -- A full roster inside the wait is told the wait; past it, the roster.
  full_ := pg_temp.player('pw-tb-full');
  fm := pg_temp.mask(full_, 'Pw Crowded');
  perform pg_temp.give(full_, fm, 'full roster');
  perform pg_temp.fill(full_);
  perform pg_temp.refused(full_, format('select reclaim(%L)', fm), pg_temp.not_yet(pg_temp.went_in(fm) + interval '2 days'), 'a full roster inside the wait');
  perform pg_temp.shift(fm, interval '2 days 2 minutes');
  perform pg_temp.refused(full_, format('select reclaim(%L)', fm), 'your roster is full; giving up another character frees a slot', 'a full roster past the wait');

  -- A shorter wait, or none, set while it waits, is the wait it has.
  perform pg_temp.waits('{"takeBack": {"unit": "hour", "count": 5}}');
  perform pg_temp.refused(a, format('select reclaim(%L)', m), pg_temp.not_yet(pg_temp.went_in(m) + interval '5 hours'), 'retuned to 5 hours');
  perform pg_temp.opens(a, m, pg_temp.went_in(m) + interval '5 hours', null, 'retuned to 5 hours');
  perform pg_temp.waits('{"giveUp": {"unit": "day", "count": 9}}');
  perform pg_temp.opens(a, m, null, null, 'takeBack left out while it waits');
  perform pg_temp.back(a, m, false, 'takeBack left out while it waits');
end $$;

-- ======== Letters, rulings and the take-back wait ========
do $$
declare
  adm uuid := tests.account('pw-adm'); bot uuid; g uuid; w uuid; x uuid;
  m uuid; late uuid; adopted uuid; l uuid; ends timestamptz; answer jsonb;
begin
  insert into admins (account) values (adm);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pw Agency', 'cf-agency', 'persona', now()) returning id into bot;
  perform pg_temp.setting('systemEnabled', 'true');
  perform pg_temp.setting('pound', '{"letterPrice": 30, "fileHours": 1, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}');
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 2}}');

  -- During the wait a letter opens a file, the giver writes one, and nobody is answered as ever.
  g := pg_temp.player('pw-g1'); w := pg_temp.player('pw-w1');
  m := pg_temp.mask(g, 'Pw Letters');
  perform pg_temp.give(g, m, 'letters');
  l := pg_temp.letter(w, m, 'a letter inside the wait');
  l := pg_temp.letter(g, m, 'the giver''s letter inside the wait');
  ends := pg_temp.went_in(m) + interval '2 days';
  perform pg_temp.refused(g, format('select reclaim(%L)', m), pg_temp.not_yet(ends), 'reclaim inside the wait with a file open');
  perform pg_temp.opens(g, m, ends, null, 'inside the wait with a file open');
  answer := pg_temp.rule(m, 'nobody', null, 'nobody inside the wait');
  -- A refused reclaim left nothing waiting on the file for the ruling to land.
  if answer -> 'reclaim' is distinct from 'null'::jsonb or not waiting(m) then raise exception 'a reclaim refused inside the wait landed at the close: %', answer; end if;
  if answer -> 'act' ->> 'kind' is distinct from 'placement' then raise exception 'nobody inside the wait wrote no placement: %', answer; end if;
  perform pg_temp.refused(g, format('select reclaim(%L)', m), pg_temp.not_yet(ends), 'reclaim after a nobody inside the wait');

  -- Then a new file, and once the wait ends a reclaim waits on it and lands at its close, though takeBack was made longer since.
  l := pg_temp.letter(w, m, 'a new file after nobody');
  perform pg_temp.shift(m, interval '2 days 2 minutes');
  perform pg_temp.back(g, m, true, 'past the wait, a file opened inside it');
  perform pg_temp.waits('{"takeBack": {"unit": "week", "count": 8}}');
  answer := pg_temp.rule(m, 'nobody', null, 'nobody over a waiting reclaim');
  if answer -> 'reclaim' ->> 'kind' is distinct from 'reclaim' or waiting(m) or pg_temp.how(m) is distinct from 'reclaim' then
    raise exception 'a waiting reclaim did not land at the close after takeBack was lengthened: %', answer;
  end if;
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 2}}');

  -- A file opened after the wait ended: reclaim waits on it too.
  late := pg_temp.mask(g, 'Pw Late File');
  perform pg_temp.give(g, late, 'late file');
  perform pg_temp.shift(late, interval '2 days 2 minutes');
  l := pg_temp.letter(w, late, 'a letter after the wait');
  perform pg_temp.back(g, late, true, 'past the wait, a file opened after it');

  -- Somebody adopts it inside the wait.
  x := pg_temp.player('pw-w2');
  adopted := pg_temp.mask(g, 'Pw Adopted');
  perform pg_temp.give(g, adopted, 'adopted inside the wait');
  l := pg_temp.letter(x, adopted, 'the adopter''s letter');
  perform pg_temp.rule(adopted, 'placed', l, 'placed inside the wait');
  if (select owner from characters where id = adopted) is distinct from x or waiting(adopted) then raise exception 'a placement inside the take-back wait did not place the character'; end if;
  perform pg_temp.opens(x, adopted, null, null, 'adopted, with no giveUp');
  perform pg_temp.refused(g, format('select reclaim(%L)', adopted), 'that character is not yours to take back', 'the giver after an adoption');
end $$;

-- ======== The give-up wait ========
do $$
declare
  a uuid := pg_temp.player('pw-gu'); b uuid := pg_temp.player('pw-gu-other');
  m uuid; other uuid; fresh uuid; ends timestamptz; stranger_in text; stranger_past text; stranger_never text;
  words constant text := 'you do not play that character';
begin
  perform pg_temp.waits('{"giveUp": {"unit": "hour", "count": 30}}');
  m := pg_temp.mask(a, 'Pw Returner');
  other := pg_temp.mask(a, 'Pw Bystander');
  fresh := tests.character(a, 'Pw Debuted Today');
  perform pg_temp.opens(a, fresh, null, null, 'debuted today, never in the Pound');
  perform pg_temp.opens(a, m, null, null, 'never in the Pound');
  stranger_never := pg_temp.err(b, format('select give_up(%L)', m));

  perform pg_temp.give(a, m, 'the first time in');
  perform pg_temp.opens(a, m, null, null, 'waiting, with giveUp alone');
  perform pg_temp.back(a, m, false, 'with giveUp alone, back at once');
  ends := pg_temp.came_out(m) + interval '30 hours';
  perform pg_temp.opens(a, m, null, ends, 'just reclaimed');
  if pg_temp.mine(b, m) is not null then raise exception 'another account reads the returned character in my_characters'; end if;
  perform pg_temp.refused(a, format('select give_up(%L)', m), pg_temp.too_soon(ends), 'give_up just after a reclaim');
  stranger_in := pg_temp.err(b, format('select give_up(%L)', m));
  perform pg_temp.refused(b, format('select give_up(%L)', m), words, 'a stranger''s give_up inside the wait');
  if stranger_in is distinct from stranger_never then raise exception 'a stranger''s give_up says otherwise inside the wait: "%" then "%"', stranger_never, stranger_in; end if;

  perform pg_temp.give(a, other, 'the player''s other character');
  perform pg_temp.give(a, fresh, 'a character on the day it debuts');

  perform pg_temp.shift(m, interval '30 hours' - interval '2 minutes');
  ends := pg_temp.came_out(m) + interval '30 hours';
  perform pg_temp.refused(a, format('select give_up(%L)', m), pg_temp.too_soon(ends), 'give_up two minutes before the end');
  perform pg_temp.opens(a, m, null, ends, 'two minutes before the give-up end');

  -- A retune is the wait it has.
  perform pg_temp.waits('{"giveUp": {"unit": "week", "count": 1}}');
  perform pg_temp.refused(a, format('select give_up(%L)', m), pg_temp.too_soon(pg_temp.came_out(m) + interval '1 week'), 'retuned to a week');
  perform pg_temp.opens(a, m, null, pg_temp.came_out(m) + interval '1 week', 'retuned to a week');
  perform pg_temp.waits('{"giveUp": {"unit": "hour", "count": 30}}');

  perform pg_temp.shift(m, interval '4 minutes');
  perform pg_temp.opens(a, m, null, null, 'past the give-up wait');
  stranger_past := pg_temp.err(b, format('select give_up(%L)', m));
  if stranger_past is distinct from stranger_never then raise exception 'a stranger''s give_up says otherwise past the wait: "%" then "%"', stranger_never, stranger_past; end if;
  perform pg_temp.give(a, m, 'past the give-up wait');
  -- The latest stay is the one read: the second time out starts the wait anew.
  perform pg_temp.back(a, m, false, 'the second time out');
  perform pg_temp.refused(a, format('select give_up(%L)', m), pg_temp.too_soon(pg_temp.came_out(m) + interval '30 hours'), 'after a second stay');

  -- A character waiting is never told a give-up time, whatever is set since.
  perform pg_temp.waits(null);
  perform pg_temp.give(a, m, 'giveUp removed');
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 2}, "giveUp": {"unit": "day", "count": 9}}');
  perform pg_temp.opens(a, m, pg_temp.went_in(m) + interval '2 days', null, 'waiting again, both waits set, its last leave recent');
end $$;

-- ======== The give-up wait after a close, and after an adoption ========
do $$
declare
  g uuid; w uuid; m uuid; landed uuid; own uuid; l uuid; ends timestamptz;
begin
  perform pg_temp.waits('{"giveUp": {"unit": "day", "count": 4}}');

  g := pg_temp.player('pw-cl-g'); w := pg_temp.player('pw-cl-w');
  landed := pg_temp.mask(g, 'Pw Landed');
  perform pg_temp.give(g, landed, 'to land at a close');
  l := pg_temp.letter(w, landed, 'a letter');
  perform pg_temp.back(g, landed, true, 'a waiting reclaim');
  perform pg_temp.rule(landed, 'nobody', null, 'nobody lands the reclaim');
  if waiting(landed) then raise exception 'the reclaim did not land at the close'; end if;
  ends := pg_temp.came_out(landed) + interval '4 days';
  perform pg_temp.opens(g, landed, null, ends, 'a reclaim that landed at a close');
  perform pg_temp.refused(g, format('select give_up(%L)', landed), pg_temp.too_soon(ends), 'give_up after a reclaim landed at a close');

  m := pg_temp.mask(g, 'Pw Taken In');
  perform pg_temp.give(g, m, 'to be adopted');
  l := pg_temp.letter(w, m, 'the adopter''s letter');
  perform pg_temp.rule(m, 'placed', l, 'adopted by another');
  if pg_temp.how(m) is distinct from 'adoption' then raise exception 'the stay did not end as an adoption'; end if;
  ends := pg_temp.came_out(m) + interval '4 days';
  perform pg_temp.opens(w, m, null, ends, 'adopted by another player');
  perform pg_temp.refused(w, format('select give_up(%L)', m), pg_temp.too_soon(ends), 'give_up just after an adoption');
  perform pg_temp.refused(g, format('select give_up(%L)', m), 'you do not play that character', 'the giver''s give_up of an adopted character');
  if pg_temp.mine(g, m) is not null then raise exception 'the giver still reads the adopted character'; end if;
  perform pg_temp.shift(m, interval '4 days 2 minutes');
  perform pg_temp.opens(w, m, null, null, 'adopted, past the wait');
  perform pg_temp.give(w, m, 'the adopter, past the wait');

  own := pg_temp.mask(g, 'Pw Won Back');
  perform pg_temp.give(g, own, 'the giver writes for it');
  l := pg_temp.letter(g, own, 'the giver''s own letter');
  perform pg_temp.rule(own, 'placed', l, 'the giver chosen');
  if (select owner from characters where id = own) is distinct from g or pg_temp.how(own) is distinct from 'adoption' then raise exception 'the giver''s letter did not win it back'; end if;
  ends := pg_temp.came_out(own) + interval '4 days';
  perform pg_temp.opens(g, own, null, ends, 'adopted by the giver');
  perform pg_temp.refused(g, format('select give_up(%L)', own), pg_temp.too_soon(ends), 'give_up after the giver''s own adoption');
end $$;

-- ======== An admin ========
do $$
declare
  adm uuid := tests.account('pw-adm2'); a uuid := pg_temp.player('pw-ad'); held uuid; returned uuid; twice uuid; t uuid := tests.thread('Pw adm'); why text;
begin
  insert into admins (account) values (adm);
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 2}, "giveUp": {"unit": "day", "count": 5}}');
  held := pg_temp.mask(a, 'Pw Retired Waiting');
  returned := pg_temp.mask(a, 'Pw Retired Returned');
  twice := pg_temp.mask(a, 'Pw Retired Twice');
  perform pg_temp.give(a, held, 'to be retired waiting');
  perform pg_temp.give(a, returned, 'to be retired after it returns');
  perform pg_temp.shift(returned, interval '2 days 2 minutes');
  perform pg_temp.back(a, returned, false, 'returned');
  -- One with an earlier reclaim, then retired while waiting: its latest stay ended as retired.
  perform pg_temp.give(a, twice, 'first stay');
  perform pg_temp.shift(twice, interval '2 days 2 minutes');
  perform pg_temp.back(a, twice, false, 'first return');
  perform pg_temp.shift(twice, interval '5 days 2 minutes');
  perform pg_temp.give(a, twice, 'second stay');

  perform tests.become(adm);
  begin
    perform retire_character(held);
    perform retire_character(returned);
    perform retire_character(twice);
    why := null;
  exception when others then why := sqlerrm;
  end;
  perform tests.unbecome();
  if why is not null then raise exception 'retiring a character inside a wait was refused: %', why; end if;
  if pg_temp.how(held) is distinct from 'retired' or waiting(held) then raise exception 'retiring did not end the stay as retired'; end if;

  perform tests.become(adm);
  perform restore_character(held);
  perform restore_character(returned);
  perform restore_character(twice);
  perform tests.unbecome();

  perform pg_temp.opens(a, held, null, null, 'restored after its stay ended as retired');
  why := pg_temp.err(a, format('select post(%L, %L, %L)', t, held, 'Back.'));
  if why is not null then raise exception 'a restored character cannot be played: %', why; end if;
  perform pg_temp.give(a, held, 'restored: given up at once');
  perform pg_temp.opens(a, twice, null, null, 'restored after a second stay ended as retired');
  perform pg_temp.give(a, twice, 'restored after a second stay: given up at once');
  -- One whose latest stay ended as a reclaim keeps the wait that leave began.
  perform pg_temp.refused(a, format('select give_up(%L)', returned), pg_temp.too_soon(pg_temp.came_out(returned) + interval '5 days'), 'restored, its latest stay a reclaim');
end $$;

-- ======== my_characters_page answers both on each of its characters ========
do $$
declare
  a uuid := pg_temp.player('pw-page'); b uuid := pg_temp.player('pw-page-other'); held uuid; returned uuid; plain uuid; page jsonb; row_ jsonb; ids text;
begin
  perform pg_temp.waits('{"takeBack": {"unit": "day", "count": 2}, "giveUp": {"unit": "hour", "count": 30}}');
  held := pg_temp.mask(a, 'Pw Page Held');
  returned := pg_temp.mask(a, 'Pw Page Returned');
  plain := pg_temp.mask(a, 'Pw Page Plain');
  perform pg_temp.give(a, returned, 'page');
  perform pg_temp.shift(returned, interval '2 days 2 minutes');
  perform pg_temp.back(a, returned, false, 'page');
  perform pg_temp.give(a, held, 'page');

  perform tests.become(a);
  page := my_characters_page();
  perform tests.unbecome();
  if jsonb_array_length(page -> 'characters') is distinct from 3 then raise exception 'my_characters_page: %', page; end if;
  for row_ in select x from jsonb_array_elements(page -> 'characters') x loop
    if not (row_ ? 'take_back_opens_at' and row_ ? 'give_up_opens_at') then raise exception 'my_characters_page lacks a column on %: %', row_ ->> 'name', row_; end if;
    if (row_ ->> 'take_back_opens_at')::timestamptz is distinct from (case when (row_ ->> 'id')::uuid = held then pg_temp.went_in(held) + interval '2 days' end) then
      raise exception 'my_characters_page take_back_opens_at on %: %', row_ ->> 'name', row_ ->> 'take_back_opens_at';
    end if;
    if (row_ ->> 'give_up_opens_at')::timestamptz is distinct from (case when (row_ ->> 'id')::uuid = returned then pg_temp.came_out(returned) + interval '30 hours' end) then
      raise exception 'my_characters_page give_up_opens_at on %: %', row_ ->> 'name', row_ ->> 'give_up_opens_at';
    end if;
  end loop;

  perform tests.become(b);
  page := my_characters_page();
  perform tests.unbecome();
  if position(held::text in page::text) > 0 or position(returned::text in page::text) > 0 then raise exception 'another account''s my_characters_page names them: %', page; end if;
end $$;
