-- The `seen` Act and the pass (docs/plans/2026-12-29-summoned-staff-plan.md, Task 4). A persona may pass over a summons (a reply, a quote or a tag that waits on it): a `seen` Act on the post says it was seen and will
-- not be answered. Never twice running for one character. Nothing calls pass_summons yet, so no `seen` exists (PR 7 lets a persona choose).
--
--   1. acts                    the kind `seen`: a persona's Act on a post or a spin's opening Act, in its thread, payload exactly {}, a target required (acts_check1, which does not list it), no place in the
--                              thread (seq null: acts_take_seq and acts_seq_check).
--   2. acts_well_formed        a `seen` is a persona's, written through write_staff_act, of a post whose author is not staff; nothing answers one. acts_quote_guard: nothing quotes one in its words.
--      react                   refuses one. spin_board: a spin of one finds no Act. write_staff_act takes it (the agency still writes only a placement).
--      quiet_kinds             holds it.
--   3. pool_attempts           the outcome `passed`, written by pass_summons alone: record_turn_attempt refuses it, so no summons ends in a pass with no `seen`.
--   4. summons_settled         one row for each summons a persona has answered or passed over, by the character that made it: the bound's read. Append-only, closed to every API role. Written by write_staff_turn
--                              and pass_summons. No backfill: only a pass makes anyone owed, and none exists before this file.
--   5. the waiting reads       a passed post waits on that persona no longer, as a refused one does not.
--   6. run_overtime            a summons the persona passed over gives its visit no overtime.
--   7. pass_summons            writes the pass, under write_staff_turn's lock and with its checks. It is no turn.
--   8. owed_answer             of some characters, the ones whose latest settled summons on a persona was a pass.
--   9. staff_day_record        a pass is no post: it is left out of the persona's day.
--      pool_turns_today        a pass is no turn. Its characters still count (turn_chars_since, pool_chars_today).
--
-- Every function replaced is copied whole from its latest definition (taken from a replayed database), with only the change named; their grants stay. A call in flight: the deployed functions call these with the
-- same arguments and find every field they read. Masks: owed_answer counts characters and reads no owner; a `seen` names the persona and the post, both public. Ways out: a pass is over once the persona answers
-- another summons by the character (owed_answer stops naming it), and a passed post simply waits on nobody: its author may post again. Cost at a busy instance's scale: owed_answer probes one index entry for
-- each author; the waiting reads leave a passed tag out by its own key, in an index of the passes alone, before its Act is read; run_overtime probes acts_target once for each recent summons.


-- ---- 1. the kind ----

-- One statement, so that the table is read once for all three.
alter table public.acts drop constraint acts_kind_check, drop constraint acts_seq_check,
  add constraint acts_kind_check check (kind = any (array['post', 'spin', 'card', 'edit', 'tally', 'reveal', 'unmask', 'move', 'move_end', 'move_keep', 'set', 'spring', 'update', 'card_end', 'announce', 'describe', 'infraction', 'ban', 'visit', 'visit_join', 'visit_end', 'report', 'report_verdict', 'intercept', 'appeal', 'appeal_ruling', 'take_back', 'donation', 'draw', 'wash', 'poll', 'ballot', 'poll_close', 'open_gift', 'give_up', 'reclaim', 'placement', 'seen'])),
  add constraint acts_seq_check check (((kind = 'edit') = (seq is null)) or kind = any (array['card', 'set', 'spring', 'card_end', 'describe', 'infraction', 'ban', 'visit', 'visit_join', 'visit_end', 'report', 'report_verdict', 'intercept', 'appeal', 'appeal_ruling', 'take_back', 'donation', 'draw', 'wash', 'poll', 'ballot', 'poll_close', 'open_gift', 'seen'])),
  add constraint acts_seen_payload check (kind <> 'seen' or payload = '{}'::jsonb);


CREATE OR REPLACE FUNCTION public.acts_take_seq()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.kind in ('edit', 'card', 'set', 'spring', 'card_end', 'describe', 'infraction', 'ban', 'visit', 'visit_join', 'visit_end', 'report', 'report_verdict', 'intercept', 'appeal', 'appeal_ruling', 'take_back', 'donation', 'draw', 'wash', 'poll', 'ballot', 'poll_close', 'open_gift', 'seen') then
    new.seq := null;
  else
    -- On the right of an assignment a column is its old value: a post that takes a seq above 1 is a reply.
    update threads set next_seq = next_seq + 1, last_at = greatest(last_at, new.created_at),
                       replies = replies + case when new.kind = 'post' and next_seq > 1 then 1 else 0 end
     where id = new.thread returning next_seq - 1 into new.seq;
  end if;
  return new;
end $function$;


-- ---- 2. what may be done with one ----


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
    raise exception '%', waiting_refusal(new.character) using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- A placement is the agency's (0545): a staff character's, written through write_staff_act, of the give_up it rules on (checked below).
  if new.kind = 'placement' and not (coalesce(current_setting('kayfabb.staff_writer', true), '') = 'on'
                                     and exists (select 1 from characters c where c.id = new.character and c.staff is not null)) then
    raise exception 'a placement is a staff character''s Act' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  -- A `seen` is a persona's (0830), written through write_staff_act; what it is of is checked below.
  if new.kind = 'seen' and not (coalesce(current_setting('kayfabb.staff_writer', true), '') = 'on'
                                and exists (select 1 from characters c where c.id = new.character and c.staff_kind = 'persona')) then
    raise exception 'a seen mark is a persona''s Act' using hint = 'kayfabb.refusal', errcode = '42501';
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
  if new.kind = 'seen' and (not (t.kind = 'post' or t.kind = 'spin' and t.seq = 1) or t.thread <> new.thread or exists (select 1 from characters c where c.id = t.character and c.staff is not null)) then
    raise exception 'a seen mark is on a player''s post, in its thread' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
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
  if t.kind = 'seen' then
    raise exception 'a seen mark is not answered; answer the post' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  return new;
end $function$;


