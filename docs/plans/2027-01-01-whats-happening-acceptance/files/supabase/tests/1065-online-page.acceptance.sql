-- Acceptance for Task 2 of docs/plans/2027-01-01-whats-happening-plan.md: online_page, who is doing what.
-- One file, one case: it raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when undefined_function then raise; when others then return true; end $$;
create function pg_temp.page(who uuid, n integer) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := online_page(n);
  perform tests.unbecome();
  return got;
end $$;
-- A new player's character, come to a place.
create function pg_temp.arrive(label text, kind text, place uuid) returns uuid language plpgsql as $$
declare who uuid := tests.account('op-' || label); c uuid := tests.character(who, 'Op ' || label);
begin
  perform tests.become(who);
  perform here(kind, place, c);
  perform tests.unbecome();
  return c;
end $$;
create function pg_temp.row_of(page jsonb, c uuid) returns jsonb language plpgsql as $$
begin return (select r from jsonb_array_elements(page -> 'rows') r where r ->> 'id' = c::text); end $$;
create function pg_temp.ids(page jsonb) returns uuid[] language plpgsql as $$
begin return array(select (r ->> 'id')::uuid from jsonb_array_elements(page -> 'rows') with ordinality x(r, i) order by i); end $$;

do $$
begin
  perform pg_temp.expect(to_regprocedure('public.online_page(integer)') is not null, 'not built yet: online_page(integer)');
end $$;

savepoint places;
do $$
declare
  viewer uuid := tests.account('op-viewer');
  t uuid := tests.thread('Op thread');
  b boards%rowtype;
  kinds text[] := array['thread', 'board', 'index', 'profile', 'search', 'new', 'online', 'elsewhere'];
  kind text;
  c uuid;
  made uuid[] := '{}';
  poster uuid := tests.character(tests.account('op-poster'), 'Op Poster');
  followed uuid := tests.thread('Op followed');
  unread integer;
  page jsonb;
  r jsonb;
  want jsonb;
  ref jsonb;
  i integer;
begin
  select * into b from boards where id = (select board from threads where id = t);
  ref := jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name);
  foreach kind in array kinds loop
    c := pg_temp.arrive(kind, kind, case kind when 'thread' then t when 'board' then b.id end);
    made := made || c;
  end loop;
  -- The first made came online last, and the last two at the same moment.
  for i in 1..8 loop
    update presence set online_since = now() - least(i, 7) * interval '10 seconds' where character = made[i];
  end loop;

  -- Something for the viewer's unread count to hold.
  perform tests.post(poster, followed, 'news', now() - interval '1 minute');
  perform tests.become(viewer);
  perform follow_thread(followed, true);
  unread := my_alerts_unread();
  perform tests.unbecome();
  perform pg_temp.expect(unread > 0, 'the fixture left the viewer something unread');

  page := pg_temp.page(viewer, 1);
  perform pg_temp.expect((page ->> 'unread')::integer = unread, 'unread is my_alerts_unread(): ' || page::text);
  perform pg_temp.expect(page ->> 'total' = '8' and page ->> 'page' = '1' and jsonb_array_length(page -> 'rows') = 8, 'everyone online is listed and counted: ' || page::text);
  perform pg_temp.expect(
    pg_temp.ids(page) = array[least(made[7], made[8]), greatest(made[7], made[8]), made[6], made[5], made[4], made[3], made[2], made[1]],
    'rows are ordered by when each came online, then by id: ' || (page -> 'rows')::text);

  for i in 1..8 loop
    r := pg_temp.row_of(page, made[i]);
    want := case kinds[i]
      when 'thread' then jsonb_build_object('kind', 'thread', 'thread', jsonb_build_object('id', t, 'title', 'Op thread'), 'board', ref)
      when 'board' then jsonb_build_object('kind', 'board', 'board', ref)
      else jsonb_build_object('kind', kinds[i]) end;
    perform pg_temp.expect(r -> 'at' = want, kinds[i] || ': the row says where its character is, wanted ' || want::text || ', got ' || coalesce(r::text, 'no row'));
    perform pg_temp.expect(r ->> 'group' is null, kinds[i] || ': a character with no group has none, left out or null: ' || r::text);
    perform pg_temp.expect(r ->> 'name' = 'Op ' || kinds[i] and r -> 'staff' = 'false'::jsonb, kinds[i] || ': the row names its character and says it is not staff: ' || r::text);
  end loop;

  perform pg_temp.expect(page::text !~ '\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}', 'no key of the answer holds a time: ' || page::text);
  perform pg_temp.expect(page::text !~ '"(online_since|place_since|seen_at|since|seen)"', 'no key of the answer is a time: ' || page::text);

  perform pg_temp.expect(pg_temp.page(viewer, 0) = page, 'page 0 reads as page 1');
  perform pg_temp.expect(pg_temp.page(viewer, 999) = page, 'a page past the end reads as the last');
