-- What a page costs a player does not grow with that player's own history (supabase/migrations/0880_own_reads_apart.sql). The caller's own reads are security barriers, so a page that joined one would read every row the caller
-- has: kind_plays the caller's reactions, thread_page the caller's ballots. Each names its ids instead. Dan has reacted 20,000 times and voted in 20,000 polls elsewhere; each page holds one post of the kind.
-- What is counted: the rows of the two tables read by one call, by scan or by index, from the transaction's own statistics.
create function pg_temp.read_of(rel text) returns bigint language sql volatile as $$
  select pg_stat_get_xact_tuples_returned(rel::regclass) + pg_stat_get_xact_tuples_fetched(rel::regclass)
    + (select coalesce(sum(pg_stat_get_xact_tuples_returned(i.indexrelid)), 0)::bigint from pg_index i where i.indrelid = rel::regclass)
$$;
do $$
declare
  dan uuid := tests.account('oc-dan'); eve uuid := tests.account('oc-eve');
  d uuid := tests.character(dan, 'Oc Dan', 'alpha', now() - interval '90 days'); e uuid := tests.character(eve, 'Oc Eve', 'alpha', now() - interval '90 days');
  t uuid := tests.thread('Oc thread'); p uuid := tests.post(e, t, 'A post with a poll and a play.'); ck text := (select key from card_kinds where play = 'cast' order by key limit 1);
  up text := (select key from reaction_kinds order by key limit 1); play uuid; poll uuid; was bigint; got jsonb; n bigint;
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
  set local session_replication_role = origin;
  analyze reactions; analyze poll_latest_ballots; analyze acts; analyze characters; analyze character_owners;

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
end $$;