CREATE OR REPLACE FUNCTION public.react(target uuid, through uuid, reaction text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  caller uuid := auth.uid();
  cap integer := (setting('reactionCap'))::integer;
  target_kind text;
  own boolean;
  held text[];
  free_slot integer;
  local_play uuid;
begin
  if caller is null then raise exception 'sign in to react' using hint = 'kayfabb.refusal', errcode = '28000'; end if;
  perform played_by(through, caller);
  perform not_banned(through);
  if not exists (select 1 from reaction_kinds k where k.key = reaction) then
    -- Not one of the instance's: it may be one a card added to this post (its key starts with `x-`; one probe of post_reaction_kinds, found by its primary key).
    if reaction like 'x-%' then select p.play into local_play from post_reaction_kinds p where p.post = target and p.key = reaction; end if;
    if local_play is null then
      raise exception 'there is no reaction "%"', reaction using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
    if card_ended(local_play) then
      raise exception 'that reaction is no longer offered on this post' using hint = 'kayfabb.refusal', errcode = '22023';
    end if;
  end if;
  -- A retired instance kind keeps its reactions and tallies and is no longer given (a local `x-` kind is never in reaction_kinds).
  if exists (select 1 from reaction_kinds k where k.key = reaction and k.retired) then
    raise exception 'the reaction "%" is retired', reaction using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- The System's own Acts (a tally, the reveal) have no author, and no author's player to hold the
  -- caller apart from: they are reacted to like any Act, and pay nobody (settle.ts).
  select a.kind, coalesce(c.owner = caller, false) or held_by(a.character, caller, a.created_at) into target_kind, own
  from acts a left join characters c on c.id = a.character where a.id = target;
  if target_kind is null then
    raise exception 'there is no such Act' using hint = 'kayfabb.refusal', errcode = 'P0002';
  end if;
  if target_kind = 'edit' then raise exception 'an edit is not reacted to; react to the post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if target_kind = 'seen' then raise exception 'a seen mark is not reacted to; react to the post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if target_kind in ('poll', 'ballot', 'poll_close') then raise exception 'a poll is not reacted to; react to the post' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- A gift is no one's to react to (design, section 5): it earns nothing, and settlement and the estimate leave it out.
  if target_kind = 'donation' then raise exception 'a gift cannot be reacted to' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- The caller's own: a character they hold now, or held when the Act was made (0524). Both are the caller's own facts, so the refusal says nothing of who else has held it: a player
  -- who gave a character up may react to what its next player writes, and is refused only on what they wrote themselves.
  if own then
    raise exception 'your characters cannot react to each other' using hint = 'kayfabb.refusal', errcode = '42501';
  end if;

  -- One of this player's reactions to this Act at a time (0620), to the end of the transaction. The next statement reads what the one before it left.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.react.' || caller || '.' || target, 0));
  select coalesce(array_agg(r.kind order by r.slot), '{}') into held
  from reactions r where r.act = target and r.reactor_account = caller;
  -- The lowest free slot, so a slot given back (a reaction removed, later) is taken again rather
  -- than colliding for ever. The cap is held by the count above, so lowering reactionCap later
  -- leaves existing reactions as they are.
  select min(g) into free_slot from generate_series(1, cardinality(held) + 1) g
  where not exists (select 1 from reactions r where r.act = target and r.reactor_account = caller and r.slot = g);
  if reaction = any (held) then
    raise exception 'you have already left that reaction here' using hint = 'kayfabb.refusal', errcode = '23505';
  end if;
  if cardinality(held) >= cap then
    raise exception 'you have left % reactions here, the most there are', cap using hint = 'kayfabb.refusal', errcode = '23514';
  end if;

  begin
    insert into reactions (act, reactor_character, reactor_account, kind, slot)
    values (target, through, caller, reaction, free_slot);
  exception when unique_violation then
    -- Another reaction of this player's landed between the read above and this write. The lock leaves no way to it; the slot's unique key is what holds if one is ever found.
    raise exception 'you reacted here twice at once; try again' using hint = 'kayfabb.refusal', errcode = '40001';
  end;
  insert into reaction_tallies (act, kind, count) values (target, reaction, 1)
  on conflict (act, kind) do update set count = reaction_tallies.count + 1;
  -- A reaction springs nothing: who reacted is a private fact, so no card lands on or by it (face-down Moves, design section 2).

  return jsonb_build_object('act', target, 'thread', (select thread from acts where id = target),
    'tally', case when exists (select 1 from post_veils_live v where v.post = target and v.veil = 'totals') then null
                  else (select coalesce(jsonb_object_agg(t.kind, t.count order by t.kind), '{}') from reaction_tallies t where t.act = target) end);
end $function$;


CREATE OR REPLACE FUNCTION public.acts_quote_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  body text := new.payload ->> 'body';
  mine uuid[] := act_forged(new.payload);
  listed text[] := '{}';
  have text[];
  had text[];
  current_body text;
  current_forged uuid[];
  q text;
  stop record;
  quoted_seq integer;
