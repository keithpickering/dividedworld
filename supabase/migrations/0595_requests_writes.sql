-- One press happens once: the claim runs writes alone (docs/plans/2026-12-24-one-press-plan.md, Task 1; issue #2619). act_once and act_once_for keep what the call answered for
-- seven days, and a signed-in player calling act_once by hand could have it keep any read's answer, with a new id each time.
--
--   run_call          copied whole from 0570_requests.sql, with two more refusals, each raised before the function runs, so nothing is kept: a function that is not volatile, and the claim's own
--                     functions, which are volatile and would keep a kept answer again under each new id. The list is here alone; supabase/tests/0570-requests.sql finds the functions in the catalog and fails where this lacks one.

create or replace function run_call(call text, args jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  found_oid oid;
  matches integer;
  given text;
  types text;
  out jsonb;
begin
  if jsonb_typeof(args) is distinct from 'object' then raise exception 'the arguments of a call are an object' using errcode = '22023'; end if;
  if run_call.call in ('act_once', 'act_once_for', 'purge_requests', 'request_answer', 'request_keep', 'request_keep_mine', 'request_look', 'run_call', 'settle_request') then
    raise exception 'the function % is part of the claim, and no press runs it', quote_ident(run_call.call) using errcode = '42809';
  end if;
  select count(*), min(p.oid::bigint)::oid into matches, found_oid
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname = run_call.call and p.prokind = 'f' and not p.proretset
    and not exists (select 1 from jsonb_object_keys(run_call.args) k
                    where not exists (select 1 from unnest(p.proargnames, coalesce(p.proargmodes, array_fill('i'::"char", array[coalesce(cardinality(p.proargnames), 0)]))) a(name, mode)
                                      where a.name = k and a.mode in ('i', 'b')));
  if matches = 0 then raise exception 'there is no function % with those arguments', quote_ident(run_call.call) using errcode = '42883'; end if;
  if matches > 1 then raise exception 'more than one function % takes those arguments', quote_ident(run_call.call) using errcode = '42725'; end if;
  -- Every action's write is volatile, which is what a function is unless it says otherwise. A read has no use for a claim, and its answer, which may be of any length, would be kept for seven days.
  if (select p.provolatile from pg_proc p where p.oid = found_oid) <> 'v' then raise exception 'the function % only reads, and a press is a write', quote_ident(run_call.call) using errcode = '42809'; end if;
  -- The input arguments the call names, each with its type: proargtypes lists the input arguments alone, in the order their names appear.
  select string_agg(format('%I => r.%I', i.name, i.name), ', ' order by i.n), string_agg(format('%I %s', i.name, format_type(i.type, -1)), ', ' order by i.n)
    into given, types
  from (select a.name, a.n, p.proargtypes[(row_number() over (order by a.n))::integer - 1] as type
        from pg_proc p
        cross join lateral unnest(p.proargnames, coalesce(p.proargmodes, array_fill('i'::"char", array[coalesce(cardinality(p.proargnames), 0)]))) with ordinality a(name, mode, n)
        where p.oid = found_oid and a.mode in ('i', 'b')) i
  where run_call.args ? i.name;
  if given is null then
    execute format('select to_jsonb(public.%I())', run_call.call) into out;
  else
    execute format('select to_jsonb(public.%I(%s)) from jsonb_to_record($1) as r(%s)', run_call.call, given, types) into out using run_call.args;
  end if;
  return out;
end $$;
