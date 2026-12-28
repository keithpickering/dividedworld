-- A reply waits on every staff character it quotes (supabase/migrations/0694_quotes_wait.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 4), beside its acceptance file: each persona's own answers and attempts
-- in all four reads and both writes, the persona's spin, what waits on nobody, the columns pool_answered.staff and post_quotes.at, the presence box, the cap, and the plan of the waiting read on a busy instance.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception '%', what; end if; end $$;
create function pg_temp.refused(stmt text) returns text language plpgsql as $$
begin execute stmt; return null; exception when others then return sqlstate || ' ' || sqlerrm; end $$;
create function pg_temp.q(of_act uuid) returns text language sql as $$
  select format('[quote=%s]%s[/quote]', a.id, a.payload ->> 'body') from acts a where a.id = of_act
$$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'utc')::date $$;
create function pg_temp.persona(k text, name text) returns uuid language sql as $$
  insert into characters (name, staff, staff_kind, debuted_at) values (name, k, 'persona', now()) returning id
$$;
create function pg_temp.session(k text) returns bigint language sql as $$ select id from staff_sessions where staff = k and day = pg_temp.today() $$;
create function pg_temp.open_sessions(keys text[]) returns void language plpgsql as $$
begin
  perform tests.become_service();
  perform write_sessions(pg_temp.today(), (select jsonb_agg(jsonb_build_object('staff', k, 'start', 0, 'end', 1440)) from unnest(keys) k));
  perform tests.unbecome();
end $$;
-- A persona's post dated an hour ago, as a quote is compared with the words as they stood when the quoting post was written.
create function pg_temp.bot(k text, in_thread uuid, body text) returns uuid language plpgsql as $$
declare made jsonb;
begin
  perform set_config('kayfabb.staff_act_at', (now() - interval '1 hour')::text, true);
  made := write_staff_act(k, 'post', in_thread, null, jsonb_build_object('body', body));
  perform set_config('kayfabb.staff_act_at', '', true);
  return (made ->> 'id')::uuid;
end $$;
create function pg_temp.reply(through uuid, in_thread uuid, body text, quoting uuid default null) returns uuid language plpgsql as $$
declare r jsonb;
begin
  perform tests.become((select owner from characters where id = through));
  r := post(in_thread, through, body, quoting);
  perform tests.unbecome();
  return (r ->> 'id')::uuid;
end $$;
-- Where a persona finds the reply waiting: the number of times each read lists it.
create function pg_temp.seen(r uuid, k text) returns text language sql as $$
  with x as (select a.thread, t.board from acts a join threads t on t.id = a.thread where a.id = r), since as (select now() - interval '2 days' as s)
  select format('rows=%s thread=%s board=%s all=%s',
    (select count(*) from pool_waiting_rows(array[k], s) w where w.act = r),
    (select count(*) from x, pool_waiting_in_thread(x.thread, array[k], s) w where w.act = r),
    (select count(*) from x, pool_waiting_in_board(x.board, array[k], s) w where w.act = r),
    (select count(*) from jsonb_array_elements(pool_waiting(array[k], s)) e, jsonb_array_elements(e -> 'replies') y where y ->> 'act' = r::text))
  from since
$$;
create function pg_temp.waits(r uuid, k text) returns boolean language sql as $$ select pg_temp.seen(r, k) = 'rows=1 thread=1 board=1 all=1' $$;
create function pg_temp.none(r uuid, k text) returns boolean language sql as $$ select pg_temp.seen(r, k) = 'rows=0 thread=0 board=0 all=0' $$;
create function pg_temp.turn(k text, r uuid) returns text language plpgsql as $$
declare said text;
begin
  perform tests.become_service();
  said := pg_temp.refused(format('select write_staff_turn(%L, %L, %L, %L, %L::uuid[], %L, 0)', k, pg_temp.session(k), (select thread from acts where id = r), r, array[r], 'Answering.'));
  perform tests.unbecome();
  return said;
