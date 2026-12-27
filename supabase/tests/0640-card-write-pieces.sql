-- kayfabb-sql: alone
-- A claim's times are read against the clock, so this file runs with nothing beside it (#1099).
-- The words so far of a card write (supabase/migrations/0640_card_write_pieces.sql): the bound on the jobs held at once when two claims land
-- together, a job queued before the migration, the call an older worker makes, and the ways a claim is given back or is not the caller's.
-- Every name is this file's.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- ---- Two claims with at_once 1 at once hand out one job between them ----
-- First in the file: a bounded claim in this file's own transaction would hold the claim's lock to its end. The rows are committed, since a racer is a
-- session of its own. Deterministic, not a race of two statements: one connection claims and keeps its transaction open, a second claims, and it
-- must wait for the first, then find the one job held. Without the lock it takes the other job at once.
do $$
declare
  ann uuid := gen_random_uuid(); a uuid := gen_random_uuid(); t uuid := gen_random_uuid(); p uuid := gen_random_uuid(); p2 uuid := gen_random_uuid();
  play1 uuid := gen_random_uuid(); play2 uuid := gen_random_uuid();
  url text := current_setting('kayfabb.scratch_url');
  tries integer := 0; max_tries constant integer := 1200; waiting integer; said text; first jsonb; second jsonb;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'cwp-ann@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into characters (id, owner, name, debuted_at) values (%2$L, %1$L, 'Cwp Caster', now());
    insert into class_history (character, class_key) values (%2$L, 'alpha');
    insert into card_kinds (key, name, alignment, rarity, play, stack, writes) values ('cwp-race', 'Cwp Race', 'salty', 'uncommon', 'cast', 3, true);
    insert into threads (id, board, title) select %3$L, b.id, 'Pieces race' from boards b where b.slug = 'general';
    insert into acts (id, character, kind, thread, payload) values (%4$L, %2$L, 'post', %3$L, '{"body": "a"}'), (%5$L, %2$L, 'post', %3$L, '{"body": "b"}');
    insert into acts (id, character, kind, thread, payload, target_act_id) values
      (%6$L, %2$L, 'card', %3$L, '{"card": "cwp-race", "message": "", "config": {}, "layer": 1, "tokens": 40}', %4$L),
      (%7$L, %2$L, 'card', %3$L, '{"card": "cwp-race", "message": "", "config": {}, "layer": 1, "tokens": 40}', %5$L);
  $sql$, ann, a, t, p, p2, play1, play2));

  perform extensions.dblink_connect('first', url);
  perform extensions.dblink_exec('first', 'begin');
  select r.got into first from extensions.dblink('first', 'select claim_card_writes(10, null, 1)') as r(got jsonb);
  perform extensions.dblink_connect('second', url);
  perform extensions.dblink_send_query('second', 'select claim_card_writes(10, null, 1)');
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like 'select claim_card_writes(10, null, 1)%';
    exit when waiting >= 1 or extensions.dblink_is_busy('second') = 0;
    tries := tries + 1;
    exit when tries > max_tries;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('first', 'commit');
  select r.got into second from extensions.dblink_get_result('second') as r(got jsonb);
  perform * from extensions.dblink_get_result('second') as r(got jsonb);
  perform extensions.dblink_disconnect('first');
  perform extensions.dblink_disconnect('second');
  perform pg_temp.expect(jsonb_array_length(first) = 1 and second = '[]'::jsonb, format('two claims with at_once 1 handed out %s and %s', first, second));
  -- Not left for the cases below.
  perform tests.commit(format('delete from card_writes where play in (%L, %L)', play1, play2));
end $$;

-- ---- A save that lands on an edit not yet committed ----
-- One connection edits the post and keeps its transaction open; a second saves a piece of the old version. The save must wait on the job's row and then
-- read it as the edit left it. Read without the row's lock, it sees the old version and its update lands on the new one.
do $$
declare
  ann uuid := gen_random_uuid(); a uuid := gen_random_uuid(); t uuid := gen_random_uuid(); p uuid := gen_random_uuid(); play_id uuid := gen_random_uuid();
  url text := current_setting('kayfabb.scratch_url');
  tries integer := 0; max_tries constant integer := 1200; waiting integer; said text;
