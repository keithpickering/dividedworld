-- Acceptance: the outgoing Boss's facts are the copy saved at the handover (docs/plans/2026-12-28-post-counts-plan.md, Task 2).
--
-- admin_queue's to-dos and predecessor_handoff answer the handover_facts row where it has all seven keys; where it lacks some, its own keys and handoff_facts of the
-- served season for the rest. A post written or a board renamed after the handover changes neither.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.seven() returns text[] language sql as $$ select array['beats', 'busiest', 'closed', 'created', 'merged', 'moves', 'quietest'] $$;
create function pg_temp.board(of_slug text) returns uuid language sql as $$ select id from boards where slug = of_slug $$;
create function pg_temp.posts(by_c uuid, on_slug text, n integer, at timestamptz) returns void language plpgsql as $$
declare t uuid;
begin
  insert into threads (board, title) values (pg_temp.board(on_slug), 'Thread on ' || on_slug || ' ' || gen_random_uuid()) returning id into t;
  for i in 1..n loop perform tests.post(by_c, t, 'Post ' || i, at); end loop;
end $$;
-- A change of Boss in the open season, as hand_over writes it, and the new Boss seated. Answers the handover's id.
create function pg_temp.handover(from_staff text, to_staff text, why text) returns bigint language plpgsql as $$
declare
  s bigint := (select id from seasons where ends_at is null);
  made bigint;
begin
  update seasons set boss = to_staff where id = s;
  insert into season_handovers (season, outgoing, boss, how, cause) values (s, from_staff, to_staff, 'rotation', why) returning id into made;
  return made;
end $$;
create function pg_temp.saved(of_handover bigint) returns jsonb language sql as $$ select facts from handover_facts where handover = of_handover $$;
-- The facts an admin's to-do carries for a handover.
create function pg_temp.todo(of_handover bigint) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select id from auth.users where email = 'sh-admin@test.invalid'));
  r := admin_queue() -> 'todos';
  perform tests.unbecome();
  return (select x -> 'facts' from jsonb_array_elements(r) x where (x ->> 'handover')::bigint = of_handover);
end $$;
create function pg_temp.pred() returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  r := predecessor_handoff() -> 'facts';
  perform tests.unbecome();
  return r;
end $$;

do $$
declare
  author uuid;
  s1 bigint;
  s2 bigint;
  rollover bigint;
  departure bigint;
  partial_departure bigint;
  partial_rollover bigint;
  full_marked bigint;
  s3 bigint;
  saved_rollover jsonb;
  saved_departure jsonb;
  row_facts jsonb;
  want jsonb;
  live jsonb;