begin
  if new.kind = 'post' and new.target_act_id is not null and new.target_act_id <> all (mine) then listed := array[new.target_act_id::text]; end if;
  if coalesce(body ~* '\[quote=', false) then
    select w.quotes into have from bbcode_walk(body, null, mine) w;
    listed := listed || coalesce(have, '{}');
  end if;
  -- A `seen` is not a post (0830): no words quote one. Its quote is always a forged one (it has no words), so the forged are asked too, before the walk's list leaves them behind. Each by its key, behind
  -- `offset 0`: on old statistics a plain read could start from every `seen` there is.
  if cardinality(mine) + cardinality(listed) > 0 and exists (
       select 1 from unnest(mine || array(select u.x::uuid from unnest(listed) u (x) where u.x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) w (id)
       cross join lateral (select a.kind from acts a where a.id = w.id offset 0) q where q.kind = 'seen') then
    raise exception 'a seen mark cannot be quoted; quote the post' using hint = 'kayfabb.refusal', errcode = '23514';
  end if;
  if cardinality(listed) = 0 then return new; end if;
  -- Each Act once, at the place it first appears.
  listed := array(select d.x from (select distinct on (u.x) u.x, u.o from unnest(listed) with ordinality u(x, o) order by u.x, u.o) d order by d.o);
  if new.kind = 'edit' then
    select p.current_payload ->> 'body', act_forged(p.current_payload) into current_body, current_forged from acts_public p where p.id = new.target_act_id;
    if coalesce(current_body ~* '\[quote=', false) then
      select w.quotes into had from bbcode_walk(current_body, null, current_forged) w;
      listed := array(select u.x from unnest(listed) with ordinality u(x, o) where u.x <> all (coalesce(had, '{}')) order by u.o);
    end if;
  end if;
  foreach q in array listed loop
    continue when q !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    select n.name, n.ends into stop from no_quote_on(q::uuid) n order by n.ends desc limit 1;
    if found then
      -- A staff post's target is not a quote unless its words quote it: a reply that quotes nothing breaks no rule. Read only here, where it would matter.
      continue when new.kind = 'post' and q = new.target_act_id::text and q <> all (coalesce(have, '{}'))
        and exists (select 1 from characters c where c.id = new.character and c.staff is not null);
      select a.seq into quoted_seq from acts a where a.id = q::uuid and a.thread = new.thread;
      raise exception '%', format('%s carries %s, so it cannot be quoted until %s; take that quote out and send again',
        case when quoted_seq is null then 'a post in another thread' else 'post ' || quoted_seq end, stop.name, refusal_time(stop.ends))
        using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
  end loop;
  return new;
end $function$;


CREATE OR REPLACE FUNCTION public.spin_board(origin uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when b.is_system then players_board() else b.id end
  from acts a join threads t on t.id = a.thread join boards b on b.id = t.board where a.id = spin_board.origin and a.kind not in ('edit', 'seen')
$function$;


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
  held text;
  stamped jsonb := payload;
  quotes uuid[] := '{}';
  locked uuid[];
  sprung jsonb := '{}';
  wrote_quotes boolean;
  tries integer := 0;
  hint text;
begin
  select c.id, c.staff_kind into who, whose from characters c where c.staff = staff_key;
  if whose = 'developer' then
    raise exception 'the developer speaks only through post_update, by an admin' using errcode = '42501';
  end if;
  -- The agency rules on a file and does nothing else: it posts nothing, so no turn, card or move is ever its.
  if whose = 'agency' and kind is distinct from 'placement' then
    raise exception 'the agency writes only a placement' using errcode = '42501';
  end if;
  if kind is null or kind not in ('post', 'spin', 'card', 'edit', 'move', 'move_keep', 'visit', 'visit_join', 'report_verdict', 'appeal_ruling', 'placement', 'seen') then
    raise exception 'a staff character posts, spins, plays a card, edits, moves, keeps a move, visits or gives a verdict, a ruling, a placement or a seen mark, not %', coalesce(kind, 'nothing') using errcode = '22023';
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
  -- A staff post in a thread its character is locked out of is refused, as a player's is (a spin, a card, an edit and the rest are not asked: a card goes through place_cast and place_set).
  if kind = 'post' and write_staff_act.thread is not null then perform not_locked_out(who, write_staff_act.thread); end if;
  -- The chatter run's words (the pool's marker) may tag characters: resolved before the post is written (0600).
  if kind = 'post' and payload ? 'pool' and jsonb_typeof(payload -> 'body') = 'string' then
    stamped := jsonb_set(stamped, '{body}', to_jsonb(resolve_tags(payload ->> 'body', who)));
  end if;
  -- A quote of a post under a live No quote comes out of a post's words (#488); the card may have landed while the model answered.
  wrote_quotes := post_kind(kind) and jsonb_typeof(stamped -> 'body') = 'string' and stamped ->> 'body' ~* '\[quote=';
  if wrote_quotes then stamped := jsonb_set(stamped, '{body}', to_jsonb(without_unquotable(stamped ->> 'body'))); end if;
  -- Springs come from the words' quotes, never the target. The verdict is not staged as a player's is: a staff Act is dated by the clock, so acts_forged_quotes would never match it. Judged at the clock's time too, as that trigger judges it.
  if post_kind(kind) and jsonb_typeof(stamped -> 'body') = 'string' and stamped ->> 'body' ~* '\[quote=' then
    quotes := post_quotes_of(stamped ->> 'body', null, quote_forged(stamped ->> 'body', clock_timestamp()), true);
  end if;
  -- The quoted posts' backs, the thread and the count rows, in the lock order, before the insert.
  if cardinality(quotes) > 0 then
    locked := lock_for_quotes(who, write_staff_act.thread, (select t.board from threads t where t.id = write_staff_act.thread), quotes);
  end if;
  -- Asked again after the waits above: a lockout may have landed on the character while they lasted.
  if wrote_quotes and kind = 'post' and write_staff_act.thread is not null then perform not_locked_out(who, write_staff_act.thread); end if;
  perform set_config('kayfabb.staff_writer', 'on', true);
  -- Every staff Act is stamped with the clock and not the transaction. A move must be: each landed move opens a thread of its own, so the seq that once ordered two moves of one tick (they shared a thread) no longer does,
  -- and two moveThreads of one thread landed in one tick must still read in the order they landed (thread_place takes the latest). The rest follow, so that the Acts of one transaction (a move, its end, the Boss's line
  -- that says it) are dated in the order they were written, and a line is never dated before the end it follows.
  -- A caller that computed a time from the clock (a visit's end, a window from its start) names that instant in kayfabb.staff_act_at, and the Act is dated by it, so that what it computed from and the Act agree to the microsecond.
  loop
    tries := tries + 1;
    begin
      insert into acts (character, kind, thread, target_act_id, payload, created_at) values (who, kind, write_staff_act.thread, target, stamped, coalesce(nullif(current_setting('kayfabb.staff_act_at', true), '')::timestamptz, clock_timestamp())) returning id into written;
      exit;
    exception when insufficient_privilege then
      -- A No quote that landed since the look (the header's race). Any other refusal, or one that three looks did not clear, stands.
      get stacked diagnostics hint = pg_exception_hint;
      if not wrote_quotes or hint is distinct from 'kayfabb.refusal' or tries >= 3 then raise; end if;
      stamped := jsonb_set(stamped, '{body}', to_jsonb(without_unquotable(stamped ->> 'body')));
    end;
  end loop;
  perform set_config('kayfabb.staff_writer', '', true);
  perform set_config('kayfabb.staff_act_at', '', true);
  if cardinality(quotes) > 0 then sprung := spring_quotes(written, locked); end if;
  if kind = 'post' and payload ? 'pool' then perform staff_post_alerts(written); end if;
  return act_projection(written) || sprung;
end $function$;


CREATE OR REPLACE FUNCTION public.quiet_kinds()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select array['announce', 'appeal', 'ballot', 'card', 'describe', 'donation', 'draw', 'edit', 'intercept', 'move_keep', 'poll', 'poll_close', 'post', 'report', 'report_verdict', 'reveal',
               'seen', 'set', 'spin', 'take_back', 'tally', 'update', 'visit', 'visit_end', 'visit_join', 'wash']
$function$;


-- ---- 3. the outcome `passed` ----

alter table public.pool_attempts drop constraint pool_attempts_outcome_check;
alter table public.pool_attempts add constraint pool_attempts_outcome_check check (outcome in ('refused', 'rejected', 'failed', 'passed'));


CREATE OR REPLACE FUNCTION public.record_turn_attempt(staff_key text, in_session bigint, in_thread uuid, answers uuid[], outcome text, paid boolean, in_chars integer)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  sess staff_sessions;
  wanted uuid[];
  made bigint;
begin
  select * into sess from staff_sessions s where s.id = in_session;
  if sess.id is null or sess.staff is distinct from staff_key then
    raise exception 'that session is not %''s', staff_key using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if coalesce(cardinality(answers), 0) = 0 or array_position(answers, null) is not null then
    raise exception 'an attempt names the replies it answers' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A pass is pass_summons's alone (0830): it writes the `seen` with the attempt.
  if record_turn_attempt.outcome = 'passed' then
    raise exception 'a pass is written by pass_summons' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  select array_agg(distinct x) into wanted from unnest(answers) x;
  if (select count(distinct w.act) from pool_waiting_in_thread(in_thread, array[staff_key], now() - coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
      where w.act = any (wanted)) is distinct from cardinality(wanted) then
    raise exception 'an attempt names the replies waiting on its own posts in its thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  insert into pool_attempts (day, staff, session, thread, outcome, paid, chars)
  values (sess.day, staff_key, in_session, in_thread, record_turn_attempt.outcome, record_turn_attempt.paid, in_chars) returning id into made;
  insert into pool_attempt_replies (attempt, reply) select made, x from unnest(wanted) x;
  return made;
end $function$;


-- ---- 4. summons_settled ----

create table public.summons_settled (
  act uuid not null references public.acts (id),
  staff text not null references public.characters (staff),
  author uuid not null references public.characters (id),
  -- The answering post, or the `seen`; `at` is its time, not now(): a turn that waited on the lock behind a pass started before the pass and is still later than it.
  by_act uuid not null references public.acts (id),
  passed boolean not null,
  at timestamptz not null,
  primary key (act, staff)
);
create index summons_settled_latest on public.summons_settled (staff, author, at desc, act desc);
-- The waiting reads ask of a tag only whether it was passed over: the passes alone, however many summonses were answered.
create unique index summons_settled_passed on public.summons_settled (act, staff) where passed;
alter table public.summons_settled enable row level security;
revoke all on public.summons_settled from public, anon, authenticated, service_role;
create trigger summons_settled_no_update before update or delete on public.summons_settled for each row execute function public.staff_rows_append_only();
create trigger summons_settled_no_truncate before truncate on public.summons_settled for each statement execute function public.staff_rows_append_only();
alter table public.summons_settled enable always trigger summons_settled_no_update;
alter table public.summons_settled enable always trigger summons_settled_no_truncate;


CREATE OR REPLACE FUNCTION public.write_staff_turn(staff_key text, in_session bigint, in_thread uuid, quoting uuid, answers uuid[], body text, in_chars integer, in_ruling jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  who uuid;
  sess staff_sessions;
  wanted uuid[];
  written jsonb;
  made bigint;
  out jsonb;
  ruled jsonb;
begin
  select c.id into who from characters c where c.staff = staff_key and c.staff_kind = 'persona';
  if who is null then raise exception 'there is no persona "%"', staff_key using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('kayfabb-staff-turn:' || staff_key, 0));
  select * into sess from staff_sessions s where s.id = in_session;
  if sess.id is null or sess.staff is distinct from staff_key then
    raise exception 'that session is not %''s', staff_key using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if not (sess.starts_at <= now() and now() < session_ends_at(sess.id)) then
    raise exception 'that session is not open now' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  select coalesce(array_agg(distinct x), '{}') into wanted from unnest(answers) x;
  if cardinality(wanted) = 0 or write_staff_turn.quoting is null or not (write_staff_turn.quoting = any (wanted)) then
    raise exception 'a turn quotes one of the replies it answers' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A persona answers a reply once; another persona it quotes may answer it too. Two guards: the persona's lock above serializes its turns, so the second of two racing turns finds the first's pool_answered rows here; and
  -- pool_answered's primary key (reply, staff) refuses a duplicate whatever got past this read, rolling the whole turn back.
  if exists (select 1 from pool_answered p where p.reply = any (wanted) and p.staff = staff_key) then
    raise exception 'a reply is answered once' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- Each answer is waiting now, by the very read that finds waiting replies (pool_waiting_in_thread): a public post by a character that is not staff, quoting a post of this persona in this thread, within the wait, not
  -- under an author veil, not in a thread the persona is locked out of. That read lists a reply once for each post of the persona it quotes.
  if (select count(distinct w.act) from pool_waiting_in_thread(in_thread, array[staff_key], now() - coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
      where w.act = any (wanted)) is distinct from cardinality(wanted) then
    raise exception 'a turn answers the replies waiting on its own posts in its thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform within('body', body, 'postMaxLength');
  written := write_staff_act(staff_key, 'post', in_thread, write_staff_turn.quoting, jsonb_build_object('body', resolve_tags(body, who)));
  perform staff_post_alerts((written ->> 'id')::uuid, answers);
  insert into pool_turns (day, staff, session, thread, post_act, quoting, chars)
  values (sess.day, staff_key, in_session, in_thread, (written ->> 'id')::uuid, write_staff_turn.quoting, in_chars) returning id into made;
  insert into pool_answered (reply, turn) select x, made from unnest(wanted) x;
  insert into summons_settled (act, staff, author, by_act, passed, at)
  select a.id, staff_key, a.character, p.id, false, p.created_at from unnest(wanted) x join acts a on a.id = x cross join acts p where p.id = (written ->> 'id')::uuid;
  out := jsonb_build_object('turn', made, 'post', written);
  if in_ruling is not null and in_ruling <> 'null'::jsonb then
    begin
      ruled := rule_request(staff_key, (in_ruling ->> 'reply')::uuid, (written ->> 'id')::uuid, in_ruling ->> 'ruling', nullif(in_ruling -> 'move', 'null'::jsonb),
        (in_ruling ->> 'weekly_moves')::numeric, (in_ruling ->> 'bank_cap')::numeric);
      out := out || jsonb_build_object('ruling', ruled);
    exception when invalid_parameter_value or check_violation or invalid_text_representation then
      out := out || jsonb_build_object('refused', jsonb_build_object('code', sqlstate, 'message', sqlerrm));
    end;
  end if;
  return out;
end $function$;


-- ---- 5. the waiting reads ----
-- The three of 0810_summons.sql, copied whole: a post passed over waits on that persona no longer. A reply is left out by its attempt; a tag by its settled row, by the tag's own act, before its Act is read.


CREATE OR REPLACE FUNCTION public.pool_waiting_rows(staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'post'
      and p.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.created_at >= pool_waiting_rows.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_rows.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419); or one the persona passed over (pass_summons, 0830). A failed (transport or database) attempt
      -- leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected', 'passed')
                      group by ar.reply having bool_or(pa.outcome in ('refused', 'passed')) or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered or passed over is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_rows.since and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff)
            -- Passed over (0830): by the settled row's own key, planned as the test of pool_answered beside it is. The attempts' test below runs only on the tags read.
            and not exists (select 1 from summons_settled s where s.act = g.act and s.staff = c.staff and s.passed)
          order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_rows.staff_keys) and c.staff_kind = 'persona'
$function$;


CREATE OR REPLACE FUNCTION public.pool_waiting_in_thread(in_thread uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'post'
      and p.thread = pool_waiting_in_thread.in_thread
      and p.created_at >= pool_waiting_in_thread.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.thread = pool_waiting_in_thread.in_thread
      and p.created_at >= pool_waiting_in_thread.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_in_thread.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419); or one the persona passed over (pass_summons, 0830). A failed (transport or database) attempt
      -- leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected', 'passed')
                      group by ar.reply having bool_or(pa.outcome in ('refused', 'passed')) or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered or passed over is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g where g.tagged = c.id and g.at >= pool_waiting_in_thread.since and g.thread = pool_waiting_in_thread.in_thread and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff)
            -- Passed over (0830): by the settled row's own key, planned as the test of pool_answered beside it is. The attempts' test below runs only on the tags read.
            and not exists (select 1 from summons_settled s where s.act = g.act and s.staff = c.staff and s.passed)
          order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_thread.staff_keys) and c.staff_kind = 'persona'
$function$;


CREATE OR REPLACE FUNCTION public.pool_waiting_in_board(in_board uuid, staff_keys text[], since timestamp with time zone)
 RETURNS TABLE(staff text, thread uuid, act uuid, author uuid, at timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select p.id, p.thread from acts p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.character = c.id and p.kind = 'post'
      and p.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
    union all
    select p.id, p.thread from acts p
    join threads pt on pt.id = p.thread and pt.board = pool_waiting_in_board.in_board
    where p.character = c.id and p.kind = 'spin' and p.seq = 1
      and p.created_at >= pool_waiting_in_board.since - coalesce(((select g.value from settings g where g.key = 'pool') ->> 'priorityDays')::integer, 28) * interval '1 day'
  ) mine
  cross join lateral (
    -- Every filter that makes a reply waiting is inside, before the cap, so the cap is the newest 200 waiting replies to a post. q.at is the reply's own time: post_quotes_quoted_at bounds and orders the read.
    -- One row for each (persona's post, reply) pair, not made distinct: the presence box asks `exists` of this and must stop at the first row, which a distinct would not let it do.
    select x.id, x.thread, x.character, x.created_at from post_quotes q
    -- Behind `offset 0` the reply and its writer are each read by key: on stale statistics a plain join started from every post of the thread, or every player's character, and probed each.
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind from acts y join characters w on w.id = y.character and w.staff is null where y.id = q.act offset 0) x
    where q.quoted = mine.id and q.at >= pool_waiting_in_board.since and x.thread = mine.thread and x.kind = 'post'
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_answered a where a.reply = x.id and a.staff = c.staff)
      -- A reply a failed turn gave up on: refused once by the provider, or rejected twice (record_turn_attempt, 0419); or one the persona passed over (pass_summons, 0830). A failed (transport or database) attempt
      -- leaves it waiting.
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected', 'passed')
                      group by ar.reply having bool_or(pa.outcome in ('refused', 'passed')) or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      -- A thread that takes no post from the persona now is not listed: under a run each minute, an answer the write then refused would be paid for again and again.
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by q.at desc, q.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
    -- Public: the persona's post is not under a live author veil (a veiled reply was left out above, and is named nowhere).
    and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = mine.id)
  union all
  -- The tags (persona_tags): the same filters as the replies above, for the persona tagged whether or not it has posted in the thread. A post that also quotes it is listed by both, with the same values.
  select c.staff, r.thread, r.id, r.character, r.created_at
  from characters c
  cross join lateral (
    select x.id, x.thread, x.character, x.created_at
    -- The tags first, newest first off their index, behind `offset 0`: then each Act by its key, and only until the cap is full.
    -- A tag already answered or passed over is left out here, by the tag's own act, before its Act is read: a persona that has answered everything read every tag's Act to learn it.
    from (select g.act, g.at from persona_tags g join threads bt on bt.id = g.thread and bt.board = pool_waiting_in_board.in_board where g.tagged = c.id and g.at >= pool_waiting_in_board.since and not exists (select 1 from pool_answered a where a.reply = g.act and a.staff = c.staff)
            -- Passed over (0830): by the settled row's own key, planned as the test of pool_answered beside it is. The attempts' test below runs only on the tags read.
            and not exists (select 1 from summons_settled s where s.act = g.act and s.staff = c.staff and s.passed)
          order by g.at desc, g.act desc offset 0) g
    cross join lateral (select y.id, y.thread, y.character, y.created_at, y.kind, y.seq from acts y join characters w on w.id = y.character and w.staff is null where y.id = g.act offset 0) x
    where (x.kind = 'post' or x.kind = 'spin' and x.seq = 1)
      and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = x.id)
      and not exists (select 1 from pool_attempt_replies ar join pool_attempts pa on pa.id = ar.attempt where ar.reply = x.id and pa.staff = c.staff and pa.outcome in ('refused', 'rejected')
                      group by ar.reply having bool_or(pa.outcome = 'refused') or count(*) >= 2)
      and locked_out_until(c.id, x.thread) is null
      and (select th.board from threads th where th.id = x.thread) <> all (array(select b.id from boards_shut_to_staff b))
    order by g.at desc, g.act desc limit 200
  ) r
  where c.staff = any (pool_waiting_in_board.staff_keys) and c.staff_kind = 'persona'
