-- Acceptance: the thread page and the log say who read a post (docs/plans/2026-12-29-summoned-staff-plan.md, Task 5).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.persona(k text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', now()) returning id
$$;
create function pg_temp.tag(k text) returns text language sql as $$ select format('@[%s](%s)', name, id) from characters where staff = k $$;
create function pg_temp.say(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select owner from characters where id = through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;
create function pg_temp.bot(k text, in_thread uuid, body text) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  r := write_staff_act(k, 'post', in_thread, null, jsonb_build_object('body', body));
  return (r ->> 'id')::uuid;
end $$;
-- A visit open from `from_` to `to_`, both counted from now.
create function pg_temp.visit(k text, from_ interval default interval '-1 hour', to_ interval default interval '1 hour') returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() + from_, now() + to_) returning id
$$;
insert into settings (key, value) values ('pool', '{"weekly": 20, "holdback": 0.2, "threadsWeekly": 1, "cardRarityMost": "common", "priorityDays": 28, "notesRead": 12, "chatterThreadPosts": 8, "strengths": {"named": 5, "quoted": 5, "legacy": 5, "successorStumbles": 5, "oldFlame": 5, "homeTurf": 2, "seasonTurn": 2, "hotOnBeat": 2}, "sessions": {"perDay": 3, "minutes": {"least": 20, "most": 60}, "waking": {"from": 13, "to": 5}}, "turns": {"waitHours": 48, "perThread": 6, "perSession": 10}, "charsPerDay": 1000000, "readMost": 40000, "chatterCron": "37 17 * * *"}')
  on conflict (key) do update set value = excluded.value;
create function pg_temp.pass(k text, sess bigint, in_thread uuid, answers uuid[], ago interval) returns uuid language plpgsql as $$
declare got jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - ago)::text, true);
  perform tests.become_service();
  got := pass_summons(k, sess, in_thread, answers, 0);
  perform tests.unbecome();
  perform set_config('kayfabb.staff_act_at', '', true);
  return (got -> 0 ->> 'id')::uuid;
end $$;
create function pg_temp.page(viewer uuid, t uuid, n integer default 1) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(viewer);
  got := thread_page(t, n, null, 2, null);
  perform tests.unbecome();
  return got;
end $$;
-- A row's id, whether the field holds the id or the Act.
create function pg_temp.id_in(row_ jsonb, field text) returns text language sql as $$
  select case when jsonb_typeof(row_ -> field) = 'object' then row_ -> field ->> 'id' else row_ ->> field end
$$;
-- The seen rows of a page, oldest first as given: act, post, by.
create function pg_temp.seen_of(page jsonb) returns text language sql as $$
  select coalesce(string_agg(pg_temp.id_in(e, 'act') || ' ' || pg_temp.id_in(e, 'post') || ' ' || pg_temp.id_in(e, 'by'), ', ' order by n), '')
  from jsonb_array_elements(page -> 'seen') with ordinality x(e, n)
