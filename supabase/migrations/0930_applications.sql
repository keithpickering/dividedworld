-- An application waits by address, and the first sign-in opens the account with its character (docs/plans/2026-12-30-short-application-plan.md, Task 3; design
-- docs/plans/2026-12-30-short-application-design.md, sections 3 to 5 and 8).
-- The front door's form is written to `applications`, one row an address, by the `account` Edge Function (the service role) through save_application, for every address
-- alike, whether it has a login or not: the name, class and pronouns the form chose, the invite as invite_hash holds one, the conduct version, and a date seven days on.
-- open_account reads the row of the caller's address when it opens a new account and makes the character by create_character. Neither function's answer says anything about the
-- address: save_application answers nothing, and open_account's answer is as it was.
-- A class has no foreign key: an instance may drop one while a row waits, and the opening then marks the row.
-- Ways out. A row waiting (account null) is used by its address's first sign-in, replaced by a later form, deleted when an account that exists signs in with that address,
-- or lapses in seven days. A row marked with an account (the character was refused: the name taken, or a class or pronouns gone) is deleted when that account makes any
-- character, is deleted with the account, or lapses in seven days; meanwhile New character is open to the player as always. Every save deletes the lapsed rows.
-- No client can read or write the table. The one read, my_application(), answers a player about their own marked row, and is granted to nobody until the lift (0950).
-- A busy instance: one row for each address that applied in the last seven days, read by its address or its account; each lapsed row is deleted once, found by the index
-- on its date. A sign-in reads one more row by key.

create table applications (
  address text primary key,
  name text not null,
  class text not null,
  pronouns jsonb,
  invite_hash text,
  conduct integer,
  account uuid references accounts on delete cascade,
  expires_at timestamptz not null
);
create index applications_expires_at on applications (expires_at);
-- my_application, create_character's delete and the accounts cascade read a marked row by its account.
create index applications_account on applications (account) where account is not null;
alter table applications enable row level security;
revoke all on applications from public, anon, authenticated, service_role;

