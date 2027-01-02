-- Acceptance: the reads of a visit, and its record (Task 7; supabase/migrations/1150_staff_visits.sql).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.persona(k text, debuted timestamptz default now()) returns uuid language plpgsql as $$
declare id uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', debuted) returning characters.id into id;
  if debuted is not null then insert into staff_offices (staff, office, cause) values (k, 'member', 'seed'); end if;
  return id;
end $$;
create function pg_temp.visit(k text, from_ interval default interval '-30 minutes', to_ interval default interval '1 hour') returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() + from_, now() + to_) returning id
$$;
create function pg_temp.claim(sess bigint) returns boolean language plpgsql as $$
declare got boolean;
begin
  perform tests.become_service();
  execute 'select claim_staff_visit($1)' into got using sess;
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.finish(sess bigint, opened uuid[], post_ uuid, chars_ integer, record_ jsonb) returns void language plpgsql as $$
begin
  perform tests.become_service();
  execute 'select finish_staff_visit($1, $2, $3, $4, $5)' using sess, opened, post_, chars_, record_;
  perform tests.unbecome();
end $$;
create function pg_temp.visits() returns bigint language plpgsql as $$
declare n bigint;
begin execute 'select count(*) from staff_visits' into n; return n; end $$;
create function pg_temp.index_of(k text, most integer default 1000) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  execute 'select staff_index($1, $2)' into got using k, most;
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.of(list jsonb, t uuid) returns jsonb language sql as $$
  select e from jsonb_array_elements(list) e where e ->> 'thread' = t::text
$$;
create function pg_temp.react(through uuid, the_act uuid, kind text) returns void language plpgsql as $$
begin
  perform tests.become((select owner from characters where id = through));
  perform react(the_act, through, kind);
  perform tests.unbecome();
end $$;
create function pg_temp.ms(at_ timestamptz) returns bigint language sql as $$ select round(extract(epoch from at_) * 1000)::bigint $$;
create function pg_temp.sees(rel text) returns boolean language plpgsql as $$
declare n bigint;
begin execute format('select count(*) from public.%I', rel) into n; return n > 0;
exception when insufficient_privilege then return false; end $$;

