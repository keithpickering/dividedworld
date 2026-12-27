-- digest_quotes and pool_signals look each quoted post up by its id (supabase/migrations/0665_quoted_posts_by_id.sql; #2703).
--
-- 1. The same answers as before: both are held to copies of their old definitions (0464's and 0600's, below), over a day, a week and an empty window, on a world that holds every kind of Act whose row in the public views is not
--    its own: posts under a live author veil (one that quotes, one that is quoted, a thread's opener), under a totals veil and under an ended veil, hidden posts and one shown again, edited posts, a busy unlisted thread,
--    and characters retired, given up to the Pound and adopted. The fixture is checked to hold each one, and the characters, the edits and the reactions to reach the answers.
-- 2. The cost, in 8 kB pages touched and in rows of `threads` read (never in seconds). Each function stays under a ceiling stated for each post of the window, and touches no more when the instance holds twice the history;
--    and `hot` stops at the threads it lists: it reads at most 20 for its ten (the one unlisted thread is passed over), of a window that has more. Held in four regimes: true statistics and none at all, each with plans made for the window's own times and with generic ones. The regime sets the plans' kind because
--    PL/pgSQL turns to generic plans by itself after five calls, and a reading would hang on how many calls came before it.
-- 3. The poison: on the same meters the old definitions go over, so the ceilings can fail: pool_signals in every regime, digest_quotes with true statistics and plans made for the window, the one place its plan turned.
--
-- With no statistics `hot` finds each author's posts through the window instead of through the thread, so pool_signals has a higher ceiling there; what it reads still grows with the window alone.

create function pg_temp.digest_quotes_before(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  short_cap integer := (setting('digestExcerpts'))::integer;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  with
  w as (
    select p.id, p.thread, p.character, p.target_act_id, p.created_at
    from acts_public p
    where p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
  ),
  quoted as (
    select w.character as q_from, tgt.character as q_to, count(*) as n
    from w join acts_public tgt on tgt.id = w.target_act_id
    where tgt.kind = 'post' and tgt.character is not null and tgt.character <> w.character
    group by w.character, tgt.character
    order by count(*) desc, w.character, tgt.character
    limit short_cap
  )
  select jsonb_build_object('list', coalesce((select jsonb_agg(jsonb_build_object('from', q.q_from, 'to', q.q_to, 'count', q.n) order by q.n desc, q.q_from, q.q_to) from quoted q), '[]'::jsonb),
    'named', coalesce((select jsonb_agg(n.id order by n.id) from (
      select q.q_from as id from quoted q
      union select q.q_to from quoted q
    ) n), '[]'::jsonb)) into result;
  return result;
end $$;
create function pg_temp.pool_signals_before(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  threads_cap integer := (setting('digestThreads'))::integer;
  days integer := coalesce(((setting('pool') ->> 'priorityDays'))::integer, 28);
  boss text := current_boss();
  hours numeric;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'signals cover a window that ends after it starts' using errcode = '22023';
  end if;
  hours := greatest(extract(epoch from (until - since)) / 3600.0, 1.0 / 60);
  with
  -- The window's move_end and move_keep Acts, each with the move's owner when it fell: move_owner (0051) for an end, the latest keep
  -- else the writer; for a keep, the owner before it (the latest earlier keep, else the writer). Read from the public views, as the
  -- role may; supabase/tests/0090-pool-signals.sql checks an end's owner against move_owner itself.
  ev as (
    select e.id as act, e.thread, e.created_at, e.target_act_id as move,
           case when e.kind = 'move_keep' then 'kept' else e.payload ->> 'why' end as how,
           e.payload ->> 'by' as by_whom,
           coalesce(
             (select kc.staff from acts_public k join characters_public kc on kc.id = k.character
               where k.kind = 'move_keep' and k.target_act_id = e.target_act_id
                 and (e.kind = 'move_end' or (k.created_at, k.id) < (e.created_at, e.id))
               order by k.created_at desc, k.id desc limit 1),
             (select mc.staff from acts_public mv join characters_public mc on mc.id = mv.character where mv.id = e.target_act_id and mv.kind = 'move')) as owner,
           (select mc.staff from acts_public mv join characters_public mc on mc.id = mv.character where mv.id = e.target_act_id and mv.kind = 'move') as maker
    from acts_public e
    where e.kind in ('move_end', 'move_keep') and e.created_at >= since and e.created_at < until
  )
  select jsonb_build_object(
    'named', pool_named(since, until),
    'mentioned', pool_mentioned(since, until),
    'quoted', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', q.staff, 'act', q.act, 'thread', q.thread, 'n', q.n) order by q.staff, q.created_at desc, q.act desc), '[]'::jsonb)
      from (
        select tc.staff, w.id as act, w.thread, w.created_at,
               row_number() over (partition by tc.staff order by w.created_at desc, w.id desc) as rn,
               count(*) over (partition by tc.staff) as n
        from acts_public w
        join acts_public tgt on tgt.id = w.target_act_id
        join characters_public tc on tc.id = tgt.character
        where w.kind = 'post' and w.created_at >= since and w.created_at < until and w.character is not null
          and tgt.kind = 'post' and tc.staff is not null and tc.office is distinct from 'developer' and tc.office is distinct from 'anonymous' and tc.office is distinct from 'agency' and w.character <> tgt.character
      ) q where q.rn <= 5),
    'legacy', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', l.owner, 'maker', l.maker, 'move', l.move, 'act', l.act, 'thread', l.thread, 'how', l.how, 'n', l.n) order by l.maker, l.created_at desc, l.act desc), '[]'::jsonb)
      from (
        select v.*, row_number() over (partition by v.maker order by v.created_at desc, v.act desc) as rn, count(*) over (partition by v.maker) as n
        from ev v where v.owner is not null and v.maker is not null and (v.owner is distinct from boss or v.maker is distinct from boss)
      ) l where l.rn <= 5),
    'reversals', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', v.owner, 'move', v.move, 'act', v.act, 'thread', v.thread) order by v.created_at desc, v.act desc), '[]'::jsonb)
      from ev v where v.owner is not distinct from boss and v.owner is not null and v.how = 'reversed' and v.by_whom = 'admin'),
    'handovers', (
      select coalesce(jsonb_agg(jsonb_build_object('season', h.season, 'outgoing', h.outgoing, 'boss', h.boss, 'how', h.how, 'at', h.landed_at,
                                                   'act', arr.id, 'thread', arr.thread) order by h.landed_at, h.season), '[]'::jsonb)
      from season_handovers h left join acts_public arr on arr.id = h.arrival_act where h.landed_at >= since and h.landed_at < until),
    'hot', (
      select coalesce(jsonb_agg(jsonb_build_object('thread', x.thread, 'board', x.board, 'heat', x.heat, 'starter', x.starter,
                                                   'starterStaff', x.starter_staff, 'staffStarted', x.starter_staff is not null,
                                                   'authors', x.authors, 'tops', x.tops, 'boardMaker', null) order by x.posts desc, x.thread), '[]'::jsonb)
      from (
        select tl.id as thread, tl.board, h.posts, round(h.posts / hours, 2) as heat, tl.first_character as starter, sc.staff as starter_staff,
               -- Each of the ten most frequent authors, with `top`: that author's most reacted post in the thread inside the window, the totals the crowd sees (reaction_tallies_open, a post under a live totals veil counts none),
               -- a tie to the newer (created_at, id). The ten are cut first and each top read after, so a hot thread costs ten probes of acts_thread_posts (thread, character, created_at) and the tallies of that author's window posts.
               (select coalesce(jsonb_agg(jsonb_build_object('character', a.character, 'posts', a.n,
                         'top', (select tp.id from acts_public tp left join lateral (select sum(tt.count) as n from reaction_tallies_open tt where tt.act = tp.id) rt on true where tp.thread = tl.id and tp.character = a.character and tp.kind = 'post' and tp.created_at >= since and tp.created_at < until order by coalesce(rt.n, 0) desc, tp.created_at desc, tp.id desc limit 1))
                       order by a.n desc, a.character), '[]'::jsonb)
                from (select p.character, count(*) as n from acts_public p
                      where p.thread = tl.id and p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
                      group by p.character order by n desc, p.character limit 10) a) as authors,
               -- `tops`: the thread's two most reacted posts in the window by two different characters (each character's best, then the two best of those), by the same order.
               -- Cost, accepted: one pass over each hot thread's window posts (at most digestThreads threads) with one tally probe per post, the same order of work as the window scan `hot` already does to count posts, so it grows
               -- with the window's posts and never with the instance's history. It is the full pass, not the ten authors' tops, because the thread's best posts may be any author's.
               (select coalesce(jsonb_agg(jsonb_build_object('act', b.id, 'character', b.character) order by coalesce(b.n, 0) desc, b.created_at desc, b.id desc), '[]'::jsonb)
                from (select * from (select distinct on (tp.character) tp.id, tp.character, tp.created_at, rt.n
                                     from acts_public tp left join lateral (select sum(tt.count) as n from reaction_tallies_open tt where tt.act = tp.id) rt on true
                                     where tp.thread = tl.id and tp.kind = 'post' and tp.character is not null and tp.created_at >= since and tp.created_at < until
                                     order by tp.character, coalesce(rt.n, 0) desc, tp.created_at desc, tp.id desc) best
                      order by coalesce(best.n, 0) desc, best.created_at desc, best.id desc limit 2) b) as tops
        from (
          select p.thread, count(*) as posts from acts_public p
          where p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
          group by p.thread
        ) h
        join thread_list tl on tl.id = h.thread
        left join characters_public sc on sc.id = tl.first_character and sc.office is distinct from 'developer' and sc.office is distinct from 'anonymous' and sc.office is distinct from 'agency'
        order by h.posts desc, tl.id
        limit threads_cap
      ) x),
    'tallies', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', t.staff, 'posts', t.posts, 'reactions', t.reactions) order by t.staff), '[]'::jsonb)
      from (
        select c.staff, count(a.id) as posts, coalesce(sum(r.n), 0)::bigint as reactions
        from characters_public c
        left join acts_public a on a.character = c.id and a.kind in ('post', 'spin') and a.created_at >= until - days * interval '1 day' and a.created_at < until
        left join lateral (select sum(tt.count) as n from reaction_tallies_open tt where tt.act = a.id) r on true
        where c.staff is not null and c.office is distinct from 'developer' and c.office is distinct from 'anonymous' and c.office is distinct from 'agency'
        group by c.staff
      ) t)
  ) into result;
  return result;
