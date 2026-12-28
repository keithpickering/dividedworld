-- Everyone quoted is told (docs/plans/2026-12-28-staff-quotes-plan.md, Task 2; design docs/plans/2026-12-28-staff-quotes-design.md, sections 2, 4, 5 and 6). The `quote` alert goes to the author of each post a post quotes (0689's
-- post_quotes), and a staff post also tells the author of each reply it answers and does not quote, with `sub` `reply`. No Act is touched ("Append-only"), and an edit alerts nobody.
--
--   1. quote_alerts(written, acting, answered)  new: the one writer of `quote` alerts. In order: the posts `written` quotes (sub null), then the target of a `post` a staff character wrote, then `answered` in the order given (both
--                                               sub `reply`). One alert a character, at its first place, so a character quoted is never `reply`. The first five characters, counted before anyone is skipped and
--                                               only from what anyone can see: an Act acts_public serves without its real character (under a live author veil, or a ballot in a secret poll) takes a place of its own, whosever it is. write_alert then skips one with no owner or on the acting account.
--   2. post (0402)             quote_alerts in place of the one `quote` alert to its target's author, before write_framed.
--   3. start_thread (0395)     quote_alerts added, before write_framed.
--   4. spin_written (0444)     the same. A spin's target is its origin, which it does not answer: its words alone count.
--   5. staff_post_alerts       takes `answered` too, and calls quote_alerts before write_mentions. The one-argument function (0610) is dropped; write_staff_act, write_staff_thread and write_staff_spin (0600) reach the new one by its default.
--   6. write_staff_turn (0600) hands staff_post_alerts its `answers`, in the order given. Nothing else of it changes.
--   7. boss_request_reply and pay_owed_line (0610)  quote_alerts in place of staff_quote_alert, which nothing calls now. It stays as a call of quote_alerts for a line being paid as this migration commits, whose old body would
--                                               fail on a dropped function and settle the line unsaid for good; a later migration drops it.
--   8. write_mentions (0600)   leaves out a character that has a `quote` alert for the same Act. It still takes its place of five.
--
-- The failure policy (acts_post_quotes', 0689): a player's words, or a paid staff turn, are never lost because an alert could not be written. quote_alerts catches every error, writes the Act and the SQLSTATE to the server's log
-- (`raise log` never goes to a client) and lets the post land. Then nobody is told by this kind for that post, and a character it also tags still gets the `mention`.
-- Masks: it discloses nothing. A post's answer does not say who was told, or that a sixth was not; an alert is the account's own, and its live event goes to that account's own topic. The five places are counted by character,
-- never by account, and an Act whose character acts_public hides is never counted as that character's: merged with a post of theirs it would leave room for a sixth, whose alert would then say whose it is.
-- Grants: none new. A replaced function keeps the grants it had, and no API role can run quote_alerts or staff_post_alerts. Ways out: no state is added.
-- Cost at a busy instance's scale: a read of the post's own post_quotes rows and of its target, a probe for each character told, and a probe of alerts_by_act for each tag, whatever the instance holds.

begin;

-- ---- 1. quote_alerts ----

create function quote_alerts(written uuid, acting uuid, answered uuid[] default '{}') returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  told record;
begin
  begin
    for told in
      with named as (
        select a.character, c.sub, row_number() over (order by c.part, c.n) as o,
               -- acts_public's own test for an Act it serves without its real character: author_veil_covers leaves every secret ballot out, so both halves are needed.
               case when author_veil_covers(a.id) or (a.kind = 'ballot' and ballot_secret(a.target_act_id)) then a.id else a.character end as place
        from (
          select q.quoted as id, null::text as sub, 1 as part, q.n::bigint as n from post_quotes q where q.act = quote_alerts.written
          union all
          select w.target_act_id, 'reply', 2, 1 from acts w join characters k on k.id = w.character
          where w.id = quote_alerts.written and w.kind = 'post' and k.staff is not null
          union all
          select x.id, 'reply', 3, x.n from unnest(quote_alerts.answered) with ordinality x (id, n)
        ) c join acts a on a.id = c.id
        where a.character is not null
      ),
      first_five as (select d.place from named d group by d.place order by min(d.o) limit 5),
      -- Each character once, at its first place among them.
      once as (select distinct on (d.character) d.character, d.sub, d.o from named d where d.place in (select f.place from first_five f) order by d.character, d.o)
      select x.character, x.sub from once x order by x.o
    loop
      perform write_alert(told.character, 'quote', told.sub, quote_alerts.written, quote_alerts.acting);
    end loop;
  exception when others then
    -- The post stands whatever goes wrong here.
    raise log 'quote_alerts: % was not told (%)', quote_alerts.written, sqlstate;
  end;
end $$;
revoke execute on function quote_alerts(uuid, uuid, uuid[]) from public, anon, authenticated, service_role;

-- ---- 2. The players' writers ----

CREATE OR REPLACE FUNCTION public.post(in_thread uuid, through uuid, body text, quoting uuid DEFAULT NULL::uuid, framing uuid[] DEFAULT '{}'::uuid[], poll jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  on_board uuid;
  written uuid;
  kept uuid;
  sprung jsonb;
  locked uuid[];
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
  -- The quotes' verdict, before any lock (the search may take a tenth of a second, and a thread's row held for it would stop every other post of the thread): staged for acts_forged_quotes to use.
  perform forged_verdict_stage(body);
  -- Steps 3 to 5 of the lock order, for the quoted post's back (lock_for_quote).
  locked := lock_for_quote(through, in_thread, quoting);
  -- Asked again now the quoted post's row lock is held: a Move that sprang a lockout on this post while this reply waited on that lock has committed by now, and the reply it would have quoted is refused.
  perform not_locked_out(through, in_thread);
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'post', in_thread, quoting, jsonb_build_object('body', body)) returning id, target_act_id into written, kept;
  if poll is not null then perform poll_written(written, through, poll); end if;
  -- Only a back this post locked springs (spring_traps' `held`), and only for a post that still has its target: a doctored quote is written with none (acts_forged_quotes).
  if kept is not null then sprung := spring_traps('quote', kept, written, held => locked); end if;
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return act_projection(written) || case when sprung is not null then jsonb_build_object('sprung', sprung) else '{}'::jsonb end;
end $$;

CREATE OR REPLACE FUNCTION public.start_thread(board_slug text, through uuid, title text, body text, framing uuid[] DEFAULT '{}'::uuid[], poll jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  on_board uuid;
  made uuid;
  written uuid;
begin
  perform acting(through);
  perform not_banned(through);
  perform within('title', title, 'titleMaxLength');
  perform within('body', body, 'postMaxLength');
  select id into on_board from boards where slug = board_slug;
  if on_board is null then raise exception 'there is no such board' using hint = 'kayfabb.refusal', errcode = 'P0002'; end if;
  perform not_the_systems(on_board);
  -- Shared, and in a statement before the check, so the check's snapshot is made once a closing move on this board has committed (or none is open): the thread is never stored on a board that is closing.
  perform lock_board_start(on_board);
  perform not_closed(on_board);
  perform not_barred(through, on_board);
  insert into threads (board, title) values (on_board, title) returning id into made;
  insert into acts (character, kind, thread, payload) values (through, 'post', made, jsonb_build_object('body', body)) returning id into written;
  if poll is not null then perform poll_written(written, through, poll); end if;
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written));
end $$;

