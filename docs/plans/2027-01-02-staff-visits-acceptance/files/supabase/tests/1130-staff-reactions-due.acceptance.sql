-- Acceptance: what staff may react to, and reactions waiting to land (Task 3; supabase/migrations/1130_staff_reactions_due.sql).

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.persona(k text, debuted timestamptz default now()) returns uuid language plpgsql as $$
declare id uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values (initcap(replace(k, '-', ' ')), k, 'persona', debuted) returning characters.id into id;
  if debuted is not null then insert into staff_offices (staff, office, cause) values (k, 'member', 'seed'); end if;
  return id;
end $$;
create function pg_temp.visit(k text) returns bigint language sql as $$
  insert into staff_sessions (day, staff, starts_at, ends_at) values ((now() at time zone 'utc')::date, k, now() - interval '1 hour', now() + interval '1 hour') returning id
$$;
create function pg_temp.may(k text, acts uuid[]) returns uuid[] language plpgsql as $$
declare got uuid[];
begin
  perform tests.become_service();
  execute 'select staff_may_react($1, $2)' into got using k, acts;
  perform tests.unbecome();
  return (select coalesce(array_agg(x order by x), '{}') from unnest(got) x);
end $$;
create function pg_temp.set_of(variadic ids uuid[]) returns uuid[] language sql as $$ select array_agg(x order by x) from unnest(ids) x $$;
create function pg_temp.row_(a uuid, kind text, at timestamptz default now() + interval '10 minutes') returns jsonb language sql as $$
  select jsonb_build_object('act', a, 'kind', kind, 'at', at)
$$;
create function pg_temp.queue(k text, sess bigint, variadic rows_ jsonb[]) returns integer language plpgsql as $$
declare got integer;
begin
  perform tests.become_service();
  execute 'select queue_staff_reactions($1, $2, $3)' into got using k, sess, to_jsonb(rows_);
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.soon(until_ timestamptz) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  execute 'select staff_reactions_soon($1)' into got using until_;
  perform tests.unbecome();
  return got;
end $$;
-- The id of the waiting row due at that instant; each row here is queued for an instant of its own.
create function pg_temp.due_at(at_ timestamptz) returns bigint language sql as $$
  select (e ->> 'id')::bigint from jsonb_array_elements(pg_temp.soon(now() + interval '2 days')) e where (e ->> 'at')::timestamptz = at_
$$;
create function pg_temp.land(due bigint) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  execute 'select land_staff_reaction($1)' into got using due;
  perform tests.unbecome();
  return nullif(got, 'null'::jsonb);
end $$;
create function pg_temp.leave(k text, the_act uuid, kind text) returns void language plpgsql as $$
begin
  perform tests.become_service();
  execute 'select write_staff_reaction($1, $2, $3)' using k, the_act, kind;
  perform tests.unbecome();
end $$;
create function pg_temp.left_in(k text, t uuid) returns text[] language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  execute 'select left_by_staff($1, $2)' into got using k, t;
  perform tests.unbecome();
  return (select coalesce(array_agg((e ->> 'act') || ' ' || (e ->> 'kind') order by (e ->> 'act') || ' ' || (e ->> 'kind')), '{}') from jsonb_array_elements(got) e);
end $$;
create function pg_temp.tallies() returns text language sql as $$
  select coalesce(string_agg(act || ' ' || kind || ' ' || count, ',' order by act, kind), '') from reaction_tallies
$$;
create function pg_temp.tally(the_act uuid) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(kind, count), '{}') from reaction_tallies where act = the_act
$$;
create function pg_temp.waiting_rows() returns bigint language plpgsql as $$
declare n bigint;
begin execute 'select count(*) from staff_reactions_due' into n; return n; end $$;
create function pg_temp.hide(the_post uuid, admin uuid) returns void language sql as $$
  insert into conduct_decisions (version_act, post, admin, outcome) values (the_post, the_post, admin, 'hide')
