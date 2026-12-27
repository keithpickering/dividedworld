-- You Were Saying? in pieces, Task 1 (docs/plans/2026-12-24-old-voice-pieces-plan.md; boundary supabase/migrations/0640_card_write_pieces.sql): the queue holds the words so
-- far. Under the harness: net.http_post inserts into net.http_request_queue and vault.decrypted_secrets is a plain table. "The secrets" are kayfabb_functions_url =
-- 'https://fn.test' and kayfabb_jobs_key = 'jobs-key'. A file runs as one transaction, so a new one is stood for by clearing kayfabb.writer_kicked and
-- kayfabb.outbox_kicked.
--
-- Not decided by the Spec, so not asserted: what a save of the very same words does to tries; the words of a refusal.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

create temp table cp_fix (label text primary key, id uuid not null);
grant all on cp_fix to public;
create function pg_temp.fix(l text) returns uuid language sql as $$ select id from cp_fix where label = l $$;
do $$
declare
  ann uuid := tests.account('cp-ann'); bob uuid := tests.account('cp-bob'); cat uuid := tests.account('cp-cat'); adm uuid := tests.account('cp-admin');
begin
  insert into admins (account) values (adm);
  insert into settings (key, value) values ('oldVoice', 'true'), ('cardWriteSettleSeconds', '0') on conflict (key) do update set value = excluded.value;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, writes) values ('cp-scribe', 'Cp Scribe', 'salty', 'common', 'cast', '{post}', 8, true);
  insert into cp_fix values ('ann', ann), ('bob', bob), ('cat', cat), ('admin', adm), ('a', tests.character(ann, 'Cp Author')), ('b', tests.character(bob, 'Cp Caster')), ('t', tests.thread('Cp thread'));
end $$;

create function pg_temp.new_transaction() returns void language plpgsql as $$
begin
  perform set_config('kayfabb.writer_kicked', '', true);
  perform set_config('kayfabb.outbox_kicked', '', true);
end $$;
create function pg_temp.secrets(on_ boolean) returns void language plpgsql as $$
begin
  delete from vault.decrypted_secrets where true;
  if on_ then insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key'); end if;
end $$;
-- A clean start: no job, no event, no request, a new transaction.
create function pg_temp.fresh(secrets boolean default true) returns void language plpgsql as $$
begin
  delete from card_writes where true;
  delete from broadcasts_due where true;
  delete from net.http_request_queue where true;
  perform pg_temp.secrets(secrets);
  perform pg_temp.new_transaction();
end $$;
create function pg_temp.kicks(to_function text) returns bigint language sql as $$ select count(*) from net.http_request_queue q where q.url = 'https://fn.test/functions/v1/' || to_function $$;
create function pg_temp.events(of_play uuid) returns bigint language sql as $$ select count(*) from broadcasts_due d where d.event = 'card_text' and d.payload ->> 'play' = of_play::text $$;

create function pg_temp.post(body text) returns uuid language sql as $$ select tests.post(pg_temp.fix('a'), pg_temp.fix('t'), body) $$;
create function pg_temp.play(post uuid, at timestamptz default now()) returns uuid language sql as $$
  select tests.act(pg_temp.fix('b'), 'card', pg_temp.fix('t'), '{"card": "cp-scribe", "reach": "post", "message": "", "config": {}, "tokens": 40}', post, at)
