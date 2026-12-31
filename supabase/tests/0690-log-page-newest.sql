-- The log's reads after 0690 (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2), beside the plan's acceptance files and e2e/0055 (the same rows as before). This part is "views": what the nine views over `landed` cost.
-- Shared buffers are counted (EXPLAIN (ANALYZE, BUFFERS)), never time, under the generic plan log_page asks with (a prepared statement with plan_cache_mode = force_generic_plan). Four reads of each view: all of the caller's rows, the
-- newest 200, 200 by name, and the newest 200 again with no bitmap scan, which is what the busy player's stated bounds are held to. A quiet player's reads take no more buffers (but for 60, an index a level deeper) once 20,000 other players' plays and saves (and their texts, ends, catches, closes, moves, duels and named classes) are
-- planted over 2,000 of their characters, and no more than a stated number;
-- a busy player's read by name is bounded too, and takes the index of the view's id (the plays and the lines under them are not walked).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

create temp table lg (k text primary key, v uuid);
create temp sequence lg_window;
create function pg_temp.f(x text) returns uuid language sql as $$ select v from lg where k = x $$;

-- Lines of every kind on `mine` (a character), made by `by_`, `n` of each, as raw rows with the triggers off: the kinds a player gets many of. A lockout and a board play are left to e2e/0055, which holds what they answer.
create function pg_temp.lines(tag text, mine uuid, by_ uuid, n int) returns void language plpgsql as $$
declare
  mine_account uuid := (select owner from characters where id = mine);
  by_account uuid := (select owner from characters where id = by_);
  th uuid := tests.thread('Cost ' || tag); bd uuid := (select id from boards where slug = 'general'); base timestamptz := now() - interval '40 days';
begin
  perform set_config('session_replication_role', 'replica', true);
  -- A post of mine, a card on it by the other, its text, its save and its end.
  create temp table made on commit drop as
    select i, gen_random_uuid() as post, gen_random_uuid() as play, gen_random_uuid() as ending, gen_random_uuid() as backs, gen_random_uuid() as spring, gen_random_uuid() as caught,
           gen_random_uuid() as poll, gen_random_uuid() as closing, gen_random_uuid() as moving, gen_random_uuid() as opening, gen_random_uuid() as moved_thread, gen_random_uuid() as duel, base + i * interval '7 seconds' as at
    from generate_series(1, n) i;
  insert into acts (id, character, kind, thread, payload, seq, created_at) select post, mine, 'post', th, '{"body": "x"}', i * 20, at from made;
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select play, by_, 'card', th, '{"card": "sweetie"}', post, i * 20 + 1, at from made;
  insert into effect_state (play, state, saved_by, saved_at) select play, '{}', mine, at + interval '1 minute' from made;
  insert into card_texts (play, version, text, created_at) select play, post, 'Words.', at from made;
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select ending, null, 'card_end', th, '{"why": "reversed", "by": "admin"}', play, i * 20 + 2, at from made;
  -- My card a trap of the other's caught.
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select backs, by_, 'set', th, '{}', post, i * 20 + 3, at from made;
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select spring, by_, 'spring', th, jsonb_build_object('card', 'blot', 'trigger', 'cast', 'outcome', '{}'::jsonb, 'set', backs), post, i * 20 + 4, at from made;
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select caught, mine, 'card', th, jsonb_build_object('card', 'splat', 'caught', backs), post, i * 20 + 5, at from made;
  insert into card_ledger (account, card, kind, act, price, at) select mine_account, 'splat', 'played', caught, 7, at from made;
  -- A poll of mine an admin closed.
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select poll, mine, 'poll', th, '{"question": "?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', post, i * 20 + 6, at from made;
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select closing, null, 'poll_close', th, '{"by": "admin"}', poll, i * 20 + 7, at from made;
  -- A thread of mine a move took.
  insert into threads (id, board, origin_board, title) select moved_thread, bd, bd, 'Cost ' || tag || i from made;
  insert into acts (id, character, kind, thread, payload, seq, created_at) select opening, mine, 'post', moved_thread, '{"body": "x"}', 1, at from made;
  insert into acts (id, character, kind, thread, payload, seq, created_at) select moving, (select id from characters where staff = 'co-mod'), 'move', moved_thread, '{"kind": "moveThread", "params": {}}', 2, at from made;
  insert into thread_departures (act, thread, from_board, left_at) select moving, moved_thread, bd, at from made;
  -- A duel of mine and a named class, a settlement a line.
  insert into settlements (starts_at, ends_at, season, applied_at)
    select t.at, t.at + interval '1 hour', (select min(id) from seasons), t.applied from (select timestamptz '2001-01-01' + nextval('pg_temp.lg_window') * interval '2 hours' as at, m.at as applied from made m) t;
  insert into acts (id, character, kind, thread, payload, target_act_id, seq, created_at) select duel, mine, 'card', th, jsonb_build_object('card', 'splat', 'reach', 'character', 'character', by_), post, i * 20 + 8, at from made;
  insert into play_reach (play, reach, character, ends_at, started_at) select duel, 'character', by_, at + interval '1 day', at from made;
  insert into duel_sides (play, character, opens, closes) select duel, c, at, at + interval '1 day' from made cross join (values (mine), (by_)) v(c);
  insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban)
    select s.id, m.duel, mine, by_, 1, 2, m.ending from made m join settlements s on s.applied_at = m.at and s.id not in (select settlement from duel_results);
  insert into scored_as (settlement, character, class_key, play) select r.settlement, mine, 'alpha', r.play from duel_results r join made m on m.duel = r.play;
  perform set_config('session_replication_role', 'origin', true);
  drop table made;