begin
  insert into admins (account) values (tests.account('sh-admin'));
  author := tests.character(tests.account('sh-author'), 'Sh Author');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Sh One', 'sh-one', 'persona', now()), ('Sh Two', 'sh-two', 'persona', now()), ('Sh Three', 'sh-three', 'persona', now()),
    ('Sh Four', 'sh-four', 'persona', now()), ('Sh Five', 'sh-five', 'persona', now()), ('Sh Six', 'sh-six', 'persona', now());
  insert into boards (slug, name) values ('sh-busy', 'Sh Busy'), ('sh-quiet', 'Sh Quiet');
  update seasons set starts_at = now() - interval '40 days', ends_at = now() - interval '20 days', boss = 'sh-one' where ends_at is null returning id into s1;
  insert into seasons (number, starts_at, boss) values (2, now() - interval '20 days', 'sh-two') returning id into s2;
  perform pg_temp.posts(author, 'sh-busy', 3, now() - interval '30 days');
  perform pg_temp.posts(author, 'sh-quiet', 2, now() - interval '10 days');

  -- ---- A roll-over, then a board renamed. ----
  rollover := pg_temp.handover('sh-one', 'sh-two', 'rollover');
  saved_rollover := pg_temp.saved(rollover);
  perform pg_temp.expect(saved_rollover ?& pg_temp.seven(), 'setup: the handover saved no full row: ' || coalesce(saved_rollover::text, 'none'));
  update boards set name = 'Sh Busy, renamed' where slug = 'sh-busy';
  perform pg_temp.expect(handoff_facts(s1) is distinct from saved_rollover, 'setup: the rename did not change what handoff_facts answers');
  perform pg_temp.expect(pg_temp.todo(rollover) = saved_rollover, 'after a board is renamed, the to-do''s facts are not the saved row: ' || coalesce(pg_temp.todo(rollover)::text, 'none'));
  perform pg_temp.expect(pg_temp.pred() = saved_rollover, 'after a board is renamed, predecessor_handoff''s facts are not the saved row: ' || coalesce(pg_temp.pred()::text, 'none'));

  -- ---- A departure in the open season, then a post written. ----
  departure := pg_temp.handover('sh-two', 'sh-three', 'departure');
  saved_departure := pg_temp.saved(departure);
  perform pg_temp.expect(saved_departure ?& pg_temp.seven(), 'setup: the departure saved no full row: ' || coalesce(saved_departure::text, 'none'));
  perform pg_temp.posts(author, 'sh-quiet', 4, now());
  perform pg_temp.expect(handoff_facts(s2) is distinct from saved_departure, 'setup: the post did not change what handoff_facts answers');
  perform pg_temp.expect(pg_temp.todo(departure) = saved_departure, 'after a post is written, the to-do''s facts are not the saved row: ' || coalesce(pg_temp.todo(departure)::text, 'none'));
  perform pg_temp.expect(pg_temp.pred() = saved_departure, 'after a post is written, predecessor_handoff''s facts are not the saved row: ' || coalesce(pg_temp.pred()::text, 'none'));
  perform pg_temp.expect(pg_temp.todo(rollover) = saved_rollover, 'each to-do does not keep its own saved row');

  -- The rows below are written by hand, so the trigger that would write them stands down.
  alter table season_handovers disable trigger season_handovers_facts;

  -- ---- A row with all seven keys is answered exactly, empty lists and all. ----
  full_marked := pg_temp.handover('sh-three', 'sh-four', 'departure');
  row_facts := '{"beats": [], "busiest": [], "closed": [], "created": [], "merged": [], "moves": [], "quietest": [{"board": "00000000-0000-0000-0000-000000000000", "name": "As saved", "posts": 77}]}';
  insert into handover_facts (handover, facts) values (full_marked, row_facts);
  perform pg_temp.expect(pg_temp.todo(full_marked) = row_facts, 'the to-do does not answer a full row exactly: ' || coalesce(pg_temp.todo(full_marked)::text, 'none'));
  perform pg_temp.expect(pg_temp.pred() = row_facts, 'predecessor_handoff does not answer a full row exactly: ' || coalesce(pg_temp.pred()::text, 'none'));

  -- ---- A departure's row that lacks some keys: its own, and the rest from its own season. ----
  partial_departure := pg_temp.handover('sh-four', 'sh-five', 'departure');
  row_facts := '{"created": [{"board": "00000000-0000-0000-0000-000000000000", "name": "As saved"}], "quietest": [{"board": "00000000-0000-0000-0000-000000000000", "name": "As saved", "posts": 12}]}';
  insert into handover_facts (handover, facts) values (partial_departure, row_facts);
  want := handoff_facts(s2) || row_facts;
  perform pg_temp.expect(want is distinct from handoff_facts(s1) || row_facts, 'setup: the two seasons answer the same facts');
  perform pg_temp.expect(pg_temp.todo(partial_departure) = want, 'the to-do of a departure with a partial row is not its keys over its own season''s facts: ' || coalesce(pg_temp.todo(partial_departure)::text, 'none'));
  perform pg_temp.expect(pg_temp.pred() = want, 'predecessor_handoff for a departure with a partial row is not its keys over its own season''s facts: ' || coalesce(pg_temp.pred()::text, 'none'));

  -- ---- A roll-over's row that lacks one key: that one from the season before the handover's. ----
  update seasons set ends_at = now() where id = s2;
  insert into seasons (number, starts_at, boss) values (3, now(), 'sh-five') returning id into s3;
  partial_rollover := pg_temp.handover('sh-five', 'sh-six', 'rollover');
  row_facts := '{"beats": [], "closed": [], "created": [], "merged": [], "moves": [], "quietest": [{"board": "00000000-0000-0000-0000-000000000000", "name": "As saved", "posts": 41}]}';
  insert into handover_facts (handover, facts) values (partial_rollover, row_facts);
  live := handoff_facts(s2);
  want := live || row_facts;
  perform pg_temp.expect(live -> 'busiest' is distinct from handoff_facts(s3) -> 'busiest', 'setup: the season before answers as the handover''s own');
  perform pg_temp.expect(pg_temp.todo(partial_rollover) = want, 'the to-do of a roll-over with a row lacking a key is not its keys over the season before''s facts: ' || coalesce(pg_temp.todo(partial_rollover)::text, 'none'));
  perform pg_temp.expect(pg_temp.pred() = want, 'predecessor_handoff for a roll-over with a row lacking a key is not its keys over the season before''s facts: ' || coalesce(pg_temp.pred()::text, 'none'));
  alter table season_handovers enable trigger season_handovers_facts;
end $$;