$$;
create function pg_temp.duel(a uuid, b uuid, on_post uuid, t uuid) returns uuid language plpgsql as $$
declare act uuid;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel)
    values ('sdduel', 'Sd Duel', 'salty', 'legendary', 'cast', '{character}', interval '1 day', '{"banDays": 3, "restDays": 7}') on conflict do nothing;
  act := tests.act(a, 'card', t, jsonb_build_object('card', 'sdduel', 'message', '', 'config', '{}'::jsonb, 'reach', 'character', 'character', b), on_post);
  insert into duel_sides (play, "character", opens, closes) values (act, a, now() - interval '1 hour', now() + interval '1 day'), (act, b, now() - interval '1 hour', now() + interval '1 day');
  return act;
end $$;
create function pg_temp.sees(rel text) returns boolean language plpgsql as $$
declare n bigint;
begin execute format('select count(*) from public.%I', rel) into n; return n > 0;
exception when insufficient_privilege then return false; end $$;

-- An Act of a staff character's, as a game move writes it.
create function pg_temp.staff_act(by_ uuid, kind text, t uuid, payload jsonb, at timestamptz default now()) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(by_, kind, t, payload, null, at);
  perform set_config('kayfabb.staff_writer', '', true);
  return made;
end $$;

insert into settings (key, value) values ('systemEnabled', 'true') on conflict (key) do update set value = excluded.value;
insert into move_kinds (key, structural) values ('createBoard', true), ('renameBoard', true) on conflict (key) do nothing;
insert into demand_kinds (key) values ('quadrantOnBoard') on conflict do nothing;

do $$
declare
  ann uuid; bob uuid; cat uuid; admin_ uuid; annie uuid; bo uuid; cy uuid; due_ uuid; foe uuid; one uuid; two_ uuid;
  t uuid; other uuid; t2 uuid; shut_t uuid; away_t uuid; opener uuid; p uuid; card uuid; staffed uuid; hidden uuid; veiled uuid; veil uuid; shut uuid;
  dueller uuid; duelled uuid; duel_card uuid; ghost uuid := gen_random_uuid(); sysboard uuid; sys uuid; mk uuid; shut_board uuid; away_board uuid;
  before_move uuid; after_move uuid; elsewhere uuid; move_ uuid;
  sess bigint; sess2 bigint; got uuid[]; kept integer; tallies_ text; list jsonb; answer jsonb; d bigint; n bigint; f text; role_ text;
  at1 timestamptz := now() + interval '20 minutes'; at2 timestamptz := now() + interval '10 minutes'; at3 timestamptz := now() + interval '3 hours';
  ahead timestamptz; went boolean;
