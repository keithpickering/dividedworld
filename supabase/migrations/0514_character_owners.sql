-- Who holds a mask over time, the Pound's stays and leaves, and a waiting mask's free slot (docs/plans/2026-12-21-the-pound-plan.md, Task 2; design
-- docs/plans/2026-12-21-the-pound-design.md, sections 2, 3 and 6). Nothing calls move_mask and nothing writes a stay until the plan's later tasks; a mask that never
-- moved and never waited reads as it did. Each function replaced here is copied whole from its latest definition on main (taken from a replayed database), with
-- only the change named.
--
--   1. character_owners      new: who held each player character from when, never edited. The first row is from -infinity; a staff character has none. A trigger on
--                            characters writes the first row of each new one, and this migration writes it for those that exist.
--   2. characters.owner      held to the latest row's owner when a transaction commits (deferred constraint triggers on both tables).
--   3. held_by, stretches_of new: whether an account held a mask at a moment, and every span it has held one for.
--   4. move_mask             new: writes the row and sets characters.owner. The writer of a move.
--   5. pound_stays, pound_leaves, waiting
--                            new: a mask's stays in the Pound and how each ended, never edited, at most one open for a mask; whether it has an open one.
--   6. characters_within_cap (from 0043), restore_character (from 0043)
--                            a waiting mask is left out of the count. The cap also runs when a mask's owner changes, and on no other update.
--
-- Locks: move_mask takes the receiving account's row and then the character's, both for no key update: account before character, the order create_character,
-- play_card and restore_character take, and a lock that leaves a post by the mask (a key share) and every read alone. An insert of a stay takes the character's
-- row the same way, so two at once leave one.
-- Ways out: a stay ends by a row in pound_leaves (reclaim, adoption or retired); the acts that write one, and the screen that shows the state, are the plan's later
-- tasks, and until they land nothing writes a stay. A move is undone by a move back.
-- Masks: who holds a mask, and who held it, is private. The three tables have row level security with no policy and only service_role reads them; no API role but
-- service_role runs held_by, stretches_of, move_mask or waiting. The full roster's refusal from move_mask reaches only code.
-- Busy instance: a mask's rows are found by the primary key and an account's by character_owners_owner, a mask's stays by pound_stays_by_character; each read
-- follows one account's or one mask's own rows. The agreement check is two index probes for each owner written. stretches_of is inlined into the query that calls it.
-- Cost: no model call.

create table character_owners (
  "character" uuid not null references characters (id),
  owner uuid not null references accounts (id),
  from_at timestamptz not null,
  cause_act uuid references acts (id),
  primary key ("character", from_at)
);
create index character_owners_owner on character_owners (owner);

create table pound_stays (
  id uuid primary key default gen_random_uuid(),
  "character" uuid not null references characters (id),
  owner uuid not null references accounts (id),
  class_key text not null references class_kinds (key),
  act uuid not null references acts (id),
  at timestamptz not null default now()
);
create index pound_stays_by_character on pound_stays ("character", at);

create table pound_leaves (
  stay uuid primary key references pound_stays (id),
  how text not null check (how in ('reclaim', 'adoption', 'retired')),
  act uuid references acts (id),
  at timestamptz not null default now()
);

-- Append-only, as ledger is; the guards fire on a restore too.
create trigger character_owners_no_update before update or delete on character_owners for each row execute function ledger_append_only();
create trigger character_owners_no_truncate before truncate on character_owners for each statement execute function ledger_append_only();
create trigger pound_stays_no_update before update or delete on pound_stays for each row execute function ledger_append_only();
create trigger pound_stays_no_truncate before truncate on pound_stays for each statement execute function ledger_append_only();
create trigger pound_leaves_no_update before update or delete on pound_leaves for each row execute function ledger_append_only();
create trigger pound_leaves_no_truncate before truncate on pound_leaves for each statement execute function ledger_append_only();
alter table character_owners enable always trigger character_owners_no_update;
alter table character_owners enable always trigger character_owners_no_truncate;
alter table pound_stays enable always trigger pound_stays_no_update;
alter table pound_stays enable always trigger pound_stays_no_truncate;
alter table pound_leaves enable always trigger pound_leaves_no_update;
alter table pound_leaves enable always trigger pound_leaves_no_truncate;

alter table character_owners enable row level security;
alter table pound_stays enable row level security;
alter table pound_leaves enable row level security;
revoke all on character_owners, pound_stays, pound_leaves from public, anon, authenticated, service_role;
grant select on character_owners, pound_stays, pound_leaves to service_role;

-- The first row of a new player character. Its name sorts before characters_owner_agrees, so it has run when that check does, deferred or not.
create function characters_first_owner() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into character_owners ("character", owner, from_at) values (new.id, new.owner, '-infinity');
  return null;
end $$;
create trigger characters_first_owner after insert on characters for each row when (new.owner is not null) execute function characters_first_owner();

-- The characters that exist. The trigger is already there, so a character made between the two statements has its row, and this leaves it.
insert into character_owners ("character", owner, from_at)
select c.id, c.owner, '-infinity' from characters c where c.owner is not null
on conflict ("character", from_at) do nothing;

-- characters.owner is the latest row's owner when the transaction commits: read as it then stands, not from the row that fired this. A staff character has neither.
create function character_owner_agrees() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  who uuid;
  its_owner uuid;
  latest uuid;
