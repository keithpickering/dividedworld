-- Every quoted post's card can spring (docs/plans/2026-12-28-staff-quotes-plan.md, Task 3; design docs/plans/2026-12-28-staff-quotes-design.md). A quote springs the back of every post a post quotes (0689's post_quotes), not its
-- target's alone, and the write answers each spring. No Act is touched ("Append-only").
--
--   1. lock_for_quotes, lock_for_quote   0512's lock order for a list of quoted posts, each step one statement over all of them; lock_for_quote calls it with one.
--   2. staged_quotes, spring_quotes      new: the list a player's post will quote, known before the insert; and the springs after it, in the order quoted: `sprung`, and `sprungMore` where more than one did.
--   3. post, start_thread, spin_written  lock the list, insert, spring. A new thread's and a spin's opening post spring too.
--   4. spring_traps (0540)               a card lands on a `spin` as on a `post` (post_kind).
--   5. write_staff_act                   springs come from the body's quotes, never the target; a target with a live No quote is kept.
--   6. acts_quote_guard                  a staff post's target is asked about only where the words quote it.
--   7. staff_quote_alert                 dropped (0691 kept it for one deploy).
--
-- Locks: the quoted posts that hold a live back, their author veils' plays, the characters, the board, the backs, the thread, the count rows, each in id order (backs by play). A start takes them before lock_board_start: that key is tried and
-- never waited for, but lock_board_closing waits for every shared holder, so a start that held it while it waited for a row the tick holds (a staff setter's count row) would deadlock with the tick. With the locks first, a start holds the key
-- only once its waits are over, and a start then refused writes and springs nothing.
-- Masks: a veiled post's setter's row is left alone, as before. spring_traps is asked only of posts whose back was locked, which every caller of a quote already learns from the springs it answers. Grants: none new; no API role runs the new functions.
-- Ways out: no state is added; a sprung card ends as a card does, and a back that stays set stays until its time or a take-back.
-- Cost at a busy instance's scale: a probe of face_down for each quoted post (at most a few hundred, a post's length), and locks and springs only for those that hold a back. A post with no quote and no target runs no walk.

begin;

-- ---- 1. The locks ----

create function public.lock_for_quotes(poster uuid, in_thread uuid, in_board uuid, quoted uuid[]) returns uuid[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  locked uuid[];
  setters uuid[];
  seen uuid[];
  backed uuid[] := '{}';
begin
  -- The live backs seen now, which decide step 2b. A back that appears after this is found at step 3 without its 2b rows held, and does not spring on this write.
  seen := array(select f.play from face_down f where f.post = any (quoted) and f.ends_at > now()
                and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
                and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = f.play::text));
  if cardinality(seen) > 0 then
    -- The quoted posts that hold one of them first, `for share` (the lock order: post, then face_down, as place_set takes them; then the characters): a veil cast on such a post takes its row `for no key update`
    -- and then asks land_refusal whether a back of it has sprung, and lay_sprung asks whether the post is veiled when it lays the back's card. Held here, the two are laid one at a time, and whichever is second sees the
    -- first: the cast is refused for the spring, or the card is shown under the stand-in (post_veil_cards). 0304-post-veils.sql, race 13 (f).
    perform 1 from acts a where a.id in (select f.post from face_down f where f.play = any (seen)) order by a.id for share;
    -- The plays of the live author veils on those posts, held so an admin's end of one lands before this quote or after it, never between here and the spring.
    perform 1 from acts a where a.id in (select v.play from face_down f join post_veils_live v on v.post = f.post and v.veil = 'author' where f.play = any (seen)) order by a.id for share;
    -- The poster's row and that of every seen back's setter, in id order in one statement, whatever card a back holds: a sprung duel needs both characters' rows, and a cast takes both in id order, so taken after
    -- the poster's alone they could deadlock. The setter is the post's author. On a post under a live author veil the setter's row is left alone, since a quote that waited on it would time out who the author is; no
    -- duel springs there, and any other back springs as it did without the row. Asked for each post, in a statement after its veil's play is held.
    backed := array(select a.character from face_down f join acts a on a.id = f.play where f.play = any (seen) and not author_veiled(f.post));
    perform 1 from characters c where c.id = any (backed || poster) order by c.id for no key update;
    perform 1 from boards b where b.id = in_board for no key update;
  end if;
  -- Step 3: the quoted posts' live, unsprung backs, in `play` order, in one statement.
  select coalesce(array_agg(b.play), '{}'), coalesce(array_agg(b.setter), '{}') into locked, setters
  from (select f.play, a.character as setter from face_down f join acts a on a.id = f.play
        where f.post = any (quoted) and f.ends_at > now()
          and not exists (select 1 from acts s where s.kind = 'spring' and (s.payload ->> 'set') = f.play::text)
          and not exists (select 1 from acts tb where tb.kind = 'take_back' and (tb.payload ->> 'set') = f.play::text)
        order by f.play for update of f) b;
  -- Step 4: the thread whose seq the insert takes; none for a thread not made yet.
  perform 1 from threads where id = in_thread for no key update;
  -- Step 5: the poster's count row and every setter's, by character, each made first where it is missing.
  insert into character_post_counts_base (character)
  select distinct c from unnest(setters || poster) c order by c on conflict do nothing;
  perform 1 from character_post_counts_base where character = any (setters || poster) order by character for update;
  -- Only a back seen before step 2b springs: one that appeared since stays set for the next quote.
  return array(select u from unnest(locked) u where u = any (seen));