$$;
create function pg_temp.edit(post uuid, body text) returns uuid language sql as $$ select tests.act(pg_temp.fix('a'), 'edit', pg_temp.fix('t'), jsonb_build_object('body', body), post) $$;
create function pg_temp.end_play(p uuid) returns void language plpgsql as $$
begin
  perform set_config('kayfabb.card_end_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload) values (null, 'card_end', pg_temp.fix('t'), p, '{"why": "reversed", "by": "admin"}');
  perform set_config('kayfabb.card_end_writer', '', true);
end $$;
create function pg_temp.w(p uuid) returns card_writes language sql as $$ select c from card_writes c where c.play = p $$;
create function pg_temp.lapse(p uuid) returns void language sql as $$ update card_writes c set claimed_until = clock_timestamp() - interval '1 second' where c.play = p $$;

-- The Edge Function's calls, as the service role makes them.
create function pg_temp.claim(most integer, only_post uuid default null, at_once integer default null) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform tests.become_service();
  if at_once is null then r := claim_card_writes(most, only_post); else r := claim_card_writes(most, only_post, at_once); end if;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.save(p uuid, v uuid, n integer, words text, stops integer default 0, opens boolean default false) returns text language plpgsql as $$
declare r text;
begin
  perform tests.become_service();
  r := save_card_piece(p, v, n, words, stops, opens);
  perform tests.unbecome();
  return r;
end $$;
-- The SQLSTATE a save is refused with, null when it is taken.
create function pg_temp.save_refusal(p uuid, v uuid, n integer, words text) returns text language plpgsql as $$
begin
  perform pg_temp.save(p, v, n, words);
  return null;
exception when others then return sqlstate;
end $$;
create function pg_temp.release(p uuid, v uuid, n integer, wait integer default null) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform tests.become_service();
  if wait is null then r := release_card_write(p, v, n); else r := release_card_write(p, v, n, wait); end if;
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.pass() returns boolean language plpgsql as $$
declare r boolean;
begin
  perform tests.become_service();
  r := pass_card_writes();
  perform tests.unbecome();
  return r;
end $$;
create function pg_temp.finish(p uuid, v uuid, words text) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform finish_card_write(p, v, words, null);
  perform tests.unbecome();
end $$;
create function pg_temp.clear(p uuid, for_version uuid) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform save_effect_state(pg_temp.fix('ann'), pg_temp.fix('a'), p, '{}', true, for_version);
  perform tests.unbecome();
end $$;
create function pg_temp.tails(post uuid) returns jsonb language plpgsql as $$
declare got jsonb;
begin
  perform tests.become(pg_temp.fix('cat'));
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') into got from post_tails(array[post]) r;
  perform tests.unbecome();
  return got;
end $$;

-- ---- A play starts the writer; an edit does not; a missing secret is no error ----
do $$
declare
  p uuid := pg_temp.post('The first words.'); one uuid; two uuid; v uuid; r record;
begin
  perform pg_temp.fresh();
  one := pg_temp.play(p);
  perform pg_temp.expect(pg_temp.kicks('write') = 1, format('a play of a writing card makes one request to the writer, made %s', pg_temp.kicks('write')));
  select q.* into r from net.http_request_queue q where q.url = 'https://fn.test/functions/v1/write';
  perform pg_temp.expect(r.headers ->> 'apikey' = 'jobs-key', format('the kick carries the jobs key in apikey: %s', r.headers));
  perform pg_temp.expect(r.body = '{}'::jsonb, format('the kick has an empty body: %s', r.body));
  -- The kick is held to one a transaction.
  two := pg_temp.play(pg_temp.post('Another post.'));
  perform pg_temp.expect((pg_temp.w(two)).play = two and pg_temp.kicks('write') = 1, format('a second play in the transaction is queued with no second request, made %s', pg_temp.kicks('write')));
  perform pg_temp.new_transaction();
  perform pg_temp.play(pg_temp.post('A third post.'));
  perform pg_temp.expect(pg_temp.kicks('write') = 2, format('a play in a new transaction kicks again, made %s in all', pg_temp.kicks('write')));

  -- An edit of a post with a live writing play, whose job had been finished.
  perform pg_temp.finish(one, p, 'A tail.');
  perform pg_temp.fresh();
  v := pg_temp.edit(p, 'The first words, mended.');
  perform pg_temp.expect((pg_temp.w(one)).version = v, 'an edit queues the job again at the new version');
  perform pg_temp.expect(pg_temp.kicks('write') = 0, format('an edit makes no request to the writer, made %s', pg_temp.kicks('write')));

  perform pg_temp.fresh(false);
  one := pg_temp.play(pg_temp.post('A post without secrets.'));
  perform pg_temp.expect((pg_temp.w(one)).play = one, 'without the secrets the job is queued');
  perform pg_temp.expect((select count(*) from net.http_request_queue) = 0, 'without the secrets no request is made');
end $$;

-- ---- A press that is claimed (act_once_for, 0570) starts the writer once, however often it is sent ----
do $$
declare
  p uuid := pg_temp.post('A post a press is made on.'); bob uuid := pg_temp.fix('bob'); press uuid := gen_random_uuid(); args jsonb; one jsonb; two jsonb;
begin
  perform pg_temp.fresh();
  insert into card_ledger (account, card, kind, price) values (bob, 'cp-scribe', 'bought', 0);
  args := jsonb_build_object('who', bob, 'card', 'cp-scribe', 'through', pg_temp.fix('b'), 'target', p, 'config', '{}'::jsonb, 'price', 0, 'message', '', 'tokens', 40);
  perform tests.become_service();
  one := act_once_for(bob, press, 'd', 'play_card', args);
  perform tests.unbecome();
  perform pg_temp.expect(one -> 'again' = 'false' and (pg_temp.w((one -> 'answer' ->> 'id')::uuid)).post = p, format('the press is played and its job queued: %s', one));
  perform pg_temp.expect(pg_temp.kicks('write') = 1, format('a claimed press makes one request to the writer, made %s', pg_temp.kicks('write')));
  perform pg_temp.new_transaction();
  perform tests.become_service();
  two := act_once_for(bob, press, 'd', 'play_card', args);
  perform tests.unbecome();
  perform pg_temp.expect(two -> 'again' = 'true' and two -> 'answer' = one -> 'answer', format('the press sent again answers as the first did: %s', two));
  perform pg_temp.expect(pg_temp.kicks('write') = 1 and (select count(*) from card_writes c where c.post = p) = 1, format('the press sent again queues no job and makes no request, made %s', pg_temp.kicks('write')));
end $$;

-- ---- A claim ----
do $$
declare
  p uuid := pg_temp.post('Words to claim.'); one uuid; got jsonb; j jsonb; k text; r card_writes; held numeric;
begin
  perform pg_temp.fresh(false);
  one := pg_temp.play(p);
  got := pg_temp.claim(10);
  held := extract(epoch from (pg_temp.w(one)).claimed_until - clock_timestamp());
  r := pg_temp.w(one);
  j := got -> 0;
  perform pg_temp.expect(jsonb_array_length(got) = 1 and j ->> 'play' = one::text, format('the waiting job is claimed: %s', got));
  perform pg_temp.expect(held between 115 and 125, format('a claim holds a job for about two minutes, not %s seconds', held));
  perform pg_temp.expect(r.attempts = 1 and r.tries = 1 and r.sofar is null and r.stops = 0 and not r.opens, format('a first claim leaves the row at its first attempt and try, with no words: %s', to_jsonb(r)));
  foreach k in array array['play', 'version', 'post', 'thread', 'attempts', 'card', 'config', 'tokens', 'author', 'body', 'title', 'before', 'earlier', 'sofar', 'stops', 'opens', 'tries', 'quietMs', 'cleared'] loop
    perform pg_temp.expect(j ? k, format('a job carries %s: %s', k, j));
  end loop;
  perform pg_temp.expect(j -> 'attempts' = '1' and j -> 'tries' = '1' and j -> 'sofar' = 'null' and j -> 'stops' = '0' and j -> 'opens' = 'false' and j -> 'cleared' = 'false', format('a first claim''s job: %s', j));
  perform pg_temp.expect(j ->> 'quietMs' ~ '^\d+$' and (j ->> 'quietMs')::numeric < 1000, format('a first claim''s quietMs is whole milliseconds under 1000: %s', j -> 'quietMs'));
  perform pg_temp.expect(j ->> 'version' = p::text and j ->> 'body' = 'Words to claim.' and j -> 'tokens' = '40', format('the job carries the frame''s inputs as before: %s', j));
end $$;

-- ---- How many are held at once, on the whole board ----
do $$
declare
  one uuid; two uuid; three uuid; four uuid; got jsonb; again jsonb; p4 uuid;
begin
  perform pg_temp.fresh(false);
  one := pg_temp.play(pg_temp.post('One.')); two := pg_temp.play(pg_temp.post('Two.')); three := pg_temp.play(pg_temp.post('Three.'));
  got := pg_temp.claim(10, null, 2);
  perform pg_temp.expect(jsonb_array_length(got) = 2, format('of three jobs a claim with at_once 2 takes two: %s', jsonb_array_length(got)));
  again := pg_temp.claim(10, null, 2);
  perform pg_temp.expect(again = '[]'::jsonb, format('with two held a claim with at_once 2 takes none: %s', again));
  p4 := pg_temp.post('Four.');
  four := pg_temp.play(p4);
  perform pg_temp.expect(pg_temp.claim(10, p4, 2) = '[]'::jsonb, 'the bound counts the jobs held on every post, for a claim of one post too');
  again := pg_temp.claim(10, null, 3);
  perform pg_temp.expect(jsonb_array_length(again) = 1, format('with two held and two waiting a claim with at_once 3 takes one: %s', jsonb_array_length(again)));
  -- A claim that ran out is held no more.
  perform pg_temp.lapse((got -> 0 ->> 'play')::uuid);
  perform pg_temp.expect(jsonb_array_length(pg_temp.claim(10, null, 3)) = 1, 'a claim that ran out no longer counts as held');

  perform pg_temp.fresh(false);
  one := pg_temp.play(pg_temp.post('One.')); two := pg_temp.play(pg_temp.post('Two.')); three := pg_temp.play(pg_temp.post('Three.'));
  got := pg_temp.claim(10, null, 2);
  again := pg_temp.claim(10);
  perform pg_temp.expect(jsonb_array_length(got) = 2 and jsonb_array_length(again) = 1 and not exists (select 1 from jsonb_array_elements(got) e where e ->> 'play' = again -> 0 ->> 'play'),
    format('with no at_once the third is taken while two are held: %s', again));
end $$;

-- ---- A saved piece ----
do $$
declare
  p uuid := pg_temp.post('Words to go on from.'); one uuid; said text; r card_writes; was jsonb; e record; secs numeric; quiet numeric; other uuid; v2 uuid; got jsonb;
begin
  perform pg_temp.fresh(false);
  one := pg_temp.play(p);
  perform pg_temp.claim(10);
  -- Moved back, so that what a save moves is seen.
  update card_writes c set progress_at = clock_timestamp() - interval '4 minutes', claimed_until = clock_timestamp() + interval '20 seconds' where c.play = one;
  said := pg_temp.save(one, p, 1, 'one two', 0, false);
  r := pg_temp.w(one);
  secs := extract(epoch from r.claimed_until - clock_timestamp());
  quiet := extract(epoch from clock_timestamp() - r.progress_at);
  perform pg_temp.expect(said = 'on', format('the claim''s save answers on, not %s', said));
  perform pg_temp.expect(r.sofar = 'one two' and r.tries = 0 and r.attempts = 1 and r.stops = 0 and not r.opens, format('a save keeps the words and counts the tries from 0: %s', to_jsonb(r)));
  perform pg_temp.expect(secs between 115 and 125, format('a save holds the job for about two minutes, not %s seconds', secs));
  perform pg_temp.expect(quiet between -1 and 30, format('a save sets progress_at to now, not %s seconds ago', quiet));
  perform pg_temp.expect(pg_temp.events(one) = 1, format('a save queues one card_text event, queued %s', pg_temp.events(one)));
  select d.* into e from broadcasts_due d where d.event = 'card_text';
  perform pg_temp.expect(e.topic = 'thread:' || pg_temp.fix('t') and e.payload = jsonb_build_object('play', one, 'version', p), format('the event names the play and the version alone, to the thread: %s %s', e.topic, e.payload));
  perform pg_temp.expect(not exists (select 1 from card_texts x where x.play = one), 'a save writes no card_texts row');

  -- Not the claim's, so lost: the row stays and nothing is sent.
  delete from broadcasts_due where true;
  was := to_jsonb(pg_temp.w(one));
  perform pg_temp.expect(pg_temp.save(one, p, 2, 'one two three') = 'lost', 'a save with other attempts is lost');
  perform pg_temp.expect(pg_temp.save(one, gen_random_uuid(), 1, 'one two three') = 'lost', 'a save of another version is lost');
  perform pg_temp.expect(to_jsonb(pg_temp.w(one)) = was and pg_temp.events(one) = 0, 'a lost save changes nothing and sends nothing');
  -- Not the words so far with more after them, so refused.
  perform pg_temp.expect(pg_temp.save_refusal(one, p, 1, 'one') = '22023', 'a save of fewer words is refused with 22023');
  perform pg_temp.expect(pg_temp.save_refusal(one, p, 1, 'two three') = '22023', 'a save of other words is refused with 22023');
  perform pg_temp.expect(to_jsonb(pg_temp.w(one)) = was and pg_temp.events(one) = 0, 'a refused save changes nothing and sends nothing');
  -- The same words again: the stops and the opening are kept and the claim renewed, but it has not grown and there is nothing to read.
  update card_writes c set progress_at = clock_timestamp() - interval '90 seconds', claimed_until = clock_timestamp() + interval '20 seconds' where c.play = one;
  r := pg_temp.w(one);
  said := pg_temp.save(one, p, 1, 'one two', 1, true);
  perform pg_temp.expect(said = 'on', format('a save of the same words again answers on, not %s', said));
  perform pg_temp.expect((pg_temp.w(one)).sofar = 'one two' and (pg_temp.w(one)).stops = 1 and (pg_temp.w(one)).opens, format('a save of the same words keeps its stops and opens: %s', to_jsonb(pg_temp.w(one))));
  secs := extract(epoch from (pg_temp.w(one)).claimed_until - clock_timestamp());
  perform pg_temp.expect(secs between 115 and 125, format('a save of the same words renews the claim, to %s seconds', secs));
  perform pg_temp.expect((pg_temp.w(one)).progress_at = r.progress_at, 'a save of the same words leaves progress_at as it was');
  perform pg_temp.expect(pg_temp.events(one) = 0, 'a save of the same words sends no event');
  -- After the claim ran out.
  perform pg_temp.lapse(one);
  was := to_jsonb(pg_temp.w(one));
  perform pg_temp.expect(pg_temp.save(one, p, 1, 'one two three') = 'lost', 'a save after the claim ran out is lost');
  perform pg_temp.expect(to_jsonb(pg_temp.w(one)) = was and pg_temp.events(one) = 0, 'a save after the claim ran out changes nothing');
  -- For a play an admin ended.
  other := pg_temp.play(pg_temp.post('A post whose card is ended.'));
  perform pg_temp.claim(10, (pg_temp.w(other)).post);
  perform pg_temp.expect(pg_temp.save(other, (pg_temp.w(other)).version, 1, 'one two') = 'on', 'the play is written before it is ended');
  v2 := (pg_temp.w(other)).version;
  perform pg_temp.end_play(other);
  delete from broadcasts_due where true;
  was := to_jsonb(pg_temp.w(other));
  perform pg_temp.expect(pg_temp.save(other, v2, 1, 'one two three') = 'lost', 'a save for a play an admin ended is lost');
  perform pg_temp.expect(to_jsonb(pg_temp.w(other)) is not distinct from was and pg_temp.events(other) = 0, 'a save for a play an admin ended changes nothing');
end $$;

-- ---- The author clears it while it is written ----
do $$
declare
  p uuid := pg_temp.post('Words whose tail is cleared.'); one uuid; got jsonb; said text; v2 uuid;
begin
  perform pg_temp.fresh(false);
  one := pg_temp.play(p);
  perform pg_temp.claim(10);
  perform pg_temp.clear(one, p);
  delete from broadcasts_due where true;
  said := pg_temp.save(one, p, 1, 'one two');
  perform pg_temp.expect(said = 'over', format('a save of a play its author cleared for this version answers over, not %s', said));
  perform pg_temp.expect((pg_temp.w(one)).sofar = 'one two', 'a save that answers over keeps the words');
  perform pg_temp.expect(pg_temp.events(one) = 1, format('a save that answers over sends its event, sent %s', pg_temp.events(one)));
  perform pg_temp.lapse(one);
  got := pg_temp.claim(10);
  perform pg_temp.expect(got -> 0 -> 'cleared' = 'true' and got -> 0 ->> 'sofar' = 'one two', format('a claim says the play is cleared: %s', got));
  -- A clear is for its version alone.
  v2 := pg_temp.edit(p, 'Words mended.');
  got := pg_temp.claim(10);
  perform pg_temp.expect(got -> 0 ->> 'version' = v2::text and got -> 0 -> 'cleared' = 'false', format('a clear of an earlier version is none of this one: %s', got));
  perform pg_temp.expect(pg_temp.save(one, v2, (got -> 0 ->> 'attempts')::integer, 'three') = 'on', 'a save at the new version goes on');
end $$;

-- ---- A claim that runs out: the words stay, and the tries count ----
do $$
declare
  p uuid := pg_temp.post('Words a worker died on.'); q uuid := pg_temp.post('Words nobody writes.'); one uuid; two uuid; got jsonb; i integer; ms numeric;
begin
  perform pg_temp.fresh(false);
  one := pg_temp.play(p);
  perform pg_temp.claim(10);
  perform pg_temp.expect(pg_temp.save(one, p, 1, 'one two', 1, true) = 'on', 'the piece is saved');
  perform pg_temp.lapse(one);
  got := pg_temp.claim(10) -> 0;
  perform pg_temp.expect(got ->> 'sofar' = 'one two' and got -> 'stops' = '1' and got -> 'opens' = 'true' and got -> 'attempts' = '2' and got -> 'tries' = '1', format('the next claim carries the words so far: %s', got));

  two := pg_temp.play(q);
  for i in 1..4 loop
    got := pg_temp.claim(10, q) -> 0;
    perform pg_temp.expect(got -> 'tries' = to_jsonb(i) and got -> 'attempts' = to_jsonb(i), format('claim %s with no save between is try %s: %s', i, i, got));
    perform pg_temp.lapse(two);
  end loop;

  -- How long since it last grew.
  update card_writes c set progress_at = clock_timestamp() - interval '90 seconds' where c.play = one;
  perform pg_temp.lapse(one);
  got := pg_temp.claim(10, p) -> 0;
  ms := (got ->> 'quietMs')::numeric;
  perform pg_temp.expect(ms >= 90000 and ms < 100000 and ms = floor(ms), format('a job last grown 90 seconds ago has a quietMs of about 90000: %s', got -> 'quietMs'));
end $$;

-- ---- A claim given back ----
do $$
declare
  p uuid := pg_temp.post('Words given back.'); q uuid := pg_temp.post('More words given back.'); one uuid; two uuid; was jsonb; got jsonb; secs numeric;
begin
  perform pg_temp.fresh(false);
  one := pg_temp.play(p);
  perform pg_temp.claim(10);
  was := to_jsonb(pg_temp.w(one));
  perform pg_temp.expect(pg_temp.release(one, p, 2) is not distinct from false, 'a release with other attempts is refused');
  perform pg_temp.expect(to_jsonb(pg_temp.w(one)) = was, 'a refused release changes nothing');
  -- With no words yet.
  perform pg_temp.expect(pg_temp.release(one, p, 1), 'the claim''s own release answers true');
  perform pg_temp.expect((pg_temp.w(one)).tries = 0, format('a claim given back takes its own try off, leaving %s', (pg_temp.w(one)).tries));
  got := pg_temp.claim(10) -> 0;
  perform pg_temp.expect(got ->> 'play' = one::text and got -> 'tries' = '1', format('a job given back can be claimed at once: %s', got));
  -- With words saved, which stay.
  perform pg_temp.expect(pg_temp.save(one, p, (got ->> 'attempts')::integer, 'one two', 1, true) = 'on', 'the piece is saved');
  perform pg_temp.expect(pg_temp.release(one, p, (got ->> 'attempts')::integer, 0), 'a release after a save answers true');
  perform pg_temp.expect((pg_temp.w(one)).tries = 0 and (pg_temp.w(one)).sofar = 'one two', format('the words so far stay, and the tries are 0: %s', to_jsonb(pg_temp.w(one))));
  got := pg_temp.claim(10) -> 0;
  perform pg_temp.expect(got ->> 'sofar' = 'one two' and got -> 'stops' = '1' and got -> 'opens' = 'true' and got -> 'tries' = '1', format('the next claim goes on from the words: %s', got));

  -- A claim given back takes its own try off and leaves the one that ran out.
  two := pg_temp.play(pg_temp.post('Words a worker died on and the next gave back.'));
  perform pg_temp.claim(10, (pg_temp.w(two)).post);
  perform pg_temp.lapse(two);
  perform pg_temp.claim(10, (pg_temp.w(two)).post);
  perform pg_temp.expect((pg_temp.w(two)).tries = 2, 'the second claim is the second try');
  perform pg_temp.expect(pg_temp.release(two, (pg_temp.w(two)).version, 2), 'the second claim is given back');
  perform pg_temp.expect((pg_temp.w(two)).tries = 1, format('a release at tries 2 leaves 1, not %s', (pg_temp.w(two)).tries));

  -- With a wait.
  two := pg_temp.play(q);
  perform pg_temp.claim(10, q);
  perform pg_temp.expect(pg_temp.release(two, q, 1, 15), 'a release with a wait answers true');
  secs := extract(epoch from (pg_temp.w(two)).not_before - clock_timestamp());
  perform pg_temp.expect(secs between 10 and 16, format('a release with a wait of 15 is due about 15 seconds on, not %s', secs));
  perform pg_temp.expect(pg_temp.claim(10, q) = '[]'::jsonb, 'a claim before the wait is over takes nothing');
end $$;

-- ---- Handing on ----
do $$
declare
  p uuid := pg_temp.post('Words to hand on.'); one uuid; two uuid; r boolean;
begin
  perform pg_temp.fresh();
  one := pg_temp.play(p, now() - interval '2 minutes');
  delete from net.http_request_queue where true;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r and pg_temp.kicks('write') = 1, format('with a job waiting a pass answers true and makes one request: %s, %s', r, pg_temp.kicks('write')));

  -- With no secrets there is still a job, and nobody to ask.
  perform pg_temp.secrets(false);
  delete from net.http_request_queue where true;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r and (select count(*) from net.http_request_queue) = 0, format('without the secrets a pass answers true and makes no request: %s', r));
  perform pg_temp.secrets(true);

  -- Held; then behind that one on its post.
  perform pg_temp.claim(10);
  delete from net.http_request_queue where true;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r is not distinct from false and pg_temp.kicks('write') = 0, format('with the only job held a pass answers false and makes no request: %s, %s', r, pg_temp.kicks('write')));
  two := pg_temp.play(p, now() - interval '1 minute');
  delete from net.http_request_queue where true;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r is not distinct from false and pg_temp.kicks('write') = 0, format('with a job behind an earlier play''s on its post a pass answers false: %s, %s', r, pg_temp.kicks('write')));
  -- Not yet due, and the later play still behind it.
  update card_writes c set claimed_until = null, not_before = clock_timestamp() + interval '1 minute' where c.play = one;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r is not distinct from false and pg_temp.kicks('write') = 0, format('with a job not yet due a pass answers false: %s, %s', r, pg_temp.kicks('write')));
  -- A claim that ran out can be taken.
  update card_writes c set not_before = clock_timestamp() - interval '1 minute', claimed_until = clock_timestamp() - interval '1 second' where c.play = one;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r and pg_temp.kicks('write') = 1, format('with a claim that ran out a pass answers true: %s, %s', r, pg_temp.kicks('write')));
  -- The only job is of a play an admin ended, which no claim takes.
  perform pg_temp.fresh();
  one := pg_temp.play(pg_temp.post('Words whose only card is ended.'));
  perform pg_temp.end_play(one);
  delete from net.http_request_queue where true;
  perform pg_temp.new_transaction();
  r := pg_temp.pass();
  perform pg_temp.expect(r is not distinct from false and pg_temp.kicks('write') = 0, format('with only an ended play''s job a pass answers false: %s, %s', r, pg_temp.kicks('write')));
  perform pg_temp.expect(pg_temp.claim(10) = '[]'::jsonb, 'a claim takes no job of a play an admin ended');
  -- Nothing at all.
  perform pg_temp.fresh();
  r := pg_temp.pass();
  perform pg_temp.expect(r is not distinct from false and pg_temp.kicks('write') = 0, format('with no job a pass answers false: %s, %s', r, pg_temp.kicks('write')));
