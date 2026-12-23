-- A ban that names a play (supabase/migrations/0507_play_bans.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 3), beside the plan's 0507-play-bans.acceptance.sql, which holds what play_ban writes and refuses,
-- the ladder and the caller's own reads. This file holds what that one leaves open:
--   * play_ban waits for the banned character's row, as a filing and a heart do, and dates the ban once it has it;
--   * the ban Act's shape, key by key, and that the banned character is a side of the play;
--   * what play_ban says of each thing it refuses;
--   * infractions before and after a play's ban add up on one bar, and the ban that bar brings empties it;
--   * the alert's page names the other side, from either side;
--   * a play's ban ends by itself at its own end.
-- The cards and characters are this file's own (pb..., Pb ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- ---- play_ban waits for the character's row. Committed rows, so first. ----
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); t uuid := gen_random_uuid(); p uuid := gen_random_uuid(); k uuid := gen_random_uuid();
  tries integer := 0; let_go timestamptz; got jsonb;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'pb-race-a@test.invalid'), (%2$L, 'pb-race-b@test.invalid');
    insert into accounts (id) values (%1$L), (%2$L);
    insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, 'Pb Racer A', now(), now()), (%4$L, %2$L, 'Pb Racer B', now(), now());
    insert into class_history (character, class_key, started_at) values (%3$L, 'alpha', now()), (%4$L, 'alpha', now());
    insert into threads (id, board, title) select %5$L, b.id, 'Pb race' from boards b where b.slug = 'general';
    insert into acts (id, character, kind, thread, payload) values (%6$L, %4$L, 'post', %5$L, '{"body": "A racing post."}');
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('pbduel', 'Pb Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
    insert into acts (id, character, kind, thread, target_act_id, payload) values (%7$L, %3$L, 'card', %5$L, %6$L,
      jsonb_build_object('card', 'pbduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', %4$L::text, 'targetName', 'Pb Racer B', 'ends', now() + interval '1 day'));
  $sql$, ua, ub, a, b, t, p, k));
  perform extensions.dblink_connect('pb_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('pb_a', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('pb_h', 'begin');
  perform * from extensions.dblink('pb_h', format('select 1 from characters where id = %L for no key update', b)) as x(n integer);
  perform extensions.dblink_send_query('pb_a', format('select /* pb_a */ play_ban(%L, %L, 3, 250, 100)', b, k));
  loop
    -- A transaction reads one snapshot of pg_stat_activity until it is cleared. Up to 30 s, the lock_timeout, as 0106's race.
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity s where s.datname = current_database() and s.query like '%/* pb_a */%' and s.pid <> pg_backend_pid() and s.wait_event_type = 'Lock');
    tries := tries + 1;
    if tries > 1200 then raise exception 'play_ban never waited on the character''s row'; end if;
    perform pg_sleep(0.025);
  end loop;
  perform pg_sleep(0.05);
  let_go := clock_timestamp();
  perform extensions.dblink_exec('pb_h', 'commit');
  select r into got from extensions.dblink_get_result('pb_a') as x(r jsonb);
  perform extensions.dblink_disconnect('pb_h');
  perform extensions.dblink_disconnect('pb_a');
  perform pg_temp.expect((select x.created_at from acts x where x.id = (got ->> 'ban')::uuid) >= let_go, 'a play''s ban that waited on the row is dated before it had it');
end $$;

insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;

