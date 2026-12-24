-- The day's count of the agency's calls (supabase/migrations/0560_adoption_calls_answered.sql; issue #2592): a call nobody answered is left out, and every other call counts. 0522-agency.acceptance.sql and 0553-agency.sql
-- hold the day's edges and the duty.
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.counted(outcome text, predicate text) returns integer language plpgsql as $$
declare was integer := adoption_calls_today();
begin
  insert into model_calls (duty, provider, model, cost_microdollars, outcome, predicate) values ('adoption', 'fake', 'fake', 0, counted.outcome, counted.predicate);
  return adoption_calls_today() - was;
end $$;

do $$ begin
  perform pg_temp.expect(pg_temp.counted('failed', 'noAnswer') = 0, 'a call nobody answered was counted');
  perform pg_temp.expect(pg_temp.counted('ok', null) = 1, 'an answered call was not counted');
  perform pg_temp.expect(pg_temp.counted('failed', null) = 1, 'a failed call with no reason was not counted');
  perform pg_temp.expect(pg_temp.counted('failed', 'unpriced') = 1, 'a call with no price was not counted');
  perform pg_temp.expect(pg_temp.counted('rejected', 'answerArrived') = 1, 'an answer that broke off was not counted');
  -- An answer that came and was rejected is a call answered, whatever its predicate is named.
  perform pg_temp.expect(pg_temp.counted('rejected', 'noAnswer') = 1, 'a rejected answer was not counted');
  perform pg_temp.expect((select count(*) from model_calls where duty = 'adoption') = 6, 'every call keeps its row');
  perform pg_temp.expect(has_function_privilege('service_role', 'adoption_calls_today()', 'execute')
    and not has_function_privilege('anon', 'adoption_calls_today()', 'execute') and not has_function_privilege('authenticated', 'adoption_calls_today()', 'execute'), 'adoption_calls_today is the service''s alone');
end $$;
