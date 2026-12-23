-- The network and vote-feeding signals, the admin's reads and closes, and the alert
-- (docs/plans/2026-12-18-one-account-design.md, sections 5, 8, 9 and 10; plan Task 2). It builds on 0525's link_flags, link_flag_closes and known_links.
--
-- Two signals say that two accounts may be one person, both only for an admin to read, never a ruling:
--  - 'network': the account function notes each sign-in's network (an HMAC of its IP, made with a secret there; this only compares keys), one row in
--    sign_in_networks for each sign-in. A second account on one key inside `linkSignals.networkDays` (default 30) days raises a flag for the pair.
--  - 'votes': flag_vote_feeding, run by the settlement job, reads the window's reactions. A vote is a distinct (Act, reactor account) on an Act of a
--    character of another account; an account with at least `linkSignals.votes` votes, at least `linkSignals.share` of them to one author account,
--    is flagged (reactor = a, author = b). The reads are the one place reactions' owners are read to make a flag, and it is shown to admins alone.
--
-- A flag is never edited: it is open until a link_flag_closes row names it. A pair with a known link, or already with an open flag of that signal, is
-- not flagged again, so the page is a list of things to look at and not a count of events. Both functions take one advisory lock before they insert,
-- so two runs at once cannot raise the same flag twice.
--
-- The alert: an after-insert statement trigger on link_flags queues one 'linkFlags' mail for each admin, unless that admin already has one that no
-- `sent` or `refused` attempt has closed (a `failed` attempt is tried again, so it is still waiting). A burst of flags in one statement, or across two
-- settlement runs while the first alert is unsent, is one email an admin. Its facts are {}: the mail says there is something to look at, never what.
--
-- A second person's way through the door (#2007; 0525's address_allowances): on a door flag (which may name a login that has not opened its account yet, #2014), an admin types the exact address the newcomer replied
-- from (allow_door_address). It must fold into the flag's account's key and be no login's address yet; it is recorded, and the flag is closed as
-- 'known'. admin_links lists the allowances not yet used, and remove_address_allowance takes one back. open_account, replaced here whole from
-- 0341_conduct_mail.sql, writes the allowance's use when the new account's login has an allowed address, and records the pair as a known link once both accounts are open: when the
-- newcomer's opens if the holder's is, and otherwise when the holder's opens. admin_links gives each flag `opened` (whether its account is open); close_link_flag
-- refuses 'known' and 'acted' on a flag whose login has none, plainly.
--
-- Nothing here is reachable by a player. sign_in_networks has row-level security on and every grant revoked; the two signal functions are for
-- service_role (the edge function and the job); the five admin functions are granted to authenticated and each checks is_admin() inside, as the
-- other admin functions do.

alter table mail_outbox drop constraint mail_outbox_template_check;
alter table mail_outbox add constraint mail_outbox_template_check
  check (template in ('reportRead', 'nudge', 'hidden', 'hiddenUntilEdited', 'suspended', 'banned', 'lifted', 'linkFlags'));

create table sign_in_networks (account uuid not null references accounts (id), key text not null, at timestamptz not null default now());
-- The one lookup note_network makes (the rows of a key in its window) and the prune's.
create index sign_in_networks_key_at on sign_in_networks (key, at);
create index sign_in_networks_at on sign_in_networks (at);
alter table sign_in_networks enable row level security;
revoke all on sign_in_networks from public, anon, authenticated;

-- A sign-in's network. Returns the flags raised.
create function note_network(login uuid, key text) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  days integer := coalesce((select (s.value ->> 'networkDays')::integer from settings s where s.key = 'linkSignals' and jsonb_typeof(s.value -> 'networkDays') = 'number'), 30);
  since timestamptz := now() - days * interval '1 day';
  made integer;
begin
  delete from sign_in_networks n where n.at < since;
  if not exists (select 1 from accounts a where a.id = note_network.login) then return 0; end if;
  -- One lock for each network, taken before the row is written and the others are read: two accounts signing in on one key at once take turns, so the
  -- second sees the first's row and neither misses the flag. Only sign-ins on the same network queue behind it.
  perform pg_advisory_xact_lock(hashtext('network:' || note_network.key));
  insert into sign_in_networks (account, key) values (note_network.login, note_network.key);
  if not exists (select 1 from sign_in_networks n where n.key = note_network.key and n.at >= since and n.account <> note_network.login) then return 0; end if;
  -- A pair seen on two networks at once is still one open flag: the flag insert takes the one lock the two signals share.
  perform pg_advisory_xact_lock(hashtext('link_signals'));
  with others as (
    select distinct n.account from sign_in_networks n where n.key = note_network.key and n.at >= since and n.account <> note_network.login
  ), pairs as (
    select least(note_network.login, o.account) as a, greatest(note_network.login, o.account) as b from others o
  ), ins as (
    insert into link_flags (a, b, signal, evidence)
    select p.a, p.b, 'network', jsonb_build_object('sign_ins', (select count(*) from sign_in_networks n where n.key = note_network.key and n.at >= since and n.account in (p.a, p.b)), 'days', days)
    from pairs p
    where not exists (select 1 from known_links k where k.a = p.a and k.b = p.b)
      and not exists (select 1 from link_flags f where f.signal = 'network' and f.a = p.a and f.b = p.b
        and not exists (select 1 from link_flag_closes c where c.flag = f.id))
    returning 1
  )
  select count(*)::integer into made from ins;
  return made;
end $$;

-- Vote-feeding over the days before `until`. Returns the flags raised.
create function flag_vote_feeding("until" timestamptz) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s jsonb := coalesce((select g.value from settings g where g.key = 'linkSignals'), '{}'::jsonb);
  least_votes integer := coalesce((s ->> 'votes')::integer, 10);
  days integer := coalesce((s ->> 'days')::integer, 14);
  share numeric := coalesce((s ->> 'share')::numeric, 0.5);
  made integer;
begin
  perform pg_advisory_xact_lock(hashtext('link_signals'));
  with voted as (
    -- One scan of the window's reactions by reactions_created; an Act has one author, so a distinct (act, reactor) is one vote.
    select distinct r.act, r.reactor_account as reactor
    from reactions r
    where r.created_at >= "until" - days * interval '1 day' and r.created_at < "until"
  ), authors as materialized (
    -- The author is who held the mask when the post was made (holder_at, 0519: the newest stretch from before the Act, by character_owners' primary
    -- key), so a mask that has moved since credits its old posts' votes to the player who wrote them. holder_at is never inlined (its body is a
    -- subquery), so it is asked once per post voted on (materialized, so the planner cannot fold it into the join), never once per reaction. A staff character has no stretch: its posts have no author, and no
    -- vote for one counts.
    select p.act, holder_at(x.character, x.created_at) as author
    from (select distinct act from voted) p join acts x on x.id = p.act
  ), votes as (
    select v.act, v.reactor, w.author
    from voted v join authors w on w.act = v.act
    where w.author is not null and w.author <> v.reactor
  ), totals as (
    select reactor, count(*) as n from votes group by reactor having count(*) >= least_votes
  ), shares as (
    select v.reactor, v.author, count(*) as n, t.n as total
    from votes v join totals t on t.reactor = v.reactor group by v.reactor, v.author, t.n
    having count(*) >= share * t.n
  ), ins as (
    insert into link_flags (a, b, signal, evidence)
    select h.reactor, h.author, 'votes', jsonb_build_object('votes', h.n, 'of', h.total, 'days', days)
    from shares h
    where not exists (select 1 from known_links k where k.a = least(h.reactor, h.author) and k.b = greatest(h.reactor, h.author))
      and not exists (select 1 from link_flags f where f.signal = 'votes' and f.a = h.reactor and f.b = h.author
        and not exists (select 1 from link_flag_closes c where c.flag = f.id))
    returning 1
  )
  select count(*)::integer into made from ins;
  return made;
