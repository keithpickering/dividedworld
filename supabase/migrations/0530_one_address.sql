-- One address, one login: the fold, the key that holds it, the door's counter and its check
-- (docs/plans/2026-12-18-one-account-design.md, sections 2 and 3; plan Task 1).
--
-- An address that spells one mailbox many ways ('name+a@gmail.com', 'n.a.me@googlemail.com') is one
-- person's door to many logins. fold_address names the mailbox: lowercased and trimmed, the local part cut at
-- its first '+', 'googlemail.com' read as 'gmail.com', and for 'gmail.com' the local part's dots dropped. The split
-- is at the last '@', so a quoted local part with an '@' in it stays whole. The fold lives in SQL alone: Auth's insert
-- is the one place a login is made, and a second copy of the fold in TypeScript is a second opinion that drifts.
--
-- login_keys holds one row for each login whose fold is held, written by a trigger on auth.users after an insert and
-- after an update of email. The unique constraint on `key` is the race guard: two sign-ups at once for two spellings
-- of one mailbox cannot both pass a read-then-write check, but only one can pass the constraint, and the trigger lets
-- its unique violation stand, so Auth's insert fails and leaves no login. The key is a plain SHA-256 digest of the
-- fold, because it must be the same on every call and every database (the unique constraint, the export, and the door's
-- counter all compare it) and is no secret: the address is already the login's own column. The door's IP key is the
-- opposite case, an HMAC made in the edge function with a secret, because an IP address has so few values that a plain
-- digest of one is reversed by trying them all; this migration only counts the key it is given.
--
-- Backfill: every login present when this runs gets its key, oldest created_at first. A login whose fold is
-- already held gets no row, and when both logins have accounts the pair is recorded as a known link (by null), the
-- way an admin's "known and allowed" is: the community already lives with them. It never fails on a collision.
--
-- register_attempts is the door's hourly counter, one row for each key for each request, counted under one advisory
-- lock for each key, taken in sorted order, so two requests on one key at once cannot both pass a count under the limit
-- while requests on other keys never queue behind them. The two keys are the IP key (door.perIp, asks from one IP an
-- hour) and the address's fold with that IP key (door.perAddress, asks for one address from one IP, an hour; #2275). An
-- address is never counted alone, so nobody who knows it can hold its owner out from elsewhere; with no IP key it is not
-- counted, and Auth's per-address interval and the project's email cap (#2278) bound the mail to one address.
-- door_check says which kind of address asked
-- and raises one door flag on the login that holds a variant's fold, whether or not its account is open (#2014: a login that signed in and never
-- opened its account still holds its key, and the newcomer's email promises an admin can act). A door flag, like every state, ends: by an admin's close
-- (link_flag_closes), and the next variant after it raises a new one.
--
-- A second person whose address folds into someone else's (a provider that does not alias `+`, so `j+x@corp.example` is
-- not `j@corp.example`'s mailbox) is held at the door like a sock, and the variant email tells them to reply. Their way out
-- (design section 9; #2007) is address_allowances: an admin, acting on the holder's open door flag (allow_door_address, 0531),
-- writes the one exact address they replied from, lowercased and trimmed, against the holder's login (its account, once it has one). That exact address
-- is then let through both holds: login_keys_hold lets Auth make its login, holding no key (as a login the backfill left
-- keyless holds none), and door_check answers it 'none', as for any address, so a code is sent and no flag raised. Every
-- other spelling of the mailbox is still a variant. The allowance binds to the holder: it lets an address through only while
-- the holder's login holds the fold, so it never frees a fold that someone else has come to hold. The fold key is not stored
-- beside the address: it is address_key(address) on every read, so there is no second copy to drift from the fold. When the
-- newcomer's account opens (open_account, 0531), or the holder's if that opens last, the pair is a known link and the allowance's use is a row of
-- address_allowance_uses, written once, so an allowance is never edited. An unused allowance is the admin's to remove; a
-- used one stays (its address has a login), and the known link it became is removed as any known link is.
--
-- Nothing here is reachable by a player: row-level security is on and every grant revoked on the seven tables, and the
-- functions are for service_role (the edge function) alone.

create function fold_address(address text) returns text
language plpgsql immutable set search_path = pg_temp as $$
declare
  s text := lower(btrim(address, E' \t\r\n'));
  at_pos integer;
  local_part text;
  domain_part text;
begin
  if s is null then return null; end if;
  at_pos := length(s) - position('@' in reverse(s)) + 1;
  if position('@' in s) = 0 then return s; end if;
  local_part := split_part(left(s, at_pos - 1), '+', 1);
  domain_part := substr(s, at_pos + 1);
  if domain_part = 'googlemail.com' then domain_part := 'gmail.com'; end if;
  if domain_part = 'gmail.com' then local_part := replace(local_part, '.', ''); end if;
  return local_part || '@' || domain_part;
end $$;

create table login_keys (login uuid primary key references auth.users (id) on delete cascade, key text not null unique);

create table known_links (a uuid not null references accounts (id), b uuid not null references accounts (id),
  at timestamptz not null default now(), by uuid references accounts (id), primary key (a, b), check (a < b));
-- door_check reads a holder's known links from either side: by (a, b)'s key for a, by this one for b.
create index known_links_b on known_links (b);

-- `a` names a login, not an account: accounts.id is auth.users.id, so for every flag but a door flag the two are one uuid (the signals read only
-- accounts), and a door flag may name a login that has signed in and never opened its account (#2014), which still holds its key. The account is read
-- by that id at read time (admin_links), so a flag is never updated when the account opens.
create table link_flags (id bigint generated always as identity primary key, a uuid not null references auth.users (id),
  b uuid references accounts (id), signal text not null, evidence jsonb not null default '{}', at timestamptz not null default now());
-- The open-flag guards read flags by pair and signal (note_network, flag_vote_feeding, close_link_flag's pair close) or by account and the
-- 'door' signal (door_check), and flags are never deleted, so without these each guard would read every flag ever raised.
create index link_flags_pair_signal on link_flags (a, b, signal);
create index link_flags_door on link_flags (a) where signal = 'door';
create table link_flag_closes (flag bigint primary key references link_flags (id), as_ text not null, by uuid references accounts (id), at timestamptz not null default now());

-- An admin's allowance for one exact address against the login whose fold it shares (holder; its account may not be open yet), from that account's door flag; and its one use.
create table address_allowances (id bigint generated always as identity primary key,
  address text not null unique check (address <> '' and address = lower(btrim(address, E' \t\r\n'))),
  holder uuid not null references auth.users (id), flag bigint not null references link_flags (id), by uuid references accounts (id),
  at timestamptz not null default now());
create table address_allowance_uses (allowance bigint primary key references address_allowances (id), account uuid not null unique references accounts (id),
  at timestamptz not null default now());

create table register_attempts (key text not null, at timestamptz not null default now());
create index register_attempts_key_at on register_attempts (key, at);
-- The prune reads by age alone. Pruning only the asked keys' rows would keep each call to its own keys' few rows, but
-- would leave the rows of a key never asked again forever, so the table grows with every address ever tried. This index
-- makes the global prune cost the rows that expired and not the table's size: each row is deleted once, so the cost
-- is a constant for each request at any size.
create index register_attempts_at on register_attempts (at);

alter table login_keys enable row level security;
alter table known_links enable row level security;
alter table link_flags enable row level security;
alter table link_flag_closes enable row level security;
alter table register_attempts enable row level security;
alter table address_allowances enable row level security;
alter table address_allowance_uses enable row level security;
revoke all on login_keys, known_links, link_flags, link_flag_closes, register_attempts, address_allowances, address_allowance_uses from public, anon, authenticated;

create function address_key(address text) returns text
language sql immutable set search_path = public, extensions, pg_temp as $$
  select encode(extensions.digest(fold_address(address), 'sha256'), 'hex')
$$;

-- Security definer: Auth's own role makes the insert and has no right on public.
create function login_keys_hold() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if nullif(btrim(new.email, E' \t\r\n'), '') is null then
    delete from login_keys where login = new.id;
    return null;
  end if;
  -- A fold held by another login stands: Auth's insert fails on the unique key (which also settles two inserts at once). The one
  -- exception is a new login on an address an admin allowed against the login that holds the fold: it is let through holding no key.
  -- Only an insert: an existing login changing its email into an allowed address is refused as any variant is.
  if TG_OP = 'INSERT'
     and exists (select 1 from login_keys l where l.key = address_key(new.email) and l.login <> new.id)
     and exists (select 1 from address_allowances w join login_keys l on l.login = w.holder and l.key = address_key(new.email)
                 where w.address = lower(btrim(new.email, E' \t\r\n'))) then
    return null;
  end if;
  insert into login_keys (login, key) values (new.id, address_key(new.email))
  on conflict (login) do update set key = excluded.key;
  return null;
end $$;

-- On update only when the email changed: an Auth update that rewrites a row unchanged must not refuse a login the
-- backfill left keyless (its address folds into an older login's); that login signs in as before.
create trigger login_keys_hold after insert on auth.users
  for each row execute function login_keys_hold();
create trigger login_keys_hold_update after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function login_keys_hold();

-- The backfill, kept as a function so the build's own tests can run it again; it is repeatable and harmless to call, so it
-- stays callable by service_role (an admin's repair after a bulk import of logins).
create function login_keys_backfill() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u record;
  k text;
  holder uuid;
begin
  for u in select id, email from auth.users where nullif(btrim(email, E' \t\r\n'), '') is not null
    and not exists (select 1 from login_keys l where l.login = auth.users.id) order by created_at, id loop
    k := address_key(u.email);
    insert into login_keys (login, key) values (u.id, k) on conflict (key) do nothing;
    if not found then
      select login into holder from login_keys where key = k;
      if holder is not null and holder <> u.id
         and exists (select 1 from accounts where id = holder) and exists (select 1 from accounts where id = u.id) then
        insert into known_links (a, b, by) values (least(holder, u.id), greatest(holder, u.id), null) on conflict do nothing;
      end if;
    end if;
  end loop;
end $$;

select login_keys_backfill();

create function register_attempt(ip_key text, address text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  per_ip integer := coalesce((select (s.value ->> 'perIp')::integer from settings s where s.key = 'door' and jsonb_typeof(s.value -> 'perIp') = 'number'), 10);
  per_address integer := coalesce((select (s.value ->> 'perAddress')::integer from settings s where s.key = 'door' and jsonb_typeof(s.value -> 'perAddress') = 'number'), 3);
  address_k text := 'address:' || address_key(address) || '|' || ip_key;
begin
  -- With no IP key nothing is counted: the address is counted only for one IP (#2275).
  if ip_key is null then return true; end if;
  -- One lock for each key, taken in sorted order (so two asks cannot deadlock): two asks on one key queue and the second
  -- sees the first's row, while asks on unrelated keys never wait for each other.
  perform pg_advisory_xact_lock(hashtext(k)) from (select k from unnest(array[ip_key, address_k]) k order by k) keys;
  delete from register_attempts where at < now() - interval '1 hour';
  if (select count(*) from register_attempts where key = ip_key) >= per_ip then return false; end if;
  if (select count(*) from register_attempts where key = address_k) >= per_address then return false; end if;
  insert into register_attempts (key) values (ip_key), (address_k);
  return true;
end $$;

create function door_check(address text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  holding uuid;
  asked text := lower(btrim(address, E' \t\r\n'));
begin
  if nullif(btrim(address, E' \t\r\n'), '') is null then return 'none'; end if;
  -- GoTrue stores an address lowercased and trimmed, so the stored email is compared to the folded-in-case ask as it stands. That is
  -- a plain equality on email with is_sso_user = false, which is what Supabase's own users_email_partial_key (unique on (email) where
  -- is_sso_user = false) serves: one index probe, not a scan of every login. Wrapping the column in lower(btrim(...)) would reach no
  -- index on auth.users, which is not ours to alter. A login the backfill left without a login_keys row still answers here. A stored
  -- address that is not lowercase, or an SSO login, misses that probe. Two reads by primary key then answer 'same' for it, never a scan:
  -- the holder's own row, and each login on a known link with the holder (the backfill records a collision as one, so a login it left
  -- keyless is read there). What this does not cover: a login that holds no key, is stored in a form the probe misses, and has no known link
  -- with the holder (an admin removed the link, or its account did not exist when the backfill ran); its own address is then a variant.
  if exists (select 1 from auth.users where email = lower(btrim(address, E' \t\r\n')) and is_sso_user = false) then return 'same'; end if;
  select login into holding from login_keys where key = address_key(address);
  if holding is null then return 'none'; end if;
  if exists (select 1 from auth.users u where u.id = holding and lower(btrim(u.email, E' \t\r\n')) = lower(btrim(address, E' \t\r\n'))) then return 'same'; end if;
  if exists (select 1 from auth.users u where lower(btrim(u.email, E' \t\r\n')) = asked
             and u.id in (select k.b from known_links k where k.a = holding union all select k.a from known_links k where k.b = holding)) then return 'same'; end if;
  -- The one exact address an admin allowed against this holder asks as any address does: 'none', and no flag. One probe of the allowance's unique address.
  if exists (select 1 from address_allowances w where w.address = asked and w.holder = holding) then return 'none'; end if;
  -- One lock on the holding login, so two variant asks at once raise one flag.
  perform pg_advisory_xact_lock(hashtext(holding::text));
  if not exists (
    select 1 from link_flags f where f.a = holding and f.signal = 'door'
      and not exists (select 1 from link_flag_closes c where c.flag = f.id)) then
    insert into link_flags (a, signal) values (holding, 'door');
  end if;
  return 'variant';
end $$;

revoke execute on function fold_address(text), address_key(text), login_keys_hold(), login_keys_backfill(), register_attempt(text, text), door_check(text) from public, anon, authenticated, service_role;
grant execute on function fold_address(text), register_attempt(text, text), door_check(text), login_keys_backfill() to service_role;
