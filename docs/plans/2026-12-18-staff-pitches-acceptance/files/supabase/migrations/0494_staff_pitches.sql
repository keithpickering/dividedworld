-- STUB (docs/plans/2026-12-18-staff-pitches-acceptance, Task 3): the table with its checks and the functions with their names and signatures and inert
-- bodies, so that the acceptance test fails on what it asserts and not on a missing function. apply_meeting, staff_notes_recent and setting_pool are
-- not redefined here. The build replaces this file whole.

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
grant select on staff_pitches to kayfabb_digest;
create policy digest_reads on staff_pitches for select to kayfabb_digest using (true);

create function pitches_left(at timestamptz) returns integer
language sql stable security definer set search_path = public, pg_temp as $$ select 0 $$;

create function pitch_boards() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$ select '[]'::jsonb $$;

create function open_pitches() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$ select '[]'::jsonb $$;

create function write_pitch_thread(pitch bigint, title text, body text, fallback text default null) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select '{}'::jsonb $$;

create function pass_pitch(pitch bigint, reason text) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select '{}'::jsonb $$;

create function drop_pitch(pitch bigint, why text) returns jsonb
language sql security definer set search_path = public, pg_temp as $$ select '{}'::jsonb $$;

create function digest_pitches(since timestamptz, until timestamptz) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$ select '[]'::jsonb $$;

revoke execute on function pitches_left(timestamptz), pitch_boards(), open_pitches(), write_pitch_thread(bigint, text, text, text), pass_pitch(bigint, text), drop_pitch(bigint, text),
  digest_pitches(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function pitches_left(timestamptz), pitch_boards(), open_pitches(), write_pitch_thread(bigint, text, text, text), pass_pitch(bigint, text), drop_pitch(bigint, text),
  digest_pitches(timestamptz, timestamptz) to service_role;
