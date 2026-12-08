-- Applications, and opening an account from one (docs/plans/2026-12-05-fighter-application-plan.md, Task 5 and the amendment of 2026-12-08; design docs/plans/2026-12-05-fighter-application-design.md,
-- sections 2 to 2.2 and 5).
-- A person who fills in the front door's application is held in `applications` until their code is used: the character's name, class, pronouns and profile fields, the invite and conduct version
-- the form carried, the theme the form's options chose (null for none), a status (`received`, `opened`) and an expiry (`applicationLifetime`, set in 0482). The row is the engine's own and no
-- API role reads or writes it: the `account` Edge Function (the service role) writes it through save_application, and the player reads their own unexpired, unopened row through my_application().
-- The row is written for every address alike, whether it has a login or not (design section 5), and `address` is lowercased and trimmed so a retry in another case is the same row.
-- open_account (0341) reads the caller's row by their login's address once the account is open. Where the name is open it makes the character as New character does, by create_character itself (the
-- latest definition, 0436: active at once, loudness announced, the welcome pack), and the bio through set_profile_fields, then marks the row `opened`. Where the account already existed it drops the row and
-- makes nothing. Where the name is taken it opens the account and leaves the row, for New character to fill in from my_application(). Where the application expired it opens the account and makes nothing.
-- A theme goes into account_preferences only for an account this call made, never over an existing row.
-- Ways out: every row ends by itself (expiry; every save sweeps all expired rows, so the table holds at most a lifetime's submissions), by opening, or by the player's dismiss_application().
-- Nothing a response says depends on whether an address has an account: save_application answers nothing, and open_account's answer is as it was.
-- A busy instance: one row per address submitted, keyed by address; the sweep is a delete of expired rows, bounded by a lifetime's submissions.

create table applications (
  address text primary key check (address = lower(btrim(address)) and address <> ''),
  name text,
  class text references class_kinds (key),
  pronouns jsonb,
  fields jsonb not null default '{}'::jsonb check (jsonb_typeof(fields) = 'object'),
  -- The invite the applicant carried, as invites.code_hash holds a code (invite_hash), never as written.
  invite_hash text,
  conduct integer,
  -- A theme's key, in the pattern account_preferences.theme and set_preferences hold; null is none.
  theme text check (theme ~ '^[a-z][a-z0-9-]{0,39}$'),
  status text not null default 'received' check (status in ('received', 'opened')),
  expires_at timestamptz not null
);
alter table applications enable row level security;
revoke all on applications from public, anon, authenticated, service_role;
create index applications_expires on applications (expires_at);

-- How long an application waits: the setting, or a week where an instance has not set it.
create function application_lifetime() returns interval
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(span_interval((select value from settings where key = 'applicationLifetime')), interval '7 days')
$$;
revoke execute on function application_lifetime() from public, anon, authenticated;

-- Hold an application for an address, replacing the one before it, after sweeping every expired row. The payload's keys: address, name, class, pronouns, fields, invite, conduct, theme.
create function save_application(payload jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  addr text := lower(btrim(payload ->> 'address'));
begin
  if jsonb_typeof(payload) is distinct from 'object' or addr is null or addr = '' then
    raise exception 'an application names the address it is for' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  delete from applications where expires_at <= now();
  insert into applications as a (address, name, class, pronouns, fields, invite_hash, conduct, theme, status, expires_at)
  values (addr, btrim(payload ->> 'name'), payload ->> 'class', nullif(payload -> 'pronouns', 'null'::jsonb), coalesce(nullif(payload -> 'fields', 'null'::jsonb), '{}'::jsonb),
    case when coalesce(payload ->> 'invite', '') <> '' then invite_hash(payload ->> 'invite') end, (payload ->> 'conduct')::integer, payload ->> 'theme', 'received', now() + application_lifetime())
  on conflict (address) do update set name = excluded.name, class = excluded.class, pronouns = excluded.pronouns, fields = excluded.fields, invite_hash = excluded.invite_hash,
    conduct = excluded.conduct, theme = excluded.theme, status = 'received', expires_at = excluded.expires_at;
end $$;
revoke execute on function save_application(jsonb) from public, anon, authenticated;
grant execute on function save_application(jsonb) to service_role;

-- Whether no existing character holds a name, or one that looks like it: the uniqueness create_character relies on (name_key, name_look: 0011), over characters alone, never over applications.
create function name_open(name text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from characters c where c.name_key = name_skeleton(btrim(name_open.name, ' ')) or c.name_look = name_look(btrim(name_open.name, ' ')))
$$;
revoke execute on function name_open(text) from public, anon, authenticated;
grant execute on function name_open(text) to service_role;

-- The caller's own application, while it waits: its name, class, pronouns and fields, for New character to fill in. Null where there is none, or it is expired or already opened.
create function my_application() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
begin
  return (
    select jsonb_build_object('name', a.name, 'class', a.class, 'pronouns', a.pronouns, 'fields', a.fields)
    from applications a join auth.users u on lower(btrim(u.email)) = a.address
    where u.id = auth.uid() and a.status = 'received' and a.expires_at > now()
  );
end $$;
revoke execute on function my_application() from public, anon;
grant execute on function my_application() to authenticated;

-- Delete the caller's own application, once New character has made the character from it.
create function dismiss_application() returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from applications a using auth.users u where u.id = auth.uid() and lower(btrim(u.email)) = a.address
$$;
revoke execute on function dismiss_application() from public, anon;
grant execute on function dismiss_application() to authenticated;

-- open_account (0341), with the application step: everything it did it still does, in the same order and with the same answer.
create or replace function open_account(code text, conduct_version integer default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := auth.uid();
  mode text := setting('registrationMode') #>> '{}';
  spent bigint;
  addr text;
  app applications%rowtype;
  want_conduct integer := open_account.conduct_version;
begin
  if caller is null or not exists (select 1 from auth.users where id = caller) then
    raise exception 'sign in first' using hint = 'kayfabb.refusal', errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext('kayfabb.open_account'), hashtext(caller::text));
  select lower(btrim(u.email)) into addr from auth.users u where u.id = caller;
  if exists (select 1 from accounts where id = caller) then
    -- The address already has its account: the application row has nothing to do, and nothing is made from it.
    delete from applications where address = addr;
    return jsonb_build_object('account', caller, 'opened', false);
  end if;
  if mode = 'closed' then raise exception 'registration is closed' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  -- The application, where one waits (unexpired and received), is the applicant's latest submission: its invite and conduct version come ahead of the code argument and the login's own, which Auth
  -- keeps from the login's first request and so may be stale. With none, the code and version are as they were. An application's invite that opens nothing never blocks the code argument.
  select * into app from applications a where a.address = addr and a.status = 'received' and a.expires_at > now() for update;
  if found then want_conduct := coalesce(app.conduct, want_conduct); end if;
  if mode = 'invite' then
    -- The application's invite first; where it opens nothing (spent, expired, or none), the code argument as before. Whichever opens is the one spent.
    if app.invite_hash is not null then
      select id into spent from invites where code_hash = app.invite_hash and used_by is null and expires_at > now() for update;
    end if;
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
  -- The account is new, so it has no preferences row yet and the theme the form chose becomes its first.
  if app.address is not null then
    if app.theme is not null then
      insert into account_preferences (account, theme) values (caller, app.theme) on conflict (account) do nothing;
    end if;
    if app.name is not null and app.class is not null and name_open(app.name) then
      begin
        -- create_character reads the caller from auth.uid(), which is this caller and now has its account.
        declare made uuid := (create_character(app.name, app.class, app.pronouns) ->> 'id')::uuid;
        begin
          if app.fields <> '{}'::jsonb then perform set_profile_fields(made, app.fields); end if;
          update applications a set status = 'opened' where a.address = addr;
        end;
      exception when unique_violation or invalid_parameter_value or string_data_right_truncation then
        -- The name was taken in between (create_character's own refusal, not any other conflict), or the instance's class, pronouns or fields no longer hold: nothing was made, and the row stays for New character.
        if sqlstate = '23505' and sqlerrm is distinct from 'that name is taken' then raise; end if;
      end;
    end if;
  end if;
  return jsonb_build_object('account', caller, 'opened', true);
end $$;
revoke execute on function open_account(text, integer) from public, anon, authenticated;
grant execute on function open_account(text, integer) to authenticated;

-- Submissions, counted for the front door's rate limits (design sections 5 and 6): one row per key per submission, where a key is a hash of an IP address or of an address submitted (never either as written, and
-- never an account). The `account` function (the service role) is the only reader and writer; no API role touches the table. Ways out: every call prunes rows past an hour, so the table holds at most an hour of
-- submissions. A busy instance: two rows per submission over an hour, read by the (key, at) index.
create table register_attempts (
  key text not null,
  at timestamptz not null default now()
);
alter table register_attempts enable row level security;
revoke all on register_attempts from public, anon, authenticated, service_role;
create index register_attempts_key_at on register_attempts (key, at);
create index register_attempts_at on register_attempts (at);

-- Count this submission against its keys (the IP key may be null where the request carried no address, and then only the address is counted): false, and nothing recorded, where either is already at its limit in the last hour; else true, and a row for each. Prunes rows past an hour first. One lock, so two
-- submissions at once cannot both take the last place. Whether the address has a login is not an input, so the answer cannot depend on it.
create function register_attempt(ip_key text, address_key text, ip_limit integer default 10, address_limit integer default 3) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(address_key, '') = '' or ip_key = '' then
    raise exception 'a submission is counted by its address key, and its IP key where there is one' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('kayfabb.register_attempt'));
  delete from register_attempts where at <= now() - interval '1 hour';
  if (ip_key is not null and (select count(*) from register_attempts r where r.key = ip_key) >= ip_limit)
    or (select count(*) from register_attempts r where r.key = address_key) >= address_limit then
    return false;
  end if;
  insert into register_attempts (key) select k from unnest(array[ip_key, address_key]) k where k is not null;
  return true;
end $$;
revoke execute on function register_attempt(text, text, integer, integer) from public, anon, authenticated;
grant execute on function register_attempt(text, text, integer, integer) to service_role;