end $$;
create function pg_temp.attempt(k text, r uuid, outcome text) returns text language plpgsql as $$
declare said text;
begin
  perform tests.become_service();
  said := pg_temp.refused(format('select record_turn_attempt(%L, %L, %L, %L::uuid[], %L, true, 0)', k, pg_temp.session(k), (select thread from acts where id = r), array[r], outcome));
  perform tests.unbecome();
  return said;
end $$;
create function pg_temp.counts() returns text language sql as $$
  select format('%s %s %s', (select count(*) from acts), (select count(*) from pool_turns), (select count(*) from pool_answered))
$$;

-- ---- Answers and attempts are the persona's own, in every read ----
do $$
declare
  a uuid := tests.character(tests.account('qz-ann'), 'Qz Ann');
  t uuid := tests.thread('Qz own'); one uuid; uno uuid; two uuid; r uuid; before_ text; said text;
begin
  perform pg_temp.persona('qz-one', 'Qz One'); perform pg_temp.persona('qz-two', 'Qz Two');
  one := pg_temp.bot('qz-one', t, 'One speaks.'); uno := pg_temp.bot('qz-one', t, 'One speaks again.'); two := pg_temp.bot('qz-two', t, 'Two speaks.');
  perform pg_temp.open_sessions(array['qz-one', 'qz-two']);

  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(two) || ' answered', one);
  perform pg_temp.expect(pg_temp.waits(r, 'qz-one') and pg_temp.waits(r, 'qz-two'), 'a reply quoting two personas does not wait on both: ' || pg_temp.seen(r, 'qz-one') || ' / ' || pg_temp.seen(r, 'qz-two'));
  said := pg_temp.turn('qz-one', r);
  perform pg_temp.expect(said is null, 'the first turn was refused: ' || said);
  perform pg_temp.expect(pg_temp.none(r, 'qz-one') and pg_temp.waits(r, 'qz-two'), 'after one answered: ' || pg_temp.seen(r, 'qz-one') || ' / ' || pg_temp.seen(r, 'qz-two'));

  -- A refusal is the persona's own, and a failed attempt leaves the reply waiting.
  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(two) || ' refused', one);
  perform pg_temp.expect(pg_temp.attempt('qz-one', r, 'failed') is null and pg_temp.waits(r, 'qz-one'), 'a failed attempt gave up on the reply: ' || pg_temp.seen(r, 'qz-one'));
  said := pg_temp.attempt('qz-one', r, 'refused');
  perform pg_temp.expect(said is null and pg_temp.none(r, 'qz-one') and pg_temp.waits(r, 'qz-two'), 'after one persona''s refusal: ' || coalesce(said, '') || pg_temp.seen(r, 'qz-one') || ' / ' || pg_temp.seen(r, 'qz-two'));

  -- One rejection by each of two personas is two for neither.
  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(two) || ' rejected', one);
  said := coalesce(pg_temp.attempt('qz-one', r, 'rejected'), '') || coalesce(pg_temp.attempt('qz-two', r, 'rejected'), '');
  perform pg_temp.expect(said = '' and pg_temp.waits(r, 'qz-one') and pg_temp.waits(r, 'qz-two'), 'one rejection by each gave up on the reply: ' || said || pg_temp.seen(r, 'qz-one') || ' / ' || pg_temp.seen(r, 'qz-two'));
  said := pg_temp.attempt('qz-one', r, 'rejected');
  perform pg_temp.expect(said is null and pg_temp.none(r, 'qz-one') and pg_temp.waits(r, 'qz-two'), 'two rejections by one persona: ' || coalesce(said, '') || pg_temp.seen(r, 'qz-one') || ' / ' || pg_temp.seen(r, 'qz-two'));

  -- Two posts of one persona quoted: waiting once, taken by an attempt and by a turn, and answered once. Each rows function lists one row for each quoted post (the presence box only asks whether any is there).
  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(uno) || ' both', one);
  perform pg_temp.expect(pg_temp.seen(r, 'qz-one') = 'rows=2 thread=2 board=2 all=1', 'two posts of one persona: ' || pg_temp.seen(r, 'qz-one'));
  said := pg_temp.attempt('qz-one', r, 'failed');
  perform pg_temp.expect(said is null, 'an attempt on a reply quoting two posts of one persona was refused: ' || said);
  said := pg_temp.turn('qz-one', r);
  perform pg_temp.expect(said is null, 'a turn on a reply quoting two posts of one persona was refused: ' || said);
  before_ := pg_temp.counts();
  said := pg_temp.turn('qz-one', r);
  perform pg_temp.expect(said ~ 'a reply is answered once' and pg_temp.counts() = before_, 'the same persona answered again: ' || coalesce(said, 'written') || ' ' || before_ || ' / ' || pg_temp.counts());