CREATE OR REPLACE FUNCTION public.spin_written(origin uuid, through uuid, title text, body text, check_bar boolean, framing uuid[], at_post uuid DEFAULT NULL::uuid, board_slug text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  on_board uuid;
  made uuid;
  written uuid;
  o record;
begin
  perform within('title', title, 'titleMaxLength');
  perform within('body', coalesce(body, ''), 'postMaxLength', true);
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
  -- In start_thread's order: shared, in a statement before the check, so the check's snapshot is made once a closing move on this board has committed (or none is open).
  perform lock_board_start(on_board);
  perform not_closed(on_board);
  if check_bar then perform not_barred(through, on_board); end if;
  insert into threads (board, title, origin_act_id) values (on_board, title, origin) returning id into made;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (through, 'spin', made, origin,
          jsonb_build_object('title', title, 'body', coalesce(body, '')) || case when at_post is not null then jsonb_build_object('at', at_post) else '{}'::jsonb end)
  returning id into written;
  perform quote_alerts(written, auth.uid());
  perform write_framed(body, framing, written, auth.uid());
  perform write_forged_framed(written, auth.uid(), framing);
  perform draw_visits(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written));
end $$;

-- ---- 3. A staff post's alerts ----

drop function staff_post_alerts(uuid);
-- The quote's alerts first, as write_mentions reads them.
create function staff_post_alerts(written uuid, answered uuid[] default '{}') returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  perform quote_alerts(written, null, answered);
  perform write_mentions((select x.payload ->> 'body' from acts x where x.id = written), written, null);