end $$;

create function pg_temp.until_at() returns timestamptz language sql stable as $$ select now() + interval '1 hour' $$;

-- ---- the world: 300 characters, 12 personas, and 400 posts a day for 30 days, two fifths of them quoting an earlier one ----
create temp table cast_of (n integer primary key, id uuid not null);
create temp table posts_of (g integer primary key, id uuid not null default gen_random_uuid(), at timestamptz not null, th integer not null, ch integer not null, q integer);
create temp table threads_of (n integer primary key, id uuid not null default gen_random_uuid(), at timestamptz not null);

-- Posts first..last, one every 216 seconds up to until_at() less `back`; threads the same way, one for every 20 posts. Bulk rows, written with the triggers off as a restore writes them.
create function pg_temp.history(first integer, last integer, back interval) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into threads_of (n, at) select n, pg_temp.until_at() - back - (last / 20 - n) * interval '72 minutes' - interval '80 minutes' from generate_series(first / 20 + 1, last / 20) n;
  insert into threads (id, board, origin_board, title, created_at) select t.id, b.id, b.id, 'Qp ' || t.n, t.at from threads_of t, boards b where b.slug = 'general' and t.n between first / 20 + 1 and last / 20;
  insert into posts_of (g, at, th, ch, q)
  select g, pg_temp.until_at() - back - (last - g + 0.5) * interval '216 seconds', greatest(first / 20 + 1, (g - 1) / 20 + 1 - (g * g) % 37),
         case when g % 30 = 0 then 1 + (g / 30) % 12 else 13 + (g * 7919) % 300 end, case when g % 5 < 2 and g > first + 40 then g - 1 - (g * g) % 37 end
  from generate_series(first, last) g;
  insert into acts (id, "character", kind, thread, target_act_id, payload, seq, created_at)
  select p.id, c.id, 'post', t.id, q.id, jsonb_build_object('body', 'Post ' || p.g || case when p.g % 25 = 0 then ' for Qp Mod 3' else '' end), row_number() over (partition by p.th order by p.g), p.at
  from posts_of p join cast_of c on c.n = p.ch join threads_of t on t.n = p.th left join posts_of q on q.g = p.q where p.g between first and last;
  insert into acts ("character", kind, thread, target_act_id, payload, created_at)
  select a."character", 'edit', a.thread, a.id, '{"body": "Edited, says Qp Mod 4"}', a.created_at + interval '1 minute' from acts a join posts_of p on p.id = a.id where p.g between first and last and p.g % 20 = 0;
  insert into reaction_tallies (act, kind, count) select p.id, 'up', 1 + p.g % 4 from posts_of p where p.g between first and last and (p.g % 3 > 0 or p.g % 30 = 0);
  update threads x set next_seq = s.most + 1, replies = s.most - 1, last_at = s.at from (select a.thread, max(a.seq) as most, max(a.created_at) as at from acts a group by a.thread) s where s.thread = x.id and x.title like 'Qp %';
  set local session_replication_role = origin;
