-- Every quoted post's card can spring (supabase/migrations/0698_quotes_spring.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 3), beside its acceptance file: a skipped back among several, the answer and the spring
-- Acts, a forged quote's words read by Says, other reaches, the post's room, a thread's and a spin's opening post, the veil's row left alone, the staff guard, who runs the helpers, and a post of hundreds of quotes. The cards are this file's own (qo...).
-- kayfabb-sql: alone

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.mk(name text) returns uuid language sql as $$ select tests.character(tests.account(replace(lower(name), ' ', '-')), name) $$;
create function pg_temp.owner_of(c uuid) returns uuid language sql as $$ select owner from characters where id = c $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
create function pg_temp.back(setter uuid, post uuid, card text, phrase text default null) returns uuid language plpgsql as $$
declare who uuid := pg_temp.owner_of(setter);
begin
  insert into card_ledger (account, card, kind, price) values (who, card, 'bought', 0);
  return (set_card(who, card, setter, post, '{}', 0, null, phrase) ->> 'id')::uuid;
end $$;
create function pg_temp.sprung(back uuid) returns boolean language sql as $$
  select exists (select 1 from acts where kind = 'spring' and payload ->> 'set' = back::text)
$$;
create function pg_temp.landed(by uuid) returns text language sql as $$
  select coalesce(string_agg(k.payload ->> 'card', ' ' order by k.payload ->> 'card'), '') from acts s join acts k on k.kind = 'card' and k.payload ->> 'spring' = s.id::text
  where s.kind = 'spring' and s.payload ->> 'by' = by::text
$$;
create function pg_temp.reply(through uuid, in_thread uuid, body text, quoting uuid default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become(pg_temp.owner_of(through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return r;
end $$;

-- ---- The veil: the setter's row of a veiled post is left alone, an unveiled one's in the same list is held. Committed rows, so first. ----
-- `held_row` is held in one session while lock_for_quotes runs in another. Answers the second's error (it gives up after 3 s), or null.
create function pg_temp.beside(held_row uuid, stmt text) returns text language plpgsql as $$
declare got text;
begin
  perform extensions.dblink_connect('qo_h', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('qo_h', 'begin');
  perform * from extensions.dblink('qo_h', format('select id::text from characters where id = %L for no key update', held_row)) as x(n text);
  perform extensions.dblink_connect('qo_c', current_setting('kayfabb.scratch_url'));
  perform extensions.dblink_exec('qo_c', 'set statement_timeout = ''3s''');
  begin
    perform * from extensions.dblink('qo_c', stmt) as x(r text);
  exception when query_canceled or others then
    got := sqlerrm;
  end;
  perform extensions.dblink_exec('qo_h', 'commit');
  perform extensions.dblink_disconnect('qo_h');
  perform extensions.dblink_disconnect('qo_c');
  return got;
end $$;

do $$
declare
  u uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; c uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()];
  p uuid[] := array[gen_random_uuid(), gen_random_uuid(), gen_random_uuid()]; t uuid := gen_random_uuid(); stmt text; got text; s1 uuid; s2 uuid;
begin
  perform tests.commit($sql$
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('qov', 'Qo Back', 'salty', 'common', 'cast', '{post}', null);
    insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil) values ('qoveil', 'Qo Veil', 'salty', 'legendary', 'cast', '{post}', interval '3 days', 'author');
    insert into characters (name, staff, staff_kind, debuted_at) values ('Qo Anonymous', 'qo-anonymous', 'anonymous', now());
  $sql$);
  perform tests.commit_debuted_shards();
  perform tests.commit(format('insert into threads (id, board, title) select %L, b.id, %L from boards b where b.slug = ''general''', t, 'Qo veil'));
  for i in 1..3 loop
    perform tests.commit(format($sql$
      insert into auth.users (id, email) values (%1$L, 'qo-veil-' || %1$L || '@test.invalid');
      insert into accounts (id, created_at) values (%1$L, '2000-01-01Z');
      insert into wallets (account, balance) values (%1$L, 600);
      insert into characters (id, owner, name, created_at, debuted_at) values (%2$L, %1$L, %5$L, now(), now());
      insert into class_history (character, class_key, started_at) values (%2$L, 'alpha', now());
      insert into acts (id, character, kind, thread, payload) values (%3$L, %2$L, 'post', %4$L, '{"body": "Quote me."}');
      insert into card_ledger (account, card, kind, price) select %1$L, k, 'bought', 0 from unnest(array['qov', 'qoveil']) k;
    $sql$, u[i], c[i], p[i], t, 'Qo Veil ' || i));
  end loop;
  for i in 1..2 loop
    perform tests.commit(format('do $q$ begin perform set_card(%L, %L, %L, %L, %L, 0); end $q$', u[i], 'qov', c[i], p[i], '{}'));
  end loop;
  perform tests.commit(format('do $q$ begin perform play_card(%L, %L, %L, %L, %L, 0, %L, %L); end $q$', u[3], 'qoveil', c[3], p[1], '{}', '', 'post'));
  perform pg_temp.expect(author_veiled(p[1]) and not author_veiled(p[2]), 'the fixture''s veil is not where it should be');
  select play into s1 from face_down where post = p[1]; select play into s2 from face_down where post = p[2];
  stmt := format('select cardinality(lock_for_quotes(%L, %L, (select board from threads where id = %L), array[%L, %L]::uuid[]))::text', c[3], t, t, p[1], p[2]);
  got := pg_temp.beside(c[1], stmt);
  perform pg_temp.expect(got is null, 'the quote waited for the row of a veiled post''s setter: ' || coalesce(got, ''));
  got := pg_temp.beside(c[2], stmt);
  perform pg_temp.expect(got like '%statement timeout%', 'the quote did not wait for the row of an unveiled post''s setter: ' || coalesce(got, 'landed'));
end $$;

insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values
  ('qoa', 'Qo A', 'salty', 'common', 'cast', '{post}', null), ('qob', 'Qo B', 'salty', 'common', 'cast', '{post}', null), ('qoc', 'Qo C', 'salty', 'common', 'cast', '{post}', null),
  ('qod', 'Qo D', 'salty', 'common', 'cast', '{post}', null), ('qoe', 'Qo E', 'salty', 'common', 'cast', '{post}', null),
  ('qoch', 'Qo Character', 'salty', 'legendary', 'cast', '{character}', interval '1 day'), ('qoth', 'Qo Thread', 'salty', 'legendary', 'cast', '{thread}', interval '1 day'),
  ('qobd', 'Qo Board', 'salty', 'legendary', 'cast', '{board}', interval '1 day');
update card_kinds set draws_effect = true where key in ('qoa', 'qob', 'qoc', 'qod', 'qoe');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, duel) values ('qodu', 'Qo Duel', 'salty', 'legendary', 'cast', '{character}', interval '2 days', '{"banDays": 3, "restDays": 7}');
insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, rewind) values ('qorw', 'Qo Rewind', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'rare');
insert into card_kinds (key, name, alignment, rarity, play, trap, reaches, lasts, gimmick) values ('qonq', 'Qo Last Word', 'salty', 'uncommon', 'use', null, '{post}', interval '7 days', '{"kind": "noQuote"}');
insert into settlements (starts_at, ends_at, season) select now() - interval '29 hours', now() - interval '5 hours', id from seasons where ends_at is null and not exists (select 1 from settlements);
insert into settings (key, value) values ('warnBar', '{"size": 10, "bands": {"minor": 2, "moderate": 4, "severe": 10}, "decay": {"unit": "day", "count": 14}, "banDays": [1, 3, 7]}') on conflict (key) do update set value = excluded.value;

