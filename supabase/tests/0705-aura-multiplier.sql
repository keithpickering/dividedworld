-- The builder's own tests for supabase/migrations/0705_aura_multiplier.sql (docs/plans/2026-12-27-aura-multiplier-plan.md, Task 4), beside the two acceptance files: a call that sends no multiplier, boot() at a due and
-- unapplied settlement, two missed windows applied one after the other, the columns' checks, every read that hands a row's multiplier on, and the count's plan.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.says(got anycompatible, want anycompatible, what text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception '%: expected %, got %', what, coalesce(want::text, 'null'), coalesce(got::text, 'null'); end if;
end $$;
create function pg_temp.columns_of(ws timestamptz) returns text language sql as $$
  select coalesce(trim_scale(s.multiplier)::text, 'null') || ' then ' || coalesce(trim_scale(s.next_multiplier)::text, 'null') from settlements s where s.starts_at = ws
$$;
-- Everything a settlement writes, as one value.
create function pg_temp.books() returns text language sql as $$
  select concat_ws(' ', (select count(*) from settlements), (select count(*) from ledger), (select count(*) from ledger_shares), (select count(*) from wallets), (select coalesce(sum(balance), 0) from wallets),
    (select count(*) from wallet_events), (select count(*) from paid_votes), (select count(*) from crowd_paid), (select count(*) from settlement_class_totals), (select count(*) from tallied_lines), (select count(*) from broadcasts_due))
$$;

-- ---- A call with no multiplier: applied where 1 or none is in force, refused where another is, and nothing written; the columns' checks; boot at a due window; two missed windows. ----
do $$
declare
  a uuid := tests.account('am4-a'); mask uuid; t uuid := tests.thread('Am4');
  old timestamptz := '2001-01-01 00:00:00+00';
  day interval := interval '1 day';
  base timestamptz := date_trunc('hour', now()) - interval '3 days';
  entry jsonb; before text; why text; said jsonb; x jsonb; i integer; posts uuid[] := '{}';
