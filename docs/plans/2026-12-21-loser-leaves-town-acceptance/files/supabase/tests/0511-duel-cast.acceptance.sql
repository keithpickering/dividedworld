-- Loser leaves town, Task 6: the cast (supabase/migrations/0511_duel_cast.sql).
-- A duel cast writes the window it names on the Act, its reach row and both duel_sides rows; both sides hold its mark; a side in a duel or resting, a banned or staff target and a
-- cast on oneself are refused in their words with nothing written; two crossing casts land one.
--
-- Not decided by the Spec, so not asserted: how <time> is written in a refusal; which side is named when A rests and B is in a duel; the words of a Ward's refusal (they are held to be those
-- any card meets). The duels of the past are written by hand as the cast writes them.

create function pg_temp.said(stmt text) returns jsonb language plpgsql as $$
declare c text; m text; h text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = returned_sqlstate, m = message_text, h = pg_exception_hint;
  return jsonb_build_object('code', c, 'words', m, 'hint', coalesce(h, ''));
end $$;

-- A card of kind duel, written straight into the catalog (the seed is Task 2's).
create function pg_temp.duel_card(k text, nm text, ban integer default 3, rest integer default 7, lasts interval default '2 days') returns void language sql as $$
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values (k, nm, 'salty', 'legendary', 'cast', '{character}', lasts, jsonb_build_object('banDays', ban, 'restDays', rest)) on conflict (key) do nothing $$;

-- A duel play written as the cast writes it (Task 6): the card Act on b's post, its play_reach row on b that ends at closes, and both duel_sides rows.
create function pg_temp.duel(card text, a uuid, b uuid, opens timestamptz, closes timestamptz, at timestamptz default now(), thread uuid default null) returns uuid language plpgsql as $$
declare t uuid := coalesce(thread, tests.thread('Duel ' || card)); post uuid; act uuid;
begin
  post := tests.post(b, t, 'Played from here.', at - interval '1 minute');
  act := tests.act(a, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b,
    'targetName', (select c.name from characters c where c.id = b), 'starts', opens, 'ends', closes), post, at);
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  if to_regclass('public.duel_sides') is not null then
    execute 'insert into duel_sides (play, "character", opens, closes) values ($1, $2, $4, $5), ($1, $3, $4, $5) on conflict do nothing' using act, a, b, opens, closes;
  end if;
  return act;
end $$;

-- ---- Two crossing casts at once: A on B and B on A land exactly one. Races first, so what they commit waits on nothing this file has written. ----
do $$
declare
  ua uuid; ub uuid; ca uuid; cb uuid; pa uuid; pb uuid; t uuid; said text[]; r integer; landed bigint;
begin
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dcrace', 'Dc Race', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
    insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null and not exists (select 1 from settlements);
  $sql$);
  for r in 1..10 loop
    ua := gen_random_uuid(); ub := gen_random_uuid(); ca := gen_random_uuid(); cb := gen_random_uuid(); pa := gen_random_uuid(); pb := gen_random_uuid(); t := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'dc-ra-' || %1$L || '@test.invalid'), (%2$L, 'dc-rb-' || %2$L || '@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01Z'), (%2$L, '2000-01-01Z');
      insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, 'Dc Race A %8$s', now(), now()), (%4$L, %2$L, 'Dc Race B %8$s', now(), now());
      insert into class_history (character, class_key, started_at) values (%3$L, 'alpha', now()), (%4$L, 'alpha', now());
      insert into threads (id, board, title) select %7$L, b.id, 'Dc race %8$s' from boards b where b.slug = 'general';
      insert into acts (id, character, kind, thread, payload) values (%5$L, %3$L, 'post', %7$L, '{"body": "A."}'), (%6$L, %4$L, 'post', %7$L, '{"body": "B."}');
      insert into card_ledger (account, card, kind, price) values (%1$L, 'dcrace', 'bought', 0), (%2$L, 'dcrace', 'bought', 0);
    $sql$, ua, ub, ca, cb, pa, pb, t, r));
    said := tests.race_service(format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', ua, 'dcrace', ca, cb, '{}', '', 'character', pb),
                               format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', ub, 'dcrace', cb, ca, '{}', '', 'character', pa));
    select count(*) into landed from acts where kind = 'card' and character in (ca, cb);
    if landed is distinct from 1::bigint then raise exception 'two crossing casts, round %: % landed (%)', r, landed, said; end if;
    if (said[1] is null) = (said[2] is null) or coalesce(said[1], said[2]) not like '%is already in Dc Race until %' then
      raise exception 'two crossing casts, round %: the two answered %', r, said;
    end if;
    if (select count(*) from duel_sides where "character" in (ca, cb)) is distinct from 2::bigint then raise exception 'two crossing casts, round %: not two duel_sides rows', r; end if;
  end loop;
  perform tests.commit('delete from settlements where true');
end $$;
select tests.unbecome();

-- ---- The fixtures of the rest ----
insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
-- `lasts` of an hour: a cast's end is its window's, not this.
do $$ begin
  perform pg_temp.duel_card('dcx', 'Dcx One', 3, 7, '1 hour');
  perform pg_temp.duel_card('dcy', 'Dcx Two', 3, 2, '1 hour');
end $$;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick) values ('dcward', 'Dc Ward', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "upTo": "legendary"}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dcplain', 'Dc Plain', 'salty', 'legendary', 'cast', '{character}', interval '1 day');

