-- Acceptance: the new read, log_page(in_before, in_most) (docs/plans/2026-12-27-log-page-reads-plan.md, Task 2).
--
-- Held here: the answer's keys and its rows' columns; the page's size, edge and walk; ties and more than 200 lines at one instant; in_most clamped; a settlement's
-- ledger rows as one line and crowd rows as none; a lapsed back's two rows as one line; every kind on pages asked with a cursor; shares, scoredAs, acts, people and
-- turns as the page's, with the turns' Acts in acts on every page; threads and states of an older page; the order of a source's rows; newestSettlement; whose line a row is. The file grants the functions it calls to authenticated itself: the grant is Task 3's.
--
-- Not asserted: `boards` and `gives` (no line planted here names a board or a box); what a page's threads and states leave out; whether newestSettlement's times are
-- written as any particular text.
--
-- The rows the kept list is made from are written with their triggers firing. The rows of the other sources are planted with triggers off
-- (session_replication_role = replica), as 0517-reads-by-stretch.sql does, so that each can be shaped and dated without its writers.

select tests.unbecome();

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('log_page', 'log_keys', 'log_reached') loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

create temp sequence ln_seq start 500000;
-- Every line a player should have: its source and its time. A settlement's ledger rows are one 'ledger' line; a lapsed back's two rows are one 'back' line.
create temp table ln_ref (who text, src text, at timestamptz);

create function pg_temp.at(n numeric) returns timestamptz language sql immutable as $$ select timestamptz '2026-03-01 00:00:00+00' + n * interval '1 minute' $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;
create function pg_temp.line(who text, src text, n numeric) returns void language sql as $$ insert into ln_ref values (who, src, pg_temp.at(n)) $$;

create function pg_temp.page(account uuid, in_before timestamptz, in_most integer) returns jsonb language plpgsql as $$
declare d jsonb;
begin
  perform tests.become(account);
  d := public.log_page(in_before, in_most);
  perform tests.unbecome();
  return d;
end $$;

-- A page's rows, each with its source and its time. Crowd rows are no line.
create function pg_temp.rows_of(d jsonb) returns table (src text, at timestamptz, r jsonb) language sql as $$
  select s.key, (x ->> case s.key when 'ledger' then 'ends_at' when 'duels' then 'ends_at' when 'packs' then 'bought_at' when 'saves' then 'saved_at' when 'setEnds' then 'ended_at' else 'at' end)::timestamptz, x
    from jsonb_each(d -> 'sources') s cross join lateral jsonb_array_elements(s.value) x where s.key <> 'crowd'
  union all
  select 'scoredAs', (x ->> 'ends_at')::timestamptz, x from jsonb_array_elements(d -> 'scoredAs') x
$$;

-- A page's lines, as ln_ref writes them.
create function pg_temp.lines_of(d jsonb) returns table (src text, at timestamptz) language sql as $$
  with r as (select * from pg_temp.rows_of(d)),
  backs as (select r.at from r where r.src = 'setEnds' and r.r ->> 'ended_by' = 'time')
  select 'ledger', r.at from r where r.src = 'ledger' group by r.r ->> 'settlement', r.at
  union all select 'back', b.at from backs b
  union all select r.src, r.at from r
   where r.src <> 'ledger' and not (r.src = 'setEnds' and r.r ->> 'ended_by' = 'time')
     and not (r.src = 'cards' and r.r ->> 'kind' = 'returned' and r.r ->> 'act' is null and r.at in (select b.at from backs b))
$$;

create function pg_temp.said(src text[], at timestamptz[]) returns text language sql as $$
  select coalesce(string_agg(s || '@' || round(extract(epoch from a - pg_temp.at(0)) / 60, 8)::text, ' ' order by a desc, s), 'none') from unnest(src, at) u(s, a)
$$;

-- One page asked at `cur` with `ask` (which reads as `most`) is exactly what the page rule makes of ln_ref's lines for `who`. Answers the page's `before`.
create function pg_temp.one_page(account uuid, who text, cur timestamptz, ask integer, most integer, label text) returns timestamptz language plpgsql as $$
declare
  d jsonb; total integer; edge timestamptz; lower timestamptz; upper_open boolean := true; want_before timestamptz; instant boolean := false;
  want text; got text;
begin
  d := pg_temp.page(account, cur, ask);
  perform pg_temp.expect(d ? 'before', format('%s: the answer has no `before` key', label));
  select count(*) into total from ln_ref l where l.who = one_page.who and (cur is null or l.at <= cur);
  if total > most then
    select l.at into edge from ln_ref l where l.who = one_page.who and (cur is null or l.at <= cur) order by l.at desc offset most limit 1;
    if exists (select 1 from ln_ref l where l.who = one_page.who and (cur is null or l.at <= cur) and l.at > edge) then
      want_before := edge;
    else
      instant := true;
      if exists (select 1 from ln_ref l where l.who = one_page.who and l.at < edge) then want_before := edge - interval '1 microsecond'; end if;
    end if;
  end if;
  select pg_temp.said(array_agg(l.src), array_agg(l.at)) into want from ln_ref l
   where l.who = one_page.who and (cur is null or l.at <= cur) and (edge is null or (instant and l.at = edge) or (not instant and l.at > edge));
  select pg_temp.said(array_agg(x.src), array_agg(x.at)) into got from pg_temp.lines_of(d) x;
  perform pg_temp.expect(got = want, format('%s: the page at %s, in_most %s, holds the lines [%s], not [%s]', label, coalesce(cur::text, 'null'), coalesce(ask::text, 'null'), got, want));
  perform pg_temp.expect((d ->> 'before')::timestamptz is not distinct from want_before,
    format('%s: the page at %s, in_most %s, answers before = %s, not %s', label, coalesce(cur::text, 'null'), coalesce(ask::text, 'null'), coalesce(d ->> 'before', 'null'), coalesce(want_before::text, 'null')));
  return want_before;
end $$;

-- From the newest to the end, each page held to the rule.
create function pg_temp.walk(account uuid, who text, ask integer, most integer, label text) returns void language plpgsql as $$
declare cur timestamptz; next timestamptz; pages integer := 0;
begin
  loop
    next := pg_temp.one_page(account, who, cur, ask, most, label);
    exit when next is null;
    perform pg_temp.expect(cur is null or next < cur, format('%s: the cursor does not move back from %s', label, cur));
    cur := next;
    pages := pages + 1;
    perform pg_temp.expect(pages < 1000, label || ': the walk does not end');
  end loop;
