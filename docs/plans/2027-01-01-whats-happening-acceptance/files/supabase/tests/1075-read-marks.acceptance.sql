-- Acceptance for Task 4 of docs/plans/2027-01-01-whats-happening-plan.md: the unread rule and the marks.
-- One file, one case: it raises an exception when a check fails. What already works is in 1075-read-marks.holds.acceptance.sql.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when undefined_function then raise; when others then return true; end $$;

-- A board of its own.
create function pg_temp.board(slug_ text) returns uuid language sql as $$
  insert into boards (slug, name) values (slug_, initcap(slug_)) returning id
$$;
-- A thread of `n` posts by `by_`, one an hour, the last an hour ago.
create function pg_temp.thread(on_board uuid, by_ uuid, n integer) returns uuid language plpgsql as $$
declare t uuid; i integer;
begin
  insert into threads (board, title) values (on_board, 'Rm ' || gen_random_uuid()) returning id into t;
  for i in 1..n loop perform tests.post(by_, t, 'post ' || i, now() - (n - i + 1) * interval '1 hour'); end loop;
  return t;
end $$;
-- A time after post `k` of such a thread of `n` posts, and before post k + 1.
create function pg_temp.after_post(n integer, k integer) returns timestamptz language sql as $$
  select now() - (n - k + 1) * interval '1 hour' + interval '30 minutes'
$$;
-- The place a board's page gives for a thread.
create function pg_temp.place(who uuid, slug_ text, t uuid) returns integer language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := board_page(slug_, 1, '{}');
  perform tests.unbecome();
  return (select (r ->> 'furthest_seq')::integer from jsonb_array_elements(got -> 'reading') r where r ->> 'thread' = t::text);
end $$;
create function pg_temp.read_to(who uuid, t uuid, seq integer) returns void language plpgsql as $$
begin
  perform tests.become(who);
  perform mark_read(t, seq);
  perform tests.unbecome();
end $$;
create function pg_temp.mark(who uuid, b uuid, at_ timestamptz) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := mark_posts_read(b, at_);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.unmark(who uuid, b uuid, at_ timestamptz, was_ timestamptz) returns boolean language plpgsql as $$
declare got boolean;
begin
  perform tests.become(who);
  got := unmark_posts_read(b, at_, was_);
  perform tests.unbecome();
  return got;
end $$;

do $$
begin
  perform pg_temp.expect(to_regprocedure('public.mark_posts_read(uuid, timestamptz)') is not null, 'not built yet: mark_posts_read(uuid, timestamptz)');
  perform pg_temp.expect(to_regprocedure('public.unmark_posts_read(uuid, timestamptz, timestamptz)') is not null, 'not built yet: unmark_posts_read(uuid, timestamptz, timestamptz)');
end $$;

savepoint answers;
do $$
declare
  ann uuid := tests.account('rm-a-ann');
  b uuid := pg_temp.board('rm-answers');
  first timestamptz := now() - interval '3 hours';
  later timestamptz := now() - interval '2 hours';
  got jsonb;
  board_ uuid;
begin
  foreach board_ in array array[b, null::uuid] loop
    got := pg_temp.mark(ann, board_, first);
    perform pg_temp.expect((got ->> 'at')::timestamptz = first and got ? 'was' and got ->> 'was' is null, 'a first mark answers itself and no mark before it: ' || got::text);
    got := pg_temp.mark(ann, board_, later);
    perform pg_temp.expect((got ->> 'at')::timestamptz = later and (got ->> 'was')::timestamptz = first, 'a later mark answers itself and the one before: ' || got::text);
    got := pg_temp.mark(ann, board_, first);
    perform pg_temp.expect((got ->> 'at')::timestamptz = later and (got ->> 'was')::timestamptz = later, 'an earlier time changes nothing and answers the mark in force as both: ' || got::text);
    got := pg_temp.mark(ann, board_, now() + interval '2 days');
    perform pg_temp.expect((got ->> 'at')::timestamptz between now() and clock_timestamp() and (got ->> 'was')::timestamptz = later, 'a time in the future is taken as now: ' || got::text);
  end loop;
  perform tests.become(ann);
  perform pg_temp.expect(pg_temp.refused(format('select mark_posts_read(%L, now())', gen_random_uuid())), 'a board that does not exist is refused');
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refused(format('select mark_posts_read(%L, now())', b)), 'a caller who is not signed in cannot mark a board');
  perform pg_temp.expect(pg_temp.refused('select mark_posts_read(null, now())'), 'a caller who is not signed in cannot mark every board');
  perform tests.unbecome();
end $$;
rollback to savepoint answers;

