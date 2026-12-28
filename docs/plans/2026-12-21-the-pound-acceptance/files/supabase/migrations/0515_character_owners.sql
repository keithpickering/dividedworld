-- Stub for the acceptance tests of The Pound, Task 2: the build writes the real migration here.
create table character_owners (character uuid not null, owner uuid not null, from_at timestamptz not null, cause_act uuid, primary key (character, from_at));
create index character_owners_owner on character_owners (owner);
create table pound_stays (id uuid primary key default gen_random_uuid(), character uuid not null, owner uuid not null, class_key text not null, act uuid, at timestamptz not null default now());
create table pound_leaves (stay uuid not null, how text not null, act uuid, at timestamptz not null default now());
alter table character_owners enable row level security;
alter table pound_stays enable row level security;
alter table pound_leaves enable row level security;
revoke all on character_owners, pound_stays, pound_leaves from anon, authenticated;

create function held_by(of_character uuid, account uuid, at timestamptz) returns boolean language sql stable as $$ select false $$;
create function stretches_of(account uuid) returns table ("character" uuid, from_at timestamptz, until timestamptz) language sql stable as $$ select null::uuid, null::timestamptz, null::timestamptz where false $$;
create function move_mask(of_character uuid, to_account uuid, cause uuid, at timestamptz default now()) returns void language sql as $$ select $$;
create function waiting(of_character uuid) returns boolean language sql stable as $$ select false $$;
revoke all on function held_by(uuid, uuid, timestamptz), stretches_of(uuid), move_mask(uuid, uuid, uuid, timestamptz), waiting(uuid) from public, anon, authenticated;
grant execute on function held_by(uuid, uuid, timestamptz), stretches_of(uuid), move_mask(uuid, uuid, uuid, timestamptz), waiting(uuid) to service_role;
