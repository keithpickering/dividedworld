-- The Pound, Task 2 (docs/plans/2026-12-21-the-pound-plan.md): who owned each mask over time (character_owners, held_by, stretches_of, move_mask), the Pound's stays and
-- leaves, and a waiting mask's free slot.
--
-- Not decided by the Spec, so not asserted: the errors' codes and words (except the cap's words); the first row's cause_act; whether two rows in a row for one owner are one
-- span or two; a second leave for one stay; the type of pound_stays.id; which column default fills pound_stays.id (only that one does).

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
-- Runs a statement and then makes the deferred constraints run now, and undoes both either way. Null when both pass.
create function pg_temp.commits(stmt text) returns text language plpgsql as $$
declare why text;
begin
  begin
    execute stmt;
    set constraints all immediate;
    raise exception using errcode = 'P9999', message = 'undo';
  exception
    when sqlstate 'P9999' then return null;
    when others then why := sqlstate || ' ' || sqlerrm;
  end;
  return why;
end $$;
-- Spans as the Spec reads them: a moment is in a span when from_at <= moment < until.
create function pg_temp.in_stretch(who uuid, mask uuid, moment timestamptz) returns boolean language sql as $$
  select exists (select 1 from stretches_of(who) s where s.character = mask and s.from_at <= moment and moment < s.until) $$;

do $$
declare
  a uuid := tests.account('co-a'); b uuid := tests.account('co-b'); c uuid := tests.account('co-c'); d uuid := tests.account('co-d');
  t uuid := tests.thread('Co');
  m uuid; m2 uuid; m3 uuid; bot uuid; cause uuid; why text; n bigint; tbl text; r text; f text;
  at_t timestamptz := '2020-06-01 12:00:00+00';
