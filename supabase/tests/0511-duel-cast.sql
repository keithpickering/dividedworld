-- The duel's cast (supabase/migrations/0511_duel_cast.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 6), beside the plan's 0511-duel-cast.acceptance.sql, which holds what a cast writes, its mark, the
-- table's refusals and the two crossing casts. This file holds what that one leaves open:
--   * a filing and a second cast held uncommitted while a cast waits on a side's row;
--   * the two rows are taken in id order, whichever side casts;
--   * each refusal and a landing cast under one account and under two;
--   * the whole way from the cast to the Banlist head;
--   * a cast a Ward turns away, and a Ward on a side in a duel;
--   * restDays written as 7.0, and a card whose `duel` a reseed dropped;
--   * each side once in effects_above, no `starts` on another card's mark, the update, delete and truncate guards and the lookup by character's index.
-- The cards and characters are this file's own (dt..., Dt ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.said(stmt text) returns jsonb language plpgsql as $$
declare c text; m text; h text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = returned_sqlstate, m = message_text, h = pg_exception_hint;
  return jsonb_build_object('code', c, 'words', m, 'hint', coalesce(h, ''));
end $$;

-- ---- A cast waits for both rows and reads what was committed while it waited. Committed rows, so first. ----
-- `other` runs in a transaction of its own and stays open; `cast_stmt` is sent beside it, seen to wait (or to have answered without waiting), and then the holder commits. Answers the cast's error, or null.
create function pg_temp.held(other text, cast_stmt text) returns text language plpgsql as $$
declare tries integer := 0; got text;
begin
  perform extensions.dblink_connect('dt_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dt_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dt_h', 'begin');
  perform * from extensions.dblink('dt_h', other) as x(n text);
  perform extensions.dblink_send_query('dt_c', format('select tests.raced(null, %L)', replace(cast_stmt, 'select', 'select /* dt_c */')));
  -- raced() waits on the barrier lock first, which nothing here holds. Up to 30 s, the lock_timeout, as 0507's race.
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%dt_c%' and pid <> pg_backend_pid() and wait_event_type = 'Lock') or extensions.dblink_is_busy('dt_c') = 0;
    tries := tries + 1;
    if tries > 1200 then raise exception 'the cast neither waited nor answered'; end if;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('dt_h', 'commit');
  select r into got from extensions.dblink_get_result('dt_c') as x(r text);
  perform * from extensions.dblink_get_result('dt_c') as x(r text);
  perform extensions.dblink_disconnect('dt_h');
  perform extensions.dblink_disconnect('dt_c');
  return got;
end $$;

-- Committed characters for one race, each with its own player, a post and a card in hand: answers their ids, in order.
create function pg_temp.racers(tag text, n integer) returns jsonb language plpgsql as $$
declare u uuid; c uuid; p uuid; t uuid := gen_random_uuid(); out jsonb := '[]';
begin
  perform tests.commit(format('insert into threads (id, board, title) select %L, b.id, %L from boards b where b.slug = ''general''', t, 'Dt race ' || tag));
  for i in 1..n loop
    u := gen_random_uuid(); c := gen_random_uuid(); p := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'dt-race-' || %1$L || '@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01Z');
      insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, %5$L, now(), now());
      insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now());
      insert into acts (id, character, kind, thread, payload) values (%3$L, %2$L, 'post', %4$L, '{"body": "Racing."}');
      insert into card_ledger (account, card, kind, price) values (%1$L, 'dtrace', 'bought', 0);
    $sql$, u, c, p, t, 'Dt ' || tag || ' ' || chr(64 + i)));
    out := out || jsonb_build_array(jsonb_build_object('u', u, 'c', c, 'p', p, 't', t));
  end loop;
  return out;
end $$;
create function pg_temp.race_cast(a jsonb, b jsonb) returns text language sql as $$
  select format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', a ->> 'u', 'dtrace', a ->> 'c', b ->> 'c', '{}', '', 'character', b ->> 'p') $$;

