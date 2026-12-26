-- Which posts are a return (the re-debut plan, Task 1): character_entrances answers, beside the entrance, the posts and spins by
-- which a character came back after each adoption (`returns`) and whether it has yet to (`returning`); thread_page's people carry both.
--
-- An adoption is a `placement` Act with the verdict `placed` that targets a `give_up` Act of the character's. These rows are written
-- straight into acts with session_replication_role = 'replica', because a database may let only its own functions or one staff
-- character write them: triggers are skipped for those rows alone, so each is given a seq of its own, far above any a thread counts,
-- in a thread apart from the one the posts are in. A `reclaim` has no shape this spec states: it is written as the character's, with
-- an empty payload and the give_up as its target, and left out where the database's constraints refuse that.
--
-- Not asserted, because the Spec does not decide it: how a `reclaim` or a `nobody` placement is shaped beyond the above; a return
-- that is a `post` under another kind of veil or a hidden post; what a character that was never adopted gets beyond `{}` and false;
-- any other key of a person on the page; the function's search path, plan settings and indexes.

create temp sequence re_seq;

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- One give_up, placement or reclaim row, triggers skipped.
create function pg_temp.row_of(by_character uuid, kind text, in_thread uuid, payload jsonb, target uuid, at timestamptz) returns uuid language plpgsql as $$
declare made uuid;
begin
  perform set_config('session_replication_role', 'replica', true);
  insert into acts (character, kind, thread, payload, target_act_id, created_at, seq)
  values (by_character, kind, in_thread, payload, target, at, 1000000 + nextval('re_seq')) returning acts.id into made;
  perform set_config('session_replication_role', 'origin', true);
  return made;
end $$;

-- The thread the Pound's rows are in.
create function pg_temp.pound() returns uuid language plpgsql as $$
declare found uuid;
begin
  select t.id into found from threads t where t.title = 'Re pound';
  if found is null then found := tests.thread('Re pound'); end if;
  return found;
end $$;

-- The staff character that places.
create function pg_temp.agency() returns uuid language plpgsql as $$
declare found uuid;
begin
  select c.id into found from characters c where c.staff = 'agency';
  if found is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Re Agency', 'agency', 'persona', now()) returning characters.id into found;
  end if;
  return found;
end $$;

create function pg_temp.give_up(c uuid, at timestamptz) returns uuid language sql as $$
  select pg_temp.row_of(c, 'give_up', pg_temp.pound(), '{}', null, at)
$$;

create function pg_temp.place(given uuid, verdict text, at timestamptz) returns uuid language sql as $$
  select pg_temp.row_of(pg_temp.agency(), 'placement', pg_temp.pound(), jsonb_build_object('verdict', verdict, 'line', 'So be it.'), given, at)
$$;

-- A give_up at `at` less a minute, and the adoption at `at`.
create function pg_temp.adopt(c uuid, at timestamptz) returns uuid language sql as $$
  select pg_temp.place(pg_temp.give_up(c, at - interval '1 minute'), 'placed', at)
$$;

create function pg_temp.reclaim(c uuid, given uuid, at timestamptz) returns void language plpgsql as $$
begin
  perform pg_temp.row_of(c, 'reclaim', pg_temp.pound(), '{}', given, at);
exception when integrity_constraint_violation or check_violation or not_null_violation or unique_violation or foreign_key_violation then
  perform set_config('session_replication_role', 'origin', true);
  raise notice 'the reclaim row is left out: %', sqlerrm;
end $$;

-- A signed-in player who owns nothing here.
create function pg_temp.viewer() returns uuid language plpgsql as $$
declare found uuid;
begin
  select u.id into found from auth.users u where u.email = 're-viewer@test.invalid';
  if found is null then found := tests.account('re-viewer'); end if;
  return found;
end $$;

