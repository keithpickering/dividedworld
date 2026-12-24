-- The Pound's two waits, Task 1 (docs/plans/2026-12-23-pound-waits-plan.md): the database holds the `poundWaits` settings row as the instance check does, and
-- screen_settings hands it on.
--
-- Not decided by the Spec, so not asserted: the words and SQLSTATE of a refusal; a wait written as JSON null ({"takeBack": null}); a field inside a wait beside
-- unit and count.

-- Null when the value is taken, else the SQLSTATE and message.
create function pg_temp.writes(v jsonb) returns text language plpgsql as $$
begin
  insert into settings (key, value) values ('poundWaits', v) on conflict (key) do update set value = excluded.value;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.row_() returns jsonb language sql as $$ select value from settings where key = 'poundWaits' $$;

do $$
declare
  v jsonb; why text; good jsonb := '{"takeBack": {"unit": "day", "count": 2}, "giveUp": {"unit": "hour", "count": 30}}';
begin
  delete from settings where key = 'poundWaits';
  if exists (select 1 from screen_settings x where x.settings ? 'poundWaits') then raise exception 'screen_settings has a poundWaits key with no row'; end if;

  -- ---- Taken: no wait, either, both, and each unit at its least and its most ----
  foreach v in array array[
    '{}'::jsonb,
    '{"takeBack": {"unit": "day", "count": 3}}',
    '{"giveUp": {"unit": "week", "count": 2}}',
    good,
    '{"takeBack": {"unit": "hour", "count": 1}, "giveUp": {"unit": "hour", "count": 1000}}',
    '{"takeBack": {"unit": "day", "count": 1}, "giveUp": {"unit": "day", "count": 60}}',
    '{"takeBack": {"unit": "week", "count": 1}, "giveUp": {"unit": "week", "count": 8}}',
    '{"takeBack": {"unit": "week", "count": 8}, "giveUp": {"unit": "hour", "count": 721}}'
  ] loop
    why := pg_temp.writes(v);
    if why is not null then raise exception 'a good poundWaits % was refused: %', v, why; end if;
    if (select x.settings -> 'poundWaits' from screen_settings x) is distinct from v then
      raise exception 'screen_settings does not hold poundWaits as its row does (%): %', v, (select x.settings -> 'poundWaits' from screen_settings x);
    end if;
  end loop;

  -- ---- Refused, with the row left as it was ----
  if pg_temp.writes(good) is not null then raise exception 'the good value was refused'; end if;
  foreach v in array array[
    'null'::jsonb, '5', '"3 days"', 'true', '[]', '[{"unit": "day", "count": 3}]',
    '{"other": {"unit": "day", "count": 3}}',
    '{"takeBack": {"unit": "day", "count": 3}, "wait": 1}',
    '{"takeBack": 3}', '{"giveUp": "7 days"}', '{"takeBack": []}', '{"giveUp": {}}',
    '{"takeBack": {"count": 3}}', '{"takeBack": {"unit": "day"}}',
    '{"takeBack": {"unit": "minute", "count": 30}}', '{"giveUp": {"unit": "month", "count": 1}}', '{"giveUp": {"unit": "year", "count": 1}}',
    '{"takeBack": {"unit": "day", "count": 0}}', '{"giveUp": {"unit": "day", "count": -1}}',
    '{"takeBack": {"unit": "day", "count": 1.5}}', '{"giveUp": {"unit": "day", "count": "7"}}', '{"giveUp": {"unit": "day", "count": null}}',
    '{"takeBack": {"unit": "hour", "count": 1001}}', '{"giveUp": {"unit": "hour", "count": 1440}}',
    '{"takeBack": {"unit": "day", "count": 61}}', '{"giveUp": {"unit": "week", "count": 9}}',
    '{"takeBack": {"unit": "day", "count": 3}, "giveUp": {"unit": "day", "count": 61}}'
  ] loop
    why := pg_temp.writes(v);
    if why is null then raise exception 'a bad poundWaits % was taken', v; end if;
    if pg_temp.row_() is distinct from good then raise exception 'a refused poundWaits % changed the row to %', v, pg_temp.row_(); end if;
  end loop;

  delete from settings where key = 'poundWaits';
  if exists (select 1 from screen_settings x where x.settings ? 'poundWaits') then raise exception 'screen_settings keeps a poundWaits key after its row is gone'; end if;
end $$;
