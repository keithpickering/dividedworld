-- Loser leaves town, Task 7: a duel card set face down (supabase/migrations/0509_duel_face_down.sql).
-- It springs on a quote when a cast by the setter's character on the quoting character would land, and writes what the cast writes; otherwise the back stays set and a later quote may
-- spring it. Every back costs the same reads.
--
-- Not decided by the Spec, so not asserted: what else the spring Act and the card Act carry. A banned character cannot post, so a banned or staff quoter is asked of spring_traps with a
-- quoting Act written by hand.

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

insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
do $$ begin
  perform pg_temp.duel_card('dfx', 'Df Duel', 3, 7, '1 hour');
  perform pg_temp.duel_card('dfy', 'Df Other', 3, 7);
end $$;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dfplain', 'Df Plain', 'salty', 'legendary', 'cast', '{character}', interval '1 day');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil) values ('dfveil', 'Df Veil', 'salty', 'legendary', 'cast', '{post}', interval '3 days', 'author');

create function pg_temp.fresh(nm text) returns uuid language plpgsql as $$
declare a uuid := tests.account('df-' || replace(lower(nm), ' ', '-')); c uuid;
begin
  insert into wallets (account, balance) values (a, 600);
  c := tests.character(a, nm);
  insert into card_ledger (account, card, kind, price) select a, k, 'bought', 0 from unnest(array['dfx', 'dfx', 'dfx', 'dfplain', 'dfplain', 'dfveil']) k;
  return c;
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
-- A back on a new post of `who`'s: returns the set, the post is its target.
create function pg_temp.back(who uuid, card text default 'dfx', phrase text default null) returns uuid language plpgsql as $$
declare post uuid := tests.post(who, tests.thread('Df back'), 'Backed.');
begin
  return (set_card(pg_temp.owner(who), card, who, post, '{}', 0, null, phrase) ->> 'id')::uuid;
end $$;
create function pg_temp.post_of(back uuid) returns uuid language sql as $$ select target_act_id from acts where id = back $$;
create function pg_temp.quote(who uuid, back uuid) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform tests.become(pg_temp.owner(who));
  made := post((select thread from acts where id = back), who, 'Quoting it ' || gen_random_uuid(), pg_temp.post_of(back));
  perform tests.unbecome();
  return (made ->> 'id')::uuid;
end $$;
-- A quote a character could not post (banned, staff), written by hand, then the spring the post would ask for.
create function pg_temp.forced_quote(who uuid, back uuid) returns void language plpgsql as $$
declare q uuid; staff boolean := exists (select 1 from characters where id = who and staff is not null);
begin
  if staff then perform set_config('kayfabb.staff_writer', 'on', true); end if;
  q := tests.act(who, 'post', (select thread from acts where id = back), '{"body": "Quoting."}', pg_temp.post_of(back));
  perform spring_traps('quote', pg_temp.post_of(back), q);
  if staff then perform set_config('kayfabb.staff_writer', '', true); end if;
end $$;
create function pg_temp.sprang(back uuid) returns boolean language sql as $$ select exists (select 1 from acts where kind = 'spring' and payload ->> 'set' = back::text) $$;
create function pg_temp.sides() returns bigint language sql as $$ select count(*) from duel_sides $$;
create function pg_temp.landed_card(by_character uuid) returns acts language sql as $$ select * from acts where kind = 'card' and character = by_character and payload ->> 'card' = 'dfx' $$;
-- The back stays set: nothing sprang, no card was laid and no side was written, since `before`.
create function pg_temp.stays(what text, back uuid, setter uuid, before bigint) returns void language plpgsql as $$
begin
  if pg_temp.sprang(back) then raise exception '%: the duel card sprang', what; end if;
  if (select count(*) from acts where kind = 'card' and character = setter and payload ->> 'card' = 'dfx') is distinct from 0::bigint then raise exception '%: a card was laid', what; end if;
  if pg_temp.sides() is distinct from before then raise exception '%: duel_sides changed', what; end if;
  if not exists (select 1 from face_down f where f.play = back) then raise exception '%: the back is no longer set', what; end if;
