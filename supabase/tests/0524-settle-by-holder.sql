-- The settlement's inputs and checks by who held a mask then (supabase/migrations/0524_settle_by_holder.sql; docs/plans/2026-12-21-the-pound-plan.md, Task 6; issue #2330), beside the plan's own test (0518-settle-by-holder.acceptance.sql):
--   1. the debates' reads: a spin, or an origin, by whoever held the spark's mask at either time; crowd pay's checks by the holder at each Act's and reaction's time;
--   2. a reaction in the very instant a mask moved never makes an input the engine refuses, nor a crowd pay row the checks refuse;
--   3. the spans no window settled;
--   4. the estimate is the same whoever held a mask before, and however many did, and no key in it is behind two masks;
--   5. an entry names a player: none, for a staff character, is refused.
-- 4b holds the estimate's read of a spark's origin to the settlement's (issue #2527).
-- What the engine makes of these inputs is e2e/0050-settle-by-holder.ts's.

create function pg_temp.err(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.ms(t timestamptz) returns bigint language sql as $$ select round(extract(epoch from t) * 1000)::bigint $$;
create function pg_temp.has_act(input jsonb, id uuid) returns boolean language sql as $$ select exists (select 1 from jsonb_array_elements(input -> 'acts') e where e ->> 'id' = id::text) $$;
create function pg_temp.react(act uuid, mask uuid, who uuid, at timestamptz, kind text default 'up', slot integer default 1) returns void language sql as $$
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at) values (act, mask, who, kind, slot, at) $$;
create function pg_temp.spin(mask uuid, post uuid, at timestamptz) returns uuid language plpgsql as $$
declare t uuid;
begin
  insert into threads (board, title, origin_act_id) select b.id, 'Spun', post from boards b where b.slug = 'general' returning id into t;
  return tests.act(mask, 'spin', t, '{"title": "Spun", "body": ""}', post, at);
end $$;
-- The engine's own reading (settle.ts, holderAt): the first of `before` whose `until` is after the time, else the player.
create function pg_temp.holder(input jsonb, mask text, at_ms bigint) returns text language sql as $$
  select coalesce((select b.x ->> 'player' from jsonb_array_elements(c.e -> 'before') with ordinality b(x, n) where (b.x ->> 'until')::bigint > at_ms order by b.n limit 1), c.e ->> 'player')
  from jsonb_array_elements(input -> 'characters') c(e) where c.e ->> 'id' = mask $$;
create function pg_temp.disagreeing(input jsonb) returns bigint language sql as $$
  select count(*) from jsonb_array_elements(input -> 'reactions') r where pg_temp.holder(input, r ->> 'character', (r ->> 'at')::bigint) is distinct from r ->> 'player' $$;

-- ---- 1. Debates and crowd pay, for a mask A made and B holds from noon the day before the window ----
do $$
declare
  a uuid := tests.account('sx-a'); b uuid := tests.account('sx-b'); c uuid := tests.account('sx-c');
  ws timestamptz := '2026-03-01 00:00:00+00'; we timestamptz := '2026-03-02 00:00:00+00'; moved timestamptz := '2026-02-28 12:00:00+00'; old timestamptz := '2026-02-20 00:00:00+00';
  t uuid := tests.thread('Sx'); m uuid; am uuid; bm uuid; cm uuid; cause uuid; input jsonb; why text;
  s1 uuid; s2 uuid; s3 uuid; s4 uuid; s5 uuid; q1 uuid; q4 uuid; said uuid; by_a5 uuid; by_a uuid; by_b uuid; early_b uuid; by_c uuid;
  o1 uuid; sp1 uuid; k1 uuid; k2 uuid; k3 uuid; o2 uuid; sp2 uuid; newer uuid; own_b uuid;
