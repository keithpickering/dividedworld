-- Two parts. The first is the letters and their ruling; the second, with a header of its own below, is what a character's move changes in what was already here.
--
-- PART ONE. Letters for a waiting mask, its file, the ruling and the refund (docs/plans/2026-12-21-the-pound-plan.md, Task 8; design docs/plans/2026-12-21-the-pound-design.md, sections 1 to 6). Each function replaced here is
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
--   6. reclaim (0540)         a mask with an unruled file waits for the ruling; the write of the reclaim Act moves into write_reclaim, which close_file also calls.
--   7. retire_character (0540)
--                            closes an open file as `failed` first.
--   8. write_staff_act (0523)  takes `placement`. acts_well_formed (0540): a placement is a staff character's and of a give_up.
--   9. self_kinds (0540), act_self_characters (0540)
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
  if close_file.verdict <> 'placed' and close_file.chosen is not null then raise exception 'only a placement names a letter' using errcode = '22023'; end if;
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
    -- A giver whose own letter was chosen has the mask back, and is told that alone: "dropped" would say they did not.
    if picked.account is distinct from giver then
      perform write_alert_to(giver, mask, 'ruling', case when lands then 'reclaimLanded' else 'reclaimDropped' end, coalesce(came, placement, give_act));
    end if;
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
  -- While the mask's file is not ruled on, the reclaim waits for the ruling (0545): no Act and no slot yet. Asked again it answers the same.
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
  -- The player's account before the mask, as everywhere: a file that opens before the row is taken is closed below with the giver's account already held, so their reclaim cannot wait on the mask while this waits on them.
  perform 1 from accounts a where a.id = (select c.owner from characters c where c.id = of_character) for no key update;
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
  -- A waiting mask makes no Act (0540): a write that passed played_by before its give-up committed is refused here, as one of a retired mask is. Its player still washes its posts, takes it back, and an announced Turn still lands
  -- (the settlement's announcement is not one written ahead).
  if new.character is not null and new.kind not in ('wash', 'reclaim') and not (new.kind = 'announce' and coalesce(new.payload ->> 'ahead', '') <> 'true') and waiting(new.character) then
    raise exception 'that character is in the Pound; you can take it back from My characters' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A placement is the agency's (0545): a staff character's, written through write_staff_act, of the give_up it rules on (checked below).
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
    -- A placement changes what its give_up's player reads of the mask (0545), at the moment of the give_up: the adopter is poked by close_file, after the move.
    union all select c.character, null from chain c where c.hop = 0 and c.kind = 'open_gift'
    union all select b.character, b.created_at from chain c join acts b on b.id = c.target_act_id where c.hop = 0 and c.kind in ('open_gift', 'placement')
  ) w where w.character is not null;
end $function$
;