end $$;

-- The rows of `landed` the definition gives for what was planted with the triggers off.
create function pg_temp.fill() returns void language sql as $$
  insert into landed select w.* from landed_refs() n cross join lateral landed_rows(n.what, n.ref) w on conflict do nothing
$$;

-- The statistics of every table of the game's own, by name. A bare `analyze` takes the server's shared catalogs too and keeps them locked until this file's transaction ends, over a minute, so another file's would fail at its lock timeout.
create function pg_temp.fresh() returns void language plpgsql as $$
begin
  execute (select 'analyze ' || string_agg(c.oid::regclass::text, ', ' order by c.oid) from pg_class c where c.relkind = 'r' and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace));
end $$;

-- The reads. `mode`: 'all', 'new' (the newest 200), 'by' (200 by name, given as the argument) or 'top' (the newest 200 with enable_bitmapscan off).
-- Why 'top': Postgres finds a player's lines in `landed_line` by a bitmap scan or a plain index scan, and the two can differ by a fifth of the read (my_posts_played_on: 25,586 buffers or 31,446). It picks by how far the table's
-- characters lie in the order of their ids, and that follows where the random ids of the two with most of the rows (the busy player's and the foe's) fall among the others', so it changes from run to run however fresh the statistics
-- are (#2770). With no bitmap scan the pick is the plain one, which costs as much or more. my_caught alone can find `landed` another way, by its key from the caller's card rows; its bound holds both ways. Each mode has a prepared statement of its own, so the plan 'top' keeps is never another mode's.
create temp table reads (view text, id text, at text, type text);
insert into reads values ('my_posts_played_on', 'play', 'at', 'uuid[]'), ('my_effects_saved', 'play', 'saved_at', 'uuid[]'), ('my_posts_written_on', 'play', 'at', 'uuid[]'),
  ('my_cards_ended', 'card_end', 'at', 'uuid[]'), ('my_caught', 'play', 'at', 'uuid[]'), ('my_duels', 'play', 'ends_at', 'uuid[]'), ('my_scored_as', 'settlement', 'ends_at', 'bigint[]'),
  ('my_poll_closes', 'act', 'created_at', 'uuid[]'), ('my_threads_moved', 'move', 'at', 'uuid[]');
grant select on reads to authenticated;
create temp table cost (state text, who text, view text, mode text, buffers bigint, rows bigint);

do $$
declare r record;
begin
  for r in select * from reads loop
    execute format('prepare %I as select * from %I', r.view || '_all', r.view);
    execute format('prepare %I as select * from %I order by %I desc limit 200', r.view || '_new', r.view, r.at);
    execute format('prepare %I as select * from %I order by %I desc limit 200', r.view || '_top', r.view, r.at);
    execute format('prepare %I(%s) as select * from %I where %I = any($1) order by %I desc', r.view || '_by', r.type, r.view, r.id, r.at);
  end loop;
end $$;

create function pg_temp.measure(state text, who text) returns void language plpgsql set plan_cache_mode = force_generic_plan set jit = off as $$
declare r record; m text; j json; names text; account uuid := pg_temp.f(who);
begin
  for r in select * from reads loop
    perform tests.become(account);
    execute format('select coalesce(array_agg(x), array[]::%s)::text from (select distinct %I as x from %I order by 1 limit 200) q', r.type, r.id, r.view) into names;
    foreach m in array array['all', 'new', 'by', 'top'] loop
      perform set_config('enable_bitmapscan', case when m = 'top' then 'off' else 'on' end, true);
      execute format('explain (analyze, buffers, format json) execute %I%s', r.view || '_' || m, case when m = 'by' then format('(%L)', names) else '' end) into j;
      perform tests.unbecome();
      insert into cost values (state, who, r.view, m, (j -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint, (j -> 0 -> 'Plan' ->> 'Actual Rows')::bigint);
      perform tests.become(account);
    end loop;
    perform set_config('enable_bitmapscan', 'on', true);
    perform tests.unbecome();
  end loop;
end $$;

do $$
declare
  quiet uuid := tests.account('co-quiet'); busy uuid := tests.account('co-busy'); foe uuid := tests.account('co-foe');
  q uuid := tests.character(quiet, 'Co Quiet', 'alpha', now() - interval '90 days'); b uuid := tests.character(busy, 'Co Busy', 'alpha', now() - interval '90 days');
  o uuid := tests.character(foe, 'Co Foe', 'alpha', now() - interval '90 days');
begin
  insert into lg values ('quiet', quiet), ('busy', busy), ('foe', foe);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Co Mod', 'co-mod', 'persona', now());
  perform pg_temp.lines('qu', q, o, 3);
  perform pg_temp.lines('bus', b, o, 3000);
  perform pg_temp.fill();
end $$;
select pg_temp.fresh();
select pg_temp.measure('before', 'quiet');
select pg_temp.measure('before', 'busy');

-- 20,000 other players' plays and saves (and the rest of each line), over 2,000 characters of other players: many players with a few lines each, as at a busy instance.
do $$
declare a uuid; b uuid; i int;
begin
  for i in 1..1000 loop
    a := tests.character(tests.account('co-o' || i), 'Co Other ' || i, 'alpha', now() - interval '90 days');
    b := tests.character(tests.account('co-p' || i), 'Co Pair ' || i, 'alpha', now() - interval '90 days');
    perform pg_temp.lines('o' || i, a, b, 20);
  end loop;
  perform pg_temp.fill();
end $$;
select pg_temp.fresh();
select pg_temp.measure('after', 'quiet');
select pg_temp.measure('after', 'busy');

do $$
declare r record; bad text := '';
begin
  for r in select a.who, a.view, a.mode, b.buffers as before, a.buffers as after, b.rows as rows_before, a.rows as rows_after from cost a join cost b using (who, view, mode) where a.state = 'after' and b.state = 'before' order by a.who, a.view, a.mode loop
    raise notice '% % %: % buffers, then %; % rows', r.who, r.view, r.mode, r.before, r.after, r.rows_after;
    perform pg_temp.expect(r.rows_before = r.rows_after and r.rows_after > 0, format('%s %s %s answered %s rows and then %s', r.who, r.view, r.mode, r.rows_before, r.rows_after));
    if r.who = 'quiet' and not (r.after <= r.before + 60 and r.after <= 600) then bad := bad || format(E'\n  quiet %s %s: %s buffers before the others were planted, %s after', r.view, r.mode, r.before, r.after); end if;
    -- By name a busy player's 200 rows cost their own probes (the names the cards' view reads are most of it), a fraction of the walk of their 3,000 lines that the views' `all` reads make.
    if r.who = 'busy' and r.mode = 'by' and not (r.after <= 10000 and r.after <= r.before * 2 + 200) then bad := bad || format(E'\n  busy %s by name: %s buffers before, %s after', r.view, r.before, r.after); end if;
  end loop;
  perform pg_temp.expect(bad = '', 'the reads cost more than their lines:' || bad);
end $$;

-- A busy player's newest 200 of each view, as a read of a whole view asks for them (the read 0805 dropped did; log_page asks by name, above): a stated bound for 3,000 lines of the kind. No index stops it early (the order is over all of the caller's stretches), so it
-- reads each line's row in `landed` and what decides or sorts it, by key. Since 0910 the views are security barriers, so what the answer only shows (names, mostly) is looked up for all of the caller's own lines before the cut to 200, where
-- it was looked up for the 200 alone: seven of the bounds were raised for it, to the cost measured then (21,095 to 99,134 buffers) and about a sixth more. It grows with the caller's own lines and no one else's, and nothing in the game asks for this read.
do $$
declare r record; bad text := '';
begin
  for r in select c.view, c.buffers, c.rows, b.most from cost c
      join (values ('my_posts_played_on', 60000), ('my_effects_saved', 25000), ('my_posts_written_on', 35000), ('my_cards_ended', 115000), ('my_caught', 40000), ('my_duels', 66000),
                   ('my_scored_as', 38000), ('my_poll_closes', 15000), ('my_threads_moved', 66000)) b(view, most) on b.view = c.view
      where c.state = 'after' and c.who = 'busy' and c.mode = 'top' order by c.view loop
    raise notice 'a busy player''s newest 200 of %: % buffers (at most %)', r.view, r.buffers, r.most;
    if r.buffers > r.most or r.rows <> 200 then bad := bad || format(E'\n  %s: %s buffers for %s rows, over %s', r.view, r.buffers, r.rows, r.most); end if;
  end loop;
  perform pg_temp.expect((select count(*) from cost where state = 'after' and who = 'busy' and mode = 'top') = 9 and bad = '', 'a busy player''s newest 200 cost more than stated:' || bad);
end $$;

-- A played row of another account on a caught card of the quiet player's (no game writes one): the holder of the caster does not read it, as today's `account = auth.uid()` kept it.
do $$
declare quiet uuid := pg_temp.f('quiet'); was bigint; now_ bigint; k uuid;
begin
  perform tests.become(quiet); select count(*), min(play::text)::uuid into was, k from my_caught; perform tests.unbecome();
  perform set_config('session_replication_role', 'replica', true);
  insert into card_ledger (account, card, kind, act, price) values (pg_temp.f('foe'), 'splat', 'played', k, 1);
  perform set_config('session_replication_role', 'origin', true);
  perform tests.become(quiet); select count(*) into now_ from my_caught; perform tests.unbecome();
  perform pg_temp.expect(was = 3 and now_ = was, format('my_caught answered %s rows, and %s once another account''s played row was there', was, now_));
end $$;
