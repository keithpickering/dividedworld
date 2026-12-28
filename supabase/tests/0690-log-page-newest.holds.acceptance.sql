-- [holds] Acceptance: log_page(null) answers as it did (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2).
--
-- Held here, on a log of a few lines: the keys log_page(null) holds and each of its sources; the sources' rows against the player's own views; a row's columns; the Acts
-- a play on the player's post names; nothing of another player's; a visitor refused. It reads nothing of how the function is written.
--
-- Not held: `people`'s `profile` and the older Turns, which Task 4's one read, the new one, no longer answers.

select tests.unbecome();

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

do $$
declare
  ann uuid := tests.account('lh-ann'); bob uuid := tests.account('lh-bob');
  a1 uuid := tests.character(ann, 'Lh Ann', 'alpha', '2025-01-01Z'); b1 uuid := tests.character(bob, 'Lh Bob', 'alpha', '2025-01-01Z');
  t uuid := tests.thread('Lh thread');
  p uuid; k uuid; s bigint; d jsonb; o jsonb; got text; code text;
begin
  p := tests.post(a1, t, 'Ann.', '2026-03-01 00:01Z');
  k := tests.act(b1, 'card', t, '{"card": "sweetie"}', p, '2026-03-01 00:02Z');
  insert into settlements (starts_at, ends_at, season, applied_at) values ('2026-03-01 00:03Z', '2026-03-01 00:04Z', (select min(id) from seasons), '2026-03-01 00:04Z') returning id into s;
  insert into ledger (settlement, account, character, reason, amount) values (s, ann, a1, 'alpha.one', 5), (s, ann, a1, 'alpha.two', 6);
  insert into wallet_events (account, settlement, kind, change, balance_after, ref, at) values
    (ann, s, 'settlement', 11, 111, null, '2026-03-01 00:05Z'), (ann, null, 'grant', 1, 112, gen_random_uuid(), '2026-03-01 00:06Z'), (bob, null, 'grant', 9, 909, gen_random_uuid(), '2026-03-01 00:07Z');
  insert into card_ledger (account, card, kind, price, at) values (ann, 'sweetie', 'bought', 5, '2026-03-01 00:08Z'), (bob, 'splat', 'bought', 5, '2026-03-01 00:09Z');

  perform tests.become(ann);
  d := log_page(null);
  perform tests.unbecome();

  select string_agg(x.k, ', ') into got from unnest(array['sources', 'shares', 'scoredAs', 'acts', 'states', 'people', 'threads', 'boards', 'standings', 'gives', 'turns', 'season', 'heldSince']) x(k) where not d ? x.k;
  perform pg_temp.expect(got is null, 'log_page(null) lacks the keys: ' || coalesce(got, ''));
  select string_agg(x.k, ', ') into got from unnest(array['ledger', 'wallet', 'cards', 'packs', 'playsOnMine', 'writes', 'draws', 'wallsDrawn', 'saves', 'setEnds', 'setPasses', 'caught', 'ended', 'infractions', 'bans', 'duels', 'falls', 'groupMoves', 'reports', 'appeals', 'cosmetics', 'crowd', 'ballots', 'pollCloses', 'moved', 'trades', 'letters', 'pound']) x(k) where (d -> 'sources' -> x.k) is null;
  perform pg_temp.expect(got is null, 'log_page(null)''s sources lack the keys: ' || coalesce(got, ''));

  perform pg_temp.expect((select jsonb_agg(jsonb_build_array(x ->> 'reason', x ->> 'amount', x ->> 'settlement') order by x ->> 'reason') from jsonb_array_elements(d -> 'sources' -> 'ledger') x)
    = jsonb_build_array(jsonb_build_array('alpha.one', '5', s::text), jsonb_build_array('alpha.two', '6', s::text)), 'the ledger''s rows: ' || (d -> 'sources' -> 'ledger')::text);
  perform pg_temp.expect((select string_agg(x ->> 'balance_after', ',' order by x ->> 'balance_after') from jsonb_array_elements(d -> 'sources' -> 'wallet') x) = '111,112', 'her wallet rows and no one else''s');
  perform pg_temp.expect((select string_agg(x ->> 'card', ',') from jsonb_array_elements(d -> 'sources' -> 'cards') x) = 'sweetie', 'her card rows and no one else''s');
  perform pg_temp.expect((select string_agg(x ->> 'play', ',') from jsonb_array_elements(d -> 'sources' -> 'playsOnMine') x) = k::text, 'the play on her post');
  select string_agg(c.c, ' ' order by c.c collate "C") into got from jsonb_object_keys(d -> 'sources' -> 'playsOnMine' -> 0) c(c);
  perform pg_temp.expect(got = 'at play post reach target_character target_name', 'a playsOnMine row''s columns: ' || coalesce(got, 'none'));
  perform pg_temp.expect((select count(*) from jsonb_array_elements(d -> 'acts') x where x ->> 'id' in (k::text, p::text)) = 2, 'the play and the post it is on are in acts');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(d -> 'people') x where x ->> 'id' = b1::text and x ->> 'name' = 'Lh Bob'), 'the character who played is in people');

  perform tests.become(bob);
  o := log_page(null);
  perform tests.unbecome();
  perform pg_temp.expect(o -> 'sources' -> 'ledger' = '[]'::jsonb and o -> 'sources' -> 'playsOnMine' = '[]'::jsonb
    and (select string_agg(x ->> 'balance_after', ',') from jsonb_array_elements(o -> 'sources' -> 'wallet') x) = '909', 'Bob is answered his own rows alone');

  perform tests.become_anon();
  begin
    perform log_page(null);
    code := 'answered';
  exception when others then
    code := sqlstate;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(code = '42501', 'a visitor is refused log_page(null), not ' || code);
end $$;
