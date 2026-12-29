-- Acceptance: a player's tag summons a persona (docs/plans/2026-12-29-summoned-staff-plan.md, Task 1).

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
-- How often a post is listed among a persona's waiting replies for its thread.
create function pg_temp.listed(k text, the_post uuid, since timestamptz default now() - interval '48 hours') returns integer language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := pool_waiting(array[k], since);
  perform tests.unbecome();
  return (select count(*) from jsonb_array_elements(got) g, jsonb_array_elements(g -> 'replies') r
          where g ->> 'staff' = k and g ->> 'thread' = (select thread::text from acts where id = the_post) and r ->> 'act' = the_post::text);
end $$;

do $$
declare
  ann uuid := tests.account('tg-ann');
  annie uuid := tests.character(ann, 'Tg Annie');
  t uuid; t2 uuid; own uuid; shut uuid; spare uuid; boss uuid; move uuid; st jsonb;
  body_ text; r uuid; r2 uuid; quoted uuid; said uuid; theirs uuid; by_staff uuid; shut_tag uuid; shut_reply uuid; shut_said uuid; sess bigint; heard jsonb; role_name text;
begin
  -- A tag waits on a persona that has posted in the thread, and on one that has not.
  perform pg_temp.persona('tg-one'); perform pg_temp.persona('tg-two'); perform pg_temp.persona('tg-three'); perform pg_temp.persona('tg-four');
  t := tests.thread('Tags');
  said := pg_temp.bot('tg-one', t, 'I was here.');
  r := pg_temp.say(annie, t, 'Hey ' || pg_temp.tag('tg-two'));
  perform pg_temp.expect(pg_temp.listed('tg-two', r) = 1, 'a tag of a persona that has not posted in the thread does not wait');
  r2 := pg_temp.say(annie, t, 'And ' || pg_temp.tag('tg-one'));
  perform pg_temp.expect(pg_temp.listed('tg-one', r2) = 1, 'a tag of a persona that has posted in the thread does not wait');
  perform pg_temp.expect(pg_temp.listed('tg-two', r2) = 0, 'a post waits on a persona it does not tag');

  -- The opening post of a new thread.
  body_ := 'Where are you, ' || pg_temp.tag('tg-three');
  perform tests.become(ann);
  st := start_thread('general', annie, 'Calling', body_);
  perform tests.unbecome();
  r := (select id from acts where thread = (select id from threads where title = 'Calling') and kind = 'post' order by seq limit 1);
  perform pg_temp.expect(pg_temp.listed('tg-three', r) = 1, 'the opening post of a new thread does not wait');

  -- Two tags wait on both; a quote and a tag of one persona are listed once.
  r := pg_temp.say(annie, t, pg_temp.tag('tg-three') || ' ' || pg_temp.tag('tg-four'));
  perform pg_temp.expect(pg_temp.listed('tg-three', r) = 1 and pg_temp.listed('tg-four', r) = 1, 'a post tagging two personas does not wait on both');
  quoted := pg_temp.say(annie, t, format('[quote=%s]I was here.[/quote] %s', said, pg_temp.tag('tg-one')), said);
  perform pg_temp.expect(pg_temp.listed('tg-one', quoted) = 1, 'a post that quotes and tags a persona is not listed once');

  -- [holds] A reply that quotes a persona's post waits as before.
  r := pg_temp.say(annie, t, format('[quote=%s]I was here.[/quote] Were you?', said), said);
  perform pg_temp.expect(pg_temp.listed('tg-one', r) = 1, 'a reply quoting a persona''s post does not wait');

  -- A tag inside a quote, code or noparse, and a bare name, wait on nobody.
  r := pg_temp.say(annie, t, '[quote]' || pg_temp.tag('tg-four') || '[/quote] no');
  perform pg_temp.expect(pg_temp.listed('tg-four', r) = 0, 'a tag inside a quote waits');
  r := pg_temp.say(annie, t, '[code]' || pg_temp.tag('tg-four') || '[/code]');
  perform pg_temp.expect(pg_temp.listed('tg-four', r) = 0, 'a tag inside code waits');
  r := pg_temp.say(annie, t, '[noparse]' || pg_temp.tag('tg-four') || '[/noparse]');
  perform pg_temp.expect(pg_temp.listed('tg-four', r) = 0, 'a tag inside noparse waits');
  r := pg_temp.say(annie, t, 'Tg Four, are you there?');
  perform pg_temp.expect(pg_temp.listed('tg-four', r) = 0, 'a bare name waits');

  -- A staff character's tag waits on nobody; pool_mentioned lists it, and not a player's.
  by_staff := pg_temp.bot('tg-one', t, 'Ask ' || pg_temp.tag('tg-four'));
  perform pg_temp.expect(pg_temp.listed('tg-four', by_staff) = 0, 'a staff character''s tag waits');
  theirs := pg_temp.say(annie, t, 'Ask ' || pg_temp.tag('tg-four'));
  heard := pool_mentioned(now() - interval '1 day', now() + interval '1 day');
  perform pg_temp.expect(exists (select 1 from jsonb_array_elements(heard) m where m ->> 'staff' = 'tg-four' and m ->> 'act' = by_staff::text), 'pool_mentioned does not list a staff character''s tag');
  perform pg_temp.expect(not exists (select 1 from jsonb_array_elements(heard) m where m ->> 'act' = theirs::text), 'pool_mentioned lists a player''s tag');

  -- A tag added by an edit waits on nobody.
  perform pg_temp.persona('tg-edit');
  r := pg_temp.say(annie, t, 'Nothing yet.');
  body_ := 'Now ' || pg_temp.tag('tg-edit');
  perform tests.become(ann);
  perform edit_post(r, annie, body_);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.listed('tg-edit', r) = 0, 'a tag added by an edit waits');

  -- A turn answers a tag that waits, and the post still waits on the other persona it tags.
  perform pg_temp.persona('tg-five'); perform pg_temp.persona('tg-six');
  r := pg_temp.say(annie, t, pg_temp.tag('tg-five') || ' ' || pg_temp.tag('tg-six'));
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, 'tg-five', now() - interval '1 hour', now() + interval '1 hour') returning id into sess;
  perform tests.become_service();
  perform write_staff_turn('tg-five', sess, t, r, array[r], 'Answering.', 0);
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.listed('tg-five', r) = 0, 'an answered tag still waits');
  perform pg_temp.expect(pg_temp.listed('tg-six', r) = 1, 'the other persona tagged no longer waits');

  -- A tag older than `since` is not listed.
  perform pg_temp.expect(pg_temp.listed('tg-six', r, now() + interval '1 minute') = 0, 'a tag older than since is listed');

  -- A summons in a thread closed now is not listed; open again within the wait, it is.
  perform pg_temp.persona('tg-shut');
  insert into boards (slug, name) values ('shutting', 'Shutting') returning id into shut;
  insert into boards (slug, name) values ('spare', 'Spare') returning id into spare;
  insert into threads (board, title) values (shut, 'Behind a door') returning id into t2;
  shut_said := pg_temp.bot('tg-shut', t2, 'Inside.');
  shut_tag := pg_temp.say(annie, t2, 'Hello ' || pg_temp.tag('tg-shut'));
  shut_reply := pg_temp.say(annie, t2, format('[quote=%s]Inside.[/quote] Still?', shut_said), shut_said);
  perform pg_temp.expect(pg_temp.listed('tg-shut', shut_tag) = 1 and pg_temp.listed('tg-shut', shut_reply) = 1, 'a summons on an open board does not wait');
  boss := pg_temp.persona('tg-boss');
  insert into move_kinds (key, structural, shapes_board, lasting) values ('mergeBoard', true, true, true) on conflict do nothing;
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into acts (character, kind, thread, payload) values (boss, 'move', t2, jsonb_build_object('kind', 'mergeBoard', 'params', jsonb_build_object('board', shut, 'into', spare))) returning id into move;
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect((select closed from boards_now where id = shut), 'the board did not close');
  perform pg_temp.expect(pg_temp.listed('tg-shut', shut_tag) = 0, 'a tag in a closed thread is listed');
  perform pg_temp.expect(pg_temp.listed('tg-shut', shut_reply) = 0, 'a reply in a closed thread is listed');
  perform end_move(move, 'reversed', 'admin');
  perform pg_temp.expect(pg_temp.listed('tg-shut', shut_tag) = 1 and pg_temp.listed('tg-shut', shut_reply) = 1, 'a summons is not listed once its thread opens again');

  -- persona_tags is append-only and closed to every API role.
  perform pg_temp.expect(exists (select 1 from persona_tags), 'no tag was recorded');
  perform pg_temp.expect(pg_temp.refused('update persona_tags set at = at'), 'persona_tags takes an update');
  perform pg_temp.expect(pg_temp.refused('delete from persona_tags'), 'persona_tags takes a delete');
  perform pg_temp.expect(pg_temp.refused('truncate persona_tags'), 'persona_tags takes a truncate');
  foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
    perform pg_temp.expect(not has_table_privilege(role_name, 'persona_tags', 'select, insert, update, delete'), role_name || ' may read or write persona_tags');
  end loop;
end $$;
