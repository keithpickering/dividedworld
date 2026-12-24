-- The Pound, Task 9 (docs/plans/2026-12-21-the-pound-plan.md): pound_page, placements_public, in_pound on Rankings, the new columns of my_characters, my_letters,
-- my_pound and the log. The new reads are not granted yet, so a caller is the file's own role with the caller's claim set.
--
-- Not decided by the Spec, so not asserted: the order among masks with one `since`; the order of the rows of my_letters,
-- my_pound and placements_public; a my_pound row's `act` for reclaimWaits, reclaimDropped and adopted; whether a reclaimWaits row stays once the file is ruled.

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
create function pg_temp.page(at timestamptz default null, id uuid default null) returns jsonb language sql as $$ select pound_page(at, id) $$;
create function pg_temp.entry(mask uuid) returns jsonb language sql as $$
  select x from jsonb_array_elements(pound_page() -> 'masks') x where x ->> 'id' = mask::text $$;
create function pg_temp.mine(who uuid, mask uuid) returns my_characters language plpgsql as $$
declare row_ my_characters;
begin
  perform pg_temp.as_(who);
  select * into row_ from my_characters c where c.id = mask;
  return row_;
end $$;
-- The kinds (with why) of the caller's my_pound rows of one mask, sorted.
create function pg_temp.pound(who uuid, mask uuid) returns text language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return coalesce((select string_agg(concat_ws(':', p.kind, p.why), ',' order by concat_ws(':', p.kind, p.why)) from my_pound p where p.character = mask), '');
end $$;
create function pg_temp.letters(who uuid, mask uuid) returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return coalesce((select jsonb_agg(to_jsonb(l)) from my_letters l where l.character = mask), '[]'::jsonb);
end $$;
create function pg_temp.one_letter(who uuid, mask uuid, outcome text, refunded boolean, ruled boolean) returns void language plpgsql as $$
declare got jsonb := pg_temp.letters(who, mask); l jsonb := got -> 0;
begin
  if jsonb_array_length(got) <> 1 or l ->> 'outcome' is distinct from outcome or l -> 'refunded' is distinct from to_jsonb(refunded) or (l ->> 'ruled_at' is not null) is distinct from ruled then
    raise exception 'my_letters, expected % (refunded %, ruled %): %', outcome, refunded, ruled, got;
  end if;
end $$;
create function pg_temp.file_of(mask uuid) returns uuid language sql as $$ select file from files_due(1000) d where d.character = mask $$;

do $$
declare
  g uuid; c uuid; w1 uuid; w2 uuid; w3 uuid; x uuid; bot uuid;
  m1 uuid; m2 uuid; m3 uuid; m4 uuid; m5 uuid; m6 uuid; live uuid; extra uuid; ids uuid[] := '{}'; who uuid;
  p jsonb; q jsonb; e jsonb; doc jsonb; keys text; closes timestamptz; i integer; j integer; r jsonb; act_ uuid; why text; t uuid := tests.thread('Pr'); season_ bigint; l jsonb;
