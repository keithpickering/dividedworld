-- One press happens once (supabase/migrations/0570_requests.sql; docs/plans/2026-12-24-one-press-plan.md, Task 1): the builder's own tests. The races are in 0570-requests-race.sql,
-- the Spec's cases in 0570-requests.acceptance.sql.
--
--  1. who may execute each new function, and a definer pins search_path
--  2. the player's writing helper called alone writes nothing; act_once reaches no helper and no service function
--  3. a call name or argument name is quoted, and an unknown one is refused, never ignored
--  4. a function that answers null replays as landed; an empty digest and an unknown account are refused
--  5. every function an action is written by has one overload in public and returns jsonb
--  6. a post, a play, a set, a draw, a wash and a trade offer posted and taken, as the act function makes them, do what the direct call does
--  7. a purge of several batches, with one `at` shared across a batch's edge, deletes and counts every old row
--  8. the job records its heartbeat, and scheduling it says it is scheduled
--  9. the claim takes writes alone: a function that is not volatile is refused, and so is every function of the claim itself, and nothing is kept (0605_requests_writes.sql)

create function pg_temp.run(who uuid, stmt text, as_service boolean default false) returns jsonb language plpgsql as $$
declare out jsonb; state text; msg text;
begin
  begin
    if as_service then perform tests.become_service();
    elsif who is null then perform tests.become_anon();
    else perform tests.become(who);
    end if;
    execute stmt into out;
    perform tests.unbecome();
    return jsonb_build_object('ok', out);
  exception when others then
    get stacked diagnostics state = returned_sqlstate, msg = message_text;
    return jsonb_build_object('state', state, 'message', msg);
  end;
end $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- ---- 1. Privileges ----
do $$
declare
  c record; f regprocedure; role text; has boolean;
begin
  for c in select * from (values
    ('act_once(uuid, text, text, jsonb)', '{authenticated}'::text[], false),
    ('act_once_for(uuid, uuid, text, text, jsonb)', '{service_role}', false),
    ('settle_request(uuid)', '{authenticated}', true),
    ('request_answer(uuid, text)', '{authenticated}', true),
    ('run_call(text, jsonb)', '{authenticated,service_role}', false),
    ('request_look(uuid, uuid, text)', '{service_role}', true),
    ('request_keep(uuid, uuid, text, jsonb)', '{service_role}', true),
    ('request_keep_mine(uuid, text, jsonb)', '{authenticated}', true),
    ('purge_requests()', '{service_role}', true),
    ('schedule_requests()', '{}', true)
  ) v(sig, roles, definer)
  loop
    f := to_regprocedure('public.' || c.sig);
    perform pg_temp.expect(f is not null, c.sig || ' does not exist');
    foreach role in array array['anon', 'authenticated', 'service_role'] loop
      has := has_function_privilege(role, f, 'execute');
      perform pg_temp.expect(has = (role = any (c.roles)), format('%s: execute for %s is %s', c.sig, role, has));
    end loop;
    perform pg_temp.expect(not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = f and a.grantee = 0), c.sig || ' is executable by public');
    perform pg_temp.expect((select p.prosecdef from pg_proc p where p.oid = f) = c.definer, c.sig || ': security definer is not ' || c.definer);
    perform pg_temp.expect((select p.proconfig @> array['search_path=public, pg_temp'] from pg_proc p where p.oid = f), c.sig || ' does not pin search_path');
  end loop;
end $$;

-- ---- 2 to 4 ----
create function public.t_nothing() returns jsonb language sql as 'select null::jsonb';
create function public.t_echo("select" text, many uuid[] default null) returns jsonb language sql as 'select jsonb_build_object(''select'', "select", ''many'', to_jsonb(many))';
create function public.t_stable() returns jsonb language sql stable as 'select ''"read"''::jsonb';
create function public.t_immutable() returns jsonb language sql immutable as 'select ''"read"''::jsonb';
create function public.t_two(n integer) returns jsonb language sql as 'select to_jsonb(n)';
create function public.t_two(n integer, m integer default 0) returns jsonb language sql as 'select to_jsonb(n + m)';
create function public.t_kind(n integer) returns jsonb language sql as 'select to_jsonb(n)';
create function public.t_kind(n text) returns jsonb language sql as 'select to_jsonb(n)';
create function public.t_many(n integer) returns setof jsonb language sql as 'select to_jsonb(g) from generate_series(1, n) g';
create function public.t_char(c char(3)) returns jsonb language sql as 'select to_jsonb(c)';
do $$
declare
  alice uuid := tests.account('rq-alice');
  am uuid := tests.character(alice, 'Rq Alice');
  t uuid := tests.thread('Requests');
  req uuid := gen_random_uuid();
  got jsonb; n bigint; reads text;
  procedure_call text := 'select act_once(%L, ''d'', %L, %L::jsonb)';
