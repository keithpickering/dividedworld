-- Two takes at once, and a take while the offerer's account is held (supabase/migrations/0484_trade_moves.sql; docs/plans/2026-11-21-trading-post-plan.md, Task 3).
-- take_offer locks the offer first and then the taker's own account, never the offerer's, so:
--   * two takes of one offer at once, from two accounts or one: one trade and one refusal ("This offer is no longer open."), the escrow to the winner once, the offerer told once.
--   * a take completes while another session holds the offerer's account row and their outfit lock (the masks' timing: a take never measures the offerer's activity).
-- Each round is fresh and committed (tests.commit), since a racer is a session of its own. Every name is this file's (tmv...).

select tests.commit($sql$insert into settings (key, value) values ('trading', '{"offerHours": 168, "openMost": 5, "linesMost": 8, "copiesMost": 60}') on conflict (key) do update set value = excluded.value$sql$);
select tests.commit($sql$insert into gear_kinds (key, rarity) values ('tmv-stache', 'common'), ('tmv-hat', 'rare') on conflict do nothing$sql$);

-- ---- 1. Two takes at once ----
-- Each round is fresh: two takers each hold what the offer wants, and two takes race. One trade, one refusal in the words; the escrow went to the winner and the winner's pick to the offerer, once.
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

do $$
declare
  rnd integer; mode text; ann uuid; bob uuid; cat uuid; o uuid; said text[]; winners integer; ends integer; b_sweet integer; c_sweet integer; words constant text := 'This offer is no longer open.';
begin
  for rnd in 1..6 loop
    mode := case when rnd <= 4 then 'two-takers' else 'one-taker-twice' end;
    ann := gen_random_uuid(); bob := gen_random_uuid(); cat := gen_random_uuid(); o := gen_random_uuid();
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'tmv-ann-%4$s@test.invalid'), (%2$L, 'tmv-bob-%4$s@test.invalid'), (%3$L, 'tmv-cat-%4$s@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z'), (%3$L, '2000-01-01T00:00:00Z');
      insert into card_ledger (account, card, kind, price) values (%1$L, 'sweetie', 'bought', 0), (%1$L, 'sweetie', 'bought', 0), (%1$L, 'sweetie', 'bought', 0), (%2$L, 'splat', 'bought', 0), (%3$L, 'splat', 'bought', 0), (%2$L, 'splat', 'bought', 0), (%3$L, 'splat', 'bought', 0);
    $sql$, ann, bob, cat, rnd));
    perform tests.commit(format($sql$
      do $d$ begin
        perform set_config('request.jwt.claims', '{"role": "service_role"}', true); perform set_config('role', 'service_role', true);
        perform post_offer(%1$L, '[{"item": "card", "card": "sweetie", "n": 3}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]');
      end $d$;
    $sql$, ann));
    select t.id into o from trade_offers t where t.account = ann;
    if mode = 'two-takers' then
      said := tests.race_service(format($s$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}]]')$s$, bob, o), format($s$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}]]')$s$, cat, o));
    else
      said := tests.race_service(format($s$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}]]')$s$, bob, o), format($s$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}]]')$s$, bob, o));
    end if;
    perform pg_temp.expect((said[1] is null) <> (said[2] is null), format('round %s: exactly one take is refused (said %s)', rnd, said));
    perform pg_temp.expect(coalesce(said[1], said[2]) = words, format('round %s: the refusal is not the words: %s', rnd, coalesce(said[1], said[2])));
    select count(*) into ends from trade_ends e where e.offer = o and e.how = 'taken';
    perform pg_temp.expect(ends = 1, format('round %s: %s ends', rnd, ends));
    perform pg_temp.expect((select count(*) from trade_picks where offer = o) = 1 and (select count(*) from card_ledger where offer = o and kind = 'traded_in' and account = ann) = 1 and (select count(*) from card_ledger where offer = o and kind = 'traded_in' and account <> ann) = 3,
                           format('round %s: more or less than one trade landed', rnd));
    b_sweet := card_held(bob, 'sweetie'); c_sweet := card_held(cat, 'sweetie');
    perform pg_temp.expect(card_held(ann, 'sweetie') = 0 and card_held(ann, 'splat') = 1 and b_sweet + c_sweet = 3 and (b_sweet = 3 or c_sweet = 3), format('round %s: the hands are not one trade: ann %s splat, bob %s, cat %s', rnd, card_held(ann, 'splat'), b_sweet, c_sweet));
    perform pg_temp.expect(card_held(bob, 'splat') + card_held(cat, 'splat') = 3, format('round %s: the takers hold %s splats of 4 less the one spent', rnd, card_held(bob, 'splat') + card_held(cat, 'splat')));
    perform pg_temp.expect((select count(*) from alerts where account = ann and kind = 'tradeTaken') = 1, format('round %s: the offerer was told %s times', rnd, (select count(*) from alerts where account = ann and kind = 'tradeTaken')));
  end loop;