begin
  perform tests.commit(format($sql$
    insert into auth.users (id, email) values (%1$L, 'cwp-edit@test.invalid');
    insert into accounts (id) values (%1$L);
    insert into characters (id, owner, name, debuted_at) values (%2$L, %1$L, 'Cwp Editor', now());
    insert into class_history (character, class_key) values (%2$L, 'alpha');
    insert into card_kinds (key, name, alignment, rarity, play, stack, writes) values ('cwp-edit', 'Cwp Edit', 'salty', 'uncommon', 'cast', 3, true);
    insert into threads (id, board, title) select %3$L, b.id, 'Pieces edit' from boards b where b.slug = 'general';
    insert into acts (id, character, kind, thread, payload) values (%4$L, %2$L, 'post', %3$L, '{"body": "a"}');
    insert into acts (id, character, kind, thread, payload, target_act_id) values
      (%5$L, %2$L, 'card', %3$L, '{"card": "cwp-edit", "message": "", "config": {}, "layer": 1, "tokens": 40}', %4$L);
    update card_writes set attempts = 1, claimed_until = clock_timestamp() + interval '2 minutes', progress_at = clock_timestamp() where play = %5$L;
  $sql$, ann, a, t, p, play_id));

  perform extensions.dblink_connect('editor', url);
  perform extensions.dblink_exec('editor', 'begin');
  perform extensions.dblink_exec('editor', format('insert into acts (character, kind, thread, payload, target_act_id) values (%L, ''edit'', %L, ''{"body": "a, edited"}'', %L)', a, t, p));
  perform extensions.dblink_connect('writer', url);
  perform extensions.dblink_send_query('writer', format('select save_card_piece(%L, %L, 1, ''old words'', 0, false)', play_id, p));
  loop
    perform pg_stat_clear_snapshot();
    select count(*) into waiting from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like 'select save_card_piece(%';
    exit when waiting >= 1 or extensions.dblink_is_busy('writer') = 0;
    tries := tries + 1;
    exit when tries > max_tries;
    perform pg_sleep(0.025);
  end loop;
  perform extensions.dblink_exec('editor', 'commit');
  select r.said into said from extensions.dblink_get_result('writer') as r(said text);
  perform * from extensions.dblink_get_result('writer') as r(said text);
  perform extensions.dblink_disconnect('editor');
  perform extensions.dblink_disconnect('writer');
  perform pg_temp.expect(said = 'lost' and (select w.sofar is null and w.version is distinct from p from card_writes w where w.play = play_id),
    format('a save against an edit not yet committed answered %s and left %s', said, (select to_jsonb(w) from card_writes w where w.play = play_id)));
  perform tests.commit(format('delete from card_writes where play = %L', play_id));
end $$;

do $$
declare
  ann uuid := tests.account('cwp-bea'); a uuid; t uuid := tests.thread('Pieces thread');
  p uuid; q uuid; one uuid; two uuid; got jsonb; said text; r card_writes; until_ timestamptz; ok boolean;