end $$;

-- One account's characters' names, oldest first, as the links page lists them.
create function link_party(acct uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select case when acct is null then null else jsonb_build_object('account', acct,
    'characters', coalesce((select jsonb_agg(c.name order by c.created_at, c.id) from characters c where c.owner = acct), '[]'::jsonb)) end
$$;

-- Stable client reads keep one generic plan and no JIT (tools' 0320-client-reads-plan-once check; the pattern of 0368_client_reads_plan_once.sql).
create function admin_links() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  listed jsonb;
  total integer;
begin
  if not coalesce(is_admin(), false) then return null; end if;
  select count(*)::integer into total from link_flags f where not exists (select 1 from link_flag_closes c where c.flag = f.id);
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'signal', t.signal, 'at', t.at, 'evidence', t.evidence, 'opened', exists (select 1 from accounts x where x.id = t.a), 'a', link_party(t.a), 'b', link_party(t.b)) order by t.at desc, t.id desc), '[]'::jsonb)
  into listed
  from (select f.* from link_flags f where not exists (select 1 from link_flag_closes c where c.flag = f.id) order by f.at desc, f.id desc limit 200) t;
  return jsonb_build_object('flags', listed, 'more', total > 200,
    'known', coalesce((select jsonb_agg(jsonb_build_object('a', link_party(k.a), 'b', link_party(k.b), 'at', k.at) order by k.at desc, k.a, k.b) from known_links k), '[]'::jsonb),
    -- The allowances not yet used, newest first: each address, the account it shares a fold with, and when. An admin writes each one by hand.
    'allowed', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'address', w.address, 'holder', link_party(w.holder), 'at', w.at) order by w.at desc, w.id desc)
      from address_allowances w where not exists (select 1 from address_allowance_uses u where u.allowance = w.id)), '[]'::jsonb));
end $$;

