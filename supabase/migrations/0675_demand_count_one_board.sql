-- A move's demand is counted from its own board (#2702, #2576).
--
-- demand_progress() left it to the planner how to find a board's posts since a move landed. Postgres 16 read every board's, built the whole thread list, and only then kept the one board; for a
-- quadrant demand it also read every reaction tally the instance has ever had. Postgres 17 plans it well while the statistics are true. With statistics out of date, either could read every post once for
-- each thread or character. The tick counts each open demand every few minutes, so on a busy instance twelve of them could spend its whole 20 seconds.
--
-- Now each board kind reads in one order, whatever the statistics say:
--   1. the board's threads with an Act since the landing, by threads_board_last_at (last_at is never earlier than any of the thread's posts: acts_take_seq, 0457), and of those the listed ones,
--      each looked up in thread_list by its id;
--   2. those threads' posts since the landing, through acts_public, in one pass over them all;
--   3. for each post its author, then its tallies, by key.
-- `offset 0` keeps the planner from joining them in another order. Two choices are about a planner whose statistics say that every Act is in one thread:
--   - the threads are one array and not a join. Joined, it reads the whole window once for each thread; the array's worst is the window once.
--   - thread_list is asked for one id at a time and not for the board's threads. Asked for the board's, Postgres 17 joins each thread to its opening post by reading every opening post there is.
-- A thread silent since the landing is never looked at, however many the board has.
-- The plan is the generic one, so a count does not plan its query again (about 1,700 pages each time), and jit is off, since compiling costs more than any of these reads.
--
-- demand_contributors() reads the same way, and gets the same change. What either answers does not change. The other kinds' queries are as they were,
-- though the two settings are the whole function's and so apply to them too. Their owner and who may call them are kept.
--
-- What the role reads (0325 let it read a thread's id and board, and nothing else of the row): last_at too, from here on. That covers unlisted threads, which thread_list hides, so when an unlisted thread was
-- last active is now within this role's reach. Any later function it owns must take its listed threads from thread_list, as these two do, and never from threads alone.
-- Latest definitions copied: demand_progress and demand_contributors (0359).
grant select (last_at) on threads to kayfabb_digest;

create or replace function demand_progress(move_act uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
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
        select 1 from (select x.character from acts_public x
              where x.thread = any (array(
                  select h.id from (select w.id from threads w where w.board = (p ->> 'board')::uuid and w.last_at > landed offset 0) h
                  cross join lateral (select 1 from thread_list l where l.id = h.id offset 0) l))
                and x.kind = 'post' and x.created_at > landed offset 0) a
        cross join lateral (select 1 from characters_public y where y.id = a.character and y.staff is null offset 0) c
        limit total) s;
    when 'distinctCharactersOnBoard' then
      total := (p ->> 'count')::integer;
      if total is null or total < 1 then raise exception 'a demand counts at least one' using errcode = '22023'; end if;
      select count(*) into have from (
        select distinct a.character from (select x.character from acts_public x
              where x.thread = any (array(
                  select h.id from (select w.id from threads w where w.board = (p ->> 'board')::uuid and w.last_at > landed offset 0) h
                  cross join lateral (select 1 from thread_list l where l.id = h.id offset 0) l))
                and x.kind = 'post' and x.created_at > landed offset 0) a
        cross join lateral (select 1 from characters_public y where y.id = a.character and y.staff is null offset 0) c
        limit total) s;
    when 'quadrantOnBoard' then
      total := (p ->> 'count')::integer;
      if total is null or total < 1 then raise exception 'a demand counts at least one' using errcode = '22023'; end if;
      select coalesce(sum(t.count), 0)::integer into have
      from (select x.id, x.character from acts_public x
            where x.thread = any (array(
                select h.id from (select w.id from threads w where w.board = (p ->> 'board')::uuid and w.last_at > landed offset 0) h
                cross join lateral (select 1 from thread_list l where l.id = h.id offset 0) l))
              and x.kind = 'post' and x.created_at > landed offset 0) a
      cross join lateral (select 1 from characters_public y where y.id = a.character and y.staff is null offset 0) c
      cross join lateral (select r.kind, r.count from reaction_tallies_open r where r.act = a.id offset 0) t
      where reaction_quadrant(a.id, t.kind) = p ->> 'quadrant';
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
      select count(*) into have from (select 1 from apologies x where x.move_act = demand_progress.move_act and x.state = 'accepted' limit 1) s;
    else
      raise exception 'there is no demand kind "%"', coalesce(demand ->> 'kind', '') using errcode = '22023';
  end case;
  return jsonb_build_object('done', least(have, total), 'of', total, 'met', have >= total);
end $$;

create or replace function demand_contributors(move_act uuid) returns uuid[]
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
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
        select a.character from (select x.id, x.character, x.created_at from acts_public x
              where x.thread = any (array(
                  select h.id from (select w.id from threads w where w.board = (p ->> 'board')::uuid and w.last_at > landed offset 0) h
                  cross join lateral (select 1 from thread_list l where l.id = h.id offset 0) l))
                and x.kind = 'post' and x.created_at > landed offset 0) a
        cross join lateral (select 1 from characters_public y where y.id = a.character and y.staff is null offset 0) c
        order by a.created_at, a.id limit total) s;
    when 'distinctCharactersOnBoard' then
      total := (p ->> 'count')::integer;
      select coalesce(array_agg(f.character), '{}') into who from (
        select a.character, min(a.created_at) as first_at from (select x.character, x.created_at from acts_public x
              where x.thread = any (array(
                  select h.id from (select w.id from threads w where w.board = (p ->> 'board')::uuid and w.last_at > landed offset 0) h
                  cross join lateral (select 1 from thread_list l where l.id = h.id offset 0) l))
                and x.kind = 'post' and x.created_at > landed offset 0) a
        cross join lateral (select 1 from characters_public y where y.id = a.character and y.staff is null offset 0) c
        group by a.character order by min(a.created_at), a.character limit total) f;
    when 'quadrantOnBoard' then
      select coalesce(array_agg(distinct a.character), '{}') into who
      from (select x.id, x.character from acts_public x
            where x.thread = any (array(
                select h.id from (select w.id from threads w where w.board = (p ->> 'board')::uuid and w.last_at > landed offset 0) h
                cross join lateral (select 1 from thread_list l where l.id = h.id offset 0) l))
              and x.kind = 'post' and x.created_at > landed offset 0) a
      cross join lateral (select 1 from characters_public y where y.id = a.character and y.staff is null offset 0) c
      cross join lateral (select r.kind, r.count from reaction_tallies_open r where r.act = a.id offset 0) t
      where reaction_quadrant(a.id, t.kind) = p ->> 'quadrant' and t.count > 0;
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
      where x.move_act = demand_contributors.move_act and x.state = 'accepted' and c.staff is null;
    else
      raise exception 'there is no demand kind "%"', coalesce(demand ->> 'kind', '') using errcode = '22023';
  end case;
  return who;
end $$;
