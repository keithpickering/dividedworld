-- Reporting a profile (docs/plans/2027-01-01-profiles-and-people-plan.md, Task 3). The acceptance pack's stub: the tables and columns as the
-- plan gives them and every new function there, none of them built. The build replaces the whole file.

create table profile_versions (
  id bigint generated always as identity primary key,
  "character" uuid not null references characters (id),
  part text not null check (part in ('title', 'signature', 'picture')),
  words text,
  avatar_square text,
  avatar_portrait text,
  square_frame jsonb,
  portrait_frame jsonb,
  portrait_tallness numeric,
  writer uuid references accounts (id),
  at timestamptz not null default now()
);
create index profile_versions_part on profile_versions ("character", part, id desc);

alter table conduct_reports alter column version_act drop not null;
alter table conduct_reports add column "character" uuid references characters (id);

create table conduct_report_parts (
  report bigint not null references conduct_reports (id),
  version bigint not null references profile_versions (id),
  avatar_square text,
  avatar_portrait text,
  primary key (report, version)
);

alter table conduct_decisions add column "character" uuid references characters (id);
alter table conduct_decisions add column parts text[];

alter table profile_versions enable row level security;
alter table conduct_report_parts enable row level security;
revoke all on profile_versions, conduct_report_parts from public, anon, authenticated;

create function profile_part("character" uuid, part text) returns jsonb
language plpgsql as $$ begin raise exception 'not built'; end $$;
create function set_profile_part("character" uuid, part text, version bigint) returns void
language plpgsql as $$ begin raise exception 'not built'; end $$;
create function report_profile("character" uuid, section text, note text default null) returns bigint
language plpgsql as $$ begin raise exception 'not built'; end $$;
create function decide_profile_report(report bigint, outcomes jsonb, parts text[] default '{}') returns jsonb
language plpgsql as $$ begin raise exception 'not built'; end $$;
create function put_back_profile(decision bigint, part text) returns bigint
language plpgsql as $$ begin raise exception 'not built'; end $$;
create function admin_profile_reports() returns jsonb
language plpgsql as $$ begin raise exception 'not built'; end $$;
create function my_profile_conduct_log(most integer default 100)
returns table (decision bigint, outcome text, "character" uuid, parts text[], labels text[], at timestamptz)
language plpgsql as $$ begin raise exception 'not built'; end $$;

revoke execute on function profile_part(uuid, text), set_profile_part(uuid, text, bigint), report_profile(uuid, text, text),
  decide_profile_report(bigint, jsonb, text[]), put_back_profile(bigint, text), admin_profile_reports(), my_profile_conduct_log(integer)
  from public, anon, authenticated;