-- ---- A skipped back among several, a post quoted twice, the answer and the spring Acts ----
do $$
declare
  a uuid := pg_temp.mk('Qo Ann'); r uuid := pg_temp.mk('Qo Retiree'); b uuid := pg_temp.mk('Qo Bob');
  t uuid := tests.thread('Qo skips'); p1 uuid; p2 uuid; p3 uuid; p4 uuid; s1 uuid; s2 uuid; s3 uuid; s4 uuid; got jsonb; w uuid;
begin
  p1 := tests.post(a, t, 'Rewound.'); p2 := tests.post(r, t, 'Retired.'); p3 := tests.post(a, t, 'Open sesame post.'); p4 := tests.post(a, t, 'Plain.');
  s1 := pg_temp.back(a, p1, 'qoa'); s2 := pg_temp.back(r, p2, 'qob'); s3 := pg_temp.back(a, p3, 'qoc', 'magic words'); s4 := pg_temp.back(a, p4, 'qod');
  perform tests.act(a, 'card', t, jsonb_build_object('card', 'qorw', 'reach', 'post', 'ends', now() + interval '1 day', 'rewind_at', now()), p1, now());
  update characters set retired_at = now(), created_at = created_at - interval '1 microsecond' where id = r;
  got := pg_temp.reply(b, t, pg_temp.q(p1) || pg_temp.q(p2) || pg_temp.q(p3) || pg_temp.q(p4) || pg_temp.q(p3) || ' magic words', p1);
  w := (got ->> 'id')::uuid;
  perform pg_temp.expect(not pg_temp.sprung(s1) and not pg_temp.sprung(s2), 'a back under a rewind, or a retired setter''s, sprang');
  perform pg_temp.expect(pg_temp.sprung(s3) and pg_temp.sprung(s4) and pg_temp.landed(w) = 'qoc qod', 'the others did not spring: ' || pg_temp.landed(w));
  perform pg_temp.expect((select count(*) from acts where kind = 'spring' and payload ->> 'set' = s3::text) = 1, 'a post quoted twice sprang its back more or less than once');
  perform pg_temp.expect(got -> 'sprung' -> 'payload' ->> 'set' = s3::text and jsonb_array_length(got -> 'sprungMore') = 1 and got #>> '{sprungMore,0,payload,set}' = s4::text and got -> 'sprungMore' -> 0 -> 'struck' is not null,
    'the answer is not each spring, in the order quoted: ' || (got - 'payload')::text);
  perform pg_temp.expect((select count(*) from acts x where x.kind = 'spring' and x.payload ->> 'by' = w::text
      and ((x.payload ->> 'set' = s3::text and x.target_act_id = p3 and x.payload -> 'when' = '{"says": "magic words"}') or (x.payload ->> 'set' = s4::text and x.target_act_id = p4 and not x.payload ? 'when'))) = 2,
    'the spring Acts do not say which post, which back and what it met');
  -- No held back, nothing springs: a null list is never "any back".
  perform pg_temp.expect(spring_quotes(w, null) = '{}' and spring_quotes(w, '{}') = '{}', 'spring_quotes sprang with nothing held');
  -- lock_for_quote, with one post, answers as before.
  p1 := tests.post(a, t, 'One more.'); s1 := pg_temp.back(a, p1, 'qoa');
  perform pg_temp.expect(lock_for_quote(b, t, p1) = array[s1] and lock_for_quote(b, t, null) = '{}' and lock_for_quote(b, t, p3) = '{}', 'lock_for_quote answers otherwise');
end $$;

-- ---- A forged quote's words are the writer's own, for Says ----
do $$
declare
  a uuid := pg_temp.mk('Qo Fa'); b uuid := pg_temp.mk('Qo Fq'); t uuid := tests.thread('Qo forged says'); p uuid; o uuid; s uuid;