begin
  m := tests.character(a, 'Sx M', 'alpha', old); am := tests.character(a, 'Sx Ay', 'alpha', old); bm := tests.character(b, 'Sx Bee', 'alpha', old); cm := tests.character(c, 'Sx Cee', 'alpha', old);
  -- Four sparks of M's from A's time, each with one spin the day before the window and one reaction inside it: a spin is the only thing that can make its post a debate.
  -- The first and the fourth quote a post of C's too old to be followed, which is read only above a post in a debate. The fifth is in one, by C's quote, and is spun by A as well.
  q1 := tests.post(cm, t, 'above one', ws - interval '15 days'); q4 := tests.post(cm, t, 'above four', ws - interval '15 days');
  s1 := tests.post(m, t, '[quote=x|' || q1 || ']hi[/quote] and one', ws - interval '30 hours'); s2 := tests.post(m, t, 'two', ws - interval '30 hours'); s3 := tests.post(m, t, 'three', ws - interval '30 hours'); s4 := tests.post(m, t, '[quote=x|' || q4 || ']hi[/quote] and four', ws - interval '30 hours'); s5 := tests.post(m, t, 'five', ws - interval '30 hours');
  said := tests.post(cm, t, '[quote=x|' || s5 || ']hi[/quote] and more', ws - interval '29 hours');
  -- An old origin by M, and one by C, each with a thread another player spun from it. In them, inside the followed days, posts by A, B and C, each reacted to in the window and quoted.
  o1 := tests.post(m, t, 'origin', ws - interval '9 days'); sp1 := pg_temp.spin(cm, o1, ws - interval '8 days');
  o2 := tests.post(cm, t, 'origin too', ws - interval '9 days'); sp2 := pg_temp.spin(bm, o2, ws - interval '8 days');
  cause := tests.post(cm, t, 'cause', old);
  perform move_mask(m, b, cause, moved);
  by_a := pg_temp.spin(am, s1, moved + interval '1 hour');
  by_b := pg_temp.spin(bm, s2, moved + interval '1 hour');
  early_b := pg_temp.spin(bm, s3, moved - interval '1 hour');
  by_c := pg_temp.spin(cm, s4, moved + interval '1 hour');
  by_a5 := pg_temp.spin(am, s5, moved + interval '1 hour');
  k1 := tests.post(am, (select thread from acts where id = sp1), 'by A', moved + interval '2 hours');
  k2 := tests.post(bm, (select thread from acts where id = sp1), 'by B', moved + interval '2 hours');
  k3 := tests.post(cm, (select thread from acts where id = sp2), 'by C', moved + interval '2 hours');
  perform tests.post(cm, t, '[quote=x|' || k1 || ']hi[/quote] and more', moved + interval '3 hours');
  perform tests.post(cm, t, '[quote=x|' || k2 || ']hi[/quote] and more', moved + interval '3 hours');
  perform tests.post(bm, t, '[quote=x|' || k3 || ']hi[/quote] and more', moved + interval '3 hours');
  newer := tests.post(m, t, 'by B with M', moved + interval '4 hours');
  own_b := tests.post(bm, t, 'by B', moved + interval '4 hours');
  -- C reacts to all but C's own post, which B does.
  perform pg_temp.react(x, cm, c, ws + interval '1 hour') from unnest(array[s1, s2, s3, s4, s5, k1, k2]) x;
  perform pg_temp.react(k3, bm, b, ws + interval '1 hour');
  -- A reacts to what B makes with M; B reacted to an old post of M's before M was B's, though inside no window; and to one inside a window before it.
  perform pg_temp.react(newer, am, a, ws + interval '2 hours');
  input := settlement_input(ws, we);
  if pg_temp.disagreeing(input) is distinct from 0 then raise exception 'a reaction''s player is not its mask''s holder'; end if;
  if pg_temp.has_act(input, by_a) then raise exception 'a spin by the player who made the spark is another player''s'; end if;
  if pg_temp.has_act(input, by_b) then raise exception 'a spin by the player who held the spark''s mask by then is another player''s'; end if;
  if pg_temp.has_act(input, q1) or not pg_temp.has_act(input, q4) then raise exception 'a post is in a debate by its own player''s spin, or is not in one by another''s'; end if;
  if not pg_temp.has_act(input, said) or pg_temp.has_act(input, by_a5) then raise exception 'a debate holds the spin of the player who made its post'; end if;
  if not pg_temp.has_act(input, early_b) then raise exception 'a spin by B before M was B''s is left out: B was another player then'; end if;
  if not pg_temp.has_act(input, by_c) then raise exception 'a spin by another player is left out'; end if;
  if not pg_temp.has_act(input, o1) or not pg_temp.has_act(input, sp1) then raise exception 'the origin of a thread whose post is by the origin''s hand is left out'; end if;

  -- Who may be paid for a reaction on M's posts: not whoever held M when the post was made or when they reacted.
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L, crowd => %L)', ws, we, '[]', jsonb_build_array(jsonb_build_object('player', a, 'acts', jsonb_build_array(s1)))));
  if why is null or why not like '%by one of the player''s own characters%' then raise exception 'A was paid for M''s post of A''s own time: %', coalesce(why, 'taken'); end if;
  perform pg_temp.react(s4, bm, b, ws + interval '3 hours');
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L, crowd => %L)', ws, we, '[]', jsonb_build_array(jsonb_build_object('player', b, 'acts', jsonb_build_array(s4)))));
  if why is null or why not like '%by one of the player''s own characters%' then raise exception 'B was paid for reacting to an old post of a mask B holds: %', coalesce(why, 'taken'); end if;
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L, crowd => %L)', ws, we, '[]', jsonb_build_array(jsonb_build_object('player', a, 'acts', jsonb_build_array(newer)), jsonb_build_object('player', b, 'acts', jsonb_build_array(k3)))));
  if why is not null then raise exception 'A was refused pay for reacting to what B made with M: %', why; end if;