revoke all on function pound_setting(), roster_full(uuid), set_aside(uuid), open_file_of(uuid), write_reclaim(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function pound_setting(), roster_full(uuid), set_aside(uuid), open_file_of(uuid), write_reclaim(uuid, uuid, uuid) to service_role;
revoke all on function write_letter(uuid, text, text), files_due(integer), file_letters(uuid), close_file(uuid, text, uuid, text, text), refund_stale_files(integer) from public, anon, authenticated;
grant execute on function write_letter(uuid, text, text), files_due(integer), file_letters(uuid), close_file(uuid, text, uuid, text, text), refund_stale_files(integer) to service_role;

-- ==================== PART TWO ====================
-- What a move changes elsewhere (docs/plans/2026-12-21-the-pound-plan.md, Task 8; design docs/plans/2026-12-21-the-pound-design.md; issues #2499, #2467, #2508, #2457). Nothing here needs the adoption: a move is move_mask's
-- own, and each section stands alone. Each function and view is copied whole from its latest definition, named in its section, with only what that section says changed.
--
--   1. land_rows (0519), place_cast (0540), lay_sprung (0512)  land_rows is given the account that pays and reads no owner, so a veil names the account the ledger does whatever commits in between (#2499).
--                                                              place_cast gives it its payer (the giver's, for an opened present; none, for a staff cast), lay_sprung the account on the back.
--   2. edit_post (0456)          a hidden current version is edited only by the account that wrote it (#2467).
--   3. decide (0519)             a hide-until-edited whose writer no longer holds the character is alerted as `hideMoved` (#2508).
--   4. close_appeal (0519)       a ruling that lengthens a ban or a move is told to whoever holds the character too (#2508).
--   5. move_mask (0514)          refuses a retired character (#2457).
--   6. my_cards_ended (0517)     the 'onMine' rows are dated by the end's moment (#2457).
--   7. take_back (0519)          the player who set a back with a character that is no longer theirs reads why, before played_by (#2457).
--   8. log_page (0519)           `heldSince`, since when the caller has held each character that was ever away.
--   9. mail_for_decision (0341)  the mail of section 3's writer is `hiddenMoved`, which asks for no edit (#2508).
--
-- Locks: none is new and none moves. edit_post's and take_back's new reads take no lock. move_mask's refusal reads the row it already locks.
-- Ways out: a hidden post a new player cannot edit ends by an admin's unhide; a back nobody may take ends by itself at its time; a longer ban ends by itself. Nothing here adds a state.
-- Masks: every new answer is computed from the caller's own facts (the back they set, the version they wrote, their own stretches) or is a private delivery to the account it is about. edit_post's refusal says nothing of a
-- move: an admin's hide of this post is shown to every reader, and only that is named. `heldSince` says when the caller's own hold began, which a public Act says as well.
-- Busy instance: edit_post probes one post's versions and, only where the post has a decision, its hide; take_back one back by key; my_cards_ended reads as 0517 did, by the caller's stretches, with the end found
-- by its play's target; `heldSince` reads the caller's stretches, one row for each character the player has held. Nothing grows with the instance's size.
-- Grants: land_rows is made again, its last argument being the payer, and is callable by no API role. Every other function keeps its grants.
-- Cost: no model call.

-- -------------------- 1. the veil names its payer --------------------

-- The last argument is the payer, not the caster, so the function is dropped and made again.
drop function land_rows(uuid, card_kinds, uuid, jsonb, uuid);
CREATE OR REPLACE FUNCTION public.land_rows(play uuid, kind_of card_kinds, post uuid, config jsonb, payer uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  e text;
begin
  if kind_of.veil is not null then
    insert into post_veils (play, post, veil, author, caster_account, ends_at)
    select land_rows.play, land_rows.post, kind_of.veil, a.character, land_rows.payer, (k.payload ->> 'ends')::timestamptz
    from acts a, acts k where a.id = land_rows.post and k.id = land_rows.play
    on conflict on constraint post_veils_pkey do nothing;
  end if;
  if kind_of.adds_reaction then
    e := local_emoji(land_rows.config);
    insert into post_reaction_kinds (post, key, emoji, quadrant, play)
    values (land_rows.post, local_reaction_key(e), e, land_rows.config ->> 'quadrant', land_rows.play)
    on conflict on constraint post_reaction_kinds_play_key do nothing;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.place_cast(caster uuid, card text, target uuid, config jsonb, message text, reach text, from_post uuid, payer uuid, price integer, marker jsonb DEFAULT '{}'::jsonb, in_board_thread uuid DEFAULT NULL::uuid, gift_card text DEFAULT NULL::text, gift_config jsonb DEFAULT NULL::jsonb, gift_price integer DEFAULT 0, as_id uuid DEFAULT NULL::uuid, gift_tokens integer DEFAULT NULL::integer, gift_how text DEFAULT 'spring'::text, gift_gear text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  target_kind text;
  author uuid;
  in_thread uuid;
  on_post uuid := target;
  written uuid := coalesce(place_cast.as_id, gen_random_uuid());
  gift_kind card_kinds%rowtype;
  -- A gift's landing at an open names the open in its marker: it is the post's own checks alone, whatever has happened to its giver since.
  opening boolean := coalesce(place_cast.marker ? 'opened', false);
  kind_of card_kinds%rowtype;
  layer integer;
  said text := coalesce(message, '');
  warded text;
  sprung jsonb;
  up integer;
  ends timestamptz;
  live_board timestamptz;
  where_words text;
  target_name text;
  staff_caster boolean;
  drive_id uuid;
  drive_up integer;
  quad text;
  w_why text;
  w_opens timestamptz;
  w_closes timestamptz;
  last_settled timestamptz;
  rode boolean := false;
  is_instant boolean;
  is_relief boolean;
  lightest integer;
  took integer;
  relief_rows jsonb;
  lifts jsonb;
  landing text;
  shown uuid;
  lands boolean := true;
  handed jsonb;
  shot_play uuid;
  shot_up_to text;
  shot_card text;
  shot_tried uuid[] := '{}';
  shot_try integer;
  passed_ward text;
  passed_back boolean := false;
  is_unban boolean;
  cut_play uuid;
  cut_words text;
  full_words text;
  frozen text;
  rewind_to uuid;
  rewind_why text;
  rewind_point timestamptz;
  banned_to timestamptz;
  side record;
begin
  select c.staff is not null into staff_caster from characters c where c.id = caster;
  if staff_caster is null then raise exception 'there is no such character' using errcode = 'P0002'; end if;
  -- Nobody pays for a staff character's card, and a player's is always paid for: the two must agree before anything is written.
  if staff_caster is distinct from (payer is null) then
    raise exception 'a staff character''s card is paid by no one, and a player''s by its player' using errcode = '22023';
  end if;
  if payer is null and coalesce(price, 0) <> 0 then raise exception 'a staff character''s card costs nothing' using errcode = '22023'; end if;
  if octet_length(coalesce(config, '{}')::text) > 4096 then raise exception 'a card''s configuration is at most 4 KB' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if char_length(said) > 200 then raise exception 'the message is at most 200 characters' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
  if reach is null or reach not in ('post', 'character', 'thread', 'board') then
    raise exception 'a card lands on a post, a character, a thread or a board' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  select * into kind_of from card_kinds k where k.key = place_cast.card;
  if kind_of.key is null then raise exception 'there is no such card' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- A gift that writes meets the old voice at its landing too (the wrap asked it, and the voice may be off by the open): refused as any play of it is, so the open returns the gift with these words.
  if opening then perform require_old_voice(place_cast.card); end if;
  -- A card wrapped in another (design 1.4): a wrapper carries a gift and no other card does; the gift is one a present may hold, in giftProblem's words (engine/rules/cards.ts). The gift's own configuration is the Edge Function's to read with the card's rules,
  -- as every card's is; the hand's check and the price are play_card's. Left in the order the fake answers them.
  -- A present holds one of three things (0463): a Move to spring, a card to give, or a gear to give. `gift_how` says which way a card goes; a gear is always given. A box with a gift holds exactly one of a card and a gear.
  if gift_how is null or gift_how not in ('spring', 'give') then raise exception 'a present is sprung or given' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if gift_card is not null and gift_gear is not null then raise exception 'a present holds a card or a gear, not both' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if gift_gear is not null and gift_how <> 'give' then raise exception 'a gear is given, never sprung' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if kind_of.wraps and gift_card is null and gift_gear is null then raise exception '% holds a card: choose the card to wrap in it', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if not kind_of.wraps and (gift_card is not null or gift_gear is not null) then raise exception 'only a present holds a card, and % is not one', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if gift_gear is not null then
    if reach is distinct from 'post' then raise exception 'a present is left on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    if not exists (select 1 from gear_kinds g where g.key = gift_gear) then raise exception 'there is no gear "%"', gift_gear using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
    if gift_tokens is not null then raise exception 'a gear buys no tokens' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    if payer is null then raise exception 'a staff character''s card holds no gift' using errcode = '22023'; end if;
  elsif gift_card is not null then
    if reach is distinct from 'post' then raise exception 'a present is left on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    select * into gift_kind from card_kinds k where k.key = gift_card;
    if gift_kind.key is null then raise exception 'there is no card "%"', gift_card using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
    if gift_how = 'give' then
      -- A card to give is any card held, of any rarity and type, a present included (engine/rules/cards.ts, giftProblem); only an out-of-print card is not given. It lands nowhere, so it has no price, tokens or configuration of its own.
      if gift_kind.retired_at is not null then raise exception '% is out of print, so it can''t be given', gift_kind.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if coalesce(gift_price, 0) <> 0 or gift_tokens is not null or coalesce(gift_config, '{}'::jsonb) <> '{}'::jsonb then raise exception 'a card that is given has no price, tokens or configuration' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    else
      if gift_kind.wraps then raise exception 'a present can''t hold another present' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if gift_kind.play <> 'cast' or not ('post' = any (gift_kind.reaches)) then raise exception 'a present holds a Move that is cast on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if gift_kind.needs_message is not null or gift_kind.replies or gift_kind.surface then raise exception 'a present can''t hold a card that needs words of its own' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      -- A card that writes is a gift (#1274): its tokens are bought now, as at any play of it, and the open lands the write with them.
      perform require_write_tokens(gift_card, gift_tokens);
      if octet_length(coalesce(gift_config, '{}')::text) > 4096 then raise exception 'a card''s configuration is at most 4 KB' using hint = 'kayfabb.refusal', errcode = '22001'; end if;
    end if;
    if payer is null then raise exception 'a staff character''s card holds no gift' using errcode = '22023'; end if;
  elsif gift_tokens is not null then
    raise exception 'only a present buys tokens for a gift' using hint = 'kayfabb.refusal', errcode = '22023';
  elsif gift_how is distinct from 'spring' then
    raise exception 'only a present is given' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The gift's own extra price is part of the price the caller computed, and nothing else is.
  if coalesce(gift_price, 0) < 0 or (gift_card is null and coalesce(gift_price, 0) <> 0) or coalesce(gift_price, 0) > coalesce(price, 0) then
    raise exception 'a gift''s price is between 0 and what the play costs' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if kind_of.play = 'set' then raise exception '% is set face down on your own post' , kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if kind_of.play not in ('cast', 'use') then raise exception '% is not played on a post', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if not (reach = any (kind_of.reaches)) then
    raise exception 'this card lands on %', reach_list(kind_of.reaches) using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A Gimmick never goes on a board, whatever its card lists (the catalog check refuses a card that lists one).
  if kind_of.play = 'use' and reach = 'board' then
    raise exception '% is never used on a board', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A staff character casts no card that carries a gimmick (a cast earn): the settlement leaves a staff character's Acts out, so the play's Lens would claim a boost that is never paid. Plain words, no refusal hint:
  -- a pool persona is never offered one (cards.ts, staffOffers), so this is for a caller that skipped the offer.
  if staff_caster and kind_of.play = 'cast' and kind_of.gimmick is not null then
    raise exception 'a staff character casts no card that carries an earn' using errcode = '22023';
  end if;
  -- Nor a card with a discipline: infract refuses a staff character, and the staff's rulings are The System's own, which these are player moves around. Plain words, no refusal hint, for the same reason.
  if staff_caster and kind_of.play = 'cast' and kind_of.discipline is not null then
    raise exception 'a staff character casts no card that has a discipline' using errcode = '42501';
  end if;
  -- Nor a card that ends a Gimmick: the Gimmick it names is a player's play, and a persona does not choose one (the Buzzkill design, section 2.5). Plain words, no refusal hint, for the same reason.
  if staff_caster and kind_of.cuts is not null then
    raise exception 'a staff character casts no card that ends a Gimmick' using errcode = '42501';
  end if;
  -- Nor a duel card: a duel is between two players' characters. Plain words, no refusal hint, for the same reason.
  if staff_caster and kind_of.duel is not null then
    raise exception 'a staff character cannot play %', kind_of.name using errcode = '42501';
  end if;
  -- A relief or an unban is over when it lands (card notes, Part 5): it leaves no effect, takes no place in a stack and has no time up, so it writes no `ends` and no play_reach row.
  is_relief := kind_of.discipline ->> 'kind' = 'relief';
  is_unban := coalesce(kind_of.discipline ->> 'kind' = 'unban', false);
  -- A card that cuts is over when it lands too: no `ends`, no play_reach row, no layer, no place in a stack. The play it names is read here only when it is a uuid (cut_refusal says the rest).
  is_instant := coalesce(kind_of.discipline ->> 'kind' in ('relief', 'unban'), false) or kind_of.cuts is not null;
  if kind_of.cuts is not null and config ->> 'play' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then cut_play := (config ->> 'play')::uuid; end if;

  if reach = 'post' then
    -- The target's row is locked, so plays on one post are laid one at a time and each counts the last.
    select a.kind, a.character, a.thread into target_kind, author, in_thread from acts a where a.id = target for no key update;
    if not coalesce(post_kind(target_kind), false) then raise exception 'a card lands on a post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- Only a post's author opens its box, so a post no account owns (a staff character's) is turned away at the wrap, in the same words for every caster: who is on staff is public. The giver's own post is allowed.
    if (gift_card is not null or gift_gear is not null) and not exists (select 1 from characters c where c.id = author and c.owner is not null) then
      raise exception 'a present is left on a player''s post, since only its author can open it' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    -- A character locked out of the post's thread plays nothing there. Asked here, before the ward, the back or anything written, so the Move that springs a lockout is not refused by the lockout it springs: the spring is
    -- written below, after this, and nothing after it asks again. It reads the public spring alone, so the same words come whoever owns the caster.
    if not opening then perform not_locked_out(caster, in_thread); end if;
    if kind_of.play = 'use' and author is distinct from caster then
      raise exception '% is used on your own post' , kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
    -- Task 4 (section 3), taking the fall: a fall is played on a post whose author is not hidden, on a player's post, and on another character's. Both read public facts of the post's author (a staff flag, a character: who wrote a post is public),
    -- and compare characters, never accounts, so a second mask of the author's account may take the fall and no refusal differs with who owns the caster or the author. The stack count below is as for any card.
    if kind_of.discipline ->> 'kind' = 'fall' then
      -- A post under a live author veil (0357) is shown under the stand-in to everyone, and a fall is all about whose post it is: the refusals below compare the caster with the TRUE author, so the author's own
      -- masks would meet the own-post words while every other caster's fall landed. So while the veil is up a fall is refused first, in one sentence and one code for every caster alike, before anything is
      -- paid or written (no Mod Bot visits a veiled post, so a fall there could not be taken before the veil ends in any case). The time is the veil's own end, public as the veil is.
      if author_veiled(target) then
        raise exception 'this post''s author is hidden until %; nobody takes the fall for it before then', refusal_time(author_veil_ends(target)) using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
      if exists (select 1 from characters c where c.id = author and c.staff is not null) then
        raise exception '% is played on a player''s post', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      if author is not distinct from caster then
        raise exception '% is played on another character''s post', kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
    end if;
    -- A card that stops quotes is not laid on a post that holds a card face down: a back springs on a quote, and the two would pull against each other. A back is live by the predicate place_set uses (public, since
    -- the back is); the post's row is locked above and place_set takes the same row first, so the two are laid one at a time.
    if kind_of.play = 'use' and kind_of.gimmick ->> 'kind' = 'noQuote'
       and exists (select 1 from face_down f where f.post = target and f.ends_at > now()
                   and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
                   and not exists (select 1 from acts s where s.kind = 'take_back' and (s.payload ->> 'set') = f.play::text)) then
      raise exception '% stops quotes, and this post holds a card face down; take that card back first', kind_of.name using hint = 'kayfabb.refusal', errcode = '23505';
    end if;
    -- One global order over play_reach rows: every cast takes the caster's live pierce rows up front, in ONE statement ordered by play id (a cut of a Gimmick on a character adds the named play's row to that same
    -- statement), before the loop below chooses which pierce to spend. The loop keeps its own choosing order (oldest first) but then takes no row it does not already hold, so no two casts can hold rows in opposite
    -- orders: a cut of a Cheap Shot and that Cheap Shot's spending cast, or two casts of one character, wait on one another's rows one way round only. cut_refusal is asked after the lock, so a play spent or
    -- ended while this waited is read as it now stands. The pierce loop never chooses the play a cut names: a cut spends no pierce on the Gimmick it ends (else reversing the cut would leave it ended by the pierce clause). (A pierce played after this statement by the same caster in another session is a row this one never holds.)
    if kind_of.play = 'cast' and not staff_caster then
      perform 1 from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
      where r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce'
      order by r.play for update of r;
    end if;
    -- The caster's pierce, locked last before the Ward check (no other writer locks a play_reach row), so two casts by one character take it one after the other, and the second, reading after the
    -- lock, finds it spent. A pierce is read by a cast alone (not a Use) and not by a staff character's, which holds none. A pierce found spent once the lock is held (a concurrent cast spent it) is
    -- set aside and the next live, unspent one is locked and asked in turn, at most three tries; a caster holding no other pierce goes on with none.
    if kind_of.play = 'cast' and not staff_caster then
      shot_tried := '{}';
      for shot_try in 1..3 loop
        select r.play, ck.gimmick ->> 'upTo', k.payload ->> 'card' into shot_play, shot_up_to, shot_card
        from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
        where r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce' and not card_ended(r.play) and r.play <> all (shot_tried) and r.play is distinct from cut_play
        order by k.created_at, k.id limit 1 for update of r;
        -- Asked again in a statement of its own, after the lock: a cast that held the row first may have spent it.
        exit when shot_play is null or not card_ended(shot_play);
        shot_tried := shot_tried || shot_play;
        shot_play := null; shot_up_to := null; shot_card := null;
      end loop;
    end if;
    -- A live ward Gimmick on the post turns away a cast its rarity, flavor or name covers, in the same words for everyone (cards.ts's wardWords). A pierce passes a ward whose card is no rarer than it.
    if kind_of.play = 'cast' then
      warded := ward_refusal('post', target, kind_of, shot_up_to);
      if warded is not null then raise exception '%', warded using hint = 'kayfabb.refusal', errcode = '42501'; end if;
      -- The freeze guards a play whose reach is the post, as the wards do and as the engine does (cards.ts, frozenRefusal): a card played from a rewound post at a character, a thread or a board is not on the post and is not turned away.
      -- A live rewind on the post turns away every card up to its rarity, in the same words for everyone (cards.ts's rewindWords), and a pierce passes a rewind whose card is no rarer than it. It sits right after the Ward and before
      -- the stack, the effects limit (post_room_words) and everything written: the post's row is held (above), as the limit is read under that same lock, so a rewind played at the same moment is seen by the card behind it. A rewind is face up,
      -- so the refusal reads public facts alone (the incoming card's rarity, the rewind's card and its time).
      frozen := rewind_refusal(target, kind_of, shot_up_to);
      if frozen is not null then raise exception '%', frozen using hint = 'kayfabb.refusal', errcode = '42501'; end if;
      if shot_play is not null then
        select w.card into passed_ward from wards_against('post', target, kind_of) w where rarity_rank(w.rarity) <= rarity_rank(shot_up_to) order by w.at, w.play limit 1;
      end if;
      -- What the card's landing refuses on this post (land_refusal): public facts alone, the same words for every caster, and before anything is written.
      landing := land_refusal(kind_of, target, coalesce(config, '{}'));
      if landing is not null then raise exception '%', landing using hint = 'kayfabb.refusal', errcode = land_refusal_code(landing); end if;
      -- A card that cuts: the Gimmick it names is up on this post and no rarer than its upTo (public plays and printed rarity alone, the same words for every caster). The post's row is held, so the Gimmicks are read as they stand.
      cut_words := cut_refusal(kind_of, 'post', target, coalesce(config, '{}'));
      if cut_words is not null then raise exception '%', cut_words using hint = 'kayfabb.refusal', errcode = '55000'; end if;
      -- A rewind names a point of this post's History: `to` is one of its versions, and showing that version must change what the post shows now (rewind_point_problem, the engine's words in the engine's order). A missing or malformed `to`
      -- is no version, so it gets the "pick a point" words and never a cast error. The point it names is written beside `ends` below, so the play is read as the post at that time for as long as it is up. The words read public facts alone
      -- (the post's versions and its plays), the same for every caster.
      if kind_of.rewind is not null then
        rewind_to := case when coalesce(config, '{}') ->> 'to' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (config ->> 'to')::uuid end;
        rewind_why := rewind_point_problem(target, rewind_to);
        if rewind_why is not null then raise exception '%', rewind_why using hint = 'kayfabb.refusal', errcode = '22023'; end if;
        rewind_point := rewind_point_at(target, rewind_to);
      end if;
    elsif kind_of.play = 'use' then
      -- A Use on the author's own post meets a live rewind's freeze as a Move does (a Use has no Ward asked of it and holds no pierce), in the same words and at the same place in the order, before the stack and the limit.
      frozen := rewind_refusal(target, kind_of);
      if frozen is not null then raise exception '%', frozen using hint = 'kayfabb.refusal', errcode = '42501'; end if;
    end if;
    -- A card with a time up ends at it, whatever it holds (a skim, a veil, a use card): the stack below and the end both read the play's `ends`.
    if kind_of.lasts is not null then ends := now() + kind_of.lasts; end if;
    -- The stack counts the plays still up: a caught play, an ended Use and a play beyond a post sitting here hold no place. The
    -- layer goes on from the last one taken, so no layer is taken twice (acts_card_layers); a play written before layers counts as
    -- one (0016).
    -- A skim card names the reaction quadrant it skims, one of the four, in its configuration.
    quad := coalesce(config, '{}') ->> 'quadrant';
    if kind_of.skim is not null and not coalesce(quad = any (array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative']), false) then
      raise exception 'this card names a reaction quadrant' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    -- A card that clears for good holds no place in its stack once its author has cleared it for every version of the post (effect_cleared with no version; the layer still counts it, so none is taken twice).
    select count(*) filter (where (k.payload ->> 'ends' is null or (k.payload ->> 'ends')::timestamptz > now()) and not card_ended(k.id)
                             and not (kind_of.clears_for_good and effect_cleared(k.id, null))),
           greatest(coalesce(max((k.payload ->> 'layer')::integer), 0), count(*)) + 1
      into up, layer
    from acts k where k.kind = 'card' and k.target_act_id = target and k.payload ->> 'card' = card and not (k.payload ? 'caught')
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'instant');
    -- A drive card's stack is counted in the post's open drive only: the drive whose latest play, plus the card's `lasts`, is still ahead. A play joins it, or opens a drive of its own id.
    if kind_of.drive is not null then
      select d.drive, count(*) into drive_id, drive_up from drive_plays(target, card) d
      group by d.drive having max(d.created_at) + span_interval(kind_of.drive -> 'lasts') > now()
      order by max(d.created_at) desc limit 1;
      if drive_id is null then
        drive_id := written;
        up := 0;
      else
        up := drive_up;
        if up >= kind_of.stack then raise exception 'this post''s drive already carries % appeals', kind_of.stack using hint = 'kayfabb.refusal', errcode = '23505'; end if;
      end if;
    end if;
    if kind_of.skim is not null then
      -- A skim card's stack is one live play of it per quadrant on the post (the plays still up, as above), whatever the card's `stack` says.
      select count(*) into up from acts k
      where k.kind = 'card' and k.target_act_id = target and k.payload ->> 'card' = card and not (k.payload ? 'caught')
        and coalesce(k.payload ->> 'reach', 'post') = 'post' and k.payload #>> '{config,quadrant}' = quad
        and (k.payload ->> 'ends' is null or (k.payload ->> 'ends')::timestamptz > now()) and not card_ended(k.id);
      if up >= 1 then raise exception 'this post already carries that card for that quadrant' using hint = 'kayfabb.refusal', errcode = '23505'; end if;
    elsif up >= kind_of.stack then
      if kind_of.surface then raise exception 'This post is already a wall. Draw on it instead.' using hint = 'kayfabb.refusal', errcode = '23505'; end if;
      if kind_of.stack = 1 then raise exception 'this post already carries that card' using hint = 'kayfabb.refusal', errcode = '23505'; end if;
      raise exception 'this post already carries % of that card, the most it takes', kind_of.stack using hint = 'kayfabb.refusal', errcode = '23505';
    end if;
    -- A play that draws an effect takes a slot on the post, and the post's row is held, so two plays racing for the last slot land one at a time (post_room_words, 0411).
    if kind_of.draws_effect then
      full_words := post_room_words(target);
      if full_words is not null then raise exception '%', full_words using hint = 'kayfabb.refusal', errcode = '23505'; end if;
    end if;
    if kind_of.play = 'cast' then
      -- A cast on a post meets that post's back: a Trap Card that names this very card catches it, whatever its rarity, and takes it; a ride back lets it land and is paid by its votes (`did` is
      -- rode). Nothing pays out here, so spring_traps is given the card's key and neither a price nor a caster; the paying account goes only as the one who is not told of their own back.
      -- A rewind's own play lands frozen (design 2.6 and 4.3): it names a point of the post and takes hold at once, so no back already face down there catches or springs on it (the back stays set, and springs later where a trigger meets
      -- it once the rewind is over). The next play on the post meets the back as it always did, but under the rewind spring_traps springs nothing.
      if kind_of.rewind is null then
        sprung := spring_traps('cast', target, written, card, actor => payer, passing => shot_up_to, locking => caster);
      end if;
      -- A back the pierce passed answers `passed` and wrote nothing: the cast met no back.
      if sprung ->> 'passed' = 'true' then passed_back := true; sprung := null; end if;
      rode := sprung is not null and sprung -> 'payload' ->> 'did' = 'rode';
      -- The cast lands when no back caught it: it met none, or a back that rides, refunds or locks its caster out. The order is the Ward first (above), then the back, then the sign; a cast is handed back once at most.
      lands := sprung is null or sprung -> 'payload' ->> 'did' in ('rode', 'returned', 'lockedOut');
      if lands and payer is not null then
        if sprung -> 'payload' ->> 'did' = 'returned' then
          handed := jsonb_build_object('by', sprung -> 'payload' ->> 'set', 'card', sprung -> 'payload' ->> 'card');
        else
          -- The post's live refunds Gimmick: the latest play on this post whose card has refunds, is still up, names this card's flavor and has handed back fewer casts than its count. A card that cuts is never handed back by the Gimmick it names (the owner's answer, #965): the cutting card is consumed; a cut of another Gimmick is handed back by a refunds Gimmick still up as any Salty Move is. The post's row is locked
          -- above, so two casts are counted one after the other.
          select jsonb_build_object('by', k.id, 'card', k.payload ->> 'card') into handed
          from acts k join card_kinds rk on rk.key = k.payload ->> 'card'
          where k.kind = 'card' and k.target_act_id = target and coalesce(k.payload ->> 'reach', 'post') = 'post' and rk.refunds is not null
            and k.id is distinct from cut_play
            and (k.payload ->> 'ends')::timestamptz > now() and not card_ended(k.id)
            and rk.refunds -> 'flavors' ? kind_of.alignment
            and (select count(*) from acts h where h.kind = 'card' and h.target_act_id = target and h.payload #>> '{handedBack,by}' = k.id::text) < (rk.refunds ->> 'count')::integer
          order by k.created_at desc, k.id desc limit 1;
        end if;
      end if;
    end if;
  else
    -- The target's row is locked, so plays on one target are laid one at a time and each counts the last; two board cards on one
    -- board both wait here, and the second sees the first.
    if reach = 'character' then
      -- The lock order is post, then visits_open, then character, everywhere (a visit's filing takes the post's row first and, in infract, its author's character after): the post the card is played from is held `for share`
      -- before the target character's row, so a card on a character and a filing on that post never hold one each and wait on the other. (Before 0357 the character came first.)
      perform 1 from acts a where a.id = from_post and post_kind(a.kind) for share;
      -- A duel is of two characters, so both rows are held, in id order in one statement: of two casts that share a side one waits for the other, and crossing casts cannot hold one row each. A filing takes
      -- the same row, so a ban that landed while this waited is asked again (play_card asked before the lock).
      if kind_of.duel is not null then
        perform 1 from characters c where c.id in (target, caster) order by c.id for no key update;
        perform not_banned(caster);
      end if;
      perform 1 from characters c where c.id = target for no key update;
      if not found then raise exception 'there is no such character' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      select c.name into target_name from characters c where c.id = target;
      -- The stand-in is shown in place of an author, so a card on it would be a card on whoever it stands for.
      if target is not distinct from stand_in() then raise exception 'no card is played on a stand-in' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      -- The post it is played from is held `for share` before it is read: a veil cast on that post (which takes the row `for no key update`) checks for a card played from it after taking it, so the card and the veil
      -- are laid one at a time, and whichever is second reads what the first left (a veiled post is not its character's, so the card is refused; a post a card was played from takes no veil). The post's row is
      -- held already (above, before the character's), and a veil cast holds the post's row and takes no character's row, so the order closes no cycle.
      select a.thread, a.character into in_thread, shown from acts_public a where a.id = from_post and post_kind(a.kind);
      -- A post under a live author veil is shown under the stand-in to everyone, so a card on a character played from it is a card on the stand-in whoever the caster names, the post's author included: one refusal, in the
      -- words and the code a third player meets naming the stand-in itself, and the same whoever owns the post. (A post that is not veiled is refused as it was, for a character that is not its own.)
      if shown is not null and shown is not distinct from stand_in() then raise exception 'no card is played on a stand-in' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      if in_thread is null or shown is distinct from target then raise exception 'a card on a character is played from one of its posts' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
      perform not_locked_out(caster, in_thread);
      on_post := from_post;
      if kind_of.play = 'use' and target is distinct from caster then
        raise exception '% is used on your own character', kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
      -- A card with a discipline lands on a player's character, never a staff character: who is on staff is public, and the words are the same for every caller.
      if kind_of.discipline is not null and exists (select 1 from characters c where c.id = target and c.staff is not null) then
        raise exception '% lands on a player''s character', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      -- The duel's own refusals, each from public facts alone (staff flags, bans, settlement times, duels), in the same words whoever owns the two characters, and before the Ward, which still turns a cast away after.
      if kind_of.duel is not null then
        if exists (select 1 from characters c where c.id = target and c.staff is not null) then
          raise exception '% lands on a player''s character', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
        end if;
        if target is not distinct from caster then
          raise exception 'a character cannot play % on itself', kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
        end if;
        -- A mask in the Pound earns nothing, so it would nearly always lose (0540). The stay is public, and the words are the same for every caster.
        if waiting(target) then
          raise exception '% is waiting in the Pound and earns no Aura, so it cannot be in %', target_name, kind_of.name using hint = 'kayfabb.refusal', errcode = '22023';
        end if;
        banned_to := banned_until(target);
        if banned_to is not null then
          raise exception '% is banned until %, and a banned character cannot be in %', target_name, refusal_time(banned_to), kind_of.name using hint = 'kayfabb.refusal', errcode = '55000';
        end if;
        select w.opens, w.closes, w.why into w_opens, w_closes, w_why from scored_as_window(now()) w;
        if w_why is not null then raise exception '%', w_why using hint = 'kayfabb.refusal', errcode = '55000'; end if;
        -- The caster's side first, and each side's running duel before its rest.
        for side in
          select c.name, d.card, d.closes, d.rests_until
          from (values (1, caster), (2, target)) x(n, id) join characters c on c.id = x.id cross join lateral duel_last(x.id) d
          order by x.n
        loop
          if side.closes > now() then
            raise exception '% is already in % until %', side.name, side.card, refusal_time(side.closes) using hint = 'kayfabb.refusal', errcode = '23505';
          end if;
          if side.rests_until > now() then
            raise exception '% was in % and rests until %', side.name, side.card, refusal_time(side.rests_until) using hint = 'kayfabb.refusal', errcode = '55000';
          end if;
        end loop;
      end if;
    elsif reach = 'thread' then
      perform 1 from threads t where t.id = target for no key update;
      if not found then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      select t.title into target_name from threads t where t.id = target;
      in_thread := target;
      perform not_locked_out(caster, in_thread);
      select a.id, a.character into on_post, author from acts a where a.thread = target and a.seq = 1;
      if on_post is null then raise exception 'that thread has no post yet' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      -- A Gimmick on a thread is a match stipulation, so only on a thread the caster's own character started. Who started a thread is public, and the refusal says nothing of anyone else's.
      if kind_of.play = 'use' and author is distinct from caster then
        raise exception '% is used on a thread your own character started', kind_of.name using hint = 'kayfabb.refusal', errcode = '42501';
      end if;
    else
      perform 1 from boards b where b.id = target for no key update;
      if not found then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
      select b.name into target_name from boards_now b where b.id = target;
      -- The card is written in a thread on the board it lands on, the one the caster named: a thread's place is public, and so are the words, the same for every caller. A board with no thread at all is told to start one;
      -- a thread of another board, one that does not exist and none named are told to pick one. The caster is held to the thread's lockout as for any play in it.
      if in_board_thread is null or not exists (select 1 from threads t where t.id = in_board_thread and t.board = target) then
        if not exists (select 1 from threads t where t.board = target) then
          raise exception 'start a thread on % first', target_name using hint = 'kayfabb.refusal', errcode = '22023';
        end if;
        raise exception 'pick a thread on % to play it in', target_name using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      in_thread := in_board_thread;
      perform not_locked_out(caster, in_thread);
      on_post := null;
      -- One board card at a time, of any card.
      select max(r.ends_at) into live_board from play_reach r where r.board = target and r.ends_at > now() and not card_ended(r.play);
      if live_board is not null then
        raise exception 'this board already carries a board card until %', refusal_time(live_board) using hint = 'kayfabb.refusal', errcode = '23505';
      end if;
    end if;
    -- A scored-as card on a character names a class the instance has and a window that can be named, once for the character in that window. The window is public (settlements, seasons, settings).
    if kind_of.scores_as then
      if not exists (select 1 from class_kinds ck where ck.key = coalesce(config, '{}') ->> 'class') then
        raise exception 'there is no such class' using hint = 'kayfabb.refusal', errcode = '22023';
      end if;
      select w.opens, w.closes, w.why into w_opens, w_closes, w_why from scored_as_window(now()) w;
      if w_why is not null then raise exception '%', w_why using hint = 'kayfabb.refusal', errcode = '55000'; end if;
      select max(x.ends_at) into last_settled from settlements x;
      if exists (select 1 from play_reach r join acts k on k.id = r.play join card_kinds sk on sk.key = k.payload ->> 'card'
                 where r.character = target and sk.scores_as and k.created_at >= last_settled and not card_ended(k.id)) then
        raise exception 'this character already has a class named for the window after the next settlement' using hint = 'kayfabb.refusal', errcode = '23505';
      end if;
    end if;
    -- One global order over play_reach rows: every cast takes the caster's live pierce rows up front, in ONE statement ordered by play id (a cut of a Gimmick on a character adds the named play's row to that same
    -- statement), before the loop below chooses which pierce to spend. The loop keeps its own choosing order (oldest first) but then takes no row it does not already hold, so no two casts can hold rows in opposite
    -- orders: a cut of a Cheap Shot and that Cheap Shot's spending cast, or two casts of one character, wait on one another's rows one way round only. cut_refusal is asked after the lock, so a play spent or
    -- ended while this waited is read as it now stands. (A pierce played after this statement by the same caster in another session is a row this one never holds.)
    if kind_of.play = 'cast' and not staff_caster then
      perform 1 from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
      where (r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce') or (kind_of.cuts is not null and r.play = cut_play)
      order by r.play for update of r;
    end if;
    -- The caster's pierce, locked last before the Ward check (no other writer locks a play_reach row), so two casts by one character take it one after the other, and the second, reading after the
    -- lock, finds it spent. A pierce is read by a cast alone (not a Use) and not by a staff character's, which holds none. A pierce found spent once the lock is held (a concurrent cast spent it) is
    -- set aside and the next live, unspent one is locked and asked in turn, at most three tries; a caster holding no other pierce goes on with none.
    if kind_of.play = 'cast' and not staff_caster then
      shot_tried := '{}';
      for shot_try in 1..3 loop
        select r.play, ck.gimmick ->> 'upTo', k.payload ->> 'card' into shot_play, shot_up_to, shot_card
        from play_reach r join acts k on k.id = r.play join card_kinds ck on ck.key = k.payload ->> 'card'
        where r.character = caster and r.ends_at > now() and ck.gimmick ->> 'kind' = 'pierce' and not card_ended(r.play) and r.play <> all (shot_tried) and r.play is distinct from cut_play
        order by k.created_at, k.id limit 1 for update of r;
        -- Asked again in a statement of its own, after the lock: a cast that held the row first may have spent it.
        exit when shot_play is null or not card_ended(shot_play);
        shot_tried := shot_tried || shot_play;
        shot_play := null; shot_up_to := null; shot_card := null;
      end loop;
    end if;
    -- A live ward Gimmick on the character, thread or board turns away a cast its rarity, flavor or name covers, on its own target only. A pierce passes a ward whose card is no rarer than it.
    if kind_of.play = 'cast' then
      warded := ward_refusal(reach, target, kind_of, shot_up_to);
      if warded is not null then raise exception '%', warded using hint = 'kayfabb.refusal', errcode = '42501'; end if;
      if shot_play is not null then
        select w.card into passed_ward from wards_against(reach, target, kind_of) w where rarity_rank(w.rarity) <= rarity_rank(shot_up_to) order by w.at, w.play limit 1;
      end if;
      -- A card that cuts: the Gimmick it names is up on this character and no rarer than its upTo, asked after the Ward and after the lock above.
      cut_words := cut_refusal(kind_of, 'character', target, coalesce(config, '{}'));
      if cut_words is not null then raise exception '%', cut_words using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    end if;
    -- A relief or an unban reads the character's public bar or bans with its row held (the lock infract takes, so a filing and a heart on one character go one after the other), and is
    -- refused before anything is spent or written, in the same words for every caller (a bar and a ban are public: warn_points and banned_until are on every postbit).
    if is_relief then
      -- The lightest band is the least of the three band values the settings hold; a bar with fewer points than the card takes gives what it has. The walk is read once, in one statement: the live infractions
      -- (live_infractions, the predicate warn_points sums), oldest first, each giving what is left on it until the card has taken what it says. `took` is the sum of those rows and the rows are what is
      -- written below, so the Act's words and its relief rows cannot disagree (an appeal's ruling takes no lock on the character and may land between two reads).
      lightest := (select min(v::integer) from jsonb_each_text(setting('warnBar') -> 'bands') b(k, v));
      select jsonb_agg(jsonb_build_object('infraction', w.id, 'points', w.pts) order by w.created_at, w.id), coalesce(sum(w.pts), 0)::integer into relief_rows, took
      from (
        select l.id, l.created_at,
               least(l.left_over, greatest(0, least(case when kind_of.discipline ->> 'points' = 'all' then sum(l.left_over) over () else lightest end, sum(l.left_over) over ())
                                                    - (sum(l.left_over) over (order by l.created_at, l.id) - l.left_over))) as pts
        from live_infractions(target) l where l.left_over > 0
      ) w where w.pts > 0;
      if took = 0 then raise exception 'this character''s warn bar is empty' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    elsif is_unban then
      -- Every ban running on the character, by the end each has now: a late filing can lay a second.
      select jsonb_agg(jsonb_build_object('ban', x.id, 'until', x.ends) order by x.created_at, x.id) into lifts
      from (select b.id, b.created_at, ban_ends(b.id) as ends from acts b where b.kind = 'ban' and b.payload ->> 'character' = target::text) x where x.ends > now();
      if lifts is null then raise exception 'this character is not banned' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    end if;
    if not is_instant then
      select count(*) into up from play_reach r join acts k on k.id = r.play
      where r.ends_at > now() and not card_ended(r.play) and k.payload ->> 'card' = card
        and case place_cast.reach when 'character' then r.character = target when 'thread' then r.thread = target else r.board = target end;
      if up >= kind_of.stack then
        where_words := 'this ' || reach;
        if kind_of.stack = 1 then raise exception '% already carries that card', where_words using hint = 'kayfabb.refusal', errcode = '23505'; end if;
        raise exception '% already carries % of that card, the most it takes', where_words, kind_of.stack using hint = 'kayfabb.refusal', errcode = '23505';
      end if;
      ends := now() + least(coalesce(kind_of.lasts, span_interval(setting('reachLasts') -> reach)), span_interval(setting('reachLasts') -> reach));
      -- A scored-as play, or a duel, lasts until its window closes, not a time from now.
      if kind_of.scores_as or kind_of.duel is not null then ends := w_closes; end if;
    end if;
  end if;

  -- A card that needs words refuses a blank message in its own words, after the landing's refusals as the engine says them (decided, engine/rules/cards.ts); the message is trimmed as casterMessage trims it.
  if kind_of.needs_message is not null and btrim(said, E' \t\r\n\f\v') = '' then
    raise exception '%', kind_of.needs_message using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  begin
    insert into acts (id, character, kind, thread, target_act_id, payload)
    values (written, caster, 'card', in_thread, on_post, jsonb_build_object('card', card, 'message', said,
      'config', (case when kind_of.seeded then coalesce(config, '{}') - 'seed' else coalesce(config, '{}') end) - case when kind_of.draws is not null then array['drawn'] else '{}'::text[] end)
      || case when reach <> 'post' then jsonb_build_object('reach', reach, reach, target, 'targetName', target_name)
                || case when not is_instant then jsonb_build_object('ends', ends)
                        when is_relief then jsonb_build_object('instant', true, 'took', took)
                        when kind_of.cuts is not null then jsonb_build_object('instant', true)
                        else jsonb_build_object('instant', true, 'lifted', lifts) end
              when not lands then jsonb_build_object('caught', sprung -> 'payload' ->> 'set')
              -- A card that cuts is over when it lands: no layer, so no place in a stack and nothing for acts_card_layers to collide on. A back that rode or locked its caster out is still named.
              when kind_of.cuts is not null then jsonb_build_object('instant', true)
                || case when rode then jsonb_build_object('rode', sprung -> 'payload' ->> 'set')
                        when sprung is not null and sprung -> 'payload' ->> 'did' = 'lockedOut' then jsonb_build_object('lockedOut', sprung ->> 'id') else '{}'::jsonb end
              when rode then jsonb_build_object('layer', layer, 'rode', sprung -> 'payload' ->> 'set')
              -- A lockout back's spring names the play (`by`); the play names the spring (`lockedOut`), so the caster's alert and log line read it on from the play as a ride's are read from `rode`.
              when sprung is not null and sprung -> 'payload' ->> 'did' = 'lockedOut' then jsonb_build_object('layer', layer, 'lockedOut', sprung ->> 'id')
              else jsonb_build_object('layer', layer) end
      -- What handed the cast back to its caster's hand (the back's set play or the sign's play, with its card), as a public fact of the cast; the caster's ledger row below is the other half.
      || case when handed is not null then jsonb_build_object('handedBack', handed) else '{}'::jsonb end
      -- The Gimmick a landed cut ended (its play and its card), a public fact of the Move that card_cut_at reads; a play a back caught never lands and carries none.
      || case when kind_of.cuts is not null and lands then jsonb_build_object('cut', jsonb_build_object('play', cut_play, 'card', (select a.payload ->> 'card' from acts a where a.id = cut_play))) else '{}'::jsonb end
      -- The pierce the cast was made under, whether it lands or is caught: its play, its card, and the oldest ward it got past (a public fact of the Move, which the Lens line reads).
      || case when shot_play is not null then jsonb_build_object('pierce', jsonb_strip_nulls(jsonb_build_object('by', shot_play, 'card', shot_card, 'ward', passed_ward))) else '{}'::jsonb end
      || case when kind_of.scores_as or kind_of.duel is not null then jsonb_build_object('starts', w_opens) else '{}'::jsonb end
      || case when kind_of.seeded then jsonb_build_object('seed', floor(random() * 2147483648)::bigint) else '{}'::jsonb end
      || case when kind_of.draws is not null then jsonb_build_object('drawn', kind_of.draws[1 + floor(random() * cardinality(kind_of.draws))::integer]) else '{}'::jsonb end
      || case when reach = 'post' and drive_id is not null then jsonb_build_object('drive', drive_id) else '{}'::jsonb end
      -- The post's public reaction counts when the play was made (a snapshot), withheld where a live totals veil withholds them.
      || case when reach = 'post' and not exists (select 1 from post_veils_live v where v.post = on_post and v.veil = 'totals')
              then jsonb_build_object('tally', coalesce((select jsonb_object_agg(t.kind, t.count) from reaction_tallies t where t.act = on_post), '{}'::jsonb))
              else '{}'::jsonb end
      -- A play a back caught never lands and is never in effect, so it holds no end (0370): settle.ts boosts and skims only with a play's `ends`.
      || case when reach = 'post' and kind_of.lasts is not null and lands then jsonb_build_object('ends', ends) else '{}'::jsonb end
      -- A rewind's point, the time its version names (rewind_point_at): live_rewind reads it back, and the post is shown as of it while the play is up.
      || case when reach = 'post' and rewind_point is not null and lands then jsonb_build_object('rewind_at', rewind_point) else '{}'::jsonb end
      || coalesce(marker, '{}'::jsonb));
  exception when unique_violation then
    -- Only a writer that skipped the lock above could take the same layer.
    raise exception 'this post already carries that card' using hint = 'kayfabb.refusal', errcode = '23505';
  end;
  -- What a wrapped card is, kept for its giver alone (gift_box): written beside the box's Act once, when the box landed (a box a trap caught holds nothing, and the gift stays in the hand).
  if (gift_card is not null or gift_gear is not null) and lands then
    insert into gift_box (box, account, card, config, paid, tokens, how, gear) values (written, payer, gift_card, coalesce(gift_config, '{}'::jsonb), coalesce(gift_price, 0), gift_tokens, gift_how, gift_gear);
  end if;
  -- A cast handed back returns to its caster's hand: a `returned` row naming the cast, as a take-back writes (card_held counts it). Written beside the Act, once, whichever of the back or the sign handed it.
  if handed is not null then
    insert into card_ledger (account, card, kind, act, price) values (payer, card, 'returned', written, 0);
  end if;
  -- What a landed play on a post needs beside its Act (a veil's row): not for a play a back caught, which never lands.
  if reach = 'post' and lands then perform land_rows(written, kind_of, on_post, coalesce(config, '{}'), payer); end if;
  if kind_of.surface and reach = 'post' and lands then perform open_surface(written); end if;
  if reach <> 'post' and not is_instant then
    insert into play_reach (play, reach, character, thread, board, pins_board, ends_at)
    values (written, reach, case when reach = 'character' then target end, case when reach = 'thread' then target end,
            case when reach = 'board' then target end,
            case when reach = 'thread' and kind_of.pins then (select t.board from threads t where t.id = target) end, ends);
    -- Both sides of a duel, with its window: play_reach holds the target's alone.
    if kind_of.duel is not null then
      insert into duel_sides (play, "character", opens, closes) values (written, caster, w_opens, w_closes), (written, target, w_opens, w_closes);
    end if;
  end if;
  -- What a relief took, and what an unban lifted, as rows beside the play (the play's own Act is never changed): the rows the walk above gave, the ones `took` is the sum of; an unban lifts each ban it found.
  if is_relief then
    insert into warn_reliefs (play, infraction, points) select written, (e ->> 'infraction')::uuid, (e ->> 'points')::integer from jsonb_array_elements(relief_rows) e;
  elsif is_unban then
    insert into ban_lifts (play, ban) select written, (e ->> 'ban')::uuid from jsonb_array_elements(lifts) e;
  end if;
  -- A card Cast at thread reach talks down the open visits on the thread whose Mod a distraction moves (0108), once for each, as this caster's attempt.
  if reach = 'thread' and not staff_caster then perform distract_visits(caster, target, written); end if;
  if reach <> 'board' then
    perform write_alert(case reach when 'character' then target else (select a.character from acts a where a.id = on_post) end, 'cardOnYours', null, written, payer);
  end if;
  -- A caught cast tells its caster, as a card landed from a back tells the struck: a trapStruck on the caught play, naming nothing but the play (the spring names the setter's
  -- character). The setter's account is the alert's actor only so that a player's cast on their own other mask's Trap Card tells nobody; the alert reads no owner into any answer.
  if sprung is not null then
    perform write_alert(caster, 'trapStruck', null, written, (select f.account from face_down f where f.play = (sprung -> 'payload' ->> 'set')::uuid));
  end if;
  -- A back a pierce passed tells the caster alone, in the same alert a caught cast writes with a sub of `passed`; the setter is told nothing (a spring that never was).
  if passed_back then perform write_alert(caster, 'trapStruck', 'passed', written); end if;
  return act_projection(written) || case when sprung is not null then jsonb_build_object('sprung', sprung) else '{}'::jsonb end;
end $function$
;

create or replace FUNCTION public.lay_sprung(setter uuid, card text, config jsonb, target uuid, reach text, spring uuid, from_post uuid, opens timestamptz DEFAULT NULL::timestamptz, closes timestamptz DEFAULT NULL::timestamptz)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  kind_of card_kinds%rowtype;
  staff_setter boolean;
  in_thread uuid;
  on_post uuid;
  layer integer;
  ends timestamptz;
  target_name text;
  written uuid := gen_random_uuid();
  flag text;
  w_opens timestamptz;
  w_closes timestamptz;
  draft face_down_draws%rowtype;
  set_thread uuid;
begin
  select * into kind_of from card_kinds k where k.key = lay_sprung.card;
  select c.staff is not null into staff_setter from characters c where c.id = setter;
  if reach = 'post' then
    select a.thread into in_thread from acts a where a.id = target;
    on_post := target;
    select greatest(coalesce(max((k.payload ->> 'layer')::integer), 0), count(*)) + 1 into layer
    from acts k where k.kind = 'card' and k.target_act_id = target and k.payload ->> 'card' = card and not (k.payload ? 'caught') and coalesce(k.payload ->> 'reach', 'post') = 'post';
  elsif reach = 'character' then
    select c.name into target_name from characters c where c.id = target;
    select a.thread into in_thread from acts a where a.id = from_post;
    on_post := from_post;
  elsif reach = 'thread' then
    select t.title into target_name from threads t where t.id = target;
    in_thread := target;
    select a.id into on_post from acts a where a.thread = target and a.seq = 1;
  else
    select b.name into target_name from boards_now b where b.id = target;
    -- The thread its set was laid in, when that thread is on the target board; else the board's most recently active thread (thread_list's order). A board with no thread takes none; spring_traps asks for one that has the
    -- quoted post's thread, so a spring never meets this refusal.
    select s.thread into set_thread from acts s where s.id = (select (sp.payload ->> 'set')::uuid from acts sp where sp.id = lay_sprung.spring);
    if set_thread is not null then
      select t.id into in_thread from threads t where t.id = set_thread and t.board = target;
    end if;
    if in_thread is null then
      select t.id into in_thread from threads t where t.board = target order by t.last_at desc limit 1;
    end if;
    if in_thread is null then
      raise exception 'start a thread on % first', target_name using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    on_post := null;
  end if;
  if kind_of.duel is not null then
    -- A duel lasts for the window spring_traps decided on, and its `lasts` is not read (place_cast's is the same).
    w_opens := lay_sprung.opens;
    w_closes := lay_sprung.closes;
    ends := w_closes;
  elsif reach <> 'post' then
    ends := now() + least(coalesce(kind_of.lasts, span_interval(setting('reachLasts') -> reach)), span_interval(setting('reachLasts') -> reach));
    if kind_of.scores_as then
      select w.opens, w.closes into w_opens, w_closes from scored_as_window(now()) w;
      ends := w_closes;
    end if;
  elsif kind_of.lasts is not null then
    -- A card with a time up lands on a post with its `ends`, as place_cast writes it (a skim, a veil).
    ends := now() + kind_of.lasts;
  end if;
  flag := coalesce(current_setting('kayfabb.staff_writer', true), '');
  if staff_setter then perform set_config('kayfabb.staff_writer', 'on', true); end if;
  insert into acts (id, character, kind, thread, target_act_id, payload)
  values (written, setter, 'card', in_thread, on_post, jsonb_build_object('card', card, 'message', '',
    'config', case when kind_of.seeded then coalesce(config, '{}') - 'seed' else coalesce(config, '{}') end, 'spring', spring::text)
    || case when reach <> 'post' then jsonb_build_object('reach', reach, reach, target, 'ends', ends, 'targetName', target_name) else jsonb_build_object('layer', layer) end
    || case when kind_of.scores_as or kind_of.duel is not null then jsonb_build_object('starts', w_opens) when reach = 'post' and kind_of.lasts is not null then jsonb_build_object('ends', ends) else '{}'::jsonb end
    || case when kind_of.seeded then jsonb_build_object('seed', floor(random() * 2147483648)::bigint) else '{}'::jsonb end);
  if staff_setter then perform set_config('kayfabb.staff_writer', flag, true); end if;
  -- The card carries its setter, and its payload names the spring, which targets the post the back was set on: while an author veil is live on that post, the card is shown under the stand-in as the spring is (post_veil_cards,
  -- read by acts_public and the counts), and the true name returns with the veil. Written here, in the transaction of the card it describes, from the live veils of the spring's post.
  insert into post_veil_cards (card, post, author)
  select distinct written, v.post, v.author
  from acts s join post_veils_live v on v.veil = 'author' and v.post = s.target_act_id and v.author = lay_sprung.setter
  where s.id = lay_sprung.spring
  on conflict on constraint post_veil_cards_pkey do nothing;
  -- What a landed play on a post needs beside its Act (a veil's row): the same writer place_cast calls.
  -- The account on the back pays for the card it lays (play_payer's own read for a sprung card), so the veil names it whoever holds the setter's character by now.
  if reach = 'post' then perform land_rows(written, kind_of, target, coalesce(config, '{}'),
    (select f.account from face_down f where f.play = (select (s.payload ->> 'set')::uuid from acts s where s.id = lay_sprung.spring))); end if;
  if kind_of.surface and reach = 'post' then
    select d.* into draft from face_down_draws d where d.play = (select (s.payload ->> 'set')::uuid from acts s where s.id = lay_sprung.spring);
    perform open_surface(written, coalesce(draft.most_live, 48));
    if draft.play is not null then
      if bit_count(draft.cells) <= draft.most then perform surface_apply(written, setter, 'draw', draft.payload, translate(draft.cells::text, '1', 'k'), null, null, draft.most); end if;
      delete from face_down_draws d where d.play = draft.play;
    end if;
  end if;
  if reach <> 'post' then
    insert into play_reach (play, reach, character, thread, board, pins_board, ends_at)
    values (written, reach, case when reach = 'character' then target end, case when reach = 'thread' then target end,
            case when reach = 'board' then target end,
            case when reach = 'thread' and kind_of.pins then (select t.board from threads t where t.id = target) end, ends);
  end if;
  -- Both sides of a duel, with its window: play_reach holds the target's alone.
  if kind_of.duel is not null then
    insert into duel_sides (play, "character", opens, closes) values (written, setter, w_opens, w_closes), (written, target, w_opens, w_closes);
  end if;
  return written;
end $function$;
revoke execute on function land_rows(uuid, card_kinds, uuid, jsonb, uuid) from public, anon, authenticated, service_role;

-- -------------------- 2. a hidden post is its writer's to edit --------------------

create or replace FUNCTION public.edit_post(target uuid, through uuid, body text, poll jsonb DEFAULT NULL::jsonb, surface_places jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  in_thread uuid;
  on_board uuid;
  current_poll uuid;
  edit_act uuid;
begin
  if poll is not null then perform 1 from acts a where a.id = target and a.kind = 'post' and a.character = through for no key update; end if;
  perform acting(through);
  perform not_banned(through);
  perform within('body', body, 'postMaxLength');
  select a.thread, t.board into in_thread, on_board from acts a join threads t on t.id = a.thread where a.id = target and a.kind = 'post' and a.character = through;
  if in_thread is null then raise exception 'that is not a post of this character''s' using hint = 'kayfabb.refusal', errcode = '42501'; end if;
  -- A post whose current version is hidden is edited by the account that wrote that version and by no other (issue #2467): for anyone else who has the character now, only an admin's unhide ends it. The current version is found as
  -- my_hidden_version finds it. The words say nothing of a move, and are kept here alone.
  if exists (select 1 from (select coalesce((select v.id from acts v where v.kind = 'edit' and v.target_act_id = edit_post.target order by v.created_at desc, v.id desc limit 1), edit_post.target) as id) cur
             where version_hidden(cur.id, edit_post.target) and conduct_author(cur.id) is distinct from auth.uid()) then
    raise exception 'An admin hid this post, so it can''t be edited. Only an admin can bring it back.' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  perform not_barred(through, on_board);
  if poll is not null then
    current_poll := latest_poll(target);
    if current_poll is not null and exists (select 1 from acts b where b.kind = 'ballot' and b.target_act_id = current_poll) then
      raise exception 'a poll cannot change once a ballot is cast; you can still close it' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
    -- A closed poll is final, with ballots or none: its time has passed or it was closed, and it can no longer be replaced or removed (a post whose poll was removed, or never had one, takes a new poll as before).
    if current_poll is not null and exists (
         select 1 from acts p where p.id = current_poll and not (p.payload ? 'removed')
           and now() >= least((p.payload ->> 'closes_at')::timestamptz, coalesce((select min(x.created_at) from acts x where x.kind = 'poll_close' and x.target_act_id = p.id), 'infinity'))) then
      raise exception 'a closed poll cannot change' using hint = 'kayfabb.refusal', errcode = '55000';
    end if;
  end if;
  -- A draw applies under its post's advisory lock and reads the post's current version there (surface_apply). The edit takes the same lock before it is inserted, so a draw either commits before the edit or waits for the
  -- edit and is refused as stale, a first draw included. A draw that commits before the edit, after the Edge Function read the groups it sends, has no place in the edit's insert below (it writes only the places it was
  -- sent), so that draw's groups have no row for the edit's version and fall to their box spots for it; the way out is the sponge and a new tag. No one takes a surfaces row while holding this lock, so the draws' order (row, then lock) cannot cycle with it.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.surface_post.' || target::text, 0));
  insert into acts (character, kind, thread, target_act_id, payload) values (through, 'edit', in_thread, target, jsonb_build_object('body', body)) returning id into edit_act;
  -- Where each live group of the walls on this post sits in the new words, for the edit's own version: the Edge Function maps them (surface_groups_on gives it the groups). A malformed entry, a place that is not an
  -- attachment or JSON null, and a group the draw does not have are refused below, even for a draw that is not live; an entry that is well formed but names a draw that is not live on this post is left out, and a group
  -- with no entry is at its box spot.
  if jsonb_typeof(surface_places) = 'array' then
    -- The list comes from the client's call, so it is bounded as a draw's is: at most 48 draws of 120 groups, each place an attachment of a known kind at most 2 KiB, and a group the draw has.
    if jsonb_array_length(surface_places) > 5760 then
      raise exception 'an edit places at most 5,760 groups' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(surface_places) x where jsonb_typeof(x) = 'object' and not surface_place_ok(coalesce(x -> 'place', 'null'::jsonb))) then
      raise exception 'a place is a text, an image or a box attachment of at most 2 KiB' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(surface_places) x
               join acts d on jsonb_typeof(x) = 'object' and (x ->> 'draw') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and (x ->> 'grp') ~ '^[0-9]{1,4}$' and d.id = (x ->> 'draw')::uuid and d.kind = 'draw'
               where (x ->> 'grp')::integer >= jsonb_array_length(case when jsonb_typeof(d.payload -> 'groups') = 'array' then d.payload -> 'groups' else '[]'::jsonb end)
                 and exists (select 1 from surfaces s join surface_coats c on c.play = s.play where s.post = target and c.draw = d.id)) then
      raise exception 'a place names a group the drawing does not have' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    insert into surface_places (draw, grp, version, place)
    select (x ->> 'draw')::uuid, (x ->> 'grp')::smallint, edit_act, coalesce(x -> 'place', 'null'::jsonb)
    from jsonb_array_elements(surface_places) x
    where jsonb_typeof(x) = 'object' and (x ->> 'draw') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' and (x ->> 'grp') ~ '^[0-9]{1,4}$'
      and exists (select 1 from surfaces s join surface_coats c on c.play = s.play where s.post = target and c.draw = (x ->> 'draw')::uuid)
    on conflict (draw, grp, version) do nothing;
  end if;
  if poll = '{"removed": true}'::jsonb then
    if current_poll is not null and not exists (select 1 from acts p where p.id = current_poll and p.payload ? 'removed') then
      insert into acts (character, kind, thread, target_act_id, payload) values (through, 'poll', in_thread, target, '{"removed": true}');
    end if;
  elsif poll is not null then
    perform poll_written(target, through, poll);
  end if;
  return act_projection(target);
end $function$;

-- -------------------- 3. the writer who no longer holds the character --------------------

CREATE OR REPLACE FUNCTION public.decide(account uuid, version_act uuid, outcome text, until timestamp with time zone DEFAULT NULL::timestamp with time zone, note text DEFAULT ''::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid := decide.account;
  made bigint;
  mask uuid;
  writer uuid;
  said text := decide.outcome;
begin
  perform only_admins('decides');
  perform signed_in_account();
  if outcome is null or outcome not in ('none', 'nudge', 'hide', 'hideUntilEdited', 'suspend', 'ban', 'unhide', 'lift', 'approve', 'close') then
    raise exception 'that is not an outcome' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if decide.account is null and decide.version_act is null then
    raise exception 'name an account or a version' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if outcome in ('suspend', 'ban', 'lift', 'nudge') and who is null then who := conduct_author(decide.version_act); end if;
  if outcome in ('suspend', 'ban', 'lift', 'nudge') and who is null then
    raise exception 'that version has no player account' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve') and decide.version_act is null then
    raise exception '% names a version' , outcome using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  made := conduct_write(null, decide.version_act, case when outcome in ('suspend', 'ban', 'lift', 'nudge') then who else decide.account end, outcome, decide.until, decide.note);
  if outcome in ('hide', 'hideUntilEdited', 'unhide', 'approve') then
    select a.character into mask from acts a where a.id = decide.version_act;
    writer := conduct_author(decide.version_act);
    -- A writer who no longer holds the character cannot edit the post (edit_post refuses whoever has it, and this account is not asked), so is not asked to (issue #2508). The new holder is told nothing. A character given up
    -- and still waiting has not moved. The decision keeps its outcome.
    if outcome = 'hideUntilEdited' and writer is distinct from (select c.owner from characters c where c.id = mask) then said := 'hideMoved'; end if;
    perform write_alert_to(writer, mask, 'conduct', said, decide.version_act, null);
  end if;
  perform mail_for_decision(made);
  return made;
end $function$;

-- -------------------- 4. a longer ban or move is told to its holder --------------------

CREATE OR REPLACE FUNCTION public.close_appeal(appeal_act uuid, verdict text, line text DEFAULT NULL::text, staff text DEFAULT NULL::text, most_days integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  ap acts%rowtype;
  pun acts%rowtype;
  ruling acts%rowtype;
  mod_key text;
  who uuid;
  appellant text;
  said text := left(btrim(coalesce(close_appeal.line, '')), 2000);
  v text := close_appeal.verdict;
  pts integer;
  delta integer := 0;
  payload jsonb;
  hit jsonb;
  new_until timestamptz;
  days integer;
  paid record;
  amount integer := 0;
  written uuid;
  key text;
  own_end timestamptz;
  length interval;
  most_all numeric;
  most numeric;
  ended boolean := false;
  from_model boolean;
  posted boolean := false;
  entry_post uuid;
begin
  select * into ap from acts a where a.id = close_appeal.appeal_act and a.kind = 'appeal';
  if not found then raise exception 'there is no such appeal' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The appeal's own lock: closing and refunding it are one decision, so it is closed once, or refunded once, never both.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.appeal.' || ap.id::text, 0));
  select * into ruling from acts a where a.kind = 'appeal_ruling' and a.target_act_id = ap.id;
  if found then
    -- The ruling's own numbers, so a retry after a lost answer reports the true outcome.
    return jsonb_build_object('closed', false, 'existing', true, 'ruling_act', ruling.id, 'verdict', ruling.payload ->> 'verdict', 'line', ruling.payload ->> 'line',
      'points_delta', (ruling.payload ->> 'points_delta')::integer,
      'refunded_amount', coalesce((select f.amount from appeal_refunds f where f.appeal_act = ap.id and f.why = 'overturned'), 0))
      || case when ruling.payload ? 'until' then jsonb_build_object('until', ruling.payload ->> 'until') else '{}'::jsonb end;
  end if;
  if exists (select 1 from appeal_refunds f where f.appeal_act = ap.id) then
    return jsonb_build_object('closed', false, 'refunded', true);
  end if;
  if v is null or v not in ('overturned', 'upheld', 'reduced', 'increased') then
    raise exception 'an appeal is answered with overturned, upheld, reduced or increased, not %', coalesce(v, 'nothing') using errcode = '22023';
  end if;
  select * into pun from acts a where a.id = ap.target_act_id;
  -- A move ends under its own lock (end_move's): the ruling, the tick and an apology's end are then one after another, and a move one of them ended is seen as ended here.
  if pun.kind = 'move' then perform pg_advisory_xact_lock(hashtext('kayfabb.end_move'), hashtext(pun.id::text)); end if;
  -- The punishment ran out while the appeal waited: nothing is left to rule on, and an increase must not revive it. No ruling; the price comes back (the appeal stays used).
  if not punishment_running(pun.id) then
    perform refund_appeal(ap.id, 'expired');
    return jsonb_build_object('closed', false, 'refunded', true, 'expired', true, 'reason', 'that punishment had already run out before the appeal was heard, so nothing was ruled and your Aura is back');
  end if;
  mod_key := appeal_hearer(pun.id);
  if mod_key is null then raise exception 'no one is on staff to hear an appeal' using errcode = '55000'; end if;
  if close_appeal.staff is not null and close_appeal.staff <> mod_key then
    raise exception 'this appeal is heard by someone else now' using errcode = '55000';
  end if;
  who := ap.character;
  appellant := (select c.name from characters c where c.id = who);

  if pun.kind = 'move' then
    own_end := (pun.payload ->> 'expires_at')::timestamptz;
    -- A move that ends only by an apology or an admin has no length to halve or add to: the model's other verdicts are written as upheld, in the stock line.
    if own_end is null and v in ('reduced', 'increased') then v := 'upheld'; said := ''; end if;
  end if;
  payload := jsonb_build_object('appeal_act', ap.id, 'verdict', v);

  if pun.kind = 'infraction' then
    pts := (pun.payload ->> 'points')::integer;
    if v = 'overturned' then delta := -pts;
    elsif v = 'reduced' then delta := -least(pts, greatest(1, (pts + 1) / 2));
    elsif v = 'increased' then
      -- One more infraction of the same band for the same post: at most one band's points, and a full bar bans. A fall's infraction names its play again, so the increase lands on the same character, the one who appealed (Task 4).
      hit := infract(who, pun.payload ->> 'band', (pun.payload ->> 'about_act')::uuid, mod_key, nullif(pun.payload ->> 'rule_number', '')::integer, nullif(pun.payload ->> 'visit_act', '')::uuid, nullif(pun.payload ->> 'fall_play', '')::uuid);
      delta := (hit ->> 'points')::integer;
      payload := payload || jsonb_build_object('infraction_act', hit ->> 'infraction');
    end if;
  elsif pun.kind = 'move' then
    -- Its length is from its landing to its own end. A reduction ends it at landing plus half the length (the end may be behind us); an increase adds half the length, but
    -- never past the phase's most days from landing (the smaller of the phase's number and the instance's own).
    length := own_end - pun.created_at;
    if v = 'overturned' then new_until := now();
    elsif v = 'reduced' then new_until := pun.created_at + length / 2;
    elsif v = 'increased' then
      -- The instance's setting is the outer limit (setting() raises where it is missing); the phase's number, where the call has one, can only lower it.
      most_all := (setting('moveExpiryMostDays') #>> '{}')::numeric;
      most := greatest(1, least(coalesce(close_appeal.most_days, most_all), most_all));
      new_until := own_end + least(length / 2, greatest(interval '0', most * interval '1 day' - length));
    end if;
    if new_until is not null then payload := payload || jsonb_build_object('until', new_until); end if;
  else
    -- A ban: its length is its days; a reduction counts half of them from the ban's start, an increase runs half of them past its end.
    days := (pun.payload ->> 'days')::integer;
    if v = 'overturned' then new_until := now();
    elsif v = 'reduced' then new_until := pun.created_at + days * interval '12 hours';
    elsif v = 'increased' then new_until := (pun.payload ->> 'until')::timestamptz + days * interval '12 hours';
    end if;
    if new_until is not null then payload := payload || jsonb_build_object('until', new_until); end if;
  end if;

  key := 'appeal' || initcap(v);
  from_model := nullif(said, '') is not null;
  said := coalesce(nullif(said, ''), appeal_line(key, mod_key, appellant));
  payload := payload || jsonb_build_object('points_delta', delta, 'line', said);
  written := (write_staff_act(mod_key, 'appeal_ruling', ap.thread, ap.id, payload) ->> 'id')::uuid;
  -- The appellant hears the ruling, about the ruling Act. An `increased` verdict's extra points or ban are told in this one alert: its call to infract above writes no warning or ban of its own.
  perform write_alert_to(holder_at(ap.character, ap.created_at), ap.character, 'ruling', 'appealAnswered', written, null);
  -- Where the mask has moved since the appeal, those points or that ban land on another player's mask: whoever holds it now is told of them, as of any warning or ban. The appellant is the actor, so a mask that never moved writes no second alert.
  if hit is not null then
    perform write_alert(ap.character, 'ruling', case when hit ->> 'ban' is not null then 'ban' else 'warning' end, coalesce((hit ->> 'ban')::uuid, (hit ->> 'infraction')::uuid), holder_at(ap.character, ap.created_at));
  elsif v = 'increased' and new_until > coalesce(own_end, (pun.payload ->> 'until')::timestamptz) then
    -- A ban or a move made longer lies on the character, so whoever holds it now is told of the ruling too (issue #2508). The appellant is the actor, so a character that never moved writes no second alert.
    perform write_alert(ap.character, 'ruling', 'appealAnswered', written, holder_at(ap.character, ap.created_at));
  end if;

  -- The ruling is a post where its story is (design, sections 8 and 10), best effort and inside post_outcome's own block: an infraction's in the punished post's thread, quoting the post; a move's in the move's thread,
  -- quoting the move, wherever the move stands except the announcements archive, which takes nothing new (0497); a ban's in its season's Banlist, quoting the ban's entry (posted first, from stock, where it is still owed; quoting nothing where the entry was refused), for a ban that owes an
  -- entry (a ban from before this posts nothing). The ruling Act keeps its `line`, and the Lens shows it where the post was refused.
  begin
    if pun.kind = 'infraction' then
      perform post_outcome(written, 'ruling', nullif(pun.payload ->> 'visit_act', '')::uuid, mod_key, pun.thread, (pun.payload ->> 'about_act')::uuid, said, case when from_model then 'model' else 'stock' end);
    elsif pun.kind = 'move' then
      if pun.thread is distinct from setting_thread('systemAnnouncements') then
        posted := coalesce((post_outcome(written, 'move_ruling', null, mod_key, pun.thread, pun.id, said, case when from_model then 'model' else 'stock' end) ->> 'posted')::boolean, false);
      end if;
    elsif exists (select 1 from bans_owed o where o.ban_act = pun.id) then
      perform post_ban_entry(pun.id, null, 'stock');
      entry_post := (select o.post_act from outcome_posts o where o.about_act = pun.id);
      perform post_outcome(written, 'ban_ruling', null, mod_key, null, entry_post, said, case when from_model then 'model' else 'stock' end, (select o.season from bans_owed o where o.ban_act = pun.id));
    end if;
  exception when others then
    raise warning 'close_appeal: the ruling % posted nothing: % (%)', written, sqlerrm, sqlstate;
  end;

  -- A move's effect: overturned ends it at once; a reduction that has already run its course ends it now. Each is end_move's, so a move something else just ended is not ended twice.
  if pun.kind = 'move' then
    if v = 'overturned' then
      ended := (end_move(pun.id, 'overturned', 'appeal') ->> 'ended')::boolean;
      if ended and not posted then perform say_move_end(pun.id, 'overturned'); end if;
    elsif v = 'reduced' and new_until <= now() then
      ended := (end_move(pun.id, 'expired', 'appeal') ->> 'ended')::boolean;
      if ended and not posted then perform say_move_end(pun.id, 'expired'); end if;
    end if;
  end if;

  -- An overturned appeal gets its price back.
  if v = 'overturned' then
    select w.account, -w.change as price into paid from wallet_events w where w.kind = 'appeal' and w.ref = ap.id;
    amount := coalesce(paid.price, 0);
    insert into appeal_refunds (appeal_act, amount, why) values (ap.id, amount, 'overturned');
    if amount > 0 then perform wallet_move(paid.account, amount, 'refund', null, ap.id); end if;
  end if;
  return jsonb_build_object('closed', true, 'ruling_act', written, 'verdict', v, 'staff', mod_key, 'line', said, 'points_delta', delta, 'refunded_amount', amount)
    || case when new_until is not null then jsonb_build_object('until', new_until) else '{}'::jsonb end
    || case when ended then jsonb_build_object('ended', true) else '{}'::jsonb end
    || case when hit is not null then jsonb_build_object('infraction', hit ->> 'infraction', 'ban', hit -> 'ban') else '{}'::jsonb end;
end $function$;

-- -------------------- 5. a retired character is not moved --------------------

create or replace function move_mask(of_character uuid, to_account uuid, cause uuid, at timestamptz default now()) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  its_owner uuid;
  its_staff text;
  retired timestamptz;
begin
  -- The account's row and then the character's, the order a creation, a play and a restore take.
  perform 1 from accounts a where a.id = move_mask.to_account for no key update;
  if not found then raise exception 'there is no such account' using errcode = 'P0002'; end if;
  select c.owner, c.staff, c.retired_at into its_owner, its_staff, retired from characters c where c.id = move_mask.of_character for no key update;
  if not found then raise exception 'there is no such character' using errcode = 'P0002'; end if;
  if its_staff is not null then raise exception 'a staff character has no player to move from' using errcode = '22023'; end if;
  -- A retired character takes no roster slot, and restore_character reads its owner before it locks that account, which holds only while no retired character moves (issue #2457).
  if retired is not null then raise exception 'a retired character is not moved' using errcode = '22023'; end if;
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

-- -------------------- 6. an ended card is in the log of the player told of it --------------------

create or replace view my_cards_ended as
  with mine as (select s.character as id, s.from_at, s.until from my_stretches() s),
  plays as (
    select e.id as card_end, k.id as play, k.payload ->> 'card' as card, e.created_at as at, 'cast'::text as side,
           k.character as caster, coalesce(pr.reach, 'post') as reach, k.target_act_id, k.payload ->> 'targetName' as named,
           pr.character as reach_character, pr.thread as reach_thread, pr.board as reach_board, k.character as mine_character
    from mine
    join acts k on k.character = mine.id and k.kind = 'card' and (k.created_at >= mine.from_at and k.created_at < mine.until) is true
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    left join play_reach pr on pr.play = k.id
    where pr.play is not null or coalesce(k.payload ->> 'reach', 'post') = 'post'
    union all
    -- The 'onMine' rows are dated by the end's own moment, so an ended card is listed in the log of the player its end's alert told (reverse_card writes it to who holds the target then; issue #2457). The 'cast' rows stay with
    -- the play. Whether the card was the caller's own is still asked at the play's moment.
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'post', k.target_act_id, null, null, null, null, p.character
    from mine
    cross join lateral (select p.id, p.character from acts p where p.character = mine.id and post_kind(p.kind) offset 0) p
    cross join lateral (select k.* from acts k where k.target_act_id = p.id and k.kind = 'card' offset 0) k
    cross join lateral (select e.id, e.created_at from acts e where e.target_act_id = k.id and e.kind = 'card_end' and (e.created_at >= mine.from_at and e.created_at < mine.until) is true offset 0) e
    where coalesce(k.payload ->> 'reach', 'post') = 'post' and not exists (select 1 from play_reach x where x.play = k.id)
      and k.character is not null and not exists (select 1 from mine x where x.id = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true)
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'character', k.target_act_id, k.payload ->> 'targetName', pr.character, null, null, pr.character
    from mine
    join play_reach pr on pr.character = mine.id
    join acts k on k.id = pr.play and k.kind = 'card'
    cross join lateral (select e.id, e.created_at from acts e where e.target_act_id = k.id and e.kind = 'card_end' and (e.created_at >= mine.from_at and e.created_at < mine.until) is true offset 0) e
    where k.character is not null and not exists (select 1 from mine x where x.id = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true)
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'thread', k.target_act_id, k.payload ->> 'targetName', null, pr.thread, null, o.character
    from mine
    join acts o on o.character = mine.id and o.seq = 1
    join play_reach pr on pr.thread = o.thread
    join acts k on k.id = pr.play and k.kind = 'card'
    cross join lateral (select e.id, e.created_at from acts e where e.target_act_id = k.id and e.kind = 'card_end' and (e.created_at >= mine.from_at and e.created_at < mine.until) is true offset 0) e
    where k.character is not null and not exists (select 1 from mine x where x.id = k.character and (k.created_at >= x.from_at and k.created_at < x.until) is true)
    union all
    -- A lockedOut spring an admin ended (0402): the setter's own Act ('cast', the setter's character) and, for the locked character's player, the spring that locks it ('onMine'); each is read only by the player whose character the line is about, and a spring both own is one row, the setter's.
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'cast', k.character, 'post', k.target_act_id, null, null, null, null, k.character
    from mine
    join acts k on k.character = mine.id and k.kind = 'spring' and k.payload ->> 'did' = 'lockedOut'
    left join acts st on st.id = (k.payload ->> 'set')::uuid
    join acts e on e.target_act_id = k.id and e.kind = 'card_end'
    where (coalesce(st.created_at, k.created_at) >= mine.from_at and coalesce(st.created_at, k.created_at) < mine.until) is true
    union all
    select e.id, k.id, k.payload ->> 'card', e.created_at, 'onMine', k.character, 'post', k.target_act_id, null, null, null, null, mine.id
    from mine
    join acts k on k.kind = 'spring' and k.payload ->> 'did' = 'lockedOut' and k.payload ->> 'locks' = mine.id::text
    left join acts st on st.id = (k.payload ->> 'set')::uuid
    cross join lateral (select e.id, e.created_at from acts e where e.target_act_id = k.id and e.kind = 'card_end' and (e.created_at >= mine.from_at and e.created_at < mine.until) is true offset 0) e
    where k.character is not null and not exists (select 1 from mine x where x.id = k.character and (coalesce(st.created_at, k.created_at) >= x.from_at and coalesce(st.created_at, k.created_at) < x.until) is true)
  )
  select pl.card_end, pl.play, pl.card, pl.at, pl.side, pl.reach,
         case pl.reach
           when 'character' then coalesce(pl.named, (select cp.name from characters_public cp where cp.id = pl.reach_character))
           when 'thread' then coalesce(pl.named, (select th.title from threads th where th.id = pl.reach_thread))
           when 'board' then coalesce(pl.named, (select bd.name from boards bd where bd.id = pl.reach_board))
         end as target_name,
         case when pl.reach = 'post' then (select cp.name from acts pa join characters_public cp on cp.id = case when exists (select 1 from post_veils_live sv where sv.post = pa.id and sv.veil = 'author') then (select sk.id from characters sk where sk.staff_kind = 'anonymous') else pa.character end where pa.id = pl.target_act_id) end as post_author_name,
         case when pl.side = 'cast' then (select cp.name from characters_public cp where cp.id = pl.caster)
              else (select cp.name from acts_public ap join characters_public cp on cp.id = ap."character" where ap.id = pl.play) end as caster_name,
         pl.mine_character as character
  from plays pl;

-- -------------------- 7. take_back after a move --------------------

CREATE OR REPLACE FUNCTION public.take_back(who uuid, through uuid, set_act uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_post uuid;
  fd face_down%rowtype;
  author uuid;
  written uuid;
  nothing constant text := 'there is no face-down card to take back there';
  gone card_kinds%rowtype;
  final card_kinds%rowtype;
  day constant text := 'FMMon FMDD, YYYY';
  over_at timestamptz;
begin
  perform refuse_if_barred(take_back.who);
  -- A back the caller set with a character that is no longer theirs is answered here, before played_by, which would say only that they do not play it (issue #2457). Read from the caller's own back alone
  -- (face_down.account), so a caller who set nothing there gets played_by's answer first; a character that waits in the Pound is still its player's and is answered there.
  select f.ends_at into over_at from face_down f join acts s on s.id = f.play join characters c on c.id = s.character
  where f.play = take_back.set_act and f.account = take_back.who and c.owner is distinct from take_back.who and f.ends_at > now()
    and not exists (select 1 from acts x where x.kind = 'spring' and (x.payload ->> 'set') = f.play::text)
    and not exists (select 1 from acts x where x.kind = 'take_back' and (x.payload ->> 'set') = f.play::text);
  if found then
    raise exception 'the character that set that card is no longer yours, so it can''t be taken back; it ends by itself on %', to_char(over_at at time zone 'UTC', day) using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  perform played_by(through, take_back.who);
  perform not_banned(through);
  -- 1. The account's row, as set_card takes it.
  perform 1 from accounts a0 where a0.id = take_back.who for no key update;
  -- The caller's own back, found without a lock; anything else is no back to them, and takes no more.
  select f.post into on_post from face_down f where f.play = take_back.set_act and f.account = take_back.who;
  -- A mask that moved leaves a back that is still live with nobody who may take it: the setter has to be the caller's own now, and the back the caller's account's. The setter's mask is one answer, from the mask the caller
  -- acts through; the other is asked above. Both are said only from the caller's own facts, before any lock. A back that is over is no back to anyone, and answers as every other does.
  if on_post is null then
    select f.ends_at into over_at from acts s join face_down f on f.play = s.id
    where s.id = take_back.set_act and s.character = take_back.through and f.ends_at > now()
      and not exists (select 1 from acts x where x.kind = 'spring' and (x.payload ->> 'set') = f.play::text)
      and not exists (select 1 from acts x where x.kind = 'take_back' and (x.payload ->> 'set') = f.play::text);
    if found then
      raise exception 'that card was set by another player, so it can''t be taken back; it ends by itself on %', to_char(over_at at time zone 'UTC', day) using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
  end if;
  if on_post is not null then
    -- 2. The post's row, as set_card takes it, then 3. the back's, as a spring does; read again under the lock, so a spring or a take-back that landed while this waited is seen.
    perform 1 from acts a where a.id = on_post for no key update;
    select f.* into fd from face_down f where f.play = take_back.set_act for update;
    select a.character into author from acts a where a.id = take_back.set_act;
  end if;
  -- A set Act that is not the caller's own back, by the character the caller acts through.
  if on_post is null or author is distinct from through then
    raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  -- A back already sprung, taken back or past its time.
  if fd.ends_at <= now()
     or exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = fd.play::text)
     or exists (select 1 from acts s where s.kind = 'take_back' and (s.payload ->> 'set') = fd.play::text) then
    raise exception '%', nothing using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  -- A back of a card that left: its copy moved or was refunded when the seed ran, so there is nothing to take back, and the words say what happened. Only the back's own setter reaches this.
  select k.* into gone from card_kinds k where k.key = fd.card and k.gone_at is not null;
  if found then
    -- Where the card ended: the card it is now, or the withdrawal its copies were refunded in (a name renamed more than once reaches the last, and its own date is not the date of that rename).
    select k.* into final from card_kinds k join card_now(fd.card) n on n.key = k.key;
    raise exception '%', case
      when final.refund is not null
        then format('%s was withdrawn on %s, and this copy was refunded then. Its back ends by itself on %s.', final.name, to_char(final.gone_at at time zone 'UTC', day), to_char(fd.ends_at at time zone 'UTC', day))
      when exists (select 1 from card_kinds l where l.became = final.key and l.key <> gone.key and l.gone_at >= gone.gone_at)
        then format('%s is now %s, and this copy is in your hand as one. Its back ends by itself on %s.', gone.name, final.name, to_char(fd.ends_at at time zone 'UTC', day))
      else format('%s was renamed to %s on %s, and this copy is in your hand as one. Its back ends by itself on %s.', gone.name, final.name, to_char(gone.gone_at at time zone 'UTC', day), to_char(fd.ends_at at time zone 'UTC', day)) end
      using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (author, 'take_back', fd.thread, fd.post, jsonb_build_object('set', fd.play::text)) returning id into written;
  insert into card_ledger (account, card, kind, act, price) values (take_back.who, fd.card, 'returned', written, 0);
  -- A surface card's draft goes with the back: nothing can spring it now.
  delete from face_down_draws d where d.play = fd.play;
  return act_projection(written);
end $function$;

-- -------------------- 8. since when the caller has held a character --------------------

CREATE OR REPLACE FUNCTION public.log_page(in_before timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
declare
  -- 1. the sources
  v_sources jsonb; v_shares jsonb; v_scored jsonb; v_turns jsonb;
  v_named uuid[] := '{}'; v_mine uuid[] := '{}'; v_pe uuid[] := '{}'; v_turn_acts uuid[] := '{}'; v_saves uuid[] := '{}'; v_card_acts uuid[] := '{}';
  -- 2. the Acts
  v_acts jsonb := '[]'; v_ac_people uuid[] := '{}'; v_reach_people uuid[] := '{}'; v_th uuid[] := '{}'; v_reach_threads uuid[] := '{}'; v_reach_boards uuid[] := '{}';
  -- 3 to 8. what the rows show
  v_people jsonb := '[]'; v_threads jsonb := '[]'; v_boards jsonb := '[]'; v_states jsonb := '[]'; v_gives jsonb := '[]'; v_standings jsonb := '[]'; v_season jsonb;
begin
  -- 1. The sources.
    WITH mine AS (
          SELECT m.id,
             m.class_since
            FROM my_characters m
         ), lg AS MATERIALIZED (
          SELECT l.settlement,
             l.starts_at,
             l.ends_at,
             l."character",
             l.reason,
             l.amount,
             l.shares_kept,
             l.params
            FROM my_ledger l
           WHERE (l.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY l.ends_at DESC, l.settlement, l."character", l.reason
          LIMIT 200
         ), wl AS MATERIALIZED (
          SELECT e.settlement,
             e.kind,
             e.change,
             e.overflow,
             e.floored,
             e.balance_after,
             e.ref,
             e.at
            FROM my_wallet_events e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.settlement, e.kind, e.ref, e.change, e.overflow, e.floored, e.balance_after
          LIMIT 200
         ), cd AS MATERIALIZED (
          SELECT c.card,
             c.kind,
             c.act,
             c.price,
             c.at,
             c.springs,
             c.pack,
             c.repriced,
             c.pack_kind,
             c.pack_source
            FROM my_card_ledger c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
             AND (c.kind <> ALL (ARRAY['escrowed'::text, 'unescrowed'::text, 'traded_out'::text, 'traded_in'::text]))
           ORDER BY c.at DESC, c.card, c.kind, c.act, c.price, c.pack
          LIMIT 200
         ), pk AS MATERIALIZED (
          SELECT p.id,
             p.pack,
             p.price,
             p.repriced,
             p.contents,
             p.bought_at,
             p.source
            FROM my_packs p
           WHERE (p.bought_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.bought_at DESC, p.id
          LIMIT 200
         ), po AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.at,
             p.reach,
             p.target_name,
             p.target_character
            FROM my_posts_played_on p
           WHERE (p.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY p.at DESC, p.play
          LIMIT 200
         ), wr AS MATERIALIZED (
          SELECT w.play,
             w.post,
             w.version,
             w.failed,
             w.opening,
             w.over,
             w.at
            FROM my_posts_written_on w
           WHERE (w.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY w.at DESC, w.play, w.version
          LIMIT 200
         ), dr AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_draws r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), wd AS MATERIALIZED (
          SELECT r.act,
             r.kind,
             r.play,
             r.post,
             r."character",
             r.mine,
             r.at,
             r.cells
            FROM my_walls_drawn_on r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.act, r.mine
          LIMIT 200
         ), sv AS MATERIALIZED (
          SELECT p.play,
             p.post,
             p.saved_at
            FROM my_effects_saved p
           WHERE ((p.saved_at IS NOT NULL) AND (p.saved_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY p.saved_at DESC, p.play
          LIMIT 200
         ), se AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.spring,
             f.ended_at,
             f.ended_by
            FROM my_face_down f
           WHERE ((f.ended_at IS NOT NULL) AND (f.ended_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.ended_at DESC, f.play
          LIMIT 200
         ), sp AS MATERIALIZED (
          SELECT f.play,
             f.card,
             f.post,
             f.ends_at,
             f.passed_at
            FROM my_face_down f
           WHERE ((f.passed_at IS NOT NULL) AND (f.spring IS NULL) AND (f.passed_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone)))
           ORDER BY f.passed_at DESC, f.play
          LIMIT 200
         ), ca AS MATERIALIZED (
          SELECT c.play,
             c.card,
             c.post,
             c.trap,
             c.spring,
             c.price,
             c.at
            FROM my_caught c
           WHERE (c.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY c.at DESC, c.play
          LIMIT 200
         ), en AS MATERIALIZED (
          SELECT e.card_end,
             e.play,
             e.card,
             e.at,
             e.side,
             e.reach,
             e.target_name,
             e.post_author_name,
             e.caster_name,
             e."character"
            FROM my_cards_ended e
           WHERE (e.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY e.at DESC, e.card_end
          LIMIT 200
         ), inf AS MATERIALIZED (
          SELECT i.infraction,
             i."character",
             i.at,
             i.band,
             i.points,
             i.rule_number,
             i.rule,
             i.mod_name,
             i.post,
             i.post_seq,
             i.thread,
             i.expires_at,
             i.relief,
             i.emptied_at,
             i.card_relief,
             i.fall_play
            FROM my_infractions i
           WHERE (i.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY i.at DESC, i.infraction
          LIMIT 200
         ), bn AS MATERIALIZED (
          SELECT b.ban,
             b."character",
             b.at,
             b.days,
             b.until,
             b.infraction,
             b.rule,
             b.thread,
             b.ruling,
             b.own_until,
             b.lifted_at,
             b.lifted_card,
             b.play,
             b.card,
             b.against,
             b.against_name,
             b.own_amount,
             b.against_amount
            FROM my_bans b
           WHERE (b.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.at DESC, b.ban
          LIMIT 200
         ), du AS MATERIALIZED (
          SELECT d.settlement,
             d.starts_at,
             d.ends_at,
             d.play,
             d.card,
             d."character",
             d.against,
             d.against_name,
             d.amount,
             d.against_amount,
             d.ban,
             d.ban_until,
             d.against_ban_until
            FROM my_duels d
           WHERE (d.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY d.ends_at DESC, d.settlement, d."character", d.play
          LIMIT 200
         ), fl AS MATERIALIZED (
          SELECT f.infraction,
             f."character",
             f.at,
             f.post,
             f.post_seq,
             f.thread,
             f.rule,
             f.points,
             f.mod_name,
             f.taker_name
            FROM my_falls_taken f
           WHERE (f.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY f.at DESC, f.infraction
          LIMIT 200
         ), gm AS MATERIALIZED (
          SELECT g.move,
             g."character",
             g.at,
             g.thread,
             g.seq,
             g."group",
             g.board,
             g.board_name,
             g.expires_at,
             g.landed_until,
             g.check_at,
             g.demand,
             g.office,
             g.ended_why,
             g.ended_by,
             g.ended_at,
             g.ruling,
             g.ruled_at,
             g.ruled_until,
             g.ruled_office
            FROM my_group_moves g
           WHERE (g.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY g.at DESC, g.move
          LIMIT 200
         ), rp AS MATERIALIZED (
          SELECT r.report,
             r."character",
             r.at,
             r.post,
             r.post_seq,
             r.thread,
             r.verdict,
             r.verdict_at,
             r.mod_name,
             r.refund,
             r.verdict_act,
             r.visit_opened
            FROM my_reports r
           WHERE (r.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY r.at DESC, r.report
          LIMIT 200
         ), ap AS MATERIALIZED (
          SELECT a.appeal,
             a."character",
             a.at,
             a.punishment,
             a.punishment_kind,
             a.post_seq,
             a.thread,
             a.verdict,
             a.ruled_at,
             a.points_delta,
             a.hearer_name,
             a.refund,
             a.ruling_act
            FROM my_appeals a
           WHERE (a.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY a.at DESC, a.appeal
          LIMIT 200
         ), cs AS MATERIALIZED (
          SELECT c.kind,
             c.id,
             c.at,
             c."character",
             c.outcome,
             c.item,
             c.text,
             c.copies,
             c.trophy,
             c.name,
             c.by,
             c.by_name,
             c.season,
             c.place,
             c.line,
             c.to_name
            FROM cosmetic_log_rows(log_page.in_before, 200) c(kind, id, at, "character", outcome, item, text, copies, trophy, name, by, by_name, season, place, line, to_name)
           ORDER BY c.at DESC, c.kind, c.id
         ), sh AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.reason,
             s.act,
             s.quadrant,
             s.amount,
             s.card
            FROM my_ledger_shares s
           WHERE (s.settlement IN ( SELECT x.settlement
                    FROM lg x))
         ), cp AS MATERIALIZED (
          -- The caller's own crowd rows for the settlements the wallet rows read name, with each window; a row of another player's is in no one's view (my_crowd_paid).
          -- Row bound: the wallet rows read are at most 200 settlements, and a settlement pays one player at most its `most` Acts (the cap recorded when it was paid), so at most 200 times `most` rows.
          -- `most` is that recorded cap, so the log says "the most one settlement pays" of the cap in force then, not today's setting.
          SELECT c.settlement,
             c.act,
             c.most,
             s.starts_at,
             s.ends_at
            FROM my_crowd_paid c
              JOIN settlements s ON s.id = c.settlement
           WHERE (c.settlement IN ( SELECT x.settlement
                    FROM wl x
                   WHERE ((x.kind = 'crowd'::text) AND (x.settlement IS NOT NULL))))
         ), sa AS MATERIALIZED (
          SELECT s.settlement,
             s."character",
             s.named_class,
             s.play,
             s.card,
             s.starts_at,
             s.ends_at
            FROM my_scored_as s
           WHERE (s.ends_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY s.ends_at DESC, s.settlement, s."character"
          LIMIT 200
         ), bl AS MATERIALIZED (
          SELECT b.act,
             b.poll,
             b."character",
             b.picks,
             b.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             ((p.payload ->> 'secret'::text))::boolean AS secret,
             (p.payload -> 'options'::text) AS options,
             COALESCE(( SELECT (jsonb_array_length(o.picks) > 0)
                    FROM my_ballots o
                   WHERE o.poll = b.poll AND o."character" = b."character" AND (o.created_at, o.act) < (b.created_at, b.act)
                   ORDER BY o.created_at DESC, o.act DESC
                  LIMIT 1), false) AS changed,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM (((my_ballots b
              JOIN acts_public p ON ((p.id = b.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread)))
           WHERE (b.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY b.created_at DESC, b.act
          LIMIT 200
         ), pcl AS MATERIALIZED (
          SELECT k.act,
             k.poll,
             k."character",
             k.created_at AS at,
             (p.payload ->> 'question'::text) AS question,
             jsonb_build_object('kind', 'post', 'thread', pp.thread, 'title', t.title, 'seq', pp.seq) AS place
            FROM ((((my_poll_closes k
              JOIN acts_public p ON ((p.id = k.poll)))
              JOIN acts_public pp ON ((pp.id = p.target_act_id)))
              JOIN threads t ON ((t.id = pp.thread))))
           WHERE (k.created_at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY k.created_at DESC, k.act
          LIMIT 200
         ), mv AS MATERIALIZED (
          SELECT v.move,
             v.at,
             v.thread,
             v."character",
             v.from_board,
             v.to_board,
             v.title,
             v.from_name,
             v.to_name
            FROM my_threads_moved v
           WHERE (v.at <= COALESCE(log_page.in_before, 'infinity'::timestamp with time zone))
           ORDER BY v.at DESC, v.move
          LIMIT 200
         ), tr AS MATERIALIZED (
          SELECT t.event,
             t.offer,
             t.at,
             t.gave,
             t.got,
             t.want,
             t.ends_at
            FROM my_trade_log_rows(log_page.in_before, 200) t
           ORDER BY t.at DESC, t.event, t.offer
         ), tn AS MATERIALIZED (
          SELECT t.act,
             t."character",
             t.at,
             t.was
            FROM turns_announced t
           WHERE (t."character" IN ( SELECT m.id
                    FROM mine m))
           ), named(id) AS (
          SELECT x.act
            FROM sh x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT t.act
            FROM tn t
           WHERE (EXISTS ( SELECT 1
                    FROM mine m
                   WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))
         UNION
          SELECT x.act
            FROM cd x
           WHERE (x.act IS NOT NULL)
         UNION
          SELECT x.play
            FROM po x
         UNION
          SELECT x.post
            FROM po x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM wr x
         UNION
          SELECT x.post
            FROM wr x
         UNION
          SELECT x.play
            FROM dr x
         UNION
          SELECT x.post
            FROM dr x
         UNION
          SELECT x.play
            FROM wd x
         UNION
          SELECT x.post
            FROM wd x
         UNION
          SELECT x.play
            FROM sv x
         UNION
          SELECT x.post
            FROM sv x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.post
            FROM se x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.spring
            FROM se x
           WHERE (x.spring IS NOT NULL)
         UNION
          SELECT x.post
            FROM sp x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM ca x
         UNION
          SELECT x.post
            FROM ca x
           WHERE (x.post IS NOT NULL)
         UNION
          SELECT x.play
            FROM en x
         UNION
          SELECT x.ref
            FROM wl x
           WHERE ((x.kind = ANY (ARRAY['bribe'::text, 'gift_out'::text, 'gift_in'::text])) AND (x.ref IS NOT NULL))
         UNION
          SELECT x.act
            FROM cp x
         )
  SELECT jsonb_build_object('ledger', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.reason) AS jsonb_agg
            FROM lg x), '[]'::jsonb), 'wallet', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.settlement, x.kind, x.ref, x.change, x.overflow, x.floored, x.balance_after) AS jsonb_agg
            FROM wl x), '[]'::jsonb), 'cards', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card, x.kind, x.act, x.price, x.pack) AS jsonb_agg
            FROM cd x), '[]'::jsonb), 'packs', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.bought_at DESC, x.id) AS jsonb_agg
            FROM pk x), '[]'::jsonb), 'playsOnMine', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM po x), '[]'::jsonb), 'writes', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play, x.version) AS jsonb_agg
            FROM wr x), '[]'::jsonb), 'draws', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM dr x), '[]'::jsonb), 'wallsDrawn', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act, x.mine) AS jsonb_agg
            FROM wd x), '[]'::jsonb), 'saves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.saved_at DESC, x.play) AS jsonb_agg
            FROM sv x), '[]'::jsonb), 'setEnds', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ended_at DESC, x.play) AS jsonb_agg
            FROM se x), '[]'::jsonb), 'setPasses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.passed_at DESC, x.play) AS jsonb_agg
            FROM sp x), '[]'::jsonb), 'caught', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.play) AS jsonb_agg
            FROM ca x), '[]'::jsonb), 'ended', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.card_end) AS jsonb_agg
            FROM en x), '[]'::jsonb), 'infractions', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM inf x), '[]'::jsonb), 'bans', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.ban) AS jsonb_agg
            FROM bn x), '[]'::jsonb), 'duels', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character", x.play) AS jsonb_agg
            FROM du x), '[]'::jsonb), 'falls', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.infraction) AS jsonb_agg
            FROM fl x), '[]'::jsonb), 'groupMoves', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM gm x), '[]'::jsonb), 'reports', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.report) AS jsonb_agg
            FROM rp x), '[]'::jsonb), 'appeals', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.appeal) AS jsonb_agg
            FROM ap x), '[]'::jsonb), 'cosmetics', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.kind, x.id) AS jsonb_agg
            FROM cs x), '[]'::jsonb), 'crowd', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, ((x.act)::text COLLATE "C")) AS jsonb_agg
            FROM cp x), '[]'::jsonb), 'ballots', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM bl x), '[]'::jsonb), 'pollCloses', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.act) AS jsonb_agg
            FROM pcl x), '[]'::jsonb), 'moved', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.move) AS jsonb_agg
            FROM mv x), '[]'::jsonb), 'trades', COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.at DESC, x.event, x.offer) AS jsonb_agg
            FROM tr x), '[]'::jsonb)),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.settlement DESC, x."character", x.reason, x.card, x.act, x.quadrant) AS jsonb_agg
            FROM sh x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(x.*) ORDER BY x.ends_at DESC, x.settlement, x."character") AS jsonb_agg
            FROM sa x), '[]'::jsonb),
         COALESCE(( SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.at, ((t.act)::text COLLATE "C")) AS jsonb_agg
            FROM tn t), '[]'::jsonb),
         array(SELECT n.id FROM named n),
         array(SELECT m.id FROM mine m),
         array(SELECT x."character" FROM dr x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               UNION SELECT x."character" FROM wd x WHERE (NOT (x."character" IN ( SELECT m.id FROM mine m)))
               -- The masks the caller once held and does not hold now: their rows above are the caller's still, and name them.
               UNION SELECT s."character" FROM my_stretches() s WHERE ((s.until < 'infinity'::timestamp with time zone) AND (NOT (s."character" IN ( SELECT m.id FROM mine m))))),
         array(SELECT t.act FROM tn t
                WHERE (EXISTS ( SELECT 1 FROM mine m WHERE ((m.id = t."character") AND (date_trunc('milliseconds'::text, m.class_since) = date_trunc('milliseconds'::text, t.at)))))),
         array(SELECT v.play FROM sv v),
         array(SELECT x.act FROM cd x WHERE (x.act IS NOT NULL))
    INTO v_sources, v_shares, v_scored, v_turns, v_named, v_mine, v_pe, v_turn_acts, v_saves, v_card_acts;

  -- 2. The Acts the rows name, and what they reach. walk follows an Act to the Acts it points at, two steps out; ac is those Acts through acts_public; reach is what a card on them reaches.
  if cardinality(v_named) > 0 then
    WITH RECURSIVE walk(id, depth) AS (
          SELECT n.id,
             0 AS "?column?"
            FROM unnest(v_named) n(id)
         UNION
          SELECT f.id,
             (w.depth + 1)
            FROM ((walk w
              JOIN acts_public a ON ((a.id = w.id)))
              CROSS JOIN LATERAL ( VALUES (
                         CASE
                             WHEN (a.kind = ANY (ARRAY['card'::text, 'spring'::text, 'set'::text, 'donation'::text])) THEN a.target_act_id
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'intercept'::text) AND ((a.payload ->> 'visit_act'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'visit_act'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = ANY (ARRAY['spring'::text, 'card'::text])) AND ((a.payload ->> 'spring'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'spring'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'caught'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'caught'::text))::uuid
                             ELSE NULL::uuid
                         END), (
                         CASE
                             WHEN ((a.kind = 'spring'::text) AND ((a.payload ->> 'by'::text) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text)) THEN ((a.payload ->> 'by'::text))::uuid
                             ELSE NULL::uuid
                         END)) f(id))
           WHERE ((w.depth < 2) AND (f.id IS NOT NULL))
         ), ac AS MATERIALIZED (
          SELECT a.id,
             a."character",
             a.kind,
             a.thread,
             a.target_act_id,
             a.seq,
             a.created_at,
             a.payload,
             a.current_payload,
             a.edited_at,
             a.shown_edited_at,
             a.untaken,
             a.ends_at,
             a.hidden,
             a.any_hidden,
             a.concealing,
             a.payload_hidden,
             a.payload_concealing
            FROM acts_public a
           WHERE (a.id IN ( SELECT w.id
                    FROM walk w))
         ), reach AS MATERIALIZED (
          SELECT (a.payload ->> 'reach'::text) AS kind,
                 CASE
                     WHEN ((a.payload ->> (a.payload ->> 'reach'::text)) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'::text) THEN ((a.payload ->> (a.payload ->> 'reach'::text)))::uuid
                     ELSE NULL::uuid
                 END AS target
            FROM ac a
           WHERE ((a.kind = 'card'::text) AND (jsonb_typeof((a.payload -> 'targetName'::text)) IS DISTINCT FROM 'string'::text) AND ((a.payload ->> 'reach'::text) = ANY (ARRAY['character'::text, 'thread'::text, 'board'::text])))
         )
    SELECT COALESCE(( SELECT jsonb_agg(to_jsonb(a.*) ORDER BY a.created_at, ((a.id)::text COLLATE "C")) AS jsonb_agg
            FROM ac a), '[]'::jsonb),
           array(SELECT a."character" FROM ac a WHERE ((a."character" IS NOT NULL) AND (NOT (a."character" = ANY (v_mine))))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'character'::text) AND (r.target IS NOT NULL) AND (NOT (r.target = ANY (v_mine))))),
           array(SELECT a.thread FROM ac a WHERE ((a.id = ANY (v_turn_acts)) AND (a.thread IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'thread'::text) AND (r.target IS NOT NULL))),
           array(SELECT r.target FROM reach r WHERE ((r.kind = 'board'::text) AND (r.target IS NOT NULL)))
      INTO v_acts, v_ac_people, v_reach_people, v_th, v_reach_threads, v_reach_boards;
    v_pe := v_pe || v_ac_people || v_reach_people;
    v_th := v_th || v_reach_threads;
  end if;

  -- 3. The people the rows show.
  if cardinality(v_pe) > 0 then
    SELECT jsonb_agg(f.face ORDER BY f.name, f.id) AS jsonb_agg
            FROM ( SELECT cp.name,
                     cp.id,
                     (to_jsonb(cp.*) || jsonb_build_object('profile', ( SELECT (to_jsonb(p.*) || profile_cosmetics(p."character"))
                            FROM ( SELECT r."character",
                                     r.title,
                                     r.signature,
                                     r.avatar_square,
                                     r.avatar_portrait,
                                     r.square_frame,
                                     r.portrait_frame,
                                     r.pip_style,
                                     r.pronouns
                                    FROM character_profiles r
                                   WHERE (r."character" = cp.id)) p))) AS face
                    FROM ( SELECT c.id,
                             c.name,
                             c.joined,
                             c.staff,
                             c.office,
                             c."group"
                            FROM characters_public c
                           WHERE (c.id = ANY (v_pe))) cp) f
      INTO v_people;
    v_people := COALESCE(v_people, '[]'::jsonb);
  end if;

  -- 4. The threads a Turn's Act or a card's reach names.
  if cardinality(v_th) > 0 then
    SELECT jsonb_agg(to_jsonb(t.*) ORDER BY t.created_at, ((t.id)::text COLLATE "C")) AS jsonb_agg
            FROM thread_open t
           WHERE (t.id = ANY (v_th))
      INTO v_threads;
    v_threads := COALESCE(v_threads, '[]'::jsonb);
  end if;

  -- 5. The boards a card's reach names.
  if cardinality(v_reach_boards) > 0 then
    SELECT jsonb_agg(to_jsonb(b.*) ORDER BY ((b.id)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT n.id,
                     n.slug,
                     n.name,
                     n.description,
                     n.is_system,
                     n.move_act
                    FROM boards_now n
                   WHERE (n.id = ANY (v_reach_boards))) b
      INTO v_boards;
    v_boards := COALESCE(v_boards, '[]'::jsonb);
  end if;

  -- 6. The states of the plays the caller saved.
  if cardinality(v_saves) > 0 then
    SELECT jsonb_agg(to_jsonb(e.*) ORDER BY ((e.play)::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT s.play,
                     s.state,
                     s.saved_at
                    FROM effect_state s
                   WHERE (s.play = ANY (v_saves))) e
      INTO v_states;
    v_states := COALESCE(v_states, '[]'::jsonb);
  end if;

  -- 7. What the caller's own boxes on this page hold: how each was wrapped and the card or gear inside (gift_box, 0457, 0463). The boxes are the ones the page's own card rows name by Act (at most 200),
  -- found by gift_box's primary key; and only the caller's, by account = auth.uid() as well as by gift_box's own policy, so another player's box is in no one's page. Run as the caller (this function is security invoker).
  if cardinality(v_card_acts) > 0 then
    SELECT COALESCE(jsonb_agg(to_jsonb(x.*) ORDER BY ((x.box)::text COLLATE "C")), '[]'::jsonb)
      INTO v_gives
      FROM ( SELECT g.box, g.how, g.card, g.gear
               FROM gift_box g
              WHERE ((g.account = auth.uid()) AND (g.box = ANY (v_card_acts)))) x;
  end if;

  -- 8. The caller's standings, for the caller's own characters, and the season.
  if cardinality(v_mine) > 0 then
    SELECT jsonb_agg(to_jsonb(s.*) ORDER BY ((s."character")::text COLLATE "C")) AS jsonb_agg
            FROM ( SELECT c."character",
                     c.standing
                    FROM current_standings c
                   WHERE (c."character" = ANY (v_mine))) s
      INTO v_standings;
    v_standings := COALESCE(v_standings, '[]'::jsonb);
  end if;
  SELECT to_jsonb(s.*) INTO v_season FROM current_season s LIMIT 1;

  -- 9. The assembly.
  return jsonb_build_object('sources', v_sources, 'shares', v_shares, 'scoredAs', v_scored, 'acts', v_acts, 'states', v_states, 'people', v_people, 'threads', v_threads,
    'boards', v_boards, 'standings', v_standings, 'gives', v_gives, 'turns', v_turns, 'season', v_season,
    -- Since when the caller has held each character of theirs that was ever away, from the caller's own stretch: the lines say nothing of what was settled while somebody else held it. A character held from the
    -- beginning is not named, and a give-up taken back is no break (no stretch begins).
    'heldSince', coalesce((select jsonb_agg(jsonb_build_object('character', s."character", 'at', s.from_at)) from my_stretches() s where s.until = 'infinity' and s.from_at > '-infinity'), '[]'::jsonb));
end
$function$;

-- -------------------- 9. the mail of a writer who no longer holds the character --------------------

alter table mail_outbox drop constraint mail_outbox_template_check;
alter table mail_outbox add constraint mail_outbox_template_check
  check (template in ('reportRead', 'nudge', 'hidden', 'hiddenUntilEdited', 'hiddenMoved', 'suspended', 'banned', 'lifted', 'linkFlags'));

create or replace function mail_for_decision(decision bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d conduct_decisions;
  tmpl text;
  who uuid;
  sect text := '';
  pst uuid;
  thr uuid;
  seq_of integer;
  per integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'postsPerPage'), 20);
  facts jsonb;
begin
  select * into d from conduct_decisions x where x.id = mail_for_decision.decision;
  tmpl := case d.outcome when 'nudge' then 'nudge' when 'hide' then 'hidden' when 'hideUntilEdited' then 'hiddenUntilEdited'
                         when 'suspend' then 'suspended' when 'ban' then 'banned' when 'lift' then 'lifted' end;
  if tmpl is null then return; end if;
  who := coalesce(d.account, case when d.version_act is not null then conduct_author(d.version_act) end);
  if who is null then return; end if;
  -- A writer who no longer holds the character cannot edit the post, so is not asked to (issue #2508): the question decide asks for its alert.
  if tmpl = 'hiddenUntilEdited' and who is distinct from (select c.owner from characters c, acts a where a.id = d.version_act and c.id = a.character) then tmpl := 'hiddenMoved'; end if;
  if d.report is not null then select r.section into sect from conduct_reports r where r.id = d.report; end if;
  if d.version_act is not null then
    select p.id, p.thread, p.seq into pst, thr, seq_of from acts v join acts p on p.id = case when v.kind = 'edit' then v.target_act_id else v.id end where v.id = d.version_act;
  end if;
  facts := jsonb_build_object(
    'post', case when pst is null then '' else '/t/' || thr || '?page=' || greatest(1, ceil(seq_of::numeric / per)::integer) || '#post-' || seq_of end,
    'thread', case when thr is null then '' else '/t/' || thr end,
    'section', sect,
    'note', d.note,
    'until', case when d.until is null then '' else to_char(d.until at time zone 'UTC', 'FMMonth FMDD, YYYY "at" HH24:MI "UTC"') end,
    'conduct', '/conduct',
    'words', coalesce((select a.payload ->> 'body' from acts a where a.id = d.version_act), ''));
  -- Exactly the slots the template names, as engine/mail/conduct.ts holds them.
  facts := facts - case tmpl
    when 'nudge' then array['until', 'words']
    when 'hidden' then array['until']
    when 'hiddenUntilEdited' then array['until']
    when 'hiddenMoved' then array['until']
    when 'suspended' then array['words']
    when 'banned' then array['until', 'words']
    else array['post', 'thread', 'section', 'note', 'until', 'words'] end;
  insert into mail_outbox (account, template, facts, decision) values (who, tmpl, facts, d.id);
end $$;
