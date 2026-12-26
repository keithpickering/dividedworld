-- One press happens once, Task 1 (docs/plans/2026-12-24-one-press-plan.md): the database runs a press once.
--
-- Every call is made as its caller and read back through pg_temp.run, which answers {"ok": <result>} or the refusal's SQLSTATE, message and
-- hint; a refused call rolls back, as PostgREST's own request does. now() does not move within this file, so age is made by moving `at` back.
--
-- Not decided by the Spec, so not asserted: the SQLSTATE of the two refusals in words; which of them is made where a closed id meets another
-- digest; what settle_request leaves in the table; what request_answer answers as JSON null or SQL null.

create function pg_temp.run(who uuid, stmt text, as_service boolean default false) returns jsonb language plpgsql as $$
declare out jsonb; state text; msg text; hinted text;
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
    get stacked diagnostics state = returned_sqlstate, msg = message_text, hinted = pg_exception_hint;
    return jsonb_build_object('state', state, 'message', msg, 'hint', hinted);
  end;
end $$;

-- The result of a call that must be taken.
create function pg_temp.ok(who uuid, stmt text, what text, as_service boolean default false) returns jsonb language plpgsql as $$
declare r jsonb := pg_temp.run(who, stmt, as_service);
begin
  if not r ? 'ok' then raise exception '%: refused with % "%"', what, r ->> 'state', r ->> 'message'; end if;
  return r -> 'ok';
end $$;

-- A refusal in exactly these words, marked as one a player is shown.
create function pg_temp.words(r jsonb, words text, what text) returns void language plpgsql as $$
begin
  if r ? 'ok' then raise exception '%: it was taken, answering %; expected "%"', what, r -> 'ok', words; end if;
  if r ->> 'message' is distinct from words then raise exception '%: said "%", expected "%"', what, r ->> 'message', words; end if;
  if r ->> 'hint' is distinct from 'kayfabb.refusal' then raise exception '%: the hint is "%"', what, r ->> 'hint'; end if;
end $$;

create function pg_temp.once(req uuid, digest text, thread uuid, mask uuid, body text) returns text language sql as $$
  select format('select act_once(request => %L, digest => %L, call => %L, args => %L::jsonb)', req, digest, 'post',
    jsonb_build_object('in_thread', thread, 'through', mask, 'body', body)) $$;
create function pg_temp.once_for(who uuid, req uuid, digest text, call text, args jsonb) returns text language sql as $$
  select format('select act_once_for(who => %L, request => %L, digest => %L, call => %L, args => %L::jsonb)', who, req, digest, call, args) $$;
create function pg_temp.settle(req uuid) returns text language sql as $$
  select format('select settle_request(request => %L)', req) $$;
create function pg_temp.asked(req uuid, digest text) returns text language sql as $$
  select format('select request_answer(request => %L, digest => %L)', req, digest) $$;
create function pg_temp.posts(thread uuid) returns bigint language sql as $$
  select count(*) from acts a where a.thread = posts.thread and a.kind = 'post' $$;

-- A public function for the service's side: it takes the account, and arguments of several types with one left to its default.
create table public.t_probes (who uuid, n integer, tags integer[], extra jsonb, note text);
create function public.t_probe(who uuid, n integer, tags integer[], extra jsonb, note text default 'left out') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if n < 0 then raise exception 'the probe says no' using errcode = 'P0001', hint = 'kayfabb.refusal'; end if;
  insert into t_probes values (who, n, tags, extra, note);
  return jsonb_build_object('who', who, 'n', n, 'tags', to_jsonb(tags), 'extra', extra, 'note', note);
end $$;
revoke all on function public.t_probe(uuid, integer, integer[], jsonb, text) from public, anon, authenticated;
grant execute on function public.t_probe(uuid, integer, integer[], jsonb, text) to service_role;

do $$
declare
  alice uuid := tests.account('once-alice');
  bob uuid := tests.account('once-bob');
  cyn uuid := tests.account('once-cyn');
  am uuid := tests.character(alice, 'Once Alice');
  bm uuid := tests.character(bob, 'Once Bob');
  t uuid := tests.thread('One press');
  r1 uuid := gen_random_uuid();
  r2 uuid := gen_random_uuid();
  r3 uuid := gen_random_uuid();
  r4 uuid := gen_random_uuid();
  r5 uuid := gen_random_uuid();
  other text := 'that request was for something else; press again';
  off text := 'that was called off; press again';
  first jsonb; got jsonb; direct jsonb; through jsonb; n bigint; rows_before bigint; cmd text; sched text; args jsonb;
