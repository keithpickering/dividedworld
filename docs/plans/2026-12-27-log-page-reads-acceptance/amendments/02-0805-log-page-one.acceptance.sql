-- Acceptance: one log_page (docs/plans/2026-12-27-log-page-reads-plan.md, Task 4). The old read is gone and the new one's in_most is 200 by default.

select tests.unbecome();

do $$
declare
  ann uuid := tests.account('lo-ann'); bob uuid := tests.account('lo-bob');
  a1 uuid := tests.character(ann, 'Lo Ann', 'alpha', '2025-01-01Z'); b1 uuid := tests.character(bob, 'Lo Bob', 'alpha', '2025-01-01Z');
  t uuid := tests.thread('Lo thread');
  p uuid; s bigint; n integer; code text; one jsonb; two jsonb; three jsonb;
begin
  select count(*) into n from pg_proc f where f.pronamespace = 'public'::regnamespace and f.proname = 'log_page';
  if n <> 1 then raise exception 'there are % functions named log_page, not one', n; end if;

  p := tests.post(a1, t, 'Ann.', '2026-03-01 00:01Z');
  perform tests.act(b1, 'card', t, '{"card": "sweetie"}', p, '2026-03-01 00:02Z');
  insert into settlements (starts_at, ends_at, season, applied_at) values ('2026-03-01 00:03Z', '2026-03-01 00:04Z', (select min(id) from seasons), '2026-03-01 00:04Z') returning id into s;
  insert into ledger (settlement, account, character, reason, amount) values (s, ann, a1, 'alpha.one', 5);
  -- More than 200 lines, so that the default is seen to be 200.
  insert into wallet_events (account, settlement, kind, change, balance_after, ref, at)
    select ann, null, 'grant', 1, 100, gen_random_uuid(), timestamptz '2026-03-02Z' + i * interval '1 second' from generate_series(1, 205) i;

  perform tests.become(ann);
  one := log_page(null);
  two := log_page(null, 200);
  three := log_page(in_before => null);
  perform tests.unbecome();
  if not (one ? 'before' and one ? 'newestSettlement') then raise exception 'log_page(null) answers without before or newestSettlement'; end if;
  if one is distinct from two then raise exception 'log_page(null) and log_page(null, 200) answer differently'; end if;
  if one is distinct from three then raise exception 'log_page(null) and log_page(in_before => null) answer differently'; end if;
  if jsonb_array_length(one -> 'sources' -> 'wallet') <> 200 or one ->> 'before' is null then
    raise exception 'by default a page holds 200 lines and says there are older: % wallet rows, before %', jsonb_array_length(one -> 'sources' -> 'wallet'), one ->> 'before';
  end if;

  code := null;
  perform tests.become_anon();
  begin
    perform log_page(null);
    code := 'answered';
  exception when others then
    code := sqlstate;
  end;
  perform tests.unbecome();
  if code is distinct from '42501' then raise exception 'a visitor calling log_page is refused with 42501, not %', code; end if;
end $$;
