-- A settlement window's worth of play, made from three numbers: the players (two characters each), the Acts and the reactions. No character here ever moves or waits. The same numbers make the same world, ids and all.
-- The e2e test that 0524 changes nothing for such a world runs it small; run by hand at a busy instance's size it is what the settlement's speed was measured on:
--
--   psql "$DB" -c "set sw.players = 4000; set sw.acts = 20000; set sw.reactions = 100000" -f supabase/tests/fixtures/settle-world.sql      (the settings and the file in one session)
--
-- The window is 2026-03-01, a day; five settled days come before it, and the Acts begin three days before it. The rows are written as the game leaves them, without its triggers, so a large world is made in seconds: what a trigger
-- would have derived (quote_refs, a character's first owner) is written beside them.
begin;
set local session_replication_role = replica;
select setseed(0.5);

create function pg_temp.sw(k text) returns integer language sql as $$ select current_setting('sw.' || k)::integer $$;
create function pg_temp.sid(kind text, n bigint) returns uuid language sql immutable as $$ select md5('sw ' || kind || ' ' || n)::uuid $$;

insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, skim, gimmick, stack) values
  ('sw-plain', 'Sw Plain', 'sweet', 'common', 'cast', '{post}', null, null, null, 9),
  ('sw-skim', 'Sw Skim', 'salty', 'rare', 'cast', '{post}', interval '3 days', '{"share": 0.2}', null, 1),
  ('sw-earn', 'Sw Earn', 'sweet', 'rare', 'use', '{post}', interval '3 days', null, '{"kind": "earn", "share": 0.2}', 1),
  ('sw-cushion', 'Sw Cushion', 'sweet', 'rare', 'use', '{post}', interval '3 days', null, '{"kind": "cushion", "share": 0.5}', 1),
  ('sw-ride', 'Sw Ride', 'salty', 'rare', 'use', '{post}', interval '3 days', null, '{"kind": "ride", "share": 0.2}', 1);

insert into auth.users (id, email) select pg_temp.sid('account', p), 'sw-' || p || '@test.invalid' from generate_series(1, pg_temp.sw('players')) p;
insert into accounts (id, created_at) select pg_temp.sid('account', p), '2000-01-01' from generate_series(1, pg_temp.sw('players')) p;
insert into characters (id, owner, name, name_key, name_look, created_at, debuted_at)
select pg_temp.sid('mask', p * 2 + m), pg_temp.sid('account', p), 'Sw ' || p || ' ' || m, 'sw' || p || 'x' || m, 'sw' || p || 'x' || m, '2026-01-01', '2026-01-01' from generate_series(1, pg_temp.sw('players')) p, generate_series(0, 1) m;
insert into character_owners ("character", owner, from_at) select c.id, c.owner, '-infinity' from characters c where c.name like 'Sw %' on conflict do nothing;
insert into class_history (character, class_key, started_at) select c.id, (select min(k.key) from class_kinds k), '2026-01-01' from characters c where c.name like 'Sw %';
insert into settlements (starts_at, ends_at, season)
select d, d + interval '1 day', (select min(id) from seasons) from generate_series(timestamptz '2026-02-24 00:00:00+00', timestamptz '2026-02-28 00:00:00+00', interval '1 day') d;

-- What each Act is, in time order. Every fifth post quotes one of the 200 before it; every fiftieth Act is a spin of an earlier post; every tenth is a card on one.
create temp table sw_acts on commit drop as
select n, pg_temp.sid('act', n) as id, 1 + floor(random() * pg_temp.sw('players'))::integer as player, floor(random() * 2)::integer as nth,
  timestamptz '2026-02-26 00:00:00+00' + n * (interval '4 days' / (pg_temp.sw('acts') + 1)) as at,
  case when n > 20 and n % 50 = 0 then 'spin' when n > 20 and n % 10 = 3 then 'card' else 'post' end as kind,
  greatest(1, n - 1 - floor(random() * least(n - 1, 200))::integer) as earlier, random() as dice, random() as dice2
from generate_series(1, pg_temp.sw('acts')) n;
-- The post an Act points at: the nearest at or before its `earlier`.
create temp table sw_target on commit drop as
select a.n, (select b.n from sw_acts b where b.n <= a.earlier and b.kind = 'post' order by b.n desc limit 1) as target from sw_acts a where a.n > 1 and (a.kind <> 'post' or a.n % 5 = 0);
create temp table sw_threads on commit drop as
select pg_temp.sid('thread', g) as id, g::bigint as g, null::integer as spin, null::uuid as origin from generate_series(1, greatest(1, pg_temp.sw('acts') / 40)) g
union all select pg_temp.sid('spun', a.n), null, a.n, pg_temp.sid('act', t.target) from sw_acts a join sw_target t on t.n = a.n where a.kind = 'spin';