end $$;

-- Each origin read alone: the same thread, its post by A (who made the origin), by B (who holds its mask by then) and by neither.
do $$
declare
  a uuid := tests.account('so-a'); b uuid := tests.account('so-b'); c uuid := tests.account('so-c'); d uuid := tests.account('so-d');
  ws timestamptz := '2026-04-01 00:00:00+00'; moved timestamptz := '2026-03-31 06:00:00+00'; old timestamptz := '2026-03-10 00:00:00+00';
  t uuid := tests.thread('So'); m uuid; hands uuid[]; cm uuid; dm uuid; i integer; o uuid; sp uuid; k uuid; input jsonb; cause uuid; seen boolean[] := '{}'; made uuid[] := '{}';
begin
  m := tests.character(a, 'So M', 'alpha', old); cm := tests.character(c, 'So Cee', 'alpha', old); dm := tests.character(d, 'So Dee', 'alpha', old);
  hands := array[tests.character(a, 'So Ay', 'alpha', old), tests.character(b, 'So Bee', 'alpha', old), dm];
  cause := tests.post(cm, t, 'cause', old);
  for i in 1 .. 3 loop made := made || tests.post(m, t, 'origin ' || i, ws - interval '9 days'); end loop;
  perform move_mask(m, b, cause, moved);
  for i in 1 .. 3 loop
    sp := pg_temp.spin(cm, made[i], ws - interval '8 days');
    k := tests.post(hands[i], (select thread from acts where id = sp), 'a reply', moved + interval '1 hour');
    perform tests.post(cm, t, '[quote=x|' || k || ']hi[/quote] and more', moved + interval '2 hours');
    perform pg_temp.react(k, cm, c, ws + interval '1 hour');
  end loop;
  input := settlement_input(ws, ws + interval '1 day');
  for i in 1 .. 3 loop seen := seen || pg_temp.has_act(input, made[i]); end loop;
  if seen is distinct from array[true, true, false] then raise exception 'the origins read for posts by who made it, who holds it by then, and neither: %', seen; end if;
end $$;

-- ---- 2. A mask that moved between two reactions of one millisecond ----
do $$
declare
  a uuid := tests.account('sm-a'); b uuid := tests.account('sm-b'); c uuid := tests.account('sm-c');
  -- The window 1 settled, so that the next follows it.
  ws timestamptz := '2026-03-01 00:00:00+00'; we timestamptz := '2026-03-02 00:00:00+00'; old timestamptz := '2026-02-01 00:00:00+00'; tick timestamptz := '2026-03-01 12:00:00.0003+00';
  t uuid := tests.thread('Sm'); m uuid; am uuid; cm uuid; cause uuid; p uuid; q uuid; input jsonb; why text;
