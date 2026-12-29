-- What the screens read of The Pound (0555; docs/plans/2026-12-21-the-pound-plan.md, Task 9), beside the laid 0521-pound-reads.acceptance.sql. Most of this reads them as
-- the file's own role with the caller's claim set. The last parts read every changed page as a signed-in player, without and with the grants 0575 made.

-- The ids one part hands the next.
create table ids (label text primary key, value uuid not null);
grant select on ids to authenticated;

create function pg_temp.as_(who uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true) $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.player(label text) returns uuid language plpgsql as $$
declare who uuid := tests.account(label);
begin
  insert into wallets (account, balance) values (who, 600);
  return who;
end $$;
create function pg_temp.id(label text) returns uuid language sql as $$ select value from ids where ids.label = id.label $$;
create function pg_temp.keep(label text, value uuid) returns void language sql as $$ insert into ids values (label, value) $$;
create function pg_temp.mask(owner uuid, label text) returns uuid language plpgsql as $$
declare m uuid := tests.character(owner, label, 'alpha', now() - interval '30 days');
begin
  perform pg_temp.as_(owner);
  perform give_up(m);
  return m;
end $$;
create function pg_temp.write(who uuid, mask uuid) returns uuid language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return (write_letter(mask, 'beta', 'Please.') ->> 'letter')::uuid;
end $$;
-- Closes the mask's open file with a verdict; `by` is the writer chosen.
create function pg_temp.rule(mask uuid, verdict text, by uuid default null) returns jsonb language plpgsql as $$
declare f uuid := open_file_of(mask);
begin
  set constraints all immediate;
  set constraints all deferred;
  alter table adoption_files disable trigger user;
  update adoption_files set closes_at = now() - interval '1 minute' where id = f;
  alter table adoption_files enable trigger user;
  return close_file(f, verdict, (select l.id from adoption_letters l where l.file = f and l.account = by), 'x', 'pr-agency');
end $$;
-- What a signed-in player is answered, as the role itself, or the refusal.
create function pg_temp.role_read(who uuid, stmt text) returns text language plpgsql as $$
declare res text;
begin
  perform tests.become(who);
  begin
    execute stmt into res;
  exception when others then
    perform tests.unbecome();
    return 'refused ' || sqlstate || ' ' || sqlerrm;
  end;
  perform tests.unbecome();
  return coalesce(res, 'null');
end $$;
create function pg_temp.mine(who uuid, mask uuid) returns text language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return coalesce((select string_agg(concat_ws(':', p.kind, p.why), ',' order by concat_ws(':', p.kind, p.why)) from my_pound p where p.character = mask), '');
end $$;
create function pg_temp.outcomes(who uuid, mask uuid) returns text language plpgsql as $$
begin
  perform pg_temp.as_(who);
  return coalesce((select string_agg(l.outcome, ',' order by l.outcome) from my_letters l where l.character = mask), '');
end $$;

-- ---- One account each ----
do $$
declare g uuid; w uuid; w2 uuid; n uuid; a uuid; bot uuid;
begin
  insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('pound', '{"letterPrice": 30, "fileHours": 5, "staleHours": 48, "lettersMost": 3, "rulingsPerDay": 20}') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('charactersPerPlayer', '30') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pr Agency', 'pr-agency', 'persona', now()) returning id into bot;
  g := pg_temp.player('r-giver'); w := pg_temp.player('r-writer'); w2 := pg_temp.player('r-adopter'); n := pg_temp.player('r-nobody'); a := pg_temp.player('r-admin');
  insert into admins (account) values (a);
  perform pg_temp.keep('g', g); perform pg_temp.keep('w', w); perform pg_temp.keep('w2', w2); perform pg_temp.keep('n', n); perform pg_temp.keep('a', a);
end $$;

