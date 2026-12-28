-- kayfabb-sql: alone
-- This file holds wall-clock budgets, so it runs with nothing beside it (#1099).
-- post_quotes (supabase/migrations/0689_post_quotes.sql) at the length limit: a post of 20,000 characters that quotes a few hundred posts, written through post(), and its list asked on its own.
do $$
declare
  -- Nominal figures, scaled by tests.test_budget as 0393-forged-quotes-clock.sql does. REF_NOMINAL is its reference on the machine these were set on; each budget is several times what was measured there
  -- (the list about 30 ms; post() about 300 ms, most of it the quote verdict and the other work of a post of this size).
  REF_NOMINAL constant interval := interval '19.6 milliseconds';
  LIST_BUDGET constant interval := interval '200 milliseconds';
  POST_BUDGET constant interval := interval '1500 milliseconds';
  au uuid := tests.account('pqc-author');
  ch uuid := tests.character(au, 'Pqc Author');
  th uuid := tests.thread('Pqc clock');
  body text := '';
  quoted uuid[] := '{}';
  p uuid; got jsonb; listed uuid[]; live interval; t0 timestamptz; spent interval;
begin
  while length(body) < 20000 - 60 loop
    p := tests.post(ch, th, 'w');
    quoted := quoted || p;
    body := body || format('[quote=%s]w[/quote] ', p);
  end loop;
  if cardinality(quoted) < 300 or length(body) > setting('postMaxLength')::integer then raise exception 'clock: the case is wrong: % quotes, % characters', cardinality(quoted), length(body); end if;
  analyze acts;

  live := tests.test_budget(LIST_BUDGET, REF_NOMINAL);
  t0 := clock_timestamp(); listed := post_quotes_of(body, null, '{}', false); spent := clock_timestamp() - t0;
  raise notice 'clock, % quotes: post_quotes_of %, budget %', cardinality(quoted), spent, live;
  if listed is distinct from quoted then raise exception 'clock: the list is not the % posts quoted: %', cardinality(quoted), cardinality(listed); end if;
  if spent > live then raise exception 'clock: post_quotes_of took %, over the budget of % (nominal %)', spent, live, LIST_BUDGET; end if;

  live := tests.test_budget(POST_BUDGET, REF_NOMINAL);
  perform tests.become(au);
  t0 := clock_timestamp(); got := post(th, ch, body, null); spent := clock_timestamp() - t0;
  perform tests.unbecome();
  raise notice 'clock, % quotes: post() %, budget %', cardinality(quoted), spent, live;
  if (select count(*) from post_quotes q where q.act = (got ->> 'id')::uuid) is distinct from cardinality(quoted)::bigint then raise exception 'clock: the post was written without its list'; end if;
  if spent > live then raise exception 'clock: post() took %, over the budget of % (nominal %)', spent, live, POST_BUDGET; end if;
end $$;
