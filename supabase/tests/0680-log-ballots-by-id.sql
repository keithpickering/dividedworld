-- log_page's ballots and poll closes looked up by id (supabase/migrations/0680_log_ballots_by_id.sql; #2464): the same rows as before, which the copy below of 0555's two steps gives, and a bound on the Acts the page
-- reads. The bound counts rows and looks, never seconds, so it does not move with the machine. What the two lists answer, case by case, is in 0396-poll-reads.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- as they were: the ballots and the poll closes of log_page (0555), as its sources gave them ----
-- my_poll_closes as it was then (0517). 0690 wrote the view again to start at `landed`; these steps over that one are no longer the old ones, and too cheap to tell from the new.
create temp view poll_closes_before as
  select k.id as act, k.target_act_id as poll, p."character", k.created_at
    from acts k
    join acts p on p.id = k.target_act_id and p.kind = 'poll'
    join my_stretches() s on s."character" = p."character"
   where k.kind = 'poll_close' and k.payload ->> 'by' = 'admin' and (k.created_at >= s.from_at and k.created_at < s.until) is true;
grant select on poll_closes_before to authenticated;
create function pg_temp.lists_before(in_before timestamptz) returns jsonb
language plpgsql stable set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
begin
  return (
    with bl as materialized (
      select b.act, b.poll, b."character", b.picks, b.created_at as at, p.payload ->> 'question' as question, (p.payload ->> 'secret')::boolean as secret, p.payload -> 'options' as options,
        coalesce((select jsonb_array_length(o.picks) > 0 from my_ballots o where o.poll = b.poll and o."character" = b."character" and (o.created_at, o.act) < (b.created_at, b.act)
                  order by o.created_at desc, o.act desc limit 1), false) as changed,
        jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) as place
      from my_ballots b join acts_public p on p.id = b.poll join acts_public pp on pp.id = p.target_act_id join threads t on t.id = pp.thread
      where b.created_at <= coalesce(lists_before.in_before, 'infinity'::timestamptz)
      order by b.created_at desc, b.act limit 200
    ), pcl as materialized (
      select k.act, k.poll, k."character", k.created_at as at, p.payload ->> 'question' as question,
        jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) as place
      from poll_closes_before k join acts_public p on p.id = k.poll join acts_public pp on pp.id = p.target_act_id join threads t on t.id = pp.thread
      where k.created_at <= coalesce(lists_before.in_before, 'infinity'::timestamptz)
      order by k.created_at desc, k.act limit 200
    )
    select jsonb_build_object('ballots', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc, x.act) from bl x), '[]'),
      'pollCloses', coalesce((select jsonb_agg(to_jsonb(x) order by x.at desc, x.act) from pcl x), '[]')));
end $$;
-- The page now. A page is 200 lines of every kind together (0690), so the pages are read back until each list has the old one's 200 rows or the log ends, and each list is cut as the old one was.
create function pg_temp.lists_now(in_before timestamptz) returns jsonb language plpgsql stable as $$
declare d jsonb; cur timestamptz := in_before; b jsonb := '[]'; c jsonb := '[]';
begin
  loop
    d := public.log_page(cur);
    b := b || (d -> 'sources' -> 'ballots'); c := c || (d -> 'sources' -> 'pollCloses');
    cur := (d ->> 'before')::timestamptz;
    exit when cur is null or (jsonb_array_length(b) >= 200 and jsonb_array_length(c) >= 200);
  end loop;
  return jsonb_build_object('ballots', coalesce((select jsonb_agg(x.v order by x.n) from jsonb_array_elements(b) with ordinality x(v, n) where x.n <= 200), '[]'),
    'pollCloses', coalesce((select jsonb_agg(x.v order by x.n) from jsonb_array_elements(c) with ordinality x(v, n) where x.n <= 200), '[]'));
end $$;

-- The rows of `acts` read so far in this transaction.
create function pg_temp.acts_read() returns bigint language sql as $$
  select coalesce(sum(seq_tup_read + idx_tup_fetch), 0)::bigint from pg_stat_xact_all_tables where relname = 'acts' $$;

