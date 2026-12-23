-- Giving up a mask, its wait in the Pound, and taking it back (docs/plans/2026-12-21-the-pound-plan.md, Task 7; design docs/plans/2026-12-21-the-pound-design.md, sections 1, 4 and 5). Each function replaced here is copied
-- whole from its latest definition on main, named below (taken from a replayed database), with only the change named.
--
--   1. seasons.pound_thread     new: a season's Pound thread, on the staff's board. No grant yet.
--   2. acts                     the kinds `give_up` and `reclaim`: a payload of {}, no target, a place in the thread (acts_take_seq and acts_seq_check already give one to every kind they do not list).
--   3. pound_thread             new, as banlist_thread (0451) is: the season's thread, made at its first use, titled by copy.poundThreadTitle.
--   4. give_up, reclaim         new: the two writers. Only service_role runs them until the plan's Task 16.
--   5. played_by (0340), presence_mask (0041), presence_listed (0357), mark_read (0023), suggest_characters (0466), trophy_award_problem (0208), trophy_award_facts (0208)
--                               a waiting mask is read as a retired one is (refused by played_by; shown in no presence box; no mention suggests it; no trophy; a player whose only masks wait reads as one with none).
--   6. spring_facts (0519), spring_traps (0519)
--                               a new attribute, setter_waiting: a back whose setter waits springs nothing; a duel back refuses a waiting setter or quoter. Both are read for every back.
--   7. place_cast (0511)        a duel card on a waiting mask is refused. Every other card lands on one as before. (A cast through a waiting mask is refused by played_by, and by acts_well_formed below.)
--   8. open_gift (0463)         a present from a waiting giver goes back, with no reason written. A card or gear given is given as before.
--   9. retire_character (0205)  a waiting mask's stay ends as `retired`.
--  10. acts_well_formed (0436)  a give_up or a reclaim only through the two writers; a waiting mask writes no other Act but a wash and the announcement of a Turn that lands (which is what stops one opening a present).
--  11. turn (0513)              asks played_by again after it takes the mask's row, so a give-up that committed while it waited is seen.
--  12. act_self_characters (0519), self_kinds (0457)
--                               the holder is poked at a give_up and a reclaim.
--  13. settlement_input (0524), estimate_input (0524)
--                               neither Act is a window Act: it earns nothing by itself. A reaction left on one is read as any other is.
--                               estimate_input also asks totals_withheld once for an Act rather than once for each of its reactions, and only for an Act with a reaction not the caller's own; it returns the same rows (#2457).
--  14. roster_newcomers (0440)  neither Act makes a mask a newcomer, and its first public Act is looked for past them.
--  15. instance_thread_rows (0451)
--                               lists the Pound thread.
--  16. waiting (0514)          the same answer, as plpgsql with a kept plan, as 0466 made the screens' other helpers: search_suggest reaches it through suggest_characters, and a `language sql` function Postgres
--                               cannot inline is planned again by every query that calls it. Its grants and its rights (the caller's) are as they were. presence_listed asks the same in its own words, for every page's online box.
--
-- Unchanged, with the reason: draw_pool and event_pool read a card kind's retired_at, not a character's; random_event, set_avatar, donate, set_card, take_back, set_outfit, show_trophies, react and acting go through played_by;
-- wash_surface and save_effect_state answer the post's own player for the mask that wrote it without asking played_by, so a waiting mask's posts are still washed; character_entrances names its kinds, neither of these.
-- Locks: give_up and reclaim take the account's row, then the mask's, then the season's, then the thread's, the order create_character, play_card and restore_character take account and mask. The time of a stay, of its leave and of
-- the Act is clock_timestamp() taken after them, so a stay never ends before it began, nor begins before the last one ended.
-- Ways out: a waiting mask's player takes it back while a slot is free (a full roster is opened by giving up another), or an admin retires it. A season's Pound thread ends with nothing to end.
-- Masks: give_up asks ownership before anything else, and reclaim refuses a mask that is not waiting, another player's stay, a staff character and no character in one sentence and one code, before it takes a lock. Waiting itself is
-- public (the give_up Act), so the refusals and reads of it prove nothing private.
-- Busy instance: waiting() is called once for each candidate row, two index probes each (pound_stays_by_character, pound_leaves' key), from a plan kept for the connection. Every give_up and reclaim of a season waits on the season's row, each briefly.
-- Cost: no model call.

-- Loads pg_trgm's library before suggest_characters below is made again with its threshold: an undeclared parameter is one only a superuser may set, and Supabase's postgres is not one.
select extensions.word_similarity('a', 'b');

alter table seasons add column pound_thread uuid references threads (id);

create or replace function waiting(of_character uuid) returns boolean
language plpgsql stable set plan_cache_mode = 'force_generic_plan' set jit = off as $$
begin
  return exists (
    select 1 from public.pound_stays s
    where s."character" = waiting.of_character and not exists (select 1 from public.pound_leaves l where l.stay = s.id));
end $$;

alter table acts drop constraint acts_kind_check;
alter table acts add constraint acts_kind_check check (kind = any (array['post', 'spin', 'card', 'edit', 'tally', 'reveal', 'unmask', 'move', 'move_end', 'move_keep', 'set', 'spring', 'update', 'card_end', 'announce', 'describe', 'infraction', 'ban', 'visit', 'visit_join', 'visit_end', 'report', 'report_verdict', 'intercept', 'appeal', 'appeal_ruling', 'take_back', 'donation', 'draw', 'wash', 'poll', 'ballot', 'poll_close', 'open_gift', 'give_up', 'reclaim']));
alter table acts drop constraint acts_check1;
alter table acts add constraint acts_check1 check (kind = any (array['post', 'tally', 'reveal', 'unmask', 'move', 'update', 'announce', 'describe', 'infraction', 'ban', 'give_up', 'reclaim']) or target_act_id is not null or (kind = 'card' and (payload ->> 'reach') = 'board'));
alter table acts add constraint acts_give_up_payload check (kind <> 'give_up' or payload = '{}'::jsonb);
alter table acts add constraint acts_reclaim_payload check (kind <> 'reclaim' or payload = '{}'::jsonb);

-- A season's Pound thread, on the staff's board: made at its first use, under the season's row, so two at once make one.
create function pound_thread(in_season bigint) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s seasons%rowtype;
  made uuid;
begin
  select * into s from seasons where id = in_season for no key update;
  if s.id is null then raise exception 'there is no season %', in_season using errcode = '22023'; end if;
  if s.pound_thread is not null then return s.pound_thread; end if;
  insert into threads (board, title) values (system_board(), copy_of('poundThreadTitle', s.number)) returning id into made;
  update seasons set pound_thread = made where id = s.id;
  return made;
end $$;

create function give_up(of_character uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  season bigint;
  had uuid;
  in_thread uuid;
  its_class text;
  moment timestamptz;
  written uuid;
begin
  perform 1 from accounts a where a.id = caller for no key update;
  perform 1 from characters c where c.id = of_character and c.owner = caller for no key update;
  -- One already waiting is told so here: played_by's words for it are for a write through it. Asked only of the caller's own mask, which has debuted and is not retired.
  if exists (select 1 from characters c where c.id = of_character and c.owner = caller and c.debuted_at is not null and c.retired_at is null) and waiting(of_character) then
    raise exception 'that character is already in the Pound' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  perform played_by(of_character, caller);
  -- A silent Turn is withdrawn; an announced one is public already and lands. Before the season's row and the thread's, so a settlement that holds the Turn is never waited for with them held.
  delete from pending_turns p where p."character" = of_character and p.loudness = 'silent';
  -- Read after the delete, which waits for a settlement that is landing the Turn: the stay holds the class the mask then has.
  select n.class_key into its_class from class_now(of_character, 'infinity') n;
  delete from gear_worn where "character" = of_character;
  delete from presence where "character" = of_character;
  select s.id into season from seasons s where s.ends_at is null order by s.starts_at desc limit 1;
  select s.pound_thread into had from seasons s where s.id = season for no key update;
  in_thread := pound_thread(season);
  perform 1 from threads t where t.id = in_thread for no key update;
  moment := clock_timestamp();
  perform set_config('kayfabb.pound_writer', 'on', true);
  insert into acts ("character", kind, thread, payload, created_at) values (of_character, 'give_up', in_thread, '{}', moment) returning id into written;
  perform set_config('kayfabb.pound_writer', '', true);
  insert into pound_stays ("character", owner, class_key, act, at) values (of_character, caller, its_class, written, moment);
  return jsonb_build_object('act', act_projection(written), 'thread', case when had is null then thread_projection(in_thread) end);
end $$;

create function reclaim(of_character uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid := signed_in_account();
  cap integer := (setting('charactersPerPlayer'))::integer;
  stay uuid;
  season bigint;
  had uuid;
  in_thread uuid;
  moment timestamptz;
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
  if (select count(*) from characters c where c.owner = caller and c.retired_at is null and not waiting(c.id)) >= cap then
    raise exception 'your roster is full; giving up another character frees a slot' using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  select s.id into season from seasons s where s.ends_at is null order by s.starts_at desc limit 1;
  select s.pound_thread into had from seasons s where s.id = season for no key update;
  in_thread := pound_thread(season);
  perform 1 from threads t where t.id = in_thread for no key update;
  moment := clock_timestamp();
  perform set_config('kayfabb.pound_writer', 'on', true);
  insert into acts ("character", kind, thread, payload, created_at) values (of_character, 'reclaim', in_thread, '{}', moment) returning id into written;
  perform set_config('kayfabb.pound_writer', '', true);
  insert into pound_leaves (stay, how, act, at) values (stay, 'reclaim', written, moment);
  return jsonb_build_object('waits', false, 'act', act_projection(written), 'thread', case when had is null then thread_projection(in_thread) end);
end $$;

revoke all on function pound_thread(bigint), give_up(uuid), reclaim(uuid) from public, anon, authenticated;
grant execute on function pound_thread(bigint), give_up(uuid), reclaim(uuid) to service_role;

alter type spring_facts add attribute setter_waiting boolean;


CREATE OR REPLACE FUNCTION public.played_by(through uuid, who uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  waiting boolean;
  retired boolean;
begin
  perform refuse_if_barred(who);
  select c.debuted_at is null, c.retired_at is not null into waiting, retired from characters c where c.id = through and c.owner = who;
  if waiting is null then
    raise exception 'you do not play that character' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if waiting then
    raise exception 'that character debuts at the next settlement' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if retired then
    raise exception 'that character is retired; an admin can restore it' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if public.waiting(through) then
    raise exception 'that character is in the Pound; you can take it back from My characters' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.presence_mask(through uuid, who uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  waiting boolean;
  retired boolean;
begin
  select c.debuted_at is null, c.retired_at is not null into waiting, retired from characters c where c.id = through and c.owner = who;
  if waiting is null then
    raise exception 'you do not play that character' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if waiting then
    raise exception 'that character debuts at the next settlement' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  return retired or public.waiting(through);
end $function$
;

CREATE OR REPLACE FUNCTION public.mark_read(in_thread uuid, seq integer, through uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid := signed_in_account();
  last_seq integer;
  kept reading%rowtype;
begin
  if through is not null then perform played_by(through, caller); end if;
  select next_seq - 1 into last_seq from threads where id = in_thread;
  if last_seq is null then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  insert into reading as r (account, thread, furthest_seq, first_character)
  values (caller, in_thread, greatest(0, least(coalesce(seq, 0), last_seq)), through)
  on conflict (account, thread) do update set furthest_seq = greatest(r.furthest_seq, excluded.furthest_seq), read_at = now(),
    first_character = coalesce(r.first_character, excluded.first_character)
  returning * into kept;
  -- A read with no mask is the account's only while it has no mask to read through: a player
  -- with one reads through it, so a read sent without it adds no view of its own.
  if through is not null or not exists (select 1 from characters where owner = caller and debuted_at is not null and retired_at is null and not waiting(id)) then
    insert into thread_reads (thread, reader) values (in_thread, coalesce(through, caller)) on conflict do nothing;
  end if;
  return jsonb_build_object('thread', kept.thread, 'furthest_seq', kept.furthest_seq);
end $function$
;

CREATE OR REPLACE FUNCTION public.suggest_characters(prefix text, most integer)
 RETURNS TABLE(id uuid, name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET "pg_trgm.word_similarity_threshold" TO '0.3'
 SET plan_cache_mode TO 'force_generic_plan'
 SET jit TO 'off'
AS $function$
#variable_conflict use_column
begin
  return query
  with p as materialized (
      select fold_text(btrim(coalesce($1, ''))) as fp,
             replace(replace(replace(fold_text(btrim(coalesce($1, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
    )
    select c.id, c.name
    from characters c
    where c.debuted_at is not null and not waiting(c.id) and (select p.fp from p) <> ''
      and (fold_text(c.name) like (select p.pat from p) or (select p.fp from p) operator(extensions.<%) fold_text(c.name))
    order by extensions.word_similarity((select p.fp from p), fold_text(c.name)) desc, c.name, c.id
    limit $2;
end
$function$
;

CREATE OR REPLACE FUNCTION public.trophy_award_problem(trophy_key text, of_character uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  kind trophy_kinds%rowtype;
  who characters%rowtype;
  holder uuid;
  season_start timestamptz := (select s.starts_at from seasons s where s.ends_at is null order by s.starts_at desc limit 1);
begin
  select * into kind from trophy_kinds k where k.key = trophy_key and k.boss_gives;
  if not found then return 'that trophy is not one the Boss gives'; end if;
  select * into who from characters c where c.id = of_character;
  if not found then return 'there is no such character'; end if;
  if who.staff is not null then return 'a staff character is never given a trophy'; end if;
  if who.retired_at is not null then return 'a retired character is never given a trophy'; end if;
  if waiting(who.id) then return 'that character is in the Pound'; end if;
  if who.debuted_at is null then return 'that character has not debuted'; end if;
  if kind.belt then
    select a.character into holder from trophy_awards a
    where a.trophy = kind.key and not exists (select 1 from trophy_reversals r where r.award = a.id)
    order by a.at desc, a.id desc limit 1;
    if holder = of_character then return 'that character already holds the belt'; end if;
  elsif exists (select 1 from trophy_awards a
                where a.trophy = kind.key and a.character = of_character and (season_start is null or a.at >= season_start)
                  and not exists (select 1 from trophy_reversals r where r.award = a.id)) then
    return 'that character was already given this trophy this season';
  end if;
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION public.trophy_award_facts(awards jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with named as (
    select distinct lower(e ->> 'trophy') as trophy, lower(e ->> 'character') as character
    from jsonb_array_elements(case when jsonb_typeof(awards) = 'array' then awards else '[]'::jsonb end) e
    where jsonb_typeof(e -> 'trophy') = 'string' and (e ->> 'character') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    limit 100
  ), season as (select s.starts_at from seasons s where s.ends_at is null order by s.starts_at desc limit 1)
  select jsonb_build_object(
    'barred', coalesce((select jsonb_agg(distinct n.character) from named n
                        where not exists (select 1 from characters c where c.id = n.character::uuid and c.staff is null and c.retired_at is null and c.debuted_at is not null and not waiting(c.id))), '[]'::jsonb),
    'given', coalesce((select jsonb_agg(n.trophy || ':' || n.character) from named n join trophy_kinds k on k.key = n.trophy and k.boss_gives and not k.belt
                       where exists (select 1 from trophy_awards a
                                     where a.trophy = k.key and a.character = n.character::uuid and a.at >= coalesce((select starts_at from season), '-infinity'::timestamptz)
                                       and not exists (select 1 from trophy_reversals r where r.award = a.id))), '[]'::jsonb))
$function$
;

CREATE OR REPLACE FUNCTION public.retire_character(of_character uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform only_admins('retires a character');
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
  update characters set retired_at = now() where id = of_character;
  -- A mask waiting in the Pound leaves it: the stay ends, at the moment the row was taken.
  insert into pound_leaves (stay, how, at)
  select s.id, 'retired', clock_timestamp() from pound_stays s where s."character" = of_character and not exists (select 1 from pound_leaves l where l.stay = s.id);
  delete from pending_turns where character = of_character;
  delete from gear_worn where character = of_character;
  return jsonb_build_object('character', of_character, 'retired', true);
end $function$
;

CREATE OR REPLACE FUNCTION public.spring_facts(fd face_down, trigger text, by_act uuid, incoming_card text)
 RETURNS spring_facts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  f spring_facts;
  k card_kinds%rowtype;
  named text;
  in_character integer;
  in_thread integer;
  in_board integer;
  walked_plain text;
  raw_body text;
  raw_forged uuid[];
  walked_excerpt text;
  ic card_kinds%rowtype;
  m jsonb;
  ic_rank integer;
  up_rank integer;
  own_rank integer;
  flavor_ok boolean;
  matched boolean;
  quoter_staff boolean;
  setter_banned timestamptz;
  quoter_banned timestamptz;
  setter_busy boolean;
  quoter_busy boolean;
  veiled boolean;
  wards integer;
  quoter_waiting boolean;
begin
  -- 1. The setter's character, and what decides whether it can act (retired, not debuted) and whether it is staff.
  select a.character into f.setter_character from acts a where a.id = fd.play;
  select c.retired_at, c.debuted_at, c.staff is not null into f.setter_retired, f.setter_debuted, f.setter_staff from characters c where c.id = f.setter_character;
  -- 2. The back's card kind.
  select * into k from card_kinds x where x.key = fd.card;
  f.kind_play := case when k.gone_at is null then k.play end; f.kind_trap := case when k.gone_at is null then k.trap end; f.kind_stack := k.stack; f.kind_seeded := k.seeded;
  f.kind_skim := k.skim is not null; f.kind_scores := k.scores_as; f.kind_veil := k.veil; f.kind_duel := k.duel is not null;
  f.reach := coalesce(k.reaches[1], 'post');
  -- 3. The Act that met the back: its kind, character, thread, board and words, and the thread's first post (a board card is written in a thread on the board, which a Act on it always has). For a cast
  -- or a visit by_act is not a post, or not yet written, and these find what they find.
  select a.kind, a.character, a.thread, case when coalesce(version_hidden(a.id), false) then null else a.payload ->> 'body' end, act_forged(a.payload), t.board into f.by_kind, f.by_character, f.by_thread, raw_body, raw_forged, f.by_board
  from acts a left join threads t on t.id = a.thread where a.id = by_act;
  select a.id into f.first_post from acts a where a.thread = f.by_thread and a.seq = 1 and post_kind(a.kind);
  -- 4. The stack at the would-be target and reach, for every reach: the plays of the card still up on the Act (a post's), the layer to go on from, and the plays of it still up on
  -- the Act's character, thread and board (a play beyond a post's), counted as place_cast counts them. Which reach the card takes is then a choice among values already read.
  f.target := case f.reach when 'post' then by_act when 'character' then f.by_character when 'thread' then f.by_thread else f.by_board end;
  -- Each play found is asked whether an admin ended it, whatever card it is (card_ended is a read of its own, and the subquery cannot be flattened away, so it is made for every play found and not only
  -- for the ones of this back's card): which card is counted is chosen after the reads.
  select count(*) filter (where l.card is not distinct from fd.card and (l.ends is null or l.ends > now()) and not l.ended and not l.cleared_for_good),
         greatest(coalesce(max(l.layer) filter (where l.card is not distinct from fd.card), 0), count(*) filter (where l.card is not distinct from fd.card)) + 1,
         count(*) filter (where l.card is not distinct from fd.card and (l.ends is null or l.ends > now()) and not l.ended and not l.cleared_for_good and l.quadrant is not distinct from (fd.config ->> 'quadrant'))
    into f.up, f.layer, f.quadrant_up
  from (select k2.payload ->> 'card' as card, (k2.payload ->> 'ends')::timestamptz as ends, (k2.payload ->> 'layer')::integer as layer, card_ended(k2.id) as ended,
               k2.payload #>> '{config,quadrant}' as quadrant,
               -- A play of a card that clears for good, cleared for every version of the post, holds no place in the stack (place_cast counts it the same way); the layer still counts it. Asked only of plays of the card counted (fd.card), so the probe is not run for the post's other plays.
               coalesce(ck.clears_for_good, false) and k2.payload ->> 'card' = fd.card and effect_cleared(k2.id, null) as cleared_for_good
        from acts k2 left join card_kinds ck on ck.key = k2.payload ->> 'card' where k2.kind = 'card' and k2.target_act_id = by_act and not (k2.payload ? 'caught') and coalesce(k2.payload ->> 'reach', 'post') = 'post' offset 0) l;
  f.quadrant_ok := (fd.config ->> 'quadrant') = any (array['excitedPositive', 'excitedNegative', 'calmPositive', 'boredNegative']);
  -- The window a scored-as play would name, and whether the quoting character already has a class named for it: a play of any scored-as card made at or after the last settled window's end, not ended.
  select w.opens, w.closes, w.why into f.window_opens, f.window_closes, f.window_why from scored_as_window(now()) w;
  f.class_ok := exists (select 1 from class_kinds ck where ck.key = fd.config ->> 'class');
  select count(*) filter (where l.card = fd.card and not l.ended and l.character = f.by_character), count(*) filter (where l.card = fd.card and not l.ended and l.thread = f.by_thread),
         count(*) filter (where l.card = fd.card and not l.ended and l.board = f.by_board),
         count(*) filter (where l.scores and not l.ended and l.character = f.by_character and l.at >= (select max(x.ends_at) from settlements x)) > 0,
         -- The live Wards on the quoting character that would turn this card away, counted here (for 6c) and not asked of ward_refusal: it asks card_ended only of a Ward that covers the card, so how long it
         -- took would say what the card is. Here every play found is asked already. What covers is wards_against's test (0400), and 0512's test holds the two to one answer.
         count(*) filter (where l.ward and not l.ended and l.character = f.by_character)
    into in_character, in_thread, in_board, f.class_taken, wards
  from (select k2.payload ->> 'card' as card, r.character, r.thread, r.board, card_ended(r.play) as ended, k2.created_at as at, coalesce(ck.scores_as, false) as scores,
               coalesce(ck.gimmick ->> 'kind' = 'ward' and (rarity_rank(k.rarity) <= rarity_rank(ck.gimmick ->> 'upTo') or coalesce(ck.gimmick -> 'flavors' ? k.alignment, false) or coalesce(ck.gimmick -> 'cards' ? k.key, false)), false) as ward
        from play_reach r join acts k2 on k2.id = r.play left join card_kinds ck on ck.key = k2.payload ->> 'card'
        where r.ends_at > now() and (r.character = f.by_character or r.thread = f.by_thread or r.board = f.by_board) offset 0) l;
  f.reach_up := case f.reach when 'character' then in_character when 'thread' then in_thread else in_board end;
  -- 4b. Whether a live ward Gimmick on the Act turns the card away: place_cast turns a cast away by the same test (ward_refusal), and a Move does not land through it either.
  f.warded := ward_refusal('post', by_act, k) is not null;
  -- 4c. What the card's landing refuses on the Act (land_refusal): the same reads, from public facts, for every back whatever it holds. A Move that is refused here does not land and its back stays set.
  f.land_why := land_refusal(k, by_act, fd.config);
  -- 4d. Whether the Act has room for the card's effect: a card that draws takes a slot there, as place_cast asks of any play (post_room_words). A card that draws nothing always has room. The Act's room is read
  -- for every back whatever it holds, first and on its own, so that whether the probe runs (and how long the read takes) never turns on whether the hidden card draws; only the answer does, as the design accepts.
  f.room := post_room_words(by_act) is null;
  f.room := f.room or not coalesce(k.draws_effect, false);
  -- 5. A board's live card, whatever the card's reach.
  select max(r.ends_at) into f.live_board from play_reach r where r.board = f.by_board and r.ends_at > now() and not card_ended(r.play);
  -- 6. The named catch (a back with none reads its own card's row, so the read finds one row either way: a null key would be a read of nothing), compared with the incoming card.
  select x.key into named from card_kinds x where x.key = coalesce(fd.catches, fd.card);
  -- 6b. The back's match, and the incoming card's printed row, for every back whatever it holds (a back with no match reads the same row and asks the same questions of an empty one): the card's
  -- flavor in the match's `flavors`, its rarity at or below the match's `upTo` and at or below the back's own card's. A cast back springs on the card it names or on one its match holds.
  select * into ic from card_kinds x where x.key = incoming_card;
  m := case when jsonb_typeof(k.trap -> 'match') = 'object' then k.trap -> 'match' else '{}'::jsonb end;
  ic_rank := rarity_rank(ic.rarity); up_rank := rarity_rank(coalesce(m ->> 'upTo', 'legendary')); own_rank := rarity_rank(k.rarity);
  flavor_ok := case when jsonb_typeof(m -> 'flavors') = 'array' then (m -> 'flavors') ? ic.alignment else true end;
  matched := jsonb_typeof(k.trap -> 'match') = 'object' and ic.key is not null and flavor_ok and ic_rank <= up_rank and ic_rank <= own_rank;
  f.caught := (fd.catches is not null and fd.catches = incoming_card and named is not null) or coalesce(matched, false);
  -- 6c. Whether a duel card may land on the quoting character, as a cast by the setter's character on it would (place_cast, 0511). Every read is made for every back, whatever it holds and whatever met it, each into
  -- its own local before anything is decided, so how long a quote takes says nothing of what is under the back. The window is read already (step 4) and so are the Wards (step 4). No owner is read.
  select c.staff is not null into quoter_staff from characters c where c.id = f.by_character;
  setter_banned := banned_until(f.setter_character);
  quoter_banned := banned_until(f.by_character);
  select d.closes > now() or d.rests_until > now() into setter_busy from duel_last(f.setter_character) d;
  select d.closes > now() or d.rests_until > now() into quoter_busy from duel_last(f.by_character) d;
  veiled := author_veiled(fd.post);
  -- Whether either side waits in the Pound (0540): read for every back, beside the other reads, so how long a quote takes says nothing of what is under it.
  f.setter_waiting := waiting(f.setter_character);
  quoter_waiting := waiting(f.by_character);
  f.duel_ok := coalesce(f.window_why is null and f.window_closes is not null
    and not coalesce(setter_busy, false) and not coalesce(quoter_busy, false)
    and setter_banned is null and quoter_banned is null
    and not f.setter_staff and not quoter_staff
    and f.setter_character <> f.by_character
    and not veiled and wards = 0
    and not f.setter_waiting and not quoter_waiting, false);
  -- 7. ONE walk of the Act's words for every back: its own visible words, and the excerpt of the quotes of the back's post (null for a cast or a visit, whose by_act holds no words). A function in a FROM
  -- clause runs once however many columns are taken from it, and both are taken here, so the walk costs the same whatever the back holds.
  select w.plain, w.excerpt, w.unquoted into walked_plain, walked_excerpt, f.by_body from bbcode_walk(raw_body, fd.post, raw_forged) w;
  -- A quote of a post an admin hid carries its words, so the Quotes condition does not read them (the Act's own words, with every quote cut out, are all `by_body` and Says read).
  if coalesce(quote_hidden(fd.post), false) then walked_excerpt := ''; end if;
  if raw_body is null then f.by_body := null; end if;
  -- 8. Both probes, for every back, whatever it holds: phrase_probe folds the text and compiles and runs a pattern of one shape (a back with no such condition has a pattern built around its own id, which
  -- cannot match), the Says over the Act's own words and the Quotes, on a token of its own, over the excerpt. And the Who check, against an empty list for Anyone.
  f.phrase_hit := coalesce(phrase_probe(walked_plain, fd.phrase, fd.play::text), false);
  f.passage_hit := coalesce(phrase_probe(walked_excerpt, fd.passage, fd.play::text || 'p'), false);
  f.who_hit := coalesce(f.by_character = any (coalesce(fd.who, '{}')), false);
  return f;
end $function$
;

CREATE OR REPLACE FUNCTION public.spring_traps(trigger text, post uuid, by_act uuid, incoming_card text DEFAULT NULL::text, held uuid[] DEFAULT NULL::uuid[], actor uuid DEFAULT NULL::uuid, passing text DEFAULT NULL::text, locking uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  fd face_down%rowtype;
  f spring_facts;
  back_trigger text;
  springs boolean;
  lands boolean;
  did text;
  sprung uuid;
  laid uuid;
  flag text;
  held_when jsonb;
  back_rarity text;
begin
  -- A post under a live rewind springs no back, on any trigger (a cast, a quote, a staff persona's quote, a visit, a reply, a reaction): the post is shown as it was, and nothing may happen to it that its readers could not see on it. The back stays
  -- set, untouched, and springs when the rewind ends and a trigger meets it, as a back does that no trigger met. Asked before the back is locked, so a rewound post never waits on one.
  if exists (select 1 from live_rewind(spring_traps.post)) then return null; end if;
  select x.* into fd from face_down x
  where x.post = spring_traps.post and x.ends_at > now() and (held is null or x.play = any (held))
    and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = x.play::text)
  order by x.round desc limit 1 for update;
  if fd.play is null then return null; end if;
  -- After the lock, so a spring that landed while this waited is seen.
  if exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = fd.play::text) then return null; end if;
  if exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = fd.play::text) then return null; end if;
  -- The same reads for every back, before anything is decided.
  f := spring_facts(fd, trigger, by_act, incoming_card);
  -- The decision, from the locals. A Move springs on a quote that meets every condition its back holds; a Gimmick on its own trigger, or never (a Bluff).
  back_trigger := case f.kind_play when 'cast' then 'quote' else f.kind_trap #>> '{trigger,on}' end;
  springs := back_trigger is not distinct from trigger
    and case trigger when 'quote' then (fd.phrase is null or f.phrase_hit) and (fd.passage is null or f.passage_hit) and (fd.who is null or f.who_hit <> fd.who_except)
                     when 'cast' then f.caught when 'visit' then true else false end;
  -- A Move lands on what quoted it, at its first reach, if it can: its stack there has room, a board has no live card, the thread has its first post and a board card the board it lands on, which holds the thread that met it.
  -- A skim card's stack is one live play per quadrant (its quadrant is a quadrant and free); a scored-as card lands only when its class is one, its window can be named and has no other; a duel card only where a cast
  -- of it on the quoting character would land (spring_facts, 6c).
  lands := coalesce(f.by_kind = 'post' and case f.reach
      when 'post' then case when f.kind_skim then f.quadrant_ok and f.quadrant_up = 0 else f.up < f.kind_stack end and not f.warded and f.land_why is null and f.room
      when 'character' then f.by_character is not null and f.reach_up < f.kind_stack and (not f.kind_scores or (f.class_ok and f.window_why is null and not f.class_taken)) and (not f.kind_duel or f.duel_ok)
      when 'thread' then f.first_post is not null and f.reach_up < f.kind_stack
      else f.by_board is not null and f.live_board is null and f.reach_up < f.kind_stack end, false);
  if not springs then return null; end if;
  -- A staff cast has no hand to hand a card back to, so a refund back passes over it and stays set; the caster's staff flag is public.
  if back_trigger = 'cast' and f.kind_trap #>> '{outcome,kind}' = 'refund' and actor is null then return null; end if;
  -- A setter's character that can no longer act (retired, until an admin restores it; waiting in the Pound, until it is taken back) springs nothing: its back stays set until its time, and the write that met it lands as if no
  -- back were there (acts_well_formed would refuse the spring, and with it the write). A Move that cannot land leaves its back set for the next quote.
  if f.setter_retired is not null or f.setter_debuted is null or f.setter_waiting then return null; end if;
  if back_trigger = 'quote' and not lands then return null; end if;
  did := case back_trigger when 'quote' then 'landed' when 'cast' then case f.kind_trap #>> '{outcome,kind}' when 'ride' then 'rode' when 'refund' then 'returned' when 'lockout' then 'lockedOut' else 'caught' end else 'ended' end;
  -- A pierce gets the cast past a catch no rarer than it: the back stays set and unsprung, and nothing is written or told (Cheap Shot's design, section 3.3). A ride or a refund springs as before.
  if trigger = 'cast' and did = 'caught' and passing is not null then
    select k.rarity into back_rarity from card_kinds k where k.key = fd.card;
    if rarity_rank(back_rarity) <= rarity_rank(passing) then return '{"passed": true}'::jsonb; end if;
  end if;
  -- What the quote met, to be shown: the Says phrase and the passage the back held (the setter chose them to be matched, and the spring says so), and the quoter only where the Who was Only these.
  -- An Anyone but list, and with it who it spared, is never written.
  held_when := case when trigger = 'quote' then jsonb_strip_nulls(jsonb_build_object('says', fd.phrase, 'passage', fd.passage)) end;
  if held_when = '{}'::jsonb then held_when := null; end if;
  flag := coalesce(current_setting('kayfabb.staff_writer', true), '');
  if f.setter_staff then perform set_config('kayfabb.staff_writer', 'on', true); end if;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (f.setter_character, 'spring', fd.thread, fd.post, jsonb_strip_nulls(jsonb_build_object(
    'card', fd.card, 'trigger', trigger, 'did', did, 'set', fd.play::text, 'by', by_act::text,
    'caught', case when trigger = 'cast' and did = 'caught' then by_act::text end,
    'drawn', case when back_trigger = 'quote' then surface_draft_fits(fd.play) end,
    'quadrant', case when did = 'rode' then fd.config ->> 'quadrant' end,
    -- A lockout locks the character that played the Move out of the back's thread until `until`, fixed now as a ban's is. `locking` is that character: the Move's Act is not written yet when it springs.
    'locks', case when did = 'lockedOut' then coalesce(locking, f.by_character)::text end,
    'until', case when did = 'lockedOut' then now() + make_interval(hours => (f.kind_trap #>> '{outcome,hours}')::int) end,
    'when', held_when,
    -- `for` is the quoter where the Who was Only these: a clue the setter chose, public as the quote's author. A landed author veil hides that author, so its spring never names the quoter (the screens read the quote's
    -- own character, which is the stand-in while the veil is up, and `for` only where the quote could not be read).
    'for', case when trigger = 'quote' and fd.who is not null and not fd.who_except and f.kind_veil is distinct from 'author' then f.by_character::text end))) returning id into sprung;
  if f.setter_staff then perform set_config('kayfabb.staff_writer', flag, true); end if;
  perform write_alert_to(fd.account, f.setter_character, 'trapSprang', null, sprung, coalesce(actor, auth.uid()));
  if back_trigger = 'quote' then
    -- The window goes with it, as it was decided on: a settlement can commit between the two, and a second read could then name none and fail the quote.
    laid := lay_sprung(f.setter_character, fd.card, fd.config, f.target, f.reach, sprung, by_act, f.window_opens, f.window_closes);
    perform write_alert(f.by_character, 'trapStruck', null, laid, fd.account);
    -- The landed card goes out with the spring, so it reaches readers live as the spring does.
    return act_projection(sprung) || jsonb_build_object('struck', act_projection(laid));
  elsif back_trigger = 'cast' and fd.account is not null and did = 'caught' then
    -- The caught card is the setter's: one more row in their own ledger, beside the caster's `played` row. A staff setter has no hand and takes nothing.
    insert into card_ledger (account, card, kind, act, price) values (fd.account, incoming_card, 'caught', sprung, 0);
  end if;
  return act_projection(sprung);
end $function$
;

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
  if reach = 'post' and lands then perform land_rows(written, kind_of, on_post, coalesce(config, '{}'), caster); end if;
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

CREATE OR REPLACE FUNCTION public.open_gift(who uuid, box uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  b acts%rowtype;
  post_character uuid;
  held gift_box%rowtype;
  open_id uuid;
  gift_id uuid := gen_random_uuid();
  landed jsonb;
  said text;
  hint text;
  moved integer;
  inside jsonb;
  now_key text;
  now_refund integer;
begin
  select a.* into b from acts a
  where a.id = open_gift.box and a.kind = 'card' and a.target_act_id is not null and not (a.payload ? 'caught') and coalesce(a.payload ->> 'reach', 'post') = 'post'
    and exists (select 1 from card_kinds k where k.key = a.payload ->> 'card' and k.wraps);
  if not found then raise exception 'there is no present to open' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform 1 from accounts where id = who for no key update;
  select a.character into post_character from acts a where a.id = b.target_act_id for no key update;
  if not exists (select 1 from characters c where c.id = post_character and c.owner = who) then
    raise exception 'only this post''s author can open it' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  perform 1 from acts a where a.id = b.id for no key update;
  select * into held from gift_box g where g.box = b.id for update;
  if not found then raise exception 'there is no present to open' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  if card_ended(b.id) then raise exception 'this present was already opened or ended' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  -- What was inside is told on the open Act for every outcome, a Move that went back included (0463; design section 4). The giver's account is never locked here: a give adds rows only.
  inside := case when held.gear is not null then jsonb_build_object('gear', held.gear) else jsonb_build_object('card', held.card) end;
  -- A card given that was renamed while the box waited goes to the opener as the renamed card (the owner's answer on renames): card_leaves left the copy in the box, and the open reads the card's current key from the one source
  -- 0404 keeps (card_now, which follows `became` to the card in print). The open Act keeps `card` as the box was wrapped and adds `became` with the key the opener got, so the one shape of the open stays (box, did, how, inside, gift, why).
  -- A card that was withdrawn (the chain ends in a refund) is not given: it falls through to the returned branch below.
  if held.card is not null and held.how = 'give' then
    select n.key, n.refund into now_key, now_refund from card_now(held.card) n;
    if now_refund is null and now_key is distinct from held.card and exists (select 1 from card_kinds k where k.key = now_key and k.gone_at is null) then
      inside := jsonb_build_object('card', held.card, 'became', now_key);
      insert into acts (character, kind, thread, target_act_id, payload)
      values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'given', 'how', 'give', 'inside', inside, 'gift', null, 'why', null)) returning id into open_id;
      insert into card_ledger (account, card, kind, act, price) values (who, now_key, 'given', open_id, 0);
      return jsonb_build_object('box', b.id, 'did', 'given', 'why', null, 'open', act_projection(open_id), 'gift', null);
    end if;
  end if;
  -- A card that left the game while the box waited (card_leaves moved the copy inside already, naming this box, unless it is a given card that was renamed, handled above): nothing of it can be written, and the opener is told in the words the ledger's own refusal uses. The gift's own price (`paid`) goes back to the giver as it does when a Move is returned, the box's own price stays paid, and no card row is written.
  -- The same predicate card_ledger_gone_card reads. A gear box never comes here: a gear is not a card kind.
  if held.card is not null and exists (select 1 from card_kinds k where k.key = held.card and k.gone_at is not null) then
    said := 'that card has left the game';
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'returned', 'how', held.how, 'inside', inside, 'gift', null, 'why', said)) returning id into open_id;
    if held.paid > 0 then perform wallet_move(held.account, held.paid, 'refund', null, open_id); end if;
    return jsonb_build_object('box', b.id, 'did', 'returned', 'why', said, 'open', act_projection(open_id), 'gift', null);
  end if;
  if held.how = 'give' then
    -- A card or a gear given: the open lands nothing and calls no place_cast. The item goes to the opener's account (`who`, the post's author's owner) in a row naming the open, at price 0.
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'given', 'how', 'give', 'inside', inside, 'gift', null, 'why', null)) returning id into open_id;
    if held.gear is not null then
      insert into gear_ledger (account, gear, kind, act) values (who, held.gear, 'given', open_id);
    else
      insert into card_ledger (account, card, kind, act, price) values (who, held.card, 'given', open_id, 0);
    end if;
    return jsonb_build_object('box', b.id, 'did', 'given', 'why', null, 'open', act_projection(open_id), 'gift', null);
  end if;
  -- A giver waiting in the Pound casts nothing (0540), so the present goes back, as it does from a retired giver. No reason is written: the words a retired giver's carries would not be true, and this Act is public.
  if not waiting(b.character) then
    begin
      insert into acts (character, kind, thread, target_act_id, payload)
      values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'landed', 'how', 'spring', 'inside', inside, 'gift', gift_id, 'why', null)) returning id into open_id;
      landed := place_cast(b.character, held.card, b.target_act_id, held.config, '', 'post', null, held.account, 0, jsonb_build_object('opened', open_id) || case when held.tokens is null then '{}'::jsonb else jsonb_build_object('tokens', held.tokens) end, null, null, null, 0, gift_id);
    exception when others then
      get stacked diagnostics said = message_text, hint = pg_exception_hint;
      if hint is distinct from 'kayfabb.refusal' then raise; end if;
      landed := null;
    end;
  end if;
  if landed is null then
    insert into acts (character, kind, thread, target_act_id, payload)
    values (post_character, 'open_gift', b.thread, b.id, jsonb_build_object('box', b.id, 'did', 'returned', 'how', 'spring', 'inside', inside, 'gift', null, 'why', said)) returning id into open_id;
    -- The gift's own price (the write's included) goes back with the card, once, as any refund does (the owner's answer on #1280); the box's price is the box's, and stays paid. The box's lock above is held, and a box opens once.
    if held.paid > 0 then
      perform wallet_move(held.account, held.paid, 'refund', null, open_id);
      select e.change into moved from wallet_events e where e.kind = 'refund' and e.ref = open_id and e.account = held.account order by e.id desc limit 1;
    end if;
    insert into card_ledger (account, card, kind, act, price) values (held.account, held.card, 'returned', open_id, coalesce(moved, 0));
  end if;
  return jsonb_build_object('box', b.id, 'did', case when landed is null then 'returned' else 'landed' end, 'why', said, 'open', act_projection(open_id), 'gift', landed);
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

CREATE OR REPLACE FUNCTION public.turn(through uuid, to_class text, loudness text, show_from boolean, show_to boolean, in_thread uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  was text;
  last_turn timestamptz;
  next_allowed timestamptz;
  posted jsonb;
begin
  perform acting(through);
  if loudness is null or loudness not in ('silent', 'announced') then
    raise exception 'a Turn is silent or announced' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if show_from is null or show_to is null then
    raise exception 'a Turn names its classes or does not' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if loudness = 'silent' and (show_from or show_to) then
    raise exception 'a silent Turn names no class' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if loudness = 'announced' and in_thread is null then
    raise exception 'an announced Turn is posted in a thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if loudness = 'silent' and in_thread is not null then
    raise exception 'a silent Turn is posted nowhere' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if not exists (select 1 from class_kinds where key = to_class) then
    raise exception 'there is no class "%"', to_class using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- One Turn of a character's at a time, and none while a settlement makes one take effect
  -- (masks_change locks the waiting Turn's row), so the cooldown is read from what took effect.
  perform 1 from characters where id = through for no key update;
  perform 1 from pending_turns where character = through for update;
  -- Asked again after the lock (0540): a give-up that committed while this waited left a mask that takes no Turn, and a silent one written now would land on it.
  perform played_by(through, auth.uid());
  -- A committed Turn stands until it takes effect.
  perform committed_turn_refusal(through);
  select class_key into was from class_now(through, 'infinity');
  if was = to_class then
    if exists (select 1 from pending_turns where character = through) then
      raise exception 'this character already is one: withdraw its waiting Turn to keep it' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    raise exception 'this character already is one' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The cooldown runs from the last Turn's taking effect; a character's first class is not a Turn.
  select max(started_at) into last_turn from class_history h
  where h.character = through and h.started_at > (select min(started_at) from class_history where character = through);
  next_allowed := last_turn + span_interval(setting('turnCooldown'));
  if next_allowed > now() then
    raise exception 'this character can Turn again at %', to_char(next_allowed at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      using hint = 'kayfabb.refusal', errcode = 'P0001';
  end if;
  if loudness = 'announced' then perform turn_thread_checks(through, in_thread); end if;
  -- Asked again before the settlement, it is the same Turn, changed.
  insert into pending_turns (character, class_key, loudness, show_from, show_to) values (through, to_class, loudness, show_from, show_to)
  on conflict (character) do update set class_key = excluded.class_key, loudness = excluded.loudness, show_from = excluded.show_from, show_to = excluded.show_to,
    asked_at = clock_timestamp(), due_at = null;
  if loudness = 'announced' then
    posted := write_announce(through, in_thread, 'turn', case when show_from then was end, case when show_to then to_class end, clock_timestamp(), true);
    update pending_turns set announce_act = (posted ->> 'id')::uuid where character = through;
  end if;
  -- Read at the moment it was asked, as masks_change() reads asked_at.
  return jsonb_build_object('pending', true, 'class', to_class, 'loudness', loudness, 'show_from', show_from, 'show_to', show_to,
    'takes_effect_at', next_settlement_at(clock_timestamp()))
    || case when posted is not null then jsonb_build_object('announcement', posted) else '{}'::jsonb end;
end $function$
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
    union all select c.character, null from chain c where c.hop = 0 and c.kind = 'open_gift'
    union all select b.character, b.created_at from chain c join acts b on b.id = c.target_act_id where c.hop = 0 and c.kind = 'open_gift'
  ) w where w.character is not null;
end $function$
;

CREATE OR REPLACE FUNCTION public.self_kinds()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select array['appeal_ruling', 'ban', 'card_end', 'give_up', 'infraction', 'move', 'move_end', 'open_gift', 'reclaim', 'spring', 'unmask']
$function$
;

CREATE OR REPLACE FUNCTION public.settlement_input(window_start timestamp with time zone, window_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with recursive
  -- The plays an admin ended before the window's end (Task 3): out of this window, with the votes on them. `<` as every other bound
  -- here is, so a card_end written at the instant window_end is after the window, as a vote written then is.
  ended as (select e.target_act_id as id from acts e where e.kind = 'card_end' and e.created_at < window_end),
  -- Every live Earn Gimmick play still up when the window opens, played before it (a play inside it is a window Act already): settle.ts boosts only with the play in the input, and an Earn play of an earlier window
  -- is still up in this one. Live is not ended by an admin, not caught, and ending after the window's start; found by creation time, a window of the longest Earn `lasts` before the window, and each comes with its post.
  earn_up as (
    select k.id, case when coalesce(k.payload ->> 'reach', 'post') = 'post' then k.target_act_id end as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.gimmick ->> 'kind' in ('earn', 'cushion')
      and k.created_at < window_start and k.created_at >= window_start - (select max(e.lasts) from card_kinds e where e.gimmick ->> 'kind' in ('earn', 'cushion'))
      and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The System's own Acts (the reveal) are no character's, and nobody's to settle; a staff character's
  -- are The System's too (0043): staff earn nothing, and a card on a staff Act is nobody's to score.
  -- A gift (a donation) is no one's to settle (design, section 5): it earns nothing, is never counted as posting or in the halving, and is no one's reaction to count. It is left out here, of the window's Acts and of
  -- the reactions to one; `all_acts` leaves it out once more, since an Act a reaction touched is read whatever its kind.
  win_acts as (select * from acts a where a.created_at >= window_start and a.created_at < window_end and a.character is not null and a.kind <> 'donation' and a.kind not in ('poll', 'ballot', 'poll_close', 'give_up', 'reclaim')
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  win_reactions as (select * from reactions r where r.created_at >= window_start and r.created_at < window_end and r.act not in (select id from ended)
                    and not exists (select 1 from acts d where d.id = r.act and d.kind = 'donation')),
  reacted as (select distinct act from win_reactions),
  -- ---- The debates the window reached (0390; docs/plans/2026-11-18-tweener-catalyst-design.md, section 1) ----
  -- The earliest a spark may be made for its debate to be followed: `debateDays` before the window opens, as engine/rules/settle.ts reads it.
  cutoff as (select window_start - make_interval(days => (setting('debateDays') #>> '{}')::integer) as at),
  -- The paid sparks (0398): a post that has a nonzero tallied sum for some reason (tallied_lines, the settlements that ended by the window's start, read by the `act` index) and that a reaction reached in the window, of any age, so a vote
  -- that moves on it takes back what was paid, however old the post is. A post the sums net to 0 on is no spark of this kind. The members of its debate are walked to below with no cutoff, as for any spark.
  paid_sparks as (
    select x.act as id from reacted x
    where exists (select 1 from tallied_lines l join settlements st on st.id = l.settlement where l.act = x.act and st.ends_at <= window_start group by l.reason having sum(l.amount) <> 0)),
  -- Walk up: from each window post or spin, through quote_refs (`act` to `quoted`, its primary key), to the posts it quotes and the posts those quote, none made before the cutoff, each earlier than the one that
  -- quotes it. `anc` is false for the window's own Acts and true for one reached by a quote. A node is a post or a spin that is in the input's terms (no staff, no System, no donation, not ended by an admin).
  -- Time-bounded below by the cutoff and above by the window's end (a window Act is made before it), and each step is a probe of quote_refs by `act` then of acts by its key: no step scans acts. The key probe is a lateral with `offset 0`, which fences it: left as a join, the planner read acts by time (acts_created) and filtered by key, 500 rows a step at 1,000 posts, a cost that grew as the square of a quote chain (the walks below do the same).
  up as (
    select a.id, a.created_at as at, a.kind, false as anc from win_acts a where a.kind in ('post', 'spin')
    union
    select b.id, b.created_at, b.kind, true
    from up u cross join lateral (
      select b.id, b.created_at, b.kind from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at >= (select at from cutoff) and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The sparks: a post made no earlier than the cutoff that a window Act quotes or sits under (a quote chain's ancestor; the origin of a spun thread with an Act in the window), or that a reaction reached in the window while it
  -- has a debate by the window's end (a quote or another player's spin made before it; one made after is no debate yet), so that a nod that moves after the debate has gone quiet still moves the refund: engine/rules/settle.ts reads a spark whose vote moved. The origin is read through the thread's own row (threads_origin's key).
  sparks as (
    select b.id, b.created_at as at, b.character, b.thread
    from (
      select u.id from up u where u.anc and u.kind = 'post'
      union select t.origin_act_id from win_acts a join threads t on t.id = a.thread where a.kind in ('post', 'spin') and t.origin_act_id is not null
      union select x.act from reacted x join acts sa on sa.id = x.act and sa.character is not null
        where exists (select 1 from quote_refs q cross join lateral (select * from acts where id = q.act offset 0) a where q.quoted = x.act and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (sa.created_at, sa.id)
                        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended))
           or exists (select 1 from acts sp join characters pc on pc.id = sp.character where sp.target_act_id = x.act and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= sa.created_at
                        and pc.staff is null and sp.id not in (select id from ended) and not same_hand(sa.character, sa.created_at, sp.character, sp.created_at))
      union select id from paid_sparks
    ) k cross join lateral (select b.* from acts b where b.id = k.id offset 0) b
    where b.kind = 'post' and b.character is not null and (b.created_at >= (select at from cutoff) or b.id in (select id from paid_sparks)) and b.created_at < window_end
      and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)),
  -- Walk up again from every spark, by whatever branch reached it (a spark reached as the origin of a spun thread or by a reaction has no ancestor in `up`): the engine reads whether a spark is in an earlier post's debate by its own
  -- player (inOwnDebate) from the edges above it, so each ancestor, and the edges to it, are in the input, however old (0398: a post in the debate of an earlier post by the same player is never a spark, and the earlier post may be older than `debateDays`; the climb is as long as the quote chain, each step a keyed probe). The same step as `up`, bounded by the window's end and by each step being strictly earlier. It no longer stops at a node `up` holds: `up` is bound by the cutoff, so its ancestors are not all there, and a node reached from two sparks is held once (UNION), so a chain is climbed once.
  ancestry as (
    select s.id, s.at from sparks s
    union
    select b.id, b.created_at
    from ancestry u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The origin a spark's own thread was spun from, and the spin that made it (0398), whatever their age: the engine reads inOwnDebate from the spin's target as well as from the edges above (a post in a thread another player spun from an
  -- earlier post by the same player), so a spark in a spun thread has both in the input even where no Act of the thread is in the window. Read only where whoever made the spark is the hand behind the origin (same_hand), the one case inOwnDebate asks about. Two keyed probes a spark: the thread's own row, then the spin by the thread and its target.
  origin_reads as (
    select sp.id, sp.created_at as at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and same_hand(oa.character, oa.created_at, s.character, s.at)) offset 0) t
    cross join lateral (select sp.id, sp.created_at from acts sp where sp.thread = s.thread and sp.kind = 'spin' and sp.target_act_id = t.o and sp.created_at < window_end
                          and sp.character is not null and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended) offset 0) sp
    union
    select o.id, o.created_at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and same_hand(oa.character, oa.created_at, s.character, s.at)) offset 0) t
    cross join lateral (select o.id, o.created_at from acts o where o.id = t.o and o.kind in ('post', 'spin') and o.created_at < window_end
                          and o.character is not null and not is_staff_side(o.character, o.kind, o.target_act_id) and o.id not in (select id from ended) offset 0) o),
  -- Walk down: from each spark, through quote_refs_quoted (`quoted` to `act`), to every post or spin that quotes a member, made before the window's end and after what it quotes.
  down as (
    select s.id, s.at from sparks s
    union
    select a.id, a.created_at
    from down d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  -- And the spin and the posts of each thread another player spun from a spark: the spin through acts_target (the spark), the posts through the thread's own index.
  spun_spins as (
    select sp.id, sp.created_at as at, sp.thread
    from sparks s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp join characters c on c.id = sp.character
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at and c.staff is null and sp.id not in (select id from ended) and not same_hand(s.character, s.at, sp.character, sp.created_at)
      offset 0) sp),
  spun_posts as (
    select p.id from spun_spins sp cross join lateral (
      select p.id from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  members as (select id from down union select id from spun_spins union select id from spun_posts),
  -- Each cushion play (Thick Skin) on a spark or on its character that ended after the spark was made, whether or not it is still up: the engine cuts the refund by the largest share that was ever up on the spark.
  -- A play on the post is found by its key (acts_layers); one on the character by a probe for each spark, through acts_card_on_character (the character it lies on, then creation time), from the longest cushion `lasts` before that spark's own
  -- creation, whatever its age (an old paid spark has no cutoff): a play made earlier than that ended before the spark was made. A caught play is never in effect.
  cushion_plays as (
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.target_act_id = s.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
        and k.created_at < window_end and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k
    union
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.kind = 'card' and k.payload ->> 'reach' = 'character' and k.payload ->> 'character' = s.character::text
        and k.created_at < window_end and k.created_at >= s.at - (select max(c.lasts) from card_kinds c where c.gimmick ->> 'kind' = 'cushion')
        and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k),
  -- What each play of the window is scored against (0378): the Act a card or a spring lies on, and the cast a spring caught (`by`). A class's rule reads how the room took that Act (engine/rules/settle.ts, targetLean), and a
  -- reaction before the window counts as much as one inside it, so the Act's earlier reactions are sent whether or not a reaction reached it today. One probe by Act for each play of the window, never a scan of reactions.
  scored as (
    select a.target_act_id as id from win_acts a where a.kind in ('card', 'spring') and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post'
    union
    select (a.payload ->> 'by')::uuid from win_acts a where a.kind = 'spring' and a.payload ->> 'by' is not null),
  -- Only what a reaction reached is paid for a scored Act (`paid`, below, still joins `reacted`): an earlier reaction on a scored Act is read for the lean and pays nothing. A spark's (0390) are read and its paid rows sent, so
  -- its standing votes are in the input in a window no reaction reached it; the vote math pays only a vote with a reaction in the window, so nothing is paid twice.
  earlier_reactions as (select r.* from (select act from reacted union select id from scored where id not in (select id from ended) union select id from sparks) x cross join lateral (select r.* from reactions r where r.act = x.act and r.created_at < window_start offset 0) r),
  -- Every skim play made before the window and still up in it (a play inside it is a window Act already), as earn_up carries Earn plays: live is not ended by an admin, not caught, and ending after the window's start;
  -- found by creation time through acts_card_created, a window of the longest skim `lasts` before the window, and each comes with its post.
  skim_up as (
    select k.id, k.target_act_id as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.skim is not null and k.target_act_id is not null
      and k.created_at < window_start and k.created_at >= window_start - (select max(s.lasts) from card_kinds s where s.skim is not null)
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The cards on a post among the Acts reacted to in the window, and what pays on them: the ride springs that rode (acts_spring_by, one probe each), and the ride gimmick plays on the post that were up when the cast was made
  -- (acts_layers, the plays on the post), each with the post. A cast that drew no reaction in the window brings none of them, however many have sprung.
  rc as (select a.id, a.target_act_id as post, a.created_at from acts a join reacted x on x.act = a.id
         where a.kind = 'card' and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post' and a.id not in (select id from ended)),
  ride_springs as (select s.id from rc join acts s on s.kind = 'spring' and (s.payload ->> 'by') = rc.id::text where s.payload ->> 'did' = 'rode'),
  ride_gimmicks as (
    select g.id from rc
    join acts g on g.target_act_id = rc.post and g.kind = 'card' and coalesce(g.payload ->> 'reach', 'post') = 'post' and g.id <> rc.id
    join card_kinds ck on ck.key = g.payload ->> 'card' and ck.gimmick ->> 'kind' = 'ride'
    where not (g.payload ? 'caught') and g.created_at <= rc.created_at and (g.payload ->> 'ends')::timestamptz > rc.created_at and g.id not in (select id from ended)),
  active_spun as (select distinct t.id from threads t join win_acts a on a.thread = t.id where t.origin_act_id is not null),
  spins as (select a.* from acts a join active_spun t on t.id = a.thread where a.kind = 'spin'),
  first_posts as (
    -- Each character's first post in the thread, read through acts_thread_posts, one per
    -- character rather than a sort of the whole thread.
    select f.* from active_spun t
    cross join lateral (select distinct a.character from acts a where a.thread = t.id and a.kind = 'post' and a.created_at < window_end) w
    cross join lateral (select a.* from acts a where a.thread = t.id and a.character = w.character and a.kind = 'post' and a.created_at < window_end
                        order by a.created_at, a.id limit 1) f
  ),
  touched as (
    select id from win_acts union select act from reacted
    union select id from earn_up union select post from earn_up where post is not null
    union select target_act_id from win_acts where kind in ('card', 'spin', 'spring') and target_act_id is not null and coalesce(payload ->> 'reach', 'post') = 'post'
    union select id from spins union select target_act_id from spins where target_act_id is not null
    -- Every card on an Act a reaction touches, an earlier window's too: a vote counts once per
    -- player and alignment, for the earliest card (engine/rules/settle.ts).
    union select a.id from acts a join reacted x on x.act = a.target_act_id where a.kind in ('card', 'spring') and coalesce(a.payload ->> 'reach', 'post') = 'post'
    union select id from first_posts
    union select id from skim_up union select post from skim_up
    union select id from ride_springs union select id from ride_gimmicks union select post from rc
    union select id from scored
    union select id from ancestry union select id from members union select id from cushion_plays union select id from origin_reads
  ),
  all_acts as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a where a.created_at < window_end and a.character is not null and a.kind <> 'donation'
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  -- A staff post a window's card landed on (0054): named with its reactions, so the card is judged against it, and paid nobody. And, since 0378, a staff cast a window spring caught, which `scored` names, so the spring is
  -- judged against it as a card on a post is.
  unscored as (select a.* from acts a join characters c on c.id = a.character
               where c.staff is not null and (a.id in (select k.target_act_id from all_acts k where k.kind = 'card' and k.created_at >= window_start and coalesce(k.payload ->> 'reach', 'post') = 'post')
                                              or a.id in (select id from scored))),
  -- Named, never settled: settle.ts drops a reaction to one, and reads a spin from one as from another.
  system_acts as (select a.id from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a
                  where (a.character is null or is_staff_side(a.character, a.kind, a.target_act_id)) and a.id not in (select id from unscored)),
  read_reactions as (select * from win_reactions union all select * from earlier_reactions),
  -- Who held each mask, and from when until when, in the whole milliseconds the input sends (0524): every stretch that began before the window's end, of each mask here. One read of character_owners for each mask by its key, joined below
  -- and never asked again for each reaction. A mask's last stretch has no end; one that began and ended in the same millisecond holds nothing, as the engine reads it.
  holds as (
    select n.id as "character", o.owner, o.from_at, round(extract(epoch from o.from_at) * 1000) as from_ms, round(extract(epoch from lead(o.from_at) over (partition by n.id order by o.from_at)) * 1000) as until_ms
    from (select a.character as id from all_acts a union select r.reactor_character from read_reactions r) n
    cross join lateral (select o.owner, o.from_at from character_owners o where o."character" = n.id and o.from_at < window_end offset 0) o),
  -- A reaction is its player's while they held the mask they left it through, read from the same stretches the engine is sent, so the two never disagree (a disagreement stops every settlement after it). One left in the very instant a mask
  -- moved, so that its millisecond is another holder's, is no vote; apply_settlement reads crowd pay the same way.
  all_reactions as (
    select r.* from read_reactions r
    join holds h on h."character" = r.reactor_character and h.owner = r.reactor_account
      and round(extract(epoch from r.created_at) * 1000) >= h.from_ms and (round(extract(epoch from r.created_at) * 1000) < h.until_ms or h.until_ms is null)),
  named as (select character as id from all_acts union select reactor_character from all_reactions),
  -- Each mask's player, who held it at the last instant before the window's end, and its earlier holders, oldest first, each until the next one's hold began.
  held as (
    select h."character", (array_agg(h.owner order by h.from_at desc))[1] as player,
      jsonb_agg(jsonb_build_object('player', h.owner, 'until', h.until_ms::bigint) order by h.from_at) filter (where h.until_ms is not null) as before
    from holds h group by h."character"),
  -- When each mask was in the Pound, from its stays that began before the window's end: `to` is null for one not left by then.
  aways as (
    select s."character", jsonb_agg(jsonb_build_object('from', round(extract(epoch from s.at) * 1000)::bigint, 'to', round(extract(epoch from l.at) * 1000)::bigint) order by s.at) as away
    from named n join pound_stays s on s."character" = n.id left join pound_leaves l on l.stay = s.id and l.at < window_end
    where s.at < window_end group by s."character")
  select jsonb_build_object(
    'window', jsonb_build_object('id', to_jsonb(window_start) #>> '{}',
      'from', (extract(epoch from window_start) * 1000)::bigint, 'to', (extract(epoch from window_end) * 1000)::bigint),
    'characters', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'player', h.player, 'classes', coalesce((
        select jsonb_agg(jsonb_build_object('class', h.class_key, 'from', (extract(epoch from h.started_at) * 1000)::bigint) order by h.started_at)
        from class_history h where h.character = c.id and h.started_at < window_end), '[]'),
        'reveals', coalesce((select jsonb_agg((extract(epoch from u.at) * 1000)::bigint order by u.at, u.act)
          from class_reveals u where u.character = c.id and u.at < window_end), '[]'))
        || case when h.before is null then '{}'::jsonb else jsonb_build_object('before', h.before) end
        || case when w.away is null then '{}'::jsonb else jsonb_build_object('away', w.away) end order by c.id)
      from characters c join named n on n.id = c.id left join held h on h."character" = c.id left join aways w on w."character" = c.id), '[]'),
    'acts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'character', a.character, 'kind', a.kind,
        'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread,
        'target', case when coalesce(a.payload ->> 'reach', 'post') = 'post' then a.target_act_id end,
        'reach', case when a.kind = 'card' then nullif(coalesce(a.payload ->> 'reach', 'post'), 'post') end,
        'card', case when a.kind in ('card', 'spring') then a.payload ->> 'card' end,
        'by', case when a.kind = 'spring' then a.payload ->> 'by' end,
        -- A caught play is never in effect (0370): its `ends`, where a row written before 0370 holds one, is not sent, so it boosts and skims nothing. A cut play's `ends` is the cut's time at the latest (card_cut_at), so it pays nothing from then on.
        'ends', case when a.kind = 'card' and not (a.payload ? 'caught') and (select ck.gimmick is not null or ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card')
                     then (extract(epoch from least((a.payload ->> 'ends')::timestamptz, card_cut_at(a.id))) * 1000)::bigint end,
        'quadrant', case when a.kind = 'card' and (select ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card') then a.payload #>> '{config,quadrant}'
                         when a.kind = 'spring' then a.payload ->> 'quadrant' end,
        'on', case when a.kind = 'card' and a.payload ->> 'reach' = 'character' then a.payload ->> 'character' end)) order by a.created_at, a.id)
      from all_acts a), '[]'),
    -- A staff Act that is a card's play carries its `card` (0378), so a class's rule can tell a cast of a Salty card from any other Act the room reacted to.
    'unscoredTargets', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'kind', a.kind, 'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread, 'staff', true,
        'card', case when a.kind = 'card' then a.payload ->> 'card' end)) order by a.created_at, a.id)
      from unscored a), '[]'),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'kind', r.kind, 'at', (extract(epoch from r.created_at) * 1000)::bigint,
        'player', r.reactor_account, 'character', r.reactor_character)
        || case when r.kind like 'x-%' then jsonb_build_object('quadrant', reaction_quadrant(r.act, r.kind)) else '{}'::jsonb end order by r.created_at, r.id)
      from all_reactions r), '[]'),
    -- The System's Acts an input Act points at (a spin from the reveal): named, never settled.
    'systemActs', coalesce((select jsonb_agg(id order by id) from system_acts), '[]'),
    -- The plays that name a class for this window (scored_as_plays), each with its character, its class and the play.
    'scoredAs', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'class', s.class_key, 'play', s.play) order by s.character) from scored_as_plays(window_start, window_end) s), '[]'),
    -- Each quote with both ends among the input's Acts: `act` quotes `quoted`. The engine reads a post's debate from them (0390).
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'quoted', r.quoted) order by r.act, r.quoted)
      from all_acts a cross join lateral (select r.act, r.quoted from quote_refs r where r.act = a.id offset 0) r join all_acts q on q.id = r.quoted), '[]'),
    -- What earlier windows paid for every player's vote on each Act this window's reactions touch (section 9), and, since 0390, on each spark.
    'paid', coalesce((
      select jsonb_agg(jsonb_build_object('player', q.account, 'act', q.act, 'weight', q.weight, 'shares', q.shares, 'floored', q.floored) order by q.account, q.act)
      from (select p.* from paid_votes p join reacted r on r.act = p.act
            union all select p.* from (select s.id from sparks s where s.id not in (select act from reacted)) s cross join lateral (select p.* from paid_votes p where p.act = s.id offset 0) p) q), '[]'),
    -- What the settlements that ended by the window's start tallied on each spark (0398), by reason, nonzero only: the class is handed it as `paid` (engine/rules/settle.ts, SparkedDebate). One probe of tallied_lines by `act` for each spark.
    'tallied', coalesce((
      select jsonb_agg(jsonb_build_object('act', t.act, 'reason', t.reason, 'amount', t.amount) order by t.act, t.reason)
      from sparks s cross join lateral (
        select l.act, l.reason, sum(l.amount)::integer as amount from tallied_lines l join settlements st on st.id = l.settlement
        where l.act = s.id and st.ends_at <= window_start group by l.act, l.reason having sum(l.amount) <> 0 offset 0) t), '[]'),
    -- The spans before this window that no window settled (0524, issue #2330): before the first, and between two seasons. A vote part of which missed its Act's mask is read from its own reactions, and these say which of them were ever settled.
    'unsettled', coalesce((
      select jsonb_agg(jsonb_build_object('from', round(extract(epoch from g.since) * 1000)::bigint, 'to', round(extract(epoch from g.next) * 1000)::bigint) order by g.next)
      from (select lag(e.ends_at) over (order by e.starts_at) as since, e.starts_at as next
            from (select st.starts_at, st.ends_at from settlements st where st.ends_at <= window_start union all select window_start, null) e) g
      where g.since is null or g.since < g.next), '[]'))