-- ---- The page: the same for everyone, the same for one letter and one short of full, no retired character, and a bad cursor ----
do $$
declare g uuid := pg_temp.id('g'); w uuid := pg_temp.id('w'); w2 uuid := pg_temp.id('w2'); m uuid; gone uuid; p text; q text; who uuid;
begin
  m := pg_temp.mask(g, 'R Page');
  gone := pg_temp.mask(g, 'R Retired');
  perform pg_temp.write(w, m);
  perform set_config('request.jwt.claims', '', true);
  p := pound_page()::text;
  foreach who in array array[g, w, w2, pg_temp.id('a')] loop
    perform pg_temp.as_(who);
    perform pg_temp.expect(pound_page()::text = p, 'pound_page differs for a caller');
  end loop;
  perform pg_temp.write(w2, m);
  perform pg_temp.expect(pound_page()::text = p, 'one letter and one short of full give different text: ' || p || ' / ' || pound_page()::text);
  perform pg_temp.expect(p like '%R Retired%', 'a waiting mask is on the page');
  perform pg_temp.as_(pg_temp.id('a'));
  perform retire_character(gone);
  perform pg_temp.expect(pound_page()::text not like '%R Retired%', 'a retired waiting mask is still on the page');
  perform pg_temp.expect(pound_page(null, m) = pound_page(), 'an id with no time is no cursor');
  perform pg_temp.expect(pound_page(now() + interval '1 second', null) = pound_page(), 'a time with no id reads what is older');
  perform pg_temp.expect(pound_page(now() - interval '1 day', null) -> 'masks' = '[]'::jsonb, 'a time before every stay holds nothing');
  perform pg_temp.expect(pg_temp.mine(g, gone) = 'gaveUp', 'a retired stay adds no row: ' || pg_temp.mine(g, gone));
  perform pg_temp.keep('page', m);
end $$;

-- ---- Histories: the giver's own letter chosen, with and without a reclaim ----
do $$
declare g uuid := pg_temp.id('g'); w uuid := pg_temp.id('w'); own uuid; own_r uuid; other uuid;
begin
  own := pg_temp.mask(g, 'R Own');
  perform pg_temp.write(g, own);
  perform pg_temp.write(w, own);
  perform pg_temp.rule(own, 'placed', g);
  perform pg_temp.expect(pg_temp.mine(g, own) = 'gaveUp', 'own letter chosen: ' || pg_temp.mine(g, own));
  perform pg_temp.expect(pg_temp.outcomes(g, own) = 'chosen', 'own letter chosen, letter: ' || pg_temp.outcomes(g, own));
  perform pg_temp.expect(pg_temp.outcomes(w, own) = 'notChosen', 'the other writer: ' || pg_temp.outcomes(w, own));

  own_r := pg_temp.mask(g, 'R Own Reclaim');
  perform pg_temp.write(g, own_r);
  perform pg_temp.as_(g);
  perform reclaim(own_r);
  perform pg_temp.rule(own_r, 'placed', g);
  perform pg_temp.expect(pg_temp.mine(g, own_r) = 'gaveUp,reclaimWaits', 'own letter chosen with a reclaim: ' || pg_temp.mine(g, own_r));

  -- Another's letter chosen while the giver's reclaim waited: the reclaim is dropped, and that alone is told (as the alerts tell it).
  other := pg_temp.mask(g, 'R Other Reclaim');
  perform pg_temp.write(w, other);
  perform pg_temp.as_(g);
  perform reclaim(other);
  perform pg_temp.rule(other, 'placed', w);
  perform pg_temp.expect(pg_temp.mine(g, other) = 'gaveUp,reclaimDropped:chosen,reclaimWaits', 'dropped by an adoption: ' || pg_temp.mine(g, other));
  perform pg_temp.expect((select p.act is not null from my_pound p where p.character = other and p.kind = 'reclaimDropped'), 'the dropped row names the placement');

  -- A file that failed lands a waiting reclaim.
  other := pg_temp.mask(g, 'R Failed Reclaim');
  perform pg_temp.write(w, other);
  perform pg_temp.as_(g);
  perform reclaim(other);
  perform pg_temp.rule(other, 'failed');
  perform pg_temp.expect(pg_temp.mine(g, other) = 'gaveUp,reclaimWaits,tookBack', 'a reclaim landed by a failed file: ' || pg_temp.mine(g, other));
  perform pg_temp.expect(pg_temp.outcomes(w, other) = 'unruled', 'failed: ' || pg_temp.outcomes(w, other));
