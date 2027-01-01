-- Acceptance for Task 1 of docs/plans/2027-01-01-profiles-and-people-plan.md: cases 1 to 4, the database. The count "threads" in character_post_counts and
-- profile_page's counts, record_page's kind "thread" and its titles, and both under an author veil.
-- Not asserted, because the Spec leaves it undecided: whether titles holds threads beyond those of the opening posts on the page, how my_characters_page
-- and record_page's own counts carry threads, and the backfill of what exists.

-- A character's row of character_post_counts, as a signed-in player reads it (an empty object where it has none).
create function pg_temp.counts(reader uuid, of_character uuid) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  select to_jsonb(v) into x from character_post_counts v where v.character = of_character;
  perform tests.unbecome();
  return coalesce(x, '{}');
end $$;

create function pg_temp.profile(reader uuid, of_character uuid) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := profile_page(of_character);
  perform tests.unbecome();
  return x;
end $$;

create function pg_temp.record(reader uuid, of_character uuid, page integer default 1) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := record_page(of_character, 'thread', page);
  perform tests.unbecome();
  return x;
end $$;

-- The ids of a record page's Acts, in its order.
create function pg_temp.ids(doc jsonb) returns uuid[] language sql as $$
  select coalesce(array_agg((a ->> 'id')::uuid order by n), '{}') from jsonb_array_elements(doc -> 'acts') with ordinality t(a, n)
$$;

-- A thread with its opening post; returns the post.
create function pg_temp.start(by_character uuid, title text, at timestamptz) returns uuid language sql as $$
  select tests.post(by_character, tests.thread(title), 'The first words.', at)
$$;

do $$
declare
  ann uuid := tests.account('ts-ann'); bob uuid := tests.account('ts-bob'); cam uuid := tests.account('ts-cam'); dee uuid := tests.account('ts-dee'); eve uuid := tests.account('ts-eve');
  a uuid := tests.character(ann, 'Ts Ann'); b uuid := tests.character(bob, 'Ts Bob'); m uuid := tests.character(cam, 'Ts Many'); v uuid := tests.character(dee, 'Ts Veiled'); k uuid := tests.character(eve, 'Ts Caster');
  stand uuid; base timestamptz := now() - interval '10 days';
  one uuid; two uuid; other uuid; spun uuid; old_first uuid; newest uuid; x jsonb; want uuid[]; p uuid; play uuid; t uuid;
  kept uuid; was_own integer; was_stand integer; i integer;