create function pg_temp.fresh(nm text) returns uuid language sql as $$ select tests.character(tests.account(replace(lower(nm), ' ', '-')), nm) $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
create function pg_temp.play(a uuid, b uuid) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Pb duel');
begin
  return tests.act(a, 'card', t, jsonb_build_object('card', 'pbduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'x', 'ends', now() + interval '1 day'), tests.post(b, t));
end $$;
create function pg_temp.strike(c uuid, band text) returns jsonb language sql as $$ select infract(c, band, tests.post(c, tests.thread('Pb strike')), 'pb-mod') $$;
-- What an insert of a ban Act answers, the writer's flag on: the constraint or the words that refused it, null when accepted. Nothing it writes is kept.
create function pg_temp.try_ban(payload jsonb, thread uuid) returns text language plpgsql as $$
declare c text;
begin
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values (null, 'ban', thread, payload);
  raise exception 'pb undo';
exception when others then
  if sqlerrm = 'pb undo' then return null; end if;
  get stacked diagnostics c = constraint_name;
  return coalesce(nullif(c, ''), sqlerrm);
end $$;

-- ---- The Act's shape ----
do $$
declare
  a uuid := pg_temp.fresh('Pb Shape A'); b uuid := pg_temp.fresh('Pb Shape B'); c uuid := pg_temp.fresh('Pb Shape C'); play uuid := pg_temp.play(a, b); t uuid; plain uuid; posing uuid;
  good jsonb; bad record; got text; own constant text := 'a ban that names a play is of one of its two characters, names its card and both, and is in its thread';
begin
  t := (select thread from acts where id = play);
  good := jsonb_build_object('character', b, 'days', 3, 'until', now() + interval '3 days', 'season', 0, 'play_act', play,
    'duel', jsonb_build_object('card', 'pbduel', 'caster', a, 'target', b, 'caster_amount', -2147483648, 'target_amount', 2147483647));
  got := pg_temp.try_ban(good, t);
  perform pg_temp.expect(got is null, format('a ban at the ends of integer was refused: %s', got));
  got := pg_temp.try_ban(jsonb_set(good, '{character}', to_jsonb(a::text)), t);
  perform pg_temp.expect(got is null, format('the caster''s own ban was refused: %s', got));
  plain := tests.post(b, t);
  -- The caster's own post in the play's thread, carrying the card and the other side as a card Act's payload does: all a play_act is asked for but its kind.
  posing := tests.act(a, 'post', t, jsonb_build_object('body', 'A card, honest.', 'card', 'pbduel', 'character', b));
  for bad in select * from (values
      ('a character on neither side', jsonb_set(good, '{character}', to_jsonb(c::text)), own),
      ('a play_act that is a post', jsonb_set(good, '{play_act}', to_jsonb(plain::text)), own),
      ('a play_act that is a post with the play''s card and target', jsonb_set(good, '{play_act}', to_jsonb(posing::text)), own),
      ('another key beside the duel', good || '{"rule": 1}', 'acts_ban_payload'),
      ('another key in the duel', jsonb_set(good, '{duel,winner}', '"x"'), 'acts_ban_payload'),
      ('no caster_amount', good #- '{duel,caster_amount}', 'acts_ban_payload'),
      ('no target_amount', good #- '{duel,target_amount}', 'acts_ban_payload'),
      ('a null amount', jsonb_set(good, '{duel,caster_amount}', 'null'), 'acts_ban_payload'),
      ('an amount in words', jsonb_set(good, '{duel,target_amount}', '"100"'), 'acts_ban_payload'),
      ('an amount with a part', jsonb_set(good, '{duel,caster_amount}', '1.5'), 'acts_ban_payload'),
      ('an amount above integer, which my_bans could not read', jsonb_set(good, '{duel,caster_amount}', '2147483648'), 'acts_ban_payload'),
      ('an amount below integer', jsonb_set(good, '{duel,target_amount}', '-2147483649'), 'acts_ban_payload'),
      ('no days', good - 'days', 'acts_ban_payload'),
      ('0 days', jsonb_set(good, '{days}', '0'), 'acts_ban_payload'),
      ('no season', good - 'season', 'acts_ban_payload'),
      ('no until', good - 'until', 'acts_ban_payload')
    ) v(what, payload, refused_by)
  loop
    got := pg_temp.try_ban(bad.payload, t);
    perform pg_temp.expect(got is not distinct from bad.refused_by, format('a ban with %s: expected %s, got %s', bad.what, bad.refused_by, coalesce(got, 'it accepted')));
  end loop;
end $$;

-- ---- play_ban's own words for what it refuses (the Act's guard and check would refuse a staff character and a length of 0 too, in words that do not say what the caller got wrong) ----
do $$
declare
  a uuid := pg_temp.fresh('Pb Words A'); b uuid := pg_temp.fresh('Pb Words B'); c uuid := pg_temp.fresh('Pb Words C'); staff uuid; play uuid := pg_temp.play(a, b); staff_play uuid; bad record; got text;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Pb Staff', 'pb-staff', 'persona', now()) returning id into staff;
  perform set_config('kayfabb.staff_writer', 'on', true);
  staff_play := pg_temp.play(a, staff);
  perform set_config('kayfabb.staff_writer', '', true);
  for bad in select * from (values
      (b, play, 0, 'a play''s ban is at least 1 day, not 0'),
      (b, play, null, 'a play''s ban is at least 1 day, not nothing'),
      (b, null, 3, 'a play''s ban names the play of a card with a duel'),
      (c, play, 3, 'a play''s ban is of one of the play''s two characters'),
      (null, play, 3, 'a play''s ban is of one of the play''s two characters'),
      (staff, staff_play, 3, 'a staff character is never banned')
    ) v(who, on_play, days, words)
  loop
    begin
      perform play_ban(bad.who, bad.on_play, bad.days, 1, 2);
      got := null;
    exception when others then got := sqlerrm;
    end;
    perform pg_temp.expect(got is not distinct from bad.words, format('play_ban: expected "%s", got "%s"', bad.words, coalesce(got, 'a ban')));
  end loop;
end $$;

-- ---- The bar and the ladder around a play's ban ----
do $$
declare
  a uuid := pg_temp.fresh('Pb Bar A'); b uuid := pg_temp.fresh('Pb Bar B'); r jsonb; ban uuid;
begin
  perform pg_temp.strike(b, 'moderate');
  ban := (play_ban(b, pg_temp.play(a, b), 3, 1, 2) ->> 'ban')::uuid;
  r := pg_temp.strike(b, 'moderate');
  perform pg_temp.expect((r ->> 'warn_points')::integer = 8 and r ->> 'ban' is null, format('4 points before a play''s ban and 4 after are 8 on one bar: %s', r));
  perform pg_temp.expect(punishment_running(ban), 'a play''s ban that has not ended is running');
  r := pg_temp.strike(b, 'minor');
  perform pg_temp.expect(r ->> 'ban' is not null, format('the bar filled across a play''s ban: %s', r));
  perform pg_temp.expect((select x.payload ->> 'days' from acts x where x.id = (r ->> 'ban')::uuid) = '1', 'the first ban from the bar is the ladder''s first step');
  perform pg_temp.expect(warn_points(b) = 0, 'a ban from the bar empties it, a play''s ban beside it or not');
end $$;

-- ---- The alert's page names the other side ----
do $$
declare
  a uuid := pg_temp.fresh('Pb Alert A'); b uuid := pg_temp.fresh('Pb Alert B'); play uuid := pg_temp.play(a, b); side record; got jsonb; made uuid;
begin
  for side in select * from (values (a, 'Pb Alert B', b), (b, 'Pb Alert A', a)) v(who, other_name, other) loop
    made := (play_ban(side.who, play, 3, 100, 100) ->> 'ban')::uuid;
    perform tests.become(pg_temp.owner(side.who));
    got := alerts_page(null);
    perform tests.unbecome();
    perform pg_temp.expect(exists (select 1 from jsonb_array_elements(got -> 'acts') x where x ->> 'id' = made::text), 'the page holds the ban its alert is about');
    perform pg_temp.expect(exists (select 1 from jsonb_array_elements(got -> 'people') x where x ->> 'id' = side.other::text and x ->> 'name' = side.other_name), format('the page of the alert does not name %s: %s', side.other_name, got -> 'people'));
  end loop;
end $$;

-- ---- It ends by itself ----
do $$
declare
  a uuid := pg_temp.fresh('Pb End A'); b uuid := pg_temp.fresh('Pb End B'); play uuid := pg_temp.play(a, b); old uuid;
begin
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, created_at, payload) values (null, 'ban', (select thread from acts where id = play), now() - interval '3 days',
    jsonb_build_object('character', b, 'days', 3, 'until', now() - interval '1 second', 'season', 0, 'play_act', play,
      'duel', jsonb_build_object('card', 'pbduel', 'caster', a, 'target', b, 'caster_amount', 2, 'target_amount', 1))) returning id into old;
  perform set_config('kayfabb.warn_writer', '', true);
  perform pg_temp.expect(banned_until(b) is null and not punishment_running(old), 'a play''s ban ends by itself at its until');
end $$;