-- What a signed-in player is told of one character: returns and returning.
create function pg_temp.says(label text, c uuid, want uuid[], want_returning boolean) returns void language plpgsql as $$
declare r record; n integer; who uuid := pg_temp.viewer();
begin
  perform tests.become(who);
  select count(*) into n from character_entrances(array[c]);
  select e."returns" as came, e."returning" as due into r from character_entrances(array[c]) e;
  perform tests.unbecome();
  if n is distinct from 1 then raise exception '%: % rows for one character', label, n; end if;
  if r.came is distinct from want or r.due is distinct from want_returning then
    raise exception '%: returns % and returning %, wanted % and %', label, r.came, r.due, want, want_returning;
  end if;
end $$;

-- The two older answers, unchanged.
create function pg_temp.entry(label text, c uuid, want uuid, want_entered boolean) returns void language plpgsql as $$
declare r record;
begin
  select e."character" as who, e.entrance as first, e.entered as here into r from character_entrances(array[c]) e;
  if r.who is distinct from c or r.first is distinct from want or r.here is distinct from want_entered then
    raise exception '%: character %, entrance % and entered %, wanted %, % and %', label, r.who, r.first, r.here, c, want, want_entered;
  end if;
end $$;

-- A new character of its own player's.
create function pg_temp.who(label text) returns uuid language sql as $$
  select tests.character(tests.account('re-' || label), 'Re ' || label, 'alpha', now() - interval '60 days')
$$;

-- An hour of the story, counted from a fixed start three weeks back.
create function pg_temp.h(n numeric) returns timestamptz language sql stable as $$
  select now() - interval '21 days' + n * interval '1 hour'
$$;

-- A character given up and adopted comes back by its next post or spin, once for each adoption.
do $$
declare
  t uuid := tests.thread('Re thread');
  a uuid := pg_temp.who('Ada'); other uuid := pg_temp.who('Other');
  bp uuid := tests.post(other, t, 'Someone else.', pg_temp.h(0));
  p0 uuid; g uuid; p1 uuid; p3 uuid;
begin
  p0 := tests.post(a, t, 'My first.', pg_temp.h(1));
  perform pg_temp.says('before anyone gave it up', a, '{}', false);
  g := pg_temp.give_up(a, pg_temp.h(2));
  perform tests.post(a, t, 'Between the giving up and the adoption.', pg_temp.h(3));
  perform pg_temp.place(g, 'placed', pg_temp.h(4));
  perform pg_temp.says('adopted, nothing posted since', a, '{}', true);
  perform tests.post(a, t, 'At the very time of the adoption.', pg_temp.h(4));
  perform tests.act(a, 'card', t, '{"card": "splat"}', bp, pg_temp.h(5));
  perform pg_temp.says('a post at the adoption''s own time and a card play are no return', a, '{}', true);
  p1 := tests.post(a, t, 'I am back.', pg_temp.h(6));
  perform pg_temp.says('the first post after the adoption', a, array[p1], false);
  perform pg_temp.entry('the entrance stays the first post', a, p0, true);
  perform tests.post(a, t, 'And again.', pg_temp.h(7));
  perform pg_temp.says('a second post after the adoption is no return', a, array[p1], false);
  perform pg_temp.adopt(a, pg_temp.h(8));
  perform pg_temp.says('adopted a second time', a, array[p1], true);
  p3 := tests.post(a, t, 'Back once more.', pg_temp.h(9));
  perform tests.post(a, t, 'Still here.', pg_temp.h(10));
  perform pg_temp.says('two adoptions, two returns, oldest first', a, array[p1, p3], false);
  perform pg_temp.says('another character is untouched', other, '{}', false);
  perform pg_temp.entry('another character''s entrance', other, bp, true);
end $$;

-- A spin is a return; an unmask or an announced Turn ends the wait and is no entry.
do $$
declare
  t uuid := tests.thread('Re kinds'); t2 uuid := tests.thread('Re spun');
  host uuid := pg_temp.who('Host');
  bp uuid := tests.post(host, t, 'Spin from me.', pg_temp.h(0));
  s uuid := pg_temp.who('Spinner'); u uuid := pg_temp.who('Unmasker'); v uuid := pg_temp.who('Turner'); q uuid := pg_temp.who('Masked'); sp uuid; p uuid;
