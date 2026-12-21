-- STUB (loser-leaves-town acceptance pack, Task 8). The build replaces this file whole.
-- The settlement: duel_results and an empty my_duels, with their grants; apply_settlement and log_page are not touched.
-- No existing function or view is redefined here.
create table duel_results (settlement bigint not null, play uuid not null, caster uuid not null, target uuid not null, caster_amount integer not null, target_amount integer not null,
  caster_ban uuid, target_ban uuid, primary key (settlement, play));
alter table duel_results enable row level security;
revoke all on duel_results from public, anon, authenticated, service_role;
create view my_duels as
  select null::bigint as settlement, null::timestamptz as starts_at, null::timestamptz as ends_at, null::uuid as play, null::text as card, null::uuid as "character", null::uuid as against,
    null::text as against_name, null::integer as amount, null::integer as against_amount, null::uuid as ban, null::timestamptz as ban_until, null::timestamptz as against_ban_until
  where false;
revoke all on my_duels from public, anon, service_role;
grant select on my_duels to authenticated;
