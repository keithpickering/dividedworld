-- The Pound, Task 3 (docs/plans/2026-12-21-the-pound-plan.md): a player's own reads keep to the stretch they held a mask for. A mask is A's until T and B's from T:
-- a row dated before T is A's alone, one dated at or after T is B's alone, whenever it was written. A mask that never moved reads as before.
--
-- Not decided by the Spec, so not asserted: the order of the rows each read returns; what else log_page's people holds.

-- The ids of my_infractions, my_ballots, my_appeals and class_history rows of a mask, as the caller reads them, sorted.
create function pg_temp.seen(what text, mask uuid) returns text language plpgsql as $$
declare out text;
begin
  execute case what
    when 'class_history' then 'select coalesce(string_agg(started_at::text, '','' order by started_at), '''') from class_history where "character" = $1'
    when 'my_infractions' then 'select coalesce(string_agg(infraction::text, '','' order by infraction::text), '''') from my_infractions where "character" = $1'
    when 'my_ballots' then 'select coalesce(string_agg(act::text, '','' order by act::text), '''') from my_ballots where "character" = $1'
    when 'my_appeals' then 'select coalesce(string_agg(appeal::text, '','' order by appeal::text), '''') from my_appeals where "character" = $1'
  end into out using mask;
  return out;
end $$;
create function pg_temp.ids(variadic list uuid[]) returns text language sql as $$
  select coalesce(string_agg(x::text, ',' order by x::text), '') from unnest(list) x $$;
create function pg_temp.moments(variadic list timestamptz[]) returns text language sql as $$
  select coalesce(string_agg(x::text, ',' order by x), '') from unnest(list) x $$;
-- One infraction about a post of the mask's, and A's or B's appeal of it.
create function pg_temp.infraction(mask uuid, t uuid, post uuid, at timestamptz) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.warn_writer', 'on', true);
  made := tests.act(null, 'infraction', t, jsonb_build_object('character', mask, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', (select board from threads where id = t),
                    'about_act', post, 'visit_act', null, 'staff', 'st-mod', 'expires_at', (at + interval '14 days')::text), null, at);
  perform set_config('kayfabb.warn_writer', '', true);
  return made;
end $$;
create function pg_temp.appeal(mask uuid, t uuid, inf uuid, at timestamptz) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.appeal_writer', 'on', true);
  made := tests.act(mask, 'appeal', t, '{"plea": "No."}', inf, at);
  perform set_config('kayfabb.appeal_writer', '', true);
  return made;
end $$;
create function pg_temp.ballot(mask uuid, host uuid, t uuid, at timestamptz) returns uuid language plpgsql as $$
declare p uuid; poll uuid;
begin
  p := tests.post(host, t, 'Poll host.', at - interval '2 seconds');
  poll := tests.act(host, 'poll', t, '{"question": "Which?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', p, at - interval '1 second');
  return tests.act(mask, 'ballot', t, '{"picks": [0]}', poll, at);
end $$;

