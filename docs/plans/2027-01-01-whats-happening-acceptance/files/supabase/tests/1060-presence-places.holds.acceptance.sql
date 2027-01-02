-- [holds] Acceptance tests for docs/plans/2027-01-01-whats-happening-plan.md, Task 1: here at a thread, a board and the index
-- answers that place's box, as it did before. Written from the Spec before the code.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

do $$
declare
  ann uuid := tests.account('pp-holds-ann');
  bob uuid := tests.account('pp-holds-bob');
  a uuid := tests.character(ann, 'Pp Holds Ann');
  b uuid := tests.character(bob, 'Pp Holds Bob');
  t uuid := tests.thread('Pp holds');
  gen uuid := (select board from threads where id = t);
  got jsonb;
begin
  perform tests.become(bob);
  perform here('thread', t, b);
  perform tests.become(ann);
  got := here('thread', t, a);
  perform pg_temp.expect(got = presence_box('thread', t) and jsonb_array_length(got -> 'names') = 2, '[holds] here at a thread answers the thread''s box: ' || got::text);
  got := here('board', gen, a);
  perform pg_temp.expect(got = presence_box('board', gen) and jsonb_array_length(got -> 'names') = 2, '[holds] here at a board answers the board''s box: ' || got::text);
  got := here('index', null, a);
  perform pg_temp.expect(got = presence_box('index', null) and jsonb_array_length(got -> 'names') = 2, '[holds] here at the index answers the index''s box: ' || got::text);
  perform tests.unbecome();
end $$;
