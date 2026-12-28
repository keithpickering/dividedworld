-- The settlement decides a duel (supabase/migrations/0513_duel_settled.sql; docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 8), beside the plan's 0513-duel-settled.acceptance.sql, which holds the sums' table, the
-- admin's ends, a failing duel's neighbors, the same window applied again and the caller's own reads. This file holds what that one leaves open:
--   * the lock orders, run with a holder and dblink: the characters before the wallets and in id order; a cast holding both sides while the settlement pays its player; a character with a waiting Turn, whose row the settlement never takes (a wait on it would say the Turn is there); what a player's own calls about a Turn read once the settlement that lands it commits; a quote that
--     springs a back between the two sides (0512), whichever of it and the settlement comes first;
--   * a duel found by its window's opening and not by its play's time, one retuned shorter or longer than the windows (a gap between seasons is the same rule: no window starts in its time), and two windows applied in turn;
--   * a card whose duel a reseed dropped, banDays written 3.0, a failing duel's alerts and owed entries, and the warn writer switched off after it;
--   * duel_results' own guards, constraints and grants, and the plan of the lookup by the window's opening;
--   * my_duels under one account and under two, and an unban; a Ward's cast that decides nothing; the whole way from a real cast to the Banlist head; a season's last window.
-- The cards and characters are this file's own (dsx..., Dsx ...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create function pg_temp.said(stmt text) returns jsonb language plpgsql as $$
declare c text; m text;
begin
  execute stmt;
  return null;
exception when others then
  get stacked diagnostics c = returned_sqlstate, m = message_text;
  return jsonb_build_object('code', c, 'words', m);
end $$;

-- ---- The races. Committed rows, so first. ----
-- A player and a character with fixed ids, so the order of ids is the test's own: the character of `nth` is the id 0b513000-...-000000000<nth>, and the account likewise.
create function pg_temp.cid(nth integer) returns uuid language sql immutable as $$ select ('0b513000-0000-4000-8000-' || lpad(nth::text, 12, '0'))::uuid $$;
create function pg_temp.uid(nth integer) returns uuid language sql immutable as $$ select ('0b513a00-0000-4000-8000-' || lpad(nth::text, 12, '0'))::uuid $$;
create function pg_temp.pid(nth integer) returns uuid language sql immutable as $$ select ('0b513b00-0000-4000-8000-' || lpad(nth::text, 12, '0'))::uuid $$;
create function pg_temp.racer(nth integer) returns void language plpgsql as $$
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'dsx-race-%4$s@test.invalid');
    insert into accounts (id, created_at) values (%1$L, '2000-01-01Z');
    insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, 'Dsx Race %4$s', now(), now());
    insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', '2000-01-02Z');
    insert into acts (id, character, kind, thread, payload) values (%3$L, %2$L, 'post', '0b513c00-0000-4000-8000-000000000001', '{"body": "Racing."}');
    insert into wallets (account, balance) values (%1$L, 100);
    insert into card_ledger (account, card, kind, price) values (%1$L, 'dsxrace', 'bought', 0);
  $sql$, pg_temp.uid(nth), pg_temp.cid(nth), pg_temp.pid(nth), nth));