begin
  a := tests.character(ann, 'Cwp Author');
  delete from card_writes where true;
  insert into card_kinds (key, name, alignment, rarity, play, reaches, stack, writes) values ('cwp-scribe', 'Cwp Scribe', 'salty', 'common', 'cast', '{post}', 8, true);
  p := tests.post(a, t, 'Words.');
  one := tests.act(a, 'card', t, '{"card": "cwp-scribe", "reach": "post", "message": "", "config": {}, "tokens": 40}', p, now());

  -- A job queued before the migration and claimed once by an older worker whose claim has run out: every new column at its default.
  update card_writes c set attempts = 1, claimed_until = clock_timestamp() - interval '1 second' where c.play = one;
  perform tests.become_service();
  -- The call an older worker makes, by name, with the arguments it knows.
  got := claim_card_writes(most => 10, only_post => null) -> 0;
  perform tests.unbecome();
  perform pg_temp.expect(got ->> 'play' = one::text and got -> 'attempts' = '2' and got -> 'tries' = '1' and got -> 'sofar' = 'null' and (got ->> 'quietMs')::numeric < 1000,
    format('a job queued before the migration is claimed as any other: %s', got));

  -- A save of no words, or of none at all, is refused and changes nothing.
  perform tests.become_service();
  begin
    perform save_card_piece(one, p, 2, null, 0, false);
    said := 'taken';
  exception when others then said := sqlstate;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(said = '22023', format('a save of no words answered %s', said));
  perform tests.become_service();
  begin
    perform save_card_piece(one, p, 2, '', 0, false);
    said := 'taken';
  exception when others then said := sqlstate;
  end;
  perform tests.unbecome();
  perform pg_temp.expect(said = '23514', format('a save of empty words answered %s', said));

  -- A renewal holds the job for two minutes.
  update card_writes c set claimed_until = clock_timestamp() + interval '10 seconds' where c.play = one;
  perform tests.become_service();
  ok := renew_card_write(one, p, 2);
  perform tests.unbecome();
  select claimed_until into until_ from card_writes c where c.play = one;
  perform pg_temp.expect(ok and until_ between clock_timestamp() + interval '115 seconds' and clock_timestamp() + interval '125 seconds', format('a renewal held the job until %s', until_));

  -- Given back once: a second release, and a release of a claim that ran out, are not the caller's, and take no try off.
  update card_writes c set tries = 2 where c.play = one;
  perform tests.become_service();
  ok := release_card_write(one, p, 2);
  perform pg_temp.expect(ok, 'the claim''s release was refused');
  ok := release_card_write(one, p, 2);
  perform tests.unbecome();
  perform pg_temp.expect(not ok and (select tries from card_writes c where c.play = one) = 1, 'a claim was given back twice');
  update card_writes c set claimed_until = clock_timestamp() - interval '1 second' where c.play = one;
  perform tests.become_service();
  ok := release_card_write(one, p, 2);
  perform tests.unbecome();
  perform pg_temp.expect(not ok and (select tries from card_writes c where c.play = one) = 1, 'a claim that ran out was given back');

  -- A bound of 0 takes nothing, and a bound below the number held takes nothing.
  q := tests.post(a, t, 'More words.');
  two := tests.act(a, 'card', t, '{"card": "cwp-scribe", "reach": "post", "message": "", "config": {}, "tokens": 40}', q, now());
  perform tests.become_service();
  perform pg_temp.expect(claim_card_writes(10, null, 0) = '[]'::jsonb, 'a bound of 0 took a job');
  perform tests.unbecome();
  perform tests.become_service();
  got := claim_card_writes(1, null, 5);
  perform pg_temp.expect(jsonb_array_length(got) = 1, format('most holds under a wider bound: %s', got));
  got := claim_card_writes(10, null, 1);
  perform tests.unbecome();
  perform pg_temp.expect(got = '[]'::jsonb, format('one held under a bound of 1, and another was taken: %s', got));

  -- A release naming the version before an edit is not the claim's, though the attempts match: the edit set them to 0 and the next claim made them 1.
  delete from card_writes c where c.play is distinct from one;
  update card_writes c set claimed_until = null, attempts = 0 where c.play = one;
  perform tests.become_service();
  perform claim_card_writes(10, p);
  perform tests.unbecome();
  perform tests.act(a, 'edit', t, '{"body": "Words, mended."}', p, now() + interval '1 second');
  update card_writes c set not_before = clock_timestamp() where c.play = one;
  perform tests.become_service();
  perform claim_card_writes(10, p);
  ok := release_card_write(one, p, 1);
  perform tests.unbecome();
  select * into r from card_writes c where c.play = one;
  perform pg_temp.expect(r.attempts = 1 and r.version is distinct from p, format('the edited job was not claimed afresh: %s', to_jsonb(r)));
  perform pg_temp.expect(not ok and r.claimed_until > clock_timestamp(), format('a release of the version before the edit answered %s and left %s', ok, to_jsonb(r)));
end $$;

-- ---- The kick: its timeout, and a kick that cannot be made ----
do $$
declare
  ann uuid := tests.account('cwp-cy'); a uuid; t uuid := tests.thread('Pieces kick thread'); p uuid; play uuid; waited integer[];
begin
  a := tests.character(ann, 'Cwp Kicker');
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  p := tests.post(a, t, 'Words to write on.');
  delete from net.http_request_queue where true;
  perform set_config('kayfabb.writer_kicked', '', true);
  perform tests.act(a, 'card', t, '{"card": "cwp-scribe", "reach": "post", "message": "", "config": {}, "tokens": 40}', p, now());
  select array_agg(q.timeout_milliseconds) into waited from net.http_request_queue q where q.url = 'https://fn.test/functions/v1/write';
  perform pg_temp.expect(waited = array[150000], format('the kick waits for the writer''s whole life, not %s', waited));

  -- pg_net failing is a warning, and the cast lands all the same. The stand-in is put back by the file's rollback.
  create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 2000) returns bigint language plpgsql as $f$
  begin
    raise exception 'pg_net is down';
  end $f$;
  p := tests.post(a, t, 'Words written with the net down.');
  perform set_config('kayfabb.writer_kicked', '', true);
  play := tests.act(a, 'card', t, '{"card": "cwp-scribe", "reach": "post", "message": "", "config": {}, "tokens": 40}', p, now());
  perform pg_temp.expect(exists (select 1 from card_writes c where c.play = (select k.id from acts k where k.target_act_id = p and k.kind = 'card')), 'a cast whose kick failed queued no job');
end $$;