$function$;


-- ---- 6. run_overtime ----


CREATE OR REPLACE FUNCTION public.run_overtime()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  extension constant interval := interval '10 minutes';
  recent constant interval := interval '10 minutes';
  late constant interval := interval '2 minutes';
  soon constant interval := interval '1 minute';
  turns jsonb;
  oldest timestamptz;
  v record;
begin
  select g.value -> 'turns', now() - coalesce((g.value -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour' - coalesce((g.value ->> 'priorityDays')::integer, 28) * interval '1 day'
    into turns, oldest from settings g where g.key = 'pool';
  if turns is null then return; end if;
  -- The visits about to end first, by a small read: with none, which is nearly every minute, the summonses are not looked for, nor that read planned.
  for v in
    select s.id, p.id as who, least(e.until + extension, s.ends_at + overtime_most()) as until
    from (select x.id from staff_sessions x where x.ends_at between now() - late and now() + soon
          union
          select o.session from staff_overtime o where o.until between now() - late and now() + soon) c
    cross join lateral (select y.id, y.staff, y.starts_at, y.ends_at from staff_sessions y where y.id = c.id offset 0) s
    join characters p on p.staff = s.staff and p.staff_kind = 'persona'
    -- The end as the rows have it, the next visit aside.
    cross join lateral (select coalesce((select max(x.until) from staff_overtime x where x.session = s.id), s.ends_at) as until) e
    where e.until between now() - late and now() + soon and s.starts_at <= now()
      and least(e.until + extension, s.ends_at + overtime_most()) > e.until
      -- A persona whose next visit is on by then is not leaving.
      and not exists (select 1 from staff_sessions n where n.staff = s.staff and n.starts_at >= s.ends_at and n.starts_at <= greatest(e.until, now()))
      and (select count(*) from pool_turns t where t.session = s.id) < (turns ->> 'perSession')::integer
  loop
    insert into staff_overtime (session, until)
    select v.id, v.until
    where exists (
      select 1 from (
        -- A reply or a quote: from the posts of the last minutes, what each quotes, then the quoted post by its key. Behind `offset 0` each step is read in that order whatever the statistics say.
        select r.id, r.thread, r.character
        from (select a.id, a.thread, a.character from acts a where a.kind = 'post' and a.created_at >= now() - recent offset 0) r
        cross join lateral (select q.quoted from post_quotes q where q.act = r.id offset 0) q
        cross join lateral (select m.id, m.thread, m.character, m.created_at from acts m where m.id = q.quoted offset 0) m
        -- As far back as the waiting reads look for a post of the persona: a reply under an older one is never answered, so it keeps nobody online.
        where m.character = v.who and m.thread = r.thread and m.created_at >= oldest
          and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = m.id)
        union all
        -- A tag, in a post or a spin's opening Act. The second bound, which keeps every row, is sessions_open's: under a plan made once for every call the tags are still read by their index.
        select y.id, y.thread, y.character
        from (select g.act from persona_tags g where g.tagged = v.who and g.at >= now() - recent and g.at < 'infinity' offset 0) g
        cross join lateral (select a.id, a.thread, a.character, a.kind, a.seq from acts a where a.id = g.act offset 0) y
        where y.kind = 'post' or y.kind = 'spin' and y.seq = 1
      ) h
      where exists (select 1 from characters w where w.id = h.character and w.staff is null)
        -- Passed over, it is no summons of this persona's any more (0830). The post's own `seen` Acts first, by acts_target and behind `offset 0`, whatever the statistics say.
        and not exists (select 1 from (select n.character from acts n where n.target_act_id = h.id and n.kind = 'seen' offset 0) s where s.character = v.who)
        and not exists (select 1 from post_veil_cover cv join post_veils_live vl on vl.play = cv.play and vl.veil = 'author' where cv.act = h.id)
        and (select count(*) from pool_turns t where t.session = v.id and t.thread = h.thread) < (turns ->> 'perThread')::integer
        and locked_out_until(v.who, h.thread) is null
        and (select th.board from threads th where th.id = h.thread) <> all (array(select b.id from boards_shut_to_staff b)))
    on conflict (session, until) do nothing;
  end loop;
end $function$;


-- ---- 7. pass_summons ----

create function public.pass_summons(staff_key text, in_session bigint, in_thread uuid, answers uuid[], in_chars integer) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  who uuid;
  sess staff_sessions;
  wanted uuid[];
  authors uuid[];
  stamp timestamptz;
  written jsonb;
  made bigint;
  one uuid;
  out jsonb := '[]'::jsonb;
begin
  select c.id into who from characters c where c.staff = staff_key and c.staff_kind = 'persona';
  if who is null then raise exception 'there is no persona "%"', staff_key using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- write_staff_turn's lock, so a pass and a turn of one persona go one at a time, and every check below reads what the one before it left.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb-staff-turn:' || staff_key, 0));
  select * into sess from staff_sessions s where s.id = in_session;
  if sess.id is null or sess.staff is distinct from staff_key then
    raise exception 'that session is not %''s', staff_key using hint = 'kayfabb.refusal', errcode = '42501';
  end if;
  if not (sess.starts_at <= now() and now() < session_ends_at(sess.id)) then
    raise exception 'that session is not open now' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  if coalesce(cardinality(answers), 0) = 0 or array_position(answers, null) is not null then
    raise exception 'a pass names the posts it passes over' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- Each once, at its first place.
  select array_agg(g.x order by g.first) into wanted from (select u.x, min(u.n) as first from unnest(answers) with ordinality u(x, n) group by u.x) g;
  if (select count(distinct w.act) from pool_waiting_in_thread(in_thread, array[staff_key], now() - coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
      where w.act = any (wanted)) is distinct from cardinality(wanted) then
    raise exception 'a pass is of the posts waiting on a persona in its thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  select array_agg(a.character) into authors from acts a where a.id = any (wanted);
  if cardinality(owed_answer(staff_key, authors)) > 0 then
    raise exception 'a persona does not pass over one character twice running' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- One instant for all of them; write_staff_act clears it after each.
  stamp := coalesce(nullif(current_setting('kayfabb.staff_act_at', true), '')::timestamptz, clock_timestamp());
  insert into pool_attempts (day, staff, session, thread, outcome, paid, chars) values (sess.day, staff_key, in_session, in_thread, 'passed', true, in_chars) returning id into made;
  foreach one in array wanted loop
    perform set_config('kayfabb.staff_act_at', stamp::text, true);
    written := write_staff_act(staff_key, 'seen', in_thread, one, '{}'::jsonb);
    out := out || jsonb_build_array(written);
    insert into pool_attempt_replies (attempt, reply) values (made, one);
    insert into summons_settled (act, staff, author, by_act, passed, at)
    select a.id, staff_key, a.character, (written ->> 'id')::uuid, true, stamp from acts a where a.id = one;
  end loop;
  return out;
end $$;
revoke all on function public.pass_summons(text, bigint, uuid, uuid[], integer) from public, anon, authenticated, service_role;
grant execute on function public.pass_summons(text, bigint, uuid, uuid[], integer) to service_role;

-- ---- 8. owed_answer ----

create function public.owed_answer(staff_key text, authors uuid[]) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(w.author order by w.author), '{}')
  from (select distinct u.author from unnest(owed_answer.authors) u (author) where u.author is not null) w
  -- One probe of summons_settled_latest for each author, however long the histories.
  cross join lateral (select s.passed from summons_settled s where s.staff = owed_answer.staff_key and s.author = w.author order by s.at desc, s.act desc limit 1) latest
  where latest.passed
