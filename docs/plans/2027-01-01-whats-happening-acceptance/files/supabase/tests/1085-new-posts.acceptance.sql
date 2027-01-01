-- Acceptance for Task 6 of docs/plans/2027-01-01-whats-happening-plan.md: new_posts_page and following_page.
-- One file, one case: it raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when undefined_function then raise; when others then return true; end $$;
create function pg_temp.new_(who uuid, at_ timestamptz default null, id_ uuid default null) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := new_posts_page(at_, id_);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.following(who uuid, at_ timestamptz default null, id_ uuid default null) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := following_page(at_, id_);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.ids(page jsonb) returns uuid[] language plpgsql as $$
begin return array(select (r ->> 'id')::uuid from jsonb_array_elements(page -> 'threads') with ordinality x(r, i) order by i); end $$;
create function pg_temp.place(page jsonb, t uuid) returns integer language plpgsql as $$
begin return (select (r ->> 'furthest_seq')::integer from jsonb_array_elements(page -> 'reading') r where r ->> 'thread' = t::text); end $$;
create function pg_temp.board(slug_ text) returns uuid language sql as $$
  insert into boards (slug, name) values (slug_, initcap(slug_)) returning id
$$;
-- A thread of `n` posts by `by_`, a minute apart, the last at `last_`.
create function pg_temp.thread(on_board uuid, by_ uuid, n integer, last_ timestamptz) returns uuid language plpgsql as $$
declare t uuid; i integer;
begin
  insert into threads (board, title) values (on_board, 'Np ' || gen_random_uuid()) returning id into t;
  for i in 1..n loop perform tests.post(by_, t, 'post ' || i, last_ - (n - i) * interval '1 minute'); end loop;
  return t;
end $$;
-- What every answer of either read holds.
create function pg_temp.shape(page jsonb, what text) returns void language plpgsql as $$
declare r jsonb; who uuid; row_ thread_open%rowtype;
begin
  perform pg_temp.expect(jsonb_typeof(page -> 'threads') = 'array' and jsonb_typeof(page -> 'boards') = 'array' and jsonb_typeof(page -> 'reading') = 'array'
    and jsonb_typeof(page -> 'characters') = 'array' and jsonb_typeof(page -> 'unread') = 'number' and page ? 'older', what || ': the answer holds its parts: ' || page::text);
  perform pg_temp.expect((page ->> 'as_of')::timestamptz between now() and clock_timestamp(), what || ': as_of is the time of the read');
  perform pg_temp.expect(abs(extract(epoch from (page ->> 'as_of')::timestamptz - (page ->> 'new_since')::timestamptz) - 90 * 86400) <= 3600, what || ': new_since is 90 days before as_of');
  for r in select x from jsonb_array_elements(page -> 'threads') x loop
    -- thread_open holds thread_list's columns, for an unlisted thread too.
    select * into row_ from thread_open l where l.id = (r ->> 'id')::uuid;
    perform pg_temp.expect(r = to_jsonb(row_), what || ': each thread is a row as thread_list holds one: ' || r::text);
    foreach who in array array[row_.first_character, row_.last_character] loop
      perform pg_temp.expect(exists (select 1 from jsonb_array_elements(page -> 'characters') c where c ->> 'id' = who::text), what || ': characters has each row''s first and last character: ' || (page -> 'characters')::text);
    end loop;
    perform pg_temp.expect(exists (select 1 from jsonb_array_elements(page -> 'boards') b join boards n on n.id = (r ->> 'board')::uuid
      where b = jsonb_build_object('id', n.id, 'slug', n.slug, 'name', n.name)), what || ': boards names each row''s board: ' || (page -> 'boards')::text);
  end loop;
end $$;

do $$
begin
  perform pg_temp.expect(to_regprocedure('public.new_posts_page(timestamptz, uuid)') is not null, 'not built yet: new_posts_page(timestamptz, uuid)');
  perform pg_temp.expect(to_regprocedure('public.following_page(timestamptz, uuid)') is not null, 'not built yet: following_page(timestamptz, uuid)');
end $$;

savepoint news;
do $$
declare
  ann uuid := tests.account('np-ann');
  bob uuid := tests.character(tests.account('np-bob'), 'Np Bob');
  one uuid := pg_temp.board('np-one');
  two uuid := pg_temp.board('np-two');
  unread uuid; part uuid; done uuid; stale uuid; marked uuid; hidden uuid; updates uuid; closed_ uuid;
  kassie uuid; sys uuid; mv uuid; shut uuid;
  page jsonb;
  alerts integer;