end $$;

do $$
declare who uuid; season bigint := (select id from seasons where ends_at is null); mv uuid; th uuid; i integer;
begin
  insert into settings (key, value) values ('digestThreads', '10'), ('digestExcerpts', '8'), ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 4, "successorStumbles": 4, "oldFlame": 3, "homeTurf": 2, "seasonTurn": 5, "hotOnBeat": 2}, "sessions": {"perDay": 2, "minutes": {"least": 20, "most": 60}, "waking": {"from": 8, "to": 23}}, "turns": {"waitHours": 24, "perThread": 3, "perSession": 6}, "charsPerDay": 100000, "readMost": 20000, "chatterCron": "0 9 * * *"}')
    on conflict (key) do update set value = excluded.value;
  for i in 1..12 loop
    insert into characters (name, staff, staff_kind, debuted_at) values ('Qp Mod ' || i, 'qp-mod-' || i, 'persona', '2001-01-01') returning id into who;
    insert into cast_of values (i, who);
  end loop;
  update seasons set boss = 'qp-mod-1' where id = season;
  for i in 1..300 loop insert into cast_of values (12 + i, tests.character(tests.account('qp-' || i), 'Qp ' || i, 'alpha', '2001-01-01')); end loop;
  perform pg_temp.history(1, 12000, interval '0');

  -- Moves of three personas: kept, ended and reversed inside the window, so that `legacy` and `reversals` answer too; and a hand-over with its arrival.
  th := tests.thread('Qp moves');
  set local session_replication_role = replica;
  for i in 1..9 loop
    insert into acts ("character", kind, thread, payload, seq, created_at) values ((select id from cast_of where n = 1 + i % 3), 'move', th, '{"kind": "nameSuccessor", "params": {}, "body": "x"}', i, now() - interval '3 days') returning id into mv;
    if i % 2 = 0 then insert into acts ("character", kind, thread, target_act_id, payload, seq, created_at) values ((select id from cast_of where n = 1 + i % 2), 'move_keep', th, mv, '{}', 100 + i, now() - interval '9 hours'); end if;
    if i > 2 then insert into acts (kind, thread, target_act_id, payload, seq, created_at) values ('move_end', th, mv, jsonb_build_object('why', case when i % 3 = 0 then 'reversed' else 'expired' end, 'by', 'admin'), 200 + i, now() - interval '8 hours'); end if;
  end loop;
  insert into season_handovers (season, outgoing, boss, how, landed_at, arrival_act, cause) values (season, 'qp-mod-2', 'qp-mod-1', 'rotation', now() - interval '2 hours', (select id from posts_of where g = 11980), 'departure');
  set local session_replication_role = origin;