end $$;

-- ---- What waits, and what waits on nobody ----
do $$
declare
  a uuid := tests.character(tests.account('qz2-ann'), 'Qz Ann Two');
  bob uuid := tests.account('qz2-bob'); b uuid := tests.character(bob, 'Qz Bob Two');
  t uuid := tests.thread('Qz what'); t2 uuid := tests.thread('Qz elsewhere'); spun uuid := tests.thread('Qz spun');
  three uuid; boss uuid; one uuid; two uuid; theirs uuid; spin_ uuid; r uuid; vplay uuid; sset uuid;
begin
  boss := pg_temp.persona('qz-three', 'Qz Three'); perform pg_temp.persona('qz-four', 'Qz Four');
  one := pg_temp.bot('qz-three', t, 'Three speaks.'); two := pg_temp.bot('qz-four', t, 'Four speaks.');
  insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts, veil, stack) values ('qzveil', 'Qz Veil', 'salty', 'rare', 'cast', '{post}', interval '3 days', 'author', 1) on conflict (key) do nothing;

  -- The persona's own spin (its thread's opening post) is its post.
  perform set_config('kayfabb.staff_writer', 'on', true);
  spin_ := tests.act(boss, 'spin', spun, '{"title": "T", "body": "Three spins."}', one, now() - interval '1 hour');
  perform set_config('kayfabb.staff_writer', '', true);
  r := pg_temp.reply(a, spun, pg_temp.q(spin_) || ' spun back');
  perform pg_temp.expect(pg_temp.waits(r, 'qz-three'), 'a quote of a persona''s spin does not wait: ' || pg_temp.seen(r, 'qz-three'));
  -- A player's own spin is not a reply, whatever it quotes.
  r := tests.act(a, 'spin', spun, jsonb_build_object('title', 'T', 'body', pg_temp.q(spin_) || ' spun again'), spin_, now());
  perform pg_temp.expect(exists (select 1 from post_quotes where act = r and quoted = spin_), 'the world: the player''s spin quotes nothing');
  perform pg_temp.expect(pg_temp.none(r, 'qz-three'), 'a player''s spin waits: ' || pg_temp.seen(r, 'qz-three'));

  -- A persona's own post is looked at while it is no older than priorityDays (28 where the instance sets none) before the wait's start: a quote of an older one waits on nobody.
  perform set_config('kayfabb.staff_writer', 'on', true);
  one := tests.act(boss, 'post', t, '{"body": "Twenty-nine days old."}', null, now() - interval '29 days');
  two := tests.act(boss, 'post', t, '{"body": "Thirty-one days old."}', null, now() - interval '31 days');
  perform set_config('kayfabb.staff_writer', '', true);
  r := pg_temp.reply(a, t, pg_temp.q(one) || ' still going');
  perform pg_temp.expect(pg_temp.waits(r, 'qz-three'), 'a quote of a persona''s post of 29 days ago does not wait: ' || pg_temp.seen(r, 'qz-three'));
  r := pg_temp.reply(a, t, pg_temp.q(two) || ' dug up');
  perform pg_temp.expect(exists (select 1 from post_quotes where act = r and quoted = two), 'the world: the post does not quote the old one');
  perform pg_temp.expect(pg_temp.none(r, 'qz-three'), 'a quote of a persona''s post of 31 days ago waits: ' || pg_temp.seen(r, 'qz-three'));
  select id into one from acts where character = boss and payload ->> 'body' = 'Three speaks.'; select id into two from acts where payload ->> 'body' = 'Four speaks.' and thread = t;

  -- A target its words do not quote is its first quote (0689).
  theirs := tests.act(a, 'post', t, '{"body": "Targeted."}', two);
  perform pg_temp.expect(pg_temp.waits(theirs, 'qz-four') and pg_temp.none(theirs, 'qz-three'), 'an unquoted target: ' || pg_temp.seen(theirs, 'qz-four'));

  -- Another thread.
  r := pg_temp.reply(a, t2, pg_temp.q(one) || ' from over here');
  perform pg_temp.expect(pg_temp.none(r, 'qz-three'), 'a quote from another thread waits: ' || pg_temp.seen(r, 'qz-three'));

  -- A reply under a live author veil waits on nobody.
  r := pg_temp.reply(b, t, pg_temp.q(one) || pg_temp.q(two) || ' veiled me');
  vplay := tests.act(a, 'card', t, '{"card": "qzveil", "reach": "post"}', r);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (vplay, r, 'author', b, bob, now() + interval '1 day', 'post');
  perform pg_temp.expect(pg_temp.none(r, 'qz-three') and pg_temp.none(r, 'qz-four'), 'a veiled reply waits: ' || pg_temp.seen(r, 'qz-three'));

  -- A quote of a persona's post under a live author veil does not wait on that persona, and does on the other.
  three := pg_temp.bot('qz-three', t, 'Three, soon veiled.');
  r := pg_temp.reply(a, t, pg_temp.q(three) || pg_temp.q(two) || ' one of you is masked');
  vplay := tests.act(a, 'card', t, '{"card": "qzveil", "reach": "post"}', three);
  insert into post_veils (play, post, veil, author, caster_account, ends_at, post_kind) values (vplay, three, 'author', boss, bob, now() + interval '1 day', 'post');
  perform pg_temp.expect(pg_temp.none(r, 'qz-three') and pg_temp.waits(r, 'qz-four'), 'a quote of a veiled persona post: ' || pg_temp.seen(r, 'qz-three') || ' / ' || pg_temp.seen(r, 'qz-four'));

  -- A persona locked out of the thread does not wait; the other quoted still does.
  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(two) || ' lockout');
  perform set_config('kayfabb.staff_writer', 'on', true);
  sset := tests.act(boss, 'set', t, '{}', one);
  perform tests.act(boss, 'spring', t, jsonb_build_object('card', 'qzback', 'trigger', 'cast', 'did', 'lockedOut', 'set', sset::text, 'locks', boss::text, 'until', (now() + interval '1 day')::text), one);
  perform set_config('kayfabb.staff_writer', '', true);
  perform pg_temp.expect(pg_temp.none(r, 'qz-three') and pg_temp.waits(r, 'qz-four'), 'a locked-out persona: ' || pg_temp.seen(r, 'qz-three') || ' / ' || pg_temp.seen(r, 'qz-four'));