end $$;
rollback to savepoint places;

savepoint gone;
do $$
declare
  viewer uuid := tests.account('op-g-viewer');
  shown uuid := pg_temp.arrive('shown', 'index', null);
  stale uuid := pg_temp.arrive('stale', 'index', null);
  hidden uuid := pg_temp.arrive('hidden', 'index', null);
  retired uuid := pg_temp.arrive('retired', 'index', null);
  pounded uuid := pg_temp.arrive('pounded', 'index', null);
  page jsonb;
begin
  update presence set seen_at = now() - interval '6 minutes', online_since = now() - interval '20 minutes' where character = stale;
  insert into presence_hidden (character) values (hidden);
  update characters set retired_at = now() where id = retired;
  perform tests.become((select owner from characters where id = pounded));
  perform give_up(pounded);
  perform tests.unbecome();
  perform pg_temp.expect(exists (select 1 from pound_stays where character = pounded), 'the fixture put a character in the Pound');

  page := pg_temp.page(viewer, 1);
  perform pg_temp.expect(pg_temp.row_of(page, shown) is not null, 'a character seen within the window is listed: ' || page::text);
  perform pg_temp.expect(pg_temp.row_of(page, stale) is null, 'a character last seen longer ago than the window is not listed');
  perform pg_temp.expect(pg_temp.row_of(page, hidden) is null, 'a hidden character is not listed');
  perform pg_temp.expect(pg_temp.row_of(page, retired) is null, 'a retired character is not listed');
  perform pg_temp.expect(pg_temp.row_of(page, pounded) is null, 'a character in the Pound is not listed');
  perform pg_temp.expect(page ->> 'total' = '1', 'total counts none of those left out: ' || page::text);
end $$;
rollback to savepoint gone;

savepoint elsewhere;
do $$
declare
  viewer uuid := tests.account('op-e-viewer');
  unlisted uuid := tests.thread('Op unlisted');
  updates uuid := tests.thread('Op updates');
  kassie uuid;
  sys uuid := tests.thread('Op announcements');
  mv uuid;
  shut uuid;
  shut_thread uuid;
  who uuid[] := '{}';
  labels text[] := array['an unlisted thread', 'the updates thread', 'a thread of a closed board', 'the page of a closed board'];
  page jsonb;
  i integer;
begin
  insert into unlisted_threads (thread) values (unlisted);
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates)) on conflict (key) do update set value = excluded.value;

  -- A board made by a move that is then ended is a closed one.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Op Kassie', 'op-kassie', 'persona', now()) returning id into kassie;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(kassie, 'move', sys, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('op-shut', 'Op Shut', mv) returning id into shut;
  insert into threads (board, title) values (shut, 'Op shut thread') returning id into shut_thread;
  -- The board is closed by the move's end alone: end_move would also move its threads off, and these reads must hold up for a thread still on a closed board.
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', sys, mv, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut) and (select board from threads where id = shut_thread) = shut, 'the fixture closed its board, with its thread still on it');

  who := array[
    pg_temp.arrive('in-unlisted', 'thread', unlisted),
    pg_temp.arrive('in-updates', 'thread', updates),
    pg_temp.arrive('in-shut-thread', 'thread', shut_thread),
    pg_temp.arrive('on-shut-board', 'board', shut)];

  page := pg_temp.page(viewer, 1);
  for i in 1..4 loop
    perform pg_temp.expect(pg_temp.row_of(page, who[i]) -> 'at' = '{"kind": "elsewhere"}'::jsonb, 'a character in ' || labels[i] || ' is only elsewhere: ' || coalesce(pg_temp.row_of(page, who[i])::text, 'no row'));
  end loop;
  perform pg_temp.expect(position(unlisted::text in page::text) = 0 and position(updates::text in page::text) = 0 and position(shut_thread::text in page::text) = 0 and position(shut::text in page::text) = 0
    and page::text !~ 'Op (unlisted|updates|shut thread|Shut)', 'nothing of a hidden place reaches the answer: ' || page::text);
end $$;
rollback to savepoint elsewhere;

savepoint paging;
do $$
declare
  viewer uuid := tests.account('op-p-viewer');
  made uuid[] := '{}';
  c uuid;
  one jsonb; two jsonb;
  i integer;
