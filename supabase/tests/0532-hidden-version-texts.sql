-- A writing card's text for a version an admin has hidden is held back from every read that gives it out, and comes back when the version is unhidden
-- (supabase/migrations/0532_hidden_version_texts.sql; issue #2515). The text can repeat the hidden words, since it continues them.
--
-- The readers are post_tails (players), post_extras through extras_ids and extras_layers, digest_plays (the models) and claim_card_writes (the model that writes the next
-- text). Each is read before the hide, while the version is hidden and after it is unhidden. The last block holds the list itself: a new function that reads card_texts is red here until it is added.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create temp table hv_fix (label text primary key, id uuid not null);
grant all on hv_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from hv_fix where label = l $$;

do $$
declare
  ann uuid := tests.account('hv-ann'); bob uuid := tests.account('hv-bob'); adm uuid := tests.account('hv-admin');
begin
  insert into admins (account) values (adm);
  insert into settings (key, value) values ('cardWriteSettleSeconds', '0') on conflict (key) do update set value = excluded.value;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, writes) values ('hv-scribe', 'Hv Scribe', 'salty', 'common', 'cast', '{post}', 8, true);
  insert into hv_fix values ('ann', ann), ('bob', bob), ('admin', adm), ('a', tests.character(ann, 'Hv Ann')), ('b', tests.character(bob, 'Hv Bob')), ('t', tests.thread('Hv thread'));
end $$;

create function pg_temp.play(post uuid, at timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), '{"card": "hv-scribe", "reach": "post", "message": "", "config": {}, "tokens": 40}', post, at)
$$;
create function pg_temp.edit(post uuid, body text, at timestamptz) returns uuid language sql as $$
  select tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), jsonb_build_object('body', body), post, at)
$$;
create function pg_temp.decide(version uuid, outcome text, at timestamptz) returns void language sql as $$
  insert into conduct_decisions (version_act, post, admin, outcome, at) values (version, version, pg_temp.fix('admin'), outcome, at)
$$;
create function pg_temp.finish(p uuid, v uuid, t text, f text default null) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform finish_card_write(p, v, t, f, null);
  perform tests.unbecome();
end $$;
create function pg_temp.tails(who text, post uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(pg_temp.fix(who));
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') into got from post_tails(array[post]) r;
  perform tests.unbecome();
  return got;
end $$;
create function pg_temp.tail(got jsonb, p uuid, v uuid) returns jsonb language sql as $$ select e from jsonb_array_elements(got) e where e ->> 'play' = p::text and e ->> 'version' = v::text $$;
create function pg_temp.extras_text(post uuid, p uuid) returns text language plpgsql as $$
declare got jsonb;
begin
  perform tests.become_service();
  got := post_extras(array[post]) -> 0;
  perform tests.unbecome();
  if not exists (select 1 from jsonb_array_elements(got -> 'plays') e where e ->> 'play' = p::text) then raise exception 'post_extras has no such play: %', got; end if;
  return (select e ->> 'text' from jsonb_array_elements(got -> 'plays') e where e ->> 'play' = p::text);
end $$;
create function pg_temp.digest_text(p uuid) returns text language plpgsql as $$
declare n integer; got text;
begin
  select count(*), max(d.words) into n, got from digest_plays('2030-01-01', '2030-02-01', 1000) d where d.play = p;
  if n <> 1 then raise exception 'digest_plays gives the play % times', n; end if;
  return got;
end $$;
create function pg_temp.layer_text(via text, id uuid, p uuid) returns text language plpgsql as $$
declare n integer; got text;
begin
  select count(*), max(l.text) into n, got from extras_layers(via, id) l where l.layer = p;
  if n <> 1 then raise exception 'extras_layers (%) gives the play % times', via, n; end if;
  return got;
end $$;

-- What each reader gives for a play, in one row, so a case is one comparison.
create function pg_temp.reads(post uuid, p uuid, spin uuid) returns jsonb language sql as $$
  select jsonb_build_object('extras', pg_temp.extras_text(post, p), 'digest', pg_temp.digest_text(p), 'play', pg_temp.layer_text('play', p, p), 'spin', pg_temp.layer_text('spin', spin, p))
$$;
create function pg_temp.all_read(t text) returns jsonb language sql as $$ select jsonb_build_object('extras', t, 'digest', t, 'play', t, 'spin', t) $$;

-- ---- The issue's case: V1 and V2 have a text, V2 is hidden until edited, V3 shows and has none yet ----
do $$
declare
  base timestamptz := '2030-01-05T00:00:00Z';
  p uuid := tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'First words.', base);
  one uuid := pg_temp.play(p, base + interval '1 minute');    -- a text for V1 and one for V2
  two uuid := pg_temp.play(p, base + interval '2 minutes');   -- a text for V2 alone
  three uuid := pg_temp.play(p, base + interval '3 minutes'); -- a failure for V2, after a text for V1
  sp uuid; v2 uuid; v3 uuid; before jsonb; held jsonb; job jsonb; who text; n integer;
