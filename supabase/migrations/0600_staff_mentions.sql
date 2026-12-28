-- Staff and mentions, release 1 (docs/plans/2026-12-05-staff-mentions-plan.md, Tasks 1 and 2; design docs/plans/2026-12-05-staff-mentions-design.md, sections 1, 2, 4 and 5).
--
-- 1. mention_ids(body): the distinct ids of the well-formed mentions of a body, in order of first appearance. The grammar write_mentions (0480) reads, moved here so the database has one copy. Its search_path keeps it from being
--    inlined, so pool_named's plan still matches a name in its one regexp_matches pass (supabase/tests/0090-pool-signals.sql). No API role runs it; the digest role does, for the two pool reads below.
-- 2. resolve_tags(body, author): a persona writes `@Name` in its own words and this writes the mention around the name. It only ever adds `[` and `](id)`, and drops a `]` from the name as typed. Bounded however many `@`
--    a body holds: the first 20 `@` that could be a tag are looked at, at most 40 characters after each, so at most 800 distinct prefixes are folded (once, as one set) and each looked up by equality on characters.name_key through its unique
--    index; at most 41 walks of the body (bbcode_plain, two for each of the 20) check that a tag reads as a mention and changes no word; at most 3 are resolved. An `@` inside a [quote] or a web address is left alone. It reads names and debuted_at only,
--    never who owns a character, a class or who reacted; an undebuted name is not found, as a name that was never made.
-- 3. staff_post_alerts(written): the `mention` alerts of a written post and, where it kept its quote's target, the `quote` alert to the quoted post's author, which a staff reply never wrote before.
-- 4. The chatter run's words are resolved and alerted, and no other staff words: write_staff_act for a post whose payload holds the pool's marker `pool`, write_staff_turn, write_staff_spin and write_staff_thread. Each body is resolved
--    before it is written (a post is never edited). Minutes, announcements, rulings, outcome posts and owed lines are as they were.
-- 5. pool_mentioned(since, until), the pool's `mentioned` signal, shaped as pool_named's: posts that mention a persona by id. pool_named drops such a post for that persona, so one post never counts twice. pool_signals gains `mentioned`.
-- 6. setting_pool accepts `strengths.mentioned` (optional in this release, a whole number of at least 1; the engine holds its default, 8) and pool_spends.trigger accepts 'mentioned'.
--
-- Latest definitions copied: write_staff_act (0553), write_staff_spin (0444), write_staff_thread (0089), write_staff_turn (0424), write_mentions (0480), setting_pool (0502), pool_named and pool_signals (0553), the spend trigger's check (0502).
-- A replaced function keeps its owner and grants. Ways out: no state is added. A tag alerts, and an alert is read or left as any other.
-- Cost at a busy instance: resolving a tag is bounded as above and costs at most some seconds on a body of nothing but `@`; a pool read scans the window's posts once for mentions, as it does for names.

-- ================================================================================================== the grammar ====
create function mention_ids(body text) returns table (id uuid, n bigint)
language sql immutable set search_path = public, pg_temp as $$
  select u.id, min(u.n) from (
    select m.m[1]::uuid as id, m.n
    from regexp_matches(mention_ids.body, '(?<![A-Za-z0-9])@\[[^]\n\r]{1,40}\]\(([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\)', 'g') with ordinality as m (m, n)
  ) u group by u.id order by min(u.n)
$$;
revoke execute on function mention_ids(text) from public, anon, authenticated, service_role;
grant execute on function mention_ids(text) to kayfabb_digest;

