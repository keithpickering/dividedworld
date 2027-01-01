-- A player's connected accounts: a Bluesky / atproto or Discord account they can sign in with
-- (docs/plans/2027-01-01-connected-accounts-design.md, sections 2, 4 and 8; plan Task 2).
--
-- A connection ties a provider's permanent id (`subject`: a DID or a Discord user id) to an account here: one of each
-- provider for an account, and one account for a subject. `fingerprint` is the edge function's keyed digest of the
-- subject, made with a secret there; this only compares and keeps it. Nothing else of the provider's account is kept.
-- `provider` is checked by its shape and not against a list, so that a later adapter needs no migration.
--
-- An attempt is one trip to a provider, ten minutes, kept under digests of the provider's `state` and of a secret the
-- browser holds. A claim is a connection waiting for its player to prove their email address, an hour. A parting is a
-- disconnect, kept for `linkSignals.networkDays` (default 30) days so that moving a subject from one account to another
-- is seen. Lapsed attempts and claims are removed as new ones are written, and old partings as a disconnect writes one,
-- by an indexed time.
--
-- A 'connection' flag (link_flags, 0531) is raised for a pair of accounts when one tries a subject the other holds, or
-- connects one the other parted from: for an admin to read, never a ruling, and the move itself is allowed. Its
-- evidence names the provider and never the subject.
--
-- Nothing here is reachable by a player: row-level security is on and every grant revoked on the four tables, the
-- functions are for service_role (the edge function) alone, and the player's own read, my_connections, is granted to
-- nobody yet.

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
revoke all on connections, connection_attempts, connection_claims, connection_partings from public, anon, authenticated, service_role;

-- The outbox's templates (0545) with the two that tell a player a way to sign in was connected or disconnected.
alter table mail_outbox drop constraint mail_outbox_template_check;
alter table mail_outbox add constraint mail_outbox_template_check
  check (template in ('reportRead', 'nudge', 'hidden', 'hiddenUntilEdited', 'hiddenMoved', 'suspended', 'banned', 'lifted', 'linkFlags', 'signInConnected', 'signInDisconnected'));

