-- 0790_log_page_one.sql: one log_page, which answers a browser tab from before the release that holds 0695, and what only the read before it used is gone.
--
-- 1. The call such a tab makes, `log_page` with `in_before` alone by name, as PostgREST makes it: at the head and at a cursor it is the document the call with `in_most` gives, so each page joins to the one before it.
-- 2. The function made again keeps 0695's grants (authenticated alone) and the settings 0690 gave it.
-- 3. my_gives and my_cosmetic_log are gone, no function, view or policy names either, and what log_page calls is still there.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- ---- 1. a tab from before the release ----
do $$
declare ann uuid := tests.account('lpo-ann'); one jsonb; two jsonb; cur timestamptz; seen integer := 0; pages integer := 0;
begin
  insert into wallet_events (account, settlement, kind, change, balance_after, ref, at)
    select ann, null, 'grant', 1, 100, gen_random_uuid(), timestamptz '2026-03-02Z' + i * interval '1 second' from generate_series(1, 450) i;
  perform tests.become(ann);
  loop
    one := log_page(in_before => cur); two := log_page(in_before => cur, in_most => 200);
    perform pg_temp.expect(one = two, format('from %s, the call with in_before alone answers what the call with in_most answers', coalesce(cur::text, 'the head')));
    seen := seen + jsonb_array_length(one -> 'sources' -> 'wallet'); pages := pages + 1;
    cur := (one ->> 'before')::timestamptz;
    exit when cur is null or pages > 5;
  end loop;
  perform tests.unbecome();
  perform pg_temp.expect(pages = 3 and seen = 450, format('its pages hold every line once: %s lines on %s pages', seen, pages));
end $$;

-- ---- 2. the grants and the settings ----
do $$
declare f regprocedure := 'public.log_page(timestamptz, integer)';
begin
  perform pg_temp.expect(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') and not has_function_privilege('service_role', f, 'execute'), 'log_page is granted to authenticated alone');
  perform pg_temp.expect((select not p.prosecdef and p.provolatile = 's' and p.pronargdefaults = 1 and p.proconfig @> array['search_path=public, pg_temp', 'plan_cache_mode=force_generic_plan', 'jit=off'] from pg_proc p where p.oid = f),
    'log_page runs as its caller, stable, with one default and its search_path, plan and jit settings');
end $$;

-- ---- 3. what only the old read used ----
do $$
declare named text;
begin
  perform pg_temp.expect(to_regclass('public.my_gives') is null and to_regclass('public.my_cosmetic_log') is null, 'my_gives and my_cosmetic_log are gone');
  select string_agg(x.what, ', ' order by x.what) into named from (
    select 'function ' || p.proname as what, coalesce(p.prosrc, '') || coalesce(pg_get_function_sqlbody(p.oid), '') as text from pg_proc p where p.pronamespace = 'public'::regnamespace
    union all select 'view ' || v.viewname, v.definition from pg_views v where v.schemaname = 'public'
    union all select 'policy ' || o.tablename || '.' || o.policyname, concat_ws(' ', o.qual, o.with_check) from pg_policies o where o.schemaname = 'public') x
   where x.text ~ '\m(my_gives|my_cosmetic_log)\M';
  perform pg_temp.expect(named is null, 'these name a view that is gone: ' || coalesce(named, ''));
  perform pg_temp.expect(to_regprocedure('public.cosmetic_log_rows(timestamptz, integer)') is not null and exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'my_trade_log_rows'), 'what log_page calls is there');
end $$;