do $$
declare
  a uuid := tests.account('rs-a'); b uuid := tests.account('rs-b'); c uuid := tests.account('rs-c');
  t uuid := tests.thread('Rs');
  cut timestamptz := now() - interval '1 day';
  base timestamptz := now() - interval '10 days';
  m uuid; n uuid; host uuid; bot uuid; cause uuid; p uuid; q uuid; s bigint; line bigint; doc jsonb;
  ia uuid; ia_late uuid; ib uuid; ib_early uuid; aa uuid; ab uuid; ba uuid; bt uuid; bb uuid; ni uuid; na uuid; nb uuid;
  got text; r uuid;
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  today timestamptz; step interval;
begin
  m := tests.character(a, 'Rs Moved', 'alpha', base);
  n := tests.character(a, 'Rs Stays', 'alpha', base);
  host := tests.character(c, 'Rs Host', 'alpha', base);
  insert into characters (name, staff, staff_kind, debuted_at) values ('Rs Bot', 'st-mod', 'persona', now()) returning id into bot;
  p := tests.post(m, t, 'Before the move.', cut - interval '3 hours');
  q := tests.post(m, t, 'After the move.', cut + interval '3 hours');
  -- A settlement before the move that paid A on M, naming M's post.
  insert into settlements (starts_at, ends_at, season, applied_at) values (cut - interval '3 days', cut - interval '2 days', (select min(id) from seasons), cut - interval '2 days') returning id into s;
  insert into ledger (settlement, account, character, reason, amount) values (s, a, m, 'post.reacted', 120) returning id into line;
  insert into ledger_shares (ledger, act, quadrant, amount) values (line, p, 'excitedPositive', 120);

  -- Written before the move: one row of each kind on each side of it.
  insert into class_history (character, class_key, started_at) values (m, 'alpha', cut);
  ia := pg_temp.infraction(m, t, p, cut - interval '2 hours');
  aa := pg_temp.appeal(m, t, ia, cut - interval '1 hour');
  ba := pg_temp.ballot(m, host, t, cut - interval '1 hour');
  ib_early := pg_temp.infraction(m, t, q, cut + interval '1 hour');
  ni := pg_temp.infraction(n, t, tests.post(n, t, 'N.', base), cut - interval '2 hours');
  na := pg_temp.appeal(n, t, ni, cut + interval '2 hours');
  nb := pg_temp.ballot(n, host, t, cut + interval '2 hours');

  -- A mask that moves today, with two reports A made through it today and one B made after it moved. A never-moved mask has one.
  r := tests.character(a, 'Rs Reports', 'alpha', base);
  step := (now() - day_start) / 4;
  today := day_start + 2 * step;
  perform set_config('kayfabb.report_writer', 'on', true);
  perform tests.act(r, 'report', t, '{"reason": "one"}', tests.post(host, t, 'R1.', base), day_start + step);
  perform tests.act(r, 'report', t, '{"reason": "two"}', tests.post(host, t, 'R2.', base), day_start + step);
  perform tests.act(n, 'report', t, '{"reason": "three"}', tests.post(host, t, 'R3.', base), day_start + step);
  perform set_config('kayfabb.report_writer', '', true);

  cause := tests.post(host, t, 'cause');
  perform move_mask(m, b, cause, cut);
  perform move_mask(r, b, cause, today);
  perform set_config('kayfabb.report_writer', 'on', true);
  perform tests.act(r, 'report', t, '{"reason": "four"}', tests.post(host, t, 'R4.', base), day_start + 3 * step);
  perform set_config('kayfabb.report_writer', '', true);

  -- Written after the move: the same, on each side of it, and one dated at T itself.
  insert into class_history (character, class_key, started_at) values (m, 'beta', cut - interval '1 hour'), (m, 'beta', cut + interval '1 hour');
  ia_late := pg_temp.infraction(m, t, p, cut - interval '30 minutes');
  ib := pg_temp.infraction(m, t, q, cut + interval '2 hours');
  ab := pg_temp.appeal(m, t, ib, cut + interval '3 hours');
  bt := pg_temp.ballot(m, host, t, cut);
  bb := pg_temp.ballot(m, host, t, cut + interval '3 hours');

  -- ---- A ----
  perform tests.become(a);
  got := pg_temp.seen('class_history', m);
  if got is distinct from pg_temp.moments(base, cut - interval '1 hour') then raise exception 'class_history as A: %', got; end if;
  if exists (select 1 from my_characters where id = m) then raise exception 'my_characters as A still has the mask'; end if;
  if pg_temp.seen('my_infractions', m) is distinct from pg_temp.ids(ia, ia_late) then raise exception 'my_infractions as A: %', pg_temp.seen('my_infractions', m); end if;
  if pg_temp.seen('my_ballots', m) is distinct from pg_temp.ids(ba) then raise exception 'my_ballots as A: %', pg_temp.seen('my_ballots', m); end if;
  if pg_temp.seen('my_appeals', m) is distinct from pg_temp.ids(aa) then raise exception 'my_appeals as A: %', pg_temp.seen('my_appeals', m); end if;
  doc := log_page(null);
  if not exists (select 1 from jsonb_array_elements(doc -> 'people') x where x ->> 'id' = m::text) then raise exception 'log_page as A does not name the mask that moved in people'; end if;
  if exists (select 1 from my_reports_left where "character" = r) then raise exception 'my_reports_left as A lists a mask A no longer holds'; end if;
  if (select "left" from my_reports_left where "character" = n) is distinct from 2 then raise exception 'my_reports_left as A of the mask that never moved'; end if;
  -- The mask that never moved reads as before.
  if pg_temp.seen('class_history', n) is distinct from pg_temp.moments(base) or pg_temp.seen('my_infractions', n) is distinct from pg_temp.ids(ni)
     or pg_temp.seen('my_appeals', n) is distinct from pg_temp.ids(na) or pg_temp.seen('my_ballots', n) is distinct from pg_temp.ids(nb)
     or not exists (select 1 from my_characters where id = n) then
    raise exception 'a mask that never moved reads differently for its player';
  end if;
  perform tests.unbecome();

  -- ---- B ----
  perform tests.become(b);
  got := pg_temp.seen('class_history', m);
  if got is distinct from pg_temp.moments(cut, cut + interval '1 hour') then raise exception 'class_history as B: %', got; end if;
  if (select class from my_characters where id = m) is distinct from 'beta' then raise exception 'my_characters as B does not hold the mask with its latest class'; end if;
  if pg_temp.seen('my_infractions', m) is distinct from pg_temp.ids(ib_early, ib) then raise exception 'my_infractions as B: %', pg_temp.seen('my_infractions', m); end if;
  if pg_temp.seen('my_ballots', m) is distinct from pg_temp.ids(bt, bb) then raise exception 'my_ballots as B: %', pg_temp.seen('my_ballots', m); end if;
  if pg_temp.seen('my_appeals', m) is distinct from pg_temp.ids(ab) then raise exception 'my_appeals as B: %', pg_temp.seen('my_appeals', m); end if;
  if (select "left" from my_reports_left where "character" = r) is distinct from 2 then
    raise exception 'my_reports_left as B counts reports made before B held the mask: %', (select "left" from my_reports_left where "character" = r);
  end if;
  perform tests.unbecome();
end $$;
