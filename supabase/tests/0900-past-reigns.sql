-- A lost belt looks lost (0900_past_reigns.sql), beside the plan's acceptance files: what a busy belt costs, the plan of the probe that ends a reign, awards taken back that
-- the probe steps over, and the saved choice the migration leaves as it is. The kinds are this file's own (pc-...).

select tests.unbecome();
insert into settings (key, value) values ('cosmetics', '{"gear": {"wornMost": 3, "reach": 0.4}, "trophies": {"shownMost": 3}, "events": {"windowMinutes": 15, "dayMost": 4, "outcomes": {"line": 70, "gear": 20, "card": 10}, "gearRarity": {"common": 80}, "cardRarity": {"common": 80}}}')
  on conflict (key) do update set value = excluded.value;
insert into trophy_kinds (key, name, line, belt) values ('pc-belt', 'Busy Belt', 'One at a time.', true), ('pc-taken', 'Taken Belt', null, true), ('pc-kept', 'Kept Belt', null, true), ('pc-pet', 'Pet', null, false);

create function pg_temp.calls(f text) returns bigint language sql as $$
  select coalesce(sum(pg_stat_get_xact_function_calls(p.oid)), 0)::bigint from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f
$$;

-- The blocks a statement touches, and the time it took. The function's own reads are counted in its caller's.
create function pg_temp.cost(stmt text, out buffers bigint, out ms numeric) language plpgsql as $$
declare j json;
begin
  execute 'explain (analyze, buffers, format json) ' || stmt into j;
  buffers := (j -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
  ms := (j -> 0 ->> 'Execution Time')::numeric;
end $$;

do $$
declare
  ann uuid := tests.account('pc-ann'); bob uuid := tests.account('pc-bob'); cam uuid := tests.account('pc-cam'); boss uuid := tests.account('pc-boss');
  a uuid := tests.character(ann, 'Pc Ann'); b uuid := tests.character(bob, 'Pc Bob'); c uuid := tests.character(cam, 'Pc Cam');
  start timestamptz := '2025-01-01T00:00:00Z';
  reigns bigint; items bigint; ends bigint; spent record; first uuid; kept uuid; lost uuid; pet uuid; at_c timestamptz; got jsonb; said text;
  body text; ln record; plan text := '';
begin
  insert into admins (account) values (boss);
  insert into character_profiles (character) values (a), (b), (c);

  -- A belt given 6,000 times, every 20th to Ann (300 reigns, each over but the last), and 500 trophies of Ann's that are no belt.
  insert into trophy_awards (trophy, character, by, at) select 'pc-belt', case when n % 20 = 0 then a else b end, 'admin', start + n * interval '1 minute' from generate_series(1, 6000) n;
  insert into trophy_awards (trophy, character, by, at) select 'pc-pet', case when n <= 500 then a else b end, 'admin', start + n * interval '1 second' from generate_series(1, 20000) n;
  -- A belt where Ann's award is followed by 200 taken back and then one to Cam, and after Cam's, 200 more taken back.
  insert into trophy_awards (trophy, character, by, at) values ('pc-taken', a, 'admin', start) returning id into first;
  insert into trophy_awards (trophy, character, by, at) select 'pc-taken', b, 'admin', start + n * interval '1 minute' from generate_series(1, 200) n;
  insert into trophy_awards (trophy, character, by, at) values ('pc-taken', c, 'admin', start + interval '201 minutes') returning at into at_c;
  insert into trophy_awards (trophy, character, by, at) select 'pc-taken', b, 'admin', start + n * interval '1 minute' from generate_series(202, 401) n;
  insert into trophy_reversals (award, by) select id, boss from trophy_awards where trophy = 'pc-taken' and character = b;
  analyze trophy_awards, trophy_reversals, trophy_kinds, trophies_shown;

  -- The probe is the kind's awards in time order from this award on: an index condition, no sort and no filtering of the whole belt.
  if to_regprocedure('public.reign_end(public.trophy_awards)') is null then raise exception 'there is no reign_end'; end if;
  select substring(p.prosrc from 'return \((.*)\);\s*end') into body from pg_proc p where p.oid = 'public.reign_end(public.trophy_awards)'::regprocedure;
  if body is null then raise exception 'reign_end''s statement cannot be read from its definition'; end if;
  body := replace(replace(replace(body, 'a.trophy', '$1'), 'a.at', '$2'), 'a.id', '$3');
  execute 'prepare pc_probe(text, timestamptz, uuid) as ' || body;
  set local plan_cache_mode = force_generic_plan;
  for ln in execute format('explain (costs off) execute pc_probe(''pc-belt'', %L, %L)', start, first) loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
  set local plan_cache_mode = auto;
  deallocate pc_probe;
  if plan !~ 'Index (Only )?Scan (Backward )?using trophy_awards_by_trophy' or plan !~ 'Index Cond: [^\n]*ROW\(at, id\) > ROW' or plan ~ 'Sort|Seq Scan on trophy_awards' then
    raise exception 'a reign''s end is one probe of trophy_awards_by_trophy from the award on:%', plan;
  end if;

  -- The shelf of a character with 300 reigns: one probe for each, none for a trophy that is no belt, and no award's whole answer built to find that it is over.
  perform trophy_shelf(a);
  items := pg_temp.calls('trophy_item');
  ends := pg_temp.calls('reign_end');
  spent := pg_temp.cost(format('select trophy_shelf(%L)', a));
  select count(*) into reigns from trophy_awards x join trophy_kinds k on k.key = x.trophy and k.belt where x.character = a;
  got := trophy_shelf(a);
  if jsonb_array_length(got) <> 1 then raise exception 'setup: Ann holds the busy belt and nothing else: %', got; end if;
  -- Two calls since `items` and `ends` were read: the timed one and `got`'s. Each builds the held belt's answer (one trophy_item, which asks reign_end once more).
  if pg_temp.calls('trophy_item') - items <> 2 then raise exception 'the shelf builds % answers in two reads of one held belt', pg_temp.calls('trophy_item') - items; end if;
  if pg_temp.calls('reign_end') - ends <> 2 * (reigns + 1) then raise exception 'two reads of % belt awards ask for a reign''s end % times', reigns, pg_temp.calls('reign_end') - ends; end if;
  if spent.buffers > 12 * reigns then raise exception 'the shelf of % reigns touches % blocks', reigns, spent.buffers; end if;

  -- Awards taken back are stepped over, however long the run: the reign ends at the next standing award, and has no end when none stands.
  select jsonb_build_object('first', reign_end(x), 'cam', (select reign_end(y) from trophy_awards y where y.trophy = 'pc-taken' and y.character = c)) into got from trophy_awards x where x.id = first;
  if (got ->> 'first')::timestamptz is distinct from at_c or got ->> 'cam' is not null then raise exception 'past 200 awards taken back: % (Cam''s award was at %)', got, at_c; end if;
  -- A trophy that is no belt ends nowhere, with 19,999 later awards of its kind.
  if (select reign_end(x) from trophy_awards x where x.trophy = 'pc-pet' order by x.at limit 1) is not null then raise exception 'a trophy that is no belt has a reign end'; end if;

  -- A choice saved before the belt was lost stays as it was saved: no read removes it, no place is taken by it, and the belt held is still shown after the choice.
  insert into trophy_awards (trophy, character, by, at) values ('pc-kept', c, 'admin', start) returning id into lost;
  insert into trophy_awards (trophy, character, by, at) values ('pc-pet', c, 'admin', start) returning id into pet;
  perform tests.become_service();
  perform show_trophies(cam, c, array[lost, pet]);
  perform tests.unbecome();
  insert into trophy_awards (trophy, character, by, at) values ('pc-kept', b, 'admin', start + interval '1 minute') returning id into kept;
  got := profile_projection(c) -> 'trophies';
  if (select string_agg(x ->> 'award', ',' order by n) from jsonb_array_elements(got) with ordinality t(x, n))
     is distinct from pet::text || ',' || (select x.id::text from trophy_awards x where x.trophy = 'pc-taken' and x.character = c) then
    raise exception 'the chosen pet, then the belt Cam holds, and no belt Cam lost: %', got;
  end if;
  if (select string_agg(s.award::text, ',' order by s.position) from trophies_shown s where s.character = c) is distinct from lost::text || ',' || pet::text then
    raise exception 'the saved choice of a lost belt is left as it was';
  end if;
end $$;