end $$;
revoke all on function public.lock_for_quotes(uuid, uuid, uuid, uuid[]) from public, anon, authenticated, service_role;

-- One quoted post: the gift and play writers (0463) call it.
create or replace function public.lock_for_quote(poster uuid, in_thread uuid, quoting uuid) returns uuid[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  on_board uuid;
begin
  select t.board into on_board from threads t where t.id = in_thread;
  return lock_for_quotes(poster, in_thread, on_board, case when quoting is null then '{}'::uuid[] else array[quoting] end);
end $$;

-- ---- 2. The list, and the springs ----

-- What a player's post will quote (post_quotes_of), asked before the insert. The verdict on its quotes is staged here for acts_forged_quotes, so the search, up to a tenth of a second, runs once and before any lock. The setting is read only where
-- the body has a quote, as forged_verdict_stage returns early otherwise and an older value could be there.
create function public.staged_quotes(body text, target uuid) returns uuid[]
language plpgsql set search_path = public, pg_temp as $$
declare
  verdict uuid[] := '{}';
begin
  perform forged_verdict_stage(body);
  if coalesce(body ~* '\[quote=', false) then
    verdict := coalesce(string_to_array(nullif(split_part(current_setting('kayfabb.forged_verdict', true), '|', 4), ''), ',')::uuid[], '{}');
  end if;
  return post_quotes_of(body, target, verdict, false);
end $$;
revoke all on function public.staged_quotes(text, uuid) from public, anon, authenticated, service_role;

-- The springs of the posts `written` quotes, in the order it quotes them, as keys to merge into the writer's answer: `sprung` the first, `sprungMore` the rest. Only a back this write locked springs, so nothing held asks nothing:
-- spring_traps reads a null `held` as any back. Only a quoted post with a held back is asked, since a post can quote several hundred. Volatile, so each spring reads what the one before it did: the room on the post and a card's stack hold as for any two plays.
create function public.spring_quotes(written uuid, held uuid[]) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare
  q record;
  got jsonb;
  first_one jsonb;
  more jsonb := '[]';
begin
  if coalesce(cardinality(held), 0) = 0 then return '{}'; end if;
  for q in select p.quoted from post_quotes p where p.act = spring_quotes.written and p.quoted in (select f.post from face_down f where f.play = any (spring_quotes.held)) order by p.n loop
    got := spring_traps('quote', q.quoted, spring_quotes.written, held => spring_quotes.held);
    if got is null then continue; end if;
    if first_one is null then first_one := got; else more := more || jsonb_build_array(got); end if;
  end loop;
  if first_one is null then return '{}'; end if;
  return jsonb_build_object('sprung', first_one) || case when jsonb_array_length(more) > 0 then jsonb_build_object('sprungMore', more) else '{}'::jsonb end;
end $$;
revoke all on function public.spring_quotes(uuid, uuid[]) from public, anon, authenticated, service_role;

-- ---- 3. The player's writers ----

CREATE OR REPLACE FUNCTION public.post(in_thread uuid, through uuid, body text, quoting uuid DEFAULT NULL::uuid, framing uuid[] DEFAULT '{}'::uuid[], poll jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_board uuid;
  written uuid;
  sprung jsonb;
  locked uuid[];
  quotes uuid[];
begin
  perform acting(through);
  perform not_banned(through);
  perform within('body', body, 'postMaxLength');
  select board into on_board from threads where id = in_thread;
  if on_board is null then raise exception 'there is no such thread' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform not_the_systems(on_board);
  perform not_barred(through, on_board);
  perform not_locked_out(through, in_thread);
  if quoting is not null and not exists (select 1 from acts where id = quoting) then raise exception 'there is no such Act to quote' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  -- What it quotes, and the quotes' verdict, before any lock (the search may take a tenth of a second, and a thread's row held for it would stop every other post of the thread).
  quotes := staged_quotes(body, quoting);
  -- Steps 3 to 5 of the lock order, for the quoted posts' backs.
  locked := lock_for_quotes(through, in_thread, on_board, quotes);
  -- Asked again now the quoted posts' row locks are held: a Move that sprang a lockout on this post while this reply waited on that lock has committed by now, and the reply it would have quoted is refused.
  perform not_locked_out(through, in_thread);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'post', in_thread, quoting, jsonb_build_object('body', body)) returning id into written;
  if poll is not null then perform poll_written(written, through, poll); end if;
  -- Every quoted post's back that this post locked springs.
  sprung := spring_quotes(written, locked);
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return act_projection(written) || sprung;
end $function$;