end $$;

-- ---- what a public view shows otherwise than its row ----
create temp table odd (k text primary key, id uuid not null);
do $$
declare
  caster uuid := (select id from cast_of where n = 300); admin uuid := tests.account('qp-admin'); mod3 uuid := (select id from cast_of where n = 3);
  busy uuid; ghost uuid; g uuid; giver uuid; taker uuid; quits uuid; leaves uuid; moves_on uuid; staff_post uuid; plain_post uuid; p uuid; play uuid; stay uuid; got jsonb; i integer;
begin
  insert into admins (account) values (admin);
  if not exists (select 1 from characters where staff_kind = 'anonymous') then insert into characters (name, staff, staff_kind, debuted_at) values ('Qp Anonymous', 'qp-anonymous', 'anonymous', '2001-01-01'); end if;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('qpveil', 'Qp Veil', 'salty', 'rare', 'cast', '{post}', '3 days', 'author', 1);
  staff_post := (select p2.id from posts_of p2 where p2.ch = 3 order by p2.g desc limit 1);
  plain_post := (select p2.id from posts_of p2 where p2.ch = 5 order by p2.g desc limit 1);
  busy := tests.thread('Qp busy');

  -- Characters retired, given up, and adopted by another player: each quotes a staff post, and is quoted.
  giver := tests.account('qp-giver'); taker := tests.account('qp-taker');
  quits := tests.character(giver, 'Qp Quits', 'alpha', '2001-01-01'); leaves := tests.character(giver, 'Qp Leaves', 'alpha', '2001-01-01'); moves_on := tests.character(giver, 'Qp Moves On', 'alpha', '2001-01-01');
  foreach g in array array[quits, leaves, moves_on] loop
    p := tests.act(g, 'post', busy, '{"body": "Quoting Qp Mod 5."}', plain_post, now() - interval '30 minutes');
    for i in 1..3 loop perform tests.act((select id from cast_of where n = 100), 'post', busy, '{"body": "Quoting that."}', p, now() - interval '20 minutes'); end loop;
  end loop;
  perform tests.become(giver); perform give_up(leaves); perform give_up(moves_on); perform tests.unbecome();
  select s.id, s.act into stay, p from pound_stays s where s."character" = moves_on;
  insert into pound_leaves (stay, how, act, at) values (stay, 'adoption', p, now());
  perform move_mask(moves_on, taker, p, now());
  update characters set retired_at = now() where id = quits;
  insert into odd values ('retired', quits), ('given up', leaves), ('adopted', moves_on);

  -- Veils on posts of the window: author veils on the staff's quoted post, on posts that quote (one of them the given-up character's), on a thread's opener, and one that an admin ended; a totals veil on another staff post that drew reactions.
  for i in 1..6 loop
    p := case i when 1 then staff_post when 2 then (select a.id from acts a where a."character" = leaves and a.kind = 'post') when 6 then (select a.id from acts a join posts_of p2 on p2.id = a.id where a.seq = 1 and p2.g > 11700 order by p2.g limit 1)
                when 4 then (select p2.id from posts_of p2 where p2.ch = 4 order by p2.g desc limit 1)
                else (select p2.id from posts_of p2 where p2.q is not null and p2.g > 11700 + 40 * i order by p2.g limit 1) end;
    play := tests.act(caster, 'card', (select a.thread from acts a where a.id = p), '{"card": "qpveil", "message": "", "config": {}, "layer": 1}', p, now() - interval '5 minutes');
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, case when i = 4 then 'totals' else 'author' end, (select a."character" from acts a where a.id = p), now() + interval '1 day');
    if i = 5 then
      perform set_config('kayfabb.card_end_writer', 'on', true);
      insert into acts (kind, thread, target_act_id, payload) values ('card_end', (select a.thread from acts a where a.id = p), play, '{"why": "reversed", "by": "admin"}');
      perform set_config('kayfabb.card_end_writer', '', true);
    end if;
    insert into odd values ('veil ' || i, p);
  end loop;

  -- Hidden posts of the window that quote and are quoted, and one shown again.
  for i in 1..3 loop
    p := (select p2.id from posts_of p2 where p2.q is not null and p2.g > 11650 + 50 * i and exists (select 1 from posts_of r where r.q = p2.g) order by p2.g limit 1);
    insert into conduct_decisions (version_act, post, admin, outcome) values (p, p, admin, case when i = 2 then 'hideUntilEdited' else 'hide' end);
    if i = 3 then insert into conduct_decisions (version_act, post, admin, outcome) values (p, p, admin, 'unhide'); end if;
    insert into odd values ('hidden ' || i, p);
  end loop;

  -- The window's busiest thread, unlisted, which `hot` must pass over.
  ghost := tests.thread('Qp unlisted');
  for i in 1..40 loop perform tests.act((select id from cast_of where n = 20 + i), 'post', ghost, '{"body": "Unlisted."}', case when i % 4 = 0 then staff_post end, now() - interval '10 minutes'); end loop;
  insert into unlisted_threads values (ghost);
  insert into odd values ('unlisted', ghost), ('busy', busy), ('staff post', staff_post);
