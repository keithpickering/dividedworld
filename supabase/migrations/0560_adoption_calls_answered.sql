-- The Pound's day of calls leaves out a call nobody answered (issue #2592; the owner's answer of 2026-12-24 is in PR #2601, under Design questions). `pound.rulingsPerDay` is the most rulings the agency asks for in a UTC day. The staff run comes every few
-- minutes and spends a call on each run of an outage, so an outage of under two hours used the day up, and no file was ruled on until midnight even with the provider back.
--
--   adoption_calls_today (0553)  copied whole, with one condition added: a `failed` row whose predicate is `noAnswer` is not counted. The model layer (supabase/functions/_shared/models/index.ts) writes it on a call that
--                                could not be reached, timed out or found the provider overloaded. supabase/tests/e2e/0052-adoption-calls-count.ts runs the two together.
--
-- Still counted: an answer that could not be used, one that broke off partway (it may be billed), a refusal, and a failed row with any other predicate or none, as every row written before this is.
-- The ledger itself is unchanged: every call keeps its row. An outage's calls are bounded by the runs, one a run (supabase/functions/staff/adoption.ts).
-- Locks: none. Grants: kept, the service's alone. Masks: a count the service reads, and no player.
create or replace function adoption_calls_today() returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::integer from model_calls m where m.duty = 'adoption' and m.at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
    and not (m.outcome = 'failed' and m.predicate is not distinct from 'noAnswer')
$$;
