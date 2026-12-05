-- The staff recap, step 1, Task 3 (supabase/migrations/0473_staff_recap.sql; docs/plans/2026-12-04-staff-recap-plan.md; design docs/plans/2026-12-04-staff-recap-design.md, sections 4 to 7 and 10).
-- The append-only staff_days table and the recap's reads, all for the service role alone:
--
--   1. staff_days                 an UPDATE, a DELETE and a TRUNCATE are refused (even from a session in replica mode); the table's own checks refuse a written row with no entry, a quiet row with a reason, a written row with no stance;
--                                 row security is on and no API role reads it.
--   2. staff_day_record           the persona's Acts of [since, until) with their plays (and who played them), reactions and answers; the threads it acted in, capped, with the most reacted posts of others shown; the crowd (the
--                                 window's reactions on its Acts by quadrant, less an Act with a live totals veil, the top five); the counts the quiet test reads. Never a hidden Act. The same answer with every
--                                 reactor's account and character swapped, and no body of these functions names a reactor, an owner or a class.
--   3. site_activity              the window's public posts, the median of the whole UTC days since the season began (a day with no post counts as 0).
--   4. staff_day_last             where the next window starts: the newest row that is not failed.
--   5. apply_recap                one transaction: the row and, for a written day, the memory and the profile, filtered as apply_meeting filters the Boss's; a second call writes nothing and answers false; refusals (22023).
--   6. staff_diary                the last written days, oldest first, each item's Act read from the board as it shows it now (an edit changes the words, a hidden Act reads null, a card's play is in the plays' shape).
--   7. staff_loose_ends           the newest written row's loose ends with their facts: carried over rows, the newest answer (not the persona's own; one read however busy the thread), the stale one left out, the last day marked.
--   8. staff_day_done             whether a row exists for a meeting.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;

-- The SQLSTATE and message a statement is refused with (null when it ran). The statement runs in a block of its own, so what it wrote before it was refused is given back.
create function pg_temp.coded(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- A reaction, as react writes it (the row and the tally), dated `at`.
create function pg_temp.react(target uuid, by_character uuid, by_account uuid, which text, n integer, at timestamptz) returns void language plpgsql as $$
begin
  insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at) values (target, by_character, by_account, which, n, at);
  insert into reaction_tallies as t (act, kind, count) values (target, which, 1) on conflict (act, kind) do update set count = t.count + 1;
end $$;

-- A meeting for a slot, closed ok as the meeting's own close leaves it.
create function pg_temp.meet(slot timestamptz) returns bigint language plpgsql as $$
declare m bigint;
begin
  m := (begin_meeting(slot) ->> 'meeting')::bigint;
  update meetings set finished_at = now(), outcome = 'ok' where id = m;
  return m;
end $$;

-- The day `apply_recap` is given: the window, the four counts, the weight and the outcome, and what a written day adds.
create function pg_temp.day(since timestamptz, until timestamptz, outcome text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('since', since, 'until', until, 'counts', jsonb_build_object('excitedPositive', 1, 'excitedNegative', 0, 'calmPositive', 2, 'boredNegative', 0),
    'weight', case when outcome = 'quiet' then 'quiet' else 'ordinary' end, 'outcome', outcome) || extra
$$;
create function pg_temp.written(since timestamptz, until timestamptz, items jsonb, loose jsonb default '[]', extra jsonb default '{}') returns jsonb language sql as $$
  select pg_temp.day(since, until, 'written', jsonb_build_object('stance', 'shrug', 'about', null, 'reason', 'Unmoved.', 'entry', jsonb_build_object('items', items, 'feeling', 'Fine.'), 'loose', loose) || extra)
$$;

create function pg_temp.cards() returns void language plpgsql as $$
begin
  insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, stack) values
    ('srsplat', 'Sr Splat', 'salty', 'common', 'cast', null, '{post}', null, 8)
  on conflict (key) do nothing;
end $$;
select pg_temp.cards();

create function pg_temp.hide(post uuid, admin uuid) returns void language sql as $$
  insert into conduct_decisions (version_act, post, admin, outcome) values (post, post, admin, 'hide')
$$;

-- ============================================================================================ 1. staff_days ====
do $$
declare
  m bigint;
  t timestamptz := '2026-11-09T09:23:00Z';
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Sr Table', 'sr-table', 'persona', now());
  m := pg_temp.meet(t);
  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, entry, loose)
  values ('sr-table', m, t - interval '1 day', t, 1, 0, 2, 0, 'ordinary', 'written', 'shrug', '{"items": [], "feeling": "Fine."}', '[]');

  perform pg_temp.expect(pg_temp.coded('update staff_days set reason = ''x'' where staff = ''sr-table''') like '55000%', 'an UPDATE of staff_days is refused: ' || coalesce(pg_temp.coded('update staff_days set reason = ''x'' where staff = ''sr-table'''), 'it ran'));
  perform pg_temp.expect(pg_temp.coded('delete from staff_days where staff = ''sr-table''') like '55000%', 'a DELETE of staff_days is refused: ' || coalesce(pg_temp.coded('delete from staff_days where staff = ''sr-table'''), 'it ran'));
  perform pg_temp.expect(pg_temp.coded('truncate staff_days') like '55000%', 'a TRUNCATE of staff_days is refused: ' || coalesce(pg_temp.coded('truncate staff_days'), 'it ran'));
  -- Stood down for a restore (replica mode), the pair still fires: it is `enable always`.
  set local session_replication_role = replica;
  perform pg_temp.expect(pg_temp.coded('delete from staff_days where staff = ''sr-table''') like '55000%', 'a DELETE in replica mode is refused too');
  perform pg_temp.expect(pg_temp.coded('truncate staff_days') like '55000%', 'a TRUNCATE in replica mode is refused too');
  set local session_replication_role = origin;
  perform pg_temp.expect((select count(*) from staff_days where staff = 'sr-table') = 1, 'the row is still there');

  -- The table's own checks.
  perform pg_temp.expect(pg_temp.coded(format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance)
    values ('sr-table', %s, now() - interval '1 day', now(), 0, 0, 0, 0, 'ordinary', 'written', 'shrug')$q$, m)) like '23%', 'a written row with no entry is refused');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, entry, loose)
    values ('sr-table', %s, now() - interval '1 day', now(), 0, 0, 0, 0, 'ordinary', 'written', '{"items": [], "feeling": "x"}', '[]')$q$, m)) like '23%', 'a written row with no stance is refused');
  perform pg_temp.expect((select count(*) from staff_days) = 1, 'only the row there was');
end $$;

-- A quiet row with a reason, an `about` or loose ends; a failed row with an entry; a window that ends where it starts; a negative count; a stance outside the list; a reason of 201 characters.
do $$
declare
  m bigint := pg_temp.meet('2026-11-09T10:23:00Z');
  head text := format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, %%s) values ('sr-table', %s, '2026-11-08T10:23:00Z', %%s, 0, 0, 0, 0, %%s)$q$, m);