end $$;

-- ---- pool_answered: the persona is the turn's, the key is (reply, staff), and no row is changed ----
do $$
declare
  a uuid := tests.character(tests.account('qz3-ann'), 'Qz Ann Three');
  t uuid := tests.thread('Qz answered'); one uuid; two uuid; r uuid; r2 uuid; turn_one bigint; turn_two bigint; said text; role_ text;
begin
  perform pg_temp.persona('qz-five', 'Qz Five'); perform pg_temp.persona('qz-six', 'Qz Six');
  one := pg_temp.bot('qz-five', t, 'Five speaks.'); two := pg_temp.bot('qz-six', t, 'Six speaks.');
  perform pg_temp.open_sessions(array['qz-five', 'qz-six']);
  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(two) || ' hi');
  r2 := pg_temp.reply(a, t, pg_temp.q(one) || ' again');
  perform pg_temp.expect(pg_temp.turn('qz-five', r) is null and pg_temp.turn('qz-six', r) is null, 'two personas could not both answer');
  select id into turn_one from pool_turns where staff = 'qz-five';
  select id into turn_two from pool_turns where staff = 'qz-six';
  perform pg_temp.expect((select string_agg(p.staff, ',' order by p.staff) from pool_answered p where p.reply = r) = 'qz-five,qz-six', 'the answers'' personas');
  -- A write that names only the reply and the turn, as an old write_staff_turn does, and one that names the wrong persona.
  insert into pool_answered (reply, turn) values (r2, turn_one);
  perform pg_temp.expect((select p.staff from pool_answered p where p.reply = r2) = 'qz-five', 'an answer without a persona did not take its turn''s');
  insert into pool_answered (reply, turn, staff) values (one, turn_two, 'qz-five');
  perform pg_temp.expect((select p.staff from pool_answered p where p.reply = one) = 'qz-six', 'an answer naming another persona kept it');
  -- No turn, no persona: whatever it names.
  said := pg_temp.refused(format('insert into pool_answered (reply, turn, staff) values (%L, -1, %L)', two, 'qz-five'));
  perform pg_temp.expect(said ~ '^23502', 'an answer of no turn was taken: ' || coalesce(said, 'taken'));
  said := pg_temp.refused(format('insert into pool_answered (reply, turn) values (%L, %s)', r, turn_one));
  perform pg_temp.expect(said ~ '^23505', 'one persona answered a reply twice: ' || coalesce(said, 'taken'));
  foreach role_ in array array['origin', 'replica'] loop
    perform set_config('session_replication_role', role_, true);
    said := pg_temp.refused('update pool_answered set staff = staff where true');
    perform pg_temp.expect(said ~ '^P0001', 'pool_answered was updated (' || role_ || '): ' || coalesce(said, 'taken'));
    said := pg_temp.refused('delete from pool_answered where true');
    perform pg_temp.expect(said ~ '^P0001', 'pool_answered was deleted from (' || role_ || '): ' || coalesce(said, 'taken'));
    said := pg_temp.refused('truncate pool_answered');
    perform pg_temp.expect(said ~ '^P0001', 'pool_answered was truncated (' || role_ || '): ' || coalesce(said, 'taken'));
    perform set_config('session_replication_role', 'origin', true);
  end loop;
