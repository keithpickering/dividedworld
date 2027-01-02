-- Buddies (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 7). The acceptance pack's stub: the table as the plan gives it and the two
-- functions, neither of them built. The build replaces the whole file.

create table character_buddies (
  "character" uuid not null references characters (id),
  buddy uuid not null references characters (id),
  since timestamptz not null default now(),
  removed_at timestamptz,
  primary key ("character", buddy),
  check ("character" <> buddy)
);
create index character_buddies_listed on character_buddies (buddy) where removed_at is null;
alter table character_buddies enable row level security;
revoke all on character_buddies from public, anon, authenticated, service_role;

create function add_buddy(through uuid, buddy uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;

create function remove_buddy(through uuid, buddy uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  raise exception 'not built';
end $$;

revoke all on function add_buddy(uuid, uuid), remove_buddy(uuid, uuid) from public, anon, authenticated, service_role;