begin
  perform pg_temp.finish(one, p, 'one on the first');
  perform pg_temp.finish(three, p, 'three on the first');
  v2 := pg_temp.edit(p, 'The secretword.', base + interval '10 minutes');
  perform pg_temp.finish(one, v2, 'one on the secretword');
  perform pg_temp.finish(two, v2, 'two on the secretword');
  perform pg_temp.finish(three, v2, null, 'nonEmpty');
  -- A thread spun from the post, whose kept moment holds the three plays.
  sp := tests.act(pg_temp.fix('b'), 'spin', tests.thread('Hv spun'), '{"body": ""}', p, base + interval '11 minutes');
  insert into spin_moments (spin, post_version) values (sp, v2) on conflict do nothing;
  insert into spin_moment_layers (spin, layer) values (sp, one), (sp, two), (sp, three) on conflict do nothing;

  -- V2 showing: every reader gives its text.
  before := pg_temp.tails('bob', p);
  perform pg_temp.expect(pg_temp.tail(before, one, v2) ->> 'text' = 'one on the secretword', format('the text of a shown version is given: %s', before));
  perform pg_temp.expect(pg_temp.reads(p, one, sp) = pg_temp.all_read('one on the secretword'), format('every model read gives the shown version''s text: %s', pg_temp.reads(p, one, sp)));

  perform pg_temp.decide(v2, 'hideUntilEdited', base + interval '20 minutes');

  -- The hidden version is the post's current one. Its text is null and nothing else of any row changes, so the page still knows which version the post is at; the failure stays a failure; every caller is answered alike.
  held := pg_temp.tails('bob', p);
  perform pg_temp.expect(held = (select jsonb_agg(case when e ->> 'version' = v2::text then e || '{"text": null}' else e end order by o) from jsonb_array_elements(before) with ordinality x(e, o)),
    format('post_tails holds back the texts of the hidden version and changes nothing else: before %s, held %s', before, held));
  perform pg_temp.expect((pg_temp.tail(held, three, v2) ->> 'failed')::boolean and not (pg_temp.tail(held, one, v2) ->> 'failed')::boolean and not (pg_temp.tail(held, one, v2) ->> 'waiting')::boolean, format('a held text is neither a failure nor a wait: %s', held));
  foreach who in array array['ann', 'admin'] loop
    perform pg_temp.expect(pg_temp.tails(who, p) = held, format('post_tails answers %s as it answers anyone', who));
  end loop;

  v3 := pg_temp.edit(p, 'Third words.', base + interval '30 minutes');
  perform pg_temp.expect(not version_hidden(v3) and version_hidden(v2), 'the case is not the issue''s: V3 should show and V2 be hidden');

  -- V3 shows with no text yet: the fallback is the latest text of a version that shows, or none.
  held := pg_temp.tails('bob', p);
  perform pg_temp.expect(held::text not like '%secretword%', format('post_tails gives a player the text of a hidden version: %s', held));
  perform pg_temp.expect(pg_temp.tail(held, one, p) ->> 'text' = 'one on the first' and (pg_temp.tail(held, one, v3) ->> 'waiting')::boolean, format('the other versions'' rows are as they were: %s', held));
  perform pg_temp.expect(pg_temp.extras_text(p, one) = 'one on the first', format('post_extras falls back past the hidden version: %s', pg_temp.extras_text(p, one)));
  perform pg_temp.expect(pg_temp.extras_text(p, two) is null, format('post_extras gives no words where the only text is held: %s', pg_temp.extras_text(p, two)));
  perform pg_temp.expect(pg_temp.digest_text(one) = 'one on the first', format('digest_plays falls back past the hidden version: %s', pg_temp.digest_text(one)));
  perform pg_temp.expect(pg_temp.digest_text(two) is null, format('digest_plays gives no words where the only text is held: %s', pg_temp.digest_text(two)));
  perform pg_temp.expect(pg_temp.layer_text('play', one, one) = 'one on the first', format('extras_layers of a play falls back past the hidden version: %s', pg_temp.layer_text('play', one, one)));
  perform pg_temp.expect(pg_temp.layer_text('play', two, two) is null, format('extras_layers of a play gives no held words: %s', pg_temp.layer_text('play', two, two)));
  perform pg_temp.expect(pg_temp.layer_text('spin', sp, one) = 'one on the first' and pg_temp.layer_text('spin', sp, two) is null, 'extras_layers of a spun moment gives held words');

  -- The writer: the third play's job is handed the texts of the plays before it.
  delete from card_writes w where w.post = p and w.play <> three;
  perform tests.become_service();
  job := claim_card_writes(5, p) -> 0;
  perform tests.unbecome();
  perform pg_temp.expect(job ->> 'play' = three::text and job ->> 'version' = v3::text, format('the claim is not the third play''s: %s', job));
  perform pg_temp.expect(job -> 'earlier' = jsonb_build_array(jsonb_build_object('play', one, 'text', 'one on the first')), format('claim_card_writes hands the writer the text of a hidden version: %s', job -> 'earlier'));

  -- The text itself is kept, and an unhide brings it back everywhere.
  select count(*) into n from card_texts x where x.version = v2 and x.text like '%secretword%';
  perform pg_temp.expect(n = 2, 'a held text is still stored');
  perform pg_temp.decide(v2, 'unhide', base + interval '40 minutes');
  held := pg_temp.tails('bob', p);
  perform pg_temp.expect(pg_temp.tail(held, one, v2) = pg_temp.tail(before, one, v2) and pg_temp.tail(held, two, v2) = pg_temp.tail(before, two, v2), format('an unhide gives the rows back as they were: %s', held));
  perform pg_temp.expect(pg_temp.reads(p, one, sp) = pg_temp.all_read('one on the secretword') and pg_temp.reads(p, two, sp) = pg_temp.all_read('two on the secretword'), format('an unhide gives the models the texts back: %s', pg_temp.reads(p, one, sp)));
  update card_writes set claimed_until = null where post = p;
  perform tests.become_service();
  job := claim_card_writes(5, p) -> 0;
  perform tests.unbecome();
  perform pg_temp.expect(job -> 'earlier' -> 0 ->> 'text' = 'one on the secretword' and job -> 'earlier' -> 1 ->> 'text' = 'two on the secretword', format('an unhide gives the writer the texts back: %s', job -> 'earlier'));
