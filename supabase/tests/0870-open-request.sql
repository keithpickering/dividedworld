-- Whether a post has a request still waiting (supabase/migrations/0870_open_request.sql; docs/plans/2026-12-29-summoned-staff-plan.md, Task 7): a turn that answers one is offered no pass.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
-- A first ruling on a post, as rule_request writes it (the trigger queues a confer).
create function pg_temp.ruled(post uuid, turn uuid, how text) returns bigint language sql as $$
  insert into staff_requests (request_act, thread, asker, staff, turn_act, ruling, office)
  select a.id, a.thread, a.character, 'or-mod', turn, how, 'mod' from acts a where a.id = post returning id
$$;
create function pg_temp.open(posts uuid[]) returns boolean language sql as $$ select open_request(posts) $$;
create function pg_temp.requests_read(posts uuid[]) returns bigint language plpgsql as $$
declare had bigint := (select coalesce(seq_tup_read, 0) + coalesce(idx_tup_fetch, 0) from pg_stat_xact_user_tables where relid = 'staff_requests'::regclass);
begin
  perform open_request(posts);
  return (select coalesce(seq_tup_read, 0) + coalesce(idx_tup_fetch, 0) from pg_stat_xact_user_tables where relid = 'staff_requests'::regclass) - had;
end $$;

do $$
declare
  ann uuid := tests.character(tests.account('or-ann'), 'Or Ann');
  t uuid := tests.thread('Or');
  turn uuid; waits uuid; other uuid; turned_down uuid; q bigint; past integer;
begin
  perform pg_temp.expect(to_regprocedure('open_request(uuid[])') is not null, 'there is no open_request');
  insert into characters (name, staff, staff_kind, debuted_at) values ('Or Mod', 'or-mod', 'persona', now() - interval '10 days');
  turn := (write_staff_act('or-mod', 'post', t, null, '{"body": "A turn."}') ->> 'id')::uuid;
  waits := tests.post(ann, t, 'Please lock this.');
  other := tests.post(ann, t, 'Hello.');
  turned_down := tests.post(ann, t, 'Please ban them.');
  perform pg_temp.expect(not pg_temp.open(array[waits, other]), 'nothing was asked');

  q := pg_temp.ruled(waits, turn, 'confer');
  perform pg_temp.ruled(turned_down, turn, 'reject');
  perform pg_temp.expect(pg_temp.open(array[waits]), 'a conferred request waits');
  perform pg_temp.expect(pg_temp.open(array[other, waits]), 'one of the posts holds it');
  perform pg_temp.expect(not pg_temp.open(array[other]), 'another post holds none');
  perform pg_temp.expect(not pg_temp.open(array[turned_down]), 'a rejected request waits on nobody');
  perform pg_temp.expect(not pg_temp.open('{}'), 'no posts');

  -- The history does not count: with many ruled requests behind, only the waiting ones are read.
  for past in 1 .. 300 loop
    perform pg_temp.ruled(tests.post(ann, t, 'An old ask ' || past), turn, 'reject');
  end loop;
  analyze staff_requests; analyze staff_requests_open;
  perform pg_temp.expect(pg_temp.requests_read(array[other]) <= 2, format('read %s rows of staff_requests for one that waits', pg_temp.requests_read(array[other])));

  insert into staff_request_rulings (request, ruling) values (q, 'lapsed');
  perform pg_temp.expect(not pg_temp.open(array[waits]), 'a lapsed request waits on nobody');
end $$;

do $$
begin
  if has_function_privilege('anon', 'open_request(uuid[])', 'execute') or has_function_privilege('authenticated', 'open_request(uuid[])', 'execute') then raise exception 'an API role can execute open_request'; end if;
  if not has_function_privilege('service_role', 'open_request(uuid[])', 'execute') then raise exception 'service_role cannot execute open_request'; end if;
end $$;
