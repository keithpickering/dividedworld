-- 0695 (docs/plans/2026-12-27-log-page-reads-plan.md, Task 3), beside the plan's acceptance file: who may call the paged read, and what log_keys names a line by. A wallet row's, a card_ledger row's and a granted gear's
-- ids are counters the whole instance shares, so their keys carry no ref ("A response never proves a private fact"); every other key keeps its ref, and the only numbers among them are settlement ids. The pages still hold those
-- lines, several of one instant together.

select tests.unbecome();

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The grants: authenticated and no other. `public` is asked of the ACL itself, where grantee 0 is it.
do $$
declare f text; r text;
begin
  foreach f in array array['log_page(timestamp with time zone,integer)', 'log_keys(timestamp with time zone,integer)', 'log_reached(uuid[])'] loop
    perform pg_temp.expect(has_function_privilege('authenticated', f, 'execute'), 'authenticated cannot call ' || f);
    foreach r in array array['anon', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' can call ' || f);
    end loop;
    perform pg_temp.expect(not exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = f::regprocedure and a.grantee = 0), 'public can call ' || f);
  end loop;
end $$;

create temp table keys (what text, ref text, at timestamptz);
create temp table pages (page integer, doc jsonb);
grant all on keys, pages to authenticated;

do $$
declare
  ann uuid := tests.account('nr-ann'); bea uuid := tests.account('nr-bea');
  a uuid := tests.character(ann, 'Nr Ann', 'alpha', now() - interval '90 days'); b uuid := tests.character(bea, 'Nr Bea', 'alpha', now() - interval '90 days');
  th uuid := tests.thread('Nr thread'); one timestamptz := now() - interval '3 days'; older timestamptz := now() - interval '9 days'; p uuid; k uuid; s bigint;
  before timestamptz; d jsonb; i integer := 0;
begin
  p := tests.post(a, th, 'Mine.', older);
  -- Older, one line each of sources whose keys keep a ref.
  k := tests.act(b, 'card', th, '{"card": "sweetie"}', p, older);
  insert into effect_state (play, state, saved_by, saved_at) values (k, '{}', a, older + interval '1 hour');
  insert into random_events (account, character, at, outcome, line, line_text) values (ann, a, older + interval '2 hours', 'line', 'nr-line', 'A line.');
  insert into settlements (starts_at, ends_at, season, applied_at) values (older, older + interval '3 hours', (select min(id) from seasons), older + interval '3 hours') returning id into s;
  insert into ledger (settlement, account, character, reason, amount) values (s, ann, a, 'nr.pay', 1);
  insert into scored_as (settlement, character, class_key, play) values (s, a, 'alpha', k);
  insert into gear_kinds (key, rarity) values ('nr-hat', 'common'), ('nr-cap', 'common');
  insert into gear_ledger (account, gear, kind, act, at) values (ann, 'nr-hat', 'given', k, older + interval '4 hours');
  -- One instant: three wallet rows, two card rows and three granted gear lines (the first of them two rows).
  insert into wallets (account, balance) values (ann, 100) on conflict (account) do update set balance = 100;
  insert into wallet_events (account, kind, change, balance_after, at) select ann, 'crowd', g, 100, one from generate_series(1, 3) g;
  insert into card_ledger (account, card, kind, price, at) values (ann, 'sweetie', 'bought', 1, one), (ann, 'splat', 'bought', 2, one);
  insert into gear_ledger (account, gear, kind, at) values (ann, 'nr-hat', 'granted', one), (ann, 'nr-hat', 'granted', one), (ann, 'nr-cap', 'granted', one);
  insert into gear_ledger (account, gear, kind, through, at) values (ann, 'nr-hat', 'granted', a, one);

  perform tests.become(ann);
  insert into keys select * from log_keys(null, 200);
  loop
    d := log_page(before, 2);
    insert into pages values (i, d);
    before := d ->> 'before'; i := i + 1;
    exit when before is null;
    if i > 20 then raise exception 'the walk does not end'; end if;
  end loop;
  perform tests.unbecome();
end $$;

-- The refs: none for a wallet row, a card row or a granted gear; all there for the rest, numbers only where they are settlement ids.
do $$
declare bad text;
begin
  perform pg_temp.expect((select count(*) from keys where what = 'wallet') = 3 and (select count(*) from keys where what = 'cards') = 2, 'the wallet and card lines are not all named');
  select string_agg(what || '=' || ref, ', ') into bad from keys where what in ('wallet', 'cards') and ref is not null;
  perform pg_temp.expect(bad is null, 'a shared counter is a ref: ' || bad);
  perform pg_temp.expect((select count(*) from keys where what = 'cosmetics' and ref is null) = 3, 'the three granted gear lines do not have null refs: ' || (select string_agg(coalesce(ref, 'null'), ',') from keys where what = 'cosmetics'));
  perform pg_temp.expect((select count(*) from keys where what = 'cosmetics' and ref is not null) = 2, 'the random event and the given gear lost their refs');
  perform pg_temp.expect((select count(distinct what) from keys where what in ('ledger', 'scoredAs', 'playsOnMine', 'saves')) = 4, 'a source with a ref is missing');
  select string_agg(what || '=' || coalesce(ref, 'null'), ', ') into bad from keys
   where what not in ('wallet', 'cards', 'cosmetics') and ref is null
      or what in ('ledger', 'scoredAs') and ref !~ '^[0-9]+$'
      or what not in ('ledger', 'scoredAs') and ref !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
  perform pg_temp.expect(bad is null, 'refs that are wrong: ' || bad);
end $$;

-- The pages, at most two lines each: the instant's eight lines are one page, and every line is on one page.
do $$
declare
  got jsonb := (select jsonb_build_object(
    'wallet', sum(jsonb_array_length(doc -> 'sources' -> 'wallet')), 'cards', sum(jsonb_array_length(doc -> 'sources' -> 'cards')),
    'cosmetics', sum(jsonb_array_length(doc -> 'sources' -> 'cosmetics')), 'ledger', sum(jsonb_array_length(doc -> 'sources' -> 'ledger')),
    'playsOnMine', sum(jsonb_array_length(doc -> 'sources' -> 'playsOnMine')), 'saves', sum(jsonb_array_length(doc -> 'sources' -> 'saves')),
    'scoredAs', sum(jsonb_array_length(doc -> 'scoredAs'))) from pages);
  first jsonb := (select doc -> 'sources' from pages where page = 0);
  want jsonb := '{"wallet": 3, "cards": 2, "cosmetics": 5, "ledger": 1, "playsOnMine": 1, "saves": 1, "scoredAs": 1}';
begin
  perform pg_temp.expect(got = want, format('the pages hold %s, not %s', got, want));
  perform pg_temp.expect(jsonb_array_length(first -> 'wallet') = 3 and jsonb_array_length(first -> 'cards') = 2 and jsonb_array_length(first -> 'cosmetics') = 3, 'the first page is not the whole instant: ' || first::text);
  perform pg_temp.expect((select sum((c ->> 'copies')::int) from jsonb_array_elements(first -> 'cosmetics') c) = 4, 'the granted gears are not counted');
end $$;