end $$;

-- ---- A text for the writer's own version is held too, and so is one that lands while its version is hidden: the event names the play and the version alone ----
do $$
declare
  base timestamptz := '2030-01-06T00:00:00Z';
  p uuid := tests.post(pg_temp.fix('a'), pg_temp.fix('t'), 'The secretword.', base);
  one uuid := pg_temp.play(p, base + interval '1 minute');
  two uuid := pg_temp.play(p, base + interval '2 minutes');
  job jsonb; sent jsonb; got jsonb;
begin
  perform pg_temp.decide(p, 'hide', base + interval '3 minutes');
  perform pg_temp.finish(one, p, 'one on the secretword');
  select b.payload into sent from broadcasts_due b where b.event = 'card_text' and b.payload ->> 'play' = one::text;
  perform pg_temp.expect(sent = jsonb_build_object('play', one, 'version', p), format('the event names the play and the version alone: %s', sent));
  got := pg_temp.tails('bob', p);
  perform pg_temp.expect(pg_temp.tail(got, one, p) -> 'text' = 'null'::jsonb, format('a text that lands while its version is hidden is held: %s', got));
  perform tests.become_service();
  job := claim_card_writes(5, p) -> 0;
  perform tests.unbecome();
  perform pg_temp.expect(job ->> 'play' = two::text and job -> 'earlier' = '[]'::jsonb, format('the writer of a hidden version is handed no earlier text of it: %s', job));
end $$;

-- ---- The list of readers: a function or a view that names card_texts is one of these, so a new one is asked whether it holds a hidden version's text back ----
do $$
declare
  got text[];
  -- Give a text out, and hold it back while its version is hidden.
  gives text[] := array['claim_card_writes', 'digest_plays', 'extras_ids', 'extras_layers', 'post_tails'];
  -- Write a text, or read only whether there is one.
  others text[] := array['finish_card_write', 'landed_refs', 'landed_refs_between', 'landed_rows', 'log_keys', 'my_posts_written_on', 'refund_card_write'];
  missing text;
begin
  select array_agg(n order by n) into got from (
    select p.proname::text as n from pg_proc p where p.pronamespace = 'public'::regnamespace and coalesce(p.prosrc, '') || coalesce(pg_get_function_sqlbody(p.oid), '') ~ 'card_texts'
    union select v.viewname::text from pg_views v where v.schemaname = 'public' and v.definition ~ 'card_texts') x;
  perform pg_temp.expect(got = (select array_agg(n order by n) from unnest(gives || others) n), format('the readers of card_texts are not the ones this file holds: %s', got));
  select n into missing from unnest(gives) n where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = n and p.prosrc ~ 'version_hidden') limit 1;
  perform pg_temp.expect(missing is null, format('%s gives out a text and never asks version_hidden', missing));
end $$;