end $$;

-- An Act planted with triggers off.
create function pg_temp.act(by_character uuid, kind text, in_thread uuid, payload jsonb, target uuid, at timestamptz) returns uuid language sql as $$
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq) values (by_character, kind, in_thread, payload, target, at, nextval('pg_temp.ln_seq')::integer) returning id
$$;

create function pg_temp.ended(play uuid, moment timestamptz) returns uuid language plpgsql as $$
declare written uuid;
begin
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload, created_at)
    select null, 'card_end', p.thread, p.id, '{"why": "reversed", "by": "admin"}', moment from acts p where p.id = play returning id into written;
  perform set_config('kayfabb.card_end_writer', '', true);
  return written;
end $$;

create function pg_temp.set_down(setter uuid, owner uuid, post uuid, moment timestamptz, lapses timestamptz default '2099-01-01Z') returns uuid language plpgsql as $$
declare written uuid; th uuid;
begin
  select p.thread into th from acts p where p.id = post;
  written := tests.act(setter, 'set', th, '{}', post, moment);
  insert into face_down (play, account, card, post, thread, round, ends_at) values (written, owner, 'sweetie', post, th, (select id from settlements order by id limit 1), lapses);
  return written;
end $$;

create function pg_temp.wallet(account uuid, n numeric, kind text default 'grant', settlement bigint default null) returns void language sql as $$
  insert into wallet_events (account, settlement, kind, change, balance_after, ref, at) values (account, settlement, kind, 1, 100, gen_random_uuid(), pg_temp.at(n))
$$;

create function pg_temp.settlement(ends numeric) returns bigint language sql as $$
  insert into settlements (starts_at, ends_at, season, applied_at) values (pg_temp.at(ends) - interval '10 seconds', pg_temp.at(ends), (select min(id) from seasons), pg_temp.at(ends)) returning id
$$;

do $$
declare
  ann uuid := tests.account('ln-ann'); bob uuid := tests.account('ln-bob'); cat uuid := tests.account('ln-cat'); dee uuid := tests.account('ln-dee'); boss uuid := tests.account('ln-admin');
  eve uuid := tests.account('ln-eve'); fay uuid := tests.account('ln-fay'); gus uuid := tests.account('ln-gus'); hal uuid := tests.account('ln-hal'); ivy uuid := tests.account('ln-ivy');
  jay uuid := tests.account('ln-jay'); kit uuid := tests.account('ln-kit'); gil uuid := tests.account('ln-gil'); nobody uuid := tests.account('ln-nobody');
  born timestamptz := '2025-01-01Z';
  a1 uuid := tests.character(ann, 'Ln Ann One', 'alpha', born);
  a2 uuid := tests.character(ann, 'Ln Ann Two', 'alpha', born);
  a3 uuid := tests.character(ann, 'Ln Ann Three', 'alpha', born);
  am uuid := tests.character(ann, 'Ln Moved', 'alpha', born);
  b1 uuid := tests.character(bob, 'Ln Bob', 'alpha', born);
  b2 uuid := tests.character(bob, 'Ln Bob Pounded', 'alpha', born);
  c1 uuid := tests.character(cat, 'Ln Cat', 'alpha', born);
  d1 uuid := tests.character(dee, 'Ln Dee', 'alpha', born);
  i1 uuid := tests.character(ivy, 'Ln Ivy One', 'alpha', born);
  i2 uuid := tests.character(ivy, 'Ln Ivy Two', 'alpha', born);
  j1 uuid := tests.character(jay, 'Ln Jay', 'alpha', born);
  h1 uuid := tests.character(hal, 'Ln Hal', 'alpha', born);
  g1 uuid := tests.character(gil, 'Ln Gil', 'alpha', born);
  modc uuid;
  t uuid := tests.thread('Ln thread');
  t_m uuid := tests.thread('Ln moved thread');
  season bigint := (select min(id) from seasons);
  pa uuid; pa2 uuid; pa3 uuid; pb uuid; pb2 uuid; pm uuid; poll_a uuid; poll_b uuid; turn_old uuid; turn_now uuid; turn_two uuid;
  k6 uuid; k_sv uuid; k_m uuid; k_e uuid; k_d uuid; k_s uuid; k_c uuid; k_same uuid; e_same uuid; set_take uuid; set_pass uuid; set_trap uuid;
  inf uuid; ban_b uuid; letter_stay uuid; file uuid; aw uuid; aw_b uuid; mv uuid;
  s0 bigint; s1 bigint; s2 bigint; s3 bigint; s4 bigint; l bigint; s bigint;
  t_o uuid := tests.thread('Ln old thread'); k_o uuid;
  lo uuid := tests.account('ln-order'); o1 uuid; o2 uuid; op uuid; q1 uuid; q2 uuid;
  d jsonb; e jsonb; got text; want text; i integer; k text; reason text; who_c uuid; cols jsonb;
