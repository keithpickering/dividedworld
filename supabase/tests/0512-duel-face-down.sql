-- A duel card set face down (supabase/migrations/0512_duel_face_down.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 7), beside the plan's 0512-duel-face-down.acceptance.sql, which holds what a sprung
-- duel writes, each reason it stays set and one pair of equal reads. This file holds what that one leaves open:
--   * the races: a quote against a cast between the same two and by a third, two quoters of one setter's two backs, and the lock order of the quote;
--   * a filing held uncommitted while the quote waits;
--   * what a back that stays set answers and alerts, a Ward on the quoter, and the reads of every back in the states where they could differ;
--   * what the sprung card's Act holds, under one account and under two; the window lay_sprung is given; restDays written as 7.0; a staff quoter and a retired side.
-- The cards and characters are this file's own (dv..., Dv ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- ---- Races, with committed rows, so first ----
-- `other` runs as `who` in a transaction of its own and stays open; `stmt` is sent as `waiter` beside it, seen to wait (or to have answered without waiting), and then the holder commits. Answers the waiter's error.
create function pg_temp.held(who uuid, other text, waiter uuid, stmt text, must_wait boolean default true) returns text language plpgsql as $$
declare tries integer := 0; got text; waited boolean;
begin
  perform extensions.dblink_connect('dv_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dv_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dv_h', 'begin');
  if who is not null then perform * from extensions.dblink('dv_h', format('select tests.become(%L)::text', who)) as x(n text); end if;
  perform * from extensions.dblink('dv_h', other) as x(n text);
  perform extensions.dblink_send_query('dv_c', format('select tests.raced(%L, %L)', waiter, replace(stmt, 'select', 'select /* dv_c */')));
  loop
    perform pg_stat_clear_snapshot();
    waited := exists (select 1 from pg_stat_activity where datname = current_database() and query like '%dv_c%' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    exit when waited or extensions.dblink_is_busy('dv_c') = 0;
    tries := tries + 1;
    if tries > 1200 then raise exception 'the waiter neither waited nor answered'; end if;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('dv_h', 'commit');
  select r into got from extensions.dblink_get_result('dv_c') as x(r text);
  perform * from extensions.dblink_get_result('dv_c') as x(r text);
  perform extensions.dblink_disconnect('dv_h');
  perform extensions.dblink_disconnect('dv_c');
  if must_wait and not waited then raise exception 'the second did not wait for the first: %', coalesce(got, 'landed'); end if;
  return got;
end $$;

-- Character `low`'s row is held; the statement is sent as `waiter` and seen to wait; then `other`'s row is asked for with no wait. Answers why it is not free, or null.
create function pg_temp.holds_other(waiter uuid, stmt text, held_row uuid, other uuid) returns text language plpgsql as $$
declare tries integer := 0; why text; landed text;
begin
  perform extensions.dblink_connect('dv_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dv_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dv_h', 'begin');
  perform * from extensions.dblink('dv_h', format('select id::text from characters where id = %L for no key update', held_row)) as x(n text);
  perform extensions.dblink_send_query('dv_c', format('select tests.raced(%L, %L)', waiter, replace(stmt, 'select', 'select /* dv_o */')));
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where datname = current_database() and query like '%dv_o%' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    tries := tries + 1;
    if tries > 1200 or extensions.dblink_is_busy('dv_c') = 0 then raise exception 'the quote did not wait for the held row'; end if;
    perform pg_sleep(0.025);
  end loop;
  begin
    perform * from extensions.dblink('dv_h', format('select id::text from characters where id = %L for no key update nowait', other)) as x(n text);
  exception when others then
    why := sqlerrm;
  end;
  perform extensions.dblink_exec('dv_h', case when why is null then 'commit' else 'rollback' end);
  select r into landed from extensions.dblink_get_result('dv_c') as x(r text);
  perform * from extensions.dblink_get_result('dv_c') as x(r text);
  perform extensions.dblink_disconnect('dv_h');
  perform extensions.dblink_disconnect('dv_c');
  if landed is not null then raise exception 'the quote did not land once the rows were free: %', landed; end if;
  return why;
end $$;

-- Committed characters for one race, each with its own player, a post to be quoted or played from, and cards in hand.
create function pg_temp.racers(tag text, n integer) returns jsonb language plpgsql as $$
declare u uuid; c uuid; p uuid; t uuid := gen_random_uuid(); out jsonb := '[]';
begin
  perform tests.commit(format('insert into threads (id, board, title) select %L, b.id, %L from boards b where b.slug = ''general''', t, 'Dv race ' || tag));
  for i in 1..n loop
    u := gen_random_uuid(); c := gen_random_uuid(); p := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'dv-race-' || %1$L || '@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01Z');
      insert into wallets (account, balance) values (%1$L, 600);
      insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, %5$L, now(), now());
      insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now());
      insert into acts (id, character, kind, thread, payload) values (%3$L, %2$L, 'post', %4$L, '{"body": "Racing."}');
      insert into card_ledger (account, card, kind, price) select %1$L, k, 'bought', 0 from unnest(array['dvx', 'dvx', 'dvplain', 'dvveil']) k;
    $sql$, u, c, p, t, 'Dv ' || tag || ' ' || chr(64 + i)));
    out := out || jsonb_build_array(jsonb_build_object('u', u, 'c', c, 'p', p, 't', t));
  end loop;
  return out;
