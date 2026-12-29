-- The outgoing Boss's facts are the copy saved at the handover (supabase/migrations/0765_saved_handover_facts.sql; docs/plans/2026-12-28-post-counts-plan.md, Task 2).
--
-- 1. admin_queue's to-dos and predecessor_handoff answer facts_at_handover: the saved row where it has every key, its keys over handoff_facts of the served season
--    where it lacks some, and handoff_facts of it where there is none. The served season is a roll-over's previous one and a departure's own.
-- 2. handoff_fact_keys() is exactly the keys handoff_facts answers, so a fact added later fails here until it is listed.
-- 3. A full row is answered without handoff_facts running.
-- 4. Only the service role may call the two new functions.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then return sqlstate || ': ' || sqlerrm;
end $$;
create function pg_temp.posts(by_c uuid, on_slug text, n integer, at timestamptz) returns void language plpgsql as $$
declare t uuid;
begin
  insert into threads (board, title) values ((select id from boards where slug = on_slug), 'Thread on ' || on_slug || ' ' || gen_random_uuid()) returning id into t;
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
create function pg_temp.todo(of_handover bigint) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select id from auth.users where email = 'sf-admin@test.invalid'));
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
  s3 bigint;
  rollover bigint;
  departure bigint;
  bare bigint;
  partial_departure bigint;
  partial_rollover bigint;
  saved_rollover jsonb;
  saved_departure jsonb;
  row_facts jsonb;
  keys text[];
  answered text[];
  f text;
begin
  insert into admins (account) values (tests.account('sf-admin'));
  author := tests.character(tests.account('sf-author'), 'Sf Author');
  insert into characters (name, staff, staff_kind, debuted_at) values
    ('Sf One', 'sf-one', 'persona', now()), ('Sf Two', 'sf-two', 'persona', now()), ('Sf Three', 'sf-three', 'persona', now()),
    ('Sf Four', 'sf-four', 'persona', now()), ('Sf Five', 'sf-five', 'persona', now()), ('Sf Six', 'sf-six', 'persona', now());
  insert into boards (slug, name) values ('sf-busy', 'Sf Busy'), ('sf-quiet', 'Sf Quiet');
  update seasons set starts_at = now() - interval '40 days', ends_at = now() - interval '20 days', boss = 'sf-one' where ends_at is null returning id into s1;
  insert into seasons (number, starts_at, boss) values (2, now() - interval '20 days', 'sf-two') returning id into s2;
  perform pg_temp.posts(author, 'sf-busy', 3, now() - interval '30 days');
  perform pg_temp.posts(author, 'sf-quiet', 2, now() - interval '10 days');

  -- ---- What the handover saved stands: a board renamed and a post written since change neither read. ----
  rollover := pg_temp.handover('sf-one', 'sf-two', 'rollover');
  saved_rollover := pg_temp.saved(rollover);
  update boards set name = 'Sf Busy, renamed' where slug = 'sf-busy';
  perform pg_temp.expect(handoff_facts(s1) is distinct from saved_rollover, 'setup: the rename did not change handoff_facts');
  perform pg_temp.expect(pg_temp.todo(rollover) = saved_rollover, 'a renamed board changed the to-do''s facts');
  perform pg_temp.expect(pg_temp.pred() = saved_rollover, 'a renamed board changed predecessor_handoff''s facts');
  departure := pg_temp.handover('sf-two', 'sf-three', 'departure');
  saved_departure := pg_temp.saved(departure);
  perform pg_temp.posts(author, 'sf-quiet', 4, now());
  perform pg_temp.expect(handoff_facts(s2) is distinct from saved_departure, 'setup: the post did not change handoff_facts');
  perform pg_temp.expect(pg_temp.todo(departure) = saved_departure, 'a post written changed the to-do''s facts');
  perform pg_temp.expect(pg_temp.pred() = saved_departure, 'a post written changed predecessor_handoff''s facts');
  perform pg_temp.expect(pg_temp.todo(rollover) = saved_rollover, 'the older to-do does not keep its own saved row');

  -- ---- The keys are handoff_facts' own, both ways. ----
  keys := handoff_fact_keys();
  answered := array(select k from jsonb_object_keys(handoff_facts(s2)) k);
  perform pg_temp.expect(answered <@ keys, 'handoff_facts answers a key handoff_fact_keys() does not list: ' || answered::text);
  perform pg_temp.expect(keys <@ answered, 'handoff_fact_keys() lists a key handoff_facts does not answer: ' || keys::text);
  perform pg_temp.expect(cardinality(keys) = cardinality(answered), 'handoff_fact_keys() lists a key twice: ' || keys::text);

  -- The rows below are written by hand, or not at all, so the trigger that would write them stands down.
  alter table season_handovers disable trigger season_handovers_facts;

  -- ---- facts_at_handover, directly: no row, a departure and a roll-over. ----
  bare := pg_temp.handover('sf-three', 'sf-four', 'departure');
  perform pg_temp.expect(facts_at_handover(bare, s1) = handoff_facts(s1), 'with no row, facts_at_handover is not handoff_facts of the season it is given (1)');
  perform pg_temp.expect(facts_at_handover(bare, s2) = handoff_facts(s2), 'with no row, facts_at_handover is not handoff_facts of the season it is given (2)');
  perform pg_temp.expect(facts_at_handover(rollover, s2) = saved_rollover, 'a full row is not answered as it is (roll-over)');
  perform pg_temp.expect(facts_at_handover(departure, s1) = saved_departure, 'a full row is not answered as it is (departure)');

  -- ---- A departure's partial row: its keys, empty list and JSON null included, over its own season's facts. ----
  partial_departure := pg_temp.handover('sf-four', 'sf-five', 'departure');
  row_facts := '{"busiest": [], "moves": null}';
  insert into handover_facts (handover, facts) values (partial_departure, row_facts);
  perform pg_temp.expect(handoff_facts(s2) -> 'busiest' <> '[]'::jsonb and handoff_facts(s2) -> 'moves' <> 'null'::jsonb, 'setup: the season''s facts are already empty');
  perform pg_temp.expect(facts_at_handover(partial_departure, s2) = handoff_facts(s2) || row_facts, 'a departure''s saved keys do not stand over its season''s facts: ' || facts_at_handover(partial_departure, s2)::text);
  perform pg_temp.expect(pg_temp.todo(partial_departure) = handoff_facts(s2) || row_facts, 'the to-do of a departure with a partial row is wrong');
  perform pg_temp.expect(pg_temp.pred() = handoff_facts(s2) || row_facts, 'predecessor_handoff for a departure with a partial row is wrong');

  -- ---- A roll-over's partial row: over the season before the handover's. ----
  update seasons set ends_at = now() where id = s2;
  insert into seasons (number, starts_at, boss) values (3, now(), 'sf-five') returning id into s3;
  partial_rollover := pg_temp.handover('sf-five', 'sf-six', 'rollover');
  row_facts := '{"beats": [], "created": null}';
  insert into handover_facts (handover, facts) values (partial_rollover, row_facts);
  perform pg_temp.expect(handoff_facts(s2) -> 'busiest' is distinct from handoff_facts(s3) -> 'busiest', 'setup: the two seasons answer alike');
  perform pg_temp.expect(facts_at_handover(partial_rollover, s2) = handoff_facts(s2) || row_facts, 'a roll-over''s saved keys do not stand over the season before''s facts');
  perform pg_temp.expect(pg_temp.todo(partial_rollover) = handoff_facts(s2) || row_facts, 'the to-do of a roll-over with a partial row is not over the season before''s facts');
  perform pg_temp.expect(pg_temp.pred() = handoff_facts(s2) || row_facts, 'predecessor_handoff for a roll-over with a partial row is not over the season before''s facts');
  alter table season_handovers enable trigger season_handovers_facts;

  -- ---- Who may call them, and the pinned search_path. ----
  foreach f in array array['handoff_fact_keys()', 'facts_at_handover(bigint, bigint)'] loop
    perform pg_temp.expect(not has_function_privilege('anon', f, 'execute'), 'anon can execute ' || f);
    perform pg_temp.expect(not has_function_privilege('authenticated', f, 'execute'), 'authenticated can execute ' || f);
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role cannot execute ' || f);
    perform pg_temp.expect((select 'search_path=public, pg_temp' = any (p.proconfig) from pg_proc p where p.oid = f::regprocedure), f || ' does not pin its search_path');
  end loop;
  perform tests.become_anon();
  perform pg_temp.expect(pg_temp.refusal(format('select facts_at_handover(%s, %s)', rollover, s1)) like '42501%', 'a visitor called facts_at_handover');
  perform tests.unbecome();
  perform tests.become((select id from auth.users where email = 'sf-admin@test.invalid'));
  perform pg_temp.expect(pg_temp.refusal(format('select facts_at_handover(%s, %s)', rollover, s1)) like '42501%', 'a player called facts_at_handover');
  perform tests.unbecome();
  perform tests.become_service();
  perform pg_temp.expect(facts_at_handover(rollover, s1) = saved_rollover, 'the service role cannot read a handover''s facts');
  perform tests.unbecome();