begin
  p := tests.post(a, t, 'Trapped words.'); o := tests.post(a, t, 'Other words.'); s := pg_temp.back(a, p, 'qoa', 'open sesame');
  perform pg_temp.reply(b, t, pg_temp.q(p) || format('[quote=%s]open sesame[/quote]', o));
  perform pg_temp.expect(pg_temp.sprung(s), 'a Says back did not spring on words the writer put in a forged quote');
end $$;

-- ---- A duel, a character-reach card and a post-reach card from separate quoted posts ----
do $$
declare
  a uuid := pg_temp.mk('Qo Ra'); a2 uuid := pg_temp.mk('Qo Rb'); a3 uuid := pg_temp.mk('Qo Rc'); b uuid := pg_temp.mk('Qo Rq'); b2 uuid := pg_temp.mk('Qo Rr');
  t uuid := tests.thread('Qo reaches'); p1 uuid; p2 uuid; p3 uuid; s1 uuid; s2 uuid; s3 uuid; w uuid;
begin
  p1 := tests.post(a, t, 'Duel me.'); p2 := tests.post(a2, t, 'Post me.'); p3 := tests.post(a3, t, 'Mark me.');
  s1 := pg_temp.back(a, p1, 'qodu'); s2 := pg_temp.back(a2, p2, 'qoa'); s3 := pg_temp.back(a3, p3, 'qoch');
  w := (pg_temp.reply(b, t, pg_temp.q(p1) || pg_temp.q(p2) || pg_temp.q(p3), p1) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.sprung(s1) and pg_temp.sprung(s2) and pg_temp.sprung(s3) and pg_temp.landed(w) = 'qoa qoch qodu', 'a duel, a post card and a character card did not all spring: ' || pg_temp.landed(w));
  perform pg_temp.expect((select count(*) from duel_sides where "character" = b) = 1, 'the duel was not fought');
end $$;

-- ---- A quoted Whodunnit? that springs goes off alone (#2780): which backs spring beside a veiled post never depends on who wrote it ----
-- The answer and every Act that leads to `q` (itself, what targets it, what names it by `by`, its springs' cards and backs), as another signed-in player reads them, that holds the quoter's id or name anywhere.
create function pg_temp.ties(q uuid, quoter uuid, reader uuid) returns text language plpgsql as $$
declare got text; named text;
begin
  select name into named from characters where id = quoter;
  perform tests.become(pg_temp.owner_of(reader));
  with springs as (select id, payload ->> 'set' as back from acts_public where kind = 'spring' and payload ->> 'by' = q::text)
  select string_agg(x.kind || coalesce(' ' || (x.payload ->> 'card'), ''), ', ' order by x.kind, x.payload ->> 'card') into got from acts_public x
  where (x.id = q or x.target_act_id = q or x.payload ->> 'by' = q::text or x.payload ->> 'spring' in (select id::text from springs) or x.id::text in (select back from springs)
      or x.target_act_id in (select id from springs))
    and (position(quoter::text in x::text) > 0 or position(named in x::text) > 0);
  perform tests.unbecome();
  return got;
end $$;
-- Five backs quoted at once, the veil first, in the middle or last: it alone springs, nothing ties the post to its author, and the others spring on a later quote.
do $$
declare
  t uuid := tests.thread('Qo masked'); other uuid := pg_temp.mk('Qo Mo'); i integer; b uuid; later uuid; a uuid; p uuid[]; s uuid[]; k text; x uuid; got jsonb; q uuid; words text; tied text; at_veil integer;
  cards text[];
begin
  for i in 1..3 loop
    b := pg_temp.mk('Qo Masked Quoter ' || i); p := '{}'; s := '{}'; words := '';
    cards := case i when 1 then array['qoveil', 'qob', 'qoch', 'qodu', 'qoa'] when 2 then array['qob', 'qoch', 'qoveil', 'qodu', 'qoa'] else array['qob', 'qoch', 'qodu', 'qoa', 'qoveil'] end;
    at_veil := array_position(cards, 'qoveil');
    foreach k in array cards loop
      a := pg_temp.mk(format('Qo M%s %s', i, k)); x := tests.post(a, t, format('Masked %s %s.', i, k)); p := p || x;
      if k = 'qob' then
        insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(a), k, 'bought', 0);
        s := s || (set_card(pg_temp.owner_of(a), k, a, x, '{}', 0, null, null, null, array[b], false) ->> 'id')::uuid;
      else s := s || pg_temp.back(a, x, k);
      end if;
      words := words || pg_temp.q(x);
    end loop;
    got := pg_temp.reply(b, t, words);
    q := (got ->> 'id')::uuid;
    perform pg_temp.expect(author_veiled(q) and pg_temp.landed(q) = 'qoveil' and (select count(*) from acts where kind = 'spring' and payload ->> 'by' = q::text) = 1, format('order %s: the veil did not go off alone: %s', i, pg_temp.landed(q)));
    perform pg_temp.expect(got -> 'sprung' -> 'payload' ->> 'set' = s[at_veil]::text and not got ? 'sprungMore', format('order %s: the answer is not the veil''s spring alone', i));
    tied := pg_temp.ties(q, b, other);
    perform pg_temp.expect(tied is null and position(b::text in (got -> 'sprung')::text) = 0 and position('Qo Masked Quoter' in (got -> 'sprung')::text) = 0, format('order %s: these name the veiled post''s author: %s', i, coalesce(tied, 'the answer')));
    got := pg_temp.reply(b, t, words); later := (got ->> 'id')::uuid;
    perform pg_temp.expect(pg_temp.landed(later) = 'qoa qob qoch qodu', format('order %s: the backs kept set did not all spring on a later quote: %s', i, pg_temp.landed(later)));
    perform pg_temp.expect(exists (select 1 from acts where kind = 'spring' and payload ->> 'by' = later::text and payload ->> 'for' = b::text), 'an Only these spring on a post with no veil does not say who');
  end loop;
end $$;

-- What springs, and who is told, is the same whoever wrote the quoting post: beside a veil, a back of its author's own, and one set for only that author or for anyone but them, on a post with a veil or none, in both orders.
do $$
declare
  t uuid := tests.thread('Qo same outcome'); w uuid := pg_temp.mk('Qo So Writer'); e uuid := pg_temp.mk('Qo So Else'); v uuid := pg_temp.mk('Qo So Veiler'); setter uuid; b uuid; kind text; hidden boolean; first_veil boolean; p uuid; x uuid; s uuid; q uuid; seen text[]; wrong text := '';
begin
  foreach kind in array array['own', 'only', 'but'] loop foreach hidden in array array[false, true] loop foreach first_veil in array array[true, false] loop
    seen := '{}';
    foreach b in array array[w, e] loop
      setter := case kind when 'own' then w else v end;
      p := tests.post(setter, t, 'A back.');
      if kind = 'own' then s := pg_temp.back(setter, p, 'qoa');
      else
        insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(v), 'qoa', 'bought', 0);
        s := (set_card(pg_temp.owner_of(v), 'qoa', v, p, '{}', 0, null, null, null, array[w], kind = 'but') ->> 'id')::uuid;
      end if;
      if hidden then
        insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(v), 'qoveil', 'bought', 0);
        perform play_card(pg_temp.owner_of(v), 'qoveil', v, p, '{}', 0, '');
      end if;
      x := tests.post(v, t, 'A veil waits.'); perform pg_temp.back(v, x, 'qoveil');
      q := (pg_temp.reply(b, t, case when first_veil then pg_temp.q(x) || pg_temp.q(p) else pg_temp.q(p) || pg_temp.q(x) end) ->> 'id')::uuid;
      seen := seen || format('back %s, veil %s, told %s', pg_temp.sprung(s), author_veiled(q),
        (select count(*) from alerts al join acts sp on sp.id = al.act where al.kind = 'trapSprang' and sp.payload ->> 'set' = s::text));
    end loop;
    if seen <> array['back f, veil t, told 0', 'back f, veil t, told 0'] then wrong := wrong || format(E'\n  %s, hidden %s, veil first %s: %s', kind, hidden, first_veil, array_to_string(seen, ' | ')); end if;
  end loop; end loop; end loop;
  perform pg_temp.expect(wrong = '', 'what springs beside a veil tells who wrote the post:' || wrong);