insert into threads (id, board, origin_board, title, origin_act_id, created_at)
select t.id, b.id, b.id, 'Sw', t.origin, '2026-02-26' from sw_threads t, (select id from boards where slug = 'general') b;
-- A post is in a thread by chance, one in five of them in the last thread spun before it. A spin is in the thread it made; a card, with its post.
create temp table sw_placed on commit drop as
select a.*, t.target,
  case when a.kind = 'spin' then pg_temp.sid('spun', a.n)
       when a.kind = 'post' and a.dice < 0.2 and a.n > 100 then pg_temp.sid('spun', (a.n - 1) / 50 * 50)
       else pg_temp.sid('thread', 1 + floor(a.dice2 * greatest(1, pg_temp.sw('acts') / 40))::bigint) end as thread
from sw_acts a left join sw_target t on t.n = a.n;
insert into acts (id, character, kind, thread, target_act_id, payload, seq, created_at)
select a.id, pg_temp.sid('mask', a.player * 2 + a.nth), a.kind, case when a.kind = 'card' then p.thread else a.thread end, case when a.kind <> 'post' then p.id end,
  case a.kind when 'post' then jsonb_build_object('body', case when p.id is null then 'Post' else '[quote=x|' || p.id || ']hi[/quote] and more' end)
    when 'spin' then '{"title": "Sw", "body": ""}'
    else jsonb_build_object('card', k.card, 'config', case when k.card = 'sw-skim' then '{"quadrant": "excitedPositive"}'::jsonb else '{}'::jsonb end, 'layer', row_number() over (partition by a.kind, p.id, k.card order by a.n), 'message', '')
      || case when k.card = 'sw-plain' then '{}'::jsonb else jsonb_build_object('ends', a.at + interval '3 days') end end,
  case when a.kind <> 'card' then row_number() over (partition by a.kind = 'card', a.thread order by a.n) end, a.at
from sw_placed a left join sw_placed p on p.n = a.target
cross join lateral (select (array['sw-plain', 'sw-skim', 'sw-earn', 'sw-cushion', 'sw-ride'])[1 + floor(a.dice * 5)::integer] as card) k;
insert into quote_refs (act, quoted) select a.id, pg_temp.sid('act', a.target) from sw_placed a where a.kind = 'post' and a.target is not null;

-- Reactions: each by a player on another's Act, at some time after it, three in four on the later half of the Acts.
insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
select r.act, pg_temp.sid('mask', r.player * 2 + r.nth), pg_temp.sid('account', r.player), r.kind, row_number() over (partition by r.act, r.player order by r.at), r.at
from (
  select distinct on (a.id, x.player, x.kind) a.id as act, x.player, x.nth, x.kind, a.at + (timestamptz '2026-03-02 00:00:00+00' - a.at) * x.part as at
  from (select 1 + floor(case when random() < 0.75 then 0.5 + random() / 2 else random() end * pg_temp.sw('acts'))::integer as n, 1 + floor(random() * pg_temp.sw('players'))::integer as player, floor(random() * 2)::integer as nth,
          (select array_agg(k.key order by k.key) from reaction_kinds k where not k.retired)[1 + floor(random() * 4)::integer] as kind, random() as part
        from generate_series(1, pg_temp.sw('reactions'))) x
  join sw_acts a on a.n = least(x.n, pg_temp.sw('acts'))
  where a.player <> x.player
  order by a.id, x.player, x.kind, x.part) r;

-- A few posts an earlier window tallied something on, and what it paid for the votes there.
insert into tallied_lines (settlement, act, reason, amount) select (select max(id) from settlements), a.id, 'sw.spark', 5 from sw_acts a where a.kind = 'post' and a.n % 40 = 1 and a.at < '2026-02-28';
insert into paid_votes (account, act, weight, shares, settlement)
select distinct r.reactor_account, r.act, 1, '{"excitedPositive": 1, "excitedNegative": 0, "calmPositive": 0, "boredNegative": 0}'::jsonb, (select max(id) from settlements)
from reactions r join sw_acts a on a.id = r.act where r.created_at < '2026-03-01';
commit;
analyze;
