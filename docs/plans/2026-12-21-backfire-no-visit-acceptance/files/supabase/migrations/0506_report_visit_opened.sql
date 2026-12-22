-- STUB for the acceptance tests of docs/plans/2026-12-21-backfire-no-visit-plan.md, Task 2: it gives my_reports its new last column, always null, so the tests fail on what the
-- column holds and not on its being missing. The view is otherwise 0422_spin_answers.sql's, and log_page is left alone. The build replaces this file whole.
create or replace view my_reports as
  select r.id as report, c.id as character, r.created_at as at, r.target_act_id as post, (select p.seq from acts p where p.id = r.target_act_id) as post_seq, r.thread,
         v.payload ->> 'verdict' as verdict, v.created_at as verdict_at, (select m.name from characters m where m.id = v.character) as mod_name,
         (select f.why from report_refunds f where f.report_act = r.id) as refund,
         v.id as verdict_act,
         null::boolean as visit_opened
  from characters c
  join acts r on r.kind = 'report' and r.character = c.id
  left join acts v on v.kind = 'report_verdict' and v.target_act_id = r.id
  where c.owner = auth.uid();
