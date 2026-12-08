-- The meeting writes no memory and no profile (supabase/migrations/0474_meeting_writes_no_memory.sql; docs/plans/2026-12-04-staff-recap-plan.md, Task 5; the design, section 8).
--
-- apply_meeting is given the old payload in full: the Boss's memory and profile and an order's memory. It writes no staff_memory row and no staff_profiles row for the Boss or the Mod, and
-- still writes the order, the move and the bank. A payload that carries none of them applies the same.
-- (Poison: the 0448 body copied unchanged. Red on "the meeting wrote a staff_memory row".)

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

do $$
declare
  general uuid;
  m1 bigint; m2 bigint;
  r jsonb;
  old_payload jsonb;
begin
  select id into general from boards where slug = 'general';
  insert into characters (name, staff, staff_kind, debuted_at) values ('Nm Boss', 'nm-boss', 'persona', now()), ('Nm Mod', 'nm-mod', 'persona', now());
  insert into staff_offices (staff, office, cause) values ('nm-mod', 'mod', 'admin');
  insert into move_kinds (key, structural) values ('renameBoard', true) on conflict (key) do nothing;
  insert into demand_kinds (key) values ('postsOnBoard') on conflict (key) do nothing;
  insert into settings (key, value) values ('structuralHoldHours', '24') on conflict (key) do update set value = excluded.value;
  insert into settings (key, value) values ('modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 2, 'most', 12), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
    'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 60, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
    'cap', jsonb_build_object('punishments', 3, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15, 'concessionsPerDay', 60, 'concessionWriteMinutes', 15))
    on conflict (key) do update set value = excluded.value;
  update seasons set boss = 'nm-boss' where ends_at is null;
  insert into move_bank (staff, balance, as_of) values ('nm-boss', 20, now());

  old_payload := jsonb_build_object('boss', 'nm-boss', 'weekly_moves', 0, 'bank_cap', 10, 'record', '{}'::jsonb,
    'moves', jsonb_build_array(jsonb_build_object('kind', 'renameBoard',
      'params', jsonb_build_object('board', general, 'name', 'Pie Place', 'premise', 'About pie', 'description', 'Welcome to pie'),
      'demand', jsonb_build_object('kind', 'postsOnBoard', 'params', jsonb_build_object('board', general, 'count', 5)),
      'go_live_at', now() + interval '48 hours', 'expires_in_hours', 48, 'why', 'Because.')),
    'memory', jsonb_build_object('hobby', jsonb_build_object('name', 'pie', 'since', '2031-04-01', 'from', 'Ann'), 'opinions', '[]'::jsonb, 'grudges', '[]'::jsonb, 'wheelhouse', '[]'::jsonb, 'realWorld', '[]'::jsonb, 'marks', '[]'::jsonb),
    'profile', jsonb_build_object('interests', jsonb_build_array('pie'), 'favorites', '[]'::jsonb, 'mood', 'smug', 'signature', 'It is decided.'),
    'orders', jsonb_build_array(jsonb_build_object('mod', 'nm-mod', 'boards', jsonb_build_array(general), 'order', 'Watch the pie.', 'allowance', 1,
      'memory', jsonb_build_object('hobby', jsonb_build_object('name', 'crosswords', 'since', '2031-04-01', 'from', 'Bob'), 'opinions', '[]'::jsonb, 'grudges', '[]'::jsonb, 'wheelhouse', '[]'::jsonb, 'realWorld', '[]'::jsonb, 'marks', '[]'::jsonb))));

  m1 := (begin_meeting('2031-04-01T09:00:00Z') ->> 'meeting')::bigint;
  r := apply_meeting(m1, old_payload);
  perform pg_temp.expect(r ->> 'status' = 'applied', 'the meeting did not apply: ' || r::text);
  perform pg_temp.expect(not exists (select 1 from staff_memory where staff in ('nm-boss', 'nm-mod')), 'the meeting wrote a staff_memory row');
  perform pg_temp.expect(not exists (select 1 from staff_profiles where staff in ('nm-boss', 'nm-mod')), 'the meeting wrote a staff_profiles row');
  perform pg_temp.expect((select count(*) from staff_orders where meeting = m1 and staff = 'nm-mod' and order_line = 'Watch the pie.' and allowance = 1) = 1, 'the order was not written');
  perform pg_temp.expect((select count(*) from queued_moves where meeting = m1 and staff = 'nm-boss') = 1, 'the move was not queued');

  m2 := (begin_meeting('2031-04-02T09:00:00Z') ->> 'meeting')::bigint;
  r := apply_meeting(m2, (old_payload - 'memory' - 'profile') || jsonb_build_object('orders', jsonb_build_array(jsonb_build_object('mod', 'nm-mod', 'boards', jsonb_build_array(general), 'order', 'Watch it.', 'allowance', 0))));
  perform pg_temp.expect(r ->> 'status' = 'applied', 'a payload with no memory did not apply: ' || r::text);
  perform pg_temp.expect(not exists (select 1 from staff_memory where staff in ('nm-boss', 'nm-mod')) and not exists (select 1 from staff_profiles where staff in ('nm-boss', 'nm-mod')), 'a second meeting wrote memory or a profile');
end $$;