-- The lower id's row is held, a cast between the two is sent and seen to wait on it, and then the higher id's row is asked for with no wait: answers why it is not free, or null.
create function pg_temp.holds_higher(cast_stmt text, low uuid, high uuid) returns text language plpgsql as $$
declare tries integer := 0; why text; landed text;
begin
  perform extensions.dblink_connect('dt_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dt_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dt_h', 'begin');
  perform * from extensions.dblink('dt_h', format('select id::text from characters where id = %L for no key update', low)) as x(n text);
  perform extensions.dblink_send_query('dt_c', format('select tests.raced(null, %L)', replace(cast_stmt, 'select', 'select /* dt_o */')));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where query like '%dt_o%' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    tries := tries + 1;
    if tries > 1200 then raise exception 'the cast did not wait for the lower row'; end if;
    perform pg_sleep(0.025);
  end loop;
  begin
    perform * from extensions.dblink('dt_h', format('select id::text from characters where id = %L for no key update nowait', high)) as x(n text);
  exception when others then
    why := sqlerrm;
  end;
  perform extensions.dblink_exec('dt_h', case when why is null then 'commit' else 'rollback' end);
  select r into landed from extensions.dblink_get_result('dt_c') as x(r text);
  perform * from extensions.dblink_get_result('dt_c') as x(r text);
  perform extensions.dblink_disconnect('dt_h');
  perform extensions.dblink_disconnect('dt_c');
  if landed is not null then raise exception 'the cast did not land once the rows were free: %', landed; end if;
  return why;
end $$;

