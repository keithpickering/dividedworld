-- character_entrances' returns, the builder's own tests (the re-debut plan, Task 1): through the functions as a page calls them, a character's give_ups are one probe of acts_give_ups, the placements are found
-- through acts_target and each return through acts_entrances, for a busy character among many, and `acts` is never read in sequence; a page of authors never adopted pays one give_up probe each and nothing for
-- placements or returns, within a few buffers an author of the read before this one; the functions are what they should be; and the answer is the same whoever asks, the old owner and the new one too. The
-- acceptance test (0590-re-debut.acceptance.sql) holds the table of what each kind of character answers.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The scans of an index, or the sequential scans of a table, that this transaction has made: what the functions really read, whatever plan they keep.
create function pg_temp.scans(relation text) returns bigint language sql as $$
  select coalesce(pg_stat_get_xact_numscans(relation::regclass), 0)
$$;

create temp sequence re_own_seq;

-- One give_up or placement row, triggers skipped (a database may let only its own functions write them), with a seq of its own far above a thread's.
create function pg_temp.row_of(by_character uuid, kind text, in_thread uuid, payload jsonb, target uuid, at timestamptz) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq)
  values (by_character, kind, in_thread, payload, target, at, 2000000 + nextval('re_own_seq')) returning acts.id into made;
  perform set_config('session_replication_role', 'origin', true);
  return made;
end $$;

create function pg_temp.adopt(c uuid, agency uuid, in_thread uuid, at timestamptz) returns void language plpgsql as $$
declare given uuid;
begin
  given := pg_temp.row_of(c, 'give_up', in_thread, '{}', null, at - interval '1 second');
  perform pg_temp.row_of(agency, 'placement', in_thread, jsonb_build_object('verdict', 'placed', 'line', 'So be it.'), given, at);
end $$;