end $$;

-- ---- Adopt, give up again, and re-adopt by the first player ----
do $$
declare g uuid := pg_temp.id('g'); w2 uuid := pg_temp.id('w2'); m uuid;
begin
  m := pg_temp.mask(g, 'R Twice');
  perform pg_temp.write(w2, m);
  perform pg_temp.rule(m, 'placed', w2);
  perform pg_temp.keep('twice', m);
  -- now() does not move within this file, so the first adoption is put a day back.
  set constraints all immediate;
  set constraints all deferred;
  alter table pound_stays disable trigger user;
  alter table pound_leaves disable trigger user;
  alter table character_owners disable trigger user;
  alter table class_history disable trigger user;
  update pound_stays set at = at - interval '2 days' where character = m;
  update pound_leaves set at = at - interval '1 day' where stay in (select id from pound_stays where character = m);
  update character_owners set from_at = from_at - interval '1 day' where character = m and from_at = now();
  update class_history set started_at = started_at - interval '1 day' where character = m and started_at = now();
  alter table pound_stays enable trigger user;
  alter table pound_leaves enable trigger user;
  alter table character_owners enable trigger user;
  alter table class_history enable trigger user;
end $$;
do $$
declare g uuid := pg_temp.id('g'); w2 uuid := pg_temp.id('w2'); m uuid := pg_temp.id('twice');
begin
  perform pg_temp.as_(w2);
  perform give_up(m);
  perform pg_temp.write(g, m);
  perform pg_temp.rule(m, 'placed', g);
  perform pg_temp.expect((select count(*) from placements_public p where p.character = m) = 2, 'two placements');
  perform pg_temp.expect(pg_temp.mine(g, m) = 'adopted,gaveUp', 'the first player keeps the first stretch alone: ' || pg_temp.mine(g, m));
  perform pg_temp.expect(pg_temp.mine(w2, m) = 'adopted,gaveUp', 'the second player has the second: ' || pg_temp.mine(w2, m));
  perform pg_temp.expect(pg_temp.outcomes(g, m) = 'chosen' and pg_temp.outcomes(w2, m) = 'chosen', 'each reads only their own letter');
  perform pg_temp.as_(pg_temp.id('n'));
  perform pg_temp.expect((select count(*) from my_pound) = 0 and (select count(*) from my_letters) = 0, 'a bystander reads rows');
end $$;

