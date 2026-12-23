-- A machine move's slot has a name and a price (docs/plans/2026-12-23-move-announcement-voice-design.md, section 1).
--
--   write_staff_act (0437)   a reprice's and a flash sale's Act is stamped with `slotPrice`, beside the office's stamp, so that a post from March says the price it was in March.
--   system_line_fill (0437)  fills `{slotName}` for a kind that derives it, so a stock line, an ending and a thread's title name the card or pack.
--   move_slots (new)         which card or pack each machine move is about, with its stamp: one read for all the sentences of a page, as move_thread_names (0327) is for threads.

-- ----------------------------------------------------------------------------------------------- the words ----

create or replace function system_line_fill(template text, move_kind text, params jsonb, staff_key text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  words text;
  boss_name text;
  boss_id uuid;
  board_name text := '';
  rule_words text := '';
  rule_board uuid;
  predicate_words text;
begin
  select s.value ->> move_kind into words from settings s where s.key = 'systemMoveWords';
  words := coalesce(words, 'a move');
  -- A kind that derives `slotName` (the Boss's moves on the machine) gets the name of the card its slot sells, or of the pack (the setting `packNames`, else its key), and "a slot" where `params.slot` is no slot. It is given whatever
  -- shape the params have, so that no reader is shown the token.
  if exists (select 1 from move_kinds k where k.key = move_kind and 'slotName' = any (k.derived)) then
    params := case when jsonb_typeof(params) = 'object' then params else '{}'::jsonb end || jsonb_build_object('slotName', coalesce((
      select coalesce(c.name, (select n.value ->> s.pack from settings n where n.key = 'packNames'), s.pack, s.card)
      from machine_slots s left join card_kinds c on c.key = s.card
      where s.id = safe_uuid(params ->> 'slot')), 'a slot'));
  end if;
  if jsonb_typeof(params) = 'object' then
    -- A kind that derives `groupName` gets the conferred group's name (its key where no row has it), for its words and for the line's `{move}`.
    if exists (select 1 from move_kinds k where k.key = move_kind and 'groupName' = any (k.derived)) then
      params := params || jsonb_build_object('groupName', coalesce((select g.name from group_kinds g where g.key = params ->> 'group'), params ->> 'group', ''));
    end if;
    -- A kind that derives `trophyName` and `characterName` (the Boss's trophy award) gets the trophy's name and the character's (the key, or nothing, where no row has it): both are public.
    if exists (select 1 from move_kinds k where k.key = move_kind and 'trophyName' = any (k.derived)) then
      params := params || jsonb_build_object(
        'trophyName', coalesce((select t.name from trophy_kinds t where t.key = params ->> 'trophy'), params ->> 'trophy', ''),
        'characterName', coalesce((select c.name from characters c where c.id = case when lower(params ->> 'character') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (params ->> 'character')::uuid end), ''));
    end if;
    words := fill_tokens(words, params);
    if lower(params ->> 'board') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      board_name := coalesce((select b.name from boards_now b where b.id = (params ->> 'board')::uuid), '');
    end if;
    if move_kind = 'setRule' then
      rule_board := case when lower(params ->> 'board') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (params ->> 'board')::uuid end;
      if rule_board is null then board_name := 'every board'; end if;
      select fill_tokens(x.plain, jsonb_build_object('param', coalesce(params #>> '{param}', ''))) into predicate_words from rule_predicates x where x.key = params ->> 'predicate';
      rule_words := case when rule_board is null then 'House Rule ' else 'Rule ' end
        || ((select count(*) from acts p where p.kind = 'move' and p.payload ->> 'kind' = 'setRule' and coalesce(p.payload #>> '{params,board}', '') = coalesce(rule_board::text, '')) + 1)::text
        || ': ' || coalesce(predicate_words, 'a rule');
    end if;
  end if;
  select c.name, c.id into boss_name, boss_id from characters c where c.staff = staff_key;
  if template is null then return words; end if;
  -- The move's own names fill the template too (its parameters, and the names derived above), so a title can say a board's new name or a trophy's; the Boss, the board, the move and the rule are given below them.
  -- fill_tokens fills strings only, so a number or a boolean is written as its text first (a percent as 25, a flag as true); an object, an array and a null have no words and stay out.
  return fill_tokens(template, (case when jsonb_typeof(params) = 'object' then (select coalesce(jsonb_object_agg(e.key, to_jsonb(e.value #>> '{}')) filter (where jsonb_typeof(e.value) in ('string', 'number', 'boolean')), '{}'::jsonb) from jsonb_each(params) e) else '{}'::jsonb end) || jsonb_build_object('boss', coalesce(boss_name, ''), 'board', board_name, 'move', words, 'rule', rule_words) || pronoun_tokens('boss', boss_id));
end $$;

-- ----------------------------------------------------------------------------------------------- the staff's writer ----

create or replace function write_staff_act(staff_key text, kind text, thread uuid, target uuid, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
  if kind is null or kind not in ('post', 'spin', 'card', 'edit', 'move', 'move_keep', 'visit', 'visit_join', 'report_verdict', 'appeal_ruling') then
    raise exception 'a staff character posts, spins, plays a card, edits, moves, keeps a move, visits or gives a verdict or a ruling, not %', coalesce(kind, 'nothing') using errcode = '22023';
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
end $$;

-- ----------------------------------------------------------------------------------------------- the read ----

-- Each item is {"act": uuid} or {"slot": uuid}; one with both is read as its act. An act that is a landed pull, reprice or flash sale answers {key, card, pack, was, price}: what it did is public, and every signed-in caller gets the same.
-- A slot asked about by its own id (a move that has not landed, in the admins' queue) is answered to an admin alone: for anyone else its id is dropped before anything is looked up, so a hidden slot and no slot cost and answer the same.
-- Acts and slots are read by their keys, the first 50 items only, and one call serves a page. Planned once (0368), as a client's read is.
create function move_slots(items jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set plan_cache_mode = force_generic_plan set jit = off as $$
declare
  admin boolean := is_admin();
begin
  return (
  select coalesce(jsonb_agg(jsonb_build_object('key', coalesce(a.id, i.slot), 'card', s.card, 'pack', s.pack, 'was', a.payload #> '{slotPrice,was}', 'price', a.payload #> '{slotPrice,price}') order by i.n), '[]'::jsonb)
  from (
    select o.n, safe_uuid(o.x ->> 'act') as act, case when admin and not o.x ? 'act' then safe_uuid(o.x ->> 'slot') end as slot
    from jsonb_array_elements(case when jsonb_typeof(items) = 'array' then items else '[]'::jsonb end) with ordinality o(x, n) where o.n <= 50
  ) i
  left join acts a on a.id = i.act and a.kind = 'move' and a.payload ->> 'kind' in ('pullSlot', 'repriceSlot', 'flashSale')
  left join machine_slots s on s.id = coalesce(i.slot, safe_uuid(a.payload #>> '{params,slot}'))
  where a.id is not null or s.id is not null
  );
end $$;
revoke execute on function move_slots(jsonb) from public, anon;
grant execute on function move_slots(jsonb) to authenticated;