begin
  perform tests.post(s, t, 'First.', pg_temp.h(1));
  perform pg_temp.adopt(s, pg_temp.h(2));
  sp := tests.act(s, 'spin', t2, '{"title": "Spun back"}', bp, pg_temp.h(3));
  perform tests.post(s, t, 'After the spin.', pg_temp.h(4));
  perform pg_temp.says('a spin is the return', s, array[sp], false);

  perform tests.post(u, t, 'First.', pg_temp.h(1));
  perform pg_temp.adopt(u, pg_temp.h(2));
  perform pg_temp.says('adopted, before the unmask', u, '{}', true);
  perform tests.act(u, 'unmask', t, '{"class": "alpha", "message": "", "via": "act"}', null, pg_temp.h(3));
  perform pg_temp.says('an unmask ends the wait', u, '{}', false);
  perform tests.post(u, t, 'After the unmask.', pg_temp.h(4));
  perform pg_temp.says('a post after an unmask that was the return', u, '{}', false);

  perform tests.post(v, t, 'First.', pg_temp.h(1));
  perform pg_temp.adopt(v, pg_temp.h(2));
  perform tests.act(v, 'announce', t, '{"what": "turn", "class": "alpha"}', null, pg_temp.h(3));
  perform pg_temp.says('an announced Turn ends the wait', v, '{}', false);
  perform tests.post(v, t, 'After the Turn.', pg_temp.h(4));
  perform pg_temp.says('a post after a Turn that was the return', v, '{}', false);

  -- Entered by an unmask, so it has no entrance, and it can still return.
  perform tests.act(q, 'unmask', t, '{"class": "alpha", "message": "", "via": "act"}', null, pg_temp.h(1));
  perform pg_temp.adopt(q, pg_temp.h(2));
  perform pg_temp.says('entered by an unmask, then adopted', q, '{}', true);
  p := tests.post(q, t, 'My first post, and a return.', pg_temp.h(3));
  perform pg_temp.says('the post of one that entered by an unmask', q, array[p], false);
  perform pg_temp.entry('it has no entrance', q, null, true);
end $$;

-- Adopted before it ever posted: its first post is its entrance and no return.
do $$
declare
  t uuid := tests.thread('Re new'); n uuid := pg_temp.who('Newcomer'); p uuid; p2 uuid;
begin
  perform pg_temp.adopt(n, pg_temp.h(1));
  perform pg_temp.says('adopted before it entered', n, '{}', false);
  perform pg_temp.entry('adopted before it entered', n, null, false);
  p := tests.post(n, t, 'Hello, at last.', pg_temp.h(2));
  perform pg_temp.says('its first post', n, '{}', false);
  perform pg_temp.entry('its first post is the entrance', n, p, true);
  perform tests.post(n, t, 'Hello again.', pg_temp.h(3));
  perform pg_temp.says('its second post', n, '{}', false);
  perform pg_temp.adopt(n, pg_temp.h(4));
  perform pg_temp.says('adopted again, having entered', n, '{}', true);
  p2 := tests.post(n, t, 'Back.', pg_temp.h(5));
  perform pg_temp.says('the return after the later adoption', n, array[p2], false);
end $$;

-- A nobody placement and a reclaim change neither answer, whatever the character is waiting for.
do $$
declare
  t uuid := tests.thread('Re nobody'); c uuid := pg_temp.who('Unwanted'); d uuid := pg_temp.who('Waiter'); g uuid; p uuid; p2 uuid;