end $$;

-- Two veils, each set for anyone, for only one writer or for anyone but them: where both writers' posts are hidden, the same veil sprang, so neither setter learns who wrote it.
do $$
declare
  t uuid := tests.thread('Qo two whos'); w uuid := pg_temp.mk('Qo Tw Writer'); e uuid := pg_temp.mk('Qo Tw Else'); a uuid := pg_temp.mk('Qo Tw A'); a2 uuid := pg_temp.mk('Qo Tw B'); k1 text; k2 text; k text; b uuid; v uuid; x uuid; s uuid[]; q uuid; words text; seen text[]; hidden integer; compared integer := 0; wrong text := '';
begin
  foreach k1 in array array['any', 'only', 'but'] loop foreach k2 in array array['any', 'only', 'but'] loop
    seen := '{}'; hidden := 0;
    foreach b in array array[w, e] loop
      s := '{}'; words := '';
      foreach k in array array[k1, k2] loop
        v := case when words = '' then a else a2 end; x := tests.post(v, t, 'A veil waits.');
        insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(v), 'qoveil', 'bought', 0);
        s := s || (set_card(pg_temp.owner_of(v), 'qoveil', v, x, '{}', 0, null, null, null, case when k = 'any' then null else array[w] end, case when k = 'any' then null else k = 'but' end) ->> 'id')::uuid;
        words := words || pg_temp.q(x);
      end loop;
      q := (pg_temp.reply(b, t, words) ->> 'id')::uuid;
      hidden := hidden + author_veiled(q)::integer; seen := seen || format('first %s, second %s', pg_temp.sprung(s[1]), pg_temp.sprung(s[2]));
    end loop;
    if hidden = 2 then compared := compared + 1; if seen[1] <> seen[2] then wrong := wrong || format(E'\n  %s then %s: %s', k1, k2, array_to_string(seen, ' | ')); end if; end if;
  end loop; end loop;
  perform pg_temp.expect(wrong = '' and compared >= 3, format('which of two veils springs tells who wrote the post (%s compared):%s', compared, wrong));
end $$;

