-- A move's demand counted from its own board (supabase/migrations/0675_demand_count_one_board.sql; #2702, #2576): the same answers as before, which the copies of 0359's two functions below give, on a world that holds
-- what a count could get wrong, and a bound on the work that holds with true, missing and stale statistics. The bound counts pages, never seconds, so it does not move with the machine. What each demand kind means,
-- case by case, is in 0051-moves.sql, 0126-group-moves.sql, 0167-trophies.sql, 0306-blind-totals.sql and 0307-post-reactions.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- as they were (0359) ----
create function pg_temp.progress_before(move_act uuid) returns jsonb
language plpgsql stable set search_path = public, pg_temp as $$
declare
  landed timestamptz;
  demand jsonb;
  p jsonb;
  total integer;
  have integer;
begin
  select a.created_at, a.payload -> 'demand' into landed, demand from acts_public a where a.id = move_act and a.kind = 'move';
  if not found then raise exception 'there is no such move' using errcode = 'P0002'; end if;
  if demand is null or jsonb_typeof(demand) <> 'object' then return jsonb_build_object('done', 0, 'of', 0, 'met', false); end if;
  p := demand -> 'params';
  case demand ->> 'kind'
    when 'postsOnBoard' then
      total := (p ->> 'count')::integer;
      if total is null or total < 1 then raise exception 'a demand counts at least one' using errcode = '22023'; end if;
      select count(*) into have from (
        select 1 from acts_public a
        join thread_list tl on tl.id = a.thread
        join characters_public c on c.id = a.character
        where a.kind = 'post' and a.created_at > landed and tl.board = (p ->> 'board')::uuid and c.staff is null
        limit total) s;
    when 'distinctCharactersOnBoard' then
      total := (p ->> 'count')::integer;
      if total is null or total < 1 then raise exception 'a demand counts at least one' using errcode = '22023'; end if;
      select count(*) into have from (
        select distinct a.character from acts_public a
        join thread_list tl on tl.id = a.thread
        join characters_public c on c.id = a.character
        where a.kind = 'post' and a.created_at > landed and tl.board = (p ->> 'board')::uuid and c.staff is null
        limit total) s;
    when 'quadrantOnBoard' then
      total := (p ->> 'count')::integer;
      if total is null or total < 1 then raise exception 'a demand counts at least one' using errcode = '22023'; end if;
      select coalesce(sum(t.count), 0)::integer into have
      from acts_public a
      join thread_list tl on tl.id = a.thread
      join characters_public c on c.id = a.character
      join reaction_tallies_open t on t.act = a.id
      where a.kind = 'post' and a.created_at > landed and tl.board = (p ->> 'board')::uuid and c.staff is null and reaction_quadrant(t.act, t.kind) = p ->> 'quadrant';
    when 'characterPostsInThread' then
      total := 1;
      select count(*) into have from (
        select 1 from acts_public a
        where a.kind = 'post' and a.thread = (p ->> 'thread')::uuid and a.character = (p ->> 'character')::uuid and a.created_at > landed
        limit 1) s;
    when 'crossQuote' then
      -- Each of the two quotes the other in a reply made since the landing, and the reply draws `reactions` on its public tally.
      total := 2;
      if (p ->> 'reactions')::integer is null or (p ->> 'reactions')::integer < 1 then raise exception 'a demand counts at least one' using errcode = '22023'; end if;
      select count(*) into have
      from (values ((p ->> 'a')::uuid, (p ->> 'b')::uuid), ((p ->> 'b')::uuid, (p ->> 'a')::uuid)) d (quoter, quoted)
      where exists (
        select 1 from acts_public r
        join acts_public q on q.id = r.target_act_id
        where r.kind = 'post' and r.created_at > landed and r.character = d.quoter and q.kind = 'post' and q.character = d.quoted
          and (select coalesce(sum(t.count), 0) from reaction_tallies_open t where t.act = r.id) >= (p ->> 'reactions')::integer);
    when 'apologyAccepted' then
      -- The move is its own subject: met when one of its apologies has been accepted.
      total := 1;
      select count(*) into have from (select 1 from apologies x where x.move_act = progress_before.move_act and x.state = 'accepted' limit 1) s;
    else
      raise exception 'there is no demand kind "%"', coalesce(demand ->> 'kind', '') using errcode = '22023';
  end case;
  return jsonb_build_object('done', least(have, total), 'of', total, 'met', have >= total);