begin
  perform tests.post(c, t, 'First.', pg_temp.h(1));
  g := pg_temp.give_up(c, pg_temp.h(2));
  perform pg_temp.place(g, 'nobody', pg_temp.h(3));
  perform pg_temp.says('nobody took it', c, '{}', false);
  perform pg_temp.reclaim(c, g, pg_temp.h(4));
  perform tests.post(c, t, 'Taken back.', pg_temp.h(5));
  perform pg_temp.says('a post after nobody and a reclaim', c, '{}', false);

  perform tests.post(d, t, 'First.', pg_temp.h(1));
  perform pg_temp.adopt(d, pg_temp.h(2));
  g := pg_temp.give_up(d, pg_temp.h(3));
  perform pg_temp.place(g, 'nobody', pg_temp.h(4));
  perform pg_temp.reclaim(d, g, pg_temp.h(5));
  perform pg_temp.says('a nobody placement and a reclaim after an adoption', d, '{}', true);
  p := tests.post(d, t, 'Back.', pg_temp.h(6));
  perform pg_temp.says('a nobody placement does not close the adoption''s wait', d, array[p], false);
  g := pg_temp.give_up(d, pg_temp.h(7));
  perform pg_temp.place(g, 'nobody', pg_temp.h(8));
  p2 := tests.post(d, t, 'Still me.', pg_temp.h(9));
  perform pg_temp.says('a nobody placement opens no new return', d, array[p], false);
end $$;

-- Each return is found among its own adoption's posts, by created_at and then id.
do $$
declare
  t uuid := tests.thread('Re order');
  w uuid := pg_temp.who('Twice'); z uuid := pg_temp.who('Backward'); x uuid; i integer; p uuid; q uuid; early uuid; late uuid;
begin
  -- Nothing posted before the second adoption but a post at its very time: that one returns from the first, the next from the second.
  perform tests.post(w, t, 'First.', pg_temp.h(1));
  perform pg_temp.adopt(w, pg_temp.h(2));
  perform pg_temp.adopt(w, pg_temp.h(4));
  perform pg_temp.says('two adoptions and nothing since', w, '{}', true);
  p := tests.post(w, t, 'At the second adoption''s own time.', pg_temp.h(4));
  perform pg_temp.says('a post at the next adoption''s time belongs to the one before', w, array[p], true);
  q := tests.post(w, t, 'After it.', pg_temp.h(5));
  perform pg_temp.says('then the second adoption''s return', w, array[p, q], false);

  -- Written newest first.
  perform tests.post(z, t, 'First.', pg_temp.h(1));
  late := tests.post(z, t, 'Second return.', pg_temp.h(8));
  perform pg_temp.adopt(z, pg_temp.h(7));
  perform tests.post(z, t, 'Not the first return.', pg_temp.h(5));
  early := tests.post(z, t, 'First return.', pg_temp.h(4));
  perform pg_temp.adopt(z, pg_temp.h(3));
  perform pg_temp.says('oldest first, by the time and not by the order written', z, array[early, late], false);

  for i in 1..8 loop
    x := pg_temp.who('Tie' || i);
    perform tests.post(x, t, 'First.', pg_temp.h(1));
    perform pg_temp.adopt(x, pg_temp.h(2));
    p := tests.post(x, t, 'Tie one.', pg_temp.h(3));
    q := tests.post(x, t, 'Tie two.', pg_temp.h(3));
    perform pg_temp.says('at one time the lower id is the return', x, array[least(p, q)], false);
  end loop;
end $$;

-- A post under a live author veil is no return, until the veil ends.
do $$
declare
  t uuid := tests.thread('Re veils'); adm uuid := tests.account('re-admin');
  a uuid := pg_temp.who('Veiled'); caster uuid := tests.account('re-caster'); b uuid; v1 uuid; v2 uuid; play uuid;