begin
  mask := tests.character(a, 'Am4 Ay', 'alpha', old);
  entry := jsonb_build_array(jsonb_build_object('character', mask, 'player', a, 'amount', 100, 'reason', 'alpha.cheered'));
  update settings set value = '{"unit": "month", "count": 1000}' where key = 'seasonLength';
  update settings set value = '{"unit": "day", "count": 1}' where key = 'settlementLength';
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');

  -- boot, before any settlement: 1, and no window the last one opened.
  perform tests.become(a); said := boot(); perform tests.unbecome();
  perform pg_temp.says((said ->> 'auraMultiplier')::numeric, 1, 'boot before any settlement');
  perform pg_temp.says(said ->> 'auraMultiplierUntil', null, 'auraMultiplierUntil before any settlement');

  -- The first window, with the 8-argument call as the deployed settle makes it, named: applied, records none, sets 2 from ten posts.
  for i in 1..10 loop posts := posts || tests.post(mask, t, 'Before ' || i, base - interval '1 hour' + i * interval '1 second'); end loop;
  perform claim_settlement_window(base - day, base);
  why := pg_temp.err(format('select apply_settlement(window_start => %L, window_end => %L, entries => %L, class_totals => ''{}'', paid => ''[]'', shares => ''[]'', crowd => ''[]'', tallied => ''[]'')', base - day, base, entry));
  perform pg_temp.says(why, null, 'the old call of a claimed window, with 1 in force');
  perform pg_temp.says(pg_temp.columns_of(base - day), 'null then 2', 'the first window');

  -- 2 is in force: the old call is refused with 22023 and words an admin can act on, and nothing at all is written.
  before := pg_temp.books();
  why := pg_temp.err(format('select apply_settlement(window_start => %L, window_end => %L, entries => %L, crowd => %L)', base, base + day, entry, '[]'));
  perform pg_temp.says(why, '22023 this window counts at 2 and the call sends no multiplier: the settle function is older than the database, and the next run of the new one settles it', 'the old call with 2 in force');
  perform pg_temp.says(pg_temp.books(), before, 'a refused call wrote something');

  -- boot while the next settlement is due and unapplied: the old window's figure, until a time already past, while nextSettlementAt names the window after.
  perform tests.become(a); said := boot(); perform tests.unbecome();
  perform pg_temp.says((said ->> 'auraMultiplier')::numeric, 2, 'boot at a due window');
  perform pg_temp.says((said ->> 'auraMultiplierUntil')::timestamptz, base + day, 'auraMultiplierUntil');
  if not (said ->> 'auraMultiplierUntil')::timestamptz < now() then raise exception 'auraMultiplierUntil is not past: %', said; end if;
  if not (said ->> 'nextSettlementAt')::timestamptz > now() then raise exception 'nextSettlementAt is not ahead: %', said; end if;

  -- Two missed windows, one after the other. In the second's own week before its end there are also posts made after the first's end, which the first did not count.
  for i in 1..20 loop perform tests.post(mask, t, 'Between ' || i, base + interval '1 hour' + i * interval '1 second'); end loop;
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L, multiplier => 2)', base, base + day, entry));
  perform pg_temp.says(why, null, 'the second window');
  -- 30 posts and no reactions: 4, held at 3.
  perform pg_temp.says(pg_temp.columns_of(base), '2 then 3', 'the second window counts by the first, and sets from its own week');
  perform pg_temp.says(pg_temp.columns_of(base - day), 'null then 2', 'the first is as it was');
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L, multiplier => 3)', base + day, base + 2 * day, entry));
  perform pg_temp.says(why, null, 'the third window');
  perform pg_temp.says(pg_temp.columns_of(base + day), '3 then 3', 'the third');

  -- A repeat of either changes neither column, whatever it sends.
  before := pg_temp.books();
  foreach why in array array['multiplier => 2', 'multiplier => 1', 'class_totals => ''{}'''] loop
    execute format('select apply_settlement(%L, %L, ''[]'', %s)', base, base + day, why) into x;
    perform pg_temp.says(x ->> 'reason', 'already settled', 'a repeat with ' || why);
  end loop;
  perform pg_temp.says(pg_temp.books(), before, 'a repeat wrote something');
  perform pg_temp.says(pg_temp.columns_of(base) || ', ' || pg_temp.columns_of(base + day), '2 then 3, 3 then 3', 'a repeat changed a column');

  -- The columns refuse 0 and a negative.
  foreach why in array array['multiplier, next_multiplier) values (0, 1', 'multiplier, next_multiplier) values (-1, 1', 'multiplier, next_multiplier) values (1, 0', 'multiplier, next_multiplier) values (1, -0.5'] loop
    why := pg_temp.err('insert into settlements (starts_at, ends_at, season, ' || replace(why, ') values (', ') values (''1999-01-01'', ''1999-01-02'', 1, ') || ')');
    if why is null or why not like '23514 %' then raise exception 'a multiplier of 0 or less was taken: %', why; end if;
  end loop;

  -- A season's first window: the last settlement ended where a season starts, so no window of its opening is due to close at a known time.
  update seasons set ends_at = base + 2 * day where ends_at is null;
  insert into seasons (number, starts_at) values (2, base + 2 * day);
  perform tests.become(a); said := boot(); perform tests.unbecome();
  perform pg_temp.says(said ->> 'auraMultiplierUntil', null, 'auraMultiplierUntil in a season''s first window');
end $$;

-- ---- Every read hands a row's multiplier on: my_ledger, both log_page's; null for a settlement from before this. ----
do $$
declare
  a uuid := tests.account('am4-rd'); mask uuid; s1 bigint; s2 bigint; x text; doc jsonb; got text;
  d1 timestamptz := '2000-03-01 00:00:00+00'; day interval := interval '1 day';