begin
  -- The table.
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requests'
        and (column_name, data_type) in (('account', 'uuid'), ('request', 'uuid'), ('digest', 'text'), ('answer', 'jsonb'), ('at', 'timestamp with time zone'))) is distinct from 5 then
    raise exception 'requests should hold account uuid, request uuid, digest text, answer jsonb and at timestamptz';
  end if;
  if (select array_agg(a.attname::text order by k.ord) from pg_index i cross join lateral unnest(i.indkey::int2[]) with ordinality k(attnum, ord)
        join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
       where i.indrelid = 'public.requests'::regclass and i.indisprimary) is distinct from array['account', 'request'] then
    raise exception 'the primary key of requests should be (account, request)';
  end if;

  -- Run once, and replayed.
  first := pg_temp.ok(alice, pg_temp.once(r1, 'd1', t, am, 'Once only.'), 'the first press');
  if first -> 'again' is distinct from 'false'::jsonb then raise exception 'the first press should answer again: false, got %', first; end if;
  if first -> 'answer' ->> 'id' is null then raise exception 'the answer should be what post returned, got %', first; end if;
  if pg_temp.posts(t) is distinct from 1 then raise exception 'the first press should write one post, not %', pg_temp.posts(t); end if;
  if (select id::text from acts where thread = t and kind = 'post') is distinct from first -> 'answer' ->> 'id' then raise exception 'the answer should name the post written'; end if;
  got := pg_temp.ok(alice, pg_temp.once(r1, 'd1', t, am, 'Once only.'), 'the same press again');
  if got is distinct from jsonb_build_object('answer', first -> 'answer', 'again', true) then raise exception 'a copy should answer the first answer with again: true, got %', got; end if;
  if pg_temp.posts(t) is distinct from 1 then raise exception 'a copy wrote again'; end if;

  -- Another digest.
  perform pg_temp.words(pg_temp.run(alice, pg_temp.once(r1, 'd2', t, am, 'Something else.')), other, 'the same id with another digest');
  if pg_temp.posts(t) is distinct from 1 then raise exception 'another digest wrote something'; end if;

  -- Row security and privileges, with a row in the table.
  if not (select relrowsecurity from pg_class where oid = 'public.requests'::regclass) then raise exception 'requests has no row security'; end if;
  if has_table_privilege('anon', 'public.requests', 'select, insert, update, delete, truncate, references, trigger')
     or has_table_privilege('authenticated', 'public.requests', 'select, insert, update, delete, truncate, references, trigger')
     or has_any_column_privilege('anon', 'public.requests', 'select, insert, update, references')
     or has_any_column_privilege('authenticated', 'public.requests', 'select, insert, update, references') then
    raise exception 'anon and authenticated should hold no privilege on requests';
  end if;

  -- A call that raises: its own message, code and hint, and the id is as if never sent.
  direct := pg_temp.run(alice, format('select post(in_thread => %L, through => %L, body => %L)', t, bm, 'Not mine.'));
  if direct ? 'ok' then raise exception 'posting through another player''s character should be refused'; end if;
  through := pg_temp.run(alice, pg_temp.once(r2, 'd1', t, bm, 'Not mine.'));
  if through is distinct from direct then raise exception 'a raising call should reach the caller as it is: expected %, got %', direct, through; end if;
  got := pg_temp.ok(alice, pg_temp.once(r2, 'd2', t, am, 'Now mine.'), 'the same id after a refused call');
  if got -> 'again' is distinct from 'false'::jsonb then raise exception 'a refused call should leave the id unused, got %', got; end if;
  if pg_temp.posts(t) is distinct from 2 then raise exception 'the id of a refused call should run later'; end if;

  -- Settling a press that landed, twice.
  for i in 1..2 loop
    got := pg_temp.ok(alice, pg_temp.settle(r1), 'settling a landed press');
    if got is distinct from jsonb_build_object('did', 'landed', 'answer', first -> 'answer') then raise exception 'settling a landed press (time %) answered %', i, got; end if;
  end loop;
  got := pg_temp.ok(alice, pg_temp.once(r1, 'd1', t, am, 'Once only.'), 'a copy after settling a landed press');
  if got is distinct from jsonb_build_object('answer', first -> 'answer', 'again', true) then raise exception 'settling a landed press should not close it, got %', got; end if;

  -- Settling an id that never landed closes it, twice.
  for i in 1..2 loop
    got := pg_temp.ok(alice, pg_temp.settle(r3), 'settling an unused id');
    if got is distinct from '{"did": "nothing"}'::jsonb then raise exception 'settling an unused id (time %) answered %', i, got; end if;
  end loop;
  n := pg_temp.posts(t);
  perform pg_temp.words(pg_temp.run(alice, pg_temp.once(r3, 'd1', t, am, 'Too late.')), off, 'act_once with a closed id');
  args := jsonb_build_object('who', alice, 'n', 1, 'tags', jsonb_build_array(), 'extra', null);
  perform pg_temp.words(pg_temp.run(null, pg_temp.once_for(alice, r3, 'd1', 't_probe', args), true), off, 'act_once_for with a closed id');
  if pg_temp.posts(t) <> n or exists (select 1 from t_probes) then raise exception 'a closed id ran something'; end if;

  -- request_answer: landed, null and writing nothing, another digest, closed.
  got := pg_temp.ok(alice, pg_temp.asked(r1, 'd1'), 'asking for a landed press');
  if got is distinct from jsonb_build_object('answer', first -> 'answer') then raise exception 'request_answer of a landed press answered %', got; end if;
  select count(*) into rows_before from requests;
  got := pg_temp.ok(alice, pg_temp.asked(r4, 'd1'), 'asking for an unused id');
  if got is not null and got <> 'null'::jsonb then raise exception 'request_answer of an unused id should be null, got %', got; end if;
  if (select count(*) from requests) is distinct from rows_before then raise exception 'request_answer should write nothing'; end if;
  perform pg_temp.words(pg_temp.run(alice, pg_temp.asked(r1, 'd2')), other, 'request_answer with another digest');
  perform pg_temp.words(pg_temp.run(alice, pg_temp.asked(r3, 'd1')), off, 'request_answer of a closed id');
  got := pg_temp.ok(alice, pg_temp.once(r4, 'd1', t, am, 'Asked first.'), 'a press after it was asked for');
  if got -> 'again' is distinct from 'false'::jsonb then raise exception 'asking for an id should not use it up, got %', got; end if;

  -- An id is its account's.
  n := pg_temp.posts(t);
  got := pg_temp.ok(bob, pg_temp.once(r1, 'bob', t, bm, 'Bob''s own.'), 'another account with the same id');
  if got -> 'again' is distinct from 'false'::jsonb or got -> 'answer' ->> 'id' = first -> 'answer' ->> 'id' then raise exception 'another account''s same id should run as its own, got %', got; end if;
  if pg_temp.posts(t) is distinct from n + 1 then raise exception 'another account''s same id wrote nothing'; end if;
  got := pg_temp.ok(cyn, pg_temp.settle(r1), 'settling an id that another account landed');
  if got is distinct from '{"did": "nothing"}'::jsonb then raise exception 'another account''s landed id should settle as nothing, got %', got; end if;
  got := pg_temp.ok(cyn, pg_temp.settle(gen_random_uuid()), 'settling an id nobody landed');
  if got is distinct from '{"did": "nothing"}'::jsonb then raise exception 'an id nobody landed should settle as nothing, got %', got; end if;
  got := pg_temp.ok(alice, pg_temp.asked(r1, 'd1'), 'asking after another account settled the same id');
  if got is distinct from jsonb_build_object('answer', first -> 'answer') then raise exception 'another account closing an id should not touch this one, got %', got; end if;
  got := pg_temp.ok(bob, pg_temp.once(r3, 'bob', t, bm, 'Closed only for Alice.'), 'another account with a closed id');
  if got -> 'again' is distinct from 'false'::jsonb then raise exception 'an id closed for one account should run for another, got %', got; end if;

  -- Signed out, and who may call what.
  n := pg_temp.posts(t);
  foreach cmd in array array[pg_temp.once(r5, 'd1', t, am, 'Nobody.'), pg_temp.settle(r5), pg_temp.asked(r5, 'd1')] loop
    got := pg_temp.run(null, cmd);
    if got ? 'ok' or got ->> 'state' not in ('28000', '42501') then raise exception 'signed out, % should be refused (28000 or no privilege), got %', cmd, got; end if;
  end loop;
  args := jsonb_build_object('who', alice, 'n', 1, 'tags', jsonb_build_array(), 'extra', null);
  got := pg_temp.run(alice, pg_temp.once_for(alice, r5, 'd1', 't_probe', args));
  if got ->> 'state' is distinct from '42501' then raise exception 'authenticated may not call act_once_for, got %', got; end if;
  got := pg_temp.run(null, pg_temp.once_for(alice, r5, 'd1', 't_probe', args));
  if got ->> 'state' is distinct from '42501' then raise exception 'anon may not call act_once_for, got %', got; end if;
  got := pg_temp.run(alice, 'select to_jsonb(purge_requests())');
  if got ->> 'state' is distinct from '42501' then raise exception 'purge_requests is the service''s, got %', got; end if;
  if pg_temp.posts(t) <> n or exists (select 1 from t_probes) then raise exception 'a refused caller ran something'; end if;

  -- act_once runs the call with the player's own privileges: buy_card, the service's alone, is refused through it as without it.
  args := jsonb_build_object('who', alice, 'slot', tests.slot('sweetie'), 'price', 100);
  direct := pg_temp.run(alice, format('select buy_card(who => %L, slot => %L, price => 100)', alice, tests.slot('sweetie')));
  if direct ->> 'state' is distinct from '42501' then raise exception 'buy_card called by a player should be refused 42501, got %', direct; end if;
  select count(*) into rows_before from requests;
  n := (select count(*) from wallet_events);
  through := pg_temp.run(alice, format('select act_once(request => %L, digest => %L, call => %L, args => %L::jsonb)', r5, 'd1', 'buy_card', args));
  if through ? 'ok' or through ->> 'state' is distinct from '42501' or through ->> 'message' is distinct from direct ->> 'message' then
    raise exception 'buy_card through act_once should be refused as it is without it (%), got %', direct, through;
  end if;
  if (select count(*) from wallet_events) is distinct from n or (select count(*) from requests) is distinct from rows_before then raise exception 'a refused buy_card ran something'; end if;

  -- The service, for an account: named arguments of several types, one left to its default.
  args := jsonb_build_object('who', alice, 'n', 7, 'tags', jsonb_build_array(3, 4), 'extra', jsonb_build_object('a', jsonb_build_array(1, 'two')));
  through := pg_temp.ok(null, pg_temp.once_for(alice, r5, 'd1', 't_probe', args), 'a press by the service', true);
  if through is distinct from jsonb_build_object('answer', args || '{"note": "left out"}'::jsonb, 'again', false) then raise exception 'act_once_for should run the function with the named arguments, got %', through; end if;
  got := pg_temp.ok(null, pg_temp.once_for(alice, r5, 'd1', 't_probe', args), 'the same press by the service again', true);
  if got is distinct from jsonb_build_object('answer', through -> 'answer', 'again', true) then raise exception 'a copy by the service answered %', got; end if;
  if (select count(*) from t_probes) is distinct from 1 then raise exception 'the service''s press should run once'; end if;
  perform pg_temp.words(pg_temp.run(null, pg_temp.once_for(alice, r5, 'd2', 't_probe', args), true), other, 'the service with another digest');
  got := pg_temp.ok(alice, pg_temp.settle(r5), 'settling the service''s press as its account');
  if got is distinct from jsonb_build_object('did', 'landed', 'answer', through -> 'answer') then raise exception 'the service''s press is that account''s, got %', got; end if;
  args := jsonb_build_object('who', bob, 'n', -1, 'tags', jsonb_build_array(), 'extra', null);
  got := pg_temp.run(null, pg_temp.once_for(bob, r5, 'd1', 't_probe', args), true);
  if got is distinct from jsonb_build_object('state', 'P0001', 'message', 'the probe says no', 'hint', 'kayfabb.refusal') then raise exception 'a raising call by the service should reach the caller as it is, got %', got; end if;
  got := pg_temp.ok(null, pg_temp.once_for(bob, r5, 'd2', 't_probe', args || '{"n": 2}'::jsonb), 'the same id after the service was refused', true);
  if got -> 'again' is distinct from 'false'::jsonb then raise exception 'a refused call by the service should leave the id unused, got %', got; end if;

  -- Purge: rows older than seven days go, the rest stay.
  update requests set at = now() - interval '8 days' where account = alice and request in (r1, r2);
  update requests set at = now() - interval '6 days' where account = alice and request = r4;
  got := pg_temp.ok(null, 'select to_jsonb(purge_requests())', 'the purge', true);
  if got is distinct from '2'::jsonb then raise exception 'purge_requests should answer the 2 rows it deleted, got %', got; end if;
  if exists (select 1 from requests where account = alice and request in (r1, r2)) then raise exception 'rows older than seven days remain'; end if;
  if not exists (select 1 from requests where account = alice and request = r4) then raise exception 'a row six days old was purged'; end if;
  if not exists (select 1 from requests where account = bob and request = r1) then raise exception 'a new row was purged'; end if;

  -- The daily job.
  select command, schedule into cmd, sched from cron.job where jobname = 'kayfabb-requests';
  if cmd is null then raise exception 'the job kayfabb-requests is not scheduled'; end if;
  if sched !~ '^[0-9]+ [0-9]+ \* \* \*$' then raise exception 'kayfabb-requests should run daily, not at "%"', sched; end if;
  update requests set at = now() - interval '8 days' where account = alice and request = r4;
  execute cmd;
  if exists (select 1 from requests where account = alice and request = r4) then raise exception 'the job kayfabb-requests did not purge an old row'; end if;
end $$;
