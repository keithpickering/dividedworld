-- Stub for the acceptance tests of the Pound's two waits, Task 1: the build writes the real migration here.
-- The Pound's Tasks 7 and 8 are not on the base the tests are proved red on, so each function or table of theirs that the
-- tests call is made here only where it is absent, answering null. Where they exist, this does nothing.
do $stub$
begin
  if to_regprocedure('give_up(uuid)') is null then
    execute $f$ create function give_up(of_character uuid) returns jsonb language sql as 'select null::jsonb' $f$;
    execute 'revoke all on function give_up(uuid) from public, anon, authenticated';
    execute 'grant execute on function give_up(uuid) to service_role';
  end if;
  if to_regprocedure('reclaim(uuid)') is null then
    execute $f$ create function reclaim(of_character uuid) returns jsonb language sql as 'select null::jsonb' $f$;
    execute 'revoke all on function reclaim(uuid) from public, anon, authenticated';
    execute 'grant execute on function reclaim(uuid) to service_role';
  end if;
  if to_regclass('adoption_files') is null then
    execute 'create table adoption_files (id uuid primary key default gen_random_uuid(), closes_at timestamptz)';
    execute 'alter table adoption_files enable row level security';
    execute 'revoke all on adoption_files from anon, authenticated';
  end if;
  if to_regprocedure('write_letter(uuid, text, text)') is null then
    execute $f$ create function write_letter(of_character uuid, as_class text, body text) returns jsonb language sql as 'select null::jsonb' $f$;
    execute 'revoke all on function write_letter(uuid, text, text) from public, anon, authenticated';
    execute 'grant execute on function write_letter(uuid, text, text) to service_role';
  end if;
  if to_regprocedure('files_due(integer)') is null then
    execute $f$ create function files_due(most integer) returns table (file uuid, "character" uuid, act uuid, closes_at timestamptz) language sql stable
      as 'select null::uuid, null::uuid, null::uuid, null::timestamptz where false' $f$;
    execute 'revoke all on function files_due(integer) from public, anon, authenticated';
    execute 'grant execute on function files_due(integer) to service_role';
  end if;
  if to_regprocedure('close_file(uuid, text, uuid, text, text)') is null then
    execute $f$ create function close_file(of_file uuid, verdict text, chosen uuid, line text, by_staff text) returns jsonb language sql as 'select null::jsonb' $f$;
    execute 'revoke all on function close_file(uuid, text, uuid, text, text) from public, anon, authenticated';
    execute 'grant execute on function close_file(uuid, text, uuid, text, text) to service_role';
  end if;
end $stub$;
