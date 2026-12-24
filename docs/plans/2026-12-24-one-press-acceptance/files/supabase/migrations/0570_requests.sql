-- Stub for the acceptance tests of One press happens once, Task 1: the build writes the real migration here.
-- The table and the functions have the spec's signatures and do nothing, so a test fails on what they do, not on their absence.
create table requests (
  account uuid not null,
  request uuid not null,
  digest text,
  answer jsonb,
  at timestamptz not null default now(),
  primary key (account, request)
);

create function act_once(request uuid, digest text, call text, args jsonb) returns jsonb language sql as 'select null::jsonb';
create function act_once_for(who uuid, request uuid, digest text, call text, args jsonb) returns jsonb language sql as 'select null::jsonb';
create function settle_request(request uuid) returns jsonb language sql as 'select null::jsonb';
create function request_answer(request uuid, digest text) returns jsonb language sql as 'select null::jsonb';
create function purge_requests() returns integer language sql as 'select null::integer';