end $$;
create function pg_temp.landed(what text, back uuid, setter uuid, quoter uuid) returns void language plpgsql as $$
declare x acts%rowtype; w record;
begin
  select * into w from scored_as_window(now());
  if not pg_temp.sprang(back) then raise exception '%: the duel card did not spring', what; end if;
  select * into x from pg_temp.landed_card(setter);
  if x.id is null or x.payload ->> 'character' is distinct from quoter::text then raise exception '%: no card was laid on the quoting character', what; end if;
  if (x.payload ->> 'starts')::timestamptz is distinct from w.opens or (x.payload ->> 'ends')::timestamptz is distinct from w.closes then
    raise exception '%: the sprung card''s window is % to %', what, x.payload ->> 'starts', x.payload ->> 'ends';
  end if;
  if (select count(*) from play_reach r where r.play = x.id) is distinct from 1::bigint or not exists (select 1 from play_reach r where r.play = x.id and r."character" = quoter and r.ends_at = w.closes) then
    raise exception '%: the sprung card does not reach the quoter to the window''s end', what;
  end if;
  if (select count(*) from duel_sides s where s.play = x.id and s."character" in (setter, quoter) and s.opens = w.opens and s.closes = w.closes) is distinct from 2::bigint then
    raise exception '%: duel_sides does not hold both sides', what;
  end if;
  if duel_of(setter) is distinct from x.id or duel_of(quoter) is distinct from x.id then raise exception '%: duel_of does not answer the sprung play', what; end if;
end $$;

-- ---- No window can be named: the back stays set, and springs on a later quote ----
do $$
declare
  a uuid := pg_temp.fresh('Df Nw A'); b uuid := pg_temp.fresh('Df Nw B'); back uuid; before bigint; why text;
begin
  select w.why into why from scored_as_window(now()) w;
  if why is null then raise exception 'setup: a window can be named'; end if;
  back := pg_temp.back(a);
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('no window', back, a, before);
  insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null;
  perform pg_temp.quote(b, back);
  perform pg_temp.landed('a later quote, once a window can be named', back, a, b);
end $$;

-- ---- A side in a duel or resting ----
do $$
declare
  a uuid; b uuid; x uuid; y uuid; free uuid; back uuid; before bigint;
begin
  -- The setter is in a duel.
  a := pg_temp.fresh('Df In A'); b := pg_temp.fresh('Df In B'); x := pg_temp.fresh('Df In X');
  back := pg_temp.back(a);
  perform pg_temp.duel('dfy', x, a, now() + interval '1 hour', now() + interval '25 hours');
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a setter in a duel', back, a, before);

  -- The quoter is in a duel; a free character's later quote springs it.
  a := pg_temp.fresh('Df Qd A'); b := pg_temp.fresh('Df Qd B'); x := pg_temp.fresh('Df Qd X'); free := pg_temp.fresh('Df Qd Free');
  back := pg_temp.back(a);
  perform pg_temp.duel('dfy', x, b, now() + interval '1 hour', now() + interval '25 hours');
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a quoter in a duel', back, a, before);
  perform pg_temp.quote(free, back);
  perform pg_temp.landed('a free quoter after one in a duel', back, a, free);

  -- Either resting.
  a := pg_temp.fresh('Df Rs A'); b := pg_temp.fresh('Df Rs B'); x := pg_temp.fresh('Df Rs X');
  back := pg_temp.back(a);
  perform pg_temp.duel('dfy', x, a, now() - interval '2 days', now() - interval '1 day', now() - interval '3 days');
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a resting setter', back, a, before);
  a := pg_temp.fresh('Df Rq A'); b := pg_temp.fresh('Df Rq B'); x := pg_temp.fresh('Df Rq X');
  back := pg_temp.back(a);
  perform pg_temp.duel('dfy', x, b, now() - interval '2 days', now() - interval '1 day', now() - interval '3 days');
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a resting quoter', back, a, before);
end $$;

-- ---- Banned, staff, oneself ----
do $$
declare
  a uuid; b uuid; staff uuid; back uuid; before bigint;
begin
  a := pg_temp.fresh('Df Ban A'); b := pg_temp.fresh('Df Ban B');
  back := pg_temp.back(a);
  perform infract(a, 'severe', tests.post(a, tests.thread('Df ban'), 'Too far.'), 'df-mod');
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a banned setter', back, a, before);
  a := pg_temp.fresh('Df Bq A'); b := pg_temp.fresh('Df Bq B');
  back := pg_temp.back(a);
  perform infract(b, 'severe', tests.post(b, tests.thread('Df ban'), 'Too far.'), 'df-mod');
  before := pg_temp.sides();
  perform pg_temp.forced_quote(b, back);
  perform pg_temp.stays('a banned quoter', back, a, before);

  insert into characters (name, staff, staff_kind, debuted_at) values ('Df Staff', 'df-staff', 'persona', now()) returning id into staff;
  a := pg_temp.fresh('Df St A');
  back := pg_temp.back(a);
  before := pg_temp.sides();
  perform pg_temp.forced_quote(staff, back);
  perform pg_temp.stays('a staff quoter', back, a, before);
  b := pg_temp.fresh('Df St B');
  perform set_config('kayfabb.staff_writer', 'on', true);
  back := (place_set(staff, 'dfx', tests.post(staff, tests.thread('Df staff back'), 'Staff post.'), '{}', null, 0) ->> 'id')::uuid;
  perform set_config('kayfabb.staff_writer', '', true);
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a staff setter', back, staff, before);

  a := pg_temp.fresh('Df Self A');
  back := pg_temp.back(a);
  before := pg_temp.sides();
  perform pg_temp.quote(a, back);
  perform pg_temp.stays('a setter quoting itself', back, a, before);