begin
  if tg_table_name = 'characters' then who := new.id; else who := new."character"; end if;
  select c.owner into its_owner from characters c where c.id = who;
  if not found then return null; end if;
  select o.owner into latest from character_owners o where o."character" = who order by o.from_at desc limit 1;
  if latest is distinct from its_owner then
    raise exception 'a character''s owner is not the owner of its latest character_owners row' using errcode = '23514';
  end if;
  return null;
end $$;
create constraint trigger characters_owner_agrees after insert or update of owner on characters
  deferrable initially deferred for each row execute function character_owner_agrees();
create constraint trigger character_owners_agrees after insert on character_owners
  deferrable initially deferred for each row execute function character_owner_agrees();

-- The three reads below have no `set` clause and are not security definer, so that the planner may inline stretches_of into the query that joins it.
create function held_by(of_character uuid, account uuid, at timestamptz) returns boolean
language sql stable as $$
  select coalesce((
    select o.owner = held_by.account from public.character_owners o
    where o."character" = held_by.of_character and o.from_at <= held_by.at
    order by o.from_at desc limit 1), false)
$$;

create function stretches_of(account uuid) returns table ("character" uuid, from_at timestamptz, until timestamptz)
language sql stable as $$
  select o."character", o.from_at,
    coalesce((select n.from_at from public.character_owners n where n."character" = o."character" and n.from_at > o.from_at order by n.from_at limit 1), 'infinity'::timestamptz)
  from public.character_owners o
  where o.owner = stretches_of.account
$$;

create function waiting(of_character uuid) returns boolean
language sql stable as $$
  select exists (
    select 1 from public.pound_stays s
    where s."character" = waiting.of_character and not exists (select 1 from public.pound_leaves l where l.stay = s.id))
$$;

create function move_mask(of_character uuid, to_account uuid, cause uuid, at timestamptz default now()) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  its_owner uuid;
  its_staff text;
begin
  -- The account's row and then the character's, the order a creation, a play and a restore take.
  perform 1 from accounts a where a.id = move_mask.to_account for no key update;
  if not found then raise exception 'there is no such account' using errcode = 'P0002'; end if;
  select c.owner, c.staff into its_owner, its_staff from characters c where c.id = move_mask.of_character for no key update;
  if not found then raise exception 'there is no such character' using errcode = 'P0002'; end if;
  if its_staff is not null then raise exception 'a staff character has no player to move from' using errcode = '22023'; end if;
  if its_owner = move_mask.to_account then raise exception 'that character is already that account''s' using errcode = '22023'; end if;
  if move_mask.at is null or not isfinite(move_mask.at) then raise exception 'a move names its time' using errcode = '22023'; end if;
  if exists (select 1 from character_owners o where o."character" = move_mask.of_character and o.from_at >= move_mask.at) then
    raise exception 'a move is later than the character''s latest' using errcode = '22023';
  end if;
  -- One statement, so that the two tables agree at its end even where the caller has set the constraints immediate.
  with put as (
    insert into character_owners ("character", owner, from_at, cause_act)
    values (move_mask.of_character, move_mask.to_account, move_mask.at, move_mask.cause)
    returning "character"
  )
  update characters c set owner = move_mask.to_account from put where c.id = put."character";
end $$;

-- A mask has at most one open stay. The character's row is taken first, so of two inserts at once the second reads the first's.
create function pound_stays_one_open() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from characters c where c.id = new."character" for no key update;
  if waiting(new."character") then raise exception 'that character already has an open stay' using errcode = '23505'; end if;
  return new;
end $$;
create trigger pound_stays_one_open before insert on pound_stays for each row execute function pound_stays_one_open();

create or replace function characters_within_cap() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare cap integer := (setting('charactersPerPlayer'))::integer;
declare held integer;
begin
  if new.owner is null then return new; end if;
  perform 1 from accounts where id = new.owner for no key update;
  select count(*) into held from characters where owner = new.owner and retired_at is null and not waiting(id);
  if held >= cap then
    raise exception 'a player runs at most % characters', cap using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger characters_within_cap_on_move before update of owner on characters
  for each row when (new.owner is distinct from old.owner) execute function characters_within_cap();

create or replace function restore_character(of_character uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  its_owner uuid;
  cap integer := (setting('charactersPerPlayer'))::integer;
begin
  perform only_admins('restores a character');
  perform 1 from characters where id = of_character and retired_at is not null;
  if not found then
    if exists (select 1 from characters where id = of_character) then raise exception 'that character is not retired' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    raise exception 'there is no such character' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  select owner into its_owner from characters where id = of_character;
  if its_owner is not null then
    -- The roster's lock, as a creation takes it (characters_within_cap): a restore and a creation at
    -- once count one after the other, so they never fill a roster past its cap together.
    perform 1 from accounts where id = its_owner for no key update;
    if (select count(*) from characters where owner = its_owner and retired_at is null and not waiting(id)) >= cap then
      raise exception 'its player already runs % characters; one retired frees a slot', cap using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
  end if;
  update characters set retired_at = null where id = of_character;
  return jsonb_build_object('character', of_character, 'retired', false);
end $$;

revoke execute on function characters_first_owner(), character_owner_agrees(), pound_stays_one_open() from public, anon, authenticated, service_role;
revoke execute on function held_by(uuid, uuid, timestamptz), stretches_of(uuid), waiting(uuid), move_mask(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function held_by(uuid, uuid, timestamptz), stretches_of(uuid), waiting(uuid), move_mask(uuid, uuid, uuid, timestamptz) to service_role;