end $$;

-- ---- post_quotes.at is the quoting Act's own time ----
do $$
declare
  a uuid := tests.character(tests.account('qz6-ann'), 'Qz Ann Six');
  t uuid := tests.thread('Qz at'); spun uuid := tests.thread('Qz at spun'); one uuid; posted uuid; spin_ uuid; unlisted uuid; said text;
  stamp timestamptz := now() - interval '3 hours'; off integer;
begin
  one := tests.post(a, t, 'At words.', now() - interval '5 hours');
  posted := tests.act(a, 'post', t, jsonb_build_object('body', pg_temp.q(one)), null, stamp);
  spin_ := tests.act(a, 'spin', spun, jsonb_build_object('title', 'T', 'body', pg_temp.q(one)), one, stamp);
  -- A post the trigger never listed, mended.
  set local session_replication_role = replica;
  insert into acts (character, kind, thread, payload, seq, created_at) values (a, 'post', t, jsonb_build_object('body', pg_temp.q(one)), 100, stamp) returning id into unlisted;
  set local session_replication_role = origin;
  perform write_post_quotes(x) from acts x where x.id = unlisted;
  insert into post_quotes (act, n, quoted, at) values (posted, 2, spin_, now());
  select count(*) into off from post_quotes where act in (posted, spin_, unlisted) and at is distinct from stamp;
  perform pg_temp.expect((select count(*) from post_quotes where act in (posted, spin_, unlisted)) = 4 and off = 0, 'post_quotes.at is not the Act''s time: ' || off);
  said := pg_temp.refused(format('insert into post_quotes (act, n, quoted, at) values (gen_random_uuid(), 1, %L, now())', one));
  perform pg_temp.expect(said ~ '^23502', 'a row of no Act was taken: ' || coalesce(said, 'taken'));
end $$;

