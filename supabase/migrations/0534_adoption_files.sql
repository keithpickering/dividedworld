-- Letters for a waiting mask, its file, the ruling and the refund (docs/plans/2026-12-21-the-pound-plan.md, Task 8; design docs/plans/2026-12-21-the-pound-design.md, sections 1 to 6). Each function replaced here is
-- copied whole from its latest definition on main, named below (taken from a replayed database), with only the change named.
--
--   1. adoption_files, adoption_files_open, adoption_letters, adoption_rulings, letter_refunds, pound_reclaims, pound_reclaim_ends
--                            new, readable by service_role alone and never edited, except that adoption_files_open holds one row for each file not yet ruled on and loses it at the ruling. It is the partial index an
--                            append-only file cannot have: files_due and refund_stale_files read only it, whatever the history. A file's closing time is adoption_files.closes_at and is stored nowhere else.
--                            pound_reclaims is one a file, not one a stay: a reclaim dropped as full may be asked again when a later file opens on the same stay.
--   2. wallet_events          the kind `letter` (from 0457).
--   3. acts                   the kind `placement`, a payload of {verdict, line}; it takes a place in the thread (acts_take_seq and acts_seq_check give one to every kind they do not list) and always has a target (acts_check1).
--   4. pound_setting, roster_full, set_aside, open_file_of, write_reclaim
--                            new helpers. set_aside is the one test of a letter whose writer has no free slot (counted as characters_within_cap counts) or is barred (account_bar, which refuse_if_barred asks).
--   5. write_letter, files_due, file_letters, close_file, refund_stale_files
--                            new. None is granted to a client yet (the plan's Task 16); close_file and the other three are the service's.
--   6. reclaim (0532)         a mask with an unruled file waits for the ruling; the write of the reclaim Act moves into write_reclaim, which close_file also calls.
--   7. retire_character (0532)
--                            closes an open file as `failed` first.
--   8. write_staff_act (0523)  takes `placement`. acts_well_formed (0532): a placement is a staff character's and of a give_up.
--   9. self_kinds (0532), act_self_characters (0532)
--                            a placement pokes the player of the give_up it rules on; close_file pokes the adopter after the move.
--
-- Unchanged, with the reason: settlement_input and estimate_input leave every staff Act out of what earns (is_staff_side), as they do an appeal_ruling; roster_newcomers and character_entrances read players' Acts and name
-- their kinds, none of them this one; react takes it as any Act, and pays nobody for a staff Act; spin starts from it as from any Act.
-- Locks: accounts in id order, then the mask's row (the stay's lock, as give_up and reclaim take it), then the season's and the thread's, then wallets. close_file takes the writers' accounts and the giver's, so a creation,
-- a letter and a close cannot fill a roster together; refund_stale_files takes all of its files' accounts and then all their masks before it closes any. A file lasts at least an hour, so a placement can date
-- everything now(): the stay and every earlier ownership row are older than the transaction, and any read at its now() names the new holder.
-- Ways out: a file is ruled by close_file, or closed as failed by refund_stale_files after `staleHours`, or by an admin retiring the mask; each letter's price comes back where the file says so. A waiting reclaim lands or
-- drops at the ruling. A mask nobody is chosen for waits as before and a new letter opens a new file.
-- Masks: no answer, refusal, Act or alert is computed from who gave a mask up, who wrote a letter or how many wrote, beyond "this file is full". file_letters names no account and no class. A placement's Act names no
-- player and no letter. Alerts and pokes go on the account's own topic.
-- Busy instance: an open file is found through adoption_files_open and adoption_files_by_stay; a file's letters through its (file, account) key. set_aside is asked once for each letter of one file (at most lettersMost).
-- Cost: no model call.

create table adoption_files (
  id uuid primary key default gen_random_uuid(),
  stay uuid not null references pound_stays (id),
  opened_at timestamptz not null default now(),
  closes_at timestamptz not null
);
create index adoption_files_by_stay on adoption_files (stay);

create table adoption_files_open (
  file uuid primary key references adoption_files (id)
);

create table adoption_letters (
  id uuid primary key default gen_random_uuid(),
  file uuid not null references adoption_files (id),
  account uuid not null references accounts (id),
  class_key text not null references class_kinds (key),
  body text not null check (char_length(body) between 1 and 1000),
  price integer not null check (price >= 0),
  at timestamptz not null default now(),
  unique (file, account)
);
create index adoption_letters_by_account on adoption_letters (account);

create table adoption_rulings (
  file uuid primary key references adoption_files (id),
  verdict text not null check (verdict in ('placed', 'nobody', 'failed', 'off')),
  letter uuid references adoption_letters (id),
  act uuid references acts (id),
  at timestamptz not null default now()
);

create table letter_refunds (
  letter uuid primary key references adoption_letters (id),
  why text not null check (why in ('setAside', 'failed', 'off')),
  at timestamptz not null default now()
);

create table pound_reclaims (
  file uuid primary key references adoption_files (id),
  stay uuid not null references pound_stays (id),
  at timestamptz not null default now()
);

create table pound_reclaim_ends (
  file uuid primary key references pound_reclaims (file),
  stay uuid not null references pound_stays (id),
  how text not null check (how in ('landed', 'dropped')),
  why text check (why in ('chosen', 'full')),
  at timestamptz not null default now(),
  check ((how = 'dropped') = (why is not null))
);

