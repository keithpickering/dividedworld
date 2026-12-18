-- Acceptance (Task 1): system_threads(ids) says which of the given threads are on The System's board, in ascending uuid order,
-- each once; an id that is no thread or is on a players' board is left out; null or empty gives '{}'; only the service role may call it.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlerrm;
end $$;

select tests.unbecome();

do $$
declare
  sys uuid := (select id from boards where slug = 'the-system');
  general uuid := (select id from boards where slug = 'general');
  ta uuid; tb uuid; tc uuid; tp uuid;
  got uuid[];
  who uuid := tests.account('st-ann');
  said text;
begin
  if sys is null or general is null then raise exception 'the test database has no System board or no general board'; end if;
  insert into threads (board, title) values (sys, 'System A') returning id into ta;
  insert into threads (board, title) values (sys, 'System B') returning id into tb;
  insert into threads (board, title) values (sys, 'System C') returning id into tc;
  insert into threads (board, title) values (general, 'Players'' thread') returning id into tp;
  -- ta, tb, tc in ascending order, whatever order they were made in.
  select array_agg(x order by x) into got from unnest(array[ta, tb, tc]) x;
  ta := got[1]; tb := got[2]; tc := got[3];

  perform set_config('role', 'service_role', true);

  -- A System thread and a players' thread: the System thread.
  got := system_threads(array[tp, ta]);
  if got is distinct from array[ta] then raise exception 'a System thread and a players'' thread: %', got; end if;

  -- Repeats once each, ascending, whatever order they were given.
  got := system_threads(array[tc, ta, tb, ta, tc]);
  if got is distinct from array[ta, tb, tc] then raise exception 'repeated System threads come back once each, ascending: % (wanted %)', got, array[ta, tb, tc]; end if;
  got := system_threads(array[tb, tp, ta]);
  if got is distinct from array[ta, tb] then raise exception 'the players'' thread is left out and the rest ascend: %', got; end if;

  -- No such thread.
  got := system_threads(array[gen_random_uuid()]);
  if got is distinct from '{}'::uuid[] then raise exception 'an id that is no thread: %', got; end if;
  got := system_threads(array[gen_random_uuid(), tb]);
  if got is distinct from array[tb] then raise exception 'an unknown id beside a System thread: %', got; end if;

  -- Empty and null give an empty array, never SQL null.
  got := system_threads('{}'::uuid[]);
  if got is null or got is distinct from '{}'::uuid[] then raise exception 'an empty array gives an empty array, not %', coalesce(got::text, 'SQL null'); end if;
  got := system_threads(null);
  if got is null or got is distinct from '{}'::uuid[] then raise exception 'null gives an empty array, not %', coalesce(got::text, 'SQL null'); end if;

  -- Only the thread's board decides: a players' thread alone gives nothing.
  got := system_threads(array[tp]);
  if got is distinct from '{}'::uuid[] then raise exception 'a players'' thread alone: %', got; end if;

  perform tests.unbecome();

  -- The grants: the service role alone.
  if has_function_privilege('anon', 'public.system_threads(uuid[])', 'execute') then raise exception 'anon can execute system_threads'; end if;
  if has_function_privilege('authenticated', 'public.system_threads(uuid[])', 'execute') then raise exception 'authenticated can execute system_threads'; end if;
  if not has_function_privilege('service_role', 'public.system_threads(uuid[])', 'execute') then raise exception 'the service role cannot execute system_threads'; end if;

  -- A call as a signed-in player is refused.
  perform tests.become(who);
  said := pg_temp.refusal(format('select system_threads(array[%L::uuid])', ta));
  perform tests.unbecome();
  if said is null then raise exception 'a signed-in player called system_threads'; end if;
  if said !~ 'permission denied' then raise exception 'a signed-in player is refused with permission denied, not: %', said; end if;
end $$;