begin
  unread := pg_temp.thread(one, bob, 3, now() - interval '3 hours');
  part := pg_temp.thread(two, bob, 5, now() - interval '1 hour');
  done := pg_temp.thread(one, bob, 3, now() - interval '2 hours');
  stale := pg_temp.thread(one, bob, 2, now() - interval '91 days');
  marked := pg_temp.thread(pg_temp.board('np-marked'), bob, 2, now() - interval '5 hours');
  insert into threads (board, title) values (one, 'Np unlisted') returning id into hidden;
  insert into unlisted_threads (thread) values (hidden);
  perform tests.post(bob, hidden, 'unseen');
  insert into threads (board, title) values (one, 'Np updates') returning id into updates;
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates)) on conflict (key) do update set value = excluded.value;
  perform tests.post(bob, updates, 'news');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Np Kassie', 'np-kassie', 'persona', now()) returning id into kassie;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  -- The move sits in the unlisted thread, so that it is no row itself.
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(kassie, 'move', hidden, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('np-shut', 'Np Shut', mv) returning id into shut;
  closed_ := pg_temp.thread(shut, bob, 2, now() - interval '1 hour');
  -- The board is closed by the move's end alone: end_move would also move its threads off, and these reads must hold up for a thread still on a closed board.
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', hidden, mv, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut) and (select board from threads where id = closed_) = shut, 'the fixture closed its board, with its thread still on it');

  perform tests.become(ann);
  perform mark_read(part, 2);
  perform mark_read(done, 3);
  perform mark_posts_read((select board from threads where id = marked), now() - interval '4 hours');
  perform tests.unbecome();

  -- Something for the unread count to hold.
  perform tests.become(ann);
  perform follow_thread(unread, true);
  alerts := my_alerts_unread();
  perform tests.unbecome();
  perform pg_temp.expect(alerts > 0, 'the fixture left the caller something unread');

  page := pg_temp.new_(ann);
  perform pg_temp.expect((page ->> 'unread')::integer = alerts, 'new posts: unread is my_alerts_unread(): ' || (page ->> 'unread'));
  perform pg_temp.expect(pg_temp.ids(page) = array[part, unread], 'every listed thread with new posts on any open board, newest last post first, and no other: ' || pg_temp.ids(page)::text
    || ' wanted ' || array[part, unread]::text);
  perform pg_temp.shape(page, 'new posts');
  perform pg_temp.expect(pg_temp.place(page, part) = 2, 'reading holds the place of a thread read in part: ' || (page -> 'reading')::text);
  perform pg_temp.expect(page -> 'older' = 'null'::jsonb, 'with nothing further there is no older');

  perform tests.become(ann);
  perform mark_posts_read(two, now() - interval '62 minutes');
  perform tests.unbecome();
  page := pg_temp.new_(ann);
  perform pg_temp.expect(pg_temp.place(page, part) = 3, 'a mark moves the place reading holds: ' || (page -> 'reading')::text);

  perform tests.become(ann);
  perform mark_posts_read(null, now());
  perform tests.unbecome();
  page := pg_temp.new_(ann);
  perform pg_temp.expect(pg_temp.ids(page) = '{}'::uuid[], 'after a mark of every board nothing is new: ' || page::text);
end $$;
rollback to savepoint news;

savepoint follows;
do $$
declare
  ann uuid := tests.account('fp-ann');
  cat uuid := tests.account('fp-cat');
  mine uuid := tests.character(ann, 'Fp Ann');
  bob uuid := tests.character(tests.account('fp-bob'), 'Fp Bob');
  b uuid := pg_temp.board('fp-one');
  started uuid; dropped uuid; chosen uuid; old_ uuid; other uuid;
  hidden uuid; closed_ uuid; shut uuid; kassie uuid; mv uuid;
  -- The move's own thread, which nobody follows: its Acts would move a followed thread's last post time.
  sys uuid := tests.thread('Fp announcements');
  page jsonb; again jsonb;
  alerts integer;
begin
  started := pg_temp.thread(b, mine, 1, now() - interval '5 hours');
  perform tests.post(bob, started, 'reply', now() - interval '1 hour');
  dropped := pg_temp.thread(b, mine, 1, now() - interval '4 hours');
  chosen := pg_temp.thread(b, bob, 3, now() - interval '2 hours');
  old_ := pg_temp.thread(b, bob, 2, now() - interval '100 days');
  other := pg_temp.thread(b, bob, 1, now() - interval '30 minutes');

  hidden := pg_temp.thread(b, bob, 1, now() - interval '3 hours');
  insert into unlisted_threads (thread) values (hidden);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fp Kassie', 'fp-kassie', 'persona', now()) returning id into kassie;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(kassie, 'move', sys, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('fp-shut', 'Fp Shut', mv) returning id into shut;
  closed_ := pg_temp.thread(shut, bob, 1, now() - interval '90 minutes');
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', sys, mv, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut) and (select board from threads where id = closed_) = shut, 'the fixture closed its board, with its thread still on it');

  perform tests.become(ann);
  perform follow_thread(hidden, true);
  perform follow_thread(closed_, true);
  perform follow_thread(dropped, false);
  perform follow_thread(chosen, true);
  perform follow_thread(old_, true);
  perform mark_read(chosen, 3);
  perform tests.unbecome();

  perform tests.become(ann);
  alerts := my_alerts_unread();
  perform tests.unbecome();
  perform pg_temp.expect(alerts > 0, 'the fixture left the caller something unread');

  page := pg_temp.following(ann);
  perform pg_temp.expect(pg_temp.ids(page) @> array[hidden], 'a followed thread is listed even where it is unlisted: ' || pg_temp.ids(page)::text);
  perform pg_temp.expect(pg_temp.ids(page) @> array[closed_], 'a followed thread is listed even where its board is closed: ' || pg_temp.ids(page)::text);
  perform pg_temp.expect(pg_temp.ids(page) = array[started, closed_, chosen, hidden, old_],
    'every thread the caller follows, with new posts or none, newest last post first, less one followed by default and then unfollowed: ' || pg_temp.ids(page)::text || ' wanted ' || array[started, closed_, chosen, hidden, old_]::text);
  perform pg_temp.expect((page ->> 'unread')::integer = alerts, 'following: unread is my_alerts_unread(): ' || (page ->> 'unread'));
  perform pg_temp.shape(page, 'following');
  perform pg_temp.expect(pg_temp.place(page, chosen) = 3, 'reading holds the place of a followed thread: ' || (page -> 'reading')::text);

  perform tests.become(cat);
  perform follow_thread(other, true);
  perform follow_thread(chosen, false);
  perform follow_thread(dropped, true);
  perform tests.unbecome();
  again := pg_temp.following(ann);
  perform pg_temp.expect(again -> 'threads' = page -> 'threads', 'another account''s follows change nothing: ' || again::text);
end $$;
rollback to savepoint follows;

savepoint paging;
do $$
declare
  ann uuid := tests.account('pg-ann');
  bob uuid := tests.character(tests.account('pg-bob'), 'Pg Bob');
  b uuid := pg_temp.board('pg-one');
  made uuid[] := '{}';
  t uuid;
  i integer;
  one jsonb; two jsonb;
  read_ text;
begin
  -- The 50th and 51st newest share one last post time, across the page's end.
  for i in 1..51 loop
    t := pg_temp.thread(b, bob, 1, now() - least(i, 50) * interval '1 minute');
    made := made || t;
    perform tests.become(ann);
    perform follow_thread(t, true);
    perform tests.unbecome();
  end loop;
  foreach read_ in array array['new posts', 'following'] loop
    if read_ = 'new posts' then one := pg_temp.new_(ann); else one := pg_temp.following(ann); end if;
    perform pg_temp.expect(cardinality(pg_temp.ids(one)) = 50, read_ || ': with 51 threads the first answer has 50: ' || cardinality(pg_temp.ids(one)));
    perform pg_temp.expect(one -> 'older' ->> 'at' is not null and one -> 'older' ->> 'id' is not null, read_ || ': and an older: ' || coalesce((one -> 'older')::text, 'none'));
    perform pg_temp.expect((pg_temp.ids(one))[1:49] = made[1:49], read_ || ': newest last post first');
    if read_ = 'new posts' then two := pg_temp.new_(ann, (one -> 'older' ->> 'at')::timestamptz, (one -> 'older' ->> 'id')::uuid);
    else two := pg_temp.following(ann, (one -> 'older' ->> 'at')::timestamptz, (one -> 'older' ->> 'id')::uuid); end if;
    perform pg_temp.expect(cardinality(pg_temp.ids(two)) = 1 and two -> 'older' = 'null'::jsonb, read_ || ': the next has the one left and no older: ' || two::text);
    perform pg_temp.expect((select count(distinct x) from unnest(pg_temp.ids(one) || pg_temp.ids(two)) x) = 51, read_ || ': no thread is in both, and two with one last post time are both listed once');
  end loop;
end $$;
rollback to savepoint paging;

do $$
begin
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refused('select new_posts_page(null, null)'), 'a caller who is not signed in is refused new posts');
  perform pg_temp.expect(pg_temp.refused('select following_page(null, null)'), 'a caller who is not signed in is refused the followed threads');
  perform tests.unbecome();
end $$;