end $$;
-- A back on the racer's post, committed; answers nothing.
create function pg_temp.commit_back(a jsonb, card text default 'dvx') returns void language sql as $$
  select tests.commit(format('do $q$ begin perform set_card(%L, %L, %L, %L, %L, 0); end $q$', a ->> 'u', card, a ->> 'c', a ->> 'p', '{}')) $$;
create function pg_temp.quote_sql(quoter jsonb, setter jsonb) returns text language sql as $$
  select format('select post(%L, %L, %L, %L)', setter ->> 't', quoter ->> 'c', 'Quoting you.', setter ->> 'p') $$;
create function pg_temp.cast_sql(a jsonb, b jsonb) returns text language sql as $$
  select format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', a ->> 'u', 'dvx', a ->> 'c', b ->> 'c', '{}', '', 'character', b ->> 'p') $$;
create function pg_temp.veil_sql(caster jsonb, a jsonb) returns text language sql as $$
  select format('do $q$ begin perform play_card(%L, %L, %L, %L, %L, 0, %L, %L); end $q$', caster ->> 'u', 'dvveil', caster ->> 'c', a ->> 'p', '{}', '', 'post') $$;
-- Runs `stmt` as `who` in a session of its own while `held_row`, a character's, is held here. Answers its error (a statement that waits is given up on), or null.
create function pg_temp.beside(held_row uuid, who uuid, stmt text) returns text language plpgsql as $$
declare got text;
begin
  perform extensions.dblink_connect('dv_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dv_h', 'begin');
  perform * from extensions.dblink('dv_h', format('select id::text from characters where id = %L for no key update', held_row)) as x(n text);
  perform extensions.dblink_connect('dv_c', current_setting('kayfabb.scratch_url'));
  -- raced() sets a lock_timeout of its own, so the wait is bounded by the statement's time.
  perform extensions.dblink_exec('dv_c', 'set statement_timeout = ''8s''');
  begin
    select r into got from extensions.dblink('dv_c', format('select tests.raced(%L, %L)', who, stmt)) as x(r text);
  exception when query_canceled or others then
    got := sqlerrm;
  end;
  perform extensions.dblink_exec('dv_h', 'commit');
  perform extensions.dblink_disconnect('dv_h');
  perform extensions.dblink_disconnect('dv_c');
  return got;