end $$;

-- ---- 2. A take completes while the offerer's account row and outfit are held by another session ----
-- The take locks the offer and the taker's own account, never the offerer's: the offerer is credited by inserts, whose foreign key takes their account row `for key share`, which the row lock every play takes
-- (`for no key update`) and the outfit lock (a held advisory lock) do not block. This session holds both on the offerer's account and runs the take on a connection of its own with a 3 second lock_timeout: it must finish.
-- (Red once with take_offer writing `perform 1 from accounts a where a.id = o.account for no key update` after the offer's lock: the take waits and times out.)
do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); o uuid; said text; locked integer;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'tmv-ann-lock@test.invalid'), (%2$L, 'tmv-bob-lock@test.invalid');
    insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z'), (%2$L, '2000-01-01T00:00:00Z');
    insert into card_ledger (account, card, kind, price) values (%1$L, 'sweetie', 'bought', 0), (%1$L, 'sweetie', 'bought', 0), (%2$L, 'splat', 'bought', 0);
    insert into gear_ledger (account, gear, kind) values (%1$L, 'tmv-stache', 'granted'), (%2$L, 'tmv-hat', 'granted');
  $sql$, ann, bob));
  perform tests.commit(format($sql$
    do $d$ begin
      perform set_config('request.jwt.claims', '{"role": "service_role"}', true); perform set_config('role', 'service_role', true);
      perform post_offer(%1$L, '[{"item": "card", "card": "sweetie", "n": 2}, {"item": "gear", "gear": "tmv-stache", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}, {"exact": {"item": "gear", "gear": "tmv-hat"}, "n": 1}]');
    end $d$;
  $sql$, ann));
  select t.id into o from trade_offers t where t.account = ann;
  -- The row lock a play holds, and the outfit lock a wear holds, on the offerer's account, in a session of its own that stays open.
  perform extensions.dblink_connect('tmv_lock', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('tmv_lock', 'begin');
  perform * from extensions.dblink('tmv_lock', format('select 1 from accounts where id = %L for no key update', ann)) as r(x integer);
  perform * from extensions.dblink('tmv_lock', format('select 1 from (select pg_advisory_xact_lock(hashtext(''kayfabb.outfit''), hashtext(%L))) s', ann::text)) as r(x integer);
  begin
    perform extensions.dblink_connect('tmv_take', current_setting('kayfabb.scratch_url'));
    perform extensions.dblink_exec('tmv_take', 'set lock_timeout = ''3s''');
    select r.said into said from extensions.dblink('tmv_take', format($s$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}], [{"item": "gear", "gear": "tmv-hat", "n": 1}]]')::text$s$, bob, o)) as r(said text);
    perform extensions.dblink_disconnect('tmv_take');
  exception when others then
    said := 'raised: ' || sqlerrm;
    perform extensions.dblink_disconnect('tmv_lock');
    raise exception 'a take waited on a lock of the offerer (%)', said;
  end;
  perform extensions.dblink_exec('tmv_lock', 'rollback');
  perform extensions.dblink_disconnect('tmv_lock');
  if not exists (select 1 from trade_ends where offer = o and how = 'taken' and taker = bob) then raise exception 'the take did not land while the offerer''s account was held'; end if;
  if card_held(bob, 'sweetie') <> 2 or gear_held(bob, 'tmv-stache') <> 1 or card_held(ann, 'splat') <> 1 or gear_held(ann, 'tmv-hat') <> 1 then raise exception 'the trade is not whole'; end if;
