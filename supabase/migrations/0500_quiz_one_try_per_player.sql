-- One quiz try per player per visit (issue #2089; the owner's decision of 2026-12-20). A quiz Mod's visit let each character try once, so a player with as many masks as
-- the quiz has choices (2 to 4) was certain to clear it, one mask per choice, whatever the tails cost. Now, once any character of an account has answered a visit's quiz,
-- intercept refuses an answer to that visit from every other character of the same account, in plain words and before anything is written: no Act, no tail, no wallet event.
-- This reverses "One attempt per character per visit" in docs/plans/2026-10-31-the-staff-design.md section 6, which is a record and is left as written.
--
-- Latest definition copied whole: intercept (0451_outcome_posts.sql), changed only at the new check and the comment above it. The one-try-per-character refusal stays as it
-- was and comes first, so a character that tried hears what it always heard. Bribes and distractions are unchanged: the check reads only a quiz visit.
-- Masks ("A response never proves a private fact"): the check reads only the caller's own characters (acting(through) is the caller's account), so only the account that owns
-- the masks can trigger the refusal or see it, and it already knows which masks are its own. It runs after the visit's row lock and the per-character check, in the same place
-- for every caller, and probes acts_one_intercept once for each of the caller's own characters (at most charactersPerPlayer), so its timing depends on no other account.
-- Nothing public changes: a refused try writes nothing, and other players' public wrong answers still narrow the choices for everyone.
-- A busy instance: a keyed probe per character of the caller's, bounded by charactersPerPlayer; nothing grows with the visit's other tries or the instance's Acts.
-- Ways out: the refused mask's player keeps the try they spent, and the visit ends by itself, by another player's answer, or by a card, as before.
-- The test that drives it red is supabase/tests/0110-interception.sql (section 3).

create or replace function intercept(through uuid, visit_act uuid, answer text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  caller uuid;
  v acts%rowtype;
  ckind text;
  price integer;
  mod_key text;
  mod_name text;
  me text;
  said text := btrim(coalesce(answer, ''));
  wanted text;
  shown jsonb;
  ok boolean;
  iid uuid;
  until timestamptz;
  hours integer := coalesce((select (m.value ->> 'tailHours')::integer from settings m where m.key = 'modBots'), 24);
  held numeric;
  closed jsonb;
begin
  caller := acting(through);
  perform not_banned(through);
  select * into v from acts a where a.id = intercept.visit_act and a.kind = 'visit';
  if not found then raise exception 'there is no such visit' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- The visit's open row, taken for update: a filing or another interception waits, then finds the visit over. A visit with no open row has ended.
  perform 1 from visits_open o where o.visit_act = v.id for update;
  if not found then raise exception 'this visit is over' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
  if exists (select 1 from acts i where i.kind = 'intercept' and i.character = through and i.payload ->> 'visit_act' = v.id::text) then
    raise exception 'this character has already tried this visit' using hint = 'kayfabb.refusal', errcode = '23505';
  end if;
  ckind := v.payload #>> '{challenge,kind}';
  -- One quiz try per player (#2089): another of the caller's own characters has answered this visit's quiz. Read from the caller's characters alone, so the refusal and its
  -- timing tell the caller only what it already knows; it comes after the lock and the check above, the same place for every caller.
  if ckind = 'quiz' and exists (
    select 1 from characters c join acts i on i.character = c.id and i.kind = 'intercept' and i.payload ->> 'visit_act' = v.id::text where c.owner = caller
  ) then
    raise exception 'you''ve already answered this quiz with one of your characters' using hint = 'kayfabb.refusal', errcode = '23505';
  end if;
  select c.staff, c.name into mod_key, mod_name from characters c where c.id = v.character;
  select c.name into me from characters c where c.id = through;
  if ckind = 'quiz' then
    -- The question is the visit's own row. With none written yet the quiz is pending: refused in the same words for everyone, before anything is written, so the character's one try is not spent.
    select q.answer, q.choices into wanted, shown from visit_quizzes q where q.visit_act = v.id;
    if not found then raise exception 'the question is still being written; try again in a few minutes' using hint = 'kayfabb.refusal', errcode = '55000'; end if;
    if said = '' then raise exception 'pick an answer' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    -- An answer is one of the choices shown: anything else (or something far too long) is refused the same way for everyone, before anything is written.
    if char_length(said) > 200 or not shown ? said then raise exception 'pick one of the answers shown' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
    ok := said = wanted;
  elsif ckind = 'bribe' then
    price := (v.payload #>> '{challenge,price}')::integer;
    select w.balance into held from wallets w where w.account = caller;
    if coalesce(held, 0) < price then
      raise exception 'that costs %, and your wallet holds %', price, coalesce(held, 0) using hint = 'kayfabb.refusal', errcode = 'P0001';
    end if;
    ok := true;
    said := '';
  else
    raise exception 'this Mod is moved by a card played on the thread, not by an answer or a payment' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform set_config('kayfabb.intercept_writer', 'on', true);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'intercept', v.thread, v.target_act_id, jsonb_build_object('visit_act', v.id, 'kind', ckind, 'succeeded', ok) || case when ckind = 'quiz' then jsonb_build_object('answer', said) else '{}'::jsonb end)
  returning id into iid;
  perform set_config('kayfabb.intercept_writer', '', true);
  if ckind = 'bribe' then perform wallet_spend(caller, price, 'bribe', iid); end if;
  if ok then
    closed := end_visit(v.id, 'intercepted', iid, me || ' got past ' || mod_name || '''s ' || case ckind when 'quiz' then 'quiz' else 'price' end || '.');
    -- The talk-down owes the Mod's concession (design, section 2): the staff run writes it from the thread, or the tick posts the persona's stock past `concessionWriteMinutes`. Nothing is posted here.
    if (closed ->> 'ended')::boolean then
      insert into concessions_owed (visit_act, end_act, interceptor, how, intercept_act)
      values (v.id, (closed ->> 'end_act')::uuid, through, case ckind when 'quiz' then 'answered' else 'paid' end, iid);
    end if;
  else
    until := now() + make_interval(hours => hours);
    insert into tails (character, staff, intercept_act, until) values (through, mod_key, iid, until);
  end if;
  return jsonb_build_object('intercept', iid, 'visit', v.id, 'kind', ckind, 'succeeded', ok, 'ended', ok, 'tail_until', until);
end $$;
revoke execute on function intercept(uuid, uuid, text) from public, anon;
grant execute on function intercept(uuid, uuid, text) to authenticated, service_role;