-- ---- A ruling of nobody is no placement; the pages give placements in order, [] where none ----
do $$
declare g uuid := pg_temp.id('g'); w uuid := pg_temp.id('w'); w2 uuid := pg_temp.id('w2'); m uuid := pg_temp.id('twice'); plain uuid; t uuid; j jsonb; want jsonb;
begin
  plain := pg_temp.mask(g, 'R Nobody');
  perform pg_temp.write(w, plain);
  perform pg_temp.rule(plain, 'nobody');
  perform pg_temp.expect(not exists (select 1 from placements_public p where p.character = plain), 'nobody is no placement');
  perform pg_temp.as_(g);
  perform reclaim(plain);
  t := tests.thread('R pages');
  perform tests.post(m, t, 'held again');
  perform tests.post(plain, t, 'never moved');
  insert into standings (character, season, amount, name) select c.id, standings_season(), 900, c.name from characters c where c.id in (m, plain)
    on conflict (season, character) do update set amount = excluded.amount;
  perform pg_temp.keep('plain', plain);
  perform pg_temp.keep('thread', t);

  select jsonb_agg(jsonb_build_object('character', p.character, 'at', p.at, 'act', p.act) order by p.at, p.act) into want from placements_public p where p.character = m;
  perform pg_temp.expect(jsonb_array_length(want) = 2 and (want -> 0 ->> 'at')::timestamptz < (want -> 1 ->> 'at')::timestamptz, 'the two placements differ in time: ' || want::text);

  perform pg_temp.as_(g);
  j := thread_page(t, 1, null, 20, array[]::text[]);
  perform pg_temp.expect((select x -> 'placements' from jsonb_array_elements(j -> 'people') x where x -> 'character' ->> 'id' = m::text) = want, 'thread_page: ' || (j -> 'people')::text);
  perform pg_temp.expect((select x -> 'placements' from jsonb_array_elements(j -> 'people') x where x -> 'character' ->> 'id' = plain::text) = '[]'::jsonb, 'thread_page, none');
  perform pg_temp.expect(profile_page(m) -> 'placements' = want and profile_page(plain) -> 'placements' = '[]'::jsonb, 'profile_page: ' || (profile_page(m) -> 'placements')::text);
  perform pg_temp.expect(record_page(m, 'all', 1) -> 'placements' = want and record_page(plain, 'post', 1) -> 'placements' = '[]'::jsonb, 'record_page');
  j := season_page('rankings', null, null, 1);
  -- Every placement of every character on the standings, oldest first.
  perform pg_temp.expect(j -> 'placements' = (select jsonb_agg(jsonb_build_object('character', p.character, 'at', p.at, 'act', p.act) order by p.at, p.act) from placements_public p
    where p.character::text in (select x ->> 'character' from jsonb_array_elements(j -> 'standings') x)) and j -> 'placements' @> want, 'season_page: ' || coalesce((j -> 'placements')::text, 'no key'));
  perform pg_temp.expect(season_page('news', null, null, 1) -> 'placements' is null, 'a tab with no turns has no placements');
  j := my_characters_page();
  perform pg_temp.expect((select x -> 'placements' from jsonb_array_elements(j -> 'characters') x where x ->> 'id' = m::text) = want, 'my_characters_page');
  perform pg_temp.expect((select x -> 'placements' from jsonb_array_elements(j -> 'characters') x where x ->> 'id' = plain::text) = '[]'::jsonb, 'my_characters_page, none');
  perform pg_temp.expect(not (log_page(null) ? 'placements'), 'the log has none');
end $$;

-- ---- A player with no grant, as before 0575: every changed page answers, and holds no placement, letter or Pound row ----
do $$
declare g uuid := pg_temp.id('g'); m uuid := pg_temp.id('twice'); t uuid := pg_temp.id('thread'); got text; q text;
begin
  -- The grants 0575 made, taken back for this part (the file is rolled back).
  revoke select on placements_public, my_letters, my_pound from authenticated;
  revoke execute on function pound_page(timestamptz, uuid) from authenticated;
  foreach q in array array[
    format('select jsonb_agg(x -> ''placements'') from jsonb_array_elements(thread_page(%L, 1, null, 20, array[]::text[]) -> ''people'') x', t),
    format('select jsonb_build_array(profile_page(%L) -> ''placements'')', m),
    format('select jsonb_build_array(record_page(%L, ''all'', 1) -> ''placements'')', m),
    'select jsonb_build_array(season_page(''rankings'', null, null, 1) -> ''placements'')',
    'select jsonb_agg(x -> ''placements'') from jsonb_array_elements(my_characters_page() -> ''characters'') x',
    'select jsonb_build_array(log_page(null) -> ''sources'' -> ''letters'', log_page(null) -> ''sources'' -> ''pound'')'] loop
    got := pg_temp.role_read(g, q);
    perform pg_temp.expect(got ~ '^\[\[\](, \[\])*\]$', 'with no grant: ' || q || ' answered ' || got);
  end loop;
  got := pg_temp.role_read(g, format('select season_page(''rankings'', null, null, 1) -> ''standings'' @> jsonb_build_array(jsonb_build_object(''character'', %L::uuid, ''in_pound'', false))', m));
  perform pg_temp.expect(got = 'true', 'in_pound as a player: ' || got);
  got := pg_temp.role_read(g, 'select count(*) from my_characters where in_pound_since is null and file_closes_at is null and not reclaim_waits');
  perform pg_temp.expect(got::integer >= 2, 'my_characters as a player: ' || got);
  got := pg_temp.role_read(g, 'select pound_page()');
  perform pg_temp.expect(got like 'refused 42501%', 'pound_page with no grant: ' || got);