-- A Whodunnit? whose own conditions are not met changes nothing for the other cards. Of two, only the earliest quoted is ever asked: the other stays set, whether or not the first springs.
do $$
declare t uuid := tests.thread('Qo two veils'); b uuid := pg_temp.mk('Qo Tv Quoter'); a uuid := pg_temp.mk('Qo Tv A'); a2 uuid := pg_temp.mk('Qo Tv B'); p uuid; p2 uuid; p3 uuid; s uuid; s2 uuid; s3 uuid; q uuid;
begin
  p := tests.post(a, t, 'Says.'); p2 := tests.post(a2, t, 'Plain one.'); p3 := tests.post(a, t, 'Plain two.');
  s := pg_temp.back(a, p, 'qoveil', 'open sesame'); s2 := pg_temp.back(a2, p2, 'qoa'); s3 := pg_temp.back(a, p3, 'qob');
  q := (pg_temp.reply(b, t, pg_temp.q(p) || pg_temp.q(p2) || pg_temp.q(p3)) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.landed(q) = 'qoa qob' and not pg_temp.sprung(s) and not author_veiled(q), 'a veil whose phrase was not said kept the others from springing: ' || pg_temp.landed(q));
  p2 := tests.post(a2, t, 'A second veil.'); s2 := pg_temp.back(a2, p2, 'qoveil'); p3 := tests.post(a, t, 'Plain three.'); s3 := pg_temp.back(a, p3, 'qob');
  q := (pg_temp.reply(b, t, pg_temp.q(p3) || pg_temp.q(p) || pg_temp.q(p2)) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.landed(q) = 'qob' and not pg_temp.sprung(s) and not pg_temp.sprung(s2), 'a second veil was asked where the first could not spring: ' || pg_temp.landed(q));
  p2 := tests.post(a2, t, 'A third veil.'); s2 := pg_temp.back(a2, p2, 'qoveil');
  q := (pg_temp.reply(b, t, pg_temp.q(p) || pg_temp.q(p2) || ' open sesame') ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.landed(q) = 'qoveil' and pg_temp.sprung(s) and not pg_temp.sprung(s2), 'of two veils the earliest quoted did not spring alone: ' || pg_temp.landed(q));
  -- A card that hides a post's reaction totals hides no author, so it springs beside the others.
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil) values ('qototals', 'Qo Totals', 'salty', 'legendary', 'cast', '{post}', interval '3 days', 'totals');
  p2 := tests.post(a2, t, 'Totals.'); perform pg_temp.back(a2, p2, 'qototals'); p3 := tests.post(a, t, 'Beside them.'); perform pg_temp.back(a, p3, 'qoa');
  q := (pg_temp.reply(b, t, pg_temp.q(p2) || pg_temp.q(p3)) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.landed(q) = 'qoa qototals', 'a card that hides totals kept the others from springing: ' || pg_temp.landed(q));
end $$;

-- ---- The post's room runs out part way through ----
update settings set value = '2' where key = 'postEffects';
do $$
declare
  a uuid := pg_temp.mk('Qo Ea'); b uuid := pg_temp.mk('Qo Eq'); t uuid := tests.thread('Qo room'); p uuid[] := '{}'; s uuid[] := '{}'; words text := ''; w uuid; x uuid; k text;
begin
  foreach k in array array['qoa', 'qob', 'qoc', 'qod', 'qoe'] loop
    x := tests.post(a, t, 'Room ' || k || '.'); p := p || x; s := s || pg_temp.back(a, x, k); words := words || pg_temp.q(x);
  end loop;
  w := (pg_temp.reply(b, t, words, p[1]) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.landed(w) = 'qoa qob', 'the post took other than its first two effects: ' || pg_temp.landed(w));
  perform pg_temp.expect(not pg_temp.sprung(s[3]) and not pg_temp.sprung(s[4]) and not pg_temp.sprung(s[5]), 'a back past the post''s room did not stay set');
end $$;
update settings set value = '8' where key = 'postEffects';

-- ---- A new thread's and a spin's opening post take character, thread and board cards ----
do $$
declare
  a uuid := pg_temp.mk('Qo Sa'); b uuid := pg_temp.mk('Qo Sb'); c uuid := pg_temp.mk('Qo Sc'); t uuid := tests.thread('Qo opens');
  p1 uuid; p2 uuid; p3 uuid; o uuid; s1 uuid; s2 uuid; s3 uuid; made jsonb; w uuid; i integer; words text;
begin
  insert into boards (slug, name, description) values ('qo-started', 'Qo Started', 'Qo.'), ('qo-spun', 'Qo Spun', 'Qo.');
  for i in 1..2 loop
    p1 := tests.post(a, t, 'For the poster ' || i); p2 := tests.post(a, t, 'For the thread ' || i); p3 := tests.post(a, t, 'For the board ' || i); o := tests.post(a, t, 'Origin ' || i);
    s1 := pg_temp.back(a, p1, 'qoch'); s2 := pg_temp.back(a, p2, 'qoth'); s3 := pg_temp.back(a, p3, 'qobd');
    words := pg_temp.q(p1) || pg_temp.q(p2) || pg_temp.q(p3);
    perform tests.become(pg_temp.owner_of(case i when 1 then b else c end));
    if i = 1 then made := start_thread('qo-started', b, 'Qo started', words);
    else made := spin(o, c, 'Qo spun', words, board_slug => 'qo-spun'); end if;
    perform tests.unbecome();
    w := (made -> 'act' ->> 'id')::uuid;
    perform pg_temp.expect(pg_temp.sprung(s1) and pg_temp.sprung(s2) and pg_temp.sprung(s3) and pg_temp.landed(w) = 'qobd qoch qoth',
      format('opening post %s (1 a new thread, 2 a spin): %s %s %s, landed %s', i, pg_temp.sprung(s1), pg_temp.sprung(s2), pg_temp.sprung(s3), pg_temp.landed(w)));
    perform pg_temp.expect(made #>> '{sprung,payload,set}' = s1::text and made #>> '{sprungMore,0,payload,set}' = s2::text and made #>> '{sprungMore,1,payload,set}' = s3::text and jsonb_array_length(made -> 'sprungMore') = 2,
      'a start or a spin does not answer each spring in order: ' || (made - 'thread' - 'act')::text);
  end loop;
end $$;

-- ---- A start refused after its locks writes and springs nothing ----
do $$
declare
  a uuid := pg_temp.mk('Qo Na'); b uuid := pg_temp.mk('Qo Nb'); t uuid := tests.thread('Qo refused'); p uuid; o uuid; s uuid; code text; before_n bigint; threads_before bigint; mover uuid; sys uuid; made uuid; words text;
