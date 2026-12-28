-- Acceptance tests for docs/plans/2026-12-27-aura-multiplier-plan.md, Task 1: the database takes and refuses the same values
-- of `auraMultiplier` as the instance check does, on an insert and on an update. Written from the Spec before the code.
--
-- Not decided by the Spec, so not asserted: the words of a refusal beyond its naming the key, as settings_held's others do.

-- Null when the write is taken, else the SQLSTATE and message.
create function pg_temp.inserts(v jsonb) returns text language plpgsql as $$
begin
  delete from settings where key = 'auraMultiplier';
  insert into settings (key, value) values ('auraMultiplier', v);
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.updates(v jsonb) returns text language plpgsql as $$
begin
  update settings set value = v where key = 'auraMultiplier';
  if not found then return 'no row to update'; end if;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
  good jsonb := '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}';
  taken jsonb[]; refused jsonb[] := '{}';
  v jsonb; field text; why text;
begin
  taken := array[
    good,
    good || '{"reactionsPerPost": 0.001}', good || '{"reactionsPerPost": 2.75}', good || '{"reactionsPerPost": 100}',
    good || '{"days": 1}', good || '{"days": 90}',
    good || '{"typicalPosts": 1}', good || '{"typicalPosts": 1000}',
    good || '{"least": 0.05}', good || '{"least": 0.35}', good || '{"least": 0.95}', good || '{"least": 1}',
    good || '{"most": 1}', good || '{"most": 1.05}', good || '{"most": 2.35}', good || '{"most": 10}',
    good || '{"least": 1, "most": 1}'];

  refused := array['null', '4', '"four"', 'true', '[]', jsonb_build_array(good), '{}', good || '{"extra": 1}']::jsonb[];
  for field in select jsonb_object_keys(good) loop
    refused := refused || array[
      good - field,
      good || jsonb_build_object(field, good ->> field),
      good || jsonb_build_object(field, null),
      good || jsonb_build_object(field, 0),
      good || jsonb_build_object(field, -(good ->> field)::numeric)];
  end loop;
  refused := refused || array[
    good || '{"reactionsPerPost": 100.5}', good || '{"reactionsPerPost": 101}',
    good || '{"days": 91}', good || '{"days": 1.5}',
    good || '{"typicalPosts": 1001}', good || '{"typicalPosts": 10.5}',
    good || '{"least": 0.04}', good || '{"least": 0.33}', good || '{"least": 1.05}',
    good || '{"most": 0.95}', good || '{"most": 3.33}', good || '{"most": 10.05}'];

  foreach v in array taken loop
    why := pg_temp.inserts(v);
    if why is not null then raise exception 'an insert of a good value % was refused: %', v, why; end if;
    why := pg_temp.updates(v);
    if why is not null then raise exception 'an update to a good value % was refused: %', v, why; end if;
  end loop;

  foreach v in array refused loop
    why := pg_temp.inserts(v);
    if why is null then raise exception 'an insert of % was taken', v; end if;
    if why not like '23514 %' or position('auraMultiplier' in why) = 0 then raise exception 'an insert of % is refused with 23514, naming the key, not: %', v, why; end if;
  end loop;

  why := pg_temp.inserts(good);
  if why is not null then raise exception 'the good value was refused: %', why; end if;
  foreach v in array refused loop
    why := pg_temp.updates(v);
    if why is null then raise exception 'an update to % was taken', v; end if;
    if why not like '23514 %' or position('auraMultiplier' in why) = 0 then raise exception 'an update to % is refused with 23514, naming the key, not: %', v, why; end if;
  end loop;
  if (select value from settings where key = 'auraMultiplier') is distinct from good then raise exception 'a refused update changed the setting'; end if;
end $$;
