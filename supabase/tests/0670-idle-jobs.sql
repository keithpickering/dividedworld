-- The write, mail and conceal jobs ask first (supabase/migrations/0670_idle_jobs.sql, issue #2708). Every state their functions act on, each planted
-- alone, makes the job's own command send its one request; every state they leave alone makes it send none and record the run. Beside each case stands
-- what the function itself finds, so the job's check and the function's claim cannot part. A case is undone when it has been read.

create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception '%', what; end if;
end $$;

-- Runs the job's command as pg_cron holds it, and says what it did: `sent` or `idle`, or every part of it where it is neither whole. The rows its last
-- statement returned are what pg_cron keeps as the run's message, which the Jobs page reads: '1 row' for a request, '0 rows' for none.
create function pg_temp.run(job text) returns text language plpgsql as $$
declare
  command text := (select j.command from cron.job j where j.jobname = 'kayfabb-' || run.job);
  rows integer; asked integer; beat boolean;
begin
  delete from net.http_request_queue where true;
  insert into job_runs (job, last_ok_at) values ('kayfabb-' || run.job, '2020-01-01') on conflict on constraint job_runs_pkey do update set last_ok_at = '2020-01-01';
  execute command;
  get diagnostics rows = row_count;
  select count(*) into asked from net.http_request_queue q
    where q.url = 'https://fn.test/functions/v1/' || run.job and q.headers = '{"Content-Type": "application/json", "apikey": "jobs-key"}';
  beat := (select r.last_ok_at > '2020-01-01' from job_runs r where r.job = 'kayfabb-' || run.job);
  return case when asked = 1 and not beat and rows = 1 then 'sent' when asked = 0 and beat and rows = 0 then 'idle'
    else format('%s requests, heartbeat %s, a last statement of %s rows', asked, beat, rows) end;
end $$;

-- Whether the function, called as its handler calls it, finds anything to do.
create function pg_temp.works(job text) returns boolean language plpgsql as $$
declare
  before integer := (select count(*) from card_writes);
  claimed jsonb;
begin
  case job
    when 'write' then
      claimed := claim_card_writes(3, null, 3);
      return jsonb_array_length(claimed) > 0 or (select count(*) from card_writes) is distinct from before;
    when 'mail' then return exists (select 1 from mail_due(20));
    when 'conceal' then return exists (select 1 from conceal_due(200));
  end case;
end $$;

-- The case is planted, the job and then the function read it, and all of it is undone.
create function pg_temp.state(job text, what text, want text, plant text) returns void language plpgsql as $$
declare
  did text; found_work boolean;
begin
  begin
    execute plant;
    did := pg_temp.run(job);
    found_work := pg_temp.works(job);
    raise exception 'undone' using errcode = 'KB001';
  exception when sqlstate 'KB001' then null;
  end;
  perform pg_temp.expect(did = want, format('%s, %s: wanted %s, got %s', job, what, want, did));
  perform pg_temp.expect(found_work = (want = 'sent'), format('%s, %s: the job says %s and the function finds work: %s', job, what, did, found_work));
end $$;

create function pg_temp.states() returns void language plpgsql as $$
declare
  one uuid := (select id from pg_temp.made where name = 'one'); two uuid := (select id from pg_temp.made where name = 'two');
  -- The cast's row, and the row of a second play on the same post, cast after it.
  first text := format('insert into card_writes (play, post, version, not_before) select id, target_act_id, target_act_id, now() from acts where id = %L;', one);
  second text := format('insert into card_writes (play, post, version, not_before) select id, target_act_id, target_act_id, now() from acts where id = %L;', two);
  quoter uuid := (select id from pg_temp.made where name = 'quoter'); quoted uuid := (select id from pg_temp.made where name = 'quoted');
  admin uuid := (select id from pg_temp.made where name = 'admin');
  mail text := format('insert into mail_outbox (account, template) values (%L, ''nudge'');', admin);
  tried text := 'insert into mail_attempts (outbox, kind, at) select max(id), %L, now() - %L::interval from mail_outbox;';
  hide text := format('insert into conduct_decisions (version_act, post, admin, outcome) values (%1$L, %1$L, %2$L, ''hide'');', quoted, admin);
  layer text := format('select record_layer(%L, array[%L]::uuid[], ''emptied'');', quoter, quoted);
begin
  -- ---- write ----
  perform pg_temp.state('write', 'nothing queued', 'idle', 'select 1');
  perform pg_temp.state('write', 'a cast queued', 'sent', first);
  perform pg_temp.state('write', 'a claim that stands', 'idle', first || 'update card_writes set attempts = 1, tries = 1, claimed_until = clock_timestamp() + interval ''2 minutes'' where true');
  perform pg_temp.state('write', 'a claim that ran out', 'sent', first || 'update card_writes set attempts = 1, tries = 1, claimed_until = clock_timestamp() - interval ''1 second'' where true');
  perform pg_temp.state('write', 'a claim that ran out in the middle of a growing tail', 'sent',
    first || 'update card_writes set attempts = 2, tries = 1, sofar = ''some words'', stops = 1, opens = true, progress_at = now(), claimed_until = clock_timestamp() - interval ''1 second'' where true');
  perform pg_temp.state('write', 'a claim that ran out past its last try, whose play is to be ended', 'sent',
    first || 'update card_writes set attempts = 4, tries = 4, claimed_until = clock_timestamp() - interval ''1 second'' where true');
  perform pg_temp.state('write', 'a job given back with its words, its wait not over', 'idle',
    first || 'update card_writes set attempts = 1, sofar = ''some words'', not_before = clock_timestamp() + interval ''15 seconds'' where true');
  perform pg_temp.state('write', 'a job given back with its words, its wait over', 'sent',
    first || 'update card_writes set attempts = 1, sofar = ''some words'', not_before = clock_timestamp() - interval ''1 second'' where true');
  perform pg_temp.state('write', 'an edit still settling', 'idle',
    first || 'update card_writes set settling_since = clock_timestamp(), not_before = clock_timestamp() + interval ''30 seconds'' where true');
  perform pg_temp.state('write', 'an edit that has settled', 'sent',
    first || 'update card_writes set settling_since = clock_timestamp() - interval ''31 seconds'', not_before = clock_timestamp() - interval ''1 second'' where true');
  perform pg_temp.state('write', 'a play behind one that is being written', 'idle',
    first || 'update card_writes set attempts = 1, claimed_until = clock_timestamp() + interval ''2 minutes'' where true;' || second);
  perform pg_temp.state('write', 'a play whose turn has come', 'sent', second);
  -- The claim's sweep takes the row of a play that is over whatever else holds it, and the play behind it moves.
  perform pg_temp.state('write', 'a play ended while its job was held', 'sent',
    first || 'update card_writes set attempts = 1, claimed_until = clock_timestamp() + interval ''2 minutes'' where true;' || format('insert into card_write_refunds (play) values (%L)', one));
  perform pg_temp.state('write', 'a play ended while its job waited', 'sent',
    first || 'update card_writes set not_before = clock_timestamp() + interval ''1 minute'' where true;' || format('insert into card_write_refunds (play) values (%L)', one));

  -- ---- mail ----
  perform pg_temp.state('mail', 'no mail', 'idle', 'select 1');
  perform pg_temp.state('mail', 'a mail to send', 'sent', mail);
  perform pg_temp.state('mail', 'a mail that went', 'idle', mail || format(tried, 'sent', '1 day'));
  perform pg_temp.state('mail', 'a mail refused', 'idle', mail || format(tried, 'refused', '1 day'));
  perform pg_temp.state('mail', 'a mail that failed and still backs off', 'idle', mail || format(tried, 'failed', '1 minute'));
  perform pg_temp.state('mail', 'a mail that failed and is due again', 'sent', mail || format(tried, 'failed', '3 minutes'));
  perform pg_temp.state('mail', 'a mail that failed twice and still backs off', 'idle', mail || format(tried, 'failed', '1 hour') || format(tried, 'failed', '3 minutes'));
  perform pg_temp.state('mail', 'a mail that failed for days and is due again', 'sent',
    mail || format(tried, 'failed', '1 day') || 'insert into mail_attempts (outbox, kind, at) select a.outbox, a.kind, a.at - interval ''1 day'' from mail_attempts a, generate_series(1, 14)');
  perform pg_temp.state('mail', 'a mail behind one that went', 'sent', mail || format(tried, 'sent', '1 day') || mail);

  -- ---- conceal ----
  perform pg_temp.state('conceal', 'nothing hidden', 'idle', 'select 1');
  perform pg_temp.state('conceal', 'a quoted post hidden', 'sent', hide);
  perform pg_temp.state('conceal', 'its quote emptied', 'idle', hide || layer);
  perform pg_temp.state('conceal', 'a request made after the quote was emptied', 'sent', hide || layer || format('insert into conceal_requests (act) values (%L)', quoter));
end $$;

create temp table made (name text primary key, id uuid not null);

do $$
declare
  ann uuid := tests.account('idle-ann'); a uuid := tests.character(ann, 'Idle Ann'); t uuid := tests.thread('Idle thread');
  p uuid := tests.post(a, t, 'Words to go on from.', now() - interval '5 minutes');
begin
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  insert into admins (account) values (ann);
  insert into card_kinds (key, name, alignment, rarity, play, stack, writes) values ('idle-scribe', 'Idle Scribe', 'salty', 'uncommon', 'cast', 3, true);
  insert into made values ('admin', ann), ('quoted', p),
    ('one', tests.act(a, 'card', t, '{"card": "idle-scribe", "message": "", "config": {}, "layer": 1, "tokens": 40}', p, now() - interval '4 minutes')),
    ('two', tests.act(a, 'card', t, '{"card": "idle-scribe", "message": "", "config": {}, "layer": 2, "tokens": 40}', p, now() - interval '3 minutes')),
    ('quoter', tests.post(a, t, format('[quote=%s]Words to go on from.[/quote] Yes.', p), now() - interval '2 minutes'));
  perform pg_temp.expect((select count(*) from card_writes where play in (select id from made)) = 2, 'a cast queues its job');
  delete from card_writes where true;

  perform pg_temp.states();
  -- Whatever schedules a job again (an import, a later migration) schedules the command that asks.
  delete from cron.job where jobname in ('kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal');
  perform schedule_card_writes(); perform schedule_mail(); perform schedule_conceal();
  perform pg_temp.states();
end $$;

-- ---- The whole board's jobs held: the function would claim no more, and the job calls it all the same ----
-- The one place the check says more than the function does, on the safe side: a held claim may be a dead worker's, which only its clock tells.
do $$
declare
  a uuid := (select character from acts where id = (select id from made where name = 'one')); t uuid := (select thread from acts where id = (select id from made where name = 'one'));
  p uuid; did text;
begin
  delete from card_writes where true;
  for n in 1..4 loop
    p := tests.post(a, t, 'Another post.');
    perform tests.act(a, 'card', t, '{"card": "idle-scribe", "message": "", "config": {}, "layer": 1, "tokens": 40}', p);
    if n < 4 then update card_writes set attempts = 1, claimed_until = clock_timestamp() + interval '2 minutes' where post = p; end if;
  end loop;
  did := pg_temp.run('write');
  perform pg_temp.expect(did = 'sent', format('three jobs held and one waiting: %s', did));
  perform pg_temp.expect(not pg_temp.works('write'), 'a fourth job was claimed beside three held');
  delete from card_writes where true;
end $$;

-- ---- A secret missing, and a check that fails ----
do $$
declare
  j text; plant text; broken text; was text; said text;
begin
  for j, plant, broken in values
    ('write', format('insert into card_writes (play, post, version) select id, target_act_id, target_act_id from acts where id = %L', (select id from made where name = 'one')), 'card_writes'),
    ('mail', format('insert into mail_outbox (account, template) values (%L, ''nudge'')', (select id from made where name = 'admin')), 'mail_attempts'),
    ('conceal', format('insert into conceal_requests (act) values (%L)', (select id from made where name = 'quoter')), 'conceal_answers')
  loop
    -- Work waits and an entry is missing: nothing can be sent, and it is not recorded as a good run, so the job reads stopped.
    begin
      execute plant;
      delete from vault.decrypted_secrets where name = 'kayfabb_jobs_key';
      was := pg_temp.run(j);
      raise exception 'undone' using errcode = 'KB001';
    exception when sqlstate 'KB001' then null;
    end;
    perform pg_temp.expect(was = '0 requests, heartbeat f, a last statement of 0 rows', format('%s with a secret missing: %s', j, was));

    -- An idle run reads no secret.
    begin
      alter table vault.decrypted_secrets rename to kept;
      create function pg_temp.no_secret() returns text language plpgsql volatile as $f$ begin raise exception 'a secret was read'; end $f$;
      create view vault.decrypted_secrets as select name, pg_temp.no_secret() as decrypted_secret from vault.kept;
      was := pg_temp.run(j);
      raise exception 'undone' using errcode = 'KB001';
    exception when sqlstate 'KB001' then null;
    end;
    perform pg_temp.expect(was = 'idle', format('%s, idle, with secrets that cannot be read: %s', j, was));

    -- A check that fails is a failed run, which pg_cron records with its message, and no heartbeat.
    said := null;
    begin
      execute format('alter table %I rename to gone', broken);
      was := pg_temp.run(j);
      raise exception 'undone' using errcode = 'KB001';
    exception when sqlstate 'KB001' then null; when undefined_table then said := sqlerrm;
    end;
    perform pg_temp.expect(said is not null, format('%s with a check that fails answered %s', j, was));
  end loop;
end $$;

-- ---- The claim's own words ----
-- claim_card_writes locks the rows it picks, so it cannot read its condition through the check's function. The two are held to one text here: a condition
-- that a later migration adds to the claim's pick or to its sweep, and not to the check, is red before any state it brings is thought of.
do $$
declare
  claim text := regexp_replace(pg_get_functiondef('claim_card_writes(integer, uuid, integer)'::regprocedure), '\s+', ' ', 'g');
  ready text := regexp_replace(pg_get_functiondef('card_write_ready()'::regprocedure), '\s+', ' ', 'g');
  waiting text := regexp_replace(pg_get_functiondef('card_writes_waiting()'::regprocedure), '\s+', ' ', 'g');
  picks text := substring(claim from 'select c\.play (from card_writes c .*?) order by c\.queued_at');
  asks text := substring(ready from 'select 1 (from card_writes c .*?) \); end');
begin
  picks := replace(picks, ' and (claim_card_writes.only_post is null or c.post = claim_card_writes.only_post)', '');
  perform pg_temp.expect(picks = asks, format(E'the claim picks and the check asks differ:\n%s\n%s', picks, asks));
  perform pg_temp.expect(claim like '%select x.play from card_writes x where card_ended(x.play) and (claim_card_writes.only_post is null or x.post = claim_card_writes.only_post) for update skip locked%'
    and waiting like '%from card_writes x where card_ended(x.play)%', 'the claim''s sweep and the check''s differ');
end $$;

-- ---- The checks are the jobs' alone ----
do $$
declare
  f text; r text;
begin
  foreach f in array array['card_write_ready()', 'card_writes_waiting()', 'conceal_open()'] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      perform pg_temp.expect(not has_function_privilege(r, f, 'execute'), format('%s may call %s', r, f));
    end loop;
  end loop;
end $$;
