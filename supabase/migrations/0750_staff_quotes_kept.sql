-- Staff quote (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6; design docs/plans/2026-12-28-staff-quotes-design.md, D10 and #488). A persona's reply holds real quotes now, so a No quote card that lands while the model
-- answers must not cost the answer: the quote of the post it sits on is taken out and the post is written. No Act is touched ("Append-only").
--
--   1. without_unquotable   new: a post's words without their quotes of posts under a live No quote.
--   2. write_staff_act      asks it about a post's words before it reads their quotes, and again where the insert is refused for a card that landed since. Its arguments are unchanged.
--   3. outcome_quote        covers in [noparse] words that hold live mention syntax, as well as words that read as a tag: asTyped's two cases (#2744). supabase/tests/0452-outcome-quotes-parity.sql holds the two.
--
-- The race. A card can land after the words were looked at and before the insert: the writer may wait in between, for a quoted post's back or the thread. acts_quote_guard then refuses the insert, so the insert is tried again
-- after another look, three times at most, and the last refusal is raised. A cast still open when the guard asks lands after the post, as it does beside a player's. No quoted post is locked for this: system_tick writes staff
-- posts late in a long transaction that holds boards and threads, and a cast holds its post's row while it waits for those.
--
-- What is taken out is found by the board's own walk (bbcode_walk), so it agrees with acts_quote_guard at any depth and with any tag: each opener that names such a post is renamed in turn to an id of no post, every other quote
-- is called forged (a counterfeit, which the walk leaves in place), and what the walk then cuts from the words is that quote. A forged quote of a stopped post is taken out too, though the guard would let it by.
--
-- On a live server: one new function and two replaced, no table is altered or locked. The chatter function that is deployed calls write_staff_act as before, and its replies hold no quotes, so nothing here changes what it
-- writes. Masks: which posts carry a No quote is public. Ways out: no state is added. Cost: words with no `[quote=` cost nothing; with one, a walk of the words and an index probe for each post quoted, and a walk more for each
-- quote taken out.

begin;

-- ---- 1. without_unquotable ----

-- The words without their quotes of posts under a live No quote (no_quote_on). Words with none of those come back as given, byte for byte. A quote goes from its opener to its closer, with the line break after it where it
-- began a line, and no more than one blank line is left where it stood. A quote that no `[/quote]` closes (it runs to the end, or an outer tag's closer ends it) loses its opener alone, so that nothing written after it goes
-- with it. A post that would be left with no words of its own (its quotes were all it had) keeps the quotes' words and loses only their tags: a paid answer is never written blank.
create function public.without_unquotable(body text) returns text
language plpgsql
set search_path = public, pg_temp
as $$
declare
  marker constant uuid := gen_random_uuid();   -- an id of no post
  uuid_shape constant text := '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
  bare boolean := false;                        -- the second go, tags alone
  left_ text;
  quoted uuid[];
  stopped uuid[];
  tok text;
  at integer;
  cut integer;
  head text;
  tail text;
  found_one boolean;
  trial record;
begin
  if body is null or body !~* '\[quote=' then return body; end if;
  loop
    left_ := body;
    loop
      select w.quotes::uuid[] into quoted from bbcode_walk(left_, null) w;
      stopped := array(select u.x from unnest(quoted) u(x) where exists (select 1 from no_quote_on(u.x)));
      exit when cardinality(stopped) = 0;
      -- The walk drops U+FDD1 before it reads, so the words are cut without it too.
      left_ := replace(left_, chr(64977), '');
      at := 1;
      found_one := false;
      -- The walk's own tokens. A token that names a stopped post is a quote only where the walk says so (not in code or noparse).
      for tok in select coalesce(m[1], m[2]) from regexp_matches(left_, '(\[[^\[\]]*\])|([^\[]+|\[)', 'g') with ordinality r(m, o) order by r.o loop
        if tok ~* '^\[quote=.*\]$' and coalesce(bbcode_plain_quote_act(substr(tok, 7, length(tok) - 7))::uuid = any (stopped), false) then
          select w.unquoted, w.quotes into trial
          from bbcode_walk(left(left_, at - 1) || regexp_replace(tok, uuid_shape, marker::text) || substr(left_, at + length(tok)), null, quoted) w;
          if marker::text = any (trial.quotes) then
            found_one := true;
            exit;
          end if;
        end if;
        at := at + length(tok);
      end loop;
      exit when not found_one;
      cut := length(left_) - length(trial.unquoted);
      head := left(left_, at - 1);
      if right(substr(left_, at, cut), 8) ilike '[/quote]' then
        tail := substr(left_, at + cut);
        if bare then head := head || substr(left_, at + length(tok), cut - length(tok) - 8); end if;
      else
        tail := substr(left_, at + length(tok));
      end if;
      if not bare then
        if head = '' or right(head, 1) = E'\n' then tail := regexp_replace(tail, '^\r?\n', ''); end if;
        if head !~ '\S' then
          tail := regexp_replace(tail, '^[\r\n]+', '');
        elsif tail !~ '\S' then
          head := regexp_replace(head, '[\r\n]+$', '');
          tail := regexp_replace(tail, '^[\r\n]+', '');
        elsif regexp_count(substring(head from '[\r\n]*$') || substring(tail from '^[\r\n]*'), '\n') > 2 then
          head := regexp_replace(head, '[\r\n]+$', '') || E'\n\n';
          tail := regexp_replace(tail, '^[\r\n]+', '');
        end if;
      end if;
      left_ := head || tail;
    end loop;
    -- Words of its own: anything but tags and blanks. An [hr] draws a line, so it is not blank.
    exit when bare or regexp_replace(left_, '\[(?!hr\])/?[a-z*]+(=[^\[\]]*)?\]', '', 'gi') ~ '\S';
    bare := true;
  end loop;
  return left_;
end $$;
revoke all on function public.without_unquotable(text) from public, anon, authenticated, service_role;

-- ---- 2. write_staff_act (0698) ----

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

-- ---- 3. outcome_quote (0452) ----

CREATE OR REPLACE FUNCTION public.outcome_quote(target uuid, room integer)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  most constant integer := 280;                       -- engine/bbcode/outcome-quote.ts OUTCOME_QUOTE_MOST
  cutc constant text := E'﷐';                    -- bbcode_walk's cut mark
  v record;
  src text;
  s text;
  w text;
  r text;
  lim integer;
  vbody text;
  tail text;
  m text[];
  depth integer;
begin
  if target is null or room is null or room < 1 then return null; end if;
  -- A live No quote: the quote could not be written without the post being refused (acts_quote_guard), and write_staff_act drops the target the same way.
  if exists (select 1 from no_quote_on(outcome_quote.target)) then return null; end if;
  -- The current version, in the order quote_forged reads them: the latest edit that is not hidden, else the Act itself. A version's source is the walk of its words the forged-quote check holds a quote to.
  for v in
    select x.id from (
      select e.id, 1 as ord, e.created_at from acts e where e.kind = 'edit' and e.target_act_id = outcome_quote.target
      union all select a.id, 0, a.created_at from acts a where a.id = outcome_quote.target and a.kind in ('post', 'spin', 'move')) x
    order by x.ord desc, x.created_at desc, x.id desc
  loop
    continue when version_hidden(v.id, outcome_quote.target);
    select q.source into src from quote_sources q where q.act = v.id;
    select a.payload ->> 'body' into vbody from acts a where a.id = v.id;
    exit;
  end loop;
  if src is null then return null; end if;
  -- The words stop at a cut mark (a quote's own cut inside the version): a cut is no word, and a quote cannot hold it.
  s := btrim(split_part(src, cutc, 1), ' ');
  -- They open at the target's own words: where the version opens (after whitespace) with a [quote...]...[/quote], that quote's words are dropped from the front and the quote is of what follows, as long as what follows is still a
  -- verbatim run of the source, so it is not forged (engine/bbcode/outcome-quote.ts withoutLeadingQuote, the same depth count). Nothing after it, or no verbatim run, leaves the words as they stand.
  if vbody ~* '^[[:space:]]*\[quote(=[^\]]*)?\]' then
    depth := 0;
    tail := vbody;
    loop
      m := regexp_match(tail, '^(.*?)(\[(/)?quote(=[^\]]*)?\])', 'i');
      exit when m is null;
      tail := substr(tail, length(m[1]) + length(m[2]) + 1);
      depth := depth + case when m[3] is null then 1 else -1 end;
      if depth = 0 then
        select w.source into r from bbcode_walk(tail, null, '{}', true) w;
        r := btrim(split_part(coalesce(r, ''), cutc, 1), ' ');
        if r <> '' and strpos(src, r) > 0 then s := r; end if;
        exit;
      end if;
    end loop;
  end if;
  if s = '' then return null; end if;
  lim := least(most, room);
  loop
    if length(s) <= lim then
      w := s;
    else
      -- The first `lim` characters cut at a word: from the last space of the first lim + 1 (a space just past the cut leaves the whole), else hard where there is no space.
      w := left(s, lim + 1);
      if strpos(w, ' ') > 0 then w := regexp_replace(w, ' [^ ]*$', ''); else w := left(s, lim); end if;
      w := btrim(w, ' ');
      if w = '' then w := left(s, lim); end if;
      w := w || '…';
    end if;
    -- Wrapped where it would read as a tag or as a mention (asTyped, engine/bbcode/quoted.ts; mention_ids is the parser's mention grammar).
    r := case when w ~* '\[/?[a-z*]' or exists (select 1 from mention_ids(w)) then '[noparse]' || regexp_replace(w, '(\[/noparse)\]', '\1[/noparse][noparse]]', 'gi') || '[/noparse]' else w end;
    exit when length(r) <= room;
    lim := lim - (length(r) - room);
    if lim < 1 then return null; end if;
  end loop;
  return '[quote=' || outcome_quote.target::text || ']' || r || E'[/quote]\n';
end $function$;

commit;
