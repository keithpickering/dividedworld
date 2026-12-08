-- The staff recap, step 1, Task 3 (docs/plans/2026-12-04-staff-recap-plan.md; design docs/plans/2026-12-04-staff-recap-design.md, sections 4 to 7 and 10): the append-only table of a persona's days and the reads and write the recap runs on.
--
--   staff_days         one row for each persona and meeting: the window, the four crowd counts, the weight, the outcome (written, quiet or failed) and, for a written day, its stance, `about` and reason, its diary entry and its loose ends.
--                      Append-only by its own trigger pair (`enable always`, as post_reaction_kinds in 0359). Row security on and every API role revoked: only the definer functions below reach it.
--   staff_day_record   a persona's day, from its last window to this slot: its Acts as the board shows them (each with its plays, reactions and answers), the threads it acted in, the crowd by quadrant, the counts the quiet test reads.
--   site_activity      the window's public posts and the median day since the season began (the pivotal test's two site numbers).
--   staff_day_last     where a persona's next window starts and the time its notes are read from.
--   apply_recap        the row and, for a written day, the memory and profile versions, in one transaction; a second call for the same persona and meeting writes nothing and answers false.
--   staff_diary        a persona's last written days, each item's Act read from the board as it shows it now.
--   staff_loose_ends   the newest written day's loose ends with their facts (when raised, how long carried, who answered, the last day).
--   staff_day_done     whether a persona has a row for a meeting (a resumed run skips it).
--   arc_for_meeting    gains `unlockedAt` on each beat (the time of the event that unlocked it), which the recap's weight reads: "a beat unlocked in the window".
--
-- Latest definitions copied: arc_for_meeting (0447_arc_lead_ins_aftermath.sql), with `unlockedAt` added to each beat and nothing else changed. apply_meeting (0448_arc_announcements.sql)'s memory filter (public_entries over the opinions and
-- the grudges) and its profile insert (interests, favorites kept to uuids of public characters once each in order, mood, signature) are copied into apply_recap, line for line. The excerpt expression is digest_boss_reactions' (0464_digest_parts.sql):
-- `left(current_payload ->> 'body', digestExcerptChars)`. A post's plays and reactions come from post_extras (0426), the one read the thread reader's posts, the digest and these all take them from, so the engine's playLine and
-- reactionLine render them unchanged; it is called here as the digest's functions call it, and not copied.
--
-- Masks (CLAUDE.md, "A response never proves a private fact"; design section 10): the reads take what the board shows from acts_public (a hidden Act, a face-down card, a withheld total read as the board shows them), reaction_tallies_open and post_extras,
-- and from `reactions` the Act, the kind and the time of a reaction, in a count by the kind's quadrant: never reactor_character, reactor_account, a character's owner or a class. The test file holds it twice: no body of these functions names
-- any of them, and the record answers the same with every reactor swapped. A post whose totals are under a live totals veil is left out of the day's counts (the test totals_withheld reads for a stranger: post_veils_live, veil 'totals') and
-- shows no reactions. A loose end's answer is another character's post, judged by character, never by account. Everything is for the service role alone; no Realtime publication is added and nothing here is in a payload a player reads.
--
-- Ways out: a persona's days are its own record, and no player, character or post is put in a state by them. A failed day leaves its diary, memory and profile as they were and the next window starts where the last written or quiet day ended
-- (staff_day_last), so a failed day is read by the next. A loose end leaves the list by itself after `days` days with no answer (staff_loose_ends), and a persona that names it again keeps it while another character answers.
--
-- A busy instance: a day's cost grows with the persona's own Acts of the window and the caps given (threadsMost, postsMost, repliesMost), never with players or the site's Acts. The Acts of the window are one range of the persona's own index
-- (acts_character), probed one by one in acts_public; each Act's answers are the posts after it in its thread (the thread's index) or quoting it (quote_refs_quoted), the newest repliesMost of them, probed in acts_public in order and
-- stopping at the cap; a thread's posts of the window are one range of its index; the crowd is every post, spin and update Act the persona has ever written (its lifetime Acts, not only the window's) each probed once in reactions (act, created_at) for the window's reactions, an index probe each, and in post_veils (post, veil, ends_at) for its veil. Two reads grow with something else, and are bounded
-- by it: `answered` joins the window's posts to the threads the persona acted in, and site_activity reads the public posts from the season's first whole day (or the window's start, if earlier) to `until` in one scan once a run, for the window's count and the median, so a run costs the season's posts once. staff_loose_ends reads the newest answer since each Act (one shown post, however busy the
-- thread) for at most looseEndsMost Acts a day. The primary key (staff, meeting) with meetings.slot serves "the latest rows of a persona".

