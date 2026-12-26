-- Stub for the acceptance tests of You Were Saying?'s pieces, Task 1: the build writes the real migration here.
-- The columns are here and every function has its name and signature. claim_card_writes with a bound is today's claim, and the rest do nothing.
alter table card_writes
  add column sofar text,
  add column progress_at timestamptz,
  add column tries integer not null default 0,
  add column stops integer not null default 0,
  add column opens boolean not null default false;

-- No defaults, so a call with one or two arguments still finds today's function (0532), which this one calls.
create function claim_card_writes(most integer, only_post uuid, at_once integer) returns jsonb language sql security definer set search_path = public, pg_temp
  as 'select claim_card_writes(most, only_post)';
create function kick_writer() returns void language sql as 'select null::void';
create function save_card_piece(play uuid, version uuid, attempts integer, sofar text, stops integer, opens boolean) returns text language sql as 'select null::text';
create function release_card_write(play uuid, version uuid, attempts integer, wait integer default 0) returns boolean language sql as 'select null::boolean';
create function pass_card_writes() returns boolean language sql as 'select null::boolean';
