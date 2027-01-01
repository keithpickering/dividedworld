-- [holds] Acceptance tests for docs/plans/2027-01-01-whats-happening-plan.md, Task 4: with no mark, a thread's place on a board's
-- page is how far it was read, as it was before. Written from the Spec before the code.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- A board of its own.
create function pg_temp.board(slug_ text) returns uuid language sql as $$
  insert into boards (slug, name) values (slug_, initcap(slug_)) returning id
$$;
-- A thread of `n` posts by `by_`, one an hour, the last an hour ago.
create function pg_temp.thread(on_board uuid, by_ uuid, n integer) returns uuid language plpgsql as $$
declare t uuid; i integer;
begin
  insert into threads (board, title) values (on_board, 'Rm ' || gen_random_uuid()) returning id into t;
  for i in 1..n loop perform tests.post(by_, t, 'post ' || i, now() - (n - i + 1) * interval '1 hour'); end loop;
  return t;
end $$;
-- The place a board's page gives for a thread.
create function pg_temp.place(who uuid, slug_ text, t uuid) returns integer language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(who);
  got := board_page(slug_, 1, '{}');
  perform tests.unbecome();
  return (select (r ->> 'furthest_seq')::integer from jsonb_array_elements(got -> 'reading') r where r ->> 'thread' = t::text);
end $$;
create function pg_temp.read_to(who uuid, t uuid, seq integer) returns void language plpgsql as $$
begin
  perform tests.become(who);
  perform mark_read(t, seq);
  perform tests.unbecome();
end $$;

do $$
declare
  ann uuid := tests.account('rm-holds-ann');
  bob uuid := tests.character(tests.account('rm-holds-bob'), 'Rm Holds Bob');
  b uuid := pg_temp.board('rm-holds');
  t uuid := pg_temp.thread(b, bob, 5);
begin
  perform pg_temp.read_to(ann, t, 2);
  perform pg_temp.expect(pg_temp.place(ann, 'rm-holds', t) = 2, '[holds] with no mark, a thread read to 2 of 5 has the place 2');
end $$;