begin
  perform pg_temp.setting('systemEnabled', 'true');
  perform pg_temp.setting('pound', '{"letterPrice": 30, "fileHours": 5, "staleHours": 48, "lettersMost": 3, "rulingsPerDay": 20}');
  delete from settlements where true;
  insert into settlements (starts_at, ends_at, season, applied_at) values (now() - interval '1 hour', now() + interval '1 hour', (select max(id) from seasons), now());
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pr Agency', 'pr-agency', 'persona', now()) returning id into bot;
  season_ := (select id from seasons where ends_at is null);
  g := pg_temp.writer('pr-giver'); c := pg_temp.writer('pr-c'); w1 := pg_temp.writer('pr-w1'); w2 := pg_temp.writer('pr-w2'); w3 := pg_temp.writer('pr-w3');

  -- ---- An empty Pound ----
  p := pg_temp.page();
  if p -> 'masks' is distinct from '[]'::jsonb or p -> 'next' is distinct from 'null'::jsonb then raise exception 'pound_page with nobody waiting: %', p; end if;

  -- ---- my_characters before and after ----
  m1 := tests.character(g, 'Pr One', 'alpha', now() - interval '10 days');
  insert into character_profiles (character, title) values (m1, 'A quiet one') on conflict (character) do update set title = excluded.title;
  insert into standings (character, season, amount, name) values (m1, season_, 77, 'Pr One') on conflict (season, character) do update set amount = excluded.amount;
  if (pg_temp.mine(g, m1)).in_pound_since is not null or (pg_temp.mine(g, m1)).file_closes_at is not null or (pg_temp.mine(g, m1)).reclaim_waits is distinct from false then
    raise exception 'a mask that does not wait: %', to_jsonb(pg_temp.mine(g, m1));
  end if;
  perform pg_temp.as_(g);
  act_ := (give_up(m1) -> 'act' ->> 'id')::uuid;
  if (pg_temp.mine(g, m1)).in_pound_since is distinct from (select a.created_at from acts a where a.id = act_) or (pg_temp.mine(g, m1)).file_closes_at is not null or (pg_temp.mine(g, m1)).reclaim_waits is distinct from false then
    raise exception 'a waiting mask with no file: %', to_jsonb(pg_temp.mine(g, m1));
  end if;
  e := pg_temp.entry(m1);
  select string_agg(k, ',' order by k) into keys from jsonb_object_keys(e) k;
  if keys is distinct from 'file,id,name,pronouns,since,standing,tagline' then raise exception 'a mask''s keys: %', keys; end if;
  if e ->> 'name' is distinct from 'Pr One' or e ->> 'tagline' is distinct from 'A quiet one' or e -> 'standing' is distinct from '77'::jsonb or (e ->> 'since')::timestamptz is distinct from (select a.created_at from acts a where a.id = act_)
     or e -> 'file' is distinct from 'null'::jsonb or e -> 'pronouns' is distinct from (select pronouns from character_profiles where character = m1) then
    raise exception 'a waiting mask on the page: %', e;
  end if;
  if (select p_.kind || coalesce(p_.why, '') from my_pound p_ where p_.character = m1 and p_.act = act_ and p_.name = 'Pr One' and p_.at = (select a.created_at from acts a where a.id = act_)) is distinct from 'gaveUp' then
    raise exception 'my_pound after a give-up: %', (select jsonb_agg(to_jsonb(y)) from my_pound y);
  end if;

  -- ---- The file on the page: the same for one letter and one short of full ----
  m2 := pg_temp.waiting_mask(g, 'Pr Two');
  perform pg_temp.letter(w1, m1, 'beta', 'For one.');
  perform pg_temp.letter(w1, m2, 'alpha', 'For two.');
  perform pg_temp.letter(w2, m2, 'alpha', 'Also two.');
  closes := now() + interval '5 hours';
  e := pg_temp.entry(m1);
  if e -> 'file' is distinct from pg_temp.entry(m2) -> 'file' or e -> 'file' -> 'full' is distinct from 'false'::jsonb or (e -> 'file' ->> 'closes_at')::timestamptz is distinct from closes
     or (select string_agg(k, ',' order by k) from jsonb_object_keys(e -> 'file') k) is distinct from 'closes_at,full' then
    raise exception 'the file of one letter and of one short of full: % and %', e -> 'file', pg_temp.entry(m2) -> 'file';
  end if;
  if pg_temp.entry(m2) -> 'standing' is distinct from '0'::jsonb then raise exception 'a mask with no standing: %', pg_temp.entry(m2); end if;
  if (pg_temp.mine(g, m1)).file_closes_at is distinct from closes then raise exception 'file_closes_at'; end if;
  perform pg_temp.one_letter(w1, m1, 'waiting', false, false);
  l := pg_temp.letters(w1, m1) -> 0;
  if (select string_agg(k, ',' order by k) from jsonb_object_keys(l) k) is distinct from 'at,body,character,class,closes_at,letter,name,outcome,price,refunded,ruled_at' then raise exception 'my_letters'' columns: %', l; end if;
  if l ->> 'letter' is distinct from (select ref::text from wallet_events where account = w1 and kind = 'letter' order by id limit 1) or l ->> 'name' is distinct from 'Pr One' or l ->> 'class' is distinct from 'beta'
     or l ->> 'body' is distinct from 'For one.' or l -> 'price' is distinct from '30'::jsonb or (l ->> 'at')::timestamptz is distinct from now() or (l ->> 'closes_at')::timestamptz is distinct from closes then
    raise exception 'my_letters'' row: %', l;
  end if;
  if pg_temp.letters(g, m1) <> '[]'::jsonb or pg_temp.letters(c, m2) <> '[]'::jsonb then raise exception 'my_letters shows another player''s letter'; end if;
  perform pg_temp.letter(w3, m2, 'alpha', 'Third.');
  if pg_temp.entry(m2) -> 'file' -> 'full' is distinct from 'true'::jsonb then raise exception 'a full file is not full: %', pg_temp.entry(m2); end if;

  -- ---- The same for every signed-in caller, with no account and no class ----
  perform pg_temp.as_(g);  p := pg_temp.page();
  perform pg_temp.as_(c);
  if pg_temp.page() is distinct from p then raise exception 'pound_page differs between callers'; end if;
  perform pg_temp.as_(w1);
  if pg_temp.page() is distinct from p then raise exception 'pound_page differs for a writer'; end if;
  foreach who in array array[g, c, w1, w2, w3] loop
    if position(who::text in p::text) > 0 then raise exception 'pound_page names an account'; end if;
  end loop;
  if position('alpha' in p::text) > 0 or position('beta' in p::text) > 0 then raise exception 'pound_page names a class: %', p; end if;

  -- ---- Rankings ----
  live := tests.character(c, 'Pr Live');
  insert into standings (character, season, amount, name) values (live, season_, 12, 'Pr Live') on conflict (season, character) do update set amount = excluded.amount;
  perform pg_temp.as_(c);
  doc := season_page(null, null, null, null);
  if (select s -> 'in_pound' from jsonb_array_elements(doc -> 'standings') s where s ->> 'character' = m1::text) is distinct from 'true'::jsonb
     or (select s -> 'in_pound' from jsonb_array_elements(doc -> 'standings') s where s ->> 'character' = live::text) is distinct from 'false'::jsonb then
    raise exception 'season_page''s in_pound: %', doc -> 'standings';
  end if;

  -- ---- A ruling: chosen, notChosen, setAside ----
  if exists (select 1 from placements_public) then raise exception 'a placement before any adoption'; end if;
  perform pg_temp.fill(w3);
  m4 := pg_temp.waiting_mask(g, 'Pr Four');
  perform pg_temp.lapse(10);
  if pg_temp.entry(m1) -> 'file' is null or pg_temp.entry(m1) -> 'file' = 'null'::jsonb then raise exception 'a closed, unruled file left the page'; end if;
  perform pg_temp.one_letter(w1, m1, 'waiting', false, false);
  perform pg_temp.one_letter(w2, m2, 'waiting', false, false);
  r := close_file(pg_temp.file_of(m2), 'placed', (select ref from wallet_events where account = w2 and kind = 'letter'), 'x', 'pr-agency');
  perform pg_temp.one_letter(w2, m2, 'chosen', false, true);
  perform pg_temp.one_letter(w1, m2, 'notChosen', false, true);
  perform pg_temp.one_letter(w3, m2, 'setAside', true, true);
  if (select count(*) from placements_public) is distinct from 1 or (select count(*) from placements_public y where y.character = m2 and y.at = now() and y.act = (r -> 'act' ->> 'id')::uuid) is distinct from 1 then
    raise exception 'placements_public: %', (select jsonb_agg(to_jsonb(y)) from placements_public y);
  end if;
  select string_agg(k, ',' order by k) into keys from placements_public y, jsonb_object_keys(to_jsonb(y)) k;
  if keys is distinct from 'act,at,character' then raise exception 'placements_public''s columns: %', keys; end if;
  if pg_temp.entry(m2) is not null then raise exception 'an adopted mask is still on the page'; end if;
  if pg_temp.pound(g, m2) <> 'adopted,gaveUp' then raise exception 'the giver''s my_pound of an adopted mask: %', pg_temp.pound(g, m2); end if;
  if pg_temp.pound(w2, m2) <> '' then raise exception 'the adopter reads my_pound of the mask: %', pg_temp.pound(w2, m2); end if;
  -- The adopter gives it up: that is the adopter's own stretch, and the first giver sees nothing of it.
  perform pg_temp.as_(w2);
  perform give_up(m2);
  if pg_temp.pound(w2, m2) <> 'gaveUp' then raise exception 'the adopter''s own give-up: %', pg_temp.pound(w2, m2); end if;
  if pg_temp.pound(g, m2) <> 'adopted,gaveUp' then raise exception 'the first giver reads the adopter''s stretch: %', pg_temp.pound(g, m2); end if;

  -- ---- A ruling of nobody: the file leaves the page, the mask stays ----
  perform close_file(pg_temp.file_of(m1), 'nobody', null, 'x', 'pr-agency');
  if pg_temp.entry(m1) -> 'file' is distinct from 'null'::jsonb or (pg_temp.mine(g, m1)).file_closes_at is not null or (pg_temp.mine(g, m1)).in_pound_since is null then
    raise exception 'after nobody: %', pg_temp.entry(m1);
  end if;
  perform pg_temp.one_letter(w1, m1, 'notChosen', false, true);
  if (select count(*) from placements_public) is distinct from 1 then raise exception 'nobody is listed as a placement'; end if;

  -- ---- A file closed without a ruling ----
  m3 := pg_temp.waiting_mask(g, 'Pr Three');
  perform pg_temp.letter(w1, m3, 'alpha', 'For three.');
  perform pg_temp.lapse(10);
  perform close_file(pg_temp.file_of(m3), 'failed', null, null, 'pr-agency');
  perform pg_temp.one_letter(w1, m3, 'unruled', true, true);

  -- ---- Taking back: at once, waiting, and dropped ----
  m5 := pg_temp.waiting_mask(g, 'Pr Five');
  perform pg_temp.as_(g);
  act_ := (reclaim(m5) -> 'act' ->> 'id')::uuid;
  if pg_temp.pound(g, m5) <> 'gaveUp,tookBack' or (select y.act from my_pound y where y.character = m5 and y.kind = 'tookBack') is distinct from act_ then raise exception 'my_pound after taking back: %', pg_temp.pound(g, m5); end if;
  if (pg_temp.mine(g, m5)).in_pound_since is not null then raise exception 'a taken-back mask still waits in my_characters'; end if;
  -- m4: a waiting reclaim dropped for a full roster.
  perform pg_temp.letter(w1, m4, 'alpha', 'For four.');
  perform pg_temp.as_(g);
  perform reclaim(m4);
  if (pg_temp.mine(g, m4)).reclaim_waits is distinct from true then raise exception 'reclaim_waits while a reclaim waits'; end if;
  if pg_temp.pound(g, m4) <> 'gaveUp,reclaimWaits' then raise exception 'my_pound while a reclaim waits: %', pg_temp.pound(g, m4); end if;
  -- m6: a waiting reclaim dropped by an adoption.
  m6 := pg_temp.waiting_mask(g, 'Pr Six');
  perform pg_temp.letter(w2, m6, 'alpha', 'For six.');
  perform pg_temp.as_(g);
  perform reclaim(m6);
  perform pg_temp.fill(g);
  perform pg_temp.lapse(10);
  perform close_file(pg_temp.file_of(m4), 'nobody', null, 'x', 'pr-agency');
  perform close_file(pg_temp.file_of(m6), 'placed', (select ref from wallet_events where account = w2 and kind = 'letter' order by id desc limit 1), 'x', 'pr-agency');
  if pg_temp.pound(g, m4) not like '%reclaimDropped:full%' or pg_temp.pound(g, m4) like '%tookBack%' then raise exception 'my_pound of a reclaim dropped for room: %', pg_temp.pound(g, m4); end if;
  if pg_temp.pound(g, m6) not like '%reclaimDropped:chosen%' then raise exception 'my_pound of a reclaim dropped by an adoption: %', pg_temp.pound(g, m6); end if;
  if (pg_temp.mine(g, m4)).reclaim_waits is distinct from false then raise exception 'reclaim_waits after it was dropped'; end if;
  if pg_temp.pound(c, m4) <> '' then raise exception 'a bystander reads my_pound'; end if;

  -- ---- The log ----
  foreach who in array array[g, w1] loop
    perform pg_temp.as_(who);
    doc := log_page(null);
    q := doc -> 'sources' -> 'letters';
    if q is null or jsonb_array_length(q) <> (select count(*) from my_letters)
       or exists (select 1 from my_letters y where not exists (select 1 from jsonb_array_elements(q) z where z ->> 'letter' = y.letter::text)) then
      raise exception 'log_page''s letters: %', q;
    end if;
    q := doc -> 'sources' -> 'pound';
    if q is null or jsonb_array_length(q) <> (select count(*) from my_pound)
       or exists (select 1 from my_pound y where not exists (select 1 from jsonb_array_elements(q) z where z ->> 'character' = y.character::text and z ->> 'kind' = y.kind)) then
      raise exception 'log_page''s pound: %', q;
    end if;
  end loop;

  -- ---- Newest first, 25 a page ----
  x := tests.account('pr-crowd');
  for i in 1 .. 30 loop
    if (select count(*) from characters ch where waiting(ch.id)) = 25 then
      p := pg_temp.page();
      if jsonb_array_length(p -> 'masks') <> 25 or p -> 'next' is distinct from 'null'::jsonb then raise exception 'exactly 25 waiting: % masks, next %', jsonb_array_length(p -> 'masks'), p -> 'next'; end if;
    end if;
    exit when (select count(*) from characters ch where waiting(ch.id)) >= 27;
    extra := tests.character(x, 'Pr Crowd ' || i);
    -- Two are older than the rest, one of them oldest; the others share one moment.
    insert into pound_stays (character, owner, class_key, act, at) values (extra, x, 'alpha', act_, now() - case i when 1 then interval '2 days' when 2 then interval '1 day' else interval '1 hour' end);
    ids := array_append(ids, extra);
  end loop;
  p := pg_temp.page();
  if jsonb_array_length(p -> 'masks') <> 25 or p -> 'next' = 'null'::jsonb then raise exception 'the first page of 27: % masks, next %', jsonb_array_length(p -> 'masks'), p -> 'next'; end if;
  if (select string_agg(k, ',' order by k) from jsonb_object_keys(p -> 'next') k) is distinct from 'at,id' then raise exception 'next: %', p -> 'next'; end if;
  q := pg_temp.page((p -> 'next' ->> 'at')::timestamptz, (p -> 'next' ->> 'id')::uuid);
  if jsonb_array_length(q -> 'masks') <> 2 or q -> 'next' is distinct from 'null'::jsonb then raise exception 'the second page: %', q; end if;
  if (select count(distinct y ->> 'id') from jsonb_array_elements((p -> 'masks') || (q -> 'masks')) y) is distinct from 27 then raise exception 'the two pages repeat a mask'; end if;
  if (select array_agg((y.v ->> 'since')::timestamptz order by y.n) from jsonb_array_elements((p -> 'masks') || (q -> 'masks')) with ordinality y(v, n))
     is distinct from (select array_agg((y ->> 'since')::timestamptz order by (y ->> 'since')::timestamptz desc) from jsonb_array_elements((p -> 'masks') || (q -> 'masks')) y) then
    raise exception 'the pages are not newest first';
  end if;
  if q -> 'masks' -> 1 ->> 'id' is distinct from ids[1]::text or q -> 'masks' -> 0 ->> 'id' is distinct from ids[2]::text then raise exception 'the oldest are not last: %', q; end if;

  -- ---- A visitor gets none of the new reads (a signed-in player does, once Task 16 grants them); the added columns are read as their tables are ----
  if has_function_privilege('anon', 'pound_page(timestamptz, uuid)', 'execute') then raise exception 'anon can run pound_page'; end if;
  if has_any_column_privilege('anon', 'placements_public', 'select') or has_any_column_privilege('anon', 'my_letters', 'select') or has_any_column_privilege('anon', 'my_pound', 'select') then
    raise exception 'anon can read one of the new views';
  end if;
  if not has_column_privilege('authenticated', 'my_characters', 'in_pound_since', 'select') or not has_column_privilege('authenticated', 'my_characters', 'file_closes_at', 'select')
     or not has_column_privilege('authenticated', 'my_characters', 'reclaim_waits', 'select') then
    raise exception 'authenticated cannot read the new columns of my_characters';
  end if;
end $$;