end $$;

-- ---- With the views' grants (0575) the same player reads the rows ----
do $$
declare g uuid := pg_temp.id('g'); m uuid := pg_temp.id('twice'); got text; q text;
begin
  grant select on placements_public, my_letters, my_pound to authenticated;
  foreach q in array array[
    format('select jsonb_array_length(x -> ''placements'') from jsonb_array_elements(thread_page(%L, 1, null, 20, array[]::text[]) -> ''people'') x where x -> ''character'' ->> ''id'' = %L', pg_temp.id('thread'), m),
    format('select jsonb_array_length(profile_page(%L) -> ''placements'')', m),
    format('select jsonb_array_length(record_page(%L, ''all'', 1) -> ''placements'')', m),
    format('select count(*) from jsonb_array_elements(season_page(''rankings'', null, null, 1) -> ''placements'') x where x ->> ''character'' = %L', m),
    format('select jsonb_array_length(x -> ''placements'') from jsonb_array_elements(my_characters_page() -> ''characters'') x where x ->> ''id'' = %L', m)] loop
    got := pg_temp.role_read(g, q);
    perform pg_temp.expect(got = '2', 'granted: ' || q || ' answered ' || got);
  end loop;
  got := pg_temp.role_read(g, 'select jsonb_array_length(log_page(null) -> ''sources'' -> ''letters'') = (select count(*) from my_letters) and jsonb_array_length(log_page(null) -> ''sources'' -> ''pound'') = (select count(*) from my_pound) and (select count(*) from my_pound) > 0');
  perform pg_temp.expect(got = 'true', 'the log, granted: ' || got);
  revoke select on placements_public, my_letters, my_pound from authenticated;
end $$;

-- ---- The log pages back, newest first, 200 lines a page: a letter and a stay for each of 201 hours, so 100 hours to a page ----
do $$
declare n uuid := pg_temp.id('n'); w uuid := pg_temp.id('w'); m uuid; i integer; act_ uuid; stay_ uuid; file_ uuid; j jsonb; cut timestamptz := now() - interval '100 days';
begin
  select p.act into act_ from my_pound p limit 1;
  if act_ is null then select s.act into act_ from pound_stays s limit 1; end if;
  m := tests.character(n, 'R Log');
  for i in 1 .. 201 loop
    -- Stay i began i hours before `cut`, so 1 is the newest.
    insert into pound_stays (character, owner, class_key, act, at) values (m, n, 'alpha', act_, cut - make_interval(hours => i)) returning id into stay_;
    insert into adoption_files (stay, opened_at, closes_at) values (stay_, cut - make_interval(hours => i), cut) returning id into file_;
    insert into adoption_letters (file, account, class_key, body, price, at) values (file_, n, 'alpha', 'log ' || i, 0, cut - make_interval(hours => i));
    insert into pound_leaves (stay, how, at) values (stay_, 'retired', cut);
  end loop;
  perform pg_temp.as_(n);
  j := log_page(null) -> 'sources';
  perform pg_temp.expect(jsonb_array_length(j -> 'letters') = 100 and jsonb_array_length(j -> 'pound') = 100, 'the cap: ' || jsonb_array_length(j -> 'letters') || ' letters, ' || jsonb_array_length(j -> 'pound') || ' pound rows');
  perform pg_temp.expect(j -> 'letters' -> 0 ->> 'body' = 'log 1' and j -> 'letters' -> 99 ->> 'body' = 'log 100', 'letters newest first');
  perform pg_temp.expect((j -> 'pound' -> 0 ->> 'at')::timestamptz = cut - interval '1 hour' and (j -> 'pound' -> 99 ->> 'at')::timestamptz = cut - interval '100 hours', 'pound newest first');
  j := log_page(cut - interval '200 hours') -> 'sources';
  perform pg_temp.expect(jsonb_array_length(j -> 'letters') = 2 and j -> 'letters' -> 1 ->> 'body' = 'log 201' and jsonb_array_length(j -> 'pound') = 2, 'paging back: ' || (j -> 'letters')::text);