begin
  m := tests.character(a, 'Co Mask'); m2 := tests.character(a, 'Co Mask Two'); m3 := tests.character(c, 'Co Mask Three');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Co Bot', 'co-bot', 'persona', now()) returning id into bot;
  cause := tests.post(m, t, 'cause');

  -- ---- The first row ----
  if (select count(*) from character_owners where character = m and owner = a and from_at = '-infinity') is distinct from 1 or (select count(*) from character_owners where character = m) is distinct from 1 then
    raise exception 'a new player mask has not one first row from -infinity, owned by its player';
  end if;
  if exists (select 1 from character_owners where character = bot) then raise exception 'a staff character has a row'; end if;

  -- ---- The table ----
  if not exists (select 1 from pg_index i where i.indrelid = 'character_owners'::regclass and i.indisprimary
                 and (select array_agg(att.attname::text order by k.ord) from unnest(i.indkey) with ordinality k(attnum, ord) join pg_attribute att on att.attrelid = i.indrelid and att.attnum = k.attnum) = array['character', 'from_at']) then
    raise exception 'character_owners is not keyed by (character, from_at)';
  end if;
  if not exists (select 1 from pg_index i join pg_attribute att on att.attrelid = i.indrelid and att.attnum = i.indkey[0] where i.indrelid = 'character_owners'::regclass and att.attname = 'owner') then
    raise exception 'character_owners has no index on owner';
  end if;

  -- ---- A move: the table of the Spec ----
  perform move_mask(m, b, cause, at_t);
  if (select owner from characters where id = m) is distinct from b then raise exception 'move_mask did not set characters.owner'; end if;
  if (select count(*) from character_owners where character = m and owner = b and from_at = at_t and cause_act = cause) is distinct from 1 then raise exception 'move_mask did not write its row'; end if;
  why := pg_temp.commits('select 1');
  if why is not null then raise exception 'a move_mask does not pass the deferred constraints: %', why; end if;
  if held_by(m, a, '1999-01-01+00') is distinct from true then raise exception 'held_by(M, A, 1999) is not true'; end if;
  if held_by(m, a, at_t - interval '1 second') is distinct from true then raise exception 'held_by(M, A, T - 1s) is not true'; end if;
  if held_by(m, a, at_t) is distinct from false then raise exception 'held_by(M, A, T) is not false'; end if;
  if held_by(m, b, at_t) is distinct from true then raise exception 'held_by(M, B, T) is not true'; end if;
  if held_by(m, b, at_t - interval '1 second') is distinct from false then raise exception 'held_by(M, B, T - 1s) is not false'; end if;
  if held_by(bot, a, now()) is distinct from false then raise exception 'held_by of a staff character is not false'; end if;
  if held_by(gen_random_uuid(), a, now()) is distinct from false then raise exception 'held_by of an unknown character is not false'; end if;
  if held_by(null, a, now()) is distinct from false or held_by(m, null, now()) is distinct from false or held_by(m, a, null) is distinct from false then
    raise exception 'held_by with a null is not false';
  end if;
  if (select count(*) from stretches_of(a) s where s.character = m and s.from_at = '-infinity' and s.until = at_t) is distinct from 1 then raise exception 'stretches_of(A) for M is not -infinity to T'; end if;
  if (select count(*) from stretches_of(b) s where s.character = m and s.from_at = at_t and s.until = 'infinity') is distinct from 1 then raise exception 'stretches_of(B) for M is not T to infinity'; end if;
  if (select count(*) from stretches_of(a) s where s.character = m2 and s.from_at = '-infinity' and s.until = 'infinity') is distinct from 1 then raise exception 'a mask that never moved is not one span from -infinity to infinity'; end if;
  if exists (select 1 from stretches_of(d)) then raise exception 'an account that never held a mask has spans'; end if;

  -- ---- What move_mask refuses, with nothing written ----
  n := (select count(*) from character_owners);
  if pg_temp.err(format('select move_mask(%L, %L, %L, %L)', bot, a, cause, at_t)) is null then raise exception 'move_mask moved a staff character'; end if;
  if pg_temp.err(format('select move_mask(%L, %L, %L, %L)', m, b, cause, at_t + interval '1 day')) is null then raise exception 'move_mask moved a mask to the account that has it'; end if;
  if pg_temp.err(format('select move_mask(%L, %L, %L, %L)', m, a, cause, at_t)) is null then raise exception 'move_mask took an at equal to the latest row'; end if;
  if pg_temp.err(format('select move_mask(%L, %L, %L, %L)', m, a, cause, at_t - interval '1 second')) is null then raise exception 'move_mask took an at earlier than the latest row'; end if;
  if (select count(*) from character_owners) is distinct from n or (select owner from characters where id = m) is distinct from b then raise exception 'a refused move wrote'; end if;

  -- A to B to A, with the default time.
  perform move_mask(m, a, cause);
  if (select from_at from character_owners where character = m and owner = a and from_at > '-infinity') is distinct from now() then raise exception 'move_mask with no at did not write now()'; end if;
  if not pg_temp.in_stretch(a, m, at_t - interval '1 day') or pg_temp.in_stretch(a, m, at_t) or pg_temp.in_stretch(a, m, now() - interval '1 second') or not pg_temp.in_stretch(a, m, now())
     or not pg_temp.in_stretch(b, m, at_t) or pg_temp.in_stretch(b, m, now()) then
    raise exception 'after A to B to A the spans do not say who held the mask when';
  end if;

  -- ---- owner and the latest row agree at commit ----
  why := pg_temp.commits(format('update characters set owner = %L where id = %L', d, m2));
  if why is null then raise exception 'an owner updated with no matching row commits'; end if;
  why := pg_temp.commits(format('insert into character_owners (character, owner, from_at, cause_act) values (%L, %L, now(), %L)', m2, d, cause));
  if why is null then raise exception 'a row added with no matching update commits'; end if;

  -- ---- Append-only, and read by the service alone ----
  if pg_temp.err(format('update character_owners set owner = %L where character = %L', d, m2)) is null then raise exception 'a character_owners row was updated'; end if;
  if pg_temp.err(format('delete from character_owners where character = %L', m2)) is null then raise exception 'a character_owners row was deleted'; end if;
  if pg_temp.err('truncate character_owners') is null then raise exception 'character_owners was truncated'; end if;
  foreach tbl in array array['character_owners', 'pound_stays', 'pound_leaves'] loop
    for r in select rolname from pg_roles where not rolsuper and rolname not like 'pg\_%' and rolname <> 'service_role' loop
      if has_table_privilege(r, tbl, 'select') or has_any_column_privilege(r, tbl, 'select') then raise exception '% can read %', r, tbl; end if;
    end loop;
    if not has_table_privilege('service_role', tbl, 'select') then raise exception 'service_role cannot read %', tbl; end if;
  end loop;

  -- ---- None of the four can be run by anon or authenticated ----
  foreach f in array array['held_by(uuid, uuid, timestamptz)', 'stretches_of(uuid)', 'move_mask(uuid, uuid, uuid, timestamptz)', 'waiting(uuid)'] loop
    foreach r in array array['anon', 'authenticated'] loop
      if has_function_privilege(r, f, 'execute') then raise exception '% can run %', r, f; end if;
    end loop;
  end loop;

  -- ---- The cap holds for a move as for an insert ----
  for n in 1..4 loop perform tests.character(d, 'Co Full ' || n); end loop;
  perform tests.character(d, 'Co Full 5');
  perform move_mask(m3, d, cause);
  if (select owner from characters where id = m3) is distinct from d then raise exception 'a move to a roster with one slot free did not land'; end if;
  why := pg_temp.err(format('select move_mask(%L, %L, %L, %L)', m2, d, cause, now() + interval '1 second'));
  if why is null or why not like '%a player runs at most 6 characters%' then raise exception 'a move to a full roster: %', coalesce(why, 'it landed'); end if;
  if (select owner from characters where id = m2) is distinct from a then raise exception 'a refused move changed the owner'; end if;
  why := pg_temp.err(format('update characters set name = %L where id = %L', 'Co Renamed', m3));
  if why is not null then raise exception 'renaming a mask on a full roster was refused: %', why; end if;
