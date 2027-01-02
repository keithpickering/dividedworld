-- Acceptance for Task 3 of docs/plans/2027-01-01-whats-happening-plan.md: thread_posters, who posted in a thread.
-- One file, one case: it raises an exception when a check fails.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when undefined_function then raise; when others then return true; end $$;
create function pg_temp.page(who uuid, t uuid, n integer) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := thread_posters(t, n);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.row_(c uuid, name text, posts integer) returns jsonb language sql as $$
  select jsonb_build_object('character', c, 'name', name, 'posts', posts)
$$;

do $$
begin
  perform pg_temp.expect(to_regprocedure('public.thread_posters(uuid, integer)') is not null, 'not built yet: thread_posters(uuid, integer)');
end $$;

savepoint counting;
do $$
declare
  viewer uuid := tests.account('tp-viewer');
  ann uuid := tests.account('tp-ann');
  bob uuid := tests.account('tp-bob');
  most uuid := tests.character(ann, 'Tp Zed Most');
  beta uuid := tests.character(ann, 'Tp Beta');
  alpha uuid := tests.character(bob, 'Tp Alpha', 'alpha', now() - interval '1 day');
  card_only uuid := tests.character(bob, 'Tp Card Only');
  t uuid := tests.thread('Tp counted');
  gen boards%rowtype;
  p uuid;
  page jsonb;
  spun uuid;
begin
  select * into gen from boards where id = (select board from threads where id = t);
  p := tests.post(most, t, 'opening', now() - interval '60 minutes');
  perform tests.post(most, t, 'two', now() - interval '59 minutes');
  perform tests.post(most, t, 'three', now() - interval '58 minutes');
  perform tests.post(most, t, 'four', now() - interval '57 minutes');
  perform tests.post(beta, t, 'b1', now() - interval '56 minutes');
  perform tests.post(alpha, t, 'a1', now() - interval '55 minutes');
  -- What is not a post.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack) values ('tpplain', 'Tp Plain', 'salty', 'rare', 'cast', '{post}', interval '3 days', 1) on conflict do nothing;
  perform tests.act(card_only, 'card', t, '{"card": "tpplain", "message": "", "config": {}, "layer": 1}', p, now() - interval '51 minutes');
  perform tests.act(most, 'edit', t, '{"body": "edited"}', p, now() - interval '50 minutes');
  perform tests.act(alpha, 'unmask', t, '{"class": "alpha", "via": "act"}', null, now() - interval '49 minutes');
  perform tests.old_debut(alpha, t, null, now() - interval '48 minutes');

  page := pg_temp.page(viewer, t, 1);
  perform pg_temp.expect(page -> 'rows' = jsonb_build_array(pg_temp.row_(most, 'Tp Zed Most', 4), pg_temp.row_(alpha, 'Tp Alpha', 1), pg_temp.row_(beta, 'Tp Beta', 1)),
    'one row a character, most posts first then name, and no card, edit, unmask or announcement counted: ' || page::text);
  perform pg_temp.expect(page ->> 'total' = '3' and page ->> 'page' = '1' and jsonb_typeof(page -> 'unread') = 'number', 'total is the number of rows: ' || page::text);
  perform pg_temp.expect(page -> 'thread' = jsonb_build_object('id', t, 'title', 'Tp counted'), 'the answer names the thread: ' || page::text);
  perform pg_temp.expect(page -> 'board' = jsonb_build_object('id', gen.id, 'slug', gen.slug, 'name', gen.name), 'the answer names the board: ' || page::text);

  -- A thread spun from a post: its opening counts for the one who spun it.
  spun := (spin_written(p, beta, 'Tp spun', 'Discuss.', false, array[]::uuid[]) -> 'thread' ->> 'id')::uuid;
  perform tests.post(alpha, spun, 'reply');
  perform tests.post(alpha, spun, 'reply again');
  page := pg_temp.page(viewer, spun, 1);
  perform pg_temp.expect(page -> 'rows' = jsonb_build_array(pg_temp.row_(alpha, 'Tp Alpha', 2), pg_temp.row_(beta, 'Tp Beta', 1)), 'the opening of a spun thread counts for its spinner: ' || page::text);
end $$;
rollback to savepoint counting;

