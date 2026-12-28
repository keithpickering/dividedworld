-- A player's reactions to one Act are taken in turn (#2629). `react` is 0524's, whole, with one lock added before it reads which slots the player has filled.
--
-- Without it, two different reactions sent to one Act at once read the same free slot, and the second to write was refused ("you reacted here twice at once"), so the page has to send them one
-- by one. Now the second waits for the first and takes the next slot. The same kind twice, and a reaction past the cap, are refused in the words they always were.
--
-- The lock: transaction-long, on (account, Act), under a prefix no other lock uses. A press takes its request's lock before it (0570) and the tally takes the Act's lock after it (0409); nothing
-- that holds an Act's lock calls `react`, so no two callers can hold a pair in opposite orders. Settlement takes none of the three.
-- Discloses nothing: only the caller's own transactions wait on it, on their own reactions to that Act. Two players on one Act still meet only at its tally, as they always did.
-- At a busy instance: one lock for each reaction in flight, however many players react to an Act. The wait is one reaction long and ends with its transaction, landed or undone.
-- `create or replace` keeps the owner and the grants. No state is added.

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