end $$;
create temp table shape as select count(*) as posts from acts where kind = 'post' and created_at >= pg_temp.until_at() - interval '1 day' and created_at < pg_temp.until_at();

-- ---- the regimes ----
create function pg_temp.regime(which text) returns void language plpgsql as $$
begin
  perform set_config('plan_cache_mode', case when which like '%, generic plans' then 'force_generic_plan' else 'force_custom_plan' end, true);
  if which like 'true%' then
    analyze acts; analyze threads; analyze characters; analyze reaction_tallies; analyze post_veils; analyze post_veil_cover; analyze conduct_decisions; analyze unlisted_threads; analyze season_handovers; analyze staff_offices; analyze card_write_refunds;
  else
    -- As a database nothing has analyzed: no column statistics, and no row count.
    delete from pg_statistic s using pg_class c where c.oid = s.starelid and c.relnamespace = 'public'::regnamespace;
    update pg_class set relpages = 0, reltuples = -1 where relnamespace = 'public'::regnamespace and relkind in ('r', 'i');
  end if;
  discard plans;
end $$;
select pg_temp.regime('true');

do $$
declare anonymous uuid := (select id from characters where staff_kind = 'anonymous'); d jsonb := pool_signals(pg_temp.until_at() - interval '1 day', pg_temp.until_at());
  q jsonb := digest_quotes(pg_temp.until_at() - interval '1 day', pg_temp.until_at()); k text;