end $$;

-- ---- Stays, leaves and the waiting mask's free slot ----
do $$
declare
  c uuid := tests.account('co-e'); adm uuid := tests.account('co-admin'); o uuid := tests.account('co-f');
  t uuid := tests.thread('Co stays');
  w uuid; old uuid; act uuid; stay uuid; i integer; why text;
begin
  insert into admins (account) values (adm);
  w := tests.character(c, 'Co Waits');
  old := tests.character(c, 'Co Old');
  for i in 1..4 loop perform tests.character(c, 'Co Live ' || i); end loop;
  act := tests.post(w, t, 'giving up');

  if waiting(w) is distinct from false or waiting(null) is distinct from false then raise exception 'waiting with no stay, or for a null, is not false'; end if;
  insert into pound_stays (character, owner, class_key, act, at) values (w, c, 'alpha', act, now());
  if waiting(w) is distinct from true then raise exception 'waiting of a mask with an open stay is not true'; end if;
  why := pg_temp.err(format('insert into pound_stays (character, owner, class_key, act, at) values (%L, %L, %L, %L, now() + interval %L)', w, c, 'alpha', act, '1 second'));
  if why is null then raise exception 'a second open stay was taken'; end if;

  -- With one waiting, six live masks leave a slot: the other five and the retired-to-be one. The waiting one takes none.
  why := pg_temp.err(format('select tests.character(%L, %L)', c, 'Co Seventh'));
  if why is not null then raise exception 'a waiting mask still takes a slot: %', why; end if;

  -- Retire one, then restore it: the roster counts the live masks and not the waiting one.
  update characters set retired_at = now() where id = old;
  perform tests.become(adm);
  why := pg_temp.err(format('select restore_character(%L)', old));
  perform tests.unbecome();
  if why is not null then raise exception 'restore counted the waiting mask: %', why; end if;
  why := pg_temp.err(format('select tests.character(%L, %L)', c, 'Co Eighth'));
  if why is null or why not like '%a player runs at most 6 characters%' then raise exception 'six live masks beside a waiting one took a seventh: %', coalesce(why, 'taken'); end if;

  -- A leave closes the stay, for each way of leaving, and another stay may open.
  stay := (select id from pound_stays where character = w);
  if pg_temp.err(format('insert into pound_leaves (stay, how, act, at) values (%L, %L, %L, now())', stay, 'other', act)) is null then raise exception 'a leave of an unknown kind was taken'; end if;
  insert into pound_leaves (stay, how, act, at) values (stay, 'reclaim', act, now());
  if waiting(w) is distinct from false then raise exception 'waiting after a leave is not false'; end if;
  i := 0;
  foreach why in array array['adoption', 'retired'] loop
    i := i + 1;
    insert into pound_stays (character, owner, class_key, act, at) values (w, o, 'alpha', act, now() + i * interval '1 second') returning id into stay;
    insert into pound_leaves (stay, how, act, at) values (stay, why, act, now() + i * interval '1 second');
  end loop;

  -- Stays and leaves are append-only.
  if pg_temp.err('update pound_stays set class_key = ''beta'' where true') is null then raise exception 'a stay was updated'; end if;
  if pg_temp.err('delete from pound_stays where true') is null then raise exception 'a stay was deleted'; end if;
  if pg_temp.err('update pound_leaves set how = ''retired'' where true') is null then raise exception 'a leave was updated'; end if;
  if pg_temp.err('delete from pound_leaves where true') is null then raise exception 'a leave was deleted'; end if;
end $$;
