-- Acceptance tests for docs/plans/2026-12-28-first-arrival-plan.md, Task 2: the database takes and refuses the same values of
-- `warmConnections` as the instance check does, on an insert and on an update. Written from the Spec before the code.
--
-- Not decided by the Spec, so not asserted: the words of a refusal beyond its naming the key.

-- Null when the write is taken, else the SQLSTATE and message.
create function pg_temp.inserts(v jsonb) returns text language plpgsql as $$
begin
  delete from settings where key = 'warmConnections';
  insert into settings (key, value) values ('warmConnections', v);
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.updates(v jsonb) returns text language plpgsql as $$
begin
  update settings set value = v where key = 'warmConnections';
  if not found then return 'no row to update'; end if;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
  taken jsonb[] := array['0', '1', '2', '10']::jsonb[];
  refused jsonb[] := array['-1', '11', '1.5', '"2"', 'null', 'true', '{}', '[]']::jsonb[];
  v jsonb; why text;
begin
  foreach v in array taken loop
    why := pg_temp.inserts(v);
    if why is not null then raise exception 'an insert of a good value % was refused: %', v, why; end if;
    why := pg_temp.updates(v);
    if why is not null then raise exception 'an update to a good value % was refused: %', v, why; end if;
  end loop;

  foreach v in array refused loop
    why := pg_temp.inserts(v);
    if why is null then raise exception 'an insert of % was taken', v; end if;
    if why not like '23514 %' or position('warmConnections' in why) = 0 then raise exception 'an insert of % is refused with 23514, naming the key, not: %', v, why; end if;
  end loop;

  why := pg_temp.inserts('2');
  if why is not null then raise exception 'the good value was refused: %', why; end if;
  foreach v in array refused loop
    why := pg_temp.updates(v);
    if why is null then raise exception 'an update to % was taken', v; end if;
    if why not like '23514 %' or position('warmConnections' in why) = 0 then raise exception 'an update to % is refused with 23514, naming the key, not: %', v, why; end if;
  end loop;
  if (select value from settings where key = 'warmConnections') is distinct from '2'::jsonb then raise exception 'a refused update changed the setting'; end if;
end $$;
