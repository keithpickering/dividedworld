-- Who has entered, and where (the debut band plan, Task 1): character_entrances answers, for each character the public
-- directory holds, the Act it entered by (its first post or spin, as acts_public shows its author) and whether it has
-- entered at all (an unmask or an announcement enters it with no entrance to link, a staff character has always entered),
-- the same for every signed-in caller, and thread_page carries the same two values on each of its people.

create function pg_temp.refusal(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;

-- The stand-in, as seed_instance makes it (0357).
create function pg_temp.stand() returns uuid language plpgsql as $$
declare made uuid;
begin
  select c.id into made from characters c where c.staff_kind = 'anonymous';
  if made is not null then return made; end if;
  insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning characters.id into made;
  insert into character_profiles (character, title, signature) values (made, 'Could be anyone.', '');
  return made;
end $$;

-- A veil on a post, as a cast leaves it: the play, and the veil row that ends at `until`.
create function pg_temp.veil(by_character uuid, caster uuid, on_post uuid, author uuid, until_at timestamptz, at timestamptz default now()) returns uuid language plpgsql as $$
declare play uuid;
begin
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('enveil', 'En Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict do nothing;
  play := tests.act(by_character, 'card', (select a.thread from acts a where a.id = on_post), jsonb_build_object('card', 'enveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', until_at), on_post, at);
  insert into post_veils (play, post, veil, author, caster_account, ends_at) values (play, on_post, 'author', author, caster, until_at);
  return play;
end $$;

-- What the function says of some characters, as a set that compares: id, entrance and entered.
create function pg_temp.said(chars uuid[]) returns jsonb language plpgsql as $$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('c', e."character", 'e', e.entrance, 'n', e.entered) order by e."character"), '[]'::jsonb) from character_entrances(chars) e);
end $$;

