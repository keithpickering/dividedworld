-- The staff recap, step 1, Task 6 (docs/plans/2026-12-04-staff-recap-plan.md; design docs/plans/2026-12-04-staff-recap-design.md, sections 5 and 7): the two reads the recaps run adds.
-- staff_days_recent(of_staff, at, most): a persona's last `most` rows whose meetings' slots are before `at`, of every outcome, oldest first, each { slot, outcome, counts, stance, reason }: the last days its prompt shows
-- and the counts the weight's median is taken over (a quiet or failed day is its zero counts and stays in). staff_mood_latest(of_staff): the mood of its newest profile row (a recap writes it), null where it has none; the
-- Boss's meeting shows each Mod's mood beside its day.
-- Masks: nothing here reads an owner, a class or a reactor; the counts are the four quadrants the recap already stored. Ways out: no state is added. A busy instance: each read is a handful of rows of one persona
-- (the primary key (staff, meeting) and staff_profiles_latest), never a scan that grows with players or Acts. Both are for the service role alone.
-- No function is replaced: nothing is copied.

create function staff_days_recent(of_staff text, at timestamptz, most integer) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.slot, x.meeting), '[]'::jsonb)
  from (
    select m.slot, d.meeting,
           jsonb_build_object('slot', m.slot, 'outcome', d.outcome,
             'counts', jsonb_build_object('excitedPositive', d.excited_positive, 'excitedNegative', d.excited_negative, 'calmPositive', d.calm_positive, 'boredNegative', d.bored_negative),
             'stance', d.stance, 'reason', d.reason) as j
    from staff_days d join meetings m on m.id = d.meeting
    where d.staff = staff_days_recent.of_staff and m.slot < staff_days_recent.at
    order by m.slot desc, d.meeting desc
    limit greatest(coalesce(staff_days_recent.most, 0), 0)
  ) x
$$;
revoke execute on function staff_days_recent(text, timestamptz, integer) from public, anon, authenticated;
grant execute on function staff_days_recent(text, timestamptz, integer) to service_role;

create function staff_mood_latest(of_staff text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select p.mood from staff_profiles p where p.staff = staff_mood_latest.of_staff order by p.at desc, p.id desc limit 1
$$;
revoke execute on function staff_mood_latest(text) from public, anon, authenticated;
grant execute on function staff_mood_latest(text) to service_role;