begin
  perform pg_temp.expect(pg_temp.coded(format(head, 'reason', '''2026-11-09T10:23:00Z''', '''quiet'', ''quiet'', ''why''')) like '23514%', 'a quiet row with a reason is refused: ' || coalesce(pg_temp.coded(format(head, 'reason', '''2026-11-09T10:23:00Z''', '''quiet'', ''quiet'', ''why''')), 'it ran'));
  perform pg_temp.expect(pg_temp.coded(format(head, 'loose', '''2026-11-09T10:23:00Z''', '''quiet'', ''quiet'', ''[]''::jsonb')) like '23514%', 'a quiet row with loose ends is refused');
  perform pg_temp.expect(pg_temp.coded(format(head, 'entry', '''2026-11-09T10:23:00Z''', '''ordinary'', ''failed'', ''{}''::jsonb')) like '23514%', 'a failed row with an entry is refused');
  perform pg_temp.expect(pg_temp.coded(format(head, 'reason', '''2026-11-08T10:23:00Z''', '''quiet'', ''quiet'', null')) like '23514%', 'a window that ends where it starts is refused');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome)
    values ('sr-table', %s, '2026-11-08T10:23:00Z', '2026-11-09T10:23:00Z', -1, 0, 0, 0, 'quiet', 'quiet')$q$, m)) like '23514%', 'a negative count is refused');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, entry, loose)
    values ('sr-table', %s, '2026-11-08T10:23:00Z', '2026-11-09T10:23:00Z', 0, 0, 0, 0, 'ordinary', 'written', 'sulk', '{"items": [], "feeling": "x"}', '[]')$q$, m)) like '23514%', 'a stance outside the list is refused');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, reason, entry, loose)
    values ('sr-table', %s, '2026-11-08T10:23:00Z', '2026-11-09T10:23:00Z', 0, 0, 0, 0, 'ordinary', 'written', 'shrug', %L, '{"items": [], "feeling": "x"}', '[]')$q$, m, repeat('r', 201))) like '23514%', 'a reason of 201 characters is refused');
  perform pg_temp.expect(pg_temp.coded(format($q$insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome)
    values ('sr-table', %s, '2026-11-08T10:23:00Z', '2026-11-09T10:23:00Z', 0, 0, 0, 0, 'quiet', 'quiet')$q$, m)) is null, 'a quiet row with nothing is the shape that is accepted');
end $$;

-- Who reads the table: nobody through the API.
do $$
declare r text;
begin
  perform pg_temp.expect((select relrowsecurity from pg_class where oid = 'staff_days'::regclass), 'staff_days has row security on');
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_table_privilege(r, 'staff_days', 'select,insert,update,delete,truncate'), r || ' reaches staff_days');
  end loop;
  perform pg_temp.expect((select count(*) from pg_trigger where tgrelid = 'staff_days'::regclass and not tgisinternal and tgenabled = 'A') = 2, 'staff_days has its two append-only triggers, enabled always');
end $$;

-- ===================================================================================================== grants ====
-- The seven reads and writes are the service role's alone, each a security definer with its search_path pinned and ending in pg_temp; their helpers are no role's.
do $$
declare
  fns text[] := array['staff_day_record(text, timestamptz, timestamptz, jsonb)', 'site_activity(timestamptz, timestamptz, timestamptz)', 'staff_day_last(text)', 'apply_recap(bigint, text, jsonb, jsonb, jsonb)',
    'staff_diary(text, integer, timestamptz)', 'staff_loose_ends(text, timestamptz, integer)', 'staff_day_done(bigint, text)'];
  f text; r text;
begin
  foreach f in array fns loop
    foreach r in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' may execute ' || f);
    end loop;
    perform pg_temp.expect(has_function_privilege('service_role', f, 'execute'), 'service_role may not execute ' || f);
    perform pg_temp.expect((select p.prosecdef from pg_proc p where p.oid = f::regprocedure), f || ' is security definer');
    perform pg_temp.expect((select coalesce(p.proconfig::text, '') ~ 'search_path=.*pg_temp' from pg_proc p where p.oid = f::regprocedure), f || ' pins a search_path that ends in pg_temp: ' || (select coalesce(p.proconfig::text, 'none') from pg_proc p where p.oid = f::regprocedure));
  end loop;
  -- Every function this migration adds beyond those seven is for no API role at all.
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('staff_extras', 'staff_answers', 'staff_act_shapes', 'staff_excerpt') loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' may execute the helper ' || f);
    end loop;
  end loop;
end $$;

-- ===================================================================================== 2. staff_day_record ====
create temp table fx (k text primary key, v jsonb);
grant all on fx to public;

do $$
declare
  base timestamptz := '2026-11-10T09:00:00Z';
  until_t timestamptz := '2026-11-11T09:00:00Z';
  acc_ann uuid := tests.account('sr-ann'); acc_bob uuid := tests.account('sr-bob'); acc_cat uuid := tests.account('sr-cat'); acc_dee uuid := tests.account('sr-dee');
  acc_eve uuid := tests.account('sr-eve'); acc_fay uuid := tests.account('sr-fay'); adm uuid := tests.account('sr-adm');
  ann uuid := tests.character(acc_ann, 'Sr Ann'); bob uuid := tests.character(acc_bob, 'Sr Bob'); cat uuid := tests.character(acc_cat, 'Sr Cat'); dee uuid := tests.character(acc_dee, 'Sr Dee');
  eve uuid := tests.character(acc_eve, 'Sr Eve'); fay uuid := tests.character(acc_fay, 'Sr Fay');
  boss uuid;
  t1 uuid := tests.thread('Sr One'); t2 uuid := tests.thread('Sr Two'); t3 uuid := tests.thread('Sr Three'); t4 uuid := tests.thread('Sr Four, not acted in');
  px uuid; p1 uuid; p2 uuid; p3 uuid; a0 uuid; a1 uuid; a2 uuid; a3 uuid; a4 uuid; ah uuid; bh uuid; d3 uuid; b_at_until uuid; fo uuid; play1 uuid; play2 uuid;
begin
  insert into admins (account) values (adm);
  insert into settings (key, value) values ('digestExcerptChars', '12') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Sr Boss', 'sr-boss', 'persona', now()) returning id into boss;
  perform set_config('kayfabb.staff_writer', 'on', true);

  -- Every Act is written in the order of its time (a thread numbers its Acts as they are written, and "after it in its thread" is that number).
  -- The Boss's Acts: one before the window, three in it, a later one of its own in the first thread, one hidden, one exactly at `until`. Others': a post before P1, a quote of P1, a later post, a hidden post,
  -- one after the window, a reply in the third thread and a post in a thread the Boss never acted in.
  px := tests.post(boss, t1, 'Before the window.', base - interval '2 hours');
  a0 := tests.post(cat, t1, 'Before P1, after the first.', base + interval '30 minutes');
  p1 := tests.post(boss, t1, 'The System is pleased with itself today.', base + interval '1 hour');
  p2 := tests.post(boss, t2, 'Veiled totals.', base + interval '2 hours');
  a1 := tests.post(cat, t1, 'Quoting the Boss.', base + interval '3 hours');
  insert into quote_refs (act, quoted) values (a1, p1);
  fo := tests.post(ann, t4, 'Elsewhere.', base + interval '3 hours');
  a2 := tests.post(dee, t1, 'Later in the thread.', base + interval '4 hours');
  ah := tests.post(eve, t1, 'Hidden words.', base + interval '5 hours');
  p3 := tests.post(boss, t3, 'Third thread.', base + interval '5 hours');
  a3 := tests.post(boss, t1, 'The Boss answers itself.', base + interval '6 hours');
  bh := tests.post(boss, t1, 'Boss hidden words.', base + interval '7 hours');
  d3 := tests.post(dee, t3, 'Reply in three.', base + interval '7 hours');
  b_at_until := tests.post(boss, t1, 'At the end.', until_t);
  a4 := tests.post(fay, t1, 'After the window.', until_t + interval '1 hour');
  perform pg_temp.hide(ah, adm);
  perform pg_temp.hide(bh, adm);

  -- Plays: Bob's card on P1 (and one more on P2, under the veil below).
  play1 := tests.act(bob, 'card', t1, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), p1, base + interval '2 hours');
  play2 := tests.act(bob, 'card', t2, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), p2, base + interval '3 hours');
  insert into post_veils (play, post, veil, author, caster_account, ends_at) values (play2, p2, 'totals', boss, acc_bob, now() + interval '2 days');

  -- Reactions on the Boss's Acts. In the window and counted: R1 up (cat) and R2 boo (dee) and R5 meh (bob, exactly at `since`) on P1, a wow on PX, an up on P3. Not counted: an up before the window, a calm exactly at `until`,
  -- and two ups on the veiled P2.
  perform pg_temp.react(p1, cat, acc_cat, 'up', 1, base + interval '3 hours');
  perform pg_temp.react(p1, dee, acc_dee, 'boo', 1, base + interval '4 hours');
  perform pg_temp.react(p1, bob, acc_bob, 'meh', 1, base);
  perform pg_temp.react(p1, eve, acc_eve, 'up', 1, base - interval '1 hour');
  perform pg_temp.react(p1, fay, acc_fay, 'calm', 1, until_t);
  perform pg_temp.react(px, cat, acc_cat, 'wow', 1, base + interval '1 hour');
  perform pg_temp.react(p3, cat, acc_cat, 'up', 2, base + interval '6 hours');
  perform pg_temp.react(p2, cat, acc_cat, 'up', 3, base + interval '3 hours');
  perform pg_temp.react(p2, dee, acc_dee, 'up', 2, base + interval '4 hours');
  -- Reactions on others' posts: A1 two, A2 one and A0 one (A2 the newer of the two that tie), none on D3.
  perform pg_temp.react(a1, eve, acc_eve, 'up', 3, base + interval '4 hours'); perform pg_temp.react(a1, fay, acc_fay, 'up', 3, base + interval '4 hours');
  perform pg_temp.react(a2, eve, acc_eve, 'boo', 4, base + interval '5 hours');
  perform pg_temp.react(a0, fay, acc_fay, 'boo', 4, base + interval '5 hours');
  -- Its notes: two in the window, one before, one at `until`.
  insert into staff_notes (staff, act, body, at) values ('sr-boss', p1, 'In window.', base + interval '1 hour'), ('sr-boss', p3, 'In window too.', base + interval '5 hours'),
    ('sr-boss', px, 'Before.', base - interval '1 hour'), ('sr-boss', p3, 'At until.', until_t);

  insert into fx values ('boss', to_jsonb(boss)), ('t1', to_jsonb(t1)), ('t2', to_jsonb(t2)), ('t3', to_jsonb(t3)), ('p1', to_jsonb(p1)), ('p2', to_jsonb(p2)), ('p3', to_jsonb(p3)), ('px', to_jsonb(px)), ('a0', to_jsonb(a0)),
    ('a1', to_jsonb(a1)), ('a2', to_jsonb(a2)), ('a3', to_jsonb(a3)), ('a4', to_jsonb(a4)), ('ah', to_jsonb(ah)), ('bh', to_jsonb(bh)), ('d3', to_jsonb(d3)), ('b_at_until', to_jsonb(b_at_until)), ('fo', to_jsonb(fo)),
    ('play1', to_jsonb(play1)), ('play2', to_jsonb(play2)), ('ann', to_jsonb(ann)), ('bob', to_jsonb(bob)), ('cat', to_jsonb(cat)), ('dee', to_jsonb(dee));
end $$;

do $$
declare
  base timestamptz := '2026-11-10T09:00:00Z';
  until_t timestamptz := '2026-11-11T09:00:00Z';
  caps jsonb := '{"threadsMost": 2, "postsMost": 2, "repliesMost": 5}';
  r jsonb; e jsonb; th jsonb;
  p1 text := (select v #>> '{}' from fx where k = 'p1'); p2 text := (select v #>> '{}' from fx where k = 'p2'); p3 text := (select v #>> '{}' from fx where k = 'p3'); px text := (select v #>> '{}' from fx where k = 'px');
  a0 text := (select v #>> '{}' from fx where k = 'a0'); a1 text := (select v #>> '{}' from fx where k = 'a1'); a2 text := (select v #>> '{}' from fx where k = 'a2'); a3 text := (select v #>> '{}' from fx where k = 'a3');
  a4 text := (select v #>> '{}' from fx where k = 'a4'); ah text := (select v #>> '{}' from fx where k = 'ah'); bh text := (select v #>> '{}' from fx where k = 'bh'); d3 text := (select v #>> '{}' from fx where k = 'd3');
  b_at_until text := (select v #>> '{}' from fx where k = 'b_at_until'); fo text := (select v #>> '{}' from fx where k = 'fo');
  t1 text := (select v #>> '{}' from fx where k = 't1'); t2 text := (select v #>> '{}' from fx where k = 't2'); t3 text := (select v #>> '{}' from fx where k = 't3');
  play1 text := (select v #>> '{}' from fx where k = 'play1'); cat text := (select v #>> '{}' from fx where k = 'cat'); dee text := (select v #>> '{}' from fx where k = 'dee'); boss text := (select v #>> '{}' from fx where k = 'boss');
  ids text[];
begin
  r := staff_day_record('sr-boss', base, until_t, caps);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['acts', 'answered', 'crowd', 'notes', 'threads', 'wrote'], 'the record keys: ' || (select string_agg(k, ',') from jsonb_object_keys(r) k));

  -- Its Acts of the window as the board shows them: P1, P2, P3 and its own later post, in order; not the one before, the one at `until` (the window is [since, until)) or the hidden one.
  ids := array(select a ->> 'act' from jsonb_array_elements(r -> 'acts') a);
  perform pg_temp.expect(ids = array[p1, p2, p3, a3], 'the Acts of the window, in order: ' || array_to_string(ids, ','));
  perform pg_temp.expect(r::text !~ 'Boss hidden words' and r::text !~ 'Hidden words' and r::text !~ bh and r::text !~ ah, 'a hidden Act is shown: ' || r::text);
  perform pg_temp.expect(r::text !~ 'After the window' and r::text !~ a4 and r::text !~ b_at_until and r::text !~ fo, 'an Act outside the window or the thread is shown');
  e := r -> 'acts' -> 0;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e) k) = array['act', 'answers', 'at', 'kind', 'plays', 'reactions', 'seq', 'text', 'thread', 'title'], 'an Act''s keys: ' || (select string_agg(k, ',') from jsonb_object_keys(e) k));
  perform pg_temp.expect(e ->> 'kind' = 'post' and e ->> 'thread' = t1 and e ->> 'title' = 'Sr One' and (e ->> 'seq')::integer = (select seq from acts where id = p1::uuid) and (e ->> 'at')::timestamptz = base + interval '1 hour',
    'the first Act''s place: ' || e::text);
  perform pg_temp.expect(e ->> 'text' = 'The System i', 'the words are the digest''s excerpt (digestExcerptChars = 12): ' || (e ->> 'text'));

  -- Its plays, with the player who played it, as the thread reader's posts carry them; its reactions by kind, the public counts.
  perform pg_temp.expect(jsonb_array_length(e -> 'plays') = 1 and e -> 'plays' -> 0 ->> 'play' = play1 and e -> 'plays' -> 0 ->> 'by' = 'Sr Bob' and e -> 'plays' -> 0 ->> 'card' = 'srsplat', 'the play on P1: ' || (e -> 'plays')::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e -> 'plays' -> 0) k) = array['at', 'by', 'card', 'config', 'covered', 'play', 'state', 'text'], 'a play''s keys are the thread reader''s: ' || (e -> 'plays' -> 0)::text);
  perform pg_temp.expect(e -> 'reactions' = '{"up": 2, "boo": 1, "meh": 1, "calm": 1}'::jsonb, 'P1''s reactions by kind (all, as the board shows them): ' || (e -> 'reactions')::text);
  perform pg_temp.expect(r -> 'acts' -> 1 -> 'reactions' = '{}'::jsonb, 'the veiled post shows no reactions: ' || (r -> 'acts' -> 1 -> 'reactions')::text);
  perform pg_temp.expect(r -> 'acts' -> 2 -> 'plays' = '[]'::jsonb, 'P3 has no plays');

  -- Its answers: the quote and the later post, newest first, not its own later post, not the post before it, not the hidden one, not one after the window.
  perform pg_temp.expect((select array_agg(a ->> 'act') from jsonb_array_elements(e -> 'answers') a) = array[a2, a1], 'P1''s answers, newest first: ' || (e -> 'answers')::text);
  perform pg_temp.expect(e -> 'answers' -> 1 -> 'quotes' = 'true'::jsonb and e -> 'answers' -> 0 -> 'quotes' = 'false'::jsonb and e -> 'answers' -> 1 ->> 'name' = 'Sr Cat' and e -> 'answers' -> 0 ->> 'name' = 'Sr Dee'
    and e -> 'answers' -> 1 ->> 'character' = cat and e -> 'answers' -> 0 ->> 'character' = dee and (e -> 'answers' -> 0 ->> 'at')::timestamptz = base + interval '4 hours' and e -> 'answers' -> 1 ->> 'text' = 'Quoting the ',
    'an answer''s fields: ' || (e -> 'answers')::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(e -> 'answers' -> 0) k) = array['act', 'at', 'character', 'name', 'quotes', 'text'], 'an answer''s keys');
  perform pg_temp.expect(jsonb_array_length(staff_day_record('sr-boss', base, until_t, '{"threadsMost": 2, "postsMost": 2, "repliesMost": 1}') -> 'acts' -> 0 -> 'answers') = 1
    and staff_day_record('sr-boss', base, until_t, '{"threadsMost": 2, "postsMost": 2, "repliesMost": 1}') -> 'acts' -> 0 -> 'answers' -> 0 ->> 'act' = a2, 'repliesMost caps the answers at the newest');

  -- The threads: the Boss acted in t1, t2 and t3; two are kept (threadsMost), by the Boss's newest Act there: t1 (its post at +6h), then t3 (+5h).
  perform pg_temp.expect((select array_agg(x ->> 'thread') from jsonb_array_elements(r -> 'threads') x) = array[t1, t3], 'the threads, capped at two by the newest Act: ' || (r -> 'threads')::text);
  th := r -> 'threads' -> 0;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(th) k) = array['board', 'posts', 'shown', 'thread', 'title'], 'a thread''s keys: ' || (select string_agg(k, ',') from jsonb_object_keys(th) k));
  perform pg_temp.expect(th ->> 'title' = 'Sr One' and th ->> 'board' = (select bn.name from boards_now bn join threads x on x.board = bn.id where x.id = t1::uuid), 'the thread''s title and board name: ' || th::text);
  -- Public posts of the window in t1: P1, A0, A1, A2 and the Boss's later post; not the hidden ones, the earlier post, the post at `until` or the one after.
  perform pg_temp.expect((th ->> 'posts')::integer = 5, 'the thread''s public posts of the window are 5: ' || (th ->> 'posts'));
  -- Shown: by others, the most reacted (A1 two, then A2 and A0 one each, the newer A2 first), capped at two.
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(th -> 'shown') x) = array[a1, a2], 'the shown posts of t1, most reacted first, ties newest: ' || (th -> 'shown')::text);
  perform pg_temp.expect(th -> 'shown' -> 0 -> 'reactions' = '{"up": 2}'::jsonb and th -> 'shown' -> 0 ->> 'name' = 'Sr Cat' and th -> 'shown' -> 0 ->> 'text' = 'Quoting the ' and th -> 'shown' -> 0 -> 'plays' = '[]'::jsonb
    and (select array_agg(k order by k) from jsonb_object_keys(th -> 'shown' -> 0) k) = array['act', 'at', 'character', 'name', 'plays', 'reactions', 'seq', 'text'], 'a shown post: ' || (th -> 'shown' -> 0)::text);
  perform pg_temp.expect((r -> 'threads' -> 1 ->> 'posts')::integer = 2 and (select array_agg(x ->> 'act') from jsonb_array_elements(r -> 'threads' -> 1 -> 'shown') x) = array[d3], 'the other thread: ' || (r -> 'threads' -> 1)::text);
  -- With the caps lifted, three threads and every other post.
  r := staff_day_record('sr-boss', base, until_t, '{"threadsMost": 9, "postsMost": 9, "repliesMost": 9}');
  perform pg_temp.expect(jsonb_array_length(r -> 'threads') = 3 and (select array_agg(x ->> 'thread') from jsonb_array_elements(r -> 'threads') x) = array[t1, t3, t2], 'three threads when the cap allows: ' || (r -> 'threads')::text);
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(r -> 'threads' -> 0 -> 'shown') x) = array[a1, a2, a0], 'every other post of the window, with the hidden one left out: ' || (r -> 'threads' -> 0 -> 'shown')::text);

  -- The crowd: up (P1's cat, P3's, PX's wow) = 3 excited positive, the boo = 1 excited negative, the meh at `since` = 1 bored negative; not the calm at `until`, the up before the window or the veiled post's.
  r := staff_day_record('sr-boss', base, until_t, caps);
  perform pg_temp.expect(r #> '{crowd,counts}' = '{"excitedPositive": 3, "excitedNegative": 1, "calmPositive": 0, "boredNegative": 1}'::jsonb, 'the crowd''s counts: ' || (r #> '{crowd,counts}')::text);
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(r #> '{crowd,top}') x) = array[p1, p3, px], 'the top Acts: the most reacted, ties newest, never the veiled one: ' || (r #> '{crowd,top}')::text);
  perform pg_temp.expect(r #> '{crowd,top,0,counts}' = '{"excitedPositive": 1, "excitedNegative": 1, "calmPositive": 0, "boredNegative": 1}'::jsonb and r #>> '{crowd,top,0,text}' = 'The System i'
    and jsonb_array_length(r #> '{crowd,top,0,plays}') = 1 and r #>> '{crowd,top,2,text}' = 'Before the w', 'a top Act is an Act of the shape with its own counts: ' || (r #> '{crowd,top,0}')::text);
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(r #> '{crowd,top}') x where x ->> 'act' = p2), 'the veiled post is in no top');

  -- The counts the quiet test reads: Acts written in the window (P1, P2, P3 and the later post), notes (two), answers to its Acts in the window made in the window.
  perform pg_temp.expect((r ->> 'wrote')::integer = 4 and (r ->> 'notes')::integer = 2, 'wrote and notes: ' || (r ->> 'wrote') || ', ' || (r ->> 'notes'));
  -- A0 (after the earlier post), A1, A2 in t1 and D3 in t3; not the hidden post, the post after the window or the Boss's own.
  perform pg_temp.expect((r ->> 'answered')::integer = 4, 'answered: ' || (r ->> 'answered'));

  -- A veil that is over counts again; a veil an admin ended too (the totals come back with the board's own).
  -- (The veil is the board's: post_veils_live. Ended here by moving its time, which an append-only table does not allow, so a new world is not built: the counts above already prove the exclusion.)

  -- A character that is nobody's: an empty record, not an error.
  r := staff_day_record('sr-nobody', base, until_t, caps);
  perform pg_temp.expect(r -> 'acts' = '[]'::jsonb and r -> 'threads' = '[]'::jsonb and r #> '{crowd,top}' = '[]'::jsonb and (r ->> 'wrote')::integer = 0 and (r ->> 'notes')::integer = 0 and (r ->> 'answered')::integer = 0
    and r #> '{crowd,counts}' = '{"excitedPositive": 0, "excitedNegative": 0, "calmPositive": 0, "boredNegative": 0}'::jsonb, 'an unknown staff key reads empty: ' || r::text);

  -- The windows and caps it refuses.
  perform pg_temp.expect(pg_temp.coded(format('select staff_day_record(%L, %L, %L, %L)', 'sr-boss', base, base, caps)) like '22023%', 'a window that ends where it starts is refused');
  perform pg_temp.expect(pg_temp.coded(format('select staff_day_record(%L, %L, %L, %L)', 'sr-boss', base, until_t, '{"threadsMost": 2, "postsMost": 2}')) like '22023%', 'a missing cap is refused');
  perform pg_temp.expect(pg_temp.coded(format('select staff_day_record(%L, %L, %L, %L)', 'sr-boss', base, until_t, '{"threadsMost": 0, "postsMost": 2, "repliesMost": 2}')) like '22023%', 'a cap of 0 is refused');
end $$;

-- A day answers the same with every reactor's account (and character) swapped: nothing in it is computed from who reacted. The detector: the swap changes what it says it changes.
do $$
declare
  base timestamptz := '2026-11-10T09:00:00Z';
  until_t timestamptz := '2026-11-11T09:00:00Z';
  caps jsonb := '{"threadsMost": 9, "postsMost": 9, "repliesMost": 9}';
  before_r jsonb; after_r jsonb; rx record; n integer := 0; old_accounts uuid[];
  acc uuid; chr uuid;
begin
  before_r := staff_day_record('sr-boss', base, until_t, caps);
  perform pg_temp.expect((select count(*) from reactions) >= 12, 'the fixture holds the reactions');
  old_accounts := array(select distinct r.reactor_account from reactions r);
  for rx in select r.id from reactions r order by r.id loop
    n := n + 1;
    acc := tests.account('sr-swap-' || n);
    chr := tests.character(acc, 'Sr Swap ' || n);
    update reactions set reactor_account = acc, reactor_character = chr where id = rx.id;
  end loop;
  perform pg_temp.expect(not exists (select 1 from reactions r where r.reactor_account = any (old_accounts)), 'detector: every reactor was swapped');
  after_r := staff_day_record('sr-boss', base, until_t, caps);
  perform pg_temp.expect(before_r = after_r, 'the record changed with who reacted: ' || before_r::text || ' versus ' || after_r::text);
  perform pg_temp.expect(before_r ->> 'wrote' = '4', 'detector: the record still says something');
end $$;

-- No body of the reads names who reacted, who owns a character or a class.
do $$
declare f text; body text;
begin
  foreach f in array array['staff_day_record', 'site_activity', 'staff_diary', 'staff_loose_ends', 'staff_extras', 'staff_answers', 'staff_act_shapes', 'staff_excerpt'] loop
    select string_agg(pg_get_functiondef(p.oid), E'\n') into body from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f;
    perform pg_temp.expect(body is not null, f || ' exists');
    perform pg_temp.expect(body !~* 'reactor_|\mowner\M|class_|\maccount\M|\.account', f || ' names a private column: ' || coalesce((regexp_match(body, '(?i)(reactor_\w*|\mowner\M|class_\w*|\maccount\M)'))[1], '?'));
  end loop;
end $$;

-- The crowd's veil is the one live at `until`: a totals veil that ended after `until` (but before now) still leaves its Act out; one that ended before `until` does not; one cast after `until` does not either.
do $$
declare
  base timestamptz := '2026-11-10T09:00:00Z';
  until_t timestamptz := '2026-11-11T09:00:00Z';
  caps jsonb := '{"threadsMost": 2, "postsMost": 2, "repliesMost": 5}';
  acc_bob uuid := tests.account('vl-bob'); acc_cat uuid := tests.account('vl-cat');
  bob uuid := tests.character(acc_bob, 'Vl Bob'); cat uuid := tests.character(acc_cat, 'Vl Cat');
  boss uuid; t uuid := tests.thread('Vl One');
  v1 uuid; v2 uuid; v3 uuid; pl1 uuid; pl2 uuid; pl3 uuid; r jsonb;
begin
  insert into settings (key, value) values ('digestExcerptChars', '12') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Vl Boss', 'vl-boss', 'persona', now()) returning id into boss;
  perform set_config('kayfabb.staff_writer', 'on', true);
  v1 := tests.post(boss, t, 'Veil ended after until.', base + interval '1 hour');
  v2 := tests.post(boss, t, 'Veil ended before until.', base + interval '2 hours');
  v3 := tests.post(boss, t, 'Veil cast after until.', base + interval '3 hours');
  pl1 := tests.act(bob, 'card', t, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), v1, base + interval '4 hours');
  pl2 := tests.act(bob, 'card', t, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), v2, base + interval '5 hours');
  pl3 := tests.act(bob, 'card', t, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), v3, until_t + interval '1 hour');
  insert into post_veils (play, post, veil, author, caster_account, ends_at) values
    (pl1, v1, 'totals', boss, acc_bob, until_t + interval '2 hours'), (pl2, v2, 'totals', boss, acc_bob, until_t - interval '1 hour'), (pl3, v3, 'totals', boss, acc_bob, until_t + interval '3 hours');
  perform pg_temp.react(v1, cat, acc_cat, 'up', 1, base + interval '6 hours'); perform pg_temp.react(v1, bob, acc_bob, 'up', 1, base + interval '7 hours');
  perform pg_temp.react(v2, cat, acc_cat, 'boo', 1, base + interval '6 hours');
  perform pg_temp.react(v3, cat, acc_cat, 'meh', 1, base + interval '6 hours');
  perform pg_temp.expect(until_t + interval '3 hours' < now(), 'the fixture''s veils have all ended by now');
  r := staff_day_record('vl-boss', base, until_t, caps);
  perform pg_temp.expect(r #> '{crowd,counts}' = '{"excitedPositive": 0, "excitedNegative": 1, "calmPositive": 0, "boredNegative": 1}'::jsonb,
    'only the Act whose totals were veiled at until is left out of the crowd: ' || (r #> '{crowd,counts}')::text);
  perform pg_temp.expect((select array_agg(x ->> 'act' order by x ->> 'act') from jsonb_array_elements(r #> '{crowd,top}') x) = (select array_agg(i order by i) from unnest(array[v2::text, v3::text]) i),
    'the top leaves out the Act veiled at until: ' || (r #> '{crowd,top}')::text);
end $$;

-- The veil is also not live at `until` once its play was over by then: a card_end Act or a refund at or before `until` frees the post's totals; one after `until` does not.
do $$
declare
  base timestamptz := '2026-11-12T09:00:00Z';
  until_t timestamptz := '2026-11-13T09:00:00Z';
  caps jsonb := '{"threadsMost": 2, "postsMost": 2, "repliesMost": 5}';
  acc_bob uuid := tests.account('ve-bob'); acc_cat uuid := tests.account('ve-cat');
  bob uuid := tests.character(acc_bob, 'Ve Bob'); cat uuid := tests.character(acc_cat, 'Ve Cat');
  boss uuid; t uuid := tests.thread('Ve One');
  vs uuid[] := '{}'; pls uuid[] := '{}'; v uuid; pl uuid; i integer; r jsonb;
begin
  insert into settings (key, value) values ('digestExcerptChars', '12') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ve Boss', 've-boss', 'persona', now()) returning id into boss;
  perform set_config('kayfabb.staff_writer', 'on', true);
  -- Five veiled posts, each with one up: 1 ended before until, 2 ended after, 3 refunded before, 4 refunded after, 5 neither (veil live).
  for i in 1..5 loop
    v := tests.post(boss, t, 'Ve post ' || i, base + make_interval(hours => i));
    pl := tests.act(bob, 'card', t, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), v, base + make_interval(hours => 6 + i));
    insert into post_veils (play, post, veil, author, caster_account, ends_at) values (pl, v, 'totals', boss, acc_bob, until_t + interval '2 hours');
    perform pg_temp.react(v, cat, acc_cat, 'up', 1, base + make_interval(hours => 12 + i));
    vs := vs || v; pls := pls || pl;
  end loop;
  perform set_config('kayfabb.card_end_writer', 'on', true);
  perform tests.act(null, 'card_end', t, '{"why": "reversed", "by": "admin"}', pls[1], until_t - interval '1 hour');
  perform tests.act(null, 'card_end', t, '{"why": "reversed", "by": "admin"}', pls[2], until_t + interval '1 hour');
  perform set_config('kayfabb.card_end_writer', '', true);
  insert into card_write_refunds (play, amount, at) values (pls[3], 0, until_t), (pls[4], 0, until_t + interval '1 hour');
  perform pg_temp.expect(until_t + interval '3 hours' < now(), 'the fixture''s veils have all ended by now');
  r := staff_day_record('ve-boss', base, until_t, caps);
  perform pg_temp.expect(r #> '{crowd,counts}' = '{"excitedPositive": 2, "excitedNegative": 0, "calmPositive": 0, "boredNegative": 0}'::jsonb,
    'the Acts whose play ended or was refunded by until are counted, those ended or refunded after (and the live veil) are not: ' || (r #> '{crowd,counts}')::text);
  perform pg_temp.expect((select array_agg(x ->> 'act' order by x ->> 'act') from jsonb_array_elements(r #> '{crowd,top}') x) = (select array_agg(u::text order by u::text) from unnest(array[vs[1], vs[3]]) u),
    'the top holds the Act whose play ended before until and the one refunded at until: ' || (r #> '{crowd,top}')::text);
end $$;

-- ================================================================================================ 3. site_activity ====
do $$
declare
  k uuid := tests.character(tests.account('sa-ann'), 'Sa Ann'); adm uuid := tests.account('sa-adm');
  t uuid := tests.thread('Sa One'); h uuid; r jsonb; day date; n integer;
  counts integer[] := array[0, 5, 1, 3];   -- 31 Oct, 1 Nov, 2 Nov, 3 Nov
  i integer;
begin
  insert into admins (account) values (adm);
  for i in 1..4 loop
    for n in 1..counts[i] loop perform tests.post(k, t, 'Sa day ' || i || ' post ' || n, '2026-10-30T00:00:00Z'::timestamptz + make_interval(days => i, mins => n)); end loop;
  end loop;
  -- 4 Nov: three posts in the window [09:00, 21:00), one before it, one at 21:00, and a hidden one in it.
  perform tests.post(k, t, 'Sa window 1', '2026-11-04T10:00:00Z'); perform tests.post(k, t, 'Sa window 2', '2026-11-04T11:00:00Z'); perform tests.post(k, t, 'Sa window 3', '2026-11-04T20:59:59Z');
  perform tests.post(k, t, 'Sa before', '2026-11-04T08:59:59Z'); perform tests.post(k, t, 'Sa at until', '2026-11-04T21:00:00Z');
  h := tests.post(k, t, 'Sa hidden', '2026-11-04T12:00:00Z'); perform pg_temp.hide(h, adm);

  -- Whole days from 31 Oct (the season began at 06:00 on the 30th, so the first whole day is the 31st) to the start of 4 Nov: 0, 5, 1, 3 posts, a day with none counting as 0.
  r := site_activity('2026-11-04T09:00:00Z', '2026-11-04T21:00:00Z', '2026-10-30T06:00:00Z');
  perform pg_temp.expect(r = '{"posts": 3, "medianDay": 2}'::jsonb, 'the window''s public posts and the median day (0, 1, 3, 5): ' || r::text);
  -- A season that began later: the whole days are 2 and 3 Nov (1 and 3 posts).
  r := site_activity('2026-11-04T09:00:00Z', '2026-11-04T21:00:00Z', '2026-11-01T06:00:00Z');
  perform pg_temp.expect(r = '{"posts": 3, "medianDay": 2}'::jsonb, 'a later start: ' || r::text);
  -- A season that began on the day itself has no whole day yet.
  r := site_activity('2026-11-04T09:00:00Z', '2026-11-04T21:00:00Z', '2026-11-04T05:00:00Z');
  perform pg_temp.expect(r = '{"posts": 3, "medianDay": 0}'::jsonb, 'no whole day yet reads 0: ' || r::text);
  -- A season that begins exactly at midnight counts that day whole.
  r := site_activity('2026-11-04T09:00:00Z', '2026-11-04T21:00:00Z', '2026-11-03T00:00:00Z');
  perform pg_temp.expect(r = '{"posts": 3, "medianDay": 3}'::jsonb, 'a season that begins at midnight counts that day: ' || r::text);
  -- A window that opens before the season: the window's count takes the posts in [since, until) from before the season began, and the median reads only the whole days since it began.
  -- (Season from 3 Nov 00:00, window from 2 Nov 00:00: 2 Nov's 1 post, 3 Nov's 3 and 4 Nov's 4 before `until` are 8; the one whole day, 3 Nov, has 3.)
  r := site_activity('2026-11-02T00:00:00Z', '2026-11-04T21:00:00Z', '2026-11-03T00:00:00Z');
  perform pg_temp.expect(r = '{"posts": 8, "medianDay": 3}'::jsonb, 'a window before the season counts its pre-season posts and leaves the median alone: ' || r::text);
  perform pg_temp.expect(site_activity('2026-11-03T00:00:00Z', '2026-11-04T21:00:00Z', '2026-11-03T00:00:00Z') = '{"posts": 7, "medianDay": 3}'::jsonb, 'the same season with the window from its start: 2 Nov''s post is the only difference');
  perform pg_temp.expect(pg_temp.coded($q$select site_activity('2026-11-04T09:00:00Z', '2026-11-04T09:00:00Z', '2026-11-01T06:00:00Z')$q$) like '22023%', 'an empty window is refused');
end $$;

-- ==================================================================================== 4 to 8. the day's rows ====
-- Three personas' worth of rows through apply_recap: the diary and loose ends of one, the skipped rows of another, and the refusals.
do $$
declare
  acc_ann uuid := tests.account('ap-ann'); acc_bob uuid := tests.account('ap-bob'); adm uuid := tests.account('ap-adm');
  ann uuid := tests.character(acc_ann, 'Ap Ann'); bob uuid := tests.character(acc_bob, 'Ap Bob'); wait uuid := tests.waiting(acc_bob, 'Ap Waiting');
  boss uuid; other uuid;
  t uuid := tests.thread('Ap One'); tl uuid := tests.thread('Ap Loose');
  m1 bigint; m2 bigint; m3 bigint; m4 bigint; m5 bigint; m6 bigint; m7 bigint;
  s1 timestamptz := '2026-11-10T09:23:00Z'; s2 timestamptz := '2026-11-11T09:23:00Z'; s3 timestamptz := '2026-11-12T09:23:00Z'; s4 timestamptz := '2026-11-13T09:23:00Z'; s5 timestamptz := '2026-11-14T09:23:00Z';
  p1 uuid; p2 uuid; p3 uuid; ph uuid; pa uuid; pcard uuid; pedit uuid; l1 uuid; l2 uuid; l3 uuid; l4 uuid; l5 uuid;
  ok boolean; r jsonb; d jsonb; mem jsonb; prof jsonb; sd staff_days;
begin
  insert into settings (key, value) values ('digestExcerptChars', '12') on conflict (key) do update set value = excluded.value;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ap Boss', 'ap-boss', 'persona', now()) returning id into boss;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ap Other', 'ap-other', 'persona', now()) returning id into other;
  insert into admins (account) values (adm);
  perform set_config('kayfabb.staff_writer', 'on', true);
  p1 := tests.post(boss, t, 'The first words of the Boss.', s1 - interval '3 hours');
  p2 := tests.post(boss, t, 'The second words.', s1 - interval '2 hours');
  p3 := tests.post(boss, t, 'The third words.', s1 - interval '1 hour');
  ph := tests.post(boss, t, 'Soon hidden words.', s1 - interval '30 minutes');
  pa := tests.post(ann, t, 'Not the Boss''s.', s1 - interval '20 minutes');
  pcard := tests.act(bob, 'card', t, jsonb_build_object('card', 'srsplat', 'config', '{}'::jsonb), p2, s1 - interval '90 minutes');
  m1 := pg_temp.meet(s1); m2 := pg_temp.meet(s2); m3 := pg_temp.meet(s3); m4 := pg_temp.meet(s4); m5 := pg_temp.meet(s5); m6 := (begin_meeting('2026-11-15T09:23:00Z') ->> 'meeting')::bigint; m7 := pg_temp.meet('2026-11-16T09:23:00Z');

  -- ---- 5. apply_recap ----
  mem := jsonb_build_object('opinions', jsonb_build_array(jsonb_build_object('character', ann, 'score', 2, 'note', 'Fine.'), jsonb_build_object('character', wait, 'score', -1, 'note', 'Nobody yet.'),
                                                           jsonb_build_object('character', 'not-a-uuid', 'score', 1, 'note', 'x')),
    'grudges', jsonb_build_array(jsonb_build_object('character', wait, 'note', 'Unknown.'), jsonb_build_object('character', bob, 'note', 'The card.')), 'hobby', jsonb_build_object('name', 'chess', 'since', '2026-11-01', 'from', 'a book'));
  prof := jsonb_build_object('interests', jsonb_build_array('pie', 'chess'), 'favorites', jsonb_build_array(ann, wait, 'not-a-uuid', ann, bob), 'mood', 'smug', 'signature', 'It is decided.');
  d := pg_temp.written(s1 - interval '1 day', s1, jsonb_build_array(jsonb_build_object('act', p1, 'line', 'I said it first.'), jsonb_build_object('act', pcard, 'line', 'A card was played.'), jsonb_build_object('act', ph, 'line', 'A thing since hidden.')),
    jsonb_build_array(jsonb_build_object('act', p1, 'line', 'Nobody answered.')), jsonb_build_object('about', p1, 'stance', 'listen', 'reason', 'The crowd was kind.'));
  ok := apply_recap(m1, 'ap-boss', d, mem, prof);
  perform pg_temp.expect(ok is true, 'the first apply_recap writes and answers true');
  perform pg_temp.expect(apply_recap(m1, 'ap-boss', d, mem, prof) is false, 'a second apply_recap for the same meeting answers false');
  perform pg_temp.expect((select count(*) from staff_days where staff = 'ap-boss' and meeting = m1) = 1 and (select count(*) from staff_memory where staff = 'ap-boss' and meeting = m1) = 1
    and (select count(*) from staff_profiles where staff = 'ap-boss' and meeting = m1) = 1, 'a second call wrote nothing');
  select * into sd from staff_days where staff = 'ap-boss' and meeting = m1;
  perform pg_temp.expect(sd.excited_positive = 1 and sd.excited_negative = 0 and sd.calm_positive = 2 and sd.bored_negative = 0 and sd.weight = 'ordinary' and sd.outcome = 'written' and sd.stance = 'listen' and sd.about = p1
    and sd.reason = 'The crowd was kind.' and sd.loose -> 0 ->> 'line' = 'Nobody answered.', 'the row holds the day: ' || to_jsonb(sd)::text);
  perform pg_temp.expect((select since from staff_days where staff = 'ap-boss' and meeting = m1) = s1 - interval '1 day' and (select until from staff_days where staff = 'ap-boss' and meeting = m1) = s1, 'the window is the one given');
  -- The memory keeps only debuted public characters, as apply_meeting keeps the Boss's; the profile's favorites keep uuids of public characters, once, in order.
  select body into r from staff_memory where staff = 'ap-boss' and meeting = m1;
  perform pg_temp.expect((select array_agg(o ->> 'character') from jsonb_array_elements(r -> 'opinions') o) = array[ann::text] and (select array_agg(o ->> 'character') from jsonb_array_elements(r -> 'grudges') o) = array[bob::text]
    and r -> 'hobby' ->> 'name' = 'chess', 'the memory names public characters only: ' || r::text);
  perform pg_temp.expect((select favorites from staff_profiles where staff = 'ap-boss' and meeting = m1) = array[ann, bob] and (select interests from staff_profiles where staff = 'ap-boss' and meeting = m1) = array['pie', 'chess']
    and (select mood || '|' || signature from staff_profiles where staff = 'ap-boss' and meeting = m1) = 'smug|It is decided.', 'the profile: ' || (select to_jsonb(x)::text from staff_profiles x where staff = 'ap-boss' and meeting = m1));
  perform pg_temp.expect((select entry -> 'items' -> 0 ->> 'line' from staff_days where staff = 'ap-boss' and meeting = m1) = 'I said it first.', 'the entry is stored');

  -- A quiet day and a failed day write no memory and no profile, whatever they were handed.
  perform pg_temp.expect(apply_recap(m2, 'ap-boss', pg_temp.day(s2 - interval '1 day', s2, 'quiet'), mem, prof) is true, 'a quiet day is written');
  perform pg_temp.expect(apply_recap(m3, 'ap-boss', pg_temp.day(s3 - interval '1 day', s3, 'failed'), mem, prof) is true, 'a failed day is written');
  perform pg_temp.expect(not exists (select 1 from staff_memory where staff = 'ap-boss' and meeting in (m2, m3)) and not exists (select 1 from staff_profiles where staff = 'ap-boss' and meeting in (m2, m3)),
    'a quiet or failed day writes no memory and no profile');
  perform pg_temp.expect((select string_agg(outcome || '/' || weight, ' ' order by meeting) from staff_days where staff = 'ap-boss' and meeting in (m2, m3)) = 'quiet/quiet failed/ordinary', 'the outcomes');
  -- A written day with no memory and no profile writes only its row.
  perform pg_temp.expect(apply_recap(m4, 'ap-boss', pg_temp.written(s4 - interval '1 day', s4, '[]'), null, null) is true and not exists (select 1 from staff_memory where staff = 'ap-boss' and meeting = m4)
    and not exists (select 1 from staff_profiles where staff = 'ap-boss' and meeting = m4), 'a written day with no memory and no profile writes its row alone');

  -- Refusals: an `about` that is not an Act of this persona's character (another's, a player's, none at all), an item and a loose end whose act is not a uuid. Nothing is written by a refused call.
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', jsonb_build_object('about', pa)))) like '22023%',
    'an about that is a player''s Act is refused: ' || coalesce(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', jsonb_build_object('about', pa)))), 'it ran'));
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-other', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', jsonb_build_object('about', p1)))) like '22023%', 'an about that is another persona''s Act is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', jsonb_build_object('about', gen_random_uuid())))) like '22023%', 'an about that is no Act is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, jsonb_build_array(jsonb_build_object('act', 'p1', 'line', 'x'))))) like '22023%', 'an item whose act is not a uuid is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', jsonb_build_array(jsonb_build_object('act', 'nope', 'line', 'x'))))) like '22023%', 'a loose end whose act is not a uuid is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, jsonb_build_array(jsonb_build_object('line', 'x'))))) like '22023%', 'an item with no act is refused');
  -- A loose end is tied to one of the persona's own Acts (design section 4); the window's times are timestamps.
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', jsonb_build_array(jsonb_build_object('act', pa, 'line', 'x'))))) like '22023%',
    'a loose end that is a player''s Act is refused: ' || coalesce(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', jsonb_build_array(jsonb_build_object('act', pa, 'line', 'x'))))), 'it ran'));
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-other', pg_temp.written(s5 - interval '1 day', s5, '[]', jsonb_build_array(jsonb_build_object('act', p1, 'line', 'x'))))) like '22023%', 'a loose end that is another persona''s Act is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', jsonb_build_array(jsonb_build_object('act', gen_random_uuid(), 'line', 'x'))))) like '22023%', 'a loose end that is no Act is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]') - 'since')) like '22023%', 'a day with no since is refused: ' || coalesce(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]') - 'since')), 'it ran'));
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]') - 'until')) like '22023%', 'a day with no until is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', '{"since": "yesterday"}'))) like '22023%', 'a since that is no timestamp is refused: ' || coalesce(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', '{"since": "yesterday"}'))), 'it ran'));
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.written(s5 - interval '1 day', s5, '[]', '[]', '{"until": 5}'))) like '22023%', 'an until that is no timestamp is refused');
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', pg_temp.day(s5 - interval '1 day', s5, 'quiet') - 'since')) like '22023%', 'a quiet day with no since is refused too');
  perform pg_temp.expect(not exists (select 1 from staff_days where meeting = m5), 'a refused call wrote nothing');
  -- A day that is no day at all.
  perform pg_temp.expect(pg_temp.coded(format('select apply_recap(%s, %L, %L, null, null)', m5, 'ap-boss', '{"outcome": "written"}')) is not null, 'a day with nothing in it is refused');

  -- ---- 8. staff_day_done ----
  perform pg_temp.expect(staff_day_done(m1, 'ap-boss') is true and staff_day_done(m3, 'ap-boss') is true, 'the day is done for a written and a failed row');
  perform pg_temp.expect(staff_day_done(m5, 'ap-boss') is false and staff_day_done(m1, 'ap-other') is false and staff_day_done(m6, 'ap-boss') is false, 'and not for another meeting or persona');

  -- ---- 4. staff_day_last ----
  -- Rows so far for ap-boss: written (m1, until s1), quiet (m2, until s2), failed (m3, until s3), written (m4, until s4). Newest not failed: m4.
  r := staff_day_last('ap-boss');
  perform pg_temp.expect((r ->> 'until')::timestamptz = s4 and (r ->> 'at')::timestamptz = (select at from staff_days where staff = 'ap-boss' and meeting = m4), 'the newest row that is not failed: ' || r::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['at', 'until'], 'staff_day_last''s keys');
  perform pg_temp.expect(apply_recap(m5, 'ap-other', pg_temp.day(s5 - interval '1 day', s5, 'failed'), null, null) is true, 'a failed row for the other persona');
  perform pg_temp.expect(staff_day_last('ap-other') is null, 'a persona with only a failed row has no last day');
  perform pg_temp.expect(staff_day_last('ap-nobody') is null, 'nor has one with none');
  perform pg_temp.expect(apply_recap(m6, 'ap-boss', pg_temp.day(s5, '2026-11-15T09:23:00Z', 'failed'), null, null) is true and (staff_day_last('ap-boss') ->> 'until')::timestamptz = s4, 'a later failed row does not move it');

  -- ---- 6. staff_diary ----
  -- ap-boss's written rows: m1 (s1) and m4 (s4, no items). Give it two more written rows in new meetings: s5 with an item on an Act of the Boss that is then edited, and one on the card.
  d := staff_diary('ap-boss', 7, s5);
  perform pg_temp.expect(jsonb_array_length(d) = 2 and (d -> 0 ->> 'slot')::timestamptz = s1 and (d -> 1 ->> 'slot')::timestamptz = s4, 'two written days before the 14th, oldest first: ' || (select string_agg(x ->> 'slot', ', ') from jsonb_array_elements(d) x));
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(d -> 0) k) = array['about', 'feeling', 'items', 'reason', 'slot', 'stance'], 'a diary day''s keys: ' || (select string_agg(k, ',') from jsonb_object_keys(d -> 0) k));
  perform pg_temp.expect(d -> 0 ->> 'stance' = 'listen' and d -> 0 ->> 'reason' = 'The crowd was kind.' and d -> 0 ->> 'feeling' = 'Fine.', 'the stance, reason and feeling: ' || (d -> 0)::text);
  perform pg_temp.expect(jsonb_array_length(d -> 0 -> 'items') = 3 and d -> 0 #>> '{items,0,line}' = 'I said it first.', 'the items keep their lines: ' || (d -> 0 -> 'items')::text);
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(d #> '{0,items,0,act}') k) = array['at', 'character', 'kind', 'name', 'seq', 'staff', 'text', 'thread', 'title'], 'an item''s Act keys: ' || (d #> '{0,items,0,act}')::text);
  perform pg_temp.expect(d #>> '{0,items,0,act,text}' = 'The first wo' and d #>> '{0,items,0,act,name}' = 'Ap Boss' and d #> '{0,items,0,act,staff}' = 'true'::jsonb and d #>> '{0,items,0,act,character}' = boss::text and d #>> '{0,items,0,act,title}' = 'Ap One'
    and d #>> '{0,items,0,act,kind}' = 'post' and d #>> '{0,items,0,act,thread}' = t::text, 'the Act is read from the board: ' || (d #> '{0,items,0,act}')::text);
  perform pg_temp.expect(d #> '{0,about}' is not null and d #>> '{0,about,text}' = 'The first wo', 'about is resolved the same way: ' || (d -> 0 -> 'about')::text);
  -- A card's item is the card's Act with its play in the plays' shape, played by Bob.
  perform pg_temp.expect(d #>> '{0,items,1,act,kind}' = 'card' and d #>> '{0,items,1,act,name}' = 'Ap Bob' and d #>> '{0,items,1,act,staff}' = 'false' and d #>> '{0,items,1,act,play,play}' = pcard::text and d #>> '{0,items,1,act,play,card}' = 'srsplat'
    and d #>> '{0,items,1,act,play,by}' = 'Ap Bob', 'a card''s play: ' || (d #> '{0,items,1,act}')::text);
  -- The words follow an edit of the post.
  pedit := tests.act(boss, 'edit', t, '{"body": "Edited words, then."}', p1, s1 + interval '1 hour');
  d := staff_diary('ap-boss', 7, s5);
  perform pg_temp.expect(d #>> '{0,items,0,act,text}' = 'Edited words' and d #>> '{0,about,text}' = 'Edited words', 'the item and about follow an edit Act: ' || (d #> '{0,items,0,act}')::text);
  perform pg_temp.expect(d::text !~ 'The first wo', 'the words before the edit are gone from the diary');
  -- An Act hidden since reads null; the line stays.
  perform pg_temp.expect(d #>> '{0,items,2,act,text}' = 'Soon hidden ', 'before it is hidden the third item reads');
  perform pg_temp.hide(ph, adm);
  d := staff_diary('ap-boss', 7, s5);
  perform pg_temp.expect(d #> '{0,items,2,act}' = 'null'::jsonb and d #>> '{0,items,2,line}' = 'A thing since hidden.' and d::text !~ 'Soon hidden', 'a hidden Act reads null and its words are nowhere: ' || (d #> '{0,items,2}')::text);
  -- The window of days and the time.
  perform pg_temp.expect(jsonb_array_length(staff_diary('ap-boss', 1, s5)) = 1 and (staff_diary('ap-boss', 1, s5) #>> '{0,slot}')::timestamptz = s4, 'one day is the newest: ' || staff_diary('ap-boss', 1, s5)::text);
  perform pg_temp.expect(jsonb_array_length(staff_diary('ap-boss', 7, s1)) = 0 and jsonb_array_length(staff_diary('ap-boss', 7, s1 + interval '1 second')) = 1, 'only days before `at`: a day at the slot itself is not before it');
  perform pg_temp.expect(staff_diary('ap-nobody', 7, s5) = '[]'::jsonb, 'a persona with no days has an empty diary');
  perform pg_temp.expect(staff_diary('ap-boss', 0, s5) = '[]'::jsonb, 'zero days is empty');

  -- The telephone guard (the staff recap design, section 2): a post wearing a tail-writing play reads in the diary with its own words and none of the tail. A card that writes keeps its tail in card_texts, beside the play and
  -- the version of the post it continues; the post's body, which the diary reads, never holds it, and the play carries the tail in `text` for the plays' own line.
  insert into card_texts (play, version, text) values (pcard, p2, 'TAILWORDS that the card wrote');
  perform apply_recap(m7, 'ap-boss', pg_temp.written(s5, '2026-11-16T09:23:00Z', jsonb_build_array(jsonb_build_object('act', p2, 'line', 'A tail on my post.'))), null, null);
  d := staff_diary('ap-boss', 7, '2026-11-17T00:00:00Z');
  perform pg_temp.expect(d #>> '{2,items,0,act,text}' = 'The second w' and d #>> '{2,items,0,act,name}' = 'Ap Boss', 'the post reads as its author''s own words: ' || (d #> '{2,items,0,act}')::text);
  perform pg_temp.expect((d #> '{2,items,0}')::text !~ 'TAILWORDS', 'a card''s tail is not under the author''s name in the diary: ' || (d #> '{2,items,0}')::text);
  perform pg_temp.expect(d #>> '{0,items,1,act,play,text}' = 'TAILWORDS that the card wrote' and d #>> '{0,items,1,act,text}' is null, 'the tail is the play''s, on the card''s own Act: ' || (d #> '{0,items,1,act}')::text);
  perform pg_temp.expect(staff_act_shapes(array[p2], '2026-11-17T00:00:00Z', 1) #>> '{0,plays,0,text}' = 'TAILWORDS that the card wrote' and staff_act_shapes(array[p2], '2026-11-17T00:00:00Z', 1) #>> '{0,text}' = 'The second w',
    'the record keeps the tail on the play and the words on the post: ' || staff_act_shapes(array[p2], '2026-11-17T00:00:00Z', 1)::text);

end $$;

-- ---- 7. staff_loose_ends ----
-- `at` is 24 Nov 09:23 and days = 5. Each loose end sits in a thread of its own (a later post by another character answers every Act of the persona before it in its thread). The newest written row before `at` names L1 (twice),
-- L2, L3 and L4; two rows before it name L1 (and L2); a row after `at` names L5 alone.
do $$
declare
  t_at timestamptz := '2026-11-24T09:23:00Z';
  ann uuid := tests.character(tests.account('lo-ann'), 'Lo Ann'); bob uuid := tests.character(tests.account('lo-bob'), 'Lo Bob');
  boss uuid; x1 uuid := tests.thread('Lo One'); x2 uuid := tests.thread('Lo Two'); x3 uuid := tests.thread('Lo Three'); x4 uuid := tests.thread('Lo Four'); x5 uuid := tests.thread('Lo Five');
  l1 uuid; l1b uuid; l2 uuid; l3 uuid; l4 uuid; l5 uuid; qa uuid; qb uuid; qc uuid; r jsonb; m7 bigint; m8 bigint; m9 bigint; m10 bigint;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Lo Boss', 'lo-boss', 'persona', now()) returning id into boss;
  perform set_config('kayfabb.staff_writer', 'on', true);
  l2 := tests.post(boss, x2, 'Raised five days ago.', t_at - interval '5 days');
  l3 := tests.post(boss, x3, 'Raised four days ago.', t_at - interval '4 days');
  l1 := tests.post(boss, x1, 'Raised three days ago.', t_at - interval '3 days');
  qa := tests.post(ann, x1, 'Ann replies.', t_at - interval '2 days' + interval '1 hour');
  insert into quote_refs (act, quoted) values (qa, l1);
  l1b := tests.post(boss, x1, 'The persona asks again.', t_at - interval '2 days' + interval '2 hours');
  qb := tests.post(bob, x1, 'Bob replies.', t_at - interval '1 day' + interval '2 hours');
  l4 := tests.post(boss, x4, 'Raised yesterday.', t_at - interval '1 day');
  l5 := tests.post(boss, x5, 'Raised, named after `at`.', t_at - interval '1 day');
  qc := tests.post(ann, x1, 'Too late.', t_at + interval '1 hour');
  m7 := pg_temp.meet('2026-11-21T09:23:00Z'); m8 := pg_temp.meet('2026-11-22T09:23:00Z'); m9 := pg_temp.meet('2026-11-23T09:23:00Z'); m10 := pg_temp.meet('2026-11-25T09:23:00Z');
  perform apply_recap(m7, 'lo-boss', pg_temp.written('2026-11-20T09:23:00Z', '2026-11-21T09:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', l1, 'line', 'First mention.'))), null, null);
  perform apply_recap(m8, 'lo-boss', pg_temp.written('2026-11-21T09:23:00Z', '2026-11-22T09:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', l1, 'line', 'Second mention.'), jsonb_build_object('act', l2, 'line', 'Stale one.'))), null, null);
  perform apply_recap(m9, 'lo-boss', pg_temp.written('2026-11-22T09:23:00Z', '2026-11-23T09:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', l1, 'line', 'Third mention.'), jsonb_build_object('act', l2, 'line', 'Stale one.'),
    jsonb_build_object('act', l3, 'line', 'Last day.'), jsonb_build_object('act', l4, 'line', 'Fresh one.'), jsonb_build_object('act', l1, 'line', 'Listed twice.'))), null, null);
  perform apply_recap(m10, 'lo-boss', pg_temp.written('2026-11-24T09:23:00Z', '2026-11-25T09:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', l5, 'line', 'After at.'))), null, null);

  r := staff_loose_ends('lo-boss', t_at, 5);
  perform pg_temp.expect(jsonb_typeof(r) = 'array', 'loose ends are an array: ' || r::text);
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(r) x) = array[l1::text, l3::text, l4::text],
    'the end five days stale (L2) is left out, the order is the row''s and the row after `at` is not read: ' || (select string_agg(x ->> 'line', ',') from jsonb_array_elements(r) x));
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r -> 0) k) = array['act', 'carried', 'lastDay', 'line', 'newest', 'raisedAt'], 'a loose end''s keys (no count of answers): ' || (select string_agg(k, ',') from jsonb_object_keys(r -> 0) k));
  perform pg_temp.expect(r #>> '{0,line}' = 'Third mention.' and (r #>> '{0,raisedAt}')::timestamptz = t_at - interval '3 days', 'L1''s line (the newest row''s, its first listing) and the time it was raised: ' || (r -> 0)::text);
  perform pg_temp.expect((r #>> '{0,carried}')::integer = 3, 'L1 carried over three rows (a row naming it twice counts once): ' || (r #>> '{0,carried}'));
  perform pg_temp.expect(r #>> '{0,newest,name}' = 'Lo Bob' and (r #>> '{0,newest,at}')::timestamptz = t_at - interval '1 day' + interval '2 hours' and r #> '{0,lastDay}' = 'false'::jsonb,
    'L1 is answered, Bob''s the newest; the persona''s own later post and the post after `at` are no answers: ' || (r -> 0)::text);
  perform pg_temp.expect((r #>> '{1,carried}')::integer = 1 and r #> '{1,newest}' = 'null'::jsonb and r #> '{1,lastDay}' = 'true'::jsonb and (r #>> '{1,raisedAt}')::timestamptz = t_at - interval '4 days',
    'L3 was raised four days before: its last day (it is gone a day later): ' || (r -> 1)::text);
  perform pg_temp.expect((r #>> '{2,carried}')::integer = 1 and r #> '{2,lastDay}' = 'false'::jsonb and r #> '{2,newest}' = 'null'::jsonb, 'L4 was raised yesterday: ' || (r -> 2)::text);
  -- A day later L3 is gone and L4 is a day older; two days before `at` the stale one was still there.
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(staff_loose_ends('lo-boss', t_at + interval '1 day', 5)) x) = array[l1::text, l4::text], 'a day later L3 has gone');
  -- A day earlier the newest row before `at` is the one that names L1 and L2: L2 is on its last day then, and L1 has only Ann's answer so far.
  r := staff_loose_ends('lo-boss', t_at - interval '1 day', 5);
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(r) x) = array[l1::text, l2::text] and r #> '{1,lastDay}' = 'true'::jsonb and (r #>> '{0,carried}')::integer = 2
    and r #>> '{0,newest,name}' = 'Lo Ann', 'a day earlier: ' || r::text);
end $$;

-- One thread whose later post answers every end before it: a stale end comes back when someone answers, and ages on from the answer.
do $$
declare
  boss uuid; tq uuid := tests.thread('Lq One');
  t_at timestamptz := '2026-12-01T09:23:00Z';
  q1 uuid; q2 uuid; q3 uuid; q4 uuid; qans uuid; r jsonb;
  m1 bigint; m2 bigint; m3 bigint;
  ann uuid := tests.character(tests.account('lq-ann'), 'Lq Ann');
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Lq Boss', 'lq-boss', 'persona', now()) returning id into boss;
  perform set_config('kayfabb.staff_writer', 'on', true);
  q1 := tests.post(boss, tq, 'Stale at five days.', t_at - interval '5 days');
  q2 := tests.post(boss, tq, 'Four days old.', t_at - interval '4 days');
  q3 := tests.post(boss, tq, 'Yesterday.', t_at - interval '1 day');
  q4 := tests.post(boss, tq, 'Old but answered.', t_at - interval '7 days');
  -- An answer to the old one 1 hour after `at` minus two days is a later post in the thread: the thread has one answer after every Act made before it. Put it after all of them, so it answers the lot.
  m1 := pg_temp.meet('2026-11-29T09:23:00Z'); m2 := pg_temp.meet('2026-11-30T09:23:00Z'); m3 := pg_temp.meet('2026-12-01T00:23:00Z');
  perform apply_recap(m1, 'lq-boss', pg_temp.written('2026-11-28T09:23:00Z', '2026-11-29T09:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', q1, 'line', 'a'))), null, null);
  perform apply_recap(m2, 'lq-boss', pg_temp.written('2026-11-29T09:23:00Z', '2026-11-30T09:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', q1, 'line', 'a'), jsonb_build_object('act', q2, 'line', 'b'))), null, null);
  perform apply_recap(m3, 'lq-boss', pg_temp.written('2026-11-30T09:23:00Z', '2026-12-01T00:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', q1, 'line', 'Stale one.'), jsonb_build_object('act', q2, 'line', 'Last day.'),
    jsonb_build_object('act', q3, 'line', 'Fresh one.'), jsonb_build_object('act', q4, 'line', 'Answered one.'))), null, null);
  r := staff_loose_ends('lq-boss', t_at, 5);
  -- q4 is seven days old with no answer: stale too. Q1 five days: stale. Q2 four days: last day. Q3: fresh.
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(r) x) = array[q2::text, q3::text], 'the stale ends (five and seven days) are gone, in order: ' || (select string_agg(x ->> 'line', ',') from jsonb_array_elements(r) x));
  perform pg_temp.expect(r #> '{0,lastDay}' = 'true'::jsonb and r #> '{1,lastDay}' = 'false'::jsonb, 'the fourth day is the last day, yesterday is not: ' || r::text);
  perform pg_temp.expect((r #>> '{0,carried}')::integer = 2 and (r #>> '{1,carried}')::integer = 1 and r #> '{0,newest}' = 'null'::jsonb, 'carried and no answers: ' || r::text);
  -- Someone answers the stale one: its newest activity is now recent, so it comes back, and its last day is later.
  qans := tests.post(ann, tq, 'An answer to everything.', t_at - interval '2 days');
  r := staff_loose_ends('lq-boss', t_at, 5);
  perform pg_temp.expect((select array_agg(x ->> 'act') from jsonb_array_elements(r) x) = array[q1::text, q2::text, q3::text, q4::text], 'an answer renews every end it comes after: ' || (select string_agg(x ->> 'line', ',') from jsonb_array_elements(r) x));
  perform pg_temp.expect(r #>> '{0,newest,name}' = 'Lq Ann' and (r #>> '{0,newest,at}')::timestamptz = t_at - interval '2 days' and r #> '{0,lastDay}' = 'false', 'the answer is the newest activity: ' || (r -> 0)::text);
  -- Three days after that answer is the last day (answered 2 days before `at`, days = 5: the fifth day is 3 days on).
  perform pg_temp.expect(staff_loose_ends('lq-boss', t_at + interval '2 days', 5) -> 0 ->> 'lastDay' = 'true' and jsonb_array_length(staff_loose_ends('lq-boss', t_at + interval '3 days', 5)) = 0, 'it ages on from the answer');
  perform pg_temp.expect(staff_loose_ends('lq-nobody', t_at, 5) = '[]'::jsonb, 'a persona with no written row has no loose ends');
  perform pg_temp.expect(staff_loose_ends('lq-boss', '2020-01-01T00:00:00Z', 5) = '[]'::jsonb, 'before any row there is nothing');
end $$;

-- A loose end early in a busy thread: one persona end on an Act followed by 4,000 posts of another character. The facts read only the newest answer, so the read stops at the first shown post however many follow
-- (an exact count walked every later post, each probed in acts_public: 80,321 buffers measured here, 36,505 and 405 ms on a reviewer's run; reading one answer measured 587, the thread's seq range and the persona's
-- days). The bound, 2,000, is well under the walk and over the read. The keys carry no count.
create function pg_temp.buffers_of(call_sql text) returns bigint language plpgsql as $$
declare plan jsonb;
begin
  execute call_sql;
  execute 'explain (analyze, buffers, format json) ' || call_sql into plan;
  return coalesce((plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint, 0) + coalesce((plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint, 0);
end $$;
do $$
declare
  t_at timestamptz := '2026-12-02T09:23:00Z';
  boss uuid; tb uuid := tests.thread('Lb Busy');
  cy uuid := tests.character(tests.account('lb-cy'), 'Lb Cy');
  lb uuid; m bigint; r jsonb; touched bigint;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Lb Boss', 'lb-boss', 'persona', now()) returning id into boss;
  perform set_config('kayfabb.staff_writer', 'on', true);
  lb := tests.post(boss, tb, 'Anyone?', t_at - interval '3 days');
  insert into acts (character, kind, thread, payload, created_at)
  select cy, 'post', tb, jsonb_build_object('body', 'Busy ' || g), t_at - interval '3 days' + g * interval '1 minute' from generate_series(1, 4000) g;
  analyze acts;
  m := pg_temp.meet('2026-12-02T00:23:00Z');
  perform apply_recap(m, 'lb-boss', pg_temp.written('2026-12-01T00:23:00Z', '2026-12-02T00:23:00Z', '[]', jsonb_build_array(jsonb_build_object('act', lb, 'line', 'Busy one.'))), null, null);
  r := staff_loose_ends('lb-boss', t_at, 5);
  perform pg_temp.expect(jsonb_array_length(r) = 1 and r #>> '{0,newest,name}' = 'Lb Cy' and (r #>> '{0,newest,at}')::timestamptz = t_at - interval '3 days' + 4000 * interval '1 minute',
    'the busy end''s newest answer is the thread''s last post: ' || r::text);
  touched := pg_temp.buffers_of(format('select staff_loose_ends(%L, %L, 5)', 'lb-boss', t_at));
  raise notice 'a loose end before 4,000 later posts touches % buffers', touched;
  if touched > 2000 then raise exception 'a loose end before 4,000 later posts touches % buffers', touched; end if;
  perform pg_temp.expect((select array_agg(k order by k) from jsonb_object_keys(r -> 0) k) = array['act', 'carried', 'lastDay', 'line', 'newest', 'raisedAt'], 'a busy end''s keys: ' || (select string_agg(k, ',') from jsonb_object_keys(r -> 0) k));
end $$;

-- The same functions called as the service role, as an Edge Function holds it.
do $$
declare r jsonb;
begin
  perform tests.become_service();
  r := staff_day_record('sr-boss', '2026-11-10T09:00:00Z', '2026-11-11T09:00:00Z', '{"threadsMost": 2, "postsMost": 2, "repliesMost": 5}');
  perform pg_temp.expect((r ->> 'wrote')::integer = 4, 'the service role reads the day');
  perform pg_temp.expect(staff_diary('ap-boss', 7, '2026-11-21T09:23:00Z') is not null and staff_loose_ends('lq-boss', '2026-12-01T09:23:00Z', 5) is not null and staff_day_last('ap-boss') is not null
    and site_activity('2026-11-04T09:00:00Z', '2026-11-04T21:00:00Z', '2026-11-01T06:00:00Z') is not null and staff_day_done(1, 'ap-boss') is not null, 'and the rest');
  perform tests.unbecome();
  perform tests.become(tests.account('sr-anyone'));
  perform pg_temp.expect(pg_temp.coded($q$select staff_day_record('sr-boss', '2026-11-10T09:00:00Z', '2026-11-11T09:00:00Z', '{"threadsMost": 2, "postsMost": 2, "repliesMost": 5}')$q$) like '42501%', 'a signed-in player may not read a persona''s day');
  perform pg_temp.expect(pg_temp.coded($q$select staff_diary('ap-boss', 7, now())$q$) like '42501%', 'nor its diary');
  perform tests.unbecome();
end $$;