-- Hold an application for an address, in place of the one before it. The payload's keys: address, name, class, pronouns, invite, conduct. A live marked row is left as it
-- is. It answers nothing. An error says only that it failed: Postgres's own would carry the row (an address beside a class) into the logs.
-- The write comes before the sweep, and the sweep skips what another holds: a save waits only while it holds no row, so two at once cannot deadlock.
create function save_application(payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into applications as a (address, name, class, pronouns, invite_hash, conduct, expires_at)
  values (lower(btrim(payload ->> 'address', E' \t\r\n')), btrim(payload ->> 'name', ' '), payload ->> 'class', nullif(payload -> 'pronouns', 'null'::jsonb),
    case when coalesce(payload ->> 'invite', '') <> '' then invite_hash(payload ->> 'invite') end, (payload ->> 'conduct')::integer, now() + interval '7 days')
  on conflict (address) do update set name = excluded.name, class = excluded.class, pronouns = excluded.pronouns, invite_hash = excluded.invite_hash,
    conduct = excluded.conduct, account = null, expires_at = excluded.expires_at
  where a.account is null or a.expires_at <= now();
  delete from applications where address in (select a.address from applications a where a.expires_at <= now() for update skip locked);
exception when others then
  raise exception 'the application could not be saved' using errcode = sqlstate;
end $$;

-- Whether no character holds a name, or one that looks like it: the uniqueness create_character relies on (name_key, name_look: 0011), over characters alone, never over
-- applications, which would say that somebody applied.
create function name_open(name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from characters c where c.name_key = name_skeleton(btrim(name_open.name, ' ')) or c.name_look = name_look(btrim(name_open.name, ' ')))
$$;

-- The caller's own marked application: its name, class and pronouns, for New character to fill in. Null where there is none or it has lapsed.
-- Granted to NOBODY here: the lift (0950) grants it.
create function my_application() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('name', a.name, 'class', a.class, 'pronouns', a.pronouns) from applications a where a.account = auth.uid() and a.expires_at > now()
$$;

revoke execute on function save_application(jsonb), name_open(text), my_application() from public, anon, authenticated, service_role;
grant execute on function save_application(jsonb), name_open(text) to service_role;

-- open_account (0531), with the application: everything it did it still does, in the same order and with the same answer.
create or replace function open_account(code text, conduct_version integer default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := auth.uid();
  mode text := setting('registrationMode') #>> '{}';
  spent bigint;
  app applications%rowtype;
  want_conduct integer := open_account.conduct_version;
  refused text;
begin
  if caller is null or not exists (select 1 from auth.users where id = caller) then
    raise exception 'sign in first' using hint = 'kayfabb.refusal', errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext('kayfabb.open_account'), hashtext(caller::text));
  -- An account that is open makes nothing from a waiting application for its address (a stranger's form, or its own sent again): the row goes. A marked row stays.
  if exists (select 1 from accounts where id = caller) then
    delete from applications a where a.address = (select lower(btrim(u.email, E' \t\r\n')) from auth.users u where u.id = caller) and a.account is null;
    return jsonb_build_object('account', caller, 'opened', false);
  end if;
  -- A newcomer on an allowed address also takes the holder's opening lock, before anything is read: otherwise, with both opening at once, neither
  -- sees the other's row and nothing ever writes the known link. Taken before the invite row, so two logins never wait on each other in a ring.
  perform pg_advisory_xact_lock(hashtext('kayfabb.open_account'), hashtext(w.holder::text)) from address_allowances w
  where w.address = (select lower(btrim(u.email, E' \t\r\n')) from auth.users u where u.id = caller) and w.holder <> caller;
  if mode = 'closed' then raise exception 'registration is closed' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  -- The application waiting for this login's address, where one does: the newcomer's latest word, so its invite is tried before the code argument and its conduct
  -- version comes before the argument, which Auth keeps from the login's first request.
  select * into app from applications a
  where a.address = (select lower(btrim(u.email, E' \t\r\n')) from auth.users u where u.id = caller) and a.account is null and a.expires_at > now() for update;
  want_conduct := coalesce(app.conduct, want_conduct);
  if mode = 'invite' then
    select id into spent from invites where code_hash = app.invite_hash and used_by is null and expires_at > now() for update;
    if spent is null then
      select id into spent from invites where code_hash = invite_hash(coalesce(code, '')) and used_by is null and expires_at > now() for update;
    end if;
    if spent is null then raise exception 'that invite opens nothing' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  end if;
  insert into accounts (id) values (caller);
  if spent is not null then update invites set used_by = caller, used_at = now() where id = spent; end if;
  insert into conduct_acceptances (account, version)
  select caller, want_conduct from settings s
  where s.key = 'conductVersion' and want_conduct is not null and (s.value #>> '{}')::integer = want_conduct
  on conflict do nothing;
  -- One probe of the allowance's unique address, by the login's own address. The use is written when the newcomer's account opens; the known link
  -- needs both accounts, so it is made now if the holder's account is open, and otherwise when the holder's account opens (the next statement).
  insert into address_allowance_uses (allowance, account)
  select w.id, caller from address_allowances w
  where w.address = (select lower(btrim(u.email, E' \t\r\n')) from auth.users u where u.id = caller) and w.holder <> caller
    and not exists (select 1 from address_allowance_uses x where x.allowance = w.id);
  insert into known_links (a, b, by)
  select least(w.holder, u.account), greatest(w.holder, u.account), w.by
  from address_allowance_uses u join address_allowances w on w.id = u.allowance
  where (u.account = caller or w.holder = caller)
    and exists (select 1 from accounts x where x.id = w.holder) and exists (select 1 from accounts y where y.id = u.account)
  on conflict do nothing;
  -- The character, by New character itself (it reads this caller, who now has an account). Where it refuses (the name taken meanwhile, or a class or pronouns the
  -- instance no longer has), only the character is rolled back and the row is marked with the account, for New character to be filled from. Any other error is raised,
  -- and the whole opening with it.
  if app.address is not null then
    begin
      perform create_character(app.name, app.class, app.pronouns);
      delete from applications a where a.address = app.address;
    exception when others then
      get stacked diagnostics refused = pg_exception_hint;
      if refused is distinct from 'kayfabb.refusal' then raise; end if;
      update applications a set account = caller where a.address = app.address;
    end;
  end if;
  return jsonb_build_object('account', caller, 'opened', true);
end $$;
revoke execute on function open_account(text, integer) from public, anon, authenticated;
grant execute on function open_account(text, integer) to authenticated;

-- create_character (0436), and it deletes the caller's marked application.
create or replace function create_character(name text, class text, pronouns jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  named text := btrim(name, ' ');
  made uuid;
  at timestamptz;
begin
  if named is null or char_length(named) not between 1 and 40 then
    raise exception 'a name is 1 to 40 characters' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A name nobody's can be made to look like: unique whatever its case or script (0011), and holding no
  -- invisible, control or direction character and no space but a single one. The same set as
  -- engine/rules/actions.ts's NAME_HIDDEN.
  if named ~ '[\u0001-\u001f\u007f- ­͏؜ᅟᅠ ឴឵᠋-᠎ -‏ -  -⁯　ㅤ︀-️﻿ﾠ￰-￿⠀\U0001d173-\U0001d17a\U000e0000-\U000e0fff]' or named like '%  %' then
    raise exception 'a name can hold letters, marks, digits, symbols and single spaces, nothing hidden' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if not exists (select 1 from class_kinds where key = class) then
    raise exception 'there is no class "%"', class using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if create_character.pronouns is not null and not pronouns_hold(pronouns_lowered(create_character.pronouns)) then
    raise exception 'pronouns are five words of 1 to 12 letters' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  begin
    -- A character is active from the moment it is made: debuted in the insert itself, at its creation (both are the transaction's now()).
    insert into characters (owner, name, debuted_at) values (caller, named, now())
    returning id, created_at into made, at;
  exception when unique_violation then
    raise exception 'that name is taken' using hint = 'kayfabb.refusal', errcode = '23505';
  end;
  insert into class_history (character, class_key, started_at) values (made, class, at);
  insert into character_profiles (character, pronouns) values (made, coalesce(pronouns_lowered(create_character.pronouns), new_pronouns()));
  -- The account's welcome pack (0377), sealed, where `startingPack` names a fixed pack: the same insert for every character, and the unique index (one per account) does nothing for a second, so a retry,
  -- a second character and two made at once grant once, and the answer below is the same shape whether or not a pack was granted.
  insert into packs (account, pack, price, contents, source)
  select caller, k.key, 0, k.contents, 'welcome' from pack_kinds k where k.key = welcome_pack_kind()
  on conflict (account) where source = 'welcome' do nothing;
  -- A character made: what the account's application kept to fill New character from has been used or passed over.
  delete from applications a where a.account = caller;
  return jsonb_build_object('id', made, 'name', named, 'class', class);
end $$;
revoke execute on function create_character(text, text, jsonb) from public, anon;
grant execute on function create_character(text, text, jsonb) to authenticated;