do $$
declare r jsonb; got text; said text[]; n integer; low jsonb; high jsonb;
begin
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dtrace', 'Dt Race', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
    insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null and not exists (select 1 from settlements);
    insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}') on conflict (key) do update set value = excluded.value;
  $sql$);

  -- A on B is held open while C casts on A: the second waits for A's row and is told A is in a duel.
  r := pg_temp.racers('Cross', 3);
  got := pg_temp.held(pg_temp.race_cast(r -> 0, r -> 1), pg_temp.race_cast(r -> 2, r -> 0));
  perform pg_temp.expect(got like 'Dt Cross A is already in Dt Race until %', format('a cast on a caster whose own cast was open: %s', coalesce(got, 'landed')));
  perform pg_temp.expect((select count(*) from acts where kind = 'card' and character in ((r #>> '{0,c}')::uuid, (r #>> '{2,c}')::uuid)) = 1, 'a cast on a caster whose own cast was open: not exactly one landed');

  -- The same at once, without a holder: exactly one lands and neither deadlocks.
  for i in 1..5 loop
    r := pg_temp.racers('Round' || i, 3);
    said := tests.race_service(pg_temp.race_cast(r -> 0, r -> 1), pg_temp.race_cast(r -> 2, r -> 0));
    select count(*) into n from acts where kind = 'card' and character in ((r #>> '{0,c}')::uuid, (r #>> '{2,c}')::uuid);
    perform pg_temp.expect(n = 1 and coalesce(said[1], said[2]) like '%is already in Dt Race until %', format('round %s: %s landed, answered %s', i, n, said));
  end loop;

  -- Both rows are taken in id order, so a cast waiting on the lower holds nothing of the higher, whichever side casts: crossing casts can never hold one each.
  for i in 1..2 loop
    r := pg_temp.racers('Order' || i, 2);
    select x.value into low from jsonb_array_elements(r) x order by (x.value ->> 'c')::uuid limit 1;
    select x.value into high from jsonb_array_elements(r) x order by (x.value ->> 'c')::uuid desc limit 1;
    got := pg_temp.holds_higher(case when i = 1 then pg_temp.race_cast(low, high) else pg_temp.race_cast(high, low) end, (low ->> 'c')::uuid, (high ->> 'c')::uuid);
    perform pg_temp.expect(got is null, format('a cast by the %s id, waiting on the lower row, holds the higher: %s', case when i = 1 then 'lower' else 'higher' end, got));
  end loop;

  -- A filing that bans A, held open while A's cast waits, refuses the cast once it commits.
  r := pg_temp.racers('FileA', 2);
  got := pg_temp.held(format('select infract(%L, %L, %L, %L)::text', r #>> '{0,c}', 'severe', r #>> '{0,p}', 'dt-mod'), pg_temp.race_cast(r -> 0, r -> 1));
  perform pg_temp.expect(got like 'this character is banned until %', format('a cast while a filing banned its caster: %s', coalesce(got, 'landed')));
  perform pg_temp.expect(not exists (select 1 from acts where kind = 'card' and character = (r #>> '{0,c}')::uuid), 'a cast while a filing banned its caster wrote a card');

  -- The same for a filing on B, about a post of B's other than the one played from.
  r := pg_temp.racers('FileB', 2);
  perform tests.commit(format($sql$insert into acts (id, character, kind, thread, payload) values (%L, %L, 'post', %L, '{"body": "Filed."}')$sql$, '0b511000-0000-4000-8000-000000000001', r #>> '{1,c}', r #>> '{1,t}'));
  got := pg_temp.held(format('select infract(%L, %L, %L, %L)::text', r #>> '{1,c}', 'severe', '0b511000-0000-4000-8000-000000000001', 'dt-mod'), pg_temp.race_cast(r -> 0, r -> 1));
  perform pg_temp.expect(got like 'Dt FileB B is banned until %, and a banned character cannot be in Dt Race', format('a cast while a filing banned its target: %s', coalesce(got, 'landed')));
  perform pg_temp.expect(not exists (select 1 from acts where kind = 'card' and character = (r #>> '{0,c}')::uuid), 'a cast while a filing banned its target wrote a card');

  perform tests.commit('delete from settlements where true');
end $$;
select tests.unbecome();

-- ---- The fixtures of the rest ----
insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dtx', 'Dt Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick) values ('dtward', 'Dt Ward', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "upTo": "legendary"}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dtplain', 'Dt Plain', 'salty', 'legendary', 'cast', '{character}', interval '1 day');

create function pg_temp.hand(owner uuid) returns void language sql as $$
  insert into wallets (account, balance) values (owner, 600) on conflict (account) do nothing;
  insert into card_ledger (account, card, kind, price) select owner, k, 'bought', 0 from unnest(array['dtx', 'dtx', 'dtx', 'dtplain', 'dtplain', 'dtward']) k $$;
create function pg_temp.fresh(nm text, of_owner uuid default null) returns uuid language plpgsql as $$
declare a uuid := coalesce(of_owner, tests.account(replace(lower(nm), ' ', '-')));
begin
  perform pg_temp.hand(a);
  return tests.character(a, nm);
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.post(c uuid) returns uuid language sql as $$ select tests.post(c, tests.thread('Dt post'), 'Post to be played from.') $$;
create function pg_temp.cast_sql(a uuid, b uuid, card text default 'dtx', post uuid default null) returns text language plpgsql as $$
begin
  return format('select play_card(%L, %L, %L, %L, %L, 25, %L, %L, %L)', pg_temp.owner(a), card, a, b, '{}', '', 'character', coalesce(post, pg_temp.post(b)));
end $$;
create function pg_temp.cast(a uuid, b uuid, card text default 'dtx') returns uuid language plpgsql as $$
declare got jsonb;
begin
  execute pg_temp.cast_sql(a, b, card) into got;
  return (got ->> 'id')::uuid;
end $$;
create function pg_temp.written() returns text language sql as $$
  select (select count(*) from acts where kind = 'card') || ' cards, ' || (select count(*) from play_reach) || ' reaches, ' || (select count(*) from duel_sides) || ' sides' $$;
-- A duel written as the cast writes it, for one whose window is past.
create function pg_temp.duel(card text, a uuid, b uuid, opens timestamptz, closes timestamptz) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Dt past'); post uuid; act uuid;
begin
  post := tests.post(b, t, 'Played from here.', opens - interval '1 day');
  act := tests.act(a, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'x', 'starts', opens, 'ends', closes), post, opens - interval '1 hour');
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  insert into duel_sides (play, "character", opens, closes) values (act, a, opens, closes), (act, b, opens, closes);
  return act;
end $$;

-- ---- One account or two: every refusal says the same, and a landing cast writes the same ----
-- Each scene makes its own A and B, under one account or two, puts the case in place and casts. The answer has the two names replaced, so the two runs compare whole.
-- A filing dates its ban by the clock, not by this transaction, so the two runs' bans can end a minute apart: a ban's time is replaced too, by the character's own end as its refusal writes it. Every other time is compared as it is.
create function pg_temp.scene(what text, shared boolean) returns jsonb language plpgsql as $$
declare
  tag text := what || case when shared then ' one' else ' two' end;
  a uuid := pg_temp.fresh('Dt ' || tag || ' A'); b uuid; x uuid; y uuid; got jsonb; before text;
begin
  b := pg_temp.fresh('Dt ' || tag || ' B', case when shared then pg_temp.owner(a) end);
  if what = 'banned B' then perform infract(b, 'severe', pg_temp.post(b), 'dt-mod');
  elsif what = 'banned A' then perform infract(a, 'severe', pg_temp.post(a), 'dt-mod');
  elsif what in ('duel A', 'duel B') then
    x := pg_temp.fresh('Dt ' || tag || ' X'); perform pg_temp.cast(case when what = 'duel A' then a else b end, x);
  elsif what in ('resting A', 'resting B') then
    x := pg_temp.fresh('Dt ' || tag || ' X'); perform pg_temp.duel('dtx', case when what = 'resting A' then a else b end, x, now() - interval '2 days', now() - interval '1 day');
  end if;
  before := pg_temp.written();
  got := pg_temp.said(pg_temp.cast_sql(a, b));
  perform pg_temp.expect(got is not null and pg_temp.written() = before, format('%s: not refused, or something written (%s)', tag, coalesce(got ->> 'words', 'landed')));
  if what = 'banned B' then got := jsonb_set(got, '{words}', to_jsonb(replace(got ->> 'words', refusal_time(banned_until(b)), '<time>')));
  elsif what = 'banned A' then
    got := jsonb_set(got, '{words}', to_jsonb(replace(got ->> 'words', refusal_time(date_trunc('minute', banned_until(a) + interval '59.999999 seconds')), '<time>')));
  end if;
  return jsonb_set(got, '{words}', to_jsonb(replace(replace(got ->> 'words', 'Dt ' || tag || ' A', 'A'), 'Dt ' || tag || ' B', 'B')));
end $$;
create function pg_temp.both(what text, words text) returns void language plpgsql as $$
declare one jsonb := pg_temp.scene(what, true); two jsonb := pg_temp.scene(what, false);
begin
  perform pg_temp.expect(one = two, format('%s: one account answers %s and two answer %s', what, one, two));
  perform pg_temp.expect(one ->> 'words' like words, format('%s: answered %s', what, one ->> 'words'));
end $$;

-- No window can be named: there is no settlement here.
do $$ begin perform pg_temp.both('no window', (select w.why from scored_as_window(now()) w)); end $$;
insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null;

do $$
begin
  perform pg_temp.both('banned B', 'B is banned until <time>, and a banned character cannot be in Dt Duel');
  perform pg_temp.both('banned A', 'this character is banned until <time>;%');
  perform pg_temp.both('duel A', 'A is already in Dt Duel until %');
  perform pg_temp.both('duel B', 'B is already in Dt Duel until %');
  perform pg_temp.both('resting A', 'A was in Dt Duel and rests until %');
  perform pg_temp.both('resting B', 'B was in Dt Duel and rests until %');
end $$;

create function pg_temp.landed(shared boolean) returns jsonb language plpgsql as $$
declare
  tag text := case when shared then 'land one' else 'land two' end;
  a uuid := pg_temp.fresh('Dt ' || tag || ' A'); b uuid; play uuid;
begin
  b := pg_temp.fresh('Dt ' || tag || ' B', case when shared then pg_temp.owner(a) end);
  play := pg_temp.cast(a, b);
  return (select jsonb_build_object(
    'act', jsonb_build_object('kind', k.kind, 'caster', k.character = a, 'payload', k.payload - 'character' - 'targetName', 'target', k.payload ->> 'character' = b::text, 'on a post', post_kind((select p.kind from acts p where p.id = k.target_act_id))),
    'reach', (select jsonb_agg(jsonb_build_array(r.reach, r.character = b, r.ends_at)) from play_reach r where r.play = k.id),
    'sides', (select jsonb_agg(jsonb_build_array(s.character = a, s.character = b, s.opens, s.closes) order by s.character = b) from duel_sides s where s.play = k.id))
    from acts k where k.id = play);
end $$;
do $$
declare one jsonb := pg_temp.landed(true); two jsonb := pg_temp.landed(false);
begin
  perform pg_temp.expect(one = two, format('a landing cast: one account writes %s and two write %s', one, two));
end $$;

-- ---- Resting A is named before a B in a duel; a Ward is asked after the table ----
do $$
declare a uuid := pg_temp.fresh('Dt Or A'); b uuid := pg_temp.fresh('Dt Or B'); x uuid := pg_temp.fresh('Dt Or X'); y uuid := pg_temp.fresh('Dt Or Y'); got jsonb;
begin
  perform pg_temp.duel('dtx', a, x, now() - interval '2 days', now() - interval '1 day');
  perform pg_temp.cast(y, b);
  got := pg_temp.said(pg_temp.cast_sql(a, b));
  perform pg_temp.expect(got ->> 'words' like 'Dt Or A was in Dt Duel and rests until %', format('a resting A and a B in a duel: %s', got ->> 'words'));
  execute format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', pg_temp.owner(b), 'dtward', b, b, '{}', '', 'character', pg_temp.post(b));
  got := pg_temp.said(pg_temp.cast_sql(pg_temp.fresh('Dt Or Z'), b));
  perform pg_temp.expect(got ->> 'code' = '23505', format('a warded B in a duel: %s', got ->> 'words'));
end $$;

-- ---- A cast a Ward turns away writes no duel and leaves both sides free ----
do $$
declare
  a uuid := pg_temp.fresh('Dt W A'); b uuid := pg_temp.fresh('Dt W B'); c uuid := pg_temp.fresh('Dt W C'); d uuid := pg_temp.fresh('Dt W D'); got jsonb; before text; held integer;
begin
  execute format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', pg_temp.owner(b), 'dtward', b, b, '{}', '', 'character', pg_temp.post(b));
  before := pg_temp.written();
  held := card_held(pg_temp.owner(a), 'dtx');
  got := pg_temp.said(pg_temp.cast_sql(a, b));
  perform pg_temp.expect(got ->> 'code' = '42501', format('a warded B: %s', coalesce(got ->> 'words', 'landed')));
  perform pg_temp.expect(pg_temp.written() = before and card_held(pg_temp.owner(a), 'dtx') = held, 'a warded cast wrote something or spent the card');
  perform pg_temp.expect(not exists (select 1 from acts where kind = 'card' and character = a and payload ? 'starts'), 'a warded cast opened a window');
  perform pg_temp.expect(duel_of(a) is null and duel_of(b) is null, 'a warded cast left a side in a duel');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(reach_effects('character', a) || reach_effects('character', b)) e where e ->> 'card' = 'dtx'), 'a warded cast left a mark');
  perform pg_temp.expect(pg_temp.cast(a, c) is not null and pg_temp.cast(b, d) is not null, 'a side of a warded cast is not free');
end $$;

-- ---- restDays written 7.0, and a card whose duel a reseed dropped ----
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dtdot', 'Dt Dot', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3.0, "restDays": 7.0}');
do $$
declare a uuid := pg_temp.fresh('Dt Dot A'); b uuid := pg_temp.fresh('Dt Dot B'); c uuid := pg_temp.fresh('Dt Dot C'); d uuid := pg_temp.fresh('Dt Dot D'); play uuid;
begin
  perform pg_temp.duel('dtdot', a, b, now() - interval '2 days', now() - interval '1 day');
  play := pg_temp.duel('dtdot', c, d, now() - interval '1 hour', now() + interval '1 day');
  perform pg_temp.expect(duel_rest_until(a) = now() - interval '1 day' + interval '7 days', format('restDays 7.0 rests until %s', duel_rest_until(a)));
  update card_kinds set duel = null where key = 'dtdot';
  perform pg_temp.expect(duel_rest_until(a) is null and duel_rest_until(b) is null, 'a card with no duel still rests its sides');
  perform pg_temp.expect(duel_of(c) = play and duel_of(d) = play, 'a running duel of a card with no duel is not found');
end $$;

-- ---- The mark: each side once, no `starts` on any other card, and a duel locks out duel cards alone ----
create temporary table dt_play (v uuid);
do $$
declare
  a uuid := pg_temp.fresh('Dt M A'); b uuid := pg_temp.fresh('Dt M B'); c uuid := pg_temp.fresh('Dt M C'); play uuid; plain uuid; ids uuid[]; n jsonb;
begin
  play := pg_temp.cast(a, b);
  insert into dt_play values (play);
  foreach ids slice 1 in array array[array[a, b, c], array[b, c, a], array[c, b, a], array[a, b, a]] loop
    select jsonb_build_array(count(*) filter (where x.target = a), count(*) filter (where x.target = b), count(*)) into n from effects_above(ids, null, null) x where x.play = (select d.v from dt_play d);
    perform pg_temp.expect(n = '[1, 1, 2]', format('effects_above gives %s for %s', n, ids));
  end loop;
  plain := pg_temp.cast(c, a, 'dtplain');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(reach_effects('character', a)) e where e ->> 'act' = plain::text and e ? 'starts'), 'another card''s mark carries a starts');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(reach_effects('character', c)) e where e ->> 'act' = plain::text), 'the caster of another card is marked');
  perform pg_temp.expect((select x.target from effects_above(array[c], null, null) x where x.play = plain) is null, 'effects_above marks the caster of another card');
  -- A side in a duel still casts, and is cast on by, any other card.
  perform pg_temp.expect(pg_temp.cast(a, c, 'dtplain') is not null and pg_temp.cast(c, b, 'dtplain') is not null, 'a duel locks another card out');
end $$;

-- ---- duel_sides is not updated or deleted from, nor truncated, on a replica either ----
do $$
begin
  -- `where true`, so the refusal is the table's own trigger's and not pg-safeupdate's, which stops a statement with no where before any trigger is asked.
  perform pg_temp.expect(exists (select 1 from duel_sides), 'setup: duel_sides is empty');
  perform pg_temp.expect(pg_temp.said('update duel_sides set closes = closes + interval ''1 day'' where true') ->> 'code' = '55000', 'duel_sides takes an update');
  perform pg_temp.expect(pg_temp.said('delete from duel_sides where true') ->> 'code' = '55000', 'duel_sides takes a delete');
  perform pg_temp.expect(pg_temp.said('truncate duel_sides') ->> 'code' = '55000', 'duel_sides takes a truncate');
  set local session_replication_role = replica;
  perform pg_temp.expect(pg_temp.said('truncate duel_sides') ->> 'code' = '55000', 'duel_sides takes a truncate from a replica');
  set local session_replication_role = origin;
end $$;

-- ---- The lookups by character are by its index ----
do $$
declare
  t uuid := tests.thread('Dt plan'); who uuid; plan json; body text; def text;
begin
  insert into characters (owner, name, debuted_at) select tests.account('dt-plan-' || g), 'Dt Plan ' || g, now() from generate_series(1, 600) g;
  with posts as (
    insert into acts (character, kind, thread, payload) select c.id, 'post', t, '{"body": "Planted."}' from characters c where c.name like 'Dt Plan %' returning id, character
  )
  insert into duel_sides (play, "character", opens, closes) select p.id, p.character, now() - interval '30 days', now() - interval '29 days' from posts p;
  analyze duel_sides;
  select id into who from characters where name = 'Dt Plan 7';

  select replace(p.prosrc, 'duel_last.who', quote_literal(who) || '::uuid') into body from pg_proc p where p.oid = 'duel_last(uuid)'::regprocedure;
  execute 'explain (format json) ' || body into plan;
  perform pg_temp.expect(plan::text not like '%"Seq Scan", %"duel_sides"%' and plan::text like '%duel_sides_by_character%', format('duel_last reads %s', plan));

  def := pg_get_functiondef('effects_above(uuid[],uuid,uuid)'::regprocedure);
  body := substring(def from '(?s)return query\s*(select .*?);\s*end');
  body := replace(replace(replace(body, 'effects_above.characters', quote_literal(array[who]) || '::uuid[]'), 'effects_above.thread', 'null::uuid'), 'effects_above.board', 'null::uuid');
  execute 'explain (format json) ' || body into plan;
  perform pg_temp.expect(plan::text like '%duel_sides_by_character%', format('effects_above reads %s', plan));
end $$;

-- ---- From the cast to the Banlist head ----
create function pg_temp.world() returns void language plpgsql as $$
begin
  perform seed_instance(jsonb_build_object(
    'settings', jsonb_build_object('systemEnabled', true, 'structuralHoldHours', 24,
      'warnBar', jsonb_build_object('size', 10, 'bands', jsonb_build_object('minor', 2, 'moderate', 4, 'severe', 10), 'decay', jsonb_build_object('unit', 'day', 'count', 14), 'banDays', jsonb_build_array(1, 3, 7)),
      'modBots', jsonb_build_object('allowanceMost', 3, 'ruleDaysMost', 7, 'visitHours', jsonb_build_object('least', 3, 'most', 5), 'patrolsPerDay', 6, 'patrolSample', 5, 'patrolPool', 20,
        'reportPrice', 25, 'reportsPerDay', 3, 'judgmentsPerDay', 200, 'filingLinesPerDay', 60, 'appealPrice', 50, 'tailHours', 24,
        'cap', jsonb_build_object('punishments', 50, 'days', 7), 'filingCron', '*/5 * * * *', 'filingGraceMinutes', 10, 'quizQuestionsPerDay', 60, 'quizWriteMinutes', 15,
        'concessionsPerDay', 60, 'concessionWriteMinutes', 15),
      'systemLines', jsonb_build_object('appealUpheld', jsonb_build_array('{mod} turns {appellant} down.'), 'banEntry', jsonb_build_array('The System shrugs at {banned}.'))),
    'classes', '[]'::jsonb, 'boards', '[]'::jsonb, 'cards', '[]'::jsonb,
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'dt-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'dt-boss', 'name', 'Dt Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'dt-mod', 'name', 'Dt Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('dt-mod'))));
  update settings set value = value || jsonb_build_object('banlistThreadTitle', 'Season {season}: Banlist', 'banlistEntry', 'LADDER {character}|{days}| [url={post}]The post.[/url]',
    'banlistDuelLost', 'LOST {character}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]',
    'banlistDuelTied', 'TIED {character}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]') where key = 'copy';
end $$;
do $$
declare a uuid; b uuid; post uuid; play uuid; ban uuid; got jsonb; link text; head text;
begin
  perform pg_temp.world();
  a := pg_temp.fresh('Dt End A'); b := pg_temp.fresh('Dt End B');
  post := pg_temp.post(b);
  execute pg_temp.cast_sql(a, b, 'dtx', post) into got;
  play := (got ->> 'id')::uuid;
  perform pg_temp.expect((select k.target_act_id from acts k where k.id = play) = post, 'the card Act does not name the post it was played from');
  ban := (play_ban(b, play, 3, 250, 100) ->> 'ban')::uuid;
  perform pg_temp.expect(exists (select 1 from bans_owed o where o.ban_act = ban), 'the ban of a cast duel owes no entry');
  select '/t/' || p.thread::text || '#post-' || p.seq::text into link from acts p where p.id = post;
  head := ban_entry_head(ban);
  perform pg_temp.expect(head = 'LOST Dt End B|Dt Duel|Dt End A|1.00|2.50| [url=' || link || ']The post.[/url]', format('the head is %s', head));
end $$;
