-- The Banlist entry of a play's ban (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 5; design docs/plans/2026-12-21-loser-leaves-town-design.md).
-- A ban that names a play (0507) has no infraction, so it owed no entry and nothing could state one. It owes one now, to whoever hears its appeal (0508): a code line from the instance's words for a loss or a tie, and under it the
-- poster's own line. Each function here but ban_duel is copied whole from its latest definition on main (taken from a replayed database), with only the change named.
--
--   1. ban_duel             new: a play's ban's match from the banned character's side, in the words a reader sees. The head and the pending list both read it, so the two cannot differ. No API role runs it.
--   2. play_ban             writes the bans_owed row, to appeal_hearer, where there is one.
--   3. ban_entry_head       a play's ban's line is copy.banlistDuelTied or copy.banlistDuelLost, filled from ban_duel and linking the post the play was played from. A ban from the bar's is as it was.
--   4. pending_ban_entries  lists a play's ban, with no rule and one more column, `duel`. The return type changes, so it is dropped and made again with its grants.
--   5. post_ban_entry       a play's ban posts the head, and the model's line where there is one: no stock line, which says a bar filled, and no quote. For both kinds, `{banned}` in the model's line is filled, as the prompt says it is
--                           (until now nothing filled it, and the entry showed the braces).
--
-- Ways out: the entry is no state a player is in. A ban that owes one has it posted by the staff run, else by a ruling on its appeal or by the tick's grace, and the ban ends as 0507 says whether or not it was posted.
-- Masks: the card, both characters and both sums are in the ban's public payload already, and no owner is read. Busy instance: one row in bans_owed for each ban, and each read is a few primary-key probes for each open row.
-- Cost: no model call here; the staff run's one light call for each entry, under the owed lines' day.

