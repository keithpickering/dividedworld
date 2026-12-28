-- Acceptance: the staff's post counts cost little more when the season holds more posts (docs/plans/2026-12-28-post-counts-plan.md, Task 1).
--
-- Each of site_activity, digest_boards and handoff_facts is measured over the same fixture with 1,000 posts and then with 5,000, none hidden, written in time order,
-- spread evenly over the same 20 threads and the same 10 days. Pages are the shared hit and read blocks of the explained second call. Each may read at most 800 pages
-- more at 5,000 posts than at 1,000.

set local jit = off;

create function pg_temp.pages(stmt text) returns bigint language plpgsql as $$
declare j json;
begin
  execute stmt;
  execute 'explain (analyze, buffers, format json) ' || stmt into j;
  return (j -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
end $$;

do $$
declare
  today timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  first_at timestamptz;
  acct uuid;
  author uuid;
  made uuid;
  board uuid;
  in_threads uuid[] := '{}';
  season bigint;
  site_call text;
  digest_call text;
  facts_call text;
  sizes integer[] := array[1000, 5000];
  n integer;
  round integer;
  site bigint[] := '{}';
  digest bigint[] := '{}';
  facts bigint[] := '{}';
  counted integer;
  said text := '';
begin
  first_at := today - interval '11 days';
  update seasons set starts_at = first_at - interval '1 day' where ends_at is null returning id into season;
  acct := tests.account('pc-cost');
  author := tests.character(acct, 'Pc Cost');
  for b in 1..4 loop
    insert into boards (slug, name) values ('pc-cost-' || b, 'Pc Cost ' || b) returning id into board;
    for t in 1..5 loop
      insert into threads (board, title) values (board, 'Pc cost ' || b || ' ' || t) returning id into made;
      in_threads := in_threads || made;
    end loop;
  end loop;
  site_call := format('select site_activity(%L, %L, %L)', first_at, today, first_at);
  digest_call := format('select digest_boards(%L, %L)', today - interval '1 day', today);
  facts_call := format('select handoff_facts(%s)', season);

  for round in 1..2 loop
    n := sizes[round];
    -- Each size is planted, measured and taken back, so both are the same fixture but for the number of posts.
    begin
      alter table acts disable trigger user;
      insert into acts (character, kind, thread, seq, payload, created_at)
      select author, 'post', in_threads[g % 20 + 1], g / 20 + 1, jsonb_build_object('body', 'Post ' || g), first_at + g * (interval '10 days' / n)
      from generate_series(0, n - 1) g
      order by g;
      alter table acts enable trigger user;
      analyze acts;
      analyze threads;
      analyze boards;
      analyze conduct_decisions;

      execute site_call into strict said;
      if (said::jsonb ->> 'posts')::integer is distinct from n then raise exception 'site_activity does not count the % planted posts: %', n, said; end if;
      execute digest_call into strict said;
      select sum((e ->> 'posts')::integer) into counted from jsonb_array_elements(said::jsonb -> 'list') e;
      if counted is distinct from n then raise exception 'digest_boards does not count the % planted posts: %', n, said; end if;
      execute facts_call into strict said;
      select sum((e ->> 'posts')::integer) into counted from jsonb_array_elements(said::jsonb -> 'busiest') e;
      if counted is distinct from n then raise exception 'handoff_facts does not count the % planted posts: %', n, said; end if;

      site[round] := pg_temp.pages(site_call);
      digest[round] := pg_temp.pages(digest_call);
      facts[round] := pg_temp.pages(facts_call);
      raise exception using errcode = 'PC001', message = 'take the posts back';
    exception when sqlstate 'PC001' then
      null;
    end;
  end loop;

  said := '';
  if site[2] - site[1] > 800 then said := said || format(' site_activity reads %s pages at 1,000 posts and %s at 5,000.', site[1], site[2]); end if;
  if digest[2] - digest[1] > 800 then said := said || format(' digest_boards reads %s pages at 1,000 posts and %s at 5,000.', digest[1], digest[2]); end if;
  if facts[2] - facts[1] > 800 then said := said || format(' handoff_facts reads %s pages at 1,000 posts and %s at 5,000.', facts[1], facts[2]); end if;
  if said <> '' then raise exception '4,000 more posts may cost at most 800 pages more:%', said; end if;
end $$;