$$;
create function pg_temp.log(viewer uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(viewer);
  got := log_page(null::timestamptz, 200);
  perform tests.unbecome();
  return got;
end $$;

do $$
declare
  ann uuid := tests.account('sr-ann'); bob uuid := tests.account('sr-bob'); cat uuid := tests.account('sr-cat');
  annie uuid := tests.character(ann, 'Sr Annie'); bo uuid := tests.character(bob, 'Sr Bo'); cy uuid := tests.character(cat, 'Sr Cy');
  t uuid := tests.thread('Read and left'); t2 uuid := tests.thread('Veiled');
  one uuid; two_ uuid; s1 bigint; s2 bigint; r uuid; q uuid; v uuid; first_ uuid; second_ uuid; veiled_seen uuid; play uuid;
  want text; page jsonb; rows_ jsonb; e jsonb;
begin
  one := pg_temp.persona('sr-one'); two_ := pg_temp.persona('sr-two');
  s1 := pg_temp.visit('sr-one'); s2 := pg_temp.visit('sr-two');
  r := pg_temp.say(annie, t, pg_temp.tag('sr-one') || ' ' || pg_temp.tag('sr-two'));
  perform pg_temp.say(bo, t, 'Filler.'); perform pg_temp.say(bo, t, 'More filler.'); perform pg_temp.say(bo, t, 'Still more.');

  page := pg_temp.page(ann, t);
  perform pg_temp.expect(page ? 'seen', 'thread_page has no seen');
  perform pg_temp.expect(page -> 'seen' = '[]'::jsonb, 'seen is not empty where nobody read');

  first_ := pg_temp.pass('sr-one', s1, t, array[r], interval '1 hour');
  second_ := pg_temp.pass('sr-two', s2, t, array[r], interval '30 minutes');
  want := format('%s %s %s, %s %s %s', first_, r, one, second_, r, two_);
  page := pg_temp.page(ann, t);
  perform pg_temp.expect(pg_temp.seen_of(page) = want, 'the author''s page: ' || coalesce(page ->> 'seen', 'null'));
  perform pg_temp.expect((page -> 'seen' -> 0 ->> 'at')::timestamptz = (select created_at from acts where id = first_), 'the time is not the pass''s');
  perform pg_temp.expect((select count(distinct p -> 'character' ->> 'id') from jsonb_array_elements(page -> 'people') p where p -> 'character' ->> 'id' in (one::text, two_::text)) = 2, 'people does not hold each reader');
  perform pg_temp.expect(pg_temp.page(bob, t) -> 'seen' = page -> 'seen', 'another player sees another seen');
  perform pg_temp.expect(pg_temp.page(ann, t, 2) -> 'seen' = '[]'::jsonb, 'a page without the post lists its readers');

  -- The log: the caller's own posts, newest first.
  q := pg_temp.say(annie, t, pg_temp.tag('sr-one'));
  veiled_seen := pg_temp.pass('sr-two', s2, t, array[pg_temp.say(bo, t, pg_temp.tag('sr-two'))], interval '20 minutes');
  rows_ := pg_temp.log(ann) -> 'seen';
  perform pg_temp.expect(jsonb_array_length(rows_) = 2, 'the author''s log does not hold two seen rows: ' || coalesce(rows_::text, 'null'));
  perform pg_temp.expect(pg_temp.id_in(rows_ -> 0, 'act') = second_::text and pg_temp.id_in(rows_ -> 1, 'act') = first_::text, 'the log is not newest first');
  e := rows_ -> 1;
  perform pg_temp.expect(pg_temp.id_in(e, 'post') = r::text and pg_temp.id_in(e, 'character') = annie::text and pg_temp.id_in(e, 'by') = one::text
    and e ->> 'byName' = 'Sr One' and (e ->> 'at')::timestamptz = (select created_at from acts where id = first_), 'a log row: ' || e::text);
  perform pg_temp.expect(e -> 'place' ->> 'kind' = 'post' and e -> 'place' ->> 'thread' = t::text and e -> 'place' ->> 'title' = 'Read and left'
    and (e -> 'place' ->> 'seq')::integer = (select seq from acts where id = r), 'a log row''s place: ' || e::text);
  rows_ := pg_temp.log(bob) -> 'seen';
  perform pg_temp.expect(jsonb_array_length(rows_) = 1 and pg_temp.id_in(rows_ -> 0, 'act') = veiled_seen::text, 'the other player''s log lists more than their own');

  -- A post under a live author veil lists no readers; when the veil ends, it does.
  v := pg_temp.say(cy, t2, pg_temp.tag('sr-one'));
  first_ := pg_temp.pass('sr-one', s1, t2, array[v], interval '10 minutes');
  perform pg_temp.expect(pg_temp.seen_of(pg_temp.page(bob, t2)) = format('%s %s %s', first_, v, one), 'the reader is not listed before the veil');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('srveil', 'Sr Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  play := tests.act(bo, 'card', t2, jsonb_build_object('card', 'srveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), v);
  insert into post_veils (play, post, veil, author, ends_at) values (play, v, 'author', cy, now() + interval '1 day');
  perform pg_temp.expect(pg_temp.page(bob, t2) -> 'seen' = '[]'::jsonb and pg_temp.page(cat, t2) -> 'seen' = '[]'::jsonb, 'a veiled post lists its readers');
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', t2, play, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
  perform pg_temp.expect(pg_temp.seen_of(pg_temp.page(bob, t2)) = format('%s %s %s', first_, v, one), 'the reader is not listed once the veil ends');
end $$;