begin
  m := tests.character(a, 'Sm M', 'alpha', old); am := tests.character(a, 'Sm Ay', 'alpha', old); cm := tests.character(c, 'Sm Cee', 'alpha', old);
  cause := tests.post(cm, t, 'cause', old); p := tests.post(cm, t, 'p', ws + interval '1 hour'); q := tests.post(cm, t, 'q', ws + interval '1 hour');
  perform move_mask(m, b, cause, tick);
  -- A's, a fifth of a millisecond before the move: in the engine's milliseconds, B's. And B's through the same mask, after it.
  perform pg_temp.react(p, m, a, tick - interval '0.0002 seconds');
  perform pg_temp.react(q, m, b, tick + interval '0.0002 seconds');
  input := settlement_input(ws, we);
  if pg_temp.disagreeing(input) is distinct from 0 then raise exception 'a reaction in the instant of a move names a player the engine refuses: %', input -> 'reactions'; end if;
  if (select count(*) from jsonb_array_elements(input -> 'reactions') r where r ->> 'act' = q::text) is distinct from 1 then raise exception 'B''s reaction in that millisecond is gone'; end if;
  -- A comes back to P before the next window: the engine never saw the first, so this is A's first there, and the check says so too.
  perform pg_temp.react(p, am, a, we + interval '1 hour', 'boo', 2);
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L, crowd => %L)', we, we + interval '1 day', '[]', jsonb_build_array(jsonb_build_object('player', a, 'acts', jsonb_build_array(p)))));
  if why is not null then raise exception 'crowd pay refuses what the engine sends after a reaction in the instant of a move: %', why; end if;
  if (select count(*) from jsonb_array_elements(settlement_input(we, we + interval '1 day') -> 'reactions') r where r ->> 'act' = p::text) is distinct from 1 then raise exception 'setup: the two reactions on P'; end if;
end $$;

-- The same in the estimate, whose window opens where the last settlement ended.
do $$
declare
  a uuid := tests.account('st-a'); b uuid := tests.account('st-b'); c uuid := tests.account('st-c');
  ws timestamptz := (select max(ends_at) from settlements); old timestamptz := (select max(ends_at) from settlements) - interval '20 days'; tick timestamptz := (select max(ends_at) from settlements) + interval '12 hours 0.0003 seconds';
  t uuid := tests.thread('St'); m uuid; cm uuid; cause uuid; p uuid; q uuid; est jsonb; who uuid;
begin
  m := tests.character(a, 'St M', 'alpha', old); cm := tests.character(c, 'St Cee', 'alpha', old);
  cause := tests.post(cm, t, 'cause', old); p := tests.post(cm, t, 'p', ws + interval '1 hour'); q := tests.post(cm, t, 'q', ws + interval '1 hour');
  perform move_mask(m, b, cause, tick);
  perform pg_temp.react(p, m, a, tick - interval '0.0002 seconds');
  perform pg_temp.react(q, m, b, tick + interval '0.0002 seconds');
  foreach who in array array[a, b, c] loop
    est := estimate_input(who, ws + interval '1 day');
    if jsonb_array_length(est -> 'reactions') is not distinct from 0 or pg_temp.disagreeing(est) is distinct from 0 then raise exception 'an estimate''s input names a reaction''s player as one the engine refuses: %', est; end if;
  end loop;
end $$;

-- ---- 3. The spans no window settled ----
do $$
declare
  season bigint := (select min(id) from seasons); got jsonb; want jsonb; s0 timestamptz := (select min(starts_at) from settlements); e0 timestamptz := (select max(ends_at) from settlements);
begin
  got := settlement_input(e0, e0 + interval '1 day') -> 'unsettled';
  want := jsonb_build_array(jsonb_build_object('from', null, 'to', pg_temp.ms(s0))) || coalesce((select jsonb_agg(jsonb_build_object('from', pg_temp.ms(g.p), 'to', pg_temp.ms(g.starts_at)) order by g.starts_at)
    from (select starts_at, lag(ends_at) over (order by starts_at) as p from settlements) g where g.p < g.starts_at), '[]'::jsonb);
  if got is distinct from want then
    raise exception 'the spans before a window that follows the last: %', got;
  end if;
  got := settlement_input(e0 + interval '3 days', e0 + interval '4 days') -> 'unsettled' -> -1;
  if got is distinct from jsonb_build_object('from', pg_temp.ms(e0), 'to', pg_temp.ms(e0 + interval '3 days')) then raise exception 'a gap that ends where the window begins: %', got; end if;
  -- Settlements after the window (it is read again) say nothing of it.
  insert into settlements (starts_at, ends_at, season) values (e0 + interval '3 days', e0 + interval '4 days', season), (e0 + interval '9 days', e0 + interval '10 days', season);
  if settlement_input(e0 + interval '3 days', e0 + interval '4 days') -> 'unsettled' -> -1 is distinct from got then raise exception 'a window read again names other spans'; end if;
  got := settlement_input(s0, s0 + interval '1 day') -> 'unsettled';
  if got is distinct from jsonb_build_array(jsonb_build_object('from', null, 'to', pg_temp.ms(s0))) then raise exception 'before the first window ever, one span with no start: %', got; end if;