begin
  -- The stand-in, as seed_instance makes it.
  select c.id into stand from characters c where c.staff_kind = 'anonymous';
  if stand is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning characters.id into stand;
    insert into character_profiles (character, title, signature) values (stand, 'Could be anyone.', '');
  end if;

  -- 1. Counted: Ann starts two threads, replies twice and spins one; Bob only replies.
  one := pg_temp.start(a, 'Ts one', base);
  two := pg_temp.start(a, 'Ts two', base + interval '1 hour');
  other := pg_temp.start(b, 'Ts other', base + interval '2 hours');
  perform tests.post(a, (select thread from acts where id = other), 'A reply.', base + interval '3 hours');
  perform tests.post(a, (select thread from acts where id = other), 'Another reply.', base + interval '4 hours');
  insert into threads (board, title, origin_act_id) select bd.id, 'Ts spun', other from boards bd where bd.slug = 'general' returning id into t;
  spun := tests.act(a, 'spin', t, '{"title": "Ts spun", "body": "Spun."}', other, base + interval '5 hours');
  x := pg_temp.counts(bob, a);
  if x -> 'posts' is distinct from to_jsonb(4) or x -> 'threads' is distinct from to_jsonb(2) or x -> 'spins' is distinct from to_jsonb(1) then
    raise exception '1: two opening posts, two replies and a spin are 4 posts, 2 threads and 1 spin in character_post_counts: %', x;
  end if;
  x := pg_temp.profile(bob, a) -> 'counts';
  if x -> 'posts' is distinct from to_jsonb(4) or x -> 'threads' is distinct from to_jsonb(2) or x -> 'spins' is distinct from to_jsonb(1) then
    raise exception '1: profile_page''s counts are 4 posts, 2 threads and 1 spin: %', x;
  end if;
  perform tests.post(m, (select thread from acts where id = other), 'Only a reply.', base + interval '6 hours');
  x := pg_temp.counts(bob, m);
  if x -> 'threads' is distinct from to_jsonb(0) then raise exception '1: a character that only replied has 0 threads in character_post_counts: %', x; end if;
  x := pg_temp.profile(bob, m) -> 'counts';
  if x -> 'threads' is distinct from to_jsonb(0) then raise exception '1: a character that only replied has 0 threads on its profile: %', x; end if;

  -- 2. The view: exactly the opening posts, newest first, with their titles.
  x := pg_temp.record(bob, a);
  if pg_temp.ids(x) is distinct from array[two, one] then raise exception '2: the view holds exactly the opening posts, newest first (% then %): %', two, one, x -> 'acts'; end if;
  if x -> 'titles' ->> (select thread::text from acts where id = one) is distinct from 'Ts one'
     or x -> 'titles' ->> (select thread::text from acts where id = two) is distinct from 'Ts two' then
    raise exception '2: titles gives each opening post''s title by its thread''s id: %', x -> 'titles';
  end if;
  -- 21 opening posts: 20 on the first page, the oldest on the second.
  old_first := pg_temp.start(m, 'Ts many 1', base);
  for i in 2..21 loop
    newest := pg_temp.start(m, 'Ts many ' || i, base + i * interval '1 minute');
  end loop;
  x := pg_temp.record(bob, m, 1);
  select array_agg(q.id order by q.created_at desc) into want from acts q where q.character = m and q.kind = 'post' and q.seq = 1 and q.id <> old_first;
  if pg_temp.ids(x) is distinct from want or (pg_temp.ids(x))[1] is distinct from newest then raise exception '2: the first page has the newest 20 of 21 opening posts, in order: %', x -> 'acts'; end if;
  x := pg_temp.record(bob, m, 2);
  if pg_temp.ids(x) is distinct from array[old_first] then raise exception '2: the second page has the oldest alone: %', x -> 'acts'; end if;

  -- 3. The title now.
  update threads set title = 'Ts one, renamed' where id = (select thread from acts where id = one);
  x := pg_temp.record(bob, a);
  if x -> 'titles' ->> (select thread::text from acts where id = one) is distinct from 'Ts one, renamed' then raise exception '3: titles says the title now: %', x -> 'titles'; end if;

  -- 4. Veiled: an author veil on one of Veiled's two opening posts.
  kept := pg_temp.start(v, 'Ts kept', base);
  p := pg_temp.start(v, 'Ts hidden', base + interval '1 hour');
  was_own := coalesce((pg_temp.counts(bob, v) ->> 'threads')::integer, -1);
  was_stand := coalesce((pg_temp.counts(bob, stand) ->> 'threads')::integer, 0);
  if was_own <> 2 then raise exception '4: before the veil the author has 2 threads: %', pg_temp.counts(bob, v); end if;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('tsveil', 'Ts Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  play := tests.act(k, 'card', (select thread from acts where id = p), jsonb_build_object('card', 'tsveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), p);
  insert into post_veils (play, post, veil, author, ends_at) values (play, p, 'author', v, now() + interval '1 day');

  x := pg_temp.counts(bob, v);
  if x -> 'threads' is distinct from to_jsonb(1) then raise exception '4: under the veil the author''s threads is one less: %', x; end if;
  x := pg_temp.profile(bob, v) -> 'counts';
  if x -> 'threads' is distinct from to_jsonb(1) then raise exception '4: under the veil the author''s profile says one less: %', x; end if;
  if pg_temp.ids(pg_temp.record(bob, v)) is distinct from array[kept] then raise exception '4: the author''s view does not hold the veiled post: %', pg_temp.record(bob, v) -> 'acts'; end if;
  x := pg_temp.counts(bob, stand);
  if x -> 'threads' is distinct from to_jsonb(was_stand + 1) then raise exception '4: the stand-in''s threads is one more (from %): %', was_stand, x; end if;
  x := pg_temp.profile(bob, stand) -> 'counts';
  if x -> 'threads' is distinct from to_jsonb(was_stand + 1) then raise exception '4: the stand-in''s profile says one more (from %): %', was_stand, x; end if;
  x := pg_temp.record(bob, stand);
  if not (p = any (pg_temp.ids(x))) then raise exception '4: the stand-in''s view holds the veiled post: %', x -> 'acts'; end if;
  if x -> 'titles' ->> (select thread::text from acts where id = p) is distinct from 'Ts hidden' then raise exception '4: the stand-in''s view names the veiled thread: %', x -> 'titles'; end if;

  -- The veil ends.
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', (select thread from acts where id = p), play, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
  x := pg_temp.counts(bob, v);
  if x -> 'threads' is distinct from to_jsonb(2) then raise exception '4: when the veil has ended the author has 2 again: %', x; end if;
  if pg_temp.ids(pg_temp.record(bob, v)) is distinct from array[p, kept] then raise exception '4: when the veil has ended the author''s view holds the post again: %', pg_temp.record(bob, v) -> 'acts'; end if;
  x := pg_temp.counts(bob, stand);
  if coalesce((x ->> 'threads')::integer, 0) <> was_stand then raise exception '4: when the veil has ended the stand-in is as it was (%): %', was_stand, x; end if;
  if p = any (pg_temp.ids(pg_temp.record(bob, stand))) then raise exception '4: when the veil has ended the stand-in''s view does not hold the post'; end if;
end $$;