end $$;

-- Every to-do so far is dismissed, so admin_queue reads only the full row's below.
do $$
begin
  perform tests.become((select id from auth.users where email = 'sf-admin@test.invalid'));
  perform dismiss_handover_todo((t ->> 'handover')::bigint) from jsonb_array_elements(admin_queue() -> 'todos') t;
  perform tests.unbecome();
end $$;

-- ---- With every row full, handoff_facts does not run: replaced by one that raises, the three reads still answer. The rollback puts it back. ----
create or replace function handoff_facts(in_season bigint) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  raise exception 'handoff_facts ran';
end $$;

do $$
declare
  s bigint := (select id from seasons where ends_at is null);
  full_row bigint;
  row_facts jsonb := '{"beats": [], "busiest": [], "closed": [], "created": [], "merged": [], "moves": [], "quietest": null}';
begin
  -- The control: the replacement is what a handover with no row reaches.
  perform pg_temp.expect(pg_temp.refusal(format('select facts_at_handover(-1, %s)', s)) like '%handoff_facts ran', 'setup: the raising handoff_facts is not the one reached');
  alter table season_handovers disable trigger season_handovers_facts;
  full_row := pg_temp.handover('sf-six', 'sf-one', 'departure');
  alter table season_handovers enable trigger season_handovers_facts;
  insert into handover_facts (handover, facts) values (full_row, row_facts);
  perform pg_temp.expect(facts_at_handover(full_row, s) = row_facts, 'facts_at_handover of a full row is not the row');
  perform pg_temp.expect(pg_temp.todo(full_row) = row_facts, 'the to-do of a full row is not the row');
  perform pg_temp.expect(pg_temp.pred() = row_facts, 'predecessor_handoff of a full row is not the row');
end $$;
