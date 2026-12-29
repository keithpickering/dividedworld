-- Acceptance: the `seen` Act and the pass (docs/plans/2026-12-29-summoned-staff-plan.md, Task 4).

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
create function pg_temp.listed(k text, the_post uuid) returns boolean language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := pool_waiting(array[k], now() - interval '48 hours');
  perform tests.unbecome();
  return exists (select 1 from jsonb_array_elements(got) g, jsonb_array_elements(g -> 'replies') r where g ->> 'staff' = k and r ->> 'act' = the_post::text);
end $$;
create function pg_temp.pass(k text, sess bigint, in_thread uuid, answers uuid[], n integer default 0) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := pass_summons(k, sess, in_thread, answers, n);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.pass_refused(k text, sess bigint, in_thread uuid, answers uuid[], what text) returns void language plpgsql as $$
declare n integer := (select count(*) from acts where kind = 'seen');
begin
  perform pg_temp.expect(pg_temp.refused(format('select pg_temp.pass(%L, %s, %L, %L::uuid[])', k, sess, in_thread, answers)), 'pass_summons took ' || what);
  perform pg_temp.expect((select count(*) from acts where kind = 'seen') = n, 'a refused pass wrote something: ' || what);
end $$;
create function pg_temp.owed(k text, authors uuid[]) returns uuid[] language plpgsql as $$
declare got uuid[];
begin
  perform tests.become_service();
  got := owed_answer(k, authors);
  perform tests.unbecome();
  return (select coalesce(array_agg(x order by x), '{}') from unnest(got) x);
end $$;
create function pg_temp.set_of(variadic ids uuid[]) returns uuid[] language sql as $$ select array_agg(x order by x) from unnest(ids) x $$;
create function pg_temp.visit_of(k text, sess bigint) returns jsonb language sql as $$
  select jsonb_build_object('spent', s -> 'spent', 'byThread', s -> 'spentByThread') from jsonb_array_elements(sessions_awake(now())) s where (s ->> 'session')::bigint = sess
$$;
create function pg_temp.row_of(t uuid) returns jsonb language sql as $$
  select jsonb_build_object('last_at', last_at, 'last_seq', last_seq, 'replies', replies, 'last_act', last_act, 'last_character', last_character) from thread_list where id = t
$$;
create function pg_temp.seen_by_hand(by_ uuid, in_thread uuid, target uuid, payload jsonb) returns void language plpgsql as $$
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (by_, 'seen', in_thread, target, payload);
  perform set_config('kayfabb.staff_writer', '', true);
end $$;

do $$
declare
  ann uuid := tests.account('pa-ann'); bob uuid := tests.account('pa-bob'); cat uuid := tests.account('pa-cat');
  annie uuid := tests.character(ann, 'Pa Annie'); ann_two uuid := tests.character(ann, 'Pa Annie Two');
  bo uuid := tests.character(bob, 'Pa Bo'); cy uuid := tests.character(cat, 'Pa Cy');
  t uuid := tests.thread('Passing');
  one uuid; two_ uuid; sess bigint; other bigint; shut bigint; r1 uuid; r2 uuid; r3 uuid; r4 uuid; plain uuid; x uuid; y uuid;
  got jsonb; before_visit jsonb; before_chars bigint; before_row jsonb; before_posts integer; kind_ text; role_name text;