-- An Act of a staff character's, as a game move writes it.
create function pg_temp.staff_act(by_ uuid, kind text, t uuid, payload jsonb, at timestamptz default now()) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(by_, kind, t, payload, null, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;

insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
insert into move_kinds (key, structural) values ('createBoard', true), ('renameBoard', true) on conflict (key) do nothing;

do $$
declare
  ann uuid; admin_ uuid; annie uuid; bo uuid; cy uuid; one uuid; two_ uuid;
  sess bigint; early bigint; over bigint; benched bigint; waiting bigint; unclaimed bigint;
  mixed uuid; plain uuid; mine uuid; locked uuid; sys uuid; shut uuid; hid uuid; stale uuid; recent uuid;
  bo_mixed uuid; own_mixed uuid; last_plain uuid; replied uuid; p uuid; hidden uuid; sset uuid; mk uuid; shut_board uuid;
  list jsonb; row_ jsonb; rec jsonb; n bigint; went boolean; f text; role_ text;
  base timestamptz := date_trunc('second', now());
begin
  perform pg_temp.expect(to_regprocedure('claim_staff_visit(bigint)') is not null, 'there is no claim_staff_visit');
  perform pg_temp.expect(to_regprocedure('finish_staff_visit(bigint,uuid[],uuid,integer,jsonb)') is not null, 'there is no finish_staff_visit');
  perform pg_temp.expect(to_regprocedure('staff_index(text,integer)') is not null, 'there is no staff_index');

  ann := tests.account('sv-ann'); admin_ := tests.account('sv-admin');
  insert into admins (account) values (admin_);
  annie := tests.character(ann, 'Sv Annie', 'alpha', base - interval '20 days');
  bo := tests.character(tests.account('sv-bob'), 'Sv Bo', 'alpha', base - interval '20 days');
  cy := tests.character(tests.account('sv-cat'), 'Sv Cy', 'alpha', base - interval '20 days');
  one := pg_temp.persona('sv-one'); two_ := pg_temp.persona('sv-two'); perform pg_temp.persona('sv-boss');

  -- ---- The claim ----
  sess := pg_temp.visit('sv-one');
  early := pg_temp.visit('sv-two', interval '1 hour', interval '2 hours');
  over := pg_temp.visit('sv-two', interval '-3 hours', interval '-2 hours');
  perform pg_temp.persona('sv-benched');
  insert into staff_offices (staff, office, cause) values ('sv-benched', 'benched', 'admin');
  benched := pg_temp.visit('sv-benched');
  perform pg_temp.persona('sv-waiting', null);
  waiting := pg_temp.visit('sv-waiting');
  perform pg_temp.expect(pg_temp.claim(sess) is true, 'an open visit was not claimed');
  perform pg_temp.expect(pg_temp.claim(sess) is false, 'a visit was claimed twice');
  perform pg_temp.expect(pg_temp.claim(early) is false, 'a visit was claimed before it opens');
  perform pg_temp.expect(pg_temp.claim(over) is false, 'a visit was claimed after it ends');
  perform pg_temp.expect(pg_temp.claim(benched) is false, 'a benched persona''s visit was claimed');
  perform pg_temp.expect(pg_temp.claim(waiting) is false, 'a persona holding no office claimed a visit');

  -- ---- The record ----
  p := gen_random_uuid(); hidden := gen_random_uuid();
  replied := tests.post(annie, tests.thread('Sv written'), 'Written.', base - interval '30 days');
  n := pg_temp.visits();
  perform pg_temp.finish(sess, array[p, hidden], replied, 4321, '{"note": "sv-record-mark"}');
  perform pg_temp.expect(pg_temp.visits() = n, 'finishing added a row rather than filling the claimed one');
  execute $q$select to_jsonb(v) from staff_visits v where to_jsonb(v)::text like '%sv-record-mark%'$q$ into rec;
  perform pg_temp.expect(rec is not null, 'the claimed row does not hold the record');
  perform pg_temp.expect(position(p::text in rec::text) > 0 and position(hidden::text in rec::text) > 0, 'the row does not hold the opened threads: ' || rec::text);
  perform pg_temp.expect(position(replied::text in rec::text) > 0, 'the row does not hold the post: ' || rec::text);
  perform pg_temp.expect(exists (select 1 from jsonb_each(rec) where value = to_jsonb(4321)), 'the row does not hold the characters: ' || rec::text);
  unclaimed := pg_temp.visit('sv-two', interval '-20 minutes');
  went := true;
  begin perform pg_temp.finish(unclaimed, '{}', null, 0, '{}'); exception when others then went := false; end;
  perform pg_temp.expect(not went, 'finish_staff_visit did not raise for a visit never claimed');

  -- ---- The index: the threads ----
  -- Two hours back is before the visit; minutes ahead are after it.
  mixed := tests.thread('Sv mixed');
  perform tests.post(annie, mixed, 'Before.', base - interval '2 hours');
  bo_mixed := tests.post(bo, mixed, 'After, reacted.', base + interval '1 minute');
  own_mixed := pg_temp.staff_act(one, 'post', mixed, '{"body": "My own."}', base + interval '2 minutes');
  perform pg_temp.react(annie, bo_mixed, 'up');
  perform pg_temp.react(cy, bo_mixed, 'boo');
  perform pg_temp.react(annie, own_mixed, 'calm');
  plain := tests.thread('Sv plain');
  perform tests.post(annie, plain, 'Start.', base - interval '2 hours');
  p := tests.post(bo, plain, 'Reacted.', base + interval '3 minutes');
  last_plain := tests.post(cy, plain, 'Not reacted.', base + interval '4 minutes');
  perform pg_temp.react(annie, p, 'up');
  mine := tests.thread('Sv mine');
  perform pg_temp.staff_act(one, 'post', mine, '{"body": "I started this."}', base - interval '3 hours');
  perform tests.post(annie, mine, 'A reply.', base - interval '2 hours');
  locked := tests.thread('Sv locked');
  p := tests.post(annie, locked, 'Locked.', base - interval '4 hours');
  sset := tests.act(annie, 'set', locked, '{}', p, base - interval '4 hours');
  perform tests.act(annie, 'spring', locked, jsonb_build_object('card', 'sweetie', 'trigger', 'cast', 'did', 'lockedOut', 'set', sset, 'locks', one, 'until', base + interval '1 day'), p, base - interval '4 hours');
  perform pg_temp.expect(locked_out_until(one, locked) is not null, 'setup: the persona is not locked out');
  -- Newer than any other thread, and each to be left out.
  sys := gen_random_uuid();
  insert into threads (id, board, title) select sys, b.id, 'Sv system' from boards b where b.is_system limit 1;
  perform tests.post(annie, sys, 'On The System''s board.', base + interval '20 minutes');
  mk := pg_temp.staff_act((select id from characters where staff = 'sv-boss'), 'move', sys, '{"kind": "createBoard", "params": {}}', base - interval '1 day');
  insert into boards (slug, name, created_by_act) values ('sv-shut', 'Sv Shut', mk) returning id into shut_board;
  insert into threads (board, title) values (shut_board, 'Sv on a shut board') returning id into shut;
  perform tests.post(annie, shut, 'Before it closed.', base + interval '21 minutes');
  perform end_move(mk, 'reversed', 'admin');
  perform pg_temp.expect(not board_is_open(shut_board), 'setup: the board did not close');
  -- Hidden: its opening post hidden, and held by no list.
  hid := tests.thread('Sv hidden');
  hidden := tests.post(annie, hid, 'Hidden.', base + interval '22 minutes');
  insert into conduct_decisions (version_act, post, admin, outcome) values (hidden, hidden, admin_, 'hide');
  perform net_unlisted_thread(hid);
  stale := tests.thread('Sv stale');
  perform tests.post(annie, stale, 'Eight days old.', base - interval '8 days');
  recent := tests.thread('Sv recent');
  perform tests.post(annie, recent, 'Old start.', base - interval '15 days');
  perform tests.post(annie, recent, 'Six days old.', base - interval '6 days');

  list := pg_temp.index_of('sv-one');
  perform pg_temp.expect(pg_temp.of(list, mixed) is not null and pg_temp.of(list, plain) is not null and pg_temp.of(list, mine) is not null
    and pg_temp.of(list, locked) is not null, 'staff_index leaves out a thread it should list: ' || coalesce(list::text, 'null'));
  perform pg_temp.expect(pg_temp.of(list, recent) is not null, 'staff_index leaves out a thread whose last post is 6 days old');
  perform pg_temp.expect(pg_temp.of(list, sys) is null, 'staff_index lists a thread on The System''s board');
  perform pg_temp.expect(pg_temp.of(list, shut) is null, 'staff_index lists a thread on a closed board');
  perform pg_temp.expect(pg_temp.of(list, hid) is null, 'staff_index lists a hidden thread');
  perform pg_temp.expect(pg_temp.of(list, stale) is null, 'staff_index lists a thread whose last post is 8 days old');

  -- Newest last post first, and at most `most`.
  perform pg_temp.expect((select array_agg(e.v ->> 'thread' order by e.n) from jsonb_array_elements(list) with ordinality e(v, n)
      where e.v ->> 'thread' = any (array[mixed, plain, mine, locked, recent]::text[]))
    = array[plain, mixed, mine, locked, recent]::text[], 'staff_index is not ordered by the newest last post first');
  perform pg_temp.expect((select array_agg(e.v ->> 'thread' order by e.n) from jsonb_array_elements(pg_temp.index_of('sv-one', 2)) with ordinality e(v, n))
    = array[plain, mixed]::text[], 'staff_index(…, 2) is not the two newest threads');

  -- ---- The index: each row ----
  row_ := pg_temp.of(list, plain);
  perform pg_temp.expect((select array_agg(k order by k collate "C") from jsonb_object_keys(row_) k)
    = (select array_agg(k order by k collate "C") from unnest(array['thread', 'title', 'board', 'starter', 'yours', 'posts', 'fresh', 'lastBy', 'lastAt', 'lastAct', 'reactions', 'unreacted', 'closed']) k),
    'a row of staff_index has not exactly its fields: ' || row_::text);
  perform pg_temp.expect(row_ ->> 'title' = 'Sv plain' and row_ ->> 'board' = (select name from boards where slug = 'general') and row_ ->> 'starter' = 'Sv Annie',
    'title, board name or starter is wrong: ' || row_::text);
  perform pg_temp.expect(row_ -> 'yours' = 'false' and row_ -> 'closed' = 'false', 'yours or closed is wrong: ' || row_::text);
  perform pg_temp.expect((row_ ->> 'posts')::integer = 3, 'posts is not 3: ' || row_::text);
  perform pg_temp.expect((row_ ->> 'fresh')::integer = 2, 'fresh does not count the two posts made since the last finished visit: ' || row_::text);
  perform pg_temp.expect((row_ ->> 'lastAt')::bigint = pg_temp.ms(base + interval '4 minutes') and row_ ->> 'lastAct' = last_plain::text and row_ ->> 'lastBy' = 'Sv Cy', 'lastAt, lastAct or lastBy is wrong: ' || row_::text);
  perform pg_temp.expect((row_ ->> 'reactions')::integer = 1 and row_ -> 'unreacted' = 'true', 'reactions is not 1 or unreacted not true: ' || row_::text);

  row_ := pg_temp.of(list, mixed);
  perform pg_temp.expect((row_ ->> 'fresh')::integer = 1, 'fresh counts a post made before the visit, or the persona''s own: ' || row_::text);
  perform pg_temp.expect((row_ ->> 'reactions')::integer = 3, 'reactions is not the sum of the posts'' counts: ' || row_::text);
  perform pg_temp.expect(row_ -> 'unreacted' = 'false', 'unreacted is true though the player''s post made since has a reaction: ' || row_::text);

  row_ := pg_temp.of(list, mine);
  perform pg_temp.expect(row_ -> 'yours' = 'true', 'yours is not true in a thread the persona started: ' || row_::text);
  perform pg_temp.expect((row_ ->> 'fresh')::integer = 0 and row_ -> 'unreacted' = 'false', 'a thread with nothing since the visit has fresh or unreacted: ' || row_::text);
  perform pg_temp.expect(pg_temp.of(pg_temp.index_of('sv-two'), mine) -> 'yours' = 'false', 'yours is true for another persona');

  -- With no finished visit, and so during its first, a persona's new posts are the last day's.
  perform pg_temp.expect((pg_temp.of(pg_temp.index_of('sv-two'), mixed) ->> 'fresh')::integer = 2, 'with no visit yet, fresh is not the last 24 hours''');
  perform pg_temp.expect(pg_temp.claim(unclaimed) is true, 'setup: the first visit was not claimed');
  perform pg_temp.expect((pg_temp.of(pg_temp.index_of('sv-two'), mixed) ->> 'fresh')::integer = 2, 'the visit now running hides what is new');
  perform pg_temp.expect((pg_temp.of(pg_temp.index_of('sv-two'), recent) ->> 'fresh')::integer = 0, 'with no visit yet, fresh counts a post 6 days old');

  perform pg_temp.expect(pg_temp.of(list, locked) -> 'closed' = 'true', 'closed is not true where the persona is locked out');
  perform pg_temp.expect(pg_temp.of(pg_temp.index_of('sv-two'), locked) -> 'closed' = 'false', 'closed is true for a persona that is not locked out');

  -- ---- Closed to players and visitors ----
  foreach role_ in array array['anon', 'authenticated'] loop
    foreach f in array array['claim_staff_visit(bigint)', 'finish_staff_visit(bigint,uuid[],uuid,integer,jsonb)', 'staff_index(text,integer)'] loop
      perform pg_temp.expect(not has_function_privilege(role_, f, 'execute'), role_ || ' may execute ' || f);
    end loop;
  end loop;
  perform tests.become_anon();
  went := pg_temp.sees('staff_visits');
  perform tests.unbecome();
  perform pg_temp.expect(not went, 'anon reads staff_visits');
  perform tests.become(ann);
  went := pg_temp.sees('staff_visits');
  perform tests.unbecome();
  perform pg_temp.expect(not went, 'authenticated reads staff_visits');
end $$;