create temporary table dc (k text primary key, v uuid) on commit drop;
create function pg_temp.fresh(nm text, keep boolean default true) returns uuid language plpgsql as $$
declare a uuid := tests.account('dc-' || replace(lower(nm), ' ', '-')); c uuid;
begin
  insert into wallets (account, balance) values (a, 600);
  c := tests.character(a, nm);
  insert into card_ledger (account, card, kind, price) select a, k, 'bought', 0 from unnest(array['dcx', 'dcx', 'dcx', 'dcy', 'dcy', 'dcplain', 'dcward']) k;
  if keep then insert into dc values (nm, c); end if;
  return c;
end $$;
create function pg_temp.id(nm text) returns uuid language sql as $$ select v from dc where k = nm $$;
create function pg_temp.owner(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.post(c uuid) returns uuid language sql as $$ select tests.post(c, tests.thread('Dc post'), 'Post to be played from.') $$;
-- The cast as play_card takes it: A's player plays `card` through A on B, from one of B's posts, for 25.
create function pg_temp.cast_sql(a uuid, b uuid, card text default 'dcx', post uuid default null) returns text language plpgsql as $$
begin
  return format('select play_card(%L, %L, %L, %L, %L, 25, %L, %L, %L)', pg_temp.owner(a), card, a, b, '{}', '', 'character', coalesce(post, pg_temp.post(b)));
end $$;
create function pg_temp.cast(a uuid, b uuid, card text default 'dcx') returns uuid language plpgsql as $$
declare got jsonb;
begin
  execute pg_temp.cast_sql(a, b, card) into got;
  return (got ->> 'id')::uuid;
end $$;
create function pg_temp.written() returns text language sql as $$
  select (select count(*) from acts where kind = 'card') || ' cards, ' || (select count(*) from play_reach) || ' reaches, ' || (select count(*) from duel_sides) || ' sides' $$;
-- A cast that is refused: its code, words and hint, with nothing written, no card spent and no Aura taken. `like` is matched against the words.
create function pg_temp.refuse(what text, stmt text, who uuid, card text, code text, words text) returns void language plpgsql as $$
declare before text := pg_temp.written(); hand integer; wallet integer; got jsonb;
begin
  hand := card_held(who, card);
  wallet := (select balance from wallets where account = who);
  got := pg_temp.said(stmt);
  if got is null then raise exception '%: the cast was not refused', what; end if;
  if got ->> 'code' is distinct from code or got ->> 'words' not like words then raise exception '%: expected % "%", got % "%"', what, code, words, got ->> 'code', got ->> 'words'; end if;
  if pg_temp.written() is distinct from before then raise exception '%: a refused cast wrote something (%)', what, pg_temp.written(); end if;
  if who is not null and (card_held(who, card) is distinct from hand or (select balance from wallets where account = who) is distinct from wallet) then
    raise exception '%: a refused cast spent the card or the Aura', what;
  end if;
  if code = '42501' and words like 'a staff character cannot%' then
    if got ->> 'hint' is distinct from '' then raise exception '%: a staff refusal carries the hint %', what, got ->> 'hint'; end if;
  elsif got ->> 'hint' is distinct from 'kayfabb.refusal' then
    raise exception '%: the refusal''s hint is "%"', what, got ->> 'hint';
  end if;
end $$;
create function pg_temp.check_refused(what text, a uuid, b uuid, code text, words text, card text default 'dcx') returns void language plpgsql as $$
begin
  perform pg_temp.refuse(what, pg_temp.cast_sql(a, b, card), pg_temp.owner(a), card, code, words);
end $$;
create function pg_temp.marks(c uuid, play uuid) returns bigint language sql as $$
  select count(*) from jsonb_array_elements(reach_effects('character', c)) e where e ->> 'act' = play::text $$;
create function pg_temp.above(chars uuid[], play uuid) returns text language sql as $$
  select coalesce(string_agg(x.target::text, ',' order by x.target::text), '') from effects_above(chars, null, null) x where x.play = above.play $$;
create function pg_temp.sorted(a uuid, b uuid) returns text language sql as $$ select least(a::text, b::text) || ',' || greatest(a::text, b::text) $$;

-- ---- No window can be named (no settlement yet), and the order of the refusals before it ----
do $$
declare a uuid := pg_temp.fresh('Dc Nw A'); b uuid := pg_temp.fresh('Dc Nw B'); x uuid := pg_temp.fresh('Dc Nw X'); why text;
begin
  select w.why into why from scored_as_window(now()) w;
  if why is null then raise exception 'setup: a window can be named'; end if;
  perform pg_temp.check_refused('no window', a, b, '55000', why);
  perform infract(x, 'severe', pg_temp.post(x), 'dc-mod');
  perform pg_temp.check_refused('a banned B with no window', a, x, '55000', 'Dc Nw X is banned until %, and a banned character cannot be in Dcx One');
end $$;

insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null;

-- ---- A cast that lands ----
do $$
declare
  a uuid := pg_temp.fresh('Dc A'); b uuid := pg_temp.fresh('Dc B'); c uuid := pg_temp.fresh('Dc C');
  w record; play uuid; x acts%rowtype; post uuid := pg_temp.post(b); got jsonb; other uuid;
begin
  select * into w from scored_as_window(now());
  if w.why is not null then raise exception 'setup: no window: %', w.why; end if;
  execute pg_temp.cast_sql(a, b, 'dcx', post) into got;
  play := (got ->> 'id')::uuid;
  select * into x from acts where id = play;
  if (x.payload ->> 'starts')::timestamptz is distinct from w.opens or (x.payload ->> 'ends')::timestamptz is distinct from w.closes then
    raise exception 'a duel cast''s window is % to %, not % to %', x.payload ->> 'starts', x.payload ->> 'ends', w.opens, w.closes;
  end if;
  if x.kind is distinct from 'card' or x.character is distinct from a or x.target_act_id is distinct from post or x.payload ->> 'character' is distinct from b::text then raise exception 'the card Act is %', to_jsonb(x); end if;
  if (select count(*) from play_reach where play_reach.play = x.id) is distinct from 1::bigint or not exists (select 1 from play_reach r where r.play = x.id and r."character" = b and r.ends_at = w.closes) then
    raise exception 'the play does not reach B alone, to the window''s end';
  end if;
  if (select count(*) from duel_sides where duel_sides.play = x.id) is distinct from 2::bigint
     or (select count(*) from duel_sides s where s.play = x.id and s."character" in (a, b) and s.opens = w.opens and s.closes = w.closes) is distinct from 2::bigint then
    raise exception 'duel_sides does not hold both sides with the window';
  end if;
  if duel_of(a) is distinct from play or duel_of(b) is distinct from play or duel_of(c) is not null then raise exception 'duel_of answers %, %, %', duel_of(a), duel_of(b), duel_of(c); end if;
  if duel_rest_until(a) is not null or duel_rest_until(b) is not null then raise exception 'a side rests while its window is ahead'; end if;

  -- The mark.
  if pg_temp.marks(a, play) is distinct from 1::bigint or pg_temp.marks(b, play) is distinct from 1::bigint or pg_temp.marks(c, play) is distinct from 0::bigint then
    raise exception 'reach_effects holds the play % times for A, % for B, % for C', pg_temp.marks(a, play), pg_temp.marks(b, play), pg_temp.marks(c, play);
  end if;
  foreach other in array array[a, b] loop
    if (select (e ->> 'starts')::timestamptz from jsonb_array_elements(reach_effects('character', other)) e where e ->> 'act' = play::text) is distinct from w.opens then
      raise exception 'the effect carries no starts';
    end if;
  end loop;
  if pg_temp.above(array[a, b, c], play) is distinct from pg_temp.sorted(a, b) then raise exception 'effects_above answers targets % for the two sides', pg_temp.above(array[a, b, c], play); end if;
  if pg_temp.above(array[a], play) is distinct from a::text or pg_temp.above(array[b], play) is distinct from b::text or pg_temp.above(array[c], play) is distinct from '' then
    raise exception 'effects_above answers a side that was not asked for, or misses one';
  end if;
  insert into dc values ('first', play);
end $$;

-- ---- duel_sides is insert only and no client's ----
do $$
declare r text;
begin
  if pg_temp.said('update duel_sides set closes = closes + interval ''1 day''') is null then raise exception 'duel_sides takes an update'; end if;
  if pg_temp.said('delete from duel_sides') is null then raise exception 'duel_sides takes a delete'; end if;
  if not (select relrowsecurity from pg_class where oid = 'duel_sides'::regclass) then raise exception 'duel_sides has no row security'; end if;
  if exists (select 1 from pg_policy where polrelid = 'duel_sides'::regclass) then raise exception 'duel_sides has a policy'; end if;
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(r, 'duel_sides', 'select, insert, update, delete') or has_any_column_privilege(r, 'duel_sides', 'select, insert, update') then raise exception '% holds a grant on duel_sides', r; end if;
    if has_function_privilege(r, 'duel_of(uuid)', 'execute') or has_function_privilege(r, 'duel_rest_until(uuid)', 'execute') then raise exception '% may execute a duel read', r; end if;
  end loop;
end $$;

-- ---- The refusals ----
do $$
declare
  a uuid := pg_temp.id('Dc A'); b uuid := pg_temp.id('Dc B'); c uuid := pg_temp.id('Dc C');
  d uuid := pg_temp.fresh('Dc D'); e uuid := pg_temp.fresh('Dc E'); f uuid := pg_temp.fresh('Dc F');
  banned uuid := pg_temp.fresh('Dc Banned'); staff uuid; staffpost uuid; got jsonb; st text; t uuid;
begin
  perform infract(banned, 'severe', pg_temp.post(banned), 'dc-mod');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Dc Staff', 'dc-staff', 'persona', now()) returning id into staff;
  perform set_config('kayfabb.staff_writer', 'on', true);
  t := tests.thread('Dc staff');
  staffpost := tests.post(staff, t, 'Staff post.');

  -- A staff A (a staff persona casts through place_cast, with no player).
  st := format('select place_cast(%L, %L, %L, %L, %L, %L, %L, null, 0)', staff, 'dcx', d, '{}', '', 'character', pg_temp.post(d));
  perform pg_temp.refuse('a staff A', st, null, 'dcx', '42501', 'a staff character cannot play Dcx One');
  st := format('select place_cast(%L, %L, %L, %L, %L, %L, %L, null, 0)', staff, 'dcx', staff, '{}', '', 'character', staffpost);
  perform pg_temp.refuse('a staff A on a staff B', st, null, 'dcx', '42501', 'a staff character cannot play Dcx One');
  perform set_config('kayfabb.staff_writer', '', true);

  perform pg_temp.refuse('a staff B', pg_temp.cast_sql(d, staff, 'dcx', staffpost), pg_temp.owner(d), 'dcx', '22023', 'Dcx One lands on a player''s character');
  perform pg_temp.check_refused('a cast on itself', d, d, '22023', 'a character cannot play Dcx One on itself');
  perform pg_temp.check_refused('a banned B', d, banned, '55000', 'Dc Banned is banned until %, and a banned character cannot be in Dcx One');
  -- [holds] a banned A is refused as every card refuses it.
  got := pg_temp.said(pg_temp.cast_sql(banned, d));
  if got is null or got ->> 'words' not like 'this character is banned until%' then raise exception 'a banned A: %', got; end if;

  -- In a duel: the name and the card are those of the duel the side is in.
  perform pg_temp.check_refused('A in a duel', a, d, '23505', 'Dc A is already in Dcx One until %', 'dcy');
  perform pg_temp.check_refused('B in a duel', d, b, '23505', 'Dc B is already in Dcx One until %', 'dcy');
  perform pg_temp.check_refused('the caster of a duel as B', d, a, '23505', 'Dc A is already in Dcx One until %');
  perform pg_temp.check_refused('both in a duel', a, b, '23505', 'Dc A is already in Dcx One until %');
  perform pg_temp.check_refused('both in a duel, the other way', b, a, '23505', 'Dc B is already in Dcx One until %');
  perform pg_temp.check_refused('a banned B while A is in a duel', a, banned, '55000', 'Dc Banned is banned until %, and a banned character cannot be in Dcx One');

  -- Resting: a window that closed a day ago, on a card with a rest of 7 days.
  perform pg_temp.duel('dcx', e, f, now() - interval '2 days', now() - interval '1 day', now() - interval '3 days');
  if duel_of(e) is not null or duel_of(f) is not null then raise exception 'duel_of answers a closed duel'; end if;
  if duel_rest_until(e) is distinct from now() - interval '1 day' + interval '7 days' or duel_rest_until(f) is distinct from duel_rest_until(e) then
    raise exception 'duel_rest_until answers % and %', duel_rest_until(e), duel_rest_until(f);
  end if;
  perform pg_temp.check_refused('a resting A', e, d, '55000', 'Dc E was in Dcx One and rests until %', 'dcy');
  perform pg_temp.check_refused('a resting B', d, f, '55000', 'Dc F was in Dcx One and rests until %', 'dcy');
  perform pg_temp.check_refused('both resting', e, f, '55000', 'Dc E was in Dcx One and rests until %');
  perform pg_temp.check_refused('A in a duel and B resting', a, f, '23505', 'Dc A is already in Dcx One until %');

  -- A Ward on B turns it away as it turns away any.
  execute format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', pg_temp.owner(d), 'dcward', d, d, '{}', '', 'character', pg_temp.post(d));
  got := pg_temp.said(pg_temp.cast_sql(c, d, 'dcplain'));
  if got is null or got ->> 'code' is distinct from '42501' then raise exception 'setup: the ward turns nothing away: %', got; end if;
  perform pg_temp.check_refused('a warded B', c, d, '42501', got ->> 'words');
end $$;

-- ---- Rest over, the latest close rules it, and an admin's end frees both at once ----
do $$
declare
  e uuid := pg_temp.fresh('Dc Over E'); f uuid := pg_temp.fresh('Dc Over F'); g uuid := pg_temp.fresh('Dc Late G'); h uuid := pg_temp.fresh('Dc Late H');
  admin uuid := tests.account('dc-admin'); play uuid; again uuid; n uuid; m uuid;
begin
  -- A rest that has ended.
  perform pg_temp.duel('dcx', e, f, now() - interval '11 days', now() - interval '10 days', now() - interval '12 days');
  if duel_rest_until(e) is not null then raise exception 'a rest that ended 3 days ago is still %', duel_rest_until(e); end if;
  perform pg_temp.cast(e, f);

  -- The latest closes decides, with that card's rest days: 7 days after a close 3 days ago would be later than 2 days after a close 1 day ago.
  perform pg_temp.duel('dcx', g, h, now() - interval '4 days', now() - interval '3 days', now() - interval '5 days');
  perform pg_temp.duel('dcy', g, h, now() - interval '2 days', now() - interval '1 day', now() - interval '3 days' + interval '1 hour');
  if duel_rest_until(g) is distinct from now() - interval '1 day' + interval '2 days' then raise exception 'the rest is % and not the latest duel''s close plus its rest days', duel_rest_until(g); end if;

  -- An admin ended a duel before its window closed: it rests no one.
  n := pg_temp.fresh('Dc Ended N'); m := pg_temp.fresh('Dc Ended M');
  play := pg_temp.duel('dcx', n, m, now() - interval '2 days', now() - interval '1 day', now() - interval '3 days');
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at) select null, 'card_end', thread, id, '{"why": "reversed", "by": "admin"}', now() - interval '2 days' from acts where id = play;
  perform set_config('kayfabb.card_end_writer', '', true);
  if duel_rest_until(n) is not null or duel_of(n) is not null then raise exception 'a duel an admin ended still rests its sides'; end if;

  -- And through reverse_card, on a duel whose window is ahead.
  play := pg_temp.cast(n, m);
  insert into admins (account) values (admin);
  perform tests.become(admin);
  perform reverse_card(play);
  perform tests.unbecome();
  if duel_of(n) is not null or duel_of(m) is not null or duel_rest_until(n) is not null or duel_rest_until(m) is not null then raise exception 'a side is not free after an admin ended the play'; end if;
  if pg_temp.marks(n, play) + pg_temp.marks(m, play) is distinct from 0::bigint or pg_temp.above(array[n, m], play) is distinct from '' then raise exception 'an ended duel is still marked'; end if;
  again := pg_temp.cast(n, m);
  if again is null or duel_of(n) is distinct from again then raise exception 'the freed sides could not duel again'; end if;

  -- A window that closed leaves the mark on neither side.
  play := pg_temp.duel('dcx', pg_temp.fresh('Dc Gone I'), pg_temp.fresh('Dc Gone J'), now() - interval '2 days', now() - interval '1 day', now() - interval '3 days');
  if pg_temp.marks(pg_temp.id('Dc Gone I'), play) + pg_temp.marks(pg_temp.id('Dc Gone J'), play) is distinct from 0::bigint or pg_temp.above(array[pg_temp.id('Dc Gone I'), pg_temp.id('Dc Gone J')], play) is distinct from '' then
    raise exception 'a closed duel is still marked';
  end if;