begin
  perform pg_temp.expect(to_regprocedure('pass_summons(text,bigint,uuid,uuid[],integer)') is not null, 'there is no pass_summons');
  perform pg_temp.expect(to_regprocedure('owed_answer(text,uuid[])') is not null, 'there is no owed_answer');
  one := pg_temp.persona('pa-one'); two_ := pg_temp.persona('pa-two');
  sess := pg_temp.visit('pa-one'); other := pg_temp.visit('pa-two'); shut := pg_temp.visit('pa-one', interval '-3 hours', interval '-2 hours');

  r1 := pg_temp.say(annie, t, pg_temp.tag('pa-one') || ' ' || pg_temp.tag('pa-two'));
  r2 := pg_temp.say(bo, t, pg_temp.tag('pa-one'));
  before_visit := pg_temp.visit_of('pa-one', sess);
  before_chars := turn_chars_since(now() - interval '1 day');
  before_row := pg_temp.row_of(t);
  before_posts := coalesce((select posts from character_post_counts where "character" = one), 0);

  -- The first pass is dated an hour back, so that what is written after it in this transaction is later than it.
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  got := pg_temp.pass('pa-one', sess, t, array[r2, r1], 500);
  perform set_config('kayfabb.staff_act_at', '', true);
  perform pg_temp.expect(jsonb_array_length(got) = 2 and got -> 0 ->> 'target_act_id' = r2::text and got -> 1 ->> 'target_act_id' = r1::text, 'pass_summons does not answer the seen Acts in the order of the answers: ' || got::text);
  perform pg_temp.expect((select count(*) from acts a where a.id in ((got -> 0 ->> 'id')::uuid, (got -> 1 ->> 'id')::uuid)
      and a.kind = 'seen' and a.character = one and a.thread = t and a.seq is null and a.payload = '{}'::jsonb and a.target_act_id in (r1, r2)) = 2, 'the seen Acts are not as they should be');
  perform pg_temp.expect(not pg_temp.listed('pa-one', r1) and not pg_temp.listed('pa-one', r2), 'a passed post still waits');
  perform pg_temp.expect(pg_temp.listed('pa-two', r1), 'a passed post no longer waits on the other persona');

  -- A pass is no turn, and costs its characters.
  perform pg_temp.expect(pg_temp.visit_of('pa-one', sess) = before_visit, 'a pass counted as a turn');
  perform pg_temp.expect(turn_chars_since(now() - interval '1 day') - before_chars = 500, 'a pass did not add its characters');
  perform pg_temp.expect(pg_temp.row_of(t) = before_row, 'a pass moved the thread in the board''s list');
  perform pg_temp.expect(coalesce((select posts from character_post_counts where "character" = one), 0) = before_posts, 'a pass counted as a post');

  -- Those passed over are owed an answer by that persona alone.
  perform pg_temp.expect(pg_temp.owed('pa-one', array[annie, bo, cy]) = pg_temp.set_of(annie, bo), 'owed_answer does not name the passed authors');
  perform pg_temp.expect(pg_temp.owed('pa-two', array[annie, bo, cy]) = '{}'::uuid[], 'another persona owes them too');

  -- No pass where an author is owed, where a post does not wait, for no post, or in a visit that is not this persona's or not open.
  r3 := pg_temp.say(annie, t, 'Again ' || pg_temp.tag('pa-one'));
  x := pg_temp.say(cy, t, pg_temp.tag('pa-one'));
  plain := pg_temp.say(cy, t, 'To nobody.');
  perform pg_temp.pass_refused('pa-one', sess, t, array[r3], 'an author who is owed');
  perform pg_temp.pass_refused('pa-one', sess, t, array[x, r3], 'one author of two who is owed');
  perform pg_temp.pass_refused('pa-one', sess, t, array[plain], 'a post that waits on nobody');
  perform pg_temp.pass_refused('pa-one', sess, t, array[r1], 'a post already passed');
  perform pg_temp.pass_refused('pa-one', sess, t, '{}', 'no post');
  perform pg_temp.pass_refused('pa-one', other, t, array[x], 'another persona''s visit');
  perform pg_temp.pass_refused('pa-one', shut, t, array[x], 'a visit that is over');

  -- An answer to a later post clears what was owed; another pass owes again.
  perform tests.become_service();
  perform write_staff_turn('pa-one', sess, t, r3, array[r3], 'Fine.', 0);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.owed('pa-one', array[annie, bo, cy]) = array[bo], 'an answered author is still owed');
  r4 := pg_temp.say(annie, t, 'Once more ' || pg_temp.tag('pa-one'));
  perform pg_temp.pass('pa-one', sess, t, array[r4]);
  perform pg_temp.expect(pg_temp.owed('pa-one', array[annie, bo, cy]) = pg_temp.set_of(annie, bo), 'a second pass does not owe the author again');

  -- Two characters of one account are two authors.
  x := pg_temp.say(annie, t, pg_temp.tag('pa-two'));
  y := pg_temp.say(ann_two, t, pg_temp.tag('pa-two'));
  perform pg_temp.pass('pa-two', other, t, array[x]);
  perform pg_temp.expect(pg_temp.owed('pa-two', array[annie, ann_two]) = array[annie], 'one character''s pass owes another of the account');
  perform pg_temp.pass('pa-two', other, t, array[y]);
  perform pg_temp.expect(pg_temp.owed('pa-two', array[annie, ann_two]) = pg_temp.set_of(annie, ann_two), 'the second character is not owed for itself');

  -- A seen Act has a target and says nothing.
  plain := pg_temp.say(cy, t, 'One more to nobody.');
  perform pg_temp.expect(pg_temp.refused(format('select pg_temp.seen_by_hand(%L, %L, %L, %L)', two_, t, plain, '{"note": "x"}')), 'a seen with a payload was taken');
  perform pg_temp.expect(pg_temp.refused(format('select pg_temp.seen_by_hand(%L, %L, null, %L)', two_, t, '{}')), 'a seen with no target was taken');
  perform pg_temp.seen_by_hand(two_, t, plain, '{}');

  -- Nobody reacts to one.
  kind_ := (select key from reaction_kinds where not retired limit 1);
  perform tests.become(cat);
  perform react(r2, cy, kind_);
  perform pg_temp.expect(pg_temp.refused(format('select react(%L, %L, %L)', got -> 0 ->> 'id', cy, kind_)), 'a seen was reacted to');
  perform tests.unbecome();

  perform pg_temp.expect(has_function_privilege('service_role', 'pass_summons(text,bigint,uuid,uuid[],integer)', 'execute') and has_function_privilege('service_role', 'owed_answer(text,uuid[])', 'execute'), 'service_role may not call them');
  foreach role_name in array array['anon', 'authenticated'] loop
    perform pg_temp.expect(not has_function_privilege(role_name, 'pass_summons(text,bigint,uuid,uuid[],integer)', 'execute') and not has_function_privilege(role_name, 'owed_answer(text,uuid[])', 'execute'), role_name || ' may call them');
  end loop;
end $$;
