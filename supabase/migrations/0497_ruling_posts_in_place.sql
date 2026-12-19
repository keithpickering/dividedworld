-- A move's ruling posts where the move stands (issue #1994; the owner's answer), the move's thread a staff thread or a player's. Since 0496_move_places.sql a move may land in the thread that sparked it, and close_appeal posted a move's
-- ruling only where the thread was a staff thread (0451), so a ruling on a move in a player's thread left its outcome as the Lens line alone and an overturn's end line owed.
--
-- close_appeal posts the ruling of a move quoting the move, in the move's thread, unless that thread is the announcements archive: the thread the setting `systemAnnouncements` names, where every move landed before 0437_move_threads.sql
-- and which since "takes nothing new and stays listed, an archive". That guard was the only thing the old staff_placed test did for a move; it is narrowed to exactly that thread (setting_thread('systemAnnouncements'), one setting
-- probe and a keyed read) and no longer asks whether a thread is a staff thread. The other threads a move can stand in all take a new Act: a staff thread, a player's thread, and a player's thread an admin later moved to
-- the system board (the staff write there as they always did). A thread whose board is closed, or one the hearing Mod is locked out of, takes nothing: post_outcome's write is refused inside its own block, the outcome_posts row
-- records the error, and the end line is owed as today (posted stays false). The one-post rule is as before: where the outcome post was posted an overturn or an expiry says no end line of its own. post_outcome is unchanged.
--
-- Latest definition copied whole: close_appeal (0451_outcome_posts.sql), changed only at that guard and the comment above it.
-- Masks: the guard reads the thread's id and one setting; nothing here reads an owner, a class or a reactor, and a post lands in a thread whoever owns the move's target. A busy instance: one extra keyed read for each move ruling.
-- Append-only: the post is a new Act beside the ruling. Ways out: a ruling that cannot post leaves the ruling Act and its `line`, which the Lens shows, and the end line is owed; nothing waits.
-- The test that drives it red is supabase/tests/0497-ruling-posts-in-place.sql.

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
  perform write_alert(ap.character, 'ruling', 'appealAnswered', written, null);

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