-- Append-only, as ledger is; the guards fire on a restore too.
create trigger adoption_files_no_update before update or delete on adoption_files for each row execute function ledger_append_only();
create trigger adoption_files_no_truncate before truncate on adoption_files for each statement execute function ledger_append_only();
create trigger adoption_letters_no_update before update or delete on adoption_letters for each row execute function ledger_append_only();
create trigger adoption_letters_no_truncate before truncate on adoption_letters for each statement execute function ledger_append_only();
create trigger adoption_rulings_no_update before update or delete on adoption_rulings for each row execute function ledger_append_only();
create trigger adoption_rulings_no_truncate before truncate on adoption_rulings for each statement execute function ledger_append_only();
create trigger letter_refunds_no_update before update or delete on letter_refunds for each row execute function ledger_append_only();
create trigger letter_refunds_no_truncate before truncate on letter_refunds for each statement execute function ledger_append_only();
create trigger pound_reclaims_no_update before update or delete on pound_reclaims for each row execute function ledger_append_only();
create trigger pound_reclaims_no_truncate before truncate on pound_reclaims for each statement execute function ledger_append_only();
create trigger pound_reclaim_ends_no_update before update or delete on pound_reclaim_ends for each row execute function ledger_append_only();
create trigger pound_reclaim_ends_no_truncate before truncate on pound_reclaim_ends for each statement execute function ledger_append_only();
alter table adoption_files enable always trigger adoption_files_no_update;
alter table adoption_files enable always trigger adoption_files_no_truncate;
alter table adoption_letters enable always trigger adoption_letters_no_update;
alter table adoption_letters enable always trigger adoption_letters_no_truncate;
alter table adoption_rulings enable always trigger adoption_rulings_no_update;
alter table adoption_rulings enable always trigger adoption_rulings_no_truncate;
alter table letter_refunds enable always trigger letter_refunds_no_update;
alter table letter_refunds enable always trigger letter_refunds_no_truncate;
alter table pound_reclaims enable always trigger pound_reclaims_no_update;
alter table pound_reclaims enable always trigger pound_reclaims_no_truncate;
alter table pound_reclaim_ends enable always trigger pound_reclaim_ends_no_update;
alter table pound_reclaim_ends enable always trigger pound_reclaim_ends_no_truncate;
alter table adoption_files enable row level security;
alter table adoption_letters enable row level security;
alter table adoption_rulings enable row level security;
alter table letter_refunds enable row level security;
alter table pound_reclaims enable row level security;
alter table pound_reclaim_ends enable row level security;
alter table adoption_files_open enable row level security;
revoke all on adoption_files, adoption_letters, adoption_rulings, letter_refunds, pound_reclaims, pound_reclaim_ends, adoption_files_open from public, anon, authenticated, service_role;
grant select on adoption_files, adoption_letters, adoption_rulings, letter_refunds, pound_reclaims, pound_reclaim_ends, adoption_files_open to service_role;

alter table wallet_events drop constraint wallet_events_kind_check;
alter table wallet_events add constraint wallet_events_kind_check check (kind in ('settlement', 'purchase', 'play', 'trap', 'trapSystem', 'report', 'refund', 'bribe', 'appeal', 'grant', 'gift_out', 'gift_in', 'crowd', 'withdrawal', 'letter'));

alter table acts drop constraint acts_kind_check;
alter table acts add constraint acts_kind_check check (kind = any (array['post', 'spin', 'card', 'edit', 'tally', 'reveal', 'unmask', 'move', 'move_end', 'move_keep', 'set', 'spring', 'update', 'card_end', 'announce', 'describe', 'infraction', 'ban', 'visit', 'visit_join', 'visit_end', 'report', 'report_verdict', 'intercept', 'appeal', 'appeal_ruling', 'take_back', 'donation', 'draw', 'wash', 'poll', 'ballot', 'poll_close', 'open_gift', 'give_up', 'reclaim', 'placement']));
alter table acts add constraint acts_placement_payload check (kind <> 'placement' or coalesce((payload - 'verdict' - 'line') = '{}'::jsonb and payload ->> 'verdict' in ('placed', 'nobody')
  and jsonb_typeof(payload -> 'line') = 'string' and char_length(payload ->> 'line') between 1 and 280, false));

-- The `pound` settings, with the engine's defaults where the row or a field is missing (engine/rules/types.ts).
create function pound_setting() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select '{"letterPrice": 50, "fileHours": 24, "staleHours": 48, "lettersMost": 8, "rulingsPerDay": 20}'::jsonb
    || coalesce((select s.value from settings s where s.key = 'pound'), '{}'::jsonb)
$$;