savepoint places;
do $$
declare
  ann uuid := tests.account('rm-p-ann');
  cat uuid := tests.account('rm-p-cat');
  bob uuid := tests.character(tests.account('rm-p-bob'), 'Rm P Bob');
  one uuid := pg_temp.board('rm-one');
  two uuid := pg_temp.board('rm-two');
  never uuid := pg_temp.thread(one, bob, 5);
  whole uuid := pg_temp.thread(one, bob, 3);
  read_on uuid := pg_temp.thread(one, bob, 5);
  other uuid := pg_temp.thread(two, bob, 5);
  reading_before jsonb; reads_before jsonb;
  got jsonb; after jsonb;
  page jsonb;
begin
  perform pg_temp.read_to(ann, read_on, 4);
  perform pg_temp.read_to(cat, never, 1);
  reading_before := (select jsonb_agg(to_jsonb(r) order by r.account, r.thread) from reading r);
  reads_before := (select jsonb_agg(to_jsonb(r) order by r.thread, r.reader) from thread_reads r);

  perform tests.become(ann);
  page := board_page('rm-one', 1, '{}');
  perform tests.unbecome();
  perform pg_temp.expect((page ->> 'as_of')::timestamptz between now() and clock_timestamp(), 'a board''s page says when it was read: ' || coalesce(page ->> 'as_of', 'no as_of'));
  perform pg_temp.expect(abs(extract(epoch from (page ->> 'as_of')::timestamptz - (page ->> 'new_since')::timestamptz) - 90 * 86400) <= 3600,
    'new_since is 90 days before as_of: ' || coalesce(page ->> 'new_since', 'no new_since'));

  -- Marked after the third post of `never`.
  got := pg_temp.mark(ann, one, pg_temp.after_post(5, 3));
  perform pg_temp.expect(pg_temp.place(ann, 'rm-one', never) = 3, 'a never-read thread marked after its third post has the place 3');
  perform pg_temp.expect(pg_temp.place(ann, 'rm-one', read_on) = 4, 'a thread read to 4 and marked after the third keeps the place 4');
  perform pg_temp.expect(coalesce(pg_temp.place(ann, 'rm-two', other), 0) = 0, 'a mark of one board moves nothing on another');
  perform pg_temp.expect(pg_temp.place(cat, 'rm-one', never) = 1, 'one account''s mark moves no other''s places');

  perform pg_temp.expect(pg_temp.unmark(ann, one, (got ->> 'at')::timestamptz - interval '1 second', null) = false, 'unmarking a time that is not the mark in force answers false');
  perform pg_temp.expect(pg_temp.place(ann, 'rm-one', never) = 3, 'and changes nothing');
  perform pg_temp.expect(pg_temp.unmark(ann, one, (got ->> 'at')::timestamptz, (got ->> 'was')::timestamptz) = true, 'unmarking the mark in force answers true');
  perform pg_temp.expect(coalesce(pg_temp.place(ann, 'rm-one', never), 0) = 0 and pg_temp.place(ann, 'rm-one', read_on) = 4, 'after unmarking the places are as before');

  got := pg_temp.mark(ann, one, pg_temp.after_post(5, 2));
  after := pg_temp.mark(ann, one, now());
  perform pg_temp.expect(pg_temp.place(ann, 'rm-one', never) = 5 and pg_temp.place(ann, 'rm-one', whole) = 3, 'marked after the last post, the place is the last');
  perform pg_temp.expect(pg_temp.unmark(ann, one, (after ->> 'at')::timestamptz, (after ->> 'was')::timestamptz), 'unmarking puts the mark before it back');
  perform pg_temp.expect(pg_temp.place(ann, 'rm-one', never) = 2, 'the earlier mark is in force again');
  perform pg_temp.unmark(ann, one, (got ->> 'at')::timestamptz, (got ->> 'was')::timestamptz);

  got := pg_temp.mark(ann, null, pg_temp.after_post(5, 3));
  perform pg_temp.expect(pg_temp.place(ann, 'rm-one', never) = 3 and pg_temp.place(ann, 'rm-two', other) = 3, 'a mark of every board moves every board''s threads');
  perform pg_temp.expect(pg_temp.unmark(ann, null, (got ->> 'at')::timestamptz, null), 'unmarking every board''s mark answers true');
  perform pg_temp.expect(coalesce(pg_temp.place(ann, 'rm-one', never), 0) = 0 and coalesce(pg_temp.place(ann, 'rm-two', other), 0) = 0, 'and removes it');

  perform pg_temp.mark(ann, one, now());
  perform pg_temp.mark(ann, null, now());
  perform pg_temp.expect((select jsonb_agg(to_jsonb(r) order by r.account, r.thread) from reading r) = reading_before, 'a mark leaves what each account has read as it was');
  perform pg_temp.expect((select jsonb_agg(to_jsonb(r) order by r.thread, r.reader) from thread_reads r) = reads_before, 'a mark leaves the threads'' readers as they were');
end $$;
rollback to savepoint places;

