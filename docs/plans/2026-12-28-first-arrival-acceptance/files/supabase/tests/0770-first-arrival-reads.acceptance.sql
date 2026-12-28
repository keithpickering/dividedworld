-- Acceptance tests for docs/plans/2026-12-28-first-arrival-plan.md, Task 1: the view `thread_last`, and that boot(), index_page()
-- and presence_listed no longer go through the wider views. Written from the Spec before the code. What holds before the build
-- too is in 0770-first-arrival-reads.holds.acceptance.sql.
--
-- Not decided by the Spec, so not asserted: what other roles may select from thread_last; how thread_last is written; the
-- columns and grants of presence_listed.

select tests.unbecome();

-- ---- thread_last: its columns, in order, and who may select from it ----
do $$
declare got text;
begin
  select string_agg(a.attname::text, ',' order by a.attnum) into got from pg_attribute a
    where a.attrelid = 'public.thread_last'::regclass and a.attnum > 0 and not a.attisdropped;
  if got is distinct from 'board,id,title,last_at,last_character' then raise exception 'thread_last''s columns, in order: %', got; end if;
  if (select c.relkind from pg_class c where c.oid = 'public.thread_last'::regclass) is distinct from 'v' then raise exception 'thread_last is a view'; end if;
  if not has_table_privilege('anon', 'public.thread_last', 'select') then raise exception 'anon may not select from thread_last'; end if;
  if not has_table_privilege('authenticated', 'public.thread_last', 'select') then raise exception 'authenticated may not select from thread_last'; end if;
end $$;

-- ---- Its rows are thread_list's, in those columns ----
do $$
declare
  ann uuid := tests.account('tl-ann'); bob uuid := tests.account('tl-bob');
  a1 uuid; b1 uuid;
  plain uuid; several uuid; bare uuid; veiled uuid; updates uuid; unlisted uuid;
  extra text; missing text; n bigint;
begin
  -- the stand-in a veiled author is shown as
  insert into characters (name, staff, staff_kind, debuted_at) values ('Tl Anonymous', 'tl-anonymous', 'anonymous', '2025-01-01Z');
  a1 := tests.character(ann, 'Tl Ann', 'alpha', '2025-01-01Z');
  b1 := tests.character(bob, 'Tl Bob', 'alpha', '2025-01-01Z');
  plain := tests.thread('Tl plain'); several := tests.thread('Tl several'); bare := tests.thread('Tl bare');
  updates := tests.thread('Tl updates'); unlisted := tests.thread('Tl unlisted');
  perform tests.post(a1, plain, 'One.', '2026-03-01 00:01Z');
  perform tests.post(a1, several, 'One.', '2026-03-01 00:02Z');
  perform tests.post(a1, several, 'Two.', '2026-03-01 00:03Z');
  perform tests.post(b1, several, 'Three.', '2026-03-01 00:04Z');
  perform tests.post(a1, updates, 'News.', '2026-03-01 00:05Z');
  perform tests.post(a1, unlisted, 'Old.', '2026-03-01 00:06Z');
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates::text)) on conflict (key) do update set value = excluded.value;
  insert into unlisted_threads (thread) values (unlisted);
  -- a thread whose last post is under a live author veil
  veiled := tests.plant_live_veils(1, 0);

  select count(*) into n from thread_list where id in (plain, several, bare, veiled);
  if n <> 4 then raise exception 'the fixture: thread_list should list the four listed threads, lists %', n; end if;

  select string_agg(x::text, '; ') into missing from (
    select board, id, title, last_at, last_character from thread_list
    except all select board, id, title, last_at, last_character from thread_last) x;
  select string_agg(x::text, '; ') into extra from (
    select board, id, title, last_at, last_character from thread_last
    except all select board, id, title, last_at, last_character from thread_list) x;
  if missing is not null then raise exception 'rows of thread_list that thread_last lacks: %', missing; end if;
  if extra is not null then raise exception 'rows of thread_last that thread_list lacks: %', extra; end if;
  if exists (select 1 from thread_last where id in (updates, unlisted)) then raise exception 'thread_last lists the Updates thread or an unlisted one'; end if;

  -- each reader may in fact read it
  perform tests.become(bob);
  perform count(*) from thread_last;
  perform tests.unbecome();
  perform tests.become_anon();
  perform count(*) from thread_last;
  perform tests.unbecome();
end $$;

-- ---- boot() and index_page() do not read thread_list ----
do $$
declare f text;
begin
  foreach f in array array['public.boot()', 'public.index_page()'] loop
    if (select p.prosrc from pg_proc p where p.oid = f::regprocedure) ~* '\mthread_list\M' then raise exception '% still names thread_list', f; end if;
  end loop;
end $$;

-- ---- presence_listed does not depend on acts_public ----
do $$
begin
  if exists (
    select 1 from pg_rewrite r join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = r.oid
    where r.ev_class = 'public.presence_listed'::regclass and d.refclassid = 'pg_class'::regclass and d.refobjid = 'public.acts_public'::regclass
  ) then raise exception 'presence_listed still depends on the view acts_public'; end if;
end $$;