end $$;

-- ---- The open stays (pound_stays_open) are the stays with no leave, however each was written ----
create function pg_temp.open_agrees(after text) returns void language plpgsql as $$
declare bad text;
begin
  select string_agg(x.side || ' ' || x.character, ', ') into bad from (
    (select 'missing' as side, s.id, s."character", s.at from pound_stays s where not exists (select 1 from pound_leaves l where l.stay = s.id)
     except all select 'missing', o.stay, o."character", o.at from pound_stays_open o)
    union all
    (select 'kept', o.stay, o."character", o.at from pound_stays_open o
     except all select 'kept', s.id, s."character", s.at from pound_stays s where not exists (select 1 from pound_leaves l where l.stay = s.id))) x;
  perform pg_temp.expect(bad is null, 'pound_stays_open after ' || after || ': ' || bad);
end $$;
do $$
declare g uuid := pg_temp.id('g'); m uuid; own uuid; act_ uuid; stay_ uuid;
begin
  perform pg_temp.open_agrees('the parts above');
  m := pg_temp.mask(g, 'R Open');
  perform pg_temp.open_agrees('a give-up');
  perform pg_temp.expect(exists (select 1 from pound_stays_open o where o."character" = m), 'a waiting mask has no open row');
  perform pg_temp.as_(g);
  perform reclaim(m);
  perform pg_temp.open_agrees('a reclaim');
  perform pg_temp.expect(not exists (select 1 from pound_stays_open o where o."character" = m), 'a mask taken back keeps its open row');
  own := tests.character(g, 'R Direct');
  select s.act into act_ from pound_stays s limit 1;
  insert into pound_stays (character, owner, class_key, act) values (own, g, 'alpha', act_) returning id into stay_;
  perform pg_temp.open_agrees('a direct insert');
  insert into pound_leaves (stay, how) values (stay_, 'retired');
  perform pg_temp.open_agrees('a direct leave');
  perform pg_temp.expect(not has_table_privilege('anon', 'pound_stays_open', 'select') and not has_table_privilege('authenticated', 'pound_stays_open', 'select')
    and has_table_privilege('service_role', 'pound_stays_open', 'select') and not has_table_privilege('service_role', 'pound_stays_open', 'insert, update, delete, truncate'), 'who reads and writes pound_stays_open');
  perform pg_temp.expect((select c.relrowsecurity from pg_class c where c.oid = 'pound_stays_open'::regclass) and not exists (select 1 from pg_policy p where p.polrelid = 'pound_stays_open'::regclass), 'pound_stays_open''s row security');
  perform pg_temp.expect(not exists (select 1 from unnest(array['pound_stays_open_add()', 'pound_stays_open_remove()']) f, unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, f, 'execute')), 'a role runs a trigger function');
end $$;