end $$;
-- A duel committed as the cast writes it, for the window from `opens` to `closes`.
create function pg_temp.committed_duel(nth integer, a integer, b integer, opens timestamptz, closes timestamptz) returns uuid language plpgsql as $$
declare act uuid := ('0b513d00-0000-4000-8000-' || lpad(nth::text, 12, '0'))::uuid;
begin
  perform tests.commit(format($sql$
    insert into acts (id, character, kind, thread, target_act_id, payload, created_at) values (%1$L, %2$L, 'card', '0b513c00-0000-4000-8000-000000000001', %4$L,
      jsonb_build_object('card', 'dsxrace', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', %3$L::text, 'targetName', 'x', 'starts', %5$L::timestamptz, 'ends', %6$L::timestamptz), %5$L::timestamptz - interval '1 hour');
    insert into play_reach (play, reach, "character", ends_at) values (%1$L, 'character', %3$L, %6$L);
    insert into duel_sides (play, "character", opens, closes) values (%1$L, %2$L, %5$L, %6$L), (%1$L, %3$L, %5$L, %6$L);
  $sql$, act, pg_temp.cid(a), pg_temp.cid(b), pg_temp.pid(b), opens, closes));
  return act;
end $$;
-- apply_settlement's own call, each amount earned by the character of that number for its player.
create function pg_temp.settle_sql(ws timestamptz, we timestamptz, earned jsonb) returns text language sql as $$
  select format('select apply_settlement(%L, %L, %L)', ws, we, coalesce((select jsonb_agg(jsonb_build_object('player', pg_temp.uid(k::integer), 'character', pg_temp.cid(k::integer), 'reason', 'reaction.received', 'amount', v::integer)) from jsonb_each_text(earned) e(k, v)), '[]'))
$$;

-- Waits until a dblink query carrying `marker` waits on a lock.
create function pg_temp.waits(marker text) returns void language plpgsql as $$
declare tries integer := 0;
begin
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where datname = current_database() and query like '%' || marker || '%' and pid <> pg_backend_pid() and wait_event_type = 'Lock');
    tries := tries + 1;
    if tries > 1200 then raise exception 'the statement marked % never waited', marker; end if;
    perform pg_sleep(0.025);
  end loop;
end $$;
-- Sends `stmt` marked `marker` on the connection `conn`, as `who` or, with none, as the service role.
create function pg_temp.send(conn text, marker text, stmt text, who uuid default null) returns void language sql as $$
  select extensions.dblink_send_query(conn, format('select tests.raced(%L, %L)', who, replace(stmt, 'select', 'select /* ' || marker || ' */')));
$$;
create function pg_temp.answer(conn text) returns text language plpgsql as $$
declare got text;
begin
  select r into got from extensions.dblink_get_result(conn) as x(r text);
  perform * from extensions.dblink_get_result(conn) as x(r text);
  perform extensions.dblink_disconnect(conn);
  return got;
end $$;

-- The settlement is sent while `held` (a character) is held by another session, seen to wait, and then `free` statements are run from that session: each must take its lock at once. Answers the first that cannot.
create function pg_temp.settlement_waits(held uuid, settle text, free text[]) returns text language plpgsql as $$
declare why text; stmt text; said text;
begin
  perform extensions.dblink_connect('dsx_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dsx_s', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dsx_h', 'begin');
  perform * from extensions.dblink('dsx_h', format('select id::text from characters where id = %L for no key update', held)) as x(n text);
  perform pg_temp.send('dsx_s', 'dsx_settle', settle);
  perform pg_temp.waits('dsx_settle');
  foreach stmt in array free loop
    begin
      perform * from extensions.dblink('dsx_h', stmt) as x(n text);
    exception when others then
      why := coalesce(why, stmt || ': ' || sqlerrm);
    end;
    exit when why is not null;
  end loop;
  perform extensions.dblink_exec('dsx_h', case when why is null then 'commit' else 'rollback' end);
  said := pg_temp.answer('dsx_s');
  perform extensions.dblink_disconnect('dsx_h');
  if said is not null then raise exception 'the settlement did not apply once the rows were free: %', said; end if;
  return why;
end $$;

do $$
declare t0 timestamptz := now() - interval '100 days'; why text; duel uuid; got text; said_s text; said_c text;
begin
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dsxrace', 'Dsx Race', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 1, "restDays": 1}');
    insert into threads (id, board, title) select '0b513c00-0000-4000-8000-000000000001', b.id, 'Dsx race' from boards b where b.slug = 'general';
  $sql$);
  perform tests.commit(format($sql$insert into settlements (starts_at, ends_at, season) select %L, %L, id from seasons where ends_at is null$sql$, now() - interval '101 days', t0));
  -- The higher id is made first, so the rows lie on disk against id order.
  perform pg_temp.racer(2); perform pg_temp.racer(1);

  -- (i) The lower id's row is held: the settlement waits holding neither the higher character nor either player's wallet.
  duel := pg_temp.committed_duel(1, 2, 1, t0, t0 + interval '1 day');
  why := pg_temp.settlement_waits(pg_temp.cid(1), pg_temp.settle_sql(t0, t0 + interval '1 day', '{"1": 5, "2": 9}'), array[
    format('select id::text from characters where id = %L for no key update nowait', pg_temp.cid(2)),
    format('select account::text from wallets where account = %L for update nowait', pg_temp.uid(1)),
    format('select account::text from wallets where account = %L for update nowait', pg_temp.uid(2))]);
  perform pg_temp.expect(why is null, 'a settlement waiting on the lower side holds something a cast takes later: ' || why);
  perform pg_temp.expect(exists (select 1 from duel_results r where r.play = duel), 'race (i): the duel was not decided');

  -- (ii) A waiting Turn is private, so nobody else's statement may wait for it. While the settlement pays, held at the last wallet, the row of a character with one is free, as its neighbor's is.
  perform pg_temp.racer(5); perform pg_temp.racer(4); perform pg_temp.racer(3);
  duel := pg_temp.committed_duel(2, 5, 4, t0 + interval '1 day', t0 + interval '2 days');
  perform tests.commit(format($sql$insert into pending_turns (character, class_key, loudness, asked_at) values (%L, 'beta', 'silent', %L)$sql$, pg_temp.cid(3), t0 + interval '30 hours'));
  perform extensions.dblink_connect('dsx_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dsx_s', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dsx_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dsx_h', 'begin');
  perform * from extensions.dblink('dsx_h', format('select account::text from wallets where account = %L for update', pg_temp.uid(5))) as x(n text);
  perform pg_temp.send('dsx_s', 'dsx_settle2', pg_temp.settle_sql(t0 + interval '1 day', t0 + interval '2 days', '{"4": 5, "5": 9}'));
  perform pg_temp.waits('dsx_settle2');
  perform extensions.dblink_exec('dsx_c', 'begin');
  begin
    perform * from extensions.dblink('dsx_c', format('select id::text from characters where id = %L for no key update nowait', pg_temp.cid(3))) as x(n text);
    why := null;
  exception when others then why := sqlerrm;
  end;
  perform pg_temp.expect(why is null, 'the row of a character with a waiting Turn is held while the settlement pays, so a wait on it tells anyone of the Turn: ' || why);
  -- And that row stays held here to the settlement's end, as a cast from that character on a side of the duel would hold it: the settlement never asks for it, so the two cannot deadlock, and the Turn takes effect.
  perform extensions.dblink_exec('dsx_h', 'commit');
  said_s := pg_temp.answer('dsx_s');
  perform extensions.dblink_exec('dsx_c', 'commit');
  perform extensions.dblink_disconnect('dsx_h'); perform extensions.dblink_disconnect('dsx_c');
  perform pg_temp.expect(said_s is null, 'race (ii): the settlement answered ' || said_s);
  perform pg_temp.expect(exists (select 1 from duel_results r where r.play = duel), 'race (ii): the duel was not decided');
  perform pg_temp.expect(not exists (select 1 from pending_turns p where p.character = pg_temp.cid(3)), 'race (ii): the Turn did not take effect behind a held character');

  -- (iii) A cast holds both sides and then needs its player's wallet, which the settlement pays. A third player's wallet, the last the settlement pays, is held so both are in flight at once.
  perform pg_temp.racer(7); perform pg_temp.racer(6); perform pg_temp.racer(8); perform pg_temp.racer(9);
  duel := pg_temp.committed_duel(3, 6, 8, t0 + interval '2 days', t0 + interval '3 days');
  perform extensions.dblink_connect('dsx_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dsx_s', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_connect('dsx_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dsx_h', 'begin');
  perform * from extensions.dblink('dsx_h', format('select account::text from wallets where account = %L for update', pg_temp.uid(9))) as x(n text);
  perform pg_temp.send('dsx_s', 'dsx_settle3', pg_temp.settle_sql(t0 + interval '2 days', t0 + interval '3 days', '{"6": 100, "9": 1}'));
  perform pg_temp.waits('dsx_settle3');
  perform pg_temp.send('dsx_c', 'dsx_cast', format('select play_card(%L, %L, %L, %L, %L, 1, %L, %L, %L)', pg_temp.uid(6), 'dsxrace', pg_temp.cid(6), pg_temp.cid(7), '{}', '', 'character', pg_temp.pid(7)));
  perform pg_temp.waits('dsx_cast');
  perform extensions.dblink_exec('dsx_h', 'commit');
  said_s := pg_temp.answer('dsx_s');
  said_c := pg_temp.answer('dsx_c');
  perform extensions.dblink_disconnect('dsx_h');
  perform pg_temp.expect(said_s is null and said_c is null, format('a settlement and a cast of its player: the settlement answered %s, the cast %s', coalesce(said_s, 'done'), coalesce(said_c, 'done')));
  perform pg_temp.expect(exists (select 1 from duel_results r where r.play = duel), 'race (iii): the duel was not decided');
  perform pg_temp.expect(exists (select 1 from acts k where k.kind = 'card' and k.character = pg_temp.cid(6) and k.created_at > t0 + interval '3 days'), 'race (iii): the cast wrote no card');
end $$;

-- (iv) and (v): a quote of a backed post holds the quoter's row and the setter's, in id order (0512), as a cast holds its two. The duel the window decides is between the same two, played by the higher id and tied, so its bans
-- go against id order.
do $$
declare
  t timestamptz := (select max(ends_at) from settlements); lo integer; first text; duel uuid; said_s text; said_q text; quote text; sprung bigint; quoted bigint;
begin
  perform pg_temp.racer(12);
  foreach first in array array['quote', 'settlement'] loop
    -- `lo` sets the back, `lo + 1` quotes it.
    lo := case first when 'quote' then 13 else 15 end;
    perform pg_temp.racer(lo + 1); perform pg_temp.racer(lo);
    duel := pg_temp.committed_duel(lo, lo + 1, lo, t, t + interval '1 day');
    perform tests.commit(format('do $q$ begin perform set_card(%L, %L, %L, %L, %L, 0); end $q$', pg_temp.uid(lo), 'dsxrace', pg_temp.cid(lo), pg_temp.pid(lo), '{}'));
    quote := format('select post(%L, %L, %L, %L)', '0b513c00-0000-4000-8000-000000000001', pg_temp.cid(lo + 1), 'Quoting you.', pg_temp.pid(lo));
    perform extensions.dblink_connect('dsx_h', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_connect('dsx_s', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_connect('dsx_q', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_exec('dsx_h', 'begin');
    if first = 'quote' then
      -- The quote is first in line for the lower row, and the settlement comes while it waits. One that took the higher row before the lower would hold what the quote takes next.
      perform * from extensions.dblink('dsx_h', format('select id::text from characters where id = %L for no key update', pg_temp.cid(lo))) as x(n text);
      perform pg_temp.send('dsx_q', 'dsx_quote' || lo, quote, pg_temp.uid(lo + 1));
      perform pg_temp.waits('dsx_quote' || lo);
      perform pg_temp.send('dsx_s', 'dsx_settle' || lo, pg_temp.settle_sql(t, t + interval '1 day', '{}'));
      perform pg_temp.waits('dsx_settle' || lo);
    else
      -- The settlement holds both rows and waits on the wallet it pays; the quote comes while it does.
      perform * from extensions.dblink('dsx_h', format('select account::text from wallets where account = %L for update', pg_temp.uid(12))) as x(n text);
      perform pg_temp.send('dsx_s', 'dsx_settle' || lo, pg_temp.settle_sql(t, t + interval '1 day', '{"12": 1}'));
      perform pg_temp.waits('dsx_settle' || lo);
      perform pg_temp.send('dsx_q', 'dsx_quote' || lo, quote, pg_temp.uid(lo + 1));
      perform pg_temp.waits('dsx_quote' || lo);
    end if;
    perform extensions.dblink_exec('dsx_h', 'commit');
    said_s := pg_temp.answer('dsx_s');
    said_q := pg_temp.answer('dsx_q');
    perform extensions.dblink_disconnect('dsx_h');
    perform pg_temp.expect(said_s is null, format('a settlement beside a quote, the %s first: the settlement answered %s', first, said_s));
    perform pg_temp.expect((select r.caster_ban is not null and r.target_ban is not null from duel_results r where r.play = duel), format('a settlement beside a quote, the %s first: the duel was not decided', first));
    select count(*) into sprung from acts a where a.kind = 'spring' and a.target_act_id = pg_temp.pid(lo);
    select count(*) into quoted from acts a where a.kind = 'post' and a.target_act_id = pg_temp.pid(lo);
    -- post() asks whether its character is banned before it waits, so a quote already waiting may land behind the ban; only a deadlock is this race's to refuse.
    perform pg_temp.expect(case first when 'quote' then said_q is null and quoted = 1 else coalesce(said_q, '') not like '%deadlock%' end, format('a settlement beside a quote, the %s first: the quote answered %s', first, coalesce(said_q, 'done')));
    -- The first to hold the rows is the one the other sees: the back springs before the bans, and stays set after them.
    perform pg_temp.expect(sprung = case first when 'quote' then 1 else 0 end, format('a settlement beside a quote, the %s first: %s springs', first, sprung));
    t := t + interval '1 day';
  end loop;
end $$;
-- (vi) A player's own calls about a Turn, sent while the settlement that lands it is open: each waits for it (its own Turn, so the wait tells its player nothing), and then reads what took effect.
do $$
declare
  t timestamptz := (select max(ends_at) from settlements); room text := '0b513c00-0000-4000-8000-000000000001'; k integer; said text[]; calls text[];
begin
  for k in 21..23 loop
    perform pg_temp.racer(k);
    perform tests.commit(format($sql$insert into pending_turns (character, class_key, loudness, asked_at) values (%L, 'beta', 'silent', %L)$sql$, pg_temp.cid(k), t + interval '1 hour'));
  end loop;
  calls := array[format('select turn(%L, %L, %L, false, false)', pg_temp.cid(21), 'beta', 'silent'),
                 format('select unmask(%L, %L, %L)', pg_temp.cid(22), room, ''),
                 format('select announce_turn(%L, %L, false, false)', pg_temp.cid(23), room)];
  perform extensions.dblink_connect('dsx_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('dsx_h', 'begin');
  perform * from extensions.dblink('dsx_h', 'select x::text from (' || pg_temp.settle_sql(t, t + interval '1 day', '{}') || ' as x) y') as x(n text);
  for k in 1..3 loop
    perform extensions.dblink_connect('dsx_p' || k, current_setting('kayfabb.scratch_url'));
    perform pg_temp.send('dsx_p' || k, 'dsx_own' || k, calls[k], pg_temp.uid(20 + k));
    perform pg_temp.waits('dsx_own' || k);
  end loop;
  perform extensions.dblink_exec('dsx_h', 'commit');
  for k in 1..3 loop said[k] := pg_temp.answer('dsx_p' || k); end loop;
  perform extensions.dblink_disconnect('dsx_h');
  perform pg_temp.expect((select count(*) from class_history h where h.character in (pg_temp.cid(21), pg_temp.cid(22), pg_temp.cid(23)) and h.class_key = 'beta' and h.started_at = t + interval '1 day') = 3, 'race (vi): the Turns did not take effect');
  perform pg_temp.expect(not exists (select 1 from pending_turns p where p.character = pg_temp.cid(21)) and said[1] like '%this character already is one%', format('a Turn asked behind the one that took effect answered %s', coalesce(said[1], 'done')));
  perform pg_temp.expect(said[2] is null and (select a.payload ->> 'class' from acts a where a.kind = 'unmask' and a.character = pg_temp.cid(22)) = 'beta', format('a reveal behind the Turn answered %s', coalesce(said[2], 'done')));
  perform pg_temp.expect(said[3] like '%no Turn of that character is waiting%' and not exists (select 1 from acts a where a.kind = 'announce' and a.character = pg_temp.cid(23)), format('announcing a Turn that took effect answered %s', coalesce(said[3], 'done')));
end $$;
select tests.unbecome();

-- ---- The fixtures of the rest ----
insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}')
  on conflict (key) do update set value = excluded.value;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dsx', 'Dsx Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dsxdot', 'Dsx Dot', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3.0, "restDays": 7}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('dsxdrop', 'Dsx Drop', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, gimmick) values ('dsxward', 'Dsx Ward', 'sweet', 'legendary', 'use', '{character}', interval '1 day', '{"kind": "ward", "upTo": "legendary"}');

-- Hour `h` after the last window settled so far; every window below follows it.
create temporary table dsx_base on commit drop as select max(ends_at) as b from settlements;
create function pg_temp.h(h integer) returns timestamptz language sql as $$ select b + h * interval '1 hour' from dsx_base $$;
create temporary table dsx (k text primary key, v uuid) on commit drop;
grant select on dsx to authenticated;
create function pg_temp.id(nm text) returns uuid language sql as $$ select v from dsx where k = nm $$;
create function pg_temp.fresh(nm text, of_owner uuid default null) returns uuid language plpgsql as $$
declare a uuid := coalesce(of_owner, tests.account(replace(lower(nm), ' ', '-'))); c uuid;
begin
  c := tests.character(a, nm);
  insert into wallets (account, balance) values (a, 600) on conflict (account) do nothing;
  insert into card_ledger (account, card, kind, price) select a, k, 'bought', 0 from unnest(array['dsx', 'dsx', 'dsxward']) k;
  insert into dsx values (nm, c);
  return c;
end $$;
create function pg_temp.owner(c uuid) returns uuid language sql security definer set search_path = public, pg_temp as $$ select owner from characters where id = c $$;
-- A duel written as the cast writes it, its play at `at`.
create function pg_temp.duel(card text, a uuid, b uuid, opens timestamptz, closes timestamptz, at timestamptz default null) returns uuid language plpgsql as $$
declare t uuid := tests.thread('Dsx ' || card); post uuid; act uuid; made timestamptz := coalesce(at, opens - interval '1 hour');
begin
  post := tests.post(b, t, 'Played from here.', made - interval '1 minute');
  act := tests.act(a, 'card', t, jsonb_build_object('card', card, 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b, 'targetName', 'x', 'starts', opens, 'ends', closes), post, made);
  insert into play_reach (play, reach, "character", ends_at) values (act, 'character', b, closes);
  insert into duel_sides (play, "character", opens, closes) values (act, a, opens, closes), (act, b, opens, closes);
  return act;
end $$;
-- A duel between two new characters kept under `k` (sides `k A` and `k B`).
create function pg_temp.match(k text, opens timestamptz, closes timestamptz, card text default 'dsx', at timestamptz default null) returns uuid language plpgsql as $$
declare a uuid := pg_temp.fresh(k || ' A'); b uuid := pg_temp.fresh(k || ' B'); play uuid;
begin
  play := pg_temp.duel(card, a, b, opens, closes, at);
  insert into dsx values (k, play);
  return play;
end $$;
create function pg_temp.entry(who text, amount integer) returns jsonb language sql as $$
  select jsonb_build_object('player', pg_temp.owner(pg_temp.id(who)), 'character', pg_temp.id(who), 'reason', 'reaction.received', 'amount', amount) $$;
-- Applies the window from hour `f` to hour `t` and answers its settlement.
create function pg_temp.settle(f integer, t integer, entries jsonb default '[]') returns bigint language plpgsql as $$
declare got jsonb;
begin
  got := apply_settlement(pg_temp.h(f), pg_temp.h(t), entries);
  if got -> 'applied' is distinct from 'true'::jsonb then raise exception 'the window % to % was not applied: %', f, t, got; end if;
  return (got ->> 'settlement')::bigint;
end $$;
create function pg_temp.results(k text) returns bigint language sql as $$ select count(*) from duel_results r where r.play = pg_temp.id(k) $$;
create function pg_temp.bans(k text) returns bigint language sql as $$ select count(*) from acts a where a.kind = 'ban' and a.payload ->> 'play_act' = pg_temp.id(k)::text $$;
create function pg_temp.settled_of(k text) returns bigint language sql as $$ select settlement from duel_results r where r.play = pg_temp.id(k) $$;

-- ---- Found by the window that opens it, never by the play's time ----
do $$
declare w0 bigint; w1 bigint; w2 bigint;
begin
  -- Cast before the window of hours 0 to 24 (a cast that waited on a lock across a settlement), for the next window.
  perform pg_temp.match('Dsx Late', pg_temp.h(24), pg_temp.h(48), 'dsx', pg_temp.h(-2));
  -- Cast during hours 0 to 24, for the window after next.
  perform pg_temp.match('Dsx Future', pg_temp.h(48), pg_temp.h(72), 'dsx', pg_temp.h(1));
  w0 := pg_temp.settle(0, 24);
  perform pg_temp.expect(pg_temp.results('Dsx Late') = 0 and pg_temp.results('Dsx Future') = 0, 'a window that no duel opens decided one');
  w1 := pg_temp.settle(24, 48);
  perform pg_temp.expect(pg_temp.results('Dsx Late') = 1 and pg_temp.settled_of('Dsx Late') = w1, 'a late cast is not decided by the window it names');
  perform pg_temp.expect(pg_temp.results('Dsx Future') = 0, 'a duel was decided before its window');
  w2 := pg_temp.settle(48, 72);
  perform pg_temp.expect(pg_temp.results('Dsx Future') = 1 and pg_temp.settled_of('Dsx Future') = w2, 'the next window did not decide its duel');
  perform pg_temp.expect((select count(*) from duel_results r where r.play in (pg_temp.id('Dsx Late'), pg_temp.id('Dsx Future'))) = 2 and pg_temp.bans('Dsx Late') = 2, 'two windows applied in turn decided a duel twice');
end $$;

-- ---- Retuned: shorter windows decide it once, longer ones none ----
do $$
declare w bigint; saw_start timestamptz; saw_end timestamptz;
begin
  perform pg_temp.match('Dsx Short', pg_temp.h(72), pg_temp.h(96));
  perform pg_temp.match('Dsx Long', pg_temp.h(120), pg_temp.h(121));
  w := pg_temp.settle(72, 78);
  perform pg_temp.expect(pg_temp.results('Dsx Short') = 1 and pg_temp.settled_of('Dsx Short') = w, 'the first window starting in its time did not decide it');
  perform tests.become(pg_temp.owner(pg_temp.id('Dsx Short A')));
  select m.starts_at, m.ends_at into saw_start, saw_end from my_duels m;
  perform tests.unbecome();
  perform pg_temp.expect(saw_start = pg_temp.h(72) and saw_end = pg_temp.h(78), 'my_duels does not give the window whose sums it shows');
  perform pg_temp.settle(78, 84);
  perform pg_temp.settle(84, 90);
  perform pg_temp.settle(90, 96);
  perform pg_temp.expect(pg_temp.results('Dsx Short') = 1 and pg_temp.bans('Dsx Short') = 2, 'a later window in its time decided it again');
  -- No window starts in the hour it named: the one before began earlier and the one after begins later.
  perform pg_temp.settle(96, 144);
  perform pg_temp.settle(144, 168);
  perform pg_temp.expect(pg_temp.results('Dsx Long') = 0 and pg_temp.bans('Dsx Long') = 0, 'a duel no window starts in was decided');
  perform pg_temp.expect(duel_of(pg_temp.id('Dsx Long A')) is null, 'a duel no window decided holds its side');
end $$;

-- ---- In play order, whatever plan joins the sums ----
-- With only merge joins left, the planner sorts the duels by a side's id. The plays are made in the opposite order of both sides' ids, so an order taken from the join shows.
do $$
declare ids uuid[]; plays uuid[] := '{}'; made uuid[];
begin
  for i in 1..8 loop perform pg_temp.fresh('Dsx Order ' || i); end loop;
  select array_agg(v order by v desc) into ids from dsx where k like 'Dsx Order %';
  for i in 1..4 loop plays := plays || pg_temp.duel('dsx', ids[i], ids[i + 4], pg_temp.h(168), pg_temp.h(169), pg_temp.h(160) + i * interval '1 minute'); end loop;
  set local enable_hashjoin = off; set local enable_nestloop = off; set local plan_cache_mode = force_custom_plan;
  perform pg_temp.settle(168, 169, (select jsonb_agg(jsonb_build_object('player', c.owner, 'character', c.id, 'reason', 'reaction.received', 'amount', case when c.id = any (ids[1:4]) then 1 else 2 end)) from characters c where c.id = any (ids)));
  set local enable_hashjoin = on; set local enable_nestloop = on; set local plan_cache_mode = auto;
  select array_agg((a.payload ->> 'play_act')::uuid order by a.created_at) into made from acts a where a.kind = 'ban' and a.payload ->> 'play_act' = any (plays::text[]);
  perform pg_temp.expect(made = plays, format('the duels were decided in the order %s, not as played, %s', made, plays));
end $$;

-- ---- A dropped duel, banDays written 3.0, a failing duel ----
create function pg_temp.fail_one() returns trigger language plpgsql as $$
begin
  if new.play = pg_temp.id('Dsx Fail') then raise exception 'dsx: this duel fails'; end if;
  return new;
end $$;
create trigger dsx_fail_one before insert on duel_results for each row execute function pg_temp.fail_one();
do $$
declare w bigint; alerts_before bigint; owed_before bigint; refused text;
begin
  -- Its stated time runs on past the next window's start.
  perform pg_temp.match('Dsx Fail', pg_temp.h(169), pg_temp.h(200));
  perform pg_temp.match('Dsx Drop', pg_temp.h(169), pg_temp.h(192), 'dsxdrop');
  perform pg_temp.match('Dsx Dot', pg_temp.h(169), pg_temp.h(192), 'dsxdot');
  update card_kinds set duel = null where key = 'dsxdrop';
  -- It is still found, so the settlement warns of it (0001-settlement.ts reads the warning) rather than passing over it.
  perform pg_temp.expect(exists (select 1 from duel_plays(pg_temp.h(169), pg_temp.h(192)) d where d.play = pg_temp.id('Dsx Drop') and d.duel is null), 'a duel whose card lost its duel is passed over in silence');
  select count(*) into alerts_before from alerts where act in (select id from acts where kind = 'ban');
  select count(*) into owed_before from bans_owed;
  w := pg_temp.settle(169, 192, jsonb_build_array(pg_temp.entry('Dsx Fail A', 1), pg_temp.entry('Dsx Fail B', 2), pg_temp.entry('Dsx Drop A', 1), pg_temp.entry('Dsx Drop B', 2),
    pg_temp.entry('Dsx Dot A', 1), pg_temp.entry('Dsx Dot B', 2)));
  perform pg_temp.expect(pg_temp.results('Dsx Dot') = 1 and pg_temp.bans('Dsx Dot') = 1, 'a duel beside a dropped one and a failing one was not decided');
  perform pg_temp.expect((select payload -> 'days' from acts where kind = 'ban' and payload ->> 'play_act' = pg_temp.id('Dsx Dot')::text) = '3'::jsonb, 'banDays 3.0 did not ban for 3 days');
  perform pg_temp.expect(pg_temp.results('Dsx Drop') = 0 and pg_temp.bans('Dsx Drop') = 0, 'a duel whose card lost its duel wrote something');
  perform pg_temp.expect(duel_of(pg_temp.id('Dsx Drop A')) is null and duel_of(pg_temp.id('Dsx Drop B')) is null
    and duel_rest_until(pg_temp.id('Dsx Drop A')) is null and duel_rest_until(pg_temp.id('Dsx Drop B')) is null, 'a dropped duel''s sides are not free');
  perform pg_temp.expect(pg_temp.results('Dsx Fail') = 0 and pg_temp.bans('Dsx Fail') = 0, 'a failing duel left a ban or a row');
  perform pg_temp.expect((select count(*) from alerts where act in (select id from acts where kind = 'ban')) = alerts_before + 1
    and (select count(*) from alerts x join acts a on a.id = x.act where a.payload ->> 'play_act' = pg_temp.id('Dsx Fail')::text) = 0, 'a failing duel left an alert');
  perform pg_temp.expect((select count(*) from bans_owed) <= owed_before + 1 and not exists (select 1 from bans_owed o join acts a on a.id = o.ban_act where a.payload ->> 'play_act' = pg_temp.id('Dsx Fail')::text), 'a failing duel left an owed entry');
  perform pg_temp.expect(banned_until(pg_temp.id('Dsx Fail A')) is null, 'a failing duel left its side banned');
  -- The warn writer is off again, so no raw ban can be written after a failed duel.
  perform pg_temp.expect(coalesce(current_setting('kayfabb.warn_writer', true), '') <> 'on', 'the warn writer was left on');
  refused := pg_temp.said(format('select tests.act(null, %L, %L, %L::jsonb)', 'ban', tests.thread('Dsx raw'), jsonb_build_object('character', pg_temp.id('Dsx Fail A'), 'days', 1, 'until', now() + interval '1 day')::text)) ->> 'code';
  perform pg_temp.expect(refused is not null, 'a raw ban was written after the settlement');
end $$;
drop trigger dsx_fail_one on duel_results;

-- ---- duel_results: no client's, never edited, one row for a play, a ban exactly where the sum says ----
do $$
declare r text; play uuid; a uuid; b uuid; s bigint;
begin
  perform pg_temp.expect(exists (select 1 from duel_results), 'setup: duel_results is empty');
  perform pg_temp.expect(pg_temp.said('update duel_results set caster_amount = caster_amount + 1 where true') ->> 'code' = '55000', 'duel_results takes an update');
  perform pg_temp.expect(pg_temp.said('delete from duel_results where true') ->> 'code' = '55000', 'duel_results takes a delete');
  perform pg_temp.expect(pg_temp.said('truncate duel_results') ->> 'code' = '55000', 'duel_results takes a truncate');
  set local session_replication_role = replica;
  perform pg_temp.expect(pg_temp.said('truncate duel_results') ->> 'code' = '55000', 'duel_results takes a truncate from a replica');
  set local session_replication_role = origin;

  play := pg_temp.id('Dsx Dot');
  select settlement into s from duel_results d where d.play = pg_temp.id('Dsx Short');
  select caster, target into a, b from duel_results d where d.play = pg_temp.id('Dsx Dot');
  perform pg_temp.expect(pg_temp.said(format('insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban) select %s, %L, %L, %L, 1, 2, caster_ban from duel_results where play = %L', s, play, a, b, play)) ->> 'code' = '23505',
    'a play takes a second row in another settlement');
  play := pg_temp.id('Dsx Long');
  for r in select unnest(array[
    format('%s, %L, %L, %L, 1, 2, null, null', s, play, a, b),
    format('%s, %L, %L, %L, 2, 1, null, null', s, play, a, b),
    format('%s, %L, %L, %L, 1, 2, %L, %L', s, play, a, b, (select id from acts where kind = 'ban' limit 1), (select id from acts where kind = 'ban' limit 1)),
    format('%s, %L, %L, %L, 1, 1, %L, null', s, play, a, b, (select id from acts where kind = 'ban' limit 1)),
    format('%s, %L, %L, %L, 1, 2, %L, null', s, play, a, a, (select id from acts where kind = 'ban' limit 1))]) loop
    perform pg_temp.expect(pg_temp.said('insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, caster_ban, target_ban) values (' || r || ')') ->> 'code' = '23514', 'duel_results takes ' || r);
  end loop;

  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_function_privilege(r, 'duel_plays(timestamptz, timestamptz)', 'execute'), r || ' runs duel_plays');
    perform pg_temp.expect(not has_function_privilege(r, 'play_ban(uuid, uuid, integer, integer, integer)', 'execute'), r || ' runs play_ban');
  end loop;
end $$;

-- ---- The lookup by the window's opening is by its index ----
do $$
declare t uuid := tests.thread('Dsx plan'); plan json; body text;
begin
  insert into characters (owner, name, debuted_at) select tests.account('dsx-plan-' || g), 'Dsx Plan ' || g, now() from generate_series(1, 4000) g;
  with posts as (
    insert into acts (character, kind, thread, payload) select c.id, 'post', t, '{"body": "Planted."}' from characters c where c.name like 'Dsx Plan %' returning id, character
  )
  insert into duel_sides (play, "character", opens, closes) select p.id, p.character, now() - interval '900 days' + (row_number() over ()) * interval '1 hour', now() - interval '800 days' + (row_number() over ()) * interval '1 hour' from posts p;
  analyze duel_sides;
  select replace(replace(p.prosrc, 'duel_plays.window_start', quote_literal(pg_temp.h(169)) || '::timestamptz'), 'duel_plays.window_end', quote_literal(pg_temp.h(192)) || '::timestamptz') into body
  from pg_proc p where p.oid = 'duel_plays(timestamptz,timestamptz)'::regprocedure;
  execute 'explain (format json) ' || body into plan;
  perform pg_temp.expect(plan::text like '%duel_sides_by_opens%' and plan::text not like '%"Seq Scan", %"duel_sides"%', format('duel_plays reads %s', plan));
end $$;

-- ---- One account or two: the same rows, and each player reads their own ----
do $$
declare w bigint; shared uuid := tests.account('dsx-both'); c uuid; d uuid; one jsonb; two jsonb; got bigint; lift uuid; ban uuid; before timestamptz;
begin
  c := pg_temp.fresh('Dsx One A', shared); d := pg_temp.fresh('Dsx One B', shared);
  insert into dsx values ('Dsx One', pg_temp.duel('dsx', c, d, pg_temp.h(192), pg_temp.h(216)));
  perform pg_temp.match('Dsx Two', pg_temp.h(192), pg_temp.h(216));
  w := pg_temp.settle(192, 216, jsonb_build_array(pg_temp.entry('Dsx One A', 3), pg_temp.entry('Dsx One B', 8), pg_temp.entry('Dsx Two A', 3), pg_temp.entry('Dsx Two B', 8)));
  perform pg_temp.expect(pg_temp.results('Dsx Fail') = 0, 'a duel that failed in its own window was decided by the next');

  -- The row, the ban and the public Act, with each duel's own ids and time of day named.
  select jsonb_build_array(
      to_jsonb(r) - 'play' - 'caster' - 'target' - 'caster_ban' - 'target_ban',
      r.caster_ban is null, r.target_ban is null,
      b.payload - 'character' - 'play_act' - 'until' - 'duel', (b.payload -> 'duel') - 'caster' - 'target',
      (select to_jsonb(p) - 'id' - 'thread' - 'seq' - 'payload' - 'current_payload' - 'created_at' - 'character' from acts_public p where p.id = b.id))
    into one from duel_results r join acts b on b.id = r.caster_ban where r.play = pg_temp.id('Dsx One');
  select jsonb_build_array(
      to_jsonb(r) - 'play' - 'caster' - 'target' - 'caster_ban' - 'target_ban',
      r.caster_ban is null, r.target_ban is null,
      b.payload - 'character' - 'play_act' - 'until' - 'duel', (b.payload -> 'duel') - 'caster' - 'target',
      (select to_jsonb(p) - 'id' - 'thread' - 'seq' - 'payload' - 'current_payload' - 'created_at' - 'character' from acts_public p where p.id = b.id))
    into two from duel_results r join acts b on b.id = r.caster_ban where r.play = pg_temp.id('Dsx Two');
  perform pg_temp.expect(one is not null and one = two, format('one owner writes %s and two write %s', one, two));

  before := pg_temp.h(216);
  perform tests.become(shared);
  select count(*) into got from my_duels;
  one := log_page(before) -> 'sources' -> 'duels';
  two := log_page(before - interval '1 second') -> 'sources' -> 'duels';
  perform tests.unbecome();
  perform pg_temp.expect(got = 2, format('the owner of both sides reads %s rows', got));
  perform pg_temp.expect(jsonb_array_length(one) = 2, format('the log''s page at the window''s end holds %s', one));
  perform pg_temp.expect(two = '[]'::jsonb, format('the log''s page from before the window''s end repeats its duels: %s', two));
  perform tests.become(tests.account('dsx-neither'));
  select count(*) into got from my_duels;
  perform tests.unbecome();
  perform pg_temp.expect(got = 0, format('a player with neither side reads %s rows', got));

  -- An unban moves ban_until, and against_ban_until for the other side.
  select caster_ban into ban from duel_results r where r.play = pg_temp.id('Dsx Two');
  perform tests.become(pg_temp.owner(pg_temp.id('Dsx Two A')));
  select ban_until into before from my_duels;
  perform tests.unbecome();
  lift := tests.act(pg_temp.id('Dsx Two B'), 'card', tests.thread('Dsx lift'), jsonb_build_object('card', 'dsxward', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', pg_temp.id('Dsx Two A'), 'targetName', 'x', 'ends', now() + interval '1 day'), tests.post(pg_temp.id('Dsx Two A'), tests.thread('Dsx lift post'), 'Lift.'), now() - interval '1 second');
  insert into ban_lifts (play, ban) values (lift, ban);
  perform tests.become(pg_temp.owner(pg_temp.id('Dsx Two A')));
  perform pg_temp.expect((select m.ban_until < before and m.ban_until <= now() from my_duels m), 'an unban did not move ban_until');
  perform tests.unbecome();
  perform tests.become(pg_temp.owner(pg_temp.id('Dsx Two B')));
  perform pg_temp.expect((select m.against_ban_until <= now() and m.ban is null from my_duels m), 'an unban did not move against_ban_until');
  perform tests.unbecome();
end $$;

-- ---- A cast a Ward turns away leaves nothing to decide ----
do $$
declare a uuid := pg_temp.fresh('Dsx W A'); b uuid := pg_temp.fresh('Dsx W B'); post uuid; got jsonb;
begin
  execute format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', pg_temp.owner(b), 'dsxward', b, b, '{}', '', 'character', tests.post(b, tests.thread('Dsx ward'), 'Warded.'));
  post := tests.post(b, tests.thread('Dsx ward'), 'Cast at.');
  got := pg_temp.said(format('select play_card(%L, %L, %L, %L, %L, 0, %L, %L, %L)', pg_temp.owner(a), 'dsx', a, b, '{}', '', 'character', post));
  perform pg_temp.expect(got ->> 'code' = '42501', format('a warded cast: %s', coalesce(got ->> 'words', 'landed')));
  perform pg_temp.expect(not exists (select 1 from duel_sides s where s.character in (a, b)), 'a warded cast opened a duel');
end $$;

-- ---- From a real cast to the Banlist head, and a season's last window ----
create function pg_temp.cast_play(caster uuid) returns uuid language sql as $$ select s.play from duel_sides s where s.character = caster order by s.closes desc limit 1 $$;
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
    'system', jsonb_build_object('announcementsTitle', 'Announcements', 'firstBoss', 'dsx-boss',
      'staff', jsonb_build_array(
        jsonb_build_object('key', 'dsx-boss', 'name', 'Dsx Boss', 'title', 'Boss', 'signature', 'Hi', 'beats', '[]'::jsonb),
        jsonb_build_object('key', 'dsx-mod', 'name', 'Dsx Mod', 'title', 'Mod', 'signature', 'Hi', 'beats', '[]'::jsonb)),
      'firstStaff', jsonb_build_array('dsx-mod'))));
  update settings set value = value || jsonb_build_object('banlistThreadTitle', 'Season {season}: Banlist', 'banlistEntry', 'LADDER {character}|{days}| [url={post}]The post.[/url]',
    'banlistDuelLost', 'LOST {character}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]',
    'banlistDuelTied', 'TIED {character}|{card}|{against}|{amount}|{againstAmount}| [url={post}]The post.[/url]') where key = 'copy';
end $$;
do $$
declare
  a uuid; b uuid; post uuid; got jsonb; play uuid; opens timestamptz; closes timestamptz; w bigint; ban uuid; link text; head text;
  s uuid; q uuid; back uuid; laid uuid; its_ban uuid; quote uuid;
begin
  perform pg_temp.world();
  a := pg_temp.fresh('Dsx End A'); b := pg_temp.fresh('Dsx End B');
  post := tests.post(b, tests.thread('Dsx end'), 'Cast at.');
  execute format('select play_card(%L, %L, %L, %L, %L, 25, %L, %L, %L)', pg_temp.owner(a), 'dsx', a, b, '{}', '', 'character', post) into got;
  play := (got ->> 'id')::uuid;
  select s.opens, s.closes into opens, closes from duel_sides s where s.play = (got ->> 'id')::uuid and s.character = a;
  -- A back holding the same card, sprung by a quote before the same window (0512): it is decided beside the cast one, on the same sums, and nothing below but the names and the link may differ.
  s := pg_temp.fresh('Dsx End S'); q := pg_temp.fresh('Dsx End Q');
  back := (set_card(pg_temp.owner(s), 'dsx', s, tests.post(s, tests.thread('Dsx back'), 'Backed.'), '{}', 0) ->> 'id')::uuid;
  perform tests.become(pg_temp.owner(q));
  perform post((select k.thread from acts k where k.id = back), q, 'Quoting it.', (select k.target_act_id from acts k where k.id = back));
  perform tests.unbecome();
  select d.play into laid from duel_sides d where d.character = q;
  select k.target_act_id into quote from acts k where k.id = laid;
  perform pg_temp.expect((select k.payload ? 'spring' and k.character = s from acts k where k.id = laid) and (select (d.opens, d.closes) from duel_sides d where d.play = laid and d.character = q) = (select (d.opens, d.closes) from duel_sides d where d.play = (got ->> 'id')::uuid and d.character = a), 'setup: the quote sprang no duel for the same window');
  perform pg_temp.expect(opens > (select max(ends_at) from settlements), 'setup: the cast named a window already settled');
  perform pg_temp.expect(apply_settlement((select max(ends_at) from settlements), opens, '[]') -> 'applied' = 'true', 'the window before the duel''s was not applied');
  perform pg_temp.expect(not exists (select 1 from duel_results r where r.play = (got ->> 'id')::uuid), 'the window the cast was made in decided it');
  got := apply_settlement(opens, closes, jsonb_build_array(pg_temp.entry('Dsx End A', 250), pg_temp.entry('Dsx End B', 100), pg_temp.entry('Dsx End S', 250), pg_temp.entry('Dsx End Q', 100)));
  w := (got ->> 'settlement')::bigint;
  select r.target_ban into ban from duel_results r where r.play = (pg_temp.cast_play(a)) and r.settlement = w and r.caster = a and r.target = b and r.caster_amount = 250 and r.target_amount = 100 and r.caster_ban is null;
  perform pg_temp.expect(ban is not null, 'the duel of a real cast was not decided against the lower side');
  perform pg_temp.expect(exists (select 1 from bans_owed o where o.ban_act = ban and o.staff = 'dsx-boss'), 'the ban of a settled duel owes no entry');
  select '/t/' || p.thread::text || '#post-' || p.seq::text into link from acts p where p.id = post;
  head := ban_entry_head(ban);
  perform pg_temp.expect(head = 'LOST Dsx End B|Dsx Duel|Dsx End A|1.00|2.50| [url=' || link || ']The post.[/url]', format('the head is %s', head));
  perform pg_temp.expect((select array_agg(x.account) from alerts x where x.act = ban) = array[pg_temp.owner(b)], 'the ban''s alert is not the banned side''s player''s alone');
  select r.target_ban into its_ban from duel_results r where r.play = laid and r.settlement = w and r.caster = s and r.target = q and r.caster_amount = 250 and r.target_amount = 100 and r.caster_ban is null;
  perform pg_temp.expect(its_ban is not null, 'the duel a back sprung was not decided against the lower side');
  perform pg_temp.expect((select k.payload - array['play_act', 'character', 'until'] #- '{duel,caster}' #- '{duel,target}' from acts k where k.id = its_ban) = (select k.payload - array['play_act', 'character', 'until'] #- '{duel,caster}' #- '{duel,target}' from acts k where k.id = ban),
    format('the ban of a sprung duel is not a cast one''s: %s', (select k.payload from acts k where k.id = its_ban)));
  perform pg_temp.expect(banned_until(q) between banned_until(b) - interval '1 minute' and banned_until(b) + interval '1 minute', format('the sprung duel''s ban runs to %s, the cast one''s to %s', banned_until(q), banned_until(b)));
  perform pg_temp.expect(exists (select 1 from bans_owed o where o.ban_act = its_ban and o.staff = 'dsx-boss'), 'the ban of a sprung duel owes no entry');
  select '/t/' || p.thread::text || '#post-' || p.seq::text into link from acts p where p.id = quote;
  head := ban_entry_head(its_ban);
  perform pg_temp.expect(head = 'LOST Dsx End Q|Dsx Duel|Dsx End S|1.00|2.50| [url=' || link || ']The post.[/url]', format('the head of a sprung duel''s ban is %s', head));
  perform pg_temp.expect((select array_agg(x.account) from alerts x where x.act = its_ban) = array[pg_temp.owner(q)], 'the alert of a sprung duel''s ban is not the banned side''s player''s alone');
  got := apply_settlement(closes, closes + interval '1 day', jsonb_build_array(pg_temp.entry('Dsx End A', 1)));
  perform pg_temp.expect((select count(*) from duel_results r where r.play = laid) = 1, 'the next window decided the sprung duel again');
  perform pg_temp.expect((select count(*) from duel_results r where r.play = pg_temp.cast_play(a)) = 1 and (select count(*) from acts k where k.kind = 'ban' and k.payload ->> 'play_act' = pg_temp.cast_play(a)::text) = 1, 'the next window decided it again');
end $$;

-- The season's last window decides its duel before the reveal: the ban is of the season that ends, is owed to its Boss, and runs on into the next.
do $$
declare
  ws timestamptz := (select max(ends_at) from settlements); old seasons%rowtype; length integer; we timestamptz; got jsonb; boss text; ban acts%rowtype; play uuid;
begin
  select * into old from seasons where ends_at is null;
  -- A length is a whole count of at most 1000 (settings_held), so the season is ended in months, the first end past the last window.
  length := 12 * (extract(year from ws)::integer - extract(year from old.starts_at)::integer) + extract(month from ws)::integer - extract(month from old.starts_at)::integer + 1;
  we := old.starts_at + length * interval '1 month';
  update settings set value = jsonb_build_object('unit', 'month', 'count', length) where key = 'seasonLength';
  play := pg_temp.match('Dsx Last', ws, we);
  boss := current_boss();
  got := apply_settlement(ws, we, jsonb_build_array(pg_temp.entry('Dsx Last A', 1), pg_temp.entry('Dsx Last B', 2)));
  perform pg_temp.expect(got ? 'revealed', format('setup: the season did not end: %s', got));
  select a.* into ban from acts a where a.kind = 'ban' and a.payload ->> 'play_act' = play::text;
  perform pg_temp.expect(ban.id is not null, 'the season''s last window decided no duel');
  perform pg_temp.expect(ban.payload -> 'season' = to_jsonb(old.number), format('the ban is of season %s, not %s', ban.payload -> 'season', old.number));
  perform pg_temp.expect(exists (select 1 from bans_owed o where o.ban_act = ban.id and o.staff = boss and o.season = old.number), 'the ban is not owed to the ending season''s Boss');
  perform pg_temp.expect(banned_until(pg_temp.id('Dsx Last A')) > now(), 'the ban did not run into the next season');
end $$;
