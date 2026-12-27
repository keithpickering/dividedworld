-- Acceptance tests for docs/plans/2026-12-27-aura-multiplier-plan.md, Task 4: what apply_settlement records and refuses,
-- what the two inputs hand the settlement, and what a player reads. Written from the Spec before the code.
--
-- Not decided by the Spec, so not asserted: the SQLSTATE and words of apply_settlement's refusal.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.ms(t timestamptz) returns bigint language sql as $$ select (extract(epoch from t) * 1000)::bigint $$;
create function pg_temp.apply(ws timestamptz, m text, entries jsonb default '[]') returns text language plpgsql as $$
begin
  return pg_temp.err(format('select apply_settlement(%L, %L, %L%s)', ws, ws + interval '1 day', entries,
    case when m is null then '' else format(', multiplier => %s', m) end));
end $$;
create function pg_temp.row_of(ws timestamptz) returns jsonb language sql as $$ select to_jsonb(s) from settlements s where s.starts_at = ws $$;
create function pg_temp.recorded(ws timestamptz, m numeric, next numeric, what text) returns void language plpgsql as $$
declare s jsonb := pg_temp.row_of(ws);
begin
  if s is null then raise exception '%: no settlement', what; end if;
  if (s ->> 'multiplier')::numeric is distinct from m or (s ->> 'next_multiplier')::numeric is distinct from next then
    raise exception '%: expected multiplier % and next_multiplier %, got %', what, coalesce(m::text, 'null'), coalesce(next::text, 'null'), s;
  end if;
end $$;

do $$
declare
  a uuid := tests.account('ap-a');
  t uuid := tests.thread('Ap');
  old timestamptz := '2001-01-01 00:00:00+00';
  d1 timestamptz := '2002-03-01 00:00:00+00';
  d2 timestamptz := d1 + interval '1 day'; d3 timestamptz := d1 + interval '2 days';
  d4 timestamptz := d1 + interval '3 days'; d5 timestamptz := d1 + interval '4 days';
  mask uuid; who uuid; posts uuid[] := '{}'; entry jsonb; why text; before jsonb;
begin
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');
  mask := tests.character(a, 'Ap Ay', 'alpha', old);
  entry := jsonb_build_array(jsonb_build_object('character', mask, 'player', a, 'amount', 100, 'reason', 'alpha.cheered'));
  for i in 1..10 loop posts := posts || tests.post(mask, t, 'Ten ' || i, d1 + i * interval '1 minute'); end loop;

  -- ---- The first window: none is in force, so it is 1. Ten posts and no reactions set 2. ----
  why := pg_temp.apply(d1, '2', entry);
  if why is null then raise exception 'a multiplier of 2 was applied where 1 is in force'; end if;
  if pg_temp.row_of(d1) is not null or exists (select 1 from ledger) then raise exception 'a refused call wrote something'; end if;
  why := pg_temp.apply(d1, '1');
  if why is not null then raise exception 'the multiplier 1, with none in force, was refused: %', why; end if;
  perform pg_temp.recorded(d1, 1, 2, 'the first window');

  -- ---- The second: 2 is in force. ----
  foreach why in array array['1', '2.5'] loop
    if pg_temp.apply(d2, why, entry) is null then raise exception 'a multiplier of % was applied where 2 is in force', why; end if;
    if pg_temp.row_of(d2) is not null or exists (select 1 from ledger) then raise exception 'a refused call wrote something'; end if;
  end loop;
  -- 40 reactions in this window: 4 / ((40 + 40) / 20) = 1.
  for i in 1..4 loop
    who := tests.account('ap-r' || i);
    insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
    select p, c.id, who, 'up', 1, d2 + interval '1 hour' from unnest(posts) p, (select tests.character(who, 'Ap Reactor ' || i, 'alpha', old) as id) c;
  end loop;
  why := pg_temp.apply(d2, '2', entry);
  if why is not null then raise exception 'the multiplier in force was refused: %', why; end if;
  perform pg_temp.recorded(d2, 2, 1, 'the second window');
  if (select sum(amount) from ledger where character = mask) is distinct from 100 then raise exception 'the entry was not written as sent'; end if;

  -- ---- Already settled: answered as before, and neither column changes, whatever is sent. ----
  before := pg_temp.row_of(d2);
  update settings set value = value || '{"reactionsPerPost": 8}' where key = 'auraMultiplier';
  foreach why in array array['2', '3'] loop
    if (apply_settlement(d2, d3, '[]', multiplier => why::numeric) ->> 'reason') is distinct from 'already settled' then
      raise exception 'a settled window was not answered as settled with %', why;
    end if;
  end loop;
  if pg_temp.row_of(d2) is distinct from before then raise exception 'a settled window changed: % from %', pg_temp.row_of(d2), before; end if;
  update settings set value = value || '{"reactionsPerPost": 4}' where key = 'auraMultiplier';

  -- ---- A call that leaves it out is applied, and records none, though 1 or any other is in force. ----
  why := pg_temp.apply(d3, null);
  if why is not null then raise exception 'a call with no multiplier was refused: %', why; end if;
  perform pg_temp.recorded(d3, null, 1, 'a window counted without one');

  -- ---- With no setting, no next multiplier, and the settlement is applied. ----
  delete from settings where key = 'auraMultiplier';
  why := pg_temp.apply(d4, null);
  if why is not null then raise exception 'a call with no setting was refused: %', why; end if;
  perform pg_temp.recorded(d4, null, null, 'a window with no setting');

  -- With the setting back, a settlement that set none leaves 1 in force.
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');
  if pg_temp.apply(d5, '2') is null then raise exception 'a multiplier of 2 was applied after a settlement that set none'; end if;
  why := pg_temp.apply(d5, '1');
  if why is not null then raise exception '1 was refused after a settlement that set none: %', why; end if;