-- ---- A waiting mask retired by an admin was not placed ----
do $$
declare g uuid := pg_temp.id('g'); m uuid;
begin
  m := pg_temp.mask(g, 'R Never Placed');
  perform pg_temp.as_(pg_temp.id('a'));
  perform retire_character(m);
  perform pg_temp.expect(not exists (select 1 from placements_public p where p.character = m), 'a retired waiting mask has a placement');
end $$;

-- ---- season_page holds the placements of the characters on its standings alone ----
do $$
declare g uuid := pg_temp.id('g'); w uuid := pg_temp.id('w'); m uuid; j jsonb;
begin
  m := pg_temp.mask(g, 'R Unranked');
  perform pg_temp.write(w, m);
  perform pg_temp.rule(m, 'placed', w);
  delete from standings where character = m;
  perform pg_temp.as_(g);
  j := season_page('rankings', null, null, 1);
  perform pg_temp.expect(exists (select 1 from placements_public p where p.character = m) and not (j -> 'standings') @> jsonb_build_array(jsonb_build_object('character', m)), 'the fixture is a placed character off the standings');
  perform pg_temp.expect(not (j -> 'placements') @> jsonb_build_array(jsonb_build_object('character', m)), 'a placement of a character not on the page: ' || (j -> 'placements')::text);
end $$;

-- ---- pound_page: a standing of an ended season, no profile row, and more stays of one time than a page ----
do $$
declare g uuid := pg_temp.id('g'); m uuid; old_ bigint; e jsonb; t timestamptz := now() + interval '10 days'; act_ uuid; i integer; one jsonb; two jsonb; got text[]; want text[]; c uuid; h uuid;
begin
  m := pg_temp.mask(g, 'R Old Standing');
  delete from character_profiles where character = m;
  insert into seasons (number, starts_at, ends_at) values (99, '1990-01-01', '1990-02-01') returning id into old_;
  delete from standings where character = m;
  insert into standings (character, season, amount, name) values (m, old_, 55, 'R Old Standing');
  select x into e from jsonb_array_elements(pound_page() -> 'masks') x where x ->> 'id' = m::text;
  perform pg_temp.expect(standings_season() is distinct from old_ and e -> 'standing' = '0'::jsonb, 'a standing of an ended season: ' || e::text);
  perform pg_temp.expect(e -> 'tagline' = '""'::jsonb and e -> 'pronouns' = 'null'::jsonb, 'no profile row: ' || e::text);

  select s.act into act_ from pound_stays s limit 1;
  h := pg_temp.player('r-many');
  for i in 1 .. 27 loop
    c := tests.character(h, 'R Tie ' || i);
    insert into pound_stays (character, owner, class_key, act, at) values (c, h, 'alpha', act_, t);
    want := want || c::text;
  end loop;
  want := array(select u from unnest(want) u order by u::uuid desc);
  one := pound_page();
  two := pound_page((one -> 'next' ->> 'at')::timestamptz, (one -> 'next' ->> 'id')::uuid);
  got := array(select x ->> 'id' from jsonb_array_elements(one -> 'masks') with ordinality a(x, o) order by o)
      || array(select x ->> 'id' from jsonb_array_elements(two -> 'masks') with ordinality a(x, o) where (x ->> 'since')::timestamptz = t order by o);
  perform pg_temp.expect(got = want, 'two pages of one time: ' || cardinality(got) || ' ids of ' || cardinality(want) || ', ' || got::text);
  perform pg_temp.expect(not (pound_page(t, null) -> 'masks') @> jsonb_build_array(jsonb_build_object('id', want[1]::uuid)), 'a time with no id holds a stay of that time');
  insert into pound_leaves (stay, how) select o.stay, 'retired' from pound_stays_open o where o.at = t;
end $$;