create function pg_temp.poll(who uuid, th uuid, of_post uuid, question text, secret boolean, at timestamptz) returns uuid language sql as $$
  select tests.act(who, 'poll', th, jsonb_build_object('question', question, 'options', '["One", "Two", "Three"]'::jsonb, 'pick', 2, 'secret', secret, 'closes_at', '2099-01-01T00:00:00Z'), of_post, at) $$;

create temp table lg (name text primary key, id uuid not null);
create function pg_temp.f(name text) returns uuid language sql as $$ select id from pg_temp.lg where lg.name = f.name $$;

-- ---- 1. the bound ----
create temp table crowd (n integer primary key, id uuid not null);
-- A player with 30 ballots and 20 closes, in an instance of over 4,000 Acts that are mostly other people's: the page looks up what their rows point at and nothing more, whatever the statistics say.
do $$
declare
  old constant timestamptz := now() - interval '60 days'; xd uuid := tests.account('lb-dee'); d uuid := tests.character(xd, 'Lb Dee', 'alpha', old);
  e uuid := tests.character(tests.account('lb-eve'), 'Lb Eve', 'alpha', old); th uuid := tests.thread('Lb few'); poll uuid; i integer;
begin
  insert into pg_temp.lg values ('dee', xd), ('crowd', tests.thread('Lb crowd'));
  for i in 1 .. 100 loop insert into crowd values (i, tests.character(tests.account('lb-crowd-' || i), 'Lb Crowd ' || i, 'alpha', old)); end loop;
  for i in 1 .. 50 loop
    poll := pg_temp.poll(case when i <= 30 then e else d end, th, tests.post(case when i <= 30 then e else d end, th, 'Few ' || i), 'Few ' || i, false, now() - interval '2 hours');
    if i <= 30 then perform tests.act(d, 'ballot', th, '{"picks": [0]}', poll, now() - interval '1 hour');
    else perform tests.act(null::uuid, 'poll_close', th, '{"by": "admin"}', poll, now() - interval '1 hour'); end if;
  end loop;
end $$;

-- `n` more posts, by a hundred other players' characters in turn (by one alone, the statistics would say each author wrote much of the instance), written with the triggers off: only their number matters here.
create function pg_temp.grow(n integer) returns void language plpgsql as $$
declare top integer := (select coalesce(max(seq), 0) from acts where thread = pg_temp.f('crowd'));
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into acts ("character", kind, thread, payload, seq, created_at)
  select c.id, 'post', pg_temp.f('crowd'), '{"body": "Crowd."}', top + g, now() - interval '3 hours' from generate_series(1, grow.n) g join crowd c on c.n = 1 + g % 100;
  perform set_config('session_replication_role', 'origin', true);
end $$;
create function pg_temp.statistics(state text) returns void language plpgsql as $$
begin
  if state = 'true' then analyze acts;
  else
    delete from pg_statistic where starelid = 'acts'::regclass;
    update pg_class set relpages = 0, reltuples = 0, relallvisible = 0 where oid = 'acts'::regclass;
  end if;
  discard plans;
end $$;
-- What Dee's page reads, and what the old two steps read: rows of `acts`, and Acts looked up through acts_public, which calls conceal_layer for each one it gives (once for the Act, once for its edit).
create function pg_temp.looked() returns bigint language sql volatile as $$ select pg_stat_get_xact_function_calls('conceal_layer(uuid)'::regprocedure) $$;
create function pg_temp.reads(out page bigint, out page_looks bigint, out old_steps bigint, out old_looks bigint) language plpgsql as $$
declare c bigint; l bigint; got jsonb;
begin
  perform tests.become(pg_temp.f('dee'));
  c := pg_temp.acts_read(); l := coalesce(pg_temp.looked(), 0); got := pg_temp.lists_now(null); page := pg_temp.acts_read() - c; page_looks := pg_temp.looked() - l;
  c := pg_temp.acts_read(); l := pg_temp.looked(); perform pg_temp.lists_before(null); old_steps := pg_temp.acts_read() - c; old_looks := pg_temp.looked() - l;
  perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(got -> 'ballots') = 30 and jsonb_array_length(got -> 'pollCloses') = 20, 'Dee''s page lost its rows');