-- Whether Settings.conduct.adminAddress is set, for the admin pages' strip (null for anyone who is not an admin): the one boolean admin_failed_mail
-- (0342) computes as addressSet, without its failed-mail rows or admin_reports' reports.
create function admin_address_set() returns boolean
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  address jsonb;
begin
  if not coalesce(is_admin(), false) then return null; end if;
  address := setting('conduct') -> 'adminAddress';
  return not (address is null or jsonb_typeof(address) = 'null');
end $$;

create function close_link_flag(flag bigint, as_ text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f link_flags;
  who uuid := auth.uid();
begin
  if not coalesce(is_admin(), false) then raise exception 'only an admin closes a flag' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if as_ is null or as_ not in ('dismissed', 'known', 'acted') then raise exception 'a flag is closed as dismissed, known or acted' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- The row lock makes two closes of one flag take turns, so the second finds it closed.
  select * into f from link_flags x where x.id = close_link_flag.flag for update;
  if not found or exists (select 1 from link_flag_closes c where c.flag = f.id) then
    raise exception 'that flag is not open' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A door flag may name a login whose account is not open yet (#2014): it can be dismissed, or allowed, but there is no account to mark or to act on.
  if as_ in ('known', 'acted') and not exists (select 1 from accounts x where x.id = f.a) then
    raise exception 'that login has not opened its account yet, so there is nothing to % (dismiss the flag, or allow the address)', case when as_ = 'known' then 'mark as known' else 'act on' end
      using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if as_ = 'known' and f.b is null then raise exception 'a flag that names one account has no pair to know' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into link_flag_closes (flag, as_, by) values (f.id, as_, who);
  if as_ = 'known' then
    insert into known_links (a, b, by) values (least(f.a, f.b), greatest(f.a, f.b), who) on conflict do nothing;
    insert into link_flag_closes (flag, as_, by)
    select o.id, 'known', who from link_flags o
    where o.b is not null and ((o.a = f.a and o.b = f.b) or (o.a = f.b and o.b = f.a)) and o.id <> f.id
      and not exists (select 1 from link_flag_closes c where c.flag = o.id);
  end if;
end $$;

create function remove_known_link(a uuid, b uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(is_admin(), false) then raise exception 'only an admin removes a known link' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  delete from known_links k where k.a = least(remove_known_link.a, remove_known_link.b) and k.b = greatest(remove_known_link.a, remove_known_link.b);
  if not found then raise exception 'those two have no known link' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
end $$;

-- An admin lets one exact address have a login of its own beside the account of an open door flag: the address the newcomer, who replied to the
-- variant email, asked with. Refused, plainly, for an address that is not a spelling of that account's address (it is not held by this flag, so
-- it needs nothing from it), the account's own address, an address a login already has, and one already allowed.
create function allow_door_address(flag bigint, address text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f link_flags;
  who uuid := auth.uid();
  typed text := lower(btrim(allow_door_address.address, E' \t\r\n'));
begin
  if not coalesce(is_admin(), false) then raise exception 'only an admin allows an address' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if typed is null or typed = '' then raise exception 'type the address the newcomer asked with' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- The row lock makes an allowance and a close of one flag take turns, so the second finds it closed.
  select * into f from link_flags x where x.id = allow_door_address.flag for update;
  if not found or exists (select 1 from link_flag_closes c where c.flag = f.id) then
    raise exception 'that flag is not open' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if f.signal <> 'door' then raise exception 'only a door flag has an address to allow' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if exists (select 1 from auth.users u where u.id = f.a and lower(btrim(u.email, E' \t\r\n')) = typed) then
    raise exception 'that is the account''s own address' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if not exists (select 1 from login_keys l where l.login = f.a and l.key = address_key(typed)) then
    raise exception 'that address is not a spelling of this account''s address (the same but for dots, capitals or a +tag), so this flag cannot allow it' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if exists (select 1 from auth.users u where u.email = typed and u.is_sso_user = false) then
    raise exception 'a login already has that address' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if exists (select 1 from address_allowances w where w.address = typed) then
    raise exception 'that address is already allowed' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- Two admins allowing one address at once: the unique address lets one in, and the other is told as above.
  insert into address_allowances (address, holder, flag, by) values (typed, f.a, f.id, who) on conflict on constraint address_allowances_address_key do nothing;
  if not found then raise exception 'that address is already allowed' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  insert into link_flag_closes (flag, as_, by) values (f.id, 'known', who);
end $$;

-- An admin takes back an allowance not yet used. A used one has a login on its address; its way out is the known link it became.
create function remove_address_allowance(allowance bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not coalesce(is_admin(), false) then raise exception 'only an admin removes an allowed address' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  perform 1 from address_allowances w where w.id = remove_address_allowance.allowance for update;
  if not found then raise exception 'that allowance is not there' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if exists (select 1 from address_allowance_uses u where u.allowance = remove_address_allowance.allowance) then
    raise exception 'that address has been used: its account is open, and the two accounts are a known link, which can be removed instead' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The stored address as it stands (Auth stores it lowercased and trimmed), so users_email_partial_key serves the read, as allow_door_address's does.
  if exists (select 1 from address_allowances w join auth.users u on u.email = w.address and u.is_sso_user = false where w.id = remove_address_allowance.allowance) then
    raise exception 'a login already has that address: its account opens at its first sign-in, and the two accounts then become a known link' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  delete from address_allowances w where w.id = remove_address_allowance.allowance;
end $$;

-- open_account (0341), with one addition: a login whose address an admin allowed (address_allowances) opens its account as a known link with the
-- account it shares a fold with, by the admin who allowed it, and the allowance's use is written. Under the same per-login lock as the account.
create or replace function open_account(code text, conduct_version integer default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := auth.uid();
  mode text := setting('registrationMode') #>> '{}';
  spent bigint;
begin
  if caller is null or not exists (select 1 from auth.users where id = caller) then
    raise exception 'sign in first' using hint = 'kayfabb.refusal', errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext('kayfabb.open_account'), hashtext(caller::text));
  if exists (select 1 from accounts where id = caller) then return jsonb_build_object('account', caller, 'opened', false); end if;
  -- A newcomer on an allowed address also takes the holder's opening lock, before anything is read: otherwise, with both opening at once, neither
  -- sees the other's row and nothing ever writes the known link. Taken before the invite row, so two logins never wait on each other in a ring.
  perform pg_advisory_xact_lock(hashtext('kayfabb.open_account'), hashtext(w.holder::text)) from address_allowances w
  where w.address = (select lower(btrim(u.email, E' \t\r\n')) from auth.users u where u.id = caller) and w.holder <> caller;
  if mode = 'closed' then raise exception 'registration is closed' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  if mode = 'invite' then
    select id into spent from invites where code_hash = invite_hash(coalesce(code, '')) and used_by is null and expires_at > now() for update;
    if spent is null then raise exception 'that invite opens nothing' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  end if;
  insert into accounts (id) values (caller);
  if spent is not null then update invites set used_by = caller, used_at = now() where id = spent; end if;
  insert into conduct_acceptances (account, version)
  select caller, open_account.conduct_version from settings s
  where s.key = 'conductVersion' and open_account.conduct_version is not null and (s.value #>> '{}')::integer = open_account.conduct_version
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
  return jsonb_build_object('account', caller, 'opened', true);
end $$;
revoke execute on function open_account(text, integer) from public, anon, authenticated;
grant execute on function open_account(text, integer) to authenticated;

-- The alert. A statement trigger, so ten flags in one statement are one look; its lock makes two statements at once take turns.
create function link_flags_alert() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from inserted) then return null; end if;
  perform pg_advisory_xact_lock(hashtext('link_flags_alert'));
  insert into mail_outbox (account, template, facts)
  select a.account, 'linkFlags', '{}'::jsonb from admins a
  where not exists (select 1 from mail_outbox o where o.account = a.account and o.template = 'linkFlags'
    and not exists (select 1 from mail_attempts t where t.outbox = o.id and t.kind in ('sent', 'refused')));
  return null;
end $$;
create trigger link_flags_alert after insert on link_flags
  referencing new table as inserted for each statement execute function link_flags_alert();

revoke execute on function note_network(uuid, text), flag_vote_feeding(timestamptz), link_party(uuid), admin_links(), admin_address_set(), close_link_flag(bigint, text),
  remove_known_link(uuid, uuid), allow_door_address(bigint, text), remove_address_allowance(bigint), link_flags_alert() from public, anon, authenticated, service_role;
grant execute on function note_network(uuid, text), flag_vote_feeding(timestamptz) to service_role;
grant execute on function admin_links(), admin_address_set(), close_link_flag(bigint, text), remove_known_link(uuid, uuid), allow_door_address(bigint, text), remove_address_allowance(bigint) to authenticated;

-- settings_held (a trigger function, no grants), copied whole from 0515_pound_setting.sql (its latest, taken from a replayed database) with the `door` and `linkSignals` cases added.
create or replace function public.settings_held()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v jsonb := new.value;
  why text;
  shape text;
  phase text;
  pkey text;
  kinds text[] := array['quote', 'cardOnYours', 'trapStruck', 'trapSprang', 'hint', 'ruling', 'settlement', 'followed', 'update', 'seasonNews', 'cardEnded', 'framed', 'trophy', 'beltLost', 'beltBack', 'gift', 'conduct', 'mention', 'tradeTaken', 'tradeExpired', 'tradeClosed'];
begin
  why := case new.key
    when 'walletCap' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'vote' then case when not setting_whole(v, 1) then 'a whole number of hundredths, at least 1' end
    when 'halving' then case when not coalesce(jsonb_typeof(v) = 'number' and setting_positive(v) and (v #>> '{}')::numeric <= 1, false)
      then 'a fraction above 0 and at most 1' end
    when 'revealPerk' then case when not coalesce(jsonb_typeof(v) = 'number' and (v #>> '{}')::numeric between 0 and 1, false) then 'a number from 0 to 1' end
    -- How many days a post's debate is followed (0391): a whole number of days, at least 1 and at most 365 (as digestBoardDays and movedStubDays are), so the `::integer` and the interval the inputs build from it cannot overflow.
    when 'debateDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'reactionCap' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'postEffects' then case when not setting_whole(v, 1, 16) then 'a whole number of effects, at least 1 and at most 16' end
    when 'crowdPayEach' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdFloor' then case when not setting_whole(v, 0) then 'a whole number of hundredths, at least 0' end
    when 'crowdPayMost' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'charactersPerPlayer' then case when not setting_whole(v, 1) then 'a whole number, at least 1' end
    when 'settlementCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'viewCountCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    when 'meetingCron' then case when not setting_cron(v) then 'a five-field cron expression, each field inside its range' end
    -- The spans the earlier triggers hold, but let through with a field missing.
    when 'settlementLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'seasonLength' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'turnCooldown' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'inviteLifetime' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'setLasts' then case when not setting_span(v, array['day', 'week', 'month']) then 'a span: a unit of day, week or month and a whole count from 1 to 1000' end
    when 'editGrace' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'presenceWindow' then case when not setting_span(v, array['minute', 'day', 'week', 'month']) then 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000' end
    when 'registrationMode' then case when v not in ('"open"', '"invite"', '"closed"') then '"open", "invite" or "closed"' end
    when 'postMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionsMax' then case when not setting_whole(v, 2, 100) then 'a whole number of options, at least 2 and at most 100' end
    when 'pollQuestionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollOptionMax' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'pollLastsMin' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'pollLastsMax' then case when not setting_span(v, array['hour', 'day', 'week', 'month']) then 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000' end
    when 'titleMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'postsPerPage' then case when not setting_whole(v, 1) then 'a whole number of posts, at least 1' end
    when 'hotReplies' then case when not setting_whole(v, 1) then 'a whole number of replies, at least 1' end
    when 'presenceNames' then case when not setting_whole(v, 1) then 'a whole number of names, at least 1' end
    when 'presencePollSeconds' then case when not setting_whole(v, 10, 300) then 'a whole number of seconds from 10 to 300' end
    when 'cardSettings' then case when not setting_named_numbers(v) then 'an object of named numbers' end
    when 'systemEnabled' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'oldVoice' then case when jsonb_typeof(v) is distinct from 'boolean' then 'true or false' end
    when 'cardWriteSettleSeconds' then case when not setting_whole(v, 0, 600) then 'a whole number of seconds, at least 0 and at most 600' end
    -- The old voice's window (§4 of docs/plans/2026-11-12-old-voice-window-design.md), in the words engine/rules/instance.ts gives each.
    when 'oldVoiceWindow' then case when not setting_whole(v, 64, 1000000) then 'a whole number of tokens from 64 to 1,000,000' end
    when 'oldVoiceTokenizer' then case when v not in ('"gpt2"', '"bytes"') then '"gpt2" or "bytes"' end
    when 'oldVoicePromptFloor' then case when not setting_whole(v, 1) then 'a whole number of tokens, at least 1' end
    when 'cardWriteFullShare' then case when not coalesce(case when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric between 0 and 1 end, false) then 'a number from 0 to 1' end
    when 'cardWriteTopUps' then case when not setting_whole(v, 0, 5) then 'a whole number from 0 to 5' end
    when 'hints' then case when not coalesce(jsonb_typeof(v) = 'object'
        and setting_whole(v -> 'least', 1)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0.5 and (v ->> 'share')::numeric <= 1
        and jsonb_typeof(v -> 'split') = 'number' and setting_positive(v -> 'split') and (v ->> 'split')::numeric <= 0.5
        and setting_span(v -> 'window', array['minute', 'day', 'week', 'month']), false)
      then 'an object giving least (a whole number of reactions, at least 1), share (above 0.5, at most 1), split (above 0, at most 0.5) and window (a span: a unit of minute, day, week or month and a whole count from 1 to 1000)' end
    when 'toastDefaults' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or (e #>> '{}') <> all (kinds))
        and (select count(*) = count(distinct e) from jsonb_array_elements(v) e), false)
      then 'a list of the kinds of alert that toast (' || array_to_string(kinds, ', ') || '), each named once' end
    when 'phases' then null  -- below: it needs a loop
    when 'inheritanceGraceDays' then case when not setting_whole(v, 0) then 'a whole number of days, at least 0' end
    when 'rosterRecentExcluded' then case when not setting_whole(v, 0) then 'a whole number of Bosses, at least 0' end
    when 'structuralHoldHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'microEventDailyCalls' then case when not setting_whole(v, 0) then 'a whole number of calls, at least 0' end
    when 'digestThreads' then case when not setting_whole(v, 1, 25) then 'a whole number of threads, at least 1 and at most 25' end
    when 'digestExcerpts' then case when not setting_whole(v, 1, 20) then 'a whole number of posts, at least 1 and at most 20' end
    -- How many conversations with waiting replies the digest shows a pool persona (0415): a whole number from 0 to 12, as DIGEST_MOST.conversations holds.
    when 'digestConversations' then case when not setting_whole(v, 0, 12) then 'a whole number of conversations, at least 0 and at most 12' end
    -- The digest's per-day lists and the standouts' span (0433, docs/plans/2026-11-25-digest-sees-the-board-design.md, section 4): a whole number of each per day of the window, from 1 to DIGEST_MOST's ceiling,
    -- and the span in days of the standouts, from 1 to 30 (DIGEST_MOST.standoutDays); the instance's values are held by engine/rules/instance.ts too.
    when 'digestPolls' then case when not setting_whole(v, 1, 20) then 'a whole number of polls, at least 1 and at most 20' end
    when 'digestSpins' then case when not setting_whole(v, 1, 20) then 'a whole number of spun threads, at least 1 and at most 20' end
    when 'digestPlays' then case when not setting_whole(v, 1, 20) then 'a whole number of plays, at least 1 and at most 20' end
    when 'digestStandoutDays' then case when not setting_whole(v, 1, 30) then 'a whole number of days, at least 1 and at most 30' end
    when 'digestBoards' then case when not setting_whole(v, 1, 30) then 'a whole number of boards, at least 1 and at most 30' end
    when 'digestBoardDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'movedStubDays' then case when not setting_whole(v, 1, 365) then 'a whole number of days, at least 1 and at most 365' end
    when 'bundleMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'bundleAuthoredMostParts' then case when not setting_whole(v, 1, 16) then 'a whole number of parts, at least 1 and at most 16' end
    when 'farewellWindowHours' then case when not setting_whole(v, 1, 720) then 'a whole number of hours, at least 1 and at most 720' end
    -- How long a meeting's talking point is read by a persona's posts (0465): whole hours from 1 to 168.
    when 'talkingPointsHours' then case when not setting_whole(v, 1, 168) then 'a whole number of hours, at least 1 and at most 168' end
    -- The most days between two meetings (the staff recap design, section 8): a whole number from 1 to 7, CATCH_UP_DAYS.
    when 'meetingFloorDays' then case when not setting_whole(v, 1, 7) then 'a whole number of days, at least 1 and at most 7' end
    when 'digestExcerptChars' then case when not setting_whole(v, 1, 1000) then 'a whole number of characters, at least 1 and at most 1000' end
    when 'memoryOpinions' then case when not setting_whole(v, 1) then 'a whole number of opinions, at least 1' end
    when 'memoryGrudges' then case when not setting_whole(v, 1) then 'a whole number of grudges, at least 1' end
    when 'memoryWheelhouse' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'memoryRealWorld' then case when not setting_whole(v, 1) then 'a whole number of subjects, at least 1' end
    when 'boardNameMaxLength' then case when not setting_whole(v, 1) then 'a whole number of characters, at least 1' end
    when 'moveExpiryMostDays' then case when not setting_whole(v, 1) then 'a whole number of days, at least 1' end
    when 'moveExpiryLeastHours' then case when not setting_whole(v, 1) then 'a whole number of hours, at least 1' end
    when 'demandCheckMinutes' then case when not setting_whole(v, 1, 1440) then 'a whole number of minutes, at least 1 and at most 1440' end
    when 'demandChecksPerTick' then case when not setting_whole(v, 1, 1000) then 'a whole number of moves, at least 1 and at most 1000' end
    when 'searchLanguage' then case when not coalesce(jsonb_typeof(v) = 'string' and exists (select 1 from pg_ts_config c where c.cfgname = v #>> '{}'), false)
      then 'the name of a text search configuration this database holds (english or simple, for example)' end
    when 'searchRankPool' then case when not setting_whole(v, 100, 100000) then 'a whole number of matches from 100 to 100,000' end
    -- The staff's own stock lines and what is owed (0445, docs/plans/2026-11-25-persona-lines-design.md, sections 1.2 and 1.5): personaLines is held by setting_personalines, and owedLines gives the grace, the day's cap and a run's cap.
    when 'personaLines' then case when not setting_personalines(v) then 'an object of objects, each key of a persona''s set holding a non-empty list of non-blank lines' end
    when 'owedLines' then case when not coalesce(jsonb_typeof(v) = 'object' and setting_whole(v -> 'graceMinutes', 1, 1440) and setting_whole(v -> 'perDay', 0, 10000) and setting_whole(v -> 'perRun', 1, 200), false)
      then 'an object giving graceMinutes (a whole number of minutes from 1 to 1440), perDay (a whole number from 0 to 10000) and perRun (a whole number from 1 to 200)' end
    -- The Trading Post (0483): offerHours, openMost, linesMost and copiesMost, each a whole number in its bound, and no other field (engine/rules/instance.ts tradingRule says the same).
    when 'trading' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['offerHours', 'openMost', 'linesMost', 'copiesMost']))
        and setting_whole(v -> 'offerHours', 1, 720) and setting_whole(v -> 'openMost', 1, 50) and setting_whole(v -> 'linesMost', 1, 20) and setting_whole(v -> 'copiesMost', 1, 500), false)
      then 'an object giving offerHours (how long an offer stays open, a whole number of hours from 1 to 720), openMost (the most offers one account holds open, 1 to 50), linesMost (the most lines on a side, 1 to 20) and copiesMost (the most copies on a side, 1 to 500), and no other field' end
    -- The Pound (0515): letterPrice, fileHours, staleHours, lettersMost and rulingsPerDay, each a whole number in its bound, and no other field (engine/rules/instance.ts poundRule says the same).
    when 'pound' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['letterPrice', 'fileHours', 'staleHours', 'lettersMost', 'rulingsPerDay']))
        and setting_whole(v -> 'letterPrice', 1, 10000) and setting_whole(v -> 'fileHours', 1, 720) and setting_whole(v -> 'staleHours', 1, 720)
        and setting_whole(v -> 'lettersMost', 2, 20) and setting_whole(v -> 'rulingsPerDay', 0, 1000), false)
      then 'an object giving letterPrice (what a letter costs, in hundredths, a whole number from 1 to 10000), fileHours (how long a file takes letters, 1 to 720), staleHours (how long a closed file waits for its ruling, 1 to 720), lettersMost (the most letters a file holds, 2 to 20) and rulingsPerDay (the most rulings in a day, 0 to 1000), and no other field' end
    -- Job health (0450): some of the scheduled jobs, each a grace of whole minutes from 1 to 1440; a job left out keeps its default.
    when 'jobGraceMinutes' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_each(v) e where e.key <> all (array['kayfabb-settle', 'kayfabb-meet', 'kayfabb-chatter', 'kayfabb-staff', 'kayfabb-write', 'kayfabb-mail', 'kayfabb-conceal', 'kayfabb-system-tick', 'kayfabb-search-rebuild', 'kayfabb-trade-expiry', 'kayfabb-view-counts', 'kayfabb-outbox']) or not setting_whole(e.value, 1, 1440)), false)
      then 'an object giving some of the jobs (kayfabb-settle, kayfabb-meet, kayfabb-chatter, kayfabb-staff, kayfabb-write, kayfabb-mail, kayfabb-conceal, kayfabb-system-tick, kayfabb-search-rebuild, kayfabb-trade-expiry, kayfabb-view-counts, kayfabb-outbox), each a grace of a whole number of minutes from 1 to 1440' end
    when 'pool' then setting_pool(v)
    when 'modBots' then setting_modbots(v)
    -- How long a conferred request waits for a meeting, and how many a meeting reads (0424): setting_staffrequests.
    when 'staffRequests' then setting_staffrequests(v)
    when 'warnBar' then setting_warnbar(v)
    when 'pronouns' then case when not pronouns_hold(pronouns_lowered(v)) then 'an object of five words of 1 to 12 letters each (an apostrophe or a hyphen between two letters is allowed) and a plural, true or false' end
    when 'apology' then setting_apology(v)
    when 'conduct' then setting_conduct(v)
    when 'conductVersion' then case when not setting_whole(v, 1) then 'a whole number, at least 1 (the version of the code of conduct)' end
    when 'conductSections' then case when not coalesce(jsonb_typeof(v) = 'array'
        and not exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) is distinct from 'string' or btrim(e #>> '{}', E' \t\n\r\f\v') = ''), false)
      then 'an array of section keys, each a non-blank string' end
    when 'cosmetics' then setting_cosmetics(v)
    -- The pack an account's first character is given (0377): the key of a pack, or null for none. That it names a fixed pack of the instance is the instance check's (engine/rules/instance.ts) and
    -- welcome_pack_kind's: a name that is no fixed pack grants nothing.
    when 'startingPack' then case when not (jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'string' and btrim(v #>> '{}', E' \t\n\r\f\v') <> '')) then 'the key of a fixed pack, or null for none' end
    when 'modelTiers' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'strong') = 'string' and btrim(v ->> 'strong', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'steady') = 'string' and btrim(v ->> 'steady', E' \t\n\r\f\v') <> ''
        and jsonb_typeof(v -> 'light') = 'string' and btrim(v ->> 'light', E' \t\n\r\f\v') <> '', false)
      then 'an object naming a model id for "strong", for "steady" and for "light"' end
    -- A persona's daily recap (the staff recap design, sections 1, 4 and 7; engine/rules/instance.ts recapRule, in the same words): each factor a number above 1, every other field a whole number, at least 1, with the ceilings.
    when 'recap' then case when not coalesce(jsonb_typeof(v) = 'object'
        and jsonb_typeof(v -> 'pivotalSiteFactor') = 'number' and (v ->> 'pivotalSiteFactor')::numeric > 1
        and jsonb_typeof(v -> 'pivotalCrowdFactor') = 'number' and (v ->> 'pivotalCrowdFactor')::numeric > 1
        and setting_whole(v -> 'pivotalCrowdLeast', 1) and setting_whole(v -> 'diaryDays', 1, 30) and setting_whole(v -> 'itemsMost', 1, 12)
        and setting_whole(v -> 'looseEndsMost', 1, 8) and setting_whole(v -> 'changesMost', 1, 10) and setting_whole(v -> 'looseEndDays', 1, 30)
        and setting_whole(v -> 'threadsMost', 1) and setting_whole(v -> 'postsMost', 1) and setting_whole(v -> 'repliesMost', 1), false)
      then 'an object of pivotalSiteFactor and pivotalCrowdFactor, each a number above 1, and of pivotalCrowdLeast, diaryDays, itemsMost, looseEndsMost, changesMost, looseEndDays, threadsMost, postsMost and repliesMost, each a whole number, at least 1 (diaryDays and looseEndDays at most 30, itemsMost at most 12, looseEndsMost at most 8, changesMost at most 10)' end
    -- The Door (the one-account plan, Task 3; engine/rules/instance.ts doorRule, in the same words): every field given, none beyond them.
    when 'door' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['ipHeader', 'perIp', 'perAddress', 'minSeconds', 'throwaway']))
        and (v -> 'ipHeader' = 'null'::jsonb or (jsonb_typeof(v -> 'ipHeader') = 'string' and (v ->> 'ipHeader') ~ '^[a-z0-9-]{1,64}$'))
        and setting_whole(v -> 'perIp', 1, 1000) and setting_whole(v -> 'perAddress', 1, 1000)
        and setting_whole(v -> 'minSeconds', 0, 60) and jsonb_typeof(v -> 'throwaway') = 'boolean', false)
      then 'an object giving ipHeader (null, or a header name of 1 to 64 lowercase letters, digits and hyphens), perIp and perAddress (whole numbers from 1 to 1000), minSeconds (a whole number from 0 to 60) and throwaway (true or false)' end
    -- The link signals (engine/rules/instance.ts linkSignalsRule): the votes a link needs, the days they are counted over, the share one author must hold, and the days a network is remembered.
    when 'linkSignals' then case when not coalesce(jsonb_typeof(v) = 'object'
        and not exists (select 1 from jsonb_object_keys(v) k where k <> all (array['votes', 'days', 'share', 'networkDays']))
        and setting_whole(v -> 'votes', 1, 10000) and setting_whole(v -> 'days', 1, 365) and setting_whole(v -> 'networkDays', 1, 365)
        and jsonb_typeof(v -> 'share') = 'number' and (v ->> 'share')::numeric > 0 and (v ->> 'share')::numeric <= 1, false)
      then 'an object giving votes (a whole number from 1 to 10000), days and networkDays (whole numbers from 1 to 365) and share (a number above 0 and at most 1)' end
    else null
  end;
  if new.key = 'phases' then
    shape := 'an object of honeymoon, reign and meltdown, each holding its numbers (honeymoon and meltdown also their days) as whole numbers, at least 1';
    if jsonb_typeof(v) <> 'object' then raise exception 'phases is %', shape using errcode = '23514'; end if;
    foreach phase in array array['honeymoon', 'reign', 'meltdown'] loop
      if jsonb_typeof(v -> phase) is distinct from 'object' then raise exception 'phases is %; "%" is missing', shape, phase using errcode = '23514'; end if;
      foreach pkey in array case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                                 else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end loop
        if not setting_whole(v -> phase -> pkey, 1) then raise exception 'phases is %; "%.%" is not', shape, phase, pkey using errcode = '23514'; end if;
      end loop;
      select k into pkey from jsonb_object_keys(v -> phase) k
        where k <> all (case when phase = 'reign' then array['weeklyMoves', 'bankCap', 'moveExpiryMostDays']
                             else array['days', 'weeklyMoves', 'bankCap', 'moveExpiryMostDays'] end) limit 1;
      if pkey is not null then raise exception 'phases is %; "%.%" is not a number a phase holds', shape, phase, pkey using errcode = '23514'; end if;
    end loop;
  end if;
  -- The least a poll may last is held against the most, whichever is written (the other's row is read as it stands; a row that is not a span is that row's own refusal, never this one).
  if why is null and new.key = 'pollLastsMin' and setting_span((select g.value from settings g where g.key = 'pollLastsMax'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) > span_interval((select g.value from settings g where g.key = 'pollLastsMax')) then
    why := 'a span no longer than pollLastsMax';
  end if;
  if why is null and new.key = 'pollLastsMax' and setting_span((select g.value from settings g where g.key = 'pollLastsMin'), array['hour', 'day', 'week', 'month'])
     and span_interval(v) < span_interval((select g.value from settings g where g.key = 'pollLastsMin')) then
    why := 'a span no shorter than pollLastsMin';
  end if;
  if why is not null then raise exception '% is %', new.key, why using errcode = '23514'; end if;
  return new;
end $function$;
revoke execute on function settings_held() from public, anon, authenticated;