-- write_mentions (0480), reading mention_ids; everything else as it was.
create or replace function write_mentions(body text, about uuid, acting uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  named uuid;
begin
  if body is null then return; end if;
  for named in select m.id from mention_ids(body) m order by m.n limit 5
  loop
    if exists (select 1 from characters c where c.id = named and c.debuted_at is not null) then
      perform write_alert(named, 'mention', null, about, acting);
    end if;
  end loop;
end $$;

-- ============================================================================================ the tags of a persona ====
create function resolve_tags(body text, author uuid) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare
  hit record;
  done_to integer := 0;       -- the last character of the original body a resolved tag took
  resolved integer := 0;
  shift integer := 0;         -- how much longer `out` is than the body, in front of the tags still to come
  out text := body;
  candidate text;
  seen text;                  -- the plain words of the body as it stood, a `]` aside; read at the first walk
  tag record;
  depth integer;
  marker constant text := chr(57344) || 'tag' || chr(57345);   -- a name no body holds (private use), to ask the parser whether it reads a mention here
begin
  if body is null or strpos(body, '@') = 0 then return body; end if;
  for hit in
    with parts as (
      select x.part, x.n, sum(length(x.part) + 1) over (order by x.n) as pos,   -- where the `@` after this part stands
             lead(x.part) over (order by x.n) as next, lead(x.part, 2) over (order by x.n) as further
      from unnest(string_to_array(body, '@')) with ordinality x(part, n)
    ),
    -- The first 20 `@` that may be a tag: not after an ASCII letter or digit, not the start of a written mention, something other than a space after it.
    ats as materialized (
      select p.pos::integer as pos, substr(body, p.pos::integer + 1, 41) as after
      from parts p
      where p.next is not null
        and right(p.part, 1) !~ '[A-Za-z0-9]'
        and (p.next ~ '^[^[:space:]]' or (p.next = '' and p.further is not null))
        and not (left(p.next, 1) = '[' and substr(body, p.pos::integer + 1, 85) ~ '^\[[^]\n\r]{1,40}\]\([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\)')
      order by p.pos limit 20
    ),
    -- The prefixes of the line after each, up to 40 characters, that end at a word's edge and not in a space.
    cands as materialized (
      select a.pos, k, left(a.after, k) as prefix
      from ats a cross join lateral generate_series(1, least(length(substring(a.after from '^[^\n\r]*')), 40)) k
      where substr(a.after, k + 1, 1) !~ '[[:alnum:]]' and substr(a.after, k, 1) !~ '[[:space:]]'
    ),
    -- name_skeleton costs far more a call than a character, so the distinct prefixes are folded in one call, a line break between them: no prefix holds one, and the folds leave it as it is and carry nothing across it.
    listed as materialized (select d.prefix, row_number() over () as i from (select distinct c.prefix from cands c) d),
    folded as materialized (
      select l.prefix, k.key
      from unnest(string_to_array((select name_skeleton(string_agg(x.prefix, E'\n' order by x.i)) from listed x), E'\n')) with ordinality k(key, i)
      join listed l on l.i = k.i
    ),
    found as materialized (
      select f.prefix, h.id from folded f
      cross join lateral (select c.id from characters c where c.name_key = f.key and c.debuted_at is not null offset 0) h
    )
    -- The longest name found at each `@`.
    select distinct on (c.pos) c.pos, c.k, c.prefix, f.id from cands c join found f on f.prefix = c.prefix order by c.pos, c.k desc
  loop
    exit when resolved >= 3;
    -- The author's own name stays text, and no shorter name is read for it.
    continue when hit.id = author or hit.pos <= done_to;
    -- Inside a quote: those are someone's words.
    depth := 0;
    for tag in select m[1] as closer from regexp_matches(left(body, hit.pos - 1), '\[(/?)quote(?=[]=[:space:]])', 'gi') with ordinality r (m, n) order by r.n loop
      depth := case when tag.closer = '/' then greatest(depth - 1, 0) else depth + 1 end;
    end loop;
    continue when depth > 0;
    -- Inside a web address.
    continue when left(body, hit.pos - 1) ~* 'https?://\S*$';
    candidate := left(out, hit.pos + shift) || '[' || replace(hit.prefix, ']', '') || '](' || hit.id || ')' || substr(out, hit.pos + shift + hit.k + 1);
    -- Kept only where the parser reads it as a mention in words a reader sees, and no word changes. Two questions, since the plain words drop what stands in [code] or a link, where a change would not show: the same mention under a
    -- marker name must come out of the plain words as `@marker` (not inside [code], [noparse], a link, an image or an inline spoiler), and the plain words with the real name must be as they were (not inside a tag's own brackets).
    continue when position('@' || marker in bbcode_plain(left(out, hit.pos + shift) || '[' || marker || '](' || hit.id || ')' || substr(out, hit.pos + shift + hit.k + 1))) = 0;
    if seen is null then seen := replace(bbcode_plain(body), ']', ''); end if;
    continue when replace(bbcode_plain(candidate), ']', '') is distinct from seen;
    shift := shift + length(candidate) - length(out);
    out := candidate;
    done_to := hit.pos + hit.k;
    resolved := resolved + 1;
  end loop;
  return out;
end $$;
revoke execute on function resolve_tags(text, uuid) from public, anon, authenticated, service_role;

-- ============================================================================================= a staff post's alerts ====
create function staff_post_alerts(written uuid) returns void
language plpgsql set search_path = public, pg_temp as $$
declare
  a record;
begin
  select x.kind, x.payload ->> 'body' as body, x.target_act_id into a from acts x where x.id = written;
  perform write_mentions(a.body, written, null);
  if a.kind = 'post' and a.target_act_id is not null then
    perform write_alert((select t.character from acts t where t.id = a.target_act_id), 'quote', null, written, null);
  end if;
end $$;
revoke execute on function staff_post_alerts(uuid) from public, anon, authenticated, service_role;

-- ================================================================================================= the writers ====
-- write_staff_act (0553): a pool post's words are resolved and alerted.
create or replace function write_staff_act(staff_key text, kind text, thread uuid, target uuid, payload jsonb)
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
  -- A pool reply to a post that holds a live No quote is written as a plain reply, with no target: the paid answer is kept, and nothing springs (the post holds no back, as the two never share one). The post's plays are public.
  if quoting and exists (select 1 from no_quote_on(target)) then
    quoting := false;
    target := null;
  end if;
  -- A staff post in a thread its character is locked out of is refused, as a player's is (a spin, a card, an edit and the rest are not asked: a card goes through place_cast and place_set).
  if kind = 'post' and write_staff_act.thread is not null then perform not_locked_out(who, write_staff_act.thread); end if;
  -- The chatter run's words (the pool's marker) may tag characters: resolved before the post is written (0600).
  if kind = 'post' and payload ? 'pool' and jsonb_typeof(payload -> 'body') = 'string' then
    stamped := jsonb_set(stamped, '{body}', to_jsonb(resolve_tags(payload ->> 'body', who)));
  end if;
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
  if kind = 'post' and payload ? 'pool' then perform staff_post_alerts(written); end if;
  return act_projection(written) || case when sprung is not null then jsonb_build_object('sprung', sprung) else '{}'::jsonb end;
end $function$;

-- write_staff_spin (0444) and write_staff_thread (0089): their words are resolved and alerted.
create or replace function write_staff_spin(staff_key text, origin uuid, title text, body text, marker jsonb default '{}', board_slug text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  who uuid;
  whose text;
  held text;
  on_board uuid;
  made uuid;
  written uuid;
  flag text;
begin
  select c.id, c.staff_kind into who, whose from characters c where c.staff = staff_key;
  if who is null then raise exception 'there is no staff member "%"', staff_key using errcode = 'P0002'; end if;
  if whose is distinct from 'persona' then raise exception 'only a persona spins a thread' using errcode = '42501'; end if;
  select o.office into held from staff_office_now o where o.staff = staff_key;
  if held in ('waiting', 'benched') then raise exception 'a % persona writes nothing', held using errcode = '55000'; end if;
  perform within('title', title, 'titleMaxLength');
  perform within('body', body, 'postMaxLength');
  on_board := spin_board(write_staff_spin.origin);
  if on_board is null then raise exception 'there is no such Act to spin from' using errcode = 'P0002'; end if;
  if board_slug is not null then
    select b.id into on_board from boards b where b.slug = board_slug;
    if on_board is null then raise exception 'there is no such board' using errcode = 'P0002'; end if;
    if exists (select 1 from boards b where b.id = on_board and b.is_system) then raise exception '% is the staff''s own board; pick another board', coalesce((select n.name from boards_now n where n.id = on_board), 'this board') using errcode = '42501'; end if;
  end if;
  body := resolve_tags(body, who);
  flag := coalesce(current_setting('kayfabb.staff_writer', true), '');
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into threads (board, title, origin_act_id) values (on_board, title, write_staff_spin.origin) returning id into made;
  insert into acts (character, kind, thread, target_act_id, payload)
  values (who, 'spin', made, write_staff_spin.origin, coalesce(marker, '{}'::jsonb) || jsonb_build_object('title', title, 'body', body)) returning id into written;
  perform set_config('kayfabb.staff_writer', flag, true);
  perform staff_post_alerts(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written));
end $$;

create or replace function write_staff_thread(staff_key text, board text, title text, body text, marker jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  who uuid;
  whose text;
  held text;
  on_board uuid;
  made uuid;
  written uuid;
  flag text;
begin
  select c.id, c.staff_kind into who, whose from characters c where c.staff = staff_key;
  if who is null then raise exception 'there is no staff member "%"', staff_key using errcode = 'P0002'; end if;
  if whose is distinct from 'persona' then raise exception 'only a persona starts a thread' using errcode = '42501'; end if;
  select o.office into held from staff_office_now o where o.staff = staff_key;
  if held in ('waiting', 'benched') then raise exception 'a % persona writes nothing', held using errcode = '55000'; end if;
  perform within('title', title, 'titleMaxLength');
  perform within('body', body, 'postMaxLength');
  select b.id into on_board from boards b where b.slug = write_staff_thread.board;
  if on_board is null then raise exception 'there is no such board' using errcode = 'P0002'; end if;
  body := resolve_tags(body, who);
  flag := coalesce(current_setting('kayfabb.staff_writer', true), '');
  perform set_config('kayfabb.staff_writer', 'on', true);
  insert into threads (board, title) values (on_board, title) returning id into made;
  insert into acts (character, kind, thread, payload) values (who, 'post', made, coalesce(marker, '{}'::jsonb) || jsonb_build_object('body', body)) returning id into written;
  perform set_config('kayfabb.staff_writer', flag, true);
  perform staff_post_alerts(written);
  return jsonb_build_object('thread', thread_projection(made), 'act', act_projection(written));
end $$;

-- write_staff_turn (0424): a turn's words are resolved and alerted.
create or replace function write_staff_turn(staff_key text, in_session bigint, in_thread uuid, quoting uuid, answers uuid[], body text, in_chars integer, in_ruling jsonb default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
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
  perform staff_post_alerts((written ->> 'id')::uuid);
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

-- =================================================================================================== the signal ====
-- Posts of the window that mention a staff persona by id, five newest for each, with the count. The developer, the anonymous stand-in and the agency are not listed, as pool_named leaves them out, and a post never mentions its own
-- author. Public relations only (acts_public, characters_public), owned by the digest role as pool_named is; only pool_signals calls it.
create function pool_mentioned(timestamptz, timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with
  names as (
    select cp.staff, cp.id
    from characters_public cp
    where cp.staff is not null and cp.office is distinct from 'developer' and cp.office is distinct from 'anonymous' and cp.office is distinct from 'agency'
  ),
  hits as (
    select p.id, p.thread, p.created_at, n.staff
    from acts_public p
    cross join lateral mention_ids(p.current_payload ->> 'body') m
    join names n on n.id = m.id
    where p.kind = 'post' and p.created_at >= $1 and p.created_at < $2 and p.current_payload ->> 'body' like '%@[%' and n.id is distinct from p.character
  ),
  ranked as (
    select h.*, row_number() over (partition by h.staff order by h.created_at desc, h.id desc) as rn, count(*) over (partition by h.staff) as n from hits h
  )
  select coalesce(jsonb_agg(jsonb_build_object('staff', r.staff, 'act', r.id, 'thread', r.thread, 'n', r.n) order by r.staff, r.created_at desc, r.id desc), '[]'::jsonb)
  from ranked r where r.rn <= 5
$$;
-- The function becomes the role's, as pool_named did (0088): the owner change needs the role to hold create on the schema while it happens, and the grant is taken back at once.
grant create on schema public to kayfabb_digest;
alter function pool_mentioned(timestamptz, timestamptz) owner to kayfabb_digest;
revoke create on schema public from kayfabb_digest;
revoke execute on function pool_mentioned(timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- pool_named (0553): a post that mentions a persona is not also a naming of it.
create or replace function pool_named(timestamptz, timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with
  names as (
    select cp.staff, cp.id, regexp_replace(name_skeleton(cp.name), '\s+', ' ', 'g') as folded
    from characters_public cp
    where cp.staff is not null and cp.office is distinct from 'developer' and cp.office is distinct from 'anonymous' and cp.office is distinct from 'agency'
  ),
  pat as (
    select '(?<![[:alnum:]])(' || string_agg(regexp_replace(n.folded, '([^[:alnum:][:space:]])', '\\\1', 'g'), '|' order by length(n.folded) desc, n.folded)
           || ')(?![[:alnum:]])' as re
    from names n where n.folded <> ''
  ),
  posts as (
    select p.id, p.thread, p.created_at, c.staff as author_staff, p.current_payload ->> 'body' as raw, regexp_replace(coalesce(p.current_payload ->> 'body', ''), '\s+', ' ', 'g') as body
    from acts_public p join characters_public c on c.id = p.character
    where p.kind = 'post' and p.created_at >= $1 and p.created_at < $2
  ),
  -- The folds work a character at a time and never reach across a space, so a post's folded words are its words' folds put back with the
  -- spaces between: each distinct word of the day is folded once, not each occurrence. The test file holds this to the folds themselves.
  folded as materialized (
    select w.word, name_skeleton(w.word) as folded
    from (select x.word from posts p cross join lateral unnest(string_to_array(p.body, ' ')) x(word) group by x.word) w
  ),
  words as (
    select p.id, p.thread, p.created_at, p.author_staff,
           (select string_agg(f.folded, ' ' order by x.n) from unnest(string_to_array(p.body, ' ')) with ordinality x(word, n) join folded f on f.word = x.word) as folded
    from posts p
  ),
  -- Each post's mentions by id (pool_mentioned, 0600), read once a post: a post may say a name as often as it likes, and a player writes it.
  tagged as materialized (
    select p.id as post, m.id as who from posts p cross join lateral mention_ids(p.raw) m where p.raw like '%@[%'
  ),
  hits as (
    select distinct p.id, p.thread, p.created_at, n.staff
    from words p
    cross join pat
    cross join lateral regexp_matches(p.folded, pat.re, 'g') m
    join names n on n.folded = m[1]
    where n.staff is distinct from p.author_staff
      -- A post that mentions that persona counts as `mentioned` only.
      and not exists (select 1 from tagged g where g.post = p.id and g.who = n.id)
  ),
  ranked as (
    select h.*, row_number() over (partition by h.staff order by h.created_at desc, h.id desc) as rn, count(*) over (partition by h.staff) as n from hits h
  )
  select coalesce(jsonb_agg(jsonb_build_object('staff', r.staff, 'act', r.id, 'thread', r.thread, 'n', r.n) order by r.staff, r.created_at desc, r.id desc), '[]'::jsonb)
  from ranked r where r.rn <= 5
$$;

-- pool_signals (0553): `mentioned` beside `named`.
create or replace function pool_signals(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  threads_cap integer := (setting('digestThreads'))::integer;
  days integer := coalesce(((setting('pool') ->> 'priorityDays'))::integer, 28);
  boss text := current_boss();
  hours numeric;
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'signals cover a window that ends after it starts' using errcode = '22023';
  end if;
  hours := greatest(extract(epoch from (until - since)) / 3600.0, 1.0 / 60);
  with
  -- The window's move_end and move_keep Acts, each with the move's owner when it fell: move_owner (0051) for an end, the latest keep
  -- else the writer; for a keep, the owner before it (the latest earlier keep, else the writer). Read from the public views, as the
  -- role may; supabase/tests/0090-pool-signals.sql checks an end's owner against move_owner itself.
  ev as (
    select e.id as act, e.thread, e.created_at, e.target_act_id as move,
           case when e.kind = 'move_keep' then 'kept' else e.payload ->> 'why' end as how,
           e.payload ->> 'by' as by_whom,
           coalesce(
             (select kc.staff from acts_public k join characters_public kc on kc.id = k.character
               where k.kind = 'move_keep' and k.target_act_id = e.target_act_id
                 and (e.kind = 'move_end' or (k.created_at, k.id) < (e.created_at, e.id))
               order by k.created_at desc, k.id desc limit 1),
             (select mc.staff from acts_public mv join characters_public mc on mc.id = mv.character where mv.id = e.target_act_id and mv.kind = 'move')) as owner,
           (select mc.staff from acts_public mv join characters_public mc on mc.id = mv.character where mv.id = e.target_act_id and mv.kind = 'move') as maker
    from acts_public e
    where e.kind in ('move_end', 'move_keep') and e.created_at >= since and e.created_at < until
  )
  select jsonb_build_object(
    'named', pool_named(since, until),
    'mentioned', pool_mentioned(since, until),
    'quoted', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', q.staff, 'act', q.act, 'thread', q.thread, 'n', q.n) order by q.staff, q.created_at desc, q.act desc), '[]'::jsonb)
      from (
        select tc.staff, w.id as act, w.thread, w.created_at,
               row_number() over (partition by tc.staff order by w.created_at desc, w.id desc) as rn,
               count(*) over (partition by tc.staff) as n
        from acts_public w
        join acts_public tgt on tgt.id = w.target_act_id
        join characters_public tc on tc.id = tgt.character
        where w.kind = 'post' and w.created_at >= since and w.created_at < until and w.character is not null
          and tgt.kind = 'post' and tc.staff is not null and tc.office is distinct from 'developer' and tc.office is distinct from 'anonymous' and tc.office is distinct from 'agency' and w.character <> tgt.character
      ) q where q.rn <= 5),
    'legacy', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', l.owner, 'maker', l.maker, 'move', l.move, 'act', l.act, 'thread', l.thread, 'how', l.how, 'n', l.n) order by l.maker, l.created_at desc, l.act desc), '[]'::jsonb)
      from (
        select v.*, row_number() over (partition by v.maker order by v.created_at desc, v.act desc) as rn, count(*) over (partition by v.maker) as n
        from ev v where v.owner is not null and v.maker is not null and (v.owner is distinct from boss or v.maker is distinct from boss)
      ) l where l.rn <= 5),
    'reversals', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', v.owner, 'move', v.move, 'act', v.act, 'thread', v.thread) order by v.created_at desc, v.act desc), '[]'::jsonb)
      from ev v where v.owner is not distinct from boss and v.owner is not null and v.how = 'reversed' and v.by_whom = 'admin'),
    'handovers', (
      select coalesce(jsonb_agg(jsonb_build_object('season', h.season, 'outgoing', h.outgoing, 'boss', h.boss, 'how', h.how, 'at', h.landed_at,
                                                   'act', arr.id, 'thread', arr.thread) order by h.landed_at, h.season), '[]'::jsonb)
      from season_handovers h left join acts_public arr on arr.id = h.arrival_act where h.landed_at >= since and h.landed_at < until),
    'hot', (
      select coalesce(jsonb_agg(jsonb_build_object('thread', x.thread, 'board', x.board, 'heat', x.heat, 'starter', x.starter,
                                                   'starterStaff', x.starter_staff, 'staffStarted', x.starter_staff is not null,
                                                   'authors', x.authors, 'tops', x.tops, 'boardMaker', null) order by x.posts desc, x.thread), '[]'::jsonb)
      from (
        select tl.id as thread, tl.board, h.posts, round(h.posts / hours, 2) as heat, tl.first_character as starter, sc.staff as starter_staff,
               -- Each of the ten most frequent authors, with `top`: that author's most reacted post in the thread inside the window, the totals the crowd sees (reaction_tallies_open, a post under a live totals veil counts none),
               -- a tie to the newer (created_at, id). The ten are cut first and each top read after, so a hot thread costs ten probes of acts_thread_posts (thread, character, created_at) and the tallies of that author's window posts.
               (select coalesce(jsonb_agg(jsonb_build_object('character', a.character, 'posts', a.n,
                         'top', (select tp.id from acts_public tp left join lateral (select sum(tt.count) as n from reaction_tallies_open tt where tt.act = tp.id) rt on true where tp.thread = tl.id and tp.character = a.character and tp.kind = 'post' and tp.created_at >= since and tp.created_at < until order by coalesce(rt.n, 0) desc, tp.created_at desc, tp.id desc limit 1))
                       order by a.n desc, a.character), '[]'::jsonb)
                from (select p.character, count(*) as n from acts_public p
                      where p.thread = tl.id and p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
                      group by p.character order by n desc, p.character limit 10) a) as authors,
               -- `tops`: the thread's two most reacted posts in the window by two different characters (each character's best, then the two best of those), by the same order.
               -- Cost, accepted: one pass over each hot thread's window posts (at most digestThreads threads) with one tally probe per post, the same order of work as the window scan `hot` already does to count posts, so it grows
               -- with the window's posts and never with the instance's history. It is the full pass, not the ten authors' tops, because the thread's best posts may be any author's.
               (select coalesce(jsonb_agg(jsonb_build_object('act', b.id, 'character', b.character) order by coalesce(b.n, 0) desc, b.created_at desc, b.id desc), '[]'::jsonb)
                from (select * from (select distinct on (tp.character) tp.id, tp.character, tp.created_at, rt.n
                                     from acts_public tp left join lateral (select sum(tt.count) as n from reaction_tallies_open tt where tt.act = tp.id) rt on true
                                     where tp.thread = tl.id and tp.kind = 'post' and tp.character is not null and tp.created_at >= since and tp.created_at < until
                                     order by tp.character, coalesce(rt.n, 0) desc, tp.created_at desc, tp.id desc) best
                      order by coalesce(best.n, 0) desc, best.created_at desc, best.id desc limit 2) b) as tops
        from (
          select p.thread, count(*) as posts from acts_public p
          where p.kind = 'post' and p.created_at >= since and p.created_at < until and p.character is not null
          group by p.thread
        ) h
        join thread_list tl on tl.id = h.thread
        left join characters_public sc on sc.id = tl.first_character and sc.office is distinct from 'developer' and sc.office is distinct from 'anonymous' and sc.office is distinct from 'agency'
        order by h.posts desc, tl.id
        limit threads_cap
      ) x),
    'tallies', (
      select coalesce(jsonb_agg(jsonb_build_object('staff', t.staff, 'posts', t.posts, 'reactions', t.reactions) order by t.staff), '[]'::jsonb)
      from (
        select c.staff, count(a.id) as posts, coalesce(sum(r.n), 0)::bigint as reactions
        from characters_public c
        left join acts_public a on a.character = c.id and a.kind in ('post', 'spin') and a.created_at >= until - days * interval '1 day' and a.created_at < until
        left join lateral (select sum(tt.count) as n from reaction_tallies_open tt where tt.act = a.id) r on true
        where c.staff is not null and c.office is distinct from 'developer' and c.office is distinct from 'anonymous' and c.office is distinct from 'agency'
        group by c.staff
      ) t)
  ) into result;
  return result;
end $$;

-- =================================================================================================== the setting ====
create or replace function setting_pool(v jsonb) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  fields text[] := array['weekly', 'holdback', 'threadsWeekly', 'cardRarityMost', 'priorityDays', 'notesRead', 'chatterThreadPosts', 'strengths', 'sessions', 'turns', 'charsPerDay', 'readMost', 'chatterCron', 'pitchesWeekly', 'backoff'];
  triggers text[] := array['named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat'];
  shape text := 'an object giving weekly, priorityDays, notesRead and chatterThreadPosts (whole numbers, at least 1), threadsWeekly (a whole number, at least 0), pitchesWeekly (a whole number from 0 to 7), backoff (optional: an object of exactly keep, the odds that a staff reason to reply to a post is kept, multiplied once for each staff post in a row that the post sits on, a number above 0 and at most 1), '
    'holdback (from 0 to 0.5), cardRarityMost (common, uncommon, rare or legendary), strengths (a whole number, at least 1, for each of '
    'named, quoted, legacy, successorStumbles, oldFlame, homeTurf, seasonTurn, hotOnBeat, and optionally chain and mentioned) sessions (perDay, a whole number from 0 to 8; minutes, least and most, whole, from 10 to 180, the least not above the most; waking, from and to, whole UTC hours from 0 to 23), '
    'turns (waitHours, a whole number from 1 to 168; perThread, from 1 to 6; perSession, from perThread to 12), charsPerDay (a whole number from 0 to 20,000,000), readMost (a whole number from 1,000 to 200,000) and chatterCron (a five-field cron expression, each field inside its range)';
  k text;
  b jsonb;
  s jsonb;
  t jsonb;
begin
  if jsonb_typeof(v) is distinct from 'object' then return shape; end if;
  select e into k from jsonb_object_keys(v) e where e <> all (fields) limit 1;
  if k is not null then return format('%s; "%s" is not one of its fields', shape, k); end if;
  foreach k in array array['weekly', 'priorityDays', 'notesRead', 'chatterThreadPosts'] loop
    if not setting_whole(v -> k, 1) then return format('%s; "%s" is not', shape, k); end if;
  end loop;
  if not setting_whole(v -> 'threadsWeekly', 0) then return shape || '; "threadsWeekly" is not'; end if;
  if not coalesce(jsonb_typeof(v -> 'holdback') = 'number' and (v ->> 'holdback')::numeric >= 0 and (v ->> 'holdback')::numeric <= 0.5, false) then
    return shape || '; "holdback" is not';
  end if;
  if not coalesce(jsonb_typeof(v -> 'cardRarityMost') = 'string' and rarity_rank(v ->> 'cardRarityMost') is not null, false) then
    return shape || '; "cardRarityMost" is not';
  end if;
  if not setting_cron(v -> 'chatterCron') then return shape || '; "chatterCron" is not'; end if;
  -- sessions: exactly perDay, minutes and waking (0415; `sessionsHeld` in engine/rules/instance.ts).
  s := v -> 'sessions';
  if jsonb_typeof(s) is distinct from 'object' or (select count(*) from jsonb_object_keys(s)) <> 3
     or not setting_whole(s -> 'perDay', 0, 8)
     or jsonb_typeof(s -> 'minutes') is distinct from 'object' or (select count(*) from jsonb_object_keys(s -> 'minutes')) <> 2
     or not setting_whole(s -> 'minutes' -> 'least', 10, 180) or not setting_whole(s -> 'minutes' -> 'most', 10, 180)
     or (s -> 'minutes' -> 'least') > (s -> 'minutes' -> 'most')
     or jsonb_typeof(s -> 'waking') is distinct from 'object' or (select count(*) from jsonb_object_keys(s -> 'waking')) <> 2
     or not setting_whole(s -> 'waking' -> 'from', 0, 23) or not setting_whole(s -> 'waking' -> 'to', 0, 23) then
    return shape || '; "sessions" is not';
  end if;
  -- turns: exactly waitHours, perThread and perSession (0415, perDay gone in 0421; `turnsHeld` in engine/rules/instance.ts). The day's budget is charsPerDay, in characters.
  t := v -> 'turns';
  if jsonb_typeof(t) is distinct from 'object' or (select count(*) from jsonb_object_keys(t)) <> 3
     or not setting_whole(t -> 'waitHours', 1, 168) or not setting_whole(t -> 'perThread', 1, 6)
     or not setting_whole(t -> 'perSession', case when setting_whole(t -> 'perThread', 1, 6) then (t ->> 'perThread')::numeric else 1 end, 12) then
    return shape || '; "turns" is not';
  end if;
  -- charsPerDay: the characters of model-written words the staff may spend in a UTC day; readMost: the most characters of a thread a turn's read holds (0421; `POOL_WHOLE` in engine/rules/instance.ts).
  if not setting_whole(v -> 'charsPerDay', 0, 20000000) then return shape || '; "charsPerDay" is not'; end if;
  if not setting_whole(v -> 'readMost', 1000, 200000) then return shape || '; "readMost" is not'; end if;
  -- pitchesWeekly (0495): the pitches a week the staff may have written, a whole number from 0 to 7; a row without it is still held (the release writes it into the seed).
  if v ? 'pitchesWeekly' and not setting_whole(v -> 'pitchesWeekly', 0, 7) then return shape || '; "pitchesWeekly" is not'; end if;
  -- backoff (0502): optional, exactly `keep`, a number above 0 and at most 1; a row without it is still held (the release writes it into the seed).
  if v ? 'backoff' then
    b := v -> 'backoff';
    if jsonb_typeof(b) is distinct from 'object' or (select count(*) from jsonb_object_keys(b)) <> 1 or jsonb_typeof(b -> 'keep') is distinct from 'number'
       or (b ->> 'keep')::numeric <= 0 or (b ->> 'keep')::numeric > 1 then
      return shape || '; "backoff" is not';
    end if;
  end if;
  if jsonb_typeof(v -> 'strengths') is distinct from 'object' then return shape || '; "strengths" is not'; end if;
  select e into k from jsonb_object_keys(v -> 'strengths') e where e <> all (triggers) and e <> 'chain' and e <> 'mentioned' limit 1;
  if k is not null then return format('%s; "strengths.%s" is not a trigger', shape, k); end if;
  foreach k in array triggers loop
    if not setting_whole(v -> 'strengths' -> k, 1) then return format('%s; "strengths.%s" is not', shape, k); end if;
  end loop;
  -- strengths.chain (0502): optional, a whole number of at least 1; the engine holds its default (5) where it is not set.
  if v -> 'strengths' ? 'chain' and not setting_whole(v -> 'strengths' -> 'chain', 1) then return format('%s; "strengths.chain" is not', shape); end if;
  -- strengths.mentioned (0600): optional, a whole number of at least 1, as chain is; the engine holds its default (8).
  if v -> 'strengths' ? 'mentioned' and not setting_whole(v -> 'strengths' -> 'mentioned', 1) then return format('%s; "strengths.mentioned" is not', shape); end if;
  return null;
end $$;

-- ============================================================================================ the spend's trigger ====
alter table pool_spends drop constraint pool_spends_trigger_check;
alter table pool_spends add constraint pool_spends_trigger_check
  check (trigger in ('named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat', 'adopted', 'chain', 'mentioned'));