begin
  -- A closed board: one a createBoard move made, and the move then ended (0444-spin-board.sql's way).
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qo Mover', 'qo-mover', 'persona', now()) returning id into mover;
  insert into move_kinds (key, structural, shapes_board, lasting) values ('createBoard', true, true, true) on conflict (key) do nothing;
  insert into threads (board, title) select id, 'Qo moves' from boards where is_system returning id into sys;
  perform set_config('kayfabb.staff_writer', 'on', true);
  made := tests.act(mover, 'move', sys, '{"kind": "createBoard", "body": "Shut.", "params": {}}');
  perform set_config('kayfabb.staff_writer', '', true);
  insert into boards (slug, name, description, created_by_act) values ('qo-shut', 'Qo Shut', 'Qo.', made);
  perform end_move(made, 'reversed', 'test');
  perform pg_temp.expect((select closed from boards_now where slug = 'qo-shut'), 'the fixture closed no board');
  p := tests.post(a, t, 'Still armed.'); o := tests.post(a, t, 'An origin.'); s := pg_temp.back(a, p, 'qoa');
    before_n := (select count(*) from acts); threads_before := (select count(*) from threads);
  foreach code in array array['start', 'spin'] loop
    words := pg_temp.q(p);
    begin
      perform tests.become(pg_temp.owner_of(b));
      if code = 'start' then perform start_thread('qo-shut', b, 'Qo no', words);
      else perform spin(o, b, 'Qo no', words, board_slug => 'qo-shut'); end if;
      raise exception 'a % on a closed board was not refused', code using errcode = 'XX000';
    exception when others then
      if sqlstate = 'XX000' then raise; end if;
    end;
    perform tests.unbecome();
  end loop;
  perform pg_temp.expect((select count(*) from acts) = before_n and (select count(*) from threads) = threads_before and not pg_temp.sprung(s), 'a refused start wrote or sprang');
end $$;

-- ---- Staff posts ----
do $$
declare
  a uuid := pg_temp.mk('Qo Ta'); t uuid := tests.thread('Qo staff'); spun uuid; p1 uuid; p2 uuid; o uuid; s1 uuid; so uuid; made jsonb;
begin
  insert into characters (name, staff, staff_kind, debuted_at) values ('Qo Bot', 'qo-bot', 'persona', now());
  p1 := tests.post(a, t, 'Stopped words.'); p2 := tests.post(a, t, 'Armed words.'); s1 := pg_temp.back(a, p2, 'qoa');
  insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(a), 'qonq', 'bought', 0);
  perform play_card(pg_temp.owner_of(a), 'qonq', a, p1, '{}', 0, '');
  -- A staff post's quote of a stopped post is taken out and the post is written (0750); what it quotes besides still springs.
  o := tests.post(a, t, 'Armed too.'); so := pg_temp.back(a, o, 'qob');
  made := write_staff_act('qo-bot', 'post', t, o, jsonb_build_object('body', pg_temp.q(o) || pg_temp.q(p1)));
  perform pg_temp.expect((select payload ->> 'body' from acts where id = (made ->> 'id')::uuid) = pg_temp.q(o) and pg_temp.sprung(so), 'a staff post quoting a stopped post: ' || (made -> 'payload')::text);
  -- A stopped target that the words do not quote does not stop a reply that quotes something else.
  made := write_staff_act('qo-bot', 'post', t, p1, jsonb_build_object('body', pg_temp.q(p2)));
  perform pg_temp.expect((made ->> 'target_act_id')::uuid = p1 and pg_temp.sprung(s1) and made -> 'sprung' -> 'payload' ->> 'set' = s1::text, 'a staff reply to a stopped post that quotes another did not land and spring');
  perform pg_temp.expect(not made ? 'sprungMore', 'one spring answered sprungMore');
  -- A forged quote springs nothing.
  p2 := tests.post(a, t, 'Real words.'); s1 := pg_temp.back(a, p2, 'qoa');
  made := write_staff_act('qo-bot', 'post', t, p2, jsonb_build_object('body', format('[quote=%s]never said[/quote]', p2)));
  perform pg_temp.expect(not pg_temp.sprung(s1) and not made ? 'sprung', 'a staff post''s forged quote sprang');
  -- A staff spin springs what its words quote, not its origin.
  o := tests.post(a, t, 'Staff origin.'); so := pg_temp.back(a, o, 'qob');
  insert into threads (board, title, origin_act_id) select board, 'Qo staff spun', o from threads where id = t returning id into spun;
  made := write_staff_act('qo-bot', 'spin', spun, o, jsonb_build_object('title', 'Qo staff spun', 'body', pg_temp.q(p2)));
  perform pg_temp.expect(pg_temp.sprung(s1) and not pg_temp.sprung(so) and pg_temp.landed((made ->> 'id')::uuid) = 'qoa', 'a staff spin did not spring what it quotes, or sprang its origin');
end $$;

-- ---- No API role runs the new functions ----
do $$
declare r text; f text;
begin
  foreach f in array array['lock_for_quotes(uuid,uuid,uuid,uuid[])', 'staged_quotes(text,uuid)', 'spring_quotes(uuid,uuid[])', 'spring_facts(face_down,text,uuid,text,jsonb)', 'spring_traps(text,uuid,uuid,text,uuid[],uuid,text,uuid,jsonb)'] loop
    perform pg_temp.expect(to_regprocedure(f) is not null, 'there is no ' || f);
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), r || ' can run ' || f);
    end loop;
  end loop;
  perform pg_temp.expect(to_regprocedure('staff_quote_alert(uuid)') is null, 'staff_quote_alert is still there');
end $$;

-- ---- A post of several hundred quotes, none of a post with a back ----
do $$
declare
  b uuid := pg_temp.mk('Qo Nq'); t uuid := tests.thread('Qo none'); words text; started timestamptz; took interval; springs bigint; w uuid; a uuid := pg_temp.mk('Qo Na300');
