-- [holds] Acceptance: a handover with no saved row answers handoff_facts of the served season as it is now, and every other key of admin_queue's to-dos and of
-- predecessor_handoff stays as it is (docs/plans/2026-12-28-post-counts-plan.md, Task 2).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.board(of_slug text) returns uuid language sql as $$ select id from boards where slug = of_slug $$;
create function pg_temp.posts(by_c uuid, on_slug text, n integer, at timestamptz) returns void language plpgsql as $$
declare t uuid;
begin
  insert into threads (board, title) values (pg_temp.board(on_slug), 'Thread on ' || on_slug || ' ' || gen_random_uuid()) returning id into t;
  for i in 1..n loop perform tests.post(by_c, t, 'Post ' || i, at); end loop;
end $$;
create function pg_temp.handover(from_staff text, to_staff text, why text) returns bigint language plpgsql as $$
declare
  s bigint := (select id from seasons where ends_at is null);
  made bigint;
begin
  update seasons set boss = to_staff where id = s;
  insert into season_handovers (season, outgoing, boss, how, cause) values (s, from_staff, to_staff, 'rotation', why) returning id into made;
  return made;
end $$;
create function pg_temp.todos() returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select id from auth.users where email = 'sn-admin@test.invalid'));
  r := admin_queue() -> 'todos';
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.pred() returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  r := predecessor_handoff();
  perform tests.unbecome();
  return r;
end $$;
-- One to-do, every key: the facts as handoff_facts of the served season answers them.
create function pg_temp.todo_is(of_handover bigint, why text, season_number integer, from_staff text, from_name text, to_staff text, to_name text, note text, served bigint, what text) returns void language plpgsql as $$
declare
  x jsonb := (select t from jsonb_array_elements(pg_temp.todos()) t where (t ->> 'handover')::bigint = of_handover);
  keys text[];
begin
  select array_agg(k order by k) into keys from jsonb_object_keys(x) k;
  if keys is distinct from array['boss', 'bossName', 'bossPronouns', 'bossWas', 'cause', 'facts', 'handover', 'how', 'landedAt', 'note', 'outgoing', 'outgoingName', 'outgoingOffice', 'outgoingPronouns', 'season'] then
    raise exception '%: the to-do''s keys changed: %', what, x;
  end if;
  if x ->> 'cause' is distinct from why or (x ->> 'season')::integer is distinct from season_number or x ->> 'boss' is distinct from to_staff or x ->> 'bossName' is distinct from to_name
     or x ->> 'outgoing' is distinct from from_staff or x ->> 'outgoingName' is distinct from from_name or x ->> 'how' is distinct from 'rotation' or x ->> 'note' is distinct from note
     or (x ->> 'landedAt')::timestamptz is distinct from (select landed_at from season_handovers where id = of_handover)
     or x -> 'bossPronouns' is distinct from coalesce((select to_jsonb(p.pronouns) from character_profiles p join characters c on c.id = p.character where c.staff = to_staff), 'null'::jsonb)
     or x -> 'outgoingPronouns' is distinct from coalesce((select to_jsonb(p.pronouns) from character_profiles p join characters c on c.id = p.character where c.staff = from_staff), 'null'::jsonb)
     or x -> 'bossWas' is distinct from 'null'::jsonb or x ->> 'outgoingOffice' is distinct from 'member' then
    raise exception '%: the to-do changed: %', what, x;
  end if;
  if x -> 'facts' is distinct from handoff_facts(served) then
    raise exception '%: the to-do''s facts are not what handoff_facts of the served season answers now: %', what, x -> 'facts';
  end if;
end $$;
create function pg_temp.pred_is(from_staff text, season_number integer, note text, served bigint, what text) returns void language plpgsql as $$
declare
  x jsonb := pg_temp.pred();
begin
  if x is distinct from jsonb_build_object('staff', from_staff, 'season', season_number, 'note', note, 'facts', handoff_facts(served)) then
    raise exception '%: predecessor_handoff answered %', what, x;
  end if;
end $$;

do $$
declare
  author uuid;
  s1 bigint;
  s2 bigint;
  rollover bigint;
  departure bigint;
  before_facts jsonb;