end $$;
-- An admin's end of a veil is held open, and so is the setter's row; the quote comes, waits for the end, and once that commits must wait for the setter's row too. Answers the quote's error, or raises where it did not wait.
create function pg_temp.end_then_row(boss uuid, veil uuid, setter_row uuid, who uuid, stmt text) returns text language plpgsql as $$
declare got text; quote_pid integer; holder integer; step integer; tries integer;
begin
  perform extensions.dblink_connect('dv_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dv_s', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dv_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dv_h', 'begin');
  perform * from extensions.dblink('dv_h', format('select tests.become(%L)::text', boss)) as x(n text);
  perform * from extensions.dblink('dv_h', format('select reverse_card(%L)::text', veil)) as x(n text);
  perform extensions.dblink_exec('dv_s', 'begin');
  perform * from extensions.dblink('dv_s', format('select id::text from characters where id = %L for no key update', setter_row)) as x(n text);
  select x.p into quote_pid from extensions.dblink('dv_c', 'select pg_backend_pid()') as x(p integer);
  perform extensions.dblink_send_query('dv_c', format('select tests.raced(%L, %L)', who, stmt));
  for step in 1..2 loop
    select x.p into holder from extensions.dblink(case step when 1 then 'dv_h' else 'dv_s' end, 'select pg_backend_pid()') as x(p integer);
    tries := 0;
    while not (holder = any (pg_blocking_pids(quote_pid))) loop
      if extensions.dblink_is_busy('dv_c') = 0 or tries > 800 then
        raise exception 'the quote did not wait for %', case step when 1 then 'the end of the veil' else 'the setter''s row once the veil had ended' end;
      end if;
      tries := tries + 1;
      perform pg_sleep(0.025);
    end loop;
    perform extensions.dblink_exec(case step when 1 then 'dv_h' else 'dv_s' end, 'commit');
  end loop;
  select r into got from extensions.dblink_get_result('dv_c') as x(r text);
  perform * from extensions.dblink_get_result('dv_c') as x(r text);
  perform extensions.dblink_disconnect('dv_h');
  perform extensions.dblink_disconnect('dv_s');
  perform extensions.dblink_disconnect('dv_c');
  return got;
end $$;
create function pg_temp.duels_among(r jsonb) returns bigint language sql as $$
  select count(distinct play) from duel_sides where "character" in (select (x.value ->> 'c')::uuid from jsonb_array_elements(r) x) $$;
create function pg_temp.quoted(quoter jsonb, setter jsonb) returns boolean language sql as $$
  select exists (select 1 from acts where kind = 'post' and character = (quoter ->> 'c')::uuid and target_act_id = (setter ->> 'p')::uuid) $$;
create function pg_temp.sprung_at(setter jsonb) returns bigint language sql as $$
  select count(*) from acts where kind = 'spring' and target_act_id = (setter ->> 'p')::uuid $$;

do $$
declare
  r jsonb; got text; said text[]; low jsonb; high jsonb; low_id uuid; high_id uuid; kind text; two jsonb;
  casts text[]; i integer; n integer; boss uuid; veil uuid;
begin
  -- No autoanalyze in this file's own database: the races below commit rows enough to bring one on, and one that lands between two of the counts under "Every back costs the same reads" moves a plan and makes them uneven
  -- (they are then uneven as often with no duel card among the three). Said for each table, since autovacuum has no setting for one database.
  perform tests.commit($sql$do $q$ declare t regclass; begin
    for t in select c.oid::regclass from pg_class c where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace loop execute format('alter table %s set (autovacuum_enabled = false)', t); end loop;
  end $q$; $sql$);
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dvx', 'Dv Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dvplain', 'Dv Plain', 'salty', 'legendary', 'cast', '{character}', interval '1 day');
    insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null and not exists (select 1 from settlements);
    insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}') on conflict (key) do update set value = excluded.value;
  $sql$);
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil) values ('dvveil', 'Dv Veil', 'salty', 'legendary', 'cast', '{post}', interval '3 days', 'author');
    insert into characters (name, staff, staff_kind, debuted_at) values ('Dv Anonymous', 'dv-anonymous', 'anonymous', now());
  $sql$);
  perform tests.commit_debuted_shards();

  -- B quotes A's backed post against a cast between the two, either way round, and by a third on A. Held: whichever is second waits and sees the first.
  casts := array['A on B', 'B on A', 'C on A'];
  for i in 1..3 loop
    r := pg_temp.racers('HeldCast' || i, 3);
    perform pg_temp.commit_back(r -> 0);
    got := pg_temp.held(null, format('select id::text from (select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L) as id) x', (r -> (case i when 1 then 0 when 2 then 1 else 2 end)) ->> 'u', 'dvx',
        (r -> (case i when 1 then 0 when 2 then 1 else 2 end)) ->> 'c', (r -> (case i when 1 then 1 else 0 end)) ->> 'c', '{}', '', 'character', (r -> (case i when 1 then 1 else 0 end)) ->> 'p'),
      (r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0));
    perform pg_temp.expect(got is null, format('the quote behind an open cast %s failed: %s', casts[i], got));
    perform pg_temp.expect(pg_temp.quoted(r -> 1, r -> 0), format('the quote behind an open cast %s did not land', casts[i]));
    perform pg_temp.expect(pg_temp.sprung_at(r -> 0) = 0 and pg_temp.duels_among(r) = 1, format('a quote behind an open cast %s sprang the back: %s duels', casts[i], pg_temp.duels_among(r)));

    r := pg_temp.racers('HeldQuote' || i, 3);
    perform pg_temp.commit_back(r -> 0);
    got := pg_temp.held((r #>> '{1,u}')::uuid, replace(pg_temp.quote_sql(r -> 1, r -> 0), 'select post', 'select p::text from (select post') || ' as p) x',
      null, pg_temp.cast_sql(r -> (case i when 1 then 0 when 2 then 1 else 2 end), r -> (case i when 1 then 1 else 0 end)));
    perform pg_temp.expect(got like '% is already in Dv Duel until %', format('a cast %s behind an open quote: %s', casts[i], coalesce(got, 'landed')));
    perform pg_temp.expect(pg_temp.sprung_at(r -> 0) = 1 and pg_temp.duels_among(r) = 1, format('a cast %s behind an open quote: the back did not spring alone', casts[i]));
  end loop;

  -- The same at once, without a holder: exactly one duel, no error from either but the cast's own refusal, and the quote always lands.
  for i in 1..3 loop
    for n in 1..5 loop
      r := pg_temp.racers('Round' || i || '-' || n, 3);
      perform pg_temp.commit_back(r -> 0);
      said := tests.race_as((r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0), null,
        pg_temp.cast_sql(r -> (case i when 1 then 0 when 2 then 1 else 2 end), r -> (case i when 1 then 1 else 0 end)));
      perform pg_temp.expect(said[1] is null and pg_temp.quoted(r -> 1, r -> 0), format('cast %s, round %s: the quote answered %s', casts[i], n, said[1]));
      perform pg_temp.expect(said[2] is null or said[2] like '%is already in Dv Duel until %', format('cast %s, round %s: the cast answered %s', casts[i], n, said[2]));
      perform pg_temp.expect(pg_temp.duels_among(r) = 1 and pg_temp.sprung_at(r -> 0) = (said[2] is not null)::int, format('cast %s, round %s: %s duels', casts[i], n, pg_temp.duels_among(r)));
    end loop;
  end loop;

  -- Two quoters at once of two backs of one setter: exactly one springs. Held, the second waits and sees the first.
  for i in 0..5 loop
    r := pg_temp.racers('Two' || i, 3);
    two := jsonb_build_object('u', r #>> '{0,u}', 'c', r #>> '{0,c}', 'p', gen_random_uuid(), 't', r #>> '{0,t}');
    perform tests.commit(format($sql$insert into acts (id, character, kind, thread, payload) values (%L, %L, 'post', %L, '{"body": "Second."}')$sql$, two ->> 'p', two ->> 'c', two ->> 't'));
    perform pg_temp.commit_back(r -> 0);
    perform pg_temp.commit_back(two);
    if i = 0 then
      got := pg_temp.held((r #>> '{1,u}')::uuid, replace(pg_temp.quote_sql(r -> 1, r -> 0), 'select post', 'select p::text from (select post') || ' as p) x', (r #>> '{2,u}')::uuid, pg_temp.quote_sql(r -> 2, two));
      said := array[got];
    else
      said := tests.race_as((r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0), (r #>> '{2,u}')::uuid, pg_temp.quote_sql(r -> 2, two));
    end if;
    perform pg_temp.expect(said[1] is null and said[cardinality(said)] is null, format('two quoters, round %s: %s', i, said));
    perform pg_temp.expect(pg_temp.quoted(r -> 1, r -> 0) and pg_temp.quoted(r -> 2, two), format('two quoters, round %s: a quote did not land', i));
    perform pg_temp.expect(pg_temp.sprung_at(r -> 0) + pg_temp.sprung_at(two) = 1 and pg_temp.duels_among(r) = 1, format('two quoters, round %s: %s springs', i, pg_temp.sprung_at(r -> 0) + pg_temp.sprung_at(two)));
  end loop;

  -- The quote's two rows are taken in id order: waiting on the lower, it does not hold the higher, whether the poster or the setter has the lower id.
  for i in 1..2 loop
    r := pg_temp.racers('Order' || i, 2);
    select x.value into low from jsonb_array_elements(r) x order by (x.value ->> 'c')::uuid limit 1;
    select x.value into high from jsonb_array_elements(r) x order by (x.value ->> 'c')::uuid desc limit 1;
    -- i = 1: the poster has the lower id.  i = 2: the setter does.
    two := case when i = 1 then low else high end;
    perform pg_temp.commit_back(case when i = 1 then high else low end);
    got := pg_temp.holds_other((two ->> 'u')::uuid, pg_temp.quote_sql(two, case when i = 1 then high else low end), (low ->> 'c')::uuid, (high ->> 'c')::uuid);
    perform pg_temp.expect(got is null, format('a quote with the poster''s id the %s, waiting on the lower row, holds the higher: %s', case when i = 1 then 'lower' else 'higher' end, got));
  end loop;

  -- The same locks whatever the back holds: with the setter's row held, a quote of each waits (holds_other raises where it does not).
  foreach kind in array array['dvx', 'dvplain'] loop
    r := pg_temp.racers('Lock' || kind, 2);
    perform pg_temp.commit_back(r -> 0, kind);
    perform pg_temp.holds_other((r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0), (r #>> '{0,c}')::uuid, (r #>> '{1,c}')::uuid);
    perform pg_temp.expect(pg_temp.sprung_at(r -> 0) = 1, format('the %s back did not spring once the row was free', kind));
  end loop;

  -- A post under a live author veil: the quote waits on nothing of the hidden author's character, whatever the back holds, and a duel back stays set while another springs.
  foreach kind in array array['dvx', 'dvplain'] loop
    r := pg_temp.racers('Veil' || kind, 3);
    perform pg_temp.commit_back(r -> 0, kind);
    perform tests.commit(pg_temp.veil_sql(r -> 2, r -> 0));
    perform pg_temp.expect(author_veiled((r #>> '{0,p}')::uuid), 'setup: the post is not veiled');
    got := pg_temp.beside((r #>> '{0,c}')::uuid, (r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0));
    perform pg_temp.expect(got is null and pg_temp.quoted(r -> 1, r -> 0), format('a quote of a veiled post with a %s back, its author''s row held: %s', kind, got));
    perform pg_temp.expect(pg_temp.sprung_at(r -> 0) = (kind = 'dvplain')::int, format('a veiled post''s %s back: %s springs', kind, pg_temp.sprung_at(r -> 0)));
  end loop;

  -- An admin's end of the veil, held open while the quote comes: the quote waits for it, takes both characters' rows and springs the duel. The other way, the end waits for the quote, which left the back set.
  boss := gen_random_uuid();
  perform tests.commit(format('insert into auth.users (id, email) values (%1$L, ''dv-boss@test.invalid''); insert into accounts (id, created_at) values (%1$L, ''2000-01-01Z''); insert into admins (account) values (%1$L)', boss));
  for i in 1..2 loop
    r := pg_temp.racers('Unveil' || i, 3);
    perform pg_temp.commit_back(r -> 0);
    perform tests.commit(pg_temp.veil_sql(r -> 2, r -> 0));
    select v.play into veil from post_veils_live v where v.post = (r #>> '{0,p}')::uuid;
    if i = 1 then
      got := pg_temp.end_then_row(boss, veil, (r #>> '{0,c}')::uuid, (r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0));
    else
      got := pg_temp.held((r #>> '{1,u}')::uuid, replace(pg_temp.quote_sql(r -> 1, r -> 0), 'select post', 'select p::text from (select post') || ' as p) x', boss, format('select reverse_card(%L)', veil));
    end if;
    perform pg_temp.expect(got is null and pg_temp.quoted(r -> 1, r -> 0), format('a quote and an end of the veil, order %s: %s', i, got));
    perform pg_temp.expect(not author_veiled((r #>> '{0,p}')::uuid), 'setup: the veil was not ended');
    perform pg_temp.expect(pg_temp.duels_among(r) = 2 - i and pg_temp.sprung_at(r -> 0) = 2 - i, format('a quote and an end of the veil, order %s: %s duels', i, pg_temp.duels_among(r)));
  end loop;

  -- A filing that bans the setter, held open while the quote waits: the quote lands and the back stays set.
  r := pg_temp.racers('FileSetter', 2);
  perform pg_temp.commit_back(r -> 0);
  got := pg_temp.held(null, format('select infract(%L, %L, %L, %L)::text', r #>> '{0,c}', 'severe', r #>> '{0,p}', 'dv-mod'), (r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0));
  perform pg_temp.expect(got is null and pg_temp.quoted(r -> 1, r -> 0), format('a quote while a filing banned the setter: %s', got));
  perform pg_temp.expect(pg_temp.sprung_at(r -> 0) = 0 and pg_temp.duels_among(r) = 0, 'a quote while a filing banned the setter sprang the back');

  -- The same for a filing that bans the quoter. post() asked not_banned before it took any lock, so the quote itself is written (as a quote of any post is, whatever is on it); the back stays set.
  r := pg_temp.racers('FileQuoter', 2);
  perform pg_temp.commit_back(r -> 0);
  got := pg_temp.held(null, format('select infract(%L, %L, %L, %L)::text', r #>> '{1,c}', 'severe', r #>> '{1,p}', 'dv-mod'), (r #>> '{1,u}')::uuid, pg_temp.quote_sql(r -> 1, r -> 0));
  perform pg_temp.expect(got is null and pg_temp.quoted(r -> 1, r -> 0), format('a quote while a filing banned its author: %s', got));
  perform pg_temp.expect(pg_temp.sprung_at(r -> 0) = 0 and pg_temp.duels_among(r) = 0, 'a quote while a filing banned the quoter sprang the back');
  perform pg_temp.expect(banned_until((r #>> '{1,c}')::uuid) is not null, 'setup: the filing banned nobody');
end $$;

-- ---- From here, one transaction ----
create function pg_temp.fresh(nm text, account uuid default null) returns uuid language plpgsql as $$
declare a uuid := coalesce(account, tests.account('dv-' || replace(lower(nm), ' ', '-'))); c uuid;
begin
  insert into wallets (account, balance) values (a, 600) on conflict do nothing;
  c := tests.character(a, nm);
  insert into card_ledger (account, card, kind, price) select a, k, 'bought', 0 from unnest(array['dvx', 'dvx', 'dvx', 'dvplain', 'dvplain', 'dvplain2', 'dvplain2', 'dvveil', 'dv7']) k;
  return c;
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
create function pg_temp.back(who uuid, card text default 'dvx', phrase text default null) returns uuid language plpgsql as $$
declare post uuid := tests.post(who, tests.thread('Dv back'), 'Backed.');
begin
  return (set_card(pg_temp.owner(who), card, who, post, '{}', 0, null, phrase) ->> 'id')::uuid;
end $$;
create function pg_temp.post_of(back uuid) returns uuid language sql as $$ select target_act_id from acts where id = back $$;
create function pg_temp.quote(who uuid, back uuid) returns jsonb language plpgsql as $$
declare made jsonb;
begin
  perform tests.become(pg_temp.owner(who));
  made := post((select thread from acts where id = back), who, 'Quoting it ' || gen_random_uuid(), pg_temp.post_of(back));
  perform tests.unbecome();
  return made;
end $$;
create function pg_temp.sprang(back uuid) returns boolean language sql as $$ select exists (select 1 from acts where kind = 'spring' and payload ->> 'set' = back::text) $$;
create function pg_temp.sides() returns bigint language sql as $$ select count(*) from duel_sides $$;
-- A duel play written as the cast writes it, on b.
create function pg_temp.duel(a uuid, b uuid, opens timestamptz, closes timestamptz, card text default 'dvy') returns uuid language plpgsql as $$
declare t uuid := tests.thread('Dv duel'); post uuid; act uuid; at timestamptz := least(now(), opens - interval '1 hour');
begin
  post := tests.post(b, t, 'Played from here.', at);
  act := tests.act(a, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'starts', opens, 'ends', closes), post, at);
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  insert into duel_sides (play, "character", opens, closes) values (act, a, opens, closes), (act, b, opens, closes);
  return act;
end $$;
-- A live Ward on a character's own post, as a Gimmick used on it is written.
create function pg_temp.ward(who uuid, card text) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Dv ward'); post uuid; act uuid; ends timestamptz := now() + interval '1 day';
begin
  post := tests.post(who, t, 'Warded.');
  act := tests.act(who, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', who, 'ends', ends), post);
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', who, ends);
  return act;
end $$;
create function pg_temp.end_play(play uuid) returns void language plpgsql as $$
begin
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) select null, 'card_end', a.thread, a.id, '{"why": "reversed", "by": "admin"}' from acts a where a.id = play;
  perform set_config('kayfabb.card_end_writer', '', true);
end $$;

do $$ begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dvy', 'Dv Other', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dv7', 'Dv Seven', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7.0}');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('dvplain2', 'Dv Plain Two', 'sweet', 'common', 'cast', '{character}', interval '1 day');
  -- Wards: every card up to legendary; by name; by flavor.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick) values
    ('dvward', 'Dv Ward', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "upTo": "legendary"}'),
    ('dvwardc', 'Dv Ward Card', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "cards": ["dvplain"]}'),
    ('dvwardf', 'Dv Ward Flavor', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "flavors": ["sweet"]}'),
    ('dvwardfs', 'Dv Ward Salty', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "flavors": ["salty"]}'),
    ('dvwardcd', 'Dv Ward Duel', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "cards": ["dvx"]}'),
    ('dvwardu', 'Dv Ward Up', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "upTo": "common"}');
end $$;

-- ---- A back that cannot land says nothing ----
-- What a quote answers and tells: the answer's keys, and the kinds of the alerts it wrote.
create function pg_temp.told(who uuid, back uuid) returns text language plpgsql as $$
declare before uuid[] := array(select id from alerts); made jsonb; keys text; kinds text;
begin
  made := pg_temp.quote(who, back);
  select string_agg(k, ',' order by k) into keys from jsonb_object_keys(made) k;
  select coalesce(string_agg(x.kind, ',' order by x.kind), '') into kinds from alerts x where not x.id = any (before);
  return keys || ' / ' || kinds;
end $$;
do $$
declare
  a uuid; b uuid; x uuid; y uuid; back uuid; want text; got text; sides bigint; reason text; reach bigint; cards bigint;
begin
  a := pg_temp.fresh('Dv Quiet A'); b := pg_temp.fresh('Dv Quiet B');
  back := pg_temp.back(a, 'dvplain', 'zebra');
  want := pg_temp.told(b, back);
  foreach reason in array array['setter resting', 'quoter in a duel', 'veiled post', 'warded quoter'] loop
    a := pg_temp.fresh('Dv Q A ' || reason); b := pg_temp.fresh('Dv Q B ' || reason); x := pg_temp.fresh('Dv Q X ' || reason);
    back := pg_temp.back(a);
    case reason
      when 'setter resting' then perform pg_temp.duel(x, a, now() - interval '2 days', now() - interval '1 day');
      when 'quoter in a duel' then perform pg_temp.duel(x, b, now() + interval '1 hour', now() + interval '25 hours');
      when 'veiled post' then
        y := pg_temp.fresh('Dv Q V');
        perform play_card(pg_temp.owner(y), 'dvveil', y, pg_temp.post_of(back), '{}', 0, '', 'post');
      else perform pg_temp.ward(b, 'dvward');
    end case;
    sides := pg_temp.sides(); reach := (select count(*) from play_reach); cards := (select count(*) from acts where kind in ('card', 'spring'));
    got := pg_temp.told(b, back);
    perform pg_temp.expect(got = want, format('%s: the quote answered and told %s, and a plain back whose phrase was not met %s', reason, got, want));
    perform pg_temp.expect(not pg_temp.sprang(back) and pg_temp.sides() = sides and (select count(*) from play_reach) = reach and (select count(*) from acts where kind in ('card', 'spring')) = cards,
      reason || ': something was written');
  end loop;
end $$;

-- ---- A Ward on the quoter ----
do $$
declare
  a uuid; b uuid; back uuid; plain uuid; ward uuid; kind text; sides bigint;
begin
  -- Each way a Ward covers, and one that does not cover the duel card: the spring's answer is ward_refusal's.
  foreach kind in array array['dvward', 'dvwardc', 'dvwardf', 'dvwardfs', 'dvwardcd', 'dvwardu'] loop
    a := pg_temp.fresh('Dv W A ' || kind); b := pg_temp.fresh('Dv W B ' || kind);
    back := pg_temp.back(a);
    ward := pg_temp.ward(b, kind);
    sides := pg_temp.sides();
    perform pg_temp.quote(b, back);
    perform pg_temp.expect(pg_temp.sprang(back) = (ward_refusal('character', b, (select c from card_kinds c where c.key = 'dvx')) is null), format('%s: the duel back and ward_refusal disagree', kind));
    perform pg_temp.expect(pg_temp.sprang(back) = (kind not in ('dvward', 'dvwardfs', 'dvwardcd')), format('%s: sprang %s', kind, pg_temp.sprang(back)));
    if kind = 'dvward' then
      perform pg_temp.expect(pg_temp.sides() = sides, 'a warded quoter: sides written');
      -- A plain Move still springs through the Ward.
      plain := pg_temp.back(a, 'dvplain');
      perform pg_temp.quote(b, plain);
      perform pg_temp.expect(pg_temp.sprang(plain), 'a plain card did not spring through a Ward on the quoter');
      -- Once the Ward is over, the duel springs.
      perform pg_temp.end_play(ward);
      perform pg_temp.quote(b, back);
      perform pg_temp.expect(pg_temp.sprang(back), 'the duel back did not spring once the Ward was over');
    end if;
  end loop;
  -- A Ward on the quote's thread is not on the quoter: a cast on the character would land, and so does the spring.
  a := pg_temp.fresh('Dv W A thread'); b := pg_temp.fresh('Dv W B thread');
  back := pg_temp.back(a);
  ward := tests.act(a, 'card', (select thread from acts where id = back), jsonb_build_object('card', 'dvward', 'message', '', 'config', '{}'::jsonb, 'reach', 'thread', 'thread', (select thread from acts where id = back),
    'ends', now() + interval '1 day'), pg_temp.post_of(back));
  insert into play_reach (play, reach, thread, ends_at) select ward, 'thread', thread, now() + interval '1 day' from acts where id = back;
  perform pg_temp.quote(b, back);
  perform pg_temp.expect(pg_temp.sprang(back), 'a Ward on the thread alone kept the duel back set');
end $$;

-- ---- Every back costs the same reads ----
create function pg_temp.reads() returns jsonb language sql as $$
  select jsonb_object_agg(x.relname, x.n) from (
    select t.relname, sum(pg_stat_get_xact_tuples_fetched(o.oid) + pg_stat_get_xact_tuples_returned(o.oid))::bigint as n
    from pg_class t cross join lateral (select t.oid union all select i.indexrelid from pg_index i where i.indrelid = t.oid) o(oid)
    where t.relkind = 'r' and t.relnamespace = 'public'::regnamespace
    group by t.relname) x
$$;
create function pg_temp.cost(back uuid, q uuid) returns jsonb language plpgsql as $$
declare before jsonb; after jsonb;
begin
  for i in 1..8 loop perform spring_traps('quote', pg_temp.post_of(back), q); end loop;
  before := pg_temp.reads();
  perform spring_traps('quote', pg_temp.post_of(back), q);
  after := pg_temp.reads();
  return (select jsonb_object_agg(e.key, e.value::bigint - (before ->> e.key)::bigint) from jsonb_each_text(after) e where e.value::bigint <> (before ->> e.key)::bigint);
end $$;
do $$
declare
  state text; a uuid; b uuid; x uuid; y uuid; duel uuid; plain uuid; other uuid; q uuid; d jsonb; p jsonb; o jsonb; back uuid;
begin
  perform set_config('enable_seqscan', 'off', true);
  foreach state in array array['clean', 'quoter in a duel', 'setter resting', 'quoter banned', 'veiled posts', 'quoter warded for one card', 'quoter warded for every card'] loop
    discard plans;
    a := pg_temp.fresh('Dv R A ' || state); b := pg_temp.fresh('Dv R B ' || state); x := pg_temp.fresh('Dv R X ' || state);
    duel := pg_temp.back(a, 'dvx', 'zebra');
    plain := pg_temp.back(a, 'dvplain', 'zebra');
    other := pg_temp.back(a, 'dvplain2', 'zebra');
    q := tests.post(b, tests.thread('Dv read ' || state), 'Nothing of stripes.');
    case state
      when 'quoter in a duel' then perform pg_temp.duel(x, b, now() + interval '1 hour', now() + interval '25 hours');
      when 'setter resting' then perform pg_temp.duel(x, a, now() - interval '2 days', now() - interval '1 day');
      when 'quoter banned' then perform infract(b, 'severe', q, 'dv-mod');
      when 'veiled posts' then
        foreach back in array array[duel, plain, other] loop
          y := pg_temp.fresh('Dv R V ' || left(back::text, 8));
          perform play_card(pg_temp.owner(y), 'dvveil', y, pg_temp.post_of(back), '{}', 0, '', 'post');
        end loop;
        -- With no statistics the veil is looked for along (veil, ends_at), which reads more the later it was cast: the three posts would differ by their order, not by what is under them.
        analyze post_veils;
        discard plans;
      -- A Ward that covers dvplain by name only, then one that covers every card.
      when 'quoter warded for one card' then perform pg_temp.ward(b, 'dvwardc');
      when 'quoter warded for every card' then perform pg_temp.ward(b, 'dvward'); perform pg_temp.ward(b, 'dvwardu');
      else null;
    end case;
    d := pg_temp.cost(duel, q); p := pg_temp.cost(plain, q); o := pg_temp.cost(other, q);
    perform pg_temp.expect(d = p and d = o, format('%s: a quote of a duel back reads %s, of a plain one %s, of another %s', state, d, p, o));
    perform pg_temp.expect(not (pg_temp.sprang(duel) or pg_temp.sprang(plain) or pg_temp.sprang(other)), state || ': setup: a back with an unmet phrase sprang');
  end loop;
  perform set_config('enable_seqscan', 'on', true);
end $$;

-- ward_refusal can ask card_ended only of a Ward that covers the card, under a plan this file cannot be sure to meet (seen on a small analyzed database: hundreds of Acts read for a covered card, two for another), so
-- the counts above cannot hold it to evenness. The Wards on the quoter are counted beside the other plays on it instead, each asked already, and ward_refusal is called once, of the quote's post.
do $$
declare calls integer;
begin
  select count(*) into calls from regexp_matches(pg_get_functiondef('spring_facts(face_down, text, uuid, text, jsonb)'::regprocedure), '(ward_refusal|wards_against)\s*\(', 'g');
  perform pg_temp.expect(calls = 1 and pg_get_functiondef('spring_facts(face_down, text, uuid, text, jsonb)'::regprocedure) like '%ward_refusal(''post'', by_act, k)%', format('spring_facts asks after Wards %s times', calls));
end $$;

-- ---- What the sprung card holds, under two accounts and under one ----
create function pg_temp.sprung_shape(a uuid, b uuid) returns text language plpgsql as $$
declare back uuid; made jsonb; q uuid; card acts%rowtype; s acts%rowtype; w record; alerted bigint := (select count(*) from alerts);
begin
  back := pg_temp.back(a);
  made := pg_temp.quote(b, back);
  q := (made ->> 'id')::uuid;
  select * into w from scored_as_window(now());
  select * into s from acts where kind = 'spring' and payload ->> 'set' = back::text;
  select * into card from acts where kind = 'card' and payload ->> 'spring' = s.id::text;
  perform pg_temp.expect(card.target_act_id = q and card.character = a, 'the sprung card is not the setter''s on the quote');
  perform pg_temp.expect((card.payload ->> 'starts')::timestamptz = w.opens and (card.payload ->> 'ends')::timestamptz = w.closes, 'the sprung card''s window');
  perform pg_temp.expect(card.payload ->> 'reach' = 'character' and card.payload ->> 'character' = b::text
    and card.payload ->> 'targetName' = (select name from characters where id = b), 'the sprung card''s payload: ' || card.payload::text);
  perform pg_temp.expect((select count(*) from duel_sides where play = card.id and "character" in (a, b) and opens = w.opens and closes = w.closes) = 2
    and (select count(*) from duel_sides where play = card.id) = 2, 'the sprung card''s sides');
  perform pg_temp.expect((select count(*) from unnest(array[a, b]) c cross join lateral jsonb_array_elements(reach_effects('character', c)) e where e ->> 'act' = card.id::text and e ? 'starts') = 2, 'reach_effects does not mark both sides');
  perform pg_temp.expect((select count(distinct target) from effects_above(array[a, b], null, null) e where e.play = card.id) = 2, 'effects_above does not answer both sides');
  return (select string_agg(k, ',' order by k) from jsonb_object_keys(card.payload) k) || '|' || (select string_agg(k, ',' order by k) from jsonb_object_keys(s.payload) k)
    || '|' || (select string_agg(k, ',' order by k) from jsonb_object_keys(made) k) || '|' || ((select count(*) from alerts) - alerted);
end $$;
do $$
declare
  a uuid := pg_temp.fresh('Dv Two A'); b uuid := pg_temp.fresh('Dv Two B'); one uuid := tests.account('dv-one'); c uuid; d uuid; two text; same text;
begin
  c := pg_temp.fresh('Dv One C', one); d := pg_temp.fresh('Dv One D', one);
  two := pg_temp.sprung_shape(a, b);
  same := pg_temp.sprung_shape(c, d);
  -- The alerts differ by one account reading its own, so they are compared without the count.
  perform pg_temp.expect(regexp_replace(two, '\|[0-9]+$', '') = regexp_replace(same, '\|[0-9]+$', ''), format('two accounts wrote %s and one %s', two, same));
end $$;

-- ---- restDays written as 7.0 ----
do $$
declare
  a uuid := pg_temp.fresh('Dv Seven A'); b uuid := pg_temp.fresh('Dv Seven B'); c uuid := pg_temp.fresh('Dv Seven C'); back uuid;
begin
  back := pg_temp.back(a, 'dv7');
  perform pg_temp.quote(b, back);
  perform pg_temp.expect(pg_temp.sprang(back), 'a duel card with restDays 7.0 did not spring');
  a := pg_temp.fresh('Dv Seven Rest'); b := pg_temp.fresh('Dv Seven Q'); c := pg_temp.fresh('Dv Seven X');
  back := pg_temp.back(a);
  perform pg_temp.duel(c, a, now() - interval '2 days', now() - interval '1 day', 'dv7');
  perform pg_temp.quote(b, back);
  perform pg_temp.expect(not pg_temp.sprang(back), 'a setter resting after a 7.0 card sprang');
end $$;

-- ---- A running duel whose card a reseed took the `duel` from: it has no rest to read, and it is a duel all the same ----
do $$
declare
  a uuid; b uuid; x uuid; back uuid; side text;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dvz', 'Dv Reseeded', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
  foreach side in array array['setter', 'quoter'] loop
    a := pg_temp.fresh('Dv Z A ' || side); b := pg_temp.fresh('Dv Z B ' || side); x := pg_temp.fresh('Dv Z X ' || side);
    back := pg_temp.back(a);
    perform pg_temp.duel(x, case side when 'setter' then a else b end, now() + interval '1 hour', now() + interval '25 hours', 'dvz');
    update card_kinds set duel = null where key = 'dvz';
    perform pg_temp.quote(b, back);
    perform pg_temp.expect(not pg_temp.sprang(back), format('the %s is in a duel of a reseeded card and the back sprang', side));
    update card_kinds set duel = '{"banDays": 3, "restDays": 7}' where key = 'dvz';
  end loop;
end $$;

-- ---- A staff quoter, and retired sides ----
do $$
declare
  a uuid; b uuid; back uuid; post uuid; made jsonb; sides bigint;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Dv Mod', 'dv-modbot', 'persona', now());
  a := pg_temp.fresh('Dv Staff A');
  back := pg_temp.back(a);
  sides := pg_temp.sides();
  made := write_staff_act('dv-modbot', 'post', (select thread from acts where id = back), pg_temp.post_of(back), (select jsonb_build_object('body', format('[quote=%s]%s[/quote] A staff quote.', x.id, x.payload ->> 'body')) from acts x where x.id = pg_temp.post_of(back)));
  perform pg_temp.expect(not made ? 'sprung' and not pg_temp.sprang(back) and pg_temp.sides() = sides, 'a staff quote sprang a duel back');

  a := pg_temp.fresh('Dv Ret A'); b := pg_temp.fresh('Dv Ret B');
  back := pg_temp.back(a);
  update characters set retired_at = now() where id = a;
  made := pg_temp.quote(b, back);
  perform pg_temp.expect(not made ? 'sprung' and not pg_temp.sprang(back) and pg_temp.sides() = sides, 'a retired setter''s back sprang');
  a := pg_temp.fresh('Dv Retq A'); b := pg_temp.fresh('Dv Retq B');
  back := pg_temp.back(a);
  update characters set retired_at = now() where id = b;
  begin
    perform pg_temp.quote(b, back);
    raise exception 'a retired character posted';
  exception when others then
    perform pg_temp.expect(sqlerrm <> 'a retired character posted', sqlerrm);
  end;
  perform pg_temp.expect(not pg_temp.sprang(back), 'a retired quoter sprang a back');
end $$;

-- ---- lay_sprung writes the window it is given, even where none can be named now (a settlement committed between the decision and the write) ----
do $$
declare
  a uuid := pg_temp.fresh('Dv Lay A'); b uuid := pg_temp.fresh('Dv Lay B'); post uuid; laid uuid; o timestamptz := now() + interval '3 hours'; c timestamptz := now() + interval '27 hours';
begin
  post := tests.post(b, tests.thread('Dv lay'), 'Laid from here.');
  delete from settlements where true;
  perform pg_temp.expect((select w.why from scored_as_window(now()) w) is not null, 'setup: a window can still be named');
  laid := lay_sprung(a, 'dvx', '{}', b, 'character', gen_random_uuid(), post, o, c);
  perform pg_temp.expect((select (payload ->> 'starts')::timestamptz = o and (payload ->> 'ends')::timestamptz = c from acts where id = laid), 'the card holds another window');
  perform pg_temp.expect((select count(*) from duel_sides where play = laid and opens = o and closes = c) = 2, 'the sides hold another window');
  perform pg_temp.expect(exists (select 1 from play_reach where play = laid and ends_at = c), 'the reach ends at another time');
end $$;