begin
  -- The helper alone.
  got := pg_temp.run(alice, format('select to_jsonb(request_keep_mine(%L, ''d'', ''{"forged": true}''))', req));
  perform pg_temp.expect(not got ? 'ok', 'the helper called alone was taken: ' || got::text);
  perform set_config('kayfabb.once', gen_random_uuid()::text, true);
  got := pg_temp.run(alice, format('select to_jsonb(request_keep_mine(%L, ''d'', ''1''))', req));
  perform pg_temp.expect(not got ? 'ok', 'the helper was taken for another request''s setting: ' || got::text);
  perform set_config('kayfabb.once', '', true);
  got := pg_temp.run(alice, 'select to_jsonb(request_keep_mine(null, ''d'', ''1''))');
  perform pg_temp.expect(got ->> 'state' = '42501', 'the helper was asked to keep no request: ' || got::text);
  perform pg_temp.expect(not exists (select 1 from requests where account = alice), 'the helper alone wrote a row');
  -- The setting is cleared after a press, so a second statement of the same transaction cannot use it.
  got := pg_temp.run(alice, format(procedure_call, gen_random_uuid(), 't_nothing', '{}'));
  perform pg_temp.expect(got -> 'ok' is not null and coalesce(current_setting('kayfabb.once', true), '') = '', 'the setting outlived the press: ' || got::text);

  -- Helpers and the service's functions through act_once.
  foreach got in array array[
    pg_temp.run(alice, format(procedure_call, req, 'request_keep_mine', jsonb_build_object('request', req, 'digest', 'd', 'answer', 1))),
    pg_temp.run(alice, format(procedure_call, req, 'request_keep', jsonb_build_object('who', alice, 'request', req, 'digest', 'd', 'answer', 1))),
    pg_temp.run(alice, format(procedure_call, req, 'request_look', jsonb_build_object('who', alice, 'request', req, 'digest', 'd'))),
    pg_temp.run(alice, format(procedure_call, req, 'purge_requests', '{}')),
    pg_temp.run(alice, format(procedure_call, req, 'act_once_for', jsonb_build_object('who', alice, 'request', req, 'digest', 'd', 'call', 't_nothing', 'args', '{}'::jsonb)))] loop
    perform pg_temp.expect(not got ? 'ok' and got ->> 'state' = '42809', 'act_once reached a helper or a service function: ' || got::text);
  end loop;
  perform pg_temp.expect(not exists (select 1 from requests where account = alice and request = req), 'a refused helper left a row');

  -- Quoting.
  foreach got in array array[
    pg_temp.run(alice, format(procedure_call, req, 'post; drop table acts', '{}')),
    pg_temp.run(alice, format(procedure_call, req, 'post"(', '{}')),
    pg_temp.run(alice, format(procedure_call, req, 'pg_sleep', '{"seconds": 0}')),
    pg_temp.run(alice, format(procedure_call, req, 't_echo', '{"select": "x", "extra": 1}')),
    pg_temp.run(alice, format(procedure_call, req, 't_echo', '{"select\" => 1) --": "x"}'))] loop
    perform pg_temp.expect(got ->> 'state' = '42883', 'an unknown function or argument should raise 42883: ' || got::text);
  end loop;
  got := pg_temp.run(alice, format(procedure_call, req, 't_two', '{"n": 1}'));
  perform pg_temp.expect(got ->> 'state' = '42725', 'an ambiguous call should be refused: ' || got::text);
  got := pg_temp.run(alice, format(procedure_call, req, 't_kind', '{"n": 1}'));
  perform pg_temp.expect(got ->> 'state' = '42725', 'a call two overloads differ on by type alone should be refused: ' || got::text);
  got := pg_temp.run(alice, format(procedure_call, req, 't_many', '{"n": 2}'));
  perform pg_temp.expect(got ->> 'state' = '42883', 'a function that answers rows should be refused: ' || got::text);
  got := pg_temp.run(alice, 'select run_call(''t_char'', ''{"c": "abc"}'')');
  perform pg_temp.expect(got -> 'ok' = '"abc"', 'an argument was cut to its type''s least length: ' || got::text);
  got := pg_temp.run(alice, format(procedure_call, req, 't_echo', '[1]'));
  perform pg_temp.expect(got ->> 'state' = '22023', 'arguments that are no object: ' || got::text);
  got := pg_temp.run(alice, format('select act_once(%L, ''d'', ''t_nothing'', null)', req));
  perform pg_temp.expect(got ->> 'state' = '22023', 'no arguments at all: ' || got::text);
  got := pg_temp.run(alice, format(procedure_call, req, 't_echo', jsonb_build_object('select', $q$it's "%L"$q$, 'many', jsonb_build_array(alice))));
  perform pg_temp.expect(got -> 'ok' -> 'answer' = jsonb_build_object('select', $q$it's "%L"$q$, 'many', jsonb_build_array(alice)), 'a reserved argument name and an array: ' || got::text);

  -- A null answer is a landed press.
  req := gen_random_uuid();
  got := pg_temp.run(alice, format(procedure_call, req, 't_nothing', '{}'));
  perform pg_temp.expect(got = '{"ok": {"again": false, "answer": null}}', 'a null answer: ' || got::text);
  got := pg_temp.run(alice, format(procedure_call, req, 't_nothing', '{}'));
  perform pg_temp.expect(got = '{"ok": {"again": true, "answer": null}}', 'a null answer again: ' || got::text);
  got := pg_temp.run(alice, format('select request_answer(%L, ''d'')', req));
  perform pg_temp.expect(got = '{"ok": {"answer": null}}', 'request_answer of a null answer: ' || got::text);
  got := pg_temp.run(alice, format('select settle_request(%L)', req));
  perform pg_temp.expect(got = '{"ok": {"did": "landed", "answer": null}}', 'settling a null answer: ' || got::text);

  -- An empty digest would read as closed; an account that does not exist.
  got := pg_temp.run(alice, format('select act_once(%L, '''', ''t_nothing'', ''{}'')', gen_random_uuid()));
  perform pg_temp.expect(got ->> 'state' = '22023', 'an empty digest: ' || got::text);
  got := pg_temp.run(alice, format('select act_once(%L, %L, ''t_nothing'', ''{}'')', gen_random_uuid(), repeat('d', 65)));
  perform pg_temp.expect(got ->> 'state' = '22023', 'a digest longer than a hash: ' || got::text);
  select count(*) into n from acts;
  got := pg_temp.run(null, format('select act_once_for(%L, %L, ''d'', ''post'', %L::jsonb)', gen_random_uuid(), gen_random_uuid(), jsonb_build_object('in_thread', t, 'through', am, 'body', 'x')), true);
  perform pg_temp.expect(not got ? 'ok' and (select count(*) from acts) = n, 'act_once_for an unknown account: ' || got::text);
  -- A signed-in login with no account runs nothing.
  got := pg_temp.run(gen_random_uuid(), format(procedure_call, gen_random_uuid(), 't_nothing', '{}'));
  perform pg_temp.expect(got ->> 'state' = '28000', 'a login with no account: ' || got::text);
  got := pg_temp.run(gen_random_uuid(), format('select settle_request(%L)', gen_random_uuid()));
  perform pg_temp.expect(got ->> 'state' = '28000', 'a login with no account settling: ' || got::text);
  got := pg_temp.run(alice, 'select settle_request(null)');
  perform pg_temp.expect(got ->> 'state' = '22023', 'settling no id: ' || got::text);

  -- 9. A read is refused by both claims, and keeps nothing.
  foreach reads in array array['t_stable', 't_immutable'] loop
    req := gen_random_uuid();
    got := pg_temp.run(alice, format(procedure_call, req, reads, '{}'));
    perform pg_temp.expect(got ->> 'state' = '42809', reads || ' through act_once: ' || got::text);
    got := pg_temp.run(null, format('select act_once_for(%L, %L, ''d'', %L, ''{}'')', alice, req, reads), true);
    perform pg_temp.expect(got ->> 'state' = '42809', reads || ' through act_once_for: ' || got::text);
    perform pg_temp.expect(not exists (select 1 from requests where request = req), reads || ' left a row');
  end loop;
end $$;
-- The claim's own functions, read from the catalog, so one added later fails here until run_call lists it: run_call, every function whose definition says `requests` as a name of its own, and every
-- function that calls one of those, however many calls away. Comments and quoted text are left out, so a name built as text is not found. Those a signed-in player or the service may call are refused.
create function pg_temp.said(f oid) returns text language sql as $$
  -- In one pass, so that whichever of a string and a comment starts first is the one taken out.
  select regexp_replace(pg_get_functiondef(f), '''[^'']*''|--[^\n]*|/\*([^*]|\*+[^*/])*\*+/', '', 'g')
$$;
do $$
declare
  alice uuid := tests.account('rq-claim');
  own text[]; fn text; req uuid; got jsonb;
begin
  with recursive f as materialized (
    select p.oid, p.proname::text as name, pg_temp.said(p.oid) as said from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  ), claim as (
    select f.oid, f.name from f where f.name = 'run_call' or f.said ~* '\mrequests\M'
    union
    select f.oid, f.name from claim c join f on f.said ~* ('\m' || c.name || '"?\s*\(')
  )
  select array_agg(distinct c.name order by c.name) into own from claim c
  where has_function_privilege('authenticated', c.oid, 'execute') or has_function_privilege('service_role', c.oid, 'execute');
  perform pg_temp.expect(cardinality(own) >= 9, 'the catalog shows fewer of the claim''s functions than 0570 made: ' || own::text);
  foreach fn in array own loop
    req := gen_random_uuid();
    foreach got in array array[
      pg_temp.run(alice, format('select act_once(%L, ''d'', %L, ''{}'')', req, fn)),
      pg_temp.run(null, format('select act_once_for(%L, %L, ''d'', %L, ''{}'')', alice, req, fn), true)] loop
      perform pg_temp.expect(got ->> 'state' = '42809' and got ->> 'message' like '%part of the claim%', fn || ' is of the claim, and run_call does not refuse it as one: ' || got::text);
    end loop;
    perform pg_temp.expect(not exists (select 1 from requests where request = req), fn || ' left a row');
  end loop;
  -- With arguments it takes: an answer that is kept is not kept again under another id.
  req := gen_random_uuid();
  got := pg_temp.run(alice, format('select act_once(%L, ''d'', ''t_nothing'', ''{}'')', req));
  perform pg_temp.expect(got ? 'ok', 'a press: ' || got::text);
  got := pg_temp.run(alice, format('select act_once(%L, ''d'', ''request_answer'', %L::jsonb)', gen_random_uuid(), jsonb_build_object('request', req, 'digest', 'd')));
  perform pg_temp.expect(got ->> 'state' = '42809', 'a kept answer was kept again: ' || got::text);
  perform pg_temp.expect((select count(*) from requests where account = alice) = 1, 'a refused copy left a row');
end $$;

-- ---- 5. One overload each, answering jsonb ----
do $$
declare
  fn text;
begin
  -- The functions of engine/rules/actions.ts's ACTIONS, and play_surface_card, which the act function takes for a play with a first draw. engine/rules/actions.test.ts fails where this list lacks one.
  foreach fn in array array['start_thread', 'post', 'edit_post', 'spin', 'apologize', 'react', 'cast_ballot', 'close_poll', 'close_poll_as_admin', 'turn', 'announce_turn', 'withdraw_turn', 'unmask',
      'buy_card', 'buy_pack', 'donate', 'post_offer', 'take_offer', 'withdraw_offer', 'play_card', 'play_surface_card', 'set_card', 'take_back', 'give_up', 'reclaim', 'write_letter',
      'draw_on_surface', 'wash_surface', 'create_character', 'create_invite', 'reissue_invite', 'open_account', 'reverse_card', 'open_gift', 'save_effect_state'] loop
    perform pg_temp.expect((select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = fn) = 1, fn || ' does not have exactly one overload');
    perform pg_temp.expect((select p.prorettype = 'jsonb'::regtype and not p.proretset from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = fn), fn || ' does not return jsonb');
    -- The claim refuses a function that is not volatile, so an action written by one could never be claimed.
    perform pg_temp.expect((select p.provolatile = 'v' from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = fn), fn || ' is not volatile, so no claim runs it');
  end loop;
end $$;

-- ---- 6. Real calls ----
-- What a call did: its answer and the rows it added, with ids, times and sequence numbers written over.
create function pg_temp.seen(answer jsonb) returns text language sql as $$
  select regexp_replace(regexp_replace(regexp_replace(answer::text, '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'ID', 'g'),
    '\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?(\+\d\d(:\d\d)?|Z)?', 'TIME', 'g'), '"(seq|no|number)": \d+', '"\1": N', 'g')
$$;
create function pg_temp.counts() returns jsonb language sql as $$
  select jsonb_build_object('acts', (select count(*) from acts), 'cards', (select count(*) from card_ledger), 'wallet', (select count(*) from wallet_events),
    'offers', (select count(*) from trade_offers), 'open', (select count(*) from trade_open), 'down', (select count(*) from face_down), 'covered', (select coalesce(sum(covered), 0) from surfaces))
$$;
-- Runs `direct` and takes it back, then makes the same call through act_once (as the player) or act_once_for (as the service): the same answer and the same rows. Then the copy of it: the same answer, no rows.
create function pg_temp.same(who uuid, call text, args jsonb, direct text, service boolean default true) returns jsonb language plpgsql as $$
declare
  was jsonb; got jsonb; before jsonb := pg_temp.counts(); after jsonb; again jsonb; stmt text; req uuid := gen_random_uuid();
begin
  begin
    got := pg_temp.run(who, direct, service);
    after := pg_temp.counts();
    raise exception using errcode = 'P0009', detail = jsonb_build_object('got', got, 'after', after)::text;
  exception when sqlstate 'P0009' then
    get stacked diagnostics stmt = pg_exception_detail;
    was := stmt::jsonb;
  end;
  perform pg_temp.expect(was -> 'got' ? 'ok', call || ': the direct call was refused: ' || (was -> 'got')::text);
  perform pg_temp.expect(was -> 'after' is distinct from before, call || ': the direct call changed nothing this compares');
  stmt := case when service then format('select act_once_for(%L, %L, ''d'', %L, %L::jsonb)', who, req, call, args) else format('select act_once(%L, ''d'', %L, %L::jsonb)', req, call, args) end;
  got := pg_temp.run(who, stmt, service);
  perform pg_temp.expect(got -> 'ok' -> 'again' = 'false'::jsonb, call || ': ' || got::text);
  perform pg_temp.expect(pg_temp.seen(got -> 'ok' -> 'answer') = pg_temp.seen(was -> 'got' -> 'ok'), format('%s answered %s, directly %s', call, got -> 'ok' -> 'answer', was -> 'got' -> 'ok'));
  after := pg_temp.counts();
  perform pg_temp.expect(after = was -> 'after', format('%s wrote %s, directly %s', call, after, was -> 'after'));
  again := pg_temp.run(who, stmt, service);
  perform pg_temp.expect(again -> 'ok' = jsonb_set(got -> 'ok', '{again}', 'true') and pg_temp.counts() = after, call || ': its copy answered ' || again::text);
  return got -> 'ok' -> 'answer';
end $$;

insert into settings (key, value) values ('trading', '{"offerHours": 168, "openMost": 5, "linesMost": 8, "copiesMost": 60}') on conflict (key) do update set value = excluded.value;
insert into card_kinds (key, name, alignment, rarity, play, trap) values ('rqsnare', 'Rq Snare', 'salty', 'uncommon', 'set', '{"trigger": {"on": "cast"}}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, surface) values ('rqwall', 'Rq Wall', 'pepperoni', 'rare', 'cast', '{post}', 1, true);
do $$
declare
  ann uuid := tests.account('rq-ann'); bob uuid := tests.account('rq-bob');
  a uuid := tests.character(ann, 'Rq Ann'); b uuid := tests.character(bob, 'Rq Bob');
  t uuid := tests.thread('Real calls');
  p uuid := tests.post(a, t, 'On me.');
  wp uuid := tests.post(a, t, 'A wall.');
  play uuid; answer jsonb; cells text := repeat('k', 100) || repeat('0', 9900); takes jsonb; give jsonb; want jsonb; offer uuid; picks jsonb := '[[{"item": "card", "card": "sweetie", "n": 1}]]';
begin
  insert into card_ledger (account, card, kind, price) select bob, 'sweetie', 'bought', 0 from generate_series(1, 4);
  insert into card_ledger (account, card, kind, price) values (ann, 'rqsnare', 'bought', 0), (ann, 'splat', 'bought', 0);

  perform pg_temp.same(ann, 'post', jsonb_build_object('in_thread', t, 'through', a, 'body', 'As a player.'),
    format('select post(%L, %L, %L)', t, a, 'As a player.'), false);
  perform pg_temp.same(bob, 'play_card', jsonb_build_object('who', bob, 'card', 'sweetie', 'through', b, 'target', p, 'config', '{}'::jsonb, 'price', 0, 'message', '', 'reach', 'post', 'from_post', null),
    format('select play_card(who => %L, card => ''sweetie'', through => %L, target => %L, config => ''{}'', price => 0, message => '''', reach => ''post'', from_post => null)', bob, b, p));
  perform pg_temp.same(ann, 'set_card', jsonb_build_object('who', ann, 'card', 'rqsnare', 'through', a, 'target', p, 'config', '{"card": "sweetie"}'::jsonb, 'price', 0, 'catches', 'sweetie', 'phrase', null, 'passage', null, 'named', null, 'who_except', null),
    format('select set_card(who => %L, card => ''rqsnare'', through => %L, target => %L, config => ''{"card": "sweetie"}'', price => 0, catches => ''sweetie'')', ann, a, p));

  play := tests.act(a, 'card', t, '{"card": "rqwall", "message": "", "config": {}, "layer": 1}', wp);
  perform open_surface(play);
  perform pg_temp.same(bob, 'draw_on_surface', jsonb_build_object('who', bob, 'through', b, 'play', play, 'payload', '{"groups": []}'::jsonb, 'coats', cells, 'places', '[]'::jsonb, 'most', 4000),
    format('select draw_on_surface(%L, %L, %L, ''{"groups": []}'', %L, ''[]'', 4000)', bob, b, play, cells));
  select jsonb_agg(jsonb_build_object('draw', c.draw, 'takes', repeat('E', 100) || repeat('0', 9900))) into takes from surface_coats c;
  perform pg_temp.same(ann, 'wash_surface', jsonb_build_object('who', ann, 'through', a, 'play', play, 'payload', '{"cuts": []}'::jsonb, 'takes', takes),
    format('select wash_surface(%L, %L, %L, ''{"cuts": []}'', %L)', ann, a, play, takes));

  give := '[{"item": "card", "card": "splat", "n": 1}]';
  want := '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]';
  answer := pg_temp.same(ann, 'post_offer', jsonb_build_object('who', ann, 'give', give, 'want', want), format('select post_offer(%L, %L, %L)', ann, give, want));
  select o.offer into offer from trade_open o where o.account = ann;
  perform pg_temp.same(bob, 'take_offer', jsonb_build_object('who', bob, 'offer', offer, 'picks', picks), format('select take_offer(%L, %L, %L)', bob, offer, picks));
end $$;

-- ---- 7. A purge of several batches ----
do $$
declare
  alice uuid := tests.account('rq-purge');
  n integer;
begin
  -- 4,000 rows at one moment, then 7,000 at the next, which the first batch of 5,000 cuts and the second too; then 2,000 apart; and one row on each side of the seven days.
  insert into requests (account, request, digest, at) select alice, gen_random_uuid(), 'd', now() - interval '30 days' from generate_series(1, 4000);
  insert into requests (account, request, digest, at) select alice, gen_random_uuid(), 'd', now() - interval '20 days' from generate_series(1, 7000);
  insert into requests (account, request, digest, at) select alice, gen_random_uuid(), 'd', now() - interval '10 days' + g * interval '1 second' from generate_series(1, 2000) g;
  insert into requests (account, request, digest, at) values (alice, gen_random_uuid(), 'd', now() - interval '7 days' + interval '1 minute');
  insert into requests (account, request, digest, at) values (alice, gen_random_uuid(), 'd', now() - interval '7 days 1 minute');
  n := purge_requests();
  perform pg_temp.expect(n = 13001, 'the purge counted ' || n || ' of 13001');
  perform pg_temp.expect((select count(*) from requests where account = alice) = 1, 'the purge left old rows, or took the young one');
end $$;

-- ---- 8. The job ----
do $$
declare
  c record;
begin
  select * into c from cron.job where jobname = 'kayfabb-requests';
  perform pg_temp.expect(c.command like '%purge_requests()%record_job_run(''kayfabb-requests'')%', 'the job is ' || coalesce(c.command, 'not scheduled'));
  perform pg_temp.expect(exists (select 1 from job_runs where job = 'kayfabb-requests'), 'the job has no job_runs row');
  update job_runs set last_ok_at = null where job = 'kayfabb-requests';
  execute c.command;
  perform pg_temp.expect((select last_ok_at is not null from job_runs where job = 'kayfabb-requests'), 'the job recorded no heartbeat');
  delete from job_runs where job = 'kayfabb-requests';
  perform schedule_requests();
  perform pg_temp.expect(exists (select 1 from job_runs where job = 'kayfabb-requests'), 'scheduling the job did not say it is scheduled');
  perform pg_temp.expect((select count(*) from cron.job where jobname = 'kayfabb-requests') = 1, 'the job is scheduled twice');
  insert into settings (key, value) values ('jobGraceMinutes', '{"kayfabb-requests": 30}') on conflict (key) do update set value = excluded.value;
end $$;