begin
  perform pg_temp.expect(to_regprocedure('staff_may_react(text,uuid[])') is not null, 'there is no staff_may_react(staff_key, acts)');
  perform pg_temp.expect(to_regprocedure('queue_staff_reactions(text,bigint,jsonb)') is not null, 'there is no queue_staff_reactions');
  perform pg_temp.expect(to_regprocedure('staff_reactions_soon(timestamp with time zone)') is not null, 'there is no staff_reactions_soon');
  perform pg_temp.expect(to_regprocedure('land_staff_reaction(bigint)') is not null, 'there is no land_staff_reaction');
  perform pg_temp.expect(to_regprocedure('left_by_staff(text,uuid)') is not null, 'there is no left_by_staff');

  ann := tests.account('sd-ann'); bob := tests.account('sd-bob'); cat := tests.account('sd-cat'); admin_ := tests.account('sd-admin');
  insert into admins (account) values (admin_);
  annie := tests.character(ann, 'Sd Annie'); bo := tests.character(bob, 'Sd Bo'); cy := tests.character(cat, 'Sd Cy');
  due_ := tests.character(tests.account('sd-dee'), 'Sd Dee'); foe := tests.character(tests.account('sd-eve'), 'Sd Eve');
  one := pg_temp.persona('sd-one'); two_ := pg_temp.persona('sd-two'); perform pg_temp.persona('sd-boss');
  sess := pg_temp.visit('sd-one'); sess2 := pg_temp.visit('sd-two');
  t := tests.thread('Gate'); t2 := tests.thread('Gate other thread');

  -- ---- What the gate answers ----
  perform tests.become(ann);
  perform start_thread('general', annie, 'Sd opener', 'The opening post.');
  perform tests.unbecome();
  select a.id into opener from acts a where a.character = annie and a.kind = 'post';
  p := tests.post(bo, t, 'A post.');
  card := tests.act(bo, 'card', t, '{"card": "sweetie", "message": "", "config": {}}', p);
  staffed := (write_staff_act('sd-two', 'post', t, null, '{"body": "Staff words."}') ->> 'id')::uuid;
  hidden := tests.post(bo, t, 'Hidden.');
  perform pg_temp.hide(hidden, admin_);
  veiled := tests.post(cy, t, 'Veiled.');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack)
    values ('sdveil', 'Sd Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  veil := tests.act(foe, 'card', t, jsonb_build_object('card', 'sdveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), veiled);
  insert into post_veils (play, post, veil, author, ends_at) values (veil, veiled, 'author', cy, now() + interval '1 day');
  -- A closed board: one made by a move that has since ended.
  sys := tests.thread('Sd system');
  mk := pg_temp.staff_act((select id from characters where staff = 'sd-boss'), 'move', sys, '{"kind": "createBoard", "params": {}}');
  insert into boards (slug, name, created_by_act) values ('sd-shut', 'Sd Shut', mk) returning id into shut_board;
  insert into threads (board, title) values (shut_board, 'On a shut board') returning id into shut_t;
  shut := tests.post(bo, shut_t, 'Before it closed.');
  perform end_move(mk, 'reversed', 'admin');
  perform pg_temp.expect(not board_is_open(shut_board), 'setup: the board did not close');
  dueller := tests.post(due_, t, 'A duelist.');
  duelled := tests.post(foe, t, 'The other duelist.');
  duel_card := pg_temp.duel(due_, foe, duelled, t);

  got := pg_temp.may('sd-one', array[opener, p, card]);
  perform pg_temp.expect(got = pg_temp.set_of(opener, p, card), 'the gate does not answer a post, an opening post and a card play: ' || got::text);
  perform pg_temp.expect(pg_temp.may('sd-one', array[staffed]) = '{}', 'the gate answers a staff post');
  perform pg_temp.expect(pg_temp.may('sd-one', array[hidden]) = '{}', 'the gate answers a hidden post');
  perform pg_temp.expect(pg_temp.may('sd-one', array[veiled]) = '{}', 'the gate answers a post under a live author veil');
  perform pg_temp.expect(pg_temp.may('sd-one', array[shut]) = '{}', 'the gate answers a post on a closed board');
  perform pg_temp.expect(pg_temp.may('sd-one', array[dueller, duelled, duel_card]) = '{}', 'the gate answers an Act of a character in a live duel');
  perform pg_temp.expect(pg_temp.may('sd-one', array[ghost]) = '{}', 'the gate answers an id that is no Act');
  got := pg_temp.may('sd-one', array[staffed, p, hidden, ghost]);
  perform pg_temp.expect(got = array[p], 'the gate does not answer just the allowed of a mixed list: ' || got::text);

  -- A live move that demands a quadrant on a board.
  insert into boards (slug, name) values ('sd-away', 'Sd Away') returning id into away_board;
  insert into threads (board, title) values (away_board, 'Elsewhere') returning id into away_t;
  begin
    before_move := tests.post(bo, t2, 'Before the move.', now() - interval '2 hours');
    move_ := pg_temp.staff_act((select id from characters where staff = 'sd-boss'), 'move', sys, jsonb_build_object('kind', 'renameBoard',
      'params', jsonb_build_object('board', (select id from boards where slug = 'general'), 'name', 'Sd New'),
      'demand', jsonb_build_object('kind', 'quadrantOnBoard', 'params', jsonb_build_object('board', (select id from boards where slug = 'general'), 'quadrant', 'excitedPositive', 'count', 3)),
      'expires_at', now() + interval '3 days'), now() - interval '1 hour');
    perform pg_temp.expect(exists (select 1 from open_moves where move_act = move_), 'setup: the move is not live');
    after_move := tests.post(bo, t2, 'After the move.', now() - interval '30 minutes');
    elsewhere := tests.post(bo, away_t, 'Another board.', now() - interval '30 minutes');
    got := pg_temp.may('sd-one', array[before_move, after_move, elsewhere]);
    perform pg_temp.expect(got = pg_temp.set_of(before_move, elsewhere), 'under a quadrant demand the gate answered ' || got::text || ', not the post made before and the one elsewhere');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Who gets nothing.
  begin
    insert into staff_offices (staff, office, cause) values ('sd-one', 'benched', 'admin');
    perform pg_temp.expect(pg_temp.may('sd-one', array[p]) = '{}', 'the gate answers a benched persona');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.persona('sd-wait', null);
    perform pg_temp.expect(pg_temp.may('sd-wait', array[p]) = '{}', 'the gate answers a waiting persona');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    insert into settings (key, value) values ('systemEnabled', 'false') on conflict (key) do update set value = excluded.value;
    perform pg_temp.expect(pg_temp.may('sd-one', array[p]) = '{}', 'the gate answers while systemEnabled is false');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- Queuing ----
  tallies_ := pg_temp.tallies();
  begin
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up'), pg_temp.row_(card, 'up'));
    perform pg_temp.expect(kept = 2, 'queue_staff_reactions did not answer 2 kept: ' || coalesce(kept::text, 'null'));
    perform pg_temp.expect(pg_temp.tallies() = tallies_, 'queuing changed reaction_tallies');
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(staffed, 'up'), pg_temp.row_(hidden, 'up'), pg_temp.row_(ghost, 'up'), pg_temp.row_(opener, 'nope'));
    perform pg_temp.expect(kept = 0, 'rows the gate leaves out, or of an unknown kind, were kept: ' || kept);
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up'));
    perform pg_temp.expect(kept = 0, 'a reaction already waiting was kept again');
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(staffed, 'up'), pg_temp.row_(opener, 'up'), pg_temp.row_(opener, 'up'));
    perform pg_temp.expect(kept = 1, 'one good row among a left-out one and a repeat should keep 1: ' || kept);
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.leave('sd-one', p, 'up');
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up'));
    perform pg_temp.expect(kept = 0, 'a reaction already left was queued');
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'boo'), pg_temp.row_(p, 'calm'), pg_temp.row_(p, 'wow'));
    perform pg_temp.expect(kept = 2, 'with one left and a cap of 3, queuing three kept ' || kept);
    kept := pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'meh'));
    perform pg_temp.expect(kept = 0, 'a reaction past reactionCap was queued');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- What is due, and landing ----
  begin
    perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up', at1), pg_temp.row_(card, 'calm', at2), pg_temp.row_(opener, 'up', at3));
    list := pg_temp.soon(now() + interval '1 hour');
    perform pg_temp.expect((select array_agg((e.v ->> 'at')::timestamptz order by e.n) from jsonb_array_elements(list) with ordinality e(v, n)) = array[at2, at1],
      'staff_reactions_soon does not list the rows due before then, soonest first: ' || coalesce(list::text, 'null'));
    d := (list -> 1 ->> 'id')::bigint;
    answer := pg_temp.land(d);
    perform pg_temp.expect(pg_temp.tally(p) = '{"up": 1}', 'landing did not add the reaction to the tally: ' || pg_temp.tally(p)::text);
    perform pg_temp.expect(answer ->> 'act' = p::text and answer ->> 'thread' = t::text and answer -> 'tally' = '{"up": 1}'::jsonb,
      'land_staff_reaction does not answer act, thread and tally: ' || coalesce(answer::text, 'null'));
    perform pg_temp.expect(pg_temp.land(d) is null, 'a second landing did not answer null');
    perform pg_temp.expect(pg_temp.tally(p) = '{"up": 1}', 'a second landing added again');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- Landings that add nothing and remove the row.
  ahead := now() - interval '1 minute';
  begin
    perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up', ahead));
    d := pg_temp.due_at(ahead); n := pg_temp.waiting_rows();
    perform pg_temp.hide(p, admin_);
    perform pg_temp.expect(d is not null and pg_temp.land(d) is null, 'a post hidden since was landed on');
    perform pg_temp.expect(pg_temp.tally(p) = '{}' and pg_temp.waiting_rows() = n - 1, 'after a hidden post the tally changed or the row stayed');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up', ahead));
    d := pg_temp.due_at(ahead); n := pg_temp.waiting_rows();
    insert into staff_offices (staff, office, cause) values ('sd-one', 'benched', 'admin');
    perform pg_temp.expect(d is not null and pg_temp.land(d) is null, 'a persona benched since landed a reaction');
    perform pg_temp.expect(pg_temp.tally(p) = '{}' and pg_temp.waiting_rows() = n - 1, 'after a bench the tally changed or the row stayed');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up', ahead));
    d := pg_temp.due_at(ahead); n := pg_temp.waiting_rows();
    insert into settings (key, value) values ('systemEnabled', 'false') on conflict (key) do update set value = excluded.value;
    perform pg_temp.expect(d is not null and pg_temp.land(d) is null, 'a reaction landed while the staff are switched off');
    perform pg_temp.expect(pg_temp.tally(p) = '{}' and pg_temp.waiting_rows() = n - 1, 'with the staff switched off the tally changed or the row stayed');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up', ahead));
    d := pg_temp.due_at(ahead); n := pg_temp.waiting_rows();
    perform pg_temp.duel(bo, cy, p, t);
    perform pg_temp.expect(d is not null and pg_temp.land(d) is null, 'a reaction landed on a character that entered a duel since');
    perform pg_temp.expect(pg_temp.tally(p) = '{}' and pg_temp.waiting_rows() = n - 1, 'after a duel the tally changed or the row stayed');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;
  begin
    perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'up', now() - interval '7 hours'), pg_temp.row_(card, 'up', now() - interval '5 hours'));
    d := pg_temp.due_at(now() - interval '7 hours'); n := pg_temp.waiting_rows();
    perform pg_temp.expect(d is not null and pg_temp.land(d) is null, 'a row more than 6 hours late was landed');
    perform pg_temp.expect(pg_temp.tally(p) = '{}' and pg_temp.waiting_rows() = n - 1, 'after a late row the tally changed or the row stayed');
    perform pg_temp.expect(pg_temp.land(pg_temp.due_at(now() - interval '5 hours')) is not null and pg_temp.tally(card) = '{"up": 1}', 'a row 5 hours late was not landed');
    raise exception 'undo';
  exception when others then if sqlerrm <> 'undo' then raise; end if;
  end;

  -- ---- What a persona has left in a thread ----
  perform pg_temp.leave('sd-one', p, 'boo');
  perform pg_temp.queue('sd-one', sess, pg_temp.row_(p, 'calm', ahead), pg_temp.row_(card, 'up', at1), pg_temp.row_(opener, 'up', at2));
  perform pg_temp.land(pg_temp.due_at(ahead));
  perform pg_temp.queue('sd-two', sess2, pg_temp.row_(p, 'wow', at3));
  perform pg_temp.leave('sd-two', card, 'boo');
  perform tests.become(ann);
  perform react(p, annie, 'meh');
  perform tests.unbecome();
  perform pg_temp.expect(pg_temp.left_in('sd-one', t) = (select array_agg(x order by x) from unnest(array[p || ' boo', p || ' calm', card || ' up']) x),
    'left_by_staff does not list the persona''s own, landed and waiting, in the thread: ' || pg_temp.left_in('sd-one', t)::text);

  -- ---- Closed to players and visitors ----
  foreach role_ in array array['anon', 'authenticated'] loop
    foreach f in array array['staff_may_react(text,uuid[])', 'queue_staff_reactions(text,bigint,jsonb)', 'staff_reactions_soon(timestamp with time zone)', 'land_staff_reaction(bigint)', 'left_by_staff(text,uuid)'] loop
      perform pg_temp.expect(not has_function_privilege(role_, f, 'execute'), role_ || ' may execute ' || f);
    end loop;
  end loop;
  perform pg_temp.expect(pg_temp.waiting_rows() > 0, 'setup: nothing is waiting');
  perform tests.become_anon();
  went := pg_temp.sees('staff_reactions_due');
  perform tests.unbecome();
  perform pg_temp.expect(not went, 'anon reads staff_reactions_due');
  perform tests.become(ann);
  went := pg_temp.sees('staff_reactions_due');
  perform tests.unbecome();
  perform pg_temp.expect(not went, 'authenticated reads staff_reactions_due');
end $$;
