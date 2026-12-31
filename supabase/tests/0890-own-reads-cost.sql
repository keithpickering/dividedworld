-- What a page costs a player does not grow with that player's own history (supabase/migrations/0890_own_reads_apart.sql). The caller's own reads are security barriers, so a page that joined one would read every row the caller
-- has: kind_plays the caller's reactions, thread_page the caller's ballots. Each names its ids instead. log_page asked two of them for the newest row alone, which a barrier view answers by reading them all; it asks the two
-- tables, under their own policies. Dan has reacted 20,000 times, voted in 20,000 polls elsewhere and been paid at 20,000 settlements; each page holds one post of the kind.
-- What is counted: the rows of each table read by one call, by scan or fetched through an index, from the transaction's own statistics. (Not an index's entries: one join of the log's walks
-- a part of ledger_entry that follows where random ids fall, before this migration as after it.)
create function pg_temp.read_of(rel text) returns bigint language sql volatile as $$
  select pg_stat_get_xact_tuples_returned(rel::regclass) + (select x.fetched from tests.xstats() x where x.rel = read_of.rel)
$$;
do $$
declare
  dan uuid := tests.account('oc-dan'); eve uuid := tests.account('oc-eve');
  d uuid := tests.character(dan, 'Oc Dan', 'alpha', now() - interval '90 days'); e uuid := tests.character(eve, 'Oc Eve', 'alpha', now() - interval '90 days');
  t uuid := tests.thread('Oc thread'); p uuid := tests.post(e, t, 'A post with a poll and a play.'); ck text := (select key from card_kinds where play = 'cast' order by key limit 1);
  up text := (select key from reaction_kinds order by key limit 1); play uuid; poll uuid; was bigint; got jsonb; n bigint; newest bigint;
