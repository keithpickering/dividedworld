-- A stub for the acceptance tests of docs/plans/2027-01-01-picture-descriptions-plan.md, Task 3: the build writes this migration.
-- The two tables, and every function with its signature, doing nothing.
create table picture_asks (
  n bigint generated always as identity primary key,
  post uuid not null
);
create table pictures (
  address text not null,
  asked_by uuid,
  asked_at timestamptz,
  due_at timestamptz,
  claimed_until timestamptz,
  tried_at timestamptz,
  tries int not null default 0,
  why text,
  hash text,
  frames int,
  description text,
  motion text,
  words text,
  described_at timestamptz
);
create unique index pictures_address on pictures (md5(address));
alter table picture_asks enable row level security;
alter table pictures enable row level security;
revoke all on picture_asks, pictures from public, anon, authenticated;

create function pictures_asked(most integer) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select '[]'::jsonb $$;
create function pictures_read(n bigint, post uuid, by_character uuid, addresses text[]) returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
create function picture_claim() returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select null::jsonb $$;
create function picture_described(address text, hash text, frames integer, description text, motion text, words text) returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
create function picture_same(address text, hash text) returns boolean
language sql security definer set search_path = public, pg_temp as $$ select false $$;
create function picture_failed(address text, why text, again boolean) returns void
language sql security definer set search_path = public, pg_temp as $$ $$;
create function picture_words(addresses text[]) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select '[]'::jsonb $$;

revoke execute on function pictures_asked(integer), pictures_read(bigint, uuid, uuid, text[]), picture_claim(),
  picture_described(text, text, integer, text, text, text), picture_same(text, text), picture_failed(text, text, boolean), picture_words(text[])
  from public, anon, authenticated;
grant execute on function pictures_asked(integer), pictures_read(bigint, uuid, uuid, text[]), picture_claim(),
  picture_described(text, text, integer, text, text, text), picture_same(text, text), picture_failed(text, text, boolean), picture_words(text[])
  to service_role;