savepoint followed;
do $$
declare
  ann uuid := tests.account('rm-f-ann');
  bob uuid := tests.character(tests.account('rm-f-bob'), 'Rm F Bob');
  one uuid := pg_temp.board('rm-follow-one');
  two uuid := pg_temp.board('rm-follow-two');
  old_ uuid := pg_temp.thread(one, bob, 3);
  fresh uuid := pg_temp.thread(one, bob, 3);
  away uuid := pg_temp.thread(two, bob, 3);
  unread integer;
begin
  perform tests.post(bob, fresh, 'after the mark', now() - interval '1 minute');
  perform tests.become(ann);
  perform follow_thread(old_, true);
  perform follow_thread(fresh, true);
  perform follow_thread(away, true);
  perform pg_temp.expect((select count(*) from my_followed_threads) = 3, 'the fixture follows three threads with new posts');
  unread := my_alerts_unread();
  -- At the very time of the last post of `old_`: every new post of it is at or before the mark.
  perform mark_posts_read(one, now() - interval '1 hour');
  perform pg_temp.expect(not exists (select 1 from my_followed_threads where thread = old_), 'a followed thread whose every new post is at or before the mark is not listed');
  perform pg_temp.expect(exists (select 1 from my_followed_threads where thread = fresh), 'one with a later post is listed');
  perform pg_temp.expect(exists (select 1 from my_followed_threads where thread = away), 'a thread of an unmarked board is listed');
  perform pg_temp.expect(my_alerts_unread() = unread - 1, 'the unread count drops the same thread: ' || unread || ' then ' || my_alerts_unread());
  perform mark_posts_read(null, now());
  perform pg_temp.expect(not exists (select 1 from my_followed_threads), 'a mark of every board clears them all');
  perform pg_temp.expect(my_alerts_unread() = unread - 3, 'and the unread count drops all three: ' || unread || ' then ' || my_alerts_unread());
  perform tests.unbecome();
end $$;
rollback to savepoint followed;

savepoint both_marks;
do $$
declare
  ann uuid := tests.account('rm-l-ann');
  bob uuid := tests.character(tests.account('rm-l-bob'), 'Rm L Bob');
  one uuid := pg_temp.board('rm-later');
  t uuid := pg_temp.thread(one, bob, 5);
  got jsonb;
begin
  perform tests.become(ann);
  perform follow_thread(t, true);
  perform tests.unbecome();
  perform pg_temp.mark(ann, null, pg_temp.after_post(5, 3));
  got := pg_temp.mark(ann, one, pg_temp.after_post(5, 2));
  perform pg_temp.expect((got ->> 'at')::timestamptz = pg_temp.after_post(5, 2) and got ->> 'was' is null, 'a board''s mark may be earlier than the one for every board: ' || got::text);
  perform pg_temp.expect(pg_temp.place(ann, 'rm-later', t) = 3, 'the later of the two counts, here the one for every board');
  perform pg_temp.mark(ann, one, pg_temp.after_post(5, 4));
  perform pg_temp.expect(pg_temp.place(ann, 'rm-later', t) = 4, 'the later of the two counts, here the board''s');
  perform pg_temp.mark(ann, null, now());
  perform tests.become(ann);
  perform pg_temp.expect(not exists (select 1 from my_followed_threads where thread = t), 'a followed thread is judged by the later of the two marks');
  perform tests.unbecome();
end $$;
rollback to savepoint both_marks;

savepoint closed_board;
do $$
declare
  ann uuid := tests.account('rm-s-ann');
  sys uuid := tests.thread('Rm announcements');
  kassie uuid;
  mv uuid;
  shut uuid;
  at_ timestamptz := now() - interval '1 hour';
  got jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Rm Kassie', 'rm-kassie', 'persona', now()) returning id into kassie;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(kassie, 'move', sys, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('rm-shut', 'Rm Shut', mv) returning id into shut;
  perform end_move(mv, 'reversed', 'test');
  perform pg_temp.expect((select closed from boards_now where id = shut), 'the fixture closed its board');
  got := pg_temp.mark(ann, shut, at_);
  perform pg_temp.expect((got ->> 'at')::timestamptz = at_, 'a closed board may be marked: ' || got::text);
end $$;
rollback to savepoint closed_board;

do $$
declare
  ann uuid := tests.account('rm-c-ann');
begin
  perform pg_temp.mark(ann, null, now() - interval '1 hour');
  perform pg_temp.expect(to_regclass('public.read_marks') is not null, 'the marks are kept in read_marks');
  perform pg_temp.expect(not has_table_privilege('authenticated', 'public.read_marks', 'select, insert, update, delete')
    and not has_any_column_privilege('authenticated', 'public.read_marks', 'select, insert, update'), 'a signed-in player is granted nothing on read_marks');
  perform tests.become(ann);
  perform pg_temp.expect(pg_temp.refused('select * from read_marks'), 'a signed-in player cannot read read_marks');
  perform pg_temp.expect(pg_temp.refused('delete from read_marks'), 'a signed-in player cannot write read_marks');
  perform tests.unbecome();
end $$;