end $$;

-- ---- 4. The estimate does not change with who held a mask before ----
-- One world, played three times, each undone: M's first holder is A, whose other mask spun, quoted, replied to and reacted to M's old post and B's; or E, who does nothing else; or A and then E. N, beside it, is from the same player in
-- the first two and from another in the third. B holds both from the same moment each time. B's
-- estimate, A's and C's inputs must be the same each time once each key is read as the place it first appears. A key per account, a filter on who the old holder was, or a list of the holders, fails it.
create function pg_temp.keyless(input jsonb) returns jsonb language plpgsql as $$
declare said text; k text; n integer := 0;
begin
  -- In the order of what is not a key, so the order of the keys themselves never shows.
  said := jsonb_build_object('player', input -> 'player',
    'reactions', (select jsonb_agg(r order by r ->> 'at', r ->> 'act', r ->> 'kind') from jsonb_array_elements(input -> 'reactions') r),
    'characters', (select jsonb_agg(c order by case when c ->> 'id' ~ '^[0-9a-f]{32}$' then (select min((r ->> 'at') || (r ->> 'act')) from jsonb_array_elements(input -> 'reactions') r where r ->> 'character' = c ->> 'id') else c ->> 'id' end)
                   from jsonb_array_elements(input -> 'characters') c),
    'rest', input - 'player' - 'reactions' - 'characters')::text;
  for k in select x.key from (select z[1] as key, min(i) as first from regexp_matches(said, '"([0-9a-f]{32})"', 'g') with ordinality g(z, i) group by z[1]) x order by x.first loop
    n := n + 1;
    said := replace(said, k, 'key ' || n);
  end loop;
  return said::jsonb;
end $$;

do $$
declare
  a uuid := tests.account('se-a'); b uuid := tests.account('se-b'); c uuid := tests.account('se-c'); e uuid := tests.account('se-e');
  ws timestamptz := (select max(ends_at) from settlements); mid timestamptz; old timestamptz; world integer; who uuid; est jsonb; said jsonb[]; firsts jsonb[] := '{}';
  t uuid := tests.thread('Se'); m uuid := gen_random_uuid(); n uuid := gen_random_uuid(); np uuid := gen_random_uuid(); am uuid; bm uuid; cm uuid; cause uuid; p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); bp uuid; sp uuid; spt uuid; shared text; until_ timestamptz; reply uuid; quoting uuid;