$$;
revoke all on function public.owed_answer(text, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.owed_answer(text, uuid[]) to service_role;


-- ---- 9. a pass is no post and no turn ----


CREATE OR REPLACE FUNCTION public.staff_day_record(of_staff text, since timestamp with time zone, until timestamp with time zone, caps jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
 SET jit TO 'off'
AS $function$
declare
  chars integer := (setting('digestExcerptChars'))::integer;
  me uuid;
  tm integer; pm integer; rm integer;
  act_ids uuid[];
  acts_j jsonb; threads_j jsonb; top_rows jsonb; top_j jsonb;
  counts_j jsonb := '{"excitedPositive": 0, "excitedNegative": 0, "calmPositive": 0, "boredNegative": 0}'::jsonb;
  n_notes integer; n_answered integer;
begin
  if staff_day_record.since is null or staff_day_record.until is null or staff_day_record.until <= staff_day_record.since then
    raise exception 'a record covers a window that ends after it starts' using errcode = '22023';
  end if;
  if jsonb_typeof(staff_day_record.caps) is distinct from 'object'
     or not setting_whole(staff_day_record.caps -> 'threadsMost', 1) or not setting_whole(staff_day_record.caps -> 'postsMost', 1) or not setting_whole(staff_day_record.caps -> 'repliesMost', 1) then
    raise exception 'a record is capped by threadsMost, postsMost and repliesMost, each a whole number of at least 1' using errcode = '22023';
  end if;
  tm := (staff_day_record.caps ->> 'threadsMost')::integer; pm := (staff_day_record.caps ->> 'postsMost')::integer; rm := (staff_day_record.caps ->> 'repliesMost')::integer;
  select c.id into me from characters_public c where c.staff = staff_day_record.of_staff;
  if me is null then
    return jsonb_build_object('acts', '[]'::jsonb, 'threads', '[]'::jsonb, 'crowd', jsonb_build_object('counts', counts_j, 'top', '[]'::jsonb), 'wrote', 0, 'notes', 0, 'answered', 0);
  end if;

  -- Its Acts of the window the board shows, oldest first. A pass (`seen`, 0830) is no post and no doing of the persona's day.
  act_ids := coalesce(array(
    select a.id from acts a
    cross join lateral (select p.id from acts_public p where p.id = a.id and p.hidden is not true offset 0) v
    where a.character = me and a.kind not in ('edit', 'seen') and a.created_at >= staff_day_record.since and a.created_at < staff_day_record.until
    order by a.created_at, a.id), '{}'::uuid[]);
  acts_j := staff_act_shapes(act_ids, staff_day_record.until, rm);

  select count(*)::integer into n_notes from staff_notes n where n.staff = staff_day_record.of_staff and n.at >= staff_day_record.since and n.at < staff_day_record.until;

  -- The answers made in the window to any Act it ever wrote: posts by other characters after its first Act in their thread, or quoting one of its Acts, the board showing them.
  select count(*)::integer into n_answered from acts_public v
  where v.hidden is not true and v.id = any (coalesce(array(
    select p.id from (select m.thread, min(m.seq) as first from acts m where m.character = me and m.kind <> 'edit' and m.seq is not null group by m.thread) mt
    join acts p on p.thread = mt.thread and p.kind = 'post' and p.seq > mt.first and p.created_at >= staff_day_record.since and p.created_at < staff_day_record.until and p.character <> me
    union
    select p.id from acts m join quote_refs q on q.quoted = m.id join acts p on p.id = q.act
    where m.character = me and p.kind = 'post' and p.created_at >= staff_day_record.since and p.created_at < staff_day_record.until and p.character <> me), '{}'::uuid[]));

  -- The threads it acted in, the newest first, and in each the window's public posts and the most reacted of those by others.
  with
  mine as (
    select a.thread, max(a.created_at) as newest from acts a where a.id = any (act_ids) and a.thread is not null group by a.thread
  ),
  listed as (
    select m.thread, m.newest, l.title, l.board from mine m join thread_list l on l.id = m.thread order by m.newest desc, m.thread limit tm
  ),
  vis as (
    select l.thread, v.id, v.character as by_c, v.seq, v.created_at, staff_excerpt(v.current_payload, chars) as txt
    from listed l
    cross join lateral (select p.id from acts p where p.thread = l.thread and p.kind = 'post' and p.created_at >= staff_day_record.since and p.created_at < staff_day_record.until offset 0) c
    cross join lateral (select a.id, a.character, a.seq, a.created_at, a.current_payload from acts_public a where a.id = c.id and a.hidden is not true offset 0) v
  ),
  ranked as (
    select x.*, cp.name, row_number() over (partition by x.thread order by x.react desc, x.created_at desc, x.id desc) as rk
    from (select v.*, coalesce((select sum(t.count) from reaction_tallies_open t where t.act = v.id), 0) as react from vis v where v.by_c <> me) x
    join characters_public cp on cp.id = x.by_c
  ),
  shown as (select r.* from ranked r where r.rk <= pm),
  ex as materialized (select staff_extras(array(select s.id from shown s)) as j)
  select coalesce(jsonb_agg(jsonb_build_object('thread', l.thread, 'title', l.title, 'board', (select bn.name from boards_now bn where bn.id = l.board),
      'posts', (select count(*) from vis v where v.thread = l.thread),
      'shown', coalesce((select jsonb_agg(jsonb_build_object('act', s.id, 'character', s.by_c, 'name', s.name, 'seq', s.seq, 'at', s.created_at, 'text', s.txt,
                                                              'plays', coalesce((select ex.j -> s.id::text -> 'plays' from ex), '[]'::jsonb),
                                                              'reactions', coalesce((select ex.j -> s.id::text -> 'reactions' from ex), '{}'::jsonb)) order by s.rk)
                         from shown s where s.thread = l.thread), '[]'::jsonb)) order by l.newest desc, l.thread), '[]'::jsonb)
  into threads_j from listed l;

  -- The crowd: the window's reactions on its Acts, less an Act with a totals veil live at `until` (post_veils_live's own test, read as of `until`: cast by then, not ended by then), each counted in its kind's quadrant; the five Acts with the most.
  with
  rx as (
    select m.id as act, r.kind, count(*)::integer as n
    from (select a.id from acts a where a.character = me and a.kind in ('post', 'spin', 'update')) m
    cross join lateral (select x.kind from reactions x where x.act = m.id and x.created_at >= staff_day_record.since and x.created_at < staff_day_record.until offset 0) r
    where not exists (select 1 from post_veils pv join acts pl on pl.id = pv.play
                      where pv.post = m.id and pv.veil = 'totals' and pl.created_at <= staff_day_record.until and pv.ends_at > staff_day_record.until
                        and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = pv.play and e.created_at <= staff_day_record.until)
                        and not exists (select 1 from card_write_refunds rf where rf.play = pv.play and rf.at <= staff_day_record.until))
    group by m.id, r.kind
  ),
  seen as (
    select x.act, x.n, reaction_quadrant(x.act, x.kind) as quad, v.created_at
    from rx x cross join lateral (select p.created_at from acts_public p where p.id = x.act and p.hidden is not true offset 0) v
  ),
  per_act as (
    select s.act, s.created_at, sum(s.n)::integer as total,
           jsonb_build_object('excitedPositive', coalesce(sum(s.n) filter (where s.quad = 'excitedPositive'), 0), 'excitedNegative', coalesce(sum(s.n) filter (where s.quad = 'excitedNegative'), 0),
                              'calmPositive', coalesce(sum(s.n) filter (where s.quad = 'calmPositive'), 0), 'boredNegative', coalesce(sum(s.n) filter (where s.quad = 'boredNegative'), 0)) as counts
    from seen s group by s.act, s.created_at
  )
  select coalesce((select jsonb_build_object('excitedPositive', coalesce(sum(s.n) filter (where s.quad = 'excitedPositive'), 0), 'excitedNegative', coalesce(sum(s.n) filter (where s.quad = 'excitedNegative'), 0),
                                              'calmPositive', coalesce(sum(s.n) filter (where s.quad = 'calmPositive'), 0), 'boredNegative', coalesce(sum(s.n) filter (where s.quad = 'boredNegative'), 0)) from seen s), counts_j),
         coalesce((select jsonb_agg(jsonb_build_object('act', t.act, 'counts', t.counts) order by t.total desc, t.created_at desc, t.act) from (select * from per_act p order by p.total desc, p.created_at desc, p.act limit 5) t), '[]'::jsonb)
  into counts_j, top_rows;
  select coalesce(jsonb_agg(e.x || jsonb_build_object('counts', t0.x -> 'counts') order by t0.n), '[]'::jsonb) into top_j
  from jsonb_array_elements(top_rows) with ordinality t0(x, n)
  join jsonb_array_elements(staff_act_shapes(array(select (z ->> 'act')::uuid from jsonb_array_elements(top_rows) z), staff_day_record.until, rm)) e(x) on e.x ->> 'act' = t0.x ->> 'act';

  return jsonb_build_object('acts', acts_j, 'threads', threads_j, 'crowd', jsonb_build_object('counts', counts_j, 'top', top_j),
    'wrote', cardinality(act_ids), 'notes', n_notes, 'answered', n_answered);
end $function$;


CREATE OR REPLACE FUNCTION public.pool_turns_today(on_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select (select count(*) from pool_turns t where t.day = on_day)::integer + (select count(*) from pool_attempts p where p.day = on_day and p.paid and p.outcome <> 'passed')::integer
$function$;