end $$;

-- ---- The inputs and the reads, over settlements written as they stand. ----
do $$
declare
  a uuid := tests.account('rd-a'); b uuid := tests.account('rd-b');
  old timestamptz := '2001-01-01 00:00:00+00';
  d1 timestamptz := '2020-03-01 00:00:00+00';
  day interval := interval '1 day';
  mask uuid; other uuid; s1 bigint; s2 bigint; input jsonb; doc jsonb; want jsonb; x text; said numeric; who uuid;
begin
  mask := tests.character(a, 'Rd Ay', 'alpha', old);
  other := tests.character(b, 'Rd Bee', 'alpha', old);

  insert into settlements (starts_at, ends_at, season, multiplier, next_multiplier) values (d1, d1 + day, 1, 2, 1.5) returning id into s1;
  insert into settlements (starts_at, ends_at, season) values (d1 + day, d1 + 2 * day, 1) returning id into s2;
  insert into settlements (starts_at, ends_at, season, multiplier, next_multiplier) values (d1 + 2 * day, d1 + 3 * day, 1, 1, 0.5);
  insert into settlements (starts_at, ends_at, season, multiplier, next_multiplier) values (d1 + 3 * day, d1 + 4 * day, 1, 0.5, 3);
  insert into ledger (settlement, account, character, reason, amount) values (s1, a, mask, 'alpha.cheered', 200), (s2, a, mask, 'alpha.cheered', 100), (s1, b, other, 'alpha.cheered', 50);

  -- What the settlements before the open window leave: those with a multiplier that is neither null nor 1, oldest first. The
  -- one of 2002 (2, from the block above) and the two of this block.
  want := jsonb_build_array(
    jsonb_build_object('from', pg_temp.ms('2002-03-02 00:00:00+00'), 'to', pg_temp.ms('2002-03-03 00:00:00+00'), 'multiplier', 2),
    jsonb_build_object('from', pg_temp.ms(d1), 'to', pg_temp.ms(d1 + day), 'multiplier', 2),
    jsonb_build_object('from', pg_temp.ms(d1 + 3 * day), 'to', pg_temp.ms(d1 + 4 * day), 'multiplier', 0.5));

  -- settlement_input: the multiplier in force at its start, and only the settlements that ended by then.
  input := settlement_input(d1 + 4 * day, d1 + 5 * day);
  if (input ->> 'multiplier')::numeric is distinct from 3 then raise exception 'settlement_input''s multiplier: %', input -> 'multiplier'; end if;
  if input -> 'multipliers' is distinct from want then raise exception 'settlement_input''s multipliers: %', input -> 'multipliers'; end if;
  if position('.' in (input -> 'multipliers' -> 0 ->> 'from') || (input -> 'multipliers' -> 0 ->> 'to')) > 0 then raise exception 'the milliseconds are not whole: %', input -> 'multipliers'; end if;
  input := settlement_input(d1 + 3 * day, d1 + 4 * day);
  if (input ->> 'multiplier')::numeric is distinct from 0.5 then raise exception 'an earlier window''s multiplier: %', input -> 'multiplier'; end if;
  if input -> 'multipliers' is distinct from (want - 2) then raise exception 'an earlier window''s multipliers: %', input -> 'multipliers'; end if;

  -- estimate_input: the same two for the open window, which starts where the last one ended.
  input := estimate_input(a, now());
  if (input ->> 'multiplier')::numeric is distinct from 3 then raise exception 'estimate_input''s multiplier: %', input -> 'multiplier'; end if;
  if input -> 'multipliers' is distinct from want then raise exception 'estimate_input''s multipliers: %', input -> 'multipliers'; end if;

  -- my_ledger and log_page(null): each row's settlement's.
  perform tests.become(a);
  select string_agg(coalesce((to_jsonb(l) ->> 'multiplier')::numeric::float8::text, 'null'), ',' order by l.settlement) into x from my_ledger l where l.settlement in (s1, s2);
  if x is distinct from '2,null' then raise exception 'my_ledger''s multipliers: %', x; end if;
  doc := log_page(null);
  select string_agg(coalesce((r ->> 'multiplier')::numeric::float8::text, 'null'), ',' order by (r ->> 'settlement')::bigint) into x
  from jsonb_array_elements(doc -> 'sources' -> 'ledger') r where (r ->> 'settlement')::bigint in (s1, s2);
  if x is distinct from '2,null' then raise exception 'log_page''s multipliers: % in %', x, doc -> 'sources' -> 'ledger'; end if;
  perform tests.unbecome();

  -- boot: the one in force for the open window, the same for every caller.
  foreach who in array array[a, b] loop
    perform tests.become(who);
    said := (boot() ->> 'auraMultiplier')::numeric;
    perform tests.unbecome();
    if said is distinct from 3 then raise exception 'boot''s auraMultiplier for %: %', who, said; end if;
  end loop;

  -- With none in force: a latest settlement that set none, and no setting.
  insert into settlements (starts_at, ends_at, season) values (d1 + 4 * day, d1 + 5 * day, 1);
  delete from settings where key = 'auraMultiplier';
  input := settlement_input(d1 + 5 * day, d1 + 6 * day);
  if input ->> 'multiplier' is not null then raise exception 'settlement_input''s multiplier with none in force: %', input -> 'multiplier'; end if;
  input := estimate_input(a, now());
  if input ->> 'multiplier' is not null then raise exception 'estimate_input''s multiplier with none in force: %', input -> 'multiplier'; end if;
  perform tests.become(a);
  if boot() ->> 'auraMultiplier' is not null then raise exception 'boot''s auraMultiplier with none in force: %', boot() -> 'auraMultiplier'; end if;
  perform tests.unbecome();
end $$;