begin
  -- The window the estimate reads runs from the last settlement; the mask moves in an earlier one.
  old := ws - interval '20 days'; mid := ws - interval '1 day'; until_ := ws + interval '20 hours';
  am := tests.character(a, 'Se Ay', 'alpha', old); bm := tests.character(b, 'Se Bee', 'alpha', old); cm := tests.character(c, 'Se Cee', 'alpha', old);
  cause := tests.post(cm, t, 'cause', old); bp := tests.post(bm, t, 'by B', ws + interval '1 hour');
  for world in 1 .. 3 loop
    begin
      insert into characters (id, owner, name, created_at, debuted_at) values (m, case world when 2 then e else a end, 'Se M', old, old);
      insert into characters (id, owner, name, created_at, debuted_at) values (n, case world when 2 then e else a end, 'Se N', old, old);
      insert into class_history (character, class_key, started_at) values (m, 'alpha', old), (n, 'alpha', old);
      insert into acts (id, character, kind, thread, payload, created_at) values (p, m, 'post', t, '{"body": "old"}', ws - interval '2 days'), (p2, m, 'post', t, jsonb_build_object('body', '[quote=x|' || p || ']hi[/quote] and more'), ws - interval '47 hours'),
        (np, n, 'post', t, '{"body": "old too"}', ws - interval '2 days');
      if world = 3 then perform move_mask(m, e, cause, mid - interval '6 hours'); end if;
      perform move_mask(m, b, cause, mid); perform move_mask(n, b, cause, mid);
      -- A's other mask, all over it: a spin of M's old post, a reply there, a quote of it, and reactions on M's posts, old and new, and on B's.
      sp := '5e000000-0000-4000-8000-000000000001'; spt := '5e000000-0000-4000-8000-000000000002'; reply := '5e000000-0000-4000-8000-000000000003'; quoting := '5e000000-0000-4000-8000-000000000004';
      insert into threads (id, board, title, origin_act_id) select spt, x.id, 'Spun', p from boards x where x.slug = 'general';
      insert into acts (id, character, kind, thread, target_act_id, payload, created_at) values
        (sp, am, 'spin', spt, p, '{"title": "Spun", "body": ""}', ws + interval '2 hours'), (reply, am, 'post', spt, null, '{"body": "reply"}', ws + interval '3 hours'),
        (quoting, am, 'post', t, null, jsonb_build_object('body', '[quote=x|' || p2 || ']hi[/quote] and more'), ws + interval '4 hours');
      perform pg_temp.react(p, am, a, ws + interval '5 hours'); perform pg_temp.react(p2, am, a, ws + interval '6 hours', 'boo'); perform pg_temp.react(bp, am, a, ws + interval '7 hours'); perform pg_temp.react(np, cm, c, ws + interval '7 hours');
      perform pg_temp.react(p, cm, c, ws + interval '8 hours'); perform pg_temp.react(quoting, bm, b, ws + interval '9 hours'); perform pg_temp.react(sp, m, b, ws + interval '10 hours');
      said := '{}';
      foreach who in array array[b, c] loop
        est := estimate_input(who, until_);
        if pg_temp.disagreeing(est) is distinct from 0 then raise exception 'world %: a reaction''s player is not its mask''s holder: %', world, est; end if;
        said := said || pg_temp.keyless(est);
        -- No key but the caller's is behind two masks.
        select string_agg(x.key, ', ') into shared from (
          select k.key from jsonb_array_elements(est -> 'characters') ch
          cross join lateral (select ch ->> 'player' as key union select f ->> 'player' from jsonb_array_elements(ch -> 'before') f) k
          where k.key is distinct from est ->> 'player' group by k.key having count(distinct ch ->> 'id') > 1) x;
        if shared is not null then raise exception 'world %: one key is behind two masks: %', world, est -> 'characters'; end if;
        if position(a::text in est::text) > 0 or position(e::text in est::text) > 0 then raise exception 'world %: an account id is in the estimate', world; end if;
      end loop;
      if world = 1 and not exists (select 1 from jsonb_array_elements(estimate_input(b, until_) -> 'characters') x where x ->> 'id' in (m::text, n::text) having count(*) = 2 and bool_and(jsonb_array_length(x -> 'before') = 1)) then raise exception 'B''s M and N do not each have one time before B'; end if;
      raise exception 'undo' using errcode = 'ZZ999';
    exception when sqlstate 'ZZ999' then null;
    end;
    if world = 1 then firsts := said;
    elsif said[1] is distinct from firsts[1] then raise exception 'B''s estimate changes with who held M before (world %): % and %', world, firsts[1], said[1];
    elsif said[2] is distinct from firsts[2] then raise exception 'C''s estimate changes with who held M before (world %)', world;
    end if;
  end loop;
end $$;

-- A player who held a mask and lost it: what they left through it in the window is theirs, and nothing of what its next player does.
do $$
declare
  a uuid := tests.account('sf-a'); b uuid := tests.account('sf-b'); c uuid := tests.account('sf-c'); ws timestamptz := (select max(ends_at) from settlements); old timestamptz := (select max(ends_at) from settlements) - interval '20 days';
  t uuid := tests.thread('Sf'); m uuid; m2 uuid; cm uuid; am uuid; p uuid; mp uuid; later uuid; cause uuid; est jsonb; x jsonb; you text; stay uuid; back uuid;
