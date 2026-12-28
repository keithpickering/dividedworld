-- No player reads a counter the whole instance shares over rows that are private to an account (supabase/migrations/0697_shared_counters.sql, #2752). Two such ids of a player's own, taken before and after a settlement,
-- count the rows written for everyone between them ("A response never proves a private fact").
--
-- The check: every column of ours that `anon` or `authenticated` can select and that holds an identity or a sequence's number fails, unless pg_temp.allowed names it with its reason. It follows the number where it goes: a table's
-- own column, a column that references one, and a view's column that shows one, through any views between. An entry that nothing readable needs any more fails too, and a counter allowed as public
-- must be of a table whose policy shows a player every row.
-- What it cannot see: a number a function answers, one a view computes with (a cast, a sum, a coalesce, an array), or a union's column inside a subquery that the view both moves and renames. The two functions 0697 changed are held by
-- what they answer, below; log_keys answers such numbers too and is not granted (#2755 takes them out as it grants it).
--
-- The poisons, each applied and taken back in this file, so the check is driven red on every run: class_history.id granted (the issue's), the same to anon and to everyone, a whole table granted, a serial column's default,
-- a column that references a private counter, a view that shows one under another name, a view over that view, a union that shows one, a union inside a subquery, an allowed table whose rows
-- stop being public, one public to the service role alone, and an allowed column nothing shows.

create function pg_temp.allowed() returns table (what text, public_rows boolean, why text) language sql as $$
  values
    ('seasons.id', true, 'every season is public, and anyone can count them'),
    ('settlements.id', true, 'every settlement is public, and anyone can count them'),
    ('reviews_due.decision', false, 'the view answers an admin alone (is_admin), who reads every decision'),
    ('my_invites.id', false, 'the number the invites page sends back to reissue an invite: it counts the invites everyone made, never who made them; #2762 asks the owner whether it closes')
$$;

-- Every readable column that holds a counter, with the counter it holds.
create function pg_temp.counters_read() returns table (what text, counter text, counter_table oid) language sql as $$
  with recursive counters as materialized (
    select a.attrelid, a.attnum
    from pg_attribute a join pg_class c on c.oid = a.attrelid left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
      and (a.attidentity <> '' or pg_get_expr(d.adbin, d.adrelid) ~* 'nextval')
  ), marks as materialized (
    -- A view's stored query, read with its nesting: the view's own columns are at depth 2, those of a union's arms and of every other subquery deeper. A column read as it stands carries the table column it came from, or 0.
    select t.view, t.m[2]::integer as resno, t.m[3] as resname, t.m[4]::oid as from_table, t.m[5]::integer as from_column, t.depth
    from (
      select v.oid as view, x.m, sum(case x.m[1] when '{' then 1 when '}' then -1 else 0 end) over (partition by v.oid order by x.o) as depth
      from pg_class v join pg_rewrite r on r.ev_class = v.oid
      cross join lateral regexp_matches(r.ev_action::text, '(\\.|[{}]|:resno (\d+) :resname ((?:\\.|[^ \\])+) :ressortgroupref \d+ :resorigtbl (\d+) :resorigcol (\d+))', 'g') with ordinality x(m, o)
      where v.relnamespace = 'public'::regnamespace and v.relkind in ('v', 'm')
    ) t where t.m[2] is not null
  ), shown as materialized (
    -- A column of the view with no table column of its own (a union's, or one worked out) is taken to be any subquery's column in its place or of its name.
    select a.attrelid, a.attnum, f.from_table, f.from_column
    from marks top join pg_attribute a on a.attrelid = top.view and a.attnum = top.resno
    join marks f on f.view = top.view and f.from_table <> 0 and ((f.depth = 2 and f.resno = top.resno) or (top.from_table = 0 and f.depth > 2 and (f.resno = top.resno or f.resname = top.resname)))
    where top.depth = 2
    union
    select k.conrelid, x.mine, k.confrelid, x.theirs from pg_constraint k cross join lateral unnest(k.conkey, k.confkey) x(mine, theirs) where k.contype = 'f'
  ), holds as (
    select c.attrelid, c.attnum::integer, c.attrelid as root, c.attnum::integer as root_column from counters c
    union
    select s.attrelid, s.attnum::integer, h.root, h.root_column from shown s join holds h on h.attrelid = s.from_table and h.attnum = s.from_column
  )
  select distinct c.relname || '.' || a.attname, rc.relname || '.' || ra.attname, h.root
  from holds h
  join pg_class c on c.oid = h.attrelid join pg_attribute a on a.attrelid = h.attrelid and a.attnum = h.attnum
  join pg_class rc on rc.oid = h.root join pg_attribute ra on ra.attrelid = h.root and ra.attnum = h.root_column
  where has_column_privilege('authenticated', c.oid, a.attnum, 'select') or has_column_privilege('anon', c.oid, a.attnum, 'select')
$$;

create function pg_temp.problems() returns text[] language sql as $$
  with seen as materialized (select * from pg_temp.counters_read())
  select coalesce(array_agg(p order by p), '{}') from (
    select format('%s shows a player %s, a counter every account''s rows share', r.what, r.counter)
    from seen r where not exists (select 1 from pg_temp.allowed() a where a.what = r.what or (a.public_rows and a.what = r.counter))
    union all
    select format('%s is allowed and nothing a player reads holds it', a.what)
    from pg_temp.allowed() a where not exists (select 1 from seen r where a.what = r.what or (a.public_rows and a.what = r.counter))
    union all
    select format('%s is allowed as public and its table has no policy that shows a player every row', a.what)
    from pg_temp.allowed() a where a.public_rows
      and not exists (select 1 from pg_policy p where p.polrelid = split_part(a.what, '.', 1)::regclass and p.polcmd in ('r', '*') and p.polroles && array[0, 'authenticated'::regrole]::oid[] and pg_get_expr(p.polqual, p.polrelid) = 'true')
  ) x(p)
$$;

do $$
begin
  if cardinality(pg_temp.problems()) > 0 then raise exception 'a player reads a shared counter: %', array_to_string(pg_temp.problems(), '; '); end if;
end $$;

-- ---- The poisons: each must be named, and each is taken back ----
create function pg_temp.poisoned(made text, named text) returns void language plpgsql as $$
declare
  found text[];
begin
  begin
    execute made;
    found := pg_temp.problems();
    raise exception 'taken back' using errcode = 'ZZ001';
  exception when sqlstate 'ZZ001' then null;
  end;
  if not exists (select 1 from unnest(found) f where f like named) then raise exception 'the check missed its poison `%`: it said %', made, found; end if;
end $$;

select pg_temp.poisoned('grant select (id) on class_history to authenticated', 'class_history.id shows a player class_history.id,%');
select pg_temp.poisoned('grant select (id) on class_history to anon', 'class_history.id shows%');
select pg_temp.poisoned('grant select (id) on class_history to public', 'class_history.id shows%');
select pg_temp.poisoned('grant select on wallet_events to authenticated', 'wallet_events.id shows%');
select pg_temp.poisoned('create table poison_serial (n serial, account uuid); grant select on poison_serial to authenticated', 'poison_serial.n shows%');
select pg_temp.poisoned('grant select (ledger) on ledger_shares to authenticated', 'ledger_shares.ledger shows a player ledger.id,%');
select pg_temp.poisoned('create view poison_view as select w.kind, w.id as line from wallet_events w where w.account = auth.uid(); grant select on poison_view to authenticated', 'poison_view.line shows a player wallet_events.id,%');
select pg_temp.poisoned('create view poison_in as select g.id from gear_ledger g; create view poison_out as with x as (select p.id as n from poison_in p) select x.n from x; grant select on poison_out to authenticated',
  'poison_out.n shows a player gear_ledger.id,%');
select pg_temp.poisoned('create view poison_union as select 0::bigint as n union all select c.id from card_ledger c; grant select on poison_union to authenticated', 'poison_union.n shows a player card_ledger.id,%');
select pg_temp.poisoned('create view poison_named as select w.id as "a {line\ id" from wallet_events w; grant select on poison_named to authenticated', '%shows a player wallet_events.id,%');
select pg_temp.poisoned('create view poison_moved as select u.kind, u.id from (select l.id, l.reason as kind from ledger l union all select 0, null) u; grant select on poison_moved to authenticated', 'poison_moved.id shows a player ledger.id,%');
select pg_temp.poisoned('alter policy read on seasons to service_role', 'seasons.id is allowed as public and%');
select pg_temp.poisoned('alter policy read on seasons using (is_admin())', 'seasons.id is allowed as public and%');
select pg_temp.poisoned('revoke select on my_invites from authenticated', 'my_invites.id is allowed and nothing%');

-- ---- The four tables: a player reads their own rows, every column but the counter; the roles that move an instance read it still ----
do $$
declare
  t text;
  told text;
  short text;
  ann uuid := tests.account('shc-reader');
begin
  perform tests.become(ann);
  foreach t in array array['wallet_events', 'card_ledger', 'gear_ledger', 'ledger'] loop
    begin
      execute format('select id from %I', t);
      told := 'read';
    exception when insufficient_privilege then told := 'refused';
    end;
    if told is distinct from 'refused' then raise exception 'a player selected %.id', t; end if;
    select string_agg(quote_ident(attname), ', ') into short from pg_attribute where attrelid = t::regclass and attnum > 0 and not attisdropped and attname <> 'id';
    execute format('select %s from %I', short, t);
  end loop;
  perform tests.unbecome();
  foreach t in array array['wallet_events', 'card_ledger', 'gear_ledger', 'ledger'] loop
    if not has_column_privilege('service_role', t, 'id', 'select') then raise exception 'the service role lost %.id', t; end if;
  end loop;
end $$;

-- ---- A granted gear's id: made of the caller's own rows alone, in the order there was ----
insert into gear_kinds (key, rarity) select 'shc-' || n, 'common' from generate_series(1, 14) n;
do $$
declare
  ann uuid := tests.account('shc-ann');
  bob uuid := tests.account('shc-bob');
  cat uuid := tests.account('shc-cat');
  t1 timestamptz := '2026-01-05 10:00:00.123456+00';
  t2 timestamptz := '2026-01-06 10:00:00.5+00';
  t3 timestamptz := '2026-01-07 10:00:00+00';
  n integer;
  a jsonb; b jsonb; was jsonb; page jsonb; rest jsonb;
begin
  -- The counter starts at 95, so the numbers cross 100 and the old text order is not the order they were written in.
  perform setval(pg_get_serial_sequence('gear_ledger', 'id'), greatest(95, (select coalesce(max(id), 0) from gear_ledger)));
  for n in 1..14 loop
    insert into gear_ledger (account, gear, kind, at) values (ann, 'shc-' || n, 'granted', case when n <= 12 then t1 else t2 end);
  end loop;
  insert into gear_ledger (account, gear, kind, at) values (ann, 'shc-1', 'granted', t2), (ann, 'shc-1', 'granted', t2), (ann, 'shc-1', 'granted', t3);
  -- Bob is given the same after them, with another player's rows written between his: his ids are Ann's.
  perform setval(pg_get_serial_sequence('gear_ledger', 'id'), 1095);
  for n in 1..14 loop
    insert into gear_ledger (account, gear, kind, at) values (bob, 'shc-' || n, 'granted', case when n <= 12 then t1 else t2 end);
    if n > 12 then insert into gear_ledger (account, gear, kind, at) select cat, 'shc-1', 'granted', now() from generate_series(1, 7 * n); end if;
  end loop;
  insert into gear_ledger (account, gear, kind, at) values (bob, 'shc-1', 'granted', t2), (bob, 'shc-1', 'granted', t2), (bob, 'shc-1', 'granted', t3);
  -- The order before 0697: the instant, newest first, then the text of the first copy's number.
  select jsonb_agg(jsonb_build_array(g.gear, g.copies) order by g.at desc, g.first) into was
  from (select min(id)::text as first, at, gear, count(*) as copies from gear_ledger where account = ann group by at, gear, through) g;

  perform tests.become(ann);
  select jsonb_agg(jsonb_build_array(c.item, c.copies)) into page from cosmetic_log_rows(null, 200) c;
  if page is distinct from was then raise exception 'the granted gears are not in the order they were: % and %', page, was; end if;
  select jsonb_agg(c.id) into a from cosmetic_log_rows(null, 200) c;
  if (select count(distinct x) from jsonb_array_elements_text(a) x) is distinct from 16::bigint then raise exception 'two granted gears share an id: %', a; end if;
  if a ->> 0 is distinct from '1767780000000000-0000000001' then raise exception 'the newest grant''s id is its instant and its place: %', a ->> 0; end if;
  -- A read of fewer, one that ends inside an instant, gives the same rows the same ids; so does one from a cursor.
  select jsonb_agg(c.id) into page from cosmetic_log_rows(null, 9) c;
  select jsonb_agg(x order by o) into rest from jsonb_array_elements(a) with ordinality y(x, o) where o <= 9;
  if page is distinct from rest then raise exception 'a shorter read is not the start of the longer one: % and %', page, rest; end if;
  select jsonb_agg(c.id) into page from cosmetic_log_rows(t1, 200) c;
  select jsonb_agg(x order by o) into rest from jsonb_array_elements(a) with ordinality y(x, o) where o > 4;
  if page is distinct from rest then raise exception 'a read from a cursor gives other ids: % and %', page, rest; end if;
  perform tests.unbecome();

  perform tests.become(bob);
  -- The two accounts' numbers cross from two digits to three, or don't, so a gear's place can differ between them: the ids are compared as a set.
  select jsonb_agg(x order by x) into b from (select c.id as x from cosmetic_log_rows(null, 200) c) y;
  perform tests.unbecome();
  if b is distinct from (select jsonb_agg(x order by x) from jsonb_array_elements_text(a) x) then raise exception 'the ids answer to rows that are not the caller''s: % and %', a, b; end if;
end $$;

-- ---- my_conduct_log's decision: the caller's own count, newest first ----
do $$
declare
  ann uuid := tests.account('shc-con-ann');
  bob uuid := tests.account('shc-con-bob');
  adm uuid := tests.account('shc-con-admin');
  ca uuid := tests.character(ann, 'Shc Ann');
  cb uuid := tests.character(bob, 'Shc Bob');
  th uuid := tests.thread('Shc');
  p uuid[] := '{}'; q uuid;
  n integer;
  got jsonb;
begin
  insert into admins (account) values (adm);
  for n in 1..3 loop
    q := tests.post(ca, th, 'Ann ' || n);
    insert into conduct_decisions (post, version_act, admin, outcome) values (q, q, adm, 'hide');
    p := q || p;
    q := tests.post(cb, th, 'Bob ' || n);
    insert into conduct_decisions (post, version_act, admin, outcome) values (q, q, adm, 'hide');
  end loop;
  perform tests.become(ann);
  select jsonb_agg(jsonb_build_array(c.decision, c.post)) into got from my_conduct_log() c;
  if got is distinct from jsonb_build_array(jsonb_build_array(3, p[1]), jsonb_build_array(2, p[2]), jsonb_build_array(1, p[3])) then raise exception 'my_conduct_log counts decisions that are not the caller''s, or in another order: %', got; end if;
  select jsonb_agg(c.decision) into got from my_conduct_log(2) c;
  if got is distinct from '[3, 2]' then raise exception 'a shorter read of the conduct log is not its newest: %', got; end if;
  perform tests.unbecome();
  -- Her oldest hide is taken back: a decision of its own, the newest, and no other line's number moves.
  insert into conduct_decisions (post, version_act, admin, outcome) values (p[3], p[3], adm, 'unhide');
  perform tests.become(ann);
  select jsonb_agg(jsonb_build_array(c.decision, c.post, c.outcome)) into got from my_conduct_log() c;
  if got is distinct from jsonb_build_array(jsonb_build_array(4, p[3], 'unhide'), jsonb_build_array(3, p[1], 'hide'), jsonb_build_array(2, p[2], 'hide'), jsonb_build_array(1, p[3], 'hide')) then
    raise exception 'a decision taken back moved another''s number: %', got;
  end if;
  perform tests.unbecome();
end $$;