end $$;

-- ---- What a page reads, an edit and the finish ----
do $$
declare
  p uuid := pg_temp.post('Words on a page.'); one uuid; got jsonb; v2 uuid; r card_writes;
begin
  perform pg_temp.fresh();
  one := pg_temp.play(p);
  perform pg_temp.claim(10);
  got := pg_temp.tails(p);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 -> 'waiting' = 'true' and got -> 0 -> 'text' = 'null', format('before a piece the row waits with no text: %s', got));
  perform pg_temp.expect(pg_temp.save(one, p, 1, 'one two', 1, true) = 'on', 'the piece is saved');
  got := pg_temp.tails(p);
  perform pg_temp.expect(got = jsonb_build_array(jsonb_build_object('post', p, 'play', one, 'version', p, 'text', 'one two', 'failed', false, 'waiting', true, 'created_at', null)), format('the waiting row holds the words so far: %s', got));

  insert into conduct_decisions (version_act, post, admin, outcome, at) values (p, p, pg_temp.fix('admin'), 'hide', now());
  got := pg_temp.tails(p);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 ->> 'play' = one::text and got -> 0 -> 'waiting' = 'true' and got -> 0 -> 'text' = 'null', format('while the version is hidden its row waits with no text: %s', got));
  insert into conduct_decisions (version_act, post, admin, outcome, at) values (p, p, pg_temp.fix('admin'), 'unhide', now() + interval '1 second');
  perform pg_temp.expect(pg_temp.tails(p) -> 0 ->> 'text' = 'one two', format('an unhide gives the words back: %s', pg_temp.tails(p)));

  -- An edit starts it over. The tries are put up first, so that the edit is seen to put them back.
  update card_writes c set tries = 2 where c.play = one;
  v2 := pg_temp.edit(p, 'Words on a page, mended.');
  r := pg_temp.w(one);
  perform pg_temp.expect(r.version = v2 and r.sofar is null and r.stops = 0 and not r.opens and r.tries = 0 and r.progress_at is null, format('an edit starts the job over: %s', to_jsonb(r)));
  got := pg_temp.tails(p);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 ->> 'version' = v2::text and got -> 0 -> 'waiting' = 'true' and got -> 0 -> 'text' = 'null', format('after an edit the row waits at the new version with no text: %s', got));

  -- The finish.
  got := pg_temp.claim(10) -> 0;
  perform pg_temp.expect(pg_temp.save(one, v2, (got ->> 'attempts')::integer, 'three four') = 'on', 'a piece is saved at the new version');
  delete from broadcasts_due where true;
  delete from net.http_request_queue where true;
  perform pg_temp.new_transaction();
  perform pg_temp.finish(one, v2, 'three four five');
  perform pg_temp.expect((select count(*) from card_texts x where x.play = one) = 1 and exists (select 1 from card_texts x where x.play = one and x.version = v2 and x.text = 'three four five'), 'a finish writes one text');
  perform pg_temp.expect(not exists (select 1 from card_writes c where c.play = one), 'a finished job is gone');
  perform pg_temp.expect(pg_temp.events(one) = 1, format('a finish queues its card_text event, queued %s', pg_temp.events(one)));
  perform pg_temp.expect(pg_temp.kicks('outbox') = 1, format('a finish makes one request to the outbox, made %s', pg_temp.kicks('outbox')));
  got := pg_temp.tails(p);
  perform pg_temp.expect(jsonb_array_length(got) = 1 and got -> 0 ->> 'text' = 'three four five' and got -> 0 -> 'waiting' = 'false', format('the finished row is the one row: %s', got));
end $$;

-- ---- Grants ----
do $$
declare
  n text; who text; f record; found_ integer;
begin
  foreach n in array array['claim_card_writes', 'renew_card_write', 'save_card_piece', 'release_card_write', 'pass_card_writes', 'kick_writer'] loop
    found_ := 0;
    for f in select p.oid, p.oid::regprocedure as sig from pg_proc p where p.proname = n and p.pronamespace = 'public'::regnamespace loop
      found_ := found_ + 1;
      foreach who in array array['anon', 'authenticated'] loop
        perform pg_temp.expect(not has_function_privilege(who, f.oid, 'execute'), format('%s may execute %s', who, f.sig));
      end loop;
      perform pg_temp.expect(has_function_privilege('service_role', f.oid, 'execute') = (n <> 'kick_writer'), format('service_role''s right to execute %s is wrong', f.sig));
    end loop;
    perform pg_temp.expect(found_ = 1, format('there is one function %s, found %s', n, found_));
  end loop;
end $$;