-- What the function is, and what finds a character's give_ups.
do $$
declare def text;
begin
  select indexdef into def from pg_indexes where schemaname = 'public' and indexname = 'acts_give_ups';
  perform pg_temp.expect(def like '%("character", created_at, id)%' and def like '%kind = ''give_up''%', format('no partial index of the give_ups by character: %s', def));
  perform pg_temp.expect(not (select prosecdef from pg_proc where oid = 'character_entrances(uuid[])'::regprocedure), 'character_entrances is a definer');
  perform pg_temp.expect((select count(*) from pg_proc p where p.oid in ('character_entrances(uuid[])'::regprocedure, 'character_returns(uuid,uuid)'::regprocedure) and p.provolatile = 's'
    and p.proconfig @> array['plan_cache_mode=force_generic_plan', 'jit=off', 'search_path=public, pg_temp']
    and has_function_privilege('authenticated', p.oid, 'execute') and has_function_privilege('service_role', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('public', p.oid, 'execute')) = 2, 'a function is not stable, lost a setting, or has the wrong grants');
end $$;

-- A busy character adopted twice among 300 others adopted once: its answer, the indexes of its read, and the same answer for every caller.
select tests.unbecome();
do $$
declare
  old_owner uuid := tests.account('re-own-old'); new_owner uuid := tests.account('re-own-new'); third uuid := tests.account('re-own-third');
  base timestamptz := now() - interval '20 days';
  busy uuid := tests.character(old_owner, 'ReOwn Busy', 'alpha', now() - interval '30 days');
  t uuid := tests.thread('ReOwn thread'); pound uuid := tests.thread('ReOwn pound');
  agency uuid; other uuid; i integer; j integer; p uuid; first_back uuid; second_back uuid; r record;
  gives bigint; targets bigint; walked bigint; entrances bigint; sequential bigint;
  before jsonb; rows_ jsonb; who uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('ReOwn Agency', 'agency', 'persona', now()) returning characters.id into agency;
  for i in 1..200 loop
    p := tests.post(busy, t, 'Busy ' || i, base + i * interval '1 minute');
    perform tests.act(busy, 'card', t, '{"card": "splat"}', p, base + i * interval '1 minute' + interval '1 second');
    if i = 101 then first_back := p; end if;
    if i = 151 then second_back := p; end if;
  end loop;
  for i in 1..300 loop
    other := tests.character(tests.account('re-own-o-' || i), 'ReOwn Other ' || i, 'alpha', now() - interval '30 days');
    for j in 1..4 loop perform tests.post(other, t, 'Other', base + (i * 5 + j) * interval '1 minute'); end loop;
    perform pg_temp.adopt(other, agency, pound, base + (i * 5 + 2) * interval '1 minute' + interval '30 seconds');
  end loop;
  perform pg_temp.adopt(busy, agency, pound, base + interval '100 minutes' + interval '30 seconds');
  perform pg_temp.adopt(busy, agency, pound, base + interval '150 minutes' + interval '30 seconds');
  analyze acts;
  analyze characters;

  select * into r from character_entrances(array[busy]);
  perform pg_temp.expect(r."returns" = array[first_back, second_back] and not r."returning", format('a busy character adopted twice: %s', r));

  -- What the call reads, on the plan it keeps (the call above planned it): one give_up probe, a placement probe for each of the two give_ups, one acts_entrances probe for the entrance and one for the return after
  -- each adoption, and acts never in sequence.
  gives := pg_temp.scans('acts_give_ups'); targets := pg_temp.scans('acts_target'); entrances := pg_temp.scans('acts_entrances'); sequential := pg_temp.scans('acts');
  walked := pg_stat_get_xact_tuples_returned('acts_target'::regclass);
  perform count(*) from character_entrances(array[busy]);
  perform pg_temp.expect(pg_temp.scans('acts_give_ups') - gives = 1, format('the give_ups are %s probes of acts_give_ups', pg_temp.scans('acts_give_ups') - gives));
  perform pg_temp.expect(pg_temp.scans('acts_target') - targets >= 2, format('the placements are %s probes of acts_target', pg_temp.scans('acts_target') - targets));
  -- Each placement is found by its give_up: the entries read are the two placements (once for each arm of acts_public that looks), never a walk of the index.
  perform pg_temp.expect(pg_stat_get_xact_tuples_returned('acts_target'::regclass) - walked <= 4, format('the placements walk %s entries of acts_target', pg_stat_get_xact_tuples_returned('acts_target'::regclass) - walked));
  perform pg_temp.expect(pg_temp.scans('acts_entrances') - entrances = 3, format('the entrance and the returns are %s probes of acts_entrances', pg_temp.scans('acts_entrances') - entrances));
  perform pg_temp.expect(pg_temp.scans('acts') = sequential, 'acts is read in sequence');

  -- The mask holds: the old owner, the new one and a third player are told the same, before and after the character changes hands.
  for who in select unnest(array[old_owner, new_owner, third]) loop
    perform tests.become(who);
    select jsonb_agg(to_jsonb(e)) into rows_ from character_entrances(array[busy]) e;
    perform tests.unbecome();
    before := coalesce(before, rows_);
    perform pg_temp.expect(rows_ = before, format('a caller is told %s, another %s', rows_, before));
  end loop;
  update characters set owner = new_owner where id = busy;
  for who in select unnest(array[old_owner, new_owner, third]) loop
    perform tests.become(who);
    select jsonb_agg(to_jsonb(e)) into rows_ from character_entrances(array[busy]) e;
    perform tests.unbecome();
    perform pg_temp.expect(rows_ = before, format('after it changed hands a caller is told %s, before %s', rows_, before));
  end loop;
end $$;

-- Adopted twice with nothing posted between: the one post after both is the later adoption's return, once, and the character is returning no more.
select tests.unbecome();
do $$
declare
  c uuid := tests.character(tests.account('re-twice'), 'ReTwice', 'alpha', now() - interval '30 days'); agency uuid := (select x.id from characters x where x.staff = 'agency');
  t uuid := tests.thread('ReTwice thread'); base timestamptz := now() - interval '10 days'; back uuid; r record;
begin
  perform tests.post(c, t, 'Hello.', base);
  perform pg_temp.adopt(c, agency, t, base + interval '1 day');
  perform pg_temp.adopt(c, agency, t, base + interval '2 days');
  back := tests.post(c, t, 'New hands.', base + interval '3 days');
  select * into r from character_entrances(array[c]);
  perform pg_temp.expect(r."returns" = array[back] and not r."returning", format('adopted twice with nothing posted between: %s, wanted the return %s', r, back));
end $$;

-- The read before this one (0491), to measure against.
create function pg_temp.entrances_before(chars uuid[]) returns table ("character" uuid, entrance uuid, entered boolean)
language plpgsql stable security invoker set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
begin
  return query
  select c.id, case when f.kind in ('post', 'spin') then f.id end, c.staff is not null or f.id is not null
    from characters_public c
    left join lateral (select a.id, a.kind from acts_public a
                        where c.staff is null and a."character" = c.id and a.kind in ('post', 'spin', 'unmask', 'announce') and a.created_at <> '-infinity'
                        order by a.created_at, a.id limit 1) f on true
   where c.id = any (chars);
end $$;

-- The buffers a call keeps, by the call's own node, on a second call (the first plans).
create function pg_temp.buffers(fn text, ids uuid[]) returns bigint language plpgsql as $$
declare plan jsonb; i integer;
begin
  for i in 1..2 loop
    execute format('explain (analyze, buffers, format json) select * from %s(%L::uuid[])', fn, ids) into plan;
  end loop;
  return (plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;

-- A hundred authors, none adopted, in an instance where many others were: one give_up probe each, no placement or return probe, and at most three buffers an author over the read before.
select tests.unbecome();
do $$
declare
  ids uuid[] := '{}'; one uuid; i integer; j integer; t uuid := tests.thread('ReCost thread'); base timestamptz := now() - interval '10 days';
  before bigint; after bigint; gives bigint; targets bigint; entrances bigint; who uuid := tests.account('re-cost-reader');
begin
  for i in 1..100 loop
    one := tests.character(tests.account('re-cost-' || i), 'ReCost ' || i, 'alpha', now() - interval '30 days');
    ids := ids || one;
    for j in 1..20 loop perform tests.post(one, t, 'Cost', base + (i * 30 + j) * interval '1 minute'); end loop;
  end loop;
  analyze acts;
  analyze characters;
  perform tests.become(who);
  before := pg_temp.buffers('pg_temp.entrances_before', ids);
  after := pg_temp.buffers('character_entrances', ids);
  perform tests.unbecome();
  raise notice 'a hundred authors never adopted: % buffers before, % now', before, after;
  perform pg_temp.expect(after - before <= 300, format('a hundred authors never adopted cost %s buffers, %s before', after, before));
  -- One give_up probe an author and nothing after it: no placement and no return is looked for.
  gives := pg_temp.scans('acts_give_ups'); targets := pg_temp.scans('acts_target'); entrances := pg_temp.scans('acts_entrances');
  perform count(*) from character_entrances(ids);
  perform pg_temp.expect(pg_temp.scans('acts_give_ups') - gives = 100, format('not one give_up probe an author: %s', pg_temp.scans('acts_give_ups') - gives));
  perform pg_temp.expect(pg_temp.scans('acts_target') = targets, format('a placement probe with no give_up: %s', pg_temp.scans('acts_target') - targets));
  perform pg_temp.expect(pg_temp.scans('acts_entrances') - entrances = 100, format('more than the entrance probe an author: %s', pg_temp.scans('acts_entrances') - entrances));
end $$;