create function ban_duel(payload jsonb) returns jsonb language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('card', coalesce(k.name, s.card), 'against', o.name, 'amount', s.own, 'against_amount', s.theirs, 'tied', s.own = s.theirs)
  from (
    select d ->> 'card' as card,
      (d ->> case when caster then 'target' else 'caster' end)::uuid as against,
      (d ->> case when caster then 'caster_amount' else 'target_amount' end)::numeric::integer as own,
      (d ->> case when caster then 'target_amount' else 'caster_amount' end)::numeric::integer as theirs
    from (select ban_duel.payload -> 'duel' as d, ban_duel.payload ->> 'character' = ban_duel.payload #>> '{duel,caster}' as caster) x
  ) s
  join characters o on o.id = s.against
  left join card_kinds k on k.key = s.card
$$;
comment on function ban_duel(jsonb) is 'A play''s ban''s match as its payload holds it, from the banned character''s side: the card''s name (its key where the catalog has none), the other side''s name, both sums in hundredths of Aura, and whether they tied.';
revoke execute on function ban_duel(jsonb) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.play_ban(who uuid, play uuid, days integer, caster_amount integer, target_amount integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_variable
declare
  k acts%rowtype;
  at timestamptz;
  ends timestamptz;
  made uuid;
  season_no integer;
  hearer text;
begin
  if days is null or days < 1 then raise exception 'a play''s ban is at least 1 day, not %', coalesce(days::text, 'nothing') using errcode = '22023'; end if;
  select a.* into k from acts a join card_kinds c on c.key = a.payload ->> 'card' where a.id = play and a.kind = 'card' and c.duel is not null;
  if not found then raise exception 'a play''s ban names the play of a card with a duel' using errcode = 'P0002'; end if;
  if who is null or who::text not in (k.character::text, coalesce(k.payload ->> 'character', '')) then raise exception 'a play''s ban is of one of the play''s two characters' using errcode = '22023'; end if;
  -- The character's row, as infract and a heart take it: a ban, a filing and an unban on one character go one after the other. A caller that bans both sides takes both rows first, in id order.
  perform 1 from characters c where c.id = who and c.staff is null for no key update;
  if not found then raise exception 'a staff character is never banned' using errcode = '22023'; end if;
  at := clock_timestamp();
  ends := at + make_interval(days => days);
  season_no := coalesce((select max(s.number) from seasons s), 0);
  perform set_config('kayfabb.warn_writer', 'on', true);
  insert into acts (character, kind, thread, payload, created_at)
  values (null, 'ban', k.thread, jsonb_build_object('character', who, 'days', days, 'until', ends, 'season', season_no, 'play_act', k.id,
    'duel', jsonb_build_object('card', k.payload ->> 'card', 'caster', k.character, 'target', k.payload ->> 'character', 'caster_amount', caster_amount, 'target_amount', target_amount)), at)
  returning id into made;
  perform set_config('kayfabb.warn_writer', '', true);
  perform write_alert(who, 'ruling', 'ban', made, null);
  -- The ban owes its entry (Task 5) to whoever would hear its appeal, asked once the ban is there to be asked about. With no one to hear it, it owes none.
  hearer := appeal_hearer(made);
  if hearer is not null then insert into bans_owed (ban_act, staff, season) values (made, hearer, season_no); end if;
  return jsonb_build_object('ban', made, 'until', ends);
end $function$;

CREATE OR REPLACE FUNCTION public.ban_entry_head(ban uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select fill_tokens(c.value ->> 'banlistEntry', jsonb_build_object(
    'character', ch.name,
    'days', b.payload ->> 'days',
    'rule', coalesce(punishment_words((b.payload ->> 'infraction_act')::uuid), ''),
    'post', '/t/' || p.thread::text || '#post-' || coalesce(p.seq::text, '')))
  from acts b
  join characters ch on ch.id = (b.payload ->> 'character')::uuid
  join acts i on i.id = (b.payload ->> 'infraction_act')::uuid
  join acts p on p.id = (i.payload ->> 'about_act')::uuid
  join settings c on c.key = 'copy'
  where b.id = ban_entry_head.ban and b.kind = 'ban'
    and jsonb_typeof(c.value -> 'banlistEntry') = 'string' and btrim(c.value ->> 'banlistEntry') <> ''
    and ban_from_bar(b.payload)
  union all
  -- A play's ban: the loss's words or the tie's, linking the post the play was played from. The sums are hundredths, said as Aura.
  select fill_tokens(w.words, jsonb_build_object(
    'character', ch.name,
    'days', b.payload ->> 'days',
    'card', d.duel ->> 'card',
    'against', d.duel ->> 'against',
    'amount', to_char((d.duel ->> 'amount')::numeric / 100.0, 'FM999999990.00'),
    'againstAmount', to_char((d.duel ->> 'against_amount')::numeric / 100.0, 'FM999999990.00'),
    'post', '/t/' || p.thread::text || '#post-' || coalesce(p.seq::text, '')))
  from acts b
  join characters ch on ch.id = (b.payload ->> 'character')::uuid
  join acts k on k.id = (b.payload ->> 'play_act')::uuid
  join acts p on p.id = k.target_act_id
  cross join lateral (select ban_duel(b.payload) as duel) d
  join settings c on c.key = 'copy'
  cross join lateral (select c.value -> case when (d.duel ->> 'tied')::boolean then 'banlistDuelTied' else 'banlistDuelLost' end as words_value) v
  cross join lateral (select case when jsonb_typeof(v.words_value) = 'string' then v.words_value #>> '{}' end as words) w
  where b.id = ban_entry_head.ban and b.kind = 'ban' and not ban_from_bar(b.payload) and btrim(w.words) <> ''
$function$;

drop function pending_ban_entries(integer);
CREATE FUNCTION public.pending_ban_entries(most integer)
 RETURNS TABLE(ban_act uuid, staff text, banned_id uuid, banned text, days integer, rule text, season integer, post_act uuid, thread uuid, board uuid, board_name text, board_premise text, owed_at timestamp with time zone, duel jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select o.ban_act, o.staff, ch.id, ch.name, (b.payload ->> 'days')::integer, case when ban_from_bar(b.payload) then punishment_words((b.payload ->> 'infraction_act')::uuid) end, o.season, p.id, p.thread, t.board, bn.name, bn.premise, o.at,
    case when not ban_from_bar(b.payload) then ban_duel(b.payload) end
  from bans_owed_open u
  join bans_owed o on o.ban_act = u.ban_act
  join acts b on b.id = o.ban_act
  join characters ch on ch.id = (b.payload ->> 'character')::uuid
  -- The entry's post: the one that tipped the bar, or the one the play was played from. A ban names exactly one of the two.
  left join acts i on i.id = (b.payload ->> 'infraction_act')::uuid
  left join acts k on k.id = (b.payload ->> 'play_act')::uuid
  join acts p on p.id = coalesce((i.payload ->> 'about_act')::uuid, k.target_act_id)
  join threads t on t.id = p.thread
  left join boards_now bn on bn.id = t.board
  where u.at > now() - make_interval(mins => owed_grace_minutes())
  order by u.at, u.ban_act
  limit greatest(pending_ban_entries.most, 0)
$function$;
revoke execute on function pending_ban_entries(integer) from public, anon, authenticated;
grant execute on function pending_ban_entries(integer) to service_role;

CREATE OR REPLACE FUNCTION public.post_ban_entry(ban uuid, line text, source text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o bans_owed%rowtype;
  held outcome_posts%rowtype;
  head text;
  said text;
  src text := post_ban_entry.source;
  lines jsonb;
  mod_id uuid;
  banned text;
  missing text;
  tipped uuid;
  made jsonb;
  from_bar boolean;
  entry_key text;
begin
  if src is null or src not in ('model', 'stock') then raise exception 'an entry is the model''s or the stock''s, not %', coalesce(src, 'nothing') using errcode = '22023'; end if;
  select * into o from bans_owed b where b.ban_act = post_ban_entry.ban;
  if not found then return jsonb_build_object('posted', false, 'existing', false, 'owed', false); end if;
  select * into held from outcome_posts x where x.about_act = post_ban_entry.ban;
  if found then return jsonb_build_object('posted', false, 'existing', true, 'post', held.post_act); end if;
  head := ban_entry_head(post_ban_entry.ban);
  select b.payload into made from acts b where b.id = post_ban_entry.ban;
  from_bar := ban_from_bar(made);
  -- The words this ban's head is made of, so a refusal names the key that is missing.
  entry_key := case when from_bar then 'banlistEntry' when (ban_duel(made) ->> 'tied')::boolean then 'banlistDuelTied' else 'banlistDuelLost' end;
  -- The post that tipped the bar (the infraction's about_act): what the entry quotes, in another thread. A play's ban has no infraction, so its entry quotes nothing.
  tipped := (select (i.payload ->> 'about_act')::uuid from acts b join acts i on i.id = (b.payload ->> 'infraction_act')::uuid where b.id = post_ban_entry.ban);
  select string_agg(k, ' and ') into missing from (values ('banlistThreadTitle'), (entry_key)) w(k)
  where not exists (select 1 from settings s where s.key = 'copy' and jsonb_typeof(s.value -> w.k) = 'string' and btrim(s.value ->> w.k) <> '');
  if missing is not null or head is null then
    -- The words are the instance's to give: without them nothing is posted and nothing is opened, and the ban stands.
    perform pg_advisory_xact_lock(hashtextextended('kayfabb.outcome.' || post_ban_entry.ban::text, 0));
    insert into outcome_posts (about_act, kind, visit_act, source, error)
    values (post_ban_entry.ban, 'banned', null, src, left('the instance gives no words for copy.' || coalesce(missing, entry_key) || '; seed them', 500))
    on conflict (about_act) do nothing;
    -- Where a writer got there first (a race), its row stands and that is the answer, as the early return above gives it.
    if not found then
      select * into held from outcome_posts x where x.about_act = post_ban_entry.ban;
      return jsonb_build_object('posted', false, 'existing', true, 'post', held.post_act);
    end if;
    return jsonb_build_object('posted', false, 'existing', false, 'error', 'no words');
  end if;
  if src = 'model' then said := left(btrim(coalesce(line, ''), E' \t\n\r\f\v'), 280); end if;
  if src = 'model' and nullif(said, '') is null then src := 'stock'; said := null; end if;
  banned := (select c.name from characters c where c.id = (made ->> 'character')::uuid);
  -- `{banned}` in the model's line is the banned character's name, filled after the cut so the cut never lands in a name.
  if src = 'model' then said := fill_tokens(said, jsonb_build_object('banned', coalesce(banned, ''))); end if;
  -- A play's ban has no stock line: every `banEntry` line says a bar was full. The head is the entry.
  if src = 'stock' and from_bar then
    lines := stock_lines('banEntry', o.staff);
    mod_id := (select c.id from characters c where c.staff = o.staff);
    if jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) > 0 and jsonb_typeof(lines -> 0) = 'string' then
      said := fill_tokens(lines ->> concession_line_index(post_ban_entry.ban, jsonb_array_length(lines)), jsonb_build_object('mod', coalesce((select c.name from characters c where c.id = mod_id), ''), 'banned', coalesce(banned, '')) || pronoun_tokens('mod', mod_id));
    end if;
  end if;
  return post_outcome(post_ban_entry.ban, 'banned', null, o.staff, null, tipped, head || case when said is not null then E'\n\n' || said else '' end, src, o.season);
end $function$;
