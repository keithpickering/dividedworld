-- Two wraps of the last free copy (supabase/migrations/0463_giftbox_gives.sql; docs/plans/2026-11-28-gear-in-the-giftbox-plan.md, Task 1).
-- A gear wrap takes the account's row and then set_outfit's own lock for the account (pg_advisory_xact_lock(hashtext('kayfabb.outfit'), hashtext(account))), and reads gear_held minus the copies the account's characters wear under it, so:
--   * two wraps of the last free copy at once, on two posts: one box and one refusal ("You hold no free ..."), one `wrapped` row, one copy left in no wardrobe.
--   * a wear and a wrap of the last copy at once: exactly one of them gets the copy; never a copy both worn and in a box.
-- Four rounds of each, each of fresh accounts, committed (tests.commit), since a racer is a session of its own. Every name is this file's (ggr...).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

do $$
declare
  rnd integer; kind text; ann uuid; bob uuid; a uuid; a2 uuid; b uuid; t uuid; p uuid; q uuid; said text[]; boxes integer; wrapped integer; worn integer; words constant text := 'You hold no free ggr-stache';
begin
  perform tests.commit($sql$
    insert into gear_kinds (key, rarity) values ('ggr-stache', 'common');
    insert into settings (key, value) values ('cosmetics', '{"gear": {"wornMost": 3, "reach": 0.4}, "trophies": {"shownMost": 3}, "events": {"windowMinutes": 15, "dayMost": 4, "outcomes": {"line": 70, "gear": 20, "card": 10}, "gearRarity": {"common": 80}, "cardRarity": {"common": 80}}}')
      on conflict (key) do update set value = excluded.value;
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect, wraps) values
      ('ggr-box', 'Ggr Present', 'sweet', 'uncommon', 'cast', '{post}', null, 1, false, true);
  $sql$);
  for rnd in 1..8 loop
    kind := case when rnd <= 4 then 'wrap-wrap' else 'wear-wrap' end;
    ann := gen_random_uuid(); bob := gen_random_uuid(); a := gen_random_uuid(); a2 := gen_random_uuid(); b := gen_random_uuid(); t := gen_random_uuid(); p := gen_random_uuid(); q := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'ggr-ann-%7$s@test.invalid'), (%2$L, 'ggr-bob-%7$s@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z');
      insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, 'Ggr Ann %7$s', now(), now()), (%4$L, %1$L, 'Ggr Ann Two %7$s', now(), now()), (%5$L, %2$L, 'Ggr Bob %7$s', now(), now());
      insert into class_history (character, class_key) values (%3$L, 'alpha'), (%4$L, 'alpha'), (%5$L, 'alpha');
      insert into card_ledger (account, card, kind, price) values (%1$L, 'ggr-box', 'bought', 0), (%1$L, 'ggr-box', 'bought', 0);
      insert into gear_ledger (account, gear, kind) values (%1$L, 'ggr-stache', 'granted');
      insert into wallets (account, balance) values (%1$L, 600) on conflict (account) do update set balance = excluded.balance;
      insert into threads (id, board, title) select %6$L, bd.id, 'Ggr thread %7$s' from boards bd where bd.slug = 'general';
      insert into acts (id, character, kind, thread, payload) values (%8$L, %5$L, 'post', %6$L, '{"body": "A post that gets a gift."}'), (%9$L, %5$L, 'post', %6$L, '{"body": "A second post."}');
    $sql$, ann, bob, a, a2, b, t, rnd, p, q));
    if kind = 'wrap-wrap' then
      said := tests.race_service(
        format($s$select play_card(%L, 'ggr-box', %L, %L, '{}', 150, '', 'post', null, null, null, null, '{}', null, null, null, 0, null, gift_how => 'give', gift_gear => 'ggr-stache')$s$, ann, a, p),
        format($s$select play_card(%L, 'ggr-box', %L, %L, '{}', 150, '', 'post', null, null, null, null, '{}', null, null, null, 0, null, gift_how => 'give', gift_gear => 'ggr-stache')$s$, ann, a, q));
      perform pg_temp.expect((said[1] is null) <> (said[2] is null), format('round %s: exactly one wrap is refused (said %s)', rnd, said));
      perform pg_temp.expect(coalesce(said[1], said[2]) = words, format('round %s: the refusal is not the words: %s', rnd, coalesce(said[1], said[2])));
    else
      said := tests.race_service(
        format($s$select play_card(%L, 'ggr-box', %L, %L, '{}', 150, '', 'post', null, null, null, null, '{}', null, null, null, 0, null, gift_how => 'give', gift_gear => 'ggr-stache')$s$, ann, a, p),
        format($s$select set_outfit(%L, %L, '[{"gear": "ggr-stache", "x": 0.5, "y": 0.6, "w": 0.3, "turn": 0, "layer": 0}]')$s$, ann, a2));
      perform pg_temp.expect((said[1] is null) <> (said[2] is null), format('round %s: exactly one of the wrap and the wear is refused (said %s)', rnd, said));
    end if;
    select count(*) into boxes from gift_box g where g.account = ann and g.gear = 'ggr-stache';
    select count(*) into wrapped from gear_ledger l where l.account = ann and l.kind = 'wrapped';
    select count(*) into worn from gear_worn w join characters c on c.id = w.character where c.owner = ann and w.gear = 'ggr-stache';
    perform pg_temp.expect(boxes + worn = 1 and wrapped = boxes, format('round %s: %s boxes, %s wrapped rows and %s worn copies of one copy', rnd, boxes, wrapped, worn));
    perform pg_temp.expect(gear_held(ann, 'ggr-stache') - worn >= 0, format('round %s: more copies worn than held', rnd));
  end loop;