begin
  play := tests.act(d, 'card', t, jsonb_build_object('card', ck), p);
  poll := tests.act(e, 'poll', t, jsonb_build_object('question', 'Q?', 'options', '["a", "b"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', to_jsonb(now() + interval '1 day') #>> '{}'), p);
  perform tests.act(d, 'ballot', t, '{"picks": [1]}', poll);
  set local session_replication_role = replica;
  insert into reactions (act, reactor_character, reactor_account, kind, slot) select gen_random_uuid(), d, dan, up, 1 from generate_series(1, 20000);
  insert into reactions (act, reactor_character, reactor_account, kind, slot) select gen_random_uuid(), e, eve, up, 1 from generate_series(1, 60000);
  insert into reactions (act, reactor_character, reactor_account, kind, slot) values (play, d, dan, up, 1);
  insert into poll_latest_ballots (poll, character, act, picks, created_at) select gen_random_uuid(), d, gen_random_uuid(), '[0]', now() - interval '1 day' from generate_series(1, 20000);
  insert into poll_latest_ballots (poll, character, act, picks, created_at) select gen_random_uuid(), e, gen_random_uuid(), '[0]', now() - interval '1 day' from generate_series(1, 60000);
  -- kind_plays pages the plays that are over, and this one is.
  update play_post x set over_at = now() where x.play = (select a.id from acts a where a.target_act_id = p and a.kind = 'card');
  insert into settlements (starts_at, ends_at, season) select now() - (20002 - g) * interval '1 hour', now() - (20001 - g) * interval '1 hour', 1 from generate_series(1, 20000) g;
  insert into ledger (settlement, account, character, reason, amount) select s.id, dan, d, 'oc.test', 1 from settlements s where s.ends_at > now() - interval '20001 hours' on conflict do nothing;
  insert into wallet_events (account, kind, change, balance_after, settlement, at) select dan, 'crowd', 1, 1, s.id, s.ends_at from settlements s where s.ends_at > now() - interval '20001 hours';
  insert into ledger (settlement, account, character, reason, amount) select s.id, eve, e, r.reason, 1 from settlements s, (values ('oc.a'), ('oc.b'), ('oc.c')) r(reason) where s.ends_at > now() - interval '20001 hours';
  insert into wallet_events (account, kind, change, balance_after, settlement, at) select eve, 'crowd', 1, 1, s.id, s.ends_at from settlements s, generate_series(1, 3) where s.ends_at > now() - interval '20001 hours';
  -- Eve alone was paid at the newest settlement, by the crowd and by the ledger: Dan's newest is the one before it.
  insert into settlements (starts_at, ends_at, season) values (now() - interval '2 minutes', now() - interval '1 minute', 1) returning id into newest;
  insert into ledger (settlement, account, character, reason, amount) values (newest, eve, e, 'oc.test', 1);
  insert into wallet_events (account, kind, change, balance_after, settlement, at) values (eve, 'crowd', 1, 1, newest, now() - interval '1 minute');
  set local session_replication_role = origin;
  analyze reactions; analyze poll_latest_ballots; analyze acts; analyze characters; analyze character_owners; analyze settlements; analyze ledger; analyze wallet_events;

  was := pg_temp.read_of('reactions');
  perform tests.become(dan);
  got := kind_plays(p, ck, null, null, 25);
  perform tests.unbecome();
  n := pg_temp.read_of('reactions') - was;
  if got -> 'mine' is distinct from jsonb_build_array(jsonb_build_object('act', play, 'kind', up, 'character', d)) then raise exception 'kind_plays does not give the caller''s own reaction: %', got -> 'mine'; end if;
  if n > 60 then raise exception 'kind_plays read % rows of reactions for a page of one play', n; end if;

  was := pg_temp.read_of('poll_latest_ballots');
  perform tests.become(dan);
  got := thread_page(t, 1, null, 25, '{}');
  perform tests.unbecome();
  n := pg_temp.read_of('poll_latest_ballots') - was;
  if got::text !~ format('"poll": "%s"', poll) then raise exception 'the page does not hold the poll''s ballots'; end if;
  if n > 60 then raise exception 'thread_page read % rows of poll_latest_ballots for a page of one poll', n; end if;

  -- The log's page of 20 lines, and the caller's own newest settlement on it.
  was := pg_temp.read_of('ledger') + pg_temp.read_of('wallet_events');
  perform tests.become(dan);
  got := log_page(null, 20);
  perform tests.unbecome();
  n := pg_temp.read_of('ledger') + pg_temp.read_of('wallet_events') - was;
  if got::text !~ 'newestSettlement' then raise exception 'the log names no newest settlement: %', (select string_agg(k, ',') from jsonb_object_keys(got) k); end if;
  if (got -> 'newestSettlement' ->> 'ends_at')::timestamptz is distinct from (select max(s.ends_at) from settlements s join ledger l on l.settlement = s.id where l.account = dan) then
    raise exception 'the log''s newest settlement is not the caller''s own: %', got -> 'newestSettlement';
  end if;
  if n > 300 then raise exception 'log_page read % rows of ledger and wallet_events for a page of 20 lines', n; end if;
end $$;

-- One character asked for by id does not read the staff's roster: characters_public takes its office from staff_offices_all, for behind staff_office_now's barrier the join reads every persona.
do $$
declare was bigint; n bigint; one uuid; got text; fay uuid := tests.account('oc-fay');
begin
  set local session_replication_role = replica; -- a player runs few characters
  insert into characters (owner, name, name_key, name_look, debuted_at) select fay, 'Oc filler ' || g, 'oc filler ' || g, 'oc filler ' || g, now() from generate_series(1, 5000) g;
  set local session_replication_role = origin;
  insert into characters (name, staff, staff_kind, debuted_at) select 'Oc persona ' || translate(g::text, '0123456789', 'abcdefghij'), 'oc-' || g, 'persona', now() from generate_series(1, 100) g;
  analyze characters;
  select c.id into one from characters c where c.staff = 'oc-50';
  was := pg_temp.read_of('characters');
  select p.office into got from characters_public p where p.id = one;
  n := pg_temp.read_of('characters') - was;
  if got is distinct from 'member' then raise exception 'characters_public gives the persona no office: %', got; end if;
  if n > 10 then raise exception 'characters_public read % rows of characters for one persona', n; end if;
end $$;