savepoint veiled;
do $$
declare
  viewer uuid := tests.account('tpv-viewer');
  author uuid := tests.character(tests.account('tpv-ann'), 'Tpv Author');
  wholly uuid := tests.character(tests.account('tpv-cat'), 'Tpv Wholly');
  caster uuid := tests.character(tests.account('tpv-bob'), 'Tpv Caster');
  t uuid := tests.thread('Tp veiled');
  anon characters%rowtype;
  p1 uuid; p2 uuid; p3 uuid; p uuid; play uuid;
  layer integer := 0;
  page jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) select 'Tpv Stand In', 'tpv-anonymous', 'anonymous', now() where not exists (select 1 from characters where staff_kind = 'anonymous');
  select * into anon from characters where staff_kind = 'anonymous';
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('tpveil', 'Tp Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict do nothing;
  p1 := tests.post(author, t, 'open', now() - interval '30 minutes');
  p2 := tests.post(author, t, 'veiled', now() - interval '29 minutes');
  p3 := tests.post(wholly, t, 'veiled too', now() - interval '28 minutes');
  foreach p in array array[p2, p3] loop
    play := tests.act(caster, 'card', t, '{"card": "tpveil", "message": "", "config": {}, "layer": 1}', p, now() - interval '20 minutes');
    insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', (select character from acts where id = p), now() + interval '1 day');
  end loop;

  page := pg_temp.page(viewer, t, 1);
  perform pg_temp.expect(page -> 'rows' = jsonb_build_array(pg_temp.row_(anon.id, anon.name, 2), pg_temp.row_(author, 'Tpv Author', 1)),
    'a veiled post counts for the stand-in and not for its author, and an author whose every post is veiled has no row: ' || page::text);
  perform pg_temp.expect(position(wholly::text in page::text) = 0, 'the wholly veiled author is nowhere in the answer: ' || page::text);
end $$;
rollback to savepoint veiled;

savepoint pages;
do $$
declare
  viewer uuid := tests.account('tpp-viewer');
  t uuid := tests.thread('Tp long');
  c uuid;
  page jsonb; one jsonb; two jsonb;
  i integer;
begin
  for i in 1..51 loop
    c := tests.character(tests.account('tpp-' || i), 'Tpp ' || lpad(i::text, 2, '0'));
    perform tests.post(c, t, 'x', now() - (60 - i) * interval '1 minute');
  end loop;
  one := pg_temp.page(viewer, t, 1);
  two := pg_temp.page(viewer, t, 2);
  perform pg_temp.expect(jsonb_array_length(one -> 'rows') = 50 and one ->> 'total' = '51' and one -> 'rows' -> 0 ->> 'name' = 'Tpp 01' and one -> 'rows' -> 49 ->> 'name' = 'Tpp 50', 'fifty to a page, equal counts by name: ' || one::text);
  perform pg_temp.expect(jsonb_array_length(two -> 'rows') = 1 and two ->> 'total' = '51' and two ->> 'page' = '2' and two -> 'rows' -> 0 ->> 'name' = 'Tpp 51', 'the second page holds the rest: ' || two::text);
  perform pg_temp.expect(pg_temp.page(viewer, t, 0) = one, 'page 0 reads as page 1');
  perform pg_temp.expect(pg_temp.page(viewer, t, 99) = two, 'a page past the end reads as the last');
end $$;
rollback to savepoint pages;

savepoint which;
do $$
declare
  viewer uuid := tests.account('tpw-viewer');
  poster uuid := tests.character(tests.account('tpw-bob'), 'Tpw Bob');
  bot uuid;
  t uuid := tests.thread('Tpw staffed');
  unlisted uuid := tests.thread('Tpw unlisted');
  updates uuid := tests.thread('Tpw updates');
  sys uuid := tests.thread('Tpw announcements');
  shut uuid; shut_thread uuid; kassie uuid; mv uuid;
  page jsonb;
  unread integer;
  answers boolean; page_answers boolean;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Tpw Bot', 'tpw-bot', 'persona', now()) returning id into bot;
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(bot, t, 'one', now() - interval '3 minutes');
  perform tests.post(bot, t, 'two', now() - interval '2 minutes');
  perform set_config('kayfabb.staff_writer', '', true);
  perform tests.post(poster, t, 'three', now() - interval '1 minute');
  insert into unlisted_threads (thread) values (unlisted);
  perform tests.post(poster, unlisted, 'quiet');
  insert into settings (key, value) values ('updatesThread', to_jsonb(updates)) on conflict (key) do update set value = excluded.value;
  perform tests.post(poster, updates, 'news');

  perform tests.become(viewer);
  perform follow_thread(t, true);
  unread := my_alerts_unread();
  perform tests.unbecome();
  perform pg_temp.expect(unread > 0, 'the fixture left the viewer something unread');

  page := pg_temp.page(viewer, t, 1);
  perform pg_temp.expect(page -> 'rows' = jsonb_build_array(pg_temp.row_(bot, 'Tpw Bot', 2), pg_temp.row_(poster, 'Tpw Bob', 1)), 'a staff character''s posts count as any character''s do: ' || page::text);
  perform pg_temp.expect((page ->> 'unread')::integer = unread, 'unread is my_alerts_unread(): ' || page::text);

  page := pg_temp.page(viewer, unlisted, 1);
  perform pg_temp.expect(page -> 'thread' = jsonb_build_object('id', unlisted, 'title', 'Tpw unlisted') and page -> 'rows' = jsonb_build_array(pg_temp.row_(poster, 'Tpw Bob', 1)),
    'an unlisted thread is answered: ' || coalesce(page::text, 'null'));
  perform pg_temp.expect(pg_temp.page(viewer, updates, 1) is null, 'the updates thread answers null');

  -- A thread still on a closed board: answered where thread_page answers.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Tpw Kassie', 'tpw-kassie', 'persona', now()) returning id into kassie;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(kassie, 'move', sys, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, created_by_act) values ('tpw-shut', 'Tpw Shut', mv) returning id into shut;
  insert into threads (board, title) values (shut, 'Tpw shut thread') returning id into shut_thread;
  perform tests.post(poster, shut_thread, 'left behind');
  perform set_config('kayfabb.move_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'move_end', sys, mv, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.move_end_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut), 'the fixture closed its board');
  perform tests.become(viewer);
  page_answers := thread_page(shut_thread, 1, null, 20, '{}') is not null;
  answers := thread_posters(shut_thread, 1) is not null;
  perform tests.unbecome();
  perform pg_temp.expect(answers = page_answers, 'a thread of a closed board is answered where thread_page answers it: thread_page ' || page_answers || ', thread_posters ' || answers);
end $$;
rollback to savepoint which;

do $$
declare
  viewer uuid := tests.account('tpr-viewer');
  t uuid := tests.thread('Tp refused');
begin
  perform pg_temp.expect(pg_temp.page(viewer, gen_random_uuid(), 1) is null, 'a thread that does not exist answers null');
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refused(format('select thread_posters(%L, 1)', t)), 'a caller who is not signed in is refused');
  perform tests.unbecome();
end $$;