begin
  -- The fixture holds what it says, as the views show it.
  if (select count(*) from odd o join acts_public a on a.id = o.id where o.k in ('veil 1', 'veil 2', 'veil 3', 'veil 6') and a."character" = anonymous) is distinct from 4 then raise exception 'the author veils do not cover their posts'; end if;
  if (select count(*) from odd o join acts_public a on a.id = o.id where o.k in ('veil 4', 'veil 5') and a."character" <> anonymous) is distinct from 2 then raise exception 'a totals veil or an ended veil hides an author'; end if;
  if (select array_agg(a.hidden order by o.k) from odd o join acts_public a on a.id = o.id where o.k like 'hidden %') is distinct from array[true, true, false] then raise exception 'the hidden posts are not hidden'; end if;
  if exists (select 1 from thread_list l join odd o on o.id = l.id and o.k = 'unlisted') then raise exception 'the unlisted thread is listed'; end if;
  if (select h.thread from (select a.thread, count(*) as n from acts a where a.kind = 'post' and a.created_at >= pg_temp.until_at() - interval '1 day' group by a.thread order by n desc limit 1) h) is distinct from (select id from odd where odd.k = 'unlisted') then raise exception 'the unlisted thread is not the busiest'; end if;
  if (select c.owner from characters c join odd o on o.id = c.id and o.k = 'adopted') is not distinct from (select c.owner from characters c join odd o on o.id = c.id and o.k = 'given up') then raise exception 'the adopted character has its old player'; end if;
  if not exists (select 1 from characters c join odd o on o.id = c.id and o.k = 'retired' where c.retired_at is not null) or not waiting((select id from odd where odd.k = 'given up')) then raise exception 'no character is retired, or none is in the Pound'; end if;
  if not exists (select 1 from reaction_tallies t join odd o on o.id = t.act and o.k = 'veil 4') or exists (select 1 from reaction_tallies_open t join odd o on o.id = t.act and o.k = 'veil 4') then raise exception 'the totals veil hides no reactions'; end if;
  -- And they reach the answers: the retired and the adopted character by name in the digest's quotes, the given-up one's veiled post as the stand-in's; all three posts as quotes of the staff; and an edit's words as a naming.
  foreach k in array array[(select id from odd where odd.k = 'retired'), (select id from odd where odd.k = 'adopted'), anonymous]::text[] loop
    if not q -> 'named' ? k then raise exception 'the digest''s quotes do not name %: %', k, q -> 'named'; end if;
  end loop;
  if (select count(*) from acts a join odd o on o.id = a."character" and o.k in ('retired', 'given up', 'adopted') join jsonb_array_elements(d -> 'quoted') x on x ->> 'act' = a.id::text) is distinct from 3 then raise exception 'pool_signals'' quoted lacks one of the three: %', d -> 'quoted'; end if;
  if not d -> 'named' @> '[{"staff": "qp-mod-4"}]' then raise exception 'no edited post names anyone'; end if;
  if not exists (select 1 from jsonb_array_elements(d -> 'tallies') x where (x ->> 'reactions')::integer > 0) then raise exception 'no staff post drew a reaction'; end if;
  -- And every part answers something, so that no comparison below is of two empty lists.
  foreach k in array array['named', 'quoted', 'legacy', 'reversals', 'handovers', 'hot', 'tallies'] loop
    if jsonb_array_length(d -> k) = 0 then raise exception 'pool_signals'' % is empty on this world', k; end if;
  end loop;