begin
  perform tests.post(a, t, 'w' || i) from generate_series(1, 300) i;
  words := (select string_agg(pg_temp.q(x.id), '') from acts x where x.thread = t);
  analyze acts;
  springs := coalesce((select calls from pg_stat_xact_user_functions where funcname = 'spring_traps'), 0);
  started := clock_timestamp();
  w := (pg_temp.reply(b, t, words) ->> 'id')::uuid;
  took := clock_timestamp() - started;
  perform pg_temp.expect((select count(*) from post_quotes where act = w) = 300, 'the post does not list its 300 quotes');
  perform pg_temp.expect(coalesce((select calls from pg_stat_xact_user_functions where funcname = 'spring_traps'), 0) = springs, 'spring_traps was asked for a post with no back');
  perform pg_temp.expect(took < interval '3 seconds', 'a post of 300 quotes of posts with no back took ' || took);
end $$;

-- ---- A post of several hundred quotes, one of them of a post with a back ----
do $$
declare
  a uuid := pg_temp.mk('Qo Ha'); b uuid := pg_temp.mk('Qo Hq'); t uuid := tests.thread('Qo hundreds'); words text; started timestamptz; took interval; springs bigint; w uuid; s uuid;
begin
  perform tests.post(a, t, 'w' || i) from generate_series(1, 300) i;
  words := (select string_agg(pg_temp.q(x.id), '') from acts x where x.thread = t);
  s := pg_temp.back(a, (select id from acts where thread = t order by seq desc limit 1), 'qoa');
  analyze acts;
  springs := coalesce((select calls from pg_stat_xact_user_functions where funcname = 'spring_traps'), 0);
  started := clock_timestamp();
  w := (pg_temp.reply(b, t, words) ->> 'id')::uuid;
  took := clock_timestamp() - started;
  perform pg_temp.expect((select count(*) from post_quotes where act = w) = 300, 'the post does not list its 300 quotes');
  perform pg_temp.expect(coalesce((select calls from pg_stat_xact_user_functions where funcname = 'spring_traps'), 0) = springs + 1 and pg_temp.sprung(s), 'spring_traps was asked other than once, for the one post with a back');
  perform pg_temp.expect(took < interval '3 seconds', 'a post of 300 quotes took ' || took);
end $$;

-- ---- One walk answers every quoted post's excerpt, and each is the excerpt a walk for that post alone gives ----
-- The bodies are made up by md5 of the case's number, the same every run: quotes of four posts (in either case, forged or not), tags odd and unclosed, links, spoilers, code, noparse, mentions.
create function pg_temp.pick(seed text, among integer) returns integer language sql immutable as $$ select (('x' || substr(md5(seed), 1, 7))::bit(28)::integer % among) + 1 $$;
create function pg_temp.body_of(case_n integer) returns text language sql immutable as $$
  with pieces as (select array[
    '[quote=aaaaaaaa-0000-4000-8000-000000000001]', '[quote=aaaaaaaa-0000-4000-8000-000000000001 user=Ann]', '[quote="bbbbbbbb-0000-4000-8000-000000000002"]', '[QUOTE=BBBBBBBB-0000-4000-8000-000000000002]',
    '[quote=cccccccc-0000-4000-8000-000000000003]', '[quote=dddddddd-0000-4000-8000-000000000004]', '[quote=somebody]', '[quote]', '[quote user=x]', '[quote=]',
    '[/quote]', '[/quote]', '[/quote]', '[/quote]', '[/QUOTE]',
    '[url]', '[url=http://a.example/x]', '[/url]', 'http://a.example/y', '[spoiler]', '[spoiler=Title]', '[/spoiler]', '[ispoiler]', '[/ispoiler]', '[code]', '[/code]', '[noparse]', '[/noparse]',
    '[list]', '[*]', '[/list]', '[b]', '[/b]', '[center]', '[/center]', '[img]', '[/img]', '[hr]', '[color=red]', '[/color]', '[', ']', '[/', E'\n', ' ', 'alpha', 'bravo ', ' charlie', 'déjà vu 🎭', chr(64976), chr(64977), '@', '@[Ann](eeeeeeee-0000-4000-8000-000000000005)', '[Bo](eeeeeeee-0000-4000-8000-000000000005)'
  ] as p)
  select coalesce(string_agg(p[pg_temp.pick(case_n || ':' || k, cardinality(p))], '' order by k), '') from pieces, generate_series(1, pg_temp.pick('n' || case_n, 40)) k
$$;

do $$
declare
  ids constant uuid[] := array['aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000004', 'ffffffff-0000-4000-8000-000000000006'];
  a text := '[quote=' || ids[1] || ']'; b text := '[quote=' || ids[2] || ']'; e text := '[/quote]';
  hand text[] := array[
    '', 'no quote at all', a || e, a || e || a || e, a || 'one' || e || ' between ' || a || 'two' || e, a || b || 'inner' || e || 'outer' || e, b || a || 'inner' || e || e || a || 'bare' || e,
    a || 'never closed', 'stray' || e || a || 'x', '[url=http://a.example]' || a || 'linked' || e || '[/url]' || a || 'free' || e, a || '[url]http://a.example[/url] [b]bold' || e || '[/b]',
    '[spoiler]' || a || 'hidden' || e || '[/spoiler][ispoiler]' || a || 'inline' || e || '[/ispoiler]', '[code]' || a || 'code' || e || '[/code][noparse]' || b || 'np' || e || '[/noparse]',
    a || '[code]' || b || 'c' || e || '[/code]' || e, a || 'hi @[Ann](eeeeeeee-0000-4000-8000-000000000005)!' || e, '[quote=' || upper(ids[1]::text) || ']caps' || e,
    repeat(a, 15) || b || 'sixteenth' || e || repeat(e, 15), repeat(b, 16) || a || 'past the cap' || e || repeat(e, 16) || a || 'after' || e, repeat('[b]', 16) || a || 'cut' || e,
    a || repeat('déjà vu 🎭 ', 2000) || e || b || repeat('漢', 9000) || e, repeat(a || 'many' || e, 400), a || '   ' || e || b || E'\n\n' || e || a || e];
  body text; forged uuid[]; every record; one record; plain record; act uuid; n integer; compared integer := 0; filled integer := 0;
