-- The crowd response section, Task 1 (docs/plans/2026-12-04-crowd-response-section-plan.md; design docs/plans/2026-12-04-staff-recap-design.md, sections 9 and 10): the read a persona's profile shows its crowd response from.
-- staff_days_crowd(of_staff): the persona's last seven days (staff_days rows, by their meetings' slots, newest first), each { slot, counts: { excitedPositive, excitedNegative, calmPositive, boredNegative }, outcome, stance, about, reason }
-- and no other key. `about` is { act, thread, seq } of the Act the day's stance is about, read through acts_public as the board shows it now, null where the day has none or the board no longer shows the Act (hidden since). An empty array
-- where the persona has no row. It never answers the weight, the diary entry, the loose ends, the Boss's word (word_meeting, word_answer, word_reason) or the day's window and write time.
-- Masks: nothing here reads an owner, a class or a reactor; the counts are the four quadrants the recap already stored, which the profile shows every reader, and `about` is what acts_public shows every reader. The answer is the same
-- for every caller. Granted to anon and authenticated, as the staff profile's other reads are (staff_career, 0083); the service role's own grant is its default.
-- Ways out: no state is added; a day is a persona's record and puts no player, character or post in a state. A busy instance: all of one persona's staff_days rows by the primary key (staff, meeting), about one a day,
-- each joined to its meeting by id and cut to the seven newest, then one probe of acts_public by id (0434) for each of at most seven Acts: it grows with one persona's days, never with players, Acts or viewers.
-- No function is replaced: nothing is copied.

create function staff_days_crowd(of_staff text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp
set plan_cache_mode = force_generic_plan set jit = off as $$
#variable_conflict use_column
begin
  return (
  select coalesce(jsonb_agg(x.j order by x.slot desc, x.meeting desc), '[]'::jsonb)
  from (
    select m.slot, d.meeting,
           jsonb_build_object('slot', m.slot,
             'counts', jsonb_build_object('excitedPositive', d.excited_positive, 'excitedNegative', d.excited_negative, 'calmPositive', d.calm_positive, 'boredNegative', d.bored_negative),
             'outcome', d.outcome, 'stance', d.stance,
             'about', (select jsonb_build_object('act', v.id, 'thread', v.thread, 'seq', v.seq)
                       from acts_public v where v.id = d.about and v.hidden is not true offset 0),
             'reason', d.reason) as j
    from staff_days d join meetings m on m.id = d.meeting
    where d.staff = of_staff
    order by m.slot desc, d.meeting desc
    limit 7
  ) x
  );
end
$$;
revoke execute on function staff_days_crowd(text) from public;
grant execute on function staff_days_crowd(text) to anon, authenticated;
