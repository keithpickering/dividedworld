-- thread_last and presence_listed answer what thread_list and the old presence_listed did (supabase/migrations/0770_first_arrival_reads.sql).
--
-- 1. On Acts an instance may already hold: a thread whose last Act takes no place number (a card), one whose last Act has no character, a veil live, ended by time and ended by an admin, a live veil on the totals
--    alone, and a thread with no Act. The poisons: a thread_last without the veil test, and one that takes any veil for an author veil, are told apart by the same comparison.
-- 2. presence_listed against a copy of its old definition (below), both ways: a persona with a live-veiled post and an older unveiled one, one whose veil ended, and one in several threads, with a card in a thread it has not posted in.
--    The poisons: a copy without the veil test, and one that counts any Act as a post, are told apart by the same comparison.
-- 3. A board's newest thread is read from threads_board_last_at among 200 threads, with no sort and no scan of threads. The poison: without the index the same check fails.

select tests.unbecome();

-- The rows the first relation has and the second lacks, and the other way round; null when they agree.
create function pg_temp.differs(a text, b text, cols text) returns text language plpgsql as $$
declare out text;
begin
  execute format('select string_agg(x.side || x::text, ''; '') from (
      select ''lost '' as side, q.* from (select %3$s from %1$s except all select %3$s from %2$s) q
      union all select ''gained '', r.* from (select %3$s from %2$s except all select %3$s from %1$s) r) x', a, b, cols) into out;
  return out;
end $$;

