-- Builder test (Task 1): on_system_board(ids) over the plan's table, a null inside the array, and the refusal of a signed-in caller.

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
  ta uuid; tb uuid; tp uuid;
  got uuid[];
  said text;
  who uuid := tests.account('st-bob');
begin
  if sys is null or general is null then raise exception 'the test database has no System board or no general board'; end if;
  insert into threads (board, title) values (sys, 'Builder System A') returning id into ta;
  insert into threads (board, title) values (sys, 'Builder System B') returning id into tb;
  insert into threads (board, title) values (general, 'Builder players') returning id into tp;
  if ta > tb then got := array[ta]; ta := tb; tb := got[1]; end if;

  perform set_config('role', 'service_role', true);

  got := on_system_board(array[tp, ta]);
  if got is distinct from array[ta] then raise exception 'System + players'' thread: %', got; end if;
  got := on_system_board(array[tb, ta, tb]);
  if got is distinct from array[ta, tb] then raise exception 'A, B, A ascending once each: %', got; end if;
  got := on_system_board(array[gen_random_uuid()]);
  if got is distinct from '{}'::uuid[] then raise exception 'no such thread: %', got; end if;
  got := on_system_board('{}'::uuid[]);
  if got is null or got is distinct from '{}'::uuid[] then raise exception 'empty: %', coalesce(got::text, 'SQL null'); end if;
  got := on_system_board(null);
  if got is null or got is distinct from '{}'::uuid[] then raise exception 'null: %', coalesce(got::text, 'SQL null'); end if;
  got := on_system_board(array[null, ta, null]::uuid[]);
  if got is distinct from array[ta] then raise exception 'a null inside the array is ignored: %', got; end if;
  got := on_system_board(array[null]::uuid[]);
  if got is null or got is distinct from '{}'::uuid[] then raise exception 'only a null inside: %', coalesce(got::text, 'SQL null'); end if;

  perform tests.unbecome();
  perform tests.become(who);
  said := pg_temp.refusal(format('select on_system_board(array[%L::uuid])', ta));
  perform tests.unbecome();
  if said is null then raise exception 'authenticated called on_system_board'; end if;
  if said !~ 'permission denied' then raise exception 'authenticated refused with: %', said; end if;

  perform set_config('role', 'anon', true);
  said := pg_temp.refusal(format('select on_system_board(array[%L::uuid])', ta));
  perform tests.unbecome();
  if said is null then raise exception 'anon called on_system_board'; end if;
  if said !~ 'permission denied' then raise exception 'anon refused with: %', said; end if;
end $$;