end $$;

-- A wrap waits for the account's outfit lock, so a wear that holds it is seen. Two racers at an instant can pass without the lock (each finishes before the other starts), so this one is told in order:
-- this session holds the lock a wear would hold, a wrap of the last copy starts and must be seen waiting on it, a wear of the copy is committed under it, and once the lock is let go the wrap is refused: it read the wardrobe after the wear, never before.
do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); a uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); b uuid := gen_random_uuid(); t uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  waiting integer; tries integer := 0; said text; boxes integer;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'ggr-ann-w@test.invalid'), (%2$L, 'ggr-bob-w@test.invalid');
    insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z');
    insert into characters (id, owner, name, created_at, debuted_at) values (%3$L, %1$L, 'Ggr Ann W', now(), now()), (%4$L, %1$L, 'Ggr Ann Two W', now(), now()), (%5$L, %2$L, 'Ggr Bob W', now(), now());
    insert into class_history (character, class_key) values (%3$L, 'alpha'), (%4$L, 'alpha'), (%5$L, 'alpha');
    insert into card_ledger (account, card, kind, price) values (%1$L, 'ggr-box', 'bought', 0);
    insert into gear_ledger (account, gear, kind) values (%1$L, 'ggr-stache', 'granted');
    insert into wallets (account, balance) values (%1$L, 600) on conflict (account) do update set balance = excluded.balance;
    insert into threads (id, board, title) select %6$L, bd.id, 'Ggr thread w' from boards bd where bd.slug = 'general';
    insert into acts (id, character, kind, thread, payload) values (%7$L, %5$L, 'post', %6$L, '{"body": "A post that gets a gift."}');
  $sql$, ann, bob, a, a2, b, t, p));
  perform pg_advisory_lock(hashtext('kayfabb.outfit'), hashtext(ann::text));
  begin
    perform extensions.dblink_connect('wrap_w', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_exec('wrap_w', 'set lock_timeout = ''20s''');
    perform extensions.dblink_send_query('wrap_w', format($s$select coalesce((select tests.raced(null, %L)), 'wrapped')$s$,
      format($w$select play_card(%L, 'ggr-box', %L, %L, '{}', 150, '', 'post', null, null, null, null, '{}', null, null, null, 0, null, gift_how => 'give', gift_gear => 'ggr-stache')$w$, ann, a, p)));
    loop
      select count(*) into waiting from pg_locks l where l.locktype = 'advisory' and l.objsubid = 2 and not l.granted and l.database = (select oid from pg_database where datname = current_database());
      exit when waiting >= 1;
      tries := tries + 1;
      if tries > 400 then exit; end if;
      perform pg_sleep(0.025);
    end loop;
    if waiting < 1 then raise exception 'the gear wrap did not wait for the account''s outfit lock'; end if;
    -- The wear, done under the lock, is committed; the wrap has not run past the lock.
    perform tests.commit(format($sql$insert into gear_worn (character, layer, gear, x, y, w, turn) values (%L, 0, 'ggr-stache', 0.5, 0.6, 0.3, 0)$sql$, a2));
    perform pg_advisory_unlock(hashtext('kayfabb.outfit'), hashtext(ann::text));
    select r.said into said from extensions.dblink_get_result('wrap_w') as r(said text);
    perform * from extensions.dblink_get_result('wrap_w') as r(said text);
    perform extensions.dblink_disconnect('wrap_w');
  exception when others then
    perform pg_advisory_unlock_all();
    raise;
  end;
  perform pg_temp.expect(said = 'You hold no free ggr-stache', format('the wrap that waited for a wear was not refused in the words: %s', said));
  select count(*) into boxes from gift_box g where g.account = ann;
  perform pg_temp.expect(boxes = 0, 'a wrap that waited for a wear left a box');
end $$;

-- A card that leaves the game and a present's open or end, told in order. card_leaves takes the row of every gift_box that holds the card (`for update`) before it reads which boxes are unopened, and open_gift and reverse_card hold that row;
-- so an open or an end that holds the box is waited for, and the copy is then counted where the open or end put it, never twice (never a withdrawn row for the box and the opener's or giver's own copy as well).
-- Two racers at an instant can pass without the lock, so this is told in order: a session holds the box's row, card_leaves starts and must be seen waiting on that row, the open (or end) is done under the lock and committed, and card_leaves finishes after it.
-- Each of the two rounds is fresh and committed.
do $$
declare
  rnd integer; kind text; ann uuid; bob uuid; boss uuid; a uuid; b uuid; t uuid; p uuid; bx uuid; waiting integer; tries integer; said text; moved integer; named integer; wallet_moves bigint; work text; gc text;
begin
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, stack, draws_effect) values ('ggr-gone-open', 'Ggr Gone Open', 'salty', 'common', 'cast', '{post}', null, 3, false), ('ggr-gone-end', 'Ggr Gone End', 'salty', 'common', 'cast', '{post}', null, 3, false);
  $sql$);
  for rnd in 1..2 loop
    kind := case rnd when 1 then 'open' else 'end' end;
    ann := gen_random_uuid(); bob := gen_random_uuid(); boss := gen_random_uuid(); a := gen_random_uuid(); b := gen_random_uuid(); t := gen_random_uuid(); p := gen_random_uuid(); tries := 0; gc := 'ggr-gone-' || kind;
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'ggr-ann-l%7$s@test.invalid'), (%2$L, 'ggr-bob-l%7$s@test.invalid'), (%3$L, 'ggr-boss-l%7$s@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z'), (%3$L, '2000-01-01T00:00:00Z');
      insert into admins (account) values (%3$L);
      insert into characters (id, owner, name, created_at, debuted_at) values (%4$L, %1$L, 'Ggr Ann L%7$s', now(), now()), (%5$L, %2$L, 'Ggr Bob L%7$s', now(), now());
      insert into class_history (character, class_key) values (%4$L, 'alpha'), (%5$L, 'alpha');
      insert into card_ledger (account, card, kind, price) values (%1$L, 'ggr-box', 'bought', 0), (%1$L, '%9$s', 'bought', 0), (%1$L, '%9$s', 'bought', 0);
      insert into wallets (account, balance) values (%1$L, 600), (%2$L, 0) on conflict (account) do update set balance = excluded.balance;
      insert into threads (id, board, title) select %6$L, bd.id, 'Ggr thread l%7$s' from boards bd where bd.slug = 'general';
      insert into acts (id, character, kind, thread, payload) values (%8$L, %5$L, 'post', %6$L, '{"body": "A post that gets a present."}');
    $sql$, ann, bob, boss, a, b, t, rnd, p, gc));
    -- The wrap, committed on a connection of its own.
    perform extensions.dblink_connect('leave_s', current_setting('kayfabb.scratch_url'));
    select r.said into said from extensions.dblink('leave_s', format($s$select tests.raced(null, %L)$s$,
      format($w$select play_card(%L, 'ggr-box', %L, %L, '{}', 150, '', 'post', null, null, null, null, '{}', null, %L, '{}', 0, null, gift_how => 'give')$w$, ann, a, p, gc))) as r(said text);
    perform extensions.dblink_disconnect('leave_s');
    perform pg_temp.expect(said is null, format('round %s: the wrap was refused: %s', rnd, said));
    select g.box into bx from gift_box g where g.account = ann and g.card = gc;
    perform pg_temp.expect(bx is not null, format('round %s: no box', rnd));
    work := case kind
      when 'open' then format($q$select open_gift(%L, %L)::text$q$, bob, bx)
      else format($q$select reverse_card(%L)::text$q$, bx) end;
    begin
      -- Holds the box's row as an open or an end does, and has done nothing else yet.
      perform extensions.dblink_connect('leave_a', current_setting('kayfabb.scratch_url'));
      perform extensions.dblink_exec('leave_a', 'begin');
      perform * from extensions.dblink('leave_a', format($q$select 1::text from gift_box where box = %L for update$q$, bx)) as r(x text);
      perform extensions.dblink_connect('leave_b', current_setting('kayfabb.scratch_url'));
      perform extensions.dblink_exec('leave_b', 'set lock_timeout = ''20s''');
      perform extensions.dblink_send_query('leave_b', format($s$select coalesce((select tests.raced(null, %L)), 'left')$s$, format($c$select card_leaves(%L, null, 10)$c$, gc)));
      loop
        -- pg_stat_activity is read once per transaction; a fresh read each look.
        perform pg_stat_clear_snapshot();
        select count(*) into waiting from pg_locks l join pg_stat_activity s on s.pid = l.pid where l.locktype in ('transactionid', 'tuple') and not l.granted and s.datname = current_database();
        exit when waiting >= 1;
        tries := tries + 1;
        if tries > 400 then exit; end if;
        perform pg_sleep(0.025);
      end loop;
      if waiting < 1 then raise exception 'round %: card_leaves did not wait for the box''s row ', rnd; end if;
      -- The open (or the end) is done under the lock, as the service role or the admin, and committed.
      if kind = 'end' then
        perform * from extensions.dblink('leave_a', format($q$select set_config('request.jwt.claims', jsonb_build_object('sub', %L, 'role', 'authenticated')::text, true) || set_config('role', 'authenticated', true)$q$, boss)) as r(x text);
      else
        perform * from extensions.dblink('leave_a', $q$select set_config('request.jwt.claims', '{"role": "service_role"}', true) || set_config('role', 'service_role', true)$q$) as r(x text);
      end if;
      perform * from extensions.dblink('leave_a', work) as r(x text);
      perform extensions.dblink_exec('leave_a', 'commit');
      select r.said into said from extensions.dblink_get_result('leave_b') as r(said text);
      perform * from extensions.dblink_get_result('leave_b') as r(said text);
      perform extensions.dblink_disconnect('leave_b');
      perform extensions.dblink_disconnect('leave_a');
    exception when others then
      begin perform extensions.dblink_disconnect('leave_a'); exception when others then null; end;
      begin perform extensions.dblink_disconnect('leave_b'); exception when others then null; end;
      raise;
    end;
    perform pg_temp.expect(said = 'left', format('round %s: card_leaves said %s', rnd, said));
    -- Two copies in all (the hand's, and the one the box's open handed on or its end returned), none of them the box's own row.
    select count(*) into moved from card_ledger l where l.card = gc and l.kind = 'withdrawn' and l.account in (ann, bob);
    select count(*) into named from card_ledger l where l.card = gc and l.kind = 'withdrawn' and l.act = bx;
    perform pg_temp.expect(moved = 2 and named = 0, format('round %s (%s): %s copies withdrawn, %s of them naming the box; two and none were wanted', rnd, kind, moved, named));
    select count(*) into wallet_moves from wallet_events e where e.kind = 'withdrawal' and e.account in (ann, bob);
    perform pg_temp.expect(wallet_moves = (case kind when 'open' then 2 else 1 end), format('round %s (%s): %s withdrawal refunds', rnd, kind, wallet_moves));
  end loop;
end $$;