begin
  m := tests.character(a, 'Sf M', 'alpha', old); m2 := tests.character(b, 'Sf Back', 'alpha', old); am := tests.character(a, 'Sf Ay', 'alpha', old); cm := tests.character(c, 'Sf Cee', 'alpha', old);
  cause := tests.post(cm, t, 'cause', old); p := tests.post(cm, t, 'p', ws + interval '1 hour'); mp := tests.post(m, t, 'mp', ws + interval '1 hour');
  perform pg_temp.react(p, m, a, ws + interval '2 hours');
  insert into pound_stays (character, owner, class_key, act, at) values (m, a, 'alpha', cause, ws + interval '3 hours') returning id into stay;
  est := estimate_input(a, ws + interval '4 hours'); you := est ->> 'player';
  select e into x from jsonb_array_elements(est -> 'characters') e where e ->> 'id' = m::text;
  if x ->> 'player' is distinct from you or x -> 'away' is distinct from jsonb_build_array(jsonb_build_object('from', pg_temp.ms(ws + interval '3 hours'), 'to', null)) then raise exception 'A''s waiting mask in A''s estimate: %', x; end if;
  -- A's other mask waited and came back: its leave is told once it has happened, and not before.
  insert into pound_stays (character, owner, class_key, act, at) values (am, a, 'alpha', cause, ws + interval '1 hour') returning id into back;
  insert into pound_leaves (stay, how, act, at) values (back, 'reclaim', cause, ws + interval '2 hours');
  perform pg_temp.react(p, am, a, ws + interval '30 minutes', 'boo', 2);
  if (select e -> 'away' from jsonb_array_elements(estimate_input(a, ws + interval '4 hours') -> 'characters') e where e ->> 'id' = am::text) is distinct from jsonb_build_array(jsonb_build_object('from', pg_temp.ms(ws + interval '1 hour'), 'to', pg_temp.ms(ws + interval '2 hours')))
    or (select e -> 'away' from jsonb_array_elements(estimate_input(a, ws + interval '2 hours') -> 'characters') e where e ->> 'id' = am::text) is distinct from jsonb_build_array(jsonb_build_object('from', pg_temp.ms(ws + interval '1 hour'), 'to', null)) then
    raise exception 'a stay that ended, in A''s estimate';
  end if;
  -- Anyone else's estimate is never told: the stay is public, and changes nothing of theirs.
  perform pg_temp.react(mp, cm, c, ws + interval '2 hours');
  if exists (select 1 from jsonb_array_elements(estimate_input(c, ws + interval '4 hours') -> 'characters') e where e ? 'away' or e ? 'before') then raise exception 'C''s estimate says when another''s mask was away or who held it'; end if;
  insert into pound_leaves (stay, how, act, at) values (stay, 'adoption', cause, ws + interval '5 hours');
  perform move_mask(m, b, cause, ws + interval '5 hours');
  later := tests.post(m, t, 'by B', ws + interval '6 hours');
  perform pg_temp.react(later, am, a, ws + interval '7 hours');
  perform pg_temp.react(p, m, b, ws + interval '7 hours');
  est := estimate_input(a, ws + interval '8 hours'); you := est ->> 'player';
  if pg_temp.disagreeing(est) is distinct from 0 then raise exception 'A''s estimate would be refused by the engine: %', est; end if;
  select e into x from jsonb_array_elements(est -> 'characters') e where e ->> 'id' = m::text;
  if x is null or x ->> 'player' is not distinct from you or x ? 'away' or x -> 'before' is distinct from jsonb_build_array(jsonb_build_object('player', you, 'until', pg_temp.ms(ws + interval '5 hours'))) then raise exception 'a mask A held and lost, in A''s estimate: %', x; end if;
  if (select count(*) from jsonb_array_elements(est -> 'reactions') r where r ->> 'player' = you) is distinct from 3 then raise exception 'A''s three reactions are not A''s: %', est -> 'reactions'; end if;
  -- A reacted to M's own old post after losing it (written here; react refuses it): never counted.
  perform pg_temp.react(mp, am, a, ws + interval '7 hours', 'up', 2);
  -- Each answer's keys are its own, so the caller's is read from the same one.
  est := estimate_input(a, ws + interval '8 hours');
  if not exists (select 1 from jsonb_array_elements(est -> 'reactions') r where r ->> 'act' = mp::text) then raise exception 'setup: the reactions on the old post are not read'; end if;
  if exists (select 1 from jsonb_array_elements(est -> 'reactions') r where r ->> 'act' = mp::text and r ->> 'player' = est ->> 'player') then raise exception 'A''s estimate counts A''s reaction to what A wrote'; end if;
  -- B's own from before M was B's still stands; one while B holds it does not.
  perform pg_temp.react(mp, m2, b, ws + interval '2 hours', 'up', 3);
  est := estimate_input(b, ws + interval '8 hours');
  if not exists (select 1 from jsonb_array_elements(est -> 'reactions') r where r ->> 'act' = mp::text and r ->> 'player' = est ->> 'player') then raise exception 'B''s reaction from before M was B''s is gone'; end if;
  perform pg_temp.react(mp, m2, b, ws + interval '6 hours', 'boo', 4);
  if exists (select 1 from jsonb_array_elements(estimate_input(b, ws + interval '8 hours') -> 'reactions') r where r ->> 'act' = mp::text and r ->> 'kind' = 'boo') then raise exception 'B''s estimate counts B''s reaction to a mask B held as they reacted'; end if;
  perform pg_temp.react(later, m2, b, ws + interval '7 hours', 'up', 2);
  est := estimate_input(b, ws + interval '8 hours');
  if exists (select 1 from jsonb_array_elements(est -> 'reactions') r where r ->> 'act' = later::text and r ->> 'player' = est ->> 'player') then raise exception 'B''s estimate counts B''s reaction to what B wrote'; end if;
