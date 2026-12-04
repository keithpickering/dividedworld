-- The staff recap, step 2, Task 4, plan gap A (docs/plans/2026-12-04-boss-word-plan.md): the Boss's meeting shows each persona's answer to its last word.
--
--   staff_word_answers(at)  for each persona the Boss's word of the newest ok meeting stands for at `at` (staff_points_latest: not lapsed after `talkingPointsHours`), its newest answer to that word,
--                           { staff: { answer, reason } }, both null where its days gave none. A persona the word does not stand for is absent: the meeting says nothing of it.
--
-- One read for the whole roster, so the meeting does not read each persona's days again. Masks: The System's own rows only (points and days); nothing about an owner, a class or a reaction. Way out: the word lapses
-- by itself after `talkingPointsHours`, and the next meeting writes a new one.
create function staff_word_answers(at timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with ok as (select m.id from meetings m where m.outcome = 'ok' order by m.slot desc limit 1),
  stands as (
    select p.staff, ok.id as meeting from staff_points p join ok on p.meeting = ok.id
    where staff_points_latest(p.staff, staff_word_answers.at) is not null
  )
  select coalesce(jsonb_object_agg(s.staff, jsonb_build_object('answer', d.word_answer, 'reason', d.word_reason)), '{}'::jsonb)
  from stands s
  left join lateral (select x.word_answer, x.word_reason from staff_days x where x.staff = s.staff and x.word_meeting = s.meeting order by x.at desc, x.meeting desc limit 1) d on true
$$;
revoke execute on function staff_word_answers(timestamptz) from public, anon, authenticated;
grant execute on function staff_word_answers(timestamptz) to service_role;
