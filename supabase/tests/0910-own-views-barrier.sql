-- A caller's own predicate never runs on another account's row, on any of the caller's own reads (supabase/migrations/0910_own_reads_apart.sql; issue #829).
--
-- Every `my_*` view a player may read runs as its owner, over every account's rows, and keeps the caller's alone. Without `security_barrier` the planner may run what the caller asks for before that, so a predicate that
-- errors would error for another account's row. Three parts:
--   1. the catalog: every view named my_* that a client may read is a security barrier or reads as its caller (whose own policies then apply). A `create or replace view` that leaves the option out drops it, and is red here;
--   2. the plans: on every column of every such view, a predicate runs on the view's own rows and nowhere beneath it;
--   3. the rows: Dan has a row in every such view, and a predicate that raises on whatever it is given raises for Dan and never for Fred, who has none.
create function pg_temp.boom(x anyelement) returns boolean language plpgsql stable cost 0.0001 as $$ begin raise exception 'boom'; end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlerrm; end $$;

-- ---- 1. The catalog ----
create temp table own_views as
  select c.oid, c.relname::text as name, coalesce('security_invoker=true' = any (c.reloptions), false) as invoker, coalesce('security_barrier=true' = any (c.reloptions), false) as barrier
  from pg_class c where c.relkind = 'v' and c.relnamespace = 'public'::regnamespace and c.relname like 'my\_%'
    and (has_any_column_privilege('authenticated', c.oid, 'select') or has_any_column_privilege('anon', c.oid, 'select'));
grant select on own_views to public;
do $$
declare bad text;
begin
  if (select count(*) from own_views where not invoker) < 35 then raise exception 'only % owner-run views were found', (select count(*) from own_views where not invoker); end if;
  select string_agg(name, ', ' order by name) into bad from own_views where not invoker and not barrier;
  if bad is not null then raise exception 'views a caller''s predicate can reach through, with no security_barrier: %', bad; end if;
end $$;

-- ---- The rows: one of Dan's in every view ----
-- Written straight into the tables with foreign keys off (replica mode), since what is asked is who reads a row and not how it came to be.
create temp table w (k text primary key, id uuid not null);
create function pg_temp.w(label text) returns uuid language sql as $$ select id from w where k = label $$;
create function pg_temp.act(k text, by_character uuid, kind text, payload jsonb default '{}', target uuid default null) returns void language plpgsql as $$
declare made uuid;
begin
  insert into acts (character, kind, thread, target_act_id, payload, seq, created_at) values (by_character, act.kind, pg_temp.w('t'), target, act.payload,
    coalesce((select max(a.seq) from acts a where a.thread = pg_temp.w('t')), 0) + 1, now() - interval '1 minute') returning acts.id into made;
  insert into w values (k, made);
end $$;
create function pg_temp.land(what text, ref text, of_character uuid) returns void language sql as $$
  insert into landed (what, ref, character, at, held_at, by, by_at) values (what, ref, of_character, now() - interval '1 minute', now() - interval '1 minute', pg_temp.w('ec'), now() - interval '1 minute')
$$;
do $$
declare
  dan uuid := tests.account('ov-dan'); eve uuid := tests.account('ov-eve'); fred uuid := tests.account('ov-fred');
  d uuid := tests.character(dan, 'Ov Dan', 'alpha', now() - interval '9 days'); e uuid := tests.character(eve, 'Ov Eve', 'alpha', now() - interval '9 days'); f uuid := tests.character(fred, 'Ov Fred', 'alpha', now() - interval '9 days');
  t uuid := tests.thread('Ov thread'); card text := (select key from card_kinds order by key limit 1); board uuid; st bigint; n bigint; stay uuid; file uuid; u jsonb;