end $$;

-- ---- 3. A pack's row is locked only by a caller who may hold it ----
-- post_offer and take_offer lock the pack rows they move, so open_pack (which locks the pack's row first) is serialized against them. A pack the caller never held is not locked: a stranger naming a pack id would otherwise wait
-- while its holder was mid-open or mid-trade, a timing that says the pack exists and is busy. Here a session holds a pack's row; a stranger's post and a stranger's take naming it answer at once, in the words of a pack that does not exist.
create function pg_temp.account_for(acct uuid, label text) returns void language plpgsql as $$
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, '%2$s@test.invalid');
    insert into accounts (id, created_at) values (%1$L, '2000-01-01T00:00:00Z');
  $sql$, acct, label));
end $$;

select tests.commit($sql$
  create or replace function tests.tmv_try(stmt text) returns text language plpgsql as $f$
  begin
    perform set_config('lock_timeout', '3s', true);
    perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
    perform set_config('role', 'service_role', true);
    execute stmt;
    return null;
  exception when others then
    return sqlerrm;
  end $f$;
  insert into pack_kinds (key, pulls, leaves, contents) values ('tmv-booster', null, '{}', array['sweetie']) on conflict do nothing;
  insert into card_kinds (key, name, alignment, rarity, play) values ('tmv-cx', 'Tmv Cx', 'salty', 'common', 'cast'), ('tmv-cy', 'Tmv Cy', 'salty', 'common', 'cast'), ('tmv-cx2', 'Tmv Cx2', 'salty', 'common', 'cast') on conflict do nothing;
$sql$);

do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); cat uuid := gen_random_uuid(); pk uuid := gen_random_uuid(); o uuid; said text; words constant text := 'You do not hold that pack.';
begin
  perform pg_temp.account_for(ann, 'tmv-pl-ann'); perform pg_temp.account_for(bob, 'tmv-pl-bob'); perform pg_temp.account_for(cat, 'tmv-pl-cat');
  perform tests.commit(format($sql$
    insert into card_ledger (account, card, kind, price) values (%1$L, 'splat', 'bought', 0), (%3$L, 'sweetie', 'bought', 0);
    insert into packs (id, account, pack, price, contents, source) values (%4$L, %2$L, 'tmv-booster', 5, array['sweetie'], 'bought');
    do $d$ begin
      perform set_config('request.jwt.claims', '{"role": "service_role"}', true); perform set_config('role', 'service_role', true);
      perform post_offer(%3$L, '[{"item": "card", "card": "sweetie", "n": 1}]', '[{"group": {"item": "pack"}, "n": 1}]');
    end $d$;
  $sql$, ann, bob, cat, pk));
  select t.id into o from trade_offers t where t.account = cat;
  -- The holder's session holds the pack's row (an open or a trade in flight).
  perform extensions.dblink_connect('tmv_pl', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('tmv_pl', 'begin');
  perform * from extensions.dblink('tmv_pl', format('select 1 from packs where id = %L for update', pk)) as r(x integer);
  perform extensions.dblink_connect('tmv_pt', current_setting('kayfabb.scratch_url'));
  begin
    select r.said into said from extensions.dblink('tmv_pt', format($s$select tests.tmv_try(%L)$s$,
      format($p$select post_offer(%L, '[{"item": "pack", "pack": "%s"}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]')$p$, ann, pk))) as r(said text);
    perform pg_temp.expect(said is not distinct from words, format('a stranger''s post naming a busy pack said: %s', said));
    select r.said into said from extensions.dblink('tmv_pt', format($s$select tests.tmv_try(%L)$s$,
      format($p$select take_offer(%L, %L, '[[{"item": "pack", "pack": "%s", "n": 1}]]')$p$, ann, o, pk))) as r(said text);
    perform pg_temp.expect(said is not distinct from words, format('a stranger''s take picking a busy pack said: %s', said));
  exception when others then
    perform extensions.dblink_exec('tmv_pl', 'rollback'); perform extensions.dblink_disconnect('tmv_pl'); perform extensions.dblink_disconnect('tmv_pt');
    raise;
  end;
  perform extensions.dblink_exec('tmv_pl', 'rollback');
  perform extensions.dblink_disconnect('tmv_pl'); perform extensions.dblink_disconnect('tmv_pt');
end $$;

-- ---- 4. A card that leaves the game and a post that names it, in either order ----
-- post_offer takes the card's row `for share` (and refuses a card that has gone) before it escrows; card_leaves takes it `for no key update` before it closes the offers that name the card (a lock a ledger insert's foreign key does not conflict with, so a play is never held by it).
-- So a post in flight is waited for and then closed with the rest, and a post that starts after the card has left is refused in plain words. Neither leaves an escrowed copy of a card that is gone.
do $$
declare
  ann uuid := gen_random_uuid(); bob uuid := gen_random_uuid(); said text; o uuid; moved text;