select tests.unbecome();
do $$
declare
  ann uuid := tests.account('en-ann'); bob uuid := tests.account('en-bob'); cy uuid := tests.account('en-cy'); ann2 uuid := tests.account('en-ann2');
  base timestamptz := now() - interval '10 days';
  a_none uuid := tests.character(ann, 'En None', 'alpha', now() - interval '20 days'); a_post uuid := tests.character(ann, 'En Post', 'alpha', now() - interval '20 days'); a_spin uuid := tests.character(ann, 'En Spin', 'alpha', now() - interval '20 days');
  a_unmask uuid := tests.character(ann, 'En Unmask', 'alpha', now() - interval '20 days'); a_after uuid := tests.character(ann, 'En After', 'alpha', now() - interval '20 days'); a_turn uuid := tests.character(ann, 'En Turn', 'alpha', now() - interval '20 days');
  a_debut uuid := tests.character(ann2, 'En Debut', 'alpha', now() - interval '20 days'); a_other uuid := tests.character(ann2, 'En Others Only', 'alpha', now() - interval '20 days'); a_late uuid := tests.character(ann2, 'En Late', 'alpha', now() - interval '20 days');
  b uuid := tests.character(bob, 'En Bob', 'alpha', now() - interval '20 days'); w uuid := tests.waiting(bob, 'En Waiting');
  mod uuid; dev uuid; stand uuid := pg_temp.stand();
  t uuid := tests.thread('En thread'); t2 uuid := tests.thread('En spun'); t3 uuid := tests.thread('En page');
  bp uuid := tests.post(b, t, 'Bob opens.', base);
  p_post uuid; p_spin uuid; sp uuid; p_after uuid; p_late uuid; poll uuid; p_tie uuid[]; tie_chars uuid[] := '{}'; x uuid; i integer; p1 uuid; p2 uuid;
  got jsonb; row_ record; unknown uuid := gen_random_uuid();
  seen_a jsonb; seen_b jsonb; seen_c jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('En Mod', 'en-mod', 'persona', now()) returning characters.id into mod;
  insert into characters (name, staff, staff_kind, debuted_at) values ('En Dev', 'en-dev', 'developer', now()) returning characters.id into dev;

  -- A character with no Act of the four kinds has not entered; its entrance is none.
  select * into row_ from character_entrances(array[a_none]);
  if row_."character" is distinct from a_none or row_.entrance is not null or row_.entered is distinct from false then raise exception 'a character with no Act: %', row_; end if;

  -- A post is the entrance, and so is a spin; the first of them by time wins, and what came before it of any other kind changes nothing.
  p_post := tests.post(a_post, t, 'First!', base + interval '1 hour');
  perform tests.post(a_post, t, 'Second.', base + interval '2 hours');
  select * into row_ from character_entrances(array[a_post]);
  if row_.entrance is distinct from p_post or row_.entered is distinct from true then raise exception 'a post: %', row_; end if;
  sp := tests.act(a_spin, 'spin', t2, '{"title": "Spun"}', bp, base + interval '1 hour');
  perform tests.post(a_spin, t, 'After the spin.', base + interval '2 hours');
  select * into row_ from character_entrances(array[a_spin]);
  if row_.entrance is distinct from sp or row_.entered is distinct from true then raise exception 'a spin: %', row_; end if;
  -- the post before the spin is the entrance, whichever kind it is
  p_late := tests.post(a_late, t, 'Before the spin.', base + interval '1 hour');
  perform tests.act(a_late, 'spin', t2, '{"title": "Later spin"}', bp, base + interval '2 hours');
  select * into row_ from character_entrances(array[a_late]);
  if row_.entrance is distinct from p_late then raise exception 'the first by time is the entrance, a post before a spin: %', row_; end if;

  -- An unmask and an announcement enter a character and are no entrance, even when a post comes after them.
  perform tests.act(a_unmask, 'unmask', t, '{"class": "alpha", "message": "", "via": "act"}', null, base + interval '1 day');
  perform tests.post(a_unmask, t, 'Unmasked, then posts.', base + interval '2 days');
  select * into row_ from character_entrances(array[a_unmask]);
  if row_.entrance is not null or row_.entered is distinct from true then raise exception 'an unmask first: %', row_; end if;
  perform tests.act(a_turn, 'announce', t, '{"what": "turn", "class": "alpha"}', null, base + interval '1 day');
  perform tests.post(a_turn, t, 'Turned, then posts.', base + interval '2 days');
  select * into row_ from character_entrances(array[a_turn]);
  if row_.entrance is not null or row_.entered is distinct from true then raise exception 'an announced Turn first: %', row_; end if;
  perform tests.old_debut(a_debut, t, 'alpha', base + interval '1 day');
  select * into row_ from character_entrances(array[a_debut]);
  if row_.entrance is not null or row_.entered is distinct from true then raise exception 'an old debut announcement: %', row_; end if;
  -- a post before an unmask is the entrance
  p_after := tests.post(a_after, t, 'Posts, then unmasks.', base + interval '1 day');
  perform tests.act(a_after, 'unmask', t, '{"class": "alpha", "message": "", "via": "act"}', null, base + interval '2 days');
  select * into row_ from character_entrances(array[a_after]);
  if row_.entrance is distinct from p_after or row_.entered is distinct from true then raise exception 'a post before an unmask: %', row_; end if;

  -- A card play, a reaction and a ballot are no entrance, before the first post or after it.
  poll := tests.act(b, 'poll', t, jsonb_build_object('question', 'Best kart?', 'options', '["A", "B"]'::jsonb, 'pick', 1, 'secret', false, 'closes_at', now() + interval '1 day'), bp, base + interval '1 hour');
  perform tests.act(a_other, 'card', t, '{"card": "splat"}', bp, base + interval '2 hours');
  perform tests.act(a_other, 'ballot', t, '{"picks": [0]}', poll, base + interval '3 hours');
  perform tests.become(ann2);
  perform react(bp, a_other, 'up');
  perform tests.unbecome();
  select * into row_ from character_entrances(array[a_other]);
  if row_.entrance is not null or row_.entered is distinct from false then raise exception 'a card play, a reaction and a ballot only: %', row_; end if;
  perform tests.act(a_other, 'card', t, '{"card": "splat"}', bp, base + interval '1 day');
  select * into row_ from character_entrances(array[a_other]);
  if row_.entered is distinct from false then raise exception 'another card play: %', row_; end if;
  p1 := tests.post(a_other, t, 'My first post, after the plays.', base + interval '3 days');
  select * into row_ from character_entrances(array[a_other]);
  if row_.entrance is distinct from p1 or row_.entered is distinct from true then raise exception 'the first post after plays and a ballot: %', row_; end if;

  -- Two Acts at the very same time: the lower id is the entrance.
  for i in 1..12 loop
    x := tests.character(tests.account('en-tie-' || i), 'En Tie ' || i, 'alpha', now() - interval '20 days');
    p1 := tests.post(x, t, 'Tie one.', base + interval '4 days');
    p2 := tests.post(x, t, 'Tie two.', base + interval '4 days');
    tie_chars := tie_chars || x;
    if (select e.entrance from character_entrances(array[x]) e) is distinct from least(p1, p2) then raise exception 'at one time the lower id is the entrance, not %', (select e.entrance from character_entrances(array[x]) e); end if;
  end loop;

  -- A staff character has entered, with no entrance: a persona, the developer and the stand-in, with or without Acts of their own.
  for row_ in select * from character_entrances(array[mod, dev, stand]) loop
    if row_.entrance is not null or row_.entered is distinct from true then raise exception 'a staff character: %', row_; end if;
  end loop;
  if (select count(*) from character_entrances(array[mod, dev, stand])) is distinct from 3 then raise exception 'a staff character has a row each'; end if;

  -- A character the directory does not hold has no row: an id of nothing, and a character that has not debuted.
  if exists (select 1 from character_entrances(array[unknown, w])) then raise exception 'a row for a character not in characters_public: %', pg_temp.said(array[unknown, w]); end if;
  -- One row per distinct id; a null or a repeated id adds none; an empty or null list gives none.
  got := pg_temp.said(array[a_none, a_post, a_none, null, unknown, a_post, a_none]);
  if jsonb_array_length(got) is distinct from 2 then raise exception 'a repeated, null or unknown id added a row: %', got; end if;
  if exists (select 1 from character_entrances('{}'::uuid[])) or exists (select 1 from character_entrances(null::uuid[])) or exists (select 1 from character_entrances(array[null::uuid])) then raise exception 'an empty, null or all-null list gave a row'; end if;
  if (select count(*) from character_entrances(array[a_none, a_post, a_spin, a_unmask, a_turn, a_debut, a_after])) is distinct from 7 then raise exception 'a row for each distinct id'; end if;

  -- The same answer for every signed-in caller, the owner of the characters or not.
  got := pg_temp.said(array[a_none, a_post, a_spin, a_unmask, a_turn, a_debut, a_after, a_other, mod, stand]);
  perform tests.become(ann); seen_a := pg_temp.said(array[a_none, a_post, a_spin, a_unmask, a_turn, a_debut, a_after, a_other, mod, stand]); perform tests.unbecome();
  perform tests.become(bob); seen_b := pg_temp.said(array[a_none, a_post, a_spin, a_unmask, a_turn, a_debut, a_after, a_other, mod, stand]); perform tests.unbecome();
  perform tests.become(cy); seen_c := pg_temp.said(array[a_none, a_post, a_spin, a_unmask, a_turn, a_debut, a_after, a_other, mod, stand]); perform tests.unbecome();
  if seen_a is distinct from got or seen_b is distinct from got or seen_c is distinct from got or jsonb_array_length(got) is distinct from 10 then
    raise exception 'the answer differs by caller: % / % / % / %', got, seen_a, seen_b, seen_c;
  end if;

  -- A visitor with no session cannot call it.
  perform tests.become_anon();
  if coalesce(pg_temp.refusal(format('select * from character_entrances(array[%L]::uuid[])', a_post)), '') not like '42501 %' then
    raise exception 'anon calling character_entrances: %', pg_temp.refusal(format('select * from character_entrances(array[%L]::uuid[])', a_post));
  end if;
  perform tests.unbecome();
