-- Acceptance: staff reactions and what counts them (Task 2; supabase/migrations/1120_staff_reactions.sql).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now()) returning id
$$;
create function pg_temp.leave(k text, the_act uuid, kind text) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  execute 'select to_jsonb(write_staff_reaction($1, $2, $3))' into got using k, the_act, kind;
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.react(through uuid, the_act uuid, kind text) returns void language plpgsql as $$
begin
  perform tests.become((select owner from characters where id = through));
  perform react(the_act, through, kind);
  perform tests.unbecome();
end $$;
create function pg_temp.tally(the_act uuid) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(kind, count), '{}') from reaction_tallies where act = the_act
$$;
create function pg_temp.written() returns text language plpgsql as $$
declare n bigint;
begin
  execute 'select count(*) from staff_reactions' into n;
  return n || ' ' || (select coalesce(string_agg(act || ' ' || kind || ' ' || count, ',' order by act, kind), '') from reaction_tallies)
    || ' ' || (select count(*) from reactions);
end $$;
create function pg_temp.refused(k text, the_act uuid, kind text, what text) returns void language plpgsql as $$
declare before_ text := pg_temp.written(); went boolean := true;
begin
  begin perform pg_temp.leave(k, the_act, kind); exception when others then went := false; end;
  perform pg_temp.expect(not went, 'write_staff_reaction did not raise for ' || what);
  perform pg_temp.expect(pg_temp.written() = before_, 'write_staff_reaction wrote something for ' || what);
