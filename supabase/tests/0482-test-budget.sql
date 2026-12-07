-- The calibrated time budget's self-test (tests.budget_scaled and tests.test_budget in supabase/tests/setup/fixtures.sql; docs/plans/2026-12-06-deterministic-e2e-design.md, section 4).
-- The formula is `nominal * max(1, reference / nominal reference)`, with a tripwire past 2.5. Four cases drive it: a reference equal to its nominal time gives the nominal budget; half of it (a faster runner)
-- gives the nominal budget still (the floor); twice gives twice; 2.6 times raises a message beginning TRIPWIRE (the cap). Each poison is a formula with one of those taken out, run through the same cases to see
-- which it fails: no floor must fail the half case, no cap the 2.6 case, and nothing else. A check never red is not known to work.
-- tests.test_budget itself is tried against references that no runner can be near: one nominal hour (the floor, whatever the clock read) and one nominal microsecond (past the cap, whatever the clock read).
create function pg_temp.no_floor(nominal interval, ref_nominal interval, ref_measured interval) returns interval language plpgsql as $$
declare slow numeric := extract(epoch from ref_measured) / extract(epoch from ref_nominal);
begin
  if slow > 2.5 then raise exception 'TRIPWIRE: too slow'; end if;
  return nominal * slow;
end $$;
create function pg_temp.no_cap(nominal interval, ref_nominal interval, ref_measured interval) returns interval language plpgsql as $$
begin
  return nominal * greatest(1, extract(epoch from ref_measured) / extract(epoch from ref_nominal));
end $$;

-- The cases a formula must hold, as the names of the ones it fails.
create function pg_temp.fails(formula text) returns text[] language plpgsql as $$
declare nominal constant interval := interval '8 milliseconds'; ref constant interval := interval '100 milliseconds'; out text[] := '{}'; got interval; msg text;
begin
  execute format('select %s($1, $2, $3)', formula) into got using nominal, ref, ref;
  if got is distinct from nominal then out := array_append(out, 'equal reference gives the nominal budget'::text); end if;
  execute format('select %s($1, $2, $3)', formula) into got using nominal, ref, ref / 2;
  if got is distinct from nominal then out := array_append(out, 'half the reference gives the nominal budget (the floor)'::text); end if;
  execute format('select %s($1, $2, $3)', formula) into got using nominal, ref, ref * 2;
  if got is distinct from nominal * 2 then out := array_append(out, 'twice the reference gives twice the budget'::text); end if;
  begin
    execute format('select %s($1, $2, $3)', formula) into got using nominal, ref, ref * 2.6;
    out := array_append(out, '2.6 times the reference raises a TRIPWIRE'::text);
  exception when others then
    get stacked diagnostics msg = message_text;
    if msg not like 'TRIPWIRE:%' then out := array_append(out, '2.6 times the reference raises a TRIPWIRE'::text); end if;
  end;
  return out;
end $$;

do $$
declare got interval; msg text;
begin
  -- the real formula holds every case
  if pg_temp.fails('tests.budget_scaled') <> '{}' then raise exception 'budget_scaled fails %', pg_temp.fails('tests.budget_scaled'); end if;
  -- the exact cap is scaled, and just past it is not
  if tests.budget_scaled(interval '8 milliseconds', interval '100 milliseconds', interval '250 milliseconds') is distinct from interval '20 milliseconds' then raise exception 'the cap itself is not scaled'; end if;
  begin
    perform tests.budget_scaled(interval '8 milliseconds', interval '100 milliseconds', interval '251 milliseconds');
    raise exception 'past the cap did not raise';
  exception when others then
    get stacked diagnostics msg = message_text;
    if msg not like 'TRIPWIRE:%too slow to judge%' then raise exception 'past the cap raised %, not a TRIPWIRE that says so', msg; end if;
  end;
  -- figures that cannot be a budget are refused
  begin
    perform tests.budget_scaled(interval '0', interval '100 milliseconds', interval '100 milliseconds');
    raise exception 'a zero budget did not raise';
  exception when others then
    get stacked diagnostics msg = message_text;
    if msg not like 'a budget needs positive figures%' then raise exception 'a zero budget raised %', msg; end if;
  end;

  -- the poisons are each red where they should be
  if pg_temp.fails('pg_temp.no_floor') is distinct from array['half the reference gives the nominal budget (the floor)'] then
    raise exception 'a formula with no floor fails %, not the half case alone', pg_temp.fails('pg_temp.no_floor');
  end if;
  if pg_temp.fails('pg_temp.no_cap') is distinct from array['2.6 times the reference raises a TRIPWIRE'] then
    raise exception 'a formula with no cap fails %, not the 2.6 case alone', pg_temp.fails('pg_temp.no_cap');
  end if;

  -- tests.test_budget: the reference's nominal time is an hour (the runner is faster than that whatever it is), so the budget is the nominal one
  got := tests.test_budget(interval '250 milliseconds', interval '1 hour');
  if got is distinct from interval '250 milliseconds' then raise exception 'test_budget against a nominal hour gave %, not the nominal budget', got; end if;
  -- and a microsecond (no runner does the reference in that), so it is a TRIPWIRE
  begin
    perform tests.test_budget(interval '250 milliseconds', interval '1 microsecond');
    raise exception 'test_budget against a nominal microsecond did not raise';
  exception when others then
    get stacked diagnostics msg = message_text;
    if msg not like 'TRIPWIRE:%' then raise exception 'test_budget against a nominal microsecond raised %, not a TRIPWIRE', msg; end if;
  end;
end $$;
