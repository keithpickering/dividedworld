-- A staff persona is on the public list of offices from its debut, and not before (supabase/migrations/0910_own_reads_apart.sql; issue #232, the owner's answer of 2026-11-11). Admins and the functions that seat and hire the
-- staff still have it. 0084 and 0403 hold those functions themselves.
insert into characters (name, staff, staff_kind, debuted_at) values ('So Waits', 'so-waits', 'persona', null), ('So Boss', 'so-boss', 'persona', null), ('So Here', 'so-here', 'persona', now());
create function pg_temp.listed(as_role text, who uuid default null) returns text language plpgsql as $$
declare got text;
begin
  if as_role = 'anon' then perform tests.become_anon(); elsif as_role = 'authenticated' then perform tests.become(who); elsif as_role = 'service_role' then perform tests.become_service(); end if;
  select string_agg(o.staff || '=' || o.office, ',' order by o.staff) into got from staff_office_now o where o.staff like 'so-%';
  if as_role <> 'postgres' then perform tests.unbecome(); end if;
  return got;
end $$;
-- What a caller asks of the list never runs on a persona it leaves out: `asked` raises on one, on every column of the list, of `staff_now`, which reads it, and of `characters_public`, which reads the offices of all.
create function pg_temp.asked(v text) returns boolean language plpgsql stable cost 0.0001 as $$
begin
  if v like '%so-waits%' or v = 'waiting' then raise exception 'a caller''s predicate ran on a waiting persona'; end if;
  return true;
end $$;
create function pg_temp.reached(as_role text, who uuid) returns text language plpgsql as $$
declare q text; bad text := ''; n integer;
begin
  if as_role = 'anon' then perform tests.become_anon(); else perform tests.become(who); end if;
  foreach q in array array['staff_office_now where pg_temp.asked(staff)', 'staff_office_now where pg_temp.asked(office)', 'staff_office_now where pg_temp.asked(staff || office)', 'staff_now where pg_temp.asked(staff)', 'staff_now where pg_temp.asked(staff || kind)',
      'characters_public where pg_temp.asked(staff)', 'characters_public where pg_temp.asked(office)', 'characters_public where pg_temp.asked(staff || office)'] loop
    continue when as_role = 'anon' and q like 'characters_public%'; -- not granted to it
    begin
      execute 'select count(*) from ' || q into n;
    exception when raise_exception then bad := bad || E'\n  ' || q;
    end;
  end loop;
  perform tests.unbecome();
  return bad;
end $$;
do $$
declare
  player uuid := tests.account('so-player'); adm uuid := tests.account('so-admin'); r text; names jsonb;
begin
  insert into admins (account) values (adm);
  if current_user in ('anon', 'authenticated') then raise exception 'this file must start as the owner'; end if;
  foreach r in array array['anon', 'authenticated'] loop
    if pg_temp.listed(r, player) is distinct from 'so-here=member' then raise exception '% reads a persona before its debut: %', r, pg_temp.listed(r, player); end if;
  end loop;
  foreach r in array array['anon', 'authenticated'] loop
    if pg_temp.reached(r, player) <> '' then raise exception 'a predicate of %''s ran on a persona before its debut, through:%', r, pg_temp.reached(r, player); end if;
  end loop;
  -- The offices of every persona are for the views that run as their owner, and no client's.
  if has_any_column_privilege('anon', 'staff_offices_all', 'select') or has_any_column_privilege('authenticated', 'staff_offices_all', 'select') then raise exception 'a client may read staff_offices_all'; end if;
  -- An admin's own request is the same role, and reads them through the function made for it.
  if pg_temp.listed('authenticated', adm) is distinct from 'so-here=member' then raise exception 'an admin''s table read lists a waiting persona: %', pg_temp.listed('authenticated', adm); end if;
  perform tests.become(adm);
  names := boss_roster_names();
  perform tests.unbecome();
  if not names @> '[{"staff": "so-waits", "office": "waiting"}]' then raise exception 'boss_roster_names lost the waiting persona: %', names; end if;
  -- The owner, as every function that reads the view runs, has every row.
  if pg_temp.listed('postgres') is distinct from 'so-boss=waiting,so-here=member,so-waits=waiting' then raise exception 'the owner does not read every persona: %', pg_temp.listed('postgres'); end if;
  -- The open season's Boss is shown as the Boss, debuted or not; and a debut puts a persona on the list.
  update seasons set boss = 'so-boss' where ends_at is null;
  if not found then insert into seasons (number, starts_at, boss) values ((select coalesce(max(number), 0) + 1 from seasons), now(), 'so-boss'); end if;
  update characters set debuted_at = now() where staff = 'so-waits';
  foreach r in array array['anon', 'authenticated'] loop
    if pg_temp.listed(r, player) is distinct from 'so-boss=boss,so-here=member,so-waits=member' then raise exception '% does not read the Boss and the debuted: %', r, pg_temp.listed(r, player); end if;
  end loop;
end $$;
