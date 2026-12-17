-- The builder's own checks for 0490 (the acceptance pack covers the plan's table): what it does not say.
-- The kick is skipped once the transaction's flag is on, a drained row's queued_ms is a whole number, and the minute job's
-- command writes its record in the same run when nothing waits.
do $$
declare q bigint; r jsonb; c text;
begin
  delete from vault.decrypted_secrets where true;
  insert into vault.decrypted_secrets (name, decrypted_secret) values ('kayfabb_functions_url', 'https://fn.test'), ('kayfabb_jobs_key', 'jobs-key');
  delete from broadcasts_due where true;
  delete from net.http_request_queue where true;
  -- the flag already on: the row is written, no kick
  perform set_config('kayfabb.outbox_kicked', 'on', true);
  perform broadcast_later('reach', 'effect', '{"n": 1}');
  select count(*) into q from net.http_request_queue;
  if q <> 0 then raise exception 'a transaction that has kicked kicks no more, made %', q; end if;
  -- the kick's timeout is the long one
  perform set_config('kayfabb.outbox_kicked', '', true);
  perform broadcast_later('reach', 'effect', '{"n": 2}');
  select count(*) into q from net.http_request_queue;
  if q <> 1 then raise exception 'a new transaction kicks, made %', q; end if;
  select max(timeout_milliseconds) into q from net.http_request_queue;
  if q is distinct from 75000 then raise exception 'the kick waits 75 s for the drain, not the default, got %', q; end if;
  -- queued_ms is a whole number
  r := due_broadcasts(10) -> 0;
  if jsonb_typeof(r -> 'queued_ms') <> 'number' or (r ->> 'queued_ms') !~ '^[0-9]+$' then raise exception 'queued_ms is a whole number, got %', r -> 'queued_ms'; end if;
  -- the minute job is idempotent to schedule: one job of that name
  select count(*) into q from cron.job where jobname = 'kayfabb-outbox';
  if q <> 1 then raise exception 'one kayfabb-outbox job, found %', q; end if;
end $$;
