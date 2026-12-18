-- Staff pitches (docs/plans/2026-12-18-staff-pitches-plan.md, Task 3; design docs/plans/2026-12-18-staff-pitches-design.md): a staff persona that asks, at its meeting, for a thread of its own, and a pass that is written back as a note.
--
--   staff_pitches        one row for a meeting at most: who asked (staff), on which board ('' leaves it to the beats), the subject (1 to 200), an interest (at most 120), where the idea came from (source_kind 'feed' or 'day', source_text 1 to 300; both or
--                        neither) and how it ended: state open, written (thread and post set), passed, lapsed or dropped, why (at most 280) and ended_at (set exactly when the state is not open). A row's state changes once, from open, and no other column
--                        changes after the insert (the trigger staff_pitches_one_way, enabled always). Row level security is on with one policy, digest_reads, for kayfabb_digest, which reads the columns the digest needs; no client role reads or writes it.
--   pitches_left         `pool.pitchesWeekly` (0 when the row lacks it) less the pitches written in the UTC week (Monday to Sunday) of the time given, never below 0. An open pitch costs nothing (#1948, the owner's answer): the only readers are a meeting, before its apply, and apply_meeting, after its lapse, and a meeting's apply lapses every open pitch of an earlier meeting, whose room then goes back (design section 9), so counting one would tell the meeting of one pitch fewer than it has.
--   pitch_boards         [{slug, name}] of the boards a thread may be started on now (not The System's, open), by name then slug.
--   apply_meeting        (0477's text) reads payload -> 'pitch' = {staff, board, subject, interest, source_kind, source_text}: it first lapses every open pitch of another meeting, then stores the pitch when the persona's office now is boss, mod or member,
--                        the subject is not blank and the week has one left; the board is kept only if pitch_boards lists it, a source with a blank text or a kind outside the two is dropped, the three texts are cut to their bounds. Its answer gains
--                        `pitch`: 'stored', 'none' or 'refused: <why>'. An applied meeting returns before any of it, as before.
--   open_pitches         the open pitches, oldest first: the service's read for the pitch the thread-writing run takes up.
--   write_pitch_thread   writes an open pitch's thread and first post as write_staff_thread writes them (the post's payload marked {"pitch": id}), on the pitch's board or else the fallback, and ends the pitch `written`; a persona no longer in a posting
--                        office, or no board that takes it, ends the pitch `dropped` with the reason; a pitch not open raises 55000; a title or body over its bound raises and leaves the pitch open. One transaction.
--   pass_pitch, drop_pitch  end an open pitch `passed` or `dropped` with a reason (trimmed, cut to 280, blank: "no reason given").
--   staff_notes_recent   (0085's text) also lists the persona's passes ended after `since`, each as `I passed on a thread about "<subject>": <why>`, placed by ended_at among the notes by at; `most` counts both.
--   digest_pitches       the digest's part (DIGEST_PARTS, 0464): `{ list, named: [] }`, the pitches of the seven days before `until`, newest first, at most 20, each with its thread's title, replies and public reactions once written.
--   setting_pool         (0421's text) accepts `pitchesWeekly`, a whole number from 0 to 7, and still accepts a row without it.
--
-- Latest definitions copied: apply_meeting (0477_boss_word.sql), staff_notes_recent (0085_staff_notes.sql), setting_pool (0421_whole_posts.sql); write_pitch_thread calls write_staff_thread (0089_pool_spends.sql) for the thread and the post.
-- Security definer, search_path and the grants of the replaced functions are kept by create or replace.
-- Masks: nothing here reads who owns a character, a class or who reacted. The pitches are The System's own rows; digest_pitches counts public reactions through reaction_tallies_open, names no character and returns no reactor, owner or class. A refusal says which check
--   failed in plain words and is the same for every persona.
-- Ways out: every pitch ends. An open pitch is written by the thread-writing run, passed or dropped by it, lapses by itself when the next meeting is applied, and is dropped when its persona leaves the posting offices or no board takes it. A passed pitch is only the
--   persona's own note. Nothing is taken from a player: no Act is written but the staff persona's first post of its own thread.
-- A busy instance: a week's count is one range of a partial index on the written pitches' ended_at; the open pitches are at most one a meeting; the digest reads at most 20 rows of the pitch table and, for each written one, one thread's posts and tallies by their keys.
-- Append-only: no Act is updated here. The pitch row is the one place that changes: its state once, from open.
-- The tests that drive it red are supabase/tests/0495-staff-pitches.acceptance.sql and supabase/tests/0495-staff-pitches.sql.

-- ================================================================================================== the table ====
create table staff_pitches (
  id bigint generated always as identity primary key,
  meeting bigint not null unique references meetings (id),
  staff text not null references characters (staff),
  board text not null,
  subject text not null check (char_length(btrim(subject)) between 1 and 200),
  interest text not null default '' check (char_length(interest) <= 120),
  source_kind text check (source_kind in ('feed', 'day')),
  source_text text check (char_length(source_text) between 1 and 300),
  state text not null default 'open' check (state in ('open', 'written', 'passed', 'lapsed', 'dropped')),
  why text check (char_length(why) <= 280),
  thread uuid references threads (id),
  post uuid references acts (id),
  at timestamptz not null default now(),
  ended_at timestamptz,
  check ((source_kind is null) = (source_text is null)),
  check ((state = 'written') = (thread is not null and post is not null) and (state = 'written') = (thread is not null or post is not null)),
  check ((state <> 'open') = (ended_at is not null))
);
alter table staff_pitches enable row level security;
revoke all on staff_pitches from public, anon, authenticated;
-- The digest role reads what the digest shows, as staff_requests is read (0424): by column, through one policy.
grant select (id, staff, board, subject, state, why, thread, post, at) on staff_pitches to kayfabb_digest;
create policy digest_reads on staff_pitches for select to kayfabb_digest using (true);

create index staff_pitches_written_week on staff_pitches (ended_at) where state = 'written';
create index staff_pitches_open on staff_pitches (at) where state = 'open';
create index staff_pitches_by_time on staff_pitches (at desc);
create index staff_pitches_thread on staff_pitches (thread) where thread is not null;
create index staff_pitches_post on staff_pitches (post) where post is not null;

-- A trigger function, not security definer: it reads only the old and new rows it is handed, and a trigger function cannot be called by a role (it is revoked below), so it needs no rights of its own.
-- A row's state changes once, from open, to one of the other four; nothing else about it changes after the insert, except the thread, post and end that go with a state.
create function staff_pitches_one_way() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if old.state <> 'open' then
    raise exception 'a pitch that has ended is never changed (%)', old.id using errcode = '55000';
  end if;
  if new.state = 'open' then
    raise exception 'an open pitch changes only by ending' using errcode = '55000';
  end if;
  if new.id is distinct from old.id or new.meeting is distinct from old.meeting or new.staff is distinct from old.staff or new.board is distinct from old.board or new.subject is distinct from old.subject
     or new.interest is distinct from old.interest or new.source_kind is distinct from old.source_kind or new.source_text is distinct from old.source_text or new.at is distinct from old.at then
    raise exception 'a pitch''s words are never changed (%)', old.id using errcode = '55000';
  end if;
  return new;
end $$;
create trigger staff_pitches_one_way before update on staff_pitches for each row execute function staff_pitches_one_way();
-- Always: a session in replica mode, as a restore with triggers disabled runs, fires it too.
alter table staff_pitches enable always trigger staff_pitches_one_way;
revoke execute on function staff_pitches_one_way() from public, anon, authenticated;

-- ============================================================================================ the week and boards ====
create function pitches_left(at timestamptz) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  with week as (select date_trunc('week', at at time zone 'UTC') at time zone 'UTC' as starts)
  select greatest(0,
    coalesce((select floor((s.value #>> '{pitchesWeekly}')::numeric)::integer from settings s where s.key = 'pool' and jsonb_typeof(s.value -> 'pitchesWeekly') = 'number'), 0)
    - (select count(*) from staff_pitches p, week w where p.state = 'written' and p.ended_at >= w.starts and p.ended_at < w.starts + interval '7 days')::integer)
$$;

create function pitch_boards() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', b.slug, 'name', b.name) order by b.name, b.slug), '[]'::jsonb)
  from boards b where not b.is_system and board_is_open(b.id)
$$;

create function open_pitches() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'meeting', p.meeting, 'staff', p.staff, 'board', p.board, 'subject', p.subject, 'interest', p.interest,
    'source_kind', p.source_kind, 'source_text', p.source_text, 'at', p.at) order by p.at, p.id), '[]'::jsonb)
  from staff_pitches p where p.state = 'open'
$$;

-- ================================================================================================== the writers ====
create function write_pitch_thread(pitch bigint, title text, body text, fallback text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  p staff_pitches%rowtype;
  office text;
  cand text;
  bid uuid;
  chosen text;
  made jsonb;
begin
  select * into p from staff_pitches x where x.id = write_pitch_thread.pitch for update;
  if not found then raise exception 'there is no pitch %', write_pitch_thread.pitch using errcode = 'P0002'; end if;
  if p.state <> 'open' then raise exception 'that pitch is no longer open' using errcode = '55000'; end if;
  select o.office into office from staff_office_now o where o.staff = p.staff;
  if office is null or office not in ('boss', 'mod', 'member') then
    update staff_pitches x set state = 'dropped', why = 'the persona is no longer on staff', ended_at = now() where x.id = p.id;
    return jsonb_build_object('status', 'dropped', 'why', 'the persona is no longer on staff');
  end if;
  -- The words are held as write_staff_thread holds them: a refusal raises, and the pitch stays open.
  perform within('title', title, 'titleMaxLength');
  perform within('body', body, 'postMaxLength');
  -- The pitch's board, else the fallback, on the same terms: it is there, it is not The System's, it is open; the start's lock is taken and the board is read again after it.
  foreach cand in array array[p.board, write_pitch_thread.fallback] loop
    continue when cand is null or btrim(cand) = '';
    select b.id into bid from boards b where b.slug = cand and not b.is_system;
    continue when bid is null or not board_is_open(bid);
    perform lock_board_start(bid);
    if board_is_open(bid) then chosen := cand; exit; end if;
  end loop;
  if chosen is null then
    update staff_pitches x set state = 'dropped', why = 'no board would take the thread', ended_at = now() where x.id = p.id;
    return jsonb_build_object('status', 'dropped', 'why', 'no board would take the thread');
  end if;
  made := write_staff_thread(p.staff, chosen, title, body, jsonb_build_object('pitch', p.id));
  update staff_pitches x set state = 'written', thread = (made -> 'thread' ->> 'id')::uuid, post = (made -> 'act' ->> 'id')::uuid, ended_at = now() where x.id = p.id;
  return jsonb_build_object('status', 'written', 'board', chosen, 'thread', made -> 'thread', 'act', made -> 'act');
end $$;

create function pass_pitch(pitch bigint, reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p staff_pitches%rowtype;
begin
  select * into p from staff_pitches x where x.id = pass_pitch.pitch for update;
  if not found then raise exception 'there is no pitch %', pass_pitch.pitch using errcode = 'P0002'; end if;
  if p.state <> 'open' then raise exception 'that pitch is no longer open' using errcode = '55000'; end if;
  update staff_pitches x set state = 'passed', why = coalesce(nullif(left(btrim(coalesce(pass_pitch.reason, ''), E' \t\n\r\f\v'), 280), ''), 'no reason given'), ended_at = now() where x.id = p.id;
  return jsonb_build_object('status', 'passed');
end $$;

create function drop_pitch(pitch bigint, why text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare p staff_pitches%rowtype;
begin
  select * into p from staff_pitches x where x.id = drop_pitch.pitch for update;
  if not found then raise exception 'there is no pitch %', drop_pitch.pitch using errcode = 'P0002'; end if;
  if p.state <> 'open' then raise exception 'that pitch is no longer open' using errcode = '55000'; end if;
  update staff_pitches x set state = 'dropped', why = coalesce(nullif(left(btrim(coalesce(drop_pitch.why, ''), E' \t\n\r\f\v'), 280), ''), 'no reason given'), ended_at = now() where x.id = p.id;
  return jsonb_build_object('status', 'dropped');
end $$;

-- ===================================================================================== the digest's part ====
-- Owned by kayfabb_digest as the other parts are (0464), which reads staff_pitches by its column grant and the public views (thread_list, acts_public, reaction_tallies_open), and no owner, class or reactor.
create function digest_pitches(since timestamptz, until timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp set jit = off as $$
declare
  result jsonb;
begin
  if since is null or until is null or until <= since then
    raise exception 'a digest covers a window that ends after it starts' using errcode = '22023';
  end if;
  select jsonb_build_object('list', coalesce(jsonb_agg(row_to_json(l)::jsonb order by l.at desc, l.id desc), '[]'::jsonb), 'named', '[]'::jsonb) into result
  from (
    select p.id, p.staff, p.subject, p.board, p.state, p.why, p.at,
      case when p.state = 'written' then (select jsonb_build_object('id', t.id, 'title', t.title) from thread_list t where t.id = p.thread) end as thread,
      case when p.state = 'written' then (select count(*) from acts_public a where a.thread = p.thread and a.kind = 'post'
        and a.seq > coalesce((select f.seq from acts_public f where f.id = p.post), 0))::integer end as replies,
      case when p.state = 'written' then coalesce((select sum(t.count) from acts_public a join reaction_tallies_open t on t.act = a.id
        where a.thread = p.thread and a.kind = 'post'), 0)::integer end as reactions
    from staff_pitches p
    where p.at >= until - interval '7 days' and p.at < until
    order by p.at desc, p.id desc
    limit 20
  ) l;
  return result;
end $$;
grant create on schema public to kayfabb_digest;
alter function digest_pitches(timestamptz, timestamptz) owner to kayfabb_digest;
revoke create on schema public from kayfabb_digest;

revoke execute on function pitches_left(timestamptz), pitch_boards(), open_pitches(), write_pitch_thread(bigint, text, text, text), pass_pitch(bigint, text), drop_pitch(bigint, text),
  digest_pitches(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function pitches_left(timestamptz), pitch_boards(), open_pitches(), write_pitch_thread(bigint, text, text, text), pass_pitch(bigint, text), drop_pitch(bigint, text),
  digest_pitches(timestamptz, timestamptz) to service_role;

-- ================================================================================== the passes, among the notes ====
-- staff_notes_recent (0085_staff_notes.sql), also holding the persona's passes ended after `since`, each as its own line, placed by when it ended among the notes by when they were left; `most` counts both, the newest kept, returned oldest first.
create or replace function staff_notes_recent(of_staff text, since timestamptz, most integer) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(n.line order by n.at, n.kind, n.id), '[]'::jsonb)
  from (
    select u.line, u.at, u.kind, u.id from (
      select s.body as line, s.at, 0 as kind, s.id from staff_notes s
      where s.staff = of_staff and s.at > coalesce(since, '-infinity')
      union all
      select format('I passed on a thread about "%s": %s', p.subject, coalesce(p.why, 'no reason given')), p.ended_at, 1, p.id from staff_pitches p
      where p.staff = of_staff and p.state = 'passed' and p.ended_at > coalesce(since, '-infinity')
    ) u
    order by u.at desc, u.kind desc, u.id desc
    limit greatest(coalesce(most, 0), 0)
  ) n
$$;

-- ================================================================================================ the pool ====
-- setting_pool (0421_whole_posts.sql), also holding pitchesWeekly. Everything else as 0421 wrote it.
create or replace function setting_pool(v jsonb) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  fields text[] := array['weekly', 'holdback', 'threadsWeekly', 'cardRarityMost', 'priorityDays', 'notesRead', 'chatterThreadPosts', 'strengths', 'sessions', 'turns', 'charsPerDay', 'readMost', 'chatterCron', 'pitchesWeekly'];
  triggers text[] := array['named', 'quoted', 'legacy', 'successorStumbles', 'oldFlame', 'homeTurf', 'seasonTurn', 'hotOnBeat'];
  shape text := 'an object giving weekly, priorityDays, notesRead and chatterThreadPosts (whole numbers, at least 1), threadsWeekly (a whole number, at least 0), pitchesWeekly (a whole number from 0 to 7), '
    'holdback (from 0 to 0.5), cardRarityMost (common, uncommon, rare or legendary), strengths (a whole number, at least 1, for each of '
    'named, quoted, legacy, successorStumbles, oldFlame, homeTurf, seasonTurn, hotOnBeat) sessions (perDay, a whole number from 0 to 8; minutes, least and most, whole, from 10 to 180, the least not above the most; waking, from and to, whole UTC hours from 0 to 23), '
    'turns (waitHours, a whole number from 1 to 168; perThread, from 1 to 6; perSession, from perThread to 12), charsPerDay (a whole number from 0 to 20,000,000), readMost (a whole number from 1,000 to 200,000) and chatterCron (a five-field cron expression, each field inside its range)';
  k text;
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
  if jsonb_typeof(v -> 'strengths') is distinct from 'object' then return shape || '; "strengths" is not'; end if;
  select e into k from jsonb_object_keys(v -> 'strengths') e where e <> all (triggers) limit 1;
  if k is not null then return format('%s; "strengths.%s" is not a trigger', shape, k); end if;
  foreach k in array triggers loop
    if not setting_whole(v -> 'strengths' -> k, 1) then return format('%s; "strengths.%s" is not', shape, k); end if;
  end loop;
  return null;
end $$;

-- apply_meeting (0477_boss_word.sql), also reading the meeting's pitch. Everything else as 0477 wrote it.
create or replace function apply_meeting(meeting bigint, payload jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  boss text := payload ->> 'boss';
  bal numeric;
  bal2 numeric;
  cap numeric := (payload ->> 'bank_cap')::numeric;
  returned numeric := 0;
  spent integer;
  handed integer := 0;
  hold interval := ((setting('structuralHoldHours')) #>> '{}')::numeric * interval '1 hour';
  mv jsonb;
  inh jsonb;
  due record;
  kind_row move_kinds%rowtype;
  live timestamptz;
  kept integer := 0;
  ended_n integer := 0;
  skipped integer := 0;
  nominated boolean := false;
  act_id uuid;
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  kept_moves jsonb := '[]';
  rules_skipped jsonb := '[]';
  machine_skipped jsonb := '[]';
  lasting_skipped jsonb := '[]';
  mlive timestamptz;
  mhours numeric;
  problem text;
  idx integer := 0;
  ord jsonb;
  planned jsonb := '[]';
  most integer;
  who text;
  bs uuid[];
  b text;
  bid uuid;
  claimed uuid[] := '{}';
  asked numeric;
  amount integer;
  line text;
  orders_skipped integer := 0;
  clamped integer := 0;
  trimmed integer := 0;
  planned_mods text[] := '{}';
  prev staff_orders%rowtype;
  at_order integer;
  room integer;
  check_at timestamptz;
  pat jsonb;
  pat_at timestamptz;
  pat_most integer;
  pat_floor integer;
  pat_counts integer[];
  pat_day integer;
  pat_n integer := 0;
  pat_skipped integer := 0;
  -- The season the meeting was held in, which is not the open one when the season turned between the meeting and this apply: the beat's events and the kinds it holds back are that season's.
  season_id bigint := coalesce(meeting_season(apply_meeting.meeting), (select x.id from seasons x where x.ends_at is null));
  held text[] := held_back_kinds(boss, coalesce(meeting_season(apply_meeting.meeting), (select x.id from seasons x where x.ends_at is null)));
  beats_played text[] := '{}';
  held_skipped jsonb := '[]';
  bundles_skipped jsonb := '[]';
  bnd jsonb;
  bpart jsonb;
  bidx integer := 0;
  bundle_id uuid;
  authored boolean;
  parts_n integer;
  charged integer;
  queued_n integer := 0;
  authored_most integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'bundleAuthoredMostParts'), 8);
  composed_most integer := coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'bundleMostParts'), 4);
  hf_farewell text := nullif(btrim(coalesce(payload ->> 'farewell', ''), E' \t\n\r\f\v'), '');
  hf_note text := nullif(btrim(coalesce(payload ->> 'handoff', ''), E' \t\n\r\f\v'), '');
  hf_post_most integer := (select (s.value #>> '{}')::integer from settings s where s.key = 'postMaxLength');
  hf_trims jsonb := '[]';
  hf_skipped jsonb := '[]';
  pt jsonb;
  pt_line text;
  pt_n integer := 0;
  pt_skipped integer := 0;
  pt_trimmed integer := 0;
  rr jsonb := jsonb_build_object('spent', 0, 'rulings', '[]'::jsonb, 'skipped', '[]'::jsonb);
  -- The minutes (0439): the Boss's words on the meeting, posted as written; a blank one, or a value that is not text, is none.
  minutes_txt text := nullif(btrim(case when jsonb_typeof(payload -> 'minutes') = 'string' then payload ->> 'minutes' end, E' \t\n\r\f\v'), '');
  minutes_posted boolean := false;
  minutes_skipped text;
  minutes_trims jsonb := '[]';
  -- The recap (the arc announcements design, section 8): the outgoing Boss's in-character line on its season, at most 300 characters, kept like the farewell.
  hf_recap text := nullif(btrim(case when jsonb_typeof(payload -> 'recap') = 'string' then payload ->> 'recap' end, E' \t\n\r\f\v'), '');
  -- The announcements (the same design, sections 1 and 3): a beat the meeting plays by its bundle's entry is named here by its event key, with the arc_beat_events row it wrote.
  bkey text;
  played_play jsonb := '{}';
  ann jsonb;
  ann_key text;
  ann_beat text;
  ann_play bigint;
  ann_thread uuid;
  ann_act uuid;
  ann_title text;
  ann_body text;
  ann_pitch text;
  ann_push text;
  ann_repeatable boolean;
  ann_written jsonb := '[]';
  ann_skipped jsonb := '[]';
  ann_trims jsonb := '[]';
  -- The pitch (staff pitches, 0495): payload -> 'pitch', stored for this meeting or refused in words.
  pit jsonb := payload -> 'pitch';
  pit_staff text;
  pit_office text;
  pit_subject text;
  pit_board text;
  pit_kind text;
  pit_text text;
  pitch_result text := 'none';
begin
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.meeting.' || apply_meeting.meeting, 0));
  if not exists (select 1 from meetings x where x.id = apply_meeting.meeting) then
    raise exception 'there is no meeting %', apply_meeting.meeting using errcode = '22023';
  end if;
  if exists (select 1 from meetings x where x.id = apply_meeting.meeting and x.finished_at is not null) then
    return jsonb_build_object('status', 'already applied', 'meeting', apply_meeting.meeting);
  end if;
  if boss is null or boss is distinct from current_boss() then
    raise exception 'a meeting is the open season''s Boss''s; % is not (%)', boss, current_boss() using errcode = '22023';
  end if;
  if hold is null then raise exception 'a meeting needs structuralHoldHours, which this instance does not set' using errcode = '22023'; end if;
  -- The Boss's bank lock, in the order apply_boss_move takes them (every open meeting's, then the bank's): a turn's debit is made under it, so a meeting that begins after the turn looked reads the bank the turn left, and a turn that
  -- begins after this one waits for it, never the balance written over by a read taken earlier.
  perform pg_advisory_xact_lock(hashtextextended('kayfabb.bank.' || boss, 0));
  bal := bank_now(boss, (payload ->> 'weekly_moves')::numeric, (payload ->> 'bank_cap')::numeric);
  if bal is null then raise exception 'a meeting names the phase''s weekly_moves and bank_cap' using errcode = '22023'; end if;
  -- The one lock order, before the first write: a lasting move queued, or a lasting move ended by an inheritance decision, writes places, and the Acts this answer writes (a move_keep, a move_end) are rows an
  -- admin's reversal waits for after it holds the key.
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'inherited') = 'array' then payload -> 'inherited' else '[]'::jsonb end) i where jsonb_typeof(i.value) = 'object')
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'moves') = 'array' then payload -> 'moves' else '[]'::jsonb end) m
                join move_kinds k on k.key = m.value ->> 'kind' where k.lasting)
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'bundles') = 'array' then payload -> 'bundles' else '[]'::jsonb end) b,
                     jsonb_array_elements(case when jsonb_typeof(b.value -> 'parts') = 'array' then b.value -> 'parts' else '[]'::jsonb end) p
                join move_kinds k on k.key = p.value ->> 'kind' where k.lasting)
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(payload -> 'requests') = 'array' then payload -> 'requests' else '[]'::jsonb end) r
                join move_kinds k on k.key = r.value #>> '{move,kind}' where k.lasting) then
    perform lock_thread_places();
  end if;

  -- The moves: a kind outside the catalog raises; a rule the queue would refuse is skipped and recorded, and costs nothing.
  for mv in select value from jsonb_array_elements(coalesce(payload -> 'moves', '[]')) loop
    idx := idx + 1;
    select * into kind_row from move_kinds k where k.key = mv ->> 'kind';
    if not found then raise exception 'there is no move kind "%"', mv ->> 'kind' using errcode = '23514'; end if;
    -- A kind the Boss does not use yet (its persona holds it back until a beat unlocks, 0333) is skipped and recorded, and costs nothing: the engine drops it too, and the database holds the line.
    if kind_row.key = any (held) then
      held_skipped := held_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'kind', kind_row.key));
      continue;
    end if;
    if kind_row.key = 'setRule' then
      problem := rule_params_problem(mv -> 'params');
      if problem is null then
        problem := rule_conflict(nullif(mv #>> '{params,board}', '')::uuid, mv #>> '{params,predicate}', nullif(mv #> '{params,param}', 'null'::jsonb));
      end if;
      if problem is not null then
        rules_skipped := rules_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'why', problem));
        continue;
      end if;
    end if;
    -- A machine move the queue's guard would refuse for its params, its demand or its bounds (the guard's own predicate, machine_move_problem without the machine as it is
    -- at landing) is skipped and recorded, and costs nothing: one bad machine move never fails the whole answer, as a bad rule does not.
    if kind_row.key in ('pullSlot', 'repriceSlot', 'flashSale') then
      problem := null;
      begin
        mlive := greatest((mv ->> 'go_live_at')::timestamptz, now());
        mhours := case when jsonb_typeof(mv -> 'expires_in_hours') = 'number' then (mv ->> 'expires_in_hours')::numeric end;
        problem := machine_move_problem(kind_row.key,
          case when jsonb_typeof(mv #> '{params,slot}') = 'string' then jsonb_set(mv -> 'params', '{slot}', to_jsonb(lower(mv #>> '{params,slot}'))) else mv -> 'params' end,
          mv -> 'demand', mlive, case when mhours is not null then mlive + mhours * interval '1 hour' end, false);
        if problem is null and mv -> 'demand' is not null and jsonb_typeof(mv -> 'demand') <> 'null' then
          if not exists (select 1 from demand_kinds d where d.key = mv #>> '{demand,kind}') then problem := 'there is no such demand kind';
          else problem := demand_params_problem(mv -> 'demand'); end if;
        end if;
      exception when others then
        problem := 'the move is malformed';
      end;
      if problem is not null then
        machine_skipped := machine_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'why', problem));
        continue;
      end if;
    end if;
    -- The three lasting board moves the queue would refuse (what they name is not there, a board is closed, a merge would make a cycle, a demand a lasting move cannot carry) are skipped
    -- and recorded, and cost nothing, as a machine move is: one bad one never fails the whole answer.
    if kind_row.key in ('createBoard', 'moveThread', 'mergeBoard') then
      problem := null;
      begin
        if mv -> 'demand' is not null and jsonb_typeof(mv -> 'demand') <> 'null' then problem := 'a lasting move carries no demand';
        else problem := lasting_move_problem(kind_row.key, mv -> 'params'); end if;
      exception when others then
        problem := 'the move is malformed';
      end;
      if problem is not null then
        lasting_skipped := lasting_skipped || jsonb_build_array(jsonb_build_object('index', idx - 1, 'why', problem));
        continue;
      end if;
    end if;
    kept_moves := kept_moves || jsonb_build_array(mv);
  end loop;
  spent := jsonb_array_length(kept_moves);

  -- The orders: validated into a plan, so nothing is written before the bank has agreed.
  if jsonb_typeof(payload -> 'orders') = 'array' and jsonb_array_length(payload -> 'orders') > 0 then
    most := (setting('modBots') ->> 'allowanceMost')::integer;
    if most is null then raise exception 'orders need the setting modBots, which this instance does not set' using errcode = '22023'; end if;
    for ord in select value from jsonb_array_elements(payload -> 'orders') loop
      who := ord ->> 'mod';
      if jsonb_typeof(ord) is distinct from 'object' or who is null or who = any (planned_mods) or not exists (select 1 from staff_now n where n.staff = who) then
        orders_skipped := orders_skipped + 1;
        continue;
      end if;
      bs := '{}';
      for b in select t.v from jsonb_array_elements_text(case when jsonb_typeof(ord -> 'boards') = 'array' then ord -> 'boards' else '[]'::jsonb end) with ordinality t(v, n) order by t.n loop
        if b ~* uuid_re then
          bid := lower(b)::uuid;
          if exists (select 1 from boards x where x.id = bid and not x.is_system) and bid <> all (claimed) and bid <> all (bs) then bs := bs || bid; end if;
        end if;
      end loop;
      claimed := claimed || bs;
      asked := case when jsonb_typeof(ord -> 'allowance') = 'number' then floor((ord ->> 'allowance')::numeric) else 0 end;
      amount := greatest(0, least(asked, most));
      if amount is distinct from asked then clamped := clamped + 1; end if;
      line := left(btrim(coalesce(ord ->> 'order', ''), E' \t\n\r\f\v'), 200);
      -- A blank line is no instruction: the Mod keeps the one it had.
      if line = '' then line := coalesce((select x.order_line from staff_orders x where x.staff = who order by x.id desc limit 1), ''); end if;
      planned := planned || jsonb_build_array(jsonb_build_object('mod', who, 'boards', to_jsonb(bs), 'order', line, 'allowance', amount));
      planned_mods := planned_mods || who;
      handed := handed + amount;
    end loop;
  end if;

  -- What the Mods did not spend goes back, never above the cap: one lock per persona with an order, in key order, so a Mod's move queued at the same
  -- moment is either counted here or counted against the new order, never both and never neither.
  for who in select distinct o.staff from staff_orders o order by o.staff loop
    perform pg_advisory_xact_lock(hashtextextended('kayfabb.allowance.' || who, 0));
    returned := returned + order_unspent(who);
  end loop;
  -- What was added is what the cap allowed, and that is what is recorded.
  bal2 := least(cap, bal + returned);
  returned := greatest(0, bal2 - bal);
  -- The Boss's own moves are its own: they must be paid, else this raises, as it always has. The allowances are what is left. A Mod that queued between the
  -- meeting's read and this apply spent some of what the answer counted on; the answer is not failed for it: the allowances are trimmed from the last
  -- order backward to the bank, and the trims are recorded.
  -- The bundles (fangame split design, sections 2, 5 and 9), each all or nothing: its parts are queued under one bundle id and one name, in the order sent (a role names an earlier part), and a
  -- beat's bundle writes `played` with it. An authored bundle (it names a beat of this Boss's that is unlocked and unplayed) costs the bank nothing; a bundle of the Boss's own costs one move a part
  -- and holds at most bundleMostParts, none of a kind held back. A beat with no bundle has no parts and is played by being named. A bundle the queue would refuse (the guard raises), a beat
  -- that is not unlocked and a bank that cannot pay are each skipped and recorded, with the reason: one bad bundle never fails the whole answer. The guard still holds every part.
  for bnd in select value from jsonb_array_elements(case when jsonb_typeof(payload -> 'bundles') = 'array' then payload -> 'bundles' else '[]'::jsonb end) loop
    bidx := bidx + 1;
    begin
      if jsonb_typeof(bnd) is distinct from 'object' or jsonb_typeof(bnd -> 'parts') is distinct from 'array' then
        raise exception 'a bundle is {name, beat, parts}' using errcode = '22023';
      end if;
      authored := jsonb_typeof(bnd -> 'beat') = 'string';
      parts_n := jsonb_array_length(bnd -> 'parts');
      if authored then
        -- The Boss's own beat, or an aftermath beat of the predecessor that seated it (by its plain key or after:<predecessor>:<key>), recorded under its event key.
        bkey := arc_beat_key(boss, season_id, bnd ->> 'beat');
        if bkey is null then
          raise exception 'the beat "%" is not this Boss''s', bnd ->> 'beat' using errcode = '22023';
        end if;
        if arc_latest_states(boss, season_id) ->> bkey is distinct from 'unlocked' then
          raise exception 'the beat "%" is not unlocked, or has been played', bnd ->> 'beat' using errcode = '22023';
        end if;
        if parts_n > authored_most then raise exception 'an authored bundle holds at most % parts', authored_most using errcode = '22023'; end if;
        charged := 0;
      else
        if parts_n < 1 then raise exception 'a bundle of the Boss''s own has at least one part' using errcode = '22023'; end if;
        if parts_n > composed_most then raise exception 'a bundle of the Boss''s own holds at most % parts', composed_most using errcode = '22023'; end if;
        if spent + parts_n > floor(bal2) then raise exception 'the bank cannot pay for % parts', parts_n using errcode = '23514'; end if;
        charged := parts_n;
      end if;
      if parts_n > 0 and btrim(coalesce(bnd ->> 'name', '')) = '' then raise exception 'a bundle has a name' using errcode = '22023'; end if;
      bundle_id := case when parts_n > 0 then gen_random_uuid() end;
      for bpart in select value from jsonb_array_elements(bnd -> 'parts') loop
        select * into kind_row from move_kinds k where k.key = bpart ->> 'kind';
        if not found then raise exception 'there is no move kind "%"', bpart ->> 'kind' using errcode = '23514'; end if;
        if not authored and kind_row.key = any (held) then raise exception 'the kind % is held back', kind_row.key using errcode = '23514'; end if;
        live := greatest((bpart ->> 'go_live_at')::timestamptz, now());
        if kind_row.structural then live := greatest(live, now() + hold); end if;
        insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, bundle, bundle_name, role)
        values (apply_meeting.meeting, boss, kind_row.key, bpart -> 'params', bpart -> 'demand', bpart ->> 'why', live,
          live + coalesce((bpart ->> 'expires_in_hours')::numeric, 0) * interval '1 hour', kind_row.structural, bundle_id, left(bnd ->> 'name', 120), nullif(bpart ->> 'role', ''));
      end loop;
      if authored then
        insert into arc_beat_events (season, staff, beat, event, bundle) values (season_id, boss, bkey, 'played', bundle_id) returning id into ann_play;
        played_play := played_play || jsonb_build_object(bkey, ann_play);
        beats_played := beats_played || (bnd ->> 'beat');
      end if;
      spent := spent + charged;
      queued_n := queued_n + parts_n;
    exception when others then
      bundles_skipped := bundles_skipped || jsonb_build_array(jsonb_build_object('index', bidx - 1, 'name', bnd ->> 'name', 'why', left(sqlerrm, 300)));
    end;
  end loop;

  -- The announcements (arc_announcements, above): for a beat this meeting played, a staff thread opened by the Boss, its post at seq 1, the pin and the row, together in one sub-block, so a failure leaves none of them and
  -- never fails the answer. A beat the meeting did not play (no bundle entry names it, or its bundle was refused above, which writes no `played` event) is skipped with the beat named. A pitch and a push over their bounds
  -- are cut and the trim recorded. An applied meeting returned at the top, so a repeat writes nothing; a play has one announcement (the table's unique index) besides.
  for ann in select value from jsonb_array_elements(case when jsonb_typeof(payload -> 'announcements') = 'array' then payload -> 'announcements' else '[]'::jsonb end) loop
    ann_beat := case when jsonb_typeof(ann) = 'object' and jsonb_typeof(ann -> 'beat') = 'string' then ann ->> 'beat' end;
    begin
      if ann_beat is null then raise exception 'an announcement is {beat, title, body, pitch, push}' using errcode = '22023'; end if;
      ann_key := arc_beat_key(boss, season_id, ann_beat);
      if ann_key is null or not (played_play ? ann_key) then
        raise exception 'the beat "%" is not played in this meeting', ann_beat using errcode = '22023';
      end if;
      ann_play := (played_play ->> ann_key)::bigint;
      ann_title := btrim(case when jsonb_typeof(ann -> 'title') = 'string' then ann ->> 'title' else '' end, E' \t\n\r\f\v');
      ann_body := btrim(case when jsonb_typeof(ann -> 'body') = 'string' then ann ->> 'body' else '' end, E' \t\n\r\f\v');
      ann_pitch := btrim(case when jsonb_typeof(ann -> 'pitch') = 'string' then ann ->> 'pitch' else '' end, E' \t\n\r\f\v');
      ann_push := btrim(case when jsonb_typeof(ann -> 'push') = 'string' then ann ->> 'push' else '' end, E' \t\n\r\f\v');
      if ann_body = '' then raise exception 'an announcement has a body' using errcode = '22023'; end if;
      if hf_post_most is not null and char_length(ann_body) > hf_post_most then
        ann_trims := ann_trims || jsonb_build_array(jsonb_build_object('path', 'announcements.' || ann_key || '.body', 'predicate', 'maxLength(' || hf_post_most || ')', 'before', char_length(ann_body), 'after', hf_post_most));
        ann_body := left(ann_body, hf_post_most);
      end if;
      if char_length(ann_pitch) > 200 then
        ann_trims := ann_trims || jsonb_build_array(jsonb_build_object('path', 'announcements.' || ann_key || '.pitch', 'predicate', 'maxLength(200)', 'before', char_length(ann_pitch), 'after', 200));
        ann_pitch := left(ann_pitch, 200);
      end if;
      if char_length(ann_push) > 300 then
        ann_trims := ann_trims || jsonb_build_array(jsonb_build_object('path', 'announcements.' || ann_key || '.push', 'predicate', 'maxLength(300)', 'before', char_length(ann_push), 'after', 300));
        ann_push := left(ann_push, 300);
      end if;
      select coalesce((b.value ->> 'repeatable')::boolean, false) into ann_repeatable from persona_arcs a, jsonb_array_elements(a.beats) b where a.staff = boss and b.value ->> 'key' = ann_key;
      ann_thread := open_staff_thread(boss, ann_title);
      ann_act := (write_staff_act(boss, 'post', ann_thread, null, jsonb_build_object('body', ann_body)) ->> 'id')::uuid;
      insert into staff_pin_events (thread, season, event) values (ann_thread, season_id, 'pinned');
      insert into arc_announcements (season, staff, beat, thread, act, title, pitch, push, play, repeatable)
      values (season_id, boss, ann_key, ann_thread, ann_act, (select t.title from threads t where t.id = ann_thread), ann_pitch, ann_push, ann_play, coalesce(ann_repeatable, false));
      ann_written := ann_written || jsonb_build_array(jsonb_build_object('beat', ann_key, 'thread', ann_thread));
    exception when others then
      ann_skipped := ann_skipped || jsonb_build_array(jsonb_build_object('beat', ann_beat, 'why', left(sqlerrm, 300)));
    end;
  end loop;

  if spent > floor(bal2) then
    raise exception 'the moves cost % and the bank holds %', spent, bal2 using errcode = '23514';
  end if;
  -- The requests the answer ruled on (the staff requests design, section 3): paid from what the bank can still pay after the Boss's own moves and its bundle, before the allowances (the engine counts them in the same order), and
  -- each a row of its own with the Boss's move queued under this meeting. requests_ruled never touches move_bank: what it spent is charged with the rest, in the one write of the balance below.
  if jsonb_typeof(payload -> 'requests') = 'array' then
    rr := requests_ruled(apply_meeting.meeting, payload -> 'requests', floor(bal2)::integer - spent);
    spent := spent + (rr ->> 'spent')::integer;
  end if;
  room := floor(bal2)::integer - spent;
  at_order := jsonb_array_length(planned);
  while handed > room and at_order > 0 loop
    amount := (planned -> (at_order - 1) ->> 'allowance')::integer;
    if amount > 0 then
      asked := least(amount, handed - room);
      planned := jsonb_set(planned, array[(at_order - 1)::text, 'allowance'], to_jsonb(amount - asked::integer));
      handed := handed - asked::integer;
      trimmed := trimmed + 1;
    end if;
    at_order := at_order - 1;
  end loop;

  for mv in select value from jsonb_array_elements(kept_moves) loop
    select * into kind_row from move_kinds k where k.key = mv ->> 'kind';
    live := greatest((mv ->> 'go_live_at')::timestamptz, now());
    if kind_row.structural then live := greatest(live, now() + hold); end if;
    -- A favor's check must fall between its go-live and its expiry as the queue lands them; the answer set it from the meeting's clock, so one that no longer does is
    -- moved to half the favor's life from its go-live.
    if kind_row.key = 'conferGroup' and mv #> '{params,checkAt}' is not null then
      begin
        check_at := (mv #>> '{params,checkAt}')::timestamptz;
      exception when others then
        check_at := null;
      end;
      if check_at is null or check_at <= live or check_at >= live + ((mv ->> 'expires_in_hours')::numeric * interval '1 hour') then
        mv := jsonb_set(mv, '{params,checkAt}', to_jsonb(to_char((live + ((mv ->> 'expires_in_hours')::numeric * interval '30 minutes')) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
      end if;
    end if;
    insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural, line)
    values (apply_meeting.meeting, boss, kind_row.key, mv -> 'params', mv -> 'demand', mv ->> 'why', live,
      live + ((mv ->> 'expires_in_hours')::numeric * interval '1 hour'), kind_row.structural, left(nullif(btrim(mv ->> 'line', E' \t\n\r\f\v'), ''), 280));
  end loop;

  -- The successor: queued beside the moves, not among them, and not charged to the bank.
  if jsonb_typeof(payload -> 'successor') = 'object' then
    select * into kind_row from move_kinds k where k.key = 'nameSuccessor';
    if found and jsonb_typeof(payload #> '{successor,boss}') = 'string' and (payload #>> '{successor,boss}') = any (boss_roster()) and (payload #>> '{successor,boss}') <> boss then
      insert into queued_moves (meeting, staff, kind, params, demand, why, go_live_at, expires_at, structural)
      values (apply_meeting.meeting, boss, 'nameSuccessor', jsonb_build_object('boss', payload #>> '{successor,boss}'), null,
        left(coalesce(nullif(payload #>> '{successor,why}', ''), 'No reason given.'), 200), now() + hold, null, kind_row.structural);
      nominated := true;
    else
      skipped := skipped + 1;
    end if;
  end if;

  -- The inheritance review: what the answer names must be among the moves due now; the rest is dropped. Each is answered at most once.
  for inh in select value from jsonb_array_elements(case when jsonb_typeof(payload -> 'inherited') = 'array' then payload -> 'inherited' else '[]'::jsonb end) loop
    act_id := case when (inh ->> 'move_act') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then (inh ->> 'move_act')::uuid end;
    select * into due from inheritance_due(boss, 100) d where d.act = act_id;
    -- An answer with no decision (null in the test) is no decision: skipped, never read as "end".
    if act_id is null or not found or not coalesce((inh ->> 'decision') in ('keep', 'end'), false) then
      skipped := skipped + 1;
    elsif inh ->> 'decision' = 'keep' then
      perform write_staff_act(boss, 'move_keep', due.thread, due.act, '{}'::jsonb);
      kept := kept + 1;
    elsif inh ->> 'decision' = 'end' then
      if (end_move(due.act, 'superseded', 'boss') ->> 'ended')::boolean then perform say_move_end(due.act, 'superseded'); ended_n := ended_n + 1; end if;
    end if;
  end loop;

  -- The farewell and the handoff (0337), kept only from a meeting within farewellWindowHours of the season's end: the engine's repair already dropped them from any other, and the database holds
  -- the same line. Each is trimmed to its bound (the farewell to postMaxLength, the note to 2000) and the trim is recorded, never a lost answer. A blank one is none; a meeting that gives neither
  -- writes no row, so an earlier meeting's words are not displaced by silence. A new row is the latest of its season, and the ones before it stay.
  if hf_farewell is not null or hf_note is not null or hf_recap is not null then
    if not in_farewell_window() then
      hf_skipped := jsonb_build_array(jsonb_build_object('why', 'inFarewellWindow'));
    else
      if hf_farewell is not null and hf_post_most is not null and char_length(hf_farewell) > hf_post_most then
        hf_trims := hf_trims || jsonb_build_array(jsonb_build_object('path', 'farewell', 'predicate', 'maxLength(' || hf_post_most || ')', 'before', char_length(hf_farewell), 'after', hf_post_most));
        hf_farewell := left(hf_farewell, hf_post_most);
      end if;
      if hf_note is not null and char_length(hf_note) > 2000 then
        hf_trims := hf_trims || jsonb_build_array(jsonb_build_object('path', 'handoff', 'predicate', 'maxLength(2000)', 'before', char_length(hf_note), 'after', 2000));
        hf_note := left(hf_note, 2000);
      end if;
      if hf_recap is not null and char_length(hf_recap) > 300 then
        hf_trims := hf_trims || jsonb_build_array(jsonb_build_object('path', 'recap', 'predicate', 'maxLength(300)', 'before', char_length(hf_recap), 'after', 300));
        hf_recap := left(hf_recap, 300);
      end if;
      -- What this meeting leaves out stands as the latest row had it: a later meeting that writes only a note does not take the farewell back, nor one that writes only a farewell the note; the recap stands likewise.
      insert into handoffs (season, staff, meeting, farewell, note, recap)
      select season_id, boss, apply_meeting.meeting, coalesce(hf_farewell, x.farewell), coalesce(hf_note, x.note, ''), coalesce(hf_recap, x.recap)
      from (select 1) one left join handoffs_latest x on x.season = season_id and x.staff = boss;
    end if;
  end if;

  -- An answer that left a persona with an order out carries it forward only while the persona is on staff (staff_now: an order ends with the office, the
  -- excerpts-and-orders design, section 2): its beat (less what another order claimed) and its line, with an allowance of 0, because what it had was returned above.
  -- A persona off staff (a Boss, or a Mod moved off) is carried nothing: if its latest row still holds a line, a beat or an allowance, one blank row with 0 ends it (the allowance is
  -- returned above once, and a Mod that comes back has no order until a meeting gives it one), and once the latest row is blank no row is written. After this meeting every
  -- persona on staff with an order has its latest from it.
  for ord in select value from jsonb_array_elements(planned) loop
    insert into staff_orders (meeting, staff, boards, order_line, allowance)
    values (apply_meeting.meeting, ord ->> 'mod', array(select jsonb_array_elements_text(ord -> 'boards'))::uuid[], ord ->> 'order', (ord ->> 'allowance')::integer);
  end loop;
  for who in
    select distinct o.staff from staff_orders o
    where o.meeting <> apply_meeting.meeting and o.staff <> all (planned_mods) order by o.staff
  loop
    select * into prev from staff_orders o where o.staff = who and o.meeting <> apply_meeting.meeting order by o.id desc limit 1;
    if exists (select 1 from staff_now n where n.staff = who) then
      insert into staff_orders (meeting, staff, boards, order_line, allowance)
      values (apply_meeting.meeting, who, array(select x from unnest(prev.boards) x where x <> all (claimed)), prev.order_line, 0);
    elsif prev.order_line <> '' or prev.allowance > 0 or prev.boards <> '{}' then
      insert into staff_orders (meeting, staff, boards, order_line, allowance)
      values (apply_meeting.meeting, who, '{}', '', 0);
    end if;
  end loop;

  -- The patrols the answer scheduled, kept on the meeting record by meet/core.ts (its repair already dropped a Mod off staff and moved a time into the days until the next meeting); the database holds the same line whatever the caller sent. Each time
  -- is clamped to now + `meetingFloorDays` days, and a day (24 hours from the meeting, the last one taking whatever was clamped into it) keeps at most `patrolsPerDay` patrols: the rest are cut from the end. A meeting held sooner than the floor
  -- replaces the patrols of this one that have not run (claim_patrol takes only the newest ok meeting's). Written once with the meeting: a retry finds the meeting closed above, and (meeting, n) is unique besides.
  pat_most := coalesce((select (s.value ->> 'patrolsPerDay')::integer from settings s where s.key = 'modBots'), 0);
  pat_floor := greatest(coalesce((select (s.value #>> '{}')::integer from settings s where s.key = 'meetingFloorDays'), 1), 1);
  pat_counts := array_fill(0, array[pat_floor]);
  if jsonb_typeof(payload #> '{record,patrols}') = 'array' then
    for pat in select value from jsonb_array_elements(payload #> '{record,patrols}') loop
      pat_at := null;
      begin
        pat_at := (pat ->> 'at')::timestamptz;
      exception when others then pat_at := null;
      end;
      if jsonb_typeof(pat) is distinct from 'object' or pat_at is null or jsonb_typeof(pat -> 'mod') is distinct from 'string'
         or not exists (select 1 from staff_now n where n.staff = pat ->> 'mod') then
        pat_skipped := pat_skipped + 1;
        continue;
      end if;
      pat_at := least(greatest(pat_at, now()), now() + pat_floor * interval '1 day');
      pat_day := least(floor(extract(epoch from (pat_at - now())) / 86400)::integer, pat_floor - 1);
      if pat_counts[pat_day + 1] >= pat_most then pat_skipped := pat_skipped + 1; continue; end if;
      pat_counts[pat_day + 1] := pat_counts[pat_day + 1] + 1;
      pat_n := pat_n + 1;
      insert into patrols (meeting, n, staff, at)
      values (apply_meeting.meeting, pat_n, pat ->> 'mod', pat_at)
      on conflict on constraint patrols_meeting_n_key do nothing;
    end loop;
  end if;

  -- The talking points the answer wrote (meet/core.ts repaired them: a persona that posts, once each, a line cut at a word to 200 characters, a blank one dropped); the database holds the same line whatever the caller sent. A key
  -- that is not a persona in a posting office (the Boss, a Mod or a member: not benched, not waiting), a second line for one key, a blank line and anything that is not an object are skipped and counted; a line over 200
  -- characters is cut and counted. They are written with the orders in this transaction, once: a retry finds the meeting closed above, and (meeting, staff) is unique besides.
  if jsonb_typeof(payload -> 'points') = 'array' then
    for pt in select value from jsonb_array_elements(payload -> 'points') loop
      pt_line := case when jsonb_typeof(pt) = 'object' and jsonb_typeof(pt -> 'line') = 'string' then nullif(btrim(pt ->> 'line', E' \t\n\r\f\v'), '') end;
      if pt_line is null or jsonb_typeof(pt -> 'staff') is distinct from 'string'
         or not exists (select 1 from staff_office_now o where o.staff = pt ->> 'staff' and o.office in ('boss', 'mod', 'member')) then
        pt_skipped := pt_skipped + 1;
        continue;
      end if;
      if char_length(pt_line) > 200 then pt_line := left(pt_line, 200); pt_trimmed := pt_trimmed + 1; end if;
      insert into staff_points (meeting, staff, line) values (apply_meeting.meeting, pt ->> 'staff', pt_line) on conflict on constraint staff_points_meeting_staff_key do nothing;
      if found then pt_n := pt_n + 1; else pt_skipped := pt_skipped + 1; end if;
    end loop;
  end if;

  -- The minutes, after the moves are queued: the Boss's post in the season's Staff Meetings thread, within postMaxLength (the engine already trimmed them to its own bound). An applied meeting returned above, so a retry never posts them again.
  if minutes_txt is not null then
    if hf_post_most is not null and char_length(minutes_txt) > hf_post_most then
      minutes_trims := jsonb_build_array(jsonb_build_object('path', 'minutes', 'predicate', 'maxLength(' || hf_post_most || ')', 'before', char_length(minutes_txt), 'after', hf_post_most));
      minutes_txt := left(minutes_txt, hf_post_most);
    end if;
    -- The minutes are words that decide nothing: a thread the instance has no word for, a benched Boss or a Boss locked out of the thread must not fail a meeting whose paid answer is
    -- being applied. The sub-block rolls back its own thread insert and season update, and the record says why (as `bundlesSkipped` does).
    begin
      perform write_staff_act(boss, 'post', meetings_thread(season_id), null, jsonb_build_object('body', minutes_txt));
      minutes_posted := true;
    exception when others then
      minutes_skipped := left(sqlerrm, 300);
    end;
  end if;

  insert into move_bank (staff, balance, as_of) values (boss, bal2 - spent - handed, now())
  on conflict (staff) do update set balance = excluded.balance, as_of = excluded.as_of;
  perform close_meeting(apply_meeting.meeting, 'ok', null, bal, bal2 - spent - handed,
    coalesce(payload -> 'record', '{}') || jsonb_build_object(
      'handover', jsonb_build_object('kept', kept, 'ended', ended_n, 'skipped', skipped, 'nominated', nominated),
      'allowances', jsonb_build_object('returned', returned, 'handed', handed, 'orders', jsonb_array_length(planned), 'skipped', orders_skipped, 'clamped', clamped, 'trimmed', trimmed),
      'rulesSkipped', rules_skipped,
      'machineSkipped', machine_skipped,
      'lastingSkipped', lasting_skipped,
      -- What was actually played (0335): the engine's `beatsDefaulted` and its `playedWithDefaults` trims say what it meant to play, and are kept only for the beats this transaction played.
      'beatsPlayed', to_jsonb(beats_played),
      'beatsDefaulted', coalesce((select jsonb_agg(d.k) from jsonb_array_elements_text(case when jsonb_typeof(payload #> '{record,beatsDefaulted}') = 'array' then payload #> '{record,beatsDefaulted}' else '[]'::jsonb end) d(k) where d.k = any (beats_played)), '[]'::jsonb),
      'trims', coalesce((select jsonb_agg(x.t order by x.n) from jsonb_array_elements(case when jsonb_typeof(payload #> '{record,trims}') = 'array' then payload #> '{record,trims}' else '[]'::jsonb end) with ordinality x(t, n)
                         where not (x.t ->> 'predicate' = 'playedWithDefaults' and not ((regexp_replace(coalesce(x.t ->> 'path', ''), '^beats\.', '')) = any (beats_played)))), '[]'::jsonb),
      'heldBackSkipped', held_skipped,
      'bundlesSkipped', bundles_skipped,
      'handoffTrims', hf_trims,
      'handoffSkipped', hf_skipped,
      'announcementsWritten', ann_written,
      'announcementsSkipped', ann_skipped,
      'announcementsTrims', ann_trims,
      'minutesTrims', minutes_trims,
      'minutesPosted', minutes_posted,
      'minutesSkipped', to_jsonb(minutes_skipped),
      'patrolsWritten', jsonb_build_object('written', pat_n, 'skipped', pat_skipped),
      'pointsWritten', jsonb_build_object('written', pt_n, 'skipped', pt_skipped, 'trimmed', pt_trimmed),
      'requestsRuled', jsonb_build_object('ruled', jsonb_array_length(rr -> 'rulings'), 'spent', rr -> 'spent', 'skipped', rr -> 'skipped')));
  -- The pitch (staff pitches, 0495): every open pitch of another meeting lapses first, then the one this meeting asks for is stored when the persona may post, the subject is not blank and the week has one left.
  update staff_pitches sp set state = 'lapsed', why = 'the next meeting came before it was written', ended_at = now() where sp.state = 'open' and sp.meeting <> apply_meeting.meeting;
  if pit is not null and jsonb_typeof(pit) <> 'null' then
    pit_staff := case when jsonb_typeof(pit) = 'object' and jsonb_typeof(pit -> 'staff') = 'string' then pit ->> 'staff' end;
    pit_subject := case when jsonb_typeof(pit) = 'object' and jsonb_typeof(pit -> 'subject') = 'string' then left(btrim(pit ->> 'subject', E' \t\n\r\f\v'), 200) end;
    select o.office into pit_office from staff_office_now o where o.staff = pit_staff;
    if jsonb_typeof(pit) <> 'object' then
      pitch_result := 'refused: the pitch is not an object';
    elsif pit_office is null then
      pitch_result := 'refused: there is no such persona';
    elsif pit_office not in ('boss', 'mod', 'member') then
      pitch_result := 'refused: the persona is not in an office that posts (' || pit_office || ')';
    elsif pit_subject is null or pit_subject = '' then
      pitch_result := 'refused: the pitch has no subject';
    elsif pitches_left(now()) <= 0 then
      pitch_result := 'refused: no pitch is left this week';
    else
      pit_board := case when jsonb_typeof(pit -> 'board') = 'string' then pit ->> 'board' else '' end;
      if not exists (select 1 from jsonb_array_elements(pitch_boards()) pb where pb ->> 'slug' = pit_board) then pit_board := ''; end if;
      pit_text := case when jsonb_typeof(pit -> 'source_text') = 'string' then left(btrim(pit ->> 'source_text', E' \t\n\r\f\v'), 300) end;
      pit_kind := case when jsonb_typeof(pit -> 'source_kind') = 'string' and pit ->> 'source_kind' in ('feed', 'day') then pit ->> 'source_kind' end;
      if pit_kind is null or pit_text is null or pit_text = '' then pit_kind := null; pit_text := null; end if;
      insert into staff_pitches (meeting, staff, board, subject, interest, source_kind, source_text)
      values (apply_meeting.meeting, pit_staff, pit_board, pit_subject,
        case when jsonb_typeof(pit -> 'interest') = 'string' then left(btrim(pit ->> 'interest', E' \t\n\r\f\v'), 120) else '' end, pit_kind, pit_text);
      pitch_result := 'stored';
    end if;
  end if;
  return jsonb_build_object('status', 'applied', 'meeting', apply_meeting.meeting, 'queued', jsonb_array_length(kept_moves) + queued_n, 'beats_played', to_jsonb(beats_played), 'bank_before', bal, 'bank_after', bal2 - spent - handed,
    'returned', returned, 'handed', handed, 'requests', rr -> 'rulings', 'pitch', pitch_result);
end $$;