begin
  for i in 1..51 loop
    c := pg_temp.arrive('p' || i, 'index', null);
    update presence set online_since = now() - (60 - i) * interval '1 second' where character = c;
    made := made || c;
  end loop;
  one := pg_temp.page(viewer, 1);
  two := pg_temp.page(viewer, 2);
  perform pg_temp.expect(pg_temp.ids(one) = made[1:50] and one ->> 'total' = '51' and one ->> 'page' = '1', 'fifty rows to a page, and total counts every page''s rows: ' || one::text);
  perform pg_temp.expect(pg_temp.ids(two) = made[51:51] and two ->> 'total' = '51' and two ->> 'page' = '2', 'the second page holds the rest: ' || two::text);
  perform pg_temp.expect(pg_temp.page(viewer, 0) = one, 'page 0 reads as page 1 where there are two pages');
  perform pg_temp.expect(pg_temp.page(viewer, 999) = two, 'a page past the end reads as the last where there are two pages');
end $$;
rollback to savepoint paging;

savepoint personas;
do $$
declare
  viewer uuid := tests.account('op-s-viewer');
  early uuid; late uuid;
  busy uuid; idle uuid; quiet uuid;
  b boards%rowtype;
  older uuid := tests.thread('Op staff older');
  newest uuid := tests.thread('Op staff newest');
  unlisted uuid := tests.thread('Op staff unlisted');
  page jsonb; r jsonb; box jsonb;
begin
  select * into b from boards where id = (select board from threads where id = newest);
  insert into unlisted_threads (thread) values (unlisted);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Op Busy Bot', 'op-busy', 'persona', now()) returning id into busy;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Op Idle Bot', 'op-idle', 'persona', now()) returning id into idle;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Op Quiet Bot', 'op-quiet', 'persona', now()) returning id into quiet;
  insert into staff_sessions (day, staff, starts_at, ends_at)
  values ((now() at time zone 'utc')::date, 'op-busy', now() - interval '30 minutes', now() + interval '1 hour'),
         ((now() at time zone 'utc')::date, 'op-idle', now() - interval '20 minutes', now() + interval '1 hour'),
         ((now() at time zone 'utc')::date, 'op-quiet', now() - interval '10 minutes', now() + interval '1 hour');
  perform set_config('kayfabb.staff_writer', 'on', true);
  -- The busy one: an older listed thread, then a newer one, then a hidden one last of all.
  perform tests.post(busy, older, 'one', now() - interval '3 minutes');
  perform tests.post(busy, newest, 'two', now() - interval '2 minutes');
  perform tests.post(busy, unlisted, 'three', now() - interval '1 minute');
  -- The idle one posted before the window; the quiet one only in an unlisted thread.
  perform tests.post(idle, older, 'long ago', now() - interval '10 minutes');
  perform tests.post(quiet, unlisted, 'hidden', now() - interval '1 minute');
  perform set_config('kayfabb.staff_writer', '', true);
  early := pg_temp.arrive('early', 'index', null);
  late := pg_temp.arrive('late', 'index', null);
  update presence set online_since = now() - interval '1 hour' where character = early;

  perform tests.become(viewer);
  box := presence_box('index', null);
  perform tests.unbecome();
  perform pg_temp.expect((select count(*) from jsonb_array_elements(box -> 'names') n where (n ->> 'id')::uuid in (busy, idle, quiet)) = 3, 'the fixture put three personas in session: ' || box::text);

  page := pg_temp.page(viewer, 1);
  perform pg_temp.expect(pg_temp.ids(page) = array(select (n ->> 'id')::uuid from jsonb_array_elements(box -> 'names') with ordinality x(n, i) order by i) and page ->> 'total' = '5',
    'each persona in session is listed once, where the index''s box names it: ' || page::text);
  r := pg_temp.row_of(page, busy);
  perform pg_temp.expect(r -> 'staff' = 'true'::jsonb and r -> 'at' = jsonb_build_object('kind', 'thread', 'thread', jsonb_build_object('id', newest, 'title', 'Op staff newest'),
    'board', jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name)), 'a persona is at the newest listed thread it posted in within the window: ' || coalesce(r::text, 'no row'));
  perform pg_temp.expect(pg_temp.row_of(page, idle) -> 'at' = '{"kind": "duty"}'::jsonb, 'a persona whose posts are older than the window is on duty: ' || coalesce(pg_temp.row_of(page, idle)::text, 'no row'));
  perform pg_temp.expect(pg_temp.row_of(page, quiet) -> 'at' = '{"kind": "duty"}'::jsonb, 'a persona that posted only in an unlisted thread is on duty: ' || coalesce(pg_temp.row_of(page, quiet)::text, 'no row'));
  perform pg_temp.expect(position(unlisted::text in page::text) = 0 and page::text !~ 'Op staff unlisted', 'nothing of the unlisted thread reaches the answer: ' || page::text);
end $$;
rollback to savepoint personas;

do $$
begin
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refused('select online_page(1)'), 'a caller who is not signed in is refused');
  perform tests.unbecome();
end $$;