$function$
;

CREATE OR REPLACE FUNCTION public.estimate_input(account uuid, until timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  salt text := gen_random_uuid()::text;
  window_start timestamptz := coalesce((select max(ends_at) from settlements), (select min(starts_at) from seasons));
  season_end timestamptz;
  window_end timestamptz;
  you text := md5(salt || 'you');
begin
  -- The window the next settlement reads begins where next_settlement_window (0004) begins it: at
  -- the last settled end, or, where no season holds that instant (a gap between seasons), at the
  -- next season's start; and it never runs past its season's end.
  if window_start is not null and not exists (select 1 from seasons where starts_at <= window_start and (ends_at is null or ends_at > window_start)) then
    window_start := (select min(starts_at) from seasons where starts_at > window_start);
  end if;
  if window_start is null then return null; end if;
  select coalesce(s.ends_at, nullif(greatest(s.starts_at + span_interval(setting('seasonLength')), window_start), window_start)) into season_end
  from seasons s where s.starts_at <= window_start and (s.ends_at is null or s.ends_at > window_start);
  window_end := least(until, coalesce(season_end, 'infinity'));
  if window_start >= window_end then return null; end if;
  return (
  with recursive
  -- The plays an admin ended before the window's end (Task 3): out of this window, with the votes on them. `<` as every other bound
  -- here is, so a card_end written at the instant window_end is after the window, as a vote written then is.
  ended as (select e.target_act_id as id from acts e where e.kind = 'card_end' and e.created_at < window_end),
  -- The caller's own stretches of every mask they have held, in the whole milliseconds the input sends (0524): all this reads of who held what. Whoever else held a mask, and how many did, is never read.
  held as (
    select h."character", h.from_at, round(extract(epoch from h.from_at) * 1000) as from_ms, case when h.until < window_end then round(extract(epoch from h.until) * 1000) end as until_ms
    from stretches_of(account) h where h.from_at < window_end),
  -- The masks whose Aura is the caller's: those they held at the last instant before the window's end, as the settlement pays.
  mine as (select h."character" as id from held h where h.until_ms is null),
  -- The live Earn plays on the caller's characters and posts, played before the window and still up in it (settlement_input's earn_up, for what the caller's earnings can carry): another player's play on
  -- the caller's post is a public Act and counts as one of the caller's own.
  earn_up as (
    select k.id, case when coalesce(k.payload ->> 'reach', 'post') = 'post' then k.target_act_id end as post
    from acts k join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.gimmick ->> 'kind' in ('earn', 'cushion')
      and k.created_at < window_end and k.created_at >= window_start - (select max(e.lasts) from card_kinds e where e.gimmick ->> 'kind' in ('earn', 'cushion'))
      and coalesce(k.payload ->> 'reach', 'post') in ('post', 'character') and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)
      and case when coalesce(k.payload ->> 'reach', 'post') = 'character' then (k.payload ->> 'character')::uuid in (select id from mine)
               else exists (select 1 from acts p join mine m on m.id = p.character where p.id = k.target_act_id) end),
  win_acts as (select a.* from acts a join mine m on m.id = a.character where a.created_at >= window_start and a.created_at < window_end and a.kind <> 'donation' and a.kind not in ('poll', 'ballot', 'poll_close', 'give_up', 'reclaim')
               and a.id not in (select id from ended)),
  -- (Task 5) The caller's skim plays made before the window and still up in it, by acts_card_plays (the caller's own plays), with their posts: the posts' reactions are read, as settlement_input reads them.
  skim_up as (
    select k.id, k.target_act_id as post
    from acts k join mine m on m.id = k.character join card_kinds ck on ck.key = k.payload ->> 'card'
    where k.kind = 'card' and ck.skim is not null and k.target_act_id is not null
      and k.created_at < window_start and k.created_at >= window_start - (select max(s.lasts) from card_kinds s where s.skim is not null)
      and coalesce(k.payload ->> 'reach', 'post') = 'post' and not (k.payload ? 'caught')
      and (k.payload ->> 'ends')::timestamptz > window_start and k.id not in (select id from ended)),
  -- The caller's live ride gimmick plays (a Toll on a post of the caller's player's), and the casts one covers on its post that a reaction reached in the window (reactions_window, one probe each); and the caller's ride springs
  -- whose cast a reaction reached in the window (one probe each). Only the caller's own plays lead: a bystander has none, so none of this is in a bystander's input.
  my_gimmicks as (
    select g.id, g.target_act_id as post, g.created_at, (g.payload ->> 'ends')::timestamptz as ends
    from acts g join mine m on m.id = g.character join card_kinds ck on ck.key = g.payload ->> 'card' and ck.gimmick ->> 'kind' = 'ride'
    where g.kind = 'card' and g.target_act_id is not null and coalesce(g.payload ->> 'reach', 'post') = 'post' and not (g.payload ? 'caught')
      and g.created_at < window_end and g.created_at >= window_start - (select max(r.lasts) from card_kinds r where r.gimmick ->> 'kind' = 'ride')
      and (g.payload ->> 'ends')::timestamptz > window_start and g.id not in (select id from ended)),
  rode as (
    select s.id as spring, (s.payload ->> 'by')::uuid as by_cast
    from acts s join mine m on m.id = s.character
    where s.kind = 'spring' and s.payload ->> 'did' = 'rode' and s.id not in (select id from ended)
      and exists (select 1 from reactions r where r.act = (s.payload ->> 'by')::uuid and r.created_at >= window_start and r.created_at < window_end)),
  ride_casts as (
    select c.id from my_gimmicks g join acts c on c.target_act_id = g.post and c.kind = 'card' and coalesce(c.payload ->> 'reach', 'post') = 'post'
    where c.id <> g.id and c.created_at >= g.created_at and c.created_at < g.ends and c.created_at < window_end and c.id not in (select id from ended)
      and exists (select 1 from reactions r where r.act = c.id and r.created_at >= window_start and r.created_at < window_end)
    union select by_cast from rode),
  -- The caller's Acts reacted to in the window, whenever written: each of the caller's Acts, then
  -- its reactions through the index that leads with the Act, never the whole window's reactions.
  mine_reacted as (select distinct a.id as act from acts a join mine m on m.id = a.character
                   where exists (select 1 from reactions r where r.act = a.id and r.created_at >= window_start and r.created_at < window_end)),
  -- The Acts the caller reacted to in the window, through reactions_reactor.
  reacted_by_me as (select distinct r.act from reactions r where r.reactor_account = account and r.created_at >= window_start and r.created_at < window_end),
  -- ---- The caller's debates (0390) ----
  cutoff as (select window_start - make_interval(days => (setting('debateDays') #>> '{}')::integer) as at),
  -- The caller's own posts made no earlier than the cutoff, through acts_character: the only Acts a walk starts from. A bystander's posts lead nothing about anyone else's debate.
  my_posts as (select a.id, a.created_at as at, a.character, a.kind, a.thread from acts a join mine m on m.id = a.character
               where a.kind = 'post' and a.created_at >= (select at from cutoff) and a.created_at < window_end and a.id not in (select id from ended)),
  -- The caller's own paid sparks (0398), of any age: a post of the caller's with a nonzero tallied sum for some reason (the settlements that ended by the window's start, by the `act` index) that a reaction reached in the window.
  -- Another player's post is never read here, so a bystander has none, and the amounts are the caller's own.
  old_paid as (
    select a.id, a.created_at as at, a.character, a.kind, a.thread from acts a join mine m on m.id = a.character join mine_reacted r on r.act = a.id
    where a.kind = 'post' and a.created_at < window_end and a.id not in (select id from ended)
      and exists (select 1 from tallied_lines l join settlements st on st.id = l.settlement where l.act = a.id and st.ends_at <= window_start group by l.reason having sum(l.amount) <> 0)),
  -- Walk down from the caller's posts (settlement_input's `down`) to find which have a member in the window. Another player's Acts, and the caller's own spun threads' (the same player), only; a staff Act is no member.
  -- A spin is the caller's own where they held the spinning mask then, and the post's mask when it was made or then (0524). One by whoever held the post's mask before them is counted as anyone's: the caller is never told who that was.
  down1 as (
    select p.id, p.at from my_posts p
    union
    select a.id, a.created_at from down1 d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  spun1 as (
    select sp.id, sp.created_at as at, sp.thread, s.id as spark
    from my_posts s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at
        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
        and not (held_by(sp.character, account, sp.created_at) and (held_by(s.character, account, s.at) or held_by(s.character, account, sp.created_at)))
      offset 0) sp),
  spun_in1 as (
    select p.id, p.created_at as at, sp.spark from spun1 sp cross join lateral (
      select p.id, p.created_at from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  -- Walk up from each member in the window, through quote_refs, to ancestors made no earlier than the cutoff (and earlier than what quotes them): the caller's posts among them have a member in the window.
  up1 as (
    select d.id, d.at from down1 d where d.at >= window_start
    union
    select b.id, b.created_at from up1 u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at >= (select at from cutoff) and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- Each is a join, so none is a subplan read once for every post of the caller's: a post with a member in the window by a quote (up1) or by a spun thread, and a post of the caller's a reaction reached in the window while it has
  -- a debate by the window's end (a quote or another player's spin made before it), as settlement_input reads a spark whose vote moved.
  sparks as (
    select p.id, p.at, p.character, p.thread from (select * from my_posts union select * from old_paid) p join (
      select id from up1
      union select spark from spun_in1 where at >= window_start
      union select spark from spun1 where at >= window_start
      union select id from old_paid
      union select p.id from my_posts p join mine_reacted r on r.act = p.id
        where exists (select 1 from quote_refs q cross join lateral (select * from acts where id = q.act offset 0) a where q.quoted = p.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (p.at, p.id)
                        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended))
           or exists (select 1 from acts sp where sp.target_act_id = p.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= p.at
                        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
                        and not (held_by(sp.character, account, sp.created_at) and (held_by(p.character, account, p.at) or held_by(p.character, account, sp.created_at))))
    ) k on k.id = p.id),
  -- Walk up from every spark of the caller's (as settlement_input's `ancestry`, which holds each ancestor however old since 0398), by whatever branch reached it: a spark reached through a spun thread or a reaction has no ancestor in `up1`, and the engine reads inOwnDebate from
  -- the edges above a spark. Another player's post it quotes is a public Act, keyed under the salt like any other; a bystander has no spark, so none of this is in a bystander's input.
  ancestry as (
    select s.id, s.at from sparks s
    union
    select b.id, b.created_at from ancestry u cross join lateral (
      select b.id, b.created_at from quote_refs r cross join lateral (select * from acts where id = r.quoted offset 0) b
      where r.act = u.id and b.kind in ('post', 'spin') and b.created_at < window_end and (b.created_at, b.id) < (u.at, u.id)
        and b.character is not null and not is_staff_side(b.character, b.kind, b.target_act_id) and b.id not in (select id from ended)
      offset 0) b),
  -- The origin a spark's thread was spun from and the spin that made it (settlement_input's `origin_reads`, 0398): public Acts, keyed under the salt like any other, for the caller's sparks alone and only where the origin is by the spark's own mask, or by the caller's hand as the spark is (the one case inOwnDebate asks about), so a post of the caller's in a thread spun from another player's brings none of that player's debate.
  origin_reads as (
    select sp.id, sp.created_at as at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and (oa.character = s.character or held_by(s.character, account, s.at) and (held_by(oa.character, account, oa.created_at) or held_by(oa.character, account, s.at)))) offset 0) t
    cross join lateral (select sp.id, sp.created_at from acts sp where sp.thread = s.thread and sp.kind = 'spin' and sp.target_act_id = t.o and sp.created_at < window_end
                          and sp.character is not null and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended) offset 0) sp
    union
    select o.id, o.created_at from sparks s
    cross join lateral (select t.origin_act_id as o from threads t where t.id = s.thread and t.origin_act_id is not null and exists (select 1 from acts oa where oa.id = t.origin_act_id and (oa.character = s.character or held_by(s.character, account, s.at) and (held_by(oa.character, account, oa.created_at) or held_by(oa.character, account, s.at)))) offset 0) t
    cross join lateral (select o.id, o.created_at from acts o where o.id = t.o and o.kind in ('post', 'spin') and o.created_at < window_end
                          and o.character is not null and not is_staff_side(o.character, o.kind, o.target_act_id) and o.id not in (select id from ended) offset 0) o),
  -- The members of the sparks alone: walk down again from them, so the input holds nothing of the caller's posts that have no member in the window.
  down as (
    select s.id, s.at from sparks s
    union
    select a.id, a.created_at from down d cross join lateral (
      select a.id, a.created_at from quote_refs r cross join lateral (select * from acts where id = r.act offset 0) a
      where r.quoted = d.id and a.kind in ('post', 'spin') and a.created_at < window_end and (a.created_at, a.id) > (d.at, d.id)
        and a.character is not null and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)
      offset 0) a),
  spun_spins as (
    select sp.id, sp.created_at as at, sp.thread
    from sparks s cross join lateral (
      select sp.id, sp.created_at, sp.thread from acts sp
      where sp.target_act_id = s.id and sp.kind = 'spin' and sp.created_at < window_end and sp.created_at >= s.at
        and not is_staff_side(sp.character, sp.kind, sp.target_act_id) and sp.id not in (select id from ended)
        and not (held_by(sp.character, account, sp.created_at) and (held_by(s.character, account, s.at) or held_by(s.character, account, sp.created_at)))
      offset 0) sp),
  spun_posts as (
    select p.id from spun_spins sp cross join lateral (
      select p.id from acts p where p.thread = sp.thread and p.kind = 'post' and p.created_at < window_end and p.created_at >= sp.at
        and p.character is not null and not is_staff_side(p.character, p.kind, p.target_act_id) and p.id not in (select id from ended)
      offset 0) p),
  members as (select id from down union select id from spun_spins union select id from spun_posts),
  -- Each cushion play on a spark of the caller's, or on its character, that ended after the spark was made (settlement_input's `cushion_plays`); another player's play on the caller's post is public, as an earn's is.
  cushion_plays as (
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.target_act_id = s.id and k.kind = 'card' and coalesce(k.payload ->> 'reach', 'post') = 'post'
        and k.created_at < window_end and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k
    union
    select k.id from sparks s cross join lateral (
      select k.id from acts k join card_kinds ck on ck.key = k.payload ->> 'card' and ck.gimmick ->> 'kind' = 'cushion'
      where k.kind = 'card' and k.payload ->> 'reach' = 'character' and k.payload ->> 'character' = s.character::text
        and k.created_at < window_end and k.created_at >= s.at - (select max(c.lasts) from card_kinds c where c.gimmick ->> 'kind' = 'cushion')
        and not (k.payload ? 'caught') and (k.payload ->> 'ends')::timestamptz > s.at and k.id not in (select id from ended)
      offset 0) k),
  targets as (select target_act_id as id from win_acts where kind in ('card', 'spin', 'spring') and target_act_id is not null and coalesce(payload ->> 'reach', 'post') = 'post'),
  -- The casts the caller's window springs caught (settlement_input's `scored`, 0378): a spring is scored against the cast it caught, so the cast's reactions are read. They go through `all_reactions`, `keyed` and
  -- `totals_withheld` as every other does, and nothing here is keyed by who owns the cast or its reactors.
  spring_by as (select (payload ->> 'by')::uuid as id from win_acts where kind = 'spring' and payload ->> 'by' is not null),
  -- Every card of the caller's on a post the caller's window cards point at: a vote counts for the earliest.
  my_cards_there as (select a.id from acts a join mine m on m.id = a.character join targets t on t.id = a.target_act_id where a.kind in ('card', 'spring') and a.created_at < window_end and coalesce(a.payload ->> 'reach', 'post') = 'post'),
  -- Cards others played on the caller's posts in the window.
  landed as (select a.id from acts p join mine m on m.id = p.character join acts a on a.target_act_id = p.id
             where a.kind = 'card' and a.created_at >= window_start and a.created_at < window_end and coalesce(a.payload ->> 'reach', 'post') = 'post'),
  -- The caller's spun threads active in the window: the spin, and each character's first post.
  spun as (select distinct s.thread as id from acts s join mine m on m.id = s.character
           where s.kind = 'spin' and exists (select 1 from acts x where x.thread = s.thread and x.created_at >= window_start and x.created_at < window_end)),
  spins as (select a.id from acts a join spun t on t.id = a.thread where a.kind = 'spin'),
  first_posts as (
    select f.id from spun t
    cross join lateral (select distinct a.character from acts a where a.thread = t.id and a.kind = 'post' and a.created_at < window_end) w
    cross join lateral (select a.id from acts a where a.thread = t.id and a.character = w.character and a.kind = 'post' and a.created_at < window_end
                        order by a.created_at, a.id limit 1) f
  ),
  -- The Acts whose reactions are read.
  voted as (select id from win_acts union select act from mine_reacted union select act from reacted_by_me union select id from targets
            union select post from skim_up union select id from ride_casts union select id from spring_by
            -- The caller's own sparks (0390): their posts, whose reactions the caller's log already shows. Their members are never voted, so no reaction on one is read.
            union select id from sparks),
  touched as (
    select id from voted union select id from my_cards_there union select id from landed union select id from spins
    union select id from earn_up union select post from earn_up where post is not null
    union select target_act_id from acts a join spins s on s.id = a.id where a.target_act_id is not null
    union select id from first_posts
    union select id from skim_up union select id from my_gimmicks union select spring from rode
    union select id from ancestry union select id from members union select id from cushion_plays union select id from origin_reads
    -- The post each card, spin or spring among the voted Acts points at (Task 1, #137): a card the caller only reacted to is
    -- judged against its post, and a spin the caller only reacted to is read with its origin (settle.ts reads every spin's), as
    -- settlement_input reads every window play's target.
    union select a.target_act_id from acts a join voted v on v.id = a.id
          where a.kind in ('card', 'spin', 'spring') and a.target_act_id is not null and coalesce(a.payload ->> 'reach', 'post') = 'post'
  ),
  -- As settlement_input (0004, as 0043 changed it): a staff character's Acts, and a card on one, are named and pay nobody.
  all_acts as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a where a.created_at < window_end and a.character is not null and a.kind <> 'donation'
               and not is_staff_side(a.character, a.kind, a.target_act_id) and a.id not in (select id from ended)),
  -- A staff post a window's card of the caller's landed on, as settlement_input names it (0054).
  unscored as (select a.* from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a join characters c on c.id = a.character
               where c.staff is not null and a.id in (select k.target_act_id from all_acts k where k.kind = 'card' and k.created_at >= window_start and coalesce(k.payload ->> 'reach', 'post') = 'post')),
  system_acts as (select a.id from touched t cross join lateral (select a.* from acts a where a.id = t.id offset 0) a
                  where (a.character is null or is_staff_side(a.character, a.kind, a.target_act_id)) and a.id not in (select id from unscored)),
  -- Every reaction on an Act voted on, up to now, but the caller's own to a character they held when the Act was made or when they reacted (0524),
  -- and none on The System's own Acts: the tally every player reacts to would hand each caller who
  -- reacted to it every other player's reaction.
  --
  -- The settlement never pays a player's reactions to their own characters, and until 0073 this read
  -- left them out too, which made a live line computed from who reacted: a fire landing on Bob's post
  -- under Ann's card with no lift line told Ann it came from one of Bob's masks. The live estimate is not
  -- The System's scoring (CLAUDE.md, "A response never proves a private fact": "The live estimate is not
  -- that exception: it leaves out only the caller's own reactions, counts every other as anyone's, and
  -- the settlement is exact"). So ownership is read here only to tell the caller's own from the rest:
  -- the caller knows their own, and every other reaction, the author's own player's included, is
  -- counted under `keyed`'s per-mask keys, which the engine cannot tie to an author. The estimate can then
  -- say more than the settlement pays, as it says "up to"; the settled log is exact.
  reached as materialized (
    select r.* from voted v cross join lateral (select r.* from reactions r where r.act = v.id and r.created_at < window_end offset 0) r
    join acts a on a.id = r.act and a.character is not null
    where r.created_at < window_end and not (r.reactor_account = account and (held_by(a.character, account, a.created_at) or held_by(a.character, account, r.created_at))) and r.act not in (select id from ended) and a.kind <> 'donation'
      and (not is_staff_side(a.character, a.kind, a.target_act_id) or a.id in (select id from unscored))
  ),
  -- Asked once per Act (0540, #2457), and only of an Act with a reaction that is not the caller's own. Both are materialized: a filter pushed below the distinct would ask once per reaction again.
  others_reached as materialized (select distinct r.act from reached r where r.reactor_account <> account),
  withheld as materialized (select o.act from others_reached o where totals_withheld(o.act, account)),
  all_reactions as (
    select r.* from reached r where not (r.reactor_account <> account and r.act in (select w.act from withheld w))
  ),
  -- Each reaction's voter and mask as the engine reads them: the caller's own, as the caller's;
  -- any other's, under keys made up for this request. The caller's own is one they left while they held the mask, by the stretches the engine is sent (0524).
  keyed as (
    select r.id, r.act, r.kind, r.created_at,
      case when o.own then you else md5(salt || 'reactor' || r.reactor_character) end as player,
      case when o.own then r.reactor_character::text else md5(salt || 'mask' || r.reactor_character) end as character
    from all_reactions r
    cross join lateral (select r.reactor_account = account and exists (select 1 from held h where h."character" = r.reactor_character
      and round(extract(epoch from r.created_at) * 1000) >= h.from_ms and (round(extract(epoch from r.created_at) * 1000) < h.until_ms or h.until_ms is null)) as own) o
  ),
  -- Every other character named: another's, and one the caller held and holds no more, whose player is a key as any other's is.
  others as (
    select distinct a.character::text as id, md5(salt || 'author' || a.character) as player from all_acts a where a.character not in (select id from mine)
    union select k.character, md5(salt || 'author' || k.character) from keyed k where k.player = you and k.character not in (select m.id::text from mine m)
    union select distinct k.character, k.player from keyed k where k.player <> you
  ),
  -- `before` for a mask the caller has held and lost, or came to hold (0524), made of the caller's own stretches alone: the caller for each of theirs, and for the time before each a key of that mask's and that stretch's own. So no key is ever
  -- behind two masks, and neither who held a mask, nor how many did, nor that any of them held another, is in it.
  befores as (
    select b."character"::text as id, jsonb_agg(jsonb_build_object('player', b.player, 'until', b.until_ms::bigint) order by b.from_at, b.nth) as before
    from (select h."character", h.from_at, 1 as nth, md5(salt || 'holder' || h."character" || h.from_at) as player, h.from_ms as until_ms from held h where isfinite(h.from_at)
          union all select h."character", h.from_at, 2, you, h.until_ms from held h where h.until_ms is not null) b
    group by b."character"),
  -- When each of the caller's masks was in the Pound (settlement_input's `aways`). Another's is left out: it changes nothing of the caller's.
  aways as (
    select s."character", jsonb_agg(jsonb_build_object('from', round(extract(epoch from s.at) * 1000)::bigint, 'to', round(extract(epoch from l.at) * 1000)::bigint) order by s.at) as away
    from mine m join pound_stays s on s."character" = m.id left join pound_leaves l on l.stay = s.id and l.at < window_end
    where s.at < window_end group by s."character")
  select jsonb_build_object(
    'player', you,
    -- The window's start exactly, as the settlement that opened it ended: `from` is whole
    -- milliseconds, which can fall short of it. The estimate keeps its answer with this one.
    'windowStart', window_start,
    -- The classes the caller's own characters are scored as for this window (scored_as_plays), beside the window's start: the estimate can say it.
    'scoredAs', coalesce((select jsonb_agg(jsonb_build_object('character', s.character, 'class', s.class_key, 'play', s.play) order by s.character)
                          from scored_as_plays(window_start, window_end) s join mine m on m.id = s.character), '[]'),
    'window', jsonb_build_object('id', 'estimate',
      'from', (extract(epoch from window_start) * 1000)::bigint, 'to', (extract(epoch from window_end) * 1000)::bigint),
    'characters', coalesce((
      select jsonb_agg(x order by x ->> 'id') from (
        select jsonb_build_object('id', c.id, 'player', you, 'classes', coalesce((
          select jsonb_agg(jsonb_build_object('class', h.class_key, 'from', (extract(epoch from h.started_at) * 1000)::bigint) order by h.started_at)
          from class_history h where h.character = c.id and h.started_at < window_end), '[]'),
          'reveals', coalesce((select jsonb_agg((extract(epoch from u.at) * 1000)::bigint order by u.at, u.act)
            from class_reveals u where u.character = c.id and u.at < window_end), '[]'))
          || case when b.before is null then '{}'::jsonb else jsonb_build_object('before', b.before) end
          || case when w.away is null then '{}'::jsonb else jsonb_build_object('away', w.away) end as x
        from characters c join mine m on m.id = c.id left join befores b on b.id = c.id::text left join aways w on w."character" = c.id
        union all
        select jsonb_build_object('id', o.id, 'player', o.player, 'classes', '[]'::jsonb, 'reveals', '[]'::jsonb)
          || case when b.before is null then '{}'::jsonb else jsonb_build_object('before', b.before) end
        from others o left join befores b on b.id = o.id
      ) cs), '[]'),
    'acts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', a.id, 'character', a.character, 'kind', a.kind,
        'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread,
        'target', case when coalesce(a.payload ->> 'reach', 'post') = 'post' then a.target_act_id end,
        'reach', case when a.kind = 'card' then nullif(coalesce(a.payload ->> 'reach', 'post'), 'post') end,
        'card', case when a.kind in ('card', 'spring') then a.payload ->> 'card' end,
        'by', case when a.kind = 'spring' then a.payload ->> 'by' end,
        -- A caught play is never in effect (0370): its `ends`, where a row written before 0370 holds one, is not sent, so it boosts and skims nothing. A cut play's `ends` is the cut's time at the latest (card_cut_at), so it pays nothing from then on.
        'ends', case when a.kind = 'card' and not (a.payload ? 'caught') and (select ck.gimmick is not null or ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card')
                     then (extract(epoch from least((a.payload ->> 'ends')::timestamptz, card_cut_at(a.id))) * 1000)::bigint end,
        'quadrant', case when a.kind = 'card' and (select ck.skim is not null from card_kinds ck where ck.key = a.payload ->> 'card') then a.payload #>> '{config,quadrant}'
                         when a.kind = 'spring' then a.payload ->> 'quadrant' end,
        'on', case when a.kind = 'card' and a.payload ->> 'reach' = 'character' then a.payload ->> 'character' end)) order by a.created_at, a.id)
      from all_acts a), '[]'),
    'unscoredTargets', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'at', (extract(epoch from a.created_at) * 1000)::bigint, 'thread', a.thread, 'staff', true) order by a.created_at, a.id)
      from unscored a), '[]'),
    'reactions', coalesce((
      select jsonb_agg(jsonb_build_object('act', k.act, 'kind', k.kind, 'at', (extract(epoch from k.created_at) * 1000)::bigint,
        'player', k.player, 'character', k.character)
        || case when k.kind like 'x-%' then jsonb_build_object('quadrant', reaction_quadrant(k.act, k.kind)) else '{}'::jsonb end order by k.created_at, k.id)
      from keyed k), '[]'),
    'systemActs', coalesce((select jsonb_agg(id order by id) from system_acts), '[]'),
    -- Each quote with both ends among the caller's sparks and their members, so a bystander's input holds none (0390).
    'quotes', coalesce((
      select jsonb_agg(jsonb_build_object('act', r.act, 'quoted', r.quoted) order by r.act, r.quoted)
      from all_acts a cross join lateral (select r.act, r.quoted from quote_refs r where r.act = a.id offset 0) r join all_acts q on q.id = r.quoted
      where a.id in (select id from ancestry union select id from members) and q.id in (select id from ancestry union select id from members)), '[]'),
    -- What the settlements that ended by the window's start tallied on each of the caller's sparks (settlement_input's `tallied`, 0398): the caller's own sums alone, since a bystander has no spark.
    'tallied', coalesce((
      select jsonb_agg(jsonb_build_object('act', t.act, 'reason', t.reason, 'amount', t.amount) order by t.act, t.reason)
      from sparks s cross join lateral (
        select l.act, l.reason, sum(l.amount)::integer as amount from tallied_lines l join settlements st on st.id = l.settlement
        where l.act = s.id and st.ends_at <= window_start group by l.act, l.reason having sum(l.amount) <> 0 offset 0) t), '[]'))
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.roster_newcomers(in_end timestamp with time zone)
 RETURNS TABLE(who uuid, name text, act uuid, thread uuid, seq integer, at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with floor_at as (
    select coalesce(max(e.window_end), '-infinity'::timestamptz) as at from roster_entries e where e.window_end < in_end
  ),
  cand as (
    select a."character" as who from acts a, floor_at f where a.created_at > f.at and a.created_at <= in_end and a."character" is not null and a.kind not in ('give_up', 'reclaim')
    union
    select v.author from post_veils v, floor_at f where v.veil = 'author' and v.ends_at > f.at and v.ends_at <= in_end
    union
    select v.author from acts e join post_veils v on v.play = e.target_act_id, floor_at f
    where e.kind = 'card_end' and e.created_at > f.at and e.created_at <= in_end and v.veil = 'author'
    union
    select v.author from card_write_refunds r join post_veils v on v.play = r.play, floor_at f
    where r.at > f.at and r.at <= in_end and v.veil = 'author'
  ),
  posted as (
    select coalesce(max(e.window_end), '-infinity'::timestamptz) as at from roster_entries e where e.window_end < in_end and cardinality(e.acts) > 0
  ),
  held as (
    select d.character as who from roster_pending d, posted x where d.window_end > x.at and d.window_end < in_end
  ),
  both_ as (
    select c.who from cand c
    union
    select h.who from held h
  )
  select p.id, p.name, f.id, f.thread, f.seq, f.created_at
  from both_ c
  join characters_public p on p.id = c.who
  cross join lateral (
    select a.id, a.thread, a.seq, a.created_at from acts_public a
    where a."character" = p.id and a.created_at <= in_end and a.kind not in ('give_up', 'reclaim')
    order by a.created_at, a.id limit 1
  ) f
  where p.staff is null and not exists (select 1 from roster_seen r where r.character = p.id)
  order by p.id
$function$
;

CREATE OR REPLACE FUNCTION public.instance_thread_rows()
 RETURNS TABLE(id uuid, board uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select t.id, t.board from threads t
  where t.id = any (array(
    select case when s.value #>> '{}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (s.value #>> '{}')::uuid end
    from settings s where s.key in ('systemAnnouncements', 'updatesThread')
    union select x.turns_thread from seasons x where x.turns_thread is not null
    union select x.meetings_thread from seasons x where x.meetings_thread is not null
    union select x.banlist_thread from seasons x where x.banlist_thread is not null
    union select x.pound_thread from seasons x where x.pound_thread is not null))
$function$
;

-- What waiting() asks, written here rather than called, so that Postgres plans it with the box's own query and does not call a function for each character online.
create or replace view presence_listed as
 SELECT c.id,
    c.name,
    p.place_kind,
    p.place,
    p.board,
    p.place_since,
    p.online_since,
    p.seen_at,
    false AS staff
   FROM (presence p
     JOIN characters c ON ((c.id = p."character")))
  WHERE ((c.debuted_at IS NOT NULL) AND (c.retired_at IS NULL) AND (NOT (EXISTS ( SELECT 1
           FROM pound_stays s
          WHERE ((s."character" = c.id) AND (NOT (EXISTS ( SELECT 1
                   FROM pound_leaves l
                  WHERE (l.stay = s.id)))))))) AND (NOT (EXISTS ( SELECT 1
           FROM presence_hidden h
          WHERE (h."character" = p."character")))))
UNION ALL
 SELECT c.id,
    c.name,
    'thread'::text AS place_kind,
    a.thread AS place,
    t.board,
    a.last_at AS place_since,
    a.last_at AS online_since,
    a.last_at AS seen_at,
    true AS staff
   FROM ((characters c
     CROSS JOIN LATERAL ( SELECT x.thread,
            max(x.created_at) AS last_at
           FROM acts_public x
          WHERE ((x."character" = c.id) AND (x.kind = 'post'::text) AND (x.created_at >= (now() - COALESCE(span_interval(( SELECT s.value
                   FROM settings s
                  WHERE (s.key = 'presenceWindow'::text))), '00:00:00'::interval))))
          GROUP BY x.thread) a)
     JOIN threads t ON ((t.id = a.thread)))
  WHERE ((c.staff IS NOT NULL) AND (c.staff_kind <> ALL (ARRAY['developer'::text, 'anonymous'::text])) AND (c.debuted_at IS NOT NULL) AND (c.retired_at IS NULL));