-- ---- Both tables are still as they were: append-only firing always, row-level security, no API role's ----
do $$
declare r text; who text; said text;
begin
  foreach r in array array['post_quotes', 'pool_answered'] loop
    perform pg_temp.expect((select count(*) from pg_trigger g where g.tgrelid = ('public.' || r)::regclass and g.tgname in (r || '_no_update', r || '_no_truncate') and g.tgenabled = 'A') = 2, r || ': the append-only triggers do not fire always');
    perform pg_temp.expect((select c.relrowsecurity from pg_class c where c.oid = ('public.' || r)::regclass), r || ' has no row-level security');
    foreach who in array array['anon', 'authenticated'] loop
      perform pg_temp.expect(not has_table_privilege(who, r, 'select,insert,update,delete,truncate'), who || ' can reach ' || r);
    end loop;
  end loop;
  said := pg_temp.refused('delete from post_quotes where true');
  perform pg_temp.expect(said ~ '^P0001', 'post_quotes was deleted from: ' || coalesce(said, 'taken'));
  perform pg_temp.expect((select string_agg(conname, ',' order by conname) from pg_constraint where conrelid = 'public.post_quotes'::regclass and contype <> 'n') = 'post_quotes_n_check,post_quotes_pkey,post_quotes_quoted_act_key',
    'post_quotes'' constraints are not named as 0689 named them');
end $$;

-- ---- The presence box lists a persona whose post a reply quotes second ----
do $$
declare
  a uuid := tests.character(tests.account('qz4-ann'), 'Qz Ann Four');
  t uuid := tests.thread('Qz presence'); one uuid; two uuid; r uuid; eight uuid; board_ uuid;
begin
  perform pg_temp.persona('qz-seven', 'Qz Seven'); eight := pg_temp.persona('qz-eight', 'Qz Eight');
  one := pg_temp.bot('qz-seven', t, 'Seven speaks.'); two := pg_temp.bot('qz-eight', t, 'Eight speaks.');
  r := pg_temp.reply(a, t, pg_temp.q(one) || pg_temp.q(two) || ' both');
  select board into board_ from threads where id = t;
  -- Nothing was posted since a moment from now, so only the waiting reply can list them.
  perform pg_temp.expect(presence_staff_in_thread(t, eight, 'qz-eight', now() + interval '1 second', interval '2 days'), 'a second-place quote lists nobody in the thread');
  perform pg_temp.expect(presence_staff_in_board(board_, eight, 'qz-eight', now() + interval '1 second', interval '2 days'), 'a second-place quote lists nobody in the board');
end $$;

-- ---- The cap of 200 is inside every filter ----
do $$
declare
  a uuid := tests.character(tests.account('qz5-ann'), 'Qz Ann Five');
  t uuid := tests.thread('Qz cap'); one uuid; ten uuid; made bigint; hits integer;
begin
  perform pg_temp.persona('qz-nine', 'Qz Nine'); ten := pg_temp.persona('qz-ten', 'Qz Ten');
  one := pg_temp.bot('qz-nine', t, 'Nine speaks.');
  perform pg_temp.open_sessions(array['qz-nine']);
  insert into pool_turns (day, staff, session, thread, post_act, quoting, chars) values (pg_temp.today(), 'qz-nine', pg_temp.session('qz-nine'), t, one, one, 0) returning id into made;
  set local session_replication_role = replica;
  -- 210 newer replies by staff, 210 newer ones this persona answered and three older waiting ones.
  insert into acts (id, character, kind, thread, payload, seq, created_at)
  select md5('qzcap' || i)::uuid, case when i <= 210 then ten else a end, 'post', t, '{"body": "x"}', 1000 + i,
         now() - case when i <= 420 then interval '1 minute' else interval '1 hour' end from generate_series(1, 423) i;
  insert into post_quotes (act, n, quoted, at) select x.id, 1, one, x.created_at from generate_series(1, 423) i join acts x on x.id = md5('qzcap' || i)::uuid;
  insert into pool_answered (reply, turn, staff) select md5('qzcap' || i)::uuid, made, 'qz-nine' from generate_series(211, 420) i;
  set local session_replication_role = origin;
  select count(*) into hits from pool_waiting_rows(array['qz-nine'], now() - interval '2 days');
  perform pg_temp.expect(hits = 3, 'staff or answered replies crowded the waiting ones out of the cap: ' || hits);
  select count(*) into hits from pool_waiting_in_thread(t, array['qz-nine'], now() - interval '2 days');
  perform pg_temp.expect(hits = 3, 'staff or answered replies crowded the thread read: ' || hits);
  select count(*) into hits from pool_waiting_in_board((select board from threads where id = t), array['qz-nine'], now() - interval '2 days');
  perform pg_temp.expect(hits = 3, 'staff or answered replies crowded the board read: ' || hits);