end $$;

-- ---- One player's two characters, and a retired side ----
do $$
declare
  owner uuid; a uuid := pg_temp.fresh('Dc Own A'); b uuid; c uuid := pg_temp.fresh('Dc Own C'); r uuid := pg_temp.fresh('Dc Own R'); d uuid := pg_temp.fresh('Dc Own D'); play uuid; st text; again text; got jsonb;
begin
  owner := pg_temp.owner(a);
  b := tests.character(owner, 'Dc Own B');
  play := pg_temp.cast(a, b);
  if duel_of(a) is distinct from play or duel_of(b) is distinct from play or (select count(*) from duel_sides s where s.play = duel_of(a)) is distinct from 2::bigint then raise exception 'one player''s two characters are not dueled as two players'' are'; end if;
  if pg_temp.marks(a, play) is distinct from 1::bigint or pg_temp.marks(b, play) is distinct from 1::bigint then raise exception 'one player''s two characters are not both marked'; end if;
  perform pg_temp.check_refused('one player''s own side in a duel', c, b, '23505', 'Dc Own B is already in Dcx One until %');
  -- A retired B is cast on as any other, and a retired side is in its duel as any other.
  st := pg_temp.cast_sql(d, r);
  again := pg_temp.cast_sql(c, r);
  update characters set retired_at = now() where id = r;
  execute st into got;
  play := (got ->> 'id')::uuid;
  if duel_of(r) is distinct from play then raise exception 'a retired B is not in its duel'; end if;
  perform pg_temp.refuse('a retired side in a duel', again, pg_temp.owner(c), 'dcx', '23505', 'Dc Own R is already in Dcx One until %');
end $$;