CREATE OR REPLACE FUNCTION public.start_thread(board_slug text, through uuid, title text, body text, framing uuid[] DEFAULT '{}'::uuid[], poll jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_board uuid;
  made uuid;
  written uuid;
  quotes uuid[];
  locked uuid[];
  sprung jsonb;
begin
  perform acting(through);
  perform not_banned(through);
  perform within('title', title, 'titleMaxLength');
  perform within('body', body, 'postMaxLength');
  -- What the opening post quotes, and the quotes' verdict, before any lock.
  quotes := staged_quotes(body, null);
  select id into on_board from boards where slug = board_slug;
  if on_board is null then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform not_the_systems(on_board);
  -- The locks of the lock order, before lock_board_start (see this migration's head), and always: the poster's count row is then taken before the thread's row in every start.
  locked := lock_for_quotes(through, null, on_board, quotes);
  -- Shared, and in a statement before the check, so the check's snapshot is made once a closing move on this board has committed (or none is open): the thread is never stored on a board that is closing.
  perform lock_board_start(on_board);
  perform not_closed(on_board);
  perform not_barred(through, on_board);
  insert into threads (board, title) values (on_board, title) returning id into made;
  insert into acts (character, kind, thread, payload) values (through, 'post', made, jsonb_build_object('body', body)) returning id into written;
  if poll is not null then perform poll_written(written, through, poll); end if;
  sprung := spring_quotes(written, locked);
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written)) || sprung;
end $function$;

CREATE OR REPLACE FUNCTION public.spin_written(origin uuid, through uuid, title text, body text, check_bar boolean, framing uuid[], at_post uuid DEFAULT NULL::uuid, board_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  on_board uuid;
  made uuid;
  written uuid;
  o record;
  quotes uuid[];
  locked uuid[];
  sprung jsonb;
begin
  perform within('title', title, 'titleMaxLength');
  perform within('body', coalesce(body, ''), 'postMaxLength', true);
  -- What the opening post quotes, and the quotes' verdict, before any lock. The origin is not a quote: a spin springs what its words quote alone.
  quotes := staged_quotes(coalesce(body, ''), null);
  on_board := spin_board(origin);
  if on_board is null then raise exception 'there is no such Act to spin from' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  select a.id, a.kind, a.payload, a.target_act_id into o from acts a where a.id = origin;
  if o.kind = 'poll_close' then raise exception 'spin the poll' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  if o.kind = 'poll' and (o.payload ? 'removed' or latest_poll(o.target_act_id) is distinct from o.id) then
    raise exception 'that poll was replaced' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  if o.kind = 'ballot' and ballot_secret(o.target_act_id) then raise exception 'a secret ballot cannot be spun' using hint = 'kayfabb.refusal', errcode = '22023'; end if;
  -- A named board, as start_thread checks one (the origin was told of first). No board is today's board, spin_board's answer above.
  if board_slug is not null then
    select b.id into on_board from boards b where b.slug = board_slug;
    if on_board is null then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
    -- Named by the board's own name (a rename in force shows), never The System's: engine/ui/voice.ts holds that a player's string names no one.
    if exists (select 1 from boards b where b.id = on_board and b.is_system) then
      raise exception '% is the staff''s own board; pick another board', coalesce((select n.name from boards_now n where n.id = on_board), 'this board') using hint = 'kayfabb.refusal', errcode = '42501';
    end if;
  end if;
  -- The post a spin is pressed at: a post by the character a landed, live play was cast on. Public facts only; one sentence for every predicate that fails.
  if at_post is not null then
    if not exists (
      select 1 from acts k join play_reach r on r.play = k.id join acts p on p.id = at_post
      where k.id = origin and k.kind = 'card' and not (k.payload ? 'caught')
        and r.reach = 'character' and post_kind(p.kind) and shown_author(p.id, p.character) = r.character
        and r.ends_at > now()
        and not exists (select 1 from acts e where e.kind = 'card_end' and e.target_act_id = k.id)
    ) then raise exception 'that card is not on that post' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  end if;
  locked := lock_for_quotes(through, null, on_board, quotes);
  -- In start_thread's order: the quotes' locks first; then shared, in a statement before the check, so the check's snapshot is made once a closing move on this board has committed (or none is open).
  perform lock_board_start(on_board);
  perform not_closed(on_board);
  if check_bar then perform not_barred(through, on_board); end if;
  insert into threads (board, title, origin_act_id) values (on_board, title, origin) returning id into made;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'spin', made, origin,
          jsonb_build_object('title', title, 'body', coalesce(body, '')) || case when at_post is not null then jsonb_build_object('at', at_post) else '{}'::jsonb end)
  returning id into written;
  sprung := spring_quotes(written, locked);
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written)) || sprung;
end $function$;