end $$;

select pg_temp.grow(4000);
set local track_functions = 'all';
do $$
declare state text; r record; held bigint := (select count(*) from acts);
begin
  foreach state in array array['missing', 'true'] loop
    perform pg_temp.statistics(state);
    select * into r from pg_temp.reads();
    raise notice '[% statistics] of % Acts: the page read % rows and made % looks, the old steps % rows and % looks', state, held, r.page, r.page_looks, r.old_steps, r.old_looks;
    -- The guard on the bounds: this size tells the old steps from the new.
    perform pg_temp.expect(held > 4000 and r.old_looks > 10 * held and r.old_steps > 20 * held, format('[%s statistics] the old steps made %s looks and read %s rows of %s Acts: this size cannot tell them from the new',
      state, r.old_looks, r.old_steps, held));
    -- A poll and a post for each of the 50 rows, two calls a look: 200, whatever the planner knows.
    perform pg_temp.expect(r.page_looks between 1 and 400, format('[%s statistics] the page made %s looks through acts_public for 30 ballots and 20 closes', state, r.page_looks));
    -- At this size the planner may read the whole small table once for a step (a few of the page's others, and my_poll_closes, do), and never once a row.
    perform pg_temp.expect(r.page <= 10 * held, format('[%s statistics] the page read %s rows of acts, of the %s there are, for 30 ballots and 20 closes', state, r.page, held));
  end loop;
end $$;

-- ---- 1b. a poll's other voters (#2720) ----
-- Three of Dee's polls get 3,000 earlier ballots of the crowd's. Whether Dee's ballot changed an earlier one is asked of Dee's own ballots, so the page reads as much as without them. The old read walked every ballot of the poll
-- in time order for each one: red on it.
do $$
declare state text; before_ bigint; got jsonb; read_ bigint; top integer;
begin
  perform set_config('session_replication_role', 'replica', true);
  select max(seq) into top from acts where thread = (select x.thread from acts x where x.kind = 'poll' and x.payload ->> 'question' = 'Few 1');
  insert into acts ("character", kind, thread, payload, target_act_id, seq, created_at)
  select c.id, 'ballot', p.thread, '{"picks": [1]}', p.id, top + row_number() over (), now() - interval '90 minutes' + g * interval '1 second'
    from (select x.id, x.thread from acts x where x.kind = 'poll' and x.payload ->> 'question' in ('Few 1', 'Few 2', 'Few 3')) p cross join generate_series(1, 30) g cross join crowd c;
  perform set_config('session_replication_role', 'origin', true);
  foreach state in array array['missing', 'true'] loop
    perform pg_temp.statistics(state);
    perform tests.become(pg_temp.f('dee'));
    before_ := pg_temp.acts_read(); got := public.log_page(null) -> 'sources' -> 'ballots'; read_ := pg_temp.acts_read() - before_;
    perform tests.unbecome();
    raise notice '[% statistics] 30 ballots, 3 on polls of 3,000 other ballots: the page read % rows of acts', state, read_;
    perform pg_temp.expect(jsonb_array_length(got) = 30 and not exists (select 1 from jsonb_array_elements(got) x where (x ->> 'changed')::boolean), 'Dee''s page: 30 ballots, none a change');
    -- 50 rows of the log, each with its poll and its post, and what the page reads beside them: 40 for each ballot is well over it, and one walk of one poll is far past it.
    perform pg_temp.expect(read_ <= 40 * 30, format('[%s statistics] the page read %s rows of acts for 30 ballots: it reads the polls'' other voters', state, read_));
  end loop;
end $$;

-- ---- 2. the same rows ----
-- Ann votes in Bea's polls and Bea in Ann's. The 240 polls of each go round eight kinds: plain, secret, on a post under a live author veil, on a hidden post, on an edited post, on a post whose edit is hidden,
-- on a spin's opening, and a poll whose words were removed. Every ballot of a round of 40 has one time, so rows tie at the 200th; so do the closes.
do $$
declare
  xa uuid := tests.account('lb-ann'); xb uuid := tests.account('lb-bea'); xc uuid := tests.account('lb-cat'); adm uuid := tests.account('lb-admin');
  old constant timestamptz := now() - interval '60 days'; base constant timestamptz := now() - interval '20 days';
  a1 uuid := tests.character(xa, 'Lb Ann One', 'alpha', old); a2 uuid := tests.character(xa, 'Lb Ann Two', 'beta', old); b1 uuid := tests.character(xb, 'Lb Bea', 'alpha', old);
  moved uuid := tests.character(xa, 'Lb Moved', 'alpha', old);
  th uuid := tests.thread('Lb thread'); p uuid; e uuid; poll uuid; play uuid; side integer; i integer; author uuid; voter uuid; at timestamptz; s uuid; made jsonb;
begin
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('lbveil', 'Lb Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  insert into pg_temp.lg values ('ann', xa), ('bea', xb), ('cat', xc);
  for side in 0 .. 1 loop
    author := case side when 0 then b1 else a1 end;
    for i in 0 .. 239 loop
      if i % 60 = 0 then discard plans; end if;
      at := base + i * interval '1 minute';
      if i % 8 = 6 then
        made := spin_written(tests.post(case side when 0 then a1 else b1 end, th, 'Origin ' || i, at), author, 'Lb spun ' || side || ' ' || i, 'Discuss.', false, array[]::uuid[], null);
        s := (made -> 'thread' ->> 'id')::uuid;
        select x.id into p from acts x where x.thread = s and x.kind = 'spin';
      else
        s := th; p := tests.post(author, th, 'Post ' || i, at);
      end if;
      if i % 8 = 7 then poll := tests.act(author, 'poll', s, '{"removed": true}', p, at);
      else poll := pg_temp.poll(author, s, p, 'Question ' || side || ' ' || i, i % 8 = 1, at); end if;
      if i % 8 = 2 then
        play := tests.act(case side when 0 then a1 else b1 end, 'card', s, jsonb_build_object('card', 'lbveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1), p, at);
        insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', author, now() + interval '1 day');
      elsif i % 8 = 3 then insert into conduct_decisions (version_act, post, admin, outcome, at) values (p, p, adm, 'hide', at);
      elsif i % 8 in (4, 5) then
        e := tests.act(author, 'edit', s, '{"body": "Edited."}', p, at);
        if i % 8 = 5 then insert into conduct_decisions (version_act, post, admin, outcome, at) values (e, p, adm, 'hide', at); end if;
      end if;
      -- The voter's ballot, its change at the same time (on every third) and its withdrawal and return (on every fifth); rounds of 40 share one time.
      voter := case when side = 1 then b1 when i % 2 = 0 then a1 else a2 end;
      at := base + interval '1 day' + (i / 40) * interval '1 hour';
      perform tests.act(voter, 'ballot', s, jsonb_build_object('picks', jsonb_build_array(i % 3)), poll, at);
      if i % 3 = 0 then perform tests.act(voter, 'ballot', s, '{"picks": [2]}', poll, at); end if;
      if i % 5 = 0 then
        perform tests.act(voter, 'ballot', s, '{"picks": []}', poll, at + interval '1 minute');
        perform tests.act(voter, 'ballot', s, '{"picks": [1]}', poll, at + interval '2 minutes');
      end if;
      -- An admin closes most polls; the author's own close is no row of the list.
      if i % 12 = 11 then perform tests.act(author, 'poll_close', s, '{"by": "author"}', poll, at + interval '3 minutes');
      else perform tests.act(null::uuid, 'poll_close', s, '{"by": "admin"}', poll, at + interval '3 minutes'); end if;
      -- A mask of Ann's that Cat holds from the middle of the rounds: each reads the rows of their own time.
      if side = 0 and i % 4 = 0 then perform tests.act(moved, 'ballot', s, '{"picks": [0]}', poll, at + interval '1 minute'); end if;
    end loop;
  end loop;
  perform set_config('session_replication_role', 'replica', true);
  insert into character_owners ("character", owner, from_at) values (moved, xc, base + interval '1 day 2 hours 30 minutes');
  update characters set owner = xc where id = moved;
  perform set_config('session_replication_role', 'origin', true);
end $$;
-- The copy only has to give the rows here, so the planner may join its view's parts in any order: at the instance's own limit it takes 20 seconds a page on these 2,600 Acts, which is the fault.
alter function pg_temp.lists_before(timestamptz) set join_collapse_limit = 30;
alter function pg_temp.lists_before(timestamptz) set from_collapse_limit = 30;
analyze acts, threads, characters, character_owners, post_veils, post_veil_cover, conduct_decisions;

do $$
declare who text; before timestamptz; was jsonb; is_now jsonb; base constant timestamptz := now() - interval '20 days'; k text; n integer := 0; tied integer := 0; cuts timestamptz[]; cut_ timestamptz;
begin
  -- The first page; and pages from each round's own time (the bound is inclusive) and from inside it, down to the one round left.
  select array[null::timestamptz] || array_agg(base + interval '1 day' + r * interval '1 hour' + x) into cuts
  from generate_series(0, 5) r cross join unnest(array[interval '0', interval '1 minute']) x;
  foreach who in array array['ann', 'bea', 'cat'] loop
    foreach before in array cuts loop
      perform tests.become(pg_temp.f(who));
      was := pg_temp.lists_before(before); is_now := pg_temp.lists_now(before);
      -- What the 201st row would be, were the page longer: a tie with the 200th.
      select max(x.at) into cut_ from (select b.created_at as at from my_ballots b where b.created_at <= coalesce(before, 'infinity') order by b.created_at desc, b.act offset 200 limit 1) x;
      perform tests.unbecome();
      foreach k in array array['ballots', 'pollCloses'] loop
        perform pg_temp.expect(is_now -> k = was -> k, format('%s, %s from %s: %s rows, and it was %s', who, k, before, jsonb_array_length(is_now -> k), jsonb_array_length(was -> k)));
      end loop;
      if jsonb_array_length(was -> 'ballots') = 200 and (was -> 'ballots' -> 199 ->> 'at')::timestamptz = cut_ then tied := tied + 1; end if;
      n := n + jsonb_array_length(was -> 'ballots') + jsonb_array_length(was -> 'pollCloses');
    end loop;
  end loop;
  perform pg_temp.expect(n > 3000 and tied >= 4, format('the comparison held only %s rows and %s pages cut inside a tie', n, tied));
  -- The shapes are really there, on Ann's first page and Bea's closes.
  perform tests.become(pg_temp.f('ann')); was := pg_temp.lists_before(null); perform tests.unbecome();
  perform pg_temp.expect(jsonb_array_length(was -> 'ballots') = 200 and jsonb_array_length(was -> 'pollCloses') = 200
    and (select bool_or((x ->> 'secret')::boolean) and bool_or(x -> 'question' = 'null'::jsonb) and bool_or((x ->> 'changed')::boolean) and bool_or(not (x ->> 'changed')::boolean)
           and bool_or(x -> 'place' ->> 'title' like 'Lb spun%') and bool_or(x -> 'picks' = '[]'::jsonb) from jsonb_array_elements(was -> 'ballots') x), 'Ann''s first page lacks a shape');
  perform pg_temp.expect((select count(*) filter (where v.veil) > 0 and count(*) filter (where v.hid) > 0
      from (select author_veil_covers(p.target_act_id) as veil, exists (select 1 from conduct_decisions d where d.post = p.target_act_id) as hid
            from jsonb_array_elements(was -> 'ballots') x join acts p on p.id = (x ->> 'poll')::uuid) v), 'Ann''s first page holds no veiled or no hidden post');
end $$;