end $$;

-- ---- An author veil live on the post, whoever cast it ----
do $$
declare
  a uuid := pg_temp.fresh('Df Veil A'); b uuid := pg_temp.fresh('Df Veil B'); v uuid := pg_temp.fresh('Df Veil V'); back uuid; before bigint; post uuid;
begin
  -- An author veil needs a character to stand in for the author.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Df Anonymous', 'df-anonymous', 'anonymous', now());
  back := pg_temp.back(a);
  post := pg_temp.post_of(back);
  perform play_card(pg_temp.owner(v), 'dfveil', v, post, '{}', 0, '', 'post');
  if not author_veiled(post) then raise exception 'setup: the post holds no author veil'; end if;
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a veiled post', back, a, before);
  -- The author's own veil.
  a := pg_temp.fresh('Df Own Veil A'); b := pg_temp.fresh('Df Own Veil B');
  back := pg_temp.back(a);
  post := pg_temp.post_of(back);
  perform play_card(pg_temp.owner(a), 'dfveil', a, post, '{}', 0, '', 'post');
  if not author_veiled(post) then raise exception 'setup: the post holds no veil of its author''s'; end if;
  before := pg_temp.sides();
  perform pg_temp.quote(b, back);
  perform pg_temp.stays('a post its author veiled', back, a, before);
end $$;

-- ---- [holds] A back holding another card springs as it did ----
do $$
declare
  a uuid := pg_temp.fresh('Df Plain A'); b uuid := pg_temp.fresh('Df Plain B'); back uuid;
begin
  back := pg_temp.back(a, 'dfplain');
  perform pg_temp.quote(b, back);
  if not pg_temp.sprang(back) or not exists (select 1 from play_reach r join acts k on k.id = r.play where k.payload ->> 'card' = 'dfplain' and r."character" = b) then
    raise exception 'a plain card did not spring as it did';
  end if;
end $$;

-- ---- A quote reads the same for a duel back as for any other ----
-- What spring_traps reads from the tables it decides from, their indexes included (rows fetched and index entries returned, as 0135 counts them), for two backs of one setter that neither spring.
create function pg_temp.reads() returns bigint[] language sql as $$
  select array_agg(x.n order by x.relname) from (
    select t.relname, sum(pg_stat_get_xact_tuples_fetched(o.oid) + pg_stat_get_xact_tuples_returned(o.oid))::bigint as n
    from pg_class t cross join lateral (select t.oid union all select i.indexrelid from pg_index i where i.indrelid = t.oid) o(oid)
    where t.relname in ('characters', 'card_kinds', 'acts', 'face_down', 'play_reach', 'duel_sides', 'post_veils', 'settlements') and t.relnamespace = 'public'::regnamespace
    group by t.relname) x
$$;
create function pg_temp.since(before bigint[]) returns text language sql as $$
  select array_agg(n.v - before[n.i] order by n.i)::text from unnest(pg_temp.reads()) with ordinality n(v, i)
$$;
do $$
declare
  a uuid := pg_temp.fresh('Df Read A'); b uuid := pg_temp.fresh('Df Read B'); duel uuid; plain uuid; q uuid; before bigint[]; r1 text; r2 text; n int;
begin
  perform set_config('enable_seqscan', 'off', true);
  discard plans;
  duel := pg_temp.back(a, 'dfx', 'zebra');
  plain := pg_temp.back(a, 'dfplain', 'zebra');
  q := tests.post(b, tests.thread('Df read'), 'Nothing of stripes.');
  for n in 1 .. 8 loop
    perform spring_traps('quote', pg_temp.post_of(duel), q);
    perform spring_traps('quote', pg_temp.post_of(plain), q);
  end loop;
  before := pg_temp.reads(); perform spring_traps('quote', pg_temp.post_of(duel), q); r1 := pg_temp.since(before);
  before := pg_temp.reads(); perform spring_traps('quote', pg_temp.post_of(plain), q); r2 := pg_temp.since(before);
  if r1 is distinct from r2 then raise exception 'a quote of a duel back reads % and of another back %', r1, r2; end if;
  if pg_temp.sprang(duel) or pg_temp.sprang(plain) then raise exception 'setup: a back with an unmet phrase sprang'; end if;
end $$;
