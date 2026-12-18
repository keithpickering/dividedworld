-- Staff pitches under a race (docs/plans/2026-12-18-staff-pitches-plan.md, Task 3): two sessions on one pitch, and a thread started while its board is being closed. A racer is a session of its own (dblink), so the rows are committed
-- (tests.commit); every name is this file's (pr-...), so no other file reads them. The beside file, 0495-staff-pitches.sql, holds the cases that need no second session.
--
--   write against write       one pitch written twice at once: one thread, one writer wins, the other says "that pitch is no longer open" (the row lock of `for update`).
--   write against pass        the same, a pass against a write, and a pass against a pass: the loser says so in those words and not in the one-way trigger's.
--   a board being closed      the closing move holds the board's key exclusively; a pitch written to that board in the meantime is refused at once (the start's lock is tried, never waited for), the pitch stays open, and no thread is written.
--                             The pitch's own lock_board_start and the one the threads trigger takes are the same key, so this case cannot tell the two apart; what it holds is that the pitch is neither dropped nor written there.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

do $$
declare
  p1 bigint; p2 bigint; p3 bigint; p4 bigint; p5 bigint;
  said text[];
  open_msg constant text := 'that pitch is no longer open';
begin
  -- Four open pitches, each with a meeting of its own, committed.
  perform tests.commit($sql$
    insert into characters (name, staff, staff_kind, debuted_at) values ('Pr Boss', 'pr-boss', 'persona', now()), ('Pr Member', 'pr-mem', 'persona', now());
    insert into boards (slug, name) values ('pr-a', 'Pr Board'), ('pr-b', 'Pr Board Two');
    update seasons set boss = 'pr-boss' where ends_at is null;
    insert into move_bank (staff, balance, as_of) values ('pr-boss', 20, now());
    do $d$ declare n integer; begin
      for n in 1..5 loop
        insert into staff_pitches (meeting, staff, board, subject) values ((begin_meeting('2033-03-01T00:00:00Z'::timestamptz + n * interval '1 hour') ->> 'meeting')::bigint, 'pr-mem', case when n = 5 then 'pr-b' else 'pr-a' end, 'Raced ' || n);
      end loop;
    end $d$;
  $sql$);
  select id into p1 from staff_pitches where subject = 'Raced 1';
  select id into p2 from staff_pitches where subject = 'Raced 2';
  select id into p3 from staff_pitches where subject = 'Raced 3';
  select id into p4 from staff_pitches where subject = 'Raced 4';
  select id into p5 from staff_pitches where subject = 'Raced 5';

  -- Write against write: one thread, one winner.
  said := tests.race_service(format('select write_pitch_thread(%s, ''Race one'', ''Words.'')', p1), format('select write_pitch_thread(%s, ''Race one'', ''Words.'')', p1));
  perform pg_temp.expect((said[1] is null) <> (said[2] is null) and coalesce(said[1], said[2]) = open_msg, 'two writers of one pitch: ' || said::text);
  perform pg_temp.expect((select count(*) from threads where title = 'Race one') = 1 and (select state from staff_pitches where id = p1) = 'written', 'two writers of one pitch wrote ' || (select count(*) from threads where title = 'Race one') || ' threads');

  -- Write against pass.
  said := tests.race_service(format('select write_pitch_thread(%s, ''Race two'', ''Words.'')', p2), format('select pass_pitch(%s, ''Not now.'')', p2));
  perform pg_temp.expect((said[1] is null) <> (said[2] is null) and coalesce(said[1], said[2]) = open_msg, 'a writer and a passer of one pitch: ' || said::text);
  perform pg_temp.expect((select state in ('written', 'passed') and ((state = 'written') = exists (select 1 from threads where title = 'Race two')) from staff_pitches where id = p2), 'a write against a pass left a thread and a pass, or neither');

  -- Pass against pass, and pass against drop.
  said := tests.race_service(format('select pass_pitch(%s, ''One.'')', p3), format('select pass_pitch(%s, ''Two.'')', p3));
  perform pg_temp.expect((said[1] is null) <> (said[2] is null) and coalesce(said[1], said[2]) = open_msg, 'two passers of one pitch: ' || said::text);
  said := tests.race_service(format('select pass_pitch(%s, ''One.'')', p4), format('select drop_pitch(%s, ''Two.'')', p4));
  perform pg_temp.expect((said[1] is null) <> (said[2] is null) and coalesce(said[1], said[2]) = open_msg, 'a passer and a dropper of one pitch: ' || said::text);

  -- A board being closed: this session holds the board's closing key, as a landing mergeBoard does until it commits.
  perform lock_board_closing((select id from boards where slug = 'pr-b'));
  said := tests.race_service(format('select write_pitch_thread(%s, ''Race five'', ''Words.'')', p5), 'select 1');
  perform pg_temp.expect(said[1] is not null and said[1] like '%being merged or closed%', 'a thread was written, or refused in other words, on a board being closed: ' || said::text);
  perform pg_temp.expect((select state from staff_pitches where id = p5) = 'open' and not exists (select 1 from threads where title = 'Race five'), 'a pitch whose board is being closed was ended or written');
end $$;