-- ======================================================================================== the table ====
create table staff_days (
  staff text not null references characters (staff),
  meeting bigint not null references meetings (id),
  at timestamptz not null default now(),
  since timestamptz not null,
  until timestamptz not null check (until > since),
  excited_positive integer not null check (excited_positive >= 0),
  excited_negative integer not null check (excited_negative >= 0),
  calm_positive integer not null check (calm_positive >= 0),
  bored_negative integer not null check (bored_negative >= 0),
  weight text not null check (weight in ('quiet', 'ordinary', 'pivotal')),
  outcome text not null check (outcome in ('written', 'quiet', 'failed')),
  stance text check (stance in ('listen', 'doubleDown', 'shrug')),
  about uuid references acts (id),
  reason text check (char_length(reason) between 1 and 200),
  -- engine/system/recap.ts's Entry: { items: [{ act, line }], feeling } and LooseEnd[]: [{ act, line }].
  entry jsonb check (entry is null or jsonb_typeof(entry) = 'object'),
  loose jsonb check (loose is null or jsonb_typeof(loose) = 'array'),
  primary key (staff, meeting),
  check ((outcome = 'written') = (stance is not null)),
  check ((outcome = 'written') = (entry is not null)),
  check (outcome = 'written' or (about is null and reason is null and loose is null))
);

create function staff_days_append_only() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'a persona''s day is never edited or removed (%); the next day is a new row', tg_op using errcode = '55000';
end $$;
create trigger staff_days_no_update before update or delete on staff_days for each row execute function staff_days_append_only();
create trigger staff_days_no_truncate before truncate on staff_days for each statement execute function staff_days_append_only();
-- Always: a session in replica mode, as a restore with triggers disabled runs, fires them too.
alter table staff_days enable always trigger staff_days_no_update;
alter table staff_days enable always trigger staff_days_no_truncate;
alter table staff_days enable row level security;
revoke all on staff_days from public, anon, authenticated, service_role;
revoke execute on function staff_days_append_only() from public, anon, authenticated, service_role;

-- ================================================================================================ helpers ====
-- The digest's excerpt of an Act's words (digest_boss_reactions, 0464): the first `n` characters of the shown payload's body, null where it has none. The one place these reads cut a body, so that no function that reads the log itself names
-- a body (0164-conduct-leaks.sql holds the list of functions that do). For no API role.
create function staff_excerpt(shown jsonb, n integer) returns text
language sql immutable set search_path = public, pg_temp as $$
  select left(staff_excerpt.shown ->> 'body', staff_excerpt.n)
$$;
revoke execute on function staff_excerpt(jsonb, integer) from public, anon, authenticated, service_role;