end $$;

-- ---- the meters ----
-- The pages a call touches, whether they were in memory or not. The first call plans it and fills the caches; the second is measured.
create function pg_temp.pages(fn text) returns bigint language plpgsql as $$
declare stmt text := format('select %s(%L, %L)', fn, pg_temp.until_at() - interval '1 day', pg_temp.until_at()); plan json;
begin
  execute stmt;
  execute 'explain (analyze, buffers, timing off, format json) ' || stmt into plan;
  return (plan #>> '{0,Plan,Shared Hit Blocks}')::bigint + (plan #>> '{0,Plan,Shared Read Blocks}')::bigint;
end $$;
-- The rows of `threads` a call reads, by scan or by key.
create function pg_temp.threads_read(fn text) returns bigint language plpgsql as $$
declare before bigint; after bigint;
begin
  select entries + fetched into before from tests.xstats() where rel = 'threads';
  execute format('select %s(%L, %L)', fn, pg_temp.until_at() - interval '1 day', pg_temp.until_at());
  select entries + fetched into after from tests.xstats() where rel = 'threads';
  return after - before;
end $$;

create temp table measured (size text, regime text, fn text, pages bigint, threads bigint, primary key (size, regime, fn));
create function pg_temp.measure(of_size text) returns void language plpgsql as $$
declare r text; f text; w interval; since timestamptz; upto timestamptz := pg_temp.until_at(); a jsonb; b jsonb; k text;
begin
  foreach r in array array['true', 'true, generic plans', 'none', 'none, generic plans'] loop
    perform pg_temp.regime(r);
    -- 1. The same answers, over a day, a week and a window that holds nothing. Once with each kind of statistics: a generic plan and a longer history change what is read, and `measured` below holds that.
    foreach w in array case when of_size = 'one' and r in ('true', 'none') then array[interval '1 day', interval '7 days', interval '0'] else '{}' end loop
      since := case when w = interval '0' then upto + interval '1 day' else upto - w end;
      a := digest_quotes(since, greatest(upto, since + interval '1 day')); b := pg_temp.digest_quotes_before(since, greatest(upto, since + interval '1 day'));
      if a is distinct from b then raise exception 'digest_quotes over % (% history, % statistics) answers % and answered %', w, of_size, r, a, b; end if;
      if (jsonb_array_length(a -> 'list') = 0) <> (w = interval '0') then raise exception 'digest_quotes over % listed % pairs', w, jsonb_array_length(a -> 'list'); end if;
      a := pool_signals(since, greatest(upto, since + interval '1 day')); b := pg_temp.pool_signals_before(since, greatest(upto, since + interval '1 day'));
      if a is distinct from b then
        select string_agg(x.key, ', ') into k from jsonb_each(b) x where a -> x.key is distinct from x.value;
        raise exception 'pool_signals over % (% history, % statistics) answers its % otherwise than before', w, of_size, r, k;
      end if;
    end loop;
    foreach f in array array['digest_quotes', 'pool_signals'] || case when of_size = 'one' then array['pg_temp.digest_quotes_before', 'pg_temp.pool_signals_before'] else '{}' end loop
      insert into measured values (of_size, r, f, pg_temp.pages(f), pg_temp.threads_read(f));
    end loop;
  end loop;
end $$;

select pg_temp.measure('one');
select pg_temp.history(12001, 24000, interval '60 days');
select pg_temp.measure('twice the');

-- The ceiling, in pages for each post of the window. Measured on Postgres 16, over both histories: digest_quotes 10 to 20, pool_signals 52 to 80 with statistics and 153 to 190 without; the old ones 117 to 141, and 194 to 321 and 302 to 327.
create function pg_temp.ceiling_of(fn text, regime text) returns bigint language sql as $$
  select (case when fn like '%digest_quotes%' then 35 when regime like 'true%' then 110 else 240 end) * (select posts from shape)
$$;

do $$
declare m record; line text := ''; most bigint := (select count(distinct a.thread) from acts a where a.kind = 'post' and a.created_at >= pg_temp.until_at() - interval '1 day' and a.created_at < pg_temp.until_at());
begin
  for m in select * from measured order by fn, size, regime loop line := line || format(E'\n  %s, %s history, statistics %s: %s pages, %s threads', m.fn, m.size, m.regime, m.pages, m.threads); end loop;
  raise notice 'over a window of % posts in % threads:%', (select posts from shape), most, line;

  if most < 40 then raise exception 'the window has % threads: too few to tell a read that stops at ten', most; end if;

  -- 2. The ceilings, and twice the history touches no more (a quarter is left for an index one level deeper and a plan that differs a little).
  for m in select * from measured where fn in ('digest_quotes', 'pool_signals') loop
    if m.pages > pg_temp.ceiling_of(m.fn, m.regime) then raise exception 'PAGES % with % history and statistics % touched % pages, over its ceiling of %', m.fn, m.size, m.regime, m.pages, pg_temp.ceiling_of(m.fn, m.regime); end if;
    if m.threads > 20 then raise exception 'THREADS % with % history and statistics % read % threads of a window that has %, to list ten', m.fn, m.size, m.regime, m.threads, most; end if;
  end loop;
  for m in select a.fn, a.regime, a.pages as once, b.pages as twice from measured a join measured b using (fn, regime) where a.size = 'one' and b.size = 'twice the' and a.fn in ('digest_quotes', 'pool_signals') loop
    if m.twice > m.once * 1.25 then raise exception 'PAGES % with statistics % touched % pages, and % with twice the history', m.fn, m.regime, m.once, m.twice; end if;
  end loop;

  -- 3. The poison. pool_signals' old definition is over both in every regime. digest_quotes' old plan turned only where the planner knew how large the window is: with no statistics or a generic plan it guesses one too small
  -- to join whole.
  for m in select * from measured where size = 'one' and (fn = 'pg_temp.pool_signals_before' or (fn = 'pg_temp.digest_quotes_before' and regime = 'true')) loop
    if m.pages <= pg_temp.ceiling_of(m.fn, m.regime) then raise exception 'the old % with statistics % touched % pages, inside the ceiling of %: the ceiling cannot fail', m.fn, m.regime, m.pages, pg_temp.ceiling_of(m.fn, m.regime); end if;
    if m.fn = 'pg_temp.pool_signals_before' and m.threads <= most then raise exception 'the old pool_signals with statistics % read % threads of a window that has %: the bound cannot fail', m.regime, m.threads, most; end if;
  end loop;
end $$;