end $$;
create function pg_temp.input(from_ timestamptz, to_ timestamptz) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := settlement_input(from_, to_);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.estimate(who uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := estimate_input(who, now() + interval '1 hour');
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.staff_keys(v jsonb) returns bigint language sql as $$
  select count(*) from jsonb_path_query(v, 'strict $.** ? (exists (@.staff))')
$$;
-- No API role executes settlement_multiplier (0705), so it is called as this session.
create function pg_temp.multiplier() returns numeric language sql as $$ select settlement_multiplier(now() + interval '1 hour') $$;
create function pg_temp.settle(from_ timestamptz, to_ timestamptz, paid jsonb) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform apply_settlement(from_, to_, '[]', '{}', paid);
  perform tests.unbecome();
end $$;
create function pg_temp.rows_in(rel text) returns bigint language plpgsql as $$
declare n bigint;
begin execute format('select count(*) from %I', rel) into n; return n; end $$;
-- Whether the role now set sees any row.
create function pg_temp.sees(rel text) returns boolean language plpgsql as $$
declare n bigint;
begin execute format('select count(*) from public.%I', rel) into n; return n > 0;
exception when insufficient_privilege then return false; end $$;

insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;

do $$
declare
  ann uuid; bob uuid; annie uuid; bo uuid; one uuid; two_ uuid; t uuid; p uuid; lone uuid; old_ uuid; staffed uuid;
  got jsonb; before_ jsonb; after_ jsonb; row_ jsonb; counts_before jsonb; m0 numeric; m_staff numeric; m_player numeric;
  paid_row jsonb; n_staff bigint; n_paid bigint; rel text; went boolean;
  since timestamptz := now() - interval '1 hour'; until_ timestamptz := now() + interval '1 hour';
begin
  perform pg_temp.expect(to_regprocedure('write_staff_reaction(text,uuid,text)') is not null, 'there is no write_staff_reaction(staff_key, act, kind)');
  ann := tests.account('sr-ann'); bob := tests.account('sr-bob');
  annie := tests.character(ann, 'Sr Annie', 'alpha', now() - interval '10 days');
  bo := tests.character(bob, 'Sr Bo', 'alpha', now() - interval '10 days');
  one := pg_temp.persona('sr-one'); two_ := pg_temp.persona('sr-two');
  insert into characters (name, staff, staff_kind, debuted_at)
    select 'Sr Dev', 'sr-dev', 'developer', now() where not exists (select 1 from characters where staff_kind = 'developer');
  t := tests.thread('Staff reactions');
  p := tests.post(annie, t, 'React to me.', now() - interval '3 days');
  lone := tests.post(annie, t, 'Only staff react.', now() - interval '3 days');
  old_ := tests.post(annie, t, 'Untouched.', now() - interval '3 days');
  staffed := (write_staff_act('sr-two', 'post', t, null, '{"body": "Staff words."}') ->> 'id')::uuid;

  -- The multiplier counts a staff reaction as a player's.
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 1, "typicalPosts": 1, "days": 7, "least": 0.05, "most": 10}')
    on conflict (key) do update set value = excluded.value;
  m0 := pg_temp.multiplier();
  begin
    perform pg_temp.react(bo, p, 'up');
    m_player := pg_temp.multiplier();
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.leave('sr-one', p, 'up');
    m_staff := pg_temp.multiplier();
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  perform pg_temp.expect(m_player is distinct from m0, 'setup: a player''s reaction does not move the multiplier');
  perform pg_temp.expect(m_staff = m_player, format('after a staff reaction the multiplier is %s, after a player''s %s', m_staff, m_player));
  delete from settings where key = 'auraMultiplier';

  -- A reaction adds to the tally and answers the Act, its thread and its whole tally.
  perform pg_temp.react(bo, p, 'boo');
  before_ := pg_temp.estimate(ann);
  counts_before := act_window_counts(p, since) -> 'counts';
  got := pg_temp.leave('sr-one', p, 'up');
  perform pg_temp.expect(pg_temp.tally(p) = '{"boo": 1, "up": 1}', 'write_staff_reaction did not add 1 to the kind: ' || pg_temp.tally(p)::text);
  perform pg_temp.expect(got = jsonb_build_object('act', p, 'thread', t, 'tally', '{"boo": 1, "up": 1}'::jsonb), 'the answer is not the Act, its thread and its whole tally: ' || coalesce(got::text, 'null'));

  -- What counts it: the estimate and the window's counts.
  after_ := pg_temp.estimate(ann);
  perform pg_temp.expect(jsonb_array_length(after_ -> 'reactions') = jsonb_array_length(before_ -> 'reactions') + 1, 'estimate_input does not list one reaction more');
  perform pg_temp.expect(pg_temp.staff_keys(after_) <= pg_temp.staff_keys(before_), 'estimate_input marks something with a new staff key');
  got := act_window_counts(p, since) -> 'counts';
  perform pg_temp.expect(got = counts_before || jsonb_build_object('excitedPositive', (counts_before ->> 'excitedPositive')::integer + 1),
    'act_window_counts does not count the staff reaction in its quadrant: ' || got::text);

  -- The refusals.
  perform pg_temp.refused('sr-nobody', p, 'calm', 'a key that is no staff');
  perform pg_temp.refused('sr-dev', p, 'calm', 'a staff key that is no persona');
  perform pg_temp.refused('sr-one', staffed, 'calm', 'a post by a staff character');
  perform pg_temp.refused('sr-one', p, 'nope', 'a kind that is no reaction');
  update reaction_kinds set retired = true where key = 'meh';
  perform pg_temp.refused('sr-one', p, 'meh', 'a retired kind');
  perform pg_temp.refused('sr-one', p, 'up', 'the same kind twice by one persona');
  perform pg_temp.leave('sr-one', p, 'boo');
  perform pg_temp.leave('sr-one', p, 'calm');
  perform pg_temp.refused('sr-one', p, 'wow', 'a kind past reactionCap');

  -- Two personas, one kind.
  perform pg_temp.leave('sr-two', p, 'up');
  perform pg_temp.expect((pg_temp.tally(p) ->> 'up')::integer = 2, 'a second persona could not leave the same kind');

  -- The settlement's input.
  perform pg_temp.leave('sr-one', lone, 'calm');
  got := pg_temp.input(since, until_);
  select r into row_ from jsonb_array_elements(got -> 'reactions') r where r ->> 'act' = lone::text;
  perform pg_temp.expect(row_ is not null, 'settlement_input does not list the staff reaction');
  perform pg_temp.expect(row_ -> 'staff' = 'true' and row_ ->> 'player' = one::text and row_ ->> 'character' = one::text and row_ ->> 'kind' = 'calm',
    'the staff reaction is not listed with staff, and the persona as player and character: ' || row_::text);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(got -> 'characters') c where c ->> 'id' in (one::text, two_::text)), 'a staff voter is in a row of characters');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(got -> 'acts') a where a ->> 'id' = lone::text), 'a post only staff reacted to is not among the acts');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(got -> 'acts') a where a ->> 'id' = old_::text), 'setup: an untouched old post is among the acts');

  -- What was paid for a staff vote is kept apart.
  paid_row := jsonb_build_object('player', one, 'act', p, 'weight', 1, 'staff', true,
    'shares', '{"excitedPositive": 1, "excitedNegative": 0, "calmPositive": 0, "boredNegative": 0}'::jsonb);
  n_staff := pg_temp.rows_in('staff_paid_votes'); n_paid := pg_temp.rows_in('paid_votes');
  went := true;
  begin
    perform pg_temp.settle(now() - interval '3 hours', now() - interval '2 hours', jsonb_build_array(paid_row || jsonb_build_object('player', bo)));
  exception when others then went := false;
  end;
  perform pg_temp.expect(not went, 'apply_settlement took a staff paid row for a player''s character');
  perform pg_temp.settle(now() - interval '3 hours', now() - interval '2 hours', jsonb_build_array(paid_row));
  perform pg_temp.expect(pg_temp.rows_in('staff_paid_votes') = n_staff + 1, 'apply_settlement did not keep the row in staff_paid_votes');
  perform pg_temp.expect(pg_temp.rows_in('paid_votes') = n_paid, 'apply_settlement added a staff vote to paid_votes');
  got := pg_temp.input(now() - interval '2 hours', until_);
  row_ := null;
  select r into row_ from jsonb_array_elements(got -> 'paid') r where r ->> 'act' = p::text and r ->> 'player' = one::text;
  perform pg_temp.expect(row_ is not null and row_ -> 'staff' = 'true' and (row_ ->> 'weight')::numeric = 1,
    'the next settlement_input does not list the staff paid row with staff: ' || (got -> 'paid')::text);

  -- Closed to players and visitors.
  foreach rel in array array['staff_reactions', 'staff_paid_votes', 'votes_given'] loop
    perform pg_temp.expect(to_regclass('public.' || rel) is not null, 'there is no ' || rel);
    perform tests.become_anon();
    went := pg_temp.sees(rel);
    perform tests.unbecome();
    perform pg_temp.expect(not went, 'anon reads ' || rel);
    perform tests.become(ann);
    went := pg_temp.sees(rel);
    perform tests.unbecome();
    perform pg_temp.expect(not went, 'authenticated reads ' || rel);
  end loop;
  foreach rel in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_function_privilege(rel, 'write_staff_reaction(text,uuid,text)', 'execute'), rel || ' may execute write_staff_reaction');
  end loop;
end $$;