end $$;

-- ---- At a busy instance's scale the waiting read starts from the persona's posts and reads their quotes of the wait alone ----
-- 40000 posts by 400 players in 80 threads and 20000 more in one long thread, each quoting itself so the list is as long as the instance's posts; a persona with 300 posts; one of them quoted 600 times, and one in the
-- long thread quoted twice inside the wait and 800 times before it. Bulk rows go in with triggers off (a restore does it), so their post_quotes rows are written by hand.
do $$
declare
  boss uuid; th uuid[]; long uuid := tests.thread('Qz long'); chars uuid[]; hot uuid; quiet uuid := md5('qzquiet')::uuid; plan text; ln record; q text; got json; buffers bigint; newest bigint; listed jsonb := '{}';
begin
  boss := pg_temp.persona('qz-big', 'Qz Big');
  select array_agg(tests.thread('Qz big ' || i)) into th from generate_series(1, 80) i;
  select array_agg(tests.character(tests.account('qz-big-' || i), 'Qz Big ' || i)) into chars from generate_series(1, 400) i;
  set local session_replication_role = replica;
  -- 20000 posts in small threads, and the statistics are taken here: they know short threads alone.
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[1 + (i % 400)], 'post', md5('qzsmall' || i / 4)::uuid, jsonb_build_object('body', 'Small ' || i), i % 4 + 1, now() - i * interval '6 seconds' from generate_series(1, 20000) i;
  analyze acts; analyze characters;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[1 + (i % 400)], 'post', th[1 + (i % 80)], jsonb_build_object('body', 'Chatter ' || i), i / 80 + 1, now() - (i % 40000) * interval '3 seconds' from generate_series(1, 40000) i;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select chars[1 + (i % 400)], 'post', long, jsonb_build_object('body', 'Long ' || i), i, now() - (i % 40000) * interval '3 seconds' from generate_series(1, 20000) i;
  insert into acts (character, kind, thread, payload, seq, created_at)
  select boss, 'post', th[1 + (i % 80)], jsonb_build_object('body', 'Staff ' || i), 100000 + i, now() - (i % 300) * interval '5 minutes' from generate_series(1, 300) i;
  insert into acts (id, character, kind, thread, payload, seq, created_at) values (quiet, boss, 'post', long, '{"body": "Quiet."}', 100400, now() - interval '10 days');
  select id into hot from acts where character = boss and thread = th[1] order by created_at desc limit 1;
  insert into post_quotes (act, n, quoted, at) select a.id, 1, a.id, a.created_at from acts a where a.character <> boss and (a.thread = any (th) or a.thread = long);
  insert into acts (id, character, kind, thread, payload, seq, created_at)
  select md5('qzq' || i)::uuid, chars[1 + i % 400], 'post', th[1], '{"body": "Quoting."}', 200000 + i, now() - i * interval '1 second' from generate_series(1, 600) i;
  insert into post_quotes (act, n, quoted, at) select md5('qzq' || i)::uuid, 1, hot, now() - i * interval '1 second' from generate_series(1, 600) i;
  insert into acts (id, character, kind, thread, payload, seq, created_at)
  select md5('qzqq' || i)::uuid, chars[1 + i % 400], 'post', long, '{"body": "Quiet quote."}', 300000 + i, now() - case when i <= 2 then interval '1 minute' else interval '3 days' end from generate_series(1, 802) i;
  insert into post_quotes (act, n, quoted, at) select x.id, 1, quiet, x.created_at from generate_series(1, 802) i join acts x on x.id = md5('qzqq' || i)::uuid;
  set local session_replication_role = origin;
  -- The statistics know nothing yet of the long thread or its quotes, as after a burst of posts. The read must still start from the quotes, never from the thread's 20000 posts.
  foreach q in array array[
    format('select * from pool_waiting_in_thread(%L, array[%L], now() - interval ''2 days'')', long, 'qz-big'),
    format('select presence_staff_in_thread(%L, %L, %L, now() + interval ''1 second'', interval ''2 days'')', long, boss, 'qz-big')] loop
    execute 'explain (analyze, buffers, format json) ' || q into got;
    buffers := (got -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (got -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
    -- The presence box's count includes what its first call reads of the catalogs.
    if buffers > 2000 then raise exception 'on stale statistics a read of the long thread touched % buffers (%)', buffers, q; end if;
  end loop;
  analyze acts;
  analyze post_quotes;
  analyze characters;
  set local enable_seqscan = off;
  foreach q in array array[
    format('select * from pool_waiting_rows(array[%L], now() - interval ''2 days'')', 'qz-big'),
    format('select * from pool_waiting_in_thread(%L, array[%L], now() - interval ''2 days'')', th[1], 'qz-big'),
    format('select * from pool_waiting_in_thread(%L, array[%L], now() - interval ''2 days'')', long, 'qz-big'),
    format('select * from pool_waiting_in_board(%L, array[%L], now() - interval ''2 days'')', (select board from threads where id = th[1]), 'qz-big')] loop
    plan := '';
    for ln in execute 'explain ' || q loop plan := plan || E'\n' || ln."QUERY PLAN"; end loop;
    if plan !~ 'post_quotes_quoted_at' or plan !~ 'Index Cond: \(\(quoted = [^)]*\.id\) AND \(at >= ' then raise exception 'the waiting replies are not probed by the quoted post and the wait (%): %', q, plan; end if;
    if plan !~ 'acts_pkey' or plan !~ 'id = q(_\d+)?\.act' then raise exception 'a quoting post is not read by its key (%): %', q, plan; end if;
    if plan ~ 'Seq Scan on (acts|post_quotes)\M' or plan ~ 'Merge Join' then raise exception 'the waiting read scans or merges (%): %', q, plan; end if;
  end loop;
  set local enable_seqscan = on;
  -- The long thread's read touches the persona's post there and its two quotes of the wait, not the thread's 20000 posts or the 800 quotes before the wait.
  execute format('explain (analyze, buffers, format json) select * from pool_waiting_in_thread(%L, array[%L], now() - interval ''2 days'')', long, 'qz-big') into got;
  buffers := (got -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (got -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint;
  if buffers > 150 then raise exception 'the long thread''s waiting read touched % buffers: %', buffers, got; end if;
  if (select count(*) from pool_waiting_in_thread(long, array['qz-big'], now() - interval '2 days')) is distinct from 2 then raise exception 'the long thread''s two quotes are not found'; end if;
  -- The post quoted 600 times lists the newest 200 of them, in each read.
  for ln in execute format('select ''rows'' as read, act from pool_waiting_rows(array[%1$L], now() - interval ''2 days'') union all select ''thread'', act from pool_waiting_in_thread(%2$L, array[%1$L], now() - interval ''2 days'')
      union all select ''board'', act from pool_waiting_in_board(%3$L, array[%1$L], now() - interval ''2 days'')', 'qz-big', th[1], (select board from threads where id = th[1])) loop
    listed := listed || jsonb_build_object(ln.read || ' ' || ln.act, true);
  end loop;
  foreach q in array array['rows', 'thread', 'board'] loop
    select count(*) filter (where listed ? (q || ' ' || md5('qzq' || i)::uuid)), count(*) filter (where i <= 200 and listed ? (q || ' ' || md5('qzq' || i)::uuid)) into buffers, newest from generate_series(1, 600) i;
    if buffers <> 200 or newest <> 200 then raise exception 'the post quoted 600 times does not list its newest 200 (%): % listed, % of the newest', q, buffers, newest; end if;
  end loop;
end $$;
