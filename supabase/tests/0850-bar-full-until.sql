-- bar_full_until (0850) stands beside banned_until, so it is declared and granted as banned_until is. The behavior is 0850-bar-full-until.acceptance.sql's.
do $$
declare a pg_proc; b pg_proc;
begin
  select * into strict a from pg_proc where oid = 'banned_until(uuid)'::regprocedure;
  select * into strict b from pg_proc where oid = 'bar_full_until(uuid)'::regprocedure;
  if (b.provolatile, b.prosecdef, b.proconfig, b.prolang) is distinct from (a.provolatile, a.prosecdef, a.proconfig, a.prolang) then
    raise exception 'bar_full_until is declared % % % and banned_until % % %', b.provolatile, b.prosecdef, b.proconfig, a.provolatile, a.prosecdef, a.proconfig;
  end if;
  if has_function_privilege('service_role', b.oid, 'execute') is distinct from true then raise exception 'service_role may not execute bar_full_until'; end if;
  -- No grant to PUBLIC.
  if exists (select 1 from aclexplode(coalesce(b.proacl, acldefault('f', b.proowner))) x where x.grantee = 0) then raise exception 'bar_full_until is granted to public'; end if;
  if obj_description(b.oid, 'pg_proc') is null then raise exception 'bar_full_until has no comment'; end if;
end $$;

-- ---- Two running bans from the bar: the later end (#2895) ----
-- infract does not refuse a banned character, so a bar filled twice writes two bans. The ladder makes the first the longer, so that the later end is neither the earlier one nor the newest ban's.
insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [5, 1, 1]}')
  on conflict (key) do update set value = excluded.value;

create function pg_temp.fresh(nm text) returns uuid language sql as $$
  select tests.character(tests.account('bfu-' || replace(lower(nm), ' ', '-')), nm) $$;

create function pg_temp.fill(c uuid, t uuid) returns timestamptz language plpgsql as $$
declare ans jsonb;
begin
  ans := infract(c, 'severe', tests.post(c, t, 'Struck.'), 'bfu-mod');
  if ans ->> 'ban' is null or (ans ->> 'until')::timestamptz <= now() then raise exception 'setup: filling the bar wrote no running ban (answered %)', ans; end if;
  return (ans ->> 'until')::timestamptz;
end $$;

do $$
declare c uuid := pg_temp.fresh('Bfu Twice'); t uuid := tests.thread('Bfu twice'); first timestamptz; second timestamptz;
begin
  first := pg_temp.fill(c, t);
  second := pg_temp.fill(c, t);
  if second >= first then raise exception 'setup: the first ban should end after the second (% and %)', first, second; end if;
  if bar_full_until(c) is distinct from first then raise exception 'two running bans from the bar end % and %, and bar_full_until is %', first, second, bar_full_until(c); end if;
end $$;

-- ---- thread_page asks for bar_full_until only of a head that is banned (#2895) ----
-- The calls made in this transaction so far; bar_full_until is security definer, so it is never inlined away from the count.
create function pg_temp.calls() returns bigint language sql as $$ select coalesce(pg_stat_get_xact_function_calls('bar_full_until(uuid)'::regprocedure), 0) $$;

do $$
declare
  free uuid := pg_temp.fresh('Bfu Free'); barred uuid := pg_temp.fresh('Bfu Barred');
  quiet uuid := tests.thread('Bfu quiet'); loud uuid := tests.thread('Bfu loud');
  reader uuid; before bigint; r jsonb;
begin
  perform set_config('track_functions', 'all', true);
  select owner into reader from characters where id = free;
  perform tests.post(free, quiet, 'A post.');
  perform pg_temp.fill(barred, loud);

  before := pg_temp.calls();
  perform tests.become(reader);
  r := thread_page(quiet, 1, null, 100, '{}');
  perform tests.unbecome();
  if not exists (select 1 from jsonb_array_elements(r -> 'people') p where p -> 'character' ->> 'id' = free::text and p -> 'character' ->> 'banned_until' is null) then
    raise exception 'setup: the quiet page has no head that is free of a ban: %', r -> 'people';
  end if;
  if pg_temp.calls() <> before then raise exception 'a page with no banned head asked for bar_full_until % time(s)', pg_temp.calls() - before; end if;

  -- The counter does count: a page with a banned head asks.
  before := pg_temp.calls();
  perform tests.become(reader);
  r := thread_page(loud, 1, null, 100, '{}');
  perform tests.unbecome();
  if pg_temp.calls() <= before then raise exception 'setup: a page with a banned head counted no call of bar_full_until'; end if;
end $$;
