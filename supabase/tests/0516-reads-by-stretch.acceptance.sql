-- The Pound, Task 3 (docs/plans/2026-12-21-the-pound-plan.md): a player's own reads keep to the stretch they held a mask for. A mask is A's until T and B's from T:
-- a row dated before T is A's alone, one dated at or after T is B's alone, whenever it was written. A mask that never moved reads as before.
--
-- Not decided by the Spec, so not asserted: the order of the rows each read returns; what else log_page's people holds.
--
-- The last block is my_duels (Loser Leaves Town's view): a decided duel is a row for whoever held the caller's side at its settlement's applied_at. It is guarded on the view
-- existing and goes through dynamic SQL, so it runs only once that build is in; on a database without the view it is skipped.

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

-- ---- my_duels, where the database has it: by the settlement's applied_at, not by when the duel was played ----
do $$
declare a uuid; b uuid; c uuid; m uuid; other uuid; t uuid; post uuid; play uuid; caster uuid; target uuid; ban uuid; sid bigint; cut timestamptz := now() - interval '1 day'; n integer; got text;
  plays uuid[] := '{}';
  applied timestamptz[] := array[now() - interval '25 hours', now() - interval '1 day', now() - interval '23 hours'];
begin
  if to_regclass('public.my_duels') is null then return; end if;
  a := tests.account('rsd-a');
  b := tests.account('rsd-b');
  c := tests.account('rsd-c');
  m := tests.character(a, 'Rsd Moved', 'alpha', now() - interval '40 days');
  other := tests.character(c, 'Rsd Other', 'alpha', now() - interval '40 days');
  t := tests.thread('Rsd');
  execute $q$insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('rsd-duel', 'Rsd Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}')$q$;
  -- Three duels, all played before T, m on either side. They are applied an hour before T, at T and an hour after T; every window ends before T.
  for n in 1 .. 3 loop
    post := tests.post(other, t, 'Played from here ' || n, cut - interval '20 days');
    caster := case when n = 2 then other else m end;
    target := case when n = 2 then m else other end;
    play := tests.act(caster, 'card', t, jsonb_build_object('card', 'rsd-duel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', target, 'targetName', case when n = 2 then 'Rsd Moved' else 'Rsd Other' end,
      'starts', cut - interval '19 days', 'ends', cut - interval '18 days'), post, cut - interval '19 days' + n * interval '1 minute');
    execute 'insert into duel_sides (play, "character", opens, closes) values ($1, $2, $4, $5), ($1, $3, $4, $5)' using play, m, other, cut - interval '19 days', cut - interval '18 days';
    insert into settlements (starts_at, ends_at, season, applied_at)
      select cut - (12 - n) * interval '1 day', cut - (11 - n) * interval '1 day', id, applied[n] from seasons where ends_at is null
      returning id into sid;
    -- The side with less, or both on a tie, has its ban (duel_results' own check): here the caster.
    perform set_config('kayfabb.warn_writer', 'on', true);
    ban := tests.act(null, 'ban', t, jsonb_build_object('character', caster, 'days', 3, 'until', applied[n] + interval '3 days', 'season', 1, 'play_act', play,
      'duel', jsonb_build_object('card', 'rsd-duel', 'caster', caster, 'target', target, 'caster_amount', 100, 'target_amount', 250)), null, applied[n]);
    perform set_config('kayfabb.warn_writer', '', true);
    execute 'insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban) values ($1, $2, $3, $4, 100, 250, $5)'
      using sid, play, caster, target, ban;
    plays := plays || play;
  end loop;
  perform move_mask(m, b, tests.post(other, t, 'cause'), cut);

  perform tests.become(a);
  execute 'select coalesce(string_agg(play::text, '','' order by play::text), '''') from my_duels where "character" = $1' into got using m;
  perform tests.unbecome();
  if got is distinct from pg_temp.ids(plays[1]) then raise exception 'my_duels as A is not the one duel applied before the mask moved: % (the three, applied before T, at T and after: %)', got, plays; end if;
  perform tests.become(b);
  execute 'select coalesce(string_agg(play::text, '','' order by play::text), '''') from my_duels where "character" = $1' into got using m;
  perform tests.unbecome();
  if got is distinct from pg_temp.ids(plays[2], plays[3]) then raise exception 'my_duels as B is not the two duels applied at or after the mask moved: % (the three, applied before T, at T and after: %)', got, plays; end if;
end $$;