begin
  b := tests.character(caster, 'Re Caster', 'alpha', now() - interval '60 days');
  insert into characters (name, staff, staff_kind, debuted_at) select 'Anonymous', 'anonymous', 'anonymous', now() where not exists (select 1 from characters c where c.staff_kind = 'anonymous');
  insert into admins (account) values (adm);
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('reveil', 'Re Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  perform tests.post(a, t, 'First.', pg_temp.h(1));
  perform pg_temp.adopt(a, pg_temp.h(2));
  v1 := tests.post(a, t, 'Whose words are these?', pg_temp.h(3));
  play := tests.act(b, 'card', t, jsonb_build_object('card', 'reveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '3 days'), v1, pg_temp.h(4));
  insert into post_veils (play, post, veil, author, caster_account, ends_at) values (play, v1, 'author', a, caster, now() + interval '3 days');
  perform pg_temp.says('the only post since the adoption is veiled', a, '{}', true);
  v2 := tests.post(a, t, 'In my own name.', pg_temp.h(5));
  perform pg_temp.says('the next post that is not veiled is the return', a, array[v2], false);
  perform tests.become(adm); perform reverse_card(play); perform tests.unbecome();
  perform pg_temp.says('the veil over, the first post is the return', a, array[v1], false);
end $$;

-- A staff character has none, adopted or not.
do $$
declare t uuid := tests.thread('Re staff'); m uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Re Mod', 're-mod', 'persona', now() - interval '60 days') returning characters.id into m;
  perform pg_temp.adopt(m, pg_temp.h(2));
  perform pg_temp.says('a staff character before posting', m, '{}', false);
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(m, t, 'A Mod Bot.', pg_temp.h(3));
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.says('a staff character after posting', m, '{}', false);
  perform pg_temp.entry('a staff character', m, null, true);
end $$;

-- thread_page: each of its people carries `returns` and `returning`, equal to the function's row. A visitor cannot call the function.
do $$
declare
  t uuid := tests.thread('Re page');
  back uuid := pg_temp.who('Returned'); due uuid := pg_temp.who('Due'); never uuid := pg_temp.who('Never'); m uuid;
  r uuid; page jsonb; person jsonb; want record; who uuid := pg_temp.viewer(); seen integer := 0;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Re Page Mod', 're-page-mod', 'persona', now() - interval '60 days') returning characters.id into m;
  perform tests.post(back, t, 'First.', pg_temp.h(1));
  perform tests.post(due, t, 'First.', pg_temp.h(1.5));
  perform tests.post(never, t, 'First.', pg_temp.h(1.7));
  perform set_config('kayfabb.staff_writer', 'on', true);
  perform tests.post(m, t, 'A Mod Bot.', pg_temp.h(1.8));
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.adopt(back, pg_temp.h(2));
  perform pg_temp.adopt(due, pg_temp.h(2));
  r := tests.post(back, t, 'Back.', pg_temp.h(3));
  perform tests.become(who); page := thread_page(t, 1, null, null, null); perform tests.unbecome();
  for person in select * from jsonb_array_elements(page -> 'people') loop
    perform tests.become(who);
    select e."returns" as came, e."returning" as due into want from character_entrances(array[(person -> 'character' ->> 'id')::uuid]) e;
    perform tests.unbecome();
    if jsonb_typeof(person -> 'returns') is distinct from 'array' or jsonb_typeof(person -> 'returning') is distinct from 'boolean' then
      raise exception 'a person on the page lacks a list `returns` or a boolean `returning`: %', person;
    end if;
    if person -> 'returns' is distinct from to_jsonb(want.came) or (person ->> 'returning')::boolean is distinct from want.due then
      raise exception 'the page says % and % of %, the function says % and %', person -> 'returns', person -> 'returning', person -> 'character' ->> 'name', want.came, want.due;
    end if;
    seen := seen + 1;
  end loop;
  if seen is distinct from 4 then raise exception 'the page holds % people, not 4: %', seen, page -> 'people'; end if;
  select p into person from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid = back;
  if person -> 'returns' is distinct from jsonb_build_array(r) or (person ->> 'returning')::boolean then raise exception 'the returned one on the page: %', person; end if;
  select p into person from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid = due;
  if person -> 'returns' is distinct from '[]'::jsonb or not (person ->> 'returning')::boolean then raise exception 'the one yet to return on the page: %', person; end if;

  perform tests.become_anon();
  if coalesce(pg_temp.refusal(format('select * from character_entrances(array[%L]::uuid[])', back)), '') not like '42501 %' then
    raise exception 'a visitor calling character_entrances was not refused';
  end if;
  perform tests.unbecome();
end $$;