-- ---- A file closed with the Pound off, and a reclaim dropped for a full roster before the same stay is adopted ----
do $$
declare g uuid := pg_temp.id('g'); w uuid := pg_temp.id('w'); m uuid; h uuid;
begin
  m := pg_temp.mask(g, 'R Off');
  perform pg_temp.write(w, m);
  perform pg_temp.rule(m, 'off');
  perform pg_temp.as_(w);
  perform pg_temp.expect((select l.outcome = 'unruled' and l.refunded from my_letters l where l.character = m), 'a file closed off: ' || coalesce((select l.outcome || ' ' || l.refunded from my_letters l where l.character = m), 'none'));

  h := pg_temp.player('r-full');
  m := pg_temp.mask(h, 'R Full');
  perform pg_temp.write(w, m);
  perform pg_temp.as_(h);
  perform reclaim(m);
  update settings set value = '1' where key = 'charactersPerPlayer';
  perform tests.character(h, 'R Filler');
  perform pg_temp.rule(m, 'nobody');
  update settings set value = '30' where key = 'charactersPerPlayer';
  perform pg_temp.expect(pg_temp.mine(h, m) = 'gaveUp,reclaimDropped:full,reclaimWaits', 'dropped, roster full: ' || pg_temp.mine(h, m));
  perform pg_temp.write(pg_temp.id('w2'), m);
  perform pg_temp.rule(m, 'placed', pg_temp.id('w2'));
  perform pg_temp.expect(pg_temp.mine(h, m) = 'adopted,gaveUp,reclaimDropped:full,reclaimWaits', 'then adopted: ' || pg_temp.mine(h, m));
end $$;

-- ---- The log's order among rows of one time ----
do $$
declare n uuid := pg_temp.player('r-tie'); t timestamptz := now() - interval '300 days'; act_ uuid; a1 uuid; a2 uuid; c1 uuid; c2 uuid; s uuid; f uuid; j jsonb; i integer; lo uuid; hi uuid;
begin
  select least(x.id, y.id), greatest(x.id, y.id) into a1, a2 from (select act as id from pound_stays limit 1) x, lateral (select a.id from acts a where a.id is distinct from x.id limit 1) y;
  c1 := tests.character(n, 'R Tie One'); c2 := tests.character(n, 'R Tie Two');
  lo := least(c1, c2); hi := greatest(c1, c2);
  -- Written the other way about from the order they are read in: the higher act first, and of the one act the higher character first.
  insert into pound_stays (character, owner, class_key, act, at) values (lo, n, 'alpha', a2, t) returning id into s;
  insert into adoption_files (stay, opened_at, closes_at) values (s, t, t) returning id into f;
  insert into adoption_letters (id, file, account, class_key, body, price, at) values ('ffffffff-0000-4000-8000-000000000001', f, n, 'alpha', 'second', 0, t);
  insert into pound_leaves (stay, how, at) values (s, 'retired', t);
  insert into pound_stays (character, owner, class_key, act, at) values (hi, n, 'alpha', a1, t) returning id into s;
  insert into adoption_files (stay, opened_at, closes_at) values (s, t, t) returning id into f;
  insert into adoption_letters (id, file, account, class_key, body, price, at) values ('00000000-0000-4000-8000-000000000001', f, n, 'alpha', 'first', 0, t);
  insert into pound_leaves (stay, how, at) values (s, 'retired', t);
  insert into pound_stays (character, owner, class_key, act, at) values (lo, n, 'alpha', a1, t);
  perform pg_temp.as_(n);
  j := log_page(null) -> 'sources';
  perform pg_temp.expect(j -> 'letters' -> 0 ->> 'body' = 'first' and j -> 'letters' -> 1 ->> 'body' = 'second', 'letters of one time: ' || (j -> 'letters')::text);
  perform pg_temp.expect((select string_agg((x ->> 'act') || ' ' || (x ->> 'character'), ',' order by o) from jsonb_array_elements(j -> 'pound') with ordinality e(x, o))
    = concat_ws(',', a1 || ' ' || lo, a1 || ' ' || hi, a2 || ' ' || lo), 'Pound rows of one time: ' || (j -> 'pound')::text);
end $$;
