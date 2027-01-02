-- Threads started (supabase/migrations/1020_threads_started.sql), what the acceptance beside this file leaves open: the rebuild of the count equals the trigger's, record_page's and my_characters_page's
-- own counts carry it, an import writes no count of its own, a veiled thread's title is in no answer of its true author's, and the stand-in's view of opening posts holds no veiled reply.

create function pg_temp.page(reader uuid, of_character uuid, kind text) returns jsonb language plpgsql as $$
declare x jsonb;
begin
  perform tests.become(reader);
  x := case when kind is null then profile_page(of_character) else record_page(of_character, kind, 1) end;
  perform tests.unbecome();
  return x;
end $$;

do $$
declare
  ann uuid := tests.account('tsx-ann'); bob uuid := tests.account('tsx-bob');
  a uuid := tests.character(ann, 'Tsx Ann'); b uuid := tests.character(bob, 'Tsx Bob');
  stand uuid; base timestamptz := now() - interval '10 days';
  other uuid; first uuid; second uuid; hidden uuid; reply uuid; play uuid; t uuid; x jsonb; k text; n integer;
begin
  select c.id into stand from characters c where c.staff_kind = 'anonymous';
  if stand is null then
    insert into characters (name, staff, staff_kind, debuted_at) values ('Anonymous', 'anonymous', 'anonymous', now()) returning characters.id into stand;
    insert into character_profiles (character, title, signature) values (stand, 'Could be anyone.', '');
  end if;

  first := tests.post(a, tests.thread('Tsx first'), 'Opening.', base);
  second := tests.post(a, tests.thread('Tsx second'), 'Opening too.', base + interval '1 hour');
  other := tests.post(b, tests.thread('Tsx other'), 'Opening of Bob''s.', base + interval '2 hours');
  reply := tests.post(a, (select thread from acts where id = other), 'A reply.', base + interval '3 hours');

  -- The rebuild: the trigger's count, and backfill_character_post_counts from nothing, are the Acts'.
  select (to_jsonb(c) ->> 'threads')::integer into n from character_post_counts_base c where c.character = a;
  if n is distinct from 2 then raise exception 'the trigger counts 2 threads started: %', n; end if;
  update character_post_counts_base set posts = 0 where character in (a, b);
  execute 'update character_post_counts_base set threads = 0 where character in ($1, $2)' using a, b;
  perform backfill_character_post_counts();
  if exists (select 1 from character_post_counts_base c where c.character in (a, b)
             and (c.posts is distinct from (select count(*)::integer from acts q where q.character = c.character and q.kind = 'post')
               or (to_jsonb(c) ->> 'threads')::integer is distinct from (select count(*)::integer from acts q where q.character = c.character and q.kind = 'post' and q.seq = 1))) then
    raise exception 'backfill_character_post_counts rebuilds posts and threads from the Acts: %', (select jsonb_agg(to_jsonb(c)) from character_post_counts_base c where c.character in (a, b));
  end if;

  -- The counts of the record's answer, under each kind that has them, and of the caller's own characters.
  foreach k in array array['all', 'post', 'spin', 'card', 'thread'] loop
    x := pg_temp.page(bob, a, k);
    if x -> 'counts' ->> 'threads' is distinct from '2' then raise exception 'record_page(%) counts 2 threads: %', k, x -> 'counts'; end if;
  end loop;
  x := pg_temp.page(bob, a, 'thread');
  if x ->> 'kind' is distinct from 'thread' then raise exception 'record_page answers the kind it read: %', x ->> 'kind'; end if;
  perform tests.become(ann);
  select c -> 'counts' into x from jsonb_array_elements(my_characters_page() -> 'characters') c where c ->> 'id' = a::text;
  perform tests.unbecome();
  if x ->> 'threads' is distinct from '2' then raise exception 'my_characters_page counts 2 threads: %', x; end if;
  -- Every profile and record answer has titles, {} where it lists no opening post.
  x := pg_temp.page(bob, a, 'spin');
  if x -> 'titles' is distinct from '{}'::jsonb then raise exception 'a view with no opening post has titles {}: %', x -> 'titles'; end if;

  -- An import writes as a replica (tools/import-instance.mjs): the counts come with the rows it carries, and the trigger adds none.
  t := tests.thread('Tsx imported');
  set local session_replication_role = replica;
  insert into acts (character, kind, thread, payload, seq, created_at) values (b, 'post', t, '{"body": "Carried."}', 1, base);
  set local session_replication_role = origin;
  select (to_jsonb(c) ->> 'threads')::integer into n from character_post_counts_base c where c.character = b;
  if n is distinct from 1 then raise exception 'an import''s insert adds nothing to the count: %', n; end if;

  -- Before any veil, the profile's titles are exactly Ann's two threads (#3165): an answer of {} for a character's own opening posts would pass every check below.
  x := pg_temp.page(bob, a, null);
  if x -> 'titles' is distinct from (select jsonb_object_agg(h.id, h.title) from threads h where h.title in ('Tsx first', 'Tsx second')) then raise exception 'profile_page titles Ann''s two threads: %', x -> 'titles'; end if;

  -- The veil: Ann's thread 'Tsx hidden' and her reply in Bob's thread are veiled.
  hidden := tests.post(a, tests.thread('Tsx hidden'), 'Veiled opening.', base + interval '4 hours');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('tsxveil', 'Tsx Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);
  foreach first in array array[hidden, reply] loop
    play := tests.act(b, 'card', (select thread from acts where id = first), jsonb_build_object('card', 'tsxveil', 'message', '', 'config', '{}'::jsonb, 'layer', 1, 'ends', now() + interval '1 day'), first);
    insert into post_veils (play, post, veil, author, ends_at) values (play, first, 'author', a, now() + interval '1 day');
  end loop;

  foreach k in array array[null, 'all', 'post', 'spin', 'card', 'thread', 'class', 'seasons'] loop
    x := pg_temp.page(bob, a, k);
    if x::text like '%Tsx hidden%' or x -> 'titles' ? (select thread::text from acts where id = hidden) then
      raise exception 'the true author''s answer (%) never names the veiled thread: %', coalesce(k, 'profile'), x -> 'titles';
    end if;
  end loop;
  x := pg_temp.page(bob, stand, null);
  if x -> 'titles' ->> (select thread::text from acts where id = hidden) is distinct from 'Tsx hidden' then raise exception 'the stand-in''s profile names the veiled thread: %', x -> 'titles'; end if;
  x := pg_temp.page(bob, stand, 'thread');
  if exists (select 1 from jsonb_array_elements(x -> 'acts') q where q ->> 'id' = reply::text) then raise exception 'the stand-in''s threads hold no veiled reply: %', x -> 'acts'; end if;
  if not exists (select 1 from jsonb_array_elements(x -> 'acts') q where q ->> 'id' = hidden::text) then raise exception 'the stand-in''s threads hold the veiled opening post: %', x -> 'acts'; end if;
end $$;