end $$;

-- A veiled post is the stand-in's, so it is no entrance of its author's, until the veil is over (by its time or by an admin's end).
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('ev-ann'); bob uuid := tests.account('ev-bob'); adm uuid := tests.account('ev-admin');
  base timestamptz := now() - interval '10 days';
  a uuid := tests.character(ann, 'Ev Ann', 'alpha', now() - interval '20 days'); a2 uuid := tests.character(ann, 'Ev Ann Two', 'alpha', now() - interval '20 days'); a3 uuid := tests.character(ann, 'Ev Ann Three', 'alpha', now() - interval '20 days'); b uuid := tests.character(bob, 'Ev Bob', 'alpha', now() - interval '20 days');
  stand uuid := pg_temp.stand();
  t uuid := tests.thread('Ev veils');
  v1 uuid := tests.post(a, t, 'Whose words are these?', base + interval '1 hour');
  v1b uuid := tests.post(a, t, 'Unveiled, later.', base + interval '2 hours');
  v2 uuid := tests.post(a2, t, 'Only post, veiled.', base + interval '1 hour');
  v3 uuid := tests.post(a3, t, 'Veiled, and the veil has worn off.', base + interval '1 hour');
  play1 uuid; play2 uuid; row_ record;
begin
  insert into admins (account) values (adm);
  play1 := pg_temp.veil(b, bob, v1, a, now() + interval '3 days', base + interval '90 minutes');
  play2 := pg_temp.veil(b, bob, v2, a2, now() + interval '3 days', base + interval '90 minutes');
  perform pg_temp.veil(b, bob, v3, a3, now() - interval '1 hour', base + interval '90 minutes');
  if (select x.character from acts_public x where x.id = v1) is distinct from stand then raise exception 'the veil is not up on the first post'; end if;
  -- While it is up the veiled post is nobody's entrance: the next post is the first, and a character with no other has not entered.
  select * into row_ from character_entrances(array[a]);
  if row_.entrance is distinct from v1b or row_.entered is distinct from true then raise exception 'a veiled first post, a later plain one: %', row_; end if;
  select * into row_ from character_entrances(array[a2]);
  if row_.entrance is not null or row_.entered is distinct from false then raise exception 'a character whose only post is veiled has not entered: %', row_; end if;
  -- A veil whose time has passed shows the author again.
  select * into row_ from character_entrances(array[a3]);
  if row_.entrance is distinct from v3 or row_.entered is distinct from true then raise exception 'a veil that wore off: %', row_; end if;
  -- An admin ends both veils: each post is its author's entrance again.
  perform tests.become(adm); perform reverse_card(play1); perform reverse_card(play2); perform tests.unbecome();
  select * into row_ from character_entrances(array[a]);
  if row_.entrance is distinct from v1 or row_.entered is distinct from true then raise exception 'after the veil ended the first post is the entrance: %', row_; end if;
  select * into row_ from character_entrances(array[a2]);
  if row_.entrance is distinct from v2 or row_.entered is distinct from true then raise exception 'after the veil ended the only post is the entrance: %', row_; end if;
end $$;

-- thread_page: each of its people carries `entrance` (a string, or null) and `entered`, equal to character_entrances's row; the rest is as before.
select tests.unbecome();
do $$
declare
  ann uuid := tests.account('ep-ann'); bob uuid := tests.account('ep-bob'); cy uuid := tests.account('ep-cy');
  base timestamptz := now() - interval '10 days';
  a uuid := tests.character(ann, 'Ep Poster', 'alpha', now() - interval '20 days'); u uuid := tests.character(ann, 'Ep Unmasked', 'alpha', now() - interval '20 days'); c uuid := tests.character(ann, 'Ep Caster Only', 'alpha', now() - interval '20 days'); b uuid := tests.character(bob, 'Ep Bob', 'alpha', now() - interval '20 days');
  t uuid := tests.thread('Ep page'); t0 uuid := tests.thread('Ep elsewhere');
  pa uuid := tests.post(a, t, 'A post on the page.', base + interval '1 hour');
  pb uuid := tests.post(b, t, 'Bob replies.', base + interval '2 hours');
  pu uuid; page jsonb; person jsonb; want record; seen integer := 0; as_ann jsonb; as_cy jsonb; k text;
  mod uuid;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Ep Mod', 'ep-mod', 'persona', now()) returning characters.id into mod;
  -- u unmasks somewhere else first, then posts on the page: entered, with no entrance. c only plays a card on a post of the page.
  perform tests.act(u, 'unmask', t0, '{"class": "alpha", "message": "", "via": "act"}', null, base);
  pu := tests.post(u, t, 'Posting after the unmask.', base + interval '3 hours');
  perform tests.act(c, 'card', t, '{"card": "splat"}', pb, base + interval '4 hours');
  perform tests.become(ann); page := thread_page(t, 1, null, null, null); as_ann := page; perform tests.unbecome();
  perform tests.become(cy); as_cy := thread_page(t, 1, null, null, null); perform tests.unbecome();
  if jsonb_typeof(page -> 'people') is distinct from 'array' then raise exception 'the page has no people: %', page; end if;
  for person in select * from jsonb_array_elements(page -> 'people') loop
    select * into want from character_entrances(array[(person -> 'character' ->> 'id')::uuid]);
    if not (person ? 'entrance') or not (person ? 'entered') then raise exception 'a person lacks entrance or entered: %', person; end if;
    if jsonb_typeof(person -> 'entered') is distinct from 'boolean' or (person ->> 'entered')::boolean is distinct from want.entered then raise exception 'entered of % is %, the function says %', person -> 'character' ->> 'name', person -> 'entered', want.entered; end if;
    if want.entrance is null then
      if jsonb_typeof(person -> 'entrance') is distinct from 'null' then raise exception 'entrance of % is %, the function says none', person -> 'character' ->> 'name', person -> 'entrance'; end if;
    elsif jsonb_typeof(person -> 'entrance') is distinct from 'string' or (person ->> 'entrance')::uuid is distinct from want.entrance then
      raise exception 'entrance of % is %, the function says %', person -> 'character' ->> 'name', person -> 'entrance', want.entrance;
    end if;
    seen := seen + 1;
  end loop;
  -- The people the page holds: both posters, the unmasked one, and the one who only played a card, each with what the function says of them.
  if (select count(*) from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid in (a, u, c, b)) is distinct from 4 then raise exception 'the page lacks a person: %', page -> 'people'; end if;
  select p into person from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid = a;
  if (person ->> 'entrance')::uuid is distinct from pa or (person ->> 'entered')::boolean is distinct from true then raise exception 'the poster: %', person; end if;
  select p into person from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid = u;
  if jsonb_typeof(person -> 'entrance') is distinct from 'null' or (person ->> 'entered')::boolean is distinct from true then raise exception 'the unmasked: %', person; end if;
  select p into person from jsonb_array_elements(page -> 'people') p where (p -> 'character' ->> 'id')::uuid = c;
  if jsonb_typeof(person -> 'entrance') is distinct from 'null' or (person ->> 'entered')::boolean is distinct from false then raise exception 'the one who only played a card: %', person; end if;
  -- The same page for another caller, and nothing else of a person or the page is changed: the keys are the ones the page had.
  if (as_ann -> 'people') is distinct from (as_cy -> 'people') then raise exception 'the people differ by caller'; end if;
  if (select array_agg(x order by x) from jsonb_object_keys(page) x) is distinct from
     array['above', 'acts', 'board', 'boardCards', 'counts', 'cut', 'faces', 'following', 'kept', 'mine', 'moves', 'myBallots', 'page', 'people', 'plays', 'polls', 'presence', 'reading', 'releases', 'rewinds', 'seen', 'spent', 'spun', 'states', 'summary', 'surfaces', 'tallies', 'under', 'unread', 'veiled', 'visits', 'voterCast', 'voters', 'votersMore']::text[] then
    raise exception 'the page holds other keys than it had: %', (select array_agg(x order by x) from jsonb_object_keys(page) x);
  end if;
  for person in select * from jsonb_array_elements(page -> 'people') loop
    if (select array_agg(x order by x) from jsonb_object_keys(person) x) is distinct from array['character', 'entered', 'entrance', 'placements', 'posts', 'profile', 'returning', 'returns', 'reveals', 'standing', 'turns']::text[] then
      raise exception 'a person holds other keys than the six it had and the five it gained: %', (select array_agg(x order by x) from jsonb_object_keys(person) x);
    end if;
  end loop;
end $$;
