-- character_entrances, the builder's own tests (the debut band plan, Task 1): the plan of its one read goes through the partial index acts_entrances on both arms of acts_public, a character with many Acts
-- is one row and not one for each, a staff character on a thread page has entered, and the function is a plain invoker's read that only the signed-in roles call. The acceptance test
-- (0491-entrances.acceptance.sql) holds the table of what each kind of character answers.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The one statement of the function that finds the entrances (the loop's, since 0590), lifted from its own definition with `chars` given as a literal list, planned. The function has `set search_path`, so it is not inlined and its body cannot be explained through a call.
create function pg_temp.plan_of(ids uuid[]) returns jsonb language plpgsql as $$
declare def text := pg_get_functiondef('character_entrances(uuid[])'::regprocedure); stmt text; plan jsonb;
begin
  stmt := substring(def from '(?s)\mfor [^;]*?\min\s+(select .*?)\s+loop\M');
  if stmt is null then raise exception 'character_entrances is not one select that can be lifted: %', def; end if;
  stmt := replace(stmt, 'chars', quote_literal(ids::text) || '::uuid[]');
  execute 'explain (format json) ' || stmt into plan;
  return plan;
end $$;


-- The reads of `acts` in a plan that are not by acts_entrances and are not under a gate that is closed for a player's character (a Result with a one-time filter): the first arm of acts_public is read by the index, the stand-in's arm is
-- under a gate on the character being the stand-in, which a player's character never opens and the stand-in itself skips by the staff column, and the third arm has no character at all.
create function pg_temp.loose_reads(node jsonb, gated boolean default false) returns integer language plpgsql as $$
declare k jsonb; total integer := 0; g boolean := gated or (node ->> 'Node Type' = 'Result' and node ? 'One-Time Filter');
begin
  if node ->> 'Relation Name' = 'acts' and not g and coalesce(node ->> 'Index Name', '') <> 'acts_entrances' then total := 1; end if;
  for k in select jsonb_array_elements(coalesce(node -> 'Plans', '[]'::jsonb)) loop total := total + pg_temp.loose_reads(k, g); end loop;
  return total;
end $$;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('en2-ann');
  base timestamptz := now() - interval '20 days';
  busy uuid := tests.character(ann, 'En2 Busy', 'alpha', now() - interval '30 days');
  t uuid := tests.thread('En2 thread');
  other uuid; i integer; j integer; p uuid;
  plan jsonb; node jsonb; uses integer := 0; seq_on_acts integer := 0; cnt integer; row_ record; mod uuid;
begin
  -- A character with 40 Acts of the four kinds and 40 of other kinds is one row, whose entrance is its first post.
  for i in 1..40 loop
    p := tests.post(busy, t, 'Busy ' || i, base + i * interval '1 minute');
    perform tests.act(busy, 'card', t, '{"card": "splat"}', p, base + i * interval '1 minute' + interval '1 second');
  end loop;
  -- The instance around it: 300 other characters with 6 posts each, so that the index is a choice against a table that holds some rows.
  for i in 1..300 loop
    other := tests.character(tests.account('en2-o-' || i), 'En2 Other ' || i, 'alpha', now() - interval '30 days');
    for j in 1..6 loop perform tests.post(other, t, 'Other', base + (i * 7 + j) * interval '1 minute'); end loop;
  end loop;
  analyze acts;
  select count(*) into cnt from character_entrances(array[busy]);
  perform pg_temp.expect(cnt = 1, format('a character with many Acts is one row, not %s', cnt));
  select * into row_ from character_entrances(array[busy]);
  perform pg_temp.expect(row_.entered and row_.entrance = (select a.id from acts a where a."character" = busy and a.kind = 'post' order by a.created_at, a.id limit 1), format('the first post of a busy character: %s', row_));
  select count(*) into cnt from character_entrances((select array_agg(c.id) from characters c where c.name like 'En2 %'));
  perform pg_temp.expect(cnt = 301, format('a row for each of 301 characters, not %s', cnt));

  -- The plan, with the planner's own choices on analyzed statistics: acts_entrances is read, and acts is never read in sequence.
  plan := pg_temp.plan_of(array[busy]);
  for node in select x.v from jsonb_path_query(plan, '$.**') x(v) where jsonb_typeof(x.v) = 'object' loop
    if node ->> 'Index Name' = 'acts_entrances' then uses := uses + 1; end if;
    if node ->> 'Node Type' = 'Seq Scan' and node ->> 'Relation Name' = 'acts' then seq_on_acts := seq_on_acts + 1; end if;
  end loop;
  perform pg_temp.expect(uses >= 1, format('the plan names no acts_entrances: %s', plan));
  perform pg_temp.expect(seq_on_acts = 0, format('the plan reads acts in sequence: %s', plan));
  -- Both arms of acts_public: the reads of acts that run for a player's character are all by acts_entrances.
  perform pg_temp.expect(pg_temp.loose_reads(plan -> 0 -> 'Plan') = 0, format('an arm of acts_public that runs reads acts but not by acts_entrances: %s', plan));

  -- A staff character beside players: the answer holds a row for it, from the directory, and reads no Act of its own.
  insert into characters (name, staff, staff_kind, debuted_at) values ('En2 Mod', 'en2-mod', 'persona', now()) returning characters.id into mod;
  select * into row_ from character_entrances(array[mod]);
  perform pg_temp.expect(row_.entrance is null and row_.entered, format('a staff character has entered: %s', row_));

  -- What the function is: the reader's own rights, one read, called by the signed-in roles and not by anon.
  perform pg_temp.expect(not (select prosecdef from pg_proc where oid = 'character_entrances(uuid[])'::regprocedure), 'character_entrances is a definer');
  perform pg_temp.expect((select provolatile from pg_proc where oid = 'character_entrances(uuid[])'::regprocedure) = 's', 'character_entrances is not stable');
  perform pg_temp.expect(has_function_privilege('authenticated', 'character_entrances(uuid[])', 'execute') and has_function_privilege('service_role', 'character_entrances(uuid[])', 'execute'), 'a signed-in role cannot call it');
  perform pg_temp.expect(not has_function_privilege('anon', 'character_entrances(uuid[])', 'execute') and not has_function_privilege('public', 'character_entrances(uuid[])', 'execute'), 'anon or public can call it');
end $$;

-- thread_page: a staff character on the page (a Mod Bot that posts) is entered with no entrance, whoever the caller is; and the people are the same ones with the same two keys on a page of a thread the reader has not read.
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('en3-ann'); a uuid := tests.character(ann, 'En3 Ann', 'alpha', now() - interval '20 days');
  t uuid := tests.thread('En3 page'); mod uuid; page jsonb; person jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('En3 Mod', 'en3-mod', 'persona', now()) returning characters.id into mod;
  perform tests.post(a, t, 'A player.', now() - interval '2 hours');
  -- a Mod Bot's post, written with the well-formed check stood down for the insert (a rollback gives it back), as tests.old_debut writes its old Act
  alter table acts disable trigger acts_well_formed;
  perform tests.post(mod, t, 'A Mod Bot.', now() - interval '1 hour');
  alter table acts enable trigger acts_well_formed;
  perform tests.become(ann); page := thread_page(t, 1, null, null, null); perform tests.unbecome();
  select p into person from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid = mod;
  perform pg_temp.expect(person is not null and jsonb_typeof(person -> 'entrance') = 'null' and (person ->> 'entered')::boolean, format('a staff person on the page: %s', person));
  perform pg_temp.expect(jsonb_array_length(page -> 'people') = 2, format('the page holds two people: %s', page -> 'people'));
end $$;