-- The plays and the public reactions of the posts given, as post_extras gives them (at most 200 a call, so asked in chunks): one object keyed by the post's id, each { plays, reactions }. A post the board does not show has
-- the entry of nothing. For no API role.
create function staff_extras(ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  i integer := 1;
  n integer := coalesce(cardinality(staff_extras.ids), 0);
  ex jsonb := '[]'::jsonb;
begin
  while i <= n loop
    ex := ex || post_extras(staff_extras.ids[i : i + 199]);
    i := i + 200;
  end loop;
  return coalesce((select jsonb_object_agg(e.x ->> 'post', jsonb_build_object('plays', e.x -> 'plays', 'reactions', e.x -> 'reactions')) from jsonb_array_elements(ex) e(x)), '{}'::jsonb);
end $$;
revoke execute on function staff_extras(uuid[]) from public, anon, authenticated, service_role;

-- The answers to an Act, newest first, at most `most` of them (all when null): the public posts by other characters, made before `upto`, that quote it or come after it in its thread, each with its author's public name, the
-- digest's excerpt of its words and whether it quotes the Act. The candidates are read from the log's own indexes (the thread's seq index, quote_refs_quoted) as ids and times only, put in time order, and probed in acts_public one
-- at a time, so a read that stops at `most` stops at `most` shown posts however many posts the thread has (a plan that joined the view to the candidates read every candidate: 44,000 buffers for 8 answers of a 4,000-post thread). For no API role.
create function staff_answers(of_act uuid, upto timestamptz, most integer)
returns table (answer uuid, by_character uuid, by_name text, answered_at timestamptz, words text, quotes boolean)
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  chars integer := (setting('digestExcerptChars'))::integer;
  me record;
  cand record;
  v record;
  nm text;
  n integer := 0;
begin
  select x.thread, x.seq, x.character into me from acts x where x.id = staff_answers.of_act;
  if not found then return; end if;
  for cand in
    select u.id from (
      select p.id, p.created_at from acts p
      where p.thread = me.thread and p.kind = 'post' and p.seq > me.seq and p.created_at < staff_answers.upto and p.character <> me.character
      union
      select p.id, p.created_at from quote_refs q join acts p on p.id = q.act
      where q.quoted = staff_answers.of_act and p.kind = 'post' and p.created_at < staff_answers.upto and p.character <> me.character
    ) u
    order by u.created_at desc, u.id desc
  loop
    select a.id, a.character, a.created_at, a.current_payload into v from acts_public a where a.id = cand.id and a.kind = 'post' and a.hidden is not true;
    if not found then continue; end if;
    select c.name into nm from characters_public c where c.id = v.character;
    if not found then continue; end if;
    answer := v.id; by_character := v.character; by_name := nm; answered_at := v.created_at;
    words := staff_excerpt(v.current_payload, chars);
    quotes := exists (select 1 from quote_refs q where q.act = v.id and q.quoted = staff_answers.of_act);
    return next;
    n := n + 1;
    if staff_answers.most is not null and n >= staff_answers.most then return; end if;
  end loop;
end $$;
revoke execute on function staff_answers(uuid, timestamptz, integer) from public, anon, authenticated, service_role;

-- The shape of a persona's Acts in a record, in the order given: { act, kind, thread, title, seq, at, text, reactions, plays, answers }. An Act the board does not show is left out. For no API role.
create function staff_act_shapes(ids uuid[], upto timestamptz, replies_most integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  chars integer := (setting('digestExcerptChars'))::integer;
  ex jsonb := staff_extras(staff_act_shapes.ids);
  res jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('act', v.id, 'kind', v.kind, 'thread', v.thread, 'title', tl.title, 'seq', v.seq, 'at', v.created_at,
      'text', case when v.current_payload ? 'body' then staff_excerpt(v.current_payload, chars) end,
      'reactions', coalesce(ex -> v.id::text -> 'reactions', '{}'::jsonb),
      'plays', coalesce(ex -> v.id::text -> 'plays', '[]'::jsonb),
      'answers', coalesce((select jsonb_agg(jsonb_build_object('act', s.answer, 'character', s.by_character, 'name', s.by_name, 'at', s.answered_at, 'text', s.words, 'quotes', s.quotes)
                                           order by s.answered_at desc, s.answer desc)
                           from staff_answers(v.id, staff_act_shapes.upto, staff_act_shapes.replies_most) s), '[]'::jsonb)) order by g.n), '[]'::jsonb)
  into res
  from unnest(staff_act_shapes.ids) with ordinality g(id, n)
  cross join lateral (select a.id, a.kind, a.thread, a.seq, a.created_at, a.current_payload from acts_public a where a.id = g.id and a.hidden is not true offset 0) v
  left join lateral (select l.title from thread_list l where l.id = v.thread) tl on true;
  return res;
end $$;
revoke execute on function staff_act_shapes(uuid[], timestamptz, integer) from public, anon, authenticated, service_role;

-- ========================================================================================= the record ====
-- A persona's day: [since, until). `caps` is { threadsMost, postsMost, repliesMost }, each a whole number of at least 1. A staff key that names no debuted character reads an empty record.
create function staff_day_record(of_staff text, since timestamptz, until timestamptz, caps jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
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

  -- Its Acts of the window the board shows, oldest first.
  act_ids := coalesce(array(
    select a.id from acts a
    cross join lateral (select p.id from acts_public p where p.id = a.id and p.hidden is not true offset 0) v
    where a.character = me and a.kind <> 'edit' and a.created_at >= staff_day_record.since and a.created_at < staff_day_record.until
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
end $$;
revoke execute on function staff_day_record(text, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function staff_day_record(text, timestamptz, timestamptz, jsonb) to service_role;

-- ================================================================================================ the site ====
-- The window's public posts and the median count of public posts in a whole UTC day from the season's start (the first whole day is the first midnight at or after it) to the start of `until`'s day; a day with none counts 0, and
-- the median is 0 when there is no whole day yet.
create function site_activity(since timestamptz, until timestamptz, season_start timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  posts integer;
  med numeric;
  s timestamp := site_activity.season_start at time zone 'UTC';
  first_day timestamp;
  stop_day timestamp := date_trunc('day', site_activity.until at time zone 'UTC');
begin
  if site_activity.since is null or site_activity.until is null or site_activity.until <= site_activity.since or site_activity.season_start is null then
    raise exception 'activity covers a window that ends after it starts, in a season that has begun' using errcode = '22023';
  end if;
  first_day := case when date_trunc('day', s) = s then s else date_trunc('day', s) + interval '1 day' end;
  -- One scan of the public posts from the earlier of the window's start and the first whole day to `until`; the window's count and the days' counts are both read from it.
  with seen as materialized (
    select p.created_at from acts p
    cross join lateral (select a.id from acts_public a where a.id = p.id and a.hidden is not true offset 0) v
    where p.kind = 'post' and p.created_at >= least(site_activity.since, first_day at time zone 'UTC') and p.created_at < site_activity.until
  ),
  per_day as (
    select date_trunc('day', x.created_at at time zone 'UTC') as day, count(*) as n from seen x
    where x.created_at >= (first_day at time zone 'UTC') and x.created_at < (stop_day at time zone 'UTC') group by 1
  )
  select (select count(*)::integer from seen x where x.created_at >= site_activity.since),
         case when first_day < stop_day then
           coalesce((select percentile_cont(0.5) within group (order by coalesce(c.n, 0))::numeric
                     from generate_series(first_day, stop_day - interval '1 day', interval '1 day') d(day) left join per_day c on c.day = d.day), 0)
         else 0 end
  into posts, med;
  return jsonb_build_object('posts', posts, 'medianDay', med);
end $$;
revoke execute on function site_activity(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function site_activity(timestamptz, timestamptz, timestamptz) to service_role;

-- ============================================================================================ the last day ====
-- Where a persona's next window starts and the time its notes are read from: { until, at } of its newest row (by its meeting's slot) that is not failed, or null.
create function staff_day_last(of_staff text) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('until', d.until, 'at', d.at)
  from staff_days d join meetings m on m.id = d.meeting
  where d.staff = staff_day_last.of_staff and d.outcome <> 'failed'
  order by m.slot desc, d.meeting desc
  limit 1
$$;
revoke execute on function staff_day_last(text) from public, anon, authenticated;
grant execute on function staff_day_last(text) to service_role;

create function staff_day_done(meeting bigint, of_staff text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from staff_days d where d.staff = staff_day_done.of_staff and d.meeting = staff_day_done.meeting)
$$;
revoke execute on function staff_day_done(bigint, text) from public, anon, authenticated;
grant execute on function staff_day_done(bigint, text) to service_role;

-- ================================================================================================ the write ====
-- `day` is { since, until, counts: { excitedPositive, excitedNegative, calmPositive, boredNegative }, weight, outcome, and for a written day: stance, about (an Act of the persona's character or null), reason, entry, loose }.
-- A quiet or failed day writes its row alone; a written day also writes the memory and the profile for that meeting, the memory kept to debuted public characters and the profile's favorites to uuids of public characters (apply_meeting's
-- filters for the Boss). A second call for the same persona and meeting writes nothing and answers false.
create function apply_recap(meeting bigint, of_staff text, day jsonb, memory jsonb, profile jsonb) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  outcome text;
  about_txt text;
  about_id uuid;
  since_t timestamptz;
  until_t timestamptz;
  item jsonb;
  entry_j jsonb;
  loose_j jsonb;
  mem jsonb := apply_recap.memory;
  prof jsonb := apply_recap.profile;
begin
  if jsonb_typeof(apply_recap.day) is distinct from 'object' or jsonb_typeof(apply_recap.day -> 'counts') is distinct from 'object' then
    raise exception 'a day is an object with its counts' using errcode = '22023';
  end if;
  begin
    since_t := (apply_recap.day ->> 'since')::timestamptz; until_t := (apply_recap.day ->> 'until')::timestamptz;
  exception when others then
    since_t := null; until_t := null;
  end;
  if since_t is null or until_t is null or until_t <= since_t or jsonb_typeof(apply_recap.day -> 'since') is distinct from 'string' or jsonb_typeof(apply_recap.day -> 'until') is distinct from 'string' then
    raise exception 'a day''s since and until are timestamps, the second after the first' using errcode = '22023';
  end if;
  outcome := apply_recap.day ->> 'outcome';
  if outcome is null or outcome not in ('written', 'quiet', 'failed') then raise exception 'a day''s outcome is written, quiet or failed' using errcode = '22023'; end if;
  if (apply_recap.day ->> 'weight') is null or (apply_recap.day ->> 'weight') not in ('quiet', 'ordinary', 'pivotal') then raise exception 'a day''s weight is quiet, ordinary or pivotal' using errcode = '22023'; end if;
  if not (setting_whole(apply_recap.day #> '{counts,excitedPositive}', 0) and setting_whole(apply_recap.day #> '{counts,excitedNegative}', 0)
          and setting_whole(apply_recap.day #> '{counts,calmPositive}', 0) and setting_whole(apply_recap.day #> '{counts,boredNegative}', 0)) then
    raise exception 'a day''s counts are whole numbers, at least 0' using errcode = '22023';
  end if;
  if outcome = 'written' then
    if (apply_recap.day ->> 'stance') is null or (apply_recap.day ->> 'stance') not in ('listen', 'doubleDown', 'shrug') then raise exception 'a written day''s stance is listen, doubleDown or shrug' using errcode = '22023'; end if;
    entry_j := apply_recap.day -> 'entry';
    loose_j := coalesce(nullif(apply_recap.day -> 'loose', 'null'::jsonb), '[]'::jsonb);
    if jsonb_typeof(entry_j) is distinct from 'object' or jsonb_typeof(entry_j -> 'items') is distinct from 'array' or jsonb_typeof(loose_j) is distinct from 'array' then
      raise exception 'a written day has an entry with its items and a list of loose ends' using errcode = '22023';
    end if;
    for item in select e.value from jsonb_array_elements(entry_j -> 'items') e loop
      if jsonb_typeof(item) is distinct from 'object' or (item ->> 'act') is null or (item ->> 'act') !~* uuid_re then raise exception 'an entry item names an Act by its id' using errcode = '22023'; end if;
    end loop;
    for item in select e.value from jsonb_array_elements(loose_j) e loop
      if jsonb_typeof(item) is distinct from 'object' or (item ->> 'act') is null or (item ->> 'act') !~* uuid_re then raise exception 'a loose end names an Act by its id' using errcode = '22023'; end if;
      if not exists (select 1 from acts a join characters c on c.id = a.character where a.id = (item ->> 'act')::uuid and c.staff = apply_recap.of_staff) then
        raise exception 'a loose end is not an Act of this persona''s character' using errcode = '22023';
      end if;
    end loop;
    about_txt := nullif(apply_recap.day ->> 'about', '');
    if about_txt is not null then
      if about_txt !~* uuid_re then raise exception 'about names an Act by its id' using errcode = '22023'; end if;
      about_id := about_txt::uuid;
      if not exists (select 1 from acts a join characters c on c.id = a.character where a.id = about_id and c.staff = apply_recap.of_staff) then
        raise exception 'about is not an Act of this persona''s character' using errcode = '22023';
      end if;
    end if;
  else
    entry_j := null; loose_j := null; about_id := null;
  end if;

  insert into staff_days (staff, meeting, since, until, excited_positive, excited_negative, calm_positive, bored_negative, weight, outcome, stance, about, reason, entry, loose)
  values (apply_recap.of_staff, apply_recap.meeting, since_t, until_t,
    (apply_recap.day #>> '{counts,excitedPositive}')::integer, (apply_recap.day #>> '{counts,excitedNegative}')::integer, (apply_recap.day #>> '{counts,calmPositive}')::integer, (apply_recap.day #>> '{counts,boredNegative}')::integer,
    apply_recap.day ->> 'weight', outcome, case when outcome = 'written' then apply_recap.day ->> 'stance' end, about_id, case when outcome = 'written' then nullif(apply_recap.day ->> 'reason', '') end, entry_j, loose_j)
  on conflict on constraint staff_days_pkey do nothing;
  if not found then return false; end if;

  if outcome = 'written' then
    -- Memory is written only when it came, naming only debuted public characters (as apply_meeting does for the Boss).
    if jsonb_typeof(mem) = 'object' then
      mem := jsonb_set(jsonb_set(mem, '{opinions}', public_entries(mem -> 'opinions')), '{grudges}', public_entries(mem -> 'grudges'));
      insert into staff_memory (staff, meeting, body) values (apply_recap.of_staff, apply_recap.meeting, mem);
    end if;
    if jsonb_typeof(prof) = 'object' then
      insert into staff_profiles (staff, meeting, interests, favorites, mood, signature)
      values (apply_recap.of_staff, apply_recap.meeting,
        array(select jsonb_array_elements_text(coalesce(prof -> 'interests', '[]'))),
        array(select f.id from (select case when t.f ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then t.f::uuid end as id, min(t.ord) as ord from jsonb_array_elements_text(coalesce(prof -> 'favorites', '[]')) with ordinality t(f, ord) group by 1) f
          where f.id in (select c.id from characters_public c) order by f.ord),
        coalesce(prof ->> 'mood', ''), coalesce(prof ->> 'signature', ''));
    end if;
  end if;
  return true;
end $$;
revoke execute on function apply_recap(bigint, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function apply_recap(bigint, text, jsonb, jsonb, jsonb) to service_role;

-- =============================================================================================== the diary ====
-- A persona's last `days` written days before `at` (by the slot of each day's meeting), oldest first: { slot, stance, about, reason, feeling, items: [{ line, act }] }. Each item's Act, and `about`, is read from the board now:
-- { kind, character, name, staff, thread, title, seq, at, text } (a card's Act also carries `play`, the play in the plays' shape), or null where the board no longer shows it.
create function staff_diary(of_staff text, days integer, at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  chars integer := (setting('digestExcerptChars'))::integer;
  res jsonb;
begin
  if staff_diary.days is null or staff_diary.days < 1 then return '[]'::jsonb; end if;
  with
  sel as (
    select d.meeting, m.slot, d.stance, d.about, d.reason, d.entry
    from staff_days d join meetings m on m.id = d.meeting
    where d.staff = staff_diary.of_staff and d.outcome = 'written' and m.slot < staff_diary.at
    order by m.slot desc limit staff_diary.days
  ),
  refs as (
    select r.act from (
      select s.about as act from sel s where s.about is not null
      union
      select (i.value ->> 'act')::uuid from sel s cross join lateral jsonb_array_elements(s.entry -> 'items') i
    ) r
  ),
  board as (
    select r.act, v.kind, v.character, c.name, c.staff is not null as is_staff, v.thread, v.seq, v.created_at, v.current_payload, v.target
    from refs r
    cross join lateral (select a.kind, a.character, a.thread, a.seq, a.created_at, a.current_payload, a.target_act_id as target from acts_public a where a.id = r.act and a.hidden is not true offset 0) v
    join characters_public c on c.id = v.character
  ),
  ex as materialized (select staff_extras(array(select distinct b.target from board b where b.kind = 'card' and b.target is not null)) as j),
  shown as (
    select b.act, jsonb_build_object('kind', b.kind, 'character', b.character, 'name', b.name, 'staff', b.is_staff, 'thread', b.thread, 'title', (select l.title from thread_list l where l.id = b.thread), 'seq', b.seq, 'at', b.created_at,
             'text', case when b.current_payload ? 'body' then staff_excerpt(b.current_payload, chars) end)
           || case when b.kind = 'card' then jsonb_build_object('play', (select p.value from ex, jsonb_array_elements(coalesce(ex.j -> b.target::text -> 'plays', '[]'::jsonb)) p where p.value ->> 'play' = b.act::text limit 1)) else '{}'::jsonb end as j
    from board b
  )
  select coalesce(jsonb_agg(jsonb_build_object('slot', s.slot, 'stance', s.stance, 'about', (select x.j from shown x where x.act = s.about), 'reason', s.reason, 'feeling', s.entry ->> 'feeling',
      'items', coalesce((select jsonb_agg(jsonb_build_object('line', i.value ->> 'line', 'act', (select x.j from shown x where x.act = (i.value ->> 'act')::uuid)) order by i.n)
                         from jsonb_array_elements(s.entry -> 'items') with ordinality i(value, n)), '[]'::jsonb)) order by s.slot), '[]'::jsonb)
  into res from sel s;
  return res;
end $$;
revoke execute on function staff_diary(text, integer, timestamptz) from public, anon, authenticated;
grant execute on function staff_diary(text, integer, timestamptz) to service_role;

-- ======================================================================================== the loose ends ====
-- From the newest written day before `at`: each of its loose ends the board still shows, with { act, line, raisedAt, carried, newest, lastDay }. `carried` is the count of the persona's written days (before `at`) whose
-- loose ends name the Act; `newest` ({ name, at }) is staff_answers' newest answer to it since it was raised, before `at`, or null. An end whose newest activity (its newest answer, else the Act) is `days` or more days before `at`
-- is left out, and `lastDay` is true where it would be left out one day later. It reads one answer, never a count: any later post in the thread answers, so a count walked every later post and probed each in acts_public (one
-- end early in a 4,000-post thread: 36,505 buffers and 405 ms a call, on every chatter turn, learnMod, recap and meeting, and such an end never ages out), while the prompt says only whether anyone answered, who last and when.
create function staff_loose_ends(of_staff text, at timestamptz, days integer) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  loose_now jsonb;
  span interval;
  res jsonb;
begin
  if staff_loose_ends.days is null or staff_loose_ends.days < 1 then return '[]'::jsonb; end if;
  span := make_interval(days => staff_loose_ends.days);
  select d.loose into loose_now from staff_days d join meetings m on m.id = d.meeting
  where d.staff = staff_loose_ends.of_staff and d.outcome = 'written' and m.slot < staff_loose_ends.at
  order by m.slot desc limit 1;
  if loose_now is null or jsonb_typeof(loose_now) <> 'array' or jsonb_array_length(loose_now) = 0 then return '[]'::jsonb; end if;
  with
  listed as (
    select distinct on (l.act) l.act, l.line, l.n
    from (select (e.value ->> 'act')::uuid as act, e.value ->> 'line' as line, e.n from jsonb_array_elements(loose_now) with ordinality e(value, n)) l
    order by l.act, l.n
  ),
  base as (
    select b.act, b.line, b.n, v.created_at as raised
    from listed b cross join lateral (select a.created_at from acts_public a where a.id = b.act and a.hidden is not true offset 0) v
  ),
  facts as (
    select b.act, b.line, b.n, b.raised,
           (select count(*) from staff_days d join meetings m on m.id = d.meeting
            where d.staff = staff_loose_ends.of_staff and d.outcome = 'written' and m.slot < staff_loose_ends.at and d.loose @> jsonb_build_array(jsonb_build_object('act', b.act))) as carried,
           (select jsonb_build_object('name', s.by_name, 'at', s.answered_at) from staff_answers(b.act, staff_loose_ends.at, 1) s) as newest
    from base b
  ),
  aged as (
    select f.*, coalesce((f.newest ->> 'at')::timestamptz, f.raised) as activity from facts f
  )
  select coalesce(jsonb_agg(jsonb_build_object('act', a.act, 'line', a.line, 'raisedAt', a.raised, 'carried', a.carried, 'newest', a.newest,
      'lastDay', (staff_loose_ends.at + interval '1 day' - a.activity) >= span) order by a.n), '[]'::jsonb)
  into res from aged a where (staff_loose_ends.at - a.activity) < span;
  return res;
end $$;
revoke execute on function staff_loose_ends(text, timestamptz, integer) from public, anon, authenticated;
grant execute on function staff_loose_ends(text, timestamptz, integer) to service_role;

-- ================================================================================================= the arc ====
-- arc_for_meeting (0447) with each beat's `unlockedAt`: the time of the event that unlocked it (the newest `unlocked` event of the beat, which is the state it stands in), so the recap can say that a beat was unlocked in its window.
-- Everything else as 0447 wrote it. The aftermath beats' events are the persona's own, under the beat's `after:<predecessor>:<key>` name, as arc_latest_states reads them.
create or replace function arc_for_meeting(in_staff text, in_season bigint) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  with st as (select arc_latest_states(in_staff, in_season) as s),
       pr as (select p.staff from arc_predecessor(in_staff, in_season) p where p.seated = in_season)
  select jsonb_build_object(
    'beats', coalesce((select jsonb_agg(x.j order by x.ord)
                       from (select b.ord, jsonb_build_object('key', b.value ->> 'key', 'mini', coalesce((b.value ->> 'mini')::boolean, false),
                                                              'due', beat_is_due(in_staff, in_season, b.value -> 'due'),
                                                              'unlockedAt', (select e.at from arc_beat_events e where e.season = in_season and e.staff = in_staff and e.beat = b.value ->> 'key' and e.event = 'unlocked' order by e.id desc limit 1)) as j
                             from persona_arcs a, jsonb_array_elements(a.beats) with ordinality b(value, ord), st
                             where a.staff = in_staff and st.s ->> (b.value ->> 'key') = 'unlocked'
                             union all
                             select 1000 + b.ord, jsonb_build_object('key', b.value ->> 'key', 'mini', coalesce((b.value ->> 'mini')::boolean, true), 'due', false,
                                                                      'aftermath', true, 'predecessor', pr.staff,
                                                                      'unlockedAt', (select e.at from arc_beat_events e where e.season = in_season and e.staff = in_staff and e.beat = 'after:' || pr.staff || ':' || (b.value ->> 'key') and e.event = 'unlocked' order by e.id desc limit 1))
                             from pr join persona_arcs a on a.staff = pr.staff, jsonb_array_elements(a.aftermath) with ordinality b(value, ord), st
                             where st.s ->> ('after:' || pr.staff || ':' || (b.value ->> 'key')) = 'unlocked') x), '[]'::jsonb),
    'heldBack', to_jsonb(held_back_kinds(in_staff, in_season)),
    'leadIns', to_jsonb(arc_lead_ins(in_staff, in_season)))
$$;
