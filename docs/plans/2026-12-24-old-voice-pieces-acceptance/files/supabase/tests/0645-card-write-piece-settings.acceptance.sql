-- You Were Saying? in pieces, Task 2 (docs/plans/2026-12-24-old-voice-pieces-plan.md): the database holds `cardWritePieceTokens` (16 to 256) and
-- `cardWriteQuietSeconds` (60 to 3600) as the instance check does, on an insert and on an update.

-- Null when the write is taken, else the SQLSTATE and message.
create function pg_temp.inserts(k text, v jsonb) returns text language plpgsql as $$
begin
  delete from settings s where s.key = k;
  insert into settings (key, value) values (k, v);
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.updates(k text, v jsonb) returns text language plpgsql as $$
begin
  update settings s set value = v where s.key = k;
  if not found then return 'no row to update'; end if;
  return null;
exception when others then return sqlstate || ' ' || sqlerrm;
end $$;

do $$
declare
  c record; v jsonb; why text;
begin
  for c in select * from (values ('cardWritePieceTokens', 16, 75, 256), ('cardWriteQuietSeconds', 60, 300, 3600)) x(k, least_, middle, most_) loop
    foreach v in array array[to_jsonb(c.least_ - 1), to_jsonb(c.most_ + 1), '0', to_jsonb(-c.middle), to_jsonb(c.middle + 0.5), to_jsonb(c.middle::text), 'null', 'true', '[]', jsonb_build_array(c.middle), '{}'] loop
      why := pg_temp.inserts(c.k, v);
      if why is null then raise exception 'an insert of % = % was taken', c.k, v; end if;
      if why not like '23514 %' or position(c.k in why) = 0 then raise exception 'an insert of % = % is refused with 23514, naming the key, not: %', c.k, v, why; end if;
    end loop;
    foreach v in array array[to_jsonb(c.least_), to_jsonb(c.middle), to_jsonb(c.most_)] loop
      why := pg_temp.inserts(c.k, v);
      if why is not null then raise exception 'an insert of a good % = % was refused: %', c.k, v, why; end if;
      why := pg_temp.updates(c.k, v);
      if why is not null then raise exception 'an update to a good % = % was refused: %', c.k, v, why; end if;
    end loop;
    why := pg_temp.updates(c.k, to_jsonb(c.middle));
    if why is not null then raise exception 'an update to a good % was refused: %', c.k, why; end if;
    foreach v in array array[to_jsonb(c.least_ - 1), to_jsonb(c.most_ + 1), to_jsonb(c.middle + 0.5), to_jsonb(c.middle::text), 'null'] loop
      why := pg_temp.updates(c.k, v);
      if why is null then raise exception 'an update to % = % was taken', c.k, v; end if;
      if why not like '23514 %' or position(c.k in why) = 0 then raise exception 'an update to % = % is refused with 23514, naming the key, not: %', c.k, v, why; end if;
      if (select s.value from settings s where s.key = c.k) is distinct from to_jsonb(c.middle) then raise exception 'a refused update changed %', c.k; end if;
    end loop;
  end loop;
end $$;