end $$;
revoke execute on function staff_post_alerts(uuid, uuid[]) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.write_staff_turn(staff_key text, in_session bigint, in_thread uuid, quoting uuid, answers uuid[], body text, in_chars integer, in_ruling jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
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
  if not (sess.starts_at <= now() and now() < sess.ends_at) then
    raise exception 'that session is not open now' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  select coalesce(array_agg(distinct x), '{}') into wanted from unnest(answers) x;
  if cardinality(wanted) = 0 or write_staff_turn.quoting is null or not (write_staff_turn.quoting = any (wanted)) then
    raise exception 'a turn quotes one of the replies it answers' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  -- A reply is answered once. Two guards: the persona's lock above serializes its turns, so the second of two racing turns finds the first's pool_answered rows here; and pool_answered's primary key (reply) refuses a
  -- duplicate whatever got past this read, rolling the whole turn back.
  if exists (select 1 from pool_answered p where p.reply = any (wanted)) then
    raise exception 'a reply is answered once' using hint = 'kayfabb.refusal', errcode = '55000';
  end if;
  -- Each answer is waiting now, by the very read that finds waiting replies (pool_waiting_in_thread): a public reply by a character that is not staff to a post of this persona in this thread, within the wait, not under an
  -- author veil, not in a thread the persona is locked out of.
  if (select count(*) from pool_waiting_in_thread(in_thread, array[staff_key], now() - coalesce(((select g.value from settings g where g.key = 'pool') -> 'turns' ->> 'waitHours')::integer, 48) * interval '1 hour') w
      where w.act = any (wanted)) is distinct from cardinality(wanted) then
    raise exception 'a turn answers the replies waiting on its own posts in its thread' using hint = 'kayfabb.refusal', errcode = '22023';
  end if;
  perform within('body', body, 'postMaxLength');
  written := write_staff_act(staff_key, 'post', in_thread, write_staff_turn.quoting, jsonb_build_object('body', resolve_tags(body, who)));
  perform staff_post_alerts((written ->> 'id')::uuid, answers);
  insert into pool_turns (day, staff, session, thread, post_act, quoting, chars)
  values (sess.day, staff_key, in_session, in_thread, (written ->> 'id')::uuid, write_staff_turn.quoting, in_chars) returning id into made;
  insert into pool_answered (reply, turn) select x, made from unnest(wanted) x;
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
end $$;

-- ---- 4. The owed lines and the Boss's answers ----

CREATE OR REPLACE FUNCTION public.boss_request_reply(boss text, in_thread uuid, request_act uuid, stock text, own_line text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  lines jsonb;
  body text := nullif(btrim(coalesce(own_line, ''), E' \t\n\r\f\v'), '');
  boss_name text;
  boss_id uuid;
  asker text;
  posted uuid;
begin
  if body is null then
    lines := stock_lines(boss_request_reply.stock, boss_request_reply.boss);
    if jsonb_typeof(lines) is distinct from 'array' or jsonb_array_length(lines) = 0 or jsonb_typeof(lines -> 0) is distinct from 'string' then return null; end if;
    select c.name, c.id into boss_name, boss_id from characters c where c.staff = boss_request_reply.boss;
    select k.name into asker from acts_public a join characters_public k on k.id = a.character where a.id = boss_request_reply.request_act;
    body := fill_tokens(lines ->> floor(random() * jsonb_array_length(lines))::integer,
      jsonb_build_object('boss', coalesce(boss_name, ''), 'asker', coalesce(asker, '')) || pronoun_tokens('boss', boss_id));
  end if;
  posted := (write_staff_act(boss_request_reply.boss, 'post', in_thread, boss_request_reply.request_act, jsonb_build_object('body', body)) ->> 'id')::uuid;
  perform quote_alerts(posted, null);
  return posted;
end $$;

CREATE OR REPLACE FUNCTION public.pay_owed_line(owed bigint, body text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  w lines_owed%rowtype;
  p lines_paid%rowtype;
  words text := nullif(btrim(coalesce(pay_owed_line.body, ''), E' \t\n\r\f\v'), '');
  most integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'postMaxLength'), 2000);
  posted uuid;
  how text;
  why text;
  mv record;
  stock text;
begin
  if pay_owed_line.owed is null then raise exception 'pay_owed_line needs the owed line' using errcode = '22023'; end if;
  perform 1 from lines_owed_open o where o.owed = pay_owed_line.owed for update;
  if not found then
    select * into p from lines_paid x where x.owed = pay_owed_line.owed;
    if found then return jsonb_build_object('owed', p.owed, 'how', p.how, 'act', p.act, 'reason', p.reason, 'already', true); end if;
    raise exception 'there is no owed line %', pay_owed_line.owed using errcode = 'P0002';
  end if;
  select * into w from lines_owed x where x.id = pay_owed_line.owed;
  begin
    if w.line_key = 'requestLapsed' and not staff_request_post_public(w.target) then
      why := 'the request is no longer public';
    elsif words is not null then
      posted := (write_staff_act(w.staff, 'post', w.thread, w.target, jsonb_build_object('body', left(words, most))) ->> 'id')::uuid;
      perform quote_alerts(posted, null);
      how := 'voiced';
    elsif w.line_key = 'requestLapsed' then
      posted := boss_request_reply(w.staff, w.thread, w.target, 'requestLapsed', null);
      if posted is null then why := 'the speaker has no stock line for requestLapsed'; else how := 'stock'; end if;
    elsif w.line_key = 'bossArrival' then
      if stock_lines('bossArrival', w.staff) is null then
        why := 'the speaker has no stock line for bossArrival';
      else
        posted := (write_staff_act(w.staff, 'post', w.thread, w.target, jsonb_build_object('body', left(system_line('bossArrival', null, null, w.staff), most))) ->> 'id')::uuid;
        perform quote_alerts(posted, null);
        how := 'stock';
      end if;
    else
      select a.payload ->> 'kind' as kind, a.payload -> 'params' as params into mv from acts a where a.id = w.cause_act;
      if not found then
        why := 'the move this line is about is not there';
      else
        stock := system_line(w.line_key, mv.kind, mv.params, coalesce(w.facts ->> 'maker', w.staff), w.staff);
        posted := (write_staff_act(w.staff, 'post', w.thread, w.target, jsonb_build_object('body', left(stock, most))) ->> 'id')::uuid;
        perform quote_alerts(posted, null);
        how := 'stock';
      end if;
    end if;
  exception when others then
    if sqlstate in ('55P03', '40P01', '40001', '57014', '57P01') or sqlstate like '53%' or sqlstate like '08%' then raise; end if;
    posted := null;
    how := null;
    why := left(sqlerrm || ' (' || sqlstate || ')', 480);
  end;
  if posted is null then
    perform settle_owed_line(w.id, 'unsaid', null, coalesce(why, 'the line could not be posted'));
    return jsonb_build_object('owed', w.id, 'how', 'unsaid', 'act', null, 'reason', coalesce(why, 'the line could not be posted'), 'already', false);
  end if;
  perform settle_owed_line(w.id, how, posted, null);
  return jsonb_build_object('owed', w.id, 'how', how, 'act', posted, 'reason', null, 'already', false);
end $$;

create or replace function staff_quote_alert(written uuid) returns void
language sql set search_path = public, pg_temp as $$ select quote_alerts(staff_quote_alert.written, null) $$;

-- ---- 5. write_mentions ----

CREATE OR REPLACE FUNCTION public.write_mentions(body text, about uuid, acting uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $$
declare
  named uuid;
begin
  if body is null then return; end if;
  for named in select m.id from mention_ids(body) m order by m.n limit 5
  loop
    if exists (select 1 from characters c where c.id = named and c.debuted_at is not null)
       -- One alert for a character quoted and tagged: the quote's.
       and not exists (select 1 from alerts a where a.act = about and a.kind = 'quote' and a."character" = named) then
      perform write_alert(named, 'mention', null, about, acting);
    end if;
  end loop;
end $$;

commit;
