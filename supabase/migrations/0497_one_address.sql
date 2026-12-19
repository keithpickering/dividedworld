-- STUB (docs/plans/2026-12-18-one-account-acceptance, Task 1): the five tables as the Spec gives them, so the acceptance test's setup loads, and the three functions with
-- their names and signatures whose bodies raise 'not built', so the test fails on what it asserts and not on a missing function. No trigger, no policy and no grant is
-- written here: the default privileges of the test database leave the tables and functions open, so the cases about the doors fail too. The build replaces this file whole.

create function fold_address(address text) returns text
language plpgsql immutable as $$ begin raise exception 'not built'; end $$;

create table login_keys (login uuid primary key references auth.users (id) on delete cascade, key text not null unique);

create table known_links (a uuid not null references accounts (id), b uuid not null references accounts (id),
  at timestamptz not null default now(), by uuid references accounts (id), primary key (a, b), check (a < b));

create table link_flags (id bigint generated always as identity primary key, a uuid not null references accounts (id),
  b uuid references accounts (id), signal text not null, evidence jsonb not null default '{}', at timestamptz not null default now());
create table link_flag_closes (flag bigint primary key references link_flags (id), as_ text not null, by uuid references accounts (id), at timestamptz not null default now());

create table register_attempts (key text not null, at timestamptz not null default now());

create function register_attempt(ip_key text, address text) returns boolean
language plpgsql as $$ begin raise exception 'not built'; end $$;

create function door_check(address text) returns text
language plpgsql as $$ begin raise exception 'not built'; end $$;