end $$;
create function pg_temp.credited_before(move_act uuid) returns uuid[]
language plpgsql stable set search_path = public, pg_temp as $$
declare
  landed timestamptz;
  demand jsonb;
  p jsonb;
  total integer;
  who uuid[];
begin
  select a.created_at, a.payload -> 'demand' into landed, demand from acts_public a where a.id = move_act and a.kind = 'move';
  if not found then raise exception 'there is no such move' using errcode = 'P0002'; end if;
  if demand is null or jsonb_typeof(demand) <> 'object' then return '{}'; end if;
  p := demand -> 'params';
  case demand ->> 'kind'
    when 'postsOnBoard' then
      total := (p ->> 'count')::integer;
      select coalesce(array_agg(distinct s.character), '{}') into who from (
        select a.character from acts_public a
        join thread_list tl on tl.id = a.thread
        join characters_public c on c.id = a.character
        where a.kind = 'post' and a.created_at > landed and tl.board = (p ->> 'board')::uuid and c.staff is null
        order by a.created_at, a.id limit total) s;
    when 'distinctCharactersOnBoard' then
      total := (p ->> 'count')::integer;
      select coalesce(array_agg(f.character), '{}') into who from (
        select a.character, min(a.created_at) as first_at from acts_public a
        join thread_list tl on tl.id = a.thread
        join characters_public c on c.id = a.character
        where a.kind = 'post' and a.created_at > landed and tl.board = (p ->> 'board')::uuid and c.staff is null
        group by a.character order by min(a.created_at), a.character limit total) f;
    when 'quadrantOnBoard' then
      select coalesce(array_agg(distinct a.character), '{}') into who
      from acts_public a
      join thread_list tl on tl.id = a.thread
      join characters_public c on c.id = a.character
      join reaction_tallies_open t on t.act = a.id
      where a.kind = 'post' and a.created_at > landed and tl.board = (p ->> 'board')::uuid and c.staff is null and reaction_quadrant(t.act, t.kind) = p ->> 'quadrant' and t.count > 0;
    when 'characterPostsInThread' then
      select coalesce(array_agg(distinct a.character), '{}') into who
      from acts_public a join characters_public c on c.id = a.character
      where a.kind = 'post' and a.thread = (p ->> 'thread')::uuid and a.character = (p ->> 'character')::uuid and a.created_at > landed and c.staff is null;
    when 'crossQuote' then
      select coalesce(array_agg(d.quoter), '{}') into who
      from (values ((p ->> 'a')::uuid, (p ->> 'b')::uuid), ((p ->> 'b')::uuid, (p ->> 'a')::uuid)) d (quoter, quoted)
      join characters_public c on c.id = d.quoter and c.staff is null
      where exists (
        select 1 from acts_public r
        join acts_public q on q.id = r.target_act_id
        where r.kind = 'post' and r.created_at > landed and r.character = d.quoter and q.kind = 'post' and q.character = d.quoted
          and (select coalesce(sum(t.count), 0) from reaction_tallies_open t where t.act = r.id) >= (p ->> 'reactions')::integer);
    when 'apologyAccepted' then
      select coalesce(array_agg(distinct a.character), '{}') into who
      from apologies x join acts_public a on a.id = x.apology_act join characters_public c on c.id = a.character
      where x.move_act = credited_before.move_act and x.state = 'accepted' and c.staff is null;
    else
      raise exception 'there is no demand kind "%"', coalesce(demand ->> 'kind', '') using errcode = '22023';
  end case;
  return who;
end $$;

create function pg_temp.board(slug text) returns uuid language sql stable as $$ select id from boards where slug = board.slug $$;
create function pg_temp.mk(title text, on_slug text) returns uuid language sql as $$ insert into threads (board, title) values (pg_temp.board(on_slug), title) returning id $$;

-- Everything the first part writes is undone before the second measures.
savepoint clean;

