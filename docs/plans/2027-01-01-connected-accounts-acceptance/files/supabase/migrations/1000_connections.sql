-- Connected accounts (docs/plans/2027-01-01-connected-accounts-plan.md, Task 2). The acceptance pack's stub: the tables as the plan gives them and
-- every function there, none of them built.

create table connections (
  account uuid not null references accounts (id) on delete cascade,
  provider text not null check (provider ~ '^[a-z]+$'),
  subject text not null,
  fingerprint text not null,
  at timestamptz not null default now(),
  primary key (account, provider),
  unique (provider, subject)
);
create index connections_at on connections (at);
create table connection_attempts (
  state_key text primary key,
  hold_key text not null,
  provider text not null,
  purpose text not null check (purpose in ('sign-in', 'connect')),
  account uuid,
  data jsonb,
  expires_at timestamptz not null
);
create index connection_attempts_expires on connection_attempts (expires_at);
create table connection_claims (
  claim_key text primary key,
  provider text not null,
  subject text not null,
  fingerprint text not null,
  expires_at timestamptz not null
);
create index connection_claims_expires on connection_claims (expires_at);
create table connection_partings (
  fingerprint text not null,
  provider text not null,
  account uuid not null,
  at timestamptz not null default now()
);
create index connection_partings_at on connection_partings (at);
create index connection_partings_fingerprint on connection_partings (fingerprint, at);

alter table connections enable row level security;
alter table connection_attempts enable row level security;
alter table connection_claims enable row level security;
alter table connection_partings enable row level security;
revoke all on connections, connection_attempts, connection_claims, connection_partings from public, anon, authenticated;

create function connection_counted(ip_key text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function begin_connection(state_key text, hold_key text, provider text, purpose text, account uuid, data jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function take_connection(state_key text, hold_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function connection_login(provider text, subject text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function hold_claim(claim_key text, provider text, subject text, fingerprint text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function connect_account(account uuid, provider text, subject text, fingerprint text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function claim_connection(account uuid, claim_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function disconnect_account(account uuid, provider text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;
create function my_connections() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'not built'; end $$;

revoke execute on function connection_counted(text), begin_connection(text, text, text, text, uuid, jsonb), take_connection(text, text),
  connection_login(text, text), hold_claim(text, text, text, text), connect_account(uuid, text, text, text), claim_connection(uuid, text),
  disconnect_account(uuid, text), my_connections() from public, anon, authenticated, service_role;
grant execute on function connection_counted(text), begin_connection(text, text, text, text, uuid, jsonb), take_connection(text, text),
  connection_login(text, text), hold_claim(text, text, text, text), connect_account(uuid, text, text, text), claim_connection(uuid, text),
  disconnect_account(uuid, text) to service_role;