-- A veil on a post, played by a player, ending at `ends`, over the author or what `hides` names. Answers the play.
create function pg_temp.veil(by_character uuid, post uuid, author uuid, thread uuid, ends timestamptz, hides text default 'author') returns uuid language plpgsql as $$
declare play uuid;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('frveil', 'Fr Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict do nothing;
  play := tests.act(by_character, 'card', thread, jsonb_build_object('card', 'frveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), post, now() - interval '30 seconds');
  insert into post_veils (play, post, veil, author, ends_at) values (play, post, hides, author, ends);
  return play;
end $$;

create function pg_temp.end_by_admin(thread uuid, play uuid) returns void language plpgsql as $$
begin
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', thread, play, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
end $$;

-- ---- thread_last against thread_list ----
do $$
declare
  a uuid := tests.character(tests.account('fr-ann'), 'Fr Ann', 'alpha', '2025-01-01Z');
  b uuid := tests.character(tests.account('fr-bob'), 'Fr Bob', 'alpha', '2025-01-01Z');
  anon uuid; live uuid; timed uuid; ended uuid; carded uuid; counted uuid; nobody uuid; bare uuid; p uuid; play uuid; d text;
  cols constant text := 'board, id, title, last_at, last_character';
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fr Anonymous', 'fr-anonymous', 'anonymous', '2025-01-01Z') returning id into anon;
  live := tests.thread('Fr live'); timed := tests.thread('Fr timed'); ended := tests.thread('Fr ended'); carded := tests.thread('Fr carded'); nobody := tests.thread('Fr nobody'); bare := tests.thread('Fr bare'); counted := tests.thread('Fr counted');

  p := tests.post(a, live, 'Veiled.', now() - interval '1 hour');
  perform pg_temp.veil(b, p, a, live, now() + interval '1 day');
  p := tests.post(a, timed, 'Was veiled.', now() - interval '1 hour');
  perform pg_temp.veil(b, p, a, timed, now() - interval '1 second');
  p := tests.post(a, ended, 'Ended by an admin.', now() - interval '1 hour');
  play := pg_temp.veil(b, p, a, ended, now() + interval '1 day');
  perform pg_temp.end_by_admin(ended, play);
  p := tests.post(a, carded, 'Then a card.', now() - interval '1 hour');
  perform pg_temp.veil(b, p, a, carded, now() - interval '1 second');
  p := tests.post(a, counted, 'Totals veiled.', now() - interval '1 hour');
  perform pg_temp.veil(b, p, a, counted, now() + interval '1 day', 'totals');
  perform tests.post(a, nobody, 'Then a tally.', now() - interval '1 hour');
  perform tests.act(null, 'tally', nobody, '{}'::jsonb);

  if (select count(*) from thread_list where id in (live, timed, ended, carded, counted, nobody, bare)) is distinct from 7 then raise exception 'the fixture: seven listed threads'; end if;
  if (select last_character from thread_list where id = live) is distinct from anon then raise exception 'the fixture: the live veil shows the stand-in'; end if;
  if exists (select 1 from thread_list where id in (timed, ended, carded) and last_character is distinct from a) then raise exception 'the fixture: an ended veil and a later card leave the author'; end if;
  if (select last_character from thread_list where id = counted) is distinct from a then raise exception 'the fixture: a veil on the totals leaves the author'; end if;
  if (select last_character from thread_list where id = nobody) is not null then raise exception 'the fixture: a tally is no one''s'; end if;

  d := pg_temp.differs('thread_list', 'thread_last', cols);
  if d is not null then raise exception 'thread_last and thread_list differ: %', d; end if;

  -- The poison: thread_last without the veil test.
  begin
    create or replace view thread_last as
      select t.board, t.id, t.title, t.last_at, l."character" as last_character from threads t left join acts l on l.thread = t.id and l.seq = t.next_seq - 1
      where t.id is distinct from (select (u.value #>> '{}')::uuid from settings u where u.key = 'updatesThread') and not exists (select 1 from unlisted_threads x where x.thread = t.id);
    d := pg_temp.differs('thread_list', 'thread_last', cols);
    if d is null or position(live::text in d) = 0 then raise exception 'the comparison cannot tell a thread_last without the veil test: %', d; end if;
    raise exception 'undo the poison';
  exception when others then
    if sqlerrm <> 'undo the poison' then raise; end if;
  end;

  -- The poison: thread_last with a veil test that takes any veil.
  begin
    create or replace view thread_last as
      select t.board, t.id, t.title, t.last_at,
             case when exists (select 1 from post_veils_live sv where sv.post = l.id) then (select sk.id from characters sk where sk.staff_kind = 'anonymous') else l."character" end as last_character
        from threads t left join acts l on l.thread = t.id and l.seq = t.next_seq - 1
       where t.id is distinct from (select (u.value #>> '{}')::uuid from settings u where u.key = 'updatesThread') and not exists (select 1 from unlisted_threads x where x.thread = t.id);
    d := pg_temp.differs('thread_list', 'thread_last', cols);
    if d is null or position(counted::text in d) = 0 then raise exception 'the comparison cannot tell a thread_last that takes any veil: %', d; end if;
    raise exception 'undo the poison';
  exception when others then
    if sqlerrm <> 'undo the poison' then raise; end if;
  end;
end $$;

-- ---- presence_listed against its old definition ----
create temp view presence_listed_before as
 select c.id, c.name, p.place_kind, p.place, p.board, p.place_since, p.online_since, p.seen_at, false as staff
   from presence p join characters c on c.id = p."character"
  where c.debuted_at is not null and c.retired_at is null and not exists (select 1 from pound_stays_open o where o."character" = c.id) and not exists (select 1 from presence_hidden h where h."character" = p."character")
 union all
 select c.id, c.name, 'thread'::text, a.thread, t.board, a.last_at, a.last_at, a.last_at, true
   from characters c
     cross join lateral (select x.thread, max(x.created_at) as last_at from acts_public x
          where x."character" = c.id and x.kind = 'post' and x.created_at >= now() - coalesce(span_interval((select s.value from settings s where s.key = 'presenceWindow')), '0'::interval)
          group by x.thread) a
     join threads t on t.id = a.thread
  where c.staff is not null and c.staff_kind <> all (array['developer', 'anonymous', 'agency']) and c.debuted_at is not null and c.retired_at is null;

do $$
declare
  player uuid := tests.character(tests.account('fr-veiler'), 'Fr Veiler', 'alpha', '2025-01-01Z');
  fell uuid; over uuid; many uuid; one uuid; two uuid; three uuid; four uuid; p uuid; play uuid; d text;
  older timestamptz := now() - interval '3 minutes';
  cols constant text := 'id, name, place_kind, place, board, place_since, online_since, seen_at, staff';
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fr Fell', 'fr-fell', 'persona', '2025-01-01Z') returning id into fell;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fr Over', 'fr-over', 'persona', '2025-01-01Z') returning id into over;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fr Many', 'fr-many', 'persona', '2025-01-01Z') returning id into many;
  one := tests.thread('Fr presence one'); two := tests.thread('Fr presence two'); three := tests.thread('Fr presence three'); four := tests.thread('Fr presence four');
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(fell, one, 'Unveiled.', older);
  p := tests.post(fell, one, 'Veiled.', now() - interval '1 minute');
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.veil(player, p, fell, one, now() + interval '1 day');
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post(over, two, 'Timed out.', now() - interval '2 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.veil(player, p, over, two, now() - interval '1 second');
  perform set_config('kayfabb.staff_writer', 'on', true);
  p := tests.post(over, three, 'Ended by an admin.', now() - interval '2 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  play := pg_temp.veil(player, p, over, three, now() + interval '1 day');
  perform pg_temp.end_by_admin(three, play);
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(many, one, 'One.', now() - interval '2 minutes');
  perform tests.post(many, two, 'Two.', now() - interval '1 minute');
  perform tests.post(many, three, 'Three.', now() - interval '4 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  p := tests.post(player, four, 'Somebody else''s.', now() - interval '2 minutes');
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.act(many, 'card', four, jsonb_build_object('card', 'frveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p, now() - interval '1 minute');
  perform set_config('kayfabb.staff_writer', '', true);

  if (select seen_at from presence_listed_before where id = fell) is distinct from older then raise exception 'the fixture: the time falls back to the unveiled post: %', (select seen_at from presence_listed_before where id = fell); end if;
  if (select count(*) from presence_listed_before where id = over) is distinct from 2 then raise exception 'the fixture: a veil that ended lists the persona again'; end if;
  if (select count(*) from presence_listed_before where id = many) is distinct from 3 then raise exception 'the fixture: one row for each thread'; end if;

  d := pg_temp.differs('presence_listed_before', 'presence_listed', cols);
  if d is not null then raise exception 'presence_listed differs from before: %', d; end if;

  -- The poison: the staff arm on acts with no veil test.
  begin
    execute format('create temp view presence_unveiled as
      select c.id, c.name, ''thread''::text as place_kind, a.thread as place, t.board, a.last_at as place_since, a.last_at as online_since, a.last_at as seen_at, true as staff
        from characters c cross join lateral (select x.thread, max(x.created_at) as last_at from acts x where x."character" = c.id and x.kind = ''post'' and x.created_at >= now() - interval ''5 minutes'' group by x.thread) a
        join threads t on t.id = a.thread where c.id = %L', fell);
    d := pg_temp.differs(format('(select * from presence_listed_before where id = %L) q0', fell), 'presence_unveiled', cols);
    if d is null then raise exception 'the comparison cannot tell a staff arm without the veil test'; end if;
    raise exception 'undo the poison';
  exception when others then
    if sqlerrm <> 'undo the poison' then raise; end if;
  end;

  -- The poison: the staff arm on every Act, not on posts alone.
  begin
    execute format('create temp view presence_any_act as
      select c.id, c.name, ''thread''::text as place_kind, a.thread as place, t.board, a.last_at as place_since, a.last_at as online_since, a.last_at as seen_at, true as staff
        from characters c cross join lateral (select x.thread, max(x.created_at) as last_at from acts x where x."character" = c.id and not author_veil_covers(x.id) and x.created_at >= now() - interval ''5 minutes'' group by x.thread) a
        join threads t on t.id = a.thread where c.id = %L', many);
    d := pg_temp.differs(format('(select * from presence_listed_before where id = %L) q0', many), 'presence_any_act', cols);
    if d is null or position(four::text in d) = 0 then raise exception 'the comparison cannot tell a staff arm that counts any Act: %', d; end if;
    raise exception 'undo the poison';
  exception when others then
    if sqlerrm <> 'undo the poison' then raise; end if;
  end;
end $$;

-- ---- A board's newest thread is an index read ----
create function pg_temp.newest_plan(board uuid) returns text language plpgsql as $$
declare ln record; out text := '';
begin
  for ln in execute format('explain select l.* from boards b left join lateral (select t.id, t.title, t.last_at, t.last_character from thread_last t where t.board = b.id order by t.last_at desc limit 1) l on true where b.id = %L', board) loop
    out := out || E'\n' || ln."QUERY PLAN";
  end loop;
  return out;
end $$;

create function pg_temp.reads_the_index(plan text) returns boolean language sql as $$
  select plan like '%Index Scan using threads_board_last_at on threads%' and plan !~ '(Seq Scan on threads|Sort)'
$$;

do $$
declare busy uuid; other uuid; plan text;
begin
  insert into boards (slug, name) values ('fr-busy', 'Fr Busy') returning id into busy;
  insert into boards (slug, name) values ('fr-other', 'Fr Other') returning id into other;
  insert into threads (board, title, last_at) select busy, 'Fr busy ' || i, now() - i * interval '1 minute' from generate_series(1, 200) i;
  insert into threads (board, title, last_at) select other, 'Fr other ' || i, now() - i * interval '1 minute' from generate_series(1, 2000) i;
  analyze threads; analyze acts; analyze boards;
  plan := pg_temp.newest_plan(busy);
  if not pg_temp.reads_the_index(plan) then raise exception 'a board''s newest thread is not read from threads_board_last_at: %', plan; end if;
  -- The poison: with the index withheld the same check fails.
  drop index threads_board_last_at;
  if pg_temp.reads_the_index(pg_temp.newest_plan(busy)) then raise exception 'the index is dropped and the check still passes'; end if;
end $$;