-- The door's counter (register_attempt, 0530) for a trip to a provider, which is the one call a stranger can make that sends requests elsewhere:
-- three times door.perIp asks an hour for one network, under a key of its own, so that it never spends the door's. With no IP key nothing is counted.
create function connection_counted(ip_key text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  most integer := 3 * coalesce((select (s.value ->> 'perIp')::integer from settings s where s.key = 'door' and jsonb_typeof(s.value -> 'perIp') = 'number'), 10);
  counted text := 'connect|' || connection_counted.ip_key;
begin
  if connection_counted.ip_key is null then return true; end if;
  perform pg_advisory_xact_lock(hashtext(counted));
  delete from register_attempts r where r.at < now() - interval '1 hour';
  if (select count(*) from register_attempts r where r.key = counted) >= most then return false; end if;
  insert into register_attempts (key) values (counted);
  return true;
end $$;

create function begin_connection(state_key text, hold_key text, provider text, purpose text, account uuid, data jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from connection_attempts a where a.expires_at <= now();
  insert into connection_attempts (state_key, hold_key, provider, purpose, account, data, expires_at)
  values (begin_connection.state_key, begin_connection.hold_key, begin_connection.provider, begin_connection.purpose, begin_connection.account,
    begin_connection.data, now() + interval '10 minutes');
end $$;

-- The attempt, once. Another's hold finds nothing and leaves the row, so that a stranger who has seen a `state` cannot end the player's attempt.
-- One delete, so that of two takes at once one gets it.
create function take_connection(state_key text, hold_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  taken jsonb;
begin
  delete from connection_attempts a
  where a.state_key = take_connection.state_key and a.hold_key = take_connection.hold_key and a.expires_at > now()
  returning jsonb_build_object('provider', a.provider, 'purpose', a.purpose, 'account', a.account, 'data', a.data) into taken;
  return taken;
end $$;

-- The login a connected subject signs in, with its address as Auth holds it now; null where nobody holds the subject.
create function connection_login(provider text, subject text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (select jsonb_build_object('login', u.id, 'email', u.email) from connections c join auth.users u on u.id = c.account
    where c.provider = connection_login.provider and c.subject = connection_login.subject);
end $$;

create function hold_claim(claim_key text, provider text, subject text, fingerprint text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from connection_claims k where k.expires_at <= now();
  insert into connection_claims (claim_key, provider, subject, fingerprint, expires_at)
  values (hold_claim.claim_key, hold_claim.provider, hold_claim.subject, hold_claim.fingerprint, now() + interval '1 hour');
end $$;

-- 'connected'; 'same' where this account holds this subject already; 'held' where another account does; 'full' where this account holds another
-- subject of the provider. 'held' is answered before 'full', so that the pair is flagged whatever the account has connected.
--
-- Two calls at once take turns under advisory locks, taken in one order by everything that takes more than one of them, so that no two wait on each
-- other: the subject's, then the account's for that provider, then the link signals' (the one note_network and flag_vote_feeding take, 0531). The
-- first two are in lock spaces of their own (the two-number form, one class each). So the second of two calls reads what the first committed, and
-- neither reaches a unique constraint. disconnect_account takes the first two in the same order.
create function connect_account(account uuid, provider text, subject text, fingerprint text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  days integer := coalesce((select (s.value ->> 'networkDays')::integer from settings s where s.key = 'linkSignals' and jsonb_typeof(s.value -> 'networkDays') = 'number'), 30);
  mine text;
  holder uuid;
  others uuid[];
  outcome text;
begin
  perform refuse_if_barred(connect_account.account);
  perform pg_advisory_xact_lock(hashtext('connection_subject'), hashtext(connect_account.provider || ':' || connect_account.subject));
  perform pg_advisory_xact_lock(hashtext('connection_account'), hashtext(connect_account.account::text || ':' || connect_account.provider));
  select c.subject into mine from connections c where c.account = connect_account.account and c.provider = connect_account.provider;
  if mine = connect_account.subject then return 'same'; end if;
  select c.account into holder from connections c where c.provider = connect_account.provider and c.subject = connect_account.subject;

  if holder is not null then
    others := array[holder];
    outcome := 'held';
  elsif mine is not null then
    return 'full';
  else
    insert into connections (account, provider, subject, fingerprint)
    values (connect_account.account, connect_account.provider, connect_account.subject, connect_account.fingerprint);
    insert into mail_outbox (account, template, facts)
    values (connect_account.account, 'signInConnected', jsonb_build_object('provider', connect_account.provider));
    -- A move: the accounts this subject has parted from lately.
    others := array(select p.account from connection_partings p
      where p.fingerprint = connect_account.fingerprint and p.provider = connect_account.provider and p.at >= now() - days * interval '1 day');
    outcome := 'connected';
  end if;

  if exists (select 1 from unnest(others) o(id) where o.id <> connect_account.account) then
    perform pg_advisory_xact_lock(hashtext('link_signals'));
    -- A parting may name an account that is gone; a flag names only accounts there are.
    with pairs as (
      select distinct least(x.id, connect_account.account) as a, greatest(x.id, connect_account.account) as b
      from unnest(others) o(id) join accounts x on x.id = o.id
      where o.id <> connect_account.account
    )
    insert into link_flags (a, b, signal, evidence)
    select p.a, p.b, 'connection', jsonb_build_object('provider', connect_account.provider) from pairs p
    where not exists (select 1 from known_links k where k.a = p.a and k.b = p.b)
      and not exists (select 1 from link_flags f where f.signal = 'connection' and f.a = p.a and f.b = p.b
        and not exists (select 1 from link_flag_closes c where c.flag = f.id));
  end if;
  return outcome;
end $$;

-- The claim, once, and what connecting it answered; null where there is none or it lapsed. A refusal (a barred account) rolls the delete back, so
-- the claim is not spent.
create function claim_connection(account uuid, claim_key text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  k connection_claims;
begin
  delete from connection_claims c where c.claim_key = claim_connection.claim_key and c.expires_at > now() returning c.* into k;
  if not found then return null; end if;
  return jsonb_build_object('provider', k.provider, 'outcome', connect_account(claim_connection.account, k.provider, k.subject, k.fingerprint));
end $$;

-- True where there was a connection to remove. The subject's lock is taken first, as connect_account takes it, so that a connect of the same
-- subject by another account waits for this and sees the move. The subject is read before the lock, so one that changes in between is removed
-- under the account's lock alone, which is enough to keep one connect and one disconnect of an account from crossing.
create function disconnect_account(account uuid, provider text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  days integer := coalesce((select (s.value ->> 'networkDays')::integer from settings s where s.key = 'linkSignals' and jsonb_typeof(s.value -> 'networkDays') = 'number'), 30);
  parted text;
begin
  perform pg_advisory_xact_lock(hashtext('connection_subject'), hashtext(c.provider || ':' || c.subject))
  from connections c where c.account = disconnect_account.account and c.provider = disconnect_account.provider;
  perform pg_advisory_xact_lock(hashtext('connection_account'), hashtext(disconnect_account.account::text || ':' || disconnect_account.provider));
  delete from connections c where c.account = disconnect_account.account and c.provider = disconnect_account.provider returning c.fingerprint into parted;
  if not found then return false; end if;
  delete from connection_partings p where p.at < now() - days * interval '1 day';
  insert into connection_partings (fingerprint, provider, account) values (parted, disconnect_account.provider, disconnect_account.account);
  insert into mail_outbox (account, template, facts)
  values (disconnect_account.account, 'signInDisconnected', jsonb_build_object('provider', disconnect_account.provider));
  return true;
end $$;

-- The caller's own connections, each as its provider and date, oldest first. Granted to nobody here: the migration that opens the feature grants it.
create function my_connections() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('provider', c.provider, 'at', c.at) order by c.at, c.provider)
    from connections c where c.account = auth.uid()), '[]'::jsonb);
end $$;

revoke execute on function connection_counted(text), begin_connection(text, text, text, text, uuid, jsonb), take_connection(text, text),
  connection_login(text, text), hold_claim(text, text, text, text), connect_account(uuid, text, text, text), claim_connection(uuid, text),
  disconnect_account(uuid, text), my_connections() from public, anon, authenticated, service_role;
grant execute on function connection_counted(text), begin_connection(text, text, text, text, uuid, jsonb), take_connection(text, text),
  connection_login(text, text), hold_claim(text, text, text, text), connect_account(uuid, text, text, text), claim_connection(uuid, text),
  disconnect_account(uuid, text) to service_role;