-- ---- the cast ----
-- The clock of the first part: every move under test landed at this moment.
create function pg_temp.landing() returns timestamptz language sql stable as $$ select now() - interval '2 days' $$;
create function pg_temp.who(name text) returns uuid language sql stable as $$ select id from characters where name = who.name $$;
create function pg_temp.staff_act(kind text, in_thread uuid, payload jsonb, at timestamptz) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  written := tests.act(pg_temp.who('Dc Boss'), kind, in_thread, payload, null, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return written;
end $$;
-- A move that asks for something, on record at `at`.
create function pg_temp.asks(demand jsonb, at timestamptz default pg_temp.landing()) returns uuid language sql as $$
  select pg_temp.staff_act('move', (select t.id from threads t where t.title = 'Dc Announcements'),
    jsonb_build_object('kind', 'renameBoard', 'body', 'The System has spoken.', 'demand', demand, 'expires_at', at + interval '9 days',
      'params', jsonb_build_object('board', pg_temp.board('dc-home'), 'name', 'Dc Renamed', 'premise', 'The subject of it', 'description', 'About it')), at)
$$;
create function pg_temp.lasts(kind text, params jsonb) returns uuid language sql as $$
  select pg_temp.staff_act('move', (select t.id from threads t where t.title = 'Dc Announcements'), jsonb_build_object('kind', kind, 'params', params, 'body', 'landed'), now() - interval '1 hour')
$$;
create function pg_temp.veiled(post uuid, veil text, ends timestamptz) returns void language plpgsql as $$
declare play uuid;
begin
  play := tests.act(pg_temp.who('Dc Eve'), 'card', (select a.thread from acts a where a.id = post),
    jsonb_build_object('card', 'dc-' || veil, 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', ends), post, pg_temp.landing() + interval '2 hours');
  insert into post_veils (play, post, veil, author, ends_at) select play, post, veil, a.character, ends from acts a where a.id = post;
end $$;

insert into move_kinds (key, structural, shapes_board, lasting) values ('renameBoard', true, false, false), ('moveThread', false, false, true), ('mergeBoard', true, true, true)
on conflict (key) do update set lasting = excluded.lasting;
insert into demand_kinds (key) values ('postsOnBoard'), ('distinctCharactersOnBoard'), ('quadrantOnBoard'), ('characterPostsInThread'), ('crossQuote'), ('apologyAccepted') on conflict do nothing;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values
  ('dc-author', 'Dc Author', 'salty', 'rare', 'cast', '{post}', interval '9 days', 'author', 1), ('dc-totals', 'Dc Totals', 'salty', 'rare', 'cast', '{post}', interval '9 days', 'totals', 1);
insert into boards (slug, name) values ('dc-home', 'Dc Home'), ('dc-away', 'Dc Away'), ('dc-folded', 'Dc Folded'), ('dc-empty', 'Dc Empty');
insert into characters (name, staff, staff_kind, debuted_at) values ('Dc Boss', 'dc-boss', 'persona', now());
insert into characters (name, staff, staff_kind, debuted_at) select 'Dc Nobody', 'dc-nobody', 'anonymous', now() where not exists (select 1 from characters where staff_kind = 'anonymous');
insert into threads (board, title) select id, 'Dc Announcements' from boards where is_system;
do $$
declare n text;
begin
  foreach n in array array['Dc Ann', 'Dc Bea', 'Dc Cat', 'Dc Dan', 'Dc Eve', 'Dc Fay', 'Dc Gus'] loop perform tests.character(tests.account(n), n); end loop;
end $$;

-- ---- the same answers on an awkward world ----
do $$
declare
  l timestamptz := pg_temp.landing();
  ann uuid := pg_temp.who('Dc Ann'); bea uuid := pg_temp.who('Dc Bea'); cat uuid := pg_temp.who('Dc Cat'); dan uuid := pg_temp.who('Dc Dan'); fay uuid := pg_temp.who('Dc Fay'); gus uuid := pg_temp.who('Dc Gus');
  admin uuid := tests.account('dc-admin');
  home uuid := pg_temp.mk('Dc one', 'dc-home'); unlisted uuid := pg_temp.mk('Dc unlisted', 'dc-home'); leaves uuid := pg_temp.mk('Dc leaves', 'dc-home'); quiet uuid := pg_temp.mk('Dc quiet', 'dc-home');
  comes uuid := pg_temp.mk('Dc comes', 'dc-away'); merged uuid := pg_temp.mk('Dc merged', 'dc-folded'); late uuid := pg_temp.mk('Dc late', 'dc-home');
  p uuid; q uuid; mv uuid; b text; k text; quad text; many integer; was jsonb; is_now jsonb; who_was uuid[]; who_now uuid[]; tried integer := 0; met integer := 0; credits integer := 0;
begin
  insert into admins (account) values (admin);
  update threads set created_at = l - interval '9 days' where id in (home, merged);   -- older than the landing, as most threads a move finds are
  -- Around the landing: before it, exactly at it, and a microsecond after it. Only the last counts.
  p := tests.post(ann, home, 'Before.', l - interval '1 minute');           insert into reaction_tallies (act, kind, count) values (p, 'up', 100);
  p := tests.post(gus, home, 'Exactly at it.', l);                          insert into reaction_tallies (act, kind, count) values (p, 'up', 200);
  p := tests.post(ann, home, 'Just after it.', l + interval '1 microsecond'); insert into reaction_tallies (act, kind, count) values (p, 'up', 3), (p, 'wow', 1), (p, 'boo', 2), (p, 'meh', 0);
  q := p;
  perform tests.act(ann, 'edit', home, '{"body": "Edited."}', p, l + interval '1 hour');
  -- A live author veil hides who wrote it, so it is nobody's; one that is over does not. A blind post counts, and its tallies do not.
  p := tests.post(fay, home, 'Under a live veil.', l + interval '1 hour');   insert into reaction_tallies (act, kind, count) values (p, 'up', 400); perform pg_temp.veiled(p, 'author', now() + interval '5 days');
  p := tests.post(bea, home, 'Under a veil that is over.', l + interval '1 hour'); insert into reaction_tallies (act, kind, count) values (p, 'up', 5); perform pg_temp.veiled(p, 'author', now() - interval '1 hour');
  p := tests.post(bea, home, 'Blind.', l + interval '1 hour');              insert into reaction_tallies (act, kind, count) values (p, 'up', 800); perform pg_temp.veiled(p, 'totals', now() + interval '5 days');
  -- Hidden by an admin: its words are hidden and the post still counts.
  p := tests.post(bea, home, 'Hidden.', l + interval '1 hour');             insert into reaction_tallies (act, kind, count) values (p, 'boo', 7);
  insert into conduct_decisions (post, version_act, admin, outcome) values (p, p, admin, 'hide');
  perform pg_temp.expect((select a.hidden from acts_public a where a.id = p), 'the hidden post is not hidden');
  -- A removed character, one another player adopted, and the staff.
  p := tests.post(cat, home, 'Removed since.', l + interval '1 hour');      insert into reaction_tallies (act, kind, count) values (p, 'calm', 11);
  p := tests.post(dan, home, 'Adopted since.', l + interval '1 hour');      insert into reaction_tallies (act, kind, count) values (p, 'meh', 13);
  update characters set retired_at = now() where id = cat;
  update characters set owner = tests.account('dc-adopts') where id = dan;
  p := pg_temp.staff_act('post', home, '{"body": "The Boss posts."}', l + interval '1 hour'); insert into reaction_tallies (act, kind, count) values (p, 'up', 1600);
  -- A thread no list shows, one silent since the landing, one that only came to life after it, one that left the board, one that came to it, and one of a board merged into it.
  perform tests.post(gus, unlisted, 'Unlisted.', l + interval '1 hour');
  insert into unlisted_threads (thread) values (unlisted);
  perform tests.post(gus, quiet, 'Quiet.', l - interval '1 day');
  -- Written out of order: the newest post is not the thread's last.
  perform tests.post(ann, late, 'Later.', l + interval '3 hours'); perform tests.post(gus, late, 'Earlier, written after.', l - interval '3 hours');
  perform tests.post(gus, leaves, 'Leaves.', l + interval '1 hour');
  p := tests.post(eve.id, comes, 'Comes.', l + interval '1 hour') from characters eve where eve.name = 'Dc Eve'; insert into reaction_tallies (act, kind, count) values (p, 'wow', 17);
  perform tests.post(ann, merged, 'Merged.', l + interval '1 hour');
  perform pg_temp.lasts('moveThread', jsonb_build_object('thread', leaves, 'board', pg_temp.board('dc-away')));
  perform pg_temp.lasts('moveThread', jsonb_build_object('thread', comes, 'board', pg_temp.board('dc-home')));
  perform pg_temp.lasts('mergeBoard', jsonb_build_object('board', pg_temp.board('dc-folded'), 'into', pg_temp.board('dc-home')));
  perform rebuild_thread_places();
  perform pg_temp.expect((select count(*) from threads t where (t.id = leaves and t.board = pg_temp.board('dc-away')) or (t.id in (comes, merged) and t.board = pg_temp.board('dc-home'))) = 3, 'the moved threads are not where the moves put them');
  -- Replies that quote each other, one under a veil, for crossQuote.
  p := tests.act(bea, 'post', home, '{"body": "At Ann."}', q, l + interval '2 hours');  insert into reaction_tallies (act, kind, count) values (p, 'up', 2);
  p := tests.act(ann, 'post', home, '{"body": "At Bea."}', p, l + interval '2 hours');  insert into reaction_tallies (act, kind, count) values (p, 'calm', 4);
  p := tests.act(fay, 'post', home, '{"body": "At Ann, veiled."}', q, l + interval '2 hours'); perform pg_temp.veiled(p, 'author', now() + interval '5 days');

  -- By hand, on the board that holds all of it: ann four (one merged in, one in the late thread), bea four, cat, dan and eve one each; gus's are at the landing, before it, unlisted or gone, and fay's are veiled.
  mv := pg_temp.asks(jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', pg_temp.board('dc-home'), 'count', 50)));
  perform pg_temp.expect(demand_progress(mv) = '{"done": 11, "of": 50, "met": false}', 'postsOnBoard is ' || demand_progress(mv)::text);
  mv := pg_temp.asks(jsonb_build_object('kind', 'distinctCharactersOnBoard', 'params', jsonb_build_object('board', pg_temp.board('dc-home'), 'count', 50)));
  perform pg_temp.expect(demand_progress(mv) = '{"done": 5, "of": 50, "met": false}', 'distinctCharactersOnBoard is ' || demand_progress(mv)::text);
  who_now := demand_contributors(mv);
  perform pg_temp.expect((select array_agg(c.name order by c.name) from characters c where c.id = any (who_now)) = array['Dc Ann', 'Dc Bea', 'Dc Cat', 'Dc Dan', 'Dc Eve'], 'the wrong characters are credited');
  mv := pg_temp.asks(jsonb_build_object('kind', 'quadrantOnBoard', 'params', jsonb_build_object('board', pg_temp.board('dc-home'), 'quadrant', 'excitedPositive', 'count', 5000)));
  perform pg_temp.expect(demand_progress(mv) = '{"done": 28, "of": 5000, "met": false}', 'quadrantOnBoard is ' || demand_progress(mv)::text);

  -- What the role that owns both functions reads of a thread: these three columns. It could see when an unlisted thread was last active, so the count must not: one more post there, the newest on the board, changes nothing.
  perform pg_temp.expect((select array_agg(a.attname::text order by a.attname) from pg_attribute a where a.attrelid = 'threads'::regclass and a.attnum > 0 and not a.attisdropped
    and has_column_privilege('kayfabb_digest', 'threads', a.attname, 'select')) = array['board', 'id', 'last_at'], 'kayfabb_digest reads other columns of threads');
  p := tests.post(gus, unlisted, 'Unlisted, just now.', now()); insert into reaction_tallies (act, kind, count) values (p, 'up', 3200);
  perform pg_temp.expect((select t.id from threads t where t.board = pg_temp.board('dc-home') order by t.last_at desc limit 1) = unlisted, 'the unlisted thread is not the board''s newest');
  foreach k in array array['postsOnBoard', 'distinctCharactersOnBoard', 'quadrantOnBoard'] loop
    mv := pg_temp.asks(jsonb_build_object('kind', k, 'params', jsonb_strip_nulls(jsonb_build_object('board', pg_temp.board('dc-home'), 'count', 5000, 'quadrant', case when k = 'quadrantOnBoard' then 'excitedPositive' end))));
    perform pg_temp.expect((demand_progress(mv) ->> 'done')::integer = case k when 'postsOnBoard' then 11 when 'distinctCharactersOnBoard' then 5 else 28 end, format('%s counts an unlisted thread: %s', k, demand_progress(mv)));
    perform pg_temp.expect(gus <> all (demand_contributors(mv)), k || ' credits a post in an unlisted thread');
  end loop;

  -- Every board, kind and quadrant, with counts under, at and over what is there, from three landings: the answer the old functions give.
  foreach b in array array['dc-home', 'dc-away', 'dc-folded', 'dc-empty'] loop
    foreach k in array array['postsOnBoard', 'distinctCharactersOnBoard', 'quadrantOnBoard'] loop
      foreach quad in array case when k = 'quadrantOnBoard' then array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative'] else array['none'] end loop
        foreach many in array array[1, 5, 11, 28, 5000] loop
          foreach mv in array array[pg_temp.asks(jsonb_build_object('kind', k, 'params', jsonb_strip_nulls(jsonb_build_object('board', pg_temp.board(b), 'count', many, 'quadrant', nullif(quad, 'none'))))),
                                    pg_temp.asks(jsonb_build_object('kind', k, 'params', jsonb_strip_nulls(jsonb_build_object('board', pg_temp.board(b), 'count', many, 'quadrant', nullif(quad, 'none')))), l - interval '10 days'),
                                    pg_temp.asks(jsonb_build_object('kind', k, 'params', jsonb_strip_nulls(jsonb_build_object('board', pg_temp.board(b), 'count', many, 'quadrant', nullif(quad, 'none')))), l + interval '90 minutes')] loop
            was := pg_temp.progress_before(mv); is_now := demand_progress(mv);
            perform pg_temp.expect(is_now = was, format('%s of %s on %s (%s): %s, and it was %s', many, k, b, quad, is_now, was));
            who_was := pg_temp.credited_before(mv); who_now := demand_contributors(mv);
            perform pg_temp.expect(who_now = who_was, format('%s of %s on %s (%s) credits %s, and it was %s', many, k, b, quad, who_now, who_was));
            tried := tried + 1; met := met + (was ->> 'met')::boolean::integer; credits := credits + cardinality(who_was);
          end loop;
        end loop;
      end loop;
    end loop;
  end loop;
  perform pg_temp.expect(tried = 360 and met >= 40 and credits > 200, format('the comparison is too one-sided to trust: %s tried, %s met, %s credited', tried, met, credits));

  -- The kinds that name no board, met and not.
  for mv in select pg_temp.asks(jsonb_build_object('kind', 'characterPostsInThread', 'params', jsonb_build_object('character', c, 'thread', t))) from unnest(array[ann, bea, cat, dan, fay, gus]) c, unnest(array[home, unlisted, leaves, comes, quiet]) t
            union all select pg_temp.asks(jsonb_build_object('kind', 'crossQuote', 'params', jsonb_build_object('a', x, 'b', y, 'reactions', r))) from unnest(array[ann, bea]) x, unnest(array[ann, bea, fay]) y, unnest(array[1, 3, 5]) r where x <> y
            union all select pg_temp.asks(jsonb_build_object('kind', 'apologyAccepted', 'params', '{}'::jsonb)) from generate_series(1, 2) loop
    if (select a.payload #>> '{demand,kind}' from acts a where a.id = mv) = 'apologyAccepted' and not exists (select 1 from apologies) then
      insert into apologies (move_act, apology_act, character, state) values (mv, q, ann, 'accepted');
    end if;
    was := pg_temp.progress_before(mv); is_now := demand_progress(mv);
    perform pg_temp.expect(is_now = was, format('%s: %s, and it was %s', (select a.payload -> 'demand' from acts a where a.id = mv), is_now, was));
    perform pg_temp.expect(demand_contributors(mv) = pg_temp.credited_before(mv), format('%s credits others', (select a.payload -> 'demand' from acts a where a.id = mv)));
    tried := tried + 1; met := met + 1000 * (was ->> 'met')::boolean::integer;
  end loop;
  perform pg_temp.expect(tried = 360 + 30 + 12 + 2 and met > 4000, format('the kinds that name no board: %s tried, %s met', tried, met / 1000));
end $$;

-- ---- what it costs ----
rollback to savepoint clean;
-- The pages (8 kB, found in memory or not) one run of `call_sql` touches, its functions' included. Run once first, unmeasured: a first call plans the statements, which reads the catalogs.
create function pg_temp.pages(call_sql text, warm boolean default true) returns bigint language plpgsql as $$
declare plan jsonb;
begin
  if warm then execute call_sql; end if;
  execute 'explain (analyze, buffers, timing off, format json) ' || call_sql into plan;
  return coalesce((plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint, 0) + coalesce((plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint, 0);
end $$;
-- The most pages a count may touch with 250 posts in 50 threads on its board since the landing, whatever the other eleven boards hold. It takes under 5,000 on Postgres 16 and 17. With statistics from a nearly empty
-- instance 17 takes up to 9,000: it reads the small `characters` table whole for each of the 50 threads thread_list is asked about. The old one goes over the bound in every state on 16, and on 17 in all but the true one.
create function pg_temp.most(state text) returns bigint language sql immutable as $$ select case state when 'stale' then 12000 else 6000 end $$;
create temp table dc_chars (n integer primary key, id uuid not null);
create temp table dc_threads (n integer primary key, id uuid not null);
create temp table dc_moves (kind text primary key, move_act uuid not null);
create function pg_temp.measured(state text) returns void language plpgsql as $$
declare m record; f text; now_pages bigint; was_pages bigint;
begin
  discard plans;
  for m in select * from dc_moves where kind <> 'few' order by kind loop
    foreach f in array array['progress', 'contributors'] loop
      now_pages := pg_temp.pages(format('select demand_%s(%L)', f, m.move_act));
      raise notice '% statistics, demand_% of %: % pages', state, f, m.kind, now_pages;
      perform pg_temp.expect(now_pages <= pg_temp.most(state), format('PAGEBOUND with %s statistics demand_%s of %s touches %s pages, and %s is the most', state, f, m.kind, now_pages, pg_temp.most(state)));
      -- The old one must go over the bound here, or the bound proves nothing. The one exception is Postgres 17 with true statistics, whose planner finds the board's posts by itself. With stale statistics its quadrant read is four million pages and ten seconds a time, so that and the credits are left out there.
      continue when state = 'stale' and (m.kind = 'quadrantOnBoard' or f = 'contributors');
      was_pages := pg_temp.pages(format('select pg_temp.%s_before(%L)', case f when 'progress' then 'progress' else 'credited' end, m.move_act), false);
      raise notice '  and it was %', was_pages;
      perform pg_temp.expect(was_pages > pg_temp.most(state) or (state = 'true' and current_setting('server_version_num')::integer >= 170000), format('with %s statistics the old demand_%s of %s touches only %s pages, so the bound proves nothing', state, f, m.kind, was_pages));
    end loop;
  end loop;
end $$;
-- Posts since the landing, `from_n` to `to_n`, across the twelve boards' 600 threads, by twenty characters, in the order they were written, each with two tallies.
create function pg_temp.fill(from_n integer, to_n integer, skip_board integer) returns void language sql as $$
  with p as (
    insert into acts (character, kind, thread, payload, created_at)
    select c.id, 'post', t.id, jsonb_build_object('body', 'p' || i), now() - interval '1 day' + i * interval '1 second'
    from generate_series(from_n, to_n) i join dc_chars c on c.n = i % 20 join dc_threads t on t.n = i % 600 where t.n % 12 is distinct from skip_board order by i returning id)
  insert into reaction_tallies (act, kind, count) select p.id, k, 1 from p cross join unnest(array['up', 'boo']) k
$$;
do $$
declare k text; one uuid; alone uuid; n bigint; was bigint; mv uuid; q record;
begin
  -- The fixture writes thousands of Acts in one transaction; 0455's trigger would add two projections to each, and this measures another cost (the file is rolled back).
  alter table acts disable trigger acts_live_lists;
  -- And a tally's trigger takes an advisory lock for its post, held to the end: six thousand of them would leave the files that run beside this one no room in the server's lock table.
  alter table reaction_tallies disable trigger play_post_draw_tally_insert;
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict do nothing;
  insert into demand_kinds (key) values ('postsOnBoard'), ('distinctCharactersOnBoard'), ('quadrantOnBoard') on conflict do nothing;
  insert into boards (slug, name) select 'dc-b' || i, 'Dc B' || i from generate_series(0, 11) i;

  -- Statistics from a nearly empty instance: one character, one thread and its thirty posts. The planner then expects a thread to hold every Act and `characters` to hold one row. It is the state that cost most (#2576).
  one := tests.character(tests.account('dc-one'), 'Dc One'); alone := pg_temp.mk('Dc alone', 'dc-b0');
  perform tests.post(one, alone, 'Early ' || i, now() - interval '40 days' + i * interval '1 minute') from generate_series(1, 30) i;
  analyze acts; analyze characters; analyze threads; analyze reaction_tallies;

  insert into dc_chars select i, tests.character(tests.account('dc-c' || i), 'Dc C' || i) from generate_series(0, 19) i;
  insert into dc_threads select i, pg_temp.mk('Dc t' || i, 'dc-b' || (i % 12)) from generate_series(0, 599) i;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Dc Boss', 'dc-boss', 'persona', now());
  perform set_config('kayfabb.staff_writer', 'on', true);
  foreach k in array array['postsOnBoard', 'distinctCharactersOnBoard', 'quadrantOnBoard', 'few'] loop
    insert into dc_moves values (k, tests.act((select id from characters where name = 'Dc Boss'), 'move', alone,
      jsonb_build_object('kind', 'renameBoard', 'body', 'The System has spoken.', 'expires_at', now() + interval '9 days',
        'params', jsonb_build_object('board', (select id from boards where slug = 'dc-b3'), 'name', 'Dc Renamed', 'premise', 'The subject of it', 'description', 'About it'),
        'demand', jsonb_build_object('kind', case when k = 'few' then 'postsOnBoard' else k end, 'params', jsonb_strip_nulls(jsonb_build_object('board', (select id from boards where slug = 'dc-b3'), 'count', case when k = 'few' then 5 else 100000 end,
          'quadrant', case when k = 'quadrantOnBoard' then 'excitedPositive' end)))), null, now() - interval '1 day'));
  end loop;
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.fill(1, 3000, null);
  perform pg_temp.expect((select demand_progress(d.move_act) ->> 'done' from dc_moves d where d.kind = 'postsOnBoard') = '250', 'the board does not hold the 250 posts this measures');
  perform pg_temp.measured('stale');

  -- None at all, as after a restore.
  delete from pg_statistic where starelid in ('acts'::regclass, 'characters'::regclass, 'threads'::regclass, 'reaction_tallies'::regclass);
  update pg_class set relpages = 0, reltuples = -1, relallvisible = 0 where oid in ('acts'::regclass, 'characters'::regclass, 'threads'::regclass, 'reaction_tallies'::regclass);
  perform pg_temp.measured('missing');

  analyze acts; analyze characters; analyze threads; analyze reaction_tallies;
  discard plans;

  -- A demand for a few posts stops at them (the `limit`): five of the 250. So small a read also shows whether the call planned its query again, about 1,700 pages, where the generic plan is kept from the first call.
  -- `alter function` has the function compiled afresh, as it is in a new session's first calls: after five calls Postgres may settle on the generic plan by itself.
  alter function demand_progress(uuid) cost 100;
  select pg_temp.pages(format('select demand_progress(%L)', d.move_act)) into n from dc_moves d where d.kind = 'few';
  select pg_temp.pages(format('select demand_progress(%L)', d.move_act)) into was from dc_moves d where d.kind = 'postsOnBoard';
  raise notice 'a count that needs 5 posts: % pages, and all 250: %', n, was;
  perform pg_temp.expect(n < 1200, format('a count that needs 5 posts touches %s pages, and 1200 is the most', n));
  perform pg_temp.expect(n < was / 2, format('a count that needs 5 posts touches %s pages, and one that needs all 250 touches %s', n, was));

  -- What the other boards hold is not read: with five times the posts on the instance, the count on this board costs what it did. On Postgres 16 the old one read them all, which is what fails it with true statistics.
  select d.move_act into mv from dc_moves d where d.kind = 'quadrantOnBoard';
  was := pg_temp.pages(format('select demand_progress(%L)', mv));
  perform pg_temp.fill(3001, 16000, 3);
  analyze acts; analyze characters; analyze threads; analyze reaction_tallies;
  discard plans;
  n := pg_temp.pages(format('select demand_progress(%L)', mv));
  raise notice 'with five times the posts on the instance: % pages, and it was %', n, was;
  perform pg_temp.expect(n < was * 1.2, format('the other boards'' posts are read: %s pages with five times as many on the instance, and it was %s', n, was));
  perform pg_temp.measured('true');

  -- Nor are the board's own quiet threads: with 5,000 more, silent since the landing, each count and each credit costs what it did.
  create temp table dc_quiet as select d.kind, d.move_act, f, pg_temp.pages(format('select demand_%s(%L)', f, d.move_act)) as before from dc_moves d cross join unnest(array['progress', 'contributors']) f where d.kind <> 'few';
  perform pg_temp.mk('Dc quiet ' || i, 'dc-b3') from generate_series(1, 5000) i;
  update threads set created_at = now() - interval '30 days', last_at = now() - interval '30 days' where title like 'Dc quiet %';
  analyze threads;
  discard plans;
  for q in select * from dc_quiet order by kind, f loop
    n := pg_temp.pages(format('select demand_%s(%L)', q.f, q.move_act));
    raise notice 'with 5,000 quiet threads on the board, demand_% of %: % pages, and it was %', q.f, q.kind, n, q.before;
    perform pg_temp.expect(n < q.before * 1.2, format('the board''s quiet threads are read by demand_%s of %s: %s pages with 5,000 of them, and it was %s', q.f, q.kind, n, q.before));
  end loop;
end $$;