begin
  insert into admins (account) values (tests.account('sn-admin'));
  author := tests.character(tests.account('sn-author'), 'Sn Author');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Sn One', 'sn-one', 'persona', now()), ('Sn Two', 'sn-two', 'persona', now()), ('Sn Three', 'sn-three', 'persona', now());
  insert into boards (slug, name) values ('sn-busy', 'Sn Busy'), ('sn-quiet', 'Sn Quiet');
  update seasons set starts_at = now() - interval '40 days', ends_at = now() - interval '20 days', boss = 'sn-one' where ends_at is null returning id into s1;
  insert into seasons (number, starts_at, boss) values (2, now() - interval '20 days', 'sn-two') returning id into s2;
  perform pg_temp.posts(author, 'sn-busy', 3, now() - interval '30 days');
  perform pg_temp.posts(author, 'sn-quiet', 2, now() - interval '10 days');
  insert into handoffs (season, staff, farewell, note) values (s1, 'sn-one', 'Bye.', 'Note of season one.');

  -- No handover, no predecessor and no to-do.
  perform pg_temp.expect(pg_temp.pred() is null, 'predecessor_handoff answers with no handover');
  perform pg_temp.expect(pg_temp.todos() = '[]'::jsonb, 'a to-do with no handover');

  -- Neither handover here has a saved row.
  alter table season_handovers disable trigger season_handovers_facts;

  -- A roll-over: the served season is the one before.
  rollover := pg_temp.handover('sn-one', 'sn-two', 'rollover');
  perform pg_temp.expect(not exists (select 1 from handover_facts where handover = rollover), 'setup: the roll-over has a saved row');
  perform pg_temp.expect(handoff_facts(s1) is distinct from handoff_facts(s2), 'setup: the two seasons answer the same facts');
  perform pg_temp.todo_is(rollover, 'rollover', 2, 'sn-one', 'Sn One', 'sn-two', 'Sn Two', 'Note of season one.', s1, 'a roll-over with no row');
  perform pg_temp.pred_is('sn-one', 1, 'Note of season one.', s1, 'a roll-over with no row');
  before_facts := handoff_facts(s1);
  update boards set name = 'Sn Busy, renamed' where slug = 'sn-busy';
  perform pg_temp.expect(handoff_facts(s1) is distinct from before_facts, 'setup: the rename changed nothing');
  perform pg_temp.todo_is(rollover, 'rollover', 2, 'sn-one', 'Sn One', 'sn-two', 'Sn Two', 'Note of season one.', s1, 'a roll-over with no row, a board renamed since');
  perform pg_temp.pred_is('sn-one', 1, 'Note of season one.', s1, 'a roll-over with no row, a board renamed since');

  -- A departure: the served season is the handover's own, and a note that was never written is null.
  departure := pg_temp.handover('sn-two', 'sn-three', 'departure');
  perform pg_temp.todo_is(departure, 'departure', 2, 'sn-two', 'Sn Two', 'sn-three', 'Sn Three', null, s2, 'a departure with no row');
  perform pg_temp.pred_is('sn-two', 2, null, s2, 'a departure with no row');
  before_facts := handoff_facts(s2);
  perform pg_temp.posts(author, 'sn-quiet', 4, now());
  perform pg_temp.expect(handoff_facts(s2) is distinct from before_facts, 'setup: the post changed nothing');
  perform pg_temp.todo_is(departure, 'departure', 2, 'sn-two', 'Sn Two', 'sn-three', 'Sn Three', null, s2, 'a departure with no row, a post written since');
  perform pg_temp.pred_is('sn-two', 2, null, s2, 'a departure with no row, a post written since');

  -- One to-do for each change of Boss, newest first, and a dismissed one is gone.
  perform pg_temp.expect((select array_agg((t ->> 'handover')::bigint) from jsonb_array_elements(pg_temp.todos()) t) = array[departure, rollover], 'the to-dos are not one for each handover, newest first: ' || pg_temp.todos()::text);
  perform tests.become((select id from auth.users where email = 'sn-admin@test.invalid'));
  perform dismiss_handover_todo(departure);
  perform tests.unbecome();
  perform pg_temp.expect((select array_agg((t ->> 'handover')::bigint) from jsonb_array_elements(pg_temp.todos()) t) = array[rollover], 'a dismissed to-do is still listed');
  alter table season_handovers enable trigger season_handovers_facts;
end $$;