begin
  insert into w values ('dan', dan), ('eve', eve), ('fred', fred), ('dc', d), ('ec', e), ('t', t);
  select th.board into board from threads th where th.id = t;
  set local session_replication_role = replica;
  perform pg_temp.act('post', d, 'post', '{"body": "Dan"}'), pg_temp.act('reply', e, 'post', '{"body": "Eve"}');
  update threads set next_seq = 3, origin_act_id = pg_temp.w('post') where id = t;
  insert into settlements (starts_at, ends_at, season) values (now() - interval '2 days', now() - interval '1 day', 1) returning id into st;
  insert into ledger (settlement, account, character, reason, amount) values (st, dan, d, 'ov.test', 5) returning id into n;
  insert into ledger_shares (ledger, act, quadrant, amount) values (n, pg_temp.w('post'), 'calmPositive', 5);
  insert into wallets (account) values (dan) on conflict do nothing;
  insert into wallet_events (account, kind, change, balance_after) values (dan, 'grant', 5, 5);
  insert into crowd_paid (settlement, account, act, most) values (st, dan, pg_temp.w('post'), 1);
  insert into packs (account, pack, price, contents, source) values (dan, 'ov-pack', 3, array[card], 'bought');
  insert into invites (code_hash, inviter) values ('ov-hash', dan);
  insert into reactions (act, reactor_character, reactor_account, kind, slot) values (pg_temp.w('reply'), d, dan, (select key from reaction_kinds order by key limit 1), 1);
  -- A play of Eve's on Dan's post: it landed, wrote, saved, veiled him, was a duel, ended.
  perform pg_temp.act('play', e, 'card', jsonb_build_object('card', card), pg_temp.w('post'));
  perform pg_temp.land('play', pg_temp.w('play')::text, d);
  insert into effect_state (play, state, saved_by) values (pg_temp.w('play'), '{}', eve);
  perform pg_temp.land('save', pg_temp.w('play')::text, d);
  insert into card_texts (play, version, text) values (pg_temp.w('play'), pg_temp.w('post'), 'words') returning id into n;
  perform pg_temp.land('write', n::text, d);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind, post_opens) values (pg_temp.w('play'), pg_temp.w('post'), 'author', d, eve, now() + interval '1 day', 'post', false);
  insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban) values (st, pg_temp.w('play'), e, d, 1, 2, pg_temp.w('play'));
  insert into duel_sides (play, character, opens, closes) values (pg_temp.w('play'), d, now() - interval '2 days', now() - interval '1 day');
  perform pg_temp.land('duel', pg_temp.w('play')::text, d);
  insert into scored_as (settlement, character, class_key, play) values (st, d, 'alpha', pg_temp.w('play'));
  perform pg_temp.land('scoredAs', st::text, d);
  perform pg_temp.act('ended', e, 'card', jsonb_build_object('card', card), pg_temp.w('post')), pg_temp.act('end', null, 'card_end', '{"by": "admin", "why": "reversed"}', pg_temp.w('ended'));
  perform pg_temp.land('endMine', pg_temp.w('end')::text, d);
  -- Dan's own trap: set, sprung by Eve's play, and a play of his that one caught.
  perform pg_temp.act('set', d, 'set', '{}', pg_temp.w('post'));
  insert into face_down (play, account, card, post, thread, round, ends_at) values (pg_temp.w('set'), dan, card, pg_temp.w('post'), t, 1, now() + interval '1 day');
  perform pg_temp.act('caught', d, 'card', jsonb_build_object('card', card, 'caught', pg_temp.w('set')), pg_temp.w('reply'));
  perform pg_temp.act('spring', e, 'spring', jsonb_build_object('card', card, 'trigger', 'cast', 'did', 'caught', 'set', pg_temp.w('set'), 'caught', pg_temp.w('caught')), pg_temp.w('post'));
  insert into card_ledger (account, card, kind, act, price) values (dan, card, 'played', pg_temp.w('caught'), 0);
  perform pg_temp.land('caught', pg_temp.w('caught')::text, d);
  -- Moderation: a charge against Dan, one he took for Eve, a ban, an appeal, a report.
  u := jsonb_build_object('character', d, 'band', 'minor', 'points', 1, 'rule_number', 1, 'board', board, 'about_act', pg_temp.w('post'), 'visit_act', null, 'staff', 'ov-mod', 'expires_at', now() + interval '9 days');
  perform pg_temp.act('charge', null, 'infraction', u);
  perform pg_temp.act('fall', null, 'infraction', u || jsonb_build_object('character', e, 'fall_play', pg_temp.w('play'), 'fall_for', d));
  perform pg_temp.act('ban', null, 'ban', jsonb_build_object('character', d, 'days', 1, 'until', now() + interval '1 day', 'infraction_act', pg_temp.w('charge'), 'season', 1));
  perform pg_temp.act('appeal', d, 'appeal', '{"plea": "No."}', pg_temp.w('charge')), pg_temp.act('report', d, 'report', '{"reason": "Rude."}', pg_temp.w('reply'));
  -- A poll and its closing, a move of Dan's thread, a Seen, marks and cuts on surfaces.
  perform pg_temp.act('ballot', d, 'ballot', '{"picks": [0]}', pg_temp.w('reply')), pg_temp.act('close', null, 'poll_close', '{"by": "admin"}', pg_temp.w('post'));
  insert into poll_latest_ballots (poll, character, act, picks, created_at) values (pg_temp.w('reply'), d, pg_temp.w('ballot'), '[0]', now() - interval '1 minute') on conflict do nothing;
  perform pg_temp.land('close', pg_temp.w('close')::text, d);
  perform pg_temp.act('move', e, 'move', '{"kind": "moveThread", "params": {}}');
  insert into thread_departures (act, thread, from_board, left_at) values (pg_temp.w('move'), t, board, now());
  perform pg_temp.land('moved', pg_temp.w('move')::text, d);
  perform pg_temp.act('seen', e, 'seen', '{}', pg_temp.w('post')), pg_temp.land('seen', pg_temp.w('seen')::text, d);
  insert into surface_marks (act, play, post, author, character, kind, cells, at) values
    (gen_random_uuid(), pg_temp.w('play'), pg_temp.w('reply'), e, d, 'draw', 1, now() - interval '1 minute'), (gen_random_uuid(), pg_temp.w('play'), pg_temp.w('post'), d, e, 'draw', 1, now() - interval '1 minute');
  -- The Pound: a stay of a character Dan gave up, and his letter for another.
  insert into pound_stays (character, owner, class_key, act) values (d, dan, 'alpha', pg_temp.w('post'));
  insert into pound_stays (character, owner, class_key, act) values (e, eve, 'alpha', pg_temp.w('reply')) returning id into stay;
  insert into adoption_files (stay, closes_at) values (stay, now() + interval '1 day') returning id into file;
  insert into adoption_letters (file, account, class_key, body, price) values (file, dan, 'alpha', 'Dear Eve', 0);
  set local session_replication_role = origin;