begin
  insert into admins (account) values (boss);
  insert into move_kinds (key, structural, shapes_board, lasting) values ('moveThread', false, false, true) on conflict (key) do nothing;
  insert into trophy_kinds (key, name, belt) values ('ln-pet', 'Pet', false), ('ln-belt', 'Belt', true), ('ln-belt2', 'Belt Two', true);
  insert into characters (name, staff, staff_kind, debuted_at, created_at) values ('Ln Mod', 'ln-mod', 'persona', born, born) returning id into modc;
  insert into character_profiles (character, title) values (b1, 'A title') on conflict (character) do update set title = 'A title';
  s0 := (select s0x.id from (select pg_temp.settlement(-10000) as id) s0x);

  -- Ann's announced Turns: two for the first character, the later one dated at its class's start; one for the second, whose class has since changed silently.
  insert into class_history (character, class_key, started_at) values (a1, 'beta', '2025-06-01Z');
  turn_old := tests.act(a1, 'announce', t, '{"what": "turn", "class": "beta", "was": "alpha"}', null, '2025-06-01Z');
  insert into class_history (character, class_key, started_at) values (a1, 'alpha', '2025-09-01Z');
  turn_now := tests.act(a1, 'announce', t, '{"what": "turn", "class": "alpha", "was": "beta"}', null, '2025-09-01Z');
  insert into class_history (character, class_key, started_at) values (a2, 'beta', '2025-06-01Z');
  turn_two := tests.act(a2, 'announce', t, '{"what": "turn", "class": "beta", "was": "alpha"}', null, '2025-06-01Z');
  insert into class_history (character, class_key, started_at) values (a2, 'alpha', '2025-09-01Z');

  pa := tests.post(a1, t, 'Ann.', pg_temp.at(0.01));
  pa2 := tests.post(a1, t, 'Ann two.', pg_temp.at(0.02));
  pa3 := tests.post(a1, t, 'Ann three.', pg_temp.at(0.03));
  pb := tests.post(b1, t, 'Bob.', pg_temp.at(0.04));
  pb2 := tests.post(b1, t, 'Bob two.', pg_temp.at(0.05));
  pm := tests.post(am, t, 'Moved.', pg_temp.at(0.06));
  perform tests.post(a1, t_m, 'Ann opens.', pg_temp.at(0.07));
  poll_a := tests.act(a1, 'poll', t, '{"question": "A?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', pa, pg_temp.at(0.08));
  poll_b := tests.act(b1, 'poll', t, '{"question": "B?", "options": ["a", "b"], "pick": 1, "secret": false, "closes_at": "2099-01-01T00:00:00Z"}', pb, pg_temp.at(0.09));

  -- ---- Ann's lines, by minute. ----
  s1 := pg_temp.settlement(1);
  insert into ledger (settlement, account, character, reason, amount) values (s1, ann, a1, 'alpha.one', 5), (s1, ann, a2, 'alpha.one', 6);
  select x.id into l from ledger x where x.settlement = s1 and x.character = a1;
  insert into ledger_shares (ledger, act, quadrant, amount) values (l, pa2, 'excitedPositive', 5);
  perform pg_temp.line('ann', 'ledger', 1);
  perform pg_temp.wallet(ann, 2, 'settlement', s1); perform pg_temp.line('ann', 'wallet', 2);
  k_m := tests.act(c1, 'card', t, '{"card": "sweetie"}', pm, pg_temp.at(2.5)); perform pg_temp.line('ann', 'playsOnMine', 2.5);
  perform pg_temp.wallet(ann, 3, 'crowd', s1); perform pg_temp.line('ann', 'wallet', 3);
  insert into crowd_paid (settlement, account, act, most) values (s1, ann, pa, 10);
  insert into card_ledger (account, card, kind, price, at) values (ann, 'sweetie', 'bought', 5, pg_temp.at(4)); perform pg_temp.line('ann', 'cards', 4);
  k_sv := tests.act(b1, 'card', t, '{"card": "splat"}', pa, pg_temp.at(4.5)); perform pg_temp.line('ann', 'playsOnMine', 4.5);
  k6 := tests.act(d1, 'card', t, '{"card": "sweetie"}', pa3, pg_temp.at(6)); perform pg_temp.line('ann', 'playsOnMine', 6);
  insert into card_texts (play, version, text, created_at) values (k6, pa3, 'Words.', pg_temp.at(7)); perform pg_temp.line('ann', 'writes', 7);
  insert into effect_state (play, state, saved_by, saved_at) values (k_sv, '{"scrub": 1}', a1, pg_temp.at(8)); perform pg_temp.line('ann', 'saves', 8);
  set_take := pg_temp.set_down(a1, ann, pa, pg_temp.at(0.5));
  perform tests.act(a1, 'take_back', t, jsonb_build_object('set', set_take), pa, pg_temp.at(11)); perform pg_temp.line('ann', 'setEnds', 11);
  set_pass := pg_temp.set_down(a1, ann, pa2, pg_temp.at(0.6), pg_temp.at(12)); perform pg_temp.line('ann', 'back', 12);
  set_trap := pg_temp.set_down(b1, bob, pb, pg_temp.at(0.7));
  perform tests.act(b1, 'spring', t, jsonb_build_object('card', 'blot', 'trigger', 'reply', 'outcome', '{}'::jsonb, 'set', set_trap), pb, pg_temp.at(12.5));
  k_c := tests.act(a1, 'card', t, jsonb_build_object('card', 'splat', 'caught', set_trap), pb, pg_temp.at(12.6));
  insert into card_ledger (account, card, kind, act, price, at) values (ann, 'splat', 'played', k_c, 7, pg_temp.at(13));
  perform pg_temp.line('ann', 'cards', 13); perform pg_temp.line('ann', 'caught', 13);
  k_e := tests.act(a1, 'card', t, '{"card": "sweetie"}', pb2, pg_temp.at(1.5));
  perform pg_temp.ended(k_e, pg_temp.at(14)); perform pg_temp.line('ann', 'ended', 14);
  k_d := tests.act(a1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'character', 'character', b1, 'targetName', 'Ln Bob'), pb, pg_temp.at(1.6));
  insert into play_reach (play, reach, "character", ends_at, started_at) values (k_d, 'character', b1, '2099-01-01Z', pg_temp.at(1.6));
  s2 := pg_temp.settlement(17);
  perform set_config('kayfabb.warn_writer', 'on', true);
  ban_b := tests.act(null, 'ban', t, jsonb_build_object('character', b1, 'days', 1, 'until', pg_temp.at(50000), 'season', 1, 'play_act', k_d,
    'duel', jsonb_build_object('card', 'sweetie', 'caster', a1, 'target', b1, 'caster_amount', 2, 'target_amount', 1)), null, pg_temp.at(17));
  perform set_config('kayfabb.warn_writer', '', true);
  insert into duel_sides (play, "character", opens, closes) values (k_d, a1, pg_temp.at(16.8), pg_temp.at(17)), (k_d, b1, pg_temp.at(16.8), pg_temp.at(17));
  insert into duel_results (settlement, play, caster, target, caster_amount, target_amount, target_ban) values (s2, k_d, a1, b1, 2, 1, ban_b);
  perform pg_temp.line('ann', 'duels', 17);
  insert into trophy_awards (trophy, character, by, at) values ('ln-pet', a1, 'admin', pg_temp.at(23)) returning id into aw; perform pg_temp.line('ann', 'cosmetics', 23);
  insert into trophy_reversals (award, at, by) values (aw, pg_temp.at(24), boss); perform pg_temp.line('ann', 'cosmetics', 24);
  perform tests.act(null, 'poll_close', t, '{"by": "admin"}', poll_a, pg_temp.at(26)); perform pg_temp.line('ann', 'pollCloses', 26);
  perform set_config('kayfabb.staff_writer', 'on', true);
  mv := tests.act(modc, 'move', t_m, jsonb_build_object('kind', 'moveThread', 'params', jsonb_build_object('thread', t_m, 'board', (select id from boards where slug = 'the-system'))), null, pg_temp.at(27));
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.line('ann', 'moved', 27);
  k_s := tests.act(a1, 'card', t, '{"card": "sweetie"}', pb, pg_temp.at(1.7));
  s3 := pg_temp.settlement(31);
  insert into scored_as (settlement, "character", class_key, play) values (s3, a1, 'beta', k_s); perform pg_temp.line('ann', 'scoredAs', 31);
  -- A belt lost, a second lost, and that one come back.
  insert into trophy_awards (trophy, character, by, at) values ('ln-belt', a1, 'admin', pg_temp.at(35));
  insert into trophy_awards (trophy, character, by, at) values ('ln-belt', b1, 'admin', pg_temp.at(36));
  insert into trophy_awards (trophy, character, by, at) values ('ln-belt2', a1, 'admin', pg_temp.at(37));
  insert into trophy_awards (trophy, character, by, at) values ('ln-belt2', b1, 'admin', pg_temp.at(38)) returning id into aw_b;
  insert into trophy_reversals (award, at, by) values (aw_b, pg_temp.at(39), boss);
  for i in 35..39 loop perform pg_temp.line('ann', 'cosmetics', i); end loop;
  s4 := pg_temp.settlement(40);
  insert into ledger (settlement, account, character, reason, amount) values (s4, ann, a1, 'alpha.two', 7) returning id into l;
  insert into ledger_shares (ledger, act, quadrant, amount) values (l, pa, 'excitedPositive', 7);
  perform pg_temp.line('ann', 'ledger', 40);
  -- Ann's second character on her first's post: not a play on hers, and an admin's end of it is there once, as cast.
  k_same := tests.act(a2, 'card', t, '{"card": "sweetie"}', pa, pg_temp.at(41));
  e_same := pg_temp.ended(k_same, pg_temp.at(42)); perform pg_temp.line('ann', 'ended', 42);
  perform pg_temp.wallet(ann, 43, 'settlement', s4); perform pg_temp.line('ann', 'wallet', 43);
  -- Bob's wallet row for the same settlement, later: none of Ann's.
  perform pg_temp.wallet(bob, 999, 'settlement', s4);

  -- A card on a thread Ann started, its payload naming no target, so the thread's title is read from `threads`.
  perform tests.post(a1, t_o, 'Ann opens the old thread.', pg_temp.at(0.095));
  k_o := tests.act(c1, 'card', t, jsonb_build_object('card', 'sweetie', 'reach', 'thread', 'thread', t_o), pb, pg_temp.at(33));
  insert into play_reach (play, reach, thread, ends_at, started_at) values (k_o, 'thread', t_o, '2099-01-01Z', pg_temp.at(33));
  perform pg_temp.line('ann', 'playsOnMine', 33);

  -- The moved character changes hands at minute 100; a play on its post afterwards is Bob's.
  perform move_mask(am, bob, pa, pg_temp.at(100));
  perform tests.act(c1, 'card', t, '{"card": "splat"}', pm, pg_temp.at(150));

  -- ---- The other sources, planted with triggers off. ----
  perform set_config('session_replication_role', 'replica', true);
  insert into packs (account, pack, price, contents, source, bought_at) values (ann, 'ln-pack', 5, array['sweetie'], 'bought', pg_temp.at(5)); perform pg_temp.line('ann', 'packs', 5);
  insert into surface_marks (act, play, post, author, character, kind, cells, at) values (gen_random_uuid(), gen_random_uuid(), pb, b1, a1, 'draw', 1, pg_temp.at(9)); perform pg_temp.line('ann', 'draws', 9);
  insert into surface_marks (act, play, post, author, character, kind, cells, at) values (gen_random_uuid(), gen_random_uuid(), pa, a1, b1, 'draw', 1, pg_temp.at(10)); perform pg_temp.line('ann', 'wallsDrawn', 10);
  insert into surface_cuts (wash, draw, took, play, post, washer, drawer, at) values (gen_random_uuid(), gen_random_uuid(), 1, gen_random_uuid(), pb, b1, a1, pg_temp.at(10.5)); perform pg_temp.line('ann', 'draws', 10.5);
  inf := pg_temp.act(null, 'infraction', t, jsonb_build_object('character', a1, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', pa, 'visit_act', null, 'staff', 'ln-mod', 'expires_at', pg_temp.at(50000)), null, pg_temp.at(15));
  perform pg_temp.line('ann', 'infractions', 15);
  perform pg_temp.act(null, 'ban', t, jsonb_build_object('character', a1, 'days', 1, 'until', pg_temp.at(50000), 'season', 1, 'infraction_act', inf), null, pg_temp.at(16)); perform pg_temp.line('ann', 'bans', 16);
  perform pg_temp.act(null, 'infraction', t, jsonb_build_object('character', b1, 'band', 'minor', 'points', 2, 'rule_number', null, 'board', gen_random_uuid(), 'about_act', pa, 'visit_act', null, 'staff', 'ln-mod', 'expires_at', pg_temp.at(50000), 'fall_for', a1, 'fall_play', gen_random_uuid()), null, pg_temp.at(18));
  perform pg_temp.line('ann', 'falls', 18);
  perform pg_temp.act(modc, 'move', t, jsonb_build_object('kind', 'conferGroup', 'params', jsonb_build_object('character', a1, 'group', 'ln-group')), null, pg_temp.at(19)); perform pg_temp.line('ann', 'groupMoves', 19);
  perform pg_temp.act(a1, 'report', t, '{"reason": "r"}', pb, pg_temp.at(20)); perform pg_temp.line('ann', 'reports', 20);
  perform pg_temp.act(a1, 'appeal', t, '{"plea": "No."}', inf, pg_temp.at(21)); perform pg_temp.line('ann', 'appeals', 21);
  insert into random_events (account, character, outcome, item, line, line_text, at) values (ann, a1, 'line', null, 'ln-line', 'a pigeon', pg_temp.at(22)); perform pg_temp.line('ann', 'cosmetics', 22);
  perform pg_temp.act(a1, 'ballot', t, '{"picks": [0]}', poll_b, pg_temp.at(25)); perform pg_temp.line('ann', 'ballots', 25);
  insert into trade_offers (account, posted_at, ends_at) values (ann, pg_temp.at(28), '2099-01-01Z'); perform pg_temp.line('ann', 'trades', 28);
  insert into pound_stays (character, owner, class_key, act, at) values (b2, bob, 'alpha', gen_random_uuid(), pg_temp.at(1)) returning id into letter_stay;
  insert into adoption_files (stay, closes_at) values (letter_stay, '2099-01-01Z') returning id into file;
  insert into adoption_letters (file, account, class_key, body, price, at) values (file, ann, 'alpha', 'Please.', 5, pg_temp.at(29)); perform pg_temp.line('ann', 'letters', 29);
  insert into pound_stays (character, owner, class_key, act, at) values (a3, ann, 'alpha', gen_random_uuid(), pg_temp.at(30)); perform pg_temp.line('ann', 'pound', 30);
  perform set_config('session_replication_role', 'origin', true);

  -- ---- The answer. ----
  d := pg_temp.page(ann, null, 200);
  select string_agg(x.k, ', ') into got from unnest(array['sources', 'shares', 'scoredAs', 'acts', 'states', 'people', 'threads', 'boards', 'standings', 'gives', 'turns', 'season', 'heldSince', 'before', 'newestSettlement']) x(k) where not d ? x.k;
  perform pg_temp.expect(got is null, 'the answer lacks the keys: ' || coalesce(got, ''));
  select string_agg(x.k, ', ') into got from unnest(array['ledger', 'wallet', 'cards', 'packs', 'playsOnMine', 'writes', 'draws', 'wallsDrawn', 'saves', 'setEnds', 'setPasses', 'caught', 'ended', 'infractions', 'bans', 'duels', 'falls', 'groupMoves', 'reports', 'appeals', 'cosmetics', 'crowd', 'ballots', 'pollCloses', 'moved', 'trades', 'letters', 'pound']) x(k) where (d -> 'sources' -> x.k) is null;
  perform pg_temp.expect(got is null, '`sources` lacks the keys: ' || coalesce(got, ''));
  perform pg_temp.expect(d -> 'sources' -> 'setPasses' = '[]'::jsonb, '`setPasses` stays, empty');

  -- Every line, once, and nothing else: with fewer than 200, the first page holds them all.
  select pg_temp.said(array_agg(x.src), array_agg(x.at)) into got from pg_temp.lines_of(d) x;
  select pg_temp.said(array_agg(x.src), array_agg(x.at)) into want from ln_ref x where x.who = 'ann';
  perform pg_temp.expect(got = want, format('Ann''s whole log holds [%s], not [%s]', got, want));
  perform pg_temp.expect(d ->> 'before' is null, 'with fewer lines than asked for, before is null, not ' || coalesce(d ->> 'before', 'null'));
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'ledger') = 3, 'a settlement''s every ledger row is there');
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'crowd') = 1, 'the crowd row is there with its wallet row');
  perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> 'setEnds') = 2 and (select count(*) from jsonb_array_elements(d -> 'sources' -> 'cards') x where x ->> 'kind' = 'returned') = 1, 'a lapsed back gives a cards row and a setEnds row');
  perform pg_temp.expect((select string_agg(x ->> 'side', ',') from jsonb_array_elements(d -> 'sources' -> 'ended') x where x ->> 'card_end' = e_same::text) = 'cast', 'an end of Ann''s own play on her own post is there once, as cast');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(d -> 'sources' -> 'playsOnMine') x where x ->> 'play' = k_same::text), 'her own play on her own post is not in playsOnMine');

  -- A row of a source has the columns it has today.
  cols := jsonb_build_object(
    'ledger', 'amount character ends_at multiplier params reason settlement shares_kept starts_at',
    'wallet', 'at balance_after change floored kind overflow ref settlement',
    'cards', 'act at card kind pack pack_kind pack_source price repriced springs',
    'packs', 'bought_at contents id pack price repriced source',
    'playsOnMine', 'at play post reach target_character target_name',
    'writes', 'at failed opening over play post version',
    'draws', 'act at cells character kind mine play post',
    'wallsDrawn', 'act at cells character kind mine play post',
    'saves', 'play post saved_at',
    'setEnds', 'card ended_at ended_by play post spring',
    'caught', 'at card play post price spring trap',
    'ended', 'at card card_end caster_name character play post_author_name reach side target_name',
    'infractions', 'at band card_relief character emptied_at expires_at fall_play infraction mod_name points post post_seq relief rule rule_number thread',
    'bans', 'against against_amount against_name at ban card character days infraction lifted_at lifted_card own_amount own_until play rule ruling thread until',
    'duels', 'against against_amount against_ban_until against_name amount ban ban_until card character ends_at play settlement starts_at',
    'falls', 'at character infraction mod_name points post post_seq rule taker_name thread',
    'groupMoves', 'at board board_name character check_at demand ended_at ended_by ended_why expires_at group landed_until move office ruled_at ruled_office ruled_until ruling seq thread',
    'reports', 'at character mod_name post post_seq refund report thread verdict verdict_act verdict_at visit_opened',
    'appeals', 'appeal at character hearer_name points_delta post_seq punishment punishment_kind refund ruled_at ruling_act thread verdict',
    'cosmetics', 'at by by_name character copies id item kind line name outcome place season text to_name trophy',
    'crowd', 'act ends_at most settlement starts_at',
    'ballots', 'act at changed character options picks place poll question secret',
    'pollCloses', 'act at character place poll question',
    'moved', 'at character from_board from_name move thread title to_board to_name',
    'trades', 'at ends_at event gave got offer want',
    'letters', (select string_agg(c.column_name, ' ' order by c.column_name collate "C") from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'my_letters'),
    'pound', (select string_agg(c.column_name, ' ' order by c.column_name collate "C") from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'my_pound'));
  for k in select jsonb_object_keys(cols) loop
    perform pg_temp.expect(jsonb_array_length(d -> 'sources' -> k) > 0, format('Ann''s whole log has no `%s` row', k));
    select string_agg(x.c, ' ' order by x.c collate "C") into got from jsonb_object_keys(d -> 'sources' -> k -> 0) x(c);
    perform pg_temp.expect(got = cols ->> k, format('a `%s` row has the columns [%s], not [%s]', k, got, cols ->> k));
  end loop;
  select string_agg(x.c, ' ' order by x.c collate "C") into got from jsonb_object_keys(d -> 'scoredAs' -> 0) x(c);
  perform pg_temp.expect(got = 'card character ends_at named_class play settlement starts_at', 'a scoredAs row''s columns: ' || coalesce(got, 'none'));

  -- ---- Walking. Each page is held to the rule, so nothing comes twice and nothing is missed, and every kind comes on pages asked with a cursor. ----
  perform pg_temp.walk(ann, 'ann', 5, 5, 'walking in fives');
  perform pg_temp.walk(ann, 'ann', 1, 1, 'walking one at a time (two lines of one instant at minute 13)');
  perform pg_temp.walk(ann, 'ann', 17, 17, 'walking in seventeens');
  perform pg_temp.one_page(ann, 'ann', pg_temp.at(25), 200, 200, 'a line at exactly in_before is on the page');
  perform pg_temp.one_page(ann, 'ann', pg_temp.at(25) - interval '1 microsecond', 200, 200, 'a microsecond before a line it is not');

  -- ---- shares, scoredAs, acts, people and turns are the page's. ----
  e := pg_temp.page(ann, null, 5);
  select string_agg(distinct x ->> 'settlement', ',') into got from jsonb_array_elements(e -> 'shares') x;
  perform pg_temp.expect(got = s4::text, format('the newest page holds the shares of its settlement %s alone, not of %s', s4, coalesce(got, 'none')));
  perform pg_temp.expect(jsonb_array_length(e -> 'scoredAs') = 0, 'a page with no scored-as line holds no scoredAs row');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(e -> 'acts') x where x ->> 'id' in (k6::text, k_c::text, k_e::text, k_sv::text, k_m::text)),
    'the newest page''s acts hold an Act that only an older line names');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(e -> 'people') x where x ->> 'id' = d1::text), 'the newest page''s people hold a character only an older line names');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'people') x where x ->> 'id' = am::text), 'a character Ann held and no longer does is in people on every page');

  e := pg_temp.page(ann, pg_temp.at(6), 1);
  select string_agg(w.label, ', ') into got from (values ('the play', k6), ('the post it is on', pa3)) w(label, id) where not exists (select 1 from jsonb_array_elements(e -> 'acts') x where x ->> 'id' = w.id::text);
  perform pg_temp.expect(got is null, 'an older page''s acts lack, for its play on her post: ' || coalesce(got, ''));
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'people') x where x ->> 'id' = d1::text), 'an older page''s people hold the character who played on her post');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'people') x where x ->> 'id' = am::text), 'and the character she once held');
  perform pg_temp.expect(jsonb_array_length(e -> 'shares') = 0, 'a page with no settlement holds no share');
  e := pg_temp.page(ann, pg_temp.at(1), 200);
  select string_agg(distinct x ->> 'settlement', ',') into got from jsonb_array_elements(e -> 'shares') x;
  perform pg_temp.expect(got = s1::text, 'an older page holds its settlement''s shares: ' || coalesce(got, 'none'));
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'acts') x where x ->> 'id' = pa2::text), 'and the Acts they name');
  e := pg_temp.page(ann, pg_temp.at(14), 1);
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'acts') x where x ->> 'id' = k_e::text), 'a page with an ended play holds the play''s Act');

  select string_agg(distinct x.k, ' ') into got from jsonb_array_elements(d -> 'people') p cross join lateral jsonb_object_keys(p) x(k);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(d -> 'people') p where p ? 'profile'), 'people have no `profile`');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(d -> 'people') p where not p ?& array['id', 'name', 'joined', 'staff', 'office', 'group']), 'each of people has id, name, joined, staff, office and group: ' || coalesce(got, 'nobody'));
  select string_agg(w.name, ', ') into got from (values ('Bob', b1), ('Cat', c1), ('Dee', d1), ('the moved character', am)) w(name, id) where not exists (select 1 from jsonb_array_elements(d -> 'people') x where x ->> 'id' = w.id::text);
  perform pg_temp.expect(got is null, 'people of Ann''s whole log lack: ' || coalesce(got, ''));
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(d -> 'people') x where x ->> 'id' in (a1::text, a2::text, a3::text)), 'people are the others, not the caller''s own characters');

  select string_agg(x ->> 'act', ',') into got from jsonb_array_elements(d -> 'turns') x;
  perform pg_temp.expect(got = turn_now::text, format('turns holds only the announced Turn dated at its class''s start (%s), not [%s]', turn_now, coalesce(got, 'none')));
  perform pg_temp.expect((pg_temp.page(ann, pg_temp.at(6), 1) -> 'turns') = (d -> 'turns'), 'turns are the same on an older page');

  -- ---- The turns' Acts on every page; an older page's threads and states. ----
  for i in 1..3 loop
    e := case i when 1 then pg_temp.page(ann, null, 1) when 2 then pg_temp.page(ann, pg_temp.at(6), 1) else pg_temp.page(ann, pg_temp.at(1), 200) end;
    perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'acts') x where x ->> 'id' = turn_now::text), format('the Turn''s Act is in `acts` on every page (page %s)', i));
  end loop;
  e := pg_temp.page(ann, pg_temp.at(33), 1);
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'threads') x where x ->> 'id' = t_o::text), 'an older page''s threads hold the thread its card names');
  e := pg_temp.page(ann, pg_temp.at(8), 1);
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'states') x where x ->> 'play' = k_sv::text), 'an older page''s states hold the state its save line names');

  -- ---- The order of a source's rows: newest first by the source's own time, and within one instant by the same columns as log_page(null)'s. ----
  o1 := tests.character(lo, 'Ln Order One', 'alpha', born);
  o2 := tests.character(lo, 'Ln Order Two', 'alpha', born);
  op := tests.post(o1, t, 'Order.', pg_temp.at(0.098));
  s := pg_temp.settlement(500);
  insert into ledger (settlement, account, character, reason, amount) values (s, lo, greatest(o1, o2), 'alpha.one', 1), (s, lo, least(o1, o2), 'alpha.two', 2), (s, lo, least(o1, o2), 'alpha.one', 3);
  s0 := pg_temp.settlement(400);
  insert into ledger (settlement, account, character, reason, amount) values (s0, lo, o1, 'alpha.one', 4);
  -- Two plays at one instant, under a newer one: by play.
  q1 := tests.act(c1, 'card', t, '{"card": "sweetie"}', op, pg_temp.at(601));
  q2 := tests.act(d1, 'card', t, '{"card": "splat"}', op, pg_temp.at(601));
  k_o := tests.act(c1, 'card', t, '{"card": "splat"}', op, pg_temp.at(602));
  perform set_config('session_replication_role', 'replica', true);
  insert into wallet_events (account, kind, change, balance_after, at) values
    (lo, 'purchase', -1, 100, pg_temp.at(700)), (lo, 'grant', 3, 100, pg_temp.at(700)), (lo, 'grant', 9, 100, pg_temp.at(650)), (lo, 'grant', 2, 100, pg_temp.at(700)), (lo, 'grant', 8, 100, pg_temp.at(750));
  insert into card_ledger (account, card, kind, price, at) values
    (lo, 'sweetie', 'bought', 4, pg_temp.at(700)), (lo, 'sweetie', 'bought', 3, pg_temp.at(700)), (lo, 'splat', 'bought', 6, pg_temp.at(650)), (lo, 'splat', 'bought', 5, pg_temp.at(700));
  perform set_config('session_replication_role', 'origin', true);
  for i in 1..2 loop
    e := case i when 1 then pg_temp.page(lo, null, 200) else pg_temp.page(lo, pg_temp.at(700), 200) end;
    select string_agg(x ->> 'change', ' ' order by n) into got from jsonb_array_elements(e -> 'sources' -> 'wallet') with ordinality y(x, n);
    want := case i when 1 then '8 2 3 -1 9' else '2 3 -1 9' end;
    perform pg_temp.expect(got = want, format('wallet rows come in the order [%s], not [%s]', got, want));
    select string_agg((x ->> 'card') || (x ->> 'price'), ' ' order by n) into got from jsonb_array_elements(e -> 'sources' -> 'cards') with ordinality y(x, n);
    perform pg_temp.expect(got = 'splat5 sweetie3 sweetie4 splat6', format('cards rows come in the order [%s], not [splat5 sweetie3 sweetie4 splat6]', got));
  end loop;
  e := pg_temp.page(lo, null, 200);
  select string_agg(x ->> 'play', ' ' order by n) into got from jsonb_array_elements(e -> 'sources' -> 'playsOnMine') with ordinality y(x, n);
  want := concat_ws(' ', k_o, least(q1, q2), greatest(q1, q2));
  perform pg_temp.expect(got = want, format('playsOnMine rows come in the order [%s], not [%s]', got, want));
  select string_agg(x ->> 'amount', ' ' order by n) into got from jsonb_array_elements(e -> 'sources' -> 'ledger') with ordinality y(x, n);
  want := '3 2 1 4';
  perform pg_temp.expect(got = want, format('ledger rows come newest first, then by character and reason: [%s], not [%s]', got, want));

  -- ---- newestSettlement. ----
  for i in 1..3 loop
    e := case i when 1 then d when 2 then pg_temp.page(ann, null, 1) else pg_temp.page(ann, pg_temp.at(5), 2) end;
    perform pg_temp.expect((e -> 'newestSettlement' ->> 'ends_at')::timestamptz = pg_temp.at(40) and (e -> 'newestSettlement' ->> 'from')::timestamptz = pg_temp.at(43),
      format('whatever page is asked for, newestSettlement is ends_at %s, from %s, not %s', pg_temp.at(40), pg_temp.at(43), coalesce((e -> 'newestSettlement')::text, 'absent')));
  end loop;
  e := pg_temp.page(ann, (d -> 'newestSettlement' ->> 'from')::timestamptz, 200);
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(e -> 'sources' -> 'ledger') x where x ->> 'settlement' = s4::text)
    and exists (select 1 from jsonb_array_elements(e -> 'sources' -> 'wallet') x where x ->> 'settlement' = s4::text), 'a page asked with `from` holds that settlement and its wallet row');

  -- ---- Ties. ----
  perform set_config('session_replication_role', 'replica', true);
  -- Gus: three newer lines, four of one instant (two sources), three older.
  foreach i in array array[103, 102, 101, 100, 100, 99, 98, 97] loop perform pg_temp.wallet(gus, i); perform pg_temp.line('gus', 'wallet', i); end loop;
  for i in 1..2 loop
    insert into packs (account, pack, price, contents, source, bought_at) values (gus, 'ln-pack', 5, array['sweetie'], 'bought', pg_temp.at(100)); perform pg_temp.line('gus', 'packs', 100);
  end loop;
  -- Eve: seven of one instant and nothing older. Kit: 230 of one instant and one older.
  for i in 1..7 loop perform pg_temp.wallet(eve, 100); perform pg_temp.line('eve', 'wallet', 100); end loop;
  for i in 1..230 loop perform pg_temp.wallet(kit, 100); perform pg_temp.line('kit', 'wallet', 100); end loop;
  perform pg_temp.wallet(kit, 90); perform pg_temp.line('kit', 'wallet', 90);
  -- Fay: 210 lines of two sources, turn and turn about.
  for i in 1..105 loop
    perform pg_temp.wallet(fay, 1000 - 2 * i); perform pg_temp.line('fay', 'wallet', 1000 - 2 * i);
    insert into card_ledger (account, card, kind, price, at) values (fay, 'sweetie', 'bought', 5, pg_temp.at(999 - 2 * i)); perform pg_temp.line('fay', 'cards', 999 - 2 * i);
  end loop;
  -- Jay: three lapsed backs (each two rows, one line) and three wallet rows.
  for i in 1..3 loop
    perform pg_temp.wallet(jay, 60 + i); perform pg_temp.line('jay', 'wallet', 60 + i);
  end loop;
  perform set_config('session_replication_role', 'origin', true);
  for i in 1..3 loop
    perform pg_temp.set_down(j1, jay, tests.post(j1, t, 'Jay ' || i, pg_temp.at(50 + i)), pg_temp.at(51 + i), pg_temp.at(70 + i)); perform pg_temp.line('jay', 'back', 70 + i);
  end loop;
  -- Ivy: one settlement of eight ledger rows under four wallet rows, over one older line.
  s := pg_temp.settlement(200);
  foreach who_c in array array[i1, i2] loop
    foreach reason in array array['alpha.one', 'alpha.two', 'alpha.three', 'alpha.four'] loop
      insert into ledger (settlement, account, character, reason, amount) values (s, ivy, who_c, reason, 1);
    end loop;
  end loop;
  perform pg_temp.line('ivy', 'ledger', 200);
  for i in 201..204 loop perform pg_temp.wallet(ivy, i); perform pg_temp.line('ivy', 'wallet', i); end loop;
  perform pg_temp.wallet(ivy, 150); perform pg_temp.line('ivy', 'wallet', 150);

  perform pg_temp.walk(gus, 'gus', 5, 5, 'ties across the edge');
  perform pg_temp.walk(gus, 'gus', 3, 3, 'an instant of more lines than in_most, under newer lines');
  perform pg_temp.walk(eve, 'eve', 5, 5, 'more lines than in_most at one instant, nothing older');
  perform pg_temp.walk(kit, 'kit', null, 200, 'more than 200 lines at one instant');
  perform pg_temp.expect(jsonb_array_length(pg_temp.page(kit, null, 200) -> 'sources' -> 'wallet') = 230, 'every one of the 230 rows of one instant is on its page');

  -- ---- in_most: below 1 is 1, over 200 is 200, null is 200. ----
  perform pg_temp.one_page(fay, 'fay', null, 200, 200, '210 lines at 200');
  perform pg_temp.one_page(fay, 'fay', null, null, 200, 'in_most null is 200');
  perform pg_temp.one_page(fay, 'fay', null, 500, 200, 'in_most over 200 is 200');
  perform pg_temp.one_page(fay, 'fay', null, 0, 1, 'in_most 0 is 1');
  perform pg_temp.one_page(fay, 'fay', null, -3, 1, 'in_most below 0 is 1');
  perform pg_temp.walk(fay, 'fay', 200, 200, 'walking 210 lines');

  -- ---- What is one line. ----
  perform pg_temp.one_page(jay, 'jay', null, 6, 6, 'three lapsed backs and three rows are six lines');
  perform pg_temp.walk(jay, 'jay', 2, 2, 'lapsed backs walked in twos');
  perform pg_temp.one_page(ivy, 'ivy', null, 5, 5, 'a settlement''s eight rows are one line');
  perform pg_temp.expect(jsonb_array_length(pg_temp.page(ivy, null, 5) -> 'sources' -> 'ledger') = 8, 'all eight of its rows are on the page');
  perform pg_temp.walk(ivy, 'ivy', 2, 2, 'a settlement walked in twos');

  -- ---- newestSettlement: none, crowd pay alone, and a wallet row older than the settlement's end. ----
  e := pg_temp.page(eve, null, 5);
  perform pg_temp.expect(e ? 'newestSettlement' and e -> 'newestSettlement' = 'null'::jsonb, 'with no ledger line and no crowd pay newestSettlement is null, not ' || coalesce((e -> 'newestSettlement')::text, 'absent'));
  s := pg_temp.settlement(300);
  insert into ledger (settlement, account, character, reason, amount) values (s, hal, h1, 'alpha.one', 1);
  s := pg_temp.settlement(310);
  perform set_config('session_replication_role', 'replica', true);
  perform pg_temp.wallet(hal, 311, 'crowd', s);
  insert into crowd_paid (settlement, account, act, most) values (s, hal, pa, 10);
  perform set_config('session_replication_role', 'origin', true);
  e := pg_temp.page(hal, pg_temp.at(1), 5);
  perform pg_temp.expect((e -> 'newestSettlement' ->> 'ends_at')::timestamptz = pg_temp.at(310) and (e -> 'newestSettlement' ->> 'from')::timestamptz = pg_temp.at(311),
    'a settlement that holds only crowd pay is the newest, asked from a page before it: ' || coalesce((e -> 'newestSettlement')::text, 'absent'));
  s := pg_temp.settlement(320);
  insert into ledger (settlement, account, character, reason, amount) values (s, gil, g1, 'alpha.one', 1);
  perform pg_temp.wallet(gil, 319, 'settlement', s);
  e := pg_temp.page(gil, null, 5);
  perform pg_temp.expect((e -> 'newestSettlement' ->> 'ends_at')::timestamptz = pg_temp.at(320) and (e -> 'newestSettlement' ->> 'from')::timestamptz = pg_temp.at(320),
    'from is the later of ends_at and the wallet rows'' times: ' || coalesce((e -> 'newestSettlement')::text, 'absent'));

  -- ---- The caller's alone. ----
  e := pg_temp.page(nobody, null, 200);
  perform pg_temp.expect((select count(*) from pg_temp.rows_of(e)) = 0 and e ->> 'before' is null and e -> 'newestSettlement' = 'null'::jsonb, 'a player with nothing is answered nothing');
  e := pg_temp.page(bob, null, 200);
  select string_agg(distinct x.src, ',') into got from pg_temp.rows_of(e) x
   where x.src in ('ledger', 'wallet', 'cards', 'packs', 'ballots', 'trades', 'letters', 'falls', 'reports', 'appeals', 'saves', 'writes', 'pollCloses', 'moved')
     and x.at between pg_temp.at(0) and pg_temp.at(50);
  perform pg_temp.expect(got is null, 'Bob''s log holds rows of Ann''s in: ' || coalesce(got, ''));
  -- The play on the moved character's post after it moved is Bob's line, not Ann's (her walks above do not have it).
  perform pg_temp.expect(exists (select 1 from pg_temp.rows_of(e) x where x.src = 'playsOnMine' and x.at = pg_temp.at(150)), 'the play after the move is the new holder''s');
  perform pg_temp.expect(not exists (select 1 from pg_temp.rows_of(e) x where x.src = 'playsOnMine' and x.at = pg_temp.at(2.5)), 'and the play before it is not');
end $$;