end $$;

-- ---- 4b. The estimate reads a spark's origin as the settlement does (issue #2527) ----
-- A writes an origin with M, C spins it, A replies in that thread with M, M moves to B before the window, and C quotes the reply inside it: B holds M, so B's estimate has the origin, by the spark's own mask.
-- D writes an origin with one mask and replies with another, both D's: D's estimate has it, by D's hand. Each is alone in one branch of the condition.
do $$
declare
  a uuid := tests.account('sg-a'); b uuid := tests.account('sg-b'); c uuid := tests.account('sg-c'); d uuid := tests.account('sg-d');
  ws timestamptz := (select max(ends_at) from settlements); old timestamptz := (select max(ends_at) from settlements) - interval '20 days';
  t uuid := tests.thread('Sg'); m uuid; o uuid; r uuid; cm uuid; cause uuid; origin uuid; theirs uuid; spun uuid; reply uuid; own uuid; own_spun uuid; own_reply uuid;
begin
  m := tests.character(a, 'Sg M', 'alpha', old); cm := tests.character(c, 'Sg Cee', 'alpha', old); o := tests.character(d, 'Sg Oh', 'alpha', old); r := tests.character(d, 'Sg Are', 'alpha', old);
  cause := tests.post(cm, t, 'cause', old);
  origin := tests.post(m, t, 'origin', ws - interval '9 days'); spun := pg_temp.spin(cm, origin, ws - interval '8 days');
  reply := tests.post(m, (select thread from acts where id = spun), 'a reply', ws - interval '2 days');
  own := tests.post(o, t, 'origin too', ws - interval '9 days'); own_spun := pg_temp.spin(cm, own, ws - interval '8 days');
  own_reply := tests.post(r, (select thread from acts where id = own_spun), 'another reply', ws - interval '2 days');
  perform move_mask(m, b, cause, ws - interval '1 day');
  perform tests.post(cm, t, '[quote=x|' || reply || ']hi[/quote] and more', ws + interval '1 hour');
  perform tests.post(cm, t, '[quote=x|' || own_reply || ']hi[/quote] and more', ws + interval '1 hour');
  if not pg_temp.has_act(settlement_input(ws, ws + interval '1 day'), origin) or not pg_temp.has_act(settlement_input(ws, ws + interval '1 day'), own) then raise exception 'setup: the settlement does not read the two origins'; end if;
  if not pg_temp.has_act(estimate_input(b, ws + interval '1 day'), origin) then raise exception 'B''s estimate leaves out the origin of the spark''s own mask, which the settlement reads'; end if;
  if not pg_temp.has_act(estimate_input(d, ws + interval '1 day'), own) then raise exception 'D''s estimate leaves out an origin by D''s other mask, which the settlement reads'; end if;
end $$;

-- ---- 5. An entry with no player, for a character with no owner ----
do $$
declare staff uuid; ws timestamptz := (select max(ends_at) from settlements); why text;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Sp Staff', 'sp-staff', 'persona', ws) returning id into staff;
  why := pg_temp.err(format('select apply_settlement(%L, %L, %L)', ws, ws + interval '1 day', jsonb_build_array(jsonb_build_object('character', staff, 'player', null, 'amount', 5, 'reason', 'alpha.cheered'))));
  if why is null or why not like '%did not hold%' then raise exception 'an entry for a staff character and no player: %', coalesce(why, 'taken'); end if;
end $$;
