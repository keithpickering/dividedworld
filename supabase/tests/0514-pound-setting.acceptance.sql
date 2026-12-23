-- The Pound, Task 1 (docs/plans/2026-12-21-the-pound-plan.md): the database holds the `pound` settings group as the instance check does. The group is written to the
-- settings table, whose trigger (settings_held) is the database's check. Every refusal is a check_violation that leaves the row as it was.
--
-- Not decided by the Spec, so not asserted: the words of a refusal; what a missing `pound` row means here (Task 8 gives the defaults); relations between the five numbers.

create function pg_temp.good(patch jsonb default '{}') returns jsonb language sql as $$
  select '{"letterPrice": 50, "fileHours": 24, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}'::jsonb || patch $$;
-- Null when the value is taken, else the SQLSTATE and message.
create function pg_temp.writes(v jsonb) returns text language plpgsql as $$
begin
  insert into settings (key, value) values ('pound', v) on conflict (key) do update set value = excluded.value;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
  bounds jsonb := '{"letterPrice": [1, 10000], "fileHours": [1, 720], "staleHours": [1, 720], "lettersMost": [2, 20], "rulingsPerDay": [0, 1000]}';
  k text; lo integer; hi integer; v jsonb; why text;
begin
  why := pg_temp.writes(pg_temp.good());
  if why is not null then raise exception 'a good pound group was refused: %', why; end if;

  -- Each field at its bounds is taken, and one past each is refused.
  for k, lo, hi in select key, (value ->> 0)::integer, (value ->> 1)::integer from jsonb_each(bounds) order by key loop
    foreach v in array array[to_jsonb(lo), to_jsonb(hi)] loop
      why := pg_temp.writes(pg_temp.good(jsonb_build_object(k, v)));
      if why is not null then raise exception '% = % was refused: %', k, v, why; end if;
    end loop;
    foreach v in array array[to_jsonb(lo - 1), to_jsonb(hi + 1), to_jsonb(lo + 0.5), to_jsonb(lo::text), 'null'::jsonb, 'true'::jsonb] loop
      why := pg_temp.writes(pg_temp.good(jsonb_build_object(k, v)));
      if why is null or why not like '23514 %' then raise exception '% = % was not refused as a check violation: %', k, v, coalesce(why, 'it was taken'); end if;
    end loop;
    why := pg_temp.writes(pg_temp.good() - k);
    if why is null or why not like '23514 %' then raise exception 'a group with no % was not refused: %', k, coalesce(why, 'it was taken'); end if;
  end loop;

  why := pg_temp.writes(pg_temp.good('{"extra": 1}'));
  if why is null or why not like '23514 %' then raise exception 'a sixth field was not refused: %', coalesce(why, 'it was taken'); end if;
  foreach v in array array['[]'::jsonb, '5', '"fifty"', 'true', '{}'] loop
    why := pg_temp.writes(v);
    if why is null or why not like '23514 %' then raise exception 'the group % was not refused: %', v, coalesce(why, 'it was taken'); end if;
  end loop;
end $$;