begin
  for n in 1 .. 3000 + cardinality(hand) loop
    body := case when n <= cardinality(hand) then hand[n] else pg_temp.body_of(n) end;
    -- Every third case reads one or two of the posts' quotes as forged.
    forged := case n % 6 when 0 then ids[1:1] when 3 then ids[2:3] else '{}' end;
    select * into every from bbcode_walk(body, null, forged, true, true);
    select * into plain from bbcode_walk(body, null, forged, true);
    perform pg_temp.expect(plain.excerpts is null and (every.plain, every.excerpt, every.quotes, every.unquoted, every.held, every.source, every.outer_quotes) is not distinct from (plain.plain, plain.excerpt, plain.quotes, plain.unquoted, plain.held, plain.source, plain.outer_quotes),
      format('case %s: asking for every excerpt changed another column', n));
    perform pg_temp.expect(not exists (select 1 from jsonb_object_keys(every.excerpts) k where not k = any (every.quotes)), format('case %s: an excerpt of a post it does not quote: %s', n, every.excerpts));
    foreach act in array ids loop
      select w.excerpt into one from bbcode_walk(body, act, forged) w;
      perform pg_temp.expect(coalesce(every.excerpts ->> act::text, '') = one.excerpt, format('case %s, post %s: %L in one walk, %L alone, in %L', n, act, every.excerpts ->> act::text, one.excerpt, body));
      compared := compared + 1; if one.excerpt <> '' then filled := filled + 1; end if;
    end loop;
    -- One post asked for beside every post: its own column is as it is alone.
    select * into one from bbcode_walk(body, ids[1], forged, false, true);
    perform pg_temp.expect(one.excerpt = coalesce(every.excerpts ->> ids[1]::text, '') and one.excerpts = every.excerpts, format('case %s: a post asked for beside every post', n));
  end loop;
  perform pg_temp.expect(compared > 15000 and filled > 1000, format('the cases compare too little: %s, %s with words', compared, filled));
end $$;

-- ---- A passage is read in the quotes of its own post ----
do $$
declare
  a uuid := pg_temp.mk('Qo Pa'); b uuid := pg_temp.mk('Qo Pq'); t uuid := tests.thread('Qo passages'); p uuid[] := '{}'; s uuid[] := '{}'; words text; x uuid; w uuid; i integer;
  said text[] := array['Alpha words.', 'Bravo words.', 'Charlie words. Second half.', 'Delta words, charlie words.', 'Echo words. Foxtrot words.'];
  wanted text[] := array['alpha', 'bravo', 'charlie', null, 'foxtrot'];
begin
  foreach x in array array[a, a, a, a, a] loop
    i := cardinality(p) + 1;
    p := p || tests.post(a, t, said[i]);
    insert into card_ledger (account, card, kind, price) values (pg_temp.owner_of(a), (array['qoa', 'qob', 'qoc', 'qod', 'qoe'])[i], 'bought', 0);
    s := s || (set_card(pg_temp.owner_of(a), (array['qoa', 'qob', 'qoc', 'qod', 'qoe'])[i], a, p[i], '{}', 0, null, null, wanted[i]) ->> 'id')::uuid;
  end loop;
  -- The post's own words say every passage; the third's stands only in the quote of the fourth, not in its own; the fifth's only in its second quote.
  words := 'alpha bravo charlie foxtrot ' || pg_temp.q(p[1]) || pg_temp.q(p[2]) || format('[quote=%s]Second half.[/quote]', p[3]) || pg_temp.q(p[4]) || format('[quote=%s]Echo words.[/quote][quote=%s]Foxtrot words.[/quote]', p[5], p[5]);
  w := (pg_temp.reply(b, t, words, p[1]) ->> 'id')::uuid;
  perform pg_temp.expect(pg_temp.sprung(s[1]) and pg_temp.sprung(s[2]) and pg_temp.sprung(s[4]) and pg_temp.sprung(s[5]), 'a back whose own quote holds its passage did not spring: ' || pg_temp.landed(w));
  perform pg_temp.expect(not pg_temp.sprung(s[3]), 'a back sprang on a passage quoted from another post');
end $$;

-- ---- The quoting post's words are walked once, however many backs ----
do $$
declare
  a uuid := pg_temp.mk('Qo Wa'); b uuid := pg_temp.mk('Qo Wq'); t uuid := tests.thread('Qo walks'); p uuid; words text; before_n bigint; walks bigint[] := '{}'; backed integer; i integer; w uuid;
begin
  foreach backed in array array[1, 5] loop
    words := '';
    for i in 1 .. 5 loop
      p := tests.post(a, t, format('Walked %s %s.', backed, i));
      if i <= backed then perform pg_temp.back(a, p, (array['qoa', 'qob', 'qoc', 'qod', 'qoe'])[i]); end if;
      words := words || pg_temp.q(p);
    end loop;
    before_n := coalesce((select sum(calls) from pg_stat_xact_user_functions where funcname = 'bbcode_walk'), 0);
    w := (pg_temp.reply(b, t, words) ->> 'id')::uuid;
    walks := walks || (coalesce((select sum(calls) from pg_stat_xact_user_functions where funcname = 'bbcode_walk'), 0)::bigint - before_n);
    perform pg_temp.expect((select count(*) from acts where kind = 'spring' and payload ->> 'by' = w::text) = backed, format('%s backs did not all spring', backed));
  end loop;
  perform pg_temp.expect(walks[1] > 0 and walks[1] = walks[2], 'bbcode_walk ran more for more backs (calls for one back, for five): ' || walks::text);
end $$;