end $$;

-- ---- 2. The plans, and 3. the rows ----
create temp table asked (view text, col text, who text, rows bigint, said text, beneath boolean);
create function pg_temp.beneath(plan jsonb, view text) returns boolean language sql as $$
  -- true when a node other than the scan of the view itself holds the predicate
  with recursive nodes(n) as (select plan union all select c.value from nodes, jsonb_array_elements(case when jsonb_typeof(nodes.n -> 'Plans') = 'array' then nodes.n -> 'Plans' else '[]' end) c)
  select coalesce(bool_or(not (n ->> 'Node Type' = 'Subquery Scan' and n ->> 'Alias' = view)), true) from nodes where (n - 'Plans')::text ~ 'boom\('
$$;
do $$
declare v record; who text; seen bigint; said text; plan jsonb;
begin
  -- Whole-table reads, as the small tables of a young instance are read: the plans that show it on this fixture.
  perform set_config(x, 'off', true) from unnest(array['enable_indexscan', 'enable_bitmapscan', 'enable_indexonlyscan']) x;
  for v in select o.name, a.attname::text as col from own_views o join pg_attribute a on a.attrelid = o.oid and a.attnum > 0 and not a.attisdropped where not o.invoker order by 1, 2 loop
    foreach who in array array['dan', 'fred'] loop
      perform tests.become(pg_temp.w(who));
      execute format('select count(*) from %I', v.name) into seen;
      said := pg_temp.refusal(format('select count(*) from %I where pg_temp.boom(%I)', v.name, v.col));
      execute format('explain (format json) select count(*) from %I where pg_temp.boom(%I)', v.name, v.col) into plan;
      perform tests.unbecome();
      insert into asked values (v.name, v.col, who, seen, said, pg_temp.beneath(plan -> 0 -> 'Plan', v.name));
    end loop;
  end loop;
end $$;
do $$
declare bad text;
begin
  -- The fixture and the predicate are real: Dan has a row of every view, and the predicate raises on it.
  select string_agg(distinct view, ', ') into bad from asked where who = 'dan' and rows = 0;
  if bad is not null then raise exception 'Dan has no row in: %', bad; end if;
  select string_agg(view || '.' || col, ', ') into bad from asked where who = 'dan' and said is distinct from 'boom';
  if bad is not null then raise exception 'the predicate does not raise for Dan on: %', bad; end if;
  -- Fred has his own character, its wallet and its reports left, and nothing else.
  select string_agg(distinct view, ', ') into bad from asked where who = 'fred' and rows > 0 and view not in ('my_characters', 'my_reports_left', 'my_wallet');
  if bad is not null then raise exception 'Fred has rows in: %', bad; end if;
  select string_agg(distinct view, ', ') into bad from asked where who = 'fred' and rows = 0 and said is not null;
  if bad is not null then raise exception 'a predicate of Fred''s ran on another account''s row, through: %', bad; end if;
  select string_agg(distinct view, ', ') into bad from asked where beneath;
  if bad is not null then raise exception 'a predicate runs beneath the view, on: %', bad; end if;
end $$;