-- Whether an account has no free slot: the masks it holds, waiting and retired ones left out, as characters_within_cap counts them.
create function roster_full(account uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return (select count(*) from characters c where c.owner = roster_full.account and c.retired_at is null and not waiting(c.id)) >= (setting('charactersPerPlayer'))::integer;
end $$;

-- Whether a letter of this account is set aside: it has no free slot now, or is barred.
create function set_aside(account uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  return account_bar(set_aside.account) is not null or roster_full(set_aside.account);
end $$;

-- The unruled file of a mask's open stay, or null. There is at most one, held by write_letter under the mask's row.
create function open_file_of(of_character uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select f.id from pound_stays s
  join adoption_files f on f.stay = s.id
  join adoption_files_open o on o.file = f.id
  where s."character" = of_character and not exists (select 1 from pound_leaves l where l.stay = s.id)
$$;

-- The reclaim Act and the stay's leave, for reclaim and for a waiting reclaim that lands. The caller holds the account's, the mask's and the season's rows.
create function write_reclaim(of_character uuid, of_stay uuid, in_thread uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  moment timestamptz;
  written uuid;
begin
  perform 1 from threads t where t.id = in_thread for no key update;
  moment := clock_timestamp();
  perform set_config('kayfabb.pound_writer', 'on', true);
  insert into acts ("character", kind, thread, payload, created_at) values (of_character, 'reclaim', in_thread, '{}', moment) returning id into written;
  perform set_config('kayfabb.pound_writer', '', true);
  insert into pound_leaves (stay, how, act, at) values (of_stay, 'reclaim', written, moment);
  return written;
end $$;

create function write_letter(of_character uuid, as_class text, body text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  said text := regexp_replace(coalesce(write_letter.body, ''), '^\s+|\s+$', '', 'g');
  pound jsonb := pound_setting();
  price integer := (pound ->> 'letterPrice')::integer;
  its_stay uuid;
  its_file uuid;
  closes timestamptz;
  held integer;
  written uuid;
  left_over integer;
  closed_words constant text := 'the Pound is closed right now';
  elsewhere constant text := 'that character is not in the Pound';
begin
  -- Refusals that need no lock: what they read is public, or is the caller's words.
  if not coalesce((select s.value = 'true'::jsonb from settings s where s.key = 'systemEnabled'), false) then
    raise exception '%', closed_words using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if not waiting(of_character) then raise exception '%', elsewhere using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  if not exists (select 1 from class_kinds k where k.key = as_class) then raise exception 'there is no such class' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if char_length(said) not between 1 and 1000 then raise exception 'a letter is 1 to 1000 characters' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- The account's row, then the mask's, and everything asked again.
  perform 1 from accounts a where a.id = caller for no key update;
  perform 1 from characters c where c.id = of_character for no key update;
  select s.id into its_stay from pound_stays s where s."character" = of_character and not exists (select 1 from pound_leaves l where l.stay = s.id);
  if its_stay is null then raise exception '%', elsewhere using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  if roster_full(caller) then
    raise exception 'your roster is full; giving up another character frees a slot' using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  its_file := open_file_of(of_character);
  if its_file is not null then
    if exists (select 1 from adoption_letters l where l.file = its_file and l.account = caller) then
      raise exception 'you already have a letter in this file' using hint = 'kayfabb.refusal', errcode = '23505';
    end if;
    select count(*) into held from adoption_letters l where l.file = its_file;
    if held >= (pound ->> 'lettersMost')::integer then raise exception 'this file is full' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    select f.closes_at into closes from adoption_files f where f.id = its_file;
    -- By the clock: the wait for the locks may have run past the close.
    if closes <= clock_timestamp() then raise exception 'this file has closed' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  end if;
  -- The wallet's row is held from the check to the charge: wallet_move floors at nothing rather than refusing.
  select w.balance into left_over from wallets w where w.account = caller for update;
  if coalesce(left_over, 0) < price then raise exception 'your wallet holds less than that' using hint = 'kayfabb.refusal', errcode = 'P0001'; end if;
  if its_file is null then
    closes := now() + make_interval(hours => (pound ->> 'fileHours')::integer);
    insert into adoption_files (stay, closes_at) values (its_stay, closes) returning id into its_file;
    insert into adoption_files_open (file) values (its_file);
  end if;
  insert into adoption_letters (file, account, class_key, body, price) values (its_file, caller, as_class, said, price) returning id into written;
  left_over := wallet_move(caller, -price, 'letter', null, written);
  return jsonb_build_object('letter', written, 'closes_at', closes, 'balance', left_over);
end $$;

create function files_due(most integer) returns table (file uuid, "character" uuid, act uuid, closes_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.id, s."character", s.act, f.closes_at
  -- Driven from the open list, each file and stay by its key: the fences keep the planner from starting at the history.
  from adoption_files_open o
  cross join lateral (select x.* from adoption_files x where x.id = o.file offset 0) f
  cross join lateral (select x.* from pound_stays x where x.id = f.stay offset 0) s
  where f.closes_at <= now()
    and not exists (select 1 from pending_turns p where p."character" = s."character")
    -- The window the mask was given up in has settled (design, section 2).
    and s.at < (select max(x.ends_at) from settlements x)
  order by f.closes_at, f.id
  limit greatest(coalesce(most, 0), 0)
$$;

create function file_letters(of_file uuid) returns table (letter uuid, body text)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.id, l.body from adoption_letters l where l.file = of_file and not set_aside(l.account) order by l.id
$$;

create function close_file(of_file uuid, verdict text, chosen uuid, line text, by_staff text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  of_stay uuid;
  mask uuid;
  giver uuid;
  give_act uuid;
  picked adoption_letters%rowtype;
  l adoption_letters%rowtype;
  aside uuid[];
  ruled boolean;
  wants boolean;
  lands boolean := false;
  season bigint;
  had uuid;
  in_thread uuid;
  placement uuid;
  came uuid;
  what text;
begin
  if close_file.verdict is null or close_file.verdict not in ('placed', 'nobody', 'failed', 'off') then
    raise exception 'a verdict is placed, nobody, failed or off' using errcode = '22023';
  end if;
  if close_file.verdict = 'placed' and close_file.chosen is null then raise exception 'a placement names its letter' using errcode = '22023'; end if;
  ruled := close_file.verdict in ('placed', 'nobody');
  select f.stay, s."character", s.owner, s.act into of_stay, mask, giver, give_act
  from adoption_files f join pound_stays s on s.id = f.stay where f.id = of_file;
  if of_stay is null then raise exception 'there is no such file' using errcode = 'P0002'; end if;
  -- The writers' accounts and the giver's in id order, then the mask's row, and everything read again in fresh statements.
  perform 1 from accounts a where a.id in (select x.account from adoption_letters x where x.file = of_file union select giver) order by a.id for no key update;
  perform 1 from characters c where c.id = mask for no key update;
  if exists (select 1 from adoption_rulings r where r.file = of_file) then return jsonb_build_object('closed', false, 'why', 'ruled'); end if;
  -- A ruling is of a file that has closed: the program asked too early.
  if ruled and (select f.closes_at from adoption_files f where f.id = of_file) > now() then raise exception 'that file has not closed' using errcode = '55000'; end if;
  aside := array(select x.id from adoption_letters x where x.file = of_file and set_aside(x.account));
  if close_file.verdict = 'placed' then
    select * into picked from adoption_letters x where x.id = close_file.chosen and x.file = of_file;
    if picked.id is null then raise exception 'that letter is not in this file' using errcode = '22023'; end if;
    if picked.id = any (aside) then return jsonb_build_object('closed', false, 'why', 'seat'); end if;
  end if;
  wants := exists (select 1 from pound_reclaims r where r.file = of_file and not exists (select 1 from pound_reclaim_ends e where e.file = r.file));
  lands := wants and close_file.verdict <> 'placed' and not roster_full(giver);

  if ruled or lands then
    select s.id into season from seasons s where s.ends_at is null order by s.starts_at desc limit 1;
    select s.pound_thread into had from seasons s where s.id = season for no key update;
    in_thread := pound_thread(season);
  end if;

  if ruled then
    perform 1 from threads t where t.id = in_thread for no key update;
    -- A placement is one moment: the Act, the move, the class, the leave and the ruling are all dated now().
    perform set_config('kayfabb.staff_act_at', now()::text, true);
    placement := (write_staff_act(by_staff, 'placement', in_thread, give_act, jsonb_build_object('verdict', close_file.verdict, 'line', close_file.line)) ->> 'id')::uuid;
  end if;

  if close_file.verdict = 'placed' then
    -- Before the move, so the roster's count at the move leaves no waiting mask out that should count.
    insert into pound_leaves (stay, how, act, at) values (of_stay, 'adoption', placement, now());
    if picked.account <> giver then perform move_mask(mask, picked.account, placement, now()); end if;
    -- The letter's class starts now, even where the mask holds it already, so the Turn's cooldown runs from the adoption.
    insert into class_history ("character", class_key, started_at) values (mask, picked.class_key, now());
    delete from presence_hidden where "character" = mask;
    -- A set_outfit that passed its check before the give-up committed could have left the old player's gear on it.
    delete from gear_worn where "character" = mask;
    delete from presence where "character" = mask;
    delete from estimates where account in (giver, picked.account);
    if picked.account <> giver then perform poke_self(picked.account); end if;
  end if;

  if wants then
    if lands then
      came := write_reclaim(mask, of_stay, in_thread);
      insert into pound_reclaim_ends (file, stay, how, at) values (of_file, of_stay, 'landed', now());
    else
      insert into pound_reclaim_ends (file, stay, how, why, at) values (of_file, of_stay, 'dropped', case when close_file.verdict = 'placed' then 'chosen' else 'full' end, now());
    end if;
  end if;

  insert into adoption_rulings (file, verdict, letter, act, at) values (of_file, close_file.verdict, picked.id, placement, now());
  delete from adoption_files_open o where o.file = of_file;

  for l in select * from adoption_letters x where x.file = of_file order by x.account loop
    what := case when l.id = picked.id then 'letterChosen' when not ruled or l.id = any (aside) then 'letterRefunded' else 'letterNotChosen' end;
    perform write_alert_to(l.account, mask, 'ruling', what, coalesce(placement, give_act));
  end loop;
  if wants then
    perform write_alert_to(giver, mask, 'ruling', case when lands then 'reclaimLanded' else 'reclaimDropped' end, coalesce(came, placement, give_act));
    -- With no Act, nothing else tells the giver's screen that the reclaim no longer waits.
    if not lands and not ruled then perform poke_self(giver); end if;
  elsif close_file.verdict = 'placed' and picked.account <> giver then
    perform write_alert_to(giver, mask, 'ruling', 'adopted', placement);
  end if;

  -- The money, after everything else: wallet_move takes only the wallet's row.
  for l in select * from adoption_letters x where x.file = of_file and (not ruled or x.id = any (aside)) order by x.account loop
    insert into letter_refunds (letter, why, at) values (l.id, case when ruled then 'setAside' else close_file.verdict end, now());
    if l.price > 0 then perform wallet_move(l.account, l.price, 'refund', null, l.id); end if;
  end loop;

  return jsonb_build_object('closed', true, 'act', case when placement is not null then act_projection(placement) end,
    'thread', case when in_thread is not null and had is null then thread_projection(in_thread) end,
    'reclaim', case when came is not null then act_projection(came) end);
end $$;

create function refund_stale_files(most integer) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  stale interval := make_interval(hours => (pound_setting() ->> 'staleHours')::integer);
  files uuid[];
  one uuid;
  closed integer := 0;
begin
  files := array(select f.id from adoption_files_open o cross join lateral (select x.* from adoption_files x where x.id = o.file offset 0) f
                 where f.closes_at < now() - stale order by f.closes_at, f.id limit greatest(coalesce(most, 0), 0));
  -- Every file's accounts and then every mask, before any is closed: one close's locks are then never taken behind another's, so a writer cannot deadlock the sweep.
  perform 1 from accounts a where a.id in (
      select x.account from adoption_letters x where x.file = any (files)
      union select s.owner from adoption_files f join pound_stays s on s.id = f.stay where f.id = any (files))
    order by a.id for no key update;
  perform 1 from characters c where c.id in (select s."character" from adoption_files f join pound_stays s on s.id = f.stay where f.id = any (files)) order by c.id for no key update;
  -- A waiting reclaim takes the season's row, which is taken before the first refund's wallet.
  if exists (select 1 from pound_reclaims r where r.file = any (files)) then perform 1 from seasons s where s.ends_at is null for no key update; end if;
  foreach one in array files loop
    if close_file(one, 'failed', null, null, null) -> 'closed' = 'true'::jsonb then closed := closed + 1; end if;
  end loop;
  return closed;
end $$;

CREATE OR REPLACE FUNCTION public.reclaim(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid := signed_in_account();
  stay uuid;
  file uuid;
  closes timestamptz;
  season bigint;
  had uuid;
  in_thread uuid;
  written uuid;
  nothing constant text := 'that character is not yours to take back';
begin
  -- Asked first with no lock, so another player's mask, one that waits or not, and no character at all are answered alike and at once.
  if not exists (select 1 from characters c join pound_stays s on s."character" = c.id and s.owner = caller
                 where c.id = of_character and c.owner = caller and not exists (select 1 from pound_leaves l where l.stay = s.id)) then
    raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  -- The account's row, then the mask's, and both asked again: a creation at the same moment counts after this or before it, never beside it.
  perform 1 from accounts a where a.id = caller for no key update;
  perform 1 from characters c where c.id = of_character and c.owner = caller for no key update;
  select s.id into stay from characters c join pound_stays s on s."character" = c.id and s.owner = caller
  where c.id = of_character and c.owner = caller and not exists (select 1 from pound_leaves l where l.stay = s.id);
  if stay is null then raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = '42501'; end if;
  -- While the mask's file is not ruled on, the reclaim waits for the ruling (0534): no Act and no slot yet. Asked again it answers the same.
  file := open_file_of(of_character);
  if file is not null then
    select f.closes_at into closes from adoption_files f where f.id = file;
    insert into pound_reclaims (file, stay, at) values (file, stay, clock_timestamp()) on conflict do nothing;
    return jsonb_build_object('waits', true, 'closes_at', closes);
  end if;
  if roster_full(caller) then
    raise exception 'your roster is full; giving up another character frees a slot' using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  select s.id into season from seasons s where s.ends_at is null order by s.starts_at desc limit 1;
  select s.pound_thread into had from seasons s where s.id = season for no key update;
  in_thread := pound_thread(season);
  written := write_reclaim(of_character, stay, in_thread);
  return jsonb_build_object('waits', false, 'act', act_projection(written), 'thread', case when had is null then thread_projection(in_thread) end);
end $function$
;

CREATE OR REPLACE FUNCTION public.retire_character(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare file uuid;
begin
  perform only_admins('retires a character');
  -- An open file is closed before the mask's row is taken: its letters' accounts come first in the lock order (close_file). A waiting reclaim lands or drops as it closes.
  file := open_file_of(of_character);
  if file is not null then perform close_file(file, 'failed', null, null, null); end if;
  perform 1 from characters where id = of_character for no key update;
  if not found then raise exception 'there is no such character' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if exists (select 1 from characters where id = of_character and retired_at is not null) then
    raise exception 'that character is already retired' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- One waiting to debut would debut at the next settlement all the same, named in the tally as a
  -- mask nobody can play; it is retired once it has.
  if exists (select 1 from characters where id = of_character and debuted_at is null) then
    raise exception 'that character debuts at the next settlement; it can be retired once it has' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A file that opened before the row was taken.
  file := open_file_of(of_character);
  if file is not null then perform close_file(file, 'failed', null, null, null); end if;
  update characters set retired_at = now() where id = of_character;
  -- A mask waiting in the Pound leaves it: the stay ends, at the moment the row was taken.
  insert into pound_leaves (stay, how, at)
  select s.id, 'retired', clock_timestamp() from pound_stays s where s."character" = of_character and not exists (select 1 from pound_leaves l where l.stay = s.id);
  delete from pending_turns where character = of_character;
  delete from gear_worn where character = of_character;
  return jsonb_build_object('character', of_character, 'retired', true);
end $function$
;

CREATE OR REPLACE FUNCTION public.write_staff_act(staff_key text, kind text, thread uuid, target uuid, payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid;
  whose text;
  written uuid;
  kept uuid;
  held text;
  stamped jsonb := payload;
  quoting boolean := kind = 'post' and target is not null;
  locked uuid[];
  sprung jsonb;
begin
  select c.id, c.staff_kind into who, whose from characters c where c.staff = staff_key;
  if whose = 'developer' then
    raise exception 'the developer speaks only through post_update, by an admin' using errcode = '42501';
  end if;
  if kind is null or kind not in ('post', 'spin', 'card', 'edit', 'move', 'move_keep', 'visit', 'visit_join', 'report_verdict', 'appeal_ruling', 'placement') then
    raise exception 'a staff character posts, spins, plays a card, edits, moves, keeps a move, visits or gives a verdict, a ruling or a placement, not %', coalesce(kind, 'nothing') using errcode = '22023';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'an Act''s payload is an object' using errcode = '22023'; end if;
  if who is null then raise exception 'there is no staff member "%"', staff_key using errcode = 'P0002'; end if;
  -- A persona that has not debuted writes nothing, and a benched one is silent (0082).
  select o.office into held from staff_office_now o where o.staff = staff_key;
  if held in ('waiting', 'benched') then
    raise exception 'a % persona writes nothing', held using errcode = '55000';
  end if;
  -- A move says which office made it, and an appeal's ruling which office heard it, as the office stood when it landed.
  if kind in ('move', 'appeal_ruling') and held in ('boss', 'mod') and not (payload ? 'office') then
    stamped := payload || jsonb_build_object('office', held);
  end if;
  -- A reprice's and a flash sale's Act says what its slot cost as it landed (`slotPrice`, in hundredths): `was`, the admins' own price, and `price`, the one the move set, worked out as machine_now works it out (0404). The admins
  -- may change the price later, and the Act keeps what it did. Nothing new is locked: system_tick takes the machine's one lock (hashtext('kayfabb.machine')) before it lands a machine move, and set_slot and save_machine take it to
  -- change a price, so the price read here is the one the move landed over. A slot that is not there, or a percent that is no number, stamps nothing; a caller's own `slotPrice` is never kept.
  if kind = 'move' and payload ->> 'kind' in ('repriceSlot', 'flashSale') then
    stamped := (stamped - 'slotPrice') || coalesce((
      select jsonb_build_object('slotPrice', jsonb_build_object('was', s.price, 'price',
        case when payload ->> 'kind' = 'flashSale' then s.price else least(2147483647, greatest(1, round(s.price * case when jsonb_typeof(payload #> '{params,percent}') = 'number' then (payload #>> '{params,percent}')::numeric end / 100.0)))::integer end))
      from machine_slots s
      where s.id = safe_uuid(payload #>> '{params,slot}') and (payload ->> 'kind' = 'flashSale' or jsonb_typeof(payload #> '{params,percent}') = 'number')), '{}'::jsonb);
  end if;
  -- A pool reply to a post that holds a live No quote is written as a plain reply, with no target: the paid answer is kept, and nothing springs (the post holds no back, as the two never share one). The post's plays are public.
  if quoting and exists (select 1 from no_quote_on(target)) then
    quoting := false;
    target := null;
  end if;
  -- A staff post in a thread its character is locked out of is refused, as a player's is (a spin, a card, an edit and the rest are not asked: a card goes through place_cast and place_set).
  if kind = 'post' and write_staff_act.thread is not null then perform not_locked_out(who, write_staff_act.thread); end if;
  -- A pool post that quotes: the quoted post's back, the thread and the count rows, in the lock order, before the insert.
  if quoting then
    locked := lock_for_quote(who, write_staff_act.thread, target);
    if write_staff_act.thread is not null and kind = 'post' then perform not_locked_out(who, write_staff_act.thread); end if;
  end if;
  perform set_config('kayfabb.staff_writer', 'on', true);
  -- Every staff Act is stamped with the clock and not the transaction. A move must be: each landed move opens a thread of its own, so the seq that once ordered two moves of one tick (they shared a thread) no longer does,
  -- and two moveThreads of one thread landed in one tick must still read in the order they landed (thread_place takes the latest). The rest follow, so that the Acts of one transaction (a move, its end, the Boss's line
  -- that says it) are dated in the order they were written, and a line is never dated before the end it follows.
  -- A caller that computed a time from the clock (a visit's end, a window from its start) names that instant in kayfabb.staff_act_at, and the Act is dated by it, so that what it computed from and the Act agree to the microsecond.
  insert into acts (character, kind, thread, target_act_id, payload, created_at) values (who, kind, write_staff_act.thread, target, stamped, coalesce(nullif(current_setting('kayfabb.staff_act_at', true), '')::timestamptz, clock_timestamp())) returning id, target_act_id into written, kept;
  perform set_config('kayfabb.staff_writer', '', true);
  perform set_config('kayfabb.staff_act_at', '', true);
  -- Only a post that still has its target springs: one whose quote is doctored was written with none (acts_forged_quotes).
  if quoting and kept is not null then sprung := spring_traps('quote', kept, written, held => locked); end if;
  return act_projection(written) || case when sprung is not null then jsonb_build_object('sprung', sprung) else '{}'::jsonb end;
end $function$
;

CREATE OR REPLACE FUNCTION public.acts_well_formed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t acts%rowtype;
begin
  if new.character is not null and coalesce(current_setting('kayfabb.staff_writer', true), '') <> 'on'
     and exists (select 1 from characters c where c.id = new.character and c.staff is not null) then
    raise exception 'a staff character acts only through the game''s own moves' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind in ('move', 'move_keep') and new.character is not null and not exists (select 1 from characters c where c.id = new.character and c.staff is not null) then
    raise exception 'a % is a staff character''s Act', new.kind using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'move' then
    if not exists (select 1 from move_kinds k where k.key = new.payload ->> 'kind') then
      raise exception 'there is no move kind "%"', coalesce(new.payload ->> 'kind', '') using errcode = '23514';
    end if;
    if jsonb_typeof(new.payload -> 'demand') = 'object' and not exists (select 1 from demand_kinds d where d.key = new.payload #>> '{demand,kind}') then
      raise exception 'there is no demand kind "%"', coalesce(new.payload #>> '{demand,kind}', '') using errcode = '23514';
    end if;
    if jsonb_typeof(new.payload -> 'demand') = 'object' and demand_params_problem(new.payload -> 'demand') is not null then
      raise exception 'the demand''s params are malformed at %', demand_params_problem(new.payload -> 'demand') using errcode = '23514';
    end if;
    -- Cast once here, so an expiry that is no time is refused at the door and the readers of it never meet one.
    if jsonb_typeof(new.payload -> 'expires_at') = 'string' then perform (new.payload ->> 'expires_at')::timestamptz; end if;
  end if;
  if new.kind = 'move_end' and coalesce(current_setting('kayfabb.move_end_writer', true), '') <> 'on' then
    raise exception 'a move ends only through end_move' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'card_end' and coalesce(current_setting('kayfabb.card_end_writer', true), '') <> 'on' then
    raise exception 'a card ends only through reverse_card' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind in ('draw', 'wash') and coalesce(current_setting('kayfabb.surface_writer', true), '') <> 'on' then
    raise exception 'a draw or a wash is written only through draw_on_surface and wash_surface' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.character is not null and exists (select 1 from characters c where c.id = new.character and c.debuted_at is null) then
    raise exception 'that persona has not debuted; an admin makes it a member or hires it' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if new.character is not null and exists (select 1 from characters c where c.id = new.character and c.retired_at is not null) and new.kind <> 'wash' then
    raise exception 'that character is retired; an admin can restore it' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if new.kind in ('give_up', 'reclaim') and coalesce(current_setting('kayfabb.pound_writer', true), '') <> 'on' then
    raise exception 'a give_up or a reclaim is written only through give_up and reclaim' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  -- A waiting mask makes no Act (0532): a write that passed played_by before its give-up committed is refused here, as one of a retired mask is. Its player still washes its posts, takes it back, and an announced Turn still lands
  -- (the settlement's announcement is not one written ahead).
  if new.character is not null and new.kind not in ('wash', 'reclaim') and not (new.kind = 'announce' and coalesce(new.payload ->> 'ahead', '') <> 'true') and waiting(new.character) then
    raise exception 'that character is in the Pound; you can take it back from My characters' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A placement is the agency's (0534): a staff character's, written through write_staff_act, of the give_up it rules on (checked below).
  if new.kind = 'placement' and not (coalesce(current_setting('kayfabb.staff_writer', true), '') = 'on'
                                     and exists (select 1 from characters c where c.id = new.character and c.staff is not null)) then
    raise exception 'a placement is a staff character''s Act' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'announce' then
    if new.payload ->> 'what' is distinct from 'debut' and new.payload ->> 'what' is distinct from 'turn' then
      raise exception 'an announcement is a debut or a Turn' using errcode = '23514';
    end if;
    if new.payload ->> 'what' = 'debut' and new.payload ? 'was' then
      raise exception 'a debut has no class it was' using errcode = '23514';
    end if;
    -- A debut is no longer announced (a character is active from the moment it is made), and nothing writes one; the Acts already written are untouched.
    if new.payload ->> 'what' = 'debut' then
      raise exception 'a debut is no longer announced' using errcode = '23514';
    end if;
  end if;
  -- An announcement written ahead of its Turn names the class its character's waiting Turn is to; any other names the class held when it was written.
  if new.kind = 'announce' and new.payload ? 'class' and coalesce(new.payload ->> 'ahead', '') = 'true' then
    if (new.payload ->> 'class') is distinct from (select p.class_key from pending_turns p where p.character = new.character) then
      raise exception 'an announcement ahead of a Turn names the class its character''s Turn is to' using errcode = '23514';
    end if;
  elsif (new.kind = 'unmask' or (new.kind = 'announce' and new.payload ? 'class'))
     and (new.payload ->> 'class') is distinct from (select class_key from class_now(new.character, new.created_at)) then
    raise exception 'an % names the class its character holds', new.kind using errcode = '23514';
  end if;
  if new.target_act_id is null then return new; end if;
  select * into t from acts where id = new.target_act_id;
  if new.kind = 'placement' and t.kind is distinct from 'give_up' then
    raise exception 'a placement is of a give_up' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'move_end' and (t.kind <> 'move' or t.thread <> new.thread) then
    raise exception 'a move_end is of a move, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'card_end' and (not (t.kind = 'card' or (t.kind = 'spring' and t.payload ->> 'did' = 'lockedOut')) or t.thread <> new.thread) then
    raise exception 'a card_end is of a card play or a lockout, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'move_keep' then
    if t.kind <> 'move' or t.thread <> new.thread then
      raise exception 'a move_keep is of a move, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
    end if;
    if not exists (select 1 from open_moves o where o.move_act = t.id) then
      raise exception 'only a move in force can be kept' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
    if (select c.staff from characters c where c.id = new.character) is distinct from current_boss() then
      raise exception 'only the season''s Boss keeps a move' using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
    if move_owner(t.id) is not distinct from current_boss() then
      raise exception 'that move is already the Boss''s own' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
  end if;
  if new.kind = 'edit' and (t.kind <> 'post' or t.character <> new.character or t.thread <> new.thread) then
    raise exception 'an edit is of its own author''s post, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A poll is of a post (or a spin) of its own character's, in its thread; a ballot and a close are of a poll, in its thread; an author's close is by the poll's own character.
  if new.kind = 'poll' and (not post_kind(t.kind) or t.character is distinct from new.character or t.thread <> new.thread) then
    raise exception 'a poll is of its own author''s post, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind in ('ballot', 'poll_close') and (t.kind <> 'poll' or t.thread <> new.thread) then
    raise exception 'a % is of a poll, in its thread', new.kind using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'poll_close' and new.character is not null and new.character is distinct from t.character then
    raise exception 'a poll is closed by its own author or by an admin' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind = 'card' and not post_kind(t.kind) then
    raise exception 'a card lands on a post' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A card set face down is its post's own author's, in the post's thread; a spring is its set's author's, on the set's post.
  if new.kind = 'set' and (not post_kind(t.kind) or t.character <> new.character or t.thread <> new.thread) then
    raise exception 'a card is set face down on a post of its own author''s, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'spring' and (not post_kind(t.kind) or t.thread <> new.thread or not exists (
       select 1 from acts s where s.id::text = new.payload ->> 'set' and s.kind = 'set' and s.target_act_id = t.id and s.character = new.character)) then
    raise exception 'a spring is of a card set face down on its post, by the one who set it' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A take-back is of a card set face down on the post it is on, by the one who set it, in the post's thread, while the back is live as of the take-back: not sprung, not taken back before (acts_one_take_back
  -- holds that), and not past its time. The card's own account is read from face_down, never named in the Act.
  if new.kind = 'take_back' and (not post_kind(t.kind) or t.thread <> new.thread or not exists (
       select 1 from acts s join face_down f on f.play = s.id
       where s.id::text = new.payload ->> 'set' and s.kind = 'set' and s.target_act_id = t.id and s.character = new.character and f.ends_at > new.created_at
         and not exists (select 1 from acts p where p.kind = 'spring' and (p.payload ->> 'set') = s.id::text))) then
    raise exception 'a take-back is of a live card set face down on its post, by the one who set it' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A gift is on a drive's opening play, in the play's thread: a card play whose card has a drive and whose payload names the play as its own drive. Whether the drive is still open and the amounts are donate's to say.
  if new.kind = 'donation' and (t.kind <> 'card' or t.thread <> new.thread or t.payload ->> 'drive' is distinct from t.id::text
       or not exists (select 1 from card_kinds ck where ck.key = t.payload ->> 'card' and ck.drive is not null)) then
    raise exception 'a gift is to a drive, the first play of a drive card' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  -- A draw or a wash is of a surface card's play that landed, in its thread; a wash is by the character that wrote the post under it.
  if new.kind in ('draw', 'wash') and (t.kind <> 'card' or t.thread <> new.thread or t.payload ? 'caught'
       or not exists (select 1 from card_kinds ck where ck.key = t.payload ->> 'card' and ck.surface) or not exists (select 1 from surfaces s where s.play = t.id)) then
    raise exception 'a % is of a surface card''s play, in its thread', new.kind using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if new.kind = 'wash' and new.character is distinct from (select p.character from acts p where p.id = t.target_act_id) then
    raise exception 'a wash is by the post''s own character' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if new.kind <> 'edit' and t.kind = 'edit' then
    raise exception 'an edit is not answered; answer the post' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.self_kinds()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select array['appeal_ruling', 'ban', 'card_end', 'give_up', 'infraction', 'move', 'move_end', 'open_gift', 'placement', 'reclaim', 'spring', 'unmask']
$function$
;

CREATE OR REPLACE FUNCTION public.act_self_characters(in_act uuid)
 RETURNS TABLE("character" uuid, at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
begin
  return query
  with recursive chain (id, hop, kind, "character", payload, target_act_id, made) as (
    select a.id, 0, a.kind, a.character, a.payload, a.target_act_id, a.created_at from acts a where a.id = in_act
    union all
    select t.id, c.hop + 1, t.kind, t.character, t.payload, t.target_act_id, t.created_at
    from chain c join acts t on t.id = c.target_act_id
    where c.hop < 2 and c.kind in ('move_end', 'card_end', 'appeal_ruling', 'appeal')
  )
  -- `at` null is the holder now; a moment is who held the character then.
  select distinct w.character, w.at from (
    -- A character an Act names. The Act itself changes it for who holds it now. An Act it ends or rules on is read by the player of that moment, and the mask's state changes for who holds it now,
    -- except under an upheld ruling, which changes nothing.
    select n.character, v.at
    from (
      select self_uuid(c.payload ->> 'character') as character, c.hop, c.made from chain c
      union all select self_uuid(c.payload #>> '{params,character}'), c.hop, c.made from chain c
      union all select self_uuid(c.payload ->> 'locks'), c.hop, c.made from chain c
    ) n cross join lateral (values
      (case when n.hop > 0 then n.made end, true),
      (null::timestamptz, n.hop > 0 and not exists (select 1 from chain r where r.hop = 0 and r.kind = 'appeal_ruling' and r.payload ->> 'verdict' = 'upheld'))
    ) v(at, keep)
    where v.keep
    -- An appeal ruled on is its appellant's, when they made it.
    union all select c.character, c.made from chain c where c.hop > 0 and c.kind = 'appeal'
    union all select c.character, null from chain c where c.hop = 0 and c.kind in ('unmask', 'give_up', 'reclaim')
    union all select self_uuid(b.payload ->> 'character'), v.at from chain c join ban_lifts l on l.play = c.id join acts b on b.id = l.ban cross join lateral (values (b.created_at), (null::timestamptz)) v(at)
    -- An open names the opener (its own character) and the box's character, the giver's, whose hand a return changes (open_gift).
    -- A placement changes what its give_up's player reads of the mask (0534), at the moment of the give_up: the adopter is poked by close_file, after the move.
    union all select c.character, null from chain c where c.hop = 0 and c.kind = 'open_gift'
    union all select b.character, b.created_at from chain c join acts b on b.id = c.target_act_id where c.hop = 0 and c.kind in ('open_gift', 'placement')
  ) w where w.character is not null;
end $function$
;

revoke all on function pound_setting(), roster_full(uuid), set_aside(uuid), open_file_of(uuid), write_reclaim(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function pound_setting(), roster_full(uuid), set_aside(uuid), open_file_of(uuid), write_reclaim(uuid, uuid, uuid) to service_role;
revoke all on function write_letter(uuid, text, text), files_due(integer), file_letters(uuid), close_file(uuid, text, uuid, text, text), refund_stale_files(integer) from public, anon, authenticated;
grant execute on function write_letter(uuid, text, text), files_due(integer), file_letters(uuid), close_file(uuid, text, uuid, text, text), refund_stale_files(integer) to service_role;