begin
  perform pg_temp.account_for(ann, 'tmv-cl-ann'); perform pg_temp.account_for(bob, 'tmv-cl-bob');
  perform tests.commit(format($sql$
    insert into card_ledger (account, card, kind, price) values (%1$L, 'tmv-cx', 'bought', 0), (%1$L, 'tmv-cx', 'bought', 0), (%1$L, 'tmv-cx2', 'bought', 0), (%2$L, 'splat', 'bought', 0);
  $sql$, ann, bob));
  -- (a) a post is in flight (its transaction open, the escrow written) when card_leaves starts.
  perform extensions.dblink_connect('tmv_a', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('tmv_a', 'begin');
  perform * from extensions.dblink('tmv_a', format($s$select post_offer(%L, '[{"item": "card", "card": "tmv-cx", "n": 2}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]')::text$s$, ann)) as r(x text);
  perform extensions.dblink_connect('tmv_l', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_send_query('tmv_l', $s$select card_leaves('tmv-cx', 'tmv-cy', null)::text$s$);
  perform pg_sleep(0.6);
  perform extensions.dblink_exec('tmv_a', 'commit');
  perform extensions.dblink_disconnect('tmv_a');
  begin
    select r.x into moved from extensions.dblink_get_result('tmv_l') as r(x text);
    perform * from extensions.dblink_get_result('tmv_l') as r(x text);
  exception when others then
    moved := 'raised: ' || sqlerrm;
  end;
  perform extensions.dblink_disconnect('tmv_l');
  select t.id into o from trade_offers t where t.account = ann;
  perform pg_temp.expect(moved = '2', format('card_leaves after a post in flight said %s, not the 2 copies the closed offer gave back', moved));
  perform pg_temp.expect((select how from trade_ends where offer = o) is not distinct from 'closed', 'the post that was in flight when its card left was not closed');
  perform pg_temp.expect(card_held(ann, 'tmv-cx') = 0 and card_held(ann, 'tmv-cy') = 2, format('the hands after: %s of the old card, %s of the new', card_held(ann, 'tmv-cx'), card_held(ann, 'tmv-cy')));
  -- (b) card_leaves is in flight (its transaction open) when a post names the card.
  perform extensions.dblink_connect('tmv_l2', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('tmv_l2', 'begin');
  perform * from extensions.dblink('tmv_l2', $s$select card_leaves('tmv-cx2', 'tmv-cy', null)::text$s$) as r(x text);
  perform extensions.dblink_connect('tmv_p2', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_send_query('tmv_p2', format($s$select tests.tmv_try(%L)$s$,
    format($p$select post_offer(%L, '[{"item": "card", "card": "tmv-cx2", "n": 1}]', '[{"exact": {"item": "card", "card": "splat"}, "n": 1}]')$p$, ann)));
  perform pg_sleep(0.6);
  perform extensions.dblink_exec('tmv_l2', 'commit');
  perform extensions.dblink_disconnect('tmv_l2');
  select r.said into said from extensions.dblink_get_result('tmv_p2') as r(said text);
  perform * from extensions.dblink_get_result('tmv_p2') as r(said text);
  perform extensions.dblink_disconnect('tmv_p2');
  perform pg_temp.expect(said is not distinct from 'There''s no card called "tmv-cx2".', format('a post naming a card that left said: %s', said));
  perform pg_temp.expect(not exists (select 1 from card_ledger l where l.card = 'tmv-cx2' and l.kind = 'escrowed'), 'a post escrowed a copy of a card that had left');
end $$;

-- ---- 5. An expiry racing a take, and a withdrawal racing the sweep ----
-- An offer past its time is refused to a taker at once, so the take loses to the sweep whichever starts first: one end ('expired'), the escrow back once, and the offerer told once. A withdrawal and the sweep at once: one end
-- between them, 'withdrawn' or 'expired', the escrow back once, and an alert only where the sweep won.
do $$
declare
  rnd integer; mode text; ann uuid; bob uuid; o uuid; said text[]; how text; escrowed integer; back integer; told integer;
begin
  for rnd in 1..6 loop
    mode := case when rnd <= 3 then 'take-sweep' else 'withdraw-sweep' end;
    ann := gen_random_uuid(); bob := gen_random_uuid(); o := gen_random_uuid();
    perform pg_temp.account_for(ann, 'tmv-ex-ann-' || rnd); perform pg_temp.account_for(bob, 'tmv-ex-bob-' || rnd);
    perform tests.commit(format($sql$
      insert into card_ledger (account, card, kind, price) values (%1$L, 'sweetie', 'bought', 0), (%1$L, 'sweetie', 'bought', 0), (%2$L, 'splat', 'bought', 0);
      insert into trade_offers (id, account, posted_at, ends_at) values (%3$L, %1$L, now() - interval '8 days', now() - interval '1 hour');
      insert into trade_lines (offer, side, n, count, card) values (%3$L, 'give', 1, 2, 'sweetie'), (%3$L, 'want', 1, 1, 'splat');
      insert into card_ledger (account, card, kind, price, offer) values (%1$L, 'sweetie', 'escrowed', 0, %3$L), (%1$L, 'sweetie', 'escrowed', 0, %3$L);
      insert into trade_open (offer, account, ends_at) select id, account, ends_at from trade_offers where id = %3$L;
    $sql$, ann, bob, o));
    if mode = 'take-sweep' then
      said := tests.race_service(format($s$select take_offer(%L, %L, '[[{"item": "card", "card": "splat", "n": 1}]]')$s$, bob, o), 'select expire_trade_offers()');
      perform pg_temp.expect(said[1] is not distinct from 'This offer is no longer open.' and said[2] is null, format('round %s: the take and the sweep said %s', rnd, said));
    else
      said := tests.race_service(format($s$select withdraw_offer(%L, %L)$s$, ann, o), 'select expire_trade_offers()');
      perform pg_temp.expect(said[2] is null and (said[1] is null or said[1] = 'No such open offer.'), format('round %s: the withdrawal and the sweep said %s', rnd, said));
    end if;
    -- The sweep skips an offer a take or a withdrawal holds, and the next run finds it; either way one run more ends it once.
    perform tests.commit('do $d$ begin perform expire_trade_offers(); end $d$');
    select count(*) into told from trade_ends e where e.offer = o;
    select e.how into how from trade_ends e where e.offer = o;
    select count(*) into escrowed from card_ledger l where l.offer = o and l.kind = 'escrowed';
    select count(*) into back from card_ledger l where l.offer = o and l.kind = 'unescrowed';
    perform pg_temp.expect(told = 1 and escrowed = 2 and back = 2 and card_held(ann, 'sweetie') = 2 and card_held(bob, 'splat') = 1, format('round %s: %s ends, %s escrowed, %s back, ann holds %s', rnd, told, escrowed, back, card_held(ann, 'sweetie')));
    perform pg_temp.expect(mode = 'withdraw-sweep' or how = 'expired', format('round %s: a take ended an expired offer as %s', rnd, how));
    perform pg_temp.expect(not exists (select 1 from trade_open where offer = o), format('round %s: an ended offer is still open', rnd));
    select count(*) into told from alerts a where a.account = ann and a.kind = 'tradeExpired' and a.sub = o::text;
    perform pg_temp.expect(told = (how = 'expired')::integer, format('round %s: %s expiry alerts after an end by %s', rnd, told, how));
  end loop;
end $$;

-- ---- 6. Two posts at once by one account ----
-- Both take the account's row (and the outfit lock for gear): the last copy, the last place under the cap and the last free gear copy each go to one post, and the other is told in the words.
do $$
declare
  rnd integer; mode text; ann uuid; said text[]; open_now integer; most text; i integer;
begin
  for rnd in 1..6 loop
    mode := case when rnd <= 2 then 'last-card' when rnd <= 4 then 'cap' else 'gear' end;
    ann := gen_random_uuid();
    perform pg_temp.account_for(ann, 'tmv-pp-ann-' || rnd);
    perform tests.commit(format($sql$
      insert into card_ledger (account, card, kind, price) select %1$L, 'splat', 'bought', 0 from generate_series(1, 9);
      insert into gear_ledger (account, gear, kind) values (%1$L, 'tmv-stache', 'granted');
    $sql$, ann));
    if mode = 'cap' then
      for i in 1..4 loop
        perform tests.commit(format($sql$
          do $d$ begin
            perform set_config('request.jwt.claims', '{"role": "service_role"}', true); perform set_config('role', 'service_role', true);
            perform post_offer(%1$L, '[{"item": "card", "card": "splat", "n": 1}]', '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]');
          end $d$;
        $sql$, ann));
      end loop;
    end if;
    said := tests.race_service(
      format($s$select post_offer(%L, %L, '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]')$s$, ann,
             case mode when 'last-card' then '[{"item": "card", "card": "splat", "n": 9}]' when 'cap' then '[{"item": "card", "card": "splat", "n": 1}]' else '[{"item": "gear", "gear": "tmv-stache", "n": 1}]' end),
      format($s$select post_offer(%L, %L, '[{"exact": {"item": "card", "card": "sweetie"}, "n": 1}]')$s$, ann,
             case mode when 'last-card' then '[{"item": "card", "card": "splat", "n": 9}]' when 'cap' then '[{"item": "card", "card": "splat", "n": 1}]' else '[{"item": "gear", "gear": "tmv-stache", "n": 1}]' end));
    perform pg_temp.expect((said[1] is null) <> (said[2] is null), format('round %s (%s): exactly one post is refused (said %s)', rnd, mode, said));
    most := coalesce(said[1], said[2]);
    perform pg_temp.expect(most = case mode when 'last-card' then 'You hold 0 of "splat"; this gives 9.' when 'cap' then 'You have 5 open offers; withdraw one or wait for one to end.'
                                       else 'You hold 0 free of "tmv-stache" (a copy a character wears is not free); this gives 1.' end, format('round %s (%s): the refusal is %s', rnd, mode, most));
    select count(*) into open_now from trade_open o where o.account = ann;
    perform pg_temp.expect(open_now = case mode when 'cap' then 5 else 1 end, format('round %s (%s): %s offers are open', rnd, mode, open_now));
    perform pg_temp.expect(card_held(ann, 'splat') = case mode when 'last-card' then 0 when 'cap' then 4 else 9 end and gear_held(ann, 'tmv-stache') = case mode when 'gear' then 0 else 1 end, format('round %s (%s): the escrow is not one post''s', rnd, mode));
  end loop;
end $$;
