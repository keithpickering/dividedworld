-- Acceptance for Task 5 of docs/plans/2027-01-01-whats-happening-plan.md: the index's folders.
-- One file, one case: it raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.page(who uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := index_page();
  perform tests.unbecome();
  return got;
end $$;
-- Whether the caller's index says a board has new posts.
create function pg_temp.lit(who uuid, b uuid) returns boolean language plpgsql as $$
declare got jsonb := pg_temp.page(who);
begin
  perform pg_temp.expect(jsonb_typeof(got -> 'new_boards') = 'array', 'the index''s page holds new_boards, an array: ' || coalesce((got -> 'new_boards')::text, 'none'));
  return (got -> 'new_boards') ? b::text;
end $$;
create function pg_temp.board(slug_ text) returns uuid language sql as $$
  insert into boards (slug, name) values (slug_, initcap(slug_)) returning id
$$;
-- A thread on a board with one post by `by_`, at a time.
create function pg_temp.thread(on_board uuid, by_ uuid, at_ timestamptz default now() - interval '2 hours') returns uuid language plpgsql as $$
declare t uuid;
begin
  insert into threads (board, title) values (on_board, 'Iu ' || gen_random_uuid()) returning id into t;
  perform tests.post(by_, t, 'opening', at_);
  return t;
end $$;
create function pg_temp.read_all(who uuid, t uuid) returns void language plpgsql as $$
begin
  perform tests.become(who);
  perform mark_read(t, 1000);
  perform tests.unbecome();
end $$;
create function pg_temp.mark(who uuid, b uuid, at_ timestamptz) returns void language plpgsql as $$
begin
  perform tests.become(who);
  perform mark_posts_read(b, at_);
  perform tests.unbecome();
end $$;

do $$
declare
  ann uuid := tests.account('iu-ann');
  cat uuid := tests.account('iu-cat');
  bob uuid := tests.character(tests.account('iu-bob'), 'Iu Bob');
  b uuid := pg_temp.board('iu-main');
  quiet uuid := pg_temp.board('iu-quiet');
  one uuid := pg_temp.thread(b, bob);
  two uuid := pg_temp.thread(b, bob);
  page jsonb;
begin
  page := pg_temp.page(ann);
  perform pg_temp.expect((page ->> 'as_of')::timestamptz between now() and clock_timestamp(), 'as_of is the time of the read: ' || coalesce(page ->> 'as_of', 'no as_of'));
  perform pg_temp.expect(pg_temp.lit(ann, b), 'a board with a thread the caller has not read has new posts');
  perform pg_temp.expect(not pg_temp.lit(ann, quiet), 'a board with no thread has none');
  perform pg_temp.read_all(ann, one);
  perform pg_temp.expect(pg_temp.lit(ann, b), 'one thread still unread keeps the board lit');
  perform pg_temp.read_all(ann, two);
  perform pg_temp.expect(not pg_temp.lit(ann, b), 'a board whose every thread the caller has read to the end has none');
  perform pg_temp.expect(pg_temp.lit(cat, b), 'another account''s reading changes nothing');
  perform tests.post(bob, one, 'later', now() - interval '1 hour');
  perform pg_temp.expect(pg_temp.lit(ann, b), 'a post past the caller''s place lights the board again');
end $$;

do $$
declare
  ann uuid := tests.account('iu-own-ann');
  mine uuid := tests.character(ann, 'Iu Own Ann');
  b uuid := pg_temp.board('iu-own');
begin
  perform pg_temp.thread(b, mine);
  perform pg_temp.expect(pg_temp.lit(ann, b), 'whose Act it is does not matter: the caller''s own unread post lights its board');
end $$;

do $$
declare
  ann uuid := tests.account('iu-age-ann');
  bob uuid := tests.character(tests.account('iu-age-bob'), 'Iu Age Bob');
  stale uuid := pg_temp.board('iu-stale');
  recent uuid := pg_temp.board('iu-recent');
begin
  perform pg_temp.thread(stale, bob, now() - interval '91 days');
  perform pg_temp.thread(recent, bob, now() - interval '89 days');
  perform pg_temp.expect(not pg_temp.lit(ann, stale), 'unread threads whose last post is over 90 days old light nothing');
  perform pg_temp.expect(pg_temp.lit(ann, recent), 'one whose last post is 89 days old lights its board');
end $$;

do $$
declare
  ann uuid := tests.account('iu-mark-ann');
  cat uuid := tests.account('iu-mark-cat');
  bob uuid := tests.character(tests.account('iu-mark-bob'), 'Iu Mark Bob');
  b uuid := pg_temp.board('iu-marked');
  every_ uuid := pg_temp.board('iu-every');
  t uuid := pg_temp.thread(b, bob, now() - interval '3 hours');
  u uuid := pg_temp.thread(every_, bob, now() - interval '3 hours');
begin
  perform pg_temp.thread(b, bob, now() - interval '2 hours');
  perform pg_temp.mark(ann, b, now() - interval '150 minutes');
  perform pg_temp.expect(pg_temp.lit(ann, b), 'a mark earlier than one unread thread''s last post leaves the board lit');
  perform pg_temp.mark(ann, b, now() - interval '2 hours');
  perform pg_temp.expect(not pg_temp.lit(ann, b), 'a mark of the board no earlier than each unread thread''s last post puts it out');
  perform pg_temp.expect(pg_temp.lit(ann, every_), 'a mark of one board leaves another lit');
  perform pg_temp.expect(pg_temp.lit(cat, b), 'another account''s mark changes nothing');
  perform tests.post(bob, t, 'after the mark', now() - interval '1 hour');
  perform pg_temp.expect(pg_temp.lit(ann, b), 'a post after the mark puts the board back');
  perform pg_temp.mark(ann, null, now() - interval '1 hour');
  perform pg_temp.expect(not pg_temp.lit(ann, b) and not pg_temp.lit(ann, every_), 'a mark of every board no earlier than each last post puts them all out');
  perform tests.post(bob, u, 'after', now() - interval '30 minutes');
  perform pg_temp.expect(pg_temp.lit(ann, every_), 'a post after the mark of every board puts its board back');
end $$;

do $$
declare
  ann uuid := tests.account('iu-h-ann');
  bob uuid := tests.character(tests.account('iu-h-bob'), 'Iu H Bob');
  unlisted_b uuid := pg_temp.board('iu-unlisted');
  updates_b uuid := pg_temp.board('iu-updates');
  kassie uuid;
  sys uuid := tests.thread('Iu announcements');
  mv uuid;
  shut uuid;
  t uuid;
begin
  insert into threads (board, title) values (unlisted_b, 'Iu unlisted') returning id into t;
  insert into unlisted_threads (thread) values (t);
  perform tests.post(bob, t, 'unseen');
  insert into threads (board, title) values (updates_b, 'Iu updates') returning id into t;
  insert into settings (key, value) values ('updatesThread', to_jsonb(t)) on conflict (key) do update set value = excluded.value;
  perform tests.post(bob, t, 'news');

  insert into characters (name, staff, staff_kind, debuted_at) values ('Iu Kassie', 'iu-kassie', 'persona', now()) returning id into kassie;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(kassie, 'move', sys, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('iu-shut', 'Iu Shut', mv) returning id into shut;
  perform pg_temp.thread(shut, bob);
  -- The board is closed by the move's end alone: end_move would also move its threads off, and these reads must hold up for a thread still on a closed board.
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', sys, mv, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut) and exists (select 1 from threads where board = shut), 'the fixture closed its board, with its thread still on it');

  perform pg_temp.expect(not pg_temp.lit(ann, unlisted_b), 'an unlisted thread never lights a board');
  perform pg_temp.expect(not pg_temp.lit(ann, updates_b), 'the updates thread never lights a board');
  perform pg_temp.expect(not pg_temp.lit(ann, shut), 'a closed board is never lit');
end $$;