begin
  mask := tests.character(a, 'Am4 Reader', 'alpha', '2000-01-01');
  insert into settlements (starts_at, ends_at, season, multiplier, next_multiplier) values (d1, d1 + day, 1, 1.5, 1) returning id into s1;
  insert into settlements (starts_at, ends_at, season) values (d1 + day, d1 + 2 * day, 1) returning id into s2;
  insert into ledger (settlement, account, character, reason, amount) values (s1, a, mask, 'alpha.cheered', 200), (s2, a, mask, 'alpha.cheered', 100);
  perform tests.become(a);
  select string_agg(coalesce(trim_scale(l.multiplier)::text, 'null'), ',' order by l.settlement) into x from my_ledger l;
  perform pg_temp.says(x, '1.5,null', 'my_ledger');
  foreach got in array array['select log_page(null)', 'select log_page(null, 200)'] loop
    execute got into doc;
    select string_agg(coalesce(trim_scale((r ->> 'multiplier')::numeric)::text, 'null'), ',' order by (r ->> 'settlement')::bigint) into x
    from jsonb_array_elements(doc -> 'sources' -> 'ledger') r;
    perform pg_temp.says(x, '1.5,null', got);
    if exists (select 1 from jsonb_array_elements(doc -> 'sources' -> 'ledger') r where not r ? 'multiplier') then raise exception '%: a row has no multiplier key', got; end if;
  end loop;
  perform tests.unbecome();
end $$;

-- ---- The count is found by index: the week's posts and spins by their indexes by time, their reactions by reactions_window, and never a pass over acts or reactions. ----
do $$
declare
  mask uuid; who uuid; other uuid; t uuid := tests.thread('Am4 Plan'); old timestamptz := '2001-01-01 00:00:00+00';
  at timestamptz := '2040-06-10 00:00:00+00'; seq_before bigint; posts_before bigint; spins_before bigint; window_before bigint; got numeric;
begin
  delete from settings where key = 'auraMultiplier';
  insert into settings (key, value) values ('auraMultiplier', '{"reactionsPerPost": 4, "days": 7, "typicalPosts": 10, "least": 0.25, "most": 3}');
  mask := tests.character(tests.account('am4-plan'), 'Am4 Poster', 'alpha', old);
  who := tests.account('am4-plan-r'); other := tests.character(who, 'Am4 Reader Two', 'alpha', old);
  -- A long history of posts and spins before the week, each with a reaction, and a week that is a small part of it.
  insert into acts (character, kind, thread, payload, created_at)
  select mask, 'post', t, jsonb_build_object('body', 'Old ' || i), at - interval '400 days' + i * interval '1 minute' from generate_series(1, 4000) i;
  insert into acts (character, kind, thread, payload, target_act_id, created_at)
  select mask, 'spin', t, '{"title": "Old"}', a.id, a.created_at + interval '1 second' from acts a where a.thread = t and a.kind = 'post' order by a.created_at limit 1000;
  insert into acts (character, kind, thread, payload, created_at)
  select mask, 'post', t, jsonb_build_object('body', 'New ' || i), at - interval '1 day' + i * interval '1 second' from generate_series(1, 50) i;
  insert into acts (character, kind, thread, payload, target_act_id, created_at)
  select mask, 'spin', t, '{"title": "New"}', a.id, a.created_at + interval '1 hour' from acts a where a.thread = t and a.kind = 'post' and a.created_at >= at - interval '1 day' order by a.created_at limit 10;
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
  select a.id, other, who, 'up', 1, a.created_at + interval '1 second' from acts a where a.thread = t;
  analyze acts; analyze reactions; analyze characters; analyze post_veils;

  select sum(seq_scan) into seq_before from pg_stat_xact_all_tables where relname in ('acts', 'reactions');
  posts_before := pg_stat_get_xact_numscans('acts_posts_by_time'::regclass);
  spins_before := pg_stat_get_xact_numscans('acts_spins_by_time'::regclass);
  window_before := pg_stat_get_xact_numscans('reactions_window'::regclass);
  got := settlement_multiplier(at);
  -- 60 posts and spins with a reaction each: 4 * 70 / (60 + 40) = 2.8.
  perform pg_temp.says(got, 2.8, 'the count over the fixture');
  perform pg_temp.says((select sum(seq_scan) from pg_stat_xact_all_tables where relname in ('acts', 'reactions'))::bigint, seq_before, 'sequential scans of acts and reactions');
  if pg_stat_get_xact_numscans('acts_posts_by_time'::regclass) <= posts_before then raise exception 'the posts were not read by acts_posts_by_time'; end if;
  if pg_stat_get_xact_numscans('acts_spins_by_time'::regclass) <= spins_before then raise exception 'the spins were not read by acts_spins_by_time'; end if;
  if pg_stat_get_xact_numscans('reactions_window'::regclass) <= window_before then raise exception 'the reactions were not read by reactions_window'; end if;
end $$;