-- ---- 4. A card lands on a spin ----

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
  lands := coalesce(post_kind(f.by_kind) and case f.reach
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
end $function$;

-- ---- 5. A staff post ----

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
begin
  select c.id, c.staff_kind into who, whose from characters c where c.staff = staff_key;
  if whose = 'developer' then
    raise exception 'the developer speaks only through post_update, by an admin' using errcode = '42501';
  end if;
  -- The agency rules on a file and does nothing else: it posts nothing, so no turn, card or move is ever its.
  if whose = 'agency' and kind is distinct from 'placement' then
    raise exception 'the agency writes only a placement' using errcode = '42501';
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
  -- A staff post in a thread its character is locked out of is refused, as a player's is (a spin, a card, an edit and the rest are not asked: a card goes through place_cast and place_set).
  if kind = 'post' and write_staff_act.thread is not null then perform not_locked_out(who, write_staff_act.thread); end if;
  -- The chatter run's words (the pool's marker) may tag characters: resolved before the post is written (0600).
  if kind = 'post' and payload ? 'pool' and jsonb_typeof(payload -> 'body') = 'string' then
    stamped := jsonb_set(stamped, '{body}', to_jsonb(resolve_tags(payload ->> 'body', who)));
  end if;
  -- Springs come from the words' quotes, never the target. The verdict is not staged as a player's is: a staff Act is dated by the clock, so acts_forged_quotes would never match it. Judged at the clock's time too, as that trigger judges it.
  if post_kind(kind) and jsonb_typeof(stamped -> 'body') = 'string' and stamped ->> 'body' ~* '\[quote=' then
    quotes := post_quotes_of(stamped ->> 'body', null, quote_forged(stamped ->> 'body', clock_timestamp()), true);
  end if;
  -- The quoted posts' backs, the thread and the count rows, in the lock order, before the insert.
  if cardinality(quotes) > 0 then
    locked := lock_for_quotes(who, write_staff_act.thread, (select t.board from threads t where t.id = write_staff_act.thread), quotes);
    if write_staff_act.thread is not null and kind = 'post' then perform not_locked_out(who, write_staff_act.thread); end if;
  end if;
  perform set_config('kayfabb.staff_writer', 'on', true);
  -- Every staff Act is stamped with the clock and not the transaction. A move must be: each landed move opens a thread of its own, so the seq that once ordered two moves of one tick (they shared a thread) no longer does,
  -- and two moveThreads of one thread landed in one tick must still read in the order they landed (thread_place takes the latest). The rest follow, so that the Acts of one transaction (a move, its end, the Boss's line
  -- that says it) are dated in the order they were written, and a line is never dated before the end it follows.
  -- A caller that computed a time from the clock (a visit's end, a window from its start) names that instant in kayfabb.staff_act_at, and the Act is dated by it, so that what it computed from and the Act agree to the microsecond.
  insert into acts (character, kind, thread, target_act_id, payload, created_at) values (who, kind, write_staff_act.thread, target, stamped, coalesce(nullif(current_setting('kayfabb.staff_act_at', true), '')::timestamptz, clock_timestamp())) returning id into written;
  perform set_config('kayfabb.staff_writer', '', true);
  perform set_config('kayfabb.staff_act_at', '', true);
  if cardinality(quotes) > 0 then sprung := spring_quotes(written, locked); end if;
  if kind = 'post' and payload ? 'pool' then perform staff_post_alerts(written); end if;
  return act_projection(written) || sprung;
end $function$;

-- ---- 6. The No quote guard ----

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

-- ---- 7. The one-argument alert ----

drop function public.staff_quote_alert(uuid);

commit;
