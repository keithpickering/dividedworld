-- Who a doctored quote tells never says whose a veiled post is (supabase/migrations/0696_forged_told.sql; #2747). The most five told are counted from what anyone can see: a post under a live author veil takes a place of its own,
-- whoever wrote it, and still when its author is one the post names in `framing`. Each case is written in two worlds that differ only in who wrote the veiled post, and everybody else must be told the same in both.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.mk(name text) returns uuid language sql as $$ select tests.character(tests.account(replace(lower(name), ' ', '-')), name) $$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.forge(variadic of_acts uuid[]) returns text language sql as $$ select string_agg(format('[quote=%s]words nobody wrote[/quote]', a), ' ') from unnest(of_acts) a $$;
create function pg_temp.name(c uuid) returns text language sql as $$ select format('[quote="x" user=%s]x[/quote] ', c) $$;
-- The characters told by `framed` of an Act, by name, one entry an alert.
create function pg_temp.told(act_id uuid) returns text language sql as $$
  select coalesce(string_agg(c.name, ', ' order by c.name), '') from alerts a join characters c on c.id = a.character where a.act = act_id and a.kind = 'framed'
$$;
create function pg_temp.say(through uuid, in_thread uuid, body text, framing uuid[] default '{}') returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(pg_temp.owner_of(through));
  r := post(in_thread, through, body, null, framing);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;
-- A post by `author` that a verdict, which lists its posts by id, lists before any with a random id: its own id is one of the lowest there are.
create temp sequence fv_low;
create function pg_temp.shown_first(author uuid, in_thread uuid) returns uuid language sql as $$
  insert into acts (id, character, kind, thread, payload)
  values (('00000000-0000-4000-8000-' || lpad(nextval('fv_low')::text, 12, '0'))::uuid, author, 'post', in_thread, '{"body": "Fv whose is this?"}') returning id
$$;
-- The same, under an author veil until `ends`.
create function pg_temp.veiled(author uuid, in_thread uuid, caster uuid, ends timestamptz default now() + interval '1 day') returns uuid language plpgsql as $$
declare p uuid := pg_temp.shown_first(author, in_thread); play uuid;
begin
  play := tests.act(caster, 'card', in_thread, '{"card": "fvhood", "reach": "post"}', p);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (play, p, 'author', author, pg_temp.owner_of(caster), ends, 'post');
  return p;
end $$;
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('fvhood', 'Fv Hood', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1);

do $$
declare
  t uuid := tests.thread('Fv places');
  w uuid := pg_temp.mk('Fv Writer');
  -- By the order of their posts in a verdict: c[1]'s post is first, c[5]'s last. `x` has no other post here.
  c uuid[]; p uuid[]; names text[]; x uuid := pg_temp.mk('Fv Other');
  who uuid; hidden uuid; second uuid; said uuid; staff uuid; waiting uuid; shown uuid; polled uuid; ballot uuid; i int; made jsonb;
begin
  for i in 1..5 loop
    p := p || tests.post(pg_temp.mk('Fv Face ' || i), t, 'Fv words ' || i || '.');
  end loop;
  select array_agg(a.character order by a.id), array_agg(a.id order by a.id), array_agg(k.name order by a.id) into c, p, names from acts a join characters k on k.id = a.character where a.id = any (p);

  -- No veil: five authors, all told.
  said := pg_temp.say(w, t, pg_temp.forge(variadic p));
  perform pg_temp.expect(pg_temp.told(said) = 'Fv Face 1, Fv Face 2, Fv Face 3, Fv Face 4, Fv Face 5', 'five authors: ' || pg_temp.told(said));

  -- The veiled post and five more are six places, whoever wrote it: the last is left out. Its author hears once. By post, start_thread and spin.
  foreach who in array array[c[1], x] loop
    hidden := pg_temp.veiled(who, t, w);
    said := pg_temp.say(w, t, pg_temp.forge(variadic hidden || p));
    perform pg_temp.expect(not exists (select 1 from alerts a where a.act = said and a.character = c[5]), 'the sixth place was told, which says the veiled post is by another of the authors: ' || pg_temp.told(said));
    perform pg_temp.expect((select count(*) from alerts a where a.act = said and a.kind = 'framed' and a.character = any (c[1:4])) = 4, 'the first four authors: ' || pg_temp.told(said));
    perform pg_temp.expect((select count(*) from alerts a where a.act = said and a.kind = 'framed' and a.character = who) = 1, 'the veiled post''s author was not told once: ' || pg_temp.told(said));
    perform tests.become(pg_temp.owner_of(w));
    made := start_thread('general', w, 'Fv started', pg_temp.forge(variadic hidden || p));
    perform tests.unbecome();
    perform pg_temp.expect(pg_temp.told((made -> 'act' ->> 'id')::uuid) = pg_temp.told(said), 'start_thread told otherwise: ' || pg_temp.told((made -> 'act' ->> 'id')::uuid));
    perform tests.become(pg_temp.owner_of(w));
    made := spin(p[1], w, 'Fv spun', pg_temp.forge(variadic hidden || p));
    perform tests.unbecome();
    perform pg_temp.expect(pg_temp.told((made -> 'act' ->> 'id')::uuid) = pg_temp.told(said), 'spin told otherwise: ' || pg_temp.told((made -> 'act' ->> 'id')::uuid));
  end loop;

  -- `x` is named in `framing`, and the veiled post is x's or somebody else's: the name takes one place and the post another, so three of the five are left for the authors.
  foreach who in array array[x, w] loop
    hidden := pg_temp.veiled(who, t, w);
    said := pg_temp.say(w, t, pg_temp.name(x) || pg_temp.forge(variadic hidden || p), array[x]);
    perform pg_temp.expect(pg_temp.told(said) = (select string_agg(n, ', ' order by n) from unnest(names[1:3] || 'Fv Other'::text) n), 'who is told says whether the one named wrote the veiled post: ' || pg_temp.told(said));
  end loop;

  -- An author the post names, with a post of their own and a veiled one: named once, told once, and only the veiled post takes a place beside the name.
  hidden := pg_temp.veiled(c[1], t, w);
  said := pg_temp.say(w, t, pg_temp.name(c[1]) || pg_temp.forge(variadic hidden || p), array[c[1]]);
  perform pg_temp.expect(pg_temp.told(said) = (select string_agg(n, ', ' order by n) from unnest(names[1:4]) n), 'a named author with two posts: ' || pg_temp.told(said));

  -- Two veiled posts are two places, by one author or by two, and one alert each.
  hidden := pg_temp.veiled(x, t, w);
  foreach who in array array[x, w] loop
    second := pg_temp.veiled(who, t, w);
    said := pg_temp.say(w, t, pg_temp.forge(variadic array[hidden, second] || p));
    perform pg_temp.expect(pg_temp.told(said) = (select string_agg(n, ', ' order by n) from unnest(names[1:3] || 'Fv Other'::text) n), 'who is told says whether two veiled posts are one author''s: ' || pg_temp.told(said));
  end loop;

  -- A staff character's veiled post takes its place like any other, and one whose character has not debuted: neither is told, and neither frees a place.
  insert into characters (name, staff, staff_kind, debuted_at) values ('Fv Bot', 'fv-bot', 'persona', now()) returning id into staff;
  waiting := pg_temp.mk('Fv Waiting');
  perform set_config('kayfabb.staff_writer', 'on', true);
  hidden := pg_temp.veiled(staff, t, w);
  perform set_config('kayfabb.staff_writer', '', true);
  second := pg_temp.veiled(waiting, t, w);
  shown := pg_temp.shown_first(waiting, t);
  update characters set debuted_at = null where id = waiting;
  foreach hidden in array array[hidden, second] loop
    said := pg_temp.say(w, t, pg_temp.forge(variadic hidden || p));
    perform pg_temp.expect(pg_temp.told(said) = (select string_agg(n, ', ' order by n) from unnest(names[1:4]) n), 'a veiled post whose author is told nothing: ' || pg_temp.told(said));
  end loop;

  -- Shown to everyone, the same character's post takes none, as before.
  said := pg_temp.say(w, t, pg_temp.forge(variadic shown || p));
  perform pg_temp.expect(pg_temp.told(said) = 'Fv Face 1, Fv Face 2, Fv Face 3, Fv Face 4, Fv Face 5', 'a post anyone can see, by a character that has not debuted: ' || pg_temp.told(said));

  -- A secret ballot is no post: a doctored quote of one tells its voter nothing and takes no place, whoever's it is.
  polled := tests.act(w, 'poll', t, jsonb_build_object('question', 'Fv which?', 'options', '["Fv one", "Fv two"]'::jsonb, 'pick', 1, 'secret', true, 'closes_at', now() + interval '2 days'), tests.post(w, t, 'Fv a poll.'));
  foreach who in array array[c[1], x] loop
    ballot := tests.act(who, 'ballot', t, '{"picks": [0]}', polled);
    said := pg_temp.say(w, t, pg_temp.forge(variadic ballot || p));
    perform pg_temp.expect(pg_temp.told(said) = 'Fv Face 1, Fv Face 2, Fv Face 3, Fv Face 4, Fv Face 5', 'a doctored quote of a secret ballot: ' || pg_temp.told(said));
  end loop;
end $$;

-- The twin: once the veil is over its post is anyone's to see, and is counted with its author's others.
do $$
declare
  t uuid := tests.thread('Fv lifted');
  w uuid := pg_temp.mk('Fv Lifter');
  c uuid[]; p uuid[]; hidden uuid; said uuid; i int;
begin
  for i in 1..5 loop p := p || tests.post(pg_temp.mk('Fv Late ' || i), t, 'Fv late words ' || i || '.'); end loop;
  select array_agg(a.character order by a.id), array_agg(a.id order by a.id) into c, p from acts a where a.id = any (p);
  hidden := pg_temp.veiled(c[1], t, w, now());
  said := pg_temp.say(w, t, pg_temp.forge(variadic hidden || p));
  perform pg_temp.expect(pg_temp.told(said) = 'Fv Late 1, Fv Late 2, Fv Late 3, Fv Late 4, Fv Late 5', 'after the veil: ' || pg_temp.told(said));
end $$;

-- No API role runs it.
do $$
begin
  perform pg_temp.expect(not exists (select 1 from unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, 'write_forged_framed(uuid,uuid,uuid[])', 'execute')), 'an API role can run write_forged_framed');
end $$;
