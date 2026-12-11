-- Two takes at once, and a take while the offerer's account is held (supabase/migrations/0484_trade_moves.sql; docs/plans/2026-11-21-trading-post-plan.md, Task 3).
-- take_offer locks the offer first and then the taker's own account, never the offerer's, so:
--   * two takes of one offer at once, from two accounts or one: one trade and one refusal ("This offer is no longer open"), the escrow to the winner once, the offerer told once.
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
  rnd integer; mode text; ann uuid; bob uuid; cat uuid; o uuid; said text[]; winners integer; ends integer; b_sweet integer; c_sweet integer; words constant text := 'This offer is no longer open';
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
